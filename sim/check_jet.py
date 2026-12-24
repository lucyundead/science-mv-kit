"""Speed of the jet's tip in the run, against ram-pressure balance: v_tip = v / (1 + sqrt(rho_out / rho_jet)).   python check_jet.py <name>"""
import json, sys, numpy as np
D = f'../assets/sim/{sys.argv[1]}'; m = json.load(open(D + '/meta.json')); nx, ny, nz = m['dims']; T, Z = [], []
for k, t in enumerate(m['frames']):
    a = np.memmap(f'{D}/f_{k:03d}.bin', np.uint8, 'r').reshape(nz, ny, nx, m['channels'])[..., 1]; hot = np.nonzero((a > 0.30 * 255).any((1, 2)))[0]   # gas above 6 times the outside temperature
    z = (hot.max() + 1) / 6 if len(hot) else 0
    if 4 < z < nz / 6 - 4: T.append(t); Z.append(z)
p = np.polyfit(T, Z, 1); s = 1 / (1 + 0.5); print('tip from z = %.1f to %.1f in t = %.0f to %.0f: speed %.3f; theory %.3f (mean jet speed) to %.3f (fastest pulses, 1.56)' % (Z[0], Z[-1], T[0], T[-1], p[0], s, 1.56 * s)); assert s < p[0] < 1.56 * s
