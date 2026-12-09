"""Solar spectrum for the `lines` scene from the Kurucz 2005 Kitt Peak flux atlas (residual flux, 0.0005 nm steps).

  python tools/make_solar.py  ->  assets/sim/solar_spectrum.json
    full: 380-700 nm in 0.1 nm bins (mean residual flux); ha: 654-658.6 nm in 0.01 nm bins (for the Doppler shift)
"""
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "assets", "real", "solar", "solarfluxintwl.asc")
OUT = os.path.join(HERE, "..", "assets", "sim", "solar_spectrum.json")


def binned(w, f, a, b, step):
    edges = np.arange(a, b + step / 2, step)
    i = np.digitize(w, edges) - 1
    ok = (i >= 0) & (i < len(edges) - 1)
    s = np.bincount(i[ok], f[ok], len(edges) - 1)
    n = np.bincount(i[ok], None, len(edges) - 1)
    return [round(float(x), 3) for x in s / np.maximum(n, 1)]


def main():
    rows = []
    for ln in open(SRC):   # the header is free text; data rows are two floats (air wavelength nm, residual flux)
        p = ln.split()
        if len(p) == 2:
            try:
                rows.append((float(p[0]), float(p[1])))
            except ValueError:
                pass
    d = np.array(rows)
    w, f = d[:, 0], np.clip(d[:, 1], 0, 1.05)
    out = {"source": "Kurucz 2005, Kitt Peak solar flux atlas (residual flux)",
           "full": {"nm0": 380.0, "step": 0.1, "f": binned(w, f, 380.0, 700.0, 0.1)},
           "ha": {"nm0": 654.0, "step": 0.01, "f": binned(w, f, 654.0, 658.6, 0.01)}}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, "w"))
    ha = np.array(out["ha"]["f"])
    print(len(out["full"]["f"]), "bins; H-alpha minimum", ha.min(), "at", 654.0 + 0.01 * ha.argmin(), "nm")
    assert abs(654.0 + 0.01 * ha.argmin() - 656.28) < 0.05   # the H-alpha core is where it should be


if __name__ == "__main__":
    main()
