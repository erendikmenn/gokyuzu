"""Near-field Aegean details, merged into the standard city meshes."""
from math import cos, sin, pi, hypot

from houses import city
from konak_pier import Site, STUCCO, METAL, WHITE, WOOD, INK
import city_mesh as mesh

BLUE = (.068, .24, .49)
CREAM = (.97, .92, .79)
STONE = (.66, .64, .56)
COPPER = (.15, .4, .37)
BRASS = (.87, .58, .18)
PANEL = (.03, .082, .162)
BALCONY = (CREAM, WHITE, BLUE, (.31, .52, .56), WOOD, (.33, .32, .28))
CANVAS = (BLUE, COPPER, (.82, .39, .18), (.84, .65, .38), WHITE)


class Frame(Site):
    """A right-handed local frame with an optional shared building anchor."""
    def __init__(self, builder, origin, tangent=(1, 0), anchor=None, seed=.5):
        super().__init__(builder, mesh.LAYER, {'a': anchor or origin, 'seed': seed})
        self.x, self.z = builder.L(*origin)
        self.c, self.s = (v/hypot(*tangent) for v in tangent)

    def p(self, point, h):
        u, v = point
        return self.x + self.c*u-self.s*v, h, self.z + self.s*u+self.c*v

    def sheet(self, points, color, style=STUCCO):
        self.quad(*(self.p((u, v), h) for u, v, h in points), color, style)

    def top(self, a, b, v, w, h, color, style=STUCCO, front=None):
        f = h if front is None else front
        self.sheet([(a, v, h), (a, w, f), (b, w, f), (b, v, h)], color, style)

    def tri(self, points, color, style=STUCCO):
        q = [self.p((u, v), h) for u, v, h in points]
        self.builder.buf.tri(q, [(0, 0), (.5, 0), (.25, .5)], mesh.LAYER[style],
                             color, self.anchor, self.seed)


def sides(builder, b):
    """Street sides first, then the sides that face south or west to the sea."""
    ring = b['p']
    segments = dict(b['e'][0]) if b.get('e') else {}
    for index, (x, z) in enumerate(ring):
        u, v = ring[(index+1)%len(ring)]
        length = hypot(u-x, v-z)
        if length < 3:
            continue
        front = segments.get(index, [[-1, 0]])
        if any(y > 0 for y, _ in front):
            continue
        priority = (2*max(s for _, s in front) + min(14, length)/7
                    + ((x-u)*.56 - (v-z)*.44)/length)
        yield priority, length, Frame(builder, ((x+u)*.5, (z+v)*.5), (x-u, z-v), b['a'], b['seed'])


def galleries(builder, b):
    if b['lv'] < 2:
        return
    hotel = b['kind'] == 'hotel'
    if not hotel and city.rnd01(b['id'], 'balcony') > .62:
        return
    edges = sorted(sides(builder, b), key=lambda row: -row[0])
    for _, width, t in edges if hotel else edges[:1]:
        if width < 5:
            continue
        count = max(1, int(width/6)) if hotel else 1
        depth = 1.45 if hotel else 1.12
        span = min(width-.91, width*.9 if hotel else 5.6)*.5
        rail = BALCONY[int(t.seed*len(BALCONY))%len(BALCONY)]
        for k in range(1, b['lv']):
            y = k*b['h']/b['lv']
            t.top(-span, span, -.03, depth, y, STONE)
            t.panel(-span, span, depth, y-.19, y+.12, WHITE)
            t.panel(-span, span, depth, y+.11, y+.82, rail)
            t.top(-span, span, depth-.14, depth+.03, y+.82, CREAM)
            for sign in (-1, 1):
                t.panel(-.05, depth, sign*span, y-.19, y+.82, CREAM, -sign, end=True)
            for j in range(1, count):
                p = -span + 2*span*j/count
                t.panel(p-.08, p+.08, depth+.07, y+.06, y+.86, WHITE)
        if not hotel and t.seed < .44:
            h = b['h']-.47
            colour = CANVAS[int(t.seed*19)%len(CANVAS)]
            t.top(-span, span, -.08, depth+.1, h, colour, front=h-.38)
            t.panel(-span, span, depth+.1, h-.57, h-.38, colour)


