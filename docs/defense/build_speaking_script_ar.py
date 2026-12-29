"""Arabic speaking script (right-to-left) → Speaking_Script_AR.pdf.

The Arabic speech per slide is in speaking_script_ar.txt (a translation of the deck's English notes, same [click]
cues). Slide titles and thumbnails come from the deck / script_shots, the key idea per slide from the English
builder's AR table. Time at 110 Arabic words per minute.
    python build_speaking_script_ar.py [deck.pptx]
"""
import html
import importlib.util
import re
import subprocess
import sys
from pathlib import Path

from pptx import Presentation

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("en", HERE / "build_speaking_script_en.py")
en = importlib.util.module_from_spec(spec)
_argv, sys.argv = sys.argv, ["x"]
spec.loader.exec_module(en)
sys.argv = _argv

DECK = HERE / (sys.argv[1] if len(sys.argv) > 1 else "العرض - نسختنا للتقديم (مع ملاحظات الحكي).pptx")
SRC = HERE / "speaking_script_ar.txt"
OUT_HTML = HERE / "speaking_script_ar.html"
OUT_PDF = HERE / "نص الحكي - عربي.pdf"
WPM = 110
NAMES = {"A": "عبد الرحمن", "B": "ليلاس"}


def parse():
    blocks = {}
    for chunk in SRC.read_text(encoding="utf-8").split("##### ")[1:]:
        num, *lines = chunk.strip("\n").split("\n")
        blocks[int(num)] = [l.strip() for l in lines if l.strip()]
    return blocks


def render(line):
    e = html.escape(line)
    e = e.replace("[click]", '<span class="click">نقرة</span>')
    e = re.sub(r"\((A|B)\)", lambda m: f'<span class="who {m.group(1)}">{NAMES[m.group(1)]}</span>', e)
    if line.startswith("► Transition:"):
        return f'<p class="trans">◄ انتقال: {e.replace("► Transition:", "").strip()}</p>'
    return f"<p>{e}</p>"


def main():
    blocks = parse()
    deck = Presentation(DECK)
    slides = []
    for i, s in enumerate(deck.slides, 1):
        texts = [sh.text_frame.text for sh in s.shapes if sh.has_text_frame and sh.text_frame.text.strip()]
        if any(t.startswith("APPENDIX") for t in texts) or i not in blocks:
            continue
        title = next((t for t in texts if not t.strip().isdigit() and " / " not in t[:8] and not t.startswith("SYRIAN")), "")
        lines = blocks[i]
        head = lines[0] if lines[0].startswith("[") else ""
        body = lines[1:] if head else lines
        speaker = (re.search(r"\[([AB](?: \+ [AB])?)", head) or [None, ""])[1]
        words = len(re.sub(r"\[click\]|\((A|B)\)", "", " ".join(l for l in body if not l.startswith("►"))).split())
        slides.append(dict(n=i, title=title.replace("\n", " "), body=body, speaker=speaker, words=words,
                           minutes=5.0 if title.startswith('See it working') else words / WPM))
    total = sum(x["minutes"] for x in slides)
    by = {"A": 0.0, "B": 0.0}
    for x in slides:
        sp = x["speaker"].replace(" ", "").split("+")
        for k in sp:
            if k in by:
                by[k] += x["minutes"] / len(sp)
    who = lambda sp: " + ".join(NAMES.get(k.strip(), k) for k in sp.split("+")) if sp else ""
    rows = "".join(f"<tr><td>{x['n']}</td><td dir='ltr' style='text-align:right'>{html.escape(x['title'])}</td><td>{who(x['speaker'])}</td><td>{x['minutes']:.1f}</td></tr>" for x in slides)
    cards = "".join(f"""
<section class="slide">
  <div class="top"><span class="num">{x['n']:02d}</span><span class="title" dir="ltr">{html.escape(x['title'])}</span>
    <span class="meta">{who(x['speaker'])} · ≈ {x['minutes']:.1f} دقيقة</span></div>
  <div class="grid"><img src="{(en.SHOTS / f"s{x['n']:02d}.png").as_uri()}" alt=""><div class="idea"><b>الفكرة:</b> {html.escape(en.AR.get(x['title'], ''))}</div></div>
  <div class="speech">{''.join(render(l) for l in x['body'])}</div>
</section>""" for x in slides)
    doc = f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>نص الحكي — عرض المناقشة</title>
