"""Cockpit trim of the UH-60M (G frame): framed windscreen posts, A pillars and header with seals and fasteners, defog hoses,
the roof lining with the rolled frames of the two roof windows, grab handles, sun visors, wiring, utility lights, side sills
with lightening holes, the linings of the crew doors (they move with the doors), roof frames.

A: accumulator of the fixed parts, D: {side: accumulator of that side's crew door lining} (interior.Moving)."""
import math
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from lib import prim_cylinder, prim_tube, prim_rbox, prim_torus, loft_rings
import hull
import outlines as OL
import cplib

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def ws(x, z, t):
    """Point t metres inside the pane at its front-view position."""
    from openings import ws_point
    return Vector(ws_point(x, z, 0 if abs(x) < hull.WS_X - 1e-6 else math.copysign(1, x), -t))


def sweep(pts, normals, section, closed=False):
    """Closed section [(across, inward)] swept along pts; `normals`: into the cockpit."""
    pts = [Vector(p) for p in pts]
    m, rings = len(pts), []
    for k, p in enumerate(pts):
        d = (pts[(k + 1) % m] - pts[k - 1]) if closed else (pts[min(k + 1, m - 1)] - pts[max(k - 1, 0)])
        d.normalize()
        n = Vector(normals[k])
        n = (n - d * n.dot(d)).normalized()
        s = d.cross(n)
        rings.append(np.array([tuple(p + s * a + n * b) for a, b in section]))
    if closed:
        rings.append(rings[0])
        return loft_rings(rings)
    return loft_rings(rings, cap_start='ngon', cap_end='ngon')


def strip(pts, normals, width, depth, r=0.006):
    """Channel of rounded section along pts: width across, depth along the normal (into the cockpit)."""
    w, h = width / 2, depth
    return sweep(pts, normals, [(-w, 0), (-w, h - r), (-w + r, h), (w - r, h), (w, h - r), (w, 0)])


def frame(A, pts, normals, width, depth, pitch=0.075, rows=(1,), closed=False, r=0.0036):
    """Built-up frame along pts: rubber seals on both sides, a flange with fasteners, a raised rib with bright worn rims."""
    w = width / 2
    A.add('int_seal', sweep(pts, normals, [(-w - 0.006, 0), (-w - 0.006, 0.006), (-w - 0.002, 0.010), (w + 0.002, 0.010), (w + 0.006, 0.006), (w + 0.006, 0)], closed))
    f = depth * 0.55
    A.add('int_structure', sweep(pts, normals, [(-w, 0.004), (-w, f), (w, f), (w, 0.004)], closed))
    c = w * 0.42
    A.add('int_trim', sweep(pts, normals, [(-c, f - 0.002), (-c * 0.8, depth), (c * 0.8, depth), (c, f - 0.002)], closed))
    P = [Vector(p) for p in pts] + ([Vector(pts[0])] if closed else [])
    N = [Vector(n) for n in normals] + ([Vector(normals[0])] if closed else [])
    n = max(3, int(sum((b - a).length for a, b in zip(P, P[1:])) / pitch))
    q = lerp_line(P, n)
    s_ = np.concatenate([[0], np.cumsum([(b - a).length for a, b in zip(P, P[1:])])])
    qn, d = [], []
    for k, t in enumerate(np.linspace(0, s_[-1], n)):
        j = min(int(np.searchsorted(s_, t, 'right')) - 1, len(P) - 2)
        dd = (P[j + 1] - P[j]).normalized()
        m = N[j].lerp(N[j + 1], (t - s_[j]) / (s_[j + 1] - s_[j]))
        qn.append((m - dd * m.dot(dd)).normalized())
        d.append(dd)
    for side in rows:
        o = side * (w + c) / 2
        at = [p + m * (f + 0.0004) + dd.cross(m) * o for p, m, dd in zip(q, qn, d)]
        fasteners(A, (at if closed else at[1:-1]), (qn if closed else qn[1:-1]), r)


def fasteners(A, pts, normals, r=0.0036, key='int_bolt'):
    """Flush pan heads in their countersinks: small, dull, many."""
    for p, n in zip(pts, normals):
        n = Vector(n).normalized()
        R = n.cross(Z) if abs(n.z) < 0.9 else n.cross(Y)
        F = cplib.frame(p, R.normalized(), n.cross(R).normalized(), n)
        A.add('int_socket', cplib.place(([(r * 1.38 * math.cos(k * math.pi / 3), r * 1.38 * math.sin(k * math.pi / 3), 0.0004) for k in range(6)], [tuple(range(6))]), F), keep=True)
        A.add(key, cplib.place(cplib.pan_head(r, r * 0.5), F))


