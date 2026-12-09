# Split a song into stems with Demucs:  bash song/run_separate.sh "suno/<take>.wav" suno/stems
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PYTHONPATH="${SONG_PYDEPS:-}" TORCH_HOME="$ROOT/cache/torch"
"${PY:-python3}" -W ignore song/separate.py "$1" "$2" 2>&1 | grep -v "%|" | tail -10
