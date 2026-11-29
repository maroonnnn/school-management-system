-- 014: the grade levels a request affects (e.g. a maths teacher shortage for the baccalaureate year) and how much each
-- grade matters for the request priority. Editable from /settings (grade_importance, request_priority_weights.level).
BEGIN;
ALTER TABLE school_requests
  ADD COLUMN IF NOT EXISTS affected_grades smallint[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT chk_request_grades CHECK (affected_grades <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]);

INSERT INTO settings (key, value, description) VALUES
  ('grade_importance', '{"1":0.10,"2":0.10,"3":0.10,"4":0.15,"5":0.20,"6":0.25,"7":0.30,"8":0.35,"9":0.40,"10":0.45,"11":0.50,"12":1.00}',
   'الأهمية التعليمية لكل صف (0 إلى 1) عند حساب أولوية الطلب؛ سنة الشهادة (12) الأعلى')
ON CONFLICT (key) DO NOTHING;

UPDATE settings SET value = value || '{"level":0.25}'::jsonb
 WHERE key = 'request_priority_weights' AND NOT (value ? 'level');
COMMIT;
