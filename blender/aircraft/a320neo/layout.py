"""A320neo shared geometry layout (pure numpy; imported by the Blender build AND by the texture generator).

Sources: Airbus "A320 Aircraft Characteristics - Airport and Maintenance Planning" (Jun 2024): general dimensions,
ground clearances, door locations, LEAP-1A power plant dimensions, visibility from cockpit; digitized silhouettes in
ref/*.json (see ref/fit_profiles.py).

Frame: station s = meters aft of the nose tip; z = meters above the fuselage axis; y = meters to the right.
Blender: X = y, Y = S_CG - s, Z = z.  Ground (gear static) at z = -Z_GROUND.
"""
import json
import math
import os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
L_FUS = 37.57
S_CG = 16.47
Z_GROUND = 3.90            # fuselage axis height above ground at OEW, gear static
HALF_H = 2.07
HW = 1.975

_P = json.load(open(os.path.join(HERE, 'ref', 'profiles.json')))
_S = np.array(_P['s'])
_TOP = np.array(_P['top'])
_BOT = np.array(_P['bot'])
_HW = np.array(_P['hw'])

S_END = 37.50              # fuselage skin ends here (APU exhaust opening)


def prof(s):
    s = np.asarray(s, float)
    top = np.interp(s, _S, _TOP)
    bot = np.interp(s, _S, _BOT)
    hw = np.interp(s, _S, _HW)
    return top, bot, hw


def section_params(s):
    """-> zc, a_up, a_dn, hw, n_up, n_dn (superellipse exponents) for station(s) s."""
    top, bot, hw = prof(s)
    s = np.asarray(s, float)
    # centre of the widest line: mid-height, pulled slightly down in the cockpit area so the nose sides are fuller
    mid = 0.5 * (top + bot)
    zc = mid
    a_up = top - zc
    a_dn = zc - bot
    # slightly fuller lower lobe in the nose (radome / nose gear bay) and the belly; above the widest line a plain ellipse puts
    # the cockpit window corners within 5 cm of a front-view photograph (A320neo, half width of each corner)
    n_up = np.full(np.shape(s), 2.0)
    n_dn = 2.0 + 0.22 * np.exp(-((s - 2.5) / 2.0) ** 2)
    return zc, a_up, a_dn, hw, n_up, n_dn


def _spow(x, p):
    return np.sign(x) * np.abs(x) ** p


def surface(s, th):
    """Fuselage surface point(s). th: angle around the section, 0 = top, pi/2 = right (+y), pi = bottom.
    Broadcasts s and th. Returns y, z arrays."""
    s = np.asarray(s, float)
    th = np.asarray(th, float)
    zc, a_up, a_dn, hw, n_up, n_dn = section_params(s)
    c, sn = np.cos(th), np.sin(th)
    up = c >= 0
    n = np.where(up, n_up, n_dn)
    y = hw * _spow(sn, 2.0 / n)
    z = zc + np.where(up, a_up, a_dn) * _spow(c, 2.0 / n)
    return y, z


def normal(s, th, ds=1e-3, dth=1e-3):
    """Outward unit normal (in s,y,z order converted to (y, -s, z) Blender-like below)."""
    y0, z0 = surface(s, th)
    y1, z1 = surface(s + ds, th)
    y2, z2 = surface(s, th + dth)
    # tangent vectors in Blender coords (X=y, Y=-s, Z=z)
    ts = np.stack([(y1 - y0) / ds, np.full_like(y0, -1.0), (z1 - z0) / ds], -1)
    tt = np.stack([(y2 - y0) / dth, np.zeros_like(y0), (z2 - z0) / dth], -1)
    n = np.cross(ts, tt)                      # outward
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n


def theta_at(s, z, side=1):
    """Angle th on the given side (+1 right, -1 left) where the section at s reaches height z."""
    ths = np.linspace(0.0, math.pi, 2001)
    _, zz = surface(np.full_like(ths, s), ths)
    th = np.interp(-z, -zz, ths)      # zz decreases with th
    return th if side > 0 else 2 * math.pi - th


