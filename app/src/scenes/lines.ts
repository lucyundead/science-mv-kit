// lines — lines 4–5 (Week 1: spectral lines; the Doppler shift). One plate, four shots (one per phrase).
// The plate: the real solar spectrum 380–700 nm (Kurucz 2005 Kitt Peak flux atlas, residual flux, air wavelengths;
// tools/make_solar.py) as a strip, the dark (Fraunhofer) lines in it, the residual flux under it; the atoms that make
// the lines (Ca II H & K 396.85/393.37, Hγ 434.05, Hβ 486.13, Mg b 517.27/518.36, Fe 527.04, Na D 589.00/589.59,
// Hα 656.28 nm; Kirchhoff & Bunsen 1859); magnifier lines from Hα down to the real Hα profile, shifted by
// Δλ/λ = v/c: +100 km/s (away, red), −100 km/s (toward, blue), then +400 km/s (bigger: faster). Doppler 1842.
//   "Dark lines across my rainbow"  cut into the strip as dark letters, the strip unrolling with the writing.
//   "name the atoms that I passed;" above the strip, the atoms lighting on the words.
//   "red shifts away, blue shifts to you;" under the Hα chart, sliding with the shift.
//   "the size tells you how fast."  with Δλ / λ = v / c.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog } from '../engine/util';
import { C, GdScene } from './_gd';
import { MilkyWay } from './_milkyway';
import { waveRGB } from './_photon';
import { splitAfter } from './_sung';
import { plateCam, plateLine, plateTransform, resetTransform, shotCam, sungWorld } from './_stage';
import { when } from './_words';
import { type View } from './_world';
import type { C2 } from './_stellar';

interface Solar { full: { nm0: number; step: number; f: number[] }; ha: { nm0: number; step: number; f: number[] } }
const ATOMS: [string, number[], number][] = [   // label, wavelengths (nm), the word of "name the atoms that I passed" that lights it
  ['Ca', [393.37, 396.85], 0], ['Hγ', [434.05], 1], ['Hβ', [486.13], 2], ['Mg', [517.27, 518.36], 2],
  ['Fe', [527.04], 3], ['Na', [589.0, 589.59], 4], ['Hα', [656.28], 5],
];
const SX0 = 140, SX1 = 1780, SY = 330, SH = 150;                 // the strip
const sx = (nm: number) => SX0 + ((nm - 380) / 320) * (SX1 - SX0);
const FY = 600, FH = 140;                                        // the flux trace
const D = { x: 260, y: 900, w: 1400, h: 400 };                   // the Hα chart
const C_KMS = 299792.458, HA = 656.28;

export default class Lines extends GdScene {
  sky3 = new MilkyWay();
  sol: Solar | null = null;
  strip: HTMLCanvasElement | null = null;

  override async setup() {
    const [r] = await Promise.all([fetch('/assets/sim/solar_spectrum.json').then((x) => x.json() as Promise<Solar>), this.sky3.ready]);
    this.sol = r;
    const cv = document.createElement('canvas'), N = r.full.f.length;   // each 0.1 nm bin: its colour × residual flux
    cv.width = N; cv.height = 1;
    const g = cv.getContext('2d')!, img = g.createImageData(N, 1);
    r.full.f.forEach((f, i) => {
      const q = waveRGB(r.full.nm0 + (i + 0.5) * r.full.step), k = Math.pow(Math.max(0, f), 1.6);
      for (let j = 0; j < 3; j++) img.data[i * 4 + j] = Math.round(255 * Math.min(1, Math.pow(q[j]! * k * 1.15, 1 / 2.2)));
      img.data[i * 4 + 3] = 255;
    });
    g.putImageData(img, 0, 0);
    this.strip = cv;
  }

  private L4() { return this.ctx.lyrics.get('Dark lines across'); }
  private L5() { return this.ctx.lyrics.get('red shifts away'); }
  private split4() { return this.L4().words.findIndex((w) => w.w.toLowerCase() === 'name'); }

  private shots() {
    const L4 = this.L4(), L5 = this.L5(), h5 = splitAfter(L5, ';');
    return [
      { at: L4.words[0]!.start, a: plateCam(700, 410, 1.3, -0.03), b: plateCam(1180, 420, 1.38, 0.01) },
      { at: L4.words[this.split4()]!.start, a: plateCam(960, 300, 1.35, 0.03), b: plateCam(960, 320, 1.48, 0.0) },
      { at: L5.words[0]!.start, a: plateCam(960, 1130, 1.12, -0.03), b: plateCam(990, 1140, 1.2, 0.0) },
      { at: L5.words[h5]!.start, a: plateCam(1050, 1330, 1.4, 0.04), b: plateCam(1080, 1350, 1.55, 0.02) },
    ];
  }
  cam(t: number) { return shotCam(t, this.shots()); }
  override sky() { return { sky: 0, bg: C('ink') }; }
  override world(_f: Frame, out: THREE.WebGLRenderTarget, v: View) { this.sky3.drawSpace(this.ctx.renderer, out, v, { yaw: 2.6, I: 0.16 }); }

