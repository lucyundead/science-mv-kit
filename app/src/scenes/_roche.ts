// A star that fills (part of) its Roche lobe: the surface is an equipotential of the binary's Roche potential
// (corotating frame, separation 1, total mass 1), so a lobe-filling giant is drawn as the true teardrop pointing at L1.
// Rendered as a mesh in the shared 3D world, shaded like the ray-traced stars (granulation, limb darkening).
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { View, P3 } from './_world';

/** Roche potential, separation 1, total mass 1, stars on the x axis, orbit in the xz plane (y up). */
export function roche(m1: number) {
  const m2 = 1 - m1, x1 = -m2, x2 = m1;
  const phi = (x: number, y: number, z: number) => -m1 / Math.hypot(x - x1, y, z) - m2 / Math.hypot(x - x2, y, z) - 0.5 * (x * x + z * z);
  let lo = x1 + 0.02, hi = x2 - 0.02;
  const d = (x: number) => phi(x + 1e-5, 0, 0) - phi(x - 1e-5, 0, 0);
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; (d(lo) > 0) === (d(m) > 0) ? (lo = m) : (hi = m); }
  const xL1 = (lo + hi) / 2;
  return { m1, m2, x1, x2, xL1, phi, pL1: phi(xL1, 0, 0) };
}

/** The critical (L1) equipotential in the orbital plane: each star's Roche lobe as a closed loop of (x, z) points,
 *  starting and ending at L1 (together, the figure eight). */
export function lobeLoops(m1: number, n = 360): [number, number][][] {
  const R = roche(m1);
  return [R.x1, R.x2].map((cx) => {
    const toL1 = Math.abs(R.xL1 - cx), th0 = R.xL1 > cx ? 0 : Math.PI, pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const th = th0 + (i / n) * 2 * Math.PI, dx = Math.cos(th), dz = Math.sin(th);
      let a = 0.005, b = toL1;
      if (R.phi(cx + dx * b, 0, dz * b) >= R.pL1) {
        for (let k = 0; k < 40; k++) { const m = (a + b) / 2; (R.phi(cx + dx * m, 0, dz * m) < R.pL1) ? (a = m) : (b = m); }
      }
      pts.push([cx + dx * b, dz * b]);
    }
    return pts;
  });
}

/** Gas let go just past L1 towards star 2, on its ballistic path in the corotating frame (Ω = 1 about +y, so the
 *  Coriolis force bends it towards +z, behind star 2's orbital motion), until it is `rStop` from star 2: (x, z). */
export function stream(m1: number, rStop: number): [number, number][] {
  const R = roche(m1), { m2, x1, x2 } = R;
  const acc = (x: number, z: number, vx: number, vz: number): [number, number] => {
    const r1 = Math.hypot(x - x1, z) ** 3, r2 = Math.hypot(x - x2, z) ** 3;
    return [-2 * vz + x - m1 * (x - x1) / r1 - m2 * (x - x2) / r2, 2 * vx + z - m1 * z / r1 - m2 * z / r2];
  };
  let s = [R.xL1 + 0.005 * Math.sign(x2 - R.xL1), 0, 0, 0];
  const f = (q: number[]) => { const a = acc(q[0]!, q[1]!, q[2]!, q[3]!); return [q[2]!, q[3]!, a[0], a[1]]; };
  const pts: [number, number][] = [[R.xL1, 0]], dt = 0.001;
  for (let i = 0; i < 20000 && Math.hypot(s[0]! - x2, s[1]!) > rStop; i++) {
    const k1 = f(s), k2 = f(s.map((v, j) => v + dt / 2 * k1[j]!)), k3 = f(s.map((v, j) => v + dt / 2 * k2[j]!)), k4 = f(s.map((v, j) => v + dt * k3[j]!));
    s = s.map((v, j) => v + dt / 6 * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!));
    if (i % 8 === 7) pts.push([s[0]!, s[1]!]);
  }
  pts.push([s[0]!, s[1]!]);
  return pts;
}