<style>
@page {{ size: A4; margin: 14mm 13mm; }}
body {{ font-family: "Segoe UI", Tahoma, Arial, sans-serif; color: #10231c; font-size: 12.5pt; line-height: 1.75; }}
h1 {{ font-size: 21pt; color: #0b3b2e; margin: 0 0 4pt; }}
.sub {{ color: #5b6b63; margin-bottom: 10pt; }}
.box {{ border: 1px solid #d4b97a; border-radius: 8px; padding: 10pt 12pt; margin: 10pt 0; background: #fbf8ef; }}
.box h2 {{ font-size: 13pt; margin: 0 0 6pt; color: #0b3b2e; }}
table {{ border-collapse: collapse; width: 100%; font-size: 10.5pt; }}
td, th {{ border-bottom: 1px solid #e6e0cf; padding: 3pt 5pt; text-align: right; }}
th {{ background: #0b3b2e; color: #f4f1e8; }}
.slide {{ page-break-inside: avoid; border-top: 2px solid #0b3b2e; padding-top: 8pt; margin-top: 14pt; }}
.top {{ display: flex; align-items: baseline; gap: 8pt; }}
.num {{ background: #d4b97a; color: #06221a; font-weight: 700; border-radius: 50%; min-width: 24pt; height: 24pt; display: inline-flex; align-items: center; justify-content: center; }}
.title {{ font-weight: 700; font-size: 12.5pt; color: #0b3b2e; flex: 1; text-align: right; }}
.meta {{ color: #7a6a3a; font-size: 10pt; white-space: nowrap; }}
.grid {{ display: grid; grid-template-columns: 62mm 1fr; gap: 8pt; margin: 6pt 0; align-items: center; }}
.grid img {{ width: 62mm; border-radius: 4px; border: 1px solid #c9c2ad; }}
.idea {{ background: #eef5f1; border-right: 3px solid #1f6b52; padding: 6pt 9pt; border-radius: 4px; font-size: 11.5pt; }}
.speech p {{ margin: 0 0 6pt; }}
.who {{ font-weight: 700; padding: 0 6pt; border-radius: 3px; font-size: 10.5pt; }}
.who.A {{ background: #0b3b2e; color: #f4f1e8; }}
.who.B {{ background: #d4b97a; color: #06221a; }}
.click {{ display: inline-block; background: #c0392b; color: #fff; font-size: 8.5pt; font-weight: 700; padding: 0 5pt; border-radius: 3px; }}
.trans {{ color: #1f6b52; font-style: italic; border-right: 3px solid #1f6b52; padding-right: 7pt; }}
</style></head><body>
<h1>نص الحكي — عرض المناقشة</h1>
<div class="sub">النظام المركزي لإدارة ومتابعة المدارس · {NAMES['A']} بوبس و{NAMES['B']} دسوقي · العلامة الحمراء <span class="click">نقرة</span> = اكبس مرة لينظهر العنصر التالي. الشرائح بالإنكليزي، وهذا النص ترجمة عربية للحكي.</div>
<div class="box"><h2>الوقت (بمعدل {WPM} كلمة بالدقيقة)</h2>
  <p><b>المجموع ≈ {total:.0f} دقيقة</b> (حكي ≈ {total - 3.5:.0f} + ديمو ≈ 3.5) · {NAMES['A']} ≈ {by['A']:.0f} دقيقة · {NAMES['B']} ≈ {by['B']:.0f} دقيقة.
  المشرفون طلبوا حوالي 20 دقيقة: إذا طال التدريب، اختصروا أولاً شرائح مخطط الأصناف والـ ERD وتتابع دون اتصال والواجهات (جملة واحدة لكل منها).</p>
  <table><tr><th>#</th><th>الشريحة</th><th>المتحدث</th><th>دقيقة</th></tr>{rows}</table></div>
<div class="box"><h2>قبل أن تبدؤوا</h2>
  <p>افتحوا العرض بـ PowerPoint واضغطوا F5 · اطبعوا هذا النص ولا تقرؤوه من اللابتوب · كل متحدث يمسك جهاز التقليب في شرائحه ·
  تكلّموا ببطء، والتوقّف مقبول · أرقام للحفظ: 6 أدوار، 50 جدولاً، 94 اختبار وحدة، 212 فحص تكامل، 80% و75% ·
  لا تقولوا «ذكاء اصطناعي» عن التحليلات، ولا «Scrum» عن المنهجية.</p></div>
{cards}
</body></html>"""
    OUT_HTML.write_text(doc, encoding="utf-8")
    subprocess.run([en.CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={OUT_PDF}", OUT_HTML.as_uri()],
                   capture_output=True, timeout=180)
    print(f"{OUT_PDF.name}: {len(slides)} slides, ~{total:.1f} min (A {by['A']:.1f}, B {by['B']:.1f})")


if __name__ == "__main__":
    main()
