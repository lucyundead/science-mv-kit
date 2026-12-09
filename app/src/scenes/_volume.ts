// P3 Real-Time WebGL2 3D Volume Raymarcher (Opus 5.5 V3 Spec §2.4).
// Renders SHV1 3D density grids (Shen et al. 2010 982,889-particle Milky Way 256x256x128,
// and AGAMA 64^3 dark-matter halo) with emission + physical thin-disc dust extinction:
//   uExt = 1.0 (optical V-band: dust lane obscures bulge)
//   uExt = 0.11 (near-IR K-band, Rieke & Lebofsky 1985: dust turns transparent -> peanut/X bulge!)
// Additive blending with depthTest=false stays compatible with adaptive sampling (lesson 11d).
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { P3, View } from './_world';

const VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */ `
precision highp sampler3D;
in vec2 vUv;
uniform sampler3D uVol;
uniform mat4 uInvVP;
uniform mat4 uInvModel;
uniform vec3 uHalf;       // (hx, hz, hy) in Three.js local space: x=x_bar, y=z_sim, z=-y_bar
uniform float uVmin, uVmax, uI, uExt, uDust, uMode, uXBoost;

vec2 boxHit(vec3 ro, vec3 rd, vec3 b) {
  vec3 inv = 1.0 / (rd + sign(rd) * 1e-6);
  vec3 t0 = (-b - ro) * inv, t1 = (b - ro) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  return vec2(max(max(tmin.x, tmin.y), tmin.z), min(min(tmax.x, tmax.y), tmax.z));
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 pN = uInvVP * vec4(ndc, -1.0, 1.0); pN /= pN.w;
  vec4 pF = uInvVP * vec4(ndc,  1.0, 1.0); pF /= pF.w;
  vec3 roW = pN.xyz;
  vec3 rdW = normalize(pF.xyz - pN.xyz);
  vec3 ro = (uInvModel * vec4(roW, 1.0)).xyz;
  vec3 rd = normalize((uInvModel * vec4(rdW, 0.0)).xyz);

  vec2 hit = boxHit(ro, rd, uHalf);
  if (hit.y <= max(hit.x, 0.0)) discard;
  float tStart = max(hit.x, 0.0), tEnd = hit.y;
  const int STEPS = 88;
  float ds = (tEnd - tStart) / float(STEPS);
  // Subtle deterministic blue-noise-like jitter eliminates raymarch banding
  float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float t = tStart + ds * jit;

  vec3 emis = vec3(0.0);
  float T = 1.0;
  float rhoSum = 0.0;

  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * t;
    // Map Three.js local (x=x_bar, y=z_sim, z=-y_bar) -> Data3DTexture (u=x_bar, v=y_bar, w=z_sim)
    vec3 uvw = vec3(
      (p.x + uHalf.x) / (2.0 * uHalf.x),
      (-p.z + uHalf.z) / (2.0 * uHalf.z),
      (p.y + uHalf.y) / (2.0 * uHalf.y)
    );
    float q = texture(uVol, uvw).r;
    if (q > 0.01) {
      float R = length(vec2(p.x, p.z));
      float az = abs(p.y);
      if (uMode < 0.5) {
        // Mode 0: Optical V-band (uExt=1.0 dust lane blocks bulge) -> Near-IR K-band (uExt=0.11 peanut/X emerges!)
        float dust = uDust * exp(-R / 3.6) * exp(-az / 0.18) * smoothstep(10.5, 6.2, R);
        float dT = exp(-dust * uExt * ds);
        float qn = clamp((q - 0.16) / 0.84, 0.0, 1.0);
        // Subtle X-wing highlight in the real off-plane boxy/peanut arms (|x| ~ 1-3.5 kpc, |z| ~ 0.4-1.6 kpc)
        float xWing = 1.0 + uXBoost * smoothstep(0.32, 1.15, az) * smoothstep(4.5, 1.2, R) * smoothstep(0.4, 1.8, abs(p.x));
        float kIR = clamp((1.0 - uExt) / 0.89, 0.0, 1.0);
        vec3 optCol = mix(vec3(0.42, 0.52, 0.72), vec3(1.0, 0.88, 0.68), qn);
        vec3 irCol = qn < 0.55 ? mix(vec3(0.45, 0.07, 0.03), vec3(0.95, 0.36, 0.08), qn / 0.55)
                               : mix(vec3(0.95, 0.36, 0.08), vec3(1.0, 0.86, 0.48), (qn - 0.55) / 0.45);
        vec3 sCol = mix(optCol, irCol, kIR);
        float w = pow(qn, 2.35) * xWing * ds * 0.15;
        emis += T * sCol * w;
        rhoSum += T * w;
        T *= dT;
      } else if (uMode < 1.5) {
        // Mode 1: Natural face-on Shen2010 BRAVA Milky Way (warm golden bar + cool-bone outer disc)
        float logR = mix(uVmin, uVmax, q);
        float rho = pow(10.0, logR);
        float dust = uDust * exp(-R / 3.8) * exp(-az / 0.14) * smoothstep(10.5, 6.5, R);
        float dT = exp(-dust * uExt * ds);
        vec3 sCol = mix(vec3(0.66, 0.78, 0.96), vec3(1.0, 0.76, 0.38), smoothstep(5.2, 0.9, R));
        float w = pow(rho, 0.68) * ds * 0.095;
        emis += T * sCol * w;
        rhoSum += T * w;
        T *= dT;
      } else {
        // Mode 2: Translucent indigo AGAMA dark-matter halo volume (unit-safe normalized q!)
        float R3 = length(p);
        float edgeFade = smoothstep(uHalf.x * 0.98, uHalf.x * 0.38, R3);
        float w = pow(q, 2.5) * edgeFade * ds * 0.018;
        emis += mix(vec3(0.10, 0.18, 0.62), vec3(0.32, 0.50, 1.0), q) * w;
        rhoSum += w;
      }
      if (T < 0.015) break;
    }
    t += ds;
  }
  if (rhoSum <= 1e-5) discard;
  // Soft logarithmic HDR compression keeps core rich golden and reveals outer boxy/peanut wings cleanly
  vec3 outCol = emis / (1.0 + emis * 0.52);
  fragColor = vec4(outCol * uI, 1.0);
}`;

