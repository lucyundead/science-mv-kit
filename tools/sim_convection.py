"""3D incompressible Boussinesq Rayleigh-Benard thermal convection simulation
for the Sun's outer convective envelope (0.71 R_sun -> 1.00 R_sun).
Outputs compact 24-frame atlas textures + 3D Lagrangian tracer paths to assets/sim/convection/.
"""
import json, os
import numpy as np
from scipy.fft import rfft2, irfft2, dst, idst, dct, idct
from PIL import Image

NX, NY, NZ = 64, 64, 24
LX, LY, LZ = 4.0, 4.0, 1.0
RA, PR = 4.8e4, 1.0
DT_MAX = 6.0e-5
N_WARMUP = 860
N_FRAMES = 24
STEPS_PER_FRAME = 14

os.makedirs("assets/sim/convection", exist_ok=True)

kx = 2.0 * np.pi * np.fft.fftfreq(NX, d=LX / NX)[:, None, None]
ky = 2.0 * np.pi * np.fft.rfftfreq(NY, d=LY / NY)[None, :, None]
# Orthogonal modes on cell-centered grid z_k = (k + 0.5)/NZ:
#   DST-II (m = 1..NZ): sin(m*pi*z), zero at z=0 and z=1 (for w, theta)
#   DCT-II (m = 0..NZ-1): cos(m*pi*z), zero slope at z=0 and z=1 (for u, v, p)
m_sin = np.arange(1, NZ + 1, dtype=np.float64)[None, None, :]
m_cos = np.arange(0, NZ, dtype=np.float64)[None, None, :]
kz_sin = m_sin * np.pi / LZ
kz_cos = m_cos * np.pi / LZ

k2_sin = kx**2 + ky**2 + kz_sin**2
k2_cos = kx**2 + ky**2 + kz_cos**2
k2_cos_safe = np.where(k2_cos > 0, k2_cos, 1.0)

# 2/3 dealiasing mask in all 3 dimensions
dealias_xy = (np.abs(kx) < (2.0 / 3.0) * np.pi * NX / LX) & (np.abs(ky) < (2.0 / 3.0) * np.pi * NY / LY)
dealias_sin = dealias_xy & (m_sin < (2.0 / 3.0) * NZ)
dealias_cos = dealias_xy & (m_cos < (2.0 / 3.0) * NZ)

def to_sin(f): return dst(rfft2(f, axes=(0, 1)), type=2, axis=2, norm="ortho")
def from_sin(fh): return irfft2(idst(fh, type=2, axis=2, norm="ortho"), s=(NX, NY), axes=(0, 1))
def to_cos(f): return dct(rfft2(f, axes=(0, 1)), type=2, axis=2, norm="ortho")
def from_cos(fh): return irfft2(idct(fh, type=2, axis=2, norm="ortho"), s=(NX, NY), axes=(0, 1))

def dz_sin_to_cos(fh):
    # d/dz sin(m*pi*z) = m*pi*cos(m*pi*z); m=1..NZ-1 maps into cos index m, m=0 is 0
    out = np.zeros_like(fh)
    out[:, :, 1:] = kz_sin[:, :, :-1] * fh[:, :, :-1]
    return out

def dz_cos_to_sin(fh):
    # d/dz cos(m*pi*z) = -m*pi*sin(m*pi*z); cos index m=1..NZ-1 maps into sin index m-1
    out = np.zeros_like(fh)
    out[:, :, :-1] = -kz_cos[:, :, 1:] * fh[:, :, 1:]
    return out

def grad_cos(fh):
    return from_cos(1j * kx * fh), from_cos(1j * ky * fh), from_sin(dz_cos_to_sin(fh))

def grad_sin(fh):
    return from_sin(1j * kx * fh), from_sin(1j * ky * fh), from_cos(dz_sin_to_cos(fh))

