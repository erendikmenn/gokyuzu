"""Building records of one town from its OSM rows, in the format of ../../city_mesh.py.

Heights, façade classes, roofs and mosques follow the İstanbul rules (../../city_ist.py). On top of them:
  * multipolygon relations and 3D building parts are read, underground stations and canopies are not buildings,
  * a tower tagged on the footprint of its whole podium becomes a low podium with a tower (ESTIMATE, see `podium`),
  * data/tr/city-overrides.json corrects single buildings (height, façade, colours, parts) with a source per entry,
  * old quarters get their own storeys, roofs and wall colours (`quarters` of data/tr/towns.json).
"""
from collections import defaultdict
import json
import math
import os

import numpy as np
import shapely as sh
from shapely import LineString, Point, Polygon, STRtree

from townlib import DATA, TOWNS, geographic, local, reach, tr  # noqa: F401
from extract import read
import city as tr_city                       # ../city.py: protected zones, wall probes, the two older town areas
import city_ist as city
import ground
import infill
import konak_pier
import overture
import storeys
import uses

OVERRIDES = json.loads((DATA / 'city-overrides.json').read_text(encoding='utf8'))['buildings']
LAYER = city.LAYER
UNDERGROUND = {'underground', 'subway', 'underwater'}
NOT_A_HOUSE = {'no', 'construction', 'ruins', 'roof', 'greenhouse', 'proposed', 'demolished', 'collapsed', 'bridge', 'tent',
               'grandstand', 'stadium', 'city_wall', 'castle_wall', 'ship', 'boat'}
MECCA = (39.8262, 21.4225)
# old quarters: façade of the low houses, multipliers on its walls and on flat roofs
PALETTES = {
    'white': ('sunset_house', [(1, 1, 1), (1, .99, .96), (.97, .98, 1), (1, .97, .92)], [(1, 1, 1), (.95, .94, .9)]),
    'stone': ('stone_house', [(1, .97, .88), (.97, .91, .8), (1, 1, .95), (.93, .86, .74)], [(1, .95, .84), (.95, .9, .8)]),
    'tuff': ('stone_house', [(.96, .9, .84), (.92, .85, .77), (1, .95, .88), (.88, .81, .74)], [(.96, .9, .82), (.9, .83, .75)]),
    'cyprus': ('stone_house', [(1, .95, .82), (.97, .9, .76), (1, 1, .94), (.93, .86, .7)], [(1, .96, .88), (.93, .88, .8)]),
    'basalt': ('stone_house', [(.6, .58, .57), (.54, .53, .53), (.7, .66, .62), (.95, .9, .8)], [(.8, .78, .74), (.7, .69, .67)]),
    'ottoman': ('ottoman_house', [(1, 1, 1), (1, .98, .93), (.98, .95, .87), (1, .94, .84)], [(1, 1, 1), (.95, .94, .9)]),
}
# weighted façades by use and height; the names behind the shared layers are drawn in facades.py
FLATS_LOW = [('apt_open', 4), ('apartment_stucco', 4), ('apt_closed', 3), ('apt_band', 1.5), ('modern_midrise', 1.5)]
FLATS_MID = [('apt_closed', 3), ('apt_open', 3), ('highrise_res', 3), ('modern_midrise', 3), ('apartment_stucco', 2)]
FLATS_HIGH = [('tower_res', 4), ('highrise_res', 3), ('modern_midrise', 2)]
OFFICE_HIGH = [('tower_office', 3), ('glass_blue', 3), ('tower_res', 1), ('glass_green', 1), ('office_concrete', 1)]


def tag_number(text):
    try:
        return float(str(text).replace(',', '.').split()[0])
    except (ValueError, IndexError):
        return None


def region(town):
    discs = [Point(*local(town['lon'], town['lat'])).buffer(town['radius'])]
    discs += [Point(*local(lon, lat)).buffer(r) for lon, lat, r, _ in town.get('also', [])]
    if town['id'] in tr_city.AREAS:
        discs.append(tr_city.region(town['id']))
    area = sh.union_all(discs)
    sh.prepare(area)
    return area


def outline(poly):
    return [geographic(x, z) for x, z in poly.exterior.coords], ()


def qibla(town):
    """Grid bearing of Mecca, which decides the corners of the minarets."""
    a = local(town['lon'], town['lat'])
    p1, p2 = math.radians(town['lat']), math.radians(MECCA[1])
    d = math.radians(MECCA[0] - town['lon'])
    geo = math.atan2(math.sin(d) * math.cos(p2), math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(d))
    north = local(town['lon'], town['lat'] + .01)
    gamma = math.atan2(north[0] - a[0], a[1] - north[1])       # true north in the grid
    return math.degrees(geo + gamma)


