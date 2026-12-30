"""Build the opt-in Ölüdeniz and Fethiye ground textures from the source crop and an OSM ways extract.

From the repo root with the geo environment activated:
  python tools/geo/tr/lagoon_source.py
  python tools/geo/tr/lagoon.py oludeniz
  python tools/geo/tr/lagoon.py fethiye
Serve assets/lagoon/*.webp on the same origin. Use map=tr&look=cinema&terrainExp=atlas&lagoon=1.
Keep the ESA WorldCover and OpenStreetMap credits in lagoon_source.py with distributed textures.
Requires rasterio, pyproj, shapely, scipy, numpy. No network to third-party sources in the game.
"""
import json
from pathlib import Path

import sys
import numpy as np
from pyproj import Transformer
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling
from scipy.ndimage import gaussian_filter
from shapely import LineString, Polygon, box

SOURCE = Path('.cache/lagoon')
OUT = Path('assets/lagoon')
TOWN = sys.argv[1] if len(sys.argv) > 1 else 'oludeniz'
X, Z = {'oludeniz': (21504, 494592), 'fethiye': (21504, 486400)}[TOWN]
WIDTH, PX = 4096, 2048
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
    streets, paths, zones = [], [], []
    source = SOURCE/('town.json' if TOWN == 'oludeniz' else 'fethiye.json')
    for way in json.loads(source.read_text())['elements']:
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
    ink = rasterize(zones+paths+streets, out_shape=(PX, PX), transform=LOCAL, dtype='uint8')
    # Correlated near-infrared variation at several scales breaks up the
    # smooth canopy without planting a repeated dot pattern on rocky slopes.
    shade = RNG.standard_normal(ink.shape, dtype=np.float32)
    field = np.zeros_like(shade)
    for sigma, weight in ((.82, .57), (1.85, .32), (3.8, .18)):
        layer = gaussian_filter(shade, sigma)
        field += layer * (weight / max(.01, layer.std()))
    clumps = np.tanh(.95*field)
    lit = clumps - np.roll(clumps, (1, 1), axis=(0, 1))
    mask = np.clip((veg-.08)*1.17, 0, 1) * np.clip((nir-740)/900, 0, 1)
    tone *= (1 + (.18*lit + .088*clumps)*mask)[:, :, None]
    palette = [(0, 0, 0), (226, 208, 175), (46, 178, 193), (128, 127, 122), (96, 126, 66),
               (182, 155, 121), (176, 167, 144), (109, 109, 105)]
    for k, color in enumerate(palette[1:], 1):
        mask = ink == k
        weight = .52 if k in (5, 6, 7) else .76
        tone[mask] = (1-weight)*tone[mask]+weight*np.asarray(color)
    # Local contrast follows the original reflectance at roof/field scale.
    base = gaussian_filter(tone, (1.65, 1.65, 0))
    tone += .35*(tone-base)
    tone += RNG.normal(0, 3.5, ink.shape).astype(np.float32)[:, :, None]
    rgb = np.clip(tone, 13, 232).astype(np.uint8)
    with rasterio.open(OUT/(TOWN+'.webp'), 'w', driver='WEBP', quality=92, width=PX, height=PX, dtype='uint8', count=3) as dst:
        dst.write(np.moveaxis(rgb, -1, 0))
    print(TOWN, 'roads', len(streets)//2, 'paths', len(paths), 'zones', len(zones))


if __name__ == '__main__':
    bake()
