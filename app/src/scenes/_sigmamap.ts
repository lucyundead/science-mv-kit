// Surface-density movies from the gravity N-body runs (sim/run_v4_maps.py, SGM1 files) played as a flat disc in the
// shared 3D world. All frames live in one R8 array texture; each video frame blends the two snapshots around the
// requested simulation time (dt = 4–9 Myr, so the inner disc turns < 15° between them and the blend reads as motion).
// The plane is the simulation's (x, y) plane with z = north Galactic pole up, mapped like _nbody.ts:
// world (x, y, z) = (x_sim, z_sim, −y_sim). Seen from +y with −z up on screen, a clockwise disc turns clockwise.
//   mode 0  log Σ  → a galaxy in natural colours (blue-white outer disc, warm old bulge/bar)
//   mode 1  ΔΣ/Σ₀  → arms gold, inter-arm gaps blue (optionally lit by a second log Σ map)
//   mode 2  ΔΣ/Σ_halo (dark-halo wake) → ice / indigo
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { clamp } from '../engine/util';
import type { P3, View } from './_world';

export interface Sgm1 { nf: number; w: number; h: number; half: number; vmin: number; vmax: number; times: Float32Array; tex: THREE.DataArrayTexture }

const cache = new Map<string, Promise<Sgm1>>();
export function loadSgm1(url: string): Promise<Sgm1> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }).then((buf) => {
      const dv = new DataView(buf);
      const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
      if (magic !== 'SGM1') throw new Error(`${url}: not SGM1`);
      const nf = dv.getUint32(4, true), w = dv.getUint32(8, true), h = dv.getUint32(12, true);
      const half = dv.getFloat32(20, true), vmin = dv.getFloat32(24, true), vmax = dv.getFloat32(28, true);
      const times = new Float32Array(buf.slice(40, 40 + nf * 4));
      const data = new Uint8Array(buf, 40 + nf * 4, nf * w * h);
      const tex = new THREE.DataArrayTexture(data, w, h, nf);
      tex.format = THREE.RedFormat; tex.type = THREE.UnsignedByteType;
      tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
      tex.unpackAlignment = 1; tex.needsUpdate = true;
      return { nf, w, h, half, vmin, vmax, times, tex };
    });
    cache.set(url, p);
  }
  return p;
}

