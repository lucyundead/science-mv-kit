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
import { LyricScene } from './_lyric';
import { packet } from './_photon';
import { orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const BH = p3(), RB = 0.3, SEP = 14, GW = p3(500, 0, 0);
// the traced hole laid over the frame, except where the companion is in front of it (the tracer cannot know that)
const MIX = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uCC; uniform float uCR, uFront;
void main() {
  float a = 1.0 - uFront * (1.0 - smoothstep(uCR * 0.95, uCR * 1.2, length(FRAG_PX - uCC)));
  fragColor = vec4(texture(uTex, gl_FragCoord.xy / vec2(textureSize(uTex, 0))).rgb, a);
}`;

export default class Hook2 extends LyricScene {
  bh = blackHolePass();
  bg = makeRT(); bhRT = makeRT();
  mix = new FSPass(MIX, { uTex: { value: null }, uCC: { value: new THREE.Vector2() }, uCR: { value: 0 }, uFront: { value: 0 } }, { blending: THREE.NormalBlending, transparent: true });
  gw: { obs: number[][]; model: number[][] } | null = null;
  override async setup() { this.gw = await (await fetch('/assets/sim/gw150914.json')).json(); }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('How do you know', 1), ly.get('each colour, line and shift', 1), ly.get('Where I can'), ly.get('and hear the ripples')]; }
  override breaks() { return { 'each colour, line': ['I'] }; }
  override big() { return ['know', 'light', 'colour', 'shift', 'night', 'leave', 'weigh', 'swings', 'ripples', 'collide'] ; }
  /** The companion's place on its (sped-up) orbit. In the close shots (phrases 0–4, camera yaw 0.2–1.45) it holds on
   *  the far side of the hole (horizontal angle ~4.0 rad, 144–215° from every camera there), so the hole and its disc
   *  stand in front of it and it never passes the camera; on "you weigh what swings outside" (phrase 5, the top view)
   *  it starts round its orbit. Keying it to the song's clock swung it past the camera on the Suno take. */
  private comp(t: number): P3 { const a = -2.39 + 0.9 * Math.max(0, t - (this.phrases()[5]!.at - 0.5)); return p3(SEP * Math.cos(a), 0, SEP * Math.sin(a) * 0.9); }
  shot(i: number) {
    return [
      { a: orbCam(BH, 0.2, 0.25, 34, 40), b: orbCam(BH, 0.3, 0.22, 30, 40) },
      { a: orbCam(BH, 0.5, 0.2, 14, 40), b: orbCam(BH, 0.6, 0.2, 12, 40) },
      { a: orbCam(BH, 0.8, 0.12, 7, 40), b: orbCam(BH, 0.9, 0.12, 6, 40) },
      { a: orbCam(BH, 1.1, 0.35, 42, 40), b: orbCam(BH, 1.2, 0.38, 46, 40) },
      { a: orbCam(BH, 1.4, 0.18, 4.2, 40), b: orbCam(BH, 1.45, 0.18, 3.4, 40) },
      { a: orbCam(BH, 1.6, 0.9, 40, 40), b: orbCam(BH, 1.65, 0.95, 38, 40) },
      { a: orbCam(GW, 0.5, 0.55, 26, 40), b: orbCam(GW, 0.7, 0.5, 22, 40), cut: true },
    ][Math.min(i, 6)]!;
  }
  override sky(t: number) {
    if (t >= this.phrases()[6]!.at) return { sky: 0.25, bg: C('ink') };
    return { sky: 0.3, bg: C('ink'), stars: [{ c: this.comp(t), R: 3.2, temp: 0.95, act: 0.8, seed: 6, glow: 0.9 }] };
  }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), lb = this.lb;
    if (t < ph[6]!.at) {
      // the hole and its disc (rₛ = RB), traced off screen. It bends the frame drawn so far (sky and companion) at 15 %
      // of the traced angle: the companion is not to scale, and fully bent it became a giant ring. Then it is laid
      // over the frame, except where the companion is in front of the hole.
      const r = this.ctx.renderer, u = this.bh.u, q = v.proj(BH);
      clearRT(r, this.bg, [0, 0, 0]); this.ctx.comp.draw(r, out.texture, this.bg);
      rayCam(v, u, BH, RB, t * 2); u.uDisk!.value = 1; u.uUseBg!.value = 1; u.uBend!.value = 0.15; u.uBg!.value = this.bg.texture;
      this.bh.render(r, this.bhRT);
      const m = this.mix.u, qc = v.proj(this.comp(t));
      m.uTex!.value = this.bhRT.texture;
      (m.uCC!.value as THREE.Vector2).set(qc ? qc.x : -1e4, qc ? FH - (qc.y + BAND_Y) : -1e4); m.uCR!.value = qc ? 3.2 * qc.s : 0; m.uFront!.value = q && qc && qc.w < q.w ? 1 : 0;
      this.mix.render(r, out);
      // gas pulled off the companion toward the disc
      const cp = this.comp(t), pts: P3[] = [];
      for (let k = 0; k <= 30; k++) { const u = k / 30, sw = Math.sin(u * Math.PI) * 2.2; pts.push(p3(lerp(cp.x * 0.78, 3.8 * Math.cos(Math.atan2(cp.z, cp.x) + 0.6), u) + sw * 0.3, 0, lerp(cp.z * 0.78, 3.8 * Math.sin(Math.atan2(cp.z, cp.x) + 0.6), u) - sw * 0.3)); }
      lb.polyline(pts, 3, [LIN.ice[0] * 0.6, LIN.ice[1] * 0.6, LIN.ice[2] * 0.6], 0.7);
      // the packet: passes the hole (0–3), reddening as it climbs out; then falls in (4)
      const k1 = prog(t, ph[0]!.at, ph[3]!.end, ease.inOutSine);
      if (t < ph[4]!.at) {
        const a = lerp(-2.6, 0.9, k1), r = lerp(3, 1.6, Math.sin(Math.PI * k1)) * (1 + 3 * Math.abs(k1 - 0.5)), head = p3(r * Math.cos(a), 0.6, r * Math.sin(a));
        const nm = lerp(470, 690, prog(t, ph[2]!.at, ph[2]!.end));
        packet(lb, v, head, p3(-Math.sin(a), 0, Math.cos(a)), { len: 1.6, lam: 0.2, nm, I: 1.3, t, width: 2.4 });
      } else if (t < ph[5]!.at) {
        const k = prog(t, ph[4]!.at, ph[4]!.end + 0.2, ease.inCubic), a = 2 + 6 * k, r = lerp(2.4, 0.05, k);
        const head = p3(r * Math.cos(a), 0.15 * (1 - k), r * Math.sin(a));
        packet(lb, v, head, p3(-Math.sin(a), 0, Math.cos(a)), { len: lerp(1, 0.2, k), lam: lerp(0.18, 0.4, k), nm: lerp(640, 760, k), I: 1.3 * (1 - k), t, width: 2.2 });
      }
      // the companion's orbit (5)
      const ko = prog(t, ph[5]!.at - 0.2, ph[5]!.at + 0.5);
      if (ko > 0) { const o: P3[] = []; for (let k = 0; k <= 96; k++) { const a = (k / 96) * TAU; o.push(p3(SEP * Math.cos(a), 0, SEP * Math.sin(a) * 0.9)); } lb.polyline(o, 2, [LIN.bone[0] * 0.8, LIN.bone[1] * 0.8, LIN.bone[2] * 0.8], ko); }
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
      const ka = Math.max(0.15, 3 * (1 - prog(t, ph[6]!.at, tm + 0.1, ease.inCubic))), ang = 9 * Math.pow(prog(t, ph[6]!.at, tm + 0.1), 3) * TAU;
      if (t < tm + 0.15) for (const s of [1, -1]) { const p = p3(GW.x + s * ka * Math.cos(ang), 0.6, GW.z + s * ka * Math.sin(ang)); lb.seg(p.x, p.y, p.z, p.x + 0.01, p.y, p.z, 26, 0.05, 0.05, 0.06, 1); lb.seg(p.x, p.y, p.z, p.x + 0.01, p.y, p.z, 34, 1.6, 1.0, 0.5, 0.35); }
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => capTitle(c, big, small, k, col as PaletteKey, y, 56);
    if (t < ph[6]!.at) {
      const q = v.proj(BH);
      if (q) { const rr = Math.max(4, 2.6 * RB * q.s); c.save(); c.fillStyle = 'rgb(0,0,0)'; c.beginPath(); c.arc(q.x, q.y, rr, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,205,150,0.8)'; c.lineWidth = Math.max(1.5, rr * 0.05); c.beginPath(); c.arc(q.x, q.y, rr * 1.04, 0, TAU); c.stroke(); c.restore(); }
      cap('GRAVITY SHIFTS LIGHT TO THE RED', 'LIGHT CLIMBING OUT OF A DEEP WELL LOSES ENERGY', prog(t, ph[2]!.at + 0.2, ph[2]!.at + 0.6) * (1 - prog(t, ph[3]!.at, ph[3]!.at + 0.3)), 'signal');
      cap('NO WAY OUT', 'INSIDE THE EVENT HORIZON, EVEN LIGHT IS CAUGHT', prog(t, ph[4]!.at + 0.2, ph[4]!.at + 0.6) * (1 - prog(t, ph[5]!.at - 0.1, ph[5]!.at + 0.2)));
      cap('21 SUNS, UNSEEN', 'CYGNUS X-1 · THE COMPANION\'S 5.6-DAY ORBIT WEIGHS IT · MILLER-JONES ET AL. 2021', prog(t, ph[5]!.at + 0.2, ph[5]!.at + 0.6), 'ice');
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
