"""Public terrain inputs for the whole country. All downloads stay in TR_CACHE, never in the game.

Copernicus GLO-90 and GLO-30 DEM • https://registry.opendata.aws/copernicus-dem/
SRTM 1 arc second (public domain, NASA/USGS) in the AWS Terrain Tiles, for the five cells around Armenia that
Copernicus GLO-30 does not publish • https://registry.opendata.aws/terrain-tiles/
ESA WorldCover RGBNIR (2021) • https://registry.opendata.aws/esa-worldcover-vito-composites/
OSM land polygons • https://osmdata.openstreetmap.de/data/land-polygons.html
EMODnet Bathymetry DTM • https://emodnet.ec.europa.eu/en/bathymetry
OurAirports • https://ourairports.com/data/
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import math
import time
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.session import DummySession
from rasterio.windows import Window
import requests

from common import CACHE, SURVEYS

# A generic client name: requests carry nothing about the project.
HEADERS = {'User-Agent': 'terrain-bake/1.0'}
PUBLIC = dict(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_USERAGENT=HEADERS['User-Agent'],
              GDAL_HTTP_RETRY_DELAY=2, GDAL_HTTP_MAX_RETRY=3, AWS_NO_SIGN_REQUEST='YES',
              CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif')
# Whole degrees (south, west, north, east). Inside COUNTRY the 30 m DEM and the 40 m overview of the composite, around
# it 90 m / 160 m: the silhouettes of the neighbours. The native 10 m composite is read per block while the
# photography is baked (regional.py) and is never kept.
COVERAGE = (31, 21, 46, 49)
COUNTRY = (34, 25, 43, 45)
SRTM = {(39, 44), (40, 43), (40, 44), (41, 43), (41, 44)}


def fetch(url, dest, allow_missing=False):
    dest = Path(dest)
    if dest.exists():
        return
    with requests.get(url, timeout=90, headers=HEADERS, stream=True) as r:
        if allow_missing and r.status_code == 404:
            return  # the DEM excludes 1° blocks that are entirely sea
        r.raise_for_status()
        tmp = dest.with_suffix('.part')
        with tmp.open('wb') as f:
            for chunk in r.iter_content(256 * 1024):
                f.write(chunk)
        tmp.replace(dest)


def country_tile(lat, lon):
    s, w, n, e = COUNTRY
    return s <= lat < n and w <= lon < e


def survey_tile(lat, lon):
    return any(lat < n and lat + 1 > s and lon < e and lon + 1 > w for s, w, n, e in SURVEYS.values())


def dem(lat, lon):
    res = 30 if country_tile(lat, lon) else 90
    stem = f'Copernicus_DSM_COG_{res // 3}_N{lat:02}_00_E{lon:03}_00_DEM'
    url = f'https://copernicus-dem-{res}m.s3.amazonaws.com/{stem}/{stem}.tif'
    dest = CACHE / 'dem' / f'{lat}_{lon}.tif'
    if (lat, lon) in SRTM:
        srtm(lat, lon, dest)
    else:
        fetch(url, dest, allow_missing=True)


def srtm(lat, lon, dest):
    if dest.exists():
        return
    raw = CACHE / 'dem' / f'{lat}_{lon}.hgt.gz'
    fetch(f'https://s3.amazonaws.com/elevation-tiles-prod/skadi/N{lat:02}/N{lat:02}E{lon:03}.hgt.gz', raw)
    a = np.frombuffer(gzip.decompress(raw.read_bytes()), '>i2').reshape(3601, 3601)[:3600, :3600].astype('float32')
    if a.min() < -500:
        raise ValueError(f'Voids in {raw}')
    tmp = dest.with_suffix('.part')
    with rasterio.open(tmp, 'w', driver='GTiff', count=1, dtype='float32', width=3600, height=3600, crs='EPSG:4326',
                       transform=rasterio.Affine(1/3600, 0, lon-1/7200, 0, -1/3600, lat+1+1/7200), compress='deflate') as dst:
        dst.write(a, 1)
    tmp.replace(dest)


def read_composite(src, dest, factor, window=None):
    if dest.exists():
        return
    wnd = window or Window(0, 0, src.width, src.height)
    size = (4, int(wnd.height) // factor, int(wnd.width) // factor)
    a = src.read(window=wnd, out_shape=size, resampling=Resampling.nearest)
    if not a.any():
        raise ValueError(f'Empty RGB composite {dest}')
    trans = src.window_transform(wnd) * rasterio.Affine.scale(factor)
    tmp = dest.with_suffix('.part')
    with rasterio.open(tmp, 'w', driver='GTiff', count=4, dtype=a.dtype, width=size[2], height=size[1],
                       transform=trans, crs=src.crs, tiled=True, compress='deflate', predictor=2) as dst:
        dst.write(a)
    tmp.replace(dest)


def satellite(lat, lon):
    stem = f'ESA_WorldCover_10m_2021_v200_N{lat:02}E{lon:03}_S2RGBNIR.tif'
    url = f'https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/N{lat:02}/{stem}'
    dest = CACHE / 'rgb' / f'{lat}_{lon}.tif'
    near = survey_tile(lat, lon)
    crop = CACHE / 'rgb' / f'{lat}_{lon}_fine.tif'
    if dest.exists() and (not near or crop.exists()):
        return
    # A completely marine block may have no composite.
    if requests.head(url, timeout=20, headers=HEADERS).status_code == 404:
        return
    with rasterio.Env(session=DummySession(), **PUBLIC), rasterio.open(url) as src:
        if 'B04 (Red)' not in src.tags()['bands'] or src.shape != (12000, 12000):
            raise ValueError('Unexpected RGB band order or grid ' + stem)
        read_composite(src, dest, 4 if country_tile(lat, lon) else 16)
        if near:
            for s, w, n, e in SURVEYS.values():
                if lat >= n or lat + 1 <= s or lon >= e or lon + 1 <= w:
                    continue
                # Align to the source's 1024² COG blocks, cache just the 10 m city windows.
                x0, y0 = max(0, math.floor((w-lon)*12000/1024)*1024), max(0, math.floor((lat+1-n)*12000/1024)*1024)
                x1, y1 = min(12000, math.ceil((e-lon)*12000/1024)*1024), min(12000, math.ceil((lat+1-s)*12000/1024)*1024)
                read_composite(src, crop, 1, Window(x0, y0, x1-x0, y1-y0))


def land():
    """OSM land polygons (the coast of every country in one consistent layer)."""
    fetch('https://osmdata.openstreetmap.de/download/land-polygons-split-4326.zip', CACHE / 'land.zip')


def bathymetry(lat, lon):
    """EMODnet DTM mean at a tenth of its 1/16 minute grid (about 1 km), one degree a request."""
    url = ('https://ows.emodnet-bathymetry.eu/wcs?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=emodnet__mean'
           f'&FORMAT=image/tiff&SUBSET=Lat({lat},{lat+1})&SUBSET=Long({lon},{lon+1})&SCALEFACTOR=0.1')
    fetch(url, CACHE / 'sea' / f'{lat}_{lon}.tif', allow_missing=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('stage', choices=['dem', 'satellite', 'runways', 'land', 'sea', 'all'], nargs='?', default='all')
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    for p in ['dem', 'rgb', 'sea']:
        (CACHE / p).mkdir(parents=True, exist_ok=True)
    jobs = []
    south, west, north, east = COVERAGE
    if args.stage in ['all', 'runways']:
        fetch('https://ourairports.com/data/runways.csv', CACHE / 'runways.csv')
    if args.stage in ['all', 'land']:
        land()
    if args.stage in ['all', 'sea']:
        jobs.extend((bathymetry, lat, lon) for lat in range(33, 44) for lon in range(23, 42))
    for stage in (dem, satellite):
        if args.stage in [stage.__name__, 'all']:
            jobs.extend((stage, lat, lon) for lat in range(south, north) for lon in range(west, east))

    def run(job):
        stage, lat, lon = job
        for attempt in range(4):
            try:
                stage(lat, lon)
                print(stage.__name__, lat, lon, flush=True)
                return True
            except (OSError, requests.RequestException, ValueError) as e:
                print('Retry', stage.__name__, lat, lon, str(e)[:240], flush=True)
                time.sleep(2 ** attempt)
        return False

    with ThreadPoolExecutor(args.workers) as pool:
        if not all(list(pool.map(run, jobs))):
            raise SystemExit('Some source tiles failed. Rerun to retry missing entries.')


if __name__ == '__main__':
    main()
