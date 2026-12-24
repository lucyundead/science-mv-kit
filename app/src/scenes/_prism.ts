import * as THREE from 'three';
import type { MilkyWay } from './_milkyway';
import type { View } from './_world';

// the prism: an equilateral triangle in the x–y plane, extruded along z
const PR = 1.1, PZ = 0.9;
const TRI: [number, number][] = [0, 1, 2].map((i) => [PR * Math.sin((i * 2 * Math.PI) / 3), PR * Math.cos((i * 2 * Math.PI) / 3) - 0.2]);

const GLASS_V = /* glsl */ `precision highp float;
in vec3 position; in vec3 normal;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vN; out vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const GLASS_F = /* glsl */ `precision highp float;
in vec3 vN; in vec3 vW; out vec4 fragColor;
uniform sampler2D uBg, uTex; uniform vec2 uRes; uniform float uK; uniform vec3 cameraPosition, uGx, uGy, uGz;
const vec3 faces[5] = vec3[5](vec3(0,0,1),vec3(0,0,-1),vec3(0,-1,0),
  vec3(0.8660254,0.5,0),vec3(-0.8660254,0.5,0));
vec3 sky(vec3 d) {
  vec2 uv = vec2(0.5 - atan(dot(d,uGy),dot(d,uGx))/6.2831853, 0.5 + asin(clamp(dot(d,uGz),-1.,1.))/3.1415927);
  vec3 c = textureLod(uTex, uv, 0.7).rgb;
  return c*c*0.91;
}
vec3 through(vec3 ray, vec3 n, float index) {
  vec3 p = vW + vec3(0,0.2,0), d = refract(ray,n,1.0/index);
  float path = 0.0;
  for (int b=0; b<5; b++) {
    float t = 1e4;
    vec3 hit = n;
    for (int i=0; i<5; i++) {
      float slope = dot(d,faces[i]);
      if (slope <= 0.0001) continue;
      float h = (i<2 ? ${PZ} : ${PR/2}) - dot(p,faces[i]);
      if (h>0.00001 && h<t*slope) { t=h/slope; hit=faces[i]; }
    }
    path += t;
    p += d*t;
    vec3 outDir = refract(d,-hit,index);
    if (dot(outDir,outDir)>0.1) return sky(outDir)*exp(-path*vec3(0.135,0.058,0.04));
    d = reflect(d,hit);
  }
  return vec3(0.0);
}
void main() {
  vec3 n=normalize(vN), ray=normalize(vW-cameraPosition);
  float fres=0.042 + 0.958*pow(1.0-abs(dot(n,ray)),5.0);
  vec3 rgb=vec3(through(ray,n,1.51).r,through(ray,n,1.518).g,through(ray,n,1.532).b);
  vec3 r=reflect(ray,n);
  float streak=exp(-32.0*abs(r.y+0.31*r.x-0.14));
  float side = 0.45 - 0.8660254*abs(vW.x) - 0.5*vW.y;
  float bevel = exp(-105.*max(0.,min(side,vW.y+0.75)));
  vec3 refl=sky(r)+vec3(0.52,0.77,1.0)*(0.54+streak*3.7);
  vec3 col=mix(rgb,refl,fres);
  col += bevel * vec3(0.44,0.71,0.96) * (0.52+0.48*abs(r.x));
  col += vec3(0.16,0.32,0.46)*exp(-38.*max(0.,${PZ}-abs(vW.z)))*(1.-abs(n.z));
  fragColor=vec4(mix(texture(uBg,gl_FragCoord.xy/uRes).rgb,col,uK),1.);
}`;

function prismGeo() {
  const shape = new THREE.Shape(TRI.map(([x,y]) => new THREE.Vector2(x,y)));
  const lip = 0.019;
  return new THREE.ExtrudeGeometry(shape, { depth: 2*(PZ-lip), bevelSegments: 4, bevelThickness: lip,
    bevelOffset: -lip, bevelSize: lip }).translate(0,0,lip-PZ);
}

/** Fixed world-space prism at the origin. Draw the sky first into a separate background target. */
export class Prism {
  private scene = new THREE.Scene();
  private glass: THREE.RawShaderMaterial;

  constructor(sky: MilkyWay) {
    const u = sky.pass.u;
    this.glass = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: GLASS_V, fragmentShader: GLASS_F,
      uniforms: {
        uTex: u.uTex!, uGx: u.uGx!, uGy: u.uGy!, uGz: u.uGz!,
        uBg: { value: null }, uRes: { value: new THREE.Vector2() }, uK: { value: 0 },
      },
    });
    this.scene.add(new THREE.Mesh(prismGeo(), this.glass));
  }

  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, background: THREE.Texture, opacity = 1) {
    const u = this.glass.uniforms;
    u.uRes!.value.set(out.width, out.height);
    u.uBg!.value = background;
    u.uK!.value = opacity;
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    renderer.render(this.scene, view.cam);
  }
}
