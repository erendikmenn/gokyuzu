"""The country's 64 m base: heights, inland water, coast and a colour mosaic on one grid. Everything from level 8 up is cut
from it; finer tiles sample the same height function (`surface`), so neighbours of different levels meet.

  python tools/geo/tr/base.py water rgb dry height    (in this order; results: TR_CACHE/base_*.npy, water.pickle)

Heights: Copernicus DEM GLO-30 (GLO-90 outside the country), a light blur against canopy and roofs, sea at 0, every lake
and reservoir flat at its own level. A reservoir younger than the DEM (2011-2015: Ilısu, Yusufeli …) is filled to the
height of the ground along its mapped shore.
"""
import argparse
from functools import lru_cache
import json
import math
import multiprocessing as mp
import os
import pickle
import sys
import zipfile

import numpy as np
from numpy.lib.format import open_memmap
from rasterio import Affine
import rasterio
from rasterio.features import rasterize
from rasterio.warp import reproject, Resampling
from scipy import ndimage as nd
import shapely
from shapely import STRtree, box, wkb

from common import CACHE, CRS, E0, N0, ROOT, X0, Z0, geographic, local

STEP = 64
BLOCK = 1024                         # samples per block edge (65,536 m)
COLS, ROWS = 31, 20                  # x to 1,705,984, z to 974,848: as far as there are level 5 tiles
W, H = COLS*BLOCK, ROWS*BLOCK
MINLAKE = 60000                      # m²: smaller waters stay in the photograph
RIVERS = {'river', 'canal', 'stream', 'ditch', 'drain', 'rapids', 'lock', 'moat', 'fish_pass', 'stream_pool', 'wastewater',
          'basin', 'salt_pool', 'swimming_pool', 'pool', 'havuz', 'fountain', 'reflecting_pool', 'dry_lake'}


# ---- elevation model ------------------------------------------------------------------------------------------------
@lru_cache(24)
def dem_tile(lat, lon):
    f = CACHE/'dem'/f'{lat}_{lon}.tif'
    if not f.exists():
        return None
    with rasterio.open(f) as src:
        return src.read(1)


def dem_window(lon0, lat0, lon1, lat1, per):
    """Mosaic of the cells with `per` samples a degree. (values, valid, transform)"""
    i0, i1 = math.floor(lon0*per)-4, math.ceil(lon1*per)+4
    j0, j1 = math.floor(-lat1*per)-4, math.ceil(-lat0*per)+4
    a = np.zeros((j1-j0, i1-i0), 'float32')
    ok = np.zeros(a.shape, bool)
    for lat in range(math.floor(-j1/per), math.floor(-j0/per)+1):
        for lon in range(math.floor(i0/per), math.floor(i1/per)+1):
            t = dem_tile(lat, lon)
            if t is None or t.shape[0] != per:
                continue
            x, y = lon*per-i0, -(lat+1)*per-j0
            u, v = max(0, x), max(0, y)
            p, q = min(a.shape[1], x+per), min(a.shape[0], y+per)
            if p > u and q > v:
                a[v:q, u:p] = t[v-y:q-y, u-x:p-x]
                ok[v:q, u:p] = True
    # sample centres lie on the whole fractions of a degree
    return a, ok, Affine(1/per, 0, (i0-.5)/per, 0, -1/per, -(j0-.5)/per)


