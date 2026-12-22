"""UH-60M exterior hull shapes (design frame G: x right, y forward from the mast, z up from the ground).

The fuselage is one lofted skin: a nose section and a cabin section share the same sides and belly; above the shoulder
the skin is max(nose top, min(cabin roof, windscreen planes)). The three windscreen panes therefore lie in true planes,
and every width used elsewhere (doors, cabin lining, parts on the skin) is read from the same section (outline())."""
import math
from functools import lru_cache
import numpy as np
from outlines import WS_P, WS_NX, WS_NY, WS_NZ, WS_X, windscreen_y
from lib import (pchip, half_profile, ring_from_half, loft_rings, new_mesh_obj, airfoil, smoothstep)

# ------------------------------------------------------------------------------------------------ fuselage
# sides and belly: y, zb (belly), zm (z of max width), w (half width), nb (belly corner exponent)
BODY = np.array([
    [4.745, 0.930, 0.985, 0.085, 2.0],
    [4.725, 0.860, 0.985, 0.300, 2.5],     # from above the nose is a blunt half ellipse
    [4.670, 0.795, 0.985, 0.450, 2.8],
    [4.580, 0.735, 0.990, 0.568, 3.0],
    [4.400, 0.655, 1.000, 0.700, 3.2],
    [4.200, 0.585, 1.010, 0.802, 3.3],
    [4.000, 0.530, 1.020, 0.876, 3.2],
    [3.800, 0.500, 1.035, 0.931, 3.2],
    [3.550, 0.478, 1.050, 0.984, 3.2],
    [3.300, 0.466, 1.070, 1.032, 3.3],
    [2.900, 0.460, 1.095, 1.100, 3.4],
    [2.570, 0.458, 1.115, 1.145, 3.5],
    [2.200, 0.454, 1.130, 1.170, 3.6],
    [1.500, 0.440, 1.140, 1.180, 3.8],
    [0.000, 0.400, 1.140, 1.180, 3.8],
    [-1.10, 0.375, 1.140, 1.180, 3.8],
    [-1.70, 0.380, 1.140, 1.170, 3.6],
    [-2.50, 0.420, 1.160, 1.080, 3.2],
    [-3.30, 0.460, 1.200, 0.900, 3.0],
    [-4.10, 0.500, 1.240, 0.665, 2.8],
    [-5.00, 0.560, 1.250, 0.525, 2.6],
    [-6.20, 0.690, 1.240, 0.430, 2.5],
    [-7.50, 0.780, 1.220, 0.355, 2.4],
    [-8.30, 0.835, 1.200, 0.275, 2.3],
    [-8.80, 0.905, 1.190, 0.195, 2.2],
    [-9.20, 0.985, 1.180, 0.135, 2.2],
    [-9.43, 1.050, 1.170, 0.085, 2.2],     # the tail cone ends in an oblique pointed edge under the stabilator
])
# nose top: y, zt (crown), nt (shoulder exponent), drop (how much lower the skin is at the shoulder than at the crown)
NOSE = np.array([
    [4.745, 1.045, 2.0, 0.00],
    [4.725, 1.105, 2.4, 0.00],
    [4.670, 1.160, 2.6, 0.00],
    [4.580, 1.210, 2.8, 0.01],
    [4.400, 1.280, 3.0, 0.03],
    [4.200, 1.358, 3.3, 0.05],
    [4.000, 1.432, 3.8, 0.07],
    [3.850, 1.480, 4.4, 0.08],
    [3.650, 1.532, 5.2, 0.09],
    [3.500, 1.565, 5.6, 0.10],
    [3.300, 1.610, 5.6, 0.10],
    [2.700, 1.700, 5.6, 0.10],
])
# cabin roof: y, zt, nt, tt
ROOF = np.array([
    [4.000, 1.700, 4.2, 0.13],
    [3.300, 2.045, 4.4, 0.13],
    [3.200, 2.108, 4.5, 0.13],
    [3.100, 2.162, 4.6, 0.12],
    [3.000, 2.203, 4.7, 0.12],
    [2.800, 2.240, 4.7, 0.12],
    [2.500, 2.258, 4.7, 0.12],
    [2.200, 2.268, 4.7, 0.12],
    [1.500, 2.280, 4.7, 0.12],
    [-1.10, 2.280, 4.7, 0.12],
    [-1.70, 2.270, 4.4, 0.13],
    [-2.50, 2.230, 3.6, 0.18],
    [-3.30, 2.130, 3.0, 0.22],
    [-4.10, 1.985, 2.8, 0.20],
    [-5.00, 1.875, 2.6, 0.18],
    [-6.20, 1.725, 2.5, 0.15],
    [-7.50, 1.555, 2.4, 0.12],
    [-8.30, 1.480, 2.4, 0.10],
    [-8.80, 1.445, 2.4, 0.10],
    [-9.20, 1.415, 2.4, 0.10],
    [-9.43, 1.390, 2.4, 0.10],
])
BROW_Z, BROW_SLOPE, BROW_K = 2.065, 0.52, 0.05      # top edge of the panes; the roof rises behind it
Y_NOSE, Y_TAIL = 4.745, -9.43

