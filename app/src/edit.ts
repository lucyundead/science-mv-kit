// The edit as data: which scene plays when (docs/DESIGN.md §3). Every boundary is a lyric line (found by text, so
// the edit follows the Suno take), snapped back to the half beat before the line's first word.
// Pure module tested by app/test/timeline.test.ts; timeline.ts adds lazy loaders.
import type { Lyrics } from './engine/lyrics';
import type { AudioData } from './engine/audio';

export const SCENES = [
  'intro', 'sky', 'scale', 'spectrum', 'lines', 'parallax',                 // week 1
  'cloud', 'pillars', 'star', 'hrd', 'hook',                        // weeks 2-3, chorus 1
  'giant', 'heavy', 'elements', 'galaxy',                           // weeks 4-5
  'galaxies', 'blackhole', 'hook2',                                 // weeks 6-7, chorus 2
  'dark', 'cosmo', 'exo', 'planets', 'ai',                          // weeks 8-12
  'finale', 'outro',
] as const;
export type SceneId = (typeof SCENES)[number];

/** Lyric line (and occurrence index) that opens each scene after intro; outro opens at section `outro`. */
export const ANCHORS: [string, number][] = [
  ['The oldest science', 0],
  ['eight minutes from', 0],
  ['From radio to gamma', 0],
  ['Dark lines across', 0],
  ['Big mirrors gather', 0],
  ['When gravity beats', 0],
  ['Each newborn star', 0],
  ['Then weight pulls in', 0],
  ['O, B, A, F', 0],
  ['How do you know', 0],
  ['Our Sun will swell', 0],
  ['A heavy star builds', 0],
  ['The iron in your blood', 0],
  ['Our Milky Way', 0],
  ['Beyond, I show', 0],
  ['Just crush a star', 0],
  ['How do you know', 1],
  ['Far stars and cluster', 0],
  ['The farther out', 0],
  ['A planet’s transit', 0],
  ['Back home, hot Venus', 0],
  ['Now telescopes send', 0],
  ['How do you know', 2],
];

export interface Cut { id: SceneId; start: number; end: number }

export function edit(ly: Lyrics, au: AudioData): Cut[] {
  const cut = ([q, nth]: [string, number]) => {
    const w0 = ly.get(q, nth).words[0]!.start;
    return Math.min(w0, au.timeOfBeat(Math.floor(au.beatAt(w0 + 0.02) * 2) / 2));
  };
  const outro = au.sections.find((s) => s.name === 'outro')!.start;
  const b = [0, ...ANCHORS.map(cut), outro, au.duration];
  return SCENES.map((id, i) => ({ id, start: b[i]!, end: b[i + 1]! }));
}
