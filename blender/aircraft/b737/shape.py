"""Boeing 737-800 analytic shape definitions (pure numpy, no bpy).

Shared by the Blender builder (geometry + UVs) and the texture painter (per-texel 3D evaluation),
so the livery lines up exactly with the geometry.

Ground frame used here ("G"): X = station aft of the nose tip (m), Y = right (m), Z = height above
ground with the gear down at static load (m). Blender frame: to_b() -> origin at the CG,
nose +Y, up +Z, right wing +X (CONTRACTS-SF.md §1).
"""
import math
import numpy as np

# ---------------------------------------------------------------- global dimensions
LENGTH = 38.02          # fuselage (nose tip .. APU exhaust); D6-58325-7
LENGTH_OA = 39.47       # overall (nose tip .. stabiliser tips)
SPAN = 35.79            # with blended winglets
HEIGHT = 12.12          # fin tip above the main wheels' ground line, aircraft level (12.55 as parked, 0.7 deg nose down)
X_CG, Z_CG = 17.9, 2.9  # CG (≈ 30 % MAC), origin of the model
FLOOR_Z = 2.65          # cabin / flight-deck floor (door sill)
D2R = math.pi / 180.0
Q = 1.0                 # geometric resolution factor (1 = full model, ~0.4 = LOD)


def qn(n, minimum):
    return max(minimum, int(round(n * Q)))


def to_b(X, Y, Z):
    """Ground frame -> Blender local coordinates (numpy arrays or scalars)."""
    X, Y, Z = np.broadcast_arrays(np.asarray(X, float), np.asarray(Y, float), np.asarray(Z, float))
    return np.stack([Y, X_CG - X, Z - Z_CG], axis=-1)


def from_b(P):
    P = np.asarray(P, float)
    return X_CG - P[..., 1], P[..., 0], P[..., 2] + Z_CG


# ---------------------------------------------------------------- monotone cubic interpolation
class Pchip:
    def __init__(self, pts):
        pts = np.asarray(pts, float)
        self.x, self.y = pts[:, 0], pts[:, 1]
        x, y = self.x, self.y
        h = np.diff(x)
        d = np.diff(y) / h
        n = len(x)
        m = np.zeros(n)
        for k in range(1, n - 1):
            if d[k - 1] * d[k] <= 0:
                m[k] = 0.0
            else:
                w1, w2 = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]
                m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k])

        def end(h0, h1, d0, d1):
            mm = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
            if np.sign(mm) != np.sign(d0):
                mm = 0.0
            elif np.sign(d0) != np.sign(d1) and abs(mm) > abs(3 * d0):
                mm = 3 * d0
            return mm
        if n > 2:
            m[0] = end(h[0], h[1], d[0], d[1])
            m[-1] = end(h[-1], h[-2], d[-1], d[-2])
        else:
            m[:] = d[0]
        self.h, self.m = h, m

    def __call__(self, xq):
        xq = np.clip(np.asarray(xq, float), self.x[0], self.x[-1])
        i = np.clip(np.searchsorted(self.x, xq, side='right') - 1, 0, len(self.x) - 2)
        h = self.h[i]
        t = (xq - self.x[i]) / h
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * self.y[i] + (t3 - 2 * t2 + t) * h * self.m[i]
                + (-2 * t3 + 3 * t2) * self.y[i + 1] + (t3 - t2) * h * self.m[i + 1])


def lerp_pts(pts, x):
    pts = np.asarray(pts, float)
    return np.interp(x, pts[:, 0], pts[:, 1])


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ================================================================== FUSELAGE
# Cross-section: upper lobe = superellipse (half width hw, height zt-zm), lower lobe = superellipse
# (hw, zm-zb) + a wing-body fairing bulge. theta: 0 = top centreline, +pi/2 = right side, pi = bottom.
# Crown and belly traced at 125 px/m on a near-abeam photograph (camera solved from the wheels, the nose tip, the tail
# end and both winglets) and turned level: the parked aircraft sits 0.7 deg nose down. Half width: plan view of
# D6-58325-7, section 2.2.6. Both agree with the KC-135R's nose (same Boeing nose family).
_HW = Pchip([(0, 0), (0.02, 0.095), (0.06, 0.165), (0.15, 0.275), (0.3, 0.395), (0.55, 0.535), (0.9, 0.685),
             (1.4, 0.865), (2.0, 1.075), (2.6, 1.245), (3.3, 1.425), (4.1, 1.585), (5.0, 1.72), (6.0, 1.82),
             (7.2, 1.87), (8.4, 1.88), (27.6, 1.88), (29.4, 1.81), (31.0, 1.69), (32.5, 1.51), (34.0, 1.26),
             (35.5, 0.955), (36.75, 0.655), (37.6, 0.40), (38.02, 0.20)])
