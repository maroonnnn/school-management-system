import { Router } from "express";
import pool from "../config/database.js";
import { AuthRequest, authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { readableSchoolIds, resolveReadableSchool } from "../services/scope.service.js";
import { audit } from "../services/audit.service.js";
import { buildWorkbook } from "../services/xlsx.service.js";
import { HttpError, handle, requireId } from "../utils/http.js";
import {
  OUTCOME_LABEL, DECISION_INSERT, computeSchool, countOutcomes, currentYear, decisionInsertValues, executePromotion, getBatch,
  loadRules, nextYearSections, pendingSheets, placeLate, schoolInfo, storedDecisions, suggestedPlan, validatePlan,
} from "../services/promotion.service.js";

// End-of-year results and promotion of the students (migration 020, requested by the user 2026-12-11).
// School: the principal reviews the suggested results (exceptions with a reason, baccalaureate outcome for grade 12), submits
// them to the directorate, then — once approved — plans the sections of the next year and runs the promotion.
// Directorate: sees the rates of every school and approves or returns. Ministry: aggregated numbers per directorate only.
const router = Router();
router.use(authenticateToken);

const SCHOOL_READERS = requireRole("SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY", "DIRECTORATE_ADMIN");
const PRINCIPAL = requireRole("SCHOOL_PRINCIPAL");
const DIRECTORATE = requireRole("DIRECTORATE_ADMIN");

const TRACK_LABEL: Record<string, string> = { GENERAL_SCIENTIFIC: "علمي", GENERAL_LITERARY: "أدبي", COMMERCIAL: "تجاري", INDUSTRIAL: "صناعي" };
const OVERRIDES = ["PROMOTED", "REPEAT", "TRANSFERRED", "PENDING"];
const BACC = ["PASSED", "SUPPLEMENTARY", "FAILED"];

async function notifyDirectorate(directorateId: number, title: string, body: string) {
  await pool.query("INSERT INTO notifications (directorate_id, title, body, link) VALUES ($1, $2, $3, '/promotion')", [directorateId, title, body]);
}
async function notifySchool(schoolId: number, title: string, body: string) {
  await pool.query("INSERT INTO notifications (school_id, title, body, link) VALUES ($1, $2, $3, '/promotion')", [schoolId, title, body]);
}

/** Live rows (file not submitted or returned) or the stored decisions. */
async function schoolView(schoolId: number) {
  const year = await currentYear();
  const rules = await loadRules();
  const batch = await getBatch(schoolId, year.id);
  const locked = batch && batch.status !== "RETURNED";
  const students = locked
    ? await storedDecisions(batch.id)
    : (await computeSchool(schoolId, rules)).map((s) => ({
        id: null, enrollmentId: s.enrollmentId, studentId: s.studentId, studentNumber: s.studentNumber, name: s.name, gradeLevel: s.gradeLevel,
        sectionName: s.sectionName, track: s.track, yearAverage: s.decision.yearAverage, failedSubjects: s.decision.failedSubjects,
        missingSubjects: s.decision.missingSubjects, details: s.decision.details, suggested: s.decision.suggested, outcome: s.decision.outcome,
        targetGrade: s.decision.targetGrade, leavesSchool: s.decision.leavesSchool, reason: s.decision.reason, isException: s.decision.isException,
        override: s.override, bacc: s.bacc, isRepeat: s.isRepeat, newSectionName: null as string | null,
      }));
  // the baccalaureate inputs are also needed after submission (pending grade-12 students are settled later)
  if (locked) {
    const inp = await pool.query("SELECT enrollment_id, bacc_result, supplementary_result FROM promotion_inputs WHERE enrollment_id = ANY($1::bigint[])",
      [students.map((s) => s.enrollmentId)]);
    const m = new Map(inp.rows.map((r) => [Number(r.enrollment_id), { result: r.bacc_result, supplementary: r.supplementary_result }]));
    for (const s of students as { enrollmentId: number; bacc?: unknown }[]) s.bacc = m.get(s.enrollmentId) ?? { result: null, supplementary: null };
  }
  const today = new Date().toISOString().slice(0, 10);
  return { year: { ...year, ended: today >= year.endDate }, rules, batch, students, counts: countOutcomes(students), pendingSheets: await pendingSheets(schoolId) };
}

router.get(
  "/school",
  SCHOOL_READERS,
  handle<AuthRequest>(async (req, res) => {
    const schoolId = await resolveReadableSchool(req.user!, req.query.schoolId);
    const school = await schoolInfo(schoolId);
    const view = await schoolView(schoolId);
    if (req.user!.role === "DIRECTORATE_ADMIN") {
      void audit({ userId: req.user!.id, action: "VIEW_PROMOTION", entityType: "school", entityId: schoolId, req });
    }
    res.json({ success: true, data: { school, ...view } });
  })
);

// Exception / baccalaureate outcome of one student. Before submission: anything. After: only a pending decision, which is then settled.
router.put(
  "/inputs/:enrollmentId",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const enrollmentId = requireId(req.params.enrollmentId);
    const schoolId = req.user!.schoolId!;
    const own = await pool.query(
      `SELECT se.student_id, c.grade_level, sc.track FROM student_enrollments se JOIN sections sc ON sc.id = se.section_id JOIN classes c ON c.id = sc.class_id
        WHERE se.id = $1 AND c.school_id = $2 AND se.status = 'ACTIVE' AND c.academic_year_id = (SELECT id FROM academic_years WHERE is_current)`,
      [enrollmentId, schoolId]
    );
    if (!own.rowCount) throw new HttpError(404, "الطالب غير موجود في مدرستك");
    const grade = Number(own.rows[0].grade_level);
    const b = req.body ?? {};
    const override = b.override === null || b.override === undefined ? null : b.override;
    if (override && (!OVERRIDES.includes(override.outcome) || typeof override.reason !== "string" || override.reason.trim().length < 3)) {
      throw new HttpError(400, "الاستثناء يحتاج نتيجة صحيحة وسبباً واضحاً");
    }
    if (override && grade === 12 && override.outcome === "TRANSFERRED") throw new HttpError(400, "لا يوجد نقل في صف البكالوريا");
    const bacc = b.bacc ?? null;
    if (bacc && ((bacc.result && !BACC.includes(bacc.result)) || (bacc.supplementary && !["PASSED", "FAILED"].includes(bacc.supplementary)))) {
      throw new HttpError(400, "نتيجة الشهادة غير صالحة");
    }
    if (bacc && grade !== 12) throw new HttpError(400, "نتيجة الشهادة الثانوية لصف البكالوريا فقط");

    const year = await currentYear();
    const batch = await getBatch(schoolId, year.id);
    const locked = batch && batch.status !== "RETURNED";
    let decisionRow: { id: number; outcome: string } | null = null;
    if (locked) {
      const d = await pool.query("SELECT id, outcome FROM promotion_decisions WHERE batch_id = $1 AND enrollment_id = $2", [batch.id, enrollmentId]);
      if (!d.rowCount || d.rows[0].outcome !== "PENDING") throw new HttpError(409, "أُرسلت النتائج للمديرية؛ يمكن فقط استكمال نتائج الطلاب المعلّقة");
      if (batch.status === "SUBMITTED") throw new HttpError(409, "النتائج قيد مراجعة المديرية؛ انتظر قرارها");
      decisionRow = { id: Number(d.rows[0].id), outcome: d.rows[0].outcome };
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO promotion_inputs (enrollment_id, outcome_override, override_reason, bacc_result, supplementary_result, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (enrollment_id) DO UPDATE SET outcome_override = EXCLUDED.outcome_override, override_reason = EXCLUDED.override_reason,
           bacc_result = COALESCE(EXCLUDED.bacc_result, promotion_inputs.bacc_result),
           supplementary_result = COALESCE(EXCLUDED.supplementary_result, promotion_inputs.supplementary_result),
           updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [enrollmentId, override?.outcome ?? null, override?.reason?.trim() ?? null, bacc?.result ?? null, bacc?.supplementary ?? null, req.user!.id]
      );
      let settled: string | null = null;
      if (decisionRow) {
        await client.query("COMMIT");
        await client.query("BEGIN");
        const rules = await loadRules();
        const [row] = await computeSchool(schoolId, rules, enrollmentId);
        if (row && row.decision.outcome !== "PENDING") {
          const d = row.decision;
          let newEnrollment: number | null = null;
          if (batch!.status === "EXECUTED" && !d.leavesSchool && d.targetGrade) {
            newEnrollment = await placeLate(client, schoolId, batch!.toYearId!, row.studentId, d.targetGrade, grade >= 10 ? row.track : null, d.outcome === "REPEAT");
          }
          await client.query(
            `UPDATE promotion_decisions SET outcome = $2, suggested_outcome = $3, target_grade = $4, leaves_school = $5, reason = $6,
                    year_average = $7, failed_subjects = $8, missing_subjects = $9, details = $10, is_exception = $11,
                    new_enrollment_id = $12, resolved_by = $13, resolved_at = now()
              WHERE id = $1`,
            [decisionRow.id, d.outcome, d.suggested, d.targetGrade, d.leavesSchool, d.reason, d.yearAverage, d.failedSubjects,
              d.missingSubjects, JSON.stringify(d.details), d.isException, newEnrollment, req.user!.id]
          );
          settled = OUTCOME_LABEL[d.outcome] ?? d.outcome;
        }
      }
      await client.query("COMMIT");
      void audit({ userId: req.user!.id, action: "PROMOTION_INPUT", entityType: "student_enrollment", entityId: enrollmentId, req,
        details: { override: override?.outcome ?? null, bacc: bacc ?? null, settled } });
      res.json({ success: true, message: settled ? `تم استكمال نتيجة الطالب: ${settled}` : "تم الحفظ" });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  })
);

