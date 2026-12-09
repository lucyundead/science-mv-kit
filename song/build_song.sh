# Build the code-made demo: score -> instrumental -> sung vocal -> checks -> mix -> Suno guide. Run in WSL.
set -eo pipefail   # a step that fails inside a pipe stops the build (demo 4 went on after sing.py crashed)
cd "$(dirname "$0")"
export PYTHONPATH="${SONG_PYDEPS:-}"
P="${PY:-python3}"   # PY: the python of your Kokoro env
$P score.py
$P -W ignore synth.py
$P -W ignore sing.py --pick 0.8,0.7,0.9 2>&1 | grep -v -i "deprecat\|warn"
$P -W ignore check_vocal.py stems/vocal_lead.wav 2>&1 | grep -v -i "warn\|deprecat" > check_vocal_lead.txt
tail -3 check_vocal_lead.txt
$P -W ignore mix.py
$P -W ignore make_guide.py
"${FFMPEG:-ffmpeg}" -v error -y -i ../suno/upload/guide_clean.wav -c:a libmp3lame -b:a 256k ../suno/upload/guide_clean.mp3   # the Suno upload
echo BUILD_DONE
