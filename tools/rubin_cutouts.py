"""Find galaxies in Rubin's Virgo image (noirlab2521a) and cut them out for the AI scene.

  python tools/rubin_cutouts.py find      -> out/wip/rubin/cands.jpg (numbered candidates) + cands.json
  python tools/rubin_cutouts.py make 3,5,8 -> assets/sim/rubin_gal.png (atlas, 128 px cells, soft edges) + rubin_gal.json

Detection: luminance smoothed (sigma 2 px), pixels above the 99.3rd percentile, connected regions; a region's size,
elongation and concentration are listed so stars (compact, round, a bright core) can be told from galaxies by eye.
Colour of each galaxy: (B - R) / (B + R) of the background-subtracted light inside its region (bluer = more negative).
"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage as nd

SRC = 'assets/real/rubin/noirlab2521a.jpg'
im = Image.open(SRC).convert('RGB'); W, H = im.size
a = np.asarray(im).astype(np.float32)
lum = a.mean(axis=2)
sm = nd.gaussian_filter(lum, 2.0)
bg = nd.median_filter(nd.zoom(lum, 1 / 16, order=1), size=5)
bg = nd.zoom(bg, (H / bg.shape[0], W / bg.shape[1]), order=1)[:H, :W]

def regions():
    th = np.percentile(sm - bg, 99.3)
    lab, n = nd.label((sm - bg) > th)
    out = []
    for i, sl in enumerate(nd.find_objects(lab), 1):
        m = lab[sl] == i; area = int(m.sum())
        if area < 120: continue
        ys, xs = np.nonzero(m); w = (sm - bg)[sl][m]
        cy, cx = (ys * w).sum() / w.sum() + sl[0].start, (xs * w).sum() / w.sum() + sl[1].start
        cov = np.cov(np.vstack([xs, ys]), aweights=w); ev = np.sort(np.linalg.eigvalsh(cov))
        conc = float(w.max() / w.mean())
        out.append(dict(x=float(cx), y=float(cy), area=area, r=float(np.sqrt(ev[1]) * 2.5 + 6), ell=float(1 - np.sqrt(ev[0] / ev[1])), conc=conc))
    return sorted(out, key=lambda d: -d['area'])

def colour(d):
    r = int(d['r']); x0, y0 = int(d['x']) - r, int(d['y']) - r
    x0, y0 = max(0, x0), max(0, y0); sub = a[y0:int(d['y']) + r, x0:int(d['x']) + r] - bg[y0:int(d['y']) + r, x0:int(d['x']) + r, None] / 1.0
    yy, xx = np.mgrid[y0:y0 + sub.shape[0], x0:x0 + sub.shape[1]]
    m = (xx - d['x']) ** 2 + (yy - d['y']) ** 2 < (0.6 * r) ** 2
    R, B = np.clip(sub[..., 0][m], 0, None).sum(), np.clip(sub[..., 2][m], 0, None).sum()
    return float((B - R) / (B + R + 1e-6))

def cut(d, px=128):
    r = d['r'] * 1.15; box = (int(d['x'] - r), int(d['y'] - r), int(d['x'] + r), int(d['y'] + r))
    c = im.crop(box).resize((px, px), Image.LANCZOS).convert('RGBA')
    yy, xx = np.mgrid[0:px, 0:px]; q = np.hypot(xx - px / 2 + 0.5, yy - px / 2 + 0.5) / (px / 2)
    alpha = np.clip((1 - q) / 0.35, 0, 1) * 255
    c.putalpha(Image.fromarray(alpha.astype(np.uint8)))
    return c

if sys.argv[1] == 'find':
    R = regions()[:120]
    for d in R: d['col'] = colour(d)
    json.dump(R, open('out/wip/rubin/cands.json', 'w'), indent=0)
    cols, px = 12, 128; sheet = Image.new('RGB', (cols * px, ((len(R) + cols - 1) // cols) * (px + 18)), 'black'); dr = ImageDraw.Draw(sheet)
    f = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 13)
    for k, d in enumerate(R):
        x, y = (k % cols) * px, (k // cols) * (px + 18)
        sheet.paste(cut(d).convert('RGB'), (x, y)); dr.text((x + 2, y + px + 2), f"{k} a{d['area']} c{d['conc']:.1f} {d['col']:+.2f}", fill=(255, 220, 120), font=f)
    sheet.save('out/wip/rubin/cands.jpg', quality=88); print(len(R), 'candidates')
else:
    R = json.load(open('out/wip/rubin/cands.json')); keep = [int(s) for s in sys.argv[2].split(',')]
    px, cols = 128, 8; atlas = Image.new('RGBA', (cols * px, ((len(keep) + cols - 1) // cols) * px), (0, 0, 0, 0)); meta = []
    for j, k in enumerate(keep):
        d = R[k]; atlas.paste(cut(d), ((j % cols) * px, (j // cols) * px))
        meta.append(dict(cell=j, x=d['x'] / W, y=d['y'] / H, r=d['r'] / W, col=d['col']))
    atlas.save('assets/sim/rubin_gal.png')
    json.dump(dict(src=SRC, credit='NSF-DOE Vera C. Rubin Observatory (noirlab2521a), CC BY 4.0', cell=px, cols=cols, gal=meta), open('assets/sim/rubin_gal.json', 'w'), indent=1)
    print(len(meta), 'galaxies ->', 'assets/sim/rubin_gal.png')
