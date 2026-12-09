// A scene sung phrase by phrase (the Week 1–2 style, docs/DESIGN.md §2) without hand-placing every phrase:
//   phrasesOf: lines → phrases of ≤ 8 words: cut at ; : . ? ! first, then at the comma nearest the middle, then at
//              the middle word; `breaks` names words that must start a phrase (to keep sense: "was forged …").
//   LyricScene: one camera shot per phrase (the scene's shot(i, p)), and each phrase written in the plane facing
//              its shot's camera, alternating a low band and a mid band (so the held phrase and the next one never
//              sit on each other); place(i, p) overrides a phrase's path.
import type { Line } from '../engine/lyrics';
import { GdScene } from './_gd';
import { faceLine, shotCam, sungWorld, type Shot } from './_stage';
import type { Cam, P3, View } from './_world';
import type { C2 } from './_stellar';
import type { Pt } from './_sung';

export interface Ph { line: Line; from: number; to: number; at: number; end: number; i: number; text: string }

const PUNCT = /[;:.?!]$/, COMMA = /,$/;
export function phrasesOf(lines: Line[], o: { max?: number; breaks?: Record<string, string[]> } = {}): Ph[] {
  const max = o.max ?? 8, out: Ph[] = [];
  const key = (w: string) => w.toLowerCase().replace(/[^a-z0-9'’-]/g, '');
  for (const l of lines) {
    const n = l.words.length, w = l.words.map((x) => x.w.trim());
    const fixed = new Set<number>();
    for (const [snip, ws] of Object.entries(o.breaks ?? {})) {
      if (!l.words.map((x) => x.w).join(' ').startsWith(snip)) continue;
      for (const b of ws) { const k = w.findIndex((x, i) => i > 0 && key(x) === key(b)); if (k > 0) fixed.add(k); }
    }
    let segs: [number, number][] = [];
    let s = 0;
    for (let i = 0; i < n - 1; i++) if ((PUNCT.test(w[i]!) && i + 1 - s >= 2 && n - i - 1 >= 2) || fixed.has(i + 1)) { segs.push([s, i + 1]); s = i + 1; }
    segs.push([s, n]);
    const split = (a: number, b: number): [number, number][] => {
      if (b - a <= max) return [[a, b]];
      let best = -1, d = 1e9;
      for (let i = a + 2; i <= b - 2; i++) if (COMMA.test(w[i - 1]!) && Math.abs(i - (a + b) / 2) < d) { d = Math.abs(i - (a + b) / 2); best = i; }
      if (best < 0) best = Math.round((a + b) / 2);
      return [...split(a, best), ...split(best, b)];
    };
    segs = segs.flatMap(([a, b]) => split(a, b));
    for (const [a, b] of segs) out.push({ line: l, from: a, to: b, at: l.words[a]!.start, end: l.words[b - 1]!.end, i: out.length, text: w.slice(a, b).join(' ') });
  }
  out.forEach((p, i) => (p.i = i));
  return out;
}

export interface ShotDef { a: Cam; b?: Cam; cut?: boolean }
export interface Place { path: P3[]; size: number; align?: 'start' | 'center' }

export abstract class LyricScene extends GdScene {
  private _ph: Ph[] | null = null;
  private _shots: Shot[] | null = null;
  /** The scene's lyric lines, by unique snippets. */
  abstract lyricLines(): Line[];
  abstract shot(i: number, p: Ph): ShotDef;
  big(): string[] { return []; }
  breaks(): Record<string, string[]> { return {}; }
  /** Override where phrase i is written (default: a band of the frame facing its shot's camera). */
  place(_i: number, _p: Ph): Place | null { return null; }
  /** Bands, in units of the half-height h at the shot's target: [x centre, y, width]. Even phrases low and full
   *  width; odd ones top right (the top left keeps the equations and captions). */
  band(i: number): [number, number, number] { return i % 2 ? [0.95, 0.5, 1.6] : [0, -0.6, 2.9]; }

  phrases(): Ph[] { return (this._ph ??= phrasesOf(this.lyricLines(), { breaks: this.breaks() })); }
  shots(): Shot[] {
    return (this._shots ??= this.phrases().map((p, i) => { const s = this.shot(i, p); return { at: i === 0 ? this.ctx.start : p.at, a: s.a, b: s.b, cut: s.cut ? p.at : undefined }; }));
  }
  cam(t: number) { return shotCam(t, this.shots()); }
  /** The phrase sung (or held) at t: for labels that follow the lyric. */
  phraseAt(t: number): Ph | null { let r: Ph | null = null; for (const p of this.phrases()) if (t >= p.at - 0.35) r = p; return r; }

  sing(c: C2, t: number, v: View) {
    const ph = this.phrases(), sh = this.shots(), big = this.big();
    let enter: Pt = { x: 960, y: 260 };
    ph.forEach((p, i) => {
      const nx = ph[i + 1];
      if (t < p.at - 1 || (nx && t > nx.end + 1.5 && t > p.end + 3)) { return; }
      const cam = sh[i]!.a, h = Math.hypot(cam.pos.x - cam.tgt.x, cam.pos.y - cam.tgt.y, cam.pos.z - cam.tgt.z) * Math.tan((cam.fov * Math.PI) / 360);
      const [bx, by, bw] = this.band(i);
      const pl = this.place(i, p) ?? { path: faceLine(cam, bx * h, by * h, bw * h), size: 0.16 * h, align: 'center' as const };
      const leave = nx && nx.line !== p.line ? nx.at - 0.35 : undefined;
      const r = sungWorld(c, p.line, t, v, pl.path, { from: p.from, to: p.to, size: pl.size, big, bigScale: 1.7, align: pl.align ?? 'center', fx: this.fx, enter, leave });
      enter = r.end;
    });
  }
}
