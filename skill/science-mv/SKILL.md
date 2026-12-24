---
name: science-mv
description: Make or improve a code-rendered science music video with the science-mv-kit (song in code → Suno Cover → p-doom engine scenes in three.js → optional AI clips → 60 fps finals and a phone version), the pipeline of "The Life Cycle of Stars", "Hold the Line", "Second Light", "Twenty Times Around" and "Read the Light". Use when the user starts a new MV, plans lyrics or scenes for one, gives numbered m:ss comments on a preview, or asks for a preview, final, phone version or small share copy.
---

# Science MV pipeline

Start from the kit (copy code from it, do not rebuild):
- `app/` — the p-doom engine and the scenes of "Read the Light" (a 12-week Introduction to Astronomy course), the
  worked example. Each scene's header comment says what it shows and which lyric it serves.
- `song/` — the song in code, the Suno guide and the resync onto a Suno take. `tools/` — stills, sheets, assets,
  Blender models, AI-clip frames and joins, finals in parts, the phone version.
- `?demo=line` — the parts that came from "Hold the Line" version 2: a glowing line that is always a true curve, words that
  stand on it, a camera in long takes, soft joins (`_over.ts`, `_cam.ts`, `_overlay.ts`, `demo_take.ts`, `demo_plate.ts`).
- `sim/` — a gas code on the GPU (WebGPU, finite volume, HLLC): collapsing cloud, supernova, disc, jet, mass transfer.
- `docs/ENGINE-pdoom.md` (the engine guide for scene authors) and `docs/TRAPS.md` (traps that came back).
  Read both before writing a scene.
- `docs/DESIGN.md`, `docs/LYRIC_FACTS.md`, `docs/CREDITS.md` — the example's design doc, fact list and credits.
  Copy their form for a new MV.

Why each rule is here: [`lessons.md`](lessons.md) (first version vs final, and the comments that kept coming back).

## Ground rules

- Science first. Every number and process on screen must be right and cited (code comment + `docs/CREDITS.md`).
  Mark the future as future.
- Reply in plain, short sentences. Ask the user for numbered comments with m:ss, and answer every one.
- On a machine with one GPU: one render or stills job at a time; no heavy CPU job (song build, Whisper, Demucs)
  during a final; do not edit `app/` while a render reads the dev server.
- Downloads need permission (file, source, size), unless the request clearly asks for that resource. Each
  download in its own folder, generic user agent `mv-renderer/1.0`, no personal details.
- After a download, check the ID on the source page (ESA/Webb `weic…` vs `potm…` are different objects), open the
  file and look at it, and record its SHA-256 in a manifest. A guessed ID once gave "M51" = K2-18 b artwork.
- News, recent results and history on screen: a primary source for each, or remove it. Unreviewed claims carry
  "CLAIMED / NOT YET PEER REVIEWED". If no source for a historical story is found, ask it on screen as a question.
- Records (`MEMORY.md`, `HANDOFF.md`) say what was looked at and how. Never write "verified" or "complete" for
  something not looked at; passing tests or a written file is not a checked picture.
- Paid AI calls: show the cost, stay inside the budget the user gave, log every call.
- API keys live in files outside the project (`tools/omni.py` reads `~/.gemini_api_key`). Never print a key and
  never copy one into the project.
- Send the video file when a render ends.

## Phase 1 — Song (gate: user approves lyrics and a Suno take)

Do not build scenes before this gate. Re-timing pictures to a new song cost work in both earlier MVs.

1. Lyrics: a story with one main line per section and one singer (the star, the telescope…). One fact per
   line, cited. Never sing the same equation twice. Use famous hooks the audience knows (OBAFGKM).
   Optional: ask a second model to review them.
2. Tempo slow enough to read the pictures (Hold the Line went 120 → 100 BPM). 4–5 minutes is fine.
3. Build in WSL: `song/score.py` → `synth.py` → `sing.py` (Kokoro + WORLD) → `check_vocal.py` → `mix.py` →
   `make_guide.py` (or `bash song/build_song.sh`).
4. Suno: **Cover mode** with `suno/upload/guide_clean.mp3` and `suno/suno_input.txt` (free takes did not keep
   the melody). The user picks the take.
