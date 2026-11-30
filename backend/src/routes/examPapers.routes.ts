import { Router } from "express";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import pool from "../config/database.js";
import { AuthRequest, authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { audit } from "../services/audit.service.js";
import { decryptBlob, encryptBlob } from "../services/face.service.js";
import { HttpError, handle, requireId, requireString } from "../utils/http.js";

// Question papers (quiz / exam) a teacher sends straight to the principal of the school.
// Confidential: the file is encrypted at rest and only the uploading teacher and the school's principal can read it
// (not the deputy, not the directorate). Every download is recorded in the audit log.
const router = Router();
router.use(authenticateToken);

const UPLOAD_DIR = path.resolve("uploads", "exams");
const MAX_FILE = 5 * 1024 * 1024;
const ALLOWED: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
const TEACHER = requireRole("TEACHER");
const PRINCIPAL = requireRole("SCHOOL_PRINCIPAL");

const LIST_SQL = `
  SELECT ep.id, ep.kind, ep.term, ep.exam_date, ep.title, ep.notes, ep.file_name, ep.file_size, ep.revision, ep.status,
         ep.principal_notes, to_char(ep.created_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS created_at,
         to_char(ep.decided_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS decided_at,
         u.full_name AS teacher_name, sb.name AS subject_name, c.name AS class_name, sc.name AS section_name
    FROM exam_papers ep
    JOIN users u ON u.id = ep.uploader_user_id
    JOIN subjects sb ON sb.id = ep.subject_id
    JOIN sections sc ON sc.id = ep.section_id
    JOIN classes c ON c.id = sc.class_id`;

async function storeFile(paperId: number, file: unknown) {
  const f = file as { fileName?: unknown; mimeType?: unknown; dataBase64?: unknown } | undefined;
  const name = requireString(f?.fileName, "اسم الملف", 200).replace(/[\\/:*?"<>|]/g, "_");
  const ext = ALLOWED[String(f?.mimeType ?? "")];
  if (!ext) throw new HttpError(400, "نوع الملف غير مسموح (PDF أو Word فقط)");
  const data = Buffer.from(String(f?.dataBase64 ?? "").replace(/^data:[^,]+,/, ""), "base64");
  if (!data.length || data.length > MAX_FILE) throw new HttpError(400, "حجم الملف يجب أن يكون أقل من 5 ميغابايت");
  const enc = encryptBlob(data);
  const dir = path.join(UPLOAD_DIR, String(paperId));
  await fs.mkdir(dir, { recursive: true });
  const stored = path.join(dir, `${crypto.randomUUID()}.enc`);
  await fs.writeFile(stored, enc.data);
  return { name, type: String(f!.mimeType), size: data.length, rel: path.relative(UPLOAD_DIR, stored), iv: enc.iv, tag: enc.tag };
}

async function notifyPrincipal(schoolId: number, title: string, body: string) {
  const p = await pool.query(
    `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'SCHOOL_PRINCIPAL' AND u.school_id = $1 AND u.is_active`, [schoolId]);
  for (const row of p.rows) {
    await pool.query("INSERT INTO notifications (user_id, title, body, link) VALUES ($1, $2, $3, '/exam-papers')", [row.id, title, body]);
  }
}

// ---------------------------------------------------------------- teacher: what he may send papers for
router.get(
  "/meta",
  TEACHER,
  handle<AuthRequest>(async (req, res) => {
    const r = await pool.query(
      `SELECT DISTINCT ta.section_id, ta.subject_id, c.name AS class_name, sc.name AS section_name, sb.name AS subject_name
         FROM teaching_assignments ta
         JOIN employee_assignments ea ON ea.id = ta.employee_assignment_id AND ea.is_active AND ea.employee_id = $1
         JOIN sections sc ON sc.id = ta.section_id JOIN classes c ON c.id = sc.class_id
         JOIN subjects sb ON sb.id = ta.subject_id
        WHERE ta.is_active ORDER BY c.name, sc.name, sb.name`,
      [req.user!.employeeId]
    );
    res.json({ success: true, data: r.rows });
  })
);

// ---------------------------------------------------------------- list: teacher = own papers, principal = the school's
router.get(
  "/",
  requireRole("TEACHER", "SCHOOL_PRINCIPAL"),
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const r = u.role === "TEACHER"
      ? await pool.query(`${LIST_SQL} WHERE ep.uploader_user_id = $1 ORDER BY ep.created_at DESC`, [u.id])
      : await pool.query(`${LIST_SQL} WHERE ep.school_id = $1 ORDER BY (ep.status = 'SUBMITTED') DESC, ep.created_at DESC`, [u.schoolId]);
    res.json({ success: true, data: r.rows });
  })
);

// ---------------------------------------------------------------- teacher: send a paper
router.post(
  "/",
  TEACHER,
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const b = req.body ?? {};
    const kind = String(b.kind);
    if (!["QUIZ", "EXAM"].includes(kind)) throw new HttpError(400, "نوع النموذج: مذاكرة أو فحص");
    const subjectId = requireId(b.subjectId, "المادة");
    const sectionId = requireId(b.sectionId, "الشعبة");
    const term = Number(b.term);
    if (![1, 2].includes(term)) throw new HttpError(400, "الفصل 1 أو 2");
    const date = b.examDate ? String(b.examDate) : null;
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, "تاريخ غير صالح");
    // a teacher can only send papers for the sections and subjects he actually teaches
    const owns = await pool.query(
      `SELECT ea.school_id FROM teaching_assignments ta
         JOIN employee_assignments ea ON ea.id = ta.employee_assignment_id AND ea.is_active AND ea.employee_id = $1
        WHERE ta.is_active AND ta.section_id = $2 AND ta.subject_id = $3 LIMIT 1`,
      [u.employeeId, sectionId, subjectId]
    );
    if (!owns.rowCount) throw new HttpError(403, "لا تُدرّس هذه المادة لهذه الشعبة");
    const schoolId = Number(owns.rows[0].school_id);

    const ins = await pool.query(
      `INSERT INTO exam_papers (school_id, uploader_user_id, kind, subject_id, section_id, term, exam_date, title, notes,
                                file_name, file_path, file_type, file_size, file_iv, file_tag)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', 'pending', 'pending', 0, '\\x00', '\\x00') RETURNING id`,
      [schoolId, u.id, kind, subjectId, sectionId, term, date, requireString(b.title, "العنوان", 200), b.notes ? String(b.notes).slice(0, 2000) : null]
    );
    const id = Number(ins.rows[0].id);
    try {
      const f = await storeFile(id, b.file);
      await pool.query("UPDATE exam_papers SET file_name=$1, file_path=$2, file_type=$3, file_size=$4, file_iv=$5, file_tag=$6 WHERE id=$7",
        [f.name, f.rel, f.type, f.size, f.iv, f.tag, id]);
    } catch (e) {
      await pool.query("DELETE FROM exam_papers WHERE id = $1", [id]);
      throw e;
    }
    await notifyPrincipal(schoolId, `${kind === "EXAM" ? "نموذج أسئلة فحص" : "نموذج أسئلة مذاكرة"} جديد`, String(b.title).slice(0, 120));
    void audit({ userId: u.id, action: "DATA_CREATE", entityType: "exam_paper", entityId: id, req });
    res.status(201).json({ success: true, message: "تم إرسال النموذج إلى المدير", data: { id } });
  })
);

