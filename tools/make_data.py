"""Small JSON tables for the scenes of Weeks 6–10, from the downloaded sources (assets/real/, MANIFEST.md).
Run from the project root: python -I tools/make_data.py <scratch dir>   (the scratch dir gets the unpacked archives)
  kh13.json      Kormendy & Ho 2013 (ARA&A 51, 511) Table 2: 45 ellipticals, log M_bulge, M_BH (Msun), name
  sstars.json    Gillessen et al. 2017 (ApJ 837, 30) Table 3 orbits (a ["], e, i, Omega, omega [deg], tP, P [yr]);
                 mass and R0 from the multi-star fit (row 9 of their Table 2): 4.28e6 Msun, 8.32 kpc
  pantheon.json  Pantheon+SH0ES (Scolnic+2022, Brout+2022): zHD, MU_SH0ES, err; calibrators dropped, z > 0.01
  exo.json       NASA Exoplanet Archive pscomppars (2026-12-06): period [d], mass [Earth], method
  sdss_cmd.json  SDSS DR (galaxies 0.02 < z < 0.08): M_r and (u - r), extinction corrected, d = cz / H0 (H0 = 70)
  gw150914.json  LIGO Fig. 1 (Abbott+2016, PRL 116, 061102): Hanford observed (whitened) strain and NR waveform
  wasp39.json    JWST ERS (Rustamkulov+2023 / ERS team 2023, Zenodo): one white-ish light curve (binned) and the
                 EUREKA transmission spectrum (wavelength um, depth ppm)
"""
import csv, gzip, io, json, math, os, re, sys, tarfile, zipfile
import numpy as np
R = 'assets/real/'; O = 'assets/sim/'; S = sys.argv[1]; os.makedirs(S, exist_ok=True)
def put(name, obj): json.dump(obj, open(O + name, 'w'), separators=(',', ':')); print(name, os.path.getsize(O + name))

# --- Kormendy & Ho 2013, Table 2
with tarfile.open(R + 'kormendy_ho/arXiv-1304.7762.tar.gz') as t: tex = t.extractfile('annrev4K-E.tex').read().decode('latin-1')
kh = []
for ln in tex.splitlines():
    f = ln.split('&')
    if len(f) < 13 or not ln.lstrip().startswith('&') or r'\pm' not in f[9]: continue
    clean = lambda x: re.sub(r'\\[0xyg]\b|\\[a-zA-Z]+|[{}$]', ' ', x)
    lb = re.search(r'([\d.]+)', clean(f[9]).replace('pm', ' ')); mb = re.search(r'([\d.]+)\s*\(.*?times\s*10\^\s*\{?\s*(\d+)', f[10].replace('\\0', ''))
    if not lb or not mb: continue
    name = re.sub(r'\s+', ' ', clean(f[1]).replace('ts', ' ')).strip()
    kh.append([float(lb.group(1)), float(mb.group(1)) * 10 ** int(mb.group(2)), name])
assert 40 <= len(kh) <= 46, len(kh); put('kh13.json', kh)

# --- Gillessen et al. 2017, S-star orbits
with tarfile.open(R + 'sstars/arXiv-1611.09144.tar.gz') as t: tex = t.extractfile('paper.tex').read().decode('latin-1')
ss = []
for ln in tex.splitlines():
    m = re.match(r'^(S\d+)&\$([\d.]+)\\pm[\d.]+\$&\$([\d.]+)\\pm[\d.]+\$&\$([\d.]+)\\pm[\d.]+\$&\$([\d.]+)\\pm[\d.]+\$&\$([\d.]+)\\pm[\d.]+\$&\$([\d.]+)\\pm[\d.]+\$&\$([\d.]+)\\pm[\d.]+\$', ln.strip())
    if m: ss.append([m.group(1)] + [float(m.group(k)) for k in range(2, 9)])
assert any(s[0] == 'S2' for s in ss) and len(ss) >= 20, len(ss)
put('sstars.json', {'M': 4.28e6, 'R0': 8.32, 'cols': ['name', 'a', 'e', 'i', 'Om', 'w', 'tP', 'P'], 'stars': ss})

# --- Pantheon+
rows = [l.split() for l in open(R + 'pantheon/Pantheon+SH0ES.dat')]
h = rows[0]; iz, im, ie, ic = h.index('zHD'), h.index('MU_SH0ES'), h.index('MU_SH0ES_ERR_DIAG'), h.index('IS_CALIBRATOR')
pan = sorted({(round(float(r[iz]), 5), round(float(r[im]), 3), round(float(r[ie]), 3)) for r in rows[1:] if r[ic] == '0' and float(r[iz]) > 0.01})
put('pantheon.json', pan)

# --- exoplanets
ex = []
for r in csv.DictReader(open(R + 'exoplanets/pscomppars.csv')):
    try: ex.append([round(float(r['pl_orbper']), 4), round(float(r['pl_bmasse']), 3), r['discoverymethod'][:2]])
    except ValueError: pass
put('exo.json', ex)

# --- SDSS colour–magnitude
sd = []
lines = [l for l in open(R + 'sdss/galaxies_z002_008.csv') if not l.startswith('#')]
for r in csv.DictReader(lines):
    z = float(r['z']); u = float(r['modelMag_u']) - float(r['extinction_u']); rr = float(r['modelMag_r']) - float(r['extinction_r'])
    d = 299792.458 * z / 70.0
    Mr = rr - 5 * math.log10(d * 1e6 / 10)
    if -24 < Mr < -16 and 0.5 < u - rr < 3.5: sd.append([round(Mr, 3), round(u - rr, 3)])
sd = sd[::3]; put('sdss_cmd.json', sd)

# --- GW150914
def col(f): a = np.loadtxt(R + 'gw150914/' + f); return a
obs, wf = col('fig1-observed-H.txt'), col('fig1-waveform-H.txt')
put('gw150914.json', {'obs': np.round(obs[::4], 4).tolist(), 'model': np.round(wf[::4], 4).tolist(), 'unit': 'strain x 1e21, t s'})

# --- WASP-39 b (JWST ERS)
z = zipfile.ZipFile(R + 'wasp39/JWST_ERS_1st_LOOK_PAPER_DATA.zip')
def ecsv(name):
    txt = z.read(name).decode(); body = [l for l in txt.splitlines() if not l.startswith('#')]
    hdr = body[0].split(); return hdr, np.array([[float(x) for x in l.split()] for l in body[1:]])
hdr, a = ecsv('ZENODO/data-behind-figure1.csv')
w = a[:, 0]; wl = sorted(set(w)); pick = wl[len(wl) // 2]
lc = a[w == pick][:, [1, 2, 4]]
nb = 60; tb = np.linspace(lc[:, 0].min(), lc[:, 0].max(), nb + 1); lcb = []
for k in range(nb):
    s = lc[(lc[:, 0] >= tb[k]) & (lc[:, 0] < tb[k + 1])]
    if len(s): lcb.append([round(float(s[:, 0].mean()), 5), round(float(s[:, 1].mean()), 6), round(float(s[:, 2].mean()), 6)])
hdr, sp = ecsv('ZENODO/TRANSMISSION_SPECTRA_DATA/EUREKA_REDUCTION.txt')
dep = sp[:, 2]; scale = 1e6 if dep.max() < 1 else 1.0
put('wasp39.json', {'lc_wavelength_um': pick, 'lc': lcb, 'spec': [[round(float(r[0]), 4), round(float(r[2]) * scale, 1), round(float(r[3]) * scale, 1)] for r in sp]})
