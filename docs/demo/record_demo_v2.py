"""
Demo v2 (Arabic UI, no captions), recorded as real browsing: a visible mouse pointer glides to every control before it
is clicked, pages are opened from the sidebar, text is typed letter by letter and pages are scrolled smoothly.
Each scene is its own clip, sped up 1.4x; they are joined after the two clips cut from the earlier video
(office intro at 0.9x, real face check-in).

Needs backend (5000) + frontend (5173) on the demo database. Does NOT rebuild the database (keeps the real offline
capture and the face enrolment). The scenes change data (a circular, an exam paper, a correction, an approved timetable).
Run:   python docs/demo/record_demo_v2.py [scene ...]      (no names = all scenes, then join)
       python docs/demo/record_demo_v2.py --join           (only join the clips that exist)
"""
import math
import random
import subprocess
import sys
import time
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
V2 = HERE / "v2"
CLIPS = V2 / "clips"
RAWV2 = V2 / "raw"
FF = imageio_ffmpeg.get_ffmpeg_exe()
BASE = "http://localhost:5173"
PASSWORD = "Test@1234"
SPEED = 1.4
FAILED: list[str] = []
rnd = random.Random(7)

# a pointer drawn into the page (headless recordings show no system cursor), with a soft ripple on click
CURSOR_JS = r"""
(() => {
  if (window.__demoCursor) return; window.__demoCursor = true;
  const add = () => {
    const c = document.createElement('div');
    c.id = '__cursor';
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2 L4 19 L8.5 15 L11.5 22 L14.5 20.7 L11.6 14 L18 14 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, {position:'fixed', left:'0', top:'0', zIndex:2147483647, pointerEvents:'none', transform:'translate(640px,360px)', filter:'drop-shadow(0 1px 2px rgba(0,0,0,.35))'});
    document.documentElement.appendChild(c);
    const pos = JSON.parse(sessionStorage.getItem('__cur') || '[640,360]');
    c.style.transform = `translate(${pos[0]-4}px,${pos[1]-2}px)`;
    document.addEventListener('mousemove', e => { c.style.transform = `translate(${e.clientX-4}px,${e.clientY-2}px)`; sessionStorage.setItem('__cur', JSON.stringify([e.clientX, e.clientY])); }, true);
    document.addEventListener('mousedown', e => {
      const r = document.createElement('div');
      Object.assign(r.style, {position:'fixed', left:(e.clientX-14)+'px', top:(e.clientY-14)+'px', width:'28px', height:'28px', borderRadius:'50%', background:'rgba(185,162,106,.55)', zIndex:2147483646, pointerEvents:'none', transition:'transform .45s ease-out, opacity .45s ease-out'});
      document.documentElement.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = 'scale(2.2)'; r.style.opacity = '0'; });
      setTimeout(() => r.remove(), 500);
    }, true);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', add) : add();
})();
"""


