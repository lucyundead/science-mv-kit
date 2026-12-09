// Shared galactic visual primitives: translucent 3D dark-matter halo contours,
// solar orbital lap traces, and real Gaia DR3 (U, V) / (z, v_z) Antoja phase-spiral plotters.
import type { LineBatch } from '../engine/lines';
import { rgba } from '../engine/palette';
import { clamp, TAU } from '../engine/util';
import { C, type RGB } from './_gd';
import type { Gaia6D } from './_gaia';
import type { Plot3D } from './_plot3d';
import { mono, type C2 } from './_stellar';
import { p3, type P3, type View } from './_world';

/** Translucent 3D dark-matter halo potential contours enclosing the disc. */
export function drawHaloShells(lb: LineBatch, center: P3, radii: number[], k: number, o: { yaw?: number; col?: RGB } = {}) {
  const a = clamp(k);
  if (a <= 0.004) return;
  const yaw = o.yaw ?? 0;
  const col = o.col ?? C('halo', 1.1);
  for (let ri = 0; ri < radii.length; ri++) {
    const R = radii[ri]!;
    const fade = a * (0.28 - ri * 0.055);
    if (fade <= 0.01) continue;
    // 3 orthogonal meridians + equator
    const N = 72;
    for (let m = 0; m < 4; m++) {
      const pts: P3[] = [];
      const ang = yaw + (m * Math.PI) / 4;
      for (let i = 0; i <= N; i++) {
        const th = (i / N) * TAU;
        if (m === 0) {
          pts.push(p3(center.x + R * Math.cos(th), center.y, center.z + R * Math.sin(th)));
        } else {
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const x = R * Math.cos(th), y = R * Math.sin(th);
          pts.push(p3(center.x + x * ca, center.y + y, center.z + x * sa));
        }
      }
      lb.polyline(pts, m === 0 ? 1.5 : 1.05, col, fade);
    }
  }
}

/** Draw the Sun's clockwise galactic orbit laps at radius r0 (kpc) with subtle epicyclic rosette precession. */
export function drawOrbitLaps(
  lb: LineBatch,
  r0: number,
  lapsShown: number,
  phase: number,
  k: number,
  o: { center?: P3; ecc?: number; zAmp?: number; col?: RGB; w?: number } = {},
) {
  const a = clamp(k);
  if (a <= 0.004 || lapsShown <= 0.01) return;
  const ctr = o.center ?? p3();
  const ecc = o.ecc ?? 0.045;
  const zAmp = o.zAmp ?? 0.14;
  const col = o.col ?? C('gold', 1.35);
  const w = o.w ?? 2.2;
  const steps = Math.min(900, Math.max(48, Math.round(lapsShown * 72)));
  const totalAng = lapsShown * TAU;
  const pts: P3[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const phi = phase - totalAng * (1 - u);
    const r = r0 * (1 + ecc * Math.cos(1.38 * phi));
    // Clockwise from +y (NGP) => theta = -phi, Three.js (x, y_up, z) = (r cos th, z_osc, -r sin th)
    const th = -phi;
    const y = zAmp * Math.sin(2.9 * phi);
    pts.push(p3(ctr.x + r * Math.cos(th), ctr.y + y, ctr.z - r * Math.sin(th)));
  }
  // Taper alpha from faint tail to glowing head
  for (let i = 1; i < pts.length; i++) {
    const u = i / pts.length;
    const p0 = pts[i - 1]!, p1 = pts[i]!;
    const segA = a * (0.08 + 0.92 * u * u);
    lb.seg(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, w * (0.65 + 0.6 * u), ...col, segA);
  }
}

const uvTexCache = new WeakMap<Gaia6D, HTMLCanvasElement>();
const snailTexCache = new WeakMap<Gaia6D, HTMLCanvasElement>();

function getUvCanvas(gaia: Gaia6D): HTMLCanvasElement {
  let cv = uvTexCache.get(gaia);
  if (cv) return cv;
  const G = gaia.uv_grid, nx = G.length, ny = G[0]!.length;
  cv = document.createElement('canvas'); cv.width = nx; cv.height = ny;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(nx, ny);
  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      const val = G[ix]![iy]!;
      const hot = clamp((val - 0.12) / 0.88);
      const px = ((ny - 1 - iy) * nx + ix) * 4;
      img.data[px] = Math.round(lerp(180, 255, hot));
      img.data[px + 1] = Math.round(lerp(55, 215, hot));
      img.data[px + 2] = Math.round(lerp(18, 115, hot * hot));
      img.data[px + 3] = Math.round(clamp(hot * 1.1) * 215);
    }
  }
  ctx.putImageData(img, 0, 0);
  uvTexCache.set(gaia, cv);
  return cv;
}

