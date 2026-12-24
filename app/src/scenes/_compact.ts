// The ray-traced pulsar and black hole of Hold the Line (F:/stellar-structure-mv/app/src/scenes/compact.ts), as shared
// passes. Changed here: an escaping ray of the black hole may look up the frame already drawn (uBg, uUseBg = 1), so
// what is behind the hole (a companion star, gas, the sky) is seen bent round it (uBend 1 = as traced, less = weaker);
// else the procedural sky. Each is traced about its own centre in its own unit (the pulsar: its radius;
// the black hole: rₛ, after the Gargantua model of "The Tidal Radius"), so a scene places it with rayCam().
import * as THREE from 'three';
import { FSPass, FW, FH } from '../engine/gl';
import { LIN } from '../engine/palette';
import { TAU } from '../engine/util';
import { occluded, SKY_GLSL, type P3, type View } from './_world';
import type { LineBatch } from '../engine/lines';

const CAM_U = /* glsl */ `uniform vec3 uCamPos, uCamR, uCamU, uCamF; uniform float uTan; uniform float uT;`;
const RAY = /* glsl */ `
  vec2 px = FRAG_PX;
  vec2 ndc = (px / vec2(${FW.toFixed(1)}, ${FH.toFixed(4)})) * 2.0 - 1.0;
  vec3 rd = normalize(uCamF + ndc.x * ${(FW / FH).toFixed(6)} * uTan * uCamR + ndc.y * uTan * uCamU);
  float apx = 2.0 * uTan / ${FH.toFixed(4)};`;

// ---------------------------------------------------------------- the pulsar
export const PULSAR = /* glsl */ `
${CAM_U}
uniform float uPh, uTilt, uR, uBeam;
${SKY_GLSL}
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
void main() {
  ${RAY}
  vec3 m = vec3(sin(uTilt) * cos(uPh), cos(uTilt), sin(uTilt) * sin(uPh));
  vec3 col = C_BONE * sky(rd, apx, 14.0) * 0.5;
  // the star
  float bq = dot(uCamPos, rd), cq = dot(uCamPos, uCamPos) - uR * uR, disc = bq * bq - cq;
  float tHit = 1e9;
  if (disc > 0.0) {
    float t0 = -bq - sqrt(disc);
    if (t0 > 0.0) {
      tHit = t0;
      vec3 n = normalize(uCamPos + rd * t0);
      vec3 nr = rotY(n, -uPh);
      float mu = max(dot(n, -rd), 0.0);
      float crust = fbm(nr * 7.0, 4);
      float cell = fbm(nr * 38.0 + 1.4*crust, 3);
      float ang = acos(clamp(abs(dot(n, m)), 0.0, 1.0));
      float cap = exp(-ang * ang / 0.035);
      vec3 base = mix(C_INK2, C_ICE * 0.35, 0.43 + 0.5 * crust + 0.24 * cell) * (0.3 + 0.7 * pow(mu, 0.5));
      col = base + vec3(1.0, 0.96, 0.9) * cap * 3.5 + C_ICE * pow(1.0 - mu, 5.0) * 0.44 + vec3(0.72,0.87,1.0)*exp(-ang*ang/0.105)*(0.21+0.12*cell);
    }
  }
  // the beams: two cones along the magnetic axis, marched through
  if (uBeam > 0.0) {
    float tMax = min(tHit, length(uCamPos) + 40.0);
    const int N = 72;
    float dt = tMax / float(N);
    float t = dt * hash12(px + fract(uT * 9.0));
    vec3 acc = vec3(0.0);
    for (int i = 0; i < N; i++) {
      vec3 p = uCamPos + rd * t;
      float r = length(p);
      if (r > uR * 1.02) {
        vec3 d = p / r;
        for (int s = 0; s < 2; s++) {
          vec3 ax = s == 0 ? m : -m;
          float ca = dot(d, ax);
          if (ca > 0.8) {
            float th = acos(clamp(ca, -1.0, 1.0));
            float w = 0.05 + 0.005 * r;
            float g = exp(-th * th / (w * w));
            float core = exp(-th * th / (w * w * 0.08));
            float flow = 0.55 + 0.9 * fbm(vec2(r * 0.7 - uT * 18.0, th * 30.0 + float(s) * 7.0), 3);
            float fall = exp(-r / 16.0) / (0.6 + 0.08 * r);
            acc += (C_ICE * g * flow + vec3(1.0) * core * 1.5) * fall;
          }
        }
      }
      t += dt;
    }
    col += acc * dt * 0.6 * uBeam;
  }
  // a faint glow round the star
  float tc = max(-bq, 0.0);
  float bimp = length(uCamPos + rd * tc);
  if (tHit > 1e8) col += C_ICE * exp(-(bimp - uR) * 2.2) * 0.25;
  fragColor = vec4(col, 1.0);
}`;

