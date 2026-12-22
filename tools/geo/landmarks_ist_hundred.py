"""Outlines and ground of the well known buildings of İstanbul that had no model (docs/map/istanbul-denetim.md).

Reads the footprints by OSM id from the Geofabrik extract (.cache/osm/istanbul.osm.pbf, see landmarks_ist_pbf.py) and the
ground from the game's own terrain (terrain_hz_sampler.HzDem). Writes
  blender/landmarks_ist/layout_hundred.json      per site: origin, outlines in the model frame (+X east, +Y north), ground
                                                 min / median / 98th percentile / max per outline (m MSL)
  data/ist/landmarks-exclude-hundred.json        zones where the generic city buildings are dropped (city_patch_ist.py)
Blender: blender/landmarks_ist/hundred.py (heights, colours and their sources are there).
The extract is not in the repository: a later one may move outlines slightly; the layout file that was used is committed.
Usage: SERVE_BASE=http://localhost:<dev server>/ .cache/venv/bin/python tools/geo/landmarks_ist_hundred.py [--read]
       (--read: read the extract again, about a minute; otherwise .cache/osm/hundred.json)
"""
import json
import math
import os
import sys

import numpy as np

os.environ.setdefault('GEO_REGION', 'ist')
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'mapexp')]
from geo import ROOT  # noqa: E402

