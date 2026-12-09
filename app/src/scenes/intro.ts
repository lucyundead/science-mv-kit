// intro (4 bars, before the first line). The real sky (ESO/S. Brunier 360° panorama, eso0932a, CC BY 4.0) turns
// slowly; one packet of white light comes in from deep space, passes a glass prism and fans out into its colours
// (dispersion: shorter wavelengths bend more, so violet is turned most). The spectrum is the title's floor.
// The prism is a glass solid: the sky behind it is seen through it, shifted by each face's slope (screen-space
// refraction), with blue shifted most (dispersion) and the faces brightening at grazing angles (Fresnel).
import * as THREE from 'three';
import { clearRT, makeRT, PH, PW } from '../engine/gl';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { clamp, ease, lerp, prog } from '../engine/util';
import { C, GdScene } from './_gd';
import { MilkyWay } from './_milkyway';
import { packet, waveRGB } from './_photon';
import { WordCard } from './_words';
import { camKeys, p3, type P3, type View } from './_world';
import type { C2 } from './_stellar';

// the prism: an equilateral triangle in the x–y plane, extruded along z
const PR = 1.1, PZ = 0.9;
const TRI: [number, number][] = [0, 1, 2].map((i) => [PR * Math.sin((i * 2 * Math.PI) / 3), PR * Math.cos((i * 2 * Math.PI) / 3) - 0.2]);
const IN = p3(-0.55, -0.05, 0);               // where the white beam enters the left face
const OUT = p3(0.5, -0.15, 0);                // where the colours leave the right face
const SRC = p3(-16, 5.5, -16);                // far away, up and to the left (in view from the start)
const SCREEN_X = 7.5;                         // the colours land on a plane at x = 7.5

const GLASS_V = /* glsl */ `precision highp float;
in vec3 position; in vec3 normal;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vN; out vec3 vW; out vec3 vNv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  vNv = normalize(mat3(viewMatrix) * vN); gl_Position = projectionMatrix * viewMatrix * w;
}`;
const GLASS_F = /* glsl */ `precision highp float;
in vec3 vN; in vec3 vW; in vec3 vNv; out vec4 fragColor;
uniform sampler2D uBg; uniform vec2 uRes; uniform float uK; uniform vec3 cameraPosition;
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  float fres = 0.04 + 0.96 * pow(1.0 - abs(dot(n, v)), 5.0);
  vec2 uv = gl_FragCoord.xy / uRes, off = -vNv.xy * 0.07;
  vec3 col = vec3(texture(uBg, uv + off * 0.93).r, texture(uBg, uv + off).g, texture(uBg, uv + off * 1.1).b);
  col = col * vec3(0.84, 0.89, 0.95) + fres * vec3(0.6, 0.68, 0.78) * 1.5;
  fragColor = vec4(mix(texture(uBg, uv).rgb, col, uK), 1.0);
}`;

/** The prism as a solid: two triangles and three rectangles, flat faces with outward normals. */
function prismGeo(): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], c0 = [(TRI[0]![0] + TRI[1]![0] + TRI[2]![0]) / 3, (TRI[0]![1] + TRI[1]![1] + TRI[2]![1]) / 3, 0];
  const P = (i: number, z: number) => [TRI[i]![0], TRI[i]![1], z];
  const tri = (a: number[], b: number[], c: number[]) => {
    const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!], w = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
    let n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!); n = n.map((x) => x / l);
    const m = [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3 - c0[k]!);
    let vs = [a, b, c];
    if (n[0]! * m[0]! + n[1]! * m[1]! + n[2]! * m[2]! < 0) { n = n.map((x) => -x); vs = [a, c, b]; }   // outward, wound to match
    for (const q of vs) { pos.push(...q); nrm.push(...n); }
  };
  tri(P(0, PZ), P(1, PZ), P(2, PZ)); tri(P(0, -PZ), P(1, -PZ), P(2, -PZ));
  for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; tri(P(i, -PZ), P(j, -PZ), P(j, PZ)); tri(P(i, -PZ), P(j, PZ), P(i, PZ)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}

