"""Cockpit trim of the UH-60M (G frame): inner covers of the windscreen posts, A pillars and header with their bolts, defog
hoses, grab handles, sun visors, wiring, utility lights, side sills with lightening holes, the linings of the crew doors
(they move with the doors), roof frames.

A: accumulator of the fixed parts, D: {side: accumulator of that side's crew door lining} (interior.Moving)."""
import math
import numpy as np
from mathutils import Vector
from lib import prim_cylinder, prim_tube, prim_rbox, prim_torus, loft_rings
import hull
import outlines as OL
import cplib

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def ws(x, z, t):
    """Point t metres inside the pane at its front-view position."""
    from openings import ws_point
    return Vector(ws_point(x, z, 0 if abs(x) < hull.WS_X - 1e-6 else math.copysign(1, x), -t))


def strip(pts, normals, width, depth, r=0.006, closed=False):
    """Channel of rounded section along pts: width across, depth along the normal (into the cockpit)."""
    pts = [Vector(p) for p in pts]
    rings = []
    for k, p in enumerate(pts):
        d = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        n = Vector(normals[k])
        n = (n - d * n.dot(d)).normalized()
        s = d.cross(n)
        w, h = width / 2, depth
        ring = [(-w, 0), (-w, h - r), (-w + r, h), (w - r, h), (w, h - r), (w, 0)]
        rings.append(np.array([tuple(p + s * a + n * b) for a, b in ring]))
    return loft_rings(rings, cap_start='ngon', cap_end='ngon')


