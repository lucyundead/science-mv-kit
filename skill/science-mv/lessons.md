# Lessons: first version vs final, from the first MVs made with this pipeline

Written 2026-11-29 from the session logs, the READMEs, `docs/HANDOFF.md` and contact sheets of the four videos.

## The Life Cycle of Stars (and Their Planets)

| | first version (2026-10-29) | final (2026-11-05) |
|---|---|---|
| file | `out/stellar-cycle_1080p60.mp4`, 177.9 s | `out/stellar-cycle-remake_1080p60.mp4`, 182.95 s, + 9:16 phone copy |
| voice | Kokoro-82M + WORLD, sung in code | Suno Cover of the code guide |
| pictures | 13 engraved plates, mostly flat 2D, one orange "atom" through all | same plates + 15 Seedance clips (a singer, a 3-chapter cosmic journey) |
| weak spots | the life-cycle ring repeated 3 times; contracting ring at the end; screen flashes on the chorus | ring replaced by the AI journey; flashes removed; a 4.14 s interlude added after chorus 1 |

How it got there: the user liked v1 → Suno free takes failed ("none good enough") → Suno **Cover** mode on the
code guide worked → remake with AI clips → one round of 6 comments → final.

## Hold the Line

| | first version | final (approved 2026-11-27) |
|---|---|---|
| file | `out/hold-the-line-demo_1080p60.mp4`, 192 s (first, faster song) | `out/hold-the-line-suno_1080p60.mp4`, 294.0 s, + 1080x1920 phone version, + `_small` copies |
| song | Kokoro demo, too fast to read the equations | Suno take, 103 BPM; lyrics rewritten as one star's story |
| pictures | flat plates, static camera, simple shapes (white-dwarf spikes, line-drawn pulsar beams, plain Roche lobes) | one continuous 3D world, camera follows her, 2D↔3D turns, age clock fast/slow |
| data | drawn by hand | Gaia DR3 HRD, M101, Milky Way, JWST Ring Nebula, NASA Earth, OSM Manhattan, ray-traced black hole |
| AI | none | 8 Gemini Omni clips pinned to the MV's own frames, $11.59 |

Comment rounds: song 2 rounds (tempo; lyrics) → MV direction (camera journey, 2D↔3D, alive stars) →
round 1: 11 comments → round 2: 8 → round 3: 3 → "excellent, now the final render".

## Twenty Times Around

Written 2026-12-03. Previews 1–3 by Gemini (with an older copy of this skill); previews 4–8 reworked by Claude.

| | preview 3 (Gemini, 2026-12-02) | previews 4–8 (Claude, 2026-12-03) |
|---|---|---|
| sim data | 32k particles, `dt = 0.042 Gyr`, screen-blurred splats | 800k particles, `dt = 0.004 Gyr`, Σ(x,y,t) maps, bar frame pre-rotated offline |
| look | spiral "foam", bar twitching ~21°/frame, Earth orbit at kpc scale | smooth arms, locked bar + inertial inset, Solar System in its own AU frame |
| images | "JWST M51" = K2-18 b art, "JWST M74" = Tarantula Nebula | real `potm2308a` / `potm2208a`, checked by eye, SHA-256 recorded |
| data | Gaia samples, flat galaxy images | Gaia DR3 HEALPix counts (all 1.81 billion), real snail, SPARC, JPL Horizons Gaia orbit, 3D Milky Way volume |
| text | 11–16 px captions; unverified 2026 news cards; wrong term labels | larger captions; claims sourced or marked CLAIMED; terms checked |
| records | "COMPLETE", "verified", 18/18 tests (file manifests) | what was looked at; tests against data (Eilers+19, bar phase) |

The user named 4 issues in preview 3 (Earth orbit, spiral foam, twitching bar, elegy); a full audit found the
rest. Then 15 + 6 comment rounds on previews 6 and 7.

