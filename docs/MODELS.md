# Reusing the astronomy models

[The viewer](../app/src/models.ts) shows the complete draw sequence in a scene without the song.
The five GLBs use metres, with +Y up. The viewer and the MV share the same model classes.
Camera framing and post-processing differ.

## Instruments

Import `Model`, `PbrModel` and `dishAim` from `app/src/scenes/_model.ts`. Keep `Model` for multiple
copies, per-instance colours and outlines. Use `PbrModel` for a single instrument with its authored
metalness, roughness, normals and baked vertex occlusion. Create models once, await their `ready`
promises in setup, then draw in the linear HDR pass with `renderer.autoClear = false`.
Clear depth once before a group of parts that need to occlude one another.

| Instrument | Example | Placement and lighting |
|---|---|---|
| 8.2 m optical telescope | `parallax.ts` | `new Telescope8m(at, sky)` from `_telescope.ts` places the mirror vertex at `at`. The GLB is the open cell and structure. The separate paraboloid focuses at +6.5 m. Pass a `MilkyWay` and draw it first for sky reflections, or omit it for the studio view. |
| JWST | `pillars.ts` | The origin is at the sunshield centre. The telescope faces −Z. A yaw of π turns the primary toward a camera on +Z. |
| 12 m radio dish | `blackhole.ts` | Draw `dish_base` and `dish_el` at the same point, scale, orientation and yaw. Apply tilt only to `dish_el`. |
| Rubin Observatory | `ai.ts` | The origin is at the base of the dome. Include the annex and terrain in the shadow camera. |

The optional second argument to `PbrModel(url, radius)` sets a shadow radius in **world units**.
Use a positive radius when the pose, scale and light direction stay fixed. The first draw caches the
shadow. Omit the radius for tracking models. Set `key` to the direction toward the light, `fill` to
the environment intensity and `I` to the overall intensity.

```ts
const { orient, yaw, tilt } = dishAim(up, targetDirection);
const pose = { at, orient, yaw, s: scale, key: p3(1, 0.3, 1), fill: 0.36 };
base.draw(renderer, out, view, pose);
reflector.draw(renderer, out, view, { ...pose, tilt, pivotY: 7 });
```

`dishAim` expects two world-space directions. It limits elevation to at least 8° for the illustration.
The PBR pivot is in model metres before scaling. The older instanced `Model` applies its pivot after scaling.

## Procedural scenes

| Subject | Shared modules in `app/src/scenes/` | Worked example |
|---|---|---|
| Dispersion and molecular clouds | `_prism.ts`, `_cloud.ts` | `intro.ts` renders the background to a separate texture. `cloud.ts` sets the collapse and embedded lights. |
| Stars, jets and protostellar discs | `_world.ts`, `_disk.ts` | `star.ts`, `pillars.ts` |
| Solar convection and fusion | `_convection.ts`, `_ppchain.ts` | `star.ts` drives the block with a phase from 0 to 1 and sets reaction times separately. |
| Pulsars, black holes and binary accretion | `_compact.ts`, `_cygnus.ts` | `heavy.ts`, `blackhole.ts`, `hook2.ts` |
| Milky Way | `_galaxy.ts` | `galaxy.ts` combines the included volume with the separately supplied face-on map. |
| Earth, Venus and Mars | `_earth.ts`, `_planet.ts` | `planets.ts` pins a patch to Mars. `blackhole.ts` attaches dishes to Earth. |
| Exoplanets and molecules | `_exoplanet.ts`, `_molecules.ts` | `exo.ts` combines a 3D atmosphere with projected ball-and-stick diagrams. |

For fixed geographic markers, draw Earth with `{ tilt: 0 }` and use
`lonLat(centre, radius, longitudeDeg, latitudeDeg, earthSpin(t))` with the same time as the globe.
Spin is measured in turns. A tilted globe also needs its markers rotated about the centre.

The model viewer uses only the GLBs. The full scenes use external sky panoramas, planetary maps
and observational images listed in [README](../README.md#status-files-the-example-still-needs)
and [CREDITS](CREDITS.md). The convection block uses three texture atlases and a trace file from
a Boussinesq box simulation. The colours, time scale and solar cutaway are for teaching.

## Rebuild and check

From the kit root, with Blender on PATH and Python with NumPy, SciPy, Pillow and Matplotlib installed,
the following commands regenerate the bundled assets in place.

```powershell
blender -b --factory-startup --python-exit-code 1 --python tools/blender/make_models.py -- .
python tools/sim_convection.py
cd app
bunx tsc --noEmit -p .
bunx tsc --noEmit -p tsconfig.scripts.json
bun test
bunx vite build
bun scripts/export-models.ts
```

Append `telescope`, `jwst`, `dish` or `rubin` after the final dot of the Blender command to rebuild one instrument.
Check `out/wip/check_convection.png` and rotate each model in `out/observatories.html` after rebuilding.
