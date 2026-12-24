"""F-22 cockpit: canopy rails, side walls, consoles, floor and footwell. World frame and layout as in cklayout.py.

cockpit_ground.jpg, F-22-raptor-16.jpg (credited in cockpit.py): black box rails with the canopy switch on the right one, plates
with connectors and hoses on dark walls, blue-grey tub and pressed ribs below the consoles."""
import math

import numpy as np
from mathutils import Matrix, Vector

import cklayout as L
import geom as G
import oml as O
from ckgeo import FAX, FP, W, box, control, frame_rot, grid, plate, rbox, ring, rod, screw, sweep, tube, uv_patch, uv_planar
from geom import lerp

UP = Vector((0, 0, 1))
RAIL = [(0.018, -0.034), (0.018, -0.006), (0.024, -0.001), (0.046, 0.000), (0.049, -0.006), (0.076, -0.009), (0.079, -0.003),
        (0.097, -0.006), (0.108, -0.016), (0.113, -0.072), (0.104, -0.086), (0.066, -0.090), (0.058, -0.074)]
RAIL_PATCH = ['rubber', 'rubber', 'rubber', 'black', 'liner', 'black', 'rail', 'rail', 'rail', 'rail', 'rail', 'black']


def sill(sign, s, a, b):
    """Point on the rail: a = inboard of the canopy's edge, b = above it."""
    return W(sign * (O.can_x(s) - a), s, O.can_zs(s) + b)


def wall_x(s):
    return min(0.541, O.can_x(s) - 0.050)


def rails(P):
    for sign in (-1, 1):
        inn = Vector((-sign, 0, 0))
        stations = np.linspace(3.77, 5.17, 20)
        frames = lambda ss: [(sill(sign, s, 0, 0), inn, UP) for s in ss]
        sweep(P, frames(stations), RAIL, RAIL_PATCH, flip=sign > 0)
        sweep(P, frames(np.linspace(3.22, 3.78, 8)), RAIL[:5] + [(0.049, -0.040)], RAIL_PATCH[:4] + ['black'], flip=sign > 0)      # beside the hood: its outer edge alone
        P.patch(lambda b: G.bm_poly(b, [sill(sign, 3.77, a_, b_) for a_, b_ in RAIL], flip=sign < 0), 'rail')
        tube(P, [sill(sign, s, 0.1005, -0.0062) for s in stations], 0.0018, 'line', sides=6)
        tube(P, [sill(sign, s, 0.034, 0.002) for s in stations], 0.0062, 'rubber', sides=8)          # canopy seal
        along = (sill(sign, 4.3, 0, 0) - sill(sign, 4.2, 0, 0)).normalized()
        rot = frame_rot(along, inn, along.cross(inn)) if along.cross(inn).z > 0 else frame_rot(-along, inn, -along.cross(inn))
        for s in np.arange(3.805, 5.12, 0.085):
            screw(P, sill(sign, s, 0.0885, -0.0044), rot @ UP, 0.0042)
            if not 4.02 < s + 0.04 < 4.36:                # (the placards)
                screw(P, sill(sign, s + 0.04, 0.1112, -0.064), inn, 0.0036)
        for s in (3.93, 4.44, 4.90):
            # latch blocks: they stand across the rail, bolted at the top and at the face
            box(P, sill(sign, s, 0.084, -0.008), (0.062, 0.060, 0.022), 'rail', rot @ Matrix.Rotation(math.pi / 2, 3, 'Z'), 0.004, 2)
            box(P, sill(sign, s, 0.115, -0.046), (0.018, 0.052, 0.056), 'rail', bevel=0.004, segs=2)
            for d in (-0.018, 0.018):
                screw(P, sill(sign, s + d, 0.084, 0.0035), rot @ UP, 0.0044)
                screw(P, sill(sign, s + d, 0.1242, -0.046), inn, 0.0044)
        for s0, s1 in ((3.80, 3.88), (4.56, 4.80)):
            p0, p1 = sill(sign, s0, 0.0625, -0.0062), sill(sign, s1, 0.0625, -0.0062)
            box(P, (p0 + p1) / 2, ((p1 - p0).length, 0.013, 0.0024), 'amber' if s0 < 4 else 'line', rot, 0.0006)
    # placards, read from the seat: left wall forward = right, right wall aft = right
    w, h = L.ART_REGIONS['rail_L'][1]
    s1, s0 = 4.335, 4.335 - w
    a = sill(-1, s1, 0.1126, -0.0525)
    d = (sill(-1, s0, 0.1126, -0.0525) - a).normalized()
    plate(P, a, d, UP - d * d.z, w, h, 0.0016, 'rail_L', bevel=0.0004)
    w, h = L.ART_REGIONS['rail_R'][1]
    a = sill(1, 4.125, 0.1132, -0.060)
    d = (sill(1, 4.125 + w, 0.1132, -0.060) - a).normalized()
    plate(P, a, d, UP - d * d.z, w, h, 0.0026, 'rail_R', bevel=0.0006)
    p = a + d * 0.0585 + UP * 0.016 + Vector((-0.0030, 0, 0))
    rod(P, p, p + Vector((-0.004, 0, 0)), 0.0075, 'steel', seg=12)
    rod(P, p, p + Vector((-0.022, 0, 0.007)), 0.0026, 'chrome', 0.0040, seg=8)


