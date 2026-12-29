import { Router } from "express";
import ExcelJS from "exceljs";
import pool from "../config/database.js";
import { AuthRequest, authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { readableSchoolIds } from "../services/scope.service.js";
import { audit } from "../services/audit.service.js";
import { buildWorkbook } from "../services/xlsx.service.js";
import { HttpError, handle, requireId } from "../utils/http.js";

// Top-student grants. The ministry runs the national baccalaureate examination; the directorate uploads the marks of all
// the grade-12 students of its schools (Excel file or one by one). Every student at or above settings.scholarship_min_percent
// appears among the top students, with the school; the first student of each school comes from the same marks.
// The ministry sees counts per directorate only (no names). Decision support only — nothing is awarded by the system.
const router = Router();
router.use(authenticateToken);

const TRACK_LABEL: Record<string, string> = {
  GENERAL_SCIENTIFIC: "علمي", GENERAL_LITERARY: "أدبي", COMMERCIAL: "تجاري", INDUSTRIAL: "صناعي",
};

function parseYear(v: unknown): number {
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new HttpError(400, "سنة الفحص غير صالحة");
  return y;
}
function parseMax(v: unknown): number {
  const m = Number(v ?? 2400);
  if (!(m > 0 && m <= 10000)) throw new HttpError(400, "العلامة العظمى غير صالحة");
  return m;
}

async function minPercent(): Promise<number> {
  const r = await pool.query("SELECT value FROM settings WHERE key = 'scholarship_min_percent'");
  const v = Number(r.rows[0]?.value ?? 95);
  return Number.isFinite(v) ? v : 95;
}

// active grade-12 students of the given schools
const GRADE12 = `FROM student_enrollments se
  JOIN sections sc ON sc.id = se.section_id
  JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
  JOIN students st ON st.id = se.student_id
  JOIN schools s ON s.id = c.school_id
 WHERE se.status = 'ACTIVE'`;

const pct = (t: number, m: number) => Math.round((t / m) * 1000) / 10;

async function results(schoolIds: number[], year: number) {
  const min = await minPercent();
  const schools = await pool.query(
    `SELECT s.id, s.name, COUNT(DISTINCT st.id)::int AS bac_students, COUNT(DISTINCT r.student_id)::int AS uploaded
       FROM student_enrollments se
       JOIN sections sc ON sc.id = se.section_id
       JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
       JOIN students st ON st.id = se.student_id
       JOIN schools s ON s.id = c.school_id
       LEFT JOIN baccalaureate_results r ON r.student_id = st.id AND r.exam_year = $2
      WHERE se.status = 'ACTIVE' AND s.id = ANY($1::bigint[])
      GROUP BY s.id, s.name ORDER BY s.name`,
    [schoolIds, year]
  );
  const marks = await pool.query(
    `SELECT DISTINCT ON (st.id) st.id AS student_id, st.full_name, st.student_number, s.id AS school_id, s.name AS school_name,
            sc.name AS section_name, sc.track, r.total_score::float AS total, r.max_score::float AS max
       FROM baccalaureate_results r
       JOIN students st ON st.id = r.student_id
       JOIN student_enrollments se ON se.student_id = st.id AND se.status = 'ACTIVE'
       JOIN sections sc ON sc.id = se.section_id
       JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
       JOIN schools s ON s.id = c.school_id
      WHERE r.exam_year = $2 AND s.id = ANY($1::bigint[])
      ORDER BY st.id`,
    [schoolIds, year]
  );
  const rows = marks.rows.map((m) => ({
    studentId: Number(m.student_id), name: m.full_name, studentNumber: m.student_number,
    schoolId: Number(m.school_id), schoolName: m.school_name, section: m.section_name,
    track: m.track ? TRACK_LABEL[m.track] ?? m.track : null, total: m.total, max: m.max, percent: pct(m.total, m.max),
  })).sort((a, b) => b.percent - a.percent || b.total - a.total || a.name.localeCompare(b.name, "ar"));
  // rank: equal percentages share a rank
  const above = rows.filter((r) => r.percent >= min).map((r) => ({ ...r, rank: 0 }));
  above.forEach((r, i) => { r.rank = i > 0 && above[i - 1]!.percent === r.percent ? above[i - 1]!.rank : i + 1; });
  const perSchool = schools.rows.map((s) => {
    const mine = rows.filter((r) => r.schoolId === Number(s.id));
    return {
      schoolId: Number(s.id), schoolName: s.name, bacStudents: s.bac_students, uploaded: s.uploaded,
      aboveCount: mine.filter((r) => r.percent >= min).length,
      top: mine[0] ?? null,   // rows are already sorted best first
    };
  });
  return { minPercent: min, above, schools: perSchool, all: rows };
}

async function scopeSchools(u: AuthRequest["user"]): Promise<number[]> {
  return (await readableSchoolIds(u!)) ?? [];
}

/** The student must be an active grade-12 student of a school in the directorate's scope. */
async function assertBacStudent(u: AuthRequest["user"], studentId: number) {
  const ids = await scopeSchools(u);
  const ok = await pool.query(`SELECT 1 ${GRADE12} AND st.id = $1 AND s.id = ANY($2::bigint[]) LIMIT 1`, [studentId, ids]);
  if (!ok.rowCount) throw new HttpError(400, "الطالب ليس من طلاب البكالوريا في مدارس مديريتك");
}

// ---------------------------------------------------------------- directorate: the list (+ Excel)
router.get(
  "/results",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const year = parseYear(req.query.examYear ?? new Date().getFullYear());
    const data = await results(await scopeSchools(u), year);
    void audit({ userId: u.id, action: "VIEW_SCHOLARSHIP_LIST", entityType: "baccalaureate_results", details: { year }, req });
    if (req.query.format !== "xlsx") {
      const { all: _all, ...rest } = data;
      return res.json({ success: true, data: { examYear: year, ...rest } });
    }
    const buf = await buildWorkbook([
      {
        name: "الأوائل", title: `الطلاب الأوائل — نسبة ${data.minPercent}% فما فوق — فحص ${year}`,
        columns: [
          { header: "الترتيب", key: "rank", width: 9 }, { header: "الطالب", key: "name", width: 26 }, { header: "رقم الطالب", key: "number", width: 14 },
          { header: "المدرسة", key: "school", width: 24 }, { header: "الشعبة", key: "section", width: 16 },
          { header: "المجموع", key: "total", width: 11 }, { header: "العلامة العظمى", key: "max", width: 13 }, { header: "النسبة %", key: "percent", width: 10 },
        ],
        rows: data.above.map((r) => ({ rank: r.rank, name: r.name, number: r.studentNumber ?? "", school: r.schoolName,
          section: `${r.section}${r.track ? ` (${r.track})` : ""}`, total: r.total, max: r.max, percent: r.percent })),
      },
      {
        name: "الأول بكل مدرسة", title: `الطالب الأول بكل مدرسة فيها بكالوريا — فحص ${year}`,
        columns: [
          { header: "المدرسة", key: "school", width: 24 }, { header: "الطالب الأول", key: "name", width: 26 }, { header: "المجموع", key: "total", width: 11 },
          { header: "النسبة %", key: "percent", width: 10 }, { header: "علامات مرفوعة", key: "uploaded", width: 14 }, { header: "طلاب البكالوريا", key: "students", width: 14 },
        ],
        rows: data.schools.map((s) => ({ school: s.schoolName, name: s.top?.name ?? "لم تُرفع العلامات", total: s.top?.total ?? "",
          percent: s.top?.percent ?? "", uploaded: s.uploaded, students: s.bacStudents })),
      },
    ]);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="top-students.xlsx"; filename*=UTF-8''${encodeURIComponent(`الأوائل ${year}.xlsx`)}`);
    res.send(buf);
  })
);

// an Excel template: the grade-12 students of one school (or all the directorate's schools), with their current marks
router.get(
  "/template",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const year = parseYear(req.query.examYear ?? new Date().getFullYear());
    let ids = await scopeSchools(u);
    if (req.query.schoolId) {
      const sid = requireId(req.query.schoolId, "المدرسة");
      if (!ids.includes(sid)) throw new HttpError(403, "المدرسة خارج نطاقك");
      ids = [sid];
    }
    const r = await pool.query(
      `SELECT DISTINCT st.student_number, st.full_name, s.name AS school_name, sc.name AS section_name, sc.track, b.total_score::float AS total
         FROM student_enrollments se
         JOIN sections sc ON sc.id = se.section_id
         JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
         JOIN students st ON st.id = se.student_id
         JOIN schools s ON s.id = c.school_id
         LEFT JOIN baccalaureate_results b ON b.student_id = st.id AND b.exam_year = $2
        WHERE se.status = 'ACTIVE' AND s.id = ANY($1::bigint[])
        ORDER BY s.name, sc.name, st.full_name`,
      [ids, year]
    );
    const buf = await buildWorkbook([{
      name: "العلامات", title: `علامات فحص البكالوريا ${year} — أدخل المجموع لكل طالب ثم ارفع الملف`,
      columns: [
        { header: "رقم الطالب", key: "number", width: 14 }, { header: "الطالب", key: "name", width: 26 }, { header: "المدرسة", key: "school", width: 24 },
        { header: "الشعبة", key: "section", width: 16 }, { header: "المجموع", key: "total", width: 11 },
      ],
      rows: r.rows.map((x) => ({ number: x.student_number, name: x.full_name, school: x.school_name,
        section: `${x.section_name}${x.track ? ` (${TRACK_LABEL[x.track] ?? x.track})` : ""}`, total: x.total ?? "" })),
    }]);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="bac-marks.xlsx"; filename*=UTF-8''${encodeURIComponent(`علامات البكالوريا ${year}.xlsx`)}`);
    res.send(buf);
  })
);

