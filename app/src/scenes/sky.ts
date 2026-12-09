// sky — line 0, "The oldest science started when you watched me come and go" (Week 1).
// Babylon (32.54° N, 44.42° E) at dusk, looking west-north-west: the Sun sets, the sky darkens and the real sky
// (ESO/S. Brunier panorama eso0932a, CC BY 4.0, placed by latitude and sidereal time) wheels about the north
// celestial pole, sped up. Babylonian astronomical diaries were kept from 652 BCE (Sachs & Hunger 1988).
// The ziggurat silhouette is Etemenanki's stepped form (base ~91 m; illustrative, not surveyed).
// Key words: THE OLDEST SCIENCE, made of stars on the sky.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { clamp, ease, lerp, prog } from '../engine/util';
import { GdScene } from './_gd';
import { MilkyWay } from './_milkyway';
import { horVec } from './_sky';
import { packet } from './_photon';
import { StarWord } from './_words';
import { shotCam, sungWorld } from './_stage';
import { p3, type Cam, type P3, type View } from './_world';
import type { C2 } from './_stellar';

const LAT = 32.54;
const AZ0 = 285;   // the star words stand at az AZ0 + 12
const sunDir = (alt: number) => horVec(alt, 272);   // equinox sunset, a little north of west

export default class Sky extends GdScene {
  sky3 = new MilkyWay();
  word = new StarWord('THE OLDEST SCIENCE', { size: 150, step: 5 });

  override async setup() { await this.sky3.ready; }
  private k(t: number) { return prog(t, this.ctx.start, this.ctx.end); }
  /** The Sun's altitude: setting in the first second and a half, then gone. */
  private sunAlt(t: number) { return lerp(1.5, -6, prog(t, this.ctx.start, this.ctx.end, ease.inQuad)); }   // the glow stays in the west

  /** Two shots: the star words high in the sky; then down to the horizon, panning to the sunset as the rest is written. */
  cam(t: number) {
    const l = this.ctx.lyrics.get('The oldest science'), look = (alt: number, az: number, fov: number): Cam => { const d = horVec(alt, az); return { pos: p3(0, 0.002, 0), tgt: p3(d.x * 10, d.y * 10, d.z * 10), roll: 0, fov }; };
    return shotCam(t, [
      { at: this.ctx.start, a: look(19, 297, 66), b: look(22, 298, 58) },
      { at: l.words[3]!.start, a: look(6, 216, 46), b: look(5, 264, 44) },
    ], 0.5);
  }

