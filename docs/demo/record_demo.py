"""
Records the demo as a video with NO captions: drives the real running system (headless Chrome via Playwright) and
performs the actions each role can do, then speeds the recording up.

Needs: backend (5000) + frontend (5173) running on a freshly rebuilt demo database (database/rebuild.ps1),
`pip install playwright imageio-ffmpeg`. Uses the installed Google Chrome.
Run:   python docs/demo/record_demo.py            (records docs/demo/demo.mp4)
       python docs/demo/record_demo.py --dry      (no video, prints which steps failed)
The demo CHANGES data (creates records, sends messages...). Rebuild the database afterwards.
"""
import subprocess
import sys
import time
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
EXAM_PDF = RAW / "exam.pdf"
PASSWORD = "Test@1234"
SPEED = 1.0          # final video is this many times faster than the recording
DRY = "--dry" in sys.argv
FAILED: list[str] = []


def pause(s=0.9):
    time.sleep(0.2 if DRY else s)


def step(name, fn):
    try:
        fn()
    except Exception as e:  # keep going: one broken step must not stop the whole tour
        FAILED.append(f"{name}: {str(e).splitlines()[0][:140]}")
        print("  FAILED", FAILED[-1])
    pause()


def smooth_scroll(page, y):
    """Scrolls gradually (like a person) instead of jumping."""
    if DRY:
        page.mouse.wheel(0, y)
        return
    n = max(1, abs(int(y)) // 40)
    for _ in range(n):
        page.mouse.wheel(0, y / n)
        time.sleep(0.04)


def tour_page(page):
    """After a page loads: read down it slowly, then back to the top, if it is longer than the window."""
    try:
        extra = page.evaluate("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - window.innerHeight")
    except Exception:
        return
    if extra < 150:
        return
    down = min(int(extra), 900)
    pause(0.8)
    smooth_scroll(page, down)
    pause(1.6)
    smooth_scroll(page, -down)
    pause(0.8)


def goto(page, path, wait=1.6, tour=True):
    page.goto(BASE + path)
    page.wait_for_load_state("networkidle")
    pause(wait)
    if tour and path not in ("/login", "/welcome", "/"):
        tour_page(page)


def login(page, user):
    page.evaluate("sessionStorage.clear()")
    goto(page, "/login", 0.8)
    # typed letter by letter so the viewer sees the sign-in (the password shows as dots)
    page.locator("input").nth(0).click()
    page.keyboard.type(user, delay=0 if DRY else 90)
    pause(0.4)
    page.locator("input").nth(1).click()
    page.keyboard.type(PASSWORD, delay=0 if DRY else 70)
    pause(0.6)
    page.keyboard.press("Enter")
    page.wait_for_url(lambda u: not u.endswith("/login"), timeout=15000)
    page.wait_for_load_state("networkidle")
    pause(2.5)


def home_tour(page):
    """Dwell on the role's home page: dashboard, then the sidebar, so each role's basics are visible."""
    pause(2.0)
    page.mouse.wheel(0, 500); pause(2.0)
    page.mouse.wheel(0, -500); pause(1.5)


def field(page, label):
    """The input/select/textarea that follows a <label> whose text contains `label`."""
    return page.locator(f"xpath=//label[contains(normalize-space(.), '{label}')]/following-sibling::*[self::input or self::select or self::textarea][1]").first


def fill(page, label, value):
    f = field(page, label)
    f.scroll_into_view_if_needed()
    f.fill(str(value))
    pause(0.3)


def pick(page, label, text):
    f = field(page, label)
    f.scroll_into_view_if_needed()
    opts = f.locator("option").all_inner_texts()
    match = next((o for o in opts if text in o), None)
    f.select_option(label=match) if match else f.select_option(index=1)
    pause(0.3)


def click(page, text, exact=False, nth=0):
    loc = page.get_by_role("button", name=text, exact=exact)
    if loc.count() == 0:
        loc = page.get_by_text(text, exact=exact)
    loc.nth(nth).scroll_into_view_if_needed()
    loc.nth(nth).click()
    pause(1.0)


def link(page, text, nth=0):
    page.get_by_role("link", name=text).nth(nth).click()
    page.wait_for_load_state("networkidle")
    pause(1.4)


def open_request(page, *statuses):
    """Open the first request row whose status badge is one of `statuses` (Arabic labels)."""
    for st in statuses:
        rows = page.locator("tbody tr", has_text=st)
        if rows.count():
            rows.first.click()
            pause(1.8)
            return
    raise RuntimeError(f"no request with status {statuses}")


def scroll(page, y):
    smooth_scroll(page, y)
    pause(1.0)


def select_by_index(page, locator, idx):
    locator.select_option(index=idx)
    pause(0.4)


# ----------------------------------------------------------------------------------------------- roles
def ministry(page):
    login(page, "ministry.admin")
    step("home tour", lambda: home_tour(page))
    step("ministry dashboard filters", lambda: (click(page, "آخر 7 أيام"), click(page, "الشهر الماضي"), click(page, "هذا الشهر"), scroll(page, 600)))
    goto(page, "/directorates", 6)
    step("ministry open directorate", lambda: (page.get_by_role("heading", name="مديرية تربية ريف دمشق").click(), pause(2), scroll(page, 500)))
    goto(page, "/reports")
    step("ministry central report", lambda: (pause(2.5), scroll(page, 500)))
    step("ministry report filters", lambda: (scroll(page, -900), click(page, "الشهر الماضي"), click(page, "مديرية تربية ريف دمشق"), click(page, "حلقة ثالثة"), pause(2), scroll(page, 500)))
    goto(page, "/users")
    step("ministry creates a directorate account", lambda: (
        click(page, "حساب جديد"), pause(0.8), pick(page, "الدور", "مسؤول"), pick(page, "المديرية", "ريف دمشق"), pick(page, "المسمّى الوظيفي", "الأبنية"),
        fill(page, "الاسم الكامل", "رئيس دائرة الأبنية - الريف (تجريبي)"), fill(page, "اسم المستخدم", "buildings.demo"), fill(page, "كلمة المرور الأولية", "Demo@12345"),
        click(page, "إنشاء الحساب"), pause(1.8)))
    goto(page, "/ministry-requests")
    step("ministry reviews a directorate request", lambda: (
        page.locator("tbody tr", has_text="تم التقديم").first.click(), pause(1.5), click(page, "بدء المراجعة"), pause(1.2), click(page, "قبول", exact=True), pause(1.5)))
    goto(page, "/messages")
    step("ministry new circular", lambda: (
        click(page, "تعميم جديد"), pause(0.8), fill(page, "الموضوع", "تعميم بشأن تقديم طلبات المنح"),
        fill(page, "النص", "يرجى من المدارس تزويد المديرية بقوائم طلاب الشهادة الثانوية."),
        click(page, "إرسال", exact=True), pause(1.5)))
    step("ministry outbox", lambda: (click(page, "الصادر"), pause(1.2), page.locator("button.list-group-item, .list-group-item").first.click(), pause(1.8)))
    goto(page, "/settings")
    step("ministry settings view", lambda: scroll(page, 700))


def directorate(page):
    login(page, "directorate.admin")
    step("home tour", lambda: home_tour(page))
    step("dir dashboard", lambda: (click(page, "آخر 7 أيام"), click(page, "هذا الشهر"), scroll(page, 600), scroll(page, 600)))
    goto(page, "/schools")
    step("open school", lambda: link(page, "فتح المدرسة", nth=0))
    for tab in ("الصفوف والطلاب", "الحضور والدوام", "جدول الحصص", "النصاب والحصص", "المحصّلات", "الكادر"):
        step(f"school tab {tab}", lambda t=tab: (link(page, t), scroll(page, 300)))
    goto(page, "/requests/review")
    step("filter requests", lambda: (click(page, "المتأخرة فقط") if False else None, page.locator("select").first.select_option(index=2), pause(1), page.locator("select").first.select_option(index=0), pause(1)))
    page.on("dialog", lambda d: d.accept("تم التواصل وسيتم المتابعة") if d.type == "prompt" else d.accept())
    step("open request 1", lambda: open_request(page, "قيد المراجعة", "تم التقديم"))
    step("request comment", lambda: (page.get_by_placeholder("أضف تعليقاً...").fill("نعمل على تأمين البديل هذا الأسبوع"), click(page, "إرسال", exact=True), pause(1.2)))
    step("request return", lambda: (click(page, "إعادة للتوضيح"), pause(1.5)))
    step("open submitted request", lambda: open_request(page, "تم التقديم", "قيد المراجعة"))
    step("request review", lambda: (click(page, "بدء المراجعة"), pause(1.3)) if page.get_by_role("button", name="بدء المراجعة").count() else None)
    step("request approve", lambda: (click(page, "قبول", exact=True), pause(1.3)))
    step("request referral to a department", lambda: (pick(page, "تحويل إلى قسم", "الأبنية"), click(page, "تحويل", exact=True), pause(1.5)))
    step("request start", lambda: (click(page, "بدء التنفيذ"), pause(1.3)))
    step("request complete", lambda: (click(page, "تم التنفيذ"), pause(1.3)))
    step("open request to reject", lambda: open_request(page, "قيد المراجعة", "تم التقديم"))
    step("request reject", lambda: (click(page, "رفض", exact=True), pause(1.5)))
    goto(page, "/insights")
    step("insights alerts", lambda: (scroll(page, 500), click(page, "مؤشر أداء المدارس"), pause(6), page.locator("tbody tr").nth(2).click(), pause(1.6)))
    goto(page, "/scholarships")
    step("scholarship: record the first student", lambda: (
        page.get_by_role("button", name="تغيير").first.click(), pause(1.0), page.locator("select[aria-label='الطالب']").select_option(index=2), pause(0.6),
        page.get_by_label("المجموع").fill("2388"), click(page, "حفظ", exact=True), pause(1.5)))
    goto(page, "/ministry-requests")
    step("directorate sends a request to the ministry", lambda: (
        click(page, "طلب جديد"), fill(page, "العنوان", "اعتماد مالي لتجهيز المخابر"), fill(page, "الوصف", "المخابر قديمة وتحتاج تجهيزاً قبل الفصل الثاني."),
        click(page, "حفظ كمسودة"), pause(1.5), click(page, "تقديم للوزارة"), pause(1.5)))
    goto(page, "/reports")
    step("dir reports", lambda: (click(page, "تقرير الطلبات"), pause(2), click(page, "التقرير المركزي"), pause(2), scroll(page, 500)))
    goto(page, "/settings")
    step("dir settings edit", lambda: (
        field(page, "يُعتبر الطلب متأخراً").fill("8") if False else None,
        page.locator("input[type=number]").nth(14).fill("0.3") if False else None, scroll(page, 900)))
    goto(page, "/messages")
    step("dir forwards the ministry circular", lambda: (
        page.locator("button.list-group-item", has_text="تعميم").first.click(), pause(1.5),
        click(page, "إحالة للمدارس"), pause(2), click(page, "إرسال", exact=True), pause(1.8)))
    step("dir notice to schools", lambda: (
        click(page, "رسالة جديدة"), fill(page, "الموضوع", "إشعار بموعد زيارة المدارس"),
        fill(page, "النص", "ستقوم لجنة من المديرية بزيارة المدارس الأسبوع القادم."), click(page, "إرسال", exact=True), pause(1.5)))
    goto(page, "/users")
    step("directorate creates a deputy account", lambda: (
        click(page, "حساب جديد"), pause(0.6), pick(page, "الدور", "نائب"), pick(page, "المدرسة", "الشهيد باسل"), pause(0.8),
        fill(page, "الاسم الكامل", "ليلى حسن الأحمد"), fill(page, "اسم المستخدم", "deputy.layla"), fill(page, "كلمة المرور الأولية", "Demo@12345"),
        click(page, "إنشاء الحساب"), pause(1.8)))


def department_head(page):
    login(page, "buildings1")
    step("home tour", lambda: home_tour(page))
    goto(page, "/requests/review")
    step("head sees only the referred requests", lambda: (pause(1.5), scroll(page, 300)))
    step("head opens a referred request", lambda: (open_request(page, "مقبول", "قيد التنفيذ", "قيد المراجعة"), scroll(page, 500)))
    step("head comments and starts execution", lambda: (
        page.get_by_placeholder("أضف تعليقاً...").fill("تم الكشف على الموقع وبدأ التنفيذ"), click(page, "إرسال", exact=True), pause(1.2),
        click(page, "بدء التنفيذ") if page.get_by_role("button", name="بدء التنفيذ").count() else None, pause(1.2)))
    goto(page, "/faq")
    step("head help page", lambda: (click(page, "لماذا لا أرى كل طلبات المدارس"), pause(1.5)))


def principal(page):
    login(page, "principal1")
    step("home tour", lambda: home_tour(page))
    page.on("dialog", lambda d: d.accept("سبب تجريبي للعرض") if d.type == "prompt" else d.accept())
    goto(page, "/staff")
    step("add employee", lambda: (
        click(page, "موظف جديد"), fill(page, "الاسم الكامل", "هدى عبد الله العلي"), fill(page, "التخصص", "لغة إنكليزية"),
        pick(page, "نوع الوظيفة", "معلم"), pick(page, "نوع التعيين", "مثبّت"), fill(page, "سنوات الخبرة", "6"),
        click(page, "حفظ", exact=True), pause(1.6)))
    goto(page, "/students")
    step("add student", lambda: (
        page.locator("button.sidebar-link", has_text="شعبة").first.click(), pause(1.5),
        page.locator("button.btn-primary", has_text="طالب").first.click(), pause(0.8),
        fill(page, "اسم الطالب", "نور خالد الشامي"), fill(page, "ولي الأمر", "خالد الشامي"),
        click(page, "إضافة", exact=True), pause(1.6)))
    goto(page, "/attendance")
    step("principal delegates the deputy", lambda: (pause(1.0), click(page, "تفويض النائب"), pause(1.6)))
    step("attendance date", lambda: page.locator("input[type=date]").fill("2026-11-26"))
    pause(1.5)
    step("attendance details", lambda: (page.locator("tbody tr").nth(3).click(), pause(1.6)))
    step("attendance manual entry", lambda: (
        fill(page, "الوقت", "07:50"), fill(page, "السبب", "تعذّر التعرّف على الوجه"), click(page, "تسجيل الحركة"), pause(1.4)))
    step("attendance corrections tab", lambda: (click(page, "التصحيحات"), pause(1.5)))
    step("attendance outages tab", lambda: (click(page, "الانقطاعات"), pause(1.2)))
    step("attendance excel tab", lambda: (click(page, "ملف Excel"), pause(1.2)))
    goto(page, "/timetable")
    step("timetable", lambda: (page.locator("select[aria-label='الشعبة']").select_option(index=1), pause(2.5), scroll(page, 300)))
    step("assistant open", lambda: (scroll(page, -600), click(page, "المساعد الآلي"), pause(3)))
    step("assistant availability", lambda: (click(page, "أيام عدم توفر المعلمين"), pause(3), scroll(page, 300), pause(1.5), click(page, "أيام عدم توفر المعلمين"), pause(1)))
    step("assistant modes", lambda: (page.get_by_text("إكمال الحصص الناقصة فقط").first.click(), pause(2), page.get_by_text("برنامج جديد لكل المدرسة").first.click(), pause(2)))
    step("assistant generate", lambda: (click(page, "توليد برنامج مقترح"), page.get_by_text("حصص موزّعة").first.wait_for(timeout=30000), pause(3.5)))
    step("assistant preview", lambda: (scroll(page, 300), page.locator("select[aria-label='معاينة شعبة']").select_option(index=1), pause(3.5), scroll(page, 400), pause(2)))
    step("assistant apply", lambda: (click(page, "اعتماد البرنامج"), pause(3)))
    goto(page, "/quota")
    step("quota rows", lambda: (page.locator("tbody tr").nth(1).click(), pause(1.8), scroll(page, 500)))
    goto(page, "/face-enroll")
    goto(page, "/grades")
    step("principal grades", lambda: (page.locator(".list-group-item, tbody tr").first.click(), pause(1.8), scroll(page, 400)))
    goto(page, "/promotion")
    step("promotion: repeating students", lambda: (
        page.locator("select[aria-label='النتيجة']").select_option("REPEAT"), pause(2),
        page.locator("tbody button.btn-link").first.click(), pause(3), scroll(page, 400)))
    step("promotion: exception with a reason", lambda: (
        scroll(page, -400), click(page, "استثناء", exact=True), pause(0.8), pick(page, "النتيجة المعتمدة", "معلّق"),
        fill(page, "سبب الاستثناء", "غياب بعذر طبي عن امتحان الفصل الثاني"), click(page, "حفظ", exact=True), pause(2)))
    step("promotion: submit to the directorate", lambda: (
        page.locator("select[aria-label='النتيجة']").select_option(""), pause(1.2),
        click(page, "اعتماد النتائج وإرسالها للمديرية"), pause(2.5), scroll(page, -2000), pause(1.5)))
    goto(page, "/requests")
    step("create request", lambda: (
        click(page, "طلب جديد"), pause(0.6), fill(page, "العنوان", "نقص مدرس رياضيات للبكالوريا"),
        fill(page, "الوصف", "شاغر مدرس رياضيات للصف الثاني عشر منذ بداية الفصل."),
        pick(page, "نوع الطلب", "نقص كادر") if False else None,
        fill(page, "عدد الطلاب المتأثرين", "60"), click(page, "حفظ كمسودة"), pause(1.8)))
    step("submit request", lambda: (page.locator("tbody tr, .list-group-item").first.click(), pause(1.4), click(page, "تقديم للمديرية"), pause(1.5)))
    goto(page, "/reports")
    step("monthly report", lambda: (pause(1.5), page.locator("select[aria-label]").first.select_option(index=1), pause(2.5), scroll(page, 700)))
    goto(page, "/exam-papers")
    step("principal receives the exam paper", lambda: (pause(1.2), click(page, "تم الاستلام"), pause(1.5)))
    goto(page, "/insights")
    goto(page, "/messages")
    step("principal message", lambda: (
        click(page, "رسالة جديدة") if False else click(page, "جديد"), fill(page, "الموضوع", "طلب زيارة إشرافية"),
        fill(page, "النص", "نرجو تحديد موعد لزيارة إشرافية للمدرسة."), click(page, "إرسال", exact=True), pause(1.5)))
    step("principal inbox", lambda: (click(page, "الوارد"), pause(1.2), page.locator(".list-group-item").first.click(), pause(1.5), click(page, "تأكيد الاستلام") if page.get_by_text("تأكيد الاستلام").count() else None))
    goto(page, "/settings")
    goto(page, "/faq")
    step("principal help page", lambda: (click(page, "كيف أسمح للنائب"), pause(1.5), click(page, "الحضور", exact=True), pause(1.5)))


def promotion_flow(page):
    """After the principal submitted the year results: the directorate approves, the principal promotes, the ministry sees totals."""
    login(page, "directorate.admin")
    goto(page, "/promotion", tour=False)
    step("promotion: directorate reviews the school", lambda: (pause(2), click(page, "مراجعة واعتماد"), pause(2.5), scroll(page, 500), scroll(page, -500)))
    step("promotion: directorate approves", lambda: (click(page, "اعتماد", exact=True), pause(2.5)))
    login(page, "principal1")
    goto(page, "/promotion", tour=False)
    step("promotion: plan of the next year", lambda: (
        page.get_by_text("تجهيز شعب السنة القادمة").first.scroll_into_view_if_needed(), pause(3)))
    step("promotion: execute", lambda: (click(page, "تنفيذ الترفيع"), pause(4), scroll(page, -3000), pause(2)))
    step("promotion: next-year sections and moving a student", lambda: (
        page.get_by_text("شعب السنة").first.scroll_into_view_if_needed(), pause(2.5),
        page.locator("select[aria-label^='نقل']").nth(3).select_option(index=1), pause(2.5), scroll(page, 600)))
    login(page, "ministry.admin")
    goto(page, "/promotion", tour=False)
    step("promotion: ministry totals", lambda: pause(3))


def teacher(page):
    login(page, "t1006")
    step("home tour", lambda: home_tour(page))
    goto(page, "/my-schedule")
    step("teacher week", lambda: (page.locator("button[aria-label], .btn").first.click() if False else None, scroll(page, 400)))
    goto(page, "/my-attendance")
    step("teacher attendance", lambda: scroll(page, 400))
    page.on("dialog", lambda d: d.accept())
    goto(page, "/grades")
    step("teacher grades", lambda: (page.locator(".list-group-item, tbody tr").first.click(), pause(1.8), scroll(page, 500)))
    goto(page, "/reports")
    step("teacher report", lambda: (pause(2), scroll(page, 500)))
    goto(page, "/exam-papers")
    EXAM_PDF.write_bytes(b"%PDF-1.4 demo question paper " * 40)
    step("teacher sends an exam paper", lambda: (
        click(page, "إرسال نموذج جديد"), pause(0.6), page.locator("select").nth(1).select_option(index=1), pause(0.4),
        fill(page, "العنوان", "فحص الفصل الأول — الجبر"), fill(page, "ملاحظات للمدير", "الورقة جاهزة للطباعة"),
        page.locator("input[type=file]").set_input_files(str(EXAM_PDF)), pause(0.8),
        click(page, "إرسال إلى المدير"), pause(2)))


def supervisor(page):
    login(page, "supervisor1")
    step("home tour", lambda: home_tour(page))
    page.on("dialog", lambda d: d.accept("سبب تجريبي للعرض") if d.type == "prompt" else d.accept())
    goto(page, "/grades")
    step("open sheet", lambda: (page.get_by_text("الرياضيات — الصف السابع / أ").first.click(), pause(2)))
    step("correct a score", lambda: (
        page.get_by_role("button", name="تصحيح", exact=True).first.click(), pause(0.8),
        page.get_by_label("المحصّلة الصحيحة").fill("88"), pause(0.6),
        page.get_by_placeholder("سبب التصحيح (إلزامي)").fill("خطأ في جمع العلامات"), pause(0.6),
        page.get_by_role("button", name="حفظ التصحيح").click(), pause(1.8)))
    goto(page, "/my-attendance")


def run(page):
    ministry(page)
    directorate(page)
    department_head(page)
    teacher(page)      # before the principal, so the principal receives the paper the teacher just sent
    principal(page)
    promotion_flow(page)
    supervisor(page)


def main():
    RAW.mkdir(exist_ok=True)
    for f in RAW.glob("*.webm"):
        f.unlink()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        kw = {} if DRY else {"record_video_dir": str(RAW), "record_video_size": {"width": 1280, "height": 720}}
        ctx = browser.new_context(viewport={"width": 1280, "height": 720}, locale="ar", **kw)
        page = ctx.new_page()
        page.set_default_timeout(6000)
        try:
            goto(page, "/welcome", 3)   # login() below opens /login itself: no second, identical login screen
            run(page)
        finally:
            ctx.close()
            browser.close()
    print(f"\n{len(FAILED)} step(s) failed" + ("" if not FAILED else ":\n  " + "\n  ".join(FAILED)))
    if DRY:
        return
    webm = max(RAW.glob("*.webm"), key=lambda f: f.stat().st_mtime)
    out = HERE / "demo.mp4"
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-i", str(webm), "-vf", f"setpts=PTS/{SPEED},scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709", "-an", "-c:v", "libx264",
                    "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-crf", "20", str(out)], check=True, capture_output=True)
    print("saved", out, round(out.stat().st_size / 1e6, 1), "MB")


if __name__ == "__main__":
    main()