def windscreen_z(x, y):
    """Height of the windscreen planes over (x, y)."""
    ax = np.abs(x)
    return WS_P[1] - (WS_NY * (y - WS_P[0]) + WS_NX * np.maximum(0.0, ax - WS_X)) / WS_NZ


def base_crease_z(x):
    """Height of the panes' lower edge (where they leave the nose) at x."""
    for y in np.arange(4.00, 3.40, -0.005):
        yy = round(float(y), 3)
        if abs(roof_at(yy, x) - float(windscreen_z(x, yy))) < 1e-3:
            return float(windscreen_z(x, yy))
    return None


def body_params(y):
    ys = BODY[::-1, 0]
    return [float(pchip(ys, BODY[::-1, k], y)) for k in range(1, 5)]


def _top(tab, y):
    y = min(max(y, tab[-1, 0]), tab[0, 0])
    return [float(pchip(tab[::-1, 0], tab[::-1, k], y)) for k in range(1, 4)]


def fuse_params(y):
    """Section parameters (zb, zm, zt, w, nb, nt, tt) at station y; zt is the crown on the centre line. Aft of the
    windscreen they describe the section exactly, forward of it only the crown, the sides and the belly."""
    y = float(np.asarray(y))
    zb, zm, w, nb = body_params(y)
    zt, nt, tt = _top(ROOF, y)
    if y > 2.7:
        zt = float(outline(round(y, 3))[1][-1])
    return zb, zm, zt, w, nb, nt, tt


@lru_cache(maxsize=4096)
def outline(y):
    """Dense right half of the section at y: arrays x, z from the belly centre up and over to the crown, and the index
    ranges of the pane crease (or None)."""
    zb, zm, w, nb = body_params(y)
    zt, nt, tt = _top(ROOF, y)
    n = 240
    x, z = half_profile(w, zb, zm, zt, nb, nt, tt, n=2 * n)
    if y <= 2.7:
        return x, z, None
    k = int(np.argmax(x))
    xl, zl = x[:k + 1], z[:k + 1]
    xc, zc = x[k:][::-1], z[k:][::-1]                      # roof, x rising
    xg = np.unique(np.concatenate([np.linspace(0, w, n), w * (1 - np.linspace(0, 1, 60) ** 3 * 0.1), xc, [WS_X]]))
    c = np.interp(xg, xc, zc)
    # the roof rolls down to the top edge of the side panes (the eyebrow windows sit in this roll)
    b = BROW_Z + BROW_SLOPE * (windscreen_y(xg, BROW_Z) - y)
    h = np.clip(0.5 + 0.5 * (c - b) / BROW_K, 0, 1)
    c = c * (1 - h) + b * h - BROW_K * h * (1 - h)
    p = windscreen_z(xg, y)
    p = p - 3.0 * max(0.0, y - 3.735) * smoothstep(0.55, 0.95, xg)     # (no sliver of pane plane beside the nose)
    up = np.minimum(c, p)
    if y >= NOSE[-1, 0]:
        zn, nn, drop = _top(NOSE, y)
        q = np.minimum(xg / w, 1.0)
        up = np.maximum(up, zm + (zn - drop * q * q - zm) * (1 - q ** nn) ** (1 / nn))
    up[-1] = zm
    # the crease where the panes start, seen from the side: outermost x where the skin leaves both nose and roof
    on = np.abs(up - p) < 1e-9
    crease = float(xg[on].max()) if on.any() else None
    return np.concatenate([xl, xg[::-1][1:]]), np.concatenate([zl, up[::-1][1:]]), crease


