"""The Suno sheet's sung lines must be the score's lines, in order (Chinese compared without the word spaces).

  python check_sheet.py      -> OK
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    S = json.load(open(os.path.join(HERE, "score.json"), encoding="utf-8"))
    txt = open(os.path.join(HERE, "..", "suno", "suno_input.txt"), encoding="utf-8").read()
    block = txt.split("=== Lyrics ===", 1)[1].split("\n===", 1)[0]
    sung = [ln.strip() for ln in block.splitlines() if ln.strip() and not ln.strip().startswith("[")]
    want = [L["text"].replace(" ", "") if L["lang"] == "zh" else L["text"] for L in S["lines"]]
    for i, (a, b) in enumerate(zip(sung, want)):
        assert a == b, f"line {i}: sheet {a!r} != score {b!r}"
    assert len(sung) == len(want), (len(sung), len(want))
    # lyrics.txt too: every sung line, Chinese written without the word spaces the score uses for karaoke
    txt = open(os.path.join(HERE, "..", "lyrics.txt"), encoding="utf-8").read().splitlines()
    body = [ln.strip() for ln in txt[3:] if ln.strip() and not ln.strip().startswith("[")]
    assert body == want, [(a, b) for a, b in zip(body, want) if a != b][:3]
    print("OK")


if __name__ == "__main__":
    main()
