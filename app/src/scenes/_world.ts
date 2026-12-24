// The 3D world every plate shares: a camera that drifts after the singer, a projection for labels, and the
// living-star shader (granulation, flares, prominences, a cut-away face with a flickering core).
// 2D charts are drawn as 3D lines in a plane seen head-on, so the camera can tilt off the page into 3D.
import * as THREE from 'three';
import { W, H, FW, FH, BAND_Y, PORTRAIT, FSPass } from '../engine/gl';
import { LIN, rgba } from '../engine/palette';
import { clamp, ease, lerp, prog } from '../engine/util';
import { type C2 } from './_stellar';
import { F, font } from '../engine/type';

export type P3 = { x: number; y: number; z: number };
export type Cam = { pos: P3; tgt: P3; roll: number; fov: number };
export const p3 = (x = 0, y = 0, z = 0): P3 => ({ x, y, z });
export const add3 = (a: P3, b: P3): P3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub3 = (a: P3, b: P3): P3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul3 = (a: P3, k: number): P3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const len3 = (a: P3) => Math.hypot(a.x, a.y, a.z);
export const lerp3 = (a: P3, b: P3, k: number): P3 => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) });
/** Camera position orbiting tgt: yaw about +y (0 = on +z), pitch up from the xz plane. */
export const orbit = (tgt: P3, yaw: number, pitch: number, dist: number): P3 => ({
  x: tgt.x + Math.sin(yaw) * Math.cos(pitch) * dist,
  y: tgt.y + Math.sin(pitch) * dist,
  z: tgt.z + Math.cos(yaw) * Math.cos(pitch) * dist,
});
export const lerpCam = (a: Cam, b: Cam, k: number): Cam => ({ pos: lerp3(a.pos, b.pos, k), tgt: lerp3(a.tgt, b.tgt, k), roll: lerp(a.roll, b.roll, k), fov: lerp(a.fov, b.fov, k) });
/** A camera from orbit parameters. */
export const orbCam = (tgt: P3, yaw: number, pitch: number, dist: number, fov = 35, roll = 0): Cam => ({ pos: orbit(tgt, yaw, pitch, dist), tgt, roll, fov });
/** Blend through a list of [time, cam] keys with inOutCubic between neighbours (holds outside). */
export function camKeys(t: number, ks: [number, Cam, ((x: number) => number)?][]): Cam {
  if (t <= ks[0]![0]) return ks[0]![1];
  for (let i = 1; i < ks.length; i++) {
    const [t1, c1, fn] = ks[i]!;
    if (t < t1) { const [t0, c0] = ks[i - 1]!; return lerpCam(c0, c1, prog(t, t0, t1, fn ?? ease.inOutCubic)); }
  }
  return ks[ks.length - 1]![1];
}

export type Proj = { x: number; y: number; s: number; w: number };
/** Tangent of half the frame's vertical field of view for a camera whose layout fov is `fov` (degrees): the portrait
 *  frame keeps the layout's horizontal field and is FH/H times taller, so the band shows exactly the landscape view. */
