"""Shallow grading of foundations, pitches and pool decks south of the airport."""
from collections import Counter

import numpy as np
from scipy import ndimage as nd
import shapely as sh

from relief import G, NORTH, rasters
from features import catalogue
from houses import records


def sample(h, points):
    p = np.asarray(points)
    return nd.map_coordinates(h, [(p[:, 1]-G.z)/G.dem, (p[:, 0]-G.x)/G.dem], order=1)


def foundations(h):
    rows = [b for _, tile in records() for b in tile if b['a'][1] > NORTH+128]
    points = [p for b in rows for p in b['p']]
    lengths = [len(b['p']) for b in rows]
    y = sample(h, [b['a'] for b in rows])
    corners = sample(h, points)
    starts = np.cumsum(lengths)-lengths
    high, low = np.maximum.reduceat(corners, starts), np.minimum.reduceat(corners, starts)
    for k in np.flatnonzero((high-low) > 1.15):
        p = sh.Polygon(rows[k]['p']).buffer(0)
        # A long building can cross more than one terrace. Keep changes local
        # and modest on hillsides rather than creating a sheer wall at its edge.
        target = .54*y[k]+.23*(high[k]+low[k])
        yield p, target, 'house'
    for kind, p, _ in catalogue()[1]:
        if kind not in ('pool', 'court'):
            continue
        poly = sh.Polygon(p).buffer(0)
        x, z = poly.centroid.coords[0]
        if G.contains(x-30, z-30, 60) and z > NORTH+128 and poly.area >= 36:
            yield poly, sample(h, [(x, z)])[0], kind


def grade(h, water):
    tally = Counter()
    # Accumulate conflicting slopes before changing any of the source heights.
    # A point inside one house has priority over the edge of a neighbouring yard.
    pixels, weights, targets, strengths = [], [], [], []
    for shape, y, kind in foundations(h):
        pad = 20
        x, z, u, v = shape.bounds
        if min(x-G.x, z-NORTH, G.x+G.size-u, G.z+G.size-v) <= pad:
            continue
        lo, top = G.coord(x-pad, z-pad, True)
        hi, end = G.coord(u+pad, v+pad, True)
        i, j = np.meshgrid(np.arange(lo, hi+1), np.arange(top, end+1))
        d = sh.distance(shape, sh.points(G.x+i*G.dem, G.z+j*G.dem))
        wide = kind in ('pool', 'court')
        # The outer few metres transition from the pad to the source hillside.
        strength = rasters.blend(1-np.maximum(0., d-(3.9 if wide else .36))/(9 if wide else 7.5))
        valid = (strength > .01) & (water[j, i] == 0)
        if not valid.any():
            continue
        amount = strength[valid]
        weight = amount**5 * (4.5 if wide else 1.)
        material = h[j[valid], i[valid]]
        height = np.maximum(.47, np.clip(y, material-7.25, material+7.25))
        pixels.append(j[valid]*h.shape[1]+i[valid])
        weights.append(weight)
        targets.append(weight*height)
        strengths.append(amount)
        tally[kind] += 1
    indices, labels = np.unique(np.concatenate(pixels), return_inverse=True)
    mix = np.zeros(len(indices))
    np.maximum.at(mix, labels, np.concatenate(strengths))
    target = np.bincount(labels, weights=np.concatenate(targets))/np.bincount(labels, weights=np.concatenate(weights))
    flat = h.reshape(-1)
    flat[indices] += mix*(target-flat[indices])
    print(tally, len(indices), 'land vertices graded')


if __name__ == '__main__':
    base = G.array('original-height')
    h = G.create('height')
    h[:] = base
    grade(h, G.array('water'))
    h.flush()
