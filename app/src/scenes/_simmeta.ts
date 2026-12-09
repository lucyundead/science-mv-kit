// Lazy loaders for measured diagnostics JSON written by our local AGAMA + Nbody-new simulations.

export interface RotCurveData {
  R: number[];
  v_tot: number[];
  v_disc: number[];
  v_bulge: number[];
  v_halo: number[];
}

export interface MwBarMeta {
  rotation_curve: RotCurveData;
  series: {
    t_gyr: number[];
    a2_max: number[];
    bar_phi: number[];
    r_bar: number[];
    z_rms: number[];
    z_asym: number[];
    lz_disc: number[];
    lz_halo: number[];
    omega_p: number[];
  };
  sun_idx: number;
  migrator_idx: number[];
  elder_idx: number[];
}

export interface SgrWakeMeta {
  t_gyr: number[];
  sat_pos: [number, number, number][];
  sat_vel: [number, number, number][];
  sat_r: number[];
  wake_offset: [number, number, number][];
  disc_z_rms: number[];
}

export interface MwM31Meta {
  merger_hit: { t_gyr: number[]; sep_kpc: number[] };
  merger_miss: { t_gyr: number[]; sep_kpc: number[] };
}

const metaCache = new Map<string, Promise<any>>();
export function loadMeta<T>(url: string): Promise<T | null> {
  let p = metaCache.get(url);
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    metaCache.set(url, p);
  }
  return p;
}

/** Linear interpolation of a simulation time series at simGyr. */
export function interpSeries(ts: number[], ys: number[], t: number): number {
  if (!ts.length) return 0;
  if (t <= ts[0]!) return ys[0]!;
  if (t >= ts.at(-1)!) return ys.at(-1)!;
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ts[mid]! <= t) lo = mid; else hi = mid;
  }
  const u = (t - ts[lo]!) / Math.max(ts[hi]! - ts[lo]!, 1e-9);
  return ys[lo]! + (ys[hi]! - ys[lo]!) * u;
}

/** A tracked star's sim (x, y) at sim time tg from its dumps (T, xy), interpolated in polar coordinates (dumps are
 *  8 Myr apart, ~1/25 of an orbit, so straight-line interpolation would cut the corners). */
export function trackAt(T: number[], xy: number[][], tg: number): [number, number] {
  let j = 0;
  while (j < T.length - 2 && T[j + 1]! < tg) j++;
  const u = Math.min(1, Math.max(0, (tg - T[j]!) / (T[j + 1]! - T[j]!)));
  const [x0, y0] = xy[j]!, [x1, y1] = xy[j + 1]!;
  const r0 = Math.hypot(x0!, y0!), r1 = Math.hypot(x1!, y1!), a0 = Math.atan2(y0!, x0!);
  let da = Math.atan2(y1!, x1!) - a0; da -= 2 * Math.PI * Math.round(da / (2 * Math.PI));
  const r = r0 + (r1 - r0) * u, a = a0 + da * u;
  return [r * Math.cos(a), r * Math.sin(a)];
}
