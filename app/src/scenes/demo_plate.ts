// Demo 2 (?demo=line): the next scene. It dissolves in over the end of demo_take while the line morphs across (`soft` in the timeline). One hard cut inside: the line springs over it.
import type * as THREE from 'three';
import { Scene, type Frame, type PostOverrides } from '../engine/scene';
import { hash, lerp, prog } from '../engine/util';
import { Shots, View, p3, take } from './_cam';
import { StarField } from './_field';
import { OVER } from './_overlay';
import { curve } from './_over';

const CUT = 20.6;
export default class DemoPlate extends Scene {
  view = new View(); pts = new StarField(900);
  /** two groups of poses: a new group begins with a hard cut */
  shots = new Shots([
    ...take([{ t: 18.0, tgt: p3(0, 0, 0), yaw: -0.30, pitch: 0.10, d: 15 }, { t: CUT, tgt: p3(0, -0.2, 0), yaw: -0.05, pitch: 0.06, d: 12 }]),
    ...take([{ t: CUT, tgt: p3(0, -0.6, 0), yaw: 0.10, pitch: 0.32, d: 9 }, { t: 23.2, tgt: p3(0, -0.5, 0), yaw: 0.34, pitch: 0.26, d: 7.8 }]),
  ], 23.2);
  render(f: Frame, out: THREE.WebGLRenderTarget): PostOverrides {
    const t = f.t, r = this.ctx.renderer, o = OVER.o, { sp } = o.stage(this.view, this.shots, t), k = prog(t, 18.6, 20.2);
    for (let i = 0; i < 900; i++) { const a = 6.2832 * hash(i, 1) + t * 0.5, R = 0.6 + 4 * Math.sqrt(hash(i, 2)); this.pts.set(i, lerp(R * Math.cos(a), (hash(i, 3) - 0.5) * 11, k), lerp((hash(i, 4) - 0.5) * 3, 2.4 * Math.sin((hash(i, 3) - 0.5) * 6) + 0.5 * (hash(i, 5) - 0.5) + 0.9, k), lerp(R * Math.sin(a), 0, k), 0.10, [1, lerp(0.6, 0.9, hash(i, 6)), lerp(0.3, 1, hash(i, 6))]); }
    this.pts.draw(r, out, this.view, t);
    o.line(curve((x) => (t < CUT ? 846 : 846 - 90 * Math.exp(-(((x - 960) / 130) ** 2))), -900, 2820, 1200), { space: sp });
    return { bloom: 0.6, grain: 0.05, vignette: 0.4 };
  }
}
