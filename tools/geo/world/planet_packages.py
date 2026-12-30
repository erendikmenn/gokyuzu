"""Build a demand-loaded z14 scenery archive from a local OpenFreeMap PMTiles export.

python tools/geo/world/planet_packages.py PLANET.pmtiles OUTPUT
Merge the single "planet53" record into the stage index and stage OUTPUT/map.
Keep the smaller resident airport surveys. They take precedence over this data.
The viewer reads the directory once, then only leaves and tiles near the plane.
"""
import argparse
import array
import bisect
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import sys

from pmtiles.tile import deserialize_directory, zxy_to_tileid

import city_packages as cp

ZOOM = 14
FIRST = zxy_to_tileid(ZOOM, 0, 0)
COUNT = 1 << (2*ZOOM)
MAX_ROWS = 20000
MAX_BLOCKS = 1024
PART = 5_800_000
LIMIT = 6_000_000


def index_of(x, y):
    return zxy_to_tileid(ZOOM, x, y)-FIRST


def reserved():
    """Never put a second set of roads or roofs in a native city."""
    result = []
    for w, s, e, n in cp.native_bounds():
        x0, y0 = cp.grid(n, w)
        x1, y1 = cp.grid(s, e)
        for x in range(x0, x1+1):
            for y in range(y0, y1+1):
                result.append(index_of(x, y))
    return sorted(set(result))


def without_native(rows, exclude):
    previous = 0
    seek = bisect.bisect_left
    for a, b, off, size in rows:
        if not previous <= a < b <= COUNT or off < 0 or not 0 < size <= LIMIT:
            raise ValueError('Invalid z14 interval')
        previous = b
        i = seek(exclude, a)
        while i < len(exclude) and exclude[i] < b:
            if exclude[i] > a:
                yield a, exclude[i], off, size
            a = exclude[i]+1
            i += 1
        if a < b:
            yield a, b, off, size


def columns(rows):
    data = array.array('I')
    for col in zip(*rows):
        data.extend(col)
    if data.itemsize != 4:
        raise RuntimeError('Need 32-bit array columns')
    if sys.byteorder != 'little':
        data.byteswap()
    return data.tobytes()


def store(root, data):
    key = hashlib.sha256(data).hexdigest()[:24]
    path = root / 'map' / (key+'.bin')
    if path.exists():
        if path.read_bytes() != data:
            raise ValueError('Mismatched data for '+key)
    else:
        tmp = path.with_suffix('.'+str(os.getpid())+'.tmp')
        tmp.write_bytes(data)
        tmp.replace(path)
    return key


def encode(root, entries, read, exclude):
    """One spatial leaf. No more than one compressed payload buffer is held."""
    hashes, ranges, rows, payload = [], {}, [], bytearray()
    counts = {'addresses': 0, 'ranges': 0, 'unique': 0, 'bytes': 0}
    previous = 0

    def flush():
        if payload:
            counts['bytes'] += len(payload)
            hashes.append(store(root, payload))
            payload.clear()

    for a, b, off, size in without_native(entries, exclude):
        if (off, size) not in ranges:
            buf = read(off, size)
            if len(buf) != size:
                raise ValueError('Short z14 payload')
            packed = cp.compact(buf)
            if packed:
                if len(packed) > LIMIT:
                    raise ValueError('Oversize MVT')
                if len(payload)+len(packed) > PART:
                    flush()
                ranges[off, size] = len(hashes), len(payload), len(packed)
                payload.extend(packed)
                counts['unique'] += 1
            else:
                ranges[off, size] = None
        row = ranges[off, size]
        if row is None:
            continue
        rows.append((a-previous, b-a, *row))
        counts['addresses'] += b-a
        previous = b
    flush()
    if not rows:
        return {'entry': None, 'stats': counts, 'files': []}
    if len(rows) > MAX_ROWS or len(hashes) > MAX_BLOCKS:
        raise ValueError('Subdivide this PMTiles leaf before packing')
    counts['ranges'] = len(rows)
    blob = (struct.pack('<4sII', b'P53L', len(rows), len(hashes)) +
            b''.join(bytes.fromhex(h) for h in hashes) + columns(rows))
    leaf = gzip.compress(blob, compresslevel=5, mtime=0)
    key = store(root, leaf)
    return {'entry': [rows[0][0], previous, key, len(leaf)], 'stats': counts, 'files': hashes}


def finish(root, records, source):
    areas = []
    previous = 0
    stats = {}
    for record in records:
        for k, v in record['stats'].items():
            stats[k] = stats.get(k, 0) + v
        if not record['entry']:
            continue
        a, b, h, size = record['entry']
        if not previous <= a < b <= COUNT or not re.fullmatch('[0-9a-f]{24}', h) or not 0 < size < 512000:
            raise ValueError('Bad leaf')
        areas.append(struct.pack('<III', a, b, size)+bytes.fromhex(h))
        previous = b
    if not 0 < len(areas) <= 8192:
        raise ValueError('Unexpected archive directory size')
    blob = struct.pack('<4sI', b'P53D', len(areas))+b''.join(areas)
    data = gzip.compress(blob, compresslevel=6, mtime=0)
    key = store(root, data)
    cp.dump(root/'planet.json', {'planet53': [key, 0, len(data)]})
    cp.dump(root/'provenance.json', {'source': source, 'credit': cp.CREDIT,
             'zoom': ZOOM, 'leaves': len(areas), 'index': key, **stats})
    return stats


def directory_rows(header, data):
    if header['max_zoom'] != ZOOM:
        raise ValueError('Expected a z14 planet archive')

    def walk(offset, length, depth):
        if depth >= 4 or offset < 127 or offset+length > len(data):
            raise ValueError('Invalid archive node')
        entries = deserialize_directory(data[offset:offset+length])
        if any(not e.run_length for e in entries):
            for i, e in enumerate(entries):
                if e.run_length:
                    raise ValueError('Mixed directory')
                if i+1 < len(entries) and entries[i+1].tile_id <= FIRST:
                    continue
                yield from walk(header['leaf_directory_offset']+e.offset, e.length, depth+1)
            return
        rows = []
        for e in entries:
            if e.tile_id+e.run_length <= FIRST:
                continue
            if e.offset+e.length > header['tile_data_length']:
                raise ValueError('Out-of-range MVT')
            rows.append((max(0, e.tile_id-FIRST), e.tile_id+e.run_length-FIRST,
                         header['tile_data_offset']+e.offset, e.length))
        for i in range(0, len(rows), 19000):
            yield rows[i:i+19000]

    yield from walk(header['root_offset'], header['root_length'], 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    root = args.output
    for name in ('map', 'leaves', 'directory'):
        (root/name).mkdir(exist_ok=True, parents=True)
    exclude = reserved()
    with args.archive.open('rb') as src:
        def read(off, length):
            src.seek(off)
            return src.read(length)
        header, data = cp.directory(read, root/'directory')
        if header['tile_data_offset']+header['tile_data_length'] > args.archive.stat().st_size:
            raise ValueError('Short input file')
        records = []
        for i, rows in enumerate(directory_rows(header, data)):
            info = encode(root, rows, read, exclude)
            cp.dump(root/'leaves'/f'{i:05}.json', info)
            records.append(info)
            if i % 20 == 0:
                print(i, info['stats'], flush=True)
        print(finish(root, records, args.archive.name))


if __name__ == '__main__':
    main()
