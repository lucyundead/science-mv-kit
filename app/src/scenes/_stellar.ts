// Shared motifs of the stellar atlas, so recurring instruments look identical across plates:
//  - karaoke lines (per-word wipe, sung = bone/signal, unsung = dim)
//  - mono annotations with leaders, rules and ticks
//  - the mechanical odometer (temperatures, years)
//  - the HR diagram and the Sun's evolutionary track (the atom's line)
//  - periodic-table tiles
//  - the engraved star field (GLSL)
import { rgba, type PaletteKey } from '../engine/palette';
import { W, H, PORTRAIT } from '../engine/gl';
import { F, font, isHan, measure } from '../engine/type';
import { Lyrics, type Line } from '../engine/lyrics';
import { clamp, ease, lerp, mulberry32, prog } from '../engine/util';

export type C2 = CanvasRenderingContext2D;

// ------------------------------------------------------------------ karaoke
export interface KaraokeOpts {
  family?: string; size?: number; tracking?: number;
  sung?: PaletteKey | string; unsung?: string; ahead?: number;
  align?: 'left' | 'center' | 'right';
  /** words per row; default one row */
  rows?: number[]; leading?: number;
  /** hide words until `ahead` s before they are sung */
  reveal?: boolean;
  /** per-word font family (default `family`) */
  familyOf?: (i: number) => string | undefined;
  /** per-word offset/scale, from the word's sung progress p */
  xform?: (i: number, p: number) => { dx?: number; dy?: number; sx?: number; sy?: number; rot?: number; col?: string } | undefined;
}
export interface WordBox { x: number; y: number; w: number; i: number; p: number }

/** The gap between words: none in a Chinese line (its words are karaoke units, not spaced words), else a space. */
export const wordGap = (line: Line, space: number) => (line.words.every((w) => isHan(w.w)) ? 0 : space);

/** Chinese words take Noto Sans SC (at the weight of the Latin family), unless the caller picks a family per word. */
export function withCjk(line: Line, o: KaraokeOpts): KaraokeOpts {
  if (o.familyOf || !line.words.some((w) => isHan(w.w))) return o;
  const wt = /-(\d+)$/.exec(o.family ?? F.archivo(100, 800))?.[1];
  const cjk = F.cjk(wt ? +wt : 900);
  return { ...o, familyOf: (i) => (isHan(line.words[i]!.w) ? cjk : undefined) };
}

/** Split words (their widths, and the width of a space) into as few rows as fit in maxW, balanced in width. */
export function balancedRows(ws: number[], sp: number, maxW: number): number[] {
  const total = ws.reduce((a, b) => a + b, 0) + sp * Math.max(0, ws.length - 1);
  const nr = Math.max(1, Math.ceil(total / maxW)), target = total / nr;
  const rows: number[] = [];
  let cur = 0, n = 0;
  ws.forEach((ww) => {
    const add = (n ? sp : 0) + ww;
    // break before this word when the row is past its share, or the word would overflow
    if (n && rows.length < nr - 1 && cur + add > target && (cur + add - target > target - cur || cur + add > maxW)) { rows.push(n); n = 0; cur = 0; }
    cur += (n ? sp : 0) + ww; n++;
  });
  rows.push(n);
  return rows;
}

/** Balanced rows for a lyric line at a size (Chinese words measured in their own font). */
export function rowsFor(line: Line, family: string, size: number, maxW = 1728): number[] {
  const o = withCjk(line, { family });
  return balancedRows(line.words.map((w, i) => measure(w.w, o.familyOf?.(i) ?? family, size)), wordGap(line, measure(' ', family, size)), maxW);
}

