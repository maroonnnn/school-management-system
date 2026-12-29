"""Renumbers the English defense deck in place, keeping every manual edit (WPS / PowerPoint).

    python renumber_pptx.py [Defense_Presentation_EN_v2.pptx]

Main slides = every slide without an "APPENDIX" label. On each: the "NN / TOTAL" header, the number badge (a
digits-only text in the right fifth of the slide) and the gold progress bar. Appendix slides get letters A, B, ...
Close the deck in WPS / PowerPoint first, or the save there will overwrite this.
"""
import re
import shutil
import sys

from pptx import Presentation
from pptx.util import Emu

F = sys.argv[1] if len(sys.argv) > 1 else "العرض - نسختنا للتقديم (مع ملاحظات الحكي).pptx"
shutil.copyfile(F, F.replace(".pptx", "_before_renumber.pptx"))
p = Presentation(F)
W, H = p.slide_width, p.slide_height
is_app = lambda s: any(sh.has_text_frame and sh.text_frame.text.startswith("APPENDIX") for sh in s.shapes)
main = [s for s in p.slides if not is_app(s)]
app = [s for s in p.slides if is_app(s)]
TOTAL = len(main)
for n, s in enumerate(main, 1):
    for sh in s.shapes:
        if not sh.has_text_frame:
            continue
        t = sh.text_frame.text
        runs = [r for para in sh.text_frame.paragraphs for r in para.runs]
        if not runs:
            continue
        if re.match(r"^\d{2} / \d+", t):
            runs[0].text = f"{n:02d} / {TOTAL}"
        elif t.strip().isdigit() and sh.left > Emu(int(W * 0.8)):
            runs[0].text = str(n)
    bars = [sh for sh in s.shapes if sh.shape_type == 1 and sh.top > H - Emu(100000) and sh.left == 0]
    if len(bars) >= 2:
        min(bars, key=lambda b: b.width).width = int(W * n / TOTAL)
for i, s in enumerate(app):
    for sh in s.shapes:
        if sh.has_text_frame and sh.text_frame.text.startswith("APPENDIX"):
            r = sh.text_frame.paragraphs[0].runs[0]
            r.text = re.sub(r"APPENDIX \w+", f"APPENDIX {chr(65 + i)}", r.text)
p.save(F)
print(f"{F}: {TOTAL} numbered slides, {len(app)} appendix slides")
