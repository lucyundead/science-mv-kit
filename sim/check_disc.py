"""Checks of the disc run.   python check_disc.py bare <name>  : does a disc without planets keep its surface density?
                              python check_disc.py wake <name>  : is the spiral arm of planet 1 where linear theory puts it (Rafikov 2002, eq. 44)?  gap depth."""
import json, sys, numpy as np
def load(n, k):
    D = f'../assets/sim/{n}'; m = json.load(open(f'{D}/meta.json')); nx, ny, _ = m['dims']; a = np.fromfile(f'{D}/f_{k:03d}.bin', np.uint8).reshape(ny, nx, m['channels'])[..., 0].astype(float) / 255; lo, hi = m['range']; dx = m['L'] / nx; y, x = np.mgrid[0:ny, 0:nx]; x = (x + 0.5 - nx / 2) * dx; y = (y + 0.5 - ny / 2) * dx; return m, 10 ** (lo + (hi - lo) * a), np.hypot(x, y), np.arctan2(y, x), m['frames'][k]
def prof(s, r, R): i = np.digitize(r.ravel(), R) - 1; ok = (i >= 0) & (i < len(R) - 1); return np.bincount(i[ok], s.ravel()[ok], len(R) - 1) / np.maximum(np.bincount(i[ok], minlength=len(R) - 1), 1)
mode, name = sys.argv[1:3]; m = json.load(open(f'../assets/sim/{name}/meta.json')); n = len(m['frames']); R = np.linspace(1.0, 9.4, 43); c = 0.5 * (R[1:] + R[:-1])
if mode == 'bare':
    _, s0, r, _, t0 = load(name, 0); _, s1, r, _, t1 = load(name, n - 1); a, b = prof(s0, r, R), prof(s1, r, R); q = (c > 1.6) & (c < 6.8); e = b[q] / a[q] - 1; print(f't {t0:.0f} -> {t1:.0f} ({t1 / 50.27:.1f} orbits at r = 4): surface density changed by at most {100 * np.abs(e).max():.1f} %, rms {100 * e.std():.1f} % for 1.6 < r < 6.8'); print('r', c[q][::4].round(1), 'ratio', (b / a)[q][::4].round(3))
else:
    _, s, r, th, t = load(name, n - 1); a = prof(s, r, R); h = lambda x: 0.05 * (x / 4) ** 0.25; i = np.argmin(np.abs(c - 4)); print('t %.0f, gap: surface density x r at r = 4 is %.3f of the value at r = 2.4' % (t, a[i] / a[np.argmin(np.abs(c - 2.4))]))
    # wake: dphi/dr = (Omega - Omega_p) / c_s along it
    err = []
    for r0 in (2.2, 2.6, 3.0, 5.2, 5.8):
        q = np.linspace(4, r0, 4000); f = np.abs(q ** -1.5 - 4 ** -1.5) / (h(q) * q ** -0.5); ph = np.sign(4 - r0) * abs(np.trapezoid(f, q)); ph = (ph + np.pi) % (2 * np.pi) - np.pi; w = np.abs(r - r0) < 0.06; b = np.linspace(-np.pi, np.pi, 181); z = prof(s[w], th[w], b); bc = 0.5 * (b[1:] + b[:-1]); k = z.argmax(); d = (bc[k] - ph + np.pi) % (2 * np.pi) - np.pi; err.append(np.degrees(d)); print('r %.1f: arm at %6.1f deg, theory %6.1f deg, contrast %.2f' % (r0, np.degrees(bc[k]), np.degrees(ph), z.max() / np.median(z)))