# ------------------------------------------------------------------------------------------------ human layer
class H:
    def __init__(self, page):
        self.p = page
        self.x, self.y = 640.0, 360.0

    def wait(self, s=0.8):
        time.sleep(s)

    def move(self, x, y, dur=None):
        d = math.hypot(x - self.x, y - self.y)
        dur = dur if dur is not None else min(0.6, 0.2 + d / 2400)
        n = max(6, int(dur * 50))
        sx, sy = self.x, self.y
        # a slight curve, like a hand
        cx, cy = (sx + x) / 2 + rnd.uniform(-40, 40), (sy + y) / 2 + rnd.uniform(-30, 30)
        for i in range(1, n + 1):
            t = i / n
            t = t * t * (3 - 2 * t)  # ease in-out
            px = (1 - t) ** 2 * sx + 2 * (1 - t) * t * cx + t * t * x
            py = (1 - t) ** 2 * sy + 2 * (1 - t) * t * cy + t * t * y
            self.p.mouse.move(px, py)
            time.sleep(dur / n)
        self.x, self.y = x, y

    def wheel(self, dy, dur=None):
        """Smooth scroll with the pointer resting over the content."""
        if not (300 < self.x < 1050 and 150 < self.y < 650):
            self.move(rnd.uniform(520, 820), rnd.uniform(330, 470))
        dur = dur if dur is not None else min(2.2, 0.5 + abs(dy) / 500)
        n = max(6, int(dur * 30))
        for _ in range(n):
            self.p.mouse.wheel(0, dy / n)
            time.sleep(dur / n)
        self.wait(0.35)

    def read(self, down=600, stops=2, back=True):
        """Read down a page in a few stops (hovering what is under the pointer), then come back up."""
        try:
            room = self.p.evaluate("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - window.innerHeight - window.scrollY")
        except Exception:
            room = down
        down = max(0, min(down, room))
        if down < 80:
            self.wait(1.2)
            return
        for _ in range(stops):
            self.wheel(down / stops)
            self.move(self.x + rnd.uniform(-120, 120), self.y + rnd.uniform(-60, 60), 0.35)
            self.wait(1.1)
        if back:
            self.wheel(-down, 1.2)

    def visible(self, loc):
        loc.wait_for(state="visible", timeout=10000)
        for _ in range(12):
            b = loc.bounding_box()
            if b is None:
                break
            if b["y"] < 95:
                self.wheel(b["y"] - 200, 0.6)
            elif b["y"] + b["height"] > 690:
                self.wheel(b["y"] + b["height"] - 560, 0.7)
            else:
                return b
        loc.scroll_into_view_if_needed()
        return loc.bounding_box()

    def hover(self, loc, s=0.9):
        b = self.visible(loc)
        self.move(b["x"] + b["width"] * rnd.uniform(0.35, 0.65), b["y"] + b["height"] / 2)
        self.wait(s)

    def click(self, loc, after=0.9):
        b = self.visible(loc)
        self.move(b["x"] + b["width"] * rnd.uniform(0.4, 0.6), b["y"] + b["height"] * rnd.uniform(0.4, 0.6))
        self.wait(0.1)
        self.p.mouse.down()
        time.sleep(0.07)
        self.p.mouse.up()
        self.wait(after)

    def btn(self, text, exact=False, nth=0, after=0.9):
        loc = self.p.get_by_role("button", name=text, exact=exact)
        if loc.count() == 0:
            loc = self.p.get_by_text(text, exact=exact)
        self.click(loc.nth(nth), after)

    def type(self, loc, text, after=0.4, delay=55):
        self.click(loc, 0.25)
        self.p.keyboard.press("Control+A")
        self.p.keyboard.type(text, delay=delay)
        self.wait(after)

    def field(self, label):
        return self.p.locator(f"xpath=//label[contains(normalize-space(.), '{label}')]/following-sibling::*[self::input or self::select or self::textarea][1]").first

    def fill(self, label, text):
        self.type(self.field(label), text)

    def select(self, loc, after=1.2, **kw):
        self.click(loc, 0.35)
        self.p.keyboard.press("Escape")
        loc.select_option(**kw)
        self.wait(after)

    def nav(self, label, after=1.8):
        """Open a page from the sidebar, like a user."""
        self.click(self.p.locator("a.sidebar-link", has_text=label).first, 0.2)
        self.p.wait_for_load_state("networkidle")
        self.wait(after)

    def login(self, user):
        p = self.p
        p.evaluate("sessionStorage.removeItem('auth'); Object.keys(sessionStorage).filter(k => k !== '__cur').forEach(k => sessionStorage.removeItem(k))")
        if not p.url.rstrip("/").endswith("/login"):
            p.goto(BASE + "/login")
            p.wait_for_load_state("networkidle")
        self.wait(0.9)
        self.type(p.locator("input").nth(0), user, 0.35, delay=150)
        self.type(p.locator("input").nth(1), PASSWORD, 0.45, delay=140)
        self.btn("دخول", exact=True, after=0.2)
        p.wait_for_url(lambda u: not u.endswith("/login"), timeout=15000)
        p.wait_for_load_state("networkidle")
        self.wait(1.8)

    def logout(self):
        b = self.p.get_by_role("button", name="خروج")
        if b.count():
            self.click(b.first, 0.4)
            self.p.wait_for_load_state("networkidle")
            self.wait(0.8)


def step(name, fn):
    try:
        fn()
    except Exception as e:  # one broken step must not stop the scene
        FAILED.append(f"{name}: {str(e).splitlines()[0][:150]}")
        print("  FAILED", FAILED[-1])


# ------------------------------------------------------------------------------------------------ scenes
def s02_offline(h):
    h.login("principal1")
    h.nav("جهاز الحضور", 2.5)
    step("look at the kiosk", lambda: h.hover(h.p.get_by_text("متصل").first, 1.5))
    h.p.context.set_offline(True)
    h.p.evaluate("window.dispatchEvent(new Event('offline'))")
    step("the badge turns offline", lambda: h.hover(h.p.get_by_text("دون اتصال").first, 3.0))
    h.p.context.set_offline(False)
    h.p.evaluate("window.dispatchEvent(new Event('online'))")
    h.wait(2.0)
    h.nav("الحضور والدوام", 2.0)
    step("date of the real offline test", lambda: (h.click(h.p.locator("input[type=date]").first, 0.4), h.p.locator("input[type=date]").first.fill("2026-12-27"), h.wait(2.5)))
    step("open the employee", lambda: h.click(h.p.locator("tbody tr", has_text="خالد باسل الحسن").first, 2.5))
    step("point at the offline badge", lambda: h.hover(h.p.get_by_text("دون اتصال", exact=True).last, 3.5))


def s03_priority(h):
    h.login("directorate.admin")
    h.nav("طلبات المدارس", 2.0)
    step("sort by priority", lambda: h.select(h.p.locator("select[aria-label='الترتيب']"), value="priority"))
    step("scan the list", lambda: (h.hover(h.p.locator("tbody tr").nth(0), 0.7), h.hover(h.p.locator("tbody tr").nth(1), 0.6), h.hover(h.p.locator("tbody tr").nth(2), 0.6)))
    step("open the top request", lambda: h.click(h.p.locator("tbody tr").first, 2.2))
    step("read the reason", lambda: h.hover(h.p.get_by_text("رفع الأولوية").first, 3.2))
    step("read the request", lambda: h.read(450, 2))