def hose(path, r=0.020, pitch=0.015, n=9):
    """Corrugated defog hose along a polyline."""
    P = np.array([tuple(p) for p in path], float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    m = max(6, int(s[-1] / pitch) * 2)
    t = np.linspace(0, s[-1], m)
    # rounded corners: smooth the resampled line
    Q = np.stack([np.interp(t, s, P[:, k]) for k in range(3)], 1)
    ker = np.ones(9) / 9
    Q = np.stack([np.convolve(np.pad(Q[:, k], 4, mode='edge'), ker, 'valid') for k in range(3)], 1)
    return prim_tube([tuple(q) for q in Q], [r if k % 2 else r * 0.80 for k in range(m)], n=n)


def bolts(A, pts, normals, r=0.0055, h=0.004, key='int_metal'):
    for p, n in zip(pts, normals):
        n = Vector(n).normalized()
        R = n.cross(Z) if abs(n.z) < 0.9 else n.cross(Y)
        R.normalize()
        A.add(key, cplib.place(prim_cylinder(r, r * 0.8, h, n=6, center=(0, 0, h / 2)), cplib.frame(p, R, n.cross(R), n)))


def handle(A, a, b, n, out=0.045, r=0.010, key='int_black'):
    a, b, n = Vector(a), Vector(b), Vector(n).normalized()
    d = (b - a).normalized()
    A.add(key, prim_tube([a, a + n * out * 0.8 + d * 0.004, a + n * out + d * 0.020, b + n * out - d * 0.020, b + n * out * 0.8 - d * 0.004, b], r, n=8))
    for p in (a, b):
        A.add(key, prim_cylinder(r * 1.9, r * 1.6, 0.010, n=10, axis='X', center=tuple(p + n * 0.004)))


def lerp_line(pts, n):
    P = np.array([tuple(p) for p in pts], float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n)
    return [Vector([np.interp(v, s, P[:, k]) for k in range(3)]) for v in t]


def windscreen_trim(A):
    inside = Vector((0, -hull.WS_NY, -hull.WS_NZ)).normalized()
    # posts beside the centre pane: cover strip with a bolt row, the defog hose along it, a loom behind
    for s in (-1, 1):
        x = s * (hull.WS_X + 0.001)
        line = [ws(x, z, 0.034) for z in np.linspace(1.500, 2.030, 7)]
        A.add('int_structure', strip(line, [inside] * 7, 0.060, 0.026))
        q = lerp_line(line, 9)
        bolts(A, [p + inside * 0.025 + X * (s * 0.020) for p in q], [inside] * 9)
        hx = x + s * 0.045
        path = [Vector((hx, 3.70, 1.565)), ws(hx, 1.585, 0.075), ws(hx, 1.80, 0.070), ws(hx, 1.955, 0.072), ws(hx - s * 0.02, 2.005, 0.110), Vector((s * 0.215, 2.86, 2.02))]
        A.add('int_rubber', hose(path))
        for z in (1.68, 1.88):                                             # clamps
            A.add('int_metal', prim_torus(0.0215, 0.0025, n=12, m=4, axis='Y', center=tuple(ws(hx, z, 0.071))))
        wire = [ws(x - s * 0.034, z, 0.050) for z in (1.52, 1.66, 1.82, 1.96, 2.02)]
        A.add('int_black', prim_tube(wire, 0.006, n=6))
    # one cover strip up an A pillar, across the header and down the other pillar
    def nrm(s):
        return Vector((-s * 0.72, -0.55, -0.42)).normalized()
    pil = [(0.890, 1.500), (0.898, 1.60), (0.896, 1.74), (0.892, 1.87), (0.878, 1.945), (0.845, 1.995), (0.79, 2.025)]
    top = [(x, 2.035) for x in np.linspace(0.68, -0.68, 11)]
    way = [(1, a, b, nrm(1)) for a, b in pil] + [(1, a, b, inside) for a, b in top] + [(-1, -a, b, nrm(-1)) for a, b in pil[::-1]]
    line, ns = [ws(a, b, 0.036) for _, a, b, _ in way], [n for *_, n in way]
    for k in (5, 6, len(way) - 7, len(way) - 6):                            # the strip turns over the corner
        ns[k] = (ns[k] * (0.6 if k in (5, len(way) - 6) else 0.3) + inside * (0.4 if k in (5, len(way) - 6) else 0.7)).normalized()
    A.add('int_structure', strip(line, ns, 0.056, 0.022))
    q, qn = lerp_line(line, 57), lerp_line(ns, 57)
    for k, p in enumerate(q):                                               # nearest normal: the polylines differ in length
        near = min(range(len(line)), key=lambda j: (line[j] - p).length)
        qn[k] = ns[near]
    bolts(A, [p + n * 0.021 for p, n in zip(q, qn)], qn)
    # sun visors folded up under the roof edge, on their rail
    for s in (-1, 1):
        a, b = ws(s * 0.33, 2.030, 0.078), ws(s * 0.69, 2.030, 0.078)
        A.add('int_metal', prim_tube([a, b], 0.006, n=7))
        c = (a + b) / 2 + Vector((0, -0.055, -0.004))
        A.add('int_visor', prim_rbox((0.36, 0.115, 0.005), tuple(c), r=0.0024, n=1, axes=(X, Vector((0, 0.985, 0.17)), Vector((0, -0.17, 0.985)))))
        for o in (-0.155, 0.155):
            A.add('int_black', prim_rbox((0.026, 0.030, 0.034), tuple((a + b) / 2 + X * o), r=0.004, n=1))
    # grab handles on the A pillars
    for s in (-1, 1):
        n = nrm(s)
        g = lerp_line([ws(s * a, b, 0.036) for a, b in pil[:5]], 21)
        handle(A, g[9] + n * 0.020, g[15] + n * 0.020, n, out=0.048)


def sills(A):
    """Side sill of the windscreen: the dark curved rail with its row of lightening holes."""
    for s in (-1, 1):
        pts, nrm = [], []
        for y, z in ((3.70, 1.375), (3.58, 1.345), (3.44, 1.300), (3.30, 1.245)):
            x = hull.fuse_halfwidth_at(y, z) - 0.040
            pts.append(Vector((s * x, y, z)))
            nrm.append(Vector((-s, -0.10, 0.20)))
        A.add('int_structure', strip(pts, nrm, 0.066, 0.020))
        for p in lerp_line(pts, 9)[1:-1]:
            n = Vector((-s, -0.10, 0.20)).normalized()
            F = cplib.frame(p + n * 0.0195, Y, n.cross(Y), n)
            A.add('int_metal', cplib.place(prim_torus(0.0150, 0.0022, n=14, m=4), F))
            A.add('int_hole', cplib.place(prim_cylinder(0.0145, 0.0145, 0.002, n=14), F))


def door_lining(D, s):
    """Inner trim of a crew door: bolted window frame, kick panel with ribs, map pocket, release handles."""
    def at(y, z, o):
        return Vector((s * (hull.fuse_halfwidth_at(y, z) - 0.034 - o), y, z))
    n = Vector((-s, 0, 0))
    W = [(3.340, 1.350), (2.98, 1.350), (2.625, 1.350), (2.605, 1.60), (2.605, 1.97), (2.70, 1.985), (2.865, 1.985), (3.10, 1.752), (3.34, 1.516)]
    line = lerp_line([at(y, z, 0.0) for y, z in W], 25)
    D.add('int_structure', strip(line, [n] * 25, 0.042, 0.013, r=0.004))
    bolts(D, [p + n * 0.012 for p in line[1:-1]], [n] * 23, r=0.0048, h=0.003)
    # kick panel under the window: a shallow pressed sheet with three beads
    rows = []
    for z in np.linspace(0.965, 1.315, 6):
        rows.append(np.array([tuple(at(y, z, 0.014 + (0.006 if 0.98 < z < 1.30 else 0))) for y in np.linspace(3.43, 2.63, 9)]))
    v, f = loft_rings(rows, closed=False)
    D.add('int_doorpanel', (v, f if s > 0 else [q[::-1] for q in f]), keep=True)
    for z in (1.03, 1.105, 1.18):
        D.add('int_structure', strip([at(y, z, 0.018) for y in (3.36, 3.0, 2.70)], [n] * 3, 0.016, 0.006, r=0.003))
    bolts(D, [at(y, z, 0.016) for y in np.linspace(3.41, 2.65, 9) for z in (0.975, 1.305)], [n] * 18, r=0.0045, h=0.003)
    # map pocket (canvas) with charts, arm rest, door handle, yellow-black jettison handle
    c = at(2.86, 1.06, 0.045)
    D.add('int_kit', prim_rbox((0.050, 0.34, 0.17), tuple(c), r=0.016, n=2))
    D.add('int_paper', prim_rbox((0.020, 0.29, 0.17), tuple(c + Vector((0, 0.01, 0.035))), r=0.003, n=1))
    D.add('int_cushion', prim_rbox((0.055, 0.30, 0.040), tuple(at(2.82, 1.275, 0.044)), r=0.016, n=2))
    a = at(3.16, 1.235, 0.020)
    handle(D, a, at(3.32, 1.235, 0.020), n, out=0.040, r=0.009, key='int_metal')
    j = at(3.20, 1.415, 0.012)
    D.add('int_black', prim_rbox((0.020, 0.150, 0.046), tuple(j), r=0.006, n=1))
    D.add('int_yellow', prim_rbox((0.022, 0.105, 0.020), tuple(j + n * 0.024), r=0.007, n=2))
    for o in (-0.030, 0.0, 0.030):
        D.add('int_black', prim_rbox((0.0235, 0.012, 0.0215), tuple(j + n * 0.024 + Y * o), r=0.005, n=1))


def roof_frames(A):
    """Frames across the roof and down the sides, behind the crew doors and over the seats."""
    for y in (2.545,):
        x, z, _ = hull.outline(y)
        k0 = int(np.argmax(x))
        i = np.unique(np.linspace(int(k0 * 0.60), len(x) - 1, 19).astype(int))
        half = [(x[k], z[k]) for k in i if z[k] > 1.0]
        path = [Vector((a, y, b)) for a, b in half[:-1]] + [Vector((-a, y, b)) for a, b in half[::-1]]
        c = Vector((0, y, 1.45))
        nrm = [(c - p).normalized() for p in path]
        line = [p + m * 0.038 for p, m in zip(path, nrm)]
        A.add('int_structure', strip(line, nrm, 0.060, 0.030))
        q = lerp_line(line, 45)
        bolts(A, [p + (c - p).normalized() * 0.029 for p in q], [(c - p) for p in q])


def overhead_extras(A):
    """What hangs around the upper console: utility lights on coiled cords, looms, hoses into the roof."""
    for s in (-1, 1):
        x = s * 0.225
        A.add('int_black', prim_rbox((0.040, 0.075, 0.050), (x, 2.985, 2.010), r=0.010, n=2))
        A.add('int_black', cplib.place(prim_cylinder(0.019, 0.023, 0.050, n=14), cplib.frame(Vector((x, 3.025, 1.985)), X, Vector((0, -0.6, 0.8)), Vector((0, 0.8, 0.6)))))
        A.add('int_lens', cplib.place(prim_cylinder(0.016, 0.016, 0.004, n=12), cplib.frame(Vector((x, 3.0475, 2.0015)), X, Vector((0, -0.6, 0.8)), Vector((0, 0.8, 0.6)))))
        pts = [Vector((x, 2.955, 2.015))]
        for k in range(54):                                                # coiled cord
            a = k * 1.05
            t = k / 53
            pts.append(Vector((x + s * 0.012 + 0.011 * math.cos(a), 2.94 - 0.22 * t, 1.985 - 0.055 * math.sin(math.pi * t) + 0.011 * math.sin(a) + 0.03 * t)))
        A.add('int_black', prim_tube(pts, 0.0032, n=4))
        for o in (0.0, 0.016, 0.029):                                      # loom along the roof beside the console
            A.add('int_black', prim_tube([Vector((s * (0.262 + o), 3.02, 2.045 - o * 0.2)), Vector((s * (0.262 + o), 2.60, 2.085 - o * 0.2)), Vector((s * (0.262 + o), 2.40, 2.095 - o * 0.2))], 0.0065, n=6))
        for y in (2.95, 2.75, 2.55):
            A.add('int_metal', prim_rbox((0.056, 0.010, 0.020), (s * 0.276, y, 2.058 + (3.0 - y) * 0.06), r=0.004, n=1))


def build(A, D):
    windscreen_trim(A)
    sills(A)
    roof_frames(A)
    overhead_extras(A)
    for s in (-1, 1):
        door_lining(D[s], s)
