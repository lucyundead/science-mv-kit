// The primary is an analytic surface, separate from the open mirror cell in telescope8m.glb.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import { TAU } from '../engine/util';
import type { MilkyWay } from './_milkyway';
import { PbrModel } from './_model';
import { p3, type P3, type View } from './_world';

export const MIRROR_RADIUS = 4.1, FOCAL_LENGTH = 6.5;
const MR = MIRROR_RADIUS;
const K = 4 * FOCAL_LENGTH;   // the paraboloid y = r² / K (focal length K / 4 = 6.5)

const MIR_V = /* glsl */ `precision highp float;
in vec3 position; in vec3 normal; uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vW; out vec3 vN; out float vR;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vR = length(position.xz); gl_Position = projectionMatrix * viewMatrix * w; }`;
const MIR_F = /* glsl */ `precision highp float;
out vec4 fragColor;
${GLSL_COMMON}
in vec3 vW; in vec3 vN; in float vR;
uniform sampler2D uTex; uniform vec3 uGx, uGy, uGz, uOrigin, cameraPosition; uniform float uI, uMR;
vec3 skyAt(vec3 d) {
  vec3 g = vec3(dot(d, uGx), dot(d, uGy), dot(d, uGz));
  float l = atan(g.y, g.x), b = asin(clamp(g.z, -1.0, 1.0));
  return toLinear(textureLod(uTex, vec2(fract(0.5 - l / 6.2831853), 0.5 + b / 3.1415927), 1.0).rgb);
}
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW), r = reflect(-v, n);
  float fres = 0.88 + 0.12 * pow(max(0.0, 1.0 - abs(dot(n, v))), 5.0);              // aluminium: ~88 % at normal incidence
  vec3 col = skyAt(r) * fres * uI + vec3(0.03, 0.035, 0.045);               // the sky reflected, a faint coating sheen
  // Intersect reflected rays with the circular cell wall and upper ring in mirror coordinates.
  vec3 p = vW - uOrigin;
  float b = dot(p.xz,r.xz), a = max(dot(r.xz,r.xz),1e-6);
  float t = (sqrt(b*b + a*(4.18*4.18-dot(p.xz,p.xz)))-b)/a;
  vec3 hit = p + t*r;
  float rim = 1.-smoothstep(0.8,0.88,hit.y);
  float top = 1.-smoothstep(0.34,0.44,abs(hit.y-8.12));
  float lit = max(0.,dot(normalize(-hit.xz),normalize(vec2(0.83,0.22))));
  col = mix(col,vec3(0.055,0.085,0.128)*(0.28+lit),rim);
  col = mix(col,vec3(0.41,0.49,0.64)*(0.34+lit),top);
  // The eight Serrurier struts also occult the reflected sky. Match make_models.py.
  for (int i = 0; i < 8; i++) {
    float angle = 0.78539816 + 1.57079633 * float(i/2);
    float endAngle = angle + (i%2==0 ? -0.36 : 0.36);
    vec3 foot = vec3(4.85*cos(angle),0.35,4.85*sin(angle));
    vec3 rod = vec3(4.3*cos(endAngle),7.75,4.3*sin(endAngle))-foot;
    vec3 side = cross(rod,r), delta = p-foot;
    float u = dot(cross(delta,r),side)/max(dot(side,side),1e-6);
    if (u>0. && u<1. && dot(u*rod-delta,r)>0. && rim<0.5) {
      float d = dot(delta,normalize(side))/0.13;
      col = mix(col,vec3(0.28,0.34,0.43)*(0.65+0.5*d),1.-smoothstep(0.88,1.12,abs(d)));
    }
  }
  col = mix(col, vec3(0.015), 0.75 * smoothstep(uMR - 0.14, uMR, vR));      // the bevelled edge
  fragColor = vec4(col, 1.0);
}`;

/** The mirror's surface: rings from the central hole (r 0.55) to the rim, y = r² / K, normals from the slope. */
export function mirrorGeo(): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [], NR = 40, NA = 160;
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
    const r = 0.55 + (MR - 0.55) * (i / NR), a = (j / NA) * TAU, x = r * Math.cos(a), z = r * Math.sin(a), d = 2 / K;
    pos.push(x, (r * r) / K, z); const l = Math.hypot(x * d, 1, z * d); nrm.push((-x * d) / l, 1 / l, (-z * d) / l);
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx);
  return g;
}

// One world unit per metre. Draw the sky first to set its orientation.
export class Telescope8m {
  private frame = new PbrModel('/assets/model/telescope8m.glb', 17);
  readonly ready = this.frame.ready;
  private mirror = new THREE.Scene();

  private readonly at: THREE.Vector3;

  constructor(at: P3, sky?: MilkyWay) {
    this.at = new THREE.Vector3().copy(at);
    const u = sky?.pass.u;
    const material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: MIR_V, fragmentShader: MIR_F, side: THREE.DoubleSide,
      uniforms: {
        uOrigin: { value: this.at },
        uTex: u?.uTex ?? { value: null }, uI: { value: sky ? 2.2 : 0 }, uMR: { value: MR },
        uGx: u?.uGx ?? { value: new THREE.Vector3(1, 0, 0) },
        uGy: u?.uGy ?? { value: new THREE.Vector3(0, 1, 0) },
        uGz: u?.uGz ?? { value: new THREE.Vector3(0, 0, 1) },
      },
    });
    const primary = new THREE.Mesh(mirrorGeo(), material);
    primary.position.copy(at);
    this.mirror.add(primary);
  }

  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View) {
    renderer.setRenderTarget(out);
    renderer.render(this.mirror, view.cam);
    this.frame.draw(renderer, out, view, { at: this.at, key: p3(0.83, 0.68, 0.22), I: 0.78, fill: 0.24 });
  }
}