// upload the marks: an Excel file (base64) with the columns «رقم الطالب» and «المجموع»; existing marks are replaced
router.post(
  "/upload",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const year = parseYear(req.body?.examYear);
    const max = parseMax(req.body?.maxScore);
    const b64 = String(req.body?.fileBase64 ?? "").replace(/^data:[^,]*,/, "");
    if (!b64) throw new HttpError(400, "اختر ملف Excel");
    const buf = Buffer.from(b64, "base64");
    if (buf.length > 5 * 1024 * 1024) throw new HttpError(400, "حجم الملف أكبر من 5MB");
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(buf as unknown as ArrayBuffer); } catch { throw new HttpError(400, "الملف ليس ملف Excel صالحاً (.xlsx)"); }
    const ws = wb.worksheets[0];
    if (!ws) throw new HttpError(400, "الملف فارغ");
    // find the header row (the first row with both column names)
    const text = (v: unknown) => String((v as { richText?: { text: string }[] })?.richText?.map((t) => t.text).join("") ?? (v as { result?: unknown })?.result ?? v ?? "").trim();
    let headerRow = 0, numCol = 0, totCol = 0;
    ws.eachRow((row, n) => {
      if (headerRow) return;
      row.eachCell((cell, c) => {
        const t = text(cell.value);
        if (t === "رقم الطالب") numCol = c;
        if (t === "المجموع") totCol = c;
      });
      if (numCol && totCol) headerRow = n; else { numCol = 0; totCol = 0; }
    });
    if (!headerRow) throw new HttpError(400, "لم أجد عمودي «رقم الطالب» و«المجموع» في الملف");
    const ids = await scopeSchools(u);
    const students = await pool.query(`SELECT DISTINCT st.id, st.student_number ${GRADE12} AND s.id = ANY($1::bigint[])`, [ids]);
    const byNumber = new Map(students.rows.map((x) => [String(x.student_number), Number(x.id)]));
    const ok: { id: number; total: number }[] = [];
    const skipped: { row: number; number: string; reason: string }[] = [];
    ws.eachRow((row, n) => {
      if (n <= headerRow) return;
      const num = text(row.getCell(numCol).value);
      const raw = text(row.getCell(totCol).value);
      if (!num && !raw) return;
      if (!raw) return;   // a student with no mark yet: nothing to do
      const total = Number(raw.replace(",", "."));
      const id = byNumber.get(num);
      if (!id) skipped.push({ row: n, number: num, reason: "ليس من طلاب البكالوريا في مدارس مديريتك" });
      else if (!Number.isFinite(total) || total < 0 || total > max) skipped.push({ row: n, number: num, reason: `المجموع بين 0 و${max}` });
      else ok.push({ id, total });
    });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const r of ok) {
        await client.query(
          `INSERT INTO baccalaureate_results (student_id, exam_year, total_score, max_score, imported_by) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (student_id, exam_year) DO UPDATE SET total_score = EXCLUDED.total_score, max_score = EXCLUDED.max_score,
             imported_by = EXCLUDED.imported_by, imported_at = now()`,
          [r.id, year, r.total, max, u.id]);
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
    void audit({ userId: u.id, action: "DATA_UPDATE", entityType: "baccalaureate_results", details: { year, saved: ok.length, skipped: skipped.length }, req });
    res.json({ success: true, message: `تم حفظ ${ok.length} علامة${skipped.length ? ` — ${skipped.length} سطر لم يُحفظ` : ""}`, data: { saved: ok.length, skipped } });
  })
);

