// planets — lines 54–57 (Week 11: Earth, Venus, Mars and habitability).
//   "Back home, hot Venus ran away: its greenhouse could melt lead;": Venus, cloud tops → radar surface (maps: Solar
//          System Scope, from NASA Magellan / Venus Express); 464 °C at the surface (737 K, NASA fact sheet), lead
//          melts at 327 °C; a runaway greenhouse: 96.5 % CO₂, 92 bar.
//   "small Mars went cold; its magnet died, air thinned, its rivers dead.": Mars (map: Solar System Scope, from NASA
//          MGS/Viking); its global field died ~4 billion years ago; the solar wind strips the air (MAVEN, Jakosky et al.
//          2018); Jezero crater's river delta (NASA/JPL-Caltech/MSSS/JHU-APL, PIA23239).
//   "Earth's drifting plates recycle carbon, and its oceans stay:": Earth with the plate boundaries of Bird 2003
//          (PB2002); plates carry carbon down and volcanoes return it (the carbonate–silicate cycle) — a thermostat.
//   "right distance isn't all; the rocks and air must have their say.": the Sun's habitable zone (Kopparapu et al.
//          2013, ApJ 765, 131: conservative 0.99–1.70 au): Mars lies inside it and is still dead.
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { LIN, rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog, TAU } from '../engine/util';
import { C, capTitle } from './_gd';
import { Earth } from './_earth';
import { LyricScene } from './_lyric';
import { lonLat, Planet } from './_planet';
import { occluded, orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const VP = p3(0, 0, 0), MP = p3(100, 0, 0), EP = p3(200, 0, 0), R = 1;
const img = (u: string) => { const i = new Image(); i.src = u; return i; };

export default class Planets extends LyricScene {
  venus = new Planet('/assets/real/thumbs/venus_atm.jpg', '/assets/real/thumbs/venus_surf.jpg', [1.0, 0.75, 0.4]);
  mars = new Planet('/assets/real/thumbs/mars.jpg', null, [0.9, 0.55, 0.35]);
  earth = new Earth();
  plates: number[][][] = [];
  jez = img('/assets/real/thumbs/jezero.jpg');
  override async setup() {
    const pb = await (await fetch('/assets/real/plates/PB2002_boundaries.json')).json();
    this.plates = pb.features.map((f: { geometry: { coordinates: number[][] } }) => f.geometry.coordinates);
    await Promise.all([this.venus.ready, this.mars.ready, this.earth.ready, this.jez.decode()]);
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Back home, hot Venus'), ly.get('small Mars went cold'), ly.get('drifting plates recycle'), ly.get('right distance isn')]; }
  override big() { return ['venus', 'lead', 'mars', 'cold', 'magnet', 'dead', 'plates', 'carbon', 'oceans', 'distance', 'rocks', 'air'] ; }
  shot(i: number) {
    return [
      { a: orbCam(VP, 0.3, 0.15, 4.2, 40), b: orbCam(VP, 0.45, 0.15, 3.8, 40) },
      { a: orbCam(VP, 0.6, 0.2, 3.6, 40), b: orbCam(VP, 0.7, 0.2, 3.4, 40) },
      { a: orbCam(MP, 0.3, 0.2, 4.4, 40), b: orbCam(MP, 0.4, 0.2, 4.0, 40), cut: true },
      { a: orbCam(MP, 0.6, 0.15, 6, 40), b: orbCam(MP, 0.7, 0.15, 6.5, 40) },
      { a: orbCam(EP, 0.3, 0.35, 3.8, 40), b: orbCam(EP, 0.4, 0.35, 3.5, 40), cut: true },
      { a: orbCam(EP, 0.5, 0.25, 3.4, 40), b: orbCam(EP, 0.6, 0.25, 3.2, 40) },
      { a: orbCam(EP, 0.6, 0.25, 5, 40), b: orbCam(EP, 0.6, 0.25, 5.2, 40) },
      { a: orbCam(EP, 0.6, 0.25, 5.2, 40), b: orbCam(EP, 0.6, 0.25, 5.4, 40) },
    ][Math.min(i, 7)]!;
  }
  override sky() { return { sky: 0.3, bg: C('ink') }; }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), r = this.ctx.renderer, lb = this.lb, sun = p3(1, 0.25, 0.8);
    if (t < ph[2]!.at) this.venus.draw(r, out, v, VP, R, sun, { spin: t * 0.004, mix: prog(t, ph[0]!.line.words[2]!.start, ph[0]!.end, ease.inOutSine) });
    else if (t < ph[4]!.at) {
      this.mars.draw(r, out, v, MP, R, sun, { spin: 0.2 + t * 0.01 });
      // the old dipole field, fading; the air streaming away
      const kf = 1 - prog(t, ph[3]!.line.words[2]!.start, ph[3]!.line.words[2]!.end + 0.6);
      if (kf > 0) for (let k = 0; k < 10; k++) {
        const ph0 = (k / 10) * TAU, L = 2.2 + (k % 3) * 0.6, pts: P3[] = [];
        for (let j = 0; j <= 40; j++) { const th = 0.25 + (j / 40) * (Math.PI - 0.5), rr = L * Math.sin(th) ** 2; pts.push(p3(MP.x + rr * Math.sin(th) * Math.cos(ph0), MP.y + rr * Math.cos(th), MP.z + rr * Math.sin(th) * Math.sin(ph0))); }
        lb.polyline(pts, 1.6, [LIN.ice[0] * 0.8, LIN.ice[1] * 0.8, LIN.ice[2] * 0.8], kf);
      }
      const ka = prog(t, ph[3]!.at, ph[3]!.end);
      if (ka > 0) for (let k = 0; k < 60; k++) {
        const a = (k / 60) * TAU, u = (t * 0.5 + k * 0.137) % 1, rr = 1.05 + u * 4, s = p3(MP.x - rr * 0.8 - u * 2, MP.y + Math.sin(a) * (1 + u), MP.z + Math.cos(a) * (1 + u));
        if (!occluded(v, s, MP, R)) lb.seg(s.x, s.y, s.z, s.x - 0.25, s.y, s.z, 2, LIN.ember[0] * 0.8, LIN.ember[1] * 0.7, LIN.ember[2] * 0.5, ka * (1 - u));
      }
    } else {
      this.earth.draw(r, out, v, t, EP, R, sun, { tilt: 0 });
      const kp = prog(t, ph[4]!.at, ph[4]!.at + 1.0) * (1 - prog(t, ph[6]!.at - 0.2, ph[6]!.at)), sp = t * 0.03;
      if (kp > 0) for (const line of this.plates) {
        let prev: P3 | null = null;
        for (const [lo, la] of line) {
          const p = lonLat(EP, R * 1.004, lo!, la!, sp);
          if (prev && !occluded(v, p, EP, R * 0.99) && Math.abs(p.x - prev.x) + Math.abs(p.z - prev.z) < 0.5) lb.seg(prev.x, prev.y, prev.z, p.x, p.y, p.z, 2.2, LIN.signal[0] * 1.4, LIN.signal[1] * 1.2, LIN.signal[2] * 1.0, kp);
          prev = p;
        }
      }
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => capTitle(c, big, small, k, col as PaletteKey, y, 56);
    cap('VENUS · 464 °C', 'SURFACE UNDER THE CLOUDS (RADAR) · 96.5 % CO₂ · 92 BAR', prog(t, ph[0]!.at + 0.2, ph[0]!.at + 0.6) * (1 - prog(t, ph[2]!.at - 0.2, ph[2]!.at)), 'signal');
    cap('LEAD MELTS AT 327 °C', 'A RUNAWAY GREENHOUSE', prog(t, ph[1]!.at + 0.2, ph[1]!.at + 0.6) * (1 - prog(t, ph[2]!.at - 0.2, ph[2]!.at)), 'bone', 360);
    cap('MARS · −63 °C ON AVERAGE', 'HALF EARTH\'S SIZE · ITS CORE COOLED', prog(t, ph[2]!.at + 0.2, ph[2]!.at + 0.6) * (1 - prog(t, ph[3]!.at - 0.2, ph[3]!.at)), 'ice');
    const k3 = prog(t, ph[3]!.at + 0.2, ph[3]!.at + 0.6) * (1 - prog(t, ph[4]!.at - 0.2, ph[4]!.at));
    if (k3 > 0) {
      cap('NO MAGNETIC SHIELD', 'FIELD GONE ~4 BILLION YEARS AGO · THE SOLAR WIND STRIPS THE AIR (MAVEN)', k3, 'ice');
      const kj = prog(t, ph[3]!.line.words.at(-2)!.start, ph[3]!.line.words.at(-2)!.start + 0.4);
      if (kj > 0) { c.save(); c.globalAlpha = kj * k3; c.drawImage(this.jez, 1260, 160, 520, 417); c.strokeStyle = rgba('bone', 0.5); c.strokeRect(1260, 160, 520, 417); c.restore();
        mono(c, 'JEZERO CRATER: AN OLD RIVER DELTA · NASA/JPL-CALTECH (PIA23239)', 1780, 600, { col: rgba('bone', 0.8 * kj * k3), size: 13, keep: true, align: 'right' }); }
    }
    cap('PLATE TECTONICS', 'PLATES CARRY CARBON DOWN; VOLCANOES RETURN IT · A THERMOSTAT · PB2002 (BIRD 2003)', prog(t, ph[4]!.at + 0.2, ph[4]!.at + 0.6) * (1 - prog(t, ph[5]!.at - 0.1, ph[5]!.at + 0.2)), 'signal');
    cap('OCEANS FOR ~4 BILLION YEARS', 'LIQUID WATER ON THE SURFACE', prog(t, ph[5]!.at + 0.2, ph[5]!.at + 0.6) * (1 - prog(t, ph[6]!.at - 0.2, ph[6]!.at)), 'ice');
    // the habitable zone
    const kz = prog(t, ph[6]!.at - 0.2, ph[6]!.at + 0.4);
    if (kz > 0) {
      const X = (au: number) => 240 + ((au - 0.5) / 1.5) * 1440, y = 760;
      c.save(); c.globalAlpha = kz; c.fillStyle = 'rgba(8,8,10,0.8)'; c.fillRect(160, 600, 1600, 300);
      c.fillStyle = 'rgba(90,170,110,0.45)'; c.fillRect(X(0.99), y - 70, X(1.7) - X(0.99), 140);
      c.font = font(F.archivo(87.5, 800), 26); c.fillStyle = rgba('bone'); c.fillText('HABITABLE ZONE (WATER COULD BE LIQUID)', X(0.99) + 10, y - 84);
      for (const [n, au, col, rr] of [['VENUS', 0.723, 'signal', 16], ['EARTH', 1.0, 'ice', 17], ['MARS', 1.524, 'ember', 10]] as const) {
        c.fillStyle = rgba(col); c.beginPath(); c.arc(X(au), y, rr, 0, TAU); c.fill(); c.fillStyle = rgba('bone'); c.fillText(n, X(au) - 40, y + 56);
      }
      c.fillText('DISTANCE FROM THE SUN (au) →', X(1.5) - 120, y + 118);
      const km = prog(t, ph[7]!.at, ph[7]!.at + 0.4);
      c.globalAlpha = kz * km; c.font = font(F.archivo(100, 900), 24); c.fillStyle = rgba('ember');
      c.fillText('MARS: IN THE ZONE,', X(1.7) + 18, y - 14); c.fillText('BUT DEAD: TOO SMALL', X(1.7) + 18, y + 16); c.fillText('TO KEEP ITS AIR', X(1.7) + 18, y + 46);
      c.restore();
      mono(c, 'KOPPARAPU ET AL. 2013 · CONSERVATIVE ZONE 0.99–1.70 au', 1778, 1040, { col: rgba('bone', 0.6 * kz), size: 13, keep: true, align: 'right' });
    }
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.5, grain: 0.03, vignette: 0.42 }; }
}
