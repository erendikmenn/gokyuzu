"""Any airfield of data/tr/airfields.json as a game layout: assets/tr/airports/<icao>.json + .bin.

    python tools/geo/tr/airfields_build.py ltbr lcen …      # some fields
    python tools/geo/tr/airfields_build.py --all [--jobs 6]  # every field that has no hand recipe
    python tools/geo/tr/airfields_build.py --index           # manifest.json + exclusions.json from the layouts on disk

What comes from where
  runways, displaced thresholds, stopways, lights, landing aids, taxiway widths, stands: AIP (airfields_aip.py, airfields_stands.py)
  taxiways, aprons, jet bridges, civil buildings, car parks, roads, the field's outline: OpenStreetMap (airfields_osm.py)
  what neither has (a terminal, a tower, hangars at a field nobody mapped): generic buildings on free ground

Military ground is invented. At military and shared fields only the runways, the taxiway network and the names follow open
sources; mapped military buildings, and terminals with a military name, are left out, dead-end stubs that serve shelters are dropped, and every hangar, shelter,
barrack, tank and parked aircraft on the military side is a generic model placed by arrange_base() wherever the ground is
free. The result is not a picture of the real base and must not be described as one.
"""
import argparse
import gzip
import json
import math
import os
import random
import re
import struct
import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

os.environ['GEO_REGION'] = 'tr'
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/geo'))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import networkx as nx  # noqa: E402
import numpy as np  # noqa: E402
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box  # noqa: E402
from shapely.ops import nearest_points, substring, unary_union  # noqa: E402
from shapely.prepared import prep  # noqa: E402
from shapely.strtree import STRtree  # noqa: E402

import airports_build as B  # noqa: E402
import airports_osm as osm  # noqa: E402
from airports_lib import EndFrame, RED, WHITE, YELLOW, add_draped, lines_of, polys_of, text_polygon, place_poly  # noqa: E402
from airfields_aip import OUT as SOURCES  # noqa: E402

osm.RAW_OSM = str(SOURCES / 'osm')
ASSETS = ROOT / 'assets/tr/airports'
BY_HAND = ('LTFM', 'LTFJ', 'LTBA', 'LTAC', 'LTBJ')          # their own recipes (airports_build.py, airfields.py)
UNPAVED = {'grass', 'dirt', 'ground', 'gravel', 'unpaved', 'earth', 'sand', 'fine_gravel', 'compacted'}
SHARED_FILE = {'LTFL': 'tr-0028'}                             # the extract names this field by its OurAirports code

# What stands on the invented military side. Only the kind of flying, as any encyclopedia gives it; numbers and places are ours.
BASES = {
    'LTAB': 'heli', 'LTAD': 'transport', 'LTAE': 'fighter', 'LTAG': 'transport', 'LTAH': 'trainer', 'LTAI': 'trainer', 'LTAN': 'fighter',
    'LTAO': 'heli', 'LTAP': 'fighter', 'LTAT': 'fighter', 'LTAU': 'transport', 'LTAV': 'trainer', 'LTAY': 'trainer', 'LTBF': 'fighter',
    'LTBG': 'fighter', 'LTBI': 'fighter', 'LTBK': 'trainer', 'LTBL': 'trainer', 'LTBN': 'trainer', 'LTBO': 'trainer', 'LTBP': 'trainer', 'LTBQ': 'heli', 'LTBR': 'trainer',
    'LTBS': 'heli', 'LTBT': 'trainer', 'LTBU': 'heli', 'LTBV': 'heli', 'LTBX': 'heli', 'LTCA': 'heli', 'LTCC': 'fighter', 'LTCD': 'heli', 'LTCE': 'fighter', 'LTCJ': 'heli',
    'LTCK': 'heli', 'LTFA': 'trainer', 'LTFL': 'heli', 'LTFN': 'heli', 'LCGK': 'trainer',
}
CITY_STAYS = {'LTBX'}  # inside İstanbul's own city (assets/ist), which is not built again for this map: the base keeps clear of its houses
# the way of the tanker to its stand on the apron (metres along and to the right of the middle of the runway, as in src/refuel/bases.js)
KEPT = {'LTAG': ('05', [(500, 239), (500, 300)])}
QUIET = {'LTAF'}      # closed to scheduled flights since August 2024 (LTDB took them over): flying schools, a few airliners
SHELTERS = {'LTFE'}                                           # civil today, with the pads of an older base on the far side: treated like a base's
WIDE = {'LTAI': 58, 'LTBS': 60, 'LTFE': 62, 'LTAF': 66, 'LTAJ': 70, 'LTAU': 70, 'LTCG': 70, 'LCEN': 66, 'LTDB': 62, 'LTFH': 75}   # stands wider than this take a wide-body

# Heights of the terminals that terminal/recipes.mjs models whole, and of towers with a shape of their own (top, cab radius);
# read off photographs, so estimates, except the 36 m of Rize-Artvin's tea glass.
BUILT = {'w1339858755': 23.0, 'w1479625198': 14.0, 'w149845170': 8.6, 'w484258597': 15.6, 'w1034570355': 18.5, 'r17918447': 19.4, 'r8868381': 21.0}
SHAPED = {'LTFO': (36.0, 9.0), 'LTDB': (46.0, 9.2)}

# At shared fields the map mixes both sides: what carries one of these words is the military's, whatever else it is tagged as.
ARMY = re.compile(r'asker|komutan|military|nizamiye|kışla|karargah|karargâh|garnizon|jandarma|(^|\s)(jet|hava)?\s*üssü?(\s|$)')


def of_army(t):
    return 'military' in t or any(ARMY.search(str(t.get(k, '')).replace('I', 'ı').replace('İ', 'i').lower().replace('mılıtary', 'military'))
                                  for k in ('name', 'official_name', 'alt_name', 'name:en', 'name:tr', 'operator', 'description'))


FACTS = {f['icao']: f for f in json.loads((ROOT / 'data/tr/airfields.json').read_text(encoding='utf8'))['airfields']}
STEEP = json.loads((ROOT / 'data/tr/steep_lots.json').read_text(encoding='utf8')) if (ROOT / 'data/tr/steep_lots.json').exists() else {}
AIP = json.loads((SOURCES / 'aip.json').read_text(encoding='utf8'))
STANDS = json.loads((SOURCES / 'stands.json').read_text(encoding='utf8'))


def city_blocks(area):
    """Houses and trees of assets/ist/city round an area (1 km tiles with 4 m cells, see src/world-sf/city_obstacles.js)."""
    out, (x0, z0, x1, z1) = [], area.bounds
    for i in range(math.floor(x0 / 1000), math.floor(x1 / 1000) + 1):
        for j in range(math.floor(z0 / 1000), math.floor(z1 / 1000) + 1):
            solid, trees = (ROOT / f'assets/ist/city/{d}/{i}_{j}.{e}' for d, e in (('obst', 'bin.gz'), ('trees', 'bin')))
            if solid.exists():
                raw = gzip.decompress(solid.read_bytes())
                n, (w, h) = struct.unpack_from('<I', raw, 12)[0], struct.unpack_from('<2H', raw, 20)
                cells = np.frombuffer(raw, '<u2', w * h, 24 + 12 * n).reshape(h, w)
                out += [box(i * 1000 + 4 * b, j * 1000 + 4 * a, i * 1000 + 4 * b + 4, j * 1000 + 4 * a + 4) for a, b in zip(*np.nonzero(cells))]
            if trees.exists():
                raw = trees.read_bytes()
                n = struct.unpack_from('<I', raw, 12)[0]
                rows = np.frombuffer(raw, np.dtype([('x', '<f4'), ('z', '<f4'), ('rest', 'V4')]), n, len(raw) - 12 * n)
                out += [Point(float(r['x']), float(r['z'])).buffer(2.5, 2) for r in rows]
    return unary_union([g for g in out if g.intersects(area)] or [Polygon()])


def unit(v):
    n = float(np.linalg.norm(v))
    return np.asarray(v, dtype=float) / n if n > 1e-9 else np.array([1.0, 0.0])


def heading(d):
    return math.degrees(math.atan2(d[0], -d[1])) % 360


