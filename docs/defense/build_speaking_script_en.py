"""Word-for-word speaking script for the English defense deck → Speaking_Script_EN.pdf.

Reads the speaker notes straight from Defense_Presentation_EN_v2.pptx (so it always matches the deck), applies the
transition fixes below, adds an Arabic key idea per slide, a slide thumbnail (script_shots/sNN.png, exported with
PowerPoint), the speaker and a time estimate at 130 words per minute, then prints to PDF with headless Chrome.
    python build_speaking_script_en.py [deck.pptx]
"""
import html
import re
import subprocess
import sys
from pathlib import Path

from pptx import Presentation

HERE = Path(__file__).resolve().parent
DECK = HERE / (sys.argv[1] if len(sys.argv) > 1 else "العرض - نسختنا للتقديم (مع ملاحظات الحكي).pptx")
SHOTS = HERE / "script_shots"
OUT_HTML = HERE / "speaking_script_en.html"
OUT_PDF = HERE / "نص الحكي - إنكليزي.pdf"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
WPM = 130
NAMES = {"A": "Abdalrhman", "B": "Lilas"}

# The deck notes are kept correct in the deck itself; these hooks stay for one-off fixes keyed by slide title.
FIXES = {}
PER_SLIDE = {}
APPEND = {}
REPLACE = {}

AR = {  # the one idea each slide must leave in the committee's head (keyed by slide title)
    'Central School Management and Monitoring System': "افتتاح: نعرّف عن أنفسنا والمشرفين واسم المشروع، ونمهّد للقصة.",
    '8:15 AM — a normal school morning': "المشهد: صباح عادي بمدرسة سورية — كل مستوى (مدرسة، مديرية، وزارة) شغّال بمعلومة ناقصة أو متأخرة.",
    'Four problems behind that morning': "أربع مشاكل: بيانات مبعثرة، معلومة متأخرة، صعوبة التحقق، غياب المؤشرات — وسؤال «ماذا لو؟».",
    'One platform, three levels, six roles': "الحل: منصة واحدة لثلاث مستويات وستة أدوار، والفرق عن الأنظمة الموجودة: الحضور مربوط بالجدول وكل قرار معه سببه.",
    'Iterative & incremental — agile principles': "المنهجية: تكرارية تزايدية بمبادئ Agile — 4 دورات أسبوعية، وليش (تغيّر المتطلبات). لا نقول Scrum.",
    'What it does — and how we made it trustworthy': "المتطلبات: الوظيفية بالبطاقات، وغير الوظيفية مع «كيف حققناها» — هي يلي بيسأل عنها الدكتور.",
    'User stories — the school': "قصص المستخدم بالمدرسة: المعلم، الموجّه، المدير، النائب — كل واحد شو بدو وليش.",
    'User stories — the directorate and the Ministry': "قصص المستخدم بالمديرية والوزارة: مدير التربية، رئيس الدائرة، الوزارة.",
    'Who sends what to whom': "أهم شريحة: الهرمية — البيانات بتطلع لفوق والتعاميم بتنزل، وما حدا بيتخطّى مستوى، والصلاحيات بنفس الشكل.",
    'System architecture': "المعمارية: React ← Express (صلاحيات بكل طلب) ← PostgreSQL، وخدمة الوجه المعزولة أو بالمتصفح، والنشر على Cloudflare.",
    'Class diagram': "مخطط الكلاس: EmployeeAssignment هو المحور، والحدث الخام ما بيتعدّل، والأولوية بتنحسب ما بتنخزّن.",
    'Entity-relationship diagram — the core': "الـ ERD: 50 جدول و110 مفتاح، والقواعد المهمة جوّا القاعدة نفسها.",
    'Sequence diagram — face check-in': "مخطط التتابع للوجه: تحدٍّ موقّع ← لقطات ← متجه فقط ← مقارنة بموظفي المدرسة ← دخول أو خروج.",
    'Sequence diagram — offline capture and sync': "مخطط التتابع دون اتصال: قبل الانقطاع، خلاله، بعده، وفحوص الخادم.",
    'Face attendance — the data picks the threshold': "الوجه بالتفصيل + أوتسو: العتبة صارت تنحسب من البيانات (≈ 0.40 على بيانات العرض)، والإنسان بيعتمدها. وجه واحد = موظف واحد.",
    'When the internet is cut, attendance continues': "دون اتصال: خط زمني + تجربتنا الحقيقية بالكاميرا (01:42:45 ← 01:43:34) — الحركة بتنسجّل بوقت اللقطة.",
    'A weekly timetable in seconds, not days': "المساعد الآلي: قيود صلبة ما بتنكسر + كلفة بأربع عوامل (H, L, G, R) + النتيجة على مدرسة 1.",
    'Which request first? An explained priority': "الأولوية: ستة عوامل بأوزان، وعامل الصف جاي من ملاحظة الدكتور، والقرار للإنسان.",
    'Analytics: statistics with evidence, not a black box': "التحليلات: إحصاء مش ذكاء اصطناعي — أربع كواشف مع دليل، ودقة 80% واستدعاء 75%.",
    'The system in action': "الواجهات الحقيقية بالعربي — لمحة سريعة قبل الاختبارات.",
    'How we know it works': "الاختبار: 94 وحدة، 212 تكامل (110 صلاحيات)، 24 قاعدة — والحدود بصراحة.",
    '8:15 AM — again': "رجعة للمشهد: نفس الصباح بعد النظام — «حقيقة واحدة مشتركة».",
    'What we achieved — and what comes next': "الخلاصة والآفاق: شو أنجزنا، وشو الجاي (AI agent، معايرة ميدانية، تجربة بمدارس، إنتاج).",
    'See it working': "الديمو: نحكي فوق الفيديو بترتيب الهرمية، ونذكّر بالـ QR.",
    'References': "المراجع: لمحة سريعة بالمجموعات، والقائمة الكاملة بالتقرير.",
    'Thank you': "الشكر وفتح باب الأسئلة.",
    "School performance and need index": "مؤشر أداء المدارس والاحتياج: ثمانية عوامل بأوزان من الإعدادات، وتعليل لكل مدرسة، للمديرية والوزارة فقط — دعم قرار مش قرار.",
}


