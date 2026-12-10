import type { PoolClient } from "pg";
import pool from "../config/database.js";
import { HttpError } from "../utils/http.js";
import { decideStudent, distribute, parseRules, STAGE_LAST, type Decision, type PromotionRules } from "../algorithms/promotion.js";

// Student promotion (migration 020). The year result is computed on request from the submitted term results; it is frozen
// into promotion_decisions when the principal submits the file to the directorate.

export const OUTCOME_LABEL: Record<string, string> = {
  PROMOTED: "ناجح ويرفَّع", REPEAT: "راسب ويعيد الصف", TRANSFERRED: "منقول إلى الصف التالي",
  GRADUATED: "أنهى المرحلة الثانوية", PENDING: "لم تصدر النتيجة",
};
const STAGE_FIRST: Record<number, number> = { 1: 1, 2: 7, 3: 10 };
const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح", "ط", "ي"];

export async function loadRules(): Promise<PromotionRules> {
  const r = await pool.query("SELECT value FROM settings WHERE key = 'promotion_rules'");
  return parseRules(r.rows[0]?.value ?? null);
}

export async function currentYear(db: { query: (sql: string) => Promise<{ rowCount: number | null; rows: any[] }> } = pool) {
  const r = await db.query("SELECT id, name, start_date, end_date FROM academic_years WHERE is_current LIMIT 1");
  if (!r.rowCount) throw new HttpError(400, "لا توجد سنة دراسية حالية مفعّلة");
  const y = r.rows[0];
  return { id: Number(y.id), name: String(y.name), startDate: String(y.start_date), endDate: String(y.end_date) };
}

export async function schoolInfo(schoolId: number) {
  const r = await pool.query("SELECT id, name, stage, directorate_id FROM schools WHERE id = $1", [schoolId]);
  if (!r.rowCount) throw new HttpError(404, "المدرسة غير موجودة");
  return { id: Number(r.rows[0].id), name: r.rows[0].name as string, stage: Number(r.rows[0].stage), directorateId: Number(r.rows[0].directorate_id) };
}

export async function getBatch(schoolId: number, yearId: number) {
  const r = await pool.query(
    `SELECT b.*, us.full_name AS submitted_by_name, ur.full_name AS reviewed_by_name, ue.full_name AS executed_by_name, ny.name AS to_year_name,
            to_char(b.submitted_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS submitted_at_text,
            to_char(b.reviewed_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS reviewed_at_text,
            to_char(b.executed_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS executed_at_text
       FROM promotion_batches b
       JOIN users us ON us.id = b.submitted_by
       LEFT JOIN users ur ON ur.id = b.reviewed_by
       LEFT JOIN users ue ON ue.id = b.executed_by
       LEFT JOIN academic_years ny ON ny.id = b.to_year_id
      WHERE b.school_id = $1 AND b.academic_year_id = $2`,
    [schoolId, yearId]
  );
  if (!r.rowCount) return null;
  const b = r.rows[0];
  return {
    id: Number(b.id), status: b.status as string, rules: b.rules, plan: b.plan as PlanRow[] | null,
    submittedBy: b.submitted_by_name, submittedAt: b.submitted_at_text, reviewedBy: b.reviewed_by_name, reviewedAt: b.reviewed_at_text,
    reviewNote: b.review_note, executedBy: b.executed_by_name, executedAt: b.executed_at_text, toYearId: b.to_year_id ? Number(b.to_year_id) : null,
    toYearName: b.to_year_name,
  };
}

export interface StudentRow {
  enrollmentId: number; studentId: number; studentNumber: string; name: string; gradeLevel: number; className: string;
  sectionId: number; sectionName: string; track: string | null; isRepeat: boolean;
  override: { outcome: string; reason: string } | null; bacc: { result: string | null; supplementary: string | null };
  decision: Decision;
}