export default class Intro extends GdScene {
  sky3 = new MilkyWay();
  title = new WordCard('READ THE LIGHT', { px: 220, tracking: 8 });
  bg = makeRT();
  glass = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GLASS_V, fragmentShader: GLASS_F, depthTest: true, depthWrite: true,
    uniforms: { uBg: { value: null }, uRes: { value: new THREE.Vector2(PW, PH) }, uK: { value: 0 } } });
  pScene = new THREE.Scene();

  override async setup() { await this.sky3.ready; const m = new THREE.Mesh(prismGeo(), this.glass); m.frustumCulled = false; this.pScene.add(m); }

  cam(t: number) {
    return camKeys(t, [
      [0, { pos: p3(-2.0, 1.2, 12), tgt: p3(-5, 1.8, -6), roll: 0.04, fov: 48 }],
      [4.2, { pos: p3(-0.4, 0.6, 8.5), tgt: p3(0.6, 0.2, 0), roll: 0, fov: 44 }, ease.inOutCubic],
      [this.ctx.end, { pos: p3(2.2, 0.9, 10.5), tgt: p3(3.4, 0.6, 0), roll: 0, fov: 44 }, ease.inOutSine],
    ]);
  }

  override sky() { return { sky: 0, bg: C('ink') }; }

  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, lb = this.lb, { renderer } = this.ctx;
    const kIn = prog(t, 0, 1.4, ease.outCubic), tHit = 4.35;
    // the sky into bg, onto the frame, then the glass prism over it, refracting bg
    clearRT(renderer, this.bg, C('ink'));
    this.sky3.drawSpace(renderer, this.bg, v, { yaw: 1.9 + t * 0.012, I: 0.85 * kIn });
    this.ctx.comp.draw(renderer, this.bg.texture, out);
    this.glass.uniforms.uBg!.value = this.bg.texture; this.glass.uniforms.uK!.value = kIn;
    renderer.setRenderTarget(out); renderer.clearDepth(); renderer.render(this.pScene, v.cam);
    // the white packet, from deep space to the prism's left face
    const kFly = prog(t, 0.8, tHit, ease.inCubic);
    if (t < tHit + 0.3) {
      const at = p3(lerp(SRC.x, IN.x, kFly), lerp(SRC.y, IN.y, kFly), lerp(SRC.z, IN.z, kFly));
      packet(lb, v, at, p3(IN.x - SRC.x, IN.y - SRC.y, IN.z - SRC.z), { len: 3.2, lam: 0.32, nm: 560, rgb: [1.0, 0.97, 0.9], I: 1.3 * kIn * (1 - prog(t, tHit, tHit + 0.3)), t });
    }
    // the beam inside the glass, then the fan of colours (400 → 700 nm, violet turned most)
    const kFan = prog(t, tHit, tHit + 1.1, ease.outCubic);
    if (kFan > 0) {
      lb.seg(IN.x, IN.y, IN.z, OUT.x, OUT.y, OUT.z, 3, 1.4, 1.35, 1.25, 0.8);
      for (let i = 0; i <= 120; i++) {   // 2.5 nm apart, so the colours merge into one continuous band
        const nm = 400 + i * 2.5, col = waveRGB(nm), dy = lerp(-3.4, -1.0, i / 120);   // bend: violet lowest
        const end = p3(SCREEN_X, OUT.y + dy * 0.9 + 1.6, 0), e = p3(lerp(OUT.x, end.x, kFan), lerp(OUT.y, end.y, kFan), 0);
        lb.seg(OUT.x, OUT.y, OUT.z, e.x, e.y, e.z, 3.2, col[0] * 0.62, col[1] * 0.62, col[2] * 0.62, 0.55);
      }
    }
    this.prism(lb, kIn);
    // the title over the colours, on the downbeat after the light splits
    const kT = prog(t, 4.62, 5.6, ease.outCubic) * (1 - prog(t, this.ctx.end - 0.35, this.ctx.end));
    this.lb.render(renderer, out, v.cam); this.lb.clear();
    this.title.draw(renderer, out, v, p3(3.2, 2.7, 0.2), lerp(7.2, 7.8, kT), { I: kT * 1.1 });
  }

  /** Glass edges: the two triangles and the three long edges (the faces are the glass mesh). */
  prism(lb: this['lb'], k: number) {
    const P = (i: number, z: number): P3 => p3(TRI[i]![0], TRI[i]![1], z);
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      for (const z of [-PZ, PZ]) { const a = P(i, z), b = P(j, z); lb.seg(a.x, a.y, a.z, b.x, b.y, b.z, 1.6, 0.85, 0.95, 1.1, 0.45 * k); }
      const a = P(i, -PZ), b = P(i, PZ);
      lb.seg(a.x, a.y, a.z, b.x, b.y, b.z, 1.3, 0.75, 0.82, 0.9, 0.4 * k);
    }
  }

  override overlay(c: C2, f: Frame, v: View) {
    const k = prog(f.t, 5.4, 6.4, ease.outCubic) * (1 - prog(f.t, this.ctx.end - 0.35, this.ctx.end));
    if (k <= 0) return;
    c.save();
    c.globalAlpha = k; c.textAlign = 'center';
    c.font = font(F.mono(500), 22); c.letterSpacing = '8px';
    c.fillStyle = rgba('bone', 0.9);
    c.font = font(F.mono(500), 26); c.letterSpacing = '6px';
    const q = v.proj(p3(3.2, 1.95, 0.2));   // under the title, in the world
    if (q) c.fillText('AN INTRODUCTION TO ASTRONOMY · TWELVE WEEKS', q.x, q.y);
    c.restore();
  }

  override post(f: Frame): PostOverrides {
    return { bloom: 0.75, grain: 0.024, vignette: 0.42, fade: 1 - clamp(f.t / 0.6) };
  }
}
