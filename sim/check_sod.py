"""Check gas.js against the exact solution of Sod's shock tube (t = 0.2, gamma = 1.4)."""
import json, numpy as np
D = '../assets/sim/sod'; m = json.load(open(f'{D}/meta.json')); nx, ny, nz = m['dims']
a = np.fromfile(f'{D}/f_001.bin', np.uint8).reshape(nz, ny, nx, 3) / 255.0
x = (np.arange(nx) + 0.5) / nx - 0.5; t = 0.2
# exact: p* = 0.30313, u* = 0.92745, rho*L = 0.42632, rho*R = 0.26557, shock speed 1.75216 (Toro 2009, test 1 of ch. 4)
c1 = np.sqrt(1.4); s = x / t; r = np.where(s < -c1, 1.0, 0.0); fan = (s >= -c1) & (s < 0.92745 - 0.99773)
r[fan] = (2 / 2.4 - 0.4 / 2.4 * s[fan] / c1) ** 5; r[(s >= -0.07028) & (s < 0.92745)] = 0.42632; r[(s >= 0.92745) & (s < 1.75216)] = 0.26557; r[s >= 1.75216] = 0.125
e = np.abs(a[4, 4, :, 0] - r).mean(); print('L1 error in density', round(e, 4), '| spread across y,z', a[..., 0].std(axis=(0, 1)).max())
assert e < 0.008 and a[..., 0].std(axis=(0, 1)).max() < 0.004
