-- Job titles inside the directorate (all of them use the DIRECTORATE_ADMIN role; the title decides what each one sees and does).
-- DIRECTOR / DEPUTY_DIRECTOR: everything the directorate does today.
-- PLANNING / ADMIN_AFFAIRS / BUILDINGS: department heads - only the requests referred to their department, plus their own reports.
ALTER TABLE users ADD COLUMN IF NOT EXISTS directorate_title varchar(20);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_directorate_title_chk;
ALTER TABLE users ADD CONSTRAINT users_directorate_title_chk
  CHECK (directorate_title IS NULL OR directorate_title IN ('DIRECTOR', 'DEPUTY_DIRECTOR', 'PLANNING', 'ADMIN_AFFAIRS', 'BUILDINGS'));

UPDATE users SET directorate_title = 'DIRECTOR'
 WHERE directorate_title IS NULL AND role_id = (SELECT id FROM roles WHERE name = 'DIRECTORATE_ADMIN');

-- a directorate account must have a title, and nobody else may
CREATE OR REPLACE FUNCTION validate_directorate_title() RETURNS trigger AS $$
DECLARE is_dir boolean;
BEGIN
  SELECT (name = 'DIRECTORATE_ADMIN') INTO is_dir FROM roles WHERE id = NEW.role_id;
  IF is_dir AND NEW.directorate_title IS NULL THEN
    RAISE EXCEPTION 'حساب المديرية يجب أن يكون له مسمّى وظيفي';
  END IF;
  IF NOT is_dir AND NEW.directorate_title IS NOT NULL THEN
    RAISE EXCEPTION 'المسمّى الوظيفي لحسابات المديرية فقط';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_directorate_title ON users;
CREATE TRIGGER trg_validate_directorate_title BEFORE INSERT OR UPDATE OF role_id, directorate_title ON users
  FOR EACH ROW EXECUTE FUNCTION validate_directorate_title();
