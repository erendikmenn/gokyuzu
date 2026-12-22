"""Hardware on the UH-60M airframe that is not skin: landing gear, wheels, wipers, engine inlets, exhaust interior, rails,
antennas, countermeasure dispensers, sensors, handles, cargo hook, lights (G frame).

Everything static is joined into one object, 'details'; its flat source materials are baked into the 'parts' atlas later
(parts.py). Painted fairings that belong to the skin live in fairings.py."""
import math
import numpy as np
from mathutils import Matrix, Vector
from lib import (new_mesh_obj, empty, prim_cylinder, prim_tube, prim_box, prim_torus, prim_rbox, prim_sphere, merge_parts,
                 transform_verts, loft_rings, join, add_modifier_apply, mark_sharp, tri_count)
import cplib
import fairings
import hull

MAIN_WHEEL = (1.352, 1.22, 0.33)
MAIN_R, MAIN_W = 0.33, 0.24
TAIL_WHEEL = (0.0, -7.65, 0.24)
TAIL_R, TAIL_W = 0.24, 0.15


class Kit:
    """Collects primitives per material and joins them once: ob(name) -> one object."""

    def __init__(self, M):
        self.M, self.parts = M, {}

    def add(self, key, *vf, sharp=38):
        self.parts.setdefault((key, sharp), []).extend(vf)

    def ob(self, name, ratio=1.0, keep=()):
        """ratio: share of the triangles to keep (small bevels go first; the atlas's normal map rounds the edges anyway)."""
        objs = []
        for (key, sharp), parts in self.parts.items():
            v, f = merge_parts(parts)
            o = new_mesh_obj('_' + name, v, f, self.M[key], smooth=True, sharp_deg=sharp)
            if ratio < 1.0 and tri_count(o) > 40 and not (key.startswith('label') or key in keep):
                add_modifier_apply(o, 'DECIMATE', ratio=ratio, use_collapse_triangulate=True)
                mark_sharp(o, max(sharp, 40))
            objs.append(o)
        return join(objs, name)


def lathe(profile, n=28, axis='X', center=(0, 0, 0)):
    """Revolve a (r, a) profile (list, open) about an axis. Returns verts, faces."""
    verts, faces = [], []
    m = len(profile)
    for i in range(n):
        ang = 2 * math.pi * i / n
        c, s = math.cos(ang), math.sin(ang)
        for (r, a) in profile:
            if axis == 'X':
                verts.append((center[0] + a, center[1] + r * c, center[2] + r * s))
            elif axis == 'Z':
                verts.append((center[0] + r * c, center[1] + r * s, center[2] + a))
            else:
                verts.append((center[0] + r * c, center[1] + a, center[2] + r * s))
    for i in range(n):
        i1 = (i + 1) % n
        for j in range(m - 1):
            faces.append((i * m + j, i * m + j + 1, i1 * m + j + 1, i1 * m + j))
    return verts, faces


def curve(pts, n=16):
    """Smooth path through control points (hoses and handles)."""
    P = np.array(pts, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    T = np.gradient(P, s, axis=0) if len(P) > 2 else np.tile((P[1] - P[0]) / s[1], (2, 1))
    out = []
    for q in np.linspace(0, s[-1], n):
        i = min(np.searchsorted(s, q, side='right') - 1, len(P) - 2)
        h = s[i + 1] - s[i]
        u = (q - s[i]) / h
        out.append((2 * u ** 3 - 3 * u ** 2 + 1) * P[i] + (u ** 3 - 2 * u ** 2 + u) * h * T[i]
                   + (-2 * u ** 3 + 3 * u ** 2) * P[i + 1] + (u ** 3 - u ** 2) * h * T[i + 1])
    return out


def hose(k, key, pts, r, n=14, m=8):
    k.add(key, prim_tube(curve(pts, n), r, n=m), sharp=80)


def on_axis(vf, c, d):
    """Place a part modelled along +Z at c, pointing along d."""
    d = Vector(d).normalized()
    ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))
    r = ref.cross(d).normalized()
    return cplib.place(vf, cplib.frame(c, r, d.cross(r), d))


def bolt_circle(R, n, r, h, c, d, a0=0.0):
    out = []
    for k in range(n):
        a = a0 + 2 * math.pi * k / n
        out.append(prim_cylinder(r, r, h, n=6, center=(R * math.cos(a), R * math.sin(a), 0)))
    return on_axis(merge_parts(out), c, d)


# ------------------------------------------------------------------------------------------------ wheels and gear
def wheel(name, r, w, M, n=34, main=True):
    """Tyre with rain grooves and full round shoulders on a deep two-piece wheel: bolt circle, hub, axle nut. Axle = local X."""
    k = Kit(M)
    h = w / 2
    side = [(r * 0.530, -h * 0.60), (r * 0.565, -h * 0.76), (r * 0.65, -h * 0.94), (r * 0.760, -h), (r * 0.850, -h * 0.955), (r * 0.915, -h * 0.82), (r * 0.955, -h * 0.66)]
    prof = list(side)
    for g in ((-0.40, 0.0, 0.40) if main else (0.0,)):                          # circumferential grooves
        crown = r * (1 - 0.030 * (g * 1.30) ** 2)
        prof += [(crown, h * (g - 0.050)), (crown - 0.008, h * (g - 0.034)), (crown - 0.008, h * (g + 0.034)), (crown, h * (g + 0.050))]
    prof += [(a, -b) for a, b in side[::-1]]
    k.add('rubber', lathe(prof, n=n), sharp=32)
    # both faces of the wheel alike: rim flange, deep barrel, web, hub
    face = [(r * 0.545, h * 0.60), (r * 0.552, h * 0.72), (r * 0.535, h * 0.755), (r * 0.508, h * 0.74), (r * 0.490, h * 0.66), (r * 0.470, h * 0.36), (r * 0.440, h * 0.23),
            (r * 0.250, h * 0.20), (r * 0.205, h * 0.27), (r * 0.190, h * 0.50), (r * 0.170, h * 0.56), (r * 0.09, h * 0.57), (0.0, h * 0.57)]
    m = n * 3 // 4
    k.add('gear_dark', lathe(face, n=m), lathe([(a, -b) for a, b in (face if not main else face[:5] + face[6:8] + face[10:11] + face[12:])][::-1], n=m), sharp=30)
    for s in (1, -1):
        k.add('steel', bolt_circle(r * 0.345, 8, 0.0085, 0.016, (s * h * 0.20, 0, 0), (s, 0, 0)), sharp=30)
        k.add('steel', on_axis(prim_cylinder(r * 0.085, r * 0.075, 0.014, n=6), (s * h * 0.56, 0, 0), (s, 0, 0)), sharp=30)
        k.add('gear_dark', on_axis(prim_cylinder(0.006, 0.005, 0.030, n=8), (s * h * 0.36, r * 0.45 * 0.7, r * 0.45 * 0.7), (s, -0.25, -0.25)), sharp=30)      # filler valve
    return k.ob(name)


