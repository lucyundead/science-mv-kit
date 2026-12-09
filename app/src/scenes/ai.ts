// ai — lines 58–61 (Week 12: AI for astronomy). One plate, four panels.
//   "Now telescopes send floods of me, too many for your eyes;": Rubin Observatory's first look at the Virgo cluster
//          (NOIRLab noirlab2521); its survey is expected to send up to ~10 million alerts a night (Rubin/LSST). In
//          front of it the observatory itself (Blender model after Rubin photos, tools/blender/make_models.py), light
//          pouring from its sky into the dome's slit.
//   "machines can sort the galaxies and flag the odd surprise.": 74 real galaxies cut from Rubin's Virgo image
//          (tools/rubin_cutouts.py: found by eye among detected regions, stars left out) sort themselves into a
//          histogram of their colour measured in the image, (B − R)/(B + R): a few blue, star-forming spirals and many
//          red, quiet ellipticals, as in a cluster. One odd object is flagged: Hanny's Voorwerp, found by a volunteer in
//          Galaxy Zoo in 2007 (Lintott et al. 2009; HST heic1102).
//   "They copy all your data's bias; wrong can sound so sure,": SCHEMATIC: a classifier trained on bright galaxies
//          draws its line where the bright ones are and calls faint ones wrong, with high confidence.
//   "so check the source, rerun the code, and keep the science pure.": SCHEMATIC terminal: the source checked, the run
//          repeated, the same result.
import * as THREE from 'three';
import { GLSL_COMMON } from '../engine/glsl/common';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, mulberry32, prog, TAU } from '../engine/util';
import { C } from './_gd';
import { LyricScene } from './_lyric';
import { Model } from './_model';
import { packet } from './_photon';
import { plateCam, plateTransform, resetTransform } from './_stage';
import { p3, type View } from './_world';
import { mono, type C2 } from './_stellar';