def polygons(pts, holes=()):
    poly = Polygon(city.proj(pts), [city.proj(h) for h in holes if len(h) > 3])
    if not poly.is_valid:
        poly = poly.buffer(0)
    return [g for g in city.as_polys(poly) if g.area >= 12]


OPEN = {'leisure': {'park', 'garden', 'pitch', 'stadium', 'sports_centre', 'sports_hall', 'track', 'golf_course', 'nature_reserve', 'marina',
                    'playground', 'swimming_pool', 'bleachers'},
        'natural': {'water', 'wood', 'wetland', 'beach', 'bare_rock', 'cliff', 'scrub', 'grassland', 'heath', 'scree', 'shingle', 'sand'},
        'landuse': {'cemetery', 'military', 'forest', 'recreation_ground', 'railway', 'industrial', 'port', 'quarry', 'farmland', 'orchard',
                    'vineyard', 'greenhouse_horticulture', 'landfill', 'reservoir', 'basin', 'construction', 'brownfield', 'greenfield',
                    'religious', 'grass', 'meadow', 'farmyard', 'allotments', 'conservation', 'flowerbed', 'village_green', 'education',
                    'institutional', 'plant_nursery'},
        'amenity': {'school', 'university', 'hospital', 'parking', 'parking_space', 'place_of_worship', 'grave_yard', 'college', 'bus_station',
                    'marketplace', 'prison', 'fire_station', 'police', 'fuel', 'clinic', 'kindergarten', 'public_building', 'courthouse',
                    'townhall', 'community_centre', 'fountain'},
        'office': {'government', 'diplomatic'},
        'aeroway': {'aerodrome', 'apron', 'helipad', 'hangar', 'terminal'}, 'historic': {'castle', 'archaeological_site', 'fort', 'ruins'},
        'waterway': {'riverbank'}, 'tourism': {'theme_park', 'zoo', 'museum', 'attraction'}}
AWAY = {'runway': 180, 'taxiway': 60}               # metres either side of its middle line
# where a drawn outline is not believed either: water, tracks, grass pitches, building sites, monuments, barracks
NEVER = {'leisure': {'pitch', 'stadium', 'track', 'swimming_pool', 'marina', 'bleachers'}, 'natural': {'water', 'beach', 'wetland', 'sand', 'cliff'},
         'landuse': {'military', 'reservoir', 'basin', 'construction', 'quarry'}, 'amenity': {'fountain'},
         'aeroway': {'aerodrome', 'apron', 'helipad'}, 'historic': {'castle', 'archaeological_site', 'fort', 'ruins'},
         'waterway': {'riverbank'}}


def loop(t, pts, holes):
    """The path itself, where a running or cycling path round a park is mapped as a closed line; None for a track with its field."""
    if t.get('leisure') == 'track' and t.get('sport') != 'horse_racing' and t.get('area') != 'yes' and not holes:
        path = city.proj(pts)
        if Polygon(path).buffer(0).area > 21000:       # an athletics track holds 14 000 to 20 000 m²
            return LineString(path).buffer(3, 2)


def keep_free(t, pts, holes, out):
    """Streets with their class and the areas where infill.py must not put a house."""
    kind = t.get('highway')
    ring = len(pts) > 3 and pts[0] == pts[-1]
    if ring and kind in ('pedestrian', 'footway', 'service') and t.get('junction') is None:
        square = [g for g in polygons(pts, holes) if kind == 'pedestrian' or g.area < 6000]
        if square:                                  # a mapped square, not a street round a block
            out['closed'] += square
            out['never'] += square
            return
    if kind and t.get('tunnel') in (None, 'no') and len(pts) > 1:
        out['streets'].append((kind, LineString(city.proj(pts))))
    elif len(pts) > 1 and (t.get('railway') in ('rail', 'light_rail', 'tram', 'narrow_gauge') and t.get('tunnel') in (None, 'no')
                           or t.get('waterway') in ('river', 'canal', 'stream')):
        middle = LineString(city.proj(pts))
        out['closed'].append(middle.buffer(20 if t.get('waterway') == 'river' else 8, 2))
        out['never'].append(middle.buffer(10 if t.get('waterway') == 'river' else 3, 2))
    elif len(pts) > 1 and t.get('aeroway') in AWAY:
        out['closed'].append(LineString(city.proj(pts)).buffer(AWAY[t['aeroway']], 2))
        out['never'].append(out['closed'][-1])
    elif ring and loop(t, pts, holes):
        out['closed'].append(loop(t, pts, holes))
    elif ring and any(t.get(k) in v for k, v in OPEN.items()):
        out['closed'] += polygons(pts, holes)
        if any(t.get(k) in v for k, v in NEVER.items()):
            out['never'] += polygons(pts, holes)


