"""Landing gear: twin-wheel main gears (retract inboard into the belly), nose gear (retracts forward), doors, bays.

AC data: nose gear 5.07 m aft of the nose, wheelbase 12.64 m, track 7.59 m, main wheel spacing 0.93 m, nose wheel
spacing 0.50 m, tyres 46x17R20 (main) / 30x8.8R15 (nose). Main gear door hinge 0.49 m off the centreline, door span
1.76 m, 1.83 m long starting 16.36 m aft of the nose. Static axle heights from the tyre radius minus deflection.

Node conventions (rig in src/aircraft/a320neo/model.js):
  gear_main_L/R  pivot at the trunnion, local frame = world; retraction = rotation about local Y (Blender) = fore-aft.
  gear_main_L/R_piston  child, slides along local Z (strut compression); wheels are its children (spin about X).
  gear_main_L/R_stay_up / _stay_lo   folding side stay (two-link IK in the rig); _lock  its lock stay, hinged on the leg.
  *_tl_up / _tl_lo / _tl_end   torque links: upper arm on the leg (nose: on gear_nose_steer, the collar that turns with the
  wheels), lower arm its child, end marker on the piston; the rig opens and closes them with the stroke.
  gear_door_main_L/R   hinge along Y at 0.49 m from the centreline.
  gear_nose  pivot at the trunnion; retraction = rotation about local X.  gear_nose_piston, wheel_nose_L/R.
  gear_door_nose_fwd_L/R, gear_door_nose_aft_L/R   hinged along Y at the bay edges.
"""
import math
import numpy as np
import bpy
from mathutils import Matrix, Vector
import geo
import layout as LY

ZG = -LY.Z_GROUND
MLG = dict(y=LY.MLG_Y, s=LY.MLG_S, z_trun=-0.66, r_tire=LY.MLG_TIRE_D / 2, w_tire=LY.MLG_TIRE_W, dy=LY.MLG_WHEEL_DY)
MLG['z_axle'] = ZG + MLG['r_tire'] - 0.024
NLG = dict(s_trun=4.85, z_trun=-1.35, s_axle=LY.NLG_S, r_tire=LY.NLG_TIRE_D / 2, w_tire=LY.NLG_TIRE_W, dy=LY.NLG_WHEEL_DY)
NLG['z_axle'] = ZG + NLG['r_tire'] - 0.012
# Stowed, the strut lies inside the 0.4 m thick wing root: the pivot sits at mid-thickness and the leg stops 7 deg short
# of level, along the lower skin (dihedral). Angle and hinge axis are the rig's (model.js MLG_RETRACT, mainAxis).
MLG_RETRACT_DEG = 83.0
MLG_AXIS_X = 0.063          # the hinge runs slightly inboard towards the front
MLG_STAY = dict(y=2.20, z=-0.82, lug=1.30, f=0.425)    # anchor in the wing root, lug below the pivot, upper link / length
LEG_DOOR = dict(y0=2.215, y1=3.955, s0=17.38, s1=17.90)  # stowed: flush with the lower skin of the wing root (wing.leg_bay)
NLG_RETRACT_DEG = 95.0
MAIN_DOOR = LY.MAIN_DOOR
LEG_SLOT = dict(s0=17.37, s1=17.91, z_top=-0.66)       # side of the belly between the door and the wing bay: the swinging leg passes here
NOSE_BAY = dict(s0=2.30, s1=5.35, y=0.37, s_split=4.52)


def Yw(s):
    return geo.S_CG - s


# ------------------------------------------------------------------------------------------------ wheels

RIM = 0.52                 # rim radius / tyre radius
# Half section of a tyre: (axial / half width, height from the rim to the crown). It starts under the rim flange.
TIRE_HALF = [(0.78, -0.05), (0.88, 0.10), (0.94, 0.36), (0.93, 0.60), (0.86, 0.80), (0.71, 0.925), (0.47, 0.985)]
GROOVES = (0.16, 0.50)     # tread grooves on each side of the crown (axial / half width)

# paints of the vertex-coloured parts, linear
PAINT, WHITE, STEEL = (0.50, 0.51, 0.52), (0.74, 0.75, 0.75), (0.27, 0.27, 0.28)
DARK, BLACK, ALU = (0.055, 0.055, 0.06), (0.012, 0.012, 0.013), (0.60, 0.60, 0.61)
BEIGE, RED, YELLOW = (0.50, 0.46, 0.39), (0.42, 0.03, 0.02), (0.60, 0.42, 0.05)
PRIMER, BAY = (0.42, 0.44, 0.38), (0.21, 0.225, 0.19)


def full():
    return geo.DETAIL >= 0.6


def tire_profile(r, w):
    """(x_axial, radius) of a tyre cross-section from rim to rim: sidewalls down to the bead, bulge, rounded shoulders, grooves."""
    rim = r * RIM
    half = [(x, rim + (r - rim) * h) for x, h in TIRE_HALF]
    if full():
        out = []
        crown = lambda x: float(np.interp(x, [0.0, 0.47, 0.71], [r, half[-1][1], half[-2][1]]))
        g = 0.013 / w * 2                               # 13 mm wide, 9 mm deep
        for x in GROOVES[::-1]:
            out += [(x + g, crown(x + g)), (x + g * 0.6, crown(x) - 0.009), (x - g * 0.6, crown(x) - 0.009), (x - g, crown(x - g))]
        half = [h for h in half if h[0] > GROOVES[1] + g] + out
    half = [(w / 2 * x, rr) for x, rr in half]
    return [(-x, rr) for x, rr in half] + [(0.0, r)] + half[::-1]


def ringed(name, rows, n, center, col, mat, face):
    """Disc of revolution about X from (x, radius, colour) rows; the colour holds from its row to the next. face: +-1, the side it faces."""
    o = geo.revolve(name, [(x, rr) for x, rr, _ in rows], n=n, axis_origin=center, axis='X', col=col, mat=mat)
    _orient_out(o, center, 'X', axial_sign=face)
    return geo.tint(o, np.repeat([c for _, _, c in rows[:-1]], n, axis=0))


