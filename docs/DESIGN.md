# Read the Light — design (Phase 2)

Draft 1, 2026-12-06. Status: lyrics fixed (draft 2), demo song built, **no Suno take yet**. Scenes are anchored to
lyric lines by text (`ly.get(...)`), so they move with the Suno take. Times below are from the demo (104 BPM).

## 1. Intent

- **What:** the music video for a 12-week high-school *Introduction to Astronomy*. The last MV of the series.
- **For whom:** students aged 15–17, first time through the subject. A teacher may pause on any line.
- **One idea:** everything we know about the sky arrived as light, and every week answers "how do you know?".
  Where light cannot help (black holes, dark matter), we weigh by gravity or listen to spacetime.
- **Mood:** wonder, bright and hopeful; the class is invited in at the end.
- **Anti-goals:** a fact an astronomer catches; a picture too simple to recognise (lines-and-dots stars); a
  syllabus slide; full-screen flashes; long sentences on screen; the future shown as done.

## 2. The protagonist and the camera

- **The hero is one packet of light** (a short wave train, `C_SIGNAL` glow, its wavelength drawn as a fine
  oscillation along its path). Its colour is its wavelength: it reddens as space stretches it, splits into a
  spectrum in a prism or grating, and slips through dust in the infrared. The camera follows it; every cut hands
  it off at frame centre (same position and size on both sides).
- **The world:** one continuous 3D space. The packet leaves an object and flies to a detector (an eye, a mirror,
  a CCD). At the detector it turns into a 2D chart (a spectrum, a light curve, a point on a diagram); the chart
  then opens back into a 3D world. This is the p-doom move, used on sung words (§4).
- **The light clock (fast vs slow):** top right, "LIGHT LEFT ITS SOURCE … AGO": 8 min 19 s (the Sun), 4.24 yr
  (Proxima), 26,000 yr (Sgr A*), 13.8 billion yr (the CMB). It races or holds with the story.
- **The syllabus bar:** top left, "WEEK n · TOPIC" and a row of 12 small dots; the current week lights. It is what
  makes this a class video, and a teacher can find a week by eye.
- **The lyric is part of the picture (user, 2026-12-06; the p-doom karaoke rule):** no subtitle band. Each scene lays
  its line along something in the frame (the Sun's path, the light's track, a data curve, the spectrum itself),
  per-word sync (dim 0.4 s early, signal while sung, bone after), key words larger (`_sung.ts`: `sungPath`, `smile`,
  `splitAfter`). Screen-space arcs where a projected 3D path would wrap or turn letters upside down.
  Round 2 (user): one phrase of ≤ 6–7 words on screen at a time (lines split at punctuation, or at a word with
  `wordIndex`); the previous phrase drifts up and fades as the next appears; **the spark** (p-doom's `sparkHead` +
  `sparkParticles`, a 0.2 s trail) writes each word as it is sung and flies to the next phrase (`enter` = the last
  phrase's `end`; a scene's first phrase comes from frame centre). A phrase never waits on a picture: the words keep
  the voice's time and the chart builds under them.
  Round 3 (user): as p-doom's `loss.ts`, **the type lives in the world** (`_stage.ts`: `sungWorld` places each
  glyph at a world point and projects it, so it grows, slants and is covered; written glyphs pop in white-hot and
  cool to bone; key words ~1.9× larger) and **the camera frames one phrase at a time** (`shotCam`: a shot per
  phrase, a 0.4–0.55 s move into it just before its first word, then a slow drift). Charts are plates on the plane
  z = 0 (`W`, `plateCam`, `plateTransform`), so a scene is one big picture the camera visits part by part:
  spectrum = EM band → slice → Planck chart → Orion; lines = strip → atoms → Hα chart → equation.
  Lyrics were not rewritten: two phrases of 5–7 words per 4.6 s line match p-doom's density.
- **Key words in the scene:** 1–2 per line, 40–60 px, drawn in the world (on the chart, on the object), not only
  in the lyric band. Equations appear once, term by term, on their sung word.
  Round 4 (user: "the last word of each lyrics part disappears too quickly"): phrases left 0.35 s before the next
  phrase started, but our lines are sung back to back, so the last word faded while it was still being written
  (e.g. "go;" sung 12.69–13.50 s, faded 13.21–13.51 s, last letter at 13.23 s). Now, as p-doom's loss.ts: the exit
  is keyed to the last word's end (+0.3 s hold, 0.35 s fade); letters are written in the first 60% of the word's time;
  the camera leaves 0.1 s before the join (0.55 s move); a phrase is set smaller if it is longer than its path (the
  scale line had lost "from the Sun to you;"); the Babylon title and the mirror→orbit swap wait for the last word,
  and the 60-unit jump to the orbit is a hard cut on the line start. Checked with stills at every Week 1 join.

