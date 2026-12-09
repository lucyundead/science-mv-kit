// scale — line 1, "eight minutes from the Sun to you; from stars, years long ago." (Week 1: scales and units)
// A packet leaves the Sun and reaches Earth in 8 min 19 s (1 au / c = 499.0 s, IAU 2012). On "stars" the camera
// pulls far back: Proxima Centauri, the nearest star, 4.25 light-years away (Gaia DR3 parallax 768.07 mas), and its
// light still on the way. One light-year = 9.46 trillion km. Sizes and distances are not to scale (labelled).
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog } from '../engine/util';
import { C, GdScene } from './_gd';
import { Earth } from './_earth';
import { MilkyWay } from './_milkyway';
import { packet } from './_photon';
import { when } from './_words';
import { splitAfter } from './_sung';
import { shotCam, sungWorld } from './_stage';
import { camKeys, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const SUN = p3(-7, 0, 0), EARTH = p3(7, 0, 0), PROX = p3(-120, 6, -40);

export default class Scale extends GdScene {
  earth = new Earth();
  sky3 = new MilkyWay();
  override async setup() { await Promise.all([this.earth.ready, this.sky3.ready]); }

  private tStars() { return when(this.ctx.lyrics.get('eight minutes from'), 'stars')[0]; }

  /** Two shots: close, following the writing from the Sun to Earth; then far back, Proxima and its light. */
  cam(t: number) {
    const L = this.ctx.lyrics.get('eight minutes from'), k = splitAfter(L, ';');
    return shotCam(t, [
      { at: this.ctx.start, a: { pos: p3(-4.5, 2.2, 10.5), tgt: p3(-3.2, 0.7, 0), roll: 0.03, fov: 46 }, b: { pos: p3(5.0, 1.8, 10.5), tgt: p3(4.6, 0.6, 0), roll: -0.02, fov: 46 } },
      { at: L.words[k]!.start, a: { pos: p3(-58, 14, 118), tgt: p3(-58, 9, -10), roll: 0, fov: 50 }, b: { pos: p3(-62, 16, 130), tgt: p3(-60, 9, -12), roll: 0, fov: 50 } },
    ], 0.55);
  }


  override clip(): [number, number] { return [0.05, 6000]; }
  override sky() {
    return { sky: 0, bg: C('ink'), stars: [
      { c: SUN, R: 1.3, temp: 0.62, act: 0.7, glow: 1.4, bright: 1.2, seed: 4 },
      { c: PROX, R: 0.45, temp: 0.08, act: 1.0, glow: 1.6, bright: 1.1, seed: 9 },
    ] };
  }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, s = this.ctx.start, { renderer } = this.ctx, ts = this.tStars();
    this.sky3.drawSpace(renderer, out, v, { yaw: 0.6, I: 0.35 });
    const sd = p3(SUN.x - EARTH.x, SUN.y - EARTH.y, SUN.z - EARTH.z);
    this.earth.draw(renderer, out, v, t, EARTH, 0.42, sd);
    // the Sun's packet: 8 min 19 s, crossing the gap during the first half of the line
    const k1 = prog(t, s + 0.2, ts - 0.4, ease.inOutSine);
    if (k1 > 0 && k1 < 1) {
      const a = p3(SUN.x + 1.4, 0, 0), b = p3(EARTH.x - 0.5, 0, 0);
      packet(this.lb, v, p3(lerp(a.x, b.x, k1), 0, 0), p3(1, 0, 0), { len: 2.4, lam: 0.24, rgb: [1.0, 0.95, 0.85], I: 1.3, t });
    }
    // Proxima's packet, still on its way (a third of the way here)
    const k2 = prog(t, ts, this.ctx.end, ease.linear);
    if (k2 > 0) {
      const a = PROX, b = SUN, kk = lerp(0.18, 0.34, k2);
      const at = p3(lerp(a.x, b.x, kk), lerp(a.y, b.y, kk), lerp(a.z, b.z, kk));
      packet(this.lb, v, at, p3(b.x - a.x, b.y - a.y, b.z - a.z), { len: 14, lam: 1.4, nm: 660, I: 1.2 * prog(t, ts, ts + 0.6), t });
      // the track ahead, dotted
      for (let i = 0; i < 40; i++) {
        const u0 = kk + (i / 40) * (1 - kk) + 0.002, u1 = u0 + 0.008;
        if (i % 2) continue;
        this.lb.seg(lerp(a.x, b.x, u0), lerp(a.y, b.y, u0), lerp(a.z, b.z, u0), lerp(a.x, b.x, u1), lerp(a.y, b.y, u1), lerp(a.z, b.z, u1), 1.2, 0.8, 0.75, 0.7, 0.35 * k2);
      }
    }
  }

  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, s = this.ctx.start, ts = this.tStars();
    // the line in the picture: its first half rides above the Sun–Earth track, the second along Proxima's light
    const L = this.ctx.lyrics.get('eight minutes from'), k = splitAfter(L, ';'), n = 24;
    const along = (a: P3, b: P3, dy: number) => Array.from({ length: n + 1 }, (_, i) => p3(lerp(a.x, b.x, i / n), lerp(a.y, b.y, i / n) + dy, lerp(a.z, b.z, i / n)));
    const r1 = sungWorld(c, L, t, v, along(p3(SUN.x + 1.3, 0, 0), p3(EARTH.x + 2.5, 0, 0), 0.75), { to: k, size: 0.95, big: ['eight', 'minutes'], align: 'center', fx: this.fx });
    // (in screen space: the camera is pulling back while it is sung)
    sungWorld(c, L, t, v, along(p3(PROX.x - 4, PROX.y, PROX.z), p3(SUN.x + 12, SUN.y, SUN.z + 8), 15), { from: k, size: 7, big: ['stars', 'years'], align: 'center', fx: this.fx, enter: r1.end });
    // the clock on the packet while it flies
    const k1 = prog(t, s + 0.2, ts - 0.4, ease.inOutSine);
    if (k1 > 0.06 && k1 < 1) {
      const p = v.proj(p3(lerp(SUN.x + 1.4, EARTH.x - 0.5, k1), 0.75, 0)), sec = 499 * k1;
      if (p) mono(c, `${Math.floor(sec / 60)} MIN ${String(Math.floor(sec % 60)).padStart(2, '0')} S`, p.x, p.y, { size: 22, align: 'center', col: rgba('bone', 0.9), keep: true });
    }
    // 4.2 YEARS near Proxima's packet, and the light-year
    const kB = prog(t, ts + 0.9, ts + 1.6, ease.outCubic);
    const pp = v.proj(PROX);
    if (pp && kB > 0) {
      c.save(); c.globalAlpha = kB;
      c.font = font(F.archivo(100, 900), 58); c.fillStyle = rgba('bone', 0.95); c.textAlign = 'left';
      c.fillText('4.25 YEARS', pp.x + 40, pp.y + 70);
      c.font = font(F.archivo(87.5, 600), 26); c.fillStyle = rgba('bone', 0.8);
      c.fillText('PROXIMA CENTAURI, THE NEAREST STAR', pp.x + 42, pp.y + 108);
      c.fillText('1 LIGHT-YEAR = 9.46 TRILLION KM', pp.x + 42, pp.y + 144);
      c.restore();
    }
    mono(c, 'SIZES AND DISTANCES NOT TO SCALE', 1856, 900, { size: 15, align: 'right', col: rgba('bone', 0.55), keep: true });
  }

  override post(): PostOverrides { return { bloom: 0.7, grain: 0.024, vignette: 0.42 }; }
}
