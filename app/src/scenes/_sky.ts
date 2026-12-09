// Sky coordinates for the globes: equatorial (J2000) and galactic directions as unit vectors in a frame whose +y is
// the celestial north pole. The galactic rotation matrix is the standard J2000 one (Hipparcos, ESA 1997, vol. 1).
import { p3, type P3 } from './_world';

const D = Math.PI / 180;
/** Unit vector of RA, Dec (degrees): x = cos δ cos α, y = sin δ, z = cos δ sin α. */
export const eqVec = (raDeg: number, decDeg: number): P3 =>
  p3(Math.cos(decDeg * D) * Math.cos(raDeg * D), Math.sin(decDeg * D), Math.cos(decDeg * D) * Math.sin(raDeg * D));

/** Right-handed version (z = −cos δ sin α): seen from inside the sky sphere, east is to the left of north as on the
 *  real sky. eqVec itself is mirrored, which is harmless on globes but flips constellations seen from inside. */
export const eqVecR = (raDeg: number, decDeg: number): P3 => { const q = eqVec(raDeg, decDeg); return p3(q.x, q.y, -q.z); };

// equatorial (x toward α = 0, y toward α = 90°, z to the pole) -> galactic
const R = [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.44482963, 0.7469822445], [-0.867666149, -0.1980763734, 0.4559837762]];

/** RA, Dec (degrees) of galactic l, b (degrees). */
export function galToEq(lDeg: number, bDeg: number): { ra: number; dec: number } {
  const g = [Math.cos(bDeg * D) * Math.cos(lDeg * D), Math.cos(bDeg * D) * Math.sin(lDeg * D), Math.sin(bDeg * D)];
  const e = [0, 1, 2].map((j) => R[0]![j]! * g[0]! + R[1]![j]! * g[1]! + R[2]![j]! * g[2]!);
  const ra = (Math.atan2(e[1]!, e[0]!) / D + 360) % 360;
  return { ra, dec: Math.asin(Math.max(-1, Math.min(1, e[2]!))) / D };
}

/** Altitude and azimuth (degrees; az from north through east) of RA, Dec at latitude lat and local sidereal time. */
export function altAz(raDeg: number, decDeg: number, latDeg: number, lstDeg: number): { alt: number; az: number } {
  const H = (lstDeg - raDeg) * D, d = decDeg * D, l = latDeg * D;
  const alt = Math.asin(Math.sin(d) * Math.sin(l) + Math.cos(d) * Math.cos(l) * Math.cos(H));
  const az = Math.atan2(-Math.cos(d) * Math.sin(H), Math.sin(d) * Math.cos(l) - Math.cos(d) * Math.sin(l) * Math.cos(H));
  return { alt: alt / D, az: ((az / D) + 360) % 360 };
}

/** Unit vector of a horizon direction: x east, y up, z south (so az 0 = north = -z). */
export const horVec = (altDeg: number, azDeg: number): P3 =>
  p3(Math.cos(altDeg * D) * Math.sin(azDeg * D), Math.sin(altDeg * D), -Math.cos(altDeg * D) * Math.cos(azDeg * D));
