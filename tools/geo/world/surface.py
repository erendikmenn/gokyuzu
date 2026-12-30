"""Local-only visual terrain source. Run from repo root in the geo Python environment.
Uses modified Copernicus Sentinel-2 imagery, ESA WorldCover 2021 RGBNIR (CC BY 4.0).
https://registry.opendata.aws/esa-worldcover-vito-composites/
Natural Earth shaded relief and water (public domain) is the always-resident overview.
"""
import argparse
import gzip
import re
import threading
import time
import warnings
import zipfile
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np
import rasterio as rio
from rasterio.session import DummySession
from rasterio.windows import Window
from scipy.ndimage import gaussian_filter

ROOT = Path('.cache/global')
CACHE = ROOT/'v1'
SIZE = 512
SCALE = (1, 4, 20)
MAX = 768 * 1024 * 1024
pool = ThreadPoolExecutor(max_workers=3)
lock = threading.Lock()
requests = {}
missing = {}
warnings.filterwarnings('ignore', category=rio.errors.NotGeoreferencedWarning)


def source(lat, lon):
    band = f'{"N" if lat >= 0 else "S"}{abs(lat):02d}'
    tile = band + f'{"E" if lon >= 0 else "W"}{abs(lon):03d}'
    return (f'https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/{band}/'
            f'ESA_WorldCover_10m_2021_v200_{tile}_S2RGBNIR.tif')


def write(path, data, quality):
    path.parent.mkdir(exist_ok=True, parents=True)
    tmp = path.with_suffix('.part')
    with rio.open(tmp, 'w', driver='WEBP', width=data.shape[2], height=data.shape[1],
                  count=3, dtype='uint8', quality=quality) as out:
        out.write(data)
    tmp.replace(path)


def overview():
    # https://naturalearth.s3.amazonaws.com/50m_raster/NE1_50M_SR_W.zip
    archive = ROOT/'ne.zip'
    with zipfile.ZipFile(archive) as z:
        tif = next(s for s in z.namelist() if s.endswith('.tif') and not s.startswith('__'))
    with rio.open(f'zip://{archive.resolve()}!{tif}') as f:
        data = f.read([1, 2, 3], out_shape=(3, 2048, 4096), resampling=rio.enums.Resampling.bilinear)
    write(ROOT/'earth.webp', data, 88)


def color(bands):
    r, g, b, nir = bands
    vegetation = np.clip(((nir-r) / np.maximum(nir+r, 1)-.2)*2.1, 0, 1)
    water = (np.clip((g-nir)/np.maximum(g+nir, 1)*2.2, 0, 1)
             * np.clip((1050-nir)/600, 0, 1))
    water = np.where((r+g+b+nir) == 0, 1., water)
    rgb = np.sqrt(bands[:3] * np.array([1.06, 1.04, 1.16], np.float32)[:, None, None] * .00053)*184
    rgb *= 1 - vegetation*np.array([.19, .12, .12], np.float32)[:, None, None]
    rgb += .66*(rgb-gaussian_filter(rgb, (0, 1.7, 1.7)))
    sea = np.array([11, 58, 82], np.float32)[:, None, None] + np.clip(g/850, 0, 1)*np.array(
        [12, 83, 63], np.float32)[:, None, None]
    return np.clip(rgb*(1-water)+sea*water, 7, 242).astype('uint8')


def elevation(x, y, path):
    """One degree in half floats, north to south. GLO-90 is absent on open ocean."""
    lat, lon = 89-y, x-180
    name = (f'Copernicus_DSM_COG_30_{"N" if lat >= 0 else "S"}{abs(lat):02d}_00_'
            f'{"E" if lon >= 0 else "W"}{abs(lon):03d}_00_DEM')
    url = f'https://copernicus-dem-90m.s3.amazonaws.com/{name}/{name}.tif'
    if missing.get(url, 0) > time.monotonic():
        return None
    try:
        with rio.Env(session=DummySession(), GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',
                     CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_TIMEOUT='25',
                     GDAL_HTTP_CONNECTTIMEOUT='6'), rio.open(url) as f:
            data = f.read(1, out_shape=(1200, 1200), resampling=rio.enums.Resampling.bilinear)
    except rio.errors.RasterioIOError as exc:
        missing[url] = time.monotonic() + (3600 if '404' in str(exc) else 20)
        return None
    values = np.clip(np.nan_to_num(data), -450, 8900).astype('<f2')
    path.parent.mkdir(exist_ok=True, parents=True)
    tmp = path.with_suffix('.part')
    tmp.write_bytes(gzip.compress(values.tobytes(), compresslevel=2, mtime=0))
    tmp.replace(path)
    return path


