"""Mix and master the stems, then write the video's timing data.

Outputs:
  ../audio/read-the-light.wav   48 kHz 24-bit master
  out/stems_mix/{vocal,drums,bass,other}.wav   processed stems (for the envelopes)
  ../data/audio.json   beats, sections, 100 fps envelopes, onsets (pdoom format)
  ../data/lyrics.json  word/syllable timing from the score + the sung timing
"""
import json
import os

import numpy as np
import soundfile as sf
from pedalboard import Compressor, HighShelfFilter, Limiter, LowShelfFilter, PeakFilter, Pedalboard, HighpassFilter
from scipy.signal import butter, oaconvolve, resample_poly, sosfilt

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 48000
S = json.load(open(os.path.join(HERE, "score.json")))
N = int(S["duration"] * SR)
RNG = np.random.default_rng(7)
APP = os.path.join(HERE, "..", "data")
AUDIO = os.path.join(HERE, "..", "audio")


def load(name, stereo=True):
    x, sr = sf.read(os.path.join(HERE, "stems", name), dtype="float64", always_2d=True)
    assert sr == SR
    x = x[:N]
    if len(x) < N:
        x = np.pad(x, ((0, N - len(x)), (0, 0)))
    if stereo and x.shape[1] == 1:
        x = np.repeat(x, 2, 1)
    return x


def pan(mono, p):
    return np.stack([mono * np.cos((p + 1) * np.pi / 4), mono * np.sin((p + 1) * np.pi / 4)], 1) * 1.414


def filt(x, kind, fc, order=2):
    sos = butter(order, np.asarray(fc) / (SR / 2), kind, output="sos")
    return sosfilt(sos, x, axis=0)


def make_ir(t60_lo, t60_hi, dur, predelay=0.02, er=True):
    n = int(dur * SR)
    t = np.arange(n) / SR
    ir = np.zeros((n, 2))
    for ch in range(2):
        nz = RNG.normal(0, 1, n)
        lo = filt(nz, "low", 600) * np.exp(-6.9 * t / t60_lo)
        mi = filt(nz, "band", [600, 4500]) * np.exp(-6.9 * t / (0.5 * (t60_lo + t60_hi)))
        hi = filt(nz, "high", 4500) * np.exp(-6.9 * t / t60_hi)
        ir[:, ch] = (lo + mi + hi) * (1 - np.exp(-t / 0.015))
    if er:
        for k in range(10):
            i = int(RNG.uniform(0.004, 0.06) * SR)
            ir[i, k % 2] += RNG.uniform(0.3, 0.9) * (1 if k % 3 else -1)
    ir /= np.sqrt((ir ** 2).sum() / 2)
    d = int(predelay * SR)
    return np.pad(ir, ((d, 0), (0, 0)))


def reverb(x, ir, hp=200):
    x = filt(x, "high", hp)
    y = np.stack([oaconvolve(x[:, c], ir[:, c])[:N] for c in range(2)], 1)
    return y


def pingpong(x, delay_s, fb, n=6, lpf=3500):
    d = int(delay_s * SR)
    out = np.zeros_like(x)
    for k in range(1, n + 1):
        sh = np.zeros_like(x)
        sh[d * k:] = x[: N - d * k] * fb ** (k - 1)
        out += sh[:, ::-1] if k % 2 else sh
    return filt(out, "low", lpf)


def automation(points):
    t = np.arange(N) / SR
    p = np.array(points, float)
    return np.interp(t, p[:, 0], p[:, 1])


def sidechain(hits, depth=0.55, rel=0.16):
    g = np.ones(N)
    for t, s in hits:
        i = int(t * SR)
        L = min(N - i, int(rel * 5 * SR))
        tt = np.arange(L) / SR
        e = depth * min(1.0, s) * np.exp(-tt / rel) * np.clip(tt / 0.004, 0, 1)
        g[i:i + L] = np.minimum(g[i:i + L], 1 - e)
    return g[:, None]


def true_peak_guard(m, ceil_db=-1.0):
    """Scale the master so its true peak (4x oversampled) stays at or below ceil_db. The clipped master's sample
    peak was -0.2 dBFS but its true peak +4.2 dBFS: players clipped 4.6 % of its 10-ms blocks (8 % of the choruses)."""
    tp = np.abs(resample_poly(m, 4, 1, axis=0)).max()
    return m * min(1.0, 10 ** (ceil_db / 20) / tp)


def section_curve(values, ramp=0.05):
    pts = []
    for s in S["sections"]:
        fam = s["name"].rstrip("0123456789")
        fam = "chorus" if fam == "final" else fam   # the final chorus is mixed as a chorus
        v = values.get(s["name"], values.get(fam, 0.0))
        pts += [(s["start"] + ramp, v), (s["end"] - ramp, v)]
    pts = [(0, pts[0][1])] + pts + [(N / SR, pts[-1][1])]
    return automation(pts)


