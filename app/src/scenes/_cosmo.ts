// Verse 1, lines 1–2: where the spin and the disc came from.
// CosmicWeb: the Zel'dovich (1970) web from tools/make_web.py (64³ particles, x = q + D ψ). The shader grows it by
//   raising the growth factor D; particles that start inside the protogalaxy (|q| < R_p, rolled to the centre) are
//   gold, the rest of the web ice. Tidal-torque theory (Peebles 1969): the neighbours' tidal field acting on the
//   protogalaxy's misaligned shape gives it its spin.
// GasDisc: the gas inside the halo, hot at first (puffy, warm), cools and settles into a thin rotating disc with the
//   angular momentum it was given (Fall & Efstathiou 1980). A parametric picture, not a simulation: radius shrinks
//   at fixed specific angular momentum j, so Ω = j / R² spins up as it settles; the height falls to a thin layer.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { SCALE } from '../engine/gl';
import type { P3, View } from './_world';

export interface WebMeta { n: number; box: number; proto_radius: number; neighbours: { q: number[]; psi: number[] }[] }

const WEB_VERT = /* glsl */ `
in vec3 aPsi; in float aIdx;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uD, uN, uBox, uProtoR, uScale, uSize, uSpin, uPull;
out float vProto, vFade;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float iz = mod(aIdx, uN), iy = mod(floor(aIdx / uN), uN), ix = floor(aIdx / (uN * uN));
  vec3 jit = vec3(h1(aIdx), h1(aIdx + 0.37), h1(aIdx + 0.71));   // hide the Lagrangian grid
  vec3 q = (vec3(ix, iy, iz) + jit) * (uBox / uN) - 0.5 * uBox;
  vec3 x = q + uD * aPsi;
  float lq = length(q);
  vProto = 1.0 - smoothstep(uProtoR * 0.85, uProtoR * 1.1, lq);
  // the protogalaxy's own matter turns about the spin axis (y) as the torque acts, and is pulled together
  float a = uSpin * vProto * (1.2 - 0.6 * lq / uProtoR);
  float c = cos(a), s = sin(a);
  x.xz = mat2(c, -s, s, c) * x.xz;
  x = mix(x, x * 0.55, uPull * vProto);
  vFade = 1.0 - smoothstep(8.5, 11.5, length(x));
  vec4 mv = viewMatrix * modelMatrix * vec4(x, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uScale / max(-mv.z, 0.5), 1.0 * uScale, 6.0 * uScale);
}`;
const WEB_FRAG = /* glsl */ `
in float vProto, vFade;
uniform float uI, uProtoI;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  vec3 col = mix(vec3(0.42, 0.62, 1.0), vec3(1.0, 0.74, 0.36) * (1.0 + uProtoI), vProto * uProtoI);
  fragColor = vec4(col * exp(-r2 * 3.0) * vFade * uI, 1.0);
}`;