_ZT = Pchip([(0, 2.62), (0.02, 2.715), (0.06, 2.80), (0.15, 2.92), (0.3, 3.05), (0.5, 3.18), (0.75, 3.31),
             (1.0, 3.43), (1.25, 3.535), (1.47, 3.632), (1.56, 3.70), (1.71, 3.86), (1.86, 4.025), (1.95, 4.09),
             (2.05, 4.14), (2.25, 4.245), (2.5, 4.355), (3.0, 4.535), (3.5, 4.68), (4.0, 4.785), (4.5, 4.875),
             (5.0, 4.945), (6.0, 5.03), (7.0, 5.10), (8.0, 5.15), (9.2, 5.175), (10.2, 5.18), (27.0, 5.18),
             (29.0, 5.165), (31.0, 5.13), (32.0, 5.10), (33.0, 5.05), (34.0, 4.99), (35.0, 4.94), (36.0, 4.885),
             (37.0, 4.83), (37.6, 4.77), (37.9, 4.70), (38.02, 4.60)])
_ZB = Pchip([(0, 2.62), (0.02, 2.52), (0.06, 2.435), (0.15, 2.335), (0.3, 2.215), (0.5, 2.105), (0.75, 1.985),
             (1.0, 1.88), (1.25, 1.775), (1.5, 1.67), (1.75, 1.58), (2.0, 1.495), (2.25, 1.42), (2.75, 1.325),
             (3.25, 1.255), (4.0, 1.20), (5.0, 1.175), (6.3, 1.17), (25.3, 1.17), (26.8, 1.21), (28.3, 1.34),
             (30.0, 1.60), (31.0, 1.80), (32.0, 2.04), (33.0, 2.30), (34.0, 2.56), (35.0, 2.82), (36.0, 3.09),
             (37.0, 3.38), (37.56, 3.56), (37.8, 3.80), (38.02, 4.06)])
_ZM = Pchip([(0, 2.62), (0.5, 2.72), (1.0, 2.82), (2.0, 3.00), (3.0, 3.14), (4.0, 3.235), (5.0, 3.28), (6.2, 3.30),
             (26.0, 3.30), (28.0, 3.35), (30.0, 3.48), (32.0, 3.67), (34.0, 3.88), (36.0, 4.06),
             (37.5, 4.20), (38.02, 4.33)])
# wing-body fairing bulge (lateral, lower lobe) and upper-lobe exponent (windshield "peak")
_BULGE = Pchip([(0, 0), (11.3, 0), (12.8, 0.05), (14.2, 0.17), (15.4, 0.27), (16.6, 0.31), (20.0, 0.31),
                (21.6, 0.27), (23.2, 0.17), (24.8, 0.06), (26.2, 0), (40, 0)])
# windshield region: the crown is pinched towards a ridge (the two flat front panels meet at a centre post)
_PEAK = Pchip([(0, 0.0), (1.0, 0.0), (1.65, 0.17), (2.4, 0.17), (3.6, 0.05), (4.6, 0.0), (40, 0.0)])


def fus_profiles(X):
    X = np.asarray(X, float)
    bul = _BULGE(X)
    return dict(hw=_HW(X), zt=_ZT(X), zb=_ZB(X) - 0.20 * bul, zm=_ZM(X), peak=_PEAK(X),
                nl=2.0 + 1.6 * bul, bul=bul)


def _section(p, c, s):
    """Section point from profile dict p (arrays broadcastable with c=cos(theta), s=sin(theta))."""
    up = c >= 0
    e_lo = 2.0 / p['nl']
    # upper lobe: ellipse with a smooth crown pinch (G1 at the widest line); lower lobe: superellipse >= 2
    cz = np.where(up, c, -np.abs(c) ** e_lo)
    cy_up = s * (1.0 - p['peak'] * c * c)
    cy_lo = np.sign(s) * np.abs(s) ** e_lo
    cy = np.where(up, cy_up, cy_lo)
    half_h = np.where(up, p['zt'] - p['zm'], p['zm'] - p['zb'])
    Z = p['zm'] + half_h * cz
    th = np.arctan2(s, c)
    phi = np.clip(np.abs(np.mod(th, 2 * np.pi) - np.pi), 0, np.pi / 2)   # 0 bottom .. pi/2 side
    bulge = np.where(up, 0.0, p['bul'] * np.sin(2 * phi) ** 1.4)
    Y = (p['hw'] + bulge) * cy
    return Y, Z


def _fus_smooth(X, theta):
    X, theta = np.broadcast_arrays(np.asarray(X, float), np.asarray(theta, float))
    p = fus_profiles(X)
    return _section(p, np.cos(theta), np.sin(theta))


def fus_point(X, theta):
    """(Y, Z) on the fuselage surface at station X, angle theta (broadcasting)."""
    X, theta = np.broadcast_arrays(np.asarray(X, float), np.asarray(theta, float))
    return _flat_panes(X, *_fus_smooth(X, theta))


def fus_point_round(X, theta):
    """As fus_point, without the flat cockpit panes: the surface the flight deck's lining follows."""
    X, theta = np.broadcast_arrays(np.asarray(X, float), np.asarray(theta, float))
    return _fus_smooth(X, theta)


