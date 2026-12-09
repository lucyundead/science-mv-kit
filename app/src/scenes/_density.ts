// P1 Two-Pass Adaptive SPH Density Splatting Renderer (Opus 5.5 V3 Spec §2.2).
// Replaces raw additive white-dot point clouds with smooth publication-grade log-Sigma
// surface density + separable-blur unsharp contrast + palette LUT (zero salt-and-pepper grain).
// Supports:
//   - Dynamic NBS1 + HSM1 trajectories (Cubic Hermite pos/vel + adaptive kNN smoothing h_i)
//   - Static TNG1 (Vasiliev+21 Tango for three Sgr stream) & ZEL1 (3D Zel'dovich cosmic web)
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { FW, FH, SCALE } from '../engine/gl';
import { clamp } from '../engine/util';
import { loadNbs1, type Nbs1Data } from './_nbody';
import type { P3, View } from './_world';

const SPLAT_VERT = /* glsl */ `
in vec3 aPos0, aVel0, aPos1, aVel1;
in float aH0, aH1, aType, aAux, aSeed;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uU, uDt, uProjScale, uHScale, uMode, uStatic;
out float vType, vAux, vH, vR, vSeed;
void main() {
  vec3 pSim;
  if (uStatic > 0.5) {
    pSim = aPos0;
  } else {
    float u = uU, u2 = u * u, u3 = u2 * u;
    float h00 = 2.0*u3 - 3.0*u2 + 1.0, h10 = u3 - 2.0*u2 + u;
    float h01 = -2.0*u3 + 3.0*u2, h11 = u3 - u2;
    pSim = h00*aPos0 + (h10*uDt)*aVel0 + h01*aPos1 + (h11*uDt)*aVel1;
  }
  vec3 pW = vec3(pSim.x, pSim.z, -pSim.y);
  float h = max(mix(aH0, aH1, uStatic > 0.5 ? 0.0 : uU) * uHScale, 0.14);
  vType = aType; vAux = aAux; vH = h; vR = length(pSim.xy); vSeed = aSeed;
  vec4 mv = viewMatrix * modelMatrix * vec4(pW, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.6);
  // Scale world smoothing radius h by model scale (extract from modelMatrix col 0)
  float mSc = length(vec3(modelMatrix[0].xyz));
  float px = (1.55 * h * mSc * uProjScale) / dist;
  gl_PointSize = clamp(px, 2.0, 72.0);
  // In halo-only wake mode (uMode == 2), drop disc or keep clean channel separation
}`;

const SPLAT_FRAG = /* glsl */ `
in float vType, vAux, vH, vR, vSeed;
uniform float uMode, uHaloW;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float q = length(d);
  if (q > 1.0) discard;
  // Normalized 2D cubic spline SPH kernel (compact support, C2 smooth): S ≈ 0.45 * Sigma (particles / kpc^2)
  float w = (q < 0.5) ? (1.0 - 6.0*q*q + 6.0*q*q*q) : 2.0 * pow(1.0 - q, 3.0);
  float invArea = 1.0 / (vH * vH + 0.06);
  float s = w * invArea;
  vec4 outC = vec4(0.0);
  if (uMode < 1.5) {
    // Mode 0 (natural log Sigma) & Mode 1 (DeltaSigma/Sigma0 spiral contrast):
    if (vType < 1.5) {
      outC.b = s * uHaloW;
    } else {
      outC.r = s;
      // Outer/young spiral arm tint channel
      outC.g = s * smoothstep(3.2, 10.5, vR) * (0.45 + 0.55 * vSeed);
    }
  } else if (uMode < 2.5) {
    // Mode 2: Chandrasekhar dynamical friction wake (R=sat, G=disc, B=dark halo overdensity!)
    if (vType > 3.5) outC.r = s * 1.4;
    else if (vType < 1.5) outC.b = s * 1.8;
    else outC.g = s;
  } else if (uMode < 3.5) {
    // Mode 3: MW (R, warm gold) vs M31 (G, cool ice) two-channel merger
    if (vType > 3.5) outC.g = s;
    else if (vType > 1.5) outC.r = s;
  } else if (uMode < 4.5) {
    // Mode 4: Vasiliev+21 Tango for three Sgr stream (aAux = Lambda/360, aSeed = |Tstrip|/3.2)
    float isLead = step(0.0, vAux);
    float isCore = smoothstep(0.12, 0.0, vSeed);
    outC.r = s * mix(isLead, 1.0, isCore);
    outC.g = s * (1.0 - isLead) * (1.0 - isCore);
    outC.b = s * isCore * 1.6;
  } else {
    // Mode 5: Zel'dovich cosmic web filaments
    outC.r = s;
  }
  outC.a = 1.0;
  fragColor = outC;
}`;

