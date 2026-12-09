"""Generate one video clip with Gemini Omni 1.2 Flash (Gemini API, Interactions endpoint).

  python tools/omni.py ID "prompt" --out ai/drafts/ID.mp4 [--ref img ...] [--first img] [--last img]
                       [--seconds 6] [--res 360p] [--ratio 16:9]

- The key is read from %USERPROFILE%/.gemini_api_key and sent only to Google, in a header; it is never printed.
- --first/--last: first (and last) frame; --ref: character references. They can be given together.
- The request runs in the background on Google's side: the call returns an id at once and this script polls it, so
  long 1080p renders do not depend on one connection staying open.
- Every call is appended to ai/omni_log.jsonl with its interaction id and estimated cost. A call that was accepted
  but whose video never arrived is logged as ok "unknown" and still counts against BUDGET (it may have been billed).
- A clip that already exists is skipped (rerunning is free).
"""
import argparse, base64, json, os, sys, time, urllib.request, urllib.error

URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
MODEL = "gemini-omni-1.2-flash"
RATE = {"360p": 0.023, "720p": 0.07, "1080p": 0.104, "4k": 0.209}   # $/s, Google's pricing page (as summarised)
BUDGET = 12.83                 # $10.32 spent by round 2 + $2.50 allowed for round 3 (A0y, 2026-11-25)
HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, "..", "ai", "omni_log.jsonl")


def spent():
    if not os.path.exists(LOG):
        return 0.0
    tot = 0.0
    with open(LOG, encoding="utf-8") as f:
        for line in f:
            r = json.loads(line)
            if r.get("ok") in (True, "unknown"):
                tot += r.get("cost", 0.0)
    return tot


def log(rec):
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")


def img_part(path):
    mime = "image/png" if path.lower().endswith(".png") else "image/jpeg"
    with open(path, "rb") as f:
        return {"type": "image", "mime_type": mime, "data": base64.b64encode(f.read()).decode()}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("id"); a.add_argument("prompt")
    a.add_argument("--out", required=True)
    a.add_argument("--ref", action="append", default=[])
    a.add_argument("--first"); a.add_argument("--last")
    a.add_argument("--seconds", type=int, default=6)
    a.add_argument("--res", default="360p")
    a.add_argument("--ratio", default="16:9")
    args = a.parse_args()
    if os.path.exists(args.out):
        print(f"[{args.id}] exists, skipped"); return
    cost = args.seconds * RATE[args.res]
    if spent() + cost > BUDGET:
        sys.exit(f"[{args.id}] would pass the ${BUDGET:.2f} budget (spent ${spent():.2f}); not sent")
    parts = []
    if args.first: parts.append(img_part(args.first))
    if args.last: parts.append(img_part(args.last))
    for r in args.ref: parts.append(img_part(r))
    parts.append({"type": "text", "text": args.prompt})
    body = {"model": MODEL, "input": parts if len(parts) > 1 else args.prompt, "background": True,
            "response_format": {"type": "video", "resolution": args.res, "duration": f"{args.seconds}s", "aspect_ratio": args.ratio}}
    key = open(os.path.join(os.path.expanduser("~"), ".gemini_api_key"), encoding="utf-8").read().strip()
    hdr = {"Content-Type": "application/json", "x-goog-api-key": key}

    def call(url, data=None, method="GET", timeout=120):
        req = urllib.request.Request(url, data=data, method=method, headers=hdr)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()

    t0 = time.time()
    rec = {"id": args.id, "res": args.res, "seconds": args.seconds, "time": time.strftime("%Y-%m-%d %H:%M:%S"), "ok": False}
    try:
        resp = json.loads(call(URL, json.dumps(body).encode(), "POST"))
    except urllib.error.HTTPError as e:
        rec["error"] = f"HTTP {e.code}: {e.read().decode(errors='replace')[:600]}"
        log(rec); sys.exit(f"[{args.id}] {rec['error']}")
    except Exception as e:                        # no reply: the request may still have been accepted
        rec.update(ok="unknown", cost=cost, error=f"no reply to the request: {e}")
        log(rec); sys.exit(f"[{args.id}] {rec['error']}")
    iid = resp.get("id")
    rec["interaction"] = iid
    print(f"[{args.id}] interaction {iid} ({resp.get('status')})", flush=True)
    while resp.get("status") not in ("completed", "failed", "cancelled", "incomplete") and time.time() - t0 < 1800:
        time.sleep(8)
        try:
            resp = json.loads(call(f"{URL}/{iid}"))
        except Exception as e:
            print(f"[{args.id}] poll: {e}", flush=True)
    rec["status"] = resp.get("status")
    vid = None
    for st in resp.get("steps", []) or []:
        for c in st.get("content", []) or []:
            if isinstance(c, dict) and c.get("type") == "video":
                if c.get("data"):
                    vid = base64.b64decode(c["data"])
                elif c.get("uri"):
                    u = c["uri"]
                    if "alt=media" not in u:
                        u = u + ("" if ":download" in u else ":download") + "?alt=media"
                    vid = call(u, timeout=600)
    if vid is None:
        rec["ok"] = False if rec["status"] == "failed" else "unknown"
        rec["cost"] = 0.0 if rec["ok"] is False else cost
        rec["error"] = "no video: " + json.dumps(resp)[:600]
        log(rec); sys.exit(f"[{args.id}] {rec['error']}")
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "wb") as f:
        f.write(vid)
    rec.update(ok=True, cost=cost, secs=round(time.time() - t0, 1), out=args.out)
    log(rec)
    print(f"[{args.id}] wrote {args.out} in {rec['secs']} s, ${cost:.3f} (total ${spent():.2f})")


if __name__ == "__main__":
    main()