rng = np.random.default_rng(42)
z = (np.arange(NZ) + 0.5) / NZ
# Initialize with multi-scale thermal perturbations
theta = 0.08 * rng.standard_normal((NX, NY, NZ)) * np.sin(np.pi * z)[None, None, :]
# Smooth initial condition slightly
th_h = to_sin(theta) * np.exp(-0.015 * k2_sin)
u_h = np.zeros_like(th_h)
v_h = np.zeros_like(th_h)
w_h = np.zeros_like(th_h)

# Mild asymmetric radiative top-cooling + bottom heating breaks up/down symmetry -> solar-like broad granules & narrow downflow lanes
q_asym = 3.5 * (np.exp(-z / 0.14) - np.exp(-(1.0 - z) / 0.10))
q_asym -= np.mean(q_asym)
q_asym_h = to_sin(np.broadcast_to(q_asym[None, None, :], (NX, NY, NZ)).copy()) * dealias_sin

def step(u_h, v_h, w_h, th_h):
    u, v, w = from_cos(u_h), from_cos(v_h), from_sin(w_h)
    umax = max(float(np.max(np.abs(u))), float(np.max(np.abs(v))), float(np.max(np.abs(w))), 1.0)
    dt = min(DT_MAX, 0.20 * min(LX / NX, LZ / NZ) / umax)
    ux, uy, uz = grad_cos(u_h)
    vx, vy, vz = grad_cos(v_h)
    wx, wy, wz = grad_sin(w_h)
    tx, ty, tz = grad_sin(th_h)

    nu = -(u * ux + v * uy + w * uz)
    nv = -(u * vx + v * vy + w * vz)
    nw = -(u * wx + v * wy + w * wz)
    nt = -(u * tx + v * ty + w * tz) + w  # -w * d(1-z)/dz = +w

    nu_h = to_cos(nu) * dealias_cos
    nv_h = to_cos(nv) * dealias_cos
    nw_h = to_sin(nw) * dealias_sin
    nt_h = to_sin(nt) * dealias_sin

    # Semi-implicit update with adaptive CFL dt
    u_s = (u_h + dt * nu_h) / (1.0 + dt * PR * k2_cos)
    v_s = (v_h + dt * nv_h) / (1.0 + dt * PR * k2_cos)
    w_s = (w_h + dt * (nw_h + RA * PR * th_h)) / (1.0 + dt * PR * k2_sin)
    th_n = (th_h + dt * (nt_h + q_asym_h)) / (1.0 + dt * k2_sin)

    # Exact divergence-free projection: div = ikx*u + iky*v + dz(w) in cosine basis
    div_h = 1j * kx * u_s + 1j * ky * v_s + dz_sin_to_cos(w_s)
    p_h = -div_h / k2_cos_safe
    p_h[0, 0, 0] = 0.0
    u_n = (u_s - 1j * kx * p_h) * dealias_cos
    v_n = (v_s - 1j * ky * p_h) * dealias_cos
    w_n = (w_s - dz_cos_to_sin(p_h)) * dealias_sin
    return u_n, v_n, w_n, th_n * dealias_sin, dt

print("Warming up 3D Boussinesq convection...")
for s in range(N_WARMUP):
    u_h, v_h, w_h, th_h, dt = step(u_h, v_h, w_h, th_h)
    if (s + 1) % 140 == 0:
        w = from_sin(w_h)
        th = from_sin(th_h)
        assert np.isfinite(w).all() and np.isfinite(th).all(), "NaN detected!"
        print(f"  step {s+1}: dt={dt:.1e}, max|w|={np.max(np.abs(w)):.2f}, rms(th)={np.std(th):.4f}")

