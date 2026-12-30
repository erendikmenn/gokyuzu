"""Fetch the small input windows once from the repository root. Never used in flight.

The textures use modified Copernicus Sentinel-2 data (2021), ESA WorldCover
https://registry.opendata.aws/esa-worldcover-vito-composites/ (CC BY 4.0)
and © OpenStreetMap contributors https://www.openstreetmap.org/copyright (ODbL).
Keep the existing cache for reproducible re-bakes. OSM snapshots change over time.
"""
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import rasterio as rio
from rasterio.session import DummySession
from rasterio.windows import Window

CACHE = Path('.cache/lagoon')
TILE = ('https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/N36/'
        'ESA_WorldCover_10m_2021_v200_N36E029_S2RGBNIR.tif')
BOUNDS = {'town': '36.532,29.090,36.570,29.147', 'fethiye': '36.598,29.08,36.645,29.150'}


def crop(path):
    with rio.Env(session=DummySession(), GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',
                 CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_TIMEOUT='40'), rio.open(TILE) as src:
        window = Window(1024, 4096, 1024, 2048)
        data = src.read(window=window)
        assert data.shape == (4, 2048, 1024)
        temp = path.with_suffix('.part')
        with rio.open(temp, 'w', driver='GTiff', width=1024, height=2048, transform=src.window_transform(window),
                      crs=src.crs, dtype=data.dtype, count=4, compress='deflate') as dst:
            dst.write(data)
        temp.replace(path)


def ways(path, bounds):
    query = (f'[out:json][timeout:60][bbox:{bounds}];'
             '(way["highway"];way["leisure"];way["natural"~"^(beach|sand)$"];'
             'way["amenity"="parking"];);out tags geom;')
    req = Request('https://overpass-api.de/api/interpreter', urlencode({'data': query}).encode(),
                  headers={'User-Agent': 'Irtifa-coast-baker/1.0'})
    with urlopen(req, timeout=90) as response:
        data = json.load(response)
    if data.get('remark') or not data.get('elements'):
        raise ValueError(data.get('remark', 'Empty coastal extract'))
    temp = path.with_suffix('.part')
    temp.write_text(json.dumps(data))
    temp.replace(path)


if __name__ == '__main__':
    CACHE.mkdir(parents=True, exist_ok=True)
    if not (CACHE/'fine.tif').exists():
        crop(CACHE/'fine.tif')
    for town, bbox in BOUNDS.items():
        if not (CACHE/(town+'.json')).exists():
            ways(CACHE/(town+'.json'), bbox)
