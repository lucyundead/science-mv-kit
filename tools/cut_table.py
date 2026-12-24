"""Where can the picture change?  python tools/cut_table.py : for every phrase the last beat at or before its first word (p-doom's rule), and the end of the word before."""
import json, re, bisect
L = json.load(open('data/lyrics.json', encoding='utf8')); L = L['lines'] if isinstance(L, dict) else L; B = json.load(open('data/audio.json', encoding='utf8')); b, d = B['beats'], B['downbeats']
src = open('app/src/scenes/_phrases.ts', encoding='utf8').read(); P = sorted({(int(a), int(x), int(y)) for a, x, y in re.findall(r"\bp\((\d+), (\d+), (\d+), '[lrc]'", src)}); prev = 0
for l, i, j in P:
    w = L[l]['words'][i:j]; s = w[0]['start']; k = bisect.bisect_right(b, s + 0.02) - 1; h = 0.5 * (b[k] + b[min(k + 1, len(b) - 1)]); db = min(abs(b[k] - q) for q in d) < 0.05
    c = b[k] if b[k] >= prev - 0.12 else h if prev - 0.12 <= h <= s + 0.03 else s - 0.02
    print(f"{l:2d}.{i}  sung {s:7.2f}-{w[-1]['end']:7.2f}  word before ends {prev:7.2f}  beat {b[k]:7.3f}{'*' if db else ' '} ({s - b[k]:.2f} early)  -> cut {c:7.3f}  {' '.join(q['w'] for q in w)}"); prev = w[-1]['end']
