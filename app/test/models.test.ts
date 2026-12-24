import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { earthSpin } from '../src/scenes/_earth';
import { dishAim } from '../src/scenes/_model';
import { mirrorGeo } from '../src/scenes/_telescope';
import { lonLat } from '../src/scenes/_planet';

const assets = path.resolve(import.meta.dir, '../../assets');

for (const [name, surfaces] of Object.entries({
  telescope8m: ['steel', 'machined'], jwst: ['gold', 'shield_top'],
  dish_base: ['grey'], dish_el: ['panel'], rubin: ['rock', 'window', 'zinc'],
})) {
  test(name + ' loads with normals, baked occlusion and named PBR surfaces', async () => {
    const data = await Bun.file(path.join(assets, 'model', name + '.glb')).arrayBuffer();
    const { scene } = await new GLTFLoader().parseAsync(data, '');
    const materials = new Set<string>();
    scene.traverse(mesh => {
      if (!(mesh instanceof THREE.Mesh)) return;
      const { position, normal, color } = mesh.geometry.attributes;
      expect(position.count).toBeGreaterThan(0);
      expect(normal.count).toBe(position.count);
      expect(color.count).toBe(position.count);
      expect(mesh.material.isMeshStandardMaterial).toBe(true);
      expect(mesh.material.vertexColors).toBe(true);
      materials.add(mesh.material.name);
    });
    for (const surface of surfaces) expect(materials.has(surface)).toBe(true);
  });
}

test('markers turn east with the globe and remain attached past the longitude seam', () => {
  const c = new THREE.Vector3(900, 0, 0);
  const t = 1 / (4 * 0.03);
  expect(lonLat(c, 1, 0, 0, earthSpin(t)).z).toBeCloseTo(-1);
  const marker = lonLat(c, 1, 155, -23, earthSpin(t));
  expect(c.distanceTo(marker)).toBeCloseTo(1);
  expect(new THREE.Vector3().copy(marker).distanceTo(lonLat(c, 1, -115, -23, 0))).toBeLessThan(1e-10);
});

test('dish tracking preserves handedness and aims above the local horizon', () => {
  const x = new THREE.Vector3(1, 0, 0), y = new THREE.Vector3(0, 1, 0);
  for (const lat of [-90, -89.99, -23, 37.1]) {
    const up = new THREE.Vector3().copy(lonLat(new THREE.Vector3(), 1, -67.8, lat, 0.131));
    for (const sign of [-1, 1]) {
      const target = up.clone().addScaledVector(x, 0.4 * sign).addScaledVector(y, 0.2).normalize();
      const { orient, yaw, tilt } = dishAim(up, target);
      expect(orient.determinant()).toBeCloseTo(1, 10);
      const axis = y.clone().applyAxisAngle(x, tilt).applyAxisAngle(y, yaw).applyMatrix3(orient);
      expect(axis.distanceTo(target)).toBeLessThan(1e-7);
    }
    expect(dishAim(up, up.clone().negate()).tilt).toBeCloseTo(82 * Math.PI / 180);
  }
});

test('convection textures and tracer paths cover the same 24 frames', () => {
  const file = (part: string) => readFileSync(path.join(assets, 'sim/convection/conv_' + part));
  const m = JSON.parse(file('meta.json').toString());
  expect(m.frames).toBe(24);
  expect(m.cols * m.rows).toBe(m.frames);
  expect(m.traces.length).toBeGreaterThan(0);
  for (const trace of m.traces) expect(trace.length).toBe(m.frames);
  for (const face of ['surface', 'front', 'side']) {
    const png = file(face + '.png');
    expect(png.readUInt32BE(16)).toBe(m.cols * (face === 'side' ? m.ny : m.nx));
    expect(png.readUInt32BE(20)).toBe(m.rows * (face === 'surface' ? m.ny : m.nz));
  }
});

test('the 8.2 m primary reflects axial rays to the prime focus 6.5 m above the vertex', () => {
  const { position, normal } = mirrorGeo().attributes;
  const point = new THREE.Vector3(), n = new THREE.Vector3(), ray = new THREE.Vector3();
  let inner = Infinity, outer = 0, error = 0;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i).normalize();
    const r = Math.hypot(point.x, point.z);
    inner = Math.min(inner, r);
    outer = Math.max(outer, r);
    ray.set(0, -1, 0).reflect(n);
    point.addScaledVector(ray, (6.5 - point.y) / ray.y);
    error = Math.max(error, Math.hypot(point.x, point.z));
  }
  expect(inner).toBeCloseTo(0.55, 5);
  expect(outer).toBeCloseTo(4.1, 5);
  expect(error).toBeLessThan(1e-6);
});
