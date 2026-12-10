-- Student promotion at the end of the school year (requested by the user, 2026-12-11).
-- The school computes the year result of every student from the two term results, the principal reviews the suggestions
-- (exceptions with a reason), submits them to the directorate, the directorate approves or returns them, then the principal
-- prepares the sections of the next year and runs the promotion: one new enrollment per student in the next year.
-- Grade 12: the outcome comes from the official baccalaureate exam (passed / supplementary / failed), entered by the school.

-- 1) Enrollments: repeat flag and a status for next-year enrollments created by the promotion (the year has not started yet).
ALTER TABLE student_enrollments ADD COLUMN IF NOT EXISTS is_repeat boolean NOT NULL DEFAULT false;
ALTER TABLE student_enrollments DROP CONSTRAINT IF EXISTS chk_enrollment_status;
ALTER TABLE student_enrollments ADD CONSTRAINT chk_enrollment_status
  CHECK (status IN ('ACTIVE', 'TRANSFERRED', 'WITHDRAWN', 'GRADUATED', 'UPCOMING'));

-- A student is enrolled at most once in a given academic year; a section never exceeds its capacity.
CREATE OR REPLACE FUNCTION validate_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_year bigint;
  v_capacity int;
  v_count int;
BEGIN
  IF NEW.status IN ('WITHDRAWN', 'TRANSFERRED') THEN RETURN NEW; END IF;
  SELECT c.academic_year_id, sc.capacity INTO v_year, v_capacity
    FROM sections sc JOIN classes c ON c.id = sc.class_id WHERE sc.id = NEW.section_id;
  IF EXISTS (SELECT 1 FROM student_enrollments se JOIN sections sc ON sc.id = se.section_id JOIN classes c ON c.id = sc.class_id
              WHERE se.student_id = NEW.student_id AND c.academic_year_id = v_year AND se.id <> NEW.id
                AND se.status NOT IN ('WITHDRAWN', 'TRANSFERRED')) THEN
    RAISE EXCEPTION 'الطالب مسجّل مسبقاً في هذه السنة الدراسية';
  END IF;
  IF v_capacity IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.section_id IS DISTINCT FROM OLD.section_id) THEN
    SELECT COUNT(*) INTO v_count FROM student_enrollments
     WHERE section_id = NEW.section_id AND status NOT IN ('WITHDRAWN', 'TRANSFERRED') AND id <> NEW.id;
    IF v_count >= v_capacity THEN
      RAISE EXCEPTION 'الشعبة ممتلئة (الطاقة الاستيعابية % طالباً)', v_capacity;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_validate_enrollment ON student_enrollments;
CREATE TRIGGER trg_validate_enrollment BEFORE INSERT OR UPDATE OF section_id, status ON student_enrollments
  FOR EACH ROW EXECUTE FUNCTION validate_enrollment();

-- 2) Inputs of the school while the results are being prepared: exceptions and the baccalaureate outcome.
CREATE TABLE IF NOT EXISTS promotion_inputs (
  enrollment_id        bigint PRIMARY KEY REFERENCES student_enrollments(id) ON DELETE CASCADE,
  outcome_override     varchar(20) CHECK (outcome_override IN ('PROMOTED', 'REPEAT', 'TRANSFERRED', 'PENDING')),
  override_reason      text,
  bacc_result          varchar(20) CHECK (bacc_result IN ('PASSED', 'SUPPLEMENTARY', 'FAILED')),
  supplementary_result varchar(20) CHECK (supplementary_result IN ('PASSED', 'FAILED')),
  updated_by           bigint REFERENCES users(id),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_override_reason CHECK (outcome_override IS NULL OR length(trim(coalesce(override_reason, ''))) >= 3),
  CONSTRAINT chk_supplementary CHECK (supplementary_result IS NULL OR bacc_result = 'SUPPLEMENTARY')
);

