"""Package one terrain tree with independent, range-free sibling groups.

The İstanbul data already includes tailored waterfronts, tunnels and bridges.
The regional branch shares all of those byte-for-byte. Only its small physics
pin headers are relabelled, and the parent is stitched to the existing perimeter.
"""
import argparse
from collections import defaultdict
from functools import lru_cache
import json
import multiprocessing as mp
import os
import shutil
import struct
import sys
import zlib

import numpy as np
from scipy import ndimage as nd
from PIL import Image

from common import ROOT, DATA, X0, Z0, SIZE, IST, dump
from quadtree import OLD, TERRAIN, bounds, inherited, layout, remap, source
from rasters import BASE, INSETS, FIELDS, blend

# Reuse the shipped codec. Supply our own destination for every write.
sys.path.insert(0, str(ROOT / 'tools/geo'))
os.environ['GEO_REGION'] = 'ist'
from terrain_heightfiles import pack_group, unpack_group, TILE_BYTES, WB
from terrain_pinpack import write_index_bin


def align():
    for kind in ('height', 'water'):
        shutil.copyfile(BASE.path(kind), BASE.path('aligned_'+kind))
    h, w = BASE.array('aligned_height', 'r+'), BASE.array('aligned_water', 'r+')
    for g in INSETS:
        d = BASE.dem // g.dem
        i, j = BASE.coord(g.x, g.z, True)
        n = g.size//BASE.dem + 1
        h[j:j+n, i:i+n] = g.array('height')[::d, ::d]
        w[j:j+n, i:i+n] = g.array('water')[::d, ::d]
    # The old outer boundary is at most 32 tiles per edge at the 64 m sampling
    # resolution. Fill its edge from coarse to fine to cover unsplit ocean cells.
    x, z, width = bounds(*IST)
    left, top = BASE.coord(x, z, True)
    size = width//BASE.dem
    side = size+1
    edge = np.full((4, side), np.nan, 'float32')
    edge_w = np.zeros_like(edge)
    for level in range(6):
        files = sorted((OLD/'hz'/str(level)).glob('*_*.bin'))
        for f in files:
            col, row = map(int, f.stem.split('_'))
            n = 1 << level
            if col not in (0, (n-1)//2) and row not in (0, (n-1)//2):
                continue
            for (di, dj), tile in unpack_group(f.read_bytes()).items():
                i, j = 2*col+di, 2*row+dj
                lo, scale = struct.unpack_from('<ff', tile)
                a = np.frombuffer(tile, '<u2', 67*67, 8).reshape(67, 67)[1:-1, 1:-1]*scale + lo
                wet = np.unpackbits(np.frombuffer(tile, 'uint8', WB, 8+2*67*67))[:67*67].reshape(67, 67)[1:-1, 1:-1]
                for k, hit, idx, sel in [(0, j == 0, i, np.s_[0, :]), (1, j == n-1, i, np.s_[-1, :]),
                                         (2, i == 0, j, np.s_[:, 0]), (3, i == n-1, j, np.s_[:, -1])]:
                    if hit:
                        d = size // n
                        p = np.linspace(0, 64, d+1)
                        target = slice(idx*d, idx*d+d+1)
                        edge[k, target] = np.interp(p, np.arange(65), a[sel])
                        edge_w[k, target] = wet[sel][np.rint(p).astype(int)]
    if not np.isfinite(edge).all():
        raise ValueError('Incomplete İstanbul boundary')
    for m in range(16):
        segments = [(top-m, slice(left, left+side)), (top+size+m, slice(left, left+side)),
                    (slice(top, top+side), left-m), (slice(top, top+side), left+size+m)]
        for k, sl in enumerate(segments):
            if m == 0:
                w[sl] = edge_w[k]
                h[sl] = edge[k]
            else:
                h[sl] += (edge[k]-h[sl])*blend(1-m/16)*(w[sl] == edge_w[k])
    print('Aligned two airport grids and the four İstanbul edges', flush=True)


@lru_cache(None)
def grids(g):
    prefix = 'aligned_' if g == BASE else ''
    return g.array(prefix+'height'), g.array(prefix+'water')


def sample(key):
    x, z, side = bounds(*key)
    g = source(x, z, side)
    h, wet = grids(g)
    x0, z0 = g.coord(x, z, True)
    step = side//(64*g.dem)
    if step < 1:
        raise ValueError(f'No elevation data for {key}')
    ii = np.clip(x0 + step*np.arange(-1, 66), 0, len(h)-1)
    jj = np.clip(z0 + step*np.arange(-1, 66), 0, len(h)-1)
    pos = np.ix_(jj, ii)
    return g, h[pos], wet[pos], ii[1:-1], jj[1:-1]


def horizon(g, patch, ii, jj):
    """Sun visibility against rising terrain towards the west-southwest."""
    h = grids(g)[0]
    slope = np.zeros_like(patch)
    step = max(1, (ii[1]-ii[0])//2)
    for span in (1, 2, 4, 8, 16, 32, 64, 128):
        d = span*step
        if d*g.dem > 2600:
            break
        dz = round(.268*d)
        terrain = h[np.ix_(np.minimum(jj+dz, len(h)-1), np.maximum(ii-d, 0))]
        slope = np.maximum(slope, (terrain-patch)/(1.035*d*g.dem))
    return np.rint(blend((.425-slope)/.125)*255).astype('uint8')


def geometry_error(key, g, patch, ii, jj):
    """Maximum discrepancy to the child midpoints, including the renderer's diagonal."""
    _, _, side = bounds(*key)
    step = (ii[1]-ii[0])//2
    if not step:
        return 0
    h = grids(g)[0]
    xmid, zmid = ii[:-1]+step, jj[:-1]+step
    error = max(np.abs(h[np.ix_(jj, xmid)]-.5*(patch[:, 1:]+patch[:, :-1])).max(),
                np.abs(h[np.ix_(zmid, ii)]-.5*(patch[1:, :]+patch[:-1, :])).max(),
                np.abs(h[np.ix_(zmid, xmid)]-.5*(patch[1:, 1:]+patch[:-1, :-1])).max())
    return min(655.35, max(float(error), min(side*.0003, 80)))


def build_group(args):
    group, jobs = args
    records, tiles = [], []
    for key, (kids, img) in jobs:
        g, a, water, ii, jj = sample(key)
        p = a[1:-1, 1:-1]
        vis = horizon(g, p, ii, jj)
        error = geometry_error(key, g, p, ii, jj) if kids else 0
        lo, hi = float(a.min()), float(a.max())
        scale = max((hi-lo)/65535, 1e-6)
        wet = 2 if water.all() else int(water.any())
        heights = np.rint((a-lo)/scale).astype('<u2')
        data = (struct.pack('<ff', lo, scale)+heights.tobytes()+np.packbits(water.ravel()).tobytes()+vis.tobytes())
        assert len(data) == TILE_BYTES
        records.append([*key, int(kids), round(error, 2), round(lo, 2), round(hi, 2), wet, int(img)])
        tiles.append((*key[1:], data))
    level, i, j = group
    (TERRAIN/'hz'/str(level)/f'{i}_{j}.bin').write_bytes(pack_group(tiles))
    return records


def heights(jobs):
    groups = defaultdict(list)
    for key, flags in layout().items():
        level, i, j = key
        groups[level, i//2, j//2].append((key, flags))
    for level in {g[0] for g in groups}:
        (TERRAIN/'hz'/str(level)).mkdir(parents=True, exist_ok=True)
    d = json.loads((OLD/'index.json').read_text())
    d.update(rootSize=SIZE, rootMinX=X0, rootMinZ=Z0, boundsPerMeter=8, nodes=inherited(),
             imgLevels={'core': 10, 'mid': 8, 'far': 6})
    d.pop('core', None)
    d.pop('mid', None)
    with mp.get_context('spawn').Pool(jobs) as workers:
        for k, records in enumerate(workers.imap_unordered(build_group, sorted(groups.items()), chunksize=12)):
            d['nodes'].extend(records)
            if k % 500 == 0:
                print('Height groups', k, '/', len(groups), flush=True)
    d['nodes'].sort()
    dump(TERRAIN/'index.json', d)
    write_index_bin(d, TERRAIN)


def read_pins(path):
    b = zlib.decompress(path.read_bytes())
    n = struct.unpack_from('<I', b)[0]
    header = json.loads(b[4:4+n])
    return header, b[4+n:]


def write_pins():
    """Small independent full-depth physics groups for spawns and arrivals.

    A group is self-contained down from its nearest shared parent. Pinning never
    forces all five airports into a phone's working set before takeoff.
    """
    pins = TERRAIN/'packs/pins'
    pins.mkdir(parents=True, exist_ok=True)
    groups = []
    pin_level = 9
    cells = defaultdict(set)
    areas = []
    for apt in FIELDS:
        ends = [e for r in apt['runways'] for e in r['ends']]
        areas.append((min(e['x'] for e in ends)-1500, min(e['z'] for e in ends)-1500,
                      max(e['x'] for e in ends)+1500, max(e['z'] for e in ends)+1500))
    if (DATA/'landmarks.json').exists():
        for row in json.loads((DATA/'landmarks.json').read_text())['landmarks']:
            x, z = row['x'], row['z']
            if any(g.contains(x, z, 0) for g in INSETS):
                areas.append((x-450, z-450, x+450, z+450))
    for key in layout():
        l, i, j = key
        x, z, s = bounds(*key)
        if not any(x < u and z < v and x+s > a and z+s > b for a, b, u, v in areas):
            continue
        p = max(0, l-pin_level)
        cell = (i >> p, j >> p) if l >= pin_level else None
        cells[cell].add(key)
        if cell is not None:
            for level in range(4, min(l, pin_level)):
                cells[cell].add((level, i >> (l-level), j >> (l-level)))
    # Include all common ancestors up to the inherited square as well.
    l, i, j = IST
    cells[None] |= {(a, i >> (l-a), j >> (l-a)) for a in range(l)}

    def save(name, tiles, q, body, box=None):
        header = json.dumps(dict(q=q, tiles=tiles), separators=(',', ':')).encode()
        content = zlib.compress(struct.pack('<I', len(header))+header+body, 9)
        group = dict(key=name, file=name+'.bin', tiles=len(tiles), bytes=len(content))
        if box is not None:
            group['box'] = box
        (pins/group['file']).write_bytes(content)
        groups.append(group)

    # Two quantisations prevent delta overflow on mountainous L0 tiles while
    # retaining centimetre precision on the final local runway meshes.
    for cell, keys in cells.items():
        if cell is None:
            keys = {k for k in keys if k[0] < 4}
        body = bytearray()
        tiles = sorted(keys)
        q = .125 if cell is None else .1
        for key in tiles:
            _, h, w, *_ = sample(key)
            c = np.rint(h/q).astype('int32')
            dd = np.diff(np.diff(c, axis=1, prepend=0), axis=0, prepend=0)
            if np.abs(dd).max() > 32767:
                raise ValueError(f'Pin overflow in {key}')
            body += dd.astype('<i2').tobytes()+np.packbits(w.ravel()).tobytes()
        save('base' if cell is None else f'{cell[0]}_{cell[1]}', tiles, q, body,
             None if cell is None else list(bounds(pin_level, *cell)))

    src = OLD/'packs/pins'
    for group in json.loads((src/'index.json').read_text())['groups']:
        header, body = read_pins(src/group['file'])
        save('ist_'+group['key'], [remap(*key) for key in header['tiles']], header['q'], body, group.get('box'))
    dump(pins/'index.json', dict(version=1, level=pin_level, groups=groups))
    print(len(groups), 'terrain pin groups', round(sum(g['bytes'] for g in groups)/1e6, 2), 'MB')


def depth():
    """Shore-distance water shading. Depth is a game approximation, not a marine chart."""
    sea = BASE.array('aligned_water')[:16384:4, :16384:4].astype(bool)
    d = nd.distance_transform_edt(sea).astype('float32')*256
    d = nd.gaussian_filter(d, .62)
    channels = np.stack([np.sqrt(np.clip(d/1900, 0, 1)), np.sqrt(np.clip(d/2000, 0, 1)),
                         np.zeros_like(d)], axis=2)
    image = Image.fromarray(np.rint(channels*255).astype('uint8'))
    x, z, n = bounds(*IST)
    ist_depth = Image.open(OLD/'water_depth.png').convert('RGB').resize((n//256, n//256), Image.Resampling.BOX)
    image.paste(ist_depth, ((x-X0)//256, (z-Z0)//256))
    (TERRAIN/'packs').mkdir(parents=True, exist_ok=True)
    image.save(TERRAIN/'water_depth.png', optimize=True)
    for res in (1024, 2048):
        image.resize((res, res), Image.Resampling.BOX).save(TERRAIN/'packs'/f'water_depth_{res}.png', optimize=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('stage', choices=('align', 'heights', 'pins', 'depth', 'all'), nargs='?', default='all')
    parser.add_argument('--jobs', type=int, default=5)
    opts = parser.parse_args()
    if opts.stage in ('align', 'all'):
        align()
    if opts.stage in ('heights', 'all'):
        heights(opts.jobs)
    if opts.stage in ('pins', 'all'):
        write_pins()
    if opts.stage in ('depth', 'all'):
        depth()


if __name__ == '__main__':
    main()
