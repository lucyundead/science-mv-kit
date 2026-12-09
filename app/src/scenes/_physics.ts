// Pure galactic dynamics physics functions (verified by app/test/physics.test.ts).
import { FACTS } from './_facts';

/** Circular orbital period T = 2 * pi * R / v_c in Myr (R in kpc, v_c in km/s). [Eilers19] */
export function orbitalPeriodMyr(rKpc: number, vKms: number): number {
  return ((2 * Math.PI * rKpc) / Math.max(vKms, 1e-6)) * FACTS.KPC_PER_KMS_GYR * 1000;
}

/** Toomre stellar disc stability parameter Q = sigma_R * kappa / (3.36 * G * Sigma).
 *  sigmaR in km/s, kappa in km/s/kpc, sigmaSurf in Msun/kpc^2. [Toomre64] */
export function toomreQ(sigmaR: number, kappa: number, sigmaSurf: number): number {
  return (sigmaR * kappa) / (FACTS.stability.toomreCoeff * FACTS.G_KPC * Math.max(sigmaSurf, 1e-9));
}

/** Solar-neighbourhood asymmetric drift approximation v_a ≈ sigma_R^2 / (80 km/s). [DB98; SBD10] */
export function asymmetricDriftKms(sigmaR: number, denom = FACTS.stability.asymDriftDenomKms): number {
  return (sigmaR * sigmaR) / denom;
}

/** Analytic Milky-Way-like decomposed rotation curve (km/s) as a function of radius R (kpc):
 *  exponential disc (R_d = 3.0 kpc) + Hernquist bulge + NFW dark halo. [Rubin80; Eilers19] */
export function analyticRotationCurve(rKpc: number): { vDisc: number; vBulge: number; vHalo: number; vTot: number } {
  const r = Math.max(rKpc, 0.05);
  // Bulge (Hernquist: M_b = 1.1e10 Msun, a = 0.6 kpc)
  const mb = 1.1e10, ab = 0.6;
  const v2b = (FACTS.G_KPC * mb * r) / ((r + ab) * (r + ab));
  // Stellar disc (Miyamoto-Nagai: M_d = 4.0e10 Msun, a = 3.2 kpc, b = 0.28 kpc; cf. Bland-Hawthorn & Gerhard 2016)
  const md = 4.0e10, ad = 3.2, bd = 0.28;
  const denom = Math.pow(r * r + (ad + bd) * (ad + bd), 1.5);
  const v2d = (FACTS.G_KPC * md * r * r) / denom;
  // NFW halo least-squares fitted to the 38 Eilers+19 Table 1 points with bulge + disc fixed:
  // m0 = 4 pi rho0 rs^3 = 2.375e11 Msun, rs = 6.69 kpc -> v_tot(8.178) = 229.0 km/s, |residual| < 5.5 km/s at 5-20 kpc
  const rs = 6.69, x = r / rs;
  const mEnc = Math.log(1 + x) - x / (1 + x);
  const m0 = 2.375e11;
  const v2h = (FACTS.G_KPC * m0 * mEnc) / r;
  return {
    vDisc: Math.sqrt(Math.max(0, v2d)),
    vBulge: Math.sqrt(Math.max(0, v2b)),
    vHalo: Math.sqrt(Math.max(0, v2h)),
    vTot: Math.sqrt(Math.max(0, v2d + v2b + v2h)),
  };
}

/** Error function erf(x) (Abramowitz & Stegun 7.1.26, max error 1.5e-7). */
export function erf(x: number): number {
  const s = x < 0 ? -1 : 1, a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-a * a);
  return s * y;
}

/** Chandrasekhar dynamical friction velocity factor f(X) = erf(X) - (2X/sqrt(pi)) exp(-X^2), X = v / (sqrt(2) sigma). [Chandra43] */
export function chandrasekharFactor(X: number): number {
  if (X <= 0) return 0;
  return erf(X) - (2 * X / Math.sqrt(Math.PI)) * Math.exp(-X * X);
}

/** Epicyclic rosette orbit (x, y) in kpc around guiding radius Rg for clockwise rotation (viewed from NGP). */
export function epicyclePos(rg: number, ecc: number, phi: number, kappaOverOmega = Math.SQRT2): { x: number; y: number } {
  const r = rg * (1 + ecc * Math.cos(kappaOverOmega * phi));
  // Clockwise viewed from +z => azimuth decreases as phi advances
  const th = -phi + (2 / kappaOverOmega) * ecc * Math.sin(kappaOverOmega * phi);
  return { x: r * Math.cos(th), y: r * Math.sin(th) };
}

/** The Sun's in-plane orbit in the model potential (_physics.ts, v_c(R0) = 229 km/s), from today's velocity:
 *  R = R0, v_R = −U⊙ = −11.1 km/s, v_φ = v_c + V⊙ = 241.2 km/s [SBD10]. Leapfrog in kpc, km/s, kpc/(km/s), both ways
 *  from today (φ = phi0). Returns azimuth travelled φ (rad, increasing along the motion) and R (kpc), sorted by φ. */
export function sunRosette(phi0: number, laps = 1.6): { phi: number[]; R: number[] } {
  const L = FACTS.sun.r0Kpc * (FACTS.sun.vcKms + FACTS.sun.vAheadLsrKms);
  const acc = (R: number) => (L * L) / (R * R * R) - analyticRotationCurve(R).vTot ** 2 / R;
  const run = (dt: number) => {
    let R = FACTS.sun.r0Kpc, vR = -FACTS.sun.uSunKms, ph = phi0;
    const out: [number, number][] = [[ph, R]];
    while (Math.abs(ph - phi0) < laps * 2 * Math.PI) {
      vR += 0.5 * dt * acc(R); R += dt * vR; vR += 0.5 * dt * acc(R);
      ph += (dt * L) / (R * R);
      out.push([ph, R]);
    }
    return out;
  };
  const all = [...run(-0.0005).reverse(), ...run(0.0005).slice(1)];
  return { phi: all.map((q) => q[0]), R: all.map((q) => q[1]) };
}

/** R (kpc) on a sunRosette() track at azimuth travelled φ (linear interpolation; clamped at the ends). */
export function rosetteR(r: { phi: number[]; R: number[] }, f: number): number {
  const { phi, R } = r;
  let lo = 0, hi = phi.length - 1;
  if (f <= phi[0]!) return R[0]!;
  if (f >= phi[hi]!) return R[hi]!;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (phi[m]! <= f) lo = m; else hi = m; }
  return R[lo]! + ((R[hi]! - R[lo]!) * (f - phi[lo]!)) / (phi[hi]! - phi[lo]!);
}
