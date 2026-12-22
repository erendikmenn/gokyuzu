"""Door, window and windshield outlines of the UH-60M (design frame G), shared by the geometry build (openings.py cuts
them) and the texture script (texgen.py draws gaskets, rivet rows and stencils around them). Plain numpy: no bpy."""
import math
import numpy as np


def rounded_poly(pts, r, segs=5):
    """Fillet every corner of a closed 2D polygon with radius r (or a list of radii)."""
    pts = [np.asarray(p, float) for p in pts]
    n = len(pts)
    rs = r if isinstance(r, (list, tuple)) else [r] * n
    out = []
    for i in range(n):
        P, A, B = pts[i], pts[i - 1], pts[(i + 1) % n]
        d1 = (A - P) / np.linalg.norm(A - P)
        d2 = (B - P) / np.linalg.norm(B - P)
        cosang = float(np.clip(np.dot(d1, d2), -1, 1))
        ang = math.acos(cosang)
        if rs[i] <= 0 or ang > math.radians(178):
            out.append(P)
            continue
        t = rs[i] / math.tan(ang / 2)
        t = min(t, 0.45 * np.linalg.norm(A - P), 0.45 * np.linalg.norm(B - P))
        rr = t * math.tan(ang / 2)
        p1, p2 = P + d1 * t, P + d2 * t
        bis = (d1 + d2) / np.linalg.norm(d1 + d2)
        c = P + bis * (rr / math.sin(ang / 2))
        a1 = math.atan2(*(p1 - c)[::-1])
        a2 = math.atan2(*(p2 - c)[::-1])
        da = (a2 - a1 + math.pi) % (2 * math.pi) - math.pi
        for k in range(segs + 1):
            a = a1 + da * k / segs
            out.append(c + rr * np.array([math.cos(a), math.sin(a)]))
    return out


def through(pts, n):
    """Smooth open curve through the points (Catmull-Rom), n steps between two of them."""
    P = [np.asarray(p, float) for p in pts]
    P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    out = []
    for a, b, c, d in zip(P, P[1:], P[2:], P[3:]):
        out += [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for t in np.arange(n) / n]
    return [tuple(p) for p in out + [P[-2]]]


def grow(poly, d):
    """Offset a closed convex-ish polygon outward by d (metres)."""
    P = np.asarray(poly, float)
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    s = 1.0 if area > 0 else -1.0
    keep = np.linalg.norm(P - np.roll(P, 1, 0), axis=1) > 1e-6
    P = P[keep]
    e = np.roll(P, -1, 0) - P
    e /= np.linalg.norm(e, axis=1, keepdims=True)
    n = np.stack([e[:, 1], -e[:, 0]], 1) * s
    m = n + np.roll(n, 1, 0)
    m /= np.linalg.norm(m, axis=1, keepdims=True)
    k = 1.0 / np.clip(np.sum(m * n, 1), 0.5, 1.0)
    return [tuple(q) for q in P + m * (d * k)[:, None]]


# ---------------------------------------------------------------------------------------------- outlines, (y, z)
# crew door: hinged at the front, its upper front corner cut along the windscreen's A pillar
CREW_DOOR = rounded_poly([(3.545, 0.92), (2.56, 0.92), (2.56, 2.025), (2.868, 2.025), (3.485, 1.410), (3.575, 1.25)], [0.10, 0.10, 0.08, 0.10, 0.10, 0.10])
CREW_WIN = rounded_poly([(3.385, 1.385), (2.64, 1.385), (2.64, 1.955), (2.865, 1.955), (3.375, 1.455)], [0.05, 0.09, 0.09, 0.10, 0.06])
# gunner's station: two tall panes with round ends, side by side, aft of the crew door (UH-60M photographs)
GUNNER_WIN = rounded_poly([(1.965, 1.215), (1.705, 1.215), (1.705, 1.925), (1.965, 1.925)], 0.125, 8)
GUNNER_WIN_B = rounded_poly([(1.595, 1.215), (1.335, 1.215), (1.335, 1.925), (1.595, 1.925)], 0.125, 8)
# sliding cabin door with two equal windows; the opening behind it is a little smaller
CABIN_DOOR = rounded_poly([(0.86, 0.58), (-0.90, 0.58), (-0.90, 1.985), (0.86, 1.985)], 0.05)
CABIN_OPEN = rounded_poly([(0.79, 0.62), (-0.83, 0.62), (-0.83, 1.93), (0.79, 1.93)], 0.05)
CABIN_WIN_A = rounded_poly([(0.755, 1.235), (0.105, 1.235), (0.105, 1.895), (0.755, 1.895)], 0.10, 7)
CABIN_WIN_B = rounded_poly([(-0.105, 1.235), (-0.755, 1.235), (-0.755, 1.895), (-0.105, 1.895)], 0.10, 7)
CHIN_WIN = through([(4.045, 1.275), (4.150, 1.215), (4.235, 1.125), (4.280, 1.010), (4.272, 0.890), (4.205, 0.775), (4.080, 0.690), (3.900, 0.642), (3.745, 0.632)], 4) + rounded_poly([(3.745, 0.632), (3.690, 0.632), (3.655, 1.300), (3.72, 1.297)], [0, 0.05, 0.04, 0], 4)[1:]
SIDE_WINDOWS = (CREW_WIN, GUNNER_WIN, GUNNER_WIN_B, CABIN_WIN_A, CABIN_WIN_B, CHIN_WIN)

# ---------------------------------------------------------------------------------------------- outlines, front view (x, z)
# windscreen: the centre pane's plane through (y, z) = WS_P with normal (0, WS_NY, WS_NZ); each side pane turns outboard
# from the shared post line |x| = WS_X (WS_NX more per metre)
WS_P = (3.80, 1.591)
WS_NX, WS_NY, WS_NZ = 0.22, 0.464, 0.55
WS_X = 0.21


def windscreen_y(x, z):
    """Station of the windscreen planes at (x, z): the front view (x, z) projected on to the panes."""
    ax = np.abs(x)
    return WS_P[0] - (WS_NZ * (z - WS_P[1]) + WS_NX * np.maximum(0.0, ax - WS_X)) / WS_NY


# windscreen panes (right side pane, centre pane): cut along the normals of their own planes (hull.windscreen_y)
WS_PANE = rounded_poly([(0.243, 1.497), (0.42, 1.512), (0.60, 1.508), (0.74, 1.480), (0.866, 1.448), (0.873, 1.60), (0.870, 1.80), (0.848, 1.93), (0.803, 2.012), (0.243, 2.008)],
                       [0.02, 0.0, 0.10, 0.10, 0.04, 0.0, 0.10, 0.10, 0.03, 0.02])
WS_CENTER = rounded_poly([(-0.177, 1.497), (0.177, 1.497), (0.177, 2.008), (-0.177, 2.008)], 0.02)

# ---------------------------------------------------------------------------------------------- outlines, from above (x, y)
# eyebrow window over each side pane, in the roll of the roof
BROW_WIN = rounded_poly([(0.29, 3.105), (0.29, 2.66), (0.74, 2.60), (0.93, 2.68), (0.90, 2.80), (0.78, 2.905), (0.56, 3.005)],
                        [0.03, 0.05, 0.08, 0.05, 0.06, 0.08, 0.10])
