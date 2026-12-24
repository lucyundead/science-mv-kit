"""Look at a mass-transfer run: python peek_flow.py <name> <out.jpg> [frames...]: density (top) and radiated shock heat (bottom)."""
import json, sys, numpy as np
from PIL import Image
D = f'../assets/sim/{sys.argv[1]}'; m = json.load(open(D + '/meta.json')); N, C = m['dims'][0], m['channels']; K = [int(x) for x in sys.argv[3:]] or list(range(0, len(m['frames']), max(1, len(m['frames']) // 6)))[:7]
def ramp(v, a, b, c): v = v[..., None]; return np.clip(np.minimum(v * 3, 1) * a + np.clip(v * 3 - 1, 0, 1) * b + np.clip(v * 3 - 2, 0, 1) * c, 0, 255)
cols = []
for k in K:
    a = np.fromfile(f'{D}/f_{k:03d}.bin', np.uint8).reshape(N, N, C).astype(float)[::-1] / 255
    d = ramp(np.clip((a[..., 0] - .25) / .75, 0, 1), np.array([20, 40, 120]), np.array([200, 90, 20]), np.array([60, 140, 140])); q = ramp(a[..., 1], np.array([90, 10, 5]), np.array([160, 110, 10]), np.array([10, 130, 235]))
    cols.append(np.concatenate([d, q]).astype(np.uint8))
im = Image.fromarray(np.concatenate(cols, 1)); w = 480 * len(K); im.resize((w, int(w * im.height / im.width)), Image.LANCZOS).save(sys.argv[2], quality=90); print([round(m['frames'][k], 2) for k in K], m['note'])
