cd "$(dirname "$0")"
export PYTHONPATH="${SONG_PYDEPS:-}"
"${PY:-python3}" -W ignore make_guide.py