def fuse_halfwidth_at(y, z):
    """Half width of the fuselage at station y and height z (for placing parts on the skin)."""
    y = min(max(float(y), Y_TAIL), Y_NOSE)
    x, zz, _ = outline(round(y, 2))
    k = int(np.argmax(x))
    if z <= zz[k]:
        return float(np.interp(z, zz[:k + 1], x[:k + 1]))
    return float(np.interp(z, zz[k:], x[k:]))


def roof_at(y, x):
    """Height of the skin over (x, y), above the shoulder."""
    xx, zz, _ = outline(round(min(max(float(y), Y_TAIL), Y_NOSE), 2))
    k = int(np.argmax(xx))
    return float(np.interp(abs(x), xx[k:][::-1], zz[k:][::-1]))


def skin_normal(y, z, side):
    """Outward normal of the side skin at (y, z)."""
    d = 0.02
    hy = (fuse_halfwidth_at(y + d, z) - fuse_halfwidth_at(y - d, z)) / (2 * d)
    hz = (fuse_halfwidth_at(y, z + d) - fuse_halfwidth_at(y, z - d)) / (2 * d)
    n = np.array([1.0, -hy, -hz])
    n /= np.linalg.norm(n)
    n[0] *= side
    return n


def _resample(y, n_low, n_side, n_top):
    """Fixed number of points: belly centre -> max width -> shoulder / pane crease -> post line |x| = WS_X -> crown."""
    x, z, crease = outline(round(float(y), 4))
    L = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(z)))])
    k = int(np.argmax(x))
    L_w = L[k]
    L_post = float(np.interp(-min(WS_X, x[k] * 0.5), -x[k:], L[k:]))
    # shoulder anchor: on the pane crease along the A pillar, gliding to a fixed share of the arc fore and aft of it
    frac = 0.60 * (L_post - L_w)
    L_s = L_w + frac
    if crease is not None and 2.93 < y < 3.56:
        L_s = float(np.interp(-crease, -x[k:], L[k:]))
        L_s = min(max(L_s, L_w + 0.10 * (L_post - L_w)), L_post - 0.12 * (L_post - L_w))
    elif 2.60 < y <= 2.93 or 3.56 <= y < 3.80:
        aft = y < 3.0
        x2, z2, c2 = outline(2.95 if aft else 3.55)
        k2 = int(np.argmax(x2))
        L2 = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x2), np.diff(z2)))])
        L2 = L2 - L2[k2]
        share = float(np.interp(-(c2 or 0.8), -x2[k2:], L2[k2:])) / float(np.interp(-WS_X, -x2[k2:], L2[k2:]))
        t = float(smoothstep(2.60, 2.93, y) if aft else smoothstep(3.80, 3.56, y))
        L_s = L_w + (L_post - L_w) * (0.60 + (share - 0.60) * t)
    # belly to waist: half of the points by length, half by how much the skin turns (the tight corner of the belly: with
    # even steps its faces turn ten degrees each and the edge of the sunlight runs along it as a saw)
    seg = np.diff(L[:k + 1])
    turn = np.zeros(k)
    real = np.flatnonzero(seg > 1e-6 * L_w)                                 # (the first rings hold doubled points)
    turn[real[1:]] = np.abs(np.diff(np.unwrap(np.arctan2(np.diff(z[:k + 1])[real], np.diff(x[:k + 1])[real]))))
    turn = np.convolve(turn, np.ones(9) / 9, 'same') * (seg > 1e-6 * L_w)
    share = np.concatenate([[0], np.cumsum(seg / L_w + turn / max(turn.sum(), 1e-6) * float(smoothstep(4.72, 4.55, y)))])
    low = np.interp(np.linspace(0, share[-1], n_low + 1), share, L[:k + 1])
    u = np.concatenate([low, np.linspace(L_w, L_s, n_side + 1)[1:],
                        np.linspace(L_s, L_post, n_top + 1)[1:], np.linspace(L_post, L[-1], 5)[1:]])
    xx, zz = np.interp(u, L, x), np.interp(u, L, z)
    xx[0] = xx[-1] = 0.0
    return xx, zz


