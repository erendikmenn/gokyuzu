"""Canadair NF-5A geometry (pure numpy: no bpy, also imported by the texture compositor).

Design frame ("drawing frame", as the F-16 build): s = meters aft of the pitot tip, y = meters to the right, z = meters
above the ground with the gear at static load. Blender frame: X = y, Y = CG_S - s (nose +Y), Z = z - CG_Z (origin = CG).

Layout: the dimensioned USAF three-view of the F-5A (public domain, Wikimedia Commons "Northrop F-5A Freedom Fighter
3-view line drawing"), whose figures are used as printed:
  length 563.32 in, wheelbase 184.49 in, track 132.58 in, height 158.10 in, canopy top 100.5 in, width over the intakes
  70.42 in, wing chord plane 48.90 in above the ground, root / tip chord 134.65 / 26.93 in, 32 deg leading edge, no
  dihedral or incidence, span over the tip tanks 310 in, stabilizer 80 / 20 in chords, 169.58 in span, 32.75 deg leading
  edge, 4 deg cathedral, hinge line 9.78 in below the reference line (which is 56.4 in up), fin tip chord 28 in.
Everything between the figures was read off that drawing with a metric grid (+-0.02 m) and checked with a bundle
adjustment of six openly licensed photographs (docs/aircraft/nf5-veri.md). Hinge lines, airfoil and centre of gravity:
NASA CR-2484 (F-5A: leading-edge flap 15 % chord, trailing-edge hinge 73.9 %, rudder 70 %, NACA 65A004.8; centre of
gravity 16.6 % MAC at take-off, 22 % at landing).
"""
import math
import numpy as np

CG_S = 8.40      # CG station: 18 % MAC, between the published take-off and landing values; main wheels 0.68 m aft
CG_Z = 1.35      # CG height above the ground (gear static)
LENGTH = 14.31
# The cockpit parts (panel, seat, eye, pilot) are laid out in a frame of their own; this moves them to their real place.
# Two side photographs put the head rest at s 5.83 and the pilot's helmet at 5.64 ... 5.72.
CK_DS, CK_DZ = 0.06, -0.045

D2R = math.pi / 180


def to_bl(P):
    """(..., 3) design (s, y, z) -> Blender (x, y, z)."""
    P = np.asarray(P, float)
    return np.stack([P[..., 1], CG_S - P[..., 0], P[..., 2] - CG_Z], axis=-1)


def bl(s, y, z):
    return (float(y), float(CG_S - s), float(z - CG_Z))


# ----------------------------------------------------------------------------------------------------------------------
class MD:
    """Mesh data in the design frame. faces: list of index tuples; mat: per-face material slot (int)."""

    def __init__(self, verts=None, faces=None, mat=None, name='mesh'):
        self.verts = np.zeros((0, 3)) if verts is None else np.asarray(verts, float).reshape(-1, 3)
        self.faces = [] if faces is None else [tuple(int(i) for i in f) for f in faces]
        self.mat = mat if mat is not None else [0] * len(self.faces)
        self.name = name
        self.sharp = []

    def add(self, o, mat=None):
        off = len(self.verts)
        self.verts = np.concatenate([self.verts, o.verts]) if len(self.verts) else o.verts.copy()
        self.faces += [tuple(i + off for i in f) for f in o.faces]
        self.mat += [mat] * len(o.faces) if mat is not None else list(o.mat)
        self.sharp += [(a + off, b + off) for a, b in o.sharp]
        return self

    def set_mat(self, m):
        self.mat = [m] * len(self.faces)
        return self

    def tris(self):
        return sum(len(f) - 2 for f in self.faces)

    def transformed(self, fn):
        o = MD(fn(self.verts.copy()), list(self.faces), list(self.mat), self.name)
        o.sharp = list(self.sharp)
        return o

    def flipped(self):
        self.faces = [f[::-1] for f in self.faces]
        return self

    def mirrored(self):
        """Mirror across y = 0 (winding flipped)."""
        V = self.verts.copy()
        V[:, 1] *= -1
        o = MD(V, [f[::-1] for f in self.faces], list(self.mat), self.name)
        o.sharp = list(self.sharp)
        return o


def grid(rows, flip=False, wrap=False, cap0=False, cap1=False):
    """Mesh from a (R, C, 3) array of rings. wrap: rings are closed loops. cap0/cap1: fan-close the first/last ring
    (wrap only) to its centroid."""
    rows = np.asarray(rows, float)
    R, C = rows.shape[:2]
    V = rows.reshape(-1, 3)
    faces = []
    cc = C if wrap else C - 1
    for r in range(R - 1):
        for c in range(cc):
            c2 = (c + 1) % C
            f = (r * C + c, r * C + c2, (r + 1) * C + c2, (r + 1) * C + c)
            faces.append(f[::-1] if flip else f)
    md = MD(V, faces)
    if wrap and (cap0 or cap1):
        extra = []
        for which, ok in ((0, cap0), (R - 1, cap1)):
            if not ok:
                continue
            ci = len(V) + len(extra)
            extra.append(rows[which].mean(0))
            for c in range(C):
                c2 = (c + 1) % C
                f = (which * C + c2, which * C + c, ci)
                if which == R - 1:
                    f = f[::-1]
                faces.append(f[::-1] if flip else f)
        md = MD(np.concatenate([V, np.array(extra)]), faces)
    return md


def pchip(xk, yk, x):
    """Monotone cubic (Fritsch-Carlson) interpolation; yk may be (n, k)."""
    xk = np.asarray(xk, float)
    yk = np.asarray(yk, float)
    x = np.atleast_1d(np.asarray(x, float))
    n = len(xk)
    Y = yk.reshape(n, -1)
    h = np.diff(xk)
    delta = np.diff(Y, axis=0) / h[:, None]
    d = np.zeros_like(Y)
    if n == 2:
        d[:] = delta[0]
    else:
        w1 = 2 * h[1:] + h[:-1]
        w2 = h[1:] + 2 * h[:-1]
        dm, dp = delta[:-1], delta[1:]
        same = (np.sign(dm) * np.sign(dp)) > 0
        with np.errstate(divide='ignore', invalid='ignore'):
            hm = (w1[:, None] + w2[:, None]) / (w1[:, None] / dm + w2[:, None] / dp)
        d[1:-1] = np.where(same, hm, 0.0)
        d[0] = np.where(np.sign(delta[0]) != np.sign(d[1]), 0, delta[0]) if n > 2 else delta[0]
        d[-1] = delta[-1]
        d[0] = delta[0]
        d[-1] = delta[-1]
        for k in (0, -1):
            d[k] = np.where(np.sign(d[k]) != np.sign(delta[0 if k == 0 else -1]), 0, d[k])
    i = np.clip(np.searchsorted(xk, x) - 1, 0, n - 2)
    t = ((x - xk[i]) / h[i])[:, None]
    hh = h[i][:, None]
    out = ((2 * t**3 - 3 * t**2 + 1) * Y[i] + (t**3 - 2 * t**2 + t) * hh * d[i] + (-2 * t**3 + 3 * t**2) * Y[i + 1]
           + (t**3 - t**2) * hh * d[i + 1])
    out = np.where((x < xk[0])[:, None], Y[0], out)
    out = np.where((x > xk[-1])[:, None], Y[-1], out)
    return out.reshape((len(x),) + yk.shape[1:])


