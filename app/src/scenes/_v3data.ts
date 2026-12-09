// Typed lazy loaders & offscreen canvas bakers for V3 real astrophysical datasets:
// Eilers+19 Table 1, Sawala+25 P_merge, Gaia DR3 v3 (ellipsoids/Toomre/3D stars),
// Vasiliev+21 Tango for three orbits, AGAMA equipotentials/rosette, m=2 spectrogram, FMM octree.
import type { Gaia6D } from './_gaia';
import { clamp } from '../engine/util';

export interface EilersRC {
  source: string;
  data: { R: number; vc: number; err_lo: number; err_hi: number }[];
}

export interface SawalaPMerge {
  source: string;
  t_gyr: number[];
  p_full_4body: number[];
  p_2body: number[];
  p_mw_m31_m33: number[];
  p_mw_m31_lmc: number[];
}

export interface GaiaV3Data {
  source: string;
  ellipsoids: { bp_rp: number; n: number; sig_r: number; sig_phi: number; sig_z: number; v_lsr: number; s2_r: number }[];
  toomre_disc: [number, number][];
  toomre_halo: [number, number, number, number][];
  stars_3d: [number, number, number, number, number][];
}

export interface TangoOrbits {
  source: string;
  sgr_traj: [number, number, number, number][];
  lmc_traj: [number, number, number, number][];
  lmc_now: [number, number, number];
  sgr_now: [number, number, number];
  mw_reflex_accel: [number, number, number];
  sgr_sky_aitoff: [number, number, number, number][];
}

export interface AgamaExtras {
  source: string;
  vc_R0_kms: number;
  laps: number;
  equipotentials: { R_mid: number; q_phi: number; rz: [number, number][] }[];
  rosette_xyz: [number, number, number][];
}

export interface SpectrogramData {
  source: string;
  R_kpc: number[];
  omega_kms_kpc: number[];
  power: number[][];
}

export interface FmmOctree {
  source: string;
  cells: [number, number, number, number, number][]; // cx, cy, cz, half, depth
}

const cache = new Map<string, Promise<any>>();
export function loadJson<T>(url: string): Promise<T | null> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    cache.set(url, p);
  }
  return p;
}

/** Bake high-res smooth offscreen Canvas for real Gaia DR3 (U, V) moving groups (for true 3D PlaneCard3D!). */
export function bakeGaiaUVCanvas(g: Gaia6D): HTMLCanvasElement {
  const G = g.uv_grid;
  const nx = G.length, ny = G[0]?.length ?? 1;
  const raw = document.createElement('canvas');
  raw.width = nx; raw.height = ny;
  const rc = raw.getContext('2d')!;
  const img = rc.createImageData(nx, ny);
  for (let ix = 0; ix < nx; ix++) {
    const col = G[ix]!;
    for (let iy = 0; iy < ny; iy++) {
      const val = col[iy]!;
      const hot = clamp((val - 0.08) / 0.92, 0, 1);
      const p = ((ny - 1 - iy) * nx + ix) * 4;
      img.data[p]     = Math.round(11 + Math.pow(hot, 0.72) * 244);
      img.data[p + 1] = Math.round(14 + Math.pow(hot, 1.05) * 198);
      img.data[p + 2] = Math.round(22 + Math.pow(hot, 1.85) * 112);
      img.data[p + 3] = Math.round(clamp(Math.pow(hot, 0.85) * 1.25, 0, 1) * 242);
    }
  }
  rc.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = 960; out.height = 640;
  const oc = out.getContext('2d')!;
  oc.fillStyle = '#0b0c12';
  oc.fillRect(0, 0, out.width, out.height);
  oc.imageSmoothingEnabled = true;
  oc.imageSmoothingQuality = 'high';
  oc.drawImage(raw, 0, 0, out.width, out.height);
  // Crisp individual real Gaia DR3 stars directly baked onto the 3D card!
  const [u0, u1, v0, v1] = g.uv_range;
  oc.fillStyle = 'rgba(244, 240, 232, 0.42)';
  const step = Math.max(1, Math.floor(g.uv_stars.length / 3200));
  for (let i = 0; i < g.uv_stars.length; i += step) {
    const [uu, vv] = g.uv_stars[i]!;
    const px = ((uu - u0) / (u1 - u0)) * out.width;
    const py = (1 - (vv - v0) / (v1 - v0)) * out.height;
    oc.fillRect(px - 0.9, py - 0.9, 1.8, 1.8);
  }
  return out;
}

