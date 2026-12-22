"""F-22A landing gear: nose gear (forward retracting, landing/taxi lights), main gear (strut leaning inboard, wheel
on an outboard stub), wheels, bays cut into the skin, sawtooth-edged doors.

Refs: ref/gear_main_150126.jpg (main gear + hanging main door), ref/front_ground_japan.jpg, ref/q34_low_220606.jpg.
Gear paint is white (legs, bay interiors, door insides) - see the references.
"""
import math
import numpy as np
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import geom as G
from geom import Y, lerp
import oml as O

ZG = O.Z_GROUND
NOSE_TRUN = (0.0, 5.40, -0.84)
NOSE_AXLE = (0.0, 5.56, ZG + 0.292)
NOSE_R, NOSE_W = 0.300, 0.19
# The main legs fold outward about a fore-and-aft axis into the side of the nacelle (ref/gear_main_150126.jpg, q34_ground_eglin.jpg).
# The trunnion lies 13 cm inside the lower corner of the nacelle, the strut plate as far inboard of the strut: folded by MAIN_FOLD
# the plate is a piece of the skin again. Trunnion and angle are fitted to that, not published. model.js holds the same angle.
MAIN_TRUN = (1.36, 11.12, -0.90)
MAIN_KNEE = (1.40, 11.47, -1.60)
MAIN_FOLD = 145.0
MAIN_AXLE = (1.68, 11.50, ZG + 0.455)
MAIN_R, MAIN_W = 0.470, 0.29

M_GEAR, M_TIRE, M_HUB, M_DOOR, M_CHROME, M_LENS, M_BAY = 0, 1, 2, 3, 4, 5, 6


def V3(x, s, z):
    return Vector((x, Y(s), z))


def tire_bm(center, axis, R, W, mat_tire=M_TIRE, mat_hub=M_HUB, seg=48):
    """Tyre (revolved profile, tread grooves) + hub with bolts, around axis through center."""
    bm = bmesh.new()
    # Loaded rolling radius preserves ground contact at every wheel angle. The hub retains its cast dimensions.
    rolling_radius = center[2] - ZG
    prof = []
    n = 18
    for k in range(n + 1):
        a = -math.pi / 2 + math.pi * k / n
        r = rolling_radius - (R * 0.13) * (1 - math.cos(a)) ** 1.6
        if abs(math.sin(a)) < 0.53 and k % 3 == 1:
            r -= 0.006
        prof.append((r, W / 2 * math.sin(a)))
    prof = [(0.60 * R, -W * 0.43)] + prof + [(0.60 * R, W * 0.43)]
    G.bm_revolve(bm, prof, center, axis, seg=seg, mat=mat_tire)
    hub = [(0.0, -W * 0.30), (0.16 * R, -W * 0.31), (0.2 * R, -W * 0.36), (0.42 * R, -W * 0.37), (0.5 * R, -W * 0.42),
           (0.61 * R, -W * 0.43), (0.61 * R, W * 0.43), (0.5 * R, W * 0.42), (0.42 * R, W * 0.37), (0.2 * R, W * 0.36),
           (0.16 * R, W * 0.31), (0.0, W * 0.30)]
    G.bm_revolve(bm, hub, center, axis, seg=36, mat=mat_hub)
    ax = Vector(axis).normalized()
    c = Vector(center)
    ref = Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0))
    u = ax.cross(ref).normalized()
    w = ax.cross(u).normalized()
    for side in (-1, 1):
        rim = c + ax * side * W * 0.44
        G.bm_torus(bm, rim, ax, 0.585 * R, 0.014 * R, 36, 5, mat_hub)
        # Eight long ports between the bolt circle and the rim, as in the ground photograph
        for k in range(8):
            a = math.tau * (k + 0.5) / 8
            rad = u * math.cos(a) + w * math.sin(a)
            _slot(bm, rim + rad * 0.415 * R, rad, ax.cross(rad), ax * side, 0.215 * R, 0.085 * R, mat_tire, mat_hub)
        for k in range(8):
            a = 2 * math.pi * k / 8
            p0 = rim + (u * math.cos(a) + w * math.sin(a)) * 0.26 * R
            G.bm_cylinder(bm, p0, p0 + ax * side * 0.012, 0.011, seg=6, mat=mat_hub)
        # wheel "spokes" pockets (dark ring)
        G.bm_cylinder(bm, c + ax * side * W * 0.37, c + ax * side * W * 0.372, 0.47 * R, 0.47 * R, seg=24, cap0=False,
                      mat=mat_hub)
    G.weld(bm, 1e-6)
    for f in bm.faces:
        f.normal_update()
        cc = f.calc_center_median()
        rel = cc - c
        radial = rel - ax * rel.dot(ax)
        r = radial.normalized() * 0.3 + ax * math.copysign(1, rel.dot(ax) or 1) * (0.7 if f.material_index == mat_hub else 0.2)
        if f.normal.dot(r) < 0:
            f.normal_flip()
    G.smooth_sharp(bm, 40)
    return bm


