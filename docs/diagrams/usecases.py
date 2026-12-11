"""
Draws the four use-case figures with a wide layout (Mermaid stacked every use case in one tall column, which made the text
tiny in the report). Each actor gets a panel: the actor on top, a vertical trunk, and the use cases in one or two staggered
rows, so every connector runs through a gap and nothing crosses an ellipse.

Usage:  python docs/diagrams/usecases.py        (writes out/fig_use_case_*.svg and .png; needs Google Chrome)
"""
import html
import math
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

GREEN, GREEN_DARK, FILL, LINE = "#0b3b2e", "#072a20", "#eaf3ee", "#4b6b5e"
OVAL_W, OVAL_H, STEP, ROW_GAP = 232, 86, 252, 112
FONT = "font-family:Arial,Helvetica,sans-serif"

# name -> list of panels (actor, use-case labels; "|" marks a line break)
FIGURES = {
    "fig_use_case_ministry": [
        ("Ministry administrator", [
            "Browse the directorates and|their aggregated indicators", "Create directorate accounts|with a job title", "Review and decide on|directorate requests",
            "Send circulars to the|directorates, track delivery", "View aggregated year results|(pass and fail rates)", "Export the central report|with filters (Excel, PDF)", "Configure system settings"]),
    ],
    "fig_use_case_directorate": [
        ("Director / deputy director", [
            "Create school accounts|(principal, deputy,|supervisor, teacher)", "Manage the schools and|open them (staff, attendance,|results: read only)", "Review school requests and|refer them to a department",
            "Send requests to|the ministry", "Forward circulars and|write to the schools", "Record the first baccalaureate|student of each school",
            "Approve or return the schools'|year results (promotion)", "View indicators, school ranking|and anomaly alerts", "Configure settings and|export reports"]),
        ("Head of a department", [
            "Handle the requests referred|to the department", "Planning: indicators, central|report and analytics", "Administrative affairs: teacher|and school reports"]),
    ],
    "fig_use_case_school_management": [
        ("School principal", [
            "Manage staff, students|and timetables", "Review attendance, approve|corrections, enter manual|attendance and outages", "Enrol faces and run|the attendance kiosk",
            "Approve monthly|teacher reports", "Review year results, record|exceptions, run the promotion", "Submit school requests and|write to the directorate", "Receive or return teachers'|question papers",
            "Delegate the deputy|to act in his place", "View school indicators|and anomaly alerts"]),
        ("Deputy principal", [
            "Manage students and|timetables", "Propose attendance|corrections", "View year results|(read only)", "Run the attendance kiosk",
            "Enter manual attendance|and outages, submit requests|(when delegated)"]),
    ],
    "fig_use_case_school_users": [
        ("Teacher", [
            "View own schedule,|quota and attendance", "Enter and submit|term results", "Send quiz and exam question|papers to the principal"]),
        ("Supervisor", ["Review and correct|term results"]),
    ],
}


def esc(t):
    return html.escape(t, quote=True)


def actor(cx, y, name):
    return (f'<g stroke="{GREEN}" stroke-width="2.4" fill="none"><circle cx="{cx}" cy="{y + 12}" r="12" fill="#fff"/>'
            f'<line x1="{cx}" y1="{y + 24}" x2="{cx}" y2="{y + 54}"/><line x1="{cx - 20}" y1="{y + 34}" x2="{cx + 20}" y2="{y + 34}"/>'
            f'<line x1="{cx}" y1="{y + 54}" x2="{cx - 15}" y2="{y + 76}"/><line x1="{cx}" y1="{y + 54}" x2="{cx + 15}" y2="{y + 76}"/></g>'
            f'<text x="{cx}" y="{y + 98}" text-anchor="middle" style="{FONT};font-size:17px;font-weight:700" fill="{GREEN_DARK}">{esc(name)}</text>')


