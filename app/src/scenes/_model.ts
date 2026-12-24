// A 3D model from assets/model/*.glb (built by tools/blender/make_models.py) drawn as lit solids with engraved edges
// (copied from Second Light's _model.ts, which built it for the LCT's dishes and harbours). Many copies
// in one draw: each instance is a ground point, a yaw (radians, the same sense as Cso.w), a scale and a paint colour.
// The glTF materials' base colours (RGB here: gold, Kapton, steel; the LCT read one brightness) are multiplied by the
// instance's paint.
// Draws keep the depth buffer (draw the ground first), so the ground hides what stands behind a ridge.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { P3, View } from './_world';
import type { RGB } from './_gd';

const XF = /* glsl */ `
in vec3 position; in vec4 iA; in vec4 iB;
uniform mat4 viewMatrix, projectionMatrix; uniform vec3 cameraPosition; uniform float uTilt, uPivotY; uniform mat3 uOrient;
vec3 yawed(vec3 p) { float c = cos(iA.w), s = sin(iA.w); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
/** a tilt about the model's x axis at height uPivotY (a dish on its elevation axis): +y turns toward +z */
vec3 tilted(vec3 p, float piv) { float c = cos(uTilt), s = sin(uTilt); p.y -= piv; return vec3(p.x, p.y * c - p.z * s + piv, p.y * s + p.z * c); }`;
const VERT = /* glsl */ `${XF}
in vec3 normal; in vec3 aC;
out vec3 vN; out vec3 vV; out vec3 vC; out float vD; out vec3 vP; out vec3 vON;
void main() {
  vec3 w = uOrient * yawed(tilted(position * iB.w, uPivotY)) + iA.xyz;
  vP = position; vON = normal;
  vN = uOrient * yawed(tilted(normal, 0.0)); vV = normalize(cameraPosition - w); vC = iB.rgb * aC; vD = length(cameraPosition - w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FRAG = /* glsl */ `
in vec3 vN; in vec3 vV; in vec3 vC; in float vD; in vec3 vP; in vec3 vON;
uniform vec3 uKey, uRim, uFog; uniform float uI, uFogD, uAmb; uniform vec2 uPanel;
/** cladding panels (uPanel: width and height, m; 0 for none) on the model's own surfaces, chosen by their facing,
 *  each panel a shade brighter or duller, seams between them, and a faint weathering over all */