def _slot(bm, c, along, across, out, length, width, mat_in, mat_rim):
    """A long wheel port with rounded ends (ref/gear_main_150126.jpg): dark floor, short wall, raised rim."""
    k = 7
    ring = []
    for side in (1, -1):
        for i in range(k):
            a = -math.pi / 2 + math.pi * i / (k - 1)
            ring.append((side * ((length - width) / 2 + width / 2 * math.cos(a)), side * width / 2 * math.sin(a)))

    def loop(grow, depth):
        return [tuple(c + along * (u * (1 + grow / length * 2)) + across * (v * (1 + grow / width * 2)) + out * depth) for u, v in ring]
    floor, lip, rim, foot = loop(-0.002, -0.010), loop(0.0, 0.001), loop(0.004, 0.0025), loop(0.008, 0.0)
    G.bm_poly(bm, floor, mat=mat_in)
    G.bm_grid(bm, np.array([floor, lip]), closed_v=True, mat=mat_in)
    G.bm_grid(bm, np.array([lip, rim, foot]), closed_v=True, mat=mat_rim)


def _tube(bm, pts, r, mat=M_GEAR, seg=8):
    for a, b in zip(pts[:-1], pts[1:]):
        G.bm_cylinder(bm, Vector(a), Vector(b), r, seg=seg, mat=mat)