// the grade-12 students of one school (to add or fix one mark by hand)
router.get(
  "/candidates",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const schoolId = requireId(req.query.schoolId, "المدرسة");
    if (!(await scopeSchools(req.user)).includes(schoolId)) throw new HttpError(403, "المدرسة خارج نطاقك");
    const r = await pool.query(
      `SELECT DISTINCT st.id, st.full_name, st.student_number, sc.name AS section_name, sc.track ${GRADE12} AND s.id = $1 ORDER BY st.full_name`,
      [schoolId]
    );
    res.json({ success: true, data: r.rows.map((x) => ({ ...x, track: x.track ? TRACK_LABEL[x.track] ?? x.track : null })) });
  })
);

// one mark by hand (add or change)
router.put(
  "/result",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const year = parseYear(req.body?.examYear);
    const studentId = requireId(req.body?.studentId, "الطالب");
    const max = parseMax(req.body?.maxScore);
    const total = Number(req.body?.totalScore);
    if (!Number.isFinite(total) || total < 0 || total > max) throw new HttpError(400, `المجموع بين 0 و${max}`);
    await assertBacStudent(u, studentId);
    await pool.query(
      `INSERT INTO baccalaureate_results (student_id, exam_year, total_score, max_score, imported_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (student_id, exam_year) DO UPDATE SET total_score = EXCLUDED.total_score, max_score = EXCLUDED.max_score,
         imported_by = EXCLUDED.imported_by, imported_at = now()`,
      [studentId, year, total, max, u.id]);
    void audit({ userId: u.id, action: "DATA_UPDATE", entityType: "baccalaureate_results", details: { year, studentId }, req });
    res.json({ success: true, message: "تم حفظ العلامة" });
  })
);

