"""The photographs around İstanbul's square turn into its colours.

İstanbul's own pictures show another year and season: its forests are green where the composite of the country has them
brown, and the change stood as a straight line across Thrace. Both pictures cover the inside of the square. There, near
each point of its edge, a linear map of the composite's colours to İstanbul's is fitted; outside, the photographs start
with that map at the edge and are their own again FADE metres on.
"""
from functools import lru_cache

import numpy as np
from scipy import ndimage as nd

from common import CACHE, IST, X0, Z0, bounds

FADE = 32768                           # (one ring of level 5 blocks)
DEPTH = 12000                          # the ground inside the edge that is compared
CELL = 2048
REACH = 6000                           # one standard deviation of the weights along the edge


@lru_cache(1)
def edge_maps():
    """Colour maps (4 x 3: red, green, blue, one -> colour) of the cells inside the square, the outer ones usable."""
    from base import STEP
    from photos import clear_air, picture
    x, z, s = bounds(*IST)
    n, k = s//STEP, CELL//STEP
    j, i = round((z-Z0)/STEP), round((x-X0)/STEP)
    ours = np.load(CACHE/'base_rgb.npy', mmap_mode='r')[j:j+n, i:i+n]
    want, d = np.zeros((n, n, 4), 'uint8'), 5-IST[0]
    for v in range(1 << d):
        for u in range(1 << d):
            p = picture(5, (IST[1] << d)+u, (IST[2] << d)+v)
            if p is not None:
                want[v*512:v*512+512, u*512:u*512+512] = p
    good = (ours[..., 3] > 0) & (want[..., 3] == 255)
    a = np.minimum(np.arange(n), np.arange(n)[::-1])*STEP
    good &= np.minimum(a[:, None], a[None]) < DEPTH
    good = nd.binary_erosion(good, iterations=2)
    c, y = (nd.uniform_filter(v.astype('float64'), (3, 3, 0)) for v in (clear_air(ours[..., :3]), want[..., :3]))
    c = np.dstack([c, np.ones((n, n))])

    def cells(v):
        return (v*good).reshape(n//k, k, n//k, k).sum(axis=(1, 3))
    xx = np.stack([cells(c[..., p]*c[..., q]) for p in range(4) for q in range(4)], -1)
    xy = np.stack([cells(c[..., p]*y[..., q]) for p in range(4) for q in range(3)], -1)
    whole = np.linalg.solve(xx.sum((0, 1)).reshape(4, 4), xy.sum((0, 1)).reshape(4, 3))
    xx, xy = (nd.gaussian_filter(v, (REACH/CELL, REACH/CELL, 0), mode='constant') for v in (xx, xy))
    xx, xy = xx.reshape(*xx.shape[:2], 4, 4), xy.reshape(*xy.shape[:2], 4, 3)
    # where the edge crosses the sea, or shows one colour only, the map of the whole edge counts
    hold = np.diag([400., 400., 400., 4.])*12
    return np.linalg.solve(xx+hold, xy+hold@whole)


def match(rgb, land, x, z, step):
    """rgb: a picture with its north-west corner at x, z and texels of step metres; land: 0 (water, left alone) .. 1."""
    x0, z0, s = bounds(*IST)
    h, w = rgb.shape[:2]
    px, pz = x+(np.arange(w)+.5)*step, z+(np.arange(h)+.5)*step
    dx, dz = (np.maximum(0, np.maximum(o-p, p-o-s)) for p, o in ((px, x0), (pz, z0)))
    if np.hypot(dx.min(), dz.min()) >= FADE:
        return rgb
    maps, out = edge_maps(), rgb.copy()
    n = len(maps)
    u, v = (np.clip((p-o)/CELL-.5, 0, n-1) for p, o in ((px, x0), (pz, z0)))
    for a in range(0, h, 256):
        r = slice(a, min(h, a+256))
        t = np.clip(np.hypot(dx[None], dz[r, None])/FADE, 0, 1).astype('float32')
        fade = 1-t*t*(3-2*t)
        if not fade.any():
            continue
        c = rgb[r].astype('float32')
        at = np.meshgrid(v[r], u, indexing='ij')
        new = np.empty_like(c)
        for q in range(3):
            m = [nd.map_coordinates(maps[..., p, q], at, order=1).astype('float32') for p in range(4)]
            new[..., q] = m[0]*c[..., 0]+m[1]*c[..., 1]+m[2]*c[..., 2]+m[3]
        out[r] = np.rint(c+(new-c)*(fade*land[r])[..., None]).clip(0, 255).astype('uint8')
    return out
