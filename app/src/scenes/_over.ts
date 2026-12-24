// What lies over every scene: THE LINE, the words that stand on it, its label, one number or equation, and her age.
// Scenes hand in the curve the line is in their shot (layout px, left to right). Where two scenes overlap, the new curve is drawn in from the
// left behind a moving front, so the line is never cut. The engine calls begin / scene / draw for each (sub-)frame.
//
// The line is a string under tension: a word that lands on it dents it, and the dent runs away both ways; every beat sends a pulse of light along it.
// The PEN is the voice: a spark that runs along the line, writes each letter as it is sung and flies ahead to the next word.
// A `Space` puts line and words into the 3D world: layout px on a plane (or round a ring) that a moving camera sees in true perspective.
// The camera is steady: in each shot it goes one way, slowly (Shots in _cam.ts). The picture is cut on the beat; the line is not: over every cut it springs from the shape it
// had to the new one (`carry`), and it is only broken at "let go".
import * as THREE from 'three';
import { Layer2D, W, H, PORTRAIT, type Compositor } from '../engine/gl';
import { rgba } from '../engine/palette';
import { F, font, layout, measure } from '../engine/type';
import { clamp, ease, frameIdx, hash, lerp, prog, pulse, smoothstep, TAU } from '../engine/util';
import type { AudioData } from '../engine/audio';
import type { Lyrics, Word } from '../engine/lyrics';
import { GlowLines } from './_glow';
import { CUTS, STEPS, Shots, View, cutAround, orbCam, type Cam, type P3, type RGB } from './_cam';
import { PHRASES, type Phrase } from './_phrases';

export interface LP { x: number; y: number; k?: number; w?: number }
/** A place in the world for layout px: at(x, y, z) in world units (z px towards the viewer), seen through v. */
export interface Space { v: View; at(x: number, y: number, z?: number): P3 }
export interface LineOpts {
  label?: string; labelSide?: 'l' | 'r'; labelK?: number; labelDy?: number;
  vib?: number;               // how hard it vibrates (default: a little, with the music)
  modes?: number[];           // which harmonics
  I?: number;                 // brightness
  dent?: number;              // how much landing words dent the line (default 1; 0 when the words stand elsewhere)
  textDy?: number;            // lift of the words above the line, px
  text?: LP[] | ((ph: Phrase) => LP[]);   // another path for the words (when the curve itself is too steep to read on)
  space?: Space;              // the line and the words live here
  words?: Space | ((ph: Phrase) => Space | undefined);   // the words live here instead (undefined: flat on the screen)
  pen?: number;               // brightness of the pen (0: none)
  penAt?: { x: number; y: number };   // the pen is somewhere else (layout px)
  raw?: boolean;              // pts are 700 screen points already (toScreen, mixLine)
  drawn?: number;             // the line exists only up to this x (layout px): the pen draws it
  faint?: number;             // brightness of the part that is not drawn yet
}
type Feed = { q: LP[]; tq: LP[]; o: LineOpts; mix: number };
type SP = { x: number; y: number; k: number; w: number; ok: boolean; lx: number; g?: number };
const N = 700, NEAR = 0.02;
const SIG: RGB = [1.0, 0.16, 0.022], HOT: RGB = [1.0, 0.62, 0.32];

/** n points of a polyline, evenly spread along x if it runs left to right, else along its length. */
export function resample(p: LP[], n = N): LP[] {
  let mono = true; for (let i = 1; i < p.length; i++) if (p[i]!.x < p[i - 1]!.x) { mono = false; break; }
  const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1]! + (mono ? p[i]!.x - p[i - 1]!.x + 1e-6 : Math.hypot(p[i]!.x - p[i - 1]!.x, p[i]!.y - p[i - 1]!.y) + 1e-6));
  const T = s[s.length - 1]!, out: LP[] = []; let j = 0;
  for (let i = 0; i < n; i++) {
    const u = (T * i) / (n - 1); while (j < p.length - 2 && s[j + 1]! < u) j++;
    const a = p[j]!, b = p[j + 1]!, k = clamp((u - s[j]!) / (s[j + 1]! - s[j]!));
    out.push({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), k: lerp(a.k ?? 1, b.k ?? 1, k), w: lerp(a.w ?? 1, b.w ?? 1, k) });
  }
  return out;
}
/** A curve that lives in a Space, as 700 points on the screen (k = 0 behind the camera): to blend two lines that live in different places. */
export function toScreen(pts: LP[], sp?: Space, even = true): LP[] {
  const q = even || pts.length !== N ? resample(pts) : pts; if (!sp) return q; let last: LP = { x: -80, y: 0, k: 0, w: 1 };
  return q.map((p) => { const a = sp.v.proj(sp.at(p.x, p.y)), b = sp.v.proj(sp.at(p.x, p.y - 10)); if (!a || !b || a.w < NEAR) return { ...last, k: 0 }; return (last = { x: a.x, y: a.y, k: p.k ?? 1, w: (p.w ?? 1) * Math.min(8, Math.hypot(a.x - b.x, a.y - b.y) / 10) }); });
}
/** One layout point of a Space on the screen (s: scale there). */
export function pt(sp: Space | undefined, x: number, y: number): { x: number; y: number; s: number } | null { if (!sp) return { x, y, s: 1 }; const a = sp.v.proj(sp.at(x, y)), b = sp.v.proj(sp.at(x, y - 10)); return a && b && a.w > NEAR ? { x: a.x, y: a.y, s: Math.hypot(a.x - b.x, a.y - b.y) / 10 } : null; }
/** Two lines on the screen (toScreen), blended: k = 0..1, drawn in from the left. */
export const mixLine = (a: LP[], b: LP[], k: number): LP[] => k <= 0 ? a : k >= 1 ? b : a.map((p, i) => { const q = b[i]!, f = smoothstep(0, 1, (k * 1.5 - i / (N - 1)) / 0.5); return { x: lerp(p.x, q.x, f), y: lerp(p.y, q.y, f), k: lerp(p.k ?? 1, q.k ?? 1, f), w: lerp(p.w ?? 1, q.w ?? 1, f) }; });
/** 700 values of x, crowded into [a, b], thin outside it up to x0 and x1. */
export const spread = (x0: number, a: number, b: number, x1: number): number[] => Array.from({ length: N }, (_, i) => { const u = i / (N - 1); return u < 0.1 ? a - (a - x0) * (1 - u / 0.1) ** 3 : u > 0.9 ? b + (x1 - b) * ((u - 0.9) / 0.1) ** 3 : lerp(a, b, (u - 0.1) / 0.8); });
export const flat = (y: number, x0 = -80, x1 = 2000): LP[] => [{ x: x0, y }, { x: x1, y }];
/** A curve y(x) over the frame's width. */
export const curve = (f: (x: number) => number, x0 = -80, x1 = 2000, n = 520): LP[] => Array.from({ length: n + 1 }, (_, i) => { const x = lerp(x0, x1, i / n); return { x, y: f(x) }; });
/** y of a left-to-right path at x. */
const yAt = (q: LP[], x: number) => { let lo = 0, hi = q.length - 1; if (x <= q[0]!.x) return q[0]!.y; if (x >= q[hi]!.x) return q[hi]!.y; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (q[m]!.x <= x) lo = m; else hi = m; } const a = q[lo]!, b = q[hi]!; return lerp(a.y, b.y, (x - a.x) / (b.x - a.x || 1)); };