/** Bake high-res smooth offscreen Canvas for real Gaia DR3 (z, v_z) Antoja phase-space snail (for 3D PlaneCard3D!). */
export function bakeGaiaSnailCanvas(g: Gaia6D): HTMLCanvasElement {
  const V = g.snail_vphi, M = g.snail_mask;
  const nx = V.length, ny = V[0]?.length ?? 1;
  const raw = document.createElement('canvas');
  raw.width = nx; raw.height = ny;
  const rc = raw.getContext('2d')!;
  const img = rc.createImageData(nx, ny);
  for (let ix = 0; ix < nx; ix++) {
    const vCol = V[ix]!, mCol = M[ix]!;
    for (let iy = 0; iy < ny; iy++) {
      if (!mCol[iy]) continue;
      // snail_vphi is already normalized to [-1, +1] (residual <v_phi> spiral)!
      const dv = clamp(vCol[iy]!, -1, 1);
      const mag = Math.pow(Math.abs(dv), 0.72);
      const p = ((ny - 1 - iy) * nx + ix) * 4;
      if (dv >= 0) {
        img.data[p]     = 255;
        img.data[p + 1] = Math.round(215 - 115 * mag);
        img.data[p + 2] = Math.round(130 - 110 * mag);
      } else {
        img.data[p]     = Math.round(145 - 100 * mag);
        img.data[p + 1] = Math.round(205 - 65 * mag);
        img.data[p + 2] = 255;
      }
      img.data[p + 3] = Math.round((0.32 + 0.68 * mag) * 242);
    }
  }
  rc.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = 960; out.height = 640;
  const oc = out.getContext('2d')!;
  oc.fillStyle = '#0b0c12';
  oc.fillRect(0, 0, out.width, out.height);
  oc.imageSmoothingEnabled = true;
  oc.imageSmoothingQuality = 'high';
  oc.drawImage(raw, 0, 0, out.width, out.height);
  return out;
}

/** Bake smooth m=2 (R, Omega_p) spiral power spectrogram canvas (Sellwood & Carlberg 2014 style). */
export function bakeSpectrogramCanvas(sp: SpectrogramData): HTMLCanvasElement {
  const nR = sp.R_kpc.length, nW = sp.omega_kms_kpc.length;
  const raw = document.createElement('canvas');
  raw.width = nR; raw.height = nW;
  const rc = raw.getContext('2d')!;
  const img = rc.createImageData(nR, nW);
  for (let iw = 0; iw < nW; iw++) {
    for (let ir = 0; ir < nR; ir++) {
      const v = clamp(Math.pow(sp.power[ir]![iw]!, 0.45), 0, 1);
      const p = ((nW - 1 - iw) * nR + ir) * 4;
      img.data[p]     = Math.round(12 + v * 243);
      img.data[p + 1] = Math.round(16 + Math.pow(v, 1.3) * 185);
      img.data[p + 2] = Math.round(32 + (1 - v) * v * 150 + Math.pow(v, 2.2) * 85);
      img.data[p + 3] = Math.round(clamp(0.15 + v * 0.85, 0, 1) * 255);
    }
  }
  rc.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = 480; out.height = 360;
  const oc = out.getContext('2d')!;
  oc.imageSmoothingEnabled = true;
  oc.imageSmoothingQuality = 'high';
  oc.drawImage(raw, 0, 0, out.width, out.height);
  return out;
}

/** Helper: exact Milky Way bar angle (27 deg, near end in 1st quadrant: Sun at (-R0, 0, 0) in GC coords). */
export const MW_BAR_ANGLE_RAD = (27 * Math.PI) / 180;
