#!/usr/bin/env bash
# still.sh <name> <t1,t2,...> [cols] [width] [extra render.ts args]: stills from the running dev server (URL, default http://localhost:5195), tiled into out/stills/<name>.jpg
cd "$(dirname "$0")/.." || exit 1; R=$PWD; S=$R/out/stills; D="$S/st_$1"; [ -n "$1" ] || exit 1; mkdir -p "$D"; rm -f "$D"/f_*.png "$S/$1.jpg"   # (an old sheet with this name must not pass for the new one)
cd app && timeout 110 bun scripts/render.ts stills --url ${URL:-http://localhost:5195} --t "$2" --out "$D" --samples ${SAMPLES:-1} "${@:5}" 2>&1 | grep -v "^[A-Z]:\|^/\|png$\|404\|BROWSER LOG" | head -30
cd "$D" && python "$R/tools/sheet.py" "$S/$1.jpg" ${3:-2} ${4:-960} f_*.png && echo "sheet out/stills/$1.jpg ($(ls | wc -l) stills)"