def slab(c, u, w, d):
    """Rectangle centred at c, w metres along the unit vector u and d metres across it."""
    c, u = np.asarray(c, dtype=float), np.asarray(u, dtype=float)
    n = np.array([-u[1], u[0]])
    return Polygon([tuple(c + u * a * w / 2 + n * b * d / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


class Ground:
    """What is still free around a field, so that nothing invented stands on pavement, in a building or in the runway's way."""

    def __init__(self, inside, blocked):
        self.inside, self.taken = inside, [g for g in blocked if not g.is_empty]
        self._index()

    def _index(self):
        self.tree = STRtree(self.taken)
        self.within = prep(self.inside)

    def fits(self, poly):
        return self.within.contains(poly) and not len(self.tree.query(poly, predicate='intersects'))

    def take(self, poly, gap=6.0):
        self.taken.append(poly.buffer(gap, join_style='mitre'))
        self._index()

    def beside(self, edge_of, w, d, setback, score, step=12.0):
        """The best free w x d rectangle along the outline of a polygon: (centre, along, outward) or None."""
        best, top = None, None
        for ring in [p.exterior for p in polys_of(edge_of)]:
            pts = np.asarray(ring.simplify(2.0).coords)
            for a, b in zip(pts[:-1], pts[1:]):
                length = float(np.linalg.norm(b - a))
                if length < min(w * .6, 40):
                    continue
                u = unit(b - a)
                n = np.array([-u[1], u[0]])
                if edge_of.contains(Point(*((a + b) / 2 + n * 1.5))):
                    n = -n
                for k in range(int(length // step) + 1):
                    c = a + u * min(length, (k + .5) * step) + n * (setback + d / 2)
                    s = score(c, n)
                    if s is None or (top is not None and s <= top) or not self.fits(slab(c, u, w, d)):
                        continue
                    best, top = (c, u, n), s
        return best


class Field:
    def __init__(self, icao):
        self.icao = icao
        self.facts, self.page = FACTS[icao], AIP[icao]
        self.use = self.facts['use']
        self.kind = BASES.get(icao) if self.use != 'sivil' else None
        self.foreign = Polygon()                                  # pavement of the fields next door
        self.el = self.mine(osm.load(SHARED_FILE.get(icao, icao.lower())))
        self.rng = random.Random(sum(map(ord, icao)) * 104729)
        self.warnings, self.linked, self.lots = [], 0, []
        self.lost, self.barrier = [], None                       # pavement left out because no aircraft can reach it
        self.streets = self.city = Polygon()
        if icao in CITY_STAYS:
            self.city = city_blocks(LineString([(e['x'], e['z']) for a in B.RUNWAYS['airports'] if a['icao'] == icao for r in a['runways'] for e in r['ends']]).buffer(1100))
        self.more_lots, self.more_roads = [], []                  # what the invented side adds to the mapped car parks and roads

    def mine(self, elements):
        """Without what belongs to a neighbour: Gaziemir lies 1 km from Menderes, Güvercinlik 3 km from Etimesgut."""
        spines = {a['icao']: unary_union([LineString([(e['x'], e['z']) for e in r['ends']]) for r in a['runways']]) for a in B.RUNWAYS['airports']}
        here = spines[self.icao]
        others = [g for k, g in spines.items() if k != self.icao and g.distance(here) < 16000]
        if not others:
            return elements
        out, foreign = [], [g.buffer(70, cap_style='square') for g in others]
        for e in elements:
            tags = e['tags']
            if tags.get('aeroway') == 'aerodrome' or not ('aeroway' in tags or 'building' in tags or 'amenity' in tags or 'man_made' in tags):
                out.append(e)
                continue
            g = e if e['type'] == 'node' else (e.get('geometry') or e['members'][0]['geometry'])
            q = g if e['type'] == 'node' else g[len(g) // 2]
            p = Point(*B_local(q['lon'], q['lat']))
            if here.distance(p) <= min(o.distance(p) for o in others):
                out.append(e)
            elif tags.get('aeroway') in ('taxiway', 'taxilane', 'apron') and e['type'] == 'way' and len(g) > (2 if tags['aeroway'] == 'apron' else 1):
                pts = [B_local(q['lon'], q['lat']) for q in g]
                foreign.append(Polygon(pts).buffer(3) if tags['aeroway'] == 'apron' else LineString(pts).buffer(20))
        self.foreign = unary_union(foreign)
        return out

    # ---------------------------------------------------------------- the published part
    def ends(self):
        out = {}
        record = next(a for a in B.RUNWAYS['airports'] if a['icao'] == self.icao)
        shifted = {e['ident']: e.get('displaced', 0) for r in record['runways'] for e in r['ends']}
        for r in self.facts['runways']:
            for e in r['ends']:
                lights, ils = e.get('lights') or {}, e.get('ils')
                c = dict(ils=bool(ils), lit=bool(lights.get('edge') or lights.get('als') or lights.get('papi')),
                         tdz=bool(lights.get('tdz')), cl=bool(lights.get('centreline')))
                if shifted[e['ident']]:
                    c['disp'] = shifted[e['ident']]
                if e.get('stopway'):
                    c['blast'] = float(e['stopway'])
                if lights.get('papi'):
                    c['papi'] = lights['papi']
                    if lights.get('papiAngle'):
                        c['papi_angle'] = lights['papiAngle']
                elif lights.get('vasis'):
                    c['vasis'] = True
                als, cat = lights.get('als'), lights.get('cat')
                if als:
                    simple = als == 'simple' and cat is None
                    c['als'] = 'SIMPLE' if simple else 'ALSF2' if als == 'barette' else 'CALVERT'
                    c['als_len'] = float(lights.get('alsLength') or (420 if simple else 900))
                    c['als_flash'] = lights.get('alsFlash', not simple)
                    c['als_side_rows'] = als == 'barette' and cat in ('II', 'III')
                c['marking'] = 'P' if ils or cat else 'NP' if r['width'] >= 30 and r['length'] >= 1200 else 'V'
                out[e['ident']] = c
        return out

    # ---------------------------------------------------------------- the mapped part
    def overruns(self, runways):
        """Pavement the map shows beyond a runway end that the AIP lists no stopway for."""
        out = {}
        for ln, t, i in osm.lines(self.el, lambda t: t.get('aeroway') in ('stopway', 'runway') and 'abandoned' not in t and 'disused' not in t):
            for rf in runways:
                q = [rf.st(*ln.coords[0]), rf.st(*ln.coords[-1])]
                if max(abs(t) for s, t in q) > 25:
                    continue
                for which, past in ((0, -min(s for s, t in q)), (1, max(s for s, t in q) - rf.L)):
                    ident = rf.r['ends'][which]['ident']
                    if 25 < past < 420 and not self.cfg['ends'][ident].get('blast'):
                        out[ident] = max(out.get(ident, 0), round(past, 1))
        return out

    def outline(self, runways):
        """The aerodrome polygon that holds the runways; without one, the ground around the pavement."""
        spine = unary_union([rf.poly() for rf in runways])
        rows = [g for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('aeroway') == 'aerodrome')]
        rows = [g.buffer(0) for g in rows if g.intersection(spine).area > .6 * spine.area]
        return max(rows, key=lambda g: g.area) if rows else None

    def taxiways(self, runways):
        spine = unary_union([rf.poly() for rf in runways])
        wide = max(rf.w for rf in runways)
        main, lane = (23.0, 18.0) if wide >= 44 else (15.0, 12.0) if wide >= 29 else (10.5, 9.0)
        published = self.page.get('taxiways') or {}
        near = spine.buffer(1800)
        if self.icao == 'LTDA':
            # today's 04/22 is the old parallel taxiway; the old runway and its exits are a building site (ADC, AMDT 03/26)
            near = unary_union([g for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('aeroway') == 'apron')]).buffer(140)
        rows = []
        for ln, t, i in osm.lines(self.el, lambda t: t.get('aeroway') in ('taxiway', 'taxilane')):
            if t.get('surface') in UNPAVED or not near.intersects(ln) or ln.length < 4:
                continue
            ref = (t.get('ref') or '').strip()
            w = main if t['aeroway'] == 'taxiway' else lane
            if ref in published:
                # the charts give the throat of an exit, the fillets here do the rest
                w = min(max(published[ref], 9.0), 30.0 if wide >= 44 else 23.0)
            elif t.get('width', '').replace('.', '', 1).isdigit():
                w = min(max(float(t['width']), 9.0), 30.0)
            for piece in lines_of(ln.difference(self.city.buffer(w / 2 + 2))) if not self.city.is_empty else [ln]:      # (an old way with a house on it ends there)
                if piece.length > 4:
                    rows.append((piece, w, ref if len(ref) <= 4 else ''))
        return rows

    def prune(self, lines, runways, keep, reach, humps):
        """Drops what leads nowhere: every branch shorter than `reach` that ends at neither a runway nor `keep` ground. At a
        civil field these are stubs of taxiways still being built, on a base the pads of its shelters, which are not copied.
        humps: also the short side loops that run beside a taxiway from one of its points to another."""
        edges = unary_union([rf.poly().exterior for rf in runways])
        inside = prep(unary_union([rf.poly().buffer(-.4) for rf in runways]))
        noded = lines_of(unary_union([ln for ln, w, r in lines] + [edges]))
        tree = STRtree([ln for ln, w, r in lines])
        key = lambda p: (round(p[0], 3), round(p[1], 3))
        solid = prep(unary_union([edges.buffer(1.0), keep]))
        outer, inner = [], []
        for p in noded:
            mid = p.interpolate(.5, normalized=True)
            if inside.contains(mid):
                inner.append(p)
            elif edges.distance(mid) > .3 or edges.distance(p.interpolate(.25, normalized=True)) > .3:
                outer.append(p)
        name = lambda p: 'ground' if solid.contains(Point(p)) else key(p)
        alive = dict(enumerate(outer))
        beside = prep(keep)
        guarded = {i for i, p in alive.items() if beside.intersects(p)}          # serves an apron even when it ends past it
        while True:
            g = nx.MultiGraph()
            g.add_node('ground')
            for i, p in alive.items():
                g.add_edge(name(p.coords[0]), name(p.coords[-1]), key=i, length=p.length)
            dead = set()
            simple = nx.Graph((u, v) for u, v in g.edges() if u != v)
            for u, v in list(nx.bridges(simple)):
                if g.number_of_edges(u, v) > 1:
                    continue
                simple.remove_edge(u, v)
                side = nx.node_connected_component(simple, v)
                if 'ground' in side:
                    side = nx.node_connected_component(simple, u)
                simple.add_edge(u, v)
                if 'ground' in side:
                    continue
                part = [(k, d) for a, b, k, d in g.edges(side, keys=True, data='length')]
                if sum(d for k, d in part) < reach and not any(k in guarded for k, d in part):
                    dead |= {k for k, d in part}
            if not dead:
                # what is left is through routes: joined into whole legs, a pad shows as a loop or as a short detour
                legs = nx.MultiGraph()
                for u, v, k, d in g.edges(keys=True, data='length'):
                    legs.add_edge(u, v, parts={k}, length=d)
                for n in [n for n in legs if n != 'ground' and legs.degree(n) == 2 and n not in legs[n]]:
                    (_, a, x), (_, b, y) = list(legs.edges(n, data=True))
                    legs.remove_node(n)
                    legs.add_edge(a, b, parts=x['parts'] | y['parts'], length=x['length'] + y['length'])
                for u, v, k, d in legs.edges(keys=True, data=True):
                    if d['parts'] & guarded:
                        continue
                    if u == v and u != 'ground' and d['length'] < reach * .7:
                        dead |= d['parts']
                    elif humps and u != v and 'ground' not in (u, v) and d['length'] < 260 \
                            and min(x['length'] for x in legs[u][v].values()) < d['length'] - .5:
                        dead |= d['parts']
            if not dead:
                break
            alive = {i: p for i, p in alive.items() if i not in dead}
        ends = {key(c) for p in alive.values() for c in (p.coords[0], p.coords[-1])}
        out = list(alive.values())
        for p in inner:
            free = [edges.distance(Point(c)) < .5 and key(c) not in ends for c in (p.coords[0], p.coords[-1])]
            if all(free):
                continue
            out.append(substring(p, 0, .5, normalized=True) if free[1] else substring(p, .5, 1, normalized=True) if free[0] else p)
        rows = []
        for p in out:
            ln, w, ref = lines[int(tree.nearest(p.interpolate(.5, normalized=True)))]
            rows.append((p, w, ref))
        return rows

    def attached(self, taxi, aprons, spine, points):
        """Only pavement an aircraft can taxi to: what is not joined to a runway is left out, or joined when stands are published on it."""
        area = unary_union([spine] + [a.buffer(6) for a in aprons] + [ln.buffer(w / 2 + 1) for ln, w, r in taxi])
        main = unary_union([p for p in polys_of(area) if p.intersects(spine)])
        islands = [p for p in polys_of(area) if not p.intersects(spine)]
        while islands:
            island = min(islands, key=main.distance)
            islands.remove(island)
            used = any(island.contains(Point(*p)) for p, r in points)
            gap = self.gap(island, main, 260 if used else 75) if island.area > 2500 else None
            if gap:
                # the map leaves a gap between the apron and the taxiway that serves it
                a, b = gap
                u = unit((b.x - a.x, b.y - a.y))
                link = LineString([(a.x - u[0] * 20, a.y - u[1] * 20), (b.x + u[0] * 10, b.y + u[1] * 10)])
                taxi.append((link, 18.0, ''))
                main = unary_union([main, island, link.buffer(9)])
                self.linked += 1
                continue
            self.warnings.append(f'{round(island.area)} m² bağlantısız kaplama atlandı')
            aprons = [a for a in aprons if not island.contains(a.representative_point())]
            taxi = [t for t in taxi if not island.contains(t[0].interpolate(.5, normalized=True))]
            self.lost.append(island)
        return taxi, aprons

    def gap(self, island, main, far):
        """The shortest straight way between two pieces of pavement that runs through no building, car park or public road."""
        if island.distance(main) >= far:
            return None
        if self.barrier is None:
            solid = [] if self.use == 'askeri' else [g for g, t, i, ty in osm.polygons(self.el, lambda t: 'building' in t or t.get('aeroway') in ('terminal', 'hangar') or t.get('amenity') == 'parking')]
            public = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential'}
            solid += [ln.buffer(4) for ln, t, i in osm.lines(self.el, lambda t: t.get('highway', '').replace('_link', '') in public and not t.get('tunnel'))]
            self.barrier = STRtree(solid) if solid else False
        ways = [nearest_points(island, main)]
        ring = [r for p in polys_of(island) for r in [p.exterior]]
        for r in ring:
            for k in range(int(r.length // 15) + 1):
                a = r.interpolate(15 * k)
                ways.append((a, nearest_points(a, main)[1]))
        for a, b in sorted((w for w in ways if w[0].distance(w[1]) < far), key=lambda w: w[0].distance(w[1])):
            if a.distance(b) < .1 or not self.barrier or not len(self.barrier.query(LineString([a, b]).buffer(11), predicate='intersects')):
                return a, b
        self.warnings.append(f'{round(island.area)} m² ayrı apron: bağlantı bina, otopark veya yoldan geçerdi')
        return None

    def holds(self, ap):
        """Mapped holding positions, and a published-distance line on every taxiway that reaches a runway without one."""
        ways = [(ln, t) for ln, t, i in osm.lines(self.el, lambda t: t.get('aeroway') == 'holding_position')]
        nodes = [(p, t) for p, t, i in osm.nodes(self.el, lambda t: t.get('aeroway') == 'holding_position')]
        seen = [Point(p) for p, t in nodes] + [ln.interpolate(.5, normalized=True) for ln, t in ways]
        for rf in ap.rf:
            ends = [self.cfg['ends'][e['ident']] for e in rf.r['ends']]
            away = 90.0 if any(e.get('ils') for e in ends) and rf.w >= 44 else 75.0 if rf.w >= 44 else 45.0
            for t in (-away, away):
                bar = LineString([tuple(rf.P(-120, t)), tuple(rf.P(rf.L + 120, t))])
                strip = rf.rect(-120, rf.L + 120, min(t, 0), max(t, 0))
                for ln, w, ref in ap.twy_cl:
                    for q in getattr(bar.intersection(ln), 'geoms', [bar.intersection(ln)]):
                        if q.geom_type != 'Point' or not ln.intersection(strip).buffer(1).intersects(rf.poly(margin=2)):
                            continue
                        if any(q.distance(s) < 110 for s in seen):
                            continue
                        seen.append(q)
                        nodes.append(((q.x, q.y), {'holding_position:type': 'runway'}))
        ap.build_holds(ways, nodes)

    def stand_points(self, paved, terminals):
        """Published stop points, then the mapped ones; at a shared field only those of the civil side."""
        if self.use == 'askeri':
            return []
        rows, far = [], []
        everything = [np.array(B_local(s['lon'], s['lat'])) for s in STANDS.get(self.icao, ())]
        for p, s in zip(everything, STANDS.get(self.icao, ())):
            company = sum(np.linalg.norm(p - q) < 120 for q in everything) > 2
            if any(np.linalg.norm(p - q) < 10 for q, r in rows):       # the same place for another type of aircraft (4A beside 4)
                continue
            (rows if paved.distance(Point(*p)) < (400 if company else 90) else far).append((p, (s.get('ref') or '').strip()))
        if far:
            self.warnings.append('yayımlanan park yeri koordinatı kaplamadan uzak, atlandı: ' + ', '.join(r or '?' for p, r in far))
        near = paved.buffer(12)
        for p, t, i in osm.nodes(self.el, lambda t: t.get('aeroway') == 'parking_position'):
            if all(np.linalg.norm(np.subtract(p, q)) > 12 for q, r in rows) and near.contains(Point(p)):
                rows.append((np.array(p, dtype=float), (t.get('ref') or '')[:5]))
        if self.use == 'ortak':
            hall = unary_union(terminals) if terminals else Polygon()
            rows = [r for r in rows if not hall.is_empty and hall.distance(Point(*r[0])) < 700]
        return rows

    def stands(self, points, paved, terminals, taxi):
        """Lead-in lines ending at the stop points. The line gives the direction; a stand without a mapped line points like
        its neighbours, towards the building or away from the taxilane behind it."""
        term = unary_union(terminals) if terminals else Polygon()
        near = paved.buffer(12)
        mapped = [r for r in osm.lines(self.el, lambda t: t.get('aeroway') == 'parking_position') if near.contains(Point(r[0].coords[0])) or near.contains(Point(r[0].coords[-1]))]
        if self.kind:
            mapped = [r for r in mapped if not term.is_empty and term.distance(r[0]) < 700 and self.use == 'ortak']
        published = bool(STANDS.get(self.icao))
        rows, left = [], []
        used = set()
        for k, (p, ref) in enumerate(points):
            best, bd = None, 16.0
            for ln, t, i in mapped:
                for end in (0, -1):
                    d = float(np.linalg.norm(np.subtract(ln.coords[end], p)))
                    if d < bd:
                        best, bd = (ln, end, i), d
            if best and best[2] not in used:
                ln, end, i = best
                used.add(i)
                c = list(ln.coords)
                rows.append((LineString(c[::-1] if end == 0 else c), {'ref': ref, 'oriented': True}, i))
            else:
                left.append((p, ref))
        if not published:
            rows += [(ln, t, i) for ln, t, i in mapped if i not in used]
        cloud = [r[0].coords[-1] for r in rows] + [tuple(p) for p, r in left]
        lanes = unary_union([ln for ln, w, r in taxi]) if taxi else None
        for p, ref in left:
            near = sorted((float(np.linalg.norm(np.subtract(q, p))), q) for q in cloud)
            near = [q for d, q in near if 8 < d < 110][:2]
            away = None
            if lanes is not None and not lanes.is_empty:
                q = nearest_points(lanes, Point(*p))[0]
                if q.distance(Point(*p)) > 3:
                    away = np.array([p[0] - q.x, p[1] - q.y])
            if not term.is_empty and term.distance(Point(*p)) < 130:
                q = nearest_points(term, Point(*p))[0]
                away = np.array([q.x - p[0], q.y - p[1]])
            # a mapped neighbour's direction first, then the row's
            kin = [r[0] for r in rows if np.linalg.norm(np.subtract(r[0].coords[-1], p)) < 95]
            if kin:
                ln = min(kin, key=lambda l: np.linalg.norm(np.subtract(l.coords[-1], p)))
                d = unit(np.subtract(ln.coords[-1], ln.interpolate(max(0, ln.length - 8)).coords[0]))
            elif near:
                u = unit(np.subtract(near[0], p))
                d = np.array([-u[1], u[0]])
                if away is not None and d @ away < 0:
                    d = -d
            else:
                d = unit(away) if away is not None else np.array([0.0, -1.0])
            rows.append((LineString([tuple(p - d * 38), tuple(p)]), {'ref': ref, 'oriented': True}, f's{ref}'))
        kept = []
        for r in rows:
            if all(math.dist(r[0].coords[-1], k[0].coords[-1]) > 10 for k in kept):
                kept.append(r)
        return kept

    def apron_for(self, rows, paved):
        """Pavement under published stands that the map does not have."""
        bare = []
        for ln, t, i in rows:
            p = np.array(ln.coords[-1])
            if paved.buffer(4).contains(Point(*p)):
                continue
            d = unit(p - np.array(ln.interpolate(max(0, ln.length - 8)).coords[0]))
            bare.append(slab(p - d * 24, d, 78, 46))
        if bare:
            self.warnings.append(f'{len(bare)} park yeri haritadaki apronun dışında; altına beton eklendi')
        return unary_union(bare).buffer(24).buffer(-24) if bare else None

    # ---------------------------------------------------------------- buildings
    def civil_ground(self, terminals, aprons):
        """At a shared field: the civil side, 330 m round the passenger terminal, the only part whose mapped buildings are used
        (without those on military land or with a military name, see buildings())."""
        core = [t.buffer(1100 if self.icao in SHELTERS else 330) for t in terminals]
        return unary_union(core) if core else Polygon()

    def buildings(self, ap, zone, terminals):
        shared = self.kind is not None or self.icao in SHELTERS
        civil = self.civil_ground(terminals, None) if shared else None
        army = unary_union([g for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('military') or t.get('landuse') == 'military')
                            if not any(g.intersection(h).area > .5 * h.area for h in terminals)] or [Polygon()])
        strips = unary_union([rf.rect(-80, rf.L + 80, -rf.w / 2 - 45, rf.w / 2 + 45) for rf in ap.rf])
        skip = set()
        for g, t, i, ty in osm.polygons(self.el, lambda t: 'building' in t or t.get('aeroway') in ('terminal', 'hangar', 'tower')):
            c = g.representative_point()
            if strips.contains(c) or t.get('building') in ('construction', 'ruins', 'collapsed') or t.get('man_made') == 'tower' \
                    or t.get('aeroway') == 'tower' or of_army(t) or army.contains(c) or (shared and not civil.contains(c)):
                skip.add(i)
        over = {}
        for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('aeroway') == 'terminal' or t.get('building') == 'terminal'):
            if not t.get('height') and not t.get('building:levels'):
                over[i] = dict(kind='terminal', h=9.0 if g.area < 2500 else 12.0 if g.area < 9000 else 16.0 if g.area < 30000 else 20.0)
            else:
                over[i] = dict(kind='terminal')
        n0 = len(ap.buildings)
        tags = {f'{"w" if ty == "way" else "r"}{i}': t for g, t, i, ty in osm.polygons(self.el, lambda t: 'building' in t or 'amenity' in t)}
        B.collect_buildings(ap, self.el, zone, skip_ids=skip, overrides=over)
        for b in ap.buildings[n0:]:
            if b['kind'] == 'industrial':                          # no use given on the map: a block with windows when it has a house's plan
                w, d = sorted(b['obb'][2:4])
                house = tags.get(b['id'], {}).get('building') == 'yes' and 7 < w < 26 and d < 60 and b['h'] >= 7
                b['kind'] = ('block', 'block', 'bureau')[int(b['id'][1:]) % 3] if house else 'service'
                if not house and not any(k in tags.get(b['id'], ()) for k in ('height', 'building:levels')):
                    b['h'] = min(b['h'], 3.4 if w < 6 else 5.5 if w < 10 else 10.0)      # (a hut, not a column)
            if b['kind'] in ('hangar', 'cargo'):
                b['h'] = min(b['h'], 9.0 if b['obb'][3] < 24 else 13.0 if b['obb'][3] < 45 else 20.0)
            elif b['kind'] != 'terminal':
                b['h'] = min(b['h'], 24.0)
            if b['kind'] == 'garage' and not any(k in tags.get(b['id'], ()) for k in ('height', 'building:levels')):
                b['h'] = 10.4                                       # three decks, as in the pictures of the regional terminals
            b['h'] = BUILT.get(b['id'], b['h'])
        out = {b['id'] for b in ap.buildings[n0:] if b['kind'] not in ('terminal', 'pier', 'hangar', 'cargo') and len(b['poly']) > 2
               for g in [Polygon([(x + ap.origin[0], z + ap.origin[1]) for x, z in b['poly']]).buffer(0)] if g.intersection(ap.paved).area > .4 * g.area}
        if out:                                                    # an apron drawn over old buildings
            self.warnings.append(f'{len(out)} bina haritada kaplamanın üstünde; çıkarıldı')
            ap.buildings = [b for b in ap.buildings if b['id'] not in out]
        self.once(ap)

    def once(self, ap):
        """The map draws some buildings twice (an outline with its bridges round a terminal, an old and a new survey)."""
        rows = [(b, Polygon(b['poly']).buffer(0)) for b in ap.buildings if len(b['poly']) > 2]
        out = set()
        for i, (a, p) in enumerate(rows):
            for b, q in rows[i + 1:]:
                if a['id'] in out or b['id'] in out or p.intersection(q).area < .85 * min(p.area, q.area):
                    continue
                low, high = sorted((a, b), key=lambda o: (o['kind'] == 'terminal', o['obb'][2] * o['obb'][3]))
                if low['kind'] == 'terminal' or high['kind'] != 'terminal' or min(p.area, q.area) > .5 * max(p.area, q.area):
                    if low['h'] <= high['h'] + 6:
                        out.add(low['id'])
        for i in sorted(out):
            self.warnings.append(f'bina haritada iki kez: {i} çıkarıldı')
        ap.buildings = [b for b in ap.buildings if b['id'] not in out]

    def tower(self, ap, ground, terminals, busy, plan=None):
        """The mapped tower of a civil side; at a base an invented one beside the invented apron, wherever the map has the real one."""
        rows, base = [], self.use == 'askeri'
        for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('aeroway') == 'tower' or t.get('man_made') == 'tower'):
            if t.get('tower:type') in (None, 'aircraft_control', 'airport_control') or t.get('aeroway') == 'tower':
                rows.append((t.get('tower:type') is not None or t.get('aeroway') == 'tower', g.centroid, t))
        for p, t, i in osm.nodes(self.el, lambda t: t.get('aeroway') == 'tower' or t.get('tower:type') in ('aircraft_control', 'airport_control')):
            rows.append((True, Point(p), t))
        near = ap.paved.buffer(700)
        rows = [r for r in rows if near.contains(r[1])] if not base else []
        top = 24.0 if base else 46.0 if busy > 40 else 34.0 if busy > 9 else 24.0 if self.facts['runways'][0]['length'] > 1600 else 14.0
        if rows:
            sure, c, t = max(rows, key=lambda r: (r[0], float(str(r[2].get('height', 0)).replace('m', '').strip() or 0)))
            try:
                top = max(12.0, min(95.0, float(str(t['height']).replace('m', '').strip())))
            except (KeyError, ValueError):
                pass
        else:
            focus = unary_union(terminals).centroid if terminals else ap.apron.centroid if not ap.apron.is_empty else Point(*ap.origin)
            edge = ap.apron if not ap.apron.is_empty else ap.paved
            if base and plan and plan.get('line'):
                edge, focus = plan['line'], plan['line'].centroid
            for tall, setback, free in ((top, 28, self.clear), (18.0, 14, self.clear), (12.0, 10, lambda ap, c, h: self.away(ap, c) > 85)):
                spot = ground.beside(edge, 14, 14, setback, lambda c, n: -abs(math.dist(c, (focus.x, focus.y)) - 110) if free(ap, c, tall) and not self.before(terminals, c) else None, step=8)
                if spot:
                    top = min(top, tall)
                    break
            else:
                self.warnings.append('kule için boş yer yok')
                return
            c = Point(*spot[0])
            ground.take(slab(spot[0], spot[1], 14, 14))
            self.warnings.append('üssün kulesi serbestçe yerleştirildi' if base else 'kule haritada yok; genel kule boş yere kondu')
        if ap.paved.buffer(7).contains(c):                         # the map's point lies on the apron: at its edge
            edge = nearest_points(ap.paved.buffer(9).boundary, c)[0]
            c = edge if not ap.paved.contains(edge) else c
        x, z = round(c.x - ap.origin[0], 2), round(c.y - ap.origin[1], 2)
        r = 4.6 if top < 20 else 5.2 if top < 40 else 6.2
        top, r = SHAPED.get(self.icao, (top, r))
        ap.structures.append(dict(kind='tower_generic', x=x, z=z, r=r, cab0=round(top - 7.5, 2), top=top, collide=[x, z, r, top], name=f'{self.facts["name"]} kulesi'))
        ap.light(c.x, c.y, top + 4.5, B.L_OBS_FL)
        ap.light(c.x + 1, c.y, top + 2.5, B.L_BEACON)

    def clear(self, ap, c, h):
        """Annex 14 transitional surface: 1:7 up from the edge of the runway strip."""
        for rf in ap.rf:
            s, t = rf.st(*c)
            half = 140.0 if rf.w >= 44 else 75.0 if rf.w >= 29 else 40.0
            if -300 < s < rf.L + 300 and abs(t) < half + 7 * h * .8:
                return False
        return True

    @staticmethod
    def before(terminals, c):
        """So close to a large terminal that it would stand between the gates."""
        return any(t.area > 4000 and t.distance(Point(c)) < 75 for t in terminals)

    def away(self, ap, c):
        return min(abs(rf.st(*c)[1]) for rf in ap.rf)

    def put(self, ap, ground, spot, w, d, h, kind, name, rect=False, **extra):
        c, u, n = spot
        poly = slab(c, u, w, d)
        more = dict(extra)
        if rect:
            more['rect'] = [round(c[0] - ap.origin[0], 2), round(c[1] - ap.origin[1], 2), w, d, round(heading(-n), 2), round(heading(u), 2)]
        ap.add_building(poly, h, kind, name=name, extra=more or None)
        ground.take(poly)
        return poly

    def missing_civil(self, ap, ground, terminals, busy):
        """The few buildings every civil field has, where the map shows none."""
        apron = ap.apron if not ap.apron.is_empty else ap.paved
        kinds = Counter(b['kind'] for b in ap.buildings)
        focus = unary_union(terminals).centroid if terminals else None
        if focus is None:
            pts = [(s['x'] + ap.origin[0], s['z'] + ap.origin[1]) for s in ap.stands]
            focus = MultiPoint(pts).centroid if pts else apron.centroid
            club = max(rf.L for rf in ap.rf) < 1000                  # a flying club's strip has a club house
            w, d, h, kind, name = (26.0, 12.0, 6.0, 'office', 'kulüp binası') if club else (46.0 if busy < 3 else 90.0 if busy < 8 else 150.0, 34.0, 11.0, 'terminal', 'terminal binası')
            spot = ground.beside(apron, w, d, 24, lambda c, n: -math.dist(c, (focus.x, focus.y)) + .4 * self.away(ap, c) if self.clear(ap, c, 11) else None)
            if spot:
                hall = self.put(ap, ground, spot, w, d, h, kind, name)
                terminals = [] if club else [hall]
                self.warnings.append('haritada bina yok; kulüp binası kondu' if club else 'terminal haritada yok; genel terminal kondu')
            else:
                self.warnings.append('terminal için boş yer yok')
        near = lambda far: (lambda c, n: -abs(math.dist(c, (focus.x, focus.y)) - far) if self.clear(ap, c, 9) and not self.before(terminals, c) else None)
        if not kinds['fire'] and self.facts['runways'][0]['length'] > 1400:
            spot = ground.beside(apron, 44, 20, 26, near(170))
            if spot:
                self.put(ap, ground, spot, 44, 20, 8, 'fire', 'itfaiye binası')
        if sum(kinds.values()) < 5:
            for w, d, h, kind, name, far in ((36, 18, 8, 'office', 'idare binası', 230), (30, 16, 6, 'service', 'güç merkezi', 280), (42, 34, 12, 'hangar', 'hangar', 330)):
                spot = ground.beside(apron, w, d, 30, near(far))
                if spot:
                    self.put(ap, ground, spot, w, d, h, kind, name)
        return terminals

    # ---------------------------------------------------------------- the invented military side
    def new_apron(self, ap, taxi, ground, w, d, score):
        """A rectangle of concrete beside a taxiway with a short link to it."""
        lines = [ln for ln, wt, r in taxi if ln.length > 60]
        best, top = None, None
        for ln in lines:
            for k in range(int(ln.length // 45) + 1):
                s = min(ln.length - 1, 20 + 45 * k)
                p = np.array(ln.interpolate(s).coords[0])
                u = unit(np.subtract(ln.interpolate(min(ln.length, s + 6)).coords[0], ln.interpolate(max(0, s - 6)).coords[0]))
                for sg in (1, -1):
                    n = np.array([-u[1], u[0]]) * sg
                    c = p + n * (d / 2 + 48)
                    v = score(c, n)
                    if v is None or (top is not None and v <= top) or not ground.fits(slab(c, u, w, d + 10)):
                        continue
                    best, top = (p, c, u, n), v
        return best

    def arrange_base(self, ap_taxi, aprons, ground, terminals, rfs, light):
        """Decides the generic base before the pavement is built: returns (extra taxi lines, extra aprons, plan)."""
        civil = unary_union([t.centroid for t in terminals]) if terminals else None
        far = lambda c: min(900.0, civil.distance(Point(*c))) if civil is not None else 400.0
        strip = lambda c: min(abs(rf.st(*c)[1]) for rf in rfs)
        plan = dict(shelters=[], halls=[], relaxed=False)
        taxi, extra = [], []
        big = not light
        busy = unary_union([rf.poly().buffer(62) for rf in rfs])
        mine = [a for a in aprons if a.area > 9000 and a.difference(busy).area > 7000 and (civil is None or a.distance(civil) > 420)]
        if mine:
            mine.sort(key=lambda a: -min(a.area, 60000) - 20 * far((a.centroid.x, a.centroid.y)))
            plan['line'], plan['more'] = mine[0], mine[1:3]
        else:
            w, d = (330, 95) if big else (190, 80)
            spot = self.new_apron(None, ap_taxi, ground, w, d, lambda c, n: far(c) - abs(strip(c) - 330) if strip(c) > 200 + d / 2 else None)
            small = [a for a in aprons if a.area > 3000]
            if spot is None and small:                             # a strip with its only apron beside the runway
                plan.update(line=max(small, key=lambda a: a.area), relaxed=True)
            elif spot is None:
                self.warnings.append('üs apronu için boş yer yok')
                return taxi, extra, plan
            else:
                p, c, u, n = spot
                plan['line'] = slab(c, u, w, d)
                extra.append(plan['line'])
                taxi.append((LineString([tuple(p), tuple(c - n * (d / 2 - 6))]), 20.0, ''))
                ground.take(plan['line'], 14)
        if self.kind == 'fighter':
            n_has = 8 if big else 4
            w, d = 60 * n_has / 2 + 70, 230
            spot = self.new_apron(None, ap_taxi, ground, w, d, lambda c, n: far(c) + .2 * strip(c) if strip(c) > 180 + d / 2 else None)
            if spot is None:
                self.warnings.append('genel sığınak döngüsü için boş yer yok')
            else:
                p, c, u, n = spot
                loop = c - n * 6
                ends = [loop - u * (w / 2 - 14), loop + u * (w / 2 - 14)]
                foot = p + n * 0
                mid = c - n * (d / 2 - 10)
                taxi += [(LineString([tuple(foot), tuple(mid), tuple(loop)]), 18.0, ''), (LineString([tuple(ends[0]), tuple(ends[1])]), 18.0, '')]
                for k in range(n_has):
                    side = 1 if k % 2 else -1
                    at = loop + u * ((k // 2 - (n_has / 2 - 1) / 2) * 60 + (0 if side > 0 else 22)) + n * side * 58
                    if side < 0 and abs((at - loop) @ u) < 24:
                        continue
                    plan['shelters'].append((at, u, n * side))
                    extra.append(slab(loop + (at - loop) @ u * u + n * side * 24, u, 24, 48))
                ground.take(slab(c, u, w, d), 10)
        line = plan['line']
        for k in range(3 if not light else 2):
            for setback in (26, 60, 100, 140) if plan['relaxed'] else (26,):
                spot = ground.beside(line, 62, 48, setback, lambda c, n: .6 * self.away(self.ap, c) - abs(line.distance(Point(*c)) - 50) if self.clear(self.ap, c, 14) else None)
                if spot:
                    c, u, n = spot
                    plan['halls'].append(spot)
                    extra.append(slab(c - n * (24 + setback / 2 - 1), u, 46, setback + 4))
                    ground.take(slab(c, u, 62, 48))
                    break
        if not plan['halls']:                                      # no ground free beside the apron: on its own far edge
            plan['halls'], plan['line'] = self.halls_on(line, rfs, taxi + ap_taxi)
            if not plan['halls'] and self.use == 'askeri':
                raise RuntimeError('no room for a hangar')
        return taxi, extra, plan

    def halls_on(self, line, rfs, taxi):
        """A row of hangars standing on the concrete along the edge of an apron, and the apron that is left."""
        lanes = prep(unary_union([ln.buffer(w / 2 + 14) for ln, w, r in taxi]))
        best, top = [], None
        for part in polys_of(line):
            pts = np.asarray(part.exterior.simplify(4).coords)
            for a, b in zip(pts[:-1], pts[1:]):
                L = float(np.linalg.norm(b - a))
                if L < 80:
                    continue
                u = unit(b - a)
                n = np.array([-u[1], u[0]])
                if part.contains(Point(*((a + b) / 2 + n * 3))):
                    n = -n
                spots = [(a + u * (L / 2 + 76 * (k - (m - 1) / 2)) - n * 27, u, n) for m in [min(3, int((L + 8) // 76))] for k in range(m)]
                spots = [s for s in spots if part.contains(slab(s[0], u, 62, 48)) and not lanes.intersects(slab(s[0], u, 62, 48))]
                v = (len(spots), min(abs(rf.st(*((a + b) / 2))[1]) for rf in rfs))
                if spots and (top is None or v > top):
                    best, top, rest = spots, v, part.difference(slab((a + b) / 2 - n * 25, u, L + 20, 60))
        return (best, max(polys_of(rest), key=lambda p: p.area)) if best else ([], line)

    def finish_base(self, ap, ground, plan, light):
        line, first = plan.get('line'), len(ap.buildings)
        for k, (at, u, out) in enumerate(plan['shelters']):
            self.put(ap, ground, (at, u, out), 22.0, 38.0, 9.5, 'has', 'sığınak (HAS)', rect=True, num=k + 1)
            nose = at - out * (38 / 2 - 9)
            ap.stands.append(dict(x=round(nose[0] - ap.origin[0], 2), z=round(nose[1] - ap.origin[1], 2), h=round(heading(-out), 1),
                                  cls='fighter_has', occ=self.rng.random() < .55, ref=f'HAS{k + 1}', jb=False, model='f16'))
        if line is None:
            return
        self.flight_line(ap, line, light, 32.0 if plan['relaxed'] else None)
        for other in plan.get('more', ()):                           # taxiways leave little room on some aprons
            if sum(s['cls'] != 'fighter_has' and not s['ref'] for s in ap.stands) < (4 if light else 9):
                self.flight_line(ap, other, True)
        away = lambda want: (lambda c, n: .6 * self.away(ap, c) - abs(line.distance(Point(*c)) - want) if self.clear(ap, c, 14) else None)
        for k, spot in enumerate(plan['halls']):
            self.put(ap, ground, spot, 62.0, 48.0, 17.0, 'hangar_mil', 'bakım hangarı', rect=True, num=k + 1)
        first = len(ap.buildings)
        rows = [(58, 24, 10, 'ops', 'harekât binası'), (46, 24, 8, 'fire_mil', 'itfaiye'), (66, 22, 12, 'hq', 'karargâh'), (76, 16, 12, 'barracks', 'koğuş'),
                (76, 16, 12, 'barracks', 'koğuş'), (70, 28, 10, 'warehouse_mil', 'depo'), (50, 20, 8, 'office_mil', 'hizmet binası')]
        rows = rows[:4] if light else rows[:self.rng.choice((5, 6, 7))]
        self.rng.shuffle(rows)                                     # (no two bases alike)
        group = [s[0] for s in plan['halls'][:2]]                   # (they stand together, near the hangars)
        close = lambda want: (lambda c, n: None if (v := away(want)(c, n)) is None else v - (1.2 * float(np.linalg.norm(c - np.mean(group, axis=0))) if group else 0))
        def off(c, n, w, d):
            v = close(110)(c, n)
            return v if v is not None and ap.paved.distance(slab(c, np.array([-n[1], n[0]]), w, d)) > 18 else None
        for w, d, h, kind, name in rows:
            spot = ground.beside(line.buffer(80 if kind in ('ops', 'fire_mil') else 150, join_style='mitre'), w, d, 4, lambda c, n: off(c, n, w, d), step=20)
            if spot:
                group.append(spot[0])
                self.put(ap, ground, spot, float(w), float(d), float(h), kind, name, rect=True)
        spot = ground.beside(line.buffer(190, join_style='mitre'), 60, 32, 4, close(230), step=20)
        if spot:
            c, u, n = spot
            for k in (-1, 0, 1):
                q = c + u * 20 * k
                ap.add_building(Point(*q).buffer(7.5, 20), 9.0, 'fuel_tank', name='yakıt tankı', extra=dict(circle=[round(q[0] - ap.origin[0], 2), round(q[1] - ap.origin[1], 2), 7.5]))
            ground.take(slab(c, u, 60, 32))
        self.base_roads(ap, ground, line, first)

    def base_roads(self, ap, ground, line, first):
        """A service road between the two rows of invented buildings, a spur to each of them and a small car park."""
        solid = self.solids(ap)
        mine = [p for p in (Polygon(b['poly']).buffer(0) for b in ap.buildings[first:] if len(b['poly']) > 2)]
        if not mine:
            return
        from shapely import affinity
        mine = [affinity.translate(p, *ap.origin) for p in mine]
        shut = unary_union([ap.paved.buffer(9), solid.buffer(3), self.foreign.buffer(12), self.city.buffer(4)] + [rf.rect(-300, rf.L + 300, -rf.w / 2 - 60, rf.w / 2 + 60) for rf in ap.rf])
        ring = LineString(line.buffer(130, join_style='mitre').exterior.coords).intersection(unary_union(mine).convex_hull.buffer(40))
        yard = unary_union(mine)                                   # (no piece of road left alone on the far side of a taxiway)
        runs = [r for r in lines_of(ring.difference(shut)) if r.length > 40 and r.distance(yard) < 60]
        if not runs:
            return
        spurs, whole = [], unary_union(runs)
        for p in mine:
            a, b = nearest_points(p, whole)
            way = LineString([a, b])
            if 1 < way.length < 75 and not way.buffer(2).intersects(unary_union([q for q in mine if q is not p] + [ap.paved])):
                spurs.append(way.buffer(2.6, cap_style='square'))
        self.more_roads = [r.buffer(3.5, cap_style='flat', join_style='round') for r in runs] + spurs
        gates = []                                                 # and the way out, to the nearest edge of the field
        for k in range(int(whole.length // 20) + 1):
            p = whole.interpolate(20 * k)
            q = nearest_points(ground.inside.exterior if ground.inside.geom_type == 'Polygon' else ground.inside.boundary, p)[0]
            way = LineString([p, q])
            if 20 < way.length < 700 and not way.buffer(4).intersects(shut):
                gates.append(way)
        if gates:
            self.more_roads.append(min(gates, key=lambda w: w.length).buffer(3, cap_style='flat'))
        for r in self.more_roads:
            ground.take(r, .1)
        spot = ground.beside(whole.buffer(3.5, cap_style='flat'), 44, 17, .3, lambda c, n: -unary_union(mine).centroid.distance(Point(*c)), step=8)
        if spot:
            self.more_lots.append(slab(spot[0] - spot[2] * .5, spot[1], 44, 17))
            ground.take(self.more_lots[-1])

    @staticmethod
    def solids(ap):
        from shapely import affinity
        solid = unary_union([Polygon(b['poly']).buffer(0) for b in ap.buildings if len(b['poly']) > 2] or [Polygon()])
        return affinity.translate(solid.buffer(0), *ap.origin)

    def kept(self, ap):
        """Pavement that stays empty for a tanker taxiing to its stand."""
        if self.icao not in KEPT:
            return Polygon()
        ident, way = KEPT[self.icao]
        record = next(a for a in B.RUNWAYS['airports'] if a['icao'] == self.icao)
        ref = next(r for r in record['runways'] if ident in [e['ident'] for e in r['ends']])
        a, b = (np.array([e['x'], e['z']]) for e in sorted(ref['ends'], key=lambda e: e['ident'] != ident))
        d, m = unit(b - a), (a + b) / 2
        return LineString([tuple(m + d * s + np.array([-d[1], d[0]]) * o) for s, o in way]).buffer(26)

    def flight_line(self, ap, line, light, off_runway=None):
        """Parked aircraft in one or two rows on the base's apron, clear of the taxi lines."""
        rect = line.minimum_rotated_rectangle
        ring = np.asarray(rect.exterior.coords)[:4]
        a, b = ring[1] - ring[0], ring[2] - ring[1]
        u = unit(a if np.linalg.norm(a) > np.linalg.norm(b) else b)
        n = np.array([-u[1], u[0]])
        c = np.array(rect.centroid.coords[0])
        near = min(ap.rf, key=lambda rf: abs(rf.st(*c)[1]))
        side = rf_side(near, c)
        if n @ side < 0:
            n = -n                                                   # n points away from the runway: noses towards it
        half = max(np.linalg.norm(a), np.linalg.norm(b)) / 2
        cls, gap, need, share = {'fighter': ('fighter', 27, 14, .55), 'heli': ('heli', 34, 17, .5), 'transport': ('transport', 56, 30, .75),
                                 'trainer': ('trainer', 22, 11, .5)}[self.kind]
        lanes = prep(unary_union([p.buffer(need) for p, w, r in ap.twy_cl] + [self.kept(ap).buffer(need)]))
        inner = prep(line.buffer(-need * .8))
        depth, limit = min(np.linalg.norm(a), np.linalg.norm(b)), 8 if light else 16
        taken = [np.array([s['x'], s['z']]) + ap.origin for s in ap.stands]
        off_runway = off_runway or (62.0 if depth > 60 else 45.0)

        def row(t):
            out = []
            for j in range(int(2 * half // gap) + 1):
                p = c + u * (-half + (j + .5) * gap) + n * t
                if inner.contains(Point(*p)) and not lanes.contains(Point(*p)) and all(np.linalg.norm(q - p) > gap * .95 for q in taken) \
                        and min(abs(rf.st(*p)[1]) - rf.w / 2 for rf in ap.rf) > off_runway:
                    out.append(p)
            return out
        rows = sorted(((len(r), t, r) for t in np.arange(-depth / 2, depth / 2, 4.0) for r in [row(t)] if r), key=lambda r: (-r[0], -r[1]))
        chosen = []
        for count, t, r in rows:
            if len(chosen) < limit and all(abs(t - q) > gap * 1.9 for q in {q for q, p in chosen}):
                spare = limit - len(chosen)
                first = max(0, (count - spare) // 2)
                chosen += [(t, p) for p in r[first:first + spare]]
        here = set(self.rng.sample(range(len(chosen)), max(1, round(share * len(chosen))))) if chosen else set()
        for k, (t, p) in enumerate(chosen):
            ap.stands.append(dict(x=round(p[0] - ap.origin[0], 2), z=round(p[1] - ap.origin[1], 2), h=round(heading(-n), 1), cls=cls,
                                  occ=k in here, ref='', jb=False, **({'model': 'f16'} if cls == 'fighter' else {})))
            ap.mark(LineString([tuple(p + n * 12), tuple(p - n * 2)]).buffer(.15, cap_style='flat').intersection(ap.paved), YELLOW)
        for s in (-.5, 0, .5):
            m = c + u * half * 1.6 * s + n * (min(np.linalg.norm(a), np.linalg.norm(b)) / 2 - 3)
            if line.contains(Point(*m)) and not self.kept(ap).contains(Point(*m)):
                self.mast(ap, m)

    # ---------------------------------------------------------------- landside and the rest
    def mast(self, ap, m):
        x, z = round(m[0] - ap.origin[0], 2), round(m[1] - ap.origin[1], 2)
        ap.props.append(dict(t='floodlight', x=x, z=z, h=0))
        ap.light(m[0], m[1], 25.0, B.L_FLOOD)
        ap.light(m[0], m[1], 26.4, B.L_OBS)
        ap.floods.append([x, z, 25.0])

    def landside(self, ap, ground, terminals, boundary):
        """Car parks and access roads next to the terminal, and those of the invented base."""
        lots, roads, solid = [], [], self.solids(ap)
        steep = [Point(q) for q in STEEP.get(self.icao, ())]          # (airfields-ground.mjs --steep)
        if terminals:
            term = unary_union(terminals)
            reach = term.buffer(420)
            lots = [g for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('amenity') == 'parking' and t.get('parking', 'surface') == 'surface' and 'building' not in t)
                    if reach.intersects(g) and g.area > 250 and not any(g.contains(q) for q in steep)]
            around = unary_union([term.buffer(170)] + [g.buffer(45) for g in lots] + ([boundary.buffer(25)] if boundary is not None else []))
            reach = reach.intersection(around).difference(unary_union([rf.rect(-300, rf.L + 300, -rf.w / 2 - 40, rf.w / 2 + 40) for rf in ap.rf]))
            width = {'motorway': 11, 'trunk': 11, 'primary': 9, 'secondary': 8, 'tertiary': 7.5, 'unclassified': 6.5, 'service': 6}
            mapped = []
            for ln, t, i in osm.lines(self.el, lambda t: 'highway' in t):
                if t.get('tunnel') or t.get('surface') in UNPAVED or t['highway'] not in width and t['highway'][-5:] != '_link':
                    continue
                w = width.get(t['highway'].replace('_link', ''), 6)
                mapped.append((ln, w))
                if reach.intersects(ln):
                    roads.append(ln.intersection(reach).buffer(w / 2, cap_style='flat', join_style='round'))
            roads = [r for r in roads if not r.is_empty]
            busy = unary_union(roads + [ap.paved]).buffer(1)
            for hall in terminals:
                deck = any(b['kind'] == 'garage' and hall.distance(Point(b['poly'][0][0] + ap.origin[0], b['poly'][0][1] + ap.origin[1])) < 260 for b in ap.buildings if b['poly'])
                enough = 24 if deck else min(160, max(24, hall.area / 100))
                if len(self.bays([g for g in lots if g.distance(hall) < 200], busy)) >= enough or any(h.distance(hall) < 60 and h.area > hall.area for h in terminals):
                    continue
                room = Ground(ground.inside, [ap.paved.buffer(12), solid.buffer(5), self.foreign.buffer(30), unary_union(roads).buffer(2)] + lots)
                sizes = [(130, 64)] * (hall.area > 8000) + [(84, 48), (62, 34), (62, 17), (44, 34), (44, 17), (34, 17)]
                wall = prep(unary_union([ap.paved.buffer(12), solid.buffer(4)] + [rf.rect(-200, rf.L + 200, -rf.w / 2 - 60, rf.w / 2 + 60) for rf in ap.rf]))
                ways = [ln for ln, w in mapped]
                near_way = STRtree(ways) if ways else None

                def land(q, n):
                    """Behind the terminal as seen from the runway, and with a free way to a road."""
                    if near_way is None or self.away(ap, q) < 150 or any(math.dist(q, s.coords[0]) < 55 for s in steep):
                        return None
                    a, b = Point(*q), ways[int(near_way.nearest(Point(*q)))]
                    way = LineString(nearest_points(a, b))
                    return self.away(ap, q) - .5 * way.length if way.length < 500 and not wall.intersects(way) else None
                spot = next((s + size for size in sizes[2 * bool(hall.area < 900):] for back in (18, 40, 70, 110, 160)
                             for s in [room.beside(hall, *size, back, land, step=8)] if s), None)
                if spot:
                    lots.append(slab(spot[0], spot[1], *spot[3:]))
                    roads += self.access(ap, hall, lots[-1:], [], mapped, solid)
                    ground.take(lots[-1])
                    self.warnings.append('otopark haritada yok; genel otopark kondu')
                roads += self.access(ap, hall, lots, roads, mapped, solid)
        self.lots = lots + self.more_lots
        roads += self.more_roads
        area = unary_union(self.lots + roads).difference(unary_union([ap.paved.buffer(2), solid.buffer(.5)]))
        self.streets = unary_union([p for p in polys_of(area) if p.area > 350])
        add_draped(ap.surf['road'], self.streets, cell=40)
        busy = unary_union(roads + [ap.paved]).buffer(1)
        if lots:
            self.park(ap, lots, busy, term, solid, min(360, 50 + 22 * len(ap.stands)), 14)
        if self.more_lots:
            self.park(ap, self.more_lots, busy, unary_union(self.more_lots), solid, 16, 1)

    def access(self, ap, term, lots, roads, mapped, solid):
        """A road of our own to the terminal's car park where the map has none that comes near."""
        near = [g for g in lots if g.distance(term) < 200]
        if not near or any(r.distance(g) < 25 for r in roads for g in near):
            return []
        lot = min(near, key=term.distance)
        shut = unary_union([ap.paved.buffer(12), solid.buffer(4)] + [rf.rect(-200, rf.L + 200, -rf.w / 2 - 60, rf.w / 2 + 60) for rf in ap.rf])
        ways = []
        for ln, w in mapped:
            a, b = nearest_points(lot, ln)
            way = LineString([a, b])
            if 5 < way.length < 1500 and not way.intersects(shut):
                ways.append(way)
        if not ways:
            self.warnings.append('terminale yol yok')
            return []
        way = min(ways, key=lambda w: w.length)
        self.warnings.append('terminal yolu haritada yok; en yakın yola bağlandı')
        a, b = np.array(way.coords[0]), np.array(way.coords[1])
        return [LineString([tuple(a - unit(b - a) * 6), tuple(b)]).buffer(3.5, cap_style='flat')]

    @staticmethod
    def bays(lots, busy):
        """(line beside the bay, centre, direction of the car) of every bay that fits into the car parks."""
        rows = []
        for lot in lots:
            ring = np.asarray(lot.minimum_rotated_rectangle.exterior.coords)[:4]
            along = unit(max(ring[1] - ring[0], ring[2] - ring[1], key=np.linalg.norm))
            across = np.array([-along[1], along[0]])
            parts = [p for p in polys_of(lot.difference(busy)) if p.area > 120]
            for part in parts:                    # the mapped aisles cut a lot into strips: two rows back to back in each
                q = np.asarray(part.exterior.coords)
                a, b = q @ along, q @ across
                L, W, corner = np.ptp(a), np.ptp(b), along * a.min() + across * b.min()
                inner = prep(part.buffer(.3 if len(parts) > 1 else -.4))
                for r in range(int(W // 5)):
                    y = 2.8 + 16.4 * (r // 2) + 5.2 * (r % 2) if len(parts) > 1 else 3 + 8.2 * r + (0 if r % 2 else 3.0)
                    for k in range(int((L - 3) // 2.6)):
                        p = corner + along * (2.6 + 2.6 * k) + across * y
                        if not inner.contains(slab(p, along, 2.6, 5.2)):
                            continue
                        rows.append((LineString([tuple(p - along * 1.3 - across * 2.5), tuple(p - along * 1.3 + across * 2.5)]).buffer(.06, cap_style='flat'), p, across if r % 2 else -across))
        return rows

    def park(self, ap, lots, busy, term, solid, most, lamps):
        """Bays with a believable number of cars, the rows next to `term` first, and light masts between them."""
        rows = self.bays(lots, busy)
        bays, cars = [r[0] for r in rows], [r[1:] for r in rows]
        # the rows nearest to the terminal are the ones that get lines, and the fuller ones
        near = sorted(range(len(bays)), key=lambda k: term.distance(Point(cars[k][0])))[:6000]
        for k in near:
            ap.mark(bays[k], WHITE)
        masts = []
        for lot in sorted(lots, key=term.distance) if self.lit else ():
            x0, z0, x1, z1 = lot.bounds
            n, m = max(1, round((x1 - x0) / 70)), max(1, round((z1 - z0) / 70))
            spots = [(x0 + (x1 - x0) * (i + .5) / n, z0 + (z1 - z0) * (j + .5) / m) for i in range(n) for j in range(m)] if n * m > 1 else [lot.representative_point().coords[0]]
            for q in spots:
                if len(masts) < lamps and lot.area > 500 and lot.contains(Point(q)) and all(math.dist(q, o) > 55 for o in masts) and solid.distance(Point(q)) > 4:
                    masts.append(q)
                    if self.away(ap, q) > 110:
                        self.mast(ap, q)
        near = [k for k in near if all(math.dist(cars[k][0], q) > 3.4 for q in masts)]
        want = min(most, int(len(near) * .45))
        taken = sorted(near, key=lambda k: self.rng.random() * (60 + term.distance(Point(cars[k][0]))))[:want]
        for p, d in (cars[k] for k in taken):
            ap.props.append(dict(t='family_car', x=round(p[0] - ap.origin[0], 2), z=round(p[1] - ap.origin[1], 2), h=round(heading(d), 1)))

    def fence(self, ap, boundary, terminals):
        """Round the field, outside everything an aircraft rolls on; open at roads and buildings and in front of the terminal."""
        airside = unary_union([ap.paved.buffer(24)] + [rf.rect(-80, rf.L + 80, -rf.w / 2 - 48, rf.w / 2 + 48) for rf in ap.rf])
        ring = unary_union([boundary.buffer(-2), airside]) if boundary is not None else ap.paved.buffer(130, quad_segs=2)
        ways = unary_union([ln for ln, t, i in osm.lines(self.el, lambda t: 'highway' in t and t['highway'] not in ('footway', 'path', 'steps', 'cycleway'))] or [LineString()])
        front = [unary_union([t] + [g for g in self.lots if g.distance(t) < 260]).convex_hull.buffer(6) for t in terminals]
        gaps = unary_union([self.solids(ap).buffer(2), ways.intersection(ring.buffer(30)).buffer(6), self.foreign.buffer(24), ap.paved.buffer(18)]
                           + front + [g.buffer(3) for g in self.lots + self.more_roads] + [self.city.buffer(2)])
        if self.lots and self.kind and self.more_lots:
            side = [p for p in polys_of(self.solids(ap)) if p.distance(self.more_lots[0]) < 230]
            ring = unary_union([ring, unary_union(side + self.more_lots).convex_hull.buffer(22)]).buffer(15).buffer(-15)
        rows = []
        for p in polys_of(ring.simplify(3)):
            if p.area > 40000:
                for ln in lines_of(LineString(p.exterior.coords).difference(gaps)):
                    if ln.length > 25:
                        rows.append([[round(x - ap.origin[0], 1), round(z - ap.origin[1], 1)] for x, z in ln.coords])
        ap.lines_extra['fence'] = rows
        ap.lines_extra['fenceLite'] = True

    def lamps(self, ap):
        """Light masts for every apron, just outside its edge and away from taxiways and buildings; one or two at a field without
        published lights."""
        shut = prep(unary_union([self.solids(ap).buffer(4), ap.paved.buffer(3), self.kept(ap)] + [p.buffer(26) for p, w, r in ap.twy_cl]
                                + [rf.rect(-60, rf.L + 60, -rf.w / 2 - 60, rf.w / 2 + 60) for rf in ap.rf]))
        lit = [np.array(f[:2]) + ap.origin for f in ap.floods]
        halls = [np.array(b['obb'][:2]) + ap.origin for b in ap.buildings if 'hangar' in b['kind'] or b['kind'] == 'terminal']
        for p in sorted(polys_of(ap.apron), key=lambda p: -p.area):
            if p.area < 2500:
                continue
            here, near = [q for q in lit if p.distance(Point(*q)) < 14], []
            ring = p.buffer(5).exterior
            for k in range(int(ring.length // 12) + 1):
                m = ring.interpolate(12 * k)
                if not shut.contains(m):
                    near.append(np.array(m.coords[0]))
            near = [q for q in near if self.away(ap, q) > 115] or near      # (25 m masts: well back from the runway where there is room)
            first = np.array(p.centroid.coords[0]) if self.lit or not halls else min(halls, key=lambda q: p.distance(Point(*q)))      # (the only mast: at the hangar)
            want = min(14, max(1, round(p.area / 14000))) if self.lit else 1 if len(lit) < 2 else 0
            while len(here) < want and near:
                best = max(near, key=lambda q: min((np.linalg.norm(q - o) for o in here), default=-np.linalg.norm(q - first)))
                if here and min(np.linalg.norm(best - o) for o in here) < 60:
                    break
                here.append(best)
                lit.append(best)
                self.mast(ap, best)

    # metres forward of the nose wheel, half length and half width of the parts of a parked aircraft (AC in src/world-sf/airports_props.js)
    BODY = dict(narrow=((-13.7, 18.8, 2.0), (-13.0, 3.6, 17.9)), wide=((-24.6, 31.4, 3.0), (-22.0, 6.0, 30.0)), fighter=((-2.5, 7.6, 4.8),), heli=((-2.2, 9.9, 8.2),),
                ga=((-2.6, 3.7, .6), (-1.3, .8, 5.5)), trainer=((-2.9, 4.9, .7), (-2.4, 1.1, 5.2)), transport=((-9.5, 14.9, 2.3), (-7.8, 2.4, 20.1)))
    BODY.update(remote=BODY['narrow'], small=BODY['narrow'], cargo_wide=BODY['wide'], fighter_has=BODY['fighter'])

    def body(self, ap, s, grow=.5):
        h, c = math.radians(s['h']), np.array([s['x'], s['z']]) + ap.origin
        ahead, right = np.array([math.sin(h), -math.cos(h)]), np.array([math.cos(h), math.sin(h)])
        return [slab(c + ahead * at, right, 2 * (half + grow), 2 * (long + grow)) for at, long, half in self.BODY[s['cls']]]

    def settle(self, ap, gates=True):
        """No parked aircraft in another one, in a building, a mast or the bridge of the next gate, across a taxiway or off the
        pavement. One that has to go takes a free stand where it fits (`gates`: also one with a bridge)."""
        before = {(s['x'], s['z']): (s['occ'], s['cls']) for s in ap.stands}
        walls = prep(unary_union([self.solids(ap)] + [Point(f[0] + ap.origin[0], f[1] + ap.origin[1]).buffer(1) for f in ap.floods]))
        paved, lanes, kept = ap.paved.buffer(2), [p for p, w, r in ap.twy_cl], self.kept(ap)
        tree = STRtree(lanes) if lanes else None
        joints = Counter((round(c[0]), round(c[1])) for p in lanes for c in {p.coords[0], p.coords[-1]})
        bridges = [(tuple(j['sp'] or ()), LineString([(x + ap.origin[0], z + ap.origin[1]) for x, z in j['c']]).buffer(1.6)) for j in ap.jetbridges if len(j['c']) > 1]
        placed, span = [], dict(narrow=18, remote=18, wide=31, transport=20)

        def room(s):
            return all(math.dist((s['x'], s['z']), (q['x'], q['z'])) >= span.get(s['cls'], 0) + span.get(q['cls'], 0) for q in ap.stands if q['occ'])

        def fits(s):
            parts = self.body(ap, s)
            whole = unary_union(parts)
            if s['cls'] != 'fighter_has':
                stop = Point(s['x'] + ap.origin[0], s['z'] + ap.origin[1])
                if walls.intersects(whole) or kept.intersects(whole) or whole.difference(paved).area > .04 * whole.area:
                    return False
                over = 0
                for k in tree.query(whole, predicate='intersects') if tree else ():
                    dead = [c for c in (lanes[k].coords[0], lanes[k].coords[-1]) if joints[round(c[0]), round(c[1])] < 2]
                    if all(stop.distance(Point(c)) > 25 for c in dead):      # (not its own way in)
                        over += lanes[k].intersection(whole).length
                if over > 2:
                    return False
                if any(sp != (s['x'], s['z']) and b.intersects(whole) for sp, b in bridges):
                    return False
            if any(whole.intersects(q) for q in placed):
                return False
            placed.append(whole)
            return True

        # a small field is never full: half of its airliner stands at most, one aircraft beside a short runway
        big = [s for s in ap.stands if s['cls'] in ('narrow', 'wide', 'remote', 'small')]
        if gates and len(big) <= 9:
            most = 1 if max(rf.L for rf in ap.rf) < 2100 else max(1, round(len(big) / 2))
            for s in sorted((s for s in big if s['occ']), key=lambda s: not s['jb'])[most:]:
                s['occ'] = False
        first = sorted((s for s in ap.stands if s['occ']), key=lambda s: (not s['jb'], s['cls'] != 'wide'))
        lost = [s for s in first if not fits(s)]
        for s in lost:
            s['occ'] = False
        spare = [s for s in ap.stands if not s['occ'] and s not in lost and (gates or not s['jb'])]
        self.rng.shuffle(spare)
        found = 0
        for s in spare:
            if found < len(lost) and room(s) and fits(s):
                s['occ'], found = True, found + 1
        self.moved = [len(lost), found]
        if lost and not any(s['occ'] for s in ap.stands):            # an apron too small for an airliner: a light aircraft
            for s in ap.stands:
                s['cls'] = 'ga'
                if fits(s):
                    s['occ'] = True
                    break
        at, docked = {(s['x'], s['z']): s for s in ap.stands}, set()
        for j in ap.jetbridges:
            s = at.get(tuple(j['sp'] or ()))
            if s and before[tuple(j['sp'])] != (s['occ'], s['cls']):
                used = s['occ'] and (s['cls'] == 'wide' or tuple(j['sp']) not in docked)       # (a second bridge only for a wide-body)
                j['occ'], j['wide'] = bool(used), s['cls'] == 'wide'
                docked |= {tuple(j['sp'])} if used else set()

    def windsocks(self, ap):
        for rf in ap.rf[:2]:
            for which in (0, 1):
                ef = EndFrame(rf, which)
                for sg in (-1, 1):
                    x, z = ef.P(300, sg * (rf.w / 2 + (60 if rf.w > 25 else 25)))
                    if not ap.paved.buffer(6).contains(Point(x, z)):
                        ap.props.append(dict(t='windsock', x=round(x - ap.origin[0], 2), z=round(z - ap.origin[1], 2), h=0))
                        if self.lit:
                            ap.light(x, z, 6.5, B.L_OBS)
                        break

    def pads(self, ap):
        """What must lie on even ground, from the field's centre: outlines of aprons, halls and car parks, and the taxiways
        between them. airfields-ground.mjs gives each its height, the terrain bake levels it (tools/geo/tr/rasters.py)."""
        cx, cz = ap.apt['center']['x'], ap.apt['center']['z']
        halls = [Polygon([(x + ap.origin[0], z + ap.origin[1]) for x, z in b['poly']]).buffer(0) for b in ap.buildings
                 if b['kind'] in ('terminal', 'pier', 'hangar', 'hangar_mil', 'cargo') and len(b['poly']) > 2]
        strips = unary_union([rf.rect(-60, rf.L + 60, -rf.w / 2 - 50, rf.w / 2 + 50) for rf in ap.rf])
        aprons = unary_union([p.buffer(22) for p in polys_of(ap.apron) if p.area > 900] + [h.buffer(12) for h in halls if h.area > 500])
        lots = unary_union([p.buffer(10) for p in self.lots if p.area > 900] or [Polygon()]).difference(aprons.buffer(8))
        out, lines = [], []
        for area in (aprons.buffer(14).buffer(-14).difference(strips), lots.difference(strips)):
            for p in polys_of(area.buffer(-3).buffer(3)):
                p = Polygon(p.exterior).simplify(3)
                if p.area > 1500 and p.geom_type == 'Polygon':
                    out.append([[round(x - cx, 1), round(z - cz, 1)] for x, z in p.exterior.coords[:-1]])
        level = unary_union([strips] + [Polygon(p).buffer(12) for p in ([(x + cx, z + cz) for x, z in q] for q in out)])
        for part, w, ref in ap.twy_cl:
            for ln in lines_of(part.difference(level)):
                if ln.length > 30:
                    n = math.ceil(ln.length / 40)
                    pts = [ln.interpolate(k / n, normalized=True) for k in range(n + 1)]
                    lines.append(dict(w=round(w, 1), pts=[[round(p.x - cx, 1), round(p.y - cz, 1)] for p in pts]))
        return dict(planes=out, lines=lines)

    # ---------------------------------------------------------------- everything in order
    def build(self):
        ends = self.ends()
        self.lit = any(c['lit'] for c in ends.values())
        kinds = {r['id']: 'concrete' if r['surface'] == 'concrete' else 'asphalt' for r in self.facts['runways']}
        main = max(self.facts['runways'], key=lambda r: r['length'])['id']
        self.surface = {'runway': kinds[main]}
        other = {r: 'runway2' for r, k in kinds.items() if k != kinds[main]}
        if other:
            self.surface['runway2'] = 'asphalt' if kinds[main] == 'concrete' else 'concrete'
        self.cfg = cfg = dict(runway_layer=other, line_gaps=True, ends=ends, leading_zero=True, marking='P' if any(c['marking'] == 'P' for c in ends.values()) else 'NP',
                              taxi_lights=self.lit, taxi_cl_lights=any(c['cl'] for c in ends.values()), wide_min=WIDE.get(self.icao, 1e9), radius=3000)
        if self.kind == 'fighter':
            main = self.facts['runways'][0]
            for e in main['ends']:
                ends[e['ident']]['cables'] = [457.0 + ends[e['ident']].get('disp', 0)]
        if not self.city.is_empty:
            cfg['city'] = self.city
        ap = self.ap = B.Airport(self.icao, cfg)
        ap.build_runways(self.overruns(ap.rf))
        rfs = ap.rf
        boundary = self.outline(rfs)
        spine = unary_union([rf.poly() for rf in rfs])
        taxi = self.taxiways(rfs)
        aprons = [g for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('aeroway') == 'apron' and t.get('surface') not in UNPAVED) if g.distance(spine) < 2500]
        terminals = [g for g, t, i, ty in osm.polygons(self.el, lambda t: (t.get('aeroway') == 'terminal' or t.get('building') == 'terminal') and t.get('building') != 'construction' and not of_army(t))
                     if g.distance(spine) < 1600]                        # (Tokat's closed old airport is 2 km from the new one)
        if self.use == 'askeri':
            terminals = []                                       # whatever is mapped as one stands on a base
        hangars = [] if self.kind or self.icao in SHELTERS else [
            g.buffer(45) for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('aeroway') == 'hangar' or t.get('building') in ('hangar', 'transportation'))]
        if self.kind or self.icao in SHELTERS:
            near = unary_union(terminals).buffer(330) if terminals else Polygon()
            aprons = [a for a in aprons if a.area > 7000 or near.intersects(a)]
        before = sum(ln.length for ln, w, r in taxi)
        if taxi:
            base = self.kind is not None or self.icao in SHELTERS
            taxi = self.prune(taxi, rfs, unary_union([a.buffer(12) for a in aprons] + hangars), 700 if base else 420, base)
        self.dropped = round(before - sum(ln.length for ln, w, r in taxi))
        rough = unary_union([spine] + aprons + [ln.buffer(w / 2) for ln, w, r in taxi])
        points = self.stand_points(rough, terminals)
        taxi, aprons = self.attached(taxi, aprons, spine, points)
        paved = unary_union([spine] + aprons + [ln.buffer(w / 2) for ln, w, r in taxi])
        rows = self.stands(points, paved, terminals, taxi)
        more = self.apron_for(rows, paved)
        if more is not None:
            aprons.append(more)
            taxi, aprons = self.attached(taxi, aprons, spine, points)
            gone = unary_union(self.lost)
            rows = [r for r in rows if not gone.contains(Point(r[0].coords[-1]))]
        # free ground: inside the field, off the pavement, off mapped buildings, roads, rails and water
        inside = (boundary if boundary is not None else paved.buffer(420)).buffer(-8)
        if self.use == 'askeri':
            inside = unary_union([inside, paved.buffer(240)])     # (some outlines run along the edge of the pavement)
        obstacles = [paved.buffer(9), self.foreign.buffer(30)] + [rf.rect(-420, rf.L + 420, -rf.w / 2 - 75, rf.w / 2 + 75) for rf in rfs]
        civil = self.civil_ground(terminals, aprons) if self.kind else None
        for g, t, i, ty in osm.polygons(self.el, lambda t: 'building' in t or t.get('natural') == 'water' or t.get('amenity') == 'parking'):
            if civil is None or t.get('natural') == 'water' or civil.contains(g.representative_point()):
                obstacles.append(g.buffer(5))
        for ln, t, i in osm.lines(self.el, lambda t: 'highway' in t or 'railway' in t):
            if inside.intersects(ln) and (civil is None or civil.intersects(ln) or t.get('highway') not in ('service', None)):
                obstacles.append(ln.buffer(7))
        obstacles += [p.buffer(6) for p in polys_of(self.city)]
        ground = Ground(inside, obstacles)
        light = self.use == 'ortak' or self.facts['runways'][0]['length'] < 2000
        plan = None
        if self.kind:
            extra_taxi, extra_aprons, plan = self.arrange_base(taxi, aprons, ground, terminals, rfs, light)
            taxi += extra_taxi
            aprons += extra_aprons
        ap.build_ground(taxi, aprons)
        self.holds(ap)
        jets = list(osm.lines(self.el, lambda t: t.get('aeroway') == 'jet_bridge'))
        n = len(rows)
        ap.build_stands(rows, jets, terminals, occupancy=.5 if n <= 12 else .55 if n < 60 else .6)
        parked = [s for s in ap.stands if s['occ']]
        if len(parked) < min(2, n / 3):                          # small fields: never an empty apron by the luck of the draw
            for s in self.rng.sample([s for s in ap.stands if not s['occ']], max(1, round(n / 4)) - len(parked)):
                s['occ'] = True
        for s in ap.stands:
            if s['cls'] == 'small':
                if s['jb']:                                        # gates with several stop lines: no club aircraft at a bridge
                    s['cls'] = 'narrow'
                else:
                    s['cls'], s['occ'] = 'ga', self.rng.random() < .5
        if self.use != 'askeri' and max(rf.L for rf in ap.rf) < 1700:       # flying schools and clubs: no airliner gets in
            for s in ap.stands:
                if s['cls'] != 'ga':
                    s['cls'], s['occ'] = 'ga', self.rng.random() < .65
        if self.icao in QUIET:
            for s in ap.stands:
                if s['cls'] != 'ga' and self.rng.random() < .8:
                    s['cls'], s['occ'] = 'ga', self.rng.random() < .35
        for s in ap.stands:                                       # a charted stand the map has no pavement for stays empty
            if not s['cls'].endswith('_has') and not ap.paved.buffer(1).contains(Point(s['x'] + ap.origin[0], s['z'] + ap.origin[1])):
                s['occ'] = False
        zone = unary_union([ap.paved.buffer(60), (boundary if boundary is not None else ap.paved.buffer(200)).intersection(ap.paved.buffer(700))]
                           + [t.buffer(260) for t in terminals])
        self.buildings(ap, zone, terminals)
        busy = len(ap.stands)
        if self.use != 'askeri':
            terminals = self.missing_civil(ap, ground, terminals, busy)
        if self.kind:
            self.finish_base(ap, ground, plan, light)
        self.tower(ap, ground, terminals, busy, plan)
        self.landside(ap, ground, terminals, boundary)
        self.fence(ap, boundary, terminals)
        self.windsocks(ap)
        self.lamps(ap)
        self.settle(ap)
        ap.signs = [s for s in ap.signs if not ap.paved.contains(Point(s['x'] + ap.origin[0], s['z'] + ap.origin[1]))]
        ap.lines_extra['gridRot'] = B.grid_rot(ap)
        ap.lines_extra['surface'] = dict(self.surface, taxiway=self.surface['runway'] if self.facts['use'] == 'askeri' else 'asphalt')
        if self.kind:
            ap.lines_extra['genericBase'] = True
        ap.structures_zone = zone if not self.kind else unary_union([zone, ap.paved.buffer(120)])
        reach = max(math.dist(ap.origin, c) for g in polys_of(ap.paved) for c in g.exterior.coords)
        cfg['radius'] = int(math.ceil(reach / 100) * 100)
        ap.export()
        return self.report(ap, terminals)

    def surroundings(self, ap):
        """Roads, car parks, apron lights and the places of the parked aircraft for a field with its own recipe (airfields.py)."""
        self.ap, self.lit = ap, True
        spine, boundary = unary_union([rf.poly() for rf in ap.rf]), self.outline(ap.rf)
        terminals = [g for g, t, i, ty in osm.polygons(self.el, lambda t: t.get('aeroway') == 'terminal') if g.distance(spine) < 1600]
        ground = Ground((boundary if boundary is not None else ap.paved.buffer(420)).buffer(-8), [ap.paved.buffer(9), self.solids(ap).buffer(5)])
        self.landside(ap, ground, terminals, boundary)
        self.lamps(ap)
        self.settle(ap, gates=False)                               # (the bridges are part of the model)

    def reserved(self, ap):
        """Where the city and the forests keep out: the airside, every building and every road of the field."""
        zone = unary_union([ap.structures_zone, self.solids(ap).buffer(8, join_style='mitre'), self.streets.buffer(5)])
        return dict(osmIds=standing(self.el, zone, ap.exclude_ids), zones=[[[round(x, 1), round(z, 1)] for x, z in p.exterior.coords] for p in polys_of(zone.simplify(1.5))])

    def report(self, ap, terminals):
        off = []
        for s in ap.stands:
            if not ap.paved.buffer(3).contains(Point(s['x'] + ap.origin[0], s['z'] + ap.origin[1])):
                off.append(s['ref'] or '?')
        if off:
            self.warnings.append(f'kaplama dışında park yeri: {", ".join(off[:8])}')
        joined = ap.paved.buffer(1)
        pieces = [p for p in polys_of(joined) if p.area > 2500]
        if len(pieces) > 1:
            self.warnings.append(f'kaplama {len(pieces)} ayrı parça ({", ".join(str(round(p.area)) for p in sorted(pieces, key=lambda p: -p.area)[1:5])} m²)')
        if not ap.twy_cl:
            self.warnings.append('taksi yolu yok')
        base, pads = ASSETS / self.icao.lower(), self.pads(ap)
        row = dict(icao=self.icao, name=self.facts['name'], use=self.use, runways=len(ap.rf), taxiKm=round(sum(p.length for p, w, r in ap.twy_cl) / 1000, 1),
                   apronM2=round(ap.apron.area), stands=len(ap.stands), dropped=self.dropped, linked=self.linked, parked=sum(s['occ'] for s in ap.stands), moved=self.moved, jetbridges=len(ap.jetbridges),
                   buildings=dict(Counter(b['kind'] for b in ap.buildings)), cars=sum(p['t'] == 'family_car' for p in ap.props), lights=len(ap.lights),
                   floods=len(ap.floods), signs=len(ap.signs), bin=base.with_suffix('.bin').stat().st_size, pads=[len(pads['planes']), len(pads['lines'])], warnings=self.warnings)
        zones = self.reserved(ap)
        (ASSETS / '_cache').mkdir(exist_ok=True)
        (ASSETS / '_cache' / f'{self.icao.lower()}.report.json').write_text(json.dumps(dict(row, pads=pads, exclusions=zones, lots=[[[round(x, 1), round(z, 1)] for x, z in p.exterior.coords[:-1]] for g in self.lots for p in polys_of(g)]), ensure_ascii=False), encoding='utf8')
        return row


def standing(el, zone, ids):
    """What the city leaves out: those of the mapped buildings that stand on the field, not every house of the quarter round it."""
    on, ids = zone.buffer(5), set(ids)
    return sorted({key for g, t, i, ty in osm.polygons(el, lambda t: 'building' in t or 'aeroway' in t)
                   if (key := f'{ty[0]}{i}') in ids and on.intersects(g)})


def rf_side(rf, c):
    """Unit vector from a runway's centreline towards the point c."""
    s, t = rf.st(*c)
    return rf.n * (1 if t > 0 else -1)


def B_local(lon, lat):
    from geo import lonlat_to_local
    return lonlat_to_local(lon, lat)


def one(icao):
    try:
        return Field(icao).build()
    except Exception as e:  # noqa: BLE001 (a pool worker: the name of the field belongs with the error)
        import traceback
        return dict(icao=icao, error=f'{type(e).__name__}: {e}', trace=traceback.format_exc())


def index():
    """manifest.json (which fields have a layout) and exclusions.json (where the city and the forests keep out)."""
    old = json.loads((ASSETS / 'manifest.json').read_text(encoding='utf8'))
    excluded = json.loads((ASSETS / 'exclusions.json').read_text(encoding='utf8'))['airports']
    old['airports'], old['buildings'] = [], {}
    old['propsExtra'] = 'assets/tr/airports/props.glb'            # light aircraft, trainers, transports (build_props_tr.py)
    for a in B.RUNWAYS['airports']:
        key = a['icao'].lower()
        report = ASSETS / '_cache' / f'{key}.report.json'
        if a['icao'] in BY_HAND or (ASSETS / f'{key}.json').exists():
            old['airports'].append(key)
            if a['icao'] in BY_HAND or (ASSETS / f'{key}_buildings.glb').exists():
                old['buildings'][key] = f'{key}_buildings.glb'
        if report.exists():
            excluded[a['icao']] = json.loads(report.read_text(encoding='utf8'))['exclusions']
    for name, value in (('manifest.json', old), ('exclusions.json', dict(airports=excluded))):
        (ASSETS / f'{name}.new').write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
        (ASSETS / f'{name}.new').replace(ASSETS / name)
    print(len(old['airports']), 'fields in the manifest,', len(old['buildings']), 'with buildings')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('icao', nargs='*')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--jobs', type=int, default=4)
    ap.add_argument('--index', action='store_true')
    args = ap.parse_args()
    if args.index:
        return index()
    names = [k for k in FACTS if k not in BY_HAND] if args.all else [k.upper() for k in args.icao]
    sys.stdout.flush()
    with ProcessPoolExecutor(min(args.jobs, len(names))) as pool:
        for row in pool.map(one, names):
            if 'error' in row:
                print(row['icao'], row['trace'], flush=True)
            else:
                print(row['icao'], json.dumps({k: v for k, v in row.items() if k != 'icao'}, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