/** Computes the suggested result of every active student of the school in the current year (live, not stored). */
export async function computeSchool(schoolId: number, rules: PromotionRules, onlyEnrollment?: number): Promise<StudentRow[]> {
  const school = await schoolInfo(schoolId);
  const year = await currentYear();
  const first = STAGE_FIRST[school.stage] ?? 1;
  const last = STAGE_LAST[school.stage] ?? 12;
  const st = await pool.query(
    `SELECT se.id AS enrollment_id, st.id AS student_id, st.student_number, st.full_name, c.grade_level, c.name AS class_name,
            sc.id AS section_id, sc.name AS section_name, sc.track, se.is_repeat,
            pi.outcome_override, pi.override_reason, pi.bacc_result, pi.supplementary_result,
            (SELECT COUNT(*) FROM student_enrollments e2 JOIN sections s2 ON s2.id = e2.section_id JOIN classes c2 ON c2.id = s2.class_id
              WHERE e2.student_id = st.id AND e2.is_repeat AND c2.grade_level BETWEEN $3 AND $4)::int AS repeats
       FROM student_enrollments se
       JOIN students st ON st.id = se.student_id
       JOIN sections sc ON sc.id = se.section_id
       JOIN classes c ON c.id = sc.class_id
       LEFT JOIN promotion_inputs pi ON pi.enrollment_id = se.id
      WHERE c.school_id = $1 AND c.academic_year_id = $2 AND se.status = 'ACTIVE' AND ($5::bigint IS NULL OR se.id = $5)
      ORDER BY c.grade_level, sc.name, st.full_name`,
    [schoolId, year.id, first, last, onlyEnrollment ?? null]
  );
  const sectionIds = [...new Set(st.rows.map((r) => Number(r.section_id)))];
  const sc = await pool.query(
    `SELECT se.id AS enrollment_id, sub.name AS subject,
            MAX(tr.score) FILTER (WHERE rs.term = 1) AS t1, MAX(tr.score) FILTER (WHERE rs.term = 2) AS t2
       FROM teaching_assignments ta
       JOIN subjects sub ON sub.id = ta.subject_id
       JOIN student_enrollments se ON se.section_id = ta.section_id AND se.status = 'ACTIVE'
       LEFT JOIN result_sheets rs ON rs.teaching_assignment_id = ta.id AND rs.status = 'SUBMITTED'
       LEFT JOIN term_results tr ON tr.sheet_id = rs.id AND tr.enrollment_id = se.id
      WHERE ta.section_id = ANY($1::bigint[]) AND ($2::bigint IS NULL OR se.id = $2)
      GROUP BY se.id, sub.id, sub.name
      ORDER BY sub.id`,
    [sectionIds, onlyEnrollment ?? null]
  );
  const scores = new Map<number, { subject: string; term1: number | null; term2: number | null }[]>();
  for (const r of sc.rows) {
    const k = Number(r.enrollment_id);
    if (!scores.has(k)) scores.set(k, []);
    scores.get(k)!.push({ subject: r.subject, term1: r.t1 == null ? null : Number(r.t1), term2: r.t2 == null ? null : Number(r.t2) });
  }
  return st.rows.map((r) => {
    const override = r.outcome_override ? { outcome: r.outcome_override, reason: r.override_reason ?? "" } : null;
    const bacc = { result: r.bacc_result ?? null, supplementary: r.supplementary_result ?? null };
    const decision = decideStudent({
      gradeLevel: Number(r.grade_level), stage: school.stage, repeatsInStage: Number(r.repeats),
      subjects: scores.get(Number(r.enrollment_id)) ?? [], bacc, override,
    }, rules);
    return {
      enrollmentId: Number(r.enrollment_id), studentId: Number(r.student_id), studentNumber: r.student_number, name: r.full_name,
      gradeLevel: Number(r.grade_level), className: r.class_name, sectionId: Number(r.section_id), sectionName: r.section_name,
      track: r.track, isRepeat: !!r.is_repeat, override, bacc, decision,
    };
  });
}

