"""How closely an AI clip's first and last frames match the MV anchor frames (PSNR in dB, at the clip's size),
and a contact sheet of the clip with the anchors at both ends.

  python tools/ai_ends.py clip.mp4 --first anchor.jpg --last anchor.jpg --sheet out.jpg
"""
import argparse, subprocess, tempfile, os
import numpy as np
from PIL import Image


def frames(path, n=8):
    tmp = tempfile.mkdtemp()
    subprocess.run(["ffmpeg", "-v", "error", "-i", path, os.path.join(tmp, "f_%04d.png")], check=True)
    fs = sorted(os.listdir(tmp))
    return [Image.open(os.path.join(tmp, f)).convert("RGB") for f in fs]


def psnr(a, b):
    a = np.asarray(a, float); b = np.asarray(b.resize(a.shape[1::-1] if False else (a.shape[1], a.shape[0])), float)
    mse = ((a - b) ** 2).mean()
    return 99.0 if mse == 0 else 10 * np.log10(255 ** 2 / mse)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("clip"); p.add_argument("--first"); p.add_argument("--last"); p.add_argument("--sheet")
    a = p.parse_args()
    fr = frames(a.clip)
    out = [f"{len(fr)} frames"]
    if a.first: out.append(f"first vs anchor: {psnr(fr[0], Image.open(a.first).convert('RGB')):.2f} dB")
    if a.last: out.append(f"last vs anchor: {psnr(fr[-1], Image.open(a.last).convert('RGB')):.2f} dB")
    print("  ".join(out))
    if a.sheet:
        pick = [fr[int(i * (len(fr) - 1) / 7)] for i in range(8)]
        tiles = ([Image.open(a.first).convert("RGB")] if a.first else []) + pick + ([Image.open(a.last).convert("RGB")] if a.last else [])
        w, h = 400, 225
        cols = 5; rows = (len(tiles) + cols - 1) // cols
        sh = Image.new("RGB", (cols * w, rows * h), "black")
        for i, t in enumerate(tiles): sh.paste(t.resize((w, h)), ((i % cols) * w, (i // cols) * h))
        sh.save(a.sheet, quality=88)


if __name__ == "__main__":
    main()