def fuse_stations():
    return np.concatenate([[4.745, 4.738, 4.725, 4.70], np.linspace(4.66, 3.85, 14), np.linspace(3.81, 2.53, 33),
                           [2.40, 2.20, 1.90, 1.50, 1.00, 0.45, -0.15, -0.75, -1.20, -1.50],
                           np.linspace(-1.75, -8.3, 27), np.linspace(-8.55, Y_TAIL, 6)])


def build_fuselage(mat):
    rings = []
    for y in fuse_stations():
        x, z = _resample(y, 16, 9, 9)
        rings.append(ring_from_half(y, x, z))
    tip = (0.0, 4.752, 0.985)
    verts, faces = loft_rings(rings, cap_start=tip, cap_end='fan')
    return new_mesh_obj('fuselage', verts, faces, mat, smooth=True, sharp_deg=17)


# ------------------------------------------------------------------------------------------------ doghouse
# forward pylon fairing (over the transmission): y, zt (top), w (half width at the foot), nt, tt
DOG = np.array([
    [2.760, 2.215, 0.400, 5.0, 0.10],
    [2.680, 2.285, 0.610, 5.5, 0.12],
    [2.550, 2.360, 0.730, 6.0, 0.14],
    [2.350, 2.440, 0.785, 7.5, 0.16],
    [2.000, 2.545, 0.812, 9.0, 0.17],
    [1.600, 2.625, 0.818, 9.5, 0.17],
    [1.200, 2.690, 0.818, 9.5, 0.17],
    [0.980, 2.718, 0.812, 9.0, 0.16],
    [0.860, 2.730, 0.745, 7.0, 0.13],      # the sides step in: room for the engine inlets and the bullet fairings
    [0.700, 2.742, 0.655, 7.0, 0.10],
    [0.500, 2.750, 0.620, 7.0, 0.08],
    [-0.500, 2.758, 0.620, 7.0, 0.05],
    [-1.350, 2.735, 0.640, 7.0, 0.04],
    [-1.500, 2.725, 0.640, 7.0, 0.04],
])
# aft fairing (oil cooler, APU, between and behind the exhausts): y, zt (deck), w (half width of the deck edge)
AFT = np.array([
    [-1.300, 2.722, 0.900],
    [-1.700, 2.716, 0.965],
    [-2.100, 2.672, 0.940],
    [-2.500, 2.590, 0.845],
    [-2.900, 2.470, 0.710],
    [-3.300, 2.325, 0.570],
    [-3.700, 2.185, 0.450],
    [-4.100, 2.065, 0.352],
    [-4.600, 1.962, 0.265],
    [-5.050, 1.905, 0.205],
    [-5.250, 1.870, 0.180],
])


def dog_params(y):
    return [float(pchip(DOG[::-1, 0], DOG[::-1, k], y)) for k in range(1, 5)]


def aft_params(y):
    y = min(max(y, AFT[-1, 0]), AFT[0, 0])
    return [float(pchip(AFT[::-1, 0], AFT[::-1, k], y)) for k in (1, 2)]


def dog_side_x(y, z):
    """Half width of the forward fairing at (y, z)."""
    zt, w, nt, tt = dog_params(y)
    x, zz = half_profile(w, 1.98, 2.10, zt, 2.0, nt, tt, n=160)
    k = int(np.argmax(x))
    return float(np.interp(z, zz[k:], x[k:]))


