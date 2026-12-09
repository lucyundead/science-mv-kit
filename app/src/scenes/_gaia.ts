// Real Gaia DR3 6D solar neighbourhood loader + 3D procedural ESA Gaia spacecraft geometry.
// Data: assets/real/gaia_dr3_6d/gaia_6d.json (ESA/Gaia/DPAC via GAVO).
// Spacecraft geometry: 10.2 m circular sunshield (12 panels), hexagonal payload module,
// thermal tent, dual telescope apertures separated by the 106.5 deg basic angle [ESA25].
import * as THREE from 'three';
import type { LineBatch } from '../engine/lines';
import { clamp, TAU } from '../engine/util';
import { C, mixC, type RGB } from './_gd';
import { p3, type P3, type View } from './_world';

export interface Gaia6D {
  n_total: number;
  n_uv: number;
  n_snail: number;
  med_vphi: number;
  uv_range: [number, number, number, number];
  uv_grid: number[][];
  uv_stars: [number, number][];
  snail_range: [number, number, number, number];
  snail_vphi: number[][];
  snail_mask: number[][];
  snail_stars: [number, number, number][];
}

let cache: Promise<Gaia6D> | null = null;
export const loadGaia6D = () => (cache ??= fetch('/assets/real/gaia_dr3_6d/gaia_6d.json').then((r) => r.json() as Promise<Gaia6D>));

function rotP(p: P3, yaw: number, pitch: number, roll: number): P3 {
  let { x, y, z } = p;
  const cr = Math.cos(roll), sr = Math.sin(roll);
  [x, y] = [x * cr - y * sr, x * sr + y * cr];
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  [y, z] = [y * cp - z * sp, y * sp + z * cp];
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  return { x: x * cy + z * sy, y, z: -x * sy + z * cy };
}

/** Draw the 3D ESA Gaia spacecraft in crisp technical line work + glowing scanning cones.
 *  eyeOpen: 1 = active science scanning; 0 = science ended / eye closed (15 Jan -> 27 Mar 2025). */
