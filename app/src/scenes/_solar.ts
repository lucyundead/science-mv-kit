// The Solar System at its true scale (AU), drawn in its own local frame: the Sun at the origin, the world axes of the
// Galaxy scene (y = north Galactic pole) so the ecliptic sits at its real tilt. The Galaxy world is in kpc, where 1 AU
// = 4.85e-9 kpc is below float precision, so the scene cuts to this frame instead of zooming the kpc world.
//  - Orbits: J2000 mean Keplerian elements, Standish (JPL SSD, "Keplerian Elements for Approximate Positions of the Major
//    Planets", Table 1). Today's orbits: the giant planets were likely rearranged in the first ~100 Myr (Nice model).
//  - Ecliptic → equatorial: obliquity 23.4393° (IAU 2006). Equatorial → Galactic: the Hipparcos matrix A_G (ESA 1997,
//    vol. 1, §1.5.3). Check: the north ecliptic pole lands at l = 96.38°, b = 29.81°; the ecliptic is 60.2° from the
//    Galactic plane (test/solar.test.ts).
//  - The Sun's motion about the Galactic centre: v_c = 229 km/s (Eilers+19) plus (U, V, W)⊙ = (11.1, 12.24, 7.25) km/s
//    (Schönrich, Binney & Dehnen 2010) → 241.6 km/s ≈ 51 AU per year. In that frame each planet traces a long helix.
import * as THREE from 'three';
import { LineBatch } from '../engine/lines';
import { FACTS } from './_facts';
import { Dots } from './_cosmo';
import { p3, View, type Cam, type P3 } from './_world';

const D = Math.PI / 180;
/** name, a (AU), e, I, L, ϖ (long. of perihelion), Ω (deg), colour (linear RGB), dot px. Standish J2000 Table 1. */
export const PLANETS: [string, number, number, number, number, number, number, [number, number, number], number][] = [
  ['MERCURY', 0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, [0.55, 0.52, 0.5], 3.2],
  ['VENUS', 0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, [1.0, 0.86, 0.6], 4.2],
  ['EARTH', 1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, [0.35, 0.62, 1.2], 4.4],
  ['MARS', 1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, [1.1, 0.42, 0.22], 3.6],
  ['JUPITER', 5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, [1.0, 0.8, 0.6], 6.0],
  ['SATURN', 9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, [1.0, 0.88, 0.55], 5.4],
  ['URANUS', 19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, [0.55, 0.9, 1.0], 4.6],
  ['NEPTUNE', 30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, [0.4, 0.55, 1.2], 4.6],
];

const EPS = 23.4393 * D;
// Hipparcos A_G: r_gal = A_G · r_equatorial(ICRS)
const AG = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.44482963, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
];
/** Heliocentric ecliptic (J2000) vector → Galactic (x to the centre, y to l = 90°, z to the NGP). */
export function eclToGal(x: number, y: number, z: number): [number, number, number] {
  const ye = Math.cos(EPS) * y - Math.sin(EPS) * z, ze = Math.sin(EPS) * y + Math.cos(EPS) * z;
  return AG.map((r) => r[0]! * x + r[1]! * ye + r[2]! * ze) as [number, number, number];
}
/** Galactic vector → world axes of the Galaxy scene, for the Sun at azimuth th on sunOnOrbit (clockwise from the NGP). */
export const galToWorld = (g: [number, number, number], th: number): P3 =>
  p3(-Math.sin(th) * g[0] - Math.cos(th) * g[1], g[2], -Math.cos(th) * g[0] + Math.sin(th) * g[1]);

/** Heliocentric ecliptic position (AU) of planet i at τ years after J2000 (Kepler's equation by Newton steps). */
export function planetEcl(i: number, tau: number): [number, number, number] {
  const [, a, e, I, L, w, O] = PLANETS[i]!;
  const M = ((L - w + (360 / Math.pow(a, 1.5)) * tau) % 360) * D;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const om = (w - O) * D, Om = O * D, i2 = I * D;
  const co = Math.cos(om), so = Math.sin(om), cO = Math.cos(Om), sO = Math.sin(Om), ci = Math.cos(i2), si = Math.sin(i2);
  return [
    (co * cO - so * sO * ci) * xp + (-so * cO - co * sO * ci) * yp,
    (co * sO + so * cO * ci) * xp + (-so * sO + co * cO * ci) * yp,
    so * si * xp + co * si * yp,
  ];
}