PBF, CACHE = os.path.join(ROOT, '.cache', 'osm', 'istanbul.osm.pbf'), os.path.join(ROOT, '.cache', 'osm', 'hundred.json')
# id: (name, {role: OSM id or ids}); the first role gives the origin; roles in ZONE clear the generic buildings
SITES = {
    'tupras_stadi': ('Tüpraş Stadyumu', {'outer': 'r6554433', 'pitch': 'w440559216', 'old': 'w489743779'}),
    'saracoglu': ('Şükrü Saracoğlu Stadyumu', {'outer': 'r1735806', 'pitch': 'w128542335', 'shop': 'w236464871', 'tv': 'w1200157506'}),
    'rams_park': ('RAMS Park', {'outer': 'w342828509', 'pitch': 'w342816591'}),
    'olimpiyat': ('Atatürk Olimpiyat Stadyumu', {'outer': 'w121462312', 'pitch': 'w35875785', 'track': 'r8815829', 'west': 'w35875788', 'east': 'w35875800', 'back': 'w121462316'}),
    'fatih_terim': ('Başakşehir Fatih Terim Stadyumu', {'outer': 'r11834405', 'pitch': 'w866913605'}),
    'ulker_arena': ('Ülker Spor ve Etkinlik Salonu', {'outer': 'w616526115'}),
    'sinan_erdem': ('Sinan Erdem Spor Salonu', {'outer': 'w325726729', 'roof': 'w325726727', 'side1': 'w325730125', 'side2': 'w325730126'}),
    'akm': ('Atatürk Kültür Merkezi', {'outer': 'w1033333873'}),
    'taksim_camii': ('Taksim Camii', {'outer': 'w865322627', 'mid': 'w1088140589', 'end1': 'w1088140590', 'end2': 'w1088140591'}),
    'marmara_otel': ('The Marmara Taksim', {'outer': 'w224500905', 'p1': 'w1091727057', 'p2': 'w1091727058'}),
    'intercontinental': ('InterContinental', {'outer': 'w224412493'}),
    'hilton': ('Hilton Bosphorus', {'outer': 'w26970154', 'block': 'w954985851', 'hall': 'w178215800'}),
    'tarabya_oteli': ('Büyük Tarabya Oteli', {'outer': 'w1246030788', 'low': 'w1279185139'}),
    'kapali_carsi': ('Kapalıçarşı', {'outer': 'w303807317', 'ic': 'w303807318', 'sandal': 'w303803642'}),
    'misir_carsisi': ('Mısır Çarşısı', {'outer': 'w24234971'}),
    'yedikule': ('Yedikule Hisarı', {'gate1': 'w23272338', 'gate2': 'w23272340', 't1': 'w23272351', 't2': 'w23272349', 't3': 'w23272345', 't4': 'w23272337'}),
    # groups of smaller buildings: one model (one draw call) per quarter
    'beyoglu': ('Beyoğlu', {'pera': 'w252672894', 'antuan': 'w112619334', 'triada': 'w206855035'}),
    'sirkeci': ('Sirkeci ve Cağaloğlu', {'postane': 'w331666330', 'muze': 'w319020883', 'rustem': 'w175518494'}),
    'hipodrom': ('Hipodrom ve Çemberlitaş', {'kucuk': 'w303179753', 'dikili': 'w1120852417', 'orme': 'w1120852418', 'cember': 'w1153684927'}),
    'beyazit_kapisi': ('İstanbul Üniversitesi kapısı', {'sol': 'w110016998', 'sag': 'w110017005'}),
    'kariye': ('Kariye ve Tekfur Sarayı', {'kariye': 'r7614527', 'tekfur': 'r21597522', 'hirka': 'w499944875'}),
    'demir_kilise': ('Demir Kilise ve Patrikhane', {'stefan': 'w175519383', 'patrik': 'w526875901'}),
    'eyup_sultan': ('Eyüp Sultan Camii', {'outer': 'w261821356'}),
    'barbaros_camii': ('Barbaros Hayrettin Paşa Camii', {'outer': 'r20611567'}),
    'mimar_sinan_camii': ('Mimar Sinan Camii', {'outer': 'r14876883'}),
    'semsi_pasa': ('Şemsi Paşa Camii', {'outer': 'w237833983'}),
    'misir_konsoloslugu': ('Mısır Konsolosluğu', {'outer': 'w1322132553'}),
    'huber': ('Huber Köşkü', {'outer': 'r16404061'}),
    'buyukada': ('Büyükada', {'yetimhane': 'w462663254', 'splendid': 'w462637269'}),
    'heybeliada': ('Heybeliada', {'ruhban': 'w194303861'}),
    'haldun_taner': ('Haldun Taner Sahnesi', {'outer': 'w102190100'}),
    'surlar_ayvansaray': ('Kara surları: Ayvansaray', {'a1': 'w32394781', 'a2': 'w862488177', 'a3': 'w1336076744'}),
}
# City walls by OSM line: kind, line, start end ('s' = southern end first). The outside is on the left of the direction.
# land = inner wall with towers, outer wall 17 m in front; sea / curtain = one wall
WALLS = {
    'yedikule': ('Yedikule Hisarı', [('curtain', 'l23273309', 'n'), ('curtain', 'l1478722718', 's')]),
    'surlar_marmara': ('Kara surları: Mermerkule', [('land', 'l23273457', 's'), ('sea', 'l1546435260', 'n')]),
    'surlar_belgradkapi': ('Kara surları: Belgradkapı', [('land', 'l23261420', 's')]),
    'surlar_silivrikapi': ('Kara surları: Silivrikapı', [('land', 'l1478722712', 's')]),
    'surlar_mevlanakapi': ('Kara surları: Mevlanakapı', [('land', 'l1478722706', 's')]),
    'surlar_topkapi': ('Kara surları: Topkapı', [('land', 'l963913184', 's'), ('land', 'l23276324', 's')]),
    'surlar_edirnekapi': ('Kara surları: Edirnekapı', [('land', 'l23276385', 's'), ('land', 'l23276399', 's')]),
}
OUTER = 17.0        # outer wall in front of the inner one (m): the terrace between them is 15-20 m wide
# ridge lines of the two wings of Mısır Çarşısı (local m, read off the outline)
NAVES = {'misir_carsisi': [[(-291, 1017), (-178, 1087)], [(-281, 1006), (-234, 936)]]}
NO_ZONE = {'pitch', 'track'}
# metres round the first outline that are open ground in the game's own satellite ground: small footprints stood there as
# apartment blocks (Overture footprints without a height)
CLEAR = {'olimpiyat': 120, 'fatih_terim': 60, 'sinan_erdem': 40}


def read(ids):
    import osmium
    from regions import to_local
    out, F = {}, osmium.filter.KeyFilter('barrier', 'building', 'building:part', 'leisure', 'historic', 'man_made', 'amenity')
    for o in osmium.FileProcessor(PBF).with_locations().with_areas(F).with_filter(F):
        if o.is_area():
            k = ('w' if o.from_way() else 'r') + str(o.orig_id())
            if k in ids:
                rings = [[to_local(n.lon, n.lat) for n in r] for r in o.outer_rings()]
                out[k] = {'p': [[round(float(a), 2), round(float(b), 2)] for a, b in max(rings, key=len)], 't': dict(o.tags)}
        elif o.is_way() and f'l{o.id}' in ids:
            out[f'l{o.id}'] = {'p': [[round(float(v), 2) for v in to_local(n.lon, n.lat)] for n in o.nodes], 't': dict(o.tags)}
    return out


