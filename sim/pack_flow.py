"""Pack the mass-transfer runs for the film:  python pack_flow.py flow_ms flow_wd flow_disc
Each frame: density and shock light at full size (2 bytes per cell), then the velocity, averaged over 4 x 4 cells and weighted by density (2 bytes). -> assets/sim/<name>_p"""
import json, os, sys, numpy as np
for name in sys.argv[1:]:
    D = f'assets/sim/{name}'; O = D + '_p'; os.makedirs(O, exist_ok=True); m = json.load(open(D + '/meta.json')); N = m['dims'][0]; q = 4
    for k in range(len(m['frames'])):
        a = np.fromfile(f'{D}/f_{k:03d}.bin', np.uint8).reshape(N, N, 4); w = 10 ** (a[..., 0].astype(np.float32) / 255 * 4.5) + 1e-3; B = lambda x: x.reshape(N // q, q, N // q, q).sum((1, 3)); W = B(w)
        v = np.stack([B(w * a[..., c].astype(np.float32)) / W for c in (2, 3)], -1); open(f'{O}/f_{k:03d}.bin', 'wb').write(a[..., :2].tobytes() + np.clip(np.rint(v), 0, 255).astype(np.uint8).tobytes())
    m.update(channels=2, vdims=[N // q, N // q]); json.dump(m, open(O + '/meta.json', 'w')); print(name, len(m['frames']), 'frames', N)
