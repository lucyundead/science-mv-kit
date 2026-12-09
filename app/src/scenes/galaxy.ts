// galaxy — lines 26–29 (Week 5: the Milky Way). Twenty Times Around's 3D Milky Way (a volume from the dgdp
// deprojection, tools/make_mw3d.py there; image: R. Hurt/NASA-JPL), 1 world unit = 1 kpc, R0 = 8.18 kpc (GRAVITY 2019).
//   "Our Milky Way: a barred, flat disc, a bulge, a halo wide;": oblique, face-on (the bar), edge-on (bulge, halo).
//          The stellar halo: schematic dots, density ∝ r^−3.5 out to ~60 kpc (Deason, Belokurov & Evans 2011).
//   "young stars shine blue along the arms; the oldest roam outside.": over the arms; out to the halo.
//   "The Sun goes round the centre once a quarter-billion years;": one lap = 2πR0 / v_c = 2π · 8.18 kpc / 229 km/s
//          ≈ 220 Myr (Eilers et al. 2019), clockwise seen from the north.
//   "you map it from inside; through dust, my radio light appears.": the sky from the Sun: Gaia's optical all-sky map
//          (dust lanes hide the centre; ESA/Gaia/DPAC) → the HI4PI 21 cm map of hydrogen (HI4PI Collaboration 2016),
//          which the dust does not block.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { LIN, rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, mulberry32, prog, TAU } from '../engine/util';
import { C } from './_gd';
import { Galaxy, patterns } from './_galaxy';
import { LyricScene } from './_lyric';
import { orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const O = p3(), R0 = 8.18, MW = (2 * R0) / 0.425;
const sunAt = (th: number): P3 => p3(R0 * Math.sin(th), 0, R0 * Math.cos(th));
const img = (u: string) => { const i = new Image(); i.src = u; return i; };

export default class GalaxyScene extends LyricScene {
  mw = new Galaxy('/assets/local/milkyway_hurt.jpg', { mask: [0.98, 0.8], vol: '/assets/sim/mw_dgdp' });
  halo: P3[] = [];
  gaia = img('/assets/real/thumbs/gaiasky.jpg');
  hi = img('/assets/real/thumbs/hi4pi.jpg');
  override async setup() {
    const r = mulberry32(8);
    for (let i = 0; i < 1600; i++) {   // ρ ∝ r^-3.5 between 4 and 60 kpc: inverse transform of r² ρ dr ∝ r^-1.5 dr
      const u = r(), a = Math.pow(4, -0.5), b = Math.pow(60, -0.5), rr = Math.pow(lerp(a, b, u), -2);
      const ct = 2 * r() - 1, ph = r() * TAU, st = Math.sqrt(1 - ct * ct);
      this.halo.push(p3(rr * st * Math.cos(ph), rr * ct * 0.85, rr * st * Math.sin(ph)));
    }
    await Promise.all([this.mw.ready, this.gaia.decode(), this.hi.decode()]);
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Our Milky Way'), ly.get('young stars shine blue'), ly.get('The Sun goes round the centre'), ly.get('you map it from inside')]; }
  override breaks() { return { 'The Sun goes round': ['once'] }; }
  override big() { return ['milky', 'way', 'barred', 'bulge', 'halo', 'blue', 'arms', 'oldest', 'sun', 'quarter-billion', 'inside', 'radio'] ; }
  private th(t: number) { const p = this.phrases()[5]!; return 0.6 - TAU * prog(t, p.at, this.phrases()[6]!.end, ease.inOutSine); }
  shot(i: number) {
    const sun = sunAt(0.6), look = (pos: P3, tgt: P3, fov = 70) => ({ pos, tgt, roll: 0, fov });
    return [
      { a: orbCam(O, 0.3, 0.5, 62, 40), b: orbCam(O, 0.4, 0.55, 56, 40) },
      { a: orbCam(O, 0.5, 1.3, 48, 40), b: orbCam(O, 0.6, 1.4, 44, 40) },
      { a: orbCam(O, 1.2, 0.06, 95, 40), b: orbCam(O, 1.25, 0.08, 110, 40) },
      { a: orbCam(p3(7, 0, -5), 0.9, 0.55, 22, 40), b: orbCam(p3(7, 0, -5), 1.0, 0.5, 19, 40) },
      { a: orbCam(O, 1.0, 0.35, 120, 40), b: orbCam(O, 1.05, 0.38, 135, 40) },
      { a: orbCam(O, 0.3, 1.45, 52, 40), b: orbCam(O, 0.3, 1.45, 50, 40) },
      { a: orbCam(O, 0.3, 1.45, 50, 40), b: orbCam(O, 0.35, 1.4, 48, 40) },
      { a: look(p3(sun.x, 0.15, sun.z), p3(0, -0.4, 0)), b: look(p3(sun.x * 1.02, 0.15, sun.z * 1.02), p3(0, -0.3, 0)) },
      { a: look(p3(sun.x, 0.15, sun.z), p3(0, -0.3, 0)), b: look(p3(sun.x, 0.15, sun.z), p3(0, -0.3, 0)) },
    ][Math.min(i, 8)]!;
  }
  override clip(): [number, number] { return [0.05, 3000]; }
  override sky() { return { sky: 0.2, bg: C('ink') }; }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), th = this.th(t);
    this.mw.draw(this.ctx.renderer, out, v, p3(0, -0.02, 0), MW, { I: 0.66, ...patterns(0.55 - (th - 0.6)) });
    const lb = this.lb, kh = prog(t, ph[2]!.at, ph[2]!.at + 0.8) * (1 - prog(t, ph[5]!.at - 0.3, ph[5]!.at)) + prog(t, ph[4]!.at, ph[4]!.at + 0.5) * 0.4 * (1 - prog(t, ph[5]!.at - 0.3, ph[5]!.at));
    if (kh > 0) for (const p of this.halo) lb.seg(p.x, p.y, p.z, p.x + 0.01, p.y, p.z, 2.6, LIN.ember[0] * 0.9, LIN.ember[1] * 0.8, LIN.ember[2] * 0.6, Math.min(1, kh));
    // the Sun's orbit, and the Sun on it
    const ko = prog(t, ph[5]!.at - 0.2, ph[5]!.at + 0.4) * (1 - prog(t, ph[7]!.at - 0.2, ph[7]!.at));
    if (ko > 0) {
      const pts: P3[] = []; for (let k = 0; k <= 120; k++) pts.push(sunAt((k / 120) * TAU));
      lb.polyline(pts, 2, [LIN.bone[0] * 0.8, LIN.bone[1] * 0.8, LIN.bone[2] * 0.8], ko);
      const s = sunAt(th); lb.seg(s.x, 0.05, s.z, s.x + 0.01, 0.05, s.z, 14, 2.4, 2.1, 1.4, ko);
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    const lab = (p: P3, s: string, k: number, col = 'bone', dx = 18, dy = 0) => { if (k <= 0) return; const q = v.proj(p); if (q) { c.save(); c.globalAlpha = k; c.font = font(F.archivo(87.5, 800), 30); c.fillStyle = rgba(col as 'bone'); c.fillText(s, q.x + dx, q.y + dy); c.restore(); } };
    const win = (i: number, j: number) => prog(t, ph[i]!.at, ph[i]!.at + 0.4) * (1 - prog(t, ph[j]!.at - 0.2, ph[j]!.at));
    lab(p3(0, 0, 0), 'BAR', win(1, 2), 'bone', 30, -30);
    lab(p3(0, 1.2, 0), 'BULGE', win(2, 3), 'bone', 20, -10);
    lab(p3(0, 22, 0), 'HALO', win(2, 3), 'ember');
    lab(p3(9, 0, -8), 'YOUNG BLUE STARS', win(3, 4), 'ice');
    lab(p3(0, 40, 0), 'THE OLDEST STARS: THE HALO', win(4, 5), 'ember', -200);
    const k5 = prog(t, ph[5]!.at, ph[5]!.at + 0.4) * (1 - prog(t, ph[7]!.at - 0.2, ph[7]!.at));
    if (k5 > 0) {
      lab(sunAt(this.th(t)), 'SUN', k5, 'signal', 20, 8);
      const laps = prog(t, ph[5]!.at, ph[6]!.end, ease.inOutSine) * 220;
      c.save(); c.globalAlpha = k5; c.font = font(F.archivo(100, 900), 64); c.fillStyle = rgba('bone'); c.fillText(`${Math.round(laps)} MILLION YEARS`, 140, 250); c.restore();
      mono(c, 'ONE LAP ≈ 220 MILLION YEARS · 8.2 kpc AT 229 km/s · EILERS ET AL. 2019', 144, 290, { col: rgba('bone', 0.65 * k5), size: 15, keep: true });
    }
    // the sky from inside: Gaia (visible) → HI4PI (21 cm radio)
    const ks = prog(t, ph[8]!.at - 0.4, ph[8]!.at + 0.2), kr = prog(t, ph[8]!.line.words.find((w) => w.w.toLowerCase().startsWith('radio'))!.start - 0.2, ph[8]!.end - 0.4, ease.inOutSine);
    if (ks > 0) {
      // both maps on one ellipse (centre 960, 560; semi-axes 850 × 425): Gaia's ellipse measured in its image
      // (x 84–2316, y 198–1313 of 2400 × 1511), HI4PI's Mollweide fills its image; clipped, so no image edges show
      c.save(); c.globalAlpha = ks; c.fillStyle = 'rgb(10,10,12)'; c.fillRect(0, 0, 1920, 1080);
      c.beginPath(); c.ellipse(960, 560, 850, 425, 0, 0, TAU); c.clip();
      const gs = 850 / 1116;
      c.globalAlpha = ks * (1 - kr); c.drawImage(this.gaia, 960 - 1200 * gs, 560 - 755.5 * gs, 2400 * gs, 1511 * gs);
      if (kr > 0) { c.globalAlpha = ks * kr; c.drawImage(this.hi, 960 - 850, 560 - 425, 1700, 850); }
      c.restore();
      c.save(); c.globalAlpha = ks; c.font = font(F.archivo(100, 900), 32);   // ≤ 760 px wide: the top-right lyric band
      c.fillStyle = rgba('bone', 1 - prog(kr, 0.35, 0.5)); c.fillText('VISIBLE LIGHT · DUST HIDES THE CENTRE', 140, 120 + 130);
      c.fillStyle = rgba('signal', prog(kr, 0.5, 0.65)); c.fillText('RADIO · 21 cm FROM HYDROGEN', 140, 250);
      c.restore();
      mono(c, kr > 0.5 ? 'HI4PI COLLABORATION 2016 (A&A 594, A116) · ALL-SKY, GALACTIC' : 'ESA/GAIA/DPAC · ALL-SKY, GALACTIC', 1778, 1040, { col: rgba('bone', 0.65 * ks), size: 13, keep: true, align: 'right' });
    }
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.6, grain: 0.03, vignette: 0.42 }; }
}