def build_gear(mats):
    """Returns dict of objects: gear_nose, gear_nose_brace, gear_nose_steer, wheel_nose, gear_main_L/R, wheel_main_L/R."""
    objs = {}
    # ---------------------------------------------------------------- nose gear
    t = V3(*NOSE_TRUN)
    a = V3(*NOSE_AXLE)
    d = (a - t).normalized()
    up = -d
    fwd = Vector((0, 1, 0))
    leg = bmesh.new()
    G.bm_cylinder(leg, t - Vector((0.17, 0, 0)), t + Vector((0.17, 0, 0)), 0.055, seg=14, mat=M_GEAR)
    L = (a - t).length
    G.bm_cylinder(leg, t + d * 0.02, t + d * 0.56, 0.078, 0.072, seg=20, mat=M_GEAR)       # outer cylinder
    G.bm_cylinder(leg, t + d * 0.16, t + d * 0.24, 0.098, seg=20, mat=M_GEAR)              # steering collar
    G.bm_box(leg, t + d * 0.20 + fwd * 0.10, (0.07, 0.10, 0.06), mat=M_GEAR)               # steering actuator
    G.bm_cylinder(leg, t + d * 0.54, t + d * 0.59, 0.085, seg=20, mat=M_GEAR)              # gland nut
    # drag brace (aft, up): a part of its own, the game lays it along the leg while that folds (model.js), otherwise its end
    # would swing 0.6 m below the belly
    brace, foot, brace_top = bmesh.new(), t + d * 0.40, t + Vector((0, -0.70, 0.18))
    _tube(brace, [foot, brace_top], 0.028, M_GEAR, 10)
    _tube(brace, [foot + Vector((0.05, 0, 0)), brace_top + Vector((0.09, 0, 0))], 0.014, M_GEAR, 6)
    G.smooth_sharp(brace, 40)
    _tube(leg, [t + d * 0.05 + Vector((0.08, 0, 0)), t + d * 0.52 + Vector((0.08, 0, 0))], 0.007, M_CHROME, 6)
    # landing / taxi lights on the forward face
    lb = t + d * 0.42 + fwd * 0.12
    G.bm_box(leg, lb, (0.24, 0.08, 0.11), mat=M_GEAR)
    for dx in (-0.065, 0.065):
        G.bm_cylinder(leg, lb + Vector((dx, 0.04, 0)), lb + Vector((dx, 0.056, 0)), 0.042, seg=16, mat=M_LENS)
    G.smooth_sharp(leg, 40)
    low = bmesh.new()
    G.bm_cylinder(low, t + d * 0.56, a + up * 0.20, 0.052, seg=18, mat=M_CHROME)            # chrome piston
    crown = a + up * 0.24
    G.bm_box(low, crown, (NOSE_W + 0.12, 0.13, 0.07), mat=M_GEAR)
    for sx in (-1, 1):
        G.bm_box(low, a + up * 0.12 + Vector((sx * (NOSE_W / 2 + 0.04), 0, 0)), (0.035, 0.11, 0.26), mat=M_GEAR)
    G.bm_cylinder(low, a - Vector((NOSE_W / 2 + 0.06, 0, 0)), a + Vector((NOSE_W / 2 + 0.06, 0, 0)), 0.025, seg=10,
                  mat=M_CHROME)
    p1 = t + d * 0.60 + fwd * 0.07
    p2 = t + d * 0.76 + fwd * 0.16
    p3 = crown + fwd * 0.07 + up * 0.03
    _tube(low, [p2, p3], 0.017, M_GEAR)
    _tube(leg, [p1, p2], 0.017, M_GEAR)
    for q in (p1, p2, p3):
        G.bm_cylinder(low if q == p3 else leg, q - Vector((0.029, 0, 0)), q + Vector((0.029, 0, 0)),
                      0.023, seg=12, mat=M_HUB)
    G.smooth_sharp(low, 40)
    objs['gear_nose'] = G.pivot_object('gear_nose', leg, t, (1, 0, 0), (0, 0, 1), materials=mats)
    objs['gear_nose_brace'] = G.pivot_object('gear_nose_brace', brace, foot, (1, 0, 0), (0, 0, 1), materials=mats)
    objs['gear_nose_steer'] = G.pivot_object('gear_nose_steer', low, t + d * 0.56, up, (0, 1, 0), materials=mats)
    wb = tire_bm(a, (1, 0, 0), NOSE_R, NOSE_W)
    objs['wheel_nose'] = G.pivot_object('wheel_nose', wb, a, (1, 0, 0), (0, 0, 1), materials=mats)
    # ---------------------------------------------------------------- main gear
    for sign in (1, -1):
        sfx = 'R' if sign > 0 else 'L'
        t = V3(sign * MAIN_TRUN[0], MAIN_TRUN[1], MAIN_TRUN[2])
        k = V3(sign * MAIN_KNEE[0], MAIN_KNEE[1], MAIN_KNEE[2])
        a = V3(sign * MAIN_AXLE[0], MAIN_AXLE[1], MAIN_AXLE[2])
        dd = (k - t).normalized()
        Lk = (k - t).length
        leg = bmesh.new()
        G.bm_cylinder(leg, t - Vector((0, 0.24, 0)), t + Vector((0, 0.24, 0)), 0.075, seg=14, mat=M_GEAR)   # trunnion
        G.bm_cylinder(leg, t + dd * 0.03, t + dd * (Lk * 0.60), 0.098, 0.090, seg=20, mat=M_GEAR)            # cylinder
        G.bm_cylinder(leg, t + dd * (Lk * 0.58), t + dd * (Lk * 0.64), 0.108, seg=20, mat=M_GEAR)            # gland
        G.bm_cylinder(leg, t + dd * (Lk * 0.60), k, 0.066, seg=18, mat=M_CHROME)                            # piston
        G.bm_box(leg, k + Vector((0, 0, 0.03)), (0.17, 0.19, 0.14), mat=M_GEAR)                              # axle yoke
        G.bm_cylinder(leg, k, a + Vector((sign * MAIN_W * 0.3, 0, 0)), 0.055, seg=14, mat=M_GEAR)            # axle stub
        G.bm_cylinder(leg, a - Vector((sign * MAIN_W * 0.30, 0, 0)), a - Vector((sign * MAIN_W * 0.04, 0, 0)),
                      MAIN_R * 0.42, seg=18, mat=M_HUB)                                                      # brake
        # folding drag braces to the ends of the trunnion axis (nothing on the leg may reach above the axis: it would swing
        # through the belly on the way up)
        for ds, h, r in ((0.52, 0.56, 0.032), (-0.34, 0.44, 0.024)):
            foot, top = t + dd * (Lk * h), t + Vector((0, ds, 0.01))
            _tube(leg, [foot, top], r, M_GEAR, 10)
            G.bm_cylinder(leg, foot.lerp(top, 0.47), foot.lerp(top, 0.53), r + 0.012, seg=12, mat=M_HUB)
            G.bm_cylinder(leg, top - Vector((0.05, 0, 0)), top + Vector((0.05, 0, 0)), r + 0.014, seg=12, mat=M_GEAR)
        # torque links (front)
        q1 = t + dd * (Lk * 0.66) + Vector((0, 0.09, 0))
        q2 = t + dd * (Lk * 0.82) + Vector((0, 0.21, 0))
        q3 = k + Vector((0, 0.09, 0.07))
        _tube(leg, [q1, q2, q3], 0.021, M_GEAR, 8)
        for offset in (-0.031, 0.031):
            shift = Vector((offset, 0, 0))
            _tube(leg, [q1 + shift, q2 + shift, q3 + shift], 0.012)
        for h in (0.10, 0.30, 0.53):
            G.bm_torus(leg, t + dd * Lk * h, dd, 0.094, 0.0055, 24, 6, M_GEAR)
        # Two flexible brake hoses curve around the scissors. Their ferrules ride with the leg.
        for offset in (0.0, 0.023):
            start = t + Vector((sign * (0.055 + offset), -0.09, 0.01))
            end = a + Vector((-sign * (0.090 + offset), -0.06, 0.03))
            pts = [start.lerp(end, u) + Vector((sign * 0.06, -0.12, -0.018)) * math.sin(math.pi * u)
                   for u in np.linspace(0, 1, 12)]
            _tube(leg, pts, 0.007, M_TIRE)
            for i in (0, 8):
                G.bm_cylinder(leg, pts[i], pts[i].lerp(pts[i+1], 0.4), 0.012, seg=8, mat=M_CHROME)
        G.bm_cylinder(leg, q2 - Vector((0.035, 0, 0)), q2 + Vector((0.035, 0, 0)), 0.026, seg=8, mat=M_GEAR)
        _tube(leg, [t + Vector((0, -0.09, -0.05)), t + dd * (Lk * 0.55) + Vector((0, -0.11, 0)),
                    k + Vector((0, -0.10, 0.05)), a - Vector((sign * MAIN_W * 0.2, 0.08, -0.1))], 0.009, M_CHROME, 6)
        # brackets to the strut plate (gear_door_strut, cut out of the skin by cut_doors)
        for h, ds in ((0.30, 0.05), (0.30, -0.12), (0.74, 0.0)):
            q = t + dd * (Lk * h)
            _tube(leg, [q, q + Vector((-sign * 0.125, ds, 0))], 0.017, M_GEAR, 8)
        G.smooth_sharp(leg, 40)
        objs[f'gear_main_{sfx}'] = G.pivot_object(f'gear_main_{sfx}', leg, t, (0, -sign, 0),
                                                  (0, 0, 1), materials=mats)
        wb = tire_bm(a, (sign, 0, 0), MAIN_R, MAIN_W)
        objs[f'wheel_main_{sfx}'] = G.pivot_object(f'wheel_main_{sfx}', wb, a, (1, 0, 0), (0, 0, 1), materials=mats)
    return objs


