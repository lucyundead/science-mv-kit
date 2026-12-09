"""Instrumental from score.json: pads, bass, arp, lead, drums and effects, one stem each.

Pure numpy/scipy synthesis (band-limited polyBLEP oscillators, biquad filters, synthetic
drums). Deterministic: every random source is seeded.  Writes stems/inst_*.wav (48 kHz
stereo float) and stems/hits.json (drum onsets with strengths, for the video).
"""
import json
import os

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 48000
S = json.load(open(os.path.join(HERE, "score.json")))
BEAT, BAR = S["beat"], S["bar"]
N = int(S["duration"] * SR)
SEC = {s["name"]: s for s in S["sections"]}
SEC_BAR = {s["name"]: int(round(s["start"] / BAR)) for s in S["sections"]}
CHORD = {c["bar"]: c["chord"] for c in S["chords"]}
# MIDI of each chord's root near octave 3 (G major, and A major after the lift), and its triad
ROOT = {"C": 48, "D": 50, "A": 57, "Bm": 59, "G": 55, "Em": 52, "F#m": 54, "E": 52, "B": 59, "C#m": 49}
TRIAD = {"C": (0, 4, 7), "D": (0, 4, 7), "A": (0, 4, 7), "Bm": (0, 3, 7), "G": (0, 4, 7), "Em": (0, 3, 7), "F#m": (0, 3, 7),
         "E": (0, 4, 7), "B": (0, 4, 7), "C#m": (0, 3, 7)}
RNG = np.random.default_rng(1512)


def hz(m):
    return 440.0 * 2 ** ((np.asarray(m, float) - 69) / 12)


def tb(bar, beat=0.0):
    return (bar * 4 + beat) * BEAT


def section_of_bar(b):
    for s in S["sections"]:
        if SEC_BAR[s["name"]] <= b < SEC_BAR[s["name"]] + s["bars"]:
            return s["name"]
    return "tail"


def family(sec):
    """'verse3' -> 'verse'; the final chorus plays as a chorus."""
    name = sec.rstrip("0123456789")
    return "chorus" if name == "final" else name


# ---------------------------------------------------------------- oscillators

def blep_saw(freq, phase0=0.0):
    """Band-limited saw for a per-sample frequency array."""
    dt = np.asarray(freq, float) / SR
    ph = (phase0 + np.cumsum(dt)) % 1.0
    y = 2.0 * ph - 1.0
    m = ph < dt
    t = ph[m] / dt[m]
    y[m] -= t + t - t * t - 1.0
    m = ph > 1.0 - dt
    t = (ph[m] - 1.0) / dt[m]
    y[m] -= t * t + t + t + 1.0
    return y


def blep_square(freq, phase0=0.0, pw=0.5):
    return 0.5 * (blep_saw(freq, phase0) - blep_saw(freq, phase0 + pw))


def adsr(n, a, d, s, r, gate):
    """Envelope of n samples: attack a, decay d to level s, release r after gate seconds."""
    t = np.arange(n) / SR
    e = np.where(t < a, t / max(a, 1e-4), s + (1 - s) * np.exp(-(t - a) / max(d, 1e-4)))
    rel = t > gate
    if rel.any():
        g_level = e[min(int(gate * SR), n - 1)]
        e[rel] = g_level * np.exp(-(t[rel] - gate) / max(r, 1e-4))
    return e


def lp(x, fc, order=2):
    sos = butter(order, min(fc, SR * 0.45) / (SR / 2), "low", output="sos")
    return sosfilt(sos, x, axis=0)


def hp(x, fc, order=2):
    sos = butter(order, fc / (SR / 2), "high", output="sos")
    return sosfilt(sos, x, axis=0)


def bp(x, f1, f2, order=2):
    sos = butter(order, [f1 / (SR / 2), min(f2, SR * 0.45) / (SR / 2)], "band", output="sos")
    return sosfilt(sos, x, axis=0)