def s_at_front(y, z, s_lo=0.02, s_hi=8.0):
    """Station where the nose surface passes through front-view point (y, z) (right side, y >= 0)."""
    def inside(s):
        zc, a_up, a_dn, hw, n_up, n_dn = section_params(s)
        a = a_up if z >= zc else a_dn
        n = n_up if z >= zc else n_dn
        return (abs(y) / hw) ** n + (abs(z - zc) / a) ** n - 1.0
    lo, hi = s_lo, s_hi
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        if inside(mid) > 0:
            lo = mid
        else:
            hi = mid
    s = 0.5 * (lo + hi)
    zc, a_up, a_dn, hw, n_up, n_dn = section_params(s)
    a = a_up if z >= zc else a_dn
    n = float(n_up if z >= zc else n_dn)
    # invert superellipse param: y = hw*sin^(2/n), z-zc = a*cos^(2/n)
    sn = (abs(y) / hw) ** (n / 2.0)
    cs = (abs(z - zc) / a) ** (n / 2.0) * (1 if z >= zc else -1)
    th = math.atan2(sn, cs)
    return float(s), float(th)


# ------------------------------------------------------------------------------------------------ openings
# Cabin windows (A320: 0.23 x 0.33 m), centre height z = +0.70; stations digitized from the AC side view.
WIN_Z = 0.70
WIN_W = 0.235
WIN_H = 0.335
_ws = [6.16, 6.68, 7.21, 7.74, 8.30, 8.84, 9.37, 9.91, 10.45, 10.99, 11.53, 12.08, 12.62, 13.16, 13.71,
       15.96, 16.49, 17.03, 17.57, 18.10, 18.63, 19.17, 19.71, 20.25, 20.79, 21.33, 21.86, 22.40, 22.94, 23.48,
       24.02, 24.54, 25.06, 25.59, 26.12, 26.64, 27.17, 27.70]
CABIN_WINDOWS = _ws
EXIT_WINDOWS = [14.46, 15.31]          # windows in the overwing exit hatches
_rnd = np.random.default_rng(41)
# part of each window that its blind covers: painted by textures.py, dark at night (fuselage.cabin_glow)
BLINDS = {(s, side): float(_rnd.choice([0, 0, 0, 0, 0.3, 0.55, 1.0])) for s in CABIN_WINDOWS + EXIT_WINDOWS for side in (-1, 1)}

# doors: (name, s_center, width, z_bottom, z_top, sides, corner_radius)
DOORS = [
    ('door_1', 5.04, 0.81, -0.40, 1.46, (-1, 1), 0.14),
    ('door_4', 29.53, 0.81, -0.28, 1.58, (-1, 1), 0.14),
    ('exit_1', 14.43, 0.51, 0.08, 1.05, (-1, 1), 0.10),
    ('exit_2', 15.28, 0.51, 0.08, 1.05, (-1, 1), 0.10),
    ('cargo_fwd', 8.16, 1.82, -1.72, -0.52, (1,), 0.10),
    ('cargo_aft', 22.69, 1.82, -1.72, -0.52, (1,), 0.10),
    ('cargo_bulk', 26.29, 0.95, -1.45, -0.55, (1,), 0.08),
]

# cockpit windows: six separate panes, corners measured on photographs (side: Turkish Airlines TC-LSH, front: A320neo front view;
# renders/ref/a320neo/SOURCES.md), laid over the profile above (rms 2.4 cm). Windscreens in the front view (y, z), the others in the
# side view (s, z), each with its corner radius (m); straight edges are straight in that view. The first four corners are the main
# ones (forward or inner lower, aft or outer lower, upper two back); WINDOW_KINK adds the sliding window's bent lower edge and
# the cut upper corner of the aft window after the corner of that index.
CK_WINDOWS = {
    'ws': [(0.060, 0.402, 0.035), (0.905, 0.408, 0.045), (0.785, 0.880, 0.030), (0.055, 0.848, 0.030)],
    'slide': [(1.842, 0.408, 0.045), (2.491, 0.322, 0.055), (2.506, 0.880, 0.030), (2.180, 0.878, 0.045)],
    'fixed': [(2.614, 0.314, 0.040), (3.064, 0.318, 0.060), (2.940, 0.880, 0.040), (2.614, 0.880, 0.045)],
}
WINDOW_KINK = {('slide', 0): (2.250, 0.322, 0.16), ('fixed', 1): (3.066, 0.735, 0.050)}
VIEW_SLOPE = {'ws': 1.36, 'slide': 1.16, 'fixed': 1.16}     # length on the glass per metre of height


def _window_param(name, a, z, side=1):
    s, th = s_at_front(a, z) if name == 'ws' else (a, theta_at(a, z))
    return s, (th if side > 0 else 2 * math.pi - th)


def ck_window_params(name, side=1):
    """The four main corners as (s, theta), sharp."""
    return [_window_param(name, a, z, side) for a, z, _ in CK_WINDOWS[name]]


