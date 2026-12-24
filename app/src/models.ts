import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FSPass, makeRT } from './engine/gl';
import { dishAim, PbrModel } from './scenes/_model';
import { Telescope8m } from './scenes/_telescope';
import { orbCam, p3, View } from './scenes/_world';

const status = document.querySelector('output')!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('nav button')];
const canvas = document.querySelector('canvas')!;

async function preview() {
  const renderer = new THREE.WebGLRenderer({ canvas });
  renderer.setSize(1920, 1080, false);
  renderer.autoClear = false;
  renderer.setClearColor(0, 0);
  const out = makeRT(1920, 1080, { samples: 4, pxScale: 1 });
  const display = new FSPass(`
    uniform sampler2D image;
    void main() {
      vec4 sampleColor = texture(image, vUv);
      float glow = exp(-5. * dot(vUv - .5, vUv - .5));
      vec3 bg = vec3(.0025,.004,.008) + glow * vec3(.021,.034,.052);
      fragColor = vec4(toSRGB(sampleColor.rgb + (1. - sampleColor.a) * bg), 1.);
    }`, { image: { value: out.texture } });

  const at = p3();
  const scope = new Telescope8m(at);
  const webb = new PbrModel('/assets/model/jwst.glb', 14);
  const base = new PbrModel('/assets/model/dish_base.glb');
  const dish = new PbrModel('/assets/model/dish_el.glb');
  const rubin = new PbrModel('/assets/model/rubin.glb', 82);
  await Promise.all([scope.ready, webb.ready, base.ready, dish.ready, rubin.ready]);

  const view = new View();
  const controls = new OrbitControls(view.cam, canvas);
  controls.enablePan = false;
  const shots = [
    orbCam(p3(0, -2.4, 0), .65, .61, 47),
    orbCam(p3(0, 2, 0), -.6, .32, 34),
    orbCam(p3(0, 6.8, 0), .48, .43, 29),
    orbCam(p3(11, 6, -12), .16, .30, 103),
  ];
  const { orient, yaw, tilt } = dishAim(p3(0, 1, 0), p3(-.35, .7, .65));
  const dishPose = { at, orient, yaw, key: p3(.75, .91, .45), fill: .46, I: .8 };
  let selected = 0;
  function draw() {
    renderer.setRenderTarget(out);
    renderer.clear();
    switch (selected) {
      case 0: scope.draw(renderer, out, view); break;
      case 1:
        webb.draw(renderer, out, view, { at, yaw: Math.PI, key: p3(-.45, .8, .55), fill: 1.18, I: .8 });
        break;
      case 2:
        base.draw(renderer, out, view, dishPose);
        dish.draw(renderer, out, view, { ...dishPose, tilt, pivotY: 7 });
        break;
      case 3:
        rubin.draw(renderer, out, view, { at, yaw: .86, key: p3(-.75, .42, .6), fill: .42, I: .84 });
    }
    display.render(renderer, null);
  }
  function select(i: number) {
    selected = i;
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    const shot = shots[i]!;
    view.set(shot, [.05, 2000]);
    controls.target.copy(shot.tgt);
    const distance = controls.getDistance();
    controls.minDistance = distance * .2;
    controls.maxDistance = distance * 3;
    controls.update();
    draw();
  }
  select(0);
  controls.addEventListener('change', draw);
  buttons.forEach((button, i) => button.onclick = () => select(i));
  document.querySelector('#reset')!.addEventListener('click', () => select(selected));
  status.value = 'Drag to orbit · Scroll or pinch to zoom';
}

preview().catch(error => { status.value = String(error); console.error(error); });