// Submit the results of the whole school to the directorate (freezes the decisions).
router.post(
  "/submit",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const schoolId = req.user!.schoolId!;
    const school = await schoolInfo(schoolId);
    const year = await currentYear();
    const existing = await getBatch(schoolId, year.id);
    if (existing && existing.status !== "RETURNED") throw new HttpError(409, "أُرسلت نتائج هذه السنة للمديرية مسبقاً");
    const rules = await loadRules();
    const rows = await computeSchool(schoolId, rules);
    if (!rows.length) throw new HttpError(400, "لا يوجد طلاب في السنة الحالية");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      let batchId: number;
      if (existing) {
        batchId = existing.id;
        await client.query("DELETE FROM promotion_decisions WHERE batch_id = $1", [batchId]);
        await client.query(
          "UPDATE promotion_batches SET status = 'SUBMITTED', rules = $2, submitted_by = $3, submitted_at = now(), reviewed_by = NULL, reviewed_at = NULL WHERE id = $1",
          [batchId, JSON.stringify(rules), req.user!.id]
        );
      } else {
        const b = await client.query(
          "INSERT INTO promotion_batches (school_id, academic_year_id, rules, submitted_by) VALUES ($1, $2, $3, $4) RETURNING id",
          [schoolId, year.id, JSON.stringify(rules), req.user!.id]
        );
        batchId = Number(b.rows[0].id);
      }
      for (const s of rows) await client.query(DECISION_INSERT, decisionInsertValues(batchId, s));
      await client.query("COMMIT");
      const c = countOutcomes(rows.map((r) => ({ outcome: r.decision.outcome })));
      await notifyDirectorate(school.directorateId, `نتائج نهاية العام — ${school.name}`,
        `أرسلت المدرسة نتائج ${c.total} طالباً للاعتماد: ناجح ${c.PROMOTED + c.GRADUATED}، راسب ${c.REPEAT}، منقول ${c.TRANSFERRED}، معلّق ${c.PENDING}`);
      void audit({ userId: req.user!.id, action: "PROMOTION_SUBMIT", entityType: "promotion_batch", entityId: batchId, req, details: c });
      res.json({ success: true, message: "أُرسلت النتائج إلى المديرية للاعتماد" });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  })
);

