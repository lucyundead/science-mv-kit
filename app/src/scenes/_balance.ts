// The motif of "Hold the Line": a star whose gravity (bone arrows, pointing in) and pressure (signal arrows,
// pointing out) balance. The title, every chorus and the outro draw it the same way.
import { rgba, type PaletteKey } from '../engine/palette';
import { H, W } from '../engine/gl';
import { F, font, measure } from '../engine/type';
import type { Line } from '../engine/lyrics';
import { clamp, ease, lerp, prog, pulse, TAU } from '../engine/util';
import { GLSL_STARS, karaoke, mono, type C2 } from './_stellar';

/** An engraved star at c0 with radius R on a star field (field = 0) or a signal field (field = 1).
 *  mode 0: hot photosphere; mode 1: ink engraving on the field; mode 2: a cut-away (layered interior). */
export const STAR_FRAG = /* glsl */ `
uniform vec2 c0; uniform float R; uniform float t; uniform float hot; uniform float mode; uniform float field; uniform float stars;
${GLSL_STARS}
void main() {
  vec2 px = FRAG_PX; px.y = ${H.toFixed(1)} - px.y;
  vec2 d = (px - c0) / max(R, 1.0);
  float r = length(d);
  vec3 bg = mix(C_INK, C_SIGNAL * 0.85, field);
  vec3 col = bg + C_BONE * starfield(px, 1.0, 3.0) * 0.55 * stars * (1.0 - field);
  if (r < 1.0) {
    float mu = sqrt(1.0 - r * r);
    vec3 n = vec3(d, mu);
    vec3 q = n * 6.0 + vec3(t * 0.12, 0.0, 0.0);
    float g = fbm(q, 4);
    float lat = asin(clamp(n.y, -1.0, 1.0));
    float lon = atan(n.x, n.z) + t * 0.1;
    float dark = sat(0.15 + 0.6 * (1.0 - mu) + 0.35 * g);
    float ink = hatch(lat * 34.0 + 0.6 * g, dark);
    float ink2 = hatch(lon * 30.0, sat(dark * 1.6 - 0.9));
    float e = max(ink, ink2);
    if (mode < 0.5) {
      float b = (0.35 + 0.65 * mu) * (0.8 + 0.3 * g);
      vec3 hotc = heat(0.55 + 0.45 * b * hot);
      col = mix(hotc * (1.0 + 1.5 * hot * mu), hotc * 0.15, e * 0.85);
    } else if (mode < 1.5) {
      col = mix(bg, C_INK, 0.25 + 0.75 * e);
    } else {
      // cut-away: temperature rises inward; concentric hatching marks the shells
      float T = 1.0 - r;
      vec3 hotc = heat(0.35 + 0.6 * T * hot);
      float shells = hatch(r * 46.0 + 0.4 * g, sat(0.25 + 0.5 * r));
      col = mix(hotc * (0.6 + 1.6 * T * hot), hotc * 0.12, shells * 0.8);
    }
    col = mix(bg, col, smoothstep(1.0, 0.985, r));
  } else {
    float cor = exp(-(r - 1.0) * 9.0) * (mode < 0.5 ? 0.6 * hot : 0.0);
    col += C_EMBER * cor;
  }
  fragColor = vec4(col, 1.0);
}`;

export const starUniforms = () => ({
  c0: { value: [1460, 540] }, R: { value: 300 }, t: { value: 0 }, hot: { value: 1 }, mode: { value: 0 }, field: { value: 0 }, stars: { value: 1 },
});

function arrow(c: C2, x0: number, y0: number, x1: number, y1: number, head: number) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x1 - head * Math.cos(a - 0.42), y1 - head * Math.sin(a - 0.42));
  c.lineTo(x1 - head * Math.cos(a + 0.42), y1 - head * Math.sin(a + 0.42));
  c.closePath(); c.fill();
}

export interface BalanceOpts {
  n?: number;                 // arrows per ring
  grav?: number;              // 0..1 reveal of the gravity arrows (in)
  pres?: number;              // 0..1 reveal of the pressure arrows (out)
  gScale?: number;            // relative lengths: > 1 means that side is winning
  pScale?: number;
  gravCol?: PaletteKey; presCol?: PaletteKey;
  labels?: number;            // 0..1
  presLabel?: string; gravLabel?: string;
  breathe?: number;           // 0..1 beat phase pulse on the pressure arrows
  rot?: number;
}

