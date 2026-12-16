"""Local full-depth samples for the one-time placement of streamed city meshes."""
from collections import defaultdict
import json
import struct
import zlib

import numpy as np
import shapely as sh

from sector import TERRAIN, WORK, META, settings
from common import OUT, dump
from areas import shoreline
from pyramid import bounds, terrain, district_source

LEVEL, RADIUS = 9, 5500


def select():
    # One group per populated 2 km cell. Pin only the actual blocks and beach
    # strip, leaving the empty mountain terrain on normal cache eviction.
    directory = WORK / 'houses'
    blocks = []
    for i, j in json.loads((directory/'index.json').read_text()):
        for b in json.loads((directory/f'{i}_{j}.json').read_text()):
            blocks.append(sh.Polygon(b['p']))
    coast = shoreline()
    tree = sh.STRtree(blocks)
    old = OUT/'terrain'
    current = json.loads((old/'packs/pins/index.json').read_text())
    if current['level'] != LEVEL:
        raise ValueError('Pin group depth changed')
    protected = set()
    for g in current['groups']:
        if 'box' not in g:
            continue
        x, z, side = g['box']
        if z+side <= 307200 or z >= 309248 or x+side < -160000 or x > -151000:
            continue
        header, _ = terrain.read_pins(old/'packs/pins'/g['file'])
        protected.update(map(tuple, header['tiles']))
    index = json.loads((old/'index.json').read_text())
    nodes = {tuple(row[:3]): row for d in (index, json.loads(META.read_text())) for row in d['nodes']}
    cells = defaultdict(set)
    for key, r in nodes.items():
        level, i, j = key
        if level < LEVEL or r[3]:
            continue
        x, z, s = bounds(*key)
        if z < 307200 or not -172032 <= x <= -144000:
            continue
        if key in protected:
            continue
        # The northern town shares two cells with the airport stream. Keep
        # those packs intact and find the uncovered leaves in 1 km subcells.
        depth = 10 if z < 309248 else LEVEL
        if depth > level:
            continue
        extra = level-depth
        cell = depth, i >> extra, j >> extra
        pad = 64
        square = sh.box(x-pad, z-pad, x+s+pad, z+s+pad)
        if len(tree.query(square)) == 0 and not coast.intersects(square):
            continue
        for d in range(4, level+1):
            cells[cell].add((d, i >> (level-d), j >> (level-d)))
    return cells


def encode(tiles, q=.1):
    header = json.dumps(dict(q=q, tiles=tiles), separators=(',', ':')).encode()
    payload = bytearray(struct.pack('<I', len(header))+header)
    for key in tiles:
        _, h, w, *_ = terrain.sample(key)
        quantized = np.rint(h/q).astype('int32')
        dd = np.diff(np.diff(quantized, axis=1, prepend=0), axis=0, prepend=0)
        if np.abs(dd).max() > 32767:
            raise ValueError(f'Pin overflow in {key}')
        payload += dd.astype('<i2').tobytes()+np.packbits(w.ravel()).tobytes()
    return zlib.compress(payload, 9)


def main():
    folder = TERRAIN/'packs/pins'
    folder.mkdir(parents=True, exist_ok=True)
    added = []
    cells = select()
    # The narrow airport-side strip shares nearly all ancestors. Send it in a
    # single short-range request instead of repeating the same chain seven times.
    edge = set()
    groups = []
    for (depth, i, j), tiles in sorted(cells.items()):
        if depth == LEVEL:
            groups.append((f'menderes_{i}_{j}', list(bounds(depth, i, j)), RADIUS, tiles))
        else:
            edge.update(tiles)
    if edge:
        leaves = [bounds(*k) for k in edge if k[0] >= 11]
        x, z = min(a for a, _, _ in leaves), min(b for _, b, _ in leaves)
        span = max(max(a-x, b-z)+s for a, b, s in leaves)
        groups.append(('menderes_edge', [x, z, span], 2400, edge))
    with settings(terrain, source=district_source):
        for name, box, radius, tiles in groups:
            data = encode(sorted(tiles))
            (folder/(name+'.bin')).write_bytes(data)
            added.append(dict(key=name, file=name+'.bin', tiles=len(tiles), bytes=len(data),
                              box=box, loadRadius=radius, cityOnly=True))
    dump(WORK/'pins.json', added)
    print(len(added), 'local cells,', round(sum(r['bytes'] for r in added)/1e6, 2), 'MB')


if __name__ == '__main__':
    main()
