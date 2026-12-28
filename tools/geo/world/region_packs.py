"""Build immutable World v1 material deltas outside installed regional maps.

Run with the geo Python environment. --fetch defaults to zero. Reuse an output
cache across runs; each delta has its own destination. For example:

python tools/geo/world/region_packs.py --base .cache/real/release42/map.json \
  --blobs .cache/world-stage/map --airports large --cities cities.geojson \
  --points route.csv --cache .cache/local-regions --fetch 40 --out .cache/run-1

Both --points and --route read name,lat,lon CSV files. The latter joins waypoints
by great-circle segments, adding a half-step overlap to the requested radius.
For cruise-only corridors, use --layers 4 dem 1 to omit low-altitude textures.
--city-plan accepts city_plan.py JSON
for matching city and OSM priorities. Alternatively --cities reads points, e.g.
Natural Earth ne_50m_populated_places_simple.geojson (public domain). Airfields
come from the base map with the reviewed Türkiye join. The airport centre and both ends of each precise
runway enter the plan. --radius-km adds a box at every point, including across
the date line. No side effects on the original catalog or installed city assets.

The same writer handles offline cache imports and bounded refreshes. New material
comes from surface.bake (modified Copernicus Sentinel-2, ESA WorldCover 2021
CC BY 4.0 and Copernicus DEM GLO-90, see SURFACE.md). The index is a partial
delta; a missing entry leaves the existing fallback in control. Read coverage.csv
for measured coverage at centres and queue.csv for outstanding pages.
"""
import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import re
import statistics
import tempfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

from airfield_aip import reviewed_runways

GROUP_LIMIT = 5_000_000
LAYERS = ('20', '4', 'dem', '1')
FILENAME = re.compile(r'(20|4|1|dem)-(0|[1-9]\d{0,3})-(0|[1-9]\d{0,3})\.(webp|gz)')
DATA = Path(__file__).resolve().parents[3] / 'data'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def installed_boxes():
    return [json.loads((DATA / name / 'region.json').read_bytes())['bboxLonLat']
            for name in ('ist', 'sf')]


@dataclass(frozen=True)
class Site:
    kind: str
    name: str
    lat: float
    lon: float
    overlap: float = 0

    def __post_init__(self):
        if not (-90 <= self.lat <= 90 and -180 <= self.lon <= 180):
            raise ValueError(f'Invalid WGS84 point {self.name}')


def corridor(waypoints, layers):
    if len(waypoints) < 2:
        raise ValueError('A corridor requires at least two waypoints')
    def unit(site):
        lat, lon = map(math.radians, (site.lat, site.lon))
        return np.array([math.cos(lat)*math.cos(lon), math.cos(lat)*math.sin(lon), math.sin(lat)])
    # Keep centre spacing below half the narrowest cell's north/south
    # dimension. Window longitude expands toward the pole, even at a turn.
    stride = min(20, 55.5/max(map(grid, layers)))
    for a, b in zip(waypoints, waypoints[1:]):
        u, v = unit(a), unit(b)
        dot = float(np.clip(np.dot(u, v), -1, 1))
        angle = math.atan2(np.linalg.norm(np.cross(u, v)), dot)
        if math.pi-angle < 1e-9:
            raise ValueError('Antipodal route needs a waypoint between endpoints')
        distance = 6371.0088*angle
        count = max(1, math.ceil(distance/stride))
        overlap = distance/(2*count)
        if angle < 1e-12:
            yield Site('corridor', a.name, a.lat, a.lon)
            continue
        tangent = (v-u*dot)/math.sin(angle)
        for i in range(count+1):
            t = angle*i/count
            x, y, z = math.cos(t)*u+math.sin(t)*tangent
            lat = math.degrees(math.atan2(z, math.hypot(x, y)))
            lon = math.degrees(math.atan2(y, x))
            yield Site('corridor', f'{a.name}-{b.name}/{i}', lat, lon, overlap)


def outside(site, boxes):
    return not any(w <= site.lon <= e and s <= site.lat <= n for w, s, e, n in boxes)


def grid(layer):
    return 1 if layer == 'dem' else int(layer)


def key(layer, x, y):
    return f"v1/{layer}/{x}/{y}.{'gz' if layer == 'dem' else 'webp'}"


