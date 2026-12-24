"""bar_check.py <mp4> [start second] [cuts=assets/maps/cuts.json]: pictures with a straight bar across the whole frame that is in neither of their neighbours (one bad point of a line does that).
For every picture: what is brighter than in both neighbours, averaged along all straight lines from the left to the right edge; the weakest quarter counts. Frames up to 0.45 s after a cut are left out (there the line really jumps), and
runs of three or more (a line that swings)."""
import json, subprocess, sys, numpy as np
A = [a for a in sys.argv[1:] if not a.startswith('cuts=')]; f, t0 = A[0], float(A[1]) if len(A) > 1 else 0.0; C = np.array(sorted(float(k) for a in sys.argv[1:] if a.startswith('cuts=') for k in json.load(open(a[5:])))); W, H = 160, 90; FPS = eval(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.strip().strip(','))
S = np.linspace(-45, 45, 31); X = np.arange(W); R = np.round(np.arange(-20, H + 20)[None, :, None] + S[:, None, None] * (X / (W - 1) - 0.5)).astype(int); ok = (R >= 0) & (R < H); IX = np.where(ok, R, 0) * W + X; full = ok.all(-1); IX = IX[full]
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'scale={W}:{H}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], stdout=subprocess.PIPE); B = []; i = 0; out = []
while len(b := p.stdout.read(W * H)) == W * H:
    B.append(np.frombuffer(b, np.uint8).astype(np.float32)); i += 1
    if len(B) < 3: continue
    B = B[-3:]; t = t0 + (i - 2) / FPS
    if len(C) and ((t - C > -0.03) & (t - C < 0.45)).any(): continue
    r = np.clip(B[1] - np.maximum(B[0], B[2]), 0, 40); q = r[IX].reshape(len(IX), 4, W // 4).mean(-1).min(-1); out.append((t, float(q.max())))
o = np.array(out); hit = [k for k in range(len(o)) if o[k, 1] > 3.0]; lone = [k for k in hit if sum(1 for j in (k - 2, k - 1, k + 1, k + 2) if j in set(hit)) < 2]
print(f'{f}: {len(hit)} pictures over 3 levels; alone or strong (over 12):', [(round(float(o[k, 0]), 3), round(float(o[k, 1]), 1)) for k in hit if k in lone or o[k, 1] > 12])
