"""Ground height under the towns, as the game draws it: the local 8 m surveys first, the country's height cells after.

The country's heights are made by ../cells.py and ../tiles.py (session "Türkiye haritası"). TR_COUNTRY = the folder with its
cells/ and height.npy, when that is not this tree's own cache.
"""
from functools import lru_cache
import os
from pathlib import Path

import numpy as np

from townlib import tr
from rasters import INSETS

COUNTRY = Path(os.environ.get('TR_COUNTRY', tr.CACHE))
X0, Z0 = -325632, -335872                           # corner of the height tiles
CELL, STEP = 4096, 64                               # a level 8 tile, the country's base grid


@lru_cache(maxsize=1)
def surveys():
    out = []
    for g in INSETS:
        try:
            out.append((g, g.array('height')))
        except FileNotFoundError:
            pass
    return out


@lru_cache(maxsize=1)
def base():
    f = COUNTRY / 'height.npy'
    if not f.exists():
        raise SystemExit(f'{f} is missing: set TR_COUNTRY to the folder of the country heights (see README.md)')
    return np.load(f, mmap_mode='r')


@lru_cache(maxsize=64)
def cell(i, j):
    f = COUNTRY / 'cells' / f'{i}_{j}.npy'
    return np.load(f) if f.exists() else None


def bilinear(a, u, v):
    i, j = min(int(u), a.shape[1]-2), min(int(v), a.shape[0]-2)
    q = np.asarray(a[j:j+2, i:i+2], float)
    u, v = u-i, v-j
    return float((q[0, 0]*(1-u)+q[0, 1]*u)*(1-v) + (q[1, 0]*(1-u)+q[1, 1]*u)*v)


def known(x, z):
    """The array and position that hold this point, or None where no survey is on this machine."""
    for g, a in surveys():
        if g.contains(x, z, g.dem*2):
            return a, (x-g.x)/g.dem, (z-g.z)/g.dem
    i, j = int((x-X0)//CELL), int((z-Z0)//CELL)
    a = cell(i, j)
    if a is not None:
        d = CELL/(a.shape[0]-1)
        return a, (x-X0-i*CELL)/d, (z-Z0-j*CELL)/d
    a = base()
    if X0 <= x < X0+(a.shape[1]-1)*STEP and Z0 <= z < Z0+(a.shape[0]-1)*STEP:
        return a, (x-X0)/STEP, (z-Z0)/STEP
    return None


def height(x, z):
    """Bilinear sample; 0 where there is no survey."""
    at = known(x, z)
    return bilinear(*at) if at else 0.


def sea(x, z):
    """True where a survey says water: the height grids hold exactly 0 there and nowhere on land."""
    return known(x, z) is not None and abs(height(x, z)) < .02


def surf(x, z):
    """Sea, or so near to it that the country's coarser shore, as seen from further away, puts water there. Only for houses that
    nobody mapped at this place."""
    if sea(x, z) or any(g.contains(x, z, g.dem*2) for g, _ in surveys()):
        return sea(x, z)
    return height(x, z) < .6 or any(sea(x+dx, z+dz) for dx, dz in ((14, 0), (-14, 0), (0, 14), (0, -14), (10, 10), (10, -10), (-10, 10), (-10, -10)))
