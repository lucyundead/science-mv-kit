import * as THREE from 'three';
import { FSPass, FW, FH } from '../engine/gl';
import { SKY_GLSL } from './_world';

export const CLOUD_LIGHTS = 12;
const FRAG = /* glsl */ `
uniform vec3 uCamPos, uCamR, uCamU, uCamF; uniform float uTan; uniform float uT;
uniform float uCol; uniform float uHero; uniform float uDens; uniform int uNs; uniform vec4 uSis[${CLOUD_LIGHTS}];
${SKY_GLSL}
float dens(vec3 p) {
  float r = length(p);
  vec3 q = p * (1.0 + uCol * 3.0 * exp(-r * 0.25));
  float fil = 1.0 - abs(fbm(q * 0.05 + vec3(0.0, 0.0, uT * 0.004), 4));
  float clump = smoothstep(0.15, 0.55, fbm(q * 0.035 + 7.0, 3));
  float det = 0.18 + 1.42 * sat(0.45 + fbm(q * 0.52, 4));
  float env = 1.0 - smoothstep(26.0, 52.0, length(q * vec3(1.0, 1.5, 1.0)));
  float D = (2.2 * smoothstep(0.84, 0.97, fil) + 0.9 * clump) * det * env * smoothstep(7.0, 20.0, r * (1.0 + uCol));
  float core = exp(-dot(q,q)/3.0);
  if (core>0.001) D += 2.6*core*det*(1.0-0.8*uCol)*(1.0+0.82*fbm(q*2.4,4));   // the knot
  // Leave clear sight lines through the diffuse envelope to the collapsing centre.
  return D * uDens * mix(0.58,0.032,smoothstep(1.0,9.0,r));
}
const vec3 LDIR = vec3(0.62, 0.45, -0.64);
void main() {
  vec2 px = FRAG_PX;
  vec2 ndc = (px / vec2(${FW.toFixed(1)}, ${FH.toFixed(4)})) * 2.0 - 1.0;
  vec3 rd = normalize(uCamF + ndc.x * ${(FW / FH).toFixed(6)} * uTan * uCamR + ndc.y * uTan * uCamU);
  float apx = 2.0 * uTan / ${FH.toFixed(4)};
  vec3 col = vec3(0.0); float T = 1.0;
  float tc = max(0.0, -dot(uCamPos, rd));
  float Th = 1.0;
  float t = 0.05 + 0.25 * hash12(px + fract(uT * 7.0));
  for (int i = 0; i < 64; i++) {
    vec3 p = uCamPos + rd * t;
    float dt = 0.46 + t * 0.028;
    float D = dens(p);
    if (D > 0.002) {
      float r2 = dot(p, p);
      float rim = sat((D - dens(p + LDIR * 1.6)) * 5.6);
      vec3 e = mix(vec3(0.009,0.016,0.036),vec3(0.46,0.23,0.115),rim*rim);
      e += C_SIGNAL * uHero * 0.9 / (1.0 + r2 * 2.5);
      for (int k = 0; k < ${CLOUD_LIGHTS}; k++) {
        if (k >= uNs) break;
        vec3 d = p - uSis[k].xyz;
        e += mix(C_EMBER, C_ICE, step(0.8, fract(uSis[k].w * 13.0))) * uSis[k].w * 1.2 / (1.0 + dot(d, d) * 1.2);
      }
      float a = 1.0 - exp(-D * 1.6 * dt);
      col += T * e * a;
      T *= 1.0 - a;
    }
    if (t < tc && t + dt >= tc) Th = T;
    t += dt;
    if (T < 0.01 || t > 90.0) break;
  }
  if (t < tc) Th = T;
  col += T * (C_BONE * sky(rd, apx, 2.0) * 0.55 + C_BLOOD * 0.22 * pow(sat(0.5 + 0.5 * fbm(rd * 2.5, 4)), 2.0) + C_EMBER * 0.05 * pow(sat(0.5 + 0.6 * fbm(rd * 5.0 + 3.0, 3)), 3.0));
  vec3 pc = uCamPos + rd * tc;
  float dpx = (length(pc) / max(tc, 1e-3)) / apx;
  col += Th * uHero * (vec3(1.0, 0.85, 0.7) * exp(-dpx * dpx / 5.0) * 3.0 + C_SIGNAL * exp(-dpx / 9.0) * 0.5);
  fragColor = vec4(col, 1.0);
}`;

// Supply View.uniforms(pass.u), collapse, density and up to CLOUD_LIGHTS (x, y, z, intensity).
export function cloudPass() {
  return new FSPass(FRAG, {
    uCamPos: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() }, uCamF: { value: new THREE.Vector3() },
    uTan: { value: 0.3 }, uT: { value: 0 }, uCol: { value: 0 }, uHero: { value: 0 }, uDens: { value: 1 }, uNs: { value: 0 },
    uSis: { value: Array.from({ length: CLOUD_LIGHTS }, () => new THREE.Vector4()) },
  });
}
