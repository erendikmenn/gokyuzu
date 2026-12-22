"""Photography of the whole country: 8 m a texel inside the border, 32 m around it, from the Sentinel-2 composite of 2021.

  python tools/geo/tr/photos.py native [--west 25 --east 45]     levels 5..8 (needs base.py's water; streams about 60 GB)
  python tools/geo/tr/photos.py near                             only the sharp tiles around the airfields (some 6 GB)
  python tools/geo/tr/photos.py top                              levels -1..4 out of level 5
  python tools/geo/tr/photos.py keep                             published tiles of the same picture back in place

The composite is stored a degree a file (260-660 MB). The blocks are baked from west to east, a file is fetched when the
first block needs it and removed after the last one, so no more than some twenty of them are on the disk. A block that
is done has its level 5 tile; the bake can be stopped and started again.

Every tile is packed alone, so tightly packed neighbours differ along their border: seen from a low circuit. Around the
airfields the tiles are packed less tightly. Around İstanbul's square the colours run into those of its own pictures (blend.py).
"""
import argparse
from collections import defaultdict
from functools import lru_cache
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, FIRST_COMPLETED, wait
import io
import json
import math
import multiprocessing as mp
import os
import shutil
import threading
import time

import numpy as np
from PIL import Image, ImageFilter
import rasterio
from rasterio import Affine
from rasterio.warp import reproject, Resampling
import requests
from scipy import ndimage as nd
from shapely import box

from common import CACHE, CRS, E0, IST, N0, OUT, X0, Z0, bounds, geographic, tile_size
from base import masks
import blend
import cover
from download import HEADERS
from rasters import INSETS, colour_lut, grade_colour

PICTURES = OUT/'terrain/img'
NATIVE = CACHE/'native'
SIDE = 4096                            # texels of a level 5 block at 8 m
QUALITY = {8: 68, 7: 64, 6: 62, 5: 62}
SHARP, AROUND = 90, 6000               # quality of the level 8 tiles within so many metres of a runway
URL = 'https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/N{0:02}/ESA_WorldCover_10m_2021_v200_N{0:02}E{1:03}_S2RGBNIR.tif'


# ---- source files --------------------------------------------------------------------------------------------------------
class Shelf:
    """Native files on the disk while a block still needs them."""

    def __init__(self, uses, streams):
        self.left, self.lock, self.ready = dict(uses), threading.Lock(), {}
        self.pool, self.files = ThreadPoolExecutor(streams), ThreadPoolExecutor(3)
        NATIVE.mkdir(exist_ok=True)

    def want(self, cell):
        with self.lock:
            if cell not in self.ready:
                self.ready[cell] = self.files.submit(self.fetch, cell)
            return self.ready[cell]

    def part(self, url, start, stop, out):
        for attempt in range(6):
            try:
                r = requests.get(url, headers={**HEADERS, 'Range': f'bytes={start}-{stop-1}'}, timeout=60)
                r.raise_for_status()
                if len(r.content) != stop-start:
                    raise IOError('short read')
                os.pwrite(out, r.content, start)
                return
            except (requests.RequestException, IOError):
                time.sleep(2*(attempt+1))
        raise IOError(f'{url} {start}')

    def fetch(self, cell):
        dest = NATIVE/f'{cell[0]}_{cell[1]}.tif'
        if dest.exists():
            return dest
        url = URL.format(*cell)
        head = requests.head(url, headers=HEADERS, timeout=30)
        if head.status_code == 404:
            return None                # open sea
        head.raise_for_status()
        size, step = int(head.headers['Content-Length']), 16 << 20
        tmp = dest.with_suffix('.part')
        fd = os.open(tmp, os.O_CREAT | os.O_WRONLY)
        try:
            for f in [self.pool.submit(self.part, url, a, min(size, a+step), fd) for a in range(0, size, step)]:
                f.result()
        finally:
            os.close(fd)
        tmp.replace(dest)
        return dest

    def done(self, cells):
        with self.lock:
            for c in cells:
                self.left[c] -= 1
                if not self.left[c]:
                    (NATIVE/f'{c[0]}_{c[1]}.tif').unlink(missing_ok=True)


