# Read the Light — credits, data and licences

Images and data downloaded for this MV: `assets/real/MANIFEST.md` (source page, credit, licence, SHA-256).

| Used in | Source | Licence |
|---|---|---|
| engine | mexicat/pdoom-video, via Hold the Line and Twenty Times Around (`LICENSE-pdoom-engine`) | MIT |
| fonts | Archivo, Cormorant Garamond, IBM Plex Mono, Hershey stroke fonts | SIL OFL |
| intro, sky, scale, spectrum, lines, parallax: the sky | ESO/S. Brunier 360° Milky Way panorama (`eso0932a`) | CC BY 4.0 |
| scale, parallax, blackhole, planets, giant: Earth | NASA Blue Marble Next Generation, Dec 2004 (Reto Stöckli, NASA GSFC; `assets/real/tta/nasa_blue_marble`, 4096 px); clouds from the three.js examples (`earth_clouds_1024.png`) | public domain / MIT |
| spectrum: Orion | star positions J2000 from SIMBAD; Betelgeuse 3,600 K (Levesque & Massey 2020), Rigel 12,100 K (Przybilla et al. 2006) | — |
| lines: solar spectrum | R. L. Kurucz 2005, Kitt Peak solar flux atlas | free with credit |
| parallax: 61 Cygni | Bessel 1838; Gaia DR3 parallax (ESA/Gaia/DPAC) | CC BY-SA 3.0 IGO |
| parallax: the mirror | an 8.2 m paraboloid (VLT unit telescopes and Subaru are 8.2 m) reflecting the ESO panorama; the telescope round it built here in Blender (`tools/blender/make_models.py`, Subaru-like prime focus), drawn to these proportions, not a survey of a real telescope | CC BY 4.0 (sky) / ours |
| pillars: Webb (3D) | built here in Blender (`tools/blender/make_models.py`) to NASA/STScI published sizes (segments, primary, secondary, sunshield); details simplified; not to scale against the pillars | ours |
| cloud: the cloud | ray-marched model after Hold the Line; T ≈ 10 K (Bergin & Tafalla 2007); cluster share (Lada & Lada 2003); masses from the Kroupa (2001) IMF | — |
| pillars: Hubble view | NASA, ESA/Hubble and the Hubble Heritage Team (`heic1501`, Hubble half of `weic2216d`) | CC BY 4.0 |
| pillars: Webb view | NASA, ESA, CSA, STScI; J. DePasquale, A. Koekemoer, A. Pagan (STScI) (`weic2216`), registered onto Hubble | CC BY 4.0 |
| pillars: protostar | illustration (Hold the Line's disc and jets) | — |
| star: the Sun | cut-away model (zones: Christensen-Dalsgaard et al. 1991; Bahcall et al. 2005); random walk time Mitalas & Sills 1992 | — |
| star · convection and fusion | Rayleigh–Bénard box simulation (`tools/sim_convection.py`) and schematic pp-I reaction sequence (`_ppchain.ts`), both made for the animation | ours |
| hrd | Gaia DR3 stars within 100 pc (ESA/Gaia/DPAC, via Hold the Line) | CC BY-SA 3.0 IGO |
| hook: measurements | simulated (60 draws, σ = 300 K), labelled MODEL | — |
| giant: Ring Nebula | ESA/Webb, NASA, CSA (weic2320), via Hold the Line | CC BY 4.0 |
| heavy, blackhole: Manhattan | OpenStreetMap contributors (via Hold the Line) | ODbL |
| heavy: the pulsar · blackhole: the lens | ray-traced pulsar shader from Hold the Line (`_compact.ts`); the 1 M☉ hole bends the sky and city with a screen-space point-lens map (illustration; shadow 2.6 rₛ, Bardeen 1973) | — |
| elements | origins after Johnson 2019 (Science 363, 474); body composition ICRP reference man | — |
| galaxy | Milky Way volume and image via Twenty Times Around (R. Hurt / NASA-JPL; dgdp deprojection); Gaia all-sky map (ESA/Gaia/DPAC); HI4PI Collaboration 2016 | CC BY-SA 3.0 IGO / as published |
| galaxies | M87 (ESA/Hubble heic2411), NGC 4449 (heic0711), M74 (ESA/Webb); SDSS; Kormendy & Ho 2013 Table 2 | CC BY 4.0 / SDSS terms |
| blackhole | Gillessen et al. 2017 (S-star orbits); EHT Collaboration 2022 / ESO eso2208 (Sgr A*); radio dishes at the 2017 EHT sites built here in Blender (`tools/blender/make_models.py`), not to scale | CC BY 4.0 / ours |
| hook2 | Miller-Jones et al. 2021 (Cygnus X-1); LIGO GW150914 Fig. 1 (Abbott et al. 2016, GWOSC); ray-traced hole and disc after Hold the Line ("The Tidal Radius" Gargantua model), illustration, not to scale | CC BY 4.0 (LIGO data) |
| hook2 · gas and jets | Procedural illustration of the Cygnus X-1 system (`_cygnus.ts`). The stream, disc and jets depict a possible geometry. | ours |
| dark | Eilers et al. 2019; Webb's First Deep Field (ESA/Webb weic2209); Pantheon+ (Scolnic et al. 2022, Brout et al. 2022); Planck 2018 | CC BY 4.0 |
| cosmo | Pantheon+; Planck 2018 CMB map (ESA and the Planck Collaboration) | ESA terms |
| exo | JWST ERS WASP-39 b (Nature 614, 649; Zenodo); NASA Exoplanet Archive pscomppars (2026-12-06) | CC BY 4.0 / NASA |
| exo · models | Procedural atmospheres for WASP-39 b and K2-18 b, and ball-and-stick sketches of CH₄ and dimethyl sulfide. Colours and sizes are illustrative. | ours |
| planets | Solar System Scope maps (from NASA data); Jezero PIA23239 (NASA/JPL-Caltech/MSSS/JHU-APL); PB2002 (Bird 2003); Kopparapu et al. 2013 | CC BY 4.0 / NASA |
| ai | Rubin Observatory noirlab2521 (NSF–DOE Vera C. Rubin Observatory), also cut into 74 galaxy thumbnails sorted by their colour in the image (`tools/rubin_cutouts.py` → `assets/sim/rubin_gal.png`); Hanny's Voorwerp heic1102 (NASA, ESA, W. Keel, Galaxy Zoo) | CC BY 4.0 |
| ai: the observatory (3D) | built here in Blender (`tools/blender/make_models.py`) from NSF–DOE Rubin Observatory photos used as references only; approximate | ours |
| finale | the course's own images (Pillars, Ring Nebula, Gaia sky, M74, M87, Sgr A*, Webb deep field, Planck CMB, Jezero, Rubin), credits as above | as above |
| clock values | see `app/src/course.ts` header | — |
| `?demo=line` | invented shapes, no data: a curve, an orbit and points that show the overlay and the camera | ours |
| `sim/` | our own gas code: finite volume, HLLC, second order, on WebGPU; checked with the shock tube of Sod (1978) | MIT |