/** Lay out a lyric line (optionally on several rows) and return each word's box (baseline-left). */
export function layoutLine(line: Line, x: number, y: number, o: KaraokeOpts = {}): WordBox[] {
  o = withCjk(line, o);
  const fam = o.family ?? F.archivo(100, 800), size = o.size ?? 64, tr = o.tracking ?? 0;
  const rows = o.rows ?? [line.words.length];
  const space = wordGap(line, measure(' ', fam, size) + tr);
  const out: WordBox[] = [];
  let wi = 0;
  rows.forEach((n, r) => {
    const ws = line.words.slice(wi, wi + n);
    const widths = ws.map((w, k) => measure(w.w, o.familyOf?.(wi + k) ?? fam, size, tr));
    const total = widths.reduce((a, b) => a + b, 0) + space * Math.max(0, ws.length - 1);
    let cx = o.align === 'center' ? x - total / 2 : o.align === 'right' ? x - total : x;
    ws.forEach((w, k) => {
      out.push({ x: cx, y: y + r * (o.leading ?? size * 1.05), w: widths[k]!, i: wi + k, p: 0 });
      cx += widths[k]! + space;
    });
    wi += n;
  });
  return out;
}

/** Portrait: the sung line's block is centred this far down (layout px; the band ends at H). */
const PORTRAIT_LYRIC_Y = H + 350;

/** Draw a lyric line with a per-word left-to-right wipe. Returns the word boxes with sung progress. */
export function karaoke(c: C2, line: Line, t: number, x: number, y: number, o: KaraokeOpts = {}): WordBox[] {
  o = withCjk(line, o);
  // portrait: the sung line (every plate sets it bottom-left, under y = 900) goes under the band, 1.4x larger and
  // centred, on as many balanced rows as it needs
  if (PORTRAIT && y > 900 && !o.rows) {
    const fam = o.family ?? F.archivo(100, 800), tr = o.tracking ?? 0, maxW = W - 2 * 110;
    let size = Math.round((o.size ?? 64) * 1.4);
    const sp = wordGap(line, measure(' ', fam, size) + tr);
    const ws = line.words.map((w, i) => measure(w.w, o.familyOf?.(i) ?? fam, size, tr));
    const rows = balancedRows(ws, sp, maxW);
    let wi = 0;
    const widths = rows.map((n) => { const w = ws.slice(wi, wi + n).reduce((a, b) => a + b, 0) + sp * (n - 1); wi += n; return w; });
    const widest = Math.max(...widths);
    if (widest > maxW) size = Math.floor((size * maxW) / widest);
    const leading = size * 1.12;
    o = { ...o, size, rows, align: 'center', leading };
    x = W / 2; y = PORTRAIT_LYRIC_Y - ((rows.length - 1) * leading) / 2 + size * 0.35;
  }
  // a one-row line wider than the frame (minus the margins) is set smaller so it always fits
  if (!o.rows) {
    const f0 = o.family ?? F.archivo(100, 800), s0 = o.size ?? 64, tr0 = o.tracking ?? 0;
    // word by word, so Chinese words are measured in their own font
    const wAll = line.words.reduce((a, w, i) => a + measure(w.w, o.familyOf?.(i) ?? f0, s0, tr0), 0)
      + wordGap(line, measure(' ', f0, s0) + tr0) * Math.max(0, line.words.length - 1);
    const maxW = 1920 - 2 * 96;
    if (wAll > maxW) o = { ...o, size: Math.floor((s0 * maxW) / wAll) };
  }
  const fam = o.family ?? F.archivo(100, 800), size = o.size ?? 64, tr = o.tracking ?? 0;
  const boxes = layoutLine(line, x, y, o);
  c.save();
  c.textBaseline = 'alphabetic';
  (c as any).letterSpacing = `${tr}px`;
  const a0 = c.globalAlpha;
  for (const b of boxes) {
    const w = line.words[b.i]!;
    const p = Lyrics.wordProgress(w, t);
    b.p = p;
    const ahead = o.ahead ?? 0.4;
    if (o.reveal && t < w.start - ahead) continue;
    const vis = o.reveal ? clamp((t - (w.start - ahead)) / ahead) : 1;
    const xf = o.xform?.(b.i, p);
    c.save();
    c.font = font(o.familyOf?.(b.i) ?? fam, size);
    c.globalAlpha = a0 * vis;
    c.translate(b.x + (xf?.dx ?? 0), b.y + (xf?.dy ?? 0));
    if (xf?.rot) c.rotate(xf.rot);
    if (xf?.sx || xf?.sy) c.scale(xf.sx ?? 1, xf.sy ?? 1);
    c.fillStyle = o.unsung ?? rgba('bone', 0.28);
    c.fillText(w.w, 0, 0);
    if (p > 0) {
      c.beginPath();
      c.rect(-4, -size * 1.2, (b.w + 8) * p, size * 1.6);
      c.clip();
      c.fillStyle = xf?.col ?? rgba(o.sung ?? 'bone', 1);
      c.fillText(w.w, 0, 0);
    }
    c.restore();
  }
  c.restore();
  return boxes;
}

