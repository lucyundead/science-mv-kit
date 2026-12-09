// The empty lecture hall (elegy: "Too few young hands take up the chalk inside the lecture hall, while silent engines
// run the math and answer when you call"). Built in three.js, units metres: tiered rows of desks and seats rising to
// the back (+z), a slate blackboard at the front (z ≈ 0) with GALACTIC DYNAMICS in chalk, a ceiling projector whose
// beam lights a screen to the right of the board. The board and the screen are canvas textures redrawn per frame by
// the scene (chalk being written; the screen's slides). No people: the seats are empty.
import * as THREE from 'three';
import type { View } from './_world';

export class LectureHall {
  scene = new THREE.Scene();
  board = document.createElement('canvas');
  screen = document.createElement('canvas');
  boardTex: THREE.CanvasTexture;
  screenTex: THREE.CanvasTexture;
  mats: THREE.Material[] = [];
  beam: THREE.MeshBasicMaterial;
  screenMat: THREE.MeshBasicMaterial;
  constructor() {
    this.board.width = 2048; this.board.height = 768;
    this.screen.width = 1280; this.screen.height = 720;
    this.boardTex = new THREE.CanvasTexture(this.board); this.boardTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex = new THREE.CanvasTexture(this.screen); this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.boardTex.anisotropy = 4; this.screenTex.anisotropy = 4;
    const std = (color: number, rough: number, metal = 0, map?: THREE.Texture) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, map: map ?? null });
      this.mats.push(m); return m;
    };
    const wood = std(0x5a3a22, 0.62), woodDark = std(0x3a2616, 0.7), seat = std(0x5b1f1c, 0.85), wall = std(0x2b2a2e, 0.95);
    const floor = std(0x3d3630, 0.9), frame = std(0x6e6a62, 0.5, 0.3), metal = std(0x8a8c90, 0.35, 0.8);
    const slate = new THREE.MeshStandardMaterial({ map: this.boardTex, roughness: 0.92, metalness: 0 });
    this.mats.push(slate);
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false });
    this.mats.push(this.screenMat);
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); this.scene.add(b); return b;
    };
    // room: floor, front wall, side walls, ceiling (width 18 m, depth 20 m)
    box(18, 0.1, 22, floor, 0, -0.05, 10);
    box(18, 9, 0.2, wall, 0, 4.5, -0.6);
    box(0.2, 9, 22, wall, -9, 4.5, 10); box(0.2, 9, 22, wall, 9, 4.5, 10);
    box(18, 0.2, 22, wall, 0, 8.2, 10);
    // the lecturer's bench at the front
    box(4.2, 0.95, 0.9, wood, -1.0, 0.475, 2.2);
    // tiered rows: 9 rows, each 1.05 m deep and 0.32 m higher; long desk + 12 seats per side of a central aisle
    const seatGeo = new THREE.BoxGeometry(0.5, 0.08, 0.48), backGeo = new THREE.BoxGeometry(0.5, 0.55, 0.06);
    for (let r = 0; r < 9; r++) {
      const z = 4.6 + r * 1.05, y0 = r * 0.32;
      box(17.6, y0 + 0.02, 1.05, woodDark, 0, (y0 + 0.02) / 2, z + 0.2);
      for (const side of [-1, 1]) {
        const xc = side * 4.6;
        box(7.4, 0.06, 0.42, wood, xc, y0 + 0.76, z - 0.22);          // desk top
        box(7.4, 0.72, 0.04, woodDark, xc, y0 + 0.38, z - 0.02);      // desk front panel (faces the board)
        for (let s = 0; s < 12; s++) {
          const x = xc - 3.4 + s * 0.62;
          const st = new THREE.Mesh(seatGeo, seat); st.position.set(x, y0 + 0.45, z + 0.3); this.scene.add(st);
          const bk = new THREE.Mesh(backGeo, seat); bk.position.set(x, y0 + 0.74, z + 0.53); bk.rotation.x = -0.12; this.scene.add(bk);
        }
      }
    }
    // blackboard (8.4 × 3.15 m) with a frame and a chalk ledge
    const bw = 8.4, bh = 3.15, bx = -1.6, by = 2.55;
    const b = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), slate); b.position.set(bx, by, -0.48); this.scene.add(b);
    box(bw + 0.16, 0.08, 0.06, frame, bx, by + bh / 2 + 0.04, -0.47); box(bw + 0.16, 0.08, 0.06, frame, bx, by - bh / 2 - 0.04, -0.47);
    box(0.08, bh + 0.16, 0.06, frame, bx - bw / 2 - 0.04, by, -0.47); box(0.08, bh + 0.16, 0.06, frame, bx + bw / 2 + 0.04, by, -0.47);
    box(bw, 0.05, 0.16, frame, bx, by - bh / 2 - 0.1, -0.4);
    const chalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8), std(0xf2efe6, 0.9));
    chalk.rotation.z = Math.PI / 2; chalk.position.set(bx + 2.2, by - bh / 2 - 0.06, -0.38); this.scene.add(chalk);
    // projection screen to the right (3.6 × 2.03 m, 16:9) and the ceiling projector
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.025), this.screenMat); sc.position.set(5.6, 3.1, -0.45); this.scene.add(sc);
    box(3.7, 0.08, 0.1, metal, 5.6, 4.16, -0.44);
    box(0.5, 0.18, 0.42, metal, 5.6, 6.6, 7.0);
    box(0.05, 1.4, 0.05, metal, 5.6, 7.4, 7.0);
    // the beam: a faint additive pyramid from the lens to the screen
    this.beam = new THREE.MeshBasicMaterial({ color: 0xbfd6ff, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const lens = new THREE.Vector3(5.6, 6.55, 6.78), cs = [[3.8, 4.12], [7.4, 4.12], [7.4, 2.09], [3.8, 2.09]] as const;
    const pos: number[] = [];
    for (let i = 0; i < 4; i++) { const a = cs[i]!, c2 = cs[(i + 1) % 4]!; pos.push(lens.x, lens.y, lens.z, a[0], a[1], -0.44, c2[0], c2[1], -0.44); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.scene.add(new THREE.Mesh(g, this.beam));
    // light: dim ceiling lights, a warm spot on the board, the screen glow
    this.scene.add(new THREE.AmbientLight(0xc8ccd8, 0.5));
    for (const [x, z] of [[-5, 6], [5, 6], [-5, 12], [5, 12], [0, 17]] as const) {
      const p = new THREE.PointLight(0xffe2c0, 9, 14, 1.6); p.position.set(x, 7.6, z); this.scene.add(p);
    }
    const spot = new THREE.SpotLight(0xfff0d8, 60, 18, 0.5, 0.6, 1.4); spot.position.set(-1.6, 7.4, 5.5);
    spot.target.position.set(-1.6, 2.5, -0.5); this.scene.add(spot, spot.target);
    const glow = new THREE.PointLight(0x9fc0ff, 4, 9, 1.8); glow.position.set(5.6, 3.1, 0.6); this.scene.add(glow);
  }
  /** Mark the canvases changed after the scene redraws them. */
  touch(board: boolean, screen: boolean) { if (board) this.boardTex.needsUpdate = true; if (screen) this.screenTex.needsUpdate = true; }
  draw(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, view: View, I = 1, beam = 1) {
    if (I <= 0.002) return;
    for (const m of this.mats) { m.transparent = I < 0.999; m.opacity = I; }
    this.beam.opacity = 0.012 * beam * I;
    renderer.setRenderTarget(out);
    renderer.clearDepth();
    renderer.render(this.scene, view.cam);
  }
}
