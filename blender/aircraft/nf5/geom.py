"""Canadair NF-5A geometry (pure numpy: no bpy, also imported by the texture compositor).

Design frame ("drawing frame", as the F-16 build): s = meters aft of the pitot tip, y = meters to the right, z = meters
above the ground with the gear at static load. Blender frame: X = y, Y = CG_S - s (nose +Y), Z = z - CG_Z (origin = CG).

Published data used (see the task notes, NASA CR-2484 / AGARD-R-624 / Jane's / KLu):
  length 14.36 m (pitot incl.), height 4.02 m, wing 15.79 m², span 7.696 m (clean) / 7.87 m over the tip tanks,
  AR 3.75, taper 0.20, Λc/4 24°, root chord 3.42 m, tip chord 0.683 m, NACA 65A004.8, no dihedral / incidence;
  stabilator 5.48 m² (3.07 exposed), span 4.28 m, 4° anhedral, Λc/4 25°, taper 0.33 (exposed AR 2.88);
  fin 3.83 m² exposed, AR 1.22, taper 0.25, Λc/4 25°; track 3.35 m, wheelbase 4.67 m.
Side-view stations and heights were read off a beam-on photo of an NF-5A in the current display scheme (Wikimedia
Commons, "Turkish Stars, Canadair NF-5A ... 2016 KLu Open Dagen", CC BY 2.0; viewed only, not stored).
The gear contacts match src/aircraft/nf5/spec.js (CG 1.35 m above the ground, nose wheel 3.47 m ahead of the CG,
main wheels 1.20 m aft of it: stations from a beam-on photo of a Türk Yıldızları NF-5B with the gear down, see spec.js).
"""
import math
import numpy as np

CG_S = 7.75      # CG station (≈ 26 % MAC; main wheels 1.20 m aft)
CG_Z = 1.35      # CG height above the ground (gear static)
LENGTH = 14.36

D2R = math.pi / 180


def to_bl(P):
    """(..., 3) design (s, y, z) -> Blender (x, y, z)."""
    P = np.asarray(P, float)
    return np.stack([P[..., 1], CG_S - P[..., 0], P[..., 2] - CG_Z], axis=-1)


def bl(s, y, z):
    return (float(y), float(CG_S - s), float(z - CG_Z))


