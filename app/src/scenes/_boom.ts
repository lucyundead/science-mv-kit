// A volumetric supernova, ray-marched in the shared 3D world and blended over the frame.
// A hot fireball at first, then a thick turbulent shell with Rayleigh–Taylor fingers behind a bright shock front,
// cooling from white through orange to dusty red, and (for a pair-instability explosion) to dark smoke.
import * as THREE from 'three';
import { FSPass, FW, FH } from '../engine/gl';
import type { View, P3 } from './_world';

const FRAG = /* glsl */ `
uniform vec3 uCamPos, uCamR, uCamU, uCamF; uniform float uTan; uniform float uT;
uniform vec3 uC; uniform float uR; uniform float uPh; uniform float uKind; uniform float uI; uniform float uSeed;

// radial structure: an inner hot core that thins out, a shell, fingers that break through the shock
float density(vec3 q, out float temp) {
  float r = length(q);
  vec3 n = q / max(r, 1e-4);
  float ph = uPh;
  // Rayleigh–Taylor fingers: the shell's outer edge pushed out by angular noise
  float fing = fbm(n * 3.2 + uSeed, 4);
  float fing2 = fbm(n * 9.0 + uSeed * 2.0 + vec3(0.0, 0.0, ph * 0.6), 3);
  float edge = 0.78 + 0.16 * fing + 0.06 * fing2;
  float inner = mix(0.0, 0.55, smoothstep(0.0, 0.35, ph)) + 0.1 * fing;
  float shell = smoothstep(inner - 0.12, inner + 0.08, r) * smoothstep(edge + 0.02, edge - 0.1, r);
  // clumps inside the shell
  float cl = fbm(q * 4.5 + uSeed * 3.0 + vec3(ph * 0.8), 4);
  float d = shell * (0.35 + 1.1 * smoothstep(-0.25, 0.55, cl));
  // the early fireball fills the inside
  d += (1.0 - smoothstep(0.0, 0.25, ph)) * smoothstep(0.85, 0.0, r) * (0.4 + 1.1 * smoothstep(-0.3, 0.6, cl));
  temp = clamp(0.92 - 1.3 * ph - 0.45 * r + 0.5 * cl, 0.0, 1.15);
  return d;
}
vec3 fire(float T) {
  vec3 c = mix(vec3(0.0), C_BLOOD * 0.9, smoothstep(0.0, 0.18, T));
  c = mix(c, C_SIGNAL, smoothstep(0.15, 0.4, T));
  c = mix(c, C_EMBER, smoothstep(0.4, 0.65, T));
  c = mix(c, vec3(1.0, 0.92, 0.8), smoothstep(0.65, 0.95, T));
  return mix(c, mix(vec3(1.0), C_ICE, 0.6), smoothstep(0.95, 1.3, T));
}
void main() {
  vec2 px = FRAG_PX;
  vec2 ndc = (px / vec2(${FW.toFixed(1)}, ${FH.toFixed(4)})) * 2.0 - 1.0;
  vec3 rd = normalize(uCamF + ndc.x * ${(FW / FH).toFixed(6)} * uTan * uCamR + ndc.y * uTan * uCamU);
  vec3 oc = uCamPos - uC;
  float Rb = uR * 1.08;
  float b = dot(oc, rd), cq = dot(oc, oc) - Rb * Rb, disc = b * b - cq;
  if (disc <= 0.0) { fragColor = vec4(0.0); return; }
  float sq = sqrt(disc);
  float t0 = max(-b - sq, 0.0), t1 = -b + sq;
  if (t1 <= 0.0) { fragColor = vec4(0.0); return; }
  const int N = 56;
  float dt = (t1 - t0) / float(N);
  float t = t0 + dt * hash12(px + fract(uT * 13.0));
  vec3 col = vec3(0.0); float tr = 1.0;
  float smoke = smoothstep(1.5, 2.5, uKind) * smoothstep(0.35, 0.9, uPh);   // pair instability ends as smoke
  for (int i = 0; i < N; i++) {
    vec3 q = (uCamPos + rd * t - uC) / uR;
    float T;
    float d = density(q, T);
    if (d > 0.002) {
      float sig = d * dt / uR * mix(2.2, 3.5, smoke);
      vec3 e = fire(T) * mix(1.0, 0.08, smoke) + mix(vec3(0.0), C_ASH * 0.05, smoke);
      // the shock front: a thin bright rim (ice for a Type Ia, ember otherwise)
      float r = length(q);
      float rim = exp(-pow((r - (0.8 + 0.12 * fbm(q * 3.0 + uSeed, 2))) / 0.03, 2.0)) * (1.0 - smoke);
      e += mix(C_EMBER, C_ICE, step(0.5, uKind) * step(uKind, 1.5)) * rim * 1.5;
      float a = 1.0 - exp(-sig);
      col += tr * e * uI * a * 1.4;
      tr *= 1.0 - a * mix(0.55, 0.9, smoke);
    }
    t += dt;
    if (tr < 0.01) break;
  }
  fragColor = vec4(col, 1.0 - tr);
}`;

export function boomPass() {
  const p = new FSPass(FRAG, {
    uCamPos: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() }, uCamF: { value: new THREE.Vector3() },
    uTan: { value: 0.3 }, uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uR: { value: 1 }, uPh: { value: 0 }, uKind: { value: 0 }, uI: { value: 1 }, uSeed: { value: 0 },
  }, { transparent: true });
  const m = p.mat;
  m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return p;
}
export interface Boom { c: P3; R: number; ph: number; kind?: number; I?: number; seed?: number }
/** Draw an explosion: kind 0 core collapse, 1 Type Ia, 2 pair instability. ph runs 0 → 1 over its life. */
export function drawBoom(pass: FSPass, renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, t: number, b: Boom) {
  if (b.R <= 0) return;
  const u = pass.u;
  view.uniforms(u);
  u.uT!.value = t;
  (u.uC!.value as THREE.Vector3).set(b.c.x, b.c.y, b.c.z);
  u.uR!.value = b.R; u.uPh!.value = b.ph; u.uKind!.value = b.kind ?? 0; u.uI!.value = b.I ?? 1; u.uSeed!.value = b.seed ?? 0;
  pass.render(renderer, out);
}
