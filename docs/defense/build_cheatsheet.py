"""Builds Cheat_Sheet_AR.pdf: ONE A4 page of the facts to review right before the defense. Keep every claim true to CLAUDE.md."""
import subprocess
from pathlib import Path
HERE = Path(__file__).resolve().parent
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
html = """<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@page{size:A4;margin:9mm 10mm}*{box-sizing:border-box}
body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;direction:rtl;color:#1b2b26;font-size:11.4px;line-height:1.55;margin:0}
h1{font-size:21px;color:#0b3b2e;margin:0 0 1px}.sub{color:#5b6b65;font-size:12px;margin-bottom:5px}
.g{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.b{border:1px solid #cfdad5;border-radius:8px;padding:5px 10px 4px;break-inside:avoid}
.b h2{font-size:13px;margin:0 0 2px;color:#fff;background:#0b3b2e;border-radius:5px;padding:1px 8px}
.b.w h2{background:#8a6d1f}.b.r h2{background:#7a1f3d}
ul{margin:1px 0 2px;padding-right:15px}li{margin:0}
table{width:100%;border-collapse:collapse}td{border:1px solid #dbe4e0;padding:1px 5px}td:first-child{font-weight:700;color:#0b3b2e;white-space:nowrap}
code{direction:ltr;unicode-bidi:embed;background:#eef3f0;padding:0 3px;border-radius:3px}
.full{grid-column:1/3}
</style></head><body>
<h1>ورقة المراجعة السريعة — مناقشة مشروع التخرج</h1>
<div class="sub">النظام المركزي لإدارة ومتابعة المدارس — عبد الرحمن بوبس وليلاس دسوقي — بإشراف د. مصطفى دقاق وم. فارس دادوش</div>
<div class="g">
<div class="b full"><h2>ما هو المشروع بجملة واحدة</h2>نظام ويب يربط الوزارة والمديريات والمدارس: يسجّل حضور الكادر بالوجه (حتى دون إنترنت)، ويحسب النصاب ويدير الجداول والطلبات والمراسلات والترفيع، ويحوّل ذلك لتقارير ومؤشرات <b>تدعم القرار ولا تقرّر</b> (كل نتيجة معها سبب مكتوب).</div>

<div class="b"><h2>أرقام تُحفظ</h2><table>
<tr><td>49</td><td>جدول بالقاعدة (PostgreSQL)</td></tr>
<tr><td>82</td><td>اختبار وحدة (72 + 10 حيوية وجه)</td></tr>
<tr><td>110</td><td>فحص صلاحيات عبر الـ API</td></tr>
<tr><td>38</td><td>اختبار تكامل للحضور دون اتصال</td></tr>
<tr><td>6</td><td>أدوار</td></tr>
<tr><td>8</td><td>مدارس بمديريتين (دمشق وريف دمشق)</td></tr>
<tr><td>1200</td><td>طالب (بيانات مولَّدة)</td></tr>
<tr><td>0.3 ث</td><td>أثقل استعلام (كان 5 ثوانٍ)</td></tr>
<tr><td>30</td><td>شريحة، والعرض حوالي 22 دقيقة</td></tr></table></div>

<div class="b"><h2>الأدوار الستة</h2><ul>
<li><b>الوزارة:</b> مؤشرات المديريات المجمّعة فقط (لا أسماء)، وتنشئ حسابات المديريات</li>
<li><b>المديرية:</b> مدير/معاون (كامل) + رؤساء دوائر (يعالجون ما يحوّله المدير)؛ تنشئ كل حسابات المدارس</li>
<li><b>مدير المدرسة:</b> الكادر، الجداول، الحضور، الترفيع، الطلبات</li>
<li><b>النائب:</b> مساعد، وبالتفويض يسجّل حضوراً يدوياً</li>
<li><b>الموجّه:</b> يرفع/يصحّح المحصّلات · <b>المعلم:</b> يرى نفسه فقط</li></ul></div>

<div class="b"><h2>الخوارزميات (كلها دوال نقية مختبرة)</h2><ul>
<li><b>تصنيف الحضور:</b> حاضر/متأخر/ناقص/إجازة… ولا «غائب» آلي بل «غياب محتمل»</li>
<li><b>كشف الشذوذ:</b> غياب 3 أيام، Z-score للمدرسة، تأخر بيوم معيّن</li>
<li><b>أولوية الطلب:</b> 6 عوامل مطبّعة (الخطورة، المتأثرون، الانتظار…) وتُحسب عند العرض</li>
<li><b>مؤشر الأداء والاحتياج:</b> للمديرية والوزارة فقط</li>
<li><b>مساعد الجدول:</b> مسودة بقيود صلبة وناعمة، ولا تُعتمد قبل المدير</li>
<li><b>الترفيع:</b> يقترح، والمدير يستثني بسبب، والمديرية تعتمد</li></ul></div>

<div class="b"><h2>الأمان والخصوصية</h2><ul>
<li>لا صور وجوه: متجه مشفّر <b>AES-256-GCM</b> فقط</li>
<li>حيوية: لفّ الرأس يميناً ثم يساراً بتحدٍّ موقّع من الخادم</li>
<li>الحماية بالخادم لا بالواجهة؛ JWT 30 دقيقة منزلق، وفحص الحساب بكل طلب</li>
<li>bcrypt، استعلامات مُعلَّمة، قفل بعد 5 محاولات</li>
<li>الأحداث الخام لا تُعدَّل (trigger)، وسجل تدقيق ثابت، والمقترِح ≠ المعتمِد</li></ul></div>

<div class="b"><h2>التقنيات</h2><ul>
<li>React 19 + TypeScript + Vite + Bootstrap RTL</li>
<li>الخادم: Node.js + Express 5</li>
<li>القاعدة: PostgreSQL بـ SQL مباشر</li>
<li>الوجه: Python + OpenCV (YuNet+SFace) أو face-api بالمتصفح</li>
<li>النشر: Cloudflare Workers + Neon (Docker جاهز لكن غير مجرَّب)</li></ul></div>

<div class="b r full"><h2>الحدود: قولوها بصراحة قبل أن يسأل أحد</h2><ul>
<li>الوجه جُرّب وظيفياً بكاميرا الجوال، لكن <b>العتبة (0.42) لم تُعايَر</b> بجدول FAR/FRR على متطوعين</li>
<li><b>لا سياسة نسخ احتياطي</b> خاصة (نعتمد مزوّد القاعدة + إعادة بناء بسكربت) · Docker غير مجرَّب · لا اختبارات وحدة للواجهة</li>
<li>البيانات <b>مولَّدة</b> (لم يجرّب النظام مستخدمون حقيقيون) · لا اختبار حمل · لا استعادة كلمة مرور ذاتية</li></ul></div>

<div class="b w"><h2>إجابات سريعة</h2><ul>
<li><b>ليش خدمة وجه منفصلة؟</b> دقة أعلى وعزل، والخادم يعاملها كخدمة</li>
<li><b>ليش لا «غائب» آلي؟</b> قد يكون عطل جهاز أو نسيان، فالمدير يراجع</li>
<li><b>انقطاع النت؟</b> التقاط مشفّر على الجهاز ثم مزامنة ومطابقة بالخادم</li>
<li><b>ليش PostgreSQL؟</b> بيانات علائقية + قيود وtriggers + تقارير SQL</li>
<li><b>ليش SQL مباشر؟</b> استعلامات تقارير معقّدة (CTE ودوال نافذة)</li></ul></div>

<div class="b w"><h2>قبل الدخول</h2><ul>
<li><code>database\\rebuild.ps1</code> ثم إعادة تشغيل الـ backend (لا تختبروا بعدها)</li>
<li>حسابات: <code>principal1</code> · <code>directorate.admin</code> · <code>ministry.admin</code> · <code>t1006</code> · <code>supervisor1</code> — كلمة السر <code>Test@1234</code></li>
<li>الفيديو والعرض على فلاشة وعلى الجوال، والديمو من الفيديو الصامت مع شرح شفهي</li>
<li>سؤال لا تعرفه: «لم نختبر هذه النقطة، لكن الفكرة أنّ…»</li></ul></div>
</div></body></html>"""
(HERE / "cheat_sheet_ar.html").write_text(html, encoding="utf-8")
out = HERE / "Cheat_Sheet_AR.pdf"
subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={out}", (HERE / "cheat_sheet_ar.html").as_uri()], check=True, capture_output=True)
n = out.read_bytes().count(b"/Type /Page\n") + out.read_bytes().count(b"/Type /Page ") 
print("wrote", out, out.stat().st_size // 1024, "KB; /Type /Page count ~", n)
