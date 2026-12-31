"""Pack z14 OpenMapTiles districts for the game from an offline PMTiles export.

Use a local planet archive or the versioned self-hosting archive, never the
public slippy-map service. All output is supplemental to the base map.
"""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import io
import json
import math
from pathlib import Path
import re
from threading import local
import time

from pmtiles.tile import (Compression, TileType, deserialize_directory,
                          deserialize_header, find_tile, zxy_to_tileid)

from resident import resident

ROOT = Path(__file__).resolve().parents[3]
N = 1 << 14
PAGE = 4_000_000
LAYERS = {b'landuse', b'landcover', b'waterway', b'water', b'aeroway',
          b'transportation', b'building', b'fields'}
CREDIT = 'OpenFreeMap / © OpenMapTiles / © OpenStreetMap contributors (ODbL 1.0)'


def write(path, data):
    part = path.with_suffix(path.suffix + '.part')
    part.write_bytes(data)
    part.replace(path)


def dump(path, data):
    write(path, json.dumps(data, separators=(',', ':'), ensure_ascii=False).encode())


def grid(lat, lon):
    if not (-84.95 <= lat <= 84.95 and -180 <= lon <= 180):
        raise ValueError('Outside game vector range')
    return (int(((lon+180)/360*N)) % N,
            int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*N/2))


def tilebox(x, y):
    def latitude(j):
        return math.degrees(math.atan(math.sinh(math.pi*(1-2*j/N))))
    return x*360/N-180, latitude(y+1), (x+1)*360/N-180, latitude(y)


def native(x, y, exclude):
    w, s, e, n = tilebox(x, y)
    return any(w < r and e > l and s < t and n > b for l, b, r, t in exclude)


def native_bounds():
    return [json.loads((ROOT/'data'/city/'region.json').read_bytes())['bboxLonLat']
            for city in ('ist', 'sf')]


def requests_for(places, existing, exclude):
    wanted = {}
    for p in places:
        x, y = grid(p['lat'], p['lon'])
        r = p.get('radius', 1)
        if not isinstance(r, int) or not 0 <= r <= 32:
            raise ValueError('Radius must be 0..32 tiles')
        for i in range(-r, r+1):
            for j in range(-r, r+1):
                a, b = (x+i) % N, y+j
                k = f'osm/{a}-{b}'
                if not 0 <= b < N or k in existing or native(a, b, exclude):
                    continue
                wanted.setdefault(zxy_to_tileid(14, a, b), k)
    return wanted


def archive_read(source):
    """Strictly bounded archive reads. No redirects, ambient cookies or tile API."""
    if not re.fullmatch(r'\d{8}_\d{6}_pt', source):
        path = Path(source)
        def read_file(start, n):
            with path.open('rb') as f:
                f.seek(start)
                blob = f.read(n)
                if len(blob) != n:
                    raise ValueError('Truncated PMTiles')
                return blob
        return read_file
    from requests import Session
    clients = local()
    url = f'https://btrfs.openfreemap.com/areas/planet/{source}/tiles.pmtiles'

    def read(start, n):
        if start < 0 or not 0 < n <= 6_000_000:
            raise ValueError('Invalid archive range')
        if not hasattr(clients, 'session'):
            clients.session = Session()
            clients.session.headers['User-Agent'] = 'Irtifa-flight-simulator/1.0 (regional OSM packs)'
        end = start+n-1
        with clients.session.get(url, headers={'Range': f'bytes={start}-{end}'},
                                 timeout=22, stream=True, allow_redirects=False) as res:
            if (res.status_code != 206 or
                    not res.headers.get('Content-Range', '').startswith(f'bytes {start}-{end}/') or
                    int(res.headers.get('Content-Length', '0')) != n):
                raise ValueError(f'Archive refused bytes {start}-{end}, HTTP {res.status_code}')
            data = res.raw.read(n+1)
            if len(data) != n:
                raise ValueError('Truncated PMTiles range')
            return data
    return read


def directory(read, cache):
    """Retain compressed leaf index only. No full-planet payload on disk."""
    header = deserialize_header(read(0, 127))
    if (header['max_zoom'] < 14 or header['tile_type'] != TileType.MVT or
            header['internal_compression'] != Compression.GZIP or
            header['tile_compression'] != Compression.GZIP):
        raise ValueError('Expected z14 gzip MVT PMTiles')
    n = header['tile_data_offset']
    if not 127 <= n <= 200_000_000 or header['leaf_directory_offset']+header['leaf_directory_length'] > n:
        raise ValueError('Unsupported directory layout')
    prefix = bytearray()
    for off in range(0, n, PAGE):
        f = cache / f'leaf{off//PAGE:02d}'
        length = min(PAGE, n-off)
        if not f.exists() or f.stat().st_size != length:
            write(f, read(off, length))
        prefix.extend(f.read_bytes())
    if deserialize_header(prefix[:127]) != header:
        raise ValueError('Cached header belongs to another archive')
    return header, prefix


