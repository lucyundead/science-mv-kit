"""The song times of every AI hard cut, computed the way src/timeline.ts computes them (beat grid, cut(), sections).
   python tools/seam_times.py   -> prints "name time" lines; the seam check renders t - 1/60 and t + 1/60 around each."""
import json
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
au = json.load(open(ROOT / "data/audio.json", encoding="utf-8"))
ly = json.load(open(ROOT / "data/lyrics.json", encoding="utf-8"))
beats = np.array(au["beats"])
idx = np.arange(len(beats))
beat_at = lambda t: float(np.interp(t, beats, idx))
time_of = lambda b: float(np.interp(b, idx, beats))
lines = lambda q: [l for l in ly["lines"] if l["text"].startswith(q)]
cut = lambda q, n=0: time_of(np.floor(beat_at(lines(q)[n]["words"][0]["start"] + 0.02) * 2) / 2)
sec = lambda name: next(s["start"] for s in au["sections"] if s["name"] == name)
O = lambda t: t + sum(i["dur"] for i in au.get("inserts", []) if t >= i["at"])

intro_bars = round(float(np.interp(sec("verse1"), au["downbeats"], np.arange(len(au["downbeats"])))))
r0 = time_of(beat_at(au["downbeats"][0]) + max(intro_bars - 4, 1) * 4)
i1 = next((s for s in au["sections"] if s["name"] == "interlude1"), None)
i1db = next(d for d in au["downbeats"] if d >= i1["start"]) if i1 else cut("The dust grains stick")
seams = {
    "A1 -> plate I": r0,
    "J1a -> J1b": (cut("from cloud to star", 0) + i1db) / 2,
    "J2a -> J2b": (cut("from cloud to star", 1) + sec("bridge")) / 2,
    "A7 -> supernova": cut("The iron burning"),
    "J3a -> J3b": (cut("from cloud to star", 2) + sec("outro")) / 2,
    "J3c -> A9": cut("and from the ashes"),
    "A9 -> outro (dissolve)": O(156.0),
}
for k, v in seams.items():
    print(f"{v:.4f}  {k}")