def bl_vec(ds, dy, dz):
    """Direction (ds, dy, dz) -> Blender direction."""
    return (float(dy), float(-ds), float(dz))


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
# Fuselage: key stations -> superelliptic half sections (top centerline -> bottom centerline)
#   zt top, zb bottom, w half width, zw height of the max width, nu/nl exponents (2 = ellipse, >2 boxier),
#   zs: height of the canopy sill / rim vertex on the upper side (the cockpit opening is cut along it)
# s       zt     zb     w      zw     nu    nl    zs
FUS_KEYS = np.array([
    [0.52, 1.350, 1.350, 0.004, 1.350, 2.0, 2.0, 1.352],
    [0.60, 1.395, 1.312, 0.042, 1.352, 2.0, 2.0, 1.385],
    [1.00, 1.470, 1.250, 0.108, 1.358, 2.0, 2.0, 1.450],
    [1.60, 1.610, 1.180, 0.205, 1.385, 2.0, 2.1, 1.585],
    [2.00, 1.700, 1.135, 0.262, 1.405, 2.05, 2.2, 1.665],
    [2.50, 1.805, 1.090, 0.330, 1.430, 2.1, 2.3, 1.760],
    [3.00, 1.915, 1.055, 0.390, 1.455, 2.2, 2.4, 1.865],
    [3.50, 1.995, 1.030, 0.432, 1.480, 2.3, 2.5, 1.950],
    [4.05, 2.060, 1.015, 0.462, 1.500, 3.2, 2.5, 2.000],
    [4.60, 2.100, 1.005, 0.478, 1.510, 4.2, 2.6, 2.030],
    [5.20, 2.110, 1.000, 0.488, 1.520, 4.8, 2.6, 2.040],
    [5.80, 2.180, 0.990, 0.493, 1.520, 4.6, 2.7, 2.050],
    [6.20, 2.420, 0.975, 0.505, 1.500, 3.8, 2.8, 2.070],
    # behind the canopy (opaque rear part ends at 6.45, z 2.53): a straight fairing slope down to ~8.3 (2.30), then
    # the shallower spine line to the dorsal fillet (2.09 @ 10.68) -- beam-on photo
    [6.45, 2.540, 0.965, 0.560, 1.480, 3.0, 2.8, 2.090],
    [6.80, 2.512, 0.950, 0.690, 1.450, 2.5, 2.9, 2.080],
    [7.20, 2.462, 0.935, 0.785, 1.430, 2.4, 3.0, 2.060],
    [7.60, 2.405, 0.925, 0.800, 1.420, 2.4, 3.0, 2.040],
    # area rule: waist behind the intake shoulders at mid root chord, wider again over the engine bay
    [8.20, 2.318, 0.915, 0.760, 1.420, 2.4, 3.0, 2.010],
    [8.80, 2.255, 0.910, 0.705, 1.420, 2.4, 3.0, 1.980],
    [9.40, 2.205, 0.910, 0.685, 1.420, 2.4, 3.0, 1.940],
    [10.00, 2.150, 0.912, 0.692, 1.420, 2.5, 3.0, 1.920],
    [10.70, 2.090, 0.918, 0.712, 1.420, 2.5, 3.0, 1.900],
    [11.40, 2.030, 0.928, 0.720, 1.420, 2.6, 3.0, 1.860],
    [12.10, 1.970, 0.942, 0.712, 1.410, 2.7, 3.1, 1.820],
    [12.80, 1.910, 0.957, 0.685, 1.400, 2.8, 3.2, 1.790],
    [13.35, 1.865, 0.972, 0.650, 1.370, 3.0, 3.3, 1.760],
    [13.68, 1.835, 0.982, 0.628, 1.340, 3.0, 3.3, 1.730],
    [13.86, 1.700, 0.987, 0.618, 1.310, 3.0, 3.3, 1.700],
])
FUS_S0, FUS_S1 = 0.52, 13.86      # painted skin ends at 13.86; bare nozzle shrouds to 14.36
# cockpit opening (under the windscreen + canopy): s range, cut along the zs rim
CK_S0, CK_S1 = 4.05, 6.45
# ring sampling (per half): top -> rim, rim -> max width, max width -> bottom
N_TOP, N_UP, N_LO = 10, 15, 24
NHALF = N_TOP + N_UP + N_LO + 1


def fus_params(s):
    """Interpolated key parameters at station(s) s -> (n, 7)."""
    return pchip(FUS_KEYS[:, 0], FUS_KEYS[:, 1:], s)


def _se(t, n):
    return np.sign(t) * np.abs(t) ** (2.0 / n)


# tail: the section turns into the hull of the two nozzle shrouds (a stadium around both engines)
WRAP_S0, WRAP_S1 = 12.95, 13.86
WRAP_TOP_S0 = 13.60
WRAP_R = 0.318


def _stadium_half(nu_pts, nl_pts):
    """Right half of the hull around two circles (y = +-NOZ_Y, z = NOZ_Z, r = WRAP_R): top -> max width -> bottom."""
    yc, zc, r = NOZ_Y, NOZ_Z, WRAP_R
    flat, arc = yc, math.pi / 2 * r

    def path(n, sign):
        out = []
        for u in np.linspace(0, flat + arc, n):
            if u <= flat:
                out.append((u, zc + sign * r))
            else:
                a = (u - flat) / r
                out.append((yc + r * math.sin(a), zc + sign * r * math.cos(a)))
        return np.array(out)
    up = path(nu_pts, 1)
    lo = path(nl_pts, -1)[::-1]
    return np.concatenate([up[:-1], lo])


def half_section(s, p=None):
    """(NHALF, 2) (y, z) points of the right half section at station s, from the top centerline to the bottom."""
    if s > WRAP_S0:
        se = _half_section(s, p)
        # sides / belly blend from WRAP_S0, the top centreline only behind the fin trailing edge (13.60)
        i = np.arange(NHALF)
        s0 = np.interp(i, [0, N_TOP, N_TOP + N_UP], [WRAP_TOP_S0, WRAP_TOP_S0, WRAP_S0])
        t = smoothstep(0, 1, (s - s0) / (WRAP_S1 - s0))[:, None]
        return se * (1 - t) + _stadium_half(N_TOP + N_UP + 1, N_LO + 1) * t
    return _half_section(s, p)


