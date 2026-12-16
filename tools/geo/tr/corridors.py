"""Bake opt-in higher resolution regional photography on the existing height pyramid.

Use only published height cells. The generic L7/L8 coverage follows the route graph
and works for new destinations without any airport or city codes in this module.
"""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import json
import multiprocessing as mp
import math
from pathlib import Path
import time

import numpy as np
from PIL import Image, ImageFilter
import rasterio
from rasterio import Affine
from rasterio.warp import reproject, Resampling
from rasterio.session import DummySession
from rasterio.windows import Window
import requests

from common import CACHE, CRS, IST, dump, geographic
from rasters import BASE, Grid, colour_lut, grade_colour
from download import HEADERS, PUBLIC
from quadtree import TERRAIN, bounds

BLOCK = 1024
RES = 12000


def shared(level, i, j):
    d = level-IST[0]
    return d >= 0 and i >> d == IST[1] and j >> d == IST[2]


def candidates(index):
    for level, i, j, _, _, _, _, water, img in index['nodes']:
        if level in (7, 8) and water != 2 and not img and not shared(level, i, j):
            yield level, i, j


def windows(keys):
    """Read the intersecting native COG blocks. Leave gaps between distant routes."""
    result = defaultdict(set)
    for key in keys:
        x, z, size = bounds(*key)
        pts = [geographic(x+dx, z+dz) for dx in (-96, size+96) for dz in (-96, size+96)]
        ll, bb = zip(*pts)
        for lat in range(math.floor(min(bb)), math.floor(max(bb))+1):
            for lon in range(math.floor(min(ll)), math.floor(max(ll))+1):
                i0 = int(max(0, min(ll)-lon)*RES) // BLOCK
                i1 = int(min(1, max(ll)-lon)*RES) // BLOCK
                j0 = int(max(0, lat+1-max(bb))*RES) // BLOCK
                j1 = int(min(1, lat+1-min(bb))*RES) // BLOCK
                result[lat, lon].update((i, j) for i in range(i0, i1+1) for j in range(j0, j1+1))
    return result


def source_block(lat, lon, i, j):
    return CACHE/'regional'/f'{lat}_{lon}'/f'{i}_{j}.tif'


def acquire(item):
    (lat, lon), crops = item
    stem = f'ESA_WorldCover_10m_2021_v200_N{lat:02}E{lon:03}_S2RGBNIR.tif'
    url = f'https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/N{lat:02}/{stem}'
    source_block(lat, lon, 0, 0).parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(5):
        todo = [(i, j) for i, j in sorted(crops, key=lambda c: (c[1], c[0]))
                if not source_block(lat, lon, i, j).exists()]
        if not todo:
            return
        try:
            print('Reading', lat, lon, len(todo), 'blocks', flush=True)
            head = requests.head(url, timeout=30, headers=HEADERS)
            if head.status_code == 404:
                (source_block(lat, lon, 0, 0).parent/'marine').touch()
                print('No marine composite', lat, lon, flush=True)
                return
            head.raise_for_status()
            with rasterio.Env(session=DummySession(), **PUBLIC), rasterio.open(url) as src:
                if 'B04 (Red)' not in src.tags()['bands'] or src.shape != (RES, RES) or src.count != 4:
                    raise ValueError('Unexpected band order or grid '+stem)
                for i, j in todo:
                    target = source_block(lat, lon, i, j)
                    x, y = i*BLOCK, j*BLOCK
                    w, h = min(RES-x, BLOCK), min(RES-y, BLOCK)
                    wnd = Window(x, y, w, h)
                    data = src.read(window=wnd)
                    tmp = target.with_suffix('.part')
                    with rasterio.open(tmp, 'w', driver='GTiff', count=4, dtype=data.dtype, width=w, height=h,
                                       transform=src.window_transform(wnd), crs=src.crs, tiled=True,
                                       compress='deflate', predictor=2, zlevel=2) as out:
                        out.write(data)
                    tmp.replace(target)
            print('Complete', lat, lon, flush=True)
            return
        except (OSError, RuntimeError, rasterio.errors.RasterioError, requests.RequestException) as e:
            if attempt == 4:
                raise
            print('Retry', lat, lon, str(e)[:170], flush=True)
            time.sleep(2 ** attempt)


@lru_cache(10)
def native(lat, lon, i, j):
    path = source_block(lat, lon, i, j)
    if not path.exists() and (path.parent/'marine').exists():
        return None
    with rasterio.open(path) as src:
        if src.crs.to_epsg() != 4326:
            raise ValueError('Source grid mismatch')
        return src.read()


@lru_cache(1)
def background():
    return BASE.array('rgb'), colour_lut()


