"""Height tiles, index and physics pins of the whole country, from the 64 m base (base.py) and the published cities.

  python tools/geo/tr/tiles.py freeze            once: keep the published three-city tree (hard links) in TR_CACHE/published
  python tools/geo/tr/tiles.py align heights index pins         (cells.py build between align and heights)
  python tools/geo/tr/tiles.py heights --near LTBL,LTFC          only the tiles around these fields again

What was published at level 9 and finer (Ankara, İzmir, Menderes: surveyed and hand-corrected) and İstanbul's own tree stay
byte for byte. The base is bent to meet them, so their edges close. New fields and towns get 8 m cells (cells.py). A new
field inside İstanbul's tree brings its own ground (own.json); the picture above it stays İstanbul's.
"""
import argparse
from collections import defaultdict
from functools import lru_cache
import json
import math
import multiprocessing as mp
import os
import struct
import sys
import zlib

import numpy as np
from shapely import box, prepare, union_all

from common import CACHE, DATA, IST, OUT, ROOT, ROOT_LEVEL, ROOT_SIZE, X0, Z0, bounds, dump, tile_size
from base import H, STEP, W, masks, shape_heights, surface
import cover
import treeindex

sys.path.insert(0, str(ROOT/'tools/geo'))
os.environ['GEO_REGION'] = 'ist'
from terrain_heightfiles import TILE_BYTES, WB, pack_group, unpack_group

TERRAIN = OUT/'terrain'
OLD = CACHE/'published'
ISTANBUL = ROOT/'assets/ist/terrain'
FAR = 1024                             # metres between the samples of the whole root square (levels up to 4)
LEAF = 8                               # finest level cut from the base


def freeze():
    if OLD.exists():
        raise SystemExit(f'{OLD} exists')
    for f in TERRAIN.rglob('*'):
        if f.is_file():
            t = OLD/f.relative_to(TERRAIN)
            t.parent.mkdir(parents=True, exist_ok=True)
            os.link(f, t)
    print('kept', OLD)


def decode(tile):
    lo, scale = struct.unpack_from('<ff', tile)
    h = np.frombuffer(tile, '<u2', 67*67, 8).reshape(67, 67)*scale+lo
    wet = np.unpackbits(np.frombuffer(tile, 'uint8', WB, 8+2*67*67))[:67*67].reshape(67, 67)
    return h.astype('float32'), wet


@lru_cache(64)
def group_file(folder, level, gi, gj):
    f = folder/'hz'/str(level)/f'{gi}_{gj}.bin'
    return unpack_group(f.read_bytes()) if f.exists() else {}


def old_tile(level, i, j):
    """Heights and water of a published tile (67 x 67), or None."""
    if cover.shared(level, i, j):
        d = level-IST[0]
        level, i, j, folder = d, i-(IST[1] << d), j-(IST[2] << d), ISTANBUL
    else:
        folder = OLD
    t = group_file(folder, level, i >> 1, j >> 1).get((i & 1, j & 1))
    return None if t is None else decode(t)


# ---- the base meets the published tiles --------------------------------------------------------------------------------
def smooth(x):
    x = np.clip(x, 0, 1)
    return x*x*(3-2*x)