  override overlay(c: C2, f: Frame, v: View) {
    if (!this.sol || !this.strip) return;
    const t = f.t, L4 = this.L4(), L5 = this.L5(), s4 = this.split4(), h5 = splitAfter(L5, ';');
    const kU = prog(t, this.ctx.start, L4.words[s4]!.start - 0.2, ease.inOutSine);   // the strip unrolls with the writing
    if (plateTransform(c, v)) { this.solarStrip(c, t, kU, L4); this.doppler(c, t, L5); }
    resetTransform(c);
    const a1 = sungWorld(c, L4, t, v, plateLine([{ x: SX0 + 30, y: SY + SH / 2 + 34 }, { x: SX1 - 20, y: SY + SH / 2 + 34 }]), { to: s4, size: 0.95, ink: true, fx: this.fx, enter: { x: 300, y: 540 } });
    sungWorld(c, L4, t, v, plateLine([{ x: SX0, y: 205 }, { x: SX1, y: 205 }]), { from: s4, size: 0.6, big: ['atoms'], align: 'center', fx: this.fx, enter: a1.end, leave: L5.words[0]!.start - 0.35 });
    const dx = this.dnm(t) / (4.6 / D.w);
    const b1 = sungWorld(c, L5, t, v, plateLine([{ x: D.x + dx, y: D.y + D.h + 150 }, { x: D.x + D.w + dx, y: D.y + D.h + 150 }]), { to: h5, size: 0.56, big: ['red', 'blue'], align: 'center', fx: this.fx, enter: { x: 960, y: 200 } });
    sungWorld(c, L5, t, v, plateLine([{ x: D.x, y: D.y + D.h + 250 }, { x: D.x + D.w, y: D.y + D.h + 250 }]), { from: h5, size: 0.6, big: ['size', 'fast'], align: 'center', fx: this.fx, enter: b1.end });
  }

  /** The shift of Hα in nm at time t: +100 km/s on "away", −100 on "blue", +400 on "size". */
  private dnm(t: number) {
    const L5 = this.L5(), [wa] = when(L5, 'away'), [wb] = when(L5, 'blue'), [ws] = when(L5, 'size');
    let v = 0;
    if (t < wb - 0.1) v = 100 * prog(t, wa - 0.2, wa + 0.4, ease.inOutCubic);
    else if (t < ws - 0.1) v = lerp(100, -100, prog(t, wb - 0.1, wb + 0.5, ease.inOutCubic));
    else v = lerp(-100, 400, prog(t, ws - 0.1, ws + 0.8, ease.inOutCubic));
    return (HA * v) / C_KMS;
  }

