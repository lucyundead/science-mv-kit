// elements — lines 24–25 (Week 4). The periodic table coloured by where each element was made (after Johnson 2019,
// Science 363, 474; the origin table of Hold the Line's `elements`).
//   "The iron in your blood was forged in blasts where stars were torn,": Fe — exploding white dwarfs and massive stars.
//   "some gold from neutron stars that crashed:": Au — merging neutron stars (the kilonova of GW170817, 2017).
//   "most of you was star-born.": the body by mass: O 65 %, C 18.5 %, H 9.5 %, N 3.2 %, Ca 1.5 %, P 1.0 %, other 1.3 %
//          (ICRP 1975 reference man; Emsley, Nature's Building Blocks). Only hydrogen (~10 %) is from the Big Bang.
import type { Frame, PostOverrides } from '../engine/scene';
import { rgba, type PaletteKey } from '../engine/palette';
import { F, font } from '../engine/type';
import { ease, prog } from '../engine/util';
import { C } from './_gd';
import { LyricScene } from './_lyric';
import { plateCam, plateTransform, resetTransform } from './_stage';
import type { View } from './_world';
import { mono, type C2 } from './_stellar';

const SYM = 'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U'.split(' ');
function cell(z: number): [number, number] {
  if (z === 1) return [1, 1];
  if (z === 2) return [18, 1];
  for (const [a, p] of [[3, 2], [11, 3]] as const) if (z >= a && z <= a + 7) return [z - a < 2 ? z - a + 1 : z - a + 11, p];
  if (z <= 36) return [z - 18, 4];
  if (z <= 54) return [z - 36, 5];
  if (z <= 56) return [z - 54, 6];
  if (z <= 71) return [z - 57 + 3, 8.6];
  if (z <= 86) return [z - 68, 6];
  if (z <= 88) return [z - 86, 7];
  return [z - 89 + 3, 9.6];
}
type Origin = 'bigbang' | 'cosmic' | 'lowmass' | 'massive' | 'wd' | 'merger' | 'none';
function origin(z: number): Origin {
  if (z <= 2) return 'bigbang';
  if (z <= 5) return 'cosmic';
  if (z === 6 || z === 7 || z === 9) return 'lowmass';
  if (z === 43 || z === 61 || (z >= 84 && z <= 89) || z === 91) return 'none';
  if (z >= 25 && z <= 28) return 'wd';
  if (z <= 37) return 'massive';
  if ((z >= 38 && z <= 51) || (z >= 55 && z <= 60) || (z >= 80 && z <= 83)) return 'lowmass';
  return 'merger';
}
const COL: Record<Origin, PaletteKey> = { bigbang: 'bone', cosmic: 'graphite', lowmass: 'ember', massive: 'signal', wd: 'ice', merger: 'blood', none: 'ink2' };
const NAME: Record<Origin, string> = { bigbang: 'BIG BANG', cosmic: 'COSMIC RAYS', lowmass: 'DYING LOW-MASS STARS', massive: 'EXPLODING MASSIVE STARS', wd: 'EXPLODING WHITE DWARFS', merger: 'MERGING NEUTRON STARS', none: '' };
const S = 72, X0 = 300, Y0 = 120;
const at = (z: number) => { const [cx, r] = cell(z); return { x: X0 + (cx - 1) * S, y: Y0 + (r - 1) * S }; };
const BODY: [string, number, Origin][] = [['O', 65, 'massive'], ['C', 18.5, 'lowmass'], ['H', 9.5, 'bigbang'], ['N', 3.2, 'lowmass'], ['Ca', 1.5, 'massive'], ['P', 1.0, 'massive'], ['OTHER', 1.3, 'none']];