def box_beam(p0, p1, size0, size1, r=0.02, up=(0, 0, 1), mid=None, n=3):
    """Forged beam: rounded-rectangle section swept from p0 to p1, size = (width, height); optional bulge at the middle."""
    from fairings import rrect
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).normalized()
    side = d.cross(Vector(up)).normalized()
    u = side.cross(d)
    rings = []
    for t in np.linspace(0, 1, 7 if mid else 2):
        w, h = (size0[i] + (size1[i] - size0[i]) * t for i in (0, 1))
        if mid:
            w, h = w + mid[0] * math.sin(math.pi * t), h + mid[1] * math.sin(math.pi * t)
        c = p0.lerp(p1, t)
        rings.append(np.array([tuple(c + side * a + u * b) for a, b in rrect(-w / 2, w / 2, -h / 2, h / 2, r, n)]))
    return loft_rings(rings, cap_start='ngon', cap_end='ngon')


GEAR_PIVOT = (1.12, 1.96, 0.545)                # drag beam, under the crew door
TAIL_PIVOT_Y = -6.86                            # trailing arm of the tail gear
SWIVEL = (0.0, -7.455, 0.475)                   # the tail wheel turns about the vertical through this point


def main_gear(k, s):
    """Drag beam from its pivot under the crew door aft to the axle, shock strut up into its housings, brake, lines: they
    swing about the pivot as one piece when the strut gives (its piston slides into the housing)."""
    a, b = Vector((s * GEAR_PIVOT[0], *GEAR_PIVOT[1:])), Vector((s * 1.150, 1.30, 0.352))
    d = (b - a).normalized()
    L = (b - a).length
    k.add('paint', on_axis(lathe([(0.0, 0.0), (0.066, 0.0), (0.066, 0.20), (0.071, 0.21), (0.071, 0.25), (0.063, 0.26), (0.063, L - 0.16), (0.080, L - 0.10), (0.084, L), (0.0, L)],
                                 n=22, axis='Z'), a, d), sharp=30)
    for t in (0.29, 0.40):                                                                      # hose clamps
        k.add('gear_dark', on_axis(lathe([(0.062, 0.0), (0.069, 0.001), (0.069, 0.020), (0.062, 0.021)], n=22, axis='Z'), a + d * t, d), sharp=30)
    k.add('paint', prim_cylinder(0.092, 0.088, 0.155, n=24, axis='X', center=(s * 1.165 - 0.0775, 1.22, 0.33)), sharp=35)
    k.add('gear_dark', prim_cylinder(0.054, 0.054, 0.10, n=20, axis='X' if s > 0 else '-X', center=(s * 1.225, 1.22, 0.33)))
    # brake: disc and two calipers
    k.add('steel', lathe([(0.0, 0.0), (0.150, 0.0), (0.153, 0.004), (0.153, 0.020), (0.150, 0.024), (0.0, 0.024)], n=32, center=(s * 1.237 - 0.012, 1.22, 0.33)), sharp=30)
    for q in (0.9, 3.5):
        k.add('gear_dark', prim_rbox((0.062, 0.085, 0.075), (s * 1.232, 1.22 + 0.125 * math.cos(q), 0.33 + 0.125 * math.sin(q)), r=0.014, n=2), sharp=35)
    # strut: cylinder below, polished piston above (upside down compared with most aircraft)
    L0, d = strut_axis(s)
    k.add('paint', on_axis(lathe([(0.0, 0.0), (0.060, 0.0), (0.064, 0.012), (0.064, 0.235), (0.072, 0.243), (0.072, 0.292), (0.066, 0.300), (0.050, 0.304), (0.0, 0.304)],
                                 n=24, axis='Z'), L0, d), sharp=30)
    k.add('gear_dark', on_axis(prim_rbox((0.045, 0.060, 0.09), (0, -0.075, 0.12), r=0.012, n=2), L0, d), sharp=35)          # kneeling valve
    k.add('steel', on_axis(prim_cylinder(0.008, 0.008, 0.05, n=8), L0 + d * 0.16 + Vector((s * 0.02, -0.09, 0)), (0, -1, 0.2)))
    # tie-down ring and the wire deflector under the beam, hoses
    k.add('steel', prim_torus(0.030, 0.0065, n=18, m=6, axis='X', center=(s * 1.15, 1.47, 0.300)))
    blade = [np.array([(s * 1.145 + dx, y, z) for y, z in ((1.74, 0.415), (1.66, 0.400), (1.585, 0.235), (1.42, 0.165), (1.435, 0.150), (1.640, 0.205))]) for dx in (-0.006, 0.006)]
    k.add('gear_dark', loft_rings(blade, cap_start='ngon', cap_end='ngon'), sharp=30)
    hose(k, 'rubber', [(s * 1.05, 1.88, 0.62), (s * 1.045, 1.60, 0.52), (s * 1.055, 1.36, 0.45), (s * 1.12, 1.30, 0.455), (s * 1.222, 1.29, 0.42)], 0.0075)
    hose(k, 'rubber', [(s * 1.14, 1.15, 0.92), (s * 1.10, 1.09, 0.74), (s * 1.12, 1.08, 0.52), (s * 1.20, 1.12, 0.41)], 0.006)


