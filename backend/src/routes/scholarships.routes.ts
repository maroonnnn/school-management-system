import { Router } from "express";
import pool from "../config/database.js";
import { AuthRequest, authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { readableSchoolIds } from "../services/scope.service.js";
import { audit } from "../services/audit.service.js";
import { buildWorkbook } from "../services/xlsx.service.js";
import { HttpError, handle, requireId } from "../utils/http.js";

// Scholarship: the first student of every school that has a baccalaureate class. The national examination is run by
// the ministry and its results are public; the directorate records, for each of its schools, who came first and the total.
// Decision support only — nothing is awarded by the system.
const router = Router();
router.use(authenticateToken, requireRole("DIRECTORATE_ADMIN"));

const TRACK_LABEL: Record<string, string> = {
  GENERAL_SCIENTIFIC: "علمي", GENERAL_LITERARY: "أدبي", COMMERCIAL: "تجاري", INDUSTRIAL: "صناعي",
};

function parseYear(v: unknown): number {
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new HttpError(400, "سنة الفحص غير صالحة");
  return y;
}

const GRADE12 = `FROM student_enrollments se
  JOIN sections sc ON sc.id = se.section_id
  JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
  JOIN students st ON st.id = se.student_id`;

async function topPerSchool(schoolIds: number[], year: number) {
  const schools = await pool.query(
    `SELECT s.id, s.name,
            (SELECT COUNT(DISTINCT se.student_id) ${GRADE12} WHERE c.school_id = s.id AND se.status = 'ACTIVE')::int AS bac_students
       FROM schools s
      WHERE s.id = ANY($1::bigint[]) AND EXISTS (SELECT 1 FROM classes c WHERE c.school_id = s.id AND c.grade_level = 12)
      ORDER BY s.name`,
    [schoolIds]
  );
  const tops = await pool.query(
    `SELECT DISTINCT ON (c.school_id) c.school_id, r.student_id, r.total_score, r.max_score, st.full_name, st.student_number, sc.name AS section_name, sc.track
       FROM baccalaureate_results r
       JOIN students st ON st.id = r.student_id
       JOIN student_enrollments se ON se.student_id = r.student_id AND se.status = 'ACTIVE'
       JOIN sections sc ON sc.id = se.section_id
       JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
      WHERE r.exam_year = $2 AND c.school_id = ANY($1::bigint[])
      ORDER BY c.school_id, r.total_score DESC`,
    [schoolIds, year]
  );
  return schools.rows.map((s) => {
    const t = tops.rows.find((x) => Number(x.school_id) === Number(s.id));
    return {
      schoolId: Number(s.id), schoolName: s.name, bacStudents: s.bac_students,
      top: t ? {
        studentId: Number(t.student_id), name: t.full_name, studentNumber: t.student_number, section: t.section_name,
        track: t.track ? TRACK_LABEL[t.track] ?? t.track : null,
        total: Number(t.total_score), max: Number(t.max_score), percent: Math.round((Number(t.total_score) / Number(t.max_score)) * 1000) / 10,
      } : null,
    };
  });
}

async function assertSchoolInScope(u: AuthRequest["user"], schoolId: number) {
  const allowed = await readableSchoolIds(u!);
  if (allowed !== null && !allowed.includes(schoolId)) throw new HttpError(403, "المدرسة خارج نطاقك");
}

// first student of each school (+ Excel)
router.get(
  "/top",
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const year = parseYear(req.query.examYear ?? new Date().getFullYear());
    const data = await topPerSchool((await readableSchoolIds(u)) ?? [], year);
    void audit({ userId: u.id, action: "VIEW_SCHOLARSHIP_LIST", entityType: "baccalaureate_results", details: { year }, req });
    if (req.query.format !== "xlsx") return res.json({ success: true, data: { examYear: year, schools: data } });
    const rows = data.map((s) => ({
      school: s.schoolName, name: s.top?.name ?? "لم يُسجَّل بعد", number: s.top?.studentNumber ?? "",
      section: s.top ? `${s.top.section}${s.top.track ? ` (${s.top.track})` : ""}` : "", total: s.top?.total ?? "", max: s.top?.max ?? "", percent: s.top?.percent ?? "",
    }));
    const buf = await buildWorkbook([{
      name: `الأوائل ${year}`, title: `الطالب الأول بكل مدرسة فيها بكالوريا — فحص ${year}`,
      columns: [
        { header: "المدرسة", key: "school", width: 26 }, { header: "الطالب الأول", key: "name", width: 26 }, { header: "رقم الطالب", key: "number", width: 14 },
        { header: "الشعبة", key: "section", width: 18 }, { header: "المجموع", key: "total", width: 12 }, { header: "العلامة العظمى", key: "max", width: 14 },
        { header: "النسبة %", key: "percent", width: 12 },
      ],
      rows,
    }]);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="top-students.xlsx"; filename*=UTF-8''${encodeURIComponent(`الأوائل ${year}.xlsx`)}`);
    res.send(buf);
  })
);

// the baccalaureate students of one school (to pick the first one)
router.get(
  "/candidates",
  handle<AuthRequest>(async (req, res) => {
    const schoolId = requireId(req.query.schoolId, "المدرسة");
    await assertSchoolInScope(req.user, schoolId);
    const r = await pool.query(
      `SELECT DISTINCT st.id, st.full_name, st.student_number, sc.name AS section_name, sc.track
         ${GRADE12} WHERE c.school_id = $1 AND se.status = 'ACTIVE' ORDER BY st.full_name`,
      [schoolId]
    );
    res.json({ success: true, data: r.rows.map((x) => ({ ...x, track: x.track ? TRACK_LABEL[x.track] ?? x.track : null })) });
  })
);

// record (or change) the first student of a school: exactly one result per school and year
router.put(
  "/top",
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    const year = parseYear(req.body?.examYear);
    const schoolId = requireId(req.body?.schoolId, "المدرسة");
    const studentId = requireId(req.body?.studentId, "الطالب");
    const max = Number(req.body?.maxScore ?? 2400);
    const total = Number(req.body?.totalScore);
    if (!(max > 0 && max <= 10000)) throw new HttpError(400, "العلامة العظمى غير صالحة");
    if (!Number.isFinite(total) || total < 0 || total > max) throw new HttpError(400, `المجموع بين 0 و${max}`);
    await assertSchoolInScope(u, schoolId);
    const ok = await pool.query(`SELECT 1 ${GRADE12} WHERE c.school_id = $1 AND st.id = $2 AND se.status = 'ACTIVE' LIMIT 1`, [schoolId, studentId]);
    if (!ok.rowCount) throw new HttpError(400, "الطالب ليس من طلاب البكالوريا في هذه المدرسة");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `DELETE FROM baccalaureate_results WHERE exam_year = $1 AND student_id IN (SELECT st.id ${GRADE12} WHERE c.school_id = $2)`, [year, schoolId]);
      await client.query(
        `INSERT INTO baccalaureate_results (student_id, exam_year, total_score, max_score, imported_by) VALUES ($1, $2, $3, $4, $5)`,
        [studentId, year, total, max, u.id]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
    void audit({ userId: u.id, action: "DATA_UPDATE", entityType: "baccalaureate_results", details: { year, schoolId, studentId }, req });
    res.json({ success: true, message: "تم تسجيل الطالب الأول" });
  })
);

router.delete(
  "/top",
  handle<AuthRequest>(async (req, res) => {
    const year = parseYear(req.query.examYear);
    const schoolId = requireId(req.query.schoolId, "المدرسة");
    await assertSchoolInScope(req.user, schoolId);
    await pool.query(
      `DELETE FROM baccalaureate_results WHERE exam_year = $1 AND student_id IN (SELECT st.id ${GRADE12} WHERE c.school_id = $2)`, [year, schoolId]);
    res.json({ success: true, message: "تم حذف تسجيل الطالب الأول" });
  })
);

export default router;
