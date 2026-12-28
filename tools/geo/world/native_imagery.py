"""Create georeferenced World tiles in the original Istanbul display space.

Input is the 2021 ESA WorldCover annual RGBNIR composite of Sentinel-2.
Each degree is read as a group, at the requested resolution, without a
planet-sized intermediate. The RGB and coverage mask share the pixel grid.
"""
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
from pathlib import Path
import argparse
import hashlib
import io
import json
import math
import shutil
import sys
import time

import numpy as np
from PIL import Image
import rasterio as rio
from rasterio.session import DummySession
from rasterio.windows import Window
from scipy import ndimage
from surface import source

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from imagery_grade import grade, unsharp, SHARP

SIZE = 512
LEVELS = (1, 4, 20, 50)
CREDIT = "Modified Copernicus Sentinel-2 data (2021), ESA WorldCover RGBNIR, CC BY 4.0"


def footprint(lon, lat, level, radius):
    """An integer pixel grid, with longitude wrap. Radius is in whole tiles."""
    if level not in LEVELS or not (0 <= radius <= 6):
        raise ValueError("Invalid imagery window")
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        raise ValueError("Invalid position")
    x, y = math.floor((lon + 180) * level), min(180 * level - 1, math.floor((90 - lat) * level))
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if 0 <= y + dy < 180 * level:
                yield level, (x + dx) % (360 * level), y + dy


def land_alpha(values):
    # Green/NIR ratio catches rivers and lakes. Retain snow, bright roofs
    # and dark forest shadows on land. The vector shore takes precedence
    # inside the camera's high-resolution neighbourhood.
    r, g, b, nir = values
    ndwi = (g - nir) / np.maximum(1, g + nir)
    wet = np.clip((ndwi - .055) / .19, 0., 1.)
    wet *= np.clip((1150 - nir) / 620, 0., 1.)
    wet *= np.clip((1500 - np.maximum(r, b)) / 500, 0., 1.)
    sea = (r + g + b + nir) <= 0.
    return np.where(sea, 0, 255 * (1 - wet) + .5).astype(np.uint8)


def encode(values, level, pad=0):
    values = np.asarray(values, np.float32)
    if values.ndim != 3 or values.shape[0] != 4 or values.shape[1] != values.shape[2]:
        raise ValueError("Unexpected RGBNIR dimensions")
    if not np.isfinite(values).all():
        raise ValueError("Invalid reflectance")
    if not values.any():
        return None
    rgb = grade(values[:3] * .0001)
    alpha = land_alpha(values)
    if level > 1:
        rgb = unsharp(rgb, *(SHARP if level == 50 else (1., .35) if level == 20 else (.8, .22)))
    # Fill the fringe before WebP's chroma subsampling. Keep the sea mask
    # in alpha so the native water shader supplies wave normals and light.
    land = alpha >= 128
    if land.any() and not land.all():
        edge = ndimage.binary_dilation(land, iterations=3) & ~land
        if edge.any():
            nearest = ndimage.distance_transform_edt(~land, return_indices=True, return_distances=False)
            rgb[edge] = rgb[nearest[0][edge], nearest[1][edge]]
    rgba = np.dstack((rgb, alpha))
    if pad:
        rgba = rgba[pad:-pad, pad:-pad]
    output = io.BytesIO()
    Image.fromarray(rgba).save(output, format='WEBP', quality=91 if level >= 20 else 88, method=4, exact=True)
    return output.getvalue()


def land_bounds():
    root = Path(__file__).resolve().parents[3]
    return [json.loads((root/'data'/name/'region.json').read_bytes())['bboxLonLat'] for name in ('sf', 'ist')]


