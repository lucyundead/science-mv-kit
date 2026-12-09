// parallax — lines 6–7 (Week 1: telescopes; magnitudes and distances).
// Line 6: an 8.2 m mirror (the size of a VLT unit telescope's or Subaru's) catches a rain of packets and brings them to
// a focus; a dark-adapted pupil is ~7 mm across. Light gathered goes as the area, D²: (8.2 m / 7 mm)² = 1.37 million.
// The mirror is a reflecting paraboloid (aluminium: it shows the Milky Way above it, from the same ESO panorama), with
// a central hole; around it the telescope, a solid model built in Blender (tools/blender/make_models.py →
// assets/model/telescope8m.glb): mirror cell, centre frame, fork and bearings, truss, top ring, spider and the
// prime-focus camera where the light meets (Subaru-like; the shape is drawn to these proportions, the 8.2 m is real).
// Line 7 (after Hold the Line's `observe`): Earth runs half an orbit; the two sight lines to a near star, six months
// apart, meet at the angle 2p; the inset shows the star sliding against the far stars. d = 1 / p. The star is
// 61 Cygni, the first parallax (Bessel 1838): Gaia DR3 p = 0.286″ → 3.50 pc = 11.4 light-years. Not to scale.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { Frame, PostOverrides } from '../engine/scene';
import { LIN, rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, mulberry32, prog, TAU } from '../engine/util';
import { C, GdScene } from './_gd';
import { Earth } from './_earth';
import { MilkyWay } from './_milkyway';
import { Model } from './_model';
import { packet } from './_photon';
import { when } from './_words';
import { nextIn, splitAfter, wordIndex } from './_sung';
import { line3, shotCam, sungWorld } from './_stage';
import { p3, type Cam, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const STAR = p3(0, 0, -28), AU = 3.5;
const MR = 4.1, MIRROR = p3(0, -60, 0), FOCUS = p3(0, -60 + 6.5, 0);   // the mirror lives in its own corner of space
const K = 26;   // the paraboloid y = r² / K (focal length K / 4 = 6.5)

const MIR_V = /* glsl */ `precision highp float;
in vec3 position; in vec3 normal; uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vW; out vec3 vN; out float vR;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vR = length(position.xz); gl_Position = projectionMatrix * viewMatrix * w; }`;
const MIR_F = /* glsl */ `precision highp float;
out vec4 fragColor;
${GLSL_COMMON}
in vec3 vW; in vec3 vN; in float vR;
uniform sampler2D uTex; uniform vec3 uGx, uGy, uGz, cameraPosition; uniform float uI, uMR;
vec3 skyAt(vec3 d) {
  vec3 g = vec3(dot(d, uGx), dot(d, uGy), dot(d, uGz));
  float l = atan(g.y, g.x), b = asin(clamp(g.z, -1.0, 1.0));
  return toLinear(textureLod(uTex, vec2(fract(0.5 - l / 6.2831853), 0.5 + b / 3.1415927), 1.0).rgb);
}
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW), r = reflect(-v, n);
  float fres = 0.88 + 0.12 * pow(1.0 - abs(dot(n, v)), 5.0);              // aluminium: ~88 % at normal incidence
  vec3 col = skyAt(r) * fres * uI + vec3(0.03, 0.035, 0.045);               // the sky reflected, a faint coating sheen
  col = mix(col, vec3(0.015), 0.75 * smoothstep(uMR - 0.14, uMR, vR));      // the bevelled edge
  fragColor = vec4(col, 1.0);
}`;

/** The mirror's surface: rings from the central hole (r 0.55) to the rim, y = r² / K, normals from the slope. */
function mirrorGeo(): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [], NR = 40, NA = 160;
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
    const r = 0.55 + (MR - 0.55) * (i / NR), a = (j / NA) * TAU, x = r * Math.cos(a), z = r * Math.sin(a), d = 2 / K;
    pos.push(x, (r * r) / K, z); const l = Math.hypot(x * d, 1, z * d); nrm.push((-x * d) / l, 1 / l, (-z * d) / l);
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx);
  return g;
}

