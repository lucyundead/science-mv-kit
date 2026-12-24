// Keep the Blender materials, AO vertex colours and mesh normals intact in the linear HDR pass.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLSL_NOISE } from '../engine/glsl/common';
import type { P3, View } from './_world';

const studios = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
function reflections(renderer: THREE.WebGLRenderer) {
  let studio = studios.get(renderer);
  if (!studio) {
    const env = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
    studio = pmrem.fromScene(env).texture;
    studios.set(renderer, studio);
    pmrem.dispose();
    env.dispose();
  }
  return studio;
}

/** Set a world-space shadow radius for fixed lighting and pose. Leave it zero for tracking models. */
export class PbrModel {
  private scene = new THREE.Scene();
  private rig = new THREE.Group();
  private pivot = new THREE.Group();
  private key = new THREE.DirectionalLight(0xfff1dc);
  private rim = new THREE.DirectionalLight(0x9acaff);
  ready: Promise<void>;

  constructor(url: string, private radius = 0) {
    this.rim.position.set(-0.55, 0.32, -1);
    this.scene.add(this.rig, this.key, this.key.target, this.rim);
    this.rig.add(this.pivot);
    // Fixed sets have fixed lighting. Tracking dishes use baked occlusion at their small screen size.
    if (radius) {
      this.key.castShadow = true;
      const sh = this.key.shadow;
      sh.mapSize.set(2048, 2048);
      sh.camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.01, 4 * radius);
      sh.normalBias = radius * 0.0015;
      sh.bias = -0.00016;
      sh.autoUpdate = false;
      sh.needsUpdate = true;
    }
    this.ready = new GLTFLoader().loadAsync(url).then(({ scene }) => {
      scene.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        m.castShadow = m.receiveShadow = !!radius;
        const mat: THREE.MeshStandardMaterial = m.material;
        mat.side = THREE.DoubleSide;
        // Roll off the HDR reflections before the music video's strong bloom pass.
        const surface = mat.name;
        mat.customProgramCacheKey = () => ['rock','gold','window','zinc','shield','shield_top'].includes(surface) ? surface : 'paint';
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = 'varying vec3 localP;\n' + shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\n localP = position;');
          shader.fragmentShader = 'varying vec3 localP;\n' + GLSL_NOISE + shader.fragmentShader;
          const finish = surface === 'rock' ? `
            vec3 q = localP * vec3(0.65,1.6,0.65);
            float strata = fbm(q + 0.4*snoise(q*0.3),5);
            float grit = snoise(q*5.0);
            diffuseColor.rgb *= (0.63+0.64*strata+0.24*grit)*smoothstep(-17.,-1.,q.y);
            float foundation = min(length(localP.xz)-14.2, length(max(abs(localP.xz-vec2(31.,-3.))-vec2(17.5,11.),0.)));
            diffuseColor.rgb *= mix(0.24,1.,smoothstep(0.,2.8,foundation));
            normal = normalize(normal + 0.28*vec3(grit,strata,0.));
          ` : surface === 'zinc' ? `
            float seam = abs(fract(localP.y * 1.6)-0.5);
            diffuseColor.rgb *= 0.79+0.18*smoothstep(0.0,0.14,seam)+0.07*snoise(localP*vec3(2.,0.16,2.));
          ` : surface === 'window' ? `
            vec3 reflected = reflect(-normalize(vViewPosition),normal);
            diffuseColor.rgb += vec3(0.07,0.18,0.34)*smoothstep(-0.3,0.22,reflected.y);
          ` : surface.startsWith('shield') ? `
            vec3 p = localP*vec3(1.4,0.6,1.0);
            vec2 fold = vec2(fbm(p*2.,3),fbm(p*2.+9.,3));
            normal = normalize(normal+vec3(fold*0.21,0.));
          ` : surface === 'gold' ? '' : `
            diffuseColor.rgb *= 0.96+0.055*snoise(localP*6.0)+0.045*snoise(localP*21.0);
          `;
          shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n'+finish);
          // Broad strip reflections separate the polished facets from the matte backplane.
          const reflection = surface === 'gold' ? `
            vec3 bounced = reflect(-normalize(vViewPosition), normal);
            float x = bounced.x+0.52*bounced.y;
            float band = exp(-28.0*abs(x-0.38))+0.53*exp(-13.0*abs(x-0.68));
            outgoingLight *= (0.41 + 0.65*smoothstep(-0.1,0.68,x) + 3.8*band)*vec3(1.18,0.9,0.48);
          ` : surface.startsWith('shield') ? 'outgoingLight *= vec3(0.33,0.34,0.41);' : '';
          shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
            ${reflection}
            float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
            if (peak > 0.55) outgoingLight *= (0.55 + 0.65 * (1.0 - exp((0.55 - peak) / 0.65))) / peak;
            #include <opaque_fragment>`);
        };
      });
      this.pivot.add(scene);
    });
  }

  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View,
    o: { at: P3; yaw?: number; s?: number; key: P3; I?: number; fill: number; tilt?: number; pivotY?: number; orient?: THREE.Matrix3 }) {
    const I = o.I ?? 1;
    if (I <= 0 || !this.pivot.children.length) return;
    this.rig.position.copy(o.at);
    this.rig.scale.setScalar(o.s ?? 1);
    this.rig.rotation.set(0, o.yaw ?? 0, 0);
    if (o.orient) this.rig.quaternion.premultiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().setFromMatrix3(o.orient)));
    this.pivot.position.y = o.pivotY ?? 0;
    this.pivot.children[0]!.position.y = -this.pivot.position.y;
    this.pivot.rotation.x = o.tilt ?? 0;
    this.key.target.position.copy(o.at);
    this.key.position.copy(o.key).normalize().multiplyScalar(2 * (this.radius || 1)).add(o.at);
    this.key.intensity = 3.1 * I;
    this.rim.intensity = 1.95 * I;
    this.scene.environment = reflections(renderer);
    this.scene.environmentRotation.set(0.23, 0.55, -0.32);
    this.scene.environmentIntensity = o.fill * I;
    const enabled = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = !!this.radius;
    renderer.setRenderTarget(out);
    try { renderer.render(this.scene, view.cam); }
    finally { renderer.shadowMap.enabled = enabled; }
  }
}
