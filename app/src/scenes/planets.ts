// planets — lines 54–57 (Week 11: Earth, Venus, Mars and habitability).
//   "Back home, hot Venus ran away: its greenhouse could melt lead;": Venus, cloud tops → radar surface (maps: Solar
//          System Scope, from NASA Magellan / Venus Express); 464 °C at the surface (737 K, NASA fact sheet), lead
//          melts at 327 °C; a runaway greenhouse: 96.5 % CO₂, 92 bar.
//   "small Mars went cold; its magnet died, air thinned, its rivers dead.": Mars (8K map: Solar System Scope, from NASA
//          MGS/Viking); its global field died ~4 billion years ago; solar wind strips the air (MAVEN, Jakosky et al.
//          2018); camera zooms smoothly onto the exact Martian coordinates of Jezero Crater (18.38° N, 77.58° E, NW rim
//          of Isidis Planitia, NE of Syrtis Major) revealing its ancient river delta directly on Mars's curved 3D surface
//          (NASA/JPL-Caltech/MSSS/JHU-APL, PIA23239).
//   "Earth's drifting plates recycle carbon, and its oceans stay:": Earth with the plate boundaries of Bird 2003
//          (PB2002); plates carry carbon down and volcanoes return it (the carbonate–silicate cycle) — a thermostat.
//   "right distance isn't all; the rocks and air must have their say.": the Sun's habitable zone (Kopparapu et al.
//          2013, ApJ 765, 131: conservative 0.99–1.70 au): Mars lies inside it and is still dead.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { Frame, PostOverrides } from '../engine/scene';
import { LIN, rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, prog, TAU } from '../engine/util';
import { C, capTitle } from './_gd';
import { Earth, earthSpin } from './_earth';
import { LyricScene, phrasesOf, type Ph } from './_lyric';
import { lonLat, Planet } from './_planet';
import { occluded, orbCam, p3, type P3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const VP = p3(0, 0, 0), MP = p3(100, 0, 0), EP = p3(200, 0, 0), R = 1;
// Exact real geographic coordinates of Jezero Crater on Mars (NW rim of Isidis Planitia, NE of Syrtis Major)
const JEZ_LON = 77.58, JEZ_LAT = 18.38;

const PATCH_V = /* glsl */ `
in vec3 position; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const PATCH_F = /* glsl */ `
in vec2 vUv;
uniform sampler2D uTex; uniform float uA;
void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  // Soft circular-rounded vignette blends the orbital HiRISE/CRISM delta patch smoothly into Mars's 8K surface
  float edge = 1.0 - smoothstep(0.68, 0.98, max(abs(d.x), abs(d.y)) * 0.65 + length(d) * 0.42);
  vec3 raw = toLinear(texture(uTex, vUv).rgb);
  // Subtle warm Martian iron-oxide grade on outer greyscale margin while keeping the false-color clay/carbonate delta vivid
  vec3 col = mix(raw * vec3(1.12, 0.72, 0.52), raw, smoothstep(0.25, 0.6, edge));
  fragColor = vec4(col, edge * uA);
}`;

/** Curved 3D spherical surface patch pinned directly onto Mars at (JEZ_LON, JEZ_LAT) rotating with the planet. */
class JezeroPatch {
  scene = new THREE.Scene();
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  ready: Promise<void>;
  constructor() {
    const N = 24, dLon = 3.8, dLat = 2.95;
    const pos = new Float32Array((N + 1) * (N + 1) * 3);
    const uv = new Float32Array((N + 1) * (N + 1) * 2);
    const idx: number[] = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const u = i / N, v = j / N;
      const lon = JEZ_LON + (u - 0.5) * 2 * dLon;
      const lat = JEZ_LAT + (v - 0.5) * 2 * dLat;
      const q = lonLat(p3(), R * 1.0025, lon, lat, 0);
      const k = j * (N + 1) + i;
      pos[k * 3] = q.x; pos[k * 3 + 1] = q.y; pos[k * 3 + 2] = q.z;
      uv[k * 2] = u; uv[k * 2 + 1] = v;
      if (i < N && j < N) {
        const a = k, b = k + 1, c = k + N + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${PATCH_V}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${PATCH_F}`,
      uniforms: { uTex: { value: null }, uA: { value: 0 } },
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(MP.x, MP.y, MP.z);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.ready = new THREE.TextureLoader().loadAsync('/assets/real/jezero/PIA23239.jpg').then((tx) => {
      tx.anisotropy = 8; tx.colorSpace = THREE.NoColorSpace; tx.needsUpdate = true;
      this.mat.uniforms.uTex!.value = tx;
    });
  }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, spin: number, a: number) {
    if (a <= 0.01 || !this.mat.uniforms.uTex!.value) return;
    this.mesh.rotation.y = TAU * spin;
    this.mat.uniforms.uA!.value = a;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, v.cam);
  }
}

