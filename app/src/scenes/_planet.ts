// A textured planet (an equirectangular map on a sphere), lit by one star, with a coloured limb: Venus, Mars.
// mix blends a second map (Venus: cloud tops → radar surface). Same uv convention as _earth.ts (THREE SphereGeometry):
// lonLat() gives the world point of a longitude, latitude on the globe as drawn (for markers and plate boundaries).
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { p3, type P3, type View } from './_world';

const VERT = /* glsl */ `
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
out vec3 vN; out vec3 vV; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
in vec3 vN; in vec3 vV; in vec2 vUv;
uniform sampler2D uA, uB; uniform vec3 uSun, uRim; uniform float uI, uSpin, uMix;
void main() {
  vec3 n = normalize(vN), v = normalize(vV), l = normalize(uSun);
  vec2 uv = vec2(vUv.x - uSpin, vUv.y);
  vec3 col = mix(toLinear(texture(uA, uv).rgb), toLinear(texture(uB, uv).rgb), uMix);
  float ndl = dot(n, l);
  float mu = clamp(dot(n,v),0.,1.), day = max(ndl,0.);
  // Thin suspended dust on Mars, deeper multiple scattering above the Venus cloud tops.
  float cloud = step(0.7,uRim.g)*(1.-uMix);
  float air = 1.-exp(-mix(0.047,0.26,cloud)/sqrt(mu*mu+0.007));
  float lit = smoothstep(-0.09,0.22,ndl);
  col *= 0.016 + 1.12 * pow(day, mix(0.88,0.62,cloud));
  col = mix(col, uRim * (0.14+0.54*day)*lit, air);
  col += uRim * (0.015 + lit * 0.42) * pow(1.0-mu,11.);
  fragColor = vec4(col * uI, 1.0);
}`;

export class Planet {
  scene = new THREE.Scene();
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  ready: Promise<void>;
  spin = 0;
  constructor(a: string, b: string | null, rim: [number, number, number]) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: { uA: { value: null }, uB: { value: null }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uRim: { value: new THREE.Vector3(...rim) }, uI: { value: 1 }, uSpin: { value: 0 }, uMix: { value: 0 } },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), this.mat);
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
    const ld = new THREE.TextureLoader(), get = (u: string) => ld.loadAsync(u).then((tx) => { tx.wrapS = THREE.RepeatWrapping; tx.colorSpace = THREE.NoColorSpace; tx.anisotropy = 8; tx.needsUpdate = true; return tx; });
    this.ready = Promise.all([get(a), b ? get(b) : null]).then(([x, y]) => { this.mat.uniforms.uA!.value = x; this.mat.uniforms.uB!.value = y ?? x; });
  }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, c: P3, R: number, sun: P3, o: { I?: number; spin?: number; mix?: number } = {}) {
    if (R <= 0) return;
    this.spin = o.spin ?? 0;
    this.mesh.position.set(c.x, c.y, c.z); this.mesh.scale.setScalar(R); this.mesh.rotation.set(0, 0, 0);
    const u = this.mat.uniforms;
    (u.uSun!.value as THREE.Vector3).set(sun.x, sun.y, sun.z); u.uI!.value = o.I ?? 1; u.uSpin!.value = this.spin; u.uMix!.value = o.mix ?? 0;
    renderer.setRenderTarget(out); renderer.clearDepth(); renderer.render(this.scene, view.cam);
  }
}

/** The world point of (lon, lat) in degrees on a globe at c, radius R, whose texture is shifted by spin (uv units). */
export function lonLat(c: P3, R: number, lon: number, lat: number, spin: number): P3 {
  const ph = 2 * Math.PI * ((lon + 180) / 360 + spin), th = ((90 - lat) * Math.PI) / 180;
  return p3(c.x - Math.cos(ph) * Math.sin(th) * R, c.y + Math.cos(th) * R, c.z + Math.sin(ph) * Math.sin(th) * R);
}
