// Deterministic GPU N-body particle cloud renderer for NBS1 trajectories (AGAMA + Nbody-new).
// Uses cubic Hermite interpolation in the vertex shader between bracketing snapshots (pos + vel),
// giving exact curved orbits at 60 fps and under adaptive motion-blur sub-frames.
// Additive blending with depthTest=false avoids adaptive per-tile depth-mask artifacts (lesson 11d).
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { SCALE } from '../engine/gl';
import { clamp } from '../engine/util';
import type { P3, View } from './_world';

const VERT = /* glsl */ `
in vec3 aPos0, aVel0, aPos1, aVel1;
in float aType, aSeed;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uU, uDt, uSize, uScale, uHaloAlpha, uMode, uTime;
out float vType, vSeed, vR, vSpeed;
void main() {
  float u = uU, u2 = u * u, u3 = u2 * u;
  float h00 = 2.0 * u3 - 3.0 * u2 + 1.0;
  float h10 = u3 - 2.0 * u2 + u;
  float h01 = -2.0 * u3 + 3.0 * u2;
  float h11 = u3 - u2;
  // Hermite interpolation in simulation kpc (aVel in km/s, uDt in kpc/(km/s))
  vec3 pSim = h00 * aPos0 + (h10 * uDt) * aVel0 + h01 * aPos1 + (h11 * uDt) * aVel1;
  // Map simulation (x, y, z) [z = NGP up] -> Three.js world (x, z_sim, -y_sim) so +y is NGP up
  vec3 pW = vec3(pSim.x, pSim.z, -pSim.y);
  vType = aType;
  vSeed = aSeed;
  vR = length(pSim.xy);
  vSpeed = length(mix(aVel0, aVel1, u));
  vec4 mv = viewMatrix * modelMatrix * vec4(pW, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.5);
  float typeSz = aType < 1.5 ? 1.85 : (aType > 3.5 ? 1.35 : (aType > 2.5 ? 1.25 : 1.1));
  float twinkle = 0.8 + 0.4 * aSeed;
  gl_PointSize = clamp((uSize * 2.55 * typeSz * twinkle * uScale) / dist, 2.8 * uScale, 44.0 * uScale);
  if (aType < 1.5 && uHaloAlpha <= 0.001) gl_PointSize = 0.0;
}`;

const FRAG = /* glsl */ `
in float vType, vSeed, vR, vSpeed;
uniform float uI, uHaloAlpha, uMode, uObBoost;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float soft = exp(-r2 * 2.7) * (1.0 - r2);
  float core = exp(-r2 * 10.5);
  vec3 col = C_BONE;
  float alpha = uI * 2.15;
  if (vType < 1.5) {
    // Dark matter halo particle (translucent indigo-violet)
    col = mix(vec3(0.12, 0.22, 0.72), vec3(0.32, 0.46, 1.0), vSeed);
    alpha *= uHaloAlpha * 0.52 * soft;
  } else if (uMode < 0.5) {
    // Mode 0: natural Milky Way (warm golden bulge/bar, bone disc, OB blue outer arms)
    float bulgeMix = smoothstep(5.8, 0.8, vR) * (vType > 2.5 ? 1.0 : 0.75);
    vec3 warm = mix(vec3(1.0, 0.74, 0.36), vec3(1.0, 0.48, 0.18), vSeed * 0.45);
    vec3 disc = mix(C_BONE, vec3(0.42, 0.75, 1.0), smoothstep(3.5, 11.5, vR) * uObBoost * step(0.56, vSeed));
    col = mix(disc, warm, bulgeMix);
    alpha *= (0.48 * soft + 0.72 * core);
  } else if (uMode < 1.5) {
    // Mode 1: near-IR red light (Wegg & Gerhard peanut/X bulge)
    col = mix(vec3(1.0, 0.28, 0.07), vec3(1.0, 0.72, 0.32), smoothstep(6.5, 0.5, vR) * 0.8 + vSeed * 0.2);
    alpha *= (0.58 * soft + 0.68 * core);
  } else if (uMode < 2.5) {
    // Mode 2: Sgr infall & dynamical friction (disc=bone/gold, satellite=bright signal/ember)
    if (vType > 3.5) {
      col = mix(C_SIGNAL, C_EMBER, vSeed);
      alpha *= (0.85 * soft + 1.25 * core);
    } else {
      col = mix(C_BONE, vec3(1.0, 0.78, 0.44), smoothstep(5.0, 1.0, vR) * 0.6);
      alpha *= (0.46 * soft + 0.65 * core);
    }
  } else {
    // Mode 3: MW vs M31 merger (MW=warm gold/bone, M31=cool ice/blue)
    if (vType > 3.5) {
      col = mix(vec3(0.45, 0.78, 1.0), C_ICE, vSeed * 0.6 + smoothstep(8.0, 1.0, vR) * 0.4);
    } else {
      col = mix(vec3(1.0, 0.74, 0.34), C_BONE, vSeed * 0.5);
    }
    alpha *= (0.62 * soft + 0.85 * core);
  }
  fragColor = vec4(col * alpha, 1.0);
}`;

