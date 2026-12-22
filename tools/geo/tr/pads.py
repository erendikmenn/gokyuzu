"""Even ground of the airfields beside their runways, for grade_airport() in rasters.py.

data/tr/airfield_pads.json (tools/geo/tr/airfields-ground.mjs) has per ICAO code, in metres from field['center']:
  planes: {poly: [[x, z], …], level, slope: [sx, sz]}   height = level + sx·x + sz·z: aprons with their halls, car parks
  lines:  {w, pts: [[x, z, height], …]}                 taxiways between runway and apron
"""
import json
import os

import numpy as np

from common import DATA

FILE = os.environ.get('TR_PADS', DATA/'airfield_pads.json')
PADS = json.loads(open(FILE).read())['fields'] if os.path.exists(FILE) else {}


def even_ground(pads, u, v):
    """u: (1, n) x from the centre, v: (m, 1) z from the centre; yields (window, level, distance to the shape, reach)."""
    step = float(u[0, 1]-u[0, 0])

    def window(pts, reach):
        lo, hi = np.min(pts, 0)[:2]-reach-step, np.max(pts, 0)[:2]+reach+step
        i, j = np.searchsorted(u[0], (lo[0], hi[0])), np.searchsorted(v[:, 0], (lo[1], hi[1]))
        return (slice(*j), slice(*i)) if i[1]-i[0] > 1 and j[1]-j[0] > 1 else None

    def to_segments(p, q, x, z):
        """Squared distance to the nearest of the segments p-q, and its number and place along it."""
        best = np.full(np.broadcast_shapes(x.shape, z.shape), np.inf)
        which, along = np.zeros(best.shape, 'int32'), np.zeros(best.shape)
        for k, (a, b) in enumerate(zip(p, q)):
            e = b-a
            t = np.clip(((x-a[0])*e[0]+(z-a[1])*e[1])/max(1e-6, e @ e), 0, 1)
            d = (x-a[0]-t*e[0])**2+(z-a[1]-t*e[1])**2
            near = d < best
            best, which, along = np.where(near, d, best), np.where(near, k, which), np.where(near, t, along)
        return np.sqrt(best), which, along

    for p in (pads or {}).get('planes', ()):
        poly = np.array(p['poly'], 'float64')
        sl = window(poly, 160)
        if sl is None:
            continue
        x, z = u[:, sl[1]], v[sl[0], :]
        d, _, _ = to_segments(np.roll(poly, 1, 0), poly, x, z)
        inside = np.zeros(d.shape, bool)
        for (a, b), (c, e) in zip(np.roll(poly, 1, 0), poly):
            with np.errstate(divide='ignore', invalid='ignore'):
                inside ^= ((b > z) != (e > z)) & (x < (c-a)*(z-b)/(e-b)+a)
        d[inside] = 0
        yield sl, p['level']+p['slope'][0]*x+p['slope'][1]*z, d, 160
    for p in (pads or {}).get('lines', ()):
        pts = np.array(p['pts'], 'float64')
        sl = window(pts, 110)
        if sl is None:
            continue
        d, k, t = to_segments(pts[:-1, :2], pts[1:, :2], u[:, sl[1]], v[sl[0], :])
        h = pts[:, 2]
        yield sl, h[k]+(h[k+1]-h[k])*t, np.maximum(0, d-p['w']/2-8), 90