const img = (u: string) => { const i = new Image(); i.src = u; return i; };
const RU = { x: 960, y: 540 }, SO = { x: 2900, y: 540 }, BI = { x: 960, y: 1650 }, TE = { x: 2900, y: 1650 };
// Rubin's image as a plane on z = 0 (1500 plate px wide, as the plate drew it), so the observatory can stand in front
const IMG_V = /* glsl */ `precision highp float;
in vec3 position; in vec2 uv; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const IMG_F = /* glsl */ `precision highp float;
out vec4 fragColor;
${GLSL_COMMON}
in vec2 vUv; uniform sampler2D uT;
void main() { fragColor = vec4(toLinear(texture(uT, vUv).rgb), 1.0); }`;
const OBS = p3(-2.6, -1.8, 7.0), OS = 0.045;  // the observatory in the first shot: in front of the image, lower left; 1 m = 0.045

export default class Ai extends LyricScene {
  rubin = img('/assets/real/thumbs/rubin.jpg');
  voor = img('/assets/real/thumbs/voorwerp.jpg');
  atlas = img('/assets/sim/rubin_gal.png');
  obs = new Model('/assets/model/rubin.glb', { edgeDeg: 35 });
  imgScene = new THREE.Scene();
  imgMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: IMG_V, fragmentShader: IMG_F, uniforms: { uT: { value: null } }, depthTest: true, depthWrite: true });
  gal: { cell: number; x0: number; y0: number; s0: number; x1: number; y1: number; order: number }[] = [];
  cols = 8; cellPx = 128;
  bias: { x: number; y: number; faint: boolean; cls: boolean }[] = [];
  override async setup() {
    const rg = (await (await fetch('/assets/sim/rubin_gal.json')).json()) as { cell: number; cols: number; gal: { cell: number; x: number; y: number; r: number; col: number }[] };
    this.cols = rg.cols; this.cellPx = rg.cell;
    // the histogram: bins 0.05 wide from bluer (+0.25, left) to redder (right); two galaxies side by side per row
    const byCol = [...rg.gal].sort((a, b) => b.col - a.col), fill: number[] = [];
    byCol.forEach((g, order) => {
      const b = Math.floor((0.25 - g.col) / 0.05), k = (fill[b] = (fill[b] ?? -1) + 1);
      this.gal.push({ cell: g.cell, x0: SO.x - 480 + g.x * 960, y0: SO.y - 300 + g.y * 505, s0: Math.max(26, g.r * 960 * 2.3), x1: SO.x - 594 + b * 108 + (k % 2) * 54 + 27, y1: SO.y + 84 - Math.floor(k / 2) * 54, order });
    });
    const r = mulberry32(21);
    for (let i = 0; i < 160; i++) { const faint = r() < 0.4, cls = r() < 0.5; this.bias.push({ x: (cls ? 0.3 : 0.7) + (r() - 0.5) * (faint ? 0.7 : 0.35), y: faint ? 0.25 + r() * 0.35 : 0.62 + r() * 0.33, faint, cls }); }
    await Promise.all([this.rubin.decode(), this.voor.decode(), this.atlas.decode(), this.obs.ready]);
    const tx = new THREE.Texture(this.rubin); tx.colorSpace = THREE.NoColorSpace; tx.anisotropy = 8; tx.needsUpdate = true; this.imgMat.uniforms.uT!.value = tx;
    const wW = 15, wH = (15 * this.rubin.height) / this.rubin.width, m = new THREE.Mesh(new THREE.PlaneGeometry(wW, wH), this.imgMat);
    m.frustumCulled = false; this.imgScene.add(m);   // centred on W(RU.x, RU.y) = (0, 0)
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Now telescopes send'), ly.get('machines can sort'), ly.get('They copy all your'), ly.get('so check the source')]; }
  override big() { return ['floods', 'eyes', 'machines', 'odd', 'bias', 'sure', 'source', 'code', 'pure'] ; }
  shot(i: number) {
    const s: [number, number, number][][] = [
      [[960, 540, 1.05], [960, 540, 1.15]], [[700, 440, 2.0], [680, 430, 2.4]],   // shot 0: a gentle push, the observatory stays in
      [[2880, 520, 1.08], [2880, 520, 1.16]], [[3480, 470, 1.4], [3500, 460, 1.55]],
      [[960, 1650, 1.2], [960, 1650, 1.3]], [[1100, 1560, 1.6], [1120, 1560, 1.75]],
      [[2900, 1650, 1.25], [2900, 1650, 1.35]], [[2900, 1650, 1.2], [2900, 1650, 1.0]],
    ];
    const [a, b] = s[Math.min(i, 7)]!;
    return { a: plateCam(a![0], a![1], a![2], 0.02 * Math.sin(i * 1.3)), b: plateCam(b![0], b![1], b![2], 0) };
  }
  override band(i: number): [number, number, number] { return i === 0 ? [0.3, 0.05, 2.3] : super.band(i); }   // phrase 0 over the image's middle
  override sky() { return { sky: 0.2, bg: C('ink') }; }
  /** The observatory under its sky (phrases 0–1), and the flood: packets from the image into the dome's slit. */
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), k = prog(t, this.ctx.start, ph[0]!.at + 0.3) * (1 - prog(t, ph[2]!.at - 0.6, ph[2]!.at - 0.1));
    this.ctx.renderer.setRenderTarget(out); this.ctx.renderer.clearDepth(); this.ctx.renderer.render(this.imgScene, v.cam);   // the image
    if (k <= 0) return;
    this.obs.draw(this.ctx.renderer, out, v, [{ at: OBS, yaw: 0.6, s: OS }], { col: [0.62, 0.64, 0.7], key: p3(-0.4, 0.7, 0.6), rim: [0.25, 0.3, 0.42], amb: 0.12, edge: [0.3, 0.33, 0.4], I: k });
    const top = p3(OBS.x, OBS.y + 26 * OS, OBS.z), kf = k * prog(t, ph[0]!.at, ph[0]!.at + 0.6);
    for (let i = 0; i < 30; i++) {
      const r = mulberry32(400 + i), sx = (r() - 0.5) * 12, sy = -0.5 + r() * 4.5, u = ((t - this.ctx.start) * 0.55 + r()) % 1;
      const head = p3(lerp(sx, top.x, u), lerp(sy, top.y, u), lerp(0.05, top.z, u));
      packet(this.lb, v, head, p3(top.x - sx, top.y - sy, top.z - 0.05), { len: 0.8, lam: 0.09, nm: 430 + 240 * r(), I: 1.4 * kf * Math.sin(Math.PI * u), t, width: 2.0 });
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    const lab = (s: string, x: number, y: number, size = 26, col = 'bone') => { c.font = font(F.archivo(87.5, 800), size); c.fillStyle = rgba(col as 'bone'); c.fillText(s, x, y); };
    if (plateTransform(c, v)) {
      // Rubin's image is a 3D plane (world()); its alert counter is drawn on screen below
      // sorting, and the odd one
      { const t0 = ph[2]!.at - 0.2, t1 = ph[2]!.end;
        lab('MACHINE SORTING · REAL GALAXIES BY COLOUR', SO.x - 600, SO.y - 330, 26);
        // each galaxy leaves its place in the Virgo field for its colour bin, one after another, bluest first
        for (const g of this.gal) {
          const a = t0 + (g.order / this.gal.length) * (t1 - t0 - 0.9), k = prog(t, a, a + 0.9, ease.inOutCubic);
          const x = lerp(g.x0, g.x1, k), y = lerp(g.y0, g.y1, k), sz = lerp(g.s0, 52, k), cx = (g.cell % this.cols) * this.cellPx, cy = Math.floor(g.cell / this.cols) * this.cellPx;
          c.drawImage(this.atlas, cx, cy, this.cellPx, this.cellPx, x - sz / 2, y - sz / 2, sz, sz);
        }
        const kl = prog(t, t1 - 0.6, t1);
        if (kl > 0) {
          c.save(); c.globalAlpha = kl; c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 2; c.beginPath(); c.moveTo(SO.x - 600, SO.y + 112); c.lineTo(SO.x + 600, SO.y + 112); c.stroke();
          lab('← BLUER · STAR-FORMING', SO.x - 600, SO.y + 150, 26, 'ice'); lab('REDDER · QUIET →', SO.x + 360, SO.y + 150, 26, 'signal');
          mono(c, 'COLOUR MEASURED IN THE IMAGE · 74 GALAXIES OF THE VIRGO CLUSTER (RUBIN)', SO.x - 600, SO.y + 182, { col: rgba('bone', 0.6), size: 15, keep: true });
          c.restore();
        }
        const ko = prog(t, ph[3]!.line.words.find((w) => w.w.toLowerCase().startsWith('odd'))!.start, ph[3]!.end);
        if (ko > 0) {
          c.save(); c.globalAlpha = ko; const w = 300, h = w * (this.voor.height / this.voor.width), x = SO.x + 760, y = SO.y - 100;   // right of the histogram
          c.drawImage(this.voor, x - w / 2, y - h / 2, w, h); c.strokeStyle = rgba('signal'); c.lineWidth = 5; c.beginPath(); c.arc(x, y + 30, 120, 0, TAU); c.stroke();
          lab('ANOMALY', x - 90, y - h / 2 - 20, 34, 'signal'); lab('HANNY’S VOORWERP', x - 150, y + h / 2 + 34, 24);
          lab('FOUND BY A VOLUNTEER · GALAXY ZOO, 2007', x - 260, y + h / 2 + 64, 20); c.restore();
        }
      }
      // bias (schematic)
      { const kb = prog(t, ph[4]!.at - 0.3, ph[4]!.at + 0.3);
        if (kb > 0) {
          c.save(); c.globalAlpha = kb;
          const X = (x: number) => BI.x - 450 + x * 900, Y = (y: number) => BI.y + 300 - y * 600;
          c.strokeStyle = rgba('bone', 0.5); c.strokeRect(X(0), Y(1), 900, 600);
          c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(X(0), Y(1), 900, 600 * 0.4);
          lab('BRIGHT: THE TRAINING SET', X(0) + 16, Y(1) + 34, 22); lab('FAINT: NEVER SEEN', X(0) + 16, Y(0) - 16, 22);
          c.strokeStyle = rgba('signal'); c.lineWidth = 4; c.beginPath(); c.moveTo(X(0.5), Y(1)); c.lineTo(X(0.5), Y(0.6)); c.lineTo(X(0.78), Y(0)); c.stroke();
          for (const p of this.bias) {
            const pred = p.y > 0.6 ? p.x > 0.5 : p.x > 0.5 + (0.6 - p.y) * 0.47, wrong = pred !== !p.cls;
            c.fillStyle = p.cls ? 'rgba(120,170,255,0.9)' : 'rgba(255,120,80,0.9)'; c.beginPath(); c.arc(X(p.x), Y(p.y), p.faint ? 5 : 8, 0, TAU); c.fill();
            if (wrong && p.faint && prog(t, ph[5]!.at, ph[5]!.at + 0.4) > 0) { c.strokeStyle = rgba('bone'); c.lineWidth = 2; c.beginPath(); c.moveTo(X(p.x) - 8, Y(p.y) - 8); c.lineTo(X(p.x) + 8, Y(p.y) + 8); c.moveTo(X(p.x) + 8, Y(p.y) - 8); c.lineTo(X(p.x) - 8, Y(p.y) + 8); c.stroke(); }
          }
          const ks = prog(t, ph[5]!.at, ph[5]!.at + 0.4);
          if (ks > 0) { c.fillStyle = 'rgba(8,8,10,0.85)'; c.fillRect(X(0.52), Y(0.22) - 50, 430, 100); lab('"SPIRAL · 99 % SURE"', X(0.54), Y(0.22) - 10, 30, 'bone'); lab('WRONG', X(0.54), Y(0.22) + 28, 30, 'signal'); }
          c.restore();
          mono(c, 'SCHEMATIC', X(0), Y(0) + 34, { col: rgba('bone', 0.6 * kb), size: 15, keep: true });
        }
      }
      // check, rerun
      { const kt = prog(t, ph[6]!.at - 0.3, ph[6]!.at + 0.3);
        if (kt > 0) {
          c.save(); c.globalAlpha = kt; c.fillStyle = 'rgba(10,10,12,0.95)'; c.fillRect(TE.x - 520, TE.y - 300, 1040, 600); c.strokeStyle = rgba('bone', 0.4); c.strokeRect(TE.x - 520, TE.y - 300, 1040, 600);
          const lines = ['$ check-source kh13.json', '  → Kormendy & Ho 2013, ARA&A 51, 511, Table 2   ✓', '$ run fit.py --seed 1', '  M_BH/10⁹ = 0.49 (M_bulge/10¹¹)^1.16', '$ run fit.py --seed 2', '  M_BH/10⁹ = 0.49 (M_bulge/10¹¹)^1.16   SAME ✓', '  REPRODUCIBLE'];
          const n = Math.floor(lines.length * prog(t, ph[6]!.at, ph[7]!.end - 0.5));
          c.font = font(F.mono(500), 30);
          lines.slice(0, n).forEach((s, k) => { c.fillStyle = s.includes('✓') || s.includes('REPRO') ? rgba('signal') : rgba('bone'); c.fillText(s, TE.x - 480, TE.y - 230 + k * 66); });
          c.restore();
          mono(c, 'SCHEMATIC', TE.x - 520, TE.y + 334, { col: rgba('bone', 0.6 * kt), size: 15, keep: true });
        }
      }
    }
    resetTransform(c);
    // the alert counter, fixed on screen under the week label (on the plate it ran into the label when the camera zoomed)
    { const kn = 1 - prog(t, ph[2]!.at - 0.5, ph[2]!.at - 0.1), n = Math.round(1e7 * Math.pow(prog(t, ph[0]!.at, ph[1]!.end, ease.inCubic), 2));
      if (kn > 0) { c.save(); c.globalAlpha = kn; c.fillStyle = 'rgba(8,8,10,0.8)'; c.fillRect(110, 150, 720, 120);
        lab(`${n.toLocaleString('en-US')} ALERTS`, 130, 216, 56, 'signal'); lab('IN ONE NIGHT (EXPECTED) · RUBIN OBSERVATORY', 130, 254, 22); c.restore(); } }
    { const ko = prog(t, ph[0]!.at, ph[0]!.at + 0.5) * (1 - prog(t, ph[2]!.at - 0.6, ph[2]!.at - 0.1)), q = v.proj(p3(OBS.x + 22 * OS, OBS.y + 18 * OS, OBS.z));
      if (ko > 0 && q) mono(c, 'VERA C. RUBIN OBSERVATORY · 8.4 m MIRROR · CERRO PACHÓN, CHILE', q.x + 12, q.y, { col: rgba('bone', 0.85 * ko), size: 15, keep: true }); }
    const cr = t < ph[2]!.at ? 'NSF–DOE VERA C. RUBIN OBSERVATORY · VIRGO CLUSTER (noirlab2521)' : t < ph[4]!.at ? 'RUBIN OBSERVATORY (noirlab2521) · HST: NASA, ESA, W. KEEL, GALAXY ZOO (heic1102)' : 'SCHEMATIC';
    mono(c, cr, 1778, 1040, { col: rgba('bone', 0.6), size: 13, keep: true, align: 'right' });
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.45, grain: 0.03, vignette: 0.4 }; }
}
