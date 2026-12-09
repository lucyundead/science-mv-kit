"""Tile PNG stills into one labelled sheet: montage.py OUT.jpg a.png b.png ... [--cols 2] [--w 960]"""
import sys, os
from PIL import Image, ImageDraw
args = sys.argv[1:]
cols = 2; w = 960
if "--cols" in args: i = args.index("--cols"); cols = int(args[i + 1]); del args[i:i + 2]
if "--w" in args: i = args.index("--w"); w = int(args[i + 1]); del args[i:i + 2]
out, files = args[0], args[1:]
h = w * 9 // 16
rows = (len(files) + cols - 1) // cols
sheet = Image.new("RGB", (cols * w, rows * (h + 18)), (40, 40, 40))
d = ImageDraw.Draw(sheet)
for k, f in enumerate(files):
    im = Image.open(f).convert("RGB").resize((w, h), Image.LANCZOS)
    x, y = (k % cols) * w, (k // cols) * (h + 18)
    sheet.paste(im, (x, y + 18))
    d.text((x + 4, y + 2), os.path.basename(f), fill=(255, 160, 80))
sheet.save(out, quality=88)
print(out)