interface Shv1Data {
  nx: number; ny: number; nz: number;
  hx: number; hy: number; hz: number;
  vmin: number; vmax: number;
  tex: THREE.Data3DTexture;
}
const volCache = new Map<string, Promise<Shv1Data>>();
function loadShv1(url: string): Promise<Shv1Data> {
  let p = volCache.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`Failed to load ${url}: ${r.status}`);
      const buf = await r.arrayBuffer();
      const dv = new DataView(buf);
      const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
      if (magic !== 'SHV1') throw new Error(`Bad SHV1 magic in ${url}`);
      const nx = dv.getUint32(4, true), ny = dv.getUint32(8, true), nz = dv.getUint32(12, true);
      const hx = dv.getFloat32(16, true), hy = dv.getFloat32(20, true), hz = dv.getFloat32(24, true);
      const vmin = dv.getFloat32(28, true), vmax = dv.getFloat32(32, true);
      const data = new Uint8Array(buf, 36, nx * ny * nz);
      const tex = new THREE.Data3DTexture(data, nx, ny, nz);
      tex.format = THREE.RedFormat;
      tex.type = THREE.UnsignedByteType;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.unpackAlignment = 1;
      tex.needsUpdate = true;
      return { nx, ny, nz, hx, hy, hz, vmin, vmax, tex };
    });
    volCache.set(url, p);
  }
  return p;
}

export class VolumeCloud {
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  mat: THREE.RawShaderMaterial;
  data: Shv1Data | null = null;
  ready: Promise<void>;
  private m4 = new THREE.Matrix4();
  private invVP = new THREE.Matrix4();
  private invM = new THREE.Matrix4();

  constructor(url: string) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: {
        uVol: { value: null }, uInvVP: { value: this.invVP }, uInvModel: { value: this.invM },
        uHalf: { value: new THREE.Vector3(11, 4.5, 11) },
        uVmin: { value: -1.7 }, uVmax: { value: 1.64 },
        uI: { value: 1 }, uExt: { value: 0.11 }, uDust: { value: 1.1 }, uMode: { value: 0 }, uXBoost: { value: 0.5 },
      },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.ready = loadShv1(url).then((d) => {
      this.data = d;
      this.mat.uniforms.uVol!.value = d.tex;
      this.mat.uniforms.uHalf!.value.set(d.hx, d.hz, d.hy);
      this.mat.uniforms.uVmin!.value = d.vmin;
      this.mat.uniforms.uVmax!.value = d.vmax;
    });
  }

  draw(
    renderer: THREE.WebGLRenderer,
    out: THREE.WebGLRenderTarget,
    view: View,
    o: { center?: P3; scale?: number; yaw?: number; tilt?: number; I?: number; ext?: number; dust?: number; mode?: number; xBoost?: number } = {},
  ) {
    if (!this.data || (o.I ?? 1) <= 0.002) return;
    const c = o.center ?? { x: 0, y: 0, z: 0 }, sc = o.scale ?? 1;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.tilt ?? 0, o.yaw ?? 0, 0));
    this.m4.compose(new THREE.Vector3(c.x, c.y, c.z), q, new THREE.Vector3(sc, sc, sc));
    this.invM.copy(this.m4).invert();
    this.invVP.copy(view.vp).invert();
    const u = this.mat.uniforms;
    u.uI!.value = o.I ?? 1.0;
    u.uExt!.value = o.ext ?? 0.11;
    u.uDust!.value = o.dust ?? 1.15;
    u.uMode!.value = o.mode ?? 0;
    u.uXBoost!.value = o.xBoost ?? 0.55;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, this.cam);
  }
}
