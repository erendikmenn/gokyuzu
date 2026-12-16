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
    protected = {tuple(g['box']) for g in current['groups'] if 'box' in g}
    index = json.loads((old/'index.json').read_text())
    nodes = {tuple(row[:3]): row for d in (index, json.loads(META.read_text())) for row in d['nodes']}
    cells = defaultdict(set)
    for key, r in nodes.items():
        level, i, j = key
        if level < LEVEL or r[3]:
            continue
        x, z, s = bounds(*key)
        if z < 309248 or not -172032 <= x <= -144000:
            continue
        extra = level-LEVEL
        cell = i >> extra, j >> extra
        if bounds(LEVEL, *cell) in protected:
            continue
        pad = 64
        square = sh.box(x-pad, z-pad, x+s+pad, z+s+pad)
        if len(tree.query(square)) == 0 and not coast.intersects(square):
            continue
        for depth in range(4, level+1):
            cells[cell].add((depth, i >> (level-depth), j >> (level-depth)))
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
    with settings(terrain, source=district_source):
        for (i, j), tiles in sorted(cells.items()):
            name = f'menderes_{i}_{j}'
            data = encode(sorted(tiles))
            (folder/(name+'.bin')).write_bytes(data)
            added.append(dict(key=name, file=name+'.bin', tiles=len(tiles), bytes=len(data),
                              box=list(bounds(LEVEL, i, j)), loadRadius=RADIUS))
    dump(WORK/'pins.json', added)
    print(len(added), 'local cells,', round(sum(r['bytes'] for r in added)/1e6, 2), 'MB')


if __name__ == '__main__':
    main()