def clean_notes(n, text):
    if n in REPLACE:
        return REPLACE[n]
    for a, b in FIXES.items():
        text = text.replace(a, b)
    if n in PER_SLIDE:
        text = text.replace(*PER_SLIDE[n])
    if n in APPEND and APPEND[n] not in text:
        text += "\n" + APPEND[n]
    return text


def render_line(line):
    e = html.escape(line)
    e = re.sub(r"\[click\]", '<span class="click">CLICK</span>', e)
    e = re.sub(r"^\((A|B)\)\s*", lambda m: f'<span class="who {m.group(1)}">{NAMES[m.group(1)]}</span> ', e)
    e = re.sub(r"\((A|B)\)", lambda m: f'<span class="who {m.group(1)}">{NAMES[m.group(1)]}</span>', e)
    if line.startswith("► Transition:"):
        return f'<p class="trans">{e}</p>'
    return f"<p>{e}</p>"


def main():
    deck = Presentation(DECK)
    slides = []
    for i, s in enumerate(deck.slides, 1):
        texts = [sh.text_frame.text for sh in s.shapes if sh.has_text_frame and sh.text_frame.text.strip()]
        if any(t.startswith("APPENDIX") for t in texts):
            continue
        title = next((t for t in texts if not t.strip().isdigit() and " / " not in t[:8] and not t.startswith("SYRIAN")), "")
        notes = clean_notes(i, s.notes_slide.notes_text_frame.text if s.has_notes_slide else "")
        lines = [l.strip() for l in notes.split("\n") if l.strip()]
        head = lines[0] if lines and lines[0].startswith("[") else ""
        body = lines[1:] if head else lines
        speaker = (re.search(r"\[([AB](?: \+ [AB])?)", head) or [None, ""])[1]
        speech = " ".join(l for l in body if not l.startswith("►"))
        words = len(re.sub(r"\[click\]|\((A|B)\)", "", speech).split())
        slides.append(dict(n=i, title=title.replace("\n", " "), head=head, body=body, speaker=speaker, words=words,
                           minutes=(5.0 if title.startswith('See it working') else words / WPM)))
    total = sum(x["minutes"] for x in slides)
    by = {"A": 0.0, "B": 0.0}
    for x in slides:
        sp = x["speaker"].replace(" ", "").split("+")
        for k in sp:
            if k in by:
                by[k] += x["minutes"] / len(sp)

    rows = "".join(f"<tr><td>{x['n']}</td><td>{html.escape(x['title'])}</td><td>{' + '.join(NAMES.get(k.strip(), k) for k in x['speaker'].split('+'))}</td>"
                   f"<td>{x['minutes']:.1f}</td></tr>" for x in slides)
    cards = []
    for x in slides:
        img = SHOTS / f"s{x['n']:02d}.png"
        speakers = " + ".join(NAMES.get(k.strip(), k) for k in x["speaker"].split("+")) if x["speaker"] else ""
        cards.append(f"""
<section class="slide">
  <div class="top"><span class="num">{x['n']:02d}</span><span class="title">{html.escape(x['title'])}</span>
    <span class="meta">{html.escape(speakers)} · ≈ {x['minutes']:.1f} min{'' if x['title'].startswith('See it working') else f" · {x['words']} words"}</span></div>
  <div class="grid">
    <img src="{img.as_uri()}" alt="Slide {x['n']}">
    <div class="ar" dir="rtl" lang="ar">{html.escape(AR.get(x['title'], ''))}</div>
  </div>
  <div class="speech">{''.join(render_line(l) for l in x['body'])}</div>
</section>""")

    doc = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Speaking script — English defense</title>
