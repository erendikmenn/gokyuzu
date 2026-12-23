"""Second half of ck_finish.py (project venv): ck_col, ck_light, ck_surface, ck_props -> colour JPEG and roughness / metal PNG.
  python ck_finish_comp.py <cache> <colour.jpg> <orm.png> <size> <orm size> <look as JSON>"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

LOOK = dict(
    floor=0.17, gain=0.96, gamma=1.05,       # shade = floor + gain * light ^ gamma; light 1 = the brightest tenth of the cabin
    grain=0.12, mottle=0.22,                 # noise in the paint, fine and broad
    rub=0.55, bare=(0.30, 0.31, 0.32),       # worn edges: how much lighter, and the metal under the paint
)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def filled(img, have):
    i = ndimage.distance_transform_edt(~have, return_distances=False, return_indices=True)
    return img[i[0], i[1]]


def grown(img, size, order=1):
    k = size / img.shape[0]
    return img if k == 1 else ndimage.zoom(img, (k, k) + (1,) * (img.ndim - 2), order=order)


def main(cache, colour, orm, size, orm_size, look):
    k = {**LOOK, **look}
    load = lambda n: np.load(os.path.join(cache, n + '.npy')).astype(np.float32)
    col, light, surf, props = load('ck_col'), load('ck_light'), load('ck_surface'), load('ck_props')
    have = col[..., 3] > 0.5
    L = filled(light[..., :3].mean(-1), light[..., 3] > 0.5)
    L = grown(ndimage.gaussian_filter(L, 0.8), size)
    ref = np.percentile(L[have], 90)
    L = np.clip(L / max(ref, 1e-4), 0, 1.2)
    P = grown(filled(props[..., :3], props[..., 3] > 0.5), size, 0)
    wear, rough, metal = P[..., 0], P[..., 1], P[..., 2]
    S = filled(surf[..., :3], surf[..., 3] > 0.5)
    edge, broad, fine = smooth(0.10, 0.62, 1 - S[..., 0]), S[..., 1], S[..., 2]
    img = col[..., :3] * (1 + k['mottle'] * (broad - 0.5) * 2 + k['grain'] * (fine - 0.5) * 2)[..., None]
    # a rubbed edge is lighter all along, and bare where hands and boots pass: patches of the broad noise
    bare = wear * edge * smooth(0.50, 0.66, broad * 0.75 + fine * 0.25 + 0.10 * edge)
    img = img * (1 + k['rub'] * wear * edge)[..., None] + 0.010 * (wear * edge)[..., None]
    img += (np.array(k['bare'], np.float32) - img) * (0.85 * bare)[..., None]
    img *= (k['floor'] + k['gain'] * L ** k['gamma'])[..., None]
    img = filled(np.clip(img, 0, 1), have)
    srgb = np.where(img <= 0.0031308, img * 12.92, 1.055 * np.power(img, 1 / 2.4) - 0.055)
    Image.fromarray((np.flipud(srgb) * 255 + 0.5).astype(np.uint8)).save(colour, quality=95, subsampling=0)
    # roughness: worn and handled places shine a little, dark corners do not reflect the sky at all
    rough = rough + 0.10 * (broad - 0.5) - 0.22 * bare - 0.06 * wear * edge
    rough = 1 - (1 - np.clip(rough, 0.2, 1)) * smooth(0.10, 0.75, L)
    metal = np.maximum(metal, 0.75 * bare)
    out = np.stack([np.ones_like(rough), rough, metal], -1)
    out = filled(out, have).reshape(orm_size, size // orm_size, orm_size, size // orm_size, 3).mean((1, 3))
    Image.fromarray((np.flipud(np.clip(out, 0, 1)) * 255 + 0.5).astype(np.uint8)).save(orm)
    print('finish: coverage %.2f, light ref %.3f, worn %.3f' % (have.mean(), ref, bare[have].mean()))


if __name__ == '__main__':
    main(*sys.argv[1:4], int(sys.argv[4]), int(sys.argv[5]), json.loads(sys.argv[6]))