# Record N_FRAMES snapshots (3 seamless faces of the 3D volume: top z=NZ-4, front y=0, side x=NX-1) + 3D Lagrangian tracers
surf_frames = []
front_frames = []
side_frames = []
n_tr = 42
tr_pos = np.zeros((n_tr, 3))
tr_pos[:, 0] = rng.uniform(0, LX, n_tr)
tr_pos[:, 1] = rng.uniform(0, LY, n_tr)
tr_pos[:, 2] = rng.uniform(0.12, 0.88, n_tr)
# Seed 6 tracers right inside strongest rising plumes near bottom for hero photon & rising plumes
w0 = from_sin(w_h)
hot_idx = np.argsort(w0[:, :, 4].ravel())[::-1]
for k in range(6):
    ix, iy = divmod(hot_idx[k * 11], NY)
    tr_pos[k] = [(ix + 0.5) * LX / NX, (iy + 0.5) * LY / NY, 0.08 + 0.02 * k]
traces = [[] for _ in range(n_tr)]

def sample_vel(u, v, w, pos):
    gx = (pos[:, 0] / LX * NX) % NX
    gy = (pos[:, 1] / LY * NY) % NY
    gz = np.clip(pos[:, 2] / LZ * NZ - 0.5, 0, NZ - 1.001)
    ix = gx.astype(int); iy = gy.astype(int); iz = gz.astype(int)
    fx = gx - ix; fy = gy - iy; fz = gz - iz
    ix1 = (ix + 1) % NX; iy1 = (iy + 1) % NY; iz1 = np.minimum(iz + 1, NZ - 1)
    out = []
    for fld in (u, v, w):
        c000 = fld[ix, iy, iz];   c100 = fld[ix1, iy, iz]
        c010 = fld[ix, iy1, iz];  c110 = fld[ix1, iy1, iz]
        c001 = fld[ix, iy, iz1];  c101 = fld[ix1, iy, iz1]
        c011 = fld[ix, iy1, iz1]; c111 = fld[ix1, iy1, iz1]
        c00 = c000 * (1 - fx) + c100 * fx; c10 = c010 * (1 - fx) + c110 * fx
        c01 = c001 * (1 - fx) + c101 * fx; c11 = c011 * (1 - fx) + c111 * fx
        c0 = c00 * (1 - fy) + c10 * fy;    c1 = c01 * (1 - fy) + c11 * fy
        out.append(c0 * (1 - fz) + c1 * fz)
    return np.stack(out, axis=1)

T_base = (1.0 - z)[None, None, :]
for fi in range(N_FRAMES):
    u, v, w = from_cos(u_h), from_cos(v_h), from_sin(w_h)
    th = from_sin(th_h)
    T = T_base + th
    # Top surface granulation (z = NZ-4), front wall (y = 0), and right wall (x = NX-1) sharing exact 3D edges
    surf_frames.append((T[:, :, -4].copy(), w[:, :, -4].copy(), th[:, :, -3].copy()))
    front_frames.append((T[:, 0, :].copy(), w[:, 0, :].copy(), u[:, 0, :].copy()))
    side_frames.append((T[-1, :, :].copy(), w[-1, :, :].copy(), v[-1, :, :].copy()))
    for k in range(n_tr):
        traces[k].append([round(float(tr_pos[k, 0] / LX), 4), round(float(tr_pos[k, 1] / LY), 4), round(float(tr_pos[k, 2] / LZ), 4), round(float(w[int(tr_pos[k,0]/LX*NX)%NX, int(tr_pos[k,1]/LY*NY)%NY, min(NZ-1, int(tr_pos[k,2]*NZ))]), 2)])
    for _ in range(STEPS_PER_FRAME):
        u_h, v_h, w_h, th_h, dt = step(u_h, v_h, w_h, th_h)
        u, v, w = from_cos(u_h), from_cos(v_h), from_sin(w_h)
        vel = sample_vel(u, v, w, tr_pos)
        tr_pos += vel * (dt * 4.5)
        tr_pos[:, 0] %= LX
        tr_pos[:, 1] %= LY
        tr_pos[:, 2] = np.clip(tr_pos[:, 2], 0.03, 0.97)

