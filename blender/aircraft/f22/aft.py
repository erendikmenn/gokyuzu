"""F-22A aft body: tail booms, aft bulkhead, 2-D thrust-vectoring nozzles (upper/lower flaps with chevron trailing
edges, faceted sidewalls), centre stinger, afterburner glow faces.

References: ref/rear_top_477.jpg (top-down), ref/rear_nozzles_siaf.jpg, ref/rear_tailfeathers.jpg.
"""
import math
import numpy as np
try:
    import bmesh
    from mathutils import Vector
except ImportError:     # plain python (texture scripts)
    bmesh = Vector = None

import geom as G
from geom import Y, lerp, smoothstep
import oml as O

M_SKIN, M_DARK, M_HOT, M_BAY, M_DUCT, M_GLOW = 0, 1, 2, 3, 4, 5

NOZ_XC = 0.70            # engine / nozzle centre (|x|)
NOZ_HW = 0.45            # inner half-width of the nozzle channel
S_HINGE_U = 15.55        # upper flap hinge (under the sawtooth deck edge)
S_HINGE_L = 15.62        # lower flap hinge
Z_HINGE_U = 0.30         # inner surface of the upper flap at the hinge
Z_HINGE_L = -0.34        # inner surface of the lower flap at the hinge
FLAP_PIVOT_U = Z_HINGE_U + 0.05     # hinge axes (exterior.build puts the flaps' pivots here)
FLAP_PIVOT_L = Z_HINGE_L - 0.06
UF_LEN, UF_SIDE = 1.30, 0.90     # upper flap: length at the point (Lockheed 3-view s = 16.85) and along its sides
LF_LEN, LF_SIDE = 1.12, 0.72
FLAP_T = 0.072           # thickness of the plates at their rim (measured against the flap width in rear_nozzles_siaf.jpg)
S_LINER = 16.50          # the perforated liner of the side walls ends here (dark seal), painted fairings follow
EXIT_S = S_HINGE_U + 1.10       # nominal exhaust exit (nozzle_1/2 empties)
BOOM_S0, BOOM_S1 = 14.4, 17.55


def _poly_prism(bm, pts2d, axis_u, axis_v, origin, depth_dir, depth, mat):
    """Extrude a 2-D polygon (in the (axis_u, axis_v) plane at origin) along depth_dir."""
    o = Vector(origin)
    u, v, d = Vector(axis_u), Vector(axis_v), Vector(depth_dir).normalized()
    A = [bm.verts.new(o + u * p[0] + v * p[1]) for p in pts2d]
    B = [bm.verts.new(o + u * p[0] + v * p[1] + d * depth) for p in pts2d]
    n = len(pts2d)
    G.add_face(bm, A[::-1], True, mat)
    G.add_face(bm, B, True, mat)
    for i in range(n):
        j = (i + 1) % n
        G.add_face(bm, [A[i], A[j], B[j], B[i]], True, mat)


def _loft_closed(bm, sections, mat, cap_end=True, cap_start=False):
    """sections: list of (n, 3) closed rings (same n). Returns nothing; faces oriented later."""
    A = np.array(sections)
    G.bm_grid(bm, A, closed_v=True, mat=mat)
    if cap_end:
        c = A[-1].mean(axis=0)
        G.bm_fan(bm, c, list(A[-1]) + [A[-1][0]], mat=mat)
    if cap_start:
        c = A[0].mean(axis=0)
        G.bm_fan(bm, c, list(A[0]) + [A[0][0]], mat=mat)


def _orient_convex(bm, center_fn):
    for f in bm.faces:
        f.normal_update()
        c = f.calc_center_median()
        r = c - center_fn(c)
        if f.normal.dot(r) < 0:
            f.normal_flip()


