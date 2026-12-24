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
import { ease, lerp, prog } from '../engine/util';
import { C, GdScene } from './_gd';
import { ProtoDisk } from './_disk';
import { PbrModel } from './_model';
import { packet } from './_photon';
import { plateCam, plateLine, shotCam, sungWorld, W, type Shot, faceLine } from './_stage';
import { nextIn, splitAfter } from './_sung';
import { occluded, p3, type Cam, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const IW = 3200, IH = 3101;                 // the plate: image px = plate px
const TIP = { x: 1880, y: 730 };            // the red glow at the middle pillar's tip (image px, measured on webb_reg)
const S = 0.012;                            // protostar scale (world units per Hold the Line unit)
const STAR = W(TIP.x, TIP.y, 0.05);
const JW = p3(2.67, -6.4, 9.1), JS = 0.1;     // Webb in the last shot: in front of the plate, middle left; 1 m = 0.1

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
  float d = length(px - uTip), k = ok * (1.0 - smoothstep(uR - 40.0, uR, d));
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

// Volumetric bipolar protostellar jets (collimated magnetocentrifugal core + wide launch cavity + helical flow + Herbig-Haro shocks)
const JET_V = /* glsl */ `
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
out vec3 vN, vV; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const JET_F = /* glsl */ `
in vec3 vN, vV; in vec2 vUv;
uniform float uT, uI, uReach, uMode;
void main() {
  // vUv.y: 0 at star base -> 1 at jet tip; vUv.x: azimuth 0..1 around jet axis
  float u = vUv.y;
  if (u > uReach) discard;
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), uMode > 0.5 ? 1.85 : 1.15);
  float ang = vUv.x * 6.2831853;
  // Helical rotation matching the disc's angular momentum + rapid outward flow
  float flow = u * 9.0 - uT * (uMode > 0.5 ? 1.6 : 3.2);
  float helix = 0.5 + 0.5 * sin(ang * 2.0 - u * 14.0 + uT * 4.5);
  float turb = 0.55 + 0.65 * fbm(vec3(cos(ang) * 1.8, sin(ang) * 1.8, flow), 3);
  float fadeTip = 1.0 - smoothstep(uReach - 0.22, uReach, u);
  float fadeBase = smoothstep(0.0, 0.06, u);
  float fadeLen = pow(1.0 - u * 0.82, 1.45);
  if (uMode > 0.5) {
    // Wide translucent magnetocentrifugal launch cavity / dusty wind cone
    float cav = edge * fadeBase * fadeTip * pow(1.0 - u, 1.7) * (0.45 + 0.55 * turb) * (0.7 + 0.3 * helix);
    vec3 col = mix(C_EMBER * 0.95, C_BLOOD * 0.7, u) * cav * 0.72;
    fragColor = vec4(col * uI, 1.0);
  } else {
    // Collimated supersonic jet spine + bright Herbig-Haro shock knots
    float knotPhase = fract(u * 3.2 - uT * 0.62);
    float knot = exp(-pow(abs(knotPhase - 0.5) / 0.11, 2.0)) * smoothstep(0.12, 0.32, u);
    float spine = pow(edge, 1.55) * (0.32 + 1.25 * helix * turb);
    vec3 coreCol = mix(vec3(1.0, 0.96, 0.88), C_EMBER, smoothstep(0.0, 0.45, u));
    coreCol = mix(coreCol, C_ICE * 0.95, 0.32 * smoothstep(0.15, 0.65, u) * (0.5 + 0.5 * knot));
    vec3 knotCol = mix(C_SIGNAL, vec3(1.0, 0.92, 0.78), 0.58);
    vec3 col = (coreCol * spine * 0.86 + knotCol * knot * edge * 1.32) * fadeBase * fadeTip * fadeLen;
    fragColor = vec4(col * uI, 1.0);
  }
}`;

function jetTubeGeo(r0: number, r1: number, y0: number, y1: number, pwr: number, sg: number) {
  const segR = 36, segH = 44;
  const g = new THREE.CylinderGeometry(1, 1, 1, segR, segH, true);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getY(i) + 0.5;   // 0 at base -> 1 at tip
    const r = r0 + (r1 - r0) * Math.pow(u, pwr);
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setXYZ(i, x * r, sg * (y0 + (y1 - y0) * u), z * r);
    uv.setY(i, u);
  }
  g.computeVertexNormals();
  return g;
}

class BipolarJet {
  scene = new THREE.Scene();
  group = new THREE.Group();
  ball: THREE.Mesh;
  coreMat: THREE.RawShaderMaterial;
  cavMat: THREE.RawShaderMaterial;
  constructor() {
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.MeshBasicMaterial({ colorWrite: false }));
    this.ball.renderOrder = 0;
    const mk = (mode: number) => new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${JET_V}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${JET_F}`,
      uniforms: { uT: { value: 0 }, uI: { value: 1 }, uReach: { value: 1 }, uMode: { value: mode } },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.coreMat = mk(0);
    this.cavMat = mk(1);
    for (const sg of [1, -1]) {
      const core = new THREE.Mesh(jetTubeGeo(0.0032, 0.015, 0.016, 0.24, 0.65, sg), this.coreMat);
      const cav = new THREE.Mesh(jetTubeGeo(0.012, 0.058, 0.014, 0.21, 1.15, sg), this.cavMat);
      core.renderOrder = 2; cav.renderOrder = 1;
      core.frustumCulled = cav.frustumCulled = false;
      this.group.add(cav, core);
    }
    this.ball.frustumCulled = false;
    this.scene.add(this.ball, this.group);
  }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, t: number, c: P3, R: number, tilt: number, reach: number, I: number) {
    if (I <= 0.005 || reach <= 0.01) return;
    this.ball.position.set(c.x, c.y, c.z); this.ball.scale.setScalar(R * 0.98);
    this.group.position.set(c.x, c.y, c.z); this.group.rotation.set(tilt, 0, 0);
    for (const m of [this.coreMat, this.cavMat]) {
      m.uniforms.uT!.value = t; m.uniforms.uI!.value = I; m.uniforms.uReach!.value = reach;
    }
    renderer.setRenderTarget(out);
    renderer.render(this.scene, v.cam);
  }
}

