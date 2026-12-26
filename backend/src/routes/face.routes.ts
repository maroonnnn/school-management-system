import { Router } from "express";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import pool from "../config/database.js";
import { AuthRequest, authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { resolveReadableSchool } from "../services/scope.service.js";
import { audit } from "../services/audit.service.js";
import { decryptVector, encryptVector, findBestMatch, isChallenge, layoutFor, matchThreshold, processFrames, randomChallenge, similarity, validateClientEmbedding } from "../services/face.service.js";
import { FACE_MODELS, faceCalibration } from "../services/faceCalibration.service.js";
import { listReview, loadFrames, processOfflineCapture, resolveCapture, type IncomingCapture } from "../services/offlineAttendance.service.js";
import { HttpError, handle, requireId } from "../utils/http.js";

// FR-ATT-01..05, 22, 24 — enrollment by the principal, check-in kiosk at the school
const router = Router();
router.use(authenticateToken);

const KIOSK = requireRole("SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY");

// ---------------------------------------------------------------- liveness challenge (FR-ATT-22)
// The server picks an ordered two-step head-turn sequence (e.g. RIGHT then LEFT) and signs it, so a client cannot
// choose or replay it. Online: valid 90 s. Offline pool: valid 72 h, each token backs ONE capture (checked at sync).
function signChallenge(req: AuthRequest, ttl: string) {
  const challenge = randomChallenge();
  const token = jwt.sign({ purpose: "face", challenge, uid: req.user!.id, schoolId: req.user!.schoolId, n: crypto.randomUUID() },
    process.env.JWT_SECRET!, { expiresIn: ttl as jwt.SignOptions["expiresIn"], algorithm: "HS256" });
  return { challenge, layout: layoutFor(challenge), token };
}

router.get(
  "/challenge",
  handle<AuthRequest>(async (req, res) => {
    res.json({ success: true, data: signChallenge(req, "90s") });
  })
);

// Offline pool for the kiosk: fetched while online, used while the internet is down
router.get(
  "/challenges",
  KIOSK,
  handle<AuthRequest>(async (req, res) => {
    const count = Math.min(Math.max(Number(req.query.count) || 100, 1), 200);
    res.json({ success: true, data: Array.from({ length: count }, () => signChallenge(req, "72h")) });
  })
);

function readChallenge(req: AuthRequest): string[] {
  try {
    const p = jwt.verify(String(req.body?.challengeToken ?? ""), process.env.JWT_SECRET!, { algorithms: ["HS256"] }) as { purpose: string; challenge: unknown; uid: number };
    if (p.purpose !== "face" || p.uid !== req.user!.id || !isChallenge(p.challenge)) throw new Error();
    return p.challenge;
  } catch {
    throw new HttpError(400, "انتهت صلاحية التحدي — أعد المحاولة");
  }
}

// ---------------------------------------------------------------- enrollment status per school
router.get(
  "/enrollments",
  requireRole("SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY", "DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const schoolId = await resolveReadableSchool(req.user!, req.query.schoolId);
    const r = await pool.query(
      `SELECT ea.id AS assignment_id, e.id AS employee_id, e.full_name, e.employee_number, ea.position_type,
              to_char(fe.enrolled_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS enrolled_at,
              u.full_name AS enrolled_by_name
         FROM employee_assignments ea
         JOIN employees e ON e.id = ea.employee_id
         LEFT JOIN face_embeddings fe ON fe.employee_id = e.id
         LEFT JOIN users u ON u.id = fe.enrolled_by
        WHERE ea.school_id = $1 AND ea.is_active
        ORDER BY fe.employee_id IS NOT NULL, ea.position_type <> 'TEACHER', e.full_name`,
      [schoolId]
    );
    res.json({ success: true, data: r.rows });
  })
);

