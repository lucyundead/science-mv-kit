// giant — lines 20–21 (Week 4: stellar evolution). The future, marked as such.
//   "Our Sun will swell up red,": in ~5 billion years the Sun leaves the main sequence and swells into a red giant,
//          ~100–200 times wider at the tip of the giant branch (Sackmann, Boothroyd & Kraemer 1993, ApJ 418, 457).
//   "and then fuse helium as well,": cut open: helium burning in the core, 3 ⁴He → ¹²C (the triple-alpha process).
//   "and leave a white dwarf,": the envelope goes; the hot core remains: a white dwarf.
//   "Earth-sized, glowing in a cast-off shell.": the white dwarf beside Earth (~0.6 M☉ in a ~6,000 km radius), then
//          the camera pulls back into a cast-off shell: the Ring Nebula (M57) seen by JWST (ESA/Webb weic2320),
//          2,600 light-years away — what the Sun's shell may look like.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog } from '../engine/util';
import { C, capTitle } from './_gd';
import { Earth } from './_earth';
import { ImageCard } from './_image';
import { LyricScene } from './_lyric';
import { orbCam, p3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const O = p3(), WD = p3(40, 0, 0), RWD = 0.06, EARTH = p3(40.22, 0.02, 0.05);

export default class Giant extends LyricScene {
  earth = new Earth();
  ring = new ImageCard('/assets/m57_jwst.jpg', { edge: 0.75, black: 0.04 });
  override async setup() { await Promise.all([this.earth.ready, this.ring.ready]); }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Our Sun will swell'), ly.get('and leave a white dwarf')]; }
  override big() { return ['red', 'helium', 'white', 'dwarf', 'earth-sized', 'shell'] ; }
  shot(i: number) {
    return [
      { a: orbCam(O, 0.4, 0.12, 14, 40), b: orbCam(O, 0.45, 0.12, 30, 40) },
      { a: orbCam(O, 1.2, 0.15, 26, 40), b: orbCam(O, 1.25, 0.15, 24, 40) },
      { a: orbCam(WD, 0.2, 0.1, 0.75, 40), b: orbCam(WD, 0.25, 0.1, 0.7, 40), cut: true },
      { a: orbCam(WD, 0.25, 0.1, 1.0, 40), b: orbCam(WD, 0.25, 0.1, 9, 40) },
    ][Math.min(i, 3)]!;
  }
  private swell(t: number) { const p = this.phrases()[0]!; return prog(t, p.at, p.end + 0.6, ease.inOutSine); }
  override sky(t: number) {
    const ph = this.phrases(), s = this.swell(t), cutk = prog(t, ph[1]!.at - 0.2, ph[1]!.at + 0.3);
    if (t < ph[2]!.at) return { sky: 0.15, bg: C('ink'), stars: [{ c: O, R: lerp(1.2, 7, s), temp: lerp(0.62, 0.32, s), act: 0.7, seed: 3, boil: lerp(1, 0.25, s), glow: 0.8, ...(cutk > 0.5 ? { cut: 1, cutYaw: 1.1, core: 0.06, conv: 0.15 } : {}) }] };
    return { sky: 0.15, bg: C('ink'), stars: [{ c: WD, R: RWD, temp: 1, act: 0, seed: 5, smooth: true, glow: 0.6 }] };
  }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases();
    if (t < ph[2]!.at) return;
    this.earth.draw(this.ctx.renderer, out, v, t, EARTH, 0.064, p3(WD.x - EARTH.x, 0, 0));
    const kr = prog(t, ph[3]!.at + 0.2, ph[3]!.end, ease.inOutSine);
    this.ring.draw(this.ctx.renderer, out, v, WD, 7.5, { I: kr });
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), s = this.swell(t);
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => capTitle(c, big, small, k, col as PaletteKey, y, 60);
    const k0 = prog(t, ph[0]!.at, ph[0]!.at + 0.5) * (1 - prog(t, ph[1]!.at - 0.2, ph[1]!.at));
    cap('IN ~5 BILLION YEARS', `A RED GIANT · ~${Math.round(lerp(1, 100, s))} × WIDER · THE FUTURE (MODEL)`, k0, 'signal');
    const k1 = prog(t, ph[1]!.at, ph[1]!.at + 0.5) * (1 - prog(t, ph[2]!.at - 0.2, ph[2]!.at));
    if (k1 > 0) {
      c.save(); c.globalAlpha = k1; c.font = font(F.serif(600, true), 76); c.fillStyle = rgba('bone'); c.fillText('3 ⁴He → ¹²C', 140, 250); c.restore();
      mono(c, 'HELIUM FUSION IN THE CORE', 144, 290, { col: rgba('bone', 0.65 * k1), size: 15, keep: true });
      const q = v.proj(O);
      if (q) mono(c, 'He CORE', q.x + 30, q.y - 20, { col: rgba('bone', 0.9 * k1), size: 15, keep: true });
    }
    const k2 = prog(t, ph[2]!.at, ph[2]!.at + 0.4) * (1 - prog(t, ph[3]!.end - 0.2, ph[3]!.end + 0.3));
    if (k2 > 0) {
      const a = v.proj(WD), b = v.proj(EARTH);
      if (a) mono(c, 'WHITE DWARF', a.x, a.y + 70, { col: rgba('ice', k2), size: 16, keep: true, align: 'center' });
      if (b) mono(c, 'EARTH', b.x, b.y + 70, { col: rgba('bone', k2), size: 16, keep: true, align: 'center' });
      cap('EARTH-SIZED', '~0.6 SUN MASSES IN A BALL THE SIZE OF EARTH', k2 * prog(t, ph[3]!.at - 0.3, ph[3]!.at), 'ice');
    }
    const kr = prog(t, ph[3]!.at + 0.8, ph[3]!.end);
    if (kr > 0) mono(c, 'THE RING NEBULA (M57) · JWST · ESA/WEBB, NASA, CSA', 1778, 1040, { col: rgba('bone', 0.65 * kr), size: 13, keep: true, align: 'right' });
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.6, grain: 0.03, vignette: 0.45 }; }
}
