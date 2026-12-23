"""Storeys of a home without a tag, learnt from the ones that somebody mapped in the same country. ESTIMATE.

`python storeys.py` fits it again: 35 000 buildings with building:levels in 44 towns. Footprint and size of the town explain a third
of the spread of log(storeys) in towns left out of the fit; the rest is shared by the town, by the district and by the block, or is
the house's own. So a house gets: the country's value for its footprint, moved by what is mapped in its town and its district (few
samples move it little; the equal blocks of one estate count once), and a deviation of its own, part of it common to houses of one
size in one block.
"""
from collections import defaultdict
import math

import numpy as np
import shapely as sh
from shapely import STRtree

import townlib  # noqa: F401  (paths)
import city_ist as city

# log storeys = K0 + K1 a + K2 a² + K3 r;  a = log(footprint / 200 m²) within 30 … 1500 m², r = log(radius of the town, 1.5 … 8 km, / 5 km)
K0, K1, K2, K3 = 1.356, .437, -.083, .370
TOWN, DISTRICT, BLOCK, OWN = .037, .059, .054, .136        # variances of the shared and the own part
DISTRICT_SIZE, BLOCK_SIZE = 1300, 200
EVERYDAY = .15, .26                                 # width of the middle half of the houses of a district (block, own) as a normal deviation:
                                                    # the variances above also hold the towers, which are mapped more often than not
KNOWN = .2                                          # share of mapped homes from which a district speaks for itself: a few tagged towers do not
FAR = .8                                            # no guess beyond 2.2 times the usual: a lone tower that nobody mapped is a lie
OTHER = city.SMALL_BT | city.IND_BT | city.COM_BT | city.CIVIC_BT | city.WORSHIP_BT | {'house', 'detached', 'semidetached_house', 'terrace',
                                                                                       'bungalow', 'villa'}


def size_of(radius):
    return math.log(max(1500, min(8000, radius))/5000)


def plain(area, radius):
    a = np.log(np.clip(area, 30, 1500)/200)
    return K0 + K1*a + K2*a*a + K3*size_of(radius)


def bin_of(area):
    return round(math.log(area)/.2)


def home(b):
    """The rule is for flats and houses without a known use; city_ist.py has its own for the others, and for footprints of 1200 m² and
    more that nobody calls flats: a market, a school or a factory more often than a block of flats."""
    kind = b['tags'].get('building', 'yes')
    return kind not in OTHER and b.get('lu') not in ('industrial', 'port', 'railway', 'depot') \
        and 30 <= b['area'] and (b['area'] < 1200 or kind in ('apartments', 'residential', 'dormitory'))


