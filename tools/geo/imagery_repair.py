"""Repair broken strips of the source photo in the aerial imagery pyramid (assets/sf/terrain/img).

  python tools/geo/imagery_repair.py          run after imagery_build.py; a second run finds nothing to do

One strip of the NAIP mosaic (84 x 307 m beside Islais Creek, San Francisco) came with a saturated green channel: a bright
green field between warehouses. Red and blue are sound there. Green is rebuilt from them, with the offset and the spread of
the 60 m around the strip, on every level that shows it.
"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, '..', '..', 'assets', 'sf', 'terrain', 'img')
RX, RZ, ROOT = -63488.0, -75776.0, 131072.0
STRIPS = [(-1024.0, -14914.0, -939.0, -14607.0)]     # x0, z0, x1, z1 (m, map frame)


def repair(level, strip):
    size = ROOT / 2 ** level
    mpp = size / 512
    x0, z0, x1, z1 = strip
    done = []
    for i in range(int((x0 - RX) // size), int((x1 - RX) // size) + 1):
        for j in range(int((z0 - RZ) // size), int((z1 - RZ) // size) + 1):
            path = os.path.join(IMG, str(level), f'{i}_{j}.webp')
            if not os.path.exists(path):
                continue
            im = Image.open(path)
            a = np.asarray(im).astype(np.float32)
            yy, xx = np.mgrid[0:512, 0:512]
            x, z = RX + i * size + (xx + 0.5) * mpp, RZ + j * size + (yy + 0.5) * mpp
            d = np.maximum(np.maximum(x0 - x, x - x1), np.maximum(z0 - z, z - z1))
            inside, ring = d < mpp * 0.75, (d > mpp * 2) & (d < 60 + mpp * 4)
            base = (a[..., 0] + a[..., 2]) / 2
            excess = a[..., 1] - base
            if not inside.any() or excess[inside].mean() < excess[ring].mean() + 4:
                continue
            # the part of a pixel that the strip covers (coarse levels), so that its rim does not stay green
            green = base + np.median(excess[ring])
            hit = inside & (excess > np.median(excess[ring]) + 4)
            a[..., 1][hit] = np.clip(green, 0, 255)[hit]
            rgb = np.round(a).astype(np.uint8)
            args = dict(quality=84, method=4)
            if rgb.shape[2] == 4:
                args['alpha_quality'] = 100
            Image.fromarray(rgb).save(path + '.new', 'WEBP', **args)
            os.replace(path + '.new', path)
            done.append(f'{level}/{i}_{j}: {int(hit.sum())} px')
    return done


if __name__ == '__main__':
    out = [d for s in STRIPS for level in range(3, 9) for d in repair(level, s)]
    print('\n'.join(out) if out else 'nothing to repair')
