"""737-800 landing gear: main gear retracting inboard (wheels exposed in the belly), nose gear retracting forward
with two doors, wheel wells cut into the fuselage."""
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import shape as S
import mk
from mk import MeshData

TB = S.to_b


def G(x, y, z):
    return TB(x, y, z)


def tire_md(center_g, r, w, hub_r, outer_sign, n=40, mats=(0, 1), cap_r=0.0, holes=10):
    """Tyre, wheel and brake stack around a lateral axle (ground frame centre). outer_sign: +1 the outer face looks to +Y.
    cap_r: hub cap radius (share of hub_r); holes: cooling holes round the wheel disc (they show the wheel turning)."""
    n = S.qn(n, 12)
    c = G(*center_g)
    ax = np.array([1.0, 0, 0])   # blender x = ground Y (lateral)
    hw = w / 2
    prof = [(hub_r * 0.98, -hw * 0.80), (hub_r * 1.08, -hw * 0.97), (r * 0.72, -hw), (r * 0.88, -hw * 0.93),
            (r * 0.965, -hw * 0.75), (r * 0.995, -hw * 0.45), (r, -hw * 0.15), (r, hw * 0.15), (r * 0.995, hw * 0.45),
            (r * 0.965, hw * 0.75), (r * 0.88, hw * 0.93), (r * 0.72, hw), (hub_r * 1.08, hw * 0.97), (hub_r * 0.98, hw * 0.80)]
    md = mk.lathe(prof, n=n, origin=c, axis=ax, ref=(0, 0, 1), mat=mats[0])
    s = outer_sign
    k = max(cap_r, 0.30)
    hub = [(0.0, s * hw * 0.90), (hub_r * k * 0.7, s * hw * 0.89), (hub_r * k, s * hw * 0.82), (hub_r * (k + 0.02), s * hw * 0.62),
           (hub_r * 0.84, s * hw * 0.56), (hub_r * 0.90, s * hw * 0.80), (hub_r * 1.04, s * hw * 0.92), (hub_r * 1.05, s * hw * 0.84),
           (hub_r * 0.98, s * hw * 0.78), (hub_r * 0.98, -s * hw * 0.74), (hub_r * 0.90, -s * hw * 0.76), (hub_r * 0.86, -s * hw * 0.50),
           (hub_r * 0.30, -s * hw * 0.46), (0.0, -s * hw * 0.46)]
    if cap_r > 0.7:
        hub[3:6] = [(hub_r * 0.86, s * hw * 0.74), (hub_r * 0.88, s * hw * 0.74), (hub_r * 0.92, s * hw * 0.80)]
    h = mk.lathe(hub, n=n, origin=c, axis=ax, ref=(0, 0, 1), mat=mats[1])
    mk.orient_outward(h, center=c)
    md.merge(h)
    if S.Q > 0.6 and holes:
        rr = hub_r * ((k + 0.02 + 0.84) / 2)
        for f, x in (((1, s * hw * 0.60), (-1, -s * hw * 0.50)) if cap_r <= 0.7 else ((-1, -s * hw * 0.50),)):
            for q in range(holes):
                a = 2 * math.pi * q / holes
                o = c + np.array([x, rr * math.sin(a), rr * math.cos(a)])
                md.merge(mk.lathe([(0.0, 0.006 * f * s), (hub_r * 0.13, 0.006 * f * s), (hub_r * 0.13, -0.01 * f * s)], n=8, origin=o, axis=ax,
                                  ref=(0, 0, 1), mat=mats[0]))
        # brake stack in the open side of the wheel, with the pressure-plate ring (same dark material: one draw)
        b = mk.lathe([(hub_r * 0.40, -s * hw * 0.95), (hub_r * 0.80, -s * hw * 0.95), (hub_r * 0.80, -s * hw * 0.48), (hub_r * 0.40, -s * hw * 0.48)],
                     n=n, origin=c, axis=ax, ref=(0, 0, 1), mat=mats[0])
        mk.orient_outward(b, center=c)
        md.merge(b)
    return md


def plate(md, pts, normal, th, mat=0):
    """Flat link: polygon of ground-frame points, thickness th along `normal` (ground frame)."""
    P = np.array([G(*p) for p in pts])
    nb = G(*normal) - G(0, 0, 0)
    nb = nb / np.linalg.norm(nb) * th / 2
    m = len(P)
    f = [list(range(m)), list(range(m, 2 * m))[::-1]] + [[k, m + k, m + (k + 1) % m, (k + 1) % m] for k in range(m)]
    q = MeshData()
    q.add(np.vstack([P + nb, P - nb]), f, None, mat=mat, flat=True)
    mk.orient_outward(q)
    md.merge(q)