def parse(filename, boxes):
    match = FILENAME.fullmatch(filename)
    if not match:
        return None
    layer, xs, ys, ext = match.groups()
    x, y, n = int(xs), int(ys), grid(layer)
    if x >= 360*n or y >= 180*n or (ext == 'gz') != (layer == 'dem'):
        raise ValueError(f'Invalid cache coordinate {filename}')
    if intersects(x, y, n, boxes):
        return None
    return key(layer, x, y)


def intersects(x, y, n, boxes):
    # Do not bake duplicate texture pages that encroach on a native city.
    w, e, s, north = x/n-180, (x+1)/n-180, 90-(y+1)/n, 90-y/n
    return any(w < right and e > left and s < top and north > bottom
               for left, bottom, right, top in boxes)


def centre(site, layer):
    n = grid(layer)
    return (int((180+site.lon)*n) % (360*n), min(180*n-1, int((90-site.lat)*n)))


def window(site, layer, radius):
    n = grid(layer)
    cx, cy = centre(site, layer)
    yield cx, cy
    radius += site.overlap
    if radius == 0:
        return
    dy = radius/111.195
    dx = min(180, dy/max(1e-8, math.cos(math.radians(min(90, abs(site.lat)+dy)))))
    left = math.floor((180+site.lon-dx)*n)
    right = min(left+360*n-1, math.floor((180+site.lon+dx)*n))
    top = max(0, math.floor((90-site.lat-dy)*n))
    bottom = min(180*n-1, math.floor((90-site.lat+dy)*n))
    for y in range(top, bottom+1):
        for i in range(left, right+1):
            x = i % (360*n)
            if (x, y) != (cx, cy):
                yield x, y


def airport_sites(index, blobs, selection):
    # Verify catalog containers once per blob and consume their slices together.
    groups = defaultdict(list)
    for k, (blob, offset, size) in index.items():
        if '/tiles/' in k:
            revision = k.split('/tiles/', 1)[0].rsplit('/', 1)[-1]
            groups[blob].append((offset, size, revision))
    airports = {}
    for blob, ranges in groups.items():
        if not re.fullmatch('[0-9a-f]{24}', blob):
            raise ValueError('Invalid catalog blob')
        content = (blobs / (blob+'.bin')).read_bytes()
        if sha(content)[:24] != blob:
            raise ValueError('Catalog hash mismatch')
        for offset, size, revision in ranges:
            if offset < 0 or size <= 0 or offset+size > len(content):
                raise ValueError('Invalid catalog range')
            for a in json.loads(gzip.decompress(content[offset:offset+size])):
                if selection == 'large' and a['type'] != 'large_airport':
                    continue
                runways = reviewed_runways(a, revision)
                if any(r.get('geometry') == 'precise' for r in runways):
                    airports[a['id']] = dict(a, runways=runways)
    groups = defaultdict(list)
    for a in sorted(airports.values(), key=lambda a: (a['type'], -len(a['runways']), a['id'])):
        groups[(a['type'], a['country'])].append(a)
    # One hub per country in each round before the next hub from that country.
    for (kind, _), rows in sorted(groups.items()):
        for rank, a in enumerate(rows):
            yield (kind, rank), Site(kind, a['id'], a['lat'], a['lon'])
            for r in a['runways']:
                if r.get('geometry') != 'precise':
                    continue
                for end in ('a', 'b'):
                    p = r[end]
                    yield ('threshold', rank), Site('threshold', a['id']+'-'+r[end+'Ident'], p['lat'], p['lon'])


def sites(args, index, boxes):
    rows = []
    if args.airports != 'none':
        rows.extend(airport_sites(index, args.blobs, args.airports))
    if args.city_plan:
        # With the full airport catalog use its field centres and precise ends.
        # Never double count the same airport in both lists.
        for i, p in enumerate(json.loads(args.city_plan.read_bytes())):
            kind = p['kind']
            if kind not in ('city', 'town', 'airport'):
                raise ValueError('Unknown city plan type')
            if kind == 'airport' and args.airports != 'none':
                continue
            rows.append((('priority', i), Site(kind, p['name'], p['lat'], p['lon'])))
    if args.cities:
        for f in json.loads(args.cities.read_bytes())['features']:
            if f['geometry']['type'] != 'Point':
                raise ValueError('Expected WGS84 city points')
            lon, lat = f['geometry']['coordinates'][:2]
            p = f['properties']
            rows.append((('city', -float(p.get('pop_max') or 0)), Site('city', p['name'], lat, lon)))
    for path, kind in ((args.points, 'area'), (args.route, 'corridor')):
        if path:
            with path.open(encoding='utf-8-sig', newline='') as stream:
                locations = [Site(kind, r['name'], float(r['lat']), float(r['lon'])) for r in csv.DictReader(stream)]
            if kind == 'corridor':
                locations = corridor(locations, args.layers)
            rows.extend(((kind, i), point) for i, point in enumerate(locations))
    buckets = defaultdict(list)
    for (kind, _), site in sorted(rows, key=lambda row: row[0]):
        if outside(site, boxes):
            buckets[kind].append(site)
    # Interleave region, city and large airfield requests at the front.
    front = [buckets.pop(k, []) for k in ('area', 'priority', 'city', 'large_airport')]
    head = [b[i] for i in range(max(map(len, front))) for b in front if i < len(b)]
    return head + [site for bucket in buckets.values() for site in bucket]