def fus_point_grid(X1, th1):
    """Grid evaluation: X1 (W,), th1 (H,) -> Y, Z of shape (H, W) (profiles evaluated once per station)."""
    p = fus_profiles(np.asarray(X1, float))
    p = {k: v[None, :] for k, v in p.items()}
    th1 = np.asarray(th1, float)[:, None]
    Y, Z = _section(p, np.cos(th1), np.sin(th1))
    return _flat_panes(np.broadcast_to(np.asarray(X1, float)[None, :], Y.shape), Y, Z)


def fus_theta_at(X, Y_sign, Z):
    """Numerically invert fus_point for a given height on one side (for painting / placing items)."""
    th = np.linspace(0, np.pi, 721) if Y_sign > 0 else np.linspace(np.pi, 2 * np.pi, 721)
    _, z = fus_point(np.full_like(th, X), th)
    i = np.argmin(np.abs(z - Z))
    return th[i]


def fus_stations():
    """Station distribution: dense at the nose tip, windshield and tail cone."""
    xs = [0.0]
    x = 0.0
    while x < LENGTH - 1e-6:
        if x < 0.3:
            dx = 0.02 + 0.08 * x
        elif x < 5.5:
            dx = 0.075
        elif x < 26.0:
            dx = 0.30
        elif x < 37.5:
            dx = 0.18
        else:
            dx = 0.10
        x = min(LENGTH, x + dx / Q)
        xs.append(x)
    return np.array(xs)


N_THETA = 144   # vertices around the fuselage (full resolution)


def n_theta():
    return max(40, int(round(N_THETA * Q / 8)) * 8)


def fus_uv(X, theta):
    """UV (u along the length, v around; seam at the belly). v=0.5 top, 0.25 left side, 0.75 right side."""
    u = np.asarray(X, float) / LENGTH
    v = np.mod(np.asarray(theta, float) + np.pi, 2 * np.pi) / (2 * np.pi)
    return u, v


# ================================================================== WING (right wing; left = mirror)
# Planform: section 2.2.6 of D6-58325-7 (trailing edge, kink, winglet tip) and two near-abeam photographs solved together
# (leading edge at the pylon and at the tip light, trailing edge at the tip).
W_YKINK_LE = 5.76               # the inboard leading edge (glove, Krueger flaps) is swept more
W_XLE0 = 13.24                  # LE station at the centreline
W_XLE_KINK = 17.21
W_ZLE0 = 2.05                   # LE height at the centreline
W_DIHEDRAL = 5.4 * D2R
W_YKINK = 5.7                   # trailing edge kink
W_YA = 16.55                    # start of the winglet blend
W_R = 1.155                     # blend radius
W_PHI_END = 78.0 * D2R          # winglet cant (from horizontal)
W_LW = 1.617                    # straight winglet length
W_CWL = 1.20                    # winglet root chord
W_LA = W_YA / math.cos(W_DIHEDRAL)
W_LB = W_LA + W_R * (W_PHI_END - W_DIHEDRAL)
W_LEND = W_LB + W_LW
_K_IN = (W_XLE_KINK - W_XLE0) / W_YKINK_LE * math.cos(W_DIHEDRAL)
_K_MAIN = 0.54 * math.cos(W_DIHEDRAL)
_K_WL = 0.90
_ZA = W_ZLE0 + W_YA * math.tan(W_DIHEDRAL)
_CA = (W_YA - W_R * math.sin(W_DIHEDRAL), _ZA + W_R * math.cos(W_DIHEDRAL))
_PB = (_CA[0] + W_R * math.sin(W_PHI_END), _CA[1] - W_R * math.cos(W_PHI_END))
_LK = W_YKINK_LE / math.cos(W_DIHEDRAL)
_XA = W_XLE_KINK + _K_MAIN * (W_LA - _LK)
_XB = _XA + _K_MAIN * (W_LB - W_LA) + 0.5 * (_K_WL - _K_MAIN) * (W_LB - W_LA)


def wing_xle(Y):
    return lerp_pts([(0, W_XLE0), (W_YKINK_LE, W_XLE_KINK), (17.16, W_XLE_KINK + 0.54 * (17.16 - W_YKINK_LE))], Y)


def wing_chord_Y(Y):
    return lerp_pts([(0, 21.45), (W_YKINK, 21.45), (17.16, 24.99)], Y) - wing_xle(Y)     # trailing - leading edge


C_A = float(wing_chord_Y(W_YA))


