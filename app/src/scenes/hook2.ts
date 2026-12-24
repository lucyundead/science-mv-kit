// hook2 — chorus 2, lines 38–41 (Week 7). A black hole with a companion (after Cygnus X-1; not to scale).
//   "How do you know? You read my light: each colour, line and shift I carry through the night.": the packet passes
//          the hole; light climbing out of its gravity is shifted to the red (gravitational redshift). The hole and
//          its disc (3–13 rₛ) are ray-traced along bent light paths (Hold the Line's tracer, _compact.ts): the disc's
//          far side bent over the top, the near side Doppler-brightened; the companion is bent too when behind it.
//   "Where I can't leave,": the packet falls through the horizon and is gone.
//   "you weigh what swings outside,": the companion's 5.6-day orbit weighs the unseen partner: Cygnus X-1's black hole
//          is 21.2 ± 2.2 M☉ (Miller-Jones et al. 2021, Science 371, 1046).
//   "and hear the ripples when black holes collide.": LIGO's GW150914 (Abbott et al. 2016, PRL 116, 061102, Fig. 1:
//          Hanford strain, whitened) drawn as it was measured; behind it a sheet of space ripples out from two
//          merging holes (illustration).
import * as THREE from 'three';
import { BAND_Y, clearRT, FH, FSPass, makeRT } from '../engine/gl';
import type { Frame, PostOverrides } from '../engine/scene';
import { LIN, rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog, TAU } from '../engine/util';
import { C, capTitle } from './_gd';
import { blackHolePass, rayCam } from './_compact';
import { CygnusX1FX } from './_cygnus';
import { LyricScene } from './_lyric';
import { packet } from './_photon';
import { orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

// Cygnus X-1 measured masses (Miller-Jones et al. 2021, Science 371, 1046):
//   HDE 226868 (O9.7Iab blue supergiant) M_* = 40.6 M_sun, Cygnus X-1 BH M_BH = 21.2 M_sun (P = 5.6 d, e = 0.018).
// Both bodies orbit their shared center of mass O = (0,0,0) with exact mass-ratio radii:
//   r_BH = SEP * (40.6 / 61.8) = 0.6570 * SEP (wider outer orbit), r_star = SEP * (21.2 / 61.8) = 0.3430 * SEP (tighter inner orbit).
const O = p3(), M_STAR = 40.6, M_BH = 21.2, M_TOT = M_STAR + M_BH;
const RB = 0.42, RSTAR = 3.2, SEP = 15.0, R_BH = SEP * (M_STAR / M_TOT), R_STAR = SEP * (M_BH / M_TOT), GW = p3(500, 0, 0);
// the traced hole laid over the frame, except where the companion is in front of it (the tracer cannot know that)
const MIX = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uCC; uniform float uCR, uFront;
void main() {
  float a = 1.0 - uFront * (1.0 - smoothstep(uCR * 0.95, uCR * 1.2, length(FRAG_PX - uCC)));
  fragColor = vec4(texture(uTex, gl_FragCoord.xy / vec2(textureSize(uTex, 0))).rgb, a);
}`;

export default class Hook2 extends LyricScene {
  bh = blackHolePass();
  cyg = new CygnusX1FX();
  bg = makeRT(); bhRT = makeRT();
  mix = new FSPass(MIX, { uTex: { value: null }, uCC: { value: new THREE.Vector2() }, uCR: { value: 0 }, uFront: { value: 0 } }, { blending: THREE.NormalBlending, transparent: true });
  gw: { obs: number[][]; model: number[][] } | null = null;
  override async setup() { this.gw = await (await fetch('/assets/sim/gw150914.json')).json(); }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('How do you know', 1), ly.get('each colour, line and shift', 1), ly.get('Where I can'), ly.get('and hear the ripples')]; }
  override breaks() { return { 'each colour, line': ['I'] }; }
  override big() { return ['know', 'light', 'colour', 'shift', 'night', 'leave', 'weigh', 'swings', 'ripples', 'collide'] ; }
  override band(i: number): [number, number, number] {
    if (i === 2) return [0, -0.46, 2.45];   // keep "each COLOUR, line and SHIFT" well inside frame during BH zoom-in
    return super.band(i);
  }
  /** Smooth C¹ prograde orbital phase φ(t) about the shared barycenter O (increasing atan2(z,x), co-rotating with the disc). */
  private orbAngle(t: number): number {
    const ph = this.phrases(), t0 = ph[1]!.at, t5 = ph[5]!.at - 0.35, wr = 0.65, w1 = 0.34, w2 = 1.48;
    let a = -0.35 + w1 * (t - t0);
    if (t > t5) {
      const u = t - t5;
      a += u < wr ? ((w2 - w1) * u * u) / (2 * wr) : (w2 - w1) * (u - wr * 0.5);
    }
    return a;
  }
  /** Companion HDE 226868 (40.6 M☉) on its tighter inner barycentric orbit (r_★ = 0.343 a). */
  private comp(t: number): P3 { const a = this.orbAngle(t); return p3(R_STAR * Math.cos(a), 0, R_STAR * Math.sin(a)); }
  /** Cygnus X-1 black hole (21.2 M☉) on its wider outer barycentric orbit (r_BH = 0.657 a, opposite phase π). */
  private bhPos(t: number): P3 { const a = this.orbAngle(t) + Math.PI; return p3(R_BH * Math.cos(a), 0, R_BH * Math.sin(a)); }
  private mid(t: number): P3 { const b = this.bhPos(t), c = this.comp(t); return p3((b.x + c.x) * 0.5, 0, (b.z + c.z) * 0.5); }
  shot(i: number, p: { at: number; end: number }) {
    // Fixed inertial camera yaw per short shot (aligned near -φ(t_mid)) so both bodies visibly orbit in 3D while staying heroically framed (BH left, stream center, blue supergiant right)
    const tm = (p.at + p.end) * 0.5, yw = -this.orbAngle(tm);
    const mA = this.mid(p.at), mB = this.mid(p.end), bA = this.bhPos(p.at), bB = this.bhPos(p.end);
    return [
      { a: orbCam(mA, yw + 0.14, 0.24, 34, 40), b: orbCam(mB, yw + 0.18, 0.22, 31, 40) },
      { a: orbCam(mA, yw + 0.16, 0.22, 29, 40), b: orbCam(mB, yw + 0.22, 0.20, 26, 40) },
      { a: orbCam(bA, yw + 0.24, 0.17, 15.5, 40), b: orbCam(bB, yw + 0.30, 0.16, 13.5, 40) },
      // Iconic Wikipedia-style Cygnus X-1 hero wide shot: BH + disc + jets on left, silky curved stream in center, 40.6 M☉ supergiant on right, visibly orbiting!
      { a: orbCam(mA, yw + 0.12, 0.24, 34, 40), b: orbCam(mB, yw + 0.18, 0.28, 35, 40) },
      { a: orbCam(bA, yw + 0.40, 0.18, 6.2, 40), b: orbCam(bB, yw + 0.48, 0.18, 5.1, 40) },
      // Top-down inertial barycentric view: BOTH HDE 226868 (inner circle) and Cygnus X-1 BH (wider outer circle) revolve around their shared center of mass O!
      { a: orbCam(O, yw + 0.35, 0.94, 44, 40), b: orbCam(O, yw + 0.45, 0.98, 42, 40) },
      { a: orbCam(GW, 0.5, 0.55, 26, 40), b: orbCam(GW, 0.7, 0.5, 22, 40), cut: true },
    ][Math.min(i, 6)]!;
  }
  override sky(t: number) {
    if (t >= this.phrases()[6]!.at) return { sky: 0.25, bg: C('ink') };
    return { sky: 0.3, bg: C('ink'), stars: [{ c: this.comp(t), R: RSTAR, temp: 0.96, act: 0.85, seed: 6, glow: 1.05 }] };
  }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), lb = this.lb;
    if (t < ph[6]!.at) {
      // Ray-traced Cygnus X-1 black hole (moving on its 0.657 a barycentric orbit) + relativistic accretion disc (2.8-15 r_s)
      const r = this.ctx.renderer, u = this.bh.u, bh = this.bhPos(t), q = v.proj(bh), cp = this.comp(t);
      clearRT(r, this.bg, [0, 0, 0]); this.ctx.comp.draw(r, out.texture, this.bg);
      rayCam(v, u, bh, RB, t * 2); u.uDisk!.value = 1; u.uUseBg!.value = 1; u.uBend!.value = 0.15; u.uBg!.value = this.bg.texture;
      this.bh.render(r, this.bhRT);
      const m = this.mix.u, qc = v.proj(cp);
      m.uTex!.value = this.bhRT.texture;
      (m.uCC!.value as THREE.Vector2).set(qc ? qc.x : -1e4, qc ? FH - (qc.y + BAND_Y) : -1e4); m.uCR!.value = qc ? RSTAR * qc.s : 0; m.uFront!.value = q && qc && qc.w < q.w ? 1 : 0;
      this.mix.render(r, out);
      // Silky 3D dual-shell volumetric Coriolis accretion stream + bipolar relativistic jets anchored to moving BH & HDE 226868
      this.cyg.draw(r, out, v, t, bh, RB, cp, RSTAR, 7.6 * RB);
      // the packet (anchored in the BH's local frame): approaches the disc (0–1), climbs out reddening (2–3), falls in (4)
      if (t < ph[2]!.at) {
        const k0 = prog(t, ph[0]!.at, ph[2]!.at, ease.inOutSine), a = lerp(-2.4, -0.7, k0), rr = lerp(11.5, 2.2, k0);
        const head = p3(bh.x + rr * Math.cos(a), bh.y + lerp(1.0, 0.35, k0), bh.z + rr * Math.sin(a));
        packet(lb, v, head, p3(-Math.cos(a) * 0.7 - Math.sin(a) * 0.7, -0.1, -Math.sin(a) * 0.7 + Math.cos(a) * 0.7), { len: 1.6, lam: 0.18, nm: 470, I: 1.35, t, width: 2.5 });
      } else if (t < ph[4]!.at) {
        const kOut = prog(t, ph[2]!.at, ph[3]!.end, ease.outCubic), a = lerp(-0.5, 1.35, kOut), rr = lerp(2.1, 7.8, kOut);
        const head = p3(bh.x + rr * Math.cos(a), bh.y + lerp(0.35, 1.6, kOut), bh.z + rr * Math.sin(a));
        const nm = lerp(460, 690, kOut);
        packet(lb, v, head, p3(Math.cos(a) * 0.75 - Math.sin(a) * 0.5, 0.18, Math.sin(a) * 0.75 + Math.cos(a) * 0.5), { len: lerp(1.3, 2.2, kOut), lam: lerp(0.16, 0.30, kOut), nm, I: 1.4 * (1 - prog(t, ph[3]!.end - 0.35, ph[3]!.end)), t, width: 2.6 });
      } else if (t < ph[5]!.at) {
        const k = prog(t, ph[4]!.at, ph[4]!.end + 0.2, ease.inCubic), a = 1.6 + 5.5 * k, rr = lerp(3.4, 0.40, k);
        const head = p3(bh.x + rr * Math.cos(a), bh.y + 0.22 * (1 - k), bh.z + rr * Math.sin(a));
        packet(lb, v, head, p3(-Math.sin(a) - 0.35 * Math.cos(a), -0.05, Math.cos(a) - 0.35 * Math.sin(a)), { len: lerp(1.2, 0.3, k), lam: lerp(0.18, 0.42, k), nm: lerp(620, 760, k), I: 1.35 * (1 - k), t, width: 2.4 });
      }
      // Dual barycentric circular orbits + barycenter crosshair + instantaneous lever line (ph[5]: "you weigh what swings outside")
      const ko = prog(t, ph[5]!.at - 0.25, ph[5]!.at + 0.45);
      if (ko > 0) {
        const oStar: P3[] = [], oBh: P3[] = [];
        for (let k = 0; k <= 96; k++) {
          const a = (k / 96) * TAU;
          oStar.push(p3(R_STAR * Math.cos(a), 0, R_STAR * Math.sin(a)));
          oBh.push(p3(R_BH * Math.cos(a), 0, R_BH * Math.sin(a)));
        }
        lb.polyline(oStar, 2.2, [LIN.ice[0] * 0.85, LIN.ice[1] * 0.85, LIN.ice[2] * 0.95], ko * 0.88);
        lb.polyline(oBh, 2.0, [LIN.ember[0] * 0.85, LIN.ember[1] * 0.85, LIN.ember[2] * 0.85], ko * 0.82);
        // Lever line connecting both bodies straight through the shared center of mass O
        lb.seg(bh.x, 0, bh.z, cp.x, 0, cp.z, 1.3, LIN.bone[0] * 0.45, LIN.bone[1] * 0.45, LIN.bone[2] * 0.45, ko * 0.65);
        // Center-of-mass '+' crosshair at O = (0,0,0)
        const ch = 0.75;
        lb.seg(-ch, 0.05, 0, ch, 0.05, 0, 2.4, LIN.bone[0], LIN.bone[1], LIN.bone[2], ko * 0.95);
        lb.seg(0, 0.05, -ch, 0, 0.05, ch, 2.4, LIN.bone[0], LIN.bone[1], LIN.bone[2], ko * 0.95);
      }
    } else {
      // the sheet of space, rippling out from two merging holes (illustration)
      const tm = ph[6]!.line.words.at(-1)!.start, dt = t - tm, N = 46, S = 1.1;
      for (let j = 0; j <= N; j++) for (const dir of [0, 1]) {
        const pts: P3[] = [];
        for (let i = 0; i <= N; i++) {
          const x = (i - N / 2) * S, z = (j - N / 2) * S, X = dir ? z : x, Z = dir ? x : z, r = Math.hypot(X, Z);
          const w = Math.min(14, 2 + 6 * Math.max(0, 1 + dt * 0.8)), amp = 1.4 * Math.exp(-r / 16) * Math.sin(r * 0.55 - w * (t - tm + 3)) * prog(t, ph[6]!.at, ph[6]!.at + 0.8);
          pts.push(p3(GW.x + X, GW.y - 0.8 / (1 + r * 0.25) + amp, GW.z + Z));
        }
        lb.polyline(pts, 1.1, [LIN.ice[0] * 0.5, LIN.ice[1] * 0.5, LIN.ice[2] * 0.6], 0.55);
      }
      const ka = Math.max(0.05, 3 * (1 - prog(t, ph[6]!.at, tm + 0.1, ease.inCubic))), ang = 9 * Math.pow(prog(t, ph[6]!.at, tm + 0.1), 3) * TAU;
      if (t < tm + 0.1) {
        for (const s of [1, -1]) { const p = p3(GW.x + s * ka * Math.cos(ang), 0.6, GW.z + s * ka * Math.sin(ang)); lb.seg(p.x, p.y, p.z, p.x + 0.01, p.y, p.z, 26, 0.05, 0.05, 0.06, 1); lb.seg(p.x, p.y, p.z, p.x + 0.01, p.y, p.z, 34, 1.6, 1.0, 0.5, 0.35); }
      } else {
        // merged remnant black hole with damped ringdown oscillation
        const ring = 1 + 0.16 * Math.exp(-(t - tm - 0.1) * 5) * Math.cos((t - tm - 0.1) * 32);
        lb.seg(GW.x, 0.6, GW.z, GW.x + 0.01, 0.6, GW.z, 38 * ring, 0.04, 0.04, 0.05, 1);
        lb.seg(GW.x, 0.6, GW.z, GW.x + 0.01, 0.6, GW.z, 48 * ring, 1.5, 0.95, 0.5, 0.4);
      }
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => capTitle(c, big, small, k, col as PaletteKey, y, 56);
    if (t < ph[6]!.at) {
      // shadow and foreground accretion disc are fully ray-traced in world(); no 2D disc cover here
      cap('GRAVITY SHIFTS LIGHT TO THE RED', 'LIGHT CLIMBING OUT OF A DEEP WELL LOSES ENERGY', prog(t, ph[2]!.at + 0.2, ph[2]!.at + 0.6) * (1 - prog(t, ph[3]!.at, ph[3]!.at + 0.3)), 'signal');
      cap('NO WAY OUT', 'INSIDE THE EVENT HORIZON, EVEN LIGHT IS CAUGHT', prog(t, ph[4]!.at + 0.2, ph[4]!.at + 0.6) * (1 - prog(t, ph[5]!.at - 0.1, ph[5]!.at + 0.2)));
      const k5 = prog(t, ph[5]!.at + 0.2, ph[5]!.at + 0.6);
      capTitle(c, 'CYGNUS X-1 · BINARY ORBIT', '5.6-DAY MUTUAL ORBIT AROUND CENTER OF MASS · MILLER-JONES ET AL. 2021', k5, 'ice', 250, 48);
      if (k5 > 0.05) {
        c.save(); c.globalAlpha = k5;
        // Clean stationary orbital legend in left margin (zero collision with revolving bodies or jets)
        c.fillStyle = rgba('ice'); c.beginPath(); c.arc(152, 332, 5.5, 0, TAU); c.fill();
        mono(c, 'HDE 226868 SUPERGIANT · 40.6 M☉  (INNER ORBIT · 34% a)', 168, 337, { col: rgba('ice', 0.94), size: 15, keep: true });
        c.fillStyle = rgba('ember'); c.beginPath(); c.arc(152, 362, 5.5, 0, TAU); c.fill();
        mono(c, 'CYGNUS X-1 BLACK HOLE · 21.2 M☉  (OUTER ORBIT · 66% a)', 168, 367, { col: rgba('ember', 0.94), size: 15, keep: true });
        mono(c, '+  SHARED CENTER OF MASS (BARYCENTER)', 147, 396, { col: rgba('bone', 0.78), size: 14, keep: true });
        c.restore();
      }
      if (t < ph[4]!.at) mono(c, 'ILLUSTRATION · NOT TO SCALE', 1778, 1040, { col: rgba('bone', 0.6), size: 13, keep: true, align: 'right' });
    } else if (this.gw) {
      // the chirp, as LIGO Hanford recorded it
      const tm = ph[6]!.line.words.at(-1)!.start, kd = prog(t, ph[6]!.at, tm + 0.3);
      const obs = this.gw.obs, t0 = obs[0]![0]!, t1 = obs.at(-1)![0]!, X0 = 140, X1 = 1000, Yc = 450, Hh = 90;
      c.save(); c.strokeStyle = rgba('ice'); c.lineWidth = 2.5; c.beginPath();
      let first = true;
      for (const [tt, h] of obs) { const u = (tt! - t0) / (t1 - t0); if (u > kd) break; const x = lerp(X0, X1, u), y = Yc - (h! / 1.2) * Hh; first ? c.moveTo(x, y) : c.lineTo(x, y); first = false; }
      c.stroke(); c.restore();
      cap('GW150914', 'LIGO HANFORD · 14 SEPTEMBER 2015 · TWO BLACK HOLES (36 + 29 SUNS) MERGE', prog(t, ph[6]!.at, ph[6]!.at + 0.4), 'ice');
      mono(c, 'STRAIN (WHITENED) · 0.2 s · ABBOTT ET AL. 2016 · THE SHEET IS AN ILLUSTRATION', X0, Yc + 130, { col: rgba('bone', 0.6), size: 14, keep: true });
    }
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.62, grain: 0.03, vignette: 0.42 }; }
}
