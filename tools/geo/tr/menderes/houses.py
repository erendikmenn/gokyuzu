"""Reconcile real footprints and prepare Aegean neighbourhoods for the city atlas."""
from collections import Counter, defaultdict
import json
from math import floor

import numpy as np
import shapely as sh
from shapely.geometry.polygon import orient

from sector import WORK, FOOTPRINTS, settings
from common import local, OUT, dump
from areas import towns
from shoreline import sea
from survey import read
from relief import G
import estates
import city as regional
import city_ist as city

RECORDS = WORK / 'houses'
ORIGINAL = OUT / 'city/_cache/city/tiles'
CIVIC = {'ov09a552b5-f57': 'orta', 'w1234601478': 'gumuldur', 'w507338533': 'yesevi',
         'ov788fed1d-a6e': 'cukur', 'cumhuriyet-cami': 'cumhuriyet'}
HOTEL_FLOORS = {
    'w371504194': 8,   # Grand Efe
    'w227346239': 6,   # Aria Claros
    'w463233034': 5,
}
PLASTER = [(1, .98, .91), (1, .77, .57), (1, .89, .66), (.57, .78, .86),
           (.75, .85, .71), (.91, .62, .54), (.73, .74, .76), (.89, .95, .99)]
EARTH = [(.74, .275, .166), (.87, .32, .196), (.59, .22, .13),
         (.6, .26, .18), (.94, .49, .32), (.35, .29, .26)]


def legacy():
    """Existing airport-area blocks, retained when a new tile crosses the old edge."""
    rows = json.loads((OUT/'city/index.json').read_text())['levels'][1]['tiles']
    keep = {}
    padding = towns().buffer(3400)
    sh.prepare(padding)
    for row in rows:
        i, j = row['i'], row['j']
        x, z = i*city.T1, j*city.T1
        if padding.intersects(sh.box(x, z, x+city.T1, z+city.T1)):
            p = ORIGINAL / f'L1_{i}_{j}.json'
            keep[i, j] = json.loads(p.read_text())['buildings']
    return keep


def inputs():
    """Take OSM first. ML rows fill the gaps in the smaller settlements."""
    active = towns()
    sh.prepare(active)
    excluded, skip = regional.protected()
    roads, main, blocked, regions, uses, rows = [], [], [], [], [], []
    for oid, tags, pts in read():
        if len(pts) < 2:
            continue
        road = tags.get('highway')
        if road in city.MAIN_ROADS or road in ('residential', 'living_street', 'service', 'unclassified'):
            if tags.get('tunnel') == 'yes':
                continue
            path = sh.LineString(city.proj(pts))
            if not active.intersects(path):
                continue
            roads.append(path)
            main.append(road in city.MAIN_ROADS)
            width = 3.7 if main[-1] else (1.25 if road == 'service' else 1.85)
            blocked.append(path.buffer(width))
        if len(pts) < 4 or pts[0] != pts[-1] or oid in skip:
            continue
        if not active.intersects(sh.Point(*local(*pts[0]))):
            continue
        poly = sh.Polygon(city.proj(pts))
        if not poly.is_valid:
            poly = poly.buffer(0)
        if poly.is_empty or poly.geom_type != 'Polygon':
            continue
        if oid == 461860303:
            regions.append(poly)
            uses.append('water_park')
        if tags.get('leisure') in ('swimming_pool', 'pitch', 'playground') or tags.get('natural') == 'beach':
            blocked.append(poly)
        if tags.get('landuse') in ('industrial', 'retail', 'commercial') or tags.get('tourism') == 'hotel':
            regions.append(poly)
            uses.append('hotel' if tags.get('tourism') == 'hotel' else tags['landuse'])
        if tags.get('building', 'no') in city.SKIP_BT or tags.get('building') == 'roof':
            continue
        if oid in estates.FRAMES:
            rows.extend(estates.buildings(oid, poly))
        elif poly.area >= 15 and not excluded.intersects(poly):
            rows.append(dict(id=f'w{oid}', poly=poly, tags=tags, src='osm'))

    blocked.extend(sh.Polygon(path) for label, path in estates.surfaces() if label == 'pool')
    if not any(FOOTPRINTS.glob('buildings_*.parquet')):
        raise FileNotFoundError('Run survey.py footprints before generating houses')
    with settings(city, RAW=str(FOOTPRINTS.parent)):
        extra = city.load_overture_ml()
    for b in extra:
        p = b['poly']
        if p.area >= 24 and active.contains(p.centroid) and not excluded.intersects(p):
            rows.append(b)
    rows.sort(key=lambda b: (b['src'] != 'osm', -b.get('conf', 1), b['id']))
    centres = [r['poly'].centroid for r in rows]
    for i, k in zip(*sh.STRtree(regions).query(centres, predicate='intersects')):
        rows[i]['use'] = uses[k]
    return rows, roads, np.asarray(main, np.int8), blocked