const BLUR_VERT = /* glsl */ `
in vec3 position; in vec2 uv; out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BLUR_FRAG = /* glsl */ `
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  // Broad 9-tap separable Gaussian blur (~28 px screen-space) so unsharp & DeltaSigma/Sigma0 isolate macro spiral arms!
  const float w[5] = float[5](0.20416, 0.18017, 0.12383, 0.06628, 0.02763);
  vec4 acc = texture(uTex, vUv) * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = uDir * float(i) * 3.8;
    acc += (texture(uTex, vUv + off) + texture(uTex, vUv - off)) * w[i];
  }
  fragColor = acc;
}`;

const RESOLVE_FRAG = /* glsl */ `
in vec2 vUv;
uniform sampler2D uSig, uBlur;
uniform float uI, uMode, uLogMin, uLogMax, uUnsharp, uHaloI;

vec3 galLut(float t) {
  // Palette LUT: ink -> deep violet-brown -> dust -> ember -> gold -> bone
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.015, 0.018, 0.045);
  vec3 c1 = vec3(0.14, 0.07, 0.16);
  vec3 c2 = vec3(0.56, 0.19, 0.07);
  vec3 c3 = vec3(0.96, 0.56, 0.16);
  vec3 c4 = vec3(1.00, 0.85, 0.52);
  vec3 c5 = vec3(0.99, 0.96, 0.90);
  if (t < 0.22) return mix(c0, c1, t / 0.22);
  if (t < 0.48) return mix(c1, c2, (t - 0.22) / 0.26);
  if (t < 0.72) return mix(c2, c3, (t - 0.48) / 0.24);
  if (t < 0.90) return mix(c3, c4, (t - 0.72) / 0.18);
  return mix(c4, c5, (t - 0.90) / 0.10);
}

