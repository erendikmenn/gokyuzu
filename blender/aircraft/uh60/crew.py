"""UH-60M crew station furniture (G frame): armoured crew seats with sliding side armour, harness and inertia reel,
cyclic sticks with grips, collectives with switch boxes, anti-torque pedals. A: accumulator of the fixed parts, C: of the
moving ones (interior.Moving)."""
import math
import numpy as np
from mathutils import Vector, Matrix
from lib import (prim_cylinder, prim_tube, prim_box, prim_sphere, prim_rbox, prim_torus, merge_parts, transform_verts,
                 loft_rings, pchip)
import cplib

X = Vector((1, 0, 0))
Y = Vector((0, 1, 0))
Z = Vector((0, 0, 1))
CYC_Y, COL_PIV, PED_Y = 3.215, (2.55, 0.93), 3.55     # cyclic at the floor, hinge of the collective (y, z), pedal pads
COL_X = 0.295                                          # collective inboard of the seat centre, between bucket and console
COL_WAY = Vector((0, 0.36, 0.22))                      # hinge to the end of the lever tube, fully down
PED_UP = Vector((0, 0.64, 0.77)).normalized()          # up the face of a pedal pad (toes forward)
# where the hands and feet of the crew sit (aircrew.man_controls): mid-palm on the cyclic and the collective, ball of the foot


def grip_cyclic(sx, floor=0.70):
    return Vector((sx, CYC_Y - 0.1365, floor + 0.690))              # (on the axis of the grip: cyclic())


def grip_collective(sx):
    d = COL_WAY.normalized()
    return Vector((sx - COL_X, *COL_PIV)) + COL_WAY + d * 0.050


def pad_pedal(sx, side, floor=0.70):
    return Vector((sx + side * 0.125, PED_Y - 0.02, floor + 0.23))



def rb(size, c, r=0.02, n=2, axes=None):
    return prim_rbox(size, tuple(c), r=r, n=n, axes=axes)


def xf(vf, M):
    v, f = vf
    return transform_verts(v, M), f


def shell_profile_loft(sx, y0, zp, tilt_deg, side_h=0.16):
    """Armoured bucket: one continuous shell (seat pan + curved back) with raised side walls, as a lofted U section
    swept along the seat's side profile. Returns verts, faces (closed ends)."""
    tilt = math.radians(tilt_deg)
    # side profile path (y, z) from the front lip of the pan, back along the pan, up the back to the top
    path = []
    for t in np.linspace(0, 1, 7):                  # pan (front -> rear)
        path.append((y0 - 0.46 * t, zp - 0.06 - 0.02 * math.sin(t * math.pi)))
    for t in np.linspace(0.12, 1, 10):             # back (rear -> top), bending up
        a = tilt
        path.append((y0 - 0.49 - 0.07 * t - math.sin(a) * 0.80 * t, zp - 0.02 + math.cos(a) * 0.80 * t))
    rings = []
    W = 0.50
    for k, (yy, zz) in enumerate(path):
        # local normal of the path (pointing "inside" the bucket: up on the pan, forward on the back)
        if k == 0:
            d = Vector((0, path[1][0] - yy, path[1][1] - zz))
        elif k == len(path) - 1:
            d = Vector((0, yy - path[k - 1][0], zz - path[k - 1][1]))
        else:
            d = Vector((0, path[k + 1][0] - path[k - 1][0], path[k + 1][1] - path[k - 1][1]))
        d.normalize()
        nrm = X.cross(d).normalized()          # inside direction
        if nrm.z < -0.2 or (abs(nrm.z) < 0.2 and nrm.y < 0):
            nrm = -nrm
        c = Vector((sx, yy, zz))
        sh = side_h if k < 7 else side_h * (1.0 - 0.45 * (k - 7) / 9)
        hw = W / 2 * (1.0 if k < 12 else 1 - 0.18 * (k - 12) / 4)
        # U section: outer skin of the shell (thickness 0.025) - left wall top -> floor -> right wall top and back
        t = 0.025
        sec = [(-hw, sh), (-hw, 0.02), (-hw + 0.04, -0.005), (hw - 0.04, -0.005), (hw, 0.02), (hw, sh),
               (hw - t, sh), (hw - t, 0.03), (hw - 0.05, t), (-hw + 0.05, t), (-hw + t, 0.03), (-hw + t, sh)]
        rings.append(np.array([tuple(c + X * a + nrm * b) for a, b in sec]))
    v, f = loft_rings(rings, cap_start='ngon', cap_end='ngon', closed=True)
    return v, f


