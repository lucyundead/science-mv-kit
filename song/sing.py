"""Sung vocal from speech: Kokoro TTS says each line in its own language (English af_heart, Mandarin zf_xiaobei,
Spanish ef_dora), WORLD re-times every syllable onto its note from score.json and replaces the pitch with the
melody (scoop, portamento, vibrato).

Run in WSL with the kokoro env:
  PYTHONPATH=~/.cache/stellar-song-pydeps ~/.cache/kokoro-env/bin/python sing.py [--lines 0,1]
Writes stems/vocal_{lead,double,harm}.wav (48 kHz mono) and vocal_timing.json.
"""
import argparse
import json
import os
import re
import sys
import unicodedata
import warnings

import numpy as np
import pyworld as pw
import soundfile as sf
from scipy.signal import resample_poly

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
FS = 24000          # Kokoro rate; WORLD runs here
OUT_FS = 48000
FP = 5.0            # WORLD frame period, ms
HOP = FP / 1000
SCALES = {"G major": [7, 9, 11, 0, 2, 4, 6], "A major": [9, 11, 1, 2, 4, 6, 8],
          "D major": [2, 4, 6, 7, 9, 11, 1], "E major": [4, 6, 8, 9, 11, 1, 3]}  # pitch classes
# Kokoro pipeline code and voice per language; local voice files live in ../cache/voices
VOICES = {"en": ("a", "af_heart"), "zh": ("z", "zf_xiaobei"), "es": ("e", "ef_dora")}


def norm(w, lang="en"):
    """Letters only: accent-folded a-z (en, es) or Han characters (zh)."""
    if lang == "zh":
        return "".join(c for c in w if "一" <= c <= "鿿")
    w = "".join(c for c in unicodedata.normalize("NFD", w.lower()) if not unicodedata.combining(c))
    return re.sub(r"[^a-z]", "", w)


def fallback_weights(words, nsyl, lang):
    """Each word's share of a spoken line when Kokoro gives no word times: its letters (Han characters) + 1, but 3 per
    sung syllable when a Latin word is written shorter than it is said: Kokoro speaks the `say` text, so "M82" lasts
    as long as "M eighty-two" (em-eigh-ty-two). Chinese keeps characters + 1 (the +1 covers the comma pauses)."""
    out = []
    for w, n in zip(words, nsyl):
        k = len(norm(w, lang))
        out.append(k + 1 if lang == "zh" or k >= 2 * n else 3 * n)   # Chinese: the +1 is the pause at each comma
    return out


def third_above(m, key):
    """Diatonic third above in `key` (chromatic notes take a minor third)."""
    scale = SCALES[key]
    pc = m % 12
    if pc not in scale:
        return m + 3
    i = scale.index(pc)
    j = (i + 2) % 7
    step = (scale[j] - pc) % 12
    return m + step


def tts_line(pipe, text, voice, speed, lang="en"):
    audio, tokens, off = [], [], 0.0
    for r in pipe(text, voice=voice, speed=speed):
        a = r.audio.numpy().astype(np.float64)
        for tk in r.tokens or []:   # Kokoro gives word timestamps for English only
            if norm(tk.text, lang) and tk.start_ts is not None:
                tokens.append((tk.text, tk.start_ts + off, tk.end_ts + off))
        audio.append(a)
        off += len(a) / FS
    return np.concatenate(audio), tokens