export interface Nbs1Data {
  nFrames: number;
  nPart: number;
  posMax: number;
  velMax: number;
  tStart: number;
  tEnd: number;
  ptype: Uint8Array;
  times: Float32Array;
  frames: Int16Array; // nFrames * nPart * 6
}

const simCache = new Map<string, Promise<Nbs1Data>>();

export function loadNbs1(url: string): Promise<Nbs1Data> {
  let p = simCache.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`Failed to load ${url}: ${r.status}`);
      const buf = await r.arrayBuffer();
      const dv = new DataView(buf);
      const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
      if (magic !== 'NBS1') throw new Error(`Bad NBS1 magic in ${url}: ${magic}`);
      const nFrames = dv.getUint32(4, true);
      const nPart = dv.getUint32(8, true);
      const posMax = dv.getFloat32(12, true);
      const velMax = dv.getFloat32(16, true);
      const tStart = dv.getFloat32(20, true);
      const tEnd = dv.getFloat32(24, true);
      let off = 32;
      const ptype = new Uint8Array(buf, off, nPart);
      off += nPart + ((-nPart) & 3);
      const times = new Float32Array(buf, off, nFrames);
      off += nFrames * 4;
      const frames = new Int16Array(buf, off, nFrames * nPart * 6);
      return { nFrames, nPart, posMax, velMax, tStart, tEnd, ptype, times, frames };
    });
    simCache.set(url, p);
  }
  return p;
}

export class NBodyCloud {
  scene = new THREE.Scene();
  points: THREE.Points | null = null;
  mat: THREE.RawShaderMaterial;
  data: Nbs1Data | null = null;
  ready: Promise<void>;
  private lastK0 = -1;
  private p0!: Float32Array;
  private v0!: Float32Array;
  private p1!: Float32Array;
  private v1!: Float32Array;
  private geo!: THREE.BufferGeometry;