def build_doghouse(mat):
    rings = []
    for y in np.concatenate([np.linspace(2.76, 2.30, 10), np.linspace(2.15, 1.05, 7), np.linspace(0.98, 0.50, 8), np.linspace(0.1, -1.5, 4)]):
        zt, w, nt, tt = dog_params(y)
        x, z = half_profile(w, 1.98, 2.10, zt, 2.0, nt, tt, n=24)
        rings.append(ring_from_half(y, x, z))
    v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
    fwd = new_mesh_obj('doghouse', v, f, mat, smooth=True, sharp_deg=60)
    # aft fairing: vertical walls with a fillet at the foot, a crisp deck edge and a slightly crowned deck
    rings = []
    for y in np.concatenate([np.linspace(-1.30, -4.6, 18), np.linspace(-4.75, -5.25, 4)]):
        zt, w = aft_params(y)
        zr = roof_at(y, w)
        h = max(zt - zr, 0.05)
        r = min(0.045, 0.35 * h, 0.35 * w)
        fl = min(0.10, 0.5 * h)
        pts = [(w + 1.1 * fl, roof_at(y, w + 1.1 * fl) - 0.05), (w + 0.75 * fl, zr + 0.02 * h - 0.012), (w + 0.36 * fl, zr + 0.30 * fl),
               (w + 0.12 * fl, zr + 0.75 * fl), (w + 0.02 * fl, zr + 1.35 * fl), (w - 0.004, zt - 0.45 * (h - 1.35 * fl) - 0.02)]
        pts += [(w - r + r * math.cos(a), zt - 0.012 - r + r * math.sin(a)) for a in np.linspace(0, math.pi / 2, 5)]
        pts += [(w * k, zt - 0.012 * k * k) for k in (0.72, 0.45, 0.2)]
        x = np.array([0.0] + [p[0] for p in pts] + [0.0])
        z = np.array([zr - 0.25] + [p[1] for p in pts] + [zt])
        rings.append(ring_from_half(y, x, z))
    v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
    aft = new_mesh_obj('_dog_aft', v, f, mat, smooth=True, sharp_deg=50)
    from lib import join
    return join([fwd, aft], 'doghouse')


# ------------------------------------------------------------------------------------------------ engine nacelles
NAC_X, NAC_Z = 0.86, 2.40
NAC_Y0, NAC_Y1 = 0.41, -1.43


def _ring(cx, cz, rx, rz, y, side, n=36, e=2.15):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    ca, sa = np.cos(a), np.sin(a)
    x = cx + rx * np.sign(ca) * np.abs(ca) ** (2 / e)
    z = cz + rz * np.sign(sa) * np.abs(sa) ** (2 / e)
    return np.stack([side * x, np.full_like(x, y), z], 1)


def build_nacelle(side, mat):
    """Inlet lip and dark anti-iced front ring, a step up to the cowl panels, the cowl to the exhaust joint."""
    prof = [(-0.16, 0.205), (0.05, 0.212), (0.22, 0.222), (0.33, 0.238), (0.385, 0.252), (0.405, 0.268), (0.410, 0.279),
            (0.402, 0.291), (0.375, 0.301), (0.30, 0.308), (0.172, 0.311), (0.170, 0.329), (0.160, 0.333), (-0.17, 0.336),
            (-0.60, 0.334), (-1.05, 0.328), (-1.418, 0.319), (-1.430, 0.312)]
    rings = [_ring(NAC_X, NAC_Z, r, r * 1.015, y, side) for y, r in prof]
    v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
    return new_mesh_obj(f'nacelle_{"R" if side > 0 else "L"}', v, f, mat, smooth=True, sharp_deg=48)


