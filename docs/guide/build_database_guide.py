"""
Builds "Database_Guide_AR.pdf": an Arabic explanation of the PostgreSQL database of the project.
Run:  python docs/guide/build_database_guide.py   (needs Google Chrome; the ERD figures come from docs/diagrams/out)
"""
import html
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "diagrams" / "out"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
FONTS = "file:///C:/Users/USER/Desktop/school-management-system/frontend/node_modules/@fontsource/cairo/files"

CSS = """
@font-face { font-family: "CairoF"; font-weight: 400; src: url("%(f)s/cairo-arabic-400-normal.woff2"); unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFF; }
@font-face { font-family: "CairoF"; font-weight: 700; src: url("%(f)s/cairo-arabic-700-normal.woff2"); unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFF; }
@font-face { font-family: "CairoF"; font-weight: 400; src: url("%(f)s/cairo-latin-400-normal.woff2"); unicode-range: U+0000-00FF, U+2000-206F; }
@font-face { font-family: "CairoF"; font-weight: 700; src: url("%(f)s/cairo-latin-700-normal.woff2"); unicode-range: U+0000-00FF, U+2000-206F; }
:root { --g9:#0b3b2e; --g7:#14604a; --g1:#e8f2ed; --gold:#b9a26a; --ink:#17231f; --mut:#5b6b64; }
@page { size: A4; margin: 15mm 14mm 15mm 14mm; }
* { box-sizing: border-box; }
body { font-family: "CairoF", "Segoe UI", Arial, sans-serif; color: var(--ink); font-size: 10.8pt; line-height: 1.7; margin: 0; }
h1 { color: #fff; font-size: 28pt; margin: 0 0 6px; }
h2 { font-size: 15.5pt; color: var(--g9); margin: 22px 0 6px; padding-bottom: 4px; border-bottom: 3px solid var(--gold); page-break-after: avoid; }
h3 { font-size: 12pt; color: var(--g7); margin: 12px 0 3px; page-break-after: avoid; }
p { margin: 4px 0 8px; text-align: justify; }
ul { margin: 3px 0 9px; padding-inline-start: 20px; } li { margin: 2px 0; }
code, .en { font-family: Consolas, "Courier New", monospace; direction: ltr; unicode-bidi: embed; background: #f1f4f2; padding: 0 4px; border-radius: 3px; font-size: 9.6pt; }
.cover { height: 265mm; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; page-break-after: always; background: linear-gradient(160deg, #0b3b2e, #14604a); color: #fff; border-radius: 8px; }
.cover .sub { font-size: 14pt; color: #e9dfc2; } .cover .bar { width: 120px; height: 4px; background: var(--gold); margin: 22px auto; }
.cover .meta { font-size: 11.5pt; color: #d6e6de; line-height: 2; margin-top: 18px; }
.pb { page-break-before: always; }
.box { background: var(--g1); border-right: 5px solid var(--g7); padding: 6px 14px; border-radius: 6px; margin: 9px 0; page-break-inside: avoid; }
.warn { background: #fbf4e3; border-right-color: var(--gold); }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0; }
.stat { background: var(--g1); border-radius: 8px; padding: 8px 6px; text-align: center; }
.stat b { display: block; font-size: 20pt; color: var(--g9); line-height: 1.2; } .stat span { font-size: 9.5pt; color: var(--mut); }
table { width: 100%%; border-collapse: collapse; font-size: 9.6pt; margin: 8px 0 12px; }
th { background: var(--g9); color: #fff; padding: 5px 8px; text-align: right; }
td { border: 1px solid #cfd9d4; padding: 4px 8px; vertical-align: top; } tr { page-break-inside: avoid; }
tr:nth-child(even) td { background: #f7faf8; }
.fig { text-align: center; margin: 6px 0 8px; border: 1px solid #d9e2dd; border-radius: 8px; padding: 6px; background: #fff; page-break-inside: avoid; }
.fig img { max-width: 100%%; max-height: 100mm; }
.sec { page-break-inside: avoid; }
"""  % {"f": FONTS}


def e(s):
    return html.escape(s)


def tbl(head, rows, widths=None):
    th = "".join(f"<th>{e(h)}</th>" for h in head)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    return f"<table><tr>{th}</tr>{body}</table>"


def img(name):
    return f'<div class="fig"><img src="file:///{(OUT / (name + ".png")).as_posix()}"></div>'


def c(s):
    return f"<code>{e(s)}</code>"