export class CosmicWeb {
  scene = new THREE.Scene();
  mat: THREE.RawShaderMaterial;
  meta: WebMeta | null = null;
  psi: Float32Array | null = null;
  ready: Promise<void>;
  constructor() {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${WEB_VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${WEB_FRAG}`,
      uniforms: {
        uD: { value: 1 }, uN: { value: 64 }, uBox: { value: 24 }, uProtoR: { value: 3.2 }, uScale: { value: SCALE },
        uSize: { value: 60 }, uSpin: { value: 0 }, uPull: { value: 0 }, uI: { value: 1 }, uProtoI: { value: 0 },
      },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.ready = Promise.all([
      fetch('/assets/sim/web64.bin').then((r) => r.arrayBuffer()),
      fetch('/assets/sim/web64.json').then((r) => r.json() as Promise<WebMeta>),
    ]).then(([buf, meta]) => {
      this.meta = meta;
      const dv = new DataView(buf);
      const n = dv.getUint32(4, true), box = dv.getFloat32(8, true), N = n * n * n;
      const h = new Uint16Array(buf, 12, N * 3);
      const psi = new Float32Array(N * 3);
      for (let i = 0; i < N * 3; i++) psi[i] = THREE.DataUtils.fromHalfFloat(h[i]!);
      this.psi = psi;
      const idx = new Float32Array(N);
      for (let i = 0; i < N; i++) idx[i] = i;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(psi, 3));
      geo.setAttribute('aPsi', new THREE.BufferAttribute(psi, 3));
      geo.setAttribute('aIdx', new THREE.BufferAttribute(idx, 1));
      const pts = new THREE.Points(geo, this.mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      const u = this.mat.uniforms;
      u.uN!.value = n; u.uBox!.value = box; u.uProtoR!.value = meta.proto_radius;
    });
  }
  /** Where a neighbour peak sits at growth factor D (world, relative to the web's centre). */
  neighbour(i: number, D: number): P3 | null {
    const nb = this.meta?.neighbours[i];
    if (!nb) return null;
    return { x: nb.q[0]! + D * nb.psi[0]!, y: nb.q[1]! + D * nb.psi[1]!, z: nb.q[2]! + D * nb.psi[2]! };
  }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, o: { D: number; I?: number; proto?: number; spin?: number; pull?: number; c?: P3; scale?: number }) {
    if (!this.meta || (o.I ?? 1) <= 0.002) return;
    const u = this.mat.uniforms;
    u.uD!.value = o.D; u.uI!.value = o.I ?? 1; u.uProtoI!.value = o.proto ?? 0; u.uSpin!.value = o.spin ?? 0; u.uPull!.value = o.pull ?? 0;
    const c = o.c ?? { x: 0, y: 0, z: 0 }, s = o.scale ?? 1;
    this.scene.position.set(c.x, c.y, c.z); this.scene.scale.set(s, s, s); this.scene.updateMatrixWorld(true);
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
}

const GAS_VERT = /* glsl */ `
in vec4 aP;   // R_final (exp disc), theta0, cos(inclination) of the initial cloud position, seed
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uS, uTime, uScale, uSize, uR0;
out float vHot, vSeed;
void main() {
  float Rf = aP.x, th0 = aP.y, ci = aP.z, sd = aP.w;
  // the initial hot, puffy cloud: radius ~ uR0 on a sphere-ish shell; then it settles to (Rf, 0)
  float si = sqrt(max(1.0 - ci * ci, 0.0));
  float r0 = uR0 * (0.35 + 0.65 * fract(sd * 7.13));
  float s = uS;
  float R = mix(r0 * si + 0.15, Rf, smoothstep(0.0, 1.0, s));
  float z = mix(r0 * ci, (fract(sd * 3.7) - 0.5) * 0.06 * (1.0 + Rf * 0.25), smoothstep(0.0, 0.85, s));
  // fixed specific angular momentum j ~ R_f v: Omega = j / R^2 (spins up as it settles)
  float vRot = 1.15 * Rf / sqrt(Rf * Rf + 0.6);
  float om = vRot * Rf / max(R * R, 0.05) * 0.55;
  float th = th0 - om * uTime;                      // clockwise seen from +y
  vec3 x = vec3(R * cos(th), z, R * sin(th));
  vHot = 1.0 - s; vSeed = sd;
  vec4 mv = viewMatrix * modelMatrix * vec4(x, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uScale / max(-mv.z, 0.5), 1.0 * uScale, 8.0 * uScale);
}`;
const GAS_FRAG = /* glsl */ `
in float vHot, vSeed;
uniform float uI;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  // hot gas glows warm and diffuse; cool settled gas is blue-white
  vec3 hot = vec3(1.0, 0.45, 0.18), cool = mix(vec3(0.55, 0.72, 1.0), vec3(1.0, 0.95, 0.88), step(0.8, vSeed));
  vec3 col = mix(cool, hot, smoothstep(0.2, 0.9, vHot));
  fragColor = vec4(col * exp(-r2 * 3.0) * uI * mix(1.0, 0.55, vHot), 1.0);
}`;

export class GasDisc {
  scene = new THREE.Scene();
  mat: THREE.RawShaderMaterial;
  constructor(n = 70000, seed = 11) {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // exponential disc radius (R_d = 1): R = -ln(u1 u2) (gamma(2) sampling), capped
      const R = Math.min(-Math.log(Math.max(rnd() * rnd(), 1e-6)) * 0.9, 6.5);
      a[i * 4] = R; a[i * 4 + 1] = rnd() * Math.PI * 2; a[i * 4 + 2] = rnd() * 2 - 1; a[i * 4 + 3] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aP', new THREE.BufferAttribute(a, 4));
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${GAS_VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${GAS_FRAG}`,
      uniforms: { uS: { value: 0 }, uTime: { value: 0 }, uScale: { value: SCALE }, uSize: { value: 30 }, uR0: { value: 4 }, uI: { value: 1 } },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, this.mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
  }
  /** settle 0 (hot cloud) → 1 (thin disc); time drives the rotation. */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, o: { settle: number; time: number; I?: number; c?: P3; scale?: number; r0?: number }) {
    if ((o.I ?? 1) <= 0.002) return;
    const u = this.mat.uniforms;
    u.uS!.value = o.settle; u.uTime!.value = o.time; u.uI!.value = o.I ?? 1; u.uR0!.value = o.r0 ?? 4;
    const c = o.c ?? { x: 0, y: 0, z: 0 }, sc = o.scale ?? 1;
    this.scene.position.set(c.x, c.y, c.z); this.scene.scale.set(sc, sc, sc); this.scene.updateMatrixWorld(true);
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
}

