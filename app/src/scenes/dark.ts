// dark — lines 42–45 (Week 8: the dark universe). One plate, four panels.
//   "Far stars and cluster galaxies move too fast for atoms' weight;": the Milky Way's rotation curve, measured
//          (Eilers et al. 2019, ApJ 871, 120, Table 1) against what its stars and gas alone would give (bulge +
//          disc of _physics.analyticRotationCurve, Bland-Hawthorn & Gerhard 2016 masses); galaxies in clusters move
//          too fast as well (Zwicky 1933).
//   "I bend round five times more, unseen: dark matter's hidden freight.": gravitational lensing in Webb's First Deep
//          Field (SMACS 0723, ESA/Webb weic2209); dark matter ≈ 5.4 × ordinary matter (Planck 2018: Ω_c / Ω_b =
//          0.265 / 0.049).
//   "Exploding white dwarfs, nearly twins, look fainter than they should:": Type Ia supernovae (Pantheon+, Scolnic
//          et al. 2022; Brout et al. 2022), binned, distance modulus minus a universe with matter only (Ω_m = 0.3,
//          Ω_Λ = 0): far ones lie above, fainter; the curve for Ω_m = 0.3, Ω_Λ = 0.7 runs through them.
//          H0 = 73.04 km/s/Mpc, the SH0ES calibration of MU_SH0ES (Riess et al. 2022).
//   "expansion's speeding up: dark energy, not understood.": atoms 4.9 %, dark matter 26.5 %, dark energy 68.5 %
//          (Planck 2018 VI, Table 2).
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog, TAU } from '../engine/util';
import { C } from './_gd';
import { LyricScene } from './_lyric';
import { analyticRotationCurve } from './_physics';
import { plateCam, plateTransform, resetTransform } from './_stage';
import type { View } from './_world';
import { mono, type C2 } from './_stellar';

const img = (u: string) => { const i = new Image(); i.src = u; return i; };
const RC = { x: 560, y: 200, w: 820, h: 640 }, DF = { x: 2900, y: 540 }, HD = { x: 560, y: 1330, w: 820, h: 640 }, PIE = { x: 2900, y: 1650 };

/** Distance modulus for H0 = 73.04 and (Ωm, ΩΛ), any curvature. */
function mu(z: number, om: number, ol: number): number {
  const ok = 1 - om - ol, n = 200; let I = 0;
  for (let i = 0; i < n; i++) { const zz = ((i + 0.5) / n) * z; I += 1 / Math.sqrt(om * (1 + zz) ** 3 + ok * (1 + zz) ** 2 + ol); }
  I *= z / n;
  const S = ok > 1e-6 ? Math.sinh(Math.sqrt(ok) * I) / Math.sqrt(ok) : ok < -1e-6 ? Math.sin(Math.sqrt(-ok) * I) / Math.sqrt(-ok) : I;
  const dl = (1 + z) * (299792.458 / 73.04) * S;
  return 5 * Math.log10(dl) + 25;
}

