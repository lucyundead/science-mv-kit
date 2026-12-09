# Move the video onto the Suno song. The synthesized version's audio and data are kept:
#   audio/read-the-light-synth.wav, data/synth/{audio,lyrics}.json
# Input: a song WAV (default suno/song.wav) and suno/stems/*.wav (at least the vocals; song/run_separate.sh
# makes them with Demucs). Run in WSL:
#   bash song/use_suno.sh [suno/remix.wav]
# A dedication line in the credits: DEDICATION="FOR …" bash song/use_suno.sh
# A take whose form differs from the demo's (Suno shortened a verse) is found by resync.py itself: it then takes
# Whisper's language windows from the audio and skips the score referee when the words sit off the score. To force
# them by hand: REFEREE= WINDOWS="en:0-156,zh:148-200" bash song/use_suno.sh
set -eo pipefail   # a step that fails inside a pipe stops the install
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PYTHONPATH="${SONG_PYDEPS:-}"
P="${PY:-python3}"   # PY: the python of your Kokoro env
SONG=${1:-suno/song.wav}
[ -f "$SONG" ] || { echo "missing $SONG"; exit 1; }
[ -f audio/read-the-light-synth.wav ] || cp audio/read-the-light.wav audio/read-the-light-synth.wav
mkdir -p data/synth
[ -f data/synth/lyrics.json ] || cp data/audio.json data/lyrics.json data/synth/
DED=()
[ -n "$DEDICATION" ] && DED=(--credit "$DEDICATION")
$P -W ignore song/resync.py "$SONG" --stems suno/stems --template data/synth/lyrics.json --out data --bpm ${BPM:-104} ${REFEREE---referee} ${WINDOWS:+--windows "$WINDOWS"} \
  --tagline "AN ORIGINAL SONG  ·  WORDS, MELODY AND PICTURES MADE IN CODE  ·  SUNG WITH SUNO  ·  2026" \
  --credit "READ THE LIGHT  ·  AN INTRODUCTION TO ASTRONOMY IN TWELVE WEEKS, SUNG BY LIGHT, 2026"   "${DED[@]}"   --credit "WORDS, MELODY AND PICTURES MADE IN CODE  ·  PERFORMED AND PRODUCED WITH SUNO, AS A COVER OF THE CODE-MADE DEMO"   --credit "ENGINE AFTER mexicat/pdoom-video (MIT)"
$P -W ignore -c "
import sys; sys.path.insert(0, 'song')
import soundfile as sf, resync
sf.write('audio/read-the-light.wav', resync.load(sys.argv[1]), 48000, subtype='PCM_24')" "$SONG"
env -u PYTHONPATH "${PLOT_PY:-python3}" song/qa_resync.py data out/qa_resync_suno.png
echo "video now uses $SONG; QA picture: out/qa_resync_suno.png"