def plan(locations, layers, radius, base, boxes):
    # Keep centre requests ahead of neighbours; track how many windows benefit.
    need = Counter()
    neighbours = Counter()
    for p in locations:
        for layer in layers:
            for i, (x, y) in enumerate(window(p, layer, radius)):
                k = key(layer, x, y)
                if k not in base and not intersects(x, y, grid(layer), boxes):
                    (neighbours if i else need)[k] += 1
    need.update(neighbours)
    return need


def validate(k, raw):
    if not raw or len(raw) > GROUP_LIMIT:
        raise ValueError(f'Invalid page size {k}')
    if k.startswith('v1/dem/'):
        with gzip.GzipFile(fileobj=io.BytesIO(raw)) as z:
            heights = z.read(2_880_001)
        data = np.frombuffer(heights, dtype='<f2')
        if data.size != 1200*1200 or not np.isfinite(data).all() or data.min() < -450 or data.max() > 8900:
            raise ValueError(f'Invalid elevation {k}')
    else:
        with Image.open(io.BytesIO(raw)) as image:
            if image.format != 'WEBP' or image.size != (512, 512) or image.mode != 'RGB':
                raise ValueError(f'Invalid image {k}')
            image.load()


def discover(folders, base, boxes):
    entries = {}
    for folder in folders:
        for p in sorted(folder.iterdir()):
            k = parse(p.name, boxes)
            if k and k not in base and p.is_file():
                entries.setdefault(k, p)
    return entries