def requests(places, windows, exclude, existing):
    groups = defaultdict(list)
    seen = set()
    for p in places:
        for level, radius in windows:
            for n, x, y in footprint(p['lon'], p['lat'], level, radius):
                key = f's2/{n}/{x}/{y}.webp'
                if key in seen or key in existing:
                    continue
                seen.add(key)
                left, top = x/n - 180, 90-y/n
                # A coarse tile can straddle the edge of the authored pack.
                # Keep the part facing the next flight region available.
                if any(left >= west and left+1/n <= east and top <= north and top-1/n >= south
                       for west, south, east, north in exclude):
                    continue
                groups[x//n, y//n].append((n, x, y, key))
    return groups


def bake(degree, entries):
    ix, iy = degree
    url = source(89-iy, ix-180)
    tiles = []
    # No keys, authentication, listing or whole-file download for source COGs.
    with rio.Env(session=DummySession(), GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',
                 CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_TIMEOUT='32',
                 GDAL_HTTP_CONNECTTIMEOUT='7', GDAL_CACHEMAX=144*1024**2,
                 CPL_VSIL_CURL_CACHE_SIZE=64*1024**2):
        with rio.open(url) as f:
            if f.shape != (12000, 12000) or f.count != 4 or not np.allclose(f.scales, .0001):
                raise ValueError('Unknown composite format')
            for n, x, y, key in entries:
                size = 12000 // n
                edge = 4 if n >= 20 else 0
                extra = size * edge/SIZE
                col = x % n * size
                row = y % n * size
                if col < extra or row < extra or col+size+extra > 12000 or row+size+extra > 12000:
                    edge = extra = 0
                dst = SIZE + 2 * edge
                data = f.read(window=Window(col-extra, row-extra, size+2*extra, size+2*extra),
                              out_shape=(4, dst, dst), out_dtype='float32',
                              resampling=rio.enums.Resampling.lanczos if n >= 20 else rio.enums.Resampling.bilinear)
                payload = encode(np.maximum(data, 0), n, edge)
                if payload:
                    tiles.append((key, payload))
    return tiles


def write_pack(path, tiles):
    pages, buf, segments = {}, bytearray(), {}
    def flush():
        if not segments:
            return
        digest = hashlib.sha256(buf).hexdigest()[:24]
        (path/(digest+'.bin')).write_bytes(buf)
        for k, (i, length) in segments.items():
            pages[k] = [digest, i, length]
        buf.clear()
        segments.clear()
    for key, tile in tiles:
        if len(buf)+len(tile) > 5500000:
            flush()
        if key in pages or key in segments or not 0 < len(tile) < 5500000:
            raise ValueError(f'Duplicate or oversized page {key}')
        segments[key] = (len(buf), len(tile))
        buf.extend(tile)
    flush()
    (path/'pages.json').write_text(json.dumps(pages, separators=(',', ':')))
    return pages


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--windows', nargs='+', default=['4:0','20:0'])
    parser.add_argument('--base', nargs='*', type=Path, default=[])
    parser.add_argument('--workers', type=int, choices=(1,2,3,4), default=2)
    parser.add_argument('--limit', type=int, help='Maximum number of degree sources')
    parser.add_argument('--free-gib', type=float, default=12.)
    args = parser.parse_args()
    windows = [tuple(map(int, flag.split(':'))) for flag in args.windows]
    existing = set()
    for p in args.base:
        for f in ([p] if p.is_file() else p.glob('pack-*/pages.json')):
            existing.update(json.loads(f.read_bytes()))
    work = requests(json.loads(args.plan.read_bytes()), windows, land_bounds(), existing)
    rows = list(work.items())[:args.limit]
    print('plan', len(rows), sum(len(e) for d, e in rows), flush=True)
    args.out.mkdir(parents=True, exist_ok=True)
    def process(row):
        degree, entries = row
        try:
            return bake(degree, entries), []
        except rio.errors.RasterioIOError as exc:
            if '403' in str(exc) or '429' in str(exc):
                raise
            return [], [(degree, str(exc)[:130])]
    started = time.monotonic()
    count = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for offset in range(0, len(rows), 12):
            part = rows[offset:offset+12]
            stamp = hashlib.sha256(json.dumps(part).encode()).hexdigest()[:16]
            dest = args.out/f'pack-{offset:05d}-{stamp}'
            if dest.exists():
                count += len(json.loads((dest/'pages.json').read_bytes()))
                continue
            if shutil.disk_usage(args.out).free < args.free_gib * 1024**3 or (args.out/'STOP').exists():
                raise SystemExit('Stopped before next batch')
            batch, errors = [], []
            for tiles, failures in pool.map(process, part):
                batch.extend(tiles)
                errors.extend(failures)
            temp = args.out/('.'+dest.name)
            temp.mkdir(exist_ok=True)
            pages = write_pack(temp, batch)
            (temp/'source.json').write_text(json.dumps(dict(credit=CREDIT, degrees=[d for d, _ in part],
                missing=[k for _,entries in part for _,_,_,k in entries if k not in pages], errors=errors)))
            temp.rename(dest)
            count += len(pages)
            print(offset+len(part), count, 'errors', len(errors), 's', round(time.monotonic()-started), flush=True)
            if len(errors) == 12:
                raise SystemExit('Source unavailable')


if __name__ == '__main__':
    main()