def smoothstep(e0, e1, x):
    t = np.clip((np.asarray(x, float) - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ----------------------------------------------------------------------------------------------------------------------
# Primitives
def revolve(profile, origin, axis=(1, 0, 0), n=24, up=(0, 0, 1), close0=True, close1=True):
    """Body of revolution: profile (x along the axis, r) -> closed mesh."""
    ax = np.asarray(axis, float) / np.linalg.norm(axis)
    u = np.asarray(up, float)
    if abs(np.dot(u, ax)) > 0.95:
        u = np.array([1.0, 0, 0]) if abs(ax[0]) < 0.9 else np.array([0, 0, 1.0])
    u = u - ax * np.dot(u, ax)
    u /= np.linalg.norm(u)
    v = np.cross(ax, u)
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    rings = []
    for x, r in profile:
        rings.append([np.asarray(origin) + ax * x + r * (math.cos(t) * u + math.sin(t) * v) for t in a])
    rings = np.array(rings)
    rs = np.asarray(profile)[:, 1]
    md = grid(rings, wrap=True, cap0=close0 and rs[0] > 1e-6, cap1=close1 and rs[-1] > 1e-6)
    # a zero-radius ring collapses: fine for the renderer (degenerate quads become triangles after merge-by-distance)
    return md


def tube(pts, r, n=8):
    """Closed tube along a polyline (design frame)."""
    P = np.asarray(pts, float)
    rings = []
    for i in range(len(P)):
        t = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        u = np.cross(t, (0, 0, 1.0))
        if np.linalg.norm(u) < 1e-6:
            u = np.cross(t, (0, 1.0, 0))
        u /= np.linalg.norm(u)
        v = np.cross(t, u)
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        rings.append([P[i] + r * (math.cos(x) * u + math.sin(x) * v) for x in a])
    return grid(np.array(rings), wrap=True, cap0=True, cap1=True)


def box_poly_extrude(poly, a0, a1, axis='y'):
    """Extrude a 2-D polygon (s, z) [axis y] / (s, y) [axis z] / (y, z) [axis s] between a0 and a1."""
    P = np.asarray(poly, float)
    n = len(P)
    V = []
    for a in (a0, a1):
        for p, q in P:
            if axis == 'y':
                V.append((p, a, q))
            elif axis == 'z':
                V.append((p, q, a))
            else:
                V.append((a, p, q))
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    md = MD(np.array(V), faces)
    return fix_winding(md)


def fix_winding(md):
    """Orient faces of a closed convex-ish solid outward from its centroid."""
    c = md.verts.mean(0)
    out = []
    for f in md.faces:
        P = md.verts[list(f)]
        n = np.zeros(3)
        for i in range(len(P)):
            n += np.cross(P[i], P[(i + 1) % len(P)])
        if np.dot(n, P.mean(0) - c) < 0:
            f = f[::-1]
        out.append(f)
    md.faces = out
    return md


def cylinder(p0, p1, r0, r1=None, n=16, cap=True):
    r1 = r0 if r1 is None else r1
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    L = np.linalg.norm(p1 - p0)
    up = (0, 0, 1) if abs((p1 - p0)[2]) < 0.9 * L else (1, 0, 0)
    return revolve([(0, r0), (L, r1)], p0, axis=p1 - p0, n=n, up=up, close0=cap, close1=cap)


def box(center, size):
    c = np.asarray(center, float)
    h = np.asarray(size, float) / 2
    V = np.array([[c[0] + sx * h[0], c[1] + sy * h[1], c[2] + sz * h[2]] for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)])
    F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return fix_winding(MD(V, F))


# ----------------------------------------------------------------------------------------------------------------------
# Airfoils
_X65 = np.array([0, .005, .0075, .0125, .025, .05, .075, .10, .15, .20, .25, .30, .35, .40, .45, .50, .55, .60, .65, .70,
                 .75, .80, .85, .90, .95, 1.0])
_Y65 = np.array([0, .311, .378, .481, .656, .877, 1.062, 1.216, 1.463, 1.649, 1.790, 1.894, 1.962, 1.997, 1.996, 1.952,
                 1.867, 1.742, 1.584, 1.400, 1.193, 0.966, 0.728, 0.490, 0.249, 0.009]) / 100.0   # NACA 65A004 half t


def thick65(x, t):
    """Half thickness of a NACA 65A00x section (t = t/c) at chord fraction x."""
    return np.interp(x, _X65, _Y65) * (t / 0.04)


def chord_samples(c0, c1, n):
    """Cosine-clustered chord fractions between c0 and c1 (clustered at the LE)."""
    b = np.linspace(0, 1, n + 1)
    lo, hi = math.acos(1 - 2 * c0) if c0 > 0 else 0.0, math.acos(1 - 2 * c1)
    return 0.5 * (1 - np.cos(lo + (hi - lo) * b))


def surface_piece(le, chord, frame, c0, c1, t, n_chord, camber=0.0, te_min=0.0025):
    """Closed section loop of a lifting-surface piece between chord fractions c0..c1.
    le: LE point (3,), chord: length, frame: (chord_dir (3,), thick_dir (3,)) unit vectors.
    Returns (M, 3) loop: upper surface c0 -> c1, then lower c1 -> c0."""
    cd, td = np.asarray(frame[0], float), np.asarray(frame[1], float)
    x = chord_samples(c0, c1, n_chord)
    ht = thick65(x, t) + te_min / max(chord, 0.1) * 0.5 * x
    yc = camber * 4 * x * (1 - x)
    up = [le + cd * (xi * chord) + td * ((yc[i] + ht[i]) * chord) for i, xi in enumerate(x)]
    lo = [le + cd * (xi * chord) + td * ((yc[i] - ht[i]) * chord) for i, xi in enumerate(x)]
    pts = up + lo[::-1]
    if c0 <= 1e-6:
        pts = up + lo[::-1][:-1]           # LE point shared by both sides
    return np.array(pts)


def loft_closed(loops, cap0=True, cap1=True):
    """Loft a list of equal-length closed loops (sections) into a closed solid."""
    return grid(np.array(loops), wrap=True, cap0=cap0, cap1=cap1)


# ----------------------------------------------------------------------------------------------------------------------
# Centre body: nose, forward fuselage with the cockpit, the hump behind the canopy and the spine to the fin. Half
# sections run from the top centreline (index 0) over the canopy sill or the crease under the hump (index N_TOP) and the
# widest point (N_TOP + N_UP) to the bottom centreline. The engine nacelles are volumes of their own (nac_section): the
# faces of either volume that lie inside the other are dropped.
#   zt top, zb bottom, w half width, zw height of it, nu / nl exponents of the upper / lower curve (2 = ellipse),
#   yr, zr the sill / crease (ahead of the windscreen zr follows the section, zr = 0 here)
# s       zt     zb     w      zw     nu    nl    yr     zr
FUS_KEYS = np.array([
    [0.70, 1.243, 1.187, 0.028, 1.215, 2.0, 2.0, 0.010, 0],
    [0.90, 1.302, 1.158, 0.088, 1.226, 2.0, 2.0, 0.031, 0],
    [1.20, 1.372, 1.115, 0.170, 1.238, 2.0, 2.0, 0.060, 0],
    [1.50, 1.434, 1.083, 0.246, 1.250, 2.0, 2.0, 0.086, 0],
    [1.86, 1.503, 1.050, 0.327, 1.268, 2.0, 2.0, 0.114, 0],
    [2.50, 1.638, 1.013, 0.420, 1.315, 2.1, 2.15, 0.147, 0],
    [3.05, 1.750, 0.985, 0.478, 1.365, 2.3, 2.3, 0.160, 0],
    [3.50, 1.835, 0.968, 0.506, 1.410, 2.7, 2.45, 0.120, 0],
    [4.22, 1.958, 0.952, 0.524, 1.470, 4.0, 2.6, 0.000, 1.958],
    [4.80, 2.250, 0.952, 0.527, 1.495, 5.0, 2.6, 0.440, 1.956],
    [5.20, 2.410, 0.964, 0.527, 1.500, 5.0, 2.6, 0.462, 1.950],
    [6.00, 2.505, 0.990, 0.527, 1.500, 5.0, 2.6, 0.460, 1.985],
    [6.40, 2.495, 1.000, 0.522, 1.500, 4.2, 2.7, 0.446, 2.010],
    [7.00, 2.462, 1.006, 0.500, 1.500, 3.0, 2.7, 0.388, 2.040],
    [7.50, 2.418, 1.008, 0.470, 1.500, 2.7, 2.5, 0.372, 2.012],
    [8.00, 2.366, 1.014, 0.440, 1.500, 2.6, 2.1, 0.337, 1.970],
    [8.50, 2.312, 1.040, 0.410, 1.500, 2.6, 2.0, 0.303, 1.910],
    [9.00, 2.260, 1.080, 0.380, 1.500, 2.6, 2.0, 0.280, 1.865],
    [9.50, 2.207, 1.120, 0.340, 1.500, 2.6, 2.0, 0.250, 1.832],
    [10.20, 2.130, 1.160, 0.280, 1.500, 2.6, 2.0, 0.198, 1.820],
    [10.50, 2.098, 1.180, 0.260, 1.500, 2.6, 2.0, 0.168, 1.820],
    [11.00, 2.050, 1.200, 0.220, 1.500, 2.6, 2.0, 0.120, 1.820],
    [11.80, 1.980, 1.230, 0.180, 1.500, 2.6, 2.0, 0.095, 1.800],
    [12.60, 1.905, 1.260, 0.150, 1.500, 2.6, 2.0, 0.080, 1.780],
    [13.40, 1.840, 1.290, 0.130, 1.500, 2.6, 2.0, 0.070, 1.760],
    [13.90, 1.780, 1.330, 0.110, 1.500, 2.6, 2.0, 0.060, 1.720],
])
FUS_S0, FUS_S1 = 0.70, 13.90
# The cockpit opening: a D-shaped front under the windscreen, straight sills, then the raked rear edge of the canopy.
CK_S0, CK_S1 = 4.22, 6.27
RIM_S1 = 4.80                          # the sill reaches its full width here
HUMP_S1 = 7.00                         # the hump skin runs from the canopy's rear edge to this ring
N_TOP, N_UP, N_LO = 10, 15, 24
NHALF = N_TOP + N_UP + N_LO + 1
NAC_JOIN = 6.92                        # behind this station the nacelle's inner wall is inside the fuselage


def fus_params(s):
    """Interpolated key parameters at station(s) s -> (n, 8)."""
    p = pchip(FUS_KEYS[:, 0], FUS_KEYS[:, 1:], s)
    x = np.atleast_1d(np.asarray(s, float))
    # D-shaped front of the opening
    u = np.clip((RIM_S1 - x) / (RIM_S1 - CK_S0), 0, 1)
    y1 = FUS_KEYS[FUS_KEYS[:, 0] == RIM_S1][0, 7]
    d = (x >= CK_S0) & (x < RIM_S1)
    p[d, 6] = y1 * np.sqrt(np.maximum(1 - u[d] ** 2.2, 0))
    return p


def _se(t, n):
    return np.sign(t) * np.abs(t) ** (2.0 / n)


def _crown(p, s):
    """Top (virtual where the cockpit is cut out) of the superellipse the shoulder lies on."""
    zt, zb, w, zw, nu, nl, yr, zr = p
    if s <= CK_S0:
        return zt
    return zw + (zr - zw) / max(1 - (yr / w) ** nu, 1e-3) ** (1 / nu)


def half_section(s, p=None):
    """(NHALF, 2) (y, z) points of the right half section of the centre body at station s, top centreline -> bottom."""
    if p is None:
        p = fus_params(s)[0]
    zt, zb, w, zw, nu, nl, yr, zr = p
    zv = _crown(p, s)
    hu, hl = max(zv - zw, 1e-4), max(zw - zb, 1e-4)
    phi = math.asin(min((yr / w) ** (nu / 2), 1.0))          # shoulder: y = w sin(phi)^(2/nu)
    a = np.linspace(phi, math.pi / 2, N_UP + 1)
    up = np.stack([w * _se(np.sin(a), nu), zw + hu * _se(np.cos(a), nu)], 1)
    t = np.linspace(0, 1, N_TOP + 1)[:-1]
    if s <= CK_S0:
        b = phi * t
        top = np.stack([w * _se(np.sin(b), nu), zw + hu * _se(np.cos(b), nu)], 1)
    else:                                                   # hump: quarter of an ellipse on the crease
        b = math.pi / 2 * t
        z0 = up[0, 1]
        top = np.stack([yr * _se(np.sin(b), 2.15), z0 + (zt - z0) * _se(np.cos(b), 2.15)], 1)
    b = np.linspace(math.pi / 2, math.pi, N_LO + 1)[1:]
    lo = np.stack([w * _se(np.sin(b), nl), zw + hl * _se(np.cos(b), nl)], 1)
    lo[-1, 0] = 0.0
    return np.concatenate([top, up, lo])


def nose_stations():
    a = list(np.linspace(0.70, 1.86, 13)) + list(np.linspace(1.98, 4.0, 19))
    b = list(CK_S0 + (RIM_S1 - CK_S0) * (1 - np.cos(np.linspace(0, math.pi / 2, 12))))
    c = list(np.linspace(RIM_S1, CK_S1, 14)[1:])
    return a + b + c


HUMP_T = np.linspace(0, 1, 9)
BODY_S = np.concatenate([np.linspace(HUMP_S1, 9.6, 22), np.linspace(9.75, 12.3, 18), np.linspace(12.42, 13.90, 16)])


def fus_stations():
    return np.unique(np.round(np.array(nose_stations() + list(CK_S1 + (HUMP_S1 - CK_S1) * HUMP_T) + list(BODY_S)), 4))


def _ring(s):
    h = half_section(s)
    right = np.column_stack([np.full(len(h), s), h[:, 0], h[:, 1]])
    left = right[1:-1][::-1].copy()
    left[:, 1] *= -1
    return np.concatenate([right, left])       # closed loop: top, right side, bottom, left side


def _inside(poly, y, z, margin):
    """True where (y, z) lies inside the closed polygon by more than margin."""
    P = np.asarray(poly)
    Q = np.roll(P, -1, axis=0)
    e = Q - P
    L = np.maximum((e * e).sum(1), 1e-12)
    out = np.zeros(len(y), bool)
    for i, (a, b) in enumerate(zip(y, z)):
        d = np.array([a, b]) - P
        t = np.clip((d * e).sum(1) / L, 0, 1)
        gap = np.sqrt((((d - e * t[:, None])) ** 2).sum(1)).min()
        cross = ((P[:, 1] > b) != (Q[:, 1] > b)) & (a < e[:, 0] * (b - P[:, 1]) / np.where(e[:, 1] == 0, 1e-9, e[:, 1]) + P[:, 0])
        out[i] = bool(cross.sum() % 2) and gap > margin
    return out


def fuselage():
    """Centre body with the cockpit opening; the parts inside the nacelles are left out."""
    S = fus_stations()
    rings = np.array([_ring(s) for s in S])
    R, C = rings.shape[:2]
    md = grid(rings, wrap=True)
    hid = np.zeros((R, C), bool)
    for r, s in enumerate(S):
        if s >= NAC_JOIN:
            hid[r] = _inside(nac_polygon(s), np.abs(rings[r, :, 1]), rings[r, :, 2], 0.004)
    keep = []
    for k, f in enumerate(md.faces):
        rs, cs = [i // C for i in f], [i % C for i in f]
        if all(hid[r, c] for r, c in zip(rs, cs)):
            continue
        top = all(c <= N_TOP or c >= C - N_TOP for c in cs)
        if top and S[min(rs)] >= CK_S0 - 1e-6 and S[max(rs)] <= HUMP_S1 + 1e-6:
            continue
        keep.append(k)
    md.faces = [md.faces[k] for k in keep]
    md.mat = [0] * len(keep)
    tip = len(md.verts)
    md.verts = np.concatenate([md.verts, [[0.695, 0.0, 1.215]]])
    for c in range(C):
        md.faces.append(((c + 1) % C, c, tip))
        md.mat.append(0)
    md.add(grid(hump_rows()))
    md.name = 'fuselage'
    md.flipped()                                   # outward normals
    # dark wall between the two tail pipes: no view into the tail from behind
    y = np.linspace(-0.2, 0.2, 21)
    h = np.sqrt(np.maximum(0.2595 ** 2 - (np.abs(y) - NOZ_Y) ** 2, 0))
    for foot, top in (([fus_bottom_z(13.893, abs(v)) + 0.0005 for v in y], 1.517 - h), (1.517 + h, np.full(21, 1.79))):
        foot = np.minimum(foot, top)
        md.add(grid(np.stack([np.column_stack([np.full(21, 13.893), y, z]) for z in (foot, top)])), 1)
    return md, S, rings


def hump_rows():
    """Skin of the hump between the canopy's raked rear edge and the full ring at HUMP_S1: rows aft, columns round."""
    n = 2 * N_TOP + 1
    v = np.abs(np.linspace(-1, 1, n))              # 1 at the sill, 0 on the centreline
    rows = []
    for t in HUMP_T:
        row = []
        for k in range(n):
            s = canopy_rear(v[k]) * (1 - t) + HUMP_S1 * t
            h = hump_point(s, v[k])
            row.append((s, -h[0] if k < N_TOP else h[0], h[1]))
        rows.append(row)
    return np.array(rows)


def hump_point(s, v):
    """(y, z) on the canopy / hump surface: v = 1 at the sill or crease, 0 on the top centreline."""
    if s >= HUMP_S1 - 1e-6:
        t = 1.0
    else:
        t = float(smoothstep(6.15, HUMP_S1, s))
    h = half_section(s)[:N_TOP + 1]
    x = (v * N_TOP)
    i = min(int(x), N_TOP - 1)
    a = h[i] + (h[i + 1] - h[i]) * (x - i)
    if t >= 1:
        return a
    c = canopy_half(s)
    d = np.linspace(0, 1, len(c))
    b = np.array([np.interp(1 - v, d, c[:, 0]), np.interp(1 - v, d, c[:, 1])])
    return b * (1 - t) + a * t


def rim(s):
    """Canopy sill point (y, z) on the right at station s."""
    return half_section(s)[N_TOP]


def outline_half(s):
    """Right half of the outer skin at s, centre body and nacelle together: list of (y, z) polylines."""
    out = [half_section(s)]
    if s > NAC_S0:
        out.append(nac_polygon(s))
    return out


def _cross(P, z):
    best = 0.0
    for a, b in zip(P[:-1], P[1:]):
        if (a[1] - z) * (b[1] - z) <= 0 and a[1] != b[1]:
            t = (z - a[1]) / (b[1] - a[1])
            best = max(best, a[0] + t * (b[0] - a[0]))
    return best


def fus_surface_y(s, z):
    """Half width of the outer skin (centre body or nacelle) at station s and height z."""
    return max(_cross(P, z) for P in outline_half(s))


def _z_at(s, y, pick):
    y, vals = abs(y), []
    for P in outline_half(s):
        for a, b in zip(P[:-1], P[1:]):
            if (a[0] - y) * (b[0] - y) <= 0:
                t = 0.0 if a[0] == b[0] else (y - a[0]) / (b[0] - a[0])
                vals.append(a[1] + t * (b[1] - a[1]))
    return float(pick(vals)) if vals else None


def fus_bottom_z(s, y):
    """Lower skin height at station s, lateral offset y."""
    v = _z_at(s, y, min)
    return v if v is not None else float(fus_params(s)[0][3])


def fus_top_z(s, y):
    v = _z_at(s, y, max)
    return v if v is not None else float(fus_params(s)[0][3])


# ----------------------------------------------------------------------------------------------------------------------
# Nacelles: from the D-shaped inlet that stands clear of the fuselage side to the round engine barrels. Each section is
# a closed ring of four superellipse quarters around (yc, zc):
#   yo / yi outer / inner reach, zt / zb top / bottom; exponents outer-top, outer-bottom, inner-top, inner-bottom
# s       yo     yc     yi     zt     zc     zb     ot   ob   it   ib
NAC_KEYS = np.array([
    [6.13, 0.894, 0.715, 0.585, 1.628, 1.424, 1.220, 2.25, 2.25, 14., 14.],
    [6.42, 0.895, 0.712, 0.580, 1.638, 1.424, 1.205, 2.25, 2.25, 14., 14.],
    [6.95, 0.896, 0.700, 0.480, 1.682, 1.425, 1.155, 2.25, 2.4, 6.0, 5.0],
    [7.30, 0.872, 0.660, 0.360, 1.703, 1.425, 1.105, 2.25, 2.7, 4.0, 3.6],
    [7.60, 0.815, 0.590, 0.200, 1.721, 1.425, 1.055, 2.25, 3.2, 4.0, 3.2],
    [8.00, 0.752, 0.500, -0.050, 1.745, 1.420, 1.016, 2.30, 3.8, 4.0, 3.2],
    [8.50, 0.690, 0.420, -0.60, 1.775, 1.420, 1.010, 2.30, 4.0, 4.0, 4.0],
    [9.00, 0.676, 0.380, -0.80, 1.800, 1.420, 1.012, 2.30, 4.0, 4.0, 4.0],
    [9.60, 0.703, 0.360, -0.80, 1.824, 1.425, 1.014, 2.30, 3.8, 4.0, 4.0],
    [10.20, 0.755, 0.350, -0.80, 1.836, 1.430, 1.020, 2.30, 3.4, 4.0, 4.0],
    [10.60, 0.778, 0.350, -0.80, 1.848, 1.435, 1.028, 2.30, 3.2, 4.0, 4.0],
    [11.00, 0.785, 0.348, -0.80, 1.860, 1.440, 1.040, 2.30, 3.0, 4.0, 4.0],
    [11.50, 0.771, 0.340, -0.80, 1.870, 1.450, 1.055, 2.30, 2.8, 4.0, 4.0],
    [12.10, 0.727, 0.325, -0.55, 1.875, 1.465, 1.078, 2.25, 2.6, 4.0, 4.0],
    [12.60, 0.678, 0.310, -0.28, 1.868, 1.480, 1.108, 2.18, 2.35, 3.4, 3.4],
    [13.00, 0.637, 0.298, -0.13, 1.853, 1.493, 1.140, 2.12, 2.18, 2.8, 2.8],
    [13.40, 0.596, 0.288, -0.05, 1.825, 1.505, 1.186, 2.05, 2.06, 2.3, 2.3],
    [13.70, 0.567, 0.283, 0.00, 1.803, 1.513, 1.223, 2.0, 2.0, 2.05, 2.05],
    [13.94, 0.547, 0.280, 0.013, 1.784, 1.517, 1.250, 2.0, 2.0, 2.0, 2.0],
])
NAC_S0, NAC_S1 = 6.13, 13.94
NAC_OT, NAC_OB, NAC_IB, NAC_IT = 16, 18, 14, 10            # points per quarter
LIP_IN, LIP_OUT = 6.13, 6.40                               # the lip is raked: inner edge ahead (reads as a splitter)
LIP_YI, LIP_YO = 0.585, 0.894


def nac_params(s):
    return pchip(NAC_KEYS[:, 0], NAC_KEYS[:, 1:], s)[0]


def _even(P, n, k=0.10):
    """Resample a polyline to n + 1 points, spaced by length plus k meters per radian of turning."""
    d = np.diff(P, axis=0)
    L = np.hypot(d[:, 0], d[:, 1])
    a = np.unwrap(np.arctan2(d[:, 1], d[:, 0]))
    turn = np.r_[0, np.abs(np.diff(a))]
    w = np.r_[0, np.cumsum(L + k * turn)]
    u = np.linspace(0, w[-1], n + 1)
    return np.column_stack([np.interp(u, w, P[:, 0]), np.interp(u, w, P[:, 1])])


def _quarter(yc, zc, ry, rz, n, count, start):
    """Quarter superellipse from angle start (0 top, 1 side, 2 bottom, 3 inner side) over 90 degrees."""
    t = np.linspace(0, math.pi / 2, 160)
    c, s = _se(np.cos(t), n), _se(np.sin(t), n)
    y, z = {0: (s, c), 1: (c, -s), 2: (-s, -c), 3: (-c, s)}[start]
    return _even(np.column_stack([yc + ry * y, zc + rz * z]), count)


def nac_ring2(s, inset=0.0, p=None):
    """(N, 2) closed ring (y, z): top centre -> outside -> bottom -> inner wall. Never crosses the centreline."""
    yo, yc, yi, zt, zc, zb, ot, ob, it, ib = nac_params(s) if p is None else p
    a, b, u, d = yo - yc - inset, yc - yi - inset, zt - zc - inset, zc - zb - inset
    q = [_quarter(yc, zc, a, u, ot, NAC_OT, 0), _quarter(yc, zc, a, d, ob, NAC_OB, 1),
         _quarter(yc, zc, b, d, ib, NAC_IB, 2), _quarter(yc, zc, b, u, it, NAC_IT, 3)]
    P = np.concatenate([k[:-1] for k in q])
    P[:, 0] = np.maximum(P[:, 0], 0.0)
    return P


def nac_polygon(s):
    P = nac_ring2(min(max(s, NAC_S0), NAC_S1))
    return np.concatenate([P, P[:1]])


def lip_s(y):
    return LIP_IN + (LIP_OUT - LIP_IN) * np.clip((np.asarray(y, float) - LIP_YI) / (LIP_YO - LIP_YI), 0, 1)


def _raked(t, inset=0.0, ds=0.0, s1=NAC_JOIN):
    """Ring between the raked lip (t = 0) and the plane s1 (t = 1)."""
    y0 = nac_ring2(6.2, inset)[:, 0]
    out = []
    for k, y in enumerate(y0):
        s = (lip_s(y) + ds) * (1 - t) + s1 * t
        P = nac_ring2(s, inset)[k]
        out.append((s, P[0], P[1]))
    return np.array(out)


# Duct behind the inlet: rises over the wing and swings inboard to the engine face
# s       yo     yc     yi     zt     zc     zb     n outer, inner
DUCT_KEYS = np.array([
    [6.92, 0.872, 0.705, 0.560, 1.640, 1.440, 1.225, 2.3, 10.],
    [7.30, 0.838, 0.660, 0.480, 1.668, 1.460, 1.262, 2.2, 6.],
    [7.80, 0.752, 0.560, 0.370, 1.705, 1.510, 1.320, 2.1, 3.],
    [8.40, 0.630, 0.430, 0.230, 1.735, 1.550, 1.365, 2.0, 2.2],
    [9.00, 0.545, 0.345, 0.145, 1.740, 1.550, 1.360, 2.0, 2.0],
])


def duct_ring(s):
    yo, yc, yi, zt, zc, zb, no, ni = pchip(DUCT_KEYS[:, 0], DUCT_KEYS[:, 1:], s)[0]
    P = nac_ring2(s, 0.0, (yo, yc, yi, zt, zc, zb, no, no, ni, ni))
    return np.column_stack([np.full(len(P), s), P])


def nacelle_right():
    """Outer skin with the raked lip (slot 0), the inlet duct (slot 1) and the engine face (slot 2)."""
    N = NAC_OT + NAC_OB + NAC_IB + NAC_IT
    front = [_raked(t) for t in (0.0, 0.05, 0.14, 0.30, 0.50, 0.72, 1.0)]
    S = np.concatenate([[NAC_JOIN], BODY_S[BODY_S > NAC_JOIN + 0.01], [NAC_S1]])
    aft = [np.column_stack([np.full(N, s), nac_ring2(s)]) for s in S[1:]]
    # the skin ends in a rolled edge round the tail pipe
    aft += [np.column_stack([np.full(N, NAC_S1 - ds), nac_ring2(NAC_S1, inset)]) for ds, inset in ((0.0, 0.004), (0.030, 0.007))]
    # rolled lip: outer edge, crown, inner edge
    lip = [_raked(0, 0.016, 0.022), _raked(0, 0.012, 0.004), _raked(0, 0.006, -0.004)]
    rows = np.array(lip + front + aft)
    shell = grid(rows, wrap=True)
    hid = np.zeros(rows.shape[:2], bool)
    for r in range(len(lip) + len(front) - 1, len(rows)):
        s = rows[r, 0, 0]
        if s <= FUS_S1:
            h = half_section(s)
            body = np.concatenate([h, [[-0.3, h[-1, 1]], [-0.3, h[0, 1]]]])
            hid[r] = _inside(body, rows[r, :, 1], rows[r, :, 2], 0.004)
        hid[r] |= rows[r, :, 1] < 1e-6
    shell.faces = [f for f in shell.faces if not all(hid[i // N, i % N] for i in f)]
    shell.set_mat(0)
    duct = [_raked(0, 0.016, 0.022), _raked(0.10, 0.016), _raked(0.35, 0.016), _raked(0.70, 0.016)] + \
           [duct_ring(s) for s in np.linspace(6.92, 9.00, 14)]
    duct = np.array(duct)
    # the floor runs 5 mm clear over the wing's root extension, which passes under it
    s, z = duct[..., 0], duct[..., 2]
    duct[..., 2] += 0.012 * np.interp(s, [6.50, 6.62, 7.40, 7.90], [0, 1, 1, 0]) * np.clip((1.42 - z) / 0.12, 0, 1)
    d = grid(duct, wrap=True).flipped().set_mat(1)
    md = MD(name='nacelle_R')
    md.add(shell)
    md.add(d)
    md.flipped()
    md.add(engine_face())
    return md


def engine_face():
    """Inlet guide vanes and bullet at the end of the duct, just readable in the dark."""
    s, y, z, r = 8.98, 0.345, 1.55, 0.200
    md = MD()
    a = np.linspace(0, 2 * math.pi, 32, endpoint=False)
    disc = grid(np.array([[(s, y + q * math.cos(t), z + q * math.sin(t)) for t in a] for q in (r + 0.004, 0.06)]), wrap=True, cap1=True)
    md.add(disc.flipped(), 1)                      # looks forward, out of the duct
    md.add(revolve([(-0.16, 0.0), (-0.13, 0.030), (-0.06, 0.055), (0.0, 0.062)], (s, y, z), n=20, close1=False), 2)
    for t in np.linspace(0, 2 * math.pi, 15, endpoint=False):
        u = np.array([0, math.cos(t), math.sin(t)])
        w = np.array([0.045, -0.012 * math.sin(t), 0.012 * math.cos(t)])
        c = np.array([s - 0.05, y, z])
        q = [c + u * 0.058, c + u * r, c + u * r + w, c + u * 0.058 + w]
        md.add(MD(np.array(q + [p + (0.002, 0, 0) for p in q]), [(0, 1, 2, 3), (7, 6, 5, 4)]), 2)
    return md


def aux_doors(side):
    """Auxiliary air intake on the crest of the nacelle ahead of the fin: a low fairing with its slot in the outer flank."""
    s0, s1, y0, y1 = 10.82, 11.40, 0.225, 0.400
    md = MD()
    rows = []
    for s, h in ((s0, 0.004), (s0 + 0.012, 0.026), (s0 + 0.04, 0.040), (s0 + 0.10, 0.045), (s0 + 0.30, 0.044), (s0 + 0.42, 0.028), (s1, 0.002)):
        row = []
        for y, k in ((y0 - 0.012, 0), (y0, 0.70), (y0 + 0.02, 0.95), ((y0 + y1) / 2, 1), (y1 - 0.02, 0.95), (y1, 0.70), (y1 + 0.012, 0)):
            z = fus_top_z(s, min(y, 0.40))
            row.append((s, y, z - 0.012 + (h + 0.012) * k))
        rows.append(row)
    md.add(grid(np.array(rows), flip=True), 0)
    # dark slot, a hair outside the flank of the fairing
    slot = []
    for s in np.linspace(s0 + 0.06, s0 + 0.30, 5):
        z = fus_top_z(s, 0.40)
        slot.append([(s, y1 + 0.0125, z + 0.005), (s, y1 + 0.0035, z + 0.027)])
    md.add(grid(np.array(slot), flip=False), 1)
    return md if side > 0 else md.mirrored()


CHUTE = ((12.86, 0.040, 1.868), (12.93, 0.085, 1.880), (13.02, 0.150, 1.898), (13.10, 0.172, 1.912), (13.25, 0.180, 1.920), (13.455, 0.180, 1.918),
         (13.465, 0.180, 1.918), (13.70, 0.178, 1.900), (13.88, 0.168, 1.868), (13.95, 0.150, 1.846), (13.98, 0.120, 1.825))


def chute_top_z(s):
    return float(np.interp(s, [c[0] for c in CHUTE], [c[2] for c in CHUTE]))


def chute_housing():
    """Drag-chute container between the barrels: flat-sided box with a rounded top, split at 13.46."""
    rows = []
    for s, w, zt in CHUTE:
        t = np.linspace(-math.pi / 2, math.pi / 2, 17)
        y = w * _se(np.sin(t), 3.6)
        z = 1.60 + (zt - 1.60) * _se(np.cos(t), 3.6)
        # the lower edge rests on the two tail pipes and never reaches into them
        z = np.maximum(z, 1.517 + np.sqrt(np.maximum(0.264 ** 2 - (np.abs(y) - NOZ_Y) ** 2, 0)) * (np.abs(y) > NOZ_Y - 0.264))
        rows.append(np.column_stack([np.full(len(t), s), y, z]))
    rows = np.array(rows)
    md = grid(rows, flip=True)
    n = len(md.verts)
    md.verts = np.concatenate([md.verts, [[13.98, 0, 1.62], [12.86, 0, 1.62]]])
    C, R = rows.shape[1], rows.shape[0]
    for c in range(C - 1):
        md.faces.append(((R - 1) * C + c + 1, (R - 1) * C + c, n))
        md.faces.append((c, c + 1, n + 1))
    md.mat = [0] * len(md.faces)
    md.name = 'chute_housing'
    return md


# ----------------------------------------------------------------------------------------------------------------------
# Exhaust: two plain steel tail pipes behind the painted skin
NOZ_Y = 0.280
NOZ_Z = 1.515
NOZ_EXIT = 14.31


def nozzle(side):
    """Steel tail pipe (slot 0), rolled lip (1), dark inside with the flame holder (2)."""
    y, n = side * NOZ_Y, 64
    md = MD(name='nozzle')

    def tube_(prof):
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        return grid(np.array([np.column_stack([np.full(n, s), y + r * np.cos(a), z + r * np.sin(a)]) for s, r, z in prof]), wrap=True)
    z0, z1 = 1.517, NOZ_Z
    md.add(tube_([(13.86, 0.258, z0), (13.945, 0.2590, z0), (13.96, 0.2575, z0), (14.085, 0.2515, z0), (14.092, 0.2545, z0), (14.112, 0.2540, z0),
                  (14.119, 0.2500, z0), (14.24, 0.2445, z1), (14.285, 0.2425, z1), (14.292, 0.2445, z1), (14.306, 0.2440, z1)]), 0)
    md.add(tube_([(14.306, 0.2440, z1), (NOZ_EXIT, 0.2415, z1), (14.306, 0.2370, z1), (14.27, 0.2345, z1)]), 1)
    md.add(tube_([(14.27, 0.2345, z1), (14.15, 0.224, z1), (14.05, 0.2165, z0), (13.95, 0.2120, z0), (13.80, 0.2145, z0), (13.40, 0.225, z0)]), 2)
    # variable nozzle leaves inside the pipe, flame holder ring and turbine cone
    for i in range(16):
        t = (i + np.linspace(0.03, 0.97, 4)) * math.tau / 16
        leaf = [np.column_stack([np.full(4, s), y + r * np.cos(t), z0 + r * np.sin(t)]) for s, r in ((14.02, .2125), (13.93, .2030), (13.84, .2085))]
        md.add(grid(np.array(leaf)), 2)
    md.add(revolve([(0, 0.118), (0.02, 0.128), (0.03, 0.110), (0.0, 0.102)], (13.52, y, z0), n=28, close0=False, close1=False), 2)
    md.add(revolve([(0.0, 0.115), (0.10, 0.090), (0.20, 0.045), (0.26, 0.0)], (13.41, y, z0), n=24), 2)
    md.add(revolve([(0.0, 0.226), (0.001, 0.0)], (13.405, y, z0), n=32, close0=False, close1=False), 2)
    return md


# ----------------------------------------------------------------------------------------------------------------------
# Windscreen (fixed) and canopy (hinged at its lower rear corner). A section runs from the painted sill over the lower edge of
# the glass to the top; columns keep their meaning along the length, so that raked cuts are rows with a different s per column.
CANOPY_TOP = np.array([[4.22, 1.958], [4.27, 1.986], [4.60, 2.136], [5.00, 2.325], [5.20, 2.412], [5.40, 2.463], [5.70, 2.493],
                       [6.00, 2.505], [6.30, 2.503], [6.70, 2.484], [7.00, 2.462]])
WS_BOW = 5.10                          # front edge of the fixed windscreen arch
WS_BOW_W = 0.052
CANOPY_S0 = 5.158                      # front edge of the moving canopy's frame
CANOPY_FRAME = 0.055                   # width of its front frame
CANOPY_GLASS_END = 6.14                # glass rear edge at the sill (raked: 6.26 at the top)
CANOPY_HINGE = (6.50, 0.0, 2.02)
_ARC = np.array([0, 2.5, 6, 11, 17, 24, 31.5, 39, 47, 55, 63, 71, 78, 84, 90.]) / 90.0
NCAN = len(_ARC) + 2                   # points of a half section: sill, mid sill, glass edge ... top


def canopy_top(s):
    return float(pchip(CANOPY_TOP[:, 0], CANOPY_TOP[:, 1], s)[0])


def glass_edge(s):
    """Lower edge of the glass (y, z)."""
    ry, rz = rim(s)
    k = float(smoothstep(CK_S0, CK_S0 + 0.35, s))
    return max(ry - 0.012 - 0.028 * k, 0.0), rz + 0.010 + 0.082 * k


def canopy_half(s, lift=0.0):
    """(NCAN, 2) right half section (y, z), sill -> top."""
    ry, rz = rim(s)
    gy, gz = glass_edge(s)
    zt = max(canopy_top(s), gz + 0.004)
    a = _ARC * math.pi / 2
    y = gy * _se(np.cos(a), 2.12)
    z = gz + (zt - gz) * _se(np.sin(a), 2.12)
    P = np.concatenate([[[ry, rz], [(ry + gy) / 2, (rz + gz) / 2]], np.column_stack([y, z])])
    P[-1, 0] = 0.0
    if lift:
        Q = np.concatenate([P, P[-2:-1] * [-1, 1]])
        t = np.gradient(Q, axis=0)[:len(P)]
        t[0] = P[1] - P[0]
        n = np.column_stack([t[:, 1], -t[:, 0]])
        P = P + lift * n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]
        P[-1, 0] = 0.0
    return P


def _rise(v):
    """0 at the sill, 1 at the top, for column position v (1 sill .. 0 top)."""
    return math.sin(math.pi / 2 * (1 - v))


def canopy_rear(v):
    """Station of the raked rear edge of the canopy at column position v."""
    return CK_S1 + 0.41 * _rise(v) ** 1.25


def canopy_rows(ends, lift=0.0, n=2, cols=(0, NCAN)):
    """Rows of a full-width strip: ends = (front(k), rear(k)) stations per half column k. Columns run left -> right."""
    rows = []
    for t in np.linspace(0, 1, n):
        half = []
        for k in range(*cols):
            s = ends[0](k) * (1 - t) + ends[1](k) * t
            p = canopy_half(s, lift)[k]
            half.append((s, p[0], p[1]))
        half = np.array(half)
        rows.append(np.concatenate([half * [1, -1, 1], half[::-1][1 if cols[1] == NCAN else 0:]]))
    return np.array(rows)


def col_v(k):
    return 1.0 - k / (NCAN - 1)


def glass_front(k):
    """Front edge of the canopy glass: upright, with rounded lower corners."""
    return CANOPY_S0 + CANOPY_FRAME + _corner(k)


def glass_rear(k):
    a = _ARC[max(k - 2, 0)] * math.pi / 2
    return CANOPY_GLASS_END + 0.12 * math.sin(a) - _corner(k)


def _corner(k, r=0.075):
    h = canopy_half(5.7)[k][1] - canopy_half(5.7)[2][1]
    h = min(max(h, 0.0), r)
    return r - math.sqrt(max(r * r - (r - h) ** 2, 0.0))


def canopy_section(s, n=14, lift=0.0, inset=0.0):
    """(2n+1, 3) points of the canopy section at s: left sill -> top -> right sill."""
    P = canopy_half(s, lift - inset)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    u = np.linspace(0, d[-1], n + 1)
    y, z = np.interp(u, d, P[:, 0]), np.interp(u, d, P[:, 1])
    return np.column_stack([np.full(2 * n + 1, s), np.r_[-y, y[::-1][1:]], np.r_[z, z[::-1][1:]]])


# ----------------------------------------------------------------------------------------------------------------------
# Wing: theoretical root (y = 0) chord 3.42, tip (y = 3.848) chord 0.684, straight 32 deg leading edge from the kink outward;
# inboard of the kink a thin root extension runs forward along the nacelle.
WING_Z = 1.242
WING_SEMI = 3.848
WING_LE0, WING_C0, WING_CT = 7.02, 3.42, 0.684
WING_TLE = WING_LE0 + WING_SEMI * 0.6249
WING_T = 0.048
WING_CAM = 0.002

LEF_C = 0.15               # leading-edge flap chord fraction
TEF_C = 0.739              # hinge of the trailing-edge flap / aileron
Y_ROOT = 0.60
Y_KINK = 1.245
Y_LEF0, Y_LEF1 = 1.262, 3.50
Y_FLAP0, Y_FLAP1 = 0.745, 1.915
Y_AIL0, Y_AIL1 = 1.935, 2.735
# leading edge of the root extension (y, s, z)
LERX = np.array([[0.86, 6.66, 1.196], [0.893, 6.68, 1.196], [0.935, 7.05, 1.206], [1.245, 7.798, 1.236]])

# Tip tanks: area-ruled, a bulge ahead of the wing tip, a waist beside it and a second bulge behind it. The outer side stays
# straight, the waist is on the inner side. s, radius, y and z of the centre
TANK_KEYS = np.array([
    [7.620, 0.000, 3.772, 1.150], [7.640, 0.024, 3.772, 1.151], [7.700, 0.047, 3.772, 1.154], [7.850, 0.084, 3.771, 1.163],
    [8.050, 0.122, 3.768, 1.175], [8.280, 0.155, 3.764, 1.186], [8.550, 0.174, 3.762, 1.196], [8.800, 0.170, 3.766, 1.208],
    [9.050, 0.152, 3.780, 1.228], [9.300, 0.1385, 3.794, 1.247], [9.550, 0.145, 3.790, 1.262], [9.800, 0.165, 3.771, 1.274],
    [10.050, 0.181, 3.756, 1.283], [10.200, 0.181, 3.755, 1.288], [10.350, 0.171, 3.756, 1.296], [10.450, 0.153, 3.759, 1.303],
    [10.600, 0.119, 3.763, 1.312], [10.720, 0.090, 3.767, 1.320], [10.820, 0.066, 3.770, 1.326], [10.845, 0.059, 3.770, 1.328],
    [10.853, 0.050, 3.770, 1.328], [10.854, 0.000, 3.770, 1.328],
])
Y_TIP_END = 3.71                       # the wing ends inside the tank


def wing_le(y):
    return WING_LE0 + y * (WING_TLE - WING_LE0) / WING_SEMI


def wing_chord(y):
    return WING_C0 + y * (WING_CT - WING_C0) / WING_SEMI


def wing_loop(y, c0, c1, n=None, gap0=0.0, gap1=0.0):
    le = np.array([wing_le(y), y, WING_Z])
    c = wing_chord(y)
    n = n or max(4, int(round((c1 - c0) * 26)) + 2)
    return surface_piece(le, c, ((1, 0, 0), (0, 0, 1)), c0 + gap0, c1 - gap1, WING_T, n, camber=WING_CAM)


def wing_panel(y0, y1, c0, c1, nspan=None, n=None, gap0=0.0, gap1=0.0):
    nspan = nspan or max(2, int(abs(y1 - y0) / 0.12) + 1)
    ys = np.linspace(y0, y1, nspan + 1)
    n = n or max(4, int(round((c1 - c0) * 40)) + 2)
    loops = [wing_loop(y, c0, c1, n, gap0, gap1) for y in ys]
    return loft_closed(loops)


def root_loop(y, c1, n0=14, n1=26):
    """Section of the root with its extension: a thin, drooped strake faired into the wing at 22 % chord."""
    le, c = wing_le(y), wing_chord(y)
    sl, zl = np.interp(y, LERX[:, 0], LERX[:, 1]), np.interp(y, LERX[:, 0], LERX[:, 2])
    xm = 0.22
    sm = le + xm * c
    tm = thick65(xm, WING_T) * c
    x = chord_samples(xm, c1, n1)
    zc = WING_Z + WING_CAM * 4 * x * (1 - x) * c
    ht = thick65(x, WING_T) * c + 0.00125 * x
    u = (1 - np.cos(np.linspace(0, math.pi / 2, n0 + 1)))[:-1]
    s = sl + (sm - sl) * u
    f = tm * (1 - (1 - u) ** 1.9) ** 0.85 + 0.003 * (1 - u) * np.sqrt(np.minimum(u * 30, 1))
    mid = zl + (zc[0] - zl) * smoothstep(0, 1, u) ** 0.8
    up = np.concatenate([np.column_stack([s, np.full(n0, y), mid + f]), np.column_stack([le + x * c, np.full(len(x), y), zc + ht])])
    lo = np.concatenate([np.column_stack([s, np.full(n0, y), mid - f]), np.column_stack([le + x * c, np.full(len(x), y), zc - ht])])
    return np.concatenate([up, lo[::-1][:-1]])


def seal(y0, y1, c0, c1):
    """Strip in the middle of a control-surface gap: no daylight between the wing and its flaps."""
    rows = []
    for y in np.linspace(y0, y1, max(2, int(abs(y1 - y0) / 0.4) + 2)):
        a, b = wing_le(y) + c0 * wing_chord(y), wing_le(y) + c1 * wing_chord(y)
        rows.append([(a, y, WING_Z + 0.0012), (b, y, WING_Z + 0.0012), (b, y, WING_Z - 0.0012), (a, y, WING_Z - 0.0012)])
    return grid(np.array(rows), wrap=True, cap0=True, cap1=True)


def wing_right():
    """Right wing pieces: dict name -> MD (fixed parts joined into 'wing')."""
    g = 0.006
    fixed = MD(name='wing_R')
    fixed.add(loft_closed([root_loop(y, 1.0) for y in (Y_ROOT, 0.68, Y_FLAP0)]))
    ys = [Y_FLAP0, 0.80, 0.86, 0.893, 0.915, 0.935, 0.99, 1.05, 1.11, 1.17, Y_KINK, Y_LEF0]
    fixed.add(loft_closed([root_loop(y, TEF_C) for y in ys]))
    fixed.add(wing_panel(Y_LEF0, Y_AIL1, LEF_C, TEF_C, n=28))
    fixed.add(wing_panel(Y_FLAP1, Y_AIL0, 0.60, 1.0, nspan=1, n=16))
    fixed.add(wing_panel(Y_AIL1, Y_LEF1, LEF_C, 1.0, n=34))
    fixed.add(wing_panel(Y_LEF1, Y_TIP_END, 0.0, 1.0, nspan=2, n=44))
    d = 0.011
    for y0, y1, f in ((Y_LEF0, Y_LEF1, LEF_C), (Y_FLAP0, Y_FLAP1, TEF_C), (Y_AIL0, Y_AIL1, TEF_C)):
        fixed.add(seal(y0, y1, f - 0.008, f + 0.008))
        lo, hi = (0.02, LEF_C) if f == LEF_C else (TEF_C, 0.997)
        for y in (y0, y1):
            fixed.add(seal(y - d, y + d, lo, hi))
    parts = {'wing': fixed,
             'lef': wing_panel(Y_LEF0 + g, Y_LEF1 - g, 0.0, LEF_C, n=12, gap1=0.003),
             'flap': wing_panel(Y_FLAP0 + g, Y_FLAP1 - g, TEF_C, 1.0, n=10, gap0=0.004),
             'aileron': wing_panel(Y_AIL0 + g, Y_AIL1 - g, TEF_C, 1.0, n=10, gap0=0.004)}
    return parts


def wing_hinge(y0, y1, frac, upper=False):
    """Hinge line endpoints (design frame) at chord fraction frac between spans y0..y1 (on the chord plane)."""
    p0 = np.array([wing_le(y0) + frac * wing_chord(y0), y0, WING_Z])
    p1 = np.array([wing_le(y1) + frac * wing_chord(y1), y1, WING_Z])
    return p0, p1


def tank_at(s):
    """(radius, y, z) of the tip tank at station s."""
    return pchip(TANK_KEYS[:, 0], TANK_KEYS[:, 1:], s)[0]


def tip_tank(side=1):
    k = TANK_KEYS[:, 0]
    S = np.unique(np.r_[k, (k[2:-3] + k[3:-2]) / 2])
    n = 48
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    rings = []
    for s in S:
        r, y, z = tank_at(s)
        rings.append(np.column_stack([np.full(n, s), side * (y + r * np.cos(a)), z + r * np.sin(a)]))
    md = grid(np.array(rings), wrap=True)
    if side < 0:
        md.flipped()
    return md


# ----------------------------------------------------------------------------------------------------------------------
# Stabilizer: all-moving, 4 deg cathedral
STAB_LE0, STAB_C0, STAB_SEMI, STAB_CT = 11.39, 2.032, 2.154, 0.508
STAB_TAN = math.tan(32.75 * D2R)
STAB_Z0 = 1.184
STAB_Y0 = 0.60
STAB_Y1 = STAB_SEMI
STAB_ANH = 4 * D2R
STAB_PIVOT_S = 12.49       # (estimate: 54 % of the root chord; the drawing gives the height of the hinge line only)
STAB_T = 0.040


def stab_le(y):
    return STAB_LE0 + STAB_TAN * y


def stab_chord(y):
    return STAB_C0 + (STAB_CT - STAB_C0) * y / STAB_SEMI


def stab_z(y):
    return STAB_Z0 - (y - STAB_Y0) * math.tan(STAB_ANH)


def stabilator_right():
    ys = np.linspace(STAB_Y0, STAB_Y1, 13)
    loops = []
    for y in ys:
        le = np.array([stab_le(y), y, stab_z(y)])
        td = (0, math.sin(STAB_ANH), math.cos(STAB_ANH))
        loops.append(surface_piece(le, stab_chord(y), ((1, 0, 0), td), 0.0, 1.0, STAB_T, 32))
    return loft_closed(loops)


# Fin: straight leading edge, a long dorsal fillet, a rudder on the lower half only, the actuator fairing above it and the flat
# cap on the tip.
FIN_LE = np.array([[1.70, 10.10], [2.05, 10.38], [2.11, 10.56], [2.14, 10.73], [2.17, 10.88], [2.21, 11.00], [2.27, 11.095], [2.33, 11.165],
                   [2.42, 11.235], [2.52, 11.302]])
FIN_TOP = 4.016
RUD_Z0, RUD_Z1 = 1.935, 2.862
RUD_S = 12.925                         # upright hinge line


def fin_le(z):
    z = np.asarray(z, float)
    return np.where(z < 2.52, np.interp(z, FIN_LE[:, 0], FIN_LE[:, 1]), 11.302 + (z - 2.52) * 0.7197)


def fin_te(z):
    return 13.655 - (np.asarray(z, float) - 1.92) * 0.2625


def fin_t_abs(z):
    return float(np.interp(z, [1.60, 2.10, 2.5, 4.02], [0.128, 0.118, 0.104, 0.030]))


def fin_loop(z, s0, s1, n):
    """Horizontal section of the fin between stations s0 and s1 (None: leading / trailing edge)."""
    le, te = float(fin_le(z)), float(fin_te(z))
    c = te - le
    c0 = 0.0 if s0 is None else (s0 - le) / c
    c1 = 1.0 if s1 is None else (s1 - le) / c
    return surface_piece(np.array([le, 0.0, z]), c, ((1, 0, 0), (0, 1, 0)), c0, c1, fin_t_abs(z) / c, n)


def fin_parts():
    fixed = MD(name='fin')
    fixed.add(loft_closed([fin_loop(z, None, None, 40) for z in (1.70, RUD_Z0)]))
    fixed.add(loft_closed([fin_loop(z, None, RUD_S - 0.005, 34) for z in (RUD_Z0 - 0.004, 2.05, 2.08, 2.11, 2.14, 2.17, 2.21, 2.27, 2.33, 2.42, 2.52, 2.69, RUD_Z1 + 0.004)]))   # laps the other two: no crack
    fixed.add(loft_closed([fin_loop(z, None, None, 40) for z in (RUD_Z1, 3.1, 3.4, 3.70, FIN_TOP - 0.01)]))
    # core of the hinge: fills the gap between fin and rudder, inside both at every rudder angle
    fixed.add(box((RUD_S, 0, (RUD_Z0 + RUD_Z1) / 2), (0.032, 0.016, RUD_Z1 - RUD_Z0 - 0.004)))
    # rudder actuator fairing: shows only where the fin tapers away under it (photographs S and P)
    rows = []
    for s, w, h in ((12.90, 0.012, 0.028), (13.00, 0.018, 0.040), (13.20, 0.021, 0.043), (13.36, 0.020, 0.042), (13.405, 0.015, 0.034), (13.42, 0.005, 0.014)):
        a = np.linspace(0, 2 * math.pi, 20, endpoint=False)
        rows.append(np.column_stack([np.full(20, s), w * _se(np.cos(a), 4), RUD_Z1 + 0.046 + h * _se(np.sin(a), 4)]))
    fixed.add(grid(np.array(rows), wrap=True, cap0=True, cap1=True).flipped())
    # tip cap: a flat plate wider than the fin
    prof = [(12.345, 0.012), (12.40, 0.050), (12.50, 0.078), (12.66, 0.0905), (13.00, 0.0905), (13.16, 0.072), (13.172, 0.050)]
    P = prof + [(s, -y) for s, y in prof[::-1]]
    fixed.add(box_poly_extrude(P, FIN_TOP - 0.013, FIN_TOP + 0.002, axis='z').flipped())
    g = 0.0005                             # its ends lie on the fin: no line of sky through the joint
    rud = loft_closed([fin_loop(z, RUD_S + 0.004, None, 9) for z in np.linspace(RUD_Z0 + g, RUD_Z1 - g, 6)])
    return {'fin': fixed.flipped(), 'rudder': rud.flipped()}


def rudder_hinge():
    return np.array([RUD_S, 0.0, RUD_Z0]), np.array([RUD_S, 0.0, RUD_Z1])


# ----------------------------------------------------------------------------------------------------------------------
# Landing gear (static pose = gear down, tires at static load). Contacts as in src/aircraft/nf5/spec.js. Tires: main 22 x 8.5,
# nose 18 x 6.5 inches.
NOSE_AXLE = (4.400, 0.0, 0.215)
NOSE_R, NOSE_W = 0.229, 0.165
NOSE_PIVOT = (4.330, 0.0, 1.18)
NOSE_RETRACT = 97.5
MAIN_R, MAIN_W, MAIN_STATIC = 0.279, 0.205, 0.265
MAIN_WHEEL_Y = 1.684
MAIN_PIVOT = (9.086, 1.535, 1.245)     # the leg stands on the inner side of the wheel
MAIN_LEG_Y = 1.553                     # leg at the axle
MAIN_RETRACT = 96.5
MAIN_SKEW = 3.5                        # degrees the retraction axis is turned, so that the wheel swings aft into its bay
MAIN_AXLE = (9.086, MAIN_WHEEL_Y, MAIN_STATIC)
# Openings in the belly (s0, s1, y0, y1), measured on the belly photograph of K-3020 (tools: docs/aircraft/nf5-veri.md)
NOSE_BAY = (3.09, 4.48, -0.150, 0.150)
NOSE_SPLIT = 4.085                     # long front door (hinged on the right) | rear door behind the leg
# Leg door and its opening in the wing, rows (y, front, rear): the hinge outboard, the rear edge flares out towards it, the front
# inner corner is cut (shut on K-3020 from below, open on 71-3049 landing)
MAIN_BAY_W = ((0.800, 8.985, 9.300), (1.000, 8.885, 9.340), (1.200, 8.932, 9.385), (1.420, 8.984, 9.430), (1.700, 9.050, 9.510))
MAIN_BAY_F = (8.875, 9.455, 0.052, 0.655)
BRAKE_BAY = (8.225, 8.868, 0.008, 0.600)
BRAKE_HINGE_S = 8.135
BRAKE_ARM_Y = (0.158, 0.450)           # the two arms of a speedbrake pass the skin in short notches ahead of the plate


def tire(center, axis_y=True, R=0.28, W=0.18, rim_r=0.16, n=32):
    """Tire + hub (slot 0 = tire rubber, slot 1 = hub). Axis along y."""
    c = np.asarray(center, float)
    # The rig spins the whole wheel. Limit its rolling envelope to the loaded radius
    # with a 2 mm crown, so the parked contact remains valid at every wheel angle.
    R = min(R, c[2] + 0.002)
    # Radial profile includes the tread grooves and rolled bead at each sidewall.
    half = [
        (0, R),
        (0.06 * W, R),
        (0.075 * W, R - 0.006),
        (0.098 * W, R - 0.006),
        (0.115 * W, R),
        (0.20 * W, R),
        (0.217 * W, R - 0.005),
        (0.24 * W, R - 0.005),
        (0.255 * W, R - 0.001),
        (0.36 * W, R * 0.988),
        (0.45 * W, R * 0.945),
        (0.50 * W, R * 0.87),
        (0.50 * W, rim_r),
    ]
    profile = [(-w, r) for w, r in half[:0:-1]] + half
    md = revolve(profile, c, axis=(0, 1, 0), n=n, close0=False, close1=False)
    md.verts[:, 2] = np.maximum(md.verts[:, 2], 0.0)
    for side in (-1, 1):
        axis = (0, side, 0)
        profile = [
            (W * 0.46, rim_r * 1.04),
            (W * 0.52, rim_r * 1.03),
            (W * 0.53, rim_r * 0.88),
            (W * 0.42, rim_r * 0.81),
            (W * 0.40, rim_r * 0.52),
            (W * 0.54, rim_r * 0.36),
            (W * 0.55, rim_r * 0.25),
        ]
        md.add(revolve(profile, c, axis=axis, n=n, close0=False), 1)
        for angle in np.linspace(0, math.tau, 8, endpoint=False):
            offset = np.array([math.cos(angle), 0, math.sin(angle)]) * rim_r
            pocket = c + offset * 0.68 + np.array(axis) * W * 0.422
            md.add(revolve([(0, 0.019), (0.002, 0.016)], pocket, axis=axis, n=12), 0)
            bolt = c + offset * 0.44 + np.array(axis) * W * 0.46
            md.add(revolve([(0, 0.007), (0.008, 0.007)], bolt, axis=axis, n=6), 1)
    return md
