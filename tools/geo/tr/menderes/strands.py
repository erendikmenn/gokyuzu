"""Shared, surveyed coastal coordinates for paving, plants and street furniture."""
from dataclasses import dataclass
from functools import lru_cache
from math import hypot

import shapely as sh
from shapely.ops import substring

from areas import shoreline
from common import local
from survey import read


@dataclass(frozen=True)
class Axis:
    """Metres along the shore, with positive v facing out to sea."""
    x: float
    z: float
    c: float
    s: float

    def at(self, u, v):
        return self.x+self.c*u-self.s*v, self.z+self.s*u+self.c*v

    def rectangle(self, a, b, c, d):
        return [self.at(u, v) for u, v in ((a, b), (c, b), (c, d), (a, d))]


@lru_cache(None)
def coast():
    line = max(sh.get_parts(sh.line_merge(shoreline())), key=lambda seg: seg.length)
    if line.coords[0][0] > line.coords[-1][0]:
        line = line.reverse()
    return line


def distance(lon, lat):
    return coast().project(sh.Point(*local(lon, lat)))


def axis(d, line=None, span=6):
    line = coast() if line is None else line
    start, end = line.interpolate(max(0., d-span)), line.interpolate(min(line.length, d+span))
    dx, dz = end.x-start.x, end.y-start.y
    mag = hypot(dx, dz)
    p = line.interpolate(d)
    return Axis(p.x, p.y, dx/mag, dz/mag)


# Fill modest gaps between mapped beach polygons. Ends are deliberately tied
# to geographical points so a changed coast outside the town cannot shift them.
GAPS = [
    ((27.03630, 38.05350), (27.04587, 38.05034), 34, 35),
    ((27.04587, 38.05034), (27.05250, 38.04561), 35, 34),
    ((27.05250, 38.04561), (27.05495, 38.04347), 34, 26),
    ((27.05495, 38.04347), (27.05983, 38.03864), 26, 17),
    ((27.07092, 38.02954), (27.07221, 38.02681), 9, 10),
    ((27.07221, 38.02681), (27.07251, 38.02313), 10, 12),  # 14 Evler
    ((27.09121, 38.01756), (27.09796, 38.01622), 12, 9),   # Çukuraltı
    ((27.09796, 38.01622), (27.10209, 38.01392), 9, 8),
    ((27.12270, 37.9941), (27.12730, 37.99287), 19, 21),
    ((27.12730, 37.99287), (27.13128, 37.99010), 21, 19)
]

# OSM footways. Keep their curvature and road intersections even where
# shoreline offsets vary by tens of metres near the ends of the promenade.
WALKS = {
    130346209: ('14 Evler', 4),
    117459983: ('Çukuraltı', 5),
    166676978: ('Sevgi Cd.', 4),
    758264875: ('Gümüldür Batı', 4),
    758264876: ('Gümüldür Doğu', 4)
}
PARK = Axis(-161946.4, 332069.76, .832050294, .554700196)


@lru_cache(None)
def strips():
    result = []
    for start, end, w0, w1 in GAPS:
        lo, hi = distance(*start), distance(*end)
        n = max(3, round((hi-lo)/9))
        rim = [axis(lo+(hi-lo)*k/n, span=13).at(0, -w0-(w1-w0)*k/n) for k in range(n+1)]
        outline = list(substring(coast(), lo, hi).coords)+rim[::-1]
        for part in sh.get_parts(sh.Polygon(outline).buffer(0)):
            if part.area > 4:
                result.append(list(part.exterior.coords))
    return result


@lru_cache(None)
def walks():
    result = {}
    for oid, _, pts in read():
        if oid not in WALKS:
            continue
        title, width = WALKS[oid]
        line = sh.LineString([local(*p) for p in pts])
        if distance(*pts[0]) > distance(*pts[-1]):
            line = line.reverse()
        result[title] = (line, width)
    if len(result) != len(WALKS):
        raise ValueError('Check the Menderes waterfront way IDs for this survey')
    # The park promenade is only partially mapped. Follow the beach and
    # smoothly meet the surveyed Sevgi Yolu junction south of the football pitch.
    lo, hi = distance(27.04281, 38.05169), distance(27.05328, 38.04495)
    n = round((hi-lo)/12)
    path = [axis(lo+(hi-lo)*k/n, span=15).at(0, -36.5) for k in range(n+1)]
    result['Gençlik'] = (sh.LineString([(-162150.3, 331874.9), (-162171, 331901),
                                        *path[3:], (-161231.7, 332680.8)]), 6)
    return result


def park_plan():
    """12,000 m² recreation area between 1106 Sk. and the seafront."""
    yield 'lawn', PARK.rectangle(-103, -105, 63, -35)
    for a, b, c, d in [
            (-102, -105, -98, -36), (-101, -105, 63, -101),
            (-97, -95, 53, -91), (-58, -105, -54, -35),
            (48, -105, 53, -35), (-34, -105, -30, -35),
            (-31, -86, 25, -44), (26, -78, 48, -72),
            (-101, -63, 50, -59), (4, -105, 9, -36)]:
        yield 'plaza', PARK.rectangle(a, b, c, d)
    yield 'plaza', list(sh.Point(PARK.at(-51, -77)).buffer(15).exterior.coords)
    yield 'play', PARK.rectangle(-61, -58, -37, -41)
    for a, b, c, d in [(-24, -77, -8, -68), (-22, -58, -9, -49), (8, -78, 20, -69), (9, -60, 20, -49)]:
        yield 'flower', PARK.rectangle(a, b, c, d)
