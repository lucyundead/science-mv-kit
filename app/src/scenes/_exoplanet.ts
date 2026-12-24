// Procedural 3D textured exoplanet with swirling cloud bands, day/night illumination, subtle night-side thermal glow
// (for hot gas giants like WASP-39 b ~1,100 K), and a translucent backlit atmospheric scattering shell.
// style 0 = WASP-39 b (warm banded hot gas giant, golden-amber atmosphere);
// style 1 = K2-18 b (temperate hydrogen-rich blue-teal sub-Neptune, cyan-blue atmosphere).
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { type P3, type View } from './_world';

const VERT = /* glsl */ `
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
out vec3 vN, vV, vW, vL;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vL = normalize(position);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SURF_F = /* glsl */ `
in vec3 vN, vV, vW, vL;
uniform vec3 uStarPos; uniform float uT, uSpin, uStyle, uI;
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
void main() {
  vec3 n = normalize(vN), v = normalize(vV), l = normalize(uStarPos - vW);
  vec3 p = rotY(normalize(vL), uSpin);
  float lat = p.y;
  // Swirling turbulent zonal cloud bands (domain-warped fbm)
  float warp = fbm(p * 3.2 + vec3(uT * 0.04, 0.0, 0.0), 4) * 0.24;
  float bands = 0.5 + 0.5 * sin((lat + warp) * (uStyle > 0.5 ? 11.0 : 17.0));
  float fine = fbm(vec3(p.x * 5.0, (lat + warp) * 14.0, p.z * 5.0) + vec3(0.0, 0.0, uT * 0.03), 4);
  float storm = smoothstep(0.32, 0.72, fbm(p * 6.0 + vec3(2.3, 0.0, 1.1), 3));
  // Fine shear follows the rotating zonal flow even on the backlit hemisphere.
  vec3 flow = rotY(p, 0.4*sin(15.0*lat+warp*6.0)+0.17*fine);
  float wisps = fbm(flow*vec3(15.,42.,15.) + fine*1.35,4);
  float veil = smoothstep(0.16,0.56,wisps+0.24*fine);
  bands = clamp(bands+0.32*wisps,0.,1.);
  vec3 dayCol, nightCol, atmCol;
  if (uStyle > 0.5) {
    // K2-18 b: temperate blue-teal sub-Neptune with bright icy cloud wisps
    dayCol = mix(vec3(0.06, 0.22, 0.42), vec3(0.18, 0.56, 0.76), bands);
    dayCol = mix(dayCol, vec3(0.68, 0.88, 0.96), smoothstep(0.15, 0.7, fine) * 0.55 + storm * 0.28);
    nightCol = mix(vec3(0.025, 0.075, 0.14), vec3(0.055, 0.16, 0.26), bands * 0.7 + fine * 0.3);
    atmCol = vec3(0.35, 0.80, 1.0);
  } else {
    // WASP-39 b: hot puffy gas giant (~1,100 K) with banded ochre/copper/cream clouds + warm thermal night-side glow
    dayCol = mix(vec3(0.26, 0.14, 0.09), vec3(0.84, 0.56, 0.32), bands);
    dayCol = mix(dayCol, vec3(0.96, 0.84, 0.64), smoothstep(0.12, 0.68, fine) * 0.52);
    dayCol = mix(dayCol, vec3(0.65, 0.26, 0.14), storm * 0.38);
    // Hot Jupiter night side is NOT pitch black like a black hole: deep warm thermal bands shine subtly through clouds
    nightCol = mix(vec3(0.06, 0.03, 0.04), vec3(0.24, 0.09, 0.04), (1.0 - bands) * 0.65 + storm * 0.35);
    atmCol = vec3(1.0, 0.66, 0.34);
  }
  float ndl = dot(n, l);
  float lit = smoothstep(-0.18, 0.32, ndl);
  float diff = max(ndl, 0.0);
  vec3 col = mix(nightCol, dayCol * (0.28 + 0.95 * pow(diff, 0.75)), lit);
  col *= 0.72 + 0.28*lit + 0.32*wisps;
  col += atmCol * veil * (0.053+0.21*lit);
  // Forward-scattered backlit atmospheric twilight ring (especially vivid during transit when star is behind planet!)
  float fres = pow(1.0 - max(dot(n, v), 0.0), 4.9);
  float backlit = smoothstep(-0.4, 0.85, -dot(v, l));
  col += atmCol * fres * (0.18 + 1.25 * backlit + 0.46 * lit);
  fragColor = vec4(col * uI, 1.0);
}`;

const ATM_F = /* glsl */ `
in vec3 vN, vV, vW, vL;
uniform vec3 uStarPos; uniform float uStyle, uI, uHalo;
void main() {
  vec3 n = normalize(vN), v = normalize(vV), l = normalize(uStarPos - vW);
  float ndv = abs(dot(n, v));
  // Soft translucent atmospheric limb halo peaking right outside the planetary horizon
  float rim = pow(1.0 - ndv, 3.2) * smoothstep(0.0, 0.35, ndv);
  float backlit = 0.55 + 1.15 * smoothstep(-0.35, 0.85, -dot(v, l));
  vec3 atmCol = uStyle > 0.5 ? vec3(0.38, 0.82, 1.0) : vec3(1.0, 0.72, 0.38);
  fragColor = vec4(atmCol * rim * backlit * uHalo * uI, 1.0);
}`;

export class Exoplanet3D {
  scene = new THREE.Scene();
  surf: THREE.Mesh;
  atm: THREE.Mesh;
  surfMat: THREE.RawShaderMaterial;
  atmMat: THREE.RawShaderMaterial;

  constructor() {
    this.surfMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${SURF_F}`,
      uniforms: { uStarPos: { value: new THREE.Vector3() }, uT: { value: 0 }, uSpin: { value: 0 }, uStyle: { value: 0 }, uI: { value: 1 } },
      depthTest: true, depthWrite: true,
    });
    this.atmMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${ATM_F}`,
      uniforms: { uStarPos: { value: new THREE.Vector3() }, uStyle: { value: 0 }, uI: { value: 1 }, uHalo: { value: 1.4 } },
      transparent: true, depthTest: true, depthWrite: false, side: THREE.BackSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.surf = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96), this.surfMat);
    this.atm = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96), this.atmMat);
    this.surf.renderOrder = 1; this.atm.renderOrder = 2;
    this.surf.frustumCulled = this.atm.frustumCulled = false;
    this.scene.add(this.surf, this.atm);
  }

  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, v: View, t: number, pos: P3, R: number, starPos: P3, o: { style?: 0 | 1; spin?: number; I?: number; halo?: number } = {}) {
    if ((o.I ?? 1) <= 0.01 || R <= 0) return;
    this.surf.position.set(pos.x, pos.y, pos.z); this.surf.scale.setScalar(R);
    this.atm.position.set(pos.x, pos.y, pos.z); this.atm.scale.setScalar(R * 1.16);
    (this.surfMat.uniforms.uStarPos!.value as THREE.Vector3).set(starPos.x, starPos.y, starPos.z);
    (this.atmMat.uniforms.uStarPos!.value as THREE.Vector3).set(starPos.x, starPos.y, starPos.z);
    this.surfMat.uniforms.uT!.value = t;
    this.surfMat.uniforms.uSpin!.value = o.spin ?? t * 0.25;
    this.surfMat.uniforms.uStyle!.value = o.style ?? 0;
    this.surfMat.uniforms.uI!.value = o.I ?? 1;
    this.atmMat.uniforms.uStyle!.value = o.style ?? 0;
    this.atmMat.uniforms.uI!.value = o.I ?? 1;
    this.atmMat.uniforms.uHalo!.value = o.halo ?? 1.5;
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    renderer.render(this.scene, v.cam);
  }
}
