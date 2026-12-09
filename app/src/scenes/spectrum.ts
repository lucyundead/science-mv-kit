// spectrum — lines 2–3 (Week 1: light and the electromagnetic spectrum; blackbody radiation).
// One plate, four shots (one per phrase; _stage.ts). The plate: the electromagnetic spectrum along the top (log λ,
// 16 decades; the visible band 400–700 nm is 0.24 of a decade); under it, left, Planck curves B_λ(T) for Betelgeuse
// (3,600 K, Levesque & Massey 2020) and Rigel (12,100 K, Przybilla et al. 2006), each scaled to its own peak, with
// Wien's law λ_max T = 2.898 mm K (805 nm, infrared; 239 nm, ultraviolet); magnifier lines tie the band's visible
// slice to the chart's visible band; right, Orion (J2000 positions, SIMBAD; tangent-plane, east to the left), its two
// stars ray-traced. The real sky (ESO eso0932a) behind, in the equatorial frame (Orion is straight ahead, −z).
//   "From radio to gamma rays,"  the camera runs along the band with the writing.
//   "your eyes see just a slice;" close on the visible slice.
//   "a cool star glows like embers, red;" down the orange curve.
//   "a hot one, blue as ice."  over to Orion; the curves' peaks fly to their stars.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog } from '../engine/util';
import { C, GdScene } from './_gd';
import { MilkyWay } from './_milkyway';
import { waveRGB } from './_photon';
import { splitAfter } from './_sung';
import { plateCam, plateLine, plateTransform, resetTransform, shotCam, sungWorld, W } from './_stage';
import { when } from './_words';
import { type View } from './_world';
import type { C2 } from './_stellar';

const ORION: [string, number, number, number][] = [   // name, RA°, Dec°, V
  ['BETELGEUSE', 88.793, 7.407, 0.5], ['RIGEL', 78.634, -8.202, 0.13], ['BELLATRIX', 81.283, 6.35, 1.64],
  ['SAIPH', 86.939, -9.67, 2.06], ['ALNITAK', 85.19, -1.943, 1.77], ['ALNILAM', 84.053, -1.202, 1.69], ['MINTAKA', 83.002, -0.299, 2.23],
];
const OC = { ra: 84.0, dec: -1.0, x: 1560, y: 930, s: 26 };   // Orion's centre on the plate, plate px per degree
const orionXY = (ra: number, dec: number) => ({ x: OC.x - (ra - OC.ra) * Math.cos((dec * Math.PI) / 180) * OC.s, y: OC.y - (dec - OC.dec) * OC.s });
const BETEL = orionXY(88.793, 7.407), RIGEL = orionXY(78.634, -8.202);
const BANDS: [string, number, number][] = [
  ['RADIO', 3, -1], ['MICROWAVE', -1, -3], ['INFRARED', -3, -6.155], ['VISIBLE', -6.155, -6.398], ['ULTRAVIOLET', -6.398, -8],
  ['X-RAY', -8, -11], ['GAMMA', -11, -13],
];
const X0 = 140, X1 = 1780, BY = 430;
const xOf = (lg: number) => X0 + ((3 - lg) / 16) * (X1 - X0);
const VA = xOf(-6.155), VB = xOf(-6.398), SX = (VA + VB) / 2;
const CH = { x: 120, y: 700, w: 1000, h: 430, nm0: 100, nm1: 2500 };
const cx = (nm: number) => CH.x + ((nm - CH.nm0) / (CH.nm1 - CH.nm0)) * CH.w;
const planck = (nm: number, T: number) => { const l = nm * 1e-9; return 1 / (Math.pow(l, 5) * (Math.exp(0.0143877735 / (l * T)) - 1)); };
const curveY = (nm: number, T: number) => CH.y + CH.h - (planck(nm, T) / planck(2.8977719e6 / T, T)) * CH.h * 0.9;
const css = (q: number[], a = 1) => `rgba(${q.map((z) => Math.round(255 * Math.min(1, Math.pow(Math.max(0, z), 1 / 2.2)))).join(',')},${a})`;

export default class Spectrum extends GdScene {
  sky3 = new MilkyWay();
  override async setup() { await this.sky3.ready; }
  private L2() { return this.ctx.lyrics.get('From radio to gamma'); }
  private L3() { return this.ctx.lyrics.get('a cool star glows'); }

  private shots() {
    const L2 = this.L2(), L3 = this.L3(), h2 = splitAfter(L2, ','), h3 = splitAfter(L3, ';');
    return [
      // each shot frames its whole phrase (and what it points at), drifting slowly
      { at: L2.words[0]!.start, a: plateCam(600, 360, 1.75, -0.035), b: plateCam(700, 370, 1.85, 0.0) },
      { at: L2.words[h2]!.start, a: plateCam(SX, 320, 2.0, 0.05), b: plateCam(SX, 330, 2.2, 0.02) },
      { at: L3.words[0]!.start, a: plateCam(700, 860, 1.6, -0.12), b: plateCam(760, 900, 1.72, -0.07) },
      { at: L3.words[h3]!.start, a: plateCam(1330, 960, 1.45, 0.06), b: plateCam(1380, 990, 1.6, 0.02) },
    ];
  }
  cam(t: number) { return shotCam(t, this.shots()); }
  override clip(): [number, number] { return [0.05, 2000]; }

