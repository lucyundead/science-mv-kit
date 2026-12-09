"""The Sun's birth cluster as a toy N-body run, after the STARFORGE picture of cluster formation (Grudic et al. 2021;
Guszejnov et al. 2022): stars form along gas filaments that fall into a hub, assemble into a rotating, sub-virial
cluster, the gas is cleared by feedback within a few Myr (here at star-formation efficiency ~8 %), the cluster
expands and unbinds, and the Galaxy's differential rotation then shears the siblings out along the orbit
(Portegies Zwart 2009: the Sun's siblings are now spread round the disc).

Model (units pc, Myr, Msun; G = 4.4983e-3):
- N = 900 stars, Kroupa (2001) IMF 0.08-25 Msun (the Sun's birth cluster had ~1e3-1e4 stars; Adams 2010).
- Gas: a Plummer sphere, M_g = 9000 Msun, a = 2.5 pc, fixed until t_exp = 3 Myr, then decaying with tau = 1 Myr.
- Stars start along 5 filaments (r = 2-10 pc) with infall 0.45 v_c and a cloud spin 0.35 v_c; they appear
  (t_form) over 0-2.5 Myr, outer ones later.  Every star feels gravity from t = 0 (a
  simplification); t_form only sets when it is drawn.
- The Galaxy: Hill's equations in the frame turning with the cluster's orbit at R0, x outward, y along rotation,
  Oort A = 15.3, B = -11.9 km/s/kpc (Bovy 2017), vertical nu^2 = 4 pi G rho0, rho0 = 0.1 Msun/pc^3.
- Direct-sum gravity, softening 0.05 pc, kick-drift-kick with a half-step Coriolis term.
Output: assets/sim/birth_cluster.bin  header <4sIII 'BCL1', N, S (snapshots), sun index; float32 times[S];
float32 mass[N]; float32 tform[N]; float32 xyz[S, N, 3] (pc, Hill frame).
"""
import struct
import sys
from pathlib import Path

import numpy as np

root = Path(__file__).resolve().parents[1]
G = 4.4983e-3
KMS = 1.0227                       # pc/Myr per km/s
A, B = 15.3e-3 * KMS, -11.9e-3 * KMS  # 1/Myr
OM = A - B
NU2 = 4 * np.pi * G * 0.1
N, MG, AG, TEXP, TAU, EPS = 900, 9000.0, 2.5, 3.0, 1.0, 0.05
rng = np.random.default_rng(46)

# Kroupa 2001 IMF by rejection
def kroupa(n):
    out = []
    while len(out) < n:
        m = 10 ** rng.uniform(np.log10(0.08), np.log10(25), 4 * n)
        w = np.where(m < 0.5, (m / 0.5) ** -0.3, (m / 0.5) ** -1.3) * m  # dN/dlogm
        out += list(m[rng.random(m.size) < w / w.max()])
    return np.array(out[:n])

mass = kroupa(N)
mg_t = lambda t: MG * (1.0 if t < TEXP else np.exp(-(t - TEXP) / TAU))
vcirc = lambda r: np.sqrt(G * (MG + mass.sum()) * r * r / (r * r + AG * AG) ** 1.5)

# filaments: curved lines from r = 10 pc to the hub, a little out of the plane
nf = 5
fil = rng.integers(0, nf, N)
s = rng.random(N) ** 0.8                      # 0 = hub, 1 = outer end
phi0 = rng.uniform(0, 2 * np.pi, nf); tilt = rng.normal(0, 0.35, nf); curl = rng.uniform(0.4, 0.9, nf)
r = 1.0 + 9.0 * s
ph = phi0[fil] + curl[fil] * s
pos = np.stack([r * np.cos(ph), r * np.sin(ph), r * np.sin(tilt[fil]) * 0.5], 1) + rng.normal(0, 0.35, (N, 3)) * (0.4 + s[:, None])
rr = np.linalg.norm(pos, axis=1)
rhat = pos / rr[:, None]
vc = vcirc(rr)
spin = np.stack([-pos[:, 1], pos[:, 0], np.zeros(N)], 1) / np.maximum(np.hypot(pos[:, 0], pos[:, 1]), 0.3)[:, None]
vel = -0.45 * vc[:, None] * rhat + 0.35 * vc[:, None] * spin + rng.normal(0, 0.25, (N, 3))
# the cloud orbits the Galaxy with the frame (no extra peculiar motion); tform: inner first
tform = np.clip(2.5 * s + rng.normal(0, 0.3, N), 0, 2.8)
mass = mass.astype(np.float64)


