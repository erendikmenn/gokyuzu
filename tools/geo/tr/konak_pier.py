"""Konak pier and Bergama Vapuru. Original meshes for the existing İzmir city tile.

Run after city_build.py and before package.py. The normal building pipeline
retains the individual collision envelopes and generates the distant blocks.
The two closer levels use the existing city atlas, buffers and draw call.
"""
from math import cos, sin, pi, hypot
from pathlib import Path
import json
import os
import sys


TERMINAL = 'w48598130'
FERRY = 'w1423063072'
TILE = (-156, 291)
X, Z = -155010.26, 291188.62
# Local u points ashore. Local v runs towards the moored ferry.
C, S = cos(.146), sin(.146)


def world(u, v):
    return X+C*u-S*v, Z+S*u+C*v


def rect(u0, v0, u1, v1):
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def apply(records):
    """Break up the two surveyed envelopes into low decks and the taller roof parts."""
    out = []
    for b in records:
        oid = b['id']
        if oid not in (TERMINAL, FERRY):
            out.append(b)
            continue
        if oid == TERMINAL:
            # Two glazed bays continue above the promenade on the long sides.
            hall = [(-29.3, -11.2), (-18.3, -11.2), (-18.3, -15.75), (-6.5, -15.75),
                    (-6.5, -11.2), (1.1, -11.2), (1.1, 11.2), (-6.5, 11.2),
                    (-6.5, 15.75), (-18.3, 15.75), (-18.3, 11.2), (-29.3, 11.2)]
            shells = [
                ('', 0, 5.12, None),
                ('hall', 5.12, 9.25, hall),
                ('lantern', 9.25, 14.47, rect(-17.43, -4.6, -7.43, 4.6)),
            ]
        else:
            shells = [
                ('', 0, 6.86, None),
                ('wheelhouse', 6.86, 9.46, rect(-8.74, 24.42, 3.93, 30.4)),
                ('mast', 9.46, 14.96, rect(-7.85, 26.8, -7.07, 27.8)),
            ]
        for name, base, top, outline in shells:
            ring = [[round(c, 2) for c in world(*p)] for p in outline] if outline else b['p']
            out.append(dict(b, id=oid+(':'+name if name else ''), p=ring, p1=None, e=None,
                            h=top, base=base, lv=1, roof={'t': 'flat'}, s=2, g=-1, rear=2, side=19, rs=32,
                            c=[.93, .99, 1.0], rc=[.46, .66, .61]))
    return out


WHITE = (.987, 1., 1.)
STONE = (.478, .512, .554)
GREEN = (.037, .341, .172)
COPPER = (.296, .548, .527)
LIGHT = (.511, .738, .647)
RIM = (.091, .133, .158)
WOOD = (.431, .259, .151)
BLUE = (.039, .177, .536)
INK = (.029, .034, .046)
RED = (.976, .075, .021)
GLASS = (.592, .716, .767)
STUCCO = 'blank_stucco'
METAL = 'roof_metal'


