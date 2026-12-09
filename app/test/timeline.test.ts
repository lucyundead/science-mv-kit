import { expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { Lyrics } from '../src/engine/lyrics';
import { AudioData } from '../src/engine/audio';
import { ANCHORS, edit, SCENES } from '../src/edit';

const ROOT = path.resolve(import.meta.dir, '../..');
const ly = new Lyrics(JSON.parse(readFileSync(path.join(ROOT, 'data/lyrics.json'), 'utf8')));
const au = new AudioData(JSON.parse(readFileSync(path.join(ROOT, 'data/audio.json'), 'utf8')));

test('edit tiles [0, duration] with no gaps and never cuts mid-word', () => {
  const cuts = edit(ly, au);
  expect(cuts.length).toBe(SCENES.length);
  expect(cuts[0]!.start).toBe(0);
  expect(cuts.at(-1)!.end).toBeCloseTo(au.duration, 4);
  for (let i = 0; i < cuts.length; i++) {
    expect(cuts[i]!.end).toBeGreaterThan(cuts[i]!.start + 4);
    if (i > 0) expect(cuts[i]!.start).toBeCloseTo(cuts[i - 1]!.end, 6);
  }
  ANCHORS.forEach(([q, nth], idx) => {
    const w0 = ly.get(q, nth).words[0]!.start;
    expect(cuts[idx + 1]!.start).toBeLessThanOrEqual(w0 + 1e-6);
  });
});

test('no scene sets stateful = true', () => {
  const dir = path.join(ROOT, 'app/src/scenes');
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.ts')) continue;
    const src = readFileSync(path.join(dir, f), 'utf8');
    expect(src).not.toContain('stateful = true');
  }
});
