// A galaxy image laid in the shared 3D world as a glowing disc a few layers thick, so the camera can fly over it: the
// Hubble image of M101 (NASA/ESA, heic0602a) by default, or our Milky Way (NASA/JPL-Caltech/ESO/R. Hurt, eso1339e:
// an artist's impression from Spitzer and other surveys, as no one can photograph it from outside). It also hands out
// star positions sampled from its own light (bright blue arm regions for young stars, the yellow bulge for old ones).
// insideOut: the disc assembles from the centre outwards as it ages (the bulge and bar first, then a disc whose edge
// grows outward with a front of young blue star formation), the way disc galaxies like ours formed.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { View, P3 } from './_world';

const VERT = /* glsl */ `
in vec3 position; in vec2 uv;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
in vec2 vUv;
uniform sampler2D uTex; uniform float uI, uAge, uLayer, uAspect, uIO, uR0, uR1, uBar, uSp, uRb;
vec2 rot2(vec2 q, float a) { float ca = cos(a), sa = sin(a); return vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y); }
void main() {
  vec2 q = (vUv - 0.5) * vec2(1.0, 1.0 / uAspect);
  // patterns turn rigidly: the bar (r < uRb) by uBar, the spiral region by uSp (radians, in the sense of rotation:
  // clockwise seen from the north Galactic pole). The two are cross-faded over 0.7–1.45 uRb (not an angle blend,
  // which shears the image into a false ring at the bar's end once the two angles differ).
  float rr0 = length(q) * 2.0, wSp = smoothstep(uRb * 0.7, uRb * 1.45, rr0);
  vec2 uvB = rot2(q, uBar) * vec2(1.0, uAspect) + 0.5, uvS = rot2(q, uSp) * vec2(1.0, uAspect) + 0.5;
  vec3 c = mix(toLinear(texture(uTex, uvB).rgb), toLinear(texture(uTex, uvS).rgb), wSp);
  float r = length(q) * 2.0;
  // radial fade, and a feather at the texture's own edges (a landscape image never reaches r = uR0 at top/bottom)
  vec2 e = min(vUv, 1.0 - vUv);
  float mask = smoothstep(uR0, uR1, r) * smoothstep(0.0, 0.16, min(e.x, e.y));
  // the disc assembles over time: patches switch on as the galaxy ages (0 → 1)
  float n = fbm(vec2(vUv * 9.0), 3) * 0.5 + 0.5;
  float th = 0.55 * n + 0.45 * r;
  float reveal = smoothstep(th - 0.3, th + 0.25, uAge * 1.25) * (0.35 + 0.65 * smoothstep(0.0, 1.0, uAge));
  float front = 0.0;
  if (uIO > 0.5) {
    // inside-out: everything within the growing radius Rg has formed; a ragged edge; young blue light at the edge
    float Rg = galR(uAge), rr = r + 0.07 * (n - 0.5);
    reveal = smoothstep(Rg + 0.05, Rg - 0.07, rr) * (0.45 + 0.55 * smoothstep(0.0, 0.5, uAge));
    front = exp(-pow((rr - Rg + 0.04) / 0.07, 2.0)) * smoothstep(0.08, 0.2, Rg) * (1.0 - smoothstep(0.85, 1.0, uAge));
  }
  // thicker layers keep only the bright, blue arm light
  float arm = smoothstep(0.08, 0.35, c.b) * (1.0 - smoothstep(0.0, 1.0, 0.0));
  float w = mix(1.0, arm * 0.5, uLayer);
  vec3 col = c * 1.6 * mask * (reveal + front * 0.4) * w * uI * mix(vec3(1.0), vec3(0.6, 0.85, 1.5), front);
  fragColor = vec4(col, 1.0);
}`;