# ------------------------------------------------------------------------------------------------ exhaust suppressor
# (HIRSS with the upturned outlets of the UH-60M): the round duct sweeps inboard into the aft fairing; its outboard skin
# runs on aft as a pointed flap, and the gas leaves between the flap and the fairing, upward and aft.
HIR = np.array([
    # y      cx     rx     half height  (the top follows the deck)
    [-1.430, 0.860, 0.323, 0.326],
    [-1.600, 0.860, 0.324, 0.322],
    [-1.900, 0.838, 0.302, 0.300],
    [-2.200, 0.775, 0.275, 0.262],
    [-2.500, 0.675, 0.240, 0.215],
    [-2.800, 0.545, 0.195, 0.165],
    [-3.050, 0.420, 0.150, 0.120],
])
FLAP_U = np.array([[1.020, -1.48, 2.675], [1.100, -1.90, 2.712], [1.200, -2.35, 2.738], [1.305, -2.82, 2.764], [1.415, -3.30, 2.796]])
FLAP_L = np.array([[1.150, -1.48, 2.545], [1.172, -1.82, 2.540], [1.205, -2.16, 2.560], [1.250, -2.52, 2.600], [1.305, -2.90, 2.655]])


def hir_params(y):
    cx, rx, rz = [float(pchip(HIR[::-1, 0], HIR[::-1, k], y)) for k in (1, 2, 3)]
    top = aft_params(y)[0] + 0.010 if y < -1.6 else 2.726
    return cx, top - rz, rx, rz


def nozzle_point(side):
    """Centre of the exhaust mouth (contract empties nozzle_1 / nozzle_2)."""
    return (side * 1.13, -2.55, 2.68)


def build_hirss(side, mat, soot):
    from lib import add_modifier_apply, join
    s = 'R' if side > 0 else 'L'
    rings = []
    for y in np.concatenate([[-1.43, -1.445], np.linspace(-1.55, -3.05, 13)]):
        cx, cz, rx, rz = hir_params(y)
        k = 0.985 if y > -1.44 else 1.0
        rings.append(_ring(cx, cz, rx * k, rz * k, y, side))
    v, f = loft_rings(rings, cap_start='fan', cap_end='fan')
    body = new_mesh_obj(f'hirss_{s}', v, f, mat, smooth=True, sharp_deg=50)
    # flap sheet: deck edge -> upper edge -> lower edge -> duct skin; the top closes only over the front half
    t = np.linspace(0, 1, 9)
    U = np.stack([np.interp(t, np.linspace(0, 1, len(FLAP_U)), FLAP_U[:, k]) for k in range(3)], 1)
    Lo = np.stack([np.interp(t, np.linspace(0, 1, len(FLAP_L)), FLAP_L[:, k]) for k in range(3)], 1)
    rows = []
    for i in range(len(t)):
        yd = max(U[i, 1], -2.95)
        D = np.array([aft_params(yd)[1] - 0.05, yd, aft_params(yd)[0] - 0.004])
        yb = Lo[i, 1]
        cx, cz, rx, rz = hir_params(yb)
        a = math.radians(6)
        B = np.array([cx + rx * math.cos(a) - 0.012, yb + 0.05, cz + rz * math.sin(a)])
        M1 = Lo[i] * 0.45 + B * 0.55 + np.array([-0.018 * t[i] - 0.0, 0, 0.0])
        mid = 0.5 * (U[i] + Lo[i]) + np.array([0.012, 0, 0.008]) * (1 - 0.6 * t[i])
        rows.append(np.array([D, 0.5 * (D + U[i]), U[i], mid, Lo[i], M1, B]))
    verts, faces = [], []
    m = len(rows[0])
    for r in rows:
        verts += [(side * p[0], p[1], p[2]) for p in r]
    for i in range(len(rows) - 1):
        for j in range(m - 1):
            if j < 2 and t[i] >= 0.49:
                continue                                                         # the mouth, open upward
            q = (i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j)
            faces.append(q if side < 0 else q[::-1])
    flap = new_mesh_obj('_flap', verts, faces, mat, smooth=True, recalc=False)
    # outward = away from the duct axis
    me = flap.data
    c = sum(((p.center.x * side - 0.9) * p.normal.x * side + (p.center.z - 2.45) * p.normal.z) * p.area for p in me.polygons)
    if c < 0:
        me.flip_normals()
    me.materials.append(soot)
    add_modifier_apply(flap, 'SOLIDIFY', thickness=0.016, offset=-1.0, material_offset=1, material_offset_rim=0, use_even_offset=True)
    from lib import mark_sharp
    mark_sharp(flap, 40)
    return join([body, flap], f'hirss_{s}')