export const frameTan = (fov: number) => Math.tan((fov * Math.PI) / 360) * (FH / H);
export class View {
  cam = new THREE.PerspectiveCamera(35, FW / FH, 0.01, 5000);
  vp = new THREE.Matrix4();
  v4 = new THREE.Vector4();
  c: Cam = { pos: p3(0, 0, 10), tgt: p3(), roll: 0, fov: 35 };
  r = new THREE.Vector3(); u = new THREE.Vector3(); f = new THREE.Vector3();
  /** clip: the near and far planes (m); the default suits the close shots, terrain shots pass [1.5, 40000]. */
  set(c: Cam, clip: [number, number] = [0.01, 5000]) {
    this.c = c;
    const cam = this.cam;
    cam.near = clip[0]; cam.far = clip[1];
    cam.fov = PORTRAIT ? (Math.atan(frameTan(c.fov)) * 360) / Math.PI : c.fov; cam.position.set(c.pos.x, c.pos.y, c.pos.z);
    cam.up.set(Math.sin(c.roll), Math.cos(c.roll), 0);
    cam.lookAt(c.tgt.x, c.tgt.y, c.tgt.z);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    cam.matrixWorld.extractBasis(this.r, this.u, this.f);
    this.f.negate();
    return this;
  }
  /** Layout px of a world point (in portrait, y runs past 0..H above and below the band); s = px per world unit at
   *  its depth. null behind the camera. */
  proj(p: P3): Proj | null {
    const v = this.v4.set(p.x, p.y, p.z, 1).applyMatrix4(this.vp);
    if (v.w <= 0.01) return null;
    const x = (v.x / v.w * 0.5 + 0.5) * FW, y = (1 - (v.y / v.w * 0.5 + 0.5)) * FH - BAND_Y;
    const s = H / (2 * Math.tan((this.c.fov * Math.PI) / 360) * v.w);
    return { x, y, s, w: v.w };
  }
  /** Uniforms for STARS_FRAG (and the other ray-traced passes): uTan spans half the frame's height. */
  uniforms(u: Record<string, THREE.IUniform>) {
    (u.uCamPos!.value as THREE.Vector3).set(this.c.pos.x, this.c.pos.y, this.c.pos.z);
    (u.uCamR!.value as THREE.Vector3).copy(this.r); (u.uCamU!.value as THREE.Vector3).copy(this.u); (u.uCamF!.value as THREE.Vector3).copy(this.f);
    u.uTan!.value = frameTan(this.c.fov);
  }
}

/** One star for the shader. temp: 0 blood · 0.3 signal · 0.5 ember · 0.7 bone · 1 ice. */
export interface Star3 {
  c: P3; R: number;
  temp?: number;       // colour
  act?: number;        // activity: flares, prominences, spots (0..1.5)
  cut?: number;        // 0: whole; 1: a quarter cut away
  cutYaw?: number;     // turn of the cut-away wedge about y (rad)
  seed?: number;
  glow?: number;       // corona strength (default 1)
  bright?: number;     // surface brightness multiplier (default 1)
  core?: number;       // cut face: radius of the burning core (0..1, default 0.25)
  conv?: number;       // cut face: inner edge of the convection zone (0..1, default 0.71; 1 = none)
  shells?: number;     // cut face: onion shells (0 = off, else the number of shells)
  boil?: number;       // granulation scale (default 1; giants use ~0.25: few huge cells)
  spin?: number;       // extra rotation rate (rad/s)
  smooth?: boolean;    // a white dwarf: an even, smooth surface
}
export const MAXS = 8;

export const SKY_GLSL = /* glsl */ `
float skyLayer(vec3 d, float K, float seed, float dens, float apx) {
  vec3 p = d * K; vec3 g = floor(p);
  float h = hash13(g + seed);
  if (h > dens) return 0.0;
  vec3 c = g + 0.2 + 0.6 * hash33(g + seed * 1.7);
  vec3 q = p - c; q -= d * dot(q, d);
  float m = pow(hash13(g * 1.31 + seed + 4.0), 5.0);
  float r = (0.6 + 1.5 * m) * apx * K;
  // never under 0.6 physical px (portrait renders 0.5625 px per logical px): wider and dimmer, the same light
  float rp = max(r, 0.6 * apx * K / min(PX_SCALE, 1.0));
  float s = exp(-dot(q, q) / (rp * rp)) * (0.25 + 1.8 * m) * (r * r) / (rp * rp);
  // twinkle
  return s * (0.85 + 0.15 * sin(uT * (2.0 + 5.0 * h) + 40.0 * h));
}
float sky(vec3 rd, float apx, float seed) {
  return skyLayer(rd, 50.0, seed, 0.35, apx) + skyLayer(rd, 120.0, seed + 5.0, 0.2, apx) * 0.6 + skyLayer(rd, 260.0, seed + 9.0, 0.12, apx) * 0.35;
}
`;

