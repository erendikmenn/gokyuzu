"""Puts single placed structures into the installed city tiles, everything else in them untouched. See README.md.

  python tools/geo/tr/towns/add.py id ...     rows with that `id` in data/tr/city-scenes.json, or the kit of an OSM feature in
                                              data/tr/city-overrides.json

build.py makes every tile from the towns' prepared records, which are not on every machine. This takes a tile as it is installed,
drops the vertices an earlier run added for the same id (their places are kept in assets/tr/city/_cache/added.json), draws the row
with kit.py and writes the tile, its row of index.json and its obstacle raster again. The next full build draws the same row
itself, because it reads the same list.
"""
import gzip
import json
import math
import struct
import sys

import numpy as np
import meshoptimizer as mo
from shapely import Polygon, contains_xy

from townlib import DATA, OUT, dump
import city_ist as city
import city_mesh as mesh
import ground
import kit
import monuments  # noqa: F401  (its kinds)
from build import place, swap
from structures import heap, seated

CITY = OUT / 'city'


def arrays(path):
    """The vertex arrays of an installed tile as city_glb.write_glb takes them."""
    b = path.read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    js, body = json.loads(b[20:20+n]), b[28+n:]

    def view(i):
        e = js['bufferViews'][i]['extensions']['EXT_meshopt_compression']
        raw = np.frombuffer(body, np.uint8, e['byteLength'], e.get('byteOffset', 0))
        if e['mode'] == 'TRIANGLES':
            return np.asarray(mo.decode_index_buffer(e['count'], 4, raw)).ravel()
        out = np.ascontiguousarray(mo.decode_vertex_buffer(e['count'], e['byteStride'], raw))
        if e.get('filter') == 'EXPONENTIAL':
            import city_glb
            return city_glb.exp_decode(np.frombuffer(out.tobytes(), np.uint32).reshape(e['count'], -1))
        return out
    p = js['meshes'][0]['primitives'][0]
    get = lambda name: view(js['accessors'][p['attributes'][name]]['bufferView']) if name in p['attributes'] else None
    P, N, UV, A = (get(k) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'TEXCOORD_1'))
    L = np.frombuffer(get('TEXCOORD_2').tobytes(), np.uint16).reshape(-1, 2)
    C = np.frombuffer(get('COLOR_0').tobytes(), np.uint8).reshape(-1, 4)
    return [P, N, UV, A, L, C, view(js['accessors'][p['indices']]['bufferView'])]


def drop(a, inside):
    """Without the vertices for which inside(x, z) holds, and their triangles."""
    return pick(a, ~inside(a[0][:, 0], a[0][:, 2]))


def pick(a, keep):
    tri = a[6].reshape(-1, 3)
    tri = tri[keep[tri].all(1)]
    to = np.cumsum(keep)-1
    return [None if v is None else v[keep] for v in a[:6]] + [to[tri].astype(np.uint32).ravel()]


