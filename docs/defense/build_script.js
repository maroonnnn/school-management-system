const fs = require("fs");
const path = require("path");
const { slides, roles } = require("./content");

const who = { A: "الطالب (أ)", B: "الطالبة (ب)", AB: "الاثنان" };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
let cum = 0;
const timeline = slides.filter((s) => s.min > 0).map((s) => { const from = cum; cum += s.min; return { s, from, to: cum }; });
const fmt = (m) => { const mm = Math.floor(m), ss = Math.round((m - mm) * 60); return `${mm}:${String(ss).padStart(2, "0")}`; };
const total = (k) => slides.filter((s) => s.speaker === k).reduce((a, s) => a + s.min, 0);

const qa = [
  ["A", "لماذا خدمة Python منفصلة للوجه؟", "دقة أعلى من الحساب داخل المتصفح (OpenCV: YuNet للكشف وSFace للتعرّف). الصورة تُعالَج في الذاكرة وتُتلف فوراً، ولا يخزَّن إلا متجه مشفّر. والخادم الرئيسي يتعامل معها كخدمة فقط."],
  ["A", "ماذا لو انقطع الإنترنت أو الكهرباء؟", "عند انقطاع الإنترنت: تطبيق PWA مثبّت مسبقاً يلتقط لقطات مشفّرة على الجهاز مع حزمة تحدّيات موقّعة، وتُزامَن عند عودة الاتصال ويتحقق الخادم ويطابق. المشكوك فيه يراجعه المدير. عند انقطاع الكهرباء: يفتح المدير الجهاز من جواله. ويوجد أيضاً تسجيل الانقطاعات رسمياً حتى لا يُحاسَب المعلم على التأخر فيها."],
  ["A", "ما مدى دقة التعرّف على الوجه؟", "جرّبناه وظيفياً على الجوال ويعمل، لكن لم نُجرِ بعد معايرة كمّية بجدول FAR/FRR على 10–15 متطوعاً، وهي من أعمال التطوير المستقبلي. حدّ التطابق قابل للضبط من الإعدادات."],
  ["A", "كيف تحمون خصوصية الموظفين؟", "لا صور مخزّنة أبداً، والمتجه مشفّر AES-256-GCM بمفتاح خارج قاعدة البيانات، والمطابقة مع موظفي مدرسة الجهاز فقط، والوزارة ترى أرقاماً مجمّعة بلا أسماء، وكل اطلاع على بيانات الأفراد مسجّل في سجل تدقيق غير قابل للتعديل."],
  ["A", "كيف تضمنون عدم تجاوز الصلاحيات؟", "الحماية في الخادم لا في الواجهة: كل مسار يتحقق من الدور ثم النطاق، والتوكن يُعاد التحقق منه بكل طلب (حساب معطّل يُرفض فوراً). وكتبنا 100 فحص صلاحيات آلي لكل الأدوار."],
  ["A", "هل المشروع آمن ضد الهجمات الشائعة؟", "كلمات المرور bcrypt، الاستعلامات مُعلَّمة بالكامل (لا حقن SQL)، قفل الدخول بعد 5 محاولات خاطئة، الجلسة 30 دقيقة منزلقة، وتثبيت خوارزمية التوقيع للتوكن، وفحص قوة سر التوقيع. اختبرناها بتوكن معدَّل وتوكن منتهٍ وحقن SQL."],
  ["B", "ما الذكاء الاصطناعي في المشروع؟", "خوارزميات إحصائية محلية بلا إنترنت ولا نماذج لغوية: مؤشر أداء/احتياج المدارس بأوزان قابلة للضبط وتعليل، وكشف الشذوذ بالحضور (غياب متتابع، Z-score لارتفاع غياب المدرسة، تأخر متكرر بيوم محدد، تسجيل ناقص). وهي لدعم القرار فقط ولا تتخذ إجراءً."],
  ["B", "لماذا لا يوجد «غائب» آلي؟", "لأن الخطأ يمسّ حقاً وظيفياً: قد يكون الجهاز معطّلاً أو الموظف نسي التسجيل. فالنظام يقترح «غياب محتمل» ويراجعه المدير، ولا يُعتمد التقرير الشهري قبل ذلك."],
  ["B", "كيف عرفتم أن أرقام التقارير صحيحة؟", "كل التقارير واللوحات مبنية على دالتين واحدتين للتصنيف والنصاب، فالأرقام متطابقة؛ وتحقّقنا بمقارنة مخرجات اللوحة مع التقرير المركزي لنفس الفترة. وللخوارزميات 55 اختبار وحدة."],
  ["B", "كيف تُحسب أولوية الطلب؟", "ستة عوامل مطبَّعة (الخطورة، نسبة المتأثرين، مدة الانتظار، هشاشة المدرسة، التكرار، أهمية الصف) بأوزان قابلة للضبط، وتُحسب عند العرض ومعها تعليل نصي. عامل «أهمية الصف» أضفناه بملاحظة الدكتور."],
  ["B", "هل يحسب النظام الرواتب؟", "لا، النظام لا يحتسب رواتب رسمية. للمعلم الوكيل نعرض «تقدير أجر» كمؤشر فقط (حصص منفّذة × أجر الحصة من الإعدادات)."],
  ["B", "ما الذي لم يكتمل؟", "قولوه بصراحة: معايرة دقة الوجه بجدول FAR/FRR، واختبار ملفات Docker (غير مثبّت على جهاز التطوير)، وإدارة المواد وتكليف المعلم الوكيل بمدرسة ثانية من الواجهة، واستعادة كلمة المرور الذاتية."],
  ["AB", "ما الذي غيّرتموه عن وثيقة المتطلبات (SRS)؟", "راجعوا ملف docs/SRS-changes.md. أهمها: إنشاء حساب المعلم بطلب للمديرية، والمسمّيات الوظيفية داخل المديرية، ومعالجة الوجه على الخادم، والحضور دون اتصال."],
  ["AB", "كيف قسمتم العمل بينكما؟", "الأول: الأساس التقني والحضور بالوجه ودون اتصال. الثانية: النصاب والطلبات والمراسلات والتقارير والخوارزميات والاختبارات. والتصميم والتوثيق والاختبار مشترك. (عدّلوا هذه الجملة بما يطابق الواقع.)"],
];

