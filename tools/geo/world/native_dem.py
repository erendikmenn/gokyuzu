"""Build independent immutable 1° GLO-90 pages for the World terrain.

The output stays at 1200 rows/degree, with the same north-up pixel centres
as surface.elevation. The 2-D first difference keeps both coastlines and
mountain profiles intact while allowing a small gzip stream. The regional
and World decoders ultimately upload the same 16-bit height texture.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import math
import shutil
import threading
import time
import numpy as np
import rasterio as rio
import requests
from scipy.ndimage import gaussian_filter

from native_imagery import write_pack
from resident import record, survey_pages

SIDE = 1200
ORIGIN = "https://copernicus-dem-90m.s3.amazonaws.com/"
CREDIT = "Modified Copernicus DEM GLO-90. See Copernicus DEM notice and licence."
MAX_FILE = 16 << 20


def source_name(x, y):
    if x not in range(360) or y not in range(180):
        raise ValueError('Invalid degree')
    lat, lon = 89-y, x-180
    return (f'Copernicus_DSM_COG_30_{"N" if lat >= 0 else "S"}{abs(lat):02d}_00_'
            f'{"E" if lon >= 0 else "W"}{abs(lon):03d}_00_DEM')


def encode(heights):
    if heights.shape != (SIDE, SIDE) or not np.isfinite(heights).all():
        raise ValueError("Invalid height field")
    # Match the light GLO-90 canopy treatment of tr/base.py. Keep water
    # and the outer texels at their native level across degree borders.
    blur = gaussian_filter(heights, .4, mode='nearest')
    blur[heights == 0] = 0
    blur[[0, -1], :] = heights[[0, -1], :]
    blur[:, [0, -1]] = heights[:, [0, -1]]
    quant = np.rint(2 * blur.clip(-450, 8900)).astype(np.int32)
    # Differences wrap modulo 65536. The decoder adds them in the same ring.
    quant[:, 1:] -= quant[:, :-1]
    quant[1:] -= quant[:-1]
    d = quant.astype(np.int16)
    planes = ((d << 1) ^ (d >> 15)).astype('<u2').view('u1').reshape(-1, 2)
    return gzip.compress(planes.T.tobytes(), compresslevel=4, mtime=0)


def decode_source(payload, x, y):
    with rio.io.MemoryFile(payload) as buf, buf.open() as src:
        if (src.count != 1 or src.height != SIDE or not 200 <= src.width <= SIDE
                or src.crs is None or src.crs.to_epsg() != 4326 or src.transform.e >= 0
                or abs(src.bounds.left - (x-180)) > .01 or abs(src.bounds.top - (90-y)) > .01):
            raise ValueError('Wrong GLO-90 tile')
        return src.read(1, out_shape=(SIDE, SIDE), out_dtype='float32', masked=True,
                        resampling=rio.enums.Resampling.bilinear).filled(0)


def plan(places, published, index):
    seen = set()
    for site in places:
        lon, lat = site['lon'], site['lat']
        if not math.isfinite(lon) or not math.isfinite(lat) or abs(lon) > 180 or abs(lat) > 90:
            raise ValueError('Invalid site')
        x, y = math.floor(180 + lon) % 360, min(179, math.floor(90 - lat))
        if (x, y) in seen or source_name(x, y) not in published:
            continue
        seen.add((x, y))
        if f'v1/dem/{x}/{y}.gz' not in index and f'h52/{x}-{y}' not in index:
            yield x, y


def fetch(x, y):
    name = source_name(x, y)
    url = ORIGIN + name + '/' + name + '.tif'
    with requests.get(url, stream=True, timeout=(8, 45), allow_redirects=False) as r:
        r.raise_for_status()
        if r.status_code != 200 or not 1 <= int(r.headers.get('Content-Length', 0)) <= MAX_FILE:
            raise ValueError('Invalid DEM response')
        data = bytearray()
        for part in r.iter_content(256 << 10):
            data.extend(part)
            if len(data) > MAX_FILE:
                raise ValueError('Oversized TIFF')
        if len(data) != int(r.headers['Content-Length']):
            raise ValueError('Incomplete TIFF')
        return encode(decode_source(bytes(data), x, y)), len(data)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('out', type=Path)
    ap.add_argument('locations', type=Path, nargs='+')
    ap.add_argument('--index', type=Path, required=True)
    ap.add_argument('--archive', type=Path, help='Folder with map/. Needed when the index has a survey52 record')
    ap.add_argument('--tiles', type=Path, required=True, help=ORIGIN+'tileList.txt')
    ap.add_argument('--interval', type=float, default=2.)
    ap.add_argument('--free-gib', type=float, default=15.)
    ap.add_argument('--limit', type=int)
    args = ap.parse_args()
    seen = json.loads(args.index.read_bytes())
    if 'survey52' in seen:
        if not args.archive:
            ap.error('survey52 holds more height pages. Pass --archive')
        seen = seen.keys() | survey_pages(record(args.archive, seen['survey52']), 5, 'h52')
    sites = (p for f in args.locations for p in json.loads(f.read_bytes()))
    work = list(plan(sites, set(args.tiles.read_text().splitlines()), seen))[:args.limit]
    out = args.out
    out.mkdir(exist_ok=True, parents=True)
    print('GLO-90 degrees', len(work), 'interval', args.interval, flush=True)
    start = time.monotonic()
    lock = threading.Lock()
    halt = threading.Event()
    due = start

    def process(pair):
        nonlocal due
        with lock:
            time.sleep(max(0., due - time.monotonic()))
            if halt.is_set() or (out/'STOP').exists():
                raise RuntimeError('Paused')
            due = time.monotonic() + max(1., args.interval)
        x, y = pair
        try:
            data, n = fetch(x, y)
        except requests.HTTPError as err:
            if err.response.status_code in (401,403,429):
                halt.set()
                raise
            return pair, None, str(err)[:170]
        except (requests.RequestException, rio.errors.RasterioIOError) as err:
            return pair, None, str(err)[:170]
        return pair, data, n

    num = 0
    with ThreadPoolExecutor(max_workers=2) as pool:
        for i in range(0, len(work), 16):
            batch = work[i:i+16]
            stamp = hashlib.sha256(json.dumps(batch).encode()).hexdigest()[:16]
            target = out/f'pack-{i:05d}-{stamp}'
            if target.exists():
                num += len(json.loads((target/'pages.json').read_bytes()))
                continue
            if shutil.disk_usage(out).free < args.free_gib * 1024**3:
                raise SystemExit('Insufficient local storage')
            tmp = out/('.'+target.name)
            tmp.mkdir(exist_ok=True)
            entries, errors, received = [], [], 0
            for (x, y), data, result in pool.map(process, batch):
                if data is None:
                    errors.append([x, y, result])
                else:
                    received += result
                    entries.append((f'h52/{x}-{y}', data))
            if errors and not entries:
                raise SystemExit(errors[0])
            pages = write_pack(tmp, entries)
            (tmp/'source.json').write_text(json.dumps(dict(tiles=batch, credit=CREDIT, errors=errors,
                source=ORIGIN, received=received, stored=sum(v[2] for v in pages.values()))))
            tmp.rename(target)
            num += len(pages)
            print(i+len(batch), 'verified', num, 'errors', len(errors),
                  'seconds', round(time.monotonic()-start), flush=True)


if __name__ == '__main__':
    main()
