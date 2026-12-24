"""cut_frames.py <out prefix> <mp4>@<start> ... : the frames just after every cut, one row per cut (offsets in frames of 1/60 s), 11 cuts on a sheet.
Shows what single stills hide: a line that springs badly, a label that jumps, an empty picture."""
import sys, json, subprocess, os
OFF = [-1, 0, 2, 5, 10, 20, 40]
out, parts = sys.argv[1], [(a.rsplit('@', 1)[0], float(a.rsplit('@', 1)[1])) for a in sys.argv[2:]]
cuts = sorted(float(x) for x in json.load(open('assets/maps/cuts.json')))
def dur(p): return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p]))
rng = [(p, s, s + dur(p)) for p, s in parts]
rows = []
for c in cuts:
    fr = []
    for o in OFF:
        t = c + (o + 0.5) / 60 if o >= 0 else c - 0.5 / 60
        q = next(((p, s) for p, s, e in rng if s <= t < e - 0.02), None)
        if q: fr.append((q[0], t - q[1], c, o))
    if len(fr) == len(OFF): rows.append(fr)
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
import io
def grab(a):
    p, t, c, o = a
    b = subprocess.check_output(['ffmpeg', '-v', 'error', '-ss', f'{max(0, t):.4f}', '-i', p, '-frames:v', '1', '-vf', 'scale=384:-1,format=yuvj420p', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '3', '-'])
    im = Image.open(io.BytesIO(b)).convert('RGB'); d = ImageDraw.Draw(im); d.rectangle([0, 0, 92, 12], fill=(0, 0, 0)); d.text((2, 0), f'{c:.2f} {o:+d}', fill=(90, 255, 120)); return im
with ThreadPoolExecutor(6) as ex: ims = list(ex.map(grab, [f for r in rows for f in r]))
n = len(OFF); w, h = ims[0].size
for s in range(0, len(rows), 11):
    m = min(11, len(rows) - s); sh = Image.new('RGB', (w * n, h * m))
    for i in range(m):
        for j in range(n): sh.paste(ims[(s + i) * n + j], (j * w, i * h))
    f = f'{out}_{s // 11}.jpg'; sh.save(f, quality=86); print(f, [round(rows[s + i][0][2], 2) for i in range(m)])