/** Layout px on the plane through ref's target that faces ref: with v = ref the picture is unchanged; when v moves, line and words turn in true
 *  perspective with the scene. `near` (world units) brings the plane nearer to ref than the target, `yaw`/`pitch` turn the plane about the point `mid` (layout x). */
export function hang(v: View, ref: Cam, near = 0, yaw = 0, pitch = 0, mid = W / 2): Space {
  let fx = ref.tgt.x - ref.pos.x, fy = ref.tgt.y - ref.pos.y, fz = ref.tgt.z - ref.pos.z; const D = Math.hypot(fx, fy, fz); fx /= D; fy /= D; fz /= D;
  const ux0 = Math.sin(ref.roll), uy0 = Math.cos(ref.roll); let rx = fy * 0 - fz * uy0, ry = fz * ux0 - fx * 0, rz = fx * uy0 - fy * ux0; const rl = Math.hypot(rx, ry, rz); rx /= rl; ry /= rl; rz /= rl;
  const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx, d = D - near, s = (2 * Math.tan((ref.fov * Math.PI) / 360) * d) / H, ox = ref.pos.x + fx * d, oy = ref.pos.y + fy * d, oz = ref.pos.z + fz * d;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const m0 = (mid - W / 2) * s; return { v, at: (x, y, z = 0) => { const a = (x - mid) * s, b = (H / 2 - y) * s, c = z * s, b1 = b * cp - c * sp, c1 = b * sp + c * cp, a2 = m0 + a * cy + c1 * sy, c2 = -a * sy + c1 * cy; return { x: ox + rx * a2 + ux * b1 - fx * c2, y: oy + ry * a2 + uy * b1 - fy * c2, z: oz + rz * a2 + uz * b1 - fz * c2 }; } };
}
const SCREEN = () => new View().set(PAGE);
/** Words round a circle on the screen (centre and radius in px), over its top, feet on the circle: layout x0 stands at the top. */
export function arc(cx: number, cy: number, R: number, x0: number, Y0: number): Space { return { v: SCREEN(), at: (x, y, z = 0) => { const a = Math.PI / 2 - (x - x0) / R, q = R + (Y0 - y); return { x: (cx + Math.cos(a) * q - 960) / 100, y: (540 - cy + Math.sin(a) * q) / 100, z: z / 100 }; } }; }
/** The same, inside the bottom of the circle, feet on it. */
export function bowl(cx: number, cy: number, R: number, x0: number, Y0: number): Space { return { v: SCREEN(), at: (x, y, z = 0) => { const a = -Math.PI / 2 + (x - x0) / R, q = R - (Y0 - y); return { x: (cx + Math.cos(a) * q - 960) / 100, y: (540 - cy + Math.sin(a) * q) / 100, z: z / 100 }; } }; }
/** Words round a circle in the world: layout x runs along the arc (px at radius R0 px), y = Y0 is the circle, smaller y is further along `up`. */
export function ring(v: View, c: P3, e1: P3, e2: P3, up: P3, R: number, R0: number, x0: number, Y0: number, a0: number, dir = 1): Space {
  const s = R / R0; return { v, at: (x, y, z = 0) => { const a = a0 + (dir * (x - x0)) / R0, h = (Y0 - y) * s, q = R + z * s, ca = Math.cos(a) * q, sa = Math.sin(a) * q; return { x: c.x + e1.x * ca + e2.x * sa + up.x * h, y: c.y + e1.y * ca + e2.y * sa + up.y * h, z: c.z + e1.z * ca + e2.z * sa + up.z * h }; } };
}

/** The visible points of a line if it runs from left to right on the screen, else null; and the line at screen x. */
const leftRight = (q: SP[]): SP[] | null => { const o = q.filter((p) => p.ok && p.k > 0 && p.x > -200 && p.x < 2120); for (let i = 1; i < o.length; i++) if (o[i]!.x < o[i - 1]!.x - 0.05) return null; return o.length > 20 ? o : null; };
const atX = (o: SP[], x: number): SP => { let lo = 0, hi = o.length - 1; if (x <= o[0]!.x) return o[0]!; if (x >= o[hi]!.x) return o[hi]!; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (o[m]!.x <= x) lo = m; else hi = m; } const a = o[lo]!, b = o[hi]!, k = clamp((x - a.x) / (b.x - a.x || 1)); return { x, y: lerp(a.y, b.y, k), k: lerp(a.k, b.k, k), w: lerp(a.w, b.w, k), ok: true, lx: lerp(a.lx, b.lx, k) }; };
export const PAGE: Cam = { pos: { x: 0, y: 0, z: 5.4 / Math.tan((30 * Math.PI) / 360) }, tgt: { x: 0, y: 0, z: 0 }, roll: 0, fov: 30 };
interface Lay { x: number; w: number; size: number; z: number; fam: string; big: number[]; wx: number[]; ww: number[]; gl: { ch: string; x: number; w: number }[][] }
interface Hit { t: number; x: number; w: number; a: number }
/** The line after a cut: how far it has come from its old shape (0) to its new one (1), u seconds after the cut: a string that springs over and settles. */
const CARRY = 0.42, spring = (u: number) => 1 - Math.exp(-u / 0.075) * Math.cos(TAU * 2.1 * u);