def load(key):
    """Every feature of the town once: houses, parts, roads, land use and the rows kept for structures.py."""
    town = TOWNS[key]
    area = region(town)
    (x0, z0, x1, z1), (x, z), far = area.bounds, local(town['lon'], town['lat']), reach(town)
    if max(x-x0, x1-x, z-z0, z1-z) > far + 50:
        raise SystemExit(f"{key}: reach {far} in towns.json is shorter than the region: its edge would stay empty")
    excluded, skip = tr_city.protected()
    out = dict(houses=[], parts=[], roads=[], mains=[], land=[], uses=[], minarets=[], rest=[], streets=[], closed=[*city.as_polys(excluded)],
               never=[*city.as_polys(excluded)], fields=excluded, grounds=[])
    for oid, t, pts, holes in read(key):
        x, z = local(*pts[0])
        if not sh.contains_xy(area, x, z) or oid[0] == 'w' and int(oid[1:]) in skip:
            continue
        if oid[0] == 'n':
            if t.get('tower:type') == 'minaret' or t.get('man_made') == 'minaret':
                out['minarets'].append((x, z, tag_number(t.get('height'))))
            else:
                out['rest'].append((oid, t, pts, holes))
            continue
        kind = t.get('highway')
        if town.get('infill', True):
            keep_free(t, pts, holes, out)
        if kind and kind not in ('path', 'steps', 'footway', 'service', 'pedestrian', 'track', 'cycleway'):
            if t.get('tunnel') in (None, 'no'):
                out['roads'].append(LineString(city.proj(pts)))
                out['mains'].append(kind in city.MAIN_ROADS)
        closed = len(pts) > 3 and pts[0] == pts[-1]
        if closed and uses.most(t, uses.GROUND):
            out['grounds'] += [(uses.most(t, uses.GROUND), g) for g in polygons(pts, holes)]
        if closed and t.get('landuse') in ('residential', 'retail', 'industrial', 'commercial', 'port'):
            out['land'] += polygons(pts, holes)
            out['uses'] += [t['landuse']] * (len(out['land']) - len(out['uses']))
        if t.get('leisure') == 'stadium' and t.get('building') == 'yes':
            t = dict(t, building='stadium')
        if oid == konak_pier.FERRY:                 # moored for good and modelled by ../konak_pier.py
            t = dict(t, building='yes')
        house = t.get('building', 'no')
        part = t.get('building:part', 'no')
        layer = tag_number(t.get('layer')) or 0
        hidden = t.get('location') in UNDERGROUND or layer < 0 or t.get('station') == 'subway'
        if closed and not hidden and (house not in NOT_A_HOUSE or house == 'no' and part not in ('no', 'roof')):
            shapes = polygons(pts, holes)
            if OVERRIDES.get(oid, {}).keys() & {'kit', 'with'}:     # drawn, or finished, by structures.py
                out['rest'].append((oid, t, pts, holes))
                out['closed'] += shapes
                out['never'] += shapes
                if 'kit' in OVERRIDES[oid]:
                    continue
            elif not OVERRIDES.get(oid) and (is_fort(t, shapes) or is_ruin(t)):
                out['rest'].append((oid, t, pts, holes))
                out['closed'] += shapes
                out['never'] += shapes
                continue
            for n, poly in enumerate(shapes):
                if excluded.intersects(poly):
                    continue
                name = oid if n == 0 else f'{oid}.{n}'
                if house not in NOT_A_HOUSE:
                    out['houses'].append(dict(id=name, poly=poly, tags=t))
                else:
                    out['parts'].append(dict(id='p' + name, poly=poly, tags=t))
        elif closed and house in ('construction', 'proposed'):
            out['closed'] += polygons(pts, holes)
            out['never'] += polygons(pts, holes)
        elif not hidden:
            out['rest'].append((oid, t, pts, holes))
    return out


def mapped(h):
    """Storeys that somebody counted, or None."""
    return city.parse_levels(h['tags'].get('building:levels'))


def doubt(town, houses):
    """A storey count that one mapper left on whole districts as a default (`doubt_levels` of towns.json) counts as unknown."""
    n = 0
    for h in houses:
        if h['tags'].keys() == {'building', 'building:levels'} and h['tags']['building:levels'] == town.get('doubt_levels') and h['poly'].area > 100:
            h['tags'], n = {'building': h['tags']['building']}, n+1
    if n:
        print(town['id'], n, 'doubtful storey counts left out')


