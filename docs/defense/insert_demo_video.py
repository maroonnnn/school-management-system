"""Embeds the demo video in place of the empty frame on the "See it working" slide (python-pptx; plays on click).
    python insert_demo_video.py <deck.pptx> [...]"""
import sys
from pathlib import Path
from pptx import Presentation

HERE = Path(__file__).resolve().parent
VIDEO = HERE.parent / "demo" / "v2" / "demo_v2.mp4"
POSTER = HERE / "en_assets" / "demo_poster.jpg"

for deck in sys.argv[1:]:
    prs = Presentation(deck)
    slide = next(s for s in prs.slides if any(sh.has_text_frame and sh.text_frame.text.strip() == "See it working" for sh in s.shapes))
    frame = next(sh for sh in slide.shapes if sh.name in ("VIDEO_PLACEHOLDER", "DEMO_VIDEO"))
    L, T, W, H = frame.left, frame.top, frame.width, frame.height
    inside = [sh for sh in slide.shapes if sh.left >= L - 9525 and sh.top >= T - 9525
              and sh.left + sh.width <= L + W + 9525 and sh.top + sh.height <= T + H + 9525]
    # an earlier video: drop its shape, its playback node in <p:timing> and its media relationships,
    # or the old file stays inside the deck and PowerPoint finds a timing node pointing at a missing shape
    R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
    old_ids = {str(sh.shape_id) for sh in inside}
    old_rids = {v for sh in inside for el in sh._element.iter() for k, v in el.attrib.items() if k.startswith(R)}
    for sh in inside:
        sh._element.getparent().remove(sh._element)
    for node in slide._element.xpath(".//p:timing//p:video | .//p:timing//p:audio"):
        if {t.get("spid") for t in node.xpath(".//p:spTgt")} & old_ids:
            node.getparent().remove(node)
    for tm in slide._element.xpath("./p:timing"):
        if not tm.xpath(".//p:childTnLst/*"):
            tm.getparent().remove(tm)
    v = slide.shapes.add_movie(str(VIDEO), L, T, W, H, poster_frame_image=str(POSTER), mime_type="video/mp4")
    v.name = "DEMO_VIDEO"
    used = {v for el in slide._element.iter() for k, v in el.attrib.items() if k.startswith(R)}
    for rid in old_rids - used:
        slide.part.drop_rel(rid) if hasattr(slide.part, "drop_rel") else slide.part.rels.pop(rid)
    for sh in slide.shapes:
        if sh.has_text_frame and sh.text_frame.text.startswith("Ministry") and "Teacher" in sh.text_frame.text:
            runs = [r for p in sh.text_frame.paragraphs for r in p.runs]
            runs[0].text = "Ministry → Directorate → Principal → Supervisor → Teacher"
            for r in runs[1:]:
                r.text = ""
    prs.save(deck)
    print(Path(deck).name, "— removed", [s.name for s in inside], "— video embedded")