// Directorate: files of its schools with their rates.
router.get(
  "/directorate",
  DIRECTORATE,
  handle<AuthRequest>(async (req, res) => {
    const ids = (await readableSchoolIds(req.user!)) ?? [];
    const year = await currentYear();
    const r = await pool.query(
      `SELECT s.id, s.name, s.stage, b.id AS batch_id, b.status,
              to_char(b.submitted_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD') AS submitted_at,
              COUNT(d.id)::int AS total,
              COUNT(d.id) FILTER (WHERE d.outcome IN ('PROMOTED', 'GRADUATED'))::int AS passed,
              COUNT(d.id) FILTER (WHERE d.outcome = 'REPEAT')::int AS repeat,
              COUNT(d.id) FILTER (WHERE d.outcome = 'TRANSFERRED')::int AS transferred,
              COUNT(d.id) FILTER (WHERE d.outcome = 'PENDING')::int AS pending,
              COUNT(d.id) FILTER (WHERE d.is_exception)::int AS exceptions
         FROM schools s
         LEFT JOIN promotion_batches b ON b.school_id = s.id AND b.academic_year_id = $2
         LEFT JOIN promotion_decisions d ON d.batch_id = b.id
        WHERE s.id = ANY($1::bigint[])
        GROUP BY s.id, s.name, s.stage, b.id, b.status, b.submitted_at
        ORDER BY s.name`,
      [ids, year.id]
    );
    res.json({ success: true, data: { year, schools: r.rows } });
  })
);

