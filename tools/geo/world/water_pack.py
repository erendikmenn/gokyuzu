"""Bake classified coast corrections offline. No runtime classifiers or new requests."""
import argparse
from functools import lru_cache
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image

from survey_index import atomic, code
from survey_pack import reader, write_pack
from survey_water import BORDER, CLASSES, WATER, classified_alpha, replace_alpha


def sampled_water(tile, n, x, y, size=512):
    """Nearest-neighbour sample of water-pages.py, excluding its one-pixel apron."""
    if tile is None:
        return np.zeros((size, size), 'u1')
    if tile.shape == (1, 1):
        return np.broadcast_to(tile, (size, size))
    if tile.shape != (1202, 1202):
        raise ValueError('Unexpected coastline grid')

    def axis(i):
        centres = 2 * (i % (5 * n)) * size + 2 * np.arange(size) + 1
        return 1 + centres * 240 // (2 * size * n)

    return tile[np.ix_(axis(y), axis(x))]


def decode(data):
    with Image.open(io.BytesIO(data)) as im:
        if im.format != 'WEBP' or im.size != (512, 512):
            raise ValueError('Invalid photographic page')
        return np.array(im.convert('RGBA'))


def neighbouring_cover(classes, n, x, y, crop):
    """Read exactly the support of the widest filter, even across the date line."""
    # If a neighbour is missing, mirror water only. A wide lake should not
    # grow a dry seam, and a roof still needs direct evidence on every side.
    result = np.pad(np.where(classes == WATER, classes, 0), BORDER, mode='reflect')
    edges = ((-1, slice(0, BORDER), slice(-BORDER, None)),
             (0, slice(BORDER, -BORDER), slice(None)),
             (1, slice(-BORDER, None), slice(0, BORDER)))
    for dy, row, src_y in edges:
        if not 0 <= y + dy < 180 * n:
            continue
        for dx, col, src_x in edges:
            other = classes if dx == dy == 0 else crop(n, (x + dx) % (360 * n), y + dy)
            if other is not None:
                result[row, col] = other[src_y, src_x]
    return result


def correct(source, classes, water, *, surround=None):
    rgba = decode(source)
    alpha = classified_alpha(rgba, classes, water, surround=surround)
    before = rgba[:, :, 3]
    if np.array_equal(alpha, before):
        return None
    updated = replace_alpha(source, alpha)
    restored = decode(updated)
    if not (np.array_equal(restored[:, :, :3], rgba[:, :, :3]) and np.array_equal(restored[:, :, 3], alpha)):
        raise ValueError('Encoding changed the colour or mask')
    return updated, {'water': int((alpha < before).sum()), 'built': int((alpha > before).sum())}


def build(pages, files, covers, out):
    """Each directory contains aligned, nearest-neighbour WorldCover crops."""
    read = reader(pages, files)
    notes = {}

    @lru_cache(maxsize=4)
    def coast(key):
        if key not in pages:
            return None
        with Image.open(io.BytesIO(read(key))) as im:
            if im.format != 'PNG' or im.size not in ((1202, 1202), (1, 1)):
                raise ValueError('Invalid coastline page ' + key)
            return np.array(im.convert('RGBA').getchannel('A'))

    @lru_cache(maxsize=16)
    def crop(n, x, y):
        name = f's2_{n}_{x}_{y}.npy'
        path = next((d / name for d in covers if (d / name).is_file()), None)
        if path is None:
            return None
        classes = np.load(path, allow_pickle=False)
        if classes.shape != (512, 512) or classes.dtype != np.uint8 or not CLASSES[classes].all():
            raise ValueError('Invalid WorldCover crop ' + name)
        return classes

    def patches():
        for key in sorted(k for k in pages if k.startswith('s2/')):
            code(key)
            n, x, y = map(int, key[:-5].split('/')[1:])
            classes = crop(n, x, y)
            if classes is None:
                continue
            coarse = coast(f'water42/{x // (5*n)}-{y // (5*n)}')
            change = correct(read(key), classes, sampled_water(coarse, n, x, y),
                             surround=neighbouring_cover(classes, n, x, y, crop))
            if change is not None:
                data, notes[key] = change
                yield key, data

    out.mkdir(parents=True, exist_ok=False)
    entries = write_pack(out, patches())
    changes = {key: [pages[key], row] for key, row in entries.items()}
    atomic(out/'pixels.json', json.dumps(notes, separators=(',', ':')).encode())
    atomic(out/'corrections.json', json.dumps(changes, separators=(',', ':')).encode())
    return notes


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    for arg in ('pages', 'files', 'out'):
        ap.add_argument(arg, type=Path)
    ap.add_argument('covers', type=Path, nargs='+')
    args = ap.parse_args()
    stats = build(json.loads(args.pages.read_bytes()), json.loads(args.files.read_bytes()), args.covers, args.out)
    print(len(stats), 'changes', sum(s['water'] for s in stats.values()), 'water pixels',
          sum(s['built'] for s in stats.values()), 'built pixels')