5. `bash song/use_suno.sh` rebuilds `data/audio.json` and `data/lyrics.json` from the take. Look at
   `out/qa_resync_suno.png` and fix words that are visibly off. Check the log: every line should match most of its
   words, and no section may start inside the next one.
6. A Suno **Edit** of a take re-renders the whole song (same arrangement, a slow drift, here up to 0.5 s), not just
   the edited bar. If the old take's timing was good, carry it over with `tools/warp_take.py` and re-time
   only the edited lines by hand (vocal-stem loudness, Whisper on a short window).

## Phase 2 — Design doc (before scene code)

Write `docs/DESIGN.md` (or `TREATMENT.md`) with:
- **The protagonist and the camera**: one subject the camera follows through one world, in long takes (see "The
  camera"); every cut hands her off at frame centre. One thing that runs through the whole film (in Hold the Line v2 an
  orange line that is always a true curve) carries the eye over the joins. 2D charts that turn into 3D worlds and back. Fast vs slow (an age clock).
- **One table row per lyric line**: the scene, the 1–2 key words shown *in* the scene (not only as subtitle),
  and the physics the line claims, with its citation.
- **Every iconic object and its real source**: data (Gaia, NASA Exoplanet Archive…), a real image
  (Hubble/JWST/ESO, licence noted), or a physical model (ray-traced black hole, Roche equipotentials,
  Keplerian disc). Ask for all downloads in one message.
- Where the AI clips go (see Phase 4) and their budget.

## Phase 3 — Build scenes

### The engine: p-doom

