// A young star's disc of gas and dust (like ALMA's HL Tau: bright rings and dark gaps), lit by the star, flared,
// and correctly hidden behind the star where it passes behind it (a depth-only sphere is drawn first).
// kind 'accretion': a close binary's accretion disc instead: hot gas glowing on its own, T ∝ r^-3/4 (blue-white inside,
// red at the rim), sheared by Keplerian rotation, two faint tidal spiral arms, and the hot spot where the stream lands.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { View, P3 } from './_world';

const VERT = /* glsl */ `
in vec3 position;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uRin, uRout, uFlare;
out vec2 vP;
void main() {
  vec3 p = position;
  float r = length(p.xz);
  p.y = uFlare * r * pow(max((r-uRin)/(uRout-uRin),0.),1.35);
  vP = p.xz;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const FRAG = /* glsl */ `
in vec2 vP;
uniform float uRin, uRout, uT, uI, uSeed, uSpin;
void main() {
  float r = length(vP), a = atan(vP.y, vP.x);
  float x = (r - uRin) / (uRout - uRin);
  if (x < 0.0 || x > 1.0) discard;
  // Keplerian differential rotation: Ω(r) ∝ r^-3/2 (inner gas orbits faster than outer rim)
  // Flow-map advection across two phase-staggered copies prevents endless shear wind-up while keeping true angular velocity
  float om = uSpin * min(pow(uRout / r, 1.5), 4.2);
  float lr = log(max(r / uRin, 1.0001));
  float clump = 0.0;
  for (int i = 0; i < 2; i++) {
    float ph = uT * 0.42 + float(i) * 0.5, fp = fract(ph);
    float aa = a + om * 2.38 * fp, sd = uSeed + floor(ph) * 11.3 + float(i) * 4.7;
    vec3 q1 = vec3(cos(aa) * 2.6, sin(aa) * 2.6, lr * 3.4) + sd;
    vec3 q2 = vec3(cos(aa) * 6.2, sin(aa) * 6.2, lr * 22.5) + sd * 1.7;
    float f1 = fbm(q1, 4), f2 = fbm(q2, 3);
    float w = 1.0 - abs(2.0 * fp - 1.0);
    clump += w * (0.48 + 0.85 * smoothstep(-0.28, 0.55, f1)) * (0.54 + 0.84 * smoothstep(-0.25, 0.5, f2));
  }
  // rings, gaps (HL Tau-like), and rotating trailing spiral accretion streams
  float rings = 0.78 + 0.22 * sin(x * 32.0 + 1.8 * sin(x * 7.0)) * smoothstep(0.06, 0.28, x);
  float gaps = 1.0 - 0.58 * exp(-pow(abs(x - 0.32) / 0.028, 2.0)) - 0.45 * exp(-pow(abs(x - 0.58) / 0.025, 2.0));
  float spiral = 0.82 + 0.34 * pow(0.5 + 0.5 * cos(2.0 * (a + uT * uSpin * 0.65 + 2.8 * lr)), 3.0) * smoothstep(0.05, 0.55, x);
  float dens = rings * gaps * clump * spiral * (1.0-smoothstep(0.74,1.0,x)) * smoothstep(0.0, 0.04, x);
  // lit by the star: hot inner sublimation rim, warm dusty mid-disc, cool dark outer rim
  float lit = pow(uRin / r, 1.5);
  vec3 col = mix(C_BLOOD * 0.22, C_EMBER * 1.15, clamp(lit * 1.45, 0.0, 1.0)) * (0.18 + 1.05 * lit) * dens;
  col += vec3(1.0, 0.86, 0.66) * exp(-x * 26.0) * (1.35 + 0.35 * sin(a * 3.0 + uT * uSpin * 3.8));
  float alpha = 1.0 - exp(-dens*2.3);
  col += vec3(0.32,0.22,0.14)*lit*sqrt(max(dens,0.));
  fragColor = vec4(col * uI * alpha, alpha * uI);
}`;
const ACC_FRAG = /* glsl */ `
in vec2 vP;
uniform float uRin, uRout, uT, uI, uSeed, uHot, uSpin; uniform vec2 uSpot;
vec3 tcol(float T) {
  vec3 c = mix(C_BLOOD, C_SIGNAL, smoothstep(0.0, 0.3, T));
  c = mix(c, C_EMBER, smoothstep(0.3, 0.55, T));
  c = mix(c, C_BONE, smoothstep(0.55, 0.8, T));
  return mix(c, C_ICE, smoothstep(0.8, 1.0, T));
}
void main() {
  float r = length(vP), a = atan(vP.y, vP.x);
  float x = (r - uRin) / (uRout - uRin);
  if (x < 0.0 || x > 1.0) discard;
  // Keplerian shear, prograde (in these coordinates a prograde angle decreases): Ω ∝ r^-3/2, so inner gas laps the
  // outer gas. The rim turns at uSpin rad/s, the inside capped at 4× that. Left to run, the shear winds any pattern
  // into fine rings that no longer show the turning, so two copies of the gas texture each turn for 2 s and restart,
  // crossfaded (a flow map): every clump moves at its true relative speed, wound at most 2 s worth.
  float om = uSpin * min(pow(uRout / r, 1.5), 4.0);
  float lr = log(r / uRin);
  float streaks = 0.0;
  for (int i = 0; i < 2; i++) {
    float ph = uT * 0.5 + float(i) * 0.5, fp = fract(ph);
    float aa = a + om * 2.0 * fp, sd = uSeed + floor(ph) * 13.7 + float(i) * 5.1;
    float turb = fbm(vec3(cos(aa) * 3.2, sin(aa) * 3.2, lr * 4.0) + sd, 4);
    float clump = smoothstep(-0.15, 0.55, fbm(vec3(cos(aa) * 1.4, sin(aa) * 1.4, lr * 1.6) + sd + 7.0, 3));
    streaks += (1.0 - abs(2.0 * fp - 1.0)) * (0.4 + 0.95 * smoothstep(-0.3, 0.5, turb)) * (0.5 + 0.9 * clump);
  }
  float spiral = 0.85 + 0.3 * pow(0.5 + 0.5 * cos(2.0 * (a + 2.4 * lr)), 6.0) * smoothstep(0.2, 0.7, x);
  float T = pow(uRin / r, 0.75);
  float edge = (1.0-smoothstep(0.8,1.0,x)) * smoothstep(0.0, 0.04, x);
  vec3 col = tcol(clamp(0.18 + 0.9 * T * uHot, 0.0, 1.0)) * (0.3 + 2.4 * T * T) * streaks * spiral * edge;
  col += vec3(1.0, 0.92, 0.8) * exp(-x * 22.0) * 2.0;             // the hot inner edge
  float ds = length(vP - uSpot) / (uRout - uRin);
  col += mix(C_BONE, vec3(1.0), 0.4) * 3.0 * exp(-ds * ds / 0.004);  // the hot spot
  float alpha = clamp(0.8 * edge * streaks, 0.0, 0.9);
  fragColor = vec4(col * uI, alpha * uI);
}`;

export class ProtoDisk {
  scene = new THREE.Scene();
  ball: THREE.Mesh;
  ring: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  constructor(kind: 'proto' | 'accretion' = 'proto') {
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ colorWrite: false }));
    this.ball.renderOrder = 0;
    const geo = new THREE.RingGeometry(1, 2, 256, 32);
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${kind === 'accretion' ? ACC_FRAG : FRAG}`,
      uniforms: { uRin: { value: 1 }, uRout: { value: 2 }, uT: { value: 0 }, uI: { value: 1 }, uSeed: { value: 0 }, uFlare: { value: kind === 'proto' ? 0.085 : 0 },
        uHot: { value: 1 }, uSpin: { value: 1.0 }, uSpot: { value: new THREE.Vector2(9, 9) } },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.ring = new THREE.Mesh(geo, this.mat);
    this.ring.renderOrder = 1;
    for (const m of [this.ball, this.ring]) { m.frustumCulled = false; this.scene.add(m); }
  }
  /** A disc from rin to rout round a star of radius R at c, tilted about x by `tilt` (0 = edge-on to a camera on z). */
  // (accretion only: `spot` is the hot spot in the disc's own x, z before tilt and yaw; `hot` scales the temperature;
  // `keepDepth` tests against what is already in the depth buffer, e.g. a Roche-lobe star drawn just before)
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, t: number, c: P3, R: number, rin: number, rout: number,
    o: { tilt?: number; yaw?: number; I?: number; seed?: number; spot?: [number, number]; hot?: number; spin?: number; keepDepth?: boolean } = {}) {
    if ((o.I ?? 1) <= 0) return;
    this.ball.position.set(c.x, c.y, c.z); this.ball.scale.setScalar(R);
    // RingGeometry spans radius 1..2; map it onto rin..rout by moving the vertices once per size
    const g = this.ring.geometry as THREE.BufferGeometry, pos = g.attributes.position as THREE.BufferAttribute;
    const key = `${rin.toFixed(4)}_${rout.toFixed(4)}`;
    if ((g.userData.key as string) !== key) {
      if (!g.userData.base) g.userData.base = Float32Array.from(pos.array as Float32Array);
      const base = g.userData.base as Float32Array;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3]!, z = base[i * 3 + 2]!, r = Math.hypot(x, z), k = (rin + (r - 1) * (rout - rin)) / r;
        pos.setXYZ(i, x * k, 0, z * k);
      }
      pos.needsUpdate = true; g.userData.key = key;
    }
    this.ring.position.set(c.x, c.y, c.z);
    this.ring.rotation.set(o.tilt ?? 0.25, o.yaw ?? 0, 0);
    const u = this.mat.uniforms;
    u.uRin!.value = rin; u.uRout!.value = rout; u.uT!.value = t; u.uI!.value = o.I ?? 1; u.uSeed!.value = o.seed ?? 0;
    u.uHot!.value = o.hot ?? 1; u.uSpin!.value = o.spin ?? 1.0; (u.uSpot!.value as THREE.Vector2).set(...(o.spot ?? [9, 9]));
    renderer.setRenderTarget(out);
    if (!o.keepDepth) renderer.clearDepth();
    renderer.render(this.scene, view.cam);
  }
}
