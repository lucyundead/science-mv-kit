// pillars — lines 10–11 (Week 2: star formation). One world: the Pillars of Creation (M16, 6,500 light-years) as a
// plate on z = 0 (Hubble visible light, ESA/Hubble heic1501, with Webb NIRCam registered onto it, ESA/Webb weic2216;
// tools/make_pillars.py, tools/register_pillars.py), and a protostar (illustration, not to scale) at the tip of the
// middle pillar, where Webb shows red "ejections from stars that are still forming within the gas and dust" (weic2216).
//   "Each newborn star grows in a disc,": close on the protostar and its disc (Hold the Line's ProtoDisk).
//   "shoots jets; dust blocks the view,": the jets; the camera turns to face the plate and pulls back; on "dust" the
//          Hubble picture fades in over the star: in visible light the pillar's dust hides it.
//   "but in the infrared I pass,": our light packet, now infrared, leaves the star through the dust; the view turns
//          from Hubble to Webb in a circle spreading from the tip (dust is far more transparent in the near infrared).
//   "so Webb can see right through.": pull back over the pillars in Webb's view; the red jets at the tips labelled;
//          the telescope itself in front (Blender model at NASA/STScI sizes, tools/blender/make_models.py →
//          assets/model/jwst.glb: 18 gold segments, 6.5 m; sunshield 21.2 × 14.2 m), turned to us. Not to scale: Webb
//          works 1.5 million km from Earth, the pillars are 6,500 light-years away.
import * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { GLSL_COMMON } from '../engine/glsl/common';
import { LIN, rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, hash, lerp, prog } from '../engine/util';
import { C, GdScene } from './_gd';
import { ProtoDisk } from './_disk';
import { Model } from './_model';
import { packet } from './_photon';
import { plateCam, plateLine, shotCam, sungWorld, W, type Shot, faceLine } from './_stage';
import { nextIn, splitAfter } from './_sung';
import { occluded, p3, type Cam, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const IW = 3200, IH = 3101;                 // the plate: image px = plate px
const TIP = { x: 1880, y: 730 };            // the red glow at the middle pillar's tip (image px, measured on webb_reg)
const S = 0.012;                            // protostar scale (world units per Hold the Line unit)
const STAR = W(TIP.x, TIP.y, 0.05);
const JW = p3(3.0, -6.6, 9.1), JS = 0.08;     // Webb in the last shot: in front of the plate, middle left; 1 m = 0.08

const VERT = /* glsl */ `
in vec3 position; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
in vec2 vUv;
uniform sampler2D uH, uW; uniform float uA, uR; uniform vec2 uTip;
void main() {
  vec2 px = vec2(vUv.x * ${IW}.0, (1.0 - vUv.y) * ${IH}.0);
  vec3 h = toLinear(texture(uH, vUv).rgb) * 0.85, w = toLinear(texture(uW, vUv).rgb);
  // Webb's footprint in the registered frame (blank outside): keep Hubble there
  float ok = step(px.x, 1822.0 + px.y * 0.7654) * step(px.y, 2529.0 + px.x * 1.286);
  float d = length(px - uTip), k = ok * smoothstep(uR, uR - 40.0, d);
  vec3 c = mix(h, w, k);
  c += C_EMBER * 1.6 * ok * exp(-pow((d - uR) / 10.0, 2.0)) * step(1.0, uR);   // the edge of the infrared view
  fragColor = vec4(c, uA);
}`;

class PillarPlate {
  scene = new THREE.Scene();
  mat: THREE.RawShaderMaterial;
  ready: Promise<void>;
  constructor() {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: { uH: { value: null }, uW: { value: null }, uA: { value: 0 }, uR: { value: 0 }, uTip: { value: new THREE.Vector2(TIP.x, TIP.y) } },
      transparent: true, depthTest: false, depthWrite: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(IW * 0.01, IH * 0.01), this.mat);
    const c = W(IW / 2, IH / 2);
    m.position.set(c.x, c.y, 0); m.frustumCulled = false;
    this.scene.add(m);
    const load = (u: string) => new THREE.TextureLoader().loadAsync(u).then((tx) => { tx.anisotropy = 8; tx.minFilter = THREE.LinearMipmapLinearFilter; return tx; });
    this.ready = Promise.all([load('/assets/real/pillars/hubble_half.jpg'), load('/assets/real/pillars/webb_reg.jpg')]).then(([h, w]) => {
      this.mat.uniforms.uH!.value = h; this.mat.uniforms.uW!.value = w;
    });
  }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, a: number, r: number) {
    if (a <= 0 || !this.mat.uniforms.uH!.value) return;
    this.mat.uniforms.uA!.value = Math.min(1, a); this.mat.uniforms.uR!.value = r;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, v.cam);
  }
}

export default class Pillars extends GdScene {
  plate = new PillarPlate();
  disk = new ProtoDisk();
  jwst = new Model('/assets/model/jwst.glb', { edgeDeg: 35 });