def crew_seat(A, sx, y0=2.99, zp=1.13, floor=0.70):
    """Armoured crashworthy crew seat. sx: seat centre x; y0: front edge of the pan; zp: cushion top height."""
    so = 1 if sx > 0 else -1
    tilt = 13.0
    ta = math.radians(tilt)
    up = Vector((0, -math.sin(ta), math.cos(ta)))
    fw = Vector((0, math.cos(ta), math.sin(ta)))
    base = Vector((sx, y0 - 0.50, zp - 0.04))
    # armoured bucket shell (ceramic/composite armour, grey-green)
    A.add('int_seatshell', shell_profile_loft(sx, y0, zp, tilt))
    # seat cushion (two bolsters + centre), back cushion, lumbar roll, headrest
    A.add('int_cushion', rb((0.40, 0.42, 0.07), (sx, y0 - 0.235, zp - 0.035), r=0.03))
    for ox in (-0.175, 0.175):
        A.add('int_cushion', rb((0.07, 0.40, 0.09), (sx + ox, y0 - 0.24, zp - 0.025), r=0.03))
    A.add('int_cushion', rb((0.38, 0.52, 0.07), base + up * 0.36 + fw * 0.06, r=0.03, axes=(X, up, fw)))
    A.add('int_cushion', rb((0.36, 0.10, 0.08), base + up * 0.10 + fw * 0.07, r=0.035, axes=(X, up, fw)))
    A.add('int_cushion', rb((0.26, 0.15, 0.08), base + up * 0.80 + fw * 0.035, r=0.035, axes=(X, up, fw)))
    # inertia reel of the shoulder harness (the belts themselves lie on the crew: belts())
    reel = base + up * 0.90 - fw * 0.06
    A.add('int_black', rb((0.12, 0.07, 0.07), reel, r=0.015, axes=(X, up, fw)))
    # sliding side armour panel on the outboard side (stowed aft), its track and handle
    sap_c = base + up * 0.48 + X * (so * 0.285) + fw * 0.05
    A.add('int_seatshell', rb((0.03, 0.56, 0.36), sap_c, r=0.012, axes=(X, up, fw)))
    for a_ in (-0.25, -0.08, 0.08, 0.25):
        for b_ in (-0.155, 0.155):
            for o_ in (-1, 1):
                A.add('int_bolt', cplib.place(cplib.pan_head(0.0045, 0.0024), cplib.frame(sap_c + up * a_ + fw * b_ + X * (o_ * 0.0148), up, X.cross(up) * o_, X * o_)))
    A.add('int_metal', rb((0.02, 0.62, 0.025), sap_c - X * so * 0.022 + fw * 0.12, r=0.006, axes=(X, up, fw)))
    h0 = sap_c + X * so * 0.02 + up * 0.20 + fw * 0.12
    A.add('int_black', strap([h0, h0 + X * so * 0.03 + fw * 0.01, h0 + X * so * 0.03 + fw * 0.07, h0 + fw * 0.08], 0.018, X))
    # seat frame: two stroking guide tubes behind the back, energy attenuators, floor structure and rails
    for ox in (-0.16, 0.16):
        g0 = Vector((sx + ox, y0 - 0.66, floor + 0.02))
        A.add('int_frame', prim_tube([g0, g0 + Vector((0, -0.10, 1.05))], 0.022, n=10))
        A.add('int_black', prim_tube([g0 + Vector((0, -0.098, 1.03)), g0 + Vector((0, -0.1008, 1.058)), g0 + Vector((0, -0.1012, 1.062))], [0.0265, 0.0265, 0.020], n=12))      # end cap
        A.add('int_metal', prim_tube([g0 + Vector((0, -0.02, 0.18)), g0 + Vector((0, -0.07, 0.62))], 0.013, n=8))
        A.add('int_frame', rb((0.05, 0.62, 0.05), (sx + ox, y0 - 0.33, floor + 0.035), r=0.008))
        A.add('int_frame', prim_tube([Vector((sx + ox, y0 - 0.05, floor + 0.05)), Vector((sx + ox, y0 - 0.12, zp - 0.13))], 0.016, n=8))
        A.add('int_frame', prim_tube([Vector((sx + ox, y0 - 0.55, floor + 0.05)), Vector((sx + ox, y0 - 0.48, zp - 0.12))], 0.016, n=8))
    A.add('int_frame', prim_tube([Vector((sx - 0.16, y0 - 0.70, floor + 0.95)), Vector((sx + 0.16, y0 - 0.70, floor + 0.95))], 0.018, n=8))
    # adjustment handles (vertical on the inboard side, fore/aft under the front lip)
    A.add('int_black', prim_tube([Vector((sx - so * 0.26, y0 - 0.12, zp - 0.10)), Vector((sx - so * 0.27, y0 - 0.02, zp - 0.07))], 0.008, n=6))
    A.add('int_yellow', rb((0.06, 0.02, 0.02), (sx, y0 + 0.01, zp - 0.12), r=0.006))