def _half_section(s, p=None):
    if p is None:
        p = fus_params(s)[0]
    zt, zb, w, zw, nu, nl, zs = p
    hu = max(zt - zw, 1e-4)
    hl = max(zw - zb, 1e-4)
    # rim angle: z(phi) = zw + hu * cos(phi)^(2/nu) = zs
    c = np.clip((zs - zw) / hu, 0.0, 0.999) ** (nu / 2.0)
    phi_s = math.acos(c)
    a = np.concatenate([np.linspace(0, phi_s, N_TOP + 1)[:-1], np.linspace(phi_s, math.pi / 2, N_UP + 1)[:-1]])
    up = np.stack([w * _se(np.sin(a), nu), zw + hu * _se(np.cos(a), nu)], 1)
    b = np.linspace(math.pi / 2, math.pi, N_LO + 1)
    lo = np.stack([w * _se(np.sin(b), nl), zw + hl * _se(np.cos(b), nl)], 1)
    return np.concatenate([up, lo])


def fus_stations():
    s = []
    s += list(np.linspace(0.52, 0.60, 2))
    s += list(np.linspace(0.66, 1.6, 10))
    s += list(np.linspace(1.75, 4.0, 20))
    s += list(np.linspace(CK_S0, CK_S1, 25))      # cockpit (canopy rim)
    s += list(np.linspace(6.55, 8.0, 20))
    s += list(np.linspace(8.15, FUS_S1, 52))
    return np.unique(np.round(np.array(s), 4))


def fus_ring(s):
    h = half_section(s)
    right = np.column_stack([np.full(len(h), s), h[:, 0], h[:, 1]])
    left = right[1:-1][::-1].copy()
    left[:, 1] *= -1
    return np.concatenate([right, left])       # closed loop: top, right side, bottom, left side