const css = `
@page { size: A4; margin: 16mm 14mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Tahoma, Arial, sans-serif; direction: rtl; color: #1b2b26; font-size: 13.5px; line-height: 1.85; margin: 0; }
h1 { font-size: 28px; color: #0b3b2e; margin: 0 0 4px; }
h2 { font-size: 20px; color: #0b3b2e; border-bottom: 2px solid #b9a26a; padding-bottom: 4px; margin: 26px 0 12px; page-break-after: avoid; }
h3 { font-size: 15.5px; margin: 0 0 6px; color: #145a45; }
.cover { text-align: center; padding: 70px 0 30px; page-break-after: always; }
.cover .sub { color: #5b6b65; font-size: 16px; }
.cover .box { margin: 36px auto 0; max-width: 520px; text-align: right; border: 1px solid #d5dfda; background: #eef3f0; border-radius: 10px; padding: 14px 20px; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; page-break-inside: auto; }
th, td { border: 1px solid #d5dfda; padding: 6px 9px; vertical-align: top; text-align: right; }
th { background: #0b3b2e; color: #fff; font-weight: 600; }
tr { page-break-inside: avoid; }
.pill { display: inline-block; border-radius: 999px; padding: 0 10px; font-size: 12px; color: #fff; font-weight: 600; }
.A { background: #0b3b2e; } .B { background: #8a6d1f; } .AB { background: #4a5b55; }
.slide { border: 1px solid #d5dfda; border-radius: 10px; padding: 10px 16px 6px; margin: 0 0 12px; page-break-inside: avoid; }
.slide .meta { color: #5b6b65; font-size: 12px; margin-bottom: 4px; }
.slide p { margin: 4px 0 8px; }
.slide p.b { border-right: 4px solid #b9a26a; padding-right: 10px; }
.slide p.a { border-right: 4px solid #0b3b2e; padding-right: 10px; }
.note { background: #fff8e1; border: 1px solid #e6d9a8; border-radius: 8px; padding: 8px 12px; margin: 8px 0; }
.q { border: 1px solid #d5dfda; border-radius: 10px; padding: 8px 14px; margin-bottom: 9px; page-break-inside: avoid; }
.q b { color: #0b3b2e; }
ul { margin: 4px 0 8px; padding-right: 22px; }
.chk li { list-style: "☐  "; }
code { direction: ltr; unicode-bidi: embed; background: #eef3f0; padding: 0 5px; border-radius: 4px; font-size: 12.5px; }
`;