export default class Planets extends LyricScene {
  venus = new Planet('/assets/real/planets/4k_venus_atmosphere.jpg', '/assets/real/planets/8k_venus_surface.jpg', [1.0, 0.75, 0.4]);
  // Full 8K NASA MGS/Viking Mars texture stays razor-sharp during our orbital surface zoom into Jezero Crater
  mars = new Planet('/assets/real/planets/8k_mars.jpg', null, [0.9, 0.55, 0.35]);
  jezPatch = new JezeroPatch();
  earth = new Earth();
  plates: number[][][] = [];
  private _myPh: Ph[] | null = null;
  override async setup() {
    const pb = await (await fetch('/assets/real/plates/PB2002_boundaries.json')).json();
    this.plates = pb.features.map((f: { geometry: { coordinates: number[][] } }) => f.geometry.coordinates);
    await Promise.all([this.venus.ready, this.mars.ready, this.jezPatch.ready, this.earth.ready]);
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Back home, hot Venus'), ly.get('small Mars went cold'), ly.get('drifting plates recycle'), ly.get('right distance isn')]; }
  /** Split line 55 so "its rivers dead." gets its own dedicated orbital-zoom shot onto Jezero Crater (18.38°N, 77.58°E). */
  override phrases(): Ph[] {
    if (this._myPh) return this._myPh;
    const base = phrasesOf(this.lyricLines());
    const out: Ph[] = [];
    for (const p of base) {
      if (p.text.includes('rivers dead') && p.to - p.from > 4) {
        const splitIdx = p.to - 3;   // right before "its rivers dead."
        const ws = p.line.words.map((x) => x.w.trim());
        out.push({ line: p.line, from: p.from, to: splitIdx, at: p.line.words[p.from]!.start, end: p.line.words[splitIdx - 1]!.end, i: 0, text: ws.slice(p.from, splitIdx).join(' ') });
        out.push({ line: p.line, from: splitIdx, to: p.to, at: p.line.words[splitIdx]!.start, end: p.line.words[p.to - 1]!.end, i: 0, text: ws.slice(splitIdx, p.to).join(' ') });
      } else out.push(p);
    }
    out.forEach((p, i) => (p.i = i));
    return (this._myPh = out);
  }
  override big() { return ['venus', 'lead', 'mars', 'cold', 'magnet', 'rivers', 'dead', 'plates', 'carbon', 'oceans', 'distance', 'rocks', 'air']; }
  override clip(): [number, number] { return [0.004, 4000]; }
  /** Mars prograde spin calibrated so Jezero Crater (77.58°E, 18.38°N) faces sunlit front-right as we dive onto it. */
  private marsSpin(t: number) {
    const tJez = this.phrases()[4]!.at;
    // Slow rotation gently during the surface zoom so the camera tracks Jezero rock-steady
    const kHold = prog(t, tJez - 0.35, tJez + 0.15, ease.outCubic);
    return 0.614 + (t - tJez) * lerp(0.009, 0.001, kHold);
  }
  override band(i: number): [number, number, number] {
    if (i === 3) return [0.55, 0.54, 1.95];    // upper-right clear of NO GLOBAL MAGNETIC FIELD title
    if (i === 4) return [0, -0.47, 1.60];      // cleanly below Jezero Crater delta and well inside frame at full zoom
    if (i === 5) return [0.02, 0.02, 2.12];
    if (i === 7) return [0.76, 0.58, 1.85];    // top-right clear of Earth & HZ strip
    if (i === 8) return [0, -0.86, 2.7];       // very bottom below HZ strip
    return super.band(i);
  }
  shot(i: number) {
    const ph = this.phrases(), EHz = p3(EP.x, -0.68, EP.z);
    // Exact 3D surface point and outward normal of Jezero Crater on Mars for orbital dive shot (i = 4)
    const sp = this.marsSpin(ph[4]!.at + 0.5);
    const J = lonLat(MP, R, JEZ_LON, JEZ_LAT, sp);
    const nJ = p3((J.x - MP.x) / R, (J.y - MP.y) / R, (J.z - MP.z) / R);
    const hover = (alt: number, fov: number) => ({
      pos: p3(J.x + nJ.x * alt, J.y + nJ.y * alt, J.z + nJ.z * alt),
      tgt: J, roll: 0, fov,
    });
    return [
      { a: orbCam(VP, 0.3, 0.15, 4.2, 40), b: orbCam(VP, 0.45, 0.15, 3.8, 40) },
      { a: orbCam(VP, 0.6, 0.2, 3.6, 40), b: orbCam(VP, 0.7, 0.2, 3.4, 40) },
      { a: orbCam(MP, 0.42, 0.24, 4.4, 40), b: orbCam(MP, 0.48, 0.28, 3.9, 40), cut: true },
      { a: orbCam(MP, 0.48, 0.28, 3.9, 40), b: orbCam(MP, 0.52, 0.31, 3.1, 40) },
      // Smooth orbital zoom straight down onto Jezero Crater (18.38°N, 77.58°E) on Mars's surface!
      { a: hover(0.32, 38), b: hover(0.21, 36) },
      { a: orbCam(EP, 0.3, 0.35, 3.8, 40), b: orbCam(EP, 0.4, 0.35, 3.5, 40), cut: true },
      { a: orbCam(EP, 0.5, 0.25, 3.4, 40), b: orbCam(EP, 0.6, 0.25, 3.2, 40) },
      { a: orbCam(EHz, 0.6, 0.22, 5.1, 40), b: orbCam(EHz, 0.65, 0.22, 5.3, 40) },
      { a: orbCam(EHz, 0.65, 0.22, 5.3, 40), b: orbCam(EHz, 0.7, 0.22, 5.5, 40) },
    ][Math.min(i, 8)]!;
  }
  override sky() { return { sky: 0.3, bg: C('ink') }; }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), r = this.ctx.renderer, lb = this.lb, sun = p3(1, 0.32, 0.85);
    if (t < ph[2]!.at) this.venus.draw(r, out, v, VP, R, sun, { spin: -t * 0.004, mix: prog(t, ph[0]!.line.words[2]!.start, ph[0]!.end, ease.inOutSine) });
    else if (t < ph[5]!.at) {
      const sp = this.marsSpin(t);
      this.mars.draw(r, out, v, MP, R, sun, { spin: sp });
      // Seamless 3D surface Jezero delta patch fades in right on Mars's curved surface as we zoom down onto (18.38°N, 77.58°E)
      const kJez = prog(t, ph[4]!.at - 0.15, ph[4]!.at + 0.45, ease.outCubic);
      this.jezPatch.draw(r, out, v, sp, kJez);
      // Old dipole magnetic field fades on "died"
      const wDied = ph[3]!.line.words.find((w) => w.w.toLowerCase().includes('died')) ?? ph[3]!.line.words[6]!;
      const kf = 1 - prog(t, wDied.start, wDied.end + 0.55);
      if (kf > 0) for (let k = 0; k < 10; k++) {
        const ph0 = (k / 10) * TAU, L = 2.2 + (k % 3) * 0.6;
        let prev: P3 | null = null;
        for (let j = 0; j <= 40; j++) {
          const th = 0.25 + (j / 40) * (Math.PI - 0.5), rr = L * Math.sin(th) ** 2;
          const P = p3(MP.x + rr * Math.sin(th) * Math.cos(ph0), MP.y + rr * Math.cos(th), MP.z + rr * Math.sin(th) * Math.sin(ph0));
          if (prev && !occluded(v, P, MP, R)) lb.seg(prev.x, prev.y, prev.z, P.x, P.y, P.z, 1.6, LIN.ice[0] * 0.8, LIN.ice[1] * 0.8, LIN.ice[2] * 0.8, kf);
          prev = P;
        }
      }
      // Solar wind stripping Mars's thin air during ph[3] (fades out cleanly before orbital surface zoom)
      const ka = prog(t, ph[3]!.at, ph[3]!.end) * (1 - prog(t, ph[4]!.at - 0.2, ph[4]!.at + 0.15));
      if (ka > 0) for (let k = 0; k < 60; k++) {
        const a = (k / 60) * TAU, u = (t * 0.5 + k * 0.137) % 1, rr = 1.05 + u * 4, s = p3(MP.x - rr * 0.8 - u * 2, MP.y + Math.sin(a) * (1 + u), MP.z + Math.cos(a) * (1 + u));
        if (!occluded(v, s, MP, R)) lb.seg(s.x, s.y, s.z, s.x - 0.25, s.y, s.z, 2, LIN.ember[0] * 0.8, LIN.ember[1] * 0.7, LIN.ember[2] * 0.5, ka * (1 - u));
      }
    } else {
      this.earth.draw(r, out, v, t, EP, R, sun, { tilt: 0 });
      const kp = prog(t, ph[5]!.at, ph[5]!.at + 1.0) * (1 - prog(t, ph[7]!.at - 0.2, ph[7]!.at)), sp = earthSpin(t);
      if (kp > 0) {
        for (const line of this.plates) {
          let prev: P3 | null = null;
          for (const [lo, la] of line) {
            const p = lonLat(EP, R * 1.004, lo!, la!, sp);
            if (prev && !occluded(v, p, EP, R * 0.99) && Math.abs(p.x - prev.x) + Math.abs(p.z - prev.z) < 0.5) lb.seg(prev.x, prev.y, prev.z, p.x, p.y, p.z, 2.2, LIN.signal[0] * 1.4, LIN.signal[1] * 1.2, LIN.signal[2] * 1.0, kp);
            prev = p;
          }
        }
        const arcs: [number, number][] = [[-71, -22], [141, 38], [-124, 44], [110, -8], [-90, 14], [168, -16]];
        for (let idx = 0; idx < arcs.length; idx++) {
          const [lo, la] = arcs[idx]!, base = lonLat(EP, R * 1.005, lo, la, sp);
          if (occluded(v, base, EP, R * 0.99)) continue;
          const n = p3((base.x - EP.x) / R, (base.y - EP.y) / R, (base.z - EP.z) / R);
          const u = ((t - ph[5]!.at) * 0.75 + idx * 0.23) % 1;
          const h0 = 0.01 + u * 0.16, h1 = h0 + 0.06;
          lb.seg(base.x + n.x * h0, base.y + n.y * h0, base.z + n.z * h0, base.x + n.x * h1, base.y + n.y * h1, base.z + n.z * h1, 3.2, LIN.ember[0] * 1.6, LIN.ember[1] * 1.2, LIN.ember[2] * 0.6, kp * Math.sin(Math.PI * u));
          const s0 = lonLat(EP, R * 1.015, lo - 4 * (1 - u), la, sp), s1 = lonLat(EP, R * 1.004, lo - 1 * (1 - u), la, sp);
          lb.seg(s0.x, s0.y, s0.z, s1.x, s1.y, s1.z, 2.6, LIN.ice[0] * 1.4, LIN.ice[1] * 1.5, LIN.ice[2] * 1.6, kp * Math.sin(Math.PI * u));
        }
      }
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    const cap = (big: string, small: string, k: number, col = 'bone', y = 250) => {
      if (k > 0.02) {
        c.save(); c.globalAlpha = k * 0.68;
        const sg = c.createLinearGradient(110, 0, 920, 0);
        sg.addColorStop(0, 'rgba(6,6,10,0.82)'); sg.addColorStop(0.72, 'rgba(6,6,10,0.48)'); sg.addColorStop(1, 'rgba(6,6,10,0)');
        c.fillStyle = sg; c.fillRect(110, y - 54, 810, 108); c.restore();
      }
      capTitle(c, big, small, k, col as PaletteKey, y, 56);
    };
    cap('VENUS · 464 °C', 'SURFACE UNDER THE CLOUDS (RADAR) · 96.5 % CO₂ · 92 BAR', prog(t, ph[0]!.at + 0.2, ph[0]!.at + 0.6) * (1 - prog(t, ph[2]!.at - 0.2, ph[2]!.at)), 'signal');
    cap('LEAD MELTS AT 327 °C', 'A RUNAWAY GREENHOUSE', prog(t, ph[1]!.at + 0.2, ph[1]!.at + 0.6) * (1 - prog(t, ph[2]!.at - 0.2, ph[2]!.at)), 'bone', 360);
    cap('MARS · −63 °C ON AVERAGE', 'HALF EARTH\'S SIZE · ITS CORE COOLED', prog(t, ph[2]!.at + 0.2, ph[2]!.at + 0.6) * (1 - prog(t, ph[3]!.at - 0.2, ph[3]!.at)), 'ice');
    const k3 = prog(t, ph[3]!.at + 0.15, ph[3]!.at + 0.45) * (1 - prog(t, ph[4]!.at - 0.15, ph[4]!.at + 0.15));
    cap('NO GLOBAL MAGNETIC FIELD', 'DYNAMO STOPPED ~4 BILLION YEARS AGO · SOLAR WIND STRIPS THE AIR (MAVEN)', k3, 'ice');
    // Target lock reticle on exact geographic coordinates of Jezero Crater (18.38°N, 77.58°E) during late ph[3] -> dive ph[4]
    if (t >= ph[3]!.at + 0.4 && t < ph[5]!.at) {
      const sp = this.marsSpin(t), qJ = v.proj(lonLat(MP, R * 1.003, JEZ_LON, JEZ_LAT, sp));
      const kLock = prog(t, ph[3]!.at + 0.55, ph[3]!.at + 0.95) * (1 - prog(t, ph[4]!.at + 0.2, ph[4]!.at + 0.55));
      if (qJ && kLock > 0.02) {
        c.save(); c.globalAlpha = kLock;
        c.strokeStyle = rgba('signal', 0.95); c.lineWidth = 2.4;
        c.beginPath(); c.arc(qJ.x, qJ.y, 18, 0, TAU); c.stroke();
        c.beginPath(); c.moveTo(qJ.x + 14, qJ.y - 14); c.lineTo(qJ.x + 76, qJ.y - 52); c.lineTo(qJ.x + 110, qJ.y - 52); c.stroke();
        mono(c, 'JEZERO CRATER · 18.4°N, 77.6°E', qJ.x + 118, qJ.y - 47, { col: rgba('signal'), size: 15, keep: true });
        c.restore();
      }
      const kJez = prog(t, ph[4]!.at + 0.18, ph[4]!.at + 0.55) * (1 - prog(t, ph[5]!.at - 0.15, ph[5]!.at));
      if (kJez > 0.02) {
        cap('JEZERO CRATER · 18.4°N, 77.6°E', 'ANCIENT MARTIAN RIVER DELTA · NW RIM OF ISIDIS PLANITIA', kJez, 'ember', 238);
        mono(c, 'NASA/JPL-CALTECH/MSSS/JHU-APL (PIA23239) · MAPPED TO TRUE MARTIAN COORDINATES', 1778, 1040, { col: rgba('bone', 0.72 * kJez), size: 13, keep: true, align: 'right' });
      }
    }
    const k5 = prog(t, ph[5]!.at + 0.2, ph[5]!.at + 0.6) * (1 - prog(t, ph[6]!.at - 0.1, ph[6]!.at + 0.2));
    cap('PLATE TECTONICS', 'SUBDUCTION PULLS CARBON DOWN · VOLCANOES RETURN CO₂ · PB2002 (BIRD 2003)', k5, 'signal');
    if (k5 > 0) mono(c, 'BLUE: C SUBDUCTED DOWN   ·   AMBER: VOLCANIC CO₂ OUTGASSING', 144, 318, { col: rgba('bone', 0.78 * k5), size: 14, keep: true });
    cap('OCEANS FOR ~4 BILLION YEARS', 'LIQUID WATER ON THE SURFACE', prog(t, ph[6]!.at + 0.2, ph[6]!.at + 0.6) * (1 - prog(t, ph[7]!.at - 0.2, ph[7]!.at)), 'ice');
    // the habitable zone (cleanly below the lifted 3D Earth)
    const kz = prog(t, ph[7]!.at - 0.2, ph[7]!.at + 0.4);
    if (kz > 0) {
      const X = (au: number) => 240 + ((au - 0.5) / 1.5) * 1440, y = 755;
      c.save(); c.globalAlpha = kz; c.fillStyle = 'rgba(8,8,10,0.86)'; c.fillRect(160, 625, 1600, 265);
      c.strokeStyle = rgba('bone', 0.25); c.lineWidth = 1; c.strokeRect(160, 625, 1600, 265);
      c.fillStyle = 'rgba(90,170,110,0.45)'; c.fillRect(X(0.99), y - 62, X(1.7) - X(0.99), 124);
      c.font = font(F.archivo(87.5, 800), 25); c.fillStyle = rgba('bone'); c.fillText('HABITABLE ZONE (WATER COULD BE LIQUID)', X(0.99) + 10, y - 74);
      for (const [n, au, col, rr] of [['VENUS', 0.723, 'signal', 15], ['EARTH', 1.0, 'ice', 16], ['MARS', 1.524, 'ember', 10]] as const) {
        c.fillStyle = rgba(col); c.beginPath(); c.arc(X(au), y, rr, 0, TAU); c.fill(); c.fillStyle = rgba('bone'); c.fillText(n, X(au) - 40, y + 52);
      }
      c.fillText('DISTANCE FROM THE SUN (au) →', X(1.5) - 120, y + 106);
      const km = prog(t, ph[8]!.at, ph[8]!.at + 0.4);
      c.globalAlpha = kz * km; c.font = font(F.archivo(100, 900), 22); c.fillStyle = rgba('ember');
      c.fillText('MARS: IN THE ZONE,', X(1.7) + 18, y - 16); c.fillText('TOO SMALL TO HOLD', X(1.7) + 18, y + 14); c.fillText('THICK AIR & LIQUID WATER', X(1.7) + 18, y + 44);
      c.restore();
      mono(c, 'KOPPARAPU ET AL. 2013 · CONSERVATIVE ZONE 0.99–1.70 au', 1778, 1040, { col: rgba('bone', 0.6 * kz), size: 13, keep: true, align: 'right' });
    }
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.5, grain: 0.03, vignette: 0.42 }; }
}
