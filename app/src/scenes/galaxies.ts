// galaxies — lines 30–33 (Week 6: galaxies). One wide plate.
//   "Beyond, I show smooth ellipticals, neat spirals, ragged forms;": M87 (Hubble, ESA/Hubble heic2411), M74 (JWST,
//          ESA/Webb), NGC 4449 (Hubble, heic0711).
//   "the discs spin round in order; in big smooth ones, stars swarm.": two MODELS: stars on circular orbits in one
//          sense (flat rotation curve) vs stars on randomly oriented orbits.
//   "My colour tells: blue ones make stars; red ones are low on gas;": SDSS galaxies at 0.02 < z < 0.08, (u − r) vs
//          M_r (extinction corrected; d = cz/H0): the blue cloud and the red sequence (Strateva et al. 2001;
//          Baldry et al. 2004).
//   "most big ones hide, at heart, a black hole that tracks the bulge's mass.": Kormendy & Ho 2013 (ARA&A 51, 511),
//          Table 2: 45 ellipticals; their fit M_BH / 10⁹ M☉ = 0.49 (M_bulge / 10¹¹ M☉)^1.16 (eq. 10).
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, mulberry32, prog, TAU } from '../engine/util';
import { C } from './_gd';
import { LyricScene } from './_lyric';
import { plateCam, plateTransform, resetTransform } from './_stage';
import type { View } from './_world';
import { mono, type C2 } from './_stellar';

const img = (u: string) => { const i = new Image(); i.src = u; return i; };
/** The image centred on its galaxy (fx, fy: the galaxy's place in it, measured), in a w × h canvas at 2× whose
 *  alpha falls off in an ellipse from 60 % of the way out, so no photo border shows against space. */
function feather(im: HTMLImageElement, w: number, h: number, fx: number, fy: number) {
  const cv = document.createElement('canvas'), W2 = w * 2, H2 = h * 2; cv.width = W2; cv.height = H2;
  const g = cv.getContext('2d')!, s = Math.max(W2 / im.width, H2 / im.height) * 1.15;
  g.drawImage(im, W2 / 2 - im.width * s * fx, H2 / 2 - im.height * s * fy, im.width * s, im.height * s);
  g.globalCompositeOperation = 'destination-in';
  g.setTransform(1, 0, 0, H2 / W2, 0, 0);
  const r = g.createRadialGradient(W2 / 2, W2 / 2, 0, W2 / 2, W2 / 2, W2 / 2);
  r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.6, 'rgba(0,0,0,1)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, W2, W2);
  return cv;
}
const CMD = { x: 2600, y: 180, w: 900, h: 720 }, KH = { x: 2600, y: 1150, w: 900, h: 720 };