def wing_station(l):
    """Reference (LE) point, chord, t/c, twist (rad), bank (rad), camber for arc-length l (arrays)."""
    l = np.asarray(l, float)
    Y = np.empty_like(l); Z = np.empty_like(l); X = np.empty_like(l); phi = np.empty_like(l)
    c = np.empty_like(l); tc = np.empty_like(l)
    m0 = l <= W_LA
    m1 = (l > W_LA) & (l <= W_LB)
    m2 = l > W_LB
    # main
    Y[m0] = l[m0] * math.cos(W_DIHEDRAL)
    Z[m0] = W_ZLE0 + l[m0] * math.sin(W_DIHEDRAL)
    X[m0] = wing_xle(Y[m0])
    phi[m0] = W_DIHEDRAL
    c[m0] = wing_chord_Y(Y[m0])
    tc[m0] = lerp_pts([(0, 0.155), (1.9, 0.148), (W_YKINK, 0.125), (W_YA, 0.105)], Y[m0])
    # blend arc
    s = l[m1] - W_LA
    ph = W_DIHEDRAL + s / W_R
    Y[m1] = _CA[0] + W_R * np.sin(ph)
    Z[m1] = _CA[1] - W_R * np.cos(ph)
    X[m1] = _XA + _K_MAIN * s + 0.5 * (_K_WL - _K_MAIN) * s * s / (W_LB - W_LA)
    phi[m1] = ph
    f = smoothstep(0, 1, s / (W_LB - W_LA))
    c[m1] = C_A + (W_CWL - C_A) * f
    tc[m1] = 0.105 - 0.012 * f
    # winglet
    s = l[m2] - W_LB
    Y[m2] = _PB[0] + s * math.cos(W_PHI_END)
    Z[m2] = _PB[1] + s * math.sin(W_PHI_END)
    X[m2] = _XB + _K_WL * s
    phi[m2] = W_PHI_END
    c[m2] = W_CWL - (W_CWL - 0.50) * (s / W_LW) ** 1.1
    tc[m2] = 0.093 - 0.01 * s / W_LW
    twist = lerp_pts([(0, 2.0), (W_LA * 0.36, 0.4), (W_LA, -1.0), (W_LEND, -1.5)], l) * D2R
    camber = lerp_pts([(0, 0.022), (W_LA, 0.016), (W_LB, 0.008), (W_LEND, 0.006)], l)
    return dict(X=X, Y=Y, Z=Z, phi=phi, c=c, tc=tc, twist=twist, camber=camber)


def airfoil(t, tc, camber, upper):
    """Unit-chord cambered airfoil: returns (x, y) for chord fraction t in [0,1]."""
    t = np.clip(np.asarray(t, float), 0.0, 1.0)
    yt = 5 * tc * (0.2969 * np.sqrt(t) - 0.1260 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1015 * t ** 4)
    p = 0.48
    yc = np.where(t < p, camber / p ** 2 * (2 * p * t - t * t),
                  camber / (1 - p) ** 2 * ((1 - 2 * p) + 2 * p * t - t * t))
    # supercritical-ish: flatten the upper crest a little, add aft loading on the lower surface
    yc = yc + 0.25 * camber * np.sin(np.pi * t) ** 2 * (t - 0.35)
    return t, np.where(upper, yc + yt, yc - yt)


def wing_point(l, t, upper, st=None):
    """3D point (X, Y, Z) in the ground frame on the right wing surface."""
    st = st if st is not None else wing_station(l)
    x2, y2 = airfoil(t, st['tc'], st['camber'], upper)
    return section_to_3d(st, x2, y2)


def section_to_3d(st, x2, y2, pivot=0.35):
    """Unit-chord section coords (x2 aft, y2 'up' normal to chord) -> ground frame via twist and bank."""
    c = st['c']
    tw = st['twist']
    xs = (x2 - pivot) * c
    ys = y2 * c
    # twist: positive = LE up (rotate about the pivot)
    xr = xs * np.cos(tw) + ys * np.sin(tw)
    yr = -xs * np.sin(tw) + ys * np.cos(tw)
    xr = xr + pivot * c
    yr = yr + pivot * c * np.sin(tw)  # keep the LE on the reference line approximately
    ph = st['phi']
    X = st['X'] + xr
    Y = st['Y'] - yr * np.sin(ph)
    Z = st['Z'] + yr * np.cos(ph)
    return X, Y, Z


# airfoil surface arc-length (unit chord, typical 12 %) used for the wing UV chordwise coordinate
_T_ARC = np.linspace(0, 1, 2001) ** 2
_xa, _ya = airfoil(_T_ARC, 0.12, 0.018, True)
_ARC_UP = np.concatenate([[0], np.cumsum(np.hypot(np.diff(_xa), np.diff(_ya)))])
_xa, _ya = airfoil(_T_ARC, 0.12, 0.018, False)
_ARC_LO = np.concatenate([[0], np.cumsum(np.hypot(np.diff(_xa), np.diff(_ya)))])


def airfoil_arc(t, upper):
    return np.where(upper, np.interp(t, _T_ARC, _ARC_UP), np.interp(t, _T_ARC, _ARC_LO))


def airfoil_arc_inv(a, upper):
    return np.where(upper, np.interp(a, _ARC_UP, _T_ARC), np.interp(a, _ARC_LO, _T_ARC))