def s04_timetable(h):
    h.login("principal1")
    h.nav("جدول الحصص", 2.0)
    step("look at the grid", lambda: h.read(350, 1))
    step("open the assistant", lambda: h.btn("المساعد الآلي", after=2.2))
    step("whole school mode", lambda: h.click(h.p.get_by_text("برنامج جديد لكل المدرسة").first, 1.4))
    step("generate", lambda: (h.btn("توليد برنامج مقترح", after=0.3), h.p.get_by_text("حصص موزّعة").first.wait_for(timeout=40000), h.wait(2.0),
                              h.hover(h.p.get_by_text("حصص موزّعة").first, 2.2)))
    step("preview a section", lambda: (h.select(h.p.locator("select[aria-label='معاينة شعبة']"), index=1, after=2.0), h.read(500, 2, back=False)))
    step("approve", lambda: h.btn("اعتماد البرنامج", after=3.0))


def s05_analytics(h):
    h.login("directorate.admin")
    h.nav("التحليلات الذكية", 3.0)
    step("read the alerts", lambda: h.read(900, 3, back=False))
    step("point at the evidence", lambda: h.hover(h.p.get_by_text("Z").first, 2.0) if h.p.get_by_text("Z").count() else h.wait(1))
    h.wheel(-1200, 1.0)


def s06_performance(h):
    h.login("directorate.admin")
    h.nav("التحليلات الذكية", 2.0)
    step("performance tab", lambda: (h.btn("مؤشر أداء المدارس", after=0.3), h.p.locator("tbody tr").nth(1).wait_for(timeout=40000), h.wait(2.2)))
    step("compare the schools", lambda: (h.hover(h.p.locator("tbody tr").nth(0), 0.8), h.hover(h.p.locator("tbody tr").nth(3), 0.8)))
    step("open a school", lambda: (h.click(h.p.locator("tbody tr").nth(2), 2.5), h.read(500, 2)))


def s07_report(h):
    h.login("directorate.admin")
    h.nav("التقارير", 2.0)
    step("central report", lambda: (h.btn("التقرير المركزي", after=2.5), h.read(500, 2)))
    step("last month", lambda: h.btn("الشهر الماضي", after=2.5))
    step("third stage", lambda: h.btn("حلقة ثالثة", after=2.5) if h.p.get_by_text("حلقة ثالثة").count() else None)
    step("read the result", lambda: h.read(600, 2, back=False))


def s08_messages(h):
    h.login("ministry.admin")
    h.nav("المراسلات والتعاميم", 1.5)
    step("ministry circular", lambda: (
        h.btn("تعميم جديد", after=0.8), h.fill("الموضوع", "تعميم بشأن مواعيد امتحانات الفصل الثاني"),
        h.fill("النص", "يرجى إبلاغ المدارس بمواعيد امتحانات الفصل الثاني والالتزام بها."), h.btn("إرسال", exact=True, after=2.0)))
    h.logout()
    h.login("directorate.admin")
    h.nav("المراسلات والتعاميم", 1.5)
    step("directorate opens it", lambda: h.click(h.p.locator("button.list-group-item", has_text="مواعيد امتحانات").first, 2.2))
    step("forward to the schools", lambda: (h.btn("إحالة للمدارس", after=2.2), h.read(300, 1, back=False), h.btn("إرسال", exact=True, after=2.0)))
    step("read status per school", lambda: (h.btn("الصادر", after=1.2), h.click(h.p.locator(".list-group-item").nth(1), 2.5), h.read(450, 2, back=False)))


def s09_grades(h):
    h.login("t1006")
    h.nav("المحصّلات", 1.5)
    step("teacher sheet", lambda: (h.click(h.p.locator(".list-group-item, tbody tr").first, 2.2), h.read(450, 2)))
    h.logout()
    h.login("supervisor1")
    h.nav("المحصّلات", 1.5)
    step("supervisor opens the sheet", lambda: h.click(h.p.get_by_text("الرياضيات — الصف السابع / أ").first, 2.0))
    step("correct with a reason", lambda: (
        h.btn("تصحيح", exact=True, after=0.8),
        h.type(h.p.get_by_label("المحصّلة الصحيحة"), "86"),
        h.type(h.p.get_by_placeholder("سبب التصحيح (إلزامي)"), "خطأ في جمع علامات المذاكرة", 0.6),
        h.btn("حفظ التصحيح", after=2.5)))


def s10_exam(h):
    pdf = RAWV2 / "exam.pdf"
    pdf.write_bytes(b"%PDF-1.4 demo question paper " * 40)
    h.p.on("dialog", lambda d: d.accept())
    h.login("t1006")
    h.nav("نماذج الأسئلة", 1.5)
    step("teacher sends an exam paper", lambda: (
        h.btn("إرسال نموذج جديد", after=0.8), h.select(h.p.locator("select").nth(1), index=1, after=0.5),
        h.fill("العنوان", "فحص الفصل الثاني — الهندسة"), h.fill("ملاحظات للمدير", "النموذج جاهز للطباعة"),
        h.p.locator("input[type=file]").set_input_files(str(pdf)), h.wait(0.8),
        h.btn("إرسال إلى المدير", after=2.0)))
    h.logout()
    h.login("principal1")
    h.nav("نماذج الأسئلة", 2.0)
    step("principal receives", lambda: (h.hover(h.p.locator("tbody tr").first, 1.2), h.btn("تم الاستلام", after=2.2)))