def strut_axis(s):
    """Foot and direction of the shock strut."""
    F, L0 = Vector((s * 1.212, 1.197, 1.02)), Vector((s * 1.170, 1.212, 0.385))
    return L0, (F - L0).normalized()


def gear_bay(k, s):
    """What stays with the airframe: the strut's piston (the cylinder below it slides along it), the dark bay behind, the
    step hanging below the fairing."""
    L0, d = strut_axis(s)
    k.add('piston', on_axis(prim_cylinder(0.044, 0.044, 0.52, n=22), L0 + d * 0.13, d))
    rows = [np.array([(s * (hull.fuse_halfwidth_at(y, z) + 0.004), y, z) for y in np.linspace(1.00, 1.46, 7)]) for z in np.linspace(0.99, 0.545, 8)]
    k.add('soot', loft_rings(rows, closed=False), sharp=80)
    k.add('gear_dark', prim_tube([(s * 1.12, 2.86, 0.47), (s * 1.12, 2.84, 0.36), (s * 1.12, 2.76, 0.30)], 0.013, n=8), prim_tube([(s * 1.30, 2.86, 0.47), (s * 1.30, 2.84, 0.36), (s * 1.30, 2.76, 0.30)], 0.013, n=8), sharp=60)
    k.add('gear_dark', prim_rbox((0.215, 0.115, 0.018), (s * 1.21, 2.73, 0.295), r=0.007, n=1), sharp=30)


def tail_gear(k, kf):
    """Trailing arm with an oleo strut up into the tail cone (k), and the fork that swivels in it (kf)."""
    W = Vector(TAIL_WHEEL)
    zb = hull.fuse_params(-6.85)[0]
    k.add('paint', box_beam((0, -6.84, zb - 0.045), (0, -7.40, 0.475), (0.150, 0.085), (0.085, 0.095), 0.026), sharp=35)
    k.add('gear_dark', prim_cylinder(0.034, 0.034, 0.21, n=16, axis='X', center=(-0.105, -6.86, zb - 0.045)))
    # swivel housing with its lock actuator, fork legs, axle
    k.add('paint', lathe([(0.0, -0.10), (0.050, -0.10), (0.057, -0.09), (0.057, 0.075), (0.046, 0.090), (0.0, 0.090)], n=22, axis='Z', center=(0, -7.455, 0.475)), sharp=30)
    k.add('gear_dark', prim_cylinder(0.022, 0.022, 0.11, n=12, axis='Y', center=(0.062, -7.37, 0.50)), prim_cylinder(0.030, 0.030, 0.018, n=16, center=(0, -7.455, 0.565)))
    kf.add('paint', prim_cylinder(0.044, 0.040, 0.05, n=18, axis='-Z', center=(0, -7.455, 0.39)), sharp=30)
    for s in (-1, 1):
        kf.add('paint', prim_tube(curve([(s * 0.030, -7.455, 0.400), (s * 0.088, -7.475, 0.375), (s * 0.106, -7.53, 0.325), (s * 0.104, W.y, W.z)], 9),
                                 [0.030] * 4 + [0.026] * 5, n=10), sharp=60)
        kf.add('gear_dark', prim_cylinder(0.036, 0.032, 0.022, n=16, axis='X' if s > 0 else '-X', center=(s * 0.096, W.y, W.z)))
    # oleo
    a, b = Vector((0, -7.16, hull.fuse_params(-7.16)[0] + 0.02)), Vector((0, -7.375, 0.505))
    d = (a - b).normalized()
    k.add('piston', on_axis(prim_cylinder(0.024, 0.024, 0.16, n=14), b, d))
    k.add('paint', on_axis(lathe([(0.0, 0.0), (0.036, 0.0), (0.041, 0.008), (0.041, 0.34), (0.0, 0.34)], n=18, axis='Z'), b + d * 0.12, d), sharp=30)
    hose(k, 'rubber', [(0.05, -6.92, zb - 0.02), (0.075, -7.15, 0.63), (0.07, -7.34, 0.545)], 0.006, n=8, m=6)


def moving(k, name, pivot, root, parent=None):
    """Join a kit into the node 'name' whose origin is the hinge."""
    ob = k.ob(name, 0.66, ('steel',))
    ob.data.transform(Matrix.Translation(-Vector(pivot)))
    ob['parts'] = name
    ob.parent = parent or root
    ob.location = Vector(pivot) - (parent.location if parent else Vector())
    return ob


def build_gear(M, root, k):
    """gear_main_L / _R and gear_tail swing about X at their hinges (compression), gear_tail_fork about Z (castor); the
    wheels hang on them. The contact points stay with the airframe, at the static height."""
    for s, sn in ((1, 'R'), (-1, 'L')):
        gear_bay(k, s)
        leg = Kit(M)
        main_gear(leg, s)
        pivot = Vector((s * GEAR_PIVOT[0], *GEAR_PIVOT[1:]))
        leg = moving(leg, f'gear_main_{sn}', pivot, root)
        wh = wheel(f'wheel_main_{sn}', MAIN_R, MAIN_W, M)
        W = Vector((s * MAIN_WHEEL[0], MAIN_WHEEL[1], MAIN_WHEEL[2]))
        wh['parts'], wh['share'] = wh.name, 'mainwheel'
        wh.parent = leg
        wh.location = W - pivot
        empty(f'contact_main_{sn}', (W[0], W[1], W[2] - MAIN_R), parent=root)
    arm, fork = Kit(M), Kit(M)
    tail_gear(arm, fork)
    arm = moving(arm, 'gear_tail', (0, TAIL_PIVOT_Y, hull.fuse_params(TAIL_PIVOT_Y)[0] - 0.045), root)
    fork = moving(fork, 'gear_tail_fork', SWIVEL, root, parent=arm)
    wh = wheel('wheel_tail', TAIL_R, TAIL_W, M, n=28, main=False)
    wh['parts'] = 'wheel_tail'
    wh.parent = fork
    wh.location = Vector(TAIL_WHEEL) - Vector(SWIVEL)
    empty('contact_tail', (TAIL_WHEEL[0], TAIL_WHEEL[1], TAIL_WHEEL[2] - TAIL_R), parent=root)


