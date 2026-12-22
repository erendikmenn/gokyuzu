"""Street lights of the whole country for the night, from OpenStreetMap.

  python tools/geo/tr/lights.py read <turkey.osm.pbf> <cyprus.osm.pbf>     lit roads and buildings in game metres (TR_CACHE/lights)
  python tools/geo/tr/lights.py bake                                      assets/tr/terrain/night/ and the night_lights pair

Two rings of light follow the camera (src/world-sf/night_rings.js): 24 m per texel in a 49 km square and 96 m in a 197 km
square, cut from 512 px tiles. Beyond them a picture of the whole country (night_lights.png). The coarser ones are the mean
of the finest, as the graphics card would make them. Classes and weights are those of tools/geo/night_lights.py.
"""
import argparse
from functools import lru_cache
import json
import math
import multiprocessing as mp
import os
from pathlib import Path
import sys
import zlib

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

from common import CACHE, OUT, REGION, ROOT, X0, Z0, local

sys.path.insert(0, str(ROOT/'tools/geo'))
from night_lights import ROADS

FOLDER = CACHE/'lights'
KINDS = list(ROADS)


def read(paths):
    """One pass per extract: road vertices (float32 x, z), their first index and class; one point per building."""
    import osmium
    from osmium.filter import KeyFilter
    FOLDER.mkdir(parents=True, exist_ok=True)
    for path in map(Path, paths):
        code = {k: n for n, k in enumerate(KINDS)}
        from array import array
        xy, first, kind, homes = array('d'), array('q'), array('B'), array('d')
        source = osmium.FileProcessor(str(path)).with_locations().with_filter(KeyFilter('highway', 'building'))
        for o in source:
            if not o.is_way():
                continue
            t, h = o.tags, o.tags.get('highway')
            if h in code:
                if t.get('tunnel') in ('yes', 'building_passage', 'culvert') or t.get('covered') == 'yes' or t.get('layer', '0').startswith('-'):
                    continue
                pts = [(n.location.lon, n.location.lat) for n in o.nodes if n.location.valid()]
                if len(pts) > 1:
                    first.append(len(xy)//2)
                    kind.append(code[h])
                    for p in pts:
                        xy.extend(p)
            elif t.get('building', 'no') != 'no':
                n = o.nodes[0]
                if n.location.valid():
                    homes.extend((n.location.lon, n.location.lat))
        name = path.name.split('-')[0]
        p, b = (np.frombuffer(a, 'f8').reshape(-1, 2) for a in (xy, homes))
        np.savez(FOLDER/f'{name}.npz', points=np.column_stack(local(p[:, 0], p[:, 1])).astype('float32'), first=np.frombuffer(first, 'q'),
                 kind=np.frombuffer(kind, 'B'), homes=np.column_stack(local(b[:, 0], b[:, 1])).astype('float32'))
        print(name, len(kind), 'roads', len(p), 'points', len(b), 'buildings', flush=True)


T, CELL, WIDE = 512, 24, 4            # tile size, metres per texel, texels of the fine ring in one of the wide
SPAN = T*CELL                          # 12,288 m
BLOCK = 8                              # tiles drawn at once
STREETS = {'residential', 'living_street', 'pedestrian'}
DENSE = 4.0                            # buildings in a 24 m cell that count as fully built up


@lru_cache(1)
def data():
    out = []
    for f in sorted(FOLDER.glob('*.npz')):
        d = np.load(f)
        p, first = d['points'], d['first']
        ends = np.append(first[1:], len(p))
        lo, hi = np.minimum.reduceat(p, first), np.maximum.reduceat(p, first)
        homes = d['homes']
        out.append((p, first, ends, d['kind'], lo, hi, homes[np.argsort(homes[:, 1])]))
    return out


def glow(count):
    """The built-up density of night_lights.py with one scale for the whole country."""
    v = np.clip(np.log1p(count)/math.log1p(DENSE), 0, 1)
    return nd.gaussian_filter(v, 1.5)


def block(k):
    """Draws BLOCK x BLOCK tiles; returns their wide-ring texels (mean of the stored values)."""
    a, b = k
    pad = 32
    n = BLOCK*T+2*pad
    x0, z0 = X0+a*BLOCK*SPAN-pad*CELL, Z0+b*BLOCK*SPAN-pad*CELL
    s = 2/CELL                         # drawn at twice the density
    layers, count = {}, np.zeros((n, n), 'float32')
    for p, first, ends, kind, lo, hi, homes in data():
        hit = np.nonzero((hi[:, 0] > x0) & (lo[:, 0] < x0+n*CELL) & (hi[:, 1] > z0) & (lo[:, 1] < z0+n*CELL))[0]
        for r in hit:
            name = KINDS[kind[r]]
            lamp = (*ROADS[name], name in STREETS)
            if lamp not in layers:
                i = Image.new('L', (2*n, 2*n), 0)
                layers[lamp] = i, ImageDraw.Draw(i)
            layers[lamp][1].line(((p[first[r]:ends[r]]-(x0, z0))*s).ravel().tolist(), fill=255, width=lamp[2])
        u, v = np.searchsorted(homes[:, 1], (z0, z0+n*CELL))
        h = homes[u:v]
        h = h[(h[:, 0] >= x0) & (h[:, 0] < x0+n*CELL)]
        np.add.at(count, (((h[:, 1]-z0)/CELL).astype(int), ((h[:, 0]-x0)/CELL).astype(int)), 1)
    out = np.zeros((n, n, 2), 'float32')
    homes_near = count.copy()
    for lamp, (img, _) in layers.items():
        ch, w, _, street = lamp
        c = 0 if ch == 'R' else 1
        v = np.asarray(img.reduce(2), 'float32')/255
        out[..., c] = np.maximum(out[..., c], v*w)
        if street:                     # (a village whose houses nobody has drawn yet still has its streets)
            homes_near += .35*v
    # Lamps stand where people live: the road between two villages is dark, a trunk road only shows its traffic.
    near = nd.gaussian_filter(homes_near, 9)
    town = np.clip((near-.004)/.03, 0, 1)
    town = town*town*(3-2*town)
    out[..., 0] *= town
    out[..., 1] *= .22+.78*town
    spill = nd.gaussian_filter(out[..., 0], 1.2)
    out[..., 0] = np.clip(out[..., 0]*.75+spill*.6, 0, 1)+.2*glow(count)
    v = np.rint(np.sqrt(np.clip(out, 0, 1))[pad:-pad, pad:-pad]*31).astype('uint8')
    made = 0
    for j in range(BLOCK):
        for i in range(BLOCK):
            made += write('0', a*BLOCK+i, b*BLOCK+j, v[j*T:(j+1)*T, i*T:(i+1)*T])
    m = BLOCK*T//WIDE
    return a, b, v.reshape(m, WIDE, m, WIDE, 2).mean(axis=(1, 3)), made


def write(ring, i, j, v):
    """Five bits per value, the two colours one after the other, deflated. A dark tile has no file."""
    f = OUT/'terrain/night'/ring/f'{i}_{j}.bin'
    if not v.any():
        f.unlink(missing_ok=True)
        return 0
    data = zlib.compress(np.moveaxis(v, 2, 0).tobytes(), 9)
    f.with_suffix('.part').write_bytes(data)
    os.replace(f.with_suffix('.part'), f)
    return len(data)


def bake(jobs):
    side = BLOCK*SPAN
    r = REGION['local']
    ai, bi = range(int((r['minX']-X0)//side), int((r['maxX']-X0)//side)+1), range(int((r['minZ']-Z0)//side), int((r['maxZ']-Z0)//side)+1)
    m = BLOCK*T//WIDE
    wide = np.zeros((bi.stop*m, ai.stop*m, 2), 'float16')
    for ring in '01':
        (OUT/'terrain/night'/ring).mkdir(parents=True, exist_ok=True)
    size = 0
    with mp.get_context('spawn').Pool(jobs) as pool:
        for n, (a, b, v, made) in enumerate(pool.imap_unordered(block, [(a, b) for b in bi for a in ai]), 1):
            wide[b*m:(b+1)*m, a*m:(a+1)*m] = v
            size += made
            if n % 20 == 0:
                print('blocks', n, '/', len(ai)*len(bi), round(size/1e6, 1), 'MB', flush=True)
    np.save(FOLDER/'wide.npy', wide)
    pack()


def pack():
    """The wide ring's tiles, the list of tiles and the country picture with the Menderes coast below it."""
    wide = np.load(FOLDER/'wide.npy')
    h, w = wide.shape[0]//T, wide.shape[1]//T
    wide = np.pad(wide, ((0, -wide.shape[0] % T), (0, -wide.shape[1] % T), (0, 0)))
    size = sum(write('1', i, j, np.rint(wide[j*T:(j+1)*T, i*T:(i+1)*T]).astype('uint8')) for j in range(h+1) for i in range(w+1) if wide[j*T:(j+1)*T, i*T:(i+1)*T].size)
    folder = OUT/'terrain/night'
    lists = [sorted([int(v) for v in f.stem.split('_')] for f in (folder/ring).glob('*.bin')) for ring in '01']
    total = sum(f.stat().st_size for f in folder.glob('*/*.bin'))
    print('tiles', [len(t) for t in lists], round(total/1e6, 1), 'MB, wide ring', round(size/1e6, 1), 'MB')
    # the country at N texels across
    N, r = 2048, REGION['local']
    cell = (r['maxX']-r['minX'])/N
    rows = math.ceil((r['maxZ']-r['minZ'])/cell)
    c = CELL*WIDE
    q = cell/c
    x, z = (r['minX']-X0)/c, (r['minZ']-Z0)/c
    img = Image.new('RGB', (N, N))
    planes = [np.asarray(Image.fromarray(wide[..., k].astype('float32')).resize((N, rows), Image.Resampling.BOX, box=(x, z, x+N*q, z+rows*q)))/31 for k in (0, 1)]
    a = np.clip(np.dstack([*planes, np.zeros_like(planes[0])])*255+.5, 0, 255).astype('uint8')
    a[:2] = a[-2:] = a[:, :2] = a[:, -2:] = 0
    img.paste(Image.fromarray(a))
    # the coast (menderes/twilight.py) is carried over from the pair in use: it keeps its place in the 4096 px atlas, whose
    # upper left quarter this picture is
    old = json.loads((OUT/'terrain/night_lights.json').read_text())
    coast = old['coast']
    u, v, du, dv = (round(t*4096) for t in coast['uv'])
    if rows >= v-24:
        raise ValueError('The country reaches the coastal strip')
    with Image.open(OUT/'terrain/night_lights.png') as was:
        img.paste(was.convert('RGB').crop((u-8, v-8, u+du+8, v+dv+8)), (u-8, v-8))
    meta = dict(box=[r['minX'], r['minZ'], r['minX']+N*cell, r['minZ']+rows*cell], size=N, rows=rows, cell=cell, channels=old['channels'],
                sources=old['sources'], coast=coast, rings=dict(path='night/', tile=T, cells=[CELL, CELL*WIDE], origin=[X0, Z0], levels=31, tiles=[runs(t) for t in lists]))
    t = OUT/'terrain'
    save(t, img, meta)
    save(t/'packs/night', img.resize((N//2, N//2), Image.Resampling.BOX), {**meta, 'size': N//2, 'rows': rows/2, 'cell': cell*2})


def runs(tiles):
    """[row, first, count, ...] of the tiles that exist, row by row."""
    out, rows = [], {}
    for i, j in tiles:
        rows.setdefault(j, []).append(i)
    for j, line in sorted(rows.items()):
        line.sort()
        start = last = line[0]
        for i in [*line[1:], None]:
            if i != last+1 if i is not None else True:
                out.append([j, start, last-start+1])
                start = i
            last = i
    return [v for r in out for v in r]


def save(folder, img, meta):
    img.save(folder/'night_lights.png.part', 'PNG', optimize=True)
    os.replace(folder/'night_lights.png.part', folder/'night_lights.png')
    (folder/'night_lights.json.part').write_text(json.dumps(meta, separators=(',', ':')))
    os.replace(folder/'night_lights.json.part', folder/'night_lights.json')
    print(folder/'night_lights.png', (folder/'night_lights.png').stat().st_size)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('stage', choices=('read', 'bake', 'pack'))
    cli.add_argument('files', nargs='*')
    cli.add_argument('--jobs', type=int, default=5)
    args = cli.parse_args()
    read(args.files) if args.stage == 'read' else bake(args.jobs) if args.stage == 'bake' else pack()


if __name__ == '__main__':
    main()
