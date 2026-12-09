// outro — the instrumental tail. The night sky turning; the title, the twelve weeks, and the credits in short.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog } from '../engine/util';
import { C, GdScene } from './_gd';
import { MilkyWay } from './_milkyway';
import { WordCard } from './_words';
import { p3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const LINES = [
  'LIGHT · STARS FORM · INSIDE A STAR · HOW STARS DIE · THE MILKY WAY · GALAXIES',
  'BLACK HOLES · THE DARK UNIVERSE · COSMOLOGY · EXOPLANETS · EARTH, VENUS, MARS · AI',
  '',
  'IMAGES: NASA, ESA, CSA, STScI, ESO, EHT, NOIRLAB/RUBIN, PLANCK, GAIA (ESA/GAIA/DPAC), HI4PI',
  'DATA: SDSS, NASA EXOPLANET ARCHIVE, PANTHEON+, LIGO/GWOSC, JWST ERS, KORMENDY & HO 2013, GILLESSEN ET AL. 2017',
  'ENGINE: p-doom (mexicat/pdoom-video, MIT) · FULL CREDITS: docs/CREDITS.md',
];

export default class Outro extends GdScene {
  sky3 = new MilkyWay();
  title = new WordCard('READ THE LIGHT', { px: 220, tracking: 8 });
  override async setup() { await this.sky3.ready; }
  cam(t: number) { const k = prog(t, this.ctx.start, this.ctx.end); return { pos: p3(0, 0.6, 0), tgt: p3(0, lerp(4, 6, k), -20), roll: 0, fov: 50 }; }
  override sky() { return { sky: 0.2, bg: C('ink') }; }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, r = this.ctx.renderer, k = 1 - prog(t, this.ctx.end - 1.5, this.ctx.end);
    this.sky3.drawSpace(r, out, v, { yaw: 1.2 + t * 0.01, I: 0.95 * k });
    this.title.draw(r, out, v, p3(0, 5.6, -20), 13.5, { I: 1.1 * k });
  }
  override overlay(c: C2, f: Frame, _v: View) {
    const t = f.t, k = prog(t, this.ctx.start + 0.8, this.ctx.start + 2, ease.outCubic) * (1 - prog(t, this.ctx.end - 1.5, this.ctx.end));
    c.save(); c.globalAlpha = k; c.textAlign = 'center';
    c.font = font(F.archivo(87.5, 800), 30); c.fillStyle = rgba('signal'); c.fillText('AN INTRODUCTION TO ASTRONOMY · TWELVE WEEKS', 960, 640);
    c.restore();
    LINES.forEach((s, i) => mono(c, s, 960, 720 + i * 34, { col: rgba('bone', 0.75 * k), size: 14, keep: true, align: 'center' }));
  }
  override post(): PostOverrides { return { bloom: 0.55, grain: 0.03, vignette: 0.45 }; }
}
