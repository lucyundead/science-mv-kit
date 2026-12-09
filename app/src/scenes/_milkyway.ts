// The real night sky: ESO's Milky Way panorama (eso0932a, S. Brunier; the southern sky photographed from La Silla,
// Chile; CC BY 4.0) on the sky of a scene. The panorama is equirectangular in galactic coordinates (l = 0 at the
// centre, l growing to the left, b up): checked against the LMC, SMC and the Orion Nebula. For each pixel the view ray
// is turned into galactic l, b for the place's latitude and sidereal time, so the Galactic centre stands where Sgr A*
// really is (the scenes' tags use the same altAz). Added over the scene's background before the ground is drawn.
import * as THREE from 'three';
import { FW, FH, FSPass } from '../engine/gl';
import { altAz, eqVecR, galToEq, horVec } from './_sky';
import { frameTan, type P3, type View } from './_world';

const FRAG = /* glsl */ `
uniform vec3 uCamR, uCamU, uCamF, uGx, uGy, uGz, uGlow; uniform float uTan, uI, uBlack, uSat, uFull;
uniform sampler2D uTex;
void main() {
  vec2 ndc = (FRAG_PX / vec2(${FW.toFixed(1)}, ${FH.toFixed(4)})) * 2.0 - 1.0;
  vec3 rd = normalize(uCamF + ndc.x * ${(FW / FH).toFixed(6)} * uTan * uCamR + ndc.y * uTan * uCamU);
  vec3 g = vec3(dot(rd, uGx), dot(rd, uGy), dot(rd, uGz));
  float l = atan(g.y, g.x), b = asin(clamp(g.z, -1.0, 1.0));
  vec2 uv = vec2(fract(0.5 - l / 6.2831853), 0.5 + b / 3.1415927);
  // the seam at l = 180°: sample with the derivatives of an unwrapped coordinate so mipmapping does not smear it
  vec2 uw = vec2(0.5 - l / 6.2831853, uv.y);
  vec3 c = toLinear(textureGrad(uTex, uv, dFdx(uw), dFdy(uw)).rgb);
  c = max(c - uBlack, 0.0) / (1.0 - uBlack);
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(y), c, uSat);
  // the horizon: the air dims the stars near it (skipped in full 360 space mode)
  float up = rd.y;
  float hMask = mix(smoothstep(-0.02, 0.18, up) * (0.55 + 0.45 * smoothstep(0.0, 0.5, up)), 1.0, uFull);
  c *= hMask;
  vec3 glow = uGlow * exp(-max(up, 0.0) / 0.09) * smoothstep(-0.03, 0.0, up) * (1.0 - uFull);
  fragColor = vec4(c * uI + glow, 1.0);
}`;

let tex: Promise<THREE.Texture> | null = null;

