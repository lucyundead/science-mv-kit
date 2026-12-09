// hrd — line 15 (Week 3). The Hertzsprung–Russell diagram from real Gaia DR3 stars (assets/hr.json, via Hold the Line:
// Gaia DR3 within 100 pc; colour → T_eff and bolometric correction as in _world.gaiaToTL).
//   "O, B, A, F, G, K, M;": the spectral classes along the temperature axis, each lit as it is sung.
//   "main sequence:": the phrase is written along the main sequence itself.
//   "the heavy shine blue.": masses along the main sequence, L ∝ M^3.5 (a rough fit for ~1–10 M☉): 10 M☉ is hot and
//          blue at the top, 0.5 M☉ cool and red at the bottom. Class temperatures: O > 30,000 K, B 10–30,000,
//          A 7,500–10,000, F 6,000–7,500, G 5,200–6,000, K 3,700–5,200, M < 3,700 K (Habets & Heintze 1981 scale).
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, prog } from '../engine/util';
import { C } from './_gd';
import { LyricScene, type Ph } from './_lyric';
import { plateCam, plateLine, plateTransform, resetTransform } from './_stage';
import { gaiaToTL, loadHR, type View } from './_world';
import { mono, type C2 } from './_stellar';

const X0 = 260, X1 = 1680, Y0 = 170, Y1 = 960;
const LT0 = 4.65, LT1 = 3.42, LL0 = -3.6, LL1 = 5.8;
const px = (lt: number) => X0 + ((LT0 - lt) / (LT0 - LT1)) * (X1 - X0);
const py = (ll: number) => Y1 - ((ll - LL0) / (LL1 - LL0)) * (Y1 - Y0);
const CLASSES: [string, number][] = [['O', 4.6], ['B', 4.3], ['A', 3.93], ['F', 3.83], ['G', 3.75], ['K', 3.64], ['M', 3.5]];
const MS: [number, number][] = [[4.55, 5.2], [4.4, 3.6], [4.2, 2.6], [4.0, 1.5], [3.87, 0.6], [3.76, 0.0], [3.68, -0.6], [3.6, -1.2], [3.53, -2.2], [3.46, -3.2]];
const MASSES: [string, number, number][] = [['10 M☉', 4.4, 3.6], ['3 M☉', 4.08, 1.9], ['1 M☉ (THE SUN)', 3.761, 0.0], ['0.5 M☉', 3.58, -1.2]];

function tcol(lt: number, a: number) {   // hot blue → white → yellow → red
  const k = Math.min(1, Math.max(0, (lt - 3.45) / 0.75));
  const r = k < 0.5 ? 255 : Math.round(255 - (k - 0.5) * 2 * 90), g = Math.round(110 + 135 * Math.min(1, k * 1.6)), b = Math.round(60 + 195 * Math.max(0, (k - 0.3) / 0.7));
  return `rgba(${r},${g},${b},${a})`;
}