# ------------------------------------------------------------------------------------------------ content
parts = []
parts.append(f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>شرح قاعدة البيانات</title><style>{CSS}</style></head><body>
<div class="cover">
  <div style="font-size:13pt;color:#e9dfc2">الجمهورية العربية السورية · وزارة التربية والتعليم</div><div class="bar"></div>
  <h1>شرح قاعدة البيانات</h1>
  <div class="sub">النظام المركزي لإدارة ومتابعة المدارس</div><div class="bar"></div>
  <div class="meta">PostgreSQL · 49 جدولاً · قواعد مفروضة داخل القاعدة نفسها<br>الجداول، العلاقات، القيود، الأمان، وكيف تُبنى وتتغيّر</div>
</div>""")

parts.append(f"""
<h2>1) فكرة قاعدة البيانات باختصار</h2>
<p>قاعدة البيانات هي <b>مصدر الحقيقة الوحيد</b> بالنظام: كل ما تراه الشاشات والتقارير واللوحات (حضور، جداول، نصاب، طلبات، رسائل، محصّلات) يأتي من هنا. استخدمنا <b>PostgreSQL</b> لأنها علاقية (الجداول مرتبطة بمفاتيح)، وتدعم المعاملات (إما تنجح العملية كلها أو لا شيء)، وتسمح بكتابة <b>قيود وtriggers</b> تحمي البيانات حتى لو أخطأ الكود.</p>
<div class="box"><b>الفكرة الأهم:</b> لا نعتمد على الواجهة ولا على الخادم وحدهما بحماية البيانات. القواعد الحساسة (لا تعديل على الأحداث الخام، لا تعديل على الرسالة بعد إرسالها، لا تعارض بجدول المعلم...) <b>مكتوبة داخل القاعدة</b>، فتبقى مضمونة مهما تغيّر الكود.</div>

<div class="stats">
<div class="stat"><b>46</b><span>جدولاً</span></div>
<div class="stat"><b>18</b><span>trigger للحماية</span></div>
<div class="stat"><b>77</b><span>قيد CHECK</span></div>
<div class="stat"><b>25</b><span>قيد فريد (UNIQUE)</span></div>
<div class="stat"><b>110</b><span>فهرس</span></div>
<div class="stat"><b>20</b><span>دالة</span></div>
<div class="stat"><b>1</b><span>View (النصاب)</span></div>
<div class="stat"><b>19</b><span>ملف تغيير (migration)</span></div>
</div>
<p>أرقام بيانات العرض الحالية: مديريتان، 8 مدارس، 142 موظفاً، 1200 طالب، 1440 حصة بالجداول، نحو 19 ألف حدث حضور، وحجم القاعدة حوالي 17 ميغابايت.</p>

<h2>2) كيف نتعامل مع القاعدة من الكود</h2>
<ul>
<li>نستخدم مكتبة <code>pg</code> مع <b>استعلامات SQL مباشرة ومُعلَّمة</b> (<code>$1, $2</code>) بدل ORM: فلا يوجد حقن SQL، ونتحكم بدقة بالاستعلامات المعقدة (التقارير، حالة الحصص).</li>
<li>كل خدمة (service) تحتوي منطق العمل والـ SQL الخاص بها، والـ routes لا تلمس القاعدة مباشرة.</li>
<li>أعمدة التاريخ <code>DATE</code> نعيدها نصاً <code>YYYY-MM-DD</code> حتى لا يتغيّر اليوم بسبب فرق التوقيت، وأعمدة <code>bigint</code> تصل للواجهة نصاً فنقارنها بـ <code>Number()</code>.</li>
<li>العمليات المركّبة (اعتماد برنامج الحصص، إدخال حدث حضور مع سجله) تتم داخل <b>معاملة واحدة</b>.</li>
</ul>