export class Over {
  glow = new GlowLines(14000, { screen: true, halo: 0.13 }); strand = new GlowLines(1000, { screen: true, halo: 0.13 }); fore = new GlowLines(3000, { screen: true, halo: 0.13 });
  L = new Layer2D();
  private feeds: Feed[] = []; private mix = 1; private keep = 1; private extra: ((g: GlowLines) => void)[] = []; private over: ((g: GlowLines) => void)[] = []; private d2: { f: (c: CanvasRenderingContext2D) => void; a: number }[] = [];
  private lastKey = -1; private lastPos: number[] = []; private words = true; private hits: Hit[] = []; private track: { t: number; x: number; on: number }[] = []; private kicks: [number, number][] = [];
  /** the merged line of this sub-frame (screen px) */
  cur: SP[] | null = null;
  /** px per second that the page moved between the last two sub-frames (the engine takes more sub-frames when it is fast) */
  speed = 0; private before: { t: number; c: number; q: SP[] | null; pos: number[] } | null = null;
  /** the shape of the line just before each cut (screen px): `bun scripts/render.ts cuts` writes assets/maps/cuts.json. Do it again when a camera or a line near a cut has changed. */
  private kept: Record<string, number[]> = {}; cuts = CUTS;
  constructor(private audio: AudioData, private lyrics: Lyrics) { this.score(); }
  async load() { const r = await fetch('/assets/maps/cuts.json'); if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) this.kept = await r.json(); }
  begin() { this.feeds = []; this.extra = []; this.over = []; this.d2 = []; this.mix = 1; this.words = true; }
  scene(mix: number, keep = 1) { this.mix = mix; this.keep = keep; }
  /** The line, in this scene. */
  line(pts: LP[], o: LineOpts = {}) { this.feeds.push({ q: o.raw ? pts.map((p) => (p.k === undefined || p.w === undefined ? { ...p, k: p.k ?? 1, w: p.w ?? 1 } : p)) : resample(pts), tq: [], o, mix: this.mix }); const f = this.feeds[this.feeds.length - 1]!; f.tq = o.text && typeof o.text !== 'function' ? resample(o.text) : f.q; }
  /** The path a phrase stands on, in one scene's feed. */
  private under(f: Feed, ph: Phrase | null) { return typeof f.o.text === 'function' && ph ? resample(f.o.text(ph)) : f.tq; }
  /** Other glowing lines drawn in the same pass (screen px). */
  lines(f: (g: GlowLines) => void) { this.extra.push(this.dim(f)); }
  /** Glowing lines in front of the words (screen px). */
  front(f: (g: GlowLines) => void) { this.over.push(this.dim(f)); }
  private dim(f: (g: GlowLines) => void) { const k = this.mix * this.keep; return k >= 1 ? f : (g: GlowLines) => { g.gain = k; f(g); g.gain = 1; }; }
  /** 2D drawing (numbers, equations, labels) in layout px, faded with the scene. */
  draw2d(f: (c: CanvasRenderingContext2D) => void, a = 1) { this.d2.push({ f, a: a * this.mix * this.keep }); }
  noWords() { this.words = false; }

  // ---- when and where every word lands (layout px), and where the pen is
  private score() {
    const L = this.lyrics.lines, key: { t: number; x: number; on: number }[] = [];
    const seq = PHRASES.map((ph) => ({ ph, t: L[ph.line]!.words[ph.from]!.start })).sort((a, b) => a.t - b.t);
    // two phrases that follow each other closely, one left and one right, share the width: neither is written over the other
    for (let i = 1; i < seq.length; i++) { const A = seq[i - 1]!.ph, B = seq[i]!.ph; if (A.side === 'c' || B.side === 'c' || A.side === B.side || seq[i]!.t - L[A.line]!.words[A.to - 1]!.end > 0.45 || this.cutOf(A) <= seq[i]!.t + 0.05) continue; const a = this.lay(A), b = this.lay(B), [p, q] = A.side === 'l' ? [a, b] : [b, a], ov = p.x + p.w + 30 - q.x; if (ov <= 0) continue; const k = 1 - ov / (a.w + b.w); A.max = a.w * k; B.max = b.w * k; this.lays.delete(A); this.lays.delete(B); }
    STEPS.length = 0; STEPS.push(...seq.map((q) => q.t)); this.seq = seq.map(({ ph, t }) => ({ ph, t0: t, t1: L[ph.line]!.words[ph.to - 1]!.end }));
    for (const { ph } of seq) { const l = this.lay(ph); L[ph.line]!.words.slice(ph.from, ph.to).forEach((w, i) => {
      const d = 0.55 * Math.max(0.06, w.end - w.start), x = l.wx[i]!, ww = l.ww[i]!; this.hits.push({ t: w.start, x: x + ww / 2, w: ww, a: (l.size * l.big[i]!) / 104 });
      const last = key[key.length - 1]; if (last) { const gap = w.start - last.t; if (gap > 0.9) { key.push({ t: last.t + 0.25, x: last.x + 30, on: gap > 2.5 ? 0.35 : 0.8 }); key.push({ t: w.start - 0.45, x: last.x + Math.min(260, 60 * gap), on: gap > 2.5 ? 0.35 : 0.8 }); } }
      key.push({ t: w.start, x: x - 6, on: 1 }); key.push({ t: w.start + d, x: x + ww + 6, on: 1 }); }); }
    this.track = key; this.kicks = this.audio.events('kick', 0, 1e9);
  }
  /** The phrase that is being sung, or sung next. */
  phraseAt(t: number): Phrase | null { let p: Phrase | null = this.seq[0]?.ph ?? null; for (const s of this.seq) { if (t < s.t0 - 0.25) break; p = s.ph; } return p; }
  /** Start, end and middle time of a phrase. */
  when(ph: Phrase) { const s = this.seq.find((q) => q.ph === ph)!; return { a: s.t0, b: s.t1, m: 0.5 * (s.t0 + s.t1) }; }
  private seq: { ph: Phrase; t0: number; t1: number }[] = [];
  // ---- the camera and the page
  /** A page for scenes whose line is not tied to a thing in the world: 100 layout px = 1 world unit on the plane z = 0. Its camera passes it slowly, one way, from cut to cut. dir: which way (it changes from shot to shot). */
  page(t: number, o: { yaw?: number; push?: number; pitch?: number; dir?: number; k?: number } = {}): Space {
    const [a, b] = cutAround(t), u = clamp((t - a) / Math.max(1.2, b - a)) - 0.5, k = o.k ?? 1, d = o.dir ?? (CUTS.filter((c) => c <= t).length % 2 ? 1 : -1), v = new View();
    return hang(v.set(orbCam(PAGE.tgt, (o.yaw ?? 0.17) * d * u * k, (o.pitch ?? 0.03) * u * k, PAGE.pos.z * (1 - (o.push ?? 0.05) * u * k), PAGE.fov)), PAGE);
  }
  /** Sets v to the camera of the shot. Returns the view the page is laid out for, and the place where line and words hang: before the middle pose of the shot, so that they stand still in the world while the
   *  camera passes them. near: how much nearer than the target they hang, as a fraction of the distance. */
  stage(v: View, s: Shots | Cam, t: number, o: { near?: number } = {}) {
    const ref = s instanceof Shots ? s.ref(t) : s, D = Math.hypot(ref.pos.x - ref.tgt.x, ref.pos.y - ref.tgt.y, ref.pos.z - ref.tgt.z); v.set(s instanceof Shots ? s.cam(t) : s); return { vb: new View().set(ref), sp: hang(v, ref, (o.near ?? 0.12) * D) };
  }
  /** The pen's place along the line (layout x) and its brightness. */
  pen(t: number) {
    const k = this.track; if (!k.length || t < k[0]!.t - 0.6) return { x: k[0]?.x ?? 0, on: 0 }; if (t <= k[0]!.t) return { x: lerp(-60, k[0]!.x, prog(t, k[0]!.t - 0.6, k[0]!.t, ease.inOutCubic)), on: prog(t, k[0]!.t - 0.6, k[0]!.t - 0.3) };
    let lo = 0, hi = k.length - 1; if (t >= k[hi]!.t) return { x: k[hi]!.x, on: 1 - prog(t, k[hi]!.t, k[hi]!.t + 1.5) }; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m]!.t <= t) lo = m; else hi = m; }
    const a = k[lo]!, b = k[hi]!, u = clamp((t - a.t) / Math.max(1e-3, b.t - a.t)), far = Math.abs(b.x - a.x) > 260 && b.x < a.x; return { x: lerp(a.x, b.x, far ? ease.inOutCubic(u) : u), on: lerp(a.on, b.on, u) * (far ? 1 - 0.35 * Math.sin(Math.PI * u) : 1) };
  }
  /** Displacement of the string at layout x, px (down is positive). */
  private string(t: number, vib: number, modes: number[], dent = 1) {
    const A = this.audio, a = A.sample(t), hum = vib * (0.5 + 1.6 * a.vocal + 1.4 * a.bass), ev = dent > 0 ? this.hits.filter((h) => t >= h.t && t < h.t + 1.5) : [], g = Math.min(1.6, 0.35 + vib * 0.65) * (dent || 1);
    const ki = this.kicks.filter(([k]) => t >= k && t < k + 1.7);
    return (x: number, dt = 0) => {
      const u = (x + 80) / 2080; let d = 0; if (u > 0 && u < 1) modes.forEach((m, j) => { d += Math.sin(Math.PI * m * u) * Math.sin(TAU * (1.7 + 0.9 * j) * (t - dt) + j * 1.3) / (1 + 0.6 * j); }); d *= hum;
      for (const h of ev) { const q = t - h.t, s = 0.42 * h.w + 46, z = (x - h.x) / s; d += g * h.a * 12 * Math.exp(-q / 0.20) * Math.cos(TAU * 3.6 * q) * Math.min(1, q / 0.03) * Math.exp(-z * z);
        const c = 1500 * q; for (const e of [-1, 1]) { const y = (x - h.x - e * c) / 78; if (y * y < 9) d += g * h.a * 6.5 * Math.exp(-q / 0.6) * Math.min(1, q / 0.08) * Math.exp(-y * y); } }
      for (const [k, s] of ki) { const y = (x - (-200 + (t - k) * 1500)) / 60; if (y * y < 12) d -= g * s * 7 * y * Math.exp(0.5 - y * y); }
      return d;
    };
  }

  draw(r: THREE.WebGLRenderer, comp: Compositor, out: THREE.WebGLRenderTarget, t: number, w = 0) {
    const A = this.audio, g = this.glow.clear(); let cur: SP[] | null = null; const fs = this.feeds.filter((f) => f.mix > 0), top = fs[fs.length - 1], o: LineOpts = top ? { ...top.o } : {};
    for (const f of fs) { if (f === top) continue; for (const k of ['vib', 'I', 'pen'] as const) o[k] = lerp(f.o[k] ?? 1, top!.o[k] ?? 1, ease.inOutSine(top!.mix)); }
    const own = !!top && (!!top.o.words || !!top.o.text), S = this.string(t, o.vib ?? 1, o.modes ?? [3, 5, 8], o.dent ?? (own ? 0 : 1)), SW = own ? this.string(t, 0.6 * (o.vib ?? 1), o.modes ?? [3, 5, 8]) : S;
    /** how far the new scene's curve has replaced the old one at layout x: a front that runs from left to right */
    const front = (mix: number, x: number) => { const u = clamp((x + 80) / 2080); return smoothstep(0, 1, (mix * 1.5 - u) / 0.5); };
    const scr = (f: Feed, x: number, y: number, z = 0): { x: number; y: number; s: number; ok: boolean } => { const sp = f.o.space; if (!sp) return { x, y, s: 1, ok: true }; const q = sp.v.proj(sp.at(x, y, z)); if (!q || q.w < NEAR) return { x: 0, y: 0, s: 1, ok: false }; const e = sp.v.proj(sp.at(x, y - 10, z)); return { x: q.x, y: q.y, s: e ? Math.min(8, Math.hypot(e.x - q.x, e.y - q.y) / 10) : 1, ok: true }; };
    for (const f of fs) {
      const lim = f.o.drawn ?? 1e9, mono = f.q[N - 1]!.x > f.q[0]!.x, m: SP[] = f.q.map((p) => { const d = scr(f, p.x, p.y + S(p.x)), dr = mono && p.x > lim ? f.o.faint ?? 0 : 1; return { x: d.x, y: d.y, k: d.ok ? p.k! * dr * (f.o.I ?? 1) : 0, w: p.w! * d.s, ok: d.ok && !(f.o.raw && p.k === 0), lx: p.x }; });   // (a raw point with k = 0 lies behind the camera: it has no place on the screen)
      const A0 = cur ? leftRight(cur) : null, B0 = cur ? leftRight(m) : null;
      // two lines that both run from left to right are blended at the same place on the screen; others (loops, helices) point by point
      if (cur && A0 && B0) cur = Array.from({ length: N }, (_, i): SP => { const x = lerp(-80, 2000, i / (N - 1)), a = atX(A0, x), b = atX(B0, x), k = front(f.mix, x), wob = 26 * k * (1 - k) * 4 * Math.sin(TAU * (2.2 * t + i / 90)); return { x, y: lerp(a.y, b.y, k) + wob, k: lerp(a.k, b.k, k), w: lerp(a.w, b.w, k), ok: true, lx: lerp(a.lx, b.lx, k) }; });
      else if (!cur) cur = m; else cur = cur.map((a, i): SP => { const b = m[i]!, k = front(f.mix, lerp(-80, 2000, i / (N - 1))), wob = 26 * k * (1 - k) * 4 * Math.sin(TAU * (2.2 * t + i / 90)); if (!a.ok) return { ...b, k: b.k * k }; if (!b.ok) return { ...a, k: a.k * (1 - k) }; return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) + wob, k: lerp(a.k, b.k, k), w: lerp(a.w, b.w, k), ok: true, lx: lerp(a.lx, b.lx, k) }; });
    }
    // the line s seconds from t: on its way over a cut, or moving on as it did since the last sub-frame
    const [c0] = cutAround(t), old = t - c0 < CARRY && c0 > 0 ? this.kept[c0.toFixed(3)] : undefined, raw = cur, way = raw && old ? this.carry(old, raw) : null, bf = this.before && this.before.c === c0 && Math.abs(t - this.before.t) > 1e-6 && Math.abs(t - this.before.t) < 0.05 ? this.before : null, bq = bf?.q;
    const line = (s: number): SP[] | null => way ? way(spring(Math.max(0, t + s - c0))) : raw && s && bq ? raw.map((p, i) => { const o = bq[i]!, k = s / (t - bf!.t); return p.ok && o.ok && p.x > -400 && p.x < 2320 && Math.abs(p.x - o.x) < 300 && Math.abs(p.y - o.y) < 300 ? {   /* (a point near the camera's plane, far outside, would jump to the other side and draw a bar across the picture) */ ...p, x: p.x + (p.x - o.x) * k, y: p.y + (p.y - o.y) * k } : p; }) : raw;
    cur = line(0); let copies = 1; if (cur && w > 0) { const a = line(-w / 2)!, b = line(w / 2)!; let d = 0; for (let i = 0; i < N; i++) { const p = a[i]!, q = b[i]!; if (p.ok && q.ok && p.k > 0 && p.x > -100 && p.x < 2020 && p.y > -100 && p.y < 1180) d = Math.max(d, Math.hypot(q.x - p.x, q.y - p.y)); } copies = clamp(Math.ceil(d / 1.6), 1, 24); }
    const pn = this.pen(t), penI = (o.pen ?? 1) * (o.penAt ? 1 : pn.on);
    if (cur) {
      // light runs along it on each beat; behind the pen it is still hot
      const b0 = Math.floor(A.beatAt(t)), bt: number[] = []; for (let b = b0 - 3; b <= b0; b++) { const d = t - A.timeOfBeat(b); if (d >= 0) bt.push(d); } const past: [number, number][] = []; if (penI > 0 && !o.penAt) for (let j = 0; j < 14; j++) { const q = this.pen(t - j * 0.035); if (q.on > 0) past.push([q.x, Math.exp(-j * 0.035 / 0.20)]); }
      const heat = (x: number) => { let s = 0; for (const d of bt) { const y = (x - (-200 + d * 1500)) / 170; s += Math.exp(-y * y - d * 1.1); } let h = 0; for (const [px, a] of past) { const y = (x - px) / 46; if (y * y < 9) h = Math.max(h, a * Math.exp(-y * y)); } return s + 1.5 * h * penI; };
      const ht = cur.map((p) => heat(p.lx)), put = (g: GlowLines, q: SP[]) => { let p = q[0]!, ph = ht[0]!;
      for (let i = 1; i < N; i++) {
        const s = q[i]!, sh = ht[i]!; if (p.ok && s.ok && p.g === s.g && (p.k > 0 || s.k > 0)) {
          const m = clamp(0.35 * (ph + sh)), c: RGB = [lerp(SIG[0], HOT[0], m), lerp(SIG[1], HOT[1], m), lerp(SIG[2], HOT[2], m)], wa = clamp(3 * p.w, 0.9, 20), wb = clamp(3 * s.w, 0.9, 20);
          g.seg(p.x, p.y, 0, s.x, s.y, 0, wa, wb, c, 3.4 * p.k * (1 + 0.9 * ph), 3.4 * s.k * (1 + 0.9 * sh)); }
        p = s; ph = sh;
      } };
      // a line that moves fast is drawn several times on its way, so that its blur is smooth and not a few thin copies
      if (copies === 1) put(g, cur); else if (!(globalThis as any).__clean) for (let j = 0; j < copies; j++) { put(this.strand.clear(), line(((j + 0.5) / copies - 0.5) * w)!); this.strand.render(r, out, undefined, { I: 1 / copies, dark: 0.62 / copies }); }
      this.sparks(g, fs, t, penI, o, scr, SW, front, w);
    }
    this.cur = cur;
    for (const f of this.extra) f(g);
    if (!(globalThis as any).__clean) g.render(r, out, undefined, { dark: 0.62 });
    // the 2D layer: once per output frame, but in every sub-frame when the camera carries the words quickly
    const key = frameIdx(t), pos: number[] = []; for (const f of fs) for (const x of [400, 1500]) { const q = scr({ ...f, o: { ...f.o, space: typeof f.o.words === 'function' ? f.o.space : f.o.words ?? f.o.space } }, x, 700); pos.push(q.x, q.y); }
    this.speed = 0; if (bf && bf.pos.length === pos.length) for (let i = 0; i < pos.length; i += 2) this.speed = Math.max(this.speed, Math.hypot(pos[i]! - bf.pos[i]!, pos[i + 1]! - bf.pos[i + 1]!) / Math.abs(t - bf.t)); this.before = { t, c: c0, q: raw, pos };
    const moved = pos.length !== this.lastPos.length || pos.some((v, i) => Math.abs(v - this.lastPos[i]!) > 0.8);
    if (key !== this.lastKey || moved || !EXPORT) {
      this.lastKey = key; this.lastPos = pos; picture = key; nth = 0; const c = this.L.ctx; this.L.clear();
      for (const d of this.d2) { if (d.a <= 0.003) continue; c.save(); c.globalAlpha = d.a; d.f(c); c.restore(); }
      if (fs.length && this.words) this.sing(c, fs, t, SW, front);
      for (const f of fs) if (f.o.label) this.tag(c, f, f === fs[0] && fs.length > 1 ? 1 - ease.inOutSine(top!.mix) : fs.length > 1 ? ease.inOutSine(f.mix) : 1);
      this.L.upload();
    }
    comp.draw(r, this.L.texture, out);
    if (this.over.length) { const h = this.fore.clear(); for (const f of this.over) f(h); if (!(globalThis as any).__clean) h.render(r, out, undefined, { dark: 0.5 }); }
  }

  /** The line on its way from the shape it had before the cut (x, y, k, w in turn, all along it) to the new one: a function of how far it has come. */
  private carry(o: number[], cur: SP[]): (k: number) => SP[] {
    const n = o.length / 4, A: SP[] = Array.from({ length: N }, (_, i) => { const u = (i * (n - 1)) / (N - 1), j = Math.min(n - 2, Math.floor(u)), f = u - j, q = (m: number) => lerp(o[j * 4 + m]!, o[j * 4 + 4 + m]!, f), on = o[j * 4 + 2]! > 0 && o[j * 4 + 6]! > 0; return { x: q(0), y: q(1), k: on ? q(2) : 0, w: q(3), ok: on, lx: q(0) }; });
    const a = leftRight(A), b = leftRight(cur), mix = (p: SP, q: SP, x: number, lx: number, k: number): SP => ({ x, y: lerp(p.y, q.y, k), k: lerp(p.k, q.k, clamp(k)), w: lerp(p.w, q.w, clamp(k)), ok: true, lx, g: 1 });
    // a line that ends inside the frame does not go on beyond its end
    const cutOff = (l: SP[], x: number): SP => { const q = atX(l, x); return x < l[0]!.x - 12 || x > l[l.length - 1]!.x + 12 ? { ...q, k: 0 } : q; };
    if (a && b) { const xs = Array.from({ length: N }, (_, i) => lerp(-80, 2000, i / (N - 1))), P = xs.map((x) => cutOff(a, x)), Q = xs.map((x) => cutOff(b, x)); return (k) => P.map((p, i) => mix(p, Q[i]!, xs[i]!, Q[i]!.lx, k)); }
    // one of them is a loop or a helix: the other one is wound on to the part of it that is in the frame, in order (points outside just come or go; `g` keeps the two kinds from being joined)
    if (a || b) {
      const L = a ? cur : A, V = L.map((_, i) => i).filter((i) => { const q = L[i]!; return q.ok && q.k > 0 && q.x > -300 && q.x < 2220 && q.y > -300 && q.y < 1380; }), back = V.length > 1 && L[V[V.length - 1]!]!.x < L[V[0]!]!.x, S: (SP | null)[] = L.map(() => null);
      V.forEach((i, r) => { const u = r / Math.max(1, V.length - 1); S[i] = cutOff((a ?? b)!, lerp(-80, 2000, back ? 1 - u : u)); });
      return (k) => L.map((q, i) => { const s = S[i]; if (!s) return { ...q, k: q.k * (a ? clamp(k) : 1 - clamp(k)), g: 0 }; const [p, e] = a ? [s, q] : [q, s]; return mix(p, e, lerp(p.x, e.x, clamp(k)), e.lx, k); });
    }
    return (k) => cur.map((q, i) => { const p = A[i]!; return !p.ok ? { ...q, k: q.k * clamp(k), g: 0 } : !q.ok ? { ...p, k: p.k * (1 - clamp(k)), g: 0 } : mix(p, q, lerp(p.x, q.x, clamp(k)), q.lx, k); });
  }

  /** The pen: a white-hot point with four small rays, and sparks that fly off it while she sings. */
  private sparks(g: GlowLines, fs: Feed[], t: number, I: number, o: LineOpts, scr: (f: Feed, x: number, y: number, z?: number) => { x: number; y: number; s: number; ok: boolean }, S: (x: number) => number, front: (m: number, x: number) => number, w = 0) {
    if (I <= 0.01) return; const at = (tt: number) => { if (o.penAt) return scr(fs[fs.length - 1]!, o.penAt.x, o.penAt.y); const x = this.pen(tt).x; const ph = this.phraseAt(tt); let q: { x: number; y: number; s: number; ok: boolean } | null = null; for (const f of fs) { const w = typeof f.o.words === 'function' ? (ph ? f.o.words(ph) : f.o.space) : f.o.words, own = !!w || !!f.o.text, p = scr(w ? { ...f, o: { ...f.o, space: w } } : f, x, yAt(own ? this.under(f, ph) : f.q, x) + (tt === t ? S(x) : 0) - (own ? 4 : 0)); if (!q || !q.ok) q = p; else if (p.ok) { const k = front(f.mix, x); q = { x: lerp(q.x, p.x, k), y: lerp(q.y, p.y, k), s: lerp(q.s, p.s, k), ok: true }; } } return q; };
    const p = at(t); if (!p || !p.ok) return; const a = this.audio.sample(t), z = clamp(p.s, 0.6, 2.6), e0 = w ? at(t - w / 2) : null, e1 = w ? at(t + w / 2) : null, go = !!e0?.ok && !!e1?.ok && Math.hypot(e1.x - e0.x, e1.y - e0.y) > 1.5, [A, B] = go ? [e0!, e1!] : [p, { ...p, x: p.x + 0.01 }], J = (I * (0.75 + 0.9 * a.vocal)) / (1 + Math.hypot(B.x - A.x, B.y - A.y) / (10 * z));   // flying fast it is a streak
    g.seg(A.x, A.y, 0, B.x, B.y, 0, 12 * z, 12 * z, [1, 0.42, 0.13], 1.1 * J); g.seg(A.x, A.y, 0, B.x, B.y, 0, 5.2 * z, 5.2 * z, [1, 0.88, 0.70], 5 * J);
    for (let i = 0; i < 4; i++) { const an = (i * Math.PI) / 2 + 0.1, l = (16 + 34 * a.vocal + 18 * a.kick) * z * (i % 2 ? 0.6 : 1); g.seg(p.x, p.y, 0, p.x + Math.cos(an) * l, p.y + Math.sin(an) * l, 0, 2.2 * z, 0.5, [1, 0.62, 0.30], 1.7 * J, 0); }
    const rate = 70, life = 0.55; for (let n = Math.ceil((t - life) * rate); n <= t * rate; n++) { const tb = n / rate; if (hash(n, 3) > 0.12 + 0.75 * this.audio.env('vocal', tb)) continue; const q = at(tb), age = t - tb, lf = life * (0.35 + 0.65 * hash(n, 2)); if (!q || !q.ok || age > lf) continue;
      const an = -Math.PI * (0.06 + 0.88 * hash(n, 1)), sp = (110 + 330 * hash(n, 4) ** 2) * z, vx = Math.cos(an) * sp, vy = Math.sin(an) * sp, X = (s: number) => q.x + vx * s, Y = (s: number) => q.y + vy * s + 420 * s * s, k = 1 - age / lf; g.seg(X(Math.max(0, age - 0.022)), Y(Math.max(0, age - 0.022)), 0, X(age), Y(age), 0, 0.7, 1.7, [1, 0.35 + 0.4 * k, 0.10 + 0.35 * k * k], 0, 2.1 * k * I); }
  }

  /** The line's name, at its end, under it. */
  private tag(c: CanvasRenderingContext2D, f: Feed, a: number) {
    const o = f.o, k = (o.labelK ?? 1) * a; if (k <= 0) return; const left = o.labelSide === 'l', mono = f.q[N - 1]!.x > f.q[0]!.x; let x = left ? 72 : 1848; for (let i = 0; i < 22; i++) { const q = pt(o.space, x, mono ? yAt(f.q, x) + 56 : 900); if (q && (left ? q.x >= 66 : q.x <= 1856)) break; x += left ? 45 : -45; } let y = 0; if (mono) { y = -1e9; const w = measure(o.label!, F.archivo(100, 700), 25); for (let i = 0; i <= 12; i++) y = Math.max(y, yAt(f.q, x + ((left ? 1 : -1) * w * i) / 12)); } else {   // under the lowest point of the line above it, so that it stays still when a pulse passes
      let d = 1e9; for (const p of f.q) if (Math.abs(p.x - x) < d) { d = Math.abs(p.x - x); y = p.y; } }
    const M = affine(o.space, x, clamp(y + 56 + (o.labelDy ?? 0), 60, 1040)); if (!M) return; const big = smoothstep(0.5, 0.65, Math.hypot(M[0], M[1])); if (big <= 0) return;
    c.save(); c.globalAlpha = k * big; c.transform(...M); c.font = font(F.archivo(100, 700), 25); c.textAlign = left ? 'left' : 'right'; c.shadowColor = 'rgba(4,4,9,0.9)'; c.shadowBlur = 10; c.fillStyle = rgba('#FF9A5C', 1); c.fillText(o.label!, 0, 0); { const w = c.measureText(o.label!).width; note(c, 'tag', o.label!, left ? 0 : -w, 0, left ? w : 0, -18); } c.restore();
  }

  /** The words of the phrase being sung, standing on the path. */
  private sing(c: CanvasRenderingContext2D, fs: Feed[], t: number, S: (x: number) => number, front: (m: number, x: number) => number) {
    for (const ph of PHRASES) {
      const l = this.lyrics.lines[ph.line]!, ws = l.words.slice(ph.from, ph.to), t0 = ws[0]!.start, tOut = this.leave(ph);
      if (t < t0 - 0.05 || t > tOut + 0.45 || t >= this.cutOf(ph) || CUTS.some((c) => t < c && c <= t0 + 0.06)) continue;   // a phrase that begins with a cut is not seen before it
      this.phrase(c, ph, ws, fs, t, tOut, S, front);
    }
  }
  /** The cut that takes a phrase away with its picture: the first one after its last word has been written. */
  private cutOf(ph: Phrase) { const w = this.lyrics.lines[ph.line]!.words[ph.to - 1]!, e = lerp(w.start, w.end, 0.55); return CUTS.find((c) => c >= e) ?? Infinity; }
  /** A phrase stays until 0.3 s after its last word, or longer if nothing follows yet (at most 1.3 s), or until the picture is cut. */
  private leave(ph: Phrase) {
    if (ph.out !== undefined) return ph.out;
    const L = this.lyrics.lines, last = L[ph.line]!.words[ph.to - 1]!.end; let next = Infinity;
    for (const q of PHRASES) { const s = L[q.line]!.words[q.from]!.start; if (q !== ph && s > last - 0.05) next = Math.min(next, s); }
    let out = Math.max(last + 0.12, Math.min(last + 1.1, next - 0.26)); const cut = this.cutOf(ph); if (cut <= next + 0.05 && cut < out + 0.8) return cut + 1;
    // a phrase that will stand in the same place needs it empty: go a little earlier, but never before the last word has been up for 0.22 s
    const a = this.lay(ph); for (const q of PHRASES) { const s = L[q.line]!.words[q.from]!.start; if (q === ph || s < last - 0.4 || s > out + 0.25) continue; const b = this.lay(q); if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 8) out = Math.min(out, Math.max(s - 0.24, L[ph.line]!.words[ph.to - 1]!.start + 0.22)); }
    return out;
  }
  private lays = new Map<Phrase, Lay>();
  /** Where every word and letter of a phrase stands along the line (layout px). */
  lay(ph: Phrase): Lay {
    let e = this.lays.get(ph); if (e) return e; const fam = F.archivo(ph.wide ?? 100, 900), ws = this.lyrics.lines[ph.line]!.words.slice(ph.from, ph.to), key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const big = ws.map((w) => (ph.big?.includes(key(w.w)) ? ph.bigK ?? 1.48 : 1)), lays = ws.map((w, i) => { let s = i === ws.length - 1 ? w.w.replace(/[,;:.]+$/, '') : w.w; if (ph.caps) s = s.toUpperCase(); return layout(s, fam, 100, ph.track ?? -1); }), sp = measure(' ', fam, 100) * 0.92;
    const raw = lays.reduce((a, l, i) => a + l.width * big[i]!, 0) + sp * (ws.length - 1), size = Math.min(ph.size ?? 104, ((ph.max ?? 1180) * 100) / raw), z = size / 100, w = raw * z; let x = ph.side === 'l' ? ph.x ?? 96 : ph.side === 'r' ? (ph.x ?? 1824) - w : (ph.x ?? 960) - w / 2;
    e = { x, w, size, z, fam, big, wx: [], ww: [], gl: [] }; lays.forEach((l, i) => { const k = z * big[i]!; e!.wx.push(x); e!.ww.push(l.width * k); e!.gl.push(l.glyphs.map((g) => ({ ch: g.ch, x: x + g.x * k, w: g.w * k }))); x += l.width * k + sp * z; });
    this.lays.set(ph, e); return e;
  }
  private phrase(c: CanvasRenderingContext2D, ph: Phrase, ws: Word[], fs: Feed[], t: number, tOut: number, S: (x: number) => number, front: (m: number, x: number) => number) {
    const l = this.lay(ph), size = l.size;
    // the ground under the letters, for each feed: the highest point of the path below, smoothed over about a letter
    const G = fs.map((f) => { const tq = this.under(f, ph), n = 96, x0 = l.x - size, x1 = l.x + l.w + size, dx = (x1 - x0) / n, hw = size * 0.42, y: number[] = []; for (let i = 0; i <= n; i++) { const x = x0 + dx * i; let m = 1e9; for (let j = -4; j <= 4; j++) m = Math.min(m, yAt(tq, x + (hw * j) / 4)); y.push(m); }
      const s = y.map((_, i) => { let a = 0, b = 0; const R = Math.ceil((size * 0.9) / dx); for (let j = -R; j <= R; j++) { const w = Math.exp(-((j * dx) ** 2) / (0.42 * size * size)); a += w * y[clamp(i + j, 0, n)]!; b += w; } return Math.min(a / b, y[i]! + size * 0.02); }); const at = (x: number) => { const u = clamp((x - x0) / dx, 0, n - 1e-6), i = Math.floor(u); return lerp(s[i]!, s[i + 1]!, u - i); }; if (!ph.level) return at; const m = Math.min(...s.slice(Math.ceil(size / dx), n - Math.floor(size / dx))); return () => m; });
    ws.forEach((w, i) => {
      const n = l.gl[i]!.length, dur = 0.55 * Math.max(0.06, w.end - w.start), k0 = l.z * l.big[i]!;
      l.gl[i]!.forEach((gl, j) => {
        const tg = w.start + (dur * j) / n - 0.02; if (t < tg) return;
        const up = prog(t, tg, tg + 0.17, (q) => ease.outBack(q, 1.4)), down = prog(t, tOut + 0.004 * (i * 3 + j), tOut + 0.004 * (i * 3 + j) + 0.18, ease.inCubic), h = up * (1 - down); if (h <= 0.01) return;
        const mx = gl.x + gl.w / 2, bob = S(mx); let M: Mat | null = null, D: Mat | null = null;
        fs.forEach((f, q) => { const gy = G[q]!(mx) - 13 * Math.min(1.6, l.z) - (f.o.textDy ?? 0) + bob, sl = ph.level ? 0 : clamp((G[q]!(mx + size * 0.7) - G[q]!(mx - size * 0.7)) / (size * 1.4), -0.6, 0.6), sp = typeof f.o.words === 'function' ? f.o.words(ph) : f.o.words ?? f.o.space, m = affine(sp, mx, gy, 0, sl), d = sp ? affine(sp, mx, gy, -0.17 * size * l.big[i]!, sl) : null; if (!m) return; if (!M) { M = m; D = d; } else { const k = front(f.mix, mx); M = mixM(M, m, k); D = d && D ? mixM(D, d, k) : d ?? D; } }); if (!M) return;
        const heat = Math.exp(-(t - tg) / 0.28), hot = l.big[i]! > 1 ? 0.62 : 0.34; c.font = font(l.fam, 100); c.textAlign = 'left';
        if (D) { const T = clamp(Math.ceil(Math.hypot(M![4] - D[4], M![5] - D[5]) / 2.5), 7, 26); for (let q = T; q >= 1; q--) { const e = mixM(M, D, q / T), v = Math.round(lerp(120, 46, q / T)); c.save(); c.transform(...e); c.scale(k0, k0 * h); if (q === T) { c.shadowColor = 'rgba(4,4,9,0.8)'; c.shadowBlur = 14; } c.fillStyle = `rgb(${v},${Math.round(v * 0.44)},${Math.round(v * 0.24)})`; c.fillText(gl.ch, -gl.w / (2 * k0), 0); c.restore(); } }   // the letter's sides
        c.save(); c.transform(...(M as Mat)); c.scale(k0, k0 * h); if (!D) { c.shadowColor = 'rgba(4,4,9,0.85)'; c.shadowBlur = 16; }
        const gr = c.createLinearGradient(0, 8, 0, -72); gr.addColorStop(0, mixCol('#FF6A2A', '#FFF3E0', heat * 0.8)); gr.addColorStop(hot, mixCol('#FFE3CC', '#FFF6EA', heat)); gr.addColorStop(1, '#F6F1E8');   // lit from below by the line
        c.fillStyle = gr; c.fillText(gl.ch, -gl.w / (2 * k0), 0); note(c, 'word', gl.ch, -gl.w / (2 * k0), 0, gl.w / (2 * k0), -72, `${ph.line}.${ph.from}:${i}`); c.restore();
      });
    });
  }
}
/** For `scripts/render.ts words`: every text that is drawn, with the corners of its box on the screen (only while globalThis.__texts is a list). */
function note(c: CanvasRenderingContext2D, kind: string, s: string, x0: number, y0: number, x1: number, y1: number, id = '') {
  const l = (globalThis as any).__texts as unknown[] | undefined; if (!l || c.globalAlpha < 0.3) return; const m = c.getTransform(); l.push({ kind, s, id, p: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [m.a * x! + m.c * y! + m.e, m.b * x! + m.d * y! + m.f]) });
}
type Mat = [number, number, number, number, number, number];
const mixM = (a: Mat, b: Mat, k: number): Mat => a.map((v, i) => lerp(v, b[i]!, k)) as Mat;
/** Screen transform of a small upright patch at layout (x, y): what a letter standing there looks like. null: behind the camera or far too near. */
function affine(sp: Space | undefined, x: number, y: number, z = 0, slope = 0): Mat | null {
  const c = Math.cos(Math.atan(slope)), s = Math.sin(Math.atan(slope)); if (!sp) return [c, s, -s, c, x, y];
  const o = sp.v.proj(sp.at(x, y, z)), a = sp.v.proj(sp.at(x + 8 * c, y + 8 * s, z)), b = sp.v.proj(sp.at(x - 8 * s, y + 8 * c, z)); if (!o || !a || !b || o.w < NEAR * 4) return null;
  const m: Mat = [(a.x - o.x) / 8, (a.y - o.y) / 8, (b.x - o.x) / 8, (b.y - o.y) / 8, o.x, o.y]; return Math.hypot(m[0], m[1]) > 14 || Math.hypot(m[2], m[3]) > 14 ? null : m;
}
function mixCol(a: string, b: string, k: number) { const p = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i]!, clamp(k)))).join(',')})`; }
const EXPORT = typeof location !== 'undefined' && new URLSearchParams(location.search).has('export');

/** Solid letters standing at (x, y) in a Space (or flat on the screen), with sides when they stand in the world. Returns the width in layout px. */
export function text3(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, sp?: Space, o: { k?: number; col?: string | ((i: number) => string); align?: 'left' | 'center' | 'right'; wide?: number; track?: number; depth?: number; grow?: (i: number) => number; dy?: (x: number) => number; lit?: boolean } = {}) {
  const fam = F.archivo(o.wide ?? 100, 900), l = layout(s, fam, 100, o.track ?? -1), z = size / 100, w = l.width * z, k = o.k ?? 1; if (k <= 0) return w; const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x; c.save(); c.globalAlpha *= k; c.textAlign = 'left'; c.font = font(fam, 100);
  l.glyphs.forEach((g, i) => { const h = o.grow ? o.grow(i) : 1; if (h <= 0.01 || g.ch === ' ') return; const mx = x0 + (g.x + g.w / 2) * z, yy = y + (o.dy ? o.dy(mx) : 0), M = affine(sp, mx, yy), D = sp ? affine(sp, mx, yy, -(o.depth ?? 0.17) * size) : null; if (!M) return;
    if (D) for (let q = 7; q >= 1; q--) { const v = Math.round(lerp(120, 46, q / 7)); c.save(); c.transform(...mixM(M, D, q / 7)); c.scale(z, z * h); if (q === 7) { c.shadowColor = 'rgba(4,4,9,0.8)'; c.shadowBlur = 14; } c.fillStyle = `rgb(${v},${Math.round(v * 0.44)},${Math.round(v * 0.24)})`; c.fillText(g.ch, -g.w / 2, 0); c.restore(); }
    c.save(); c.transform(...M); c.scale(z, z * h); if (!D) { c.shadowColor = 'rgba(4,4,9,0.85)'; c.shadowBlur = 16; } if (o.lit) { const gr = c.createLinearGradient(0, 8, 0, -72); gr.addColorStop(0, '#FF6A2A'); gr.addColorStop(0.5, '#FFE3CC'); gr.addColorStop(1, '#F6F1E8'); c.fillStyle = gr; } else c.fillStyle = typeof o.col === 'function' ? o.col(i) : o.col ?? '#F6F1E8'; c.fillText(g.ch, -g.w / 2, 0); note(c, 'text3', g.ch, -g.w / 2, 0, g.w / 2, -72, s); c.restore(); });
  c.restore(); return w;
}

// ---- type for numbers, equations and labels (never below 24 px)
export type C2 = CanvasRenderingContext2D;
export function eq(c: C2, s: string, x: number, y: number, size: number, o: { k?: number; col?: string; align?: CanvasTextAlign } = {}) {
  if ((o.k ?? 1) <= 0) return; c.save(); c.globalAlpha *= o.k ?? 1; c.font = font(F.serif(600, true), size); c.textAlign = o.align ?? 'left'; c.shadowColor = 'rgba(4,4,9,0.9)'; c.shadowBlur = 18; c.fillStyle = o.col ?? '#F6F1E8'; c.fillText(s, x, y); c.restore();
}
/** An equation with sub- and superscripts: "M_J \u221d T^{3/2} \u03c1^{\u22121/2}". Returns its width. */
export function rich(c: C2, s: string, x: number, y: number, size: number, o: { k?: number; col?: string; align?: CanvasTextAlign } = {}) {
  if ((o.k ?? 1) <= 0) return 0; const tok: [string, number][] = []; for (let i = 0; i < s.length; i++) { const ch = s[i]!, l = ch === '_' ? -1 : ch === '^' ? 1 : 0; if (!l) { const p = tok[tok.length - 1]; if (p && p[1] === 0) p[0] += ch; else tok.push([ch, 0]); } else if (s[i + 1] === '{') { const e = s.indexOf('}', i); tok.push([s.slice(i + 2, e), l]); i = e; } else tok.push([s[++i]!, l]); }
  for (const q of tok) q[0] = q[0].replace(/[α-ω]/g, (g) => String.fromCodePoint(0x1d6fc + g.charCodeAt(0) - 0x3b1)); // Greek in a real italic (Cambria Math)
  const fnt = (px: number) => `${px}px "${F.serif(600, true)}", "Cambria Math"`;
  c.save(); c.globalAlpha *= o.k ?? 1; c.textAlign = 'left'; c.shadowColor = 'rgba(4,4,9,0.9)'; c.shadowBlur = 18; c.fillStyle = o.col ?? '#F6F1E8'; const W = tok.map(([a, l]) => { c.font = fnt(l ? size * 0.6 : size); return c.measureText(a).width + (l ? size * 0.03 : 0); }), T = W.reduce((a, b) => a + b, 0); let q = x - (o.align === 'center' ? T / 2 : o.align === 'right' ? T : 0);
  tok.forEach(([a, l], i) => { c.font = fnt(l ? size * 0.6 : size); c.fillText(a, q, y + (l < 0 ? size * 0.2 : l > 0 ? -size * 0.36 : 0)); q += W[i]!; }); { const q0 = x - (o.align === 'center' ? T / 2 : o.align === 'right' ? T : 0); note(c, 'eq', s, q0, y, q0 + T, y - size * 0.7); } c.restore(); return T;
}
const shown = new Map<string, { f: number; s: string }>(); let picture = -1, nth = 0;   // a number that runs fast has one value in each picture, not those of all sub-frames on top of each other
export function num(c: C2, s: string, x: number, y: number, size: number, o: { k?: number; col?: string; align?: CanvasTextAlign; wide?: number; weight?: number } = {}) {
  if ((o.k ?? 1) <= 0) return; const id = `${nth++} ${Math.round(x)} ${Math.round(y)} ${size}`, h = shown.get(id); if (h?.f === picture) s = h.s; else shown.set(id, { f: picture, s }); c.save(); c.globalAlpha *= o.k ?? 1; c.font = font(F.archivo(o.wide ?? 100, o.weight ?? 900), size); c.textAlign = o.align ?? 'left'; c.shadowColor = 'rgba(4,4,9,0.9)'; c.shadowBlur = 16; c.fillStyle = o.col ?? '#F6F1E8'; c.fillText(s, x, y); { const w = c.measureText(s).width, q0 = x - (o.align === 'center' ? w / 2 : o.align === 'right' ? w : 0); note(c, 'num', s, q0, y, q0 + w, y - size * 0.72); } c.restore();
}
export function lab(c: C2, s: string, x: number, y: number, o: { k?: number; col?: string; align?: CanvasTextAlign; size?: number } = {}) { num(c, s, x, y, o.size ?? 27, { ...o, weight: 700, col: o.col ?? '#CFC8BC' }); }
/** Years as a short string. */
export function years(y: number) {
  if (y < 1e3) return `${y.toFixed(0)} years`; if (y < 1e6) return `${(y / 1e3).toFixed(y < 1e4 ? 1 : 0)} thousand years`;
  if (y < 1e9) return `${(y / 1e6).toFixed(y < 1e7 ? 1 : 0)} million years`; return `${(y / 1e9).toFixed(2)} billion years`;
}
/** Her age, top right. */
export function age(c: C2, y: number, k = 1, who = 'HER AGE', dy = 0) {
  if (k <= 0) return; c = dy ? (c.save(), c.translate(0, dy), c) : c; const s = years(y), i = s.indexOf(' '), x = PORTRAIT ? W / 2 : W - 72;
  c.save(); c.globalAlpha *= k; num(c, s.slice(0, i), x, 112, 74, { align: 'right' }); lab(c, s.slice(i + 1).toUpperCase(), x, 148, { align: 'right', size: 27, col: '#F6F1E8' }); lab(c, who, x, 182, { align: 'right', size: 24, col: '#9C978F' }); c.restore(); if (dy) c.restore();
}
void H; void pulse;
