import { Router } from "express";
import crypto from "node:crypto";
import pool from "../config/database.js";
import { AuthRequest, AuthenticatedUser, authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { audit } from "../services/audit.service.js";
import { HttpError, handle, requireId, requireString } from "../utils/http.js";

// Requests that a directorate sends to the ministry (budget, staff, buildings...). Same life cycle as the school requests:
// the directorate writes and submits, the ministry reviews and decides, only the directorate closes a completed request.
const router = Router();
router.use(authenticateToken, requireRole("DIRECTORATE_ADMIN", "MINISTRY_ADMIN"));

const TYPES = ["BUDGET", "TEACHERS", "BUILDINGS", "TEXTBOOKS", "EQUIPMENT", "POLICY", "OTHER"];
const STATUS_LABEL: Record<string, string> = {
  DRAFT: "مسودة", SUBMITTED: "تم التقديم", UNDER_REVIEW: "قيد المراجعة", RETURNED: "مُعاد للتوضيح",
  APPROVED: "مقبول", REJECTED: "مرفوض", IN_PROGRESS: "قيد التنفيذ", COMPLETED: "تم التنفيذ", CLOSED: "مغلق",
};
const TRANSITIONS: Record<string, { from: string[]; to: string; by: "DIRECTORATE" | "MINISTRY"; note?: string }> = {
  submit:   { from: ["DRAFT"], to: "SUBMITTED", by: "DIRECTORATE" },
  review:   { from: ["SUBMITTED"], to: "UNDER_REVIEW", by: "MINISTRY" },
  return:   { from: ["SUBMITTED", "UNDER_REVIEW"], to: "RETURNED", by: "MINISTRY", note: "يرجى كتابة المطلوب توضيحه" },
  reply:    { from: ["RETURNED"], to: "UNDER_REVIEW", by: "DIRECTORATE", note: "يرجى كتابة ردّ المديرية" },
  approve:  { from: ["SUBMITTED", "UNDER_REVIEW"], to: "APPROVED", by: "MINISTRY" },
  reject:   { from: ["SUBMITTED", "UNDER_REVIEW"], to: "REJECTED", by: "MINISTRY", note: "سبب الرفض مطلوب" },
  start:    { from: ["APPROVED"], to: "IN_PROGRESS", by: "MINISTRY" },
  complete: { from: ["APPROVED", "IN_PROGRESS"], to: "COMPLETED", by: "MINISTRY" },
  confirm:  { from: ["COMPLETED"], to: "CLOSED", by: "DIRECTORATE" },
};

const isMinistry = (u: AuthenticatedUser) => u.role === "MINISTRY_ADMIN";

const LIST_SQL = `
  SELECT mr.id, mr.request_number, mr.directorate_id, d.name AS directorate_name, mr.request_type, mr.title, mr.description, mr.severity, mr.status,
         u.full_name AS created_by_name,
         to_char(mr.submitted_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD') AS submitted_date,
         to_char(mr.updated_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS updated_at,
         FLOOR(EXTRACT(EPOCH FROM now() - COALESCE(mr.submitted_at, mr.created_at)) / 86400)::int AS waiting_days
    FROM ministry_requests mr JOIN directorates d ON d.id = mr.directorate_id JOIN users u ON u.id = mr.created_by`;

async function load(u: AuthenticatedUser, id: number) {
  const r = await pool.query(`${LIST_SQL} WHERE mr.id = $1`, [id]);
  const row = r.rows[0];
  if (!row) throw new HttpError(404, "الطلب غير موجود");
  if (isMinistry(u)) { if (row.status === "DRAFT") throw new HttpError(404, "الطلب غير موجود"); }
  else if (Number(row.directorate_id) !== u.directorateId) throw new HttpError(404, "الطلب غير موجود");
  return row;
}

function parseBody(b: Record<string, unknown> = {}) {
  const type = String(b.requestType ?? "");
  if (!TYPES.includes(type)) throw new HttpError(400, "نوع الطلب غير صالح");
  const severity = Number(b.severity ?? 3);
  if (!Number.isInteger(severity) || severity < 1 || severity > 5) throw new HttpError(400, "الأهمية بين 1 و5");
  return { type, severity, title: requireString(b.title, "عنوان الطلب", 200), description: requireString(b.description, "وصف الطلب", 5000) };
}

async function notify(title: string, body: string | undefined, link: string, to: "MINISTRY" | { directorateId: number }) {
  if (to === "MINISTRY") {
    const m = await pool.query(`SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'MINISTRY_ADMIN' AND u.is_active`);
    for (const row of m.rows) await pool.query("INSERT INTO notifications (user_id, title, body, link) VALUES ($1, $2, $3, $4)", [row.id, title, body ?? null, link]);
  } else {
    await pool.query("INSERT INTO notifications (directorate_id, title, body, link) VALUES ($1, $2, $3, $4)", [to.directorateId, title, body ?? null, link]);
  }
}

// ---------------------------------------------------------------- list / detail
router.get(
  "/",
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const status = req.query.status ? String(req.query.status) : null;
    const r = isMinistry(u)
      ? await pool.query(`${LIST_SQL} WHERE mr.status <> 'DRAFT' AND ($1::text IS NULL OR mr.status = $1) ORDER BY (mr.status IN ('SUBMITTED','UNDER_REVIEW')) DESC, mr.severity DESC, mr.updated_at DESC`, [status])
      : await pool.query(`${LIST_SQL} WHERE mr.directorate_id = $1 AND ($2::text IS NULL OR mr.status = $2) ORDER BY mr.updated_at DESC`, [u.directorateId, status]);
    res.json({ success: true, data: r.rows });
  })
);

