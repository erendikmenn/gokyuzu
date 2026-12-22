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
CREW_DOOR = rounded_poly([(3.55, 0.92), (2.56, 0.92), (2.56, 2.06), (2.86, 2.08), (3.52, 1.72), (3.61, 1.28)], 0.07)
CREW_WIN = rounded_poly([(3.45, 1.27), (2.63, 1.27), (2.63, 1.99), (2.88, 2.01), (3.44, 1.68), (3.52, 1.44)], 0.07)
# gunner's station: two tall narrow panes side by side between the crew door and the cabin door (UH-60M photos)
GUNNER_WIN = rounded_poly([(2.36, 1.25), (2.105, 1.25), (2.105, 1.93), (2.36, 1.93)], 0.07)
GUNNER_WIN_B = rounded_poly([(2.065, 1.25), (1.81, 1.25), (1.81, 1.93), (2.065, 1.93)], 0.07)
CABIN_DOOR = rounded_poly([(1.40, 0.58), (-0.86, 0.58), (-0.86, 1.975), (1.40, 1.975)], 0.06)
CABIN_OPEN = rounded_poly([(1.32, 0.62), (-0.78, 0.62), (-0.78, 1.93), (1.32, 1.93)], 0.05)
CABIN_WIN_A = rounded_poly([(1.26, 1.30), (0.16, 1.30), (0.16, 1.86), (1.26, 1.86)], 0.09)
CABIN_WIN_B = rounded_poly([(-0.04, 1.30), (-0.74, 1.30), (-0.74, 1.86), (-0.04, 1.86)], 0.09)
CHIN_WIN = rounded_poly([(4.30, 0.96), (4.08, 0.70), (3.66, 0.66), (3.62, 1.14), (4.10, 1.20)], [0.12, 0.14, 0.08, 0.08, 0.14])
SIDE_WINDOWS = (CREW_WIN, GUNNER_WIN, GUNNER_WIN_B, CABIN_WIN_A, CABIN_WIN_B, CHIN_WIN)
