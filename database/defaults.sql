-- Reference data every database needs (not pilot/demo data).
-- schema.sql is schema-only, so data inserted by migrations must also live here.
-- Rebuild order: schema.sql → defaults.sql → seed.sql
-- Keep in sync when a migration adds a setting.
BEGIN;
INSERT INTO settings (key, value, description) VALUES
  ('permanent_quota_rules', '[{"minYears":0,"quota":22},{"minYears":10,"quota":21},{"minYears":20,"quota":19}]',
   'نصاب المعلم المثبّت الأسبوعي حسب سنين الخدمة (أعلى minYears ينطبق)'),
  ('contract_lesson_rate', '15000', 'أجر الحصة للمعلم الوكيل بالليرة السورية (للعرض/التقدير فقط)'),
  ('lesson_duration_minutes', '45', 'مدة الحصة بالدقائق (FR-SCH-05)'),
  ('late_tolerance_minutes', '15', 'سماحية التأخير بالدقائق'),
  ('period_times', '{"1":"08:00","2":"08:45","3":"09:30","4":"10:30","5":"11:15","6":"12:00"}',
   'وقت بداية كل حصة (رقم الحصة → HH:MM)'),
  ('work_days', '[1,2,3,4,5]', 'أيام الدوام: 1 = الأحد ... 7 = السبت'),
  ('staff_work_hours', '{"start":"08:00","end":"13:30"}', 'دوام الكادر الإداري (غير المعلمين)'),
  ('duplicate_event_window_minutes', '2', 'تجاهل حدث مكرر لنفس الموظف والنوع خلال هذه المدة (FR-ATT-08)'),
  ('face_match_threshold', '0.42', 'حد التطابق الوحيد (تشابه جيب التمام) لقبول التعرّف على الوجه (FR-ATT-05)'),
  ('face_calibration_min_samples', '30', 'أقل عدد عينات من كل نوع (نفس الشخص / شخص مختلف) لحساب عتبة أوتسو'),
  ('request_priority_weights', '{"severity":0.30,"affected":0.20,"waiting":0.20,"fragility":0.15,"repetition":0.15,"level":0.25}',
   'أوزان عوامل أولوية الطلب (FR-REQ-16, FR-ALG-02)'),
  ('grade_importance', '{"1":0.10,"2":0.10,"3":0.10,"4":0.15,"5":0.20,"6":0.25,"7":0.30,"8":0.35,"9":0.40,"10":0.45,"11":0.50,"12":1.00}',
   'الأهمية التعليمية لكل صف (0 إلى 1) عند حساب أولوية الطلب؛ سنة الشهادة (12) الأعلى'),
  ('scholarship_top_count', '3', 'عدد الطلاب الأوائل المعروضين من كل مدرسة فيها صف بكالوريا (منحة الأوائل)'),
  ('scholarship_min_percent', '95', 'النسبة الدنيا (٪) في فحص البكالوريا ليظهر الطالب ضمن الأوائل (منح الأوائل)'),
  ('request_overdue_days', '7', 'يُعتبر الطلب المفتوح متأخراً بعد هذا العدد من الأيام (FR-REQ-16)'),
  ('school_performance_weights', '{"attendance":0.35,"quota":0.30,"requests":0.15,"results":0.20}',
   'أوزان مؤشر أداء المدرسة: الحضور، إنجاز النصاب، سرعة معالجة الطلبات، مستوى المحصّلات'),
  ('school_need_weights', '{"shortage":0.30,"absence":0.30,"overdue":0.20,"decline":0.20}',
   'أوزان مؤشر الاحتياج المركّب (FR-ALG-08): نقص الكادر، الغياب، الطلبات المتأخرة، تراجع النتائج')
ON CONFLICT (key) DO NOTHING;
-- migration 020: student promotion rules (example values, to be set from the ministry's instructions)
INSERT INTO settings (key, value, description) VALUES
  ('promotion_rules',
   '{"pass_mark": 50, "min_average": 50, "max_failed_subjects": 2, "term_weights": [0.5, 0.5], "max_repeats_per_stage": 1, "auto_promote_grades": [], "section_capacity": 25}',
   'شروط الترفيع: علامة نجاح المادة، المعدل الأدنى، أقصى عدد مواد راسبة، وزن الفصلين، أقصى عدد مرات إعادة بالحلقة (بعدها ينقل الطالب)، صفوف ترفيع تلقائي، وطاقة الشعبة الافتراضية')
ON CONFLICT (key) DO NOTHING;
COMMIT;
