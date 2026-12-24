// How every lyric line is split into phrases that stand on the line, big. This table is the demo's (?demo=line); replace it with your own song's.
// p(line, from word, to word (exclusive), side of the frame, words set larger, options). At most 6 or 7 words in a phrase; neighbours stand on different sides.
export interface Phrase {
  line: number; from: number; to: number; side: 'l' | 'r' | 'c';
  big?: string[]; bigK?: number; size?: number; max?: number; x?: number; wide?: number; track?: number; caps?: boolean; level?: boolean; out?: number;
}
type O = Partial<Omit<Phrase, 'line' | 'from' | 'to' | 'side'>>;
const p = (line: number, from: number, to: number, side: Phrase['side'], big: string[] = [], o: O = {}): Phrase => ({ line, from, to, side, big, ...o });

export const PHRASES: Phrase[] = [
  p(0, 0, 3, 'l', ['oldest', 'science'], { bigK: 1.2 }), p(0, 3, 6, 'r'), p(0, 6, 11, 'l', ['come', 'go'], { bigK: 1.2 }),
  p(1, 0, 3, 'r', ['eight']), p(1, 3, 7, 'l', ['sun']), p(1, 7, 12, 'r', ['stars'], { max: 1100 }),
  p(2, 0, 5, 'l', ['radio', 'gamma'], { bigK: 1.2 }), p(2, 5, 11, 'r', ['slice']),
];