def strap(pts, width, normal, t=0.003):
    """Flat webbing strap along a polyline; 'normal' = approximate strap face normal."""
    pts = [Vector(p) for p in pts]
    n = Vector(normal).normalized()
    rings = []
    for k, p in enumerate(pts):
        d = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        s = d.cross(n)
        if s.length < 1e-4:
            s = d.cross(Vector((0, 0, 1)))
        s.normalize()
        nn = s.cross(d).normalized()
        w2, t2 = width / 2, t / 2
        rings.append(np.array([tuple(p + s * a + nn * b) for a, b in ((-w2, -t2), (w2, -t2), (w2, t2), (-w2, t2))]))
    return loft_rings(rings, cap_start='ngon', cap_end='ngon', closed=True)


def smooth(pts, n):
    """Points along a rounded curve through pts."""
    P = np.array([tuple(p) for p in pts], float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    return [Vector([pchip(s, P[:, k], t) for k in range(3)]) for t in np.linspace(0, s[-1], n)]


def webbing(A, pts, side, width=0.044, n=20, out=None):
    """Belt along a curve, its width along `side`: cambered, with a rolled edge and a row of stitches near each edge.
    out: point the belt faces away from. Returns the frames (point, along, across, outward)."""
    P, F, rings = smooth(pts, n), [], []
    w = width / 2
    for k, p in enumerate(P):
        d = (P[min(k + 1, n - 1)] - P[max(k - 1, 0)]).normalized()
        s = (side - d * side.dot(d)).normalized()
        o = s.cross(d).normalized()
        if o.dot(p - out) < 0:
            o = -o
        F.append((p, d, s, o))
        rings.append(np.array([tuple(p + s * a + o * b) for a, b in ((-w, -0.0012), (-w, 0.0016), (-w * 0.86, 0.0024), (0, 0.0034), (w * 0.86, 0.0024), (w, 0.0016), (w, -0.0012))]))
    A.add('int_strap', loft_rings(rings, cap_start='ngon', cap_end='ngon'))
    L = np.concatenate([[0], np.cumsum([(b - a).length for a, b in zip(P, P[1:])])])
    v, f = [], []
    for t in np.arange(0.006, L[-1] - 0.006, 0.0080):
        k = min(int(np.searchsorted(L, t, 'right')) - 1, n - 2)
        u = (t - L[k]) / (L[k + 1] - L[k])
        p, d, s, o = P[k].lerp(P[k + 1], u), *[F[k][i].lerp(F[k + 1][i], u).normalized() for i in (1, 2, 3)]
        for e in (-0.78, 0.78):
            c, b = p + s * (w * e) + o * 0.0033, len(v)
            v += [tuple(c + d * x + s * y) for x, y in ((-0.0021, -0.0004), (0.0021, -0.0004), (0.0021, 0.0004), (-0.0021, 0.0004))]
            f.append((b, b + 1, b + 2, b + 3) if d.cross(s).dot(o) > 0 else (b + 3, b + 2, b + 1, b))
    A.add('int_stitch', (v, f), keep=True)
    return F


def back(sx, y0, zp):
    """Frame of a seated figure: hip, up along the back, forward (as aircrew.build_figure)."""
    ta = math.radians(13)
    return Vector((sx, y0 - 0.33, zp + 0.095)), Vector((0, -math.sin(ta), math.cos(ta))), Vector((0, math.cos(ta), math.sin(ta)))


def belts(A, sx, y0, zp):
    """Four-point harness on the crew: from the reel over the shoulders and the lap to the rotary buckle."""
    hip, up, fw = back(sx, y0, zp)
    core = hip + up * 0.30
    b = hip + fw * 0.186 + up * 0.085
    for s in (-1, 1):
        at = lambda h, x, d: hip + up * h + X * (s * x) + fw * d
        way = [(0.625, 0.070, -0.225), (0.578, 0.092, -0.150), (0.545, 0.106, -0.078), (0.524, 0.112, -0.010), (0.500, 0.110, 0.055), (0.448, 0.094, 0.116), (0.374, 0.054, 0.158),
               (0.250, 0.036, 0.166), (0.170, 0.032, 0.178), (0.122, 0.024, 0.192)]
        F = webbing(A, [at(*q) for q in way], X, n=26, out=core)
        p, d, w, o = F[17]                                                  # adjuster
        A.add('int_metal', prim_rbox((0.054, 0.030, 0.006), tuple(p + o * 0.0045), r=0.002, n=1, axes=(w, d, o)))
        A.add('int_black', prim_rbox((0.043, 0.005, 0.004), tuple(p + o * 0.0080), r=0.0012, n=1, axes=(w, d, o)))
        lap = [(0.010, 0.190, -0.030), (0.020, 0.178, 0.050), (0.042, 0.135, 0.125), (0.066, 0.080, 0.172), (0.080, 0.030, 0.186)]
        webbing(A, [at(*q) for q in lap], up, n=14, out=hip)
        for h, x, d in ((0.118, 0.024, 0.194), (0.081, 0.038, 0.188)):      # tongues in the buckle
            A.add('int_metal', prim_rbox((0.030, 0.026, 0.005), tuple(at(h, x, d + 0.002)), r=0.002, n=1, axes=(X, up, fw)))
    F = cplib.frame(b - fw * 0.004, X, up, fw)
    A.add('int_metal', cplib.place(cplib.lathe_z([(0.036, -0.004), (0.036, 0.008), (0.033, 0.012), (0.024, 0.013), (0.023, 0.011), (0, 0.011)], 24), F))
    A.add('int_black', cplib.place(cplib.lathe_z([(0.022, 0.010), (0.022, 0.017), (0.019, 0.020), (0, 0.020)], 20), F))
    for r in (0.0, 1.5708):
        A.add('int_edge', cplib.place(prim_rbox((0.036, 0.006, 0.005), (0, 0, 0.0205), r=0.0018, n=1), F @ Matrix.Rotation(r, 4, 'Z')))


def helmet(A, sx, y0, zp):
    """The other pilot's head: flight helmet with its visor down under the visor housing, ear cups, boom microphone, and the
    moulded face guard that army crews wear with it. No face to model."""
    hip, up, fw = back(sx, y0, zp)
    head = Vector((sx, hip.y - 0.055, zp + 0.752))
    R = Vector((0.112, 0.137, 0.127))

    def pt(az, el, o=0.0):
        a, e = math.radians(az), math.radians(el)
        d = Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
        n = Vector((d.x / R.x, d.y / R.y, d.z / R.z)).normalized()
        return head + Vector((d.x * R.x, d.y * R.y, d.z * R.z)) + n * o, n

    def patch(key, az, el0, el1, o, lip, n=32, e=4.0, bulge=None):
        """Raised shell part over az +-az, el0 ... el1, with rounded corners, a rim and a rubber edge."""
        mid, half = (el0 + el1) / 2, (el1 - el0) / 2
        rings, edge = [], []
        for r, off in ((1.0, -0.004), (1.0, o - 0.0015), (0.975, o), (0.70, o), (0.40, o), (0.12, o)):
            ring = []
            for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
                ca, sa = math.cos(a), math.sin(a)
                q = (abs(ca) ** e + abs(sa) ** e) ** (-1 / e)
                x, y = az * r * ca * q, mid + half * r * sa * q
                ring.append(pt(x, y, off + (bulge(x, y) if bulge and off > 0 else 0))[0])
            rings.append(np.array([tuple(p) for p in ring]))
            if off == o - 0.0015:
                edge = ring
        A.add(key, loft_rings(rings, cap_end='fan'))
        A.add('int_rubber', prim_tube([tuple(p) for p in edge + edge[:2]], lip, n=4, cap=False))
    # shell with its edge roll
    rings = [np.array([tuple(pt(a, el)[0]) for a in np.linspace(0, 360, 32, endpoint=False)]) for el in (-54, -46, -36, -24, -12, 0, 12, 24, 36, 48, 60, 72, 82)]
    A.add('int_helmet', loft_rings(rings, cap_start='fan', cap_end='fan'))
    A.add('int_rubber', prim_tube([tuple(pt(a, -52)[0]) for a in np.linspace(0, 360, 33)], 0.0065, n=5, cap=False))
    patch('int_visor', 80, -24, 27, 0.0065, 0.0028)
    patch('int_helmet', 72, 22, 66, 0.0125, 0.0022)
    patch('int_mask', 66, -66, -20, 0.0095, 0.0030, e=3.0, bulge=lambda x, y: 0.024 * math.exp(-(x / 30) ** 2) * math.exp(-((y + 40) / 22) ** 2))
    for k in range(5):                                                      # vents of the guard
        p, n = pt((k - 2) * 7.5, -42, 0.0095 + 0.024 * math.exp(-((k - 2) / 4) ** 2) + 0.0002)
        A.add('int_hole', prim_rbox((0.0035, 0.017, 0.002), tuple(p), r=0.0008, n=1, axes=(n.cross(Z).normalized(), n.cross(n.cross(Z)).normalized(), n)))
    # visor track and its lock knob, the mount of the night-vision goggles
    A.add('int_black', prim_tube([tuple(pt(0, e, 0.0135)[0]) for e in (25, 34, 44, 54, 63)], 0.0055, n=8))
    p, n = pt(0, 36, 0.016)
    F = cplib.frame(p, X, n.cross(X), n)
    A.add('int_knob', cplib.place(cplib.lathe_z([(0.012, -0.004), (0.012, 0.007), (0.010, 0.010), (0, 0.010)], 14), F))
    p, n = pt(0, 58, 0.018)
    A.add('int_part', prim_rbox((0.046, 0.030, 0.010), tuple(p), r=0.003, n=1, axes=(X, n.cross(X), n)))
    for a in (-60, -34, 34, 60):
        for e in (29, 59):
            p, n = pt(a, e, 0.0125)
            A.add('int_bolt', cplib.place(cplib.pan_head(0.0036, 0.002), cplib.frame(p, n.cross(Z).normalized(), n.cross(n.cross(Z)).normalized(), n)))
    for s in (-1, 1):                                                       # ear cups
        F = cplib.frame(head + Vector((s * 0.086, 0.004, -0.046)), Vector((0, -s, 0)), Z, Vector((s, 0, 0)))
        A.add('int_helmet', cplib.place(cplib.lathe_z([(0.050, -0.010), (0.050, 0.018), (0.046, 0.029), (0.036, 0.035), (0, 0.037)], 28), F))
        A.add('int_rubber', cplib.place(prim_torus(0.0500, 0.0036, n=28, m=6, center=(0, 0, 0.012)), F))
        A.add('int_black', cplib.place(cplib.lathe_z([(0.017, 0.033), (0.017, 0.039), (0.014, 0.041), (0, 0.041)], 16), F))
        A.add('int_bolt', cplib.place(cplib.pan_head(0.005, 0.003), F @ Matrix.Translation((0, 0, 0.041))))
    # microphone on the side of the camera, its cable down to the vest
    q = head + Vector((0.112, 0.040, -0.072))
    boom = smooth([q, q + Vector((0.006, 0.048, -0.022)), q + Vector((-0.030, 0.105, -0.034)), q + Vector((-0.072, 0.128, -0.036))], 14)
    A.add('int_black', prim_tube([tuple(p) for p in boom], 0.0034, n=6))
    A.add('int_rubber', prim_sphere(1.0, n=12, m=8, center=tuple(boom[-1]), scale=(0.014, 0.009, 0.010)))
    A.add('int_black', prim_tube([tuple(p) for p in smooth([head + Vector((0.10, -0.040, -0.092)), head + Vector((0.125, -0.060, -0.19)), hip + up * 0.44 + X * 0.14 + fw * 0.10, hip + up * 0.33 + X * 0.13 + fw * 0.165], 14)], 0.0046, n=6))
    # neck in its knitted hood
    A.add('int_gaiter', prim_tube([tuple(hip + up * 0.49 + fw * 0.012), tuple(hip + up * 0.545 + fw * 0.014), tuple(head - Vector((0, 0.004, 0.075)))], [0.064, 0.060, 0.062], n=18, cap=False))


def cyclic(A, C, sx, yb=CYC_Y, floor=0.70):
    """UH-60M cyclic (cockpit_m_06): rubber floor boot, S-shaped gooseneck stick, base block with the trim spring,
    tall textured grip whose head leans forward with the 4-way trim hat, red buttons, trigger and a PNL LTS switch."""
    prof = [(0.0, 0.0), (0.085, 0.0), (0.078, 0.02), (0.06, 0.03), (0.062, 0.045), (0.045, 0.06), (0.047, 0.075), (0.032, 0.09),
            (0.022, 0.10), (0.0, 0.10)]
    A.add('int_rubber', xf(cplib.lathe_z(prof, 18), Matrix.Translation((sx, yb, floor))))
    # stick: straight up from the boot, then the gooseneck that arches aft to the grip between the pilot's knees
    knots = np.array([(0.0, 0.05), (0.012, 0.18), (0.020, 0.31), (0.012, 0.43), (-0.018, 0.515), (-0.070, 0.555), (-0.125, 0.552), (-0.166, 0.545)])
    s_ = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(knots, axis=0).T))])
    path = [Vector((sx, yb + pchip(s_, knots[:, 0], t), floor + pchip(s_, knots[:, 1], t))) for t in np.linspace(0, s_[-1], 22)]
    C.add('int_stick', prim_tube(path, 0.0155, n=12))
    C.add('int_metal', prim_cylinder(0.0205, 0.0205, 0.030, n=14, center=(sx, yb + 0.004, floor + 0.115)))      # clamp above the boot
    C.add('int_rubber', prim_tube([p + X * 0.019 for p in path[2:-2]], 0.0042, n=6))                            # its wiring
    top = path[-1]
    # base block with the trim spring + collar
    C.add('int_stick', prim_rbox((0.045, 0.06, 0.05), tuple(top + Vector((0, 0.005, 0.01))), r=0.01, n=2))
    for k in range(5):
        C.add('int_rubber', prim_torus(0.0105, 0.0024, n=10, m=4, center=tuple(top + Vector((0.026, -0.02, -0.005 + k * 0.007))), axis='Z'))
    base = top + Vector((0, 0.012, 0.035))
    C.add('int_grip', prim_cylinder(0.025, 0.025, 0.028, n=16, center=tuple(base)))
    # PNL LTS switch on the collar (red tip)
    C.add('int_knob', prim_cylinder(0.008, 0.008, 0.03, n=8, axis='X', center=tuple(base + Vector((-0.03, 0.0, 0.014)))))
    C.add('int_red', prim_sphere(0.0065, n=8, m=5, center=tuple(base + Vector((-0.036, 0.0, 0.014)))))
    # grip body: rings up the grip axis (leaning 12 deg forward), widest at the palm, finger ridges in front
    ga = math.radians(12)
    gu = Vector((0, math.sin(ga), math.cos(ga)))
    gf = X.cross(gu).normalized()
    if gf.y < 0:
        gf = -gf
    g0 = base + Vector((0, 0, 0.028))
    rings = []
    # a round grip where the glove closes (the kit's hand fits 22 ... 26 mm), a rest for the little finger below it
    for h, r in ((0.0, 0.0225), (0.004, 0.0270), (0.012, 0.0275), (0.022, 0.0232), (0.060, 0.0238), (0.100, 0.0232), (0.118, 0.0226)):
        c = g0 + gu * h
        rings.append(np.array([tuple(c + X * (r * math.cos(a)) + gf * (r * math.sin(a))) for a in np.linspace(0, 2 * math.pi, 20, endpoint=False)]))
    # the head grows out of it; its top is a slanted face toward the pilot that carries the trim hat and the buttons
    def face(h, fwd, tilt, rx, ry, e=2.8):
        t = math.radians(tilt)
        v, n = gf * math.cos(t) + gu * math.sin(t), gu * math.cos(t) - gf * math.sin(t)
        c = g0 + gu * h + gf * fwd
        ring = []
        for a in np.linspace(0, 2 * math.pi, 20, endpoint=False):
            ca, sa = math.cos(a), math.sin(a)
            q = (abs(ca) ** e + abs(sa) ** e) ** (-1 / e)
            ring.append(tuple(c + X * (rx * ca * q) + v * (ry * sa * q)))
        return c, v, n, np.array(ring)
    for k in ((0.134, 0.001, 10, 0.0235, 0.0255, 2.2), (0.153, 0.004, 21, 0.0262, 0.0300, 2.5), (0.172, 0.007, 31, 0.0268, 0.0315), (0.181, 0.008, 34, 0.0255, 0.0300), (0.184, 0.008, 34, 0.0225, 0.0270)):
        c, v, n, ring = face(*k)
        rings.append(ring)
    C.add('int_grip', loft_rings(rings, cap_start='fan', cap_end='ngon'))
    on = lambda a, b: cplib.frame(c + X * a + v * b - n * 0.0006, X, v, n)
    C.add('int_part', cplib.place(cplib.lathe_z([(0.0118, 0), (0.0118, 0.0030), (0.0095, 0.0042), (0, 0.0042)], 16), on(0, 0.0095)))
    C.add('int_knob', cplib.place(cplib.lathe_z([(0.0042, 0.003), (0.0046, 0.0085), (0.0092, 0.0100), (0.0098, 0.0125), (0.0070, 0.0140), (0.0022, 0.0132), (0, 0.0132)], 14), on(0, 0.0095)))
    for a, b, key in ((-0.0125, -0.0125, 'int_red'), (0.0125, -0.0125, 'int_button')):
        C.add('int_part', cplib.place(cplib.lathe_z([(0.0066, 0), (0.0066, 0.0028), (0.0050, 0.0034), (0.0046, 0.0020)], 14), on(a, b)))
        C.add(key, cplib.place(cplib.lathe_z([(0.0044, 0), (0.0044, 0.0050), (0.0034, 0.0060), (0, 0.0062)], 12), on(a, b)))
    C.add('int_switch', cplib.place(cplib.toggle(True, 0.006, 6), on(0, -0.0165)))
    side, vs, ns, _ = face(0.160, 0.005, 24, 1, 1)               # two buttons for the thumb on the left cheek
    for b in (-0.009, 0.009):
        F = cplib.frame(side - X * 0.0245 + vs * b, vs, ns, -X)
        C.add('int_button', cplib.place(cplib.lathe_z([(0.0058, 0), (0.0058, 0.0030), (0.0042, 0.0034), (0.0040, 0.0052), (0, 0.0058)], 12), F))
    # trigger under the brow of the head
    C.add('int_knob', prim_rbox((0.013, 0.030, 0.016), tuple(g0 + gu * 0.121 + gf * 0.026), r=0.004, n=2, axes=(X, gu, gf)))


