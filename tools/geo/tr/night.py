"""Pack a route layer and three high-resolution city light maps into one RG texture.

Every quadrant is 2048² before the phone's usual 2:1 downsample. The outer
kilometres of each city blend into the route layer offline, so the fragment
shader only needs one lookup per sample, even for the reflections at sea.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw

from common import CACHE, ROOT, OUT, local, dump
from osm import read

sys.path.insert(0, str(ROOT/'tools/geo'))
from night_lights import ROADS, encode_lights

N = 2048
# Local bounds in game metres. Cover the fields as well as the city centres.
CITY = dict(ank=[314000, 78500, 357008, 121508], izm=[-174000, 274000, -133040, 314960])


def bake(name, bounds):
    x0, z0, x1, _ = bounds
    size = 2*N
    scale = size/(x1-x0)
    layers, drawers = {}, {}
    count = np.zeros((N, N), np.float32)
    for _, tags, coords in read(name):
        lamp = ROADS.get(tags.get('highway'))
        if lamp:
            if tags.get('tunnel') in ('yes', 'building_passage', 'culvert'):
                continue
            if lamp not in layers:
                layers[lamp] = Image.new('L', (size, size), 0)
                drawers[lamp] = ImageDraw.Draw(layers[lamp])
            path = [((x-x0)*scale, (z-z0)*scale) for x, z in (local(*p) for p in coords)]
            drawers[lamp].line(path, fill=255, width=lamp[2])
        elif tags.get('building') and tags['building'] != 'no':
            lon, lat = (sum(v)/len(v) for v in zip(*coords))
            x, z = local(lon, lat)
            i, j = int((x-x0)*scale*.5), int((z-z0)*scale*.5)
            if 0 <= i < N and 0 <= j < N:
                count[j, i] += 1
    return (encode_lights(layers, count)*255+.5).astype('uint8')


def main():
    manifest = json.loads((CACHE/'night_lights.json').read_text())
    x, z, x1, z1 = manifest['box']
    base = Image.open(CACHE/'night_lights.png').convert('RGB').resize((N, N), Image.Resampling.BOX)
    # Keep the optical power of a road in proportion to its footprint at this scale.
    background = np.asarray(base, dtype='float32')
    background[:, :, 0] *= .82
    background[:4] = background[-4:] = background[:, :4] = background[:, -4:] = 0
    base = Image.fromarray(background.astype('uint8'))
    atlas = Image.new('RGB', (2*N, 2*N))
    atlas.paste(base)
    original = ROOT/'assets/ist/terrain'
    ist = json.loads((original/'night_lights.json').read_text())
    original_img = Image.open(original/'night_lights.png').convert('RGB')
    if original_img.size != (N, N):
        raise ValueError('Check the İstanbul night light pack before rebuilding the atlas')
    boxes = [ist['box'], *CITY.values()]
    axis = np.minimum(np.arange(N), np.arange(N)[::-1]).astype('float32')
    edge = np.minimum(axis[:, None], axis[None, :])
    fade = np.clip((edge-26)/112, 0, 1)
    mask = Image.fromarray((fade*fade*(3-2*fade)*255).astype('uint8'))
    for name, box, pos in zip(('ist', *CITY), boxes, ((N, 0), (0, N), (N, N))):
        u, v, a, b = box
        print(name, (a-u)/N, 'm/texel', flush=True)
        loc = original_img if name == 'ist' else Image.fromarray(bake(name, box))
        source = ((u-x)/(x1-x)*N, (v-z)/(z1-z)*N, (a-x)/(x1-x)*N, (b-z)/(z1-z)*N)
        band = base.transform((N, N), Image.Transform.EXTENT, source, Image.Resampling.BILINEAR)
        patch = Image.composite(loc, band, mask)
        patch.paste((0, 0, 0), (0, 0, N, 2))
        patch.paste((0, 0, 0), (0, N-2, N, N))
        patch.paste((0, 0, 0), (0, 0, 2, N))
        patch.paste((0, 0, 0), (N-2, 0, N, N))
        atlas.paste(patch, pos)
    manifest.update(size=2*N, cell=(x1-x)/N, insetBoxes=boxes)
    target = OUT/'terrain'
    atlas.save(target/'night_lights.png', optimize=True)
    dump(target/'night_lights.json', manifest)
    # Avoid downloading and decoding a 4096² image on a phone. Resize in the
    # stored sqrt domain, the same box filter as the runtime's fallback.
    mobile = target/'packs/night'
    mobile.mkdir(parents=True, exist_ok=True)
    atlas.resize((N, N), Image.Resampling.BOX).save(mobile/'night_lights.png', optimize=True)
    dump(mobile/'night_lights.json', {**manifest, 'size': N, 'cell': (x1-x)*2/N})


if __name__ == '__main__':
    main()
