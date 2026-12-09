"""Cut the registered Hubble (left) and Webb (right) halves of ESA/Webb weic2216d (13560 x 6551, 6780 px each) into
two same-size images for the `pillars` scene: assets/real/pillars/hubble_half.jpg and webb_half.jpg (3200 px wide).
Columns 6760-6780 (the divider) are dropped; pixel (x, y) is the same sky point in both outputs."""
import hashlib, sys
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src = sys.argv[1] if len(sys.argv) > 1 else 'assets/real/pillars/weic2216d.jpg'
im = Image.open(src); W, H = im.size; assert (W, H) == (13560, 6551), im.size
for name, x0 in (('hubble_half', 0), ('webb_half', 6780)):
    out = im.crop((x0, 0, x0 + 6760, H)).resize((3200, round(3200 * H / 6760)), Image.LANCZOS)
    p = f'assets/real/pillars/{name}.jpg'; out.save(p, quality=90)
    print(p, out.size, hashlib.sha256(open(p, 'rb').read()).hexdigest()[:16])
