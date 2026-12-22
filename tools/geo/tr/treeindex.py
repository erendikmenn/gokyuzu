"""index.bin, layout 2: the whole tree breadth first in columns (src/world-sf/terrain-tree.js reads it).

A record is [level, i, j, children, error m, lowest m, highest m, water, imagery] with file levels (root: ROOT_LEVEL).
"""
import json
import math
import os
import struct
import zlib

import numpy as np

from common import ROOT_LEVEL


def error_code(metres):
    """Sixteenths of an octave above 0.1 m, rounded up: a tile is never refined later than its error asks for."""
    return min(255, math.ceil(16*math.log2(1+10*metres)-1e-6))


def order(nodes):
    at = {tuple(r[:3]): r for r in nodes}
    if len(at) != len(nodes):
        raise ValueError('Duplicate tile')
    rows, parents = [at.pop((ROOT_LEVEL, 0, 0))], [-1]
    k = 0
    while k < len(rows):
        level, i, j, kids = rows[k][:4]
        if kids:
            for q in range(4):
                rows.append(at.pop((level+1, 2*i+(q & 1), 2*j+(q >> 1))))
                parents.append(k)
        k += 1
    if at:
        raise ValueError(f'{len(at)} tiles are not reachable, e.g. {next(iter(at))}')
    return rows, parents


def pack(index):
    rows, parents = order(index['nodes'])
    n = len(rows)
    low = [math.floor(r[5]) for r in rows]
    high = [math.ceil(r[6]) for r in rows]
    for k in range(n-1, 0, -1):    # a parent's bounds hold its children's
        p = parents[k]
        low[p], high[p] = min(low[p], low[k]), max(high[p], high[k])
    down = np.array([-low[0]] + [low[k]-low[parents[k]] for k in range(1, n)])
    up = np.array([high[0]] + [high[parents[k]]-high[k] for k in range(1, n)])
    if min(down.min(), up.min()) < 0 or max(down.max(), up.max()) > 65535:
        raise ValueError('Tile bounds out of range')
    flags = bytes((1 if r[3] else 0) | (2 if r[8] else 0) | int(r[7]) << 2 for r in rows)
    errors = bytes(error_code(r[4]) for r in rows)
    header = {k: v for k, v in index.items() if k != 'nodes'}
    header.update(tree=2, levelBase=ROOT_LEVEL, nodeCount=n)
    head = json.dumps(header, separators=(',', ':'), ensure_ascii=False).encode()
    columns = [flags, errors] + [(a >> s & 255).astype('uint8').tobytes() for a in (down, up) for s in (0, 8)]
    return zlib.compress(struct.pack('<I', len(head)) + head + b''.join(columns), 9)


def write(index, folder):
    data = pack(index)
    tmp = folder/'index.bin.tmp'
    tmp.write_bytes(data)
    os.replace(tmp, folder/'index.bin')
    print('index.bin', len(index['nodes']), 'tiles', round(len(data)/1e6, 2), 'MB', flush=True)
