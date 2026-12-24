// 3D cutaway solar convection shell (0.71 R_sun -> 1.00 R_sun) driven by our real 3D Boussinesq
// Rayleigh-Benard simulation (tools/sim_convection.py -> assets/sim/convection/).
// Top face = boiling photospheric granulation; Front & Side walls = rising hot thermal plumes
// and narrow cool sinking downdrafts sharing exact 3D corners and edges.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { LineBatch } from '../engine/lines';
import { LIN } from '../engine/palette';
import { lerp } from '../engine/util';
import { p3, type P3, type View } from './_world';

const VERT = /* glsl */ `
in vec3 position; in vec2 uv; in vec3 normal;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec2 vUv; out vec3 vN;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
in vec2 vUv; in vec3 vN;
uniform sampler2D uAtlas;
uniform float uFrame, uCols, uRows, uMode, uI;
vec3 sampleFrame(float fi, vec2 uv) {
  float c = mod(fi, uCols);
  float r = floor(fi / uCols);
  // Flip row index because WebGL texture v=0 is bottom of PNG
  float rGl = (uRows - 1.0) - r;
  // Keep bilinear filtering inside this frame, including the shorter side tiles.
  vec2 grid = vec2(uCols, uRows);
  vec2 inset = 0.5 * grid / vec2(textureSize(uAtlas, 0));
  vec2 tileUv = (vec2(c, rGl) + clamp(uv, inset, 1.0 - inset)) / grid;
  return texture(uAtlas, tileUv).rgb;
}
vec3 solarRamp(float T, float w, float isTop) {
  // Physically inspired solar plasma color: deep crimson cool downdrafts -> ember -> incandescent white-gold upflows
  float v = clamp(T * (isTop > 0.5 ? 1.12 : 1.02) + (w - 0.5) * 0.42, 0.0, 1.0);
  vec3 c = mix(vec3(0.11, 0.015, 0.008), vec3(0.68, 0.14, 0.03), smoothstep(0.0, 0.34, v));
  c = mix(c, vec3(1.0, 0.48, 0.11), smoothstep(0.34, 0.65, v));
  c = mix(c, vec3(1.0, 0.84, 0.46), smoothstep(0.65, 0.86, v));
  c = mix(c, vec3(1.0, 0.98, 0.90), smoothstep(0.86, 1.0, v));
  return c * (isTop > 0.5 ? (0.42 + 1.18 * v) : (0.36 + 1.12 * v));
}
void main() {
  float f0 = floor(uFrame), f1 = min(f0 + 1.0, uCols * uRows - 1.0), fr = fract(uFrame);
  vec3 s = mix(sampleFrame(f0, vUv), sampleFrame(f1, vUv), fr);
  vec3 col = solarRamp(s.r, s.g, uMode);
  // Emphasize the boundaries of simulated plumes using the atlas gradient.
  float slope = clamp(12.0*(dFdx(s.r)-dFdy(s.r)), -0.22, 0.22);
  col *= 1.0 + slope;
  // Subtle directional shading between top photosphere and vertical cutaway walls for crisp 3D depth
  float shade = uMode > 0.5 ? 1.04 : (abs(vN.z) > 0.5 ? 0.92 : 0.78);
  // Crisp tachocline bottom rim glow on cutaway walls (vUv.y near 0 = 0.71 R_sun)
  if (uMode < 0.5) col += vec3(1.0, 0.72, 0.35) * exp(-vUv.y * 18.0) * 0.45;
  // Crisp glowing rim border where top meets cutaway walls
  float edge = max(smoothstep(0.975, 1.0, vUv.x), smoothstep(0.975, 1.0, vUv.y));
  if (uMode < 0.5) edge = max(edge, 1.0 - smoothstep(0.0, 0.025, vUv.x));
  col = mix(col * shade, vec3(1.0, 0.88, 0.68) * 1.1, edge * 0.1);
  fragColor = vec4(col * 0.66 * uI, uI);
}`;

interface ConvMeta { cols: number; rows: number; frames: number; traces: [number, number, number, number][][] }

export class ConvectionBlock {
  scene = new THREE.Scene();
  group = new THREE.Group();
  mats: THREE.RawShaderMaterial[] = [];
  meta: ConvMeta | null = null;
  ready: Promise<void>;
  readonly W = 4.6;
  readonly H = 1.85;
  readonly D = 4.6;

