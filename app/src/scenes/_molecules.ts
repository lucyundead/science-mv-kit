// Animated 3D rotating ball-and-stick molecules (DMS (CH3)2S and Methane CH4) + Earth marine life icon
// for K2-18 b in exo.ts (replaces static PPT multi-curve plots with physical 3D animation).
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { lerp, TAU } from '../engine/util';
import { mono, type C2 } from './_stellar';

type Atom = { p: [number, number, number]; el: 'S' | 'C' | 'H' };
type Mol = { atoms: Atom[]; bonds: [number, number][] };

// Dimethyl sulfide (CH3)2S: real C-S-C angle ~99°, tetrahedral methyl groups
const DMS: Mol = (() => {
  const atoms: Atom[] = [{ p: [0, 0.42, 0], el: 'S' }];
  const bonds: [number, number][] = [];
  const half = (49.5 * Math.PI) / 180, dCS = 1.38, dCH = 0.88;
  for (const sg of [-1, 1]) {
    const ci = atoms.length;
    const cx = sg * Math.sin(half) * dCS, cy = 0.42 - Math.cos(half) * dCS;
    atoms.push({ p: [cx, cy, 0], el: 'C' });
    bonds.push([0, ci]);
    // Vector away from S along C-S bond
    const ax = sg * Math.sin(half), ay = -Math.cos(half);
    const px = -ay, py = ax;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + (sg > 0 ? 0.35 : -0.35);
      const ca = Math.cos(a), sa = Math.sin(a);
      // 109.5° tetrahedral tilt -> cos(70.5°) = 0.333 along axis, sin(70.5°) = 0.943 perpendicular
      const hx = cx + (ax * 0.34 + px * 0.94 * ca) * dCH;
      const hy = cy + (ay * 0.34 + py * 0.94 * ca) * dCH;
      const hz = (0.94 * sa) * dCH;
      bonds.push([ci, atoms.length]);
      atoms.push({ p: [hx, hy, hz], el: 'H' });
    }
  }
  return { atoms, bonds };
})();

// Tetrahedral Methane CH4
const CH4: Mol = (() => {
  const d = 1.05 / Math.sqrt(3);
  const atoms: Atom[] = [
    { p: [0, 0, 0], el: 'C' },
    { p: [d, d, d], el: 'H' }, { p: [d, -d, -d], el: 'H' }, { p: [-d, d, -d], el: 'H' }, { p: [-d, -d, d], el: 'H' },
  ];
  return { atoms, bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] };
})();

const EL_STYLE = {
  S: { r: 0.42, hi: '#fff4b8', mid: '#f2b824', lo: '#7d4d05', txt: '#1a1204' },
  C: { r: 0.31, hi: '#8e9bb0', mid: '#3a4250', lo: '#12151c', txt: '#eef2f8' },
  H: { r: 0.21, hi: '#ffffff', mid: '#c8d6ea', lo: '#56657c', txt: '#0b0e14' },
} as const;

export function drawMolecule3D(c: C2, kind: 'dms' | 'ch4', cx: number, cy: number, scale: number, yaw: number, pitch: number, a: number) {
  if (a <= 0.01) return;
  const mol = kind === 'dms' ? DMS : CH4;
  const cyw = Math.cos(yaw), syw = Math.sin(yaw), cpi = Math.cos(pitch), spi = Math.sin(pitch);
  const rot = ([x, y, z]: [number, number, number]): [number, number, number] => {
    const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
    return [x1, y * cpi - z1 * spi, y * spi + z1 * cpi];
  };
  const pts = mol.atoms.map((at, idx) => {
    const [x, y, z] = rot(at.p);
    const persp = 5.4 / (5.4 - z);
    return { idx, el: at.el, x: cx + x * scale * persp, y: cy - y * scale * persp, z, s: persp };
  });

  type DrawItem = { z: number; draw: () => void };
  const items: DrawItem[] = [];
  for (const [ia, ib] of mol.bonds) {
    const A = pts[ia]!, B = pts[ib]!;
    items.push({
      z: (A.z + B.z) / 2 - 0.05,
      draw: () => {
        c.lineWidth = Math.max(2.5, 0.10 * scale * ((A.s + B.s) / 2));
        const angle = Math.atan2(B.y-A.y,B.x-A.x);
        const dx = 0.5*c.lineWidth*Math.sin(angle), dy = -0.5*c.lineWidth*Math.cos(angle);
        const bond = c.createLinearGradient(A.x-dx,A.y-dy,A.x+dx,A.y+dy);
        bond.addColorStop(0,'#333b48'); bond.addColorStop(0.66,'#dae8f6'); bond.addColorStop(1,'#737d91');
        c.strokeStyle = bond;
        c.lineCap = 'round';
        c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.stroke();
      },
    });
  }
  for (const p of pts) {
    const st = EL_STYLE[p.el], r = st.r * scale * p.s;
    items.push({
      z: p.z,
      draw: () => {
        const g = c.createRadialGradient(p.x - r * 0.32, p.y - r * 0.34, r * 0.08, p.x, p.y, r);
        g.addColorStop(0, st.hi); g.addColorStop(0.45, st.mid); g.addColorStop(1, st.lo);
        c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fill();
        const spec = c.createRadialGradient(p.x-r*0.39,p.y-r*0.46,0,p.x-r*0.39,p.y-r*0.46,r*0.24);
        spec.addColorStop(0,'rgba(255,255,255,0.85)'); spec.addColorStop(1,'rgba(255,255,255,0)');
        c.fillStyle = spec; c.fill();
        if (r > 13) {
          c.fillStyle = st.txt; c.font = font(F.archivo(100, 900), Math.round(r * 0.92));
          c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.el, p.x, p.y + 1);
          c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        }
      },
    });
  }
  items.sort((u, v) => u.z - v.z);
  c.save();
  c.globalAlpha = a;
  for (const it of items) it.draw();
  c.restore();
}

