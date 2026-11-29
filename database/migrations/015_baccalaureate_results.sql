-- 015: national baccalaureate exam results (issued by the ministry) so the directorate can list the top students of
-- every school that has a baccalaureate class (scholarship candidates). The ministry imports them by student number.
BEGIN;
CREATE TABLE IF NOT EXISTS baccalaureate_results (
  id           bigserial PRIMARY KEY,
  student_id   bigint NOT NULL REFERENCES students(id),
  exam_year    smallint NOT NULL CHECK (exam_year BETWEEN 2000 AND 2100),
  total_score  numeric(6,1) NOT NULL CHECK (total_score >= 0),
  max_score    numeric(6,1) NOT NULL DEFAULT 2400 CHECK (max_score > 0),
  imported_by  bigint REFERENCES users(id),
  imported_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_bac_student_year UNIQUE (student_id, exam_year),
  CONSTRAINT chk_bac_total_le_max CHECK (total_score <= max_score)
);
CREATE INDEX IF NOT EXISTS idx_bac_year_score ON baccalaureate_results (exam_year, total_score DESC);

INSERT INTO settings (key, value, description) VALUES
  ('scholarship_top_count', '3', 'عدد الطلاب الأوائل المعروضين من كل مدرسة فيها صف بكالوريا (منحة الأوائل)')
ON CONFLICT (key) DO NOTHING;
COMMIT;