def torque_link(md, root, apex, half_root, half_apex, mat=0):
    """Scissor link: two arms from (root +- half_root) to (apex +- half_apex) with a cross bar and the apex pin."""
    root, apex = np.asarray(root, float), np.asarray(apex, float)
    Yv = np.array([0, 1.0, 0])
    for s in (-1, 1):
        mk.tube(G(*(root + Yv * s * half_root)), G(*(apex + Yv * s * half_apex)), 0.024, 0.017, n=8, mat=mat, md=md)
    mid = root + (apex - root) * 0.45
    hm = half_root + (half_apex - half_root) * 0.45
    mk.tube(G(*(mid - Yv * hm)), G(*(mid + Yv * hm)), 0.014, n=6, mat=mat, md=md)
    mk.tube(G(*(root - Yv * (half_root + 0.02))), G(*(root + Yv * (half_root + 0.02))), 0.026, n=8, mat=mat, md=md)
    mk.tube(G(*(apex - Yv * (half_apex + 0.02))), G(*(apex + Yv * (half_apex + 0.02))), 0.020, n=8, mat=mat, md=md)


NG_BAY = (2.40, 4.20)       # nose bay and its two doors (photograph: 2.46 to 4.17)
# side strut of the main gear: leg end, fuselage end (|Y|, Z) and the lower link's share of the length. Two links folding
# upwards; with these numbers the elbow stays below the wing's upper skin at every angle (rig: strutFold in model.js)
MG_STRUT_A = (2.86, 1.60)
MG_STRUT_F = (1.62, 2.15)
MG_STRUT_E = 0.64
# The slot between the round opening and the trunnion: (|Y|, X of its front edge, X of its rear edge)
MG_SLOT = ((1.30, S.MG_X - 0.27, S.MG_X + 0.25), (2.97, S.MG_X - 0.34, S.MG_X + 0.25))
MG_WELL_R = 0.60


def slot_x(y):
    (y0, a0, b0), (y1, a1, b1) = MG_SLOT
    t = (y - y0) / (y1 - y0)
    return a0 + (a1 - a0) * t, b0 + (b1 - b0) * t


def main_opening(side):
    """Plan (X, Y) of the hole for one main leg: the round part and the slot, as one outline; the round part comes first."""
    n = S.qn(40, 16)
    c = np.array([S.MG_X, S.MG_WELL_Y])
    dy = math.sqrt(MG_WELL_R ** 2 - 0.26 ** 2)
    xa, xb = slot_x(c[1] + dy)
    a0 = math.acos((xb - c[0]) / MG_WELL_R)                       # rear lip of the slot, on the circle
    a1 = math.pi - math.acos((c[0] - xa) / MG_WELL_R)             # front lip
    ang = np.linspace(a0, a1 - 2 * math.pi, n)
    ring = c + MG_WELL_R * np.stack([np.cos(ang), np.sin(ang)], 1)
    y1 = MG_SLOT[1][0]
    xa, xb = slot_x(y1)
    out = np.vstack([ring, [(xa, y1), (xb, y1)]])
    out[:, 1] *= side
    return out, n


def slot_patch(bm, poly, zmax, nz, keep=None):
    """Cut the plan outline `poly` into the downward faces of `bm`; returns the removed faces as (vertices, uvs) lists."""
    from exterior import _poly_inside
    bm.normal_update()
    lo, hi = poly.min(0) - 0.3, poly.max(0) + 0.3
    def plan(f):
        X, Y, Z = S.from_b(np.array(f.calc_center_median()))
        return np.array([X, Y]), Z
    region = set()
    for f in bm.faces:
        q, z = plan(f)
        if lo[0] < q[0] < hi[0] and lo[1] < q[1] < hi[1] and f.normal.z < nz and z < zmax:
            region.add(f)
    n = len(poly)
    for k in range(n):
        a, b = poly[k], poly[(k + 1) % n]
        A3 = TB(a[0], a[1], 0.0); B3 = TB(b[0], b[1], 0.0)
        no = np.cross(B3 - A3, np.array([0, 0, 1.0]))
        no /= np.linalg.norm(no)
        mid, half = (a + b) / 2, np.linalg.norm(b - a) / 2
        d = (b - a) / (2 * half)
        def near(f):
            r = plan(f)[0] - mid
            size = max((v.co - f.verts[0].co).length for v in f.verts)
            return abs(r @ d) < half + size and abs(r[0] * d[1] - r[1] * d[0]) < size
        faces = [f for f in region if f.is_valid and near(f)]
        if not faces:
            continue
        geom = set()
        for f in faces:
            geom.add(f); geom.update(f.edges); geom.update(f.verts)
        res = bmesh.ops.bisect_plane(bm, geom=list(geom), plane_co=Vector(A3), plane_no=Vector(no))
        region = {f for f in region if f.is_valid}
        for g_ in res['geom_cut']:
            if isinstance(g_, bmesh.types.BMVert):
                region.update(f for f in g_.link_faces if f.normal.z < nz)
    inside = [f for f in region if f.is_valid and plan(f)[1] < zmax and _poly_inside(plan(f)[0], poly)]
    uvl = bm.loops.layers.uv.active
    out = [([np.array(l.vert.co) for l in f.loops], [tuple(l[uvl].uv) for l in f.loops]) for f in inside]
    bmesh.ops.delete(bm, geom=inside, context='FACES')
    return out