# ============================================================================================ booms
def boom_section(s):
    """Right boom section (x, z) ring: flat faceted hexagon, tapering to a wedge at the aft tip."""
    t = smoothstep(15.3, BOOM_S1, s)
    xi = lerp(1.26, 1.47, t ** 1.2)          # inner side
    xo = lerp(1.99, 1.70, t ** 1.1)          # outer side
    zt = lerp(0.20, 0.035, t ** 0.9)
    zb = lerp(-0.42, -0.035, t ** 0.8)
    zm = lerp(-0.08, 0.0, t)
    bt = min(0.12, (zt - zm) * 0.45)
    bb = min(0.14, (zm - zb) * 0.45)
    return [(xi, zt), (xo - bt * 1.4, zt), (xo, zm + (zt - zm) * 0.35), (xo, zm - (zm - zb) * 0.35),
            (xo - bb * 1.6, zb), (xi, zb)]


def build_booms():
    bm = bmesh.new()
    ss = list(np.linspace(BOOM_S0, 15.3, 4)) + list(np.linspace(15.5, BOOM_S1 - 0.02, 10))
    for sign in (1, -1):
        rows = []
        for s in ss:
            rows.append([(sign * x, Y(s), z) for (x, z) in boom_section(s)])
        if sign < 0:
            rows = [r[::-1] for r in rows]
        _loft_closed(bm, rows, M_SKIN, cap_end=True, cap_start=True)
    G.weld(bm, 1e-5)

    def cen(c):
        s = Y(0) - c.y
        sec = boom_section(min(max(s, BOOM_S0), BOOM_S1))
        xm = sum(p[0] for p in sec) / len(sec)
        zm = sum(p[1] for p in sec) / len(sec)
        return Vector((math.copysign(xm, c.x), c.y + (0.3 if s > BOOM_S1 - 0.1 else -0.3 if s < BOOM_S0 + 0.05 else 0), zm))
    _orient_convex(bm, cen)
    return bm


# ============================================================================================ aft bulkhead
def _tunnel_roof(s, x0, x1, z):
    """Roof line of a nozzle channel, x0 -> x1: level, and 2 cm below the deck where that falls off to the outer corner."""
    up = O.upper_profile(min(s, O.S_END))
    return [(x, min(z, float(np.interp(abs(x), [p[0] for p in up], [p[1] for p in up])) - 0.020)) for x in np.linspace(x0, x1, 7)]


def build_bulkhead():
    """Closes the fuselage skin at S_END around the two nozzle channels (dark), incl. the channel tunnels."""
    bm = bmesh.new()
    s = O.S_END
    up = O.upper_profile(s)
    nac = [O.nac_profile_point(s, j) for j in range(O.NAC_N[0] + O.NAC_N[1] + 1)]
    right = [(p[0], p[1]) for p in up] + [(p[0], p[1]) for p in nac[1:]]
    left = [(-p[0], p[1]) for p in right[::-1]]
    ring = right[:-1] + left[:-1]
    y = Y(s) + 0.002
    verts = [bm.verts.new((x, y, z)) for (x, z) in ring]
    edges = [bm.edges.new((verts[i], verts[(i + 1) % len(verts)])) for i in range(len(verts))]
    for sign in (1, -1):
        x0, x1 = NOZ_XC - NOZ_HW, NOZ_XC + NOZ_HW          # exactly the tunnel's mouth below: no ring to look through
        rect = [(x0, Z_HINGE_L), (x1, Z_HINGE_L)] + _tunnel_roof(s, x0, x1, Z_HINGE_U)[::-1]
        hv = [bm.verts.new((sign * x, y, z)) for (x, z) in rect]
        for i in range(len(hv)):
            edges.append(bm.edges.new((hv[i], hv[(i + 1) % len(hv)])))
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges, normal=Vector((0, -1, 0)))
    for f in bm.faces:
        f.material_index = M_DARK
        f.normal_update()
        if f.normal.y > 0:
            f.normal_flip()
    # channel tunnels into the fuselage + afterburner face (glow material, split off later)
    for sign in (1, -1):
        xc = sign * NOZ_XC
        rows = []
        for (ss, k) in ((s + 0.001, 0.0), (s - 0.45, 0.04), (s - 1.05, 0.10)):
            x0, x1 = xc - NOZ_HW + k, xc + NOZ_HW - k
            zb, zt = Z_HINGE_L + k * 0.8, Z_HINGE_U - k * 0.8
            rows.append([(x0, Y(ss), zb), (x1, Y(ss), zb)] + [(x, Y(ss), z) for x, z in _tunnel_roof(ss, x0, x1, zt)[::-1]])
        T = np.array(rows)
        old = set(bm.faces)             # (not a count: a new face can take a slot triangle_fill freed, in the middle)
        G.bm_grid(bm, T, closed_v=True, mat=M_DARK)
        for f in [f for f in bm.faces if f not in old]:
            f.normal_update()
            c = f.calc_center_median()
            r = Vector((xc - c.x, 0, -0.03 - c.z))
            if f.normal.dot(r) < 0:
                f.normal_flip()
        # flame holder face (glow) with dark radial gutters
        ss = s - 1.04
        w, h = 2 * (NOZ_HW - 0.10), (Z_HINGE_U - Z_HINGE_L) - 0.16
        zc = 0.5 * (Z_HINGE_U + Z_HINGE_L)
        f = G.bm_poly(bm, [(xc - w / 2, Y(ss), zc - h / 2), (xc + w / 2, Y(ss), zc - h / 2), (xc + w / 2, Y(ss), zc + h / 2),
                           (xc - w / 2, Y(ss), zc + h / 2)], mat=M_GLOW)
        if f:
            f.normal_update()
            if f.normal.y > 0:          # it shines aft
                f.normal_flip()
        for k in range(7):
            gx = xc - w / 2 + w * (k + 0.5) / 7
            G.bm_box(bm, (gx, Y(ss) - 0.05, zc), (0.03, 0.08, h * 0.94), mat=M_DARK)
        G.bm_box(bm, (xc, Y(ss) - 0.08, zc), (w * 0.94, 0.08, 0.035), mat=M_DARK)
    return bm


