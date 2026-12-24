// Simulation volumes: a time sequence of 3D textures, streamed from disk frame by frame, and a ray marcher for them.
import * as THREE from 'three';
import { FSPass } from '../engine/gl';
import { clamp } from '../engine/util';
import { CAM_GLSL, BB_GLSL, bbTexture, camUniforms, type View } from './_cam';

export interface SimMeta { dims: [number, number, number]; channels: number; frames: number[]; range?: [number, number]; L: number }
/** A run of assets/sim/<name>. Call want(k) from Scene.prepare; bind(k) gives the two frames around k and the blend. */
export class VolSeq {
  meta!: SimMeta; ready: Promise<void>; private tex = new Map<number, THREE.Data3DTexture>(); private loading = new Map<number, Promise<void>>();
  constructor(public name: string, private keep = 4, private mip = false) { this.ready = fetch(`/assets/sim/${name}/meta.json`).then((r) => r.json()).then((m) => { this.meta = m; }); }
  get n() { return this.meta.frames.length; }
  private load(i: number): Promise<void> {
    if (this.tex.has(i)) return Promise.resolve(); let p = this.loading.get(i); if (p) return p;
    p = fetch(`/assets/sim/${this.name}/f_${String(i).padStart(3, '0')}.bin`).then((r) => r.arrayBuffer()).then((b) => {
      const [x, y, z] = this.meta.dims, t = new THREE.Data3DTexture(new Uint8Array(b), x, y, z); t.format = this.meta.channels === 1 ? THREE.RedFormat : this.meta.channels === 2 ? THREE.RGFormat : THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
      t.minFilter = this.mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = this.mip; t.unpackAlignment = 1; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
      this.tex.set(i, t); this.loading.delete(i);
      if (this.tex.size > this.keep) { const far = [...this.tex.keys()].sort((a, c) => Math.abs(c - i) - Math.abs(a - i))[0]!; this.tex.get(far)!.dispose(); this.tex.delete(far); }
    });
    this.loading.set(i, p); return p;
  }
  /** Load what frame position k (0 … n-1) needs. */
  async want(k: number) { await this.ready; const i = Math.floor(clamp(k, 0, this.n - 1)); await Promise.all([this.load(i), this.load(Math.min(i + 1, this.n - 1))]); }
  bind(u: Record<string, THREE.IUniform>, k: number, a = 'uV0', b = 'uV1', m = 'uVk') {
    k = clamp(k, 0, this.n - 1); const i = Math.floor(k), j = Math.min(i + 1, this.n - 1), near = (q: number) => this.tex.get(q) ?? [...this.tex.entries()].sort((x, y) => Math.abs(x[0] - q) - Math.abs(y[0] - q))[0]?.[1] ?? null;
    u[a]!.value = near(i); u[b]!.value = near(j); u[m]!.value = k - i; return !!u[a]!.value;
  }
  free() { for (const t of this.tex.values()) t.dispose(); this.tex.clear(); }
}
/** GLSL for a pass over a volume in a box of half-size uB centred on the origin: vol(p, lod) blends the two frames; box() clips a ray. */
export const VOL_GLSL = /* glsl */ `precision highp sampler3D;
uniform sampler3D uV0, uV1; uniform float uVk, uB;
vec4 vol(vec3 p) { vec3 q = p / (2.0 * uB) + 0.5; return mix(texture(uV0, q), texture(uV1, q), uVk); }
vec4 volL(vec3 p, float l) { vec3 q = p / (2.0 * uB) + 0.5; return mix(textureLod(uV0, q, l), textureLod(uV1, q, l), uVk); }
vec2 box(vec3 ro, vec3 rd, float b) { vec3 i = 1.0 / rd, a = (-b - ro) * i, c = (b - ro) * i, lo = min(a, c), hi = max(a, c); return vec2(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z)); }
vec2 ball(vec3 ro, vec3 rd, float r) { float b = dot(ro, rd), h = b * b - dot(ro, ro) + r * r; if (h < 0.0) return vec2(1.0, -1.0); h = sqrt(h); return vec2(-b - h, -b + h); }
float dither() { return hash12(gl_FragCoord.xy + fract(uT * 61.8) * 289.0); }`;
/** A volume pass: `body` is GLSL with void main() writing premultiplied colour and coverage (over what is behind). */
export function volPass(body: string, extra: Record<string, THREE.IUniform> = {}, o: { add?: boolean; opaque?: boolean } = {}) {
  const p = new FSPass(`${CAM_GLSL}${BB_GLSL}${VOL_GLSL}\n${body}`, { ...camUniforms(), uBB: { value: bbTexture() }, uV0: { value: null }, uV1: { value: null }, uVk: { value: 0 }, uB: { value: 1 }, ...extra }, { transparent: !o.opaque, blending: o.opaque ? THREE.NoBlending : THREE.CustomBlending });
  if (!o.opaque) { p.mat.blendSrc = THREE.OneFactor; p.mat.blendDst = o.add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; } return p;
}
export function drawVol(p: FSPass, r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, t: number, set: Record<string, number> = {}) { v.uniforms(p.u); p.u.uT!.value = t; for (const k in set) p.u[k]!.value = set[k]; p.render(r, out); }
