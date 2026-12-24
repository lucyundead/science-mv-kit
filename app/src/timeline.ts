// The edit: which plate plays when. Boundaries are anchored to lyric lines and snapped to the
// beat grid (data/lyrics.json and data/audio.json come from the score, so they are exact).
// The windows themselves live in edit.ts (pure, tested by test/timeline.test.ts); this file adds the loaders.
import type { TimelineEntry } from './engine/engine';
import { edit } from './edit';
import type { SceneClass } from './engine/scene';
import type { Lyrics } from './engine/lyrics';
import type { AudioData } from './engine/audio';

// Scene modules are discovered lazily so a missing/broken scene never breaks the build.
const modules = import.meta.glob<{ default: SceneClass }>('./scenes/*.ts');
const scene = (name: string) => () => {
  const m = modules[`./scenes/${name}.ts`];
  return m ? m() : Promise.reject(new Error(`scene module not found: scenes/${name}.ts`));
};

/** ?noai=1: the plates alone (how the AI clips' anchor frames are rendered, with ?clean=1). */
const NOAI = new URLSearchParams(globalThis.location?.search ?? '').has('noai');

/** ?demo=line: two small scenes that show the overlay, the long-take camera, a soft join and a hard cut (scenes/demo_take.ts, demo_plate.ts). */
const DEMO: TimelineEntry[] = [
  { id: 'demo_take', load: scene('demo_take'), start: 0, end: 18.7 },
  { id: 'demo_plate', load: scene('demo_plate'), start: 18.0, end: 23.2, soft: true },   // starts before the other one ends: a dissolve of 0.7 s
];

export function makeTimeline(ly: Lyrics, au: AudioData): TimelineEntry[] {
  if (new URLSearchParams(globalThis.location?.search ?? '').get('demo') === 'line') return DEMO;
  const plates: TimelineEntry[] = edit(ly, au).map((c) => ({ id: c.id, load: scene(c.id), start: c.start, end: c.end }));
  if (NOAI) return plates;
  // World B (docs/DESIGN.md §5): AI clips over the plates (scenes/clip.ts plays app/public/ai/<id>/, made by
  // tools/ai_frames.ps1). The end pinned to a plate frame crossfades with the live plate over 0.4 s; the other end is
  // a hard cut on a line change. The kit ships no clips. Read the Light used these three:
  //   const l65 = ly.get('the biggest questions'), l66 = ly.get('Look up, and read'), l67 = ly.get('the oldest science starts');
  //   ai('A', ly.get('The oldest science').words[3]!.start, plates.find((p) => p.id === 'scale')!.start, { dissolveIn: 0.4 }),
  //   ai('B', l65.start + 0.4, l66.start - 0.1, { dissolveIn: 0.4 }),   // after the pie: sky -> students
  //   ai('C', l66.start - 0.1, l67.start, { dissolve: 0.4 }),           // "Look up": eyepiece -> sky
  const ai = (id: string, start: number, end: number, o: { dissolveIn?: number; dissolve?: number }): TimelineEntry =>
    ({ id, load: scene('clip'), start, end, cover: true, ...o, params: { clip: id } });
  const clips: TimelineEntry[] = [];   // add ai(...) entries here
  void ai;
  return [...plates, ...clips];
}
