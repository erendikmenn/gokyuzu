"""One exact marine polygon for terrain, beaches, planting and the town model."""
from functools import lru_cache

import shapely as sh
from shapely.ops import polygonize

from sector import X, Z, SIZE
from common import local
from survey import read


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
    return marine_polygon(lines, sh.box(X, Z, X+SIZE, Z+SIZE), sh.Point(*local(27.012, 38.018)))