class Town:
    def __init__(self, radius, rows):
        """rows = buildings with cx, cz, area, tags and `mapped` storeys or None."""
        self.radius = radius
        cells, homes, tagged = defaultdict(dict), defaultdict(int), defaultdict(int)
        for b in rows:
            if not home(b):
                continue
            homes[self.cell(b)] += 1
            if b.get('mapped'):
                tagged[self.cell(b)] += 1
                same = b['cx']//BLOCK_SIZE, b['cz']//BLOCK_SIZE, bin_of(b['area']), b['mapped']
                cells[self.cell(b)][same] = math.log(max(1, b['mapped'])) - float(plain(b['area'], radius))
        size = {c: (len(v), float(np.median(list(v.values())))) for c, v in cells.items()}
        noise = {c: BLOCK/max(1, n/8) + OWN/n for c, (n, _) in size.items()}
        trust = {c: min(1, tagged[c]/(KNOWN*homes[c])) for c in size}
        w = {c: homes[c]*trust[c] for c in size}                             # a district counts by its houses
        w = {c: v/sum(w.values()) for c, v in w.items()}
        spread = sum(w[c]**2*(DISTRICT+noise[c]) for c in size)
        self.town = sum(w[c]*size[c][1] for c in size)*TOWN/(TOWN+spread)
        self.cells = {c: (size[c][1]-self.town)*trust[c]*DISTRICT/(DISTRICT+noise[c]) for c in size}

    @staticmethod
    def cell(b):
        return int(b['cx']//DISTRICT_SIZE), int(b['cz']//DISTRICT_SIZE)

    def middle(self, b):
        """Median of the storeys here for this footprint."""
        return math.exp(float(plain(b['area'], self.radius)) + self.town + self.cells.get(self.cell(b), 0))

    def levels(self, b):
        b = b.get('twin', b)
        block = f"{b['cx']//BLOCK_SIZE:.0f}|{b['cz']//BLOCK_SIZE:.0f}|{bin_of(b['area'])}"
        d = city.sample_normal(block+'|st', 0, EVERYDAY[0]) + city.sample_normal(b['id']+'|st', 0, EVERYDAY[1])
        return int(min(city.EST_CAP[city.area_class(b['area'])], max(1, round(self.middle(b)*math.exp(max(-FAR, min(FAR, d)))))))


def pair(rows):
    """Attached homes of one size are one row or one slab: all of them take the storeys of the first (`twin`)."""
    rows = [b for b in rows if home(b) and not b.get('mapped')]
    shapes = np.array([b['poly'] for b in rows])
    if len(rows) < 2:
        return
    a, b = STRtree(shapes).query(shapes, predicate='dwithin', distance=.6)
    size = sh.area(shapes)
    same = (a < b) & (np.maximum(size[a], size[b]) < 1.25*np.minimum(size[a], size[b]))
    first = list(range(len(rows)))

    def root(k):
        while first[k] != k:
            first[k] = first[first[k]]
            k = first[k]
        return k

    for u, v in zip(a[same].tolist(), b[same].tolist()):
        u, v = sorted((root(u), root(v)))
        first[v] = u
    for k, row in enumerate(rows):
        if root(k) != k:
            row['twin'] = rows[root(k)]


def samples(key):
    import survey
    from townlib import TOWNS
    town, rows = TOWNS[key], []
    houses = survey.load(key)['houses']
    survey.doubt(town, houses)
    for h in houses:
        lv, p = survey.mapped(h), h['poly']
        if lv and .5 < lv < 40 and p.area >= 30 and h['tags'].get('building') not in OTHER - {'house', 'detached', 'villa'}:
            rows.append((math.log(max(1, lv)), math.log(min(1500, p.area)/200), size_of(town['radius']), p.centroid.x, p.centroid.y))
    return np.array(rows)


def fit():
    """Prints the constants above, their value for towns left out, and the shared variances."""
    import multiprocessing as mp
    import os
    from townlib import TOWNS
    with mp.get_context('spawn').Pool(int(os.environ.get('JOBS', 6))) as pool:
        data = [v for v in pool.imap(samples, TOWNS, chunksize=1) if len(v) >= 60]
    town = np.repeat(np.arange(len(data)), [len(v) for v in data])
    v = np.concatenate(data)
    w = 1/np.maximum(np.bincount(town), 300)[town]
    y, x = v[:, 0], np.column_stack([np.ones(len(v)), v[:, 1], v[:, 1]**2, v[:, 2]])

    def solve(s):
        q = np.sqrt(w[s])
        return np.linalg.lstsq(x[s]*q[:, None], y[s]*q, rcond=None)[0]

    guess = np.zeros(len(y))
    for k in range(len(data)):
        guess[town == k] = x[town == k] @ solve(town != k)
    print(len(data), 'towns', len(y), 'buildings; K =', solve(town >= 0).round(3),
          'explained in towns left out: %.2f' % (1 - (w*(y-guess)**2).sum()/(w*(y-(w*y).sum()/w.sum())**2).sum()))
    r = y - x @ solve(town >= 0)

    def shared(key):
        _, g, n = np.unique(key, axis=0, return_inverse=True, return_counts=True)
        s, q, two = np.bincount(g.ravel(), r), np.bincount(g.ravel(), r*r), n > 1
        return ((s**2-q)[two]/(n-1)[two]).sum()/n[two].sum()

    at = lambda size: np.column_stack([town, v[:, 3]//size, v[:, 4]//size])
    a, b, c = shared(town[:, None]), shared(at(DISTRICT_SIZE)), shared(np.column_stack([at(BLOCK_SIZE), np.round(v[:, 1]/.2)]))
    print('variances: town %.3f district %.3f block %.3f own %.3f' % (a, b-a, c-b, r.var()-c))


if __name__ == '__main__':
    fit()
