// WORLD B: an AI clip (Google Flow, Omni 1.2 Flash; docs/DESIGN.md §5) shown full frame, with the sung line in the
// plates' own karaoke band (_gd.ts sing). Port of Hold the Line's clip.ts.
// Frames come from public/ai/<clip>/ (tools/ai_frames.ps1). prepare() decodes the frames a render needs, so the export
// stays frame-exact; render() only uploads one. The clip is spread over its entry's window (first frame at start,
// last at end), nearest frame (the clip's own cadence, like film), never blended.
//   params: clip   folder name in public/ai/
import * as THREE from 'three';
import { Scene, type Frame, type PostOverrides } from '../engine/scene';
import { FSPass, Layer2D, W, H, FW, FH, BAND_Y, PORTRAIT } from '../engine/gl';
import { activeLine, sing } from './_gd';

interface Meta { n: number; fps: number; w: number; h: number }

const FRAG = /* glsl */ `
uniform sampler2D tex; uniform vec2 fit; uniform float have;
uniform vec4 band;   // portrait (z = 1): x = frame / band height, y = the band's bottom in frame uv, w = cover-fit width
void main() {
  vec2 bu = vUv;                              // the layout's uv (in portrait, the band's)
  if (band.z > 0.5) bu.y = (vUv.y - band.y) * band.x;
  vec2 uv = (bu - 0.5) * fit + 0.5;           // cover-fit: crop the clip to 16:9
  vec3 c;
  if (band.z > 0.5 && (bu.y < 0.0 || bu.y > 1.0)) {
    // portrait, above and below the band: the clip cover-fitted to the whole frame, blurred and dimmed
    vec2 ci = vec2((vUv.x - 0.5) * band.w + 0.5, 1.0 - vUv.y);
    c = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.39996, r = 0.035 * sqrt((float(i) + 0.5) / 16.0);
      c += textureLod(tex, ci + r * vec2(cos(a), sin(a) * 1.7778), 4.0).rgb;
    }
    c *= 0.38 / 16.0;
  } else c = texture(tex, vec2(uv.x, 1.0 - uv.y)).rgb;   // ImageBitmap frames are not flipped on upload
  fragColor = vec4(mix(C_INK, C_INK + c * (1.0 - C_INK), have), 1.0);   // the clip's black lifts to the plates' ink
}`;

const CACHE = new Map<string, ImageBitmap>();
const PINNED = new Set<string>();
const CACHE_MAX = 24;

function cacheGet(k: string) {
  const b = CACHE.get(k);
  if (b) { CACHE.delete(k); CACHE.set(k, b); }                   // most recently used last
  return b;
}

function cachePut(k: string, b: ImageBitmap) {
  CACHE.set(k, b);
  for (const old of CACHE.keys()) {
    if (CACHE.size <= CACHE_MAX) break;
    if (old === k || PINNED.has(old)) continue;
    CACHE.get(old)!.close();
    CACHE.delete(old);
  }
}

export default class Clip extends Scene {
  private meta!: Meta;
  private base = '';
  private loading = new Map<number, Promise<void>>();
  private tex = new THREE.Texture();
  private shown = -1;
  private bg!: FSPass;
  private L = new Layer2D();

  override async init() {
    this.base = `/ai/${this.ctx.params.clip}`;
    const r = await fetch(`${this.base}/meta.json`);
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw new Error(`clip ${this.ctx.params.clip}: no ${this.base}/meta.json (tools/ai_frames.ps1)`);
    this.meta = await r.json();
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.flipY = false;
    this.tex.generateMipmaps = PORTRAIT;
    this.tex.minFilter = PORTRAIT ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    const a = this.meta.w / this.meta.h, s = W / H;
    this.bg = new FSPass(FRAG, {
      tex: { value: this.tex }, fit: { value: new THREE.Vector2(a > s ? s / a : 1, a > s ? 1 : a / s) }, have: { value: 0 },
      band: { value: new THREE.Vector4(FH / H, (FH - BAND_Y - H) / FH, PORTRAIT ? 1 : 0, (FW / FH) / a) },
    });
    await this.prepare(this.ctx.start, this.ctx.start);
  }

  /** Clip frame shown at song time t: the clip spread over the entry's window. */
  private frameAt(t: number) {
    const k = (t - this.ctx.start) / (this.ctx.end - this.ctx.start);
    return Math.min(this.meta.n - 1, Math.max(0, Math.round(k * (this.meta.n - 1))));
  }

  private key(i: number) { return `${this.base}/${i}`; }

  private load(i: number): Promise<void> {
    if (cacheGet(this.key(i))) return Promise.resolve();
    let p = this.loading.get(i);
    if (!p) {
      p = fetch(`${this.base}/f_${String(i).padStart(4, '0')}.jpg`)
        .then((r) => { if (!r.ok) throw new Error(`clip frame ${i}: HTTP ${r.status}`); return r.blob(); })
        .then((b) => createImageBitmap(b))
        .then((bmp) => cachePut(this.key(i), bmp))
        .finally(() => this.loading.delete(i));
      this.loading.set(i, p);
    }
    return p;
  }

  override async prepare(t0: number, t1: number) {
    const a = this.frameAt(t0), b = this.frameAt(t1);
    const jobs: Promise<void>[] = [];
    for (let i = a; i <= b; i++) jobs.push(this.load(i));
    await Promise.all(jobs);
  }

  render(f: Frame, out: THREE.WebGLRenderTarget): PostOverrides {
    const { renderer, comp } = this.ctx;
    let i = this.frameAt(f.t);
    if (!cacheGet(this.key(i))) {   // live preview only (the export awaits prepare): the nearest frame decoded so far
      void this.load(i);
      const mine = [...CACHE.keys()].filter((k) => k.startsWith(`${this.base}/`)).map((k) => +k.slice(this.base.length + 1));
      i = mine.sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0] ?? -1;
    }
    if (i >= 0 && i !== this.shown) {
      PINNED.delete(this.key(this.shown));
      PINNED.add(this.key(i));
      this.tex.image = CACHE.get(this.key(i))!;
      this.tex.needsUpdate = true;
      this.shown = i;
    }
    this.bg.u.have!.value = i >= 0 ? 1 : 0;
    this.bg.render(renderer, out);

    const l = activeLine(this.ctx.lyrics, f.t, this.ctx.start, this.ctx.end);
    this.L.clear();
    if (l) sing(this.L.ctx, l, f.t);
    this.L.upload();
    comp.draw(renderer, this.L.texture, out);
    return { bloom: 0.3, grain: 0.04, vignette: 0.45 };
  }

  override dispose() {
    for (const [k, b] of [...CACHE]) if (k.startsWith(`${this.base}/`)) { b.close(); CACHE.delete(k); PINNED.delete(k); }
    this.tex.dispose();
  }
}
