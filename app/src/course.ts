// The class overlays (docs/DESIGN.md §2): the syllabus bar (top left: WEEK n · TOPIC and 12 dots) and the light clock
// (top right: how long ago the light left its source). Both are anchored to lyric lines by text, so they follow the
// Suno take. Drawn by the HUD (engine/hud.ts), so every scene shows the same thing.
import type { Lyrics } from './engine/lyrics';

export const WEEKS: [number, string, string][] = [   // week, topic, first lyric line of the week
  [1, 'HOW DO WE KNOW?', 'The oldest science'],
  [2, 'STAR FORMATION', 'When gravity beats'],
  [3, 'STELLAR STRUCTURE', 'Then weight pulls in'],
  [4, 'STELLAR EVOLUTION', 'Our Sun will swell'],
  [5, 'THE MILKY WAY', 'Our Milky Way'],
  [6, 'GALAXIES', 'Beyond, I show'],
  [7, 'BLACK HOLES', 'Just crush a star'],
  [8, 'THE DARK UNIVERSE', 'Far stars and cluster'],
  [9, 'COSMOLOGY', 'The farther out'],
  [10, 'EXOPLANETS', 'A planet’s transit'],
  [11, 'EARTH, VENUS, MARS', 'Back home, hot Venus'],
  [12, 'AI FOR ASTRONOMY', 'Now telescopes send'],
];

const MIN = 60, YR = 3.15576e7;
// [line snippet, nth, word where it starts (or ''), seconds of look-back (null = off), label, race?]
// race: count up from the last value (the light really goes farther: Sun → Proxima, the rewind); else it just switches.
// Sources: 1 au / c = 499.0 s (IAU 2012); Proxima 4.246 ly (Gaia DR3 parallax 768.07 mas); 61 Cyg 11.4 ly (Gaia DR3);
// Pillars ~6,500 ly (ESA/Hubble heic1501); solar core to surface ~1.7e5 yr (Mitalas & Sills 1992, ApJ 401, 759);
// the Sun's red giant in ~5 Gyr (Sackmann et al. 1993); Ring Nebula ~2,600 ly (ESA/Webb weic2320);
// Galactic Centre 8.178 kpc = 26,670 ly (GRAVITY 2019); GW150914 at 410 Mpc, look-back ~1.3 Gyr (Abbott et al. 2016);
// SMACS 0723 seen as it was 4.6 Gyr ago (NASA, July 2022); CMB 13.8 Gyr (Planck 2018);
// WASP-39 213.98 pc = 698 ly (NASA Exoplanet Archive, 2026-12-06).
type Key = [string, number, string, number | null, string, boolean?];
const LEFT = 'LIGHT LEFT ITS SOURCE';
export const CLOCK: Key[] = [
  ['The oldest science', 0, '', 8 * MIN + 19, LEFT],
  ['eight minutes from', 0, 'stars', 4.246 * YR, LEFT, true],
  ['From radio to gamma', 0, '', null, ''],
  ['Dark lines across', 0, '', 8 * MIN + 19, LEFT],
  ['Big mirrors gather', 0, '', 11.4 * YR, LEFT],
  ['When gravity beats', 0, '', null, ''],
  ['Each newborn star', 0, '', 6500 * YR, LEFT],
  ['Then weight pulls in', 0, '', 8 * MIN + 19, LEFT],
  ['Out of the Sun', 0, 'zigzag', 1.7e5 * YR, 'ENERGY LEFT THE CORE'],
  ['O, B, A, F', 0, '', null, ''],
  ['Our Sun will swell', 0, '', 5e9 * YR, 'THE SUN, IN ABOUT'],
  ['and leave a white dwarf', 0, 'shell', 2600 * YR, LEFT],
  ['A heavy star builds', 0, '', null, ''],
  ['Our Milky Way', 0, '', 26670 * YR, 'FROM THE GALACTIC CENTRE'],
  ['Beyond, I show', 0, '', null, ''],
  ['Stars race around', 0, '', 26670 * YR, LEFT],
  ['How do you know', 1, '', null, ''],
  ['and hear the ripples', 0, '', 1.3e9 * YR, 'THE WAVE LEFT ITS SOURCE'],
  ['Far stars and cluster', 0, '', null, ''],
  ['I bend round', 0, '', 4.6e9 * YR, LEFT],
  ['Exploding white dwarfs', 0, '', null, ''],
  ['thirteen point eight', 0, '', 13.8e9 * YR, LEFT, true],
  ['The first few minutes', 0, '', null, ''],
  ['long after, the fog', 0, 'microwaves', 13.8e9 * YR, LEFT],
  ['A planet’s transit', 0, '', 698 * YR, LEFT],
  ['Back home, hot Venus', 0, '', null, ''],
];

export interface Course {
  weekAt(t: number): { week: number; topic: string; since: number } | null;
  /** from: the last value shown before this one; the clock races from it to sec in log time. */
  clockAt(t: number): { sec: number; from: number; label: string; since: number } | null;
  finalAt: number;   // the final chorus: the dots fill one by one
}

export function makeCourse(ly: Lyrics): Course {
  const start = (q: string, nth = 0, word = '') => {
    const l = ly.get(q, nth);
    const w = word ? l.words.find((x) => x.w.toLowerCase().includes(word)) : null;
    return w ? w.start : l.start;
  };
  const weeks = WEEKS.map(([w, topic, q]) => ({ t: start(q), week: w, topic }));
  const keys = CLOCK.map(([q, nth, word, sec, label, race]) => ({ t: start(q, nth, word), sec, label, race: !!race }));
  const finalAt = start('How do you know', 2);
  const outro = ly.lines.at(-1)!.end + 3;
  return {
    finalAt,
    weekAt(t) {
      if (t < weeks[0]!.t - 0.02 || t > outro) return null;
      let k = weeks[0]!;
      for (const x of weeks) if (t >= x.t - 0.02) k = x;
      return { week: k.week, topic: k.topic, since: t - k.t };
    },
    clockAt(t) {
      let k: (typeof keys)[number] | null = null, from: number | null = null;
      for (const x of keys) if (t >= x.t) { if (k?.sec != null) from = k.sec; k = x; }
      if (!k || k.sec === null) return null;
      return { sec: k.sec, from: k.race ? (from ?? k.sec) : k.sec, label: k.label, since: t - k.t };
    },
  };
}

/** Look-back time as words: 8 MIN 19 S, 4.25 YEARS, 6,500 YEARS, 1.3 BILLION YEARS. */
export function formatAgo(sec: number): string {
  if (sec < 3600) return `${Math.floor(sec / 60)} MIN ${String(Math.round(sec % 60)).padStart(2, '0')} S`;
  if (sec < 2 * 86400) return `${Math.round(sec / 3600)} HOURS`;
  if (sec < YR) return `${Math.round(sec / 86400)} DAYS`;
  const y = sec / YR;
  if (y < 100) return `${y.toFixed(y < 10 ? 2 : 1)} YEARS`;
  if (y < 1e6) return `${Math.round(y / (y < 1e4 ? 10 : 100)) * (y < 1e4 ? 10 : 100)}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' YEARS';
  if (y < 1e9) return `${(y / 1e6).toFixed(y < 1e7 ? 1 : 0)} MILLION YEARS`;
  return `${(y / 1e9).toFixed(1)} BILLION YEARS`;
}