// ------------------------------------------------------------------ annotations
// Small annotations, set about 15 % larger than first designed so they can be read in a classroom.
export function mono(c: C2, text: string, x: number, y: number, o: { size?: number; col?: string; align?: CanvasTextAlign; weight?: number; tracking?: number; keep?: boolean } = {}) {
  c.save();
  // labels read at a glance (the size the reviewer asked for): 1.4x, at least 17 px; credits keep their small size
  c.font = font(F.mono(o.weight ?? 400), o.keep ? Math.max(13, Math.round((o.size ?? 15) * 1.15)) : Math.max(17, Math.round((o.size ?? 15) * 1.4)));
  c.fillStyle = o.col ?? rgba('ash', 0.9);
  c.textAlign = o.align ?? 'left';
  c.textBaseline = 'alphabetic';
  (c as any).letterSpacing = `${o.tracking ?? 0.5}px`;
  c.fillText(text, x, y);
  c.restore();
}

/** Leader line from a point to a label, with a small tick dot at the point. `k` reveals 0..1. */
export function leader(c: C2, x0: number, y0: number, x1: number, y1: number, label: string, k = 1, o: { col?: string; size?: number; align?: 'left' | 'right' } = {}) {
  if (k <= 0) return;
  const col = o.col ?? rgba('ash', 0.85);
  const e = ease.outCubic(clamp(k * 1.6));
  c.save();
  c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1;
  c.beginPath(); c.arc(x0, y0, 2.5, 0, Math.PI * 2); c.fill();
  const mx = lerp(x0, x1, e), my = lerp(y0, y1, e);
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(mx, my);
  const dir = o.align === 'right' ? -1 : 1;
  const hl = 28 * clamp(k * 1.6 - 0.6);
  c.lineTo(mx + dir * hl, my);
  c.stroke();
  c.restore();
  if (k > 0.5) {
    c.save();
    c.globalAlpha = clamp((k - 0.5) * 3);
    mono(c, label, x1 + dir * 36, y1 + 5, { col, size: o.size ?? 15, align: o.align === 'right' ? 'right' : 'left' });
    c.restore();
  }
}

/** Plate header (top-left): "PLATE IV" + a deadpan title, in the mono voice, with a hairline rule. */
export function plateHeader(c: C2, num: string, title: string, k = 1, ink: PaletteKey = 'bone') {
  if (k <= 0) return;
  c.save();
  c.globalAlpha = clamp(k);
  mono(c, `PLATE ${num}`, 96, 92, { col: rgba(ink, 0.85), size: 14, weight: 600, tracking: 2.5 });
  mono(c, title, 96, 114, { col: rgba(ink, 0.55), size: 14 });
  c.strokeStyle = rgba(ink, 0.35); c.lineWidth = 1;
  c.beginPath(); c.moveTo(96, 126); c.lineTo(96 + 260 * ease.outExpo(clamp(k)), 126); c.stroke();
  c.restore();
}

// ------------------------------------------------------------------ odometer
/**
 * A mechanical odometer showing value v (>= 0) with `n` digit drums, digits rolling like a counter:
 * a drum turns only while every drum to its right passes from 9 to 0. Thousands separators optional.
 * Draws right-aligned at (x, y baseline). Returns the drawn width.
 */
