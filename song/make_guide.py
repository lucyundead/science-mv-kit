"""A clean guide track for Suno's Cover mode: the sung lead, a soft sine doubling the melody from
the score, the chords, the bass and a plain beat. No arpeggio, lead riff, doubles, harmonies,
reverb or delay, so the melody, harmony, tempo and form are easy to hear.

  make_guide.py          -> ../suno/upload/guide_clean.wav
"""
import os

import numpy as np
import soundfile as sf
from pedalboard import Compressor, HighpassFilter, Pedalboard

from mix import AUDIO, HERE, N, S, SR, load, pan, section_curve

OUT = os.path.join(HERE, "..", "suno", "upload")


def melody():
    """Sine + soft 2nd harmonic on every scored syllable: the pitch line, with no words."""
    y = np.zeros(N)
    for L in S["lines"]:
        for q in L["syls"]:
            a, n = int(q["t"] * SR), int(q["dur"] * SR * 0.92)
            if a >= N:
                continue
            n = min(n, N - a)
            t = np.arange(n) / SR
            f = 440 * 2 ** ((q["midi"] - 69) / 12)
            env = np.minimum(1, t / 0.015) * np.minimum(1, (n / SR - t) / 0.04)
            y[a:a + n] += env * (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t))
    return y


def rms(x, s0, s1):
    return np.sqrt(np.mean(x[int(s0 * SR):int(s1 * SR)] ** 2)) + 1e-12


def main():
    vchain = Pedalboard([HighpassFilter(110), Compressor(-20, 3.5, 4, 90)])
    v = load("vocal_lead.wav", False)[:N, 0]
    v = vchain(v.astype(np.float32), SR).astype(np.float64)
    parts = {"vocal": pan(v, 0), "melody": pan(melody(), 0),
             "pads": load("inst_pads.wav"), "bass": load("inst_bass.wav"), "drums": load("inst_drums.wav")}
    c1 = next(s for s in S["sections"] if s["name"] == "chorus1")
    target_db = {"vocal": 0, "melody": -10, "pads": -13, "bass": -10, "drums": -11}  # relative to the vocal
    ref = rms(parts["vocal"], c1["start"], c1["end"])
    mix = np.zeros((N, 2))
    for k, x in parts.items():
        g = ref * 10 ** (target_db[k] / 20) / rms(x, c1["start"], c1["end"])
        mix += x[:N] * g
        print(f"{k:7s} gain {20 * np.log10(g):+6.1f} dB")
    # keep the arrangement's shape (light verses, full choruses) so the form is audible
    shape = section_curve({"intro": 0.8, "verse": 0.85, "pre": 0.92, "chorus": 1.0, "bridge": 0.9,
                           "breakdown": 0.95, "outro": 0.8}, 0.05)[:, None]
    mix *= shape
    mix *= 10 ** (-17 / 20) / rms(mix, c1["start"], c1["end"])
    mix *= min(1.0, 0.98 / np.abs(mix).max())   # the supernova hits peak above the chorus level
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, "guide_clean.wav")
    sf.write(p, mix, SR, subtype="PCM_16")
    print(p, f"peak {np.abs(mix).max():.3f}, {N / SR:.2f} s")
    assert os.path.exists(os.path.join(AUDIO, "read-the-light.wav"))


if __name__ == "__main__":
    main()
