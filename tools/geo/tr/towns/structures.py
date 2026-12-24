"""City walls, stadiums, piers, tanks, chimneys, masts and flyovers from OSM tags, plus the placed scenes.

`build(key, rest, ground)` turns the rows survey.py leaves over into
  records  building records (walls, quays, tanks): normal shells with collision, one anchor per ~14 m so that they climb
  extras   rows for kit.py
Both lists are keyed by the 1 km tile of their anchor. data/tr/city-scenes.json holds what no tag describes: harbour
cranes, container yards, ships, ferris wheels, flags, each with its source or marked as an estimate there.
"""
from collections import defaultdict
from functools import lru_cache
import json
import math

import numpy as np
import shapely as sh
from shapely import LineString, Point, Polygon, STRtree, box
from shapely.affinity import rotate

from townlib import DATA, OUT, local
import city_ist as city
import kit
import monuments
from survey import LAYER, OVERRIDES, colour, is_fort, is_ruin, tag_number

SCENES = json.loads((DATA / 'city-scenes.json').read_text(encoding='utf8'))['scenes']
MODELLED = {w for b in json.loads((DATA / 'bridges.json').read_text(encoding='utf8'))['bridges'].values() for w in b['osm']}
T = city.T1
WALL_STONE = [(1, .98, .94), (.94, .92, .88), (1, 1, 1), (.9, .87, .82)]     # multipliers on the ashlar cell
WIDTH = dict(motorway=11.5, trunk=11, primary=10, secondary=9, motorway_link=7.5, trunk_link=7.5, primary_link=7,
             secondary_link=7, tertiary=8)


def tile_of(x, z):
    return math.floor(x / T), math.floor(z / T)


def shell(name, poly, h, style='ashlar', roof='ashlar', tint=(1, 1, 1), rtint=(1, 1, 1), base=0., anchor=None, keep=True):
    """One prism in the record format of city_mesh.py. keep: the 1 km level shows it even when it is low."""
    poly = sh.geometry.polygon.orient(poly, 1.)
    c = Point(anchor) if anchor else poly.centroid
    return dict(id=name, sub=0, p=city.ring_list(poly.exterior), holes=[], p1=None, h=round(h, 2), base=base, lv=1,
                roof={'t': 'flat'}, s=LAYER[style], g=-1, rear=LAYER[style], side=LAYER[style], rs=LAYER[roof],
                c=[round(v, 3) for v in tint], rc=[round(v, 3) for v in rtint], e=None,
                a=[round(c.x, 2), round(c.y, 2)], seed=round(city.rnd01(name, 'seed'), 4), keep=keep)


def pieces(poly, cell=14.):
    """Cut a long outline into blocks that each stand on their own ground."""
    if poly.is_empty:
        return []
    r = poly.minimum_rotated_rectangle
    if not isinstance(r, Polygon):
        return []
    c = list(r.exterior.coords)
    a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    if max(a, b) < cell * 1.5:
        return city.as_polys(poly)
    angle = math.degrees(math.atan2(c[1][1]-c[0][1], c[1][0]-c[0][0]))
    flat = rotate(poly, -angle, origin=c[0])
    x0, y0, x1, y1 = flat.bounds
    nx, ny = max(1, round((x1-x0)/cell)), max(1, round((y1-y0)/cell))
    out = []
    for i in range(nx):
        for j in range(ny):
            g = flat.intersection(box(x0+(x1-x0)*i/nx, y0+(y1-y0)*j/ny, x0+(x1-x0)*(i+1)/nx, y0+(y1-y0)*(j+1)/ny))
            out += [rotate(p, angle, origin=c[0]) for p in city.as_polys(g) if p.area > 1.5]
    return out


