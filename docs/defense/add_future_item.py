"""Adds "Student attendance by face" as the 2nd item of the NEXT column on the slide "What we achieved — and what
comes next", in place (backup next to it), and re-spaces the five items. Its click animation follows the others.

    python add_future_item.py "<deck.pptx>" [...]
"""
import copy
import shutil
import sys
import zipfile
from pathlib import Path

from lxml import etree
from pptx import Presentation
from pptx.util import Emu

sys.path.insert(0, str(Path(__file__).resolve().parent))
import animate_pptx as A  # noqa: E402

ICON = Path(__file__).resolve().parent / "en_assets" / "icon_student_face.png"
TITLE, DESC = "Student attendance by face", "the same engine and liveness check, taken per lesson in the classroom"
TOP, GAP, TEXT_H = 2103120, 820000, 780000


def by_name(slide, name):
    return next(sh for sh in slide.shapes if sh.name == name)


def add(path: Path):
    shutil.copy2(path, path.with_name(path.stem + "_before_student_face.pptx"))
    prs = Presentation(str(path))
    idx, slide = next((i, s) for i, s in enumerate(prs.slides)
                      if any(sh.has_text_frame and "what comes next" in sh.text_frame.text for sh in s.shapes))
    if any(sh.has_text_frame and TITLE in sh.text_frame.text for sh in slide.shapes):
        print(path.name, "already has the item")
        return
    # shift the names a4..a6 -> a5..a7 (highest first), so the new item is click 4
    for n in (6, 5, 4):
        for suf in ("_i", "_i_i", "_t"):
            by_name(slide, f"a{n}{suf}").name = f"a{n + 1}{suf}"
    oval, pic, text = by_name(slide, "a3_i"), by_name(slide, "a3_i_i"), by_name(slide, "a3_t")
    d_oval, d_pic = oval.top - text.top, pic.top - text.top
    # new item: copies of the AI-agent oval and text, a new icon picture
    new_oval = copy.deepcopy(oval._element); text._element.addnext(new_oval)
    new_text = copy.deepcopy(text._element); new_oval.addnext(new_text)
    shapes = {sh._element: sh for sh in slide.shapes}
    o2, t2 = shapes[new_oval], shapes[new_text]
    o2.name, t2.name = "a4_i", "a4_t"
    runs = [r for p in t2.text_frame.paragraphs for r in p.runs]
    runs[0].text, runs[1].text = TITLE, DESC
    for r in runs[2:]:
        r.text = ""
    p2 = slide.shapes.add_picture(str(ICON), pic.left, pic.top, pic.width, pic.height)
    p2.name = "a4_i_i"
    new_text.addnext(p2._element)          # keep the icon above its circle
    # re-space the five items
    for k, n in enumerate(range(3, 8)):
        t = by_name(slide, f"a{n}_t")
        t.top, t.height = Emu(TOP + k * GAP), Emu(TEXT_H)
        by_name(slide, f"a{n}_i").top = Emu(TOP + k * GAP + d_oval)
        by_name(slide, f"a{n}_i_i").top = Emu(TOP + k * GAP + d_pic)
    part = slide.part.partname.lstrip("/")
    prs.save(str(path))
    # rebuild this slide's click animations from the shape names (the other slides are untouched)
    tmp = path.with_suffix(".tmp")
    with zipfile.ZipFile(path) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == part:
                data, n = A.process(data)
            zout.writestr(item, data)
    tmp.replace(path)
    print(f"{path.name}: slide {idx + 1} updated")


if __name__ == "__main__":
    for a in sys.argv[1:]:
        add(Path(a))