# ============================================================================================ bays and doors
def zigzag(p0, p1, n, amp):
    p0, p1 = np.array(p0, float), np.array(p1, float)
    d = p1 - p0
    L = np.linalg.norm(d)
    u = d / L
    nrm = np.array([-u[1], u[0]])
    pts = [p0]
    for k in range(n):
        a = p0 + d * ((k + 0.5) / n) + nrm * amp
        b = p0 + d * ((k + 1) / n)
        pts += [a, b]
    return pts


NOSE_BAY_X = 0.235
NOSE_BAY_S = (3.72, 5.82)
MAIN_BAY_X = (1.19, 1.85, 2.90)    # belly strip and lower wall (strut plate) | upper wall and wing root (door, hinged on the wing)
MAIN_BAY_S = (10.68, 12.22)


def door_polygons():
    doors = {}
    for sign, sfx in ((1, 'R'), (-1, 'L')):
        x0, x1 = 0.0, sign * NOSE_BAY_X
        fore = zigzag((x0, NOSE_BAY_S[0]), (x1, NOSE_BAY_S[0]), 1, 0.11 * sign)
        aft = zigzag((x1, NOSE_BAY_S[1]), (x0, NOSE_BAY_S[1]), 1, 0.11 * sign)
        poly = [tuple(p) for p in fore] + [tuple(p) for p in aft]
        doors[f'gear_door_nose_{sfx}'] = dict(poly=poly, hinge=((x1, NOSE_BAY_S[0]), (x1, NOSE_BAY_S[1])), zmax=-0.55,
                                               depth=0.50, nz=-0.6)
    for sign, sfx in ((1, 'R'), (-1, 'L')):
        xa, xb = sign * MAIN_BAY_X[0], sign * MAIN_BAY_X[2]
        sa, sb = MAIN_BAY_S
        fore = zigzag((xa, sa), (xb, sa), 2, -0.14 * sign)
        aft = zigzag((xb, sb), (xa, sb), 2, -0.14 * sign)
        poly = [tuple(p) for p in fore] + [tuple(p) for p in aft]
        doors[f'gear_door_main_{sfx}'] = dict(poly=poly, hinge=((xb, sa), (xb, sb)), zmax=-0.05, depth=0.56, nz=-0.3,
                                               split=sign * MAIN_BAY_X[1])
    return doors


