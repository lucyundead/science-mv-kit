"""Machine checks of the sung vocal: per-syllable pitch error against the score, and
intelligibility of each line through faster-whisper, in the line's own language: word error rate for
English and Spanish, character error rate for Chinese.

  check_vocal.py STEM.wav [--lines 0,1] [--plot out.png]
"""
import argparse
import json
import os
import re
import unicodedata
import warnings

import numpy as np
import pyworld as pw
import soundfile as sf
from scipy.signal import resample_poly

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))


US = {"neighbour": "neighbor", "vapour": "vapor", "metres": "meters", "millimetres": "millimeters"}  # Whisper spells US


def spell_numbers(s, lang):
    """Digits as words, the way the lyric writes them: '94' -> 'ninety-four', '2015' -> 'twenty fifteen' (a year),
    '3.9' -> 'three point nine', '12' -> 'doce' in Spanish."""
    from num2words import num2words

    def one(m):
        v = m.group(0)
        if "." in v:
            return num2words(float(v), lang=lang)
        n = int(v)
        if lang == "en" and 1900 <= n <= 2099:
            return num2words(n, to="year")
        return num2words(n, lang=lang).replace(" and ", " ")   # 'one hundred and two' -> 'one hundred two'
    return re.sub(r"\d+(?:\.\d+)?", one, s)


def fold(s):
    """Lower case without accents: 'Después' -> 'despues'."""
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if not unicodedata.combining(c))


def words(s, lang="en"):
    """Tokens for the error rate: accent-folded words (en, es), or Han characters (zh; Arabic numerals are read
    as Chinese numerals first, so Whisper's '4月15日' matches the lyric's '四月十五日')."""
    if lang == "zh":
        try:
            import cn2an
            s = cn2an.transform(s, "an2cn")
        except Exception:
            pass
        return [c for c in s if "一" <= c <= "鿿"]
    s = spell_numbers(s, lang)
    return [US.get(w, w) for w in re.sub(r"[^a-z0-9' ]", " ", fold(s)).split()]


def error_rate(ref, hyp, lang="en"):
    """Edit distance over words(..., lang) per reference token: WER for en/es, CER for zh. At most 1: a line can at
    most be missed, and Whisper's loops and echoes run far past that (one loop scored 7.83)."""
    r, h = words(ref, lang), words(hyp, lang)
    d = np.arange(len(h) + 1)
    for i in range(1, len(r) + 1):
        prev, d[0] = d.copy(), i
        for j in range(1, len(h) + 1):
            d[j] = min(prev[j] + 1, d[j - 1] + 1, prev[j - 1] + (r[i - 1] != h[j - 1]))
    return min(1.0, d[len(h)] / max(1, len(r)))


ZH_PROMPT = "以下是普通话歌词，用简体中文。"


def hear(model, audio, lang):
    """Whisper's text for one sung line. Chinese gets a prompt so Whisper writes simplified characters, but on a
    short line it can write the prompt back instead of the line (demo 4's 第二道光 came back as 以下是普通话歌词):
    then the line is heard again without the prompt. Temperature 0 only: Whisper's fallback re-decodes at random,
    and the same audio must give the same text, or two demos cannot be compared."""
    def run(prompt):
        segs, _ = model.transcribe(audio, language=lang, beam_size=5, vad_filter=False, initial_prompt=prompt,
                                   condition_on_previous_text=False, temperature=0.0)
        return " ".join(s.text for s in segs).strip()
    hyp = run(ZH_PROMPT if lang == "zh" else None)
    return run(None) if lang == "zh" and ZH_PROMPT[:6] in hyp else hyp


def main():
    a = argparse.ArgumentParser()
    a.add_argument("wav")
    a.add_argument("--lines", default="")
    a.add_argument("--model", default="small")
    a.add_argument("--plot", default="")
    args = a.parse_args()
    score = json.load(open(os.path.join(HERE, "score.json")))
    x, fs = sf.read(args.wav)
    if x.ndim > 1:
        x = x.mean(1)
    x16 = resample_poly(x, 1, 3).astype(np.float32)  # 48k -> 16k for whisper
    sel = [int(i) for i in args.lines.split(",")] if args.lines else range(len(score["lines"]))
    from faster_whisper import WhisperModel
    model = WhisperModel(args.model, device="cpu", compute_type="int8")

    tot_cents, rows = [], []
    tot_err = {"en": [], "zh": [], "es": []}
    for li in sel:
        L = score["lines"][li]
        t0 = L["syls"][0]["t"] - 0.3
        t1 = L["syls"][-1]["t"] + L["syls"][-1]["dur"] + 0.3
        seg = x[int(t0 * fs): int(t1 * fs)].astype(np.float64)
        if np.abs(seg).max() < 1e-4:
            continue
        f0, tt = pw.harvest(seg, fs, frame_period=5.0, f0_floor=100, f0_ceil=900)
        errs = []
        for sy in L["syls"]:
            a0 = int((sy["t"] - t0 + 0.06) / 0.005)
            a1 = int((sy["t"] + sy["dur"] - t0 - 0.05) / 0.005)
            v = f0[a0:a1]
            v = v[v > 0]
            if len(v) < 3:
                errs.append(np.nan)
                continue
            m = 69 + 12 * np.log2(np.median(v) / 440)
            errs.append(100 * (m - sy["midi"]))
        e = np.array(errs)
        s16 = x16[int(t0 * 16000): int(t1 * 16000)]
        lang = L.get("lang", "en")
        hyp = hear(model, s16, lang)
        w = error_rate(L["text"], hyp, lang)
        tot_cents += list(e[~np.isnan(e)])
        tot_err[lang].append(w)
        rows.append((li, np.nanmedian(np.abs(e)), np.isnan(e).sum(), w, hyp))
        print(f"{li:2d} {lang} |cents| med {np.nanmedian(np.abs(e)):5.1f} max {np.nanmax(np.abs(e)):6.1f} "
              f"unpitched {np.isnan(e).sum()}/{len(e)}  {'CER' if lang == 'zh' else 'WER'} {w:4.2f}  heard: {hyp}")
    c = np.abs(np.array(tot_cents))
    per = "  ".join(f"{k} {np.mean(v):.3f}" for k, v in tot_err.items() if v)
    print(f"ALL: syllables {len(c)}, median |err| {np.median(c):.1f} cents, "
          f"p95 {np.percentile(c, 95):.1f} cents, mean error (WER; CER for zh): {per}")


if __name__ == "__main__":
    main()
