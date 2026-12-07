"""Map v2 sample: building meshes from the rule set (.cache/v2/buildings.json, see v2_rules.py) for ?mapexp=g0|g1|g2.

usage: .venv/bin/python tools/mapexp/v2_buildings.py [--classes]
  --classes   g2c: walls from the district facade classes (v2_rules.wall_class) on the atlas_c layers
              -> buildings_c.{bin,json}; everything else (seed, roofs, shop fronts) identical
Per building (landmark parts skipped: the hand-made landmark models stand there):
  walls      footprint (+ courtyard holes) extruded from 4 m below the base to the eaves; facade u snapped so every
             wall holds whole atlas cells, v = metres / cell height (one storey = 3.1 m = half a 2-storey cell)
  ground fl. shop front (gf_storefront) on walls whose midpoint is within 9 m of a street (road mask), else the wall
  roof       hipped (near-rectangular footprints, rule set): on the minimum rectangle + 0.35 m eaves, 28° pitch,
             tile rows parallel to the eaves; flat: constrained triangulation + 0.6 m parapet + water tanks
  cumba      bay window box on the longest street-facing wall (≥ 3 storeys, rule set): 0.8 m deep, from the first floor
The roof colour is not baked: the engine projects the AI ground image onto every upward face by world xz, so roofs
and ground cannot disagree (Fable v2 design review).
Output: assets/ist/_exp/v2/buildings.bin + buildings.json (vertex ranges per building for the ground anchoring).
Attributes (interleaved per array): position f32×3 (local m, y above the building base), normal i8×4 (normalized),
aFacade f32×2, aLayer u8×2 (atlas layer, seed), aTint u8×4 (normalized multiplier); index u32.
"""
import json
import math
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import Polygon

from regions import ROOT, REGIONS
import sys

from v2_rules import L, rng, wall_class

V2 = ROOT / '.cache/v2'
OUT = ROOT / 'assets/ist/_exp/v2'
X0, Z0, SX, SZ, RES = REGIONS['v2']
CLASSES = '--classes' in sys.argv
SUFFIX = '_c' if CLASSES else ''
LAYERS = {l['index']: l for l in json.loads((ROOT / f'assets/ist/_exp/atlas{SUFFIX}/atlas.json').read_text())['layers']}
LAYER_ID = {l['name']: i for i, l in LAYERS.items()}
GF_H = 4.2
BELOW = 8.0   # skirt below the anchor (slopes; Fable review)


class Mesh:
    def __init__(self):
        self.p, self.n, self.f, self.l, self.t, self.i = [], [], [], [], [], []

    def tri(self, a, b, c, fa, fb, fc, layer, seed, tint, want=None):
        a, b, c = map(np.asarray, (a, b, c))
        n = np.cross(b - a, c - a); ln = np.linalg.norm(n)
        if ln < 1e-9: return
        n = n / ln
        if want is not None and np.dot(n, want) < 0: b, c, fb, fc, n = c, b, fc, fb, -n
        base = len(self.p)
        for v, fv in ((a, fa), (b, fb), (c, fc)):
            self.p.append(v); self.n.append(n); self.f.append(fv); self.l.append((layer, seed)); self.t.append(tint)
        self.i += [base, base + 1, base + 2]

    def quad(self, a, b, c, d, fa, fb, fc, fd, layer, seed, tint, want):
        self.tri(a, b, c, fa, fb, fc, layer, seed, tint, want)
        self.tri(a, c, d, fa, fc, fd, layer, seed, tint, want)


def wall(m, p0, p1, y0, y1, layer, seed, tint, outward, v0=0.0, u_cells=None):
    W, H = LAYERS[layer]['W'], LAYERS[layer]['H']
    ln = math.dist(p0, p1)
    if ln < 0.05: return
    uc = u_cells or max(1, round(ln / W))
    a, b = (p0[0], y0, p0[1]), (p1[0], y0, p1[1])
    c, d = (p1[0], y1, p1[1]), (p0[0], y1, p0[1])
    va, vb = v0, v0 + (y1 - y0) / H
    m.quad(a, b, c, d, (0, va), (uc, va), (uc, vb), (0, vb), layer, seed, tint, outward)


def outward_normal(p0, p1, ccw):
    dx, dz = p1[0] - p0[0], p1[1] - p0[1]
    n = np.array([dz, 0.0, -dx]) if ccw else np.array([-dz, 0.0, dx])
    return n / max(np.linalg.norm(n), 1e-9)