def is_fort(t, shapes):
    """A castle mapped as one plain building: structures.py draws its walls and towers."""
    return t.get('historic') in ('castle', 'fort') and t.get('building') in ('yes', 'castle', 'fort', 'ruins') \
        and not t.get('building:levels') and not t.get('height') and any(900 < p.area < 90000 for p in shapes)


def is_ruin(t):
    """Excavated remains mapped as a building. A roof over them (`covered`) is a building of today."""
    return t.get('building', 'no') != 'no' and not t.get('building:levels') and t.get('covered') in (None, 'no') \
        and (t.get('historic') in ('ruins', 'archaeological_site') or t.get('ruins') not in (None, 'no'))


def without_domes(houses):
    """Drop outlines inside a mosque: its domes and half domes, which city_mesh.py draws itself."""
    mosques = [h for h in houses if city.is_mosque_tags(h['tags']) and h['poly'].area > 300]
    tree = STRtree([m['poly'].buffer(1.5) for m in mosques])
    return [h for h in houses if city.is_mosque_tags(h['tags']) or not len(tree.query(h['poly'], predicate='within'))]


def use_parts(houses, parts):
    """3D mapping: parts with heights stand in for the outline that holds them."""
    if not parts:
        return houses
    tree = STRtree([h['poly'] for h in houses])
    groups = defaultdict(list)
    for p in parts:
        if city.tagged_height(p['tags'])[0] is None:
            continue
        for k in tree.query(p['poly'].representative_point(), predicate='within'):
            groups[int(k)].append(p)
            break
    out = [h for k, h in enumerate(houses) if k not in groups]
    for k, members in groups.items():
        house = houses[k]
        ground = [m for m in members if (tag_number(m['tags'].get('min_height')) or 0) < 1
                  and not tag_number(m['tags'].get('building:min_level'))]
        cover = sh.union_all([m['poly'] for m in ground]).area if ground else 0
        if cover < .55 * house['poly'].area:         # the outline still shows between the parts
            low = min(city.tagged_height(m['tags'])[0] for m in members)
            height = city.tagged_height(house['tags'], house['poly'].area)[0]
            if height and height > low:              # its height is the height of the tallest part
                house = dict(house, tags={**house['tags'], 'height': str(round(low, 1)), 'building:levels': ''})
            out.append(house)
        for m in members:
            tags = {k2: v for k2, v in house['tags'].items() if k2 in ('building', 'amenity', 'office', 'building:colour')}
            out.append(dict(m, tags={**tags, **m['tags']}, whole=house['id']))
    return out


def podium(b):
    """A height that only the tower on a wide footprint has.

    OSM often tags "35 storeys" on the outline of a whole shopping podium. Above 60 m and 2600 m² a single slab is
    not plausible: keep a podium of 14 m and put one tower (two on long plots) of a usual floor plate on it.
    ESTIMATE: place and plate of the tower are not surveyed; data/tr/city-overrides.json has the known ones.
    """
    if b['H'] < 60 or b['area'] < 2600 or b.get('whole') or b['base'] > 1:
        return [b]
    rect = b['poly'].minimum_rotated_rectangle
    c = list(rect.exterior.coords)[:4]
    long_, short = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    if long_ < short:
        c = c[1:] + c[:1]
        long_, short = short, long_
    u = ((c[1][0]-c[0][0]) / long_, (c[1][1]-c[0][1]) / long_)
    v = ((c[2][0]-c[1][0]) / short, (c[2][1]-c[1][1]) / short)
    depth = min(short * .72, 30)
    count = 2 if long_ > 105 else 1
    width = min(long_ * .8 / count, 1250 / depth)
    out = []
    for k in range(count):
        at = long_ * ((k + .5) / count)
        mid = (c[0][0] + u[0]*at + v[0]*short/2, c[0][1] + u[1]*at + v[1]*short/2)
        tower = Polygon([(mid[0] + u[0]*a*width/2 + v[0]*d*depth/2, mid[1] + u[1]*a*width/2 + v[1]*d*depth/2)
                         for a, d in ((-1, -1), (1, -1), (1, 1), (-1, 1))]).intersection(b['poly'].buffer(-2))
        for g in city.as_polys(tower):
            if g.area > 260:
                out.append(dict(b, id=f"{b['id']}:t{k}", poly=g, area=g.area, base=0.0, H=b['H'] * (1 if k == 0 else .93)))
    if not out:
        return [b]
    return [dict(b, H=14.0, levels=4, tags={**b['tags'], 'building': 'retail'})] + out