<h2 class="pb">3) خريطة الجداول: تسع مجموعات</h2>
<p>الجداول الـ 46 مقسّمة بحسب الوظيفة. وكل مجموعة لها مخطط علاقات (ERD) بقسم لاحق.</p>
""")

groups = [
    ("1", "الهيكل التنظيمي والحسابات", "ministries, directorates, schools, roles, users", "الوزارة ← المديريات ← المدارس، والمستخدمون وأدوارهم"),
    ("2", "الموظفون والتعيينات", "employees, employee_assignments, teacher_profiles, school_deputy_authorizations, teacher_unavailability", "الكادر، تعيين كل موظف بمدرسته، ملف المعلم، تفويض النائب، أيام عدم توفر المعلم"),
    ("3", "الصفوف والطلاب", "academic_years, classes, sections, students, student_enrollments, baccalaureate_results, promotion_inputs, promotion_batches, promotion_decisions", "السنة الدراسية، الصفوف والشعب، الطلاب وتسجيلهم، نتائج البكالوريا، والترفيع (استثناءات المدير، ملف المدرسة، قرار كل طالب)"),
    ("4", "المواد والجداول", "subjects, teaching_assignments, timetables, timetable_periods", "المواد، من يدرّس ماذا لأي شعبة، وبرنامج الحصص"),
    ("5", "الحضور والوجه", "attendance_events, face_embeddings, attendance_corrections, power_outages, offline_captures", "أحداث الدخول والخروج، متجهات الوجه المشفّرة، التصحيحات، الانقطاعات، اللقطات المعلّقة"),
    ("6", "الإجازات والحصص والتقارير", "employee_leaves, lesson_executions, report_approvals", "الإجازات، تصحيح حالة حصة، واعتماد التقرير الشهري"),
    ("7", "الطلبات", "school_requests, request_status_history, request_attachments, request_comments, ministry_requests, ministry_request_history, ministry_request_comments", "طلبات المدارس للمديرية وطلبات المديريات للوزارة مع سجل الحالات والتعليقات"),
    ("8", "الرسائل والإشعارات", "messages, message_recipients, message_attachments, notifications, notification_reads", "التعاميم والرسائل وحالة فتحها، والإشعارات"),
    ("9", "المحصّلات ونماذج الأسئلة والتدقيق", "result_sheets, term_results, result_corrections, exam_papers, audit_logs", "كشوف المحصّلات وتصحيحاتها، نماذج الأسئلة المشفّرة، وسجل التدقيق"),
    ("—", "الإعدادات", "settings", "15 مفتاحاً قابلاً للتعديل (انظر القسم 8)"),
]
parts.append(tbl(["#", "المجموعة", "الجداول", "ماذا تخزّن"],
                 [[g[0], f"<b>{e(g[1])}</b>", f'<span class="en">{e(g[2])}</span>', e(g[3])] for g in groups]))

parts.append("""
<h2>4) مفاهيم التصميم الأساسية</h2>
<h3>الأشخاص والتعيينات</h3>
<p>ميّزنا بين <b>الموظف</b> (employees: الشخص نفسه) و<b>التعيين</b> (employee_assignments: عمله بمدرسة معينة). السبب: المعلم <b>الوكيل</b> قد يعمل بأكثر من مدرسة بنفس الوقت، فله تعيين لكل مدرسة، ومجموع ساعاته ≤ تكليفه. أما الحضور والنصاب والتكليفات فكلها تُربط بالتعيين لا بالشخص.</p>
<h3>المستخدم مقابل الموظف</h3>
<p>جدول <code>users</code> هو حساب الدخول (اسم مستخدم وكلمة مرور مشفّرة bcrypt ودور ونطاق). وقد يرتبط بموظف (<code>employee_id</code>) كحساب المعلم. الموظف الإداري يملك سجل حضور بدون حساب دخول.</p>
<h3>النطاق (Scope)</h3>
<p>كل مستخدم مربوط بوزارة أو مديرية أو مدرسة (الأعمدة <code>ministry_id</code>, <code>directorate_id</code>, <code>school_id</code>)، ومنها يُحدَّد ما يراه. والمسمّى الوظيفي لحساب المديرية (<code>directorate_title</code>) إلزامي بـ trigger.</p>
<h3>الأحداث الخام مقابل المشتق</h3>
<p>جدول <code>attendance_events</code> يحفظ <b>الأحداث الخام</b> فقط (دخول/خروج) ولا يعدَّل. أما الحالة (حاضر، متأخر...) والنصاب والتقارير فلا تُخزَّن، بل <b>تُحسب عند الطلب</b> من الأحداث الخام بدوال نقية. فلا تتناقض الأرقام، وأي تصحيح بسجل منفصل (<code>attendance_corrections</code>).</p>
<h3>سجل الحالات</h3>
<p>الطلبات تحتفظ بتاريخها كاملاً بجدول <code>request_status_history</code> (من غيّر الحالة، ومتى، ولماذا)، وكذلك طلبات المديريات للوزارة.</p>
""")

# ERD sections
erds = [
    ("erd_1_organisation", "المجموعة 1: الهيكل التنظيمي والحسابات", [
        ("users", "الحسابات: <code>username</code>، <code>password_hash</code> (bcrypt)، <code>role_id</code>، النطاق، <code>is_active</code> (تعطيل الحساب يوقف وصوله فوراً)، <code>directorate_title</code>."),
        ("roles", "الأدوار الستة: مسؤول وزارة، مسؤول مديرية، مدير مدرسة، نائب، معلم، موجّه."),
        ("schools", "المدرسة: المديرية، <code>stage</code> الحلقة (1 أو 2 أو 3)."),
    ], "الوزارة تضم مديريات، والمديرية تضم مدارس. وكل حساب يشير لدوره ولنطاقه."),
    ("erd_2_staff", "المجموعة 2: الموظفون والتعيينات", [
        ("employees", "الشخص: الاسم، الرقم الوظيفي، التخصص."),
        ("employee_assignments", "تعيينه بمدرسة: نوع المنصب (معلم/إداري...)، وهل هو فعّال. تعيين فعّال واحد لكل موظف بكل مدرسة (قيد فريد)."),
        ("teacher_profiles", "ملف المعلم: نوع التعيين (مثبّت أو وكيل)، سنوات الخدمة، ساعات تكليف الوكيل."),
        ("school_deputy_authorizations", "ما فوّضه المدير للنائب (إدخال يدوي، طلبات، مراسلات)."),
        ("teacher_unavailability", "أيام لا يداوم فيها المعلم، يستعملها المساعد الآلي للجداول."),
    ], "الموظف له تعيين أو أكثر، والمعلم له ملف. التفويض يربط مدرسة بالنائب."),
    ("erd_3_classes_students", "المجموعة 3: الصفوف والشعب والطلاب", [
        ("academic_years", "السنة الدراسية (سنة واحدة حالية)."),
        ("classes / sections", "الصف بمدرسة لسنة معينة، وتحته شعب. للحلقة الثالثة للشعبة فرع (علمي، أدبي، تجاري، صناعي)."),
        ("students / student_enrollments", "الطالب، وتسجيله بشعبة بسنة معينة. حالة التسجيل <code>UPCOMING</code> لسنة قادمة بعد الترفيع، وعمود <code>is_repeat</code> للمعيد؛ وtrigger يمنع تسجيل الطالب مرتين بنفس السنة وتجاوز طاقة الشعبة."),
        ("baccalaureate_results", "المجموع الذي تسجّله المديرية للطالب الأول لمنحة الأوائل."),
        ("promotion_inputs", "ما يدخله المدير للطالب: استثناء بالنتيجة مع سبب إلزامي، ونتيجة البكالوريا والدورة التكميلية."),
        ("promotion_batches", "ملف نتائج مدرسة لسنة واحدة: الحالة (أُرسل، اعتُمد، أُعيد، نُفّذ)، الشروط والخطة المحفوظة، وملاحظة المديرية. ملف واحد لكل مدرسة وسنة."),
        ("promotion_decisions", "لقطة قرار كل طالب عند الإرسال: المعدل، المواد الراسبة، المقترح الآلي، النتيجة النهائية، الاستثناء وسببه. trigger يجمّدها بعد الاعتماد."),
    ], "الصف لازم يطابق حلقة المدرسة (trigger)، والفرع إلزامي للحلقة 3 وممنوع لغيرها. وبعد الترفيع القرارات المعتمدة ما بتتعدّل (trigger)."),
    ("erd_4_teaching_timetables", "المجموعة 4: المواد والتكليفات والجداول", [
        ("subjects", "المواد."),
        ("teaching_assignments", "تكليف: معلم (عبر تعيينه) يدرّس مادة لشعبة بعدد حصص أسبوعي."),
        ("timetables / timetable_periods", "برنامج الشعبة، وكل حصة بيوم ورقم حصة ووقت."),
    ], "جدول المعلم مشتق من جداول الشعب. وtrigger يمنع كون المعلم بحصتين بنفس الوقت عبر كل المدارس."),
    ("erd_5_attendance", "المجموعة 5: الحضور والوجه", [
        ("attendance_events", "الحدث الخام: <code>event_type</code> (IN/OUT)، <code>event_time</code>، طريقة التحقق (وجه/يدوي)، <code>match_score</code>، <code>client_event_id</code> (فريد لمنع التكرار من المزامنة)."),
        ("face_embeddings", "متجه الوجه <b>مشفّر</b> (<code>ciphertext, iv, auth_tag</code>) لكل موظف، بدون صور."),
        ("attendance_corrections", "اقتراح تصحيح واعتماده، المقترِح لا يعتمد تصحيحه (CHECK)."),
        ("power_outages", "انقطاع كهرباء رسمي (من–إلى) تُستثنى منه الحصص المتأثرة."),
        ("offline_captures", "لقطات دون اتصال مشكوك فيها بانتظار قرار المدير، مشفّرة وتُحذف بعد القرار أو 7 أيام."),
    ], "لا تعديل ولا حذف للأحداث الخام (trigger)، وتصحيحها يتم بسجل منفصل."),
    ("erd_6_leave_lessons_reports", "المجموعة 6: الإجازات وتنفيذ الحصص واعتماد التقارير", [
        ("employee_leaves", "إجازة مرضية أو تكليف رسمي: تعطي حالة «إجازة» ولا تُحسب غياباً."),
        ("lesson_executions", "تصحيح يدوي من المدير لحالة حصة (منفّذة، معوّضة...)."),
        ("report_approvals", "اعتماد التقرير الشهري <b>كلقطة ثابتة</b> للأرقام (JSON)."),
    ], "اعتماد التقرير لا يُعدَّل أبداً (trigger)."),
    ("erd_7_requests", "المجموعة 7: الطلبات", [
        ("school_requests", "الطلب: النوع، الخطورة 1–5، عدد المتأثرين، الصفوف المتأثرة، الدائرة المحوّل لها، الحالة."),
        ("request_status_history", "كل تغيير حالة: من، متى، السبب."),
        ("request_attachments / request_comments", "المرفقات والتعليقات."),
        ("ministry_requests (+ history, comments)", "طلبات المديرية للوزارة بنفس البنية."),
    ], "نفس دورة الحالات للمجموعتين. الأولوية لا تُخزَّن بل تُحسب عند العرض."),
    ("erd_8_messages_notifications", "المجموعة 8: الرسائل والإشعارات", [
        ("messages", "رسالة/تعميم/إشعار، مسودة أو مرسلة، وقد تكون محوّلة من تعميم آخر."),
        ("message_recipients", "كل جهة مستلمة: وقت الفتح ومن فتح، وقت التأكيد ومن أكّد."),
        ("message_attachments", "حتى 3 ملفات بحجم 3MB."),
        ("notifications / notification_reads", "الإشعارات، وقراءتها لكل مستخدم على حدة."),
    ], "بعد الإرسال لا يمكن تعديل الرسالة ولا مستلميها ولا مرفقاتها إلا أعمدة الفتح والتأكيد (triggers)."),
    ("erd_9_results_audit", "المجموعة 9: المحصّلات ونماذج الأسئلة والتدقيق", [
        ("result_sheets", "كشف لكل تكليف وفصل: مسودة أو مرفوع."),
        ("term_results", "علامة كل طالب (0–100)."),
        ("result_corrections", "تصحيح الموجّه: قيمة قديمة وجديدة وسبب ومن صحّح."),
        ("exam_papers", "نماذج المذاكرات والفحوص، الملف مشفّر على القرص."),
        ("audit_logs", "سجل التدقيق: من فعل ماذا ومتى ومن أي عنوان."),
    ], "الكشف المرفوع لا يعود مسودة، والتصحيحات وسجل التدقيق لا تُعدَّل ولا تُحذف."),
]
parts.append('<h2 class="pb">5) المجموعات بالتفصيل مع المخططات</h2><p>كل مخطط يُولَّد آلياً من القاعدة الحقيقية، فيطابقها دائماً. المستطيل جدول، والخط علاقة «واحد إلى متعدد».</p>')
for i, (f, title, items, key) in enumerate(erds):
    li = "".join(f"<li><b class='en'>{n}</b>: {d}</li>" for n, d in items)
    parts.append(f'<div class="sec {"pb" if i else ""}"><h3>{e(title)}</h3>{img(f)}<ul>{li}</ul><div class="box"><b>ملاحظة تصميمية:</b> {e(key)}</div></div>')

# triggers
trig = [
    ("attendance_events", "trg_attendance_events_immutable", "يمنع تعديل أو حذف أي حدث حضور خام", "الأحداث هي الدليل، والتصحيح يتم بسجل منفصل"),
    ("attendance_events", "trg_validate_attendance_sequence", "يتجاهل التكرار خلال دقيقتين ويقبل غيره", "منع الضغط المزدوج على الجهاز مع قبول نسيان الخروج"),
    ("audit_logs", "trg_audit_logs_immutable", "يمنع تعديل أو حذف سجل التدقيق", "سجل لا يمكن تزويره"),
    ("report_approvals", "trg_report_approvals_immutable", "يمنع تعديل التقرير المعتمد", "لقطة ثابتة للأرقام"),
    ("result_corrections", "trg_result_corrections_immutable", "يمنع تعديل سجل التصحيحات", "تتبّع كامل لتغيير العلامات"),
    ("result_sheets", "trg_sheet_no_unsubmit", "يمنع إرجاع كشف مرفوع إلى مسودة", "لا رجوع بعد الرفع"),
    ("term_results", "trg_protect_submitted_results", "يمنع تعديل علامة بكشف مرفوع إلا داخل معاملة تصحيح الموجّه", "التصحيح للموجّه حصراً"),
    ("messages", "trg_protect_sent_message", "يمنع تعديل أو حذف رسالة بعد إرسالها", "ثبات التعاميم"),
    ("message_recipients", "trg_protect_recipients", "يسمح فقط بأعمدة الفتح والتأكيد بعد الإرسال", "سجل وصول موثوق"),
    ("message_attachments", "trg_protect_msg_attachments", "يمنع تغيير مرفقات رسالة مرسلة", "ثبات التعاميم"),
    ("exam_papers", "trg_exam_papers_lock_received", "يقفل النموذج بعد الاستلام", "المستلم نهائي"),
    ("timetable_periods", "trg_teacher_slot", "يمنع كون المعلم بحصتين بنفس الوقت عبر كل المدارس", "تعارض الجداول مستحيل مهما كان المصدر"),
    ("timetable_periods", "trg_period_duration", "مدة الحصة من الإعدادات", "تغيير المدة بالإعدادات لا بالكود"),
    ("classes", "trg_class_grade_stage", "الصف لازم يطابق حلقة المدرسة", "حلقة أولى 1–6، ثانية 7–9، ثالثة 10–12"),
    ("schools", "trg_school_stage_change", "يمنع تغيير حلقة مدرسة لها صفوف غير متوافقة", "اتساق الصفوف"),
    ("sections", "trg_section_track", "الفرع إلزامي للحلقة 3 وممنوع لغيرها", "علمي/أدبي/تجاري/صناعي"),
    ("employee_assignments", "trg_contract_hours", "مجموع ساعات الوكيل بكل المدارس ≤ تكليفه", "عدم تجاوز التكليف"),
    ("users", "trg_validate_directorate_title", "المسمّى الوظيفي إلزامي لحسابات المديرية", "الصلاحيات حسب المسمّى"),
]
parts.append('<h2 class="pb">6) القواعد المفروضة داخل القاعدة (18 trigger)</h2><p>هذه القواعد تعمل مهما كان مصدر الأمر (الواجهة، الـ API، أو حتى استعلام يدوي). إن خالفها أحدهم ترجع القاعدة خطأ برسالة عربية تصل للمستخدم كما هي.</p>')
parts.append(tbl(["الجدول", "الـ trigger", "ماذا يمنع أو يفرض", "لماذا"], [[f'<span class="en">{a}</span>', f'<span class="en">{b}</span>', e(c_), e(d)] for a, b, c_, d in trig]))
parts.append("""<p>إضافة لذلك: 77 قيد <code>CHECK</code> (مثل: الدرجة بين 0 و100، الخطورة بين 1 و5، المقترِح لا يعتمد تصحيحه) و25 قيداً فريداً (مثل: <code>client_event_id</code> للحدث، تعيين فعّال واحد لكل موظف بالمدرسة) و110 فهرس لتسريع الاستعلامات.</p>

