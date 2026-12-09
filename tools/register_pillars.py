"""Register webb_half.jpg onto hubble_half.jpg (the side-by-side release is not pixel-aligned: ~40 px at 3200 px).
Phase correlation of edge maps on a grid of patches -> least-squares affine (Webb px = A * Hubble px + b), outliers
dropped; Webb is resampled into the Hubble frame -> webb_reg.jpg. Blank (outside Webb's footprint) stays dark."""
import hashlib, numpy as np
from PIL import Image, ImageFilter
D = "assets/real/pillars/"
def edges(p):
    g = Image.open(p).convert('L').filter(ImageFilter.GaussianBlur(2))
    a = np.asarray(g, float); gx = np.diff(a, axis=1, prepend=a[:, :1]); gy = np.diff(a, axis=0, prepend=a[:1])
    return np.hypot(gx, gy)
H, Wb = edges(D + 'hubble_half.jpg'), edges(D + 'webb_half.jpg')
S = 384; win = np.outer(np.hanning(S), np.hanning(S)); pts = []
for cy in range(400, 2800, 200):
    for cx in range(300, 2900, 200):
        a = H[cy - S // 2:cy + S // 2, cx - S // 2:cx + S // 2]; b = Wb[cy - S // 2:cy + S // 2, cx - S // 2:cx + S // 2]
        if a.std() < 1 or b.std() < 1 or (b < 0.5).mean() > 0.2: continue
        F = np.fft.fft2((a - a.mean()) * win) * np.conj(np.fft.fft2((b - b.mean()) * win)); R = np.fft.ifft2(F / (np.abs(F) + 1e-9)).real
        iy, ix = np.unravel_index(R.argmax(), R.shape); pk = R.max() / R.std()
        dy = iy if iy < S // 2 else iy - S; dx = ix if ix < S // 2 else ix - S
        if pk > 7: pts.append((cx, cy, cx - dx, cy - dy, pk))   # Hubble (cx,cy) is at Webb (cx-dx, cy-dy)
P = np.array(pts); print(len(P), 'patches')
keep = np.ones(len(P), bool)
for _ in range(4):
    X = np.c_[P[keep, 0], P[keep, 1], np.ones(keep.sum())]
    ax, *_ = np.linalg.lstsq(X, P[keep, 2], rcond=None); ay, *_ = np.linalg.lstsq(X, P[keep, 3], rcond=None)
    Xa = np.c_[P[:, 0], P[:, 1], np.ones(len(P))]; res = np.hypot(Xa @ ax - P[:, 2], Xa @ ay - P[:, 3])
    keep = res < max(3, 2.5 * np.median(res[keep]))
print('kept', keep.sum(), 'rms px %.2f' % np.sqrt((res[keep] ** 2).mean()), 'affine x', ax.round(5), 'y', ay.round(5))
w = Image.open(D + 'webb_half.jpg')
reg = w.transform(Image.open(D + 'hubble_half.jpg').size, Image.AFFINE, (*ax, *ay), resample=Image.BICUBIC, fillcolor=(26, 26, 26))
reg.save(D + 'webb_reg.jpg', quality=90); print('webb_reg.jpg', hashlib.sha256(open(D + 'webb_reg.jpg', 'rb').read()).hexdigest()[:16])