export default class Dark extends LyricScene {
  df = img('/assets/real/thumbs/deepfield.jpg');
  rc: { R: number; vc: number; err_lo: number; err_hi: number }[] = [];
  bins: [number, number, number][] = [];
  override async setup() {
    const [rc, pan] = await Promise.all([fetch('/assets/real/tta/papers/eilers2019_rc.json').then((r) => r.json()), fetch('/assets/sim/pantheon.json').then((r) => r.json() as Promise<[number, number, number][]>)]);
    this.rc = rc.data;
    const nb = 18, l0 = Math.log10(0.01), l1 = Math.log10(2.3);
    for (let b = 0; b < nb; b++) {
      const a = l0 + ((l1 - l0) * b) / nb, e = l0 + ((l1 - l0) * (b + 1)) / nb, s = pan.filter(([z]) => Math.log10(z) >= a && Math.log10(z) < e);
      if (s.length < 3) continue;
      const w = s.map(([, , er]) => 1 / (er * er)), W = w.reduce((x, y) => x + y, 0);
      const z = s.reduce((x, [zz], i) => x + zz * w[i]!, 0) / W, d = s.reduce((x, [zz, m], i) => x + (m - mu(zz, 0.3, 0)) * w[i]!, 0) / W;
      this.bins.push([z, d, 1 / Math.sqrt(W)]);
    }
    await this.df.decode();
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Far stars and cluster'), ly.get('I bend round five'), ly.get('Exploding white dwarfs'), ly.get('speeding up')]; }
  override big() { return ['fast', 'weight', 'bend', 'five', 'dark', 'white', 'fainter', 'speeding', 'energy'] ; }
  shot(i: number) {
    const s: [number, number, number][][] = [
      [[960, 520, 1.2], [930, 520, 1.3]], [[1100, 560, 1.45], [1120, 560, 1.55]],
      [[2900, 520, 1.25], [2900, 520, 1.4]], [[2950, 560, 1.9], [2950, 560, 2.1]],
      [[960, 1640, 1.2], [960, 1640, 1.28]], [[1150, 1600, 1.5], [1180, 1600, 1.65]],
      [[2900, 1650, 1.35], [2900, 1650, 1.45]], [[2900, 1650, 1.25], [2900, 1650, 1.2]],
    ];
    const [a, b] = s[Math.min(i, 7)]!;
    return { a: plateCam(a![0], a![1], a![2], 0.02 * Math.sin(i * 1.9)), b: plateCam(b![0], b![1], b![2], 0) };
  }
  override sky() { return { sky: 0.25, bg: C('ink') }; }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    const lab = (s: string, x: number, y: number, size = 24, col = 'bone') => { c.font = font(F.archivo(87.5, 800), size); c.fillStyle = rgba(col as 'bone'); c.fillText(s, x, y); };
    if (plateTransform(c, v)) {
      // rotation curve
      { const X = (r: number) => RC.x + (r / 26) * RC.w, Y = (vv: number) => RC.y + RC.h - (vv / 300) * RC.h;
        c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 2; c.beginPath(); c.moveTo(RC.x, RC.y); c.lineTo(RC.x, RC.y + RC.h); c.lineTo(RC.x + RC.w, RC.y + RC.h); c.stroke();
        for (const r of [0, 5, 10, 15, 20, 25]) lab(`${r}`, X(r) - 8, RC.y + RC.h + 30, 20);
        for (const vv of [100, 200, 300]) lab(`${vv}`, RC.x - 54, Y(vv) + 8, 20);
        lab('DISTANCE FROM THE CENTRE (kpc) →', RC.x + RC.w - 420, RC.y + RC.h + 64, 22); lab('ORBIT SPEED (km/s) ↑', RC.x - 20, RC.y - 22, 22);
        const kb = prog(t, ph[0]!.at, ph[0]!.at + 1.2, ease.inOutSine);
        c.strokeStyle = rgba('ember'); c.lineWidth = 4; c.setLineDash([12, 8]); c.beginPath();
        for (let k = 0; k <= 60; k++) { const r = 0.5 + (25 * k * kb) / 60, q = analyticRotationCurve(r), vv = Math.hypot(q.vDisc, q.vBulge); k ? c.lineTo(X(r), Y(vv)) : c.moveTo(X(r), Y(vv)); }
        c.stroke(); c.setLineDash([]);
        if (kb > 0.6) lab('STARS + GAS ALONE', X(17), Y(130), 26, 'ember');
        const kd = prog(t, ph[1]!.at, ph[1]!.at + 0.6);
        for (const p of this.rc) { if (kd <= 0) break; c.fillStyle = rgba('ice', kd); c.fillRect(X(p.R) - 1.5, Y(p.vc + p.err_hi), 3, Y(p.vc - p.err_lo) - Y(p.vc + p.err_hi)); c.beginPath(); c.arc(X(p.R), Y(p.vc), 6, 0, TAU); c.fill(); }
        if (kd > 0) { c.globalAlpha = kd; lab('MEASURED · EILERS ET AL. 2019', X(10), Y(262), 26, 'ice'); lab('TOO FAST: UNSEEN MASS', X(14), Y(185), 30, 'signal'); c.globalAlpha = 1; }
      }
      // lensing in the deep field
      { const w = 1100, h = w * (this.df.height / this.df.width);
        c.drawImage(this.df, DF.x - w / 2, DF.y - h / 2, w, h);
        const kl = prog(t, ph[2]!.at, ph[2]!.end, ease.inOutSine);
        if (kl > 0) {   // a ray from a galaxy behind, bent round the cluster's centre (illustration)
          const cx = DF.x + 100, cy = DF.y + 40;
          c.strokeStyle = rgba('signal', 0.95); c.lineWidth = 5; c.beginPath();
          for (let k = 0; k <= 40; k++) { const u = (k / 40) * kl, x = lerp(DF.x - 520, DF.x + 520, u), y = cy - 200 + 380 * Math.exp(-Math.pow((x - cx) / 180, 2)) * 0.45 + u * 40; k ? c.lineTo(x, y) : c.moveTo(x, y); }
          c.stroke();
          lab('LENSING: THE CLUSTER\'S MASS BENDS LIGHT', DF.x - 540, DF.y - h / 2 - 20, 26);
        }
        const k5 = prog(t, ph[3]!.at, ph[3]!.at + 0.5);
        if (k5 > 0) { c.globalAlpha = k5; c.fillStyle = 'rgba(8,8,10,0.8)'; c.fillRect(DF.x - 300, DF.y + 230, 600, 110); lab('DARK MATTER ≈ 5 × ATOMS', DF.x - 280, DF.y + 290, 38, 'signal'); lab('PLANCK 2018: Ωc / Ωb = 5.4', DF.x - 280, DF.y + 326, 22); c.globalAlpha = 1; }
      }
      // the Hubble diagram, relative to matter only
      { const kh = prog(t, ph[4]!.at - 0.4, ph[4]!.at + 0.3);
        if (kh > 0) {
          c.globalAlpha = kh;
          const lz = (z: number) => Math.log10(z), X = (z: number) => HD.x + ((lz(z) + 2) / 2.4) * HD.w, Y = (d: number) => HD.y + HD.h / 2 - (d / 0.6) * (HD.h / 2);
          c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 2; c.beginPath(); c.moveTo(HD.x, HD.y); c.lineTo(HD.x, HD.y + HD.h); c.moveTo(HD.x, Y(0)); c.lineTo(HD.x + HD.w, Y(0)); c.stroke();
          lab('NO DARK ENERGY (MATTER ONLY)', HD.x + 20, Y(0) + 34, 22, 'bone');
          for (const z of [0.01, 0.1, 1]) lab(`z = ${z}`, X(z) - 30, HD.y + HD.h + 30, 20);
          lab('FARTHER →', HD.x + HD.w - 150, HD.y + HD.h + 64, 22); lab('FAINTER ↑', HD.x + 16, HD.y + 26, 22);
          const kL = prog(t, ph[6]!.at, ph[6]!.at + 0.8, ease.inOutSine);
          if (kL > 0) { c.strokeStyle = rgba('signal'); c.lineWidth = 4; c.beginPath(); for (let k = 0; k <= 50; k++) { const z = Math.pow(10, -2 + (2.36 * k * kL) / 50), d = mu(z, 0.3, 0.7) - mu(z, 0.3, 0); k ? c.lineTo(X(z), Y(d)) : c.moveTo(X(z), Y(d)); } c.stroke(); lab('WITH DARK ENERGY (Λ)', X(0.3), Y(0.42), 26, 'signal'); }
          const kp = prog(t, ph[5]!.at, ph[5]!.at + 0.6);
          for (const [z, d, e] of this.bins) { if (kp <= 0) break; c.fillStyle = rgba('ice', kp); c.fillRect(X(z) - 1.5, Y(d + e), 3, Y(d - e) - Y(d + e)); c.beginPath(); c.arc(X(z), Y(d), 8, 0, TAU); c.fill(); }
          if (kp > 0) lab('TYPE Ia SUPERNOVAE · PANTHEON+ (BINNED)', X(0.012), Y(0.40), 24, 'ice');
          c.globalAlpha = 1;
        }
      }
      // the pie
      { const kp = prog(t, ph[6]!.at - 0.2, ph[6]!.at + 0.8, ease.outCubic);
        if (kp > 0) {
          const parts: [number, string, string][] = [[0.049, 'bone', 'ATOMS 5 %'], [0.265, 'ice', 'DARK MATTER 27 %'], [0.685, 'signal', 'DARK ENERGY 68 %']];
          let a = -Math.PI / 2;
          for (const [fr, col, name] of parts) {
            const b = a + fr * TAU * kp, m = (a + b) / 2;
            c.fillStyle = rgba(col as 'bone', 0.9); c.beginPath(); c.moveTo(PIE.x, PIE.y); c.arc(PIE.x, PIE.y, 300, a, b); c.closePath(); c.fill();
            if (kp > 0.9) lab(name, PIE.x + Math.cos(m) * 360 - (Math.cos(m) < 0 ? 300 : 0), PIE.y + Math.sin(m) * 360, 34, col);
            a = b;
          }
          if (prog(t, ph[7]!.at, ph[7]!.at + 0.4) > 0) { c.font = font(F.archivo(100, 900), 200); c.fillStyle = rgba('ink', 0.85); c.textAlign = 'center'; c.fillText('?', PIE.x - 60, PIE.y + 120); c.textAlign = 'left'; }
        }
      }
    }
    resetTransform(c);
    const cr = t < ph[2]!.at ? 'DATA · EILERS ET AL. 2019 · MODEL: STARS + GAS' : t < ph[4]!.at ? 'NASA, ESA, CSA, STScI · WEBB\'S FIRST DEEP FIELD (SMACS 0723)' : t < ph[6]!.at ? 'DATA · PANTHEON+ (SCOLNIC ET AL. 2022) · H0 = 73' : 'PLANCK 2018 · Ωb = 0.049, Ωc = 0.265, ΩΛ = 0.685';
    mono(c, cr, 1778, 1040, { col: rgba('bone', 0.6), size: 13, keep: true, align: 'right' });
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.45, grain: 0.03, vignette: 0.4 }; }
}
