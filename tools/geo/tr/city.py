"""Prepare İstanbul-compatible mesh, collision and distant silhouette tiles for tr.

The regional renderer shares the original city shader and four LODs. A building and
its collision entry use the same footprint and anchor. Heights given in the OSM
extract have priority. Nearby tagged footprints provide missing storey estimates.
"""
from collections import defaultdict, Counter
import argparse
import json
import math
import os
from pathlib import Path
import shutil
import sys

import numpy as np
import shapely as sh
from shapely import Polygon, LineString, Point, STRtree

from common import CACHE, DATA, ROOT, OUT, local, dump
from osm import read
import konak_pier

os.environ['GEO_REGION'] = 'tr'
sys.path.insert(0, str(ROOT / 'tools/geo'))
CITY = OUT / 'city'
BASE = ROOT / 'assets/ist/city'
SKIP = {28241495, 28241501, 28241509, 28241510, 28241512, 267161020, 397750660,
        681425145, 457856263, 693303774, 693303775, 693303776, 882072895}
SITES = [
    (32.838, 39.9256, 120),  # Anıtkabir and courtyard
    (32.8607542, 39.9165722, 80),  # Kocatepe
    (27.1287, 38.4189, 27),  # Konak clock tower
]
# Keep the tagged tower surroundings in the neighbourhood survey so that a
# replacement model never changes height estimates for unrelated buildings.
KONAK_REPLACEMENTS = {'w401967283', 'w59869337'}  # Yalı Camii and Government House
# The two towers overlap three older shells. Their podium also includes the
# seven south-side shops on parcel 1304501846. Keep the next parcels intact.
MISTRAL_REPLACEMENTS = {'w1304501848', 'w1304501849', 'w866036578', 'w866036579', 'w866036580',
                        'w866036756', 'w866036757', 'w866036758', 'w866036759',
                        'w866036760', 'w866036761', 'w866036762'}
AREAS = {
    # centre and radius of the dense mesh. Continue on to the airport in a narrower belt.
    'ank': (32.849, 39.925, 15700, 'LTAC'),
    'izm': (27.143, 38.430, 13500, 'LTBJ'),
}


def region(code):
    lon, lat, radius, target = AREAS[code]
    centre = local(lon, lat)
    apt = next(a for a in json.loads((DATA / 'runways.json').read_text())['airports'] if a['icao'] == target)
    region = Point(*centre).buffer(radius).union(
        LineString([centre, (apt['center']['x'], apt['center']['z'])]).buffer(5000))
    sh.prepare(region)
    return region


def protected():
    # Keep generic buildings and trees out of airport meshes, final approach and the landmark sites.
    exc = json.loads((OUT / 'airports/exclusions.json').read_text())['airports']
    ids = {int(v[1:]) for a in exc.values() for v in a['osmIds'] if v[0] == 'w'}
    shapes = [Polygon(p).buffer(0) for a in exc.values() for p in a['zones']]
    shapes += [Point(*local(lon, lat)).buffer(r) for lon, lat, r in SITES]
    # Anıtkabir ceremony ground and Lion Road. Use the measured building axes
    # rather than a wide circular cut that would empty the whole park.
    centre = local(32.8380135, 39.9256354)
    h = math.radians(48.5)
    for u0, v0, u1, v1 in [(-56, -189, 56, -42), (-318, -125, -52, -109)]:
        shapes.append(Polygon([(centre[0] + u*math.cos(h) + v*math.sin(h),
                                centre[1] + u*math.sin(h) - v*math.cos(h))
                               for u, v in [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]]))
    for f in json.loads((DATA / 'runways.json').read_text())['airports']:
        if f['icao'] not in ('LTAC', 'LTBJ'):
            continue
        for r in f['runways']:
            for e in r['ends']:
                dx, dz = math.sin(math.radians(e['headingTrue'])), -math.cos(math.radians(e['headingTrue']))
                origin = (e['x'], e['z'])
                outer = (e['x'] - dx * 1350, e['z'] - dz * 1350)
                shapes.append(LineString((origin, outer)).buffer(145))
    mask = sh.union_all(shapes)
    sh.prepare(mask)
    return mask, ids | SKIP