<h2>7) الـ View والدوال</h2>
""")
parts.append(tbl(["الاسم", "النوع", "وظيفته"], [
    ["<span class='en'>v_teacher_quota</span>", "View", "النصاب المطلوب لكل تكليف: للمثبّت من سنوات الخدمة (22/21/19)، وللوكيل ساعاته بهذه المدرسة. أساس صفحة النصاب والتقارير."],
    ["<span class='en'>years_of_service()</span>", "دالة", "تحسب سنوات خدمة الموظف."],
    ["<span class='en'>permanent_quota()</span>", "دالة", "تقرأ شرائح النصاب من الإعدادات وترجع النصاب حسب سنوات الخدمة."],
    ["<span class='en'>stage_allows_grade()</span>", "دالة", "هل الصف مسموح لحلقة المدرسة؟"],
    ["دوال <span class='en'>prevent_* / protect_* / validate_*</span>", "دوال triggers", "تنفّذ القواعد بقسم 6."],
]))
settings = [
    ("permanent_quota_rules", "شرائح النصاب للمثبّت (أقل من 10 سنوات = 22، من 10 إلى 19 = 21، 20 فأكثر = 19)"),
    ("contract_lesson_rate", "أجر الحصة للوكيل (للعرض كمؤشر فقط)"),
    ("lesson_duration_minutes / period_times / work_days", "مدة الحصة وأوقات الحصص وأيام الدوام"),
    ("staff_work_hours", "دوام الإداريين (08:00–13:30)"),
    ("late_tolerance_minutes", "سماحية التأخر"),
    ("duplicate_event_window_minutes", "نافذة تجاهل تكرار الحدث (دقيقتان)"),
    ("face_match_threshold", "عتبة تطابق الوجه (0.42)"),
    ("request_priority_weights / request_overdue_days / grade_importance", "أوزان أولوية الطلب، وحد التأخر (7 أيام)، وأهمية الصفوف"),
    ("school_performance_weights / school_need_weights", "أوزان مؤشري الأداء والاحتياج"),
    ("scholarship_top_count", "عدد الأوائل بكل مدرسة"),
]
parts.append('<h2>8) جدول الإعدادات <span class="en">settings</span></h2><p>بدل كتابة القيم بالكود، 15 مفتاحاً بجدول <code>settings</code> (مفتاح وقيمة JSON). تعديلها من صفحة الإعدادات (المديرية والوزارة) يسري فوراً.</p>')
parts.append(tbl(["المفتاح", "ماذا يضبط"], [[f"<span class='en'>{e(k)}</span>", e(v)] for k, v in settings]))

parts.append("""
<h2 class="pb">9) الأمان وحماية البيانات الحساسة</h2>
<ul>
<li><b>كلمات المرور:</b> تُخزَّن <code>password_hash</code> بخوارزمية bcrypt، لا نصاً.</li>
<li><b>متجهات الوجه:</b> مشفّرة <b>AES-256-GCM</b> (<code>ciphertext, iv, auth_tag</code>) بمفتاح <code>FACE_KEY</code> الموجود بملف البيئة وليس بالقاعدة. من يسرق القاعدة وحدها لا يقرأ المتجهات. ولا تُخزَّن صور الوجوه أبداً.</li>
<li><b>نماذج الأسئلة واللقطات المعلّقة:</b> مشفّرة بنفس المفتاح، ولا يقرأ النموذج إلا صاحبه ومدير مدرسته، وكل تنزيل يُسجَّل.</li>
<li><b>سجل التدقيق:</b> يسجّل الدخول والفشل ورفض الصلاحية واطلاع التقارير وتغيير الحالات، ولا يعدَّل ولا يحذف (trigger). وهو لا يكتب أبداً قيم المتجهات.</li>
<li><b>العزل بين المدارس:</b> كل استعلام يمر بنطاق المستخدم، ومقارنة الوجه تتم مع موظفي <b>نفس المدرسة فقط</b>.</li>
<li><b>استعلامات مُعلَّمة:</b> كل القيم تُمرَّر كمعاملات، فلا حقن SQL.</li>
</ul>

