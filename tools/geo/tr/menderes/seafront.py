"""A few clusters of sunshades and pedestrian furniture along actual beach walks."""
from collections import defaultdict
from dataclasses import dataclass
from functools import lru_cache
from math import cos, sin, pi, floor
from random import Random

import shapely as sh

from details import Frame, CREAM, WHITE, BLUE, COPPER, STONE, WOOD
from features import catalogue
from promenade import bench, lantern, palm
from relief import G
from shoreline import sea
from strands import axis, distance, walks
from surface import SERVICE, STREET, ROAD, EXPRESS, ROOF


@dataclass(frozen=True)
class Prop:
    origin: tuple
    heading: tuple
    kind: str
    key: int
    paint: str = ''


# Centre locations along the waterline, then seats across, rows and colour.
# Keep long unoccupied stretches between businesses and public beaches.
BEACHES = [
    (26.97976, 38.07467, 12, 2, 'mix'),
    (26.98512, 38.07333, 18, 3, 'sky'),
    (26.99031, 38.07127, 13, 2, 'linen'),
    (26.99941, 38.06475, 22, 3, 'sky'),
    (27.00232, 38.06303, 19, 3, 'linen'),
    (27.00770, 38.05982, 15, 2, 'linen'),
    (27.01100, 38.05777, 18, 3, 'poppy'),
    (27.01729, 38.05485, 16, 2, 'mix'),
    (27.02434, 38.05353, 19, 3, 'sky'),
    (27.03463, 38.05356, 12, 2, 'linen'),
    (27.04587, 38.05034, 14, 5, 'linen'),  # Gençlik Parkı
    (27.04997, 38.04768, 19, 2, 'mix'),
    (27.05250, 38.04561, 13, 3, 'linen'),
    (27.05638, 38.04211, 14, 3, 'sky'),
    (27.06827, 38.03359, 15, 2, 'poppy'),
    (27.07010, 38.03085, 13, 2, 'linen'),
    (27.07307, 38.02531, 19, 1, 'mix'),   # 14 Evler
    (27.07278, 38.02396, 9, 1, 'mix'),
    (27.09033, 38.01755, 17, 3, 'linen'),
    (27.09448, 38.01702, 18, 1, 'mix'),
    (27.09792, 38.01624, 13, 1, 'sky'),
    (27.10099, 38.01467, 12, 1, 'poppy'),
    (27.10762, 38.00861, 21, 2, 'mix'),   # Grand Efe
    (27.10994, 38.00626, 11, 2, 'linen'),
    (27.11394, 38.00159, 14, 2, 'sky'),
    (27.11768, 37.99732, 15, 3, 'poppy'),
    (27.12920, 37.99174, 18, 3, 'sky'),
    (27.13980, 37.98794, 19, 3, 'linen')
]

CORAL = (.94, .27, .092)
YELLOW = (.98, .71, .13)
TURQUOISE = (.13, .58, .68)
OXIDE = (.62, .13, .07)
PALETTES = {
    'linen': [(.89, .78, .57), CREAM, (.83, .72, .49)],
    'sky': [BLUE, TURQUOISE, (.31, .57, .79)],
    'poppy': [CORAL, OXIDE, YELLOW],
    'mix': [BLUE, CORAL, CREAM, COPPER, OXIDE, YELLOW, TURQUOISE]
}


@lru_cache(None)
def clearance():
    # Test in metres. A road or roof across a tile boundary is still relevant.
    fixed = []
    for tag, pts, style in catalogue()[1]:
        if tag in (ROOF, 'pool', 'court', 'water', 'quay'):
            fixed.append(sh.Polygon(pts).buffer(0))
        elif tag in (SERVICE, STREET, ROAD, EXPRESS):
            fixed.append(sh.LineString(pts).buffer(style*.5))
    fixed.append(sea())
    walkways = [p.buffer(w*.5) for p, w in walks().values()]
    return sh.STRtree(fixed), sh.STRtree(walkways), G.array('height'), G.array('water')


def suitable(point, kind):
    fixed, paths, terrain, water = clearance()
    ix, iz = int((point[0]-G.x)/G.dem), int((point[1]-G.z)/G.dem)
    h = terrain[iz:iz+2, ix:ix+2]
    if water[iz:iz+2, ix:ix+2].any() or h.min() < .17:
        return False
    p = sh.Point(*point)
    radius = {'shade': 1.68, 'palm': 2.31, 'bench': 1.18, 'lamp': .48}[kind]
    if fixed.query(p, predicate='dwithin', distance=radius).size:
        return False
    if kind == 'shade':
        return h.max() < 4.5 and h.max()-h.min() < .56 and not paths.query(
            p, predicate='dwithin', distance=radius).size
    return h.max()-h.min() < 1.68