router.delete(
  "/result",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const year = parseYear(req.query.examYear);
    const studentId = requireId(req.query.studentId, "الطالب");
    await assertBacStudent(req.user, studentId);
    await pool.query("DELETE FROM baccalaureate_results WHERE exam_year = $1 AND student_id = $2", [year, studentId]);
    res.json({ success: true, message: "تم حذف العلامة" });
  })
);

// ---------------------------------------------------------------- ministry: counts per directorate, no names
router.get(
  "/summary",
  requireRole("MINISTRY_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const year = parseYear(req.query.examYear ?? new Date().getFullYear());
    const min = await minPercent();
    const r = await pool.query(
      `SELECT d.id, d.name,
              COUNT(DISTINCT st.id)::int AS bac_students,
              COUNT(DISTINCT b.student_id)::int AS uploaded,
              COUNT(DISTINCT b.student_id) FILTER (WHERE b.total_score * 100.0 / b.max_score >= $2)::int AS above,
              ROUND(MAX(b.total_score * 100.0 / b.max_score)::numeric, 1)::float AS best_percent
         FROM directorates d
         JOIN schools s ON s.directorate_id = d.id
         JOIN classes c ON c.school_id = s.id AND c.grade_level = 12
         JOIN sections sc ON sc.class_id = c.id
         JOIN student_enrollments se ON se.section_id = sc.id AND se.status = 'ACTIVE'
         JOIN students st ON st.id = se.student_id
         LEFT JOIN baccalaureate_results b ON b.student_id = st.id AND b.exam_year = $1
        GROUP BY d.id, d.name ORDER BY d.name`,
      [year, min]
    );
    res.json({ success: true, data: { examYear: year, minPercent: min, directorates: r.rows } });
  })
);

export default router;