# ---- blocks ----------------------------------------------------------------------------------------------------------------
def source_cells(x, z, w, h, pad=400):
    p = [geographic(x-pad+u*(w+2*pad), z-pad+v*(h+2*pad)) for u in (0, .25, .5, .75, 1) for v in (0, .25, .5, .75, 1)]
    lon, lat = zip(*p)
    return [(a, b) for a in range(math.floor(min(lat)), math.floor(max(lat))+1) for b in range(math.floor(min(lon)), math.floor(max(lon))+1)]


def block_cells(i, j):
    x, z, s = bounds(5, i, j)
    return source_cells(x, z, s, s)


@lru_cache(1)
def sharp():
    """Level 8 tiles around the airfields."""
    out, side = set(), tile_size(8)
    for f in cover.fields():
        a, b, c, d = cover.runway_area(f, AROUND).bounds
        out |= {(i, j) for i in range(int((a-X0)//side), int((c-X0)//side)+1) for j in range(int((b-Z0)//side), int((d-Z0)//side)+1)}
    return out


def frozen(level, i, j):
    """Pictures of the surveyed cities stay (their finer levels were matched to them)."""
    x, z, s = bounds(level, i, j)
    return level >= 7 and any(g.contains(x, z, s) for g in INSETS)


def read_area(x, z, w, h, step, folder):
    """Raw bands of w x h texels; folder: where the files lie, None for parts of the published ones."""
    dst = Affine(step, 0, x+E0, 0, -step, N0-z)
    out = np.zeros((4, h, w), 'uint16')
    for lat, lon in source_cells(x, z, w*step, h*step):
        f = folder/f'{lat}_{lon}.tif' if folder else '/vsicurl/'+URL.format(lat, lon)
        if folder and not f.exists() or not folder and not published_cell(lat, lon):
            continue
        with rasterio.open(f) as src:
            d = np.zeros_like(out)
            reproject(rasterio.band(src, [1, 2, 3, 4]), d, dst_transform=dst, dst_crs=CRS, src_nodata=0, dst_nodata=0,
                      resampling=Resampling.cubic if step < 20 else Resampling.bilinear, num_threads=2)
        hit = d[:3].all(axis=0)
        out[:, hit] = d[:, hit]
    return out


@lru_cache(None)
def published_cell(lat, lon):
    r = requests.head(URL.format(lat, lon), headers=HEADERS, timeout=30)
    if r.status_code != 404:
        r.raise_for_status()
    return r.status_code == 200


def fill(rgb, good):
    """Holes of the composite take the nearest colour."""
    if good.all() or not good.any():
        return rgb
    jj, ii = nd.distance_transform_edt(~good, return_distances=False, return_indices=True)
    return rgb[jj, ii]


def clear_air(rgb):
    """The composite keeps some thin cloud over the Black Sea ranges: ground is hardly ever bluer than it is red and green."""
    c = rgb.astype('float32')
    m = .49*(c[..., 0]+c[..., 1])
    veil = np.maximum(0, c[..., 2]-m)
    c[..., 2] -= .8*veil
    c -= (.9*np.minimum(veil, 40))[..., None]*np.array([.75, .45, .45], 'float32')
    return np.rint(c).clip(0, 255).astype('uint8')


def roofs(rgb):
    """Bright red roofs (hangars, barracks) leave the grading in a pink that glows out of the ground: towards brick."""
    c = rgb.astype('float32')
    over = np.maximum(0, c[..., 0]-np.maximum(c[..., 1], c[..., 2])-50)[..., None]
    pink = np.minimum(over/30, 1)*np.maximum(0, c[..., 2:]-c[..., 1:2]+10)
    return np.rint(c+over*np.array([-.55, .2, .1], 'float32')-pink*np.array([0, 0, 1], 'float32')).clip(0, 255).astype('uint8')


def half(a):
    """Next coarser level: averaged in linear light, colour weighted by its land."""
    a = a.astype('float32')
    lin = (a[..., :3]/255)**2.2
    w = a[..., 3:]/255+1e-3
    s = [np.s_[y::2, x::2] for y in (0, 1) for x in (0, 1)]
    ww = sum(w[k] for k in s)
    rgb = (sum(lin[k]*w[k] for k in s)/ww)**(1/2.2)*255
    return np.rint(np.dstack([rgb, sum(a[..., 3:][k] for k in s)/4])).clip(0, 255).astype('uint8')


def save(level, i, j, a):
    f = PICTURES/str(level)/f'{i}_{j}.webp'
    if a[..., 3].max() == 0:
        f.unlink(missing_ok=True)      # all water: the tile carries no picture
        return 0
    im = Image.fromarray(a if a[..., 3].min() < 255 else a[..., :3])
    b = io.BytesIO()
    im.save(b, 'WEBP', quality=SHARP if level == 8 and (i, j) in sharp() else QUALITY.get(level, 62), method=4, alpha_quality=80)
    tmp = f.with_suffix('.tmp')
    tmp.write_bytes(b.getvalue())
    os.replace(tmp, f)
    return b.tell()


def paint(x, z, w, h, step, folder):
    """The finished picture of an area: colour and land; and the texels the composite has."""
    bands = read_area(x, z, w, h, step, folder)
    good = bands[:3].any(axis=0)
    over = 2 if step < 20 else 4
    sea, lake, dry = masks(x, z, step, w, h, vertices=False, over=over)
    land = (~(sea | ~np.isnan(lake) & ~dry)).reshape(h, over, w, over).mean(axis=(1, 3))
    rgb = blend.match(fill(roofs(clear_air(grade_colour(bands, *colour_lut()))), good), land, x, z, step)
    return np.dstack([rgb, np.rint(land*255).astype('uint8')]), good


def bake(job):
    i, j, wanted = job
    fine = 8 in {k[0] for k in wanted}
    n = SIDE if fine else SIDE//4
    x, z, s = bounds(5, i, j)
    a, good = paint(x, z, n, n, s//n, NATIVE if fine else CACHE/'rgb')
    size, level = defaultdict(int), 8 if fine else 6
    while level >= 5:
        d = level-5
        for v in range(1 << d):
            for u in range(1 << d):
                key = (level, (i << d)+u, (j << d)+v)
                if key in wanted and not frozen(*key):
                    size[level] += save(*key, a[v*512:v*512+512, u*512:u*512+512])
        if level > 5:
            a = half(a)
        level -= 1
    return i, j, dict(size), float(good.mean())


def bake_near(tiles):
    """Level 8 tiles of one block, read in parts."""
    i, j = (min(t[k] for t in tiles) for k in (0, 1))
    w, h = (max(t[k] for t in tiles)-o+1 for k, o in ((0, i), (1, j)))
    x, z, s = bounds(8, i, j)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY=6, GDAL_HTTP_RETRY_DELAY=2, GDAL_CACHEMAX=600):
        a, _ = paint(x, z, w*512, h*512, s//512, None)
    return sum(save(8, u, v, a[(v-j)*512:(v-j)*512+512, (u-i)*512:(u-i)*512+512]) for u, v in tiles)


def near(jobs):
    nodes, blocks = cover.layout(), defaultdict(list)
    for i, j in sorted(sharp()):
        if (8, i, j) in nodes and not frozen(8, i, j):
            blocks[i >> 3, j >> 3].append((i, j))
    print(sum(map(len, blocks.values())), 'tiles in', len(blocks), 'blocks', flush=True)
    start, total = time.time(), 0
    with ProcessPoolExecutor(jobs, mp_context=mp.get_context('spawn')) as pool:
        for n, size in enumerate(pool.map(bake_near, blocks.values()), 1):
            total += size
            if n % 10 == 0 or n == len(blocks):
                print(n, '/', len(blocks), round(total/1e6, 1), 'MB', round(time.time()-start), 's', flush=True)


def plan(west, east):
    """(i, j) -> pictures of the block, for blocks not baked yet"""
    nodes = cover.layout()
    jobs = defaultdict(set)
    for (level, a, b) in nodes:
        if 5 <= level <= 8:
            jobs[a >> level-5, b >> level-5].add((level, a, b))
    x0, x1 = geographic_x(west), geographic_x(east)
    return {k: v for k, v in jobs.items() if x0 <= X0+k[0]*tile_size(5) < x1}


def geographic_x(lon):
    from common import local
    return local(lon, 39)[0]


def native(west, east, jobs, streams):
    done_file = CACHE/'photos_done.json'
    done = {tuple(k) for k in json.loads(done_file.read_text())} if done_file.exists() else set()
    todo = {k: v for k, v in plan(west, east).items() if k not in done}
    for level in range(-1, 9):
        (PICTURES/str(level)).mkdir(parents=True, exist_ok=True)
    fine = {k: block_cells(*k) for k, v in todo.items() if any(t[0] == 8 for t in v)}
    uses = defaultdict(int)
    for cells in fine.values():
        for c in cells:
            uses[c] += 1
    shelf = Shelf(uses, streams)
    order = sorted(todo, key=lambda k: (k[0]//3, k[1], k[0]))
    print(len(todo), 'blocks,', len(fine), 'of them at 8 m from', len(uses), 'files', flush=True)
    size, start, running, n = defaultdict(int), time.time(), {}, 0
    with ProcessPoolExecutor(jobs, mp_context=mp.get_context('spawn')) as pool:
        queue = list(order)
        while queue or running:
            while queue and len(running) < jobs+2:
                k = queue.pop(0)
                for q in [k]+queue[:14]:           # fetch ahead
                    for c in fine.get(q, ()):
                        shelf.want(c)
                for c in fine.get(k, ()):
                    shelf.want(c).result()
                running[pool.submit(bake, (*k, todo[k]))] = k
            ready, _ = wait(running, return_when=FIRST_COMPLETED)
            for f in ready:
                k = running.pop(f)
                *_, bytes_, good = f.result()
                for level, b in bytes_.items():
                    size[level] += b
                if k in fine:
                    shelf.done(fine[k])
                done.add(k)
                n += 1
                if n % 25 == 0 or not (queue or running):
                    done_file.write_text(json.dumps(sorted(done)))
                    print(n, '/', len(todo), {a: round(b/1e6) for a, b in sorted(size.items())}, 'MB', round(time.time()-start), 's', flush=True)
    done_file.write_text(json.dumps(sorted(done)))


# ---- coarse levels ---------------------------------------------------------------------------------------------------------
def picture(level, i, j):
    """A baked tile, İstanbul's own ones included; None where all is water."""
    f = PICTURES/str(level)/f'{i}_{j}.webp'
    if cover.shared(level, i, j):
        d = level-IST[0]
        f = OUT.parent/'ist/terrain/img'/str(d)/f'{i-(IST[1] << d)}_{j-(IST[2] << d)}.webp'
    if not f.exists():
        return None
    with Image.open(f) as im:
        return np.asarray(im.convert('RGBA'))


def top():
    """Levels 6 and 5 above İstanbul are its own; everything above level 5 comes from the four tiles below."""
    nodes = cover.layout()
    water = np.zeros((512, 512, 4), 'uint8')
    plain = np.dstack([np.full((512, 512), v, 'uint8') for v in (124, 116, 92, 255)])
    for level in range(4, -2, -1):
        for key in [k for k in nodes if k[0] == level]:
            _, i, j = key
            a = np.zeros((1024, 1024, 4), 'uint8')
            x, z, s = bounds(level, i, j)
            for q in range(4):
                p = picture(level+1, 2*i+(q & 1), 2*j+(q >> 1))
                if p is None:
                    kx, kz, ks = bounds(level+1, 2*i+(q & 1), 2*j+(q >> 1))
                    p = far_picture(kx, kz, ks, plain)
                a[(q >> 1)*512:(q >> 1)*512+512, (q & 1)*512:(q & 1)*512+512] = p
            save(level, i, j, half(a))
        print('level', level, flush=True)


def far_picture(x, z, s, plain):
    """Ground without photography: the colour of the base where it has one, else a hazy plain; the sea stays water."""
    from base import H, STEP, W
    rgb, wet = np.load(CACHE/'base_rgb.npy', mmap_mode='r'), np.load(CACHE/'far_w.npy', mmap_mode='r')
    a = plain.copy()
    q = s/512
    ii, jj = ((x-X0+(np.arange(512)+.5)*q)/STEP).astype(int), ((z-Z0+(np.arange(512)+.5)*q)/STEP).astype(int)
    u, v = np.nonzero(ii < W)[0], np.nonzero(jj < H)[0]
    if len(u) and len(v):
        c = np.asarray(rgb[jj[v]][:, ii[u]])
        t = a[v[0]:v[-1]+1, u[0]:u[-1]+1]
        t[..., :3][c[..., 3] > 0] = c[..., :3][c[..., 3] > 0]
    fi, fj = np.minimum((ii*STEP+512)//1024, wet.shape[1]-1), np.minimum((jj*STEP+512)//1024, wet.shape[0]-1)
    a[..., 3] = 255*(wet[fj][:, fi] == 0)
    return a


def same_picture(k):
    """The published tile in place of the new one where both show the same (blurred: within 1.3 grey levels, the coast unmoved).

    The first map was packed less tightly; its files are sharper and are already on the server."""
    old, new = CACHE/'published/img'/k, PICTURES/k
    if old.read_bytes() == new.read_bytes():
        return 0
    a, b = (Image.open(f).convert('RGBA') for f in (old, new))
    if a.size != b.size:
        return 0
    a, b = (np.asarray(m.filter(ImageFilter.BoxBlur(4)), float)[8:-8, 8:-8] for m in (a, b))
    d, land = np.abs(a-b), np.minimum(a[..., 3], b[..., 3]) > 250
    if (d[..., 3] > 40).mean() > .005 or land.any() and (d[..., :3][land].mean() > 1.3 or np.percentile(d[..., :3][land].max(-1), 99.5) > 8):
        return 0
    tmp = new.with_suffix('.tmp')
    shutil.copyfile(old, tmp)
    grown = tmp.stat().st_size-new.stat().st_size
    os.replace(tmp, new)
    return grown


def keep(jobs):
    for level in (7, 8):
        names = [f'{level}/{f.name}' for f in sorted((CACHE/f'published/img/{level}').glob('*.webp')) if (PICTURES/f'{level}'/f.name).exists()
                 and not (level == 8 and tuple(map(int, f.stem.split('_'))) in sharp())]
        with mp.Pool(jobs) as pool:
            grown = pool.map(same_picture, names, 32)
        print(f'level {level}: {sum(g != 0 for g in grown)} of {len(names)} published tiles kept, {sum(grown)/1e6:+.1f} MB', flush=True)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('stage', choices=('native', 'near', 'top', 'keep'))
    cli.add_argument('--west', type=float, default=20)
    cli.add_argument('--east', type=float, default=50)
    cli.add_argument('--jobs', type=int, default=6)
    cli.add_argument('--streams', type=int, default=14)
    args = cli.parse_args()
    {'keep': lambda: keep(args.jobs), 'top': top, 'near': lambda: near(args.jobs),
     'native': lambda: native(args.west, args.east, args.jobs, args.streams)}[args.stage]()


if __name__ == '__main__':
    main()
