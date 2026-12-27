"""Build the opt-in Ölüdeniz scenery from the source crop and an OSM ways extract.

From the repo root run .cache/lagoon/.venv/bin/python tools/geo/tr/lagoon.py
Requires rasterio, pyproj, shapely, scipy, mapbox-earcut, numpy. No network in the game.
"""
import json
from pathlib import Path

import mapbox_earcut
import numpy as np
from pyproj import Transformer
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling
from scipy.ndimage import gaussian_filter, maximum_filter
from shapely import LineString, Polygon, box

SOURCE = Path('.cache/lagoon')
OUT = Path('assets/lagoon')
X, Z, WIDTH, PX = 21504, 494592, 4096, 2048
E, N = 665970.929, 4543471.274
GRID = from_origin(E+X, N-Z, WIDTH/PX, WIDTH/PX)
LOCAL = rasterio.Affine(WIDTH/PX, 0, X, 0, WIDTH/PX, Z)
PROJECT = Transformer.from_crs(4326, 32635, always_xy=True)
BOUNDS = box(X+8, Z+8, X+WIDTH-8, Z+WIDTH-8)
RNG = np.random.default_rng(350)


def imagery():
    data = np.zeros((4, PX, PX), np.float32)
    with rasterio.open(SOURCE/'fine.tif') as src:
        reproject(rasterio.band(src, [1, 2, 3, 4]), data, src_transform=src.transform, src_crs=src.crs,
                  dst_transform=GRID, dst_crs='EPSG:32635', resampling=Resampling.cubic, num_threads=1)
    r, g, b, nir = data
    # The near-infrared channel separates trees from grey rock and sandy areas.
    ndvi = (nir-r) / np.maximum(nir+r, 1)
    veg = np.clip((ndvi-.20)*2.1, 0, 1)
    tone = np.moveaxis(np.maximum(data[:3], 1), 0, -1)
    tone *= np.array([1.06, 1.04, 1.16], dtype=np.float32)
    tone = np.sqrt(tone*.00053)*184
    tone += (tone-gaussian_filter(tone, (3, 3, 0)))*.58
    tone *= 1 - veg[:, :, None]*np.array([.19, .12, .12], np.float32)
    return tone, veg, nir


def bake():
    OUT.mkdir(exist_ok=True)
    tone, veg, nir = imagery()
    streets, paths, zones, footprints, houses = [], [], [], [], []
    for way in json.loads((SOURCE/'town.json').read_text())['elements']:
        tags = way['tags']
        geo = way.get('geometry', [])
        if len(geo) < 2 or any(not p for p in geo):
            continue
        east, north = PROJECT.transform([p['lon'] for p in geo], [p['lat'] for p in geo])
        pts = [(round(x-E, 2), round(N-z, 2)) for x, z in zip(east, north)]
        if 'highway' in tags and 'tunnel' not in tags:
            kind = tags['highway']
            width = {'primary': 9, 'secondary': 8, 'tertiary': 7, 'residential': 5.2, 'unclassified': 5,
                     'service': 3.5, 'pedestrian': 3, 'track': 2.4, 'footway': 1.7, 'path': 1.3}.get(kind, 2)
            route = LineString(pts)
            if route.intersects(BOUNDS):
                if width >= 3.5:
                    streets.extend([(route.buffer(width*.5+1.1, quad_segs=2), 6),
                                    (route.buffer(width*.5, quad_segs=2), 7)])
                else:
                    paths.append((route.buffer(width*.5, quad_segs=2), 5))
        if len(pts) < 4 or pts[0] != pts[-1]:
            continue
        poly = Polygon(pts)
        if not poly.is_valid or not BOUNDS.intersects(poly):
            continue
        if tags.get('natural') in ('beach', 'sand'):
            zones.append((poly, 1))
        elif tags.get('leisure') == 'swimming_pool':
            zones.append((poly, 2))
        elif tags.get('amenity') == 'parking':
            zones.append((poly, 3))
        elif tags.get('leisure') in ('park', 'pitch', 'garden'):
            zones.append((poly, 4))
        elif 'building' in tags and tags['building'] != 'no' and BOUNDS.covers(poly) and 12 < poly.area < 18000:
            footprints.append((poly, 8))
            hull = poly.simplify(.42, preserve_topology=True)
            ring = np.array(hull.exterior.coords[:-1])
            if not 3 <= len(ring) <= 160:
                continue
            faces = mapbox_earcut.triangulate_float64(ring, np.uint32([len(ring)]))
            levels = tags.get('building:levels', '')
            floors = int(levels) if levels.isdigit() else (1 if poly.area < 70 else 2 + int(RNG.random() < .24))
            houses.append([min(5, max(1, floors)), ring.ravel().tolist(), faces.tolist()])
    ink = rasterize(zones+paths+streets+footprints, out_shape=(PX, PX), transform=LOCAL, dtype='uint8')
    peaks = RNG.random((PX, PX), dtype=np.float32)
    # Mapped wetlands, paths and buildings remain clear. Canopy positions are
    # an approximation based on the actual local vegetation index.
    ii, jj = np.where((maximum_filter(peaks, 5) == peaks) & (veg > .59) & (nir > 1250) &
                      (maximum_filter(ink, 4) == 0) & (peaks > .963))
    occupied = np.zeros((PX, PX), dtype=np.float32)
    occupied[ii, jj] = RNG.uniform(4, 16, len(ii))
    light = gaussian_filter(occupied, 1.25)
    tone *= (1+.28*light-.41*np.roll(light, (2, 2), axis=(0, 1)))[:, :, None]
    palette = [(0, 0, 0), (215, 192, 150), (46, 178, 193), (128, 127, 122), (96, 126, 66),
               (182, 155, 121), (176, 167, 144), (106, 106, 102), (178, 152, 129)]
    for k, color in enumerate(palette[1:], 1):
        mask = ink == k
        tone[mask] = .16*tone[mask]+.84*np.asarray(color)
    tone += RNG.normal(0, 3.5, ink.shape).astype(np.float32)[:, :, None]
    rgb = np.clip(tone, 13, 232).astype(np.uint8)
    with rasterio.open(OUT/'ground.webp', 'w', driver='WEBP', quality=92, width=PX, height=PX, dtype='uint8', count=3) as dst:
        dst.write(np.moveaxis(rgb, -1, 0))
    # Highest priority canopy around the lagoon, falling off toward remote slopes.
    priority = ((ii-950)**2+(jj-1030)**2) * RNG.uniform(.45, 1.6, len(ii))
    pick = np.argsort(priority)[:9800]
    trees = [[int(j*2+1), int(i*2+1), int(occupied[i, j])] for i, j in zip(ii[pick], jj[pick])]
    payload = {'origin': [X, Z], 'size': WIDTH, 'houses': houses, 'trees': trees,
               'credit': '© OpenStreetMap contributors, ODbL 1.0 • ESA WorldCover 2021 v200, CC BY 4.0'}
    (OUT/'objects.json').write_text(json.dumps(payload, separators=(',', ':')))
    print('buildings', len(houses), 'roads', len(streets)//2, 'paths', len(paths), 'trees', len(trees))


if __name__ == '__main__':
    bake()
