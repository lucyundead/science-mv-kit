// heavy — lines 22–23 (Week 4). A massive star (> ~8 M☉) cut open: onion shells of burning, H · He · C · O · Si
// around an iron core. Iron fusion gives no energy, so the core (~1.4 M☉) collapses in < 1 s; the star blows apart
// (a core-collapse supernova) and leaves a neutron star ~20 km across (or, for the heaviest, a black hole).
// The neutron star over Manhattan (21.6 km long; OpenStreetMap via Hold the Line), to scale: 1 world unit = 10 km.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { LIN, rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, pulse, prog, TAU } from '../engine/util';
import { C, capTitle } from './_gd';
import { boomPass, drawBoom } from './_boom';
import { fieldLines, magAxis, pulsarPass, rayCam } from './_compact';
import { LyricScene } from './_lyric';
import { occluded, orbCam, p3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const O = p3(), R = 4;
const NS = p3(200, 0, 0), MAPY = -1.0, MAPX = 1.75, KM = 0.1;
type Map = { major: number[][][]; minor: number[][][]; res: number[][][]; park: number[][][] };

export default class Heavy extends LyricScene {
  boom = boomPass();
  pul = pulsarPass();
  map: Map | null = null;
  override async setup() { try { this.map = await (await fetch('/assets/manhattan.json')).json(); } catch { this.map = null; } }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('A heavy star builds'), ly.get('it blows apart')]; }
  override big() { return ['heavy', 'iron', 'falls', 'apart', 'neutron', 'city', 'spin'] ; }
  private tFall() { const l = this.phrases()[1]!.line; return l.words.find((w) => w.w.toLowerCase().startsWith('falls'))!.start; }
  shot(i: number) {
    return [
      { a: orbCam(O, 1.1, 0.12, 17, 40), b: orbCam(O, 1.2, 0.14, 15, 40) },
      { a: orbCam(O, 1.25, 0.1, 9.5, 40), b: orbCam(O, 1.25, 0.1, 8, 40) },
      { a: orbCam(O, 1.0, 0.2, 40, 44), b: orbCam(O, 0.9, 0.25, 60, 44) },
      { a: orbCam(NS, 0.5, 0.45, 5.5, 40), b: orbCam(NS, 0.7, 0.5, 4.6, 40), cut: true },
    ][Math.min(i, 3)]!;
  }
  override sky(t: number) {
    const ph = this.phrases(), tF = this.tFall();
    if (t >= ph[3]!.at) return { sky: 0.25, bg: C('ink') };   // the pulsar pass draws the star and its sky
    const gone = prog(t, ph[2]!.at - 0.05, ph[2]!.at + 0.2);
    if (gone >= 1) return { sky: 0.2, bg: C('ink') };
    return { sky: 0.15, bg: C('ink'), stars: [{ c: O, R, temp: 0.85, act: 0.9, seed: 4, cut: 1, cutYaw: 1.25, shells: 6, core: lerp(0.12, 0.03, prog(t, tF, tF + 0.6, ease.inCubic)), glow: 0.9 * (1 - gone) }] };
  }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases();
    const b = t - ph[2]!.at;
    if (b > -0.05 && t < ph[3]!.at) drawBoom(this.boom, this.ctx.renderer, out, v, t, { c: O, R: 4 + 24 * Math.pow(Math.max(0, b), 0.6), ph: Math.min(1, Math.max(0, b) / 3), kind: 0, I: 1.7 + pulse(t, ph[2]!.at, 0.25), seed: 3 });
    if (t >= ph[3]!.at) {
      // the neutron star as a pulsar (Hold the Line's ray-traced one): a dense crust, two hot polar caps, the dipole
      // field turning with it and two beams. One turn a second: slowed ~30× from the young Crab pulsar (33.7 ms).
      const spin = TAU * (t - ph[3]!.at), u = this.pul.u;
      rayCam(v, u, NS, 1, t); u.uPh!.value = spin; u.uR!.value = 1; u.uBeam!.value = prog(t, ph[3]!.at + 0.2, ph[3]!.at + 0.9);
      this.pul.render(this.ctx.renderer, out);
      fieldLines(this.lb, v, NS, 1, magAxis(spin), prog(t, ph[3]!.at + 0.3, ph[3]!.at + 1.0));
    }
    if (t >= ph[3]!.at && this.map) {
      const lb = this.lb, ck = prog(t, ph[3]!.at, ph[3]!.at + 0.6);
      const draw = (set: number[][][], w: number, col: [number, number, number], I: number) => {
        for (const g of set) for (let i = 1; i < g.length; i++) {
          const A = g[i - 1]!, B = g[i]!, P = p3(NS.x + MAPX + A[0]! * KM, MAPY, -A[1]! * KM);
          if (occluded(v, P, NS, 1)) continue;
          lb.seg(P.x, MAPY, P.z, NS.x + MAPX + B[0]! * KM, MAPY, -B[1]! * KM, w, col[0] * I, col[1] * I, col[2] * I, ck);
        }
      };
      draw(this.map.res, 1.0, LIN.ash, 0.35); draw(this.map.minor, 1.2, LIN.bone, 0.5); draw(this.map.major, 1.4, LIN.ember, 0.6); draw(this.map.park, 2.0, LIN.signal, 1.2);
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), tF = this.tFall();
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => capTitle(c, big, small, k, col as PaletteKey, y, 60);
    const k0 = prog(t, ph[0]!.at + 0.3, ph[0]!.at + 0.8) * (1 - prog(t, tF - 0.2, tF));
    if (k0 > 0) {
      cap('H · He · C · O · Si · Fe', 'A STAR OF > 8 SUNS BURNS SHELL INSIDE SHELL · IRON GIVES NO ENERGY', k0);
      const q = v.proj(O);
      if (q) mono(c, 'IRON CORE', q.x + 24, q.y + 8, { col: rgba('signal', k0), size: 16, keep: true });
    }
    cap('THE CORE FALLS IN', 'IN LESS THAN A SECOND', prog(t, tF, tF + 0.3) * (1 - prog(t, ph[2]!.at - 0.1, ph[2]!.at + 0.1)), 'signal');
    cap('SUPERNOVA', 'FOR A FEW WEEKS AS BRIGHT AS A WHOLE GALAXY', prog(t, ph[2]!.at + 0.2, ph[2]!.at + 0.6) * (1 - prog(t, ph[3]!.at - 0.2, ph[3]!.at)), 'ember');
    const k3 = prog(t, ph[3]!.at + 0.2, ph[3]!.at + 0.7);
    if (k3 > 0) {
      cap('A NEUTRON STAR · ~20 KM', '~1.4 SUNS OF NEUTRONS · OR, FOR THE HEAVIEST, A BLACK HOLE', k3, 'ice');
      const qm = v.proj(p3(NS.x + MAPX + 0.45, MAPY, 1.25));
      if (qm) mono(c, 'MANHATTAN · 21.6 KM', qm.x + 10, qm.y, { col: rgba('ember', k3), size: 16, keep: true });
      mono(c, 'TO SCALE · SPIN SLOWED ~30× (THE CRAB PULSAR TURNS 30 TIMES A SECOND) · ILLUSTRATION', 1778, 1040, { col: rgba('bone', 0.6 * k3), size: 13, keep: true, align: 'right' });
    }
    this.sing(c, t, v);
  }
  override post(f: Frame): PostOverrides { const ph = this.phrases(); return { bloom: 0.65 + 0.25 * pulse(f.t, ph[2]!.at, 0.3), grain: 0.03, vignette: 0.45 }; }   // no flash (user rule)
}
