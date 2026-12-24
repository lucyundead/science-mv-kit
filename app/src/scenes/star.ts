// star — lines 12–14 (Week 3: stellar structure). The Sun cut open (core to 0.25 R, radiative zone, convection zone
// from 0.71 R: Christensen-Dalsgaard et al. 1991; Bahcall et al. 2005).
//   "Then weight pulls in and pressure pushes out: the two hold tight;": gravity arrows in, pressure arrows out;
//          hydrostatic equilibrium dP/dr = −Gmρ/r².
//   "four hydrogens make helium; lost mass becomes my light.": animated 2-body pp-I chain INSIDE the burning core
//          (two parallel branches: p+p -> ²H+e⁺+ν ~10¹⁰ yr; ²H+p -> ³He+γ ~1 s; then ³He+³He -> ⁴He+2p;
//          arXiv:hep-ex/0302035), 0.7% mass -> energy (E = Δmc²), birthing our light packet.
//   "Out of the Sun I zigzag for an age, then boil up through;": random walk through the radiative zone (~1.7×10⁵ yr,
//          Mitalas & Sills 1992, ApJ 401, 759), then zoom into our 3D Boussinesq solar convection simulation
//          (0.71–1.00 R☉: broad rising hot granules & narrow sinking cool intergranular lanes).
import type * as THREE from 'three';
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, lerp, mulberry32, prog, TAU } from '../engine/util';
import { ConvectionBlock } from './_convection';
import { C, capTitle } from './_gd';
import { LyricScene, type Ph } from './_lyric';
import { packet } from './_photon';
import { drawCorePPChain } from './_ppchain';
import { orbCam, p3, type Cam, type View } from './_world';
import { mono, type C2 } from './_stellar';

const O = p3(), R = 4, CONV = p3(120, 0, 0);
function side(c: Cam, d: number): Cam {
  const fx = c.tgt.x - c.pos.x, fz = c.tgt.z - c.pos.z, n = Math.hypot(fx, fz), rx = -fz / n, rz = fx / n;
  return { ...c, pos: p3(c.pos.x - rx * d, c.pos.y, c.pos.z - rz * d), tgt: p3(c.tgt.x - rx * d, c.tgt.y, c.tgt.z - rz * d) };
}

