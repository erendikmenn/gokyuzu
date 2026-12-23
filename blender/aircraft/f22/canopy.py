"""F-22A canopy: one-piece gold-tinted bubble on a thin frame (sill band, front V seal, rear frame), hinged at the
rear; plus the cockpit tub walls below the sill (closes the fuselage opening, dark)."""
import math
import numpy as np
import bmesh
from mathutils import Vector

import geom as G
from geom import Y, lerp, smoothstep, chain
import oml as O

M_GLASS, M_FRAME, M_SILL = 0, 1, 2     # (M_SILL: the painted band under the glass, split off as `canopy_sill`)
NS, NU = 70, 20          # stations, points per half section
HINGE_S = 6.05           # canopy hinge station (behind the frame's rear point, on the spine)


def section(s, n=NU):
    """Right half of the canopy outer surface at station s: sill -> crown, (n, 2)."""
    xs, zs, zt = O.can_x(s), O.can_zs(s), O.can_zt(s)
    h = max(zt - zs, 1e-4)
    keys = [(xs, zs), (xs * 1.015, zs + 0.34 * h), (xs * 0.80, zs + 0.84 * h), (0.0, zt)]
    tans = [(0.10, 1.0), None, None, (-1.0, 0.0)]
    pts = chain(keys, [8, 8, 8], tan=tans)
    return G.resample_polyline(pts, n)


def stations():
    return np.unique(np.r_[G.cosine_space(O.S_CAN0, O.S_CAN1, NS), O.S_GL0, O.S_GL1])


def build_canopy():
    """Outer shell (glass, painted sill band) and the dark inner face of the band - world coordinates. The canopy is one
    piece of glass without a bow; its own sill carries the aircraft's paint (ref/cockpit_closeup.jpg, ref/front_close.jpg)."""
    ss = stations()
    rows, band_rows = [], []
    for s in ss:
        profile = section(s, 64)
        zs = O.can_zs(s)
        height = min(0.072 + 0.060 * smoothstep(O.S_GL0 + 0.32, O.S_GL0, s)
                     + 0.078 * smoothstep(O.S_GL1 - 0.30, O.S_CAN1, s), (profile[-1, 1] - zs) * 0.74)
        i = min(len(profile)-1, max(1, int(np.searchsorted(profile[:, 1], zs + height))))
        a, b = profile[i-1:i+1]
        seam = a + (b-a) * np.clip((zs + height - a[1]) / max(b[1]-a[1], 1e-7), 0, 1)
        half = G.resample_polyline(np.vstack((seam, profile[i:])), NU)
        full = [(-p[0], Y(s), p[1]) for p in half] + [(p[0], Y(s), p[1]) for p in half[::-1][1:]]
        rows.append(full)
        band_rows.append([(p[0], Y(s), p[1]) for p in (profile[0], seam)])
    A = np.array(rows)
    bm = bmesh.new()
    G.bm_grid(bm, A)
    for f in bm.faces:
        station = Y(0) - f.calc_center_median().y
        f.material_index = M_GLASS if O.S_GL0 < station < O.S_GL1 else M_SILL
    for sign in (-1, 1):
        band = np.array(band_rows)
        band[..., 0] *= sign
        G.bm_grid(bm, band, mat=M_SILL)
    G.weld(bm, 1e-6)
    G.orient_faces(bm, lambda c: Vector((c.x, 0, c.z - 0.25)))
    # The painted band has an inner face too, 4 mm inside: seen through the glass from the other side.
    bm.normal_update()
    lining, seen = bmesh.new(), {}
    for f in bm.faces:
        if f.material_index == M_SILL:
            for v in f.verts:
                if v not in seen:
                    seen[v] = lining.verts.new(v.co - v.normal * 0.004)
            lining.faces.new([seen[v] for v in reversed(f.verts)]).material_index = M_FRAME
    # inner skin for the frame band (so the frame has thickness when seen from the cockpit)
    inner = bmesh.new()
    rows_i = []
    for s in ss[1:-1]:
        half = section(s)
        xs, zs = O.can_x(s), O.can_zs(s)
        band = [p for p in half if p[1] - zs < 0.075]
        if len(band) < 2:
            band = list(half[:2])
        a, b = np.array(band[0]), np.array(band[-1])
        rows_i.append([(a[0] - 0.03, Y(s), a[1] + 0.005), (b[0] - 0.028, Y(s), b[1])])
    Ai = np.array(rows_i)
    for mir in (False, True):
        B = Ai.copy()
        if mir:
            B[..., 0] *= -1
        G.bm_grid(inner, B, flip=not mir, mat=M_FRAME)
    G.orient_faces(inner, lambda c: Vector((-c.x, 0, 0)))
    G.join_bm(bm, inner)
    G.join_bm(bm, lining)
    return bm


def build_tub():
    """Cockpit opening walls: from the sill straight down/in to a floor (dark); keeps the fuselage closed."""
    bm = bmesh.new()
    ss = [s for s in stations() if O.S_CAN0 + 0.02 < s < O.S_CAN1 - 0.02]
    rows = []
    for s in ss:
        xs, zs = O.can_x(s), O.can_zs(s)
        zf = min(zs - 0.05, -0.30 + 0.12 * smoothstep(2.6, 5.8, s))
        rows.append([(xs - 0.004, Y(s), zs - 0.004), (xs * 0.97, Y(s), lerp(zs, zf, 0.5)), (xs * 0.9, Y(s), zf),
                     (0.0, Y(s), zf)])
    A = np.array(rows)
    for mir in (False, True):
        B = A.copy()
        if mir:
            B[..., 0] *= -1
        G.bm_grid(bm, B, flip=mir, mat=0)
    # front / rear bulkheads
    for row in (A[0], A[-1]):
        G.bm_poly(bm, [tuple(p) for p in row] + [(-x, y, z) for x, y, z in row[-2::-1]], mat=0)
    G.weld(bm, 1e-6)
    mid = 0.5 * (A[0, 0, 1] + A[-1, 0, 1])
    G.orient_faces(bm, lambda c: Vector((-c.x, 0, 1.0 if abs(c.x) < 0.3 else 0.0)))
    G.orient_faces(bm, lambda c: Vector((0, mid - c.y, 0)), [f for f in bm.faces if abs(f.normal.y) > 0.9])
    return bm