def walls(P):
    for sign in (-1, 1):
        inn = Vector((-sign, 0, 0))
        rows = []
        for s in np.linspace(3.40, L.BULKHEAD_S + 0.05, 26):
            low = L.CON_Z - 0.012 if s > L.CON_S[0] - 0.05 else L.FLOOR_Z
            x = wall_x(s)
            foot = min(x, L.CON_X[1] + 0.004) if low > 0 else x - 0.05
            rows.append([W(sign * foot, s, low), W(sign * x, s, lerp(low, O.can_zs(s) - 0.075, 0.55)), sill(sign, s, 0.050, -0.074)])
        grid(P, rows, 'wall')
        for s in np.arange(4.085, 5.10, 0.142):       # pressed frames between the plates
            top = O.can_zs(s) - 0.092
            box(P, W(sign * (wall_x(s) - 0.004), s, (top + L.CON_Z) / 2), (0.016, 0.016, top - L.CON_Z), 'wall', bevel=0.004, segs=2)
        # looms in clamps above and below the plates
        for z, r, patch, wave in ((L.CON_Z + 0.022, 0.0062, 'rubber', 0.0), (L.CON_Z + 0.036, 0.0048, 'steel', 0.0), (0.503, 0.0058, 'rubber', 0.004), (0.515, 0.0040, 'black', -0.004)):
            pts = [W(sign * (wall_x(s) - 0.018), s, z + (s - 4.1) * (0.12 if z > 0.4 else 0) + wave * math.sin(17 * s)) for s in np.linspace(4.05, 5.10, 24)]
            tube(P, pts, r, patch, hint=(0, 0, 1), sides=6)
        for s in np.arange(4.14, 5.08, 0.115):
            box(P, W(sign * (wall_x(s) - 0.017), s, L.CON_Z + 0.028), (0.020, 0.011, 0.034), 'gray', bevel=0.002)
            box(P, W(sign * (wall_x(s) - 0.017), s, 0.509 + (s - 4.1) * 0.12), (0.018, 0.010, 0.026), 'gray', bevel=0.002)
    fwd, aft, z = Vector((0, 1, 0)), Vector((0, -1, 0)), 0.352
    left = lambda s, dz=0.0, d=0.0: W(-(wall_x(s) - 0.009 - d), s, z + dz)
    right = lambda s, dz=0.0, d=0.0: W(wall_x(s) - 0.009 - d, s, z + dz)
    # ---- left: breaker panel, service plate, canopy release, map pocket behind
    w, h = L.ART_REGIONS['breakers'][1]
    plate(P, left(4.700), fwd, UP, w, h, 0.014, 'breakers', 'wall', 0.0025, 2)
    P.breakers = (left(4.700, 0, 0.014), fwd, UP, Vector((1, 0, 0)))
    w, h = L.ART_REGIONS['service'][1]
    plate(P, left(4.345), fwd, UP, w, h, 0.012, 'service', 'wall', 0.0025, 2)
    q = left(4.345 - 0.150, 0.034, 0.012)
    rod(P, q, q + Vector((0.010, 0, 0)), 0.020, 'steel', 0.018, 20)
    ring(P, q + Vector((0.011, 0, 0)), (1, 0, 0), 0.014, 0.0040, 'yellow', 20, 8)
    # striped release handle on the wall in front of the throttle
    c = left(4.075, 0.060, 0.002)
    box(P, c + Vector((0.004, 0, 0)), (0.012, 0.090, 0.110), 'panel', bevel=0.004, segs=2)
    w, h = L.ART_REGIONS['eject'][1]
    k = 0.62
    plate(P, c + Vector((0.0105, -w * k / 2, -0.052)), fwd, UP, w * k, h * k, 0.0012, 'eject', bevel=0.0003)
    loop = [c + Vector((0.012 + dx, dy, dz)) for dx, dy, dz in ((0, -0.030, -0.018), (0.016, -0.032, -0.012), (0.022, -0.030, 0.012), (0.022, -0.018, 0.034), (0.022, 0.018, 0.034), (0.022, 0.030, 0.012), (0.016, 0.032, -0.012), (0, 0.030, -0.018))]
    tube(P, loop, 0.0058, 'yellow', hint=(1, 0, 0), sides=10)
    for a, b in zip(loop[1:-1], loop[2:]):
        tube(P, [a.lerp(b, .3), a.lerp(b, .7)], 0.0062, 'rubber', hint=(1, 0, 0), sides=10)
    # ---- right: connectors with the oxygen hose, map pocket
    w, h = L.ART_REGIONS['connect'][1]
    plate(P, right(4.130), aft, UP, w, h, 0.012, 'connect', 'wall', 0.0025, 2)
    inn = Vector((-1, 0, 0))
    for u, v, r, hose in ((0.040, 0.066, 0.017, True), (0.105, 0.066, 0.013, True), (0.170, 0.066, 0.016, False)):
        q = right(4.130 + u, v, 0.012)
        rod(P, q, q + inn * 0.004, r * 1.25, 'steel', seg=6 if r > .015 else 16)
        rod(P, q + inn * 0.003, q + inn * 0.020, r, 'metal', r * 0.92, 20)
        for j in range(3):
            ring(P, q + inn * (0.006 + j * 0.005), (1, 0, 0), r, 0.0012, 'black', 14, 4)
        if hose:
            n = 17 if r > .015 else 9
            path = [q + inn * 0.018, q + inn * 0.040 + aft * 0.010, q + inn * 0.048 + aft * 0.050 - UP * 0.022, q + inn * 0.034 + aft * 0.130 - UP * 0.048, q + inn * 0.020 + aft * 0.260 - UP * 0.060, q + inn * 0.020 + aft * 0.46 - UP * 0.060]
            from ckgeo import spline
            pts = [Vector(p) for p in spline(path, n * 2)]
            tube(P, pts, r * 0.62, 'rubber', hint=(0, 0, 1), sides=10)
            if r > .015:                              # corrugated oxygen hose
                for a, b in zip(pts[1:-1:1], pts[2:]):
                    ring(P, a, (b - a).normalized(), r * 0.62, 0.0016, 'grip', 10, 4)
        else:
            rod(P, q + inn * 0.020, q + inn * 0.026, r * 0.8, 'red', r * 0.7, 16)
    q = right(4.130 + 0.214, 0.036, 0.012)
    rod(P, q, q + inn * 0.006, 0.007, 'steel', seg=12)
    rod(P, q + inn * 0.005, q + inn * 0.010, 0.0045, 'red', seg=12)
    for side, fn, s0, along in ((1, right, 4.44, aft), (-1, left, 5.00, fwd)):
        # canvas pocket: a sagging pouch with a hem, two straps and the folded chart in it
        n = Vector((-side, 0, 0))
        w, h = 0.250, 0.105
        o = fn(s0, -0.016, 0.0)
        rows = []
        for j in range(9):
            v = j / 8
            rows.append([o + along * (w * i / 12) + UP * (h * v) + n * (0.006 + 0.034 * (math.sin(math.pi * min(1, i / 12 * 1.0)) ** 0.35) * (0.55 + 0.45 * math.sin(math.pi * (0.15 + v * 0.65))) + 0.003 * math.sin(i * 1.9 + v * 5)) for i in range(13)])
        grid(P, rows, 'canvas')
        tube(P, rows[-1], 0.0040, 'canvas', hint=(1, 0, 0), sides=7)
        tube(P, rows[-2], 0.0014, 'khaki', hint=(1, 0, 0), sides=5)
        for i in (3, 9):
            grid(P, [[r[i] + along * d + n * 0.0016 for d in (-0.011, 0.011)] for r in rows], 'khaki')
            p = rows[6][i] + n * 0.004
            box(P, p, (0.004, 0.026, 0.018), 'steel', bevel=0.0015)
        cw, ch = 0.120, 0.120
        plate(P, o + along * 0.055 + UP * 0.040 + n * 0.016, along, (UP + n * 0.12).normalized(), cw, ch, 0.006, 'chart', 'white', 0.0006)