// ---------------------------------------------------------------- FR-ATT-01/02/24: enroll (principal only)
router.post(
  "/enroll",
  requireRole("SCHOOL_PRINCIPAL"),
  handle<AuthRequest>(async (req, res) => {
    const eaId = requireId(req.body?.employeeAssignmentId, "الموظف");
    const a = await pool.query("SELECT employee_id, school_id FROM employee_assignments WHERE id = $1 AND is_active", [eaId]);
    if (!a.rowCount || Number(a.rows[0].school_id) !== req.user!.schoolId) throw new HttpError(404, "الموظف لا يتبع لمدرستك");
    const challenge = readChallenge(req);
    const result = Array.isArray(req.body?.embedding)
      ? validateClientEmbedding(req.body, challenge)
      : await processFrames(req.body?.frames, challenge);
    if (!result.ok || !result.embedding) {
      return res.status(422).json({ success: false, message: result.message ?? "تعذّر تسجيل الوجه", reason: result.reason });
    }
    // One face = one person: refuse a face that already matches ANOTHER enrolled employee of this school, otherwise
    // the kiosk would pick between them by tiny score differences (check-in as one teacher, check-out as another).
    const { best: clash, threshold } = await findBestMatch(req.user!.schoolId!, result.embedding, result.model);
    if (clash && clash.score >= threshold && String(clash.row.employee_id) !== String(a.rows[0].employee_id)) {
      void audit({ userId: req.user!.id, action: "ACCESS_DENIED", entityType: "face_enrollment", entityId: a.rows[0].employee_id,
        details: { reason: "DUPLICATE_FACE", matchedEmployeeId: Number(clash.row.employee_id), score: Number(clash.score.toFixed(3)) }, req });
      return res.status(409).json({
        success: false, reason: "DUPLICATE_FACE",
        message: `هذا الوجه مسجّل مسبقاً باسم ${clash.row.full_name} (${clash.row.employee_number}) — لا يمكن تسجيل وجه واحد لموظفَين. احذف التسجيل الخاطئ أولاً إن لزم.`,
      });
    }
    const { ciphertext, iv, authTag } = encryptVector(result.embedding);
    // second vector (another frame of the same capture) → one genuine score for threshold calibration
    const alt = result.embeddingAlt ? encryptVector(result.embeddingAlt) : null;
    await pool.query(
      `INSERT INTO face_embeddings (employee_id, ciphertext, iv, auth_tag, model, quality, enrolled_by, alt_ciphertext, alt_iv, alt_auth_tag)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (employee_id) DO UPDATE SET ciphertext = EXCLUDED.ciphertext, iv = EXCLUDED.iv, auth_tag = EXCLUDED.auth_tag,
         model = EXCLUDED.model, quality = EXCLUDED.quality, enrolled_by = EXCLUDED.enrolled_by, enrolled_at = now(),
         alt_ciphertext = EXCLUDED.alt_ciphertext, alt_iv = EXCLUDED.alt_iv, alt_auth_tag = EXCLUDED.alt_auth_tag`,
      [a.rows[0].employee_id, ciphertext, iv, authTag, result.model, JSON.stringify(result.quality), req.user!.id,
        alt?.ciphertext ?? null, alt?.iv ?? null, alt?.authTag ?? null]
    );
    // NFR-06: the vector itself is never written to the audit log
    void audit({ userId: req.user!.id, action: "DATA_UPDATE", entityType: "face_enrollment", entityId: a.rows[0].employee_id, details: { quality: result.quality }, req });
    res.json({ success: true, message: "تم تسجيل الوجه بنجاح (لم تُحفظ أي صورة)", data: { quality: result.quality } });
  })
);

router.delete(
  "/enrollments/:employeeId",
  requireRole("SCHOOL_PRINCIPAL"),
  handle<AuthRequest>(async (req, res) => {
    const employeeId = requireId(req.params.employeeId);
    const r = await pool.query(
      `DELETE FROM face_embeddings fe WHERE fe.employee_id = $1
          AND EXISTS (SELECT 1 FROM employee_assignments ea WHERE ea.employee_id = fe.employee_id AND ea.school_id = $2 AND ea.is_active)`,
      [employeeId, req.user!.schoolId]
    );
    if (!r.rowCount) throw new HttpError(404, "لا يوجد تسجيل وجه لهذا الموظف");
    void audit({ userId: req.user!.id, action: "DATA_UPDATE", entityType: "face_enrollment", entityId: employeeId, details: { removed: true }, req });
    res.json({ success: true, message: "تم حذف تسجيل الوجه" });
  })
);