def align():
    """Published ground at the base's vertices, faded into the new model over a kilometre."""
    from scipy import ndimage as nd
    h, w = np.load(CACHE/'base_h.npy'), np.load(CACHE/'base_w.npy')
    known = np.zeros(h.shape, bool)
    keep = [k for k, r in cover.published().items() if k[0] == 8 and r[3] and not cover.shared(*k)]
    x, z, s = bounds(*IST)
    n = s//tile_size(8)
    a, b = (x-X0)//tile_size(8), (z-Z0)//tile_size(8)
    keep += [(8, a+i, b+j) for i in range(n) for j in range(n)]
    ist = {tuple(r[:3]): r for r in json.loads((ISTANBUL/'index.json').read_text())['nodes']}
    for level, i, j in keep:
        k, (t, up) = level, (None, 0)
        while t is None:               # open sea is not split down to level 8 there
            t = old_tile(k, i >> up, j >> up)
            if t is None:
                k, up = k-1, up+1
        hh, ww = (v[1:-1, 1:-1] for v in t)
        if up:
            q, m = 1 << up, 64 >> up
            u, v = (i & q-1)*m, (j & q-1)*m
            hh, ww = (np.repeat(np.repeat(c[v:v+m+1, u:u+m+1], q, 0), q, 1)[:65, :65] for c in (hh, ww))
        jj, ii = j*64, i*64
        h[jj:jj+65, ii:ii+65], w[jj:jj+65, ii:ii+65], known[jj:jj+65, ii:ii+65] = hh, ww, True
    raw, wet = np.load(CACHE/'base_h.npy', mmap_mode='r'), np.load(CACHE/'base_w.npy', mmap_mode='r')
    areas, count = nd.label(nd.binary_dilation(known[::16, ::16], iterations=2))
    for sl in nd.find_objects(areas):
        sl = tuple(slice(max(0, s.start*16-32), min(m, s.stop*16+48)) for s, m in zip(sl, h.shape))
        k = known[sl]
        d, (jj, ii) = nd.distance_transform_edt(~k, return_indices=True)
        near = ~k & (d < 17)
        gap = (h[sl]-raw[sl])[jj[near], ii[near]]
        dry = (wet[sl][near] == 0) & (w[sl][jj[near], ii[near]] == 0)
        hh = h[sl]
        hh[near] += gap*smooth(1-d[near]/17)*dry
    for end in ('', '_base'):
        np.save(CACHE/f'height{end}.npy', h)
        np.save(CACHE/f'wet{end}.npy', w)
    print('aligned', len(keep), 'published tiles in', count, 'places, largest', round(float(np.abs(h[known]-raw[known]).max()), 1), 'm', flush=True)
    far(h, w)


def far_row(k):
    """A band of the far grid outside the base: elevation model where there is one, a low plain elsewhere."""
    n = ROOT_SIZE//FAR+1
    rows = min(64, n-k)
    a, w = np.zeros((rows, n), 'float32'), np.zeros((rows, n), 'uint8')
    for i in range(0, n, 128):
        m = min(128, n-i)
        x, z = X0+i*FAR, Z0+k*FAR
        if x+(m-1)*FAR < X0+(W-1)*STEP and z+(rows-1)*FAR < Z0+(H-1)*STEP:
            continue
        t = surface(x, z, FAR, m, rows, blur=2.5)
        sea, *_ = masks(x, z, FAR, m, rows)
        if z > 1050000 or x > 1650000:    # past the survey's land polygons
            sea &= False
        t[~sea] = np.maximum(t[~sea], 25)
        t[sea] = 0
        a[:, i:i+m], w[:, i:i+m] = t, sea
    return k, a, w


def far(h, w):
    n = ROOT_SIZE//FAR+1
    a, b = np.zeros((n, n), 'float32'), np.zeros((n, n), 'uint8')
    with mp.get_context('spawn').Pool(6) as pool:
        for k, t, s in pool.imap_unordered(far_row, range(0, n, 64)):
            a[k:k+len(t)], b[k:k+len(t)] = t, s
    q = FAR//STEP
    hh, ww = h[::q, ::q], w[::q, ::q]
    a[:hh.shape[0], :hh.shape[1]], b[:ww.shape[0], :ww.shape[1]] = hh, ww
    np.save(CACHE/'far_h.npy', a)
    np.save(CACHE/'far_w.npy', b)
    print('far grid', a.shape, flush=True)


# ---- tiles -------------------------------------------------------------------------------------------------------------
@lru_cache(1)
def grids():
    return {n: np.load(CACHE/f'{n}.npy', mmap_mode='r') for n in ('height', 'wet', 'height_base', 'wet_base', 'far_h', 'far_w') if (CACHE/f'{n}.npy').exists()}