def write_walls(rows, roads, main):
    # A façade probe per straight side. Processing the local district as a single STRtree
    # keeps shared walls culled even where two buildings belong to different tiles.
    polygons = [b['p0'] for b in rows]
    tree = STRtree(polygons)
    road_tree = STRtree(roads)
    heights = np.array([b['H'] for b in rows])
    for first in range(0, len(rows), 8192):
        pts, ref = [], []
        for i in range(first, min(first + 8192, len(rows))):
            b, g = rows[i], polygons[i]
            b.update(segs=[], edge={})
            for ri, r in enumerate([g.exterior, *g.interiors]):
                ring = []
                p = list(r.coords)
                for k, ((x, z), (u, v)) in enumerate(zip(p, p[1:])):
                    dx, dz = u-x, v-z
                    length = math.hypot(dx, dz)
                    if length < .05:
                        continue
                    points = min(8, max(1, math.ceil(length / 10)))
                    ring.append((k, points))
                    for j in range(points):
                        t = (j+.5) / points
                        pts.append((x+dx*t+.8*dz/length, z+dz*t-.8*dx/length))
                        ref.append((i, ri, k, j))
                b['segs'].append(ring)
        pp = sh.points(pts)
        nb = np.full(len(pp), -1.)
        ii, jj = tree.query(pp, predicate='intersects')
        mask = np.array([p[0] for p in ref])[ii] != jj
        np.maximum.at(nb, ii[mask], heights[jj[mask]])
        front = np.zeros(len(pp), np.int8)
        ri, rj = road_tree.query_nearest(pp, max_distance=16, all_matches=False)
        front[ri] = 1 + main[rj]
        for offset, (i, ri, k, j) in enumerate(ref):
            if nb[offset] > 0 or front[offset]:
                rows[i]['edge'][ri, k, j] = (round(nb[offset], 1), int(front[offset]))