def prior(b):
    """Within one of the old quarters or districts whose usual storeys towns.json states."""
    return any((b['cx']-z[1])**2 + (b['cz']-z[2])**2 < z[3]**2 for z in (*city.ZONES_LOCAL, *city.HISTORIC_LOCAL))


def quarter_of(town, x, z):
    for q in town.get('quarters', []):
        if 'xz' not in q:
            q['xz'] = local(q['lon'], q['lat'])
        if math.dist(q['xz'], (x, z)) < q['radius']:
            return q
    return None


def paint(b, q):
    """Colours that somebody mapped or that an old quarter is known for."""
    for tag, field in (('building:colour', 'tint'), ('roof:colour', 'rtint')):
        rgb = colour(b['tags'].get(tag))
        if rgb:
            b[field] = rgb
    if q and q.get('palette') and not b['mosque']:
        front, walls, roofs = PALETTES[q['palette']]
        pick = city.h32(b['id'] + '|q')
        if not b['tags'].get('building:colour'):
            b['tint'] = walls[pick % len(walls)]
        if b['roof']['t'] == 'flat':
            b['rtint'] = roofs[pick % len(roofs)]
        if b['H'] < 14:
            b['style'] = b['rear'] = LAYER[front if b['H'] > 4.6 or q['palette'] == 'white' else 'sunset_house']
            b['side'] = LAYER['blank_stucco']


NAMED = dict(white=(255, 255, 255), gray=(150, 150, 150), grey=(150, 150, 150), beige=(236, 224, 196), yellow=(240, 214, 120),
             brown=(140, 100, 72), red=(190, 74, 58), orange=(226, 140, 74), pink=(236, 180, 176), blue=(110, 140, 186),
             green=(120, 160, 120), black=(64, 64, 66), silver=(190, 194, 198), cream=(250, 240, 214), maroon=(128, 48, 44))


def colour(text):
    if not text:
        return None
    text = text.strip().lower()
    if text in NAMED:
        rgb = NAMED[text]
    elif text[0] == '#' and len(text) in (4, 7):
        try:
            h = text[1:] if len(text) == 7 else ''.join(c * 2 for c in text[1:])
            rgb = tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
        except ValueError:
            return None
    else:
        return None
    # the atlas cell already carries the shade of a light wall: lift mapped colours, keep them out of black
    return tuple(max(.3, min(1., (v / 255) * 1.12)) for v in rgb)


def twin(b):
    """Equal for the blocks of one housing estate, so that they get one façade."""
    return f"{round(b['H'])}|{round(b['area'] / 60)}|{int(b['cx'] // 450)}|{int(b['cz'] // 450)}"


ACCENTS = [(.78, .42, .3), (.5, .53, .58), (.86, .74, .55), (.36, .42, .5), (.66, .5, .4), (.93, .93, .92)]


def dress(b):
    """A high block as its shaft, a plant floor on the roof and, on flats, a coloured spine. The total stays the height."""
    if b['H'] < 42 or b['mosque'] or b['base'] > 1 or b['roof']['t'] != 'flat' or b['p0'].interiors or 'parts' in OVERRIDES.get(b['id'], {}):
        return [b]
    c = list(b['p0'].minimum_rotated_rectangle.exterior.coords)[:4]
    if math.dist(c[0], c[1]) < math.dist(c[1], c[2]):
        c = c[1:] + c[:1]
    long_, short = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    if short < 11:
        return [b]
    key, up = twin(b), 3.2 + .8 * min(4, b['H'] / 50)
    box = lambda s0, t0, s1, t1: Polygon([(c[0][0] + (c[1][0]-c[0][0])*s + (c[2][0]-c[1][0])*t, c[0][1] + (c[1][1]-c[0][1])*s + (c[2][1]-c[1][1])*t)
                                          for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))])
    out = [b]
    total, b['H'] = b['H'], round(b['H'] - up, 2)
    top = max(city.as_polys(box(.2, .2, .8, .8).intersection(b['p0'])), key=lambda g: g.area, default=None)
    part = lambda n, poly, h, base, style, tint: dict(           # (poly too: the simplified outline is made from it)
        b, id=f"{b['id']}:{n}", poly=poly, p0=sh.geometry.polygon.orient(poly, 1.), H=round(h, 2), base=base, style=LAYER[style], rear=LAYER[style],
        side=LAYER[style], ground=-1, tint=tint, rtint=(.9, .9, .88), roofstyle=LAYER['roof_concrete'], whole=b['id'])
    if top is not None and top.area > 40:
        out.append(part('plant', top, total, b['H'] - .3, 'panel', tuple(v * .82 for v in b['tint'])))
    flats = b['style'] in (LAYER['highrise_res'], LAYER['modern_midrise'], LAYER['apt_open'], LAYER['apt_closed'], LAYER['tower_res'])
    if flats and city.rnd01(key, 'spine') < .7 and b['p0'].area > .6 * long_ * short:
        w, over = .13 + .07 * city.rnd01(key, 'w'), .8 / short
        out.append(part('spine', box(.5 - w, -over, .5 + w, 1 + over), b['H'] + 1.4, 0., 'modern_midrise' if w > .17 else 'panel',
                        ACCENTS[city.h32(key + '|a') % len(ACCENTS)]))
    return out


