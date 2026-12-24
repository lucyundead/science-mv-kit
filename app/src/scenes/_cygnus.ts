// Cygnus X-1 volumetric 3D structures for hook2.ts (NASA Chandra / ESA / Wikipedia Cygnus X-1 geometry):
//   1. Bipolar relativistic synchrotron jets perpendicular to the equatorial accretion disc (+y / -y)
//   2. True 3D dual-shell volumetric tube for the prograde Coriolis-deflected accretion stream flowing
//      smoothly out of HDE 226868's Roche lobe and wrapping tangentially into the outer accretion disc rim
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { lerp, TAU } from '../engine/util';
import { p3, type P3, type View } from './_world';

const JET_V = /* glsl */ `
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
out vec3 vN, vV; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const JET_F = /* glsl */ `
in vec3 vN, vV; in vec2 vUv;
uniform float uT, uI, uMode;
void main() {
  float u = vUv.y, ang = vUv.x * 6.2831853;
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), uMode > 0.5 ? 2.1 : 1.25);
  float base = smoothstep(0.0, 0.08, u), tip = 1.0 - smoothstep(0.22, 1.0, u);
  float helix = 0.60 + 0.40 * sin(ang * 2.0 - u * 14.0 + uT * 4.8);
  float flow = 0.60 + 0.55 * fbm(vec3(cos(ang) * 1.8, sin(ang) * 1.8, u * 9.0 - uT * 4.0), 3);
  if (uMode > 0.5) {
    float val = edge * base * pow(1.0 - u, 1.8) * (0.5 + 0.5 * flow) * (0.75 + 0.25 * helix);
    vec3 col = mix(vec3(0.55, 0.80, 1.0), vec3(0.35, 0.48, 0.95), u) * val * 0.34;
    fragColor = vec4(col * uI, 1.0);
  } else {
    float kPh = fract(u * 3.4 - uT * 1.1);
    float knot = exp(-pow(abs(kPh - 0.5) / 0.11, 2.0)) * smoothstep(0.08, 0.25, u);
    float spine = pow(edge, 1.9) * (0.46 + 0.94 * helix * flow);
    vec3 col = mix(vec3(0.95, 0.97, 1.0), vec3(0.52, 0.82, 1.0), smoothstep(0.0, 0.55, u));
    col = (col * spine * 0.76 + vec3(0.85, 0.94, 1.0) * knot * edge * 1.05) * base * tip;
    fragColor = vec4(col * uI, 1.0);
  }
}`;

const STREAM_V = /* glsl */ `
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
out vec3 vN, vV; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const STREAM_F = /* glsl */ `
in vec3 vN, vV; in vec2 vUv;
uniform float uT, uI, uMode;
void main() {
  // vUv.x: 0 inside supergiant Roche lobe -> 1 smoothly blending tangentially into outer accretion disc; vUv.y: azimuth 0..1
  float u = vUv.x, ang = vUv.y * 6.2831853;
  // View-normal Fresnel feathering: silky soft volumetric silhouette from every 3D angle (no hard ribbon creases!)
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float radial = pow(ndv, uMode > 0.5 ? 2.6 : 1.75);
  // Smooth laminar streamlines advected strictly along the flow (u) with subtle gentle shear wisps
  vec3 flowP = vec3(cos(ang) * 0.9, sin(ang) * 0.9, u * 3.0 - uT * 1.45);
  float wisp1 = smoothstep(-0.35, 0.65, fbm(flowP, 3));
  float wisp2 = 0.5 + 0.5 * sin(ang * 2.0 + u * 6.0 - uT * 2.2);
  float filament = fbm(flowP*vec3(6.,6.,1.8)+wisp1, 3);
  float laminar = mix(0.52, 1.19, wisp1 * 0.72 + wisp2 * 0.28) * (1.+0.36*filament);
  // Seamless Roche-lobe departure (u=0) and seamless tangential blend into orange accretion disc (u=1)
  float ends = smoothstep(0.0, 0.28, u) * (1.0 - smoothstep(0.68, 1.0, u));
  float startSoft = mix(0.45, 1.0, smoothstep(0.0, 0.38, u));
  // Subtle elongated shear-heating band where stream joins outer disc (translucent, never clips white)
  float shear = exp(-pow(abs(u - 0.78) / 0.18, 2.0)) * pow(ndv, 2.2) * (uMode > 0.5 ? 0.08 : 0.18);
  // Smooth thermal ramp: O-supergiant sapphire-cyan -> pale blue-white -> warm golden-amber disc blend
  vec3 cBlue = vec3(0.32, 0.68, 1.0);
  vec3 cMid = vec3(0.76, 0.88, 1.0);
  vec3 cWarm = vec3(0.96, 0.48, 0.14);
  vec3 col = mix(cBlue, cMid, smoothstep(0.10, 0.54, u));
  col = mix(col, cWarm, smoothstep(0.48, 0.90, u));
  float gain = uMode > 0.5 ? 0.18 : 0.46;
  vec3 outC = (col * radial * laminar * ends * startSoft * gain * (0.78 + 0.45 * u) + vec3(1.0, 0.64, 0.28) * shear) * uI;
  fragColor = vec4(outC, 1.0);
}`;