def collective(A, C, sx, floor=0.70, y_piv=COL_PIV[0], z_piv=COL_PIV[1]):
    """Collective lever left of the seat: housing, lever tube pivoting aft, friction knob, switch box head."""
    cx = sx - COL_X
    # lever housing along the seat side
    A.add('int_frame', rb((0.056, 0.40, 0.24), (cx, y_piv + 0.10, floor + 0.12), r=0.015))
    A.add('int_rubber', rb((0.040, 0.13, 0.05), (cx, y_piv + 0.03, floor + 0.245), r=0.015))
    # lever: from the pivot forward and slightly up
    p0 = Vector((cx, y_piv, z_piv))
    p1 = p0 + COL_WAY
    C.add('int_track', prim_tube([p0, p0.lerp(p1, 0.5), p1], [0.018, 0.017, 0.016], n=14))
    # friction adjuster collar and knob
    fc = p0.lerp(p1, 0.35)
    C.add('int_metal', prim_tube([fc - (p1 - p0).normalized() * 0.015, fc + (p1 - p0).normalized() * 0.015], 0.024, n=14))
    C.add('int_knob', prim_rbox((0.03, 0.02, 0.02), tuple(fc + Vector((0.03, 0, 0))), r=0.006, n=2))
    # twist grip section (throttle-like, idle / fly detent on older types; on the M it is a rubber grip)
    d = (p1 - p0).normalized()
    g0 = p1 - d * 0.02
    g1 = p1 + d * 0.13
    C.add('int_grip', prim_tube([g0, g0.lerp(g1, 0.5), g1], [0.024, 0.026, 0.024], n=14))
    # switch box head: a rounded block angled up with switches on top and the inboard side
    sb = g1 + d * 0.040 + Vector((0, 0, 0.012))
    C.add('int_grip', prim_tube([g1 - d * 0.004, g1 + d * 0.016, sb], [0.0235, 0.0250, 0.0275], n=16))      # its neck
    C.add('int_metal', prim_tube([g1 - d * 0.003, g1 + d * 0.003], 0.0256, n=16))
    up = Vector((0, -0.35, 1)).normalized()
    fw = X.cross(up).normalized()
    if fw.y < 0:
        fw = -fw
    C.add('int_grip', rb((0.055, 0.075, 0.07), sb, r=0.012, axes=(X, up, fw)))
    top = sb + up * 0.037
    for k, (dx, dy) in enumerate(((-0.014, 0.018), (0.014, 0.018), (-0.014, -0.01), (0.014, -0.01), (0.0, -0.028))):
        p = top + X * dx + fw * dy
        vf = cplib.toggle(True, bat=0.011) if k < 4 else cplib.pushbutton(0.012, 0.01, 0.005)
        C.add('int_switch' if k < 4 else 'int_button', cplib.place(vf, cplib.frame(p, X, fw, up)))
    # searchlight control 4-way switch on the front face + landing light switch on the side
    C.add('int_knob', prim_cylinder(0.007, 0.007, 0.008, n=10, axis='Y', center=tuple(sb + fw * 0.04)))
    C.add('int_switch', cplib.place(cplib.toggle(True, 0.01), cplib.frame(sb + X * 0.029, Vector((0, 1, 0)), up, X)))