def wall_line(P, first, dem, offset=0.0, step=13.0):
    """Axis of a wall: the mapped line goes round every tower, so it is simplified, then cut into pieces of <= step.
    Returns world [x, z, ground] with the given end first."""
    from shapely.geometry import LineString
    L = LineString(P).simplify(7.0)
    P = list(L.coords)
    if (P[0][1] > P[-1][1]) != (first == 's'):
        P = P[::-1]
    L = LineString(P)
    if offset:                      # z points south: left of the direction is parallel_offset's right side
        L = L.parallel_offset(offset, 'right', join_style=2)
        P2 = list(L.coords)
        if math.dist(P2[0], P[0]) > math.dist(P2[-1], P[0]):
            P2 = P2[::-1]
        P = P2
    out = []
    for a, b in zip(P, P[1:]):
        n = max(1, math.ceil(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    out.append(P[-1])
    return [[x, z, dem.local(x, z)] for x, z in out]


def roofs(P, holes, dem, ox, oz, block=36.0, w=9.0):
    """Gabled roofs of a covered bazaar: blocks of parallel ridges, turned from block to block, inside the outline."""
    from shapely import affinity
    from shapely.geometry import Polygon, box
    R = list(P.minimum_rotated_rectangle.exterior.coords)
    a = max(((R[i], R[i + 1]) for i in range(2)), key=lambda e: math.dist(*e))
    ang = math.degrees(math.atan2(a[1][1] - a[0][1], a[1][0] - a[0][0]))
    c = P.centroid
    Q = affinity.rotate(P.difference(holes), -ang, origin=c)
    x0, z0, x1, z1 = Q.bounds
    out, used = [], []
    for i in range(int((x1 - x0) / block) + 1):
        for j in range(int((z1 - z0) / block) + 1):
            turn = (i * 7 + j * 3) % 5 < 2
            bx, bz = x0 + i * block, z0 + j * block
            for k in range(int(block / w)):
                for h in (0, 1):
                    s = (k * w, h * block / 2, w - 0.6, block / 2 - (1.0 if h else 0)) if turn else (h * block / 2, k * w, block / 2 - (1.0 if h else 0), w - 0.6)
                    cell = box(bx + s[0], bz + s[1], bx + s[0] + s[2], bz + s[1] + s[3])
                    if Q.intersection(cell).area > 0.9 * cell.area:
                        used.append(cell)
                        m = affinity.rotate(cell.centroid, ang, origin=c)
                        out.append([round(m.x - ox, 1), round(oz - m.y, 1), round(dem.local(m.x, m.y), 1), round(max(s[2:]), 1), round(min(s[2:]), 1), round(-ang + (90 if turn else 0), 1)])
    # what the gables leave over: flat pieces, cut on an 18 m grid so that each follows the ground
    from shapely.ops import unary_union
    rest, flats = Q.difference(unary_union(used).buffer(0.31, join_style=2)), []
    for i in range(int((x1 - x0) / 18) + 1):
        for j in range(int((z1 - z0) / 18) + 1):
            q = rest.intersection(box(x0 + i * 18, z0 + j * 18, x0 + i * 18 + 18, z0 + j * 18 + 18))
            for g in getattr(q, 'geoms', [q]):
                if g.geom_type == 'Polygon' and g.area > 6:
                    g = affinity.rotate(Polygon(g.exterior).simplify(0.3), ang, origin=c)
                    m = g.representative_point()
                    flats.append([round(dem.local(m.x, m.y), 1), [[round(x - ox, 1), round(oz - z, 1)] for x, z in g.exterior.coords[:-1]]])
    return out, flats


def main():
    from shapely.geometry import Point, Polygon
    from terrain_hz_sampler import HzDem
    ids = set(sum((list(R.values()) for _, R in SITES.values()), [])) | {w[1] for _, W in WALLS.values() for w in W}
    osm = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
    if '--read' in sys.argv or ids - set(osm):
        osm = read(ids)
        json.dump(osm, open(CACHE, 'w'), ensure_ascii=False)
    if ids - set(osm):
        raise SystemExit(f'not in the extract: {sorted(ids - set(osm))}')
    dem, sites, zones = HzDem(), {}, {}
    for sid, (name, R) in SITES.items():
        P0 = Polygon(osm[next(iter(R.values()))]['p'])
        ox, oz = round(P0.centroid.x, 1), round(P0.centroid.y, 1)
        s = {'name': name, 'origin': {'x': ox, 'z': oz}, 'poly': {}, 'g': {}}
        for role, i in R.items():
            P = Polygon(osm[i]['p'])
            step = max(4.0, math.sqrt(P.area) / 25)
            x0, z0, x1, z1 = P.bounds
            G = [dem.local(x, z) for x in np.arange(x0, x1, step) for z in np.arange(z0, z1, step) if P.contains(Point(x, z))] or [dem.local(P.centroid.x, P.centroid.y)]
            s['poly'][role] = [[round(x - ox, 2), round(oz - z, 2)] for x, z in osm[i]['p'][:-1]]
            s['g'][role] = [round(float(v), 1) for v in np.percentile(G, [0, 50, 98, 100])]
        sites[sid] = s
        Z = [i for r, i in R.items() if r not in NO_ZONE]
        zones[sid] = {'name': name, 'osmIds': Z, 'zones': [[[round(x, 1), round(z, 1)] for x, z in Polygon(osm[i]['p']).buffer(8 if Polygon(osm[i]['p']).area < 30 else CLEAR.get(sid, 1.5) if i == Z[0] else 1.5).simplify(0.8).exterior.coords[:-1]] for i in Z]}
        print(f'{sid:18s} {ox:9.1f} {oz:9.1f}  ground', s['g'])
        if sid.startswith('surlar') or sid in NAVES or sid == 'kapali_carsi':       # these follow the ground
            s['gv'] = {r: [round(dem.local(*p), 1) for p in osm[i]['p'][:-1]] for r, i in R.items()}
        if sid == 'kapali_carsi':
            s['cells'], s['flats'] = roofs(P0, Polygon(osm[R['ic']]['p']).buffer(2).union(Polygon(osm[R['sandal']]['p']).buffer(2)), dem, ox, oz)
        if sid in NAVES:
            s['naves'] = [[[round(x - ox, 1), round(oz - z, 1)] for x, z in L] for L in NAVES[sid]]
    for sid, (name, W) in WALLS.items():
        lines = [(kind, wall_line(osm[i]['p'], end, dem), wall_line(osm[i]['p'], end, dem, OUTER) if kind == 'land' else None) for kind, i, end in W]
        if sid not in sites:
            A = np.array([p[:2] for l in lines for p in l[1]])
            sites[sid] = {'name': name, 'origin': {'x': round(float(A[:, 0].mean()), 1), 'z': round(float(A[:, 1].mean()), 1)}, 'poly': {}, 'g': {}}
            zones[sid] = {'name': name, 'osmIds': [], 'zones': []}
        o = sites[sid]['origin']
        M = lambda P: P and [[round(x - o['x'], 1), round(o['z'] - z, 1), round(g, 1)] for x, z, g in P]      # noqa: E731, B023
        sites[sid]['walls'] = [{'kind': k, 'in': M(a), 'out': M(b)} for k, a, b in lines]
        from shapely.geometry import LineString
        if sid == 'yedikule':           # Overture has the curtain itself as a building with windows
            q = Polygon([p[:2] for l in lines for p in l[1]]).buffer(4)
            zones[sid]['zones'].append([[round(x, 1), round(z, 1)] for x, z in max(getattr(q, 'geoms', [q]), key=lambda g: g.area).exterior.simplify(1.0).coords[:-1]])
        for kind, a, b in lines:
            strips = [LineString([p[:2] for p in a]).buffer(6.0, cap_style=2)] + ([LineString([p[:2] for p in b]).buffer(3.5, cap_style=2)] if b else [])
            for q in strips:
                zones[sid]['zones'].append([[round(x, 1), round(z, 1)] for x, z in q.simplify(1.0).exterior.coords[:-1]])
        print(f"{sid:18s} {o['x']:9.1f} {o['z']:9.1f}  walls", [(k, len(a)) for k, a, _ in lines])
    json.dump({'source': 'tools/geo/landmarks_ist_hundred.py', 'sites': sites}, open(os.path.join(ROOT, 'blender', 'landmarks_ist', 'layout_hundred.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'version': 1, 'note': 'Written by tools/geo/landmarks_ist_hundred.py; applied to the shipped tiles by city_patch_ist.py.', 'landmarks': zones},
              open(os.path.join(ROOT, 'data', 'ist', 'landmarks-exclude-hundred.json'), 'w'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