def surface(x0, z0, step, nx, nz, blur=.8, kernel=Resampling.bilinear):
    """DEM heights at the vertices (x0 + i step, z0 + j step). Sea and cells without data: 0."""
    pts = [geographic(x0+u*nx*step, z0+v*nz*step) for u in (0, .5, 1) for v in (0, .5, 1)]
    lon, lat = zip(*pts)
    dst = Affine(step, 0, x0+E0-step/2, 0, -step, N0-z0+step/2)
    out, done = np.zeros((nz, nx), 'float32'), np.zeros((nz, nx), bool)
    for per in (1200, 3600):         # the fine model over the coarse one
        a, ok, tr = dem_window(min(lon)-.01, min(lat)-.01, max(lon)+.01, max(lat)+.01, per)
        if not ok.any():
            continue
        if blur:                     # cells without data (sea) neither lower nor raise their neighbours
            s = blur if per == 3600 else blur/2
            weight = nd.gaussian_filter(ok.astype('float32'), s)
            a = np.where(ok, nd.gaussian_filter(a, s)/np.maximum(weight, 1e-3), 0)
        both = np.zeros((2, nz, nx), 'float32')
        reproject(np.stack([a, ok.astype('float32')]), both, src_transform=tr, src_crs='EPSG:4326', dst_transform=dst,
                  dst_crs=CRS, resampling=kernel, num_threads=1)
        # the outermost half sample of a model counts where nothing better covers it
        hit = both[1] > (.999 if per == 3600 and done.any() else .01)
        rim = (both[1] > .01) & ~done
        hit |= rim
        out[hit] = both[0][hit]/both[1][hit]
        done |= hit
    return out


# ---- water -----------------------------------------------------------------------------------------------------------
def project(geometry):
    return shapely.transform(geometry, lambda p: np.column_stack(local(p[:, 0], p[:, 1])))


def survey():
    for name in ('turkey', 'cyprus'):
        with (CACHE/'osm'/f'{name}.pickle').open('rb') as f:
            yield name, pickle.load(f)


def make_water():
    """Land polygons and lakes in game metres."""
    folder = CACHE/'land'
    shp = folder/'land-polygons-split-4326/land_polygons.shp'
    if not shp.exists():
        with zipfile.ZipFile(CACHE/'land.zip') as z:
            z.extractall(folder)
    os.environ['GEO_REGION'] = 'ist'
    sys.path.insert(0, str(ROOT/'tools/geo'))
    from terrain_water import read_shp_polygons
    raw = read_shp_polygons(str(shp), (21, 30, 49, 47))
    land = [project(p) for p in raw]
    land = [p if p.is_valid else p.buffer(0) for p in land]
    print('land polygons', len(land), flush=True)
    lakes = []
    for name, data in survey():
        for t, blob in data['areas']:
            if t.get('boundary') or t.get('aeroway') or t.get('natural') in ('bay', 'wetland', 'coastline') or t.get('place'):
                continue
            if t.get('water') in RIVERS or t.get('intermittent') == 'yes' or not (t.get('natural') == 'water' or t.get('landuse') == 'reservoir'):
                continue
            g = project(wkb.loads(blob))
            g = g if g.is_valid else g.buffer(0)
            if g.area >= MINLAKE:
                lakes.append(dict(id=t['id'], name=t.get('name:tr') or t.get('name') or '', kind=t.get('water') or t.get('landuse') or '', shape=g))
    # the survey maps some waters twice (a relation and its outer way): keep the larger one
    lakes.sort(key=lambda r: -r['shape'].area)
    tree, drop = STRtree([r['shape'] for r in lakes]), set()
    for k, r in enumerate(lakes):
        for o in tree.query(r['shape'].representative_point().buffer(1), predicate='intersects'):
            if o < k and o not in drop:
                drop.add(k)
    lakes = [r for k, r in enumerate(lakes) if k not in drop]
    with mp.get_context('spawn').Pool(8) as pool:
        for r, (level, young) in zip(lakes, pool.imap(lake_level, [r['shape'] for r in lakes], chunksize=8)):
            r.update(level=level, young=young)
    with (CACHE/'water.pickle').open('wb') as f:
        pickle.dump(dict(land=land, lakes=lakes), f)
    print('lakes', len(lakes), 'younger than the DEM', [(r['name'], round(r['level'])) for r in lakes if r['young'] and r['shape'].area > 5e6], flush=True)


