// finale — final chorus and coda, lines 62–67 (A major).
//   "How do you know? You read my light: each colour, line and shift I carry through the night.": one flight back
//          through the course: the real images it used, in order (Pillars, Ring Nebula, Gaia's Milky Way, M74, M87,
//          Sgr A*, Webb's deep field, the CMB, Jezero crater, Rubin's Virgo field), with the packet ahead of the camera.
//   "Of all there is, ninety-five percent's unknown;": dark matter + dark energy = 95 % (Planck 2018): the pie, "?".
//   "the biggest questions now are yours to own.": the open sky.
//   "Look up, and read the light: the oldest science starts again tonight.": a horizon at night, as at the start; the
//          12 weeks lit (HUD); the title.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog, TAU } from '../engine/util';
import { C } from './_gd';
import { ImageCard } from './_image';
import { LyricScene, type Ph } from './_lyric';
import { MilkyWay } from './_milkyway';
import { packet } from './_photon';
import { p3, type Cam, type P3, type View } from './_world';
import { faceLine } from './_stage';
import { mono, type C2 } from './_stellar';

const CARDS: [string, string][] = [
  ['/assets/real/pillars/webb_reg.jpg', 'PILLARS OF CREATION · WEEK 2'], ['/assets/m57_jwst.jpg', 'RING NEBULA · WEEK 4'], ['/assets/real/thumbs/gaiasky.jpg', 'THE MILKY WAY (GAIA) · WEEK 5'],
  ['/assets/real/thumbs/m74.jpg', 'M74 · WEEK 6'], ['/assets/real/thumbs/m87.jpg', 'M87 · WEEK 6'], ['/assets/real/thumbs/eht.jpg', 'SGR A* · WEEK 7'],
  ['/assets/real/thumbs/deepfield.jpg', 'WEBB’S FIRST DEEP FIELD · WEEK 8'], ['/assets/real/thumbs/planck.jpg', 'THE CMB · WEEK 9'],
  ['/assets/real/thumbs/jezero.jpg', 'JEZERO CRATER, MARS · WEEK 11'], ['/assets/real/thumbs/rubin.jpg', 'RUBIN’S VIRGO FIELD · WEEK 12'],
];
const GAP = 19;