export default class Hrd extends LyricScene {
  pts: { lt: number; ll: number }[] = [];
  override async setup() { this.pts = gaiaToTL(await loadHR(), 9000); }
  lyricLines() { return [this.ctx.lyrics.get('O, B, A, F')]; }
  override big() { return ['sequence', 'heavy', 'blue']; }
  shot(i: number) {
    return [
      { a: plateCam(960, 330, 1.55, -0.02), b: plateCam(980, 340, 1.65, 0) },
      { a: plateCam(960, 560, 1.12, 0.03), b: plateCam(940, 560, 1.18, 0) },
      { a: plateCam(640, 420, 1.6, -0.03), b: plateCam(600, 400, 1.75, 0) },
    ][Math.min(i, 2)]!;
  }
  override place(i: number, _p: Ph) {
    if (i === 0) return { path: plateLine([{ x: X0 + 40, y: Y0 - 40 }, { x: X1 - 40, y: Y0 - 40 }]), size: 0.62, align: 'center' as const };
    if (i === 1) return { path: plateLine(MS.slice(1, 9).map(([lt, ll]) => ({ x: px(lt), y: py(ll) - 34 }))), size: 0.5, align: 'center' as const };
    return { path: plateLine([{ x: 300, y: 640 }, { x: 1000, y: 640 }]), size: 0.5, align: 'center' as const };
  }
  override sky() { return { sky: 0.1, bg: C('ink') }; }

  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), L = ph[0]!.line;
    if (plateTransform(c, v)) {
      const k0 = prog(t, this.ctx.start, this.ctx.start + 0.6, ease.outCubic);
      c.save(); c.globalAlpha = k0;
      // axes
      c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 2;
      c.beginPath(); c.moveTo(X0, Y0); c.lineTo(X0, Y1); c.lineTo(X1, Y1); c.stroke();
      c.font = font(F.archivo(87.5, 700), 22); c.fillStyle = rgba('bone', 0.8);
      c.fillText('HOT  ←  SURFACE TEMPERATURE  →  COOL', 720, Y1 + 50);
      c.save(); c.translate(X0 - 50, 700); c.rotate(-Math.PI / 2); c.fillText('LUMINOSITY (SUN = 1)  →', 0, 0); c.restore();
      for (const [lab, ll] of [['10⁴', 4], ['100', 2], ['1', 0], ['0.01', -2]] as const) { c.fillText(lab, X0 - 64, py(ll) + 8); }
      for (const [lab, T] of [['30,000 K', 30000], ['10,000 K', 10000], ['6,000 K', 6000], ['3,500 K', 3500]] as const) { c.fillText(lab, px(Math.log10(T)) - 40, Y1 + 24); }
      // the stars
      for (const p of this.pts) { c.fillStyle = tcol(p.lt, 0.55); c.fillRect(px(p.lt) - 1.5, py(p.ll) - 1.5, 3, 3); }
      c.restore();
      // the classes, lit one by one as sung
      CLASSES.forEach(([s, lt], k) => {
        const w = L.words[k]!, kk = prog(t, w.start, w.start + 0.25, ease.outBack as (x: number) => number);
        if (kk <= 0) return;
        c.save(); c.globalAlpha = Math.min(1, kk); c.font = font(F.archivo(100, 900), 64); c.fillStyle = tcol(lt, 1); c.textAlign = 'center';
        c.fillText(s, px(lt), Y1 - 24); c.strokeStyle = tcol(lt, 0.4); c.lineWidth = 2; c.setLineDash([6, 8]);
        c.beginPath(); c.moveTo(px(lt), Y0); c.lineTo(px(lt), Y1 - 80); c.stroke(); c.restore();
      });
      // the main sequence and the masses
      const ks = prog(t, ph[1]!.at, ph[1]!.at + 0.8, ease.inOutSine);
      if (ks > 0) {
        // a guide along the main sequence: solid where the 100 pc sample has stars, dashed above (no O/B stars that near)
        c.save(); c.strokeStyle = rgba('bone', 0.7); c.lineWidth = 3; c.globalAlpha = 0.8;
        const n = Math.max(2, Math.ceil(MS.length * ks)), pts = MS.slice(0, n);
        for (let k = 1; k < pts.length; k++) {
          const [l0, m0] = pts[k - 1]!, [l1, m1] = pts[k]!;
          c.setLineDash(l0 > 4.05 ? [10, 10] : []); c.beginPath(); c.moveTo(px(l0), py(m0)); c.lineTo(px(l1), py(m1)); c.stroke();
        }
        c.restore();
      }
      const km = prog(t, ph[2]!.at, ph[2]!.at + 0.5, ease.outCubic);
      if (km > 0) {
        c.save(); c.globalAlpha = km;
        for (const [lab, lt, ll] of MASSES) {
          c.fillStyle = tcol(lt, 1); c.beginPath(); c.arc(px(lt), py(ll), 12, 0, Math.PI * 2); c.fill();
          c.font = font(F.archivo(87.5, 800), 30); c.fillStyle = rgba('bone'); c.fillText(lab, px(lt) + 22, py(ll) - 14);
        }
        c.font = font(F.serif(600, true), 60); c.fillStyle = rgba('bone'); c.fillText('L ∝ M^3.5', 1160, 330);
        c.restore();
      }
    }
    resetTransform(c);
    mono(c, 'DATA · GAIA DR3 STARS WITHIN 100 pc (ESA/GAIA/DPAC)', 1778, 1040, { col: rgba('bone', 0.6), size: 13, keep: true, align: 'right' });
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.5, grain: 0.03, vignette: 0.4 }; }
}