export function drawGaiaCraft(
  lb: LineBatch,
  center: P3,
  scale: number,
  rot: { yaw: number; pitch: number; roll: number },
  o: { spin?: number; eyeOpen?: number; alpha?: number } = {},
) {
  const a = clamp(o.alpha ?? 1);
  if (a <= 0.005) return;
  const spin = o.spin ?? 0;
  const eye = clamp(o.eyeOpen ?? 1);
  const T = (lx: number, ly: number, lz: number): P3 => {
    // spin around spacecraft symmetry axis (+y)
    const cs = Math.cos(spin), ss = Math.sin(spin);
    const sx = lx * cs - lz * ss, sz = lx * ss + lz * cs;
    const r = rotP(p3(sx * scale, ly * scale, sz * scale), rot.yaw, rot.pitch, rot.roll);
    return p3(center.x + r.x, center.y + r.y, center.z + r.z);
  };
  const seg = (a0: P3, b0: P3, w: number, col: RGB, al = a) => lb.seg(a0.x, a0.y, a0.z, b0.x, b0.y, b0.z, w, ...col, al);

  const shieldCol = mixC(C('graphite', 0.9), C('silver', 1.15), 0.35 + 0.65 * eye);
  const bodyCol = mixC(C('ash', 0.7), C('bone', 1.2), 0.3 + 0.7 * eye);
  const goldCol = mixC(C('ash', 0.4), C('gold', 1.5), 0.25 + 0.75 * eye);

  // 1. Deployable 10.2 m circular sunshield (R = 5.1 m, 12-panel polygon + inner ring + radial ribs)
  const R = 5.1, rIn = 1.9, N = 12;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU;
    const pOut0 = T(R * Math.cos(a0), -0.4, R * Math.sin(a0));
    const pOut1 = T(R * Math.cos(a1), -0.4, R * Math.sin(a1));
    const pMid0 = T(3.6 * Math.cos(a0), -0.4, 3.6 * Math.sin(a0));
    const pMid1 = T(3.6 * Math.cos(a1), -0.4, 3.6 * Math.sin(a1));
    const pIn0 = T(rIn * Math.cos(a0), -0.35, rIn * Math.sin(a0));
    const pIn1 = T(rIn * Math.cos(a1), -0.35, rIn * Math.sin(a1));
    seg(pOut0, pOut1, 2.2, shieldCol, a);
    seg(pMid0, pMid1, 1.1, shieldCol, a * 0.6);
    seg(pIn0, pIn1, 1.6, goldCol, a * 0.9);
    seg(pIn0, pOut0, 1.5, shieldCol, a * 0.85);
  }

  // 2. Central thermal tent & payload cylinder (R = 1.75 m, height 2.9 m, 12 verticals + 3 rings)
  const hBot = -0.3, hMid = 1.2, hTop = 2.65;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU;
    const r0 = 1.8, r1 = 1.65, r2 = 1.35;
    const b0 = T(r0 * Math.cos(a0), hBot, r0 * Math.sin(a0));
    const b1 = T(r0 * Math.cos(a1), hBot, r0 * Math.sin(a1));
    const m0 = T(r1 * Math.cos(a0), hMid, r1 * Math.sin(a0));
    const m1 = T(r1 * Math.cos(a1), hMid, r1 * Math.sin(a1));
    const t0 = T(r2 * Math.cos(a0), hTop, r2 * Math.sin(a0));
    const t1 = T(r2 * Math.cos(a1), hTop, r2 * Math.sin(a1));
    seg(b0, b1, 1.7, bodyCol, a);
    seg(m0, m1, 1.4, bodyCol, a * 0.8);
    seg(t0, t1, 1.8, bodyCol, a);
    if (i % 2 === 0) {
      seg(b0, m0, 1.5, bodyCol, a * 0.85);
      seg(m0, t0, 1.5, bodyCol, a * 0.85);
    }
  }
  // Top dome cap
  const apex = T(0, hTop + 0.35, 0);
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * TAU;
    seg(T(1.35 * Math.cos(a0), hTop, 1.35 * Math.sin(a0)), apex, 1.2, bodyCol, a * 0.65);
  }

  // 3. Dual telescope apertures separated by the 106.5 deg basic angle + scanning light beams
  const basicAngle = (106.5 * Math.PI) / 180;
  for (const ang of [-basicAngle / 2, basicAngle / 2]) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const tx = -sa, tz = ca; // tangent
    const cx = 1.62 * ca, cz = 1.62 * sa;
    const w = 0.55, h = 0.38;
    const c0 = T(cx - tx * w, hMid - h, cz - tz * w);
    const c1 = T(cx + tx * w, hMid - h, cz + tz * w);
    const c2 = T(cx + tx * w, hMid + h, cz + tz * w);
    const c3 = T(cx - tx * w, hMid + h, cz - tz * w);
    const apCol = mixC(C('graphite', 0.6), C('ice', 1.9), eye);
    seg(c0, c1, 2.2, apCol, a);
    seg(c1, c2, 2.2, apCol, a);
    seg(c2, c3, 2.2, apCol, a);
    seg(c3, c0, 2.2, apCol, a);
    if (eye > 0.02) {
      // Twin field-of-view light fans sweeping out into space
      const len = 14.0 * eye;
      const spread = 1.6 * eye;
      const f0 = T(cx + ca * len - tx * spread, hMid - spread * 0.5, cz + sa * len - tz * spread);
      const f1 = T(cx + ca * len + tx * spread, hMid - spread * 0.5, cz + sa * len + tz * spread);
      const f2 = T(cx + ca * len + tx * spread, hMid + spread * 0.5, cz + sa * len + tz * spread);
      const f3 = T(cx + ca * len - tx * spread, hMid + spread * 0.5, cz + sa * len - tz * spread);
      const beamCol = C('ice', 1.3 * eye);
      seg(c0, f0, 1.3, beamCol, a * 0.55 * eye);
      seg(c1, f1, 1.3, beamCol, a * 0.55 * eye);
      seg(c2, f2, 1.3, beamCol, a * 0.55 * eye);
      seg(c3, f3, 1.3, beamCol, a * 0.55 * eye);
    }
  }
}