def s11_language(h):
    h.login("directorate.admin")
    step("switch to English", lambda: (h.btn("English", after=0.2), h.p.wait_for_load_state("networkidle"), h.wait(2.5), h.read(500, 2)))
    step("an English page", lambda: (h.nav("School requests", 2.0), h.read(300, 1)))
    step("back to Arabic", lambda: (h.btn("العربية", after=0.2), h.p.wait_for_load_state("networkidle"), h.wait(2.0)))


CUTS: list[tuple[float, float]] = []   # raw-recording time ranges to drop (failed capture attempts)
T0 = [0.0]


def live_offline(h):
    """Real camera, real person: online -> internet cut -> capture stored on the device -> back online -> synced."""
    h.login("principal1")
    h.nav("جهاز الحضور", 1.0)
    btn = h.p.locator("button.face-action")
    btn.wait_for(state="visible", timeout=30000)
    h.p.wait_for_function("() => { const b = document.querySelector('button.face-action'); return b && !b.disabled; }", timeout=60000)
    h.wait(1.0)
    step("look at the online badge", lambda: h.hover(h.p.locator(".badge.text-bg-success").first, 2.0))
    h.p.context.set_offline(True)
    h.p.evaluate("window.dispatchEvent(new Event('offline'))")
    step("the badge turns offline", lambda: h.hover(h.p.locator(".badge.text-bg-warning").first, 2.5))
    for attempt in range(4):
        print(f"  >>> attempt {attempt + 1}: look at the camera, the capture starts in 3 seconds", flush=True)
        h.wait(3)
        t_click = time.time() - T0[0]
        h.click(btn, 1.5)
        h.p.wait_for_function("() => document.body.innerText.includes('تم حفظ لقطتك على الجهاز') || !!document.querySelector('.alert-danger')", timeout=90000)
        h.wait(0.5)
        if h.p.get_by_text("تم حفظ لقطتك على الجهاز").count():
            print("  >>> captured: thank you", flush=True)
            break
        print("  >>> that attempt failed, trying again", flush=True)
        CUTS.append((t_click - 0.2, time.time() - T0[0] + 2.8))   # drop the failed attempt (and the 3 s wait of the next)
    h.wait(1.0)
    step("read the stored message", lambda: h.hover(h.p.get_by_text("تم حفظ لقطتك على الجهاز").first, 2.5))
    step("pending on the device", lambda: h.hover(h.p.get_by_text("بانتظار المزامنة").first, 2.5))
    h.p.context.set_offline(False)
    h.p.evaluate("window.dispatchEvent(new Event('online'))")
    step("synced", lambda: (h.p.get_by_text("تمت مزامنة").first.wait_for(timeout=30000), h.hover(h.p.get_by_text("تمت مزامنة").first, 3.0)))
    h.nav("الحضور والدوام", 2.0)
    step("open the employee", lambda: h.click(h.p.locator("tbody tr", has_text="خالد باسل الحسن").first, 2.5))
    step("point at the offline badge", lambda: h.hover(h.p.get_by_text("دون اتصال", exact=True).last, 3.5))



def _capture(h, btn, ok_js, label):
    """Press the kiosk button until the capture succeeds; failed attempts are cut out of the clip."""
    for attempt in range(5):
        print(f"  >>> {label} — attempt {attempt + 1}: look at the camera, starting in 3 seconds", flush=True)
        h.wait(3)
        t_click = time.time() - T0[0]
        h.click(btn, 1.5)
        h.p.wait_for_function(f"() => ({ok_js}) || !!document.querySelector('.alert-danger, .kiosk-result.fail')", timeout=90000)
        h.wait(0.4)
        if h.p.evaluate(f"() => !!({ok_js})"):
            print("  >>> done", flush=True)
            return True
        print("  >>> that attempt failed, trying again", flush=True)
        nxt = h.p.get_by_role("button", name="التالي")
        if nxt.count():
            nxt.first.click()
        h.p.wait_for_function("() => { const b = document.querySelector('button.face-action'); return b && !b.disabled; }", timeout=30000)
        CUTS.append((t_click - 0.3, time.time() - T0[0] + 2.9))
    return False


def x_school_face(h):
    """Real camera: an online check-in, then the internet is cut, a capture is stored on the device and synced."""
    h.login("principal1")
    h.nav("جهاز الحضور", 1.0)
    btn = h.p.locator("button.face-action")
    btn.wait_for(state="visible", timeout=30000)
    h.p.wait_for_function("() => { const b = document.querySelector('button.face-action'); return b && !b.disabled; }", timeout=60000)
    step("online badge", lambda: h.hover(h.p.locator(".badge.text-bg-success").first, 1.5))
    _capture(h, btn, "document.querySelector('.kiosk-result.ok') && !document.body.innerText.includes('تم حفظ لقطتك')", "online check-in")
    step("recognised", lambda: h.hover(h.p.locator(".kiosk-result h2").first, 3.0))
    step("next person", lambda: h.btn("التالي", after=1.2))
    h.p.wait_for_function("() => { const b = document.querySelector('button.face-action'); return b && !b.disabled; }", timeout=30000)
    h.p.context.set_offline(True)
    h.p.evaluate("window.dispatchEvent(new Event('offline'))")
    step("offline badge", lambda: h.hover(h.p.locator(".badge.text-bg-warning").first, 2.2))
    _capture(h, btn, "document.body.innerText.includes('تم حفظ لقطتك على الجهاز')", "offline capture")
    step("stored on the device", lambda: h.hover(h.p.get_by_text("تم حفظ لقطتك على الجهاز").first, 1.8))
    h.p.context.set_offline(False)
    h.p.evaluate("window.dispatchEvent(new Event('online'))")
    step("synced", lambda: (h.p.get_by_text("تمت مزامنة").first.wait_for(timeout=30000), h.hover(h.p.get_by_text("تمت مزامنة").first, 2.0)))
    h.nav("الحضور والدوام", 2.0)
    step("open the employee", lambda: h.click(h.p.locator("tbody tr", has_text="خالد باسل الحسن").first, 2.5))
    step("both movements", lambda: (h.hover(h.p.get_by_text("دون اتصال", exact=True).last, 3.0), h.read(250, 1)))