def duplicate_mask(polygons, old, blocked, predicted):
    """Drop the lower priority footprint for a substantial overlap, even across a cell edge."""
    areas = sh.area(polygons)
    remove = np.zeros(len(polygons), dtype=bool)
    for obstacles, threshold in [(old, .08), (blocked, .19)]:
        i, j = sh.STRtree(obstacles).query(polygons, predicate='intersects')
        if obstacles is blocked:
            keep = predicted[i]
            i, j = i[keep], j[keep]
        overlap = sh.area(sh.intersection(polygons[i], np.asarray(obstacles)[j]))
        remove[i[overlap > threshold * areas[i]]] = True
    i, j = sh.STRtree(polygons).query(polygons, predicate='intersects')
    keep = i > j
    i, j = i[keep], j[keep]
    overlap = sh.area(sh.intersection(polygons[i], polygons[j]))
    hit = overlap > .14*np.minimum(areas[i], areas[j])
    for later, earlier in sorted(zip(i[hit], j[hit])):
        if not remove[earlier]:
            remove[later] = True
    return remove


def form(b, rect, levels, rng):
    """Low pitched roofs leave room for the characteristic rooftop collectors."""
    poly, corners, a, c, fill = rect
    t = b['tags']
    if b.get('site') in ('orta', 'cukur', 'cumhuriyet'):
        # These halls have a tiled roof and a single minaret.
        shape = 'hip'
    elif (t.get('roof:shape') == 'flat' or b['kind'] not in ('house', 'greenhouse') or
          min(a, c) < 3.6 or b['area'] > 740 or fill < .82):
        return
    else:
        p = .84 if levels <= 2 else (.69 if levels <= 4 else .31)
        if rng >= p and not t.get('roof:shape') and b['kind'] != 'greenhouse':
            return
        shape = 'gable' if t.get('roof:shape') == 'gabled' or rng < .13 else 'hip'
    rise = city.parse_len(t.get('roof:height')) or min(.21*min(a, c), 2.55)
    if b['kind'] == 'greenhouse':
        shape, rise = 'gable', min(1.5, rise)
    # Keep the area when regularising a slightly irregular ML rectangle.
    if fill < .97:
        corners = corners.mean(0) + (corners-corners.mean(0))*fill**.5
        poly = sh.Polygon(corners)
    b['roof'] = dict(t=shape, rise=round(rise, 2), rect=corners.round(3).tolist())
    b['poly'] = poly


def profile(b, rect):
    tags, oid = b['tags'], b['id']
    p = b['poly']
    x, z = p.centroid.coords[0]
    area = p.area
    _, _, w, d, fill = rect
    if min(w, d) < 2.6 or max(w, d) > 8*min(w, d) or fill < .23:
        return False
    b.update(cx=x, cz=z, ax=x, az=z, area=area, roof={'t': 'flat'}, kind='house')
    bt = tags.get('building')
    home = z < 320000
    pick = city.rnd01(oid, 'floors')
    if oid in CIVIC or city.is_mosque_tags(tags):
        b.update(kind='hall', mosque=True, site=CIVIC.get(oid))
        levels = 2
    elif bt == 'greenhouse':
        b['kind'], levels = 'greenhouse', 1
    elif bt in city.IND_BT or b.get('use') == 'industrial' or (home and area > 1050):
        b['kind'], b['lu'], levels = 'workshop', 'industrial', 2 if area > 270 else 1
    elif b.get('use') == 'water_park':
        b['kind'], levels = 'public', 1
    elif oid in HOTEL_FLOORS or bt == 'hotel' or tags.get('tourism') == 'hotel' or (
            b.get('use') == 'hotel' and area > 195):
        b['kind'] = 'hotel'
        levels = HOTEL_FLOORS.get(oid, 5 if area > 1100 else (3 if area > 400 else 2))
    elif bt in city.COM_BT or bt in city.CIVIC_BT or b.get('use') in ('commercial', 'retail'):
        b['kind'], levels = 'public', 2 if area < 300 else 3
    elif area < 54 or bt in city.SMALL_BT:
        b['kind'], levels = 'annex', 1
    elif home:
        levels = 2 + int(pick > .24) + int(pick > .61) + int(pick > .91 and area > 125)
    else:
        levels = (1 if pick < .18 else 2) + int(pick > .84 and area > 95) + int(pick > .93 and area > 220)
    h, _, tagged = city.tagged_height(tags, area)
    if tagged:
        levels = int(city.parse_levels(tags.get('building:levels')) or max(1, round(h/3.2)))
    else:
        h = 3.08*levels + .32 + .32*city.rnd01(oid, 'h')
    b.update(levels=levels, H=h)
    form(b, rect, levels, city.rnd01(oid, 'roof'))
    b['p0'] = orient(b['poly'].simplify(.29), sign=1.)
    if b.get('mosque'):
        b['mq'] = city.mosque_parts(b, rect, [])
        if b['roof']['t'] != 'flat':
            # These halls are pitched. Emit only a single tower, keeping a
            # zero-rise cap below the ridge in the standard collision record.
            b['H'] = 7.25
            b['mq']['d'] = [round(x, 2), round(z, 2), .2, b['H'], 0., 0.]
            tx, tz = min(b['roof']['rect'], key=lambda p: p[0]+.1*p[1])
            b['mq']['m'] = [[tx, tz, 1., 29.6]]
    city.classify(b)
    if b['kind'] == 'house':
        b['style'] = city.LAYER['apartment_stucco' if city.rnd01(oid, 'wall') < .72 else 'modern_midrise']
        b['rear'] = b['style']
        b['tint'] = city.tint_of(oid, 'house') if pick < .5 else PLASTER[city.h32(oid) % len(PLASTER)]
        if b['roof']['t'] != 'flat':
            if city.rnd01(oid, 'earth') < .49:
                b['roofstyle'] = city.LAYER['roof_shingle']
                b['rtint'] = EARTH[city.h32('earth'+oid) % len(EARTH)]
            else:
                b['rtint'] = (.62+.36*pick, .92, .87)
    elif b['kind'] == 'greenhouse':
        b['style'] = b['rear'] = b['side'] = city.LAYER['blank_stucco']
        b['roofstyle'] = city.LAYER['roof_metal']
        b['tint'] = b['rtint'] = (.88, .97, .95)
    elif b['kind'] == 'hotel':
        b['style'] = b['rear'] = city.LAYER['modern_midrise']
        b['tint'] = (1, .96, .9)
    return True