// ---------------------------------------------------------------- the black hole (rₛ = 1), after "The Tidal Radius"
export const BLACKHOLE = /* glsl */ `
${CAM_U}
uniform float uDisk, uUseBg, uBend; uniform sampler2D uBg;
${SKY_GLSL}
const float RIN = 2.8, ROUT = 15.0;
vec3 bgCol(vec3 d, float apx) {
  vec3 s = C_BONE * sky(d, apx, 5.0) * 0.6;
  float fz = dot(d, uCamF);
  if (uUseBg < 0.5 || fz < 0.05) return s;
  vec2 uv = vec2(dot(d, uCamR) / (fz * uTan * ${(FW / FH).toFixed(6)}), dot(d, uCamU) / (fz * uTan)) * 0.5 + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return s;
  return texture(uBg, uv).rgb;
}
float hsh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hsh(i), hsh(i + vec2(1, 0)), f.x), mix(hsh(i + vec2(0, 1)), hsh(i + vec2(1, 1)), f.x), f.y); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float vfbm(vec2 p) { float a = 0.5, s = 0.0; mat2 m = rot(0.62) * 2.03; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = m * p + 11.0; a *= 0.5; } return s; }
vec4 diskAt(vec3 hp, vec3 v) {
  float rr = length(hp.xz); if (rr < RIN || rr > ROUT) return vec4(0.0);
  float om = 4.2 * pow(rr, -1.5), PP = 16.0, ph = uT / PP, a1 = fract(ph), a2 = fract(ph + 0.5), w = abs(2.0 * a1 - 1.0);
  float n1 = vfbm(rot(om * (a1 - 0.5) * PP) * hp.xz * 1.25 + 7.0), n2 = vfbm(rot(om * (a2 - 0.5) * PP) * hp.xz * 1.25 + 31.0);
  float tex = mix(n1, n2, w), rings = 0.55 + 0.45 * vnoise(vec2(rr * 3.3, 1.7));
  float dens = (smoothstep(0.2, 0.72, tex) * 0.62 + 0.38) * (0.7 + 0.3 * rings);
  // Fine streaks share the same phase reset as the Keplerian flow above.
  float shear = mix(vnoise(vec2(rr*9.,n1*6.)), vnoise(vec2(rr*9.,n2*6.)), w);
  dens *= 0.57 + 0.86*shear;
  float e = smoothstep(RIN, RIN + 0.7, rr) * (1.0 - smoothstep(ROUT * 0.5, ROUT, rr));
  float be = sqrt(0.5 / rr); vec3 tg = normalize(vec3(-hp.z, 0.0, hp.x));
  float g = sqrt(1.0 - be * be) / (1.0 - be * dot(tg, -normalize(v))) * sqrt(1.0 - 1.0 / rr);
  float Tn = pow(RIN / rr, 0.75) * g * 1.3;
  vec3 c = mix(C_BLOOD, C_SIGNAL, smoothstep(0.08, 0.34, Tn));
  c = mix(c, C_EMBER, smoothstep(0.34, 0.58, Tn));
  c = mix(c, vec3(1.0, 0.96, 0.88), smoothstep(0.58, 0.95, Tn));
  c = mix(c, C_ICE * 1.15, smoothstep(0.95, 1.55, Tn));
  // Subtle luminous spiral filaments & brighter inner relativistic X-ray rim
  float spiral = 0.86 + 0.28 * pow(0.5 + 0.5 * cos(2.0 * (atan(hp.z, hp.x) - 2.6 * log(rr / RIN) - uT * 0.45)), 3.0);
  float innerRim = exp(-(rr - RIN) * 1.15) * 0.85;
  float I = (pow(RIN / rr, 1.75) * dens * spiral * 2.35 + innerRim) * e * pow(g, 3.0) * uDisk;
  return vec4(c * I, clamp(dens * e * 1.55, 0.0, 1.0) * 0.94);
}
void main() {
  ${RAY}
  vec3 p = uCamPos, v = rd, col = vec3(0.0); float tr = 1.0;
  vec3 hv = cross(p, v); float h2 = dot(hv, hv), far = max(60.0, length(uCamPos) * 1.6);
  for (int i = 0; i < 340; i++) {
    float r2 = dot(p, p), r = sqrt(r2);
    if (r < 1.0) { tr = 0.0; break; }
    if (r > far && dot(p, v) > 0.0) break;
    float dt = clamp(0.13 * (r - 0.6), 0.04, 5.0);
    v += -1.5 * h2 * p / (r2 * r2 * r) * dt; vec3 pn = p + v * dt;
    if (p.y * pn.y < 0.0) { vec3 hp = mix(p, pn, p.y / (p.y - pn.y)); vec4 d = diskAt(hp, v); col += tr * d.rgb * d.a; tr *= 1.0 - d.a; if (tr < 0.01) break; }
    p = pn;
  }
  col += tr * bgCol(normalize(mix(rd, normalize(v), uBend)), apx);   // uBend < 1: an artistic, weaker bending of the frame
  fragColor = vec4(col, 1.0);
}`;

