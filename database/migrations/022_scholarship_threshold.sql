-- Top-student grants (2026-12-30, user decision): the directorate uploads the national baccalaureate marks of all its
-- grade-12 students; every student at or above this percentage appears among the top students, with the school.
-- The first student of each school is derived from the same marks.
INSERT INTO settings (key, value, description)
VALUES ('scholarship_min_percent', '95', 'النسبة الدنيا (٪) في فحص البكالوريا ليظهر الطالب ضمن الأوائل (منح الأوائل)')
ON CONFLICT (key) DO NOTHING;