void main() {
  vec4 S = max(texture(uSig, vUv), vec4(0.0));
  vec4 Sb = max(texture(uBlur, vUv), vec4(0.0));
  vec3 col = vec3(0.0);
  float invSpan = 1.0 / max(uLogMax - uLogMin, 0.2);

  if (uMode < 0.5) {
    // Mode 0: Natural log-Sigma galaxy + smooth dark halo fog + unsharp spiral/bar boost
    float s = S.r, sb = Sb.r;
    if (s > 1e-6) {
      float lx = (log(s + 1e-6) / 2.302585 - uLogMin) * invSpan;
      float us = (log(s + 1e-3) - log(sb + 1e-3)) / 2.302585;
      float x = clamp(lx + uUnsharp * us, 0.0, 1.0);
      float mask = smoothstep(0.0, 0.16, lx);
      vec3 base = galLut(x);
      float young = clamp(S.g / max(s, 1e-5), 0.0, 1.0);
      base = mix(base, vec3(0.45, 0.76, 1.05), young * 0.42 * smoothstep(0.15, 0.72, x) * (1.0 - smoothstep(0.75, 0.98, x)));
      col += base * mask * (0.14 + 0.86 * pow(x, 1.25));
    }
    if (S.b > 1e-6 && uHaloI > 0.001) {
      float lh = clamp((log(S.b + 1e-6) / 2.302585 - (uLogMin - 1.2)) * invSpan, 0.0, 1.0);
      col += vec3(0.16, 0.28, 0.78) * pow(lh, 1.4) * uHaloI * 0.52;
    }
  } else if (uMode < 1.5) {
    // Mode 1: Diverging DeltaSigma / Sigma0 spiral contrast (Sellwood & Carlberg 2014!)
    float s = S.r, sb = Sb.r;
    float env = smoothstep(uLogMin, uLogMin + 1.0, log(sb + 1e-6) / 2.302585);
    float delta = clamp((s - sb) / max(sb + 0.05, 0.05), -0.75, 0.85);
    vec3 neg = vec3(0.18, 0.48, 0.92);
    vec3 pos = vec3(1.00, 0.64, 0.20);
    vec3 hot = vec3(1.00, 0.92, 0.72);
    vec3 dCol = delta >= 0.0 ? mix(pos, hot, clamp(delta * 1.15, 0.0, 1.0)) : neg;
    float amp = pow(abs(delta), 0.78) * env;
    col = vec3(0.05, 0.06, 0.10) * env + dCol * amp * 1.65;
  } else if (uMode < 2.5) {
    // Mode 2: Chandrasekhar Halo Wake DeltaSigma (indigo-cyan wake + ember satellite + muted disc)
    float h = S.b, hb = Sb.b;
    float hEnv = smoothstep(uLogMin - 0.6, uLogMin + 0.5, log(h + 1e-6) / 2.302585);
    float hOver = clamp((h - hb * 0.90) / max(hb + 0.08, 0.08), 0.0, 1.5);
    float hBase = clamp((log(h + 1e-6) / 2.302585 - (uLogMin - 0.3)) / 1.6, 0.0, 1.0);
    col += mix(vec3(0.08, 0.16, 0.55), vec3(0.32, 0.82, 1.05), clamp(hOver * 1.1, 0.0, 1.0)) * (0.18 * pow(hBase, 1.4) + 0.95 * pow(hOver, 0.9)) * hEnv;
    if (S.g > 1e-6) {
      float ld = clamp((log(S.g + 1e-6) / 2.302585 - (uLogMin + 0.3)) * invSpan, 0.0, 1.0);
      col += mix(vec3(0.32, 0.25, 0.20), vec3(0.96, 0.84, 0.66), ld) * smoothstep(0.04, 0.24, ld) * 0.68;
    }
    if (S.r > 1e-6) {
      float ls = clamp((log(S.r + 1e-6) / 2.302585 - (uLogMin + 0.1)) * invSpan, 0.0, 1.0);
      col += mix(vec3(1.0, 0.36, 0.08), vec3(1.0, 0.90, 0.56), ls) * smoothstep(0.02, 0.20, ls) * 1.35;
    }
  } else if (uMode < 3.5) {
    // Mode 3: Dual-channel MW (warm gold) vs M31 (cool ice) merger with zero white blowout!
    if (S.r > 1e-6) {
      float l1 = clamp((log(S.r + 1e-6) / 2.302585 - uLogMin) * invSpan, 0.0, 1.0);
      float us1 = (log(S.r + 1e-3) - log(Sb.r + 1e-3)) / 2.302585;
      float x1 = clamp(l1 + uUnsharp * us1, 0.0, 1.0);
      col += mix(vec3(0.58, 0.22, 0.06), vec3(1.0, 0.86, 0.50), x1) * smoothstep(0.0, 0.16, l1) * (0.22 + 0.88 * x1);
    }
    if (S.g > 1e-6) {
      float l2 = clamp((log(S.g + 1e-6) / 2.302585 - uLogMin) * invSpan, 0.0, 1.0);
      float us2 = (log(S.g + 1e-3) - log(Sb.g + 1e-3)) / 2.302585;
      float x2 = clamp(l2 + uUnsharp * us2, 0.0, 1.0);
      col += mix(vec3(0.12, 0.32, 0.68), vec3(0.72, 0.94, 1.0), x2) * smoothstep(0.0, 0.16, l2) * (0.22 + 0.88 * x2);
    }
  } else if (uMode < 4.5) {
    // Mode 4: Vasiliev+21 Tango for three Sgr stream (leading = warm gold/signal, trailing = cool ice, core = ember)
    if (S.r > 1e-6) {
      float l1 = clamp((log(S.r + 1e-6) / 2.302585 - uLogMin) * invSpan, 0.0, 1.0);
      col += mix(vec3(0.88, 0.36, 0.10), vec3(1.0, 0.84, 0.42), l1) * smoothstep(0.0, 0.14, l1) * 1.25;
    }
    if (S.g > 1e-6) {
      float l2 = clamp((log(S.g + 1e-6) / 2.302585 - uLogMin) * invSpan, 0.0, 1.0);
      col += mix(vec3(0.20, 0.48, 0.90), vec3(0.72, 0.94, 1.0), l2) * smoothstep(0.0, 0.14, l2) * 1.20;
    }
    if (S.b > 1e-6) {
      float l3 = clamp((log(S.b + 1e-6) / 2.302585 - (uLogMin + 0.2)) * invSpan, 0.0, 1.0);
      col += vec3(1.0, 0.72, 0.32) * smoothstep(0.0, 0.22, l3) * 1.35;
    }
  } else {
    // Mode 5: Zel'dovich cosmic web filaments (deep indigo -> ice -> silver-gold nodes)
    if (S.r > 1e-6) {
      float l = clamp((log(S.r + 1e-6) / 2.302585 - uLogMin) * invSpan, 0.0, 1.0);
      float us = (log(S.r + 1e-3) - log(Sb.r + 1e-3)) / 2.302585;
      float x = clamp(l + uUnsharp * us, 0.0, 1.0);
      vec3 web = x < 0.55 ? mix(vec3(0.10, 0.18, 0.48), vec3(0.38, 0.68, 1.0), x / 0.55)
                          : mix(vec3(0.38, 0.68, 1.0), vec3(1.0, 0.90, 0.68), (x - 0.55) / 0.45);
      col = web * smoothstep(0.0, 0.14, l) * (0.24 + 0.92 * x);
    }
  }
  fragColor = vec4(col * uI, 1.0);
}`;


interface HsmlData { nFrames: number; nPart: number; hMin: number; hMax: number; raw: Uint8Array; }
const hsmlCache = new Map<string, Promise<HsmlData | null>>();
function loadHsml(url: string): Promise<HsmlData | null> {
  let p = hsmlCache.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) return null;
      const buf = await r.arrayBuffer();
      const dv = new DataView(buf);
      const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
      if (magic !== 'HSM1') return null;
      const nFrames = dv.getUint32(4, true), nPart = dv.getUint32(8, true);
      const hMin = dv.getFloat32(12, true), hMax = dv.getFloat32(16, true);
      return { nFrames, nPart, hMin, hMax, raw: new Uint8Array(buf, 20, nFrames * nPart) };
    }).catch(() => null);
    hsmlCache.set(url, p);
  }
  return p;
}

// Shared half-res RGBA16F splat + separable blur pipeline (reused across all DensityCloud instances!)
interface SplatPipe {
  rtSig: THREE.WebGLRenderTarget;
  rtTmp: THREE.WebGLRenderTarget;
  rtBlur: THREE.WebGLRenderTarget;
  quadScene: THREE.Scene;
  quadCam: THREE.OrthographicCamera;
  quadMesh: THREE.Mesh;
  blurMat: THREE.RawShaderMaterial;
  resMat: THREE.RawShaderMaterial;
  w: number; h: number;
}
let PIPE: SplatPipe | null = null;
function getPipe(): SplatPipe {
  const w = Math.max(2, Math.ceil((FW * SCALE) / 2));
  const h = Math.max(2, Math.ceil((FH * SCALE) / 2));
  if (PIPE && PIPE.w === w && PIPE.h === h) return PIPE;
  const mk = () => new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false,
  });
  const rtSig = mk(), rtTmp = mk(), rtBlur = mk();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadScene = new THREE.Scene();
  const geo = new THREE.PlaneGeometry(2, 2);
  const blurMat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: `precision highp float;\n${BLUR_VERT}`,
    fragmentShader: `precision highp float;\nout vec4 fragColor;\n${BLUR_FRAG}`,
    uniforms: { uTex: { value: null }, uDir: { value: new THREE.Vector2(1 / w, 0) } },
    depthTest: false, depthWrite: false,
  });
  const resMat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: `precision highp float;\n${BLUR_VERT}`,
    fragmentShader: `precision highp float;\nout vec4 fragColor;\n${GLSL_COMMON}\n${RESOLVE_FRAG}`,
    uniforms: {
      uSig: { value: rtSig.texture }, uBlur: { value: rtBlur.texture },
      uI: { value: 1 }, uMode: { value: 0 }, uLogMin: { value: -1.8 }, uLogMax: { value: 1.8 },
      uUnsharp: { value: 0.35 }, uHaloI: { value: 0 },
    },
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const quadMesh = new THREE.Mesh(geo, blurMat);
  quadMesh.frustumCulled = false;
  quadScene.add(quadMesh);
  PIPE = { rtSig, rtTmp, rtBlur, quadScene, quadCam, quadMesh, blurMat, resMat, w, h };
  return PIPE;
}

export interface DensityOpts {
  center?: P3; scale?: number; yaw?: number; tilt?: number;
  I?: number; mode?: number; hScale?: number; halo?: number;
  logMin?: number; logMax?: number; unsharp?: number;
}

function runResolve(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, splatScene: THREE.Scene, view: View, o: DensityOpts) {
  const p = getPipe();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  // Pass 1: Splat onto half-res RGBA16F
  renderer.setRenderTarget(p.rtSig);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, false, false);
  renderer.render(splatScene, view.cam);
  // Pass 1b: Separable blur (horizontal then vertical)
  p.quadMesh.material = p.blurMat;
  p.blurMat.uniforms.uTex!.value = p.rtSig.texture;
  p.blurMat.uniforms.uDir!.value.set(1 / p.w, 0);
  renderer.setRenderTarget(p.rtTmp);
  renderer.render(p.quadScene, p.quadCam);
  p.blurMat.uniforms.uTex!.value = p.rtTmp.texture;
  p.blurMat.uniforms.uDir!.value.set(0, 1 / p.h);
  renderer.setRenderTarget(p.rtBlur);
  renderer.render(p.quadScene, p.quadCam);
  // Pass 2: Full-screen log-Sigma + unsharp + LUT resolve additively into scene HDR out
  p.quadMesh.material = p.resMat;
  const ru = p.resMat.uniforms;
  ru.uI!.value = o.I ?? 1.0;
  ru.uMode!.value = o.mode ?? 0;
  ru.uLogMin!.value = o.logMin ?? -1.5;
  ru.uLogMax!.value = o.logMax ?? 2.2;
  ru.uUnsharp!.value = o.unsharp ?? 0.42;
  ru.uHaloI!.value = o.halo ?? 0;
  renderer.setRenderTarget(out);
  renderer.render(p.quadScene, p.quadCam);
  renderer.setClearColor(prevClear, prevAlpha);
}

/** Dynamic NBS1 + HSM1 smooth SPH density cloud (Cubic Hermite trajectories). */
export class DensityCloud {
  scene = new THREE.Scene();
  points: THREE.Points | null = null;
  mat: THREE.RawShaderMaterial;
  data: Nbs1Data | null = null;
  hsml: HsmlData | null = null;
  ready: Promise<void>;
  private lastK0 = -1;
  private p0!: Float32Array; private v0!: Float32Array;
  private p1!: Float32Array; private v1!: Float32Array;
  private h0!: Float32Array; private h1!: Float32Array;
  private geo!: THREE.BufferGeometry;

  constructor(url: string) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${SPLAT_VERT}`,
      fragmentShader: `precision highp float;\nout vec4 fragColor;\n${SPLAT_FRAG}`,
      uniforms: {
        uU: { value: 0 }, uDt: { value: 0.04 }, uProjScale: { value: 800 },
        uHScale: { value: 1.0 }, uMode: { value: 0 }, uStatic: { value: 0 }, uHaloW: { value: 0 },
      },
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    const hUrl = url.replace(/\.bin$/, '.hsml');
    this.ready = Promise.all([loadNbs1(url), loadHsml(hUrl)]).then(([d, hm]) => {
      this.data = d; this.hsml = hm;
      const n = d.nPart;
      this.p0 = new Float32Array(n * 3); this.v0 = new Float32Array(n * 3);
      this.p1 = new Float32Array(n * 3); this.v1 = new Float32Array(n * 3);
      this.h0 = new Float32Array(n); this.h1 = new Float32Array(n);
      const types = new Float32Array(n), aux = new Float32Array(n), seeds = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        types[i] = d.ptype[i]!;
        seeds[i] = ((Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1 + 1) % 1;
      }
      this.geo = new THREE.BufferGeometry();
      this.geo.setAttribute('position', new THREE.BufferAttribute(this.p0, 3));
      this.geo.setAttribute('aPos0', new THREE.BufferAttribute(this.p0, 3));
      this.geo.setAttribute('aVel0', new THREE.BufferAttribute(this.v0, 3));
      this.geo.setAttribute('aPos1', new THREE.BufferAttribute(this.p1, 3));
      this.geo.setAttribute('aVel1', new THREE.BufferAttribute(this.v1, 3));
      this.geo.setAttribute('aH0', new THREE.BufferAttribute(this.h0, 1));
      this.geo.setAttribute('aH1', new THREE.BufferAttribute(this.h1, 1));
      this.geo.setAttribute('aType', new THREE.BufferAttribute(types, 1));
      this.geo.setAttribute('aAux', new THREE.BufferAttribute(aux, 1));
      this.geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      this.points = new THREE.Points(this.geo, this.mat);
      this.points.frustumCulled = false;
      this.scene.add(this.points);
    });
  }

  private uploadPair(k0: number) {
    const d = this.data!, hm = this.hsml;
    const k1 = Math.min(k0 + 1, d.nFrames - 1);
    const n = d.nPart, sp = d.posMax / 32767, sv = d.velMax / 32767;
    const o0 = k0 * n * 6, o1 = k1 * n * 6, fr = d.frames;
    const lMin = hm ? Math.log(hm.hMin) : 0, lSpan = hm ? Math.log(hm.hMax) - lMin : 1;
    const ho0 = k0 * n, ho1 = k1 * n;
    for (let i = 0; i < n; i++) {
      const a = o0 + i * 6, b = o1 + i * 6, j = i * 3;
      this.p0[j] = fr[a]! * sp; this.p0[j + 1] = fr[a + 1]! * sp; this.p0[j + 2] = fr[a + 2]! * sp;
      this.v0[j] = fr[a + 3]! * sv; this.v0[j + 1] = fr[a + 4]! * sv; this.v0[j + 2] = fr[a + 5]! * sv;
      this.p1[j] = fr[b]! * sp; this.p1[j + 1] = fr[b + 1]! * sp; this.p1[j + 2] = fr[b + 2]! * sp;
      this.v1[j] = fr[b + 3]! * sv; this.v1[j + 1] = fr[b + 4]! * sv; this.v1[j + 2] = fr[b + 5]! * sv;
      this.h0[i] = hm ? Math.exp(lMin + (hm.raw[ho0 + i]! / 255) * lSpan) : 0.7;
      this.h1[i] = hm ? Math.exp(lMin + (hm.raw[ho1 + i]! / 255) * lSpan) : 0.7;
    }
    for (const k of ['aPos0', 'aVel0', 'aPos1', 'aVel1', 'aH0', 'aH1']) {
      (this.geo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
    }
    this.lastK0 = k0;
  }

  particleAt(simGyr: number, idx: number, center: P3 = { x: 0, y: 0, z: 0 }, scale = 1, yaw = 0): P3 {
    const d = this.data;
    if (!d || idx < 0 || idx >= d.nPart) return center;
    const t = clamp(simGyr, d.tStart, d.tEnd);
    const fIdx = ((t - d.tStart) / Math.max(d.tEnd - d.tStart, 1e-6)) * (d.nFrames - 1);
    const k0 = Math.min(d.nFrames - 2, Math.max(0, Math.floor(fIdx))), k1 = k0 + 1;
    const u = clamp(fIdx - k0, 0, 1), dt = (d.times[k1]! - d.times[k0]!) / 0.977792;
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const sp = d.posMax / 32767, sv = d.velMax / 32767;
    const a = (k0 * d.nPart + idx) * 6, b = (k1 * d.nPart + idx) * 6, fr = d.frames;
    const sx = h00 * fr[a]! * sp + h10 * dt * fr[a + 3]! * sv + h01 * fr[b]! * sp + h11 * dt * fr[b + 3]! * sv;
    const sy = h00 * fr[a + 1]! * sp + h10 * dt * fr[a + 4]! * sv + h01 * fr[b + 1]! * sp + h11 * dt * fr[b + 4]! * sv;
    const sz = h00 * fr[a + 2]! * sp + h10 * dt * fr[a + 5]! * sv + h01 * fr[b + 2]! * sp + h11 * dt * fr[b + 5]! * sv;
    const wx = sx * scale, wy = sz * scale, wz = -sy * scale;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: center.x + wx * c + wz * s, y: center.y + wy, z: center.z - wx * s + wz * c };
  }

  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, simGyr: number, o: DensityOpts = {}) {
    const d = this.data;
    if (!d || !this.points || (o.I ?? 1) <= 0.002) return;
    const t = clamp(simGyr, d.tStart, d.tEnd);
    const fIdx = ((t - d.tStart) / Math.max(d.tEnd - d.tStart, 1e-6)) * (d.nFrames - 1);
    const k0 = Math.min(d.nFrames - 2, Math.max(0, Math.floor(fIdx)));
    if (k0 !== this.lastK0) this.uploadPair(k0);
    const p = getPipe();
    const c = o.center ?? { x: 0, y: 0, z: 0 }, sc = o.scale ?? 1;
    this.scene.position.set(c.x, c.y, c.z);
    this.scene.scale.set(sc, sc, sc);
    this.scene.rotation.set(o.tilt ?? 0, o.yaw ?? 0, 0);
    this.scene.updateMatrixWorld(true);
    const u = this.mat.uniforms;
    u.uU!.value = clamp(fIdx - k0, 0, 1);
    u.uDt!.value = (d.times[k0 + 1]! - d.times[k0]!) / 0.977792;
    u.uProjScale!.value = (0.5 * p.h) / Math.tan((view.cam.fov * Math.PI) / 360);
    u.uHScale!.value = o.hScale ?? 1.0;
    u.uMode!.value = o.mode ?? 0;
    u.uHaloW!.value = o.halo ?? 0;
    runResolve(renderer, out, this.scene, view, o);
  }
}

