"""Re-time the video to an outside recording (the Suno song).

Rebuilds the two files the video reads, from audio alone:
  audio.json   beats, downbeats, sections, 100 fps envelopes, onsets (kick/snare/hat/vocal/impact)
  lyrics.json  word and syllable times of the 36 known lines

  resync.py SONG.wav [--stems DIR] [--out DIR] [--bpm 116] [--model small]

--stems is a folder of stem WAVs (Suno "Split from mix"). Names are matched loosely:
*vocal* -> vocal, *drum*/*perc* -> drums, *bass* -> bass, anything else -> other. The lead
vocal (a name with "vocal" but not "backing") is the one Whisper hears. A vocal stem is
required; with only vocals + instrumental, the instrumental stands in for the drums. The lyric text, word tokens, sections and syllable counts
come from the current data/lyrics.json (the template), so only the times change.
"""
import argparse
import difflib
import glob
import hashlib
import json
import os
import re
import warnings

import numpy as np
import soundfile as sf
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import resample_poly, stft

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
SR, FPS = 48000, 100
SNAP_ONSET, SNAP_GRID, GRID = 0.12, 0.07, np.array([])  # GRID is set from the beats in main()
from mix import envelope, filt  # noqa: E402  (same envelope recipe as the synthesized song)
from check_vocal import words as norm_words  # noqa: E402