def door_from_patch(faces, side, thick=0.024, shrink=0.006):
    """A gear door made of the skin that was cut out of its opening (so it closes flush), as it stands with the gear down."""
    vid, V, F, UV = {}, [], [], []
    for vs, uv in faces:
        ids = []
        for p in vs:
            k = tuple(np.round(p, 4))
            if k not in vid:
                vid[k] = len(V); V.append(np.array(p))
            ids.append(vid[k])
        if len(set(ids)) > 2:
            F.append(ids); UV.append(uv)
    V = np.array(V)
    edge = {}
    for f, uv in zip(F, UV):
        for k in range(len(f)):
            e = (f[k], f[(k + 1) % len(f)])
            if (e[1], e[0]) in edge:
                del edge[(e[1], e[0])]
            else:
                edge[e] = (uv[k], uv[(k + 1) % len(f)])
    # vertex normals, then the gap to the frame
    N = np.zeros_like(V)
    for f in F:
        n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
        for i in f:
            N[i] += n
    N /= np.maximum(1e-9, np.linalg.norm(N, axis=1))[:, None]
    off = np.zeros_like(V)
    for (a, b) in edge:
        o = np.cross(V[b] - V[a], N[a]); o /= max(1e-9, np.linalg.norm(o))
        off[a] += o; off[b] += o
    l = np.linalg.norm(off, axis=1)
    V = V - off / np.maximum(1e-9, l)[:, None] * shrink * (l > 0)[:, None]
    # stowed -> down: turn about the trunnion
    T = TB(S.MG_X, side * S.MG_Y, S.MG_TRUNNION_Z)
    a = math.radians(S.MG_FOLD) * side
    c, s = math.cos(a), math.sin(a)
    def down(P):
        q = P - T
        return T + np.stack([q[:, 0] * c - q[:, 2] * s, q[:, 1], q[:, 0] * s + q[:, 2] * c], 1)
    md = MeshData()
    m = len(V)
    md.v = np.vstack([down(V), down(V - N * thick)])
    for f, uv in zip(F, UV):
        md.f.append(list(f)); md.uv.extend(uv); md.mi.append(0); md.sharp.append(False)
        md.f.append([i + m for i in reversed(f)]); md.uv.extend(list(reversed(uv))); md.mi.append(0); md.sharp.append(False)
    for (a_, b_), (ua, ub) in edge.items():
        md.f.append([b_, a_, a_ + m, b_ + m]); md.uv.extend([ub, ua, ua, ub]); md.mi.append(0); md.sharp.append(True)
    return md


def slot_half(faces, cond):
    return [f for f in faces if cond(S.from_b(np.mean(f[0], 0)))]