/** Static smooth SPH density cloud for TNG1 (Tango for three Sgr stream) & ZEL1 (Zel'dovich cosmic web). */
export class StaticDensityCloud {
  scene = new THREE.Scene();
  points: THREE.Points | null = null;
  mat: THREE.RawShaderMaterial;
  ready: Promise<void>;

  constructor(url: string, kind: 'TNG1' | 'ZEL1') {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${SPLAT_VERT}`,
      fragmentShader: `precision highp float;\nout vec4 fragColor;\n${SPLAT_FRAG}`,
      uniforms: {
        uU: { value: 0 }, uDt: { value: 0 }, uProjScale: { value: 800 },
        uHScale: { value: 1.0 }, uMode: { value: kind === 'TNG1' ? 4 : 5 }, uStatic: { value: 1 }, uHaloW: { value: 0 },
      },
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.ready = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`Failed ${url}`);
      const buf = await r.arrayBuffer();
      const dv = new DataView(buf);
      const n = dv.getUint32(4, true), posMax = dv.getFloat32(8, true), hMax = dv.getFloat32(12, true);
      const stride = kind === 'TNG1' ? 6 : 4;
      const raw = new Int16Array(buf, 20, n * stride);
      const pos = new Float32Array(n * 3), z3 = new Float32Array(n * 3);
      const h = new Float32Array(n), types = new Float32Array(n), aux = new Float32Array(n), seeds = new Float32Array(n);
      const sp = posMax / 32767, sh = hMax / 32767;
      for (let i = 0; i < n; i++) {
        const a = i * stride, j = i * 3;
        pos[j] = raw[a]! * sp; pos[j + 1] = raw[a + 1]! * sp; pos[j + 2] = raw[a + 2]! * sp;
        types[i] = 2;
        if (kind === 'TNG1') {
          seeds[i] = Math.abs(raw[a + 3]! / 32767); // |Tstrip|/3.2
          aux[i] = raw[a + 4]! / 32767;             // Lambda/360 (sign = leading vs trailing)
          h[i] = Math.max(0.25, raw[a + 5]! * sh);
        } else {
          h[i] = Math.max(0.25, raw[a + 3]! * sh);
          seeds[i] = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aPos0', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aVel0', new THREE.BufferAttribute(z3, 3));
      geo.setAttribute('aPos1', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aVel1', new THREE.BufferAttribute(z3, 3));
      geo.setAttribute('aH0', new THREE.BufferAttribute(h, 1));
      geo.setAttribute('aH1', new THREE.BufferAttribute(h, 1));
      geo.setAttribute('aType', new THREE.BufferAttribute(types, 1));
      geo.setAttribute('aAux', new THREE.BufferAttribute(aux, 1));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      this.points = new THREE.Points(geo, this.mat);
      this.points.frustumCulled = false;
      this.scene.add(this.points);
    });
  }

  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, o: DensityOpts = {}) {
    if (!this.points || (o.I ?? 1) <= 0.002) return;
    const p = getPipe();
    const c = o.center ?? { x: 0, y: 0, z: 0 }, sc = o.scale ?? 1;
    this.scene.position.set(c.x, c.y, c.z);
    this.scene.scale.set(sc, sc, sc);
    this.scene.rotation.set(o.tilt ?? 0, o.yaw ?? 0, 0);
    this.scene.updateMatrixWorld(true);
    this.mat.uniforms.uProjScale!.value = (0.5 * p.h) / Math.tan((view.cam.fov * Math.PI) / 360);
    this.mat.uniforms.uHScale!.value = o.hScale ?? 1.0;
    if (o.mode !== undefined) this.mat.uniforms.uMode!.value = o.mode;
    runResolve(renderer, out, this.scene, view, o);
  }
}