  constructor(url: string) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: {
        uU: { value: 0 }, uDt: { value: 0.04 }, uSize: { value: 58 }, uScale: { value: SCALE },
        uI: { value: 0.45 }, uHaloAlpha: { value: 0 }, uMode: { value: 0 }, uObBoost: { value: 0.5 }, uTime: { value: 0 },
      },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.ready = loadNbs1(url).then((d) => {
      this.data = d;
      const n = d.nPart;
      this.p0 = new Float32Array(n * 3);
      this.v0 = new Float32Array(n * 3);
      this.p1 = new Float32Array(n * 3);
      this.v1 = new Float32Array(n * 3);
      const types = new Float32Array(n);
      const seeds = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        types[i] = d.ptype[i]!;
        seeds[i] = ((Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1 + 1) % 1;
      }
      this.geo = new THREE.BufferGeometry();
      // Dummy `position` attribute satisfies Three.js bounding / draw count
      this.geo.setAttribute('position', new THREE.BufferAttribute(this.p0, 3));
      this.geo.setAttribute('aPos0', new THREE.BufferAttribute(this.p0, 3));
      this.geo.setAttribute('aVel0', new THREE.BufferAttribute(this.v0, 3));
      this.geo.setAttribute('aPos1', new THREE.BufferAttribute(this.p1, 3));
      this.geo.setAttribute('aVel1', new THREE.BufferAttribute(this.v1, 3));
      this.geo.setAttribute('aType', new THREE.BufferAttribute(types, 1));
      this.geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      this.points = new THREE.Points(this.geo, this.mat);
      this.points.frustumCulled = false;
      this.scene.add(this.points);
    });
  }

  private uploadPair(k0: number) {
    const d = this.data!;
    const k1 = Math.min(k0 + 1, d.nFrames - 1);
    const n = d.nPart, sp = d.posMax / 32767, sv = d.velMax / 32767;
    const o0 = k0 * n * 6, o1 = k1 * n * 6, fr = d.frames;
    for (let i = 0; i < n; i++) {
      const a = o0 + i * 6, b = o1 + i * 6, j = i * 3;
      this.p0[j] = fr[a]! * sp; this.p0[j + 1] = fr[a + 1]! * sp; this.p0[j + 2] = fr[a + 2]! * sp;
      this.v0[j] = fr[a + 3]! * sv; this.v0[j + 1] = fr[a + 4]! * sv; this.v0[j + 2] = fr[a + 5]! * sv;
      this.p1[j] = fr[b]! * sp; this.p1[j + 1] = fr[b + 1]! * sp; this.p1[j + 2] = fr[b + 2]! * sp;
      this.v1[j] = fr[b + 3]! * sv; this.v1[j + 1] = fr[b + 4]! * sv; this.v1[j + 2] = fr[b + 5]! * sv;
    }
    (this.geo.getAttribute('aPos0') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aVel0') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aPos1') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aVel1') as THREE.BufferAttribute).needsUpdate = true;
    this.lastK0 = k0;
  }

  /** Sample one particle's exact Hermite-interpolated 3D world position (y = NGP up). */
  particleAt(simGyr: number, idx: number, center: P3 = { x: 0, y: 0, z: 0 }, scale = 1, yaw = 0): P3 {
    const d = this.data;
    if (!d || idx < 0 || idx >= d.nPart) return center;
    const t = clamp(simGyr, d.tStart, d.tEnd);
    const span = Math.max(d.tEnd - d.tStart, 1e-6);
    const fIdx = ((t - d.tStart) / span) * (d.nFrames - 1);
    const k0 = Math.min(d.nFrames - 2, Math.max(0, Math.floor(fIdx)));
    const k1 = k0 + 1;
    const u = clamp(fIdx - k0, 0, 1);
    const dt = (d.times[k1]! - d.times[k0]!) / 0.977792;
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const sp = d.posMax / 32767, sv = d.velMax / 32767;
    const a = (k0 * d.nPart + idx) * 6, b = (k1 * d.nPart + idx) * 6, fr = d.frames;
    const sx = h00 * fr[a]! * sp + h10 * dt * fr[a + 3]! * sv + h01 * fr[b]! * sp + h11 * dt * fr[b + 3]! * sv;
    const sy = h00 * fr[a + 1]! * sp + h10 * dt * fr[a + 4]! * sv + h01 * fr[b + 1]! * sp + h11 * dt * fr[b + 4]! * sv;
    const sz = h00 * fr[a + 2]! * sp + h10 * dt * fr[a + 5]! * sv + h01 * fr[b + 2]! * sp + h11 * dt * fr[b + 5]! * sv;
    // Map sim (sx, sy, sz) -> Three.js (wx, wy, wz) = (sx, sz, -sy), then yaw + scale + translate
    const wx = sx * scale, wy = sz * scale, wz = -sy * scale;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: center.x + wx * c + wz * s, y: center.y + wy, z: center.z - wx * s + wz * c };
  }

  /** Render the N-body cloud at simulation time `simGyr` (Gyr). */
  draw(
    renderer: THREE.WebGLRenderer,
    out: THREE.WebGLRenderTarget,
    view: View,
    simGyr: number,
    o: { center?: P3; scale?: number; yaw?: number; tilt?: number; I?: number; size?: number; halo?: number; mode?: number; ob?: number } = {},
  ) {
    const d = this.data;
    if (!d || !this.points || (o.I ?? 0.45) <= 0.001) return;
    // Density-invariant brightness & point-size normalization relative to 14k baseline
    const densityRatio = 14000 / Math.max(d.nPart, 10000);
    const sizeNorm = Math.pow(densityRatio, 0.18);
    const alphaNorm = Math.pow(densityRatio, 0.62);
    const t = clamp(simGyr, d.tStart, d.tEnd);
    const span = Math.max(d.tEnd - d.tStart, 1e-6);
    const fIdx = ((t - d.tStart) / span) * (d.nFrames - 1);
    const k0 = Math.min(d.nFrames - 2, Math.max(0, Math.floor(fIdx)));
    if (k0 !== this.lastK0) this.uploadPair(k0);
    const u = clamp(fIdx - k0, 0, 1);
    const dt = (d.times[k0 + 1]! - d.times[k0]!) / 0.977792;
    const c = o.center ?? { x: 0, y: 0, z: 0 };
    const sc = o.scale ?? 1;
    this.scene.position.set(c.x, c.y, c.z);
    this.scene.scale.set(sc, sc, sc);
    this.scene.rotation.set(o.tilt ?? 0, o.yaw ?? 0, 0);
    this.scene.updateMatrixWorld(true);
    const m = this.mat.uniforms;
    m.uU!.value = u;
    m.uDt!.value = dt;
    m.uI!.value = (o.I ?? 0.45) * alphaNorm;
    m.uSize!.value = (o.size ?? 58) * sizeNorm;
    m.uHaloAlpha!.value = o.halo ?? 0;
    m.uMode!.value = o.mode ?? 0;
    m.uObBoost!.value = o.ob ?? 0.5;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
}