const speakerCell = (k) => `<span class="pill ${k}">${who[k]}</span>`;

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملف الحكي — مناقشة مشروع التخرج</title><style>${css}</style></head><body>
<div class="cover">
  <h1>ملف الحكي لمناقشة مشروع التخرج</h1>
  <div class="sub">النظام المركزي لإدارة ومتابعة المدارس</div>
  <div class="box">
    <b>كيف تستعملون هذا الملف</b>
    <ul>
      <li>مدة العرض المقدَّرة <b>${cum} دقيقة</b> بدون أسئلة اللجنة، لـ ${slides.length} شريحة.</li>
      <li>النص مكتوب لتقرؤوه بصوتكم، فبدّلوا الكلمات بما يناسبكم، لكن احفظوا <b>التسلسل والأرقام</b>.</li>
      <li>الشريحة نفسها مليئة بالنقاط، فلا تقرؤوها حرفياً، بل اشرحوا ما وراءها.</li>
      <li>الملاحظات نفسها موجودة داخل ملف PowerPoint في «Notes» لكل شريحة.</li>
    </ul>
  </div>
</div>

<h2>1) تقسيم الأدوار</h2>
<table>
  <tr><th>المتحدث</th><th>المحور</th><th>الشرائح</th><th>الزمن</th><th>العرض الحي</th><th>يجيب عن أسئلة</th></tr>
  <tr><td>${speakerCell("A")}</td><td>${roles.A.focus}</td><td>١–٨</td><td>${total("A") + 1.5} د تقريباً</td><td>${roles.A.demo}</td><td>البنية، الأمان، الصلاحيات، الوجه، العمل دون اتصال، قاعدة البيانات</td></tr>
  <tr><td>${speakerCell("B")}</td><td>${roles.B.focus}</td><td>٩–١٥</td><td>${total("B") + 1.5} د تقريباً</td><td>${roles.B.demo}</td><td>الطلبات، الأولوية، التقارير، الخوارزميات، الاختبارات، حدود المشروع</td></tr>
  <tr><td>${speakerCell("AB")}</td><td>الافتتاح، العرض الحي، الخلاصة</td><td>١، ١٦، ١٧، ١٨</td><td>الباقي</td><td>—</td><td>أسئلة التصميم العامة وتقسيم العمل</td></tr>
</table>
<div class="note"><b>قاعدة للأسئلة:</b> يجيب من تتبع له المسألة، وإذا سُئل الآخر يقول: «زميلتي/زميلي هو الأدق بهذه النقطة»، ثم يكمل الآخر. من يجد نفسه خارج اختصاصه لا يخمّن.</div>

<h2>2) الجدول الزمني</h2>
<table>
  <tr><th>#</th><th>الشريحة</th><th>المتحدث</th><th>المدة</th><th>من – إلى</th></tr>
  ${timeline.map(({ s, from, to }) => `<tr><td>${s.id}</td><td>${esc(s.title)}</td><td>${speakerCell(s.speaker)}</td><td>${s.min} د</td><td><span dir="ltr">${fmt(from)} – ${fmt(to)}</span></td></tr>`).join("")}
  <tr><td colspan="3"><b>المجموع</b></td><td colspan="2"><b>${cum} دقيقة</b></td></tr>
