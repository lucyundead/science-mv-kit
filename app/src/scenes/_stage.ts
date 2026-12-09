// The p-doom way of setting a lyric (mexicat/pdoom-video, scenes/loss.ts): the type lives in the world. Each glyph
// sits at a world point and is projected with the camera, so it grows, turns and is covered like any object; key
// words are huge. The camera frames one phrase (≤ 6–7 words, ~2–3 s) at a time, following the writing head, then
// moves on to the part of the picture where the next phrase is written. The spark writes each glyph: it appears
// white-hot and cools to bone (p-doom's heat), and the spark flies to the next phrase.
//   W / plateCam / plateTransform: a chart drawn in "plate px" (the 1920×1080 design) on the plane z = 0, so the
//   camera can zoom into part of it (exact while the camera faces the plate).
//   shotCam: one framing per phrase; a quick move into it just before its first word, then a slow drift.
//   sungWorld: one phrase along a world polyline.
import type { LineBatch } from '../engine/lines';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { Lyrics, type Line } from '../engine/lyrics';
import { clamp, ease, lerp, prog } from '../engine/util';
import { sparkHead, sparkParticles } from './_motifs';
import type { C2 } from './_stellar';
import { lerpCam, p3, type Cam, type P3, type View } from './_world';

import type { Pt } from './_sung';

export const PU = 0.01;   // world units per plate px
/** Plate px (x right, y down; the 1920×1080 design) → a world point on the plate plane (z = 0 by default). */
export const W = (x: number, y: number, z = 0): P3 => p3((x - 960) * PU, -(y - 540) * PU, z);

/** A camera looking straight at plate point (cx, cy); zoom 1 shows the whole plate, 2 half of it; rot rolls it. */
export function plateCam(cx: number, cy: number, zoom: number, rot = 0, fov = 40): Cam {
  const d = (5.4 / Math.tan((fov * Math.PI) / 360)) / zoom, tgt = W(cx, cy);
  return { pos: p3(tgt.x, tgt.y, d), tgt, roll: rot, fov };
}

/** Set the canvas so that plate px land where the plate is seen. Returns false if the plate is behind the camera. */
export function plateTransform(c: C2, v: View, z = 0): boolean {
  const o = v.proj(W(0, 0, z)), x = v.proj(W(1000, 0, z)), y = v.proj(W(0, 1000, z));
  if (!o || !x || !y) return false;
  c.setTransform((x.x - o.x) / 1000, (x.y - o.y) / 1000, (y.x - o.x) / 1000, (y.y - o.y) / 1000, o.x, o.y);
  return true;
}
export const resetTransform = (c: C2) => c.setTransform(1, 0, 0, 1, 0, 0);

export interface Shot { at: number; a: Cam; b?: Cam; cut?: number }   // cut: a hard cut at this time, no move
/** One framing per phrase: move into shot i over [at − LEAD, at − LEAD + move], then drift from a to b until the
 *  next move. Our phrases are sung back to back, so the move straddles the join, as in p-doom's loss.ts (its move
 *  starts 0.1 s before the last word ends): the last word stays in view until it is sung, and the new phrase's
 *  first letters are written while the camera swings over to them. */
const LEAD = 0.1;
export function shotCam(t: number, shots: Shot[], move = 0.55): Cam {
  const t0of = (sh: Shot) => sh.cut ?? sh.at - LEAD;
  let i = 0;
  while (i + 1 < shots.length && t >= t0of(shots[i + 1]!)) i++;
  const s = shots[i]!, nx = shots[i + 1], end = nx ? t0of(nx) : s.at + 4;
  const drift = (sh: Shot, tt: number, e: number) => (sh.b ? lerpCam(sh.a, sh.b, prog(tt, sh.cut ?? sh.at - LEAD + move, e, ease.inOutSine)) : sh.a);
  const t0 = s.at - LEAD;
  if (i > 0 && s.cut === undefined && t < t0 + move) {
    return lerpCam(drift(shots[i - 1]!, t0, t0), s.a, prog(t, t0, t0 + move, ease.inOutSine));
  }
  return drift(s, t, end);
}

export interface WorldOpts {
  size: number;           // cap size of ordinary words in world units (a glyph at 100 px reference is `size` tall)
  big?: string[];         // key words (lower case, no punctuation)
  bigScale?: number;
  from?: number; to?: number;
  align?: 'start' | 'center';
  lift?: number;          // world units the baseline sits above the path (along the view's up)
  alpha?: number;
  ink?: boolean;          // written glyphs end in ink (dark letters on a bright ground)
  fx?: LineBatch;
  enter?: Pt;             // where the spark comes from (screen px)
  leave?: number;
}
export interface SungW { start: Pt; end: Pt }

