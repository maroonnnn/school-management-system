-- Days a teacher cannot work at this school (set by the principal; for shared teachers it mirrors the directorate's assignment).
-- Used by the timetable generator: a lesson is never placed on an unavailable day.
CREATE TABLE IF NOT EXISTS teacher_unavailability (
  employee_assignment_id bigint   NOT NULL REFERENCES employee_assignments(id) ON DELETE CASCADE,
  day_of_week            smallint NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  note                   text,
  created_at             timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (employee_assignment_id, day_of_week)
);