router.get(
  "/:id",
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const row = await load(req.user!, id);
    const history = await pool.query(
      `SELECT h.old_status, h.new_status, h.notes, u.full_name AS by_name, to_char(h.changed_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS at
         FROM ministry_request_history h JOIN users u ON u.id = h.changed_by WHERE h.request_id = $1 ORDER BY h.changed_at, h.id`, [id]);
    const comments = await pool.query(
      `SELECT c.id, c.body, u.full_name AS author, ro.name AS role, to_char(c.created_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS at
         FROM ministry_request_comments c JOIN users u ON u.id = c.author_id JOIN roles ro ON ro.id = u.role_id WHERE c.request_id = $1 ORDER BY c.created_at`, [id]);
    res.json({ success: true, data: { ...row, history: history.rows, comments: comments.rows } });
  })
);

// ---------------------------------------------------------------- directorate: write drafts
router.post(
  "/",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const b = parseBody(req.body);
    const number = `MIN-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const r = await pool.query(
      `INSERT INTO ministry_requests (request_number, directorate_id, created_by, request_type, title, description, severity)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, request_number`,
      [number, u.directorateId, u.id, b.type, b.title, b.description, b.severity]
    );
    await pool.query("INSERT INTO ministry_request_history (request_id, old_status, new_status, changed_by) VALUES ($1, NULL, 'DRAFT', $2)", [r.rows[0].id, u.id]);
    void audit({ userId: u.id, action: "DATA_CREATE", entityType: "ministry_request", entityId: r.rows[0].id, req });
    res.status(201).json({ success: true, message: `تم حفظ المسودة برقم ${r.rows[0].request_number}`, data: r.rows[0] });
  })
);

router.put(
  "/:id",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const cur = await load(req.user!, id);
    if (cur.status !== "DRAFT") throw new HttpError(409, "لا يمكن تعديل الطلب بعد تقديمه");
    const b = parseBody(req.body);
    await pool.query("UPDATE ministry_requests SET request_type=$1, title=$2, description=$3, severity=$4, updated_at=now() WHERE id=$5", [b.type, b.title, b.description, b.severity, id]);
    res.json({ success: true, message: "تم حفظ التعديلات" });
  })
);

router.delete(
  "/:id",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const id = requireId(req.params.id);
    const cur = await load(req.user!, id);
    if (cur.status !== "DRAFT") throw new HttpError(409, "يمكن حذف المسودة فقط");
    await pool.query("DELETE FROM ministry_requests WHERE id = $1", [id]);
    res.json({ success: true, message: "تم حذف المسودة" });
  })
);

// ---------------------------------------------------------------- transitions and comments
router.post(
  "/:id/actions/:action",
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const id = requireId(req.params.id);
    const t = TRANSITIONS[String(req.params.action)];
    if (!t) throw new HttpError(400, "إجراء غير معروف");
    if ((t.by === "MINISTRY") !== isMinistry(u)) throw new HttpError(403, t.by === "MINISTRY" ? "هذا الإجراء للوزارة فقط" : "هذا الإجراء للمديرية فقط");
    const cur = await load(u, id);
    if (!t.from.includes(cur.status)) throw new HttpError(409, `لا يمكن تنفيذ هذا الإجراء والطلب بحالة «${STATUS_LABEL[cur.status]}»`);
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    if (t.note && !note) throw new HttpError(400, t.note);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE ministry_requests SET status = $1::varchar, updated_at = now(),
                submitted_at = CASE WHEN $1::varchar = 'SUBMITTED' THEN COALESCE(submitted_at, now()) ELSE submitted_at END,
                closed_at = CASE WHEN $1::varchar IN ('CLOSED', 'REJECTED') THEN now() ELSE closed_at END WHERE id = $2`, [t.to, id]);
      await client.query("INSERT INTO ministry_request_history (request_id, old_status, new_status, changed_by, notes) VALUES ($1, $2, $3, $4, $5)", [id, cur.status, t.to, u.id, note || null]);
      await client.query("COMMIT");
    } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
    const title = `الطلب ${cur.request_number}: ${STATUS_LABEL[t.to]}`;
    if (isMinistry(u)) await notify(title, note || undefined, `/ministry-requests?open=${id}`, { directorateId: Number(cur.directorate_id) });
    else await notify(`${cur.directorate_name} — ${title}`, note || undefined, `/ministry-requests?open=${id}`, "MINISTRY");
    void audit({ userId: u.id, action: "REQUEST_STATUS_CHANGE", entityType: "ministry_request", entityId: id, details: { action: req.params.action, to: t.to }, req });
    res.json({ success: true, message: `تم: ${STATUS_LABEL[t.to]}` });
  })
);

router.post(
  "/:id/comments",
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const id = requireId(req.params.id);
    const cur = await load(u, id);
    if (cur.status === "DRAFT") throw new HttpError(409, "لا يمكن التعليق على مسودة");
    const body = requireString(req.body?.body, "التعليق", 2000);
    await pool.query("INSERT INTO ministry_request_comments (request_id, author_id, body) VALUES ($1, $2, $3)", [id, u.id, body]);
    if (isMinistry(u)) await notify(`تعليق على الطلب ${cur.request_number}`, body, `/ministry-requests?open=${id}`, { directorateId: Number(cur.directorate_id) });
    else await notify(`${cur.directorate_name} — تعليق على ${cur.request_number}`, body, `/ministry-requests?open=${id}`, "MINISTRY");
    res.status(201).json({ success: true, message: "تمت إضافة التعليق" });
  })
);

export default router;
