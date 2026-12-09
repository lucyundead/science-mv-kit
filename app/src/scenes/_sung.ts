// The lyric as part of the picture (the p-doom karaoke rule, docs/TREATMENT.md of mexicat/pdoom-video): no subtitle
// band; each scene lays its line, a phrase of at most ~6–7 words at a time, along something in the frame. The spark
// (p-doom's: white-hot core, orange halo, sputtering particles, a trail) writes each word as it is sung and flies to
// the start of the next phrase; the previous phrase drifts up and fades as the next one begins.
// Per-word sync: a word shows dim up to 0.4 s before it is sung, lights in the signal colour while it is sung and
// stays bone after; key words are set larger. Nothing runs ahead of the voice.
import type { LineBatch } from '../engine/lines';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { Lyrics, type Line } from '../engine/lyrics';
import { ease, lerp, polylineLengths, pointAtLength, prog } from '../engine/util';
import { sparkHead, sparkParticles } from './_motifs';
import type { C2 } from './_stellar';
import type { View, P3 } from './_world';

export type Pt = { x: number; y: number };
export interface SungOpts {
  size?: number;          // px of ordinary words
  big?: string[];         // key words (lower case, no punctuation) set at bigScale
  bigScale?: number;
  family?: (px: number, big: boolean) => string;
  from?: number; to?: number;   // the words of the line to set (indices; default all): one phrase
  at?: number;            // start along the path (px)
  lift?: number;          // baseline offset from the path (px; positive = above)
  align?: 'start' | 'center';
  alpha?: number;
  dim?: number;           // alpha of words not yet sung
  ink?: boolean;          // sung words in ink (dark letters, e.g. cut into a bright spectrum)
  fx?: LineBatch;         // draw the spark here (the scene's screen-space additive batch)
  enter?: Pt;             // where the spark comes from before the phrase (the last phrase's end; default frame centre)
  leave?: number;         // when the phrase leaves (default: as the next phrase of the line appears)
}
export interface Sung { len: number; start: Pt; end: Pt }

