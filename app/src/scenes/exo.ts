// exo — lines 50–53 (Week 10: exoplanets). A Sun-like star (WASP-39, G8) and its planet WASP-39 b, size ratio to scale
// (transit depth ≈ 2.1 % → R_p/R_* ≈ 0.145), orbit not to scale.
//   "A planet's transit dims my glow;": the JWST light curve of WASP-39 b (JWST Transiting Exoplanet Community ERS team
//          2023, Nature 614, 649; Zenodo data behind Fig. 1, one 4.07 µm channel, binned).
//   "a wobble shows its pull:": the star circles the common centre of mass; its radial velocity swings (MODEL).
//   "hot Jupiters, super-Earths: six thousand worlds; the sky is full.": all confirmed planets with a period and a
//          mass, NASA Exoplanet Archive (pscomppars, 2026-12-06: 6,476 planets).
//   "I pass through their thin air, and gases leave their marks on me;": the packet grazes the planet's atmosphere;
//          the JWST transmission spectrum (EUREKA reduction): the CO₂ band at 4.3 µm (first clear detection).
//   "one faint gas line won't prove there's life: rule out what else could be.": SCHEMATIC: a single line, and the
//          other things that could make it. Example: K2-18 b, DMS — claimed (Madhusudhan et al. 2025), not confirmed.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog, TAU } from '../engine/util';
import { C, capTitle } from './_gd';
import { LyricScene } from './_lyric';
import { packet } from './_photon';
import { orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const O = p3(), RS = 3, RP = 0.435, AORB = 8;
type W39 = { lc: [number, number, number][]; spec: [number, number, number][] };

export default class Exo extends LyricScene {
  w: W39 | null = null;
  ex: [number, number, string][] = [];
  override async setup() {
    const [a, b] = await Promise.all([fetch('/assets/sim/wasp39.json').then((r) => r.json()), fetch('/assets/sim/exo.json').then((r) => r.json())]);
    this.w = a; this.ex = b;
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('transit dims my glow'), ly.get('hot Jupiters, super'), ly.get('I pass through their'), ly.get('one faint gas line')]; }
  override big() { return ['transit', 'wobble', 'jupiters', 'super-earths', 'thousand', 'full', 'air', 'gases', 'life', 'else'] ; }
  /** The planet's orbital angle: crossing the star in phrase 0, then parked in front of it. */
  private th(t: number) { const ph = this.phrases(); return lerp(-0.55, 0.0, prog(t, ph[0]!.at - 0.3, ph[0]!.end + 0.2)); }
  private planet(t: number): P3 { const a = this.th(t); return p3(AORB * Math.sin(a), 0, AORB * Math.cos(a)); }
  private star(t: number): P3 { const ph = this.phrases(), k = prog(t, ph[1]!.at - 0.2, ph[1]!.at + 0.3) * (1 - prog(t, ph[2]!.at - 0.3, ph[2]!.at)), a = (t - ph[1]!.at) * 3.2; return p3(0.35 * k * Math.sin(a), 0, 0.35 * k * Math.cos(a)); }
  shot(i: number) {
    const P = p3(0, 0, AORB);
    return [
      { a: orbCam(O, 0, 0.04, 17, 40), b: orbCam(O, 0.02, 0.04, 16, 40) },
      { a: orbCam(O, 0.4, 0.5, 26, 40), b: orbCam(O, 0.5, 0.5, 24, 40) },
      { a: orbCam(O, 0.6, 0.3, 40, 40), b: orbCam(O, 0.62, 0.3, 42, 40) },
      { a: orbCam(O, 0.65, 0.3, 42, 40), b: orbCam(O, 0.7, 0.3, 46, 40) },
      { a: orbCam(O, 0.7, 0.4, 70, 40), b: orbCam(O, 0.8, 0.45, 90, 40) },
      { a: orbCam(P, 0.12, 0.05, 2.2, 40), b: orbCam(P, 0.1, 0.05, 2.0, 40) },
      { a: orbCam(P, 0.1, 0.05, 2.0, 40), b: orbCam(P, 0.08, 0.05, 1.9, 40) },
      { a: orbCam(O, 0.2, 0.1, 30, 40), b: orbCam(O, 0.25, 0.1, 32, 40) },
      { a: orbCam(O, 0.25, 0.1, 32, 40), b: orbCam(O, 0.3, 0.1, 34, 40) },
    ][Math.min(i, 8)]!;
  }
  override sky(t: number) {
    const ph = this.phrases(), plot = prog(t, ph[2]!.at - 0.2, ph[2]!.at + 0.4) * (1 - prog(t, ph[5]!.at - 0.3, ph[5]!.at));   // the all-planets plot
    return { sky: 0.3, bg: C('ink'), stars: plot > 0.98 ? [] : [{ c: this.star(t), R: RS, temp: 0.58, act: 0.7, seed: 2, glow: 0.8, bright: 1 - plot }] };
  }
  override world(f: Frame, _o: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), P = this.planet(t), lb = this.lb;
    const orb: P3[] = []; for (let k = 0; k <= 96; k++) { const a = (k / 96) * TAU; orb.push(p3(AORB * Math.sin(a), 0, AORB * Math.cos(a))); }
    lb.polyline(orb, 1.2, [0.4, 0.42, 0.48], 0.5 * (1 - prog(t, ph[5]!.at - 0.2, ph[5]!.at)));
    const kg = prog(t, ph[5]!.at, ph[6]!.end);
    if (kg > 0 && kg < 1) {   // the packet, from the star through the rim of the planet's air, toward us
      const y = RP * 1.06, head = p3(P.x, P.y + y, lerp(P.z - 3, P.z + 3, kg));
      packet(lb, v, head, p3(0, 0, 1), { len: 0.8, lam: 0.1, nm: lerp(560, 700, prog(kg, 0.45, 0.6)), I: 1.4, t, width: 2.4 });
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), P = this.planet(t);
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => capTitle(c, big, small, k, col as PaletteKey, y, 54);
    // the planet: a dark disc in front of the star, with a thin lit rim of air
    const q = v.proj(P), qs = v.proj(this.star(t));
    if (q && qs && t < ph[7]!.at) {
      const r = RP * q.s, front = P.z > 0;
      if (front || Math.hypot(q.x - qs.x, q.y - qs.y) > RS * qs.s) {
        c.save(); c.fillStyle = 'rgb(10,9,10)'; c.beginPath(); c.arc(q.x, q.y, r, 0, TAU); c.fill();
        c.strokeStyle = `rgba(255,190,130,${t > ph[5]!.at - 0.3 ? 0.85 : 0.35})`; c.lineWidth = Math.max(1.2, r * 0.05); c.beginPath(); c.arc(q.x, q.y, r * 1.04, 0, TAU); c.stroke(); c.restore();
      }
    }
    // panels
    const panel = (x: number, y: number, w: number, h: number, k: number) => { c.save(); c.globalAlpha = k; c.fillStyle = 'rgba(8,8,10,0.82)'; c.fillRect(x, y, w, h); c.strokeStyle = rgba('bone', 0.35); c.lineWidth = 1; c.strokeRect(x, y, w, h); c.restore(); };
    const kl = prog(t, ph[0]!.at - 0.2, ph[0]!.at + 0.3) * (1 - prog(t, ph[1]!.at + 0.3, ph[1]!.at + 0.7));
    if (kl > 0 && this.w) {
      const X0 = 1180, Y0 = 170, Wd = 620, Hd = 300; panel(X0 - 30, Y0 - 50, Wd + 60, Hd + 110, kl);
      const lc = this.w.lc, ta = lc[0]![0], tb = lc.at(-1)![0], X = (x: number) => X0 + ((x - ta) / (tb - ta)) * Wd, Y = (fl: number) => Y0 + ((1.003 - fl) / 0.03) * Hd;
      const now = lerp(ta, tb, prog(t, ph[0]!.at - 0.3, ph[0]!.end + 0.2));
      c.save(); c.globalAlpha = kl;
      for (const [x, fl] of lc) { if (x > now) break; c.fillStyle = rgba('ice'); c.beginPath(); c.arc(X(x), Y(fl), 4, 0, TAU); c.fill(); }
      c.font = font(F.archivo(87.5, 800), 22); c.fillStyle = rgba('bone'); c.fillText('BRIGHTNESS OF THE STAR', X0, Y0 - 18); c.fillText('TIME →', X0 + Wd - 90, Y0 + Hd + 34);
      c.fillStyle = rgba('signal'); c.fillText('−2 %: THE PLANET IN FRONT', X0 + 150, Y0 + Hd - 20);
      c.restore();
      mono(c, 'DATA · JWST NIRSpec, WASP-39 b · ERS TEAM 2023 (NATURE 614, 649)', 1778, 1040, { col: rgba('bone', 0.6 * kl), size: 13, keep: true, align: 'right' });
    }
    const kw = prog(t, ph[1]!.at, ph[1]!.at + 0.4) * (1 - prog(t, ph[2]!.at - 0.3, ph[2]!.at));
    if (kw > 0) {
      const X0 = 140, Y0 = 220, Wd = 620, Hd = 220; panel(   // top left: the top right is the lyric's
      X0 - 30, Y0 - 50, Wd + 60, Hd + 100, kw);
      c.save(); c.globalAlpha = kw; c.strokeStyle = rgba('signal'); c.lineWidth = 3; c.beginPath();
      const k = prog(t, ph[1]!.at, ph[1]!.end);
      for (let j = 0; j <= 80 * k; j++) { const x = X0 + (j / 80) * Wd, y = Y0 + Hd / 2 - Math.sin((j / 80) * TAU * 1.5) * Hd * 0.4; j ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke(); c.font = font(F.archivo(87.5, 800), 22); c.fillStyle = rgba('bone'); c.fillText('THE STAR\'S SPEED TOWARD / AWAY (DOPPLER)', X0, Y0 - 18); c.restore();
      mono(c, 'MODEL', X0, Y0 + Hd + 30, { col: rgba('bone', 0.6 * kw), size: 15, keep: true });
    }
    // all the planets
    const ke = prog(t, ph[2]!.at - 0.2, ph[2]!.at + 0.4) * (1 - prog(t, ph[5]!.at - 0.3, ph[5]!.at));
    if (ke > 0) {
      const X0 = 300, X1 = 1700, Y0 = 170, Y1 = 900, X = (p: number) => X0 + ((Math.log10(p) + 1) / 6) * (X1 - X0), Y = (m: number) => Y1 - ((Math.log10(m) + 1) / 5.5) * (Y1 - Y0);
      panel(X0 - 90, Y0 - 60, X1 - X0 + 140, Y1 - Y0 + 140, ke);
      const kH = prog(t, ph[2]!.at, ph[2]!.at + 0.5), kS = prog(t, ph[2]!.line.words[1]!.start, ph[2]!.line.words[1]!.start + 0.5);
      c.save(); c.globalAlpha = ke;
      for (const [p, m] of this.ex) {
        if (p <= 0.1 || m <= 0.1 || p > 1e5 || m > 3e4) continue;
        const hj = p < 10 && m > 100, se = m >= 1 && m <= 10;
        c.fillStyle = hj && kH > 0 ? `rgba(255,120,80,${0.4 + 0.5 * kH})` : se && kS > 0 ? `rgba(130,190,255,${0.4 + 0.5 * kS})` : 'rgba(235,230,220,0.35)';
        c.fillRect(X(p) - 2, Y(m) - 2, 4, 4);
      }
      c.font = font(F.archivo(87.5, 800), 22); c.fillStyle = rgba('bone');
      for (const [p, s] of [[1, '1 day'], [10, '10'], [100, '100'], [1000, '1,000'], [10000, '10,000 days']] as const) c.fillText(s, X(p) - 16, Y1 + 30);
      for (const [m, s] of [[1, 'EARTH'], [318, 'JUPITER']] as const) { c.fillText(s, X0 - 84, Y(m) + 8); }
      c.fillText('ORBIT PERIOD →', X1 - 180, Y1 + 62); c.fillText('MASS ↑', X0 - 40, Y0 - 24);
      c.font = font(F.archivo(100, 900), 34); c.fillStyle = rgba('signal', kH); c.fillText('HOT JUPITERS', X(1.2), Y(3000));
      c.fillStyle = rgba('ice', kS); c.fillText('SUPER-EARTHS', X(30), Y(2.2));
      const kc = prog(t, ph[3]!.at, ph[3]!.at + 0.4);
      c.fillStyle = rgba('bone', kc); c.font = font(F.archivo(100, 900), 64); c.fillText('6,476 PLANETS', X1 - 520, Y0 + 70);
      c.restore();
      mono(c, 'DATA · NASA EXOPLANET ARCHIVE (pscomppars), 6 DEC 2026 · PLANETS WITH A MASS', 1778, 1040, { col: rgba('bone', 0.6 * ke), size: 13, keep: true, align: 'right' });
    }
    // the transmission spectrum
    const ks = prog(t, ph[6]!.at - 0.1, ph[6]!.at + 0.4) * (1 - prog(t, ph[7]!.at - 0.2, ph[7]!.at));
    if (ks > 0 && this.w) {
      const X0 = 1100, Y0 = 170, Wd = 680, Hd = 360, sp = this.w.spec, X = (l: number) => X0 + ((l - 2.9) / 2.3) * Wd, Y = (d: number) => Y0 + Hd - ((d - 20800) / 2300) * Hd;
      panel(X0 - 40, Y0 - 60, Wd + 80, Hd + 130, ks);
      c.save(); c.globalAlpha = ks;
      for (const [l, d, e] of sp) { c.fillStyle = rgba('bone', 0.9); c.fillRect(X(l) - 1, Y(d + e), 2, Y(d - e) - Y(d + e)); c.beginPath(); c.arc(X(l), Y(d), 4, 0, TAU); c.fill(); }
      c.fillStyle = rgba('signal'); c.font = font(F.archivo(100, 900), 40); c.fillText('CO₂', X(4.3) - 30, Y0 + 20);
      c.strokeStyle = rgba('signal'); c.lineWidth = 2; c.beginPath(); c.moveTo(X(4.3), Y0 + 30); c.lineTo(X(4.3), Y0 + 70); c.stroke();
      c.font = font(F.archivo(87.5, 800), 22); c.fillStyle = rgba('bone'); c.fillText('WAVELENGTH (µm) →', X0 + Wd - 230, Y0 + Hd + 38); c.fillText('LIGHT BLOCKED ↑', X0, Y0 - 20);
      for (const l of [3, 4, 5]) c.fillText(`${l}`, X(l) - 6, Y0 + Hd + 38);
      c.restore();
      mono(c, 'DATA · JWST ERS 2023, WASP-39 b (EUREKA REDUCTION) · FIRST CLEAR CO₂ IN AN EXOPLANET', 1778, 1040, { col: rgba('bone', 0.6 * ks), size: 13, keep: true, align: 'right' });
    }
    // one line is not life
    const kq = prog(t, ph[7]!.at, ph[7]!.at + 0.4);
    if (kq > 0) {
      c.save(); c.globalAlpha = kq; c.fillStyle = 'rgba(8,8,10,0.85)'; c.fillRect(0, 0, 1920, 1080);
      c.strokeStyle = rgba('bone'); c.lineWidth = 4; c.beginPath();
      for (let j = 0; j <= 100; j++) { const x = 240 + j * 7, y = 560 - 120 * Math.exp(-Math.pow((j - 50) / 6, 2)) + 6 * Math.sin(j * 1.7); j ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke(); c.font = font(F.archivo(100, 900), 120); c.fillStyle = rgba('signal'); c.fillText('?', 560, 400);
      const alts = ['ANOTHER GAS WITH A LINE THERE?', 'SPOTS ON THE STAR?', 'NOISE IN THE DATA?', 'ROCKS AND VOLCANOES?'];
      alts.forEach((s, k) => {
        const tk = lerp(ph[8]!.at, ph[8]!.end, k / alts.length), kx = prog(t, tk, tk + 0.3);
        c.font = font(F.archivo(87.5, 800), 40); c.fillStyle = rgba('bone'); c.fillText(s, 1060, 360 + k * 80);
        if (kx > 0) { c.strokeStyle = rgba('signal'); c.lineWidth = 4; c.beginPath(); c.moveTo(1050, 346 + k * 80); c.lineTo(1050 + c.measureText(s).width * kx, 346 + k * 80); c.stroke(); }
      });
      c.restore();
      cap('ONE LINE IS NOT PROOF', 'K2-18 b · DMS: CLAIMED (2025), NOT CONFIRMED · SCHEMATIC', kq, 'signal');
    }
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.55, grain: 0.03, vignette: 0.42 }; }
}
