// A plot drawn in 3D: a frame of w x h world units, its axes and curves, at a point, turned by yaw and pitch.
// Seen head-on it reads as a flat 2D plate; then the camera tilts away into 3D space.
import type { LineBatch } from '../engine/lines';
import { clamp } from '../engine/util';
import { mono, type C2 } from './_stellar';
import { p3, type P3, type View } from './_world';
import { C, type RGB } from './_gd';
import { rgba } from '../engine/palette';

export class Plot3D {
  at: P3 = p3();
  yaw = 0;
  pitch = 0;
  basis: { r: P3; u: P3; n: P3 } | null = null;
  constructor(public o: { w: number; h: number; x: [number, number]; y: [number, number] }) {}
  place(at: P3, rot: { yaw: number; pitch: number }) { this.at = at; this.yaw = rot.yaw; this.pitch = rot.pitch; this.basis = null; return this; }
  faceView(at: P3, r: P3, u: P3) {
    this.at = at;
    this.basis = { r, u, n: p3(r.y * u.z - r.z * u.y, r.z * u.x - r.x * u.z, r.x * u.y - r.y * u.x) };
    return this;
  }
  P(x: number, y: number, z = 0): P3 {
    const { w, h, x: [x0, x1], y: [y0, y1] } = this.o;
    const u = ((x - x0) / (x1 - x0) - 0.5) * w, v = ((y - y0) / (y1 - y0) - 0.5) * h;
    const B = this.basis;
    if (B) return p3(this.at.x + B.r.x * u + B.u.x * v + B.n.x * z, this.at.y + B.r.y * u + B.u.y * v + B.n.y * z, this.at.z + B.r.z * u + B.u.z * v + B.n.z * z);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const y2 = v * cp - z * sp, z2 = v * sp + z * cp;
    return p3(this.at.x + u * cy + z2 * sy, this.at.y + y2, this.at.z - u * sy + z2 * cy);
  }
  curve(fn: (x: number) => number, n = 300): P3[] {
    const [x0, x1] = this.o.x, out: P3[] = [];
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; out.push(this.P(x, fn(x))); }
    return out;
  }
  draw(lb: LineBatch, k: number, curves: { fn: (x: number) => number; col?: RGB; r?: number; w?: number; n?: number }[] = [], o: { axis?: RGB; zero?: boolean } = {}) {
    if (k <= 0) return;
    const { x: [x0, x1], y: [y0, y1] } = this.o, ax = o.axis ?? C('bone', 0.55), e = clamp(k);
    const A = this.P(x0, y0), B = this.P(x0 + (x1 - x0) * e, y0), T = this.P(x0, y0 + (y1 - y0) * e);
    lb.seg(A.x, A.y, A.z, B.x, B.y, B.z, 1.5, ...ax, e);
    lb.seg(A.x, A.y, A.z, T.x, T.y, T.z, 1.5, ...ax, e);
    if (o.zero && y0 < 0 && y1 > 0) { const Z0 = this.P(x0, 0), Z1 = this.P(x1, 0); lb.seg(Z0.x, Z0.y, Z0.z, Z1.x, Z1.y, Z1.z, 1, ...ax, e * 0.45); }
    for (const c of curves) {
      const pts = this.curve(c.fn, c.n ?? 300), m = Math.max(2, Math.round(pts.length * clamp(c.r ?? 1)));
      if (m > 1 && (c.r ?? 1) > 0) lb.polyline(pts.slice(0, m), c.w ?? 2.4, c.col ?? C('signal', 1.4), e);
    }
  }
  mark(lb: LineBatch, x: number, y: number, k: number, col: RGB = C('bone', 0.6), w = 1.4) {
    if (k <= 0) return;
    const a = this.P(x, this.o.y[0]), b = this.P(x, y);
    lb.seg(a.x, a.y, a.z, b.x, b.y, b.z, w, ...col, clamp(k));
  }
  ticks(c: C2, view: View, xs: { x: number; text: string }[], k = 1, col = rgba('ash')) {
    if (k <= 0) return;
    c.save(); c.globalAlpha = clamp(k);
    for (const { x, text } of xs) {
      const q = view.proj(this.P(x, this.o.y[0]));
      if (q) mono(c, text, q.x, q.y + 26, { col, size: 14, align: 'center', tracking: 1 });
    }
    c.restore();
  }
}
