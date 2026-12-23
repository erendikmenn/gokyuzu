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


# ----------------------------------------------------------------------------------------------------------------------
# Openings and doors: a convex outline (seen along z) is cut out of a skin; the piece that comes out is the door
def cut(md, poly, pick):
    """Cut the convex polygon poly [(s, y), ...] out of the faces pick(centroid, normal) accepts -> (rest, piece). Both keep
    the vertices of the cut line, and the neighbours of a cut face get them too (no T-junctions)."""
    Q = np.asarray(poly, float)
    if np.sum(Q[:, 0] * np.roll(Q[:, 1], -1) - np.roll(Q[:, 0], -1) * Q[:, 1]) < 0:
        Q = Q[::-1]
    E = np.roll(Q, -1, 0) - Q
    N = np.column_stack([-E[:, 1], E[:, 0]]) / np.linalg.norm(E, axis=1)[:, None]        # inward
    V = [tuple(v) for v in md.verts]
    known, split = {}, {}

    def on(i, j, k, di, dj):
        a, b = (i, j) if i < j else (j, i)
        if (a, b, k) not in known:
            t = di / (di - dj) if i < j else dj / (dj - di)
            V.append(tuple(np.asarray(V[a]) * (1 - t) + np.asarray(V[b]) * t))
            known[a, b, k] = len(V) - 1
            split[a, b] = len(V) - 1
        return known[a, b, k]
    lo, hi = Q.min(0), Q.max(0)
    rest, rmat, piece, pmat = [], [], [], []
    for f, m in zip(md.faces, md.mat):
        P = md.verts[list(f)]
        n = np.cross(P[2] - P[0], P[-1] - P[1])
        if (P[:, :2].max(0) <= lo).any() or (P[:, :2].min(0) >= hi).any() or not pick(P.mean(0), n / (np.linalg.norm(n) + 1e-12)):
            rest.append(f), rmat.append(m)
            continue
        cur, out = list(f), []
        for k in range(len(Q)):
            d = [float(np.dot(np.asarray(V[i][:2]) - Q[k], N[k])) for i in cur]
            d = [0.0 if abs(x) < 1e-7 else x for x in d]
            if min(d) >= 0:
                continue
            if max(d) <= 0:
                out.append(cur)
                cur = []
                break
            ins, ous = [], []
            for a in range(len(cur)):
                b = (a + 1) % len(cur)
                if d[a] >= 0:
                    ins.append(cur[a])
                if d[a] <= 0:
                    ous.append(cur[a])
                if d[a] * d[b] < 0:
                    x = on(cur[a], cur[b], k, d[a], d[b])
                    ins.append(x), ous.append(x)
            out.append(ous)
            cur = ins
        if len(cur) < 3:                                        # the outline only grazes the bounding box
            rest.append(f), rmat.append(m)
            continue
        for o in out:
            if len(o) >= 3:
                rest.append(tuple(o)), rmat.append(m)
        piece.append(tuple(cur)), pmat.append(m)

    def chain(i, j):
        k = split.get((min(i, j), max(i, j)))
        return [] if k is None else chain(i, k) + [k] + chain(k, j)

    def healed(faces):
        return [tuple(x for a in range(len(f)) for x in [f[a], *chain(f[a], f[(a + 1) % len(f)])]) for f in faces]
    V = np.array(V)
    return MD(V, healed(rest), rmat, md.name), compact(MD(V, healed(piece), pmat, md.name))


def compact(md):
    used = sorted({i for f in md.faces for i in f})
    to = {v: k for k, v in enumerate(used)}
    return MD(md.verts[used], [tuple(to[i] for i in f) for f in md.faces], list(md.mat), md.name)


def welded(md, eps=1e-5):
    """Merge equal vertices."""
    key, first, V = {}, [], []
    for v in md.verts:
        k = tuple(np.round(v / eps).astype(int))
        if k not in key:
            key[k] = len(V)
            V.append(v)
        first.append(key[k])
    F, M = [], []
    for f, m in zip(md.faces, md.mat):
        g = [first[i] for i in f]
        g = [x for a, x in enumerate(g) if x != g[a - 1]]
        if len(set(g)) >= 3:
            F.append(tuple(g)), M.append(m)
    return MD(np.array(V), F, M, md.name)


def border(md):
    """Open edges (i, j) in face order."""
    e = {}
    for f in md.faces:
        for a in range(len(f)):
            i, j = f[a], f[(a + 1) % len(f)]
            e[(i, j)] = e.get((i, j), 0) + 1
    return [(i, j) for (i, j) in e if (j, i) not in e]