def roof_gear(builder, b):
    if b['roof']['t'] == 'flat' or b['kind'] != 'house':
        return
    pick = city.rnd01(b['id'], 'roof-gear')
    if pick > .63:
        return
    rect = b['roof']['rect']
    axes = [(u-x, v-z) for (x, z), (u, v) in zip(rect[:2], rect[1:3])]
    long, short = sorted(axes, key=lambda a: -hypot(*a))
    a, d = hypot(*long)*.5, hypot(*short)*.5
    if d < 2.15 or a < 3.3:
        return
    if long[0]+.36*long[1] < 0:
        long = -long[0], -long[1]
    centre = tuple((v+w)*.5 for v, w in zip(rect[0], rect[2]))
    t = Frame(builder, centre, long, anchor=b['a'], seed=b['seed'])
    peak = b['h']+b['roof']['rise']
    slope = b['roof']['rise']/d
    if pick > .47:
        t.block(.54, .87, 1.04, 1.33, peak-1.53, peak+.51, STONE, lid=INK)
        return
    # A tilted pair of blue glazed collectors and a slender horizontal white
    # tank. The rear edge of a hip narrows at the ridge, so slide it down.
    v = max(.31, 1.03-(a-d)) if b['roof']['t'] == 'hip' else .31
    end = min(d-.05, v+1.43)
    high, low = peak-v*slope+.27, peak-end*slope+.08
    t.top(-.98, .98, v, end, high, PANEL, METAL, front=low)
    t.top(-.04, .04, v, end, high+.04, STONE, front=low+.04)
    t.panel(-.98, .98, end, low-.11, low, STONE)
    r = .245
    ring = [(v+r*cos(i*pi/3), high+.15+r*sin(i*pi/3)) for i in range(6)]
    for k, (z, y) in enumerate(ring):
        u, h = ring[(k+1)%len(ring)]
        t.sheet([(-.91, z, y), (.91, z, y), (.91, u, h), (-.91, u, h)], WHITE, METAL)
    for sign in (-1, 1):
        side = ring if sign < 0 else ring[::-1]
        for i in range(1, 5):
            t.tri([(sign*.91, *side[n]) for n in (0, i, i+1)], STONE)


def arches(t, width):
    count = max(1, round(width/5))
    for k in range(count):
        c = width*((k+.5)/count-.5)
        for r, v, y, tint in [(1.04, .08, 1.32, WHITE), (.81, .15, 1.57, PANEL)]:
            t.panel(c-r, c+r, v, y, 4.88, tint)
            for j in range(6):
                a, b = j*pi/6, (j+1)*pi/6
                t.tri([(c, v, 4.87), (c+r*cos(a), v, 4.88+r*sin(a)),
                       (c+r*cos(b), v, 4.88+r*sin(b))], tint)
        t.panel(c-.06, c+.06, .23, 1.56, 5.68, CREAM)
        t.panel(c-.83, c+.83, .23, 3.5, 3.62, CREAM)


def orta_windows(t, width):
    """Small high windows below the red eave, separate from the lower hall."""
    count = 2 if width < 25 else 5
    for k in range(count):
        u = width*((k+.5)/count-.5)
        for base, top, r in [(1.16, 2.79, .79), (4.31, 5.52, .63)]:
            for d, v, colour in [(.16, .09, WHITE), (.065, .14, WOOD), (0., .18, PANEL)]:
                t.panel(u-r-d, u+r+d, v, base-d, top, colour)
                for j in range(6):
                    a, b = j*pi/6, (j+1)*pi/6
                    t.tri([(u, v, top-.01), (u+(r+d)*cos(a), v, top+(r+d)*sin(a)),
                           (u+(r+d)*cos(b), v, top+(r+d)*sin(b))], colour)
            t.panel(u-.046, u+.046, .21, base, top+r, WOOD)
            t.panel(u-r, u+r, .21, top-.11, top, WOOD)
    t.panel(-width*.5, width*.5, .12, 3.76, 3.92, WHITE)


