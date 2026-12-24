// Demo 1 (?demo=line): one long take. The camera glides from pose to pose and turns one way (take() in _cam.ts); the line is a curve in the world, and the words stand on it.
import type * as THREE from 'three';
import { Scene, type Frame, type PostOverrides } from '../engine/scene';
import { hash, lerp } from '../engine/util';
import { Shots, View, p3, take, type RGB } from './_cam';
import { StarField } from './_field';
import { GlowLines } from './_glow';
import { OVER } from './_overlay';
import { curve } from './_over';

export default class DemoTake extends Scene {
  view = new View(); stars = new StarField(1500); g = new GlowLines(600);
  /** three poses, eased in and out; the last one flies in, so that the next scene can dissolve over it */
  shots = new Shots([...take([
    { t: 9.6, tgt: p3(0, 0, 0), yaw: -0.45, pitch: 0.25, d: 16 }, { t: 14.4, tgt: p3(0, -0.4, 0), yaw: 0.05, pitch: 0.14, d: 11 },
    { t: 18.0, tgt: p3(0, -0.4, 0), yaw: 0.35, pitch: 0.10, d: 9.5 }, { t: 18.7, tgt: p3(), yaw: 0.45, pitch: 0.08, d: 3, e: (u) => u ** 3 }])], 18.7);
  override async init() { for (let i = 0; i < 1500; i++) { const a = hash(i, 1) * 6.283, u = 2 * hash(i, 2) - 1, q = Math.sqrt(1 - u * u), R = 14 + 50 * hash(i, 3), w = hash(i, 4); this.stars.set(i, R * q * Math.cos(a), R * u, R * q * Math.sin(a), 0.05 + 0.4 * w ** 12, [1, lerp(0.7, 0.95, w), lerp(0.5, 1, w)]); } }
  render(f: Frame, out: THREE.WebGLRenderTarget): PostOverrides {
    const t = f.t, r = this.ctx.renderer, o = OVER.o, { sp } = o.stage(this.view, this.shots, t), v = this.view;
    this.stars.draw(r, out, v, t);
    // an orbit tilted to us, with a planet: something at the centre that shows the camera's move
    const g = this.g.clear(), at = (a: number) => p3(3 * Math.cos(a), 0.6 * Math.sin(a) + 0.8, 3 * Math.sin(a)), C: RGB = [0.45, 0.65, 1]; for (let i = 0; i < 120; i++) { const a = at((i / 120) * 6.2832), b = at(((i + 1) / 120) * 6.2832); g.seg(a.x, a.y, a.z, b.x, b.y, b.z, 1.8, 1.8, C, 0.8); }
    const q = at(t * 0.7); g.seg(q.x, q.y, q.z, q.x + 0.001, q.y, q.z, 16, 16, [0.6, 0.8, 1], 2.4); g.seg(0, 0.8, 0, 0.001, 0.8, 0, 60, 60, [1, 0.75, 0.35], 2.6); g.render(r, out, v.cam);
    o.line(curve((x) => 846 - 34 * Math.sin((x - 200) / 230) * Math.exp(-(((x - 960) / 700) ** 2)), -900, 2820, 1200), { space: sp, label: 'THE LINE: ANY CURVE y(x) IN LAYOUT PIXELS' });
    return { bloom: 0.6, grain: 0.05, vignette: 0.4 };
  }
}
