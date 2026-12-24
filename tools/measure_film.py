"""How do the camera and the picture move in a film (or in parts of it)?  python tools/measure_film.py <name> <mp4>[@start second] ... [cuts=assets/maps/cuts.json] [-v]
Runs camera_path.py on pieces of 20 s at the same time, then camera_report.py on all of them, and motion_energy.py on every file. Results: out/test/cam/."""
import os, subprocess, sys, json, numpy as np
from concurrent.futures import ThreadPoolExecutor
name, rest = sys.argv[1], sys.argv[2:]; files = [x for x in rest if '.mp4' in x]; opts = [x for x in rest if '.mp4' not in x]; D = 'out/test/cam'; env = dict(os.environ, OMP_NUM_THREADS='1', OPENBLAS_NUM_THREADS='1'); jobs, parts = [], []
for f in files:
    p, _, s = f.partition('@'); s = float(s or 0); d = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout); n = max(1, round(d / 20))
    for i in range(n): o = f'{D}/{name}_{int(s * 10):04d}_{i:02d}.npz'; jobs.append((['tools/camera_path.py', p, o, f'{i * d / n:.3f}', f'{(i + 1) * d / n + 0.034:.3f}'], o, s)); parts.append(o)
    jobs.append((['tools/motion_energy.py', p, f'{D}/{name}_{int(s * 10):04d}_me.json'], None, 0))
def go(j):
    r = subprocess.run([sys.executable] + j[0], capture_output=True, text=True, env=env)
    if r.returncode: print(r.stderr[-400:])
    if j[1] and j[2]: z = np.load(j[1]); np.savez(j[1], t0=float(z['t0']) + j[2], R=30, rows=z['rows'])
os.makedirs(D, exist_ok=True)
with ThreadPoolExecutor(int(os.environ.get('JOBS', 6))) as ex: list(ex.map(go, sorted(jobs, key=lambda j: j[1] is not None)))
subprocess.run([sys.executable, 'tools/camera_report.py', name, *sorted(parts), *opts]); B = np.concatenate([np.array(json.load(open(f'{D}/{name}_{int(float(f.partition("@")[2] or 0) * 10):04d}_me.json')))[:, 0] for f in sorted(files, key=lambda f: float(f.partition('@')[2] or 0))])
print(f'   all motion, frame widths per second: mean {B.mean():.3f}, median second {np.median(B):.3f}, quietest tenth below {np.percentile(B, 10):.3f}, over 0.5 in {100 * (B > 0.5).mean():.0f} % of the seconds'); np.save(f'{D}/{name}_motion.npy', B)