// ---------------------------------------------------------------- FR-ATT-03/04/05: check-in / check-out at the school device
router.post(
  "/check",
  KIOSK,
  handle<AuthRequest>(async (req, res) => {
    const schoolId = req.user!.schoolId!;
    const challenge = readChallenge(req);
    const result = Array.isArray(req.body?.embedding)
      ? validateClientEmbedding(req.body, challenge)
      : await processFrames(req.body?.frames, challenge);
    if (!result.ok || !result.embedding) {
      return res.status(422).json({ success: false, message: result.message ?? "تعذّر التعرّف", reason: result.reason });
    }
    const { best, candidates, threshold } = await findBestMatch(schoolId, result.embedding, result.model);
    if (!best || best.score < threshold) {
      void audit({ userId: req.user!.id, action: "ACCESS_DENIED", entityType: "face_check", entityId: schoolId,
        details: { reason: "NO_MATCH", bestScore: best ? Number(best.score.toFixed(3)) : null, candidates }, req });
      // Keep the probe (encrypted) for 15 minutes so the person can say who they are; the principal then confirms
      // or denies → a labelled score for calibrating the threshold (and the person's attendance is not lost).
      await pool.query(
        "DELETE FROM face_rejected_attempts WHERE status = 'UNCLAIMED' AND created_at < now() - interval '15 minutes'");
      const enc = encryptVector(result.embedding);
      const at = await pool.query(
        `INSERT INTO face_rejected_attempts (school_id, created_by, model, probe_ciphertext, probe_iv, probe_auth_tag)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [schoolId, req.user!.id, result.model ?? "sface-2021dec", enc.ciphertext, enc.iv, enc.authTag]
      );
      return res.status(422).json({
        success: false, reason: "NO_MATCH", attemptId: Number(at.rows[0].id),
        message: "لم يتم التعرّف على الوجه — اختر اسمك لإرسال المحاولة إلى مدير المدرسة للتأكيد",
      });
    }

    // IN or OUT: opposite of the person's last accepted event today (first scan of the day = IN)
    const last = await pool.query(
      `SELECT event_type FROM attendance_events
        WHERE employee_assignment_id = $1 AND verification_status = 'ACCEPTED'
          AND (event_time AT TIME ZONE 'Asia/Damascus')::date = (now() AT TIME ZONE 'Asia/Damascus')::date
        ORDER BY event_time DESC LIMIT 1`,
      [best.row.assignment_id]
    );
    const eventType = last.rows[0]?.event_type === "IN" ? "OUT" : "IN";
    const ins = await pool.query(
      `INSERT INTO attendance_events (employee_assignment_id, event_type, event_time, verification_method, match_score, verification_status, device_label)
       VALUES ($1, $2, now(), 'FACE', $3, 'ACCEPTED', $4) RETURNING to_char(event_time AT TIME ZONE 'Asia/Damascus', 'HH24:MI') AS at`,
      [best.row.assignment_id, eventType, Number(best.score.toFixed(4)), `kiosk:user${req.user!.id}`]
    );
    const duplicate = ins.rowCount === 0;
    res.json({
      success: true,
      message: duplicate ? "تم تسجيل حركتك قبل لحظات" : eventType === "IN" ? "تم تسجيل الدخول" : "تم تسجيل الخروج",
      data: {
        fullName: best.row.full_name,
        employeeNumber: best.row.employee_number,
        positionType: best.row.position_type,
        eventType,
        at: ins.rows[0]?.at ?? null,
        score: Number(best.score.toFixed(3)),
        duplicate,
      },
    });
  })
);

// ---------------------------------------------------------------- offline attendance: sync + review queue (ATT-21)
// The kiosk sends the captures it stored while the internet was down (max 5 per call, oldest first).
router.post(
  "/sync",
  KIOSK,
  handle<AuthRequest>(async (req, res) => {
    const list = req.body?.captures as IncomingCapture[] | undefined;
    const deviceNow = Date.parse(String(req.body?.deviceNow ?? ""));
    if (!Array.isArray(list) || list.length < 1 || list.length > 5) throw new HttpError(400, "أرسل من 1 إلى 5 لقطات في الطلب الواحد");
    if (Number.isNaN(deviceNow)) throw new HttpError(400, "وقت الجهاز غير صالح");
    const skewSeconds = Math.round((Date.now() - deviceNow) / 1000); // server time − device time (clock drift)
    const sorted = [...list].sort((a, b) => Date.parse(a?.capturedAt) - Date.parse(b?.capturedAt));
    const results = [];
    for (const c of sorted) results.push(await processOfflineCapture(req.user!, c, skewSeconds));
    const accepted = results.filter((r) => r.status === "ACCEPTED").length;
    void audit({ userId: req.user!.id, action: "DATA_CREATE", entityType: "offline_sync", entityId: req.user!.schoolId!,
      details: { received: results.length, accepted, needsReview: results.filter((r) => r.status === "NEEDS_REVIEW").length, skewSeconds }, req });
    res.json({ success: true, data: { skewSeconds, results } });
  })
);

const PRINCIPAL = requireRole("SCHOOL_PRINCIPAL");

router.get(
  "/offline/review",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    res.json({ success: true, data: await listReview(req.user!.schoolId!) });
  })
);

router.get(
  "/offline/:id/preview",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const frames = await loadFrames(req.user!.schoolId!, id);
    void audit({ userId: req.user!.id, action: "FACE_CAPTURE_VIEW", entityType: "offline_capture", entityId: id, req });
    // the first frame is the frontal one (the person looking at the camera)
    if (!frames[0]) throw new HttpError(404, "لا توجد صورة لهذه اللقطة — سُجّل متجه الوجه فقط (لا تُحفظ صور)");
    res.json({ success: true, data: { image: frames[0] } });
  })
);

router.post(
  "/offline/:id/resolve",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const out = await resolveCapture(req.user!, id, req.body ?? {});
    void audit({ userId: req.user!.id, action: "DATA_UPDATE", entityType: "offline_capture", entityId: id, details: { decision: out.status }, req });
    res.json({ success: true, message: out.status === "RESOLVED" ? "تم اعتماد الحركة وتسجيلها" : "تم رفض اللقطة وحذفها", data: out });
  })
);

// ---------------------------------------------------------------- rejected attempts → principal review (threshold calibration)
// 1) the kiosk: after NO_MATCH the person picks their name; the score against THAT person's enrolment is stored
//    and the probe vector is dropped.
router.post(
  "/attempts/:id/claim",
  KIOSK,
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const eaId = requireId(req.body?.employeeAssignmentId, "الموظف");
    const at = await pool.query(
      `SELECT * FROM face_rejected_attempts
        WHERE id = $1 AND school_id = $2 AND created_by = $3 AND status = 'UNCLAIMED' AND created_at > now() - interval '15 minutes'`,
      [id, req.user!.schoolId, req.user!.id]
    );
    if (!at.rowCount) throw new HttpError(404, "انتهت مهلة هذه المحاولة — أعد التسجيل بالوجه");
    const row = at.rows[0];
    const emp = await pool.query(
      `SELECT ea.employee_id, e.full_name, fe.ciphertext, fe.iv, fe.auth_tag, fe.model
         FROM employee_assignments ea JOIN employees e ON e.id = ea.employee_id
         LEFT JOIN face_embeddings fe ON fe.employee_id = ea.employee_id
        WHERE ea.id = $1 AND ea.school_id = $2 AND ea.is_active`,
      [eaId, req.user!.schoolId]
    );
    if (!emp.rowCount) throw new HttpError(404, "الموظف لا يتبع لهذه المدرسة");
    const e = emp.rows[0];
    let score = 0; // not enrolled, or enrolled with another model → no comparable score
    if (e.ciphertext && e.model === row.model) {
      const probe = decryptVector(row.probe_ciphertext, row.probe_iv, row.probe_auth_tag);
      score = similarity(row.model, probe, decryptVector(e.ciphertext, e.iv, e.auth_tag));
    }
    await pool.query(
      `UPDATE face_rejected_attempts SET status = 'PENDING', claimed_employee_id = $2, claimed_assignment_id = $3, score = $4,
              probe_ciphertext = NULL, probe_iv = NULL, probe_auth_tag = NULL
        WHERE id = $1`,
      [id, e.employee_id, eaId, Number(score.toFixed(4))]
    );
    res.json({ success: true, message: `أُرسلت المحاولة إلى مدير المدرسة للتأكيد — ${e.full_name}` });
  })
);

// 2) the principal: pending attempts + the last 30 reviewed ones
router.get(
  "/attempts",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const r = await pool.query(
      `SELECT fa.id, fa.status, fa.score::float AS score, fa.model, fa.review_note,
              to_char(fa.created_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS created_at,
              to_char(fa.reviewed_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS reviewed_at,
              e.full_name, e.employee_number, ea.position_type,
              (SELECT COUNT(*) FROM face_rejected_attempts x
                WHERE x.claimed_employee_id = fa.claimed_employee_id AND x.status <> 'UNCLAIMED'
                  AND x.created_at > now() - interval '30 days')::int AS attempts_30d
         FROM face_rejected_attempts fa
         JOIN employee_assignments ea ON ea.id = fa.claimed_assignment_id
         JOIN employees e ON e.id = fa.claimed_employee_id
        WHERE fa.school_id = $1 AND fa.status <> 'UNCLAIMED'
        ORDER BY fa.status <> 'PENDING', fa.created_at DESC
        LIMIT 60`,
      [req.user!.schoolId]
    );
    const threshold = await matchThreshold();
    res.json({ success: true, data: { threshold, attempts: r.rows } });
  })
);

// 3) confirm → the attendance event is recorded (as a principal-confirmed entry); deny → nothing is recorded
router.post(
  "/attempts/:id/review",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const decision = String(req.body?.decision ?? "");
    if (decision !== "CONFIRM" && decision !== "DENY") throw new HttpError(400, "القرار يجب أن يكون تأكيداً أو رفضاً");
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 300) : "";
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const at = await client.query(
        "SELECT * FROM face_rejected_attempts WHERE id = $1 AND school_id = $2 AND status = 'PENDING' FOR UPDATE",
        [id, req.user!.schoolId]
      );
      if (!at.rowCount) throw new HttpError(404, "المحاولة غير موجودة أو رُوجعت سابقاً");
      const row = at.rows[0];
      let eventId: number | null = null;
      if (decision === "CONFIRM") {
        const last = await client.query(
          `SELECT event_type FROM attendance_events
            WHERE employee_assignment_id = $1 AND verification_status = 'ACCEPTED' AND event_time < $2
              AND (event_time AT TIME ZONE 'Asia/Damascus')::date = ($2::timestamptz AT TIME ZONE 'Asia/Damascus')::date
            ORDER BY event_time DESC LIMIT 1`,
          [row.claimed_assignment_id, row.created_at]
        );
        const ins = await client.query(
          `INSERT INTO attendance_events (employee_assignment_id, event_type, event_time, verification_method, recorded_by,
                                          manual_reason, match_score, verification_status, device_label)
           VALUES ($1, $2, $3, 'MANUAL', $4, $5, $6, 'ACCEPTED', $7) RETURNING id`,
          [row.claimed_assignment_id, last.rows[0]?.event_type === "IN" ? "OUT" : "IN", row.created_at, req.user!.id,
            `تأكيد المدير لمحاولة وجه لم تُقبل آلياً (درجة ${Number(row.score).toFixed(2)})${note ? " — " + note : ""}`,
            row.score, `kiosk-review:attempt${id}`]
        );
        eventId = ins.rows[0] ? Number(ins.rows[0].id) : null;
      }
      await client.query(
        `UPDATE face_rejected_attempts SET status = $2, reviewed_by = $3, reviewed_at = now(), review_note = $4, attendance_event_id = $5
          WHERE id = $1`,
        [id, decision === "CONFIRM" ? "CONFIRMED" : "DENIED", req.user!.id, note || null, eventId]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    void audit({ userId: req.user!.id, action: "DATA_UPDATE", entityType: "face_attempt", entityId: id, details: { decision }, req });
    res.json({ success: true, message: decision === "CONFIRM" ? "تم التأكيد وتسجيل الحركة" : "تم رفض المحاولة — لم تُسجَّل أي حركة" });
  })
);

// ---------------------------------------------------------------- Otsu calibration of the match threshold
router.get(
  "/calibration",
  requireRole("DIRECTORATE_ADMIN", "MINISTRY_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const model = FACE_MODELS.includes(String(req.query.model) as (typeof FACE_MODELS)[number]) ? String(req.query.model) : FACE_MODELS[0];
    res.json({ success: true, data: await faceCalibration(req.user!, model) });
  })
);

export default router;
