// blackhole — lines 34–37 (Week 7: black holes).
//   "Just crush a star down small until escape speed beats my own:": escape speed v = √(2GM/R) for one solar mass as
//          the radius shrinks: 618 km/s at the Sun's 696,000 km; it reaches c at R = 2GM/c² = 2.95 km.
//   "the Sun, at three kilometres: a black hole, dark, alone.": a 1 M☉ black hole over Manhattan, to scale
//          (1 world unit = 10 km): its shadow is ~2.6 r_s across (Bardeen 1973); illustration.
//   "Stars race around our Galaxy's heart: four million suns of dark;": the S-stars' real orbits round Sgr A*
//          (Gillessen et al. 2017, ApJ 837, 30, Table 3; multi-star fit M = 4.28 × 10⁶ M☉, R0 = 8.32 kpc), as seen on
//          the sky (north up, east left), 1992 → 2018.
//   "a telescope as wide as Earth then caught its shadow's mark.": the Event Horizon Telescope's 2017 sites linked
//          across the globe, a radio dish at each (Blender model, tools/blender/make_models.py: base turning in
//          azimuth, reflector tilting in elevation), all aimed at Sgr A* (Dec −29°) as the Earth turns; dish sizes in
//          their real order (LMT 50 m … SMT 10 m) but hugely enlarged; then its image of Sgr A* (EHT Collaboration
//          2022, ApJL 930, L12; ESO eso2208).
import * as THREE from 'three';
import { BAND_Y, FH, FSPass, FW, makeRT } from '../engine/gl';
import { LineBatch } from '../engine/lines';
import type { Frame, PostOverrides } from '../engine/scene';
import { LIN, rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog, TAU } from '../engine/util';
import { C, capTitle } from './_gd';
import { Earth } from './_earth';
import { Model } from './_model';
import { LyricScene } from './_lyric';
import { plateCam, plateTransform, resetTransform } from './_stage';
import { drawStars, occluded, orbCam, p3, type Cam, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const BH = p3(300, 0, 0), RS = 0.295, MAPY = -1.0, MAPX = 1.75, KM = 0.1;
const SGR = p3(600, 0, 0), AS = 100;      // 1 arcsec = 100 world units
const EP = p3(900, 0, 0), ER = 1;
const SITES: [string, number, number][] = [['ALMA', -23.0, -67.8], ['SMT', 32.7, -109.9], ['LMT', 19.0, -97.3], ['JCMT/SMA', 19.8, -155.5], ['IRAM 30m', 37.1, -3.4], ['SPT', -89.99, 0]];
const DISH_M: Record<string, number> = { ALMA: 12, SMT: 10, LMT: 50, 'JCMT/SMA': 15, 'IRAM 30m': 30, SPT: 10 };   // dish diameters, m
// the direction to Sgr A* in the scene: declination −29° (the globe's axis is +y), toward the side the camera sees
const DEC = (-29 * Math.PI) / 180, SGRDIR = p3(Math.cos(DEC) * Math.sin(1.0), Math.sin(DEC), Math.cos(DEC) * Math.cos(1.0));
type Map = { major: number[][][]; minor: number[][][]; res: number[][][]; park: number[][][] };
type SS = { M: number; stars: [string, number, number, number, number, number, number, number][] };
const img = (u: string) => { const i = new Image(); i.src = u; return i; };
// a point lens in screen space: the image at distance r from the hole shows the source at r − θ_E²/r; black inside the shadow
const LENS = /* glsl */ `
uniform sampler2D uSrc; uniform vec2 uC, uSize; uniform float uSh, uRe;
void main() {
  vec2 d = FRAG_PX - uC; float r = max(length(d), 1e-3);
  vec3 col = texture(uSrc, (uC + d / r * (r - uRe * uRe / r)) / uSize).rgb;
  fragColor = vec4(col * smoothstep(uSh - 1.5, uSh + 1.5, r), 1.0);
}`;

function kepler(s: SS['stars'][number], year: number): P3 {
  const [, a, e, inc, Om, w, tP, P] = s, d = Math.PI / 180;
  const M = (TAU * (year - tP)) / P;
  let E = M; for (let k = 0; k < 12; k++) E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)), r = a * (1 - e * Math.cos(E));
  const u = w * d + nu, O = Om * d, i = inc * d;
  const xN = r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * Math.cos(i));   // north (Dec)
  const yE = r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * Math.cos(i));   // east (RA)
  const z = r * Math.sin(u) * Math.sin(i);
  return p3(SGR.x - yE * AS, SGR.y + xN * AS, SGR.z - z * AS);
}

