"""Photographed CC0 surfaces of Poly Haven in the regional cells (sources and licence: ASSETS-LICENSE.md).

The pictures tile with a period that divides the cell, so the finished cell still repeats without a seam. They are
fetched once into data/world/cache/ (not in git) and checked against the hashes below.
"""
import hashlib
import os
import urllib.request

import bpy
import facade_kit as K
from facade_kit import Cell, Mat, pnoise, stripes, band
from util import REPO

CACHE = os.path.join(REPO, 'data', 'world', 'cache', 'polyhaven')
FILES = {
    'clay_roof_tiles_02_diff_1k.jpg': '227a062b38b170e02c27eaa513dae45dc8bc893a62cbd8d0c08e2c32b381fc25',
    'clay_roof_tiles_02_disp_1k.jpg': '9db154c7a9876a8572c19be25834632549928daff01c84e017302c9d656614b6',
    'grey_roof_01_diff_1k.jpg': 'd988fc8e8dcf3d817d15d84e1cb1d9131095184c74c5f7b18b6491103489c2bd',
    'grey_roof_01_disp_1k.jpg': '9eb7c4fb80161a8bff295b834f5e81ca6c2f9645bb0e27d33726927355a66fc8',
    'yellow_plaster_diff_1k.jpg': '5e67931012314b632569864200881850b67337360059f995e487f94f594c9353',
    'yellow_plaster_disp_1k.jpg': 'd4fff02344548f2a474b4ebcb952b582f4fd408a6fead0fb6ad35f5761102b1d',
}


def fetch(name):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        asset = name.rsplit('_', 2)[0]
        url = f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{name}'
        ask = urllib.request.Request(url, headers={'User-Agent': 'regional-facades'})
        with urllib.request.urlopen(ask, timeout=60) as r, open(path + '.part', 'wb') as f:
            f.write(r.read())
        os.replace(path + '.part', path)
    digest = hashlib.sha256(open(path, 'rb').read()).hexdigest()
    if digest != FILES[name]:
        raise RuntimeError(f'{name}: sha256 {digest} is not the recorded one')
    return path


def picture(nt, name, size, colour=True):
    """The picture repeated every `size` metres (snapped to divide the cell)."""
    u, v = K._coords(nt)
    comb = K._n(nt, 'ShaderNodeCombineXYZ')
    for i, (s, length) in enumerate(((u, Cell.W), (v, Cell.H))):
        K._link(nt, K._math(nt, 'MULTIPLY', s, max(1, round(length / size)) / length), comb.inputs[i])
    node = K._n(nt, 'ShaderNodeTexImage', interpolation='Cubic', extension='REPEAT')
    node.image = bpy.data.images.load(fetch(name), check_existing=True)
    node.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    K._link(nt, comb.outputs[0], node.inputs['Vector'])
    return node.outputs['Color']


def grey(nt, colour):
    node = K._n(nt, 'ShaderNodeRGBToBW')
    K._link(nt, colour, node.inputs[0])
    return node.outputs[0]


def plaster(name, colour, tint=1.0, dirt=0.13, courses=0.0):
    """Lime plaster: the brightness of the photograph (its yellow is left to the building's own tint), rain streaks and,
    with `courses`, horizontal rustication every so many metres."""
    m = Mat(name, tint=tint, rough=0.92)
    nt = m.nt
    photo = grey(nt, picture(nt, 'yellow_plaster_diff_1k.jpg', 2.6))
    f = K._math(nt, 'MULTIPLY_ADD', photo, 0.9, 0.72, clamp=False)       # (the picture's mean is about 0.31)
    streak = pnoise(nt, scale=1.1, detail=4, rough=0.6, seed=31, stretch=(1.7, 0.25))
    f = K._math(nt, 'MULTIPLY', f, K._math(nt, 'MULTIPLY_ADD', streak, dirt * 2, 1 - dirt))
    h = grey(nt, picture(nt, 'yellow_plaster_disp_1k.jpg', 2.6, colour=False))
    if courses:
        line = band(nt, stripes(nt, courses, 'v'), 0.05, 0.95)
        f = K._math(nt, 'MULTIPLY', f, K._math(nt, 'MULTIPLY_ADD', line, 0.34, 0.66))
        h = K._math(nt, 'ADD', K._math(nt, 'MULTIPLY', h, 0.3), line)
    m.color = K._mul_color(nt, K.srgb(colour), f)
    m.height, m.bump_strength, m.bump_distance = h, 0.45, 0.012
    return m.finish()


def tiles(name):
    m = Mat(name, tint=1.0, rough=0.82)
    nt = m.nt
    age = pnoise(nt, scale=0.55, detail=3, rough=0.5, seed=33)
    # New tiles in the photograph, a century of sun and lichen on a roof.
    aged = K._mix(nt, 0.55, picture(nt, 'clay_roof_tiles_02_diff_1k.jpg', 2.5), K.srgb((166, 128, 104)))
    relief = K._math(nt, 'MULTIPLY_ADD', grey(nt, picture(nt, 'clay_roof_tiles_02_disp_1k.jpg', 2.5, colour=False)), 0.9, 0.5)
    m.color = K._mul_color(nt, aged, K._math(nt, 'MULTIPLY', relief, K._math(nt, 'MULTIPLY_ADD', age, 0.7, 0.72)))
    m.height = grey(nt, picture(nt, 'clay_roof_tiles_02_disp_1k.jpg', 2.5, colour=False))
    m.bump_strength, m.bump_distance = 0.8, 0.045
    return m.finish()


def slates(name):
    """Small grey roof slates, lifted to a middle grey: slate blue or the brown of clay tiles come from the tint."""
    m = Mat(name, tint=1.0, rough=0.72)
    nt = m.nt
    age = pnoise(nt, scale=0.6, detail=3, rough=0.5, seed=35)
    f = K._math(nt, 'MULTIPLY_ADD', grey(nt, picture(nt, 'grey_roof_01_diff_1k.jpg', 2.5)), 1.1, 0.13)
    f = K._math(nt, 'MULTIPLY', f, K._math(nt, 'MULTIPLY_ADD', age, 0.6, 0.75))
    m.color = K._mul_color(nt, (1.0, 1.0, 1.0), f)
    m.height = grey(nt, picture(nt, 'grey_roof_01_disp_1k.jpg', 2.5, colour=False))
    m.bump_strength, m.bump_distance = 0.7, 0.03
    return m.finish()
