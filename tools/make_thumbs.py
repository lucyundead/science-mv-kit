"""Downsized copies (longest side <= 2400 px, JPEG q90) of the big images drawn every frame -> assets/real/thumbs/.
Same pixels, only resampled (LANCZOS); credits and IDs as the originals in MANIFEST.md."""
import hashlib, os
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
SRC = {'m87': 'm87/heic2411b.jpg', 'ngc4449': 'ngc4449/heic0711a.jpg', 'm74': 'tta/m74/m74_jwst.jpg', 'ngc1300': 'tta/ngc1300/ngc1300_hubble.jpg',
       'rubin': 'rubin/noirlab2521a.jpg', 'voorwerp': 'voorwerp/heic1102a.jpg', 'deepfield': 'deepfield/weic2209a.jpg', 'planck': 'planck/planck_cmb_2018.jpg',
       'eht': 'eht/eso2208-eht-mwa.jpg', 'hi4pi': 'hi4pi/vlrg_HI4PI_image.png', 'gaiasky': 'tta/gaia_sky/gaia_sky_colour.jpg', 'jezero': 'jezero/PIA23239.jpg',
       'venus_atm': 'planets/4k_venus_atmosphere.jpg', 'venus_surf': 'planets/8k_venus_surface.jpg', 'mars': 'planets/8k_mars.jpg', 'm51': 'tta/m51/m51_hubble.jpg'}
R = 'assets/real/'; os.makedirs(R + 'thumbs', exist_ok=True)
for k, f in SRC.items():
    im = Image.open(R + f).convert('RGB'); s = min(1, 2400 / max(im.size)) if not k.startswith(('venus', 'mars')) else min(1, 4096 / max(im.size))
    if s < 1: im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    p = R + f'thumbs/{k}.jpg'; im.save(p, quality=90)
    print(k, im.size, hashlib.sha256(open(p, 'rb').read()).hexdigest()[:16])
