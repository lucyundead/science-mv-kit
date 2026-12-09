// Words in the picture (docs/PREVIEW4.md): each lyric line's key words set into the scene in p-doom's idiom — written
// by the photon, made of stars, set large in the 3D world, riding a curve, stamped, broken or reassembled. Each key
// word is timed by the lyric word(s) it comes from (`when`).
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { F, font, isHan, textPoints } from '../engine/type';
import { drawStrokeText, loadStrokeFonts, strokeText, type StrokeFontName, type StrokeText } from '../engine/stroke';
import type { LineBatch } from '../engine/lines';
import { rgba } from '../engine/palette';
import { clamp, ease, hash, polylineLengths, pointAtLength, prog } from '../engine/util';
import { norm, type Line } from '../engine/lyrics';
import { p3, type P3, type View } from './_world';
import { sparkHead } from './_motifs';
import type { C2 } from './_stellar';
import type { RGB } from './_gd';

let strokeReady: Promise<void> | null = null;
/** The single-stroke fonts (loaded once per page). */
export const strokeFonts = () => (strokeReady ??= loadStrokeFonts());

/** When a key word is sung: from the first lyric word matching q's first token to the end of the one matching its last. */
export function when(line: Line, q: string): [number, number] {
  const toks = q.split(/\s+/).map(norm).filter(Boolean);
  // a sung word holds the token; a Chinese word may also be part of it (海 in 海港), but a Latin word may not (la in niebla)
  const hit = (w: string, k: string) => { const n = norm(w); return !!n && !!k && (n.includes(k) || (isHan(w) && k.includes(n))); };
  const i0 = Math.max(0, line.words.findIndex((w) => hit(w.w, toks[0] ?? '')));
  let i1 = i0;
  for (let i = i0; i < line.words.length; i++) if (hit(line.words[i]!.w, toks.at(-1) ?? '')) { i1 = i; break; }
  return [line.words[i0]!.start, line.words[i1]!.end];
}
const famOf = (text: string, w = 100, wt = 900) => (isHan(text) ? F.cjk(900) : F.archivo(w, wt));

/** A word made of stars on a plane in space; its points fly in from a scattered cloud as the word is sung. */
export class StarWord {
  pts: { x: number; y: number; d: [number, number, number]; m: number }[] = [];
  constructor(public text: string, o: { size?: number; step?: number } = {}) {
    const P = textPoints(text, famOf(text), o.size ?? 160, o.step ?? 6, 3);
    const xs = P.map((q) => q.x), ys = P.map((q) => q.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    this.pts = P.map((q, i) => ({ x: q.x - cx, y: q.y - cy, d: [hash(i, 1) - 0.5, hash(i, 2) - 0.5, hash(i, 3) - 0.5], m: hash(i, 4) }));
  }
  /** On the plane at c spanned by r (right) and u (up), `s` world units per px. k: 0 scattered -> 1 formed; out fades it. */
  draw(lb: LineBatch, t: number, c: P3, r: P3, u: P3, s: number, k: number, o: { col?: RGB; out?: number; spread?: number; w?: number; stagger?: boolean } = {}) {
    if ((globalThis as any).__clean) return;   // ?clean=1: the AI anchor frames carry no words
    const st = !!o.stagger, a = clamp(k) * (st ? 1 : 1 - clamp(o.out ?? 0));
    if (a <= 0.003) return;
    const e = ease.outCubic(clamp(k)), sp = (o.spread ?? 600) * s * (1 - e), col = o.col ?? [1.3, 1.25, 1.15];
    const n = p3(r.y * u.z - r.z * u.y, r.z * u.x - r.x * u.z, r.x * u.y - r.y * u.x);
    for (const q of this.pts) {
      if (st && q.m < clamp(o.out ?? 0)) continue;   // stars going out one by one
      const X = q.x * s + q.d[0] * sp, Y = -q.y * s + q.d[1] * sp, Z = q.d[2] * sp;
      const x = c.x + r.x * X + u.x * Y + n.x * Z, y = c.y + r.y * X + u.y * Y + n.y * Z, z = c.z + r.z * X + u.z * Y + n.z * Z;
      const tw = 0.65 + 0.35 * Math.sin(t * (2 + 3 * q.m) + q.m * 40), dl = s * 1.2;
      lb.seg(x - r.x * dl, y - r.y * dl, z - r.z * dl, x + r.x * dl, y + r.y * dl, z + r.z * dl, (o.w ?? 2) * (0.7 + 0.6 * q.m), col[0], col[1], col[2], a * tw);
    }
  }
}

const CARD_VERT = /* glsl */ `
in vec3 position; in vec2 uv; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const CARD_FRAG = /* glsl */ `
in vec2 vUv; uniform sampler2D uTex; uniform vec3 uCol; uniform float uI;
void main() { vec4 s = texture(uTex, vUv); fragColor = vec4(uCol * s.a * uI, s.a * uI); }`;

/** A word set large on a plane in the 3D world: draw it before the subject to put it behind, after to put it in front. */
export class WordCard {
  scene = new THREE.Scene();
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  aspect: number;
  constructor(public text: string, o: { px?: number; family?: string; tracking?: number } = {}) {
    const px = o.px ?? 220, fam = o.family ?? famOf(text), cv = document.createElement('canvas'), c = cv.getContext('2d')!;
    c.font = font(fam, px);
    (c as any).letterSpacing = `${o.tracking ?? 0}px`;
    const w = Math.ceil(c.measureText(text).width + px * 0.4), h = Math.ceil(px * 1.35);
    cv.width = w; cv.height = h;
    c.font = font(fam, px); (c as any).letterSpacing = `${o.tracking ?? 0}px`;
    c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'center';
    c.fillText(text, w / 2, h * 0.52);
    const tx = new THREE.CanvasTexture(cv);
    tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.anisotropy = 8;
    this.aspect = w / h;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${CARD_VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${CARD_FRAG}`,
      uniforms: { uTex: { value: tx }, uCol: { value: new THREE.Vector3(1, 1, 1) }, uI: { value: 1 } },
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  /** Centred on c, `width` world units wide; facing the camera unless a basis (r, u) is given. `add` glows instead. */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, c: P3, width: number, o: { I?: number; col?: RGB; r?: P3; u?: P3; add?: boolean } = {}) {
    if ((globalThis as any).__clean) return;   // ?clean=1: the AI anchor frames carry no words
    const I = o.I ?? 1;
    if (I <= 0.003) return;
    const m = this.mesh;
    m.position.set(c.x, c.y, c.z);
    if (o.r && o.u) {
      const r = new THREE.Vector3(o.r.x, o.r.y, o.r.z).normalize(), u = new THREE.Vector3(o.u.x, o.u.y, o.u.z).normalize();
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, new THREE.Vector3().crossVectors(r, u)));
    } else m.quaternion.copy(view.cam.quaternion);
    m.scale.set(width, width / this.aspect, 1);
    this.mat.blending = o.add ? THREE.AdditiveBlending : THREE.CustomBlending;
    (this.mat.uniforms.uCol!.value as THREE.Vector3).set(...(o.col ?? [1, 1, 1]));
    this.mat.uniforms.uI!.value = I;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
}