WING_UV_D = 8.3  # metres of surface distance mapped to half the V range


def wing_uv(l, t, upper, c):
    u = np.asarray(l, float) / W_LEND
    d = airfoil_arc(t, upper) * c
    v = 0.5 + np.where(upper, d, -d) / (2 * WING_UV_D)
    return u, v


# control-surface hinge line (station of the cut) as a function of Y on the main wing
# (Y, X_cut): inboard flap 1.9..5.7, outboard flap 5.7..12.5, aileron 12.55..16.1
W_CUT = [(0.0, 19.80), (1.95, 19.85), (W_YKINK, 19.95), (12.52, 22.55), (16.12, 24.08)]
W_TE_SURF = {
    'flap_1': (1.95, W_YKINK),
    'flap_2': (W_YKINK + 0.02, 12.50),
    'aileron': (12.54, 16.10),
}
W_SPOILERS = [(2.25, 5.15), (5.80, 7.28), (7.30, 8.63), (8.65, 9.98), (10.00, 11.30), (11.32, 12.45)]
W_SPOILER_CHORD = 0.62  # m ahead of the hinge line
W_SLATS = [(5.35, 8.10), (8.12, 10.87), (10.89, 13.64), (13.66, 16.45)]
W_SLAT_T = 0.14   # chord fraction covered by slats (upper)
W_KRUEGER = [(2.05, 3.25), (3.27, 4.40)]
ENGINE_Y = 4.83                 # D6-58325-7


def wing_xcut(Y):
    return lerp_pts(W_CUT, Y)


def wing_tcut(Y, st):
    return (wing_xcut(Y) - st['X']) / st['c']


def wing_l_of_Y(Y):
    return np.asarray(Y, float) / math.cos(W_DIHEDRAL)


# ================================================================== HORIZONTAL STABILIZER (right)
S_XLE0, S_ZLE0 = 33.80, 4.18
S_SWEEP_LE = math.atan(0.68)
S_DIHEDRAL = 7.5 * D2R
S_HALF = 7.175
S_ELEV = (1.10, 6.80)
S_CUT = [(0.0, 36.28), (1.10, 36.58), (6.80, 38.93), (S_HALF, 39.07)]


def stab_station(l):
    l = np.asarray(l, float)
    Y = l * math.cos(S_DIHEDRAL)
    tipf = smoothstep(S_HALF - 0.35, S_HALF, Y)
    ct = LENGTH_OA - S_XLE0 - S_HALF * math.tan(S_SWEEP_LE)      # the tips' trailing edge ends the aircraft
    c = lerp_pts([(0, 3.65), (S_HALF, ct)], Y) - 0.45 * ct * tipf ** 2
    X = S_XLE0 + Y * math.tan(S_SWEEP_LE) + 0.45 * ct * tipf ** 2
    return dict(X=X, Y=Y, Z=S_ZLE0 + l * math.sin(S_DIHEDRAL), phi=np.full_like(l, S_DIHEDRAL), c=c,
                tc=lerp_pts([(0, 0.105), (S_HALF, 0.09)], Y), twist=np.zeros_like(l),
                camber=np.full_like(l, -0.008))


S_LEND = S_HALF / math.cos(S_DIHEDRAL)


def stab_xcut(Y):
    return lerp_pts(S_CUT, Y)


# ================================================================== VERTICAL FIN (sections by height Z)
F_Z0, F_Z1 = 4.35, HEIGHT
F_RUDDER = (4.90, 11.80)


_F_DORSAL = Pchip([(4.3, 3.65), (4.95, 3.40), (5.09, 2.98), (5.17, 2.78), (5.50, 2.04), (5.77, 1.24), (6.00, 0.58),
                   (6.25, 0.15), (6.5, 0.0), (13.0, 0.0)])      # dorsal fin: how far it runs ahead of the leading edge


def fin_station(Z):
    Z = np.asarray(Z, float)
    xle_main = 31.50 + (Z - 5.0) * 0.876
    ext = _F_DORSAL(Z)
    xte = 37.42 + (Z - 5.0) * 0.239
    T = lerp_pts([(4.3, 0.28), (5.0, 0.265), (HEIGHT, 0.105)], Z)   # max half thickness
    # rounded tip cap
    capf = smoothstep(HEIGHT - 0.22, HEIGHT, Z)
    return dict(xle=xle_main - ext + 0.25 * capf ** 2, xle_main=xle_main + 0.25 * capf ** 2, xte=xte - 0.12 * capf ** 2,
                T=T * (1 - 0.8 * capf ** 2), Z=Z)


def fin_half_thickness(st, X):
    X = np.asarray(X, float)
    cm = st['xte'] - st['xle_main']
    xm = st['xle_main'] + 0.30 * cm
    D = np.maximum(xm - st['xle'], 1e-3)
    fwd = np.sqrt(np.clip(1 - ((xm - X) / D) ** 2, 0, 1))
    thin = 0.35 + 0.65 * smoothstep(st['xle_main'] - 1.4, st['xle_main'] + 0.4, X)
    aft = np.clip(1 - ((X - xm) / np.maximum(st['xte'] - xm, 1e-3)) ** 2, 0, 1) ** 0.85
    y = np.where(X < xm, fwd * thin, aft)
    return st['T'] * y + 0.004