def prepare():
    rows, roads, main, blocked = inputs()
    # The low red-roofed Cumhuriyet prayer hall shares the school courtyard.
    # No outline in either survey. Use the public site's approximate scale and
    # the angle of the adjacent OSM school wing (way 507338501).
    rows.insert(0, dict(id='cumhuriyet-cami', src='model', tags={'building': 'mosque'},
                        poly=sh.Polygon([(-154755, 335852), (-154744, 335848),
                                        (-154738, 335865), (-154749, 335869)])))
    old = [r for tile in legacy().values() for r in tile]
    ids = {r['id'] for r in old}
    print('Raw', Counter(b['src'] for b in rows), len(old), 'nearby existing buildings', flush=True)
    rectangles = city.min_rect_info([r['poly'] for r in rows])
    rows = [b for b, rect in zip(rows, rectangles) if b['id'] not in ids and profile(b, rect)]
    polys = np.array([b['p0'] for b in rows])
    predicted = np.array([b['src'] == 'ml' for b in rows])
    omit = duplicate_mask(polys, [sh.Polygon(r['p']).buffer(0) for r in old], blocked, predicted)
    # One common land/water test prevents houses hiding a beach or straddling the basin.
    coast = sea().buffer(.8)
    sh.prepare(coast)
    omit |= sh.intersects(coast, polys)
    land = G.array('water')
    for i, b in enumerate(rows):
        ix, iz = G.coord(b['ax'], b['az'], True)
        if land[iz:iz+2, ix:ix+2].any():
            omit[i] = True
    rows = [r for k, r in enumerate(rows) if not omit[k]]
    print('Included', Counter(b['src'] for b in rows), Counter(b['kind'] for b in rows), flush=True)
    print('Sites', [(b['id'], b['site']) for b in rows if b.get('site')], flush=True)
    regional.write_walls(rows, roads, main)
    tiles = defaultdict(list)
    for b in rows:
        i, j = floor(b['ax']/city.T1), floor(b['az']/city.T1)
        rec = city.record(b, i, j)
        rec.update(kind=b['kind'])
        if b.get('site'):
            rec.update(site=b['site'])
        tiles[i, j].append(rec)
    for (i, j), items in sorted(tiles.items()):
        dump(RECORDS/f'{i}_{j}.json', items)
    dump(RECORDS/'index.json', sorted(tiles))
    print(len(tiles), 'land cells,', Counter(b['roof']['t'] for b in rows), flush=True)


def records():
    for i, j in json.loads((RECORDS/'index.json').read_text()):
        yield (i, j), json.loads((RECORDS/f'{i}_{j}.json').read_text())


if __name__ == '__main__':
    prepare()