def wheel(name, center, r, w, col, mats, side_out=1, main=True):
    """Tyre and hub. Main: beige rim with a ring of holes round the grille of the brake fan; nose: white, bolted."""
    cx, cy, cz = center
    tire = geo.revolve(name + '_t', tire_profile(r, w), n=geo.NS(44, 6), axis_origin=center, axis='X', col=col, mat=mats['tire'])
    _orient_out(tire, center, 'X')
    R, H = r * RIM, w / 2
    hub = mats['hub']
    if not full():
        prof = [(H * 0.86, R), (H * 0.80, R * 0.93), (H * 0.6, R * 0.90), (H * 0.45, R * 0.55), (H * 0.40, R * 0.22), (H * 0.42, 0.0)]
        parts = []
        for sgn in (1, -1):
            h = geo.revolve(name + '_h', [(sgn * x, rr) for x, rr in prof], n=geo.NS(28, 6), axis_origin=center, axis='X', col=col, mat=hub)
            _orient_out(h, center, 'X', axial_sign=-sgn)    # the dish on the -x side faces -x
            parts.append(h)
    else:
        n, f = 40, side_out
        paint = BEIGE if main else WHITE
        edge = tuple(0.72 * c for c in paint)
        if main:
            rows = [(.86, 1.0, paint), (.90, .975, paint), (.86, .935, edge), (.70, .89, paint), (.56, .84, paint), (.52, .56, edge), (.60, .545, STEEL),
                    (.62, .50, STEEL), (.58, .485, BLACK), (.55, .20, STEEL), (.66, .19, ALU), (.68, .10, ALU), (.68, 0.0, ALU)]
        else:
            rows = [(.86, 1.0, paint), (.92, .97, paint), (.86, .925, edge), (.66, .87, paint), (.56, .80, paint), (.62, .55, paint), (.66, .50, edge),
                    (.84, .44, paint), (.88, .40, paint), (.90, 0.0, paint)]
        parts = [ringed(name + '_h', [(f * H * x, R * rr, c) for x, rr, c in rows], n, center, col, hub, f),
                 ringed(name + '_b', [(-f * H * x, R * rr, c) for x, rr, c in ((.86, 1.0, edge), (.84, .93, STEEL), (.40, .88, DARK), (.34, .30, DARK), (.34, 0.0, DARK))],
                        n, center, col, hub, -f)]
        at = lambda k, rr, x, m: (cx + f * H * x, cy + R * rr * math.cos(2 * math.pi * k / m), cz + R * rr * math.sin(2 * math.pi * k / m))
        m = 16 if main else 8
        for k in range(m):                                  # holes, bolts
            p = np.array(at(k, .70 if main else .665, .545 if main else .60, m))
            q = p + [f * (0.004 if main else 0.016), 0, 0]
            parts.append(geo.tint(geo.cylinder(name + '_o', p - [f * 0.01, 0, 0], q, R * (.052 if main else .036), n=7, col=col, mat=hub), BLACK if main else STEEL))
        if main:
            for k in range(6):                              # spokes of the fan guard
                a = 2 * math.pi * k / 6
                rot = np.array(Matrix.Rotation(a, 3, 'X'))
                parts.append(geo.tint(geo.box(name + '_s', at(k, .345, .60, 6), (0.010, R * 0.31, R * 0.075), col=col, mat=hub, rot=rot), STEEL))
            parts.append(geo.tint(ringed(name + '_g', [(f * H * .595, R * .36, STEEL), (f * H * .595, R * .335, STEEL)], 24, center, col, hub, f), STEEL))
        else:
            for a in (0.5, 3.6):                            # valve and tyre-pressure sensor
                p = np.array([cx + f * H * .70, cy + R * .74 * math.cos(a), cz + R * .74 * math.sin(a)])
                parts.append(geo.tint(geo.box(name + '_v', p, (0.02, 0.035, 0.018), col=col, mat=hub), YELLOW if a < 1 else DARK))
    o = geo.join([tire] + parts, name)
    geo.set_origin(o, center)
    return o


def _orient_out(o, center, axis, axial_sign=0):
    me = o.data
    me.update()
    nrm = np.zeros(len(me.polygons) * 3)
    cen = np.zeros(len(me.polygons) * 3)
    me.polygons.foreach_get('normal', nrm)
    me.polygons.foreach_get('center', cen)
    nrm = nrm.reshape(-1, 3)
    d = cen.reshape(-1, 3) - np.array(center)
    if axis == 'X':
        d[:, 0] = d[:, 0] * (1 if axial_sign == 0 else 0) + (axial_sign * 1.0 if axial_sign else 0)
    if np.einsum('ij,ij->i', nrm, d).sum() < 0:
        geo.flip_normals(o)


# ------------------------------------------------------------------------------------------------ main gear