def main():
    hits = json.load(open(os.path.join(HERE, "stems", "hits.json")))
    dr, pads, bass, arp, lead = (load(f"inst_{k}.wav") for k in ("drums", "pads", "bass", "arp", "lead"))
    v_lead = load("vocal_lead.wav", False)[:, 0]
    v_dbl = load("vocal_double.wav", False)[:, 0]
    v_harm = load("vocal_harm.wav", False)[:, 0]

    vchain = Pedalboard([HighpassFilter(110), LowShelfFilter(250, -2.5), PeakFilter(3000, 3.0, 0.9),
                         HighShelfFilter(9000, 2.5), Compressor(-20, 3.5, 4, 90)])
    proc = lambda x: vchain(x.astype(np.float32), SR).astype(np.float64)  # noqa: E731
    vl, vd, vh = proc(v_lead), proc(v_dbl), proc(v_harm)
    voc = pan(vl, 0) * 1.0 + pan(vd, -0.65) * 0.45 + pan(vh, 0.55) * 0.32
    voc_dry = voc.copy()
    hall = make_ir(2.6, 1.4, 3.2, 0.035)
    plate = make_ir(1.4, 0.9, 1.8, 0.012)
    room = make_ir(0.7, 0.45, 1.0, 0.008)
    send_v = section_curve({"verse": 0.22, "pre": 0.24, "chorus": 0.26, "bridge": 0.38, "breakdown": 0.55,
                            "outro": 0.6, "intro": 0.3})[:, None]
    voc = voc + reverb(voc, hall, 250) * send_v
    voc = voc + pingpong(voc_dry, S["beat"], 0.33) * section_curve(
        {"verse": 0.1, "pre": 0.14, "chorus": 0.16, "bridge": 0.2, "breakdown": 0.3, "outro": 0.35})[:, None]

    sc = sidechain(hits["kick"])
    pads_w = pads * sidechain(hits["kick"], 0.45, 0.2)
    pads_w = pads_w + reverb(pads_w, hall, 150) * 0.45
    bass_w = filt(bass * sc, "high", 32)
    arp_w = arp * sidechain(hits["kick"], 0.35, 0.12)
    arp_w = arp_w + reverb(arp_w, hall, 400) * 0.3
    lead_w = lead + reverb(lead, hall, 300) * 0.4 + pingpong(lead, S["beat"] * 0.75, 0.35) * 0.25
    dr_send = section_curve({"bridge": 0.45, "breakdown": 0.5, "chorus": 0.16, "outro": 0.2}, 0.02)[:, None] + 0.08
    dr_w = filt(dr, "high", 28) + reverb(dr, plate, 350) * dr_send + reverb(dr, room, 200) * 0.12

    # arrangement dynamics: light verses, full choruses
    g_dr = section_curve({"intro": 1.0, "verse": 0.6, "pre": 0.8, "chorus": 1.0, "bridge": 0.9, "breakdown": 1.0,
                          "outro": 0.85}, 0.02)[:, None]
    g_bs = section_curve({"intro": 0.8, "verse": 0.62, "pre": 0.8, "chorus": 1.0, "bridge": 0.85, "breakdown": 0.9,
                          "outro": 0.5}, 0.02)[:, None]
    stems = {"vocal": voc * 1.9, "drums": dr_w * 0.36 * g_dr, "bass": bass_w * 0.62 * g_bs,
             "other": pads_w * 0.55 + arp_w * 0.9 + lead_w * 0.55}
    mix = sum(stems.values())
    master = Pedalboard([HighpassFilter(24), Compressor(-16, 2.0, 25, 220), LowShelfFilter(90, 1.0),
                         HighShelfFilter(11000, 1.0)])
    m = master(mix.astype(np.float32).T.copy(), SR).T.astype(np.float64)
    # loudness to about -12 dBFS RMS over the loud sections, then a brick-wall limiter
    c1s = next(s for s in S["sections"] if s["name"] == "chorus1")
    loud = m[int(c1s["start"] * SR): int(c1s["end"] * SR)]
    gain = 10 ** (-12.5 / 20) / np.sqrt(np.mean(loud ** 2))
    m = m * gain
    m = np.where(np.abs(m) < 0.7, m, np.sign(m) * (0.7 + 0.3 * np.tanh((np.abs(m) - 0.7) / 0.3)))  # soft clip
    lim = Pedalboard([Limiter(-1.5, 120)])
    m = lim(m.astype(np.float32).T.copy(), SR).T.astype(np.float64)
    fade = automation([(0, 1), (N / SR - 2.5, 1), (N / SR, 0)])[:, None]
    m *= fade
    m = true_peak_guard(np.clip(m, -0.98, 0.98))
    os.makedirs(os.path.join(HERE, "out", "stems_mix"), exist_ok=True)
    os.makedirs(AUDIO, exist_ok=True)
    sf.write(os.path.join(AUDIO, "read-the-light.wav"), m.astype(np.float32), SR, subtype="PCM_24")
    for k, v in stems.items():
        sf.write(os.path.join(HERE, "out", "stems_mix", f"{k}.wav"), (v * gain).astype(np.float32), SR)
    c1 = next(s for s in S["sections"] if s["name"] == "chorus1")
    print(f"master gain {20 * np.log10(gain):+.1f} dB, peak {np.abs(m).max():.3f}, "
          f"chorus1 rms {20 * np.log10(np.sqrt(np.mean(m[int(c1['start'] * SR):int(c1['end'] * SR)] ** 2))):.1f} dBFS")
    write_data(m, {k: v * gain for k, v in stems.items()}, hits)


