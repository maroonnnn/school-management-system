import { Router } from "express";
import pool from "../config/database.js";
import { AuthRequest, authenticateToken } from "../middleware/auth.middleware.js";
import { readableSchoolIds, resolveReadableSchool } from "../services/scope.service.js";
import { centralReport, periodRange } from "../services/reports.service.js";
import { attendanceAlerts } from "../services/analytics.service.js";
import { getQuotaSummary, weekRange } from "../services/schedule.service.js";
import { HttpError, handle } from "../utils/http.js";

// Home-page indicators, scoped to the user's role (early version of FR-DASH-01/02; aggregated numbers only).
/** Term 1 = Sep..Jan, term 2 = Feb..Aug. */
function currentTerm(): number {
  const m = new Date().getMonth() + 1;
  return m >= 9 || m === 1 ? 1 : 2;
}

const router = Router();
router.use(authenticateToken);

function shiftIso(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

router.get(
  "/summary",
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;

    // ---------------- teacher: own week only
    if (u.role === "TEACHER") {
      const ea = await pool.query(
        "SELECT id FROM employee_assignments WHERE employee_id = $1 AND is_active AND position_type = 'TEACHER'",
        [u.employeeId]
      );
      const week = weekRange();
      const rows = [];
      for (const r of ea.rows) rows.push(...(await getQuotaSummary(week.from, week.to, { assignmentId: Number(r.id) })));
      return res.json({ success: true, data: { kind: "teacher", week, quota: rows } });
    }

    const ids = await readableSchoolIds(u); // null = all (ministry)
    const scope = ids === null ? "TRUE" : "s.id = ANY($1::bigint[])";
    const params = ids === null ? [] : [ids];

    const counts = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM schools s WHERE ${scope} AND s.is_active)::int AS schools,
         (SELECT COUNT(DISTINCT ea.employee_id) FROM employee_assignments ea JOIN schools s ON s.id = ea.school_id
           WHERE ${scope} AND ea.is_active AND ea.position_type = 'TEACHER')::int AS teachers,
         (SELECT COUNT(DISTINCT ea.employee_id) FROM employee_assignments ea JOIN schools s ON s.id = ea.school_id
           WHERE ${scope} AND ea.is_active AND ea.position_type <> 'TEACHER')::int AS staff,
         (SELECT COUNT(*) FROM student_enrollments se JOIN sections sc ON sc.id = se.section_id
           JOIN classes c ON c.id = sc.class_id JOIN schools s ON s.id = c.school_id
           WHERE ${scope} AND se.status = 'ACTIVE')::int AS students,
         (SELECT COUNT(*) FROM sections sc JOIN classes c ON c.id = sc.class_id JOIN schools s ON s.id = c.school_id
           JOIN academic_years ay ON ay.id = c.academic_year_id AND ay.is_current
           WHERE ${scope})::int AS sections`,
      params
    );

    // Attendance over the last 10 working days that have data: staff present / active staff
    const attendance = await pool.query(
      `WITH staff AS (
         SELECT ea.id FROM employee_assignments ea JOIN schools s ON s.id = ea.school_id
          WHERE ${scope} AND ea.is_active
       ), days AS (
         SELECT DISTINCT (ae.event_time AT TIME ZONE 'Asia/Damascus')::date AS day
           FROM attendance_events ae WHERE ae.employee_assignment_id IN (SELECT id FROM staff)
          ORDER BY 1 DESC LIMIT 10
       )
       SELECT d.day::text AS day,
              (SELECT COUNT(DISTINCT ae.employee_assignment_id) FROM attendance_events ae
                WHERE ae.employee_assignment_id IN (SELECT id FROM staff) AND ae.event_type = 'IN'
                  AND (ae.event_time AT TIME ZONE 'Asia/Damascus')::date = d.day)::int AS present,
              (SELECT COUNT(*) FROM staff)::int AS total
         FROM days d ORDER BY d.day`,
      params
    );

    // Quota execution for the last complete week (current week is still in progress)
    const lastWeek = weekRange(shiftIso(weekRange().from, -1));
    const quotaRows = (await getQuotaSummary(lastWeek.from, lastWeek.to, {}))
      .filter((r) => ids === null || ids.includes(Number(r.school_id)));
    const quota = quotaRows.reduce(
      (t, r) => ({
        required: t.required + Number(r.required),
        executed: t.executed + Number(r.executed),
        notExecuted: t.notExecuted + Number(r.not_executed),
        excused: t.excused + Number(r.excused),
        teachersBelow: t.teachersBelow + (Number(r.remaining) > 0 ? 1 : 0),
      }),
      { required: 0, executed: 0, notExecuted: 0, excused: 0, teachersBelow: 0 }
    );

    // Items that need this user's attention
    const attention: { key: string; count: number }[] = [];
    const q = async (key: string, sql: string, p: unknown[]) => {
      const r = await pool.query(sql, p);
      attention.push({ key, count: Number(r.rows[0].n) });
    };
    if (u.role === "DIRECTORATE_ADMIN") { // the ministry has no review queue → no "needs attention" card
      await q("requests_pending",
        `SELECT COUNT(*) n FROM school_requests sr JOIN schools s ON s.id = sr.school_id
          WHERE ${scope} AND sr.status IN ('SUBMITTED', 'UNDER_REVIEW')`, params);
    }
    if (u.role === "MINISTRY_ADMIN") {
      await q("ministry_requests_pending", `SELECT COUNT(*) n FROM ministry_requests WHERE status IN ('SUBMITTED', 'UNDER_REVIEW')`, []);
    }
    if (u.role === "SCHOOL_PRINCIPAL" || u.role === "SCHOOL_DEPUTY") {
      await q("results_not_submitted",
        `SELECT COUNT(*) n FROM teaching_assignments ta JOIN sections sc ON sc.id = ta.section_id
          JOIN classes c ON c.id = sc.class_id
          LEFT JOIN result_sheets rs ON rs.teaching_assignment_id = ta.id AND rs.term = $2
          WHERE c.school_id = $1 AND ta.is_active AND rs.status IS DISTINCT FROM 'SUBMITTED'`, [u.schoolId, currentTerm()]);
      if (u.role === "SCHOOL_PRINCIPAL") {
        await q("offline_review", `SELECT COUNT(*) n FROM offline_captures WHERE school_id = $1 AND status = 'NEEDS_REVIEW'`, [u.schoolId]);
      }
      await q("my_requests_open",
        `SELECT COUNT(*) n FROM school_requests WHERE school_id = $1 AND status IN ('SUBMITTED', 'UNDER_REVIEW', 'RETURNED', 'APPROVED', 'IN_PROGRESS', 'COMPLETED')`, [u.schoolId]);
    }
    if (u.role === "SUPERVISOR") {
      await q("results_submitted_recent",
        `SELECT COUNT(*) n FROM result_sheets rs JOIN teaching_assignments ta ON ta.id = rs.teaching_assignment_id
          JOIN sections sc ON sc.id = ta.section_id JOIN classes c ON c.id = sc.class_id
          WHERE c.school_id = $1 AND rs.status = 'SUBMITTED' AND rs.submitted_at > now() - interval '14 days'`, [u.schoolId]);
    }
    if (u.role === "DIRECTORATE_ADMIN" || u.role === "SCHOOL_PRINCIPAL") {
      const alerts = await attendanceAlerts(ids ?? []);
      attention.push({ key: "attendance_alerts", count: alerts.alerts.length });
    }
    if (u.role !== "MINISTRY_ADMIN") {
      await q("on_leave_today",
        `SELECT COUNT(DISTINCT lv.employee_id) n FROM employee_leaves lv
          JOIN employee_assignments ea ON ea.employee_id = lv.employee_id AND ea.is_active
          JOIN schools s ON s.id = ea.school_id
          WHERE ${scope} AND CURRENT_DATE BETWEEN lv.start_date AND lv.end_date`, params);
    }

    res.json({
      success: true,
      data: {
        kind: "manager",
        counts: counts.rows[0],
        attendance: attendance.rows,
        quota: { week: lastWeek, ...quota },
        attention,
      },
    });
  })
);

// FR-DASH-01..06: indicators for a period (+ optional school), built with the same centralReport() as the exported
// central report, so the dashboard and the Excel for the same period show the same figures (FR-DASH-04).
router.get(
  "/indicators",
  handle<AuthRequest>(async (req, res) => {
    const u = req.user!;
    if (u.role === "TEACHER") throw new HttpError(403, "اللوحة المجمّعة غير متاحة للمعلم");
    const { from, to } = periodRange(req.query.from, req.query.to);
    const ids = req.query.schoolId ? [await resolveReadableSchool(u, req.query.schoolId)] : await readableSchoolIds(u);
    const report = await centralReport(ids, from, to);
    // the ministry sees indicators per directorate only, never per school
    if (u.role === "MINISTRY_ADMIN") (report as { schools: unknown[] }).schools = [];

    // FR-DASH-05: delivery of decisions sent by this ministry / directorate in the period
    let decisions = null;
    if (u.role === "MINISTRY_ADMIN" || u.role === "DIRECTORATE_ADMIN") {
      const sender = u.role === "MINISTRY_ADMIN" ? ["MINISTRY", null] : ["DIRECTORATE", u.directorateId];
      const lateDays = 3;
      const r = await pool.query(
        `SELECT m.id, m.kind, m.subject, m.requires_ack, to_char(m.sent_at AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD') AS sent_date,
                COUNT(mr.*)::int AS recipients,
                COUNT(mr.opened_at)::int AS opened,
                COUNT(mr.acknowledged_at)::int AS acknowledged,
                COUNT(*) FILTER (WHERE mr.opened_at IS NULL AND m.sent_at < now() - make_interval(days => $4))::int AS late_unopened,
                COUNT(*) FILTER (WHERE m.requires_ack AND mr.acknowledged_at IS NULL AND m.sent_at < now() - make_interval(days => $4))::int AS late_unacknowledged
           FROM messages m JOIN message_recipients mr ON mr.message_id = m.id
          WHERE m.status = 'SENT' AND m.sender_type = $1 AND ($2::bigint IS NULL OR m.sender_ref_id = $2)
            AND (m.sent_at AT TIME ZONE 'Asia/Damascus')::date BETWEEN $3 AND $5
          GROUP BY m.id ORDER BY m.sent_at DESC`,
        [sender[0], sender[1], from, lateDays, to]
      );
      decisions = { lateDays, messages: r.rows };
    }
    res.json({ success: true, data: { ...report, decisions } });
  })
);

export default router;