# ============================================================================================ nozzles
def _deck_z(x):
    """Aft deck (upper skin) height at S_END for continuity of the upper flap's outer surface."""
    up = O.upper_profile(O.S_END)
    xs = [p[0] for p in up]
    zs = [p[1] for p in up]
    return float(np.interp(abs(x), xs, zs))


def _belly_z(x):
    return O.z_nac_bot(O.S_END)


def build_flap(sign, upper):
    """One nozzle flap: a thick five-sided plate of flat facets (ref/rear_nozzles_siaf.jpg, ref/rear_top_477.jpg), world
    coordinates (pivot applied by the caller). The outer face is painted skin, the inner face and the bevelled rim are the
    heat-stained liner. The two edges of the point are straight and lie at the angle of the aft deck's sawtooth."""
    xc = sign * NOZ_XC
    hw = NOZ_HW + 0.02
    us = np.linspace(-1, 1, 13)
    side, apex = (UF_SIDE, UF_LEN) if upper else (LF_SIDE, LF_LEN)
    s0 = S_HINGE_U if upper else S_HINGE_L
    up = 1 if upper else -1
    # (share of the length, share of the plate's full thickness)
    outer = ((0.0, None), (0.10, None), (0.45, None), (0.80, None), (0.925, 1.0), (1.0, 0.30))
    rows_o, rows_i = [], []
    for t, _ in outer:
        ro, ri = [], []
        for u in us:
            x = xc + u * hw
            ln = side + (apex - side) * (1 - abs(u))
            s = s0 + t * ln
            tl = (s - s0) / apex                        # one plane for the whole inner face
            if upper:
                zi = lerp(Z_HINGE_U, 0.195, tl)
                front = _deck_z(x) - 0.012
            else:
                zi = lerp(Z_HINGE_L, -0.285, tl)
                front = _belly_z(x) + 0.03
            rim = zi + up * FLAP_T
            if t <= 0.925:
                zo = lerp(front, rim, t / 0.925)
            else:
                zo = zi + up * FLAP_T * 0.30
            if (zo - zi) * up < 0.014:
                zi = zo - up * 0.014
            edge = 0.014 if abs(u) > 0.999 and t > 0.05 else 0.0        # the outer face is a little narrower: bevelled sides
            ro.append((x - math.copysign(edge, u), Y(s), zo))
            ri.append((x, Y(s), zi))
        rows_o.append(ro)
        rows_i.append(ri)
    Go, Gi = np.array(rows_o), np.array(rows_i)
    bm = bmesh.new()
    grid_dir(bm, Go[:-1], Vector((0, 0, up)), mat=M_SKIN)
    grid_dir(bm, Go[-2:], Vector((0, -0.3, up)), mat=M_HOT)
    grid_dir(bm, Gi, Vector((0, 0, -up)), mat=M_HOT)
    grid_dir(bm, np.stack([Go[-1], Gi[-1]]), Vector((0, -1, 0)), mat=M_HOT)
    grid_dir(bm, np.stack([Go[:, 0], Gi[:, 0]]), Vector((-1, 0, 0)), mat=M_SKIN)
    grid_dir(bm, np.stack([Go[:, -1], Gi[:, -1]]), Vector((1, 0, 0)), mat=M_SKIN)
    grid_dir(bm, np.stack([Go[0], Gi[0]]), Vector((0, 1, 0)), mat=M_DARK)
    # the liner is a separate sheet: a dark gap runs round it, 2 cm inside the rim
    G.weld(bm, 1e-6)
    G.smooth_sharp(bm, 20)
    return bm