function mkCone(r0: number, r1: number, y0: number, y1: number, pwr: number, sg: number) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 32, 40, true);
  const pos = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getY(i) + 0.5, r = r0 + (r1 - r0) * Math.pow(u, pwr);
    pos.setXYZ(i, pos.getX(i) * r, sg * (y0 + (y1 - y0) * u), pos.getZ(i) * r);
    uv.setY(i, u);
  }
  g.computeVertexNormals();
  return g;
}

/** Smooth ballistic prograde Coriolis-deflected accretion stream from companion `cp` into disc around moving `bh`. */
export function streamPoint(bh: P3, cp: P3, rStar: number, rDisc: number, u: number): P3 {
  const dx = cp.x - bh.x, dz = cp.z - bh.z;
  const a0 = Math.atan2(dz, dx), d0 = Math.hypot(dx, dz);
  const r0 = Math.max(rDisc + 0.5, d0 - rStar * 0.88);
  // Smooth S-curve radial plunge + prograde Coriolis wrap (+a matching disc tg = (-z,0,x)) entering disc tangentially
  const s = u * u * (3 - 2 * u);
  const r = lerp(r0, rDisc, 0.68 * u + 0.32 * s);
  const da = 1.06 * Math.pow(u, 1.85);
  const a = a0 + da;
  return p3(bh.x + r * Math.cos(a), bh.y, bh.z + r * Math.sin(a));
}

