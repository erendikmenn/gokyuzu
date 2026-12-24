"""Corrections to the shipped İstanbul city tiles without baking the city again (the pipeline's cache is not kept, and a
new OpenStreetMap / Overture download would change all 769 MB).

  python tools/geo/city_patch_ist.py --base <pristine assets/ist/city> [--out assets/ist/city] [--jobs 6] [--dry]

1. drop: buildings whose anchor (L0, obstacles) or block centre (L1-L3) lies in a zone of data/ist/landmarks-exclude*.json
   (a landmark model stands there) or of data/ist/city-drop.json (breakwaters and piers OpenStreetMap / Overture list as
   buildings, footprints in the open sea).
2. roofs: low flat roofs of the old town, Beyoğlu, Üsküdar and Kadıköy become tiled where the satellite imagery is red.
   City_ist.py tiles only free-standing rectangular footprints, so attached rows were grey: 5 % of the roof corners
   round Kapalıçarşı. The imagery (10 m Sentinel-2, 4 m tiles) separates them: redness (r - (g+b)/2) / mean is 0.14-0.18
   at the median of tiled quarters and 0.03-0.05 on concrete.
3. recast: data/ist/city-recast.json gives the buildings of an area another facade type (palace annexes and barracks that
   stood there as flats with balconies, treatment works, one tower dressed in near-black glass).
4. low: data/ist/city-low.json lists harbour sheds, pier stations, toilets and kiosks whose height is not mapped; the bake had
   guessed 14-26 m for them (towers on the Yenikapı quay). They become one or two storeys, in the collision rasters too.

Always reads the pristine tiles (--base) and writes only the tiles that change; a tile no rule touches any more gets its
pristine copy back. So it can be run again after a rule changes; then run city_towers_ist.py on the result as well,
node tools/assets/city-leftovers.mjs --map ist (minarets beside a zone, bent buildings whose anchor lies outside their own outline), and after it node tools/assets/city-ghosts.mjs --map ist --take (solids nobody draws any more). Prints and writes (--list) every changed file with its old and new size.
"""
import argparse
import filecmp
import glob
import gzip
import hashlib
import json
import os
import shutil
import struct
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from city_tile import read_tile, write_tile  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
DATA = os.path.join(ROOT, 'data', 'ist')
IMG = os.path.join(ROOT, 'assets', 'ist', 'terrain', 'img', '6')
IMG_X, IMG_Z, IMG_S, IMG_RES = -63488.0, -73728.0, 2048.0, 4.0
ATLAS = {l['name']: l for l in json.load(open(os.path.join(ROOT, 'assets', 'ist', 'city', 'atlas', 'atlas.json')))['layers']}
FLAT = [ATLAS[n]['index'] for n in ('roof_gravel', 'roof_membrane', 'roof_tar', 'roof_concrete')]
WIDTH = {l['index']: l['W'] for l in ATLAS.values()}
TILE = ATLAS['roof_tile']['index']
# x0, z0, x1, z1 (local m): old town + Beyoğlu + Beşiktaş, Üsküdar + Kadıköy; the rest keeps its baked roofs
ROOF_BOXES = [(-6000, -4000, 3000, 4000), (3000, -4000, 7000, 7000)]
TILE_TINT = np.array([(1, 1, 1), (0.95, 0.9, 0.86), (1, 0.94, 0.86), (0.88, 0.8, 0.74), (0.93, 0.84, 0.78), (0.8, 0.72, 0.68)])


def load_zones():
    out = []
    for f in sorted(glob.glob(os.path.join(DATA, 'landmarks-exclude*.json'))) + [os.path.join(DATA, 'city-drop.json')]:
        if not os.path.exists(f):
            continue
        for lid, lm in json.load(open(f))['landmarks'].items():
            for z in lm.get('zones', []):
                p = np.asarray(z, np.float64)
                out.append((p[:, 0].min(), p[:, 1].min(), p[:, 0].max(), p[:, 1].max(), p, lid))
    return out


ZONES = load_zones()


def load_recast():
    p = os.path.join(DATA, 'city-recast.json')
    out = []
    for k, a in (json.load(open(p))['areas'] if os.path.exists(p) else {}).items():
        q = np.asarray(a['poly'], np.float64)
        out.append((q[:, 0].min(), q[:, 1].min(), q[:, 0].max(), q[:, 1].max(), q, a))
    return out