# ------------------------------------------------------------------ hierarchy order: ministry -> directorate -> school
CIRCULAR = "تعميم بشأن امتحانات نهاية الفصل الأول"


def h1_ministry(h):
    # the welcome page, about 4 s in the final video
    h.wait(0.9)
    h.wheel(1300, 1.9)
    h.wait(0.5)
    step("go to sign in", lambda: (h.click(h.p.locator("a[href='/login']").last, 0.3), h.p.wait_for_url("**/login"), h.wait(0.5)))
    h.login("ministry.admin")
    step("indicators", lambda: (h.wait(0.8), h.read(450, 2, back=False)))
    step("compare the directorates", lambda: (
        h.hover(h.p.get_by_text("مقارنة المديريات").first, 1.2),
        h.hover(h.p.locator("tr", has_text="مديرية تربية دمشق").first, 1.4),
        h.hover(h.p.locator("tr", has_text="ريف دمشق").first, 1.4)))
    h.nav("المديريات", 2.5)
    def cards_ready():
        try:
            h.p.locator(".directorate-card").first.wait_for(timeout=8000)
        except Exception:
            h.p.reload(); h.p.wait_for_load_state("networkidle")
            h.p.locator(".directorate-card").first.wait_for(timeout=60000)
    step("open a directorate", lambda: (cards_ready(), h.wait(1.0),
                                         h.hover(h.p.locator(".directorate-card").first, 1.0),
                                         h.click(h.p.locator(".directorate-card", has_text="ريف").first, 3.0), h.read(500, 2)))
    h.nav("المراسلات والتعاميم", 1.5)
    step("circular to the directorates", lambda: (
        h.btn("تعميم جديد", after=0.8), h.fill("الموضوع", CIRCULAR),
        h.fill("النص", "يرجى إبلاغ المدارس بجدول امتحانات نهاية الفصل الأول والالتزام بمواعيده."), h.btn("إرسال", exact=True, after=2.2)))
    h.logout()


def h2_directorate(h):
    h.login("directorate.admin")
    step("home", lambda: h.read(500, 2))
    h.nav("المراسلات والتعاميم", 1.5)
    step("open the ministry circular", lambda: h.click(h.p.locator("button.list-group-item", has_text="امتحانات نهاية الفصل الأول").first, 2.2))
    step("forward to the schools", lambda: (h.btn("إحالة للمدارس", after=2.2), h.read(300, 1, back=False), h.btn("إرسال", exact=True, after=2.0)))
    step("who opened what", lambda: (h.btn("الصادر", after=1.2), h.click(h.p.locator(".list-group-item", has_text="اجتماع مدراء").first, 2.5), h.read(450, 2, back=False)))
    h.nav("طلبات المدارس", 2.0)
    step("sort by priority", lambda: h.select(h.p.locator("select[aria-label='الترتيب']"), value="priority"))
    step("scan", lambda: (h.hover(h.p.locator("tbody tr").nth(0), 0.7), h.hover(h.p.locator("tbody tr").nth(1), 0.6), h.hover(h.p.locator("tbody tr").nth(2), 0.6)))
    step("open the top request", lambda: h.click(h.p.locator("tbody tr").first, 2.2))
    step("the reason", lambda: (h.hover(h.p.get_by_text("رفع الأولوية").first, 3.0), h.read(400, 1)))
    h.nav("التحليلات الذكية", 3.0)
    step("alerts", lambda: (h.read(900, 3, back=False), h.wheel(-1200, 1.0)))
    step("performance tab", lambda: (h.btn("مؤشر أداء المدارس", after=0.3), h.p.locator("tbody tr").nth(1).wait_for(timeout=40000), h.wait(2.0)))
    step("compare schools", lambda: (h.hover(h.p.locator("tbody tr").nth(0), 0.8), h.hover(h.p.locator("tbody tr").nth(3), 0.8)))
    step("open a school", lambda: (h.click(h.p.locator("tbody tr").nth(2), 2.5), h.read(500, 2)))
    h.nav("التقارير", 2.0)
    step("central report", lambda: (h.btn("التقرير المركزي", after=2.5), h.read(500, 2)))
    step("filters", lambda: (h.btn("الشهر الماضي", after=2.3), h.btn("حلقة ثالثة", after=2.3) if h.p.get_by_text("حلقة ثالثة").count() else None, h.read(600, 2, back=False)))
    h.logout()