float panels() {
  vec3 an = abs(normalize(vON)); vec2 q;
  if (an.y > 0.7) q = vP.xz; else q = vec2(atan(vP.x, vP.z) * length(vP.xz), vP.y);
  float g = 0.95 + 0.05 * snoise(vP.xz * 0.7 + vP.y * 0.3);
  if (uPanel.x <= 0.0) return g;
  vec2 s = q / uPanel, id = floor(s), f = fract(s);
  float seam = smoothstep(0.0, 0.04, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
  return g * (0.92 + 0.1 * hash12(id)) * mix(0.75, 1.0, seam);
}
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vV), l = normalize(uKey);
  float ndl = max(dot(n, l), 0.0), fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  float spec = pow(max(dot(n, normalize(l + v)), 0.0), 40.0);
  vec3 sc = vC / max(max(vC.r, vC.g), max(vC.b, 1e-3));   // highlights in the surface's own hue (gold stays gold)
  vec3 col = vC * panels() * (uAmb + 0.85 * ndl) + sc * spec * 0.35 * length(vC) + uRim * fres * 0.3;
  fragColor = vec4(mix(col * uI, uFog, 1.0 - exp(-vD / uFogD)), 1.0);
}`;
const EVERT = /* glsl */ `${XF}
out float vD;
void main() {
  vec3 w = uOrient * yawed(tilted(position * iB.w, uPivotY)) + iA.xyz;
  vD = length(cameraPosition - w);
  vec4 p = projectionMatrix * viewMatrix * vec4(w, 1.0);
  p.z -= 0.0004 * p.w;                       // pull the edges a hair toward the camera so the faces do not hide them
  gl_Position = p;
}`;
const EFRAG = /* glsl */ `
in float vD; uniform vec3 uEdge; uniform float uFogD;
void main() { fragColor = vec4(uEdge * exp(-vD / uFogD), 1.0); }`;

export type Inst = { at: P3; yaw?: number; s?: number; col?: RGB };
const I3 = new THREE.Matrix3();   // orient: the model's frame in the world (default: y up), e.g. a site on a globe

const cache = new Map<string, Promise<THREE.BufferGeometry>>();
/** All of a glb's meshes merged into one geometry (world transforms applied), with aC = the material's colour. */
const loadGeo = (url: string) => {
  let p = cache.get(url);
  if (!p) {
    p = new GLTFLoader().loadAsync(url).then((g) => {
      const parts: THREE.BufferGeometry[] = [];
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        src.applyMatrix4(m.matrixWorld);
        const groups = src.groups.length ? src.groups : [{ start: 0, count: src.attributes.position!.count, materialIndex: 0 }];
        for (const gr of groups) {
          const c = (mats[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial).color;
          const sub = new THREE.BufferGeometry();
          for (const a of ['position', 'normal'] as const) {
            const at = src.attributes[a] as THREE.BufferAttribute;
            sub.setAttribute(a, new THREE.BufferAttribute((at.array as Float32Array).slice(gr.start * 3, (gr.start + gr.count) * 3), 3));
          }
          const rgb = new Float32Array(gr.count * 3); for (let i = 0; i < gr.count; i++) rgb.set([c.r, c.g, c.b], i * 3);
          sub.setAttribute('aC', new THREE.BufferAttribute(rgb, 3));
          parts.push(sub);
        }
      });
      return mergeGeometries(parts)!;
    });
    cache.set(url, p);
  }
  return p;
};

export class Model {
  scene = new THREE.Scene();
  mat: THREE.RawShaderMaterial;
  emat: THREE.RawShaderMaterial;
  ready: Promise<void>;
  private geo!: THREE.InstancedBufferGeometry;
  private egeo!: THREE.InstancedBufferGeometry;
  private iA!: THREE.InstancedBufferAttribute;
  private iB!: THREE.InstancedBufferAttribute;
  /** max: the most copies drawn at once; edgeDeg: the crease angle above which an edge is engraved. */
  constructor(url: string, public o: { max?: number; edgeDeg?: number; panel?: [number, number] } = {}) {
    const max = o.max ?? 1;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${VERT}`,
      fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${FRAG}`,
      uniforms: { uKey: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector3() }, uFog: { value: new THREE.Vector3() }, uI: { value: 1 }, uFogD: { value: 1e9 }, uAmb: { value: 0.1 }, uTilt: { value: 0 }, uPivotY: { value: 0 }, uOrient: { value: new THREE.Matrix3() }, uPanel: { value: new THREE.Vector2(...(o.panel ?? [0, 0])) } },
      side: THREE.DoubleSide, depthTest: true, depthWrite: true,
    });
    this.emat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `precision highp float;\n${EVERT}`,
      fragmentShader: `precision highp float;\nout vec4 fragColor;\n${EFRAG}`,
      uniforms: { uEdge: { value: new THREE.Vector3() }, uFogD: { value: 1e9 }, uTilt: { value: 0 }, uPivotY: { value: 0 }, uOrient: { value: new THREE.Matrix3() } },
      depthTest: true, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    });
    this.ready = loadGeo(url).then((g) => {
      this.iA = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
      this.iB = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
      this.iA.setUsage(THREE.DynamicDrawUsage); this.iB.setUsage(THREE.DynamicDrawUsage);
      this.geo = new THREE.InstancedBufferGeometry();
      for (const a of ['position', 'normal', 'aC']) this.geo.setAttribute(a, g.getAttribute(a));
      this.geo.setAttribute('iA', this.iA); this.geo.setAttribute('iB', this.iB);
      const e = new THREE.EdgesGeometry(g, o.edgeDeg ?? 30);
      this.egeo = new THREE.InstancedBufferGeometry();
      this.egeo.setAttribute('position', e.getAttribute('position'));
      this.egeo.setAttribute('iA', this.iA); this.egeo.setAttribute('iB', this.iB);
      const m = new THREE.Mesh(this.geo, this.mat), l = new THREE.LineSegments(this.egeo, this.emat);
      m.frustumCulled = l.frustumCulled = false;
      this.scene.add(m, l);
    });
  }

  /** Draw the copies. col: default paint (linear); edge: the engraved lines' colour (0 for none); fog as the terrain's. */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, inst: Inst[],
    o: { col?: RGB; key?: P3; rim?: RGB; I?: number; amb?: number; edge?: RGB; fog?: RGB; fogD?: number; clearDepth?: boolean; tilt?: number; pivotY?: number; orient?: THREE.Matrix3 } = {}) {
    if (!this.geo || !inst.length || (o.I ?? 1) <= 0) return;
    const n = Math.min(inst.length, this.iA.count), A = this.iA.array as Float32Array, B = this.iB.array as Float32Array, col = o.col ?? [1, 1, 1];
    for (let i = 0; i < n; i++) {
      const q = inst[i]!, c = q.col ?? col;
      A.set([q.at.x, q.at.y, q.at.z, q.yaw ?? 0], i * 4); B.set([c[0], c[1], c[2], q.s ?? 1], i * 4);
    }
    this.iA.needsUpdate = this.iB.needsUpdate = true;
    this.geo.instanceCount = this.egeo.instanceCount = n;
    const u = this.mat.uniforms, k = o.key ?? { x: 0.4, y: 0.8, z: 0.5 }, fogD = o.fogD ?? 1e9;
    (u.uKey!.value as THREE.Vector3).set(k.x, k.y, k.z);
    (u.uRim!.value as THREE.Vector3).set(...(o.rim ?? [0, 0, 0]));
    (u.uFog!.value as THREE.Vector3).set(...(o.fog ?? [0, 0, 0]));
    u.uI!.value = o.I ?? 1; u.uFogD!.value = fogD; u.uAmb!.value = o.amb ?? 0.1;
    const e = o.edge ?? [0, 0, 0];
    (this.emat.uniforms.uEdge!.value as THREE.Vector3).set(e[0] * (o.I ?? 1), e[1] * (o.I ?? 1), e[2] * (o.I ?? 1));
    this.emat.uniforms.uFogD!.value = fogD;
    for (const m of [this.mat, this.emat]) { m.uniforms.uTilt!.value = o.tilt ?? 0; m.uniforms.uPivotY!.value = o.pivotY ?? 0; (m.uniforms.uOrient!.value as THREE.Matrix3).copy(o.orient ?? I3); }
    this.scene.children[1]!.visible = e[0] + e[1] + e[2] > 0;
    renderer.setRenderTarget(out);
    if (o.clearDepth) renderer.clearDepth();
    renderer.render(this.scene, view.cam);
  }
}

export { PbrModel } from './_pbr';

/** Point a +Y-facing dish along a world direction, with an 8 degree elevation floor for the globe illustration. */
export function dishAim(normal: P3, direction: P3) {
  const up = new THREE.Vector3().copy(normal).normalize();
  const target = new THREE.Vector3().copy(direction).normalize();
  // West, up, north form a right-handed frame. At a pole any horizontal reference works.
  const west = new THREE.Vector3(-up.z, 0, up.x);
  if (west.lengthSq() < 1e-16) west.set(-1, 0, 0);
  west.normalize();
  const north = new THREE.Vector3().crossVectors(west, up);
  const orient = new THREE.Matrix3().set(
    west.x, up.x, north.x, west.y, up.y, north.y, west.z, up.z, north.z,
  );
  const yaw = Math.atan2(target.dot(west), target.dot(north));
  const tilt = Math.acos(THREE.MathUtils.clamp(target.dot(up), Math.sin(8 * Math.PI / 180), 1));
  return { orient, yaw, tilt };
}