def shoulders(P):
    """Between the hood and the rails: a box with the air outlet that blows at the pilot, a relay box below it."""
    for sign in (-1, 1):
        aft = Vector((0, -1, 0))
        c = W(sign * 0.507, 3.985, 0.462)
        box(P, c, (0.076, 0.190, 0.104), 'panel', bevel=0.007, segs=3)
        turn = Matrix.Rotation(sign * math.radians(-24), 3, 'Z') @ Matrix.Rotation(math.radians(-22), 3, 'X')
        f = c + Vector((-sign * 0.002, -0.094, 0.004))
        n = turn @ aft
        rod(P, f - n * 0.014, f + n * 0.007, 0.0345, 'bezel', 0.0325, 28)
        ring(P, f + n * 0.007, n, 0.0300, 0.0036, 'metal', 32, 8)
        rod(P, f + n * 0.0055, f + n * 0.0075, 0.0275, 'black', seg=28)
        rot = frame_rot(turn @ Vector((1, 0, 0)), n, turn @ UP)
        for k in range(5):
            z = (k - 2) * 0.0098
            box(P, f + n * 0.0085 + rot @ Vector((0, 0, z)), (2 * math.sqrt(0.0265**2 - z**2), 0.006, 0.0032), 'bezel', rot, 0.0008)
        rod(P, f + n * 0.006, f + n * 0.014, 0.0060, 'metal', 0.0050, 14)
        for dx in (-0.030, 0.030):
            screw(P, c + Vector((dx, -0.0945, -0.042)), aft, 0.0036)
        # relay box, plugs and their looms
        c = W(sign * 0.508, 4.010, 0.352)
        box(P, c, (0.062, 0.120, 0.092), 'wall', bevel=0.005, segs=2)
        for dx in (-0.014, 0.014):
            q = c + Vector((dx, -0.060, 0.010))
            rod(P, q, q + aft * 0.016, 0.0095, 'steel', 0.0085, 14)
            tube(P, [q + aft * 0.015, q + aft * 0.026 - UP * 0.012, q + aft * 0.022 - UP * 0.045, q + aft * 0.004 - UP * 0.066], 0.0055, 'rubber', hint=(1, 0, 0), sides=8)
        for dx in (-0.024, 0.024):
            screw(P, c + Vector((dx, -0.0605, 0.037)), aft, 0.0032)


