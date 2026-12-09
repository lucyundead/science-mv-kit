"""Score resync.py against the exact timing of the synthesized song.

  check_resync.py OUT_DIR [--truth ../data]

The truth files come from the score, so every time in them is exact. A shifted copy of the
truth (one beat late) runs through the same metrics as a negative control: it must fail.
"""
import argparse
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))


def fmeasure(est, ref, tol):
    est, ref = np.asarray(est), np.asarray(ref)
    if not len(est) or not len(ref):
        return 0.0
    hit = sum(np.min(np.abs(ref - e)) <= tol for e in est)
    p, r = hit / len(est), sum(np.min(np.abs(est - x)) <= tol for x in ref) / len(ref)
    return 2 * p * r / max(p + r, 1e-9)


def metrics(A, L, TA, TL):
    m = {}
    m["beat_F70"] = fmeasure(A["beats"], TA["beats"], 0.07)
    m["downbeat_F70"] = fmeasure(A["downbeats"], TA["downbeats"], 0.07)
    ts = {s["name"]: s["start"] for s in TA["sections"]}
    m["section_err_max_s"] = max(abs(s["start"] - ts[s["name"]]) for s in A["sections"] if s["name"] in ts)
    m["section_names_ok"] = [s["name"] for s in A["sections"]] == [s["name"] for s in TA["sections"]]
    ws = [w for l in L["lines"] for w in l["words"]]
    tw = [w for l in TL["lines"] for w in l["words"]]
    e = np.abs([a["start"] - b["start"] for a, b in zip(ws, tw)])
    m["word_start_med_ms"] = 1000 * np.median(e)
    m["word_start_p95_ms"] = 1000 * np.percentile(e, 95)
    m["word_within_100ms"] = float(np.mean(e <= 0.1))
    for lang in ("en", "zh", "es"):   # Second Light sings three languages: each must line up on its own
        el = [abs(a["start"] - b["start"]) for la, lb in zip(L["lines"], TL["lines"]) if lb.get("lang", "en") == lang
              for a, b in zip(la["words"], lb["words"])]
        m[f"word_start_med_ms_{lang}"] = 1000 * float(np.median(el)) if el else 0.0
    sy = [(a, b) for a, b in zip(ws, tw) if "syl" in b and "syl" in a]
    se = np.abs([x[0] - y[0] for a, b in sy for x, y in zip(a["syl"], b["syl"])])
    m["syl_start_med_ms"] = 1000 * np.median(se)
    m["syl_count_ok"] = all(len(a.get("syl", [0])) == len(b.get("syl", [0])) for a, b in zip(ws, tw))
    for k in ("kick", "snare", "hat"):
        m[f"{k}_F50"] = fmeasure([x[0] for x in A["onsets"][k]], [x[0] for x in TA["onsets"][k]], 0.05)
    m["impact_err_ms"] = 1000 * abs(A["onsets"]["impact"][0][0] - TA["onsets"]["impact"][0][0])
    m["duration_err_s"] = abs(A["duration"] - TA["duration"])
    return m


GATES = {"beat_F70": (">=", 0.95), "downbeat_F70": (">=", 0.95), "section_err_max_s": ("<=", 0.10),
         "word_start_med_ms": ("<=", 50), "word_start_p95_ms": ("<=", 150), "word_within_100ms": (">=", 0.90),
         "word_start_med_ms_en": ("<=", 120), "word_start_med_ms_zh": ("<=", 120), "word_start_med_ms_es": ("<=", 120),
         "syl_start_med_ms": ("<=", 80), "syl_count_ok": ("==", True), "section_names_ok": ("==", True), "kick_F50": (">=", 0.85),
         "snare_F50": (">=", 0.80), "impact_err_ms": ("<=", 60), "duration_err_s": ("<=", 0.05)}


def judge(m):
    ok = {k: (m[k] >= v if op == ">=" else m[k] <= v if op == "<=" else m[k] == v) for k, (op, v) in GATES.items()}
    return ok, all(ok.values())


def shifted(TA, TL, dt):
    A = json.loads(json.dumps(TA))
    L = json.loads(json.dumps(TL))
    A["beats"] = [b + dt for b in A["beats"]]
    A["downbeats"] = [b + dt for b in A["downbeats"]]
    for s in A["sections"]:
        s["start"] += dt
    for k in ("kick", "snare", "hat", "impact"):
        A["onsets"][k] = [[t + dt, s] for t, s in A["onsets"][k]]
    for l in L["lines"]:
        for w in l["words"]:
            w["start"] += dt
            if "syl" in w:
                w["syl"] = [[a + dt, b + dt] for a, b in w["syl"]]
    return A, L


def main():
    a = argparse.ArgumentParser()
    a.add_argument("out")
    a.add_argument("--truth", default=os.path.join(HERE, "..", "data"))
    args = a.parse_args()
    TA = json.load(open(os.path.join(args.truth, "audio.json")))
    TL = json.load(open(os.path.join(args.truth, "lyrics.json")))
    # reproduction gate: the truth scored against itself must pass every gate exactly
    m0 = metrics(TA, TL, TA, TL)
    assert judge(m0)[1] and m0["word_start_med_ms"] == 0, m0
    neg = metrics(*shifted(TA, TL, 60 / TA["bpm"]), TA, TL)
    assert not judge(neg)[1], "negative control (one beat late) passed: the gates are blind"
    A = json.load(open(os.path.join(args.out, "audio.json")))
    L = json.load(open(os.path.join(args.out, "lyrics.json")))
    m = metrics(A, L, TA, TL)
    ok, allok = judge(m)
    nok, _ = judge(neg)
    print(f"{'metric':22s} {'resync':>9s} {'gate':>9s}  {'1-beat-late control':>20s}")
    for k, (op, v) in GATES.items():
        print(f"{k:22s} {float(m[k]):9.3f} {op}{float(v):7.3f}  {'PASS' if ok[k] else 'FAIL'}   "
              f"{float(neg[k]):9.3f} {'pass' if nok[k] else 'fail'}")
    worst = sorted(((abs(a["start"] - b["start"]), l["i"], a["w"]) for l, tl in zip(L["lines"], TL["lines"])
                    for a, b in zip(l["words"], tl["words"])), reverse=True)[:8]
    print("worst words (err s, line, word):", [(round(e, 3), i, w) for e, i, w in worst])
    for k in ("kick", "snare", "hat"):
        e, r = np.array([x[0] for x in A["onsets"][k]]), np.array([x[0] for x in TA["onsets"][k]])
        p = np.mean([np.min(np.abs(r - x)) <= 0.05 for x in e]) if len(e) else 0
        rc = np.mean([np.min(np.abs(e - x)) <= 0.05 for x in r]) if len(e) else 0
        print(f"{k}: {len(e)} found / {len(r)} true, precision {p:.2f}, recall {rc:.2f}")
    print("ALL GATES PASS" if allok else "SOME GATES FAIL")


if __name__ == "__main__":
    main()