def fuselage():
    S = fus_stations()
    rings = np.array([fus_ring(s) for s in S])
    R, C = rings.shape[:2]
    md = grid(rings, wrap=True)
    # nose tip: fan to a point; tail: flat cap (dark base between the nozzles, its own material slot)
    tip = len(md.verts)
    md.verts = np.concatenate([md.verts, [[0.50, 0.0, 1.350]], [rings[-1].mean(0)]])
    for c in range(C):
        c2 = (c + 1) % C
        md.faces.append((c2, c, tip))
        md.mat.append(0)
    tail = tip + 1
    for c in range(C):
        c2 = (c + 1) % C
        md.faces.append(((R - 1) * C + c, (R - 1) * C + c2, tail))
        md.mat.append(1)
    # cockpit opening: drop faces between the top centerline and the rim vertex
    ok = []
    for k, f in enumerate(md.faces):
        if len(f) == 4:
            r, c = divmod(f[0], C)
            cc = [i % C for i in f]
            ss = [S[i // C] for i in f if i < R * C]
            top = all(ci <= N_TOP or ci >= C - N_TOP for ci in cc)
            if top and min(ss) >= CK_S0 - 1e-6 and max(ss) <= CK_S1 + 1e-6:
                continue
        ok.append(k)
    md.faces = [md.faces[k] for k in ok]
    md.mat = [md.mat[k] for k in ok]
    md.name = 'fuselage'
    md.flipped()                                   # outward normals
    return md, S, rings


def rim(s):
    """Canopy rim point (y, z) on the right at station s."""
    h = half_section(s)
    return h[N_TOP]


def fus_surface_y(s, z):
    """Half width of the fuselage at station s and height z (outer surface)."""
    h = half_section(s)
    best = 0.0
    for a, b in zip(h[:-1], h[1:]):
        if (a[1] - z) * (b[1] - z) <= 0 and a[1] != b[1]:
            t = (z - a[1]) / (b[1] - a[1])
            best = max(best, a[0] + t * (b[0] - a[0]))
    return best


def fus_bottom_z(s, y):
    """Lower surface height at station s, lateral offset y (>= 0)."""
    h = half_section(s)
    lo = h[N_TOP + N_UP:]
    lo = lo[::-1]                       # bottom (y=0) -> max width
    return float(np.interp(abs(y), lo[:, 0], lo[:, 1]))


def fus_top_z(s, y):
    h = half_section(s)
    up = h[:N_TOP + N_UP + 1]
    return float(np.interp(abs(y), up[:, 0], up[:, 1]))


# ----------------------------------------------------------------------------------------------------------------------
# Canopy: windscreen (fixed) + canopy (hinged at the rear). Sections from the rim (sill) up to the top line.
CANOPY_TOP = np.array([[4.05, 2.075], [4.40, 2.245], [4.75, 2.410], [4.95, 2.480], [5.30, 2.548], [5.70, 2.570],
                       [6.00, 2.567], [6.20, 2.558], [6.45, 2.540]])
WS_BOW = 4.93          # windscreen arch (front of the moving canopy)
CANOPY_GLASS_END = 6.10  # transparency ends here; the canopy's aft part is an opaque fairing down onto the spine
CANOPY_HINGE = (6.43, 0.0, 2.16)
CANOPY_BLEND0 = 6.02     # from here the canopy section morphs into the fuselage section (no step at 6.45)


def canopy_top(s):
    return float(pchip(CANOPY_TOP[:, 0], CANOPY_TOP[:, 1], s)[0])


def _resample(P, n):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    u = np.linspace(0, d[-1], n)
    return np.column_stack([np.interp(u, d, P[:, k]) for k in range(P.shape[1])])


def canopy_section(s, n=14, lift=0.0, inset=0.0):
    """(2n+1, 3) points of the canopy section at s: left rim -> top -> right rim."""
    ry, rz = rim(s)
    ry = max(ry - inset, 0.02)
    zt = max(canopy_top(s) - inset, rz + 0.01) + lift
    a = np.linspace(-math.pi / 2, math.pi / 2, 2 * n + 1)
    ne = 2.15
    y = ry * _se(np.sin(a), ne)
    z = rz + (zt - rz) * _se(np.cos(a), ne)
    t = smoothstep(CANOPY_BLEND0, CK_S1, s)
    if t > 0:
        h = half_section(s)[:N_TOP + 1][::-1]          # rim -> top (right half)
        h = _resample(h, n + 1)
        fy = np.r_[-h[:, 0], h[::-1, 0][1:]]
        fz = np.r_[h[:, 1], h[::-1, 1][1:]]
        ftop = h[-1, 1]
        if ftop > rz + 1e-3:          # keep the canopy top line: scale the fuselage shape to it (no dip)
            fz = rz + (fz - rz) * (canopy_top(s) - rz) / (ftop - rz)
        fz = fz + lift
        if inset:
            fy = np.sign(fy) * np.maximum(np.abs(fy) - inset, 0)
            fz = fz - inset
        y = y * (1 - t) + fy * t
        z = z * (1 - t) + fz * t
    return np.column_stack([np.full(len(a), s), y, z])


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
# Wing: root (theoretical, y = 0) LE 6.20 / chord 3.42, tip (y = 3.848) LE 8.597 / chord 0.683; chord plane z = 1.10
WING_Z = 1.10
WING_SEMI = 3.848
WING_LE0, WING_C0, WING_CT = 6.20, 3.42, 0.683
WING_TLE = WING_LE0 + WING_SEMI * 0.6230          # LE sweep 31.9°
WING_T = 0.048
TANK_Y = 3.735
TANK_R = 0.200
TANK_S0, TANK_S1 = 6.40, 9.76
TANK_Z = 1.10

LEF_C = 0.15               # leading-edge flap chord fraction
TEF_C = 0.755              # hinge of TE flap / aileron (fraction)
Y_ROOT = 0.40
Y_LEF0, Y_LEF1 = 0.80, 3.52
Y_FLAP0, Y_FLAP1 = 0.80, 1.90
Y_AIL0, Y_AIL1 = 1.95, 3.40
Y_TIP_END = TANK_Y


def wing_le(y):
    return WING_LE0 + y * (WING_TLE - WING_LE0) / WING_SEMI


def wing_chord(y):
    return WING_C0 + y * (WING_CT - WING_C0) / WING_SEMI


def wing_loop(y, c0, c1, n=None, gap0=0.0, gap1=0.0):
    le = np.array([wing_le(y), y, WING_Z])
    c = wing_chord(y)
    n = n or max(4, int(round((c1 - c0) * 26)) + 2)
    return surface_piece(le, c, ((1, 0, 0), (0, 0, 1)), c0 + gap0, c1 - gap1, WING_T, n, camber=0.004)


def wing_panel(y0, y1, c0, c1, nspan=None, n=None, gap0=0.0, gap1=0.0):
    nspan = nspan or max(2, int(abs(y1 - y0) / 0.12) + 1)
    ys = np.linspace(y0, y1, nspan + 1)
    n = n or max(4, int(round((c1 - c0) * 40)) + 2)
    loops = [wing_loop(y, c0, c1, n, gap0, gap1) for y in ys]
    return loft_closed(loops)


def wing_right():
    """Right wing pieces: dict name -> MD (fixed parts joined into 'wing')."""
    g = 0.006
    fixed = MD(name='wing_R')
    fixed.add(wing_panel(Y_ROOT, Y_LEF0, 0.0, 1.0, nspan=2, n=44))
    fixed.add(wing_panel(Y_LEF0, Y_FLAP1, LEF_C, TEF_C, n=28))
    fixed.add(wing_panel(Y_FLAP1, Y_AIL0, LEF_C, 1.0, nspan=1, n=34))
    fixed.add(wing_panel(Y_AIL0, Y_AIL1, LEF_C, TEF_C, n=28))
    fixed.add(wing_panel(Y_AIL1, Y_LEF1, LEF_C, 1.0, nspan=1, n=34))
    fixed.add(wing_panel(Y_LEF1, Y_TIP_END, 0.0, 1.0, nspan=1, n=44))
    parts = {'wing': fixed,
             'lef': wing_panel(Y_LEF0 + g, Y_LEF1 - g, 0.0, LEF_C, n=12, gap1=0.004),
             'flap': wing_panel(Y_FLAP0 + g, Y_FLAP1 - g, TEF_C, 1.0, n=10, gap0=0.006),
             'aileron': wing_panel(Y_AIL0 + g, Y_AIL1 - g, TEF_C, 1.0, n=10, gap0=0.006)}
    return parts


def wing_hinge(y0, y1, frac, upper=False):
    """Hinge line endpoints (design frame) at chord fraction frac between spans y0..y1 (on the chord plane)."""
    p0 = np.array([wing_le(y0) + frac * wing_chord(y0), y0, WING_Z])
    p1 = np.array([wing_le(y1) + frac * wing_chord(y1), y1, WING_Z])
    return p0, p1


# ----------------------------------------------------------------------------------------------------------------------
# Tip tanks (display-smoke liquid on the real aircraft): bodies of revolution
# area-ruled: full body ahead of the wing tip, a waist at 8.2-8.5 where the tip chord starts, a second bulge behind it
TANK_PROFILE = np.array([[0.00, 0.000], [0.06, 0.040], [0.20, 0.078], [0.45, 0.120], [0.80, 0.160], [1.05, 0.183],
                         [1.30, 0.197], [1.50, 0.200], [1.72, 0.193], [1.88, 0.184], [2.02, 0.183], [2.20, 0.190],
                         [2.45, 0.197], [2.62, 0.195], [2.85, 0.182], [3.06, 0.150], [3.22, 0.100], [3.31, 0.055],
                         [3.36, 0.030]])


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


def tip_tank(side=1):
    stations, radii = TANK_PROFILE.T
    s = np.sort(np.r_[stations, (stations[:-1] + stations[1:]) / 2])
    md = revolve(np.column_stack((s, pchip(stations, radii, s).ravel())), (TANK_S0, side * TANK_Y, TANK_Z), n=52)
    # Short inboard fin and the saddle at the wingtip. The tail ends at the original final station.
    fin = box_poly_extrude(
        [
            (TANK_S1 - 0.66, TANK_Y - 0.10),
            (TANK_S1 - 0.16, TANK_Y - 0.10),
            (TANK_S1 - 0.13, TANK_Y - 0.27),
            (TANK_S1 - 0.29, TANK_Y - 0.27),
        ],
        TANK_Z - 0.009,
        TANK_Z + 0.009,
        axis='z',
    )
    md.add(fin if side > 0 else fin.mirrored())
    for pos in (8.34, 8.76):
        md.add(box((pos, side * (TANK_Y - 0.18), WING_Z), (0.16, 0.12, 0.051)))
    return md


# ----------------------------------------------------------------------------------------------------------------------
# Stabilator (all-moving, 4° anhedral). Theoretical root (y=0) LE 11.73 / chord 2.01; tan(Λle) 0.641; chord slope -0.70
STAB_Z0 = 1.08
STAB_Y0 = 0.25
STAB_Y1 = 2.14
STAB_ANH = 4 * D2R
STAB_PIVOT_S = 12.83
STAB_T = 0.040


def stab_le(y):
    return 11.73 + 0.641 * y


def stab_chord(y):
    return 2.01 - 0.70 * y


def stab_z(y):
    return STAB_Z0 - (y - STAB_Y0) * math.tan(STAB_ANH)


def stabilator_right():
    ys = np.linspace(STAB_Y0, STAB_Y1, 12)
    loops = []
    for y in ys:
        le = np.array([stab_le(y), y, stab_z(y)])
        td = (0, math.sin(STAB_ANH), math.cos(STAB_ANH))
        loops.append(surface_piece(le, stab_chord(y), ((1, 0, 0), td), 0.0, 1.0, STAB_T, 32))
    return loft_closed(loops)


# ----------------------------------------------------------------------------------------------------------------------
# Fin + rudder. Sections are horizontal (z levels); LE / TE as functions of z; a dorsal fillet at the root.
FIN_Z = np.array([1.60, 1.86, 1.96, 2.06, 2.16, 2.30, 2.60, 3.00, 3.40, 3.80, 4.02])
RUD_Z0, RUD_Z1 = 2.12, 3.62
RUD_C = 0.70


def fin_le(z):
    # straight LE (11.13 at z 2.25 .. 12.39 at 4.02, i.e. 35.4°) bending into the dorsal fillet below z 2.25
    straight = 10.85 + (z - 1.85) * 0.7097
    fil = np.interp(z, [1.60, 1.86, 1.96, 2.06, 2.16, 2.30], [10.20, 10.42, 10.53, 10.66, 10.86, 11.16])
    return np.where(z < 2.30, np.maximum(fil, 0), straight)


def fin_te(z):
    return 13.68 - (z - 1.85) * (13.68 - 13.10) / (4.02 - 1.85)


def fin_t_abs(z):
    return float(np.interp(z, [1.60, 2.0, 2.3, 4.02], [0.115, 0.110, 0.105, 0.030]))


def fin_loop(z, c0, c1, n):
    le = float(fin_le(z))
    te = float(fin_te(z))
    c = te - le
    t = fin_t_abs(z) / c
    return surface_piece(np.array([le, 0.0, z]), c, ((1, 0, 0), (0, 1, 0)), c0, c1, t, n)


def fin_parts():
    fixed = MD(name='fin')
    zs_a = [1.60, 1.86, 1.96, 2.06, RUD_Z0]
    zs_b = list(np.linspace(RUD_Z0, RUD_Z1, 8))
    zs_c = [RUD_Z1, 3.82, 4.02]
    fixed.add(loft_closed([fin_loop(z, 0.0, 1.0, 40) for z in zs_a]))
    fixed.add(loft_closed([fin_loop(z, 0.0, RUD_C, 32) for z in zs_b]))
    fixed.add(loft_closed([fin_loop(z, 0.0, 1.0, 40) for z in zs_c]))
    g = 0.006
    rud = loft_closed([fin_loop(z, RUD_C + 0.006, 1.0, 8) for z in np.linspace(RUD_Z0 + g, RUD_Z1 - g, 5)])
    return {'fin': fixed.flipped(), 'rudder': rud.flipped()}


def rudder_hinge():
    z0, z1 = RUD_Z0, RUD_Z1
    p0 = np.array([float(fin_le(z0)) + RUD_C * (float(fin_te(z0)) - float(fin_le(z0))), 0.0, z0])
    p1 = np.array([float(fin_le(z1)) + RUD_C * (float(fin_te(z1)) - float(fin_le(z1))), 0.0, z1])
    return p0, p1


# ----------------------------------------------------------------------------------------------------------------------
# Intakes: D-shaped side inlets just aft of the cockpit, splitter plates ahead of the inner wall
INT_S0 = 5.90               # lip station
# mouth: z 1.15-1.66 (0.51 tall, read off the beam-on photo), 0.26 wide outside the splitter gap.
# Behind the lip the duct fairing stays a shoulder on the fuselage side, drops towards the wing root and sinks into
# the fuselage at ~9.0 (the wing comes out of that shoulder).
#            s     yo     yi     z0     z1
INT_KEYS = np.array([
    [5.90, 0.775, 0.515, 1.150, 1.660],
    [6.30, 0.790, 0.500, 1.150, 1.665],
    [6.70, 0.800, 0.450, 1.155, 1.650],
    [7.10, 0.805, 0.400, 1.160, 1.620],
    [7.50, 0.800, 0.400, 1.165, 1.580],
    [7.90, 0.785, 0.400, 1.170, 1.530],
    [8.30, 0.758, 0.400, 1.170, 1.470],
    [8.70, 0.718, 0.400, 1.170, 1.420],
    [9.05, 0.672, 0.400, 1.170, 1.380],
])
INT_Z0, INT_Z1 = 1.15, 1.66
INT_YI, INT_YO = 0.515, 0.775


def intake_section(s, inset=0.0, n=40):
    """Right intake: (n+1+k, 3) loop starting at the inner wall bottom, round the outside, back down the inner wall."""
    yo, yi, z0, z1 = pchip(INT_KEYS[:, 0], INT_KEYS[:, 1:], s)[0]
    yo, yi, z0, z1 = yo - inset, yi + inset, z0 + inset, z1 - inset
    zc, h = (z0 + z1) / 2, (z1 - z0) / 2
    a = np.linspace(-math.pi / 2, math.pi / 2, n + 1)
    ne = 2.6
    yy = yi + (yo - yi) * _se(np.cos(a), ne)
    zz = zc + h * _se(np.sin(a), ne)
    pts = np.column_stack([np.full(n + 1, s), yy, zz])
    k = 5
    wall = np.column_stack([np.full(k, s), np.full(k, yi), np.linspace(z1, z0, k + 2)[1:-1]])
    return np.concatenate([pts, wall])


def intake_right():
    """Outer shell + lip + duct (dark, slot 1)."""
    S_out = [INT_S0, 6.05, 6.3, 6.6, 6.9, 7.2, 7.5, 7.8, 8.1, 8.4, 8.7, 9.05]
    outer = [intake_section(s) for s in S_out]
    lipA = intake_section(INT_S0 - 0.018, inset=0.012)
    lipB = intake_section(INT_S0 + 0.010, inset=0.030)
    duct = [intake_section(s, inset=0.030) for s in (INT_S0 + 0.06, 6.25, 6.55, 6.92)]
    lip_edge = intake_section(INT_S0 - 0.022, inset=0.020)
    shell = grid(np.array([lipB, lip_edge, lipA, outer[0]] + outer[1:]), wrap=True)
    shell.set_mat(0)
    d = grid(np.array([lipB] + duct), wrap=True, cap1=True)
    d.faces = [f[::-1] for f in d.faces]           # duct faces look inward
    d.set_mat(1)
    md = MD(name='intake_R')
    md.add(shell)
    md.add(d)
    # splitter plate (thin box) ahead of the inner wall
    sp = box_poly_extrude([(5.68, 1.12), (6.30, 1.12), (6.30, 1.70), (5.68, 1.70), (5.64, 1.41)], INT_YI - 0.030,
                          INT_YI - 0.012, axis='y')
    md.add(sp.set_mat(0))
    for z in (1.23, 1.56):
        md.add(cylinder((5.91,INT_YI-.053,z),(5.91,INT_YI+.008,z),.012,n=16))
    md.add(tube([(5.685,INT_YI-.023,1.125),(5.647,INT_YI-.023,1.41),(5.685,INT_YI-.023,1.694)],.006,n=12))
    return md


def tail_fairing():
    """Rounded drag-chute housing. The red upper fairing narrows aft between the engines.

    Side silhouette and finish: Gerard van der Schaaf, CC BY 2.0, 2016 KLu Open Dagen.
    https://commons.wikimedia.org/wiki/File:Turkish_Stars,_Canadair_NF-5A,_71-3046_-_2016_KLu_Open_Dagen.jpg
    """
    loops = []
    angle = np.linspace(0, math.tau, 24, endpoint=False)
    for station, width, top, bottom in (
        (13.45, .206, 1.864, 1.505), (13.58, .213, 1.841, 1.504),
        (13.73, .205, 1.816, 1.510), (13.84, .189, 1.795, 1.524),
        (13.93, .160, 1.775, 1.548), (14.00, .126, 1.752, 1.579),
        (14.06, .077, 1.723, 1.614), (14.085, .034, 1.696, 1.646),
        (14.09, .014, 1.682, 1.660),
    ):
        z = (top + bottom) / 2 + (top - bottom) / 2 * np.sin(angle)
        loops.append(np.column_stack((np.full(len(angle), station), width * np.cos(angle), z)))
    md = grid(loops, wrap=True, cap0=True, cap1=True)
    md.name = 'tail_fairing'
    return md


def lerx_right():
    """Small F-5A leading-edge root extension: a thin strake from the intake side into the wing LE (~0.3 x 0.55 m)."""
    y0, y1 = 0.74, 1.04
    poly = [(6.12, y0), (wing_le(y1) + 0.03, y1), (wing_le(y0) + 0.45, y0)]
    md = box_poly_extrude(poly, WING_Z - 0.010, WING_Z + 0.014, axis='z')
    md.name = 'lerx_R'
    return md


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
# Engines / nozzles (2 × J85 side by side)
NOZ_Y = 0.300
NOZ_Z = 1.305
NOZ_EXIT = 14.36
NOZ_R = 0.270


def nozzle(side):
    """Outer shroud + lip + dark inner cone for one engine (side -1 = left = engine 1)."""
    y = side * NOZ_Y
    # bare metal band aft of the painted skin (13.86), a small step where the nozzle petals start (14.10)
    prof_out = [(13.70, 0.302), (13.86, 0.300), (13.98, 0.296), (14.10, 0.290), (14.115, 0.284), (14.24, 0.278),
                (NOZ_EXIT, NOZ_R)]
    md = MD(name='nozzle')
    rings = []
    n = 72
    for s, r in prof_out + [(NOZ_EXIT, NOZ_R - 0.022), (NOZ_EXIT - 0.10, NOZ_R - 0.030)]:
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        rings.append(np.column_stack([np.full(n, s), y + r * np.cos(a), NOZ_Z + r * np.sin(a)]))
    sh = grid(np.array(rings), wrap=True)
    sh.mat = [0] * (n * (len(prof_out) - 1)) + [1] * n * 2
    md.add(sh)
    # inner: dark cylinder + turbine cone (emissive glow is a runtime effect)
    inner = [(NOZ_EXIT - 0.10, NOZ_R - 0.030), (13.90, 0.215), (13.70, 0.20)]
    rings = []
    for s, r in inner:
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        rings.append(np.column_stack([np.full(n, s), y + r * np.cos(a), NOZ_Z + r * np.sin(a)]))
    inn = grid(np.array(rings), wrap=True, cap1=True)
    inn.set_mat(2)
    md.add(inn)
    cone = revolve([(0.0, 0.12), (0.22, 0.05), (0.30, 0.0)], (13.72, y, NOZ_Z), axis=(1, 0, 0), n=16, close0=False)
    md.add(cone.set_mat(2))
    # Each visible leaf ends just ahead of the original continuous contact lip.
    for i in range(12):
        angles = (i + np.linspace(.025,.975,7)) * math.tau / 12
        for profile, material in [([(14.116,.2855),(14.238,.2798),(14.353,.272)],0),
                                           ([(14.353,.247),(14.24,.237),(14.06,.224)],2)]:
            leaves = []
            for station,radius in profile:
                rr = radius + .002 * np.sin(np.linspace(0,math.pi,len(angles)))
                leaves.append(np.column_stack([np.full(len(angles),station), y+rr*np.cos(angles), NOZ_Z+rr*np.sin(angles)]))
            md.add(grid(leaves),material)
    for station,radius in [(13.84,.204),(13.94,.214),(14.04,.220)]:
        md.add(revolve([(-.007,radius+.005),(0,radius-.004),(.007,radius+.005)],
                       (station,y,NOZ_Z),n=60,close0=False,close1=False),2)
    return md


# ----------------------------------------------------------------------------------------------------------------------
# Landing gear (static pose = gear down, tires at static load). Contacts as in src/aircraft/nf5/spec.js.
GEAR_DS = 0.65    # both legs 0.65 m aft of the first build's stations (3.63 / 8.30), wheelbase 4.67 m kept
NOSE_AXLE = (3.63 + GEAR_DS, 0.0, 0.215)
NOSE_R, NOSE_W, NOSE_STATIC = 0.229, 0.140, 0.215
NOSE_PIVOT = (3.55 + GEAR_DS, 0.0, 1.27)
MAIN_R, MAIN_W, MAIN_STATIC = 0.283, 0.190, 0.265
MAIN_WHEEL_Y = 1.675
MAIN_PIVOT = (8.30 + GEAR_DS, 1.880, 1.055)
MAIN_AXLE = (8.30 + GEAR_DS, 1.890, MAIN_STATIC)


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
