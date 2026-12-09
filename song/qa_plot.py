"""QA picture of the master: waveform, per-stem levels, spectrogram, with section and lyric marks."""
import json, os, sys
import numpy as np, soundfile as sf
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
HERE = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(os.path.join(HERE, "score.json")))
x, sr = sf.read(os.path.join(HERE, "..", "audio", "read-the-light.wav"))
m = x.mean(1)
print("clipped samples (|x|>=0.979):", int((np.abs(x) >= 0.979).sum()), "of", x.size)
fig, ax = plt.subplots(3, 1, figsize=(22, 11), sharex=True, gridspec_kw=dict(height_ratios=[1, 1.2, 1.6]))
t = np.arange(len(m)) / sr
step = 400
ax[0].fill_between(t[::step], np.abs(m[::step]).reshape(-1) * 0 + np.maximum.reduceat(np.abs(m), np.arange(0, len(m), step))[: len(t[::step])], color="k", lw=0)
ax[0].set_ylim(0, 1); ax[0].set_ylabel("peak")
for k, c in (("vocal", "C3"), ("drums", "C0"), ("bass", "C2"), ("other", "C1")):
    y, _ = sf.read(os.path.join(HERE, "out", "stems_mix", f"{k}.wav"))
    y = y.mean(1) if y.ndim > 1 else y
    hop = sr // 20
    r = np.sqrt(np.add.reduceat(y ** 2, np.arange(0, len(y), hop)) / hop)
    ax[1].plot(np.arange(len(r)) / 20, 20 * np.log10(r + 1e-6), c, lw=0.8, label=k)
ax[1].set_ylim(-60, 0); ax[1].legend(loc="lower right"); ax[1].set_ylabel("stem RMS dB")
ax[2].specgram(m[::2], NFFT=2048, Fs=sr / 2, noverlap=1024, cmap="magma", vmin=-110, vmax=-20)
ax[2].set_ylim(0, 12000)
for s in S["sections"]:
    for a in ax: a.axvline(s["start"], color="w" if a is ax[2] else "0.5", lw=0.8)
    ax[0].text(s["start"] + 0.3, 0.92, s["name"], fontsize=9)
for L in S["lines"]:
    ax[1].text(L["syls"][0]["t"], -57, L["text"][:18], fontsize=6, rotation=90, va="bottom")
plt.tight_layout(); out = os.path.join(HERE, "out", "qa_master.png"); plt.savefig(out, dpi=70); print(out)
