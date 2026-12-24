// Animated 2-body proton-proton (pp-I) chain rendered directly inside the Sun's burning core.
// Every single reaction is shown as a true 2-body collision (never 4 protons meeting at once):
//   Branch A & B in parallel:
//     Step 1: p + p -> ²H + e⁺ + ν   (weak force p->n, ~10^10 yr per proton)
//     Step 2: ²H + p -> ³He + γ      (~1 s)
//   Converging at core centre:
//     Step 3: ³He + ³He -> ⁴He + 2p  (alpha particle + 2 recoiling protons)
//     Mass defect: 0.7% mass -> energy, E = Δm c² (births our light packet).
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { clamp, ease, lerp, prog, TAU } from '../engine/util';
import { mono, type C2 } from './_stellar';

/** Draw a 3D-shaded nucleon cluster (p = signal/crimson, n = silver-ash) with glowing plasma rim. */
function drawNucleus(c: C2, cx: number, cy: number, kinds: string, r: number, a: number, t: number, tag?: string) {
  if (a <= 0.01) return;
  const n = kinds.length;
  c.save();
  c.globalAlpha = a;
  // Soft hot plasma glow behind nucleus
  const hg = c.createRadialGradient(cx, cy, 0, cx, cy, r * (n > 1 ? 3.2 : 2.5));
  hg.addColorStop(0, kinds.includes('p') ? 'rgba(255,150,70,0.48)' : 'rgba(190,220,255,0.4)');
  hg.addColorStop(1, 'rgba(255,100,30,0)');
  c.fillStyle = hg;
  c.beginPath(); c.arc(cx, cy, r * (n > 1 ? 3.2 : 2.5), 0, TAU); c.fill();

  const rot = t * 1.4 + n * 0.7;
  for (let i = 0; i < n; i++) {
    const ang = rot + (i / n) * TAU;
    const rad = n === 1 ? 0 : n === 2 ? r * 0.58 : r * 0.78;
    const x = cx + Math.cos(ang) * rad, y = cy + Math.sin(ang) * rad;
    const isP = kinds[i] === 'p';
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.32, r * 0.1, x, y, r);
    if (isP) {
      g.addColorStop(0, '#ffd4a8'); g.addColorStop(0.38, '#ff5b24'); g.addColorStop(1, '#7a1608');
    } else {
      g.addColorStop(0, '#eef2f8'); g.addColorStop(0.45, '#8c96a8'); g.addColorStop(1, '#2b303a');
    }
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.strokeStyle = isP ? 'rgba(255,230,190,0.55)' : 'rgba(230,240,255,0.45)';
    c.lineWidth = 1.4; c.stroke();
    c.fillStyle = '#0a0a0d';
    c.font = font(F.archivo(100, 900), Math.round(r * 1.05));
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(isP ? 'p' : 'n', x, y + 1);
  }
  if (tag) {
    c.textBaseline = 'alphabetic';
    c.font = font(F.archivo(87.5, 800), 19);
    c.fillStyle = rgba('bone', 0.96);
    c.shadowColor = 'rgba(8,6,6,0.9)'; c.shadowBlur = 6;
    c.fillText(tag, cx, cy - r * (n > 1 ? 1.95 : 1.55));
  }
  c.restore();
}

