# Traps that came back (from "Twenty Times Around", the galactic-dynamics MV)

Most of these are engine-level or tool-level and will come back in a new MV. Cluster-specific traps were removed.

## T1: Hardcoded repo path in copied song shell scripts
- **Symptom:** Running `song/run_separate.sh` or `song/use_suno.sh` would `cd /mnt/f/galactic-dynamics-mv` instead of `/mnt/f/galactic-dynamics-mv-gemini`.
- **Fix:** Replaced with dynamic script root `ROOT="$(cd "$(dirname "$0")/.." && pwd)"`.

## T2: PowerShell quoting and CRLF when invoking WSL
- **Symptom:** Multiline args or inner double quotes in `wsl bash -c` are mangled by PowerShell; piping strings via `| wsl bash -s` appends trailing `\r\n` onto the final command's argument.
- **Fix:** Strip `\r` AND end every piped WSL script with a `# end` comment line (or run a saved LF script file).

## T3: `post.fade` polarity in `pdoom-video` engine
- **Symptom:** Returning `fade: 1` from `outro.ts` rendered the entire outro solid black.
- **Cause:** In `app/src/engine/post.ts`, `fade` is fade-to-black (`0` = visible, `1` = black), NOT opacity.
- **Fix:** Use `fade: prog(t, end - 2.4, end)` (`0 -> 1` at the end).

## T4: Single-stroke Hershey fonts lack Greek Unicode glyphs
- **Symptom:** `WriteWord('Q = σ κ / 3.36 G Σ', 'serif')` dropped `σ`, `κ`, `Σ` completely.
- **Fix:** Use Canvas2D animated clip-wipe with `Cormorant Garamond` (`F.serif(500, true)`), which includes full Greek math glyphs.

## T5: Wikimedia Commons text search false positives
- **Symptom:** Generic text search returned non-portraits (e.g., Vera Rubin Observatory, a Shiva temple spire for "Chandrasekhar", an album cover for "Ostriker").
- **Fix:** Query exact `Category:` pages on Wikimedia Commons AND visually inspect every downloaded portrait in a montage (`out/wip/portraits/sheet.jpg`) before use.

## T6: `render.ts` private auto-spawned Vite timeout under back-to-back calls
- **Symptom:** Consecutive `bun scripts/render.ts stills` calls without `--url` occasionally hit `ERR_CONNECTION_REFUSED` when Vite took > 10 s to bind.
- **Fix:** Start one persistent no-HMR Vite server (`PDOOM_NO_HMR=1 bunx vite --port 5193 --strictPort`) and pass `--url http://localhost:5193`.
- **Real cause, found 2026-12-23:** `render.ts` started Vite through `bunx` and killed only `bunx`. Vite 8 stayed alive and its lock ("Found another Vite dev process for this project") stopped the next one. `render.ts` now starts Vite directly, stops it at the end, and says so when it cannot start.

## T7: Prograde tidal tails for clockwise Milky Way disc
- **Symptom:** Positive $L_z$ encounter against a clockwise-rotating disc (NGP up) is retrograde and produces weak tails.
- **Fix:** Ensure encounter angular momentum $\mathbf{r}_{\text{sep}} \times \mathbf{v}_{\text{rel}}$ points along $-z$ (clockwise) to resonate prograde with disc stars.

## T10: `ssh` inside piped `bash` consumes stdin; PowerShell strips inner quotes in `wsl bash -c`
- **Symptom:** Piping a script containing `ssh` into `bash` causes `ssh` to swallow all remaining script lines; passing double quotes inside `wsl bash -c '...'` from PowerShell 5.1 strips them.
- **Fix:** Always pass `ssh -n` when non-interactive, and invoke saved LF `.sh` helper scripts directly via `wsl bash /mnt/<drive>/...`.