def smooth(x, n):
    if n <= 1:
        return x
    k = np.hanning(n + 2)[1:-1]
    k /= k.sum()
    return np.convolve(np.pad(x, (n // 2, n - 1 - n // 2), mode="edge"), k, mode="valid")


def split_syllables(energy, voiced, a, b, k):
    """Split frames [a, b) into k syllables at energy valleys between the k strongest voiced peaks."""
    if k == 1:
        return [(a, b)]
    e = smooth(energy[a:b] * voiced[a:b], 9)
    peaks, cand = [], np.argsort(-e)
    sep = max(6, (b - a) // (3 * k))
    for i in cand:
        if e[i] <= 0:
            break
        if all(abs(i - p) >= sep for p in peaks):
            peaks.append(i)
        if len(peaks) == k:
            break
    if len(peaks) < k:  # fall back to an even split
        edges = np.linspace(a, b, k + 1).round().astype(int)
        return list(zip(edges[:-1], edges[1:]))
    peaks.sort()
    cuts = [a] + [a + p + int(np.argmin(e[p:q])) for p, q in zip(peaks, peaks[1:])] + [b]
    return list(zip(cuts[:-1], cuts[1:]))


def stretch_map(n_src, n_dst):
    """Source frame position for each target frame: attack and release at natural speed, middle stretched."""
    if n_dst <= n_src or n_src < 6:
        return np.linspace(0, n_src - 1, n_dst) if n_dst > 0 else np.zeros(0)
    head = min(8, n_src // 3)       # 40 ms of vowel onset kept natural
    tail = min(6, n_src // 4)
    mid_src = n_src - head - tail
    mid_dst = n_dst - head - tail
    m = np.concatenate([np.arange(head),
                        head + np.linspace(0, max(mid_src - 1, 0), mid_dst),
                        n_src - tail + np.arange(tail)])
    return m


def interp_frames(arr, pos):
    i0 = np.clip(np.floor(pos).astype(int), 0, len(arr) - 1)
    i1 = np.clip(i0 + 1, 0, len(arr) - 1)
    f = (pos - np.floor(pos))[:, None]
    return np.exp(np.log(arr[i0] + 1e-16) * (1 - f) + np.log(arr[i1] + 1e-16) * f)


def sing_line(line, x, tokens, *, transpose=0, detune=0.0, delay=0.0, seed=0, soft=False):
    """Return (audio at FS, t0 of audio in song time, word timing list)."""
    f0, tt = pw.harvest(x, FS, frame_period=FP, f0_floor=70, f0_ceil=600)
    sp = pw.cheaptrick(x, f0, tt, FS)
    ap = pw.d4c(x, f0, tt, FS)
    nfr = len(f0)
    voiced = (f0 > 0).astype(float)
    hop = int(FS * HOP)
    energy = np.array([np.sqrt(np.mean(x[max(0, i * hop - hop * 2): i * hop + hop * 2] ** 2) + 1e-12)
                       for i in range(nfr)])

    words = [w for w in line["words"]]
    lang = line.get("lang", "en")
    wtok = [(t, s, e) for t, s, e in tokens]
    if [norm(t, lang) for t, _, _ in wtok] != [norm(w, lang) for w in words]:
        # Kokoro sometimes splits or merges a token, and has no timestamps outside English: split the speech in
        # proportion to the letters (or Han characters) of each word
        if lang == "en":
            print("  token mismatch:", [t for t, _, _ in wtok], "vs", words, file=sys.stderr)
        vi = np.nonzero(voiced)[0]
        s0, s1 = max(vi[0] - 10, 0) * HOP, min(vi[-1] + 10, nfr) * HOP   # inside the audio (demo 4 crashed on line 59)
        nsyl = [sum(1 for q in line["syls"] if q["word"] == wi) for wi in range(len(words))]
        lens = np.array(fallback_weights(words, nsyl, lang), float)
        edges = s0 + (s1 - s0) * np.concatenate([[0], np.cumsum(lens) / lens.sum()])
        wtok = [(w, edges[i], edges[i + 1]) for i, w in enumerate(words)]

    syls = line["syls"]
    # source syllable frame ranges
    src = []
    for wi, (_, s, e) in enumerate(wtok):
        k = sum(1 for sy in syls if sy["word"] == wi)
        a, b = int(round(s / HOP)), min(nfr, max(int(round(e / HOP)), int(round(s / HOP)) + k * 4))
        # Kokoro's token often ends before a final s / t / ks: extend into the gap before the next word
        nxt = int(round(wtok[wi + 1][1] / HOP)) if wi + 1 < len(wtok) else nfr - 1
        floor = 0.015 * np.max(energy)
        while b < min(nxt, nfr - 1) and b < int(round(e / HOP)) + 40 and energy[b] > floor:
            b += 1
        src += split_syllables(energy, voiced, a, b, k)
    assert len(src) == len(syls)

    rng = np.random.default_rng(seed)
    t0 = syls[0]["t"] - 0.4 + delay
    t_end = syls[-1]["t"] + syls[-1]["dur"] + 0.4 + delay
    n = int(np.ceil((t_end - t0) / HOP))
    o_sp = np.full((n, sp.shape[1]), 1e-14)
    o_ap = np.ones((n, ap.shape[1]))
    o_f0 = np.zeros(n)
    o_v = np.zeros(n)          # 1 where the frame is a sung (pitched) frame
    o_note = np.zeros(n)
    o_amp = np.ones(n)
    nuc_level = []
    for (a, b) in src:
        vi = np.nonzero(voiced[a:b])[0]
        seg = energy[a + vi] if len(vi) else energy[a:max(b, a + 1)]
        nuc_level.append(float(np.percentile(seg, 75)) if len(seg) else 0.0)
    ref_level = float(np.median([v for v in nuc_level if v > 0]))

    timing = []
    for j, (sy, (a, b)) in enumerate(zip(syls, src)):
        T, D = sy["t"] + delay, sy["dur"]
        nxt_legato = j + 1 < len(syls) and abs(syls[j + 1]["t"] - (sy["t"] + D)) < 1e-3
        gap = 0.02 if nxt_legato else min(0.06, 0.12 * D)
        vi = np.nonzero(voiced[a:b])[0]
        if len(vi) == 0:
            on, nuc, coda = (a, b), (b, b), (b, b)
        else:
            on, nuc, coda = (a, a + vi[0]), (a + vi[0], a + vi[-1] + 1), (a + vi[-1] + 1, b)
        on_len = min((on[1] - on[0]) * HOP, 0.12)
        coda_len = min((coda[1] - coda[0]) * HOP, 0.12, 0.3 * D)
        nuc_t = (T, T + D - gap - coda_len)
        pieces = [((T - on_len, T), on, False), (nuc_t, nuc, True), ((nuc_t[1], nuc_t[1] + coda_len), coda, False)]
        g = float(np.clip((ref_level / max(nuc_level[j], 1e-6)) ** 0.6, 0.6, 1.8))  # even out loudness, like a singer
        for (ta, tb), (sa, sb), is_nuc in pieces:
            fa, fb = int(round((ta - t0) / HOP)), int(round((tb - t0) / HOP))
            if fb <= fa or sb <= sa:
                continue
            pos = sa + (stretch_map(sb - sa, fb - fa) if is_nuc else np.linspace(0, sb - sa - 1, fb - fa))
            o_sp[fa:fb] = interp_frames(sp, pos) * g * g
            o_ap[fa:fb] = interp_frames(ap, pos)
            vsrc = voiced[np.clip(np.round(pos).astype(int), 0, nfr - 1)]
            o_v[fa:fb] = 1.0 if is_nuc else vsrc
            o_note[fa:fb] = sy["midi"] + transpose
            if is_nuc:
                L = fb - fa
                tl = np.arange(L) * HOP
                env = 1.0 - 0.25 * np.clip(tl / max(D, 0.3), 0, 1)       # gentle decay on held notes
                env *= np.clip((L - np.arange(L)) / 6.0, 0, 1) ** 0.5   # 30 ms release
                o_amp[fa:fb] = env
        timing.append(dict(word=sy["word"], syl=sy["syl"], start=round(T - on_len, 4),
                           vowel=round(T, 4), end=round(T + D - gap, 4)))

    # pitch: note + onset scoop + glide between connected notes + vibrato + slow drift
    logf = np.zeros(n)
    for j, sy in enumerate(syls):
        T, D = sy["t"] + delay, sy["dur"]
        fa = int(round((T - t0) / HOP))
        fb = int(round((T + D - t0) / HOP))
        tl = (np.arange(fa, fb) - fa) * HOP
        m = sy["midi"] + transpose + np.zeros(fb - fa)
        m -= 0.35 * np.exp(-tl / 0.035)                       # scoop into the note
        if D > 0.38:
            depth = 0.28 * np.clip((tl - 0.22) / 0.3, 0, 1)    # vibrato fades in on held notes
            m += depth * np.sin(2 * np.pi * 5.4 * tl + rng.uniform(0, 6.28))
        o_note[fa:fb] = m
    drift = smooth(np.cumsum(rng.normal(0, 0.012, n)), 61)
    drift -= smooth(drift, 401)
    semis = o_note + np.clip(drift, -0.08, 0.08)
    semis = smooth(semis, 7)                                 # 35 ms portamento
    f0o = 440.0 * 2 ** ((semis - 69) / 12) * 2 ** (detune / 12)
    f0o *= (o_v > 0.5)

    sp_out = o_sp * (o_amp ** 2)[:, None]
    ap_out = o_ap
    if soft:
        ap_out = 1 - (1 - o_ap) * 0.72                      # breathier
    sp_out = np.nan_to_num(sp_out, nan=1e-14, posinf=1e-14)
    ap_out = np.clip(np.nan_to_num(ap_out, nan=1.0), 0.0, 1.0)
    f0o = np.nan_to_num(f0o)
    y = pw.synthesize(f0o, np.ascontiguousarray(sp_out), np.ascontiguousarray(ap_out), FS, FP)
    if not np.isfinite(y).all() or np.abs(y).max() > 2.0:
        print(f"  WARNING line {line['i']}: synth peak {np.nanmax(np.abs(y)):.2f}", file=sys.stderr)
    return y, t0, timing


def main():
    ap_ = argparse.ArgumentParser()
    ap_.add_argument("--lines", default="")
    ap_.add_argument("--voice", default="af_heart")
    ap_.add_argument("--speed", type=float, default=0.9)
    ap_.add_argument("--out", default=os.path.join(HERE, "stems"))
    ap_.add_argument("--pick", default="0.9,0.8,1.0", help="speech speeds to try per line ('' = --speed only)")
    a = ap_.parse_args()
    score = json.load(open(os.path.join(HERE, "score.json")))
    sel = [int(i) for i in a.lines.split(",")] if a.lines else range(len(score["lines"]))
    key_of = {s["name"]: s["key"] for s in score["sections"]}
    from kokoro import KPipeline
    pipes, voices = {}, {}
    for lang in sorted({score["lines"][li]["lang"] for li in sel}):
        code, name = VOICES[lang]
        if lang == "en":
            name = a.voice
        local = os.path.join(HERE, "..", "cache", "voices", f"{name}.pt")
        pipes[lang] = KPipeline(lang_code=code, repo_id="hexgrad/Kokoro-82M")
        voices[lang] = local if os.path.exists(local) else name

    n_out = int(score["duration"] * FS) + FS
    tracks = {k: np.zeros(n_out) for k in ("lead", "double", "harm")}
    timing = []

    def place(name, y, t0, gain=1.0):
        i = int(round(t0 * FS))
        j0 = max(0, -i)
        seg = y[j0:]
        i = max(i, 0)
        seg = seg[: n_out - i]
        tracks[name][i:i + len(seg)] += seg * gain

    speeds = [float(v) for v in a.pick.split(",")] if a.pick else [a.speed]
    if len(speeds) > 1:
        from faster_whisper import WhisperModel
        from check_vocal import error_rate
        asr = WhisperModel("small", device="cpu", compute_type="int8")
    picks = {}
    for li in sel:
        line = score["lines"][li]
        lang = line["lang"]
        soft = line["part"] == "soft"
        best = None
        # several speech speeds; keep the take Whisper understands best (ties: the first speed listed)
        for sp in speeds:
            x, tokens = tts_line(pipes[lang], line["say"], voices[lang], sp, lang)
            y, t0, tm = sing_line(line, x, tokens, seed=li, soft=soft)
            if len(speeds) == 1:
                best = (0.0, sp, x, tokens, y, t0, tm)
                break
            segs, _ = asr.transcribe(resample_poly(y, 2, 3).astype(np.float32), language=lang, beam_size=5,
                                     condition_on_previous_text=False)
            w = error_rate(line["text"], " ".join(sg.text for sg in segs), lang)
            if best is None or w < best[0] - 1e-9:
                best = (w, sp, x, tokens, y, t0, tm)
        w, sp, x, tokens, y, t0, tm = best
        picks[li] = dict(speed=sp, wer=round(w, 3))
        place("lead", y, t0, 0.8 if soft else 1.0)
        timing.append(dict(i=li, syls=tm))
        if line["part"] == "chorus":
            y2, t2, _ = sing_line(line, x, tokens, detune=0.09, delay=0.014, seed=100 + li)
            place("double", y2, t2)
            harm = dict(line, syls=[dict(s, midi=third_above(s["midi"], key_of[line["section"]])) for s in line["syls"]])
            y3, t3, _ = sing_line(harm, x, tokens, detune=-0.05, delay=0.008, seed=200 + li)
            place("harm", y3, t3)
        print(f"line {li:2d} {lang} speed {sp} solo err {w:.2f}  {line['text']}")

    os.makedirs(a.out, exist_ok=True)
    for k, v in tracks.items():
        sf.write(os.path.join(a.out, f"vocal_{k}.wav"), resample_poly(v, 2, 1).astype(np.float32), OUT_FS, subtype="FLOAT")
    json.dump(dict(lines=timing, picks=picks), open(os.path.join(HERE, "vocal_timing.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
