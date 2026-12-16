"""Bounded, nested areas for selective geometry and image refinement."""
from functools import lru_cache

import shapely as sh

from sector import X, Z, SIZE
from common import local
from shoreline import sea
from survey import read


def window(west, south, east, north):
    return sh.box(*local(west, north), *local(east, south))


def discs(locations):
    return sh.union_all([sh.Point(*local(lon, lat)).buffer(r) for lon, lat, r in locations])


@lru_cache(None)
def shoreline():
    return sea().boundary.intersection(window(26.968, 37.972, 27.204, 38.09))


@lru_cache(None)
def towns():
    urban = discs([
        (26.991, 38.075, 1250), (27.018, 38.074, 1810), (27.014, 38.086, 920),  # Gümüldür
        (27.05558, 38.04991, 1570), (27.084, 38.030, 950),  # Orta and Çukuraltı
        (27.12549, 38.01410, 1760), (27.186, 38.023, 930),  # Cumhuriyet and Ahmetbeyli
        (27.132, 38.253, 2110), (27.141, 38.245, 1280)  # Menderes
    ])
    built = shoreline().buffer(1350).union(urban)
    return built.intersection(window(26.968, 37.975, 27.210, 38.266))


@lru_cache(None)
def layers():
    # The inland road gets a continuous image corridor. Building generation
    # uses only towns(), with no infill along the intercity routes.
    roads = [sh.LineString([local(*p) for p in pts]) for _, tags, pts in read()
             if tags.get('name') == 'Menderes-Gümüldür Yolu' and len(pts) > 1]
    road = sh.union_all(roads).intersection(window(26.99, 38.06, 27.145, 38.256))
    centre = towns()
    beach = shoreline()
    sites = discs([
        (26.9954, 38.06755, 380), (27.0140, 38.0571, 305), (27.0187, 38.0742, 255),
        (27.0006, 38.0657, 226), (27.0466, 38.0512, 272), (27.0513, 38.0475, 264),
        (27.0556, 38.0499, 355), (27.0611, 38.0378, 294), (27.0712, 38.0300, 222),
        (27.0731, 38.0253, 260), (27.0888, 38.0182, 234),
        (27.0968, 38.0173, 345), (27.1056, 38.0101, 385), (27.1099, 38.0063, 202),
        (27.1254, 38.0142, 310), (27.1335, 37.9903, 340)
    ])
    geom = {
        8: sh.box(X, Z+16384, X+SIZE, Z+SIZE),
        9: centre.buffer(4700).union(road.buffer(2800)),
        10: centre.buffer(2200).union(road.buffer(1050)),
        11: centre.buffer(240),
        12: beach.buffer(72).union(sites)
    }
    imagery = {
        7: geom[8],
        8: geom[9].buffer(1900),
        9: geom[10].buffer(800),
        10: geom[11].buffer(540).union(road.buffer(380)),
        11: beach.buffer(533).union(sites.buffer(595)).union(discs([(27.132, 38.2529, 950)])),
        12: sites
    }
    for p in [*geom.values(), *imagery.values()]:
        sh.prepare(p)
    return geom, imagery
