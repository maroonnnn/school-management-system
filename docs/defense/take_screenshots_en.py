"""English-interface screenshots for the English defense deck → docs/defense/en_shots/.

Same mechanism as docs/report/take_screenshots.py (headless Chrome + same-origin iframe), but the wrapper sets
localStorage.lang = "en" first, so the app starts in English (LTR), and the UI steps click English labels.
Prerequisites: backend (5000) + frontend (5173) running, demo database loaded.
    python docs/defense/take_screenshots_en.py [name ...]
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "report"))
import take_screenshots as base  # noqa: E402

OUT = Path(__file__).resolve().parent / "en_shots"


def shots():
    return [
        dict(name="en_dashboard", user="directorate.admin", path="/", w=1400, h=900, wait=9000,
             steps="byText(d, 'button', 'Last month').click(); await sleep(7000);"),
        dict(name="en_request_priority", user="directorate.admin", path=f"/requests/review?open={base.top_request_id()}", w=1500, h=900, wait=9000, steps=""),
        dict(name="en_alerts", user="directorate.admin", path="/insights", w=1400, h=900, wait=14000, steps=""),
        dict(name="en_timetable_assistant", user="principal1", path="/timetable", w=1400, h=1000, wait=7000,
             steps="byText(d, 'button', 'Assistant').click(); await sleep(2500); byText(d, 'button', 'Generate a proposed timetable').click(); await sleep(6000);"
                   " const sp = d.querySelector('select[aria-label=\"Preview a section\"]'); if (sp) { setValue(sp, sp.options[1].value); await sleep(1500); }"),
        dict(name="en_calibration", user="directorate.admin", path="/settings", w=1300, h=900, wait=8000,
             steps="scrollToText(w, d, 'calibration'); await sleep(1500);"),
        dict(name="en_kiosk", user="principal1", path="/kiosk", w=1300, h=820, wait=7000, cam=True, steps=""),
        dict(name="en_attempts", user="principal1", path="/attendance?tab=attempts", w=1300, h=760, wait=7000, steps=""),
        dict(name="ar_calibration", lang="ar", user="directorate.admin", path="/settings", w=1300, h=900, wait=8000,
             steps="scrollToText(w, d, 'معايرة'); await sleep(1500);"),
        dict(name="ar_attempts", lang="ar", user="principal1", path="/attendance?tab=attempts", w=1300, h=760, wait=7000, steps=""),
        dict(name="en_promotion", user="principal1", path="/promotion", w=1400, h=900, wait=8000, steps=""),
    ]


def run(shot):
    W = shot["w"]
    token, user = base.login(shot["user"])
    base.WRAP_DIR.mkdir(parents=True, exist_ok=True)
    html = f"""<!doctype html><html><body style="margin:0;background:#fff">
<iframe id="f" style="border:0;width:{W}px;height:{shot['h']}px;display:block"></iframe>
<script>{base.JS_HELPERS}
localStorage.setItem('lang', {json.dumps(shot.get('lang', 'en'))});
sessionStorage.setItem('sms.token', {json.dumps(token)}); sessionStorage.setItem('sms.user', {json.dumps(json.dumps(user))});
const f = document.getElementById('f');
f.src = {json.dumps(shot['path'])};
(async () => {{
  await sleep({shot['wait']});
  const w = f.contentWindow, d = f.contentDocument;
  try {{ {shot['steps']} }} catch (e) {{ document.title = 'step error: ' + e; }}
  await sleep(1500);
}})();
</script></body></html>"""
    (base.WRAP_DIR / f"{shot['name']}.html").write_text(html, encoding="utf-8")
    target = OUT / f"{shot['name']}.png"
    cam = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] if shot.get("cam") else []
    subprocess.run([base.CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--virtual-time-budget=60000",
                    "--force-device-scale-factor=2", *cam, "--default-background-color=ffffffff", f"--window-size={W},{shot['h']}",
                    f"--screenshot={target}", f"{base.APP}/_shots/{shot['name']}.html"], capture_output=True, text=True, timeout=240)
    print(("ok   " if target.exists() else "FAIL ") + shot["name"])


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    only = sys.argv[1:]
    try:
        for s in shots():
            if not only or s["name"] in only:
                run(s)
    finally:
        shutil.rmtree(base.WRAP_DIR, ignore_errors=True)
