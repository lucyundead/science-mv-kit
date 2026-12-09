"""Carry a take's timing (data/*.json) over to a re-rendered take of the same arrangement.

  python -I tools/warp_take.py OLD.wav NEW.wav OLD_DATA_DIR NEW_DATA_DIR OUT_DIR

Suno's "Edit" re-renders the whole song: same arrangement, but its time drifts slowly against the old take (here
0.04 s at the start to 0.47 s at the end). This measures the drift every 4 s by cross-correlating the two mixes'
onset envelopes, smooths it (a median over 5 points; points more than 0.15 s off the median are dropped), and maps
every time in the old lyrics.json and audio.json (words, syllables, lines, beats, downbeats, sections, onsets) through
t -> t + drift(t). The envelopes (rms, low, ...) come from the new take's own audio.json, which resync.py measured
from the new audio. Prints the drift table, so a bad fit shows.
"""
import json
import os
import sys

import numpy as np
import soundfile as sf


def envelope(path, fps=100):
    x, sr = sf.read(path, always_2d=True)
    x = x.mean(1)
    hop = sr // fps
    n = len(x) // hop
    frames = np.abs(x[: n * hop]).reshape(n, hop).mean(1)
    flux = np.maximum(0, np.diff(np.log1p(1000 * frames), prepend=0))
    return flux / (flux.std() + 1e-9), len(x) / sr


def drift_table(a, b, fps=100, step=4.0, win=8.0, maxlag=1.5):
    out = []
    n, m, W = len(a), int(maxlag * fps), int(win * fps)
    for c in np.arange(win / 2 + maxlag, n / fps - win / 2 - maxlag, step):
        i = int((c - win / 2) * fps)
        x = a[i:i + W] - a[i:i + W].mean()
        best, lag = -1e9, 0
        for k in range(-m, m + 1):
            y = b[i + k:i + k + W]
            if len(y) < W:
                continue
            s = float(np.dot(x, y - y.mean()))
            if s > best:
                best, lag = s, k
        out.append((float(c), lag / fps))
    return out


def smooth(tab, tol=0.15):
    t = np.array([p[0] for p in tab]); d = np.array([p[1] for p in tab])
    med = np.array([np.median(d[max(0, i - 2):i + 3]) for i in range(len(d))])
    keep = np.abs(d - med) <= tol
    return t[keep], d[keep], t[~keep]


def main():
    old_wav, new_wav, old_dir, new_dir, out_dir = sys.argv[1:6]
    a, _ = envelope(old_wav); b, dur_new = envelope(new_wav)
    tab = drift_table(a, b)
    tk, dk, dropped = smooth(tab)
    print("drift (s) at:", " ".join(f"{t:.0f}:{d:+.2f}" for t, d in zip(tk, dk)))
    print("dropped outliers at:", [round(float(x)) for x in dropped])
    f = lambda t: round(float(t + np.interp(t, tk, dk)), 3)

    L = json.load(open(os.path.join(old_dir, "lyrics.json"), encoding="utf-8"))
    for ln in L["lines"]:
        ln["start"], ln["end"] = f(ln["start"]), f(ln["end"])
        for w in ln["words"]:
            w["start"], w["end"] = f(w["start"]), f(w["end"])
            if "syl" in w:
                w["syl"] = [[f(s), f(e)] for s, e in w["syl"]]
    L["notes"] = (L.get("notes", "") + f" Warped to {os.path.basename(new_wav)} by tools/warp_take.py.").strip()

    A = json.load(open(os.path.join(old_dir, "audio.json"), encoding="utf-8"))
    N = json.load(open(os.path.join(new_dir, "audio.json"), encoding="utf-8"))
    A["beats"] = [f(t) for t in A["beats"]]
    A["downbeats"] = [f(t) for t in A["downbeats"]]
    for s in A["sections"]:
        s["start"], s["end"] = f(s["start"]), f(s["end"])
    A["sections"][-1]["end"] = round(dur_new, 3)
    for k, ev in A["onsets"].items():
        A["onsets"][k] = [[f(t)] + list(rest) for t, *rest in ev]
    if "impact" in A:
        A["impact"] = [[f(t)] + list(rest) for t, *rest in A["impact"]]
    for k in ("fps", "rms", "low", "mid", "high", "vocal", "drums", "bass", "other"):
        A[k] = N[k]
    A["duration"] = N["duration"]
    A["notes"] = A.get("notes", "") + f" Times warped to {os.path.basename(new_wav)} by tools/warp_take.py; envelopes measured on it."
    os.makedirs(out_dir, exist_ok=True)
    json.dump(L, open(os.path.join(out_dir, "lyrics.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(A, open(os.path.join(out_dir, "audio.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print("wrote", out_dir)


if __name__ == "__main__":
    main()
