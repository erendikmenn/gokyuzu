"""Public regional terrain inputs. All downloads stay in TR_CACHE, never in the game.

Copernicus GLO-90 and GLO-30 DEM • https://registry.opendata.aws/copernicus-dem/
ESA WorldCover RGBNIR (2021) • https://registry.opendata.aws/esa-worldcover-vito-composites/
OurAirports • https://ourairports.com/data/
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import math
import time
from pathlib import Path

import rasterio
from rasterio.enums import Resampling
from rasterio.session import DummySession
from rasterio.windows import Window
import requests

from common import CACHE, SURVEYS

HEADERS = {'User-Agent': 'gokyuzu-regional-bake/1.0'}
PUBLIC = dict(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_USERAGENT=HEADERS['User-Agent'],
              GDAL_HTTP_RETRY_DELAY=2, GDAL_HTTP_MAX_RETRY=3, AWS_NO_SIGN_REQUEST='YES',
              CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif')
# Coverage includes a margin outside the active region. Lower resolution elsewhere
# keeps the distant silhouettes around high-altitude approaches.
COVERAGE = (36, 25, 43, 36)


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


def survey_tile(lat, lon):
    return any(lat < n and lat + 1 > s and lon < e and lon + 1 > w for s, w, n, e in SURVEYS.values())


def dem(lat, lon):
    res = 30 if survey_tile(lat, lon) else 90
    stem = f'Copernicus_DSM_COG_{res // 3}_N{lat:02}_00_E{lon:03}_00_DEM'
    url = f'https://copernicus-dem-{res}m.s3.amazonaws.com/{stem}/{stem}.tif'
    fetch(url, CACHE / 'dem' / f'{lat}_{lon}.tif', allow_missing=True)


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
        read_composite(src, dest, 4 if 37 <= lat <= 41 and 26 <= lon <= 33 else 16)
        if near:
            for s, w, n, e in SURVEYS.values():
                if lat >= n or lat + 1 <= s or lon >= e or lon + 1 <= w:
                    continue
                # Align to the source's 1024² COG blocks, cache just the 10 m city windows.
                x0, y0 = max(0, math.floor((w-lon)*12000/1024)*1024), max(0, math.floor((lat+1-n)*12000/1024)*1024)
                x1, y1 = min(12000, math.ceil((e-lon)*12000/1024)*1024), min(12000, math.ceil((lat+1-s)*12000/1024)*1024)
                read_composite(src, crop, 1, Window(x0, y0, x1-x0, y1-y0))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('stage', choices=['dem', 'satellite', 'runways', 'all'], nargs='?', default='all')
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    for p in ['dem', 'rgb']:
        (CACHE / p).mkdir(parents=True, exist_ok=True)
    jobs = []
    south, west, north, east = COVERAGE
    if args.stage in ['all', 'runways']:
        fetch('https://ourairports.com/data/runways.csv', CACHE / 'runways.csv')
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