def load(path):
    x, fs = sf.read(path, always_2d=True)
    if fs != SR:
        g = np.gcd(SR, fs)
        x = resample_poly(x, SR // g, fs // g, axis=0)
    return x


def fit(x, n):
    return x[:n] if len(x) >= n else np.pad(x, ((0, n - len(x)), (0, 0)))


def load_stems(d, n):
    groups = {"vocal": [], "lead": [], "drums": [], "bass": [], "other": []}
    for p in sorted(glob.glob(os.path.join(d, "*.wav"))):
        name = os.path.basename(p).lower()
        x = fit(load(p), n)
        if "vocal" in name:
            groups["vocal"].append(x)
            if "backing" not in name:
                groups["lead"].append(x)
        elif "drum" in name or "perc" in name:
            groups["drums"].append(x)
        elif "bass" in name:
            groups["bass"].append(x)
        else:
            groups["other"].append(x)
    out = {k: sum(v) for k, v in groups.items() if v}
    if "lead" not in out and "vocal" in out:
        out["lead"] = out["vocal"]
    print("stems:", {k: len(v) for k, v in groups.items()})
    return out


def flux(x, lo=0, hi=SR / 2):
    """Half-wave rectified log-spectral flux in a band, 100 fps."""
    mono = x.mean(1) if x.ndim > 1 else x
    f, _, Z = stft(mono, SR, nperseg=2048, noverlap=2048 - SR // FPS, boundary="even", padded=True)
    S = np.log1p(100 * np.abs(Z[(f >= lo) & (f < hi)]))
    d = np.maximum(0, np.diff(S, axis=1, prepend=S[:, :1])).sum(0)
    return d[: len(mono) // (SR // FPS)]


def peaks(o, w=4, k=1.0, win=40, minsep=6):
    """Onset frames: local maxima above a moving mean + k * global std."""
    thr = uniform_filter1d(o, 2 * win + 1) + k * o.std()
    c = np.flatnonzero((o == maximum_filter1d(o, 2 * w + 1)) & (o > thr))
    keep = []
    for i in c:
        if not keep or i - keep[-1] >= minsep:
            keep.append(i)
        elif o[i] > o[keep[-1]]:
            keep[-1] = i
    return np.array(keep, int)


def beat_track(o, bpm_hint, lo=80, hi=160, tight=100.0):
    """Tempo from autocorrelation (log-Gaussian prior at the hint), then Ellis's DP beat tracker."""
    o = (o - o.mean()) / (o.std() + 1e-9)
    ac = np.correlate(o, o, "full")[len(o) - 1:]
    lags = np.arange(int(60 * FPS / hi), int(60 * FPS / lo) + 1)
    prior = np.exp(-0.5 * (np.log2(60 * FPS / lags / bpm_hint) / 0.2) ** 2)
    P = lags[np.argmax(ac[lags] * prior)]
    # refine the period to sub-frame precision with a parabola on the autocorrelation peak
    a, b, c = ac[P - 1], ac[P], ac[P + 1]
    Pf = P + 0.5 * (a - c) / (a - 2 * b + c)
    n = len(o)
    score, back = o.copy(), np.full(n, -1)
    for i in range(int(Pf / 2), n):
        j = np.arange(max(0, i - int(2 * Pf)), i - int(Pf / 2) + 1)
        cand = score[j] - tight * np.log((i - j) / Pf) ** 2
        m = np.argmax(cand)
        if cand[m] > 0:
            score[i] += cand[m]
            back[i] = j[m]
    i = n - int(Pf) + np.argmax(score[n - int(Pf):])
    b = []
    while i >= 0:
        b.append(i)
        i = back[i]
    b = np.array(b[::-1], float)
    # smooth the jitter: local linear fit over +-8 beats (Suno tempo is steady)
    idx = np.arange(len(b))
    sm = np.array([np.polyval(np.polyfit(idx[max(0, k - 8):k + 9], b[max(0, k - 8):k + 9], 1), k) for k in idx])
    return sm / FPS, 60 * FPS / Pf


def extend_grid(beats, dur):
    p = np.median(np.diff(beats))
    pre = beats[0] - p * np.arange(int(beats[0] / p), 0, -1)
    post = beats[-1] + p * np.arange(1, int((dur - beats[-1]) / p) + 1)
    return np.concatenate([pre, beats, post])


def downbeat_phase(beats, o_low, o_bass):
    """Bar phase (0..3) where kick + bass onsets are strongest; also the phase per 8-bar window."""
    fr = np.clip(np.round(beats * FPS).astype(int), 0, len(o_low) - 1)
    s = (o_low / (o_low.std() + 1e-9) + o_bass / (o_bass.std() + 1e-9))[fr]
    tot = [s[k::4].mean() for k in range(4)]
    local = [int(np.argmax([s[w + k:w + 32:4].mean() for k in range(4)])) for w in range(0, len(s) - 32, 32)]
    return int(np.argmax(tot)), local


# Whisper often writes Mandarin in traditional characters (還, 聽, 來); a simplified-Chinese prompt steers it to the
# simplified forms the lyrics use, so the characters can be matched.
ZH_PROMPT = "以下是普通话歌词，用简体中文。"


def beat_map(tmpl_beats, take_beats, tmpl_first, take_first):
    """f(demo time) -> take time, before anything else is known about the take: the demo's beat position, moved by
    the beats between the two first vocal onsets, read on the take's beat grid (follows tempo and an offset)."""
    tb, cb = np.asarray(tmpl_beats), np.asarray(take_beats)
    bt = lambda b, t: np.interp(t, b, np.arange(len(b)))  # noqa: E731
    d = bt(cb, take_first) - bt(tb, tmpl_first)
    per = float(np.median(np.diff(cb)))

    def f(t):
        # past either end of the take's grid, go on at its beat period rather than stop at its first or last beat:
        # clamping hid a take 33 s shorter than the demo from form_matches (its demo ending landed on the last beat)
        x = bt(tb, t) + d
        if x > len(cb) - 1:
            return float(cb[-1] + (x - (len(cb) - 1)) * per)
        if x < 0:
            return float(cb[0] + x * per)
        return float(np.interp(x, np.arange(len(cb)), cb))
    return f


MIXED = {"final"}  # sections that switch language line by line


def parse_windows(spec):
    """'en:0-166,zh:148-200' -> [('en', 0.0, 166.0), ('zh', 148.0, 200.0)]: Whisper's language windows given by hand,
    for a take whose form differs from the demo's (then the demo's beats cannot place them)."""
    out = []
    for part in spec.split(','):
        lang, rng = part.split(':')
        a, b = rng.split('-')
        out.append((lang.strip(), float(a), float(b)))
    return out


def lang_windows(template, to=lambda t: t, pad=1.5):
    """[(lang, t0, t1)] in take time: runs of consecutive lines in one language, padded; a mixed-language section
    gets one window per language over the whole section (a short line alone is too little for Whisper)."""
    out, mixed = [], {}
    for L in template:
        lang, sec = L.get("lang", "en"), L["section"]
        if sec in MIXED:
            a, b = mixed.get(sec, (L["start"], L["end"]))
            mixed[sec] = (min(a, L["start"]), max(b, L["end"]))
            continue
        if out and out[-1][0] == lang and out[-1][3] not in MIXED:
            out[-1][2] = L["end"]
        else:
            out.append([lang, L["start"], L["end"], sec])
    for sec, (a, b) in mixed.items():
        for lang in dict.fromkeys(L.get("lang", "en") for L in template if L["section"] == sec):
            out.append([lang, a, b, sec])
    return [(lang, max(0.0, to(a) - pad), to(b) + pad) for lang, a, b, _ in out]


def form_matches(template, to, last_onset, beat, bars=2):
    """Does the take keep the demo's form? The demo's last sung line, mapped onto the take's beats by `to`, must end
    within `bars` bars of the take's last vocal onset. The Second Light Suno take did not: Suno shortened it by 33 s
    (the demo is 310 s), so the demo's beats put the Chinese verse's window 11 s late and the Spanish one 31 s late,
    and Whisper, forced to the wrong language, heard 272 words of 382 instead of 362."""
    end = to(max(L["end"] for L in template))
    return abs(end - last_onset) <= bars * 4 * beat, end


def detect_windows(lead, model, langs, chunk=6.0, hop=3.0, pad=1.5, second=0.25):
    """Whisper's language windows found in the take itself, for a take whose form differs from the demo's: Whisper's
    language identification on overlapping chunks of the lead vocal, restricted to the song's languages; a chunk
    also counts for its second language when that holds `second` of the probability (a mixed-language chorus).
    Each language's chunks merge across gaps of up to one hop, padded by `pad`."""
    from faster_whisper import WhisperModel
    m = WhisperModel(model, device="cpu", compute_type="int8")
    x16 = resample_poly(lead.mean(1), 1, 3).astype(np.float32)
    env = np.sqrt(np.maximum(uniform_filter1d(x16.astype(np.float64) ** 2, 16000), 0.0))  # float32 sums dip below 0
    quiet = 0.1 * float(np.percentile(env, 95))
    hits = {g: [] for g in langs}
    t = 0.0
    while t + chunk <= len(x16) / 16000:
        a, b = int(t * 16000), int((t + chunk) * 16000)
        if float(np.median(env[a:b])) > quiet:
            _, _, probs = m.detect_language(audio=x16[a:b])
            pr = {g: p for g, p in probs if g in hits}
            tot = sum(pr.values()) or 1.0
            ranked = sorted(pr.items(), key=lambda kv: -kv[1])
            for i, (g, p) in enumerate(ranked[:2]):
                if i == 0 or p / tot >= second:
                    hits[g].append((t, t + chunk))
        t += hop
    out = []
    for g, iv in hits.items():
        for a, b in iv:
            if out and out[-1][0] == g and a <= out[-1][2] + hop:
                out[-1][2] = max(out[-1][2], b)
            else:
                out.append([g, a, b])
    return sorted([(g, max(0.0, a - pad), b + pad) for g, a, b in out], key=lambda w: w[1])


def transcribe(lead, model, windows):
    """Whisper on each window with its language forced (a short line alone can be misheard as another language).
    Tokens: words for English and Spanish, characters for Chinese. English uses the English-only model (`model`.en),
    whose word times are tighter."""
    from faster_whisper import WhisperModel
    models = {}
    x16 = resample_poly(lead.mean(1), 1, 3).astype(np.float32)
    out = []
    for lang, t0, t1 in windows:
        name = f"{model}.en" if lang == "en" and not model.endswith(".en") else model
        if name not in models:
            models[name] = WhisperModel(name, device="cpu", compute_type="int8")
        m = models[name]
        segs, _ = m.transcribe(x16[int(t0 * 16000):int(t1 * 16000)], language=lang, beam_size=5,
                               word_timestamps=True, vad_filter=False, condition_on_previous_text=False,
                               initial_prompt=ZH_PROMPT if lang == "zh" else None)
        for s in segs:
            for w in s.words or []:
                for t in norm_words(w.word, lang):
                    out.append((t, t0 + w.start, t0 + w.end, w.probability))
    out.sort(key=lambda h: h[1])
    return out


def global_align(ref, hyp):
    """Needleman-Wunsch over words: the alignment with the best total score over the whole song, so
    a repeated chorus cannot be matched to the wrong repeat (difflib's longest-block-first did that).
    Exact match +2, near match (letter similarity >= 0.5, e.g. born/warm) +1, other substitution -1,
    gap -1. Returns (ref index, hyp index, similarity) for exact and near matches."""
    n, m = len(ref), len(hyp)
    sim = np.array([[1.0 if r == h else difflib.SequenceMatcher(None, r, h).ratio() for h in hyp] for r in ref])
    sub = np.where(sim == 1.0, 2.0, np.where(sim >= 0.5, 1.0, -1.0))
    D = np.zeros((n + 1, m + 1))
    D[:, 0] = -np.arange(n + 1)
    D[0, :] = -np.arange(m + 1)
    B = np.zeros((n + 1, m + 1), np.int8)  # 0 diagonal, 1 up (ref gap), 2 left (hyp gap)
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            c = (D[i - 1, j - 1] + sub[i - 1, j - 1], D[i - 1, j] - 1, D[i, j - 1] - 1)
            B[i, j] = int(np.argmax(c))
            D[i, j] = c[B[i, j]]
    out, i, j = [], n, m
    while i > 0 and j > 0:
        if B[i, j] == 0:
            if sub[i - 1, j - 1] > 0:
                out.append((i - 1, j - 1, float(sim[i - 1, j - 1])))
            i, j = i - 1, j - 1
        elif B[i, j] == 1:
            i -= 1
        else:
            j -= 1
    return out[::-1]


def align(template, heard, v_on, v_env):
    """Match the known word sequence to what Whisper heard; interpolate the misses."""
    ref = [(li, wi, (norm_words(w["w"], L.get("lang", "en")) or [""])[0])
           for li, L in enumerate(template) for wi, w in enumerate(L["words"])]
    # Whisper gives Chinese one token per character, so a Chinese word is matched character by character (matching
    # its first character alone lets a common one, like 接, lock onto the wrong line). Other words: first token.
    toks = []  # (word index k, place in the word, characters in the word, token)
    for k, (li, wi, first) in enumerate(ref):
        if template[li].get("lang", "en") == "zh":
            cs = norm_words(template[li]["words"][wi]["w"], "zh")
            toks += [(k, ci, len(cs), c) for ci, c in enumerate(cs)]
        else:
            toks.append((k, 0, 1, first))
    t = np.full((len(ref), 2), np.nan)
    conf = np.zeros(len(ref))
    lo, hi = {}, {}  # per word: the matched token nearest its start, and nearest its end
    for a, b, sim in global_align([x[3] for x in toks], [h[0] for h in heard]):
        k, ci, n, _ = toks[a]
        if k not in lo or ci < lo[k][0]:
            lo[k] = (ci, heard[b], sim)
        if k not in hi or ci > hi[k][0]:
            hi[k] = (ci, heard[b], sim)
    for k, (ci, h, sim) in lo.items():
        w = template[ref[k][0]]["words"][ref[k][1]]
        n = toks[[x[0] for x in toks].index(k)][2]
        per = (w["end"] - w["start"]) / n  # the template's time per character, to reach the word's own ends
        cj, hj, _ = hi[k]
        t[k] = h[1] - ci * per, hj[2] + (n - 1 - cj) * per
        conf[k] = h[3] * (1.0 if sim == 1.0 else 0.5)
    got = np.flatnonzero(~np.isnan(t[:, 0]))
    # drop matches that run backwards in time (a chorus matched to the wrong repeat)
    ok = [got[0]] if len(got) else []
    for g in got[1:]:
        if t[g, 0] >= t[ok[-1], 0]:
            ok.append(g)
        else:
            t[g] = np.nan
            conf[g] = 0
    ok = np.array(ok, int)
    # misses: share the gap between matched neighbours by syllable count
    nsyl = np.array([len(template[li]["words"][wi].get("syl", [0])) for li, wi, _ in ref], float)
    i = 0
    while i < len(ref):
        if not np.isnan(t[i, 0]):
            i += 1
            continue
        j = i
        while j < len(ref) and np.isnan(t[j, 0]):
            j += 1
        a = t[i - 1, 1] if i > 0 else max(0.0, t[j, 0] - 0.4 * nsyl[i:j].sum()) if j < len(ref) else 0.0
        b = t[j, 0] if j < len(ref) else a + 0.4 * nsyl[i:j].sum()
        # a miss at a line start sits just before the next sung word, a miss at a line end just
        # after the last one: neither takes the whole silence between lines
        if ref[i][1] == 0 and i > 0:
            a = max(a, b - 0.3 * nsyl[i:j].sum())
        elif j < len(ref) and ref[j][1] == 0:
            b = min(b, a + 0.45 * nsyl[i:j].sum())
        edges = a + (b - a) * np.concatenate([[0], np.cumsum(nsyl[i:j])]) / nsyl[i:j].sum()
        t[i:j, 0], t[i:j, 1] = edges[:-1], edges[1:]
        i = j
    # Whisper stretches a line's first word back over the silence before it: when it is too long
    # for its syllables, start it at the last vocal onset inside it
    for k in range(len(ref)):
        if ref[k][1] == 0 and conf[k] > 0 and t[k, 1] - t[k, 0] > 0.35 * nsyl[k] + 0.25:
            inside = v_on[(v_on / FPS > t[k, 0]) & (v_on / FPS < t[k, 1] - 0.08)] / FPS
            t[k, 0] = inside[-1] if len(inside) else t[k, 1] - 0.3 * nsyl[k]
    # then move each start forward to where the lead vocal is actually sounding
    for k in range(len(ref)):
        f0, f1 = int(t[k, 0] * FPS), int(t[k, 1] * FPS)
        if f1 > f0 and v_env[min(f0, len(v_env) - 1)] < 0.1:
            up = np.flatnonzero(v_env[f0:f1] >= 0.1)
            if len(up):
                t[k, 0] = (f0 + up[0]) / FPS
    # snap each start to the nearest vocal onset within 120 ms
    on = v_on / FPS
    for k in range(len(ref)):
        if len(on) and SNAP_ONSET > 0:
            n = on[np.argmin(np.abs(on - t[k, 0]))]
            if abs(n - t[k, 0]) < SNAP_ONSET:
                t[k, 0] = n
        if len(GRID):  # sung words sit on the 16th-note grid
            g = GRID[np.argmin(np.abs(GRID - t[k, 0]))]
            if abs(g - t[k, 0]) < SNAP_GRID:
                t[k, 0] = g
    for k in range(len(ref) - 1):
        t[k, 1] = min(max(t[k, 1], t[k, 0] + 0.06), t[k + 1, 0] - 0.01) if t[k + 1, 0] - t[k, 0] < 1.0 else max(t[k, 1], t[k, 0] + 0.06)
    # lines
    lines, vocal_on = [], []
    for li, L in enumerate(template):
        ws = []
        for wi, w in enumerate(L["words"]):
            k = next(q for q, r in enumerate(ref) if r[0] == li and r[1] == wi)
            s, e = float(t[k, 0]), float(t[k, 1])
            n = len(w.get("syl", [0]))
            word = dict(w=w["w"], start=round(s, 4), end=round(e, 4), conf=round(float(conf[k]), 3))
            if n > 1:
                word["syl"] = syllables(s, e, n, v_on)
            ws.append(word)
            vocal_on += [[sy[0], 0.8] for sy in word.get("syl", [[s, e]])]
        lines.append(dict(i=L["i"], lang=L.get("lang", "en"), text=L["text"], start=ws[0]["start"], end=ws[-1]["end"],
                          section=L["section"], part=L.get("part", "lead"), words=ws))
    matched = (conf > 0).reshape(-1)
    return lines, vocal_on, matched, ref


def syllables(s, e, n, v_on):
    """Split a word at its n-1 vocal onsets nearest the even split; fall back to the even split."""
    even = s + (e - s) * np.arange(n + 1) / n
    on = v_on / FPS
    on = on[(on > s + 0.06) & (on < e - 0.06)]
    cuts = list(even[1:-1])
    for q in range(len(cuts)):
        if len(on):
            c = on[np.argmin(np.abs(on - cuts[q]))]
            if abs(c - cuts[q]) < 0.4 * (e - s) / n and (q == 0 or c > cuts[q - 1] + 0.05):
                cuts[q] = c
    b = [s] + cuts + [e]
    return [[round(b[q], 4), round(b[q + 1] - 0.02 if q < n - 1 else b[q + 1], 4)] for q in range(n)]


def ctc_path(lp, toks, blank):
    """CTC forced alignment (Viterbi). Returns each token's [first, last] frame, or None."""
    T, S = lp.shape[0], 2 * len(toks) + 1
    if T < S // 2 + 1:
        return None
    ext = np.full(S, blank)
    ext[1::2] = toks
    skip = np.zeros(S, bool)
    skip[3::2] = ext[3::2] != ext[1:-2:2]
    NEG = -1e30
    dp = np.full(S, NEG)
    dp[0], dp[1] = lp[0, blank], lp[0, ext[1]]
    bp = np.zeros((T, S), np.int8)
    for t in range(1, T):
        b = np.concatenate([[NEG], dp[:-1]])
        c = np.where(skip, np.concatenate([[NEG, NEG], dp[:-2]]), NEG)
        st = np.stack([dp, b, c])
        k = st.argmax(0)
        dp = st[k, np.arange(S)] + lp[t, ext]
        bp[t] = k
    s = S - 1 if dp[S - 1] >= dp[S - 2] else S - 2
    spans = {}
    for t in range(T - 1, -1, -1):
        if s % 2:
            spans.setdefault(s // 2, [t, t])[0] = t
        s -= bp[t, s]
    return [spans.get(j) for j in range(len(toks))], float(dp.max()) / T


def rise(env, t, back=0.25, frac=0.3):
    """Walk back from a CTC spike (it sits on the vowel) to where the vocal envelope starts rising."""
    f = min(int(t * FPS), len(env) - 1)
    v, g = env[f], f
    while g > max(f - int(back * FPS), 1) and env[g - 1] >= frac * v and env[g - 1] <= env[g] + 0.02:
        g -= 1
    return g / FPS


def score_map(tmpl_audio, beats, secs):
    """f(template time, section) -> the same place on this recording's beat grid: the template's beat position,
    moved by its section's offset in beats. Valid for a cover that keeps the form bar for bar."""
    tb, cb = np.array(tmpl_audio["beats"]), np.asarray(beats)
    ts = {x["name"]: x["start"] for x in tmpl_audio["sections"]}
    cs = {x["name"]: x["start"] for x in secs}
    bt = lambda b, t: np.interp(t, b, np.arange(len(b)))  # noqa: E731

    def f(t, sec):
        d = bt(cb, cs[sec]) - bt(tb, ts[sec])
        return float(np.interp(bt(tb, t) + d, np.arange(len(cb)), cb))
    return f


def score_prediction(template, tmpl_audio, beats, secs):
    """Where the score puts each word on this recording's beat grid."""
    f = score_map(tmpl_audio, beats, secs)
    return [[f(w["start"], L["section"]) for w in L["words"]] for L in template]


def fit_to_score(lines, template, f, v_on, beat, tmpl_on, snap=0.08, hit=0.06):
    """Without CTC (and for any language): each line takes the score's word and syllable times on this recording's
    beat grid. A whole line moves by a multiple of half a beat only when two witnesses agree: the median offset of
    the words Whisper heard in it rounds to that shift (a take moves a line on the beat grid), and the score's vowel
    onsets for the line (`tmpl_on`, from the template's audio.json) then meet this recording's vocal onsets clearly
    more often (+30 % of them, at least 2 more). A move of 1.5 beats or more needs only Whisper (at least 3 words and
    half the line heard, offsets spread within half a beat) and vocal onsets that meet the moved word starts more
    often than the score's: Whisper misplaced no demo line by more than 0.4 s (0.64 beat), and a rhythm that repeats
    hides such a move from the onsets (the perturbed take's line 29). Then each word start snaps to a vocal onset
    within `snap` s, never before the previous word.
    Why: on the demo, Whisper's word times scatter ~0.1 s, misplace whole lines by up to 0.4 s even with many words
    heard, and lean 0.13 s early in Spanish, while the Hold the Line Suno cover sat a median 49 ms from the score.
    Onsets alone are not enough either: the rhythm repeats every beat, so a line shifted by a beat often meets
    other onsets by chance (14 of 60 demo lines did, before this rule).
    A line the take clearly re-phrased keeps Whisper's own times instead (see the comment in the loop): Hold the
    Line's Suno take sang a verse at one line per bar where the guide had one per two bars."""
    on = v_on / FPS
    out, moved, shifted, fell_back = json.loads(json.dumps(lines)), [], 0, []
    # The score map is only worth anything if the take follows the score's form. If the words Whisper heard sit a
    # median of more than half a beat from where the score puts them, it does not (the Second Light Suno take, with
    # its form shortened and wrong language windows, moved words a median 2.0 s, p90 9.3 s): keep Whisper's times.
    gap = [abs(w["start"] - f(tw["start"], T["section"])) for L, T in zip(lines, template)
           for w, tw in zip(L["words"], T["words"]) if w["conf"] > 0]
    if len(lines) >= 8 and gap and float(np.median(gap)) > beat / 2:  # a whole song, not one line
        print(f"fit to score: skipped, Whisper's words sit a median {1000 * float(np.median(gap)):.0f} ms from the "
              "score (more than half a beat): the take does not follow the score's form")
        return out

    def hits(ts):
        return sum(1 for x in ts if np.min(np.abs(on - x)) < hit) if len(on) else 0

    def near(ts, tol=0.12):  # word starts against vowel onsets: a consonant can lead its vowel by ~0.1 s
        return sum(1 for x in ts if np.min(np.abs(on - x)) < tol) if len(on) else 0
    for L, T in zip(out, template):
        sec = T["section"]
        P = [f(w["start"], sec) for w in T["words"]]
        exp = [f(x, sec) for x in tmpl_on if T["start"] - 0.2 <= x <= T["end"] + 0.2]
        heard = [w["start"] - p for w, p in zip(L["words"], P) if w["conf"] > 0]
        # Did the take leave the score here (review C1)? A moved line: see the docstring. Whisper's spread does not
        # matter for that (the perturbed take's line sung 2 beats late spread 0.36 beat). A re-phrased line (sung at
        # another pace, so Whisper's offsets spread over more than half a beat) keeps Whisper's own times, but only
        # when they meet clearly more vocal onsets than the score's word starts (+30 %, at least 2 more): Whisper's
        # noise alone spread 7 demo lines that far, and one onset more is chance (a stray onset by one misheard word
        # did it on demo lines 5, 37 and 41).
        off = 0.0
        q = round(2 * float(np.median(heard)) / beat) * beat / 2 if heard else 0.0
        if len(heard) >= 2 and exp and q != 0.0 and hits([x + q for x in exp]) >= hits(exp) + max(2, 0.3 * len(exp)):
            off = q
        elif len(heard) >= 3 and 2 * len(heard) >= len(L["words"]):
            iqr = float(np.subtract(*np.percentile(heard, [75, 25])))
            if abs(q) > beat and iqr <= beat / 2 and near([p + q for p in P]) > near(P):
                off = q
            elif iqr > beat / 2 and near([w["start"] for w in L["words"]]) >= near(P) + max(2, 0.3 * len(P)):
                fell_back.append(L["i"])
                continue
        # Whisper firmly hears the whole line more than a beat from the score (at least 3 words and half the line,
        # spread within half a beat), and no shift was accepted: the score cannot place this line, keep Whisper's
        if off == 0.0 and len(heard) >= 3 and 2 * len(heard) >= len(L["words"]) and abs(float(np.median(heard))) > beat                 and float(np.subtract(*np.percentile(heard, [75, 25]))) <= beat / 2:
            fell_back.append(L["i"])
            continue
        shifted += off != 0.0
        prev = -1.0
        for w, tw, p in zip(L["words"], T["words"], P):
            s = p + off
            if len(on):
                n = float(on[np.argmin(np.abs(on - s))])
                if abs(n - s) < snap and n > prev + 0.03:
                    s = n
            moved.append(abs(s - w["start"]))
            d, prev = s - p, s
            w["start"] = round(s, 4)
            w["end"] = round(max(s + 0.06, f(tw["end"], sec) + d), 4)
            if "syl" in tw:
                w["syl"] = [[round(f(a, sec) + d, 4), round(f(b, sec) + d, 4)] for a, b in tw["syl"]]
                w["syl"][0][0] = w["start"]
        L["start"], L["end"] = L["words"][0]["start"], L["words"][-1]["end"]
    print(f"fit to score: {shifted}/{len(out)} lines shifted off the score; {len(fell_back)} kept Whisper's times "
          f"{fell_back}; words moved a median {1000 * np.median(moved or [0]):.0f} ms from Whisper "
          f"(p90 {1000 * np.percentile(moved or [0], 90):.0f} ms)")
    if len(fell_back) > len(out) / 4:
        print(f"WARNING: {len(fell_back)} of {len(out)} lines left the score: this take does not follow the guide; "
              "check the QA picture line by line")
    return out


def combine(wh, ct, env, pred=None):
    """With a score prediction (a cover of the scored song): each word keeps whichever measured start,
    CTC (walked back) or Whisper, lies nearer the score; on the Suno cover CTC sat a median 49 ms from
    the score and Whisper 78 ms (253 ms on the 59 words where they disagreed by >200 ms).
    Without one: final word start = mean of the Whisper start and the CTC start walked back to the envelope
    rise. On the synthesized song: median 45 ms, p95 156 ms, 83% within 100 ms (Whisper alone 46/258/0.69,
    CTC alone 35/239/0.79). Lines CTC could not align keep the Whisper times."""
    out = json.loads(json.dumps(wh))
    for L, W, C in zip(out, wh, ct):
        if C.get("ctc") is None:
            continue
        P = pred[L["i"]] if pred else [None] * len(L["words"])
        for w, a, c, p in zip(L["words"], W["words"], C["words"], P):
            r = rise(env, c["start"])
            if p is None:
                w["start"] = round(0.5 * (a["start"] + r), 4)
            else:  # the score referees: keep the measured start nearer to it, CTC on a tie
                w["start"] = round(r if abs(r - p) <= abs(a["start"] - p) + 0.03 else a["start"], 4)
            w["end"] = round(max(w["start"] + 0.06, 0.5 * (a["end"] + c["end"])), 4)
            if "syl" in c:
                st = [w["start"]] + [max(w["start"] + 0.04, rise(env, q[0], back=0.15)) for q in c["syl"][1:]] + [w["end"]]
                st = np.maximum.accumulate(st)
                w["syl"] = [[round(st[k], 4), round(st[k + 1] - 0.02 if k < len(st) - 2 else st[k + 1], 4)]
                            for k in range(len(st) - 1)]
        L["start"], L["end"] = L["words"][0]["start"], L["words"][-1]["end"]
    return out


def ctc_refine(lines, lead, model_dir, syl_text):
    """Re-time every word (and syllable) by CTC forced alignment with wav2vec2 on the lead vocal,
    one window per line around the Whisper estimate. Lines whose alignment scores badly keep the
    Whisper times."""
    import torch
    from transformers import Wav2Vec2ForCTC
    vocab = json.load(open(os.path.join(model_dir, "vocab.json")))
    blank, delim = vocab["<pad>"], vocab["|"]
    model = Wav2Vec2ForCTC.from_pretrained(model_dir).eval()
    x16 = resample_poly(lead.mean(1), 1, 3).astype(np.float32)
    kept = []
    for i, L in enumerate(lines):
        if L.get("lang", "en") != "en":   # the CTC vocabulary is English letters: other lines keep Whisper's times
            kept.append(i)
            continue
        lo = max(L["start"] - 1.0, lines[i - 1]["end"] - 0.3 if i else 0.0, 0.0)
        hi = min(L["end"] + 1.0, lines[i + 1]["start"] + 0.3 if i + 1 < len(lines) else L["end"] + 1.0)
        seg = x16[int(lo * 16000):int(hi * 16000)]
        seg = (seg - seg.mean()) / (seg.std() + 1e-7)
        with torch.inference_mode():
            lp = torch.log_softmax(model(torch.from_numpy(seg)[None]).logits[0], -1).numpy()
        toks, owner = [], []
        for wi, w in enumerate(L["words"]):
            if wi:
                toks.append(delim)
                owner.append(-1)
            for c in w["w"].upper():
                if c in vocab:
                    toks.append(vocab[c])
                    owner.append(wi)
        res = ctc_path(lp, toks, blank)
        if res is None or res[1] < -3.0:
            kept.append(i)
            continue
        spans, L["ctc"] = res
        dt = len(seg) / 16000 / lp.shape[0]
        for wi, w in enumerate(L["words"]):
            idx = [k for k, o in enumerate(owner) if o == wi]
            w["start"] = round(lo + spans[idx[0]][0] * dt, 4)
            w["end"] = round(lo + (spans[idx[-1]][1] + 1) * dt, 4)
            if "syl" in w:  # syllable k starts at its first letter
                st, c = [], 0
                for tx in syl_text[i][wi]:
                    st.append(lo + spans[idx[min(c, len(idx) - 1)]][0] * dt)
                    c += sum(ch.upper() in vocab for ch in tx)
                st.append(w["end"])
                w["syl"] = [[round(st[k], 4), round(st[k + 1] - 0.02 if k < len(st) - 2 else st[k + 1], 4)]
                            for k in range(len(st) - 1)]
        L["start"], L["end"] = L["words"][0]["start"], L["words"][-1]["end"]
    print(f"CTC re-timed {len(lines) - len(kept)}/{len(lines)} lines; kept Whisper times for {kept}")
    return lines


def phase_from_melody(beats, lines, template, tmpl_audio):
    """For a cover of the scored song: the bar phase (0..3) at which the sung words sit where the
    score puts them in the bar. Returns (phase, mean circular error in beats for each phase)."""
    tb = np.array(tmpl_audio["beats"])
    tph = tmpl_audio["downbeats"][0]
    t0 = int(np.argmin(np.abs(tb - tph)))
    ref = np.array([(np.interp(w["start"], tb, np.arange(len(tb))) - t0) % 4 for L in template for w in L["words"]])
    got = np.array([np.interp(w["start"], beats, np.arange(len(beats))) for L in lines for w in L["words"]])
    err = []
    for k in range(4):
        d = (got - k - ref) % 4
        err.append(float(np.mean(np.minimum(d, 4 - d))))
    return int(np.argmin(err)), err


def sections_from_lines(lines, downbeats, dur):
    """A section starts on the latest downbeat that is after the previous section's last word, no
    later than the downbeat nearest its own first word, and a whole number of 4-bar phrases after the
    previous section's start (so an outro that opens with instrumental bars starts with them)."""
    order, first, last = [], {}, {}
    for L in lines:
        if L["section"] not in first:
            first[L["section"]] = L["start"]
            order.append(L["section"])
        last[L["section"]] = L["end"]
    bars = [0]
    for i, sname in enumerate(order):
        near = int(np.argmin(np.abs(downbeats - first[sname])))
        lo = last[order[i - 1]] if i > 0 else 0.0
        cand = [b for b in range(bars[-1] + 1, near + 1) if downbeats[b] >= lo - 0.05 and (b - bars[-1]) % 4 == 0]
        bars.append(cand[-1] if cand else near)
    starts = [0.0] + [float(downbeats[b]) for b in bars[1:]]
    names = ["intro"] + order
    return [dict(name=n, start=round(starts[i], 4), end=round(starts[i + 1] if i + 1 < len(starts) else dur, 4))
            for i, n in enumerate(names)]


def add_tail_sections(secs, tmpl_audio, downbeats, dur):
    """The template's sections after the last sung one (the outro has no vocal, so no line names it): each placed on
    the take's downbeats, the template's number of bars after the last sung section's start (review I3)."""
    tn = [x["name"] for x in tmpl_audio["sections"]]
    if not secs or secs[-1]["name"] not in tn:
        return secs
    k, bar = tn.index(secs[-1]["name"]), 4 * tmpl_audio["beat_period"]
    db = np.asarray(downbeats)
    i0 = int(np.argmin(np.abs(db - secs[-1]["start"])))
    out = [dict(x) for x in secs]
    for t in tmpl_audio["sections"][k + 1:]:
        i = i0 + int(round((t["start"] - tmpl_audio["sections"][k]["start"]) / bar))
        start = round(float(db[i]), 4) if i < len(db) else round(dur, 4)
        out[-1]["end"] = start
        out.append(dict(name=t["name"], start=start, end=round(dur, 4)))
    return out


def cache_key(lead, model, windows):
    """Whisper hears only the lead vocal, in these windows: key its cache on exactly that audio (review M6: a rebuilt
    demo or a second Suno take of the same length keeps the WAV's size, so a size-based key reused old words)."""
    return [hashlib.md5(np.ascontiguousarray(lead).tobytes()).hexdigest(), model, "en: .en model", windows]


def main():
    a = argparse.ArgumentParser()
    a.add_argument("song")
    a.add_argument("--stems", default="")
    a.add_argument("--out", default=os.path.join(HERE, "..", "data"))
    a.add_argument("--template", default=os.path.join(HERE, "..", "data", "lyrics.json"))
    a.add_argument("--bpm", type=float, default=116.0)
    a.add_argument("--model", default="small")
    a.add_argument("--ctc", default=os.path.join(HERE, "..", "cache", "wav2vec2-base-960h"),
                   help="wav2vec2 model folder for CTC forced alignment (skipped if absent)")
    a.add_argument("--tagline", default="", help="title-card line naming who made what (shown under the title)")
    a.add_argument("--credit", action="append", default=[], help="an end-credit line (repeat for each line)")
    a.add_argument("--referee", action="store_true",
                   help="the recording is a cover of the scored song: let the score pick between CTC and Whisper")
    a.add_argument("--snap-onset", type=float, default=0.12, help="snap word starts to a vocal onset within this many s (0 = off)")
    a.add_argument("--snap-grid", type=float, default=0.0, help="then to the 16th-note grid within this many s (0 = off)")
    a.add_argument("--windows", default="", help="Whisper's language windows by hand, e.g. en:0-166,zh:148-200 (a take whose form differs)")
    args = a.parse_args()
    template = json.load(open(args.template))["lines"]
    ta = os.path.join(os.path.dirname(args.template), "audio.json")  # the template's audio data

    mix = load(args.song)
    n = len(mix)
    dur = round(n / SR, 3)
    st = load_stems(args.stems, n) if args.stems else {}
    if "lead" not in st:  # on the full mix Whisper loses whole choruses (tested: 37% of words within 100 ms)
        raise SystemExit("resync.py needs --stems with at least a vocal stem (a file with 'vocal' in its name)")
    lead = st["lead"]
    drums = st.get("drums", st.get("other", mix))
    bass = st.get("bass", filt(mix, "low", 150, 4))

    # beats and bars
    o_mix = flux(mix)
    o_low = flux(drums, 30, 150)
    o_bass = flux(bass, 30, 300)
    beats, bpm = beat_track(o_mix + flux(drums), args.bpm)
    beats = extend_grid(beats, dur)
    beats = beats[(beats >= -1e-6) & (beats <= dur)]
    ph, local = downbeat_phase(beats, o_low, o_bass)
    downbeats = beats[ph::4]
    print(f"tempo {bpm:.2f} BPM, {len(beats)} beats, downbeat phase {ph}, per-8-bar phases {local}")

    # onsets
    def ons(o, **kw):
        p = peaks(o, **kw)
        s = o[p] / (np.percentile(o[p], 95) + 1e-9) if len(p) else []
        return [[round(i / FPS, 4), round(float(min(1.0, v)), 3)] for i, v in zip(p, s)]
    on = {"kick": ons(o_low, k=1.5, minsep=12), "snare": ons(flux(drums, 1000, 5000), k=1.5, minsep=12),
          "hat": ons(flux(drums, 7000), k=0.6, minsep=6)}
    v_on = peaks(flux(lead, 150, 4000), k=0.4, minsep=6)

    global SNAP_ONSET, SNAP_GRID, GRID
    SNAP_ONSET, SNAP_GRID = args.snap_onset, args.snap_grid
    GRID = np.interp(np.arange(0, len(beats) - 1 + 1e-9, 0.25), np.arange(len(beats)), beats) if SNAP_GRID > 0 else np.array([])
    cache = os.path.join(args.out, "heard.json")  # Whisper is the slow step: reuse it for the same song
    # Whisper's windows on the take's own beats (review I1): demo beat positions, moved by the first vocal onsets
    if args.windows:
        windows = parse_windows(args.windows)
    elif os.path.exists(ta):
        tmpl_audio = json.load(open(ta))
        to = beat_map(tmpl_audio["beats"], beats, tmpl_audio["onsets"]["vocal"][0][0], v_on[0] / FPS if len(v_on) else 0.0)
        beat = float(np.median(np.diff(beats)))
        ok, end = form_matches(template, to, v_on[-1] / FPS if len(v_on) else dur, beat)
        if ok:
            windows = lang_windows(template, to, pad=4 * beat + 0.25)
        else:
            langs = list(dict.fromkeys(L.get("lang", "en") for L in template))
            print(f"form: the demo's last line maps to {end:.1f} s, the take's last vocal onset is at "
                  f"{v_on[-1] / FPS:.1f} s: the take does not keep the demo's form; language windows from the audio")
            windows = detect_windows(lead, args.model, langs)
            print("language windows:", [(g, round(a, 1), round(b, 1)) for g, a, b in windows])
    else:
        windows = lang_windows(template)
    key = cache_key(lead, args.model, windows)
    if os.path.exists(cache) and json.load(open(cache))["key"] == json.loads(json.dumps(key)):
        heard = [tuple(h) for h in json.load(open(cache))["heard"]]
    else:
        heard = transcribe(lead, args.model, windows)
        os.makedirs(args.out, exist_ok=True)
        json.dump(dict(key=key, heard=heard), open(cache, "w"))
    lines, vocal_on, matched, ref = align(template, heard, v_on, envelope(lead))
    ct = None
    if args.ctc and os.path.exists(os.path.join(args.ctc, "model.safetensors")):
        score = json.load(open(os.path.join(HERE, "score.json")))["lines"]
        syl_text = [[[q["text"] for q in L["syls"] if q["word"] == wi] for wi in range(len(L["words"]))] for L in score]
        try:
            ct = ctc_refine(json.loads(json.dumps(lines)), lead, args.ctc, syl_text)
            json.dump(dict(whisper=lines, ctc=ct), open(os.path.join(args.out, "lyrics_parts.json"), "w"))  # for QA
            wh_lines, lead_env = lines, envelope(lead)
            lines = combine(lines, ct, lead_env)
        except Exception as e:  # e.g. the model download is not complete yet
            print("CTC skipped:", type(e).__name__, str(e)[:200])
        vocal_on = [[sy[0], 0.8] for L in lines for w in L["words"] for sy in w.get("syl", [[w["start"], w["end"]]])]
    on["vocal"] = sorted(vocal_on)
    if os.path.exists(ta):  # a cover keeps the melody: trust where the words fall in the bar
        ph2, err = phase_from_melody(beats, lines, template, json.load(open(ta)))
        print(f"bar phase from the melody: {ph2} (mean word offset per phase, beats: {np.round(err, 2).tolist()}); "
              f"from kick+bass: {ph}")
        if ph2 != ph:
            ph = ph2
            downbeats = beats[ph::4]
    secs = sections_from_lines(lines, downbeats, dur)
    if args.referee and os.path.exists(ta) and ct is None:
        tmpl_audio = json.load(open(ta))
        lines = fit_to_score(lines, template, score_map(tmpl_audio, beats, secs), v_on,
                             float(np.median(np.diff(beats))), [x[0] for x in tmpl_audio["onsets"]["vocal"]])
        vocal_on = [[sy[0], 0.8] for L in lines for w in L["words"] for sy in w.get("syl", [[w["start"], w["end"]]])]
        on["vocal"] = sorted(vocal_on)
    if args.referee and os.path.exists(ta) and ct is not None:
        pred = score_prediction(template, json.load(open(ta)), beats, secs)
        lines = combine(wh_lines, ct, lead_env, pred)
        secs = sections_from_lines(lines, downbeats, dur)
        vocal_on = [[sy[0], 0.8] for L in lines for w in L["words"] for sy in w.get("syl", [[w["start"], w["end"]]])]
        on["vocal"] = sorted(vocal_on)
        e = np.abs(np.array([w["start"] for L in lines for w in L["words"]]) - np.concatenate(pred))
        print(f"score referee: word starts sit a median {1000 * np.median(e):.0f} ms from the score (p90 {1000 * np.percentile(e, 90):.0f} ms)")
    # the lift into the final chorus (the key change): the strongest broadband hit within 150 ms of its downbeat
    c3 = next(s["start"] for s in secs if s["name"] == "final")
    w = np.arange(int((c3 - 0.15) * FPS), int((c3 + 0.15) * FPS))
    on["impact"] = [[round(float(w[np.argmax(o_mix[w])]) / FPS, 4), 1.0]]

    if os.path.exists(ta):
        secs = add_tail_sections(secs, json.load(open(ta)), downbeats, dur)
    env = {"rms": envelope(mix), "low": envelope(filt(mix, "low", 150, 4)),
           "mid": envelope(filt(mix, "band", [150, 2000], 4)), "high": envelope(filt(mix, "high", 4000, 4)),
           "vocal": envelope(st.get("vocal", lead)), "drums": envelope(drums), "bass": envelope(bass),
           "other": envelope(st.get("other", filt(mix, "band", [300, 6000], 4)))}
    audio = dict(duration=dur, bpm=round(bpm, 3), beat_period=round(60 / bpm, 6), time_signature=4,
                 beats=[round(float(b), 4) for b in beats], downbeats=[round(float(b), 4) for b in downbeats],
                 sections=secs, fps=FPS, **{k: [round(float(x), 3) for x in v] for k, v in env.items()}, onsets=on,
                 notes=f"Analysed from {os.path.basename(args.song)} by song/resync.py: DP beat tracker, "
                       "downbeat phase from kick+bass onsets, sections from the first line of each section snapped "
                       "to the nearest downbeat, envelopes as in mix.py, onsets from band-limited spectral flux of "
                       "the drum stem, word times from faster-whisper matched to the known lyrics.")
    if args.tagline:
        audio["tagline"] = args.tagline
    if args.credit:
        audio["credits"] = args.credit
    os.makedirs(args.out, exist_ok=True)
    json.dump(audio, open(os.path.join(args.out, "audio.json"), "w"))
    json.dump(dict(lines=lines, notes="Word times from faster-whisper word timestamps on the lead vocal, matched "
                   "to the known lyrics; unmatched words share the gap by syllable count; starts snapped to vocal "
                   "onsets within 120 ms. conf 0 = interpolated."), open(os.path.join(args.out, "lyrics.json"), "w"), indent=1)
    print(f"matched {matched.sum()}/{len(matched)} words by ear")
    for L in lines:
        m = sum(w["conf"] > 0 for w in L["words"])
        flag = "  <-- check" if m < 0.5 * len(L["words"]) else ""
        print(f"{L['i']:2d} {L['section']:9s} {L['start']:7.2f} {m}/{len(L['words'])} {L['text']}{flag}")
    print("sections:", [(s["name"], s["start"]) for s in secs], "impact", on["impact"])


if __name__ == "__main__":
    main()
