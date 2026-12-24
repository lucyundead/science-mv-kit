# usage: python sheet.py out.jpg cols width f1 f2 ...   (labels each tile with its file stem)
import sys
from PIL import Image, ImageDraw, ImageFont
out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); fs = sys.argv[4:]
ims = [Image.open(f).convert('RGB') for f in fs]
h = round(ims[0].height * w / ims[0].width); rows = -(-len(ims) // cols)
S = Image.new('RGB', (cols * w, rows * h))
d = ImageDraw.Draw(S); font = ImageFont.truetype('arial.ttf', max(14, w // 30))
for i, (im, f) in enumerate(zip(ims, fs)):
    x, y = (i % cols) * w, (i // cols) * h
    S.paste(im.resize((w, h), Image.LANCZOS), (x, y))
    lab = f.replace('\\', '/').split('/')[-1].rsplit('.', 1)[0]
    d.rectangle([x, y, x + d.textlength(lab, font=font) + 8, y + w // 24], fill=(0, 0, 0)); d.text((x + 4, y + 2), lab, fill=(0, 255, 120), font=font)
S.save(out, quality=88)