const VERT = /* glsl */ `
in vec3 position; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;

const FRAG = /* glsl */ `
precision highp sampler2DArray;
in vec2 vUv;
uniform sampler2DArray uA, uB, uArms;
uniform float uA0, uA1, uU, uB0, uB1, uUB, uHasB, uMode, uI, uGamma, uEdge, uLo, uHi, uRot, uArmOn, uC0, uC1, uUC;
uniform vec3 uArmCol[4];
// colour of a tracked arm (nearest-sampled label 1..4, 0 = none) and whether there is one
vec4 armAt(float k, vec2 p) {
  float id = floor(texture(uArms, vec3(p, k)).r * 255.0 + 0.5);
  if (id < 0.5) return vec4(0.0);
  return vec4(uArmCol[int(clamp(id, 1.0, 4.0)) - 1], 1.0);
}
float tap(sampler2DArray s, float k0, float k1, float u, vec2 p) {
  return mix(texture(s, vec3(p, k0)).r, texture(s, vec3(p, k1)).r, u);
}
void main() {
  // optional in-plane rotation of the map (e.g. turn a co-rotating bar back to the inertial frame)
  vec2 q = vUv - 0.5;
  float cr = cos(uRot), sr = sin(uRot);
  vec2 p = vec2(cr * q.x + sr * q.y, -sr * q.x + cr * q.y) + 0.5;
  float r = length(q) * 2.0;
  float edge = smoothstep(1.0, uEdge, r);
  if (edge <= 0.0 || p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) discard;
  float a = tap(uA, uA0, uA1, uU, p);
  vec3 col;
  if (uMode < 0.5) {
    // log Sigma -> light. lo/hi pick the window of the 0..1 log range; gamma shapes it.
    float L = clamp((a - uLo) / (uHi - uLo), 0.0, 1.0);
    float I = pow(L, uGamma);
    vec3 outer = vec3(0.50, 0.66, 1.00);             // young blue-white outer disc
    vec3 mid = vec3(1.00, 0.93, 0.82);               // bone
    vec3 core = vec3(1.00, 0.70, 0.36);              // old warm bulge / bar
    col = mix(outer, mid, smoothstep(0.25, 0.62, L));
    col = mix(col, core, smoothstep(0.72, 0.95, L));
    col *= I * 1.6;
  } else if (uMode < 1.5) {
    // Delta Sigma / Sigma0 stored in [-0.6, 0.6] -> d in [-1, 1]
    float d = a * 2.0 - 1.0;
    float lum = 0.55;
    if (uHasB > 0.5) lum = pow(clamp((tap(uB, uB0, uB1, uUB, p) - uLo) / (uHi - uLo), 0.0, 1.0), uGamma);
    vec3 arm = vec3(1.00, 0.80, 0.42), gap = vec3(0.16, 0.30, 0.70);
    col = mix(gap * 0.5, arm * 1.25, smoothstep(-0.45, 0.55, d)) * (0.25 + 1.3 * lum) * (0.35 + 0.65 * smoothstep(-0.6, 0.6, d));
    if (uArmOn > 0.001) {
      // tracked arms (tools/track_arms.py) in their own colours; every other ripple in grey
      vec4 A = mix(armAt(uC0, p), armAt(uC1, p), uUC);
      float wv = smoothstep(0.02, 0.22, d);
      vec3 grey = vec3(0.62, 0.60, 0.57) * smoothstep(-0.45, 0.55, d) * (0.25 + 1.3 * lum) * (0.35 + 0.65 * smoothstep(-0.6, 0.6, d));
      vec3 tinted = mix(grey, A.rgb * 1.5 * (0.35 + 1.1 * lum) * (0.5 + 0.5 * wv), A.a * wv);
      col = mix(col, tinted, uArmOn);
    }
  } else {
    // dark-halo wake: stored [-0.30, 0.45] -> overdensity ice, underdensity dark
    float d = mix(-0.30, 0.45, a);
    col = vec3(0.30, 0.55, 1.00) * smoothstep(0.0, 0.32, d) * 1.6 + vec3(0.10, 0.10, 0.35) * smoothstep(0.0, -0.25, d) * 0.35
        + vec3(0.06, 0.08, 0.20) * 0.35;
  }
  fragColor = vec4(col * edge * uI, 1.0);
}`;

export interface SigmaOpts {
  center?: P3; scale?: number; yaw?: number; tilt?: number; I?: number; gamma?: number; edge?: number;
  lo?: number; hi?: number; rot?: number; mode?: number;
  /** mode 1 with an arms map: 0..1 fade of the tracked-arm colours, and the four arm colours (linear RGB). */
  arms?: number; armCol?: readonly (readonly [number, number, number])[];
  /** sech² scale height (world units): the map is drawn as 11 stacked layers, so a tilted view shows a 3D disc. */
  thick?: number;
}

/** One SGM1 movie (and optionally a second log Σ movie on the same times for lighting a ΔΣ/Σ₀ map). */
export class SigmaMap {
  scene = new THREE.Scene();
  mat: THREE.RawShaderMaterial;
  mesh: THREE.Mesh;
  a: Sgm1 | null = null;
  b: Sgm1 | null = null;
  c: Sgm1 | null = null;
  ready: Promise<void>;
  /** armsUrl: an SGM1 of arm labels on the same times (tools/track_arms.py), sampled nearest. */
  constructor(url: string, lightUrl?: string, armsUrl?: string) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: {
        uA: { value: null }, uB: { value: null }, uA0: { value: 0 }, uA1: { value: 0 }, uU: { value: 0 },
        uB0: { value: 0 }, uB1: { value: 0 }, uUB: { value: 0 }, uHasB: { value: 0 }, uMode: { value: 0 }, uI: { value: 1 },
        uGamma: { value: 1.4 }, uEdge: { value: 0.9 }, uLo: { value: 0.12 }, uHi: { value: 1.0 }, uRot: { value: 0 },
        uArms: { value: null }, uArmOn: { value: 0 }, uC0: { value: 0 }, uC1: { value: 0 }, uUC: { value: 0 },
        uArmCol: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
      },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2); // uv.u = x_sim, uv.v = y_sim (world z = −y_sim)
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    const opt = (u?: string) => (u ? loadSgm1(u) : Promise.resolve(null));
    this.ready = Promise.all([loadSgm1(url), opt(lightUrl), opt(armsUrl)]).then(([a, b, c]) => {
      this.a = a; this.b = b; this.c = c;
      if (c) { c.tex.minFilter = c.tex.magFilter = THREE.NearestFilter; c.tex.needsUpdate = true; }
      this.mat.uniforms.uA!.value = a.tex;
      this.mat.uniforms.uB!.value = (b ?? a).tex;
      this.mat.uniforms.uArms!.value = (c ?? a).tex;
      this.mat.uniforms.uHasB!.value = b ? 1 : 0;
    });
  }
  get tStart() { return this.a ? this.a.times[0]! : 0; }
  get tEnd() { return this.a ? this.a.times[this.a.nf - 1]! : 1; }
  /** Half-width of the map in kpc. */
  get half() { return this.a?.half ?? 16; }

  /** The two frames around simulation time t (Gyr) and the blend between them. */
  static at(m: Sgm1, t: number): [number, number, number] {
    const T = m.times, n = m.nf;
    if (t <= T[0]!) return [0, 0, 0];
    if (t >= T[n - 1]!) return [n - 1, n - 1, 0];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid]! <= t) lo = mid; else hi = mid; }
    return [lo, hi, clamp((t - T[lo]!) / Math.max(T[hi]! - T[lo]!, 1e-9), 0, 1)];
  }

  /** Draw at simulation time simGyr; 1 world unit = `scale` kpc⁻¹ (scale 1: world units are kpc). */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, simGyr: number, o: SigmaOpts = {}) {
    if (!this.a || (o.I ?? 1) <= 0.002) return;
    const u = this.mat.uniforms;
    const [a0, a1, ua] = SigmaMap.at(this.a, simGyr);
    u.uA0!.value = a0; u.uA1!.value = a1; u.uU!.value = ua;
    if (this.b) { const [b0, b1, ub] = SigmaMap.at(this.b, simGyr); u.uB0!.value = b0; u.uB1!.value = b1; u.uUB!.value = ub; }
    u.uArmOn!.value = this.c ? o.arms ?? 0 : 0;
    if (this.c) {
      const [c0, c1, uc] = SigmaMap.at(this.c, simGyr); u.uC0!.value = c0; u.uC1!.value = c1; u.uUC!.value = uc;
      (o.armCol ?? []).forEach((rgb, i) => (u.uArmCol!.value as THREE.Vector3[])[i]!.set(rgb[0], rgb[1], rgb[2]));
    }
    u.uMode!.value = o.mode ?? 0; u.uI!.value = o.I ?? 1; u.uGamma!.value = o.gamma ?? 1.4;
    u.uEdge!.value = o.edge ?? 0.9; u.uLo!.value = o.lo ?? 0.12; u.uHi!.value = o.hi ?? 1.0; u.uRot!.value = o.rot ?? 0;
    const c = o.center ?? { x: 0, y: 0, z: 0 };
    const S = 2 * this.a.half * (o.scale ?? 1);
    this.mesh.rotation.set(o.tilt ?? 0, o.yaw ?? 0, 0);
    this.mesh.scale.set(S, 1, S);
    renderer.setRenderTarget(out);
    const h = o.thick ?? 0, I = o.I ?? 1;
    // additive layers with sech² weights summing to 1: face-on it looks the same as one plane
    const ks = h > 0 ? [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] : [0];
    const wt = ks.map((k) => 1 / Math.cosh(k * 0.5) ** 2), sw = wt.reduce((a, b) => a + b, 0);
    ks.forEach((k, i) => {
      this.mesh.position.set(c.x, c.y + k * 0.5 * h, c.z);
      u.uI!.value = (I * wt[i]!) / sw;
      renderer.render(this.scene, view.cam);
    });
  }
}