  private solarStrip(c: C2, t: number, k: number, L4: ReturnType<Lines['L4']>) {
    const xr = lerp(SX0, SX1, k);
    c.save();
    c.imageSmoothingEnabled = true;
    c.beginPath(); c.rect(SX0, SY - 2, xr - SX0, SH + 4); c.clip();
    c.drawImage(this.strip!, SX0, SY, SX1 - SX0, SH);
    c.restore();
    c.save();
    c.globalAlpha = k;
    c.font = font(F.mono(500), 18); c.fillStyle = rgba('bone', 0.65); c.textAlign = 'center';
    for (const nm of [400, 450, 500, 550, 600, 650, 700]) c.fillText(`${nm} nm`, sx(nm), SY + SH + 34);
    const f = this.sol!.full.f;
    c.strokeStyle = rgba('bone', 0.75); c.lineWidth = 1.3; c.beginPath();
    let first = true;
    for (let i = 0; i < f.length; i++) { const x = SX0 + (i / f.length) * (SX1 - SX0); if (x > xr) break; const y = FY + FH * (1 - f[i]!); if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y); }
    c.stroke();
    c.font = font(F.mono(500), 16); c.textAlign = 'left'; c.fillStyle = rgba('bone', 0.55);
    c.fillText('SUNLIGHT · KURUCZ 2005 KITT PEAK SOLAR ATLAS', SX0, FY + FH + 32);
    const s4 = this.split4();
    for (const [lab, nms, wi] of ATOMS) {   // the atoms, lit on the sung words
      const w0 = L4.words[s4 + wi]!.start, ka = prog(t, w0 - 0.1, w0 + 0.3, ease.outCubic);
      if (ka <= 0) continue;
      const x = nms.reduce((a, b) => a + sx(b), 0) / nms.length;
      c.globalAlpha = ka;
      c.strokeStyle = rgba('signal', 0.95); c.lineWidth = 2;
      for (const nm of nms) { c.beginPath(); c.moveTo(sx(nm), SY - 8); c.lineTo(sx(nm), SY - 36); c.stroke(); }
      c.font = font(F.archivo(100, 900), 44); c.fillStyle = rgba('bone', 0.98); c.textAlign = 'center';
      c.fillText(lab, x + (lab === 'Fe' ? 34 : lab === 'Mg' ? -22 : 0), SY - 48);
    }
    c.restore();
  }

  /** The real Hα profile, at rest (dashed) and shifted; magnifier lines from Hα on the strip; Δλ / λ = v / c. */
  private doppler(c: C2, t: number, L5: ReturnType<Lines['L5']>) {
    const k = prog(t, L5.start - 0.8, L5.start - 0.2, ease.outCubic);
    if (k <= 0) return;
    const ha = this.sol!.ha, n = ha.f.length, d = this.dnm(t);
    const X = (nm: number) => D.x + ((nm - ha.nm0) / (n * ha.step)) * D.w, Y = (fl: number) => D.y + D.h * (1 - fl) * 1.15 - D.h * 0.1;
    c.save(); c.globalAlpha = k;
    c.strokeStyle = rgba('bone', 0.3); c.lineWidth = 1.5; c.setLineDash([6, 8]);
    c.beginPath(); c.moveTo(sx(HA) - 3, SY + SH); c.lineTo(D.x, D.y - 40); c.moveTo(sx(HA) + 3, SY + SH); c.lineTo(D.x + D.w, D.y - 40); c.stroke();
    c.strokeStyle = rgba('bone', 0.5); c.setLineDash([]);
    c.beginPath(); c.moveTo(D.x, D.y + D.h); c.lineTo(D.x + D.w, D.y + D.h); c.stroke();
    c.font = font(F.mono(500), 18); c.fillStyle = rgba('bone', 0.65); c.textAlign = 'center';
    for (let nm = 654.5; nm <= 658.5; nm += 1) c.fillText(nm.toFixed(1), X(nm), D.y + D.h + 32);
    c.fillText('WAVELENGTH (nm) · THE SUN’S Hα LINE (KURUCZ 2005)', D.x + D.w / 2, D.y + D.h + 64);
    c.setLineDash([8, 8]); c.strokeStyle = rgba('bone', 0.45); c.lineWidth = 2; c.beginPath();
    for (let i = 0; i < n; i++) { const nm = ha.nm0 + i * ha.step; if (i) c.lineTo(X(nm), Y(ha.f[i]!)); else c.moveTo(X(nm), Y(ha.f[i]!)); }
    c.stroke(); c.setLineDash([]);
    const v = (d / HA) * C_KMS, col = v > 0 ? 'rgba(255,90,60,1)' : 'rgba(120,180,255,1)';
    c.strokeStyle = col; c.lineWidth = 3.5; c.beginPath();
    for (let i = 0; i < n; i++) {
      const nm = ha.nm0 + i * ha.step, j = Math.round((nm - d - ha.nm0) / ha.step), y = Y(ha.f[Math.max(0, Math.min(n - 1, j))]!);
      if (i) c.lineTo(X(nm), y); else c.moveTo(X(nm), y);
    }
    c.stroke();
    const yA = D.y - 70;
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 3;
    c.beginPath(); c.moveTo(X(HA), yA); c.lineTo(X(HA + d), yA); c.stroke();
    c.font = font(F.archivo(100, 900), 40); c.textAlign = 'center';
    if (Math.abs(v) > 5) c.fillText(`${v > 0 ? 'AWAY' : 'TOWARD'} · ${Math.abs(Math.round(v / 10) * 10)} km/s`, X(HA + d / 2), yA - 22);
    const [wz] = when(L5, 'size'), [wf] = when(L5, 'fast'), kq = prog(t, wz - 0.2, wz + 0.3), kv = prog(t, wf - 0.2, wf + 0.3);
    c.font = font(F.serif(600, true), 76); c.textAlign = 'left'; c.fillStyle = rgba('bone', 1);
    c.globalAlpha = k * kq; c.fillText('Δλ / λ', D.x + D.w - 520, D.y + D.h - 70);
    c.globalAlpha = k * kv; c.fillText('= v / c', D.x + D.w - 290, D.y + D.h - 70);
    c.restore();
  }

  override post(): PostOverrides { return { bloom: 0.55, grain: 0.022, vignette: 0.36 }; }
}
