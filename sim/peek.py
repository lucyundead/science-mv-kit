"""Look at a simulation: python peek.py <name> <out.jpg> [col|mid|max] [channel] [cols] -> a sheet of up to 12 frames."""
import json, sys, numpy as np
from PIL import Image, ImageDraw
from matplotlib import colormaps
name, out = sys.argv[1:3]; mode = sys.argv[3] if len(sys.argv) > 3 else 'col'; ch = int(sys.argv[4]) if len(sys.argv) > 4 else 0; cols = int(sys.argv[5]) if len(sys.argv) > 5 else 4
D = f'../assets/sim/{name}'; m = json.load(open(f'{D}/meta.json')); nx, ny, nz = m['dims']; F = m['frames']; C = m['channels']
ks = np.unique(np.linspace(0, len(F) - 1, min(12, len(F))).round().astype(int)); ims = []
for k in ks:
    a = np.fromfile(f'{D}/f_{k:03d}.bin', np.uint8).reshape(nz, ny, nx, C)[..., ch].astype(np.float32) / 255
    if nz == 1: p = a[0]
    elif mode == 'mid': p = a[nz // 2]
    elif mode == 'max': p = a.max(0)
    else:
        lo, hi = m.get('range') or [0, 1]; p = np.log10(np.mean(10 ** (lo + (hi - lo) * a), axis=0)); p = (p - np.percentile(p, 1)) / (np.percentile(p, 99.8) - np.percentile(p, 1) + 1e-9)
    im = Image.fromarray((colormaps['inferno'](np.clip(p[::-1], 0, 1))[..., :3] * 255).astype(np.uint8)).resize((480, 480 * ny // nx)); ImageDraw.Draw(im).text((6, 4), f'{k}: t={F[k]:.3f}', fill=(0, 255, 120)); ims.append(im)
h = ims[0].height; S = Image.new('RGB', (480 * cols, h * -(-len(ims) // cols)))
for i, im in enumerate(ims): S.paste(im, (480 * (i % cols), h * (i // cols)))
S.save(out, quality=88)