## T11: `THREE.AdditiveBlending` uses `(SRC_ALPHA, ONE)`, erasing multi-channel RGBA16F splats
- **Symptom:** Multi-channel SPH splat modes in `_density.ts` (`Mode 2/3/4/5` and outer disc `R > 4.5 kpc` of `Mode 0/1`) rendered completely invisible when `outC.a = 0.0`.
- **Cause:** `THREE.AdditiveBlending` sets `gl.blendFunc(gl.SRC_ALPHA, gl.ONE)`, multiplying `fragColor.rgb` by `fragColor.a` before accumulation.
- **Fix:** Use `blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor` AND set `outC.a = 1.0`, with physical 2D SPH kernel weight `invArea = 1.0 / (vH * vH + 0.06)` so pixel sum `S` directly equals projected surface density $\Sigma$ ($\text{particles}/\text{kpc}^2$).

## T12: `VolumeCloud` `pow(10, logR)` unit overflow for physical mass-density volumes
- **Symptom:** Rendering AGAMA `halo_vol.bin` (voxel values in $\log_{10}(M_\odot/\text{kpc}^3) \in [5, 9]$) via `pow(10.0, logR)` caused `hook1.ts` to saturate solid pure white.
- **Fix:** For `mode: 2` (AGAMA halo) and `mode: 0` (Shen+10 optical→K-band peanut/X bulge), use unit-normalized voxel `q ∈ [0, 1]` directly (`pow(q, 2.5)` / `pow(qn, 2.35)`) instead of raw physical mass-density powers.

## T13: `gaia_6d.json` grid indexing `[ix][iy]` and normalized `snail_vphi ∈ [-1, 1]`
- **Symptom:** `bakeGaiaSnailCanvas` rendered a flat gray oval because it indexed `[iy][ix]` (transposed) and divided `snail_vphi` by `9.5` even though `snail_vphi` is already pre-normalized to `[-1, +1]`.
- **Fix:** Index both `uv_grid` and `snail_vphi` as `[ix][iy]` with `nx = G.length, ny = G[0].length`, and map `dv = clamp(V[ix][iy], -1, 1)` directly.

## T14: PowerShell splits unquoted comma-separated `--t` values
- **Symptom:** Running `bun scripts/render.ts stills --t 4.0,15.5,...` in PowerShell without quotes passed separate tokens and wrote `f_0000NaN.png`.
- **Fix:** Always quote comma-separated `--t` arguments in PowerShell: `--t "4.0,15.5,..."`.

## T15: Unverified ESA/Webb ID guesses silently downloaded wrong celestial objects
- **Symptom:** `assets/real/m51/m51_jwst.jpg` (`weic2321b`) turned out to be K2-18 b exoplanet artwork, and `assets/real/m74/m74_jwst.jpg` (`weic2212a`) turned out to be the Tarantula Nebula (30 Doradus), causing false labels in `spirals.ts`, `hook2.ts`, and `docs/CREDITS.md`.
- **Cause:** ESA/Webb `weic` vs `potm` IDs were not verified on `esawebb.org` or visually inspected via `read_file` after download (real JWST M51 = `potm2308a`; real JWST M74 = `potm2208a`).
- **Fix:** Always verify official observatory IDs on the source page, visually inspect every downloaded image with `read_file`, and lock verified SHA-256 hashes in an automated asset-integrity test.

## T16: `bar_phi` mod-$\pi$ branch cuts and coarse `dt = 0.042 Gyr` cause bar twitching
- **Symptom:** In `bar_sgr.ts`, the "horizontal locked" bar jerked/whipped backwards repeatedly and tilted ~30° at `2:42.0`, while inner disc stars breathed in/out.
- **Cause:** `mw_bar.bin` (`dt = 0.042 Gyr`) rotates the bar ~73°/snapshot (inner disc ~150°/snapshot); `bar_phi` wraps in $[-\pi/2, +\pi/2]$ with 86 discontinuous jumps that `interpSeries` linearly interpolated backwards (`yaw = -phiBar` whips ~107°), and Hermite chord interpolation shrinks rotating star orbits mid-step.
- **Fix:** Dump high-cadence (`dt = 0.004 Gyr`) 2D surface-density maps $\Sigma(x, y, t)$ on a cluster, compute $m=2$ phase in `1–3 kpc`, unwrap $2\phi_{\text{bar}}$ before halving, pre-rotate every frame offline by $-\phi_{\text{bar}}(t)$, and derive $\Omega_p(t)$ via Savitzky-Golay differentiation.