# ------------------------------------------------------------------------------------------------ skin-mounted hardware
def skin_frame(y, z, s, off=0.0):
    """Frame on the side skin: x along the fuselage, y up, z out of the skin."""
    n = Vector(hull.skin_normal(y, z, s))
    o = Vector((s * hull.fuse_halfwidth_at(y, z), y, z)) + n * off
    R = Vector((0, 1, 0)) * (1 if s < 0 else -1)
    R = (R - n * R.dot(n)).normalized()
    # (right-handed on both sides: x runs aft on the right side, forward on the left)
    return cplib.frame(o, R, n.cross(R), n)


def grab_handle(k, key, y, z, s, L=0.24, h=0.045, r=0.0085, vertical=True):
    pts = [(0, -L / 2, -0.004), (0, -L / 2, h * 0.8), (0, -L / 2 + h * 0.35, h), (0, L / 2 - h * 0.35, h), (0, L / 2, h * 0.8), (0, L / 2, -0.004)]
    if not vertical:
        pts = [(b, a, c) for a, b, c in pts]
    F = skin_frame(y, z, s)
    k.add(key, cplib.place(prim_tube(pts, r, n=8), F), sharp=70)
    for e in (-1, 1):
        c = (0, e * L / 2, 0.0) if vertical else (e * L / 2, 0, 0.0)
        k.add(key, cplib.place(prim_cylinder(r * 2.3, r * 1.9, 0.006, n=12, center=c), F))


def wipers(k):
    """One wiper per side pane, parked against the centre post."""
    from openings import ws_point, pane_normal
    for s in (1, -1):
        def P(x, z, t):
            return Vector(ws_point(s * x, z, s, t))
        n = Vector(pane_normal(s))
        k.add('black', on_axis(lathe([(0.0, -0.01), (0.030, -0.01), (0.030, 0.014), (0.020, 0.024), (0.013, 0.040), (0.0, 0.040)], n=16, axis='Z'), P(0.455, 1.632, 0.0), n), sharp=35)
        k.add('black', box_beam(P(0.455, 1.632, 0.034), P(0.318, 1.835, 0.030), (0.022, 0.010), (0.012, 0.007), 0.003, up=n, n=1), sharp=30)
        k.add('black', box_beam(P(0.430, 1.632, 0.030), P(0.345, 1.790, 0.027), (0.007, 0.005), (0.007, 0.005), 0.0015, up=n, n=1), sharp=30)
        k.add('black', box_beam(P(0.355, 1.665, 0.020), P(0.275, 1.985, 0.020), (0.010, 0.010), (0.010, 0.010), 0.002, up=n, n=1), sharp=30)
        k.add('rubber', box_beam(P(0.355, 1.665, 0.010), P(0.275, 1.985, 0.010), (0.005, 0.014), (0.005, 0.014), 0.001, up=n, n=1), sharp=30)


def engine_inlet(k, s):
    """Inlet duct face behind the lip: swirl vanes around the bullet of the particle separator."""
    c = (s * hull.NAC_X, hull.NAC_Y0 - 0.32, hull.NAC_Z)
    k.add('soot', prim_cylinder(0.214, 0.214, 0.01, n=28, axis='-Y', center=c))
    k.add('gear_dark', lathe([(0.0, 0.20), (0.030, 0.193), (0.062, 0.165), (0.080, 0.115), (0.086, 0.0)], n=24, axis='Y', center=c), sharp=70)
    for q in range(14):
        a = 2 * math.pi * q / 14
        v, f = prim_box((0.128, 0.075, 0.0045))
        X = Matrix.Translation(c) @ Matrix.Rotation(-a, 4, 'Y') @ Matrix.Translation((0.145, 0.045, 0)) @ Matrix.Rotation(math.radians(32), 4, 'X')
        k.add('gear_dark', (transform_verts(v, X), f), sharp=30)


def exhaust(k, s):
    """What shows in the suppressor's mouth: the dark upper side of the duct and the louvre vanes across the gap."""
    rows = []
    for y in np.linspace(-1.95, -2.74, 9):
        cx, cz, rx, rz = hull.hir_params(y)
        rows.append(np.array([(s * (cx + (rx + 0.006) * math.cos(a)), y, cz + (rz + 0.006) * math.sin(a)) for a in np.linspace(math.radians(14), math.radians(66), 9)]))
    v, f = loft_rings(rows, closed=False)
    k.add('soot', (v, f), sharp=80)
    for y in (-2.02, -2.34, -2.66):
        xo = float(np.interp(-y, -hull.FLAP_U[:, 1], hull.FLAP_U[:, 0])) - 0.03
        zo = float(np.interp(-y, -hull.FLAP_U[:, 1], hull.FLAP_U[:, 2]))
        xi = hull.aft_params(y)[1] - 0.02
        ring = ((0.0, -0.012), (-0.07, -0.06), (-0.16, -0.085), (-0.16, -0.093), (-0.07, -0.070), (0.0, -0.022))
        A = np.array([(s * xi, y + dy, hull.aft_params(y)[0] + dz) for dy, dz in ring])
        B = np.array([(s * xo, y + dy, zo - 0.03 + dz) for dy, dz in ring])
        k.add('soot', loft_rings([A, B], cap_start='ngon', cap_end='ngon'), sharp=60)


