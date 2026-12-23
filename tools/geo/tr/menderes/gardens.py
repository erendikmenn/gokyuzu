"""Gardens, rows of citrus, pines and roadside palms in standard TRE1 cells."""
from collections import Counter
from functools import lru_cache
import json
import math
import struct

import numpy as np
from PIL import Image, ImageDraw
import shapely as sh

from features import catalogue, nearby
from sector import WORK, DELTA
from common import dump, OUT
from areas import towns, shoreline
from shoreline import sea
from relief import G
from surface import FOREST, PARK, ORCHARD, PLAZA, PATH, SERVICE, STREET, ROAD, EXPRESS, RAIL, ROOF
from trees import DATA_TYPE

TILE = 2000
GRASS, WOODS, GARDEN, FRUIT, AVENUE, PALM, CLOSED = range(7)
HEIGHT = [8.1, 4.9, 14.6, 11.7, 11.8, 9.8, 10.1, 11.8, 2.65]


@lru_cache(None)
def zone():
    area = towns().union(shoreline().buffer(2400))
    sh.prepare(area)
    return area


def cover(x, z):
    """One-metre exclusion map reused for old tree pruning and new planting."""
    groups = nearby(x, z, TILE)
    pic = Image.new('L', (TILE, TILE))
    draw = ImageDraw.Draw(pic)

    def local(points):
        return [(round(u-x), round(v-z)) for u, v in points]

    for label, code in ((FOREST, WOODS), (PARK, GARDEN), (ORCHARD, FRUIT)):
        for poly, _ in groups[label]:
            draw.polygon(local(poly), fill=code)
    for path, _ in groups[ROOF]:
        draw.polygon(local(path), fill=GARDEN, outline=GARDEN)
        draw.line(local(path+[path[0]]), fill=GARDEN, width=16, joint='curve')
    for label in (STREET, ROAD, EXPRESS):
        for path, w in groups[label]:
            draw.line(local(path), fill=AVENUE if label == STREET else PALM, width=w+10, joint='curve')
    for label in (PLAZA, 'plaza', 'play', 'flower', 'quay', 'water', 'beach', 'pool', 'court', ROOF):
        for polygon, _ in groups[label]:
            pts = local(polygon)
            draw.polygon(pts, fill=CLOSED)
            draw.line(pts+[pts[0]], fill=CLOSED, width=6 if label == ROOF else 3, joint='curve')
    for label in (PATH, SERVICE, STREET, ROAD, EXPRESS, RAIL, 'walk'):
        for path, w in groups[label]:
            draw.line(local(path), fill=CLOSED, width=w+2, joint='curve')
    return np.asarray(pic)


@lru_cache(None)
def flora():
    return G.array('height'), G.array('water'), G.array('veg')


def citrus_rows(a, b):
    """Snap sparse fruit crowns onto the same tilted orchard bands as the imagery."""
    u, v = .952*a+.304*b, .952*b-.304*a
    x, z = u % 176, v % 115
    turn = np.sin(np.floor(u/176)*3.71+np.floor(v/115)*8.11)*.41
    row, col = 2*np.pi/.905, 2*np.pi/1.03
    du = np.rint((x+z*turn)/row)*row
    dv = np.rint((z-x*turn)/col)*col
    d = 1+turn**2
    u, v = u-x+(du-turn*dv)/d, v-z+(dv+turn*du)/d
    return (.952*u-.304*v)/(.952**2+.304**2), (.952*v+.304*u)/(.952**2+.304**2)