class Site:
    def __init__(self, builder, layers, record):
        self.builder = builder
        self.layers = layers
        self.far = bool(builder.lod)
        self.anchor = builder.L(*record['a'])
        self.seed = record['seed']

    def p(self, point, h):
        x, z = self.builder.L(*world(*point))
        return x, h, z

    def quad(self, a, b, c, d, color, style=STUCCO, uv=None):
        if uv is None:
            u = max(.07, hypot(b[0]-a[0], b[2]-a[2])/6)
            v = max(.04, abs(d[1]-a[1])/7.6)
            uv = [(0, 0), (u, 0), (u, v), (0, v)]
        self.builder.buf.quad([a, b, c, d], uv, self.layers[style], color, self.anchor, self.seed)

    def shell(self, lower, y0, y1, color=WHITE, upper=None, style=STUCCO, lid=None):
        top = upper if upper is not None else lower
        for i, pt in enumerate(lower):
            self.quad(self.p(pt, y0), self.p(lower[i-1], y0), self.p(top[i-1], y1),
                      self.p(top[i], y1), color, style)
        if lid:
            # Centre fan. Identical side and cap edges keep the taper closed.
            centre = tuple(sum(x)/len(top) for x in zip(*top))
            for i, pt in enumerate(top):
                tri = [centre, pt, top[i-1]]
                self.builder.buf.tri([self.p(p, y1) for p in tri], [(u/8, v/8) for u, v in tri],
                                     self.layers[METAL], lid, self.anchor, self.seed)

    def block(self, u0, v0, u1, v1, y0, y1, color=WHITE, style=STUCCO, lid=None):
        self.shell(rect(u0, v0, u1, v1), y0, y1, color, style=style, lid=lid)

    def post(self, u, v, y0, y1, diameter, color=WHITE, n=6):
        self.shell([(u+diameter*.5*cos(i*2*pi/n), v+diameter*.5*sin(i*2*pi/n))
                    for i in range(n)], y0, y1, color, lid=color)

    def panel(self, u0, u1, v, h0, h1, color, sign=1, style=STUCCO, *, end=False):
        def p(u, h):
            return self.p((v, u) if end else (u, v), h)
        # Carry continuous facade coordinates along the decks, including across
        # individual panes, so each room samples its own light in night mode.
        start = round((u0+u1)*.25)
        bottom = round(h0/3)*.5+.031
        right = start+max(.111, (u1-u0)/6.)
        top = bottom+max(.078, (h1-h0)/7.6)
        if sign < 0:
            u0, u1 = u1, u0
        self.quad(p(u0, h0), p(u1, h0), p(u1, h1), p(u0, h1), color, style,
                  [(start, bottom), (right, bottom), (right, top), (start, top)])

    def circle(self, u, v, h, r, tint, sign, n=7, *, end=False):
        # Fenders and orange lifebuoys share a hollow ring profile.
        def point(k, radius):
            a = k*2*pi/n
            x = u+sign*radius*cos(a)
            return self.p((v, x) if end else (x, v), h+radius*sin(a))
        for k in range(n):
            self.quad(point(k, r), point(k+1, r), point(k+1, .53*r), point(k, .53*r), tint)


def signboard(site, text, centre, side, height, size, sign=1, *, end=False):
    script = {
        'K': [[(0, 0), (0, 6)], [(4, 6), (0, 2.6), (4, 0)]],
        'O': [[(1, 0), (3, 0), (4, 1), (4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0)]],
        'N': [[(0, 0), (0, 6), (4, 0), (4, 6)]],
        'A': [[(0, 0), (2, 6), (4, 0)], [(.8, 2), (3.2, 2)]],
        'B': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 4), (3, 3), (0, 3)],
              [(3, 3), (4, 2), (4, 1), (3, 0), (0, 0)]],
        'E': [[(4, 0), (0, 0), (0, 6), (4, 6)], [(0, 3), (3, 3)]],
        'R': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 4), (3, 3), (0, 3)], [(2, 3), (4, 0)]],
        'G': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0), (4, 0), (4, 3), (2, 3)]],
        'M': [[(0, 0), (0, 6), (2, 2), (4, 6), (4, 0)]],
    }
    for i, ch in enumerate(text):
        for line in script[ch]:
            for (x, y), (u, h) in zip(line, line[1:]):
                dx, dy = u-x, h-y
                length = max(hypot(dx, dy), .1)
                def stroke(s, t, k):
                    pos = centre+sign*((s+6*i-3*len(text)+1)*size+k*.058*dy/length)
                    return site.p((side, pos) if end else (pos, side), height+size*t-k*.058*dx/length)
                site.quad(stroke(x, y, -1), stroke(x, y, 1), stroke(u, h, 1), stroke(u, h, -1), INK)