def lake_level(shape):
    """The DEM's own flat level inside, or the ground along the shore when the valley was not flooded yet."""
    x0, z0, x1, z1 = shape.bounds
    step = max(32, 32*math.ceil(max(x1-x0, z1-z0)/32/1400))
    x0, z0 = x0//step*step-4*step, z0//step*step-4*step
    nx, nz = int((x1-x0)//step)+6, int((z1-z0)//step)+6
    h = surface(x0, z0, step, nx, nz, blur=0)
    tr = Affine(step, 0, x0-step/2, 0, step, z0-step/2)
    inside = rasterize([shape], out_shape=h.shape, transform=tr).astype(bool)
    core = nd.binary_erosion(inside)
    v = h[core if core.sum() > 8 else inside]
    if not v.size:
        v = h[[nz//2], [nx//2]]
    level = float(np.median(v))
    flat = np.mean(np.abs(v-level) < 1.2)
    if flat > .45 or v.size < 30:
        return round(level, 2), False
    ring = nd.binary_dilation(inside) & ~inside
    return round(float(np.percentile(h[ring], 35)), 2), True


@lru_cache(1)
def waters():
    with (CACHE/'water.pickle').open('rb') as f:
        d = pickle.load(f)
    return d['land'], STRtree(d['land']), d['lakes'], STRtree([r['shape'] for r in d['lakes']])


def masks(x0, z0, step, nx, nz, vertices=True, over=1):
    """(sea, lake level or nan, dry salt flat) on a vertex grid, or on pixel centres (over: subsamples per edge)."""
    land, lt, lakes, kt = waters()
    s = step/over
    off = step/2 if vertices else 0
    tr = Affine(s, 0, x0-off, 0, s, z0-off)
    area = box(x0-step, z0-step, x0+(nx+1)*step, z0+(nz+1)*step)
    shape = (nz*over, nx*over)
    hit = lt.query(area)
    dry = rasterize(((land[k], 1) for k in hit), out_shape=shape, transform=tr, dtype='uint8') if len(hit) else np.zeros(shape, 'uint8')
    near = kt.query(area)
    lake, salt = np.full(shape, np.nan, 'float32'), np.zeros(shape, bool)
    if len(near):
        ids = rasterize(((lakes[k]['shape'], n+1) for n, k in enumerate(near)), out_shape=shape, transform=tr, dtype='int32')
        levels = np.array([np.nan]+[lakes[k]['level'] for k in near], 'float32')
        lake = levels[ids]
        salt = np.array([False]+[lakes[k].get('dry', False) for k in near])[ids]
    return dry == 0, lake, salt


def shape_heights(h, sea, lake, step):
    """Flat waters, a beach instead of a wall of roofs at the sea, no shore below its lake."""
    h = h.copy()
    wet = ~np.isnan(lake)
    if sea.any():
        d = nd.distance_transform_edt(~sea)*step
        near = ~sea & ~wet & (d < 1200)
        h[near] = np.maximum(h[near], np.minimum(.8, .8*d[near]/60))
        shore = near & (d < 1.6*step) & (h < 25)
        h[shore] = np.minimum(h[shore], 1.5+.12*d[shore])
        h[sea] = 0
    if wet.any():
        d, (jj, ii) = nd.distance_transform_edt(~wet, return_indices=True)
        near = ~wet & ~sea & (d < 2.3)
        floor = lake[jj[near], ii[near]]
        low = h[near] < floor+.3
        # only a bank slightly below the water: the valley under a dam stays where it is
        h[near] = np.where(low & (h[near] > floor-6), floor+.3, h[near])
        h[wet] = lake[wet]
    return h


def block_height(k):
    i, j = k % COLS, k//COLS
    x, z = X0+i*BLOCK*STEP, Z0+j*BLOCK*STEP
    m = 24                            # shore distances need a margin
    n = BLOCK+2*m
    h = surface(x-m*STEP, z-m*STEP, STEP, n, n)
    sea, lake, dry = masks(x-m*STEP, z-m*STEP, STEP, n, n)
    h = shape_heights(h, sea, lake, STEP)[m:-m, m:-m]
    wet = (sea | ~np.isnan(lake) & ~dry)[m:-m, m:-m]
    sl = np.s_[j*BLOCK:(j+1)*BLOCK, i*BLOCK:(i+1)*BLOCK]
    np.load(CACHE/'base_h.npy', mmap_mode='r+')[sl] = h
    np.load(CACHE/'base_w.npy', mmap_mode='r+')[sl] = wet
    return k, float(h.max()), float(wet.mean())


def make_height(jobs):
    open_memmap(CACHE/'base_h.npy', mode='w+', dtype='float32', shape=(H, W)).flush()
    open_memmap(CACHE/'base_w.npy', mode='w+', dtype='uint8', shape=(H, W)).flush()
    run(block_height, jobs)


# ---- colour ------------------------------------------------------------------------------------------------------------
def block_rgb(k):
    from rasters import colour_lut, grade_colour
    i, j = k % COLS, k//COLS
    x, z = X0+i*BLOCK*STEP, Z0+j*BLOCK*STEP
    dst = Affine(STEP, 0, x+E0, 0, -STEP, N0-z)
    lon, lat = zip(*[geographic(x+u*BLOCK*STEP, z+v*BLOCK*STEP) for u in (0, .5, 1) for v in (0, .5, 1)])
    bands, seen = np.zeros((4, BLOCK, BLOCK), 'uint16'), np.zeros((BLOCK, BLOCK), bool)
    for la in range(math.floor(min(lat)), math.floor(max(lat))+1):
        for lo in range(math.floor(min(lon)), math.floor(max(lon))+1):
            f = CACHE/'rgb'/f'{la}_{lo}.tif'
            if not f.exists():
                continue
            with rasterio.open(f) as src:
                d = np.zeros_like(bands)
                reproject(rasterio.band(src, [1, 2, 3, 4]), d, dst_transform=dst, dst_crs=CRS, resampling=Resampling.average
                          if src.width > 1000 else Resampling.bilinear, num_threads=1)
            hit = d.any(axis=0)
            bands[:, hit] = d[:, hit]
            seen |= hit
    rgb = grade_colour(bands, *colour_lut())
    sl = np.s_[j*BLOCK:(j+1)*BLOCK, i*BLOCK:(i+1)*BLOCK]
    np.load(CACHE/'base_rgb.npy', mmap_mode='r+')[sl] = np.dstack([rgb, seen*255])
    return k, 0, float(seen.mean())


def make_rgb(jobs):
    open_memmap(CACHE/'base_rgb.npy', mode='w+', dtype='uint8', shape=(H, W, 4)).flush()
    run(block_rgb, jobs)


def find_dry():
    """Lakes whose photograph is a white salt flat (Tuz Gölü …): level ground, drawn as the photograph shows it."""
    with (CACHE/'water.pickle').open('rb') as f:
        d = pickle.load(f)
    rgb = np.load(CACHE/'base_rgb.npy', mmap_mode='r')
    for r in d['lakes']:
        r['dry'] = False
        x0, z0, x1, z1 = r['shape'].bounds
        i, j = max(0, int((x0-X0)//STEP)), max(0, int((z0-Z0)//STEP))
        a = rgb[j:int((z1-Z0)//STEP)+1, i:int((x1-X0)//STEP)+1]
        # a reservoir is water, also where the 2021 photograph still shows its valley
        if a.size == 0 or r['shape'].area < 4e5 or 'bara' in r['name'].lower() or r['kind'] == 'reservoir':
            continue
        inside = rasterize([r['shape']], out_shape=a.shape[:2], transform=Affine(STEP, 0, X0+i*STEP, 0, STEP, Z0+j*STEP)).astype(bool)
        inside &= a[..., 3] > 0
        if inside.sum() > 40:
            c = a[inside][:, :3].astype('float32')
            r['dry'] = bool(np.median(c.mean(axis=1)) > 118 and np.median(c[:, 0]-c[:, 2]) > -6)
    with (CACHE/'water.pickle').open('wb') as f:
        pickle.dump(d, f)
    print('dry', sorted(((round(r['shape'].area/1e6), r['name']) for r in d['lakes'] if r['dry']), reverse=True)[:40], flush=True)


def relevel(jobs):
    """Measures the lakes in the cells of the second elevation model again (after download.py filled them) and mends the base."""
    from download import SRTM
    with (CACHE/'water.pickle').open('rb') as f:
        d = pickle.load(f)
    x0, z0, x1, z1 = zip(*[(min(x), min(z), max(x), max(z)) for x, z in
                           ([[local(lo+u, la+v)[k] for u in (0, 1) for v in (0, 1)] for k in (0, 1)] for la, lo in SRTM)])
    hit = [r for r in d['lakes'] if any(r['shape'].intersects(box(*b)) for b in zip(x0, z0, x1, z1))]
    boxes = []
    with mp.get_context('spawn').Pool(jobs) as pool:
        for r, (level, young) in zip(hit, pool.imap(lake_level, [r['shape'] for r in hit])):
            if abs(level-r['level']) > .3:
                print(r['name'] or r['id'], r['level'], '->', level, flush=True)
                boxes.append([round(v) for v in r['shape'].buffer(3*STEP).bounds])
                r.update(level=level, young=young)
    if not boxes:
        return
    with (CACHE/'water.pickle.part').open('wb') as f:
        pickle.dump(d, f)
    os.replace(CACHE/'water.pickle.part', CACHE/'water.pickle')
    side = BLOCK*STEP
    blocks = {j*COLS+i for a, b, c, e in boxes for i in range(int((a-X0)//side), int((c-X0)//side)+1)
              for j in range(int((b-Z0)//side), int((e-Z0)//side)+1) if 0 <= i < COLS and 0 <= j < ROWS}
    run(block_height, jobs, sorted(blocks))
    q = 16                             # tiles.py FAR
    for name, far in (('h', 'far_h'), ('w', 'far_w')):
        a, b = np.load(CACHE/f'base_{name}.npy', mmap_mode='r'), np.load(CACHE/f'{dict(h="height", w="wet")[name]}_base.npy', mmap_mode='r+')
        c = np.load(CACHE/f'{far}.npy', mmap_mode='r+')
        for x, z, u, v in boxes:       # no published tile lies this far east
            i, j, m, n = (max(0, int((x-X0)//STEP)), max(0, int((z-Z0)//STEP)), int((u-X0)//STEP)+1, int((v-Z0)//STEP)+1)
            b[j:n, i:m] = a[j:n, i:m]
            c[-(-j//q):-(-n//q), -(-i//q):-(-m//q)] = a[-(-j//q)*q:n:q, -(-i//q)*q:m:q]
    (CACHE/'mended.json').write_text(json.dumps(boxes))
    print(len(boxes), 'lakes in', len(blocks), 'blocks; next: cells.py build --near @mended.json, tiles.py heights --near @mended.json', flush=True)


def run(task, jobs, blocks=range(COLS*ROWS)):
    with mp.get_context('spawn').Pool(jobs) as pool:
        for n, r in enumerate(pool.imap_unordered(task, blocks), 1):
            if n % 60 == 0 or n == COLS*ROWS:
                print(task.__name__, n, '/', COLS*ROWS, r, flush=True)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('stages', nargs='+', choices=('water', 'height', 'rgb', 'dry', 'relevel'))
    cli.add_argument('--jobs', type=int, default=8)
    args = cli.parse_args()
    for stage in args.stages:
        {'water': make_water, 'height': lambda: make_height(args.jobs), 'rgb': lambda: make_rgb(args.jobs), 'dry': find_dry, 'relevel': lambda: relevel(args.jobs)}[stage]()


if __name__ == '__main__':
    main()
