-- 021: data for calibrating the face-match threshold with Otsu's method.
--  (1) a second ("alt") vector per enrolment, from a different frame of the same capture → a genuine score
--  (2) rejected kiosk attempts: the person says who they are, the principal confirms or denies → labelled
--      genuine / impostor scores, including the low genuine scores that accepted check-ins can never show.
-- No images are stored. The probe vector is kept (encrypted) only until the person names themselves.

ALTER TABLE face_embeddings
  ADD COLUMN IF NOT EXISTS alt_ciphertext bytea,
  ADD COLUMN IF NOT EXISTS alt_iv bytea,
  ADD COLUMN IF NOT EXISTS alt_auth_tag bytea;

CREATE TABLE IF NOT EXISTS face_rejected_attempts (
  id                    bigserial PRIMARY KEY,
  school_id             bigint NOT NULL REFERENCES schools(id),
  created_at            timestamptz NOT NULL DEFAULT now(),
  created_by            bigint REFERENCES users(id),
  model                 varchar(40) NOT NULL,
  probe_ciphertext      bytea,
  probe_iv              bytea,
  probe_auth_tag        bytea,
  claimed_employee_id   bigint REFERENCES employees(id),
  claimed_assignment_id bigint REFERENCES employee_assignments(id),
  score                 numeric(5,4) CHECK (score IS NULL OR (score >= 0 AND score <= 1)),
  status                varchar(12) NOT NULL DEFAULT 'UNCLAIMED'
                          CHECK (status IN ('UNCLAIMED', 'PENDING', 'CONFIRMED', 'DENIED')),
  reviewed_by           bigint REFERENCES users(id),
  reviewed_at           timestamptz,
  review_note           text,
  attendance_event_id   bigint REFERENCES attendance_events(id),
  -- once named, the probe vector is dropped; a reviewed attempt keeps only the score
  CONSTRAINT face_attempt_probe_dropped CHECK (status = 'UNCLAIMED' OR probe_ciphertext IS NULL),
  CONSTRAINT face_attempt_claimed CHECK (status = 'UNCLAIMED' OR (claimed_assignment_id IS NOT NULL AND score IS NOT NULL)),
  CONSTRAINT face_attempt_reviewed CHECK (status NOT IN ('CONFIRMED', 'DENIED') OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS face_rejected_attempts_school_status ON face_rejected_attempts (school_id, status);

INSERT INTO settings (key, value, description) VALUES
  ('face_calibration_min_samples', '30', 'أقل عدد عينات من كل نوع (نفس الشخص / شخص مختلف) لحساب عتبة أوتسو')
ON CONFLICT (key) DO NOTHING;
