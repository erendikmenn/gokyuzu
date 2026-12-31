"""Serve a rebuilt skyline from survey52, without the pages it left empty.

skyline-fill.mjs --rebuild writes every page again. As direct rows they would
make the boot index of every player larger, and a page that is empty now would
still be served by the old survey52. This writes survey52 again with the new
pages only, and map.json without direct skyline rows. The archive is only read.
"""
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import re
import struct

from survey_index import HEADER, KINDS, atomic, pack


def unpack(blob):
    """Inverse of survey_index.pack."""
    data = gzip.decompress(blob)
    magic, rows, files = struct.unpack_from('<4sII', data)
    if magic != HEADER or len(data) != 12+files*12+rows*16:
        raise ValueError('Invalid survey index')
    names = [data[12+i*12:24+i*12].hex() for i in range(files)]
    columns = struct.unpack_from(f'<{rows*4}I', data, 12+files*12)
    entries, code = {}, 0
    for delta, name, start, size in zip(*(columns[i*rows:(i+1)*rows] for i in range(4))):
        code += delta
        kind, x, y = KINDS[code >> 29], code >> 14 & 32767, code & 16383
        key = f'{kind}/{x}/{y}.webp' if kind.startswith('s2/') else f'{kind}/{x}-{y}'
        entries[key] = [names[name], start, size]
    return entries


def replace(index, archive, package, out):
    if out.resolve() in (index.parent.resolve(), archive.resolve()):
        raise ValueError('Choose an output folder outside the archive')
    index = json.loads(index.read_bytes())
    pages = json.loads((package/'pages.json').read_bytes())
    info = json.loads((package/'source.json').read_bytes())
    if info['rebuild'] is not True:
        raise ValueError('Only a full --rebuild may replace every page')
    name, start, size = index['survey52']
    with (archive/(name+'.bin')).open('rb') as f:
        f.seek(start)
        entries = unpack(f.read(size))
    old = {k for rows in (index, entries) for k in rows if k.startswith('skyline52/')}
    lost = old-pages.keys()-set(info['removed'])
    if lost or not all(re.fullmatch(r'skyline52/\d+-\d+', k) for k in pages):
        raise ValueError(f'{len(lost)} pages are neither rebuilt nor removed: {sorted(lost)[:5]}')
    index = {k: v for k, v in index.items() if k not in old}
    entries = {k: v for k, v in entries.items() if k not in old}
    entries.update(pages)
    blob = pack(entries)
    index['survey52'] = [hashlib.sha256(blob).hexdigest()[:24], 0, len(blob)]
    out.mkdir(parents=True, exist_ok=True)
    atomic(out/(index['survey52'][0]+'.bin'), blob)
    atomic(out/'map.json', json.dumps(index, separators=(',', ':')).encode())
    return dict(old=len(old), pages=len(pages), removed=len(old-pages.keys()), rows=len(entries), bytes=len(blob))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('index', type=Path, help='map.json that is served now')
    ap.add_argument('archive', type=Path, help='Folder with its .bin parts')
    ap.add_argument('package', type=Path, help='Output of skyline-fill.mjs --rebuild')
    ap.add_argument('out', type=Path)
    args = ap.parse_args()
    print(json.dumps(replace(args.index, args.archive, args.package, args.out)))