def facade(b):
    """Türkiye's housing stock on top of the İstanbul classes: more kinds of flats, light towers, no black boxes."""
    if b['mosque']:
        return
    t, h = b['tags'], b['H']
    kind, lu = t.get('building', 'yes'), b.get('lu')
    work = lu in ('commercial', 'retail', 'industrial') or kind in city.COM_BT or kind in ('office', 'government', 'hotel', 'civic')
    was = b['style']
    if h >= 45:
        b['style'] = LAYER[city.choose(twin(b) + '|f', OFFICE_HIGH if work or t.get('office') else FLATS_HIGH)]
        b['tint'] = ((1, 1, 1), (1, .97, .92), (.93, .95, .98), (1, .94, .86), (.9, .9, .9))[city.h32(twin(b) + '|t') % 5]
    elif was in (LAYER['apartment_stucco'], LAYER['highrise_res'], LAYER['apartment_brick']) and h >= 7.5:
        b['style'] = LAYER[city.choose((twin(b) if h > 16 else b['id']) + '|f', FLATS_LOW if h < 20 else FLATS_MID)]
    if b['style'] != was:
        b['rear'] = b['style']
    if h >= 26:                                  # seen above its neighbours: windows on every side
        b['side'] = b['style']


def apply(b):
    """Corrections of one building; `parts` replaces it with several shells in building coordinates."""
    o = OVERRIDES.get(b['id'])
    if not o:
        return [b]
    if o.get('skip'):
        return []
    if 'h' in o:
        b['tags'] = {**b['tags'], 'height': str(o['h']), 'building:levels': ''}
    if 'use' in o:
        b['tags'] = {**b['tags'], 'building': o['use']}
    if 'parts' not in o:
        return [b]
    rect = b['poly'].minimum_rotated_rectangle
    c = list(rect.exterior.coords)[:4]
    if math.dist(c[0], c[1]) < math.dist(c[1], c[2]):
        c = c[1:] + c[:1]
    out = []
    for n, p in enumerate(o['parts']):
        shape = b['poly']
        if 'box' in p:                              # fractions along the long and the short side
            s0, t0, s1, t1 = p['box']
            at = [(c[0][0] + (c[1][0]-c[0][0])*s + (c[2][0]-c[1][0])*t, c[0][1] + (c[1][1]-c[0][1])*s + (c[2][1]-c[1][1])*t)
                  for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))]
            shape = Polygon(at) if p.get('free') else Polygon(at).intersection(b['poly'])
        if 'inset' in p:
            shape = shape.buffer(-p['inset'], join_style=2)
        for g in city.as_polys(shape):
            if g.area < 12:
                continue
            tags = {**b['tags'], 'height': str(p['h']), 'min_height': str(p.get('base', 0)), 'building:levels': ''}
            out.append(dict(b, id=b['id'] if not n else f"{b['id']}:{n}", poly=g, tags=tags, fixed={**o, **p}, whole=b['id']))
    return out


BUSY = {LAYER['roof_membrane'], LAYER['roof_tar'], LAYER['roof_concrete']}


def big_roof(b):
    """The house roofs of the atlas carry a boiler and a tank every 12 m: a hall of 60 m would show them in rows."""
    if b['area'] > 620 and b['roof']['t'] == 'flat' and b['roofstyle'] in BUSY:
        metal = b['area'] > 1500 and city.rnd01(b['id'], 'br') < .45
        b['roofstyle'] = LAYER['roof_metal' if metal else 'roof_gravel']
        v = .74 + .26 * city.rnd01(b['id'], 'bt')
        b['rtint'] = (v, v * .985, v * .96)


def finish(b):
    big_roof(b)
    o = b.get('fixed') or OVERRIDES.get(b['id'].split(':')[0])
    if not o:
        return
    if 'style' in o:
        b['style'] = b['rear'] = LAYER[o['style']]
    if 'side' in o:
        b['side'] = LAYER[o['side']]
    if 'ground' in o:
        b['ground'] = LAYER.get(o['ground'], -1)
    if 'roofstyle' in o:
        b['roofstyle'] = LAYER[o['roofstyle']]
    for field, name in (('tint', 'tint'), ('roof_tint', 'rtint')):
        if field in o:
            b[name] = tuple(o[field])


