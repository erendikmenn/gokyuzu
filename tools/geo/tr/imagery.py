"""Publish the regional satellite pyramid with local OSM street detail.

Lanczos-filtered high resolution crops are graded once in rasters.py. The alpha
channel is the land coverage used by the game's water shader. Parents are
low-pass filtered from their children so highways survive a mobile LOD change.
"""
import argparse
from functools import lru_cache
import multiprocessing as mp
import shutil

from PIL import Image, ImageFilter
import numpy as np

from common import IST
from quadtree import OLD, TERRAIN, CENTRES, layout, bounds, source
from surface import TILE, tile_name, FOREST, ORCHARD, PARK, SPORT, PLAZA, PATH, SERVICE
from surface import STREET, ROAD, EXPRESS, RAIL, SHOULDER, STRIPE, BLOCK, ROOF

# Muted tints retain the brightness variations and texture of the satellite layer.
BRUSH = {
    FOREST: (46, 78, 49, 43), ORCHARD: (97, 114, 71, 34), PARK: (95, 126, 75, 96),
    SPORT: (82, 142, 89, 170), PLAZA: (160, 155, 147, 66), PATH: (187, 170, 153, 95),
    SERVICE: (126, 126, 123, 128), STREET: (120, 119, 116, 171), ROAD: (107, 107, 104, 207),
    EXPRESS: (95, 97, 97, 223), RAIL: (99, 83, 72, 196), SHOULDER: (183, 174, 155, 153),
    STRIPE: (222, 210, 180, 171), BLOCK: (61, 55, 49, 72), ROOF: (156, 140, 124, 34)
}
PALETTE = [BRUSH.get(k, (0, 0, 0, 0)) for k in range(256)]
COLOURS = bytes(c for row in PALETTE for c in row[:3])
OPACITY = [row[3] for row in PALETTE]


@lru_cache(None)
def pixels(grid):
    return grid.array('rgb')


def photo(x, z, s):
    g = source(x, z, s)
    i, j = g.coord(x, z)
    n = s//g.pixel
    if n > 2048:
        raise ValueError('Large parent should have four lower-level images')
    a = np.array(pixels(g)[j:j+n, i:i+n])
    img = Image.fromarray(a)
    if n != 512:
        img = img.resize((512, 512), Image.Resampling.LANCZOS if n < 512 else Image.Resampling.BOX)
    return img


def paint(image, x, z, size):
    if size > TILE*2:
        return image
    # All tiles at these levels are multiples or divisors of a 2048 m mask.
    rgb = image.convert('RGB')
    alpha = image.getchannel('A')
    radius = 512*6/size
    rgb = rgb.filter(ImageFilter.UnsharpMask(radius=radius, percent=67, threshold=3))
    shade = Image.new('L', (512, 512))
    tint = Image.new('RGB', (512, 512))
    for j in range(z//TILE, 1+(z+size-1)//TILE):
        for i in range(x//TILE, 1+(x+size-1)//TILE):
            path = tile_name(i, j)
            if not path.is_file():
                continue
            xp, zp = i*TILE, j*TILE
            a, b = max(x, xp), max(z, zp)
            c, d = min(x+size, xp+TILE), min(z+size, zp+TILE)
            with Image.open(path) as src:
                labels = src.crop((a-xp, b-zp, c-xp, d-zp))
            dims = ((c-a)*512//size, (d-b)*512//size)
            at = ((a-x)*512//size, (b-z)*512//size)
            opacity = labels.point(OPACITY)
            labels.putpalette(COLOURS)
            layer = labels.convert('RGB')
            layer.putalpha(opacity)
            layer = layer.resize(dims, Image.Resampling.BOX)
            shade.paste(layer.getchannel('A'), at)
            tint.paste(layer.convert('RGB'), at)
    img = Image.composite(tint, rgb, shade)
    img.putalpha(alpha)
    return img


def file(level, i, j):
    if (level, i, j) == IST:
        return OLD/'img/0/0_0.webp'
    return TERRAIN/'img'/str(level)/f'{i}_{j}.webp'


def bake(job):
    key, from_children = job
    l, i, j = key
    x, z, s = bounds(*key)
    if from_children:
        image = Image.new('RGBA', (1024, 1024))
        for dj in (0, 1):
            for di in (0, 1):
                with Image.open(file(l+1, 2*i+di, 2*j+dj)) as child:
                    image.paste(child, (512*di, 512*dj))
        image = image.resize((512, 512), Image.Resampling.BOX)
    else:
        image = paint(photo(x, z, s), x, z, s)
    if image.getchannel('A').getextrema() == (255, 255):
        image = image.convert('RGB')
    image.save(file(*key), 'WEBP', quality=84 if l >= 8 else 80, method=3)
    return file(*key).stat().st_size


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--jobs', type=int, default=5)
    args = parser.parse_args()
    keys = {key for key, (_, img) in layout().items() if img}
    if not all(tile_name(int(x//TILE), int(z//TILE)).exists() for x, z in CENTRES):
        raise ValueError('Run surface.py before baking imagery')
    TERRAIN.mkdir(parents=True, exist_ok=True)
    for name in ('detail.png', 'waves.png', 'waves_lo.png'):
        shutil.copyfile(OLD/name, TERRAIN/name)
    with mp.get_context('spawn').Pool(args.jobs) as pool:
        for level in range(10, -1, -1):
            (TERRAIN/'img'/str(level)).mkdir(exist_ok=True, parents=True)
            tasks = []
            for l, i, j in sorted(keys):
                if l != level:
                    continue
                children = [(l+1, 2*i+di, 2*j+dj) for dj in (0, 1) for di in (0, 1)]
                collect = all(child in keys or child == IST for child in children)
                tasks.append(((l, i, j), collect))
            result = list(pool.imap_unordered(bake, tasks, chunksize=5))
            print('L', level, len(result), 'tiles', round(sum(result)/1e6, 2), 'MB', flush=True)


if __name__ == '__main__':
    main()