/** A shaded ESA Gaia: the 10.2 m twelve-sided deployable sunshield (solar cells on the Sun-facing underside, foil on
 *  top), the service module, and the black thermal tent over the payload with its two telescope apertures
 *  (1.45 m × 0.5 m) 106.5° apart, the "basic angle" (Gaia Collaboration, Prusti+16). 1 unit = 1 m. The spin axis is
 *  vertical (one turn per 6 h). The Sun lights the shield from below; a faint fill keeps the dark tent readable. */
export class GaiaModel {
  lights: [THREE.Light, number][] = [];
  scene = new THREE.Scene();
  root = new THREE.Group();
  spinG = new THREE.Group();
  eye: THREE.MeshBasicMaterial;
  mats: THREE.Material[] = [];
  constructor() {
    const std = (color: number, metalness: number, roughness: number) => {
      const m = new THREE.MeshStandardMaterial({ color, metalness, roughness, transparent: true });
      this.mats.push(m);
      return m;
    };
    // procedural surfaces after ESA's spacecraft images: crinkled gold MLI with panel seams on the sunshield's top,
    // the Sun-facing side = blue solar cells inside silver insulation panels, black kapton tent, radiators on the SVM
    const tex = (w: number, h: number, paint: (c: CanvasRenderingContext2D, rnd: () => number) => void) => {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      let sd = 1913; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      paint(cv.getContext('2d')!, rnd);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    };
    const seams = (c: CanvasRenderingContext2D, n: number, col: string) => {
      c.strokeStyle = col; c.lineWidth = 3;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; c.beginPath(); c.moveTo(512, 512); c.lineTo(512 + 512 * Math.cos(a), 512 + 512 * Math.sin(a)); c.stroke(); }
    };
    const topTex = tex(1024, 1024, (c, rnd) => {
      c.fillStyle = '#b8913e'; c.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 2600; i++) {   // crinkles: short light and dark strokes
        const x = rnd() * 1024, y = rnd() * 1024, a = rnd() * 6.28, l = 8 + 30 * rnd();
        c.strokeStyle = rnd() < 0.5 ? `rgba(255,236,170,${0.15 + 0.25 * rnd()})` : `rgba(70,45,10,${0.15 + 0.25 * rnd()})`;
        c.lineWidth = 1 + 2 * rnd(); c.beginPath(); c.moveTo(x, y); c.lineTo(x + l * Math.cos(a), y + l * Math.sin(a)); c.stroke();
      }
      seams(c, 12, 'rgba(60,40,10,0.7)');
      c.fillStyle = '#3a3a40'; c.beginPath(); c.arc(512, 512, 175, 0, 6.283); c.fill();
    });
    const botTex = tex(1024, 1024, (c, rnd) => {
      c.fillStyle = '#c9ccd2'; c.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 1800; i++) { c.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '90,95,110'},${0.08 + 0.12 * rnd()})`; c.fillRect(rnd() * 1024, rnd() * 1024, 4 + 20 * rnd(), 2 + 6 * rnd()); }
      seams(c, 12, 'rgba(80,84,96,0.8)');
      // solar cells: the inner disc (fixed arrays on the SVM floor and the first ring)
      c.save(); c.beginPath(); c.arc(512, 512, 250, 0, 6.283); c.clip();
      c.fillStyle = '#16245a'; c.fillRect(0, 0, 1024, 1024);
      c.strokeStyle = 'rgba(150,170,220,0.5)'; c.lineWidth = 1.5;
      for (let x = 262; x < 762; x += 14) { c.beginPath(); c.moveTo(x, 262); c.lineTo(x, 762); c.stroke(); }
      for (let y = 262; y < 762; y += 22) { c.beginPath(); c.moveTo(262, y); c.lineTo(762, y); c.stroke(); }
      c.restore();
    });
    const tentTex = tex(1024, 256, (c, rnd) => {
      c.fillStyle = '#17171c'; c.fillRect(0, 0, 1024, 256);
      for (let i = 0; i < 24; i++) { c.fillStyle = 'rgba(90,90,100,0.35)'; c.fillRect((i / 24) * 1024, 0, 3, 256); }
      for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(140,140,155,${0.05 + 0.1 * rnd()})`; c.fillRect(rnd() * 1024, rnd() * 256, 2 + 10 * rnd(), 1 + 3 * rnd()); }
    });
    const svmTex = tex(512, 128, (c, rnd) => {
      c.fillStyle = '#b9bcc4'; c.fillRect(0, 0, 512, 128);
      for (let i = 0; i < 6; i++) { c.fillStyle = '#e8eaef'; c.fillRect(i * 85 + 12, 16, 60, 96); c.strokeStyle = 'rgba(60,64,72,0.6)'; c.strokeRect(i * 85 + 12, 16, 60, 96); }
      for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(60,64,72,${0.1 * rnd()})`; c.fillRect(rnd() * 512, rnd() * 128, 3, 3); }
    });
    const tx = (color: number, metalness: number, roughness: number, map: THREE.Texture) => {
      const m = new THREE.MeshStandardMaterial({ color, metalness, roughness, map, transparent: true }); this.mats.push(m); return m;
    };
    const foil = tx(0xffffff, 0.75, 0.3, topTex), cells = tx(0xffffff, 0.45, 0.35, botTex), rim = std(0x6d6d70, 0.6, 0.45);
    const silver = tx(0xffffff, 0.7, 0.32, svmTex), kapton = tx(0xffffff, 0.2, 0.55, tentTex), cap = std(0x2a2a30, 0.3, 0.6);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.1, 0.06, 48, 1), [rim, foil, cells]);
    const svm = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.9, 6), silver);
    svm.position.y = 0.48;
    const tent = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.75, 1.7, 40, 1, false), [kapton, cap, kapton]);
    tent.position.y = 0.93 + 0.85;
    this.eye = new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const a of [0, (106.5 * Math.PI) / 180]) {
      const ap = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.5), this.eye);
      ap.position.set(1.76 * Math.sin(a), 1.95, 1.76 * Math.cos(a));
      ap.rotation.y = a;
      this.spinG.add(ap);
    }
    this.spinG.add(shield, svm, tent);
    this.root.add(this.spinG);
    this.scene.add(this.root);
    const sun = new THREE.DirectionalLight(0xfff2dc, 2.6); sun.position.set(3, -6, 2);
    const fill = new THREE.DirectionalLight(0x9fb4ff, 1.0); fill.position.set(-3, 5, 6);
    const amb = new THREE.AmbientLight(0xffffff, 0.22);
    this.lights = [[sun, 2.6], [fill, 1.0], [amb, 0.22]];
    this.scene.add(sun, fill, amb);
  }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View,
    o: { c: P3; scale?: number; yaw?: number; pitch?: number; roll?: number; spin?: number; eyeOpen?: number; I?: number; dim?: number }) {
    const I = o.I ?? 1;
    if (I <= 0.002) return;
    // dim darkens her and keeps her solid (I fades her opacity: right for a cut, wrong over a starry sky)
    for (const [l, k] of this.lights) l.intensity = k * (o.dim ?? 1);
    for (const m of this.mats) m.opacity = Math.min(1, I);
    this.eye.opacity = 0.9 * (o.eyeOpen ?? 1) * Math.min(1, I);
    this.root.position.set(o.c.x, o.c.y, o.c.z);
    const s = o.scale ?? 1;
    this.root.scale.set(s, s, s);
    this.root.rotation.set(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0);
    this.spinG.rotation.y = o.spin ?? 0;
    this.scene.updateMatrixWorld(true);
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    renderer.render(this.scene, view.cam);
  }
}