def fetch(pending, cache, workers):
    from surface import bake
    def make(k):
        _, layer, x, fname = k.split('/')
        path = cache / f'{layer}-{x}-{fname}'
        return k, bake(0 if layer == 'dem' else int(layer), int(x), int(fname.split('.')[0]), path)
    files = {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i, (k, path) in enumerate(pool.map(make, pending), start=1):
            if path:
                files[k] = path
            if i % 20 == 0:
                print(f'{i}/{len(pending)} requested, {len(files)} received', flush=True)
    return files


def pack(files, folder, max_bytes):
    pages, offsets, buf = {}, {}, bytearray()
    def flush():
        if not buf:
            return
        digest = sha(buf)[:24]
        (folder / (digest+'.bin')).write_bytes(buf)
        pages.update({k: [digest, offset, count] for k, (offset, count) in offsets.items()})
        offsets.clear()
        buf.clear()

    total = 0
    for k, path in files.items():
        raw = path.read_bytes()
        validate(k, raw)
        if total + len(raw) > max_bytes:
            continue
        if len(buf)+len(raw) > GROUP_LIMIT:
            flush()
        offsets[k] = len(buf), len(raw)
        buf.extend(raw)
        total += len(raw)
    flush()
    # Check every resulting byte range against its declared source.
    previous = None
    for k, (blob, start, size) in pages.items():
        if blob != previous:
            content = (folder / (blob+'.bin')).read_bytes()
            if sha(content)[:24] != blob or len(content) > GROUP_LIMIT:
                raise ValueError(f'Corrupt delta {blob}')
            previous = blob
        if content[start:start+size] != files[k].read_bytes():
            raise ValueError(f'Corrupt range {k}')
    (folder / 'pages.json').write_text(json.dumps(pages, separators=(',', ':')))
    return pages, total


def summarize(folder, locations, base, pages, need, total, digest, layers):
    summary = {}
    keys = base.keys() | pages.keys()
    with (folder / 'coverage.csv').open('w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['kind', 'name', 'lat', 'lon', 'old_colour', 'new_colour', 'old_dem90', 'new_dem90'])
        for p in locations:
            addresses = {layer: key(layer, *centre(p, layer)) for layer in LAYERS}
            stats = summary.setdefault(p.kind, {'centres': 0, 'old': Counter(), 'new': Counter()})
            stats['centres'] += 1
            def detect(index, name):
                colour = next((l for l in ('20', '4', '1') if addresses[l] in index), 'atlas')
                dem = int(addresses['dem'] in index)
                stats[name][colour] += 1
                stats[name]['dem90'] += dem
                return colour, dem
            c0, h0 = detect(base, 'old')
            c1, h1 = detect(keys, 'new')
            writer.writerow([p.kind, p.name, p.lat, p.lon, c0, c1, h0, h1])
    with (folder / 'queue.csv').open('w', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['key', 'windows'])
        writer.writerows((k, n) for k, n in need.items() if k not in pages)
    counts = Counter(k.split('/')[1] for k in pages)
    sizes = defaultdict(list)
    for index in (base, pages):
        for k, (_, _, size) in index.items():
            if k.startswith('v1/'):
                sizes[k.split('/')[1]].append(size)
    missing = Counter(k.split('/')[1] for k in need.keys()-pages.keys())
    projected = {k: round(statistics.median(sizes[k])*n) if sizes[k] else None for k, n in missing.items()}
    report = {'outstanding_by_layer': missing, 'estimated_missing_bytes_by_median': projected,
              'base_sha256': digest, 'added': counts, 'bytes': total,
              'requested_layers': layers, 'outstanding': len(need.keys()-pages.keys()),
              'v1_centre_coverage': summary}
    (folder / 'report.json').write_text(json.dumps(report, indent=2))
    return report


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--base', type=Path, required=True)
    ap.add_argument('--blobs', type=Path)
    ap.add_argument('--airports', default='none', choices=['none', 'large', 'all'])
    cities = ap.add_mutually_exclusive_group()
    cities.add_argument('--cities', type=Path)
    cities.add_argument('--city-plan', type=Path)
    ap.add_argument('--points', type=Path)
    ap.add_argument('--route', type=Path)
    ap.add_argument('--radius-km', type=float, default=0)
    ap.add_argument('--layers', nargs='+', default=list(LAYERS), choices=LAYERS)
    ap.add_argument('--cache', type=Path, required=True)
    ap.add_argument('--also', action='append', type=Path, default=[], help='Additional read-only v1 cache')
    ap.add_argument('--include-warmed', action='store_true', help='Include other validated cache tiles')
    ap.add_argument('--fetch', type=int, default=0, help='Maximum number of uncached requests')
    ap.add_argument('--offset', type=int, default=0, help='Start index into the stable, uncached-base queue')
    ap.add_argument('--workers', type=int, choices=range(1, 5), default=3)
    ap.add_argument('--max-mib', type=int, default=512, help='Maximum delta size in MiB')
    ap.add_argument('--out', type=Path, required=True)
    a = ap.parse_args(argv)
    if a.out.exists() or a.offset < 0 or a.fetch < 0 or a.max_mib <= 0 or not 0 <= a.radius_km <= 30:
        ap.error('Use a new destination, non-negative request budget, positive pack cap and 0–30 km radius')
    if a.airports != 'none' and not a.blobs:
        ap.error('Airport selection requires --blobs')
    if not (a.points or a.route or a.cities or a.city_plan or a.airports != 'none' or a.include_warmed):
        ap.error('Select at least one region source')
    if a.cache.resolve().is_relative_to(a.out.resolve()):
        ap.error('The cache must live outside the published delta')
    raw = a.base.read_bytes()
    base, boxes = json.loads(raw), installed_boxes()
    locations = sites(a, base, boxes)
    layers = list(dict.fromkeys(a.layers))
    need = plan(locations, layers, a.radius_km, base, boxes)
    a.cache.mkdir(parents=True, exist_ok=True)
    files = discover([a.cache, *a.also], base, boxes)
    if a.fetch:
        jobs = [k for k in list(need)[a.offset:] if k not in files][:a.fetch]
        files.update(fetch(jobs, a.cache, a.workers))
    ordered = {k: files[k] for k in need if k in files}
    if a.include_warmed:
        ordered.update((k, files[k]) for k in sorted(files) if k.split('/')[1] in layers)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=a.out.parent) as tmp:
        folder = Path(tmp)
        pages, total = pack(ordered, folder, a.max_mib*1024**2)
        report = summarize(folder, locations, base, pages, need, total, sha(raw), layers)
        folder.rename(a.out)
    print(json.dumps(report, indent=2))
    return report


if __name__ == '__main__':
    main()