export function odometer(c: C2, v: number, n: number, x: number, y: number, o: { size?: number; family?: string; col?: string; dim?: string; sep?: boolean; cell?: number } = {}) {
  const size = o.size ?? 64, fam = o.family ?? F.mono(500);
  const cell = o.cell ?? size * 0.62;
  c.save();
  c.font = font(fam, size);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  let cx = x;
  const lead = Math.max(1, Math.floor(Math.log10(Math.max(1, v))) + 1);
  for (let k = 0; k < n; k++) {
    if (o.sep && k > 0 && k % 3 === 0) {
      cx -= cell * 0.45;
      c.fillStyle = o.dim ?? rgba('ash', 0.6);
      c.fillText(',', cx + cell * 0.22, y);
    }
    const p = Math.pow(10, k);
    const below = v - Math.floor(v / p) * p; // value of the drums to the right
    let pos = Math.floor(v / p) % 10;
    if (k > 0) pos += clamp((below - (p - p / 10)) / (p / 10));
    else pos = v % 10;
    const d0 = Math.floor(pos) % 10, fr = pos - Math.floor(pos);
    const on = k < lead;
    c.save();
    c.beginPath(); c.rect(cx - cell, y - size * 0.84, cell, size * 0.98); c.clip();
    c.fillStyle = on ? (o.col ?? rgba('bone')) : (o.dim ?? rgba('ash', 0.35));
    c.fillText(String(d0), cx - cell / 2, y - fr * size);
    if (fr > 0.001) c.fillText(String((d0 + 1) % 10), cx - cell / 2, y + (1 - fr) * size);
    c.restore();
    cx -= cell;
  }
  c.restore();
  return x - cx;
}

/** Value that climbs from a to b over [t0, t1] in log space (for temperatures, years). */
export const logRoll = (t: number, t0: number, t1: number, a: number, b: number, fn = ease.inOutCubic) =>
  Math.pow(10, lerp(Math.log10(Math.max(a, 1e-9)), Math.log10(b), prog(t, t0, t1, fn)));

// ------------------------------------------------------------------ the HR diagram
/** log T from 4.7 (50,000 K, left) to 3.4 (2,500 K, right); log L from -4.5 to 6. */
export const HR = { lt0: 4.7, lt1: 3.4, ll0: -4.5, ll1: 6.0 };

/** The Sun's evolutionary track (log T, log L), from the zero-age main sequence to the white-dwarf cooling curve. */
export const SUN_TRACK: [number, number, string?][] = [
  [3.761, 0.0, 'ZAMS'], [3.763, 0.12], [3.766, 0.26, 'TODAY'], [3.758, 0.45], [3.735, 0.53, 'SUBGIANT'],
  [3.68, 0.75], [3.64, 1.4], [3.62, 2.2], [3.58, 3.0], [3.52, 3.4, 'RGB TIP'], [3.66, 1.75, 'HE FLASH'],
  [3.69, 1.7], [3.66, 2.3], [3.6, 3.0], [3.53, 3.6, 'AGB'], [3.6, 3.65], [3.9, 3.6], [4.3, 3.55],
  [4.75, 3.2, 'PN'], [4.8, 2.4], [4.7, 0.7], [4.5, -0.7, 'WHITE DWARF'], [4.2, -1.8], [3.95, -2.9], [3.7, -4.0],
];

export interface HRBox { x: number; y: number; w: number; h: number }
export const hrX = (b: HRBox, lt: number) => b.x + ((HR.lt0 - lt) / (HR.lt0 - HR.lt1)) * b.w;
export const hrY = (b: HRBox, ll: number) => b.y + b.h - ((ll - HR.ll0) / (HR.ll1 - HR.ll0)) * b.h;

/** Points of the track in screen px, densified, with cumulative fraction 0..1 along it. */
export function trackPoints(b: HRBox, steps = 6) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < SUN_TRACK.length - 1; i++) {
    const [a0, a1] = SUN_TRACK[i]!, [b0, b1] = SUN_TRACK[i + 1]!;
    const p = SUN_TRACK[Math.max(0, i - 1)]!, q = SUN_TRACK[Math.min(SUN_TRACK.length - 1, i + 2)]!;
    for (let s = 0; s < steps; s++) {
      const u = s / steps;
      // Catmull-Rom for a smooth engraved track
      const cr = (p0: number, p1: number, p2: number, p3: number) =>
        0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
      pts.push({ x: hrX(b, cr(p[0], a0, b0, q[0])), y: hrY(b, cr(p[1], a1, b1, q[1])) });
    }
  }
  const last = SUN_TRACK[SUN_TRACK.length - 1]!;
  pts.push({ x: hrX(b, last[0]), y: hrY(b, last[1]) });
  return pts;
}