  override async setup() {
    await this.jwst.ready; await this.plate.ready; }
  private L10() { return this.ctx.lyrics.get('Each newborn star'); }
  private L11() { return this.ctx.lyrics.get('but in the infrared'); }
  private w(l: { words: { w: string; start: number }[] }, s: string) { return l.words.find((x) => x.w.toLowerCase().startsWith(s))!.start; }
  /** How far the dust hides the star (0 → 1 on "dust blocks the view"), and the radius of Webb's view (plate px). */
  private dust(t: number) { const L = this.L10(); return prog(t, this.w(L, 'dust'), this.w(L, 'view') + 0.3, ease.inOutSine); }
  private ir(t: number) { const L = this.L11(); return lerp(0, 2600, prog(t, this.w(L, 'infrared'), this.w(L, 'webb') + 0.8, (x: number) => x * (0.5 + 0.5 * x))); }

  shots(): Shot[] {
    const L10 = this.L10(), L11 = this.L11(), a = splitAfter(L10, ','), d = splitAfter(L11, ',');
    const close = (dx: number, dy: number, dz: number, fov = 40): Cam => ({ pos: p3(STAR.x + dx, STAR.y + dy, STAR.z + dz), tgt: STAR, roll: 0, fov });
    return [
      { at: this.ctx.start, a: close(0.2, 0.09, 0.34), b: close(0.13, 0.07, 0.3) },
      { at: L10.words[a]!.start, a: plateCam(TIP.x, TIP.y + 4, 14), b: plateCam(TIP.x - 40, TIP.y + 60, 4.2, 0.02) },
      { at: L11.words[0]!.start, a: plateCam(TIP.x - 90, TIP.y + 150, 2.3, 0.03), b: plateCam(TIP.x - 260, TIP.y + 300, 1.6, 0.0) },
      { at: L11.words[d]!.start, a: plateCam(1450, 1150, 1.05, -0.02), b: plateCam(1380, 1250, 0.92, 0.0) },
    ];
  }
  cam(t: number) { return shotCam(t, this.shots()); }
  override clip(): [number, number] { return [0.002, 400]; }
  override sky(t: number) {
    const k = 1 - this.dust(t);
    return { sky: 0.12, bg: C('ink'), stars: k > 0 ? [{ c: STAR, R: 0.02, temp: 0.16, act: 1.2, seed: 1, boil: 0.3, glow: k }] : [] };
  }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, { renderer } = this.ctx, lb = this.lb, dk = 1 - this.dust(t);
    this.plate.draw(renderer, out, v, 1 - dk, this.ir(t));
    const TILT = 0.32, R = 0.02;
    if (dk > 0) {
      this.disk.draw(renderer, out, v, t, STAR, R, 0.046, 0.13, { tilt: TILT, I: dk, seed: 2 });
      // the jets along the disc's axis, Herbig–Haro knots in them (after Hold the Line's protostar)
      const ax = p3(0, Math.cos(TILT), Math.sin(TILT)), L = this.L10(), kj = prog(t, this.w(L, 'shoots') - 0.1, this.w(L, 'jets') + 0.2, ease.outCubic);
      for (const sg of [1, -1]) for (let i = 0; i < 160; i++) {
        const u = (t * (0.4 + 0.25 * hash(i, 1)) + hash(i, 2)) % 1;
        if (u > 0.25 + 0.75 * kj) continue;   // the jets shoot out on "shoots jets"
        const r0 = R * 1.05 + u * 16 * S, spread = (0.04 + 0.05 * u) * r0;
        const ox = (hash(i, 3) - 0.5) * 2 * spread, oz = (hash(i, 4) - 0.5) * 2 * spread;
        const A = p3(STAR.x + ax.x * sg * r0 + ox, STAR.y + ax.y * sg * r0, STAR.z + ax.z * sg * r0 + oz);
        const Ln = (0.25 + 0.6 * hash(i, 5)) * S;
        const B = p3(A.x + ax.x * sg * Ln, A.y + ax.y * sg * Ln, A.z + ax.z * sg * Ln);
        if (occluded(v, A, STAR, R)) continue;
        const knot = hash(i, 6) > 0.88 ? 1 : 0, I = (1 - u) * (0.35 + 1.4 * knot) * dk * (0.3 + 0.7 * kj);
        const col = knot ? LIN.ember : LIN.bone;
        lb.seg(A.x, A.y, A.z, B.x, B.y, B.z, knot ? 7 : 3.5, col[0] * I, col[1] * I, col[2] * I, 0.6);
      }
    }
    // Webb, in the last shot: lit from the upper left, gold segments outlined
    const kj = prog(t, this.shots()[3]!.at + 0.15, this.shots()[3]!.at + 0.7, ease.outCubic);
    if (kj > 0) this.jwst.draw(renderer, out, v, [{ at: JW, yaw: Math.PI + 0.55, s: JS }], { key: p3(-0.45, 0.8, 0.55), rim: [0.2, 0.24, 0.34], amb: 0.14, edge: [0.22, 0.2, 0.18], I: kj, tilt: -0.3, clearDepth: true });
    // our packet, now infrared (drawn deep red: invisible to the eye), passing out through the dust
    const L11 = this.L11(), t0 = this.w(L11, 'infrared') - 0.2, t1 = this.w(L11, 'so') + 0.2, kp = prog(t, t0, t1);
    if (kp > 0 && kp < 1) {
      const from = STAR, to = W(TIP.x - 700, TIP.y + 900, 0.05), q = ease.inOutSine(kp);
      const head = p3(lerp(from.x, to.x, q), lerp(from.y, to.y, q), 0.05);
      packet(lb, v, head, p3(to.x - from.x, to.y - from.y, 0), { len: 2.2, lam: 0.22, amp: 0.09, rgb: [1.0, 0.12, 0.05], I: 1.5 * Math.sin(Math.PI * kp) ** 0.3, t, width: 4 });
    }
  }

  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, L10 = this.L10(), L11 = this.L11(), sh = this.shots(), a = splitAfter(L10, ','), d = splitAfter(L11, ',');
    const dk = 1 - this.dust(t), kw = prog(this.ir(t), 350, 900);   // Webb's name comes with Webb's view
    // what kind of picture this is
    if (dk > 0.02) mono(c, 'ILLUSTRATION · A PROTOSTAR, NOT TO SCALE', 1778, 1040, { col: rgba('bone', 0.6 * dk), size: 15, keep: true, align: 'right' });
    if (dk < 0.98) {
      c.save(); c.globalAlpha = (1 - dk) * (1 - kw); c.font = font(F.archivo(87.5, 800), 40); c.fillStyle = rgba('bone');
      c.fillText('HUBBLE · VISIBLE LIGHT', 140, 250); c.restore();
      c.save(); c.globalAlpha = kw; c.font = font(F.archivo(87.5, 800), 40); c.fillStyle = rgba('signal');
      c.fillText('WEBB · NEAR-INFRARED', 140, 250); c.restore();
      mono(c, 'PILLARS OF CREATION · M16 · 6,500 LIGHT-YEARS', 144, 284, { col: rgba('bone', 0.7 * (1 - dk)), size: 15, keep: true });
      mono(c, kw > 0.5 ? 'NASA, ESA, CSA, STScI · WEBB NIRCam 2022 (weic2216)' : 'NASA, ESA/HUBBLE · HUBBLE HERITAGE TEAM (heic1501)', 1778, 1040, { col: rgba('bone', 0.6 * (1 - dk)), size: 13, keep: true, align: 'right' });
    }
    // the red jets at the tips, named in the last shot (ESA/Webb weic2216)
    const kl = prog(t, sh[3]!.at + 0.3, sh[3]!.at + 0.8, ease.outCubic);
    const q = v.proj(W(TIP.x, TIP.y, 0));
    if (kl > 0 && q) {
      c.save(); c.globalAlpha = kl; c.strokeStyle = rgba('bone', 0.85); c.lineWidth = 2;
      c.beginPath(); c.arc(q.x, q.y, 22, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(q.x - 16, q.y + 16); c.lineTo(q.x - 80, q.y + 80); c.lineTo(q.x - 100, q.y + 80); c.stroke();
      c.font = font(F.archivo(87.5, 800), 30); c.fillStyle = rgba('bone'); c.textAlign = 'right'; c.fillText('JETS FROM STARS STILL FORMING', q.x - 108, q.y + 90);
      c.restore();
    }
    // Webb's name, right of its mirror (the lyric runs below, the title above)
    const kj = prog(t, sh[3]!.at + 0.4, sh[3]!.at + 0.9, ease.outCubic), qj = v.proj(p3(JW.x + 1.15, JW.y + 0.45, JW.z));
    if (kj > 0 && qj) mono(c, 'WEBB · 6.5 m GOLD MIRROR · NOT TO SCALE', qj.x, qj.y, { col: rgba('bone', 0.85 * kj), size: 15, keep: true, align: 'left' });
    // the lines in the picture
    const fx = this.fx;
    const p1 = sungWorld(c, L10, t, v, faceLine(sh[0]!.a, 0, -0.105, 0.36), { to: a, size: 0.021, big: ['newborn', 'disc'], align: 'center', fx, enter: { x: 960, y: 300 } });
    const p2 = sungWorld(c, L10, t, v, plateLine([{ x: TIP.x - 150, y: TIP.y + 120 }, { x: TIP.x + 150, y: TIP.y + 120 }], 0.05), { from: a, size: 0.12, big: ['jets', 'dust'], align: 'center', fx, enter: p1.end, leave: nextIn(L11) });
    const p3_ = sungWorld(c, L11, t, v, plateLine([{ x: TIP.x - 640, y: TIP.y + 520 }, { x: TIP.x + 40, y: TIP.y + 520 }], 0.05), { to: d, size: 0.3, big: ['infrared'], align: 'center', fx, enter: p2.end });
    sungWorld(c, L11, t, v, plateLine([{ x: 800, y: 1610 }, { x: 2100, y: 1610 }], 0.05), { from: d, size: 0.7, big: ['webb', 'through'], align: 'center', fx, enter: p3_.end });
  }

  override post(): PostOverrides { return { bloom: 0.55, grain: 0.03, vignette: 0.42 }; }
}
