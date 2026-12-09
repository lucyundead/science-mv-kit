// cosmo — lines 46–49 (Week 9: cosmology). A lattice of galaxies whose spacing follows the scale factor a(t).
//   "The farther out, the faster off:": Hubble's law from nearby Type Ia supernovae (Pantheon+, z < 0.07:
//          v = cz, d from the distance modulus; v = H0 d with H0 = 73 km/s/Mpc, Riess et al. 2022).
//   "it's space that's stretching me;": the lattice grows; the packet's wavelength grows with it (λ ∝ a): redshift.
//   "thirteen point eight billion years back: a hot, bright, foggy sea.": run backwards: the galaxies close in; the
//          universe is hot and opaque, light scatters off free electrons. Age 13.8 Gyr (Planck 2018).
//   "The first few minutes made a quarter helium, as foretold;": Big Bang nucleosynthesis: ~75 % hydrogen, ~25 %
//          helium by mass (Y_p = 0.245, Planck 2018 + BBN; predicted by Alpher, Bethe & Gamow 1948, Peebles 1966).
//   "long after, the fog cleared, I flew free: I'm microwaves now, cold.": recombination ~380,000 years: the packet
//          flies free; stretched ~1,100 times it is a microwave today: the CMB, T = 2.7255 K (Fixsen 2009), Planck map.
import * as THREE from 'three';
import { FSPass } from '../engine/gl';
import { LineBatch } from '../engine/lines';
import type { Frame, PostOverrides } from '../engine/scene';
import { LIN, rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, hash, lerp, mulberry32, prog, TAU } from '../engine/util';
import { C, capTitle } from './_gd';
import { LyricScene } from './_lyric';
import { packet } from './_photon';
import { orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const O = p3();
// the hot, opaque early universe: a glowing, churning plasma (a density field in fbm noise; HDR, so it blooms). Drawn
// over the matter, under the photons, with opacity uK.
const FOG = /* glsl */ `
uniform float uT, uK;
void main() {
  vec2 p = (FRAG_PX - vec2(960.0, 540.0)) / 540.0;
  float n = fbm(vec3(p * 1.8, uT * 0.12), 5) * 0.5 + 0.5, n2 = fbm(vec3(p * 7.0 + 3.0, uT * 0.35), 3) * 0.5 + 0.5;
  float d = clamp(0.45 + 0.45 * n + 0.2 * n2 - 0.12 * length(p), 0.0, 1.0);
  vec3 col = mix(vec3(0.55, 0.13, 0.04), vec3(1.0, 0.62, 0.32), smoothstep(0.4, 0.95, d)) * (0.3 + 0.75 * d);   // darker, so words stay readable
  fragColor = vec4(col, uK * (0.8 + 0.2 * d));
}`;
const img = (u: string) => { const i = new Image(); i.src = u; return i; };

export default class Cosmo extends LyricScene {
  gal: P3[] = [];
  hub: [number, number][] = [];
  cmb = img('/assets/real/thumbs/planck.jpg');
  fogPass = new FSPass(FOG, { uT: { value: 0 }, uK: { value: 0 } }, { blending: THREE.NormalBlending, transparent: true });
  matter = new LineBatch(4000, { screen2D: false, blend: 'add' });
  nuc: { x: number; y: number; he: boolean; ph: number }[] = [];
  override async setup() {
    const r = mulberry32(12), n = 6;
    for (let i = -n; i <= n; i++) for (let j = -3; j <= 3; j++) for (let k = -n; k <= n; k++) this.gal.push(p3(i * 4 + (r() - 0.5) * 2.4, j * 4 + (r() - 0.5) * 2.4, k * 4 + (r() - 0.5) * 2.4));
    const pan = (await (await fetch('/assets/sim/pantheon.json')).json()) as [number, number, number][];
    this.hub = pan.filter(([z]) => z < 0.07).map(([z, m]) => [Math.pow(10, (m - 25) / 5), 299792.458 * z]);
    // nuclei after the first few minutes, by number: 1 helium-4 for every 12 hydrogen, so helium is 4/(4+12) = 25 % of the mass
    const rn = mulberry32(5);
    for (let i = 0; i < 132; i++) this.nuc.push({ x: 330 + rn() * 1260, y: 330 + rn() * 170, he: i % 13 === 0, ph: rn() * TAU });
    await this.cmb.decode();
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('The farther out'), ly.get('thirteen point eight'), ly.get('The first few minutes'), ly.get('long after, the fog')]; }
  override big() { return ['farther', 'faster', 'stretching', 'billion', 'foggy', 'helium', 'free', 'microwaves', 'cold'] ; }
  /** The scale factor shown: grows (0–1), runs back to a tiny hot start (2–5), then grows again after the fog (6). */
  private a(t: number) {
    const ph = this.phrases();
    if (t < ph[2]!.at) return lerp(1, 1.7, prog(t, ph[0]!.at, ph[1]!.end, ease.inOutSine));
    if (t < ph[6]!.at) return lerp(1.7, 0.06, prog(t, ph[2]!.at, ph[3]!.end, ease.inOutCubic));
    return lerp(0.06, 1, prog(t, ph[6]!.at, ph[7]!.end, ease.inCubic));
  }
  private fog(t: number) { const ph = this.phrases(); return prog(t, ph[2]!.at + 0.5, ph[3]!.at + 0.4) * (1 - prog(t, ph[6]!.line.words[3]!.start, ph[6]!.line.words[5]!.end)); }
  shot(i: number) {
    return [
      { a: orbCam(O, 0.3, 0.25, 34, 44), b: orbCam(O, 0.4, 0.25, 36, 44) },
      { a: orbCam(O, 0.5, 0.3, 34, 44), b: orbCam(O, 0.6, 0.3, 46, 44) },
      { a: orbCam(O, 0.7, 0.25, 44, 44), b: orbCam(O, 0.8, 0.25, 20, 44) },
      { a: orbCam(O, 0.85, 0.2, 14, 44), b: orbCam(O, 0.9, 0.2, 10, 44) },
      { a: orbCam(O, 0.95, 0.2, 10, 44), b: orbCam(O, 1.0, 0.2, 10, 44) },
      { a: orbCam(O, 1.0, 0.2, 10, 44), b: orbCam(O, 1.05, 0.2, 10, 44) },
      { a: orbCam(O, 1.1, 0.2, 10, 44), b: orbCam(O, 1.2, 0.25, 24, 44) },
      { a: orbCam(O, 1.2, 0.25, 26, 44), b: orbCam(O, 1.25, 0.25, 28, 44) },
    ][Math.min(i, 7)]!;
  }
  override sky(t: number) { return { sky: 0.2 * (1 - this.fog(t)), bg: C('ink') }; }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, a = this.a(t), lb = this.lb, ph = this.phrases(), hot = 1 + 6 * this.fog(t), fg = this.fog(t), mt = this.matter;
    mt.clear();
    for (const [k, g] of this.gal.entries()) {
      const p = p3(g.x * a, g.y * a, g.z * a), b = 0.5 + 0.6 * hash(k, 2);
      mt.seg(p.x, p.y, p.z, p.x + 0.01, p.y, p.z, 5, LIN.bone[0] * b * hot, LIN.bone[1] * b * hot * 0.9, LIN.bone[2] * b * hot * 0.75, 0.9);
    }
    mt.render(this.ctx.renderer, out, v.cam);
    if (fg > 0) {
      this.fogPass.u.uT!.value = t; this.fogPass.u.uK!.value = fg * 0.9; this.fogPass.render(this.ctx.renderer, out);
      // light trapped in the fog: photons on random walks, each step a scattering off a free electron
      for (let j = 0; j < 26; j++) {
        const rj = mulberry32(j * 97 + 1), o = p3((rj() - 0.5) * 7, (rj() - 0.5) * 4, (rj() - 0.5) * 7), seg = Math.floor(t * 7 + j * 0.37);
        let q = o;
        for (let s2 = seg - 9; s2 <= seg; s2++) {
          const rs = mulberry32(j * 1009 + s2 * 31), d = p3(rs() - 0.5, rs() - 0.5, rs() - 0.5), l = 0.55 / Math.max(0.2, Math.hypot(d.x, d.y, d.z));
          const nq = p3(q.x + d.x * l, q.y + d.y * l, q.z + d.z * l), I = fg * 1.6 * (1 - (seg - s2) / 10);
          lb.seg(q.x, q.y, q.z, nq.x, nq.y, nq.z, 2.0, 1.0 * I, 0.95 * I, 0.85 * I, 1); q = nq;
        }
      }
    }
    // the packet: its wave stretches with space; in the fog it zigzags; freed, it flies straight
    if (t < ph[7]!.at) {
      const fg = this.fog(t);
      if (fg > 0.3) {
        const r = mulberry32(Math.floor(t * 6)), head = p3((r() - 0.5) * 3, (r() - 0.5) * 2, (r() - 0.5) * 3);
        packet(lb, v, head, p3(r() - 0.5, r() - 0.5, r() - 0.5), { len: 0.8, lam: 0.12, nm: 470, I: 1.4, t, width: 2.2 });
      } else {
        const u = ((t - ph[0]!.at) * 0.12) % 1, head = p3(lerp(-14, 14, u), 1, 2);
        packet(lb, v, head, p3(1, 0, 0), { len: 3 * a, lam: 0.35 * a, nm: lerp(480, 700, Math.min(1, (a - 1) / 0.7)), I: 1.3, t, width: 2.4 });
      }
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), fg = this.fog(t);
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => capTitle(c, big, small, k, col as PaletteKey, y, 56);
    // Hubble's law (phrase 0)
    const kh = prog(t, ph[0]!.at - 0.2, ph[0]!.at + 0.4) * (1 - prog(t, ph[1]!.at - 0.3, ph[1]!.at + 0.1));   // gone before the redshift title
    if (kh > 0) {
      // left middle: the top right is the next phrase's
      const X0 = 220, X1 = 920, Y0 = 300, Y1 = 720, X = (d: number) => X0 + (d / 320) * (X1 - X0), Y = (vv: number) => Y1 - (vv / 22000) * (Y1 - Y0);
      c.save(); c.globalAlpha = kh; c.fillStyle = 'rgba(8,8,10,0.75)'; c.fillRect(X0 - 70, Y0 - 50, X1 - X0 + 110, Y1 - Y0 + 120);
      c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 2; c.beginPath(); c.moveTo(X0, Y0); c.lineTo(X0, Y1); c.lineTo(X1, Y1); c.stroke();
      for (const [d, vv] of this.hub) { c.fillStyle = rgba('ice', 0.8); c.beginPath(); c.arc(X(d), Y(vv), 3, 0, TAU); c.fill(); }
      c.strokeStyle = rgba('signal'); c.lineWidth = 3; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(300), Y(73 * 300)); c.stroke();
      c.font = font(F.archivo(87.5, 800), 22); c.fillStyle = rgba('bone'); c.fillText('DISTANCE (Mpc) →', X1 - 210, Y1 + 34); c.fillText('SPEED AWAY (km/s) ↑', X0 - 40, Y0 - 16);
      c.fillStyle = rgba('signal'); c.font = font(F.serif(600, true), 40); c.fillText('v = H₀ d', X(170), Y(9000));
      c.restore();
      mono(c, 'DATA · PANTHEON+ TYPE Ia SUPERNOVAE, z < 0.07 · H₀ = 73 km/s/Mpc', 1778, 1040, { col: rgba('bone', 0.6 * kh), size: 13, keep: true, align: 'right' });
    }
    cap('REDSHIFT: SPACE STRETCHES THE WAVE', 'λ GROWS WITH THE SIZE OF THE UNIVERSE', prog(t, ph[1]!.at + 0.2, ph[1]!.at + 0.6) * (1 - prog(t, ph[2]!.at - 0.2, ph[2]!.at)), 'signal');
    cap('13.8 BILLION YEARS AGO', 'HOT AND DENSE: LIGHT SCATTERS OFF FREE ELECTRONS · PLANCK 2018', prog(t, ph[2]!.at + 0.2, ph[2]!.at + 0.7) * (1 - prog(t, ph[4]!.at - 0.2, ph[4]!.at)));
    const kb = prog(t, ph[4]!.at, ph[4]!.at + 0.4) * (1 - prog(t, ph[6]!.at - 0.2, ph[6]!.at));
    if (kb > 0) {
      cap('THE FIRST FEW MINUTES', 'BIG BANG NUCLEOSYNTHESIS · Yp = 0.245 (PLANCK 2018) · PREDICTED 1948–66', kb);
      // the nuclei, jiggling hot: 12 hydrogen (one proton) for each helium-4 (two protons, two neutrons)
      c.save(); c.globalAlpha = kb;
      for (const n of this.nuc) {
        const x = n.x + 6 * Math.sin(t * 3.1 + n.ph), y = n.y + 6 * Math.cos(t * 2.7 + n.ph * 1.3);
        if (!n.he) { c.fillStyle = rgba('ice'); c.beginPath(); c.arc(x, y, 6, 0, TAU); c.fill(); continue; }
        for (let q = 0; q < 4; q++) { c.fillStyle = q % 2 ? rgba('bone') : rgba('signal'); c.beginPath(); c.arc(x + 7 * Math.cos(q * 1.571 + t), y + 7 * Math.sin(q * 1.571 + t), 6, 0, TAU); c.fill(); }
      }
      c.font = font(F.archivo(87.5, 800), 24); c.fillStyle = rgba('bone');
      c.fillText('BY NUMBER: 1 HELIUM FOR EVERY 12 HYDROGEN · HELIUM IS 4 TIMES HEAVIER', 360, 536);
      c.restore();
      const k = prog(t, ph[4]!.at, ph[4]!.end, ease.inOutSine), x0 = 360, w = 1200, y = 570;
      c.save(); c.globalAlpha = kb; c.fillStyle = rgba('ice'); c.fillRect(x0, y, w * 0.755 * k, 90); c.fillStyle = rgba('signal'); c.fillRect(x0 + w * 0.755 * k, y, w * 0.245 * k, 90);
      c.font = font(F.archivo(100, 900), 44); c.fillStyle = rgba('ink'); if (k > 0.5) { c.fillText('HYDROGEN 75 %', x0 + 30, y + 62); c.fillText('He 25 %', x0 + w * 0.755 * k + 20, y + 62); }
      c.font = font(F.archivo(87.5, 700), 24); c.fillStyle = rgba('bone'); c.fillText('BY MASS', x0 + w + 16, y + 56); c.restore();
    }
    cap('380,000 YEARS: THE FOG CLEARS', 'ELECTRONS JOIN NUCLEI: ATOMS · LIGHT FLIES FREE', prog(t, ph[6]!.at + 0.3, ph[6]!.at + 0.8) * (1 - prog(t, ph[7]!.at - 0.1, ph[7]!.at + 0.2)), 'signal');
    const kc = prog(t, ph[7]!.at - 0.1, ph[7]!.at + 0.6, ease.inOutSine);
    if (kc > 0) {
      c.save(); c.globalAlpha = kc; c.fillStyle = 'rgb(8,8,10)'; c.fillRect(0, 0, 1920, 1080); const w = 1600; c.drawImage(this.cmb, 960 - w / 2, 590 - w / 4, w, w / 2); c.restore();
      cap('2.725 K · THE COSMIC MICROWAVE BACKGROUND', 'ESA AND THE PLANCK COLLABORATION (2018) · FIXSEN 2009', kc, 'ice');
    }
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.55, grain: 0.03, vignette: 0.42 }; }
}
