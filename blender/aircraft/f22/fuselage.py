"""F-22A fuselage meshes (Blender): upper skin, forebody / keel, nacelles, intake ducts, aft bulkhead.

The parts overlap where they meet (hidden inside) instead of being stitched: the upper skin and the nacelle outer walls
share the chine line exactly (welded), the forebody lower skin and the upper skin share the forebody chine (welded),
the ducts start on the lip loop (welded).  Everything else intersects cleanly inside the volume.
"""
import math
import numpy as np
try:
    import bmesh
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
except ImportError:     # plain python (texture scripts)
    bmesh = Vector = BVHTree = None

import geom as G
from geom import Y, lerp, smoothstep
import oml as O

M_SKIN, M_DARK, M_HOT, M_BAY, M_DUCT = 0, 1, 2, 3, 4
NAC, UP = 9, 10                         # mark the nacelle faces and the upper skin while the body is assembled


def _grid(bm, rows, mirror=False, mat=M_SKIN, closed_v=False):
    A = np.asarray(rows, float)
    if mirror:
        A = A.copy()
        A[..., 0] *= -1
    return G.bm_grid(bm, A, flip=mirror, mat=mat, closed_v=closed_v)


def _orient(bm, ref, faces=None):
    G.orient_faces(bm, lambda c: ref(c), faces)


# ------------------------------------------------------------------------------------------------ upper skin
def upper_skin_rows(stations):
    return [[(p[0], Y(s), p[1]) for p in O.upper_profile(s)] for s in stations]


def fore_lower_rows(stations):
    return [[(p[0], Y(s), p[1]) for p in O.fore_lower_profile(s)] for s in stations]


def nacelle_rows():
    rows = []
    ks = O.nac_rows()
    nc = O.nac_ncols()
    for k, s0 in enumerate(ks):
        row = []
        for j in range(nc):
            if k == 0:
                p = O.nac_lip_point(j)
                row.append((p[0], Y(p[1]), p[2]))
            else:
                s = O.nac_station(s0, j)
                q = O.nac_profile_point(s, j)
                row.append((q[0], Y(s), q[1]))
        rows.append(row)
    return rows


def lip_loop(stations):
    """Closed lip loop TI -> (top edge along the chine) -> TO -> BO -> BI -> TI (right side), world coords."""
    top = [(O.x_chine(s), Y(s), O.z_chine(s)) for s in stations if O.S_TI - 1e-6 <= s <= O.S_TO + 1e-6]
    nac = [O.nac_lip_point(j) for j in range(O.nac_ncols())]
    nac = [(p[0], Y(p[1]), p[2]) for p in nac]
    loop = top + nac[1:-1]            # TO is the last top point, TI the first
    return np.array(loop)