def envelope(x, fps=100, win=0.046):
    mono = x.mean(1) if x.ndim > 1 else x
    hop = SR // fps
    n = len(mono) // hop
    w = int(win * SR)
    sq = np.concatenate([[0], np.cumsum(mono ** 2)])
    c = np.arange(n) * hop
    a, b = np.clip(c - w // 2, 0, len(mono)), np.clip(c + w // 2, 0, len(mono))
    r = np.sqrt((sq[b] - sq[a]) / np.maximum(b - a, 1))
    out = np.zeros(n)
    att, rel = np.exp(-1 / (0.010 * fps)), np.exp(-1 / (0.090 * fps))
    y = 0.0
    for i, v in enumerate(r):
        k = att if v > y else rel
        y = k * y + (1 - k) * v
        out[i] = y
    p = np.percentile(out, 99)
    return np.clip(out / max(p, 1e-9), 0, 1)


def write_data(m, stems, hits):
    os.makedirs(APP, exist_ok=True)
    beat, bar = S["beat"], S["bar"]
    nb = int(S["duration"] / beat)
    beats = [round(i * beat, 4) for i in range(nb + 1)]
    downbeats = beats[::4]
    env = {"rms": envelope(m), "low": envelope(filt(m, "low", 150, 4)),
           "mid": envelope(filt(m, "band", [150, 2000], 4)), "high": envelope(filt(m, "high", 4000, 4))}
    for k, v in stems.items():
        env[k] = envelope(v)
    timing = json.load(open(os.path.join(HERE, "vocal_timing.json")))["lines"]
    tm = {l["i"]: l["syls"] for l in timing}
    vocal_on = []
    lines = []
    for L in S["lines"]:
        sy = tm[L["i"]]
        words = []
        for wi, w in enumerate(L["words"]):
            ss = [s for s in sy if s["word"] == wi]
            syl = [[s["start"], s["end"]] for s in ss]
            words.append(dict(w=w, start=ss[0]["start"], end=ss[-1]["end"], conf=1.0,
                              **({"syl": syl} if len(syl) > 1 else {})))
            vocal_on += [[s["vowel"], 0.8] for s in ss]
        lines.append(dict(i=L["i"], lang=L["lang"], text=L["text"], start=words[0]["start"], end=words[-1]["end"],
                          section=L["section"], part=L["part"], words=words))
    on = {k: sorted(hits[k]) for k in ("kick", "snare", "hat")}
    on["vocal"] = sorted(vocal_on)
    on["crash"] = sorted(hits["crash"])
    on["impact"] = hits["impact"]
    audio = dict(duration=S["duration"], bpm=S["bpm"], beat_period=round(beat, 6), time_signature=4,
                 beats=beats, downbeats=downbeats,
                 sections=[dict(name=s["name"], start=s["start"], end=s["end"]) for s in S["sections"]],
                 chords=S["chords"], fps=100,
                 **{k: [round(float(x), 3) for x in v] for k, v in env.items()},
                 onsets=on,
                 notes="Synthesized song: beats, sections and onsets come from the score (exact). Envelopes: 100 fps, "
                       "46 ms RMS window, one-pole smoothing (10 ms attack / 90 ms release), each divided by its "
                       "99th percentile and clipped to 0..1. low <150 Hz, mid 150-2000 Hz, high >4 kHz of the master; "
                       "vocal/drums/bass/other = processed stem RMS. Extra onset kinds: crash, impact (the supernova).")
    json.dump(audio, open(os.path.join(APP, "audio.json"), "w"))
    json.dump(dict(lines=lines, notes="Word timing by construction: each syllable was re-timed onto its note by "
                   "sing.py; start = consonant onset, end = release."), open(os.path.join(APP, "lyrics.json"), "w"),
              indent=1)
    print(f"wrote audio.json ({len(beats)} beats) and lyrics.json ({len(lines)} lines)")


if __name__ == "__main__":
    main()