/** Index into trackPoints of a labelled vertex. */
export function trackLabelIndex(label: string, steps = 6) {
  const i = SUN_TRACK.findIndex((p) => p[2] === label);
  return i * steps;
}

/** Seeded field stars of the HR diagram: main sequence, giants, white dwarfs. */
export function hrStars(n = 900, seed = 17) {
  const r = mulberry32(seed);
  const g = () => (r() + r() + r() - 1.5) / 1.5;
  const out: { lt: number; ll: number; m: number }[] = [];
  for (let i = 0; i < n; i++) {
    const kind = r();
    if (kind < 0.72) {
      const lt = lerp(3.48, 4.55, Math.pow(r(), 1.8));
      const ll = 7.0 * (lt - 3.762) + 0.0 + g() * 0.25 - 1.6 * Math.max(0, 3.6 - lt);
      out.push({ lt, ll, m: r() });
    } else if (kind < 0.9) {
      const lt = lerp(3.5, 3.72, r());
      out.push({ lt, ll: lerp(1.2, 3.4, r()) + g() * 0.2 - (lt - 3.5) * 3, m: r() });
    } else {
      const lt = lerp(3.8, 4.5, r());
      out.push({ lt, ll: -2.2 + (lt - 4.1) * 4 + g() * 0.3, m: r() });
    }
  }
  return out;
}

