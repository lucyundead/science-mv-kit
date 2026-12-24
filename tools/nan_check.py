"""Find invalid pixels in stills: a very dark pixel in the middle of a very bright spot (what a NaN looks like after the glow pass).   nan_check.py <png>..."""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import median_filter
for f in sys.argv[1:]:
    a = np.asarray(Image.open(f).convert('RGB'), np.float32); m = np.stack([median_filter(a[..., k], 5) for k in range(3)], -1); d = (m - a); bad = (m.min(-1) > 150) & (d.max(-1) > 110); y, x = np.nonzero(bad); print(f.split('/')[-1], len(x), list(zip(x[:6].tolist(), y[:6].tolist())))