def h3a_principal(h):
    h.login("principal1")
    step("home", lambda: h.read(500, 2))
    h.nav("المراسلات والتعاميم", 1.5)
    step("the circular reached the school", lambda: (h.click(h.p.locator(".list-group-item", has_text="امتحانات نهاية الفصل الأول").first, 2.5), h.read(300, 1)))


def h3b_principal(h):
    h.login("principal1")
    h.nav("جدول الحصص", 1.8)
    step("choose a section to show its timetable", lambda: (h.select(h.p.locator("select[aria-label='الشعبة']"), index=1, after=2.0), h.read(350, 1)))
    step("open the assistant", lambda: h.btn("المساعد الآلي", after=2.0))
    def availability():
        """Five teachers, three different days (columns: Sunday .. Thursday)."""
        h.btn("أيام عدم توفر المعلمين", after=1.6)
        rows = h.p.locator("table tbody tr")
        rows.nth(4).wait_for(timeout=15000)
        for row, day in ((0, 0), (1, 2), (2, 4), (3, 0), (4, 2)):   # Sunday, Tuesday, Thursday
            box = rows.nth(row).locator("input[type=checkbox]").nth(day)
            h.hover(rows.nth(row).locator("td").first, 0.5)
            if not box.is_checked():
                h.click(box, 0.9)
        h.wait(1.2)
        h.read(250, 1)
        h.btn("أيام عدم توفر المعلمين", after=1.0)
    step("teacher availability", availability)
    step("whole school", lambda: h.click(h.p.get_by_text("برنامج جديد لكل المدرسة").first, 1.4))
    step("generate", lambda: (h.btn("توليد برنامج مقترح", after=0.3), h.p.get_by_text("حصص موزّعة").first.wait_for(timeout=40000), h.wait(2.0),
                              h.hover(h.p.get_by_text("حصص موزّعة").first, 2.2)))
    step("preview", lambda: (h.select(h.p.locator("select[aria-label='معاينة شعبة']"), index=1, after=1.6),
                             h.hover(h.p.locator(".timetable-cell.bg-body-secondary").first, 2.2),   # the executed lesson the assistant keeps
                             h.read(420, 2, back=False)))
    step("approve", lambda: h.btn("اعتماد البرنامج", after=3.0))
    h.nav("نماذج الأسئلة", 2.0)
    step("receive the exam paper", lambda: (h.hover(h.p.locator("tbody tr").first, 1.2), h.btn("تم الاستلام", after=2.2)))
    def english():   # about 3-4 s of the English interface in the final video (recorded at 1.4x)
        h.btn("English", after=0.2)
        h.p.wait_for_load_state("networkidle")
        h.p.get_by_text("Exam papers").first.wait_for(timeout=20000)
        a = protect_start()
        for k in range(4):
            h.move(380 + 140 * k, 240 + 50 * (k % 2), 0.45)
            h.wait(0.55)
        h.btn("العربية", after=0.0)
        PROTECT.append((a - 0.2, protect_start()))
        h.p.wait_for_load_state("networkidle")
        h.wait(1.5)
    step("English for a moment", english)
    h.logout()


def h4_supervisor(h):
    h.login("supervisor1")
    h.nav("المحصّلات", 1.5)
    step("open the sheet", lambda: h.click(h.p.get_by_text("الرياضيات — الصف السابع / أ").first, 2.0))
    step("correct with a reason", lambda: (
        h.btn("تصحيح", exact=True, after=0.8),
        h.type(h.p.get_by_label("المحصّلة الصحيحة"), "89"),
        h.type(h.p.get_by_placeholder("سبب التصحيح (إلزامي)"), "خطأ في نقل علامة المذاكرة", 0.6),
        h.btn("حفظ التصحيح", after=2.5)))
    h.logout()


def h5_teacher(h):
    h.login("t1006")
    step("home", lambda: h.read(400, 1))
    h.nav("المحصّلات", 1.5)
    step("the sheet", lambda: (h.click(h.p.locator(".list-group-item, tbody tr").first, 2.2), h.read(450, 2)))
    h.nav("نماذج الأسئلة", 1.8)
    step("received by the principal", lambda: (h.hover(h.p.locator("tbody tr").first, 2.2), h.read(300, 1)))
    h.nav("حضوري", 2.0)
    step("my attendance", lambda: h.read(600, 2))
    h.nav("جدولي ونصابي", 2.0)
    step("my timetable and quota", lambda: h.read(700, 2))


def psql(sql):
    env_file = HERE.parent.parent / "backend" / ".env"
    pw = next(l.split("=", 1)[1].strip() for l in env_file.read_text(encoding="utf-8").splitlines() if l.startswith("DB_PASSWORD="))
    subprocess.run([r"C:/Program Files/PostgreSQL/18/bin/psql.exe", "-U", "postgres", "-d", "school_pilot", "-q", "-c", sql],
                   env={**__import__("os").environ, "PGPASSWORD": pw}, check=True)


# the notifications each account's bell counts (same rule as routes/notifications.routes.ts)
BELL = {"principal1": "(n.school_id = 1 AND n.user_id IS NULL OR n.user_id = u.id)",
        "directorate.admin": "(n.directorate_id = 1 AND n.user_id IS NULL OR n.user_id = u.id)",
        "t1006": "(n.user_id = u.id)", "supervisor1": "(n.user_id = u.id)"}


