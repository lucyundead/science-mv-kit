"""Minimal ESA Gaia archive TAP client (stdlib only; generic user agent mv-renderer/1.0).

  python tools/gaia_tap.py sync  "<ADQL>"              -> prints the CSV
  python tools/gaia_tap.py async "<ADQL>" out.csv      -> async job, polls, writes the CSV (gzip if out ends .gz)
"""
import gzip
import shutil
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

TAP = "https://gea.esac.esa.int/tap-server/tap"
UA = {"User-Agent": "mv-renderer/1.0"}


def post(url, data):
    req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(), headers=UA)
    return urllib.request.urlopen(req, timeout=600)


def run_sync(q):
    with post(f"{TAP}/sync", {"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv", "QUERY": q}) as r:
        return r.read().decode()


def run_async(q, out):
    r = post(f"{TAP}/async", {"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv", "PHASE": "RUN", "MAXREC": "3000000", "QUERY": q})
    job = r.geturl()
    print("job", job, flush=True)
    t0 = time.time()
    while True:
        with urllib.request.urlopen(urllib.request.Request(f"{job}/phase", headers=UA), timeout=120) as p:
            phase = p.read().decode().strip()
        if phase in ("COMPLETED", "ERROR", "ABORTED"):
            break
        print(f"  {phase} {time.time() - t0:.0f} s", flush=True)
        time.sleep(15)
    if phase != "COMPLETED":
        with urllib.request.urlopen(urllib.request.Request(f"{job}/error", headers=UA), timeout=120) as e:
            print(e.read().decode()[:2000])
        sys.exit(f"job {phase}")
    with urllib.request.urlopen(urllib.request.Request(f"{job}/results/result", headers=UA), timeout=3600) as res:
        opener = gzip.open if out.endswith(".gz") else open
        with opener(out, "wb") as f:
            shutil.copyfileobj(res, f)
    print("saved", out, f"{time.time() - t0:.0f} s")


if __name__ == "__main__":
    if sys.argv[1] == "sync":
        print(run_sync(sys.argv[2]))
    else:
        run_async(sys.argv[2], sys.argv[3])


def run_chunked(where_cols, out, level=1, start=0):
    """Split by HEALPix (source_id / 2^35 is the level-12 index) so each anonymous job stays under ESA's 60 s limit.
    where_cols = (columns, where). Writes one gzip CSV with a single header; start > 0 appends (resume).
    A chunk that keeps failing is split into its 4 children (one level deeper)."""
    cols, where = where_cols
    n = 12 * 4 ** level
    with gzip.open(out, "wt" if start == 0 else "at") as f:
        for p in range(start, n):
            rows = fetch_pixel(cols, where, level, p, f, header=(p == 0))
            print(f"chunk {p + 1}/{n}: {rows} rows", flush=True)


def fetch_pixel(cols, where, level, p, f, header=False, depth=0):
    step = 2 ** 35 * 4 ** (12 - level)
    q = f"SELECT {cols} FROM gaiadr3.gaia_source WHERE source_id >= {p * step} AND source_id < {(p + 1) * step} AND {where}"
    for _ in range(3):
        try:
            lines = run_sync_big(q).splitlines()
            if header:
                f.write(lines[0] + "\n")
            if len(lines) > 1:
                f.write("\n".join(lines[1:]) + "\n")
            return len(lines) - 1
        except Exception as e:  # noqa: BLE001
            print("  retry", level, p, e, flush=True)
            time.sleep(10)
    if depth >= 2:
        sys.exit(f"pixel {level}/{p} failed")
    return sum(fetch_pixel(cols, where, level + 1, 4 * p + c, f, header and c == 0, depth + 1) for c in range(4))


def run_sync_big(q):
    with post(f"{TAP}/sync", {"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv", "MAXREC": "3000000", "QUERY": q}) as r:
        return r.read().decode()
