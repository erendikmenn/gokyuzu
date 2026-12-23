"""A common spatial layer for roads, roofs, green space and pools."""
from collections import defaultdict
from functools import lru_cache

import shapely as sh

from houses import records
from common import local
from survey import read
from strands import strips, walks, park_plan
from estates import surfaces
from surface import kind, ROOF, TILE


@lru_cache(None)
def catalogue():
    areas, shapes = [], []

    def add(layer, pts, style=None):
        xx, zz = zip(*pts)
        areas.append(sh.box(min(xx), min(zz), max(xx), max(zz)))
        shapes.append((layer, pts, style))

    for _, t, pts in read():
        if len(pts) < 2:
            continue
        polygon = pts[0] == pts[-1] and len(pts) >= 4
        layer = kind(t, polygon)
        path = [local(*p) for p in pts]
        if polygon and t.get('leisure') == 'swimming_pool':
            add('pool', path)
        elif polygon and t.get('leisure') == 'pitch':
            add('court', path, t.get('sport'))
        elif polygon and t.get('natural') in ('water', 'beach'):
            add(t['natural'], path)
        elif layer and layer[0] != ROOF:
            add(layer[0], path, layer[1])
        elif polygon and t.get('man_made') in ('quay', 'breakwater'):
            add('quay', path)

    for _, buildings in records():
        for b in buildings:
            add(ROOF, b['p'], (b['kind'], b['roof']['t'], b['h'], b['seed']))
    for path in strips():
        add('beach', path)
    for name, path in park_plan():
        add(name, path)
    for name, path in surfaces():
        add(name, path)
    for line, width in walks().values():
        add('walk', list(line.coords), width)
    return sh.STRtree(areas), shapes


def nearby(x, z, size=TILE, pad=40):
    tree, shapes = catalogue()
    groups = defaultdict(list)
    for i in sorted(tree.query(sh.box(x-pad, z-pad, x+size+pad, z+size+pad))):
        key, pts, style = shapes[i]
        groups[key].append((pts, style))
    return groups
