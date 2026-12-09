"""Download the real images and data for Read the Light (docs/DESIGN.md section 6), one folder each.

  python tools/fetch_assets.py            (skips files already present)

Every ID was checked on its source page on 2026-12-06 (page title in PAGE). Writes assets/real/MANIFEST.md with
size and SHA-256. Generic user agent, no personal details.
"""
import hashlib
import os
import urllib.parse
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "real")
UA = {"User-Agent": "mv-renderer/1.0"}
EH, EW = "https://esahubble.org/media/archives/images/large/", "https://esawebb.org/media/archives/images/large/"
SDSS_SQL = ("select top 30000 p.objid, p.ra, p.dec, p.modelMag_u, p.modelMag_g, p.modelMag_r, p.extinction_u, "
            "p.extinction_r, p.petroR50_r, p.fracDeV_r, s.z from Galaxy p join SpecObj s on s.bestobjid = p.objid "
            "where s.class = 'GALAXY' and s.zWarning = 0 and s.z between 0.02 and 0.08 and p.modelMag_r < 17.77")
EXO_SQL = ("select pl_name,hostname,pl_orbper,pl_bmasse,pl_rade,pl_eqt,discoverymethod,disc_year,sy_dist "
           "from pscomppars")

# (folder, file, url, page checked, credit / licence)
ITEMS = [
    ("pillars", "heic1501a.jpg", EH + "heic1501a.jpg", "New view of the Pillars of Creation — visible",
     "NASA, ESA/Hubble and the Hubble Heritage Team; CC BY 4.0"),
    ("pillars", "weic2216a.jpg", EW + "weic2216a.jpg", "Webb ... Pillars of Creation (Cropped)",
     "NASA, ESA, CSA, STScI; J. DePasquale, A. Koekemoer, A. Pagan (STScI); CC BY 4.0"),
    ("pillars", "weic2216d.jpg", EW + "weic2216d.jpg", "Hubble and Webb Showcase the Pillars of Creation (Side by Side)",
     "NASA, ESA, CSA, STScI; Hubble Heritage Project; CC BY 4.0"),
    ("eht", "eso2208-eht-mwa.jpg", "https://www.eso.org/public/archives/images/large/eso2208-eht-mwa.jpg",
     "First image of our black hole | ESO", "EHT Collaboration; CC BY 4.0"),
    ("deepfield", "weic2209a.jpg", EW + "weic2209a.jpg", "Webb's First Deep Field (NIRCam Image)",
     "NASA, ESA, CSA, STScI; CC BY 4.0"),
    ("voorwerp", "heic1102a.jpg", EH + "heic1102a.jpg", "Hubble snaps image of space oddity (Hanny's Voorwerp, IC 2497)",
     "NASA, ESA, W. Keel (University of Alabama) and the Galaxy Zoo Team; CC BY 4.0"),
    ("m87", "heic2411b.jpg", EH + "heic2411b.jpg", "M87 (Hubble image of the giant galaxy M87)",
     "NASA, ESA, STScI; CC BY 4.0 (check credit line on the page before release)"),
    ("ngc4449", "heic0711a.jpg", EH + "heic0711a.jpg", "Stellar fireworks are ablaze in galaxy NGC 4449",
     "NASA, ESA, A. Aloisi (STScI/ESA) and the Hubble Heritage Team; CC BY 4.0"),
    ("rubin", "noirlab2521a.jpg", "https://storage.noirlab.edu/media/archives/images/publicationjpg/noirlab2521a.jpg",
     "The Cosmic Treasure Chest (Virgo Cluster, Rubin First Look)", "NSF–DOE Vera C. Rubin Observatory; CC BY 4.0"),
    ("hi4pi", "vlrg_HI4PI_image.png", "https://lambda.gsfc.nasa.gov/product/foreground/fg_images/vlrg_HI4PI_image.png",
     "LAMBDA foreground images: HI4PI N(HI) map, log 1e19–2e22 cm^-2",
     "HI4PI Collaboration, Ben Bekhti et al. 2016, A&A 594, A116; image NASA LAMBDA"),
    ("planck", "planck_cmb_2018.jpg",
     "https://media.esa.int/legacy/web/images/esa_multimedia/images/2018/07/planck_s_view_of_the_cosmic_microwave_background/17601794-1-eng-GB/Planck_s_view_of_the_cosmic_microwave_background.jpg",
     "Planck's view of the cosmic microwave background (ESA, 2018)", "ESA and the Planck Collaboration"),
    ("jezero", "PIA23239.jpg",
     "https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia23/pia23239/PIA23239.jpg",
     "Jezero Crater, Mars 2020's Landing Site", "NASA/JPL-Caltech/MSSS/JHU-APL; public domain"),
    ("planets", "8k_mars.jpg", "https://www.solarsystemscope.com/textures/download/8k_mars.jpg",
     "Solar System Scope textures", "Solar System Scope (INOVE), from NASA data; CC BY 4.0"),
    ("planets", "8k_venus_surface.jpg", "https://www.solarsystemscope.com/textures/download/8k_venus_surface.jpg",
     "Solar System Scope textures", "Solar System Scope (INOVE), from NASA Magellan data; CC BY 4.0"),
    ("planets", "4k_venus_atmosphere.jpg", "https://www.solarsystemscope.com/textures/download/4k_venus_atmosphere.jpg",
     "Solar System Scope textures", "Solar System Scope (INOVE), from NASA data; CC BY 4.0"),
    ("solar", "solarfluxintwl.asc", "http://kurucz.harvard.edu/sun/fluxatlas2005/solarfluxintwl.asc",
     "kurucz.harvard.edu/sun/fluxatlas2005", "R. L. Kurucz 2005, solar flux atlas (Kurucz et al. 1984 FTS); free with credit"),
    *[("gw150914", f, "https://gwosc.org/s/events/GW150914/P150914/" + f, "GWOSC GW150914 discovery paper Fig. 1 data",
       "LIGO Scientific and Virgo Collaborations, Abbott et al. 2016, PRL 116, 061102; GWOSC, CC BY 4.0")
      for f in ("fig1-observed-H.txt", "fig1-observed-L.txt", "fig1-waveform-H.txt", "fig1-waveform-L.txt")],
    ("pantheon", "Pantheon+SH0ES.dat",
     "https://raw.githubusercontent.com/PantheonPlusSH0ES/DataRelease/main/Pantheon%2B_Data/4_DISTANCES_AND_COVAR/Pantheon%2BSH0ES.dat",
     "github.com/PantheonPlusSH0ES/DataRelease", "Scolnic et al. 2022, ApJ 938, 113; Brout et al. 2022"),
    ("exoplanets", "pscomppars.csv",
     "https://exoplanetarchive.ipac.caltech.edu/TAP/sync?" + urllib.parse.urlencode({"query": EXO_SQL, "format": "csv"}),
     "NASA Exoplanet Archive PSCompPars (TAP)", "NASA Exoplanet Archive, NExScI/Caltech-IPAC; public"),
    ("wasp39", "JWST_ERS_1st_LOOK_PAPER_DATA.zip",
     "https://zenodo.org/records/6959427/files/JWST_ERS_1st_LOOK_PAPER_DATA.zip?download=1",
     "Zenodo 6959427: data from 'Identification of carbon dioxide in an exoplanet atmosphere'",
     "JWST Transiting Exoplanet Community ERS Team 2023, Nature 614, 649; CC BY 4.0"),
    ("sstars", "arXiv-1611.09144.tar.gz", "https://arxiv.org/e-print/1611.09144",
     "An Update on Monitoring Stellar Orbits in the Galactic Center", "Gillessen et al. 2017, ApJ 837, 30 (table data)"),
    ("kormendy_ho", "arXiv-1304.7762.tar.gz", "https://arxiv.org/e-print/1304.7762",
     "Coevolution (Or Not) of Supermassive Black Holes and Host Galaxies", "Kormendy & Ho 2013, ARA&A 51, 511 (table data)"),
    ("wasp39", "1_light_curves.nc", "https://zenodo.org/records/7866690/files/1_light_curves.nc?download=1",
     "Zenodo 7866690: products for 'Detection of carbon monoxide's 4.6 micron fundamental band ... WASP-39b'",
     "Grant et al. 2023 (JWST ERS); CC BY 4.0"),
    ("plates", "PB2002_boundaries.json",
     "https://raw.githubusercontent.com/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json",
     "github.com/fraxen/tectonicplates", "Bird 2003, G3 4, 1027 (PB2002); GeoJSON by H. Ahlenius; ODC-BY"),
    ("sdss", "galaxies_z002_008.csv",
     "https://skyserver.sdss.org/dr18/SkyServerWS/SearchTools/SqlSearch?" + urllib.parse.urlencode(
         {"cmd": SDSS_SQL, "format": "csv"}),
     "SDSS DR18 SkyServer SQL", "SDSS (Almeida et al. 2023, ApJS 267, 44); public"),
]


def sha256(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def main():
    rows = []
    for folder, name, url, page, credit in ITEMS:
        d = os.path.join(ROOT, folder)
        os.makedirs(d, exist_ok=True)
        p = os.path.join(d, name)
        if not os.path.exists(p) or os.path.getsize(p) == 0:
            print("get", folder, name, flush=True)
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r, \
                        open(p + ".part", "wb") as f:
                    while b := r.read(1 << 20):
                        f.write(b)
                os.replace(p + ".part", p)
            except Exception as e:   # one failure does not stop the rest
                print("  FAILED", e)
                continue
        rows.append(f"| {folder}/{name} | {os.path.getsize(p):,} | `{sha256(p)[:16]}` | {page} | {credit} |")
    with open(os.path.join(ROOT, "MANIFEST.md"), "w", encoding="utf-8") as f:
        f.write("# Downloaded assets (tools/fetch_assets.py, 2026-12-06)\n\nSHA-256 shown to 16 hex digits. "
                "'Looked at' notes are added by hand below the table.\n\n| file | bytes | sha256 | page checked | credit / licence |\n"
                "|---|---|---|---|---|\n" + "\n".join(rows) + "\n")
    print(len(rows), "of", len(ITEMS), "present")


if __name__ == "__main__":
    main()
