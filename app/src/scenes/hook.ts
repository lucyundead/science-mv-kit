// hook — chorus 1, lines 16–19: "How do you know? You read my light: each colour, line and shift I carry through the
// night. You measure, and you show how sure you are; that's how a point of light becomes a star."
// One long plate, the camera travelling along it with the packet: a far star → a CCD pixel (the packet lands) → its
// spectrum (colour, dark lines, a shift) → measurements pile up on a number line; the mean's error bar shrinks as
// σ/√N → the mean, a point of light, opens into a 3D star with its numbers.
// MODEL: 60 simulated measurements of a temperature (true 5,800 K, σ = 300 K per measurement, seeded).
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { clamp, ease, lerp, mulberry32, prog } from '../engine/util';
import { C } from './_gd';
import { LyricScene } from './_lyric';
import { packet, waveRGB } from './_photon';
import { plateCam, plateTransform, resetTransform, W } from './_stage';
import { p3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const STAR0 = { x: -150, y: 470 }, CCD = { x: 700, y: 540 }, SPEC = { x: 1750, y: 540 }, PLOT = { x: 2950, y: 600 }, STAR1 = { x: 3950, y: 520 };
const NM0 = 380, NM1 = 700, SW = 900, SH = 110;
const LINES = [393.4, 396.8, 434.0, 486.1, 517.3, 589.0, 656.3];
const TRUE = 5800, SIG = 300, N = 60;

export default class Hook extends LyricScene {
  meas: number[] = [];
  override setup() { const r = mulberry32(29); for (let i = 0; i < N; i++) { const g = (r() + r() + r() + r() - 2) * Math.sqrt(3); this.meas.push(TRUE + SIG * g); } }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('How do you know', 0), ly.get('each colour, line and shift', 0), ly.get('You measure, and you show'), ly.get('how a point of light becomes')]; }
  override breaks() { return { 'each colour, line': ['I'], "that's how": ['becomes'], 'that’s how': ['becomes'] }; }
  override big() { return ['know', 'light', 'colour', 'shift', 'night', 'measure', 'sure', 'point', 'star'] ; }
  override band(i: number): [number, number, number] { return i % 2 ? [0, 0.52, 2.9] : [0, -0.6, 2.9]; }
  shot(i: number) {
    const s: [number, number, number][][] = [
      [[STAR0.x + 150, 480, 1.4], [STAR0.x + 260, 480, 1.5]],
      [[CCD.x, 540, 1.9], [CCD.x + 40, 540, 2.0]],
      [[SPEC.x, 540, 1.55], [SPEC.x + 60, 540, 1.65]],
      [[1225, 520, 0.82], [1260, 520, 0.8]],   // CCD and spectrum together, big enough to read
      [[PLOT.x, 580, 1.5], [PLOT.x + 30, 580, 1.55]],
      [[PLOT.x + 40, 580, 1.75], [PLOT.x + 60, 580, 1.9]],
      [[3350, 540, 1.25], [3450, 540, 1.3]],
      [[STAR1.x, 540, 1.7], [STAR1.x, 540, 1.95]],
    ];
    const [a, b] = s[Math.min(i, s.length - 1)]!;
    return { a: plateCam(a![0], a![1], a![2], 0.02 * Math.sin(i * 1.7)), b: plateCam(b![0], b![1], b![2], 0) };
  }
  private tStar() { return this.phrases().at(-1)!.at; }
  override sky(t: number) {
    const k = prog(t, this.tStar() - 0.1, this.tStar() + 0.8, ease.outCubic);
    return { sky: 0.35, bg: C('ink'), stars: [
      { c: W(STAR0.x, STAR0.y, -0.3), R: 0.18, temp: 0.62, act: 0.5, seed: 4, glow: 1 },
      ...(k > 0 ? [{ c: W(STAR1.x, STAR1.y, -0.5), R: 1.6 * k, temp: 0.64, act: 0.9, seed: 9, glow: k }] : []),
    ] };
  }

  /** Where the packet is: from the far star to the CCD (phrases 0–1), then it is the data. */
  override world(f: Frame, _o: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), k = prog(t, this.ctx.start, ph[1]!.at + 0.4, ease.inOutSine);
    if (k > 0 && k < 1) {
      const a = W(STAR0.x, STAR0.y, 0.05), b = W(CCD.x, CCD.y, 0.05);
      packet(this.lb, v, p3(lerp(a.x, b.x, k), lerp(a.y, b.y, k), 0.05), p3(b.x - a.x, b.y - a.y, 0), { len: 1.6, lam: 0.2, nm: 560, I: 1.3, t, width: 2.5 });
    }
  }

  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), at = (i: number) => ph[Math.min(i, ph.length - 1)]!.at;
    if (plateTransform(c, v)) {
      // the CCD: a grid of pixels; the packet lands on one, which counts it
      const hit = prog(t, at(1) + 0.3, at(1) + 0.5);
      c.save(); c.translate(CCD.x - 160, CCD.y - 160);
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        const lit = i === 4 && j === 3 ? hit : 0.05 * ((i * 7 + j * 3) % 5) / 5;
        c.fillStyle = `rgba(${Math.round(40 + 215 * lit)},${Math.round(44 + 170 * lit)},${Math.round(52 + 90 * lit)},0.95)`;
        c.fillRect(i * 40 + 2, j * 40 + 2, 36, 36);
      }
      c.font = font(F.archivo(87.5, 800), 24); c.fillStyle = rgba('bone', 0.85); c.fillText('CCD · EACH PIXEL COUNTS PHOTONS', 0, 360);
      c.restore();
      // the spectrum: colour, dark lines, and on "shift" the lines move to the red
      const ks = prog(t, at(2) - 0.2, at(2) + 0.6, ease.outCubic);
      if (ks > 0) {
        const w = ph[2]!.line.words, wsh = w.find((x) => x.w.toLowerCase().startsWith('shift'))!, sh = prog(t, wsh.start, wsh.end + 0.2, ease.inOutCubic) * 9;
        const x0 = SPEC.x - SW / 2, y0 = SPEC.y - SH / 2;
        c.save(); c.globalAlpha = ks;
        const g = c.createLinearGradient(x0, 0, x0 + SW, 0);
        for (let nm = NM0; nm <= NM1; nm += 20) { const [r, gg, b] = waveRGB(nm); g.addColorStop((nm - NM0) / (NM1 - NM0), `rgb(${Math.round(255 * Math.min(1, r))},${Math.round(255 * Math.min(1, gg))},${Math.round(255 * Math.min(1, b))})`); }
        c.fillStyle = g; c.fillRect(x0, y0, SW * ks, SH);
        for (const nm of LINES) { const x = x0 + ((nm - NM0) / (NM1 - NM0)) * SW + sh; c.fillStyle = 'rgba(6,6,8,0.92)'; c.fillRect(x - 3, y0, 6, SH); }
        if (sh > 0.5) { c.strokeStyle = rgba('signal'); c.lineWidth = 4; c.beginPath(); c.moveTo(SPEC.x - 120, y0 - 34); c.lineTo(SPEC.x + 120, y0 - 34); c.lineTo(SPEC.x + 100, y0 - 46); c.stroke();
          c.font = font(F.archivo(87.5, 800), 24); c.fillStyle = rgba('signal'); c.fillText('SHIFT', SPEC.x + 136, y0 - 26); }
        c.font = font(F.archivo(87.5, 800), 24); c.fillStyle = rgba('bone', 0.85); c.fillText('COLOUR · LINES · SHIFT', x0, y0 + SH + 40);
        c.restore();
      }
      // the measurements: a number line of temperature; dots pile up; the mean ± σ/√N
      const km = prog(t, at(4) - 0.2, at(4) + 0.4);
      if (km > 0) {
        const xa = PLOT.x - 380, xb = PLOT.x + 380, X = (T: number) => lerp(xa, xb, (T - 4600) / 2400), base = PLOT.y + 60;
        const n = Math.round(clamp(N * prog(t, at(4), at(6) - 0.3, ease.inOutSine), 1, N));
        c.save(); c.globalAlpha = km;
        c.strokeStyle = rgba('bone', 0.7); c.lineWidth = 2; c.beginPath(); c.moveTo(xa, base); c.lineTo(xb, base); c.stroke();
        c.font = font(F.archivo(87.5, 700), 22); c.fillStyle = rgba('bone', 0.8);
        for (const T of [5000, 5500, 6000, 6500]) { c.fillText(`${T.toLocaleString('en-US')} K`, X(T) - 36, base + 34); c.fillRect(X(T) - 1, base, 2, 10); }
        const bins = new Map<number, number>();
        for (let i = 0; i < n; i++) { const b = Math.round((this.meas[i]! - 4600) / 60); const h = bins.get(b) ?? 0; bins.set(b, h + 1);
          c.fillStyle = rgba('ice', 0.9); c.beginPath(); c.arc(X(4600 + b * 60), base - 12 - h * 14, 6, 0, Math.PI * 2); c.fill(); }
        const mean = this.meas.slice(0, n).reduce((a, b) => a + b, 0) / n, err = SIG / Math.sqrt(n);
        const ke = prog(t, at(5), at(5) + 0.4);
        if (ke > 0) {
          const y = base - 175;
          c.globalAlpha = km * ke; c.strokeStyle = rgba('signal'); c.lineWidth = 4;
          c.beginPath(); c.moveTo(X(mean - err), y); c.lineTo(X(mean + err), y); c.moveTo(X(mean - err), y - 14); c.lineTo(X(mean - err), y + 14); c.moveTo(X(mean + err), y - 14); c.lineTo(X(mean + err), y + 14); c.stroke();
          c.fillStyle = rgba('signal'); c.beginPath(); c.arc(X(mean), y, 9, 0, Math.PI * 2); c.fill();
          c.font = font(F.archivo(100, 900), 40); c.fillText(`${Math.round(mean / 10) * 10} ± ${Math.round(err)} K`, X(mean) + 30, y + 14);
          c.font = font(F.serif(600, true), 38); c.fillStyle = rgba('bone'); c.fillText(`± σ/√N   N = ${n}`, xb - 120, base + 84);
        }
        c.restore();
      }
      // the star's numbers
      const kn = prog(t, this.tStar() + 0.4, this.tStar() + 0.9, ease.outCubic);
      if (kn > 0) {
        c.save(); c.globalAlpha = kn; c.font = font(F.archivo(87.5, 800), 30); c.fillStyle = rgba('bone');
        ['T = 5,800 K', 'R = 1 R☉', 'L = 1 L☉', 'M = 1 M☉'].forEach((s, k) => c.fillText(s, STAR1.x + 230, STAR1.y - 90 + k * 44));
        c.restore();
      }
    }
    resetTransform(c);
    if (t > at(4) - 0.2) mono(c, 'MODEL · 60 SIMULATED MEASUREMENTS, σ = 300 K EACH', 1778, 1040, { col: rgba('bone', 0.6), size: 13, keep: true, align: 'right' });
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.6, grain: 0.03, vignette: 0.42 }; }
}