export default class Elements extends LyricScene {
  lyricLines() { const ly = this.ctx.lyrics; return [ly.get('The iron in your blood'), ly.get('some gold from neutron')]; }
  override breaks() { return { 'The iron in your blood': ['was'] }; }
  override big() { return ['iron', 'blood', 'blasts', 'torn', 'gold', 'crashed', 'star-born'] ; }
  shot(i: number) {
    const fe = at(26), au = at(79);
    return [
      { a: plateCam(fe.x + 36, fe.y + 60, 2.6, -0.03), b: plateCam(fe.x + 36, fe.y + 60, 2.9, 0) },
      { a: plateCam(960, 470, 1.05, 0.02), b: plateCam(960, 480, 1.0, 0) },
      { a: plateCam(au.x + 36, au.y + 60, 2.6, 0.03), b: plateCam(au.x + 36, au.y + 60, 2.9, 0) },
      { a: plateCam(960, 860, 1.3, -0.02), b: plateCam(960, 880, 1.4, 0) },
    ][Math.min(i, 3)]!;
  }
  override sky() { return { sky: 0.12, bg: C('ink') }; }
  override overlay(c: C2, f: Frame, v: View) {
    const t = f.t, ph = this.phrases();
    if (plateTransform(c, v)) {
      const hiFe = prog(t, ph[0]!.at, ph[0]!.at + 0.4), hiAu = prog(t, ph[2]!.at, ph[2]!.at + 0.4);
      for (let z = 1; z <= 92; z++) {
        const p = at(z), o = origin(z), focus = z === 26 ? hiFe : z === 79 ? hiAu : 0;
        const zoom = Math.max(hiFe * (1 - prog(t, ph[1]!.at - 0.2, ph[1]!.at)), hiAu * (1 - prog(t, ph[3]!.at - 0.2, ph[3]!.at)));
        // a little dimmer than full (0.62): the sung words cross the tiles
        c.fillStyle = rgba(COL[o], focus > 0 ? 0.78 + 0.22 * focus : 0.62 * (1 - 0.6 * zoom)); c.fillRect(p.x + 3, p.y + 3, S - 6, S - 6);
        if (focus > 0) { c.strokeStyle = rgba('bone', focus); c.lineWidth = 5; c.strokeRect(p.x, p.y, S, S); }
        c.fillStyle = o === 'bigbang' || o === 'wd' ? rgba('ink') : rgba('bone'); c.font = font(F.archivo(87.5, 800), 28); c.textAlign = 'center';
        c.fillText(SYM[z - 1]!, p.x + S / 2, p.y + S / 2 + 6);
        c.font = font(F.mono(500), 12); c.fillText(String(z), p.x + S / 2, p.y + 18);
      }
      c.textAlign = 'left';
      // the legend
      (['bigbang', 'lowmass', 'massive', 'wd', 'merger', 'cosmic'] as Origin[]).forEach((o, k) => {
        const x = 520 + (k % 3) * 300, y = 150 + Math.floor(k / 3) * 34;
        c.fillStyle = rgba(COL[o]); c.fillRect(x, y - 16, 20, 20);
        c.font = font(F.archivo(87.5, 700), 20); c.fillStyle = rgba('bone', 0.9); c.fillText(NAME[o], x + 28, y);
      });
      // the callouts for iron and gold
      const call = (z: number, k: number, s1: string, s2: string) => {
        if (k <= 0) return;
        const p = at(z); c.save(); c.globalAlpha = k; c.fillStyle = 'rgba(8,8,10,0.85)'; c.fillRect(p.x + S + 6, p.y + 2, 560, 74); c.font = font(F.archivo(100, 900), 34); c.fillStyle = rgba('bone');
        c.fillText(s1, p.x + S + 16, p.y + 34); c.font = font(F.archivo(87.5, 700), 20); c.fillText(s2, p.x + S + 16, p.y + 62); c.restore();
      };
      call(26, hiFe, 'IRON', 'EXPLODING WHITE DWARFS + MASSIVE STARS');
      call(79, hiAu, 'GOLD', 'MERGING NEUTRON STARS');
      // you, by mass
      const kb = prog(t, ph[3]!.at - 0.2, ph[3]!.at + 0.8, ease.outCubic);
      if (kb > 0) {
        let x = 340; const y = 900, Wb = 1240;
        c.save(); c.globalAlpha = kb;
        c.font = font(F.archivo(87.5, 800), 26); c.fillStyle = rgba('bone'); c.fillText('YOU, BY MASS', 340, y - 24);
        for (const [s, pc, o] of BODY) {
          const w = (Wb * pc) / 100 * kb;
          c.fillStyle = rgba(COL[o]); c.fillRect(x, y, w - 2, 60);
          if (pc > 3) { c.fillStyle = o === 'bigbang' ? rgba('ink') : rgba('bone'); c.font = font(F.archivo(87.5, 800), 26); c.fillText(`${s} ${pc}%`, x + 10, y + 40); }
          x += w;
        }
        c.font = font(F.archivo(87.5, 800), 26); c.fillStyle = rgba('bone'); c.fillText('~90 % MADE IN STARS · ONLY THE HYDROGEN IS FROM THE BIG BANG', 340, y + 104);
        c.restore();
      }
    }
    resetTransform(c);
    mono(c, 'ORIGINS AFTER JOHNSON 2019 (SCIENCE 363, 474) · BODY: ICRP REFERENCE MAN', 1778, 1040, { col: rgba('bone', 0.6), size: 13, keep: true, align: 'right' });
    this.sing(c, t, v);
  }
  override post(): PostOverrides { return { bloom: 0.45, grain: 0.03, vignette: 0.4 }; }
}