def build_fuselage():
    """Returns bmesh (right + left) of upper skin, forebody lower skin, nacelle outer skins."""
    nr = O.nac_rows()
    st = O.fuselage_stations(nr)
    bm = bmesh.new()
    up = upper_skin_rows(st)
    fst = [s for s in st if s <= O.S_NAC_MERGE + 0.05]
    lo = fore_lower_rows(fst)
    na = np.asarray(nacelle_rows(), float)
    # The inner wall ends where the two nacelles meet: further aft it would cross the body, the ducts and the nozzles.
    ji = sum(O.NAC_N[:2])
    na_in = na[:int(np.argmax((Y(0) - na[:, ji:, 1]).min(axis=1) >= O.S_NAC_MERGE)) + 1, ji:]
    na = na[:, :ji + 1]
    for mir in (False, True):
        _grid(bm, up, mir, mat=UP)
        _grid(bm, lo, not mir)
        _grid(bm, na, not mir, mat=NAC)
        _grid(bm, na_in, not mir, mat=NAC)
    G.weld(bm, 1.5e-4)

    def nac_ref(c):
        # away from the nacelle core: the inner wall faces the diverter gap
        s = min(max(Y(0) - c.y, O.S_TI), O.S_END)
        ti, n = O.nac_inner_top(s), O.nac_corner_out(s)
        core_x, core_z = 0.5 * (O.x_chine(s) + ti[0]), 0.5 * (O.z_chine(s) + n[1])
        return Vector(((abs(c.x) - core_x) * math.copysign(1, c.x), 0, c.z - core_z))
    nac = [f for f in bm.faces if f.material_index == NAC]
    _orient(bm, nac_ref, nac)
    for f in nac:
        f.material_index = M_SKIN
    # The upper skin faces away from a point below the crown, also where it steps out over the diverter gap at the lip: by
    # its height alone that strip was taken for the gap's roof and turned down, and the sky showed through.
    top = [f for f in bm.faces if f.material_index == UP]
    _orient(bm, lambda c: Vector((c.x, 0, c.z - (O.z_chine(min(max(Y(0) - c.y, 0.0), O.S_END)) - 0.35))), top)
    for f in top:
        f.material_index = M_SKIN
    done = set(nac) | set(top)

    def ref(c):
        s = Y(0) - c.y
        sc = min(max(s, 0.0), O.S_END)
        ax, z = abs(c.x), c.z
        xc, zc = O.x_chine(sc), O.z_chine(sc)
        # gap roof (horizontal strip beside the forebody chine, facing down)
        xf, zf = O.x_ch_fore(sc), O.z_ch_fore(sc)
        if O.S_TI - 0.35 < s < 7.6 and abs(z - zf) < 0.012 and xf - 0.004 < ax < xf + O.GAP + 0.004:
            return Vector((0, 0, -1))
        if s > O.S_TO - 0.1 and ax > O.nac_inner_top(sc)[0] - 0.02 and s > O.S_TI:
            # nacelle U: away from its core
            ti = O.nac_inner_top(sc)
            n = O.nac_corner_out(sc)
            core_x = 0.5 * (xc + ti[0])
            core_z = 0.5 * (zc + n[1])
            return Vector((math.copysign(ax - core_x, c.x), 0, z - core_z))
        # forebody lower: away from the forebody core
        zb = O.z_bot_fore(sc)
        return Vector((c.x, 0, z - 0.5 * (zf + zb) - 0.1))
    _orient(bm, ref, [f for f in bm.faces if f not in done])
    return bm, st


S_BURIED = 7.3                          # behind this station the closed gap hides the forebody and nacelle inner walls


def duct_inner_limit(s, z):
    """Smallest |x| of the duct wall: 2 cm inside the diverter gap, released smoothly once the gap has closed."""
    x = O.x_ch_fore(s) + max(0.0, O.gap_w(s)) - max(0.0, O.z_ch_fore(s) - z) * math.tan(O.CANT)
    return x + 0.02 - max(0.0, s - S_BURIED - 0.27) ** 2


def cut_skin_in_ducts(bm, ducts):
    """Delete the buried skin faces that reach into a duct (they showed as grey shells through the intake).

    Only sheets behind the closed diverter gap qualify; no outside view reaches them.
    """
    tube = ducts.copy()
    bmesh.ops.holes_fill(tube, edges=[e for e in tube.edges if e.is_boundary], sides=0)      # cap the lips
    bmesh.ops.triangulate(tube, faces=tube.faces[:])
    wall = BVHTree.FromBMesh(tube)
    ray = Vector((0.31, 0.12, 0.94)).normalized()

    def inside(p):
        n, hit = 0, wall.ray_cast(p, ray)[0]
        while hit is not None:
            n, hit = n + 1, wall.ray_cast(hit + ray * 1e-5, ray)[0]
        return n % 2 == 1
    bm.faces.ensure_lookup_table()
    bm.faces.index_update()
    cross = {i for i, _ in BVHTree.FromBMesh(bm).overlap(wall)}
    cut = [f for f in bm.faces if f.material_index == M_SKIN and min(Y(0) - v.co.y for v in f.verts) > S_BURIED
           and (f.index in cross or inside(f.calc_center_median()))]
    print(f'[f22] cut {len(cut)} buried skin faces out of the intake ducts')
    bmesh.ops.delete(bm, geom=cut, context='FACES')
    tube.free()