const DOT_VERT = /* glsl */ `
in vec3 aCol; in float aSize;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uScale;
out vec3 vCol;
void main() {
  vCol = aCol;
  vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale;
}`;
const DOT_FRAG = /* glsl */ `
in vec3 vCol;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  fragColor = vec4(vCol * (exp(-r2 * 6.0) + 0.6 * exp(-r2 * 30.0)), 1.0);
}`;

/** Round glowing dots (stars) set from the CPU each frame: add(p, px, rgb) then draw. */
export class Dots {
  scene = new THREE.Scene();
  geo = new THREE.BufferGeometry();
  pos: Float32Array; col: Float32Array; size: Float32Array;
  n = 0;
  constructor(public cap = 20000) {
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3); this.size = new Float32Array(cap);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    const mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\nin vec3 position;\n${DOT_VERT}`,
      fragmentShader: `precision highp float;\nout vec4 fragColor;\n${DOT_FRAG}`,
      uniforms: { uScale: { value: SCALE } },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(this.geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
  }
  clear() { this.n = 0; }
  add(p: P3, px: number, rgb: readonly number[], a = 1) {
    if (this.n >= this.cap || a <= 0.002) return;
    const i = this.n++;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.col[i * 3] = rgb[0]! * a; this.col[i * 3 + 1] = rgb[1]! * a; this.col[i * 3 + 2] = rgb[2]! * a;
    this.size[i] = px;
  }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View) {
    if (!this.n) return;
    for (const k of ['position', 'aCol', 'aSize']) (this.geo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
    this.geo.setDrawRange(0, this.n);
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
}

/** The dark halo, drawn the way simulations show dark matter (a smooth glow with clumps), not as star-like points.
 *  - Smooth part: an NFW profile (scale radius rs ≈ 16 kpc, Bovy 2015; McMillan 2017), ray-marched as a soft glow out to
 *    rMax. A faint noise texture rides on it and turns with the halo's small net rotation: mean streaming about
 *    0.1 v_c (spin parameter λ ≈ 0.035, Bullock et al. 2001), so the outer halo turns slower than the inner.
 *  - Subhalos: ~150 clumps (Aquarius / Via Lactea: hundreds above 1e8 Msun; Springel+08, Diemand+08), mass function
 *    dN/dM ∝ M^-1.9, each on a circular orbit at v_c = 200 km/s about a random plane, planes tilted towards the disc's
 *    sense of rotation so the set has a net spin (orbits are really eccentric: a simplification).
 *  Time is in Myr (tMyr); the disc turns clockwise seen from +y, so prograde = angular momentum along −y. */
const HALO_FRAG = /* glsl */ `
in vec2 vUv;
uniform mat4 uInvVP;
uniform vec3 uC;
uniform float uI, uRs, uRmax, uT;
float nfw(float r) { float x = max(r, 1.5) / uRs; return 1.0 / (x * (1.0 + x) * (1.0 + x)); }
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 pN = uInvVP * vec4(ndc, -1.0, 1.0); pN /= pN.w;
  vec4 pF = uInvVP * vec4(ndc, 1.0, 1.0); pF /= pF.w;
  vec3 ro = pN.xyz - uC, rd = normalize(pF.xyz - pN.xyz);
  float b = dot(ro, rd), cc = dot(ro, ro) - uRmax * uRmax, h = b * b - cc;
  if (h <= 0.0) discard;
  h = sqrt(h);
  float t0 = max(-b - h, 0.0), t1 = -b + h;
  if (t1 <= t0) discard;
  const int N = 72;
  float ds = (t1 - t0) / float(N);
  float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 col = vec3(0.0);
  for (int i = 0; i < N; i++) {
    vec3 p = ro + rd * (t0 + ds * (float(i) + jit));
    float r = length(p);
    // differential net rotation: 0.1 v_c / r, v_c = 200 km/s (rad per Myr = km/s/kpc * 1.0227e-3)
    float a = uT * 0.1 * 200.0 / (r + 6.0) * 1.0227e-3;
    float ca = cos(a), sa = sin(a);
    vec3 q = vec3(p.x * ca + p.z * sa, p.y, p.z * ca - p.x * sa);
    float n = fbm(q / 26.0, 3);
    float rho = pow(nfw(r), 0.55) * (0.62 + 0.75 * max(n, -0.4)) * smoothstep(uRmax, uRmax * 0.55, r);
    col += rho * mix(vec3(0.16, 0.10, 0.42), vec3(0.42, 0.34, 0.95), smoothstep(-0.1, 0.5, n));
  }
  col *= ds * 0.016 * uI;
  fragColor = vec4(col / (1.0 + col), 1.0);
}`;

export class DarkHalo {
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  mat: THREE.RawShaderMaterial;
  invVP = new THREE.Matrix4();
  subs: { r: number; e1: number[]; e2: number[]; ph: number; w: number; m: number }[] = [];
  dots = new Dots(400);
  constructor(public rs = 16, public rMax = 200, seed = 23) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\nin vec3 position;\nout vec2 vUv;\nvoid main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `precision highp float;\nout vec4 fragColor;\n${GLSL_COMMON}\n${HALO_FRAG}`,
      uniforms: { uInvVP: { value: this.invVP }, uC: { value: new THREE.Vector3() }, uI: { value: 1 }, uRs: { value: rs }, uRmax: { value: rMax }, uT: { value: 0 } },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 150; i++) {
      // radius: subhalos avoid the centre (tidal stripping), r ∝ roughly uniform in log 20..rMax
      const r = 20 * Math.pow(rMax / 20, Math.pow(rnd(), 0.8));
      // orbit normal: random, tilted towards −y (prograde with the disc) for a modest net spin
      let nx = rnd() * 2 - 1, ny = rnd() * 2 - 1 - 0.7, nz = rnd() * 2 - 1;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      // e1 ⟂ n, e2 = n × e1 (so motion e1 → e2 is right-handed about n)
      let ax = 0, ay = 1, az = 0; if (Math.abs(ny) > 0.9) { ax = 1; ay = 0; }
      let e1 = [ay * nz - az * ny, az * nx - ax * nz, ax * ny - ay * nx];
      const l1 = Math.hypot(e1[0]!, e1[1]!, e1[2]!); e1 = e1.map((v) => v / l1);
      const e2 = [ny * e1[2]! - nz * e1[1]!, nz * e1[0]! - nx * e1[2]!, nx * e1[1]! - ny * e1[0]!];
      const m = Math.pow(1 - rnd() * 0.999, -1 / 0.9);     // dN/dM ∝ M^-1.9 above M_min (relative mass, 1..1000)
      this.subs.push({ r, e1, e2, ph: rnd() * Math.PI * 2, w: (200 / r) * 1.0227e-3, m });
    }
  }
  /** Draw centred at c; tMyr sets the halo's turn and the subhalos' orbital phases. */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, o: { I?: number; tMyr?: number; c?: P3; sub?: number } = {}) {
    const I = o.I ?? 1;
    if (I <= 0.002) return;
    const c = o.c ?? { x: 0, y: 0, z: 0 }, T = o.tMyr ?? 0;
    this.invVP.copy(view.vp).invert();
    const u = this.mat.uniforms;
    (u.uC!.value as THREE.Vector3).set(c.x, c.y, c.z); u.uI!.value = I; u.uT!.value = T;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, this.cam);
    const kS = I * (o.sub ?? 1);
    if (kS <= 0.002) return;
    this.dots.clear();
    for (const h of this.subs) {
      const ph = h.ph + h.w * T, ca = Math.cos(ph), sa = Math.sin(ph);
      const p = { x: c.x + h.r * (h.e1[0]! * ca + h.e2[0]! * sa), y: c.y + h.r * (h.e1[1]! * ca + h.e2[1]! * sa), z: c.z + h.r * (h.e1[2]! * ca + h.e2[2]! * sa) };
      const q = view.proj(p);
      if (!q) continue;
      // tidal radius ∝ m^(1/3): a ~1e9 Msun subhalo is a few kpc across
      const px = Math.min(70, Math.max(5, q.s * 1.6 * Math.cbrt(h.m)));
      this.dots.add(p, px, [0.42, 0.34, 1.0], kS * (0.10 + 0.05 * Math.log10(h.m)));
    }
    this.dots.draw(renderer, out, view);
  }
}

// GasFlow: the user's AREPO model of NGC 1512 (gas in a fixed bar potential, Omega_p = -21.96 km/s/kpc), in the frame
// turning with the bar, bar along +x (tools/make_ngc1512.py). Cloud: up to 200k gas cells (60k in the ring run), brightness by log density (the
// dust-lane shocks on the bar's leading edges and the nuclear ring are the densest). Tracers: streamlines of the
// time-averaged bar-frame velocity field (steady flow, so they are the gas paths), 1.5 Myr per step.
// World = (x_sim, z_sim, -y_sim), kpc. Gas turns clockwise seen from +y (L_z < 0 in the run).
const FLOW_VERT = /* glsl */ `
in vec2 aQ;   // log rho, log u in 0..1
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uScale, uSize;
out float vRho;
void main() {
  vRho = aQ.x;
  vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uScale * (1.25 - 0.6 * aQ.x) / max(-mv.z, 0.5), 1.0 * uScale, 7.0 * uScale);
}`;
const FLOW_FRAG = /* glsl */ `
in float vRho;
uniform float uI;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  // diffuse gas faint ice-blue; shocked dense gas (dust lanes, nuclear ring) bright warm white
  vec3 col = mix(vec3(0.30, 0.48, 1.0) * 0.55, vec3(1.0, 0.86, 0.70) * (1.6 - 0.7 * smoothstep(0.9, 1.0, vRho)), smoothstep(0.35, 0.85, vRho));
  fragColor = vec4(col * exp(-r2 * 3.0) * uI, 1.0);
}`;

export interface FlowMeta { omega_p_kms_kpc: number; dt_Myr: number; steps: number; inflow_tracers: number }

export class GasFlow {
  scene = new THREE.Scene();
  mat: THREE.RawShaderMaterial;
  meta: FlowMeta | null = null;
  paths: Float32Array | null = null;   // (M, K, 2) bar-frame x, y [kpc]
  inflow: boolean[] = [];
  m = 0; k = 0;
  ready: Promise<void>;
  constructor() {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\nin vec3 position;\n${FLOW_VERT}`,
      fragmentShader: `precision highp float;\nout vec4 fragColor;\n${FLOW_FRAG}`,
      uniforms: { uScale: { value: SCALE }, uSize: { value: 26 }, uI: { value: 1 } },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.ready = Promise.all([
      fetch('/assets/sim/ngc1512_flow.bin').then((r) => r.arrayBuffer()),
      fetch('/assets/sim/ngc1512_flow.json').then((r) => r.json() as Promise<FlowMeta>),
    ]).then(([buf, meta]) => {
      this.meta = meta;
      const dv = new DataView(buf);
      const n = dv.getUint32(4, true), m = dv.getUint32(8, true), k = dv.getUint32(12, true);
      const h = new Uint16Array(buf, 16, n * 3);
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {   // sim (x, y, z) -> world (x, z, -y)
        pos[i * 3] = THREE.DataUtils.fromHalfFloat(h[i * 3]!);
        pos[i * 3 + 1] = THREE.DataUtils.fromHalfFloat(h[i * 3 + 2]!);
        pos[i * 3 + 2] = -THREE.DataUtils.fromHalfFloat(h[i * 3 + 1]!);
      }
      const lr = new Uint8Array(buf, 16 + n * 6, n), lu = new Uint8Array(buf, 16 + n * 7, n);
      const q = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { q[i * 2] = lr[i]! / 255; q[i * 2 + 1] = lu[i]! / 255; }
      const off = 16 + n * 8;
      const ph = new Uint16Array(buf.slice(off, off + m * k * 4));
      const paths = new Float32Array(m * k * 2);
      for (let i = 0; i < paths.length; i++) paths[i] = THREE.DataUtils.fromHalfFloat(ph[i]!);
      this.paths = paths; this.m = m; this.k = k;
      for (let i = 0; i < m; i++) {
        const a = i * k * 2, b = a + (k - 1) * 2;
        this.inflow.push(Math.hypot(paths[b]!, paths[b + 1]!) < 1.6 && Math.hypot(paths[a]!, paths[a + 1]!) > 2.0);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aQ', new THREE.BufferAttribute(q, 2));
      const pts = new THREE.Points(geo, this.mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
    });
  }
  /** Tracer i at fractional step s (0..k-1), world coords for the given centre / scale / yaw. */
  tracer(i: number, s: number, c: P3, scale: number, yaw = 0): P3 {
    const p = this.paths!, k = this.k, j = Math.max(0, Math.min(k - 2, Math.floor(s))), f = Math.min(1, s - j);
    const a = (i * k + j) * 2;
    const x = p[a]! + (p[a + 2]! - p[a]!) * f, y = p[a + 1]! + (p[a + 3]! - p[a + 1]!) * f;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), wx = x, wz = -y;   // three.js rotation.y: x' = x cos + z sin
    return { x: c.x + scale * (cy * wx + sy * wz), y: c.y, z: c.z + scale * (-sy * wx + cy * wz) };
  }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, o: { I?: number; c?: P3; scale?: number; yaw?: number; size?: number } = {}) {
    if (!this.meta || (o.I ?? 1) <= 0.002) return;
    const u = this.mat.uniforms;
    u.uI!.value = o.I ?? 1; u.uSize!.value = o.size ?? 26;
    const c = o.c ?? { x: 0, y: 0, z: 0 }, s = o.scale ?? 1;
    this.scene.position.set(c.x, c.y, c.z); this.scene.scale.set(s, s, s); this.scene.rotation.set(0, o.yaw ?? 0, 0);
    this.scene.updateMatrixWorld(true);
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
}

