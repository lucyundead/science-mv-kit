"""Frame-to-frame change of a video, to find jumps, flashes and frozen spots.   motion_check.py <mp4> [start second] [cuts=assets/maps/cuts.json]
Prints frames whose change is far above that of their neighbours (the hard cuts given are left out), frames that are nearly white, and runs without any change."""
import json, subprocess, sys, numpy as np
A = [x for x in sys.argv[1:] if not x.startswith('cuts=')]; C = [np.array(sorted(float(k) for k in json.load(open(x[5:])))) for x in sys.argv[1:] if x.startswith('cuts=')]
f, t0 = A[0], float(A[1]) if len(A) > 1 else 0.0; W, H = 160, 90
FPS = eval(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.strip().strip(',')); K = round(8 * FPS / 30)
r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'scale={W}:{H}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout; a = np.frombuffer(r, np.uint8).reshape(-1, H, W, 3).astype(np.float32)
cut = lambda i: bool(C) and np.abs(C[0] - (t0 + (i + 1) / FPS)).min() < 1.5 / FPS   # (frame i + 1 is the first one of the new shot)
d = np.abs(np.diff(a, axis=0)).mean((1, 2, 3)); n = len(d); med = np.array([np.median(np.r_[d[max(0, i - K):i], d[i + 1:i + K + 1]]) for i in range(n)]); j = [i for i in range(n) if d[i] > 6 and d[i] > 3.2 * med[i] + 2 and not cut(i)]
print(f.split('/')[-1], len(a), 'frames; mean change %.2f' % d.mean(), '; cuts left out:', sum(bool(cut(i)) and d[i] > 6 for i in range(n)) if C else 0); print(' jumps:', [(round(t0 + (i + 1) / FPS, 2), round(float(d[i]), 1), round(float(med[i]), 1)) for i in j][:40])
w = (a.min(-1) > 225).mean((1, 2)); b = [i for i in range(len(a)) if w[i] > 0.35]; print(' more than 35 % white:', [(round(t0 + i / FPS, 2), round(float(w[i]), 2)) for i in b[::6]][:20]); z = [i for i in range(n) if d[i] < 0.02]; print(' frozen frames:', len(z), [round(t0 + i / FPS, 2) for i in z[:10]])
# one frame that is brighter or darker than both its neighbours: a blink
m = a.mean((1, 2, 3)); e = [i for i in range(1, len(m) - 1) if (m[i] - m[i - 1]) * (m[i] - m[i + 1]) > 0 and min(abs(m[i] - m[i - 1]), abs(m[i] - m[i + 1])) > 2.0 and not cut(i) and not cut(i - 1)]; print(' blinks of one frame:', [(round(t0 + i / FPS, 3), round(float(m[i] - m[i - 1]), 1)) for i in e][:20])
