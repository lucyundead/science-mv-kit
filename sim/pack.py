"""Repack a simulation for the film: crop each frame to its own outer radius, resample to M^3, keep two channels.
  python pack.py sn 160 1.12   -> assets/sim/sn_p (box half-size 1 = margin x the shock's radius; meta.scale = that radius per frame)"""
import json, os, sys, numpy as np
from scipy.ndimage import zoom
name, M, mar = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]); D = f'../assets/sim/{name}'; O = D + '_p'; os.makedirs(O, exist_ok=True); m = json.load(open(D + '/meta.json')); N = m['dims'][0]; C = m['channels']; sc = []
q = 4; x = (np.arange(0, N, q) + .5) / N * 2 - 1; Z, Y, X = np.meshgrid(x, x, x, indexing='ij'); R = np.sqrt(X * X + Y * Y + Z * Z); rb = np.arange(0.14, 0.99, 0.02); ib = np.digitize(R, rb)
for k in range(len(m['frames'])):
    a = np.fromfile(f'{D}/f_{k:03d}.bin', np.uint8).reshape(N, N, N, C); T = a[::q, ::q, ::q, 2].astype(np.float32)   # log temperature: it drops at the forward shock
    p = np.array([T[ib == i].mean() for i in range(1, len(rb))]); g = p[:-1] - p[1:]; e = np.where(g > 0.5 * g.max())[0]; rs = rb[e.max() + 1] + 0.02 if k else 0.9; rs = min(float(rs) * mar, 0.98); sc.append(round(rs, 4))
    w = int(np.ceil(rs * N / 2)); c = N // 2; b = a[c - w:c + w, c - w:c + w, c - w:c + w, :2].astype(np.float32); z = zoom(b, (M / (2 * w),) * 3 + (1,), order=1) if 2 * w != M else b
    np.clip(z[:M, :M, :M], 0, 255).astype(np.uint8).tofile(f'{O}/f_{k:03d}.bin')
m.update(dims=[M, M, M], channels=2, scale=sc); json.dump(m, open(O + '/meta.json', 'w')); print('radius by frame', sc)