/** The Sun's birth cluster: a toy N-body run (tools/make_cluster.py, after STARFORGE: Grudić+21, Guszejnov+22).
 *  Snapshots in pc in Hill's frame (x out from the Galactic centre, y along rotation, z along the disc's spin). */
export class BirthCluster {
  n = 0; s = 0; sun = 0;
  times = new Float32Array(0); mass = new Float32Array(0); tform = new Float32Array(0); xyz = new Float32Array(0);
  ready: Promise<void>;
  constructor(url = '/assets/sim/birth_cluster.bin') {
    this.ready = fetch(url).then((r) => r.arrayBuffer()).then((buf) => {
      const dv = new DataView(buf);
      this.n = dv.getUint32(4, true); this.s = dv.getUint32(8, true); this.sun = dv.getUint32(12, true);
      let o = 16;
      const f32 = (k: number) => { const a = new Float32Array(buf.slice(o, o + 4 * k)); o += 4 * k; return a; };
      this.times = f32(this.s); this.mass = f32(this.n); this.tform = f32(this.n); this.xyz = f32(this.s * this.n * 3);
    });
  }
  /** Position of star i at time T (Myr), linearly between snapshots, pc. */
  at(i: number, T: number): [number, number, number] {
    const ts = this.times;
    if (!this.s) return [0, 0, 0];
    let k = 0, hi = this.s - 1;
    if (T >= ts[hi]!) k = hi - 1; else { while (hi - k > 1) { const m = (k + hi) >> 1; if (ts[m]! <= T) k = m; else hi = m; } }
    const u = Math.min(1, Math.max(0, (T - ts[k]!) / (ts[k + 1]! - ts[k]!)));
    const a = (k * this.n + i) * 3, b = a + this.n * 3, x = this.xyz;
    return [x[a]! + (x[b]! - x[a]!) * u, x[a + 1]! + (x[b + 1]! - x[a + 1]!) * u, x[a + 2]! + (x[b + 2]! - x[a + 2]!) * u];
  }
}