-- 3) One promotion file per school and year: DRAFT → SUBMITTED → APPROVED | RETURNED → EXECUTED.
CREATE TABLE IF NOT EXISTS promotion_batches (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id        bigint NOT NULL REFERENCES schools(id),
  academic_year_id bigint NOT NULL REFERENCES academic_years(id),
  status           varchar(20) NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'APPROVED', 'RETURNED', 'EXECUTED')),
  rules            jsonb NOT NULL,                     -- the rules in force when the file was submitted
  plan             jsonb,                              -- sections of the next year: [{grade, track, sections, capacity}]
  submitted_by     bigint NOT NULL REFERENCES users(id),
  submitted_at     timestamptz NOT NULL DEFAULT now(),
  reviewed_by      bigint REFERENCES users(id),
  reviewed_at      timestamptz,
  review_note      text,
  executed_by      bigint REFERENCES users(id),
  executed_at      timestamptz,
  to_year_id       bigint REFERENCES academic_years(id),
  UNIQUE (school_id, academic_year_id),
  CONSTRAINT chk_return_note CHECK (status <> 'RETURNED' OR length(trim(coalesce(review_note, ''))) >= 3)
);

-- 4) The decision for every student (snapshot taken when the file is submitted) — also the promotion log.
CREATE TABLE IF NOT EXISTS promotion_decisions (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id          bigint NOT NULL REFERENCES promotion_batches(id) ON DELETE CASCADE,
  enrollment_id     bigint NOT NULL REFERENCES student_enrollments(id),
  student_id        bigint NOT NULL REFERENCES students(id),
  grade_level       int NOT NULL,
  section_name      varchar(50),
  year_average      numeric(5,2),
  failed_subjects   int NOT NULL DEFAULT 0,
  missing_subjects  int NOT NULL DEFAULT 0,
  details           jsonb NOT NULL DEFAULT '[]',
  suggested_outcome varchar(20) NOT NULL,
  outcome           varchar(20) NOT NULL CHECK (outcome IN ('PROMOTED', 'REPEAT', 'TRANSFERRED', 'GRADUATED', 'PENDING')),
  target_grade      int,                                -- NULL: graduated or pending
  leaves_school     boolean NOT NULL DEFAULT false,     -- next grade belongs to another stage (another school)
  reason            text NOT NULL,
  is_exception      boolean NOT NULL DEFAULT false,
  new_enrollment_id bigint REFERENCES student_enrollments(id),
  resolved_by       bigint REFERENCES users(id),        -- a pending decision settled after the promotion was run
  resolved_at       timestamptz,
  UNIQUE (batch_id, enrollment_id)
);
CREATE INDEX IF NOT EXISTS idx_promotion_decisions_batch ON promotion_decisions(batch_id);

-- Approved decisions are final: only the link to the new enrollment may be written, and a pending decision may be settled once.
CREATE OR REPLACE FUNCTION protect_promotion_decisions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  SELECT status INTO v_status FROM promotion_batches WHERE id = COALESCE(NEW.batch_id, OLD.batch_id);
  IF v_status IN ('APPROVED', 'EXECUTED') THEN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'لا يمكن حذف قرار ترفيع بعد اعتماده'; END IF;
    IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'لا يمكن إضافة قرارات لملف ترفيع معتمد'; END IF;
    IF OLD.outcome <> 'PENDING' AND (NEW.outcome, NEW.target_grade, NEW.reason, NEW.year_average, NEW.leaves_school)
         IS DISTINCT FROM (OLD.outcome, OLD.target_grade, OLD.reason, OLD.year_average, OLD.leaves_school) THEN
      RAISE EXCEPTION 'قرار الترفيع معتمد ولا يمكن تعديله';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS trg_protect_promotion_decisions ON promotion_decisions;
CREATE TRIGGER trg_protect_promotion_decisions BEFORE INSERT OR UPDATE OR DELETE ON promotion_decisions
  FOR EACH ROW EXECUTE FUNCTION protect_promotion_decisions();

-- 5) Rules (editable in the settings page). The defaults are an example, to be set from the ministry's instructions.
INSERT INTO settings (key, value, description) VALUES
  ('promotion_rules',
   '{"pass_mark": 50, "min_average": 50, "max_failed_subjects": 2, "term_weights": [0.5, 0.5], "max_repeats_per_stage": 1, "auto_promote_grades": [], "section_capacity": 25}',
   'شروط الترفيع: علامة نجاح المادة، المعدل الأدنى، أقصى عدد مواد راسبة، وزن الفصلين، أقصى عدد مرات إعادة بالحلقة (بعدها ينقل الطالب)، صفوف ترفيع تلقائي، وطاقة الشعبة الافتراضية')
ON CONFLICT (key) DO NOTHING;
