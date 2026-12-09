# Score resync.py on the synthesized demo, whose timing is exact (its own stems; MIXONLY=1 adds the mix-only run).
# The truth is the demo's data: data/synth/ once use_suno.sh has run, else data/ (run this before a Suno take is
# installed, or keep data/synth). Prints the gates, including the word-start median per language.
cd "$(dirname "$0")"
export PYTHONPATH="${SONG_PYDEPS:-}"
P="${PY:-python3}"   # PY: the python of your Kokoro env
SONG=../audio/read-the-light-synth.wav; [ -f "$SONG" ] || SONG=../audio/read-the-light.wav
TRUTH=../data/synth; [ -f "$TRUTH/lyrics.json" ] || TRUTH=../data
mkdir -p test/truth && cp "$TRUTH/audio.json" "$TRUTH/lyrics.json" test/truth/
$P -W ignore resync.py "$SONG" --stems out/stems_mix --template test/truth/lyrics.json --out test/resync_stems --bpm 96 --referee 2>&1 | grep -v -i deprecat | grep -E "tempo|matched|check|sections|fit to score"
$P -W ignore check_resync.py test/resync_stems --truth test/truth
# the same without the score: what Whisper alone places (reusing the transcription in heard.json)
mkdir -p test/resync_whisper && cp test/resync_stems/heard.json test/resync_whisper/
$P -W ignore resync.py "$SONG" --stems out/stems_mix --template test/truth/lyrics.json --out test/resync_whisper --bpm 96 2>&1 | grep -v -i deprecat | grep -E "matched"
$P -W ignore check_resync.py test/resync_whisper --truth test/truth | grep -E "word_start|syl_start"
if [ -n "$MIXONLY" ]; then
$P -W ignore resync.py "$SONG" --template test/truth/lyrics.json --out test/resync_mixonly --bpm 96 2>&1 | grep -v -i deprecat | grep -E "tempo|matched|check|sections"
$P -W ignore check_resync.py test/resync_mixonly --truth test/truth
fi