def grid_dir(bm, A, want, mat=M_HOT):
    """Add a grid and flip it as a whole so that its mean normal points along `want`."""
    fs = G.added(bm, lambda: G.bm_grid(bm, A, mat=mat))
    tot = Vector((0, 0, 0))
    for f in fs:
        f.normal_update()
        tot += f.normal * f.calc_area()
    if tot.dot(want) < 0:
        for f in fs:
            f.normal_flip()
    return fs


def _cap(bm, pts, want, mat):
    """Flat closing face over a ring of points, facing `want`."""
    f = G.bm_poly(bm, [tuple(p) for p in pts], mat=mat)
    if f:
        f.normal_update()
        if f.normal.dot(Vector(want)) < 0:
            f.normal_flip()


def build_hinges(sign):
    """Dark knuckles on the flaps' hinge lines. A round bar about the pivot stays tangent to the flap's inner surface at any
    angle, so the wedge between the bulkhead and the flap's front edge is closed through the whole travel (+-29 deg).
    The deck falls off towards the outer corner: the upper bar gets thinner there and dips with it, below the skin.
    The lower flap hangs 7 cm aft of the bulkhead, a block fills that floor."""
    bm = bmesh.new()
    xc = sign * NOZ_XC
    x0, x1 = xc - NOZ_HW - 0.02, xc + NOZ_HW + 0.02
    ang = np.linspace(0, 2 * math.pi, 14, endpoint=False)

    def bar(s, line):
        A = np.array([[(x, Y(s) + r * math.cos(t), z + r * math.sin(t)) for t in ang] for x, z, r in line])
        for f in G.added(bm, lambda: G.bm_grid(bm, A, closed_v=True, mat=M_DARK)):
            f.normal_update()
            c = f.calc_center_median()
            z = np.interp(c.x, [p[0] for p in line], [p[1] for p in line])
            if f.normal.dot(Vector((0, c.y - Y(s), c.z - z))) < 0:
                f.normal_flip()
    upper = []
    for x in np.linspace(x0, x1, 13):
        top = _deck_z(x) - 0.014
        r = float(np.interp(top, (Z_HINGE_U, FLAP_PIVOT_U + 0.048), (0.026, FLAP_PIVOT_U - Z_HINGE_U - 0.002)))
        upper.append((x, min(FLAP_PIVOT_U, top - r), r))
    bar(S_HINGE_U, upper)
    bar(S_HINGE_L, [(x, FLAP_PIVOT_L, Z_HINGE_L - FLAP_PIVOT_L - 0.002) for x in (x0, x1)])
    zb, zt = _belly_z(xc) + 0.05, Z_HINGE_L - 0.003
    sa, sb = O.S_END - 0.01, S_HINGE_L
    G.bm_box(bm, (xc, Y((sa + sb) / 2), (zb + zt) / 2), (x1 - x0, sb - sa, zt - zb), mat=M_DARK)
    return bm