/** Submitted sheets missing per term for the school (shown as a warning before submitting). */
export async function pendingSheets(schoolId: number) {
  const year = await currentYear();
  const r = await pool.query(
    `SELECT t.term, COUNT(*)::int AS n
       FROM teaching_assignments ta
       JOIN sections sc ON sc.id = ta.section_id JOIN classes c ON c.id = sc.class_id
       CROSS JOIN (VALUES (1), (2)) AS t(term)
       LEFT JOIN result_sheets rs ON rs.teaching_assignment_id = ta.id AND rs.term = t.term AND rs.status = 'SUBMITTED'
      WHERE c.school_id = $1 AND c.academic_year_id = $2 AND c.grade_level < 12 AND rs.id IS NULL
      GROUP BY t.term`,
    [schoolId, year.id]
  );
  const out = { term1: 0, term2: 0 };
  for (const x of r.rows) out[x.term === 1 ? "term1" : "term2"] = Number(x.n);
  return out;
}

export function countOutcomes(rows: { outcome: string; leavesSchool?: boolean; isException?: boolean }[]) {
  const c = { total: rows.length, PROMOTED: 0, REPEAT: 0, TRANSFERRED: 0, GRADUATED: 0, PENDING: 0, leaving: 0, exceptions: 0 };
  for (const r of rows) {
    c[r.outcome as keyof typeof c]++;
    if (r.leavesSchool) c.leaving++;
    if (r.isException) c.exceptions++;
  }
  return c;
}

/** Stored decisions of a file, in the same shape as the live rows. */
export async function storedDecisions(batchId: number) {
  const r = await pool.query(
    `SELECT d.*, st.full_name, st.student_number, sc.track, ne.section_id AS new_section_id, nsec.name AS new_section_name,
            to_char(d.resolved_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') AS resolved_at_text, ur.full_name AS resolved_by_name
       FROM promotion_decisions d
       JOIN students st ON st.id = d.student_id
       JOIN student_enrollments se ON se.id = d.enrollment_id
       JOIN sections sc ON sc.id = se.section_id
       LEFT JOIN student_enrollments ne ON ne.id = d.new_enrollment_id
       LEFT JOIN sections nsec ON nsec.id = ne.section_id
       LEFT JOIN users ur ON ur.id = d.resolved_by
      WHERE d.batch_id = $1
      ORDER BY d.grade_level, d.section_name, st.full_name`,
    [batchId]
  );
  return r.rows.map((d) => ({
    id: Number(d.id), enrollmentId: Number(d.enrollment_id), studentId: Number(d.student_id), studentNumber: d.student_number, name: d.full_name,
    gradeLevel: Number(d.grade_level), sectionName: d.section_name, track: d.track,
    yearAverage: d.year_average == null ? null : Number(d.year_average), failedSubjects: d.failed_subjects, missingSubjects: d.missing_subjects,
    details: d.details, suggested: d.suggested_outcome, outcome: d.outcome, targetGrade: d.target_grade, leavesSchool: d.leaves_school,
    reason: d.reason, isException: d.is_exception, newSectionName: d.new_section_name, resolvedBy: d.resolved_by_name, resolvedAt: d.resolved_at_text,
  }));
}

export function decisionInsertValues(batchId: number, s: StudentRow) {
  const d = s.decision;
  return [batchId, s.enrollmentId, s.studentId, s.gradeLevel, s.sectionName, d.yearAverage, d.failedSubjects, d.missingSubjects,
    JSON.stringify(d.details), d.suggested, d.outcome, d.targetGrade, d.leavesSchool, d.reason, d.isException];
}
export const DECISION_INSERT = `INSERT INTO promotion_decisions (batch_id, enrollment_id, student_id, grade_level, section_name, year_average,
    failed_subjects, missing_subjects, details, suggested_outcome, outcome, target_grade, leaves_school, reason, is_exception)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`;

// ---------------------------------------------------------------- next year
export interface PlanRow { grade: number; track: string | null; sections: number; capacity: number; expected?: number }