export const STARS_FRAG = /* glsl */ `
uniform vec3 uCamPos, uCamR, uCamU, uCamF; uniform float uTan; uniform float uT; uniform int uN; uniform float uSky; uniform float uSkySeed;
uniform vec4 uS[${MAXS}]; uniform vec4 uQ[${MAXS}]; uniform vec4 uE[${MAXS}]; uniform vec4 uG[${MAXS}]; uniform vec4 uH[${MAXS}];
uniform vec3 uBg;

vec3 tempCol(float T) {
  vec3 c = mix(C_BLOOD, C_SIGNAL, smoothstep(0.0, 0.3, T));
  c = mix(c, C_EMBER, smoothstep(0.3, 0.5, T));
  c = mix(c, C_BONE, smoothstep(0.5, 0.72, T));
  return mix(c, C_ICE, smoothstep(0.72, 1.0, T));
}
// 3D cellular noise: x = F1, y = F2
vec2 vor3(vec3 p, float tt) {
  vec3 g = floor(p), f = p - g; float d1 = 9.0, d2 = 9.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 o = vec3(i, j, k); vec3 h = hash33(g + o);
    vec3 r = o + 0.5 + 0.42 * sin(tt * (0.6 + h) + 6.2831 * h) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
}
${SKY_GLSL}
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }

// surface shading of star i at unit normal n (world), mu = cos view angle
vec3 surface(int i, vec3 n, float mu) {
  vec4 Q = uQ[i], E = uE[i], G = uG[i];
  float T = Q.x, act = Q.y, seed = Q.w, boil = G.w;
  vec3 m = rotY(n, uT * (0.03 + E.w) + seed);
  // dwarfs: fine granulation (cells ~1/50 of a radius, a fine mottle at full-disc scale, not a cracked shell); giants
  // (boil ~0.25) keep a few huge cells
  float sc = 24.0 * boil * mix(1.0, 2.2, smoothstep(0.4, 1.0, boil));
  vec3 grain = m*sc;
  float eddy = fbm(grain*0.62 + uT*0.12,3);
  vec2 v = vor3(grain + 0.43*eddy + seed * 7.0, uT * 0.9 + seed);
  float cell = smoothstep(0.0, 0.3, v.y - v.x) * (0.83 + 0.62 * eddy);            // bright cells, dark lanes
  float sup = fbm(m * 2.2 + seed + vec3(0.0, 0.0, uT * 0.05), 3);
  float spots = act * (1.0 - smoothstep(0.55, 0.9, T)) * smoothstep(0.38, 0.55, fbm(m * 3.1 + seed * 3.0 + uT * 0.01, 3)) * (1.0 - smoothstep(0.4, 0.95, abs(m.y)));
  float limb = 0.26 + 0.74 * pow(mu, 0.72);
  float b = limb * (0.71 + 0.31 * cell) * (0.91 + 0.35 * sup) * (1.0 - 0.82 * min(1.0,spots));
  // faculae: bright patches near the limb
  b += act * 0.25 * smoothstep(0.35, 0.6, sup) * (1.0 - mu);
  // flare: a brief white burst at a hashed spot
  float ep = floor(uT * 0.7 + seed * 3.1);
  vec3 fd = normalize(hash33(vec3(ep, seed, 3.0)) - 0.5);
  float fk = fract(uT * 0.7 + seed * 3.1);
  float flare = act * exp(-pow(acos(clamp(dot(m, rotY(fd, 0.0)), -1.0, 1.0)) / 0.08, 2.0)) * exp(-fk * 9.0) * step(0.45, hash11(ep + seed));
  vec3 col = tempCol(T + 0.06 * (cell - 0.5)) * b * Q.z;
  col *= 1.0 + 0.105 * snoise(grain * 1.8 + eddy + uT * 0.27);
  col *= 1.0 - 0.45 * smoothstep(0.55, 1.0, T);
  col *= 0.9 + 0.2 * cell * smoothstep(0.5, 1.0, T);
  vec3 outc = col * 1.6 + vec3(1.0, 0.95, 0.85) * flare * 3.0;
  if (uH[i].x > 0.5) outc = tempCol(T) * (0.5 + 0.5 * pow(mu, 0.35)) * (0.97 + 0.03 * sup) * 1.5 * Q.z;   // a white dwarf: smooth and even
  return outc;
}

// the cut face: temperature rises inward; a flickering burning core; shells; a convection zone
vec3 cutFace(int i, vec3 q, float R) {
  vec4 Q = uQ[i], E = uE[i], G = uG[i];
  float r = length(q) / R, core = G.x, conv = G.y, shells = G.z, seed = Q.w;
  float Tq = 1.0 - r;
  vec3 col = heat(0.32 + 0.62 * Tq) * (0.7 + 0.9 * Tq * Tq);
  if (shells < -0.001) {
    // shell burning: an inert, grey helium core of radius -shells, a thin burning shell round it
    float rc = -shells;
    float sh = exp(-pow((r - rc) / 0.025, 2.0));
    vec3 cq = q / R * 90.0; vec3 cg = floor(cq);
    float fr = floor(uT * 30.0);
    float spark = step(0.86, hash13(cg + fr * 0.37 + seed)) * exp(-pow(length(cq - cg - 0.5), 2.0) * 6.0);
    col += vec3(1.0, 0.9, 0.75) * (sh * 3.0 + spark * sh * 8.0);
    if (r < rc) col = mix(C_GRAPHITE * 0.9, C_ASH * 0.8, 0.5 + 0.5 * fbm(q / R * 10.0, 2));
  } else if (shells > 0.5) {
    // onion: alternating bands, sharp edges, each shell a little hotter inward
    float k = floor(r * shells);
    float e = abs(fract(r * shells) - 0.5);
    col = heat(0.35 + 0.6 * (1.0 - k / shells)) * (0.8 + 0.6 * (1.0 - k / shells)) * (0.75 + 0.25 * step(0.5, mod(k, 2.0)));
    col *= 1.0 - 0.8 * smoothstep(0.47, 0.5, e);
    if (k < 0.5) col = mix(C_GRAPHITE * 0.7, C_ASH, 0.5 + 0.5 * fbm(q / R * 12.0 + uT, 2)); // the iron core: dead, grey
  } else {
    // radiative zone: fine concentric hairlines, a photon's random walk shimmer
    float rings = 1.0 - smoothstep(0.0, 0.08, abs(fract(r * 18.0) - 0.5) - 0.42);
    col *= 1.0 - 0.18 * rings * step(core, r) * step(r, conv);
    // convection zone: rolling cells
    if (r > conv) {
      float a = atan(q.y, length(q.xz));
      float rolls = sin((a * 14.0) + 3.0 * sin(r * 20.0 - uT * 0.8) + seed);
      float w = fbm(q / R * 6.0 + vec3(0.0, uT * 0.25, 0.0), 3);
      col *= 0.8 + 0.35 * rolls * w + 0.15 * w;
      col *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.004, abs(r - conv) - 0.003));
    }
    // the core: reactions far faster than anything else on screen
    if (r < core * 1.3) {
      float fr = floor(uT * 30.0);
      vec3 cq = q / R * 70.0;
      vec3 cg = floor(cq);
      float h = hash13(cg + fr * 0.37 + seed);
      vec3 cc = cg + 0.5 + 0.35 * (hash33(cg + fr) - 0.5);
      float d = length(cq - cc);
      float spark = step(0.9, h) * exp(-d * d * 6.0) * (1.0 - smoothstep(core * 0.6, core * 1.3, r));
      col += vec3(1.0, 0.9, 0.75) * spark * 6.0;
      col += C_EMBER * 1.2 * (1.0 - smoothstep(0.0, core, r)) * (0.85 + 0.15 * sin(uT * 37.0 + r * 40.0));
    }
  }
  return col;
}

void main() {
  vec2 px = FRAG_PX;
  vec2 ndc = (px / vec2(${FW.toFixed(1)}, ${FH.toFixed(4)})) * 2.0 - 1.0;
  vec3 rd = normalize(uCamF + ndc.x * ${(FW / FH).toFixed(6)} * uTan * uCamR + ndc.y * uTan * uCamU);
  float apx = 2.0 * uTan / ${FH.toFixed(4)};
  vec3 col = uBg;
  if (uSky > 0.0) {
    float s = sky(rd, apx, uSkySeed);
    col += C_BONE * s * 0.45 * uSky;
  }
  float tBest = 1e9; vec3 hitCol = vec3(0.0); bool hit = false;
  vec3 glow = vec3(0.0);
  for (int i = 0; i < ${MAXS}; i++) {
    if (i >= uN) break;
    vec3 c = uS[i].xyz; float R = uS[i].w;
    vec4 Q = uQ[i], E = uE[i];
    vec3 oc = uCamPos - c;
    float bq = dot(oc, rd), cq = dot(oc, oc) - R * R, disc = bq * bq - cq;
    float tc = -bq;                                            // closest approach along the ray
    vec3 pc = uCamPos + rd * tc - c;
    float bimp = length(pc);                                   // impact distance
    if (tc > 0.0) {
      // corona, streamers, prominences (only off the disc), and a minimum point so far stars stay visible
      float h = max(bimp - R, 0.0) / R;
      vec3 u1 = normalize(cross(rd, vec3(0.0, 1.0, 0.0001)));
      vec3 u2 = cross(u1, rd);
      float ang = atan(dot(pc, u2), dot(pc, u1));
      vec3 tc3 = tempCol(Q.x);
      float off = step(R, bimp);
      float cor = exp(-h * 9.0) * 0.21 + exp(-h * 2.0) * 0.025;
      vec2 radial = vec2(cos(ang),sin(ang));
      float rays = fbm(vec3(radial*18.,h*3.0-uT*0.38)+Q.w,3);
      float str = pow(sat(0.51 + 0.54 * fbm(vec3(radial*3.8,h*1.5-uT*0.15)+Q.w,3)+0.23*rays), 3.0) * exp(-h * 3.1) * 0.64;
      float prom = 0.0;
      for (int k = 0; k < 3; k++) {
        float per = 5.0 + 2.0 * float(k);
        float ph = uT / per + Q.w * 1.3 + float(k) * 0.37;
        float ep = floor(ph), fk = ph - ep;
        float a0 = hash11(ep * 7.1 + float(k) + Q.w) * 6.2831;
        float da = atan(sin(ang - a0), cos(ang - a0));
        float wa = 0.18 + 0.12 * hash11(ep + 3.0 + float(k));
        float x = da / wa;
        float Hh = (0.08 + 0.25 * hash11(ep + 9.0)) * sin(3.14159 * fk);
        float hc = Hh * sqrt(max(0.0, 1.0 - x * x));
        float th = 0.009 + 0.014 * Hh;
        hc += 0.016*fbm(vec2(x*3.5,uT*0.42+float(k)),3);
        prom += step(abs(x), 1.0) * exp(-pow(abs(h - hc) / th, 2.0)) * (0.6 + 0.4 * fbm(vec2(x * 4.0, uT * 0.6 + float(k)), 2)) * sin(3.14159 * fk);
      }
      float dpx = (bimp / tc) / apx;                           // impact in screen px
      // the point keeps an unresolved star visible; once its disc spans a few px it would read as a white dot on it
      float rpx = (R / tc) / apx;
      float point = (exp(-dpx * dpx / 4.0) * 1.5 + exp(-dpx / 5.0) * 0.06) * (1.0 - smoothstep(2.0, 6.0, rpx));
      glow += tc3 * (off * (cor + str * (1.0 - uH[i].x)) * E.z + off * prom * Q.y * 1.4) + tempCol(Q.x + 0.15) * point * E.z * Q.z;
    }
    if (disc <= 0.0) continue;
    float sq = sqrt(disc);
    float t0 = -bq - sq, t1 = -bq + sq;
    if (t1 <= 0.0) continue;
    t0 = max(t0, 0.0);
    vec3 col1 = vec3(0.0); float tt = t0; bool ok = true;
    vec3 p = uCamPos + rd * t0 - c;
    if (E.x > 0.5) {
      // cut-away: remove the wedge x > 0 && z > 0 of the star frame turned by E.y
      vec3 lo = rotY(p, -E.y), ld = rotY(rd, -E.y);
      if (lo.x > 0.0 && lo.z > 0.0) {
        ok = false;
        float best = 1e9;
        // plane x = 0 (face with z > 0)
        if (abs(ld.x) > 1e-5) { float s = -lo.x / ld.x; vec3 qq = lo + ld * s; if (s > 0.0 && t0 + s < t1 && qq.z >= 0.0 && length(qq) <= R) best = min(best, s); }
        if (abs(ld.z) > 1e-5) { float s = -lo.z / ld.z; vec3 qq = lo + ld * s; if (s > 0.0 && t0 + s < t1 && qq.x >= 0.0 && length(qq) <= R) best = min(best, s); }
        if (best < 1e8) { ok = true; tt = t0 + best; col1 = cutFace(i, rotY(lo + ld * best, E.y), R); }
      } else col1 = surface(i, normalize(p), max(dot(normalize(p), -rd), 0.0));
    } else col1 = surface(i, normalize(p), max(dot(normalize(p), -rd), 0.0));
    if (ok && tt < tBest) { tBest = tt; hitCol = col1; hit = true; }
  }
  if (hit) col = hitCol;
  col += glow;
  fragColor = vec4(col, 1.0);
}`;