/** Axes, ticks and labels of the HR diagram. `k` reveals (0..1); `ink` is the line colour key. */
export function drawHRAxes(c: C2, b: HRBox, k = 1, ink: PaletteKey = 'bone', o: { labels?: boolean; size?: number } = {}) {
  if (k <= 0) return;
  const e = ease.outExpo(clamp(k));
  c.save();
  c.strokeStyle = rgba(ink, 0.7); c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(b.x, b.y + b.h * (1 - e)); c.lineTo(b.x, b.y + b.h); c.lineTo(b.x + b.w * e, b.y + b.h);
  c.stroke();
  const fs = o.size ?? 13;
  // temperature ticks (log), bottom
  for (const T of [40000, 20000, 10000, 6000, 4000, 3000]) {
    const x = hrX(b, Math.log10(T));
    if (x > b.x + b.w * e) continue;
    c.beginPath(); c.moveTo(x, b.y + b.h); c.lineTo(x, b.y + b.h + 8); c.stroke();
    if (o.labels !== false) mono(c, T >= 10000 ? `${T / 1000},000` : T.toLocaleString('en-US'), x, b.y + b.h + 26, { col: rgba(ink, 0.6), size: fs, align: 'center' });
  }
  // luminosity ticks, left
  for (let ll = -4; ll <= 6; ll += 2) {
    const y = hrY(b, ll);
    if (y < b.y + b.h * (1 - e)) continue;
    c.beginPath(); c.moveTo(b.x - 8, y); c.lineTo(b.x, y); c.stroke();
    if (o.labels !== false) mono(c, ll === 0 ? '1' : `10${sup(ll)}`, b.x - 14, y + 5, { col: rgba(ink, 0.6), size: fs, align: 'right' });
  }
  if (o.labels !== false) {
    c.globalAlpha = clamp(k * 2 - 1);
    mono(c, 'SURFACE TEMPERATURE  K  ←  hotter', b.x + b.w, b.y + b.h + 50, { col: rgba(ink, 0.55), size: fs, align: 'right' });
    c.save();
    c.translate(b.x - 70, b.y);
    c.rotate(-Math.PI / 2);
    mono(c, 'LUMINOSITY  L / L☉', 0, 0, { col: rgba(ink, 0.55), size: fs, align: 'right' });
    c.restore();
  }
  c.restore();
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export function sup(n: number) {
  const s = String(Math.abs(n)).split('').map((d) => SUP[+d]).join('');
  return n < 0 ? `⁻${s}` : s;
}

// ------------------------------------------------------------------ periodic table
export const ELEMENTS: [number, string, string, string][] = [
  [1, 'H', 'hydrogen', '1.008'], [2, 'He', 'helium', '4.003'], [6, 'C', 'carbon', '12.01'], [7, 'N', 'nitrogen', '14.01'],
  [8, 'O', 'oxygen', '16.00'], [10, 'Ne', 'neon', '20.18'], [12, 'Mg', 'magnesium', '24.31'], [14, 'Si', 'silicon', '28.09'],
  [16, 'S', 'sulfur', '32.06'], [20, 'Ca', 'calcium', '40.08'], [26, 'Fe', 'iron', '55.85'], [28, 'Ni', 'nickel', '58.69'],
  [79, 'Au', 'gold', '196.97'], [92, 'U', 'uranium', '238.03'],
];

/** One periodic-table tile. `fill`/`ink` are CSS colours. */
export function tile(c: C2, x: number, y: number, s: number, el: [number, string, string, string], o: { fill?: string; ink?: string; line?: string; alpha?: number } = {}) {
  const [z, sym, name, mass] = el;
  c.save();
  c.globalAlpha = o.alpha ?? 1;
  if (o.fill) { c.fillStyle = o.fill; c.fillRect(x, y, s, s); }
  c.strokeStyle = o.line ?? o.ink ?? rgba('bone', 0.6);
  c.lineWidth = 1;
  c.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  const ink = o.ink ?? rgba('bone');
  c.fillStyle = ink;
  c.font = font(F.mono(500), s * 0.13);
  c.textBaseline = 'alphabetic';
  c.fillText(String(z), x + s * 0.08, y + s * 0.19);
  c.textAlign = 'right';
  c.fillText(mass, x + s * 0.92, y + s * 0.19);
  c.textAlign = 'center';
  c.font = font(F.archivo(100, 800), s * 0.46);
  c.fillText(sym, x + s / 2, y + s * 0.66);
  c.font = font(F.mono(400), s * 0.1);
  c.fillText(name.toUpperCase(), x + s / 2, y + s * 0.87);
  c.restore();
}

// ------------------------------------------------------------------ GLSL: engraved star field
/**
 * starfield(px, scale, seed): intensity of a star field at logical pixel px. Stars are small
 * discs; the brightest get a thin four-point cross (engraved). Uses a few hashed grid layers.
 */
export const GLSL_STARS = /* glsl */ `
float starLayer(vec2 p, float cell, float seed, float density) {
  vec2 g = floor(p / cell), f = p - g * cell;
  float s = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = g + vec2(i, j);
    float h = hash12(c + seed);
    if (h > density) continue;
    vec2 pos = (vec2(i, j) + hash22(c + seed * 1.7)) * cell;
    vec2 d = f - pos;
    float m = pow(hash12(c * 1.31 + seed + 4.0), 6.0);   // magnitude: few bright, many faint
    float r = 0.7 + 1.6 * m;
    float disc = exp(-dot(d, d) / (r * r));
    float cross = 0.0;
    if (m > 0.35) {
      float L = 6.0 + 26.0 * m;
      cross = (exp(-abs(d.y) * 1.8) * smoothstep(L, 0.0, abs(d.x)) + exp(-abs(d.x) * 1.8) * smoothstep(L, 0.0, abs(d.y))) * 0.35 * m;
    }
    s += (disc * (0.25 + 1.6 * m) + cross);
  }
  return s;
}
float starfield(vec2 px, float scale, float seed) {
  return starLayer(px, 46.0 * scale, seed, 0.55) + starLayer(px + 13.0, 23.0 * scale, seed + 9.0, 0.35) * 0.6
       + starLayer(px + 71.0, 120.0 * scale, seed + 3.0, 0.5) * 1.4;
}`;