def four_minarets(b, corners):
    """`minarets`: height of the four at the corners of a mosque of our own time; the general rule gives a large mosque two."""
    h = OVERRIDES.get(b['id'], {}).get('minarets')
    if h:
        c = b['poly'].centroid
        out = [1 + 1.3/math.dist(q, (c.x, c.y)) for q in corners]
        b['mq']['m'] = [[round(c.x+(q[0]-c.x)*k, 2), round(c.y+(q[1]-c.y)*k, 2), 2.2, h] for q, k in zip(corners, out)]


def once(rows):
    """Without the outlines drawn a second time and the houses hidden inside a larger one: their walls would flicker."""
    plain = [b for b in rows if not b.get('fixed') and not b.get('whole') and not b['mosque'] and not b.get('base')]
    if not plain:
        return rows
    shapes = np.array([b['poly'] for b in plain], dtype=object)
    area = sh.area(shapes)
    i, j = STRtree(shapes).query(sh.centroid(shapes), predicate='within')
    i, j = i[(i != j) & (area[j] >= area[i])], j[(i != j) & (area[j] >= area[i])]
    inside = sh.area(sh.intersection(shapes[i], shapes[j])) > .9 * area[i]
    drop = set()
    for k, m in zip(i[inside].tolist(), j[inside].tolist()):
        a, b = plain[k], plain[m]
        if k in drop or m in drop:
            continue
        if area[k] > .9 * area[m]:                      # the same house twice: the better described one stays
            drop.add(min((k, m), key=lambda n: (plain[n]['known'], plain[n].get('most') is not None, plain[n]['H'], n)))
        elif a['H'] <= b['H'] + .1 and b['known'] >= a['known']:
            drop.add(k)
    drop = {id(plain[k]) for k in drop}
    return [b for b in rows if id(b) not in drop]