def build_gear(mats, fus_obj):
    created = []
    fine = S.Q > 0.6
    # ------------------------------------------------------------ MAIN GEAR
    for side, sfx in ((1, 'R'), (-1, 'L')):
        Y = side * S.MG_Y
        X = S.MG_X
        ZT = S.MG_TRUNNION_Z
        T = (X, Y, ZT)
        axis = np.array([0, 1.0, 0]) * side     # positive rotation = retract inboard
        M = mk.hinge_matrix(G(*T), axis, (0, 0, 1))
        leg = MeshData()
        prof = [(0.0, 0.0), (0.118, 0.0), (0.128, 0.03), (0.128, 0.13), (0.108, 0.16), (0.104, 0.50), (0.112, 0.54), (0.112, 0.74),
                (0.104, 0.78), (0.106, 1.20), (0.128, 1.32), (0.128, 1.54), (0.0, 1.56)]
        cyl = mk.lathe(prof, n=S.qn(24, 10), origin=G(X, Y, 0.95), axis=(0, 0, 1), ref=(1, 0, 0), mat=0)   # outer cylinder, gland nut below
        mk.orient_outward(cyl)
        leg.merge(cyl)
        mk.tube(G(X - 0.33, Y, ZT), G(X + 0.24, Y, ZT), 0.075, n=16, mat=0, md=leg)                 # trunnion
        # forward and aft braces up to the trunnion ends
        mk.tube(G(X - 0.04, Y, 1.62), G(X - 0.28, Y, ZT - 0.02), 0.040, 0.050, n=10, mat=0, md=leg)
        mk.tube(G(X + 0.04, Y, 1.62), G(X + 0.20, Y, ZT - 0.02), 0.038, 0.046, n=10, mat=0, md=leg)
        # lug of the side strut
        mk.box(G(X, Y - side * 0.10, MG_STRUT_A[1]), (0.12, 0.14, 0.13), mat=0, md=leg)
        for z, dx in ((2.05, 0.10), (1.66, 0.09)):                # rods of the strut door
            mk.tube(G(X - dx, Y + side * 0.06, z), G(X - dx, Y + side * (0.165 if z > 2 else 0.115), z), 0.014, n=6, mat=0, md=leg)
            mk.tube(G(X + dx, Y + side * 0.06, z), G(X + dx, Y + side * (0.165 if z > 2 else 0.115), z), 0.014, n=6, mat=0, md=leg)
        torque_link(leg, (X + 0.125, Y, 1.02), (X + 0.355, Y, 0.775), 0.085, 0.026)
        if fine:
            # hydraulic lines down the front, clipped to the cylinder; the hoses to the brakes hang on the axle
            for dy, r_ in ((0.055, 0.011), (-0.045, 0.011), (0.005, 0.008)):
                mk.tube(G(X - 0.122, Y + side * dy, 2.30), G(X - 0.128, Y + side * dy, 0.98), r_, n=6, mat=1, md=leg)
            for z in (2.05, 1.66, 1.36, 1.04):
                mk.box(G(X - 0.122, Y, z), (0.15, 0.035, 0.03), mat=0, md=leg)
            for dy in (-0.10, 0.10):
                for z in (1.20, 1.78):
                    mk.box(G(X, Y + side * dy, z), (0.05, 0.07, 0.05), mat=0, md=leg)
        lego = mk.obj(f'gear_main_{sfx}', leg, [mats['gear'], mats['chrome']], matrix=M, sharp_angle=45)
        created.append(lego)
        # side strut: lower link on the leg, upper link on the wing-root frame
        A = np.array([X, side * MG_STRUT_A[0], MG_STRUT_A[1]])
        F = np.array([X, side * MG_STRUT_F[0], MG_STRUT_F[1]])
        E = A + (F - A) * MG_STRUT_E
        low = MeshData()
        for dx in (-0.055, 0.055):
            mk.tube(G(*(A + (dx, 0, 0))), G(*(E + (dx * 0.6, 0, 0))), 0.030, 0.026, n=8, mat=0, md=low)
        mk.tube(G(*(A - (0.09, 0, 0))), G(*(A + (0.09, 0, 0))), 0.040, n=10, mat=0, md=low)
        mk.tube(G(*(E - (0.075, 0, 0))), G(*(E + (0.075, 0, 0))), 0.036, n=10, mat=0, md=low)
        created.append(mk.obj(f'gear_main_{sfx}_brace', low, [mats['gear']], matrix=mk.hinge_matrix(G(*A), axis, (0, 0, 1)), parent=lego, sharp_angle=45))
        up = MeshData()
        mk.tube(G(*E), G(*F), 0.040, 0.046, n=12, mat=0, md=up)
        mk.tube(G(*(F - (0.16, 0, 0))), G(*(F + (0.16, 0, 0))), 0.042, n=10, mat=0, md=up)
        created.append(mk.obj(f'gear_main_{sfx}_brace_up', up, [mats['gear']], matrix=mk.hinge_matrix(G(*F), axis, (0, 0, 1)), sharp_angle=45))
        # piston + axle + brakes + lower torque link (compresses along the leg)
        pis = MeshData()
        zA = S.MG_STATIC_R
        mk.tube(G(X, Y, 1.30), G(X, Y, zA + 0.10), 0.078, n=S.qn(20, 10), mat=1, md=pis)
        hs = mk.lathe([(0.0, -0.105), (0.085, -0.10), (0.115, -0.06), (0.115, 0.05), (0.090, 0.11), (0.0, 0.13)], n=S.qn(18, 8), origin=G(X, Y, zA + 0.02),
                      axis=(0, 0, 1), ref=(1, 0, 0), mat=0)
        mk.orient_outward(hs)
        pis.merge(hs)
        mk.tube(G(X, Y - 0.60, zA), G(X, Y + 0.60, zA), 0.058, n=14, mat=0, md=pis)    # axle
        torque_link(pis, (X + 0.105, Y, zA + 0.03), (X + 0.355, Y, 0.775), 0.075, 0.050)
        if fine:
            for dy in (-S.MG_WHEEL_DY, S.MG_WHEEL_DY):
                sg = np.sign(dy)
                yb = Y + dy - sg * 0.225            # brake housing with its pistons, towards the leg
                h = mk.lathe([(0.06, -0.035), (0.205, -0.035), (0.215, 0.0), (0.205, 0.03), (0.06, 0.035)], n=20, origin=G(X, yb, zA), axis=(1.0, 0, 0),
                             ref=(0, 0, 1), mat=0)
                mk.orient_outward(h)
                pis.merge(h)
                for q in range(6):
                    a = 2 * math.pi * (q + 0.5) / 6
                    px, pz = X + 0.15 * math.sin(a), zA + 0.15 * math.cos(a)
                    mk.tube(G(px, yb, pz), G(px, yb - sg * 0.055, pz), 0.030, 0.027, n=8, mat=0, md=pis)
                # brake hose: from the cylinder's foot, bowed forward, to the housing
                pts = [np.array((X - 0.09, Y + sg * 0.03, zA + 0.42)), np.array((X - 0.17, Y + sg * 0.06, zA + 0.30)),
                       np.array((X - 0.19, Y + sg * 0.12, zA + 0.17)), np.array((X - 0.13, Y + sg * 0.17, zA + 0.10))]
                for a, b in zip(pts[:-1], pts[1:]):
                    mk.tube(G(*a), G(*b), 0.012, n=6, mat=1, md=pis)
        Mp = mk.hinge_matrix(G(X, Y, zA), axis, (0, 0, 1))
        piso = mk.obj(f'gear_main_{sfx}_piston', pis, [mats['gear'], mats['chrome']], matrix=Mp, parent=lego, sharp_angle=45)
        created.append(piso)
        for k, dy in ((1, S.MG_WHEEL_DY), (2, -S.MG_WHEEL_DY)):
            cen = (X, Y + side * dy, zA)
            outer = side * (1 if k == 1 else -1)
            tm = tire_md(cen, S.MG_TIRE_R, S.MG_TIRE_W, 0.275, outer, n=48, cap_r=0.82 if k == 1 else 0.34)
            Mw = np.eye(4); Mw[:3, 3] = G(*cen)
            created.append(mk.obj(f'wheel_main_{sfx}_{k}', tm, [mats['tire'], mats['hub']], matrix=Mw, parent=piso,
                                  sharp_angle=50))
        mk.empty(f'contact_main_{sfx}', G(X, Y, 0.0))
    # ------------------------------------------------------------ NOSE GEAR
    X = S.NG_X
    T = (X, 0.0, S.NG_TRUNNION_Z)
    M = mk.hinge_matrix(G(*T), (1.0, 0, 0), (0, 0, 1))
    leg = MeshData()
    cyl = mk.lathe([(0.0, 0.0), (0.082, 0.0), (0.088, 0.02), (0.088, 0.09), (0.074, 0.11), (0.074, 0.20), (0.108, 0.21), (0.108, 0.33), (0.078, 0.35),
                    (0.080, 0.70), (0.092, 0.78), (0.0, 0.88)], n=S.qn(22, 10), origin=G(X, 0, 0.90), axis=(0, 0, 1), ref=(1, 0, 0), mat=0)
    mk.orient_outward(cyl)
    leg.merge(cyl)
    mk.tube(G(X, -0.26, S.NG_TRUNNION_Z), G(X, 0.26, S.NG_TRUNNION_Z), 0.06, n=14, mat=0, md=leg)
    for s in (-1, 1):
        mk.tube(G(X, s * 0.05, 1.42), G(X, s * 0.22, S.NG_TRUNNION_Z - 0.02), 0.030, n=8, mat=0, md=leg)          # yoke arms
        mk.tube(G(X + 0.02, s * 0.105, 1.20), G(X + 0.22, s * 0.105, 1.16), 0.032, n=10, mat=0, md=leg)           # steering actuators
        mk.tube(G(X + 0.02, s * 0.105, 1.20), G(X - 0.09, s * 0.105, 1.22), 0.016, n=8, mat=1, md=leg)
    torque_link(leg, (X + 0.095, 0, 0.95), (X + 0.27, 0, 0.72), 0.060, 0.022)
    if fine:
        mk.tube(G(X - 0.085, 0.03, 1.66), G(X - 0.092, 0.03, 0.95), 0.009, n=6, mat=1, md=leg)
        mk.tube(G(X - 0.085, -0.03, 1.66), G(X - 0.092, -0.03, 0.95), 0.009, n=6, mat=1, md=leg)
    # taxi light on the front of the strut: a round lamp on a bracket
    mk.box(G(X - 0.10, 0, 1.35), (0.05, 0.08, 0.05), mat=0, md=leg)
    lamp = mk.lathe([(0.0, -0.065), (0.045, -0.055), (0.068, -0.01), (0.072, 0.0), (0.066, 0.004)], n=16, origin=G(X - 0.175, 0, 1.35), axis=(0, 1, 0), mat=0)
    mk.orient_outward(lamp)
    leg.merge(lamp)
    leg.merge(mk.lathe([(0.0, 0.006), (0.035, 0.005), (0.066, 0.001)], n=16, origin=G(X - 0.175, 0, 1.35), axis=(0, 1, 0), mat=2))
    lego = mk.obj('gear_nose', leg, [mats['gear'], mats['chrome'], mats['lens_clear']], matrix=M, sharp_angle=45)
    created.append(lego)
    mk.empty('light_taxi', G(X - 0.20, 0, 1.35), parent=lego)
    # drag brace (folds)
    B0 = (X, 0, 1.30)
    B1 = (X - 0.80, 0, 1.78)
    brace = MeshData()
    for s in (-1, 1):
        mk.tube(G(X, s * 0.10, 1.30), G(X - 0.80, s * 0.17, 1.78), 0.030, 0.034, n=10, mat=0, md=brace)
    mk.tube(G(X - 0.40, -0.135, 1.54), G(X - 0.40, 0.135, 1.54), 0.030, n=8, mat=0, md=brace)
    mk.tube(G(X, -0.12, 1.30), G(X, 0.12, 1.30), 0.034, n=8, mat=0, md=brace)
    Mb = mk.hinge_matrix(G(*B0), (1.0, 0, 0), (0, 0, 1))
    created.append(mk.obj('gear_nose_brace', brace, [mats['gear']], matrix=Mb, parent=lego, sharp_angle=45))
    pis = MeshData()
    zA = S.NG_STATIC_R
    mk.tube(G(X, 0, 1.10), G(X, 0, zA + 0.06), 0.058, n=S.qn(18, 8), mat=1, md=pis)
    hs = mk.lathe([(0.0, -0.075), (0.06, -0.07), (0.078, -0.03), (0.078, 0.06), (0.064, 0.10), (0.0, 0.11)], n=S.qn(16, 8), origin=G(X, 0, zA + 0.01), axis=(0, 0, 1),
                  ref=(1, 0, 0), mat=0)
    mk.orient_outward(hs)
    pis.merge(hs)
    mk.tube(G(X, -0.31, zA), G(X, 0.31, zA), 0.036, n=12, mat=0, md=pis)
    torque_link(pis, (X + 0.075, 0, zA + 0.04), (X + 0.27, 0, 0.72), 0.052, 0.042)
    Mp = mk.hinge_matrix(G(X, 0, zA), (1.0, 0, 0), (0, 0, 1))
    piso = mk.obj('gear_nose_piston', pis, [mats['gear'], mats['chrome']], matrix=Mp, parent=lego, sharp_angle=45)
    created.append(piso)
    for sfx, dy in (('R', S.NG_WHEEL_DY), ('L', -S.NG_WHEEL_DY)):
        cen = (X, dy, zA)
        tm = tire_md(cen, S.NG_TIRE_R, S.NG_TIRE_W, 0.165, 1 if dy > 0 else -1, n=36, cap_r=0.36, holes=12)
        Mw = np.eye(4); Mw[:3, 3] = G(*cen)
        created.append(mk.obj(f'wheel_nose_{sfx}', tm, [mats['tire'], mats['hub']], matrix=Mw, parent=piso, sharp_angle=50))
    mk.empty('contact_nose', G(X, 0, 0.0))
    # ------------------------------------------------------------ nose doors (hinged at the outer edges)
    x0, x1 = NG_BAY
    half_w = 0.36
    for sfx, side in (('R', 1), ('L', -1)):
        rows = []
        uvr = []
        for xx in np.linspace(x0, x1, 12):
            # theta range at this station from the belly centre to |Y| = half_w
            th = np.linspace(math.pi, math.pi / 2 if side > 0 else 3 * math.pi / 2, 400)
            yy, zz = S.fus_point(np.full_like(th, xx), th)
            j = np.argmin(np.abs(np.abs(yy) - half_w))
            ths = np.linspace(math.pi, th[j], 6)
            yy, zz = S.fus_point(np.full_like(ths, xx), ths)
            rows.append(TB(np.full_like(ths, xx), yy, zz - 0.004))
            uvr.append(np.stack(S.fus_uv(np.full_like(ths, xx), ths), -1))
        P = np.array(rows)
        UV = np.array(uvr)
        UV[..., 1] = np.where(UV[..., 1] < 0.02, 1.0 if side > 0 else 0.0, UV[..., 1]) if side > 0 else UV[..., 1]
        dm = mk.grid(P, UV, wrap=False)
        inner = dm.copy(); inner.translate(np.array([0, 0, 0.025])); inner.flip()
        dm.merge(inner)
        mk.orient_outward(dm, center=TB(3.4, 0, 2.2))
        hp0 = TB(x0, side * half_w, float(S.fus_point(x0, S.fus_theta_at(x0, side, 1.5))[1]))
        # hinge axis along the outer edge; positive rotation = open (inner edge swings down)
        axis = np.array([0, -1.0, 0]) if side > 0 else np.array([0, 1.0, 0])
        edge = P[:, -1]
        o = edge[0]
        Md = mk.hinge_matrix(o, axis, (0, 0, 1))
        created.append(mk.obj(f'gear_door_nose_{sfx}', dm, [mats['fuselage']], matrix=Md, smooth=True))
    return created