<h2>10) كيف تُبنى القاعدة وكيف تتغيّر</h2>
""")
parts.append(tbl(["الملف", "وظيفته"], [
    ["<span class='en'>database/schema.sql</span>", "البنية الكاملة (جداول، قيود، triggers، view)، مُصدَّرة بـ <code>pg_dump</code> من القاعدة الحقيقية. لا تحوي بيانات."],
    ["<span class='en'>database/defaults.sql</span>", "البيانات المرجعية الضرورية: الأدوار، الإعدادات، المواد."],
    ["<span class='en'>database/seed.sql</span>", "بيانات العرض (8 مدارس، 142 موظفاً، 1200 طالب، حضور من أول أيلول...). <b>يُولَّد ولا يُعدَّل يدوياً</b>."],
    ["<span class='en'>database/generate_seed.py</span>", "يولّد seed.sql بتاريخ اليوم، مع حالات شذوذ مزروعة للعرض."],
    ["<span class='en'>database/migrations/001…019</span>", "ملفات التغيير بالترتيب (حساب المعلم، سجل التدقيق، الحضور، الوجه، الطلبات، الرسائل، المحصّلات، التقارير، دون اتصال، المنح، نماذج الأسئلة، المسمّيات، أيام عدم التوفر)."],
    ["<span class='en'>database/rebuild.ps1</span>", "يعيد بناء القاعدة بنقرة: إنشاء ← schema ← defaults ← seed."],
]))
parts.append("""
<div class="box warn"><b>قاعدة عمل:</b> أي تغيير ببنية القاعدة يكون بملف migration جديد، ثم يُعاد تصدير <code>schema.sql</code>، وإذا أضاف بيانات مرجعية تُنسخ إلى <code>defaults.sql</code>. على Cloudflare تُطبَّق الـ migration على قاعدة Neon بـ <code>psql</code>، ولا نشغّل <code>db:init-cloud</code> على قاعدة موجودة لأنه يعيد بناءها.</div>