def _pip(pt, poly):
    x, y = pt
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xi = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < xi:
                inside = not inside
    return inside


def _roof_under_skin(bm, gap=0.025):
    """Limits for the bay roofs: the wing root is thinner than the main bay is deep. Returns (lift, excess, belly): lift(co, off)
    moves a point of the belly by off, or by as much of it as leaves the point `gap` under the visible upper skin;
    excess(p, belly) is the height by which p stands above that limit (none under the cockpit opening, where the first
    skin from above is the belly itself); belly(p) is the height of the skin (the closed door) under p."""
    skin = BVHTree.FromBMesh(bm)

    def excess(p, belly):
        hit = skin.ray_cast(Vector((p.x, p.y, 5.0)), Vector((0, 0, -1)))[0]
        return p.z - (hit.z - gap) if hit and hit.z > belly + 0.10 else -1.0

    def lift(co, off):
        if excess(co + off, co.z) <= 0:
            return co + off
        lo, hi = 0.0, 1.0
        for _ in range(12):
            t = (lo + hi) / 2
            lo, hi = (t, hi) if excess(co + off * t, co.z) <= 0 else (lo, t)
        return co + off * lo

    def belly(p):
        hit = skin.ray_cast(Vector((p.x, p.y, -5.0)), Vector((0, 0, 1)))[0]
        return hit.z if hit else p.z - 1.0
    return lift, excess, belly


