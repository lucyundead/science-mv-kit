// Soft glowing polylines: instanced quads with a gaussian core and a wide halo, drawn with MAX blending into their own
// target (so joints do not double up), then added over the picture. Used for the line itself, and for field lines, rays, tracks.
import * as THREE from 'three';
import { FSPass, FW, FH, BAND_Y, makeRT, clearRT, rtScale } from '../engine/gl';
import type { RGB } from './_cam';

const VERT = /* glsl */ `precision highp float;
in vec3 position; in vec3 iA, iB; in vec4 iCa, iCb;   // rgb * intensity, width px
uniform mat4 projectionMatrix, viewMatrix; uniform vec2 res; uniform bool screen; uniform float oy, px;
out vec2 vL; out float vLen; out vec4 vA, vB;
vec4 clip(vec3 p) { return screen ? vec4(p.x / res.x * 2.0 - 1.0, 1.0 - (p.y + oy) / res.y * 2.0, 0.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0); }
void main() {
  vec4 a = clip(iA), b = clip(iB);
  if (a.w <= 1e-5 || b.w <= 1e-5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 A = a.xy / a.w * 0.5 * res * px, B = b.xy / b.w * 0.5 * res * px;
  float w = max(iCa.w, iCb.w) * px * 7.0 + 1.5;
  vec2 d = B - A; float L = length(d); vec2 e = L > 1e-4 ? d / L : vec2(1.0, 0.0), n = vec2(-e.y, e.x);
  float s = mix(-w, L + w, position.x);
  gl_Position = vec4((A + e * s + n * position.y * w) / (0.5 * res * px), 0.0, 1.0);
  vL = vec2(s, position.y * w); vLen = L; vA = iCa; vB = iCb;
}`;
const FRAG = /* glsl */ `precision highp float;
in vec2 vL; in float vLen; in vec4 vA, vB; out vec4 o; uniform float px, halo;
void main() {
  float x = clamp(vL.x, 0.0, vLen), h = vLen > 1e-3 ? x / vLen : 0.0; vec4 c = mix(vA, vB, h);
  float w = max(c.w * px, 0.55), d = length(vec2(vL.x - x, vL.y)) / w, k = min(1.0, c.w * px / 0.55);
  float g = exp(-d * d * 1.4) + halo * exp(-d * 0.85) * smoothstep(7.0, 3.0, d);
  o = vec4(c.rgb * g * k, g * k * min(1.6 * max(c.r, max(c.g, c.b)), 1.0));
}`;

export class GlowLines {
  geo = new THREE.InstancedBufferGeometry(); scene = new THREE.Scene(); mat: THREE.RawShaderMaterial; count = 0; gain = 1;
  private a: Float32Array; private b: Float32Array; private ca: Float32Array; private cb: Float32Array; private at: THREE.InstancedBufferAttribute[];
  private cam = new THREE.Camera(); private rt?: THREE.WebGLRenderTarget; private comp?: FSPass;
  constructor(public cap: number, o: { screen?: boolean; halo?: number; add?: boolean } = {}) {
    this.a = new Float32Array(cap * 3); this.b = new Float32Array(cap * 3); this.ca = new Float32Array(cap * 4); this.cb = new Float32Array(cap * 4);
    this.at = [new THREE.InstancedBufferAttribute(this.a, 3), new THREE.InstancedBufferAttribute(this.b, 3), new THREE.InstancedBufferAttribute(this.ca, 4), new THREE.InstancedBufferAttribute(this.cb, 4)];
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    ['iA', 'iB', 'iCa', 'iCb'].forEach((n, i) => { this.at[i]!.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, this.at[i]!); });
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { res: { value: new THREE.Vector2(FW, FH) }, screen: { value: o.screen ?? false }, oy: { value: 0 }, px: { value: 1 }, halo: { value: o.halo ?? 0.16 } },
      blending: THREE.CustomBlending, blendEquation: o.add ? THREE.AddEquation : THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  clear() { this.count = 0; return this; }
  seg(ax: number, ay: number, az: number, bx: number, by: number, bz: number, wa: number, wb: number, c: RGB, ia = 1, ib = ia) {
    if (this.count >= this.cap || (ia <= 0 && ib <= 0)) return; const i = this.count++; ia *= this.gain; ib *= this.gain;
    this.a.set([ax, ay, az], i * 3); this.b.set([bx, by, bz], i * 3);
    this.ca.set([c[0] * ia, c[1] * ia, c[2] * ia, wa], i * 4); this.cb.set([c[0] * ib, c[1] * ib, c[2] * ib, wb], i * 4);
  }
  /** Points with their own brightness k (default 1) and width factor w (default 1). */
  poly(pts: { x: number; y: number; z?: number; k?: number; w?: number }[], width: number, c: RGB, I = 1) {
    for (let i = 1; i < pts.length; i++) { const p = pts[i - 1]!, q = pts[i]!; this.seg(p.x, p.y, p.z ?? 0, q.x, q.y, q.z ?? 0, width * (p.w ?? 1), width * (q.w ?? 1), c, I * (p.k ?? 1), I * (q.k ?? 1)); }
  }
  /** Draw over `out`; `dark` lets the line dim what is right behind it, so it reads on bright ground. */
  render(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, camera?: THREE.Camera, o: { I?: number; dark?: number } = {}) {
    if (!this.count) return;
    this.rt ??= makeRT(FW, FH, { depthBuffer: false });
    this.comp ??= new FSPass('uniform sampler2D tex; uniform float I, dark; void main() { vec4 c = texture(tex, vUv); fragColor = vec4(c.rgb * I, clamp(c.a, 0.0, 1.0) * dark); }',
      { tex: { value: null }, I: { value: 1 }, dark: { value: 0 } }, { blending: THREE.CustomBlending, transparent: true });
    const cm = this.comp.mat; cm.blendSrc = THREE.OneFactor; cm.blendDst = THREE.OneMinusSrcAlphaFactor;
    for (const x of this.at) { x.needsUpdate = true; x.clearUpdateRanges(); x.addUpdateRange(0, this.count * x.itemSize); }
    this.geo.instanceCount = this.count;
    const u = this.mat.uniforms, s = rtScale(this.rt); u.px!.value = s; u.oy!.value = BAND_Y;
    clearRT(r, this.rt, [0, 0, 0], 0);
    r.setRenderTarget(this.rt); r.render(this.scene, camera ?? this.cam);
    this.comp.u.tex!.value = this.rt.texture; this.comp.u.I!.value = o.I ?? 1; this.comp.u.dark!.value = o.dark ?? 0;
    this.comp.render(r, out);
  }
}