def consoles(P):
    x0, x1 = L.CON_X
    c0, c1 = L.CON_S
    top = L.CON_Z + 0.004
    for sign, reg, side in ((-1, 'lcon', 'L'), (1, 'rcon', 'R')):
        inn = Vector((-sign, 0, 0))

        def slab(u0, u1, v0, v1, thick=0.016, bevel=0.0024):
            c = W(sign * (x0 + (v0 + v1) / 2), c0 + (u0 + u1) / 2, top - thick / 2)
            fs = P.new_faces(lambda b: rbox(b, c, (v1 - v0, u1 - u0, thick), bevel=bevel, segs=1))
            face = [f for f in fs if f.normal.z > 0.9]
            uv_patch(P.bm, fs, 'panel')
            uv_planar(P.bm, face, W(sign * x0, c0, 0), (0, -1, 0), (sign, 0, 0), c1 - c0, x1 - x0, reg, flip_u=sign < 0)
        # body, open tray, edge strips
        fs = P.new_faces(lambda b: G.bm_box(b, W(sign * (x0 + x1) / 2, (c0 + c1) / 2, (L.CON_Z - 0.012 + L.FLOOR_Z) / 2), (x1 - x0, c1 - c0, L.CON_Z - 0.012 - L.FLOOR_Z))[1])
        uv_patch(P.bm, fs, 'tub')
        uv_patch(P.bm, [f for f in fs if f.normal.z > 0.9], 'black')
        for x in (x0 + 0.003, x1 - 0.003):
            box(P, W(sign * x, (c0 + c1) / 2, L.CON_Z - 0.002), (0.0075, c1 - c0, 0.020), 'rail', bevel=0.002, segs=2)
        for k, s in enumerate(np.arange(c0 + 0.05, c1, 0.09)):
            screw(P, W(sign * (x0 - 0.0008), s, L.CON_Z - 0.004), inn, 0.0032)
        grid(P, [[W(sign * x0, c0, L.CON_Z), W(sign * x1, c0, L.CON_Z)], [W(sign * x0, c0 - 0.40, L.FLOOR_Z), W(sign * x1, c0 - 0.40, L.FLOOR_Z)]], 'tub')
        box(P, W(sign * (x0 + x1) / 2, c0 + 0.001, L.CON_Z - 0.006), (x1 - x0, 0.010, 0.026), 'rail', bevel=0.003, segs=2)
        lo, hi = 0.010, x1 - x0 - 0.010
        if side == 'L':
            v = abs(L.THROTTLE[0]) - x0
            s0, s1 = (s - c0 for s in L.THR_SLOT_S)
            slab(0.004, s0, lo, hi), slab(s1, 0.334, lo, hi), slab(s0, s1, lo, v - 0.034), slab(s0, s1, v + 0.034, hi)
            mid = W(-(x0 + v), (L.THR_SLOT_S[0] + L.THR_SLOT_S[1]) / 2, 0)
            for d in (-0.018, 0.018):                 # rubber brushes close the two slots round the levers
                for e in (-0.0065, 0.0065):
                    box(P, mid + Vector((d + e, 0, L.CON_Z - 0.003)), (0.0100, s1 - s0, 0.004), 'rubber', bevel=0.0012)
            for d in (-0.0335, 0.0, 0.0335):
                box(P, mid + Vector((d, 0, L.CON_Z + 0.002)), (0.008, s1 - s0 + 0.012, 0.012), 'metal', bevel=0.002, segs=2)
            p = W(-0.352, c0 + 0.290, top)            # friction wheel, flap lever
            rod(P, p - UP * 0.002, p + UP * 0.016, 0.019, 'grip', 0.017, 24)
            for k in range(12):
                a = k * math.tau / 12
                box(P, p + Vector((0.0183 * math.cos(a), 0.0183 * math.sin(a), 0.008)), (0.004, 0.004, 0.014), 'grip', Matrix.Rotation(a, 3, 'Z'), 0.001)
            rod(P, p + UP * 0.0155, p + UP * 0.0172, 0.011, 'metal', seg=20)
            p = W(-0.482, c0 + 0.292, top)
            control(P, p, UP, Vector((0, 1, 0)), 'toggle')
        else:
            slab(0.004, 0.518, lo, hi)
            v = L.STICK[0]
            p = W(L.STICK[0], L.STICK[1], top)
            rod(P, p - UP * 0.002, p + UP * 0.006, 0.060, 'panel', 0.057, 36)
            ring(P, p + UP * 0.006, (0, 0, 1), 0.053, 0.0030, 'metal', 36, 7)
            for k in range(8):
                a = k * math.tau / 8 + 0.2
                screw(P, p + Vector((0.0575 * math.cos(a), 0.0575 * math.sin(a), 0.0040)), UP, 0.0030, slot=False)
            a0, a1, r0, r1 = L.ARMREST
            box(P, W((a0 + a1) / 2, (r0 + r1) / 2, top + 0.010), (a1 - a0 + 0.012, r1 - r0 + 0.012, 0.020), 'panel', bevel=0.004, segs=2)
            box(P, W((a0 + a1) / 2, (r0 + r1) / 2, top + 0.028), (a1 - a0, r1 - r0, 0.030), 'rubber', bevel=0.013, segs=4)
            for s in (4.262, 4.285):
                control(P, W(0.497, s, top), UP, Vector((0, -1, 0)), 'toggle')
        for u0, w, title, items in L.CONSOLES[side]:
            slab(u0 + 0.001, u0 + w - 0.001, lo, hi)
        # inboard side: pressed stiffeners and a fastened cover
        for k in range(4):
            box(P, W(sign * (x0 - 0.003), 4.20, L.CON_Z - 0.075 - k * 0.070), (0.012, 0.250, 0.022), 'tub', bevel=0.005, segs=2)
        plate(P, W(sign * (x0 - 0.001), 4.36 if sign > 0 else 4.62, L.CON_Z - 0.32), (0, -sign, 0), UP, 0.26, 0.25, 0.008, 'patch:wall', bevel=0.003)
        for ds in (0.018, 0.13, 0.242):
            for dz in (0.018, 0.232):
                screw(P, W(sign * (x0 - 0.0092), 4.36 + ds, L.CON_Z - 0.32 + dz), inn, 0.0050)