def clerestory(builder, anchor, x, z, radius, sides, y):
    """Latticed pointed windows around each of the seven Gümüldür drums."""
    for k in range(sides):
        direction = (k+.5)*2*pi/sides
        r = radius*cos(pi/sides)
        pos = x+r*cos(direction), z+r*sin(direction)
        t = Frame(builder, pos, (sin(direction), -cos(direction)), anchor)
        for u in ((-.69, .69) if sides == 12 else (0.,)):
            t.panel(u-.37, u+.37, .033, y+.13, y+.73, WHITE)
            t.tri([(u-.37, .033, y+.73), (u+.37, .033, y+.73), (u, .033, y+1.05)], WHITE)
            t.panel(u-.24, u+.24, .077, y+.17, y+.69, PANEL)
            t.panel(u-.035, u+.035, .128, y+.19, y+.72, CREAM)
            t.panel(u-.25, u+.25, .128, y+.39, y+.47, CREAM)


def civic(builder, b):
    """Reference-specific silhouettes for the five neighbourhood halls."""
    site, mq = b['site'], b['mq']
    tint = (1, .79, .45) if site == 'yesevi' else CREAM
    near = not builder.lod
    hall = dict(b, c=tint, s=mesh.LAYER[STUCCO], rear=mesh.LAYER[STUCCO], mq=None)
    builder.building(hall)
    anchor, seed = builder.L(*b['a']), b['seed']
    if near:
        for _, length, t in sides(builder, b):
            if site == 'orta':
                orta_windows(t, length)
            else:
                arches(t, length)
            t.panel(-length*.5, length*.5, .09, b['h']-.51, b['h']-.18, WHITE)
            t.panel(-length*.5, length*.5, .09, .0, .82, STONE)
    x, z, r, y, drum, rise = mq['d']
    if site in ('gumuldur', 'yesevi'):
        builder.mosque(dict(d=mq['d'], m=[]), anchor, seed, tint)
        if near:
            builder.ring_prism(x, z, r*1.04, y+drum-.17, y+drum+.03, 16, mesh.METAL, (.61, .22, .13), anchor, seed)
            builder.ring_prism(x, z, .13, y+drum+rise-.18, y+drum+rise+1.7, 6,
                               mesh.METAL, BRASS, anchor, seed, r_top=.03)
        if site == 'gumuldur':
            if near:
                clerestory(builder, b['a'], x, z, r, 12, y)
            for k in range(6):
                dx, dz = 5.55*(-1 if k < 3 else 1), 8.8*(k%3-1)
                u, v = x+dx*.96+dz*.28, z+dz*.96-dx*.28
                builder.ring_prism(u, v, 2.64, y-.25, y+1.32, 10, mesh.MINARET, tint, anchor, seed)
                builder.ring_prism(u, v, 2.74, y+1.13, y+1.32, 10, mesh.MINARET,
                                   (.62, .18, .11), anchor, seed)
                if near:
                    clerestory(builder, b['a'], u, v, 2.64, 10, y)
                builder.dome(u, v, 2.68, y+1.32, 1.68, 10, 3 if near else 1, mesh.LEAD, anchor, seed)
    for u, v, radius, height in mq['m']:
        if not near:
            builder.minaret(u, v, radius, height, anchor, seed)
            continue
        cap = COPPER if site == 'yesevi' else mesh.LEAD
        for bottom, top, r0, r1, c in [
            (0, .21, 1.28, 1.28, STONE), (.21, .26, 1.28, .79, WHITE),
            (.26, .64, .79, .73, WHITE), (.64, .695, .73, 1.39, CREAM),
            (.695, .728, 1.39, 1.39, cap), (.728, .735, 1.4, .66, WHITE),
            (.735, .835, .66, .66, WHITE), (.835, .844, .73, .73, BRASS),
            (.844, .975, .73, .049, cap), (.975, 1, .075, .031, BRASS)
        ]:
            builder.ring_prism(u, v, radius*r0, bottom*height, top*height, 12,
                               mesh.MINARET, c, anchor, seed, r_top=radius*r1)


def build(builder, b):
    if b.get('site'):
        return civic(builder, b)
    builder.building(b)
    if not builder.lod and b.get('kind') in ('house', 'hotel'):
        galleries(builder, b)
        roof_gear(builder, b)