def ck_window_edge(name, j, k, side=1, count=14):
    """(count, 2) points (s, theta) along the straight edge from main corner j to k (through a kink between them)."""
    q = CK_WINDOWS[name]
    pts = [q[j], q[k]]
    for (w, i), extra in WINDOW_KINK.items():
        if w == name and {i, i + 1} == {j, k}:
            pts.insert(1, extra)
    pts = np.array([p[:2] for p in pts])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    t = np.linspace(0, d[-1], count)
    return np.array([_window_param(name, np.interp(u, d, pts[:, 0]), np.interp(u, d, pts[:, 1]), side) for u in t])


def ck_window_outline(name, side=1, grow=0.0, per_edge=5, per_corner=4, seam=None):
    """Rounded outline as (n, 2) points (s, theta), `grow` metres larger; the same point count whatever `grow` is, so outlines of
    different size make strips. seam: smallest |y| of a grown windscreen (keeps the pair apart on the centre line)."""
    q = []
    for i, c in enumerate(CK_WINDOWS[name]):
        q.append(c)
        if (name, i) in WINDOW_KINK:
            q.append(WINDOW_KINK[name, i])
    k = VIEW_SLOPE[name]
    P, R = np.array([(a, z * k) for a, z, _ in q]), np.array([r for _, _, r in q])
    n = len(P)
    area = np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    E = np.roll(P, -1, 0) - P
    E /= np.linalg.norm(E, axis=1, keepdims=True)
    N = np.stack([E[:, 1], -E[:, 0]], 1) * np.sign(area)     # outward
    arcs = []
    for i in range(n):
        n0, n1, r = N[i - 1], N[i], max(R[i], 0.004 - grow)
        c = P[i] - (n0 + n1) * r / (1 + n0 @ n1)              # centre of the corner arc, common to all sizes
        a0, a1 = math.atan2(n0[1], n0[0]), math.atan2(n1[1], n1[0])
        turn = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        a = a0 + turn * np.linspace(0, 1, per_corner)
        arcs.append(c + (r + grow) * np.stack([np.cos(a), np.sin(a)], 1))
    out = []
    for i in range(n):
        a, b = arcs[i][-1], arcs[(i + 1) % n][0]
        out += [arcs[i], a + (b - a) * np.linspace(0, 1, per_edge + 1)[1:-1, None]]
    out = np.concatenate(out)
    out[:, 1] /= k
    if seam is not None:
        out[:, 0] = np.maximum(out[:, 0], seam)
    return np.array([_window_param(name, a, z, side) for a, z in out])


# ------------------------------------------------------------------------------------------------ wing
WING = dict(
    le0=11.92, le_slope=0.513,           # leading edge station at y: le0 + le_slope*y
    te_in=18.83, y_kink=6.44, te_slope=0.306,
    y_side=1.975, y_tip=16.30,
    z_side=-0.82, dihedral_deg=5.1,     # chord plane height at the fuselage side and dihedral outboard
    tc_root=0.145, tc_kink=0.112, tc_tip=0.098,
    twist_root=2.5, twist_kink=0.8, twist_tip=-1.8,   # incidence (deg, + = nose up)
)


def wing_le(y):
    return WING['le0'] + WING['le_slope'] * y


def wing_te(y):
    y = np.asarray(y, float)
    return np.where(y <= WING['y_kink'], WING['te_in'], WING['te_in'] + WING['te_slope'] * (y - WING['y_kink']))


def wing_z(y):
    """Chord-plane height at span y (at the quarter chord)."""
    y = np.asarray(y, float)
    t = math.tan(math.radians(WING['dihedral_deg']))
    return WING['z_side'] + (y - WING['y_side']) * t


def wing_tc(y):
    y = np.asarray(y, float)
    return np.where(y < WING['y_kink'],
                    np.interp(y, [0, WING['y_side'], WING['y_kink']], [WING['tc_root'] + 0.005, WING['tc_root'], WING['tc_kink']]),
                    np.interp(y, [WING['y_kink'], WING['y_tip']], [WING['tc_kink'], WING['tc_tip']]))


def wing_twist(y):
    return np.interp(y, [0, WING['y_side'], WING['y_kink'], WING['y_tip']],
                     [WING['twist_root'], WING['twist_root'], WING['twist_kink'], WING['twist_tip']])


# engine (LEAP-1A)
ENG_Y = 5.75
ENG_Z = -2.09
ENG_S_LIP = 11.14          # top inlet lip station (AC: 11.14 m nose -> inlet)

# landing gear
NLG_S = 5.07
MLG_S = 17.71
MLG_Y = 7.59 / 2
MLG_WHEEL_DY = 0.93 / 2
NLG_WHEEL_DY = 0.50 / 2
MLG_TIRE_D = 1.168         # 46x17R20
MLG_TIRE_W = 0.43
NLG_TIRE_D = 0.762         # 30x8.8R15
NLG_TIRE_W = 0.224