const key = (w: string) => w.toLowerCase().replace(/[^a-z0-9']/g, '');
const REF = 100;
/** White-hot → ember → bone as a glyph cools after it is written (p-doom's heatCss). */
function heat(h: number, a: number, ink: boolean) {
  const k = 1 - h;
  if (ink && h < 0.02) return rgba('ink', 0.92 * a);
  const end = ink ? [10, 10, 11] : [238, 233, 223];
  const r = Math.round(lerp(255, end[0]!, k)), g = Math.round(lerp(150, end[1]!, k)), b = Math.round(lerp(70, end[2]!, k));
  return `rgba(${r},${g},${b},${a})`;
}

/** One phrase written along a world polyline: glyphs projected one by one (size follows the camera), the spark on
 *  the writing head. Glyph j of a word appears at its share of the word's sung time; nothing runs ahead of the voice. */
export function sungWorld(c: C2, line: Line, t: number, v: View, path: P3[], o: WorldOpts): SungW {
  const none = { start: { x: 960, y: 540 }, end: { x: 960, y: 540 } };
  const i0 = o.from ?? 0, i1 = o.to ?? line.words.length, words = line.words.slice(i0, i1);
  if (!words.length || path.length < 2) return none;
  // world arclength of the path
  const L = [0];
  for (let i = 1; i < path.length; i++) { const a = path[i - 1]!, b = path[i]!; L.push(L[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)); }
  const total = L.at(-1)!;
  const at = (u: number): P3 => {
    u = clamp(u, 0, total);
    let j = 1; while (j < L.length - 1 && L[j]! < u) j++;
    const a = path[j - 1]!, b = path[j]!, k = (u - L[j - 1]!) / Math.max(1e-9, L[j]! - L[j - 1]!);
    return p3(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
  };
  const bs = o.bigScale ?? 1.9;
  const isBig = words.map((w) => !!o.big?.includes(key(w.w)));
  const fam = (big: boolean) => (big ? F.archivo(112.5, 900) : F.archivo(100, 800));
  c.save(); c.textBaseline = 'alphabetic';
  const glyphs = words.map((w, i) => { c.font = font(fam(isBig[i]!), REF); return [...w.w].map((ch) => ({ ch, w: c.measureText(ch).width })); });
  c.font = font(fam(false), REF);
  const sp = c.measureText(' ').width;
  // the whole phrase must fit its path (letters past the end used to be dropped: "eight minutes fr"), so a phrase
  // longer than its path is set smaller
  const raw = glyphs.reduce((a, g, i) => a + (g.reduce((x, y) => x + y.w, 0) * (isBig[i] ? bs : 1)) / REF, 0) + (sp / REF) * (words.length - 1);
  const base = Math.min(o.size, (0.98 * total) / raw);
  const sizeOf = (i: number) => base * (isBig[i] ? bs : 1);
  const wW = glyphs.map((g, i) => (g.reduce((a, b) => a + b.w, 0) * sizeOf(i)) / REF);
  const len = wW.reduce((a, b) => a + b, 0) + ((sp * base) / REF) * (words.length - 1);
  const s0 = o.align === 'center' ? Math.max(0, (total - len) / 2) : 0;
  const starts: number[] = [];
  { let s = s0; wW.forEach((w) => { starts.push(s); s += w + (sp * base) / REF; }); }
  const lift = o.lift ?? 0;
  const lifted = (q: P3, size: number) => p3(q.x + v.u.x * (lift + size * 0.05), q.y + v.u.y * (lift + size * 0.05), q.z + v.u.z * (lift + size * 0.05));
  const tIn = words[0]!.start - 0.35;
  // the spark leaves as the next phrase's spark flies in; the words stay until 0.3 s after the last one is sung
  // and fade over 0.35 s (p-doom keys the fade to the last word's end: loss.ts tLossEnd + 0.15 … + 0.45)
  const tOut = o.leave ?? (i1 < line.words.length ? line.words[i1]!.start - 0.35 : Infinity);
  const tFade = Math.max(tOut, words.at(-1)!.end + 0.3);
  const out = Number.isFinite(tFade) ? prog(t, tFade, tFade + 0.35, ease.inCubic) : 0;
  // a word's letters are all written in the first 60% of its sung time, so a held last word is whole and readable
  const glyphTime = (w: (typeof words)[number], j: number, n: number) => w.start + (0.6 * Math.max(0.05, w.end - w.start) * j) / n;
  if (t >= tIn && out < 1) {
    words.forEach((w, i) => {
      const size = sizeOf(i), g = glyphs[i]!, n = g.length;
      let u = starts[i]!;
      c.font = font(fam(isBig[i]!), REF);
      g.forEach((gl, j) => {
        const gw = (gl.w * size) / REF, mid = u + gw / 2; u += gw;
        const tg = glyphTime(w, j, n);
        if (t < tg || mid > total) return;
        const q = lifted(at(mid), size), q2 = lifted(at(mid + gw * 0.5 + 1e-3), size);
        const p = v.proj(q), p2 = v.proj(q2);
        if (!p || !p2) return;
        const k = (p.s * size) / REF;
        if (k < 0.02 || p.x < -400 || p.x > 2320 || p.y < -400 || p.y > 1480) return;
        const pop = prog(t, tg, tg + 0.16, ease.outBack as (x: number) => number), h = Math.exp(-(t - tg) / 0.3);
        c.save(); c.translate(p.x, p.y - 40 * out); c.rotate(Math.atan2(p2.y - p.y, p2.x - p.x)); c.scale(k, k * (0.3 + 0.7 * pop));
        c.fillStyle = heat(h, (o.alpha ?? 1) * (1 - out), !!o.ink);
        c.fillText(gl.ch, -gl.w / 2, 0);
        c.restore();
      });
    });
  }
  c.restore();
  const scr = (u: number, size = base) => v.proj(lifted(at(u), size));
  const sp0 = scr(s0) ?? none.start, sp1 = scr(s0 + len) ?? none.end;
  if (o.fx) {
    const enter = o.enter ?? { x: 960, y: 540 };
    const headAt = (tt: number): Pt | null => {
      if (tt < tIn || tt >= tOut) return null;
      if (tt < words[0]!.start) { const k = prog(tt, tIn, words[0]!.start, ease.inOutCubic); return { x: lerp(enter.x, sp0.x, k), y: lerp(enter.y, sp0.y, k) }; }
      let u = s0, sz = base;
      for (let i = 0; i < words.length; i++) { if (tt < words[i]!.start) break; u = starts[i]! + wW[i]! * Lyrics.wordProgress(words[i]!, tt); sz = sizeOf(i); }
      const q = scr(u, sz);
      return q ? { x: q.x, y: q.y - 0.3 * q.s * sz } : null;
    };
    const h = headAt(t);
    if (h) {
      for (let k = 1; k <= 12; k++) {
        const a = headAt(t - (k - 1) * 0.017), b = headAt(t - k * 0.017);
        if (a && b && !(globalThis as any).__clean) o.fx.seg2(b.x, b.y, a.x, a.y, 3.4 * (1 - k / 13), [2.2, 1.0, 0.35], 0.9 * (1 - k / 13));
      }
      sparkParticles(o.fx, t, headAt, { rate: 80, life: 0.42, speed: 190, seed: i0 * 7 + 5 });
      sparkHead(o.fx, h.x, h.y, t, 1.0, 1.1);
    }
  }
  return { start: sp0, end: sp1 };
}

/** A straight world polyline from a to b (n segments). */
export const line3 = (a: P3, b: P3, n = 12): P3[] => Array.from({ length: n + 1 }, (_, i) => p3(lerp(a.x, b.x, i / n), lerp(a.y, b.y, i / n), lerp(a.z, b.z, i / n)));
/** Plate px polyline → world polyline on the plate. */
export const plateLine = (pts: Pt[], z = 0): P3[] => pts.map((q) => W(q.x, q.y, z));

/** A straight world line in the plane through cam.tgt that faces cam: from (x − w/2, y) to (x + w/2, y) in world units
 *  along the camera's right and up at the target (cam.roll ignored); z moves it toward (+) or away from the camera.
 *  To place a phrase in a 3D shot by where it should sit in the frame. */
export function faceLine(cam: Cam, x: number, y: number, w: number, z = 0): P3[] {
  const f = { x: cam.tgt.x - cam.pos.x, y: cam.tgt.y - cam.pos.y, z: cam.tgt.z - cam.pos.z }, fl = Math.hypot(f.x, f.y, f.z);
  f.x /= fl; f.y /= fl; f.z /= fl;
  const rl = Math.hypot(f.z, f.x), r = { x: -f.z / rl, y: 0, z: f.x / rl };   // f × (0, 1, 0)
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const at = (a: number) => p3(cam.tgt.x + r.x * a + u.x * y - f.x * z, cam.tgt.y + r.y * a + u.y * y - f.y * z, cam.tgt.z + r.z * a + u.z * y - f.z * z);
  return line3(at(x - w / 2), at(x + w / 2));
}
