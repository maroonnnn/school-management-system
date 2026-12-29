import pool from "../config/database.js";
import type { PoolClient } from "pg";
import { generateTimetable, type FixedLesson, type GenInput, type GenTask } from "../algorithms/timetableGenerator.js";
import { HttpError } from "../utils/http.js";
import { getSetting } from "./schedule.service.js";

/**
 * Loads a school's data, runs the pure generator, and (after the principal approves the draft) writes it.
 *
 * Modes (what is re-placed; every other lesson stays where it is):
 *   ALL     every lesson of the school (a fresh timetable)
 *   MISSING only the lessons still missing from the plan (new assignment, new teacher)
 *   TEACHER the lessons of the chosen teachers (+ what is missing), e.g. a teacher became absent or unavailable
 * A lesson that already has a recorded execution is history: it is never moved.
 */
export type Mode = "ALL" | "MISSING" | "TEACHER";

interface Ctx {
  schoolId: number;
  mode: Mode;
  teacherAssignmentIds: number[];
}

async function loadScope(schoolId: number) {
  const sections = await pool.query(
    `SELECT sc.id AS section_id, sc.name AS section_name, c.name AS class_name, c.grade_level
       FROM sections sc JOIN classes c ON c.id = sc.class_id
       JOIN academic_years ay ON ay.id = c.academic_year_id AND ay.is_current
      WHERE c.school_id = $1 ORDER BY c.grade_level, sc.name`,
    [schoolId]
  );
  const sectionIds = sections.rows.map((r) => Number(r.section_id));
  const asn = await pool.query(
    `SELECT ta.id AS assignment_id, ta.section_id, ta.weekly_quota_units::int AS units, sub.name AS subject,
            ea.id AS ea_id, ea.employee_id, e.full_name AS teacher,
            (SELECT COUNT(*) FROM timetable_periods tp JOIN timetables t ON t.id = tp.timetable_id AND t.is_active
              WHERE tp.teaching_assignment_id = ta.id)::int AS scheduled
       FROM teaching_assignments ta
       JOIN subjects sub ON sub.id = ta.subject_id
       JOIN employee_assignments ea ON ea.id = ta.employee_assignment_id AND ea.is_active
       JOIN employees e ON e.id = ea.employee_id
      WHERE ta.is_active AND ta.section_id = ANY($1::bigint[])`,
    [sectionIds]
  );
  const periods = await pool.query(
    `SELECT tp.id, tp.section_id, tp.day_of_week AS day, tp.period_number AS period, tp.teaching_assignment_id AS assignment_id,
            EXISTS (SELECT 1 FROM lesson_executions le WHERE le.timetable_period_id = tp.id) AS has_history
       FROM timetable_periods tp JOIN timetables t ON t.id = tp.timetable_id AND t.is_active
      WHERE tp.section_id = ANY($1::bigint[])`,
    [sectionIds]
  );
  const employeeIds = [...new Set(asn.rows.map((r) => Number(r.employee_id)))];
  // the same teachers' lessons at OTHER schools (and any section outside this school)
  const busy = await pool.query(
    `SELECT ea.employee_id, tp.day_of_week AS day, tp.period_number AS period
       FROM timetable_periods tp
       JOIN timetables t ON t.id = tp.timetable_id AND t.is_active
       JOIN teaching_assignments ta ON ta.id = tp.teaching_assignment_id
       JOIN employee_assignments ea ON ea.id = ta.employee_assignment_id
      WHERE ea.employee_id = ANY($1::bigint[]) AND NOT (tp.section_id = ANY($2::bigint[]))`,
    [employeeIds, sectionIds]
  );
  const unav = await pool.query(
    `SELECT tu.employee_assignment_id AS ea_id, ea.employee_id, tu.day_of_week AS day
       FROM teacher_unavailability tu JOIN employee_assignments ea ON ea.id = tu.employee_assignment_id
      WHERE ea.school_id = $1`,
    [schoolId]
  );
  return { sections: sections.rows, asn: asn.rows, periods: periods.rows, busy: busy.rows, unav: unav.rows };
}

async function buildInput(ctx: Ctx) {
  const scope = await loadScope(ctx.schoolId);
  const workDays = await getSetting<number[]>("work_days");
  const times = await getSetting<Record<string, string>>("period_times");
  const periodNums = Object.keys(times).map(Number).sort((a, b) => a - b);

  const asnById = new Map(scope.asn.map((a) => [Number(a.assignment_id), a]));
  const freeEa = new Set(ctx.teacherAssignmentIds);
  const isFreed = (assignmentId: number) => {
    if (ctx.mode === "ALL") return true;
    if (ctx.mode === "TEACHER") return freeEa.has(Number(asnById.get(assignmentId)?.ea_id));
    return false;
  };

  const fixed: FixedLesson[] = [];
  const executed = new Set<string>(); // fixed lessons that stay because an execution is recorded for them
  const removable: { id: number; assignmentId: number }[] = [];
  const keepCount = new Map<number, number>();
  for (const p of scope.periods) {
    const a = asnById.get(Number(p.assignment_id));
    if (!a) continue; // an old, inactive assignment: leave it alone
    if (!isFreed(Number(p.assignment_id)) || p.has_history) {
      fixed.push({ sectionId: Number(p.section_id), day: p.day, period: p.period, teacherKey: Number(a.employee_id), subject: a.subject, assignmentId: Number(p.assignment_id) });
      if (p.has_history) executed.add(`${p.section_id}|${p.day}|${p.period}`);
      keepCount.set(Number(p.assignment_id), (keepCount.get(Number(p.assignment_id)) ?? 0) + 1);
    } else {
      removable.push({ id: Number(p.id), assignmentId: Number(p.assignment_id) });
    }
  }
  const tasks: GenTask[] = [];
  for (const a of scope.asn) {
    const need = a.units - (keepCount.get(Number(a.assignment_id)) ?? 0);
    if (need > 0) tasks.push({ assignmentId: Number(a.assignment_id), sectionId: Number(a.section_id), subject: a.subject, teacherKey: Number(a.employee_id), units: need });
  }
  const input: GenInput = {
    days: workDays,
    periods: periodNums,
    tasks,
    fixed,
    teacherBusy: scope.busy.map((b) => ({ teacherKey: Number(b.employee_id), day: b.day, period: b.period })),
    unavailable: scope.unav.map((u) => ({ teacherKey: Number(u.employee_id), day: u.day })),
  };
  return { input, scope, removable, asnById, executed };
}