/** Gravitational focusing behind a moving mass: the picture behind Chandrasekhar (1943) dynamical friction. In the
 *  satellite's frame, background particles stream past at speed V (with a velocity spread σ = 0.15 V); their paths bend
 *  towards the mass and cross behind it, so the density is higher behind (the wake) and its pull drags the satellite
 *  back. Units: V = 1, G M = 1.5 (accretion radius 2GM/V² = 3). Paths are integrated once (RK4, softening 0.25);
 *  the stream is steady, so each particle cycles along its path. The satellite moves to +x; the stream flows to −x. */
export class FocusWake {
  paths: Float32Array[] = [];          // per path: x, y pairs at equal time steps DT
  per: { j: number; psi: number; off: number }[] = [];   // psi: small out-of-slice depth (cosmetic)
  static X0 = 14; static X1 = -34; static DT = 0.05; static SIG = 0.15; static GM = 1.5;
  /** A thin slice through the satellite (2D flow, so impact parameters are uniform in b and each path carries equal
   *  flux): particles are spaced evenly in time along each path, `rate` per unit time, so the drawn density is the
   *  steady-state density. */
  constructor(nPath = 800, rate = 0.12, seed = 43) {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const g = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rnd()))) * Math.cos(6.2831853 * rnd());
    for (let j = 0; j < nPath; j++) {
      const b = (0.12 + 11 * (Math.floor(j / 2) + rnd()) / Math.ceil(nPath / 2)) * (j % 2 ? 1 : -1);   // stratified in b
      // planar motion in the (x, ρ) half-plane: start upstream with velocity (−1 + σ g, σ g)
      let x = FocusWake.X0, y = b, vx = -1 + FocusWake.SIG * g(), vy = FocusWake.SIG * g();
      if (vx > -0.35) vx = -0.35;
      const out: number[] = [];
      const acc = (px: number, py: number) => { const r2 = px * px + py * py + 0.0625; const f = -FocusWake.GM / (r2 * Math.sqrt(r2)); return [f * px, f * py] as const; };
      for (let k = 0; k < 4000 && x > FocusWake.X1 && Math.abs(y) < 30; k++) {
        if (k % 2 === 0) out.push(x, y);
        const h = FocusWake.DT / 2;   // two RK4 sub-steps per stored step
        const [ax1, ay1] = acc(x, y);
        const [ax2, ay2] = acc(x + 0.5 * h * vx, y + 0.5 * h * vy);
        const [ax3, ay3] = acc(x + 0.5 * h * (vx + 0.5 * h * ax1), y + 0.5 * h * (vy + 0.5 * h * ay1));
        const [ax4, ay4] = acc(x + h * (vx + 0.5 * h * ax2), y + h * (vy + 0.5 * h * ay2));
        x += h * (vx + (h / 6) * (ax1 + ax2 + ax3));
        y += h * (vy + (h / 6) * (ay1 + ay2 + ay3));
        vx += (h / 6) * (ax1 + 2 * ax2 + 2 * ax3 + ax4);
        vy += (h / 6) * (ay1 + 2 * ay2 + 2 * ay3 + ay4);
      }
      this.paths.push(new Float32Array(out));
      const m = Math.max(1, Math.round((out.length / 2) * FocusWake.DT * rate)), o0 = rnd();
      for (let k = 0; k < m; k++) this.per.push({ j, psi: 0.12 * g(), off: (k + o0) / m });
    }
    // steady-state density: every path carries the same flux and its points are equally spaced in time, so counting
    // path points per cell gives the density; 3×3 smoothing, divided by the mean upstream density (8 < x < 12,
    // |y| < 9), so rho() is n / n_far
    const G = FocusWake, acc = new Float32Array(G.NX * G.NY);
    for (const a of this.paths) for (let k = 0; k < a.length; k += 2) {
      const x = a[k]!, y = a[k + 1]!;
      const ix = Math.floor((x - G.X1) / G.CELL), iy = Math.floor((y + G.NY * G.CELL * 0.5) / G.CELL);
      if (ix >= 0 && ix < G.NX && iy >= 0 && iy < G.NY) acc[iy * G.NX + ix]! += 1;
    }
    let ref = 0, nr = 0;
    for (let iy = 1; iy < G.NY - 1; iy++) for (let ix = 1; ix < G.NX - 1; ix++) {
      let v = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) v += acc[(iy + dy) * G.NX + ix + dx]!;
      this.dens[iy * G.NX + ix] = v / 9;
      const x = G.X1 + (ix + 0.5) * G.CELL, y = (iy + 0.5) * G.CELL - G.NY * G.CELL * 0.5;
      if (x > 8 && x < 12 && Math.abs(y) < 9) { ref += v / 9; nr++; }
    }
    ref = Math.max(1e-6, ref / Math.max(1, nr));
    for (let k = 0; k < this.dens.length; k++) this.dens[k]! /= ref;
  }
  static CELL = 0.5; static NX = 96; static NY = 48;
  dens = new Float32Array(FocusWake.NX * FocusWake.NY);
  /** Steady-state density n / n_far at (x, y) about the satellite. */
  rho(x: number, y: number) {
    const G = FocusWake, ix = Math.floor((x - G.X1) / G.CELL), iy = Math.floor((y + G.NY * G.CELL * 0.5) / G.CELL);
    return ix >= 0 && ix < G.NX && iy >= 0 && iy < G.NY ? this.dens[iy * G.NX + ix]! : 1;
  }
  /** Particle i at stream time T (units of 1/V): its (x, y, depth) about the satellite, and whether its path has
   *  already crossed the line behind the mass (those crossed orbits are the wake). */
  at(i: number, T: number): [number, number, number, boolean] {
    const p = this.per[i]!, a = this.paths[p.j]!, n = a.length / 2;
    if (n < 2) return [0, 0, 0, false];
    const u = ((T / FocusWake.DT + p.off * n) % n + n) % n, k = Math.floor(u), f = u - k, k2 = Math.min(k + 1, n - 1);
    const x = a[2 * k]! + (a[2 * k2]! - a[2 * k]!) * f, r = a[2 * k + 1]! + (a[2 * k2 + 1]! - a[2 * k + 1]!) * f;
    return [x, r, p.psi, r * a[1]! < 0];
  }
}