/** Draw an expanding fusion impact flash ring + tiny emitted particle (e+, ν, or wavy γ photon). */
function drawFlash(c: C2, x: number, y: number, k: number, a: number, maxR = 72) {
  if (k <= 0.01 || k >= 0.99 || a <= 0.01) return;
  const r = lerp(8, maxR, ease.outCubic(k)), al = a * (1 - k);
  c.save();
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,250,230,${0.75 * al})`);
  g.addColorStop(0.45, `rgba(255,180,80,${0.35 * al})`);
  g.addColorStop(1, 'rgba(255,120,30,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  c.strokeStyle = `rgba(255,235,190,${0.8 * al})`; c.lineWidth = 2.5 * (1 - k);
  c.beginPath(); c.arc(x, y, r * 0.85, 0, TAU); c.stroke();
  c.restore();
}

function drawGamma(c: C2, x0: number, y0: number, ang: number, dist: number, a: number, t: number) {
  if (a <= 0.01 || dist < 4) return;
  const len = Math.min(72, dist);
  c.save();
  c.globalAlpha = a;
  c.translate(x0 + Math.cos(ang) * dist, y0 + Math.sin(ang) * dist);
  c.rotate(ang);
  c.strokeStyle = rgba('gold', 0.98); c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath();
  for (let i = 0; i <= 20; i++) {
    const u = i / 20, x = -len * (1 - u), y = Math.sin(u * 18 - t * 28) * 7 * Math.sin(u * Math.PI);
    i ? c.lineTo(x, y) : c.moveTo(x, y);
  }
  c.stroke();
  c.fillStyle = rgba('gold'); c.font = font(F.serif(600, true), 26); c.fillText('γ', 10, 6);
  c.restore();
}

export interface PpTimings { t1: number; t2: number; t3: number; tLost: number; tLight: number }

/** Render animated 2-body pp-I chain directly centered on the Sun's glowing core (cx, cy), core radius cr px. */
export function drawCorePPChain(c: C2, t: number, cx: number, cy: number, cr: number, kf: number, tm: PpTimings) {
  if (kf <= 0.01) return;
  const sc = clamp(cr / 220, 0.72, 1.35), rN = 18 * sc;
  // Subtle dark radial vignette ONLY inside the deep core center so glowing nuclei & crisp tags pop with high contrast
  c.save();
  const coreBg = c.createRadialGradient(cx, cy, cr * 0.08, cx, cy, cr * 1.45);
  coreBg.addColorStop(0, `rgba(26,10,5,${0.62 * kf})`);
  coreBg.addColorStop(0.68, `rgba(18,8,5,${0.48 * kf})`);
  coreBg.addColorStop(1, 'rgba(10,6,5,0)');
  c.fillStyle = coreBg;
  c.beginPath(); c.arc(cx, cy, cr * 1.45, 0, TAU); c.fill();

  // Soft dark left-side scrim so the floating 3-step readout stays razor-sharp against the burning solar core
  c.save();
  const scrim = c.createLinearGradient(70, 0, 760, 0);
  scrim.addColorStop(0, `rgba(8,5,5,${0.82 * kf})`);
  scrim.addColorStop(0.8, `rgba(8,5,5,${0.78 * kf})`);
  scrim.addColorStop(1, 'rgba(8,5,5,0)');
  c.fillStyle = scrim; c.fillRect(70, 128, 690, 505);
  c.restore();

  // Animated 2 parallel branches: upper (sg = -1) and lower (sg = +1) centered cleanly inside the cutaway core
  const k1 = prog(t, tm.t1, tm.t1 + 0.72, ease.inOutCubic);         // Step 1 approach & 2-body collision: p + p -> 2H
  const k1Hit = prog(t, tm.t1 + 0.56, tm.t1 + 1.05);
  const k2 = prog(t, tm.t2, tm.t2 + 0.72, ease.inOutCubic);         // Step 2 approach & 2-body collision: 2H + p -> 3He
  const k2Hit = prog(t, tm.t2 + 0.56, tm.t2 + 1.05);
  const k3 = prog(t, tm.t3, tm.t3 + 0.78, ease.inOutCubic);         // Step 3: 3He + 3He -> 4He + 2p at core center
  const k3Hit = prog(t, tm.t3 + 0.62, tm.t3 + 1.25);

  // Branch reaction sites inside the burning cutaway interior
  for (const sg of [-1, 1]) {
    const x1 = cx - 155 * sc, y1 = cy + sg * 124 * sc;
    const x2 = cx - 18 * sc, y2 = cy + sg * 86 * sc;

    // STEP 1: two protons fly together -> 2-body collision at (x1, y1)
    if (k1Hit < 0.15) {
      const sep = lerp(112 * sc, 10 * sc, k1);
      const a1 = kf * (1 - prog(k1Hit, 0.02, 0.15));
      drawNucleus(c, x1 - sep * 0.75, y1 - sg * sep * 0.48, 'p', rN, a1, t, sg < 0 ? '¹H' : undefined);
      drawNucleus(c, x1 + sep * 0.65, y1 + sg * sep * 0.52, 'p', rN, a1, t + 1);
    }
    drawFlash(c, x1, y1, k1Hit, kf, 78 * sc);

    // Emitted positron e+ and neutrino ν zipping away from Step 1
    if (k1Hit > 0.05 && k1Hit < 0.98) {
      const al = kf * (1 - prog(k1Hit, 0.55, 0.98));
      const dE = k1Hit * 155 * sc, dN = k1Hit * 225 * sc;
      const aE = Math.PI + sg * 0.52, aN = Math.PI - sg * 0.28;
      // e+ (ice-blue spark)
      const ex = x1 + Math.cos(aE) * dE, ey = y1 + Math.sin(aE) * dE;
      c.save(); c.globalAlpha = al; c.fillStyle = rgba('ice'); c.beginPath(); c.arc(ex, ey, 6 * sc, 0, TAU); c.fill();
      c.font = font(F.archivo(87.5, 800), 18); c.fillText('e⁺', ex - 28, ey + 5);
      // ν (dashed ghost neutrino trajectory)
      const nx = x1 + Math.cos(aN) * dN, ny = y1 + Math.sin(aN) * dN;
      c.strokeStyle = rgba('bone', 0.65); c.lineWidth = 1.6; c.setLineDash([5, 5]);
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(nx, ny); c.stroke(); c.setLineDash([]);
      c.fillStyle = rgba('bone', 0.9); c.fillText('ν', nx - 18, ny - 6);
      c.restore();
    }

    // STEP 2: Deuteron ²H drifts from (x1,y1) to (x2,y2) and collides with a 3rd incoming proton p
    if (k1Hit > 0.06 && k2Hit < 0.15) {
      const hx = lerp(x1, x2, k2), hy = lerp(y1, y2, k2);
      const a2 = kf * (1 - prog(k2Hit, 0.02, 0.15));
      drawNucleus(c, hx, hy, 'pn', rN * 0.94, a2, t, sg < 0 ? '²H' : undefined);
      // 3rd proton arriving for the 2-body capture
      if (k2 > 0.02) {
        const px = lerp(x2 + 16 * sc, x2, k2), py = lerp(y2 + sg * 155 * sc, y2, k2);
        drawNucleus(c, px, py, 'p', rN * 0.95, a2 * prog(k2, 0.02, 0.2), t + 2, sg < 0 && k2 < 0.7 ? 'p' : undefined);
      }
    }
    drawFlash(c, x2, y2, k2Hit, kf, 84 * sc);

    // Emitted gamma ray γ from Step 2
    if (k2Hit > 0.05 && k2Hit < 0.98) {
      drawGamma(c, x2, y2, sg * 1.15 - 0.35, k2Hit * 185 * sc, kf * (1 - prog(k2Hit, 0.6, 0.98)), t);
    }

    // STEP 3: Two ³He nuclei drift from upper & lower (x2,y2) to collide at (cx + 125*sc, cy)
    const x3 = cx + 125 * sc, y3 = cy;
    if (k2Hit > 0.06 && k3Hit < 0.14) {
      const ex = lerp(x2, x3, k3), ey = lerp(y2, y3, k3);
      const a3 = kf * (1 - prog(k3Hit, 0.02, 0.14));
      drawNucleus(c, ex, ey, 'ppn', rN * 0.9, a3, t + sg, sg < 0 ? '³He' : undefined);
    }
  }

  // FINAL FUSION at core center-right (x3, y3): ³He + ³He -> ⁴He + 2p
  const x3 = cx + 125 * sc, y3 = cy;
  drawFlash(c, x3, y3, k3Hit, kf, 130 * sc);
  if (k3Hit > 0.06) {
    const aHe = kf * prog(k3Hit, 0.06, 0.22);
    drawNucleus(c, x3, y3, 'ppnn', rN * 1.05, aHe, t, '⁴He');
    // Two excess protons recoiling back into the solar plasma!
    const rec = ease.outCubic(clamp(k3Hit, 0, 1)) * 170 * sc;
    const aP = kf * (1 - prog(k3Hit, 0.72, 1.0));
    drawNucleus(c, x3 + rec * 0.78, y3 - rec * 0.68, 'p', rN * 0.85, aP, t + 1, 'p');
    drawNucleus(c, x3 + rec * 0.78, y3 + rec * 0.68, 'p', rN * 0.85, aP, t + 2, 'p');
  }

  // Compact floating step pills (top-left, zero PPT box, light up in sync with each live 2-body collision)
  const steps: [string, string, number][] = [
    ['① p + p → ²H + e⁺ + ν', '2-BODY WEAK · ~10¹⁰ YR', prog(t, tm.t1, tm.t1 + 0.35)],
    ['② ²H + p → ³He + γ', '2-BODY CAPTURE · ~1 S', prog(t, tm.t2, tm.t2 + 0.35)],
    ['③ ³He + ³He → ⁴He + 2p', '2-BODY FUSION (2 BRANCHES)', prog(t, tm.t3, tm.t3 + 0.35)],
  ];
  const kMass = prog(t, tm.tLost, tm.tLost + 0.45, ease.outCubic);
  c.save();
  c.globalAlpha = kf;
  mono(c, 'INSIDE THE CORE · 15 MILLION K · EVERY STEP IS 2-BODY', 120, 178, { col: rgba('ember', 0.92 * kf), size: 15, keep: true });
  steps.forEach(([eq, sub, ks], i) => {
    if (ks <= 0.01) return;
    const active = i === 2 ? 1 - 0.15 * kMass : 1 - 0.2 * steps[i + 1]![2];
    const y = 228 + i * 74;
    c.save();
    c.globalAlpha = kf * ks * active;
    c.shadowColor = 'rgba(6,4,4,0.92)'; c.shadowBlur = 10;
    c.font = font(F.serif(600, true), 34); c.fillStyle = rgba('bone');
    c.fillText(eq, 120, y);
    mono(c, sub, 124, y + 24, { col: rgba('bone', 0.72), size: 13, keep: true });
    c.restore();
  });

  if (kMass > 0.01) {
    c.save();
    c.globalAlpha = kf * kMass;
    c.shadowColor = 'rgba(6,4,4,0.95)'; c.shadowBlur = 12;
    c.font = font(F.archivo(100, 900), 42); c.fillStyle = rgba('signal');
    c.fillText('0.7 % MASS → ENERGY', 120, 488);
    c.font = font(F.serif(600, true), 58); c.fillStyle = rgba('bone');
    c.fillText('E = Δm c²', 120, 554);
    mono(c, 'NET: 4 ¹H → ⁴He + 2e⁺ + 2ν + γ', 124, 590, { col: rgba('bone', 0.85), size: 15, keep: true });
    c.restore();
  }
  mono(c, 'PP-CHAIN CORE TIMES · REVIEW ARXIV:HEP-EX/0302035', 1778, 1040, { col: rgba('bone', 0.55 * kf), size: 13, keep: true, align: 'right' });
  c.restore();
  c.restore();
}
