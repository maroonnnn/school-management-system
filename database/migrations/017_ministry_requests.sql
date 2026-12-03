-- 017: requests that a directorate sends to the ministry (budget, staff, buildings...). Same life cycle as the school requests:
-- DRAFT -> SUBMITTED -> UNDER_REVIEW <-> RETURNED -> APPROVED / REJECTED -> IN_PROGRESS -> COMPLETED -> CLOSED (closed by the directorate).
BEGIN;
CREATE TABLE IF NOT EXISTS ministry_requests (
  id              bigserial PRIMARY KEY,
  request_number  varchar(40) NOT NULL UNIQUE,
  directorate_id  bigint NOT NULL REFERENCES directorates(id),
  created_by      bigint NOT NULL REFERENCES users(id),
  request_type    varchar(20) NOT NULL CHECK (request_type IN ('BUDGET', 'TEACHERS', 'BUILDINGS', 'TEXTBOOKS', 'EQUIPMENT', 'POLICY', 'OTHER')),
  title           varchar(200) NOT NULL,
  description     text NOT NULL,
  severity        smallint NOT NULL DEFAULT 3 CHECK (severity BETWEEN 1 AND 5),
  status          varchar(20) NOT NULL DEFAULT 'DRAFT'
                  CHECK (status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'RETURNED', 'APPROVED', 'REJECTED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  submitted_at    timestamptz,
  closed_at       timestamptz,
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ministry_requests_dir ON ministry_requests (directorate_id, status);

CREATE TABLE IF NOT EXISTS ministry_request_history (
  id          bigserial PRIMARY KEY,
  request_id  bigint NOT NULL REFERENCES ministry_requests(id) ON DELETE CASCADE,
  old_status  varchar(20),
  new_status  varchar(20) NOT NULL,
  changed_by  bigint NOT NULL REFERENCES users(id),
  notes       text,
  changed_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ministry_request_comments (
  id          bigserial PRIMARY KEY,
  request_id  bigint NOT NULL REFERENCES ministry_requests(id) ON DELETE CASCADE,
  author_id   bigint NOT NULL REFERENCES users(id),
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
COMMIT;