def vertex_normals(md):
    N = np.zeros_like(md.verts)
    for f in md.faces:
        P = md.verts[list(f)]
        n = np.cross(P[2] - P[0], P[-1] - P[1])
        for i in f:
            N[i] += n
    return N / (np.linalg.norm(N, axis=1)[:, None] + 1e-12)


def shell(piece, t, inner='well', edge=None, move=None):
    """Plate: the piece as its outer face, the inner face t behind it (along the normals, or move(V) -> V), closed edges."""
    p = welded(piece)
    n = len(p.verts)
    back = p.verts - vertex_normals(p) * t if move is None else move(p.verts.copy())
    V = np.vstack([p.verts, back])
    F = list(p.faces) + [tuple(i + n for i in f[::-1]) for f in p.faces]
    M = list(p.mat) + [inner] * len(p.faces)
    for i, j in border(p):
        F.append((j, i, i + n, j + n)), M.append(edge or inner)
    return MD(V, F, M, piece.name)


def tub(piece, move, mat='well', roof=None, lip=0.0):
    """Lining of the hole the piece left: its outline runs to move(V) -> V, which is also the shape of the roof. lip: depth of a
    dark rim along the outline, so that the seams of the shut doors stay dark."""
    p = welded(piece)
    n = len(p.verts)
    deep = move(p.verts.copy())
    V = [p.verts, deep]
    F = [tuple(i + n for i in f) for f in p.faces]
    M = [roof or mat] * len(F)
    if lip:
        d = deep - p.verts
        V.append(p.verts + d * lip / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), lip))
    for i, j in border(p):
        if lip:
            F += [(i, j, j + 2 * n, i + 2 * n), (i + 2 * n, j + 2 * n, j + n, i + n)]
            M += ['dark', mat]
        else:
            F.append((i, j, j + n, i + n)), M.append(mat)
    return MD(np.vstack(V), F, M, piece.name)


def shrink(poly, g):
    """Convex outline moved inwards by g on every side."""
    Q = np.asarray(poly, float)
    if np.sum(Q[:, 0] * np.roll(Q[:, 1], -1) - np.roll(Q[:, 0], -1) * Q[:, 1]) < 0:
        Q = Q[::-1]
    E = np.roll(Q, -1, 0) - Q
    N = np.column_stack([-E[:, 1], E[:, 0]]) / np.linalg.norm(E, axis=1)[:, None]
    out = []
    for i in range(len(Q)):
        A = np.array([N[i - 1], N[i]])
        out.append(np.linalg.solve(A, [N[i - 1] @ Q[i - 1] + g, N[i] @ Q[i] + g]))
    return np.array(out)


def rounded(poly, r, n=4):
    """Convex outline with its corners cut to arcs of radius r (one value or one per corner)."""
    Q = np.asarray(poly, float)
    R = np.broadcast_to(r, len(Q))
    out = []
    for i in range(len(Q)):
        a, b, c = Q[i - 1], Q[i], Q[(i + 1) % len(Q)]
        if R[i] <= 0:
            out.append(b)
            continue
        u, w = (a - b) / np.linalg.norm(a - b), (c - b) / np.linalg.norm(c - b)
        half = math.acos(np.clip(u @ w, -1, 1)) / 2
        d = R[i] / math.tan(half)
        for t in np.linspace(0, 1, n + 1):                      # quadratic curve between the tangent points
            out.append((1 - t) ** 2 * (b + u * d) + 2 * t * (1 - t) * b + t ** 2 * (b + w * d))
    return np.array(out)


def turned(V, p, axis, deg):
    """Rotate points about the axis through p by the right-hand rule of the frame (aft, right, up)."""
    a = np.asarray(axis, float) / np.linalg.norm(axis)
    V = np.asarray(V, float) - p
    c, s = math.cos(deg * D2R), math.sin(deg * D2R)
    return V * c + np.cross(a, V) * s + np.outer(V @ a, a) * (1 - c) + p


def bolt_ring(c, axis, r, n, size, h=.006, mat='strut', up=(0, 0, 1)):
    """Ring of hexagonal bolt heads on a face."""
    ax = np.asarray(axis, float) / np.linalg.norm(axis)
    u = np.asarray(up, float) - ax * np.dot(up, ax)
    u /= np.linalg.norm(u)
    v = np.cross(ax, u)
    out = MD()
    for k in range(n):
        p = np.asarray(c, float) + r * (math.cos(2 * math.pi * k / n) * u + math.sin(2 * math.pi * k / n) * v)
        out.add(cylinder(p, p + ax * h, size, n=6), mat)
    return out