RECAST = load_recast()
KIND = {l['index']: l['kind'] for l in ATLAS.values()}
FLOORS = {l['index']: l['floors'] for l in ATLAS.values()}
HEIGHT = {l['index']: l['H'] for l in ATLAS.values()}



def load_low():
    p = os.path.join(DATA, 'city-low.json')
    b = json.load(open(p))['buildings'] if os.path.exists(p) else []
    return np.array([q[1:4] for q in b], np.float64).reshape(-1, 3)      # x, z, height


LOW = load_low()
LOW_WALL = 'sunset_house'     # plain rendered wall, one storey a tile


def low_height(x, z, reach):
    d = np.hypot(LOW[:, 0] - x, LOW[:, 1] - z) if len(LOW) else np.zeros(0)
    return float(LOW[d.argmin(), 2]) if len(d) and d.min() < reach else None


def flatten(t, v, h):
    """Building v at most at the height h; walls get a one-storey pattern in metres."""
    p = t['P'][v]
    y0, y1 = p[:, 1].min(), p[:, 1].max()
    if y1 - y0 < 1.0:
        return False
    if y1 - y0 > h + 1.0:
        t['P'][v, 1] = y0 + (p[:, 1] - y0) * (h / (y1 - y0))
    w = v[(np.abs(t['N'][v, 1]) < 0.5) & np.isin(t['L'][v, 0], [k for k, q in KIND.items() if q != 'roof'])]
    new = ATLAS[LOW_WALL]['index']
    t['UV'][w, 0] *= np.array([WIDTH[int(o)] for o in t['L'][w, 0]]) / WIDTH[new]
    t['UV'][w, 1] = (t['P'][w, 1] - y0) / HEIGHT[new]
    t['L'][w, 0] = new
    return True


def recast(t, v, area):
    """Give the vertices v of one building the area's layers. The width of the pattern follows the new layer; the storeys keep
    their number (both layers two storeys a tile), only patterns without storeys keep their height in metres."""
    L, N, UV = t['L'], t['N'], t['UV']
    wall = v[np.abs(N[v, 1]) < 0.5]
    n = 0
    for kind, key in (('facade', 'facade'), ('ground', 'ground')):
        if key not in area:
            continue
        new = ATLAS[area[key]]['index']
        w = wall[[KIND[int(o)] == kind and int(o) != new for o in L[wall, 0]]]
        if 'from' in area:
            w = w[np.isin(L[w, 0], [ATLAS[f]['index'] for f in area['from']])]
        for o in np.unique(L[w, 0]):
            q = w[L[w, 0] == o]
            UV[q, 0] *= WIDTH[int(o)] / WIDTH[new]
            if FLOORS[int(o)] != FLOORS[new]:
                UV[q, 1] *= HEIGHT[int(o)] / HEIGHT[new]
        L[w, 0] = new
        if 'tint' in area:
            t['C'][w, :3] = np.round(np.array(area['tint']) * 255).astype(np.uint8)
        n += len(w)
    if 'roof' in area:
        new = ATLAS[area['roof']]['index']
        q = v[(N[v, 1] > 0.3) & np.isin(L[v, 0], [k for k, o in KIND.items() if o == 'roof' and k != new])]
        if len(q):
            UV[q] *= (np.array([WIDTH[int(o)] for o in L[q, 0]]) / WIDTH[new])[:, None]
            L[q, 0] = new
            t['C'][q, :3] = np.array([214, 196, 184], np.uint8)
            n += len(q)
    return n


def in_poly(p, x, z):
    a, b = p, np.roll(p, 1, axis=0)
    c = (a[:, 1] > z) != (b[:, 1] > z)
    if not c.any():
        return False
    a, b = a[c], b[c]
    return bool((x < (b[:, 0] - a[:, 0]) * (z - a[:, 1]) / (b[:, 1] - a[:, 1]) + a[:, 0]).sum() & 1)


def zone_at(x, z, zones):
    for q in zones:
        if q[0] <= x <= q[2] and q[1] <= z <= q[3] and in_poly(q[4], x, z):
            return q[5]
    return None


@lru_cache(16)
def image(i, j):
    from PIL import Image
    p = os.path.join(IMG, f'{i}_{j}.webp')
    return np.asarray(Image.open(p).convert('RGB'), np.float32) if os.path.exists(p) else None


