// exo — lines 50–53 (Week 10: exoplanets). A Sun-like star (WASP-39, G8) and its planet WASP-39 b, size ratio to scale
// (transit depth ≈ 2.1 % → R_p/R_* ≈ 0.145), orbit not to scale.
//   "A planet's transit dims my glow;": the JWST light curve of WASP-39 b (JWST Transiting Exoplanet Community ERS team
//          2023, Nature 614, 649; Zenodo data behind Fig. 1, one 4.07 µm channel, binned).
//   "a wobble shows its pull:": the star circles the common centre of mass; its radial velocity swings (MODEL).
//   "hot Jupiters, super-Earths: six thousand worlds; the sky is full.": all confirmed planets with a period and a
//          mass, NASA Exoplanet Archive (pscomppars, 2026-12-06: 6,476 planets).
//   "I pass through their thin air, and gases leave their marks on me;": the packet grazes the planet's atmosphere;
//          the JWST transmission spectrum (EUREKA reduction): the CO₂ band at 4.3 µm (first clear detection).
//   "one faint gas line won't prove there's life: rule out what else could be.": SCHEMATIC: competing physical models
//          fitting the same noisy ~2.5σ bump (overlapping gas, M-dwarf starspots/TLS, flat line + binning noise,
//          abiotic geology/volcanoes). Example: K2-18 b, DMS — claimed (Madhusudhan et al. 2025), disputed/not confirmed.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog, TAU } from '../engine/util';
import { C, capTitle } from './_gd';
import { Exoplanet3D } from './_exoplanet';
import { LyricScene } from './_lyric';
import { drawFaintBumpBadge, drawMarineLifeGlyph, drawMolecule3D } from './_molecules';
import { packet } from './_photon';
import { orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const O = p3(), RS = 3, RP = 0.435, AORB = 8;
type W39 = { lc: [number, number, number][]; spec: [number, number, number][] };

export default class Exo extends LyricScene {
  exo3 = new Exoplanet3D();
  w: W39 | null = null;
  ex: [number, number, string][] = [];
  override async setup() {
    const [a, b] = await Promise.all([fetch('/assets/sim/wasp39.json').then((r) => r.json()), fetch('/assets/sim/exo.json').then((r) => r.json())]);
    this.w = a; this.ex = b;
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('transit dims my glow'), ly.get('hot Jupiters, super'), ly.get('I pass through their'), ly.get('one faint gas line')]; }
  override big() { return ['transit', 'wobble', 'jupiters', 'super-earths', 'thousand', 'full', 'air', 'gases', 'life', 'else'] ; }
  override band(i: number): [number, number, number] {
    if (i === 5) return [0, 0.72, 2.4];        // cleanly above WASP-39 b CO₂ panel
    if (i === 7) return [0, -0.78, 2.65];      // bottom strip cleanly below K2-18 b 3D animation
    if (i === 8) return [0.76, 0.74, 1.65];    // upper-right cleanly clear of ONE FAINT BUMP title
    return super.band(i);
  }
  /** Wobble orbital phase in ph[1]: starts at −π so planet (phase + π = 0) connects seamlessly from transit end. */
  private wobPhase(t: number) { const ph = this.phrases(); return -Math.PI + Math.max(0, t - ph[1]!.at) * 3.2; }
  private wobK(t: number) { const ph = this.phrases(); return prog(t, ph[1]!.at - 0.15, ph[1]!.at + 0.25) * (1 - prog(t, ph[2]!.at - 0.3, ph[2]!.at)); }
  /** The planet's orbital angle: transiting in ph[0], anti-phase 2-body orbit in ph[1], parked in front for ph[5..6], left-side orbit for K2-18 b in ph[7..8]. */
  private th(t: number) {
    const ph = this.phrases();
    if (t < ph[1]!.at) return lerp(-0.55, 0.0, prog(t, ph[0]!.at - 0.3, ph[0]!.end + 0.1));
    if (t < ph[2]!.at) return this.wobPhase(t) + Math.PI;
    if (t >= ph[7]!.at) return lerp(-0.35, 0.28, prog(t, ph[7]!.at, ph[8]!.end));
    return 0;
  }
  private planet(t: number): P3 { const a = this.th(t); return p3(AORB * Math.sin(a), 0, AORB * Math.cos(a)); }
  private star(t: number): P3 { const k = this.wobK(t), a = this.wobPhase(t); return p3(0.5 * k * Math.sin(a), 0, 0.5 * k * Math.cos(a)); }
  shot(i: number) {
    const P = p3(0, 0, AORB), K2 = p3(7.6, -0.4, 0);   // shift target right so K2-18 host star & planet frame on the left third
    return [
      { a: orbCam(O, 0, 0.04, 17, 40), b: orbCam(O, 0.02, 0.04, 16, 40) },
      { a: orbCam(O, 0.35, 0.52, 26, 40), b: orbCam(O, 0.45, 0.52, 24, 40) },
      { a: orbCam(O, 0.6, 0.3, 40, 40), b: orbCam(O, 0.62, 0.3, 42, 40) },
      { a: orbCam(O, 0.65, 0.3, 42, 40), b: orbCam(O, 0.7, 0.3, 46, 40) },
      { a: orbCam(O, 0.7, 0.4, 70, 40), b: orbCam(O, 0.8, 0.45, 90, 40) },
      { a: orbCam(P, 0.12, 0.05, 2.2, 40), b: orbCam(P, 0.1, 0.05, 2.0, 40) },
      { a: orbCam(P, 0.1, 0.05, 2.0, 40), b: orbCam(P, 0.08, 0.05, 1.9, 40) },
      { a: orbCam(K2, 0.08, 0.05, 24, 40), b: orbCam(K2, 0.12, 0.05, 23.5, 40) },
      { a: orbCam(K2, 0.12, 0.05, 23.5, 40), b: orbCam(K2, 0.15, 0.05, 23, 40) },
    ][Math.min(i, 8)]!;
  }
  override sky(t: number) {
    const ph = this.phrases(), plot = prog(t, ph[2]!.at - 0.2, ph[2]!.at + 0.4) * (1 - prog(t, ph[5]!.at - 0.3, ph[5]!.at));   // the all-planets plot
    const k2 = prog(t, ph[7]!.at - 0.15, ph[7]!.at + 0.35);   // K2-18: cooler M-dwarf host star with starspot activity
    const spotPulse = prog(t, lerp(ph[8]!.at, ph[8]!.end, 0.22), lerp(ph[8]!.at, ph[8]!.end, 0.35));
    return { sky: 0.3, bg: C('ink'), stars: plot > 0.98 ? [] : [{ c: this.star(t), R: RS, temp: lerp(0.58, 0.24, k2), act: lerp(0.7, 1.35, k2 * spotPulse), seed: 2, glow: lerp(0.8, 0.65, k2), bright: (1 - plot) * lerp(1, 0.88, k2) }] };
  }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), P = this.planet(t), S = this.star(t), lb = this.lb;
    const plotHide = prog(t, ph[2]!.at - 0.2, ph[2]!.at + 0.3) * (1 - prog(t, ph[5]!.at - 0.3, ph[5]!.at));
    const orb: P3[] = []; for (let k = 0; k <= 96; k++) { const a = (k / 96) * TAU; orb.push(p3(AORB * Math.sin(a), 0, AORB * Math.cos(a))); }
    lb.polyline(orb, 1.2, [0.4, 0.42, 0.48], 0.5 * (1 - prog(t, ph[5]!.at - 0.2, ph[5]!.at)));
    // Barycentre orbit ring of the star during the wobble shot (exaggerated)
    const kw = this.wobK(t);
    if (kw > 0.02) {
      const sOrb: P3[] = []; for (let k = 0; k <= 48; k++) { const a = (k / 48) * TAU; sOrb.push(p3(0.5 * Math.sin(a), 0, 0.5 * Math.cos(a))); }
      lb.polyline(sOrb, 1.8, [1.0, 0.55, 0.3], 0.7 * kw);
      lb.seg(-0.22, 0, 0, 0.22, 0, 0, 2, 0.95, 0.92, 0.88, kw);
      lb.seg(0, 0, -0.22, 0, 0, 0.22, 2, 0.95, 0.92, 0.88, kw);
    }
    // 3D textured exoplanet with swirling cloud bands & backlit atmospheric shell (replaces flat black circle!)
    const q = v.proj(P), qs = v.proj(S);
    if (q && qs && plotHide < 0.95) {
      const front = P.z > S.z;
      if (front || Math.hypot(q.x - qs.x, q.y - qs.y) > RS * qs.s) {
        const isK2 = t >= ph[7]!.at - 0.1;
        const rPlanet = isK2 ? RP * 1.28 : RP;
        const halo = t >= ph[5]!.at - 0.3 && t < ph[7]!.at ? 2.4 : 1.55;
        this.exo3.draw(this.ctx.renderer, out, v, t, P, rPlanet, S, { style: isK2 ? 1 : 0, spin: t * 0.28, I: 1 - plotHide, halo });
      }
    }
    const kg = prog(t, ph[5]!.at, ph[6]!.end);
    if (kg > 0 && kg < 1) {   // starlight grazing the planet's air: dimmed by CO₂ absorption (not redshifted!)
      const y = RP * 1.09, head = p3(P.x, P.y + y, lerp(P.z - 3, P.z + 3, kg));
      const dim = lerp(1.5, 0.68, prog(kg, 0.45, 0.6));
      packet(lb, v, head, p3(0, 0, 1), { len: 0.85, lam: 0.11, nm: 620, I: dim, t, width: 2.4 });
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), P = this.planet(t);
    const qs = v.proj(this.star(t)), qp = v.proj(P);
    // panels
    const panel = (x: number, y: number, w: number, h: number, k: number) => { c.save(); c.globalAlpha = k; c.fillStyle = 'rgba(8,8,10,0.86)'; c.fillRect(x, y, w, h); c.strokeStyle = rgba('bone', 0.35); c.lineWidth = 1; c.strokeRect(x, y, w, h); c.restore(); };
    const kl = prog(t, ph[0]!.at - 0.2, ph[0]!.at + 0.3) * (1 - prog(t, ph[1]!.at - 0.35, ph[1]!.at - 0.05));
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
    const kw = prog(t, ph[1]!.at, ph[1]!.at + 0.35) * (1 - prog(t, ph[2]!.at - 0.3, ph[2]!.at));
    if (kw > 0) {
      const X0 = 140, Y0 = 220, Wd = 620, Hd = 220; panel(X0 - 30, Y0 - 50, Wd + 60, Hd + 106, kw);
      const tSpan = Math.max(0.5, ph[1]!.end - ph[1]!.at), k = prog(t, ph[1]!.at, ph[1]!.end);
      c.save(); c.globalAlpha = kw;
      c.strokeStyle = rgba('bone', 0.28); c.setLineDash([6, 6]); c.beginPath(); c.moveTo(X0, Y0 + Hd / 2); c.lineTo(X0 + Wd, Y0 + Hd / 2); c.stroke(); c.setLineDash([]);
      c.strokeStyle = rgba('signal'); c.lineWidth = 3; c.beginPath();
      const rv = (u: number) => Math.sin(-Math.PI + u * tSpan * 3.2);   // phase-locked to −ż_star (away = +, toward = −)
      const nSteps = Math.max(1, Math.floor(90 * k));
      for (let j = 0; j <= nSteps; j++) { const u = j / 90, x = X0 + u * Wd, y = Y0 + Hd / 2 - rv(u) * Hd * 0.38; j ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke();
      const curX = X0 + k * Wd, curY = Y0 + Hd / 2 - rv(k) * Hd * 0.38;
      c.fillStyle = rgba('bone'); c.beginPath(); c.arc(curX, curY, 6, 0, TAU); c.fill();
      c.font = font(F.archivo(87.5, 800), 21); c.fillStyle = rgba('bone'); c.fillText('STAR RADIAL VELOCITY · DOPPLER WOBBLE', X0, Y0 - 18);
      c.font = font(F.mono(500), 13); c.fillStyle = rgba('signal', 0.85); c.fillText('AWAY (+)', X0 + 6, Y0 + 18);
      c.fillStyle = rgba('ice', 0.85); c.fillText('TOWARD (−)', X0 + 6, Y0 + Hd - 8);
      c.restore();
      mono(c, 'MODEL · WOBBLE EXAGGERATED · STAR & PLANET ORBIT COMMON BARYCENTRE', X0, Y0 + Hd + 34, { col: rgba('bone', 0.65 * kw), size: 13, keep: true });
    }
    // all the planets
    const ke = prog(t, ph[2]!.at - 0.2, ph[2]!.at + 0.4) * (1 - prog(t, ph[5]!.at - 0.3, ph[5]!.at));
    if (ke > 0) {
      const X0 = 300, X1 = 1700, Y0 = 170, Y1 = 900, X = (p: number) => X0 + ((Math.log10(p) + 1) / 6) * (X1 - X0), Y = (m: number) => Y1 - ((Math.log10(m) + 1) / 5.5) * (Y1 - Y0);
      panel(X0 - 90, Y0 - 60, X1 - X0 + 140, Y1 - Y0 + 140, ke);
      const wSup = ph[2]!.line.words.find((w) => w.w.toLowerCase().includes('super'))?.start ?? (ph[2]!.at + 0.6);
      const kH = prog(t, ph[2]!.at, ph[2]!.at + 0.5), kS = prog(t, wSup, wSup + 0.5);
      c.save(); c.globalAlpha = ke;
      for (const [p, m] of this.ex) {
        if (p <= 0.1 || m <= 0.1 || p > 1e5 || m > 3e4) continue;
        const hj = p < 10 && m > 100, se = m >= 1 && m <= 10;
        c.fillStyle = hj && kH > 0 ? `rgba(255,120,80,${0.4 + 0.5 * kH})` : se && kS > 0 ? `rgba(130,190,255,${0.4 + 0.5 * kS})` : 'rgba(235,230,220,0.35)';
        c.fillRect(X(p) - 2, Y(m) - 2, 4, 4);
      }
      c.font = font(F.archivo(87.5, 800), 22); c.fillStyle = rgba('bone');
      for (const [p, s] of [[1, '1 d'], [10, '10 d'], [100, '100 d'], [1000, '1,000 d'], [10000, '10,000 d']] as const) c.fillText(s, X(p) - 18, Y1 + 30);
      for (const [m, s] of [[1, 'EARTH'], [318, 'JUPITER']] as const) { c.fillText(s, X0 - 84, Y(m) + 8); }
      c.fillText('ORBIT PERIOD →', X1 - 180, Y1 + 62); c.fillText('MASS ↑', X0 - 40, Y0 - 24);
      c.font = font(F.archivo(100, 900), 34); c.fillStyle = rgba('signal', kH); c.fillText('HOT JUPITERS', X(1.2), Y(3000));
      c.fillStyle = rgba('ice', kS); c.fillText('SUPER-EARTHS', X(30), Y(2.2));
      const kc = prog(t, ph[3]!.at, ph[3]!.at + 0.4);
      c.textAlign = 'right';
      c.fillStyle = rgba('bone', kc); c.font = font(F.archivo(100, 900), 54); c.fillText('6,476 CONFIRMED', X1 - 24, Y1 - 72);
      c.fillStyle = rgba('bone', 0.72 * kc); c.font = font(F.mono(500), 16); c.fillText('6,070 WITH MASS OR M sin i PLOTTED', X1 - 24, Y1 - 42);
      c.textAlign = 'left';
      c.restore();
      mono(c, 'DATA · NASA EXOPLANET ARCHIVE (pscomppars), 6 DEC 2026 · MASS / M sin i', 1778, 1040, { col: rgba('bone', 0.6 * ke), size: 13, keep: true, align: 'right' });
    }
    // the transmission spectrum
    const ks = prog(t, ph[6]!.at - 0.1, ph[6]!.at + 0.4) * (1 - prog(t, ph[7]!.at - 0.2, ph[7]!.at));
    if (ks > 0 && this.w) {
      const X0 = 1100, Y0 = 235, Wd = 680, Hd = 340, sp = this.w.spec, X = (l: number) => X0 + ((l - 2.9) / 2.3) * Wd, Y = (d: number) => Y0 + Hd - ((d - 20800) / 2300) * Hd;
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
    // K2-18 b (4:00-4:03): animated 3D DMS <-> Earth ocean life link + 2 animated physical alternatives (no PPT multi-curve soup!)
    const kq = prog(t, ph[7]!.at - 0.1, ph[7]!.at + 0.35);
    if (kq > 0) {
      this.drawK218bAnimated(c, t, kq, ph, qs, qp);
      capTitle(c, 'ONE FAINT BUMP IS NOT PROOF', 'K2-18 b · DMS CLAIMED (2025), DISPUTED / NOT CONFIRMED', kq, 'signal', 184, 38);
    }
    this.sing(c, t, v);
  }

  /** K2-18 b animated visual story: 3D rotating DMS molecule linked to Earth ocean phytoplankton +
   *  2 vivid animated non-biological alternatives: (1) Active M-dwarf star spots (TLS), (2) Abiotic CH4 / hydrocarbon haze. */
  private drawK218bAnimated(c: C2, t: number, kq: number, ph: ReturnType<Exo['phrases']>, qs: { x: number; y: number; s: number } | null, qp: { x: number; y: number; s: number } | null) {
    const t7a = ph[7]!.at, t8a = ph[8]!.at, t8b = ph[8]!.end;
    const kDms = prog(t, t7a + 0.08, t7a + 0.55, ease.outCubic);
    const kAlt1 = prog(t, t8a, lerp(t8a, t8b, 0.36), ease.outCubic);              // Alternative 1: active M-dwarf starspots (TLS)
    const kAlt2 = prog(t, lerp(t8a, t8b, 0.38), lerp(t8a, t8b, 0.74), ease.outCubic); // Alternative 2: abiotic CH4 / haze

    c.save();
    c.globalAlpha = kq;

    // 1. DMS <-> EARTH LIFE ANIMATION (center-upper right: live 3D DMS molecule + ocean phytoplankton glyph)
    const dmsDim = lerp(1.0, 0.42, Math.max(kAlt1, kAlt2));
    if (kDms > 0.02) {
      const lifeX = 960, lifeY = 420, dmsX = 1295, dmsY = 420;
      c.save(); c.globalAlpha = kq * kDms * dmsDim;
      // Glowing Earth ocean / marine phytoplankton life glyph
      drawMarineLifeGlyph(c, lifeX, lifeY, 74, t, kq * kDms * dmsDim);
      c.font = font(F.archivo(87.5, 800), 21); c.fillStyle = rgba('ice'); c.textAlign = 'center';
      c.fillText('OCEAN LIFE (EARTH)', lifeX, lifeY + 104);
      mono(c, 'PHYTOPLANKTON MAKES DMS', lifeX, lifeY + 128, { col: rgba('bone', 0.72), size: 13, keep: true, align: 'center' });
      // Animated dashed biological arrow linking life -> 3D DMS molecule
      c.strokeStyle = rgba('gold', 0.85); c.lineWidth = 2.6; c.setLineDash([8, 6]); c.lineDashOffset = -t * 36;
      c.beginPath(); c.moveTo(lifeX + 86, lifeY); c.lineTo(dmsX - 118, dmsY); c.stroke(); c.setLineDash([]);
      c.fillStyle = rgba('gold'); c.beginPath(); c.moveTo(dmsX - 112, dmsY); c.lineTo(dmsX - 126, dmsY - 8); c.lineTo(dmsX - 126, dmsY + 8); c.closePath(); c.fill();
      mono(c, 'BIOSIGNATURE?', (lifeX + dmsX) / 2 - 14, lifeY - 14, { col: rgba('gold', 0.92), size: 13, keep: true, align: 'center' });
      // Live 3D rotating DMS (CH3)2S molecule!
      drawMolecule3D(c, 'dms', dmsX, dmsY, 64, t * 1.15, 0.28 + 0.14 * Math.sin(t * 0.9), kq * kDms * dmsDim);
      c.font = font(F.archivo(100, 900), 23); c.fillStyle = rgba('gold'); c.fillText('DMS  (CH₃)₂S', dmsX, dmsY + 104);
      mono(c, 'CLAIMED IN K2-18 b (2025)', dmsX, dmsY + 128, { col: rgba('bone', 0.72), size: 13, keep: true, align: 'center' });
      c.textAlign = 'left';
      c.restore();
    }

    // 2. COMPACT FAINT SIGNAL BADGE (bottom-center-right, linking to planet atmosphere)
    drawFaintBumpBadge(c, 880, 622, 435, 196, t, kq * kDms, kAlt1, kAlt2);

    // 3. ANIMATED ALTERNATIVE ①: ACTIVE M-DWARF STAR SPOTS (TLS) right on the 3D host star + animated ray to the signal
    if (kAlt1 > 0.02 && qs) {
      const sr = RS * qs.s;
      c.save(); c.globalAlpha = kq * kAlt1;
      // Rotating cool magnetic starspots + bright faculae arcs on the 3D red M-dwarf star
      const rot = (t - t8a) * 0.55;
      for (const [a0, lat, r0] of [[-0.45, -0.24, 0.15], [0.22, -0.34, 0.12], [-0.15, 0.28, 0.14], [0.55, 0.14, 0.10]] as const) {
        const ang = a0 + rot, vis = Math.cos(ang);
        if (vis < 0.15) continue;
        const sx = qs.x + Math.sin(ang) * sr * 0.78, sy = qs.y + lat * sr;
        const rx = r0 * sr * vis, ry = r0 * sr * 0.85;
        // Bright facula rim around cool dark starspot
        c.strokeStyle = rgba('gold', 0.75 * vis); c.lineWidth = 3.5;
        c.beginPath(); c.ellipse(sx, sy, rx * 1.18, ry * 1.18, 0.2, 0, TAU); c.stroke();
        c.fillStyle = 'rgba(22,6,4,0.82)';
        c.beginPath(); c.ellipse(sx, sy, rx, ry, 0.2, 0, TAU); c.fill();
        c.strokeStyle = rgba('signal', 0.92 * vis); c.lineWidth = 2; c.stroke();
      }
      // Animated callout card cleanly positioned to the right (no chart clutter!)
      const ax = 1365, ay = 582;
      c.fillStyle = 'rgba(12,8,8,0.88)'; c.fillRect(ax, ay, 470, 108);
      c.fillStyle = rgba('signal'); c.fillRect(ax, ay, 6, 108);
      c.strokeStyle = rgba('signal', 0.55); c.lineWidth = 1.2; c.strokeRect(ax, ay, 470, 108);
      c.font = font(F.archivo(87.5, 900), 22); c.fillStyle = rgba('signal');
      c.fillText('1 · STAR SPOTS (ACTIVE M-DWARF)', ax + 18, ay + 36);
      c.font = font(F.archivo(87.5, 700), 17); c.fillStyle = rgba('bone', 0.9);
      c.fillText('COOL SPOTS ON THE STAR CONTAMINATE', ax + 18, ay + 66);
      c.fillText('THE SPECTRUM & MIMIC A GAS LINE (TLS)', ax + 18, ay + 90);
      // Animated dashed light ray connecting starspots on K2-18 -> faint bump badge
      c.strokeStyle = rgba('signal', 0.78); c.lineWidth = 2; c.setLineDash([7, 5]); c.lineDashOffset = -t * 42;
      c.beginPath(); c.moveTo(qs.x + sr * 0.7, qs.y + sr * 0.28); c.lineTo(880, 720); c.stroke(); c.setLineDash([]);
      c.restore();
    }

    // 4. ANIMATED ALTERNATIVE ②: 3D ROTATING ABIOTIC CH₄ MOLECULE + PHOTOCHEMICAL HAZE ON RIGHT
    if (kAlt2 > 0.02) {
      const mx = 1600, my = 415;
      c.save(); c.globalAlpha = kq * kAlt2;
      // Swirling abiotic hydrocarbon haze halo behind 3D CH4 molecule
      const hg = c.createRadialGradient(mx, my, 12, mx, my, 118);
      hg.addColorStop(0, 'rgba(255,190,85,0.28)'); hg.addColorStop(1, 'rgba(255,140,40,0)');
      c.fillStyle = hg; c.beginPath(); c.arc(mx, my, 118, 0, TAU); c.fill();
      drawMolecule3D(c, 'ch4', mx, my, 68, -t * 1.35, 0.35 + 0.16 * Math.cos(t), kq * kAlt2);
      // Clean callout card below Alternative 1
      const bx = 1365, by = 710;
      c.fillStyle = 'rgba(12,11,8,0.88)'; c.fillRect(bx, by, 470, 108);
      c.fillStyle = rgba('gold'); c.fillRect(bx, by, 6, 108);
      c.strokeStyle = rgba('gold', 0.55); c.lineWidth = 1.2; c.strokeRect(bx, by, 470, 108);
      c.font = font(F.archivo(87.5, 900), 22); c.fillStyle = rgba('gold');
      c.fillText('2 · ABIOTIC GASES (CH₄ / HAZE)', bx + 18, by + 36);
      c.font = font(F.archivo(87.5, 700), 17); c.fillStyle = rgba('bone', 0.9);
      c.fillText('NON-BIOLOGICAL HYDROCARBONS & HAZE', bx + 18, by + 66);
      c.fillText('ABSORB AT OVERLAPPING WAVELENGTHS', bx + 18, by + 90);
      c.restore();
    }

    // Subtle pointer label on K2-18 b itself
    if (qp) {
      mono(c, 'K2-18 b', qp.x, qp.y + RP * 1.28 * qp.s + 24, { col: rgba('ice', 0.92 * kq), size: 14, keep: true, align: 'center' });
    }
    c.restore();
  }
  override post(): PostOverrides { return { bloom: 0.55, grain: 0.03, vignette: 0.42 }; }
}