def beam(name, p0, p1, w0, w1, t, col, mat, across=(0, 1, 0)):
    """Flat bar from p0 to p1: width w0..w1 in the plane normal to `across`, thickness t along it."""
    p0, p1, a = np.asarray(p0, float), np.asarray(p1, float), np.asarray(across, float)
    d = (p1 - p0) / np.linalg.norm(p1 - p0)
    a = a - d * (a @ d)
    a /= np.linalg.norm(a)
    n = np.cross(d, a)
    v = [p + n * sn * w / 2 + a * sa * t / 2 for p, w in ((p0, w0), (p1, w1)) for sn, sa in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    o = geo.mesh_object(name, np.array(v), [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], col=col, mat=mat, smooth=False,
                        loop_uvs=np.zeros((24, 2)))
    geo.orient_outward_simple(o)
    return o


def scissor(name, hinge, apex, wide, col, mat, paint):
    """One arm of a torque link: two legs from a wide hinge to the apex pin, joined by a thin web."""
    h, a = np.asarray(hinge, float), np.asarray(apex, float)
    x = np.array([1.0, 0, 0])
    parts = [beam(name, h + x * sx * wide / 2, a + x * sx * 0.028, 0.075, 0.05, 0.026, col, mat, across=x) for sx in (-1, 1)]
    parts.append(beam(name, h + (a - h) * 0.45, a, 0.02, 0.02, wide * 0.42, col, mat, across=x))
    parts.append(geo.cylinder(name, h - x * (wide / 2 + 0.02), h + x * (wide / 2 + 0.02), 0.030, n=10, col=col, mat=mat))
    o = geo.tint(geo.join(parts, name), paint)
    pin = geo.tint(geo.cylinder(name, a - x * 0.06, a + x * 0.06, 0.022, n=8, col=col, mat=mat), STEEL)
    return geo.join([o, pin], name)


def torque_links(tag, up, lo, wide, apex_dir, length, col, mat, paint, leg, piston):
    """Pair of torque links between the hinges `up` (on the leg) and `lo` (on the piston); the apex lies on the side apex_dir."""
    up, lo = np.asarray(up, float), np.asarray(lo, float)
    half = np.linalg.norm(lo - up) / 2
    d = (lo - up) / (2 * half)
    n = np.asarray(apex_dir, float)
    n = n - d * (n @ d)
    apex = (up + lo) / 2 + n / np.linalg.norm(n) * math.sqrt(length ** 2 - half ** 2)
    a = scissor(tag + '_tl_up', up, apex, wide, col, mat, paint)
    geo.set_origin(a, up)
    geo.parent_keep(a, leg)
    b = scissor(tag + '_tl_lo', lo, apex, wide, col, mat, paint)
    geo.set_origin(b, apex)
    geo.parent_keep(b, a)
    geo.empty(tag + '_tl_end', tuple(lo), col, parent=piston, size=0.05)


def main_gear(side, col, mats):
    tag = 'R' if side > 0 else 'L'
    y = MLG['y'] * side
    Ys = Yw(MLG['s'])
    zt, za = MLG['z_trun'], MLG['z_axle']
    T = (y, Ys, zt)
    G, C = mats['gear'], mats['gear_chrome']
    parts, FULL = [], full()
    P = lambda dx, dy, z: np.array([y + side * dx, Ys + dy, z])       # dx outboard, dy forward of the strut
    add = lambda o, c=PAINT: parts.append(geo.tint(o, c))
    # main fitting with its trunnion: a head aft, an arm and a diagonal forward
    if FULL:
        L0, L1 = zt + 0.10, za + 0.60
        rows = [(L0, 0.0, PAINT), (L0, 0.095, PAINT), (L0 - 0.02, 0.112, PAINT)]
        for k, z in enumerate((zt - 0.42, zt - 0.66, zt - 1.02, zt - 1.46, zt - 1.72)):          # clamps round the strut
            r = 0.114 + 0.004 * k
            rows += [(z + 0.022, r, STEEL), (z + 0.020, r + 0.012, STEEL), (z - 0.020, r + 0.012, STEEL), (z - 0.022, r, PAINT)]
        rows += [(L1 + 0.16, 0.130, PAINT), (L1 + 0.13, 0.152, PAINT), (L1 + 0.02, 0.152, STEEL), (L1, 0.140, STEEL), (L1, 0.0, STEEL)]
        n = 24
        o = geo.revolve('mf', [(z - zt, r) for z, r, _ in rows], n=n, axis_origin=T, axis='Z', col=col, mat=G)
        geo.orient_outward_simple(o)
        parts.append(geo.tint(o, np.repeat([c for _, _, c in rows[:-1]], n, axis=0)))
        add(geo.cylinder('tr', P(0, 0.42, zt), P(0, -0.17, zt), 0.090, n=16, col=col, mat=G))
        add(geo.cylinder('trc', P(0, -0.165, zt), P(0, -0.182, zt), 0.062, n=14, col=col, mat=G), (0.07, 0.06, 0.12))
        add(beam('dg', P(0, 0.38, zt - 0.02), P(0, 0.06, zt - 0.60), 0.12, 0.15, 0.085, col, G, across=(1, 0, 0)))
        # side-stay lug: fork and pin
        zl = zt - MLG_STAY['lug']
        for sy in (-1, 1):
            add(beam('lug', P(-0.06, sy * 0.052, zl + 0.05), P(-0.19, sy * 0.052, zl), 0.20, 0.11, 0.024, col, G))
        add(geo.cylinder('pin', P(-0.14, -0.085, zl), P(-0.14, 0.085, zl), 0.030, n=10, col=col, mat=G), STEEL)
        add(beam('lug2', P(-0.05, 0, zt - 0.35), P(-0.15, 0, zt - 0.35), 0.10, 0.07, 0.05, col, G))
        # hydraulic and electric lines down the back of the strut
        for k, (a, r, c) in enumerate(((-0.75, .010, ALU), (-0.55, .008, ALU), (-0.36, .013, BLACK), (-0.12, .010, ALU), (0.10, .013, BLACK), (0.34, .008, ALU), (0.55, .010, DARK))):
            q = [P(math.sin(a) * rr, -math.cos(a) * rr, z) for rr, z in ((0.10, zt - 0.12), (0.142, zt - 0.34), (0.144, zt - 1.0 - 0.05 * k), (0.150, L1 + 0.24), (0.172, L1 + 0.10))]
            add(geo.tube('line', q, r, n=5, col=col, mat=G), c)
        add(geo.box('jb', P(0.02, -0.185, L1 + 0.09), (0.20, 0.07, 0.15), col=col, mat=G), DARK)
        for dz, h, c in ((0.42, 0.10, WHITE), (0.30, 0.055, RED), (0.20, 0.07, STEEL)):              # placards on the front
            add(beam('pl', P(-0.02, 0.129, L1 + dz + h / 2), P(-0.02, 0.129, L1 + dz - h / 2), 0.085, 0.085, 0.012, col, G), c)
    else:
        add(geo.cylinder('mf', (y, Ys, zt + 0.05), (y, Ys, za + 0.95), 0.135, 0.125, n=geo.NS(20, 6), col=col, mat=G))
        add(geo.cylinder('tr', (y, Ys + 0.42, zt), (y, Ys - 0.17, zt), 0.085, n=geo.NS(14, 6), col=col, mat=G))
    parts.append(leg_fairing(side, col, mats))
    leg = geo.join(parts, f'gear_main_{tag}')
    geo.set_origin(leg, T)
    # piston (slides): chrome tube, axle, brakes with their hoses, wheels as children
    parts = [geo.cylinder('pist', (y, Ys, za + 1.00), (y, Ys, za + 0.10), 0.098, n=geo.NS(20, 6), col=col, mat=C)]
    add(geo.cylinder('axle', (y - 0.62, Ys, za), (y + 0.62, Ys, za), 0.072, n=geo.NS(16, 6), col=col, mat=G), STEEL)
    if FULL:
        o = geo.revolve('fork', [(0.24, 0.0), (0.24, 0.112), (0.20, 0.125), (0.10, 0.128), (0.0, 0.140), (-0.09, 0.115), (-0.13, 0.055), (-0.17, 0.05), (-0.17, 0.0)], n=18,
                        axis_origin=(y, Ys, za), axis='Z', col=col, mat=G)
        geo.orient_outward_simple(o)
        add(o, (0.13, 0.13, 0.135))
        for sx in (-1, 1):
            X = lambda d: d * sx * side                                # P() counts outboard
            add(geo.cylinder('brk', P(X(0.215), 0, za), P(X(0.36), 0, za), 0.215, 0.235, n=24, col=col, mat=G), DARK)
            add(geo.cylinder('brh', P(X(0.165), 0, za), P(X(0.22), 0, za), 0.135, 0.165, n=16, col=col, mat=G), STEEL)
            for k in range(7):                                          # brake pistons
                a = 2 * math.pi * (k + 0.5) / 7
                c = P(X(0.19), 0.178 * math.cos(a), za + 0.178 * math.sin(a))
                add(geo.cylinder('bp', c, c + [sx * 0.035, 0, 0], 0.026, n=7, col=col, mat=G), STEEL)
            for k in range(4):                                          # hoses from the junction box round to the brake
                d = 0.10 + 0.032 * k
                q = [P(X(0.03 + 0.02 * k), -0.18, za + 0.90), P(X(0.04 + 0.022 * k), -0.185, za + 0.66), P(X(d), -0.20 - 0.012 * k, za + 0.46), P(X(d + 0.05), -0.235 - 0.02 * k, za + 0.20),
                     P(X(d + 0.06), -0.225 - 0.02 * k, za - 0.02), P(X(0.20), -0.15, za - 0.10)]
                add(geo.tube('hose', q, 0.0115, n=5, col=col, mat=G, bend=3), BLACK if k % 3 else STEEL)
            add(geo.box('hc', P(X(0.165), -0.245, za + 0.16), (0.13, 0.02, 0.022), col=col, mat=G), STEEL)
    else:
        add(geo.cylinder('fork', (y, Ys, za + 0.16), (y, Ys, za - 0.05), 0.13, 0.10, n=geo.NS(16, 6), col=col, mat=G))
    piston = geo.join(parts, f'gear_main_{tag}_piston')
    geo.set_origin(piston, (y, Ys, za))
    geo.parent_keep(piston, leg)
    for k, dy in (('in', -side * MLG['dy']), ('out', side * MLG['dy'])):
        c = (y + dy, Ys, za)
        w = wheel(f'wheel_main_{tag}_{k}', c, MLG['r_tire'], MLG['w_tire'], col, mats, side_out=(1 if dy > 0 else -1))
        geo.parent_keep(w, piston)
    if FULL:
        torque_links(f'gear_main_{tag}', P(0, 0.165, za + 0.67), P(0, 0.150, za + 0.06), 0.20, (0, 1, 0), 0.445, col, G, PAINT, leg, piston)
    # folding side stay: A on the structure (inboard), B on the leg lug; it folds downwards
    A = np.array([side * MLG_STAY['y'], Ys, MLG_STAY['z']])
    B = np.array([y - side * 0.14, Ys, zt - MLG_STAY['lug']])
    L = np.linalg.norm(B - A)
    L1 = MLG_STAY['f'] * L
    e = (B - A) / L
    knee = A + e * L1
    pin = lambda c, w, r=0.052: geo.cylinder('boss', c - [0, w, 0], c + [0, w, 0], r, n=14, col=col, mat=G)
    if FULL:
        parts = []                                                     # upper arm: two plates, the springs of the lock between them
        for sy in (-1, 1):
            add(beam('su', A + [0, sy * 0.055, 0], knee + [0, sy * 0.055, 0], 0.10, 0.135, 0.022, col, G))
        for t0, t1, r, c in ((0.10, 0.86, 0.022, STEEL), (0.10, 0.45, 0.034, DARK)):
            add(geo.cylinder('sp', A + e * L1 * t0, A + e * L1 * t1, r, n=8, col=col, mat=G), c)
        add(pin(A, 0.085))
        add(pin(knee, 0.080, 0.066))
        add(pin(knee, 0.092, 0.030), STEEL)
        up = geo.join(parts, f'gear_main_{tag}_stay_up')
        parts = []                                                     # lower arm: one deep I-beam
        add(beam('sl', knee, B, 0.140, 0.095, 0.030, col, G))
        nrm = np.cross(e, [0, 1.0, 0])
        for sn in (-1, 1):
            add(beam('fl', knee + e * 0.05 + nrm * sn * 0.066, B - e * 0.05 + nrm * sn * 0.046, 0.016, 0.016, 0.082, col, G))
        add(pin(B, 0.040))
        lo = geo.join(parts, f'gear_main_{tag}_stay_lo')
    else:
        up = geo.cylinder(f'gear_main_{tag}_stay_up', A, knee, 0.055, 0.05, n=geo.NS(12, 6), col=col, mat=G)
        lo = geo.cylinder(f'gear_main_{tag}_stay_lo', knee, B, 0.05, 0.045, n=geo.NS(12, 6), col=col, mat=G)
    geo.set_origin(up, A)
    geo.set_origin(lo, knee)
    geo.parent_keep(lo, up)
    geo.empty(f'gear_main_{tag}_stay_end', tuple(B), col, parent=leg, size=0.05)
    if FULL:                                                           # lock stay: from the leg to the knee
        E = P(-0.14, 0, zt - 0.35)
        d = knee - E
        parts = []
        m = E + d * 0.52
        add(geo.cylinder('l1', E, m, 0.026, 0.022, n=8, col=col, mat=G))
        add(geo.cylinder('l2', m, knee - d * 0.05, 0.022, 0.026, n=8, col=col, mat=G))
        add(pin(m, 0.05, 0.034), STEEL)
        add(pin(E, 0.055, 0.038), STEEL)
        add(geo.cylinder('la', E + [0, 0.05, -0.03], m + [0, 0.05, -0.03], 0.017, n=6, col=col, mat=G), DARK)
        lock = geo.join(parts, f'gear_main_{tag}_lock')
        geo.set_origin(lock, E)
        geo.parent_keep(lock, leg)
    # main door (belly), hinged along Y at 0.49 m from the centreline
    dr = main_door(side, col, mats)
    return dict(leg=leg, piston=piston, stay_up=up, stay_lo=lo, door=dr, A=A, B=B, L1=L1, L2=L - L1)


def wing_lower_z(y, s):
    """Lower surface height of the wing (incl. flap) at span |y| and station s."""
    import wing as WG
    fr = WG.wing_frame(abs(y))
    x = float(np.clip((s - fr['le']) / fr['c'], 0.0, 1.0))
    return float(WG.surf(fr, x, False)[2])


def leg_fairing(side, col, mats):
    """Leg door: designed in its stowed pose as a patch flush with the wing-root lower surface (LEG_DOOR), then rotated to the
    extended pose about the trunnion (so gear-up closes it flush). Its inner side carries ribs and the links to the strut."""
    y = MLG['y'] * side
    Ys = Yw(MLG['s'])
    D = LEG_DOOR
    q = lambda yy, s, dz=0.0: np.array([side * yy, Yw(s), wing_lower_z(yy, s) + dz])
    ys, ss = np.linspace(D['y0'], D['y1'], geo.NS(9, 4)), np.linspace(D['s0'], D['s1'], geo.NS(5, 3))
    out = np.array([[q(yy, s) for yy in ys] for s in ss])
    parts = []
    for dz, inside in ((-0.006, False), (0.020, True)):
        o = geo.grid_mesh('legdoor', out + [0, 0, dz], closed=False, col=col, mat=mats['leg_door'], auto_orient=False)
        nz = sum(p.normal.z for p in o.data.polygons)
        if (nz > 0) != inside:
            geo.flip_normals(o)
        parts.append(geo.tint(o, PRIMER if inside else (0.57, 0.585, 0.60), sky=not inside))
    add = lambda o, c=PRIMER: parts.append(geo.tint(o, c))
    M = mats['leg_door']
    corner = [(D['y0'], D['s0']), (D['y1'], D['s0']), (D['y1'], D['s1']), (D['y0'], D['s1'])]
    for (ya, sa), (yb, sb) in zip(corner, corner[1:] + corner[:1]):         # edges
        add(beam('rim', q(ya, sa, 0.008), q(yb, sb, 0.008), 0.022, 0.022, 0.010, col, M, across=(0, 1, 0) if sa == sb else (1, 0, 0)), DARK)
    if full():
        for yy in np.linspace(D['y0'] + 0.12, D['y1'] - 0.30, 6):
            add(beam('rib', q(yy, D['s0'] + 0.03, 0.04), q(yy, D['s1'] - 0.03, 0.04), 0.045, 0.045, 0.022, col, M, across=(1, 0, 0)))
        for s in (D['s0'] + 0.05, D['s1'] - 0.05):
            add(beam('str', q(D['y0'] + 0.04, s, 0.035), q(D['y1'] - 0.12, s, 0.035), 0.035, 0.035, 0.018, col, M))
        for yy in (2.62, 3.10, 3.50):                                      # links to the strut
            for s in (17.58, 17.80):
                r = np.array([side * yy, Yw(MLG['s'] + (0.06 if s > 17.7 else -0.06)), MLG['z_trun'] - 0.11 - (MLG['y'] - yy) * math.tan(math.radians(90 - MLG_RETRACT_DEG))])
                add(geo.cylinder('rod', q(yy, s, 0.03), r, 0.014, n=6, col=col, mat=M), STEEL)
    o = geo.join(parts, 'legdoor')
    # stowed -> extended: inverse of the retraction rotation (about the trunnion axis)
    ang = -math.radians(MLG_RETRACT_DEG) * side     # gear_main_R retracts by +angle about +Y (Blender)
    T = Vector((y, Ys, MLG['z_trun']))
    R = Matrix.Translation(T) @ Matrix.Rotation(ang, 4, Vector((side * MLG_AXIS_X, 1.0, 0.0))) @ Matrix.Translation(-T)
    o.data.transform(R)
    o.data.update()
    return o


def door_panel(name, P, t, col, outer, inner, uv=None, inward=(0, 0, 1)):
    """Door from the grid P of its outer surface: skin flush with the fuselage, inner sheet t above it, sharp rim. The skin keeps its own
    smooth shading, so that the closed door does not stand out from the surface round it."""
    n = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    n *= 1 if (n @ np.array(inward)).mean() > 0 else -1
    skin = geo.grid_mesh(name, P, closed=False, col=col, mat=outer, auto_orient=False, uv=uv)
    back = geo.grid_mesh(name, P + n * t, closed=False, col=col, mat=inner, auto_orient=False)
    for o, up in ((skin, False), (back, True)):
        if (sum(np.array(f.normal) @ np.array(inward) for f in o.data.polygons) > 0) != up:
            geo.flip_normals(o)
    edge = [(i, 0) for i in range(len(P))] + [(len(P) - 1, j) for j in range(1, P.shape[1])]
    edge += [(i, P.shape[1] - 1) for i in range(len(P) - 2, -1, -1)] + [(0, j) for j in range(P.shape[1] - 2, 0, -1)]
    a = np.array([P[e] for e in edge])
    b = a + np.array([n[e] for e in edge]) * t
    rim = geo.grid_mesh(name, np.array([a, b]), closed=True, col=col, mat=inner, smooth=False)
    mid = P.reshape(-1, 3).mean(0)
    if sum((np.array(f.center) - mid) @ np.array(f.normal) for f in rim.data.polygons) < 0:
        geo.flip_normals(rim)
    geo.tint(skin, (1, 1, 1))
    return geo.join([skin, geo.tint(back, PRIMER), geo.tint(rim, (0.02, 0.02, 0.022))], name)      # (rubber seal)


def main_door(side, col, mats):
    """Door skin following the belly fairing bottom from the hinge (0.49 m) to the outer edge, s0..s1."""
    import fuselage as FU
    tag = 'R' if side > 0 else 'L'
    s0, s1 = MAIN_DOOR['s0'], MAIN_DOOR['s1']
    ys = np.linspace(MAIN_DOOR['y_hinge'], MAIN_DOOR['y_out'], geo.NS(13, 6))
    ss = np.linspace(s0, s1, geo.NS(8, 4))
    P = np.array([[(side * yy, Yw(s), belly_bottom_z(s, yy)) for yy in ys] for s in ss])

    o = door_panel(f'gear_door_main_{tag}', P, 0.025, col, mats['belly'], mats['gear_bay'], uv=np.array([[LY.belly_uv(s, side * yy) for yy in ys] for s in ss]))
    if full():
        # tongue at the outer edge, up the side of the belly to the wing: covers the slot of the leg
        top = lambda s, f: 0.01 + wing_lower_z(np.interp(f, np.arange(len(BY(s)[0])), BY(s)[0]), s)
        T, uv = [], []
        for s in np.linspace(LEG_SLOT['s0'] + 0.01, LEG_SLOT['s1'] - 0.01, 5):
            by, bz = BY(s)
            k, i = int(np.argmax(by)), np.arange(len(by))
            f0 = float(np.interp(MAIN_DOOR['y_out'], by[k:][::-1], i[k:][::-1]))
            f1 = next(f for f in np.arange(f0, 0, -0.05) if np.interp(f, i, bz) > top(s, f))
            fs = np.linspace(f0, f1, 9)
            T.append([(side * np.interp(f, i, by), Yw(s), np.interp(f, i, bz)) for f in fs])
            v = fs / (2 * (len(by) - 1))
            uv.append([(LY.belly_uv(s, 1.0)[0], a if side > 0 else 1 - a) for a in v])
        o = geo.join([o, door_panel('tongue', np.array(T), 0.025, col, mats['belly'], mats['gear_bay'], uv=np.array(uv), inward=(-side, 0, 0.3))], o.name)
        q = lambda yy, s, dz: np.array([side * yy, Yw(s), belly_bottom_z(s, yy) + dz])
        ribs = []
        for s in np.linspace(s0 + 0.12, s1 - 0.12, 6):
            for ya, yb in zip(ys[:-1:3], ys[3::3]):
                ribs.append(beam('rib', q(ya + 0.02, s, 0.045), q(yb, s, 0.045), 0.06, 0.06, 0.024, col, mats['gear_bay']))
        for yy in (ys[0] + 0.06, 0.5 * (ys[0] + ys[-1]), ys[-1] - 0.05):
            ribs.append(beam('str', q(yy, s0 + 0.04, 0.045), q(yy, s1 - 0.04, 0.045), 0.05, 0.05, 0.022, col, mats['gear_bay'], across=(1, 0, 0)))
        o = geo.join([o, geo.tint(geo.join(ribs, 'ribs'), PRIMER)], o.name)
    geo.set_origin(o, (side * MAIN_DOOR['y_hinge'], Yw(0.5 * (s0 + s1)), belly_bottom_z(0.5 * (s0 + s1), MAIN_DOOR['y_hinge'])))
    return o


def BY(s):
    import fuselage as FU
    return FU.belly_half(s)


def belly_bottom_z(s, y):
    """Belly fairing lower surface height at (s, |y|) - matches fuselage.belly_fairing()."""
    import fuselage as FU
    return FU.belly_z(s, abs(y))


# ------------------------------------------------------------------------------------------------ nose gear

def nose_gear(col, mats):
    sT, zt = NLG['s_trun'], NLG['z_trun']
    sA, za = NLG['s_axle'], NLG['z_axle']
    T = np.array([0.0, Yw(sT), zt])
    Aax = np.array([0.0, Yw(sA), za])
    LL = np.linalg.norm(Aax - T)
    d = (Aax - T) / LL
    f = np.cross(d, [1.0, 0, 0])                                       # forward, square to the strut
    f = f if f[1] > 0 else -f
    P = lambda t, x=0.0, a=0.0: T + d * t + f * a + np.array([x, 0, 0])   # t down the strut, x right, a forward
    G, C, FULL = mats['gear'], mats['gear_chrome'], full()
    parts = []
    add = lambda o, c=WHITE: parts.append(geo.tint(o, c))
    cyl = lambda a, b, r, n=10, r1=None: geo.cylinder('n', a, b, r, r1, n=geo.NS(n, 6), col=col, mat=G)
    add(cyl(P(-0.04), P(1.36), 0.088, 20, 0.084))
    add(cyl(P(0, -0.30), P(0, 0.30), 0.062, 12))
    lamp_t, turn_t = 1.02, 1.24
    if FULL:
        for t in (0.30, 0.56, 0.84):
            add(cyl(P(t - 0.02), P(t + 0.02), 0.098, 18), STEEL)
        for sx in (-1, 1):                                             # braces up to the trunnion
            add(beam('nb', P(0.02, sx * 0.24), P(0.52, sx * 0.05), 0.07, 0.09, 0.05, col, G, across=f))
        # steering jacks across the front of the strut, with their rods and hoses
        for sx, a in ((-1, 0.10), (1, 0.10)):
            add(cyl(P(1.30, sx * 0.30, a), P(1.30, sx * 0.07, a), 0.050, 12))
            add(cyl(P(1.30, sx * 0.315, a), P(1.30, sx * 0.30, a), 0.056, 12), STEEL)
            add(geo.box('nv', P(1.215, sx * 0.20, a), (0.13, 0.06, 0.055), col=col, mat=G), STEEL)
            add(geo.tube('nh', [P(0.30, sx * 0.05, -0.09), P(0.70, sx * 0.07, -0.10), P(1.05, sx * 0.12, -0.10), P(1.22, sx * 0.24, 0.0), P(1.24, sx * 0.24, a)], 0.010, n=5, col=col, mat=G, bend=2), BLACK)
        for x in (-0.03, 0.0, 0.03):
            add(geo.tube('nl', [P(0.10, x, -0.085), P(0.6, x, -0.098), P(1.30, x, -0.10)], 0.007, n=5, col=col, mat=G), ALU)
        add(beam('npl', P(0.66, 0, 0.088), P(0.76, 0, 0.088), 0.07, 0.07, 0.01, col, G, across=f), RED)
        add(beam('npl', P(1.33, 0.0, 0.155), P(1.37, 0.0, 0.155), 0.12, 0.12, 0.01, col, G, across=f), (0.05, 0.30, 0.10))
        # lamps: taxi and take-off above, the two runway turn-off lights below, turned outwards
        for t, r, x, ang in ((lamp_t, 0.088, 0.105, 0.0), (turn_t, 0.062, 0.185, 0.6)):
            for sx in (-1, 1):
                dr = f * math.cos(ang) + np.array([sx * math.sin(ang), 0, 0])
                a = 0.155 if ang == 0 else 0.17
                c = P(t, sx * x, a)
                add(cyl(c - dr * 0.075, c, r * 0.55, 14, r), STEEL)
                add(cyl(c, c + dr * 0.012, r, 14), DARK)
                parts.append(geo.cylinder('nlens', c + dr * 0.008, c + dr * 0.016, r * 0.86, n=14, col=col, mat=mats['lens']))
            add(beam('nbr', P(t, -x, 0.10), P(t, x, 0.10), 0.05, 0.05, 0.03, col, G, across=f), STEEL)
    else:
        for x in (-0.10, 0.0, 0.10):
            parts.append(geo.cylinder('nlens', P(1.12, x, 0.19), P(1.12, x, 0.21), 0.035, n=6, col=col, mat=mats['lens']))
    leg = geo.join(parts, 'gear_nose')
    geo.set_origin(leg, T)
    # collar that turns with the wheels
    parts = []
    add(cyl(P(1.36), P(1.52), 0.108, 20))
    if FULL:
        add(cyl(P(1.355), P(1.385), 0.118, 20), STEEL)
        add(cyl(P(1.50), P(1.53), 0.100, 20), (0.45, 0.10, 0.03))
    steer = geo.join(parts, 'gear_nose_steer')
    geo.set_origin(steer, P(1.44))
    geo.parent_keep(steer, leg)
    parts = [geo.cylinder('npist', P(1.12), Aax - d * 0.10, 0.066, n=geo.NS(18, 6), col=col, mat=C)]
    add(cyl(Aax + [-0.36, 0, 0], Aax + [0.36, 0, 0], 0.045, 12), STEEL)
    if FULL:
        add(cyl(Aax - d * 0.20, Aax + d * 0.05, 0.078, 16, 0.090))
        add(cyl(Aax + [-0.12, 0, 0], Aax + [0.12, 0, 0], 0.075, 16))
        for sx in (-1, 1):                                             # towing lugs
            add(beam('tow', Aax + [sx * 0.05, 0, 0] + f * 0.05, Aax + [sx * 0.05, 0, 0] + f * 0.17, 0.09, 0.06, 0.022, col, G, across=(1, 0, 0)))
        add(cyl(Aax + [-0.075, 0, 0] + f * 0.15, Aax + [0.075, 0, 0] + f * 0.15, 0.018, 8), RED)
    else:
        add(geo.box('nfork', tuple(Aax + [0, 0, 0.06]), (0.16, 0.14, 0.16), col=col, mat=G))
    piston = geo.join(parts, 'gear_nose_piston')
    geo.set_origin(piston, Aax)
    geo.parent_keep(piston, leg)
    for tag, dx in (('L', -NLG['dy']), ('R', NLG['dy'])):
        w = wheel(f'wheel_nose_{tag}', (dx, Aax[1], Aax[2]), NLG['r_tire'], NLG['w_tire'], col, mats,
                  side_out=(1 if dx > 0 else -1), main=False)
        geo.parent_keep(w, piston)
    if FULL:                                                            # behind the strut
        torque_links('gear_nose', P(LL - 0.76, 0, -0.115), P(LL - 0.13, 0, -0.095), 0.13, -f, 0.45, col, G, WHITE, steer, piston)
    # drag brace: a fork from the bay structure forward (A) to the knee, one tube to the leg (B); folds when retracting
    A = np.array([0.0, Yw(3.70), -1.55])
    B = T + d * 1.20 + np.array([0, 0.09, 0])
    L = np.linalg.norm(B - A)
    L1 = 0.70
    knee = A + (B - A) * (L1 / L)
    X = np.array([1.0, 0, 0])
    if FULL:
        parts = []
        for sx in (-1, 1):
            add(cyl(A + X * sx * 0.22, knee + X * sx * 0.045, 0.034, 10))
        add(cyl(A - X * 0.27, A + X * 0.27, 0.040, 10))
        add(cyl(knee - X * 0.085, knee + X * 0.085, 0.046, 12), STEEL)
        add(cyl(A + (knee - A) * 0.55 - X * 0.12, A + (knee - A) * 0.55 + X * 0.12, 0.022, 8))
        up = geo.join(parts, 'gear_nose_brace_up')
        parts = []
        add(cyl(knee, B, 0.040, 12))
        add(cyl(B - X * 0.07, B + X * 0.07, 0.048, 12), STEEL)
        lo = geo.join(parts, 'gear_nose_brace_lo')
    else:
        up = geo.cylinder('gear_nose_brace_up', A, knee, 0.045, n=6, col=col, mat=G)
        lo = geo.cylinder('gear_nose_brace_lo', knee, B, 0.04, n=6, col=col, mat=G)
    geo.set_origin(up, A)
    geo.set_origin(lo, knee)
    geo.parent_keep(lo, up)
    geo.empty('gear_nose_brace_end', tuple(B), col, parent=leg, size=0.05)
    geo.empty('light_taxi', tuple(P(lamp_t, 0, 0.19)), col, parent=leg, size=0.1)
    for sx, tag in ((-1, 'L'), (1, 'R')):
        geo.empty(f'light_turnoff_{tag}', tuple(P(turn_t, sx * 0.20, 0.20)), col, parent=leg, size=0.1, rot=Matrix.Rotation(math.radians(-35 * sx), 3, 'Z'))
    doors = nose_doors(col, mats)
    return dict(leg=leg, piston=piston, brace_up=up, brace_lo=lo, A=A, B=B, L1=L1, L2=L - L1, doors=doors)


def nose_doors(col, mats):
    """Forward doors (s0..s_split) and aft doors (s_split..s1), each side hinged along Y at |y| = bay half width,
    skins follow the fuselage underside."""
    import fuselage as FU
    out = {}
    for part, (sa, sb) in (('fwd', (NOSE_BAY['s0'], NOSE_BAY['s_split'] - 0.01)), ('aft', (NOSE_BAY['s_split'] + 0.01, NOSE_BAY['s1']))):
        for side in (-1, 1):
            tag = 'R' if side > 0 else 'L'
            P = np.array([[(side * y, Yw(s), fuselage_bottom(s, y)) for y in np.linspace(0.005, NOSE_BAY['y'], 6)] for s in np.linspace(sa, sb, 8)])
            o = door_panel(f'gear_door_nose_{part}_{tag}', P, 0.02, col, mats['fuselage'], mats['gear_bay'])
            FU.fuselage_uv(o)
            if full():
                at = lambda s, y, dz: np.array([side * y, Yw(s), fuselage_bottom(s, y) + dz])
                rib = []
                for s in np.linspace(sa + 0.10, sb - 0.08, 6 if part == 'fwd' else 3):
                    rib.append(beam('rib', at(s, 0.03, 0.032), at(s, NOSE_BAY['y'] - 0.03, 0.024), 0.045, 0.045, 0.018, col, mats['gear_bay']))
                for y, h in ((0.03, 0.03), (NOSE_BAY['y'] - 0.04, 0.022)):
                    rib.append(beam('str', at(sa + 0.03, y, h), at(sb - 0.03, y, h), 0.04, 0.04, 0.02, col, mats['gear_bay'], across=(1, 0, 0)))
                for s in ((sa + 0.35, sb - 0.35) if part == 'fwd' else (0.5 * (sa + sb),)):
                    rib.append(beam('gn', at(s, NOSE_BAY['y'] - 0.22, 0.036), at(s, NOSE_BAY['y'] - 0.05, 0.034), 0.05, 0.07, 0.024, col, mats['gear_bay']))
                o = geo.join([o, geo.tint(geo.join(rib, 'ribs'), PRIMER)], o.name)
            hs = 0.5 * (sa + sb)
            geo.set_origin(o, (side * NOSE_BAY['y'], Yw(hs), fuselage_bottom(hs, NOSE_BAY['y'])))
            out[o.name] = o
    return out


# ------------------------------------------------------------------------------------------------ bays

def bay_liner(name, s0, s1, y0, y1, z_bot, z_top, col, mat, bottom=None, n=10, hull=None, slot=None):
    """Wheel-well liner, faces pointing into the well. Open at the bottom; the side/end walls stop at
    bottom(s, y) (the skin) so nothing protrudes outside the aircraft. hull = (z, half_width(s, z)): above z the wall
    away from the centreline stays inside that half width (up there it would stand next to the fuselage). slot = (s0, s1): opening in
    that wall, up to its first step above z."""
    bottom = bottom or (lambda s, y: z_bot)
    ss = np.linspace(s0, s1, n)
    if slot:
        ss = np.sort(np.r_[ss, slot])
        n = len(ss)
    yy = np.linspace(y0, y1, n)
    out = 1 if abs(y1) >= abs(y0) else 0
    acc_v, acc_f = [], []

    def face(*pts):
        k = len(acc_v)
        acc_v.extend(pts)
        acc_f.append(tuple(range(k, k + len(pts))))

    def wall(s, k):
        """(y, z) from the bottom edge to the ceiling along side k (0: y0, 1: y1)."""
        y = (y0, y1)[k]
        up = [(y, bottom(s, y) + 0.03)]
        if hull is None or k != out:
            return up + [(y, z_top)]
        zs = np.linspace(hull[0], z_top, 4)
        return up + [(y, zs[0])] + [(math.copysign(hull[1](s, z), y), z) for z in zs]
    walls = [[wall(s, k) for s in ss] for k in (0, 1)]
    for side, w in enumerate(walls):
        for i in range(n - 1):
            a, b = w[i], w[i + 1]
            for j in range(3 if slot and side == out and slot[0] <= ss[i] < slot[1] else 0, len(a) - 1):
                face((a[j][0], Yw(ss[i]), a[j][1]), (b[j][0], Yw(ss[i + 1]), b[j][1]),
                     (b[j + 1][0], Yw(ss[i + 1]), b[j + 1][1]), (a[j + 1][0], Yw(ss[i]), a[j + 1][1]))
    for i in (0, n - 1):
        lower = [(y, bottom(ss[i], y) + 0.03) for y in yy[1:-1]]
        face(*[(y, Yw(ss[i]), z) for y, z in walls[0][i][::-1] + lower + walls[1][i]])
    a, b, c, d = walls[0][0][-1], walls[1][0][-1], walls[1][-1][-1], walls[0][-1][-1]
    face((a[0], Yw(s0), z_top), (b[0], Yw(s0), z_top), (c[0], Yw(s1), z_top), (d[0], Yw(s1), z_top))
    luv = [(0.5, 0.5)] * len(acc_v)
    o = geo.mesh_object(name, np.array(acc_v), acc_f, col=col, mat=mat, smooth=False, loop_uvs=np.array(luv))
    # orient faces toward the well centre
    o.data.update()
    c = np.array([(y0 + y1) / 2, Yw((s0 + s1) / 2), (z_bot + z_top) / 2])
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for f in bm.faces:
        if f.normal.dot(Vector(c) - f.calc_center_median()) < 0:
            f.normal_flip()
    bm.to_mesh(o.data)
    bm.free()
    return o


def slot_walls(side, col, mat):
    """Front and aft wall of LEG_SLOT, from the liner of the well out to the belly skin."""
    V, F = [], []
    for s in (LEG_SLOT['s0'], LEG_SLOT['s1']):
        by, bz = BY(s)
        i, zt, hw = np.arange(len(by)), LEG_SLOT['z_top'], fuselage_half_width(s, -0.75) - 0.03
        f0, f1 = float(np.interp(-2.05, -by[np.argmax(by):], i[np.argmax(by):])), float(np.interp(-zt, -bz, i))
        P = [(np.interp(f, i, by) - 0.004, np.interp(f, i, bz)) for f in np.linspace(f0, f1, 9)] + [(hw, zt), (hw, -0.85), (2.05, -0.85)]
        F.append(tuple(range(len(V), len(V) + len(P))))
        V += [(side * y, Yw(s), z) for y, z in P]
    return geo.mesh_object('slot', np.array(V), F, col=col, mat=mat, smooth=False, loop_uvs=np.full((len(V), 2), 0.5))


def fuselage_bottom(s, y):
    ths = np.linspace(math.pi / 2, math.pi, 400)
    Y_, Z_ = LY.surface(np.full_like(ths, s), ths)
    return float(np.interp(-abs(y), -Y_, Z_))


def fuselage_half_width(s, z):
    ths = np.linspace(0.0, math.pi, 400)
    Y_, Z_ = LY.surface(np.full_like(ths, s), ths)
    return float(np.interp(-z, -Z_, Y_))


def well_details(side, col, mats):
    """Frames, pipes and boxes on the ceiling and the walls of a main wheel well, above the stowed wheels."""
    M, parts = mats['gear_bay'], []
    add = lambda o, c: parts.append(geo.tint(o, c))
    s0, s1, top = MAIN_DOOR['s0'], MAIN_DOOR['s1'], -0.14
    q = lambda y, s, z: np.array([side * y, Yw(s), z])
    for s in np.linspace(s0 + 0.06, s1 - 0.06, 5):
        add(beam('fr', q(0.49, s, -0.20), q(1.70, s, -0.20), 0.11, 0.11, 0.03, col, M), PRIMER)
        add(beam('fv', q(0.50, s, -0.20), q(0.50, s, -1.75), 0.07, 0.07, 0.03, col, M), PRIMER)
    for k, (y, r, c) in enumerate(((0.60, .022, ALU), (0.68, .014, BLACK), (0.74, .014, ALU), (0.95, .030, (0.30, 0.31, 0.32)), (1.20, .014, YELLOW), (1.26, .014, ALU))):
        add(geo.tube('pp', [q(y, s0 + 0.02, -0.30), q(y, s0 + 0.7, -0.30), q(y + 0.12, s0 + 0.95, -0.31), q(y + 0.12, s1 - 0.02, -0.30)], r, n=6, col=col, mat=M), c)
    for k in range(4):                                                  # lines down the keel beam
        s = s0 + 0.30 + 0.09 * k
        add(geo.tube('pk', [q(0.54, s, -0.28), q(0.54, s + 0.05, -1.0), q(0.54, s + 0.30, -1.35), q(0.54, s1 - 0.2 - 0.06 * k, -1.40 - 0.05 * k)], 0.013, n=5, col=col, mat=M), (ALU, BLACK, ALU, STEEL)[k])
    add(geo.box('bx', q(0.62, s1 - 0.45, -0.72), (0.20, 0.34, 0.26), col=col, mat=M), WHITE)
    add(geo.cylinder('rs', q(1.45, s0 + 0.30, -0.36), q(1.45, s0 + 0.95, -0.36), 0.095, n=14, col=col, mat=M), (0.35, 0.36, 0.37))
    return geo.join(parts, 'well')


def nose_well_details(col, mats):
    M, parts = mats['gear_bay'], []
    add = lambda o, c: parts.append(geo.tint(o, c))
    s0, s1, yb, top = NOSE_BAY['s0'], NOSE_BAY['s1'], NOSE_BAY['y'], -0.95
    q = lambda y, s, z: np.array([y, Yw(s), z])
    for s in np.linspace(s0 + 0.25, s1 - 0.1, 7):
        add(beam('fr', q(-yb, s, top - 0.03), q(yb, s, top - 0.03), 0.06, 0.06, 0.025, col, M), PRIMER)
        for sx in (-1, 1):
            add(beam('fv', q(sx * (yb - 0.015), s, top - 0.03), q(sx * (yb - 0.015), s, fuselage_bottom(s, yb) + 0.09), 0.03, 0.03, 0.025, col, M), PRIMER)
    for x, r, c in ((-0.26, .012, ALU), (-0.21, .016, BLACK), (0.20, .012, ALU), (0.25, .012, YELLOW)):
        add(geo.tube('pp', [q(x, s0 + 0.10, top - 0.08), q(x, s1 - 0.05, top - 0.08)], r, n=5, col=col, mat=M), c)
    return geo.join(parts, 'nwell')


def build(col, mats, skin=None, belly=None):
    out = {}
    for side in (-1, 1):
        g = main_gear(side, col, mats)
        tag = 'R' if side > 0 else 'L'
        out[f'main_{tag}'] = g
    out['nose'] = nose_gear(col, mats)
    # wells
    liners = []
    import fuselage as FU
    for side in (-1, 1):
        y0, y1 = side * 0.46, side * 2.05
        liners.append(bay_liner('mlg_well', MAIN_DOOR['s0'] - 0.02, MAIN_DOOR['s1'] + 0.02, min(y0, y1), max(y0, y1), -2.25,
                                -0.14, col, mats['gear_bay'], bottom=lambda s, y: FU.belly_z(s, y),
                                hull=(-0.85, lambda s, z: fuselage_half_width(s, z) - 0.03), slot=(LEG_SLOT['s0'], LEG_SLOT['s1']) if full() else None))    # -0.85: inside the wing
        if full():
            liners.append(slot_walls(side, col, mats['gear_bay']))
    liners.append(bay_liner('nlg_well', NOSE_BAY['s0'] - 0.01, NOSE_BAY['s1'] + 0.01, -NOSE_BAY['y'] - 0.01,
                            NOSE_BAY['y'] + 0.01, -2.2, -0.95, col, mats['gear_bay'], bottom=fuselage_bottom))
    if full():
        for o in liners:
            geo.tint(o, BAY)
        liners += [well_details(-1, col, mats), well_details(1, col, mats), nose_well_details(col, mats)]
    wells = geo.join(liners, 'gear_wells')
    out['wells'] = wells
    return out


def cutters(col):
    """Boxes to cut the wheel-well openings: (belly fairing MLG cut, fuselage MLG cut, nose-bay cut, leg slot in the belly, in the fuselage)."""
    c_main, c_mainf, c_slot, c_slotf = [], [], [], []
    sc = 0.5 * (MAIN_DOOR['s0'] + MAIN_DOOR['s1'])
    ln = MAIN_DOOR['s1'] - MAIN_DOOR['s0']
    for side in (-1, 1):
        yc = side * 0.5 * (MAIN_DOOR['y_hinge'] + MAIN_DOOR['y_out'])
        wd = MAIN_DOOR['y_out'] - MAIN_DOOR['y_hinge']
        c_main.append(geo.box('cut_mlg', (yc, Yw(sc), -2.4), (wd, ln, 1.3), col=col))
        c_mainf.append(geo.box('cut_mlgf', (yc, Yw(sc), -1.975), (wd, ln, 2.25), col=col))
        L, Lc, Lw = LEG_SLOT, Yw((LEG_SLOT['s0'] + LEG_SLOT['s1']) / 2), LEG_SLOT['s1'] - LEG_SLOT['s0']
        c_slot.append(geo.box('cut_slot', (side * 2.17, Lc, (L['z_top'] - 1.95) / 2), (0.302, Lw, L['z_top'] + 1.95), col=col))
        c_slotf.append(geo.box('cut_slotf', (side * 1.95, Lc, (L['z_top'] - 1.0) / 2), (0.60, Lw, L['z_top'] + 1.0), col=col))
    c_nose = geo.box('cut_nlg', (0, Yw(0.5 * (NOSE_BAY['s0'] + NOSE_BAY['s1'])), -2.3),
                     (2 * NOSE_BAY['y'], NOSE_BAY['s1'] - NOSE_BAY['s0'], 1.0), col=col)
    return geo.join(c_main, 'cut_mlg'), geo.join(c_mainf, 'cut_mlgf'), c_nose, geo.join(c_slot, 'cut_slot'), geo.join(c_slotf, 'cut_slotf')