def tv_lp(x, cutoff, block=512):
    """Time-varying 2-pole lowpass; cutoff is a per-sample array. x: (n,) or (n, ch)."""
    out = np.zeros_like(x)
    zi = None
    for i in range(0, len(x), block):
        fc = float(np.clip(cutoff[min(i + block // 2, len(cutoff) - 1)], 30, SR * 0.45))
        sos = butter(2, fc / (SR / 2), "low", output="sos")
        if zi is None:
            zi = np.zeros((sos.shape[0], 2) + x.shape[1:])
        out[i:i + block], zi = sosfilt(sos, x[i:i + block], axis=0, zi=zi)
    return out


def add(buf, start_s, sig, gain=1.0, pan=0.0):
    """Mix a mono or stereo signal into a stereo buffer at a time in seconds."""
    i = int(round(start_s * SR))
    if i >= len(buf):
        return
    if sig.ndim == 1:
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        sig = np.stack([sig * l * 1.414, sig * r * 1.414], 1)
    j0 = max(0, -i)
    seg = sig[j0:]
    i = max(0, i)
    seg = seg[: len(buf) - i]
    buf[i:i + len(seg)] += seg * gain


def curve(points, n=N):
    """Piecewise-linear automation from [(time_s, value)]."""
    t = np.arange(n) / SR
    p = np.array(points, float)
    return np.interp(t, p[:, 0], p[:, 1])


# ---------------------------------------------------------------- drums

def kick(strength=1.0):
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    f = 46 + 130 * np.exp(-t / 0.028)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 0.30) * (1 - np.exp(-t / 0.002))
    click = hp(RNG.normal(0, 1, n), 3000) * np.exp(-t / 0.004) * 0.35
    return np.tanh(1.6 * (body + click)) * strength


def snare(strength=1.0, clap=False):
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    tone = (np.sin(2 * np.pi * 185 * t) * 0.6 + np.sin(2 * np.pi * 330 * t) * 0.3) * np.exp(-t / 0.07)
    nz = bp(RNG.normal(0, 1, n), 900, 9000) * np.exp(-t / 0.16)
    y = tone * 0.7 + nz * 0.9
    if clap:
        c = np.zeros(n)
        for k, d in enumerate((0.0, 0.011, 0.022, 0.034)):
            i = int(d * SR)
            env = np.exp(-(t[: n - i]) / (0.008 if k < 3 else 0.12))
            c[i:] += env
        y += bp(RNG.normal(0, 1, n), 1100, 5200) * c * 0.8
    return np.tanh(1.3 * y) * strength * 0.8


METAL = np.array([205.3, 304.4, 369.6, 522.7, 540.0, 800.0])


def hat(open_=False, strength=1.0):
    n = int((0.5 if open_ else 0.09) * SR)
    t = np.arange(n) / SR
    m = sum(np.sign(np.sin(2 * np.pi * f * 1.6 * t + k)) for k, f in enumerate(METAL)) / 6
    y = hp(m * 0.6 + RNG.normal(0, 1, n) * 0.7, 7000, 4)
    return y * np.exp(-t / (0.16 if open_ else 0.022)) * strength * 0.45


def crash(strength=1.0):
    n = int(3.0 * SR)
    t = np.arange(n) / SR
    m = sum(np.sign(np.sin(2 * np.pi * f * 2.3 * t + k)) for k, f in enumerate(METAL)) / 6
    y = hp(m * 0.4 + RNG.normal(0, 1, n), 4500, 2)
    y = np.stack([y, np.roll(y, 211)], 1)
    return y * (np.exp(-t / 1.1) * (1 - np.exp(-t / 0.003)))[:, None] * strength * 0.38


def tom(m, strength=1.0):
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    f = hz(m) * (1 + 0.5 * np.exp(-t / 0.03))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.22)
    return np.tanh(1.4 * y) * strength * 0.7


def riser(dur, f0=300, f1=9000):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = RNG.normal(0, 1, (n, 2))
    fc = f0 * (f1 / f0) ** (t / dur)
    y = tv_lp(x, fc * 1.6) - tv_lp(x, fc * 0.6)
    return y * ((t / dur) ** 2.2)[:, None] * 0.5


def impact():
    n = int(4.5 * SR)
    t = np.arange(n) / SR
    f = 30 + 70 * np.exp(-t / 0.12)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 1.4)
    nz = lp(RNG.normal(0, 1, n), 2500) * np.exp(-t / 0.35)
    y = np.tanh(1.8 * boom) + nz * 0.5
    return np.stack([y, y], 1)


def reverse_swell(dur):
    c = crash(1.0)[: int(dur * SR)][::-1]
    return c * np.linspace(0, 1, len(c))[:, None] ** 2


# ---------------------------------------------------------------- patterns

def drums():
    buf = np.zeros((N, 2))
    hits = {"kick": [], "snare": [], "hat": [], "crash": [], "impact": []}

    def K(t, s=1.0):
        add(buf, t, kick(s), 0.95)
        hits["kick"].append([round(t, 4), round(s, 3)])

    def SN(t, s=1.0, clap=False):
        add(buf, t, snare(s, clap), 0.75, 0.05)
        hits["snare"].append([round(t, 4), round(s, 3)])

    def HH(t, s=1.0, open_=False):
        add(buf, t, hat(open_, s), 0.55, 0.3)
        hits["hat"].append([round(t, 4), round(s * (1.6 if open_ else 1), 3)])

    def CR(t, s=1.0):
        add(buf, t, crash(s), 0.8)
        hits["crash"].append([round(t, 4), round(s, 3)])

    for b in range(S["total_bars"]):
        sec = section_of_bar(b)
        lb = b - SEC_BAR.get(sec, 0)
        name = family(sec)
        nb = SEC[sec]["bars"] if sec in SEC else 0
        T = lambda beat: tb(b, beat)  # noqa: E731
        if name == "intro":
            if lb >= nb - 2:
                for e in range(8):
                    HH(T(e * 0.5), 0.35 + 0.25 * (e % 2))
                K(T(0), 0.8)
            if lb == nb - 1:
                for k in range(8):
                    SN(T(2 + k * 0.25), 0.25 + 0.6 * k / 7)
        elif name == "verse" and sec in ("verse1", "verse6"):   # quiet verses: no kick or snare, soft hats only
            for e in range(4):
                HH(T(e + 0.5), 0.25)
        elif name == "verse":
            for beat in (0, 2, 2.5):
                K(T(beat), 1.0 if beat == 0 else 0.85)
            SN(T(1)), SN(T(3))
            for e in range(8):
                HH(T(e * 0.5), 0.5 if e % 2 else 0.3)
            if lb % 4 == 3:
                SN(T(3.75), 0.4)
            if lb == 0:
                CR(T(0), 0.7)
        elif name == "pre":
            for beat in range(4):
                K(T(beat))
            SN(T(1)), SN(T(3))
            for e in range(16):
                HH(T(e * 0.25), 0.25 + 0.2 * (e % 2) + 0.05 * lb)
            if lb == nb - 1:
                for k in range(8):
                    SN(T(2 + k * 0.25), 0.3 + 0.7 * k / 7)
                add(buf, T(2), tom(45), 0.6, -0.3)
                add(buf, T(3), tom(41), 0.6, 0.3)
        elif name == "chorus":
            for beat in range(4):
                K(T(beat))
            SN(T(1), 1.0, True), SN(T(3), 1.0, True)
            for e in range(4):
                HH(T(e + 0.5), 0.7, open_=True)
                HH(T(e), 0.3)
            if sec in ("chorus3", "final"):
                for e in range(16):
                    if e % 4 in (1, 3):
                        HH(T(e * 0.25), 0.3)
            if lb % 4 == 0:
                CR(T(0), 1.0)
            if lb == nb - 1 and sec != "final":
                for k in range(4):
                    SN(T(3 + k * 0.25), 0.5 + 0.15 * k)
        elif name == "bridge":
            K(T(0)), K(T(1.75), 0.8)
            SN(T(2), 1.0, True)
            for e in range(4):
                HH(T(e), 0.35)
            if lb == 0 or lb == 4:
                CR(T(0), 0.8)
            if lb == nb - 1:
                for k, m in enumerate((50, 47, 45, 43, 41, 40)):
                    add(buf, T(2.5 + k * 0.25), tom(m, 0.8), 0.6, -0.4 + 0.16 * k)
        elif name == "breakdown":
            if lb == 3:
                for k in range(12):
                    SN(T(k * 0.25), 0.15 + 0.75 * k / 11)
        elif name == "outro":
            if lb < 2:
                for beat in range(4):
                    K(T(beat), 0.9 - 0.2 * lb)
                SN(T(1), 0.8, True), SN(T(3), 0.8, True)
                for e in range(4):
                    HH(T(e + 0.5), 0.5, open_=True)
            if lb == 0:
                CR(T(0), 1.0)

    # effects: risers into choruses, reverse swells, and the lift into the final chorus (the key change)
    for sec in [x["name"] for x in S["sections"] if x["name"].startswith("pre")]:
        b_end = SEC_BAR[sec] + SEC[sec]["bars"]
        if b_end == SEC_BAR["final"]:
            continue   # the lift below already has its riser and swell
        add(buf, tb(b_end - 2), riser(2 * BAR), 0.55)
        add(buf, tb(b_end) - BAR, reverse_swell(BAR), 0.6)
    add(buf, tb(SEC_BAR["intro"] + SEC["intro"]["bars"] - 2), riser(2 * BAR, 200, 6000), 0.4)
    t_lift = tb(SEC_BAR["final"])
    add(buf, t_lift - 2 * BAR, riser(2 * BAR, 150, 12000), 0.6)
    add(buf, t_lift - BAR, reverse_swell(BAR), 0.5)
    add(buf, t_lift, impact(), 0.6)
    hits["impact"].append([round(t_lift, 4), 0.7])
    return buf, hits


def chord_notes(ch, octave_shift=0):
    r = ROOT[ch] + 12 * octave_shift
    return [r + i for i in TRIAD[ch]]


def pads():
    buf = np.zeros((N, 2))
    for b in range(S["total_bars"]):
        ch = CHORD[b]
        sec = section_of_bar(b)
        name = family(sec)
        if name == "breakdown" and b - SEC_BAR[sec] == 3:
            continue
        notes = [ROOT[ch] - 12] + chord_notes(ch) + [ROOT[ch] + 12]
        dur = BAR + 0.05
        n = int((dur + 1.2) * SR)
        env = adsr(n, 0.25, 0.5, 0.85, 0.9, dur)
        for m in notes:
            for v in range(5):
                det = (v - 2) * 0.06
                f = hz(m + det) * np.ones(n)
                y = blep_saw(f, RNG.uniform()) * env
                add(buf, tb(b) - 0.08, y, 0.035, pan=(v - 2) / 2.2)
    # section-dependent brightness and level
    cut = [(0, 400)]
    lvl = [(0, 0.0)]
    for s in S["sections"]:
        nm = family(s["name"])
        c, g = {"intro": (1800, 0.9), "verse": (1100, 0.7), "pre": (2600, 0.85), "chorus": (4800, 1.0),
                "bridge": (1700, 0.95), "breakdown": (700, 0.8), "outro": (1500, 0.9)}[nm]
        cut += [(s["start"] + 0.3, c), (s["end"] - 0.05, c * (1.6 if nm == "pre" else 1.0))]
        lvl += [(s["start"] + (5 if nm == "intro" else 0.3), g), (s["end"] - 0.05, g)]
    cut[1] = (0.3, 300)
    cut += [(S["sections"][-1]["end"] + 4, 300)]
    lvl += [(S["sections"][-1]["end"] + 6, 0.0)]
    buf = tv_lp(buf, curve(cut))
    return buf * curve(lvl)[:, None]


def bass():
    buf = np.zeros((N, 2))
    for b in range(S["total_bars"]):
        ch = CHORD[b]
        sec = section_of_bar(b)
        name = family(sec)
        lb = b - SEC_BAR.get(sec, 0)
        r = ROOT[ch] - 24  # octave 1-2
        if r < 33:
            r += 12
        steps = []
        if name == "intro" and lb >= SEC["intro"]["bars"] - 2:
            steps = [(e * 0.5, r, 0.45) for e in range(8)]
        elif name == "verse":
            steps = [(e * 0.5, r, 0.42) for e in range(8)]
        elif name == "pre":
            steps = [(e * 0.25, r + (12 if e % 4 == 2 else 0), 0.2) for e in range(16)]
        elif name == "chorus" or (name == "outro" and lb < 2):
            steps = [(e * 0.5, r + (12 if e % 2 else 0), 0.42) for e in range(8)]
        elif name == "bridge":
            steps = [(0, r, 3.8)]
        elif name == "breakdown" and lb == 3:
            steps = [(0, r, 3.0)]
        elif name == "outro" and lb >= SEC["outro"]["bars"] - 2:
            steps = [(0, r, 4.0)]
        for beat, m, length in steps:
            gate = length * BEAT
            n = int((gate + 0.25) * SR)
            f = hz(m) * np.ones(n)
            env = adsr(n, 0.004, 0.12, 0.7, 0.06, gate)
            raw = blep_saw(f) * 0.6 + blep_square(f * 0.5) * 0.5
            t = np.arange(n) / SR
            fenv = np.exp(-t / (0.09 if length < 1 else 0.6))
            dark, bright = lp(raw, 220), lp(raw, 1900)
            y = (dark + (bright - dark) * fenv) * env
            if name == "bridge":
                y = np.tanh(2.2 * y)
            add(buf, tb(b, beat), y, 0.55)
    return buf


def arp():
    buf = np.zeros((N, 2))
    pattern = [0, 1, 2, 3, 4, 3, 2, 1]
    for b in range(S["total_bars"]):
        sec = section_of_bar(b)
        name = family(sec)
        lb = b - SEC_BAR.get(sec, 0)
        if name in ("bridge",) or (name == "breakdown" and lb == 3) or sec == "tail":
            continue
        if name == "intro" and lb < 2:
            continue
        ch = CHORD[b]
        tones = sorted(chord_notes(ch, 1)) + [ROOT[ch] + 24]
        tones = [m - 12 if m > 84 else m for m in tones]
        g = {"intro": 0.5, "verse": 0.45, "pre": 0.6, "chorus": 0.75, "breakdown": 0.55, "outro": 0.6}[name]
        bright = {"intro": 2500, "verse": 2200, "pre": 3500, "chorus": 5000, "breakdown": 1800, "outro": 2600}[name]
        for e in range(16):
            m = tones[pattern[e % 8] % len(tones)] + (12 if (e // 8) % 2 and name == "chorus" else 0)
            n = int(0.4 * SR)
            f = hz(m) * np.ones(n)
            raw = blep_saw(f) * 0.5 + blep_square(f, pw=0.25) * 0.5
            t = np.arange(n) / SR
            env = np.exp(-t / 0.12) * (1 - np.exp(-t / 0.002))
            fenv = np.exp(-t / 0.05)
            d, br = lp(raw, 700), lp(raw, bright)
            y = (d + (br - d) * fenv) * env
            acc = 1.0 if e % 4 == 0 else 0.7
            add(buf, tb(b, e * 0.25), y, 0.11 * g * acc, pan=0.35 * np.sin(e * 0.9))
    # dotted-eighth ping-pong delay
    d = int(0.75 * BEAT * SR)
    out = buf.copy()
    fb = 0.42
    for k in range(1, 6):
        src = buf * (fb ** k)
        sh = np.zeros_like(buf)
        sh[d * k:] = src[: N - d * k]
        if k % 2:
            sh = sh[:, ::-1]
        out += lp(sh, 4000 - 500 * k)
    return out


# the intro riff over G | D | Em | C; the outro plays its first half a whole step up (A major, over A | A)
RIFF = [(0, 0, "D5", 1.5), (0, 1.5, "C5", 0.5), (0, 2, "B4", 2), (1, 0, "A4", 3), (1, 3, "D5", 1),
        (2, 0, "B4", 1.5), (2, 1.5, "A4", 0.5), (2, 2, "G4", 2), (3, 0, "E4", 2), (3, 2, "G4", 2)]
SEMI = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def nm(n):
    return SEMI[n[0]] + (1 if "#" in n else 0) + 12 * (int(n[-1]) + 1)


def lead():
    buf = np.zeros((N, 2))
    events = []
    out_riff = SEC_BAR["outro"] + SEC["outro"]["bars"] - 2
    for bar0, shift in ((SEC_BAR["intro"], 0), (out_riff, 2)):
        for bo, beat, note, length in RIFF:
            if bar0 == out_riff and bo >= 2:
                continue
            events.append((tb(bar0 + bo, beat), nm(note) + shift, length * BEAT, 1.0))
    # soaring counter-line in the final chorus: chord fifths and thirds, one per bar
    b3 = SEC_BAR["final"]
    for lb in range(SEC["final"]["bars"]):
        ch = CHORD[b3 + lb]
        m = chord_notes(ch, 2)[1 if lb % 2 else 2]
        events.append((tb(b3 + lb), m, BAR * 0.95, 0.7))
    for t0, m, gate, g in events:
        n = int((gate + 0.6) * SR)
        t = np.arange(n) / SR
        vib = 1 + 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.clip((t - 0.25) / 0.3, 0, 1)
        f = hz(m) * vib
        raw = blep_square(f, 0, 0.42) * 0.6 + blep_saw(f * 1.003) * 0.4
        env = adsr(n, 0.015, 0.3, 0.75, 0.25, gate)
        y = lp(raw, 3200) * env
        add(buf, t0, y, 0.16 * g, -0.15)
        add(buf, t0 + 0.012, y, 0.1 * g, 0.4)
    return buf


def main():
    os.makedirs(os.path.join(HERE, "stems"), exist_ok=True)
    dr, hits = drums()
    stems = {"drums": dr, "pads": pads(), "bass": bass(), "arp": arp(), "lead": lead()}
    for k, v in stems.items():
        sf.write(os.path.join(HERE, "stems", f"inst_{k}.wav"), v.astype(np.float32), SR, subtype="FLOAT")
        print(k, f"peak {np.abs(v).max():.3f}")
    json.dump(hits, open(os.path.join(HERE, "stems", "hits.json"), "w"))


if __name__ == "__main__":
    main()