def fin_xcut(Z):
    return lerp_pts([(F_RUDDER[0], 35.88), (F_RUDDER[1], 38.30)], Z)


FIN_UV_W = 22.0


def fin_uv(X, Z, right, st):
    u = 0.5 + np.where(right, 1, -1) * (np.asarray(X) - st['xle']) / FIN_UV_W
    v = (np.asarray(Z) - F_Z0) / (F_Z1 - F_Z0 + 0.05)
    return u, v


# ================================================================== ENGINE NACELLE (CFM56-7B)
ENG_X0 = 13.36      # inlet highlight station (D6-58325-7)
ENG_Z = 1.38        # engine axis height
ENG_R_FAN = 0.776
# outer cowl radius along s (aft of the highlight)
NAC_OUT = Pchip([(0.0, 0.862), (0.03, 0.915), (0.10, 0.958), (0.25, 0.992), (0.5, 1.012), (0.9, 1.022),
                 (1.5, 1.018), (2.15, 1.000), (2.68, 0.968), (3.2, 0.912), (3.56, 0.855), (3.74, 0.828)])
NAC_IN = Pchip([(0.0, 0.862), (0.025, 0.815), (0.08, 0.792), (0.3, 0.781), (0.72, 0.776)])
NAC_LEN = 3.74      # photograph: 3.74 m, inlet cowl joint at 1.0, sleeve split at 2.15-2.3, bare lip to 0.33
NAC_SLEEVE = 2.15   # translating sleeve starts here
CORE = Pchip([(3.30, 0.645), (3.74, 0.605), (4.05, 0.535), (4.34, 0.44)])
PLUG = Pchip([(4.10, 0.345), (4.34, 0.325), (4.65, 0.262), (5.0, 0.15), (5.28, 0.03)])


def nac_flatten(psi, amount):
    """Radius scale for the flattened lower lip. psi: 0 top, pi bottom. amount 0..1"""
    c = np.cos(psi)
    low = np.clip(-c, 0, 1)   # 0 at the side, 1 at the bottom
    k = 1 - 0.155 * amount * low ** 2.2
    return k


# ================================================================== COCKPIT WINDOWS (ground frame)
# Side windows: polygons in the side projection (X, Z), cut along Y. Front windshield: polygon in the
# front projection (Y, Z), cut along X. All for the right side (mirror for the left).
WIN_W1 = [(0.045, 3.622), (0.80, 3.600), (0.635, 3.915), (0.045, 3.930)]   # (Y,Z)
WIN_W2 = [(1.965, 3.602), (2.382, 3.467), (2.570, 3.898), (2.215, 3.882)]  # (X,Z)
WIN_W3 = [(2.462, 3.485), (3.016, 3.620), (3.086, 3.690), (3.108, 3.886), (3.060, 3.935), (2.652, 3.925)]
WIN_CORNER_R = 0.035
FD_X0, FD_X1 = 0.95, 4.17       # stations of the flight-deck lining (inner copy of the skin)


