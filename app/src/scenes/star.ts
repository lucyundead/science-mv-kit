// star — lines 12–14 (Week 3: stellar structure). The Sun cut open (core to 0.25 R, radiative zone, convection zone
// from 0.71 R: Christensen-Dalsgaard et al. 1991; Bahcall et al. 2005).
//   "Then weight pulls in and pressure pushes out: the two hold tight;": gravity arrows in, pressure arrows out;
//          hydrostatic equilibrium dP/dr = −Gmρ/r².
//   "four hydrogens make helium; lost mass becomes my light.": in the core, 4 ¹H → ⁴He; 0.7 % of the mass becomes
//          energy, E = Δmc² (4 × 1.007825 u → 4.002603 u: Δm/m = 0.71 %). Our packet is born.
//   "Out of the Sun I zigzag for an age, then boil up through;": a random walk through the radiative zone (energy takes
//          ~1.7 × 10⁵ yr to reach the surface: Mitalas & Sills 1992, ApJ 401, 759), then the convection cells carry it up.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, hash, lerp, mulberry32, prog, TAU } from '../engine/util';
import { C } from './_gd';
import { LyricScene, type Ph } from './_lyric';
import { orbCam, p3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const O = p3(), R = 4;

export default class Star extends LyricScene {
  walk: { x: number; y: number }[] = [];
  override setup() {
    const r = mulberry32(17); let x = 0, y = 0;
    this.walk.push({ x, y });
    while (Math.hypot(x, y) < 0.71) { const a = r() * TAU, s = 0.035; x += Math.cos(a) * s; y += Math.sin(a) * s; if (Math.hypot(x, y) < 0.25 || r() < 0.5 || this.walk.length % 3) this.walk.push({ x, y }); }
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Then weight pulls in'), ly.get('four hydrogens make'), ly.get('Out of the Sun I zigzag')]; }
  override big() { return ['weight', 'pressure', 'tight', 'helium', 'light', 'zigzag', 'boil']; }
  shot(i: number) {
    const s = [
      [orbCam(O, 0.55, 0.12, 17, 40), orbCam(O, 0.62, 0.14, 15.5, 40)],
      [orbCam(O, 0.7, 0.1, 14.5, 40), orbCam(O, 0.76, 0.1, 13.5, 40)],
      [orbCam(O, 0.6, 0.25, 19, 40), orbCam(O, 0.52, 0.27, 18, 40)],
      [orbCam(O, 1.3, 0.1, 10.5, 40), orbCam(O, 1.32, 0.1, 9.6, 40)],
      [orbCam(O, 1.3, 0.16, 11, 40), orbCam(O, 1.25, 0.14, 12, 40)],
      [orbCam(O, 0.62, 0.1, 15, 40), orbCam(O, 0.66, 0.1, 13, 40)],
      [orbCam(O, 0.45, 0.2, 13, 40), orbCam(O, 0.4, 0.22, 12, 40)],
    ][Math.min(i, 6)]!;
    return { a: s[0]!, b: s[1] };
  }
  override sky() { return { sky: 0.15, bg: C('ink'), stars: [{ c: O, R, temp: 0.62, act: 0.8, seed: 3, cut: 1, cutYaw: 0.75, core: 0.25, conv: 0.71, glow: 0.8 }] }; }

  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), q = v.proj(O);
    const at = (i: number) => ph[Math.min(i, ph.length - 1)]!.at;
    if (q) {
      const Rp = R * q.s;
      // gravity in, pressure out (phrases 0–2)
      const ka = prog(t, at(0) - 0.2, at(0) + 0.4) * (1 - prog(t, at(3) - 0.3, at(3)));
      const kg = prog(t, ph[0]!.line.words[1]!.start, ph[0]!.line.words[1]!.end, ease.outCubic), kp = prog(t, at(1), at(1) + 0.6, ease.outCubic);
      const arrow = (x0: number, y0: number, x1: number, y1: number, col: string, a: number) => {
        if (a <= 0.01) return;
        const an = Math.atan2(y1 - y0, x1 - x0), hl = 16;
        c.save(); c.globalAlpha = a; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - hl * Math.cos(an - 0.45), y1 - hl * Math.sin(an - 0.45)); c.lineTo(x1 - hl * Math.cos(an + 0.45), y1 - hl * Math.sin(an + 0.45)); c.closePath(); c.fill(); c.restore();
      };
      if (ka > 0) for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU + 0.3, cx = Math.cos(a), cy = Math.sin(a), r0 = Rp * (k % 2 ? 0.55 : 1.25);
        if (k % 2 === 0) arrow(q.x + cx * r0 * 1.3, q.y + cy * r0 * 1.3, q.x + cx * r0, q.y + cy * r0, rgba('signal'), ka * kg);
        else arrow(q.x + cx * r0, q.y + cy * r0, q.x + cx * r0 * (1 + 0.55 * kp), q.y + cy * r0 * (1 + 0.55 * kp), rgba('ice'), ka * kp);
      }
      const ke = prog(t, at(2), at(2) + 0.5, ease.outCubic) * (1 - prog(t, at(3) - 0.3, at(3)));
      if (ke > 0) {
        c.save(); c.globalAlpha = ke; c.fillStyle = rgba('bone'); c.font = font(F.serif(600, true), 80); c.fillText('dP/dr = −Gmρ / r²', 140, 250);
        c.font = font(F.archivo(87.5, 700), 30); c.fillStyle = rgba('bone', 0.92); c.fillText('HYDROSTATIC EQUILIBRIUM', 144, 300); c.restore();
        mono(c, 'GRAVITY (IN) = PRESSURE (OUT), AT EVERY RADIUS', 146, 334, { col: rgba('bone', 0.6), size: 15, keep: true });
      }
      // fusion in the core (phrases 3–4): four protons meet; one helium nucleus; 0.7 % of the mass leaves as light
      const kf = prog(t, at(3) - 0.2, at(3) + 0.3) * (1 - prog(t, at(5) - 0.3, at(5)));
      const qc = q;
      if (kf > 0) {
        const w = ph[3]!.line.words, m = prog(t, w[0]!.start, w[3]!.end, ease.inOutCubic), s = Math.max(24, Rp * 0.05);
        c.save(); c.globalAlpha = kf;
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * TAU + 0.7 + t * 0.3, d = lerp(s * 5, s * 0.6, m);
          const x = qc.x + Math.cos(a) * d, y = qc.y + Math.sin(a) * d;
          c.fillStyle = rgba(m > 0.95 && k >= 2 ? 'ash' : 'signal'); c.beginPath(); c.arc(x, y, s * 0.55, 0, TAU); c.fill();
          c.fillStyle = rgba('ink'); c.font = font(F.archivo(87.5, 800), s * 0.6); c.textAlign = 'center'; c.fillText(m > 0.95 && k >= 2 ? 'n' : 'p', x, y + s * 0.22);
        }
        c.textAlign = 'left'; c.fillStyle = rgba('bone'); c.font = font(F.serif(600, true), 76); c.fillText('4 ¹H → ⁴He + energy', 140, 250);
        const kl = prog(t, at(4), at(4) + 0.5, ease.outCubic);
        c.globalAlpha = kf * kl; c.font = font(F.archivo(100, 900), 48); c.fillStyle = rgba('signal'); c.fillText('0.7 % OF THE MASS → LIGHT', 144, 316);
        c.font = font(F.serif(600, true), 60); c.fillStyle = rgba('bone'); c.fillText('E = Δm c²', 144, 392);
        c.restore();
        // the packet is born: a flash on "light"
        const wl = ph[4]!.line.words.at(-1)!, kb = prog(t, wl.start, wl.start + 0.3);
        if (kb > 0) { this.fx.seg2(qc.x, qc.y, qc.x + 0.01, qc.y, 30 * kb, [2.4, 2.0, 1.4], 1); }
      }
      // the random walk out to 0.71 R (phrase 5), then convection (phrase 6)
      const kw = prog(t, at(5) - 0.2, at(5) + 0.2);
      if (kw > 0) {
        const n = Math.floor(this.walk.length * prog(t, at(5), ph[5]!.end, ease.inOutSine));
        c.save(); c.globalAlpha = kw; c.strokeStyle = rgba('signal', 0.9); c.lineWidth = 2; c.beginPath();
        for (let k = 0; k <= n && k < this.walk.length; k++) { const p = this.walk[k]!; const x = qc.x + p.x * Rp, y = qc.y + p.y * Rp; k ? c.lineTo(x, y) : c.moveTo(x, y); }
        c.stroke();
        c.strokeStyle = rgba('bone', 0.35); c.setLineDash([6, 8]); c.lineWidth = 1.5;
        c.beginPath(); c.arc(qc.x, qc.y, 0.71 * Rp, 0, TAU); c.stroke(); c.setLineDash([]);
        c.font = font(F.archivo(87.5, 800), 40); c.fillStyle = rgba('bone'); c.fillText('~170,000 YEARS', 140, 250);
        mono(c, 'TO RANDOM-WALK OUT OF THE CORE · MITALAS & SILLS 1992', 144, 284, { col: rgba('bone', 0.6), size: 15, keep: true });
        const kc = prog(t, at(6), at(6) + 0.4);
        if (kc > 0) {
          for (let k = 0; k < 14; k++) {   // convection cells: rolling loops between 0.71 R and the surface
            const a = (k / 14) * TAU, rr = 0.855 * Rp, x = qc.x + Math.cos(a) * rr, y = qc.y + Math.sin(a) * rr, rc = 0.12 * Rp;
            const ph0 = t * 2.2 * (k % 2 ? 1 : -1) + hash(k, 1) * TAU;
            c.strokeStyle = rgba('ember', 0.85 * kc); c.lineWidth = 3;
            c.beginPath(); c.arc(x, y, rc, ph0, ph0 + 4.6); c.stroke();
          }
          c.font = font(F.archivo(87.5, 800), 36); c.fillStyle = rgba('ember', kc); c.fillText('CONVECTION: HOT GAS RISES', 144, 340);
        }
        c.restore();
      }
      // labels of the zones
      const kz = prog(t, at(0), at(0) + 0.6) * (1 - prog(t, at(3) - 0.3, at(3)));
      if (kz > 0) {
        mono(c, 'CORE · 15 MILLION K', q.x - Rp * 0.1, q.y + Rp * 0.12, { col: rgba('bone', 0.8 * kz), size: 15, keep: true });
      }
    }
    this.sing(c, t, v);
  }
  override place(_i: number, _p: Ph) { return null; }
  override post(): PostOverrides { return { bloom: 0.62, grain: 0.03, vignette: 0.45 }; }
  override world(_f: Frame, _o: THREE.WebGLRenderTarget, _v: View) {}
}