const VERT = /* glsl */ `
in vec3 position; in vec3 normal;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
out vec3 vN; out vec3 vV; out vec3 vP;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  vP = position;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
in vec3 vN; in vec3 vV; in vec3 vP;
uniform float uTemp, uT, uI, uSeed;
vec3 tempCol(float T) {
  vec3 c = mix(C_BLOOD, C_SIGNAL, smoothstep(0.0, 0.3, T));
  c = mix(c, C_EMBER, smoothstep(0.3, 0.5, T));
  c = mix(c, C_BONE, smoothstep(0.5, 0.72, T));
  return mix(c, C_ICE, smoothstep(0.72, 1.0, T));
}
void main() {
  vec3 n = normalize(vN);
  float mu = max(dot(n, normalize(vV)), 0.0);
  vec3 q = vP * 9.0 + uSeed;
  float g1 = fbm(q + vec3(0.0, 0.0, uT * 0.15), 4);
  float g2 = fbm(q * 3.0 - vec3(uT * 0.3, 0.0, 0.0), 3);
  float cells = 0.75 + 0.3 * smoothstep(-0.2, 0.5, g1) + 0.12 * g2;
  float limb = 0.32 + 0.68 * pow(mu, 0.6);
  vec3 col = tempCol(uTemp + 0.05 * g1) * limb * cells * 1.5;
  fragColor = vec4(col * uI, 1.0);
}`;

export class RocheStar {
  scene = new THREE.Scene();
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  /** which: 1 or 2 (the star at x1 or x2); fill: 0..1 of the way to L1 along the axis. */
  private dirs: Float32Array;
  private shapes = new Map<number, Float32Array>();
  private fill = -1;
  constructor(public m1: number, public which: 1 | 2, fill = 0.995, seg = 160) {
    // the sphere's pole points at L1, so the lobe's tip falls where the mesh is finest (no clipped point)
    const geo = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
    geo.rotateZ(which === 1 ? -Math.PI / 2 : Math.PI / 2);
    this.dirs = Float32Array.from((geo.attributes.position as THREE.BufferAttribute).array as Float32Array);
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: { uTemp: { value: 0.15 }, uT: { value: 0 }, uI: { value: 1 }, uSeed: { value: 0 } },
      depthTest: true, depthWrite: true,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.setFill(fill);
  }
  /** The equipotential surface reaching `fill` of the way to L1 (vertex positions, in separation units). */
  private shape(fill: number) {
    let s = this.shapes.get(fill);
    if (s) return s;
    const R = roche(this.m1), d = this.dirs;
    const cx = this.which === 1 ? R.x1 : R.x2;
    const toL1 = Math.abs(R.xL1 - cx);
    const target = R.phi(cx + Math.sign(R.xL1 - cx) * fill * toL1, 0, 0);
    s = new Float32Array(d.length);
    for (let i = 0; i < d.length; i += 3) {
      const dx = d[i]!, dy = d[i + 1]!, dz = d[i + 2]!;
      // bisect along the direction: inside the potential is deeper than the target
      let a = 0.005, b = toL1 * 1.05, r = b;
      if (R.phi(cx + dx * b, dy * b, dz * b) >= target) {
        for (let k = 0; k < 40; k++) { const m = (a + b) / 2; (R.phi(cx + dx * m, dy * m, dz * m) < target) ? (a = m) : (b = m); }
        r = (a + b) / 2;
      }
      s[i] = dx * r; s[i + 1] = dy * r; s[i + 2] = dz * r;
    }
    this.shapes.set(fill, s);
    return s;
  }
  /** Swell or shrink to `fill` (0..1 of the way to L1): between precomputed equipotentials, so a star that grows
   *  stays round while it is small and only turns into the teardrop as it reaches its lobe. */
  setFill(fill: number) {
    if (Math.abs(fill - this.fill) < 1e-4) return;
    this.fill = fill;
    const LV = [0.4, 0.55, 0.68, 0.78, 0.86, 0.92, 0.96, 0.98, 0.995];
    const f = Math.min(LV[LV.length - 1]!, Math.max(LV[0]!, fill));
    let j = 0;
    while (j < LV.length - 2 && f > LV[j + 1]!) j++;
    const a = this.shape(LV[j]!), b = this.shape(LV[j + 1]!), k = (f - LV[j]!) / (LV[j + 1]! - LV[j]!);
    const geo = this.mesh.geometry as THREE.BufferGeometry, pos = geo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i++) arr[i] = a[i]! + (b[i]! - a[i]!) * k;
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  /** Draw it with its own centre at `c`, the binary separation `A` world units, turned by `yaw` about y. */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, t: number, c: P3, A: number, o: { yaw?: number; temp?: number; I?: number; seed?: number; shrink?: number } = {}) {
    const m = this.mesh;
    m.position.set(c.x, c.y, c.z);
    const s = A * (o.shrink ?? 1);
    m.scale.set(s, s, s);
    m.rotation.set(0, o.yaw ?? 0, 0);
    this.mat.uniforms.uTemp!.value = o.temp ?? 0.15;
    this.mat.uniforms.uT!.value = t;
    this.mat.uniforms.uI!.value = o.I ?? 1;
    this.mat.uniforms.uSeed!.value = o.seed ?? 0;
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    renderer.render(this.scene, view.cam);
  }
}
