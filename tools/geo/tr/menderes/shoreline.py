"""One exact marine polygon for terrain, beaches, planting and the town model."""
from functools import lru_cache

import shapely as sh
from shapely.ops import polygonize

from sector import X, Z, SIZE
from common import local
from survey import read

GUMULDUR = (279974500, 279974501, 279974502)  # surveyed breakwaters, west to east
OZDERE = 457192244  # harbour boundary, includes the water inside the arms


@lru_cache(None)
def harbours():
    return {i: sh.Polygon([local(*p) for p in pts]).buffer(0)
            for i, _, pts in read() if i in (*GUMULDUR, OZDERE)}


def marine_polygon(lines, bounds, sample):
    # The Aegean cuts across two sides of this grid. The other polygon encloses
    # the mainland. Keeping all interior rings also preserves the rocky islets.
    parts = polygonize(sh.union_all([bounds.boundary, *lines]))
    polygon = next((p for p in parts if p.contains(sample)), None)
    if polygon is None or not .15 < polygon.area/bounds.area < .25:
        raise ValueError('Open or missing Menderes coastline. Check the OSM extract.')
    sh.prepare(polygon)
    return polygon


@lru_cache(None)
def sea():
    lines = [sh.LineString([local(*p) for p in pts]) for _, t, pts in read()
             if t.get('natural') == 'coastline']
    sea = marine_polygon(lines, sh.box(X, Z, X+SIZE, Z+SIZE), sh.Point(*local(27.012, 38.018)))
    # Özdere's entrance is already cut into the coast. Gümüldür's three
    # breakwaters were drawn over open water as separate OSM polygons.
    sea = sea.difference(sh.union_all([harbours()[i] for i in GUMULDUR]))
    sh.prepare(sea)
    return sea