export default class Parallax extends GdScene {
  globe = new Earth();
  sky3 = new MilkyWay();
  far: { x: number; y: number; m: number }[] = [];
  mirMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: MIR_V, fragmentShader: MIR_F, side: THREE.DoubleSide, depthTest: true, depthWrite: true,
    uniforms: { uTex: { value: null }, uGx: { value: new THREE.Vector3() }, uGy: { value: new THREE.Vector3() }, uGz: { value: new THREE.Vector3() }, uI: { value: 2.2 }, uMR: { value: MR } } });
  mirScene = new THREE.Scene();
  scope = new Model('/assets/model/telescope8m.glb', { edgeDeg: 35 });

  override async setup() {
    const r = mulberry32(5);
    for (let i = 0; i < 50; i++) this.far.push({ x: r(), y: r(), m: r() });
    await Promise.all([this.globe.ready, this.sky3.ready, this.scope.ready]);
    const m = new THREE.Mesh(mirrorGeo(), this.mirMat); m.position.set(MIRROR.x, MIRROR.y, MIRROR.z); m.frustumCulled = false; this.mirScene.add(m);
  }
  private L6() { return this.ctx.lyrics.get('Big mirrors gather'); }
  private L7() { return this.ctx.lyrics.get('as Earth goes round, the parallax'); }
  private earth(t: number): P3 {
    const L7 = this.L7(), a = lerp(0, Math.PI, prog(t, L7.start, L7.end, ease.inOutSine));
    return p3(AU * Math.cos(a), 0, -AU * Math.sin(a));
  }

  /** Five shots, one per phrase: the rim; up into the falling light; Earth's orbit; along the sight line; the star. */
  cam(t: number) {
    const L6 = this.L6(), L7 = this.L7(), half = splitAfter(L7, ','), how = wordIndex(L7, 'how'), MY = MIRROR.y, S = STAR;
    const cm = (pos: P3, tgt: P3, fov = 44, roll = 0): Cam => ({ pos, tgt, roll, fov });
    return shotCam(t, [
      { at: this.ctx.start, a: cm(p3(9.5, MY + 8.0, 14.0), p3(0.3, MY + 0.3, 0.8), 44, 0.03), b: cm(p3(6.5, MY + 7.2, 14.5), p3(0, MY + 0.5, 0.6)) },   // down into the mirror, clear of the frame
      { at: L6.words[6]!.start, a: cm(p3(2.0, MY + 5.0, 12), p3(0, MY + 8.6, 0), 50), b: cm(p3(1.0, MY + 5.5, 12), p3(0, MY + 9.4, 0), 50, -0.02) },
      { at: L7.words[0]!.start, cut: L7.start, a: cm(p3(2.0, 7.5, 13.5), p3(0, 0, 1.4), 48), b: cm(p3(-1.5, 7.0, 13), p3(0, 0, 1.0), 48) },
      { at: L7.words[half]!.start, a: cm(p3(4.5, 2.6, 5.5), p3(0, 2.2, -18), 44, -0.04), b: cm(p3(3.0, 3.0, 2.0), p3(0, 2.4, -22), 44) },
      { at: L7.words[how]!.start, a: cm(p3(4.0, 2.8, S.z + 9.5), p3(S.x + 0.3, 1.3, S.z), 42, 0.03), b: cm(p3(3.0, 2.8, S.z + 8.5), p3(S.x + 0.5, 1.4, S.z), 42) },
    ]);
  }
  override clip(): [number, number] { return [0.05, 3000]; }
  override sky(t: number) {
    if (t < this.L7().start - 0.05) return { sky: 0, bg: C('ink') };
    return { sky: 0, bg: C('ink'), stars: [
      { c: STAR, R: 0.9, temp: 0.3, act: 0.7, seed: 3 },
      { c: p3(), R: 0.45, temp: 0.62, act: 0.5, seed: 8, glow: 0.8 },
    ] };
  }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, { renderer } = this.ctx, L7 = this.L7(), lb = this.lb;
    this.sky3.drawSpace(renderer, out, v, { yaw: 1.2, I: 0.3 });
    if (t < L7.start) {
      // the mirror reflects the same sky the background shows (drawSpace just set the galactic axes)
      const su = this.sky3.pass.u, mu = this.mirMat.uniforms;
      mu.uTex!.value = su.uTex!.value; for (const k of ['uGx', 'uGy', 'uGz']) (mu[k]!.value as THREE.Vector3).copy(su[k]!.value as THREE.Vector3);
      renderer.setRenderTarget(out); renderer.clearDepth(); renderer.render(this.mirScene, v.cam);
      // the telescope round it (same depth buffer, so mirror and steel hide each other right), moonlit from above
      this.scope.draw(renderer, out, v, [{ at: MIRROR }], { col: [0.3, 0.32, 0.37], key: p3(0.45, 0.8, 0.4), rim: [0.2, 0.25, 0.34], amb: 0.08, edge: [0.38, 0.43, 0.53] });
      this.mirror(t, v); return;
    }
    const E = this.earth(t);
    this.globe.draw(renderer, out, v, t, E, 0.12, p3(-E.x, 0.15, -E.z));
    const pk = prog(t, L7.start, L7.start + 0.6), ice = LIN.ice, bone = LIN.bone, sig = LIN.signal;
    const orb: P3[] = [];
    for (let j = 0; j <= 96; j++) { const a = (j / 96) * TAU; orb.push(p3(AU * Math.cos(a), 0, AU * Math.sin(a))); }
    lb.polyline(orb, 1.5, [ice[0] * 0.5, ice[1] * 0.5, ice[2] * 0.5], pk);
    const J = this.earth(L7.start);
    lb.seg(J.x, 0, J.z, STAR.x, STAR.y, STAR.z, 1.5, bone[0] * 0.8, bone[1] * 0.8, bone[2] * 0.8, pk);
    lb.seg(E.x, 0, E.z, STAR.x, STAR.y, STAR.z, 1.5, ...sig, pk);
    lb.seg(J.x, 0, J.z, E.x, 0, E.z, 1, bone[0] * 0.4, bone[1] * 0.4, bone[2] * 0.4, pk);
    const a1 = Math.atan2(J.x - STAR.x, J.z - STAR.z), a2 = Math.atan2(E.x - STAR.x, E.z - STAR.z), arc: P3[] = [];
    for (let j = 0; j <= 20; j++) { const a = lerp(a1, a2, j / 20); arc.push(p3(STAR.x + Math.sin(a) * 6, 0, STAR.z + Math.cos(a) * 6)); }
    lb.polyline(arc, 2, [sig[0] * 1.5, sig[1] * 1.5, sig[2] * 1.5], pk);
    // the star's light arriving at Earth
    const kp = (t * 0.55) % 1, from = STAR;
    packet(lb, v, p3(lerp(from.x, E.x, kp), 0, lerp(from.z, E.z, kp)), p3(E.x - from.x, 0, E.z - from.z), { len: 3, lam: 0.3, nm: 640, I: 0.9 * pk, t });
  }

  /** Parallel packets fall on the 8.2 m mirror and reflect to the focus (the telescope is the Blender model). */
  private mirror(t: number, v: View) {
    const lb = this.lb, s = this.ctx.start;
    // the rain: packets come down, hit the dish, and go to the focus
    for (let i = 0; i < 26; i++) {
      const r0 = mulberry32(100 + i), a = r0() * TAU, rr = Math.sqrt(r0()) * MR * 0.95, x = rr * Math.cos(a), z = rr * Math.sin(a);
      const ph = ((t - s) * 0.7 + r0()) % 1, yHit = MIRROR.y + (rr * rr) / 26;
      if (ph < 0.6) {
        const k = ph / 0.6, y = lerp(MIRROR.y + 22, yHit, k);
        packet(lb, v, p3(x, y, z), p3(0, -1, 0), { len: 2.2, lam: 0.25, rgb: [1, 0.95, 0.88], I: 0.9, t, width: 1.6 });
      } else {
        const k = (ph - 0.6) / 0.4;
        lb.seg(x, yHit, z, lerp(x, FOCUS.x, k), lerp(yHit, FOCUS.y, k), lerp(z, FOCUS.z, k), 1.4, 1.2, 1.15, 1.0, 0.7 * (1 - k * 0.3));
      }
    }
    lb.seg(FOCUS.x - 0.15, FOCUS.y, FOCUS.z, FOCUS.x + 0.15, FOCUS.y, FOCUS.z, 6, 2.2, 2.1, 1.9, 1);
  }

  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, L6 = this.L6(), L7 = this.L7();
    if (t < L7.start) {
      // the pupil, to scale with the mirror (a 7 mm dot), circled, and the light-gathering law
      const m = v.proj(p3(MR + 0.6, MIRROR.y + 0.7, 0));
      if (m) {
        c.save(); c.strokeStyle = rgba('bone', 0.85); c.lineWidth = 2;
        c.beginPath(); c.arc(m.x, m.y, 14, 0, TAU); c.stroke();
        c.fillStyle = rgba('bone', 1); c.beginPath(); c.arc(m.x, m.y, Math.max(1, 0.0035 * m.s), 0, TAU); c.fill();
        c.font = font(F.archivo(87.5, 700), 28); c.fillText('YOUR PUPIL · 7 mm', m.x + 26, m.y + 10);
        c.restore();
      }
      const d = v.proj(p3(-MR, MIRROR.y, 0));
      if (d) { c.save(); c.font = font(F.archivo(87.5, 700), 28); c.fillStyle = rgba('bone', 0.9); c.textAlign = 'right'; c.fillText('MIRROR · 8.2 m', d.x - 20, d.y + 10); c.restore(); }
      const [wm] = when(L6, 'more'), [wd] = when(L6, 'dim'), km = prog(t, wm - 0.2, wm + 0.4, ease.outCubic), kd = prog(t, wd - 0.2, wd + 0.4, ease.outCubic);
      c.save(); c.textAlign = 'left'; c.fillStyle = rgba('bone', 1);
      c.globalAlpha = km; c.font = font(F.serif(600, true), 84); c.fillText('light ∝ D²', 140, 250);
      c.globalAlpha = kd; c.font = font(F.archivo(100, 900), 60); c.fillText('1.4 MILLION × MORE', 140, 340);
      c.restore();
      // the line in the picture: the first half along the dish's near rim, the second on an arc above the rain
      const rim: P3[] = [], sky: P3[] = [];
      for (let i = 0; i <= 40; i++) { const a = lerp(Math.PI * 0.78, Math.PI * 0.22, i / 40); rim.push(p3(MR * 1.15 * Math.cos(a), MIRROR.y + 0.9, MR * 1.15 * Math.sin(a))); sky.push(p3(MR * 2.4 * Math.cos(a), MIRROR.y + 7.5, MR * 0.5 * Math.sin(a))); }
      void sky;
      void rim;
      const m1 = sungWorld(c, L6, t, v, line3(p3(-4.6, MIRROR.y + 1.1, 5.4), p3(4.6, MIRROR.y + 1.1, 5.4)), { to: 6, size: 0.4, big: ['mirrors', 'more'], align: 'center', fx: this.fx });
      sungWorld(c, L6, t, v, line3(p3(-6.5, MIRROR.y + 9, 0), p3(6.5, MIRROR.y + 9, 0)), { from: 6, size: 0.75, big: ['dim', 'far'], align: 'center', fx: this.fx, enter: m1.end, leave: nextIn(L7) });
      return;
    }
    const E = this.earth(t), pk = prog(t, L7.start, L7.start + 0.6);
    const lab = (p: P3, s1: string, k: number, o: { col?: string; size?: number; dx?: number; dy?: number } = {}) => {
      const q = v.proj(p); if (!q || k <= 0) return;
      c.save(); c.globalAlpha = k; c.font = font(F.archivo(87.5, 700), o.size ?? 26); c.fillStyle = rgba((o.col ?? 'bone') as 'bone', 1);
      c.fillText(s1, q.x + (o.dx ?? 16), q.y + (o.dy ?? 0)); c.restore();
    };
    lab(STAR, '61 CYGNI · BESSEL 1838', pk, { col: 'signal', dx: -120, dy: 130 });
    lab(p3(0, 0, 0), 'SUN', pk, { dy: 32 });
    lab(this.earth(L7.start), 'JANUARY', pk, { dy: 34, size: 22 });
    lab(E, 'JULY', pk * prog(t, L7.end - 1.2, L7.end - 0.6), { col: 'signal', dy: 34, size: 22 });
    // the line in the picture: "as Earth goes round," floats over the orbit (written along the orbit itself it ran
    // off the frame); the rest crosses the sight lines and ends above the star
    const half = splitAfter(L7, ',');
    const e1 = sungWorld(c, L7, t, v, line3(p3(-5.5, 1.6, 0), p3(5.5, 1.6, 0)), { to: half, size: 0.75, big: ['earth', 'round'], align: 'center', fx: this.fx, enter: { x: 960, y: 300 } });
    const how = wordIndex(L7, 'how'), Em = this.earth(L7.words[half]!.start);
    // "the parallax will tell" climbs the sight line; "how far they are." is written beside the star
    void Em;
    const p2 = sungWorld(c, L7, t, v, line3(p3(-6, 2.6, -11), p3(6, 2.6, -11)), { from: half, to: how, size: 0.95, big: ['parallax'], align: 'center', fx: this.fx, enter: e1.end });
    sungWorld(c, L7, t, v, line3(p3(STAR.x - 2.9, 1.9, STAR.z), p3(STAR.x + 6.1, 1.9, STAR.z)), { from: how, size: 0.8, big: ['far'], align: 'center', fx: this.fx, enter: p2.end });
    const [wp] = when(L7, 'parallax'), dk = prog(t, wp - 0.2, wp + 0.3, ease.outCubic);
    if (dk > 0) {
      c.save(); c.globalAlpha = dk;
      c.font = font(F.serif(600, true), 88); c.fillStyle = rgba('bone', 1); c.fillText('d = 1 / p', 110, 250);
      c.font = font(F.archivo(87.5, 700), 30); c.fillStyle = rgba('bone', 0.92);
      c.fillText('p = 0.286″  →  d = 3.5 pc = 11.4 LIGHT-YEARS', 114, 305);
      c.restore();
      mono(c, 'p IN ARCSECONDS, d IN PARSECS · GAIA DR3 · NOT TO SCALE', 116, 340, { col: rgba('bone', 0.6), size: 15, keep: true });
    }
    if (pk > 0) {   // the sky from Earth: the star slides against the far stars
      const X = 1380, Y = 780, Wb = 440, Hb = 230;
      c.save(); c.globalAlpha = pk;
      c.fillStyle = rgba('ink', 0.85); c.fillRect(X, Y, Wb, Hb);
      c.strokeStyle = rgba('bone', 0.4); c.lineWidth = 1; c.strokeRect(X, Y, Wb, Hb);
      c.font = font(F.archivo(87.5, 700), 22); c.fillStyle = rgba('bone', 0.85); c.fillText('THE SKY FROM EARTH', X + 14, Y + 30);
      for (const st of this.far) { c.fillStyle = rgba('bone', 0.3 + 0.6 * st.m); c.beginPath(); c.arc(X + 12 + st.x * (Wb - 24), Y + 44 + st.y * (Hb - 56), 1 + 1.5 * st.m, 0, TAU); c.fill(); }
      const sh = (E.x / AU) * 120;
      c.fillStyle = rgba('signal', 0.35); c.beginPath(); c.arc(X + Wb / 2 - 120, Y + Hb / 2 + 10, 6, 0, TAU); c.fill();
      c.fillStyle = rgba('signal'); c.beginPath(); c.arc(X + Wb / 2 - sh, Y + Hb / 2 + 10, 7, 0, TAU); c.fill();
      c.restore();
    }
  }

  override post(): PostOverrides { return { bloom: 0.6, grain: 0.024, vignette: 0.42 }; }
}