const KMS_AU_YR = 0.210945;   // 1 km/s in AU per year
/** The Sun's velocity about the Galactic centre (Galactic axes, km/s). */
export const SUN_V_GAL: [number, number, number] = [FACTS.sun.uSunKms, FACTS.sun.vcKms + FACTS.sun.vAheadLsrKms, FACTS.sun.wSunKms];
export const SUN_SPEED = Math.hypot(...SUN_V_GAL);

export class SolarSystem {
  view = new View();
  lb = new LineBatch(16000, { screen2D: false, blend: 'add' });
  dots = new Dots(64);
  /** World-axis basis at the Sun's azimuth th: n = north ecliptic pole, v = unit velocity, e1/e2 in the ecliptic. */
  basis(th: number) {
    const n = galToWorld(eclToGal(0, 0, 1), th);
    const v0 = galToWorld(SUN_V_GAL, th), vl = Math.hypot(v0.x, v0.y, v0.z), v = p3(v0.x / vl, v0.y / vl, v0.z / vl);
    const d = v.x * n.x + v.y * n.y + v.z * n.z;
    let e1 = p3(v.x - d * n.x, v.y - d * n.y, v.z - d * n.z);
    const l1 = Math.hypot(e1.x, e1.y, e1.z); e1 = p3(e1.x / l1, e1.y / l1, e1.z / l1);
    const e2 = p3(n.y * e1.z - n.z * e1.y, n.z * e1.x - n.x * e1.z, n.x * e1.y - n.y * e1.x);
    return { n, v, e1, e2 };
  }
  /** Planet i in the local frame (AU, Sun at the origin) at τ years. */
  at(i: number, tau: number, th: number) { return galToWorld(eclToGal(...planetEcl(i, tau)), th); }

  /**
   * Draw with the local camera `cam` (AU). tau: years since J2000 (only the phases matter); trail: years of the
   * Galactic-frame path to show behind each body (0 = the heliocentric view).
   */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, cam: Cam, o: { th: number; tau: number; trail: number; k: number; kOrb?: number }) {
    const v = this.view.set(cam, [0.02, 20000]), lb = this.lb, dots = this.dots;
    const { th, tau, trail, k } = o;
    lb.clear(); dots.clear();
    const vel = galToWorld(SUN_V_GAL, th), s = KMS_AU_YR;
    // the 8 orbits (ellipses at J2000), fading as the frame turns Galactic
    const kOrb = (o.kOrb ?? 1) * k;
    PLANETS.forEach(([, a, , , , , , col], i) => {
      const P = Math.pow(a, 1.5), ring: P3[] = [];
      for (let j = 0; j <= 160; j++) ring.push(this.at(i, (j / 160) * P, th));
      lb.polyline(ring, 1.2, [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55], kOrb * 0.55);
    });
    // the helices: each body's path in the frame where the Galactic centre is at rest, relative to today's Sun
    if (trail > 0) {
      const N = 360;
      const path = (f: (tp: number) => P3, col: readonly number[], w: number, al = 1) => {
        let prev: P3 | null = null;
        for (let j = 0; j <= N; j++) {
          const tp = tau - trail * (1 - j / N), q = f(tp), back = (tau - tp) * s;
          const p = p3(q.x - vel.x * back, q.y - vel.y * back, q.z - vel.z * back);
          if (prev) lb.seg(prev.x, prev.y, prev.z, p.x, p.y, p.z, w, col[0]!, col[1]!, col[2]!, al * k * (0.15 + 0.75 * (j / N)));
          prev = p;
        }
      };
      // the giants barely turn in a few years: their paths are near-straight lines, kept dim so the inner coils read
      PLANETS.forEach(([, a, , , , , , col], i) => path((tp) => this.at(i, tp, th), col, i === 2 ? 2.2 : 1.6, a > 2 ? 0.35 : 1));
      path(() => p3(), [1.4, 1.1, 0.6], 2.4);
    }
    // the bodies: points, as a camera would see them (the Sun's glare, the planets in reflected light)
    dots.add(p3(), 70, [1.0, 0.72, 0.38], k * 0.55);
    dots.add(p3(), 18, [1.6, 1.4, 1.05], k);
    PLANETS.forEach(([, , , , , , , col, px], i) => dots.add(this.at(i, tau, th), px, col, k));
    lb.render(renderer, out, v.cam);
    dots.draw(renderer, out, v);
    return v;
  }
}