def half_width(X, z):
    """Half width of the fuselage at station X, height z."""
    th = np.linspace(0, math.pi, 361)
    y, h = S.fus_point(np.full_like(th, X), th)
    return float(np.interp(-z, -h, y))


def cut_wells(bm, uncut_obj):
    """Cut the nose and main wheel wells into the fuselage skin (bmesh); returns the cavity MeshData."""
    import exterior
    if S.Q < 1:     # the tall faces of the stand-in reach from the belly to the windows: split them above the openings
        bmesh.ops.bisect_plane(bm, geom=list(bm.faces) + list(bm.edges) + list(bm.verts), plane_co=Vector(TB(0, 0, 2.2)), plane_no=Vector((0, 0, 1)))
    fus = BVHTree.FromObject(uncut_obj, bpy.context.evaluated_depsgraph_get())
    wmd = exterior.build_wing_fixed(1, None)
    wing = BVHTree.FromPolygons([tuple(p) for p in wmd.v], [tuple(f) for f in wmd.f])
    def skin(X, Y):
        o = TB(X, Y, -1.0)
        h = [q[0].z for q in (fus.ray_cast(Vector(o), Vector((0, 0, 1))), wing.ray_cast(Vector((abs(o[0]), o[1], o[2])), Vector((0, 0, 1)))) if q[0] is not None]
        return float(S.from_b(np.array([0, 0, min(h)]))[2])
    cav = MeshData()
    def quad(a, b, c, d):
        n = cav.nv
        cav.v = np.vstack([cav.v, np.array([a, b, c, d])]) if n else np.array([a, b, c, d])
        cav.f.append([n, n + 1, n + 2, n + 3]); cav.uv.extend([(0.5, 0.5)] * 4); cav.mi.append(0); cav.sharp.append(True)
    def cap(pts):
        n = cav.nv
        cav.v = np.vstack([cav.v, np.array(pts)])
        cav.f.append([n + k for k in range(len(pts))]); cav.uv.extend([(0.5, 0.5)] * len(pts)); cav.mi.append(0); cav.sharp.append(True)
    def walls(outline, top_of, step=0.16, skip=()):
        """Walls from the skin up to top_of(point index); returns the top corners."""
        tops = []
        n = len(outline)
        for k in range(n):
            a, b = outline[k], outline[(k + 1) % n]
            ta, tb = top_of(k), top_of((k + 1) % n)
            tops.append(ta)
            if k in skip:
                continue
            m = max(1, int(np.linalg.norm(b - a) / (step / S.Q)))
            for i in range(m):
                p, q = a + (b - a) * i / m, a + (b - a) * (i + 1) / m
                quad(TB(p[0], p[1], skin(*p) + 0.002), TB(q[0], q[1], skin(*q) + 0.002), ta + (tb - ta) * (i + 1) / m, ta + (tb - ta) * i / m)
        return tops
    # nose bay
    nose = np.array([(NG_BAY[0], -0.36), (NG_BAY[1], -0.36), (NG_BAY[1], 0.36), (NG_BAY[0], 0.36)])
    slot_patch(bm, nose, 2.2, -0.25)
    def nose_top(k):
        x, y = nose[k]
        y_in = min(half_width(x, z) for z in np.linspace(1.9, 2.50, 4)) - 0.02
        return TB(x, np.clip(y, -y_in, y_in), 2.50)
    cap(walls(nose, nose_top))
    # main bays: the round part leans in with the stowed wheels, the slot runs through the wing root to the trunnion
    lean = math.tan(math.radians(90 - S.MG_FOLD))
    build_gear.patches = {}
    for side in (1, -1):
        poly, n = main_opening(side)
        faces = slot_patch(bm, poly, 2.5, -0.02)
        build_gear.patches[side] = slot_half(faces, lambda p: abs(p[1]) > S.MG_WELL_Y + 0.54 and p[2] < 2.12)
        ZC, ZS = 2.70, 2.54          # the round part's ceiling, the slot's (below the wing's upper skin)
        def top(k):
            x, y = poly[k]
            if k in (0, n - 1):
                return TB(x, y, ZC)
            if k >= n:
                return TB(x, y, ZS)
            return TB(x, y - side * lean * (ZC - skin(x, y)), ZC)
        tops = walls(poly, top, step=0.05, skip=(n - 1, n + 1))
        cap(tops[:n])
        # slot: its two long walls end at the roof below the upper skin
        (xa, y0), (xb, _), (xc, y1), (xd, _) = poly[n - 1], poly[0], poly[n], poly[n + 1]
        ra, rb, rc, rd = TB(xa, y0, ZS), TB(xb, poly[0][1], ZS), TB(xc, y1, ZS), TB(xd, y1, ZS)
        for p, q, tp, tq in ((np.array((xa, y0)), np.array((xc, y1)), ra, rc), (np.array((xd, y1)), poly[0], rd, rb)):
            m = max(2, int(36 * S.Q ** 2.5))      # follows the wing root's kink
            for i in range(m):
                u, v = p + (q - p) * i / m, p + (q - p) * (i + 1) / m
                quad(TB(u[0], u[1], skin(*u) + 0.002), TB(v[0], v[1], skin(*v) + 0.002), tp + (tq - tp) * (i + 1) / m, tp + (tq - tp) * i / m)
        quad(ra, rc, rd, rb)
        quad(ra, rb, TB(xb, poly[0][1], ZC), TB(xa, y0, ZC))
    return cav


