// intro (4 bars, before the first line). The real sky (ESO/S. Brunier 360° panorama, eso0932a, CC BY 4.0) turns
// slowly; one packet of white light comes in from deep space, passes a glass prism and fans out into its colours
// (dispersion: shorter wavelengths bend more, so violet is turned most). The spectrum is the title's floor.
// Trace the ESO panorama through the five faces, including internal reflection and RGB dispersion.
import * as THREE from 'three';
import { clearRT, makeRT } from '../engine/gl';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { clamp, ease, lerp, prog } from '../engine/util';
import { C, GdScene } from './_gd';
import { MilkyWay } from './_milkyway';
import { packet, waveRGB } from './_photon';
import { Prism } from './_prism';
import { WordCard } from './_words';
import { camKeys, p3, type View } from './_world';
import type { C2 } from './_stellar';

const IN = p3(-0.55, -0.05, 0);               // where the white beam enters the left face
const OUT = p3(0.5, -0.15, 0);                // where the colours leave the right face
const SRC = p3(-16, 5.5, -16);                // far away, up and to the left (in view from the start)
const SCREEN_X = 7.5;                         // the colours land on a plane at x = 7.5

export default class Intro extends GdScene {
  sky3 = new MilkyWay();
  title = new WordCard('READ THE LIGHT', { px: 220, tracking: 8 });
  bg = makeRT();
  prism = new Prism(this.sky3);

  override async setup() { await this.sky3.ready; }

  cam(t: number) {
    return camKeys(t, [
      [0, { pos: p3(-2.0, 1.2, 12), tgt: p3(-5, 1.8, -6), roll: 0.04, fov: 48 }],
      [4.2, { pos: p3(-0.4, 0.6, 8.5), tgt: p3(0.6, 0.2, 0), roll: 0, fov: 44 }, ease.inOutCubic],
      [this.ctx.end, { pos: p3(2.2, 0.9, 10.5), tgt: p3(3.4, 0.6, 0), roll: 0, fov: 44 }, ease.inOutSine],
    ]);
  }

  override sky() { return { sky: 0, bg: C('ink') }; }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, lb = this.lb, { renderer } = this.ctx;
    const kIn = prog(t, 0, 1.4, ease.outCubic), tHit = 4.35;
    // the sky into bg, onto the frame, then the glass prism over it, refracting bg
    clearRT(renderer, this.bg, C('ink'));
    this.sky3.drawSpace(renderer, this.bg, v, { yaw: 1.9 + t * 0.012, I: 0.85 * kIn });
    this.ctx.comp.draw(renderer, this.bg.texture, out);
    this.prism.draw(renderer, out, v, this.bg.texture, kIn);
    // the white packet, from deep space to the prism's left face
    const kFly = prog(t, 0.3, tHit, ease.inQuad);
    if (t < tHit + 0.3) {
      const at = p3(lerp(SRC.x, IN.x, kFly), lerp(SRC.y, IN.y, kFly), lerp(SRC.z, IN.z, kFly));
      packet(lb, v, at, p3(IN.x - SRC.x, IN.y - SRC.y, IN.z - SRC.z), { len: 3.6, lam: 0.32, nm: 560, rgb: [1.0, 0.97, 0.9], I: 1.8 * kIn * (1 - prog(t, tHit, tHit + 0.3)), t });
    }
    // the beam inside the glass (subtle internal dispersion), then the fan of colours (400 → 700 nm, violet turned most)
    const kFan = prog(t, tHit, tHit + 1.1, ease.outCubic);
    if (kFan > 0) {
      for (let i = 0; i <= 120; i++) {   // 2.5 nm apart, so the colours merge into one continuous band
        const u = i / 120, nm = 400 + i * 2.5, col = waveRGB(nm), dy = lerp(-3.4, -1.0, u);   // bend: violet lowest
        const exit = p3(OUT.x, OUT.y + lerp(-0.14, 0.08, u), OUT.z);
        if (i % 15 === 0) lb.seg(IN.x, IN.y, IN.z, exit.x, exit.y, exit.z, 2.2, col[0] * 0.85, col[1] * 0.85, col[2] * 0.85, 0.5);
        const end = p3(SCREEN_X, exit.y + dy * 0.9 + 1.6, 0), e = p3(lerp(exit.x, end.x, kFan), lerp(exit.y, end.y, kFan), 0);
        lb.seg(exit.x, exit.y, exit.z, e.x, e.y, e.z, 3.2, col[0] * 0.62, col[1] * 0.62, col[2] * 0.62, 0.55);
      }
    }

    // the title over the colours, on the downbeat after the light splits
    const kT = prog(t, 4.62, 5.6, ease.outCubic) * (1 - prog(t, this.ctx.end - 0.35, this.ctx.end));
    this.lb.render(renderer, out, v.cam); this.lb.clear();
    this.title.draw(renderer, out, v, p3(3.2, 2.7, 0.2), lerp(7.2, 7.8, kT), { I: kT * 1.1 });
  }

  override overlay(c: C2, f: Frame, v: View) {
    const k = prog(f.t, 5.4, 6.4, ease.outCubic) * (1 - prog(f.t, this.ctx.end - 0.35, this.ctx.end));
    if (k <= 0) return;
    c.save();
    c.globalAlpha = k; c.textAlign = 'center';
    c.fillStyle = rgba('bone', 0.9);
    c.font = font(F.mono(500), 26); c.letterSpacing = '6px';
    const q = v.proj(p3(3.2, 1.95, 0.2));   // under the title, in the world
    if (q) c.fillText('AN INTRODUCTION TO ASTRONOMY · TWELVE WEEKS', q.x, q.y);
    c.restore();
  }

  override post(f: Frame): PostOverrides {
    return { bloom: 0.75, grain: 0.024, vignette: 0.42, fade: 1 - clamp(f.t / 0.6) };
  }
}