def redness(x, z):
    """(r - (g + b) / 2) / mean over 12 x 12 m of imagery, and the brightness; None outside it."""
    px = []
    for dx in (-4, 0, 4):
        for dz in (-4, 0, 4):
            X, Z = x + dx - IMG_X, z + dz - IMG_Z
            i, j = int(X // IMG_S), int(Z // IMG_S)
            t = image(i, j)
            if t is not None:
                px.append(t[int((Z - j * IMG_S) / IMG_RES), int((X - i * IMG_S) / IMG_RES)])
    if not px:
        return None
    r, g, b = np.mean(px, 0)
    m = max((r + g + b) / 3, 1.0)
    return (r - 0.5 * (g + b)) / m, m


def h01(*k):
    return int(hashlib.md5('|'.join(str(v) for v in k).encode()).hexdigest()[:8], 16) / 0xffffffff


def groups(t):
    """Vertex group per building (L0: anchor) or merged block (L1-L3: vertices sharing a corner and a seed)."""
    n = len(t['P'])
    if t['A'] is not None:
        key = np.round(t['A'] * 20).astype(np.int64)
        _, g = np.unique(key, axis=0, return_inverse=True)
        return g.reshape(-1)
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    key = np.column_stack([np.round(t['P'][:, [0, 2]] * 5).astype(np.int64), t['L'][:, 1].astype(np.int64)])
    _, w = np.unique(key, axis=0, return_inverse=True)
    w = w.reshape(-1)
    I = t['I'].reshape(-1, 3)
    a = np.concatenate([w[I[:, 0]], w[I[:, 1]]])
    b = np.concatenate([w[I[:, 1]], w[I[:, 2]]])
    m = w.max() + 1
    _, c = connected_components(coo_matrix((np.ones(len(a), np.int8), (a, b)), shape=(m, m)), directed=False)
    return c[w] if n else w


def patch_tile(job):
    base, out, lod, i, j, dry = job
    src = os.path.join(base, f'l{lod}', f'{i}_{j}.glb')
    t = read_tile(src)
    cx, cz = t['center']
    P = t['P']
    x0, x1, z0, z1 = P[:, 0].min() + cx, P[:, 0].max() + cx, P[:, 2].min() + cz, P[:, 2].max() + cz
    zones = [q for q in ZONES if q[2] >= x0 and q[0] <= x1 and q[3] >= z0 and q[1] <= z1]
    roofs = any(bx0 < x1 and bx1 > x0 and bz0 < z1 and bz1 > z0 for bx0, bz0, bx1, bz1 in ROOF_BOXES) and lod <= 2
    areas = [q for q in RECAST if q[2] >= x0 and q[0] <= x1 and q[3] >= z0 and q[1] <= z1]
    lows = len(LOW) and bool(((LOW[:, 0] > x0 - 50) & (LOW[:, 0] < x1 + 50) & (LOW[:, 1] > z0 - 50) & (LOW[:, 1] < z1 + 50)).any())
    if not zones and not roofs and not areas and not lows:
        return None
    g = groups(t)
    ng = int(g.max()) + 1
    order = np.argsort(g, kind='stable')
    starts = np.searchsorted(g[order], np.arange(ng + 1))
    drop = np.zeros(ng, bool)
    dropped, tiled, cast, low = {}, 0, 0, 0
    isroof = (t['N'][:, 1] > 0.5) & np.isin(t['L'][:, 0], FLAT)
    changed = False
    for k in range(ng):
        v = order[starts[k]:starts[k + 1]]
        if not len(v):
            continue
        p = P[v]
        if t['A'] is not None:
            x, z = float(t['A'][v[0], 0] + cx), float(t['A'][v[0], 1] + cz)
        else:
            x, z = float((p[:, 0].min() + p[:, 0].max()) / 2 + cx), float((p[:, 2].min() + p[:, 2].max()) / 2 + cz)
        if zones:
            lid = zone_at(x, z, zones)
            if lid is None and lod:   # a merged block: most of its corners inside
                hit = [zone_at(a + cx, b + cz, zones) for a, b in np.unique(np.round(p[:, [0, 2]], 1), axis=0)]
                got = [q for q in hit if q]
                if len(got) > 0.5 * len(hit):
                    lid = got[0]
            if lid:
                drop[k] = True
                dropped[lid] = dropped.get(lid, 0) + 1
                continue
        if lows and lod < 3:
            h = low_height(x, z, 4.0)
            if h is not None and flatten(t, v, h):
                low += 1
                changed = True
        area = next((q[5] for q in areas if q[0] <= x <= q[2] and q[1] <= z <= q[3] and in_poly(q[4], x, z)), None)
        if area and recast(t, v, area):
            cast += 1
            changed = True
            if 'roof' in area:
                continue
        if not roofs or not any(b[0] <= x < b[2] and b[1] <= z < b[3] for b in ROOF_BOXES):
            continue
        r = v[isroof[v]]
        if not len(r):
            continue
        q = P[r]
        w, d = np.ptp(q[:, 0]), np.ptp(q[:, 2])
        if q[:, 1].max() > (22.0 if lod == 0 else 26.0) or w * d > (1600 if lod == 0 else 12000) or w * d < 20:
            continue
        s = redness(x, z)
        if s is None or s[0] + 0.05 * (h01(round(x), round(z), 'j') - 0.5) < 0.105:
            continue
        old = t['L'][r, 0]
        t['UV'][r] *= (np.array([WIDTH[int(o)] for o in old]) / WIDTH[TILE])[:, None]
        t['L'][r, 0] = TILE
        tint = TILE_TINT[int(h01(round(x), round(z), 't') * len(TILE_TINT)) % len(TILE_TINT)] * np.clip(s[1] / 150.0, 0.82, 1.0)
        t['C'][r, :3] = np.clip(np.round(tint * 255), 0, 255).astype(np.uint8)
        tiled += 1
        changed = True
    if drop.any():
        I = t['I'].reshape(-1, 3)
        t['I'] = I[~drop[g[I[:, 0]]]].reshape(-1)
        changed = True
    if not changed:
        return None
    res = {'lod': lod, 'i': i, 'j': j, 'dropped': dropped, 'tiled': tiled, 'cast': cast, 'low': low, 'tris': len(t['I']) // 3, 'old': os.path.getsize(src),
           'nd': int(drop.sum())}
    if not dry and res['tris']:
        res['new'] = write_tile(os.path.join(out, f'l{lod}', f'{i}_{j}.glb'), t, lod)
    return res


def patch_obst(job):
    base, out, name, dry = job
    src = os.path.join(base, 'obst', name)
    b = bytearray(gzip.decompress(open(src, 'rb').read()))
    _, i, j, n, cell, w, h = struct.unpack('<4siiIfHH', b[:24])
    s = np.frombuffer(b, np.float32, n * 3, 24).reshape(-1, 3)
    if not n:
        return None
    (x0, z0), (x1, z1) = s[:, :2].min(0), s[:, :2].max(0)     # (a long solid's anchor lies tiles away: the breakwater of Haydarpaşa stood unseen in two of them)
    zones = [q for q in ZONES if q[2] >= x0 and q[0] <= x1 and q[3] >= z0 and q[1] <= z1]
    cut = {}
    for k in range(n):
        lh = low_height(float(s[k, 0]), float(s[k, 1]), 4.0)
        if lh is not None and s[k, 2] > lh + 1.0:
            cut[k] = lh
    if not zones and not cut:
        return None
    gone = np.array([k + 1 for k in range(n) if zone_at(float(s[k, 0]), float(s[k, 1]), zones)], np.uint16)
    if not len(gone) and not cut:
        return None
    for k, lh in cut.items():
        struct.pack_into('<f', b, 24 + k * 12 + 8, lh)
    ras = np.frombuffer(b, '<u2', w * h, 24 + n * 12).copy()
    ras[np.isin(ras, gone)] = 0
    b[24 + n * 12:24 + n * 12 + w * h * 2] = ras.tobytes()
    r = {'name': name, 'gone': len(gone), 'cut': len(cut), 'old': os.path.getsize(src)}
    if not dry:
        dst = os.path.join(out, 'obst', name)
        with open(dst + '.tmp', 'wb') as f:
            f.write(gzip.compress(bytes(b), 9, mtime=0))
        os.replace(dst + '.tmp', dst)
        r['new'] = os.path.getsize(dst)
    return r


def restore(src, dst):
    if not os.path.exists(dst) or not filecmp.cmp(src, dst, shallow=False):
        shutil.copyfile(src, dst + '.new')
        os.replace(dst + '.new', dst)
        return 1
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', required=True)
    ap.add_argument('--out', default=os.path.join(ROOT, 'assets', 'ist', 'city'))
    ap.add_argument('--jobs', type=int, default=6)
    ap.add_argument('--dry', action='store_true')
    ap.add_argument('--list', default='')
    a = ap.parse_args()
    assert not os.path.samefile(a.base, a.out), 'the base must be a pristine copy, not the published tiles'
    index = json.load(open(os.path.join(a.base, 'index.json')))
    jobs = [(a.base, a.out, l['level'], t['i'], t['j'], a.dry) for l in index['levels'] for t in l['tiles']]
    obst = [(a.base, a.out, f, a.dry) for f in sorted(os.listdir(os.path.join(a.base, 'obst'))) if f.endswith('.bin.gz')]
    with ProcessPoolExecutor(a.jobs) as ex:
        tiles = [r for r in ex.map(patch_tile, jobs, chunksize=8) if r]
        ob = [r for r in ex.map(patch_obst, obst, chunksize=16) if r]
    rec = {(l['level'], t['i'], t['j']): t for l in index['levels'] for t in l['tiles']}
    drop, files = {}, []
    for r in tiles:
        t = rec[(r['lod'], r['i'], r['j'])]
        t['tris'] = r['tris']
        t['buildings'] = max(0, t['buildings'] - r['nd'])
        if 'new' in r:
            t['bytes'] = r['new']
        files.append((f"assets/ist/city/l{r['lod']}/{r['i']}_{r['j']}.glb", r['old'], r.get('new', 0)))
        if r['lod'] == 0:
            for k, v in r['dropped'].items():
                drop[k] = drop.get(k, 0) + v
    empty = [(r['lod'], r['i'], r['j']) for r in tiles if not r['tris']]
    for l in index['levels']:
        l['tiles'] = [t for t in l['tiles'] if (l['level'], t['i'], t['j']) not in empty]
    files += [(f"assets/ist/city/obst/{r['name']}", r['old'], r.get('new', 0)) for r in ob]
    if not a.dry:
        p = os.path.join(a.out, 'index.json')
        with open(p + '.tmp', 'w') as f:
            json.dump(index, f, separators=(',', ':'))
        touched = {f"l{r['lod']}/{r['i']}_{r['j']}.glb" for r in tiles} | {'obst/' + r['name'] for r in ob}
        every = [f'l{j[2]}/{j[3]}_{j[4]}.glb' for j in jobs] + ['obst/' + j[2] for j in obst]
        back = sum(restore(os.path.join(a.base, f), os.path.join(a.out, f)) for f in every if f not in touched)
        print(f'{back} tiles put back')
        files.append(('assets/ist/city/index.json', os.path.getsize(os.path.join(a.base, 'index.json')), os.path.getsize(p + '.tmp')))
        os.replace(p + '.tmp', p)
        for r in tiles:   # the per-tile json beside each glb (tools only)
            q = os.path.join(a.out, f"l{r['lod']}", f"{r['i']}_{r['j']}.json")
            if os.path.exists(q) and r['tris']:
                m = json.load(open(q))
                m.update(tris=r['tris'], bytes=r['new'])
                with open(q + '.tmp', 'w') as f:
                    json.dump(m, f)
                os.replace(q + '.tmp', q)
    if a.list:
        with open(a.list, 'w') as f:
            f.writelines(f'{n}\t{o}\t{w}\n' for n, o, w in files)
    print(json.dumps(drop, ensure_ascii=False))
    for lod in range(4):
        s = [r for r in tiles if r['lod'] == lod]
        print(f"L{lod}: {len(s)} tiles, {sum(r['nd'] for r in s)} dropped, {sum(r['tiled'] for r in s)} roofs tiled, {sum(r['cast'] for r in s)} recast, {sum(r['low'] for r in s)} lowered")
    print(f"obst: {len(ob)} tiles, {sum(r['gone'] for r in ob)} solids removed, {sum(r['cut'] for r in ob)} lowered; {len(files)} files, "
          f"{sum(f[1] for f in files) / 1e6:.1f} -> {sum(f[2] for f in files) / 1e6:.1f} MB; empty {empty}")


if __name__ == '__main__':
    main()
