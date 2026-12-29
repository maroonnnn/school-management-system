"""Shortens still stretches (> 2.5 s with no change on screen) in the recorded scene clips to 1.2 s."""
import re, subprocess, sys
from pathlib import Path
import imageio_ffmpeg
FF = imageio_ffmpeg.get_ffmpeg_exe()
CLIPS = Path(__file__).resolve().parent / "v2" / "clips"
KEEP = 1.2

def duration(f):
    out = subprocess.run([FF, "-i", str(f)], capture_output=True, text=True).stderr
    h, m, s = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)

ONLY = set(sys.argv[1:])   # scene names; none = every h* clip
for f in sorted(CLIPS.glob("h*.mp4")):
    if f.stem.endswith("_raw") or (ONLY and f.stem not in ONLY):
        continue
    raw = f.with_name(f.stem + "_raw.mp4")
    if not raw.exists():
        f.rename(raw)
    log = subprocess.run([FF, "-i", str(raw), "-vf", "freezedetect=n=0.002:d=2.5", "-an", "-f", "null", "-"], capture_output=True, text=True).stderr
    starts = [float(x) for x in re.findall(r"freeze_start: ([\d.]+)", log)]
    ends = [float(x) for x in re.findall(r"freeze_end: ([\d.]+)", log)]
    total = duration(raw)
    ends += [total] * (len(starts) - len(ends))
    import json
    pf = CLIPS / f"{f.stem}_protect.json"
    prot = json.loads(pf.read_text(encoding="utf-8")) if pf.exists() else []
    # a still part that overlaps a protected range keeps only the protected stretch; what lies outside it is trimmed
    pairs = []
    for a, b in zip(starts, ends):
        pieces = [(a, b)]
        for pa, pb in prot:
            pieces = [q for x, y in pieces for q in ((x, min(y, pa)), (max(x, pb), y)) if q[1] - q[0] > 0]
        pairs += [(x, y) for x, y in pieces if y - x > KEEP + 0.3]
    keep, t = [], 0.0
    for a, b in pairs:
        keep.append((t, a + KEEP)); t = b
    keep.append((t, total))
    keep = [(a, b) for a, b in keep if b - a > 0.05]
    sel = "+".join(f"between(t,{a:.3f},{b:.3f})" for a, b in keep)
    subprocess.run([FF, "-y", "-i", str(raw), "-vf", f"select='{sel}',setpts=N/FRAME_RATE/TB", "-af", f"aselect='{sel}',asetpts=N/SR/TB",
                    "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", str(f)], check=True, capture_output=True)
    print(f"{f.stem}: {total:.1f}s -> {duration(f):.1f}s ({len(starts)} still parts shortened)")