def terminal(t):
    # The pier stands on the low causeway. Its forecourt and fenders follow
    # the same anchor height instead of undulating with the nearshore water.
    t.block(-34.6, -21.7, 5.7, 21.45, 0, .86, STONE, lid=STONE)
    t.block(5.58, -10.21, 40., 10.2, 0, .84, STONE, lid=STONE)
    t.block(-28.95, -10.51, .41, 10.51, .85, 4.36, GLASS, 'glass_green')
    t.block(-28.36, -10.12, -.13, 10.15, 4.36, 8.55, WHITE)
    t.block(.21, -7.38, 32.99, 8.01, .82, 4.41, GLASS, 'glass_green')
    t.block(.15, -7.77, 33.46, 8.51, 4.35, 5.12, WHITE, lid=WHITE)
    t.shell(rect(-29.27, -11.14, 1., 11.25), 8.36, 9.25, COPPER,
            rect(-24.75, -7.83, -1.93, 7.8), METAL, WHITE)
    t.shell(rect(-17.42, -4.61, -7.44, 4.61), 9.23, 14.47, COPPER,
            rect(-16.34, -3.28, -8.52, 3.28), METAL, LIGHT)
    if t.far:
        return
    t.block(-29.23, -11.23, 1.1, 11.27, 4.18, 4.72, WHITE, lid=WHITE)
    t.block(-29.48, -9.65, -27.86, 9.65, 5.29, 7.45, GLASS, 'glass_blue', WHITE)
    t.block(-29.53, -9.94, -27.79, 9.91, 4.38, 5.35, WHITE)
    t.block(-29.74, -10.31, -27.5, 10.32, 7.45, 8.16, COPPER, METAL, LIGHT)
    signboard(t, 'KONAK', 0, -29.7, 4.49, .116, end=True)
    t.panel(-21.69, 21.41, -34.71, .068, .192, RIM, end=True)
    for i in range(11):
        t.circle(-18.8+3.75*i, -34.82, .468, .392, INK, 1, end=True)
        t.panel(-9.31+1.8*i, -9.19+1.8*i, -29.623, 5.32, 7.45, WHITE, end=True)
    t.panel(-10.33, 10.29, -29.24, 2.62, 2.77, WHITE, end=True)
    for i in range(11):
        v = -10.4+2.07*i
        t.block(-29.17, v-.079, -28.79, v+.079, .78, 4.2, WHITE)
    for i in range(3):
        t.block(5.85+i*9.17, -5.83, 13.71+i*9.17, 6.39, 5.11, 5.32, STONE, METAL, LIGHT)
    for sign in [-1, 1]:
        # Bays projecting beyond the glazed hall carry the original copper hoods.
        t.block(-17.48, min(8.9*sign, 14.48*sign), -7.22, max(8.9*sign, 14.48*sign), 4.2, 7.86, WHITE)
        t.block(-17.38, min(10.3*sign, 14.16*sign), -7.37, max(10.3*sign, 14.16*sign),
                .852, 4.214, GLASS, 'glass_green')
        t.panel(-17.24, -7.46, 14.61*sign, 5.85, 7.54, GLASS, sign, 'glass_blue')
        t.panel(-27.94, -17.6, 10.37*sign, 5.42, 7.66, GLASS, sign, 'glass_blue')
        t.panel(-7.11, -.54, 10.35*sign, 5.42, 7.27, GLASS, sign, 'glass_blue')
        top = -15.76 if sign < 0 else 9.59
        t.shell(rect(-18.31, top, -6.51, top+6.17), 7.75, 8.97, COPPER,
                rect(-17.71, top+.67, -7.11, top+5.5), METAL, LIGHT)
        signboard(t, 'KONAK', -12.39, 14.67*sign, 4.75, .128, sign)
        for k in range(10):
            u = -28.74+3.179*k
            t.block(u, 10.49*sign-.16, u+.18, 10.49*sign+.16, .84, 4.18, WHITE)
        for i in range(10):
            u = -16.9+i*.99
            t.quad(t.p((u*sign-12.43*(1-sign), 4.73*sign), 9.19),
                   t.p(((u+.134)*sign-12.43*(1-sign), 4.73*sign), 9.19),
                   t.p((((u+12.43)*.779+.134)*sign-12.43, 3.39*sign), 14.48),
                   t.p(((u+12.43)*.779*sign-12.43, 3.39*sign), 14.48), RIM)
        for i in range(14):
            t.circle(-31.92+2.78*i, -21.81 if sign < 0 else 21.58, .47, .393, INK, sign)
        for h in [1.32, 1.9]:
            t.panel(-33., -19.71, 20.88*sign, h, h+.12, BLUE, sign)
        for u in [-32.74, -28.63, -24.48, -20.33]:
            t.post(u, 20.8*sign, .83, 2.08, .168, BLUE, 4)
        z = 20.62*sign
        for k in range(5):
            t.post(-14.65+k*4.35, z, .81, 1.42, .47, RED, 4)