// The Milky Way as a 3D volume (vol option): ray-marched through a slab |z| < 3 kpc. The column light of every pixel
// is the face-on image itself (spirals, HII regions and dust lanes kept exactly); only how it spreads in height is new:
// - old stars: the vertical shape from dgdp (tools/make_mw3d.py): the user's TNG50-trained deprojection of the image's
//   red light, its disc thickness calibrated to h_z(R0) = 0.46 kpc sech^2 = thin 0.30 + thick 0.90 kpc exponential discs
//   [Bland-Hawthorn & Gerhard 2016]; inside R ~ 4.5 kpc the boxy/peanut (X) bulge of the Shen et al. (2010) N-body Milky Way,
//   turned onto the image's bar; all the bar's light (full resolution) takes that shape;
// - the warp: the mid-plane rises 0.03 (R - 9 kpc)^2 kpc (~1 kpc at 15 kpc [Chen+19; Poggio+20], the same law as hook3,
//   here at true scale), north toward l = 90 deg (-x in this frame), south toward l = 270 deg; nodes on the Sun-centre line;
// - young light (bright knots, HII regions): exponential, h = 0.05 kpc (OB stars ~45 pc [Reed 2000]); dust: exponential, h = 0.134 kpc
//   [Drimmel & Spergel 2001], tau from the image's own dark lanes. Light is boosted by the face-on dust loss so the
//   face-on view still matches the image; edge-on, the same dust becomes the dark mid-plane lane.
const VOL_VERT = /* glsl */ `
in vec3 position;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vPos;
void main() { vPos = position; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const VOL_FRAG = /* glsl */ `
precision highp sampler3D;
in vec3 vPos;
uniform sampler2D uTex, uAux; uniform sampler3D uVol;
uniform vec3 uCam;
uniform float uI, uFade, uAspect, uR0, uR1, uBar, uSp, uRb, uHs, uKpl, uZmax, uPix, uTexN;
vec2 rot2(vec2 q, float a) { float ca = cos(a), sa = sin(a); return vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y); }
vec2 imgUv(vec2 p) { return vec2(p.x * 0.5 + 0.5, -p.y * uAspect * 0.5 + 0.5); }
void main() {
  vec3 ro = uCam, rd = normalize(vPos - uCam);
  vec3 bmax = vec3(1.0, uHs, 1.0 / uAspect);
  vec3 inv = 1.0 / rd, ta3 = (-bmax - ro) * inv, tb3 = (bmax - ro) * inv;
  vec3 tlo = min(ta3, tb3), thi = max(ta3, tb3);
  float t0 = max(max(max(tlo.x, tlo.y), tlo.z), 0.0), t1 = min(min(thi.x, thi.y), thi.z);
  if (t1 <= t0) discard;
  // steps of at most 0.05 kpc in height and 0.3 kpc along the plane, so the 0.1 kpc layers are resolved at any angle
  float dmax = min(0.05 / max(abs(rd.y), 1e-4), 0.3 / max(length(rd.xz), 1e-4)) / uKpl;
  int N = int(min(ceil((t1 - t0) / dmax), 256.0));
  float dt = (t1 - t0) / float(N), dsk = dt * uKpl;
  float jit = 0.35 + 0.3*hash12(gl_FragCoord.xy);
  // one mip level for the whole ray, from the pixel footprint at the middle of the segment
  float lod = log2(max(1.0, 0.5 * (t0 + t1) * uPix * uTexN * 0.5));
  vec3 C = vec3(0.0); float T = 1.0;
  for (int i = 0; i < 256; i++) {
    if (i >= N) break;
    vec3 p = ro + rd * (t0 + (float(i) + jit) * dt);
    vec2 vUv = imgUv(p.xz);
    vec2 q = (vUv - 0.5) * vec2(1.0, 1.0 / uAspect);
    float r = length(q) * 2.0;
    vec2 e = min(vUv, 1.0 - vUv);
    float mask = smoothstep(uR0, uR1, r) * smoothstep(0.0, 0.16, min(e.x, e.y));
    if (mask <= 0.0) continue;
    // the patterns turn rigidly (bar by uBar, spiral by uSp), cross-faded at the bar's end as in the flat version
    float wSp = smoothstep(uRb * 0.7, uRb * 1.45, r);
    vec2 uvB = rot2(q, uBar) * vec2(1.0, uAspect) + 0.5, uvS = rot2(q, uSp) * vec2(1.0, uAspect) + 0.5;
    vec2 uv = wSp < 0.5 ? uvB : uvS;   // for the vertical-shape lookup
    vec3 c = toLinear(textureLod(uTex, uvB, lod).rgb), cs = toLinear(textureLod(uTex, uvB, max(lod, 7.0)).rgb);
    vec2 ax = vec2(textureLod(uAux, uvB, max(1.8, lod - 1.64)).r, textureLod(uAux, uvB, max(0.0, lod - 1.64)).g);  // preserve resolved dust lanes
    if (wSp > 0.0) {
      c = mix(c, toLinear(textureLod(uTex, uvS, lod).rgb), wSp);
      cs = mix(cs, toLinear(textureLod(uTex, uvS, max(lod, 7.0)).rgb), wSp);
      ax = mix(ax, vec2(textureLod(uAux, uvS, max(1.8, lod - 1.64)).r, textureLod(uAux, uvS, max(0.0, lod - 1.64)).g), wSp);
    }
    // Recover local contrast from the same photograph at adjacent mip levels.
    vec3 local = toLinear(textureLod(uTex,uvB,lod+1.55).rgb);
    if (wSp > 0.) local = mix(local,toLinear(textureLod(uTex,uvS,lod+1.55).rgb),wSp);
    c = max(c + 0.36*(c-local),0.) * 1.6 * mask;
    // old stars are smooth: only the image blurred to ~1.5 kpc (mip 7) gets the thick dgdp shape; the fine detail
    // (arm ridges, clumps; negative in gaps and lanes) and the young knots sit in the thin layer; they add up to the image.
    cs *= 0.85 * 1.6 * mask;
    vec2 pk = p.xz * uKpl;
    // the bar/bulge: its yellow (old-star) light, at full resolution, takes the thick peanut shape; the blue ring and
    // arm light around the bar stays in the thin layer
    float Rk = length(pk), wB = (1.0 - smoothstep(3.5, 5.0, Rk)) * smoothstep(0.0, 0.12, (c.r - c.b) / max(c.r, 1e-3));
    // dust: the image's dark lanes + a smooth dust disc, tau_face = 0.24 at R0 (about 1 mag/kpc of V extinction in the
    // mid-plane near the Sun), scale length 0.28 R0 = 2.3 kpc [Drimmel & Spergel 2001]; edge-on it hides the plane and
    // leaves the bulge's peanut lobes above and below the lane
    float tau = ax.r * 4.0 + min(3.0, 0.24 * exp(-(Rk - 8.178) / 2.3)) * mask, yng = ax.g * (1.0 - wB);
    cs = mix(cs, c, wB);
    float zw = 0.03 * pow(max(Rk - 9.0, 0.0), 2.0) * (-pk.x / max(Rk, 1e-3));
    float zk = abs(p.y * uKpl - zw);
    float fOld = texture(uVol, vec3(uv, min(zk / uZmax, 1.0))).r * step(zk, uZmax);
    float fY = exp(-zk / 0.05) * 10.0, fD = exp(-zk / 0.134) / 0.268;
    float corrO = 2.0 / (1.0 + exp(-tau)), corrY = tau > 1e-3 ? tau / (1.0 - exp(-tau)) : 1.0;
    vec3 em = cs * (1.0 - yng) * fOld * corrO + (c - cs * (1.0 - yng)) * fY * corrY;
    float a = tau * fD * dsk;
    C += T * em * dsk * (a > 1e-4 ? (1.0 - exp(-a)) / a : 1.0);
    T *= exp(-a);
    if (T < 0.01) break;
  }
  // camera exposure from the elevation above the disc (edge-on, lines of sight are ~10x longer), then a soft knee
  float elev = abs(uCam.y) / max(length(uCam), 1e-4);
  C = max(C, 0.0) * uI * mix(0.35, 1.0, smoothstep(0.03, 0.5, elev));
  // log knee above 0.7: never white-out, but a brighter bulge still reads brighter than the disc
  float L = dot(C, vec3(0.2126, 0.7152, 0.0722));
  if (L > 0.7) C *= (0.7 + 0.3 * log(1.0 + (L - 0.7) / 0.3)) / L;
  fragColor = vec4(C, 1.0 - (1.0 - T) * uFade);
}`;

export type GalStar = { x: number; z: number; b: number; blue: number };
/** Inside-out: the radius (1 = the image's edge) within which the disc has formed, at age 0..1 of the galaxy's life. */
export const galR = (age: number) => 0.1 + 0.85 * Math.pow(Math.min(1, Math.max(0, age)), 0.7);
const GALR_GLSL = `float galR(float a) { return 0.1 + 0.85 * pow(clamp(a, 0.0, 1.0), 0.7); }`;

export class Galaxy {
  scene = new THREE.Scene();
  layers: THREE.Mesh[] = [];
  mat: THREE.RawShaderMaterial[] = [];
  aspect = 4000 / 3127;
  ready: Promise<void>;
  stars: GalStar[] = [];
  volMat: THREE.RawShaderMaterial | null = null;
  vol: THREE.Mesh | null = null;
  /** vol: folder with mw_vshape.bin, mw_aux.png, mw3d_meta.json (tools/make_mw3d.py) -> draw as a 3D volume. */
  constructor(url = '/assets/local/milkyway_hurt.jpg', o: { insideOut?: boolean; mask?: [number, number]; vol?: string } = {}) {
    const ld = new THREE.TextureLoader();
    this.ready = ld.loadAsync(url).then(async (tx) => {
      tx.anisotropy = 8; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.needsUpdate = true;
      const img = tx.image as HTMLImageElement;
      this.aspect = img.width / img.height;
      if (o.vol) {
        const [aux, buf, meta] = await Promise.all([ld.loadAsync(`${o.vol}/mw_aux.png`), fetch(`${o.vol}/mw_vshape.bin`).then((r) => r.arrayBuffer()),
          fetch(`${o.vol}/mw3d_meta.json`).then((r) => r.json() as Promise<{ grid: [number, number, number]; half_width_kpc: number; zmax_kpc: number }>)]);
        aux.generateMipmaps = true; aux.minFilter = THREE.LinearMipmapLinearFilter; aux.colorSpace = THREE.NoColorSpace; aux.needsUpdate = true;
        const [nu, nv, nz] = meta.grid;
        const v3 = new THREE.Data3DTexture(new Uint16Array(buf), nu, nv, nz);
        v3.type = THREE.HalfFloatType; v3.format = THREE.RedFormat; v3.minFilter = v3.magFilter = THREE.LinearFilter;
        v3.wrapS = v3.wrapT = v3.wrapR = THREE.ClampToEdgeWrapping; v3.unpackAlignment = 1; v3.needsUpdate = true;
        const Hs = (meta.zmax_kpc + 2.5) / meta.half_width_kpc;  // + room for the warp (2.4 kpc at R = 18 kpc)
        const m = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: `precision highp float;
