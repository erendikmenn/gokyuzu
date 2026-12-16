"""A narrow 16 m night inset in the unused margin of the original route quadrant."""
import json
from math import cos, sin

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
import shapely as sh

from sector import TERRAIN
from common import OUT, REGION, dump
from areas import towns
from shoreline import sea
from features import catalogue
from harbours import PORTS
from houses import records
from seafront import props
from surface import STREET, ROAD, EXPRESS, SERVICE

N = 4096
W, H, U, V = 1792, 512, 128, 1472
CELL = 16
ANGLE = .48
C, S = cos(ANGLE), sin(ANGLE)
X, Z = -161000-10900*C+4096*S, 332000-10900*S-4096*C
INSET = dict(origin=[X, Z], angle=ANGLE, span=[W*CELL, H*CELL], uv=[U/N, V/N, W/N, H/N])
ROAD_WIDTHS = {
    SERVICE: (132, 1.81), STREET: (190, 2.73), ROAD: (222, 4.63), EXPRESS: (234, 5.2),
    'walk': (210, 2.84)
}


def local(x, z):
    return ((x-X)*C+(z-Z)*S)/CELL, ((z-Z)*C-(x-X)*S)/CELL


def field():
    # Draw locally at 3x and downsample the stored square-root signal. In the
    # material R represents sodium light and G neutral LED light.
    scale = 3
    shape = W*scale, H*scale
    warm, white = Image.new('L', shape), Image.new('L', shape)
    red, green = ImageDraw.Draw(warm), ImageDraw.Draw(white)

    def project(p):
        return [tuple(t*scale for t in local(x, z)) for x, z in p]

    def bulb(p, size, power, pen=red):
        u, v = project([p])[0]
        pen.ellipse((u-size, v-size, u+size, v+size), fill=power)

    density = np.zeros((H, W), np.float32)
    for _, tile in records():
        for r in tile:
            x, z = local(*r['a'])
            if not (0 <= x < W and 0 <= z < H):
                continue
            if r['kind'] not in ('greenhouse', 'annex'):
                density[int(z), int(x)] += min(3, r['lv']*.55)
            if r.get('site'):
                bulb(r['a'], 3.8, 233, green)
            elif r['kind'] == 'hotel':
                red.line(project(r['p']+[r['p'][0]]), fill=154, width=3, joint='curve')

    layers = {k: [] for k in ROAD_WIDTHS}
    for key, path, _ in catalogue()[1]:
        if key not in (*ROAD_WIDTHS, 'court', 'plaza', 'pool'):
            continue
        points = project(path)
        if key in ROAD_WIDTHS:
            layers[key].append(points)
        elif key in ('court', 'pool'):
            green.polygon(points, fill=209 if key == 'court' else 198)
        else:
            red.polygon(points, fill=176)
    for key, (power, width) in ROAD_WIDTHS.items():
        pen = green if key in (ROAD, EXPRESS) else red
        for path in layers[key]:
            pen.line(path, fill=power, width=round(width), joint='curve')
    for items in props().values():
        for p in items:
            if p.kind == 'lamp':
                bulb(p.origin, 1.61, 246)
    for port in PORTS.values():
        for path in port.walls:
            red.line(project(path), fill=221, width=4, joint='curve')
        for position in port.beacons:
            bulb(position, 2., 237, green)

    def channel(img):
        raw = np.asarray(img.resize((W, H), Image.Resampling.BOX), np.float32)
        return .86*raw+.53*nd.gaussian_filter(raw, .92)

    light = np.zeros((H, W, 3), np.float32)
    light[:, :, 0] = channel(warm)+np.clip(nd.gaussian_filter(density, 1.63)*124., 0, 120)
    light[:, :, 1] = channel(white)
    return np.clip(light, 0, 255)


def inset(image, meta):
    west, north, east, south = meta['box']
    if (image.size != (N, N) or len(meta['insetBoxes']) != 3 or
            north+(V-24)*2/N*(south-north) <= REGION['local']['maxZ']):
        raise ValueError('The night atlas layout changed')
    rows, cols = np.indices((H, W), dtype=np.float32)
    x = X+CELL*((cols+.5)*C-(rows+.5)*S)
    z = Z+CELL*((cols+.5)*S+(rows+.5)*C)
    for a, b, c, d in meta['insetBoxes']:
        if np.any((x > a) & (x < c) & (z > b) & (z < d)):
            raise ValueError('The night patch overlaps a city quadrant')
    ij = [(z-north)*N*.5/(south-north)-.5, (x-west)*N*.5/(east-west)-.5]
    previous = np.asarray(image)
    background = np.stack([nd.map_coordinates(previous[:, :, k], ij, order=1) for k in range(3)], axis=2)
    light = field()
    light[sh.contains_xy(sea(), x, z)] *= .26
    # Preserve the old signal through the mip gutter and outside the towns.
    falloff = nd.gaussian_filter(sh.contains_xy(towns(), x, z).astype('float32'), 10.)
    border = np.minimum.reduce([rows, cols, H-1-rows, W-1-cols])
    t = np.clip((border-18)/35, 0, 1)
    mask = (falloff*t*t*(3-2*t))[:, :, None]
    return Image.fromarray(np.rint((1-mask)*background+mask*light).astype('uint8'))


def main():
    original = OUT/'terrain'
    image = Image.open(original/'night_lights.png').convert('RGB')
    block = inset(image, json.loads((original/'night_lights.json').read_text()))
    for folder, scale in [('', 1), ('packs/night', 2)]:
        src = original/folder
        dst = TERRAIN/folder
        dst.mkdir(exist_ok=True, parents=True)
        meta = json.loads((src/'night_lights.json').read_text())
        png = Image.open(src/'night_lights.png').convert('RGB')
        if png.size != (N//scale, N//scale) or meta['size'] != png.width:
            raise ValueError('Night map and sidecar sizes differ')
        png.paste(block.resize((W//scale, H//scale), Image.Resampling.BOX), (U//scale, V//scale))
        png.save(dst/'night_lights.png', optimize=True)
        dump(dst/'night_lights.json', {**meta, 'coast': INSET})
        added = (dst/'night_lights.png').stat().st_size - (src/'night_lights.png').stat().st_size
        print('Night map', png.width, CELL*scale, 'metres per texel,', added, 'extra bytes')


if __name__ == '__main__':
    main()
