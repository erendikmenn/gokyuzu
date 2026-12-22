"""Mesh helpers of the F-4E build (pure numpy, no bpy): the same small toolkit as blender/aircraft/nf5/geom.py, in its
own module so that geom.py only holds the aircraft. Coordinates are whatever frame the caller uses."""
import math
import numpy as np

D2R = math.pi / 180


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


def _se(t, n):
    return np.sign(t) * np.abs(t) ** (2.0 / n)



def _resample(P, n):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    u = np.linspace(0, d[-1], n)
    return np.column_stack([np.interp(u, d, P[:, k]) for k in range(P.shape[1])])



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



def catmull(P, counts, ghost0=None, ghost1=None):
    """Centripetal Catmull-Rom curve through P (n, k), counts[i] samples per span -> (sum(counts) + 1, k). The ghost
    points set the end tangents (mirrored neighbours for a curve that meets a symmetry plane)."""
    P = np.asarray(P, float)
    g0 = P[0] * 2 - P[1] if ghost0 is None else np.asarray(ghost0, float)
    g1 = P[-1] * 2 - P[-2] if ghost1 is None else np.asarray(ghost1, float)
    Q = np.vstack([g0, P, g1])
    out = []
    for i, n in enumerate(counts):
        p0, p1, p2, p3 = Q[i:i + 4]
        d1, d2, d3 = (max(np.linalg.norm(b - a), 1e-6) ** 0.5 for a, b in ((p0, p1), (p1, p2), (p2, p3)))
        m1 = (p1 - p0) / d1 - (p2 - p0) / (d1 + d2) + (p2 - p1) / d2
        m2 = (p2 - p1) / d2 - (p3 - p1) / (d2 + d3) + (p3 - p2) / d3
        m1, m2 = m1 * d2, m2 * d2
        t = (np.arange(n) / n)[:, None]
        out.append((2 * t**3 - 3 * t**2 + 1) * p1 + (t**3 - 2 * t**2 + t) * m1 + (-2 * t**3 + 3 * t**2) * p2
                   + (t**3 - t**2) * m2)
    return np.vstack(out + [P[-1:]])
