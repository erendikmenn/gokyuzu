"""Apply USGS 3DEP one arc-second bare earth to degree pages with an existing base.

Use a directory of local USGS_1_n41w075.tif (or n41w075.tif) files, the
current stage map.json and its map/ folder. No requests or credentials.
This step preserves the existing texture projection, land mask, and tile
priority. Where an adjacent bare-earth source is missing it tapers to the
current terrain along the outer boundary.
"""
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import re

import numpy as np
import rasterio as rio
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.warp import reproject

from native_dem import encode, SIDE, write_pack


def area(path):
    m = re.fullmatch(r'(?:usgs_1_)?([ns])(\d\d)([we])(\d{3})', path.stem.lower())
    if not m:
        raise ValueError('Expected a 3DEP one-degree filename')
    north = int(m[2]) * (1 if m[1] == 'n' else -1)
    west = int(m[4]) * (-1 if m[3] == 'w' else 1)
    if not -180 <= west < 180 or not -90 < north <= 90:
        raise ValueError('Invalid page')
    return west+180, 90-north


def source(path, x, y):
    left, top = x-180, 90-y
    height = np.full((SIDE, SIDE), np.nan, np.float32)
    with rio.open(path) as src:
        if (src.count != 1 or src.crs is None or src.crs.to_epsg() not in (4269, 4326)
                or abs(src.bounds.left-left) > .01 or abs(src.bounds.top-top) > .01
                or abs(src.bounds.right-left-1) > .01 or abs(src.bounds.bottom-top+1) > .01
                or src.width < 3600 or src.height < 3600 or src.transform.e >= 0):
            raise ValueError('Unrecognised source '+str(path))
        reproject(rio.band(src, 1), height, dst_crs='EPSG:4326',
                  dst_transform=from_origin(left, top, 1/SIDE, 1/SIDE),
                  dst_nodata=np.nan, resampling=Resampling.average)
    return height


def baseline(index, blocks, x, y):
    h, a, n = index[f'v1/dem/{x}/{y}.gz']
    blob = (blocks/(h+'.bin')).read_bytes()
    if hashlib.sha256(blob).hexdigest()[:24] != h or not 0 <= a < a+n <= len(blob):
        raise ValueError('Unknown source block')
    values = np.frombuffer(gzip.decompress(blob[a:a+n]), '<f2')
    return values.reshape(SIDE, SIDE).astype(np.float32)


def apply(heights, base, page, connected):
    x, y = page
    valid = np.isfinite(heights) & (heights >= -450) & (heights <= 8900)
    weight = valid.astype(np.float32)
    # Connect contiguous neighbours directly, including a city crossing
    # a degree boundary. Fade only along the exterior perimeter.
    t = np.clip(np.arange(SIDE, dtype=np.float32)/16, 0, 1)
    fade = t*t*(3-2*t)
    if (x-1, y) not in connected:
        weight *= fade[None, :]
    if (x+1, y) not in connected:
        weight *= fade[None, ::-1]
    if (x, y-1) not in connected:
        weight *= fade[:, None]
    if (x, y+1) not in connected:
        weight *= fade[::-1, None]
    out = base + weight*(np.where(valid, heights, base)-base)
    # Aerial shoreline ownership and existing sea-level water are invariant.
    out[base == 0] = 0
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('index', type=Path)
    parser.add_argument('blocks', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('tiffs', type=Path, nargs='+')
    args = parser.parse_args()
    files = {area(path): path for path in args.tiffs}
    if len(files) != len(args.tiffs):
        raise ValueError('Duplicate source')
    index = json.loads(args.index.read_bytes())
    notes = {}
    args.output.mkdir(parents=True, exist_ok=True)

    def tiles():
        for (x, y), path in sorted(files.items()):
            name = f'h52/{x}-{y}'
            base = baseline(index, args.blocks, x, y)
            raw = source(path, x, y)
            surface = apply(raw, base, (x, y), files)
            notes[name] = {'file': path.name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                           'valid': int(np.isfinite(raw).sum()),
                           'adjusted': int((abs(base-surface) > 1).sum())}
            if not notes[name]['valid']:
                raise ValueError('No measured ground')
            yield name, encode(surface)
    write_pack(args.output, tiles())
    (args.output/'source.json').write_text(json.dumps({
        'credit':'USGS 3D Elevation Program, 1 arc-second DEM. Resampled with Copernicus DEM GLO-90.',
        'tiles':notes}, indent=2))
    print('Bare-earth pages', len(notes), 'adjusted samples', sum(row['adjusted'] for row in notes.values()))


if __name__ == '__main__':
    main()
