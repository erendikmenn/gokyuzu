"""Landmark grade zones: small polygons of the baked terrain set to a fixed height (m MSL) with a narrow blend, for
DSM residue the building / canopy removal (terrain_dsm.py) leaves under a landmark (e.g. the ~8 m bump in front of
Dolmabahçe's wings, where the garden is ~2 m). Applied at BUILD time by terrain_build.py right after the airport
flattening and before the shore ramp / pyramid, so the JS client and the Rust sim read the same graded tiles (a
runtime correction would split their shared ground query).

Data: data/<region>/terrain_grade.json (tracked):
  {"zones": [{"id": str, "enabled": bool, "poly": [[x, z], ...] (local frame, m), "h": m MSL, "blend": m (15-30)}]}
A zone that is not enabled is skipped: enable it in the same change that re-anchors the landmark model to the graded
ground, and rebuild every terrain-sampled derivative (city / trees / roads tiles) with the terrain bake.
No JSON = no-op. Water samples never change. A zone overlapping an airport zone is an error.
Test: <geo venv>/python tools/geo/test_terrain_grade_zones.py
"""
import json
import os

import numpy as np

MAX_BLEND = 60.0


def load(path=None):
    """Enabled + disabled zones of the region's terrain_grade.json ([] if there is none)."""
    if path is None:
        from geo import DATA_DIR
        path = os.path.join(DATA_DIR, 'terrain_grade.json')
    if not os.path.exists(path):
        return []
    zones = json.load(open(path)).get('zones', [])
    for z in zones:
        assert len(z['poly']) >= 3 and all(len(p) == 2 for p in z['poly']), z.get('id')
        assert 0.0 < float(z.get('blend', 20.0)) <= MAX_BLEND, z.get('id')
    return zones


def _smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def apply(zones, h, water, x0, z0, d, airport_zones=(), log=print):
    """Grade h (sample centres x0 + i*d, z0 + j*d; rows = z) in place-safe fashion and return it: inside an enabled
    zone the land samples become zone['h'], within zone['blend'] m outside they ease back to the DEM (smoothstep of
    the distance), beyond that and on water nothing changes."""
    from scipy import ndimage
    from rasterio import features
    from affine import Affine
    from shapely.geometry import Polygon

    h = np.array(h, np.float32, copy=True)
    for zn in zones:
        if not zn.get('enabled', False):
            log(f'grade zone {zn["id"]}: disabled')
            continue
        poly = Polygon(zn['poly'])
        if not poly.is_valid or poly.area <= 0:
            raise ValueError(f'grade zone {zn["id"]}: invalid polygon')
        B = float(zn.get('blend', 20.0))
        for az in airport_zones:                          # the blend band counts too
            if az is not None and poly.buffer(B).intersects(az):
                raise ValueError(f'grade zone {zn["id"]} (with its blend) overlaps an airport zone')
        tgt = float(zn['h'])
        bx0, bz0, bx1, bz1 = poly.bounds
        i0 = max(0, int((bx0 - B - x0) / d) - 1); i1 = min(h.shape[1], int((bx1 + B - x0) / d) + 2)
        j0 = max(0, int((bz0 - B - z0) / d) - 1); j1 = min(h.shape[0], int((bz1 + B - z0) / d) + 2)
        if i1 <= i0 or j1 <= j0:
            log(f'grade zone {zn["id"]}: outside the grid')
            continue
        shape = (j1 - j0, i1 - i0)
        T = Affine(d, 0, x0 + i0 * d - d / 2, 0, d, z0 + j0 * d - d / 2)
        inside = features.rasterize([(poly, 1)], out_shape=shape, transform=T, dtype=np.uint8, fill=0).astype(bool)
        dout = ndimage.distance_transform_edt(~inside) * d
        w = (1.0 - _smoothstep(0.0, B, dout)).astype(np.float32)
        w[inside] = 1.0
        sub = h[j0:j1, i0:i1].copy()
        land = ~water[j0:j1, i0:i1]
        h[j0:j1, i0:i1] = np.where(land, sub + (tgt - sub) * w, sub)
        dz = np.abs(tgt - sub)[inside & land]
        log(f'grade zone {zn["id"]}: {int(inside.sum())} samples to {tgt:.1f} m (blend {B:.0f} m), '
            f'DEM change median {float(np.median(dz)) if dz.size else 0.0:.1f} m')
    return h
