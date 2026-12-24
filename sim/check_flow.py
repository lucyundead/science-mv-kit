"""Does the simulated stream follow theory?  python check_flow.py
1. Its middle against the ballistic path of free gas from L1 (Lubow & Shu 1975), and the angle at which it leaves L1.
2. The disc's gas speed against Kepler, and the disc's size against the largest orbits that do not cross (Paczynski 1977)."""
import json, numpy as np
D = '../assets/sim/'; X0, L, m1, m2 = 0.32, 1.4, 1 / 3, 2 / 3; c1, c2, xl = -m2, m1, -0.237418
def load(n, k):
    m = json.load(open(f'{D}{n}_p/meta.json')); N, V = m['dims'][0], m['vdims'][0]; b = np.fromfile(f'{D}{n}_p/f_{k:03d}.bin', np.uint8); a = b[:N * N * 2].reshape(N, N, 2) / 255; v = b[N * N * 2:].reshape(V, V, 2) / 255 * 10 - 5; return 10 ** (a[..., 0] * 4.5 - 4), v, N, V
def f(s): x, y, u, w = s; a = np.hypot(x - c1, y) ** 3; b = np.hypot(x - c2, y) ** 3; return np.array([u, w, -m1 * (x - c1) / a - m2 * (x - c2) / b + x + 2 * w, -m1 * y / a - m2 * y / b + y - 2 * u])
s = np.array([xl + 1e-4, 0, 1e-4, 0.]); P = [s]; h = 5e-4
while np.hypot(s[0] - c2, s[1]) > 0.17: k1 = f(s); k2 = f(s + h / 2 * k1); k3 = f(s + h / 2 * k2); k4 = f(s + h * k3); s = s + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4); P.append(s)
P = np.array(P); rho, v, N, V = load('flow_ms', 40); c = (np.arange(N) + .5) / N * L - L / 2; err = []
for x in np.arange(-0.18, 0.18, 0.02):
    i = int((x - X0 + L / 2) / L * N); y = c; w = np.where(np.abs(y + 0.06) < 0.14, rho[:, i], 0) ** 2; yc = (w * y).sum() / w.sum(); yb = np.interp(x, P[:, 0], P[:, 1]); err.append((x, yc, yb))
e = np.array(err); d = e[:, 1] - e[:, 2]; print('stream middle minus free path (units of the separation): rms %.4f, largest %.4f; stream half-width there about 0.03' % (np.sqrt((d ** 2).mean()), np.abs(d).max()))
A = m1 / (xl - c1) ** 3 + m2 / (c2 - xl) ** 3; th = 0.5 * np.degrees(np.arccos(-4 / (3 * A) + np.sqrt(1 - 8 / (9 * A)))); q = e[(e[:, 0] < -0.10)]; print('angle at L1: theory %.1f deg, run %.1f deg' % (th, np.degrees(np.arctan(-np.polyfit(q[:, 0], q[:, 1], 1)[0]))))
S = 0; U = 0; n = 0
for k in range(20, 61, 8):
    rho, v, N, V = load('flow_disc', k); r2 = rho.reshape(V, N // V, V, N // V).mean((1, 3)); g = (np.arange(V) + .5) / V * L - L / 2; X, Y = np.meshgrid(g + X0 - c2, g); R = np.hypot(X, Y); vp = (X * v[..., 1] - Y * v[..., 0]) / R + R; b = [np.average((vp / np.sqrt(m2 / R))[(R > a) & (R < a + .02)], weights=r2[(R > a) & (R < a + .02)]) for a in (.08, .12, .16, .20, .24)]; S = S + np.array(b); n += 1
    pr = [r2[(R > a) & (R < a + .01)].mean() for a in np.arange(.05, .45, .01)]; U += np.arange(.05, .45, .01)[np.where(np.array(pr) > 0.1 * max(pr))[0].max()]
print('disc speed / Kepler speed at r = .09 .13 .17 .21 .25:', (S / n).round(3)); print('disc edge (10 %% of the peak) at r = %.2f; largest orbits that do not cross, q = 0.5: about 0.35; tidal radius 0.60/(1+q) = 0.40' % (U / n))