def ensign(t):
    for sign in (-1, 1):
        t.panel(-28.68, -26.47, 27.42+.08*sign, 7.41, 8.84, RED, sign)

        def p(u, h):
            return t.p((-27.29-u, 27.42+.184*sign), 8.119+h)

        # Raised white shapes on both sides stay legible after city quantisation.
        def crescent(j, inner):
            q = j/11
            x = .739+q*(2*pi-1.478)
            r = .394-.133*inner
            return p(r*cos(x)+.086*inner, r*sin(x))

        for k in range(11):
            pts = [crescent(k, 0), crescent(k+1, 0), crescent(k+1, 1), crescent(k, 1)]
            t.quad(*pts[::(-sign)], WHITE)
        for k in range(10):
            def star(i):
                r = .216 if i%2 == 0 else .102
                return p(.412+r*cos(i*pi/5), r*sin(i*pi/5))
            tri = [p(.412, 0), star(k), star(k+1)]
            t.builder.buf.tri(tri[::(-sign)], [(0, 0), (1, 0), (0, 1)],
                              t.layers[STUCCO], WHITE, t.anchor, t.seed)


def bergama(t):
    # The moored hull runs parallel to the quay with its bow facing the shore.
    stations = [
        (-28.63, 1.03), (-27.67, 2.83), (-24.36, 4.17), (-19., 4.31), (3.9, 4.37),
        (8.33, 4.12), (12.86, 2.82), (16.61, 1.31), (18.98, .123),
    ]
    def hull(scale):
        p = [(u, 27.51+u*.014-r*scale) for u, r in stations]
        return p+[(u, 27.51+u*.014+r*scale) for u, r in reversed(stations)]
    t.shell(hull(.76), 0, 1.59, GREEN, hull(1), lid=WOOD)
    if not t.far:
        t.shell(hull(1.02), 1.41, 1.74, RIM, hull(1.026))
        # Open deck at the waist, closed bulwarks rising towards the bow.
        for sign in (-1, 1):
            for i in range(1, len(stations)):
                def rail(j, h):
                    u, r = stations[j]
                    return t.p((u, 27.51+.014*u+sign*r), h)
                high = [2.72, 2.66, 2.39, 2.13, 2.13, 2.31, 3.28, 3.51, 3.83]
                a, b = (i-1, i) if sign > 0 else (i, i-1)
                t.quad(rail(a, 1.62), rail(b, 1.62), rail(b, high[b]), rail(a, high[a]), WHITE)
    t.block(-25.41, 24.14, 10.7, 30.87, 1.56, 4.21, WHITE, 'roof_membrane', WHITE)
    t.block(-25.97, 23.77, 11.16, 31.15, 4.12, 6.85, WHITE, 'roof_membrane', WHITE)
    t.block(-8.74, 24.42, 3.937, 30.4, 6.8, 9.41, WOOD, lid=RIM)
    if t.far:
        for sign in [-1, 1]:
            t.panel(-25.29, 10.8, 31.33 if sign>0 else 23.59, 5.284, 6.527, GLASS, sign, 'glass_blue')
        return
    t.block(-26.12, 23.63, 11.3, 31.32, 6.78, 6.981, STONE, lid=WHITE)
    t.block(-9.11, 24.14, 4.28, 30.68, 9.16, 9.46, INK, lid=RIM)
    t.block(3.82, 24.63, 4.08, 30.15, 7.71, 8.96, GLASS, 'glass_blue', RIM)
    t.block(-8.91, 24.63, -8.52, 30.15, 7.71, 8.96, GLASS, 'glass_blue', RIM)
    for sign in [-1, 1]:
        for i in range(4):
            z = 24.1+1.721*i
            t.panel(z, z+1.25, -26.098 if sign>0 else 11.29, 5.289, 6.51,
                    GLASS, sign, 'glass_blue', end=True)
            t.panel(z+.29, z+1.15, -25.58 if sign>0 else 10.86, 2.85, 3.9,
                    GLASS, sign, 'glass_blue', end=True)
    signboard(t, 'BERGAMA', 27.51, -26.135, 4.401, .104, end=True)
    t.post(-15.18, 27.34, 6.89, 7.843, 1.543, WOOD, 8)
    t.post(-15.18, 27.34, 7.84, 8.24, 1.61, INK, 8)
    t.post(-7.46, 27.3, 9.32, 14.96, .192, WHITE, 5)
    t.block(-7.54, 25.82, -7.38, 28.79, 12.7, 12.884, RIM)
    t.post(-26.43, 27.42, 1.3, 8.99, .135, WHITE, 4)
    ensign(t)
    for sign in [-1, 1]:
        for k in range(19):
            u = -25.29+1.899*k
            t.panel(u, u+1.412, 31.282 if sign>0 else 23.63, 5.284, 6.527, GLASS, sign, 'glass_blue')
            if 6 <= k <= 9:
                t.panel(u, u+1.793, 30.994 if sign>0 else 24., 1.83, 4.08, WOOD, sign)
            else:
                t.panel(u+.14, u+1.27, 30.994 if sign>0 else 24., 2.78, 3.84, GLASS, sign, 'glass_blue')
            if k%2 == 0:
                t.circle(u+.57, 31.29 if sign>0 else 23.611, 4.688, .374, RED, sign, 8)
        t.panel(-8.12, 3.74, 30.52 if sign>0 else 24.29, 7.726, 8.962, GLASS, sign, 'glass_blue')
        for k in range(9):
            u = -13.62+1.605*k
            t.block(u, 27.51+sign*3.98-.09, u+.11, 27.51+sign*3.98+.09, 1.66, 4.18, WHITE)