# Pack into 6x4 atlases
COLS, ROWS = 6, 4
w_scale = max(max(np.max(np.abs(f[1])) for f in front_frames), max(np.max(np.abs(f[1])) for f in side_frames)) + 1e-6
u_scale = max(max(np.max(np.abs(f[2])) for f in front_frames), max(np.max(np.abs(f[2])) for f in side_frames)) + 1e-6
ws_scale = max(np.max(np.abs(f[1])) for f in surf_frames) + 1e-6
ts_min = min(np.percentile(f[0], 2) for f in surf_frames)
ts_max = max(np.percentile(f[0], 98) for f in surf_frames)
print(f"Captured {N_FRAMES} frames: w_max={w_scale:.2f}, surf T=[{ts_min:.3f}, {ts_max:.3f}]")

surf_atlas = np.zeros((ROWS * NY, COLS * NX, 4), dtype=np.uint8)
front_atlas = np.zeros((ROWS * NZ, COLS * NX, 4), dtype=np.uint8)
side_atlas = np.zeros((ROWS * NZ, COLS * NY, 4), dtype=np.uint8)
for fi in range(N_FRAMES):
    r, c = divmod(fi, COLS)
    ts, ws, ths = surf_frames[fi]
    # Transpose so axis 0 = y (row, 0..NY-1), axis 1 = x (col, 0..NX-1)
    ts_t, ws_t, ths_t = ts.T, ws.T, ths.T
    R = np.clip((ts_t - ts_min) / (ts_max - ts_min + 1e-6), 0, 1)
    G = np.clip(0.5 + 0.5 * ws_t / ws_scale, 0, 1)
    B = np.clip(0.5 + 0.5 * ths_t / (np.max(np.abs(ths_t)) + 1e-6), 0, 1)
    tile = np.stack([R, G, B, np.ones_like(R)], axis=-1)
    surf_atlas[r * NY:(r + 1) * NY, c * NX:(c + 1) * NX] = (tile * 255).astype(np.uint8)

    for frames_list, atlas in ((front_frames, front_atlas), (side_frames, side_atlas)):
        tv, wv, uv = frames_list[fi]
        tv_f = tv[:, ::-1].T; wv_f = wv[:, ::-1].T; uv_f = uv[:, ::-1].T
        Rv = np.clip((tv_f - 0.02) / 0.96, 0, 1)
        Gv = np.clip(0.5 + 0.5 * wv_f / w_scale, 0, 1)
        Bv = np.clip(0.5 + 0.5 * uv_f / u_scale, 0, 1)
        tile_v = np.stack([Rv, Gv, Bv, np.ones_like(Rv)], axis=-1)
        atlas[r * NZ:(r + 1) * NZ, c * NX:(c + 1) * NX] = (tile_v * 255).astype(np.uint8)

Image.fromarray(surf_atlas).save("assets/sim/convection/conv_surface.png")
Image.fromarray(front_atlas).save("assets/sim/convection/conv_front.png")
Image.fromarray(side_atlas).save("assets/sim/convection/conv_side.png")
with open("assets/sim/convection/conv_meta.json", "w") as f:
    json.dump({"cols": COLS, "rows": ROWS, "frames": N_FRAMES, "nx": NX, "ny": NY, "nz": NZ, "ra": RA, "pr": PR, "w_max": round(float(w_scale), 2), "traces": traces}, f)

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
fig, ax = plt.subplots(2, 4, figsize=(14, 6), facecolor="#0a0a0c")
for i, fi in enumerate([0, 7, 15, 23]):
    ax[0, i].imshow(surf_frames[fi][0].T, cmap="inferno", origin="lower")
    ax[0, i].set_title(f"Granulation f={fi}", color="white", fontsize=10); ax[0, i].axis("off")
    ax[1, i].imshow(front_frames[fi][0].T, cmap="inferno", origin="lower", aspect="auto")
    ax[1, i].set_title(f"Front Plumes f={fi}", color="white", fontsize=10); ax[1, i].axis("off")
plt.tight_layout()
os.makedirs("out/wip", exist_ok=True)
plt.savefig("out/wip/check_convection.png", dpi=130, facecolor="#0a0a0c")
print("Saved seamless 3-face assets/sim/convection/ and out/wip/check_convection.png")