</table>
<div class="note">إذا ضاق الوقت: اختصروا الشريحتين ٥ و٩ (دقيقة واحدة تُوفَّر) ولا تتخطّوا العرض الحي. وإذا زاد الوقت: وسّعوا شريحة الوجه والذكاء الاصطناعي.</div>

<h2>3) نص الحكي شريحة بشريحة</h2>
${slides.filter((s) => s.script.length).map((s) => `
<div class="slide">
  <h3>الشريحة ${s.id}: ${esc(s.title)}</h3>
  <div class="meta">${speakerCell(s.speaker)} &nbsp; المدة: ${s.min} دقيقة</div>
  ${s.script.map((t) => `<p class="${t.startsWith("(ب)") ? "b" : t.startsWith("(أ)") ? "a" : ""}">${esc(t)}</p>`).join("")}
</div>`).join("")}

<h2>4) العرض الحي: خطوات وحسابات</h2>
<table>
  <tr><th>الخطوة</th><th>المتحدث</th><th>الحساب</th><th>ماذا تفعلون</th></tr>
  <tr><td>١</td><td>${speakerCell("A")}</td><td><code>principal1</code></td><td>صفحة «الحضور والدوام»: تصنيف اليوم والأسباب، واقتراح تصحيح.</td></tr>
  <tr><td>٢</td><td>${speakerCell("A")}</td><td>جهاز الحضور</td><td>مسح وجه معلم من الجوال. <b>إن لم تعمل الكاميرا:</b> الإدخال اليدوي (سبب إلزامي) وقولوا بصراحة إن التعرّف جُرّب وظيفياً.</td></tr>
  <tr><td>٣</td><td>${speakerCell("B")}</td><td><code>directorate.admin</code></td><td>«طلبات المدارس»: ترتيب بالأولوية، افتحوا طلباً واعرضوا التعليل، ثم حوّلوه لدائرة الأبنية.</td></tr>
  <tr><td>٤</td><td>${speakerCell("B")}</td><td><code>ministry.admin</code></td><td>لوحة المؤشرات بفلتر «الشهر الماضي»، ثم تنبيهات الحضور (أعداد بلا أسماء)، ثم المراسلات.</td></tr>
</table>
<p>كلمة سر كل الحسابات: <code>Test@1234</code>. حسابات أخرى: <code>directorate2.admin</code> (ريف دمشق)، <code>planning1</code>، <code>buildings1</code>، <code>supervisor1</code>، <code>t1006</code> (معلم).</p>

<h2>5) أسئلة اللجنة المتوقعة</h2>
${qa.map(([k, q, a]) => `<div class="q"><b>${esc(q)}</b> &nbsp; ${speakerCell(k)}<br>${esc(a)}</div>`).join("")}

<h2>6) قائمة التحقق قبل المناقشة</h2>
<ul class="chk">
  <li>قبل المناقشة بيوم: شغّلوا <code>database\\rebuild.ps1</code> ثم أعيدوا تشغيل الـ backend، لتكون بيانات الحضور محدّثة حتى اليوم.</li>
  <li>لا تختبروا على القاعدة بعد إعادة البناء (كل حركة حضور تبقى أثرها).</li>
  <li>جرّبوا كل الحسابات الأربعة والصفحات التي ستعرضونها مرة كاملة.</li>
  <li>جهّزوا كاميرا تعمل (جوال على رابط HTTPS) وجرّبوها في القاعة إن أمكن.</li>
  <li>نسخة من العرض والفيديو التجريبي <code>demo.mp4</code> على فلاشة، احتياطاً إن تعطّل الإنترنت.</li>
  <li>املؤوا أسماءكم واسم المشرف في الشريحة الأولى، وعدّلوا جملة الافتتاح في هذا الملف.</li>
  <li>تدرّبوا مرة بالمؤقّت: الهدف ${cum} دقيقة أو أقل.</li>
</ul>
</body></html>`;

fs.writeFileSync(path.join(__dirname, "speaking_script.html"), html, "utf-8");
console.log("html written; total minutes", cum);