def offsets(header, prefix, wanted):
    """Decode each leaf once even if several cities request the same area."""
    result = {}

    def visit(start, length, ids, depth):
        if depth >= 4 or start+length > len(prefix):
            raise ValueError('Broken PMTiles directory')
        entries = deserialize_directory(prefix[start:start+length])
        leaves = defaultdict(list)
        for tid in ids:
            entry = find_tile(entries, tid)
            if not entry:
                continue
            if entry.run_length == 0:
                leaves[entry.offset, entry.length].append(tid)
            else:
                if not 0 < entry.length < 6_000_000 or entry.offset+entry.length > header['tile_data_length']:
                    raise ValueError('Invalid vector payload')
                result[tid] = (header['tile_data_offset']+entry.offset, entry.length)
        for (offset, size), children in leaves.items():
            visit(header['leaf_directory_offset']+offset, size, children, depth+1)

    visit(header['root_offset'], header['root_length'], wanted, 0)
    return result


def varint(buf):
    value = 0
    for shift in range(0, 70, 7):
        b = buf.read(1)
        if not b:
            break
        value |= (b[0] & 127) << shift
        if b[0] < 128:
            return value
    raise ValueError('Broken vector varint')


def blocks(data):
    f = io.BytesIO(data)
    while f.tell() < len(data):
        start = f.tell()
        tag = varint(f)
        if tag & 7 == 0:
            varint(f)
        elif tag & 7 == 2:
            n = varint(f)
            if n > len(data)-f.tell():
                raise ValueError('Truncated vector field')
            yield tag >> 3, f.read(n), start, f.tell()
        else:
            raise ValueError('Unexpected vector wire type')


def compact(raw):
    """Drop unused label and POI layers. Preserve all geometry bytes and IDs."""
    with gzip.GzipFile(fileobj=io.BytesIO(raw)) as src:
        data = src.read(6_000_001)
    if len(data) > 6_000_000:
        raise ValueError('Oversize vector')
    keep = bytearray()
    for field, layer, start, end in blocks(data):
        if field != 3:
            raise ValueError('Unexpected vector field')
        name = next((value for tag, value, _, _ in blocks(layer) if tag == 1), None)
        if name in LAYERS:
            keep.extend(data[start:end])
    return gzip.compress(bytes(keep), compresslevel=3, mtime=0) if keep else None


def coalesce(wanted, pointers, gap=48000):
    """Join nearby byte ranges into one request, retaining priority across groups."""
    groups = []
    priority = {t: i for i, t in enumerate(wanted)}
    for t in sorted(pointers, key=pointers.get):
        off, n = pointers[t]
        if not groups or off-groups[-1][1] > gap or off+n-groups[-1][0] > PAGE:
            groups.append([off, off+n, []])
        groups[-1][1] = max(groups[-1][1], off+n)
        groups[-1][2].append(t)
    return sorted(groups, key=lambda g: min(priority[t] for t in g[2]))


