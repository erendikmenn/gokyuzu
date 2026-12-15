"""Scatter trees from local Sentinel greenness and OSM woods, parks and orchards.

Uses the existing instanced species geometry and deterministic density thinning.
Ground sampling, flight paths and airport masks are shared with the city bake.
"""
from collections import defaultdict, Counter
import json
import shutil
import struct

import numpy as np
from PIL import Image, ImageFilter
import shapely as sh

from city import CITY, BASE, protected, region
from common import dump
from rasters import INSETS
from surface import TILE, tile_name, FOREST, PARK, ORCHARD, SPORT

DATA_TYPE = [('x', '<f4'), ('z', '<f4'), ('s', 'u1'), ('h', 'u1'), ('r', 'u1'), ('c', 'u1')]
TREES = CITY/'trees'
TYPE_HEIGHT = [11.5, 6, 16, 12.5, 14, 13, 10, 13, 2.4]


def scatter(g, cells, counts, protected_area, meta):
    zone = region(g.id)
    veg = g.array('veg')
    sea = g.array('water')
    h = g.array('height')
    for i in range(g.x//TILE, (g.x+g.size)//TILE):
        for j in range(g.z//TILE, (g.z+g.size)//TILE):
            file = tile_name(i, j)
            x0, z0 = i*TILE, j*TILE
            if not file.is_file() or not zone.intersects(sh.box(x0, z0, x0+TILE, z0+TILE)):
                continue
            # Keep clear of rooftops, pedestrian paths, riverbanks and pavements.
            rng = np.random.default_rng((i+500)*1079 + j+500)
            x, z = np.meshgrid(np.arange(4, TILE, 8.), np.arange(4, TILE, 8.))
            x = x.ravel() + rng.uniform(-3.3, 3.3, x.size)
            z = z.ravel() + rng.uniform(-3.3, 3.3, z.size)
            with Image.open(file) as img:
                at = (z.astype(int), x.astype(int))
                cover = np.asarray(img)[at]
                keep = np.asarray(img.filter(ImageFilter.MaxFilter(3)))[at] < SPORT
            x += x0
            z += z0
            ix, iz = ((x-g.x)/8).astype(int), ((z-g.z)/8).astype(int)
            wet = sea[iz, ix] | sea[iz, ix+1] | sea[iz+1, ix] | sea[iz+1, ix+1]
            green = veg[iz, ix].astype('float32')/255
            frequency = np.clip((green-.25)*.54, 0, .3)
            # Reduce scatter over smooth fields. The mapped plantations and parks
            # survive even in a dry summer or on a sparse optical observation.
            frequency = np.where(cover == FOREST, .56, np.where(cover == PARK, .28,
                                 np.where(cover == ORCHARD, .22, frequency)))
            keep &= (wet == 0) & (rng.random(len(x)) < frequency)
            idx = np.nonzero(keep)[0]
            mask = sh.contains_xy(zone, x[idx], z[idx]) & ~sh.contains_xy(protected_area, x[idx], z[idx])
            idx = idx[mask]
            if not len(idx):
                continue
            x, z, cover = x[idx], z[idx], cover[idx]
            n = len(x)
            f = rng.random(n)
            species = np.select([f < .12, f < .35, f < .40, f < .48, f < .56],
                                [8, 1, 3, 5, 4], default=0)
            woods = cover == FOREST
            species[woods] = np.select([f[woods] < .5, f[woods] < .68], [4, 5], default=0)
            species[cover == ORCHARD] = 1
            if g.id == 'izm':
                low_park = (cover == PARK) & (h[iz[idx], ix[idx]] < 25)
                species[low_park & (f < .16)] = 7
                species[low_park & (f >= .16) & (f < .24)] = 6
                species[(species == 5) & (f >= .4)] = 3
            trees = np.empty(n, dtype=DATA_TYPE)
            trees['x'], trees['z'], trees['s'] = x, z, species
            trees['h'] = np.rint(4*np.take(TYPE_HEIGHT, species)*rng.uniform(.71, 1.26, n)).astype('uint8')
            trees['r'] = rng.integers(0, 256, n, dtype='uint8')
            trees['c'] = rng.integers(0, 256, n, dtype='uint8')
            for k, amount in enumerate(np.bincount(species)):
                counts[meta['species'][k]] += int(amount)
            # City foliage tiles are 2000 m, the raster sectors above are 2048 m.
            ci, cj = np.floor(x/meta['size']).astype('int32'), np.floor(z/meta['size']).astype('int32')
            for u in np.unique(ci):
                for v in np.unique(cj):
                    subset = trees[(ci == u) & (cj == v)]
                    if len(subset):
                        cells[int(u), int(v)].append(subset)
    print(g.id, 'cumulative trees', sum(counts.values()), flush=True)


def main():
    meta = json.loads((BASE/'trees/trees.json').read_text())
    if len(meta['species']) != len(TYPE_HEIGHT) or meta['species'][7] != 'palm_fan':
        raise ValueError('Tree species layout changed')
    cells, counts = defaultdict(list), Counter()
    mask, _ = protected()
    TREES.mkdir(parents=True, exist_ok=True)
    for g in INSETS:
        scatter(g, cells, counts, mask, meta)
    tiles = []
    for (i, j), fragments in sorted(cells.items()):
        rows = np.concatenate(fragments)
        tiles.append(dict(i=i, j=j, n=len(rows)))
        (TREES/f'{i}_{j}.bin').write_bytes(struct.pack('<4siiI', b'TRE1', i, j, len(rows))+rows.tobytes())
    dump(TREES/'trees.json', {**meta, 'tiles': tiles, 'counts': counts})
    # A fallback for the no-packs configuration. The usual game path reuses
    # the combined lightweight species packs already shipped with both maps.
    for f in (BASE/'trees').glob('*.glb'):
        shutil.copyfile(f, TREES/f.name)
    print(len(cells), 'tiles', sum(counts.values()), 'trees', dict(counts))


if __name__ == '__main__':
    main()