export default class Finale extends LyricScene {
  cards = CARDS.map(([u]) => new ImageCard(u, { edge: 0.8, black: 0.03 }));
  sky3 = new MilkyWay();
  override async setup() { await Promise.all([this.sky3.ready, ...this.cards.map((c) => c.ready)]); }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('How do you know', 2), ly.get('each colour, line and shift', 2), ly.get('Of all there is'), ly.get('the biggest questions'), ly.get('Look up, and read'), ly.get('the oldest science starts')]; }
  override breaks() { return { 'each colour, line': ['I'] }; }
  override big() { return ['know', 'light', 'colour', 'night', 'ninety-five', 'unknown', 'yours', 'look', 'tonight'] ; }
  private z(t: number) { const ph = this.phrases(); return lerp(14, -GAP * (CARDS.length - 0.3), prog(t, ph[0]!.at - 0.4, ph[3]!.end + 0.3, (x) => x)); }
  // beside the path, never across it: a 10.5-wide card at ±6.6 keeps its inner edge 1.35 from the path (sway ±0.8)
  private cardAt(k: number): P3 { return p3((k % 2 ? 1 : -1) * 6.6, (k % 2 ? 0.5 : -0.5), -GAP * k); }
  shot(i: number) {
    const look = (pos: P3, tgt: P3, fov = 46): Cam => ({ pos, tgt, roll: 0, fov });
    // the flight itself moves the camera (cam() below); these frame the coda
    return [
      { a: look(p3(0, 0, 14), p3(0, 0, -10)) }, { a: look(p3(0, 0, 0), p3(0, 0, -20)) }, { a: look(p3(0, 0, -40), p3(0, 0, -60)) }, { a: look(p3(0, 0, -80), p3(0, 0, -100)) },
      { a: look(p3(0, 0, 0), p3(0, 0, -20)) },
      { a: look(p3(0, 0, 0), p3(0, 6, -20), 60), b: look(p3(0, 0, 0), p3(0, 12, -16), 60) },
      { a: look(p3(0, 0.6, 0), p3(0, 3, -20), 60), b: look(p3(0, 0.6, 0), p3(0, 6, -20), 60) },
      { a: look(p3(0, 0.6, 0), p3(0, 5, -20), 56), b: look(p3(0, 0.6, 0), p3(0, 4, -20), 50) },
    ][Math.min(i, 7)]!;
  }
  override cam(t: number): Cam {
    const ph = this.phrases();
    if (t < ph[4]!.at - 0.1) { const z = this.z(t), sw = Math.sin(t * 0.7) * 0.8; return { pos: p3(sw, 0.3, z), tgt: p3(sw * 0.3, 0, z - 20), roll: 0.04 * Math.sin(t * 0.5), fov: 48 }; }
    return super.cam(t);
  }
  /** In the flight, each phrase is set far ahead of where the camera is when it starts, so we fly toward it. */
  override place(i: number, p: Ph) {
    if (i >= 4) return null;
    const z = this.z(p.at), cam: Cam = { pos: p3(0, 0.3, z), tgt: p3(0, 0.3, z - 62), roll: 0, fov: 48 }, h = 62 * Math.tan((48 * Math.PI) / 360);
    return { path: faceLine(cam, 0, (i % 2 ? 0.3 : -0.45) * h, 2.4 * h), size: 0.105 * h };
  }
  override band(i: number): [number, number, number] { return i % 2 ? [0, 0.3, 2.6] : [0, -0.6, 2.9]; }
  override clip(): [number, number] { return [0.05, 4000]; }
  override sky() { return { sky: 0.25, bg: C('ink') }; }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), r = this.ctx.renderer;
    if (t < ph[4]!.at - 0.1) {
      this.cards.forEach((cd, k) => { const p = this.cardAt(k), d = p.z - this.z(t); if (d < 2 && d > -160) cd.draw(r, out, v, p, 10.5, { I: Math.min(1, (2 - d) / 4) * 0.95 }); });
      const z = this.z(t);
      packet(this.lb, v, p3(0, 0, z - 9), p3(0, 0, -1), { len: 3, lam: 0.3, nm: 560, I: 1.2, t, width: 2.6 });
      return;
    }
    const kS = prog(t, ph[5]!.at - 0.3, ph[5]!.at + 0.5);
    this.sky3.drawSpace(r, out, v, { yaw: 1.2 + t * 0.01, I: 0.35 + 0.6 * kS });
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    if (t < ph[4]!.at - 0.1) {   // the cards' names
      CARDS.forEach(([, name], k) => { const p = this.cardAt(k), q = v.proj(p3(p.x, p.y - 4.6, p.z)); const d = p.z - this.z(t); if (q && d < 0 && d > -70) mono(c, name, q.x, q.y, { col: rgba('bone', Math.min(1, (-d) / 10) * 0.85), size: 16, keep: true, align: 'center' }); });
    }
    const kp = prog(t, ph[4]!.at, ph[4]!.at + 0.6, ease.outCubic) * (1 - prog(t, ph[5]!.at - 0.2, ph[5]!.at + 0.2));
    if (kp > 0) {
      const cx = 960, cy = 470, R = 260;
      c.save(); c.globalAlpha = kp;
      c.fillStyle = rgba('bone', 0.95); c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + 0.049 * TAU); c.closePath(); c.fill();
      c.fillStyle = 'rgba(40,40,46,0.95)'; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, -Math.PI / 2 + 0.049 * TAU, -Math.PI / 2 + TAU * kp); c.closePath(); c.fill();
      c.font = font(F.archivo(100, 900), 220); c.fillStyle = rgba('signal'); c.textAlign = 'center'; c.fillText('?', cx - 20, cy + 80);
      c.font = font(F.archivo(87.5, 800), 30); c.fillStyle = rgba('bone'); c.textAlign = 'left'; c.fillText('ATOMS 5 %', cx + 110, cy - R - 10);
      c.fillText('DARK MATTER + DARK ENERGY: 95 %', cx + R + 30, cy + 40); c.restore();
      mono(c, 'PLANCK 2018', 1778, 1040, { col: rgba('bone', 0.6 * kp), size: 13, keep: true, align: 'right' });
    }
    // the horizon at night for the coda
    const kh = prog(t, ph[6]!.at - 0.3, ph[6]!.at + 0.3);
    if (kh > 0) {
      c.save(); c.globalAlpha = kh;
      const g = c.createLinearGradient(0, 820, 0, 1080); g.addColorStop(0, 'rgba(70,40,24,0.0)'); g.addColorStop(0.15, 'rgba(18,14,12,1)'); g.addColorStop(1, 'rgba(6,6,8,1)');
      c.fillStyle = 'rgba(120,70,40,0.25)'; c.fillRect(0, 760, 1920, 80);
      c.fillStyle = g; c.beginPath(); c.moveTo(0, 860); for (let x = 0; x <= 1920; x += 40) c.lineTo(x, 850 + 10 * Math.sin(x * 0.01) + 6 * Math.sin(x * 0.037)); c.lineTo(1920, 1080); c.lineTo(0, 1080); c.fill();
      c.restore();
    }
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.6, grain: 0.03, vignette: 0.42 }; }
}
