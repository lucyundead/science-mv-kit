"""QA picture of a re-sync: one panel per lyric line, the lead-vocal envelope with the word starts
drawn on it (orange; dashed = interpolated, not heard), the beat grid, and the truth in grey when given.

  qa_resync.py DATA_DIR OUT.png [--truth TRUTH_DIR]     (the envelope is audio.json's "vocal")
"""
import argparse
import json
import os

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib import font_manager  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
CJK = os.path.join(HERE, "..", "app", "public", "fonts", "NotoSansSC-700-sub.ttf")  # the song's Han characters


def setup_fonts():
    """Latin labels in DejaVu Sans, Chinese ones in Noto Sans SC (matplotlib falls back along the list)."""
    if not os.path.exists(CJK):
        return None
    font_manager.fontManager.addfont(CJK)
    name = font_manager.FontProperties(fname=CJK).get_name()
    plt.rcParams["font.family"] = ["DejaVu Sans", name]
    return name


def make_figure(data, truth=""):
    setup_fonts()
    L = json.load(open(os.path.join(data, "lyrics.json"), encoding="utf-8"))["lines"]
    A = json.load(open(os.path.join(data, "audio.json"), encoding="utf-8"))
    T = json.load(open(os.path.join(truth, "lyrics.json"), encoding="utf-8"))["lines"] if truth else None
    env = np.array(A["vocal"])
    beats = np.array(A["beats"])
    rows = -(-len(L) // 3)
    fig, axs = plt.subplots(rows, 3, figsize=(24, 2.5 * rows))
    for ax, l in zip(axs.T.ravel(), L):
        t0, t1 = l["start"] - 0.6, l["end"] + 0.6
        f = np.arange(int(t0 * 100), min(int(t1 * 100), len(env)))
        ax.fill_between(f / 100, env[f], color="0.8", lw=0)
        for b in beats[(beats > t0) & (beats < t1)]:
            ax.axvline(b, color="0.9", lw=0.6, zorder=0)
        if T:
            for w in T[l["i"]]["words"]:
                ax.axvline(w["start"], color="0.35", lw=1.0)
        for w in l["words"]:
            ax.axvline(w["start"], color="#E8590C", lw=1.4, ls="-" if w["conf"] > 0 else "--")
            ax.text(w["start"], 1.02, w["w"], fontsize=7, rotation=45, ha="left", va="bottom")
            for s in w.get("syl", [])[1:]:
                ax.plot([s[0]], [0.92], "v", color="#E8590C", ms=4)
        ax.set_xlim(t0, t1)
        ax.set_ylim(0, 1.0)
        ax.set_yticks([])
        ax.tick_params(labelsize=7)
        ax.set_title(f"{l['i']}  {l['section']}", fontsize=8, loc="left", pad=22)
    for ax in axs.T.ravel()[len(L):]:
        ax.set_visible(False)
    fig.suptitle(f"{os.path.abspath(data)}: vocal envelope, word starts (orange; dashed = not heard), "
                 f"syllable splits (triangles), beats (light grid)" + ("; truth (grey)" if T else ""), fontsize=12)
    fig.tight_layout()
    return fig


def main():
    a = argparse.ArgumentParser()
    a.add_argument("data")
    a.add_argument("out")
    a.add_argument("--truth", default="")
    args = a.parse_args()
    make_figure(args.data, args.truth).savefig(args.out, dpi=60)
    print(args.out)


if __name__ == "__main__":
    main()