def records(key):
    """[(tile, record)], rows for structures.py and the walls' neighbours of one town."""
    town = TOWNS[key]
    data = load(key)
    doubt(town, data['houses'])
    if town.get('outlines'):
        more = overture.rows(town, region(town), data)
        more = [h for h in more if not ground.surf(*h['poly'].centroid.coords[0])]
        data['houses'] += more
        print(key, len(more), 'outlines from Overture', flush=True)
    if town.get('infill', True):
        made = infill.rows(town, region(town), data['streets'], [h['poly'] for h in data['houses']], data['closed'])
        made = [h for h in made if not ground.surf(*h['poly'].centroid.coords[0])]
        data['houses'] += made
        print(key, len(made), 'houses along streets without mapped buildings', flush=True)
    city.QIBLA = qibla(town) + 1.2
    houses = [p for h in without_domes(data['houses']) for p in apply(h)]
    houses = use_parts(houses, data['parts'])
    rows, levels = [], defaultdict(list)
    for h in houses:
        poly = h['poly']
        if poly.area < 19:
            continue
        c = poly.centroid
        mh = (int(c.x // 1300), int(c.y // 1300))
        height, _, tagged = city.tagged_height(h['tags'], None if h.get('fixed') else poly.area)
        if tagged and not h.get('whole'):
            levels[mh, city.area_class(poly.area)].append(max(1., (height - .8) / city.FLOOR))
        rows.append(dict(h, cx=c.x, cz=c.y, area=poly.area, mh=mh,
                         mosque=uses.is_mosque(h['tags'], city) and poly.area > 35 and not h.get('whole')))
    if data['land'] and rows:
        centres = sh.points([(b['cx'], b['cz']) for b in rows])
        for k, j in zip(*STRtree(data['land']).query(centres, predicate='intersects')):
            if 'lu' not in rows[k] or data['uses'][j] == 'industrial':
                rows[k]['lu'] = data['uses'][j]
    for bins in levels.values():
        bins.sort()
    city.ZONES_LOCAL[:] = [(n, *local(lon, lat), r, tuple(prior)) for n, lon, lat, r, prior in town.get('zones', [])]
    city.HISTORIC_LOCAL[:] = [(q['name'], *local(q['lon'], q['lat']), q['radius'], tuple(q['storeys'][:2]), q['storeys'][2])
                              for q in town.get('quarters', []) if 'storeys' in q]
    piers = []
    for b in rows:
        b['mapped'] = mapped(b) if not b.get('fixed') and not b.get('whole') else None
    usual = storeys.Town(town['radius'], rows)
    storeys.pair(rows)
    uses.limit(rows, data['grounds'])
    for b in rows:
        if b.get('fixed'):
            h, mh, _ = city.tagged_height(b['tags'])
            b.update(H=h, base=mh, known=True, levels=max(1, round((h - .8) / city.FLOOR)))
        else:
            city.building_height(b, levels)
            if not b['known'] and not b['mosque'] and storeys.home(b) and not prior(b):
                n = usual.levels(b)
                b.update(levels=n, H=n*city.FLOOR + (.8 if n > 1 else .3) + .3*city.rnd01(b['id'], 'hj'))
            if b.get('most') and not b['known'] and not b['mosque'] and b['H'] > b['most']*city.FLOOR + 1.2:
                b.update(H=b['most']*city.FLOOR + .8, levels=b['most'])
            if town.get('low') and not b['known'] and not b['mosque'] and b['H'] > 6.5:
                b.update(H=6.5, levels=2)            # kiosks and guard houses of an excavation, not flats. ESTIMATE
            if ground.sea(b['cx'], b['cz']) and not b['known'] and not b['mosque'] and b['id'] != konak_pier.FERRY:
                b.update(H=5.4, levels=1)            # halls and cafés on piers
                piers.append(b)
    rows = once(rows)
    rows = [t for b in rows for t in podium(b)]
    flat = town.get('flat_roofs', 0)
    for start in range(0, len(rows), 8192):
        batch = rows[start:start+8192]
        shapes = sh.simplify([b['poly'] for b in batch], tolerance=.4, preserve_topology=True)
        for b, p, ri in zip(batch, shapes, city.min_rect_info(shapes)):
            b['p0'] = sh.geometry.polygon.orient(p, 1.)
            q = quarter_of(town, b['cx'], b['cz'])
            if q and q.get('hist'):
                b['district'] = 'Fatih'
            if b['mosque']:
                b['roof'] = {'t': 'flat'}
                b['mq'] = city.mosque_parts(b, ri, data['minarets'])
                four_minarets(b, ri[1])
            else:
                share = q.get('flat_roofs', flat) if q else flat
                if share and 'roof:shape' not in b['tags'] and city.rnd01(b['id'], 'fr') < share:
                    b['tags'] = {**b['tags'], 'roof:shape': 'flat'}
                if b.get('fixed') or b.get('whole') or p.interiors:
                    b['roof'] = {'t': 'flat'}
                else:
                    city.roof_shape(b, ri)
                if b['roof']['t'] != 'flat':
                    b['p0'] = sh.geometry.polygon.orient(b['poly'], 1.)
                    b['H'] = round(max(2.4, b['H'] - .5), 2)
            city.classify(b)
            facade(b)
            paint(b, q)
            finish(b)
    rows = [t for b in rows for t in dress(b)]
    if rows:
        tr_city.write_walls(rows, data['roads'], np.asarray(data['mains'], dtype=np.int8))
    out = []
    gone = tr_city.KONAK_REPLACEMENTS | tr_city.MISTRAL_REPLACEMENTS
    for b in rows:
        if b['id'].split(':')[0] in gone:           # with its roof parts
            continue
        # shells of one building share its anchor, so that they stay on one another on a slope
        b['ax'], b['az'] = b['cx'], b['cz']
        out.append(b)
    anchors = {}
    for b in out:
        whole = b['id'].split(':')[0] if ':' in b['id'] else b.get('whole')
        if whole:
            b['ax'], b['az'] = anchors.setdefault(whole, (b['ax'], b['az']))
    tiles = defaultdict(list)
    for b in out:
        i, j = math.floor(b['ax'] / city.T1), math.floor(b['az'] / city.T1)
        tiles[i, j].append(city.record(b, i, j))
    if konak_pier.TILE in tiles:
        tiles[konak_pier.TILE] = konak_pier.apply(tiles[konak_pier.TILE])
    data['rest'] += [(b['id'], {'man_made': 'pier', 'area': 'yes'}, *outline(b['poly'].buffer(3.5, join_style=2))) for b in piers]
    return dict(tiles), data['rest']


if __name__ == '__main__':
    import sys
    from collections import Counter
    import time
    for name in sys.argv[1:]:
        t = time.time()
        tiles, rest = records(name)
        rows = [r for v in tiles.values() for r in v]
        print(name, len(tiles), 'tiles', len(rows), 'shells', len(rest), 'other rows', round(time.time() - t), 's',
              'over 60 m:', sum(r['h'] > 60 for r in rows), Counter(r['roof']['t'] for r in rows))
