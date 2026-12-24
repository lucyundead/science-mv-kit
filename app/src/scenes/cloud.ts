// cloud — lines 8–9 (Week 2: star formation). Hold the Line's ray-marched cold cloud, one shot per phrase.
//   "When gravity beats pressure back,": a dense knot; inward gravity arrows outgrow the outward pressure arrows.
//          The Jeans criterion: a clump collapses when its mass exceeds the Jeans mass M_J ∝ T^(3/2) ρ^(−1/2).
//   "a cold cloud starts to fall,": T ≈ 10 K (molecular cloud cores; Bergin & Tafalla 2007, ARA&A 45, 339); on
//          "fall" the cloud falls in. Free-fall time t_ff = √(3π / 32Gρ) ≈ 3 × 10⁵ yr for n(H₂) = 10⁴ cm⁻³.
//   "and breaks in clumps,": the cloud fragments; the clumps light up as stars.
//   "so most stars start as siblings,": pull back to the whole cluster. Most stars form in clusters (embedded clusters
//          hold 70–90% of young stars; Lada & Lada 2003, ARA&A 41, 57).
//   "big and small.": the masses are a sample of 1,000 from the Kroupa (2001) IMF (MNRAS 322, 231): dN/dm ∝ m^−1.3
//          for 0.08–0.5 M☉, m^−2.3 for 0.5–50 M☉. A few big (blue), mostly small (red). MODEL, not a real cluster.
import * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { cloudPass, CLOUD_LIGHTS } from './_cloud';
import { LIN, rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { clamp, ease, hash, lerp, mulberry32, prog, pulse, TAU } from '../engine/util';
import { GdScene } from './_gd';
import { faceLine, shotCam, sungWorld, type Shot } from './_stage';
import { splitAfter } from './_sung';
import { orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

/** One draw from the Kroupa (2001) IMF, 0.08–50 M☉ (inverse transform on the two power-law pieces). */
function kroupa(u: number, v: number): number {
  const seg = (a: number, m0: number, m1: number, k: number) => (k * (Math.pow(m1, 1 - a) - Math.pow(m0, 1 - a))) / (1 - a);
  const A1 = seg(1.3, 0.08, 0.5, 1), A2 = seg(2.3, 0.5, 50, 0.5);   // 0.5 keeps dN/dm continuous at 0.5 M☉
  const inv = (a: number, m0: number, m1: number, x: number) => Math.pow(lerp(Math.pow(m0, 1 - a), Math.pow(m1, 1 - a), x), 1 / (1 - a));
  return u < A1 / (A1 + A2) ? inv(1.3, 0.08, 0.5, v) : inv(2.3, 0.5, 50, v);
}

// c: its sub-clump's centre; d: its offset from it; ax, w: the axis and rate of its orbit about the clump (sped up)
type Sis = { p: P3; m: number; ti: number; c: P3; d: P3; ax: P3; w: number };
const O = p3();

export default class Cloud extends GdScene {
  pass = cloudPass();
  sis: Sis[] = [];
  nBig = 0; nSmall = 0;

  override setup() {
    const L9 = this.L9(), r = mulberry32(5), t0 = L9.words[1]!.start, t1 = L9.words[9]!.end;
    for (let i = 0; i < 1000; i++) {
      const cl = Math.floor(r() * 7);   // a few sub-clumps
      const cx = (hash(cl, 1) - 0.5) * 26, cy = (hash(cl, 2) - 0.5) * 10, cz = (hash(cl, 3) - 0.5) * 26;
      const g = () => (r() + r() + r() - 1.5) * 4.5;
      const m = kroupa(r(), r());
      const d = p3(g(), g() * 0.6, g()), dr = Math.hypot(d.x, d.y, d.z);
      const a = p3(r() - 0.5, r() * 0.6 + 0.4, r() - 0.5), an = Math.hypot(a.x, a.y, a.z);
      // inner stars orbit faster about the clump (illustrative, sped up), in either sense
      const w = (r() < 0.5 ? -1 : 1) * 0.55 / Math.sqrt(0.6 + dr / 3);
      this.sis.push({ p: p3(cx + d.x, cy + d.y, cz + d.z), m, ti: lerp(t0, t1, Math.pow(r(), 0.7)), c: p3(cx, cy, cz), d, ax: p3(a.x / an, a.y / an, a.z / an), w });
    }
    this.sis.sort((a, b) => b.m - a.m);
    this.nBig = this.sis.filter((s) => s.m > 8).length;
    this.nSmall = this.sis.filter((s) => s.m < 0.5).length;
  }
  /** Where a star is at t: it orbits its clump (Rodrigues rotation of its offset), the clumps swirl about the cluster's
   *  centre and drift slowly together (sub-clusters merging). Sped up; a pure function of t. */
  private pos(s: Sis, t: number): P3 {
    const k = Math.max(0, t - this.L9().start), th = s.w * k, co = Math.cos(th), si = Math.sin(th), { d, ax } = s;
    const dot = ax.x * d.x + ax.y * d.y + ax.z * d.z;
    const x = d.x * co + (ax.y * d.z - ax.z * d.y) * si + ax.x * dot * (1 - co);
    const y = d.y * co + (ax.z * d.x - ax.x * d.z) * si + ax.y * dot * (1 - co);
    const z = d.z * co + (ax.x * d.y - ax.y * d.x) * si + ax.z * dot * (1 - co);
    const ph = 0.12 * k, shrink = 1 - 0.18 * Math.min(1, k / 8), cx = s.c.x * shrink, cz = s.c.z * shrink;
    return p3(cx * Math.cos(ph) - cz * Math.sin(ph) + x, s.c.y * shrink + y, cx * Math.sin(ph) + cz * Math.cos(ph) + z);
  }
  private L8() { return this.ctx.lyrics.get('When gravity beats'); }
  private L9() { return this.ctx.lyrics.get('and breaks in clumps'); }
  private tFall() { const w = this.L8().words; return w.find((x) => x.w.toLowerCase().startsWith('fall'))!.start; }

  /** One shot per phrase: the knot and its forces; closer as it falls; inside the breaking cloud; the cluster; wider. */
  shots(): Shot[] {
    const L8 = this.L8(), L9 = this.L9(), s1 = splitAfter(L8, ','), c1 = splitAfter(L9, ','), c2 = splitAfter(L9, ',', 1);
    return [
      { at: this.ctx.start, a: orbCam(O, -0.35, 0.2, 46, 40), b: orbCam(O, -0.25, 0.17, 40, 40) },
      { at: L8.words[s1]!.start, a: orbCam(O, -0.05, 0.1, 15, 38), b: orbCam(O, 0.08, 0.08, 12.5, 38) },
      { at: L9.words[0]!.start, a: orbCam(O, 0.3, 0.12, 18, 42), b: orbCam(O, 0.48, 0.16, 24, 42) },
      { at: L9.words[c1]!.start, a: orbCam(O, 0.9, 0.25, 36, 40), b: orbCam(O, 1.05, 0.28, 42, 40) },
      { at: L9.words[c2]!.start, a: orbCam(O, 1.2, 0.3, 48, 40), b: orbCam(O, 1.3, 0.3, 52, 40) },
    ];
  }
  cam(t: number) { return shotCam(t, this.shots()); }
  override sky() { return { sky: 0, bg: LIN.ink }; }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, { renderer } = this.ctx, L9 = this.L9(), tF = this.tFall(), e = this.ctx.end;
    const u = this.pass.u;
    v.uniforms(u);
    const fall = prog(t, tF - 0.05, tF + 1.0, ease.inCubic);
    u.uT!.value = t; u.uCol!.value = fall;
    u.uHero!.value = lerp(0.35, 0.85, prog(t, tF + 0.5, tF + 1.2, ease.outCubic));
    u.uDens!.value = 1 - 0.5 * prog(t, L9.start, e);
    const lit = this.sis.filter((s) => t > s.ti);
    u.uNs!.value = Math.min(CLOUD_LIGHTS, lit.length);
    for (let i = 0; i < CLOUD_LIGHTS; i++) {
      const s = lit[i];
      const q = s ? this.pos(s, t) : O;
      (u.uSis!.value as THREE.Vector4[])[i]!.set(q.x, q.y, q.z, s ? (0.2 + 0.8 * Math.min(1, s.m / 8)) * prog(t, s.ti, s.ti + 0.3) : 0);
    }
    this.pass.render(renderer, out);
    // the stars, coloured by mass: > 8 M☉ ice-blue (matching legend), 2–8 pale blue-white, 0.5–2 bone, < 0.5 ember
    const lb = this.lb;
    for (const s of this.sis) {
      if (t < s.ti) continue;
      const k = prog(t, s.ti, s.ti + 0.25, ease.outCubic) * (1 + 0.45 * pulse(t, s.ti, 0.08));
      const col = s.m > 8 ? LIN.ice : s.m > 2 ? [0.78, 0.88, 1.0] as const : s.m > 0.5 ? LIN.bone : LIN.ember;
      // "big and small": the dot grows with mass (~m^0.6), from ~1.3 px red dwarfs to ~11 px blue giants with wide halos
      const I = (0.5 + 1.6 * Math.min(1, Math.log10(1 + s.m * 4))) * k, w = clamp(1.4 * Math.pow(s.m, 0.6), 1.3, 12);
      const q = this.pos(s, t), halo = s.m > 2 ? 4 : 3;
      lb.seg(q.x, q.y, q.z, q.x + 0.001, q.y, q.z, w * halo, col[0] * 0.3 * I, col[1] * 0.3 * I, col[2] * 0.3 * I, 0.5);
      lb.seg(q.x, q.y, q.z, q.x + 0.001, q.y, q.z, w, col[0] * 2 * I, col[1] * 2 * I, col[2] * 2 * I, 1);
    }
  }

  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, L8 = this.L8(), L9 = this.L9(), sh = this.shots(), tF = this.tFall();
    const s1 = splitAfter(L8, ','), c1 = splitAfter(L9, ','), c2 = splitAfter(L9, ',', 1), w8 = L8.words;
    // gravity in, pressure out, round the knot: gravity outgrows pressure on "beats" and pushes it "back"
    const hq = v.proj(O), ka = 1 - prog(t, sh[1]!.at - 0.45, sh[1]!.at - 0.12);
    if (hq && ka > 0) {
      const R = 4.5 * hq.s, kg = prog(t, w8[1]!.start, w8[1]!.end, ease.outCubic), kp = prog(t, w8[3]!.start, w8[3]!.end, ease.outCubic);
      const win = prog(t, w8[2]!.start, w8[4]!.end, ease.inOutCubic);
      const arrow = (x0: number, y0: number, x1: number, y1: number, col: string, a: number) => {
        if (a <= 0 || Math.hypot(x1 - x0, y1 - y0) < 4) return;
        const an = Math.atan2(y1 - y0, x1 - x0), hl = 16;
        c.save(); c.globalAlpha = a; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - hl * Math.cos(an - 0.45), y1 - hl * Math.sin(an - 0.45)); c.lineTo(x1 - hl * Math.cos(an + 0.45), y1 - hl * Math.sin(an + 0.45)); c.closePath(); c.fill();
        c.restore();
      };
      for (let i = 0; i < 8; i++) {
        const an = (i / 8) * TAU + 0.2, cx = Math.cos(an), cy = Math.sin(an);
        if (i % 2 === 0) {   // gravity: from outside toward the knot
          const L = R * (0.55 + 0.45 * win) * kg;
          arrow(hq.x + cx * (R * 1.15 + L), hq.y + cy * (R * 1.15 + L), hq.x + cx * R * 1.15, hq.y + cy * R * 1.15, rgba('signal'), ka * kg);
        } else {             // pressure: from the knot outward, pushed back
          const L = R * 0.8 * kp * (1 - 0.65 * win);
          arrow(hq.x + cx * R * 0.5, hq.y + cy * R * 0.5, hq.x + cx * (R * 0.5 + L), hq.y + cy * (R * 0.5 + L), rgba('ice'), ka * kp);
        }
      }
      c.save(); c.globalAlpha = ka; c.font = font(F.archivo(87.5, 800), 26);
      c.fillStyle = rgba('signal', kg); c.fillText('GRAVITY', hq.x + Math.cos(0.2) * R * 2.2 + 10, hq.y + Math.sin(0.2) * R * 2.2 + 10);
      c.fillStyle = rgba('ice', kp); c.textAlign = 'right'; c.fillText('PRESSURE', hq.x - R * 1.0, hq.y + R * 1.25);
      c.restore();
      const kj = prog(t, w8[2]!.start - 0.1, w8[2]!.start + 0.4, ease.outCubic) * ka;
      if (kj > 0) {
        c.save(); c.globalAlpha = kj; c.fillStyle = rgba('bone');
        c.font = font(F.serif(600, true), 84); c.fillText('M > Mⱼ', 140, 250);
        c.font = font(F.archivo(87.5, 700), 30); c.fillStyle = rgba('bone', 0.92); c.fillText('THE CLUMP IS HEAVIER THAN THE JEANS MASS', 144, 305);
        c.restore();
        mono(c, 'Mⱼ ∝ T^3/2 ρ^−1/2 · COLD AND DENSE → SMALL Mⱼ', 146, 340, { col: rgba('bone', 0.6), size: 15, keep: true });
      }
    }
    // cold, and the fall
    const kb = prog(t, sh[1]!.at - 0.05, sh[1]!.at + 0.32) * (1 - prog(t, sh[2]!.at - 0.25, sh[2]!.at + 0.05));
    if (kb > 0) {
      const [wc] = [w8[s1 + 1]!.start], kc = prog(t, wc, wc + 0.4, ease.outCubic) * kb;
      c.save(); c.globalAlpha = kc; c.fillStyle = rgba('ice');
      c.font = font(F.archivo(100, 900), 72); c.fillText('T ≈ 10 K', 140, 250);
      c.font = font(F.archivo(87.5, 700), 30); c.fillStyle = rgba('bone', 0.92); c.fillText('COLD MOLECULAR HYDROGEN', 144, 300);
      c.restore();
      const kf = prog(t, tF, tF + 0.4, ease.outCubic) * kb;
      if (kf > 0) {
        c.save(); c.globalAlpha = kf; c.font = font(F.archivo(87.5, 800), 34); c.fillStyle = rgba('signal'); c.fillText('FREE FALL ≈ 300,000 YEARS', 144, 360); c.restore();
        mono(c, 't_ff = √(3π / 32Gρ) · DENSE CORE, n(H₂) ≈ 10⁴ cm⁻³', 146, 392, { col: rgba('bone', 0.6), size: 15, keep: true });
      }
    }
    // the cluster: how many have lit, and the mass spread
    const lit = this.sis.filter((s) => t > s.ti).length, kd = prog(t, sh[3]!.at - 0.1, sh[3]!.at + 0.4, ease.outCubic);
    if (kd > 0) {
      c.save(); c.globalAlpha = kd; c.fillStyle = rgba('bone');
      c.font = font(F.archivo(100, 900), 84); c.fillText(`${lit}`, 140, 250);
      c.font = font(F.archivo(87.5, 700), 30); c.fillStyle = rgba('bone', 0.92); c.fillText('STARS FROM ONE CLOUD', 144, 300);
      c.restore();
      mono(c, 'MOST STARS FORM IN CLUSTERS · LADA & LADA 2003', 146, 334, { col: rgba('bone', 0.6), size: 15, keep: true });
    }
    const ke = prog(t, sh[4]!.at - 0.1, sh[4]!.at + 0.4, ease.outCubic);
    if (ke > 0) {
      c.save(); c.globalAlpha = ke; c.font = font(F.archivo(87.5, 800), 40); c.textAlign = 'right';
      c.fillStyle = rgba('ice'); c.fillText(`${this.nBig} BIGGER THAN 8 SUNS`, 1780, 250);
      c.fillStyle = rgba('ember'); c.fillText(`${this.nSmall} SMALLER THAN HALF A SUN`, 1780, 302);
      c.restore();
      mono(c, 'MODEL · 1,000 MASSES FROM THE KROUPA (2001) IMF · MOTIONS SPED UP', 1778, 336, { col: rgba('bone', 0.6), size: 15, keep: true, align: 'right' });
    }
    // the lines in the picture
    const fx = this.fx;
    // Keep the outgoing phrase in frame as we push into the knot.
    const push = prog(t,sh[1]!.at-0.1,sh[1]!.at+0.45,ease.inOutSine);
    const p1 = sungWorld(c, L8, t, v, faceLine(sh[0]!.a, 0, lerp(-10.5,-1.5,push), 38), { to: s1, size: lerp(2.4,0.82,push), big: ['gravity', 'pressure'], bigScale: 1.6, align: 'center', fx, enter: { x: 960, y: 200 } });
    const p2 = sungWorld(c, L8, t, v, faceLine(sh[1]!.a, 0, -3.0, 9.5), { from: s1, size: 0.8, big: ['cold', 'fall'], align: 'center', fx, enter: p1.end, leave: L9.words[0]!.start - 0.35 });
    const p3_ = sungWorld(c, L9, t, v, faceLine(sh[2]!.a, 0, -4.0, 16), { to: c1, size: 0.95, big: ['clumps'], align: 'center', fx, enter: p2.end, leave: L9.words[c1]!.start - 0.25 });
    const p4 = sungWorld(c, L9, t, v, faceLine(sh[3]!.a, 0, -7.8, 32), { from: c1, to: c2, size: 1.9, big: ['siblings'], align: 'center', fx, enter: p3_.end, leave: L9.words[c2]!.start - 0.25 });
    sungWorld(c, L9, t, v, faceLine(sh[4]!.a, 0, 1.8, 30), { from: c2, size: 2.4, big: ['big'], bigScale: 2.3, align: 'center', fx, enter: p4.end });
  }

  override post(): PostOverrides { return { bloom: 0.6, grain: 0.05, vignette: 0.5 }; }
}