/** A word written by the photon in a single-stroke font; the pen head is the spark (drawn into `fx`, over the text). */
export class WriteWord {
  st: StrokeText | null = null;
  ready: Promise<void>;
  constructor(public text: string, fontName: StrokeFontName = 'tech', size = 90) {
    this.ready = strokeFonts().then(() => { this.st = strokeText(text, fontName, size, 0); });
  }
  get width() { return this.st?.width ?? 0; }
  /** k: 0..1 of the length written, at (x, y) = baseline left (or centre). */
  draw(c: C2, fx: LineBatch, t: number, x: number, y: number, k: number, o: { col?: string; width?: number; align?: 'left' | 'center'; spark?: boolean; glow?: number } = {}) {
    if ((globalThis as any).__clean) return;   // ?clean=1: the AI anchor frames carry no words
    if (!this.st || k <= 0) return;
    const dx = o.align === 'center' ? -this.st.width / 2 : 0;
    c.save(); c.translate(x + dx, y);
    c.strokeStyle = o.col ?? rgba('bone'); c.lineWidth = o.width ?? 3; c.lineCap = 'round'; c.lineJoin = 'round';
    if (o.glow) { c.shadowColor = o.col ?? rgba('bone'); c.shadowBlur = o.glow; }
    const head = drawStrokeText(c, this.st, clamp(k) * this.st.total);
    c.restore();
    if (head && k < 1 && o.spark !== false) sparkHead(fx, x + dx + head.x, y + head.y, t, 0.9, 1.2);
  }
}

/** Text riding a polyline (screen px), glyph by glyph: `k` reveals it, `sung` brightens the sung part, `lift` raises it. */
export function curveText(c: C2, text: string, path: { x: number; y: number }[], o: { family?: string; size?: number; at?: number; k?: number; sung?: number; lift?: number; col?: string; dim?: string; tracking?: number } = {}) {
  if (path.length < 2 || (o.k ?? 1) <= 0) return;
  const L = polylineLengths(path), fam = o.family ?? famOf(text, 100, 800), size = o.size ?? 40, chars = [...text], n = chars.length;
  c.save(); c.font = font(fam, size); c.textBaseline = 'alphabetic';
  let s = o.at ?? 0;
  chars.forEach((ch, i) => {
    const w = c.measureText(ch).width, mid = s + w / 2;
    s += w + (o.tracking ?? 0);
    if (mid > L[L.length - 1]! || i / n >= (o.k ?? 1)) return;
    const p = pointAtLength(path, L, mid);
    c.save(); c.translate(p.x, p.y); c.rotate(p.angle);
    c.fillStyle = i / n < (o.sung ?? 1) ? (o.col ?? rgba('bone')) : (o.dim ?? rgba('bone', 0.3));
    c.fillText(ch, -w / 2, -(o.lift ?? 10));
    c.restore();
  });
  c.restore();
}