def dispenser(k, y, z, s):
    """ALE-47 flare dispenser on its bracket: a block with an open grid of cartridge cells, a tubular guard, cable."""
    F = skin_frame(y, z, s)

    def P(vf):
        return cplib.place(vf, F)
    k.add('paint', P(prim_box((0.30, 0.30, 0.006), center=(0, 0, 0.0))), sharp=30)
    k.add('gear_dark', P(prim_rbox((0.185, 0.235, 0.115), (0.0, 0, 0.085), r=0.010, n=1)), sharp=30)
    for i in range(5):
        for j in range(6):
            k.add('black', P(prim_box((0.026, 0.028, 0.004), center=(-0.072 + 0.036 * i, -0.0925 + 0.037 * j, 0.1435))), sharp=30)
    k.add('gear_dark', P(prim_rbox((0.10, 0.11, 0.06), (0.145, 0.02, 0.035), r=0.012, n=1)), sharp=30)
    hose(k, 'gear_dark', [F @ Vector(p) for p in ((0.16, 0.05, 0.05), (0.20, 0.14, 0.11), (0.10, 0.185, 0.13), (-0.02, 0.17, 0.05), (-0.03, 0.17, 0.0))], 0.010, n=14, m=8)
    hose(k, 'rubber', [F @ Vector(p) for p in ((0.15, -0.03, 0.05), (0.21, -0.10, 0.07), (0.12, -0.17, 0.05), (0.06, -0.19, 0.0))], 0.007, n=10, m=6)


def nose_y(x, z):
    """Station of the nose skin seen from the front at (x, z)."""
    ys = np.arange(3.9, 4.745, 0.004)
    if z >= 1.0:
        inside = [y for y in ys if hull.roof_at(y, x) >= z and hull.fuse_halfwidth_at(y, 1.0) >= abs(x)]
    else:
        inside = [y for y in ys if hull.fuse_halfwidth_at(y, z) >= abs(x)]
    return float(max(inside))


def nose_normal(x, z, s):
    """Outward normal of the nose skin at the front-view position (x, z), mirrored with s."""
    d = 0.03
    gx = (nose_y(abs(x) + d, z) - nose_y(max(abs(x) - d, 0.0), z)) / (abs(x) + d - max(abs(x) - d, 0.0))
    gz = (nose_y(x, z + d) - nose_y(x, z - d)) / (2 * d)
    if abs(x) < 0.01:
        gx = 0.0
    return Vector((-gx * s, 1.0, -gz)).normalized()