def cut_wing_slot(wing_obj, side, mats):
    """Opens the wing's lower skin above the main leg and hangs the cut-out on the leg as its door (with the belly's part folded on it)."""
    bm = bmesh.new(); bm.from_mesh(wing_obj.data)
    poly, _ = main_opening(side)
    faces = slot_patch(bm, poly, 2.52, 0.0)
    bm.to_mesh(wing_obj.data); bm.free()
    sfx = 'R' if side > 0 else 'L'
    leg = bpy.data.objects[f'gear_main_{sfx}']
    axis = np.array([0, 1.0, 0]) * side
    T = G(S.MG_X, side * S.MG_Y, S.MG_TRUNNION_Z)
    def skin(f):          # not the wing's walls inside the opening
        p = np.array(f[0])
        n = np.cross(p[1] - p[0], p[2] - p[0])
        return n[2] < -0.7 * np.linalg.norm(n)
    md = door_from_patch(slot_half([f for f in faces if skin(f)], lambda p: abs(p[1]) > 1.87), side)
    door = mk.obj(f'gear_door_main_{sfx}', md, [mats['leg_door']], matrix=mk.hinge_matrix(T, axis, (0, 0, 1)), parent=leg, sharp_angle=50)
    out = [door]
    if S.Q > 0.6 and build_gear.patches[side]:
        inner = door_from_patch(build_gear.patches[side], side)
        # hinge: the edge next to the wing root, in the gear-down pose
        a = math.radians(S.MG_FOLD) * side
        q = TB(S.MG_X, side * 1.875, 2.03) - TB(S.MG_X, side * S.MG_Y, S.MG_TRUNNION_Z)
        h = TB(S.MG_X, side * S.MG_Y, S.MG_TRUNNION_Z) + np.array([q[0] * math.cos(a) - q[2] * math.sin(a), 0, q[0] * math.sin(a) + q[2] * math.cos(a)])
        out.append(mk.obj(f'gear_door_main_{sfx}_in', inner, [mats['leg_door_in']], matrix=mk.hinge_matrix(h, axis, (0, 0, 1)), parent=door, sharp_angle=50))
    return out
