"""Structures a footprint cannot describe, drawn with the façade atlas straight into the city tiles (no extra draws).

An extra is a JSON row {k: kind, o: [x, z] world origin (= ground anchor), b: bearing of its long axis in degrees, ...}.
`draw(builder, row)` adds it to a LOD0 or LOD1 tile, `solids(row)` gives its collision columns
(top above the anchor's ground, anchor x, anchor z, footprint). Local axes: u along the bearing, v to its right, y up.
Vertices with y < 0.05 are dropped onto the ground by the runtime, everything else rides on the anchor.
"""
import math

import numpy as np

from shapely import Point, Polygon, box
from shapely.affinity import affine_transform

import city_mesh as mesh
import ground

LAYER = mesh.LAYER
# tints are multipliers on light atlas cells: panel (219, 219, 219), roof_metal (190, 192, 192), ashlar (176, 160, 134)
WHITE, STEEL, DARK = (1, 1, 1), (.66, .7, .74), (.2, .22, .25)
RED, BLUE, GREEN, ORANGE, YELLOW = (.86, .16, .12), (.12, .3, .66), (.12, .42, .24), (.95, .42, .1), (.98, .78, .16)
STONE, TURF = (.93, .86, .7), (.24, .46, .16)
PLAIN, METAL, CONCRETE, MEMBRANE, WINDOWS, STONEWORK = 'panel', 'roof_metal', 'roof_concrete', 'panel', 'glass_blue', 'ashlar'