def sensors(k):
    """Radar- and missile-warning sensors, probes, antennas that are not flat blades."""
    for s in (1, -1):
        # radar warning: spiral antennas on conical pads on the nose, a small laser-warning sensor outboard of each
        y, z = 4.628, 0.985
        n = (Vector(hull.skin_normal(y, z, s)) + Vector((s * 0.10, 0.10, 0))).normalized()
        c = Vector((s * hull.fuse_halfwidth_at(y, z), y, z))
        k.add('paint', on_axis(lathe([(0.0, -0.05), (0.138, -0.05), (0.128, -0.004), (0.098, 0.030), (0.082, 0.052), (0.076, 0.056), (0.0, 0.056)], n=30, axis='Z'), c, n), sharp=30)
        k.add('gear_dark', on_axis(lathe([(0.064, 0.050), (0.064, 0.094), (0.058, 0.102), (0.042, 0.102), (0.039, 0.092), (0.0, 0.092)], n=28, axis='Z'), c, n), sharp=30)
        k.add('brass', on_axis(lathe([(0.039, 0.090), (0.034, 0.098), (0.018, 0.101), (0.0, 0.102)], n=22, axis='Z'), c, n), sharp=80)
        k.add('steel', bolt_circle(0.112, 10, 0.0045, 0.022, c, n), sharp=30)
        y, z = 4.44, 1.00
        n = Vector(hull.skin_normal(y, z, s))
        c = Vector((s * hull.fuse_halfwidth_at(y, z), y, z))
        k.add('gear_dark', on_axis(lathe([(0.0, -0.01), (0.034, -0.01), (0.034, 0.006), (0.024, 0.010), (0.024, 0.034), (0.019, 0.040), (0.0, 0.040)], n=20, axis='Z'), c, n), sharp=30)
        # latches of the avionics door below, its hinges above
        for x, z, up in ((0.245, 0.885, 1), (0.27, 1.372, 0)):
            y = nose_y(x, z)
            n = nose_normal(x, z, s)
            c = Vector((s * x, y, z))
            if up:
                k.add('gear_dark', on_axis(prim_rbox((0.050, 0.095, 0.022), (0, 0, 0.004), r=0.007, n=1), c, n), sharp=30)
                k.add('steel', on_axis(prim_rbox((0.020, 0.060, 0.010), (0, 0, 0.018), r=0.004, n=1), c, n), sharp=30)
            else:
                k.add('paint', on_axis(prim_rbox((0.055, 0.080, 0.014), (0, 0, 0.003), r=0.005, n=1), c, n), sharp=30)
        # missile-warning sensors: canted housings with a dark window, forward under the crew door and aft on the boom
        for y, z, yaw in ((3.35, 0.80, 0.55), (-5.55, 1.36, -0.55)):
            F = skin_frame(y, z, s)
            sg = 1 if s < 0 else -1
            k.add('paint', cplib.place(prim_rbox((0.17, 0.15, 0.07), (0, 0, 0.028), r=0.016, n=2), F), sharp=35)
            d = F.to_3x3() @ (Matrix.Rotation(sg * yaw, 3, 'Y') @ Vector((0, 0, 1)))
            c = F @ Vector((sg * math.sin(yaw) * 0.03, 0, 0.045))
            k.add('gear_dark', on_axis(lathe([(0.0, 0.0), (0.050, 0.0), (0.050, 0.030), (0.045, 0.036), (0.036, 0.036), (0.034, 0.030), (0.0, 0.030)], n=22, axis='Z'), c, d), sharp=30)
            k.add('optic', on_axis(lathe([(0.034, 0.030), (0.020, 0.034), (0.0, 0.036)], n=18, axis='Z'), c, d), sharp=80)
        # pitot-static probes on the cabin roof
        x, y = 0.90, 2.12
        z = hull.roof_at(y, x)
        k.add('gear_dark', prim_rbox((0.085, 0.15, 0.030), (s * x, y, z + 0.004), r=0.010, n=1), sharp=30)
        sec = ((0, 0.5), (0.35, 0.3), (0.5, 0.0), (0.3, -0.35), (0, -0.5), (-0.3, -0.35), (-0.5, 0.0), (-0.35, 0.3))
        k.add('paint', loft_rings([np.array([(s * (x + dx) + a * w, y + dy + b * L, zz) for a, b in sec])
                                   for zz, dx, dy, w, L in ((z, 0.0, 0.0, 0.040, 0.105), (z + 0.16, 0.045, 0.085, 0.032, 0.080), (z + 0.285, 0.080, 0.150, 0.030, 0.066))],
                                  cap_start='ngon', cap_end='ngon'), sharp=50)
        k.add('steel', lathe([(0.0, -0.05), (0.015, -0.045), (0.016, 0.0), (0.015, 0.22), (0.011, 0.31), (0.007, 0.315), (0.006, 0.30), (0.0, 0.30)],
                             n=14, axis='Y', center=(s * (x + 0.080), y + 0.155, z + 0.290)), sharp=35)
    # hook-shaped antenna at the root of the boom, flat satellite-navigation antennas
    y = -4.62
    z = hull.shaft_top(-4.80) - 0.05
    k.add('paint', prim_tube(curve([(0, y, z - 0.03), (0, y - 0.02, z + 0.12), (0, y - 0.07, z + 0.19), (0, y - 0.20, z + 0.205), (0, y - 0.40, z + 0.195)], 14),
                             list(np.linspace(0.028, 0.014, 14)), n=10), sharp=70)
    k.add('paint', prim_rbox((0.10, 0.16, 0.018), (0, y, z - 0.005), r=0.007, n=1), sharp=30)
    for y in (-2.62, -5.32):
        z = hull.aft_params(y)[0] if y > -4 else hull.shaft_top(y)
        k.add('radome', prim_rbox((0.13, 0.13, 0.026), (0, y, z + 0.010), r=0.011, n=2), sharp=40)
    # avionics-bay grille below the centre pane, air-temperature probe
    x0, z0 = 0.0, 1.322
    y0 = nose_y(0.0, z0)
    n = nose_normal(0.001, z0, 1)
    k.add('soot', on_axis(prim_box((0.300, 0.105, 0.004)), (x0, y0, z0), n), sharp=30)
    k.add('paint', on_axis(merge_parts([prim_box((0.330, 0.014, 0.012), center=(0, e * 0.0585, 0)) for e in (-1, 1)] + [prim_box((0.014, 0.105, 0.012), center=(e * 0.158, 0, 0)) for e in (-1, 1)]), (x0, y0, z0), n), sharp=30)
    k.add('gear_dark', on_axis(merge_parts([prim_box((0.0035, 0.105, 0.0035), center=(-0.140 + 0.020 * q, 0, 0.004)) for q in range(15)]
                                           + [prim_box((0.300, 0.0035, 0.0035), center=(0, -0.040 + 0.020 * q, 0.004)) for q in range(5)]), (x0, y0, z0), n), sharp=30)
    k.add('steel', prim_tube([(-0.055, hull.windscreen_y(0, 1.468) - 0.01, 1.462), (-0.055, hull.windscreen_y(0, 1.468) + 0.012, 1.535)], 0.010, n=10))
    k.add('soot', prim_cylinder(0.400, 0.400, 0.004, n=36, center=(0, 0.01, 2.744)))          # the opening of the deck round the mast
    # louvre and bracket on the face of the transmission fairing
    y = 2.60
    z = hull.dog_params(y)[0]
    n = Vector((0, 0.60, 0.80))
    k.add('black', on_axis(merge_parts([prim_box((0.008, 0.050, 0.006), center=(-0.120 + 0.020 * q, 0, 0.002)) for q in range(13)]), (0, y, z), n), sharp=30)
    k.add('gear_dark', prim_tube([(0, 2.715, hull.dog_params(2.70)[0] - 0.02), (0, 2.735, hull.dog_params(2.70)[0] + 0.16)], 0.009, n=8), sharp=60)
    # tail gearbox fairing: joint strap with its screws, louvres on the outboard side of the aft shell
    from fairings import gearbox_ring
    a = np.linspace(0, 2 * math.pi, 41)
    k.add('blade_flat', prim_tube([tuple(p) for p in gearbox_ring(0.60, a, -0.002)], 0.0060, n=5, cap=False), sharp=80)
    k.add('steel', *[prim_sphere(0.0050, n=6, m=4, center=tuple(p)) for p in gearbox_ring(0.625, np.linspace(0, 2 * math.pi, 30, endpoint=False), 0.0)], sharp=80)
    for u in np.linspace(0.76, 0.93, 7):
        k.add('blade_flat', prim_tube([tuple(p) for p in gearbox_ring(u, np.linspace(math.radians(118), math.radians(232), 13), 0.000)], 0.0055, n=5), sharp=80)
    # whip on the tail gearbox
    k.add('black', prim_tube([(-0.10, -10.02, 3.62), (-0.08, -10.14, 3.78)], [0.012, 0.008], n=8), prim_tube([(-0.08, -10.14, 3.78), (0.0, -10.72, 4.52)], [0.0045, 0.0022], n=6), sharp=80)
    # sensor windows of the housings on the pylon's trailing edge, looking aft and outboard
    from fairings import SENSOR_Z
    for s in (1, -1):
        for zc in SENSOR_Z:
            c, n = Vector((s * 0.088, hull.pylon_params(zc)[1] - 0.030, zc)), Vector((s * 0.75, -0.66, 0))
            k.add('gear_dark', on_axis(lathe([(0.0, -0.03), (0.058, -0.03), (0.058, 0.010), (0.052, 0.018), (0.042, 0.018), (0.038, 0.010), (0.0, 0.010)], n=22, axis='Z'), c, n), sharp=30)
            k.add('radome', on_axis(lathe([(0.038, 0.010), (0.026, 0.020), (0.0, 0.024)], n=18, axis='Z'), c, n), sharp=80)


