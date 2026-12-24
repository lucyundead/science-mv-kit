"""How much does a film move?  python motion_energy.py <mp4> [out.json]
Optical flow (Lucas-Kanade on an image pyramid) between frames 1/15 s apart, at 192 x 108. Per second: the mean speed over the frame, in frame widths
per second (0 where the picture has no contrast), and the mean change of brightness. Used to find shots that stand still, next to the p-doom video."""
import json, subprocess, sys, numpy as np
from scipy.ndimage import gaussian_filter as G, map_coordinates as M, zoom
f = sys.argv[1]; W, H, R = 192, 108, 15; YX = {}
def lk(a, b, u, v):
    h, w = a.shape; y, x = YX.setdefault((h, w), np.mgrid[0:h, 0:w].astype(np.float32))
    for _ in range(3):
        c = M(b, [y + v, x + u], order=1, mode='nearest'); gx = 0.5 * (np.gradient(a, axis=1) + np.gradient(c, axis=1)); gy = 0.5 * (np.gradient(a, axis=0) + np.gradient(c, axis=0)); gt = c - a
        s = 2.2; A, B, C, D, E = (G(q, s) for q in (gx * gx, gx * gy, gy * gy, gx * gt, gy * gt)); A += 2.0; C += 2.0; d = A * C - B * B
        u = u - np.clip((C * D - B * E) / d, -2, 2); v = v - np.clip((A * E - B * D) / d, -2, 2)
    return G(u, 1.0), G(v, 1.0)
def flow(a, b):
    P = [(a, b)]
    for _ in range(3): a, b = G(a, 1)[::2, ::2], G(b, 1)[::2, ::2]; P.append((a, b))
    u = v = np.zeros_like(P[-1][0])
    for a, b in reversed(P):
        if u.shape != a.shape: k = (a.shape[0] / u.shape[0], a.shape[1] / u.shape[1]); u, v = zoom(u, k, order=1) * k[1], zoom(v, k, order=1) * k[0]
        u, v = lk(a, b, u, v)
    return u, v
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'fps={R},scale={W}:{H},format=gray', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE); prev = None; rows = []
while len(b := p.stdout.read(W * H)) == W * H:
    a = np.frombuffer(b, np.uint8).reshape(H, W).astype(np.float32)
    if prev is not None: u, v = flow(prev, a); rows.append((float(np.hypot(u, v).mean() * R / W), float(np.abs(a - prev).mean() * R)))
    prev = a
A = np.array(rows); n = len(A) // R; B = A[:n * R].reshape(n, R, 2).mean(1)
print(f'{f}: {n} s; mean speed {A[:, 0].mean():.3f} widths/s, median second {np.median(B[:, 0]):.3f}, quietest tenth below {np.percentile(B[:, 0], 10):.3f}; change {A[:, 1].mean():.1f} grey levels/s')
if len(sys.argv) > 2: json.dump(B.round(4).tolist(), open(sys.argv[2], 'w'))