  override sky(t: number) {
    const sa = this.sunAlt(t), sd = sunDir(sa);
    const day = clamp((sa + 8) / 10);   // twilight
    return {
      sky: 0, bg: [0.004 + 0.05 * day, 0.006 + 0.03 * day, 0.012 + 0.02 * day] as [number, number, number],
      stars: sa > -1.2 ? [{ c: p3(sd.x * 60, sd.y * 60, sd.z * 60), R: 0.28, temp: 0.32, act: 0.2, glow: 2.2, bright: 1.6, seed: 2 }] : [],
    };
  }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, { renderer } = this.ctx, sa = this.sunAlt(t), dusk = clamp((sa + 9) / 10);
    // sidereal time racing on: the sky turns ~70° in the line (a time-lapse)
    const lst = 95 + 70 * ease.inOutSine(this.k(t));
    this.sky3.draw(renderer, out, v, LAT, lst, { I: lerp(1.0, 0.1, dusk), glow: [0.5 * dusk + 0.03, 0.17 * dusk + 0.012, 0.05 * dusk + 0.008] });
    // the last light of the Sun reaches the watcher: a packet from the setting Sun to the camera
    const kP = prog(t, this.ctx.start + 0.2, this.ctx.start + 2.3, ease.inCubic);
    if (kP > 0 && kP < 1) {
      const sd = sunDir(Math.max(sa, 0.5)), from = p3(sd.x * 30, sd.y * 30 + 0.4, sd.z * 30), to = p3(0.3, 0.05, -0.6);
      const at = p3(lerp(from.x, to.x, kP), lerp(from.y, to.y, kP), lerp(from.z, to.z, kP));
      packet(this.lb, v, at, p3(to.x - from.x, to.y - from.y, to.z - from.z), { len: 4, lam: 0.5, nm: 600, I: 1.2, t });
    }
    // THE OLDEST SCIENCE, made of stars, high in the turning sky
    // the line's first three words are the stars (they gather as they are sung)
    const l = this.ctx.lyrics.get('The oldest science'), w0 = l.words[0]!.start, w1 = l.words[2]!.end;
    const kw = prog(t, w0 - 0.25, w1 + 0.3, ease.outCubic), d = horVec(22, AZ0 + 12), c = p3(d.x * 12, d.y * 12, d.z * 12);
    const r = horVec(0, AZ0 + 12 + 90), u = p3(0, 1, 0);
    this.word.draw(this.lb, t, c, p3(r.x, 0, r.z), u, 0.0105, kw, { out: prog(t, w1 + 0.3, w1 + 0.65), col: [1.25, 1.12, 0.92] });
  }

  /** The rest of the line written just above the horizon (behind the palms and the tower), then the ground. */
  override overlay(c: C2, f: Frame, v: View) {
    const l = this.ctx.lyrics.get('The oldest science'), path: P3[] = [];
    for (let az = 196; az <= 272; az += 2) { const h = horVec(2.6, az); path.push(p3(h.x * 30, h.y * 30, h.z * 30)); }
    sungWorld(c, l, f.t, v, path, { from: 3, size: 1.6, bigScale: 1.45, big: ['watched', 'come', 'go'], fx: this.fx });
    // the ground, anchored to the world: the horizon, the stepped tower (Etemenanki-like, illustrative), date palms
    const P = (alt: number, az: number) => { const h = horVec(alt, az); return v.proj(p3(h.x * 1000, h.y * 1000, h.z * 1000)); };
    const hz: { x: number; y: number }[] = [];
    for (let az = 150; az <= 360; az += 3) { const q = P(0, az); if (q && q.x > -300 && q.x < 2220) hz.push({ x: q.x, y: q.y }); }
    if (hz.length < 2) return;
    c.save();
    const g = c.createLinearGradient(0, Math.min(...hz.map((q) => q.y)), 0, 1080);
    g.addColorStop(0, 'rgb(12,11,13)'); g.addColorStop(1, 'rgb(4,4,6)');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(hz[0]!.x, 1300);
    hz.forEach((q, k) => c.lineTo(q.x, q.y + 2 + 2 * Math.sin(k * 1.7)));
    c.lineTo(hz.at(-1)!.x, 1300); c.closePath(); c.fill();
    c.fillStyle = 'rgb(8,7,9)';
    for (let i = 0; i < 7; i++) {   // seven receding stages, ~2.6° wide, at az 252
      const hw = 1.3 * (1 - i * 0.11), a = P(i * 0.13, 252 - hw), b = P((i + 1) * 0.13 + 0.01, 252 + hw);
      if (a && b) c.fillRect(Math.min(a.x, b.x), b.y, Math.abs(b.x - a.x), a.y - b.y + 1);
    }
    for (const [az, ht] of [[214, 0.9], [218, 1.15], [266, 1.05], [270, 0.8], [301, 1.0]] as const) {   // date palms
      const b = P(0, az), tp = P(ht, az);
      if (!b || !tp) continue;
      const s = (b.y - tp.y) / 90;
      c.strokeStyle = 'rgb(7,6,8)'; c.lineWidth = 4 * s;
      c.beginPath(); c.moveTo(b.x, b.y + 2); c.quadraticCurveTo(b.x + 6 * s, (b.y + tp.y) / 2, tp.x + 3 * s, tp.y); c.stroke();
      c.lineWidth = 3 * s;
      for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.36; c.beginPath(); c.moveTo(tp.x + 3 * s, tp.y); c.quadraticCurveTo(tp.x + (3 + Math.cos(a) * 22) * s, tp.y + (Math.sin(a) * 22 - 6) * s, tp.x + (3 + Math.cos(a) * 38) * s, tp.y + (Math.sin(a) * 30 + 14) * s); c.stroke(); }
    }
    c.restore();
  }

  override post(): PostOverrides { return { bloom: 0.7, grain: 0.026, vignette: 0.45 }; }
}
