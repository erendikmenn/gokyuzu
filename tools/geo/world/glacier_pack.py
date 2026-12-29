"""Create offline, source-locked S2 corrections from classified glacier crops."""
import argparse
from functools import lru_cache
import gzip
import hashlib
import io
import json
from pathlib import Path
import re

import numpy as np
from PIL import Image

from glacier import ICE, encode, grid, recover
from native_imagery import write_pack
from survey_index import CHUNK, atomic, code


def height_page(payload, differential):
    """Decode the same north-up elevation samples as the World mesh."""
    side = 1200
    size = 2 * side * side
    with gzip.GzipFile(fileobj=io.BytesIO(payload)) as stream:
        raw = stream.read(size + 1)
    if len(raw) != size:
        raise ValueError('Wrong DEM length')
    if not differential:
        return np.frombuffer(raw, dtype='<f2').reshape(side, side).astype('f4')
    low, high = np.frombuffer(raw, dtype='u1').reshape(2, -1).astype('u2')
    q = low + (high << 8)
    delta = ((q >> 1).astype('i4') ^ -(q.astype('i4') & 1)).reshape(side, side)
    return delta.cumsum(0, dtype='i4').cumsum(1, dtype='i4').astype('i2').astype('f4') * .5


def build(pages, files, crops, out):
    """Crops are class and prior-year arrays in exactly the source pixel grid."""
    @lru_cache(maxsize=3)
    def block(digest):
        if not re.fullmatch('[0-9a-f]{24}', digest):
            raise ValueError('Invalid block ID')
        path = Path(files[digest])
        if not 0 < path.stat().st_size <= CHUNK:
            raise ValueError('Invalid block length')
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest()[:24] != digest:
            raise ValueError('Damaged block ' + digest)
        return data

    def read(key):
        digest, start, size = pages[key]
        data = block(digest)
        if type(start) is not int or type(size) is not int or not 0 <= start < start + size <= len(data):
            raise ValueError('Bad range for ' + key)
        return data[start:start+size]

    @lru_cache(maxsize=2)
    def elevation(x, y):
        key = f'h52/{x}-{y}'
        if key in pages:
            return height_page(read(key), True)
        return height_page(read(f'v1/dem/{x}/{y}.gz'), False)

    notes = {}

    def corrected():
        for key in pages:
            if not key.startswith('s2/'):
                continue
            code(key)
            name = key[:-5].replace('/', '_') + '.npy'
            mask = crops/'cover'/name
            if not mask.is_file():
                continue
            cover = np.load(mask, allow_pickle=False)
            if cover.shape != (512, 512) or cover.dtype != np.uint8:
                raise ValueError('Invalid surface classification for ' + key)
            if not np.any(cover == ICE):
                continue
            with Image.open(io.BytesIO(read(key))) as im:
                if im.format != 'WEBP' or im.size != (512, 512):
                    raise ValueError('Invalid photographic page ' + key)
                rgba = np.array(im.convert('RGBA'))
            # Ignore isolated classification speckles, including tiny glints.
            if np.count_nonzero((rgba[:, :, 3] < 245) & (cover == ICE)) < 25:
                continue
            n, x, y = map(int, key[:-5].split('/')[1:])
            dem = grid(elevation(x//n, y//n), n, x % n, y % n, 512)
            alt = crops/'second'/name
            previous = np.load(alt, allow_pickle=False) if alt.is_file() else None
            rgb, stats = recover(rgba, cover, dem, 90-(y+.5)/n, n, previous)
            if stats['observed'] + stats['estimated']:
                notes[key] = stats
                yield key, encode(rgb)

    out.mkdir(parents=True, exist_ok=False)
    updated = write_pack(out, corrected())
    changes = {key: [pages[key], row] for key, row in updated.items()}
    atomic(out/'corrections.json', json.dumps(changes, separators=(',', ':')).encode())
    atomic(out/'pixels.json', json.dumps(notes, separators=(',', ':')).encode())
    return notes


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    for name in ('pages', 'files', 'crops', 'out'):
        ap.add_argument(name, type=Path)
    args = ap.parse_args()
    stats = build(json.loads(args.pages.read_bytes()), json.loads(args.files.read_bytes()), args.crops, args.out)
    print(len(stats), 'changes', sum(t['observed'] for t in stats.values()), 'observations',
          sum(t['estimated'] for t in stats.values()), 'interpolated pixels')