export default class Pillars extends GdScene {
  plate = new PillarPlate();
  disk = new ProtoDisk();
  jets = new BipolarJet();
  jwst = new PbrModel('/assets/model/jwst.glb', 1.24);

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
    // Negative spin turns front face left-to-right (+z -> +x), matching the Keplerian disc's angular momentum
    return { sky: 0.12, bg: C('ink'), stars: k > 0 ? [{ c: STAR, R: 0.02, temp: 0.18, act: 1.35, seed: 1, boil: 0.55, spin: -2.6, glow: k }] : [] };
  }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, { renderer } = this.ctx, lb = this.lb, dk = 1 - this.dust(t);
    this.plate.draw(renderer, out, v, 1 - dk, this.ir(t));
    const TILT = 0.32, R = 0.02;
    if (dk > 0) {
      // Keplerian rotating protoplanetary disc (same angular momentum vector as spinning protostar)
      this.disk.draw(renderer, out, v, t, STAR, R, 0.044, 0.132, { tilt: TILT, I: dk, seed: 2, spin: 1.65 });
      // Volumetric bipolar jets + launch cavity + Herbig-Haro shocks perpendicular to the disc
      const L = this.L10(), kj = prog(t, this.w(L, 'shoots') - 0.12, this.w(L, 'jets') + 0.25, ease.outCubic);
      const reach = lerp(0.28, 1.0, kj);
      this.jets.draw(renderer, out, v, t, STAR, R, TILT, reach, dk * (0.55 + 0.65 * kj));
      // Delicate helical field wisps & Herbig-Haro bow-shock crescents along the outflow axis
      const ax = p3(0, Math.cos(TILT), Math.sin(TILT));
      const e1 = p3(1, 0, 0), e2 = p3(0, -Math.sin(TILT), Math.cos(TILT));
      for (const sg of [1, -1]) {
        for (let k = 0; k < 4; k++) {
          const u = ((t * 0.36 + k * 0.25) % 1);
          if (u < 0.14 || u > reach * 0.96) continue;
          const r0 = R * 1.15 + u * 18.5 * S, rad = (0.0045 + 0.016 * Math.pow(u, 0.72));
          const bow: P3[] = [];
          for (let j = 0; j <= 10; j++) {
            const f1 = (j / 10) * 2 - 1, ang = f1 * 1.15 + k * 1.3;
            const cr = rad * (1 + 0.45 * Math.abs(f1)), back = -0.0045 * f1 * f1;
            const d0 = r0 + back;
            bow.push(p3(
              STAR.x + ax.x * sg * d0 + (e1.x * Math.cos(ang) + e2.x * Math.sin(ang)) * cr,
              STAR.y + ax.y * sg * d0 + (e1.y * Math.cos(ang) + e2.y * Math.sin(ang)) * cr,
              STAR.z + ax.z * sg * d0 + (e1.z * Math.cos(ang) + e2.z * Math.sin(ang)) * cr,
            ));
          }
          const I = (1 - u) * dk * (0.45 + 0.95 * kj);
          lb.polyline(bow, 2.4, [LIN.ember[0] * I * 1.35, LIN.ember[1] * I * 1.15, LIN.bone[2] * I * 0.95], 0.72);
        }
        // Subtle helical plasma tracer ribbons spiraling upward from the inner launch zone
        for (let h = 0; h < 2; h++) {
          const pts: P3[] = [];
          for (let j = 0; j <= 24; j++) {
            const u = (j / 24) * reach * 0.85;
            const d0 = R * 1.05 + u * 17.0 * S, rad = 0.004 + 0.015 * Math.pow(u, 0.8);
            const phi = h * Math.PI - u * 11.0 - t * 3.8;
            const P = p3(
              STAR.x + ax.x * sg * d0 + (e1.x * Math.cos(phi) + e2.x * Math.sin(phi)) * rad,
              STAR.y + ax.y * sg * d0 + (e1.y * Math.cos(phi) + e2.y * Math.sin(phi)) * rad,
              STAR.z + ax.z * sg * d0 + (e1.z * Math.cos(phi) + e2.z * Math.sin(phi)) * rad,
            );
            if (!occluded(v, P, STAR, R * 0.98)) pts.push(P);
          }
          if (pts.length > 2) {
            const I = 0.42 * dk * (0.35 + 0.65 * kj);
            lb.polyline(pts, 1.6, [LIN.ice[0] * I, LIN.bone[1] * I, LIN.ember[2] * I], 0.55);
          }
        }
      }
    }
    // Webb, in the last shot: lit from the upper left, polished gold segments
    const kj = prog(t, this.shots()[3]!.at + 0.15, this.shots()[3]!.at + 0.7, ease.outCubic);
    if (kj > 0) {
      renderer.setRenderTarget(out); renderer.clearDepth();
      this.jwst.draw(renderer, out, v, { at: JW, yaw: Math.PI + 0.85, s: JS, key: p3(-0.45, 0.8, 0.55), fill: 1.18, I: 0.8 * kj, tilt: -0.26 });
    }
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
      c.save(); c.globalAlpha = (1 - dk) * 0.72;
      const sg = c.createLinearGradient(110, 0, 740, 0);
      sg.addColorStop(0, 'rgba(6,6,10,0.85)'); sg.addColorStop(0.75, 'rgba(6,6,10,0.65)'); sg.addColorStop(1, 'rgba(6,6,10,0)');
      c.fillStyle = sg; c.fillRect(110, 202, 630, 102);
      c.restore();
      c.save(); c.globalAlpha = (1 - dk) * (1 - kw); c.font = font(F.archivo(87.5, 800), 40); c.fillStyle = rgba('bone');
      c.fillText('HUBBLE · VISIBLE LIGHT', 140, 250); c.restore();
      c.save(); c.globalAlpha = kw; c.font = font(F.archivo(87.5, 800), 40); c.fillStyle = rgba('signal');
      c.fillText('WEBB · NEAR-INFRARED', 140, 250); c.restore();
      mono(c, 'PILLARS OF CREATION · M16 · 6,500 LIGHT-YEARS', 144, 284, { col: rgba('bone', 0.78 * (1 - dk)), size: 15, keep: true });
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
    const kj = prog(t, sh[3]!.at + 0.4, sh[3]!.at + 0.9, ease.outCubic), qj = v.proj(p3(JW.x + 1.25, JW.y + 0.56, JW.z));
    if (kj > 0 && qj) mono(c, 'WEBB · 6.5 m GOLD MIRROR · NOT TO SCALE', qj.x, qj.y, { col: rgba('bone', 0.85 * kj), size: 15, keep: true, align: 'left' });
    // the lines in the picture
    const fx = this.fx;
    const p1 = sungWorld(c, L10, t, v, faceLine(sh[0]!.a, 0, -0.105, 0.36), { to: a, size: 0.021, big: ['newborn', 'disc'], align: 'center', fx, enter: { x: 960, y: 300 } });
    const p2 = sungWorld(c, L10, t, v, plateLine([{ x: TIP.x - 150, y: TIP.y + 120 }, { x: TIP.x + 150, y: TIP.y + 120 }], 0.05), { from: a, size: 0.12, big: ['jets', 'dust'], align: 'center', fx, enter: p1.end, leave: nextIn(L11) });
    const p3_ = sungWorld(c, L11, t, v, plateLine([{ x: TIP.x - 640, y: TIP.y + 520 }, { x: TIP.x + 40, y: TIP.y + 520 }], 0.05), { to: d, size: 0.3, big: ['infrared'], align: 'center', fx, enter: p2.end });
    sungWorld(c, L11, t, v, plateLine([{ x: 1120, y: 1580 }, { x: 2260, y: 1580 }], 0.05), { from: d, size: 0.64, big: ['webb', 'through'], align: 'center', fx, enter: p3_.end });
  }

  override post(): PostOverrides { return { bloom: 0.55, grain: 0.03, vignette: 0.42 }; }
}
