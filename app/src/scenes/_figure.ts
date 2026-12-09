// True 3D WebGL Texture Plane & Editorial Paper/Observatory Figure Plate (Opus 5.5 V3 Spec §2.6).
// - PlaneCard3D renders any image URL OR dynamic HTMLCanvasElement in true 3D perspective
//   (so Gaia (U,V) & Antoja (z,v_z) snail genuinely tilt 3D <-> 2D without flat Canvas2D bounding boxes!).
// - Supports chroma-key blue removal (COBE DIRBE Aitoff strip seamlessly blends into `ink`!),
//   smooth feathered vignette edges, and YCoCg luminance inversion for light-paper diagrams.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { P3, View } from './_world';

const VERT = /* glsl */ `
in vec3 position; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;

const FRAG = /* glsl */ `
in vec2 vUv;
uniform sampler2D uTex;
uniform float uI, uEdge, uBlack, uKeyBlue, uInvert;
void main() {
  vec4 smp = texture(uTex, vUv);
  vec3 c = smp.rgb;
  float a = smp.a;
  if (uInvert > 0.5) {
    // YCoCg luminance invert: white paper -> ink, black lines -> bone, preserving color hue!
    float Y  = 0.25*c.r + 0.5*c.g + 0.25*c.b;
    float Co = 0.5*(c.r - c.b);
    float Cg = -0.25*c.r + 0.5*c.g - 0.25*c.b;
    float Yi = 1.0 - Y;
    c = clamp(vec3(Yi + Co - Cg, Yi + Cg, Yi - Co - Cg), 0.0, 1.0);
  }
  if (uKeyBlue > 0.5) {
    // Chroma-key COBE DIRBE deep-blue JPEG background seamlessly to transparent ink!
    float blueDom = c.b - max(c.r, c.g);
    float maskB = 1.0 - smoothstep(0.05, 0.22, blueDom) * smoothstep(0.65, 0.20, max(c.r, c.g));
    a *= maskB;
    c *= maskB;
  }
  vec3 lin = toLinear(c);
  vec2 q = abs(vUv - 0.5) * 2.0;
  float edge = uEdge > 0.001 ? smoothstep(1.0, 1.0 - uEdge, max(q.x, q.y)) : 1.0;
  float lum = max(max(lin.r, lin.g), lin.b);
  float blk = uBlack > 0.001 ? smoothstep(uBlack * 0.4, uBlack * 2.5, lum) : 1.0;
  fragColor = vec4(lin * uI * edge * blk * a, edge * blk * a * clamp(uI, 0.0, 1.0));
}`;

export class PlaneCard3D {
  scene = new THREE.Scene();
  mesh: THREE.Mesh | null = null;
  mat: THREE.RawShaderMaterial;
  aspect = 1.5;
  ready: Promise<void>;

  constructor(
    source: string | HTMLCanvasElement,
    o: { edge?: number; black?: number; keyBlue?: boolean; invert?: boolean; additive?: boolean } = {},
  ) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: {
        uTex: { value: null }, uI: { value: 1 }, uEdge: { value: o.edge ?? 0.08 },
        uBlack: { value: o.black ?? 0.0 }, uKeyBlue: { value: o.keyBlue ? 1 : 0 }, uInvert: { value: o.invert ? 1 : 0 },
      },
      transparent: true, depthTest: false, depthWrite: false,
      blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    if (typeof source === 'string') {
      this.ready = new THREE.TextureLoader().loadAsync(source).then((tx) => {
        tx.anisotropy = 8; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.needsUpdate = true;
        const im = tx.image as HTMLImageElement;
        this.aspect = im.width / Math.max(im.height, 1);
        this.bind(tx);
      });
    } else {
      const tx = new THREE.CanvasTexture(source);
      tx.minFilter = THREE.LinearFilter; tx.magFilter = THREE.LinearFilter; tx.needsUpdate = true;
      this.aspect = source.width / Math.max(source.height, 1);
      this.bind(tx);
      this.ready = Promise.resolve();
    }
  }

  private bind(tx: THREE.Texture) {
    this.mat.uniforms.uTex!.value = tx;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** Update texture from a freshly rendered canvas (for Gaia KDE canvases built after async JSON load). */
  setCanvas(cv: HTMLCanvasElement) {
    const old = this.mat.uniforms.uTex!.value as THREE.Texture | null;
    if (old) old.dispose();
    const tx = new THREE.CanvasTexture(cv);
    tx.minFilter = THREE.LinearFilter; tx.magFilter = THREE.LinearFilter; tx.needsUpdate = true;
    this.aspect = cv.width / Math.max(cv.height, 1);
    if (!this.mesh) this.bind(tx);
    else this.mat.uniforms.uTex!.value = tx;
  }

  draw(
    renderer: THREE.WebGLRenderer,
    out: THREE.WebGLRenderTarget,
    view: View,
    center: P3,
    width: number,
    o: { height?: number; yaw?: number; pitch?: number; roll?: number; I?: number } = {},
  ) {
    if (!this.mesh || (o.I ?? 1) <= 0.002) return;
    const h = o.height ?? width / this.aspect;
    this.scene.position.set(center.x, center.y, center.z);
    this.scene.scale.set(width, h, 1);
    this.scene.rotation.set(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0);
    this.scene.updateMatrixWorld(true);
    this.mat.uniforms.uI!.value = o.I ?? 1;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
}
