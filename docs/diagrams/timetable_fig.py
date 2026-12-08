"""Draws fig_timetable_generator (a 3-row flowchart that Mermaid lays out too tall): python docs/diagrams/timetable_fig.py"""
import os, subprocess, tempfile
from pathlib import Path
OUT = Path(__file__).parent / "out"
CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
W, H, GX, GY, X0, Y0 = 250, 92, 70, 70, 20, 20
rows = [
    ["Mode chosen: whole school, missing lessons or chosen teachers", "Load school data, busy slots at other schools, teacher days off", "Keep fixed: lessons outside the mode and executed lessons"],
    ["Local search with a fixed seed (swap and move inside a section)", "Place in best slot, repair by moving one blocking lesson", "Order lessons by teacher tightness (load against free slots)"],
    ["Draft with statistics and reasons for unplaced lessons", "Principal approves?", "One transaction: teacher schedules follow at once"],
]
def pos(r, c): return X0 + c * (W + GX), Y0 + r * (H + GY)
def wrap(t, n=30):
    out, line = [], ""
    for w in t.split():
        if len(line) + len(w) + 1 > n and line: out.append(line); line = w
        else: line = (line + " " + w).strip()
    return out + [line]
s = []
def arrow(x1, y1, x2, y2): s.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#666" stroke-width="1.6" marker-end="url(#a)"/>')
for r in range(3):
    for c in range(3):
        x, y = pos(r, c)
        diamond = rows[r][c].endswith("?")
        if diamond:
            cx, cy = x + W / 2, y + H / 2
            s.append(f'<polygon points="{cx},{y-6} {x+W-30},{cy} {cx},{y+H+6} {x+30},{cy}" fill="#eee" stroke="#999"/>')
        else:
            s.append(f'<rect x="{x}" y="{y}" width="{W}" height="{H}" fill="#eee" stroke="#999"/>')
        lines = wrap(rows[r][c], 22 if diamond else 30)
        for i, t in enumerate(lines):
            ty = y + H / 2 + (i - (len(lines) - 1) / 2) * 18 + 5
            s.append(f'<text x="{x+W/2}" y="{ty}" text-anchor="middle" font-family="Arial" font-size="15" fill="#111">{t}</text>')
# row 1 left-to-right, then down on the right, row 2 right-to-left, then down on the left, row 3 left-to-right
for c in range(2):
    x, y = pos(0, c); arrow(x + W, y + H / 2, x + W + GX - 2, y + H / 2)
x, y = pos(0, 2); arrow(x + W / 2, y + H, x + W / 2, y + H + GY - 2)
for c in (2, 1):
    x, y = pos(1, c); arrow(x, y + H / 2, x - GX + 2, y + H / 2)
x, y = pos(1, 0); arrow(x + W / 2, y + H, x + W / 2, y + H + GY - 2)
x, y = pos(2, 0); arrow(x + W, y + H / 2, x + W + GX - 2 + 30, y + H / 2)
x, y = pos(2, 1); arrow(x + W - 30, y + H / 2, x + W + GX - 2, y + H / 2)
s.append(f'<text x="{x+W+GX/2}" y="{y+H/2-8}" text-anchor="middle" font-family="Arial" font-size="14">yes</text>')
# "no": from the diamond bottom to a small terminal
cx = x + W / 2
s.append(f'<rect x="{cx-70}" y="{y+H+34}" width="140" height="36" rx="18" fill="#eee" stroke="#999"/>')
s.append(f'<text x="{cx}" y="{y+H+57}" text-anchor="middle" font-family="Arial" font-size="15">Draft discarded</text>')
arrow(cx, y + H + 6, cx, y + H + 33)
s.append(f'<text x="{cx+22}" y="{y+H+26}" font-family="Arial" font-size="14">no</text>')
width = X0 * 2 + 3 * W + 2 * GX; height = Y0 * 2 + 3 * H + 2 * GY + 70
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">'
       '<defs><marker id="a" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0,0 L9,4.5 L0,9 z" fill="#666"/></marker></defs>'
       '<rect width="100%" height="100%" fill="#fff"/>' + "".join(s) + "</svg>")
(OUT / "fig_timetable_generator.svg").write_text(svg, encoding="utf-8")
with tempfile.TemporaryDirectory() as tmp:
    p = Path(tmp) / "s.html"; p.write_text(f'<html><body style="margin:0">{svg}</body></html>', encoding="utf-8")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", f"--screenshot={OUT/'fig_timetable_generator.png'}",
                    f"--window-size={width},{height}", "--force-device-scale-factor=2", "--default-background-color=ffffffff", p.as_uri()], capture_output=True)
print("ok", width, height)