def build_ducts(stations):
    """Intake ducts (S-shaped, lip loop -> engine face) + engine faces (dark). Faces point into the duct."""
    bm, lip = bmesh.new(), bmesh.new()
    loop = lip_loop(stations)
    # Subdivide each lip segment separately so all four caret corners survive.
    edges = []
    for p, q in zip(loop, np.roll(loop, -1, axis=0)):
        count = max(1, math.ceil(np.linalg.norm(q - p) / 0.075))
        edges.extend(p + (q - p) * u for u in np.linspace(0, 1, count, endpoint=False))
    ring0 = np.array(edges)
    n = len(ring0)
    cen = ring0.mean(axis=0)
    ef_c = np.array([0.60, Y(10.3), -0.30])
    R = 0.47
    # engine-face ring phased to the lip loop by angle around the centroid (in the x-z plane)
    ang = np.arctan2(ring0[:, 2] - cen[2], ring0[:, 0] - cen[0])
    ring_e = np.stack([ef_c[0] + R * np.cos(ang), np.full(n, ef_c[1]), ef_c[2] + R * np.sin(ang)], 1)
    rows = [ring0]
    # The lip is a flat band about 5 cm wide (estimate from the photograph); its outer edge keeps the four corners, the opening inside it has round ones
    # (renders/ref/f22/front_close.jpg).
    for inset, depth, soft in ((0.022, 0.002, 1), (0.044, 0.006, 3), (0.057, 0.024, 5), (0.068, 0.085, 7)):
        lip_in = ring0 + (cen - ring0) * inset
        for _ in range(soft):
            lip_in = 0.5 * lip_in + 0.25 * (np.roll(lip_in, 1, axis=0) + np.roll(lip_in, -1, axis=0))
        lip_in[:, 1] -= depth
        rows.append(lip_in)
    steps = 18
    for k in range(1, steps + 1):
        t = k / steps
        tt = t * t * (3 - 2 * t)
        # stations: each point moves from its lip station to the engine face
        r = lip_in + (ring_e - lip_in) * tt
        # serpentine: bulge outward/down in the middle so the engine face is hidden from the front
        r[:, 0] += 0.10 * math.sin(math.pi * t) ** 1.3
        r[:, 2] += -0.05 * math.sin(math.pi * t) ** 1.3
        # stay outboard of the diverter gap: the forebody wall is outer skin until the gap has closed
        r[:, 0] = [max(x, duct_inner_limit(Y(0) - y, z)) for x, y, z in r]
        rows.append(r)
    D = np.array(rows)
    for mir in (False, True):
        A = D.copy()
        if mir:
            A[..., 0] *= -1
        G.bm_grid(lip, A[:4], closed_v=True, flip=mir, mat=M_SKIN)
        G.bm_grid(bm, A[3:], closed_v=True, flip=mir, mat=M_DUCT)
        ec = A[-1].mean(axis=0)
        G.bm_fan(bm, ec, list(A[-1]) + [A[-1][0]], mat=M_DARK)
    # The lip stays unwelded from the duct: unwrapped as one piece, the band lay on top of the wall behind it in the atlas.
    G.weld(bm, 1e-5)
    G.weld(lip, 1e-5)
    G.join_bm(bm, lip)

    def ref(c):
        s = Y(0) - c.y
        sgn = 1 if c.x > 0 else -1
        t = min(1.0, max(0.0, (s - 5.4) / (10.3 - 5.4)))
        ax = cen + (ef_c - cen) * t
        return Vector((sgn * ax[0] - c.x, 0, ax[2] - c.z))

    def ahead(c):
        # the lip's flat band faces forward; it is raked, so the duct's axis alone turned the outer and lower edges inside out
        return ref(c).normalized() * 0.5 + Vector((0, 1, 0))
    _orient(bm, ref, [f for f in bm.faces if f.material_index == M_DUCT])
    _orient(bm, ahead, [f for f in bm.faces if f.material_index == M_SKIN])
    for f in bm.faces:
        if f.material_index == M_DARK:
            f.normal_update()
            if f.normal.y < 0:          # face forward (+Y = nose)
                f.normal_flip()
    return bm
