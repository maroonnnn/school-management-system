"""Adds click animations and slide transitions to a deck built by build_pptx_en_v2.js.

    python animate_pptx.py Defense_Presentation_EN_v2.pptx

Every shape whose name starts with "aN_" fades in on click N (all shapes of the same N together, in a quick
stagger). Every slide gets a soft fade transition. Static shapes are untouched. Runs in place; idempotent.
"""
import re
import shutil
import sys
import tempfile
import zipfile
from collections import defaultdict
from pathlib import Path

from lxml import etree

P = "http://schemas.openxmlformats.org/presentationml/2006/main"
NS = {"p": P, "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
STEP = re.compile(r"^a(\d+)_")


def effect(ctn_id, spid, node_type, delay):
    """One fade-in entrance for one shape."""
    return f"""
<p:par><p:cTn id="{ctn_id()}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="{node_type}">
  <p:stCondLst><p:cond delay="{delay}"/></p:stCondLst>
  <p:childTnLst>
    <p:set><p:cBhvr><p:cTn id="{ctn_id()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>
      <p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>
      <p:to><p:strVal val="visible"/></p:to></p:set>
    <p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{ctn_id()}" dur="450"/>
      <p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>
  </p:childTnLst></p:cTn></p:par>"""


def timing_xml(steps):
    n = [2]

    def ctn_id():
        n[0] += 1
        return n[0]

    clicks = []
    for step in sorted(steps):
        inner = "".join(effect(ctn_id, spid, "clickEffect" if i == 0 else "withEffect", min(i * 40, 400))
                        for i, spid in enumerate(steps[step]))
        clicks.append(f"""
<p:par><p:cTn id="{ctn_id()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>
  <p:par><p:cTn id="{ctn_id()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{inner}
  </p:childTnLst></p:cTn></p:par>
</p:childTnLst></p:cTn></p:par>""")
    return f"""<p:timing xmlns:p="{P}"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>
<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>{''.join(clicks)}
</p:childTnLst></p:cTn>
<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>
<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>
</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>"""


def process(xml: bytes) -> tuple[bytes, int]:
    root = etree.fromstring(xml)
    for old in root.findall("p:transition", NS) + root.findall("p:timing", NS):
        root.remove(old)
    steps = defaultdict(list)
    for c in root.iter(f"{{{P}}}cNvPr"):
        m = STEP.match(c.get("name", ""))
        if m:
            steps[int(m.group(1))].append(c.get("id"))
    anchor = root.find("p:clrMapOvr", NS)
    idx = list(root).index(anchor) + 1 if anchor is not None else 1
    trans = etree.fromstring(f'<p:transition xmlns:p="{P}" spd="med"><p:fade/></p:transition>')
    root.insert(idx, trans)
    if steps:
        root.insert(idx + 1, etree.fromstring(timing_xml(steps)))
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True), len(steps)


def main(path):
    src = Path(path)
    tmp = Path(tempfile.mkdtemp()) / src.name
    total = 0
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if re.fullmatch(r"ppt/slides/slide\d+\.xml", item.filename):
                data, k = process(data)
                total += k
            zout.writestr(item, data)
    shutil.move(str(tmp), src)
    print(f"animated {src.name}: {total} click steps")


if __name__ == "__main__":
    main(sys.argv[1])