# ------------------------------------------------------------------------------------------------ tail pylon
# z, leading edge y, trailing edge y, thickness ratio
PYLON = np.array([
    [1.050, -7.420, -9.430, 0.130],
    [1.200, -7.570, -9.520, 0.140],
    [1.620, -7.990, -9.660, 0.150],
    [2.120, -8.487, -9.715, 0.160],
    [2.560, -8.925, -10.040, 0.160],
    [3.000, -9.363, -10.420, 0.155],
    [3.300, -9.660, -10.660, 0.150],
    [3.560, -9.900, -10.780, 0.140],
])


def pylon_params(z):
    return [float(pchip(PYLON[:, 0], PYLON[:, k], z)) for k in (1, 2, 3)]


def build_pylon(mat, n=26):
    af = airfoil(n=n, t=1.0)
    rings = []
    zs = np.concatenate([np.linspace(1.05, 1.60, 5), np.linspace(1.72, 3.30, 13), [3.44, 3.56]])
    for k, z in enumerate(zs):
        y_le, y_te, th = pylon_params(z)
        chord = y_le - y_te
        k_th = 1.0 if z < 3.35 else math.sqrt(max(0.05, 1 - ((z - 3.35) / 0.24) ** 2))
        rings.append(np.array([(zc * chord * th * k_th, y_le - xc * chord, z) for xc, zc in af]))
    verts, faces = loft_rings(rings, cap_start='fan', cap_end='fan')
    return new_mesh_obj('pylon', verts, faces, mat, smooth=True, sharp_deg=60)


# ------------------------------------------------------------------------------------------------ stabilator
STAB_HINGE = (0.0, -9.15, 1.47)
STAB_SPAN = 4.38


def build_stabilator(mat, n=20):
    af = airfoil(n=n, t=0.135)
    rings = []
    hs = STAB_SPAN / 2
    xs = np.concatenate([[0.0, 0.18, 0.5, 0.9, 1.3, 1.7, 1.95], hs - 0.10 + 0.10 * np.sin(np.linspace(0, math.pi / 2, 7))])
    xs = np.concatenate([-xs[::-1], xs[1:]])
    for x in xs:
        s = abs(x) / hs
        chord = 1.055 - 0.20 * s
        y_le = -8.80 - 0.09 * s
        d = max(0.0, (abs(x) - (hs - 0.10)) / 0.10)
        th = math.sqrt(max(0.0, 1 - d * d)) * 0.97 + 0.03          # rounded tip caps
        inset = 0.05 * (1 - math.sqrt(max(0.0, 1 - d * d)))
        rings.append(np.array([(x, y_le - inset - xc * (chord - 2 * inset), STAB_HINGE[2] + zc * chord * th) for xc, zc in af]))
    verts, faces = loft_rings(rings, cap_start='fan', cap_end='fan')
    return new_mesh_obj('ctl_stabilator', verts, faces, mat, smooth=True, sharp_deg=50)


# ------------------------------------------------------------------------------------------------ tail drive-shaft cover
def shaft_top(y):
    return fuse_params(y)[2] + 0.105


def build_shaft_cover(mat):
    rings = []
    for y in np.concatenate([np.linspace(-4.75, -7.55, 16), np.linspace(-7.65, -7.95, 4)]):
        zt = fuse_params(y)[2]
        k = 1.0 if y > -7.6 else 1.0 - (-7.6 - y) / 0.45
        x, z = half_profile(0.172, zt - 0.14, zt - 0.03, zt + 0.105 * k, 2.0, 3.0, 0.04, n=12)
        rings.append(ring_from_half(y, x, z))
    verts, faces = loft_rings(rings, cap_start='fan', cap_end='fan')
    return new_mesh_obj('shaft_cover', verts, faces, mat, smooth=True, sharp_deg=60)