// ---------------------------------------------------------------- teacher: send a corrected file after the principal returned it
router.post(
  "/:id/resubmit",
  TEACHER,
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const cur = await pool.query("SELECT school_id, status, title FROM exam_papers WHERE id = $1 AND uploader_user_id = $2", [id, req.user!.id]);
    if (!cur.rowCount) throw new HttpError(404, "النموذج غير موجود");
    if (cur.rows[0].status !== "RETURNED") throw new HttpError(409, "يمكن إعادة الإرسال فقط بعد أن يعيد المدير النموذج");
    const f = await storeFile(id, req.body?.file);
    await pool.query(
      `UPDATE exam_papers SET file_name=$1, file_path=$2, file_type=$3, file_size=$4, file_iv=$5, file_tag=$6, revision = revision + 1,
              status='SUBMITTED', principal_notes=NULL, decided_by=NULL, decided_at=NULL, updated_at=now() WHERE id=$7`,
      [f.name, f.rel, f.type, f.size, f.iv, f.tag, id]
    );
    await notifyPrincipal(Number(cur.rows[0].school_id), "نموذج أسئلة مُعدَّل", String(cur.rows[0].title).slice(0, 120));
    res.json({ success: true, message: "تم إرسال النسخة المعدّلة إلى المدير" });
  })
);