def prepare(code, city):
    area = region(code)
    excluded, skip = protected()
    rows, roads, mains, land, uses = [], [], [], [], []
    levels = defaultdict(list)
    for oid, t, pts in read(code):
        lon, lat = pts[0]
        x, z = local(lon, lat)
        if not sh.contains_xy(area, x, z) or oid in skip:
            continue
        if t.get('highway') and t.get('highway') not in ('path', 'steps', 'footway', 'service', 'pedestrian'):
            roads.append(LineString(city.proj(pts)))
            mains.append(t['highway'] in city.MAIN_ROADS)
        if len(pts) < 4 or pts[0] != pts[-1]:
            continue
        if t.get('landuse') in ('residential', 'retail', 'industrial', 'commercial', 'port'):
            land.append(Polygon(city.proj(pts)).buffer(0))
            uses.append(t['landuse'])
        if t.get('building', 'no') in ('no', 'construction', 'ruins', 'roof', 'greenhouse'):
            continue
        poly = Polygon(city.proj(pts))
        if not poly.is_valid:
            poly = poly.buffer(0)
        if not isinstance(poly, Polygon) or poly.is_empty or poly.area < 19:
            continue
        centre = poly.centroid
        if excluded.intersects(poly):
            continue
        area_m = poly.area
        mh = (int(centre.x // 1300), int(centre.y // 1300))
        h, _, tagged = city.tagged_height(t, area_m)
        if tagged:
            levels[mh, city.area_class(area_m)].append(max(1., (h-.8)/city.FLOOR))
        rows.append(dict(id=f'w{oid}', poly=poly, cx=centre.x, cz=centre.y, area=area_m, tags=t, mh=mh,
                         mosque=city.is_mosque_tags(t) and area_m > 35))
    print(code, len(rows), 'buildings', len(roads), 'roads')
    centres = sh.points([(b['cx'], b['cz']) for b in rows])
    for k, j in zip(*STRtree(land).query(centres, predicate='intersects')):
        if 'lu' not in rows[k] or uses[j] == 'industrial':
            rows[k]['lu'] = uses[j]
    for bins in levels.values():
        bins.sort()
    # Distinct local priors for untagged apartment blocks and low-rise districts.
    city.ZONES_LOCAL[:] = [(name, *local(lon, lat), radius, prior) for name, lon, lat, radius, prior in [
        ('Bayraklı', 27.173, 38.455, 2200, (7, 2.1)), ('Alsancak', 27.140, 38.436, 1900, (6, 1.6)),
        ('Ulus', 32.860, 39.941, 1550, (2.8, 1.0)), ('Kızılay', 32.853, 39.920, 1700, (6, 1.4)),
        ('Söğütözü', 32.805, 39.913, 2200, (8, 3.1)),
    ]]
    # Preserve real heights, then derive a pitched roof or a civic dome using the shared atlas.
    for start in range(0, len(rows), 8192):
        batch = rows[start:start+8192]
        polys = sh.simplify([b['poly'] for b in batch], tolerance=.4, preserve_topology=True)
        for b, p, ri in zip(batch, polys, city.min_rect_info(polys)):
            city.building_height(b, levels)
            b['p0'] = sh.geometry.polygon.orient(p, 1.)
            if b['mosque']:
                b['roof'] = {'t': 'flat'}
                b['mq'] = city.mosque_parts(b, ri, [])
            else:
                city.roof_shape(b, ri)
                if b['roof']['t'] != 'flat':
                    b['p0'] = sh.geometry.polygon.orient(b['poly'], 1.)
                    b['H'] = round(max(2.4, b['H']-.5), 2)
            city.classify(b)
    print(code, 'profiles', Counter(b['roof']['t'] for b in rows), 'mosques', sum(b['mosque'] for b in rows))
    write_walls(rows, roads, np.asarray(mains, dtype=np.int8))
    tiles = defaultdict(list)
    for b in rows:
        if b['id'] in KONAK_REPLACEMENTS or b['id'] in MISTRAL_REPLACEMENTS:
            continue
        b['ax'], b['az'] = b['cx'], b['cz']
        tiles[math.floor(b['ax'] / city.T1), math.floor(b['az'] / city.T1)].append(b)
    index = []
    for (i, j), items in sorted(tiles.items()):
        records = [city.record(b, i, j) for b in items]
        if (i, j) == konak_pier.TILE:
            records = konak_pier.apply(records)
        dump(Path(city.TILES) / f'L1_{i}_{j}.json',
             dict(tile=[i, j], size=city.T1, origin=[i*city.T1, j*city.T1], buildings=records))
        index.append(dict(i=i, j=j, n=len(records)))
    print(code, 'wrote', len(index), 'sectors')
    return index


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('stage', choices=['prepare', 'blocks', 'obstacles', 'all'], nargs='?', default='all')
    stage = parser.parse_args().stage
    shutil.copytree(BASE / 'atlas', CITY / 'atlas', dirs_exist_ok=True)
    import city_ist as city
    Path(city.OBST).mkdir(parents=True, exist_ok=True)
    Path(city.TILES).mkdir(parents=True, exist_ok=True)
    if stage in ('prepare', 'all'):
        index = prepare('ank', city) + prepare('izm', city)
        dump(Path(city.TILES) / 'index_L1.json', index)
        keep = {f"L1_{r['i']}_{r['j']}.json" for r in index}
        for file in Path(city.TILES).glob('L1_*.json'):
            if file.name not in keep:
                file.unlink()
    if stage in ('obstacles', 'all'):
        city.write_all_obstacles()
    if stage in ('blocks', 'all'):
        city.write_far()


if __name__ == '__main__':
    main()
