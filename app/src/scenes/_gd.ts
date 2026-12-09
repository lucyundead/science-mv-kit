// Base scene class (from Twenty Times Around, adapted from Second Light's _lct.ts); the TTA ephemeris panel removed.
// Pure function of song time f.t; supports 16:9 landscape and 9:16 portrait (?portrait=1).
import type * as THREE from 'three';
import { Scene, type Frame, type PostOverrides } from '../engine/scene';
import { Layer2D, PORTRAIT, type FSPass } from '../engine/gl';
import { LineBatch } from '../engine/lines';
import { LIN, rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import type { Line, Lyrics } from '../engine/lyrics';
import { karaoke, mono, rowsFor, type C2 } from './_stellar';
import { View, drawStars, starsPass, type Cam, type Star3 } from './_world';

export type RGB = [number, number, number];
export const LYRIC = { x: 96, y: 1012, size: 70, family: F.archivo(100, 900) };

export const mulC = (c: readonly number[], k: number): RGB => [c[0]! * k, c[1]! * k, c[2]! * k];
export const C = (k: PaletteKey, s = 1): RGB => mulC(LIN[k], s);
export const mixC = (a: readonly number[], b: readonly number[], k: number): RGB => [
  a[0]! + (b[0]! - a[0]!) * k,
  a[1]! + (b[1]! - a[1]!) * k,
  a[2]! + (b[2]! - a[2]!) * k,
];

export interface SkyState { sky: number; bg: RGB; seed?: number; stars?: Star3[] }

export abstract class GdScene extends Scene {
  view = new View();
  stars!: FSPass;
  L = new Layer2D();
  lb = new LineBatch(70000, { screen2D: false, blend: 'add' });
  fx = new LineBatch(8000, { screen2D: true, blend: 'add' });

  override async init() {
    this.stars = starsPass();
    await this.setup();
  }
  setup(): Promise<void> | void {}
  abstract cam(t: number): Cam;
  clip(_t: number): [number, number] { return [0.05, 4000]; }
  sky(_t: number): SkyState { return { sky: 0.18, bg: C('ink') }; }
  world(_f: Frame, _out: THREE.WebGLRenderTarget, _v: View): void {}
  overlay(_c: C2, _f: Frame, _v: View): void {}
  effects(_f: Frame, _v: View): void {}
  /** 'none' by default: each scene sets its own line in the picture (_sung.ts); 'default' brings back the band. */
  lyricMode(_t: number): 'default' | 'scene' | 'none' { return 'none'; }
  post(_f: Frame): PostOverrides { return { bloom: 0.62, grain: 0.024, vignette: 0.40 }; }

  line(t: number): Line | null { return activeLine(this.ctx.lyrics, t, this.ctx.start, this.ctx.end); }

  render(f: Frame, out: THREE.WebGLRenderTarget): PostOverrides {
    const { renderer, comp } = this.ctx;
    const v = this.view.set(this.cam(f.t), this.clip(f.t));
    const s = this.sky(f.t);
    drawStars(this.stars, renderer, out, v, f.t, s.stars ?? [], { sky: s.sky, skySeed: s.seed ?? 5, bg: s.bg });
    this.lb.clear();
    this.world(f, out, v);
    this.lb.render(renderer, out, v.cam);

    this.fx.clear();
    this.effects(f, v);

    const c = this.L.ctx;
    this.L.clear();
    this.overlay(c, f, v);
    if (!(globalThis as any).__clean) {
      const lm = this.lyricMode(f.t);
      if (lm === 'default') {
        const l = this.line(f.t);
        if (l) sing(c, l, f.t);
      }
    }
    this.L.upload();
    comp.draw(renderer, this.L.texture, out);
    this.fx.render(renderer, out);

    const sec = this.ctx.audio.sections.find((q) => f.t >= q.start && f.t < q.end)?.name ?? '';
    const k = /chorus|final/.test(sec) ? 0.01 : 0.004;
    return { zoom: 1 + k * f.a.kick, ...this.post(f) };
  }
}

/** Active lyric line in [start, end): currently sung, next within 0.55 s, or last within 0.75 s (plates and AI clips). */
export function activeLine(ly: Lyrics, t: number, start: number, end: number): Line | null {
  const now = ly.lineAt(t);
  if (now) return now;
  const nx = ly.nextLine(t);
  if (nx && nx.start - t < 0.55 && nx.start < end) return nx;
  const ls = ly.lastLine(t);
  return ls && t - ls.end < 0.75 && ls.end > start ? ls : null;
}

/** Balanced-row karaoke lyrics bottom-left (landscape) or centred under the band (portrait). */
export function sing(c: C2, l: Line, t: number, o: { x?: number; y?: number; size?: number; sung?: PaletteKey } = {}) {
  if (PORTRAIT) {
    karaoke(c, l, t, LYRIC.x, LYRIC.y, { size: o.size ?? LYRIC.size, family: LYRIC.family, unsung: rgba('bone', 0.25), sung: o.sung ?? 'bone' });
    return;
  }
  const size = o.size ?? LYRIC.size;
  const rows = rowsFor(l, LYRIC.family, size, 1728);
  const lead = size * 1.1;
  const y0 = (o.y ?? LYRIC.y) - (rows.length - 1) * lead;
  // Subtle dark ink gradient scrim under lyric band (Opus 5.5 §2.7: keeps lyrics crisp over bright galaxies)
  c.save();
  const scrim = c.createLinearGradient(0, y0 - size * 1.25, 0, 1080);
  scrim.addColorStop(0, 'rgba(10,11,16,0)');
  scrim.addColorStop(0.45, 'rgba(10,11,16,0.34)');
  scrim.addColorStop(1, 'rgba(10,11,16,0.52)');
  c.fillStyle = scrim;
  c.fillRect(0, y0 - size * 1.25, 1920, 1080 - (y0 - size * 1.25));
  c.restore();
  karaoke(c, l, t, o.x ?? LYRIC.x, y0, {
    size, family: LYRIC.family, rows, leading: lead, unsung: rgba('bone', 0.25), sung: o.sung ?? 'bone',
  });
}

/** A scene title, top left, with its source line in small mono under it. The title is fitted to CAP_W px so it never
 *  reaches the top-right lyric band (LyricScene.band: odd phrases can start at x ≈ 990); an "A · B" title that would
 *  shrink below 3/4 size breaks after A instead. */
const CAP_W = 760;
export function capTitle(c: C2, big: string, small: string, k: number, col: PaletteKey = 'bone', y = 250, size = 58) {
  if (k <= 0) return;
  const fam = F.archivo(100, 900);
  const fit = (s: string) => { c.font = font(fam, size); const w = c.measureText(s).width; return w > CAP_W ? (size * CAP_W) / w : size; };
  let rows = [big];
  if (fit(big) < size * 0.75 && big.includes(' · ')) { const i = big.indexOf(' · '); rows = [big.slice(0, i), big.slice(i + 3)]; }
  c.save(); c.globalAlpha = k; c.fillStyle = rgba(col);
  let yy = y;
  rows.forEach((r, j) => { const px = fit(r); if (j) yy += px * 1.1; c.font = font(fam, px); c.fillText(r, 140, yy); });
  c.restore();
  mono(c, small, 144, yy + 40, { col: rgba('bone', 0.65 * k), size: 15, keep: true });
}