def tile(level, name, rows, before, without=None):
    """`before`: places cleared first; `without(arrays, centre)`: arrays with something else taken out (flags.py)."""
    size = city.T1*(.5, 1, 2, 2)[level]
    i, j = map(int, name.split('_'))
    centre = ((i+.5)*size, (j+.5)*size) if level else ((i//2+.5)*city.T1, (j//2+.5)*city.T1)
    path = CITY / f'l{level}/{name}.glb'
    index = json.loads((CITY / 'index.json').read_text())
    group = next(g for g in index['levels'] if g['level'] == level)
    old = next((t for t in group['tiles'] if t['i'] == i and t['j'] == j), None)
    a = arrays(path) if old else None
    for x, z, r, *ring in before if old else ():
        a = drop(a, lambda u, v: contains_xy(Polygon(ring[0]), u+centre[0], v+centre[1]) if ring else np.hypot(u+centre[0]-x, v+centre[1]-z) < r)
    if old and without:
        a = without(a, centre)
    b = mesh.Builder(centre, level)
    for row in rows:
        kit.draw(b, row)
    ours = b.buf.arrays()
    if old:
        new = [np.concatenate([u, v]) if u is not None else None for u, v in zip(a[:6], ours)] + [np.concatenate([a[6], ours[6]+len(a[0])])]
    else:                                           # open country: the tile is new and holds only our rows
        new = list(ours) if level == 0 else [*ours[:3], None, *ours[4:]]
        old = {'i': i, 'j': j, 'buildings': 0}
        group['tiles'] = sorted([*group['tiles'], old], key=lambda t: (t['i'], t['j']))
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.add')
    size = mesh.write_glb(str(tmp), name.replace('-', 'm'), centre, *new[:3], new[3], *new[4:], lod=level)
    place(tmp, path)
    tmp.unlink()
    P = new[0]
    old.update(minX=round(float(P[:, 0].min()+centre[0]), 1), maxX=round(float(P[:, 0].max()+centre[0]), 1),
               minZ=round(float(P[:, 2].min()+centre[1]), 1), maxZ=round(float(P[:, 2].max()+centre[1]), 1),
               maxY=round(float(P[:, 1].max()), 1), tris=len(new[6])//3, bytes=size)
    old.setdefault('ground', round(ground.height((old['minX']+old['maxX'])/2, (old['minZ']+old['maxZ'])/2)))
    swap(CITY / 'index.json', json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f'l{level}/{name}: {len(new[0])-len(ours[0])} + {len(ours[0])} vertices, {size} bytes')


def raster(rows, before):
    """Our solids into the obstacle rasters their footprints touch; the others keep their numbers."""
    from rasterio import features
    from rasterio.transform import from_origin
    todo = {}
    for row in rows:
        for top, x, z, g in kit.solids(row):
            x0, z0, x1, z1 = g.bounds
            for i in range(int(x0//city.T1), int(x1//city.T1)+1):
                for j in range(int(z0//city.T1), int(z1//city.T1)+1):
                    todo.setdefault((i, j), []).append((top, x, z, g))
    for (i, j), items in todo.items():
        path = CITY / f'obst/{i}_{j}.bin.gz'
        if path.exists():
            a = gzip.decompress(path.read_bytes())
            magic, _, _, n, cell, w, h = struct.unpack('<4siiIfHH', a[:24])
            solids, ras = np.frombuffer(a, '<f4', n*3, 24).reshape(-1, 3), np.frombuffer(a, '<u2', w*h, 24+n*12).copy()
            for x, z, *_ in before:
                ras[np.isin(ras, [k+1 for k in range(n) if math.hypot(solids[k, 0]-x, solids[k, 1]-z) < 1])] = 0
        else:
            magic, n, cell, w, h = b'OBS1', 0, city.OBST_CELL, int(city.T1/city.OBST_CELL), int(city.T1/city.OBST_CELL)
            solids, ras = np.zeros((0, 3), np.float32), np.zeros(w*h, np.uint16)
        items.sort(key=lambda t: t[0])
        ours = features.rasterize([(g, n+k+1) for k, (*_, g) in enumerate(items)], out_shape=(h, w), transform=from_origin(i*city.T1, j*city.T1, cell, -cell),
                                  fill=0, all_touched=True, dtype='uint16').ravel()
        ras[ours > 0] = ours[ours > 0]
        out = struct.pack('<4siiIfHH', magic, i, j, n+len(items), cell, w, h) + solids.tobytes() \
            + np.asarray([(x, z, top) for top, x, z, _ in items], np.float32).tobytes() + ras.astype('<u2').tobytes()
        tmp = path.with_suffix('.add')
        tmp.write_bytes(gzip.compress(out, 9, mtime=0))
        place(tmp, path)
        tmp.unlink()
        print(f'obst/{i}_{j}: {n} + {len(items)} solids')
        index = json.loads((CITY / 'index.json').read_text())
        if f'{i}_{j}' not in index['obstacles']['tiles']:
            index['obstacles']['tiles'] = sorted([*index['obstacles']['tiles'], f'{i}_{j}'])
            swap(CITY / 'index.json', json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n')


def wanted(name):
    """The rows of one id with their places, a repeated row written out as structures.py does it."""
    scenes = json.loads((DATA / 'city-scenes.json').read_text(encoding='utf8'))['scenes']
    rows = [r for s in scenes for r in s['rows'] if r.get('id') == name]
    known = json.loads((DATA / 'city-overrides.json').read_text(encoding='utf8'))['buildings'].get(name, {})
    rows += [{**r, 'o': r['at']} for r in known.get('kit', [])]
    out = []
    for r in rows:
        f, (u, v) = kit.Frame(r), r.get('step', (0, 0))
        out += [{**r, 'o': [r['o'][0]+(f.ux*u+f.vx*v)*n, r['o'][1]+(f.uz*u+f.vz*v)*n]} for n in range(r.get('count', 1))]
    out = [seated(r, ground.height) if r['k'] == 'colossi' else heap(r, ground.height) if r['k'] == 'mound' else r for r in out]
    if not out:
        raise SystemExit(f'{name}: not in city-scenes.json, no kit in city-overrides.json')
    return out


def outline(row):
    """A rock has houses close round it: only what stands on it goes."""
    return [[list(p) for p in Polygon([(row['c'][0]+u, row['c'][1]+v) for u, v in row['p']]).buffer(9).exterior.coords]] if row['k'] == 'rock' else []


def reach(row):
    """How far from its anchor a row draws, in metres: what a later run takes away again."""
    b = mesh.Builder(tuple(row['o']), 0)
    kit.draw(b, row)
    P = b.buf.arrays()[0]
    return round(float(np.hypot(P[:, 0], P[:, 2]).max())+.5, 1)


def main(ids):
    note = CITY / '_cache/added.json'
    done = json.loads(note.read_text()) if note.exists() else {}
    for name in ids:
        rows, tiles = wanted(name), {}
        places = [[*r['o'], reach(r), *outline(r)] for r in rows]
        before = done.get(name, places)                 # the first time: whatever build.py put at the same places
        for r in rows:
            tiles.setdefault((int(r['o'][0]//city.T1), int(r['o'][1]//city.T1)), []).append(r)
        for (i, j), here in tiles.items():
            tile(0, f'{2*i}_{2*j}', here, before)
            tile(1, f'{i}_{j}', here, before)
            if any(kit.far(r) for r in here):
                tile(2, f'{i//2}_{j//2}', [r for r in here if kit.far(r)], before)
            if any(r['k'] == 'rock' for r in here):     # seen from as far as the towns are
                tile(3, f'{i//2}_{j//2}', [r for r in here if r['k'] == 'rock'], before)
        raster(rows, before)
        done[name] = places
        dump(note, done)


if __name__ == '__main__':
    main(sys.argv[1:])
