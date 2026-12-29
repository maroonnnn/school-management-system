-- Demo baccalaureate marks (exam 2026) for every active grade-12 student, the same deterministic values as generate_seed.py:
-- total = 1250 + (hash of the student number mod 1150), out of 2400. Safe to run again.
UPDATE baccalaureate_results b
   SET total_score = round((1250 + (abs(hashtext(st.student_number)) % 1150))::numeric, 1), max_score = 2400
  FROM students st
 WHERE st.id = b.student_id AND b.exam_year = 2026;

INSERT INTO baccalaureate_results (student_id, exam_year, total_score, max_score, imported_by)
SELECT DISTINCT se.student_id, 2026, round((1250 + (abs(hashtext(st.student_number)) % 1150))::numeric, 1), 2400,
       (SELECT u.id FROM users u WHERE u.directorate_id = sch.directorate_id ORDER BY u.id LIMIT 1)
  FROM student_enrollments se
  JOIN sections sc ON sc.id = se.section_id
  JOIN classes c ON c.id = sc.class_id AND c.grade_level = 12
  JOIN schools sch ON sch.id = c.school_id
  JOIN students st ON st.id = se.student_id
 WHERE se.status = 'ACTIVE'
ON CONFLICT (student_id, exam_year) DO NOTHING;

SELECT count(*) AS marks, count(*) FILTER (WHERE total_score * 100 / max_score >= 95) AS above_95 FROM baccalaureate_results WHERE exam_year = 2026;