def oval(cx, cy, label):
    lines = label.split("|")
    top = cy - (len(lines) - 1) * 9
    text = "".join(f'<tspan x="{cx}" y="{top + i * 18 + 5}">{esc(l)}</tspan>' for i, l in enumerate(lines))
    return (f'<ellipse cx="{cx}" cy="{cy}" rx="{OVAL_W / 2}" ry="{OVAL_H / 2}" fill="{FILL}" stroke="{GREEN}" stroke-width="1.8"/>'
            f'<text text-anchor="middle" style="{FONT};font-size:15px" fill="#102a22">{text}</text>')


def panel(x0, y0, width, name, labels):
    """Returns (svg, height). The panel is centred in `width`."""
    n = len(labels)
    rows = [labels] if n <= 4 else [labels[: math.ceil(n / 2)], labels[math.ceil(n / 2):]]
    per_row = len(rows[0])
    grid_w = per_row * STEP + (STEP / 2 if len(rows) > 1 else 0)
    gx = x0 + (width - grid_w) / 2
    cx = x0 + width / 2
    out = [actor(cx, y0, name)]
    bus_y = y0 + 128
    row_y = [bus_y + 24 + OVAL_H / 2 + r * ROW_GAP for r in range(len(rows))]
    centres = []
    for r, row in enumerate(rows):
        for i, label in enumerate(row):
            ox = gx + STEP / 2 + i * STEP + (STEP / 2 if r == 1 else 0)
            centres.append((ox, row_y[r], label, r))
    xs = [c[0] for c in centres]
    # trunk from the actor down to the bus, the bus, and one drop per use case (row 2 drops run through the gaps of row 1)
    out.append(f'<g stroke="{LINE}" stroke-width="2" fill="none"><line x1="{cx}" y1="{y0 + 106}" x2="{cx}" y2="{bus_y}"/>'
               f'<line x1="{min(xs + [cx])}" y1="{bus_y}" x2="{max(xs + [cx])}" y2="{bus_y}"/>')
    for ox, oy, _, _ in centres:
        out.append(f'<line x1="{ox}" y1="{bus_y}" x2="{ox}" y2="{oy - OVAL_H / 2}"/>')
    out.append("</g>")
    out.extend(oval(ox, oy, label) for ox, oy, label, _ in centres)
    height = row_y[-1] + OVAL_H / 2 + 22 - y0
    return "".join(out), height


def figure(name, panels):
    singles = [p for item in panels for p in (item if isinstance(item, list) else [item])]
    width = max((math.ceil(len(l) / 2) if len(l) > 4 else len(l)) * STEP + (STEP / 2 if len(l) > 4 else 0) + 60 for _, l in singles)
    width = max(width, 520)
    y, parts = 14, []
    for i, item in enumerate(panels):
        group = item if isinstance(item, list) else [item]
        h = 0
        for k, (actor_name, labels) in enumerate(group):
            w = width / len(group)
            svg, hh = panel(k * w, y, w, actor_name, labels)
            parts.append(svg)
            h = max(h, hh)
        y += h + 14
        if i < len(panels) - 1:
            parts.append(f'<line x1="30" y1="{y - 8}" x2="{width - 30}" y2="{y - 8}" stroke="#c9d6cf" stroke-width="1.5" stroke-dasharray="6 6"/>')
            y += 6
    total_h = y
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width:.0f}" height="{total_h:.0f}" viewBox="0 0 {width:.0f} {total_h:.0f}">'
           f'<rect width="100%" height="100%" fill="#fff"/>{"".join(parts)}</svg>')
    (OUT / f"{name}.svg").write_text(svg, encoding="utf-8")
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "p.html"
        page.write_text(f'<html><body style="margin:0;background:#fff">{svg}</body></html>', encoding="utf-8")
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
                        f"--screenshot={OUT / (name + '.png')}", f"--window-size={int(width) + 20},{int(total_h) + 20}",
                        "--force-device-scale-factor=2", "--default-background-color=ffffffff", page.as_uri()],
                       capture_output=True, timeout=120)
    print(f"{name}  {width:.0f}x{total_h:.0f}")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for n, p in FIGURES.items():
        figure(n, p)
