"""Export one meshopt draw per cell and matching shared obstacle rasters."""
from collections import defaultdict
import gzip
import json
import math

from houses import records, legacy, city
from sector import DELTA, WORK, settings
from common import dump
from relief import G
import details
import genclik
import harbours
import piers
import quarters
import resorts
import seafront
import yali
import city_mesh as mesh

CACHE = WORK / 'blocks'
CITY = DELTA / 'city'


def cover(r):
    """The existing rasterizer tests one metre beyond walls, also across tile edges."""
    x, z = zip(*r['p'])
    west, north, east, south = min(x)-1, min(z)-1, max(x)+1, max(z)+1
    for u, v, radius, _ in r.get('mq', {}).get('m', []):
        west, north = min(west, u-radius-1), min(north, v-radius-1)
        east, south = max(east, u+radius+1), max(south, v+radius+1)
    for i in range(math.floor(west/city.T1), math.floor(east/city.T1)+1):
        for j in range(math.floor(north/city.T1), math.floor(south/city.T1)+1):
            yield i, j


def prepare():
    # L2 and 4 m obstacles cross owner-cell boundaries. Include neighbouring
    # records for their construction, but only replace cells with new data.
    CACHE.mkdir(parents=True, exist_ok=True)
    for f in CACHE.glob('L1_*.json'):
        f.unlink()
    tiles = legacy()
    touched, obstacles = set(), set()
    for key, rows in records():
        tiles.setdefault(key, []).extend(rows)
        touched.add(key)
        for r in rows:
            obstacles.update(cover(r))
    scenic_solids = [*harbours.obstacles(), *genclik.obstacles(), *piers.obstacles(),
                     *resorts.obstacles(), *yali.obstacles(), *quarters.obstacles()]
    for r in scenic_solids:
        obstacles.update(cover(r))
    for (i, j), tile in sorted(tiles.items()):
        dump(CACHE/f'L1_{i}_{j}.json', dict(tile=[i, j], size=city.T1, origin=[i*city.T1, j*city.T1],
                                         buildings=tile))
    obs = WORK / 'obstacles'
    obs.mkdir(exist_ok=True)
    with settings(city, TILES=str(CACHE), OBST=str(obs), L2_BUF=4.6, L2_SIMP=4.3, L2_MIN=96):
        extra = CACHE/'L1_scenery.json'
        dump(extra, dict(buildings=scenic_solids))
        try:
            city.write_all_obstacles()
        finally:
            extra.unlink()
        city.write_far()
    (CITY/'obst').mkdir(parents=True, exist_ok=True)
    names = []
    for i, j in sorted(obstacles):
        name = f'{i}_{j}'
        data = gzip.decompress((obs/(name+'.bin.gz')).read_bytes())
        (CITY/'obst'/(name+'.bin.gz')).write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
        names.append(name)
    dump(WORK/'cells.json', dict(near=sorted(touched), far=sorted({(i//2, j//2) for i, j in touched}), obstacles=names))


def output(builder, i, j, count):
    level = builder.lod
    if level == 0:
        i, j = i*2, j*2
    path = CITY/f'l{level}/{i}_{j}.glb'
    path.parent.mkdir(parents=True, exist_ok=True)
    meta = mesh.export_tile(builder.buf, (builder.cx, builder.cz), str(path),
                            dict(level=level, i=i, j=j, buildings=count), anchors=level == 0)
    if not meta:
        return None
    path.with_suffix('.json').unlink()
    x, z = .5*(meta['minX']+meta['maxX']), .5*(meta['minZ']+meta['maxZ'])
    ix, iz = G.coord(x, z, True)
    meta['ground'] = round(float(G.array('height')[iz, ix]))
    for k in ('level', 'center', 'verts'):
        del meta[k]
    return meta


def near(i, j, level):
    b = mesh.Builder(((i+.5)*city.T1, (j+.5)*city.T1), level)
    rows = json.loads((CACHE/f'L1_{i}_{j}.json').read_text())['buildings']
    for r in rows:
        if not resorts.build(b, r):
            details.build(b, r)
        if r.get('site'):
            quarters.civic(b, r)
    harbours.draw(b, (i, j))
    genclik.draw(b, (i, j))
    piers.draw(b, (i, j))
    resorts.draw(b, (i, j))
    yali.draw(b, (i, j))
    quarters.draw(b, (i, j))
    seafront.draw(b, (i, j))
    return output(b, i, j, len(rows))


def far(i, j):
    b = mesh.Builder(((i+.5)*city.T1*2, (j+.5)*city.T1*2), 2)
    tile = json.loads((CACHE/f'L2_{i}_{j}.json').read_text())
    for block in tile['blocks']:
        b.block(block)
    for mosque in tile['mosques']:
        b.far_mosque(mosque, 2)
    return output(b, i, j, len(tile['blocks']))


def meshes():
    cells = json.loads((WORK/'cells.json').read_text())
    levels = defaultdict(list)
    for level in (2, 1, 0):
        for i, j in cells['far' if level == 2 else 'near']:
            meta = far(i, j) if level == 2 else near(i, j, level)
            if meta:
                levels[level].append(meta)
        rows = levels[level]
        print('LOD', level, len(rows), 'meshes,', sum(t['tris'] for t in rows),
              'triangles, max', max(t['tris'] for t in rows), 'per tile,',
              round(sum(t['bytes'] for t in rows)/1e6, 2), 'MB', flush=True)
    dump(WORK/'city.json', dict(levels=levels, obstacles=cells['obstacles']))


if __name__ == '__main__':
    prepare()
    meshes()
