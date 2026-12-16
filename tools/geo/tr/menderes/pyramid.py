"""Build a sparse extension to the live terrain tree using its existing codec."""
from collections import Counter, defaultdict
import json

import shapely as sh

from sector import DELTA, X, Z, SIZE, WORK, settings
from common import OUT, SIZE as ROOT_SIZE, X0, Z0, dump
from areas import layers
from shoreline import sea
from relief import G, NORTH
from quadtree import bounds, source
import terrain
from terrain_heightfiles import pack_group, unpack_group

TERRAIN = DELTA / 'terrain'
META = WORK / 'relief.json'


def plan(old):
    geometry, imagery = layers()
    levels, photos = {}, set()

    def visit(key):
        level, i, j = key
        x, z, size = bounds(*key)
        footprint = sh.box(x, z, x+size, z+size)
        before = old.get(key)
        split = (level+1 in geometry and geometry[level+1].intersects(footprint)
                 and not sea().contains(footprint))
        if before and before[3]:
            split = True
        # The northernmost approach and all terrain pin tiles retain their
        # original elevation samples. Avoid changing the airport's photography.
        photo = level in imagery and imagery[level].intersects(footprint)
        if z < 308224 or (level > 9 and sea().contains(footprint)):
            photo = False
        if photo:
            photos.add(key)
        img = photo or bool(before and before[8])
        if not before or z >= NORTH or (before[3], before[8]) != (split, img):
            levels[key] = (split, img)
        if split:
            for dz in range(2):
                for dx in range(2):
                    visit((level+1, i*2+dx, j*2+dz))

    # The south starts on an L7 boundary. North of it, only visit the local
    # L8 squares already under the İzmir branch and south of both runway ends.
    for level, lo, hi in [(7, NORTH, Z+SIZE), (8, Z+4096, NORTH)]:
        s = ROOT_SIZE >> level
        for z in range(lo, hi, s):
            for x in range(X, X+SIZE, s):
                key = (level, (x-X0)//s, (z-Z0)//s)
                if key not in old:
                    raise ValueError(f'Expected a regional parent at {key}')
                visit(key)
    return levels, photos


def district_source(x, z, size):
    if z >= NORTH and G.contains(x, z, size):
        return G
    return source(x, z, size)


def group_path(key):
    level, i, j = key
    return f'hz/{level}/{i}_{j}.bin'


def preserve_siblings(existing, added):
    """A partial edge group must retain all unaffected tiles byte for byte."""
    combined = unpack_group(existing)
    combined.update(unpack_group(added))
    return pack_group([(i, j, tile) for (i, j), tile in combined.items()])


def build():
    original = OUT / 'terrain'
    old = {tuple(r[:3]): r for r in json.loads((original/'index.json').read_text())['nodes']}
    levels, photos = plan(old)
    print('Selected', sorted(Counter(k[0] for k in levels).items()), flush=True)
    print('Images  ', sorted(Counter(k[0] for k in photos).items()), flush=True)
    groups = defaultdict(list)
    changes = []
    for key, flags in sorted(levels.items()):
        level, i, j = key
        if bounds(*key)[1] < NORTH and key in old:
            # Adding a photo or children does not require re-encoding an
            # unchanged height tile. Its error was zero if previously a leaf.
            row = old[key].copy()
            if flags[0] and not row[3]:
                g, a, _, ii, jj = terrain.sample(key)
                row[4] = round(terrain.geometry_error(key, g, a[1:-1, 1:-1], ii, jj), 2)
            row[3], row[8] = map(int, flags)
            changes.append(row)
            continue
        groups[level, i//2, j//2].append((key, flags))

    for level in {g[0] for g in groups}:
        (TERRAIN/'hz'/str(level)).mkdir(parents=True, exist_ok=True)
    with settings(terrain, TERRAIN=TERRAIN, source=district_source):
        for group, jobs in groups.items():
            changes.extend(terrain.build_group((group, jobs)))
            if len(jobs) < 4:
                path = group_path(group)
                target = TERRAIN / path
                target.write_bytes(preserve_siblings((original/path).read_bytes(), target.read_bytes()))
    dump(META, dict(nodes=sorted(changes), photos=sorted(photos), groups=sorted(groups)))
    print(len(changes), 'updated nodes in', len(groups), 'new or extended height groups')


if __name__ == '__main__':
    build()
