"""Complete the clipped A10/A11 exits in the original Istanbul airport pack.

GEO_REGION=ist python tools/geo/airports_ltfj_east.py survey.json
Use the original assets/ist/airports/ltfj.{json,bin} and an OSM "out geom"
file, e.g. this Overpass query (also a subset of a fresh airports_fetch):

[out:json][date:"2026-12-28T18:14:15Z"];
(way(id:1012600084,1012600085,1012600094,1308261668,1431388371,1431388372);
 node(id:12921400768,12921400769,12921400770,12921400771););
out geom;

No edits to the shared pack. Rebuild only its east end with the original
widths, fillets, centre/edge lines, runway holds, ILS ladders and lights.
A new full airport build includes these ways directly and needs no delta.
"""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from airports_build import Airport, L_TWY_B, L_TWY_G
from airports_lib import Mesh, OUT, ROOT, YELLOW, dedupe
from geo import REGION_ID, lonlat_to_local

WAYS = (1012600084, 1012600085, 1012600094, 1308261668, 1431388371, 1431388372)
HOLDS = (12921400768, 12921400769, 12921400770, 12921400771)
SECTION = box(30880, 13080, 31175, 13460)
ORIGINAL = 'e2000ffaa0bbcd58145a520bf374e1d7a35d14f7b19fa82b2e08ca05f94b606e'


def generate(survey):
    assert REGION_ID == 'ist'
    raw = Path(OUT, 'ltfj.bin').read_bytes()
    assert hashlib.sha256(raw).hexdigest() == ORIGINAL
    meta = json.loads(Path(OUT, 'ltfj.json').read_bytes())
    origin = np.array(meta['origin'])

    def array(key, n=1):
        off, length, dtype = meta['arrays'][key]
        kind = {'f32': '<f4', 'u16': '<u2', 'u8': 'u1'}[dtype]
        return np.frombuffer(raw, kind, count=length, offset=off).reshape(-1, n)

    def xy(point):
        return lonlat_to_local(point['lon'], point['lat'])

    apt = Airport('LTFJ', {'leading_zero': True})
    assert apt.origin == tuple(origin)
    apt.rw_union = unary_union([r.poly() for r in apt.rf])
    points = array('surf.blast.p', 2) + origin
    apt.blast_union = unary_union([triangle(points, face) for face in array('surf.blast.i', 3)])
    osm = {(o['type'], o['id']): o for o in survey['elements']}
    taxi = []
    for ident in WAYS:
        way = osm['way', ident]
        assert way['tags']['aeroway'] == 'taxiway'
        line = LineString([xy(p) for p in way['geometry']])
        taxi.append((line.intersection(SECTION.buffer(50)), 23.0, way['tags'].get('ref', '')))
    apt.build_ground(taxi, [])
    apt.build_holds([], [(xy(osm['node', i]), osm['node', i]['tags']) for i in HOLDS])

    def section(key, src):
        paint = key == 'marks'
        mesh = Mesh(('c',) if paint else ())
        points = array(key + '.p', 2) + origin
        faces = array(key + '.i', 3)
        colors = array('marks.c') if paint else None
        remove = []
        # Preserve the western part of every triangle straddling the join.
        # White runway paint, runway surfaces and approach lighting stay put.
        for i in np.flatnonzero(points[faces, 0].max(axis=1) >= SECTION.bounds[0]):
            face = faces[i]
            if paint and colors[face[0], 0] != YELLOW:
                continue
            poly = triangle(points, face)
            if not SECTION.intersects(poly):
                continue
            remove.append(int(i))
            mesh.add_polygon(poly.difference(SECTION), c=YELLOW)
        for face in np.asarray(src.i).reshape(-1, 3):
            poly = triangle(src.p, face)
            if not SECTION.intersects(poly):
                continue
            color = src.attrs['c'][face[0]] if paint else 0
            mesh.add_polygon(poly.intersection(SECTION), c=color)
        dedupe(mesh)
        # Centimetres, as in the original vertex deduplication. Cull
        # sub-centimetre slivers that would collapse at that precision.
        p = np.rint((np.asarray(mesh.p) - origin) * 100).astype(np.int64)
        idx = np.asarray(mesh.i).reshape(-1, 3)
        a, b, c = p[idx].transpose(1, 0, 2)
        keep = (b[:, 1]-a[:, 1])*(c[:, 0]-a[:, 0]) > (b[:, 0]-a[:, 0])*(c[:, 1]-a[:, 1])
        return dict(remove=remove, p=p.ravel().tolist(), i=idx[keep].ravel().tolist(),
                    **({'c': mesh.attrs['c']} if paint else {}))

    def inside(x, z):
        return SECTION.contains(Point(x, z))

    def relative(x, z, *attrs):
        return [round(x-origin[0], 2), round(z-origin[1], 2), *attrs]

    pos, types = array('lights.pos', 3), array('lights.type')
    return {
        'taxiway': section('surf.taxiway', apt.surf['taxiway']),
        'shoulder': section('surf.shoulder', apt.surf['shoulder']),
        'marks': section('marks', apt.marks),
        'oldLights': [i for i, p in enumerate(pos) if types[i, 0] in (L_TWY_B, L_TWY_G) and inside(*(p[:2]+origin))],
        'lights': [relative(x, z, h, t, -1 if np.isnan(a) else round(a, 1), param, mode)
                   for x, z, h, t, a, param, mode in apt.lights if inside(x, z)],
        'oldFixtures': [i for i, p in enumerate(array('fixtures', 3)) if p[2] == 1 and inside(*(p[:2]+origin))],
        'fixtures': [relative(x, z, v) for x, z, v in apt.fixtures if inside(x, z)],
        'signs': apt.signs,
    }


def triangle(points, face):
    return Polygon([points[i] for i in face])


if __name__ == '__main__':
    patch = generate(json.loads(Path(sys.argv[1]).read_bytes()))
    # Use the same terrain fitting pass as the original airport build.
    tool = Path(__file__).with_name('airport-ltfj-east.mjs')
    fitted = subprocess.run(['node', str(tool)], input=json.dumps(patch), stdout=subprocess.PIPE,
                            check=True, text=True)
    patch = json.loads(fitted.stdout)
    target = Path(ROOT, 'src/world-sf/ltfj-east-data.js')
    with target.open('w') as out:
        print('// Generated by tools/geo/airports_ltfj_east.py. © OpenStreetMap contributors, ODbL 1.0.', file=out)
        print('// https://www.openstreetmap.org/copyright · 2026-12-28 A10/A11 survey.', file=out)
        print('export const east = {', file=out)
        for key, value in patch.items():
            print('  ' + key + ': ' + json.dumps(value, separators=(',', ':'), allow_nan=False) + ',', file=out)
        print('};', file=out)