router.post(
  "/batches/:id/review",
  DIRECTORATE,
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const action = req.body?.action;
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    if (action !== "approve" && action !== "return") throw new HttpError(400, "الإجراء غير صالح");
    if (action === "return" && note.length < 3) throw new HttpError(400, "سبب الإعادة مطلوب");
    const b = await pool.query("SELECT b.school_id, b.status, s.name FROM promotion_batches b JOIN schools s ON s.id = b.school_id WHERE b.id = $1", [id]);
    if (!b.rowCount) throw new HttpError(404, "الملف غير موجود");
    await resolveReadableSchool(req.user!, b.rows[0].school_id);
    if (b.rows[0].status !== "SUBMITTED") throw new HttpError(409, "الملف ليس بانتظار الاعتماد");
    await pool.query("UPDATE promotion_batches SET status = $2, reviewed_by = $3, reviewed_at = now(), review_note = $4 WHERE id = $1",
      [id, action === "approve" ? "APPROVED" : "RETURNED", req.user!.id, note || null]);
    await notifySchool(Number(b.rows[0].school_id), action === "approve" ? "اعتمدت المديرية نتائج نهاية العام" : "أعادت المديرية نتائج نهاية العام",
      action === "approve" ? "يمكنك الآن تجهيز شعب السنة القادمة وتنفيذ الترفيع" : `سبب الإعادة: ${note}`);
    void audit({ userId: req.user!.id, action: action === "approve" ? "PROMOTION_APPROVE" : "PROMOTION_RETURN", entityType: "promotion_batch", entityId: id, req });
    res.json({ success: true, message: action === "approve" ? "تم اعتماد النتائج" : "أُعيدت النتائج إلى المدرسة" });
  })
);

