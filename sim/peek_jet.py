"""python peek_jet.py <name> <out.jpg> : side views of the jet run (brightness summed along the line of sight, red = cool, blue-green = hot), one strip per frame."""
import json, sys, numpy as np
from PIL import Image, ImageDraw
n, out = sys.argv[1:3]; D = f'../assets/sim/{n}'; m = json.load(open(f'{D}/meta.json')); nx, ny, nz = m['dims']; F = m['frames']; ks = np.unique(np.linspace(0, len(F) - 1, min(12, len(F))).round().astype(int)); S = []
for k in ks:
    a = np.fromfile(f'{D}/f_{k:03d}.bin', np.uint8).reshape(nz, ny, nx, 2).astype(np.float32) / 255; e = np.where(a[..., 0] > 0.02, 10 ** (-4 + 4.5 * a[..., 0]), 0); h = np.clip((a[..., 1] - 0.45) / 0.35, 0, 1); hot = (e * h).sum(1); cool = (e * (1 - h)).sum(1); s = lambda q: 1 - np.exp(-q * 6)
    im = np.stack([s(cool) + 0.25 * s(hot), 0.25 * s(cool) + 0.85 * s(hot), 0.15 * s(cool) + 0.85 * s(hot)], -1).clip(0, 1); im = np.transpose(im, (1, 0, 2)); I = Image.fromarray((im * 255).astype('uint8')).resize((1500, 1500 * nx // nz), Image.LANCZOS); ImageDraw.Draw(I).text((6, 4), f'{k}: t={F[k]:.1f}', fill=(0, 255, 120)); S.append(I)
H = S[0].height; o = Image.new('RGB', (1500, H * len(S)))
for i, I in enumerate(S): o.paste(I, (0, i * H))
o.save(out, quality=88); print(o.size)
