"""Compact range index for staged, immutable World survey data.

A boot index stays usable by older games. New clients resolve z14 coverage,
z11 skyline geometry, terrain and photographic tiles from one gzip part
instead of parsing hundreds of thousands of JSON object properties.
"""
from pathlib import Path
import argparse
import array
import collections
import gzip
import hashlib
import json
import os
import re
import struct
import sys

HEADER = b'IWS2'
KINDS = ('osm', 's2/1', 's2/4', 's2/20', 's2/50', 'h52', 'skyline52')
LIMITS = ((16384,16384), (360,180), (1440,720), (7200,3600),
          (18000,9000), (360,180), (2048,2048))
CHUNK = 24 << 20
MAX_ROWS = 500_000
MAX_HASHES = 32_768
DIGITS = r'(0|[1-9][0-9]{0,4})'


def code(key):
    m = re.fullmatch(r'(osm|h52|skyline52)/' + DIGITS + '-' + DIGITS, key)
    if m is None:
        m = re.fullmatch(r'(s2/(?:1|4|20|50))/' + DIGITS + '/' + DIGITS + r'\.webp', key)
    if m is None:
        raise ValueError('Unknown survey name ' + key)
    k = KINDS.index(m[1])
    x, y = int(m[2]), int(m[3])
    nx, ny = LIMITS[k]
    if x >= nx or y >= ny:
        raise ValueError('Coordinate out of range ' + key)
    return k << 29 | x << 14 | y


def uint32(values):
    buf = array.array('I', values)
    assert buf.itemsize == 4
    if sys.byteorder == 'big':
        buf.byteswap()
    return buf.tobytes()


def pack(entries):
    rows = sorted((code(k), *loc) for k, loc in entries.items())
    hashes = sorted(set(h for _,h,_,_ in rows))
    if not 0 < len(rows) <= MAX_ROWS or not 0 < len(hashes) <= MAX_HASHES:
        raise ValueError('Invalid survey dimensions')
    lookup = {h: i for i,h in enumerate(hashes)}
    previous = 0
    columns = ([], [], [], [])
    for i, (key,h,start,length) in enumerate(rows):
        if not re.fullmatch('[0-9a-f]{24}', h) or (i and key == previous):
            raise ValueError('Bad or duplicate range')
        if (type(start) is not int or type(length) is not int
                or not 0 <= start < start + length <= CHUNK):
            raise ValueError('Invalid range')
        for col, val in zip(columns, (key-previous, lookup[h], start, length)):
            col.append(val)
        previous = key
    data = struct.pack('<4sII', HEADER, len(rows), len(hashes))
    data += b''.join(bytes.fromhex(h) for h in hashes)
    data += b''.join(uint32(c) for c in columns)
    return gzip.compress(data, compresslevel=6, mtime=0)


def atomic(path, content):
    tmp = path.with_suffix('.tmp')
    tmp.write_bytes(content)
    os.replace(tmp, path)


def manifests(paths):
    for root in paths:
        if root.is_file():
            yield root
        else:
            parts = sorted(root.glob('pack-*/pages.json'))
            if not parts:
                raise FileNotFoundError(f'No complete pages at {root}')
            yield from parts


def enhance(base, entries, filenames, remember, prefix='osm/'):
    """Replace only an exact immutable source in the permitted data layer."""
    changed=set()
    for path in filenames:
        for key,(before,after) in json.loads(path.read_bytes()).items():
            rows = base if key in base else entries
            if (not key.startswith(prefix) or key in changed or
                    key not in rows or rows[key] != before):
                raise ValueError('Stale or ambiguous survey source '+key)
            code(key)
            remember(path, key, after)
            rows[key] = after
            changed.add(key)
    return len(changed)


def build(base, sources, out, improvements=(), ice=(), coast=()):
    index = json.loads(base.read_bytes())
    entries, files, hist = {}, {}, collections.Counter()
    lengths = {}
    def remember(f, key, row):
        h, start, size = row
        if not re.fullmatch('[0-9a-f]{24}', h):
            raise ValueError('Invalid content id')
        if h not in files:
            blob = f.parent/(h+'.bin')
            if not 0 < blob.stat().st_size <= CHUNK:
                raise ValueError(f'Bad part size {blob}')
            data = blob.read_bytes()
            if hashlib.sha256(data).hexdigest()[:24] != h:
                raise ValueError(f'Corrupt part {blob}')
            files[h], lengths[h] = str(blob), len(data)
        if type(start) is not int or type(size) is not int or not 0<=start<start+size<=lengths[h]:
            raise ValueError('Missing bytes for ' + key)

    for f in manifests(sources):
        for key, row in json.loads(f.read_bytes()).items():
            if key in index or key in entries:
                if row != index.get(key, entries.get(key)):
                    raise ValueError('Conflicting entry ' + key)
                continue
            remember(f,key,row)
            hist[KINDS[code(key) >> 29]] += 1
            entries[key] = row
    improved = enhance(index, entries, improvements, remember)
    repaired = enhance(index, entries, ice, remember, 's2/')
    # The water correction must have been computed from the final colour
    # image, including any glacier repairs. Reject out-of-order overlays.
    shoreline = enhance(index, entries, coast, remember, 's2/')
    if improved or repaired or shoreline:
        used = {v[0] for rows in (index,entries) for v in rows.values()}
        for h in set(files).difference(used):
            del files[h],lengths[h]
    payload = pack(entries)
    h = hashlib.sha256(payload).hexdigest()[:24]
    out.mkdir(parents=True, exist_ok=True)
    part = out/(h+'.bin')
    atomic(part, payload)
    files[h] = str(part)
    index['survey52'] = [h,0,len(payload)]
    info = dict(verified=len(files), rows=len(entries), improved=improved, repaired=repaired, kinds=dict(hist), digest=h,
                bytes=len(payload), regionBytes=sum(lengths.values()))
    if shoreline:
        info['coast'] = shoreline
    for name, obj in [('files',files),('stats',info),('map',index)]:
        atomic(out/(name+'.json'),json.dumps(obj, separators=(',',':')).encode())
    return info


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('base', type=Path)
    ap.add_argument('out', type=Path)
    ap.add_argument('sources', type=Path, nargs='+')
    ap.add_argument('--improve', type=Path, action='append', default=[])
    ap.add_argument('--ice', type=Path, action='append', default=[], help='glacier_pack.py corrections.json')
    ap.add_argument('--coast', type=Path, action='append', default=[], help='water_pack.py corrections.json')
    args = ap.parse_args()
    print(json.dumps(build(args.base, args.sources, args.out, args.improve, args.ice, args.coast)))