function mkStreamGeo(segU: number, segV: number) {
  const count = (segU + 1) * (segV + 1);
  const pos = new Float32Array(count * 3);
  const norm = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const idx: number[] = [];
  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    for (let j = 0; j <= segV; j++) {
      const k = i * (segV + 1) + j;
      uv[k * 2] = u; uv[k * 2 + 1] = j / segV;
      if (i < segU && j < segV) {
        const a = k, b = k + 1, c = k + (segV + 1), d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export class CygnusX1FX {
  scene = new THREE.Scene();
  bhBall: THREE.Mesh;
  jetGroup = new THREE.Group();
  coreMat: THREE.RawShaderMaterial;
  sheathMat: THREE.RawShaderMaterial;
  streamCoreMat: THREE.RawShaderMaterial;
  streamHaloMat: THREE.RawShaderMaterial;
  streamCore: THREE.Mesh;
  streamHalo: THREE.Mesh;
  private segU = 64;
  private segV = 20;

  constructor() {
    this.bhBall = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshBasicMaterial({ colorWrite: false }));
    this.bhBall.renderOrder = 0;
    const mkMat = (vsh: string, fsh: string, mode: number) => new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${vsh}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${fsh}`,
      uniforms: { uT: { value: 0 }, uI: { value: 1 }, uMode: { value: mode } },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.coreMat = mkMat(JET_V, JET_F, 0);
    this.sheathMat = mkMat(JET_V, JET_F, 1);
    for (const sg of [1, -1]) {
      const core = new THREE.Mesh(mkCone(0.11, 0.44, 0.78, 22.0, 0.72, sg), this.coreMat);
      const sheath = new THREE.Mesh(mkCone(0.30, 1.50, 0.65, 20.0, 1.05, sg), this.sheathMat);
      core.renderOrder = 2; sheath.renderOrder = 1;
      core.frustumCulled = sheath.frustumCulled = false;
      this.jetGroup.add(sheath, core);
    }

    this.streamCoreMat = mkMat(STREAM_V, STREAM_F, 0);
    this.streamHaloMat = mkMat(STREAM_V, STREAM_F, 1);
    this.streamHalo = new THREE.Mesh(mkStreamGeo(this.segU, this.segV), this.streamHaloMat);
    this.streamCore = new THREE.Mesh(mkStreamGeo(this.segU, this.segV), this.streamCoreMat);
    this.streamHalo.frustumCulled = this.streamCore.frustumCulled = false;
    this.streamHalo.renderOrder = 3;
    this.streamCore.renderOrder = 4;

    this.bhBall.frustumCulled = false;
    this.scene.add(this.bhBall, this.jetGroup, this.streamHalo, this.streamCore);
  }

  private updateTube(mesh: THREE.Mesh, bh: P3, cp: P3, rStar: number, rDisc: number, scale: number) {
    const N = this.segU, M = this.segV;
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const norm = mesh.geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const P = streamPoint(bh, cp, rStar, rDisc, u);
      const A = streamPoint(bh, cp, rStar, rDisc, Math.max(0, u - 0.015));
      const B = streamPoint(bh, cp, rStar, rDisc, Math.min(1, u + 0.015));
      const tx = B.x - A.x, tz = B.z - A.z, tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl, nz = tx / tl;
      // Wide Roche-lobe funnel out of HDE 226868 -> pinched silky nozzle -> horizontally flared thin ribbon merging into disc
      const funnel = 1.15 * Math.pow(1 - u, 2.6);
      const discSpread = 0.42 * Math.pow(u, 2.2);
      const rx = (0.34 + funnel + discSpread) * scale;
      const ry = (0.30 + funnel * 0.85 - 0.14 * Math.pow(u, 1.6)) * scale;
      for (let j = 0; j <= M; j++) {
        const ang = (j / M) * TAU, ca = Math.cos(ang), sa = Math.sin(ang);
        const k = i * (M + 1) + j;
        pos.setXYZ(k, P.x + nx * ca * rx, P.y + sa * ry, P.z + nz * ca * rx);
        // True smooth analytical outward ellipse normal (avoids seam artifacts at j = 0 / M)
        const nEx = ca / rx, nEy = sa / ry, nL = Math.hypot(nEx, nEy) || 1;
        norm.setXYZ(k, nx * (nEx / nL), nEy / nL, nz * (nEx / nL));
      }
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
  }

  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, t: number, bh: P3, rb: number, cp: P3, rStar: number, rDisc: number) {
    this.bhBall.position.set(bh.x, bh.y, bh.z);
    this.bhBall.scale.setScalar(rb * 2.55);
    this.jetGroup.position.set(bh.x, bh.y, bh.z);

    this.updateTube(this.streamHalo, bh, cp, rStar, rDisc, 1.85);
    this.updateTube(this.streamCore, bh, cp, rStar, rDisc, 1.0);

    this.coreMat.uniforms.uT!.value = t;
    this.sheathMat.uniforms.uT!.value = t;
    this.streamCoreMat.uniforms.uT!.value = t;
    this.streamHaloMat.uniforms.uT!.value = t;
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    renderer.render(this.scene, v.cam);
  }
}