def ring_ccw(coords):
    a = 0.0
    for (x0, z0), (x1, z1) in zip(coords, coords[1:]): a += x0 * z1 - x1 * z0
    return a > 0


def hipped(m, rect: Polygon, top, seed, tint):
    """Hipped roof on a rectangle (4 corners): ridge along the long axis."""
    c = list(rect.exterior.coords)[:4]
    e0 = np.subtract(c[1], c[0]); e1 = np.subtract(c[2], c[1])
    if np.linalg.norm(e0) < np.linalg.norm(e1): c = c[1:] + c[:1]; e0, e1 = e1, np.subtract(c[3], c[2]) * -1
    c = [np.asarray(v, float) for v in c]
    Lx, S = np.linalg.norm(c[1] - c[0]), np.linalg.norm(c[2] - c[1])
    ux = (c[1] - c[0]) / Lx; uz = (c[2] - c[1]) / S
    rise = S / 2 * math.tan(math.radians(28))
    mid0 = c[0] + uz * S / 2; inset = min(S / 2, Lx / 2)
    r0 = mid0 + ux * inset; r1 = mid0 + ux * (Lx - inset)
    P = lambda v, y: (v[0], y, v[1])
    lay = L['roof_tile']; W = LAYERS[lay]['W']
    slope = math.hypot(S / 2, rise)
    up = lambda d: np.array([d[0], 0, d[1]]) * rise / (S / 2) + np.array([0, 1, 0])
    # long sides (trapezoids): u along the eave, v up the slope
    for e_a, e_b, r_a, r_b, inward in ((c[0], c[1], r0, r1, uz), (c[2], c[3], r1, r0, -uz)):
        ua = np.dot(e_a - c[0], ux) / W; ub = np.dot(e_b - c[0], ux) / W
        ra = np.dot(r_a - c[0], ux) / W; rb = np.dot(r_b - c[0], ux) / W
        m.quad(P(e_a, top), P(e_b, top), P(r_b, top + rise), P(r_a, top + rise),
               (ua, 0), (ub, 0), (rb, slope / W), (ra, slope / W), lay, seed, tint, up(-inward))
    # hip ends (triangles)
    for e_a, e_b, r, outd in ((c[1], c[2], r1, ux), (c[3], c[0], r0, -ux)):
        ua = np.dot(e_a - c[1], uz) / W; ub = np.dot(e_b - c[1], uz) / W; ur = np.dot(r - c[1], uz) / W
        m.tri(P(e_a, top), P(e_b, top), P(r, top + rise), (ua, 0), (ub, 0), (ur, slope / W), lay, seed, tint,
              np.array([outd[0], 0, outd[1]]) + np.array([0, 1, 0]))


def flat_roof(m, poly: Polygon, top, seed, tint, layer):
    W = LAYERS[layer]['W']
    tris = shapely.constrained_delaunay_triangles(poly)
    for t in getattr(tris, 'geoms', []):
        cs = list(t.exterior.coords)[:3]
        m.tri(*[(x, top, z) for x, z in cs], *[(x / W, z / W) for x, z in cs], layer, seed, tint, np.array([0, 1, 0]))


