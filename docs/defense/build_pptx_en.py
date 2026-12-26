"""English defense deck (20 numbered slides + backup appendix), in the dark green / gold design of the v6 deck.

python docs/defense/build_pptx_en.py  ->  docs/defense/Defense_Presentation_EN.pptx
Needs python-pptx. Figures come from docs/diagrams/out and docs/report/screenshots; the demo video from
docs/defense/demo_short_EN.mp4.
"""
from pathlib import Path

from lxml import etree
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Pt

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / "docs" / "defense"
ASSETS = HERE / "en_assets"
FIG = ROOT / "docs" / "diagrams" / "out"
SHOT = ROOT / "docs" / "report" / "screenshots"
OUT = HERE / "Defense_Presentation_EN.pptx"

BG1, BG2 = "0E3A2E", "06221A"
GOLD, GOLD_DK, CREAM, CARD, MUTED = "D4B97A", "9E7E38", "F4F1E8", "0B2E24", "B9C4BC"
GREEN = "1F6B52"
FONT = "Segoe UI"
TOTAL = 20


def rgb(h):
    return RGBColor.from_string(h)


prs = Presentation()
prs.slide_width, prs.slide_height = Pt(960), Pt(540)
BLANK = prs.slide_layouts[6]


# ---------- primitives ----------
def background(slide):
    bg = slide.background._element
    cSld = bg.getparent() if bg.tag == qn("p:bg") else None
    s = slide._element.cSld
    for old in s.findall(qn("p:bg")):
        s.remove(old)
    xml = (f'<p:bg xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
           f'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:bgPr>'
           f'<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="{BG1}"/></a:gs>'
           f'<a:gs pos="100000"><a:srgbClr val="{BG2}"/></a:gs></a:gsLst><a:lin ang="0"/></a:gradFill>'
           f'<a:effectLst/></p:bgPr></p:bg>')
    s.insert(0, etree.fromstring(xml))


def alpha(shape_fill_or_line_color_parent, value):
    """Add <a:alpha> to the srgbClr inside a fill/line element."""
    clr = shape_fill_or_line_color_parent.find(".//" + qn("a:srgbClr"))
    if clr is not None:
        a = etree.SubElement(clr, qn("a:alpha"))
        a.set("val", str(int(value * 1000)))


def rect(slide, x, y, w, h, fill=None, line=None, shape=MSO_SHAPE.RECTANGLE, lw=1, fa=None, la=None, radius=None):
    sp = slide.shapes.add_shape(shape, Pt(x), Pt(y), Pt(w), Pt(h))
    if radius is not None and shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        sp.adjustments[0] = radius
    if fill:
        sp.fill.solid()
        sp.fill.fore_color.rgb = rgb(fill)
        if fa is not None:
            alpha(sp._element.spPr.find(qn("a:solidFill")), fa)
    else:
        sp.fill.background()
    if line:
        sp.line.color.rgb = rgb(line)
        sp.line.width = Pt(lw)
        if la is not None:
            alpha(sp._element.spPr.find(qn("a:ln")), la)
    else:
        sp.line.fill.background()
    sp.shadow.inherit = False
    return sp


