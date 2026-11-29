import { Router, type Response } from "express";
import pool from "../config/database.js";
import { AuthRequest, authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { readableSchoolIds } from "../services/scope.service.js";
import { audit } from "../services/audit.service.js";
import { buildWorkbook } from "../services/xlsx.service.js";
import { HttpError, handle } from "../utils/http.js";

// Scholarship candidates: the top students of every school that has a baccalaureate class, ranked by the total of the
// national baccalaureate exam. The ministry issues the results (imported here by student number); the directorate
// reads the ranking for its own schools. Decision support only — nothing is awarded by the system.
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

// ---------------------------------------------------------------- ministry: import the exam results
router.post(
  "/results",
  requireRole("MINISTRY_ADMIN"),
  handle<AuthRequest>(async (req, res) => {
    const year = parseYear(req.body?.examYear);
    const max = Number(req.body?.maxScore ?? 2400);
    if (!(max > 0 && max <= 10000)) throw new HttpError(400, "العلامة العظمى غير صالحة");
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > 5000) throw new HttpError(400, "أدخل بين 1 و5000 سطر");

    const parsed = rows.map((r: { studentNumber?: unknown; totalScore?: unknown }) => ({
      number: String(r?.studentNumber ?? "").trim(), total: Number(r?.totalScore),
    }));
    const invalid = parsed.filter((r) => !r.number || !Number.isFinite(r.total) || r.total < 0 || r.total > max);
    if (invalid.length) {
      throw new HttpError(400, `${invalid.length} سطر غير صالح (رقم الطالب أو المجموع) — أول سطر: ${invalid[0]!.number || "بلا رقم"}`);
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      let saved = 0;
      const unknown: string[] = [];
      for (const r of parsed) {
        const st = await client.query("SELECT id FROM students WHERE student_number = $1", [r.number]);
        if (!st.rowCount) { unknown.push(r.number); continue; }
        await client.query(
          `INSERT INTO baccalaureate_results (student_id, exam_year, total_score, max_score, imported_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (student_id, exam_year) DO UPDATE
             SET total_score = EXCLUDED.total_score, max_score = EXCLUDED.max_score, imported_by = EXCLUDED.imported_by, imported_at = now()`,
          [st.rows[0].id, year, r.total, max, req.user!.id]
        );
        saved++;
      }
      await client.query("COMMIT");
      void audit({ userId: req.user!.id, action: "DATA_CREATE", entityType: "baccalaureate_results", details: { year, saved, unknown: unknown.length }, req });
      res.json({ success: true, message: `تم حفظ ${saved} نتيجة${unknown.length ? ` — ${unknown.length} رقم طالب غير موجود` : ""}`, data: { saved, unknown } });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  })
);

// Aggregated only: the ministry sees how many results exist per year, never the individual students.
router.get(
  "/results/summary",
  requireRole("MINISTRY_ADMIN"),
  handle<AuthRequest>(async (_req, res) => {
    const r = await pool.query(
      `SELECT exam_year, COUNT(*)::int AS results, MAX(max_score) AS max_score, MAX(imported_at) AS last_import
         FROM baccalaureate_results GROUP BY exam_year ORDER BY exam_year DESC`
    );
    res.json({ success: true, data: r.rows });
  })
);

// ---------------------------------------------------------------- directorate: top students per school
async function topStudents(schoolIds: number[], year: number, count: number) {
  const schools = await pool.query(
    `SELECT s.id, s.name,
            (SELECT COUNT(DISTINCT se.student_id) FROM student_enrollments se JOIN sections sc ON sc.id = se.section_id
               JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
              WHERE c.school_id = s.id AND se.status = 'ACTIVE')::int AS bac_students
       FROM schools s
      WHERE s.id = ANY($1::bigint[]) AND EXISTS (SELECT 1 FROM classes c WHERE c.school_id = s.id AND c.grade_level = 12)
      ORDER BY s.name`,
    [schoolIds]
  );
  const ranked = await pool.query(
    `WITH res AS (
       SELECT DISTINCT ON (r.student_id) r.student_id, r.total_score, r.max_score, c.school_id, st.full_name, st.student_number,
              sc.name AS section_name, sc.track
         FROM baccalaureate_results r
         JOIN students st ON st.id = r.student_id
         JOIN student_enrollments se ON se.student_id = r.student_id AND se.status = 'ACTIVE'
         JOIN sections sc ON sc.id = se.section_id
         JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
        WHERE r.exam_year = $2 AND c.school_id = ANY($1::bigint[])
     ), ranked AS (
       SELECT res.*, RANK() OVER (PARTITION BY school_id ORDER BY total_score DESC) AS rnk,
              COUNT(*) OVER (PARTITION BY school_id) AS with_results
         FROM res
     )
     SELECT * FROM ranked WHERE rnk <= $3 ORDER BY school_id, rnk, full_name`,
    [schoolIds, year, count]
  );
  return schools.rows.map((s) => {
    const list = ranked.rows.filter((r) => Number(r.school_id) === Number(s.id));
    return {
      schoolId: Number(s.id), schoolName: s.name, bacStudents: s.bac_students,
      withResults: list.length ? Number(list[0].with_results) : 0,
      students: list.map((r) => ({
        rank: Number(r.rnk), name: r.full_name, studentNumber: r.student_number, section: r.section_name,
        track: r.track ? TRACK_LABEL[r.track] ?? r.track : null,
        total: Number(r.total_score), max: Number(r.max_score), percent: Math.round((Number(r.total_score) / Number(r.max_score)) * 1000) / 10,
      })),
    };
  });
}

router.get(
  "/top",
  requireRole("DIRECTORATE_ADMIN"),
  handle<AuthRequest>(async (req: AuthRequest, res: Response) => {
    const u = req.user!;
    const year = parseYear(req.query.examYear ?? new Date().getFullYear());
    let count = Number(req.query.count);
    if (!Number.isInteger(count) || count < 1) {
      count = Number((await pool.query("SELECT value FROM settings WHERE key = 'scholarship_top_count'")).rows[0]?.value ?? 3);
    }
    if (count > 20) throw new HttpError(400, "العدد الأقصى 20 طالباً لكل مدرسة");
    const schoolIds = (await readableSchoolIds(u)) ?? [];
    const data = await topStudents(schoolIds, year, count);
    void audit({ userId: u.id, action: "VIEW_SCHOLARSHIP_LIST", entityType: "baccalaureate_results", details: { year, count }, req });
    if (req.query.format !== "xlsx") return res.json({ success: true, data: { examYear: year, count, schools: data } });
    const rows = data.flatMap((s) => s.students.map((t) => ({
      school: s.schoolName, rank: t.rank, name: t.name, number: t.studentNumber ?? "",
      section: `${t.section}${t.track ? ` (${t.track})` : ""}`, total: t.total, max: t.max, percent: t.percent,
    })));
    const buf = await buildWorkbook([{
      name: `الأوائل ${year}`, title: `الطلاب الأوائل بصف البكالوريا — فحص ${year}`,
      columns: [
        { header: "المدرسة", key: "school", width: 26 }, { header: "الترتيب", key: "rank", width: 10 }, { header: "الطالب", key: "name", width: 26 },
        { header: "رقم الطالب", key: "number", width: 14 }, { header: "الشعبة", key: "section", width: 18 }, { header: "المجموع", key: "total", width: 12 },
        { header: "العلامة العظمى", key: "max", width: 14 }, { header: "النسبة %", key: "percent", width: 12 },
      ],
      rows,
    }]);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="top-students.xlsx"; filename*=UTF-8''${encodeURIComponent(`الأوائل ${year}.xlsx`)}`);
    res.send(buf);
  })
);

export default router;