def hose(A, path, r=0.0145, pitch=0.0130, n=8):
    """Corrugated defog hose along a polyline: pointed ribs, dark grooves between them, a cuff at each end."""
    P = np.array([tuple(p) for p in path], float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    fine = np.linspace(0, s[-1], 121)
    Q = np.stack([np.interp(fine, s, P[:, k]) for k in range(3)], 1)       # rounded corners: smooth the resampled line
    ker = np.ones(17) / 17
    Q = np.stack([np.convolve(np.pad(Q[:, k], 8, mode='edge'), ker, 'valid') for k in range(3)], 1)
    Q[0], Q[-1] = P[0], P[-1]
    m = int(s[-1] / pitch)
    t = np.array([(k + o) * s[-1] / m for k in range(m) for o in (0, 0.30, 0.60)])
    v, f = prim_tube([tuple(np.interp(x, fine, Q[:, k]) for k in range(3)) for x in t], [r * (1 if k % 3 == 1 else 0.80) for k in range(len(t))], n=n, cap=False)
    for key, bands in (('int_hose', (0, 1)), ('int_black', (2,))):
        A.add(key, (v, [q for k, q in enumerate(f) if (k // n) % 3 in bands]), keep=True)
    for a, b in ((Q[0], Q[5]), (Q[-1], Q[-6])):
        A.add('int_black', prim_tube([tuple(a), tuple(b)], r * 1.12, n=14))
        a, b = Vector(a), Vector(b)
        A.add('int_metal', prim_tube([tuple(a.lerp(b, 0.62)), tuple(a.lerp(b, 0.86))], r * 1.20, n=14))


def handle(A, a, b, n, out=0.045, r=0.010, key='int_black'):
    a, b, n = Vector(a), Vector(b), Vector(n).normalized()
    d = (b - a).normalized()
    A.add(key, prim_tube([a, a + n * out * 0.8 + d * 0.004, a + n * out + d * 0.020, b + n * out - d * 0.020, b + n * out * 0.8 - d * 0.004, b], r, n=9))
    for p in (a, b):
        R = n.cross(Z).normalized()
        F = cplib.frame(p, R, n.cross(R), n)
        A.add('int_part', cplib.place(prim_rbox((0.040, 0.030, 0.008), (0, 0, 0.003), r=0.003, n=1), F))
        fasteners(A, [p + R * o + n * 0.007 for o in (-0.015, 0.015)], [n, n], 0.003)


def lerp_line(pts, n):
    P = np.array([tuple(p) for p in pts], float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n)
    return [Vector([np.interp(v, s, P[:, k]) for k in range(3)]) for v in t]


def windscreen_trim(A):
    inside = Vector((0, -hull.WS_NY, -hull.WS_NZ)).normalized()
    # posts beside the centre pane, the defog hose along each, a loom behind
    for s in (-1, 1):
        x = s * (hull.WS_X + 0.001)
        line = [ws(x, z, 0.032) for z in np.linspace(1.500, 2.020, 7)]
        frame(A, line, [inside] * 7, 0.046, 0.026, rows=(-1, 1), pitch=0.085)
        hx = x + s * 0.037
        path = [Vector((hx, 3.70, 1.575)), ws(hx, 1.585, 0.060), ws(hx, 1.80, 0.056), ws(hx, 1.955, 0.058), ws(hx - s * 0.02, 2.000, 0.092), Vector((s * 0.190, 3.150, lining_z(0.190, 3.150) - 0.034)),
                Vector((s * 0.192, 3.110, lining_z(0.192, 3.110) - 0.022)), Vector((s * 0.194, 3.092, lining_z(0.194, 3.092) + 0.012))]
        hose(A, path)
        p = Vector((s * 0.1935, 3.096, lining_z(0.1935, 3.096)))            # its flange in the lining
        F = cplib.frame(p, X, -Y, -Z)
        A.add('int_part', cplib.place(cplib.lathe_z([(0.034, -0.004), (0.034, 0.004), (0.031, 0.007), (0.018, 0.008), (0.018, 0.002)], 24), F))
        fasteners(A, [p + Vector((0.0255 * math.cos(q), 0.0255 * math.sin(q), -0.0076)) for q in (0.8, 2.37, 3.94, 5.51)], [-Z] * 4, 0.003)
        for z in (1.62, 1.75, 1.88):                                       # clamps
            c = ws(hx, z, 0.057)
            A.add('int_metal', prim_torus(0.0152, 0.0016, n=12, m=4, axis='Y', center=tuple(c)))
            A.add('int_black', prim_rbox((0.022, 0.010, 0.012), tuple(c - X * (s * 0.018)), r=0.002, n=1))
        for o in (0.030, 0.040):
            A.add('int_black', prim_tube([ws(x - s * o, z, 0.044) for z in (1.52, 1.66, 1.82, 1.96, 2.02)], 0.0042, n=6))

    # one frame up an A pillar, across the header and down the other pillar
    def nrm(s):
        return Vector((-s * 0.72, -0.55, -0.42)).normalized()
    pil = [(0.890, 1.500), (0.898, 1.60), (0.896, 1.74), (0.892, 1.87), (0.878, 1.945), (0.845, 1.995), (0.79, 2.025)]
    top = [(x, 2.035) for x in np.linspace(0.68, -0.68, 11)]
    way = [(1, a, b, nrm(1)) for a, b in pil] + [(1, a, b, inside) for a, b in top] + [(-1, -a, b, nrm(-1)) for a, b in pil[::-1]]
    line, ns = [ws(a, b, 0.034) for _, a, b, _ in way], [n for *_, n in way]
    for k in (5, 6, len(way) - 7, len(way) - 6):                            # it turns over the corner
        ns[k] = (ns[k] * (0.6 if k in (5, len(way) - 6) else 0.3) + inside * (0.4 if k in (5, len(way) - 6) else 0.7)).normalized()
    m = 31
    P = lerp_line(line, m)
    s_ = np.concatenate([[0], np.cumsum([(b - a).length for a, b in zip(line, line[1:])])])
    N = [Vector([np.interp(t, s_, [n[c] for n in ns]) for c in range(3)]).normalized() for t in np.linspace(0, s_[-1], m)]
    frame(A, P, N, 0.042, 0.024, rows=(-1, 1), pitch=0.070)
    from openings import ws_point
    for s, poly in ((0, OL.WS_CENTER), (1, OL.WS_PANE), (-1, mirror(OL.WS_PANE))):
        reveal(A, poly, lambda a, b, d, s=s: ws_point(a, b, s, -d))
    # sun visors folded up under the roof edge, on their rail
    for s in (-1, 1):
        a, b = ws(s * 0.35, 2.030, 0.074), ws(s * 0.69, 2.030, 0.074)
        A.add('int_rail', prim_tube([a, b], 0.0048, n=8))
        ax = (X, Vector((0, 0.985, 0.17)), Vector((0, -0.17, 0.985)))
        c = (a + b) / 2 + Vector((0, -0.050, 0.002))
        A.add('int_visor', prim_rbox((0.32, 0.095, 0.004), tuple(c), r=0.0019, n=1, axes=ax))
        A.add('int_part', prim_rbox((0.326, 0.008, 0.008), tuple(c - ax[1] * 0.048), r=0.003, n=1, axes=ax))
        for o in (-0.150, 0.150):
            A.add('int_black', prim_rbox((0.018, 0.022, 0.024), tuple((a + b) / 2 + X * o), r=0.004, n=2))
    for s in (-1, 1):                                                       # grab handles on the A pillars
        n = nrm(s)
        g = lerp_line([ws(s * a, b, 0.034) for a, b in pil[:5]], 21)
        handle(A, g[9] + n * 0.022, g[15] + n * 0.022, n, out=0.044, r=0.0085)


def subdivide(poly, step):
    out = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / step + 0.5))
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    return out


def reveal(A, outline, at, d0=0.008, d1=0.046, lip=0.016):
    """Rubber lining of a window opening: hides the painted edge of the skin. at(a, b, depth) -> point under the outer skin."""
    inner, outer = OL.grow(outline, -0.0035), OL.grow(outline, lip)
    if len(inner) != len(outer):
        raise RuntimeError('reveal: outline lost points')
    rings = [np.array([tuple(at(*p, d0)), tuple(at(*p, d1)), tuple(at(*q, d1))]) for p, q in zip(inner, outer)]
    A.add('int_seal', loft_rings(rings + [rings[0]]))


def mirror(poly):
    return [(-a, b) for a, b in poly][::-1]


ROOF_IN = 0.046          # the lining hangs this far below the outer skin
UL = 0.27                # utility lights: this far aft of the lever quadrant, beside the crew's helmets


# aft of the roof windows the closed bottom of the engine cowling reaches down through the roof (hull.build_doghouse, 1.98 m at
# the centre line): the lining passes below it
COWL = ((0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9), (1.98, 1.98, 1.985, 1.99, 2.0, 2.01, 2.03, 2.045, 2.12, 2.20))
BROW_AFT = 2.80          # the part of the roof windows aft of this looks at that cowling: closed


def lining_z(x, y):
    r = hull.roof_at(y, x) - ROOF_IN
    t = min(1.0, max(0.0, (2.90 - y) / 0.11))
    t = t * t * (3 - 2 * t)
    return r * (1 - t) + min(r, float(np.interp(abs(x), *COWL)) - 0.016) * t


def brow(side):
    """Outline of a roof window as the crew see it: cut off along BROW_AFT."""
    out = []
    W = [tuple(p) for p in OL.BROW_WIN]
    for a, b in zip(W, W[1:] + W[:1]):
        if a[1] >= BROW_AFT:
            out.append(a)
        if (a[1] >= BROW_AFT) != (b[1] >= BROW_AFT):
            t = (BROW_AFT - a[1]) / (b[1] - a[1])
            out.append((a[0] + (b[0] - a[0]) * t, BROW_AFT))
    out = [p for k, p in enumerate(out) if math.dist(p, out[k - 1]) > 0.004]
    return out if side > 0 else mirror(out)


def roof_edge(y, z=2.040):
    """Half width of the lining at a station: where the roof has come down to the top of the crew doors."""
    a, b = 0.3, 1.05
    for _ in range(24):
        m = (a + b) / 2
        a, b = (m, b) if hull.roof_at(y, m) - ROOF_IN > z else (a, m)
    return a


def pillar_panels(A):
    """Padded panels between the windscreen frame and the crew doors, down to the side sill."""
    pil = [(0.845, 1.995), (0.878, 1.945), (0.892, 1.87), (0.896, 1.74), (0.898, 1.60), (0.890, 1.50), (0.890, 1.43)]
    inner = [(float(hull.windscreen_y(a, b)) - 0.030, b) for a, b in pil]
    outer = [(2.868 + (2.025 - b) * 1.003 + 0.022, b) for _, b in pil]
    a, b = lerp_line([Vector((*p, 0)) for p in inner], 13), lerp_line([Vector((*p, 0)) for p in outer], 13)
    for s in (-1, 1):
        rows = []
        for p, q in zip(a, b):
            row = []
            for t in np.linspace(0, 1, 6):
                y, z = p.lerp(q, t)[:2]
                row.append((s * (hull.fuse_halfwidth_at(y, z) - 0.049 - 0.005 * math.sin(math.pi * t)), y, z))
            rows.append(np.array(row))
        v, f = loft_rings(rows, closed=False)
        c = np.array(v)
        i = f[0]
        n = np.cross(c[i[1]] - c[i[0]], c[i[2]] - c[i[0]])
        A.add('int_doorpanel', (v, f if n[0] * s < 0 else [q[::-1] for q in f]), keep=True)
        for k in range(1, 12, 2):
            for row in (0.10, 0.90):
                y, z = a[k].lerp(b[k], row)[:2]
                p = Vector((s * (hull.fuse_halfwidth_at(y, z) - 0.0505), y, z))
                fasteners(A, [p], [Vector((-s, -0.25, -0.15))], 0.0034)
        # the corner above: from the header frame and the head of the panel to the slanting edge of the lining
        aft = [Vector((s * (hull.fuse_halfwidth_at(y, 1.984) - 0.0525), y, 1.984)) for y in (2.945, 2.915, 2.880)]
        low = lerp_line([ws(s * u, w, 0.046) for u, w in ((0.285, 2.035), (0.66, 2.035), (0.79, 2.025), (0.842, 1.997))] + aft, 14)
        high = lerp_line([Vector((s * (roof_edge(y) - 0.016), y, lining_z(roof_edge(y) - 0.016, y) - 0.0055)) for y in np.linspace(3.225, 2.850, 14)], 14)
        way = Vector((-s * 0.6, -0.2, -0.75)).normalized()
        rows = [np.array([tuple(p.lerp(q, t) + way * (0.007 * math.sin(math.pi * t))) for p, q in zip(low, high)]) for t in np.linspace(0, 1, 6)]
        v, f = loft_rings(rows, closed=False)
        c = np.array(v)
        n = Vector(np.cross(c[f[0][1]] - c[f[0][0]], c[f[0][2]] - c[f[0][0]]))
        A.add('int_doorpanel', (v, f if n.dot(way) > 0 else [q[::-1] for q in f]), keep=True)
        A.add('int_seal', prim_tube([p + way * 0.002 for p in low[11:]], 0.0062, n=6))
        A.add('int_seal', prim_tube([p + way * 0.001 for p in high], 0.0055, n=6))
        fasteners(A, [Vector(rows[j][k]) + way * 0.0008 for j, k in ((4, 5), (4, 7), (4, 9), (4, 11), (1, 11))], [way] * 5, 0.0034)
        flap = [np.array([(s * (hull.fuse_halfwidth_at(p.x + o, p.y) - d), p.x + o, p.y) for o, d in ((0.006, 0.0500), (0.001, 0.0545), (-0.016, 0.0530), (-0.034, 0.0440))]) for p in b]
        v, f = loft_rings(flap, closed=False)                                # broad rubber lip toward the door
        c = np.array(v)
        n = np.cross(c[f[0][1]] - c[f[0][0]], c[f[0][2]] - c[f[0][0]])
        A.add('int_seal', (v, f if n[0] * s < 0 else [q[::-1] for q in f]), keep=True)
        tube = [Vector((s * (hull.fuse_halfwidth_at(p.x, p.y) - 0.060), p.x, p.y)) for p in [i.lerp(j, 0.52) for i, j in zip(a, b)]]
        tube.insert(0, tube[0] + (tube[0] - tube[1]).normalized() * 0.022 - way * 0.012)       # up behind the corner
        A.add('int_rubber', prim_rbox((0.020, 0.040, 0.012), tuple(tube[1] + Vector((0, 0.005, 0.004))), r=0.004, n=1))
        for o in (0.0, 0.011):                                              # the loom that runs up the pillar
            A.add('int_black', prim_tube([p + Vector((0, o, o)) for p in tube], 0.0046, n=6))
        for k in (2, 5, 8, 11):
            A.add('int_rail', prim_rbox((0.012, 0.030, 0.012), tuple(tube[k] + Vector((0, 0.005, 0.005))), r=0.003, n=1))


def within(p, poly):
    c = False
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        if (y0 > p[1]) != (y1 > p[1]) and p[0] < (x1 - x0) * (p[1] - y0) / (y1 - y0) + x0:
            c = not c
    return c


def sheet(ring, holes, step):
    """Triangles of a flat outline with holes: (2D points, faces), counter-clockwise."""
    pts, loops = [], []
    for l in [ring] + holes:
        loops.append(list(range(len(pts), len(pts) + len(l))))
        pts += [Vector(p) for p in l]
    lo, hi = np.min(np.array(ring), 0), np.max(np.array(ring), 0)
    near = [OL.grow(ring, -0.02)] + [OL.grow(h, 0.02) for h in holes]
    pts += [Vector((a, b)) for a in np.arange(lo[0], hi[0], step) for b in np.arange(lo[1], hi[1], step)
            if within((a, b), near[0]) and not any(within((a, b), h) for h in near[1:])]
    v, _, faces, *_ = delaunay_2d_cdt(pts, [(a, b) for l in loops for a, b in zip(l, l[1:] + l[:1])], [], 0, 1e-5)
    out = []
    for f in faces:
        c = sum((v[i] for i in f), Vector((0, 0))) / len(f)
        if within(c, ring) and not any(within(c, h) for h in holes):
            out.append(tuple(f) if (v[f[1]] - v[f[0]]).cross(v[f[2]] - v[f[0]]) > 0 else tuple(f[::-1]))
    return v, out


def roof_lining(A):
    """Padded lining under the roof, cut out for the two roof windows, and the rolled frame of each window."""
    edge = [(x, float(hull.windscreen_y(x, 2.035) - 0.055)) for x in np.linspace(-0.74, 0.74, 15)]
    side = [(roof_edge(y), float(y)) for y in np.linspace(3.22, 2.34, 12)]
    ring = [p for p in edge if abs(p[0]) < side[0][0] - 0.02] + side + [(-x, y) for x, y in side[::-1]]
    holes = [subdivide(OL.grow(brow(1), 0.022), 0.08), subdivide(OL.grow(brow(-1), 0.022), 0.08)]
    v, faces = sheet(ring, holes, 0.08)
    A.add('int_headliner', ([(p.x, p.y, lining_z(p.x, p.y) - 0.0035 * abs(math.sin(p.x * 21) * math.sin(p.y * 21))) for p in v], [f[::-1] for f in faces]), keep=True)
    for s in (-1, 1):                                                       # rolled frames
        poly = subdivide(brow(s), 0.09)
        L = [Vector((*p, 0)) for p in poly]
        m = len(L)
        area = sum(a.x * b.y - b.x * a.y for a, b in zip(L, L[1:] + L[:1]))
        rings = []
        for k, p in enumerate(L):
            t = (L[(k + 1) % m] - L[k - 1]).normalized()
            o = Vector((t.y, -t.x, 0)) * (1 if area > 0 else -1)
            rng = []
            for a, d in ((-0.004, 0.006), (-0.005, 0.046), (0.000, 0.060), (0.007, 0.064), (0.026, 0.062), (0.036, 0.055), (0.038, 0.042), (0.012, 0.006)):
                q = p + o * a
                rng.append((q.x, q.y, (hull.roof_at(q.y, q.x) - d) if d < 0.03 else lining_z(q.x, q.y) + ROOF_IN - d))
            rings.append(np.array(rng))
        A.add('int_trim', loft_rings(rings + [rings[0]]))
        A.add('int_seal', loft_rings([np.array([(r[1][0], r[1][1], r[1][2] + 0.002), (r[1][0] - (r[4][0] - r[1][0]) * 0.22, r[1][1] - (r[4][1] - r[1][1]) * 0.22, r[1][2] + 0.012),
                                                (r[1][0], r[1][1], r[1][2] + 0.022)]) for r in rings + [rings[0]]]))
        at = lerp_line([Vector((r[4] + r[3]) / 2) - Z * 0.0004 for r in rings + rings[:1]], 27)[:-1]
        fasteners(A, at, [Vector((0, 0, -1))] * len(at), 0.0034)
        # release handle of the roof shade and its two catches
        c = Vector((s * 0.60, 2.585, lining_z(0.60, 2.585) - 0.014))
        A.add('int_black', prim_rbox((0.085, 0.020, 0.018), tuple(c), r=0.005, n=2))


def sills(A):
    """Side sill of the windscreen: the dark curved rail with its row of lightening holes."""
    for s in (-1, 1):
        pts, nrm = [], []
        for y, z in ((3.70, 1.375), (3.64, 1.361), (3.58, 1.345), (3.51, 1.324), (3.44, 1.300), (3.37, 1.273), (3.30, 1.245)):
            x = hull.fuse_halfwidth_at(y, z) - 0.040
            pts.append(Vector((s * x, y, z)))
            nrm.append(Vector((-s, -0.10, 0.20)))
        A.add('int_structure', strip(pts, nrm, 0.066, 0.018))
        n = Vector((-s, -0.10, 0.20)).normalized()
        for p in lerp_line(pts, 9)[1:-1]:
            F = cplib.frame(p + n * 0.0175, Y, n.cross(Y), n)
            A.add('int_edge', cplib.place(prim_torus(0.0150, 0.0022, n=12, m=3), F))
            A.add('int_hole', cplib.place(([(0.0146 * math.cos(k * math.pi / 6), 0.0146 * math.sin(k * math.pi / 6), 0.0008) for k in range(12)], [tuple(range(12))]), F), keep=True)
        q = lerp_line(pts, 14)[1:-1]
        up = n.cross(Y)
        fasteners(A, [p + n * 0.0180 + up * o for p in q for o in (-0.025, 0.025)], [n] * 24, 0.003)


def door_lining(D, s):
    """Inner trim of a crew door: framed window, kick panel with ribs, map pocket, arm rest, release handles."""
    def at(y, z, o):
        return Vector((s * (hull.fuse_halfwidth_at(y, z) - 0.034 - o), y, z))
    n = Vector((-s, 0, 0))
    W = subdivide(OL.rounded_poly(OL.grow(OL.CREW_WIN, 0.030), 0.0), 0.12)
    reveal(D, OL.CREW_WIN, lambda y, z, d: Vector((s * (hull.fuse_halfwidth_at(y, z) - d), y, z)), lip=0.014)
    line = [at(y, z, 0.0) for y, z in W]
    v, faces = sheet(subdivide(OL.grow(OL.CREW_DOOR, -0.008), 0.07), [subdivide(OL.grow(OL.CREW_WIN, 0.012), 0.07)], 0.10)       # inner skin of the door
    D.add('int_doorpanel', ([tuple(at(p.x, p.y, 0.006)) for p in v], [f[::-1] for f in faces] if s > 0 else faces), keep=True)
    nn = [-Vector(hull.skin_normal(y, z, s)) for y, z in W]
    frame(D, line, nn, 0.036, 0.017, rows=(1,) if s > 0 else (-1,), pitch=0.080, closed=True, r=0.0032)
    # kick panel under the window: a shallow pressed sheet with three beads
    rows = []
    for z in np.linspace(0.965, 1.315, 6):
        rows.append(np.array([tuple(at(y, z, 0.014 + (0.006 if 0.98 < z < 1.30 else 0))) for y in np.linspace(3.43, 2.63, 9)]))
    v, f = loft_rings(rows, closed=False)
    D.add('int_doorpanel', (v, f if s > 0 else [q[::-1] for q in f]), keep=True)
    for z in (1.02, 1.07, 1.12, 1.17):
        D.add('int_structure', strip([at(y, z, 0.018) for y in (3.36, 3.0, 2.70)], [n] * 3, 0.014, 0.006, r=0.003))
    ed = [at(y, z, 0.0165) for y in np.linspace(3.41, 2.65, 11) for z in (0.975, 1.305)] + [at(y, z, 0.0205) for y in (3.415, 2.645) for z in (1.06, 1.14, 1.22)]
    fasteners(D, ed, [n] * len(ed), 0.0032)
    # map pocket with charts, arm rest, door handle on its plate, striped jettison handle in its recess
    c = at(2.86, 1.06, 0.045)
    D.add('int_kit', prim_rbox((0.050, 0.34, 0.17), tuple(c), r=0.016, n=2))
    D.add('int_strap', prim_rbox((0.053, 0.343, 0.018), tuple(c + Z * 0.066), r=0.004, n=1))
    D.add('int_paper', prim_rbox((0.020, 0.29, 0.17), tuple(c + Vector((0, 0.01, 0.028))), r=0.003, n=1))
    D.add('int_palmrest', prim_rbox((0.055, 0.30, 0.040), tuple(at(2.82, 1.275, 0.044)), r=0.016, n=3))
    hn = -Vector(hull.skin_normal(3.24, 1.235, s)).normalized()
    hy = (Y - hn * hn.y).normalized()
    D.add('int_part', prim_rbox((0.200, 0.046, 0.006), tuple(at(3.24, 1.235, 0.021)), r=0.002, n=1, axes=(hy, hn.cross(hy), hn)))
    handle(D, at(3.16, 1.235, 0.024), at(3.32, 1.235, 0.024), n, out=0.036, r=0.0075, key='int_rail')
    j = at(3.20, 1.405, 0.018)
    D.add('int_black', prim_rbox((0.018, 0.140, 0.040), tuple(j), r=0.006, n=2))
    for k in range(9):                                                      # one striped bar
        D.add('int_yellow' if k % 2 == 0 else 'int_black', cplib.place(prim_cylinder(0.0085, 0.0085, 0.0112, n=10), cplib.frame(j + n * 0.018 + Y * ((k - 4.5) * 0.0112), Z, X, Y)))
    for o in (-0.058, 0.058):
        D.add('int_part', prim_rbox((0.024, 0.010, 0.022), tuple(j + n * 0.014 + Y * o), r=0.003, n=1))


def door_seals(A):
    """Rubber seal of each crew door, in the frame it closes against."""
    L = subdivide(OL.grow(OL.CREW_DOOR, 0.010), 0.10)
    for s in (-1, 1):
        pts = [Vector((s * (hull.fuse_halfwidth_at(y, z) - 0.033), y, z)) for y, z in L]
        A.add('int_seal', sweep(pts, [-Vector(hull.skin_normal(y, z, s)) for y, z in L], [(-0.013, -0.006), (-0.013, 0.004), (-0.006, 0.010), (0.006, 0.010), (0.013, 0.004), (0.013, -0.006)], closed=True))


def roof_frames(A):
    """Frame across the roof and down the sides, behind the crew doors and over the seats."""
    y = 2.545
    x, z, _ = hull.outline(y)
    k0 = int(np.argmax(x))
    i = np.unique(np.linspace(int(k0 * 0.60), len(x) - 1, 19).astype(int))
    half = [(x[k], z[k]) for k in i if z[k] > 1.0]
    path = [Vector((a, y, b)) for a, b in half[:-1]] + [Vector((-a, y, b)) for a, b in half[::-1]]
    c = Vector((0, y, 1.45))
    nrm = [(c - p).normalized() for p in path]
    line = [p + m * 0.040 for p, m in zip(path, nrm)]
    for p in line:
        if p.z > 1.9:
            p.z = min(p.z, lining_z(p.x, y) - 0.001)
    for s in (-1, 1):                                                       # (the upper console stands between the halves)
        part = [(p, m) for p, m in zip(line, nrm) if p.x * s > 0.20]
        if s < 0:
            part = part[::-1]
        p, m = part[-1]
        part.append((Vector((s * 0.177, y, lining_z(0.177, y) - 0.001)), Vector((0, 0, -1))))
        frame(A, [q for q, _ in part], [q for _, q in part], 0.052, 0.026, rows=(-1, 1), pitch=0.085)
        c = Vector((s * 0.202, y, lining_z(0.202, y) - 0.0185))             # its foot at the upper console
        A.add('int_structure', prim_rbox((0.056, 0.084, 0.022), tuple(c), r=0.004, n=1))
        fasteners(A, [c + Vector((a, b, -0.0112)) for a in (-0.018, 0.018) for b in (-0.031, 0.031)], [-Z] * 4, 0.0036)
        A.add('int_rail', prim_rbox((0.062, 0.018, 0.020), (s * 0.278, y + 0.037, lining_z(0.278, y + 0.037) - 0.011), r=0.003, n=1))      # where the loom passes it


def overhead_extras(A):
    """What hangs around the upper console: utility lights on coiled cords, looms in their clamps."""
    for s in (-1, 1):
        x = s * 0.222
        A.add('int_part', prim_rbox((0.050, 0.070, 0.010), (x, 2.930 - UL, 2.046), r=0.003, n=1))
        A.add('int_black', prim_rbox((0.026, 0.050, 0.030), (x, 2.935 - UL, 2.024), r=0.007, n=3))
        F = cplib.frame(Vector((x, 2.962 - UL, 2.010)), X, Vector((0, -0.6, 0.8)), Vector((0, 0.8, 0.6)))
        A.add('int_black', cplib.place(cplib.lathe_z([(0, -0.012), (0.012, -0.012), (0.0125, 0.012), (0.0155, 0.018), (0.0155, 0.030), (0.0135, 0.031), (0, 0.027)], 16), F))
        A.add('int_metal', cplib.place(prim_torus(0.0148, 0.0012, n=16, m=4, center=(0, 0, 0.018)), F))
        A.add('int_lens', cplib.place(prim_cylinder(0.0132, 0.0132, 0.001, n=14, center=(0, 0, 0.0292)), F))
        pts = [Vector((x, 2.915 - UL, 2.022))]
        for k in range(48):                                                # coiled cord
            a, t = k * 1.05, k / 47
            pts.append(Vector((x + s * 0.010 + 0.0072 * math.cos(a), 2.905 - UL - 0.16 * t, 2.010 - 0.030 * math.sin(math.pi * t) + 0.0072 * math.sin(a) + 0.03 * t)))
        A.add('int_black', prim_tube(pts, 0.0021, n=4))
        for k, o in enumerate((0.0, 0.012, 0.022, 0.031)):                 # loom along the roof beside the console
            r = (0.0055, 0.0042, 0.0048, 0.0036)[k]
            A.add('int_black', prim_tube([Vector((s * (0.262 + o), y, lining_z(0.262 + o, y) - 0.006)) for y in (3.10, 2.95, 2.80, 2.60, 2.44)], r, n=6))
        for y in (3.03, 2.88, 2.73, 2.60):
            A.add('int_rail', prim_rbox((0.054, 0.009, 0.014), (s * 0.278, y, lining_z(0.278, y) - 0.008), r=0.003, n=1))


def build(A, D, F):
    """F: accumulator of what lies against the skin (not pulled inside by interior.clamp_inside)."""
    windscreen_trim(F)
    roof_lining(F)
    pillar_panels(F)
    door_seals(F)
    sills(A)
    roof_frames(F)
    overhead_extras(A)
    for s in (-1, 1):
        door_lining(D[s], s)