def acc(p, v, t):
    d = p[None, :, :] - p[:, None, :]
    r2 = (d ** 2).sum(-1) + EPS ** 2
    a = G * (d * (mass[None, :, None] / r2[..., None] ** 1.5)).sum(1)
    R2 = (p ** 2).sum(1) + AG ** 2
    a -= G * mg_t(t) * p / R2[:, None] ** 1.5
    # tidal field of the Galaxy in Hill's frame (Coriolis handled in the step)
    a[:, 0] += 4 * OM * A * p[:, 0]
    a[:, 2] -= NU2 * p[:, 2]
    return a


def step(p, v, t, dt):
    a = acc(p, v, t)
    vh = v + 0.5 * dt * a
    # Coriolis -2 Om x v (Om along +z) turns (vx, vy) clockwise at rate 2 Om: exact over each half step
    c = np.cos(OM * dt); s_ = np.sin(OM * dt)
    vh[:, 0], vh[:, 1] = c * vh[:, 0] + s_ * vh[:, 1], -s_ * vh[:, 0] + c * vh[:, 1]
    p = p + dt * vh
    a = acc(p, vh, t + dt)
    v = vh + 0.5 * dt * a
    v[:, 0], v[:, 1] = c * v[:, 0] + s_ * v[:, 1], -s_ * v[:, 0] + c * v[:, 1]
    return p, v


# snapshot times: fine while it forms and disperses, coarse during the shear
times = np.concatenate([np.arange(0, 20, 0.1), np.arange(20, 400.01, 4.0)])
snaps = np.empty((len(times), N, 3), np.float32)
p, v, t = pos.copy(), vel.copy(), 0.0
for k, T in enumerate(times):
    while t < T - 1e-9:
        dt = min(0.01 if t < 20 else 0.2, T - t)
        p, v = step(p, v, t, dt); t += dt
    snaps[k] = p
    if k % 40 == 0:
        rh = np.median(np.linalg.norm(p - np.median(p, 0), axis=1))
        print(f"t={T:6.1f} Myr  r_half={rh:7.2f} pc", file=sys.stderr)

# the Sun: a ~1 Msun star from the cluster's middle that ends unbound (drifted off)
cand = np.where((mass > 0.9) & (mass < 1.1) & (s < 0.5))[0]
far = np.linalg.norm(snaps[-1, cand] - np.median(snaps[-1], 0), axis=1)
sun = int(cand[np.argsort(far)[len(far) // 2]])
print("sun", sun, "mass", mass[sun], file=sys.stderr)

out = root / "assets/sim/birth_cluster.bin"
with open(out, "wb") as f:
    f.write(struct.pack("<4sIII", b"BCL1", N, len(times), sun))
    f.write(times.astype("<f4").tobytes()); f.write(mass.astype("<f4").tobytes()); f.write(tform.astype("<f4").tobytes())
    f.write(snaps.astype("<f4").tobytes())
print(out, out.stat().st_size, file=sys.stderr)

if "--plot" in sys.argv:
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    ks = [0, 15, 30, 50, 80, 199, 230, len(times) - 1]
    fig, ax = plt.subplots(2, 4, figsize=(16, 8))
    for a_, k in zip(ax.flat, ks):
        q = snaps[k]; L = 12 if times[k] < 10 else (60 if times[k] < 30 else None)
        a_.scatter(q[:, 1], q[:, 0], s=1 + 3 * np.log10(mass / 0.08), c=np.log10(mass), cmap="coolwarm")
        a_.scatter(q[sun, 1], q[sun, 0], s=30, c="gold")
        a_.set_title(f"{times[k]:.1f} Myr")
        if L: a_.set_xlim(-L, L); a_.set_ylim(-L, L)
        a_.set_aspect(1 if L else "auto")
    fig.savefig(root / "out/wip/birth_cluster.png", dpi=80)