export function starsPass() {
  const arr = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
  return new FSPass(STARS_FRAG, {
    uCamPos: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() }, uCamF: { value: new THREE.Vector3() },
    uTan: { value: 0.3 }, uT: { value: 0 }, uN: { value: 0 }, uSky: { value: 1 }, uSkySeed: { value: 1 },
    uS: { value: arr(MAXS) }, uQ: { value: arr(MAXS) }, uE: { value: arr(MAXS) }, uG: { value: arr(MAXS) }, uH: { value: arr(MAXS) },
    uBg: { value: new THREE.Vector3(...LIN.ink) },
  });
}
/** Render stars (and the sky) with the view's camera into out. */
export function drawStars(pass: FSPass, renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, t: number, stars: Star3[], o: { sky?: number; skySeed?: number; bg?: [number, number, number] } = {}) {
  const u = pass.u;
  view.uniforms(u);
  u.uT!.value = t; u.uSky!.value = o.sky ?? 1; u.uSkySeed!.value = o.skySeed ?? 1;
  (u.uBg!.value as THREE.Vector3).set(...(o.bg ?? LIN.ink));
  const n = Math.min(MAXS, stars.length);
  u.uN!.value = n;
  for (let i = 0; i < n; i++) {
    const s = stars[i]!;
    (u.uS!.value as THREE.Vector4[])[i]!.set(s.c.x, s.c.y, s.c.z, Math.max(1e-6, s.R));
    (u.uQ!.value as THREE.Vector4[])[i]!.set(s.temp ?? 0.35, s.act ?? 0.6, s.bright ?? 1, s.seed ?? i * 1.7);
    (u.uE!.value as THREE.Vector4[])[i]!.set(s.cut ?? 0, s.cutYaw ?? 0, s.glow ?? 1, s.spin ?? 0);
    (u.uG!.value as THREE.Vector4[])[i]!.set(s.core ?? 0.25, s.conv ?? 0.71, s.shells ?? 0, s.boil ?? 1);
    (u.uH!.value as THREE.Vector4[])[i]!.set(s.smooth ? 1 : 0, 0, 0, 0);
  }
  pass.render(renderer, out);
}

