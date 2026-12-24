// Camera, projection and star colours shared by every scene.
import * as THREE from 'three';
import { FW, FH, H, BAND_Y, PORTRAIT } from '../engine/gl';
import { clamp, ease, lerp, prog } from '../engine/util';
import { BB_LUT } from './_bb_lut';

export type P3 = { x: number; y: number; z: number };
export type Cam = { pos: P3; tgt: P3; roll: number; fov: number };
export type RGB = [number, number, number];
export const p3 = (x = 0, y = 0, z = 0): P3 => ({ x, y, z });
export const add3 = (a: P3, b: P3): P3 => p3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub3 = (a: P3, b: P3): P3 => p3(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul3 = (a: P3, k: number): P3 => p3(a.x * k, a.y * k, a.z * k);
export const dot3 = (a: P3, b: P3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross3 = (a: P3, b: P3): P3 => p3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len3 = (a: P3) => Math.hypot(a.x, a.y, a.z);
export const norm3 = (a: P3): P3 => mul3(a, 1 / (len3(a) || 1));
export const lerp3 = (a: P3, b: P3, k: number): P3 => p3(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
/** Position orbiting tgt: yaw about +y (0 = on +z), pitch up from the xz plane. */
export const orbit = (tgt: P3, yaw: number, pitch: number, d: number): P3 => p3(tgt.x + Math.sin(yaw) * Math.cos(pitch) * d, tgt.y + Math.sin(pitch) * d, tgt.z + Math.cos(yaw) * Math.cos(pitch) * d);
export const orbCam = (tgt: P3, yaw: number, pitch: number, d: number, fov = 35, roll = 0): Cam => ({ pos: orbit(tgt, yaw, pitch, d), tgt, roll, fov });
export const lerpCam = (a: Cam, b: Cam, k: number): Cam => ({ pos: lerp3(a.pos, b.pos, k), tgt: lerp3(a.tgt, b.tgt, k), roll: lerp(a.roll, b.roll, k), fov: lerp(a.fov, b.fov, k) });
export function camKeys(t: number, ks: [number, Cam, ((x: number) => number)?][]): Cam {
  if (t <= ks[0]![0]) return ks[0]![1];
  for (let i = 1; i < ks.length; i++) { const [t1, c1, fn] = ks[i]!; if (t < t1) { const [t0, c0] = ks[i - 1]!; return lerpCam(c0, c1, prog(t, t0, t1, fn ?? ease.inOutCubic)); } }
  return ks[ks.length - 1]![1];
}
/** Orbit parameters blended key to key (yaw, pitch, log distance …): smooth dives over many orders of magnitude. */
export type OKey = { t: number; tgt?: P3; yaw: number; pitch: number; d: number; fov?: number; roll?: number; e?: (x: number) => number };
export function orbKeys(t: number, ks: OKey[]): Cam {
  let i = 0; while (i < ks.length - 1 && t >= ks[i + 1]!.t) i++;
  const a = ks[i]!, b = ks[Math.min(i + 1, ks.length - 1)]!, k = a === b ? 0 : prog(t, a.t, b.t, b.e ?? ease.inOutSine), O = p3();
  return orbCam(lerp3(a.tgt ?? O, b.tgt ?? O, k), lerp(a.yaw, b.yaw, k), lerp(a.pitch, b.pitch, k), Math.exp(lerp(Math.log(a.d), Math.log(b.d), k)), lerp(a.fov ?? 35, b.fov ?? 35, k), lerp(a.roll ?? 0, b.roll ?? 0, k));
}

/** A camera flight through keys in time: position, target, roll and lens follow one smooth curve (no stop at a key unless `stop`). */
export type FKey = { t: number; pos: P3; tgt: P3; roll?: number; fov?: number; stop?: boolean };
export function fly(t: number, ks: FKey[]): Cam {
  const f = (k: FKey) => [k.pos.x, k.pos.y, k.pos.z, k.tgt.x, k.tgt.y, k.tgt.z, k.roll ?? 0, k.fov ?? 38], n = ks.length, out = (a: number[]): Cam => ({ pos: p3(a[0], a[1], a[2]), tgt: p3(a[3], a[4], a[5]), roll: a[6]!, fov: a[7]! });
  if (t <= ks[0]!.t) return out(f(ks[0]!)); if (t >= ks[n - 1]!.t) return out(f(ks[n - 1]!)); let i = 0; while (t >= ks[i + 1]!.t) i++;
  const m = (j: number) => { const k = ks[j]!; if (j <= 0 || j >= n - 1 || k.stop) return f(k).map(() => 0); const a = f(ks[j - 1]!), b = f(k), c = f(ks[j + 1]!), h0 = k.t - ks[j - 1]!.t, h1 = ks[j + 1]!.t - k.t; return b.map((_, q) => (((b[q]! - a[q]!) / h0) * h1 + ((c[q]! - b[q]!) / h1) * h0) / (h0 + h1)); };
  const a = f(ks[i]!), b = f(ks[i + 1]!), h = ks[i + 1]!.t - ks[i]!.t, u = (t - ks[i]!.t) / h, ma = m(i), mb = m(i + 1), u2 = u * u, u3 = u2 * u; return out(a.map((v, q) => (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * h * ma[q]! + (3 * u2 - 2 * u3) * b[q]! + (u3 - u2) * h * mb[q]!));
}

// ---- the shots of the film (preview 4, after measuring the camera of the p-doom video: it holds or creeps one way, then makes one quick move or a hard cut; it never swings back)
/** Where a camera stands: it looks at tgt from yaw / pitch, at distance d. */
export type Pose = { tgt?: P3; yaw?: number; pitch?: number; d: number; fov?: number; roll?: number };
/** From t on the camera goes from a to b, one way and at an even speed (or eased by e), until the next shot begins. The next shot is a hard cut, unless it has `snap`: then the camera
 *  moves over to it within so many seconds (0: it starts where the last one ended). page: at which part of the shot the page (line and words) is seen flat (0..1, default: the middle angle, the nearest distance), or 'cam': it stays fixed to the camera. */
export interface Shot { t: number; a: Pose; b?: Pose; snap?: number; e?: (x: number) => number; page?: number | 'cam' | 'late' }
/** Every hard cut of the film (seconds), in order: scene starts (_overlay.ts) and the cuts inside the scenes (Shots). The engine keeps motion blur from mixing the two sides. */
export const CUTS: number[] = [];
export const addCuts = (t: number[]) => { for (const x of t) if (!CUTS.some((c) => Math.abs(c - x) < 1e-4)) CUTS.push(x); CUTS.sort((a, b) => a - b); };
/** The last cut at or before t and the first one after it. */
export const cutAround = (t: number): [number, number] => { let a = 0; for (const c of CUTS) { if (c > t) return [a, c]; a = c; } return [a, FILM.end]; };
/** The length of the film (set by _overlay.ts). */
export const FILM = { end: 300 };
export const poseCam = (p: Pose): Cam => orbCam(p.tgt ?? p3(), p.yaw ?? 0, p.pitch ?? 0, p.d, p.fov ?? 38, p.roll ?? 0);
export const mixPose = (a: Pose, b: Pose, k: number): Pose => ({ tgt: lerp3(a.tgt ?? p3(), b.tgt ?? p3(), k), yaw: lerp(a.yaw ?? 0, b.yaw ?? 0, k), pitch: lerp(a.pitch ?? 0, b.pitch ?? 0, k), d: Math.exp(lerp(Math.log(a.d), Math.log(b.d), k)), fov: lerp(a.fov ?? 38, b.fov ?? 38, k), roll: lerp(a.roll ?? 0, b.roll ?? 0, k) });
/** A pose given by where the camera is and what it looks at. */
export const look = (pos: P3, tgt: P3, fov = 38, roll = 0): Pose => { const v = sub3(pos, tgt), d = len3(v); return { tgt, yaw: Math.atan2(v.x, v.z), pitch: Math.asin(v.y / d), d, fov, roll }; };
/** The ease of a quick move: soft start, fast middle, long soft landing. */
export const glide = (u: number) => { const s = u * u * (3 - 2 * u); return 1 - (1 - s) ** 2.2; };
/** When each sung phrase starts (filled by _over.ts). The camera takes a soft step forward on every one. */
export const STEPS: number[] = [];
/** How far a shot travels, compared with what is written in the lists of shots (their framing was set first, with small moves). */
const TRAVEL = 2.5;
/** and how far the picture drifts to one side meanwhile (fraction of the frame's width), the same way as the background: a slow tracking shot */
const DRIFT = 0.085;
const far = (m: Pose, p: Pose, k: number): Pose => ({ tgt: lerp3(m.tgt!, p.tgt ?? p3(), k), yaw: lerp(m.yaw!, p.yaw ?? 0, k), pitch: lerp(m.pitch!, p.pitch ?? 0, k), d: Math.exp(lerp(Math.log(m.d), Math.log(p.d), k)), fov: p.fov ?? 38, roll: lerp(m.roll!, p.roll ?? 0, k) });
/** One long take: the camera glides through these poses, easing in and out of every one (the camera of preview 2). The first pose is a hard cut (or the start of the scene). */
export const take = (k: (Pose & { t: number; e?: (x: number) => number })[]): Shot[] => k.slice(1).map((b, i) => ({ t: k[i]!.t, a: k[i]!, b, snap: i ? 0 : undefined, e: b.e ?? ease.inOutSine, page: 'late' as const }));
/** In a long take the page goes with the camera, a moment late, so that line and words turn a little in the space: seconds, and the most (rad). */
const LATE = 0.8, TURN = 0.11;
export class Shots {
  /** the shots that also drift: plain ones between two cuts */
  private drift: number[];
  constructor(readonly s: Shot[], readonly end: number) { this.drift = s.map((q, i) => (q.b && !q.e && q.page === undefined && q.snap === undefined && s[i + 1]?.snap === undefined ? ((q.b.yaw ?? 0) >= (q.a.yaw ?? 0) ? -DRIFT : DRIFT) : 0)); addCuts(s.filter((q, i) => i > 0 && q.snap === undefined).map((q) => q.t));
    s.forEach((q, i) => { if (q.b && !q.e && q.page === undefined) { const m = mixPose(q.a, q.b, 0.5); q.a = far(m, q.a, TRAVEL); q.b = far(m, q.b, TRAVEL); } if (q.snap === 0 && i > 0) q.a = s[i - 1]!.b ?? s[i - 1]!.a; });   // a plain shot travels further; snap 0 starts where the last shot ended
  }
  index(t: number) { let i = 0; while (i < this.s.length - 1 && t >= this.s[i + 1]!.t) i++; return i; }
  /** how much of shot i's way is done at t: even, plus a soft step at the start of each phrase inside the shot; always forward */
  private way(i: number, t: number) {
    const s = this.s[i]!, t1 = this.s[i + 1]?.t ?? this.end, v = (t - s.t) / (t1 - s.t); if (s.e) return s.e(clamp(v)); let n = 0, k = 0; for (const q of STEPS) if (q > s.t + 0.5 && q < t1 - 0.35) { n++; k += glide(clamp((t - q + 0.10) / 0.50)); } return n ? 0.60 * v + (0.40 * k) / n : v;
  }
  private own(i: number, t: number, page = false): Pose { const s = this.s[i]!; if (!s.b) return s.a; if (page && s.page !== 'cam') return this.flat(s);
    const k = this.way(i, t), p = mixPose(s.a, s.b, k), w = this.drift[i]! * (k - 0.5) * 2 * p.d * Math.tan((p.fov! * Math.PI) / 360) * (16 / 9); if (w) p.tgt = p3(p.tgt!.x + Math.cos(p.yaw!) * w, p.tgt!.y, p.tgt!.z - Math.sin(p.yaw!) * w); return p; }
  /** the page is laid out for the middle angle of the shot, as seen from its nearest distance, so that no word leaves the frame while the camera comes nearer */
  private flat(s: Shot): Pose { if (typeof s.page === 'number') return mixPose(s.a, s.b!, s.e ? s.e(s.page) : s.page); return { ...mixPose(s.a, s.b!, 0.5), d: Math.min(s.a.d, s.b!.d) }; }
  private late(t: number, i: number): Pose { let j = i; while (j > 0 && this.s[j]!.snap !== undefined) j--; const p = this.pose(t, false, i), q = this.pose(Math.max(this.s[j]!.t, t - LATE)), f = (a = 0, b = 0) => a + TURN * Math.tanh((b - a) / TURN); return { ...p, yaw: f(p.yaw, q.yaw), pitch: f(p.pitch, q.pitch) }; }
  pose(t: number, page = false, i = this.index(t)): Pose { if (page && this.s[i]!.page === 'late') return this.late(t, i); const s = this.s[i]!, p = this.own(i, t, page), w = s.snap === undefined || i === 0 ? 0 : page ? Math.max(s.snap, 0.6) : s.snap; return t >= s.t + w ? p : mixPose(this.pose(t, page, i - 1), p, glide((t - s.t) / w)); }
  /** the camera at t */
  cam(t: number) { return poseCam(this.pose(t)); }
  /** the camera the page is laid out for: it stands still during a shot */
  ref(t: number) { return poseCam(this.pose(t, true)); }
}

export type Proj = { x: number; y: number; s: number; w: number };
export const frameTan = (fov: number) => Math.tan((fov * Math.PI) / 360) * (FH / H);
export class View {
  cam = new THREE.PerspectiveCamera(35, FW / FH, 0.001, 20000);
  vp = new THREE.Matrix4(); private v4 = new THREE.Vector4();
  c: Cam = { pos: p3(0, 0, 10), tgt: p3(), roll: 0, fov: 35 };
  r = new THREE.Vector3(); u = new THREE.Vector3(); f = new THREE.Vector3();
  set(c: Cam, near = 0.001, far = 20000) {
    this.c = c; const m = this.cam;
    m.near = near; m.far = far;
    m.fov = PORTRAIT ? (Math.atan(frameTan(c.fov)) * 360) / Math.PI : c.fov; m.position.set(c.pos.x, c.pos.y, c.pos.z);
    m.up.set(Math.sin(c.roll), Math.cos(c.roll), 0); m.lookAt(c.tgt.x, c.tgt.y, c.tgt.z);
    m.updateProjectionMatrix(); m.updateMatrixWorld(true);
    this.vp.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse);
    m.matrixWorld.extractBasis(this.r, this.u, this.f); this.f.negate();
    return this;
  }
  /** Layout px of a world point; s = px per world unit at its depth; null behind the camera. */
  proj(p: P3): Proj | null {
    const v = this.v4.set(p.x, p.y, p.z, 1).applyMatrix4(this.vp);
    if (v.w <= 1e-6) return null;
    return { x: (v.x / v.w * 0.5 + 0.5) * FW, y: (1 - (v.y / v.w * 0.5 + 0.5)) * FH - BAND_Y, s: H / (2 * Math.tan((this.c.fov * Math.PI) / 360) * v.w), w: v.w };
  }
  /** Fill the uniforms of CAM_GLSL. */
  uniforms(u: Record<string, THREE.IUniform>) {
    (u.uCamPos!.value as THREE.Vector3).set(this.c.pos.x, this.c.pos.y, this.c.pos.z);
    (u.uCamR!.value as THREE.Vector3).copy(this.r); (u.uCamU!.value as THREE.Vector3).copy(this.u); (u.uCamF!.value as THREE.Vector3).copy(this.f);
    u.uTan!.value = frameTan(this.c.fov);
  }
}
export const camUniforms = () => ({ uCamPos: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() }, uCamF: { value: new THREE.Vector3() }, uTan: { value: 0.3 }, uT: { value: 0 } });
/** GLSL: camera uniforms and the ray of this pixel (ro, rd); apx = angular size of a pixel. */
export const CAM_GLSL = /* glsl */ `
uniform vec3 uCamPos, uCamR, uCamU, uCamF; uniform float uTan, uT;
vec3 camRay() { vec2 n = (FRAG_PX / vec2(${FW.toFixed(1)}, ${FH.toFixed(4)})) * 2.0 - 1.0; return normalize(uCamF + n.x * ${(FW / FH).toFixed(6)} * uTan * uCamR + n.y * uTan * uCamU); }
float pixelAngle() { return 2.0 * uTan / ${FH.toFixed(4)}; }`;

// ---- star colours: the hue of a blackbody (max channel 1), saturation raised (power SAT), as in most star images
const SAT = 2.1;
export function bb(T: number): RGB {
  const q = clamp((Math.log10(Math.max(T, 1000)) - 3) / 2) * 63, i = Math.min(62, Math.floor(q)), f = q - i, a = BB_LUT[i]!, b = BB_LUT[i + 1]!;
  return [0, 1, 2].map((k) => Math.pow(lerp(a[k]!, b[k]!, f), SAT)) as RGB;
}
let bbTex: THREE.DataTexture | null = null;
/** The same as a texture: x = (log10 T − 3) / 2. GLSL: BB_GLSL, uniform sampler2D uBB. */
export function bbTexture() {
  if (bbTex) return bbTex;
  const n = 256, d = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const c = bb(10 ** (3 + (2 * i) / (n - 1))); d.set([...c, 1], i * 4); }
  bbTex = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat, THREE.FloatType); bbTex.minFilter = bbTex.magFilter = THREE.LinearFilter; bbTex.needsUpdate = true;
  return bbTex;
}
export const BB_GLSL = /* glsl */ `
uniform sampler2D uBB;
vec3 bb(float T) { return texture(uBB, vec2(clamp((log(max(T, 1000.0)) / 2.302585 - 3.0) * 0.5, 0.0, 1.0) * 0.99609 + 0.00195, 0.5)).rgb; }`;

/** True when the sphere (centre o, radius R) hides p from the camera. */
export function occluded(v: View, p: P3, o: P3, R: number) {
  const c = v.c.pos, d = sub3(p, c), L = len3(d); if (L < 1e-9) return false;
  const r = mul3(d, 1 / L), q = sub3(c, o), b = dot3(q, r), cc = dot3(q, q) - R * R, disc = b * b - cc;
  if (disc <= 0) return false;
  const t0 = -b - Math.sqrt(disc); return t0 > 0 && t0 < L;
}
export function sphereDirs(n: number): P3[] {
  const ga = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: n }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * ga; return p3(Math.cos(a) * r, y, Math.sin(a) * r); });
}
/** Smoothly interpolate a table y(x) (x ascending). */
export function interp(xs: ArrayLike<number>, ys: ArrayLike<number>, x: number) {
  const n = xs.length; if (x <= xs[0]!) return ys[0]!; if (x >= xs[n - 1]!) return ys[n - 1]!;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m]! <= x) lo = m; else hi = m; }
  return lerp(ys[lo]!, ys[hi]!, (x - xs[lo]!) / (xs[hi]! - xs[lo]! || 1));
}