def set_unread(user, keep=0):
    """Off camera: leave `user` with only the `keep` newest unread notifications, so every bell in the video tells the
    same story (the counts then only grow from what the video itself shows)."""
    t = BELL[user]
    psql(f"""INSERT INTO notification_reads (notification_id, user_id)
      SELECT n.id, u.id FROM notifications n JOIN users u ON u.username = '{user}'
       WHERE {t} AND NOT EXISTS (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.user_id = u.id)
         AND n.id NOT IN (SELECT n.id FROM notifications n JOIN users u ON u.username = '{user}'
                           WHERE {t} AND NOT EXISTS (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.user_id = u.id)
                           ORDER BY n.created_at DESC LIMIT {keep})
      ON CONFLICT DO NOTHING;""")


def principal_unread(keep=2):
    set_unread("principal1", keep)


def clear_unavailability():
    """Off camera: no teacher of school 1 marked unavailable, so the scene shows every tick being made."""
    psql("DELETE FROM teacher_unavailability WHERE employee_assignment_id IN (SELECT id FROM employee_assignments WHERE school_id = 1);")


def prep_exam_paper(p):
    """Off camera: the teacher sends a paper, so the principal can receive it in the school scene."""
    pdf = RAWV2 / "exam.pdf"
    pdf.write_bytes(b"%PDF-1.4 demo question paper " * 40)
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width": 1280, "height": 720})
    pg.set_default_timeout(9000)
    pg.on("dialog", lambda d: d.accept())
    h = H(pg)
    h.move = lambda x, y, dur=None: (pg.mouse.move(x, y), setattr(h, "x", x), setattr(h, "y", y))
    h.wait = lambda s=0: time.sleep(min(s, 0.3))
    pg.goto(BASE + "/login")
    h.login("t1006")
    pg.goto(BASE + "/exam-papers"); pg.wait_for_load_state("networkidle")
    step("prep exam paper", lambda: (
        h.btn("إرسال نموذج جديد"), pg.locator("select").nth(1).select_option(index=1),
        h.fill("العنوان", "مذاكرة الشهر الثاني — الجبر"), h.fill("ملاحظات للمدير", "النموذج جاهز للطباعة"),
        pg.locator("input[type=file]").set_input_files(str(pdf)), h.btn("إرسال إلى المدير"), time.sleep(1.5)))
    b.close()


SCENES = {f.__name__: f for f in (h1_ministry, h2_directorate, h3a_principal, h3b_principal, h4_supervisor, h5_teacher)}
ORDER = ["00_intro_office", "h1_ministry", "h2_directorate", "h3a_principal", "01_face_checkin", "x_school_offline",
         "h3b_principal", "h4_supervisor", "h5_teacher"]
if (CLIPS / "x_school_face.mp4").exists():   # the new live clip (check-in + offline) replaces the two older face clips
    ORDER = [n for n in ORDER if n not in ("01_face_checkin", "x_school_offline")]
    ORDER.insert(ORDER.index("h3b_principal"), "x_school_face")


PROTECT: list[tuple[float, float]] = []   # raw times the still-trimmer must leave alone (e.g. the English screen)


def protect_start():
    return time.time() - T0[0]


