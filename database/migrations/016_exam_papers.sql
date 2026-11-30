-- 016: question papers for quizzes (مذاكرة) and exams (فحص) that a teacher sends straight to the principal.
-- The file is stored encrypted (AES-256-GCM); only the uploading teacher and the principal of the school can read it.
BEGIN;
CREATE TABLE IF NOT EXISTS exam_papers (
  id              bigserial PRIMARY KEY,
  school_id       bigint NOT NULL REFERENCES schools(id),
  uploader_user_id bigint NOT NULL REFERENCES users(id),
  kind            varchar(10) NOT NULL CHECK (kind IN ('QUIZ', 'EXAM')),
  subject_id      bigint NOT NULL REFERENCES subjects(id),
  section_id      bigint NOT NULL REFERENCES sections(id),
  term            smallint NOT NULL CHECK (term IN (1, 2)),
  exam_date       date,
  title           varchar(200) NOT NULL,
  notes           text,
  file_name       varchar(200) NOT NULL,
  file_path       varchar(300) NOT NULL,
  file_type       varchar(100) NOT NULL,
  file_size       integer NOT NULL,
  file_iv         bytea NOT NULL,
  file_tag        bytea NOT NULL,
  revision        integer NOT NULL DEFAULT 1,
  status          varchar(12) NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'RECEIVED', 'RETURNED')),
  principal_notes text,
  decided_by      bigint REFERENCES users(id),
  decided_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_exam_papers_school_status ON exam_papers (school_id, status);
CREATE INDEX IF NOT EXISTS idx_exam_papers_uploader ON exam_papers (uploader_user_id);

-- a paper the principal has received is final
CREATE OR REPLACE FUNCTION exam_papers_lock_received() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'RECEIVED' THEN
    RAISE EXCEPTION 'لا يمكن تعديل نموذج أسئلة تم استلامه من المدير';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_exam_papers_lock_received ON exam_papers;
CREATE TRIGGER trg_exam_papers_lock_received BEFORE UPDATE ON exam_papers
  FOR EACH ROW EXECUTE FUNCTION exam_papers_lock_received();
COMMIT;
