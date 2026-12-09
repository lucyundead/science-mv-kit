// A real astronomical image as a glowing card in the shared 3D world (additive, faded out towards its edges), turned
// to face the camera: e.g. JWST's Ring Nebula round our white dwarf.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { View, P3 } from './_world';
import { F, font } from '../engine/type';

const VERT = /* glsl */ `
in vec3 position; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
in vec2 vUv;
uniform sampler2D uTex; uniform float uI, uEdge, uBlack;
void main() {
  vec3 c = toLinear(texture(uTex, vUv).rgb);
  c = max(c - uBlack, 0.0) / (1.0 - uBlack);          // the image's sky to the film's black
  float r = length(vUv - 0.5) * 2.0;
  fragColor = vec4(c * smoothstep(1.0, uEdge, r) * uI, 1.0);
}`;

export class ImageCard {
  scene = new THREE.Scene();
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  ready: Promise<void>;
  aspect = 1;
  constructor(url: string, o: { edge?: number; black?: number } = {}) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: { uTex: { value: null }, uI: { value: 1 }, uEdge: { value: o.edge ?? 0.7 }, uBlack: { value: o.black ?? 0.02 } },
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.ready = new THREE.TextureLoader().loadAsync(url).then((tx) => {
      tx.anisotropy = 8; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter;
      const img = tx.image as HTMLImageElement;
      this.aspect = img.width / img.height;
      this.mat.uniforms.uTex!.value = tx;
    });
  }
  /** Draw centred on c, `size` world units wide, facing the camera, turned by `spin` in its own plane. */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, c: P3, size: number, o: { I?: number; spin?: number } = {}) {
    if (!this.mat.uniforms.uTex!.value || (o.I ?? 1) <= 0) return;
    const m = this.mesh;
    m.position.set(c.x, c.y, c.z);
    m.quaternion.copy(view.cam.quaternion);
    m.rotateZ(o.spin ?? 0);
    m.scale.set(size, size / this.aspect, 1);
    this.mat.uniforms.uI!.value = o.I ?? 1;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
}

/** A photograph as a full-frame plate in the 2D layer: graded to the film and pushing in slowly. As its opacity falls,
 *  the 3D scene beneath shows through, so the plate dissolves into the world. Its credit sits small, bottom right. */
export class PhotoPlate {
  img = new Image();
  ready: Promise<void>;
  ok = false;
  constructor(url: string, public o: { focus?: [number, number]; zoom?: [number, number]; credit?: string } = {}) {
    this.img.src = url;
    this.ready = this.img.decode().then(() => { this.ok = true; });
  }
  /** k 0..1: how far through the plate (the push-in, toward `focus`, a point of the image); a: its opacity. */
  draw(c: CanvasRenderingContext2D, k: number, a: number) {
    if (!this.ok || a <= 0) return;
    const [z0, z1] = this.o.zoom ?? [1, 1.08], e = Math.min(1, Math.max(0, k)), z = z0 + (z1 - z0) * e * (2 - e), [fx, fy] = this.o.focus ?? [0.5, 0.5];
    const s = Math.max(1920 / this.img.width, 1080 / this.img.height) * z, w = this.img.width * s, h = this.img.height * s;
    c.save(); c.globalAlpha = Math.min(1, a);
    c.filter = 'saturate(0.88) contrast(1.06) brightness(0.9)';
    c.drawImage(this.img, fx * 1920 - fx * w, fy * 1080 - fy * h, w, h);
    c.filter = 'none';
    const g = c.createRadialGradient(960, 540, 320, 960, 540, 1150);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.5)');
    c.fillStyle = g; c.fillRect(0, 0, 1920, 1080);
    if (this.o.credit) { c.font = font(F.mono(500), 13); c.textAlign = 'right'; c.fillStyle = 'rgba(238,233,223,0.75)'; c.fillText(this.o.credit, 1824, 1050); }
    c.restore();
  }
}