def text(slide, x, y, w, h, runs, size=14, color=CREAM, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP,
         spacing=1.15, after=4, shape=None):
    """runs: str | list of paragraphs; a paragraph is str or list of (text, {opts}) tuples."""
    box = shape or slide.shapes.add_textbox(Pt(x), Pt(y), Pt(w), Pt(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    paras = runs if isinstance(runs, list) else [runs]
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = spacing
        p.space_after = Pt(after)
        parts = para if isinstance(para, list) else [(para, {})]
        for t, o in parts:
            r = p.add_run()
            r.text = t
            f = r.font
            f.name = FONT
            f.size = Pt(o.get("size", size))
            f.bold = o.get("bold", bold)
            f.italic = o.get("italic", False)
            f.color.rgb = rgb(o.get("color", color))
    return box


def picture(slide, path, x, y, w=None, h=None, frame=True):
    from PIL import Image
    iw, ih = Image.open(path).size
    if w and h:  # fit inside the box, centred
        s = min(w / iw, h / ih)
        pw, ph = iw * s, ih * s
        x, y, w, h = x + (w - pw) / 2, y + (h - ph) / 2, pw, ph
    elif w:
        h = w * ih / iw
    else:
        w = h * iw / ih
    if frame:
        rect(slide, x - 4, y - 4, w + 8, h + 8, fill="FFFFFF", shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.03)
    return slide.shapes.add_picture(str(path), Pt(x), Pt(y), Pt(w), Pt(h))


def notes(slide, body):
    slide.notes_slide.notes_text_frame.text = body


def chrome(slide, n, section, title):
    """Common frame: background, rings, logo, title, number badge and progress bar."""
    background(slide)
    rect(slide, 560, -100, 330, 330, line=GOLD, la=30, shape=MSO_SHAPE.OVAL, lw=0.85)
    rect(slide, 10, 352, 194, 194, line=GOLD, la=30, shape=MSO_SHAPE.OVAL, lw=0.75)
    slide.shapes.add_picture(str(ASSETS / "eagle_logo.png"), Pt(870), Pt(23), Pt(50), Pt(38.5))
    rect(slide, 41, 24, 4.3, 56, fill=GOLD_DK, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.5)
    text(slide, 56, 20, 600, 18, [[(f"{n:02d} / {TOTAL}", {"bold": True}), (f"   ·   {section}", {})]],
         size=10.5, color=GOLD_DK, bold=True)
    text(slide, 56, 38, 780, 40, title, size=26, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    rect(slide, 41, 89, 878, 0.9, fill=CARD, line=GOLD, lw=1)
    rect(slide, 0, 534, 960, 6, fill=GOLD, fa=15)
    rect(slide, 0, 534, 960 * n / TOTAL, 6, fill=GOLD)
    # large, always-visible slide number (top right, next to the logo)
    badge = rect(slide, 812, 28, 44, 44, fill=GOLD, shape=MSO_SHAPE.OVAL)
    text(slide, 0, 0, 0, 0, str(n), size=16, bold=True, color=BG2, align=PP_ALIGN.CENTER,
         anchor=MSO_ANCHOR.MIDDLE, shape=badge)


def card(slide, x, y, w, h, head=None, body=None, num=None, head_size=15, body_size=12, accent=GOLD):
    rect(slide, x, y, w, h, fill=CARD, fa=90, line=GOLD, la=45, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
    rect(slide, x + 14, y, w - 28, 3, fill=accent)
    ty = y + 14
    if num:
        text(slide, x + 16, ty, 60, 30, num, size=22, bold=True, color=GOLD_DK)
        ty += 34
    if head:
        text(slide, x + 16, ty, w - 32, 24, head, size=head_size, bold=True, color=GOLD)
        ty += head_size + 14
    if body:
        text(slide, x + 16, ty, w - 32, y + h - ty - 8, body, size=body_size, color=CREAM, spacing=1.2)


def bullets(items, size=13, mark="◆  ", color=CREAM, mark_color=GOLD):
    return [[(mark, {"color": mark_color, "size": size}), (t, {"size": size, "color": color})] if isinstance(t, str)
            else [(mark, {"color": mark_color, "size": size}), (t[0], {"bold": True, "color": GOLD, "size": size}),
                  (t[1], {"size": size, "color": color})] for t in items]


def new(n, section, title):
    s = prs.slides.add_slide(BLANK)
    chrome(s, n, section, title)
    return s


# ======================================================================
# 1  Title
s = prs.slides.add_slide(BLANK)
background(s)
rect(s, 230, 30, 500, 500, line=GOLD, la=25, shape=MSO_SHAPE.OVAL, lw=0.85)
rect(s, 30, 30, 40, 2, fill=GOLD)
rect(s, 30, 30, 2, 40, fill=GOLD)
rect(s, 890, 508, 40, 2, fill=GOLD)
rect(s, 928, 470, 2, 40, fill=GOLD)
pill = rect(s, 330, 22, 300, 24, line=GOLD, la=60, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.5)
text(s, 0, 0, 0, 0, "Syrian Arab Republic  ·  Ministry of Education", size=10, color=GOLD, shape=pill,
     align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
s.shapes.add_picture(str(ASSETS / "eagle_big.png"), Pt(390), Pt(62), Pt(180))
text(s, 60, 200, 840, 50, "Central School Management and Monitoring System", size=32, bold=True,
     align=PP_ALIGN.CENTER)
text(s, 60, 252, 840, 26, "A decision-support platform connecting the Ministry, directorates and schools",
     size=15, color=GOLD, align=PP_ALIGN.CENTER)
rect(s, 180, 300, 600, 90, fill=CARD, fa=70, line=GOLD, la=45, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.12)
text(s, 190, 312, 580, 24, [[("Presented by: ", {"color": GOLD}), ("Abdalrhman Boubes  ·  Lilas Desouki", {"bold": True})]],
     size=14, align=PP_ALIGN.CENTER)
text(s, 190, 345, 580, 34, "Supervised by: Dr. Mustafa Daqqaq and Eng. Fares Dadoush  ·  Graduation Project  ·  January 2027",
     size=11, color=MUTED, align=PP_ALIGN.CENTER)
notes(s, "[A + B — 0.5 min]\n(A) Good morning, members of the committee. I am Abdalrhman Boubes and my colleague is "
         "Lilas Desouki. We are happy to present our graduation project, the Central School Management and "
         "Monitoring System, supervised by Dr. Mustafa Daqqaq and Eng. Fares Dadoush.\n"
         "(B) It is one web system that links the three administrative levels of education in Syria — the Ministry, "
         "the directorates and the schools — so that decisions are based on live, trustworthy data.\n"
         "► Transition: Let us start with the plan of the talk.")

# 2  Outline
s = new(2, "Outline", "Presentation Outline")
items = [("01", "Introduction", "Problem, motivation, related work"),
         ("02", "Analysis", "Methodology, requirements, hierarchy, use cases"),
         ("03", "Design", "Architecture, class diagram, ERD"),
         ("04", "Implementation", "Face attendance, offline mode, timetable, priority, analytics"),
         ("05", "Testing & Results", "What we tested and what we found"),
         ("06", "Conclusion & Demo", "Future work, then a 4-minute demo")]
for i, (k, h, b) in enumerate(items):
    x, y = 41 + (i % 3) * 296, 112 + (i // 3) * 200
    card(s, x, y, 282, 184, head=h, body=b, num=k, head_size=17, body_size=12.5)
notes(s, "[A — 0.5 min]\n(A) Our talk tells one story: a real problem in Syrian education offices, how we analysed it, "
         "how we designed and built the solution, how we tested it, and what remains. We finish with a short demo "
         "of the running system, then your questions.\n► Transition: So, what is the problem?")

# 3  Problem
s = new(3, "Introduction", "The Problem and Our Motivation")
probs = [("01", "Scattered data", "Attendance, teaching load and requests live in separate papers and files — no single picture."),
         ("02", "Late information", "Figures reach the directorate and the Ministry weeks later, so decisions come too late."),
         ("03", "Hard to verify", "Manual attendance allows mistakes and manipulation and leaves no audit trail."),
         ("04", "No indicators", "No common measure to compare schools or to warn about unusual patterns.")]
for i, (k, h, b) in enumerate(probs):
    card(s, 41 + i * 222, 112, 208, 300, head=h, body=b, num=k, head_size=16, body_size=12.5)
text(s, 41, 430, 878, 50, [[("Goal:  ", {"bold": True, "color": GOLD}),
                            ("one trusted source of data, from the teacher's attendance up to the Ministry's indicators — "
                             "each level seeing only what it is responsible for.", {})]], size=15)
notes(s, "[A — 1 min]\n(A) Today schools are managed with paper and scattered spreadsheets. First, the data is scattered: "
         "nobody has one picture of attendance, teaching load and requests. Second, information is late: by the "
         "time a figure reaches the directorate and the Ministry, the moment to act has passed. Third, manual "
         "attendance is hard to verify and leaves no trail. Fourth, there are no shared indicators to compare "
         "schools or to notice unusual patterns.\nOur goal was one trusted source of data, from the teacher up to the "
         "Ministry, where every level sees exactly what it is responsible for.\n"
         "► Transition: What exactly did we build, and how is it different from existing systems?")

# 4  Overview + related work
s = new(4, "Introduction", "Project Overview and Related Work")
text(s, 41, 106, 330, 300, [[("What is the system?", {"bold": True, "color": GOLD, "size": 16})]] + bullets([
    "A central web platform: Ministry, directorates and schools on one database.",
    "Six roles; each user sees only their own scope — the Ministry sees numbers, not names.",
    "Face attendance, timetables and teaching load, requests and circulars, results and reports.",
    "Explained indicators and alerts — the decision always stays with a person."], size=12.5), size=12.5)
rows = [["System", "Attendance", "Timetable", "Scoped permissions", "Decision support"],
        ["PowerSchool (commercial)", "Staff enter codes", "Yes", "Not specified", "Reports"],
        ["Fedena / openSIS (open source)", "Manual", "Yes", "Role based", "Reports"],
        ["Our prototype", "Face + liveness, offline", "Automatic assistant", "Per level (Ministry → school)",
         "Priority, anomalies, need index"]]
tb = s.shapes.add_table(4, 5, Pt(390), Pt(110), Pt(530), Pt(220)).table
widths = [140, 100, 90, 100, 100]
for j, w in enumerate(widths):
    tb.columns[j].width = Pt(w)
for i, row in enumerate(rows):
    for j, v in enumerate(row):
        c = tb.cell(i, j)
        c.fill.solid()
        c.fill.fore_color.rgb = rgb(GREEN if i == 0 else (GOLD_DK if i == 3 else CARD))
        text(s, 0, 0, 0, 0, v, size=10.5, bold=(i == 0 or j == 0), color=CREAM, shape=c)
        c.margin_left = c.margin_right = Pt(5)
text(s, 390, 345, 530, 60, "Comparison based on the products' public documentation (not hands-on testing). "
     "Our added value is linking attendance events to the approved timetable and explaining every conclusion.",
     size=11, color=MUTED)
notes(s, "[A — 1 min]\n(A) The system is one web platform with one database for the Ministry, the directorates and "
         "the schools. There are six roles and strict scopes: a teacher sees only themselves, a principal sees "
         "the school, a directorate sees its schools, and the Ministry sees aggregated numbers only.\n"
         "We reviewed PowerSchool and the open-source Fedena and openSIS from their documentation. They manage "
         "students, timetables and reports well, but attendance is entered manually and they offer reports rather "
         "than decision support. Our added value is that attendance events are linked to the approved timetable, "
         "and every conclusion — a day's status, a request's priority, an alert — comes with its reason.\n"
         "► Transition: How did we organise the work?")

# 5  Methodology
s = new(5, "Analysis", "Development Methodology")
text(s, 41, 104, 878, 30, "Iterative and incremental: four one-week cycles; each passes through four stages and ends "
     "with a working, reviewed part of the system.", size=14)
for i, st in enumerate(["Analysis", "Design", "Implementation", "Testing"]):
    b = rect(s, 41 + i * 222, 146, 190, 36, fill=GREEN, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.5)
    text(s, 0, 0, 0, 0, st, size=13, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, shape=b)
    if i < 3:
        a = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Pt(237 + i * 222), Pt(156), Pt(22), Pt(16))
        a.fill.solid(); a.fill.fore_color.rgb = rgb(GOLD); a.line.fill.background()
cyc = [("Cycle 1 — Foundation", "Accounts, roles, scopes, schools, staff and students."),
       ("Cycle 2 — Working time", "Timetables, daily attendance, corrections, teaching load."),
       ("Cycle 3 — Transactions", "Face recognition, offline capture, requests, circulars."),
       ("Cycle 4 — Review", "Reports, timetable assistant, promotion, indicators and alerts.")]
for i, (h, b) in enumerate(cyc):
    card(s, 41 + i * 222, 205, 208, 170, head=h, body=b, num=str(i + 1), head_size=13.5, body_size=12)
text(s, 41, 395, 878, 70, [[("Why? ", {"bold": True, "color": GOLD}),
                            ("Requirements changed during the work — permanent vs. contract teachers changed the "
                             "teaching-load rules, and moving account creation to the directorate changed the account "
                             "workflow. Short cycles let us absorb these changes and our supervisors' feedback.", {})]],
     size=12.5)
notes(s, "[B — 1 min]\n(B) We used an iterative, incremental methodology. Instead of finishing all the analysis, then all "
         "the design, then all the code, we built the system in four one-week cycles. Each cycle took a group of "
         "requirements through analysis, design, implementation and testing, and ended with something that works.\n"
         "Cycle one built the foundation: accounts, roles and data. Cycle two connected the timetable with daily "
         "attendance and teaching load. Cycle three added face recognition, offline mode, requests and circulars. "
         "Cycle four added reports, the timetable assistant, promotion and the indicators.\n"
         "We chose it because the requirements really changed while we worked, and short cycles let us absorb that.\n"
         "► Transition: Here are the requirements that came out of the analysis.")

# 6  Requirements
s = new(6, "Analysis", "Key Functional and Non-functional Requirements")
text(s, 41, 104, 360, 22, "Functional — what the system does", size=15, bold=True, color=GOLD)
text(s, 41, 132, 360, 360, bullets([
    "Face attendance with a liveness check",
    "Automatic daily status with a written reason",
    "Weekly teaching load and timetables",
    "Automatic timetable assistant",
    "School / directorate requests with a full life cycle and priority",
    "Circulars with open and acknowledge tracking",
    "Term results, end-of-year promotion with directorate approval",
    "Reports (Excel / PDF) and an indicators dashboard"], size=12.5), size=12.5)
text(s, 420, 104, 500, 22, "Non-functional — and how we achieved it", size=15, bold=True, color=GOLD)
nfr = [["Quality", "How we achieved it"],
       ["Security", "6 roles, scope checks on every API call, 30-min session, login lock after 5 failures"],
       ["Privacy", "No face images stored — only an AES-256-GCM encrypted vector; every personal view is audited"],
       ["Integrity", "Raw attendance events cannot be edited or deleted (database triggers)"],
       ["Availability", "Offline kiosk: signed challenges for 72 h, local encrypted queue, sync when online"],
       ["Explainability", "Every status, priority and alert carries its reason in numbers"],
       ["Consistency", "Dashboard and exported report use the same functions → same numbers"]]
tb = s.shapes.add_table(len(nfr), 2, Pt(420), Pt(132), Pt(500), Pt(330)).table
tb.columns[0].width, tb.columns[1].width = Pt(110), Pt(390)
for i, row in enumerate(nfr):
    for j, v in enumerate(row):
        c = tb.cell(i, j)
        c.fill.solid()
        c.fill.fore_color.rgb = rgb(GREEN if i == 0 else CARD)
        text(s, 0, 0, 0, 0, v, size=11, bold=(i == 0 or j == 0), color=GOLD if (j == 0 and i) else CREAM, shape=c)
        c.margin_left = c.margin_right = Pt(6)
notes(s, "[A — 1.5 min]\n(A) These are the most important requirements; the full list is in the report.\n"
         "Functionally, the system records attendance by face with a liveness check, classifies each day "
         "automatically with a reason, computes teaching load, generates timetables, manages requests with "
         "priorities, circulars, results, promotion and reports.\n"
         "For each non-functional requirement we can say how it is achieved. Security: six roles, and the scope is "
         "checked on every API call, not only in the interface. Privacy: we never store face images, only an "
         "encrypted vector. Integrity: raw attendance events are protected by database triggers. Availability: if "
         "the internet is cut, the attendance device keeps working and syncs later. Explainability and consistency: "
         "the dashboard and the exported report are computed by the same functions.\n"
         "► Transition: The most important design idea is the hierarchy — who sends what to whom.")

# 7  Hierarchy
s = new(7, "Analysis", "Hierarchy, Roles and Data Flow")
levels = [(108, 82, "MINISTRY", ["Ministry admin"]),
          (230, 93, "DIRECTORATE", ["Director & deputy", "Department heads"]),
          (363, 136, "SCHOOL", ["Principal", "Supervisor", "Teacher", "Deputy*"])]
for y, h, name, roles in levels:
    rect(s, 41, y, 525, h, line=GOLD, la=60, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
    text(s, 55, y + 6, 300, 22, name, size=13, bold=True, color=GOLD)
    wbox = 118 if len(roles) > 2 else 150
    for k, r in enumerate(roles):
        b = rect(s, 55 + k * (wbox + 9), y + 34, wbox, 34, fill=GREEN if k else GOLD_DK,
                 shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.3)
        text(s, 0, 0, 0, 0, r, size=11.5, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, shape=b)
text(s, 55, 446, 500, 50, [[("Teacher → Supervisor: ", {"bold": True, "color": GOLD}), ("term results   ", {}),
                           ("Teacher → Principal: ", {"bold": True, "color": GOLD}), ("confidential exam papers", {})],
                          [("* the deputy acts only with the principal's delegation", {"color": MUTED, "size": 10})]],
     size=11)
for y, up, down in [(194, "Directorate requests · aggregated indicators", "Circulars"),
                    (327, "School requests · year results", "Circulars")]:
    a = s.shapes.add_shape(MSO_SHAPE.UP_ARROW, Pt(70), Pt(y), Pt(24), Pt(32))
    a.fill.solid(); a.fill.fore_color.rgb = rgb(GOLD); a.line.fill.background()
    text(s, 100, y + 6, 300, 22, up, size=11, color=GOLD)
    a = s.shapes.add_shape(MSO_SHAPE.DOWN_ARROW, Pt(470), Pt(y), Pt(24), Pt(32))
    a.fill.solid(); a.fill.fore_color.rgb = rgb(CREAM); a.line.fill.background()
    text(s, 500, y + 6, 70, 22, down, size=11, color=CREAM)
for i, (h, b) in enumerate([
        ("The Ministry sees", "Aggregated indicators per directorate; decides directorate requests and issues circulars. "
                              "No individual names, no alert lists or school ranking."),
        ("The directorate sees", "Only its own schools: requests, indicators, alerts; approves year results. "
                                 "A department head sees only requests routed to their department."),
        ("The school", "The principal sees the whole school; the supervisor reviews results; the teacher sees only "
                       "their own timetable, load and attendance.")]):
    card(s, 590, 108 + i * 133, 330, 124, head=h, body=b, head_size=13.5, body_size=11)
notes(s, "[A — 1.5 min] — THE KEY SLIDE\n(A) This is the most important idea of the system. It has three levels. Data "
         "flows up, decisions and circulars flow down, and nobody skips a level.\nA teacher never sends anything to "
         "the directorate or the Ministry. The teacher submits term results to the supervisor, who reviews and "
         "corrects them with a recorded reason, and sends confidential exam papers only to the principal. The "
         "principal sends the school's requests and year results to the directorate. The directorate approves the "
         "year results and sends its own requests and aggregated indicators to the Ministry.\n"
         "Permissions follow the same hierarchy: the Ministry sees numbers but no names, the directorate sees only "
         "its schools, a department head sees only the requests routed to their department, and the teacher sees "
         "only themselves. This is enforced on the server for every request.\n"
         "► Transition: The use case diagram shows the same roles and what each can do.")

# 8  Use cases
s = new(8, "Analysis", "Use Case Diagram")
picture(s, FIG / "fig_use_case_school_management.png", 41, 106, 600, 410)
card(s, 662, 106, 258, 410, head="Main actors", body=bullets([
    ("Ministry: ", "indicators, directorate accounts, circulars, directorate requests"),
    ("Directorate: ", "school accounts, request review & routing, approve promotion"),
    ("Principal: ", "staff, timetable, attendance, face enrolment, promotion"),
    ("Supervisor: ", "reviews and corrects term results"),
    ("Teacher: ", "own timetable, load, attendance; submits results")], size=11.5), head_size=14)
notes(s, "[B — 1 min]\n(B) This use case diagram shows the school-level management. On the left, the principal manages "
         "staff, timetables, attendance, face enrolment and promotion; the supervisor reviews results; the teacher "
         "only views their own data and submits results. The use cases of the Ministry and the directorate are in "
         "the appendix if you would like to see them.\n► Transition: Now, how is the system built?")

# 9  Architecture
s = new(9, "Design", "System Architecture")
picture(s, FIG / "fig_architecture.png", 41, 106, 560, 410)
card(s, 622, 106, 298, 410, head="Layers", body=bullets([
    ("Frontend: ", "React 19 + TypeScript + Vite, bilingual-ready, installable PWA kiosk"),
    ("Backend: ", "Node.js + Express 5 JSON API; JWT, role and scope checks on every route"),
    ("Database: ", "PostgreSQL, 50 tables; critical rules enforced by triggers"),
    ("Face service: ", "isolated Python + OpenCV (YuNet + SFace); or face-api inside the browser"),
    ("Deployment: ", "public HTTPS link (Cloudflare) — works on a phone")], size=11.5), head_size=14)
notes(s, "[A — 1 min]\n(A) The architecture has three main layers. The frontend is React with TypeScript. The backend is "
         "Node.js with Express, and every route checks the token, the role and the scope. The database is "
         "PostgreSQL with 50 tables, and the critical rules — like 'raw attendance cannot be edited' — are "
         "enforced by triggers inside the database itself.\nFace recognition runs in a separate Python service with "
         "OpenCV, so it can be replaced or scaled without touching the main server. In the cloud deployment the "
         "face vector can also be computed inside the browser, so no image ever leaves the device.\n"
         "► Transition: Inside the backend, these are the main classes.")

# 10  Class diagram
s = new(10, "Design", "Class Diagram")
picture(s, FIG / "fig_class_diagram.png", 41, 104, 440, 418)
card(s, 502, 106, 418, 410, head="Reading the diagram", body=bullets([
    ("EmployeeAssignment ", "is the hub: an employee works at a school through it, and teaching, timetables and "
                            "attendance all hang on it."),
    ("TeacherProfile ", "decides the required load: permanent (19–22 by years of service) or contract hours."),
    ("AttendanceEvent ", "is raw and immutable; a correction is a separate, approved object."),
    ("SchoolRequest.priority() ", "is computed on display, never stored."),
    ("ResultSheet ", "and PromotionDecision follow submit → review → approve.")], size=11.5), head_size=14)
notes(s, "[B — 1 min]\n(B) The class diagram shows the main domain classes. The key class is EmployeeAssignment: it links "
         "an employee to a school, and a contract teacher can have more than one at the same time. Teaching "
         "assignments, timetable periods and attendance events all depend on it.\nAn attendance event is raw and "
         "can never change; if something is wrong, a separate correction is proposed and approved by someone else. "
         "A request's priority is a method computed when it is displayed, not a stored value, so it always reflects "
         "the current situation.\n► Transition: The same structure, as tables, is the ERD.")

# 11  ERD
s = new(11, "Design", "Entity-Relationship Diagram (core tables)")
picture(s, FIG / "fig_core_erd.png", 41, 104, 640, 418)
card(s, 700, 106, 220, 410, head="Database", body=bullets([
    "50 tables, 110 foreign keys, 7 groups",
    "Core shown here: organisation, staff, classes, timetables, attendance, requests, results",
    "Rules in triggers: immutable events, one active assignment per school, no teacher in two places",
    "Full ERD (9 parts) in the appendix"], size=11.5), head_size=14)
notes(s, "[A — 1 min]\n(A) The database has 50 tables and 110 foreign keys. Here we show the core: the organisation "
         "hierarchy from ministries to schools, staff and their assignments, classes and students, teaching "
         "assignments and timetables, attendance events, requests and results.\nImportant rules live in the "
         "database, not only in code: raw events cannot be changed, an employee has one active assignment per "
         "school, and a teacher cannot be in two lessons at the same time, even across schools.\n"
         "► Transition: Now the implementation, starting with the hardest flow: face attendance.")

# 12  Face
s = new(12, "Implementation", "Face Attendance and Liveness")
picture(s, FIG / "fig_face_sequence.png", 41, 104, 540, 418)
card(s, 600, 106, 320, 410, head="How it works", body=bullets([
    "The server issues a random challenge: turn right then left — signed, valid 90 s.",
    "11 frames → one face only, liveness, same person in all frames.",
    "128-value vector; images are discarded immediately.",
    "Vector encrypted with AES-256-GCM; compared only with staff of the same school.",
    "Check-in / check-out decided automatically from the last event of the day.",
    ("Threshold: ", "proposed by class-balanced Otsu on labelled scores, with FAR / FRR; a person applies it.")],
    size=11.5), head_size=14)
notes(s, "[A — 1.5 min]\n(A) This sequence diagram is the attendance flow. The employee stands in front of the school "
         "device. The device asks the server for a challenge: two random head turns, signed and valid for 90 "
         "seconds. The device captures eleven frames; the face service checks there is exactly one face, that the "
         "head really turned — so a printed photo fails — and that it is the same person in all frames. It returns "
         "only a 128-number vector and the images are destroyed.\nThe stored vectors are encrypted with AES-256, and "
         "the comparison is only against the staff of the same school.\nThe threshold is no longer a number we chose: "
         "the system collects similarity scores for the same person and for different people — including rejected "
         "attempts that the principal confirms or denies — and applies Otsu's method, balanced so the small group "
         "of impostor scores counts as much as the large genuine group. It shows the false accept and false reject "
         "rates, and a person applies it. On our demo data Otsu gives 0.41, very close to the 0.42 we started with."
         "\n► Transition: And if the internet is cut?")

# 13  Offline
s = new(13, "Implementation", "Working Offline")
picture(s, FIG / "fig_offline_sync.png", 41, 104, 520, 418)
card(s, 582, 106, 338, 410, head="Attendance continues without internet", body=bullets([
    "While online, the kiosk downloads 150 signed one-time challenges (valid 72 h).",
    "Offline: capture + liveness on the device; only the encrypted vector is queued locally.",
    "Back online: events are sent in time order with a unique client id.",
    "The server checks signature, one-time nonce, time window and clock drift (> 10 min → review), then matches.",
    "Doubtful captures go to the principal's review queue; deleted after 7 days."], size=11.5), head_size=14)
notes(s, "[A — 1 min]\n(A) Internet cuts are a real problem in Syria. The kiosk is a progressive web app. While online it "
         "downloads a bundle of signed, one-time challenges valid for 72 hours. When the connection drops it keeps "
         "capturing: liveness runs on the device and only an encrypted vector is stored locally — no images. When "
         "the connection returns, the events are synced in order. The server verifies the signature, that the "
         "challenge was not reused, the time window and the clock drift, and only then matches the face. Anything "
         "doubtful goes to the principal for review. This is how we achieve the availability requirement.\n"
         "► Transition: The second big piece of work is the timetable.")

# 14  Timetable
s = new(14, "Implementation", "Automatic Timetable Assistant")
picture(s, SHOT / "21_timetable_assistant_crop.png", 41, 104, 440, 418)
card(s, 502, 106, 418, 410, head="Constraint optimisation", body=bullets([
    ("Hard constraints: ", "a teacher in one class at a time (even across schools), one lesson per class slot, "
                           "teacher unavailable days, executed lessons never move."),
    ("Cost: ", "C = 4H + 0.6L + 8G + 30R — heavy subjects early, light ones late, few teacher gaps, no subject "
               "repeated in a day."),
    ("Search: ", "hardest lesson first → cheapest slot → eviction depth 2 → 2,500 local-search moves, fixed seed."),
    ("Result (school 1): ", "179 lessons placed, cost 2,461 → 746, teacher gaps 61 → 27."),
    ("Safety: ", "a draft only — nothing changes until the principal approves.")], size=11.5), head_size=14)
notes(s, "[B — 1.5 min]\n(B) Building a weekly timetable by hand takes days. The assistant proposes one in seconds. Hard "
         "constraints are never broken: a teacher cannot be in two classes at the same time, even in two schools; "
         "each class has one lesson per slot; we respect days when a teacher is unavailable; and lessons already "
         "executed never move. Among valid timetables we minimise a cost: heavy subjects such as maths and Arabic "
         "early in the day, few gaps for teachers, and no subject twice a day.\nThe search places the hardest "
         "lesson first, then improves the result with local search with a fixed seed, so the same input always "
         "gives the same timetable. On school one it placed all 179 lessons and reduced teacher gaps from 61 to 27. "
         "It is only a draft until the principal approves it.\n► Transition: Next, how the directorate decides "
         "which request to handle first.")

# 15  Priority
s = new(15, "Implementation", "Request Prioritisation")
picture(s, FIG / "fig_request_priority.png", 41, 104, 420, 418)
card(s, 482, 106, 438, 410, head="An explained score, recomputed on display", body=bullets([
    "Six factors normalised to 0–1 with weights from the settings:",
    ("Severity ", "1–5, set by the school"), ("Affected students ", "share of the school"),
    ("Waiting time ", "up to twice the overdue threshold (7 days)"),
    ("School fragility ", "possible absences + open requests"),
    ("Repetition ", "same type within 180 days"),
    ("Grade importance ", "grade 12 (baccalaureate) highest — added after supervisor feedback"),
    "Every score comes with a written explanation; the directorate still decides."], size=11.5), head_size=14)
notes(s, "[B — 1 min]\n(B) A directorate receives dozens of requests. Which first? We compute a priority from six "
         "factors: severity, the share of affected students, waiting time, how fragile the school is, whether the "
         "same problem repeats, and the importance of the affected grade. The last factor came from our "
         "supervisor: a request about 100 baccalaureate students should come before one about 300 tenth-grade "
         "students. The score is recomputed every time it is shown, and it always comes with a sentence explaining "
         "why. The person still decides.\n► Transition: The same principle — numbers with reasons — is behind our "
         "analytics.")

# 16  Analytics
s = new(16, "Implementation", "Analytics and Attendance Anomaly Alerts")
picture(s, FIG / "fig_anomaly_pipeline.png", 41, 104, 420, 418)
card(s, 482, 106, 438, 410, head="Statistics on operational data — not AI", body=bullets([
    ("1. Fetch (SQL): ", "raw events, timetable, leaves, outages, approved corrections — last 7 weeks."),
    ("2. Classify each day: ", "present, late, early leave, incomplete, possible absence…"),
    ("3. Detect patterns: ", "≥ 3 consecutive absent days; school absence Z-score > 2 for 2 weeks vs the previous 4; "
                             "lateness concentrated on one weekday (≥ 75 %); ≥ 3 incomplete days in 4 weeks."),
    "Each alert shows its evidence and dates; computed on display, nothing automatic.",
    ("Evaluation: ", "32 labelled cases → precision 80 %, recall 75 %."),
    "School performance & need index for directorate comparison."], size=11.5), head_size=14)
notes(s, "[B — 1.5 min]\n(B) We call this analytics, not AI. Detection is not a simple database select. First SQL fetches "
         "the raw events and the context for the last seven weeks. Second, every employee-day is classified. "
         "Third, a pure function applies statistical rules: three or more consecutive absent days for a teacher; a "
         "school whose weekly absence has a Z-score above two for two weeks compared with the four weeks before; "
         "lateness concentrated on one weekday; and repeated incomplete days. Every alert shows the numbers and "
         "the dates behind it. On 32 labelled cases we reached 80 percent precision and 75 percent recall.\n"
         "► Transition: How did we test all this?")

# 17  Testing & results
s = new(17, "Testing", "Testing and Results")
for i, (num, lab) in enumerate([("94", "unit tests, all passing"), ("212", "API integration checks"),
                                ("24", "database checks"), ("80 %", "anomaly precision (recall 75 %)")]):
    x = 41 + i * 222
    rect(s, x, 106, 208, 86, fill=CARD, fa=90, line=GOLD, la=45, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.08)
    text(s, x, 112, 208, 44, num, size=30, bold=True, color=GOLD, align=PP_ALIGN.CENTER)
    text(s, x + 6, 158, 196, 30, lab, size=11.5, align=PP_ALIGN.CENTER)
cd = CategoryChartData()
cd.categories = ["Face crypto", "Timetable", "Performance", "Promotion", "Liveness", "Otsu threshold", "Anomalies",
                 "Priority", "Day classifier"]
cd.add_series("Unit tests", (4, 7, 7, 10, 10, 12, 13, 13, 18))
ch = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Pt(41), Pt(206), Pt(420), Pt(300), cd).chart
ch.has_legend = False
plot = ch.plots[0]
plot.gap_width = 60
plot.has_data_labels = True
plot.data_labels.font.size, plot.data_labels.font.color.rgb = Pt(10), rgb(CREAM)
plot.data_labels.position = XL_LABEL_POSITION.OUTSIDE_END
plot.series[0].format.fill.solid()
plot.series[0].format.fill.fore_color.rgb = rgb(GOLD)
for ax in (ch.category_axis, ch.value_axis):
    ax.tick_labels.font.size, ax.tick_labels.font.color.rgb = Pt(10), rgb(CREAM)
    ax.format.line.color.rgb = rgb(GOLD_DK)
ch.value_axis.has_major_gridlines = False
ch.has_title = True
ch.chart_title.text_frame.text = "Unit tests per component (94)"
ch.chart_title.text_frame.paragraphs[0].runs[0].font.size = Pt(12)
ch.chart_title.text_frame.paragraphs[0].runs[0].font.color.rgb = rgb(GOLD)
card(s, 482, 206, 438, 300, head="What we tested", body=bullets([
    ("Unit: ", "algorithms are pure functions — Node test runner + Python unittest; 90.5 % line coverage."),
    ("API: ", "212 HTTP checks on isolated databases, incl. 110 permission checks (who may see what)."),
    ("Database: ", "24 direct checks of triggers and constraints."),
    ("UI: ", "4 automated Playwright tasks; generated data: 8 schools, 142 staff, 1,200 students."),
    ("Honest limits: ", "face tested on a phone camera only; no field trial or usability study yet.")],
    size=11.5), head_size=14)
notes(s, "[A — 1 min]\n(A) Because the algorithms are pure functions, we could test them in isolation: 94 unit tests, "
         "all passing, with 90 percent line coverage. Then 212 integration checks through the API, 110 of which "
         "check permissions — for example that a principal cannot open another school's teacher, or that the "
         "Ministry never receives names. And 24 checks directly on the database rules. The anomaly detector "
         "reached 80 percent precision on labelled cases.\nWe are also clear about the limits: the data is "
         "generated, the face module was tried with a phone camera but not calibrated, and there is no field trial "
         "yet.\n► Transition: So what did we achieve, and what comes next?")

# 18  Conclusion
s = new(18, "Conclusion", "Conclusion and Future Work")
card(s, 41, 106, 430, 400, head="What we achieved", body=bullets([
    "One hierarchical system: Ministry → directorate → school, six roles with isolated scopes and an audit log",
    "Attendance by face (online and offline), timetables, teaching load, requests, circulars, results, promotion",
    "Explained indicators and alerts — decision support, not automatic decisions",
    "6 of 17 objectives fully met, 9 partly — evidence: 94 + 212 + 24 checks"], size=12.5), head_size=16)
card(s, 490, 106, 430, 400, head="Future work", body=bullets([
    ("AI agent: ", "learns recurring anomalies (e.g. always late on Mondays) and suggests their likely cause"),
    ("Field calibration: ", "run the Otsu calibration on real enrolments and reviewed attempts"),
    ("Full English interface ", "(language switch, LTR)"),
    ("Field pilot ", "in real schools + usability study"),
    ("Production deployment ", "with containers, backup and restore tests")], size=12.5), head_size=16,
     accent=GREEN)
notes(s, "[A + B — 1 min]\n(A) To summarise: one hierarchical system that connects the Ministry, the directorates and the "
         "schools, with six roles, isolated scopes and an audit log. It covers attendance by face even offline, "
         "timetables and teaching load, requests, circulars, results and promotion, with explained indicators.\n"
         "(B) Next, we would like to add an intelligent agent that learns recurring anomalies — for example a "
         "teacher who is always late on Mondays — and suggests the likely cause; run the Otsu "
         "calibration on real enrolments; finish the English interface; and run a pilot in real schools.\n"
         "► Transition: Let us now show you the system itself.")

# 19  Demo
s = new(19, "Demo", "Live Demo (4 minutes)")
mv = s.shapes.add_movie(str(HERE / "demo_short_EN.mp4"), Pt(41), Pt(104), Pt(640), Pt(360),
                        poster_frame_image=str(ASSETS / "demo_poster.png"), mime_type="video/mp4")
text(s, 41, 470, 640, 40, "Order follows the hierarchy: Ministry → Directorate → Department head → Principal (face "
     "kiosk, timetable assistant, promotion) → Teacher", size=11, color=MUTED)
rect(s, 708, 104, 212, 212, fill="FFFFFF", shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
s.shapes.add_picture(str(ASSETS / "qr.png"), Pt(716), Pt(112), Pt(196), Pt(196))
text(s, 700, 326, 228, 70, [[("Scan to try it on your phone", {"bold": True, "color": GOLD})],
                           [("school-management-system.moe-sy.workers.dev", {"size": 10})],
                           [("Demo accounts · generated data", {"size": 10, "color": MUTED})]],
     size=13, align=PP_ALIGN.CENTER)
notes(s, "[B — 4 min, video plays inside the slide]\nNarrate while the video plays — do not read everything:\n"
         "0:00 Ministry: aggregated indicators per directorate, no names.\n"
         "0:40 Directorate: dashboard, analytics alerts with their evidence, requests sorted by priority with the "
         "explanation, routing to a department; the department head sees only routed requests.\n"
         "2:00 Principal: attendance of the day, the face kiosk with liveness, the timetable assistant generating "
         "and approving a draft, end-of-year promotion.\n"
         "3:30 Teacher: own timetable, load and attendance only.\nThe committee can scan the QR code to try the "
         "system from their phones.\n► Transition: Thank you — we are happy to take your questions.")

# 20  Thank you
s = prs.slides.add_slide(BLANK)
background(s)
rect(s, 330, 40, 300, 300, line=GOLD, la=30, shape=MSO_SHAPE.OVAL, lw=0.85)
s.shapes.add_picture(str(ASSETS / "eagle_big.png"), Pt(380), Pt(90), Pt(200))
text(s, 60, 290, 840, 60, "Thank you for listening", size=36, bold=True, align=PP_ALIGN.CENTER)
rect(s, 430, 352, 100, 2, fill=GOLD)
text(s, 60, 364, 840, 30, "We welcome your questions", size=18, color=GOLD, align=PP_ALIGN.CENTER)
text(s, 60, 486, 840, 20, "Central School Management and Monitoring System  ·  Graduation Project  ·  January 2027",
     size=10, color=MUTED, align=PP_ALIGN.CENTER)
rect(s, 0, 534, 960, 6, fill=GOLD)
badge = rect(s, 892, 488, 40, 40, fill=GOLD, shape=MSO_SHAPE.OVAL)
text(s, 0, 0, 0, 0, "20", size=16, bold=True, color=BG2, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, shape=badge)
notes(s, "[A + B]\nThank the committee. Answers to likely questions are in Committee_QA and the appendix slides.")

# ---------- Appendix (backup, not counted) ----------
appendix = [("Use Cases — Ministry", FIG / "fig_use_case_ministry.png"),
            ("Use Cases — Directorate", FIG / "fig_use_case_directorate.png"),
            ("Use Cases — School Users", FIG / "fig_use_case_school_users.png"),
            ("Promotion Workflow", FIG / "fig_promotion_workflow.png"),
            ("Request States", FIG / "fig_request_states.png"),
            ("Daily Attendance Classification", FIG / "fig_day_classification.png"),
            ("School Performance and Need Index", FIG / "fig_performance_index.png")]
appendix += [(f"ERD {i} — {n}", FIG / f"erd_{i}_{f}.png") for i, n, f in [
    (1, "Organisation", "organisation"), (2, "Staff", "staff"), (3, "Classes and Students", "classes_students"),
    (4, "Teaching and Timetables", "teaching_timetables"), (5, "Attendance", "attendance"),
    (6, "Leave, Lessons, Reports", "leave_lessons_reports"), (7, "Requests", "requests"),
    (8, "Messages and Notifications", "messages_notifications"), (9, "Results and Audit", "results_audit")]]
for k, (title, img) in enumerate(appendix, 1):
    s = prs.slides.add_slide(BLANK)
    background(s)
    s.shapes.add_picture(str(ASSETS / "eagle_logo.png"), Pt(870), Pt(23), Pt(50), Pt(38.5))
    rect(s, 41, 24, 4.3, 56, fill=GOLD_DK, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.5)
    text(s, 56, 20, 600, 18, f"Appendix {chr(64 + k) if k <= 26 else k}  ·  backup", size=10.5, color=GOLD_DK, bold=True)
    text(s, 56, 38, 780, 40, title, size=24, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    rect(s, 41, 89, 878, 0.9, fill=CARD, line=GOLD, lw=1)
    picture(s, img, 41, 104, 878, 418)

prs.save(OUT)
print("saved", OUT, len(prs.slides), "slides")