class Kit:
    def __init__(self, builder, row):
        self.builder, self.row = builder, row
        self.near = builder.lod == 0
        a = math.radians(row.get('b', 0))
        self.ux, self.uz, self.vx, self.vz = math.sin(a), -math.cos(a), math.cos(a), math.sin(a)
        self.ox, self.oz = row['o']
        self.anchor = builder.L(self.ox, self.oz) if self.near else (0.0, 0.0)
        self.seed = row.get('seed', .5)

    def w(self, u, v, y):
        x, z = self.builder.L(self.ox + self.ux*u + self.vx*v, self.oz + self.uz*u + self.vz*v)
        return x, y, z

    def face(self, pts, color, style=PLAIN, uv=None):
        """Planar polygon (3 or 4 local points u, v, y), counter-clockwise seen from outside. A style may be one spot of a cell (CLOTH)."""
        q = [self.w(*p) for p in pts]
        if isinstance(style, tuple):
            style, uv = style[0], [style[1]]*len(q)
        cell = mesh.CELL[LAYER[style]]
        if uv is None:
            a, b = q[0], q[1]
            across = math.dist(a, b) / cell['W']
            up = math.dist(b, q[2]) / cell['H']
            uv = [(0, 0), (across, 0), (across, up), (0, up)][:len(q)]
        (self.builder.buf.quad if len(q) == 4 else self.builder.buf.tri)(q, uv, LAYER[style], color, self.anchor, self.seed)

    def facing(self, pts, d, color, style=PLAIN, uv=None):
        """Planar polygon in either order, turned so that it looks towards the local direction d = (u, v, up)."""
        n = mesh.face_normal(*[self.w(*p) for p in pts[:3]])
        o, q = self.w(0, 0, 0), self.w(*d)
        self.face(pts if sum(n[i]*(q[i]-o[i]) for i in range(3)) > 0 else pts[::-1], color, style, uv)

    def slab(self, pts, d, color, size=1., style=PLAIN):
        """`facing` with the joints of the style level and undistorted on any outline; `size` 2: slabs half as large."""
        q = [self.w(*p) for p in pts]
        n = mesh.face_normal(*q[:3])
        o, e = self.w(0, 0, 0), self.w(*d)
        if sum(n[i]*(e[i]-o[i]) for i in range(3)) < 0:
            pts, q, n = pts[::-1], q[::-1], [-c for c in n]
        m = math.hypot(n[0], n[2])
        t = (n[2]/m, 0., -n[0]/m) if m > .05 else (1., 0., 0.)                       # level, along the face
        b = (n[1]*t[2]-n[2]*t[1], n[2]*t[0]-n[0]*t[2], n[0]*t[1]-n[1]*t[0])
        cell = mesh.CELL[LAYER[style]]
        dot = lambda c, a: sum(c[i]*a[i] for i in range(3))
        u0, v0 = min(dot(c, t) for c in q), min(dot(c, b) for c in q)
        self.face(pts, color, style, [((dot(c, t)-u0)*size/cell['W'], (dot(c, b)-v0)*size/cell['H']) for c in q])

    def loft(self, low, high, y0, y1, color, style=PLAIN, top=None, top_style=None, bottom=False):
        """Closed ring of walls between two outlines of equal length; y0 / y1 may be lists per corner."""
        n = len(low)
        area = sum(low[i-1][0]*low[i][1] - low[i][0]*low[i-1][1] for i in range(n))
        if area < 0:                                # walk the outline so that the faces look outwards
            low, high = low[::-1], high[::-1]
            y0 = y0[::-1] if isinstance(y0, list) else y0
            y1 = y1[::-1] if isinstance(y1, list) else y1
        a = y0 if isinstance(y0, list) else [y0]*n
        b = y1 if isinstance(y1, list) else [y1]*n
        for i in range(n):
            j = (i+1) % n
            self.face([(*low[j], a[j]), (*low[i], a[i]), (*high[i], b[i]), (*high[j], b[j])], color, style)
        if top:
            self.cap(high, b, top, top_style or METAL)
        if bottom:
            self.cap(low, a, color, style, down=True)

    def cap(self, ring, y, color, style=METAL, down=False):
        y = y if isinstance(y, list) else [y]*len(ring)
        area = sum(ring[i-1][0]*ring[i][1] - ring[i][0]*ring[i-1][1] for i in range(len(ring)))
        pts = [(*p, h) for p, h in zip(ring, y)]
        if (area > 0) != down:
            pts = pts[::-1]
        W = mesh.CELL[LAYER[style]]['W']
        q = [self.w(*p) for p in pts]
        idx = [i for k in range(1, len(q)-1) for i in (0, k, k+1)]
        self.builder.buf.poly(q, [(p[0]/W, p[1]/W) for p in pts], idx, LAYER[style], color, self.anchor, self.seed,
                              mesh.face_normal(q[0], q[1], q[2]))

    def box(self, u0, v0, u1, v1, y0, y1, color=WHITE, style=PLAIN, top=None, top_style=METAL, bottom=False):
        ring = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        self.loft(ring, ring, y0, y1, color, style, top or color, top_style, bottom)

    def drum(self, u, v, r0, r1, y0, y1, color=WHITE, n=8, style=PLAIN, top=None, phase=0., top_style=None):
        a = [phase + 2*math.pi*k/n for k in range(n)]
        self.loft([(u + r0*math.cos(t), v + r0*math.sin(t)) for t in a], [(u + r1*math.cos(t), v + r1*math.sin(t)) for t in a],
                  y0, y1, color, style, top if r1 > .06 else None, top_style)

    def solid(self, P, N, C, T, style=PLAIN, spot=None):
        """A modelled piece: local vertices u, v, y with their own normals and colours; no joint of the style falls on it. spot: one point of the style for all."""
        o = np.asarray(self.w(0, 0, 0))
        M = np.stack([np.asarray(self.w(*d))-o for d in np.eye(3)])
        buf, n = self.builder.buf, len(P)
        T = np.asarray(T)[:, ::-1] if np.linalg.det(M) < 0 else np.asarray(T)
        q = P-P.min(0)
        buf.P.extend(map(tuple, (o+P@M).tolist()))
        buf.N.extend(map(tuple, (N@M).tolist()))
        buf.C.extend(map(tuple, np.asarray(C).tolist()))
        buf.UV.extend([spot]*n if spot else map(tuple, (np.stack([q[:, 0]+q[:, 1], q[:, 2]], 1)*(.12, .05)/max(1e-6, q.max())+(.06, .04)).tolist()))
        buf.A.extend([self.anchor]*n)
        buf.L.extend([(LAYER[style], self.seed)]*n)
        buf.I.extend((T.reshape(-1)+buf.n).tolist())
        buf.n += n
        buf.tris += len(T)

    def writing(self, pts, d, lines, color=(.33, .33, .34), seed=1, title=True):
        """Lines of words, as strokes too small to read, on a panel (lower left, lower right, upper right, upper left as seen by the reader)."""
        a, b, c, e = (np.asarray(p, float) for p in pts)
        rnd = np.random.default_rng(seed)
        lift = np.asarray(d, float)/np.linalg.norm(d)*.02
        at = lambda x, y: tuple((a*(1-x)+b*x)*(1-y)+(e*(1-x)+c*x)*y+lift)
        step = .84/lines
        for i in range(lines):
            y = .92-i*step
            x, end = (.28, .72) if i == 0 and title else (.08, .92 if i < lines-1 else .55)
            while x < end-.03:
                w = min(end-x, rnd.uniform(.05, .17))
                self.facing([at(x, y-step*.5), at(x+w, y-step*.5), at(x+w, y), at(x, y)], d, color, PLAIN)
                x += w+.022

    def beam(self, a, b, size, color=STEEL, style=METAL):
        """Square bar between two local points (u, v, y)."""
        A, B = self.w(*a), self.w(*b)
        d = [B[i]-A[i] for i in range(3)]
        n = math.sqrt(sum(c*c for c in d)) or 1
        d = [c/n for c in d]
        side = (d[2], 0, -d[0]) if abs(d[1]) < .95 else (1, 0, 0)
        m = math.hypot(*side) or 1
        side = [c/m*size/2 for c in side]
        up = [(d[1]*side[2]-d[2]*side[1]), (d[2]*side[0]-d[0]*side[2]), (d[0]*side[1]-d[1]*side[0])]
        ring = [[side[i]*s + up[i]*t for i in range(3)] for s, t in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        for k in range(4):
            p, q = ring[k], ring[(k+1) % 4]
            quad = [[A[i]+p[i] for i in range(3)], [A[i]+q[i] for i in range(3)], [B[i]+q[i] for i in range(3)], [B[i]+p[i] for i in range(3)]]
            nrm = mesh.face_normal(*quad[:3])
            if sum(nrm[i]*(p[i]+q[i]) for i in range(3)) < 0:
                quad = quad[::-1]
            self.builder.buf.quad([tuple(c) for c in quad], [(0, 0), (.1, 0), (.1, n/8), (0, n/8)], LAYER[style], color, self.anchor, self.seed)

    def ground(self, poly):
        """Local (u, v) polygon in world coordinates."""
        return affine_transform(poly, (self.ux, self.vx, self.uz, self.vz, self.ox, self.oz))


KINDS, SOLID = {}, {}


def kind(name, solid=None):
    def add(f):
        KINDS[name] = f
        if solid:
            SOLID[name] = solid
        return f
    return add


def draw(builder, row):
    start = builder.buf.n
    KINDS[row['k']](Kit(builder, row), row)
    if builder.lod and builder.buf.n > start:
        settle(builder, row['o'], start, row['k'] in ('mound', 'colossi', 'rock'))


def settle(builder, o, start, slope=False):
    """Beyond the near level the runtime adds the ground under every vertex instead of the ground under the anchor. Takes the
    difference out beforehand: decks over valleys, theatres on slopes and balloons keep their shape, buried parts stay buried
    (but for the models that follow a slope down below their anchor)."""
    P = builder.buf.P
    own, seen = ground.height(*o), {}
    for i in range(start, len(P)):
        x, y, z = P[i]
        if y >= .05 or slope and y < -.05:
            if (x, z) not in seen:
                seen[x, z] = ground.height(x+builder.cx, z+builder.cz)
            P[i] = (x, max(-1. if slope else 0., y+own-seen[x, z]), z)


class Frame(Kit):
    """Only the axes of a row: footprints without a mesh builder."""
    def __init__(self, row):
        a = math.radians(row.get('b', 0))
        self.ux, self.uz, self.vx, self.vz = math.sin(a), -math.cos(a), math.cos(a), math.sin(a)
        self.ox, self.oz = row['o']


def solids(row):
    f = Frame(row)
    return [(top, *row['o'], f.ground(poly)) for top, poly in SOLID.get(row['k'], lambda r: [])(row)]


FLAT = {'floodlight', 'deck', 'merlons', 'crown', 'yard', 'rtg', 'flag', 'sail', 'submarine'}      # not worth drawing beyond 3.6 km


def far(row):
    """Does the structure belong to the far levels too? Otherwise it would vanish 3.6 km away."""
    if row['k'] in FLAT:
        return False
    if row['k'] == 'balloon':                       # high up and without a solid
        return True
    return any(top >= 24 or top >= 7 and p.area > 900 for top, *_, p in solids(row))


# ------------------------------------------------------------------------------------------------------------ stadium
def stadium_rings(r, n):
    """Radii along n rays from the middle of the pitch: outer wall and front row."""
    outer, inner = Polygon(r['p']), box(-r['pitch'][0]/2 - r.get('gap', 7), -r['pitch'][1]/2 - r.get('gap', 7),
                                        r['pitch'][0]/2 + r.get('gap', 7), r['pitch'][1]/2 + r.get('gap', 7)).buffer(9, 4)
    out = []
    from shapely import LineString
    for k in range(n):
        # rays spread by the outline of an ellipse, so that the corners of the bowl get enough of them
        t = 2*math.pi*(k+.5)/n
        d = (math.cos(t)*1.35, math.sin(t))
        m = math.hypot(*d)
        d = (d[0]/m, d[1]/m)
        ray = LineString([(0, 0), (d[0]*600, d[1]*600)])
        hits = []
        for ring in (outer.exterior, inner.exterior):
            g = ray.intersection(ring)
            pts = [g] if g.geom_type == 'Point' else [p for p in getattr(g, 'geoms', []) if p.geom_type == 'Point']
            hits.append(max((math.hypot(p.x, p.y) for p in pts), default=0))
        out.append((d, max(hits[0], hits[1]+3), hits[1]))
    return out


def stadium_solids(r):
    """The stands, open towards the pitch; low ones as they are drawn; floodlight masts."""
    (L, W), gap, h, roof = r['pitch'], r.get('gap', 7), r['h'], r.get('roof', 'full')
    stands = Polygon(r['p']).buffer(0).difference(box(-L/2-gap, -W/2-gap, L/2+gap, W/2+gap).buffer(9, 4))
    out = [(h if roof in ('full', 'none') else h*.62, stands)]
    if roof == 'west':
        side = r.get('west', 1)
        out.append((h, stands.intersection(box(-400, W/2-4, 400, 400) if side > 0 else box(-400, -400, 400, -W/2+4))))
    if r.get('lights'):
        out += [(h+18, box(u-4, v-1, u+4, v+1)) for u in (-L/2-r['lights'], L/2+r['lights']) for v in (-W/2-r['lights'], W/2+r['lights'])]
    return [(top, p) for top, q in out for p in getattr(q, 'geoms', [q]) if p.area > 1]


@kind('stadium', stadium_solids)
def stadium(k, r):
    n = 40 if k.near else 20
    rays, h = stadium_rings(r, n), r['h']
    seats, wall = tuple(r.get('seats', RED)), tuple(r.get('wall', (.95, .95, .96)))
    roofed = r.get('roof', 'full')
    pt = lambda ray, rad, y: (ray[0][0]*rad, ray[0][1]*rad, y)
    for i in range(n):
        a, b = rays[i], rays[(i+1) % n]
        covered = roofed == 'full' or roofed == 'west' and a[0][1]*r.get('west', 1) > .35
        top = h if covered or roofed == 'none' else h*.62
        rake = min(top*.8, top-2.5)
        # façade: a glazed or plain band over a ground storey
        k.face([pt(a, a[1], 0), pt(b, b[1], 0), pt(b, b[1], top*.32), pt(a, a[1], top*.32)][::-1], (.7, .7, .72), PLAIN)
        k.face([pt(a, a[1], top*.32), pt(b, b[1], top*.32), pt(b, b[1], top), pt(a, a[1], top)][::-1], wall, r.get('skin', PLAIN))
        # two tiers of seats with a gangway between them
        fa, fb = a[2], b[2]
        ma, mb = fa + (a[1]-fa)*.45, fb + (b[1]-fb)*.45
        ea, eb = fa + (a[1]-fa)*.94, fb + (b[1]-fb)*.94
        tint = seats if (i // 2) % 5 else tuple(r.get('seats2', WHITE))
        k.face([pt(b, fb, 1.4), pt(a, fa, 1.4), pt(a, ma, rake*.42), pt(b, mb, rake*.42)][::-1], tint, PLAIN)
        k.face([pt(b, mb, rake*.42+1.6), pt(a, ma, rake*.42+1.6), pt(a, ea, rake), pt(b, eb, rake)][::-1], tint, PLAIN)
        if k.near:
            k.face([pt(b, fb, 0), pt(a, fa, 0), pt(a, fa, 1.4), pt(b, fb, 1.4)][::-1], (.5, .52, .55))
            k.face([pt(b, mb, rake*.42), pt(a, ma, rake*.42), pt(a, ma, rake*.42+1.6), pt(b, mb, rake*.42+1.6)][::-1], (.6, .62, .64))
        k.face([pt(b, eb, rake), pt(a, ea, rake), pt(a, ea, top), pt(b, eb, top)][::-1], (.5, .52, .55))
        if covered:
            ia, ib = fa + (a[1]-fa)*.22, fb + (b[1]-fb)*.22
            lift = h*.06
            roof = tuple(r.get('cover', WHITE))
            k.face([pt(a, a[1]+1.2, h), pt(b, b[1]+1.2, h), pt(b, ib, h+lift), pt(a, ia, h+lift)][::-1], roof, MEMBRANE)
            k.face([pt(b, b[1]+1.2, h-.3), pt(a, a[1]+1.2, h-.3), pt(a, ia, h+lift-.5), pt(b, ib, h+lift-.5)][::-1], (.45, .47, .5), METAL)
            k.face([pt(b, ib, h+lift-.5), pt(a, ia, h+lift-.5), pt(a, ia, h+lift), pt(b, ib, h+lift)][::-1], STEEL, METAL)
        else:
            k.face([pt(a, ea, top), pt(b, eb, top), pt(b, b[1], top), pt(a, a[1], top)], (.7, .7, .7), CONCRETE)
    # apron, pitch in mown stripes, lines
    ring = [(x[0][0]*(x[2]+.5), x[0][1]*(x[2]+.5)) for x in rays]
    k.cap(ring, .4, tuple(r.get('track', (.3, .5, .24))), PLAIN)
    L, W = r['pitch']
    bands = 12 if k.near else 1
    for i in range(bands):
        shade = .92 if i % 2 else 1.1
        k.cap([(-L/2+L*i/bands, -W/2), (-L/2+L*(i+1)/bands, -W/2), (-L/2+L*(i+1)/bands, W/2), (-L/2+L*i/bands, W/2)], .55,
              tuple(c*shade for c in TURF), PLAIN)
    if k.near:
        line = lambda a, b, c, d: k.cap([(a, b), (c, b), (c, d), (a, d)], .62, WHITE, MEMBRANE)
        for s in (-1, 1):
            line(-L/2, s*W/2-.15, L/2, s*W/2+.15)
            line(s*L/2-.15, -W/2, s*L/2+.15, W/2)
            line(min(s*L/2, s*(L/2-16.5)), -20.2, max(s*L/2, s*(L/2-16.5)), -19.9)
            line(min(s*L/2, s*(L/2-16.5)), 19.9, max(s*L/2, s*(L/2-16.5)), 20.2)
            line(s*(L/2-16.5)-.15, -20.2, s*(L/2-16.5)+.15, 20.2)
        line(-.15, -W/2, .15, W/2)
        for i in range(16):
            a, b = 2*math.pi*i/16, 2*math.pi*(i+1)/16
            k.cap([(9.15*math.cos(a), 9.15*math.sin(a)), (9.15*math.cos(b), 9.15*math.sin(b)),
                   (8.85*math.cos(b), 8.85*math.sin(b)), (8.85*math.cos(a), 8.85*math.sin(a))], .62, WHITE, MEMBRANE)
    if r.get('lights'):
        for su in (-1, 1):
            for sv in (-1, 1):
                u, v = su*(L/2+r['lights']), sv*(W/2+r['lights'])
                k.drum(u, v, .9, .5, 0, h+14, STEEL, 5, METAL)
                k.box(u-4, v-.5, u+4, v+.5, h+13, h+18, WHITE, MEMBRANE)


@kind('pool', lambda r: [(r['h'], Polygon(r['p']).buffer(0))])
def pool(k, r):
    """Travertine basin (Pamukkale): white rim, turquoise water."""
    ring = [tuple(p) for p in r['p']]
    k.loft(ring, ring, r['base'], r['h'], (1.18, 1.18, 1.16), PLAIN, (1.18, 1.18, 1.16), PLAIN)
    for q in getattr(Polygon(ring).buffer(-1.4, join_style='mitre'), 'geoms', [Polygon(ring).buffer(-1.4, join_style='mitre')]):
        if q.area > 6 and len(q.exterior.coords) > 3:
            k.cap(list(q.exterior.coords)[:-1], r['h']+.15, tuple(r.get('water', (.42, .82, .9))), PLAIN)


@kind('blob', lambda r: [(r['h'] + r.get('rise', 0)*.8, Polygon(r['p']).buffer(0))])
def blob(k, r):
    """Hall with a curved roof on its real outline: sports halls, stations, concert halls. `mid` moves the crest."""
    ring, h, rise = [tuple(p) for p in r['p']], r['h'], r.get('rise', 4)
    n = len(ring)
    cx, cy = r.get('mid', [sum(p[0] for p in ring)/n, sum(p[1] for p in ring)/n])
    lean = r.get('lean', 0)                         # wall leaning out (+) or in (-), metres at the eaves
    out = lambda s, m=0.: [(cx+(x-cx)*s + (x-cx)/(math.hypot(x-cx, y-cy) or 1)*m, cy+(y-cy)*s + (y-cy)/(math.hypot(x-cx, y-cy) or 1)*m) for x, y in ring]
    skin, wall, cover = r.get('skin', PLAIN), tuple(r.get('wall', WHITE)), tuple(r.get('cover', WHITE))
    k.loft(ring, out(1, lean), 0, h, wall, skin)
    steps = [1, .88, .68, .4, 0] if k.near else [1, .7, 0]
    for a, b in zip(steps, steps[1:]):
        y = lambda s: h + rise*((1-s) if r.get('cone') else (1-s*s)**r.get('power', .75))
        low, high = out(a, lean*a), (out(b, lean*b) if b else None)
        if high:
            k.loft(low, high, y(a), y(b), cover, r.get('roof', MEMBRANE))
        else:
            for i in range(n):
                p, q = low[i], low[(i+1) % n]
                tri = [(*p, y(a)), (*q, y(a)), (cx, cy, y(0))]
                A, B, C = [k.w(*t) for t in tri]
                k.face(tri if mesh.face_normal(A, B, C)[1] > 0 else tri[::-1], cover, r.get('roof', MEMBRANE))


@kind('box', lambda r: [(r['h'], box(-r['len']/2, -r['wide']/2, r['len']/2, r['wide']/2))])
def block(k, r):
    k.box(-r['len']/2, -r['wide']/2, r['len']/2, r['wide']/2, r.get('base', 0), r['h'], tuple(r.get('c', WHITE)), r.get('skin', PLAIN),
          tuple(r.get('cover', WHITE)))


@kind('drum', lambda r: [(r['h'], Point(0, 0).buffer(r['r'], 6))])
def drum(k, r):
    k.drum(0, 0, r['r'], r.get('top', r['r']), r.get('base', 0), r['h'], tuple(r.get('c', WHITE)), 24 if k.near else 10, r.get('skin', PLAIN),
           top=tuple(r.get('cover', WHITE)))


@kind('ring', lambda r: [(r['h'], Point(0, 0).buffer(r['r'], 6))])
def ring(k, r):
    """Upright slabs in a circle (the women's rights monument of Karşıyaka)."""
    n = r.get('count', 13) if k.near else 7
    c = tuple(r.get('c', (.93, .91, .86)))
    for i in range(n):
        a, w = 2*math.pi*i/n, 2*math.pi/n*.36
        h = r['h']*(.86+.14*math.cos(3*a))
        q = [(rad*math.cos(b), rad*math.sin(b)) for rad, b in ((r['r']-1.4, a-w), (r['r'], a-w), (r['r'], a+w), (r['r']-1.4, a+w))]
        k.loft(q, q, 0, h, c, top=c)


@kind('sphere', lambda r: [(r['r']*2 - r.get('sink', 0), Point(0, 0).buffer(r['r']*.9, 6))])
def sphere(k, r):
    rad, sink, n, m = r['r'], r.get('sink', 0), 14 if k.near else 8, 7 if k.near else 4
    low = math.asin(max(-1, min(1, (sink-rad)/rad)))
    for i in range(m):
        a, b = low + (math.pi/2-low)*i/m, low + (math.pi/2-low)*(i+1)/m
        k.drum(0, 0, rad*math.cos(a), max(.05, rad*math.cos(b)), max(0, rad*math.sin(a)+rad-sink), rad*math.sin(b)+rad-sink,
               tuple(r.get('c', WHITE)), n, r.get('skin', METAL))


# ------------------------------------------------------------------------------------------------ chimneys, masts, tanks
@kind('chimney', lambda r: [(r['h'], Point(0, 0).buffer(r['r']+.6, 4))])
def chimney(k, r):
    h, rad, bands = r['h'], r['r'], 7 if k.near else 3
    for i in range(bands):
        a, b = i/bands, (i+1)/bands
        paint = (RED if i % 2 else WHITE) if r.get('bands', True) and a > .45 else (.86, .84, .8)
        k.drum(0, 0, rad*(1-.4*a), rad*(1-.4*b), h*a, h*b, paint, 8 if k.near else 5, top=DARK if b == 1 else None)


@kind('mast', lambda r: [(r['h'], Point(0, 0).buffer(max(3, r['h']*.05), 4))])
def mast(k, r):
    """Lattice or concrete transmitter tower with a platform."""
    h = r['h']
    if r.get('concrete'):
        k.drum(0, 0, h*.045, h*.022, 0, h*.68, (.9, .89, .86), 8)
        k.drum(0, 0, h*.05, h*.075, h*.6, h*.64, WHITE, 10)
        k.drum(0, 0, h*.075, h*.075, h*.64, h*.69, WHITE, 10, WINDOWS)
        k.drum(0, 0, h*.075, h*.03, h*.69, h*.72, STEEL, 10)
        for i in range(4):
            k.drum(0, 0, h*(.014-.003*i), h*(.012-.003*i), h*(.72+.07*i), h*(.79+.07*i), WHITE if i % 2 else RED, 5)
        return
    base, n = h*.055, 7 if k.near else 3
    corner = lambda s, t, y: (s*base*(1-.86*y/h), t*base*(1-.86*y/h), y)
    for i in range(n):
        y0, y1 = h*i/n, h*(i+1)/n
        paint = WHITE if i % 2 else RED
        ring = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for j, (s, t) in enumerate(ring):
            u, v = ring[(j+1) % 4]
            k.beam(corner(s, t, max(y0, .06)), corner(s, t, y1), .45, paint)
            if k.near:
                k.beam(corner(s, t, max(y0, .06)), corner(u, v, y1), .22, paint)


# -------------------------------------------------------------------------------------------------------------- harbour
@kind('sts', lambda r: [(46, box(-14, -12, 14, 12)), (62, box(-1, -4, 5, 4)), (51, box(-32, -4, -14, 4))]
      + ([(82, box(14, -4, 31, 4))] if r.get('up') else [(44, box(14, -4, 54, 4))]))
def ship_to_shore(k, r):
    """Quay crane: portal on two rails, boom over the water (+u). Dimensions of a panamax crane: 30 m gauge, 40 m reach."""
    paint = tuple(r.get('c', BLUE))
    up = r.get('up', False)
    for v in (-9, 9):
        for u in (-15, 15):
            k.beam((u, v, .06), (u*.86, v, 42), 1.7, paint)
        k.beam((-15, v, 14), (15, v, 14), 1.4, paint)
        k.beam((-13, v, 42), (13, v, 42), 1.8, paint)
        k.beam((-13, v, 42), (2, 0, 62), 1.1, paint)
        k.beam((13, v, 42), (2, 0, 62), 1.1, paint)
        if k.near:
            k.beam((-15, v, 14), (13, v, 41), .7, paint)
    for u in (-15, 15):
        k.beam((u, -9, 14), (u, 9, 14), 1.4, paint)
        k.beam((u*.87, -9, 42), (u*.87, 9, 42), 1.6, paint)
    for v in (-3, 3):
        k.beam((-32, v, 43), (15, v, 43), 1.8, paint)
        tip = (30, v, 82) if up else (54, v, 43)
        k.beam((15, v, 43), tip, 1.6, paint)
        k.beam((2, 0, 62), tip if up else (40, v, 44), .5, paint)
        k.beam((2, 0, 62), (-28, v, 44), .5, paint)
    k.box(-26, -4, -12, 4, 45, 51, WHITE, METAL)
    k.box(16, -1.5, 20, 1.5, 38, 41, WHITE, WINDOWS)


@kind('rtg', lambda r: [(22, box(-13, -5, 13, 5))])
def yard_crane(k, r):
    paint = tuple(r.get('c', YELLOW))
    for v in (-4, 4):
        for u in (-12.5, 12.5):
            k.beam((u, v, .06), (u, v, 20), 1.1, paint)
        k.beam((-13.5, v, 20.5), (13.5, v, 20.5), 1.4, paint)
    k.box(-3, -3, 2, 3, 20, 22.5, WHITE, METAL)


CARGO = [RED, BLUE, (.1, .38, .42), ORANGE, (.5, .14, .12), (.82, .82, .8), GREEN, (.2, .24, .3), (.62, .32, .16)]


@kind('floodlight', lambda r: [(r.get('h', 30), Point(0, 0).buffer(1.2, 4))])
def floodlight(k, r):
    """High mast of a harbour or a square. The lamps are window cells in small, so that they shine at night."""
    h, s = r.get('h', 30), 1.5
    k.drum(0, 0, .45, .2, 0, h, STEEL, 5, METAL)
    ring = [(s, -s), (s, s), (-s, s), (-s, -s)]
    for i in range(4):
        (a, b), (c, d) = ring[i], ring[(i+1) % 4]
        k.facing([(a, b, h-.9), (c, d, h-.9), (c, d, h+.5), (a, b, h+.5)], ((a+c)/2, (b+d)/2, 0), WHITE, 'glass_dark',
                 [(0, 0), (4, 0), (4, 2), (0, 2)])
    k.cap(ring, h+.5, STEEL)


@kind('yard', lambda r: [(r.get('high', 4)*2.6, box(0, 0, r['len'], r['wide']))])
def yard(k, r):
    """Rows of stacked 40 ft containers (12.2 × 2.44 × 2.6 m) between lanes."""
    step_u, block, lane = 12.9, 6*2.6, r.get('lane', 9)
    blocks = int((r['wide'] + lane) // (block + lane))
    for j in range(blocks):
        for i in range(int(r['len'] // step_u)):
            v0 = j*(block+lane)
            salt = (i*73 + j*151 + int(k.ox)) & 1023
            if (salt * 7919) % 11 == 0:
                continue
            if not k.near:
                h = 2.6*(2 + (salt*31) % (r.get('high', 4)-1))
                k.box(i*step_u, v0, i*step_u+12.2, v0+block, 0, h, CARGO[(salt*17) % len(CARGO)], METAL)
                continue
            for row in range(3):                    # pairs of rows share a height, each tier has its own colour
                tiers = 1 + (salt*(row*2+3)) % r.get('high', 4)
                for t in range(tiers):
                    paint = CARGO[(salt*(t*5+row*3+1)) % len(CARGO)]
                    ring = [(i*step_u, v0+row*5.2), (i*step_u+12.2, v0+row*5.2), (i*step_u+12.2, v0+row*5.2+4.9), (i*step_u, v0+row*5.2+4.9)]
                    k.loft(ring, ring, 0 if t == 0 else t*2.6, (t+1)*2.6-.06, paint, 'industrial_metal', paint if t == tiers-1 else None, METAL)


def hull(k, length, beam, deck, color, bow=.18, stern=.06, boot=(.45, .12, .1), top=(.55, .36, .3)):
    h = beam/2
    out = lambda s: [(-length/2, -h*s), (length*(.5-bow), -h*s), (length*(.5-bow*.35), -h*.62*s), (length*.5, 0),
                     (length*(.5-bow*.35), h*.62*s), (length*(.5-bow), h*s), (-length/2, h*s)]
    flare = [deck, deck, deck*1.12, deck*1.25, deck*1.12, deck, deck]
    k.loft(out(.93), out(.96), .06, deck*.22, boot)
    k.loft(out(.96), out(1), deck*.22, flare, color, top=top, top_style=CONCRETE)


def hull_solid(length, beam, *blocks):
    return [(t, box(u0, v0, u1, v1)) for t, u0, v0, u1, v1 in blocks] + \
        [(blocks[0][0]*.5, box(-length/2, -beam/2, length*.4, beam/2))]


@kind('container_ship', lambda r: [(26, box(-r['len']*.5, -r['wide']/2, r['len']*.42, r['wide']/2)),
                                   (r.get('bridge', 42), box(-r['len']*.36, -r['wide']/2, -r['len']*.28, r['wide']/2))])
def container_ship(k, r):
    L, B, deck = r['len'], r['wide'], 11
    hull(k, L, B, deck, tuple(r.get('c', (.12, .2, .34))))
    k.box(-L*.36, -B*.47, -L*.29, B*.47, deck, 32, WHITE, 'modern_midrise', WHITE)
    k.box(-L*.35, -B*.55, -L*.31, B*.55, 32, 36, WHITE, WINDOWS, WHITE)
    k.box(-L*.42, -4, -L*.38, 4, deck, 34, tuple(r.get('funnel', BLUE)), PLAIN, DARK)
    k.drum(-L*.33, 0, .6, .3, 36, 44, WHITE, 5)
    step, u = 13.4, -L*.26
    n = 0
    while u + 12.4 < L*.38:
        salt = (n*61 + int(k.ox)) & 255
        tiers = r.get('load', 4) - (salt % 3 == 0) - (n < 1)
        rows = 4 if k.near else 1
        for j in range(rows):
            v0, v1 = -B*.47 + B*.94*j/rows, -B*.47 + B*.94*(j+1)/rows - .2
            for t in range(tiers if k.near else 1):
                paint = CARGO[(salt*(j*3+t*5+1) + j) % len(CARGO)]
                y0, y1 = (deck+t*2.6, deck+(t+1)*2.6-.08) if k.near else (deck, deck+tiers*2.6)
                ring = [(u, v0), (u+12.4, v0), (u+12.4, v1), (u, v1)]
                k.loft(ring, ring, y0, y1, paint, 'industrial_metal', paint if y1 > deck+(tiers-1)*2.6 else None, METAL)
        u += step
        n += 1


@kind('tanker', lambda r: [(14, box(-r['len']/2, -r['wide']/2, r['len']*.42, r['wide']/2)), (32, box(-r['len']*.46, -r['wide']/2, -r['len']*.34, r['wide']/2))])
def tanker(k, r):
    L, B, deck = r['len'], r['wide'], 9
    hull(k, L, B, deck, tuple(r.get('c', (.16, .18, .2))), top=(.5, .2, .16))
    k.box(-L*.46, -B*.42, -L*.35, B*.42, deck, 25, WHITE, 'modern_midrise', WHITE)
    k.box(-L*.42, -B*.52, -L*.36, B*.52, 25, 28.5, WHITE, WINDOWS, WHITE)
    k.box(-L*.45, -3, -L*.43, 3, 25, 34, tuple(r.get('funnel', ORANGE)), PLAIN, DARK)
    for u in range(int(-L*.28), int(L*.36), 16):
        k.box(u, -B*.3, u+3, B*.3, deck, deck+1.6, STEEL, METAL)
    k.beam((-L*.3, 0, deck+2), (L*.4, 0, deck+2), 1.4, STEEL)
    k.drum(L*.02, 0, .7, .5, deck, deck+13, YELLOW, 5)


@kind('ferry', lambda r: [(r.get('h', 13), box(-r['len']/2, -r['wide']/2, r['len']/2, r['wide']/2))])
def ferry(k, r):
    """City ferry: two passenger decks, wheelhouse, funnel. cat = the low catamarans of İzmir."""
    L, B = r['len'], r['wide']
    paint = tuple(r.get('c', WHITE))
    if r.get('cat'):
        for s in (-1, 1):
            k.loft([(-L/2, s*B*.5), (L*.36, s*B*.5), (L*.5, s*B*.36), (L*.36, s*B*.24), (-L/2, s*B*.24)][::s],
                   [(-L/2, s*B*.5), (L*.36, s*B*.5), (L*.5, s*B*.36), (L*.36, s*B*.24), (-L/2, s*B*.24)][::s], .06, 2.6, paint, top=paint)
        k.box(-L*.5, -B*.5, L*.36, B*.5, 2.4, 3.2, paint, PLAIN, paint)
        k.box(-L*.44, -B*.46, L*.3, B*.46, 3.2, 5.8, (.9, .96, 1), WINDOWS, paint)
        k.box(-L*.2, -B*.3, L*.18, B*.3, 5.8, 8, (.9, .96, 1), WINDOWS, paint)
        k.box(-L*.5, -B*.505, L*.3, B*.505, 2.9, 3.3, tuple(r.get('stripe', BLUE)), PLAIN)
        k.drum(-L*.05, 0, .25, .12, 8, 12, WHITE, 4)
        return
    hull(k, L, B, 3.6, paint, bow=.2, boot=(.1, .12, .2), top=(.6, .48, .36))
    k.box(-L*.46, -B*.46, L*.3, B*.46, 3.6, 6.4, WHITE, 'modern_midrise', WHITE)
    k.box(-L*.42, -B*.44, L*.24, B*.44, 6.4, 9, WHITE, WINDOWS, WHITE)
    k.box(L*.1, -B*.28, L*.2, B*.28, 9, 11.4, WHITE, WINDOWS, WHITE)
    k.drum(-L*.08, 0, 1.6, 1.4, 9, 13.5, tuple(r.get('funnel', YELLOW)), 8, top=DARK)
    k.drum(L*.12, 0, .2, .1, 11.4, 17, WHITE, 4)


@kind('cruise', lambda r: [(r.get('h', 52), box(-r['len']*.46, -r['wide']/2, r['len']*.36, r['wide']/2))])
def cruise(k, r):
    L, B = r['len'], r['wide']
    hull(k, L, B, 12, WHITE, bow=.16, boot=(.1, .16, .3), top=(.7, .6, .48))
    decks = 7
    for i in range(decks):
        y = 12 + i*3.6
        k.box(-L*(.47-.012*i), -B*(.5-.004*i), L*(.36-.022*i), B*(.5-.004*i), y, y+3.6, WHITE, 'highrise_res', (.8, .84, .86))
    y = 12 + decks*3.6
    k.box(L*.12, -B*.52, L*.17, B*.52, y-1, y+3.4, WHITE, WINDOWS, WHITE)
    k.loft([(-L*.21, -5), (-L*.165, -5), (-L*.165, 5), (-L*.21, 5)], [(-L*.22, -3.4), (-L*.185, -3.4), (-L*.185, 3.4), (-L*.22, 3.4)], y, y+11,
           tuple(r.get('funnel', BLUE)), top=DARK)
    k.box(-L*.08, -B*.2, L*.06, B*.2, y, y+.6, (.3, .7, .86), MEMBRANE, (.3, .7, .86))


@kind('warship', lambda r: [(12, box(-r['len']/2, -r['wide']/2, r['len']*.4, r['wide']/2)), (30, box(-r['len']*.05, -4, r['len']*.12, 4))])
def warship(k, r):
    L, B, grey = r['len'], r['wide'], (.62, .66, .7)
    hull(k, L, B, 5.6, grey, bow=.3, boot=(.2, .1, .1), top=(.42, .44, .46))
    k.box(-L*.3, -B*.36, L*.2, B*.36, 5.6, 9.4, grey, PLAIN, grey)
    k.box(L*.02, -B*.3, L*.16, B*.3, 9.4, 14.5, grey, PLAIN, grey)
    k.box(-L*.16, -B*.18, -L*.06, B*.18, 9.4, 15.5, grey, PLAIN, DARK)
    k.drum(L*.05, 0, 1.6, .3, 14.5, 29, grey, 4)
    k.drum(L*.28, 0, 2.2, 1.8, 5.6, 8.4, grey, 6, top=grey)
    k.beam((L*.29, 0, 7.6), (L*.37, 0, 8.6), .4, grey)


@kind('submarine', lambda r: [(9, box(-r['len']/2, -r['wide']/2, r['len']/2, r['wide']/2))])
def submarine(k, r):
    L, h, black = r['len'], r['wide']/2, (.16, .17, .19)
    ring = lambda s: [(-L/2, 0), (-L*.3, -h*s), (L*.38, -h*s), (L*.5, 0), (L*.38, h*s), (-L*.3, h*s)]
    k.loft(ring(1), ring(.45), .06, 2.6, black, top=black)
    k.box(-L*.02, -1.2, L*.1, 1.2, 2.6, 8, black, PLAIN, black)


CLOTH, SNOW = ('blank_stucco', (.5, .5)), (PLAIN, (.125, .0625))     # one even spot for a whole piece: matt and taking the whole tint; pure white


def turkish(k, at, H, n, off, plain=False):
    """The Turkish flag, H high and 1.5 H long, both sides. `at(u, y, o)`: local point u from the hoist, y above the lower edge, o off the
    cloth; it may mirror. Crescent and star by the proportions of the flag law: outer circle H/2 across at H/2 from the hoist, inner .4 H at
    .5625 H. The normals look more up than out, on both sides alike: thin cloth lets the light through, so it is as red against the sun as with it."""
    L, red = H*1.5, (.95, .012, .03)
    cols, m = (n+2, 2*n) if k.near else (n+1, 8)
    ring = lambda u, r, a: [(H*u+H*r*math.cos(t), H*(.5+r*math.sin(t))) for t in np.linspace(a, 2*math.pi-a, m+1)]
    star = [(H*.82+H*rad*math.cos(a), H*(.5+rad*math.sin(a))) for a, rad in ((math.pi+math.pi*i/5, .125 if i % 2 == 0 else .048) for i in range(10))]
    strip = lambda c: [t for i in range(c) for t in ((i, c+1+i, c+2+i), (i, c+2+i, i+1))]
    parts = [([(L*i/cols, y) for y in (0, H) for i in range(cols+1)], strip(cols), red, 0, CLOTH)]
    if not plain:
        parts += [(ring(.5, .25, .62)+ring(.5625, .2, .86), strip(m), WHITE, off, SNOW),
                  (star+[(H*.82, H*.5)], [(10, i, (i+1) % 10) for i in range(10)], WHITE, off, SNOW)]
    p = lambda *q: np.asarray(at(*q), float)
    for flat, tris, color, o, stuff in parts:
        F, T = np.asarray(flat), np.asarray(tris)
        a, b, c = (F[T[:, q]] for q in range(3))
        turn = (b[:, 0]-a[:, 0])*(c[:, 1]-a[:, 1])-(b[:, 1]-a[:, 1])*(c[:, 0]-a[:, 0]) < 0
        T[turn] = T[turn][:, ::-1]
        out = np.asarray([np.cross(p(u+.01, y, 0)-p(u-.01, y, 0), p(u, y+.01, 0)-p(u, y-.01, 0)) for u, y in F])
        out /= np.linalg.norm(out, axis=1)[:, None]
        same = np.sign(out[0]@(p(*F[0], 1)-p(*F[0], 0)))                                       # -1: `at` mirrors
        for s in (-1, 1):
            N = out*s*.3+(0, 0, 1)
            k.solid(np.asarray([p(u, y, s*same*o) for u, y in F]), N/np.linalg.norm(N, axis=1)[:, None], [color]*len(F), T if s > 0 else T[:, ::-1], *stuff)


def word(text):
    """Capital letters as strokes, one unit high, for a name on a hull."""
    A = {'A': [((0, 0), (.3, 1)), ((.3, 1), (.6, 0)), ((.12, .36), (.48, .36))], 'N': [((0, 0), (0, 1)), ((0, 1), (.56, 0)), ((.56, 0), (.56, 1))],
         'B': [((0, 0), (0, 1)), ((0, 1), (.4, .96)), ((.4, .96), (.44, .56)), ((0, .52), (.44, .52)), ((.44, .52), (.5, .06)), ((0, 0), (.5, .04))],
         'D': [((0, 0), (0, 1)), ((0, 1), (.36, .94)), ((.36, .94), (.54, .5)), ((.54, .5), (.36, .06)), ((.36, .06), (0, 0))], 'I': [((0, 0), (0, 1))],
         'R': [((0, 0), (0, 1)), ((0, 1), (.44, .95)), ((.44, .95), (.46, .54)), ((0, .5), (.46, .54)), ((.2, .5), (.52, 0))],
         'M': [((0, 0), (0, 1)), ((0, 1), (.35, .3)), ((.35, .3), (.7, 1)), ((.7, 1), (.7, 0))]}
    x, out = 0., []
    for c in text:
        out += [((x+a, b), (x+d, e)) for (a, b), (d, e) in A[c]]
        x += max(q[0] for line in A[c] for q in line)+.3
    return dict(w=x-.3, strokes=out)


WORD = word('BANDIRMA')


@kind('steamer', lambda r: [(r.get('h', 12), box(-r['len']/2, -r['wide']/2, r['len']*.46, r['wide']/2)), (24, Point(r['len']*.25, 0).buffer(1.5, 4)), (23, Point(-r['len']*.17, 0).buffer(1.5, 4))])
def steamer(k, r):
    """Small cargo and passenger steamer of about 1880 with a straight stem: the museum ship Bandırma in Samsun. Black hull on a
    red bottom, white forecastle, bridge house and after house with red roofs, buff masts, booms and funnel."""
    L, B, deck = r['len'], r['wide'], 4.4
    black, boot, buff, roof, wood = (.035, .035, .045), (.6, .15, .1), (.98, .8, .42), (.82, .24, .14), (.62, .46, .34)
    half = [(-.5, .22), (-.46, .36), (-.36, .47), (-.1, .5), (.2, .5), (.36, .4), (.46, .2)] if k.near else [(-.5, .3), (-.34, .48), (.2, .5), (.42, .3)]
    ring = [(L*u, -B*v) for u, v in half] + [(L*.5, 0)] + [(L*u, B*v) for u, v in half[::-1]]
    low = [(u if u < L*.4 else u-(.4 if u < L*.5 else .6), v*.72) for u, v in ring]
    if k.near:
        low[0], low[-1] = (-L*.44, low[0][1]*.8), (-L*.44, low[-1][1]*.8)                         # the counter stern hangs over
    sheer = [deck + (2.*((u/L-.1)/.4)**2 if u > L*.1 else .9*((u/L-.1)/.6)**2) for u, _ in ring]
    mid = [(a+(c-a)*.3, b+(d-b)*.3) for (a, b), (c, d) in zip(low, ring)]
    for u in (-.3, -.1, .1, .28):                    # she stands ashore, on blocks: the ground falls away under her stern
        k.box(L*u-1.1, -B*.42, L*u+1.1, B*.42, 0, .9, (.5, .49, .47), PLAIN)
    k.loft(low, mid, .06, 1.1, boot, CLOTH)                                                       # (matt: gloss made the stern grey against the sun)
    k.loft(mid, ring, 1.1, sheer, black, CLOTH, top=wood, top_style=PLAIN)
    bow = [(u, v) for u, v in ring if u > L*.19]
    k.loft(bow, bow, [h-.05 for (u, _), h in zip(ring, sheer) if u > L*.19], [h+1.3 for (u, _), h in zip(ring, sheer) if u > L*.19], WHITE, top=wood, top_style=PLAIN)
    k.box(-L*.3, -B*.4, L*.02, B*.4, deck, deck+1.5, WHITE, PLAIN, WHITE)                         # engine casing
    k.box(-L*.01, -B*.36, L*.15, B*.36, deck, deck+4.6, WHITE, PLAIN, WHITE)                      # bridge house
    k.box(0, -B*.42, L*.13, B*.42, deck+4.6, deck+7.1, WHITE, PLAIN, WHITE)
    k.box(-L*.02, -B*.46, L*.145, B*.46, deck+7.1, deck+7.35, roof, PLAIN, roof, PLAIN)
    k.box(-L*.43, -B*.34, -L*.24, B*.34, deck+.5, deck+3.3, WHITE, PLAIN, WHITE)                  # after house
    k.box(-L*.44, -B*.38, -L*.23, B*.38, deck+3.3, deck+3.5, roof, PLAIN, roof, PLAIN)
    n = 10 if k.near else 5
    k.drum(-L*.075, 0, .95, .9, deck+1.5, deck+8.4, buff, n)
    k.drum(-L*.075, 0, .95, .95, deck+8.4, deck+9.9, DARK, n, top=(.05, .05, .05))
    for u, top in ((L*.25, 21.5), (-L*.17, 20.5)):                                                # masts lean aft, a boom each
        k.beam((u, 0, deck), (u-1.5, 0, deck+top), .42, buff)
        k.beam((u-.4, 0, deck+1.6), (u-6, 0, deck+8.6), .26, buff)
        if k.near:
            for s in (-1, 1):
                k.beam((u-1.2, 0, deck+top*.75), (u-1.8, s*B*.46, deck+.6), .09, DARK)
    if not k.near:
        return
    k.beam((L*.25-1.4, 0, deck+20), (L*.485, 0, deck+3.3), .08, DARK)
    k.beam((L*.25-1.4, 0, deck+20), (-L*.17-1.4, 0, deck+19), .08, DARK)
    for s in (-1, 1):
        k.box(0+.4, s*B*.422-.03, L*.13-.4, s*B*.422+.03, deck+5.5, deck+6.4, (.16, .2, .24), PLAIN)      # wheelhouse windows
        for u in range(3):
            k.box(L*(.03+.04*u), s*B*.362-.03, L*(.03+.04*u)+.5, s*B*.362+.03, deck+2.9, deck+3.4, (.16, .2, .24), PLAIN)
        for u in range(5):
            k.box(-L*.41+u*1.75, s*B*.342-.03, -L*.41+u*1.75+.9, s*B*.342+.03, deck+1.7, deck+2.6, (.16, .2, .24), PLAIN)
        boat = [(-L*.14, s*B*.33), (-L*.12, s*B*.33-.8), (-L*.05, s*B*.33-.8), (-L*.03, s*B*.33), (-L*.05, s*B*.33+.8), (-L*.12, s*B*.33+.8)]
        k.loft([(u*.6-L*.085*.4, s*B*.33+(v-s*B*.33)*.4) for u, v in boat], boat, deck+2.3, deck+3.3, WHITE, top=wood)
    k.box(L*.13+.02, -B*.36, L*.13+.08, B*.36, deck+5.5, deck+6.4, (.16, .2, .24), PLAIN)
    i = 5                                                                                         # her name on both bows
    for s in (-1, 1):
        a, b = (i, i+1) if s < 0 else (len(ring)-1-i, len(ring)-2-i)
        P, Q = ((*ring[a], sheer[a]), (*ring[b], sheer[b]))
        R, T = ((*mid[a], 1.1), (*mid[b], 1.1))
        across, up = math.dist(P, Q), (math.dist(P, R)+math.dist(Q, T))/2
        lay = lambda x, y: tuple((P[c]*(1-x)+Q[c]*x)*(1-y) + (R[c]*(1-x)+T[c]*x)*y + (.13*s if c == 1 else 0) for c in range(3))
        x0 = (across-WORD['w']*.62)/2
        for line in WORD['strokes']:
            (xa, ya), (xb, yb) = line
            if s < 0:                                                                             # (from the bow to the stern on this side)
                xa, xb = WORD['w']-xa, WORD['w']-xb
            dx, dy = xb-xa, yb-ya
            m = math.hypot(dx, dy)
            nx, ny = -dy/m*.075, dx/m*.075
            c = [(xa+nx, ya+ny), (xb+nx, yb+ny), (xb-nx, yb-ny), (xa-nx, ya-ny)]
            k.facing([lay((x0+x*.62)/across, (1.4-y*.62)/up) for x, y in c], (0, s, 0), WHITE, PLAIN)
    f = -L*.49                                                                                    # the ensign at the stern
    k.beam((f, 0, deck+.8), (f-.8, 0, deck+4.6), .1, WHITE)
    turkish(k, lambda u, y, o: (f-.7-(1.5-y)*-.13-u, .13*u+o, deck+2.95+y-.08*u), 1.5, 8, .05)


@kind('sail', lambda r: [(r.get('h', 24), box(-r['len']/2, -r['wide']/2, r['len']/2, r['wide']/2))])
def gulet(k, r):
    L, B, wood = r['len'], r['wide'], (.6, .36, .2)
    hull(k, L, B, 2.6, tuple(r.get('c', wood)), bow=.3, boot=(.2, .1, .08), top=(.72, .52, .34))
    k.box(-L*.3, -B*.3, L*.05, B*.3, 2.6, 4.6, (.92, .86, .76), WINDOWS, (.72, .52, .34))
    for u, h in ((-L*.12, r.get('h', 24)*.85), (L*.18, r.get('h', 24))):
        k.drum(u, 0, .28, .14, 2.6, h, (.7, .48, .3), 4)


# ------------------------------------------------------------------------------------------------------- fun, monuments
@kind('wheel', lambda r: [(r['h'], box(-r['h']*.46, -3, r['h']*.46, 3))])
def wheel(k, r):
    """Ferris wheel in the plane of its bearing."""
    h, n = r['h'], 20 if k.near else 10
    rad, hub = h*.46, h*.53
    at = lambda i, q, v: (q*math.cos(2*math.pi*i/n), v, hub + q*math.sin(2*math.pi*i/n))
    paint = tuple(r.get('c', WHITE))
    for v in (-1.6, 1.6):
        for i in range(n):
            k.beam(at(i, rad, v), at(i+1, rad, v), .5, paint)
            if k.near:
                k.beam(at(i, rad*.86, v), at(i+1, rad*.86, v), .3, paint)
                k.beam(at(i, 0, v*.6), at(i, rad, v), .18, STEEL)
    for i in range(n):
        u, _, y = at(i+.5 if k.near else i, rad, 0)
        k.box(u-1.2, -1.2, u+1.2, 1.2, y-2.6, y-.2, CARGO[i % len(CARGO)], WINDOWS, WHITE, METAL)
    for v in (-4.5, 4.5):
        for s in (-1, 1):
            k.beam((s*h*.24, v, .06), (0, v*.5, hub), 1., paint)
    k.drum(0, -2.6, 1.4, 1.4, hub-1.4, hub+1.4, paint, 6)


@kind('column', lambda r: [(r['h'], Point(0, 0).buffer(r['r']*1.8, 4))])
def column(k, r):
    """Clock tower, obelisk or victory column on a stepped base."""
    h, a, c = r['h'], r['r'], tuple(r.get('c', STONE))
    k.box(-a*1.8, -a*1.8, a*1.8, a*1.8, 0, h*.07, c, STONEWORK, c, CONCRETE)
    sq = lambda s: [(-s, -s), (s, -s), (s, s), (-s, s)]
    k.loft(sq(a*1.15), sq(a*r.get('taper', .9)), h*.07, h*.72, c, STONEWORK)
    if r.get('clock'):
        k.box(-a*1.15, -a*1.15, a*1.15, a*1.15, h*.72, h*.74, c, PLAIN, c)
        k.loft(sq(a), sq(a), h*.74, h*.88, c, STONEWORK)
        for s in (-1, 1):
            k.cap_v(s, a*1.02, h*.81, a*.62)
        k.loft(sq(a*1.1), sq(.1), h*.88, h, tuple(r.get('roof', (.52, .54, .56))), METAL)
    else:
        k.loft(sq(a*r.get('taper', .9)), sq(.12), h*.72, h, c, STONEWORK)


def cap_v(self, s, at, y, rad):
    """Clock face: white disc on the four sides (called for both signs)."""
    n = 10
    for swap in (False, True):
        pts = []
        for i in range(n):
            t = 2*math.pi*i/n
            q = (s*at, rad*math.cos(t)) if not swap else (rad*math.cos(t), s*at)
            pts.append((*q, y + rad*math.sin(t)))
        q = [self.w(*p) for p in pts]
        nrm = mesh.face_normal(*q[:3])
        out = self.w(s*at if not swap else 0, 0 if not swap else s*at, 0)
        mid = self.w(0, 0, 0)
        if sum(nrm[i]*(out[i]-mid[i]) for i in range(3)) < 0:
            q = q[::-1]
        idx = [i for m in range(1, n-1) for i in (0, m, m+1)]
        self.builder.buf.poly(q, [(.5, .5)]*n, idx, LAYER[MEMBRANE], WHITE, self.anchor, self.seed, mesh.face_normal(*q[:3]))


Kit.cap_v = cap_v


@kind('flag', lambda r: [(r['h'], Point(0, 0).buffer(1.5, 4))])
def flag(k, r):
    h = r['h']
    k.drum(0, 0, r.get('r', .5), r.get('r', .5)/2, 0, h, WHITE, 6 if k.near else 4)
    H = h*.2 - .3
    L = H*1.5                                       # 1 : 1.5, the flag law
    wave = lambda u: math.sin(u/L*5.6)*L*.05         # a slow wave
    turkish(k, lambda u, y, o: (.3+u, wave(u)+o, h-.3-H+y), H, 12 if k.near else 5, .12 if k.near else .3, r.get('plain'))


# ------------------------------------------------------------------------------------------------------- roads in the air
@kind('deck')
def deck(k, r):
    """Bridge or ramp: centre line [[u, v, top y], ...] in world axes (bearing 0), width, solid ramps reach the ground. `join`:
    metres to the middle of the gap towards a carriageway beside it on the right and on the left; no parapet there."""
    line, half = r['p'], r['wide']/2
    join = r.get('join', [None, None])
    wide = {s: 1 + (join[s < 0] or 0)/half for s in (-1, 1)}
    side = []
    for i, p in enumerate(line):
        a, b = line[max(0, i-1)], line[min(len(line)-1, i+1)]
        d = math.hypot(b[0]-a[0], b[1]-a[1]) or 1
        side.append((-(b[1]-a[1])/d*half, (b[0]-a[0])/d*half))     # to the right: v is south
    edge = lambda i, s, y: (line[i][0]+side[i][0]*s*wide[1 if s > 0 else -1], line[i][1]+side[i][1]*s*wide[1 if s > 0 else -1], y)
    grey, asphalt = (.86, .86, .84), (.17, .18, .21)
    for i in range(len(line)-1):
        y0, y1 = line[i][2], line[i+1][2]
        solid = r.get('solid', False)
        b0, b1 = (0, 0) if solid else (max(.06, y0-1.6), max(.06, y1-1.6))
        k.face([edge(i, -1, y0), edge(i, 1, y0), edge(i+1, 1, y1), edge(i+1, -1, y1)], asphalt, 'roof_gravel')
        for s in (-1, 1):
            if join[s < 0] is not None:
                continue
            q = [edge(i, s, b0), edge(i+1, s, b1), edge(i+1, s, y1+.9), edge(i, s, y0+.9)]
            k.face(q if s > 0 else q[::-1], grey, PLAIN)
            if k.near:                              # inner side of the parapet
                q = [edge(i, s*.965, y0), edge(i+1, s*.965, y1), edge(i+1, s*.965, y1+.9), edge(i, s*.965, y0+.9)]
                k.face(q[::-1] if s > 0 else q, grey, PLAIN)
        if not solid:
            if k.near:
                k.face([edge(i, 1, b0), edge(i, -1, b0), edge(i+1, -1, b1), edge(i+1, 1, b1)], (.5, .5, .5), PLAIN)
    for i in r.get('piers', []):
        u, v, y = line[i]
        if y > 3:
            k.drum(u, v, min(1.6, half*.4), min(1.6, half*.4), 0, y-1.5, grey, 6 if k.near else 4)


def deck_solids(r):
    from shapely import LineString
    out = []
    for a, b in zip(r['p'], r['p'][1:]):
        if max(a[2], b[2]) > 1.5 and math.dist(a[:2], b[:2]) > .5:
            out.append((max(a[2], b[2])+.9, LineString([a[:2], b[:2]]).buffer(r['wide']/2 + max(0, *(j or 0 for j in r.get('join', [0]))), cap_style='flat')))
    return out


SOLID['deck'] = deck_solids


# ------------------------------------------------------------------------------------------------------ battlements, crowns
@kind('merlons')
def merlons(k, r):
    """Battlements along the edges of a wall piece: [[u0, v0, u1, v1], ...] at height h."""
    if not k.near:
        return
    h, c = r['h'], tuple(r.get('c', STONE))
    for u0, v0, u1, v1 in r['e']:
        n = max(1, int(math.dist((u0, v0), (u1, v1)) // 2.6))
        for i in range(n):
            a, b = (i+.25)/n, (i+.8)/n
            p, q = (u0+(u1-u0)*a, v0+(v1-v0)*a), (u0+(u1-u0)*b, v0+(v1-v0)*b)
            # one two-sided plate per merlon: 4 triangles
            for A, B in ((p, q), (q, p)):
                k.face([(*A, h), (*B, h), (*B, h+1.3), (*A, h+1.3)], c, STONEWORK)


@kind('crown', lambda r: [(r['h']+r['up'], box(-r['len']/2*.5, -r['wide']/2*.5, r['len']/2*.5, r['wide']/2*.5))])
def crown(k, r):
    """Top of a tower: `type` slab (plant floor), fin (two blades), spire, slope (inclined glass), frame."""
    h, up, a, b = r['h'], r['up'], r['len']/2, r['wide']/2
    c, t = tuple(r.get('c', WHITE)), r.get('type', 'slab')
    ring = lambda s, w=1.: [(-a*s, -b*s*w), (a*s, -b*s*w), (a*s, b*s*w), (-a*s, b*s*w)]
    if t == 'slab':
        k.loft(ring(.62), ring(.62), h, h+up, c, 'industrial_metal', c)
    elif t == 'fin':
        for s in (-1, 1):
            k.loft([(-a, s*b*.98-.4), (a, s*b*.98-.4), (a, s*b*.98+.4), (-a, s*b*.98+.4)],
                   [(-a*.1, s*b*.98-.4), (a, s*b*.98-.4), (a, s*b*.98+.4), (-a*.1, s*b*.98+.4)], h, h+up, c, PLAIN, c)
    elif t == 'spire':
        k.loft(ring(.55), ring(.4), h, h+up*.3, c, WINDOWS, c)
        k.drum(0, 0, 1.1, .2, h+up*.3, h+up, STEEL, 5, METAL)
    elif t == 'slope':
        k.loft(ring(1), ring(1), h, [h+.1, h+up, h+up, h+.1], c, r.get('skin', WINDOWS))
        k.cap(ring(1), [h+.1, h+up, h+up, h+.1], c, WINDOWS)
    elif t == 'frame':
        for i, (u, v) in enumerate(ring(.97)):
            u2, v2 = ring(.97)[(i+1) % 4]
            k.beam((u, v, h), (u, v, h+up), .9, c)
            k.beam((u, v, h+up), (u2, v2, h+up), .9, c)
    elif t == 'dome':
        for i in range(3):
            s0, s1 = math.cos(math.pi/2*i/3), math.cos(math.pi/2*(i+1)/3)
            k.drum(0, 0, min(a, b)*.95*s0, max(.05, min(a, b)*.95*s1), h+up*math.sin(math.pi/2*i/3), h+up*math.sin(math.pi/2*(i+1)/3), c, 12, METAL)