def bake(n, x, y, path):
    if n == 0:
        return elevation(x, y, path)
    # Integer subdivisions inside each one-degree COG. A request never crosses TIFF boundaries.
    ix, col = divmod(x, n)
    iy, row = divmod(y, n)
    name = source(89-iy, ix-180)
    if missing.get(name, 0) > time.monotonic():
        return None
    try:
        with rio.Env(session=DummySession(), GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',
                     CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_TIMEOUT='22',
                     GDAL_HTTP_CONNECTTIMEOUT='6', GDAL_CACHEMAX=128*1024**2,
                     CPL_VSIL_CURL_CACHE_SIZE=96*1024**2):
            with rio.open(name) as f:
                size = f.width//n
                if f.width != 12000 or f.height != f.width or f.count != 4:
                    raise ValueError('Unexpected WorldCover tile')
                data = f.read(window=Window(col*size, row*size, size, size),
                              out_shape=(4, SIZE, SIZE), out_dtype='float32',
                              resampling=rio.enums.Resampling.bilinear)
    except rio.errors.RasterioIOError as exc:
        missing[name] = time.monotonic() + (3600 if '404' in str(exc) else 20)
        print('unavailable', n, x, y, str(exc)[:105], flush=True)
        return None
    if not data.any():
        return None
    write(path, color(data), 89)
    return path


def trim():
    files = sorted([*CACHE.glob('*.webp'), *CACHE.glob('*.gz')], key=lambda p: p.stat().st_mtime)
    total = sum(p.stat().st_size for p in files)
    for p in files:
        if total <= MAX:
            break
        total -= p.stat().st_size
        p.unlink(missing_ok=True)


def fetch(n, x, y):
    grid = n or 1
    if n not in (0, *SCALE) or not (0 <= x < 360*grid and 0 <= y < 180*grid):
        raise ValueError('invalid tile')
    path = CACHE/(f'{n}-{x}-{y}.webp' if n else f'dem-{x}-{y}.gz')
    if path.exists():
        return path
    def finish(job):
        # A client may have timed out or moved to another tile. The pool
        # still owns the slot until the future, not the HTTP request, ends.
        with lock:
            if requests.get(path) is not job:
                return
            del requests[path]
            if len(missing) > 768:
                missing.clear()
            if path.exists():
                trim()

    created = False
    with lock:
        if path not in requests:
            if len(requests) >= 12:
                raise TimeoutError
            requests[path] = pool.submit(bake, n, x, y, path)
            created = True
        job = requests[path]
    # add_done_callback runs synchronously for already finished jobs.
    if created:
        job.add_done_callback(finish)
    return job.result(timeout=75)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        origin = self.headers.get('Origin', '')
        if (not re.fullmatch(r'(localhost|127\.0\.0\.1)(:\d+)?', self.headers.get('Host', ''))
                or not re.fullmatch(r'|null|http://(localhost|127\.0\.0\.1)(:\d+)?', origin)):
            return self.send_error(403)
        url = self.path.partition('?')[0]
        tile = re.fullmatch(r'/surface/v1/(1|4|20)/(\d{1,4})/(\d{1,4})\.webp', url)
        dem = re.fullmatch(r'/surface/v1/dem/(\d{1,3})/(\d{1,3})\.gz', url)
        try:
            if dem:
                file = fetch(0, *map(int, dem.groups()))
            elif tile:
                file = fetch(*map(int, tile.groups()))
            elif url == '/surface/relief.gz':
                file = ROOT/'relief.gz' if (ROOT/'relief.gz').is_file() else None
            elif url == '/surface/earth.webp':
                file = ROOT/'earth.webp'
            elif url == '/' and self.server.preview:
                file = self.server.preview
            else:
                return self.send_error(404)
            data = file.read_bytes() if file else b''
        except ValueError:
            return self.send_error(400)
        except (OSError, TimeoutError):
            return self.send_error(503)
        self.send_response(200 if data else 204)
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
        self.send_header('Cross-Origin-Resource-Policy', 'cross-origin')
        self.send_header('Content-Type', 'application/octet-stream' if dem or url.endswith('.gz') else 'image/webp' if tile or url.endswith('.webp') else 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'public, max-age=86400' if data and (tile or dem) else 'no-cache')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--overview', action='store_true')
    parser.add_argument('--preview', type=Path)
    parser.add_argument('--port', type=int, default=5860)
    args = parser.parse_args()
    if args.overview:
        overview()
    else:
        trim()
        server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
        server.preview = args.preview
        server.serve_forever()
