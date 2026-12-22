"""Read and rewrite the shipped city tiles (assets/<map>/city/l*/<i>_<j>.glb) without the city pipeline's cache.

The tiles are meshopt compressed (city_glb.py). read_tile() decodes one into plain arrays, write_tile() encodes them again
with the same filters and writes a NEW file that replaces the old one by rename (assets/ may be hard links).
Used by city_patch_ist.py.
"""
import json
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshoptimizer as mo  # noqa: E402
from city_glb import exp_decode, write_glb  # noqa: E402

NAMES = {'POSITION': 'P', 'NORMAL': 'N', 'TEXCOORD_0': 'UV', 'TEXCOORD_1': 'A', 'TEXCOORD_2': 'L', 'COLOR_0': 'C'}
DTYPE = {5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32}
COMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_tile(path):
    """-> dict P N UV A(or None) L C I (arrays), center (x, z), name."""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20:20 + n])
    body = b[20 + n + 8:]
    prim = g['meshes'][0]['primitives'][0]
    node = g['nodes'][0]
    out = {'A': None, 'center': (node['translation'][0], node['translation'][2]), 'name': node['name']}

    def view(acc):
        bv = g['bufferViews'][acc['bufferView']]
        e = bv['extensions']['EXT_meshopt_compression']
        enc = np.frombuffer(body, np.uint8, e['byteLength'], e['byteOffset'])
        return e, bytes(enc)

    nv = 0
    for sem, idx in prim['attributes'].items():
        acc = g['accessors'][idx]
        e, enc = view(acc)
        k, dt = COMP[acc['type']], DTYPE[acc['componentType']]
        raw = mo.decode_vertex_buffer(e['count'], e['byteStride'], enc)
        raw = np.ascontiguousarray(raw).tobytes()
        if e.get('filter') == 'EXPONENTIAL':
            out[NAMES[sem]] = exp_decode(np.frombuffer(raw, np.uint32).reshape(-1, k))
        else:
            out[NAMES[sem]] = np.frombuffer(raw, dt).reshape(-1, k).copy()
        nv = acc['count']
    acc = g['accessors'][prim['indices']]
    e, enc = view(acc)
    idx = mo.decode_index_buffer(e['count'], 4, enc)   # (the binding's output array is uint32 whatever the stored stride)
    out['I'] = np.ascontiguousarray(idx).reshape(-1).astype(np.uint32)
    assert len(out['P']) == nv and out['I'].max(initial=0) < max(nv, 1)
    return out


def write_tile(path, t, lod):
    tmp = path + '.tmp'
    size = write_glb(tmp, t['name'], t['center'], t['P'], t['N'], t['UV'], t['A'], t['L'], t['C'], t['I'], lod=lod)
    os.replace(tmp, path)
    return size