class Layout:
    def __init__(self, ground):
        self.ground = ground
        self.records, self.extras = defaultdict(list), defaultdict(list)

    def record(self, r):
        self.records[tile_of(*r['a'])].append(r)

    def extra(self, r):
        r['o'] = [round(v, 2) for v in r['o']]
        self.extras[tile_of(*r['o'])].append(r)

    # ------------------------------------------------------------------------------------------------ walls
    def wall(self, oid, poly, h, tint=None, merlons=True):
        for n, p in enumerate(pieces(poly)):
            name = f'{oid}:{n}'
            paint = tint or WALL_STONE[city.h32(name) % 4]
            r = shell(name, p, h + (city.h32(name) % 3) * .25, tint=paint, rtint=tuple(v*1.04 for v in paint))
            self.record(r)
            if not merlons:
                continue
            ring = list(p.exterior.coords)
            edges, outline = [], poly.boundary
            for a, b in zip(ring, ring[1:]):
                mid = Point((a[0]+b[0])/2, (a[1]+b[1])/2)
                if math.dist(a, b) > 2 and outline.distance(mid) < .2:
                    edges.append([round(v, 2) for v in (a[0]-r['a'][0], a[1]-r['a'][1], b[0]-r['a'][0], b[1]-r['a'][1])])
            if edges:
                # bearing 90: u = east = x, v = south = z
                self.extra(dict(k='merlons', id=name+':m', o=r['a'], b=90, h=r['h'], e=edges, c=paint))

    def castle(self, oid, poly, o):
        """Curtain wall along a castle's outline, towers on its sharpest corners. o: h, thick, towers {n, r, h, square}."""
        ring = Polygon(poly.exterior).simplify(1.)
        half = o.get('thick', 3.)/2
        tint = tuple(o['tint']) if 'tint' in o else None
        bands = [g for q in city.as_polys(ring.buffer(-half, join_style='mitre'))       # narrow castles fall into parts
                 for g in city.as_polys(LineString(q.exterior.coords).buffer(half, cap_style='flat', join_style='mitre'))]
        for n, g in enumerate(bands):
            self.wall(f'{oid}.{n}', g, o.get('h', 9.), tint)
        t = o.get('towers')
        if not t:
            return
        c = list(ring.exterior.coords)[:-1]
        turn = lambda i: abs(math.remainder(math.atan2(c[i][1]-c[i-1][1], c[i][0]-c[i-1][0])
                                            - math.atan2(c[(i+1) % len(c)][1]-c[i][1], c[(i+1) % len(c)][0]-c[i][0]), 2*math.pi))
        gap = ring.exterior.length/t['n']*.45
        spots = []
        for i in sorted(range(len(c)), key=turn, reverse=True):
            if len(spots) < t['n'] and all(math.dist(c[i], q) > gap for q in spots):
                spots.append(c[i])
        middle = ring.centroid
        for n, (x, z) in enumerate(spots):
            row = dict(k='turret', id=f'{oid}:t{n}', o=[x, z], b=round(math.degrees(math.atan2(x-middle.x, middle.y-z)), 1),
                       h=round(t['h']*(.94+.12*city.rnd01(f'{oid}:t{n}', 'h')), 1), r=t['r'], c=tint or WALL_STONE[city.h32(oid) % 4])
            self.extra(dict(row, square=True) if t.get('square') else row)

    def ruin(self, oid, poly):
        """Remains of walls along an excavated outline, broken off at different heights. ESTIMATE: 1.2 to 3.6 m."""
        poly = poly.simplify(.6)
        if poly.area < 12:
            return
        for n, g in enumerate(city.as_polys(poly.difference(poly.buffer(-1.3, join_style='mitre')))):
            for m, p in enumerate(pieces(g, 9.)):
                name = f'{oid}:r{n}.{m}'
                h = 1.2 + 2.4*city.rnd01(name, 'h')**2
                self.record(shell(name, p, h, tint=(1.04, .98, .88), rtint=(1.1, 1.04, .94)))

    # -------------------------------------------------------------------------------------------- stadiums
    def stadium(self, oid, t, poly, pitch):
        r = pitch.minimum_rotated_rectangle
        c = list(r.exterior.coords)
        a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
        d = (c[1][0]-c[0][0], c[1][1]-c[0][1]) if a > b else (c[2][0]-c[1][0], c[2][1]-c[1][1])
        L, W = max(a, b), min(a, b)
        bearing = math.degrees(math.atan2(d[0], -d[1]))
        o = OVERRIDES.get(oid, {})
        mid = r.centroid
        frame = kit.Frame(dict(o=(mid.x, mid.y), b=bearing))
        hull = Polygon(poly.exterior).simplify(1.5)
        turn = lambda p: ((p[0]-mid.x)*frame.ux + (p[1]-mid.y)*frame.uz, (p[0]-mid.x)*frame.vx + (p[1]-mid.y)*frame.vz)
        ring = Polygon([turn(p) for p in hull.exterior.coords[:-1]])
        if not ring.is_valid or not ring.contains(Point(0, 0)):
            return False
        h = o.get('h') or tag_number(t.get('height')) or (32 if hull.area > 26000 else 22 if hull.area > 15000 else 13)
        row = dict(k='stadium', id=oid, o=[mid.x, mid.y], b=round(bearing, 2), h=round(h, 1),
                   p=[[round(v, 2) for v in p] for p in ring.exterior.coords[:-1]],
                   pitch=[round(min(L, 110), 1), round(min(W, 72), 1)])
        for f in ('roof', 'west', 'seats', 'seats2', 'wall', 'skin', 'cover', 'gap', 'track', 'lights'):
            if f in o:
                row[f] = o[f]
        self.extra(row)
        return True

    # ------------------------------------------------------------------------------------------------ roads
    def flyovers(self, ways):
        """Decks for bridges of larger roads: 5.8 m per layer (ESTIMATE), ramps of 1 in 16 on the roads after. The two
        great suspension bridges and the viaduct in front of one are models of their own (blender/landmarks_tr/bridges.py)."""
        ways = [w for w in ways if w['id'] not in MODELLED]
        ends = defaultdict(list)
        for w in ways:
            for e, at in ((0, w['p'][0]), (1, w['p'][-1])):
                ends[tuple(round(v, 1) for v in at)].append((w, e))
        bridges = [dict(w, line=LineString(w['p'])) for w in ways if w['bridge']]
        bridges, ramps = [w for w in bridges if w['line'].length >= 22], []
        beside(bridges)
        for w in bridges:
            line = w['line']
            rise = 5.8 * w['layer']
            pts = [line.interpolate(s) for s in _steps(line, 24)]
            g0, g1 = self.ground(*w['p'][0]), self.ground(*w['p'][-1])
            row = []
            for p in pts:
                s = line.project(p) / line.length
                own = self.ground(p.x, p.y)
                y = max(g0 + (g1-g0)*s + rise, own + min(rise, 4.6)*(.4 if s in (0, 1) else 1))
                row.append((p.x, p.y, y))
            for n in range(0, len(row)-1, 24):         # long viaducts in lengths of about 580 m, each in the tile it stands in
                part = row[n:n+25]
                x, z, _ = part[len(part)//2]
                ga = self.ground(x, z)
                self.extra(dict(k='deck', id=f"{w['id']}/{n//24}" if n else w['id'], o=[x, z], b=90, wide=w['wide'],
                                **({'join': w['join']} if 'join' in w else {}),
                                p=[[round(a-x, 2), round(b-z, 2), round(y-ga, 2)] for a, b, y in part],
                                piers=[i for i in range(1, len(part)) if (n+i) % 2 and n+i < len(row)-1]))
            for e, at, q in ((0, w['p'][0], row[0]), (1, w['p'][-1], row[-1])):
                level = q[2]
                for other, side in ends[tuple(round(v, 1) for v in at)]:
                    if other['bridge'] or other['ramp'][side]:
                        continue
                    other['ramp'][side] = True
                    path = LineString(other['p'] if side == 0 else other['p'][::-1])
                    reach = min(path.length*.95, max(30., (level-self.ground(*at))*16))
                    if reach < 14:
                        continue
                    pp = [path.interpolate(s) for s in _steps(LineString([(0, 0), (reach, 0)]), 20)]
                    a2 = pp[len(pp)//2]
                    ga2 = self.ground(a2.x, a2.y)
                    out = []
                    for n, p in enumerate(pp):
                        s = n/(len(pp)-1)
                        ease = 1 - s*s*(3-2*s)
                        own = self.ground(p.x, p.y)
                        out.append([round(p.x-a2.x, 2), round(p.y-a2.y, 2), round(own + (level-self.ground(*at))*ease + .12 - ga2, 2)])
                    ramps.append(dict(row=dict(k='deck', id=other['id']+'r', o=[a2.x, a2.y], b=90, p=out, wide=other['wide'], solid=True),
                                      line=LineString([(p.x, p.y) for p in pp]), wide=other['wide'], layer=w['layer']))
        beside(ramps)
        for d in ramps:
            self.extra(dict(d['row'], **({'join': d['join']} if 'join' in d else {})))


def _steps(line, step):
    n = max(1, math.ceil(line.length/step))
    return [line.length*i/n for i in range(n+1)]


def drape(row, ground):
    """Terrain under the seats of a theatre, above its anchor: nine rays by the points of the profile."""
    f, g0, span = kit.Frame(row), ground(*row['o']), math.radians(row.get('span', 200))
    out = []
    for i in range(9):
        t = -span/2 + span*i/8
        out.append([round(float(ground(row['o'][0] + (f.ux*math.cos(t)+f.vx*math.sin(t))*r, row['o'][1] + (f.uz*math.cos(t)+f.vz*math.sin(t))*r)-g0) + .7, 1)
                    for r, _ in monuments.theatre_profile(row)])
    return dict(row, lift=out)


def level(row, ground):
    """Basin on a slope: its water stands just above the highest ground of the outline, its rim reaches below the lowest."""
    f, g0 = kit.Frame(row), ground(*row['o'])
    g = [float(ground(row['o'][0] + f.ux*u + f.vx*v, row['o'][1] + f.uz*u + f.vz*v)-g0) for u, v in row['p']]
    return dict(row, base=round(min(g)-1, 2), h=round(float(np.quantile(g, .8))+.6, 2))


SUNK = 1.8              # metres: a tile stands on the coarse ground of 6 to 9 km away, which is that much lower on a summit (Nemrut, measured)


def seated(row, ground):
    """The fallen heads of a row of colossi lie on their terrace, not at the height of the thrones."""
    f, g0 = kit.Frame(row), ground(*row['o'])
    at = [(9., (i-(row['n']-1)/2)*row['gap']) for i in range(row['n'])]
    return dict(row, heads=[round(float(ground(row['o'][0] + f.ux*u + f.vx*v, row['o'][1] + f.uz*u + f.vz*v)-g0) + SUNK, 1) for u, v in at])


def heap(row, ground):
    """Where a mound meets the ground, on 48 rays, for monuments.mound: `top` is the height of its tip above the sea, `lean` the slope,
    `r` the usual radius. Where the hillside falls away as steeply as the heap, it ends 1.22 r out and is that much steeper."""
    f, g0, rays = kit.Frame(row), ground(*row['o']), []
    row = dict(row, h=round(row['top']-g0, 2))
    for i in range(48):
        a, e = math.cos(2*math.pi*i/48), math.sin(2*math.pi*i/48)
        own = lambda d: float(ground(row['o'][0] + (f.ux*a+f.vx*e)*d, row['o'][1] + (f.uz*a+f.vz*e)*d)-g0)
        foot = next((d for d in np.arange(row['r']*.7, row['r']*1.22, .5) if monuments.slope_of(row, d) <= own(d)), row['r']*1.22)
        rays.append([foot, own(foot), own(foot+6)])
    soft = [[sum(w*rays[(i+k) % 48][c] for k, w in ((-1, .25), (0, .5), (1, .25))) for c in range(3)] for i in range(48)]
    rays = [[round(d, 1), round(y-.4, 1), round(min(y, deep)-5, 1)] for d, y, deep in soft]
    return dict(row, rays=rays, seat=[*row['seat'], round(g0-ground(*row['seat']), 1)])


def beside(decks):
    """Carriageways a few metres apart are one bridge: sets `join`, half of the gap on the right and on the left (kit.py, deck),
    where another of the decks runs parallel over the whole length."""
    if len(decks) < 2:
        return
    tree = STRtree([d['line'] for d in decks])
    way = lambda line, s: [q.coords[0] for q in (line.interpolate(max(0, s-3)), line.interpolate(min(line.length, s+3)))]
    for d in decks:
        near = [decks[i] for i in tree.query(d['line'].buffer(30)) if decks[i] is not d and decks[i]['layer'] == d['layer']]
        gaps = {-1: [], 1: []}
        for share in (.2, .5, .8) if near else ():
            s = d['line'].length*share
            a, b = way(d['line'], s)
            t = math.dist(a, b)
            du, dv = (b[0]-a[0])/t, (b[1]-a[1])/t
            m = d['line'].interpolate(s)
            for side in gaps:
                ray, best = LineString([m, (m.x+dv*side*30, m.y-du*side*30)]), None
                for o in near:
                    hit = ray.intersection(o['line'])
                    if hit.is_empty:
                        continue
                    p, q = way(o['line'], o['line'].project(Point(hit.geoms[0] if hasattr(hit, 'geoms') else hit.coords[0])))
                    if abs((q[0]-p[0])*du + (q[1]-p[1])*dv) > .97*math.dist(p, q):
                        gap = m.distance(hit) - (d['wide']+o['wide'])/2
                        best = gap if best is None else min(best, gap)
                gaps[side].append(best)
        join = [round(sorted(g)[1]/2 + .05, 2) if len(g) == 3 and None not in g and -4 < min(g) and max(g) < 7 and max(g)-min(g) < 3 else None
                for g in (gaps[-1], gaps[1])]
        if join != [None, None]:
            d['join'] = join


def scattered(row):
    """`field` {r, n, seed, low, high: ranges of numbers}: many of one kind in a disc, each on its own ground. ESTIMATES."""
    f = row['field']
    rng = np.random.default_rng(f.get('seed', 1))
    spots = []
    while len(spots) < f['n']:
        r, t = f['r']*math.sqrt(rng.random()), 2*math.pi*rng.random()
        x, z = row['o'][0]+r*math.sin(t), row['o'][1]-r*math.cos(t)
        if f.get('gap') and any(math.dist((x, z), p) < f['gap'] for p in spots):
            continue
        spots.append((x, z))
        q = {k: v for k, v in row.items() if k != 'field'}
        k = rng.random()
        for name, (a, b) in f.get('vary', {}).items():
            q[name] = round(a + (b-a)*(k if name in ('h', 'r') else rng.random()), 1)      # tall ones are wide ones
        yield dict(q, o=[x, z], b=round(360*rng.random(), 1), seed=round(float(rng.random()), 3))


def place(oid, row, poly):
    """Row of kit.py on an outline: origin = its centre (+ `shift` along its axes), bearing = its long side."""
    r = poly.minimum_rotated_rectangle
    c = list(r.exterior.coords) if isinstance(r, Polygon) else [(0, 0), (0, -2), (1, -2)]
    d = (c[1][0]-c[0][0], c[1][1]-c[0][1]) if math.dist(c[0], c[1]) > math.dist(c[1], c[2]) else (c[2][0]-c[1][0], c[2][1]-c[1][1])
    row = dict(row, id=f"{oid}:{row['k']}{row.get('n', '')}", b=round(math.degrees(math.atan2(d[0], -d[1])) + row.get('turn', 0), 2))
    if 'bearing' in row:
        row['b'] = row.pop('bearing')
    f = kit.Frame(dict(o=(r.centroid.x, r.centroid.y), b=row['b']))
    u, v = row.pop('shift', (0, 0))
    row['o'] = [r.centroid.x + f.ux*u + f.vx*v, r.centroid.y + f.uz*u + f.vz*v]
    if row['k'] in ('blob', 'pool') and 'p' not in row:
        ring = Polygon(poly.exterior).simplify(row.get('tol', 1.2)).exterior.coords[:-1]
        row['p'] = [[round((x-row['o'][0])*f.ux + (z-row['o'][1])*f.uz, 2), round((x-row['o'][0])*f.vx + (z-row['o'][1])*f.vz, 2)] for x, z in ring]
    return row


def thickness(t, default):
    v = tag_number(t.get('width'))
    return min(max(v, 1.2), 12) if v else default


def fortress(oid, t, poly):
    """How to draw a mapped castle that is an outline of walls: by hand (`castle` in city-overrides.json), else an estimate."""
    for row in OVERRIDES.get(oid, {}).get('kit', OVERRIDES.get(oid, {}).get('with', [])):
        if row['k'] == 'castle':
            return row
    if poly is None or OVERRIDES.get(oid) or t.get('historic') not in ('castle', 'fort') or not 900 < poly.area < 90000 \
            or not (is_fort(t, [poly]) or t.get('barrier') in ('wall', 'city_wall') and not t.get('building')):
        return None
    return dict(k='castle', h=8, thick=2.4, towers=dict(n=max(4, min(10, round(poly.exterior.length/65))), r=3.8, h=11.5))


@lru_cache(maxsize=1)
def airfields():
    """Ground of the airfield models: they draw their own ramps, masts and tanks."""
    rows = json.loads((OUT / 'airports/exclusions.json').read_text(encoding='utf8'))['airports'].values()
    area = sh.union_all([Polygon(p).buffer(0) for a in rows for p in a['zones']])
    sh.prepare(area)
    return area


def on_airfield(pts):
    p = city.proj(pts)
    g = Point(p[0]) if len(p) == 1 else LineString(p)
    return airfields().intersects(g) and (len(p) == 1 or airfields().intersection(g).length > .4*g.length)


def build(key, rest, ground, area=None):
    lay = Layout(ground)
    rest = [r for r in rest if not on_airfield(r[2])]
    castles = []                                     # their walls are often mapped a second time, piece by piece
    for oid, t, pts, holes in rest:
        if len(pts) > 3 and pts[0] == pts[-1] and (t.get('historic') or 'kit' in OVERRIDES.get(oid, {}) or 'with' in OVERRIDES.get(oid, {})):
            poly = Polygon(city.proj(pts)).buffer(0)
            if poly.area > 1 and fortress(oid, t, poly):
                castles += [q.exterior.buffer(6) for q in city.as_polys(poly)]
    pitches, stadiums, ways, cranes, shore = [], [], [], [], []
    for oid, t, pts, holes in rest:
        if OVERRIDES.get(oid, {}).get('skip'):
            continue
        p = [tuple(float(v) for v in q) for q in city.proj(pts)]
        closed = len(p) > 3 and p[0] == p[-1]
        poly = Polygon(p, [city.proj(h) for h in holes if len(h) > 3]).buffer(0) if closed else None
        o = OVERRIDES.get(oid, {})
        made, hist = t.get('man_made'), t.get('historic')
        if len(p) > 1 and (t.get('natural') == 'coastline' or made in ('pier', 'quay') or t.get('waterway') == 'dock'
                           or t.get('landuse') in ('harbour', 'port')):
            shore.append(LineString(p))
        if 'kit' in o or 'with' in o:                # a model on a mapped outline, instead of the building or on it
            for row in o.get('kit', o.get('with')):
                if row['k'] == 'castle':
                    for q in city.as_polys(poly):
                        lay.castle(oid, q, row)
                    continue
                if 'at' in row:                      # measured centre (grid metres) instead of the outline's
                    f, (u, v) = kit.Frame(dict(o=row['at'], b=row.get('b', 0))), row.get('shift', (0, 0))
                    row = dict({k: v for k, v in row.items() if k not in ('at', 'shift')}, id=f"{oid}:{row['k']}{row.get('n', '')}",
                               o=[f.ox + f.ux*u + f.vx*v, f.oz + f.uz*u + f.vz*v])
                else:
                    row = place(oid, row, poly if closed else Point(p[0]))
                lay.extra(drape(row, ground) if row['k'] == 'theatre' else level(row, ground) if row['k'] == 'pool' else row)
            continue
        if poly is not None and is_ruin(t) and not fortress(oid, t, poly):
            for n, q in enumerate(city.as_polys(poly)):
                lay.ruin(f'{oid}.{n}' if n else oid, q)
            continue
        if poly is not None and fortress(oid, t, poly):
            for n, q in enumerate(city.as_polys(poly)):
                lay.castle(f'{oid}.{n}' if n else oid, q, fortress(oid, t, poly))
            continue
        road = t.get('highway')
        if road in WIDTH:
            layer = tag_number(t.get('layer')) or 1
            lanes = tag_number(t.get('lanes'))
            bridge = t.get('bridge') not in (None, 'no') and layer > 0
            if t.get('tunnel') in (None, 'no'):
                ways.append(dict(id=oid, p=p, bridge=bridge, layer=min(3, layer), ramp=[False, False],
                                 wide=round(lanes*3.5+1.6, 1) if lanes and lanes < 7 else WIDTH[road]))
            continue
        wallish = hist in ('citywalls', 'city_wall', 'castle_wall', 'wall') or t.get('barrier') == 'city_wall' \
            or t.get('building') in ('city_wall', 'castle_wall')
        if wallish:
            h = o.get('h') or tag_number(t.get('height')) or 9.
            if closed and poly.area > 6 and t.get('area') != 'no' and (t.get('building') or 4*math.pi*poly.area/poly.length**2 < .22 or poly.area < 500):
                shapes = [poly]
            else:
                shapes = city.as_polys(LineString(p).buffer(thickness(t, 2.8)/2, cap_style='flat', join_style='mitre'))
            for n, g in enumerate(shapes):
                if not any(g.intersection(c).area > .6*g.area for c in castles):
                    lay.wall(f'{oid}.{n}' if n else oid, g, min(h, 22))
        elif closed and t.get('leisure') == 'pitch' and t.get('sport', 'soccer') in ('soccer', 'football', 'multi', 'soccer;athletics') and poly.area > 3500:
            pitches.append(poly)
        elif closed and (t.get('building') in ('stadium', 'grandstand') or o.get('stadium')):
            stadiums.append((oid, t, poly))
        elif made in ('pier', 'breakwater', 'groyne', 'quay'):
            top = o.get('h') or (3.2 if made in ('breakwater', 'groyne') else 1.5)
            wide = thickness(t, 9. if made in ('breakwater', 'groyne') else 3.2)
            g = poly if closed and poly.area > 8 else LineString(p).buffer(wide/2, cap_style='flat')
            rock = made in ('breakwater', 'groyne')
            for n, q in enumerate(x for s in city.as_polys(g) for x in pieces(s, 60)):
                lay.record(shell(f'{oid}:{n}', q, top, 'panel', 'roof_gravel' if rock else 'panel',
                                 (.6, .58, .54) if rock else (.72, .7, .66), (.72, .7, .66) if rock else (.8, .78, .73)))
        elif made in ('storage_tank', 'silo', 'gasometer', 'water_tower') and closed and poly.area > 12:
            r = math.sqrt(poly.area/math.pi)
            h = tag_number(t.get('height')) or (min(22, 6+r*.6) if made == 'storage_tank' else 24)
            c = poly.centroid
            ring = c.buffer(r, 3 if r < 6 else 4)
            lay.record(shell(oid, ring, h, 'panel', 'panel', (1, 1, .99), (.95, .96, .97)))
        elif made == 'crane':
            cranes.append((oid, t, Point(p[0])))
        elif made == 'chimney':
            c = poly.centroid if closed else Point(p[0])
            h = tag_number(t.get('height')) or 45
            lay.extra(dict(k='chimney', id=oid, o=[c.x, c.y], h=h, r=round(max(1.2, h*.035), 1), bands=h > 60))
        elif made in ('tower', 'mast') and t.get('tower:type') in ('communication', 'radio', 'observation', None) and not t.get('building'):
            h = tag_number(t.get('height'))
            if h and h >= 28:                         # without a height a mast is not worth a guess
                c = poly.centroid if closed else Point(p[0])
                lay.extra(dict(k='mast', id=oid, o=[c.x, c.y], h=h, concrete=t.get('tower:type') == 'observation'))
        elif t.get('attraction') == 'big_wheel':
            c = poly.centroid if closed else LineString(p).centroid if len(p) > 1 else Point(p[0])
            lay.extra(dict(k='wheel', id=oid, o=[c.x, c.y], h=tag_number(t.get('height')) or 40, b=o.get('b', 40)))
        elif made == 'flagpole' and (tag_number(t.get('height')) or 0) > 25:
            c = poly.centroid if closed else Point(p[0])
            lay.extra(dict(k='flag', id=oid, o=[c.x, c.y], h=tag_number(t['height']), b=city.h32(oid) % 60 + 40))
    for oid, t, poly in stadiums:                    # big bowls without a mapped pitch: the hole in the roof, else a standard one
        if poly.area > 12000 and not any(poly.convex_hull.contains(p.centroid) for p in pitches):
            hole = max((Polygon(h) for h in getattr(poly, 'interiors', [])), key=lambda p: p.area, default=None)
            r = kit.Frame(place(oid, dict(k='pitch'), poly))
            pitches.append(hole if hole is not None and hole.area > 5000 else r.ground(box(-52.5, -34, 52.5, 34)))
    for oid, t, poly in stadiums:
        hull = Polygon(poly.exterior)
        hit = max((p for p in pitches if hull.intersects(p) and hull.intersection(p).area > .8*p.area), key=lambda p: p.area, default=None)
        if hit is not None and lay.stadium(oid, t, poly, hit):
            continue
        h = OVERRIDES.get(oid, {}).get('h') or tag_number(t.get('height')) or 9.
        lay.record(shell(oid, hull, h, 'panel', 'panel', (.96, .96, .97), (.95, .96, .98)))
    lay.flyovers(ways)
    if shore and cranes:
        # cranes on the quay edge serve ships, the ones further in are the rail-mounted cranes of the yard
        edge = sh.union_all(shore)
        for oid, t, c in cranes:
            o = OVERRIDES.get(oid, {})
            q = sh.shortest_line(c, edge)
            to = q.coords[-1]
            if q.length > 700:
                continue                             # tower cranes of building sites
            out = math.degrees(math.atan2(to[0]-c.x, -(to[1]-c.y)))
            lay.extra(dict(k='sts' if q.length < 32 else 'rtg', id=oid, o=[c.x, c.y], b=round(o.get('b', out), 1),
                           c=[(.12, .3, .66), (.86, .84, .8), (.86, .16, .12)][city.h32(oid) % 3] if q.length < 32 else (.98, .78, .16),
                           up=city.h32(oid) % 3 == 0))
    for s in SCENES:
        if s['town'] != key:
            continue
        for row in s['rows']:
            row = dict(row)
            row['o'] = list(local(*row.pop('at'))) if 'at' in row else row['o']
            if 'field' in row:
                for q in scattered({k: v for k, v in row.items() if k not in ('note', 'source')}):
                    lay.extra(q)
                continue
            for n in range(row.pop('count', 1)):
                step = row.get('step', [0, 0])
                f = kit.Frame(row)
                q = {k: v for k, v in row.items() if k not in ('step', 'note', 'source')}
                q['o'] = [row['o'][0] + (f.ux*step[0]+f.vx*step[1])*n, row['o'][1] + (f.uz*step[0]+f.vz*step[1])*n]
                lay.extra(seated(q, ground) if q['k'] == 'colossi' else heap(q, ground) if q['k'] == 'mound' else q)
    return lay