def sign_of(x):
    return 1 if x > 0 else -1


def _main_bay_fittings(bay, sg, ys, roof, ndir):
    """Frames that follow the bent roof of a main bay, pipes along it, a valve block with hoses and the retraction jack.
    roof(p) = the roof point above p; everything lies within 9 cm of it."""
    y0, y1 = ys
    def on(x, y, d=0.03):
        return roof(Vector((sg * x, y, 0))) + ndir * d
    # (close steps under the wing root: the skin above is hollow there, a long straight piece would come out of it)
    xs = (1.27, 1.42, 1.60, 1.80, 1.94, 2.06, 2.16, 2.26, 2.38, 2.52, 2.68)
    for u in (0.12, 0.31, 0.50, 0.69, 0.88):
        y = y0 + (y1 - y0) * u
        for a, b in zip(xs[:-1], xs[1:]):
            p, q = on(a, y, 0.045), on(b, y, 0.045)
            ex = (q - p).normalized()
            ez = (ndir - ex * ndir.dot(ex)).normalized()
            G.bm_box(bay, (p + q) / 2, ((q - p).length + 0.012, 0.028, 0.055), rot=Matrix((ex, ez.cross(ex), ez)).transposed(), mat=0)
    for x, r, mat in ((1.50, 0.011, 1), (1.56, 0.008, 0), (1.62, 0.011, 1), (2.08, 0.009, 1), (2.14, 0.014, 0)):
        pts = [on(x, y, 0.075) for y in np.linspace(y0 + 0.10, y1 - 0.10, 7)]
        _tube(bay, pts, r, mat, 7)
        for p, q in zip(pts[1::2], pts[2::2]):
            m = (p + q) / 2
            G.bm_cylinder(bay, m - Vector((0, 0.013, 0)), m + Vector((0, 0.013, 0)), r + 0.006, seg=8, mat=0)
    ym = y0 + (y1 - y0) * 0.22
    block = on(1.90, ym, 0.06)
    G.bm_box(bay, block, (0.13, 0.17, 0.075), mat=0)
    for x, dy in ((1.62, 0.16), (1.50, -0.14), (2.08, 0.20)):
        end = on(x, ym + dy, 0.075)
        _tube(bay, [block.lerp(end, u) + ndir * (0.05 * math.sin(math.pi * u)) for u in np.linspace(0, 1, 8)], 0.011, 1, 7)
    for u in (0.20, 0.62):
        c = on(2.34, y0 + (y1 - y0) * u, 0.075)
        G.bm_cylinder(bay, c - Vector((0, 0.13, 0)), c + Vector((0, 0.13, 0)), 0.045, seg=14, mat=0)


