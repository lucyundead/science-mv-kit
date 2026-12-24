// The Earth as a textured planet (NASA Blue Marble Next Generation, Dec 2004, 4096 px; clouds via the three.js examples): lit by one star,
// with a thin blue atmosphere at the limb and a dark night side. Drawn as a mesh in the shared 3D world.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { View, P3 } from './_world';

const VERT = /* glsl */ `
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
out vec3 vN; out vec3 vV; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
in vec3 vN; in vec3 vV; in vec2 vUv;
uniform sampler2D uDay, uClouds; uniform vec3 uSun; uniform float uI, uSpin, uTilt;
void main() {
  vec3 n = normalize(vN), v = normalize(vV), l = normalize(uSun);
  vec2 uv = vec2(vUv.x - uSpin, vUv.y);
  vec3 day = toLinear(texture(uDay, uv).rgb);
  // Project the solar direction into the globe's local east/north basis for cloud shadows.
  vec2 cuv = vUv - vec2(uSpin*1.15,0.);
  float cl = texture(uClouds,cuv).a;
  vec3 axis = vec3(-sin(uTilt),cos(uTilt),0.);
  vec3 east = normalize(cross(axis,n)), north = cross(n,east);
  float ndl = dot(n,l), mu = clamp(dot(n,v),0.0,1.0);
  vec2 offset = vec2(dot(l,east)/max(0.2,length(cross(axis,n))),2.0*dot(l,north));
  float shade = texture(uClouds,cuv + 0.00058*offset/max(0.23,ndl)).a;
  float lit = smoothstep(-0.09,0.16,ndl);
  float daylight = max(0.0,ndl);
  vec3 land = day * (0.018 + 1.38 * daylight) * (1.0 - 0.49*shade);
  float ocean = (1.0 - smoothstep(0.015,0.07,day.r + 0.26*day.g)) * (1.0-cl);
  float glint = max(dot(n,normalize(l+v)),0.0);
  land += vec3(1.0,0.91,0.74) * (0.22*pow(glint,53.) + 0.42*pow(glint,260.)) * ocean * lit;
  vec3 clouds = vec3(0.93,0.97,1.0)*(0.012+pow(daylight,0.74))*(1.0+0.32*(cl-shade));
  vec3 col = mix(land, clouds, smoothstep(0.015,1.0,cl));
  float depth = 1.0 / sqrt(mu*mu + 0.012);
  vec3 air = exp(-vec3(0.038,0.08,0.15)*depth);
  col = col*air + (1.0-air)*vec3(0.105,0.245,0.49)*lit;
  col += vec3(0.35,0.71,1.) * pow(1.-mu,14.) * (0.035+0.85*lit);
  col += vec3(0.17,0.052,0.012) * exp(-32.*abs(ndl)) * (1.-mu);
  fragColor = vec4(col * uI, 1.0);
}`;

// Turns about +Y. Markers on an untilted globe use lonLat(..., earthSpin(t)).
export const earthSpin = (t: number) => t * 0.03;

export class Earth {
  scene = new THREE.Scene();
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  ready: Promise<void>;
  constructor() {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: { uDay: { value: null }, uClouds: { value: null }, uSun: { value: new THREE.Vector3(1, 0.2, 0.5) }, uI: { value: 1 }, uSpin: { value: 0 }, uTilt: { value: 0 } },
      depthTest: true, depthWrite: true,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    const ld = new THREE.TextureLoader();
    this.ready = Promise.all([ld.loadAsync('/assets/real/tta/nasa_blue_marble/earth_day_4096.jpg'), ld.loadAsync('/assets/earth_clouds_1024.png')]).then(([d, c]) => {
      for (const tx of [d, c]) { tx.wrapS = THREE.RepeatWrapping; tx.anisotropy = 8; tx.needsUpdate = true; }
      this.mat.uniforms.uDay!.value = d; this.mat.uniforms.uClouds!.value = c;
    });
  }
  /** Draw at c with radius R, lit from the direction `sun` (world). */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, t: number, c: P3, R: number, sun: P3, o: { I?: number; tilt?: number } = {}) {
    if (R <= 0) return;
    this.mesh.position.set(c.x, c.y, c.z);
    this.mesh.scale.set(R, R, R);
    this.mesh.rotation.set(0, 0, o.tilt ?? 0.41);
    this.mat.uniforms.uTilt!.value = this.mesh.rotation.z;
    (this.mat.uniforms.uSun!.value as THREE.Vector3).set(sun.x, sun.y, sun.z);
    this.mat.uniforms.uI!.value = o.I ?? 1;
    this.mat.uniforms.uSpin!.value = earthSpin(t);
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    renderer.render(this.scene, view.cam);
  }
}