def build(args):
    out = args.output.resolve()
    cache = (args.cache or out).resolve()
    # samefile also sees links and, on macOS, a different letter case.
    def same(a, b):
        return a.exists() and b.exists() and a.samefile(b)
    if args.archive and not (args.archive/'map').is_dir():
        raise ValueError('--archive has no map folder')
    # Neither the output nor the cache goes into the archive. The base can be a link: both of its folders count.
    inside = args.archive and any(same(p, args.archive) for d in (out, cache) for p in (d, *d.parents))
    if inside or same(out, args.base.parent) or same(out, args.base.resolve().parent):
        raise ValueError('Choose an output and a cache folder outside the archive and the base folder')
    source = args.base.read_bytes()
    existing = json.loads(source)
    if args.archive is None and any(k in existing for k in ('survey52', 'planet53')):
        raise ValueError('This base has nested indexes. Pass --archive')
    out.mkdir(exist_ok=True, parents=True)
    places = json.loads(args.plan.read_bytes())
    if args.limit < 0:
        raise ValueError('Negative byte limit')
    read = archive_read(args.source)
    stamp = hashlib.sha256((args.source if re.fullmatch(r'\d{8}_\d{6}_pt', args.source)
                           else str(Path(args.source).resolve())+str(Path(args.source).stat().st_mtime_ns)).encode()).hexdigest()[:16]
    cache = cache / ('cache-'+stamp)
    cache.mkdir(exist_ok=True, parents=True)
    if args.cached:
        def read(start, n):
            if start != 0 or n != 127:
                raise ValueError('Incomplete directory cache')
            with (cache/'leaf00').open('rb') as f:
                return f.read(n)
    header, prefix = directory(read, cache)
    exclude = native_bounds()
    wanted = requests_for(places, existing, exclude)
    asked = set(requests_for(places, {}, exclude).values())
    served = resident(existing, args.archive, wanted) | (asked & existing.keys())
    wanted = {t: k for t, k in wanted.items() if k not in served}
    pointers = offsets(header, prefix, wanted)
    groups = coalesce(wanted, pointers)
    selected, targets, read_size = [], set(), 0
    for a, b, ids in groups:
        if read_size+b-a > args.limit:
            continue
        read_size += b-a
        targets.update(ids)
        selected.append((a,b,ids))
    print('plan', len(places), 'missing', len(wanted), 'found', len(pointers),
          'selected', len(targets), 'requests', len(selected), 'bytes', read_size, flush=True)

    def one(group):
        a, b, ids = group
        paths = {t: cache / (str(t)+'.gz') for t in ids}
        missing = [t for t in ids if not paths[t].exists()]
        if not missing:
            return 0
        blob = read(a,b-a)
        for t in missing:
            pos, length = pointers[t]
            data = compact(blob[pos-a:pos-a+length])
            write(paths[t], data or b'')
        time.sleep(.1)
        return b-a

    if not args.cached:
        # Keep only a small number of ranges in flight. A server refusal
        # stops this run. Completed pages can be reused on a later build.
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            total = 0
            for i in range(0, len(selected), 36):
                total += sum(pool.map(one, selected[i:i+36]))
                print(time.strftime('%T'), i+len(selected[i:i+36]), len(selected), total, flush=True)

    pending, pages = bytearray(), {}
    entries = {}

    def flush():
        if not pending:
            return
        digest = hashlib.sha256(pending).hexdigest()[:24]
        write(out / (digest+'.bin'), pending)
        for key, (off, n) in entries.items():
            pages[key] = [digest, off, n]
        pending.clear()
        entries.clear()

    for t in sorted(targets):
        file = cache / (str(t)+'.gz')
        if not file.exists() or not file.stat().st_size:
            continue
        data = file.read_bytes()
        with gzip.GzipFile(fileobj=io.BytesIO(data)) as gz:
            if len(gz.read(6_000_001)) > 6_000_000:
                raise ValueError('Invalid cached page')
        if len(pending)+len(data) > 6*1024**2:
            flush()
        entries[wanted[t]] = (len(pending), len(data))
        pending.extend(data)
    flush()
    dump(out/'pages.json', pages)
    print('packed', len(pages), sum(v[2] for v in pages.values()), flush=True)
    if set(pages) & served:
        raise ValueError('A page is already in the archive')
    dump(out/'map.json', {**existing, **pages})
    report, areas = [], {}
    for p in places:
        keys = set(requests_for([p], {}, exclude).values())
        report.append({**p, 'wanted': len(keys), 'already': len(keys & served),
                       'added': len(keys & pages.keys())})
        areas.setdefault(p.get('name', ''), set()).update(keys)
    found = {wanted[t] for t in pointers}
    chosen = {wanted[t] for t in targets}
    # "empty" pages exist in the source without a layer the game draws.
    # "skipped" pages exceeded --limit or are absent from an offline cache.
    downloaded = {wanted[t] for t in targets if (cache/(str(t)+'.gz')).exists()}
    summary = {name: {'tiles': len(keys), 'already': len(keys & served), 'added': len(keys & pages.keys()),
                      'absent': len((keys & set(wanted.values()))-found),
                      'empty': len((keys & downloaded)-pages.keys()),
                      'skipped': len(keys & (found-(chosen & downloaded)))}
               for name, keys in areas.items()}
    for name, row in summary.items():
        if len(summary) <= 60:
            print(name, row, flush=True)
    dump(out/'coverage.json', {'credit': CREDIT, 'source': args.source,
                               'base': hashlib.sha256(source).hexdigest(),
                               'areas': summary, 'regions': report})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', help='Local PMTiles path or full archive version e.g. 20261220_080001_pt')
    parser.add_argument('base', type=Path, help='Base map.json')
    parser.add_argument('plan', type=Path, help='JSON list of {lat,lon,radius}, in priority order')
    parser.add_argument('output', type=Path)
    parser.add_argument('--archive', type=Path,
                        help='Folder with map/, needed when the base has survey52 or planet53. Read only')
    parser.add_argument('--workers', type=int, choices=range(1, 5), default=3, help='Archive connections')
    parser.add_argument('--cache', type=Path, help='Share a directory with earlier builds')
    parser.add_argument('--limit', type=int, default=300_000_000, help='Maximum payload archive bytes, excluding directory')
    parser.add_argument('--cached', action='store_true', help='Only pack downloaded tiles')
    build(parser.parse_args())