export default class Star extends LyricScene {
  walk: { x: number; y: number }[] = [];
  conv = new ConvectionBlock();
  override async setup() {
    const r = mulberry32(17); let x = 0, y = 0;
    this.walk.push({ x, y });
    while (Math.hypot(x, y) < 0.71) {
      const a = r() * TAU, s = 0.035; x += Math.cos(a) * s; y += Math.sin(a) * s;
      if (Math.hypot(x, y) < 0.25 || r() < 0.5 || this.walk.length % 3) this.walk.push({ x, y });
    }
    await this.conv.ready;
  }
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('Then weight pulls in'), ly.get('four hydrogens make'), ly.get('Out of the Sun I zigzag')]; }
  override big() { return ['weight', 'pressure', 'tight', 'helium', 'light', 'zigzag', 'boil']; }
  override band(i: number): [number, number, number] {
    if (i === 2) return [0.15, -0.76, 2.55];   // low across the glowing core cutaway
    if (i === 3) return [0.64, 0.64, 1.95];    // upper right clear of core reactions & E=Δmc²
    if (i === 6) return [0, -0.76, 2.55];      // cleanly below the 3D convection block
    return super.band(i);
  }
  shot(i: number) {
    const s = [
      { a: orbCam(O, 0.55, 0.12, 17, 40), b: orbCam(O, 0.62, 0.14, 15.5, 40) },
      { a: orbCam(O, 0.85, 0.10, 14.5, 40), b: orbCam(O, 1.15, 0.12, 13.0, 40) },
      // yaw = cutYaw + PI/4 (~1.53 rad) looks STRAIGHT INTO the open 90° burning cutaway core!
      { a: side(orbCam(O, 1.50, 0.14, 9.6, 40), 1.05), b: side(orbCam(O, 1.54, 0.12, 8.8, 40), 0.95) },
      { a: side(orbCam(O, 1.54, 0.12, 8.8, 40), 0.95), b: side(orbCam(O, 1.56, 0.11, 8.5, 40), 0.85) },
      // Pull back for radiative zone zigzag
      { a: orbCam(O, 1.42, 0.14, 13.8, 40), b: orbCam(O, 1.35, 0.15, 12.8, 40) },
      { a: orbCam(O, 1.32, 0.16, 12.2, 40), b: orbCam(p3(1.8, 2.2, 0.4), 1.30, 0.22, 8.0, 40) },
      // Zoom-in 3D Boussinesq convection shell cutaway (0.71 -> 1.00 R_sun), framed cleanly below title & with generous left margin
        { a: orbCam(p3(CONV.x - 0.55, CONV.y - 0.52, CONV.z), 0.58, 0.42, 12.5, 38), b: orbCam(p3(CONV.x - 0.45, CONV.y - 0.56, CONV.z), 0.74, 0.36, 12.0, 38), cut: true },
    ][Math.min(i, 6)]!;
    return s;
  }
  override sky(t: number) {
    const ph = this.phrases();
    if (t >= ph[6]!.at) return { sky: 0.12, bg: C('ink') };
    return { sky: 0.15, bg: C('ink'), stars: [{ c: O, R, temp: 0.62, act: 0.8, seed: 3, cut: 1, cutYaw: 0.75, core: 0.25, conv: 0.71, glow: 0.8 }] };
  }
  override world(f: Frame, out: THREE.WebGLRenderTarget, v: View) {
    const t = f.t, ph = this.phrases(), lb = this.lb;
    // Newly born gamma photon leaving the core on "my light"
    const tLight = ph[3]!.line.words.at(-1)!.start;
    if (t >= tLight && t < ph[4]!.at) {
      const k = prog(t, tLight, ph[4]!.at, ease.outCubic);
      const head = p3(lerp(0.1, 1.05, k), lerp(0.0, 0.45, k), lerp(0.1, 1.05, k));
      packet(lb, v, head, p3(1, 0.42, 1), { len: 0.85, lam: 0.14, nm: 475, I: 1.5 * Math.sin(Math.PI * Math.min(0.95, k)) ** 0.3, t, width: 2.6 });
    }
    // 3D simulated convection envelope (0.71 -> 1.00 R_sun) during "then boil up through"
    if (t >= ph[6]!.at) {
      const kp = prog(t, ph[6]!.at, this.ctx.end);
      const kIn = prog(t, ph[6]!.at, ph[6]!.at + 0.18, ease.outCubic);
      this.conv.draw(this.ctx.renderer, out, v, CONV, kp, kIn, lb);
      // Hero photon riding a rising hot convective plume from tachocline (z=0.1) up through granulation surface (z=1.35)
      const zPh = lerp(0.12, 1.38, ease.inOutSine(kp));
      const sx = 0.56 + 0.04 * Math.sin(kp * 8), sy = 0.24 + 0.03 * Math.cos(kp * 6);
      const head = this.conv.simToWorld(CONV, sx, sy, zPh);
      packet(lb, v, head, p3(0.08, 1.0, 0.05), { len: 0.85, lam: 0.13, nm: lerp(540, 585, kp), I: 1.65 * kIn, t, width: 2.8 });
    }
  }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases(), ly = this.ctx.lyrics;
    const L12 = ly.get('Then weight pulls in'), L13 = ly.get('four hydrogens make'), L14 = ly.get('Out of the Sun I zigzag');
    const tFour = L13.words[0]!.start, tOut = L14.words[0]!.start;
    if (t < ph[6]!.at) {
      const q = v.proj(O);
      if (q) {
        const Rp = R * q.s;
        // Gravity in, pressure out (line 12)
        const ka = prog(t, L12.start - 0.2, L12.start + 0.4) * (1 - prog(t, tFour - 0.3, tFour));
        const kg = prog(t, L12.words[1]!.start, L12.words[1]!.end, ease.outCubic), kp = prog(t, L12.words[5]!.start, L12.words[5]!.start + 0.6, ease.outCubic);
        const arrow = (x0: number, y0: number, x1: number, y1: number, col: string, a: number) => {
          if (a <= 0.01) return;
          const an = Math.atan2(y1 - y0, x1 - x0), hl = 16;
          c.save(); c.globalAlpha = a; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 4; c.lineCap = 'round';
          c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
          c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - hl * Math.cos(an - 0.45), y1 - hl * Math.sin(an - 0.45)); c.lineTo(x1 - hl * Math.cos(an + 0.45), y1 - hl * Math.sin(an + 0.45)); c.closePath(); c.fill(); c.restore();
        };
        if (ka > 0) for (let k = 0; k < 10; k++) {
          const a = (k / 10) * TAU + 0.3, cx = Math.cos(a), cy = Math.sin(a), r0 = Rp * (k % 2 ? 0.55 : 1.25);
          if (k % 2 === 0) arrow(q.x + cx * r0 * 1.3, q.y + cy * r0 * 1.3, q.x + cx * r0, q.y + cy * r0, rgba('signal'), ka * kg);
          else arrow(q.x + cx * r0, q.y + cy * r0, q.x + cx * r0 * (1 + 0.55 * kp), q.y + cy * r0 * (1 + 0.55 * kp), rgba('ice'), ka * kp);
        }
        const tTwo = L12.words[8]!.start, ke = prog(t, tTwo - 0.2, tTwo + 0.3, ease.outCubic) * (1 - prog(t, tFour - 0.3, tFour));
        if (ke > 0) {
          c.save(); c.globalAlpha = ke; c.fillStyle = rgba('bone'); c.font = font(F.serif(600, true), 80); c.fillText('dP/dr = −Gmρ / r²', 140, 250);
          c.font = font(F.archivo(87.5, 700), 30); c.fillStyle = rgba('bone', 0.92); c.fillText('HYDROSTATIC EQUILIBRIUM', 144, 300); c.restore();
          mono(c, 'PRESSURE GRADIENT (OUT) BALANCES GRAVITY (IN), AT EVERY RADIUS', 146, 334, { col: rgba('bone', 0.6), size: 15, keep: true });
        }
        const kz = prog(t, L12.start, L12.start + 0.6) * (1 - prog(t, tFour - 0.3, tFour));
        if (kz > 0) mono(c, 'CORE · 15 MILLION K', q.x - Rp * 0.1, q.y + Rp * 0.12, { col: rgba('bone', 0.8 * kz), size: 15, keep: true });

        // Live animated 2-body pp-I chain INSIDE the burning stellar core (line 13)
        const kf = prog(t, tFour - 0.15, tFour + 0.2) * (1 - prog(t, tOut - 0.25, tOut));
        if (kf > 0) {
          const w = L13.words;
          drawCorePPChain(c, t, q.x + Rp * 0.08, q.y, Rp * 0.46, kf, {
            t1: w[0]!.start, t2: w[2]!.start - 0.22, t3: w[3]!.start, tLost: w[4]!.start, tLight: w.at(-1)!.start,
          });
        }

        // Radiative zone random walk out to 0.71 R (phrases 4–5)
        const kw = prog(t, tOut - 0.15, tOut + 0.2);
        if (kw > 0) {
          const n = Math.floor(this.walk.length * prog(t, tOut, ph[6]!.at - 0.05, ease.inOutSine));
          c.save(); c.globalAlpha = kw; c.strokeStyle = rgba('signal', 0.94); c.lineWidth = 2.6; c.beginPath();
          for (let k = 0; k <= n && k < this.walk.length; k++) { const p = this.walk[k]!; const x = q.x + p.x * Rp, y = q.y + p.y * Rp; k ? c.lineTo(x, y) : c.moveTo(x, y); }
          c.stroke();
          if (n > 0 && n < this.walk.length) {
            const p = this.walk[n]!;
            c.fillStyle = rgba('gold'); c.beginPath(); c.arc(q.x + p.x * Rp, q.y + p.y * Rp, 7, 0, TAU); c.fill();
          }
          c.strokeStyle = rgba('bone', 0.45); c.setLineDash([6, 8]); c.lineWidth = 1.6;
          c.beginPath(); c.arc(q.x, q.y, 0.71 * Rp, 0, TAU); c.stroke(); c.setLineDash([]);
          c.font = font(F.archivo(87.5, 800), 40); c.fillStyle = rgba('bone'); c.fillText('~170,000 YEARS', 140, 250);
          mono(c, 'RADIATIVE ZONE RANDOM WALK (0.25–0.71 R☉) · MITALAS & SILLS 1992', 144, 284, { col: rgba('bone', 0.65), size: 15, keep: true });
          c.restore();
        }
      }
    } else {
      // 3D Convection zoom-in annotations
      const kc = prog(t, ph[6]!.at, ph[6]!.at + 0.28, ease.outCubic);
      capTitle(c, 'CONVECTION ZONE · 0.71–1.00 R☉', 'HOT PLUMES RISE · COOL INTERGRANULAR LANES SINK', kc, 'ember', 238, 48);
      // 3D depth callouts pinned neatly to the left edge of the cutaway block (clamped comfortably inside screen margin)
      const pTop = v.proj(this.conv.simToWorld(CONV, 0, 0, 1.0));
      const pBot = v.proj(this.conv.simToWorld(CONV, 0, 0, 0.0));
      if (pTop && pBot && kc > 0.1) {
        const bx = Math.max(380, Math.min(pTop.x, pBot.x) - 24);
        c.save(); c.globalAlpha = kc; c.strokeStyle = rgba('bone', 0.6); c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(pTop.x - 10, pTop.y); c.lineTo(bx, pTop.y); c.lineTo(bx, pBot.y); c.lineTo(pBot.x - 10, pBot.y); c.stroke();
        mono(c, '1.00 R☉ · PHOTOSPHERE', bx - 12, pTop.y + 5, { col: rgba('gold', 0.94), size: 15, keep: true, align: 'right' });
        mono(c, '0.71 R☉ · CONVECTION BASE', bx - 12, pBot.y + 5, { col: rgba('ember', 0.94), size: 15, keep: true, align: 'right' });
        c.restore();
      }
      mono(c, '3D BOUSSINESQ CONVECTION SIM (Ra = 4.8×10⁴, Pr = 1) · OUTER 29% OF SOLAR RADIUS', 1778, 1040, { col: rgba('bone', 0.62 * kc), size: 13, keep: true, align: 'right' });
    }
    this.sing(c, t, v);
  }
  override place(_i: number, _p: Ph) { return null; }
  override post(): PostOverrides { return { bloom: 0.62, grain: 0.03, vignette: 0.45 }; }
}