def side_hardware(k):
    for s in (1, -1):
        # tracks of the sliding door: dark channel under the rail cover, strip on the sill, rear stop
        for z, d in ((2.000, 0.030), (0.590, 0.016)):
            k.add('black', prim_tube([(s * (hull.fuse_halfwidth_at(y, z) + d), y, z) for y in np.linspace(0.80, -2.55, 12)], 0.010, n=6), sharp=80)
        k.add('gear_dark', cplib.place(prim_rbox((0.05, 0.05, 0.03), (0, 0, 0.012), r=0.008, n=1), skin_frame(-2.62, 0.62, s)), sharp=30)
        # grab handles
        grab_handle(k, 'gear_dark', 2.19, 1.52, s, L=0.30)
        grab_handle(k, 'gear_dark', -7.86, 1.24, s, L=0.20, h=0.055, vertical=False)
        for y in (-3.75, -4.10):
            grab_handle(k, 'gear_dark', y, hull.fuse_params(y)[1] + 0.52, s, L=0.16, h=0.04, vertical=False)
        grab_handle(k, 'gear_dark', 1.62, 1.03, s, L=0.13, h=0.05)
        # round intake screen on the transmission fairing
        x, y, z = hull.dog_side_x(1.57, 2.36), 1.57, 2.36
        n = Vector((s, 0.04, 0.10)).normalized()
        k.add('soot', on_axis(prim_cylinder(0.082, 0.082, 0.004, n=22), (s * x, y, z), n))
        k.add('gear_dark', on_axis(lathe([(0.080, 0.0), (0.082, 0.010), (0.096, 0.010), (0.100, 0.0)], n=26, axis='Z'), (s * x, y, z), n), sharp=30)
        for q in range(-2, 3):
            c, h = 0.030 * q, math.sqrt(0.082 ** 2 - (0.030 * q) ** 2)
            for A, B in (((c, -h, 0.008), (c, h, 0.008)), ((-h, c, 0.008), (h, c, 0.008))):
                k.add('steel', on_axis(prim_tube([A, B], 0.0028, n=4), (s * x, y, z), n))
        # electronics box on the aft cabin side, louvred vent below it
        F = skin_frame(-2.60, 1.42, s)
        k.add('paint', cplib.place(prim_rbox((0.27, 0.30, 0.012), (0, 0, 0.004), r=0.005, n=1), F), sharp=30)
        k.add('gear_dark', cplib.place(prim_rbox((0.19, 0.22, 0.075), (0, 0, 0.040), r=0.014, n=2), F), sharp=32)
        F = skin_frame(-2.60, 1.13, s)
        k.add('black', cplib.place(prim_box((0.22, 0.17, 0.006), center=(0, 0, 0.001)), F), sharp=30)
        for q in range(6):
            v, f = prim_box((0.205, 0.022, 0.003))
            X = Matrix.Translation((0, -0.066 + 0.026 * q, 0.010)) @ Matrix.Rotation(math.radians(38), 4, 'X')
            k.add('paint', cplib.place((transform_verts(v, X), f), F), sharp=30)
        # engine cowl latches
        n = Vector((s * math.cos(-0.62), 0, math.sin(-0.62)))
        for y in (-0.10, -0.55, -1.00):
            c = Vector((s * (hull.NAC_X + 0.337 * math.cos(-0.62)), y, hull.NAC_Z + 0.341 * math.sin(-0.62)))
            k.add('steel', on_axis(prim_rbox((0.026, 0.070, 0.010), (0, 0, 0.004), r=0.004, n=1), c, n), sharp=30)
        engine_inlet(k, s)
        exhaust(k, s)
        # scavenge-air outlet of the particle separator, low on the cowl; round outlet in the wall of the aft fairing
        rows = [np.array([(s * (hull.NAC_X + 0.3385 * math.cos(a)), y, hull.NAC_Z + 0.3420 * math.sin(a)) for a in np.linspace(-0.62, -0.18, 6)]) for y in (0.115, -0.015)]
        k.add('soot', loft_rings(rows, closed=False), sharp=80)
        y, z = -3.02, 2.245
        w = hull.aft_params(y)[1]
        n = Vector((s * 1.0, -0.36, 0.03)).normalized()
        k.add('soot', on_axis(prim_cylinder(0.098, 0.098, 0.004, n=24), (s * (w + 0.010), y, z), n))
        k.add('gear_dark', on_axis(lathe([(0.0975, -0.05), (0.0975, 0.014), (0.103, 0.018), (0.110, 0.012), (0.112, -0.05)], n=28, axis='Z'), (s * (w + 0.010), y, z), n), sharp=30)
        # hinges of the crew door (their straps belong to the door: fairings.door_fittings)
        for z in fairings.HINGES:
            F = skin_frame(3.585, z, s)
            k.add('gear_dark', cplib.place(prim_rbox((0.060, 0.062, 0.020), (0, 0, 0.004), r=0.006, n=1), F), sharp=30)
            k.add('steel', cplib.place(prim_cylinder(0.0085, 0.0085, 0.074, n=10, axis='Y', center=(0.03 * s, -0.037, 0.016)), F))
        dispenser(k, -4.55, 1.10, s)