/** The arc under a sphere's limb on screen, left to right: a line riding it has its glyphs' tops toward the sphere. */
export function limbArc(v: View, c: P3, R: number, pad = 72, span = 0.36): { x: number; y: number }[] | null {
  const q = v.proj(c), e = v.proj(p3(c.x + v.r.x * R, c.y + v.r.y * R, c.z + v.r.z * R));
  if (!q || !e) return null;
  const r = Math.hypot(e.x - q.x, e.y - q.y) + pad, pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= 72; i++) { const a = Math.PI * (0.5 + span) - 2 * Math.PI * span * (i / 72); pts.push({ x: q.x + r * Math.cos(a), y: q.y + r * Math.sin(a) }); }
  return pts;
}

/** Stencilled on a surface: slammed down when the word is sung. */
export function stamp(c: C2, text: string, x: number, y: number, size: number, t: number, t0: number, o: { col?: string; rot?: number; family?: string; sub?: string } = {}) {
  if (t < t0) return;
  const slam = 1 + 0.6 * (1 - prog(t, t0, t0 + 0.12, ease.outCubic)), col = o.col ?? rgba('ochre', 0.92);
  c.save(); c.translate(x, y); c.rotate(o.rot ?? -0.03); c.scale(slam, slam);
  c.font = font(o.family ?? famOf(text, 87.5, 900), size); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = col; c.fillText(text, 0, 0);
  if (o.sub) {   // a port stamp: a frame, and a line of small type under the word
    const w = c.measureText(text).width + size * 0.7;
    c.strokeStyle = col; c.lineWidth = Math.max(2, size * 0.05); c.strokeRect(-w / 2, -size * 0.8, w, size * 1.95);
    c.font = font(F.mono(500), size * 0.26); c.fillText(o.sub, 0, size * 0.8);
  }
  c.restore();
}

/** CJK has no single-stroke font: the photon wipes the glyphs in, glowing, left to right (k 0..1). */
export function wipeText(c: C2, fx: LineBatch, t: number, text: string, x: number, y: number, size: number, k: number, o: { col?: string; glow?: string; align?: 'left' | 'center' } = {}) {
  if (k <= 0) return;
  c.save(); c.font = font(famOf(text), size); c.textBaseline = 'alphabetic';
  const W = c.measureText(text).width, x0 = o.align === 'center' ? x - W / 2 : x, e = clamp(k), edge = x0 - size * 0.1 + (W + size * 0.2) * e;
  c.beginPath(); c.rect(x0 - size * 0.1, y - size * 1.2, edge - (x0 - size * 0.1), size * 1.6); c.clip();
  c.shadowColor = o.glow ?? rgba('signal', 0.9); c.shadowBlur = 8 + 30 * (1 - e);
  c.fillStyle = o.col ?? rgba('bone'); c.fillText(text, x0, y);
  c.restore();
  if (e < 1) sparkHead(fx, edge, y - size * 0.38, t, 0.9, 1.2);
}

/** Big type whose letters fly apart (k 0 whole -> 1 scattered); run k backwards and they assemble. */
export function breakText(c: C2, text: string, x: number, y: number, size: number, k: number, o: { col?: string; seed?: number; align?: 'left' | 'center'; width?: number; alpha?: number } = {}) {
  const fam = famOf(text, o.width ?? 100, 900), chars = [...text];
  c.save(); c.font = font(fam, size); c.textBaseline = 'alphabetic';
  const ws = chars.map((ch) => c.measureText(ch).width), tot = ws.reduce((a, b) => a + b, 0);
  let cx = o.align === 'center' ? x - tot / 2 : x;
  const e = ease.inOutCubic(clamp(k));
  chars.forEach((ch, i) => {
    const sd = (o.seed ?? 7) + i * 3, dx = (hash(sd, 1) - 0.5) * size * 4 * e, dy = (hash(sd, 2) - 0.7) * size * 3 * e, rot = (hash(sd, 3) - 0.5) * 2 * e;
    c.save(); c.translate(cx + ws[i]! / 2 + dx, y + dy); c.rotate(rot);
    c.globalAlpha = (o.alpha ?? 1) * (1 - 0.85 * e);
    c.fillStyle = o.col ?? rgba('bone'); c.fillText(ch, -ws[i]! / 2, 0);
    c.restore();
    cx += ws[i]!;
  });
  c.restore();
}

/** Type stretched along Archivo's width axis (62..125), e.g. REDSHIFT stretched by (1 + z). */
export function stretchText(c: C2, text: string, x: number, y: number, size: number, stretch: number, o: { col?: string; alpha?: number } = {}) {
  const w = Math.max(62, Math.min(125, 62 * stretch)), sx = Math.max(1, (62 * stretch) / 125);
  c.save(); c.globalAlpha = o.alpha ?? 1; c.translate(x, y); c.scale(sx, 1);
  c.font = font(F.archivo(w, 900), size); c.fillStyle = o.col ?? rgba('bone'); c.fillText(text, 0, 0);
  c.restore();
}