${VOL_VERT}`,
          fragmentShader: `precision highp float;
precision highp int;
out vec4 fragColor;
${GLSL_COMMON}
${VOL_FRAG}`,
          uniforms: { uTex: { value: tx }, uAux: { value: aux }, uVol: { value: v3 }, uCam: { value: new THREE.Vector3() }, uI: { value: 1 }, uFade: { value: 1 },
            uAspect: { value: this.aspect }, uBar: { value: 0 }, uSp: { value: 0 }, uRb: { value: 0.27 }, uR0: { value: (o.mask ?? [0.76, 0.5])[0] }, uR1: { value: (o.mask ?? [0.76, 0.5])[1] },
            uHs: { value: Hs }, uKpl: { value: meta.half_width_kpc }, uZmax: { value: meta.zmax_kpc }, uPix: { value: 0.001 }, uTexN: { value: img.width } },
          transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide,
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
          blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2 * Hs, 2 / this.aspect), m);
        mesh.frustumCulled = false;
        this.vol = mesh; this.volMat = m; this.scene.add(mesh);
      }
      for (let k = 0; k < (o.vol ? 0 : 3); k++) {
        const m = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: `precision highp float;\n${VERT}`,
          fragmentShader: `precision highp float;\nprecision highp int;\nout vec4 fragColor;\n${GLSL_COMMON}\n${GALR_GLSL}\n${FRAG}`,
          uniforms: { uTex: { value: tx }, uI: { value: 1 }, uAge: { value: 1 }, uLayer: { value: k ? 1 : 0 }, uAspect: { value: this.aspect },
            uIO: { value: o.insideOut ? 1 : 0 }, uBar: { value: 0 }, uSp: { value: 0 }, uRb: { value: 0.27 }, uR0: { value: (o.mask ?? [0.76, 0.5])[0] }, uR1: { value: (o.mask ?? [0.76, 0.5])[1] } },
          transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        });
        const geo = new THREE.PlaneGeometry(2, 2 / this.aspect);
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, m);
        mesh.frustumCulled = false;
        mesh.position.y = [0, 0.012, -0.012][k]!;
        this.layers.push(mesh); this.mat.push(m); this.scene.add(mesh);
      }
      // sample star positions from the light
      const W2 = 240, H2 = Math.round(W2 / this.aspect);
      const cv = document.createElement('canvas'); cv.width = W2; cv.height = H2;
      const cx = cv.getContext('2d')!; cx.drawImage(img, 0, 0, W2, H2);
      const d = cx.getImageData(0, 0, W2, H2).data;
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let tries = 0; tries < 60000 && this.stars.length < 2500; tries++) {
        const i = Math.floor(rnd() * W2), j = Math.floor(rnd() * H2);
        const o = (j * W2 + i) * 4, r = d[o]! / 255, g = d[o + 1]! / 255, b = d[o + 2]! / 255;
        const L = (r + g + b) / 3;
        const x = (i / W2 - 0.5) * 2, z = (j / H2 - 0.5) * 2 / this.aspect;
        if (Math.hypot(x, z * this.aspect) > 0.9) continue;
        if (rnd() > L * 1.6) continue;
        this.stars.push({ x, z, b: L, blue: Math.max(0, b - r) });
      }
    });
  }
  /** Draw the galaxy centred at c, `size` world units across, turned by yaw, assembled to `age` (0..1). */
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, c: P3, size: number, o: { yaw?: number; I?: number; age?: number; tilt?: number; bar?: number; sp?: number } = {}) {
    if (!this.layers.length && !this.vol) return;
    this.scene.position.set(c.x, c.y, c.z);
    this.scene.scale.set(size / 2, size / 2, size / 2);
    this.scene.rotation.set(o.tilt ?? 0, o.yaw ?? 0, 0);
    this.scene.updateMatrixWorld(true);
    if (this.vol && this.volMat) {
      const u = this.volMat.uniforms, cam = view.cam as THREE.PerspectiveCamera;
      u.uCam!.value.copy(cam.position).applyMatrix4(this.vol.matrixWorld.clone().invert());
      u.uI!.value = o.I ?? 1; u.uFade!.value = Math.min(1, (o.I ?? 1) / 0.5); u.uBar!.value = o.bar ?? 0; u.uSp!.value = o.sp ?? 0;
      u.uPix!.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / out.height;  // radians per pixel
    }
    for (const m of this.mat) { m.uniforms.uI!.value = (o.I ?? 1) * (m.uniforms.uLayer!.value ? 0.35 : 1); m.uniforms.uAge!.value = o.age ?? 1; m.uniforms.uBar!.value = o.bar ?? 0; m.uniforms.uSp!.value = o.sp ?? 0; }
    renderer.setRenderTarget(out);
    renderer.render(this.scene, view.cam);
  }
  /** World position of a point given in the galaxy's own plane coordinates (x, z in −1..1). */
  at(gx: number, gz: number, c: P3, size: number, yaw = 0): P3 {
    const s = size / 2, x = gx * s, z = gz * s;
    return { x: c.x + x * Math.cos(yaw) + z * Math.sin(yaw), y: c.y, z: c.z - x * Math.sin(yaw) + z * Math.cos(yaw) };
  }
}

/** Milky Way pattern speeds [km/s/kpc]: bar 39 ± 3.5 (Portail+17), spiral arms ~22 (uncertain, 17–28; Gerhard 2011),
 *  the Sun's orbit v_c / R0 = 229 / 8.178 = 28.0 (Eilers+19; GRAVITY 2019). */
export const OMEGA = { bar: 39, spiral: 22, sun: 28.0 };
/** The bar and spiral angles once the Sun has gone `sunAngle` radians round (clockwise positive), for Galaxy.draw. */
export const patterns = (sunAngle: number) => ({ bar: (sunAngle * OMEGA.bar) / OMEGA.sun, sp: (sunAngle * OMEGA.spiral) / OMEGA.sun });