// ------------------------------------------------------------------ the age clock (the video's counter)
/** Years as a short string: 10 kyr, 40 Myr, 4.6 Gyr. */
export function fmtYears(y: number) {
  if (y < 1) { const sec = y * 365.25 * 86400; return sec >= 86400 ? `${Math.round(sec / 86400)} days` : sec >= 3600 ? `${(sec / 3600).toFixed(1)} h` : `${sec.toFixed(sec < 10 ? 1 : 0)} s`; }
  if (y < 1e3) return `${y.toFixed(0)} yr`;
  if (y < 1e6) return `${(y / 1e3).toFixed(y < 1e4 ? 1 : 0)} kyr`;
  if (y < 1e9) return `${(y / 1e6).toFixed(y < 1e7 ? 1 : 0)} Myr`;
  return `${(y / 1e9).toFixed(y < 1e11 ? 2 : 0)} Gyr`;
}
/** The age clock, top right: a big age and, under it, how fast time runs (the label is kept for real-time moments).
 *  In portrait it sits above the band, centred and larger, where a phone has room for it. */
export function clock(c: C2, age: number, rate: number, k = 1, label = 'AGE') {
  if (k <= 0) return;
  void label;
  c.save();
  c.globalAlpha = k;
  const z = PORTRAIT ? 1.5 : 1, x = PORTRAIT ? W / 2 : W - 96, y = PORTRAIT ? 470 - BAND_Y : 120;
  c.textAlign = PORTRAIT ? 'center' : 'right';
  c.font = font(F.archivo(100, 800), 60 * z); c.fillStyle = rgba('bone');
  c.fillText(fmtYears(age), x, y);
  const real = rate <= 1 / 3.15e7 * 1.5;
  c.font = font(F.archivo(100, 700), 28 * z); c.fillStyle = rgba(real ? 'signal' : 'ash');
  c.fillText(real ? 'REAL TIME' : `${fmtYears(rate)} / s`, x, y + 42 * z);
  c.restore();
}