def compose(parent, keys):
    """Join neighbours before reprojecting. No interpolation seams at block/degree edges."""
    x, z, side = bounds(*parent)
    grid = Grid('regional', x, z, side, 64, 8)
    pieces = []
    for (lat, lon), cells in windows(keys).items():
        for i, j in sorted(cells):
            a = native(lat, lon, i, j)
            if a is not None:
                pieces.append((lon*RES+i*BLOCK, -(lat+1)*RES+j*BLOCK, a))
    base, lut = background()
    i, j = BASE.coord(x, z)
    n = side//BASE.pixel
    size = side//grid.pixel
    low = Image.fromarray(np.asarray(base[j:j+n, i:i+n]))
    if not pieces:
        raise ValueError('No source imagery for non-marine area '+str(parent))
    left = min(a for a, _, _ in pieces)
    top = min(b for _, b, _ in pieces)
    w = max(a+c.shape[2] for a, _, c in pieces)-left
    h = max(b+c.shape[1] for _, b, c in pieces)-top
    src = np.zeros((4, h, w), dtype='uint16')
    for a, b, block in pieces:
        a, b = a-left, b-top
        src[:, b:b+block.shape[1], a:a+block.shape[2]] = block
    bands = np.zeros((4, size, size), dtype='uint16')
    reproject(source=src, destination=bands, src_crs='EPSG:4326',
              src_transform=Affine(1/RES, 0, left/RES, 0, -1/RES, -top/RES),
              dst_crs=CRS, dst_transform=grid.transform(), resampling=Resampling.bilinear)
    rgb = grade_colour(bands, *lut)
    # Keep the regional water mask tied to the collision surface. Within one
    # source cell of a shore, refine the edge using the native infrared band.
    coast = low.getchannel('A')
    alpha = np.array(coast.resize((size, size), Image.Resampling.NEAREST))
    valid = np.any(bands, axis=0)
    if coast.getextrema()[0] == 0:
        lo = np.asarray(coast.filter(ImageFilter.MinFilter(3)).resize((size, size), Image.Resampling.NEAREST))
        hi = np.asarray(coast.filter(ImageFilter.MaxFilter(3)).resize((size, size), Image.Resampling.NEAREST))
        edge = (lo != hi) & valid
        green, nir = bands[1], bands[3]
        wet = (green > nir*.95) & (nir < 640) & (green < 1250)
        alpha[edge] = (~wet[edge])*255
    if not valid.all():
        fallback = low.convert('RGB').resize((size, size), Image.Resampling.BILINEAR)
        rgb[~valid] = np.asarray(fallback)[~valid]
    image = Image.fromarray(rgb).filter(ImageFilter.UnsharpMask(radius=1.15, percent=65, threshold=3))
    image.putalpha(Image.fromarray(alpha))
    return image, valid


def bake_group(job):
    target, parent, keys = job
    image, valid = compose(parent, keys)
    total = 0
    for level, i, j in keys:
        if level == 7:
            tile = image.resize((512, 512), Image.Resampling.BOX)
            coverage = valid
        else:
            a, b = (i % 2)*512, (j % 2)*512
            tile = image.crop((a, b, a+512, b+512))
            coverage = valid[b:b+512, a:a+512]
        if not coverage.any():
            raise ValueError(f'Empty native composite at {level}/{i}/{j}')
        if tile.getchannel('A').getextrema() == (255, 255):
            tile = tile.convert('RGB')
        out = target/'img'/str(level)/f'{i}_{j}.webp'
        part = out.with_suffix('.tmp')
        tile.save(part, 'WEBP', quality=86 if level == 8 else 82, method=3)
        part.replace(out)
        total += out.stat().st_size
    return len(keys), total


def bake(args, index, keys):
    # A fresh height bake sets only the original city/inset photo flags. This
    # pass is additive. Do not mark a single extra tile until all files exist.
    if not keys:
        return
    groups = defaultdict(list)
    for key in keys:
        level, i, j = key
        groups[7, i >> (level-7), j >> (level-7)].append(key)
    for level in (7, 8):
        (args.terrain/'img'/str(level)).mkdir(exist_ok=True, parents=True)
    tasks = [(args.terrain, p, batch) for p, batch in sorted(groups.items())]
    count = total = 0
    with mp.get_context('spawn').Pool(args.jobs) as pool:
        for k, (n, size) in enumerate(pool.imap_unordered(bake_group, tasks, chunksize=6), 1):
            count += n
            total += size
            if k % 100 == 0 or k == len(tasks):
                print(k, '/', len(tasks), count, 'tiles', round(total/1e6, 1), 'MB', flush=True)
    updates = set(keys)
    for row in index['nodes']:
        if tuple(row[:3]) in updates:
            row[8] = 1
    # Use the shared streaming codec and atomic replacements, even for linked releases.
    from terrain import write_index_bin
    tmp = args.terrain/'index.json.tmp'
    dump(tmp, index)
    write_index_bin(index, args.terrain)
    tmp.replace(args.terrain/'index.json')


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('stage', choices=['plan', 'download', 'bake'])
    cli.add_argument('--jobs', type=int, default=2)
    cli.add_argument('--terrain', type=Path, default=TERRAIN)
    args = cli.parse_args()
    index = json.loads((args.terrain/'index.json').read_text())
    keys = sorted(candidates(index))
    files = windows(keys)
    print(len(keys), 'tiles', len(files), 'composites', sum(map(len, files.values())), 'blocks', flush=True)
    if args.stage == 'bake':
        bake(args, index, keys)
    if args.stage == 'download':
        with ThreadPoolExecutor(args.jobs) as pool:
            list(pool.map(acquire, sorted(files.items(), key=lambda item: -len(item[1]))))


if __name__ == '__main__':
    main()
