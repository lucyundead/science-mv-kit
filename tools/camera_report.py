"""Turns the numbers of camera_path.py into a report.  python camera_report.py <name> <part.npz> ...   (parts in time order)
turns = how often the picture turns round and goes back (zigzag of the integrated move, inside one shot, at least MIN wide); back = path that is walked twice."""
import sys, numpy as np
name, parts = sys.argv[1], [x for x in sys.argv[2:] if x.endswith('.npz')]; T, A = [], []
for p in parts:
    z = np.load(p); r = z['rows']; T.append(float(z['t0']) + (np.arange(len(r)) + 1) / 30); A.append(r)
T = np.concatenate(T); A = np.concatenate(A); i = np.argsort(T, kind='stable'); T, A = T[i], A[i]; keep = np.r_[True, np.diff(T) > 0.01]; T, A = T[keep], A[keep]; R = 30.0
tx, ty, zo, ro, err, share, d, res, hist, tex = A.T
med = np.array([np.median(np.r_[d[max(0, k - 6):k], d[k + 1:k + 7]]) for k in range(len(d))])
# a cut: the new picture is not the old one moved (large rest after the best flow), all at once
cut = (res > 9) & (d > 2.6 * med + 5) & (res > 0.45 * d); cut |= (hist > 0.45) & (d > 2.2 * med + 6); c = np.flatnonzero(cut); c = np.array([k for j, k in enumerate(c) if j == 0 or k - c[j - 1] > 3])
known = next((x[5:] for x in sys.argv if x.startswith('cuts=')), None)   # cuts=assets/maps/cuts.json: our own film, where every cut is known
if known: import json; q = sorted(float(x) for x in json.load(open(known))); c = np.array([int(np.argmin(np.abs(T - x - 0.5 / R))) for x in q if T[0] < x < T[-1]])
dur = T[-1] - T[0] + 1 / R; print(f'== {name}: {dur:.1f} s; cuts {len(c)} = {len(c) / dur * 60:.1f} per minute'); print('   cuts at', np.round(T[c], 2).tolist())
def zigzag(x, m):
    # turning points of x at least m apart
    out = []; hi = lo = x[0]; ih = il = 0; way = 0
    for k, v in enumerate(x):
        if v > hi: hi, ih = v, k
        if v < lo: lo, il = v, k
        if way >= 0 and hi - v > m and (way == 1 or ih > il or way == 0 and hi - v > m):
            if way == 1 or hi - x[0] > m: out.append((ih, hi))
            way = -1; lo, il = v, k
        elif way <= 0 and v - lo > m:
            if way == -1 or x[0] - lo > m: out.append((il, lo))
            way = 1; hi, ih = v, k
    return out
segs = np.split(np.arange(len(T)), c); tot = {}; ev = []
for s in segs:
    if len(s) < 6: continue
    for n, v, m in (('left-right', tx, 0.05), ('up-down', ty, 0.05), ('zoom', zo, 0.06), ('roll', ro, 0.05)):
        q = v[s].copy(); q[0] = 0 if len(s) > 1 else q[0]; x = np.cumsum(q); z = zigzag(x, m); a, b, e = tot.get(n, (0, 0.0, 0.0)); tot[n] = (a + len(z), b + np.abs(q).sum(), e + abs(x[-1] - x[0])); ev += [(T[s[k]], n) for k, _ in z]
for n, (a, b, e) in tot.items(): print(f'   {n:10s}: {a:3d} turns = {a / dur * 60:5.1f} per minute; path {b / dur:.3f} per s, net {e / dur:.3f}, walked back {max(0, b - e) / dur:.3f}')
sp = np.hypot(tx, ty) * R; sm = np.convolve(sp, np.ones(5) / 5, 'same'); print(f'   shift speed, widths per s: median {np.median(sm):.3f}, 75 % {np.percentile(sm, 75):.3f}, 90 % {np.percentile(sm, 90):.3f}, 97 % {np.percentile(sm, 97):.3f}, 99 % {np.percentile(sm, 99):.3f}; share of time under 0.05: {(sm < 0.05).mean():.2f}, over 0.5: {(sm > 0.5).mean():.2f}')
zs = np.abs(np.convolve(zo * R, np.ones(5) / 5, 'same')); rs = np.abs(np.convolve(ro * R, np.ones(5) / 5, 'same')); print(f'   zoom per s: median {np.median(zs):.3f}, 90 % {np.percentile(zs, 90):.3f}, 97 % {np.percentile(zs, 97):.3f};  roll rad per s: median {np.median(rs):.4f}, 90 % {np.percentile(rs, 90):.3f}, 97 % {np.percentile(rs, 97):.3f}')
# fast moves: how long do they last
fast = sm > 0.5; run = []; k = 0
while k < len(fast):
    if fast[k]:
        j = k
        while j < len(fast) and fast[j]: j += 1
        run.append((T[k], (j - k) / R, sm[k:j].max())); k = j
    else: k += 1
print(f'   fast moves (over 0.5 widths per s): {len(run)} = {len(run) / dur * 60:.1f} per minute, median length {np.median([r[1] for r in run]) if run else 0:.2f} s'); np.savez(f'out/test/cam/{name}.npz', T=T, A=A, cuts=c, ev=np.array([e[0] for e in ev]), en=np.array([e[1] for e in ev]))
if '-v' in sys.argv:
    for n in ('left-right', 'up-down', 'zoom', 'roll'): print('  ', n, 'turns at', [round(float(e[0]), 1) for e in sorted(ev) if e[1] == n])