export default class Galaxies extends LyricScene {
  ims = { m87: img('/assets/real/thumbs/m87.jpg'), m74: img('/assets/real/thumbs/m74.jpg'), n4449: img('/assets/real/thumbs/ngc4449.jpg') };
  cmd: [number, number][] = [];
  kh: [number, number, string][] = [];
  disc: { r: number; a: number }[] = [];
  ell: { e1: number[]; e2: number[]; a: number; b: number; p: number }[] = [];
  soft: Record<'m87' | 'm74' | 'n4449', HTMLCanvasElement> | null = null;
  override async setup() {
    const r = mulberry32(3);
    for (let i = 0; i < 110; i++) this.disc.push({ r: 40 + 250 * Math.sqrt(r()), a: r() * TAU });
    // random orbit planes: a unit normal, then two axes in its plane
    for (let i = 0; i < 110; i++) {
      const z = 2 * r() - 1, ph = r() * TAU, n = [Math.sqrt(1 - z * z) * Math.cos(ph), Math.sqrt(1 - z * z) * Math.sin(ph), z];
      const h = Math.abs(n[0]!) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const e1 = [n[1]! * h[2]! - n[2]! * h[1]!, n[2]! * h[0]! - n[0]! * h[2]!, n[0]! * h[1]! - n[1]! * h[0]!], l = Math.hypot(...e1);
      for (let k = 0; k < 3; k++) e1[k]! /= l;
      const e2 = [n[1]! * e1[2]! - n[2]! * e1[1]!, n[2]! * e1[0]! - n[0]! * e1[2]!, n[0]! * e1[1]! - n[1]! * e1[0]!];
      const a = 40 + 230 * Math.sqrt(r());
      this.ell.push({ e1, e2, a, b: a * (0.45 + 0.5 * r()), p: r() * TAU });
    }
    const [a, b] = await Promise.all([fetch('/assets/sim/sdss_cmd.json').then((x) => x.json()), fetch('/assets/sim/kh13.json').then((x) => x.json())]);
    this.cmd = a; this.kh = b;
    await Promise.all(Object.values(this.ims).map((i) => i.decode()));
    this.soft = { m87: feather(this.ims.m87, 640, 520, 0.475, 0.497), m74: feather(this.ims.m74, 640, 520, 0.459, 0.458), n4449: feather(this.ims.n4449, 640, 520, 0.5, 0.42) };
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Beyond, I show'), ly.get('the discs spin round'), ly.get('My colour tells'), ly.get('most big ones hide')]; }
  override breaks() { return { 'Beyond, I show': ['neat'] }; }
  override big() { return ['ellipticals', 'spirals', 'ragged', 'order', 'swarm', 'colour', 'blue', 'red', 'heart', 'black', 'hole'] ; }
  shot(i: number) {
    const s: [number, number, number][][] = [
      [[300, 540, 1.75], [300, 540, 1.9]], [[1230, 540, 1.25], [1300, 540, 1.32]],
      [[520, 1500, 1.6], [520, 1500, 1.75]], [[1420, 1500, 1.6], [1420, 1500, 1.75]],
      [[3050, 560, 1.25], [3050, 560, 1.32]], [[2900, 720, 1.7], [2880, 720, 1.85]], [[3200, 420, 1.7], [3220, 420, 1.85]],
      [[3050, 1520, 1.25], [3050, 1520, 1.3]], [[3100, 1500, 1.5], [3100, 1500, 1.65]],
    ];
    const [a, b] = s[Math.min(i, 8)]!;
    return { a: plateCam(a![0], a![1], a![2], 0.02 * Math.sin(i * 2.1)), b: plateCam(b![0], b![1], b![2], 0) };
  }
  override sky() { return { sky: 0.25, bg: C('ink') }; }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    if (plateTransform(c, v)) {
      const lab = (s: string, x: number, y: number, size = 26, col = 'bone') => { c.font = font(F.archivo(87.5, 800), size); c.fillStyle = rgba(col as 'bone'); c.fillText(s, x, y); };
      // the three forms
      // the real images fade out at their edges (no photo borders in space), each centred on its galaxy
      const box = (im: HTMLCanvasElement, cx: number, cy: number, w: number) => c.drawImage(im, cx - w / 2, cy - (w * 520) / 640 / 2, w, (w * 520) / 640);
      const sf = this.soft!;
      box(sf.m87, 300, 540, 600); box(sf.m74, 960, 540, 600); box(sf.n4449, 1620, 540, 600);
      lab('ELLIPTICAL · M87', 60, 830); lab('SPIRAL · M74', 720, 830); lab('IRREGULAR · NGC 4449', 1380, 830);
      // ordered rotation vs a swarm: MODEL orbits drawn over the real galaxies. The disc (M74, seen face on): circular
      // orbits, all one way, flat rotation curve (ω ∝ 1/r). The elliptical (M87): orbits in random planes, seen in
      // projection. Each star leaves a fading trail of its last stretch.
      box(sf.m74, 520, 1500, 700); box(sf.m87, 1420, 1500, 700);
      const tt = t - this.ctx.start, trail = (xy: (q: number) => [number, number], q0: number, dq: number, col: 'ice' | 'ember') => {
        c.strokeStyle = rgba(col); c.lineWidth = 2.2; c.lineCap = 'round';
        for (let k = 0; k < 8; k++) {
          const [x0, y0] = xy(q0 - k * dq), [x1, y1] = xy(q0 - (k + 1) * dq);
          c.globalAlpha = 0.65 * (1 - k / 8); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        }
        const [x, y] = xy(q0); c.globalAlpha = 1; c.fillStyle = rgba(col); c.beginPath(); c.arc(x, y, 4.5, 0, TAU); c.fill();
      };
      c.save();
      for (const d of this.disc) trail((q) => [520 + d.r * Math.cos(q), 1500 - d.r * Math.sin(q)], d.a + (0.5 * 160 / d.r) * tt, 0.09, 'ice');
      for (const e of this.ell) {
        const w = 0.5 * 160 / e.a;
        trail((q) => { const u = e.a * Math.cos(q), v2 = e.b * Math.sin(q); return [1420 + u * e.e1[0]! + v2 * e.e2[0]!, 1500 - (u * e.e1[1]! + v2 * e.e2[1]!)]; }, e.p + w * tt, 0.09, 'ember');
      }
      c.restore();
      lab('A DISC: ALL GO ROUND ONE WAY', 260, 1772); lab('AN ELLIPTICAL: RANDOM ORBITS', 1150, 1772);
      mono(c, 'MODEL ORBITS ON THE REAL M74 (WEBB) AND M87 (HUBBLE)', 260, 1804, { col: rgba('bone', 0.6), size: 15, keep: true });
      // colour–magnitude
      const kc = prog(t, ph[4]!.at - 0.4, ph[4]!.at + 0.3);
      if (kc > 0) {
        c.save(); c.globalAlpha = kc;
        const X = (M: number) => CMD.x + ((-16 - M) / 8) * CMD.w, Y = (ur: number) => CMD.y + CMD.h - ((ur - 0.8) / 2.6) * CMD.h;
        c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 2; c.beginPath(); c.moveTo(CMD.x, CMD.y); c.lineTo(CMD.x, CMD.y + CMD.h); c.lineTo(CMD.x + CMD.w, CMD.y + CMD.h); c.stroke();
        for (const [M, ur] of this.cmd) { const q = Math.min(1, Math.max(0, (ur - 1.4) / 1.4)); c.fillStyle = `rgba(${Math.round(lerp(120, 255, q))},${Math.round(lerp(170, 120, q))},${Math.round(lerp(255, 80, q))},0.5)`; c.fillRect(X(M) - 1.5, Y(ur) - 1.5, 3, 3); }
        lab('BRIGHTER →', CMD.x + CMD.w - 150, CMD.y + CMD.h + 40, 22); lab('u − r COLOUR (REDDER ↑)', CMD.x + 140, CMD.y + 26, 22);
        const kb = prog(t, ph[5]!.at, ph[5]!.at + 0.4), kr = prog(t, ph[6]!.at, ph[6]!.at + 0.4);
        c.globalAlpha = kc * kb; lab('BLUE CLOUD: MAKING STARS', X(-17.5), Y(1.05), 30, 'ice');
        c.globalAlpha = kc * kr; lab('RED SEQUENCE: LOW ON GAS', X(-19.5), Y(3.15), 30, 'signal');
        c.restore();
      }
      // black hole vs bulge
      const kk = prog(t, ph[7]!.at - 0.4, ph[7]!.at + 0.3);
      if (kk > 0) {
        c.save(); c.globalAlpha = kk;
        const X = (lb: number) => KH.x + ((lb - 9) / 3.4) * KH.w, Y = (lm: number) => KH.y + KH.h - ((lm - 6) / 4.6) * KH.h;
        c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 2; c.beginPath(); c.moveTo(KH.x, KH.y); c.lineTo(KH.x, KH.y + KH.h); c.lineTo(KH.x + KH.w, KH.y + KH.h); c.stroke();
        for (const [k, lab2] of [[9, '10⁹'], [10, '10¹⁰'], [11, '10¹¹'], [12, '10¹²']] as const) { lab(lab2, X(k) - 20, KH.y + KH.h + 34, 20); }
        for (const [k, lab2] of [[6, '10⁶'], [8, '10⁸'], [10, '10¹⁰']] as const) { lab(lab2, KH.x - 70, Y(k) + 8, 20); }
        lab('BULGE MASS (SUNS) →', KH.x + KH.w - 280, KH.y + KH.h + 70, 22); lab('BLACK HOLE MASS (SUNS) ↑', KH.x + 140, KH.y + 70, 22);
        const kl = prog(t, ph[8]!.at, ph[8]!.at + 0.8, ease.inOutSine);
        c.strokeStyle = rgba('signal'); c.lineWidth = 4; c.beginPath();
        for (let k = 0; k <= 20; k++) { const lb = lerp(9.3, 12.3, (k / 20) * kl), lm = 9 + Math.log10(0.49) + 1.16 * (lb - 11); k ? c.lineTo(X(lb), Y(lm)) : c.moveTo(X(lb), Y(lm)); }
        c.stroke();
        for (const [lb, m, name] of this.kh) {
          const x = X(lb), y = Y(Math.log10(m));
          c.fillStyle = rgba(name === 'M 87' ? 'signal' : 'bone', 0.95); c.beginPath(); c.arc(x, y, 7, 0, TAU); c.fill();
          if (name === 'M 87') lab('M87', x + 12, y - 10, 22, 'signal');
        }
        c.globalAlpha = kk * kl; lab('M_BH ≈ 0.5 % OF THE BULGE', X(9.4), Y(9.55), 32, 'signal');
        c.restore();
      }
    }
    resetTransform(c);
    const credit = t < ph[2]!.at ? 'NASA, ESA/HUBBLE (M87 heic2411, NGC 4449 heic0711) · ESA/WEBB (M74)' : t < ph[4]!.at ? 'MODELS' : t < ph[7]!.at ? 'DATA · SDSS GALAXIES 0.02 < z < 0.08' : 'DATA · KORMENDY & HO 2013, TABLE 2 (45 ELLIPTICALS)';
    mono(c, credit, 1778, 1040, { col: rgba('bone', 0.6), size: 13, keep: true, align: 'right' });
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.45, grain: 0.03, vignette: 0.4 }; }
}