/** Stylized glowing ocean-phytoplankton / Earth marine life emblem showing why DMS is linked to life on Earth. */
export function drawMarineLifeGlyph(c: C2, cx: number, cy: number, r: number, t: number, a: number) {
  if (a <= 0.01) return;
  c.save(); c.globalAlpha = a;
  // Ocean water disc
  const g = c.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#2a9db8'); g.addColorStop(0.55, '#124e70'); g.addColorStop(1, '#081e30');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
  c.strokeStyle = 'rgba(120,235,210,0.75)'; c.lineWidth = 2.2; c.stroke();
  // Animated bioluminescent phytoplankton cells drifting inside ocean circle
  c.save(); c.beginPath(); c.arc(cx, cy, r - 3, 0, TAU); c.clip();
  // Gentle ocean wave band
  c.strokeStyle = 'rgba(135,235,255,0.45)'; c.lineWidth = 2;
  c.beginPath();
  for (let x = -r; x <= r; x += 4) {
    const y = Math.sin(x * 0.11 + t * 2.5) * 4.5 - r * 0.22;
    x === -r ? c.moveTo(cx + x, cy + y) : c.lineTo(cx + x, cy + y);
  }
  c.stroke();
  // 5 microscopic marine phytoplankton cells (emerald/cyan glowing organic cells)
  const cells: [number, number, number, number][] = [[-0.36, 0.15, 0.18, 0.3], [0.22, -0.02, 0.16, 1.1], [0.02, 0.36, 0.20, 2.2], [-0.14, -0.28, 0.13, 3.4], [0.42, 0.28, 0.13, 4.1]];
  for (const [dx, dy, cr, ph] of cells) {
    const px = cx + dx * r + Math.sin(t * 1.8 + ph) * 3.5;
    const py = cy + dy * r + Math.cos(t * 1.5 + ph) * 3.0;
    const rr = cr * r;
    c.fillStyle = 'rgba(102,240,185,0.88)';
    c.beginPath(); c.ellipse(px, py, rr, rr * 0.62, ph + t * 0.3, 0, TAU); c.fill();
    c.fillStyle = 'rgba(235,255,245,0.95)';
    c.beginPath(); c.arc(px, py, rr * 0.28, 0, TAU); c.fill();
  }
  c.restore();
  c.restore();
}

/** Compact non-PPT noisy ~2.5σ bump badge linking the physical 3D animations to the faint JWST signal. */
export function drawFaintBumpBadge(c: C2, x: number, y: number, w: number, h: number, t: number, a: number, kAlt1: number, kAlt2: number) {
  if (a <= 0.01) return;
  c.save(); c.globalAlpha = a;
  c.fillStyle = 'rgba(8,9,13,0.86)'; c.fillRect(x, y, w, h);
  c.strokeStyle = rgba('bone', 0.26); c.lineWidth = 1.2; c.strokeRect(x, y, w, h);
  const X0 = x + 24, X1 = x + w - 24, Y0 = y + 36, Y1 = y + h - 30;
  const X = (u: number) => lerp(X0, X1, u), Y = (v: number) => lerp(Y1, Y0, (v + 0.25) / 1.05);
  const gauss = (u: number, mu: number, s: number, amp: number) => amp * Math.exp(-Math.pow((u - mu) / s, 2));
  // Baseline & faint bump dashed fit
  c.strokeStyle = rgba('bone', 0.28); c.lineWidth = 1; c.beginPath(); c.moveTo(X0, Y(0.08)); c.lineTo(X1, Y(0.08)); c.stroke();
  // Active highlight color shifts as each alternative explains the exact same faint bump!
  const curveCol = kAlt2 > 0.3 ? rgba('gold', 0.95) : kAlt1 > 0.3 ? rgba('signal', 0.95) : rgba('bone', 0.8);
  c.strokeStyle = curveCol; c.lineWidth = 2.6; c.setLineDash([7, 5]); c.beginPath();
  for (let j = 0; j <= 48; j++) { const u = j / 48; const yy = Y(gauss(u, 0.5, 0.11, 0.42) + 0.04); j ? c.lineTo(X(u), yy) : c.moveTo(X(u), yy); }
  c.stroke(); c.setLineDash([]);
  // 13 noisy data points with wide ±1σ error bars
  for (let i = 0; i < 13; i++) {
    const u = (i + 0.5) / 13, noise = 0.13 * Math.sin(i * 2.5 + 0.6) + 0.07 * Math.cos(i * 4.3);
    const v = gauss(u, 0.5, 0.105, 0.40) + noise;
    const px = X(u), py = Y(v), e = 0.19;
    c.strokeStyle = rgba('bone', 0.55); c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(px, Y(v + e)); c.lineTo(px, Y(v - e)); c.stroke();
    c.fillStyle = rgba('bone', 0.95); c.beginPath(); c.arc(px, py, 3.5, 0, TAU); c.fill();
  }
  const pulse = 0.72 + 0.28 * Math.sin(t * 5.2);
  c.font = font(F.archivo(100, 900), 26); c.fillStyle = rgba('signal', pulse); c.textAlign = 'center';
  c.fillText('?', X(0.5), Y(0.62));
  c.textAlign = 'left';
  mono(c, 'FAINT ~2.5σ BUMP · SCHEMATIC', x + 16, y + 22, { col: rgba('bone', 0.78), size: 12, keep: true });
  mono(c, 'DISPUTED · NOT CONFIRMED', x + w - 16, y + h - 10, { col: rgba('signal', 0.9), size: 12, keep: true, align: 'right' });
  c.restore();
}