def pedals(A, C, sx, floor=0.70, y=PED_Y):
    """Anti-torque pedals: adjustment beam across the floor, pedal arms and ribbed pedal pads."""
    A.add('int_frame', rb((0.40, 0.06, 0.06), (sx, y + 0.12, floor + 0.05), r=0.012))
    A.add('int_tube', prim_cylinder(0.013, 0.013, 0.44, n=14, axis='X', center=(sx - 0.22, y + 0.12, floor + 0.092)))
    for o in (-0.205, 0.0, 0.205):
        A.add('int_frame', rb((0.022, 0.050, 0.085), (sx + o, y + 0.12, floor + 0.070), r=0.006))
    for ps in (-1, 1):
        px = sx + ps * 0.125
        piv = Vector((px, y + 0.10, floor + 0.09))
        pad = Vector((px, y - 0.02, floor + 0.23))
        c = C[0 if ps < 0 else 1]
        c.add('int_metal', prim_tube([piv, pad + Vector((0, 0.03, -0.02))], 0.011, n=8))
        pu = PED_UP
        pn = X.cross(pu).normalized()
        if pn.y > 0:
            pn = -pn
        # an open cast frame around the tread, as in the photographs
        c.add('int_pedal', rb((0.090, 0.150, 0.010), pad - pu * 0.012, r=0.004, axes=(X, pu, -pn)))
        for o in (-0.053, 0.053):
            c.add('int_black', prim_tube([tuple(pad + X * o - pu * 0.105 - pn * 0.004), tuple(pad + X * o + pu * 0.085 - pn * 0.004), tuple(pad + X * o * 0.80 + pu * 0.108 - pn * 0.004)], 0.0070, n=8))
        for o, t in ((-0.105, 1.0), (0.108, 0.80)):
            c.add('int_black', prim_tube([tuple(pad - X * 0.053 * t + pu * o - pn * 0.004), tuple(pad + X * 0.053 * t + pu * o - pn * 0.004)], 0.0070, n=8))
        c.add('int_tube', prim_cylinder(0.0085, 0.0085, 0.126, n=12, axis='X', center=tuple(pad - X * 0.063 - pu * 0.122 + pn * -0.004)))
        for k in range(5):
            c.add('int_rubber', rb((0.086, 0.008, 0.006), pad + pu * (-0.08 + k * 0.04) - pn * 0.011, r=0.002, n=1, axes=(X, pu, -pn)))
        # heel slide
        A.add('int_frame', rb((0.11, 0.10, 0.012), (px, y - 0.20, floor + 0.012), r=0.004))