/** True when the sphere (centre o, radius R) hides point p from the camera. */
export function occluded(v: View, p: P3, o: P3, R: number) {
  const c = v.c.pos;
  const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
  const L = Math.hypot(dx, dy, dz); if (L < 1e-6) return false;
  const rx = dx / L, ry = dy / L, rz = dz / L;
  const ox = c.x - o.x, oy = c.y - o.y, oz = c.z - o.z;
  const b = ox * rx + oy * ry + oz * rz, cc = ox * ox + oy * oy + oz * oz - R * R, disc = b * b - cc;
  if (disc <= 0) return false;
  const t0 = -b - Math.sqrt(disc);
  return t0 > 0 && t0 < L;
}
/** n roughly even unit directions (Fibonacci sphere). */
export function sphereDirs(n: number): P3[] {
  const out: P3[] = [], ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * ga;
    out.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r });
  }
  return out;
}

/** Gaia DR3 samples (assets/hr.json): field stars [BP−RP, M_G] and the old open cluster M67 [BP−RP, G]. */
export type HRData = { field: [number, number][]; m67: [number, number][] };
let hrCache: Promise<HRData> | null = null;
export const loadHR = () => (hrCache ??= fetch('/assets/hr.json').then((r) => r.json() as Promise<HRData>));

/** Gaia field stars on the theorist's HR diagram: Teff from BP−RP (a colour–temperature relation good to ~5 %), L from
 *  M_G with a rough bolometric correction. Good enough to put real stars in the right places on the plates. */
export function gaiaToTL(hr: HRData, n = 2000): { lt: number; ll: number; c: number }[] {
  const out: { lt: number; ll: number; c: number }[] = [];
  const step = Math.max(1, Math.floor(hr.field.length / n));
  for (let i = 0; i < hr.field.length; i += step) {
    const [c, M] = hr.field[i]!;
    const th = 0.4929 + 0.5092 * c - 0.0353 * c * c;
    if (th <= 0.2) continue;
    const T = 5040 / th;
    const bc = c < 1 ? 0.06 : 0.06 - 0.6 * Math.pow(c - 1, 1.6);
    out.push({ lt: Math.log10(T), ll: (4.74 - (M + bc)) / 2.5, c });
  }
  return out;
}