export class MilkyWay {
  pass: FSPass;
  ready: Promise<void>;
  constructor() {
    this.pass = new FSPass(FRAG, {
      uCamR: { value: new THREE.Vector3() }, uCamU: { value: new THREE.Vector3() }, uCamF: { value: new THREE.Vector3() }, uTan: { value: 0.3 },
      uGx: { value: new THREE.Vector3() }, uGy: { value: new THREE.Vector3() }, uGz: { value: new THREE.Vector3() },
      uI: { value: 1 }, uBlack: { value: 0.012 }, uSat: { value: 0.8 }, uFull: { value: 0 }, uTex: { value: null }, uGlow: { value: new THREE.Vector3() },
    }, { blending: THREE.AdditiveBlending, transparent: true });
    tex ??= new THREE.TextureLoader().loadAsync('/assets/local/eso0932a.jpg').then((t) => {
      t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping;
      return t;
    });
    this.ready = tex.then((t) => { this.pass.u.uTex!.value = t; });
  }
  /** Draw the sky for latitude lat and local sidereal time lst (degrees). toScene maps a horizon vector (x east, y up,
   *  z south) into the scene's frame. I: brightness; sat: colour saturation (0 grey, 1 the photo's). */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, lat: number, lst: number,
    o: { toScene?: (h: P3) => P3; I?: number; sat?: number; black?: number; glow?: [number, number, number] } = {}) {
    if (!this.pass.u.uTex!.value || (o.I ?? 1) <= 0) return;
    const ts = o.toScene ?? ((h: P3) => h), u = this.pass.u;
    // the scene vectors of the galactic axes: l = 0, l = 90°, b = 90°
    const ax = (l: number, b: number) => { const e = galToEq(l, b), h = altAz(e.ra, e.dec, lat, lst), q = ts(horVec(h.alt, h.az)); return new THREE.Vector3(q.x, q.y, q.z); };
    (u.uGx!.value as THREE.Vector3).copy(ax(0, 0)); (u.uGy!.value as THREE.Vector3).copy(ax(90, 0)); (u.uGz!.value as THREE.Vector3).copy(ax(0, 90));
    (u.uCamR!.value as THREE.Vector3).copy(view.r); (u.uCamU!.value as THREE.Vector3).copy(view.u); (u.uCamF!.value as THREE.Vector3).copy(view.f);
    u.uTan!.value = frameTan(view.c.fov);
    u.uI!.value = o.I ?? 1; u.uSat!.value = o.sat ?? 0.8; u.uBlack!.value = o.black ?? 0.012; u.uFull!.value = 0;
    (u.uGlow!.value as THREE.Vector3).set(...(o.glow ?? [0, 0, 0]));
    this.pass.render(renderer, out);
  }
  /** Full sky in the equatorial frame of _sky.eqVec (+y = north celestial pole), so the photo lines up with stars
   *  placed by RA and Dec (galToEq, Hipparcos matrix). */
  drawEq(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, o: { I?: number; sat?: number; black?: number } = {}) {
    if (!this.pass.u.uTex!.value || (o.I ?? 1) <= 0.002) return;
    const u = this.pass.u, ax = (l: number, b: number) => { const e = galToEq(l, b), q = eqVecR(e.ra, e.dec); return new THREE.Vector3(q.x, q.y, q.z); };
    (u.uGx!.value as THREE.Vector3).copy(ax(0, 0)); (u.uGy!.value as THREE.Vector3).copy(ax(90, 0)); (u.uGz!.value as THREE.Vector3).copy(ax(0, 90));
    (u.uCamR!.value as THREE.Vector3).copy(view.r); (u.uCamU!.value as THREE.Vector3).copy(view.u); (u.uCamF!.value as THREE.Vector3).copy(view.f);
    u.uTan!.value = frameTan(view.c.fov);
    u.uI!.value = o.I ?? 1; u.uSat!.value = o.sat ?? 0.92; u.uBlack!.value = o.black ?? 0.008; u.uFull!.value = 1;
    (u.uGlow!.value as THREE.Vector3).set(0, 0, 0);
    this.pass.render(renderer, out);
  }
  /** Full 360-degree space sky in Galactic coordinates (no ground horizon cutoff): +y = NGP (b=+90). */
  drawSpace(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View,
    o: { yaw?: number; I?: number; sat?: number; black?: number } = {}) {
    if (!this.pass.u.uTex!.value || (o.I ?? 1) <= 0.002) return;
    const u = this.pass.u, y = o.yaw ?? 0, cy = Math.cos(y), sy = Math.sin(y);
    // l=0 points along +x (rotated by yaw), l=90 along -z (clockwise MW convention), b=90 along +y
    (u.uGx!.value as THREE.Vector3).set(cy, 0, sy);
    (u.uGy!.value as THREE.Vector3).set(sy, 0, -cy);
    (u.uGz!.value as THREE.Vector3).set(0, 1, 0);
    (u.uCamR!.value as THREE.Vector3).copy(view.r); (u.uCamU!.value as THREE.Vector3).copy(view.u); (u.uCamF!.value as THREE.Vector3).copy(view.f);
    u.uTan!.value = frameTan(view.c.fov);
    u.uI!.value = o.I ?? 1; u.uSat!.value = o.sat ?? 0.92; u.uBlack!.value = o.black ?? 0.008; u.uFull!.value = 1;
    (u.uGlow!.value as THREE.Vector3).set(0, 0, 0);
    this.pass.render(renderer, out);
  }
}