// ---------------------------------------------------------------- principal: receive or return
router.post(
  "/:id/decide",
  PRINCIPAL,
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const action = String(req.body?.action);
    if (!["RECEIVE", "RETURN"].includes(action)) throw new HttpError(400, "إجراء غير صالح");
    const notes = action === "RETURN" ? requireString(req.body?.notes, "سبب الإعادة", 1000) : null;
    const cur = await pool.query("SELECT uploader_user_id, status, title FROM exam_papers WHERE id = $1 AND school_id = $2", [id, req.user!.schoolId]);
    if (!cur.rowCount) throw new HttpError(404, "النموذج غير موجود");
    if (cur.rows[0].status !== "SUBMITTED") throw new HttpError(409, "تم البت بهذا النموذج مسبقاً");
    await pool.query(
      "UPDATE exam_papers SET status=$1, principal_notes=$2, decided_by=$3, decided_at=now(), updated_at=now() WHERE id=$4",
      [action === "RECEIVE" ? "RECEIVED" : "RETURNED", notes, req.user!.id, id]
    );
    await pool.query("INSERT INTO notifications (user_id, title, body, link) VALUES ($1, $2, $3, '/exam-papers')", [
      cur.rows[0].uploader_user_id,
      action === "RECEIVE" ? "استلم المدير نموذج الأسئلة" : "أعاد المدير نموذج الأسئلة للتعديل",
      `${String(cur.rows[0].title).slice(0, 100)}${notes ? ` — ${notes}` : ""}`,
    ]);
    void audit({ userId: req.user!.id, action: "DATA_UPDATE", entityType: "exam_paper", entityId: id, details: { action }, req });
    res.json({ success: true, message: action === "RECEIVE" ? "تم تأكيد استلام النموذج" : "تمت إعادة النموذج للمعلم" });
  })
);

// ---------------------------------------------------------------- download (principal of the school or the uploading teacher)
router.get(
  "/:id/file",
  requireRole("TEACHER", "SCHOOL_PRINCIPAL"),
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const id = requireId(req.params.id);
    const r = await pool.query("SELECT * FROM exam_papers WHERE id = $1", [id]);
    const p = r.rows[0];
    const allowed = p && (u.role === "TEACHER" ? Number(p.uploader_user_id) === u.id : Number(p.school_id) === u.schoolId);
    if (!allowed) throw new HttpError(404, "النموذج غير موجود");
    const full = path.resolve(UPLOAD_DIR, p.file_path);
    if (!full.startsWith(UPLOAD_DIR + path.sep)) throw new HttpError(400, "مسار غير صالح");
    const plain = decryptBlob(await fs.readFile(full), p.file_iv, p.file_tag);
    void audit({ userId: u.id, action: "EXAM_PAPER_VIEW", entityType: "exam_paper", entityId: id, req });
    res.setHeader("Content-Type", p.file_type);
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(p.file_name)}`);
    res.send(plain);
  })
);

export default router;