## 3. Line-by-line plan

Scene ids are new files in `app/src/scenes/`. **REUSE** = adapt an existing scene (HtL = Hold the Line,
TTA = Twenty Times Around). Kind: DATA (source), IMAGE (real, licence), MODEL (physics in code),
SCHEMATIC. Facts: keys in `docs/LYRIC_FACTS.md`.

| # | t | line (short) | scene | picture | key words | kind / source |
|---|---|---|---|---|---|---|
| — | 0:00 | intro | `intro` | black; one packet of light streaks in through a real star field, hits a lens; the spectrum it makes writes the title | READ THE LIGHT | DATA Gaia DR3 bright stars (have) |
| 0 | 0:08.9 | oldest science … come and go | `sky` | a horizon at Babylon (32.5° N), the real sky turning; Sun rises and sets, Moon phases; a clay-tablet record fills | WEEK 1; THE OLDEST SCIENCE | MODEL sky from real star positions; AI clip A (ancient sky-watcher) |
| 1 | 0:13.6 | eight minutes … years long ago | `sky` → `scale` | packet flies Sun → Earth, clock 8 min 19 s; camera pulls out to Proxima (4.24 yr), Sirius (8.6 yr); light-year scale bar | 8 MIN 19 S; 1 LIGHT-YEAR | MODEL, true distances (log scale, labelled) |
| 2 | 0:18.2 | radio to gamma … a slice | `spectrum` | the EM spectrum as a long band from radio to gamma, real wavelengths; the visible slice lights up, tiny | VISIBLE = A SLICE | SCHEMATIC with real λ |
| 3 | 0:22.8 | cool star red … blue as ice | `spectrum` | Planck curves for 3,600 K and 12,000 K (2D), their colours land on Betelgeuse and Rigel in a 3D Orion (2D → 3D) | λ_max T = 2.9 mm K | MODEL Planck; DATA Orion positions |
| 4 | 0:27.4 | dark lines … atoms | `lines` | sunlight through a grating; the real solar spectrum with Fraunhofer lines; Na, H, Mg, Ca, Fe light up | Na · Hα · Ca | DATA solar flux atlas (download 2) |
| 5 | 0:32.0 | red away, blue to you; size = speed | `lines` | one line shifts red, then blue; Δλ/λ = v/c appears term by term | Δλ/λ = v/c | MODEL Doppler |
| 6 | 0:36.6 | big mirrors … dim and far | `parallax` | a 7 mm pupil next to an 8 m mirror; light it gathers ∝ D² (1.3 million ×) | ∝ D² | MODEL; mirror built in code |
| 7 | 0:41.2 | as Earth goes round, parallax | `parallax` | **REUSE** HtL `observe` (3D parallax): Earth's orbit, a near star shifts against far ones | d = 1/p | MODEL |
| 8 | 0:45.9 | gravity beats pressure; cloud falls | `cloud` | **REUSE** HtL `cloud`: cold cloud, Jeans collapse | WEEK 2; GRAVITY > PRESSURE | MODEL |
| 9 | 0:50.5 | clumps, siblings | `cloud` | the cloud breaks into a cluster of sisters | MOST STARS ARE BORN IN GROUPS | MODEL |
| 10 | 0:55.1 | disc, jets; dust blocks | `pillars` | **REUSE** HtL `protostar` (disc + jets) inside the Pillars, Hubble visible view: dark | DISC · JETS | IMAGE Hubble Pillars (download 1) |
| 11 | 0:59.7 | infrared I pass, Webb sees through | `pillars` | the packet turns infrared (redder), the view wipes from Hubble to Webb NIRCam, the hidden stars appear | INFRARED | IMAGE Webb Pillars (download 1) |
| 12 | 1:04.3 | weight in, pressure out | `star` | **REUSE** HtL `hydro`: cut-away star, the balance | WEEK 3; dP/dr = −Gmρ/r² | MODEL |
| 13 | 1:08.9 | four hydrogens … my light | `star` | **REUSE** HtL `fusion`: 4 ¹H → ⁴He, Δm = 0.7 %, E = Δmc²; the packet is born | E = Δmc² | MODEL |
| 14 | 1:13.5 | zigzag … boil up through | `star` | **REUSE** HtL `neutrino` random walk (~10⁵ yr), then the convection cells; clock slows | 170,000 YR | MODEL (Mitalas & Sills 1992) |
| 15 | 1:18.4 | OBAFGKM; main sequence | `hrd` | **REUSE** HtL `hrd`: the Gaia HR diagram fills; letters walk hot → cool; mass labels on the main sequence; L ∝ M^3.5 | O B A F G K M | DATA Gaia DR3 HRD (have) |
| 16–17 | 1:23.1 | chorus: how do you know? | `hook` | the packet lands on a CCD pixel → becomes a spectrum → a point with an error bar | HOW DO YOU KNOW? | MODEL |
| 18 | 1:32.0 | measure … how sure | `hook` | the error bar shrinks as measurements add up (√N) | ± | MODEL |
| 19 | 1:36.6 | a point becomes a star | `hook` | the point opens into a 3D star with T, R, L, M (2D → 3D) | A STAR | MODEL ray-traced star (HtL `_world`) |
| 20 | 1:41.2 | Sun swells red, fuses helium | `giant` | **REUSE** HtL `giant`: red giant, helium burning; future tense: "IN ~5 BILLION YEARS" | WEEK 4; IN 5 BILLION YEARS | MODEL |
| 21 | 1:45.9 | white dwarf, cast-off shell | `giant` | the shell drifts off → JWST Ring Nebula; white dwarf next to Earth for size | EARTH-SIZED | IMAGE JWST M57 (have, HtL) |
| 22 | 1:50.5 | heavy star to iron, core falls | `heavy` | **REUSE** HtL `heavy` onion shells → iron core → `collapse` | Fe | MODEL |
| 23 | 1:55.1 | blows apart; neutron star | `heavy` | **REUSE** HtL `_boom` supernova + `compact` neutron star over a city for size; "OR A BLACK HOLE" | 20 KM | MODEL; DATA city map (HtL) |
| 24 | 1:59.7 | iron in your blood … torn | `elements` | **REUSE** HtL `elements`: periodic table by origin (Johnson 2019); Fe cell: exploding white dwarfs and massive stars | Fe | DATA Johnson 2019 |
| 25 | 2:04.3 | gold … most of you star-born | `elements` | Au cell: neutron-star merger (kilonova); a body pie by mass: O 65 %, C 18 %, **H 10 % from the Big Bang** | STAR-BORN · H = BIG BANG | DATA body composition |
| 26 | 2:08.9 | Milky Way: bar, bulge, halo | `galaxy` | **REUSE** TTA 3D Milky Way volume (dgdp), camera flies over: disc, bar, bulge, halo | WEEK 5; BAR · BULGE · HALO | MODEL from data (TTA) |
| 27 | 2:13.6 | young blue in arms; oldest outside | `galaxy` | young blue stars light the arms; old halo stars (real Gaia halo sample) swarm out | YOUNG · OLD | DATA Gaia DR3 halo (have, TTA) |
| 28 | 2:18.1 | quarter-billion years | `galaxy` | the Sun's orbit (TTA `sunRosette`), clock jumps 230 million yr | 230 MILLION YR | MODEL (TTA `_physics`) |
| 29 | 2:22.8 | from inside; radio through dust | `galaxy` | camera at the Sun: the Gaia sky (dark dust lanes) wipes to the HI 21 cm sky, which passes the dust | 21 CM | IMAGE Gaia sky (have); DATA HI4PI (download 10) |
| 30 | 2:27.4 | ellipticals, spirals, ragged | `galaxies` | Hubble's tuning fork built from real galaxy images in 3D | WEEK 6; E · S · Irr | IMAGES (have M51, M74, NGC 1300; download 18) |
| 31 | 2:32.0 | discs spin; big smooth ones swarm | `galaxies` | two physical models side by side: stars on circular orbits in a disc vs random orbits in a giant elliptical | ROTATION · RANDOM MOTION | MODEL |
| 32 | 2:36.6 | colour tells | `galaxies` | real colour–magnitude diagram: blue cloud vs red sequence | BLUE = YOUNG STARS | DATA SDSS (download 15) |
| 33 | 2:41.2 | black hole tracks bulge | `galaxies` | M_BH vs M_bulge, real points, a line through them | M_BH ∝ M_BULGE | DATA Kormendy & Ho 2013 (download 16) |
| 34 | 2:45.9 | crush a star till escape > c | `blackhole` | escape speed vs radius as the Sun is squeezed; the curve hits c | WEEK 7; v_esc = c | MODEL |
| 35 | 2:50.4 | Sun at three kilometres | `blackhole` | **REUSE** HtL ray-traced black hole, 3 km next to a town for size | r_s = 2.95 KM | MODEL |
| 36 | 2:55.1 | stars race round, 4 million suns | `blackhole` | the real S-star orbits (S2 and ~20 others) around an empty point; mass appears | 4 MILLION M☉ | DATA Gillessen+2017 (download 4) |
| 37 | 2:59.7 | Earth-wide telescope, shadow | `blackhole` | dishes on a globe link up; the EHT Sgr A* image | EVENT HORIZON TELESCOPE | IMAGE EHT/ESO (download 3) |
| 38–39 | 3:04.6 | chorus 2 | `hook2` | the packet falls toward the hole and does not come back | WHERE I CAN'T LEAVE | MODEL |
| 40 | 3:13.6 | weigh what swings outside | `hook2` | **REUSE** HtL `binary` + `_disk`: Cygnus X-1, the companion's orbit weighs the hole | 21 M☉ | MODEL (Miller-Jones+2021) |
| 41 | 3:18.2 | ripples when black holes collide | `hook2` | the real GW150914 chirp (2D) → the sheet of spacetime ripples from two merging holes (2D → 3D) | GW150914 | DATA GWOSC (download 5) |
| 42 | 3:22.8 | too fast for atoms' weight | `dark` | rotation curve: visible-mass prediction falls, the data stays flat (SPARC); a cluster's galaxies swarm too fast | WEEK 8; FLAT | DATA SPARC (have, TTA) |
| 43 | 3:27.4 | I bend round five times more | `dark` | the packet bends round an unseen halo; real lensing arcs (Webb's first deep field) | LENSING; 5 × | IMAGE (download 6); MODEL lens |
| 44 | 3:32.0 | white dwarfs, nearly twins, fainter | `dark` | **REUSE** HtL `typeia`, then the real Hubble diagram: far SNe Ia sit below the no-dark-energy line | SN Ia | DATA Pantheon+ (download 7) |
| 45 | 3:36.6 | speeding up: dark energy | `dark` | the pie: atoms 5 %, dark matter 27 %, dark energy 68 % | 68 % ? | DATA Planck 2018 |
| 46 | 3:41.2 | farther, faster; space stretching | `cosmo` | Hubble's 1929 points, then a 3D grid of galaxies expanding; the packet's wave stretches red | WEEK 9; v = H₀d | DATA Hubble 1929 Table 1 |
| 47 | 3:45.8 | rewind 13.8 billion years | `cosmo` | run backwards: galaxies converge into a hot, bright fog; the packet bounces off electrons | 13.8 BILLION YR | MODEL |
| 48 | 3:50.5 | first minutes: a quarter helium | `cosmo` | protons and neutrons fuse; the bar fills to 75 % H / 25 % He by mass | 25 % He | MODEL; Y_p ≈ 0.245 |
| 49 | 3:55.1 | fog cleared … microwaves | `cosmo` | at 380,000 yr the fog clears, the packet flies free, cools, and lands on the Planck CMB map | 2.725 K | IMAGE Planck (download 8) |
| 50 | 3:59.7 | transit dims; wobble | `exo` | WASP-39 b crosses its star (3D) → the real TESS light curve dips; the star wobbles → RV curve | WEEK 10; TRANSIT · WOBBLE | DATA TESS (download 12) |
| 51 | 4:04.3 | hot Jupiters, super-Earths, 6,000 | `exo` | all confirmed planets, mass vs period; the hot Jupiter and super-Earth groups light up | 6,000+ WORLDS | DATA NASA Exoplanet Archive (download 11) |
| 52 | 4:08.9 | through their air; gases mark me | `exo` | the packet grazes the planet's air; the real JWST spectrum, CO₂ at 4.3 µm | CO₂ | DATA JWST ERS (download 12) |
| 53 | 4:13.6 | one line won't prove life | `exo` | one line with a "?"; the other explanations line up beside it; "CLAIMED / DISPUTED" for K2-18 b | NOT YET | SCHEMATIC |
| 54 | 4:18.2 | back home, Venus ran away | `planets` | Venus 3D (radar surface under clouds); 464 °C vs lead melts at 327 °C | WEEK 11; 464 °C | IMAGE Magellan (download 13) |
| 55 | 4:22.8 | Mars cold, magnet died | `planets` | Mars 3D; field lines fade, air streams off (MAVEN), an old river delta | NO MAGNETIC FIELD | IMAGE Viking/Jezero (download 13) |
| 56 | 4:27.4 | Earth's plates recycle carbon | `planets` | Earth 3D with real plate boundaries; the carbon loop | PLATES · CARBON CYCLE | DATA PB2002 (download 14); Earth (have) |
| 57 | 4:32.0 | right distance isn't all | `planets` | the habitable zone band (2D) with Venus, Earth, Mars on it → tilts into 3D orbits | HABITABLE ZONE | MODEL Kopparapu+2013 |
| 58 | 4:36.6 | floods of me | `ai` | Rubin's first image; the alert counter races | WEEK 12; 10 MILLION ALERTS / NIGHT | IMAGE Rubin (download 17) |
| 59 | 4:41.2 | machines sort; flag the odd | `ai` | real SDSS galaxy cutouts sort themselves into classes; one odd one is flagged: Hanny's Voorwerp, found by a volunteer | ANOMALY | DATA SDSS + IMAGE HST (download 15) |
| 60 | 4:45.9 | bias; wrong but sure | `ai` | a classifier trained on bright galaxies misses faint ones; a confident wrong answer | BIAS · HALLUCINATION | SCHEMATIC |
| 61 | 4:50.4 | check the source, rerun the code | `ai` | a terminal: sources checked, the run repeated, the same result | REPRODUCIBLE | SCHEMATIC |
| 62–63 | 4:55.4 | final chorus (A major) | `finale` | one camera flight back through the worlds (Sun, Pillars, Milky Way, galaxies, the black hole, the CMB) | HOW DO YOU KNOW? | the scenes' own states |
| 64 | 5:04.3 | 95 % unknown | `finale` | the pie again; the dark parts glow with "?" | 95 % | DATA Planck 2018 |
| 65 | 5:08.9 | questions yours to own | `finale` | AI clip B: students under a night sky | YOUR TURN | AI clip |
| 66–67 | 5:13.8 | look up … starts again tonight | `finale` → `outro` | the same horizon and sky as line 0, today, with a small telescope; all 12 dots lit; title, credits | READ THE LIGHT | MODEL; AI clip C |

## 4. The 2D ↔ 3D turns (on sung words)

1. "blue as **ice**": Planck curves (2D) → the colours fly onto Betelgeuse and Rigel in 3D Orion.
2. "a point of light becomes a **star**": a point with an error bar (2D) → a ray-traced 3D star.
3. "OBAFGKM": 3D stars fly onto the Gaia HR diagram (REUSE HtL `hrd`, 3D → 2D).
4. "black holes **collide**": the GW150914 chirp (2D) → the rippling sheet (3D).
5. "space that's **stretching** me": Hubble's plot (2D) → the expanding 3D grid.
6. "**microwaves** now, cold": the packet (3D) → lands on the flat Planck map (2D).
7. "the **rocks** and air": the habitable-zone band (2D) → 3D orbits of Venus, Earth and Mars.

## 5. AI clips (world B)

AI carries people and feeling only; never a number or a label. Pinned to the MV's own first and last frames.

| clip | where | content |
|---|---|---|
| A | line 0 | an ancient sky-watcher on a mud-brick roof at dusk, marking the Moon on a clay tablet |
| B | line 65 | three high-school students on a field at night, one points up |
| C | line 66 | one student's eye at a small telescope eyepiece; the light arrives |

Budget: to be set by the user. Hold the Line paid $11.59 for 8 clips (about $1.45 each), so 3 clips ≈ $4.50,
with one retry each ≈ $9.

## 6. Data and images

**Already on disk in earlier projects (copy, no download):** Gaia DR3 bright stars and HRD (HtL `assets/`), M67,
JWST Ring Nebula (HtL), M101, Earth textures, Gaia all-sky colour map, Gaia halo 6D, SPARC, Eilers+2019, M51, M74,
NGC 1300, M31, Antennae (TTA `assets/real/`), the 3D Milky Way volume (TTA `assets/sim/mw_dgdp/`), city map (HtL).

**New downloads** (each into its own folder under `assets/real/`, user agent `mv-renderer/1.0`, ID checked on the
source page, opened and looked at, SHA-256 in `assets/real/MANIFEST.md`):

| # | what | source | licence | size (approx.) |
|---|---|---|---|---|
| 1 | Pillars of Creation, Hubble visible + Webb NIRCam (same field) | esahubble.org `heic1501a`; esawebb.org `weic2216a` | CC BY 4.0 | 2 × 10–25 MB |
| 2 | solar flux atlas with Fraunhofer lines | Kurucz 2005 solar irradiance (kurucz.harvard.edu) | free with credit | 5–20 MB |
| 3 | EHT image of Sgr A* | eso.org `eso2208a` | CC BY 4.0 | 2–5 MB |
| 4 | S-star orbital elements | Gillessen et al. 2017, ApJ 837, 30, Table 3 (arXiv source) | scientific data | < 1 MB |
| 5 | GW150914 strain (H1, L1) and NR template | gwosc.org | CC BY 4.0 | 2–5 MB |
| 6 | Webb's first deep field (SMACS 0723 lensing) | esawebb.org (ID to check on the page) | CC BY 4.0 | 10–25 MB |
| 7 | Pantheon+ SN Ia distances | github.com/PantheonPlusSH0ES/DataRelease | public | ~1 MB |
| 8 | Planck 2018 CMB map image | esa.int / Planck Legacy Archive (SMICA) | ESA, credit | 5–10 MB |
| 10 | HI4PI all-sky HI column density | CDS J/A+A/594/A116 (HEALPix FITS) | CC BY 4.0 | ~100 MB |
| 11 | confirmed exoplanets (PSCompPars) | NASA Exoplanet Archive TAP | public | ~3 MB |
| 12 | WASP-39 b: TESS light curve; JWST ERS NIRSpec spectrum | MAST; Rustamkulov et al. 2023 data (Zenodo) | public / CC BY | ~5 MB |
| 13 | Venus Magellan topography; Mars Viking colour mosaic; Jezero delta | USGS Astrogeology; NASA/JPL | public domain | 3 × 10–30 MB |
| 14 | plate boundaries PB2002 | Bird 2003 (GeoJSON, github.com/fraxen/tectonicplates) | ODC-BY | ~1 MB |
| 15 | SDSS galaxy colours (~50k) + ~200 cutouts; Hanny's Voorwerp (HST) | SkyServer SQL/ImgCutout; esahubble.org (ID to check) | public / CC BY 4.0 | ~10 MB |
| 16 | black-hole masses vs bulge masses | Kormendy & Ho 2013, ARA&A 51, 511, Tables (arXiv source) | scientific data | < 1 MB |
| 17 | Rubin Observatory first-look image | noirlab.edu (ID to check on the page) | CC BY 4.0 | 10–50 MB |
| 18 | an elliptical (M87 or NGC 4472) and an irregular (NGC 1427A or NGC 4449) | esahubble.org (IDs to check) | CC BY 4.0 | 2 × 5 MB |

Total about 250–400 MB. (Number 9, Hubble's 1929 table, is typed from the paper: PNAS 15, 168, public domain.)

## 7. Reuse map

| from | scenes and helpers |
|---|---|
| HtL | `_world` (camera, ray-traced star, clock), `_boom`, `_roche`, `_disk`, `_earth`, `cloud`, `protostar`, `observe`, `hydro`, `fusion`, `neutrino`, `hrd`, `giant`, `heavy`, `collapse`, `compact`, `binary`, `typeia`, `elements` |
| TTA | `_galaxy`, `_volume`, `_physics` (`sunRosette`), `_sky`, `_image`, `_words`, `horizon` (SPARC) |

Reused scenes are re-cut to this song's lines and get this MV's two overlays (syllabus bar, light clock).
Each must still pass the self-review list in the skill (recognisable, the lyric shown literally).

## 8. Open questions for the user

1. The downloads in §6: all, or a subset?
2. AI clips: yes or no, and the budget.
3. The protagonist as one packet of light, the syllabus bar and the light clock: keep?
