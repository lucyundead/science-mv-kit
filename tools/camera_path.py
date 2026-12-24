"""How does the camera of a film move?  python camera_path.py <mp4> <out.npz> [from] [to]
Between neighbouring frames (30 per second, 160 x 90) the optical flow is fitted by one move of the whole picture: shift, zoom, roll (robust fit, weighted by
contrast, so small things that move by themselves count little). Cuts = frames that no move explains. camera_report.py turns the numbers into words."""
import subprocess, sys, numpy as np
from scipy.ndimage import gaussian_filter as G, map_coordinates as M, zoom
f, out = sys.argv[1], sys.argv[2]; a0 = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0; a1 = float(sys.argv[4]) if len(sys.argv) > 4 else None
W, H, R = 160, 90, 30; YX = {}
def lk(a, b, u, v, n=3):
    h, w = a.shape; y, x = YX.setdefault((h, w), np.mgrid[0:h, 0:w].astype(np.float32))
    for _ in range(n):
        c = M(b, [y + v, x + u], order=1, mode='nearest'); gx = 0.5 * (np.gradient(a, axis=1) + np.gradient(c, axis=1)); gy = 0.5 * (np.gradient(a, axis=0) + np.gradient(c, axis=0)); gt = c - a
        A, B, C, D, E = (G(q, 2.2) for q in (gx * gx, gx * gy, gy * gy, gx * gt, gy * gt)); A = A + 1.0; C = C + 1.0; d = A * C - B * B
        u = u - np.clip((C * D - B * E) / d, -2, 2); v = v - np.clip((A * E - B * D) / d, -2, 2)
    tr = A + C; det = A * C - B * B; return u, v, 0.5 * tr - np.sqrt(np.maximum(0.25 * tr * tr - det, 0)), 0.5 * tr
def flow(a, b, u0=None):
    P = [(a, b)]
    for _ in range(4): a, b = G(a, 1)[::2, ::2], G(b, 1)[::2, ::2]; P.append((a, b))
    u = v = np.zeros_like(P[-1][0]); q = s = None
    for a, b in reversed(P):
        if u.shape != a.shape: k = (a.shape[0] / u.shape[0], a.shape[1] / u.shape[1]); u, v = zoom(u, k, order=1) * k[1], zoom(v, k, order=1) * k[0]
        u, v, q, s = lk(a, b, u, v)
    return u, v, q, s
y0, x0 = np.mgrid[0:H, 0:W].astype(np.float64); X = (x0 - W / 2 + 0.5)[::2, ::2].ravel() / W; Y = (y0 - H / 2 + 0.5)[::2, ::2].ravel() / W
def fit(u, v, w):
    # u = tx + s X - r Y ; v = ty + s Y + r X   (frame widths; r > 0: the picture turns clockwise)
    n = len(X); o, z = np.ones(n), np.zeros(n); A = np.vstack([np.c_[o, z, X, -Y], np.c_[z, o, Y, X]]); b = np.r_[u, v]; p = np.zeros(4); W0 = np.r_[w, w]; e = None
    for it in range(8):
        e = b - A @ p; m = np.hypot(e[:n], e[n:]); sc = max(1.4826 * np.average(m, weights=w + 1e-9) * 0.8, 2e-4); k = np.clip(1 - (m / (3.0 * sc)) ** 2, 0, 1) ** 2 if it else np.ones(n)
        ww = W0 * np.r_[k, k] + 1e-12; Aw = A * ww[:, None]; p = np.linalg.lstsq(Aw.T @ A + 1e-9 * np.eye(4), Aw.T @ b, rcond=None)[0]
    m = np.hypot(e[:n], e[n:]); return p, float(np.average(m, weights=w + 1e-12)), float((w * (m < 0.002 + 0.25 * np.hypot(u, v))).sum() / (w.sum() + 1e-9))
cmd = ['ffmpeg', '-v', 'error', '-ss', str(a0)] + (['-to', str(a1)] if a1 else []) + ['-i', f, '-vf', f'fps={R},scale={W}:{H}:flags=area,format=gray', '-f', 'rawvideo', '-']
p = subprocess.Popen(cmd, stdout=subprocess.PIPE); prev = None; rows = []
while len(b := p.stdout.read(W * H)) == W * H:
    a = np.frombuffer(b, np.uint8).reshape(H, W).astype(np.float32)
    if prev is not None:
        u, v, q, s = flow(prev, a); d = float(np.abs(a - prev).mean()); y, x = YX[(H, W)]; res = float(np.abs(M(a, [y + v, x + u], order=1, mode='nearest') - prev).mean())
        w = np.sqrt(np.maximum(q[::2, ::2].ravel() - 1.0, 0)); w = np.minimum(w, 12.0); P, err, share = fit(u[::2, ::2].ravel() / W, v[::2, ::2].ravel() / W, w.astype(np.float64)); ha, hb = np.histogram(prev, 32, (0, 256))[0], np.histogram(a, 32, (0, 256))[0]
        rows.append([*P, err, share, d, res, float(np.abs(ha - hb).sum()) / (2 * W * H), float(w.mean())])
    prev = a
np.savez(out, t0=a0, R=R, rows=np.array(rows)); print(out, len(rows), 'steps')