function getSnailCanvas(gaia: Gaia6D): HTMLCanvasElement {
  let cv = snailTexCache.get(gaia);
  if (cv) return cv;
  const V = gaia.snail_vphi, M = gaia.snail_mask, nx = V.length, ny = V[0]!.length;
  cv = document.createElement('canvas'); cv.width = nx; cv.height = ny;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(nx, ny);
  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      if (!M[ix]![iy]) continue;
      const dv = V[ix]![iy]!;
      const mag = clamp(Math.abs(dv));
      const px = ((ny - 1 - iy) * nx + ix) * 4;
      if (dv >= 0) {
        img.data[px] = 255;
        img.data[px + 1] = Math.round(215 - 115 * mag);
        img.data[px + 2] = Math.round(130 - 105 * mag);
      } else {
        img.data[px] = Math.round(145 - 95 * mag);
        img.data[px + 1] = Math.round(205 - 65 * mag);
        img.data[px + 2] = 255;
      }
      img.data[px + 3] = Math.round((0.36 + 0.62 * mag) * 235);
    }
  }
  ctx.putImageData(img, 0, 0);
  snailTexCache.set(gaia, cv);
  return cv;
}

function lerp(a: number, b: number, k: number) { return a + (b - a) * k; }

/** Render real Gaia DR3 (U, V) solar-neighbourhood moving groups on a 3D Plot3D plane [Dehnen00; Katz18]. */
export function drawGaiaUV(c: C2, v: View, plot: Plot3D, gaia: Gaia6D | null, k: number) {
  const a = clamp(k);
  if (!gaia || a <= 0.01) return;
  const [u0, u1, v0, v1] = gaia.uv_range;
  const pTL = v.proj(plot.P(u0, v1, 0.02)), pBR = v.proj(plot.P(u1, v0, 0.02));
  c.save();
  if (pTL && pBR) {
    c.globalAlpha = a * 0.92;
    c.imageSmoothingEnabled = true;
    c.drawImage(getUvCanvas(gaia), pTL.x, pTL.y, pBR.x - pTL.x, pBR.y - pTL.y);
  }
  c.globalAlpha = a;
  // Crisp individual real Gaia DR3 stars on top
  c.fillStyle = rgba('bone', 0.45);
  const step = Math.max(1, Math.floor(gaia.uv_stars.length / 2400));
  for (let i = 0; i < gaia.uv_stars.length; i += step) {
    const [uu, vv] = gaia.uv_stars[i]!;
    const q = v.proj(plot.P(uu, vv, 0.05));
    if (q) c.fillRect(q.x - 1, q.y - 1, 2.0, 2.0);
  }
  const groups: [number, number, string, 'signal' | 'ice' | 'gold'][] = [
    [-32, -50, 'HERCULES STREAM (BAR RESONANCE)', 'signal'],
    [-38, -18, 'HYADES', 'gold'],
    [-14, -22, 'PLEIADES', 'ice'],
    [10, 3, 'SIRIUS', 'ice'],
  ];
  for (const [gu, gv, label, col] of groups) {
    const q = v.proj(plot.P(gu, gv, 0.1));
    if (!q) continue;
    c.strokeStyle = rgba(col, 0.92);
    c.lineWidth = col === 'signal' ? 2.4 : 1.3;
    c.beginPath(); c.arc(q.x, q.y, col === 'signal' ? 26 : 11, 0, TAU); c.stroke();
    mono(c, label, q.x + (col === 'signal' ? 32 : 16), q.y + 5, {
      col: rgba(col, 0.96), size: col === 'signal' ? 15 : 12, tracking: 1.2, keep: true,
    });
  }
  c.restore();
}

/** Render real Gaia DR3 (z, v_z) Antoja (2018) phase-space snail colored by <v_phi> on a 3D Plot3D plane. */
export function drawGaiaSnail(c: C2, v: View, plot: Plot3D, gaia: Gaia6D | null, k: number) {
  const a = clamp(k);
  if (!gaia || a <= 0.01) return;
  const [z0, z1, vz0, vz1] = gaia.snail_range;
  const pTL = v.proj(plot.P(z0, vz1, 0.02)), pBR = v.proj(plot.P(z1, vz0, 0.02));
  c.save();
  if (pTL && pBR) {
    c.globalAlpha = a * 0.96;
    c.imageSmoothingEnabled = true;
    c.drawImage(getSnailCanvas(gaia), pTL.x, pTL.y, pBR.x - pTL.x, pBR.y - pTL.y);
  }
  c.globalAlpha = a;
  c.fillStyle = rgba('bone', 0.2);
  const step = Math.max(1, Math.floor(gaia.snail_stars.length / 1500));
  for (let i = 0; i < gaia.snail_stars.length; i += step) {
    const [z, vz] = gaia.snail_stars[i]!;
    const q = v.proj(plot.P(z, vz, 0.05));
    if (q) c.fillRect(q.x - 0.8, q.y - 0.8, 1.6, 1.6);
  }
  c.restore();
}