Every MV runs on the p-doom engine, from [mexicat/pdoom-video](https://github.com/mexicat/pdoom-video) (MIT).
Copy `app/` (and `LICENSE-pdoom-engine`) from this kit, not from upstream: it carries the kit's changes
(the `ice` accent, Edge with D3D11 on Windows, the phone frame, AI-clip covers, lyrics in the world). The full
guide for scene authors is `docs/ENGINE-pdoom.md`; read it before writing a scene.

- A web app: TypeScript + three.js, run with bun + Vite. It renders any song time `t` at 1920×1080, and the
  same code drives the live preview and the 60 fps export (`app/scripts/render.ts`, headless Edge).
- `app/src/engine/`: `scene.ts` (the `Scene` class), `gl.ts` (`FSPass`, `Layer2D`, compositor), `post.ts`
  (bloom, grain, vignette, flash…), `lyrics.ts` and `audio.ts` (word times, beats, sections, envelopes),
  `palette.ts`, `type.ts`, `lines.ts`, `glsl/common.ts` (noise, SDFs, `hatch`/`engrave` shading).
- Each frame is a pure function of `f.t`: no `Math.random()` or clock time; seeded random only. Stateful
  scenes set `stateful = true` and need a fixed `--samples`.
- Find lyric times by text (`lyrics.get('...')`), never hard-code seconds. Big changes land on beats and words.
  `get` returns the FIRST line that contains the text: use a unique snippet or `get(text, nth)`.
- Look of p-doom: ink/bone/signal palette, engraving hatches, bloom only on the signal colour, film grain. Its rate of
  hard cuts belongs to its own fast song; do not copy it (see "The camera").

### Building

- One module per scene in `app/src/scenes/`; shared code in `_world.ts`, `_boom.ts`, `_roche.ts`, `_disk.ts`,
  `_galaxy.ts`, `_earth.ts`, `_balance.ts`; edit in `app/src/timeline.ts`, anchored to lyric lines.
- Dev server: the `.claude/launch.json` config via the preview tool, never Bash. Give each project its own port
  (the kit uses 5195); use the one in launch.json in the commands below.
- Type check: `cd app && bunx tsc --noEmit -p .`
- A number or direction shown in two scenes comes from one shared helper (`barAxisWorld()`, `sunRosette()`),
  so scenes cannot disagree.
- Tests check the science against data (model vs Eilers+19 residuals, bar phase has no jumps), not that files
  exist. 18/18 passing manifest tests once sat next to a twitching bar and wrong labels.
- Text at 1080p: mono source/caption lines (13–16 px) are footnotes only; what the viewer must read during the
  line is large (key words 40–60 px). Few captions per frame, and keep the lyric band clear of drawings.
- Images: measure where the object sits in the picture (M51's nucleus is at 0.39, 0.48, not the centre) and
  rotate about that point. Sky maps: find the real projection and ellipse (Gaia's map is Hammer–Aitoff, ellipse
  0.4654 w × 0.3697 h). Keep the camera far enough that image borders never show.

### The camera (three versions of one film taught this)

- **Long takes.** One place = one take: `take([...poses])` in `_cam.ts` glides through 3 to 8 poses, eased in and out, and
  turns one way as far as possible. No sine sway, no leaning to the side that is sung, no swing left and back.
- **Scenes flow into each other.** Let neighbours overlap 0.6 to 1.1 s: the old camera flies in or out, the new picture
  dissolves in (`soft: true` in the timeline), the line morphs across. Labels of the old scene fade with it.
- **A hard cut only where the place really changes**, or on a list in the song (O B A F G K M may cut on its letters).
  Hold the Line v2 ended with 22 cuts in 294 s, 9 of them round the spectra.
- **Do not take numbers from another film as a target.** The p-doom video has 27 cuts a minute. Copied to a song of 103 BPM
  it was "a little too much". Measure (`python tools/measure_film.py`) to compare your own versions, and to find the
  moments where the camera turns back.
- "More dynamic" is a request for things that move (gas, stars, the line, the words), not for a restless camera.

### A line, and words that stand on it (`_over.ts`)

- `o.line(curve, { space, label })` once per frame per scene. The curve is always what the label says. `PHRASES` splits every
  lyric line into phrases of up to 6 or 7 words, left and right in turn.
- `const { vb, sp } = o.stage(view, shots, t)` sets the camera; `sp` hangs line and words in the 3D world; lay things out
  with `vb`, so that they stay together while the camera moves.
- After changing a camera, a phrase or a hard cut: `render.ts cuts`, then `render.ts words` (every word: cut by the frame,
  too small, on top of other text?). The first run on Hold the Line v2 found 39 faults that stills had not shown.

### Simulate the gas instead of drawing it (`sim/`)

- `cd sim && bun run.ts <sod|cloud|sn|gain|ia|conv|roche|giant|disc|jet|flow> key=json …` writes frames to `assets/sim/<name>/`;
  `python pack.py` shrinks them; `_vol.ts` plays them (`VolSeq`, `volPass`). Seconds to minutes on a laptop GPU.
- First `bun run.ts sod && python check_sod.py`: the shock tube against the exact solution (mean density error 0.0024).
  Every other setup needs its own check too (`check_disc.py`, `check_jet.py`, `check_flow.py`).
- Say on screen or in the credits what is simulated, and what is not to scale.
- Stars from a real stellar model: MESA tracks and profiles gave radius, colour, age and interior in Hold the Line v2. Runs
  take hours; check the solar-age model against the Sun first.

### Simulation data (N-body, orbits)

Run heavy jobs on a cluster if you have one; write outputs into this project, never into the simulation's own
folders.
- Before building a shot on simulation data, compare signal with noise. Spiral arms are 5–15% in Σ; 32k particles
  with k = 32 neighbours give about 18% Poisson noise, so the shot was foam. Use more particles and output
  gridded Σ(x,y,t) and ΔΣ/Σ₀(R) on the cluster, not particle splats with a screen blur.
- Work out the motion per video frame: (angle change per snapshot) × (snapshots per second) / fps. A bar at
  `dt = 0.042 Gyr` turned ~73° per snapshot and ~21° per frame. Choose `dt` so the fastest part turns < 15° per
  snapshot. Unwrap angles before interpolating (`mod π` bar phases jumped back 86 times). For a "locked" bar,
  pre-rotate frames offline into the bar frame and show the inertial frame as an inset.
- One reference frame and one scale per shot. Do not put heliocentric data at the Galactic Centre. A shot at AU
  scale gets its own frame (kpc world units lose float precision there) and a "not to scale" label if needed.
  Sizes keep their real order: Earth never looks bigger than the stars near the Sun.
- Check that labels name the right effect (the Parenago discontinuity is a jump in σ vs colour, not the linear
  Strömberg relation) and do not overstate it ("heating is second order in ΔL_z", not "zero heating").
- Stills: `bun scripts/render.ts stills --url http://localhost:<port> --t "210,221" --only <scene> --out ../out/wip/x`,
  then `python tools/montage.py sheet.jpg --cols 2 f_*.png`.

### 2D ↔ 3D (the p-doom move)

In p-doom the 2D loss curve's sudden drop becomes a 3D local minimum. Use this turn in both directions, a
few times per video, on a sung word. Method: draw the chart on a plane in the same three.js scene and look at
it head-on, so it reads as a flat plate; then move the camera or the plate, and it becomes a world (or the
reverse). Built in Hold the Line (not in this kit; the descriptions are enough to rebuild them):
- **2D → 3D**, `ignite.ts`: the Coulomb barrier is a 2D curve seen head-on; a proton stalls on it; on "tunnel"
  the curve revolves into a 3D volcano and the proton slips through the wall.
- **3D → 2D**, `protostar.ts`: the HR diagram is drawn on a plane behind the 3D protostar; the camera swings to
  face it and she flies onto it as a dot, then slides down the Hayashi and Henyey tracks.
- **3D → 2D**, `hrd.ts`: the 3D binary flies onto the HR diagram as dots; hundreds of stars stream in and land.
- **2D inside 3D**, `binary.ts`: the Roche equipotentials flash up flat in the orbital plane and settle on the
  critical one; the gainer lands on M67's Gaia diagram as a blue straggler.
- Keep the subject at frame centre through the turn, so the eye follows it.

### Showing data (how to draw it so the point is seen)

Real data is not enough; the way it is drawn decides whether the viewer sees the claim. The items below come
from Twenty Times Around (its `_galaxy.ts`, `_sigmamap.ts`, `_galviz.ts` and `_gaia.ts` are in `app/src/scenes/`). For flat 2D
charts also read a data-visualization guide.
1. **Start from the claim.** Name the one comparison the line makes, then pick the plot that shows it.
2. **Real points, then pick out groups.** Draw real stars as dots over a dim density; light the groups up one by
   one as the density dims, then mark the Sun (Gaia (U,V) moving groups).
3. **Normalise so the signal shows.** Plot ΔΣ/Σ₀(R) (change from the mean at each radius), not raw Σ. Colour by
   sign (gold denser, blue emptier) and say so in the caption.
4. **Compress the range.** count^0.8 or a log knee, so faint structure shows and nothing clips to white.
5. **Plot the quantity the lyric is about.** Migration: guiding radius R_g bold, instantaneous R faint (R alone
   wobbles ±1 kpc and contradicts "eccentricity stays low").
6. **Zoom axes to where the claim happens** (a tangent point, a crossing), with ranges taken from the data.
7. **No marks that read as another chart.** Vertical hatching looked like a bar chart; a full orbit history
   became rings. Recent path bright, older path fading.
8. **Pick the frame that shows the effect.** A bar in its rotating frame, with a small inertial-frame inset.
9. **Model and data side by side** when the line says they agree (model snail next to the real Gaia snail).
10. **Say what kind of picture it is.** Every panel's caption says DATA (source), SIM (run and time), SCHEMATIC or
   ILLUSTRATIVE. Live numbers come from the data (R_g counting up in the caption).
11. **3D from data with real physics.** A volume from deprojected data (dgdp) needs dust extinction edge-on, or
   the bulge disappears (Twenty Times Around `TRAPS.md` T24, T25).
12. **Equations explained.** Show what each term means; reveal each part on its sung word and hold it.

### Tools: three.js first, Blender only if needed

three.js (meshes, custom GLSL shaders, ray-marched stars, the ray-traced black hole) has made every scene so far.
Blender was offered but never needed. Use it only for a complex mesh that is hard to build in code (a
telescope, a building), export it as glTF and load it with three.js, so the frame stays a pure function of `t`.

## Self-review before every preview (the main improvement)

Render one still per lyric line (full timeline, not `--only`), tile them, look at every one, and check:

1. **Not too simple.** Would a student recognise it at a glance? Lines-and-dots versions of stars, pulsars,
   black holes, cities, planets, galaxies, nebulae and binaries were all rejected. Use the real source.
2. **The lyric, literally.** Every verb in the line happens on screen (shrinks, spins, swells, spills, explodes).
   The physics matches the cited paper (positions, rotation sense, radius and luminosity trends).
3. **Distinct look-alikes.** Objects that look similar must differ (protostar with disc and jets vs red giant;
   white dwarf vs neutron star).
4. **Legends and counts agree** with what is drawn (number of colours, labels on the right objects).
5. **No full-screen flash or white-out**, especially before a cut or a clip.
6. **Text**: equations and a few short labels at a readable size, held long enough; no long sentences.
7. **No scene used three times**; the first 10 s grab attention.
8. **Joins** (plate↔plate, plate↔clip): subject in the same place and size on both sides.
9. **One style.** No photo cut into the 3D world: rebuild a place as 3D in the MV's look (real elevation data,
   downloadable models such as ESO's, or Blender models made from the photo); real sky images go on the sky with
   their true coordinates. Check the camera's far plane when the view reaches past 5 km, and that no camera sits
   inside the real ground. A real sky turns slowly (a few degrees per shot), with no procedural stars on top.
10. **Languages.** Lines sung in another language carry a small English line at the bottom.
10b. **Lyrics in the picture** (p-doom's karaoke rule, from mexicat/pdoom-video docs/TREATMENT.md): no subtitle band;
   each line rides something in the frame (a path, a curve of data, an orbit), per-word sync, never ahead of the voice,
   key words larger. Check every still: no word cut off, upside down, or crossing another word or a label.
   Only one phrase of ≤ 6–7 words on screen at a time; a spark writes each word and flies to the next phrase.
   The type lives in the world (glyphs projected, so they zoom and are covered) and is big (~100–200 px on screen);
   the camera frames each phrase on its own part of one large picture, then moves on
   (`app/src/scenes/_stage.ts`: sungWorld, shotCam, plate helpers).
   **The last word must be seen.** Sung lines run back to back, so key the phrase's exit to its *last word's end*
   (stay until end + 0.3 s, fade 0.35 s; p-doom fades at end + 0.15…0.45), never to the next phrase's start; write a
   word's letters in the first 60% of its sung time; start the camera move only 0.1 s before the join; a phrase must
   fit its path (never drop letters past the end); a world swap or title fade inside a scene waits for the last word
   too (a far jump is a hard cut on the line start). Check: a still 0.1 s before every phrase join shows the whole
   phrase, last word complete and in frame.
   Because a phrase holds past the join, the next phrase starts in a *different part of the frame* (top vs bottom),
   or the two overlap for ~0.3 s; and a line's last phrase in mid-scene needs an explicit `leave` (next line's start).
11a. **Natural colour.** Ground, sky and buildings as in a photograph of the place at that hour (a sky gradient, haze,
   real ground colours, textured buildings); no single saturated tint over a whole shot. No reused picture for two
   different objects. Uncommon words in the lyrics (三开) are not put on screen as big words.
11. **Full names.** An acronym on screen (MKID) also shows its full name, and the physics it does.
11b. **Camera moves.** No big lens (fov) change inside a move: it reads as a zoom in and out. A flight needs things
   passing at different depths; one image growing over a fixed backdrop does not read as travel. One view per line
   about one place (not two mountains). A word that breaks apart must not leave other words (PIECES → "IESC").
11c. **Place symbols** are real and seen from the site (Licancabur from Cerro Toco), not a famous building far away.
11d. **Check the final's sampling path.** Stills and fixed-sample previews can hide bugs that adaptive sampling shows
   (per-tile depth mask: a depth-tested additive draw over an uncleared depth buffer shows only in square tiles).
   Before a final, render a short `video --samples auto` clip through each new effect, starting before it.
12. **Motion strips.** Stills hide twitching. For every moving data shot (simulation, orbit, rotating bar or
   disc), render a still every 0.5 s across the shot, tile them, and check that motion is smooth, the rotation
   sense is right, and a "locked" object stays locked (< 2° jitter).
13. **Scale and frame.** Each shot has one frame and one scale (see Simulation data); relative sizes are real or
   labelled not to scale.
14. **Every image is what its label says** (opened and looked at, ID checked on the source page).
15. **Data reads at a glance.** For each data panel, can you say its point in one sentence from the still alone?
   Check it against "Showing data" items 1–12.

16. **Real steps of a reaction.** "4 protons make helium" is a chain of three reactions; draw the chain, never four at once.
   The same for triple alpha, and for every sentence in a lyric that is short for a process.
17. **Familiar things from a real reference.** A hand built from simple shapes "looks weird": start from a real photo (licence
   noted) and take its outline, folds and light.
18. **Joins, blends and cuts, frame by frame.** Render 4 stills inside every dissolve and `tools/cut_frames.py` for every hard
   cut. Look for labels of the old picture over the new one, a line that sweeps across in 0.1 s and splits into copies
   (give it 0.5 s or more), a surface that changes from one frame to the next, a word squeezed on a steep curve.
19. **Look at the right picture.** A sheet from an earlier session with the same name was once taken for the new one. Delete old
   output first (`tools/still.sh` does).

Then run the scripts on the rendered pieces: `render.ts fast` (visible steps; it also found two protons that turned 35 times in
0.4 s), `tools/motion_check.py` (jumps, blinks, white or frozen frames), `tools/bar_check.py` (a stray bar in one picture),
`tools/measure_film.py`. A script finds the moment; look at the frames before you call it a fault.

Fix what fails before rendering the preview. Say in the message what was checked, and what was not (for example: not watched in
real time with sound).

## Phase 4 — AI clips (world B)

- AI carries people, faces and feeling. It never makes a number, label or diagram.
- Pin each clip to the MV's own clean frames (first + last frame), rendered with `?clean=1&noai=1`;
  crossfade 0.4 s at both ends (`timeline.ts` `AI(...)`). Check joins with `tools/ai_ends.py`.
- Keep each clip simple: few figures (with many, identities drift), props that make physical sense, plain
  symbols.
- If a plate changes at an anchor time, re-render the anchor and regenerate the clip.
- Clients: `tools/omni.py` (Gemini Omni, paid API), Google Flow through
  [flow-mcp](https://github.com/GTAI-1/flow-mcp), or any video tool that takes a first and a last frame. Frames
  via `tools/ai_frames.ps1`; `?noai=1` renders without clips; the player is `app/src/scenes/clip.ts`.
- AI video tools have their own terms of service. Check what they allow before you publish a clip.

## Phase 5 — Preview and comment rounds

- Preview at **30 fps** (about 40 min for a 5-minute film; 60 fps takes about twice as long and is for the final):
  `tools/preview_part.sh 0-10 10-32 …` (4 sub-frames, 12 where something is fast), then
  `tools/preview_join.sh <name>-previewN_30fps <song file>`, which also makes the small `_share.mp4`. Send it.
- Cut the pieces at scene joins. After a comment render only the pieces that changed and join again. To replace part of a
  piece, cut it at a key frame (`ffprobe -skip_frame nokey`), `-ss` a hundredth of a second more, `-c copy
  -avoid_negative_ts make_zero`. Afterwards every step between time stamps must be 1/fps and the sound offset 0.
- Keep the code of every preview (`backup/previewN/`): the user may like an older camera better. One did.
- Map each m:ss comment to song seconds and scene with `data/lyrics.json` and `timeline.ts`. Answer every
  numbered item. Check the literature when the user says "I am not sure, check the literature".
- After each round, add a "Round N comments (done)" list to `docs/HANDOFF.md`, and add any new kind of comment
  to the self-review list above.

## Phase 6 — Finals (after "now the final render")

- Freeze: `bunx --cwd app vite build` (and `--outDir dist-portrait` for the phone), serve each build with its own
  launch config (add `final` on 5299 and `final-portrait` on 5298 to `.claude/launch.json`), and pass a frozen copy
  of `scripts/render.ts` as `-Script`.
- Render in 25 s parts with `tools/render_parts.ps1` (keeps the system and display awake, retries a part up to
  3 times, skips finished parts, joins, adds audio, makes `_share.mp4`). Landscape: adaptive 12–36 sub-frames,
  about 6.5 h; phone: `-Samples 4 -Portrait`, about 2 h. Back to back, never in parallel.
- Phone version: `?portrait=1` extends the 3D view above and below the landscape band (no blurred bars);
  lyrics under the band, clock above. Check stills with `--portrait` too.
- Small copy for sending: x264 two-pass, 8 Mbit/s (maxrate 12M), audio copied → `_small.mp4`, a few hundred MB.
- Check frame count and duration, send the `_small` copies.
- After approval: delete frozen builds, frozen scripts and part folders; update `docs/HANDOFF.md`.

## Handoff

Long renders outlive a session. Before stopping, write or update `docs/HANDOFF.md`: where it stands, exact
commands, the user's rules, budget spent and left, and what is next.