<h2>11) النشر: نفس القاعدة محلياً وعلى السحابة</h2>
<p>محلياً PostgreSQL على الجهاز (القاعدة <code>school_pilot</code>)، وعلى Cloudflare نستخدم <b>Neon</b> (PostgreSQL سحابي) بنفس المخطط ونفس الكود، والاتصال بـ <code>DATABASE_URL</code> مع SSL. لا يوجد كود خاص بكل بيئة غير سطر الاتصال.</p>

<h2>12) أسئلة متوقعة من اللجنة</h2>
""")
qa = [
    ("لماذا PostgreSQL وليس MongoDB أو غيرها؟", "بياناتنا علاقية بقوة (مدرسة ← شعبة ← طالب، معلم ← تعيين ← تكليف ← حصة)، ونحتاج قيوداً ومعاملات وtriggers تحمي الأحداث الحساسة، وهذا من أقوى ما يقدمه PostgreSQL."),
    ("لماذا لا تستخدمون ORM؟", "الاستعلامات المهمة معقدة (حالة الحصص، التقارير المجمّعة) ونحتاج التحكم بالأداء. استعلام حالة الحصص نزل من 5 ثوانٍ إلى 0.3 ثانية بإعادة كتابته. والقيم كلها مُعلَّمة فلا حقن."),
    ("كيف تمنعون التلاعب بالحضور؟", "الأحداث الخام لا تُعدَّل ولا تُحذف (trigger)، وأي تصحيح بسجل منفصل بمقترِح ومعتمِد مختلفين، وتصحيح المدير تعتمده المديرية، وكل شيء بسجل التدقيق."),
    ("لماذا لا تخزّنون حالة اليوم ونسبة الحضور؟", "لأنها مشتقة من الأحداث الخام. لو خزّناها لتناقضت الأرقام عند أي تصحيح. نحسبها عند الطلب بدالة واحدة تستعملها كل الصفحات، فالأرقام دائماً متطابقة."),
    ("أين تُحفظ صور الوجوه؟", "لا تُحفظ. تُعالَج بالذاكرة أو على الجهاز وتُتلف، ويُخزَّن متجه من 128 رقماً مشفّر بـ AES-256-GCM بمفتاح خارج القاعدة."),
    ("ماذا لو سُرقت القاعدة؟", "كلمات المرور bcrypt، والمتجهات والنماذج مشفّرة بمفتاح غير موجود بالقاعدة، فلا تُقرأ. ويبقى سجل التدقيق شاهداً."),
    ("كيف تتعاملون مع تغيّر بنية القاعدة؟", "ملفات migration مرقّمة، وإعادة تصدير schema.sql، وسكربت rebuild يعيد البناء من الصفر بنقرة. وأي بيانات مرجعية جديدة تُضاف لـ defaults.sql."),
    ("كيف يتوسع النظام لمديريات أكثر؟", "بإضافة صف بجدول directorates وحساب مديرية. كل شيء مقيّد بالنطاق، فلا تغيير بالكود. والفهارس (110) تدعم نمو البيانات."),
]
parts.append(tbl(["السؤال", "الجواب"], [[f"<b>{e(q)}</b>", e(a)] for q, a in qa]))
parts.append("""
<div class="box"><b>ملاحظة عن الأرقام:</b> عدد الجداول 46 بعد إضافة <span class="en">teacher_unavailability</span> (المساعد الآلي). بعض مواضع التقرير والعرض تذكر 45 وتحتاج تحديثاً.</div>
</body></html>""")


def main():
    out_html = HERE / "database_guide_ar.html"
    out_html.write_text("".join(parts), encoding="utf-8")
    pdf = HERE / "Database_Guide_AR.pdf"
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--virtual-time-budget=20000",
                    f"--print-to-pdf={pdf}", out_html.as_uri()], capture_output=True, timeout=240)
    print("wrote", pdf, pdf.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
