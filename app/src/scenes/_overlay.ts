// The one overlay every scene talks to: THE LINE and the words that stand on it (_over.ts). Made when the engine boots, before the first frame.
// Read the Light draws its lyrics itself (_lyric.ts), so main.ts switches this on only for ?demo=line. For a film that uses it, call OVER.set(engine) always.
import { FILM, addCuts } from './_cam';
import { Over } from './_over';
import type { Engine } from '../engine/engine';
export const OVER = {
  o: null as unknown as Over,
  async set(e: Engine) { FILM.end = e.duration; addCuts(e.timeline.filter((q) => !q.soft).map((q) => q.start)); this.o = new Over(e.audio, e.lyrics); await this.o.load(); return this.o; },
};