def _faceted(bm, sections, liner, closed=True):
    """Loft of flat facets through rings of (x, z) at stations; `liner` = facets (by index) of perforated liner up to
    S_LINER, the rest is skin. A narrow dark seal is set into the joint behind the liner."""
    rows = []
    for s, ring in sections:
        rows.append([(x, Y(s), z) for x, z in ring])
    A = np.array(rows)
    n = A.shape[1]
    made = []
    for i in range(len(A) - 1):
        s0, s1 = sections[i][0], sections[i + 1][0]
        for j in range(n):
            k = (j + 1) % n
            if s1 <= S_LINER + 1e-6 and j in liner:
                m = M_HOT
            elif s0 >= S_LINER - 1e-6 and s1 <= S_LINER + 0.03:
                m = M_DARK
            else:
                m = M_SKIN
            made.append(G.bm_poly(bm, [tuple(p) for p in (A[i, j], A[i, k], A[i + 1, k], A[i + 1, j])], mat=m))
    for A0, d in ((A[0], 1), (A[-1], -1)):
        _cap(bm, A0, (0, d, 0), M_SKIN)
    for f in [f for f in made if f]:
        f.normal_update()
        c = f.calc_center_median()
        s = Y(0) - c.y
        i = max(0, min(len(A) - 2, int(np.searchsorted([q[0] for q in sections], s) - 1)))
        mid = 0.5 * (A[i].mean(axis=0) + A[i + 1].mean(axis=0))
        if f.normal.dot(Vector((c.x - mid[0], 0, c.z - mid[2]))) < 0:
            f.normal_flip()


def _sections(front, shoulder, tip):
    """Stations of a wall: constant facets to the liner's end, a seal 6 mm deep, then flat facets to the tip."""
    c = np.mean(shoulder, axis=0)
    inset = [tuple(np.array(p) + (c - p) * min(1.0, 0.008 / max(np.linalg.norm(c - p), 1e-6))) for p in np.array(shoulder)]
    return [(O.S_END - 0.05, front), (S_LINER, shoulder), (S_LINER + 0.004, inset), (S_LINER + 0.022, inset),
            (S_LINER + 0.026, shoulder), tip]


def build_nozzle_static(sign):
    """Outer side wall of one nozzle (the liner is folded along a ridge at mid-height, the fairing behind it runs out to a
    point beside the boom) + the flap hinge knuckles; returns bmesh."""
    bm = bmesh.new()

    def ring(xi, xe, xo, zt, zb, zm=-0.02):
        return [(sign * x, z) for x, z in ((xi, zm), (xe, zt), (xo, zt), (xo, zb), (xe, zb))]
    r = NOZ_XC + NOZ_HW + 0.03
    _faceted(bm, _sections(ring(r, r + 0.085, r + 0.18, 0.36, -0.44), ring(r, r + 0.085, r + 0.18, 0.27, -0.33),
                           (17.46, ring(r + 0.235, r + 0.25, r + 0.265, 0.004, -0.034))), {0, 4})
    G.weld(bm, 1e-6)
    G.join_bm(bm, build_hinges(sign))
    return bm


def build_stinger():
    """Centre fairing between the nozzles: a hexagon with its ridges at mid-height, flat facets tapering to a blunt blade
    (ref/rear_nozzles_siaf.jpg, ref/rear_top_477.jpg)."""
    bm = bmesh.new()

    def ring(wm, wt, zt, zb, zm=-0.02):
        return [(wm, zm), (wt, zt), (-wt, zt), (-wm, zm), (-wt, zb), (wt, zb)]
    _faceted(bm, _sections(ring(0.215, 0.125, 0.40, -0.44), ring(0.215, 0.125, 0.29, -0.33),
                           (17.70, ring(0.052, 0.045, 0.006, -0.046))), {0, 2, 3, 5})
    G.weld(bm, 1e-6)
    return bm