EYE_S = 2.41
EYE_Y = 0.53
EYE_Z = 4.56 - Z_GROUND


# ---- fuselage sheet: two rows, so that a square sheet has the same detail along the aircraft and around it. The front part is
# in the upper row, the rear part below; each runs once around from the bottom centre line over the left side, the top and the
# right side. Angles here are signed from the top (phi: left negative), so that nothing but the bottom centre line is a seam.
FUS_SPLIT = 18.88          # station where the rows part (one of the skin's own stations)
FUS_MARGIN = 0.10          # metres of the other part repeated at each end of a row
FUS_SPAN = FUS_SPLIT + 2 * FUS_MARGIN
FUS_PAD = 0.006            # empty edge of a row (fraction of the sheet)


def fus_uv(s, phi, rear):
    """Sheet coordinates (v up) of station s and signed angle phi in the front (rear = 0) or rear (1) row."""
    s, phi, rear = np.asarray(s, float), np.asarray(phi, float), np.asarray(rear, float)
    return (s - rear * FUS_SPLIT + FUS_MARGIN) / FUS_SPAN, 0.5 * (1 - rear) + FUS_PAD + (phi / (2 * math.pi) + 0.5) * (0.5 - 2 * FUS_PAD)


def fus_sp(u, v, rear):
    """Inverse of fus_uv: (s, phi)."""
    return u * FUS_SPAN - FUS_MARGIN + rear * FUS_SPLIT, ((v - 0.5 * (1 - rear) - FUS_PAD) / (0.5 - 2 * FUS_PAD) - 0.5) * 2 * math.pi


def phi_at(s, z, side=1):
    """Signed angle where the section at s reaches height z on the right (+1) or left (-1) side; arrays welcome."""
    zc, a_up, a_dn, hw, n_up, n_dn = section_params(s)
    dz = np.asarray(z, float) - zc
    up = dz >= 0
    c = np.clip(np.abs(dz) / np.where(up, a_up, a_dn), 0, 1) ** (np.where(up, n_up, n_dn) / 2)
    return side * np.arccos(np.where(up, c, -c))


# ------------------------------------------------------------------------------------------------ belly fairing
BF_S0, BF_S1 = 10.6, 23.9
BF_N = 40                  # points of half a section


def _step(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def belly_half(s, n=BF_N):
    """Half cross-section of the belly fairing at station s: (y, z) from the upper join to the bottom centre."""
    top, bot, hw = prof(s)
    t = (float(s) - BF_S0) / (BF_S1 - BF_S0)
    ek = float(_step(0.0, 0.22, t) * (1 - _step(0.62, 1.0, t)))
    wmax = hw + 0.24 * ek                 # max half width (~2.2 m at the wing root, AC front view)
    zb = -2.07 - 0.13 * ek                # flat bottom ~0.13 m below the fuselage
    zj = -0.62                            # upper join on the fuselage side
    th_j = math.acos(np.clip(zj / 2.07, -1, 1))
    yj = float(surface(s, th_j)[0]) - 0.03
    pts = []
    for u in np.linspace(0, 1, n):
        if u < 0.5:
            a = u / 0.5 * (math.pi / 2)
            pts.append((yj + (wmax - yj) * math.sin(a), zj - (zj + 1.35) * (1 - math.cos(a))))
        else:
            a = (u - 0.5) / 0.5 * (math.pi / 2)
            pts.append((wmax * math.cos(a) ** 0.55, -1.35 + (zb + 1.35) * math.sin(a)))
    pts = np.array(pts)
    fy, fz = surface(np.full(n, s), np.linspace(th_j, math.pi, n))
    zc = 0.5 * (top + bot)
    fy, fz = fy * 0.985, zc + (fz - zc) * 0.985        # fallback shape just inside the skin (ends dive under it)
    return fy + (pts[:, 0] - fy) * ek, fz + (pts[:, 1] - fz) * ek


def belly_uv(s, y):
    """Place of the point (s, y) of the lower surface on the belly sheet: u along the fairing, v around it (right side < 0.5)."""
    by, _ = belly_half(s)
    k = int(np.argmax(by))
    v = float(np.interp(abs(y), by[k:][::-1], np.arange(k, len(by))[::-1])) / (2 * (len(by) - 1))
    return (s - BF_S0) / (BF_S1 - BF_S0), v if y > 0 else 1 - v


MAIN_DOOR = dict(s0=16.36, s1=18.19, y_hinge=0.49, y_out=2.02)