/** Gravity arrows outside the limb pointing at the centre; pressure arrows inside pointing out. */
export function drawBalance(c: C2, cx: number, cy: number, R: number, o: BalanceOpts = {}) {
  const n = o.n ?? 12, rot = o.rot ?? 0;
  const g = clamp(o.grav ?? 1), p = clamp(o.pres ?? 1);
  const gs = o.gScale ?? 1, ps = o.pScale ?? 1;
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    if (g > 0) {
      const k = ease.outCubic(clamp(g * 1.4 - (i / n) * 0.4));
      const L = R * 0.42 * gs * k;
      c.strokeStyle = rgba(o.gravCol ?? 'bone', 0.95); c.fillStyle = rgba(o.gravCol ?? 'bone', 0.95); c.lineWidth = 3;
      if (L > 2) arrow(c, cx + ca * (R * 1.08 + L), cy + sa * (R * 1.08 + L), cx + ca * R * 1.08, cy + sa * R * 1.08, 14);
    }
    if (p > 0) {
      const k = ease.outCubic(clamp(p * 1.4 - (i / n) * 0.4));
      const L = R * 0.36 * ps * k * (1 + 0.12 * (o.breathe ?? 0));
      const a2 = a + Math.PI / n;
      const c2 = Math.cos(a2), s2 = Math.sin(a2);
      c.strokeStyle = rgba(o.presCol ?? 'signal', 1); c.fillStyle = rgba(o.presCol ?? 'signal', 1); c.lineWidth = 3;
      if (L > 2) arrow(c, cx + c2 * (R * 0.5), cy + s2 * (R * 0.5), cx + c2 * (R * 0.5 + L), cy + s2 * (R * 0.5 + L), 14);
    }
  }
  const lk = clamp(o.labels ?? 0);
  if (lk > 0) {
    c.globalAlpha = lk;
    mono(c, o.gravLabel ?? 'GRAVITY  ·  PULLS IN', cx, cy - R * 1.62, { col: rgba(o.gravCol ?? 'bone', 0.95), size: 16, align: 'center', tracking: 2.5 });
    mono(c, o.presLabel ?? 'PRESSURE  ·  PUSHES OUT', cx, cy + R * 1.62 + 12, { col: rgba(o.presCol ?? 'signal', 1), size: 16, align: 'center', tracking: 2.5 });
  }
  c.restore();
}

/** A horizontal hairline drawn left to right: "the line". */
export function drawLine(c: C2, y: number, k: number, col: PaletteKey = 'signal', x0 = 0, x1 = 1920, w = 3) {
  if (k <= 0) return;
  c.save();
  c.strokeStyle = rgba(col); c.lineWidth = w;
  c.shadowColor = rgba(col, 0.8); c.shadowBlur = 18;
  c.beginPath(); c.moveTo(x0, y); c.lineTo(lerp(x0, x1, ease.outExpo(clamp(k))), y); c.stroke();
  c.restore();
}

/** The title card, k = 0..1 (it lands on the first big downbeat): the cloud plate and the opening AI clip both draw it. */
export function drawTitle(c: C2, k: number, tagline: string) {
  if (k <= 0) return;
  c.save(); c.globalAlpha = k;
  const fam = F.archivo(100, 900), size = 190;
  const sc = 1 + 0.08 * (1 - k);
  c.translate(W / 2, 520); c.scale(sc, sc);
  c.font = font(fam, size); (c as any).letterSpacing = '-4px';
  const tw = measure('HOLD THE LINE', fam, size, -4);
  c.fillStyle = rgba('bone'); c.fillText('HOLD THE ', -tw / 2, 0);
  c.fillStyle = rgba('signal'); c.fillText('LINE', -tw / 2 + measure('HOLD THE ', fam, size, -4), 0);
  c.restore();
  c.save(); c.globalAlpha = k;
  c.font = font(F.serif(500, true), 40); c.fillStyle = rgba('bone'); c.textAlign = 'center';
  c.fillText('a song about stellar structure and evolution, sung by one star', W / 2, 600);
  c.textAlign = 'left';
  mono(c, tagline, W / 2, 650, { col: rgba('ash'), size: 15, tracking: 1.5, align: 'center', keep: true });
  c.restore();
}

