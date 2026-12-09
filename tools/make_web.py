"""Zel'dovich (1970) cosmic web for the "neighbours' tidal pull began the spin" shot (Peebles 1969).

A Gaussian random field on a 64^3 Lagrangian grid (P(k) ~ k^-2.2 with a Gaussian small-scale cut-off), its
displacement field psi = -grad(phi) with del^2 phi = delta, and particles at x = q + D psi. The shader grows the web
by raising D. The densest smoothed peak (the protogalaxy) is rolled to the box centre; the next two peaks are its
neighbours whose tidal field torques it.

Output: assets/sim/web64.bin  (magic 'ZWB1', n, box, then float16 psi[n^3, 3] in grid order ix, iy, iz)
        assets/sim/web64.json (box, n, the protogalaxy's Lagrangian radius, neighbour positions at D = 1)
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter

N, BOX, SEED = 64, 24.0, 20261203
root = Path(__file__).resolve().parents[1]
rng = np.random.default_rng(SEED)

k1 = np.fft.fftfreq(N, d=BOX / N) * 2 * np.pi
kx, ky, kz = np.meshgrid(k1, k1, k1, indexing="ij")
k2 = kx**2 + ky**2 + kz**2
k2[0, 0, 0] = 1.0
kc = 2 * np.pi / (BOX / N) / 5.0  # cut-off at ~5 cells
amp = np.power(k2, -2.2 / 4) * np.exp(-k2 / (2 * kc * kc))
amp[0, 0, 0] = 0.0
delta_k = np.fft.fftn(rng.standard_normal((N, N, N))) * amp
delta = np.fft.ifftn(delta_k).real

# protogalaxy: the highest peak of delta smoothed over ~3 cells; roll it to the centre
ds = gaussian_filter(delta, 3.0, mode="wrap")
pk = np.unravel_index(np.argmax(ds), ds.shape)
shift = tuple(N // 2 - p for p in pk)
delta = np.roll(delta, shift, axis=(0, 1, 2))
delta_k = np.fft.fftn(delta)
ds = gaussian_filter(delta, 3.0, mode="wrap")

# displacement psi_k = i k delta_k / k^2  (so div psi = -delta)
psi = np.stack([np.fft.ifftn(1j * kk * delta_k / k2).real for kk in (kx, ky, kz)], axis=-1)
# normalise: rms displacement 0.9 cell at D = 1 (shell crossing in the peaks -> sheets and filaments)
cell = BOX / N
psi *= 0.9 * cell / np.sqrt(np.mean(np.sum(psi**2, axis=-1)))

# neighbours: the next two smoothed peaks 5..10 units from the centre (Lagrangian)
loc = (ds == maximum_filter(ds, size=9, mode="wrap")) & (ds > np.percentile(ds, 99.0))
idx = np.argwhere(loc)
q = (idx + 0.5) * cell - BOX / 2
d = np.linalg.norm(q, axis=1)
order = [i for i in np.argsort(-ds[tuple(idx.T)]) if 5.0 < d[i] < 10.0][:2]
neigh = []
for i in order:
    p = idx[i]
    # Lagrangian position q and displacement psi: at growth D the neighbour sits at q + D psi
    neigh.append(dict(q=[round(float(v), 3) for v in (p + 0.5) * cell - BOX / 2],
                      psi=[round(float(v), 4) for v in psi[tuple(p)]]))

out = root / "assets/sim/web64.bin"
with open(out, "wb") as f:
    f.write(struct.pack("<4sIf", b"ZWB1", N, BOX))
    f.write(psi.astype("<f2").reshape(-1, 3).tobytes())
json.dump(dict(source="Zel'dovich approximation, tools/make_web.py", n=N, box=BOX, seed=SEED,
               proto_radius=3.2, neighbours=neigh), open(root / "assets/sim/web64.json", "w"), indent=1)
print(out, out.stat().st_size, "neighbours", neigh, file=sys.stderr)
