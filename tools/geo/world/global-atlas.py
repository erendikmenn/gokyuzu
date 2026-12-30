"""Bake Natural Earth shaded relief with water (public domain) for static staging.

Run from the repository root with .cache/geo-python/bin/python -B. Serve
.cache/atlas/ beside the preview HTML. Keep the original samples per degree.
"""
import argparse
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import rasterio as rio
from PIL import Image
from rasterio.session import DummySession
from rasterio.windows import Window

SOURCE = Path('.cache/global/ne.zip')
DEST = Path('.cache/atlas')
SPAN = 15


def tiles(src, size):
    # Read one latitude band at a time. The single-pixel gutters provide the
    # other half of the bilinear footprint at page edges, including ±180°.
    for y in range(0, src.height, size):
        top, end = max(0, y-1), min(src.height, y+size+1)
        band = src.read((1, 2, 3), window=Window(0, top, src.width, end-top))
        rows = np.clip(np.arange(y-1, y+size+1)-top, 0, end-top-1)
        for x in range(0, src.width, size):
            cols = np.arange(x-1, x+size+1) % src.width
            rgb = band[:, rows[:, None], cols].transpose(1, 2, 0)
            yield DEST / f'{x//size}-{y//size}.webp', rgb


def bake(src, check):
    ppd, remainder = divmod(src.width, 360)
    expected = rio.transform.from_bounds(-180, -90, 180, 90, src.width, src.height)
    if (remainder or not 30 <= ppd <= 120 or src.height != 180*ppd
            or src.crs != rio.crs.CRS.from_epsg(4326) or not src.transform.almost_equals(expected)
            or src.dtypes[:3] != ('uint8',)*3
            or tuple(c.name for c in src.colorinterp[:3]) != ('red', 'green', 'blue')):
        raise ValueError('Expected a north-up global Natural Earth RGB grid')
    if DEST.is_symlink():
        raise ValueError(f'Refusing symlink {DEST}')
    if not check:
        DEST.mkdir(exist_ok=True)
    print(f'{src.width}x{src.height}, {ppd} px/degree, {111.32/ppd:.2f} km/px at equator')
    total = count = 0
    for path, rgb in tiles(src, SPAN*ppd):
        if path.is_symlink():
            raise ValueError(f'Refusing symlink {path}')
        if check:
            with Image.open(path) as image:
                if image.format != 'WEBP' or image.mode != 'RGB' or image.size != rgb.shape[:2]:
                    raise ValueError(f'Invalid atlas page {path}')
                # Compare entire decoded pages, including gutters, to the TIFF.
                if np.abs(np.asarray(image).astype('int16') - rgb).mean() > 6:
                    raise ValueError(f'Mismatched atlas page {path}')
        else:
            Image.fromarray(rgb).save(path, quality=92, method=5)
        total += path.stat().st_size
        count += 1
    print(f'{"Checked" if check else "Wrote"} {count} pages, {total:,} bytes in {DEST}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='verify existing pages without writing')
    args = parser.parse_args()
    with ZipFile(SOURCE) as archive:
        tif, = [name for name in archive.namelist() if name.endswith('.tif') and not name.startswith('__')]
    with rio.Env(session=DummySession(), GDAL_PAM_ENABLED='NO', PROJ_NETWORK='OFF',
                 GDAL_CACHEMAX=32*1024**2), rio.open(f'zip://{SOURCE.absolute()}!{tif}') as dataset:
        bake(dataset, args.check)