@lru_cache(None)
def props():
    cells = defaultdict(list)
    existing = defaultdict(list)

    def add(a, inset, kind, key, colour=''):
        p = a.at(0, inset)
        if not suitable(p, kind):
            return
        # Avoid overlaps at the joins and at the two ends of winding bays.
        u, v = floor(p[0]/5), floor(p[1]/5)
        for i in range(u-1, u+2):
            for j in range(v-1, v+2):
                for x, z in existing[i, j]:
                    if (p[0]-x)**2+(p[1]-z)**2 < 3.12**2:
                        return
        existing[u, v].append(p)
        cell = floor(p[0]/1000), floor(p[1]/1000)
        cells[cell].append(Prop(p, (a.c, a.s), kind, key, colour))

    for index, (name, (line, width)) in enumerate(walks().items()):
        period = 22 if name in ('14 Evler', 'Gençlik', 'Çukuraltı') else 36
        rng = Random(170+index)
        for i in range(0, int(line.length)-period, period):
            key = rng.getrandbits(30)
            add(axis(i+1, line), -.5*width-.41, 'palm', key)
            add(axis(i+.42*period, line), -.46*width, 'lamp', key+1)
            if key % 3:
                add(axis(i+.68*period, line), -.36*width, 'bench', key+2)
    for lon, lat, cols, rows, palette in BEACHES:
        rng = Random(round(lon*1e5))
        d = distance(lon, lat)
        for row in range(rows):
            for col in range(cols):
                if palette == 'mix' and rng.random() < .13:
                    continue
                offset = (col-(cols-1)*.5)*4.26 + (2.2 if col*2 >= cols else -2.2)
                a = axis(d+offset+rng.uniform(-.2, .2), span=10)
                inset = -6.15-4.8*row+rng.uniform(-.26, .26)
                add(a, inset, 'shade', rng.getrandbits(30), palette)
    return cells


def parasol(t, key, palette, base=0, table=False):
    """Folded canvas, paired sunbeds and a shared support. Mids keep just the shade."""
    colours = PALETTES[palette]
    tint = colours[key % len(colours)]
    accent = CREAM if palette in ('linen', 'sky') or key % 4 else tint
    n = 6 if t.far else 8
    r = 1.22+(key % 5)*.048
    y = base+2.38
    rim = [(r*cos(i*2*pi/n), r*sin(i*2*pi/n), y+.041*(i%2)) for i in range(n)]
    for i, p in enumerate(rim):
        t.tri([(0, 0, y+.59), p, rim[i-1]], tint if i % 2 else accent)
    if t.far:
        return
    t.shell([(.066, 0), (0, .066), (-.066, 0), (0, -.066)], base, y+.53, WOOD)
    if table:
        t.block(-.59, -.59, .59, .59, base+.82, base+.91, WOOD)
        t.top(-.59, .59, -.59, .59, base+.91, CREAM)
        for u in (-.91, .91):
            t.block(u-.24, -.43, u+.24, .43, base, base+.46, WOOD, lid=CREAM)
            t.block(u*1.21-.045, -.43, u*1.21+.045, .43, base+.46, base+.91, COPPER)
        return
    for u in (-.74, .74):
        t.top(u-.33, u+.33, -.45, .98, base+.37, WHITE)
        t.top(u-.33, u+.33, -1.0, -.45, base+.74, tint, front=base+.37)
        t.panel(u-.29, u+.29, .79, base, base+.37, STONE)
        t.panel(u-.29, u+.29, -.37, base, base+.37, STONE, -1)
        for side in (-1, 1):
            t.panel(-.39, .81, u+.29*side, base+.23, base+.37, WHITE, -side, end=True)


def draw(builder, key):
    for obj in props().get(key, ()):
        t = Frame(builder, obj.origin, obj.heading)
        if obj.kind == 'palm':
            palm(t, obj.key, 7.71+(obj.key % 9)*.39)
        elif obj.kind == 'shade':
            parasol(t, obj.key, obj.paint)
        elif not builder.lod:
            if obj.kind == 'lamp':
                lantern(t)
            else:
                bench(t)