export default class Blackhole extends LyricScene {
  earth = new Earth();
  dishB = new Model('/assets/model/dish_base.glb', { edgeDeg: 35 });
  dishE = new Model('/assets/model/dish_el.glb', { edgeDeg: 35 });
  src = makeRT();
  mapLb = new LineBatch(70000, { screen2D: false, blend: 'add' });
  lens = new FSPass(LENS, { uSrc: { value: null }, uC: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2(FW, FH) }, uSh: { value: 1 }, uRe: { value: 1 } });
  map: Map | null = null;
  ss: SS | null = null;
  eht = img('/assets/real/thumbs/eht.jpg');
  override async setup() {
    try { this.map = await (await fetch('/assets/manhattan.json')).json(); } catch { this.map = null; }
    this.ss = await (await fetch('/assets/sim/sstars.json')).json();
    await Promise.all([this.earth.ready, this.eht.decode(), this.dishB.ready, this.dishE.ready]);
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Just crush a star'), ly.get('the Sun, at three'), ly.get('Stars race around'), ly.get('a telescope as wide')]; }
  override big() { return ['crush', 'escape', 'three', 'black', 'dark', 'heart', 'million', 'earth', 'shadow'] ; }
  private year(t: number) { const ph = this.phrases(); return lerp(1992, 2018.5, prog(t, ph[4]!.at - 0.3, ph[5]!.end + 0.3)); }
  shot(i: number) {
    const look = (pos: P3, tgt: P3, fov = 40): Cam => ({ pos, tgt, roll: 0, fov });
    return [
      { a: plateCam(900, 560, 1.15, -0.02), b: plateCam(820, 560, 1.25, 0) },
      { a: plateCam(560, 520, 1.5, 0.02), b: plateCam(520, 520, 1.65, 0) },
      { a: orbCam(BH, 0.5, 0.55, 6, 40), b: orbCam(BH, 0.6, 0.6, 5, 40), cut: true },
      { a: orbCam(BH, 0.6, 0.6, 4.5, 40), b: orbCam(BH, 0.7, 0.62, 3.6, 40) },
      { a: look(p3(SGR.x, SGR.y, SGR.z + 110), SGR, 40), b: look(p3(SGR.x - 2, SGR.y + 1, SGR.z + 95), SGR, 40), cut: true },
      { a: look(p3(SGR.x, SGR.y, SGR.z + 80), SGR, 40), b: look(p3(SGR.x + 2, SGR.y, SGR.z + 65), SGR, 40) },
      { a: orbCam(EP, 0.8, 0.3, 4.2, 40), b: orbCam(EP, 1.2, 0.25, 3.8, 40), cut: true },
      { a: orbCam(EP, 1.2, 0.25, 3.6, 40), b: orbCam(EP, 1.2, 0.25, 3.4, 40) },
    ][Math.min(i, 7)]!;
  }
  override sky() { return { sky: 0.3, bg: C('ink') }; }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), lb = this.lb;
    if (t >= ph[2]!.at && t < ph[4]!.at) {
      // "dark, alone": no disc, so the hole shows only by the light it bends. What lies behind it (the sky and the part
      // of Manhattan farther than the hole) is drawn off screen, then bent round it with the point-lens map
      // θ_src = θ − θ_E²/θ (screen space; θ_E ≈ 1.25 × the shadow, for a city ~2 km behind a hole 17 rₛ away: an
      // illustration); the shadow (2.6 rₛ across, Bardeen 1973) is black; the city in front of the hole is drawn straight.
      const renderer = this.ctx.renderer, q = v.proj(BH);
      drawStars(this.stars, renderer, this.src, v, t, [], { sky: 0.3, skySeed: 5, bg: C('ink') });
      this.mapLb.clear(); this.drawMap(this.mapLb, v, true); this.mapLb.render(renderer, this.src, v.cam);
      if (q) {
        const u = this.lens.u, sh = 2.6 * RS * q.s;
        u.uSrc!.value = this.src.texture; (u.uC!.value as THREE.Vector2).set(q.x, FH - (q.y + BAND_Y)); u.uSh!.value = sh; u.uRe!.value = 1.25 * sh;
        this.lens.render(renderer, out);
      }
      this.drawMap(lb, v, false);
    }
    if (t >= ph[4]!.at && t < ph[6]!.at && this.ss) {
      // the inner S-stars (a < 0.3″, ten stars): each whole orbit faint, the last stretch bright and fading, the star a dot
      const y = this.year(t);
      for (const st of this.ss.stars) {
        if (st[1] > 0.3) continue;
        const isS2 = st[0] === 'S2', col = isS2 ? LIN.signal : LIN.ice, P = st[7];
        const orb: P3[] = []; for (let k = 0; k <= 160; k++) orb.push(kepler(st, st[6] + (k / 160) * P));
        lb.polyline(orb, isS2 ? 2.2 : 1.1, [col[0] * (isS2 ? 0.6 : 0.16), col[1] * (isS2 ? 0.6 : 0.16), col[2] * (isS2 ? 0.6 : 0.16)], 0.9);
        const span = Math.min(P * 0.12, 3);
        let prev = kepler(st, y);
        for (let k = 1; k <= 24; k++) {
          const q = kepler(st, y - (k / 24) * span), I = (1 - k / 24) * (isS2 ? 1.6 : 1.1);
          lb.seg(prev.x, prev.y, prev.z, q.x, q.y, q.z, isS2 ? 3 : 2, col[0] * I, col[1] * I, col[2] * I, 1); prev = q;
        }
        const q0 = kepler(st, y); lb.seg(q0.x, q0.y, q0.z, q0.x + 0.01, q0.y, q0.z, isS2 ? 16 : 10, col[0] * 2.2, col[1] * 2.2, col[2] * 2.2, 1);
      }
    }
    if (t >= ph[6]!.at) {
      // the globe turned so the Americas (most 2017 sites) face the camera: spin 0.869 at the shot's start, then turning
      const tS = 28.97 + (t - ph[6]!.at);
      this.earth.draw(this.ctx.renderer, out, v, tS, EP, ER, p3(1, 0.3, 1), { tilt: 0 });
      const kl = prog(t, ph[6]!.at + 0.3, ph[6]!.end, ease.inOutSine), sp = tS * 0.03, pos = SITES.map(([, la, lo]) => this.site(la, lo, sp));
      for (let a = 0; a < pos.length; a++) for (let b = a + 1; b < pos.length; b++) {
        const A = pos[a]!, B = pos[b]!; lb.seg(A.x, A.y, A.z, lerp(A.x, B.x, kl), lerp(A.y, B.y, kl), lerp(A.z, B.z, kl), 1.6, ...LIN.signal, 0.8);
      }
      // a dish at each site, standing on the turning globe and tracking Sgr A* (no lower than 8° above its horizon)
      const kd = prog(t, ph[6]!.at, ph[6]!.at + 0.5);
      SITES.forEach(([name, la, lo]) => {
        const P = this.site(la, lo, sp), up = p3((P.x - EP.x) / ER, (P.y - EP.y) / ER, (P.z - EP.z) / ER), ul = Math.hypot(up.x, up.y, up.z);
        up.x /= ul; up.y /= ul; up.z /= ul;
        let e = p3(up.z, 0, -up.x); const el = Math.hypot(e.x, e.z); e = el < 1e-3 ? p3(1, 0, 0) : p3(e.x / el, 0, e.z / el);   // east (y × up)
        const n = p3(up.y * e.z - up.z * e.y, up.z * e.x - up.x * e.z, up.x * e.y - up.y * e.x);                                 // north (up × east)
        let sx = SGRDIR.x * e.x + SGRDIR.y * e.y + SGRDIR.z * e.z, sy = SGRDIR.x * up.x + SGRDIR.y * up.y + SGRDIR.z * up.z, sz = SGRDIR.x * n.x + SGRDIR.y * n.y + SGRDIR.z * n.z;
        if (sy < 0.14) { const h = Math.hypot(sx, sz) || 1; sx = (sx / h) * 0.99; sz = (sz / h) * 0.99; sy = 0.14; }
        const zen = Math.acos(Math.min(1, sy / Math.hypot(sx, sy, sz))), az = Math.atan2(sx, sz);
        const sc = (0.18 + 0.004 * DISH_M[name]!) / 12, at = p3(EP.x + up.x * ER, EP.y + up.y * ER, EP.z + up.z * ER);
        const orient = new THREE.Matrix3().set(e.x, up.x, n.x, e.y, up.y, n.y, e.z, up.z, n.z);
        const o = { orient, col: [0.85, 0.87, 0.9] as [number, number, number], key: p3(1, 0.3, 1), rim: [0.2, 0.24, 0.32] as [number, number, number], amb: 0.22, edge: [0.25, 0.27, 0.32] as [number, number, number], I: kd };
        this.dishB.draw(this.ctx.renderer, out, v, [{ at, yaw: az, s: sc }], o);
        this.dishE.draw(this.ctx.renderer, out, v, [{ at, yaw: az, s: sc }], { ...o, tilt: zen, pivotY: 7.0 * sc });
      });
    }
  }
  /** Manhattan on the plane y = MAPY under the hole: the part farther from the camera than the hole (behind = true)
   *  or nearer (false). */
  private drawMap(lb: LineBatch, v: View, behind: boolean) {
    if (!this.map) return;
    const f = v.f, cp = v.c.pos, dep = (x: number, y: number, z: number) => (x - cp.x) * f.x + (y - cp.y) * f.y + (z - cp.z) * f.z;
    const dBH = dep(BH.x, BH.y, BH.z);
    const draw = (set: number[][][], w: number, col: [number, number, number], I: number) => {
      for (const g of set) for (let i = 1; i < g.length; i++) {
        const A = g[i - 1]!, B = g[i]!, ax = BH.x + MAPX + A[0]! * KM, az = -A[1]! * KM, bx = BH.x + MAPX + B[0]! * KM, bz = -B[1]! * KM;
        if ((dep((ax + bx) / 2, MAPY, (az + bz) / 2) > dBH) !== behind) continue;
        lb.seg(ax, MAPY, az, bx, MAPY, bz, w, col[0] * I, col[1] * I, col[2] * I, 1);
      }
    };
    draw(this.map.res, 1.0, LIN.ash, 0.35); draw(this.map.minor, 1.2, LIN.bone, 0.5); draw(this.map.major, 1.4, LIN.ember, 0.6); draw(this.map.park, 2.0, LIN.signal, 1.2);
  }
  /** A point on the globe at latitude, longitude (deg), following the texture's spin (THREE SphereGeometry uv). */
  private site(lat: number, lon: number, spin: number): P3 {
    const ph = TAU * ((lon + 180) / 360 - spin), th = ((90 - lat) * Math.PI) / 180, r = ER * 1.01;
    return p3(EP.x - Math.cos(ph) * Math.sin(th) * r, EP.y + Math.cos(th) * r, EP.z + Math.sin(ph) * Math.sin(th) * r);
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => capTitle(c, big, small, k, col as PaletteKey, y, 58);
    if (t < ph[2]!.at && plateTransform(c, v)) {
      // escape speed vs radius for one Sun's mass (log–log)
      const X0 = 300, X1 = 1620, Y0 = 200, Y1 = 900, X = (lr: number) => X0 + (lr / 6.2) * (X1 - X0), Y = (lv: number) => Y1 - ((lv - 2.5) / 3.3) * (Y1 - Y0);
      const v = (lr: number) => Math.log10(618 * Math.sqrt(696000 / Math.pow(10, lr)));
      c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 2; c.beginPath(); c.moveTo(X0, Y0); c.lineTo(X0, Y1); c.lineTo(X1, Y1); c.stroke();
      c.font = font(F.archivo(87.5, 700), 22); c.fillStyle = rgba('bone', 0.85);
      for (const [lr, s] of [[0, '1 km'], [2, '100 km'], [4, '10,000 km'], [5.84, 'THE SUN']] as const) c.fillText(s, X(lr) - 30, Y1 + 34);
      c.fillText('RADIUS, AS ONE SUN IS SQUEEZED ←', X1 - 470, Y1 + 72);
      c.fillText('ESCAPE SPEED ↑', X0 - 20, Y0 - 22);
      c.strokeStyle = rgba('signal'); c.setLineDash([10, 8]); c.beginPath(); c.moveTo(X0, Y(5.477)); c.lineTo(X1, Y(5.477)); c.stroke(); c.setLineDash([]);
      c.font = font(F.archivo(87.5, 800), 28); c.fillStyle = rgba('signal'); c.fillText('LIGHT: 300,000 km/s', X1 - 320, Y(5.477) - 14);
      const k = prog(t, ph[0]!.at, ph[1]!.end - 0.3, ease.inOutSine), lr = lerp(5.84, Math.log10(2.95), k);
      c.strokeStyle = rgba('bone'); c.lineWidth = 4; c.beginPath();
      for (let j = 0; j <= 60; j++) { const x = lerp(5.84, lr, j / 60); j ? c.lineTo(X(x), Y(v(x))) : c.moveTo(X(x), Y(v(x))); }
      c.stroke();
      c.fillStyle = rgba('signal'); c.beginPath(); c.arc(X(lr), Y(v(lr)), 12, 0, TAU); c.fill();
      c.font = font(F.archivo(100, 900), 34); c.fillStyle = rgba('bone');
      c.fillText(`R = ${Math.pow(10, lr) >= 100 ? Math.round(Math.pow(10, lr)).toLocaleString('en-US') : Math.pow(10, lr).toFixed(1)} km · ${Math.round(Math.pow(10, v(lr))).toLocaleString('en-US')} km/s`, X(lr) + 24, Y(v(lr)) + 90);
      resetTransform(c);
      cap('v = √(2GM / R)', 'ESCAPE SPEED FROM ONE SUN\'S MASS', prog(t, ph[0]!.at, ph[0]!.at + 0.5));
    }
    resetTransform(c);
    if (t >= ph[2]!.at && t < ph[4]!.at) {
      const q = v.proj(BH);
      if (q) {   // the shadow is traced in world(); its label here
        const rr = 2.6 * RS * q.s;
        mono(c, 'MANHATTAN · 21.6 km', q.x + rr + 30, q.y + 60, { col: rgba('ember'), size: 16, keep: true });
      }
      cap('rₛ = 2GM/c² = 2.95 KM', 'ONE SUN\'S MASS · NOTHING, NOT EVEN LIGHT, GETS OUT FROM INSIDE', prog(t, ph[2]!.at + 0.2, ph[2]!.at + 0.6));
    }
    if (t >= ph[4]!.at && t < ph[6]!.at) {
      const q = v.proj(SGR), y = this.year(t);
      if (q) { c.save(); c.strokeStyle = rgba('bone', 0.8); c.lineWidth = 2; c.beginPath(); c.moveTo(q.x - 12, q.y); c.lineTo(q.x + 12, q.y); c.moveTo(q.x, q.y - 12); c.lineTo(q.x, q.y + 12); c.stroke(); c.restore();
        mono(c, 'SGR A*', q.x + 16, q.y - 14, { col: rgba('bone'), size: 16, keep: true }); }
      cap(`YEAR ${Math.floor(y)}`, 'S-STAR ORBITS · GILLESSEN ET AL. 2017 · ON THE SKY, NORTH UP', prog(t, ph[4]!.at, ph[4]!.at + 0.4));
      const km = prog(t, ph[5]!.at, ph[5]!.at + 0.5);
      if (km > 0) { c.save(); c.globalAlpha = km; c.font = font(F.archivo(100, 900), 44); c.fillStyle = rgba('signal'); c.fillText('4.3 MILLION SUNS · IN A DARK POINT', 144, 350); c.restore(); }
      if (q) mono(c, 'S2 · ONE ORBIT = 16 YEARS', q.x + 40, q.y + 120, { col: rgba('signal', 0.9), size: 16, keep: true });
    }
    if (t >= ph[6]!.at) {
      const kc = prog(t, ph[6]!.at + 0.2, ph[6]!.at + 0.6) * (1 - prog(t, ph[7]!.at + 0.4, ph[7]!.at + 0.8));
      cap('EVENT HORIZON TELESCOPE', 'DISHES ACROSS THE EARTH WORK AS ONE (2017 SITES)', kc);
      if (kc > 0) mono(c, 'ALL AIMED AT SGR A* (DEC −29°) · DISHES HUGELY ENLARGED, SIZES IN ORDER: LMT 50 m … SMT 10 m', 144, 314, { col: rgba('bone', 0.65 * kc), size: 15, keep: true });
      const ke = prog(t, ph[7]!.at + 0.3, ph[7]!.at + 0.45);   // near cut: a long crossfade muddied globe and image
      if (ke > 0) {
        c.save(); c.globalAlpha = ke; c.fillStyle = 'rgb(8,6,6)'; c.fillRect(0, 0, 1920, 1080); c.drawImage(this.eht, 960 - 430, 540 - 430, 860, 860); c.restore();
        cap('THE SHADOW OF SGR A*', 'EHT COLLABORATION 2022 · ESO/EHT (eso2208)', ke, 'signal');
      }
    }
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.55, grain: 0.03, vignette: 0.42 }; }
}