Why Gemini's version was worse: the skill told it *what* to show but not *how to check*. Every failure passed a
stills sheet and the tests. The skill now adds motion strips, a signal-vs-noise and degrees-per-frame check for
simulation data, a look at every downloaded image, one frame and scale per shot, science tests, and honest records.

## Hold the Line, version 2

Written 2026-12-23. Same song, all pictures new, no AI clips. Five previews in two days.

| preview | camera | what the user said |
|---|---|---|
| 1, 2 | long takes, slow eased moves, scenes joined by flights and short dissolves; 1 hard cut | liked the line; wanted it more dynamic; the gas between the two stars more real |
| 3 | leaned up to 14° to the side of every sung phrase and swung back (16.9 turns a minute) | impressive, but it wobbles too much |
| 4 (60 fps) | copied p-doom's rhythm: 107 hard cuts, one steady move per shot | no wobble, but it cuts a little too much; preview 2's camera was liked best; 60 fps is too slow to make |
| 5 (30 fps) | preview 2's long takes with preview 4's models: 22 hard cuts, 6.1 turns a minute, as in preview 2 | "good" |

- A measured gap to a reference film ("p-doom moves 0.49 frame widths a second, we 0.20") led to two wrong cameras. Motion was
  missing in the things on screen, not in the camera, and a cut rate belongs to its song.
- What lasted from all rounds: the line as a true curve, simulated gas, a real stellar model, words checked by script.
- Preview 2's code had not been kept. It could be rebuilt from the session log, but only because every edit was in it.
- Turning on/off switches (`t < CUT ? 0 : 1`) back into ramps took one evening, because the blending code was still there.

## What the user kept asking for (all three MVs, LCT included)

1. **"Too simple", "hardly recognized"** — the biggest class, in every project. Thumbnail and tanks, pulsar,
   city grid, black hole, Earth, galaxy, life-cycle ring, contracting ring, binary bridge; in LCT the Earth
   "looks like white squares". Fix: use real data, real images or a physical model for every iconic object.
2. **Physics shown literally, as the lyric says it.** Protostar at the density peak; protostar radius shrinking;
   protostar unlike a red giant (disc + jets); late main sequence brighter and larger (μ rises); L1 stream as gas,
   not a bar; accretion discs that turn (Keplerian); "a disk fire spun round" needs a disc; legend colours = the
   colours used.
3. **Joins that match.** AI clip ↔ plate: objects in the same place (1:18); one figure must not turn into another
   (too many figures in one clip); props must make sense (telescope aimed at the sky, not the table); symbols
   must be readable at a glance.
4. **No full-screen flashes or white-outs** (stellar-cycle chorus; HtL Type Ia end).
5. **Readable text.** Equations yes; long sentences no. Small labels: the user first said remove them, then
   "bring them back": keep a few short ones at a readable size (1.15×), held long enough.
6. **Something attractive in the first 10 s**, and no scene used three times (repeated chorus → AI clips).
7. **Pace for reading**: slow the song (HtL 120 → 100 BPM), add interludes where lines run together.
8. **Delivery**: send the video when done; phone version extends the scene vertically (no blurred bars);
   a small copy of a few hundred MB.

## What to do earlier next time

- Fix the song (lyrics, tempo, Suno take) before any scene work. Both MVs lost work by re-timing pictures.
- In the design doc, list every iconic object with its real source (data, image, model) and ask for all
  downloads in one message.
- Before sending each preview, run the self-review checklist in `SKILL.md` on a stills sheet (one still per
  lyric line). Most round-1 comments would have been caught by items 1–4 above.
- Render ops learned the hard way: Modern Standby killed an overnight run; a browser closed once with no cause;
  a test render or a CPU-heavy job during a final dropped it from 1.7 to 0.6 fps (and 1.8 to 0.3 fps).
  Hence: 25 s parts, keep-awake, 3 retries, frozen build and script, one GPU job at a time.