const camU = () => ({ uCamPos: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() }, uCamF: { value: new THREE.Vector3() }, uTan: { value: 0.3 }, uT: { value: 0 } });
export const pulsarPass = () => new FSPass(PULSAR, { ...camU(), uPh: { value: 0 }, uTilt: { value: 0.55 }, uR: { value: 1 }, uBeam: { value: 1 } });
export const blackHolePass = () => new FSPass(BLACKHOLE, { ...camU(), uDisk: { value: 0 }, uUseBg: { value: 0 }, uBend: { value: 1 }, uBg: { value: null } });

/** Camera uniforms for a pass traced about centre c in units of `unit` world units. */
export function rayCam(v: View, u: Record<string, THREE.IUniform>, c: P3, unit: number, t: number) {
  v.uniforms(u);
  (u.uCamPos!.value as THREE.Vector3).set((v.c.pos.x - c.x) / unit, (v.c.pos.y - c.y) / unit, (v.c.pos.z - c.z) / unit);
  u.uT!.value = t;
}

/** The pulsar's magnetic axis at spin phase ph (radians), tilted by `tilt` from the spin axis (y). */
export const magAxis = (ph: number, tilt = 0.55): P3 => ({ x: Math.sin(tilt) * Math.cos(ph), y: Math.cos(tilt), z: Math.sin(tilt) * Math.sin(ph) });

/** Dipole field lines r = L sin²θ (L = 2.2, 3.4, 5.0 radii) about axis m, turning with the star (Hold the Line). */
export function fieldLines(lb: LineBatch, v: View, c: P3, R: number, m: P3, k: number) {
  if (k <= 0) return;
  const cr = (a: P3, b: P3): P3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const nz = (a: P3): P3 => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };
  const e1 = nz(cr(m, { x: 0.31, y: 0.12, z: 0.94 })), e2 = cr(m, e1);
  for (const Lsh of [2.2, 3.4, 5.0]) for (let j = 0; j < 10; j++) {
    const psi = (j / 10) * TAU + Lsh;
    let prev: P3 | null = null;
    for (let i = 0; i <= 40; i++) {
      const th = 0.05 + (Math.PI - 0.1) * (i / 40), r = Lsh * Math.sin(th) ** 2 * R;
      if (r < R * 1.01) { prev = null; continue; }
      const a = Math.sin(th) * Math.cos(psi), b = Math.cos(th), s = Math.sin(th) * Math.sin(psi);
      const P = { x: c.x + r * (a * e1.x + b * m.x + s * e2.x), y: c.y + r * (a * e1.y + b * m.y + s * e2.y), z: c.z + r * (a * e1.z + b * m.z + s * e2.z) };
      if (prev && !occluded(v, P, c, R)) { const I = 0.5 / Math.sqrt(Lsh); lb.seg(prev.x, prev.y, prev.z, P.x, P.y, P.z, 1.2, LIN.ice[0] * I, LIN.ice[1] * I, LIN.ice[2] * I, k); }
      prev = P;
    }
  }
}
