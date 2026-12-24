// Many stars as points of light in the 3D world: a gaussian core whose size grows a little with brightness, additive.
import * as THREE from 'three';
import { FW, FH, rtScale } from '../engine/gl';
import { clamp, hash } from '../engine/util';
import type { P3, RGB, View } from './_cam';
const VERT = /* glsl */ `precision highp float; in vec3 position; in vec4 iC; in float iK; in vec2 q; uniform mat4 vp; uniform vec2 res; uniform float px, I, near; out vec2 vq; out vec3 vc;
void main() { vec4 c = vp * vec4(position, 1.0); if (c.w <= near || iK <= 0.0) { gl_Position = vec4(2.0); return; }
  float b = iC.w * iK; float s = clamp(1.1 + 9.0 * b * (0.35 + 3.0 / (c.w + 1.5)), 1.1, 7.0) * max(px, 0.75);
  gl_Position = vec4(c.xy / c.w + q * s * 3.4 * 2.0 / (res * px), 0.0, 1.0); vq = q * 3.4; vc = iC.rgb * I * (0.35 + 9.0 * b); }`;
const FRAG = /* glsl */ `precision highp float; in vec2 vq; in vec3 vc; out vec4 o; void main() { float d = dot(vq, vq); vec3 c = vc * exp(-d * 1.25) + 0.05 * vc * exp(-d * 0.32); float w = exp(-d * 3.5) * max(vc.r, max(vc.g, vc.b)) * 0.5; o = vec4(c + w, 0.0); }`;
export class StarField {
  scene = new THREE.Scene(); cam = new THREE.Camera(); mat: THREE.RawShaderMaterial; private p: Float32Array; private c: Float32Array; private k: Float32Array; private at: THREE.InstancedBufferAttribute[]; private dirty = true;
  constructor(public n: number) {
    const g = new THREE.InstancedBufferGeometry(); this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.k = new Float32Array(n).fill(1); this.at = [new THREE.InstancedBufferAttribute(this.p, 3), new THREE.InstancedBufferAttribute(this.c, 4), new THREE.InstancedBufferAttribute(this.k, 1)];
    g.setAttribute('q', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); ['position', 'iC', 'iK'].forEach((a, i) => g.setAttribute(a, this.at[i]!)); g.instanceCount = n;
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { vp: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2(FW, FH) }, px: { value: 1 }, I: { value: 1 }, near: { value: 0.02 } } });
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  /** b: brightness, about 0..1. */
  set(i: number, x: number, y: number, z: number, b: number, c: RGB) { this.p.set([x, y, z], i * 3); this.c.set([c[0], c[1], c[2], b], i * 4); this.dirty = true; }
  draw(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, _t: number, k?: ((i: number) => number) | null, o: { I?: number } = {}) {
    if (k) { for (let i = 0; i < this.n; i++) this.k[i] = k(i); this.at[2]!.needsUpdate = true; } if (this.dirty) { this.at[0]!.needsUpdate = this.at[1]!.needsUpdate = true; this.dirty = false; }
    const u = this.mat.uniforms; (u.vp!.value as THREE.Matrix4).copy(v.vp); u.px!.value = rtScale(out); u.I!.value = o.I ?? 1; r.setRenderTarget(out); r.render(this.scene, this.cam);
  }
}
/** Fine dust near the camera: it makes every camera move visible. It fills a box of side S that goes with the camera's target, but each grain keeps its place in the world. */
export class Dust {
  f: StarField; constructor(public n = 800, private seed = 1) { this.f = new StarField(n); }
  draw(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, t: number, o: { S: number; vel?: P3; I?: number; col?: RGB }) {
    const S = o.S, c = v.c.tgt, e = v.c.pos, w = o.vel ?? { x: 0, y: 0, z: 0 }, C = o.col ?? [1, 0.82, 0.64], m = (q: number, v0: number, mid: number) => { const x = q * S + v0 * t - (mid - S / 2); return (((x % S) + S) % S) + mid - S / 2; }, ed = (x: number, mid: number) => clamp((0.5 - Math.abs(x - mid) / S) * 8);
    for (let i = 0; i < this.n; i++) { const x = m(hash(i, 31, this.seed), w.x, c.x), y = m(hash(i, 32, this.seed), w.y, c.y), z = m(hash(i, 33, this.seed), w.z, c.z), d = Math.hypot(x - e.x, y - e.y, z - e.z) / S; this.f.set(i, x, y, z, (0.010 + 0.05 * hash(i, 34, this.seed) ** 6) * ed(x, c.x) * ed(y, c.y) * ed(z, c.z) * clamp((d - 0.05) * 14), C); }
    this.f.draw(r, out, v, t, null, { I: o.I ?? 1 });
  }
}