## T17: `renderer.clearDepth()` in `_earth.ts` breaks solar occlusion
- **Symptom:** In `genesis.ts` (`0:51–0:59`), Earth always drew on top of the Sun even when passing behind the solar disc, making orbital depth unreadable.
- **Cause:** `_earth.ts` called `renderer.clearDepth()` unconditionally before rendering Earth, and the Sun was drawn in `sky()` pass without depth occlusion against Earth.
- **Fix:** Remove unconditional overlay draw when Earth is behind the Sun (check camera-space depth + projected angular separation against solar disc radius) and render front-bright / back-dim orbital ellipse at explicit `60.2°` ecliptic tilt.

## T18: Screen-space 9-tap blur `(s - sb)/sb` on 32k SPH particles produces Poisson foam
- **Symptom:** `spirals.ts` (`1:43–2:02`) rendered blue-yellow Voronoi-like noise foam instead of coherent spiral arms.
- **Cause:** `k=32` kNN on 32k particles has ~18% Poisson noise while real transient spiral amplitude is only 5–15%; subtracting a 9-tap screen blur acts as a bandpass filter on particle shot noise rather than dividing by the true azimuthal average $\Sigma_0(R)$.
- **Fix:** Compute exact azimuthally-averaged $\Delta\Sigma(x, y, t)/\Sigma_0(R, t)$ directly from full `400k–1M` particles on a cluster (`512²`/`1024²` float16 grids, `dt = 0.004 Gyr`, 150 pc Gaussian smooth) and play via a 2D texture-plane shader (`_sigmamap.ts`).

- Python heredoc edits: a `\'` inside a Python triple-quoted string becomes a bare `'` in the TS file and breaks the string. Use double-quoted TS strings for text with apostrophes.
- SigmaMap sizes: world width = 2 × half × scale. With half = 16 kpc, scale 0.92 fills the frame and covers text.
- Galaxy mask divides y by the image aspect; landscape images need the texture-edge feather (now in `_galaxy.ts`).

## T19: `ly.get(text)` returns the FIRST line that contains the text
- **Symptom:** the finale's "two billion stars" beat started at 296 s instead of 304 s.
- **Cause:** `ly.get('two billion stars')` matched horizon's "Yet Gaia left two billion stars…" (261.8 s).
- **Fix:** use a longer, unique snippet ('two billion stars now call') or `get(text, nth)`.

## T20: Sky-image overlays need the image's own aspect and ellipse
- **Symptom:** Sgr stream dots fell outside the Gaia sky oval.
- **Cause:** the map is Hammer–Aitoff (not Aitoff) and the 3840×2418 image's ellipse fills 0.4654 w × 0.3697 h, not the full frame.
- **Fix:** project with Hammer–Aitoff and the measured ellipse (`bar_sgr.ts`, `tools/process_finale.py`).

## T22: ESA Gaia TAP limits for anonymous jobs
- **Symptom:** results cut at 50,000 rows; jobs aborted at 60 s; SSL EOF / "Remote end closed connection" mid-download.
- **Cause:** default MAXREC 50,000; anonymous execution limit 60 s; dense Galactic-plane chunks are slow.
- **Fix:** pass MAXREC; split by source_id HEALPix (level-12 index = source_id / 2^35; 48 level-1 chunks); retry, then split a failing chunk into its 4 children; append so a run can resume (`tools/gaia_tap.py`, `tools/fetch_gaia_extra.py counts <start>`).