def _poly_dist(P, poly):
    """Distance of points P (N,2) to a polygon, 0 inside."""
    poly = np.asarray(poly, float)
    d2 = np.full(len(P), 1e9)
    inside = np.zeros(len(P), bool)
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        e = b - a
        w = P - a
        t = np.clip((w @ e) / (e @ e), 0, 1)
        d2 = np.minimum(d2, ((w - t[:, None] * e) ** 2).sum(1))
        c = (a[1] > P[:, 1]) != (b[1] > P[:, 1])
        with np.errstate(divide='ignore', invalid='ignore'):
            x = a[0] + (P[:, 1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
        inside ^= c & (P[:, 0] < x)
    return np.where(inside, 0.0, np.sqrt(d2))


def _fit_panes():
    """The panes are flat plates in the real aircraft: one plane through each pane's outline on the smooth skin.
    [(kind, polygon, (a, b, c))]: front panes Z = a X + b |Y| + c, side panes |Y| = a X + b Z + c."""
    th = np.linspace(0, math.pi / 2, 721)
    xs = np.linspace(0.9, 3.4, 501)
    G = [_fus_smooth(np.full_like(th, x), th) for x in xs]
    GY = np.array([g[0] for g in G]); GZ = np.array([g[1] for g in G])
    out = []
    for kind, poly in (('front', WIN_W1), ('side', WIN_W2), ('side', WIN_W3)):
        pts = []
        for i in range(len(poly)):
            a, b = np.array(poly[i]), np.array(poly[(i + 1) % len(poly)])
            for t in (0.0, 0.25, 0.5, 0.75):
                q = a + (b - a) * t
                if kind == 'side':
                    k = int(np.argmin(np.abs(xs - q[0])))
                    pts.append((q[0], np.interp(-q[1], -GZ[k], GY[k]), q[1]))
                else:       # first station (from the front) whose skin reaches this height at this Y
                    zz = np.array([np.interp(q[0], GY[k], GZ[k]) if GY[k].max() > q[0] else 0.0 for k in range(len(xs))])
                    pts.append((np.interp(q[1], np.maximum.accumulate(zz), xs), q[0], q[1]))
        P = np.array(pts)
        A = np.stack([P[:, 0], P[:, 1] if kind == 'front' else P[:, 2], np.ones(len(P))], -1)
        r = np.linalg.lstsq(A, P[:, 2] if kind == 'front' else P[:, 1], rcond=None)[0]
        out.append((kind, poly, r))
    return out


PANES = None


LINING_RIM = 0.030            # depth of the lining at a window's edge


def lining_depth(X, Y, Z, full=0.085, rim=LINING_RIM, soft=0.13):
    """Depth of the flight deck's lining below the skin: thin at the edge of a window, so that the frames do not eat the view
    (Boeing gives 18 degrees up and 15 down through the windshield from the pilot's eye, D6-58325-7 Rev C, 4.4)."""
    x, y, z = np.broadcast_arrays(np.asarray(X, float), np.abs(np.asarray(Y, float)), np.asarray(Z, float))
    d = np.full(x.shape, 9.0)
    for kind, poly in (('front', WIN_W1), ('side', WIN_W2), ('side', WIN_W3)):
        q = np.stack([y, z] if kind == 'front' else [x, z], -1)
        e = _poly_dist(q.reshape(-1, 2), np.asarray(poly, float)).reshape(x.shape)
        d = np.minimum(d, np.where((x < 2.3) if kind == 'front' else (y > 0.45), e, 9.0))
    return rim + (full - rim) * smoothstep(0.0, soft, d)


def _flat_panes(X, Y, Z):
    """Press the skin around each cockpit window onto the plane of its pane: flat under the metal frame (4.5 cm), then back to
    the round hull by 10 cm."""
    global PANES
    m = (X > 1.0) & (X < 3.4) & (Z > 3.3) & (Z < 4.3)
    if not np.any(m):
        return Y, Z
    if PANES is None:
        PANES = _fit_panes()
    Y, Z = np.array(Y, float), np.array(Z, float)
    x, y, z = np.asarray(X)[m], np.abs(Y[m]), Z[m]
    sg = np.where(Y[m] < 0, -1.0, 1.0)
    dist, move = [], []
    for kind, poly, (a, b, c) in PANES:
        if kind == 'front':
            # This pane moves the skin up or down, so the distance counts where the skin arrives, not where it was: the round
            # hull stands up to 6 cm over the plane along the top edge, those points were left out and the edge was a row of
            # teeth. Above the pane the skin comes back to the hull over a longer way.
            zp = a * x + b * y + c
            top = max(p[1] for p in poly)
            q = np.stack([y, np.where(zp > top, top + (zp - top) * 0.6, zp)], -1)
            move.append((np.zeros_like(x), zp - z))
        else:
            q = np.stack([x, z], -1)
            move.append((a * x + b * z + c - y, np.zeros_like(x)))
        dist.append(_poly_dist(q, poly))
    # between two panes each one's part falls with the square of its distance, so every edge lies on its own plane
    near = 1 / (np.array(dist) ** 2 + 1e-8)
    k = near / near.sum(0) * (1 - smoothstep(0.045, 0.10, np.min(dist, 0)))
    Y[m] = sg * (y + sum(w * d[0] for w, d in zip(k, move)))
    Z[m] = z + sum(w * d[1] for w, d in zip(k, move))
    return Y, Z


# ================================================================== PASSENGER WINDOWS / DOORS (for painting)
WIN_Z = 3.625        # window centre height
WIN_WH = (0.245, 0.335)
DOORS = {           # (X_fwd, X_aft, Z_sill, height, side)  side: -1 left, +1 right
    'L1': (4.60, 5.46, 2.71, 1.83, -1), 'R1': (4.27, 5.03, 2.71, 1.65, 1),
    'L2': (31.53, 32.29, 2.73, 1.83, -1), 'R2': (31.53, 32.29, 2.73, 1.65, 1),
    'OW1L': (16.41, 16.97, 3.08, 0.98, -1), 'OW2L': (17.37, 17.93, 3.08, 0.98, -1),
    'OW1R': (16.41, 16.97, 3.08, 0.98, 1), 'OW2R': (17.37, 17.93, 3.08, 0.98, 1),
}
CARGO = {'FWD': (7.97, 9.19, 1.52, 1.22, 1), 'AFT': (27.55, 28.77, 1.72, 1.22, 1)}
OW_WINDOWS = (16.69, 17.65)         # window stations inside the two overwing exit hatches
OW_RANGE = (16.3, 18.1)             # regular window stations suppressed here
# Cabin windows, read one by one on the photograph (the pitch is not constant: windows sit between frames, one bay
# ahead of the wing carries the air risers instead of a window).
_WINDOWS = (6.56, 7.07, 7.58, 8.09, 8.60, 9.11, 9.65, 10.21, 10.77, 11.34, 11.92, 12.45, 13.00, 13.57, 14.12, 15.18,
            15.69, 16.18, 16.69, 17.65, 18.28, 18.86, 19.40, 19.93, 20.45, 20.97, 21.49, 22.02, 22.56, 23.12, 23.67,
            24.24, 24.81, 25.35, 25.86, 26.38, 26.88, 27.40, 27.92, 28.43, 28.93, 29.44)


def window_stations():
    return list(_WINDOWS)


# ================================================================== LANDING GEAR
MG_X, MG_Y = 19.60, 2.86          # main gear axle station, half track
MG_TRUNNION_Z = 2.42              # inside the wing, between rear spar and support beam (skins at 2.17 and 2.70 here)
MG_FOLD = 75.0                    # degrees from down to stowed (rig: MAIN_FOLD in model.js)
MG_TIRE_R, MG_TIRE_W = 0.565, 0.41
MG_WHEEL_DY = 0.435               # wheel offset from the leg centre
MG_STATIC_R = 0.54                # loaded radius (axle height at static load): the tyre is 2.5 cm flat
# Centre of the round belly openings. Photograph from below (N9xxAN, fl_aa): the two openings are 0.34 track apart, |Y| 0.98 +- 0.1;
# the leg at full extension, turned 75 degrees about its trunnion, puts the outer tyre at 1.04 and its face, flush, at 1.09.
MG_WELL_Y = 1.07
NG_X = 4.05
NG_TRUNNION_Z = 1.70
NG_TIRE_R, NG_TIRE_W = 0.343, 0.197
NG_WHEEL_DY = 0.19
NG_STATIC_R = 0.325


# ================================================================== LIVERY CURVES
BLUE = (0.035, 0.105, 0.265)        # deep blue (linear-ish sRGB values used for paint)
ORANGE = (0.96, 0.46, 0.10)
WHITE = (0.93, 0.935, 0.94)
_BELLY = Pchip([(0.0, 2.62), (1.5, 2.44), (4.0, 2.38), (22.0, 2.38), (24.5, 2.46), (27.0, 2.78), (29.0, 3.25),
                (30.7, 3.88), (32.2, 4.52), (33.6, 5.20), (34.8, 5.5)])


def belly_line(X):
    return _BELLY(X)


def nacelle_profile():
    """Fixed nacelle (inlet duct + lip + fan cowl + cascade band). Returns list of (s, r, flatten, part)."""
    pts = []
    for s_ in [1.0, 0.9, 0.8, 0.72, 0.6, 0.45, 0.32, 0.22, 0.14, 0.08, 0.045, 0.022, 0.009]:
        a = 0.45 * (1 - smoothstep(0.0, 0.45, s_))
        pts.append((s_, float(NAC_IN(min(s_, 0.72))) if s_ <= 0.72 else ENG_R_FAN, a, 'inner'))
    for s_ in [0.0, 0.006, 0.018, 0.04, 0.075, 0.13, 0.21, 0.32, 0.47, 0.66, 0.9, 1.2, 1.5, 1.8, 2.0, 2.15]:
        a = 0.45 + 0.55 * smoothstep(0.0, 0.16, s_)
        pts.append((s_, float(NAC_OUT(s_)), a, 'outer'))
    pts.append((2.15, 0.955, 1.0, 'step'))
    pts.append((2.17, 0.94, 1.0, 'cascade'))
    pts.append((2.83, 0.93, 0.9, 'cascade'))
    pts.append((2.85, 0.87, 0.9, 'step'))
    return pts


def sleeve_profile():
    """Translating reverser sleeve (closed ring profile). (s, r, flatten, part)"""
    pts = []
    for s_ in [2.15, 2.3, 2.5, 2.75, 3.0, 3.27, 3.5, 3.66, 3.74]:
        a = 1.0 - 0.55 * smoothstep(2.15, 3.74, s_)
        pts.append((s_, float(NAC_OUT(s_)), a, 'outer'))
    pts.append((3.745, 0.815, 0.45, 'lip'))
    for s_ in [3.72, 3.5, 3.2, 2.9, 2.55, 2.3]:
        a = 0.2
        pts.append((s_, 0.800 + 0.05 * smoothstep(3.72, 2.45, s_), a, 'duct'))
    pts.append((2.2, 0.93, 0.8, 'step'))
    return pts


def nac_v_coords(profile, v0, v1):
    P = np.array([(p[0], p[1]) for p in profile])
    seg = np.concatenate([[0], np.cumsum(np.hypot(np.diff(P[:, 0]), np.diff(P[:, 1])))])
    return v0 + (v1 - v0) * seg / seg[-1]