def build():
    """Replace the two lower-distance representations in the original city buffers."""
    os.environ['GEO_REGION'] = 'tr'
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import city_mesh
    import city_build

    i, j = TILE
    path = Path(city_mesh.TILES)/f'L1_{i}_{j}.json'
    source = json.loads(path.read_text())
    size = source['size']
    center = tuple(c+size*.5 for c in source['origin'])
    rows = source['buildings']
    lookup = {b['id']: b for b in rows}
    if not all(key in lookup for key in [TERMINAL+':hall', FERRY+':mast']):
        raise ValueError('Rebuild the Konak district records with tools/geo/tr/city.py')
    ordinary = [b for b in rows if b['id'].partition(':')[0] not in (TERMINAL, FERRY)]
    for level in [0, 1]:
        t = city_mesh.Builder(center, level)
        if level == 0:
            for b in ordinary:
                t.building(b)
        else:
            for block in city_mesh.l1_blocks(ordinary):
                t.block(block)
            for b in ordinary:
                if b.get('mq'):
                    t.mosque(b['mq'], (0., 0.), b['seed'], tuple(b['c']))
        before = t.buf.tris
        terminal(Site(t, city_mesh.LAYER, lookup[TERMINAL]))
        bergama(Site(t, city_mesh.LAYER, lookup[FERRY]))
        additional = t.buf.tris-before
        if additional > [2600, 300][level]:
            raise ValueError(f'Quayside geometry over budget at L{level}: {additional}')
        print(f'Konak waterfront L{level} {additional} triangles in the city tile')
        k = 2 if level == 0 else 1
        meta = dict(level=level, i=k*i, j=k*j, size=size, placement='vertex' if level else 'anchor',
                    src=city_mesh.src_hash(path), buildings=len(rows))
        target = Path(city_mesh.OUT)/f'l{level}'/f'{k*i}_{k*j}.glb'
        city_mesh.export_tile(t.buf, center, str(target), meta, anchors=level == 0)
    city_build.write_index()


if __name__ == '__main__':
    build()
