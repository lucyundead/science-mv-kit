// Static high-density 3D WebGL renderer for Shen et al. (2010, ApJL 720, L72)
// 982,889-particle Milky Way N-body model (140,000 stratified 3D stars + full-1M
// side-on boxy/peanut X-bulge logarithmic isodensity contours).
// Bar major axis is aligned along +X; model rotates clockwise viewed from +Y (NGP).
// Additive blending with depthTest=false preserves adaptive-sampling compatibility (lesson 11d).
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { SCALE } from '../engine/gl';
import type { LineBatch } from '../engine/lines';
import { C } from './_gd';
import type { P3, View } from './_world';

const VERT = /* glsl */ `
in vec3 aPos;
in float aWeight, aSeed;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uSize, uScale;
out float vW, vSeed, vR, vZ;
void main() {
  // Simulation (x_bar, y_bar, z) -> Three.js (x_bar, z, -y_bar) so +y is NGP up
  vec3 pW = vec3(aPos.x, aPos.z, -aPos.y);
  vW = aWeight;
  vSeed = aSeed;
  vR = length(aPos.xy);
  vZ = abs(aPos.z);
  vec4 mv = viewMatrix * modelMatrix * vec4(pW, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.5);
  float twinkle = 0.82 + 0.36 * aSeed;
  gl_PointSize = clamp((uSize * twinkle * uScale) / dist, 1.9 * uScale, 22.0 * uScale);
}`;

const FRAG = /* glsl */ `
in float vW, vSeed, vR, vZ;
uniform float uI, uMode;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float soft = exp(-r2 * 2.9) * (1.0 - r2);
  float core = exp(-r2 * 11.0);
  vec3 col;
  if (uMode < 0.5) {
    // Mode 0: near-IR red-gold light showcasing the Shen+10 / Wegg & Gerhard boxy/peanut X-bulge
    float inner = smoothstep(5.5, 0.4, vR);
    float xLobe = smoothstep(0.25, 1.15, vZ) * smoothstep(4.2, 1.0, vR);
    vec3 deepIR = vec3(0.86, 0.20, 0.05);
    vec3 peanutAmber = vec3(1.0, 0.54, 0.16);
    vec3 coreGold = vec3(1.0, 0.84, 0.48);
    col = mix(deepIR, peanutAmber, clamp(inner * 0.85 + xLobe * 0.45 + vSeed * 0.15, 0.0, 1.0));
    col = mix(col, coreGold, smoothstep(2.4, 0.2, vR) * smoothstep(1.1, 0.0, vZ) * 0.72);
  } else {
    // Mode 1: natural warm Milky Way bar + bone disc
    float bulgeMix = smoothstep(5.2, 0.7, vR);
    col = mix(mix(C_BONE, vec3(0.55, 0.80, 1.0), smoothstep(4.5, 11.0, vR) * step(0.65, vSeed)),
              mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.52, 0.20), vSeed * 0.4), bulgeMix);
  }
  float alpha = uI * vW * (0.34 * soft + 0.44 * core);
  fragColor = vec4(col * alpha, 1.0);
}`;

export interface Shen2010Meta {
  source: string;
  n_total: number;
  n_rendered: number;
  a2_bar: number;
  contours_sideon: { level: number; polys: [number, number][][] }[];
}

interface ShenBin {
  nPart: number;
  posMax: number;
  data: Int16Array;
}

let binPromise: Promise<ShenBin> | null = null;
let metaPromise: Promise<Shen2010Meta | null> | null = null;

function loadShenBin(): Promise<ShenBin> {
  if (!binPromise) {
    binPromise = fetch('/assets/sim/shen2010_mw.bin').then(async (r) => {
      if (!r.ok) throw new Error(`Failed to load shen2010_mw.bin: ${r.status}`);
      const buf = await r.arrayBuffer();
      const dv = new DataView(buf);
      const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
      if (magic !== 'SHN1') throw new Error(`Bad SHN1 magic: ${magic}`);
      const nPart = dv.getUint32(4, true);
      const posMax = dv.getFloat32(8, true);
      return { nPart, posMax, data: new Int16Array(buf, 20, nPart * 4) };
    });
  }
  return binPromise;
}

function loadShenMeta(): Promise<Shen2010Meta | null> {
  if (!metaPromise) {
    metaPromise = fetch('/assets/sim/shen2010_meta.json')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return metaPromise;
}

export class Shen2010Cloud {
  scene = new THREE.Scene();
  points: THREE.Points | null = null;
  mat: THREE.RawShaderMaterial;
  meta: Shen2010Meta | null = null;
  ready: Promise<void>;

  constructor() {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: {
        uSize: { value: 52 }, uScale: { value: SCALE }, uI: { value: 0.22 }, uMode: { value: 0 },
      },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.ready = Promise.all([loadShenBin(), loadShenMeta()]).then(([bin, meta]) => {
      this.meta = meta;
      const n = bin.nPart, sp = bin.posMax / 32767, sw = 1 / 32767;
      const pos = new Float32Array(n * 3);
      const w = new Float32Array(n);
      const seed = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = i * 4, j = i * 3;
        pos[j] = bin.data[a]! * sp;
        pos[j + 1] = bin.data[a + 1]! * sp;
        pos[j + 2] = bin.data[a + 2]! * sp;
        w[i] = bin.data[a + 3]! * sw;
        seed[i] = ((Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1 + 1) % 1;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aPos', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aWeight', new THREE.BufferAttribute(w, 1));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      this.points = new THREE.Points(geo, this.mat);
      this.points.frustumCulled = false;
      this.scene.add(this.points);
    });
  }

  draw(
    renderer: THREE.WebGLRenderer,
    out: THREE.WebGLRenderTarget,
    view: View,
    o: { center?: P3; scale?: number; yaw?: number; tilt?: number; I?: number; size?: number; mode?: number } = {},
  ) {
    if (!this.points || (o.I ?? 0.22) <= 0.001) return;
    const c = o.center ?? { x: 0, y: 0, z: 0 };
    const sc = o.scale ?? 1;
    this.scene.position.set(c.x, c.y, c.z);
    this.scene.scale.set(sc, sc, sc);
    this.scene.rotation.set(o.tilt ?? 0, o.yaw ?? 0, 0);
    this.scene.updateMatrixWorld(true);
    this.mat.uniforms.uI!.value = o.I ?? 0.22;
    this.mat.uniforms.uSize!.value = o.size ?? 52;
    this.mat.uniforms.uMode!.value = o.mode ?? 0;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }

  /** Draw the exact 982,889-particle side-on peanut/X isodensity contours in the bar plane. */
  drawContours(lb: LineBatch, alpha: number, o: { scale?: number; yaw?: number } = {}) {
    if (!this.meta || alpha <= 0.01) return;
    const sc = o.scale ?? 1, yaw = o.yaw ?? 0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const col = C('gold', 1.25);
    for (let li = 0; li < this.meta.contours_sideon.length; li++) {
      const grp = this.meta.contours_sideon[li]!;
      const w = 1.05 + li * 0.14;
      const a = alpha * (0.28 + li * 0.08);
      for (const poly of grp.polys) {
        const pts: P3[] = [];
        for (const [x, z] of poly) {
          const wx = x * sc, wy = z * sc;
          pts.push({ x: wx * cy, y: wy, z: -wx * sy });
        }
        if (pts.length > 2) lb.polyline(pts, w, col, a);
      }
    }
  }
}
