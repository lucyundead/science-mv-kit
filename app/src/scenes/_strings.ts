// From Hold the Line v2 ("her" = the star the film follows). The strings: the lines of her shells, one behind the other, at the height of the orange line. At rest they are flat, because pressure and weight cancel on every
// shell; when the balance is disturbed they shake. They run slowly towards us, so the floor under the star is alive even when it is calm.
// Used where the song speaks of holding: first chorus, "I'm still holding mine", "the line I held let go"; at the end of that film they become the sea.
import type * as THREE from 'three';
import { ease, lerp, prog } from '../engine/util';
import { p3, type P3, type RGB } from './_cam';
import { GlowLines } from './_glow';
import type { Space } from './_over';

/** How far the strings have run (in star radii) at beat b: S per beat, evenly (k = 0) or in a step on every beat (k = 1). */
export const steps = (b: number, S: number, k: number) => { const n = Math.floor(b), q = b - n; return S * (n + lerp(q, ease.outCubic(q), k)); };
export class Strings {
  g = new GlowLines(5000, { halo: 0.10 });
  /** Y: layout height of the line; u: world size of one star radius; go: how far they have run; front: how far they reach in front of the line; shake(z), hot(z): amplitude (in star radii) and extra light at depth z (in star radii). */
  draw(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, sp: Space, t: number, Y: number, o: { I: number; u?: number; shake?: (z: number, j: number) => number; hot?: (z: number) => number; col?: RGB; go?: number; front?: number }) {
    if (o.I <= 0.01) return; const u = o.u ?? 1, g = this.g.clear(), P0 = sp.at(960, Y), P1 = sp.at(1060, Y), l = Math.hypot(P1.x - P0.x, P1.y - P0.y, P1.z - P0.z), ex = p3((P1.x - P0.x) / l, 0, (P1.z - P0.z) / l), bk = p3(ex.z, 0, -ex.x);   // away from us, level
    const DZ = 0.25, go = o.go ?? 0.62 * t, nf = Math.round((o.front ?? 0) / DZ), k0 = Math.floor(go / DZ), C = o.col ?? [1, 0.34, 0.08];
    for (let q = 1 - nf; q <= 42; q++) { const z = q * DZ - (go % DZ), j = q + k0, A = (o.shake?.(z, j) ?? 0) * (0.6 + 0.8 * Math.abs(Math.sin(j * 12.9898))), k = o.I * (z > 0 ? prog(z, 0.02, 0.35) : prog(-z, 0.02, 0.35) * prog(z, -nf * DZ, -nf * DZ + 1.4)) * (0.62 * Math.exp(-Math.abs(z) * 0.20) + (o.hot?.(z) ?? 0)) * (1 + 1.6 * Math.min(1, A * 6)); if (k < 0.004) continue; let p: P3 | null = null, pk = 0; const w0 = z < 0 ? 1.2 - 0.45 * z : 1.2;
      for (let i = 0; i <= 72; i++) { const w = i / 72, x = lerp(-9, 9, w), y = A * (Math.sin(Math.PI * (5 + (j % 4)) * w) * Math.sin(t * (11 + 1.7 * (j % 5)) + j) + 0.5 * Math.sin(Math.PI * (11 + (j % 3)) * w) * Math.sin(t * 23 + 2 * j)), s = p3(P0.x + (ex.x * x + bk.x * z) * u, P0.y + y * u, P0.z + (ex.z * x + bk.z * z) * u), f = k * (1 - (2 * w - 1) ** 6); if (p) g.seg(p.x, p.y, p.z, s.x, s.y, s.z, w0, w0, C, pk, f); p = s; pk = f; } }
    g.render(r, out, sp.v.cam);
  }
}