/** Suggested sections of the next year: enough sections of the default capacity for the students expected in every grade/track. */
export async function suggestedPlan(schoolId: number, batchId: number, rules: PromotionRules): Promise<PlanRow[]> {
  const school = await schoolInfo(schoolId);
  const year = await currentYear();
  const first = STAGE_FIRST[school.stage] ?? 1;
  const last = STAGE_LAST[school.stage] ?? 12;
  const cur = await pool.query(
    `SELECT c.grade_level, sc.track, COUNT(*)::int AS n FROM sections sc JOIN classes c ON c.id = sc.class_id
      WHERE c.school_id = $1 AND c.academic_year_id = $2 GROUP BY 1, 2 ORDER BY 1, 2`,
    [schoolId, year.id]
  );
  const exp = await pool.query(
    `SELECT d.target_grade, sc.track, COUNT(*)::int AS n
       FROM promotion_decisions d JOIN student_enrollments se ON se.id = d.enrollment_id JOIN sections sc ON sc.id = se.section_id
      WHERE d.batch_id = $1 AND d.outcome IN ('PROMOTED', 'TRANSFERRED', 'REPEAT') AND NOT d.leaves_school
      GROUP BY 1, 2`,
    [batchId]
  );
  const key = (g: number, t: string | null) => `${g}|${t ?? ""}`;
  const expected = new Map(exp.rows.map((r) => [key(Number(r.target_grade), r.track), Number(r.n)]));
  const plan: PlanRow[] = [];
  for (let g = first; g <= last; g++) {
    const tracks = cur.rows.filter((r) => Number(r.grade_level) === g);
    const list = tracks.length ? tracks : [{ track: school.stage === 3 ? "GENERAL_SCIENTIFIC" : null, n: 1 }];
    for (const t of list) {
      const n = expected.get(key(g, t.track)) ?? 0;
      const sections = g === first ? Math.max(Number(t.n), Math.ceil(n / rules.sectionCapacity)) : Math.max(1, Math.ceil(n / rules.sectionCapacity));
      plan.push({ grade: g, track: t.track ?? null, sections, capacity: rules.sectionCapacity, expected: n });
    }
  }
  return plan;
}

export function validatePlan(raw: unknown, stage: number): PlanRow[] {
  if (!Array.isArray(raw) || !raw.length) throw new HttpError(400, "خطة الشعب مطلوبة");
  const first = STAGE_FIRST[stage] ?? 1;
  const last = STAGE_LAST[stage] ?? 12;
  return raw.map((p: Record<string, unknown>) => {
    const grade = Number(p.grade);
    const sections = Number(p.sections);
    const capacity = Number(p.capacity);
    if (!Number.isInteger(grade) || grade < first || grade > last) throw new HttpError(400, "صف غير مسموح لحلقة المدرسة");
    if (!Number.isInteger(sections) || sections < 0 || sections > LETTERS.length) throw new HttpError(400, `عدد الشعب للصف ${grade} غير صالح`);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 60) throw new HttpError(400, `الطاقة الاستيعابية للصف ${grade} غير صالحة`);
    const track = typeof p.track === "string" && p.track ? p.track : null;
    return { grade, track, sections, capacity };
  });
}

/** Next academic year after the current one (created, not current, if it does not exist yet). */
async function nextYear(client: PoolClient) {
  const cur = await currentYear(client);
  const r = await client.query("SELECT id, name, start_date FROM academic_years WHERE start_date > $1 ORDER BY start_date LIMIT 1", [cur.endDate]);
  if (r.rowCount) return { id: Number(r.rows[0].id), name: r.rows[0].name as string, startDate: String(r.rows[0].start_date) };
  const [a, b] = cur.name.split("-").map(Number);
  const name = a && b ? `${a + 1}-${b + 1}` : `${cur.name}+1`;
  const ins = await client.query(
    `INSERT INTO academic_years (name, start_date, end_date, is_current)
     VALUES ($1, ($2::date + interval '1 year')::date, ($3::date + interval '1 year')::date, false) RETURNING id, start_date`,
    [name, cur.startDate, cur.endDate]
  );
  return { id: Number(ins.rows[0].id), name, startDate: String(ins.rows[0].start_date) };
}

