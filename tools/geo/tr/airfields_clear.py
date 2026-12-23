"""What the city puts on an airfield: houses and trees of assets/tr/city that stand on the pavement or in a building of a field.

    python tools/geo/tr/airfields_clear.py [--city <another worktree>/assets/tr/city]

Nothing should. The city keeps out of the zones and buildings of assets/tr/airports/exclusions.json (city.py, protected), so a
hit means that the city was built before the field: build its tiles again. Prints the count per field; exit code 1 with any.
"""
import argparse
import gzip
import json
import struct
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[3]
AIRPORTS = ROOT / 'assets/tr/airports'
TYPES = {'f32': '<f4', 'u16': '<u2', 'u32': '<u4'}


def fields():
    """The shapes nothing of the city may stand on, with the field and the kind of each."""
    shapes, names = [], []
    for f in sorted(AIRPORTS.glob('l*.json')):
        m, raw = json.loads(f.read_text(encoding='utf8')), f.with_suffix('.bin').read_bytes()
        read = lambda key: np.frombuffer(raw, TYPES[m['arrays'][key][2]], m['arrays'][key][1], m['arrays'][key][0])
        for k in ('runway', 'taxiway', 'apron', 'road'):
            if f'surf.{k}.p' in m['arrays']:
                p = read(f'surf.{k}.p').reshape(-1, 2).astype(float) + m['origin']
                tri = shapely.polygons(p[read(f'surf.{k}.i').reshape(-1, 3)][:, [0, 1, 2, 0]])
                shapes.append(tri)
                names += [(m['icao'], k)] * len(tri)
        halls = [Polygon(np.array(b['poly']) + m['origin']).buffer(0) for b in m['buildings'] if len(b['poly']) > 2]
        shapes.append(np.array(halls, dtype=object))
        names += [(m['icao'], 'building')] * len(halls)
    return shapely.STRtree(np.concatenate(shapes)), names


def houses(city):
    """Anchors of the collision columns of the buildings, one array per tile (src/world-sf/city_obstacles.js)."""
    index = json.loads((city / 'index.json').read_text(encoding='utf8'))['obstacles']
    for key in index['tiles']:
        file = city / index['dir'] / f'{key}.bin.gz'
        if not file.exists():                       # İstanbul's own city (assets/ist)
            continue
        raw = gzip.decompress(file.read_bytes())
        yield np.frombuffer(raw, '<f4', struct.unpack_from('<I', raw, 12)[0] * 3, 24).reshape(-1, 3)[:, :2]


def trees(city):
    """Places of the trees (src/world-sf/city_trees.js)."""
    for f in sorted((city / 'trees').glob('*.bin')):
        raw = f.read_bytes()
        n = struct.unpack_from('<I', raw, 12)[0]
        row = np.frombuffer(raw, np.dtype([('x', '<f4'), ('z', '<f4'), ('rest', 'V4')]), n, len(raw) - 12 * n)
        yield np.column_stack([row['x'], row['z']])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--city', type=Path, default=ROOT / 'assets/tr/city')
    city, (tree, names), bad = ap.parse_args().city, fields(), 0
    for what, places in (('houses', houses), ('trees', trees)):
        hits, total = Counter(), 0
        for p in places(city):
            total += len(p)
            found = tree.query(shapely.points(p.astype(float)), predicate='intersects')
            hits.update(name for _, name in {(i, names[k]) for i, k in zip(*found.tolist())})      # each place once per kind
        by = {}
        for (icao, kind), n in hits.items():
            by.setdefault(icao, {})[kind] = n
        bad += len(by)
        print(f'{what}: {total}, on an airfield {sum(hits.values())}')
        for icao, kinds in sorted(by.items(), key=lambda r: -sum(r[1].values())):
            print('  ', icao, *(f'{k} {n}' for k, n in sorted(kinds.items())))
    return bad > 0


if __name__ == '__main__':
    sys.exit(main())