  override sky(t: number) {
    const k = prog(t, this.L3().start, this.L3().start + 0.6);
    return { sky: 0, bg: C('ink'), stars: [
      { c: W(BETEL.x, BETEL.y, -0.3), R: 0.13, temp: 0.12, act: 0.9, glow: 1.6 * k, bright: 1.3 * k, boil: 0.3, seed: 5 },
      { c: W(RIGEL.x, RIGEL.y, -0.3), R: 0.09, temp: 1.0, act: 0.3, glow: 1.8 * k, bright: 1.4 * k, seed: 8 },
    ] };
  }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, { renderer } = this.ctx, k = prog(t, this.L3().start, this.L3().start + 0.6);
    this.sky3.drawEq(renderer, out, v, { I: 0.22 });
    for (const [, ra, dec, V] of ORION.slice(2)) {   // the other five Orion stars, brightness from V
      const q = orionXY(ra, dec), p = W(q.x, q.y, -0.3), a = k * Math.pow(10, -0.4 * (V - 1.6)), w = 0.03;
      this.lb.seg(p.x - w, p.y, p.z, p.x + w, p.y, p.z, 5, 1.0, 1.0, 1.1, a);
    }
  }

  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, L2 = this.L2(), L3 = this.L3(), h2 = splitAfter(L2, ','), h3 = splitAfter(L3, ';');
    if (plateTransform(c, v)) { this.band(c, t, L2); this.chart(c, t, L3); this.orionLabels(c, t, L3); }
    resetTransform(c);
    // the lyric, written on the plate
    const p1 = sungWorld(c, L2, t, v, plateLine([{ x: X0 + 20, y: BY - 130 }, { x: X1, y: BY - 130 }]), { to: h2, size: 48 * 0.01, big: ['radio', 'gamma'], fx: this.fx });
    sungWorld(c, L2, t, v, plateLine([{ x: SX - 420, y: BY - 210 }, { x: SX + 420, y: BY - 210 }]), { from: h2, size: 34 * 0.01, big: ['slice'], align: 'center', fx: this.fx, enter: p1.end, leave: L3.words[0]!.start - 0.35 });
    const tail: { x: number; y: number }[] = [];
    for (let nm = 1000; nm <= 2500; nm += 25) tail.push({ x: cx(nm), y: curveY(nm, 3600) - 18 });
    const p3_ = sungWorld(c, L3, t, v, plateLine(tail), { to: h3, size: 44 * 0.01, big: ['embers', 'red'], fx: this.fx, enter: { x: 1300, y: 200 } });
    sungWorld(c, L3, t, v, plateLine([{ x: RIGEL.x - 980, y: RIGEL.y - 250 }, { x: RIGEL.x - 24, y: RIGEL.y - 30 }]), { from: h3, size: 50 * 0.01, big: ['blue', 'ice'], align: 'center', fx: this.fx, enter: p3_.end });
  }

  /** The electromagnetic spectrum on the plate, and the wave running along it with the first phrase. */
  private band(c: C2, t: number, L2: ReturnType<Spectrum['L2']>) {
    c.save();
    c.strokeStyle = rgba('bone', 0.55); c.lineWidth = 2;
    c.beginPath(); c.moveTo(X0, BY + 60); c.lineTo(X1, BY + 60); c.stroke();
    c.font = font(F.archivo(87.5, 700), 24); c.textAlign = 'center';
    for (const [nm, a, b] of BANDS) {
      if (nm !== 'VISIBLE') { c.fillStyle = rgba('bone', 0.82); c.fillText(nm, (xOf(a) + xOf(b)) / 2, BY + 100); }
      c.fillStyle = rgba('bone', 0.4); c.fillRect(xOf(a), BY + 52, 2, 16);
    }
    c.font = font(F.mono(500), 17); c.fillStyle = rgba('bone', 0.6);
    for (const [lab, lg] of [['1 km', 3], ['1 m', 0], ['1 mm', -3], ['1 µm', -6], ['1 nm', -9], ['1 pm', -12]] as const) c.fillText(lab, xOf(lg), BY + 136);
    for (let x = VA; x < VB; x += 0.5) { c.fillStyle = css(waveRGB(700 - ((x - VA) / (VB - VA)) * 300)); c.fillRect(x, BY + 18, 0.7, 84); }
    c.font = font(F.archivo(87.5, 700), 13); c.fillStyle = rgba('bone', 0.85); c.textAlign = 'left'; c.fillText('VISIBLE · 400–700 nm', VB + 6, BY + 30);
    // the wave along the band: its drawn period shrinks with λ (compressed); it runs with the first phrase
    const kRun = prog(t, L2.start - 0.2, L2.words[splitAfter(L2, ',')]!.start, ease.inOutSine), xh = lerp(X0, X1, kRun);
    c.lineWidth = 3; c.beginPath();
    for (let x = X0; x <= xh; x += 1) {
      const per = lerp(140, 5, (x - X0) / (X1 - X0)), env = 0.35 + 0.65 * Math.exp(-Math.pow((xh - x) / 260, 2));
      const y = BY - 30 + 24 * env * Math.sin(((x - X0) / per) * Math.PI * 2 - t * 8);
      if (x === X0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.strokeStyle = 'rgba(255,200,150,0.85)'; c.stroke();
    // magnifier lines: the slice in the band is the shaded band of the chart below
    const kM = prog(t, this.L3().start - 0.6, this.L3().start, ease.outCubic);
    if (kM > 0) {
      c.strokeStyle = rgba('bone', 0.35 * kM); c.lineWidth = 1.5; c.setLineDash([6, 8]);
      c.beginPath(); c.moveTo(VA, BY + 104); c.lineTo(cx(400), CH.y); c.moveTo(VB, BY + 104); c.lineTo(cx(700), CH.y); c.stroke(); c.setLineDash([]);
    }
    c.restore();
  }

  /** Planck curves, each scaled to its own peak, the visible band shaded, Wien's law. */
  private chart(c: C2, t: number, L3: ReturnType<Spectrum['L3']>) {
    const k = prog(t, L3.start - 0.6, L3.start, ease.outCubic);
    if (k <= 0) return;
    c.save(); c.globalAlpha = k;
    for (let nm = 400; nm < 700; nm += 2) { c.fillStyle = css(waveRGB(nm), 0.22); c.fillRect(cx(nm), CH.y, cx(nm + 2) - cx(nm) + 0.5, CH.h); }
    c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(CH.x, CH.y); c.lineTo(CH.x, CH.y + CH.h); c.lineTo(CH.x + CH.w, CH.y + CH.h); c.stroke();
    c.font = font(F.mono(500), 16); c.fillStyle = rgba('bone', 0.7); c.textAlign = 'center';
    for (const nm of [500, 1000, 1500, 2000, 2500]) c.fillText(`${nm}`, cx(nm), CH.y + CH.h + 26);
    c.fillText('WAVELENGTH (nm) · EACH CURVE SCALED TO ITS PEAK', CH.x + CH.w / 2, CH.y + CH.h + 54);
    for (const [T, col] of [[3600, 'ember'], [12100, 'ice']] as const) {
      const t0 = L3.start - (T > 5000 ? 0.1 : 0.3), kc = prog(t, t0, t0 + 0.9, ease.outCubic);
      if (kc <= 0) continue;
      c.strokeStyle = rgba(col, 1); c.lineWidth = 4; c.beginPath();
      for (let nm = CH.nm0; nm <= CH.nm0 + (CH.nm1 - CH.nm0) * kc; nm += 8) { const x = cx(nm), y = curveY(nm, T); if (nm === CH.nm0) c.moveTo(x, y); else c.lineTo(x, y); }
      c.stroke();
      const pk = 2.8977719e6 / T;
      if (kc > 0.5) { c.fillStyle = rgba(col, 1); c.font = font(F.archivo(87.5, 800), 24); c.textAlign = 'right'; c.fillText(`${T.toLocaleString('en-US')} K · PEAK ${Math.round(pk)} nm`, cx(pk) - 16, curveY(pk, T) - 14); }
    }
    c.font = font(F.serif(600, true), 46); c.fillStyle = rgba('bone', 1); c.textAlign = 'right';
    c.fillText('λₘₐₓ × T = 2.9 mm·K', CH.x + CH.w, CH.y + CH.h + 120);
    c.restore();
  }

  /** The peaks fly to their stars; names and temperatures on Orion. */
  private orionLabels(c: C2, t: number, L3: ReturnType<Spectrum['L3']>) {
    const [wb] = when(L3, 'blue'), kf = prog(t, wb - 0.2, wb + 0.8, ease.inOutCubic);
    for (const [T, col, s, name] of [[3600, 'ember', BETEL, 'BETELGEUSE · 3,600 K'], [12100, 'ice', RIGEL, 'RIGEL · 12,100 K']] as const) {
      const pk = 2.8977719e6 / T, x = lerp(cx(pk), s.x, kf), y = lerp(curveY(pk, T), s.y, kf);
      if (kf > 0 && kf < 1) { c.save(); c.fillStyle = rgba(col, 1); c.shadowColor = rgba(col, 1); c.shadowBlur = 20; c.beginPath(); c.arc(x, y, lerp(9, 4, kf), 0, Math.PI * 2); c.fill(); c.restore(); }
      const kl = prog(kf, 0.7, 1);
      if (kl > 0) { c.save(); c.globalAlpha = kl; c.font = font(F.archivo(87.5, 800), 26); c.fillStyle = rgba(col, 1); c.fillText(name, s.x + 26, s.y + 9); c.restore(); }
    }
  }

  override post(): PostOverrides { return { bloom: 0.62, grain: 0.022, vignette: 0.38 }; }
}
