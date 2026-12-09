// The hero (docs/DESIGN.md §2): one packet of light, a short wave train drawn as a fine oscillation along its path.
// Its colour is its wavelength (waveRGB); infrared and radio show as a deep red glow, ultraviolet and X-rays as violet.
// The drawn wave period is the packet's own `lam` (world units), so a redshift stretches the drawn wave too.
import type { LineBatch } from '../engine/lines';
import { clamp } from '../engine/util';
import { p3, type P3, type View } from './_world';
import type { RGB } from './_gd';

/** Linear RGB for a wavelength in nm (after Bruton's piecewise fit of the visible colours, 380–750 nm, gamma 2.2
 *  removed); outside the visible: infrared a dim deep red, ultraviolet a dim violet, so the packet never vanishes. */
export function waveRGB(nm: number): RGB {
  let r = 0, g = 0, b = 0;
  if (nm < 380) { r = 0.35; g = 0; b = 0.75; }
  else if (nm < 440) { r = -(nm - 440) / 60; b = 1; }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { g = 1; b = -(nm - 510) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm < 645) { r = 1; g = -(nm - 645) / 65; }
  else if (nm <= 750) { r = 1; }
  else { r = 0.75; g = 0.05; b = 0.03; }
  // intensity falls toward the ends of vision
  const k = nm < 420 ? 0.3 + 0.7 * clamp((nm - 380) / 40) : nm > 700 ? 0.3 + 0.7 * clamp((750 - nm) / 50) : 1;
  const lin = (x: number) => Math.pow(x * k, 2.2);
  return nm < 380 || nm > 750 ? [lin(r) * 0.8 + 0.08, lin(g), lin(b) * 0.8 + 0.06] : [lin(r), lin(g), lin(b)];
}

const cross = (a: P3, b: P3): P3 => p3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const nrm = (a: P3): P3 => { const l = Math.hypot(a.x, a.y, a.z) || 1; return p3(a.x / l, a.y / l, a.z / l); };

export interface PacketOpts {
  len?: number;    // length of the wave train (world units)
  lam?: number;    // drawn wavelength (world units)
  amp?: number;    // amplitude (world units)
  nm?: number;     // colour: wavelength in nm
  rgb?: RGB;       // or a colour given directly
  I?: number;      // brightness (> 1 blooms)
  width?: number;  // line width, px
  t?: number;      // song time (the wave runs along the train)
}

/** The packet with its head at `head`, travelling along `dir`: the wave is drawn in the plane facing the camera. */
export function packet(lb: LineBatch, v: View, head: P3, dir: P3, o: PacketOpts = {}) {
  const len = o.len ?? 1, lam = o.lam ?? len / 6, amp = o.amp ?? lam * 0.35, I = o.I ?? 1;
  if (I <= 0.002) return;
  const d = nrm(dir), f = p3(v.f.x, v.f.y, v.f.z);
  let side = cross(d, f);
  if (Math.hypot(side.x, side.y, side.z) < 1e-3) side = p3(v.u.x, v.u.y, v.u.z);   // head-on: wave in screen up
  side = nrm(side);
  const col = o.rgb ?? waveRGB(o.nm ?? 560), n = 140, ph = (o.t ?? 0) * 6;
  let prev: P3 | null = null;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * len, env = Math.exp(-Math.pow((s - len * 0.38) / (len * 0.32), 2));
    const y = amp * env * Math.sin((2 * Math.PI * s) / lam - ph);
    const q = p3(head.x - d.x * s + side.x * y, head.y - d.y * s + side.y * y, head.z - d.z * s + side.z * y);
    if (prev) {
      const a = I * (0.25 + 0.75 * env);
      lb.seg(prev.x, prev.y, prev.z, q.x, q.y, q.z, o.width ?? 2.2, col[0] * 1.6, col[1] * 1.6, col[2] * 1.6, a);
    }
    prev = q;
  }
  // the head: a small bright cross that blooms
  const r = p3(v.r.x, v.r.y, v.r.z), u = p3(v.u.x, v.u.y, v.u.z), h = len * 0.035;
  for (const e of [r, u]) lb.seg(head.x - e.x * h, head.y - e.y * h, head.z - e.z * h, head.x + e.x * h, head.y + e.y * h, head.z + e.z * h,
    (o.width ?? 2.2) * 2.2, col[0] * 3 + 0.6, col[1] * 3 + 0.6, col[2] * 3 + 0.6, I);
}

/** A point along a straight flight from a to b at fraction k, and the direction of travel. */
export function fly(a: P3, b: P3, k: number): { at: P3; dir: P3 } {
  const e = clamp(k);
  return { at: p3(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e, a.z + (b.z - a.z) * e), dir: p3(b.x - a.x, b.y - a.y, b.z - a.z) };
}