def floor(P):
    fs = P.new_faces(lambda b: G.bm_box(b, W(0, 4.30, L.FLOOR_Z - 0.01), (1.0, 2.0, 0.02))[1])
    uv_planar(P.bm, fs, W(-0.5, 5.3, 0), (1, 0, 0), (0, 1, 0), 1.0, 2.0, 'floor')
    box(P, W(0, 3.36, -0.12), (0.92, 0.03, 0.62), 'wall')
    for x in np.arange(-0.36, 0.37, 0.12):
        box(P, W(x, 3.385, -0.12), (0.018, 0.024, 0.60), 'wall', bevel=0.004)
    for sign in (-1, 1):
        well = W(sign * 0.190, 3.83, L.FLOOR_Z + 0.006)
        box(P, well, (0.150, 0.56, 0.012), 'rubber', bevel=0.004)
        for k in range(11):
            box(P, well + Vector((0, (k - 5) * 0.048, 0.007)), (0.136, 0.010, 0.006), 'gray', bevel=0.002)
    # pedestal behind the knee display with its looms
    ex, ew, en = FAX('K')
    top = FP('K', 0, 0.02, -0.05)
    box(P, Vector((0, top.y + 0.035, (top.z + L.FLOOR_Z) / 2)), (0.190, 0.130, top.z - L.FLOOR_Z), 'panel', bevel=0.010, segs=2)
    face = top.y + 0.035 - 0.065
    for x, z, r in ((-0.055, 0.085, 0.015), (0.0, 0.090, 0.018), (0.055, 0.080, 0.013)):
        q = Vector((x, face, top.z - z))
        rod(P, q, q + Vector((0, -0.020, 0)), r, 'steel', r * 0.9, 16)
        tube(P, [q + Vector((0, -0.018, 0)), q + Vector((x * .2, -0.040, -0.020)), q + Vector((x * .5, -0.036, -0.090)), q + Vector((x * .7, -0.010, -0.190)), Vector((x * 1.7, face - 0.002, L.FLOOR_Z + 0.02))], r * 0.55, 'rubber', hint=(1, 0, 0), sides=8)
    for x in (-0.08, 0.08):
        for z in (0.04, 0.16, 0.26):
            screw(P, Vector((x, face - 0.0002, top.z - z)), (0, -1, 0), 0.0045)


def bulkhead(P):
    xh, zt = O.can_x(L.BULKHEAD_S) - 0.03, O.can_zs(L.BULKHEAD_S)
    fs = P.new_faces(lambda b: G.bm_box(b, W(0, L.BULKHEAD_S, (zt + L.FLOOR_Z) / 2), (2 * xh, 0.03, zt - L.FLOOR_Z)))
    uv_planar(P.bm, fs, W(-0.6, L.BULKHEAD_S, L.FLOOR_Z), (1, 0, 0), (0, 0, 1), 1.2, 1.3, 'bulk')