  constructor() {
    const mkMat = (mode: number) => new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: { uAtlas: { value: null }, uFrame: { value: 0 }, uCols: { value: 6 }, uRows: { value: 4 }, uMode: { value: mode }, uI: { value: 1 } },
      transparent: true, depthTest: true, depthWrite: true, side: THREE.DoubleSide,
    });
    const mTop = mkMat(1), mFront = mkMat(0), mSide = mkMat(0);
    this.mats = [mTop, mFront, mSide];

    // Top photosphere (y = +H/2, slightly domed to suggest solar curvature)
    const gTop = new THREE.PlaneGeometry(this.W, this.D, 32, 32);
    gTop.rotateX(-Math.PI / 2);
    const pTop = gTop.attributes.position as THREE.BufferAttribute;
    const uvTop = gTop.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pTop.count; i++) {
      const x = pTop.getX(i), z = pTop.getZ(i);
      const dome = 0.14 * (1 - (x * x + z * z) / (this.W * this.W * 0.55));
      pTop.setY(i, this.H / 2 + dome);
      // Map x in [-W/2, W/2] -> u in [0,1]; z in [+D/2 (front, y_sim=0) .. -D/2 (back, y_sim=1)] -> v in [0,1]
      uvTop.setXY(i, x / this.W + 0.5, 0.5 - z / this.D);
    }
    gTop.computeVertexNormals();
    const topM = new THREE.Mesh(gTop, mTop);

    // Front vertical cutaway wall (z = +D/2, x in [-W/2, W/2], y in [-H/2, +H/2 + dome])
    const gFront = new THREE.PlaneGeometry(this.W, this.H, 32, 12);
    const pF = gFront.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pF.count; i++) {
      const x = pF.getX(i), y = pF.getY(i), uY = y / this.H + 0.5;
      const dome = 0.14 * (1 - (x * x + (this.D / 2) ** 2) / (this.W * this.W * 0.55));
      pF.setXYZ(i, x, y + dome * uY, this.D / 2);
    }
    gFront.computeVertexNormals();
    const frontM = new THREE.Mesh(gFront, mFront);

    // Right vertical cutaway wall (x = +W/2, z from +D/2 -> -D/2 matches sim y = 0 -> 1)
    const gSide = new THREE.PlaneGeometry(this.D, this.H, 32, 12);
    gSide.rotateY(Math.PI / 2);
    const pS = gSide.attributes.position as THREE.BufferAttribute;
    const uvS = gSide.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pS.count; i++) {
      const z = pS.getZ(i), y = pS.getY(i), uY = y / this.H + 0.5;
      const dome = 0.14 * (1 - ((this.W / 2) ** 2 + z * z) / (this.W * this.W * 0.55));
      pS.setXYZ(i, this.W / 2, y + dome * uY, z);
      uvS.setXY(i, 0.5 - z / this.D, uY);
    }
    gSide.computeVertexNormals();
    const sideM = new THREE.Mesh(gSide, mSide);

    for (const m of [topM, frontM, sideM]) { m.frustumCulled = false; this.group.add(m); }
    this.scene.add(this.group);

    const ld = new THREE.TextureLoader();
    const load = (u: string) => ld.loadAsync(u).then((tx) => {
      tx.minFilter = THREE.LinearFilter; tx.magFilter = THREE.LinearFilter;
      tx.generateMipmaps = false; tx.colorSpace = THREE.NoColorSpace; tx.needsUpdate = true; return tx;
    });
    this.ready = Promise.all([
      load('/assets/sim/convection/conv_surface.png'),
      load('/assets/sim/convection/conv_front.png'),
      load('/assets/sim/convection/conv_side.png'),
      fetch('/assets/sim/convection/conv_meta.json').then((r) => r.json() as Promise<ConvMeta>),
    ]).then(([ts, tf, tside, meta]) => {
      this.meta = meta;
      mTop.uniforms.uAtlas!.value = ts;
      mFront.uniforms.uAtlas!.value = tf;
      mSide.uniforms.uAtlas!.value = tside;
      for (const m of this.mats) { m.uniforms.uCols!.value = meta.cols; m.uniforms.uRows!.value = meta.rows; }
    });
  }

  /** Map simulation normalized coordinates (sx, sy, sz) in [0,1]^3 to world point around origin `at`. */
  simToWorld(at: P3, sx: number, sy: number, sz: number): P3 {
    const x = (sx - 0.5) * this.W, z = (0.5 - sy) * this.D;
    const dome = 0.14 * (1 - (x * x + z * z) / (this.W * this.W * 0.55));
    const y = (sz - 0.5) * this.H + dome * sz;
    return p3(at.x + x, at.y + y, at.z + z);
  }

  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, at: P3, phase: number, I: number, lb?: LineBatch) {
    if (!this.meta || I <= 0.01) return;
    const fi = Math.max(0, Math.min(this.meta.frames - 1.001, phase * (this.meta.frames - 1)));
    this.group.position.set(at.x, at.y, at.z);
    for (const m of this.mats) { m.uniforms.uFrame!.value = fi; m.uniforms.uI!.value = I; }
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    renderer.render(this.scene, v.cam);

    // Draw 3D Lagrangian convective velocity streamlines over the front/side cutaway & top photosphere
    if (lb) {
      const i0 = Math.floor(fi), fr = fi - i0, i1 = Math.min(this.meta.frames - 1, i0 + 1);
      for (const tr of this.meta.traces) {
        const start = Math.max(0, i0 - 6);
        for (let k = start; k < i0; k++) {
          const a = tr[k]!, b = tr[k + 1]!;
          if (Math.abs(b[0] - a[0]) > 0.35 || Math.abs(b[1] - a[1]) > 0.35) continue;
          // Project outer rising/sinking plumes slightly proud of the visible faces for 3D legibility
          const A = this.simToWorld(at, a[0], a[1], a[2] + 0.02);
          const B = this.simToWorld(at, b[0], b[1], b[2] + 0.02);
          const up = b[3] > 0;
          const col = up ? LIN.gold : LIN.signal;
          const fade = (1 - (i0 - k) / 7) * I * (up ? 0.95 : 0.65);
          lb.seg(A.x, A.y, A.z, B.x, B.y, B.z, up ? 2.8 : 2.0, col[0] * fade, col[1] * fade, col[2] * fade, 0.85);
        }
        const a = tr[i0]!, b = tr[i1]!;
        if (Math.abs(b[0] - a[0]) < 0.35 && Math.abs(b[1] - a[1]) < 0.35) {
          const P = this.simToWorld(at, lerp(a[0], b[0], fr), lerp(a[1], b[1], fr), lerp(a[2], b[2], fr) + 0.02);
          const up = b[3] > 0, col = up ? LIN.bone : LIN.signal;
          lb.seg(P.x, P.y, P.z, P.x + 0.01, P.y + 0.01, P.z, up ? 7 : 5, col[0] * I * 1.4, col[1] * I * 1.4, col[2] * I * 1.4, 0.9);
        }
      }
    }
  }
}
