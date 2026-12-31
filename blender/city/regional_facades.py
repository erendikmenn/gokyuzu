"""Render one country's building set for the world map and pack it for the game.

  Blender -b -P blender/city/regional_facades.py -- italy [--only name,...] [--samples 64] [--pack-only]

Eight cells (blender/city/regional/<id>.py CELLS) are modelled and rendered with the passes of facade_atlas.py and
packed 4 x 2 into src/maps/world/regions/<id>/<cell size>/{albedo,mat,nrm}.webp, with the channels of the San Francisco
atlas (tools/geo/city_atlas.py). The game copies them over the spare layers of that atlas while the country is flown over.
"""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'common'), os.path.join(HERE, 'regional')]
import facade_atlas as A  # noqa: E402
import facade_kit as K  # noqa: E402
from util import REPO, reset_scene  # noqa: E402

SIZES, GRID = (512, 256, 128), (4, 2)
RES = 1024
PASSES = ('albedo', 'data', 'win', 'normal')


def render(folder, name, builder, kind, W, H, samples):
    reset_scene()
    K.new_cell(W, H, 'roof' if kind == 'roof' else 'facade')
    sc = A.setup_render(RES, samples)
    A.camera(kind, W, H, RES)
    # The cell is stored square whatever its size in metres. Render it so instead of stretching afterwards.
    sc.render.resolution_x = sc.render.resolution_y = RES
    sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = max(1.0, W / H), max(1.0, H / W)
    builder()
    for mode, suffix in zip(('beauty', 'data', 'win', 'normal'), PASSES):
        beauty = mode == 'beauty'
        A.world(1.0 if beauty else 0.0)
        K.set_all_modes(mode)
        sc.cycles.samples = samples if beauty else 16
        sc.cycles.use_denoising = beauty
        sc.view_settings.view_transform = 'Standard' if beauty else 'Raw'
        sc.render.filepath = os.path.join(folder, f'{name}_{suffix}.png')
        bpy.ops.render.render(write_still=True)
    print(f'[regional] {name}', flush=True)


def load(path):
    """The stored bytes of a PNG as (row from the top, column, rgb), 0..1."""
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], 4)[::-1, :, :3].copy()
    bpy.data.images.remove(im)
    return a


def shrink(a, size):
    n = a.shape[0] // size
    return a.reshape(size, n, size, n, 3).mean((1, 3))


linear = lambda x: np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)


def save(path, a, quality):
    h, w, _ = a.shape
    im = bpy.data.images.new('pack', w, h, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(a, 0, 1)[::-1]
    im.pixels.foreach_set(px.ravel())
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'WEBP'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.quality = quality
    sc.view_settings.view_transform = 'Raw'
    im.file_format = 'WEBP'
    im.filepath_raw = path
    im.save(quality=quality)
    bpy.data.images.remove(im)


def pack(folder, out, cells):
    for size in SIZES:
        sheet = [np.zeros((GRID[1] * size, GRID[0] * size, 3), np.float32) for _ in range(3)]
        for i, (name, _, kind, *_) in enumerate(cells):
            a, d, w, n = (load(os.path.join(folder, f'{name}_{p}.png')) for p in PASSES)
            # Uniform white sky: walls are scaled to a real albedo as in city_atlas.py.
            a = srgb(shrink(linear(a), size)) * (1.0 if kind == 'roof' else 0.84)
            d, w, n = shrink(d, size), shrink(w, size), shrink(n, size) * 2 - 1
            if kind == 'roof':
                # Lapped tiles lean one way. The game's roof already has its pitch.
                n[..., :2] -= n[..., :2].mean((0, 1))
            n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
            at = np.s_[i // GRID[0] * size:(i // GRID[0] + 1) * size, i % GRID[0] * size:(i % GRID[0] + 1) * size]
            sheet[0][at] = a
            sheet[1][at] = np.stack([d[..., 0], d[..., 1], w[..., 0]], -1)
            sheet[2][at] = np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, d[..., 2]], -1)
        os.makedirs(os.path.join(out, str(size)), exist_ok=True)
        for key, a, q in zip(('albedo', 'mat', 'nrm'), sheet, (88, 90, 90)):
            path = os.path.join(out, str(size), key + '.webp')
            save(path, a, q)
            print(f'[regional] {path[len(REPO) + 1:]} {os.path.getsize(path) // 1024} KB', flush=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    region = argv[0]
    option = lambda key, other: argv[argv.index(key) + 1] if key in argv else other
    cells = __import__(region).CELLS
    assert len(cells) == GRID[0] * GRID[1]
    folder = os.path.join(REPO, 'data', 'world', 'cache', 'regional', region)
    out = os.path.join(REPO, 'src', 'maps', 'world', 'regions', region)
    os.makedirs(folder, exist_ok=True)
    only = option('--only', '')
    if '--pack-only' not in argv:
        for name, builder, kind, W, H, _ in cells:
            if not only or name in only.split(','):
                render(folder, name, builder, kind, W, H, int(option('--samples', 64)))
    pack(folder, out, cells)


if __name__ == '__main__':
    main()