def belly(k):
    """Cargo hook in its well, tie-down rings, drain masts."""
    def zb(y):
        return hull.fuse_params(y)[0]
    y = -0.05
    k.add('black', prim_rbox((0.50, 0.60, 0.02), (0, y, zb(y) - 0.002), r=0.008, n=1), sharp=30)
    k.add('gear_dark', lathe([(0.0, 0.0), (0.085, 0.0), (0.085, -0.03), (0.055, -0.045), (0.050, -0.10), (0.0, -0.10)], n=20, axis='Z', center=(0, y, zb(y))), sharp=30)
    k.add('steel', prim_tube(curve([(0, y, zb(y) - 0.09), (0, y - 0.035, zb(y) - 0.15), (0, y + 0.01, zb(y) - 0.215), (0, y + 0.075, zb(y) - 0.205), (0, y + 0.095, zb(y) - 0.155)], 12),
                             list(np.linspace(0.024, 0.014, 12)), n=10), sharp=70)
    k.add('gear_dark', prim_tube([(0.0, y + 0.10, zb(y) - 0.145), (0.0, y - 0.01, zb(y) - 0.105)], 0.009, n=8), sharp=60)
    for x, yy in ((0.62, 2.55), (-0.62, 2.55), (0.62, -1.05), (-0.62, -1.05)):
        k.add('steel', prim_torus(0.026, 0.0055, n=16, m=6, axis='X', center=(x, yy, zb(yy) + 0.015)))
    for x, yy, L in ((0.20, -2.45, 0.09), (-0.16, -2.70, 0.075), (0.12, -3.60, 0.08)):
        k.add('gear_dark', prim_tube([(x, yy, zb(yy) + 0.02), (x, yy - 0.02, zb(yy) - L)], 0.010, n=8))


def build_details(M, root):
    k = Kit(M)
    build_gear(M, root, k)
    wipers(k)
    sensors(k)
    side_hardware(k)
    belly(k)
    light_housings(k)
    ob = k.ob('details', 0.66, ('steel',))
    ob['parts'] = 'details'
    ob.parent = root
    build_lights(M, root)
    return ob


# ------------------------------------------------------------------------------------------------ lights
NAV = (1.412, 2.16, 0.590)                      # on the drag-beam fairings
BEACON_TOP = (-0.115, -9.62, 3.86)
BEACON_BOTTOM_Y = -4.95
TAIL_LIGHT = (0.0, -10.705, 3.36)
LANDING_Y, TAXI_Y = 3.98, 2.35


def light_housings(k):
    """Housings of the lights (the lenses are separate emissive meshes)."""
    k.add('gear_dark', lathe([(0.0, -0.095), (0.050, -0.095), (0.050, -0.055), (0.043, -0.045), (0.0, -0.045)], n=18, axis='Z', center=BEACON_TOP), sharp=30)
    zb = hull.fuse_params(BEACON_BOTTOM_Y)[0]
    k.add('gear_dark', lathe([(0.0, 0.02), (0.055, 0.02), (0.055, -0.012), (0.036, -0.020), (0.034, -0.066), (0.0, -0.066)], n=18, axis='Z', center=(0, BEACON_BOTTOM_Y, zb)), sharp=30)
    k.add('gear_dark', lathe([(0.0, 0.05), (0.030, 0.045), (0.032, 0.0), (0.028, -0.008), (0.0, -0.008)], n=14, axis='Y', center=TAIL_LIGHT), sharp=30)
    for y, r in ((LANDING_Y, 0.098), (TAXI_Y, 0.105)):
        prof = [(0.0, 0.03), (r * 1.18, 0.03), (r * 1.18, -0.010), (r * 1.10, -0.016), (r, -0.020), (r, -0.052), (r * 0.93, -0.058), (r * 0.90, -0.050), (0.0, -0.046)]
        k.add('gear_dark', lathe(prof, n=26, axis='Z', center=(0, y, hull.fuse_params(y)[0])), sharp=30)


def build_lights(M, root):
    """Light empties (contract names) + small emissive lens meshes."""
    def zb(y):
        return hull.fuse_params(y)[0]

    def dome(r, h):
        return [(r, 0.0), (r * 0.99, h * 0.45), (r * 0.86, h * 0.78), (r * 0.5, h * 0.96), (0.0, h)]
    specs = [('light_nav_L', (-NAV[0], NAV[1], NAV[2]), M['light_red'], ('X', -1)),
             ('light_nav_R', NAV, M['light_green'], ('X', 1)),
             ('light_tail', (TAIL_LIGHT[0], TAIL_LIGHT[1] - 0.02, TAIL_LIGHT[2]), M['light_white'], ('Y', -1)),
             ('light_beacon_top', BEACON_TOP, M['light_red'], ('Z', 1)),
             ('light_beacon_bottom', (0.0, BEACON_BOTTOM_Y, zb(BEACON_BOTTOM_Y) - 0.115), M['light_red'], ('Z', -1))]
    for name, p, mat, (ax, sg) in specs:
        empty(name, p, parent=root, size=0.1)
        if 'beacon' in name:
            prof, off = dome(0.040, 0.088), 0.046
        elif 'tail' in name:
            prof, off = dome(0.026, 0.034), 0.012
        else:
            prof, off = dome(0.034, 0.040), 0.014
        v, f = lathe([(r, sg * (a - off)) for r, a in prof], n=18, axis=ax, center=p)
        o = new_mesh_obj(f'lens_{name[6:]}', v, f, mat, smooth=True, sharp_deg=80)
        o.parent = root
    # landing light under the nose (points forward-down, local -Z three = +Y blender), searchlight behind it
    empty('light_landing', (0.0, LANDING_Y, zb(LANDING_Y) - 0.05), rot=(math.radians(-22), 0, 0), parent=root, size=0.15, kind='SINGLE_ARROW')
    v, f = lathe([(0.088, 0.0), (0.05, -0.006), (0.0, -0.008)], n=22, axis='Z', center=(0.0, LANDING_Y, zb(LANDING_Y) - 0.050))
    o = new_mesh_obj('lens_landing', v, f, M['light_white'], smooth=True)
    o.parent = root
    empty('light_taxi', (0.0, TAXI_Y, zb(TAXI_Y) - 0.05), rot=(math.radians(-40), 0, 0), parent=root, size=0.15, kind='SINGLE_ARROW')