// Ministry (and directorate): aggregated numbers per directorate — no names.
router.get(
  "/summary",
  requireRole("MINISTRY_ADMIN", "DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const year = await currentYear();
    const own = req.user!.role === "DIRECTORATE_ADMIN" ? req.user!.directorateId : null;
    const r = await pool.query(
      `SELECT dr.id, dr.name,
              COUNT(DISTINCT s.id)::int AS schools,
              COUNT(DISTINCT b.id) FILTER (WHERE b.status IN ('SUBMITTED', 'APPROVED', 'EXECUTED'))::int AS submitted,
              COUNT(DISTINCT b.id) FILTER (WHERE b.status IN ('APPROVED', 'EXECUTED'))::int AS approved,
              COUNT(DISTINCT b.id) FILTER (WHERE b.status = 'EXECUTED')::int AS executed,
              COUNT(d.id) FILTER (WHERE b.status IN ('APPROVED', 'EXECUTED'))::int AS total,
              COUNT(d.id) FILTER (WHERE b.status IN ('APPROVED', 'EXECUTED') AND d.outcome IN ('PROMOTED', 'GRADUATED'))::int AS passed,
              COUNT(d.id) FILTER (WHERE b.status IN ('APPROVED', 'EXECUTED') AND d.outcome = 'REPEAT')::int AS repeat,
              COUNT(d.id) FILTER (WHERE b.status IN ('APPROVED', 'EXECUTED') AND d.outcome = 'TRANSFERRED')::int AS transferred,
              COUNT(d.id) FILTER (WHERE b.status IN ('APPROVED', 'EXECUTED') AND d.outcome = 'PENDING')::int AS pending,
              COUNT(d.id) FILTER (WHERE b.status IN ('APPROVED', 'EXECUTED') AND d.outcome = 'GRADUATED')::int AS graduated
         FROM directorates dr
         JOIN schools s ON s.directorate_id = dr.id
         LEFT JOIN promotion_batches b ON b.school_id = s.id AND b.academic_year_id = $1
         LEFT JOIN promotion_decisions d ON d.batch_id = b.id
        WHERE $2::bigint IS NULL OR dr.id = $2
        GROUP BY dr.id, dr.name ORDER BY dr.name`,
      [year.id, own]
    );
    res.json({ success: true, data: { year, directorates: r.rows } });
  })
);

// Next year: suggested plan (after approval) or the sections already created (after the promotion).
router.get(
  "/next-year",
  SCHOOL_READERS,
  handle<AuthRequest>(async (req, res) => {
    const schoolId = await resolveReadableSchool(req.user!, req.query.schoolId);
    const year = await currentYear();
    const batch = await getBatch(schoolId, year.id);
    if (!batch || (batch.status !== "APPROVED" && batch.status !== "EXECUTED")) {
      return res.json({ success: true, data: { status: batch?.status ?? null, plan: null, sections: [] } });
    }
    if (batch.status === "APPROVED") {
      const plan = await suggestedPlan(schoolId, batch.id, await loadRules());
      return res.json({ success: true, data: { status: batch.status, plan, sections: [] } });
    }
    res.json({ success: true, data: { status: batch.status, plan: batch.plan, toYear: batch.toYearName, sections: await nextYearSections(schoolId, batch.toYearId!) } });
  })
);

router.post(
  "/execute",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const schoolId = req.user!.schoolId!;
    const school = await schoolInfo(schoolId);
    const year = await currentYear();
    const batch = await getBatch(schoolId, year.id);
    if (!batch || batch.status !== "APPROVED") throw new HttpError(409, "يجب أن تعتمد المديرية النتائج قبل تنفيذ الترفيع");
    const plan = validatePlan(req.body?.plan, school.stage);
    const r = await executePromotion(schoolId, batch.id, plan, req.user!.id);
    void audit({ userId: req.user!.id, action: "PROMOTION_EXECUTE", entityType: "promotion_batch", entityId: batch.id, req, details: r });
    res.json({ success: true, message: `تم الترفيع: سُجّل ${r.enrolled} طالباً في شعب السنة ${r.toYear} (عدد الشعب: ${r.sections})`, data: r });
  })
);

// Manual move of a student between the sections of the same grade in the next year.
router.put(
  "/next-year/enrollments/:id",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const sectionId = requireId(req.body?.sectionId, "الشعبة");
    const q = (sql: string, v: number) => pool.query(
      `SELECT c.school_id, c.academic_year_id, c.grade_level, sc.track ${sql}`, [v]);
    const from = (await q("FROM student_enrollments se JOIN sections sc ON sc.id = se.section_id JOIN classes c ON c.id = sc.class_id WHERE se.id = $1 AND se.status = 'UPCOMING'", id)).rows[0];
    const to = (await q("FROM sections sc JOIN classes c ON c.id = sc.class_id WHERE sc.id = $1", sectionId)).rows[0];
    if (!from || Number(from.school_id) !== req.user!.schoolId) throw new HttpError(404, "التسجيل غير موجود في مدرستك");
    const key = (x: typeof from) => x && `${x.school_id}|${x.academic_year_id}|${x.grade_level}|${x.track ?? ""}`;
    if (!to || key(from) !== key(to)) throw new HttpError(400, "يمكن النقل فقط بين شعب الصف نفسه (والفرع نفسه) في السنة القادمة");
    await pool.query("UPDATE student_enrollments SET section_id = $2 WHERE id = $1", [id, sectionId]);
    void audit({ userId: req.user!.id, action: "PROMOTION_MOVE", entityType: "student_enrollment", entityId: id, req, details: { sectionId } });
    res.json({ success: true, message: "تم نقل الطالب" });
  })
);

