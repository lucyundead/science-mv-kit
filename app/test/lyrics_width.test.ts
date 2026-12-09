import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';
import { Lyrics } from '../src/engine/lyrics';
import { balancedRows } from '../src/scenes/_stellar';

const ROOT = path.resolve(import.meta.dir, '../..');
const ly = new Lyrics(JSON.parse(readFileSync(path.join(ROOT, 'data/lyrics.json'), 'utf8')));
const fontBuf = readFileSync(path.join(ROOT, 'app/public/fonts/Archivo-w1000-900.ttf'));
const font = opentype.parse(fontBuf.buffer.slice(fontBuf.byteOffset, fontBuf.byteOffset + fontBuf.byteLength));

function textWidth(s: string, size: number) {
  const scale = size / font.unitsPerEm;
  let w = 0, prev: any = null;
  for (const ch of s) {
    const g = font.charToGlyph(ch);
    if (prev) w += font.getKerningValue(prev, g);
    w += g.advanceWidth ?? 0;
    prev = g;
  }
  return w * scale;
}

test('every lyric line wraps within 1728 px at size 70', () => {
  const size = 70, maxW = 1728, sp = textWidth(' ', size);
  expect(ly.lines.length).toBeGreaterThanOrEqual(60);
  for (const line of ly.lines) {
    const ws = line.words.map((w) => textWidth(w.w, size));
    const rows = balancedRows(ws, sp, maxW);
    let wi = 0;
    for (const n of rows) {
      const rowW = ws.slice(wi, wi + n).reduce((a, b) => a + b, 0) + sp * Math.max(0, n - 1);
      expect(rowW).toBeLessThanOrEqual(maxW);
      wi += n;
    }
    expect(rows.length).toBeLessThanOrEqual(2);
  }
});