<style>
@page {{ size: A4; margin: 14mm 13mm; }}
body {{ font-family: "Segoe UI", Arial, sans-serif; color: #10231c; font-size: 11.5pt; line-height: 1.55; }}
h1 {{ font-size: 22pt; color: #0b3b2e; margin: 0 0 4pt; }}
.sub {{ color: #5b6b63; margin-bottom: 12pt; }}
.box {{ border: 1px solid #d4b97a; border-radius: 8px; padding: 10pt 12pt; margin: 10pt 0; background: #fbf8ef; }}
.box h2 {{ font-size: 12.5pt; margin: 0 0 6pt; color: #0b3b2e; }}
table {{ border-collapse: collapse; width: 100%; font-size: 10pt; }}
td, th {{ border-bottom: 1px solid #e6e0cf; padding: 3pt 5pt; text-align: left; }}
th {{ background: #0b3b2e; color: #f4f1e8; }}
.slide {{ page-break-inside: avoid; border-top: 2px solid #0b3b2e; padding-top: 8pt; margin-top: 14pt; }}
.top {{ display: flex; align-items: baseline; gap: 8pt; }}
.num {{ background: #d4b97a; color: #06221a; font-weight: 700; border-radius: 50%; min-width: 24pt; height: 24pt; display: inline-flex; align-items: center; justify-content: center; }}
.title {{ font-weight: 700; font-size: 13pt; color: #0b3b2e; flex: 1; }}
.meta {{ color: #7a6a3a; font-size: 9.5pt; white-space: nowrap; }}
.grid {{ display: grid; grid-template-columns: 62mm 1fr; gap: 8pt; margin: 6pt 0; align-items: center; }}
.grid img {{ width: 62mm; border-radius: 4px; border: 1px solid #c9c2ad; }}
.ar {{ font-family: "Segoe UI", Tahoma, sans-serif; font-size: 11pt; background: #eef5f1; border-right: 3px solid #1f6b52; padding: 6pt 9pt; border-radius: 4px; }}
.speech p {{ margin: 0 0 5pt; }}
.who {{ font-weight: 700; padding: 0 5pt; border-radius: 3px; font-size: 9.5pt; }}
.who.A {{ background: #0b3b2e; color: #f4f1e8; }}
.who.B {{ background: #d4b97a; color: #06221a; }}
.click {{ display: inline-block; background: #c0392b; color: #fff; font-size: 7.5pt; font-weight: 700; padding: 0 4pt; border-radius: 3px; vertical-align: 1px; }}
.trans {{ color: #1f6b52; font-style: italic; border-left: 3px solid #1f6b52; padding-left: 7pt; }}
</style></head><body>
<h1>Speaking script — English defense</h1>
<div class="sub">Central School Management and Monitoring System · Abdalrhman Boubes ({NAMES['A']}) &amp; Lilas Desouki ({NAMES['B']}) · read exactly as written; red <span class="click">CLICK</span> = advance one animation step.</div>
<div class="box"><h2>Timing at {WPM} words per minute</h2>
  <p><b>Total ≈ {total:.0f} min</b> (talk ≈ {total - 3.5:.0f} min + demo ≈ 5 min) · {NAMES['A']} ≈ {by['A']:.0f} min · {NAMES['B']} ≈ {by['B']:.0f} min.
  The supervisors asked for about 20 minutes: if the rehearsal runs long, shorten the class diagram, ERD, offline sequence and system-in-action slides first (one sentence each).</p>
  <table><tr><th>#</th><th>Slide</th><th>Speaker</th><th>min</th></tr>{rows}</table></div>
<div class="box"><h2>Before you start</h2>
  <p>Open the deck in PowerPoint · press F5 · keep this script on paper, not on the laptop · the speaker holds the clicker on their own slides ·
  speak slowly: pauses are fine · numbers to remember: 6 roles, 50 tables, 94 unit tests, 212 API checks, 80% / 75% · never say "AI" for the analytics,
  and never say "Scrum" for the method.</p></div>
{''.join(cards)}
</body></html>"""
    OUT_HTML.write_text(doc, encoding="utf-8")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={OUT_PDF}", OUT_HTML.as_uri()],
                   capture_output=True, timeout=180)
    print(f"{OUT_PDF.name}: {len(slides)} slides, ~{total:.1f} min (A {by['A']:.1f}, B {by['B']:.1f})")


if __name__ == "__main__":
    main()