// Promotion log and lists (Excel): decisions by category + the sections of the next year.
router.get(
  "/export",
  SCHOOL_READERS,
  handle<AuthRequest>(async (req, res) => {
    const schoolId = await resolveReadableSchool(req.user!, req.query.schoolId);
    const school = await schoolInfo(schoolId);
    const year = await currentYear();
    const batch = await getBatch(schoolId, year.id);
    if (!batch) throw new HttpError(404, "لم تُرسل نتائج هذه السنة بعد");
    const decisions = await storedDecisions(batch.id);
    const row = (d: (typeof decisions)[number]) => ({
      number: d.studentNumber, name: d.name, from: `${d.gradeLevel} / ${d.sectionName}${d.track ? ` (${TRACK_LABEL[d.track] ?? d.track})` : ""}`,
      average: d.yearAverage, failed: d.failedSubjects, outcome: OUTCOME_LABEL[d.outcome] ?? d.outcome,
      to: d.leavesSchool ? (d.outcome === "GRADUATED" ? "—" : `${d.targetGrade} (مدرسة الحلقة التالية)`) : d.targetGrade ? `${d.targetGrade}${d.newSectionName ? ` / ${d.newSectionName}` : ""}` : "—",
      reason: d.reason, exception: d.isException ? "نعم" : "",
    });
    const columns = [
      { header: "الرقم", key: "number", width: 12 }, { header: "الطالب", key: "name", width: 26 }, { header: "الصف / الشعبة", key: "from", width: 16 },
      { header: "المعدل", key: "average", width: 9 }, { header: "مواد راسبة", key: "failed", width: 9 }, { header: "النتيجة", key: "outcome", width: 20 },
      { header: "إلى", key: "to", width: 22 }, { header: "السبب", key: "reason", width: 50 }, { header: "استثناء", key: "exception", width: 8 },
    ];
    const group = (title: string, outcomes: string[]) => ({
      name: title, title: `${title} — ${school.name} — ${year.name}`, columns, rows: decisions.filter((d) => outcomes.includes(d.outcome)).map(row),
    });
    const sheets = [
      { name: "سجل الترفيع", title: `سجل الترفيع — ${school.name} — ${year.name}`, columns, rows: decisions.map(row) },
      group("الناجحون", ["PROMOTED", "GRADUATED"]), group("الراسبون", ["REPEAT"]), group("المنقولون", ["TRANSFERRED"]), group("المعلّقون", ["PENDING"]),
    ];
    if (batch.status === "EXECUTED" && batch.toYearId) {
      const secs = await nextYearSections(schoolId, batch.toYearId);
      sheets.push({
        name: "شعب السنة القادمة", title: `شعب السنة ${batch.toYearName} — ${school.name}`,
        columns: [{ header: "الصف", key: "grade", width: 8 }, { header: "الشعبة", key: "section", width: 10 }, { header: "الطالب", key: "name", width: 28 },
          { header: "الرقم", key: "number", width: 12 }, { header: "معيد", key: "repeat", width: 8 }] as typeof columns,
        rows: secs.flatMap((s) => s.students.map((st) => ({ grade: s.grade, section: `${s.name}${s.track ? ` (${TRACK_LABEL[s.track] ?? s.track})` : ""}`, name: st.name, number: st.number, repeat: st.isRepeat ? "نعم" : "" }))) as never,
      });
    }
    const buf = await buildWorkbook(sheets as never);
    void audit({ userId: req.user!.id, action: "EXPORT_PROMOTION", entityType: "promotion_batch", entityId: batch.id, req });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="promotion-${schoolId}.xlsx"`);
    res.send(buf);
  })
);

export default router;