def box(m, cx, cz, sx, sz, y0, y1, layer, seed, tint, ang=0.0):
    ca, sa = math.cos(ang), math.sin(ang)
    pts = [(cx + ca * x - sa * z, cz + sa * x + ca * z) for x, z in ((-sx, -sz), (sx, -sz), (sx, sz), (-sx, sz))]
    ccw = ring_ccw(pts + pts[:1])
    for k in range(4):
        p0, p1 = pts[k], pts[(k + 1) % 4]
        wall(m, p0, p1, y0, y1, layer, seed, tint, outward_normal(p0, p1, ccw), u_cells=1)
    m.quad(*[(x, y1, z) for x, z in pts], (0, 0), (1, 0), (1, 1), (0, 1), layer, seed, tint, np.array([0, 1, 0]))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    data = json.loads((V2 / 'buildings.json').read_text())
    masks = np.load(V2 / 'masks.npz')
    road = masks['road']
    street_d = ndimage.distance_transform_edt(~np.isin(road, (1, 2, 3, 4, 5))) * RES   # m to a street
    N = road.shape[0]

    def dist_to_street(x, z):
        i, j = int((x - X0) / RES), int((z - Z0) / RES)
        return float(street_d[min(N - 1, max(0, j)), min(N - 1, max(0, i))])

    m = Mesh()
    ranges, stats = [], {'buildings': 0, 'hipped': 0, 'flat': 0, 'shopfront_walls': 0, 'cumba': 0, 'tanks': 0}
    for b in data['buildings']:
        if b['landmark']: continue
        poly = Polygon(b['ext'], b['holes']).buffer(0)
        if poly.is_empty or poly.area < 12 or poly.geom_type != 'Polygon': continue
        v_start, i_start = len(m.p), len(m.i)
        seed = int(rng(b['id'], 'seed') * 255)
        tint = tuple(b['tint']) + (255,)
        white = (255, 255, 255, 255)
        top = b['height']
        wl = b['wallLayer']
        shop_ok = b['wall'] != 'civic_stone'
        cumba_ok = b['cumba']
        if CLASSES:
            cls, var = wall_class(b['id'], b['tags'], poly.area, b['levels'], b['roof'], *poly.centroid.coords[0])
            wl = LAYER_ID[f'{cls}_{var}']
            shop_ok = cls != 'kagir'
            cumba_ok = cumba_ok and cls == 'apt6090'      # ahşap cells paint their own cumba; no bay on masonry
            if cls != 'apt6090': tint = white = (255, 255, 255, 255)   # the cell carries the colour (no double tint)
        hip = b['roof'] == 'hipped'
        rect = poly.minimum_rotated_rectangle if hip else None
        if hip and (rect.geom_type != 'Polygon' or len(rect.exterior.coords) != 5): hip = False
        cx, cz = poly.centroid.x, poly.centroid.y
        # the engine sinks live buildings by centroid with the same strict test (inV2): edge buildings stay live
        if not (X0 < cx < X0 + SX and Z0 < cz < Z0 + SZ): continue
        if CLASSES: stats[cls] = stats.get(cls, 0) + 1
        # tagged hipped roofs on L-shapes / courtyards: flat instead (Fable review)
        if hip and (poly.interiors or poly.area / rect.area < 0.7): hip = False
        # walls
        best = None
        rings = [list(poly.exterior.coords)] + [list(h.coords) for h in poly.interiors]
        for k, ring in enumerate(rings):
            ccw = ring_ccw(ring)
            if k > 0: ccw = not ccw   # courtyard walls face into the courtyard
            for p0, p1 in zip(ring, ring[1:]):
                n = outward_normal(p0, p1, ccw)
                ln = math.dist(p0, p1)
                mid = ((p0[0] + p1[0]) / 2 + n[0] * 1.5, (p0[1] + p1[1]) / 2 + n[2] * 1.5)
                sd = dist_to_street(*mid) if k == 0 else 99
                yt = top + (0.6 if not hip else 0.0)
                if shop_ok and sd < 9 and ln > 3 and top > GF_H + 2:
                    wall(m, p0, p1, -BELOW, GF_H, L['gf_storefront'], seed, white, n, v0=-BELOW / LAYERS[L['gf_storefront']]['H'])
                    wall(m, p0, p1, GF_H, yt, wl, seed, tint, n)
                    stats['shopfront_walls'] += 1
                else:
                    wall(m, p0, p1, -BELOW, yt, wl, seed, tint, n, v0=-BELOW / LAYERS[wl]['H'])
                if k == 0 and sd < 9 and ln >= 6 and (best is None or ln > best[0]): best = (ln, p0, p1, n)
        # roof
        if hip:
            hipped(m, rect.buffer(0.35, join_style=2), top, seed, white); stats['hipped'] += 1
        else:
            flat_roof(m, poly, top, seed, white, b['roofLayer']); stats['flat'] += 1
            # parapet inner face (the outer face is the wall running 0.6 m above the roof)
            for p0, p1 in zip(poly.exterior.coords, list(poly.exterior.coords)[1:]):
                wall(m, p1, p0, top, top + 0.6, L['blank_stucco'], seed, tint, -outward_normal(p0, p1, ring_ccw(list(poly.exterior.coords))), u_cells=1)
            # water tanks / solar heaters (rule set): 1–3 small boxes inside the roof
            inner = poly.buffer(-1.5)
            if not inner.is_empty and inner.area > 4:
                ntk = 1 + int(rng(b['id'], 'tk') * 3)
                minx, minz, maxx, maxz = inner.bounds
                for q in range(ntk):
                    for _ in range(6):
                        x = minx + rng(b['id'], f'tx{q}{_}') * (maxx - minx); z = minz + rng(b['id'], f'tz{q}{_}') * (maxz - minz)
                        if inner.contains(shapely.Point(x, z)):
                            box(m, x, z, 0.6, 0.6, top, top + 1.1, L['blank_stucco'], seed, (240, 240, 236, 255)); stats['tanks'] += 1
                            break
                if b.get('solar'):
                    x, z = inner.centroid.x, inner.centroid.y
                    if inner.contains(shapely.Point(x, z)):
                        box(m, x, z, 1.0, 0.5, top, top + 0.5, L['roof_tar'], seed, (70, 90, 140, 255), ang=rng(b['id'], 'sa') * 3.14)
        # cumba: a bay window on the longest street-facing wall
        if cumba_ok and best and b['levels'] >= 3:
            ln, p0, p1, n = best
            d = np.subtract(p1, p0) / ln
            w = min(ln * 0.45, 6.0)
            mid = np.add(p0, p1) / 2
            a0, a1 = mid - d * w / 2, mid + d * w / 2
            o0, o1 = a0 + n[[0, 2]] * 0.8, a1 + n[[0, 2]] * 0.8
            y0, y1 = GF_H + 0.2, top - 0.3   # above the shop-front band
            wall(m, tuple(o0), tuple(o1), y0, y1, wl, seed, tint, n, v0=y0 / LAYERS[wl]['H'])
            side = np.array([d[0], 0, d[1]])
            wall(m, tuple(a0), tuple(o0), y0, y1, wl, seed, tint, -side, u_cells=1)
            wall(m, tuple(o1), tuple(a1), y0, y1, wl, seed, tint, side, u_cells=1)
            m.quad((a0[0], y1, a0[1]), (o0[0], y1, o0[1]), (o1[0], y1, o1[1]), (a1[0], y1, a1[1]),
                   (0, 0), (1, 0), (1, 1), (0, 1), L['roof_concrete'], seed, white, np.array([0, 1, 0]))
            m.quad((a0[0], y0, a0[1]), (o0[0], y0, o0[1]), (o1[0], y0, o1[1]), (a1[0], y0, a1[1]),
                   (0, 0), (1, 0), (1, 1), (0, 1), wl, seed, tint, np.array([0, -1, 0]))
            stats['cumba'] += 1
        # ground anchor: the engine takes the lowest terrain height under the centroid and up to 8 footprint corners
        ext = list(poly.exterior.coords)[:-1]
        pts = [ext[int(q * len(ext) / 8)] for q in range(min(8, len(ext)))]
        ranges.append([round(cx, 2), round(cz, 2), v_start, len(m.p), [round(c, 1) for p_ in pts for c in p_]])
        stats['buildings'] += 1

    P = np.asarray(m.p, np.float32)
    Nn = np.clip(np.round(np.asarray(m.n, np.float32) * 127), -127, 127).astype(np.int8)
    Nn = np.concatenate([Nn, np.zeros((len(Nn), 1), np.int8)], 1)
    F = np.asarray(m.f, np.float32)
    La = np.asarray(m.l, np.uint8)
    T = np.asarray(m.t, np.uint8)
    I = np.asarray(m.i, np.uint32)
    parts, meta, off = [], {}, 0
    for name, arr, size in (('position', P, 3), ('normal', Nn, 4), ('aFacade', F, 2), ('aLayer', La, 2), ('aTint', T, 4), ('index', I, 1)):
        buf = arr.tobytes(); pad = (-len(buf)) % 4
        meta[name] = {'offset': off, 'type': str(arr.dtype), 'size': size, 'count': int(arr.shape[0])}
        parts.append(buf + b'\0' * pad); off += len(buf) + pad
    (OUT / f'buildings{SUFFIX}.bin').write_bytes(b''.join(parts))
    stats.update(vertices=int(len(P)), triangles=int(len(I) // 3), bytes=off)
    (OUT / f'buildings{SUFFIX}.json').write_text(json.dumps({'region': [X0, Z0, SX, SZ], 'attributes': meta, 'ranges': ranges, 'stats': stats}))
    print(json.dumps(stats))


if __name__ == '__main__':
    main()