/**
 * Runs the promotion: creates the classes and sections of the next year from the plan, spreads the students over them
 * and writes one UPCOMING enrollment per student. One transaction; any capacity problem cancels everything.
 */
export async function executePromotion(schoolId: number, batchId: number, plan: PlanRow[], userId: number) {
  const school = await schoolInfo(schoolId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const lock = await client.query("SELECT status FROM promotion_batches WHERE id = $1 FOR UPDATE", [batchId]);
    if (lock.rows[0]?.status !== "APPROVED") throw new HttpError(409, "يجب أن تعتمد المديرية النتائج قبل تنفيذ الترفيع");
    const cur = await currentYear(client);
    const next = await nextYear(client);

    // classes and sections of the next year
    const curNames = await client.query("SELECT DISTINCT ON (grade_level) grade_level, name FROM classes WHERE school_id = $1 AND academic_year_id = $2", [schoolId, cur.id]);
    const className = new Map(curNames.rows.map((r) => [Number(r.grade_level), r.name as string]));
    const sections: { id: number; grade: number; track: string | null; capacity: number; taken: number; name: string }[] = [];
    for (const g of [...new Set(plan.map((p) => p.grade))].sort((a, b) => a - b)) {
      let cls = await client.query("SELECT id FROM classes WHERE school_id = $1 AND academic_year_id = $2 AND grade_level = $3", [schoolId, next.id, g]);
      if (!cls.rowCount) {
        cls = await client.query("INSERT INTO classes (school_id, academic_year_id, name, grade_level) VALUES ($1, $2, $3, $4) RETURNING id",
          [schoolId, next.id, className.get(g) ?? `الصف ${g}`, g]);
      }
      const classId = Number(cls.rows[0].id);
      let letter = 0;
      for (const p of plan.filter((x) => x.grade === g)) {
        for (let k = 0; k < p.sections; k++) {
          const name = LETTERS[letter++] ?? `${letter}`;
          const s = await client.query("INSERT INTO sections (class_id, name, capacity, track) VALUES ($1, $2, $3, $4) RETURNING id",
            [classId, name, p.capacity, school.stage === 3 ? p.track : null]);
          sections.push({ id: Number(s.rows[0].id), grade: g, track: school.stage === 3 ? p.track : null, capacity: p.capacity, taken: 0, name });
        }
      }
    }

    // students who stay in the school
    const ds = await client.query(
      `SELECT d.id, d.student_id, d.target_grade, d.outcome, d.year_average, st.full_name, sc.track
         FROM promotion_decisions d JOIN students st ON st.id = d.student_id
         JOIN student_enrollments se ON se.id = d.enrollment_id JOIN sections sc ON sc.id = se.section_id
        WHERE d.batch_id = $1 AND d.outcome IN ('PROMOTED', 'TRANSFERRED', 'REPEAT') AND NOT d.leaves_school AND d.new_enrollment_id IS NULL`,
      [batchId]
    );
    const byGrade = new Map<number, typeof ds.rows>();
    for (const d of ds.rows) {
      const g = Number(d.target_grade);
      if (!byGrade.has(g)) byGrade.set(g, []);
      byGrade.get(g)!.push(d);
    }
    const placed = new Map<number, number>(); // decision id → section id
    for (const [g, list] of byGrade) {
      const secs = sections.filter((s) => s.grade === g);
      const students = list.map((d) => ({ id: Number(d.id), name: d.full_name as string, average: d.year_average == null ? null : Number(d.year_average), track: school.stage === 3 ? (d.track as string) : null }));
      const { placement, unplaced } = distribute(students, secs);
      if (unplaced.length) {
        throw new HttpError(400, `الشعب المخططة للصف ${g} لا تتسع لكل الطلاب (${unplaced.length} طالباً بلا مكان) — زد عدد الشعب أو طاقتها`);
      }
      for (const [k, v] of placement) placed.set(k, v);
    }
    for (const d of ds.rows) {
      const sectionId = placed.get(Number(d.id))!;
      const e = await client.query(
        "INSERT INTO student_enrollments (student_id, section_id, enrollment_date, status, is_repeat) VALUES ($1, $2, $3, 'UPCOMING', $4) RETURNING id",
        [d.student_id, sectionId, next.startDate, d.outcome === "REPEAT"]
      );
      await client.query("UPDATE promotion_decisions SET new_enrollment_id = $1 WHERE id = $2", [e.rows[0].id, d.id]);
    }
    await client.query(
      "UPDATE promotion_batches SET status = 'EXECUTED', plan = $2, executed_by = $3, executed_at = now(), to_year_id = $4 WHERE id = $1",
      [batchId, JSON.stringify(plan), userId, next.id]
    );
    await client.query("COMMIT");
    return { toYear: next.name, enrolled: ds.rowCount ?? 0, sections: sections.length };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/** Sections of the next year with their students (after the promotion was run). */
export async function nextYearSections(schoolId: number, toYearId: number) {
  const r = await pool.query(
    `SELECT c.grade_level, c.name AS class_name, sc.id AS section_id, sc.name AS section_name, sc.capacity, sc.track,
            se.id AS enrollment_id, st.full_name, st.student_number, se.is_repeat
       FROM classes c JOIN sections sc ON sc.class_id = c.id
       LEFT JOIN student_enrollments se ON se.section_id = sc.id AND se.status IN ('UPCOMING', 'ACTIVE')
       LEFT JOIN students st ON st.id = se.student_id
      WHERE c.school_id = $1 AND c.academic_year_id = $2
      ORDER BY c.grade_level, sc.name, st.full_name`,
    [schoolId, toYearId]
  );
  const secs = new Map<number, { id: number; grade: number; className: string; name: string; capacity: number | null; track: string | null; students: { enrollmentId: number; name: string; number: string; isRepeat: boolean }[] }>();
  for (const x of r.rows) {
    const id = Number(x.section_id);
    if (!secs.has(id)) secs.set(id, { id, grade: Number(x.grade_level), className: x.class_name, name: x.section_name, capacity: x.capacity, track: x.track, students: [] });
    if (x.enrollment_id) secs.get(id)!.students.push({ enrollmentId: Number(x.enrollment_id), name: x.full_name, number: x.student_number, isRepeat: x.is_repeat });
  }
  return [...secs.values()];
}

/** Places one student (a pending decision settled after the promotion) in the least full section of the right grade/track. */
export async function placeLate(client: PoolClient, schoolId: number, toYearId: number, studentId: number, grade: number, track: string | null, repeat: boolean) {
  const s = await client.query(
    `SELECT sc.id, sc.capacity,
            (SELECT COUNT(*) FROM student_enrollments se WHERE se.section_id = sc.id AND se.status NOT IN ('WITHDRAWN', 'TRANSFERRED'))::int AS taken
       FROM sections sc JOIN classes c ON c.id = sc.class_id
      WHERE c.school_id = $1 AND c.academic_year_id = $2 AND c.grade_level = $3 AND sc.track IS NOT DISTINCT FROM $4
      ORDER BY 3, sc.name`,
    [schoolId, toYearId, grade, track]
  );
  const free = s.rows.find((x) => x.capacity == null || Number(x.taken) < Number(x.capacity));
  if (!free) throw new HttpError(400, `لا توجد شعبة فيها مكان في الصف ${grade} للسنة القادمة`);
  const y = await client.query("SELECT start_date FROM academic_years WHERE id = $1", [toYearId]);
  const e = await client.query(
    "INSERT INTO student_enrollments (student_id, section_id, enrollment_date, status, is_repeat) VALUES ($1, $2, $3, 'UPCOMING', $4) RETURNING id",
    [studentId, free.id, y.rows[0].start_date, repeat]
  );
  return Number(e.rows[0].id);
}