## T23: Bash heredocs can turn backslash-n in Python string literals into real newlines
- **Symptom:** SyntaxError "unterminated string literal" after writing a .py file through a heredoc.
- **Fix:** write such files with the Write/Edit tools, then check with `python -c "import ast; ast.parse(open(p).read())"`.

## T24: A thin volume layer seen at a slant shows its true thickness
- **Symptom:** the 3D Milky Way had vertical "drips" under every bright clump near the rim.
- **Cause:** pixel-scale image detail (and the dust map) spread over 0.1–0.13 kpc and seen at ~30° elevation.
- **Fix:** old light from the image blurred to ~1.5 kpc (mip 7); fine detail in a 50 pc layer; dust map read at ~0.3 kpc (mip 3).

## T25: Edge-on, a transparent disc hides its own bulge
- **Symptom:** the 3D Milky Way's centre was a flat white band edge-on; no bulge, no lane.
- **Cause:** a 38 kpc line of sight through the disc outshines the bulge; the image's own dust lanes give only half the
  real mid-plane extinction; a hard knee flattens everything bright to one level.
- **Fix:** smooth dust disc (~1 mag/kpc at R0), a log knee, exposure from the elevation above the disc, and use dgdp's
  azimuthal-mean profile outside the bar (its m > 0 heights made thick blobs = vertical veils at the bar ends).

## T26: Silent build fails when the audio directory is absent
- **Symptom:** Vite could serve the kit but the production build failed while copying the optional soundtrack.
- **Verified fix:** `app/vite.config.ts` skips the audio copy only when the directory is absent. It still copies the required data and assets. Checked both HTML entry points in a silent build.

## T27: Precision warning on the first reflective model in Edge
- **Observed:** Direct3D reported X4122 for near-zero terms during the first environment bake.
- **Verified scope:** the WebGL program name was Three.js `PMREMGGXConvolution`. Linking succeeded and all four models rendered. The warning remains visible.

# From "Hold the Line", version 2

## T28: Two saved states of a simulation flicker when the values are mixed before they are coloured
- **Symptom:** a violet band swept over the whole explosion between two states.
- **Fix:** colour both states, then mix the colours.

## T29: An angle that grows with the song time must not be multiplied by a ramp
- **Symptom:** two protons turned 35 times in 0.4 s (222 rad × a ramp from 0 to 1).
- **Fix:** take the whole turns off first. `render.ts fast` finds such places.

## T30: A star drawn opaque cannot be faded with its brightness
- **Symptom:** a black disc over the other picture, or a surface that changes in one frame.
- **Fix:** draw the whole new picture into its own target and blend it with `ctx.comp.draw(r, tex, out, { opacity: k, premult: false })`.

## T31: `pow` of a slightly negative number gives an invalid pixel, and the glow pass makes it a white dot
- **Fix:** `pow(max(x, 0.0), k)`. `tools/nan_check.py` finds the dots in stills.

## T32: A thing that moves fast shows as 4 thin copies
- **Cause:** 4 sub-frames in one picture. **Fix:** `--samples motion` (12 where needed); the line in `_over.ts` draws its own blur; better still, let it move slower.

## T33: One sub-frame shows "brush hair" in ray-marched gas
- **Cause:** the ordered dither of the ray march. It is gone with 3 or more sub-frames: judge gas with `SAMPLES=4 tools/still.sh …`.

## T34: A gas run with an inflow needs a limit on the time step
- **Symptom:** nonsense at the start: before the gas arrives the code sees only still gas and takes far too long steps.
- **Fix:** `dtmax` in the setup (`roche`, `jet`).

## T35: Two density laws that meet must use the same formula there
- **Symptom:** a visible step at the point L1 between the giant's air and the stream.
- **Fix:** exp(-(Φ-Φ₁)/c²) on both sides, blended in the logarithm.