def record(name, fn, p, live=False, speed=None):
    """Live scene: Playwright's own video (real webcam window). Other scenes: high-quality frames from the Chrome
    screencast at 1920x1080 (device scale 1.5), JPEG quality 92, joined with their real timestamps."""
    import base64, json
    d = RAWV2 / name
    d.mkdir(parents=True, exist_ok=True)
    for f in list(d.glob("*.webm")) + list(d.glob("f*.jpg")):
        f.unlink()
    if live:
        browser = p.chromium.launch(channel="chrome", headless=False, args=["--use-fake-ui-for-media-stream", "--window-size=1296,860"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1.5, locale="ar", permissions=["camera"])
    else:
        browser = p.chromium.launch(channel="chrome", headless=True, args=[
            "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
            f"--use-file-for-fake-video-capture={RAWV2 / 'face_cam.y4m'}"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1.5, locale="ar", permissions=["camera"])
    ctx.add_init_script(CURSOR_JS)
    page = ctx.new_page()
    page.set_default_timeout(9000)
    frames: list[tuple[float, Path]] = []
    sp = speed or SPEED
    if True:
        cdp = ctx.new_cdp_session(page)

        def on_frame(params):
            f = d / f"f{len(frames):06d}.jpg"
            f.write_bytes(base64.b64decode(params["data"]))
            frames.append((params["metadata"]["timestamp"], f))
            try:
                cdp.send("Page.screencastFrameAck", {"sessionId": params["sessionId"]})
            except Exception:
                pass
        cdp.on("Page.screencastFrame", on_frame)
        cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": 1920, "maxHeight": 1080, "everyNthFrame": 1})
    h = H(page)
    t0 = time.time()
    T0[0] = t0
    CUTS.clear()
    PROTECT.clear()
    first = {}
    real_login = H.login

    def timed_login(self, user):
        real_login(self, user)
        first.setdefault("t", time.time() - t0)
    H.login = timed_login
    try:
        page.goto(BASE + "/login")
        page.wait_for_load_state("networkidle")
        page.evaluate("localStorage.setItem('lang','ar')")
        if name == "h1_ministry":
            page.goto(BASE + "/welcome")
        else:
            page.reload()
        page.wait_for_load_state("networkidle")
        time.sleep(0.5)
        first["ready"] = time.time() - t0
        fn(h)
        h.wait(1.0)
        t_end = time.time() - t0
    finally:
        H.login = real_login
        if True:
            try:
                cdp.send("Page.stopScreencast")
            except Exception:
                pass
        ctx.close()
        browser.close()
    # every role's sign-in stays on screen; the second principal clip (same person, already signed in) starts at the home page
    start = max(0.6, first.get("t", 0.6) - 1.2) if name in ("h3b_principal", "live_offline", "x_school_face") else first.get("ready", 0.9)
    out = CLIPS / f"{name}.mp4"
    (CLIPS / f"{name}_protect.json").write_text(json.dumps([[(a - start) / sp, (b - start) / sp] for a, b in PROTECT]), encoding="utf-8")
    if False:
        webm = max(d.glob("*.webm"), key=lambda f: f.stat().st_mtime)
        drop = "".join(f"*not(between(t,{a - start:.2f},{b - start:.2f}))" for a, b in CUTS)
        pre = f"select='1{drop}',setpts=N/FRAME_RATE/TB," if CUTS else ""
        subprocess.run([FF, "-y", "-ss", f"{start:.2f}", "-i", str(webm), "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
                        "-vf", f"{pre}setpts=PTS/{SPEED},scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,fps=25",
                        "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-c:a", "aac", "-b:a", "160k", str(out)],
                       check=True, capture_output=True)
    else:
        # frames -> constant 25 fps, starting at `start` (raw seconds after t0), sped up SPEED times
        def cut_between(a, b):   # seconds of CUTS inside [a, b]
            return sum(max(0.0, min(b, y) - max(a, x)) for x, y in CUTS)
        rel = [(ts - t0, f) for ts, f in frames]
        keep = [i for i, (r, _) in enumerate(rel) if r >= start and not any(x <= r < y for x, y in CUTS)]
        if keep and keep[0] > 0:
            keep.insert(0, keep[0] - 1)
        lines = ["ffconcat version 1.0"]
        for j, i in enumerate(keep):
            r, f = rel[i]
            nxt = rel[keep[j + 1]][0] if j + 1 < len(keep) else t_end
            a0 = max(r, start)
            dur = max(0.001, nxt - a0 - cut_between(a0, nxt)) / sp
            lines += [f"file '{f.as_posix()}'", f"duration {dur:.4f}"]
        lines.append(f"file '{rel[keep[-1]][1].as_posix()}'")
        lst = d / "frames.ffconcat"
        lst.write_text("\n".join(lines), encoding="utf-8")
        subprocess.run([FF, "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
                        "-vf", "fps=25,scale=1920:1080:flags=lanczos,format=yuv420p", "-shortest", "-c:v", "libx264", "-preset", "slow",
                        "-crf", "14", "-tune", "stillimage", "-c:a", "aac", "-b:a", "160k", str(out)], check=True, capture_output=True)
        for f in d.glob("f*.jpg"):
            f.unlink()
    print(f"  {name}: {time.time() - t0:.0f}s recorded, {len(frames)} frames -> {out.name}", flush=True)


def join():
    """One ffmpeg pass with the concat filter (copy-joining clips from different sources broke the timestamps)."""
    parts = [CLIPS / f"{n}.mp4" for n in ORDER if (CLIPS / f"{n}.mp4").exists()]
    args, chains = [FF, "-y"], []
    for i, f in enumerate(parts):
        args += ["-i", str(f)]
        chains.append(f"[{i}:v]scale=1920:1080:flags=lanczos:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=25,format=yuv420p,setsar=1,setpts=PTS-STARTPTS[v{i}];"
                      f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS[a{i}];")
    graph = "".join(chains) + "".join(f"[v{i}][a{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=1:a=1[v][a]"
    out = V2 / "demo_v2.mp4"
    subprocess.run(args + ["-filter_complex", graph, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "16", "-preset", "fast",
                           "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)], check=True, capture_output=True)
    print("joined", len(parts), "clips ->", out, round(out.stat().st_size / 1e6, 1), "MB", flush=True)


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("--")]
    if "--live" in sys.argv:
        CLIPS.mkdir(parents=True, exist_ok=True)
        with sync_playwright() as p:
            principal_unread(2)
            record("x_school_face", x_school_face, p, live=True, speed=0.9)
        print("failed steps:", FAILED or "none")
        return
    if "--join" not in sys.argv:
        CLIPS.mkdir(parents=True, exist_ok=True)
        with sync_playwright() as p:
            if not names or "h3b_principal" in names:
                prep_exam_paper(p)
            for n, fn in SCENES.items():
                if not names or n in names:
                    FAILED.clear()
                    if n == "h1_ministry":
                        for u in ("directorate.admin", "t1006", "supervisor1"):
                            set_unread(u, 0)
                    if n == "h3a_principal":
                        principal_unread(2)   # the forwarded circular + the exam paper the teacher sent
                    if n == "h3b_principal":
                        clear_unavailability()
                        principal_unread(2)   # same bell as in the first principal scene
                    record(n, fn, p)
                    if FAILED:
                        print("    failed steps:", *FAILED, sep="\n      ", flush=True)
    join()


if __name__ == "__main__":
    main()