def candidate(x, z, mask, rng):
    # Sample gardens more closely than the less populated hillsides.
    stride = 5.
    px, pz = np.meshgrid(np.arange(2.5, TILE, stride), np.arange(2.5, TILE, stride))
    dx = px.ravel()+rng.uniform(-1.97, 1.97, px.size)
    dz = pz.ravel()+rng.uniform(-1.97, 1.97, pz.size)
    tag = mask[dz.astype(int), dx.astype(int)]
    a, b = dx+x, dz+z
    good = (tag != CLOSED) & sh.contains_xy(zone(), a, b)
    a, b, tag = a[good], b[good], tag[good]
    i, j = ((a-G.x)/G.dem).astype(int), ((b-G.z)/G.dem).astype(int)
    ground, water, veg = flora()
    h = ground[j, i]
    wet = water[j, i] | water[j, i+1] | water[j+1, i] | water[j+1, i+1]
    leaf = veg[j, i].astype(np.float32)/255
    lowland = (a > -167700) & (a < -161200) & (b > 325500) & (h < 55) & (leaf > .39)
    tag[(tag == GRASS) & lowland] = FRUIT
    trees = np.clip((leaf-.21)*.61, 0, .34)
    chance = np.where(tag == GRASS, trees*.39, np.take([0, .16, .32, .36, .17, .15], tag))
    # Many unlabelled summer gardens are dry in the Sentinel composite.
    chance = np.where(tag == GARDEN, np.maximum(chance, .35), chance)
    good = (wet == 0) & (h > 1.2) & (rng.random(len(a)) < chance)
    a, b, tag, h = a[good], b[good], tag[good], h[good]
    fruit = np.flatnonzero(tag == FRUIT)
    if len(fruit):
        u, v = citrus_rows(a[fruit], b[fruit])
        here = (u >= x) & (u < x+TILE) & (v >= z) & (v < z+TILE)
        # Several candidates can fall on one citrus crown. Keep one tree,
        # then re-check the new position against buildings, lanes and water.
        _, first = np.unique(np.stack([np.rint(u), np.rint(v)], axis=1), axis=0, return_index=True)
        here &= np.isin(np.arange(len(u)), first)
        ix, iz = np.clip((u-x).astype(int), 0, TILE-1), np.clip((v-z).astype(int), 0, TILE-1)
        here &= mask[iz, ix] != CLOSED
        ax, az = ((u-G.x)/G.dem).astype(int), ((v-G.z)/G.dem).astype(int)
        here &= (water[az, ax] | water[az, ax+1] | water[az+1, ax] | water[az+1, ax+1]) == 0
        a[fruit], b[fruit] = u, v
        tag[fruit[~here]] = CLOSED
    # Keep paths clear on the long, incompletely tagged Orta beach.
    dry = (tag != CLOSED) & ~sh.contains_xy(shore_exclusion(), a, b)
    a, b, tag, h = a[dry], b[dry], tag[dry], h[dry]
    n = len(a)
    f = rng.random(n)
    coastal = (b > 325600) & (h < 31)
    species = np.select([f < .11, f < .46, f < .72, f < .76, f < .83], [8, 4, 0, 2, 3], default=5)
    site = (tag == GARDEN) | (tag == AVENUE)
    s = f[site]
    species[site] = np.select([s < .14, s < .49, s < .63], [8, 1, 3], default=0)
    species[tag == FRUIT] = 1
    # Promenade palms have their own solid fronds in the city tile. Fill the
    # intervening pockets with broadleaf shade trees and narrow cypresses.
    species[(tag == PALM) & coastal] = np.where(f[(tag == PALM) & coastal] < .69, 0, 3)
    result = np.empty(n, DATA_TYPE)
    result['x'], result['z'], result['s'] = a, b, species
    result['h'] = np.rint(4*np.take(HEIGHT, species)*rng.uniform(.74, 1.27, n)).astype('uint8')
    result['r'] = rng.integers(0, 256, n, dtype='uint8')
    result['c'] = rng.integers(0, 256, n, dtype='uint8')
    return result


@lru_cache(None)
def shore_exclusion():
    water = sea().buffer(5)
    strand = sh.box(-163100, 331000, -160920, 333550)
    blocked = water.union(strand.intersection(sea().buffer(31)))
    sh.prepare(blocked)
    return blocked


def thin(rows, i, j, fraction):
    """Match the renderer's stable sort per 250 m bin and Math.round at ties."""
    idx = np.clip(((rows['x']-i*TILE)//250).astype('int32'), 0, 7)
    idx = idx*8 + np.clip(((rows['z']-j*TILE)//250).astype('int32'), 0, 7)
    order = np.argsort(idx*256+rows['r'], kind='stable')
    _, first, count = np.unique(idx[order], return_index=True, return_counts=True)
    keep = np.zeros(len(rows), bool)
    for start, amount in zip(first, count):
        n = max(1, math.floor(amount*fraction+.5))
        keep[order[start:start+n]] = True
    return rows[keep]


def encode(i, j, rows):
    return struct.pack('<4siiI', b'TRE1', i, j, len(rows))+rows.tobytes()


def main():
    old = OUT / 'city/trees'
    src = json.loads((old/'trees.json').read_text())
    if src['size'] != TILE or src['species'][7] != 'palm_fan':
        raise ValueError('The tree grid or species order changed')
    catalogue()
    trees = DELTA/'city/trees'
    trees.mkdir(exist_ok=True, parents=True)
    packs = {d: DELTA/f'city/packs/trees_d{int(100*d)}' for d in (.3, .5)}
    for directory in packs.values():
        directory.mkdir(exist_ok=True, parents=True)
    counts, new = Counter(), []
    west, north, east, south = zone().bounds
    for i in range(math.floor(west/TILE), math.floor(east/TILE)+1):
        for j in range(math.floor(north/TILE), math.floor(south/TILE)+1):
            x, z = i*TILE, j*TILE
            if not zone().intersects(sh.box(x, z, x+TILE, z+TILE)):
                continue
            path = f'{i}_{j}.bin'
            surface = cover(x, z)
            rows = candidate(x, z, surface, np.random.default_rng((i+500)*1079+j+500))
            if not len(rows):
                continue
            if (old/path).is_file():
                old_rows = np.frombuffer((old/path).read_bytes(), dtype=DATA_TYPE, offset=16)
                retained = ~sh.contains_xy(zone(), old_rows['x'], old_rows['z'])
                counts.subtract(int(k) for k in old_rows['s'])
                rows = np.concatenate([old_rows[retained], rows])
            counts.update(int(k) for k in rows['s'])
            (trees/path).write_bytes(encode(i, j, rows))
            for d, directory in packs.items():
                (directory/path).write_bytes(encode(i, j, thin(rows, i, j, d)))
            new.append(dict(i=i, j=j, n=len(rows)))
    delta = {src['species'][k]: int(counts[k]) for k in range(len(HEIGHT))}
    dump(WORK/'foliage.json', dict(tiles=new, diff=delta))
    print(len(new), 'cells,', sum(delta.values()), 'new trees,', delta)


if __name__ == '__main__':
    main()