const key = (w: string) => w.toLowerCase().replace(/[^a-z0-9']/g, '');
const CENTRE: Pt = { x: 960, y: 540 };

/** Lay one phrase (words [from, to)) along a screen polyline, glyph by glyph, and drive the spark over it. */
export function sungPath(c: C2, line: Line, t: number, path: Pt[], o: SungOpts = {}): Sung {
  const none = { len: 0, start: CENTRE, end: CENTRE };
  if (path.length < 2) return none;
  const i0 = o.from ?? 0, i1 = o.to ?? line.words.length, words = line.words.slice(i0, i1);
  if (!words.length) return none;
  const L = polylineLengths(path), total = L[L.length - 1]!, size = o.size ?? 46, bs = o.bigScale ?? 1.6;
  const fam = o.family ?? ((_px: number, big: boolean) => F.archivo(big ? 100 : 87.5, big ? 900 : 800));
  c.save(); c.textBaseline = 'alphabetic';
  // layout (independent of t): each word's start along the path and its glyph widths
  const sz = words.map((w) => (o.big?.includes(key(w.w)) ? size * bs : size));
  const glyphs = words.map((w, i) => { c.font = font(fam(sz[i]!, sz[i]! > size), sz[i]!); return [...w.w].map((ch) => c.measureText(ch).width); });
  const ws = glyphs.map((g) => g.reduce((a, b) => a + b, 0));
  c.font = font(fam(size, false), size);
  const sp = c.measureText(' ').width, len = ws.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
  const s0 = (o.at ?? 0) + (o.align === 'center' ? Math.max(0, (total - (o.at ?? 0) - len) / 2) : 0);
  const starts: number[] = [];
  let s = s0;
  ws.forEach((w) => { starts.push(s); s += w + sp; });
  const at = (u: number) => pointAtLength(path, L, Math.min(total, Math.max(0, u)));
  const lift = o.lift ?? 8;
  const onBase = (u: number): Pt => { const q = at(u); return { x: q.x + Math.sin(q.angle) * lift * 0.5, y: q.y - Math.cos(q.angle) * lift * 0.5 }; };
  // the phrase's window: it comes 0.4 s before its first word and leaves as the next phrase comes
  const tIn = words[0]!.start - 0.4;
  const tOut = o.leave ?? (i1 < line.words.length ? line.words[i1]!.start - 0.4 : Infinity);
  const out = Number.isFinite(tOut) ? prog(t, tOut, tOut + 0.35, ease.inCubic) : 0;   // the last phrase stays to the cut
  if (t >= tIn && out < 1) {
    words.forEach((w, i) => {
      const show = prog(t, w.start - 0.4, w.start - 0.15), p = Lyrics.wordProgress(w, t);
      if (show <= 0) return;
      const big = sz[i]! > size, sung = p > 0, active = p > 0 && p < 1 && t < w.end;
      const a = (o.alpha ?? 1) * (1 - out) * (sung ? 1 : (o.dim ?? 0.3) * show);
      c.font = font(fam(sz[i]!, big), sz[i]!);
      c.fillStyle = active ? rgba('signal', a) : o.ink && sung ? rgba('ink', 0.92 * a) : rgba('bone', a);
      let u = starts[i]!;
      const chars = [...w.w];
      glyphs[i]!.forEach((cw, j) => {
        const mid = u + cw / 2; u += cw;
        if (mid > total) return;
        const q = at(mid);
        c.save(); c.translate(q.x, q.y - 34 * out); c.rotate(q.angle);
        c.fillText(chars[j]!, -cw / 2, -lift);
        c.restore();
      });
    });
  }
  c.restore();
  const startPt = onBase(s0), endPt = onBase(s0 + len);
  // the spark: flying in to the phrase, then on the glyph being sung, then resting at the end until the phrase leaves
  if (o.fx) {
    const enter = o.enter ?? CENTRE;
    const headAt = (tt: number): Pt | null => {
      if (tt < tIn || tt >= tOut) return null;
      if (tt < words[0]!.start) { const k = prog(tt, tIn, words[0]!.start, ease.inOutCubic); return { x: lerp(enter.x, startPt.x, k), y: lerp(enter.y, startPt.y, k) }; }
      let u = s0;
      for (let i = 0; i < words.length; i++) {
        if (tt < words[i]!.start) break;
        u = starts[i]! + ws[i]! * Lyrics.wordProgress(words[i]!, tt);
      }
      return onBase(u);
    };
    const h = headAt(t);
    if (h) {
      for (let k = 1; k <= 12; k++) {   // the trail: where the spark was over the last 0.2 s
        const a = headAt(t - (k - 1) * 0.017), b = headAt(t - k * 0.017);
        if (a && b) o.fx.seg2(b.x, b.y, a.x, a.y, 3.2 * (1 - k / 13), [2.2, 1.0, 0.35], 0.9 * (1 - k / 13));
      }
      sparkParticles(o.fx, t, headAt, { rate: 70, life: 0.4, speed: 170, seed: i0 * 7 + 3 });
      sparkHead(o.fx, h.x, h.y, t, 0.9, 1);
    }
  }
  return { len, start: startPt, end: endPt };
}

/** A 3D polyline projected to the screen (points behind the camera dropped). */
export function projPath(v: View, pts: P3[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) { const q = v.proj(p); if (q) out.push({ x: q.x, y: q.y }); }
  return out;
}

/** Index of the first word after the one ending in `mark` (e.g. ';' or ','): to split a line into phrases. */
export function splitAfter(line: Line, mark: string, nth = 0): number {
  let k = 0;
  for (let i = 0; i < line.words.length; i++) if (line.words[i]!.w.trim().endsWith(mark) && k++ === nth) return i + 1;
  return line.words.length;
}

/** Index of the first word matching `w` (lower case, no punctuation): to split a phrase where there is no comma. */
export function wordIndex(line: Line, w: string, nth = 0): number {
  let k = 0;
  for (let i = 0; i < line.words.length; i++) if (key(line.words[i]!.w) === w && k++ === nth) return i;
  return line.words.length;
}

/** When the next line's first phrase appears: the leave time for a line's last phrase. */
export const nextIn = (next: Line) => next.words[0]!.start - 0.4;

/** A straight screen segment from a to b, sampled (for sungPath). */
export const seg = (a: Pt, b: Pt, n = 8): Pt[] => Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));

/** A gentle "smile" arc under a point (cx, cy): from cx − w/2 to cx + w/2, sagging by `sag` px; glyphs stay upright. */
export function smile(cx: number, cy: number, w: number, sag: number, n = 40): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => { const u = i / n - 0.5; return { x: cx + u * w, y: cy + sag * (1 - 4 * u * u) }; });
}