export const HOOK_NOTES: Record<number, { slam: string[]; who: string[]; temp: number; act: number; age: [number, number] }> = {
  1: { slam: ['EVERY SHELL', 'OF EVERY STAR', 'AT EVERY RADIUS', 'ALL THE TIME'], temp: 0.36, act: 0.7, age: [42e6, 50e6],
    who: ['WHO PUSHES BACK: HOT GAS  ·  P = ρ k T / μ mₕ', 'SQUEEZE IT: IT HEATS AND PUSHES BACK  ·  LET IT GO: IT COOLS AND SETTLES'] },
  2: { slam: ['ZERO AGE', 'MAIN SEQUENCE', 'THE LONG MIDDLE', '90 % OF A LIFE'], temp: 0.42, act: 0.5, age: [4.6e9, 5.0e9],
    who: ['WHO PUSHES BACK: GAS KEPT HOT BY FUSION IN THE CORE', 'THE THERMOSTAT: SQUEEZE THE CORE, IT BURNS FASTER AND PUSHES BACK'] },
  4: { slam: ['ONE', 'LAST TIME', 'ALL TOGETHER', 'NOW'], temp: 0.5, act: 0.7, age: [12.6e9, 12.6e9],
    who: ['EVERY STAR YOU HAVE SEEN IS HOLDING THIS LINE', 'UNTIL IT CANNOT'] },
};
const HOOK_GROUPS = [[0], [1, 2], [3], [4, 5]];

/** A chorus' type (hook.ts, and the AI clips that stand in for chorus 2 and 4): on line 1 one full-frame slam per
 *  word group (HOLD / THE LINE / HOLD / THE LINE), then line 2 with the notes. e: when the chorus ends.
 *  Returns the slam punch (0..1) for the camera shake. */
export function hookType(c: C2, t: number, n: number, l1: Line, l2: Line, e: number): number {
  const nt = HOOK_NOTES[n]!, tB = l2.start - 0.25, ws = l1.words, ws2 = l2.words;
  if (t < tB) {
    let gi = -1;
    HOOK_GROUPS.forEach((g, k) => { if (t >= ws[g[0]!]!.start - 0.02) gi = k; });
    const fam = F.archivo(100, 900);
    if (gi >= 0) {
      const g = HOOK_GROUPS[gi]!;
      const words = g.map((i) => ws[i]!.w.replace(/[,.!;]/g, '').toUpperCase());
      const t0 = ws[g[0]!]!.start;
      const size = Math.min(gi % 2 === 0 ? 380 : 300, (900 * 100) / measure(words.join(' '), fam, 100, -3));
      const x = 96, y = 540 + size * 0.36;
      const k = ease.outExpo(prog(t, t0, t0 + 0.2));
      const sc = 1 + 0.14 * (1 - k);
      c.save(); c.translate(x, y); c.scale(sc, sc);
      c.font = font(fam, size); (c as any).letterSpacing = '-3px';
      let cx = 0;
      words.forEach((w, j) => {
        if (t >= ws[g[j]!]!.start - 0.02) { c.fillStyle = w === 'LINE' ? rgba('signal') : rgba('bone'); c.fillText(w, cx, 0); }
        cx += measure(w, fam, size, -3) + measure(' ', fam, size) * 0.7;
      });
      c.restore();
      if (gi % 2 === 1) { const tl = ws[g[1]!]!.start; drawLine(c, y + 44, prog(t, tl, tl + 0.35), 'signal', 0, 1100); }
      mono(c, nt.slam[gi]!, 100, y + 100, { col: rgba('bone', 0.7), size: 16, tracking: 2 });
    }
    return Math.max(...HOOK_GROUPS.map((g) => pulse(t, ws[g[0]!]!.start, 0.05)));
  }
  c.save();
  c.globalAlpha = prog(t, ws2[2]!.start, ws2[2]!.start + 0.4) * (1 - prog(t, e - 0.6, e));
  mono(c, nt.who[0]!, 96, 150, { col: rgba('bone', 0.9), size: 16, tracking: 1.5 });
  c.globalAlpha = prog(t, ws2[6]!.start, ws2[6]!.start + 0.4) * (1 - prog(t, e - 0.6, e));
  mono(c, nt.who[1]!, 96, 180, { col: rgba('ash', 0.9), size: 14, tracking: 1.2 });
  c.restore();
  karaoke(c, l2, t, 96, 1000, { size: 76, family: F.archivo(100, 900), unsung: rgba('bone', 0.25),
    xform: (i, p) => (i <= 2 && p > 0 ? { col: rgba('signal') } : undefined) });
  return 0;
}
