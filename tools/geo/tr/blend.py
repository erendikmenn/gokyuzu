"""The photographs around İstanbul's square turn into its colours.

İstanbul's own pictures show another year and season: its forests are green where the composite of the country has them
brown, and the change stood as a straight line across Thrace. Both pictures cover the inside of the square. There, near
each point of its edge, a linear map of the composite's colours to İstanbul's is fitted; outside, the photographs start
with that map at the edge and are their own again FADE metres on. What the map leaves (a field of another colour, a slope in
the shade) is carried out over the edge as well, the wider the difference the farther.
"""
from functools import lru_cache

import numpy as np
from scipy import ndimage as nd

from common import CACHE, E0, IST, X0, Z0, bounds

FADE = 32768                           # (one ring of level 5 blocks)
DEPTH = 12000                          # the ground inside the edge that is compared
CELL = 2048
REACH = 6000                           # one standard deviation of the weights along the edge
REST = ((2400, 16000), (700, 4500), (200, 1300))      # what is left at the edge: blurred so far (m), gone so far out (m)
LINE = 600000-E0                       # the composite changes from one 100 km tile to the next, 2.4 km west of the square


def smooth(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


@lru_cache(1)
def edge_maps():
    """Colour maps (4 x 3: red, green, blue, one -> colour) of the cells inside the square, the outer ones usable; and what
    they leave there, a picture (64 m) for each width of REST."""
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
    seen = good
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
    maps = np.linalg.solve(xx+hold, xy+hold@whole)
    at = (np.arange(n)+.5)*STEP/CELL-.5
    rest = np.where(seen[..., None], y-mapped(maps, c[..., :3], at, at), 0).astype('float32')
    out, last = [], 0
    for wide, _ in REST:
        w = nd.gaussian_filter(seen.astype('float32'), wide/STEP)
        v = np.stack([nd.gaussian_filter(rest[..., q], wide/STEP) for q in range(3)], -1)/(w+.05)[..., None]
        out.append(v-last)                                 # (each width adds what the wider one has missed)
        last = v
    return maps, out


def mapped(maps, c, v, u):
    """The colours c with the maps at the rows v and columns u of the cells."""
    at = np.meshgrid(np.clip(v, 0, len(maps)-1), np.clip(u, 0, len(maps)-1), indexing='ij')
    new = np.empty(c.shape, 'float32')
    for q in range(3):
        m = [nd.map_coordinates(maps[..., p, q], at, order=1).astype('float32') for p in range(4)]
        new[..., q] = m[0]*c[..., 0]+m[1]*c[..., 1]+m[2]*c[..., 2]+m[3]
    return new


@lru_cache(1)
def line_step():
    """What the ground east of LINE is brighter (red, green, blue), row by row of the base from FADE north of the square."""
    from base import STEP
    from photos import clear_air
    x0, z0, s = bounds(*IST)
    i, j, n = round((LINE-X0)/STEP), round((z0-FADE-Z0)/STEP), (s+2*FADE)//STEP
    c = np.asarray(np.load(CACHE/'base_rgb.npy', mmap_mode='r')[j:j+n, i-8:i+8])
    c, good = clear_air(c[..., :3]).astype('float32'), (c[..., 3] > 0).all(1).astype('float32')
    w = nd.gaussian_filter1d(good, 1500/STEP)+.05
    return np.stack([nd.gaussian_filter1d((c[:, 9:15, q].mean(1)-c[:, 1:7, q].mean(1))*good, 1500/STEP)/w for q in range(3)], -1)


def match(rgb, land, x, z, step):
    """rgb: a picture with its north-west corner at x, z and texels of step metres; land: 0 (water, left alone) .. 1."""
    x0, z0, s = bounds(*IST)
    h, w = rgb.shape[:2]
    px, pz = x+(np.arange(w)+.5)*step, z+(np.arange(h)+.5)*step
    dx, dz = (np.maximum(0, np.maximum(o-p, p-o-s)) for p, o in ((px, x0), (pz, z0)))
    if np.hypot(dx.min(), dz.min()) >= FADE:
        return rgb
    (maps, rest), out = edge_maps(), rgb.copy()
    u, v = ((np.clip(p, o, o+s)-o)/CELL-.5 for p, o in ((px, x0), (pz, z0)))
    n = len(rest[0])
    ru, rv = (np.clip((p-o)/s*n-.5, 1, n-2) for p, o in ((px, x0), (pz, z0)))      # (the nearest point of the edge)
    for a in range(0, h, 256):
        r = slice(a, min(h, a+256))
        far = np.hypot(dx[None], dz[r, None]).astype('float32')
        fade = 1-smooth(far/FADE)
        if not fade.any():
            continue
        c, new = rgb[r].astype('float32'), 0
        west = (px < LINE)*(1-smooth((LINE-px)/16000))
        if west.any():
            k = (pz[r]-z0+FADE)/(s+2*FADE)*len(line_step())-.5
            rows = np.stack([np.interp(k, np.arange(len(line_step())), line_step()[:, q]) for q in range(3)], -1)
            new = rows[:, None]*(west[None]*fade)[..., None]
        c = c+new
        new = new+(mapped(maps, c, v[r], u)-c)*fade[..., None]
        for w, (_, gone) in zip(rest, REST):
            near = 1-smooth(far/gone)
            if near.any():
                at = np.meshgrid(rv[r], ru, indexing='ij')
                new += np.stack([nd.map_coordinates(w[..., q], at, order=1) for q in range(3)], -1)*near[..., None]
        out[r] = np.rint(rgb[r]+new*land[r][..., None]).clip(0, 255).astype('uint8')
    return out