def cut_doors(bm, mats):
    """Cut door outlines out of the downward-facing skin in bm. Returns (door objects, bay bmesh)."""
    doors = door_polygons()
    lift, excess, belly = _roof_under_skin(bm)
    bay = bmesh.new()
    objs = []
    for name, spec in doors.items():
        poly, zmax, depth, nzmax = spec['poly'], spec['zmax'], spec['depth'], spec['nz']
        poly_s = [(x, Y(s)) for (x, s) in poly]
        xs = [p[0] for p in poly_s]
        ys = [p[1] for p in poly_s]
        bx0, bx1, by0, by1 = min(xs) - 0.3, max(xs) + 0.3, min(ys) - 0.3, max(ys) + 0.3

        def cand(f):
            c = f.calc_center_median()
            return f.normal.z < nzmax and c.z < zmax and bx0 < c.x < bx1 and by0 < c.y < by1
        n = len(poly_s)
        for i in range(n):
            a = Vector((poly_s[i][0], poly_s[i][1], 0))
            b = Vector((poly_s[(i + 1) % n][0], poly_s[(i + 1) % n][1], 0))
            d = b - a
            if d.length < 1e-6:
                continue
            nrm = Vector((-d.y, d.x, 0)).normalized()
            faces = [f for f in bm.faces if cand(f)]
            if not faces:
                continue
            # A stable traversal keeps the cut mesh and its packed texture layout reproducible.
            verts = dict.fromkeys(v for f in faces for v in f.verts)
            edges = dict.fromkeys(e for f in faces for e in f.edges)
            geom = list(verts) + list(edges) + faces
            bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=a, plane_no=nrm)
        if 'split' in spec:                              # the strut plate's edge with the door
            faces = [f for f in bm.faces if cand(f) and _pip((f.calc_center_median().x, f.calc_center_median().y), poly_s)]
            geom = list(dict.fromkeys(v for f in faces for v in f.verts)) + list(dict.fromkeys(e for f in faces for e in f.edges)) + faces
            bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=(spec['split'], 0, 0), plane_no=(1, 0, 0))
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            f.normal_update()
        inside = [f for f in bm.faces if cand(f) and _pip((f.calc_center_median().x, f.calc_center_median().y), poly_s)]
        if not inside:
            print('[f22] door cut found no faces for', name)
            continue
        def panel(faces):
            db, vmap = bmesh.new(), {}
            for f in faces:
                vs = []
                for v in f.verts:
                    if v not in vmap:
                        vmap[v] = db.verts.new(v.co)
                    vs.append(vmap[v])
                try:
                    db.faces.new(vs)
                except ValueError:
                    pass
            bmesh.ops.solidify(db, geom=list(db.faces), thickness=0.022)
            for f in db.faces:
                f.normal_update()
                f.material_index = 1 if f.normal.z > 0.3 else 0          # inside face: bay paint
            return db
        split = abs(spec.get('split', 0.0))
        db = panel([f for f in inside if abs(f.calc_center_median().x) > split])
        edges = dict.fromkeys(e for f in inside for e in f.edges
                              if sum(1 for lf in e.link_faces if lf in inside) == 1)
        # bay = the cut skin offset inward (up) by `depth` along the averaged normal + side walls
        nsum = Vector((0, 0, 0))
        for f in inside:
            nsum += f.normal * f.calc_area()
        ndir = nsum.normalized()                       # outward (down-ish)
        off = -ndir * depth
        vm = {}
        for f in inside:
            vs = []
            for v in f.verts:
                if v not in vm:
                    vm[v] = bay.verts.new(lift(v.co, off))
                vs.append(vm[v])
            try:
                bay.faces.new(vs)                        # the roof looks the way the skin looked
            except ValueError:
                pass
        cut = set(inside)
        for e in edges:                                  # the walls look at the opening
            v0, v1 = e.verts
            q = [v0.co.copy(), v1.co.copy(), vm[v1].co.copy(), vm[v0].co.copy()]
            into = next(f for f in e.link_faces if f in cut).calc_center_median() - (q[0] + q[1]) / 2
            if (q[1] - q[0]).cross(q[3] - q[0]).dot(into) < 0:
                q = q[::-1]
            G.bm_poly(bay, q, mat=0)
        # a few structural ribs across the bay roof and hydraulic lines along it
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        cz = sum(v.co.z for v in vm) / max(len(vm), 1)
        if split:
            _main_bay_fittings(bay, sign_of(x0 + x1), (y0, y1), lambda p: lift(Vector((p.x, p.y, belly(p))), off), ndir)
        else:
            roof = Vector(((x0 + x1) / 2, (y0 + y1) / 2, cz)) + off + ndir * 0.035
            nrib = max(3, int((y1 - y0) / 0.28))
            ax = ndir.cross(Vector((0, 1, 0))).normalized()
            R = Matrix((ax, Vector((0, 1, 0)), ndir.cross(ax).normalized() * -1)).transposed()
            # (ribs, lines and manifold hang from the roof: all of them below the upper skin)
            spots = [Vector((roof.x, yy, roof.z)) + ax * u * (x1 - x0) for yy in np.linspace(y0, y1, 9) for u in np.linspace(-0.4, 0.4, 9)]
            roof += Vector((0, 0, -max(0.0, max(excess(p, cz) for p in spots) + 0.03)))
            if name.endswith('_L'):
                ax = -ax                                 # the left bay mirrors the right one
            for k in range(1, nrib):
                yy = y0 + (y1 - y0) * k / nrib
                G.bm_box(bay, (roof.x, yy, roof.z), ((x1 - x0) * 0.8, 0.025, 0.06), rot=R, mat=0)
            for k, o2 in enumerate((-0.12, -0.05, 0.02)):
                p0 = roof + ax * o2 * (x1 - x0) + ndir * (0.03 + k * 0.012)
                G.bm_cylinder(bay, (p0.x, y0 + 0.05, p0.z), (p0.x, y1 - 0.05, p0.z), 0.009, seg=8, mat=1)
                for t in (0.22, 0.54, 0.82):
                    yy = y0 + (y1 - y0) * t
                    G.bm_cylinder(bay, (p0.x, yy - 0.014, p0.z), (p0.x, yy + 0.014, p0.z),
                                  0.014, seg=8, mat=0)
            manifold = roof + ax * (0.20 * (x1 - x0)) + ndir * 0.036
            G.bm_box(bay, manifold, ((x1 - x0) * .18, .13, .074), rot=R, mat=0)
            # hoses from the manifold to the walls and a pair of accumulators beside the ribs
            for k, (du, dv) in enumerate(((-0.34, 0.30), (-0.22, 0.42), (0.10, -0.40))):
                end = roof + ax * du * (x1 - x0) + Vector((0, dv * (y1 - y0), 0)) + ndir * 0.012
                pts = [manifold.lerp(end, u) + ndir * (0.022 + 0.020 * math.sin(math.pi * u)) for u in np.linspace(0, 1, 9)]
                for p in pts:                                # clear of the closed door
                    p.z = max(p.z, belly(p) + 0.05)
                for p0, p1 in zip(pts[:-1], pts[1:]):
                    G.bm_cylinder(bay, p0, p1, 0.011, seg=7, mat=1)
            for dv in (-0.30, 0.20):
                c0 = roof + ax * 0.34 * (x1 - x0) + Vector((0, dv * (y1 - y0), 0)) + ndir * 0.05
                G.bm_cylinder(bay, c0 - Vector((0, 0.11, 0)), c0 + Vector((0, 0.11, 0)), 0.042, seg=14, mat=0)
        if split:                                        # the plate turns with the leg, about the trunnion's axis (rest: closed)
            pb = panel([f for f in inside if abs(f.calc_center_median().x) <= split])
            G.weld(pb, 1e-6)
            for ff in pb.faces:
                ff.smooth = False
            sg = sign_of(x0 + x1)
            objs.append(G.pivot_object(f'gear_door_strut_{name[-1]}', pb, V3(sg * MAIN_TRUN[0], MAIN_TRUN[1], MAIN_TRUN[2]),
                                       (0, -sg, 0), (0, 0, 1), materials=mats))
        bmesh.ops.delete(bm, geom=inside, context='FACES')
        ha, hb = spec['hinge']
        hA = Vector((ha[0], Y(ha[1]), 0))
        hB = Vector((hb[0], Y(hb[1]), 0))
        near = [v.co.z for v in db.verts if abs(v.co.x - hA.x) < 0.06]
        zh = max(near) if near else -1.0
        hA.z = hB.z = zh
        axis = hB - hA
        if axis.y < 0:
            axis = -axis
        G.weld(db, 1e-6)
        for ff in db.faces:
            ff.smooth = False
        ob = G.pivot_object(name, db, (hA + hB) / 2, axis, (0, 0, 1), materials=mats)
        objs.append(ob)
    for f in bay.faces:
        f.normal_update()
    return objs, bay