def window(level, i, j, pad=1, half=False):
    """(heights, water) at the tile's vertices with `pad` samples around it; half: at twice the density."""
    g, size = grids(), tile_size(level)
    step, n = size//64, 65
    if half:
        step, n = step//2, 129
    fine = level >= 5 or (step >= STEP and (i+1)*size+pad*step < W*STEP and (j+1)*size+pad*step < H*STEP)
    a, w, d = (g['height'], g['wet'], STEP) if fine else (g['far_h'], g['far_w'], FAR)
    q = step//d
    if q < 1:
        return None
    ii = np.clip(i*size//d+q*np.arange(-pad, n+pad), 0, a.shape[1]-1)
    jj = np.clip(j*size//d+q*np.arange(-pad, n+pad), 0, a.shape[0]-1)
    if q == 1:
        sl = np.s_[jj[0]:jj[-1]+1, ii[0]:ii[-1]+1]
        if a[sl].shape == (len(jj), len(ii)):
            return np.asarray(a[sl]), np.asarray(w[sl])
    return a[jj][:, ii], w[jj][:, ii]


def sun(h, step, pad):
    """Visibility of the low western sun (20° above 255°) at the inner vertices of a padded patch."""
    n = h.shape[0]-2*pad
    here = h[pad:-pad, pad:-pad]
    slope = np.zeros_like(here)
    d = 1
    while d*step <= 2600 and d <= pad:
        dz = round(.268*d)
        slope = np.maximum(slope, (h[pad+dz:pad+dz+n, pad-d:pad-d+n]-here)/(1.035*d*step))
        d *= 2
    return np.rint(smooth((.425-slope)/.125)*255).astype('uint8')


def deviation(p, m):
    """Largest distance between a tile's triangles and its children's extra vertices m (129 x 129)."""
    q = np.empty_like(m)
    q[::2, ::2] = p
    q[::2, 1::2] = .5*(p[:, 1:]+p[:, :-1])
    q[1::2, ::2] = .5*(p[1:]+p[:-1])
    q[1::2, 1::2] = .5*(p[1:, 1:]+p[:-1, :-1])
    return float(np.abs(q-m).max())


GRAIN = {9: .06, 10: .03, 11: .012, 12: .01}      # metres a height is rounded to (levels up to 8: 12.5 cm)


def record(level, h, w, vis):
    lo, hi = float(h.min()), float(h.max())
    grain = GRAIN.get(level, .125)
    lo = math.floor(lo/grain)*grain
    scale = max(grain, (hi-lo)/65535)
    v = np.rint((h-lo)/scale).astype('<u2')
    data = struct.pack('<ff', lo, scale)+v.tobytes()+np.packbits(w.ravel().astype('uint8')).tobytes()+vis.tobytes()
    assert len(data) == TILE_BYTES
    return data, lo, hi, (2 if w.all() else int(w.any()))


def bake(level, i, j, kids):
    """(record bytes, error, lowest, highest, water) of a new tile"""
    if level > LEAF:
        import cells
        h, w, vis, err = cells.tile(level, i, j, kids)
    else:
        step = tile_size(level)//64
        pad = 1 if step > 1300 else 2 if step > 1000 else min(32, 2600//step)
        a, b = window(level, i, j, pad)
        s = np.s_[pad-1:len(a)-pad+1, pad-1:len(a)-pad+1]
        h, w, vis, err = a[s], b[s], sun(a, step, pad), 0
        if kids:
            fine = window(level, i, j, 0, half=True) if level < LEAF else None
            if fine is None and level == LEAF:
                import cells
                fine = cells.middle(i, j)
            err = deviation(h[1:-1, 1:-1], fine[0]) if fine is not None else 90
            err = max(err, min(tile_size(level)*.0003, 80))
    data, lo, hi, wet = record(level, h, w, vis)
    return data, round(err, 2), round(lo, 2), round(hi, 2), wet


def group(args):
    (level, gi, gj), jobs = args
    import cells
    rows, tiles, old = [], [], cover.published()
    raw = group_file(OLD, level, gi, gj)
    for (i, j), kids in jobs:
        was = old.get((level, i, j))
        if level > LEAF and was and (i & 1, j & 1) in raw and kids == bool(was[3]) and not cells.touched(level, i, j):
            tiles.append((i, j, raw[i & 1, j & 1]))
            rows.append([level, i, j, int(kids), was[4], was[5], was[6], was[7], 0])
            continue
        data, err, lo, hi, wet = bake(level, i, j, kids)
        tiles.append((i, j, data))
        rows.append([level, i, j, int(kids), err, lo, hi, wet, 0])
    f = TERRAIN/'hz'/str(level)/f'{gi}_{gj}.bin'
    data = pack_group([(i, j, bytes(t)) for i, j, t in tiles])
    tmp = f.with_suffix('.tmp')
    tmp.write_bytes(data)
    os.replace(tmp, f)
    return rows, len(data), (level, gi, gj)


@lru_cache(1)
def guest_nodes():
    """key -> has children, for the ground of new fields inside İstanbul's tree (levels 8 to 11)."""
    import cells
    if not cover.guests():
        return {}
    area = union_all([cover.runway_area(f, cover.OWN) for f in cover.guests()])
    prepare(area)
    theirs = {tuple(r[:3]): r for r in inherited()}
    out = {}

    def visit(key):
        level, i, j = key
        kids = bool(theirs[key][3]) if key in theirs else False
        if level < 11 and area.intersects(cover.square(key)):
            kids = True
        out[key] = kids
        if kids:
            for q in range(4):
                k = (level+1, 2*i+(q & 1), 2*j+(q >> 1))
                if k not in theirs or area.intersects(cover.square(k)):
                    visit(k)
    for k in [(8, i, j) for i, j in sorted(cells.guest_cells())]:
        if area.intersects(cover.square(k)):
            if k not in theirs:
                raise SystemExit(f'İstanbul has no level 8 tile at {k}')
            visit(k)
    return out


def heights(jobs, near=''):
    nodes = cover.layout(rough_tiles())
    guests = guest_nodes()
    dump(CACHE/'own.json', sorted(guests))
    own.cache_clear()
    nodes.update(guests)
    groups = defaultdict(list)
    for (level, i, j), kids in sorted(nodes.items()):
        groups[level, i >> 1, j >> 1].append(((i, j), kids))
    kept = []
    if near:                           # every ancestor too: its error and its vertices follow the new ground
        areas = cover.places(near, 6500)
        def hit(g):
            return any(a.intersects(box(X0+2*g[1]*s, Z0+2*g[2]*s, X0+2*(g[1]+1)*s, Z0+2*(g[2]+1)*s)) for s in (tile_size(g[0]),) for a in areas)
        everything, groups = set(groups), {g: v for g, v in groups.items() if hit(g)}
        kept = [r for r in json.loads((CACHE/'nodes.json').read_text()) if (r[0], r[1] >> 1, r[2] >> 1) not in groups]
        if {tuple(r[:3]) for r in kept} != {k for k in nodes if (k[0], k[1] >> 1, k[2] >> 1) not in groups}:
            raise SystemExit('the tree changed elsewhere: bake all heights')
    for level in {g[0] for g in groups}:
        (TERRAIN/'hz'/str(level)).mkdir(parents=True, exist_ok=True)
    rows, size, done = kept, defaultdict(int), set(groups) if not near else everything
    with mp.get_context('spawn').Pool(jobs) as pool:
        for k, (r, n, key) in enumerate(pool.imap_unordered(group, sorted(groups.items()), chunksize=24), 1):
            rows += r
            size[key[0]] += n
            if k % 3000 == 0 or k == len(groups):
                print('height groups', k, '/', len(groups), round(sum(size.values())/1e6), 'MB', flush=True)
    for f in (TERRAIN/'hz').glob('*/*.bin'):      # groups of the smaller tree that no longer exist
        key = (int(f.parent.name), *map(int, f.stem.split('_')))
        if key not in done:
            f.unlink()
    dump(CACHE/'nodes.json', rows)
    print('MB per level', {k: round(v/1e6, 1) for k, v in sorted(size.items())}, flush=True)


def rough_tiles():
    f = CACHE/'rough.json'
    return [tuple(k) for k in json.loads(f.read_text())] if f.exists() else []


# ---- index -------------------------------------------------------------------------------------------------------------
def inherited():
    d = json.loads((ISTANBUL/'index.json').read_text())
    if (d['rootMinX'], d['rootMinZ'], d['rootSize']) != bounds(*IST):
        raise ValueError('İstanbul no longer fits a complete subtree')
    return [[l+IST[0], i+(IST[1] << l), j+(IST[2] << l), *r] for l, i, j, *r in d['nodes']]


def index():
    """index.bin from the baked tiles, İstanbul's tree and the pictures on disk."""
    rows = json.loads((CACHE/'nodes.json').read_text())
    pictures = {(int(f.parent.name), *map(int, f.stem.split('_'))) for f in (TERRAIN/'img').glob('*/*.webp')}
    for r in rows:
        r[8] = int(tuple(r[:3]) in pictures)
    spare = pictures-{tuple(r[:3]) for r in rows}
    head = {k: v for k, v in json.loads((OLD/'index.json').read_text()).items() if k not in ('nodes', 'boundsPerMeter', 'nodeFields', 'heightFormat', 'imgFormat')}
    head.update(rootSize=ROOT_SIZE, rootMinX=X0, rootMinZ=Z0, imgLevels={'core': 10, 'mid': 8, 'far': 7, 'budget': 10})
    extra = CACHE/'depth.json'
    if extra.exists():
        head.pop('depthInset', None)
        head.update(json.loads(extra.read_text()))
    pictured = {tuple(r[:3]): r[8] for r in inherited()}
    for r in rows:
        if tuple(r[:3]) in own():
            r[8] = pictured.get(tuple(r[:3]), 0)
    if own():
        head['ownGround'] = sorted(own())
    d = dict(head, nodes=rows+[r for r in inherited() if tuple(r[:3]) not in own()])
    dump(TERRAIN/'index.json.tmp', d)
    os.replace(TERRAIN/'index.json.tmp', TERRAIN/'index.json')
    treeindex.write(d, TERRAIN)
    print('pictures', len(pictures), 'without a tile', len(spare))


def baked(level, i, j):
    """(heights, water) of a tile of the finished tree."""
    if cover.shared(level, i, j) and (level, i, j) not in own():
        return old_tile(level, i, j)
    t = group_file(TERRAIN, level, i >> 1, j >> 1).get((i & 1, j & 1))
    return None if t is None else decode(t)


@lru_cache(1)
def own():
    """Tiles inside İstanbul's shared tree whose ground this map grades itself (new airfields there)."""
    f = CACHE/'own.json'
    return {tuple(k) for k in json.loads(f.read_text())} if f.exists() else set()


PIN = 8                                # one group per level 8 tile (4096 m)


def save_pins(name, tiles, q, body, box=None):
    header = json.dumps(dict(q=q, tiles=[list(k) for k in tiles]), separators=(',', ':')).encode()
    data = zlib.compress(struct.pack('<I', len(header))+header+body, 9)
    f = TERRAIN/'packs/pins'/f'{name}.bin'
    f.with_suffix('.part').write_bytes(data)
    os.replace(f.with_suffix('.part'), f)
    return dict(key=name, file=f.name, tiles=len(tiles), bytes=len(data), **(dict(box=box) if box else {}))


def pin_group(name, tiles, q, box):
    grids = [baked(*k) for k in tiles]
    while True:                        # high mountains jump by more than 3.2 km between the vertices of the coarse tiles: coarser steps
        out = []
        for h, w in grids:
            d = np.diff(np.diff(np.rint(h/q).astype('int32'), axis=1, prepend=0), axis=0, prepend=0)
            if np.abs(d).max() > 32767:
                break
            out.append(d.astype('<i2').tobytes()+np.packbits(w.ravel()).tobytes())
        else:
            return save_pins(name, tiles, q, b''.join(out), box)
        q *= 2


def pins(jobs):
    """Ground under the airfields and landmarks at full depth, one small file per 4 km square: runways, stands and models
    stand on it before the terrain around them has been drawn. A square brings its own ancestors from level 2 down."""
    nodes = {tuple(r[:3]) for r in json.loads((TERRAIN/'index.json').read_text())['nodes']}
    folder = TERRAIN/'packs/pins'
    folder.mkdir(parents=True, exist_ok=True)
    areas = [cover.runway_area(f, 1500) for f in cover.fields()]
    marks = [DATA/n for n in ('landmarks.json', 'town-landmarks.json')]
    points = [r for f in marks if f.exists() for r in json.loads(f.read_text())['landmarks']]
    areas += [box(r['x']-450, r['z']-450, r['x']+450, r['z']+450) for r in points]
    s = tile_size(PIN)
    cells = defaultdict(set)
    for a in areas:
        for i in range(int((a.bounds[0]-X0)//s), int((a.bounds[2]-X0)//s)+1):
            for j in range(int((a.bounds[1]-Z0)//s), int((a.bounds[3]-Z0)//s)+1):
                if not a.intersects(cover.square((PIN, i, j))) or cover.shared(PIN, i, j) and not any((9, 2*i+q % 2, 2*j+q//2) in own() for q in range(4)):
                    continue
                c = cells[i, j]
                c |= {(level, i >> PIN-level, j >> PIN-level) for level in range(2, PIN+1)}
                todo = [(PIN, i, j)]
                while todo:
                    level, u, v = todo.pop()
                    for q in range(4):
                        k = (level+1, 2*u+(q & 1), 2*v+(q >> 1))
                        if k in nodes and a.intersects(cover.square(k)):
                            c.add(k)
                            todo.append(k)
    top = sorted(k for k in nodes if k[0] < 2 and baked(*k) is not None)
    jobs_ = [('base', top, .25, None)]+[(f'{i}_{j}', sorted(k for k in t if k in nodes), .1, list(bounds(PIN, i, j))) for (i, j), t in sorted(cells.items())]
    with mp.get_context('spawn').Pool(jobs) as pool:
        groups = pool.starmap(pin_group, jobs_, chunksize=8)
    # İstanbul's own groups, renumbered into this tree
    src = ISTANBUL/'packs/pins'
    for g in json.loads((src/'index.json').read_text())['groups']:
        b = zlib.decompress((src/g['file']).read_bytes())
        n = struct.unpack_from('<I', b)[0]
        header = json.loads(b[4:4+n])
        tiles = [(IST[0]+level, (IST[1] << level)+i, (IST[2] << level)+j) for level, i, j in header['tiles']]
        size = 67*67*2+WB
        parts = [b[4+n+k*size:4+n+(k+1)*size] for k in range(len(tiles))]
        mine = [k for k, t in enumerate(tiles) if t not in own()]
        groups.append(save_pins('ist_'+g['key'], [tiles[k] for k in mine], header['q'], b''.join(parts[k] for k in mine), g.get('box')))
    dump(folder/'index.json', dict(version=1, level=PIN, groups=groups))
    keep = {'index.json'} | {g['file'] for g in groups}
    for f in folder.iterdir():
        if f.name not in keep:
            f.unlink()
    print(len(groups), 'pin groups', round(sum(g['bytes'] for g in groups)/1e6, 1), 'MB, base', groups[0]['bytes'], 'bytes')


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('stages', nargs='+', choices=('freeze', 'align', 'heights', 'index', 'pins'))
    cli.add_argument('--jobs', type=int, default=8)
    cli.add_argument('--near', default='', help='heights: only around these fields (ICAO, comma separated, or @boxes.json in the cache)')
    args = cli.parse_args()
    for s in args.stages:
        if s == 'heights':
            heights(args.jobs, args.near)
        else:
            pins(args.jobs) if s == 'pins' else globals()[s]()


if __name__ == '__main__':
    main()