export async function generateDraft(ctx: Ctx) {
  const { input, scope, removable, asnById, executed } = await buildInput(ctx);
  const result = generateTimetable(input);
  const sec = new Map(scope.sections.map((s) => [Number(s.section_id), s]));
  const lessons = result.placements.map((p) => {
    const a = asnById.get(p.assignmentId)!;
    const s = sec.get(p.sectionId)!;
    return { assignmentId: p.assignmentId, sectionId: p.sectionId, sectionName: `${s.class_name} ${s.section_name}`, day: p.day, period: p.period, subject: a.subject, teacher: a.teacher };
  });
  // The lessons that stay where they are, so the preview shows a section's whole week and not only what moves
  const fixedLessons = input.fixed.map((f) => {
    const a = asnById.get(f.assignmentId)!;
    const s = sec.get(f.sectionId);
    return {
      assignmentId: f.assignmentId, sectionId: f.sectionId, sectionName: s ? `${s.class_name} ${s.section_name}` : "",
      day: f.day, period: f.period, subject: a.subject, teacher: a.teacher, executed: executed.has(`${f.sectionId}|${f.day}|${f.period}`),
    };
  });
  const unplaced = result.unplaced.map((u) => {
    const a = asnById.get(u.assignmentId)!;
    const s = sec.get(u.sectionId)!;
    return { ...u, sectionName: `${s.class_name} ${s.section_name}`, teacher: a.teacher };
  });
  return {
    mode: ctx.mode,
    lessons,
    fixed: fixedLessons,
    unplaced,
    stats: { ...result.stats, removed: removable.length, kept: input.fixed.length },
    freedAssignmentIds: [...new Set(removable.map((r) => r.assignmentId))],
  };
}

async function ensureTimetable(client: PoolClient, sectionId: number): Promise<number> {
  const tt = await client.query("SELECT id FROM timetables WHERE section_id = $1 AND is_active ORDER BY id DESC LIMIT 1", [sectionId]);
  if (tt.rowCount) return Number(tt.rows[0].id);
  const ins = await client.query(
    `INSERT INTO timetables (section_id, academic_year_id, name, effective_from, is_approved)
     VALUES ($1, (SELECT id FROM academic_years WHERE is_current LIMIT 1), $2, CURRENT_DATE, true) RETURNING id`,
    [sectionId, `برنامج الشعبة ${sectionId}`]
  );
  return Number(ins.rows[0].id);
}

/**
 * Writes a draft: removes the lessons that were re-placed (never those with a recorded execution) and inserts the new ones,
 * all in one transaction. The database triggers are the last line of defence against any conflict.
 */
export async function applyDraft(
  ctx: Ctx,
  placements: { assignmentId: number; sectionId: number; day: number; period: number }[]
) {
  const { removable, scope, asnById } = await buildInput(ctx);
  const sectionIds = new Set(scope.sections.map((s) => Number(s.section_id)));
  for (const p of placements) {
    const a = asnById.get(Number(p.assignmentId));
    if (!a || Number(a.section_id) !== Number(p.sectionId) || !sectionIds.has(Number(p.sectionId))) {
      throw new HttpError(400, "المسودة تحتوي حصة لا تتبع لمدرستك");
    }
  }
  const workDays = await getSetting<number[]>("work_days");
  const times = await getSetting<Record<string, string>>("period_times");
  const minutes = Number(await getSetting<number>("lesson_duration_minutes"));
  for (const p of placements) {
    if (!workDays.includes(p.day) || !times[String(p.period)]) throw new HttpError(400, "يوم أو حصة خارج أوقات الدوام");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (removable.length) {
      await client.query("DELETE FROM timetable_periods WHERE id = ANY($1::bigint[])", [removable.map((r) => r.id)]);
    }
    const ttCache = new Map<number, number>();
    for (const p of placements) {
      let tt = ttCache.get(p.sectionId);
      if (!tt) { tt = await ensureTimetable(client, p.sectionId); ttCache.set(p.sectionId, tt); }
      await client.query(
        `INSERT INTO timetable_periods (timetable_id, teaching_assignment_id, section_id, day_of_week, period_number, start_time, end_time)
         VALUES ($1, $2, $3, $4, $5, $6::time, $6::time + make_interval(mins => $7))`,
        [tt, p.assignmentId, p.sectionId, p.day, p.period, times[String(p.period)], minutes]
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { removed: removable.length, inserted: placements.length };
}
