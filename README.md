# science-mv-kit

Make a music video (MV) about science where every frame is drawn by code and every claim on screen is cited.

The kit holds the engine, the tools, the song pipeline, the 3D models, a gas code and the working rules behind five MVs:
"The Life Cycle of Stars": https://www.bilibili.com/video/BV1aoStzrEmQ/
"Hold the Line": (Opus 5.5 version), https://www.bilibili.com/video/BV1fzSxzLEaQ/
"Hold the Line": (Opus 5.6 version), [https://www.bilibili.com/video/BV1fzSxzLEaQ/](https://www.bilibili.com/video/BV1iCSxzkE8i/)
"Second Light": https://www.bilibili.com/video/BV1WuS4zREZD/
"Twenty Times Around":  https://www.bilibili.com/video/BV1j4S4zVEn8/
"Read the Light": https://www.bilibili.com/video/BV1qzSWzqEek/
The worked example is **Read the Light**: a 5-minute song about a 12-week high-school *Introduction to Astronomy*
course, sung by Light, in 25 scenes.

How a video is made:

1. **Song in code.** `song/score.py` holds the song as data (notes, syllables, chords). `song/sing.py` sings it
   with the Kokoro voice and the WORLD vocoder, and `song/mix.py` mixes it. This gives a free demo song with exact
   word times.
2. **Suno Cover (optional).** Upload the demo as a guide in Suno's Cover mode, so Suno keeps the melody.
   `song/use_suno.sh` moves the word times onto the Suno take.
3. **Scenes in three.js.** Each frame is a pure function of the song time `t`. The same code drives the live
   preview and the 60 fps export. Lyrics live inside the picture, word by word, never ahead of the voice.
4. **Real sources.** Iconic objects come from real data (Gaia, NASA Exoplanet Archive, Pantheon+), real images
   (Hubble, JWST, ESO) or a physical model (a ray-traced black hole). Each has a citation.
5. **AI clips (optional).** Short clips of people, pinned to the MV's own first and last frames. AI never draws a
   number, a label or an astronomical object.
6. **Self-review, previews, finals.** One still per lyric line, checked against a 19-item list before every
   preview. Finals render in 25 s parts at 1080p60, plus a 1080×1920 phone version.

## Use it with Claude Code

The whole method is written as a Claude Code skill in [`skill/science-mv/`](skill/science-mv/SKILL.md). Copy that
folder to `~/.claude/skills/science-mv/` and start a session in a copy of this kit. The skill covers the phases, the
self-review list and the render commands. [`lessons.md`](skill/science-mv/lessons.md) says why each rule exists.

You can also follow the skill by hand. It is plain Markdown.

## Layout

| folder | what is in it |
|---|---|
| `app/` | The renderer: TypeScript + three.js, run with bun and Vite. `src/engine/` is the p-doom engine, `src/scenes/` has one file per scene (files starting with `_` are shared helpers), `src/edit.ts` says which scene plays when, `scripts/render.ts` renders stills and video with headless Edge. |
| `sim/` | A small gas code for the GPU (WebGPU, in headless Edge) with ready setups: shock tube, collapsing cloud, supernova, stalled shock, carbon flame, convection, disc, jet, mass transfer. Checks and quick looks in Python. |
| `song/` | The song pipeline: score, instrumental, sung vocal, checks, mix, Suno guide, Demucs stems, resync onto a Suno take. |
| `tools/` | Stills sheets (`montage.py`, `stills.ps1`), asset download (`fetch_assets.py`), data prep (`make_data.py`, `gaia_tap.py`, `rubin_cutouts.py`), finals in parts (`render_parts.ps1`), the phone version (`make_vertical.ps1`), AI-clip frames and joins (`ai_frames.ps1`, `ai_ends.py`, `seam_times.py`, `check_seams.ps1`), a Gemini Omni client (`omni.py`), take warping (`warp_take.py`). Previews in pieces (`preview_part.sh`, `preview_join.sh`, `still.sh`). Checks on a rendered film: jumps and blinks (`motion_check.py`), a stray bar (`bar_check.py`), the frames after every cut (`cut_frames.py`), how the camera moves (`measure_film.py`). |
| `tools/blender/` | `make_models.py` builds the 3D models in Blender from Python: an 8.2 m telescope, JWST at its published sizes, a 12 m radio dish in two moving parts, the Rubin Observatory. |
| `assets/model/` | The models as glTF (`.glb`), built by the script above. |
| `assets/sim/` | Small data files made from public data by `tools/make_data.py` and `tools/rubin_cutouts.py`, and the demonstration models below. |
| `data/` | The example song's timing: `audio.json` (beats, sections, loudness envelopes) and `lyrics.json` (word and syllable times). |
| `docs/` | `ENGINE-pdoom.md` (the engine guide for scene authors), `TRAPS.md` (bugs that came back), and the example's `DESIGN.md` (one row per lyric line), `LYRIC_FACTS.md` (one cited claim per line) and `CREDITS.md`. |
| `skill/` | The Claude Code skill. |

## Quick start

Needs: [bun](https://bun.sh), Node.js, Microsoft Edge (for rendering), Python 3, ffmpeg. The song tools need
Python with `kokoro`, `pyworld`, `scipy`, `soundfile`, `pedalboard` and `faster-whisper` (the MVs ran them in WSL).
Blender is only needed to rebuild the models.

```powershell
cd app
bun install
bunx tsc --noEmit -p .
bun test
cd ..
$env:PDOOM_NO_HMR = '1'; node app/node_modules/vite/bin/vite.js app --port 5195 --strictPort
```

Then open http://localhost:5195. URL flags: `?t=<seconds>` (start time), `?only=<scene,scene>`, `?clean=1` (no
lyrics or labels), `?portrait=1` (phone layout), `?noai=1` (no AI clips).

Stills and a contact sheet (with the server running):

```powershell
cd app; bun scripts/render.ts stills --url http://localhost:5195 --t "30,60,90" --out ../out/wip/x; cd ..
python tools/montage.py out/wip/x/sheet.jpg --cols 3 (Get-ChildItem out/wip/x/f_*.png).FullName
```

### The line, the words and the camera

`http://localhost:5195/?demo=line&t=10` shows, in 13 seconds, what came from "Hold the Line" version 2: a glowing line that is
a curve in the 3D world, words written on it as they are sung, one long camera take, a soft join and a hard cut. Read
`demo_take.ts` first, then "The overlay" in [the engine guide](docs/ENGINE-pdoom.md). The checks work on it too:

```powershell
cd app
bun scripts/render.ts words --query demo=line --from 0 --to 30
```

### A gas simulation

```powershell
cd sim
bun run.ts sod
python check_sod.py
```

The first command takes seconds on a laptop GPU. The second compares the result with the exact solution. `setups.js` holds the
other runs; `_vol.ts` plays their frames in a scene. The checks need numpy, and the film checks also scipy and Pillow.

The tools were written on Windows with PowerShell and WSL (the `.sh` files run in Git Bash). On macOS or Linux the TypeScript and Python parts should
work, but the `.ps1` scripts need porting.

## Preview and reuse the 3D models

Open [the model viewer](http://localhost:5195/models.html) with the dev server running. Drag to orbit,
scroll to zoom and use **Reset view** to restore the starting camera. All four instruments work with
the included files. For a single offline HTML file, run the following from the project root.

```powershell
cd app
bun scripts/export-models.ts
cd ..
```

Open `out/observatories.html` directly in a WebGL 2 browser. See [the model guide](docs/MODELS.md)
for scene examples, coordinates, external maps and rebuild commands.

## What is not in the kit

- **The songs' audio.** Suno takes are not shared. Build your own song with `song/`, or put a recording in
  `audio/` and rebuild `data/` with `song/use_suno.sh`. Without audio the preview is silent, but frames still render.
- **Third-party images and data.** They have their own licences, so each user downloads them.
  `python tools/fetch_assets.py` downloads the files listed in it (source page, credit and licence for each) and
  writes `assets/real/MANIFEST.md` with SHA-256 hashes. `tools/make_thumbs.py`, `tools/make_pillars.py` and
  `tools/register_pillars.py` then make the cut-down copies the scenes load.
- **AI clips.** AI video tools have their own terms. Make your own with `tools/ai_frames.ps1` and add them in
  `app/src/timeline.ts`. The MVs used Gemini Omni (`tools/omni.py`) and Google Flow through
  [flow-mcp](https://github.com/GTAI-1/flow-mcp), a separate project.

## Demonstration models

These files come from simple models made for the MVs. They are for pictures only, not for research use.

| file | what it is | used by |
|---|---|---|
| `assets/sim/convection/` | 24 frames of Rayleigh–Bénard convection in a box, with tracer paths, generated by `tools/sim_convection.py` | `star`, `_convection.ts` |
| `assets/sim/mw_dgdp/` | a 3D Milky Way volume, deprojected from R. Hurt's (NASA/JPL-Caltech) face-on illustration | `galaxy`, `_galaxy.ts` |
| `assets/sim/web64.bin`, `.json` | a Zel'dovich (1970) cosmic web, 64³ particles; rebuilt by `python tools/make_web.py` (seconds) | `_cosmo.ts` |
| `assets/sim/birth_cluster.bin` | the Sun's birth cluster, a toy N-body run (after STARFORGE: Grudić et al. 2021, Guszejnov et al. 2022); rebuilt by `python tools/make_cluster.py` (about 7 min on one CPU) | `_cosmo.ts` |
| `assets/sim/ngc1512_flow.bin`, `.json` | gas in a fixed bar potential, after NGC 1512 (an AREPO run) | `_cosmo.ts` |

`_nbody.ts`, `_density.ts` and `_sigmamap.ts` play N-body particle files and surface-density maps from
"Twenty Times Around". Those data files (about 780 MB) are not in the kit.

### Status: files the example still needs

Checked on 2026-12-09 with one still per scene from a fresh copy: 7 of the 25 scenes render (cloud, star, hook,
heavy, elements, hook2, exo). The other 18 show a red error frame until their files are in place. Running
`tools/fetch_assets.py` and the `make_*` tools covers part of them. The files below came from the earlier MVs and are
not yet in `fetch_assets.py`. Sources are in `docs/CREDITS.md`.

| file | scenes | source |
|---|---|---|
| `assets/local/eso0932a.jpg` | intro, sky, scale, spectrum, lines, parallax | ESO/S. Brunier Milky Way panorama, CC BY 4.0 |
| `assets/real/tta/nasa_blue_marble/earth_day_4096.jpg` | scale, parallax, blackhole, planets, giant | NASA Blue Marble Next Generation, public domain |
| `assets/earth_clouds_1024.png` | same as above | three.js examples (MIT) |
| `assets/m57_jwst.jpg` | giant, finale | ESA/Webb `weic2320`, CC BY 4.0 |
| `assets/hr.json` | hrd and the shared world | Gaia DR3 stars within 100 pc (ESA/Gaia/DPAC), CC BY-SA 3.0 IGO |
| `assets/manhattan.json` | heavy, blackhole | OpenStreetMap contributors, ODbL |
| `assets/real/tta/papers/eilers2019_rc.json` | dark | Eilers et al. 2019 rotation curve |
| `assets/real/thumbs/gaiasky.jpg`, `m74.jpg` | galaxy, galaxies, finale | ESA/Gaia/DPAC; ESA/Webb |
| `assets/local/milkyway_hurt.jpg` | galaxy | R. Hurt (NASA/JPL-Caltech) Milky Way illustration |

## Licences

- Code (everything in `app/`, `song/`, `tools/`): MIT, see [`LICENSE`](LICENSE).
- The p-doom engine in `app/src/engine/` and the app around it started from
  [mexicat/pdoom-video](https://github.com/mexicat/pdoom-video), MIT, see [`LICENSE-pdoom-engine`](LICENSE-pdoom-engine).
- Docs, the skill, the lyrics, the 3D models (`assets/model/`) and the demonstration models: CC BY 4.0.
- Fonts in `app/public/fonts/`: Archivo, Cormorant Garamond, IBM Plex Mono and the EMS stroke fonts are under the
  SIL Open Font License (`app/public/fonts/src/OFL.txt`, and a note inside each EMS file). The Hershey stroke fonts
  come from the freely distributed Hershey font data; their files carry no licence text.
- Files in `assets/sim/` derived from public data have separate credits. Each keeps the licence and credit of its source
  (`docs/CREDITS.md`, `assets/real/MANIFEST.md`).
