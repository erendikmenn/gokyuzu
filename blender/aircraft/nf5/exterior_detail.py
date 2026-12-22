"""Exterior fittings of the NF-5A in the shared (s, y, z) design frame: wells, doors, landing gear, aerials, vents.

Positions: the dimensioned USAF three-view for the gear, and two calibrated photographs for the rest (camera solved against
that drawing, features projected back onto the skin; docs/aircraft/nf5-veri.md):
belly: "Northrop NF-5A Freedomfighter K-3020 RNAF", side: "2007 3039 NF-5A Freedom Fighter Turkish Stars Volkel", both
Wikimedia Commons. Viewed only, no sampled pixels.
"""

import math

import numpy as np

import geom as G


def recess(md, bounds, surface, tol=0.02):
    """Cut a plan-view rectangle (s0, s1, y0, y1) or convex polygon [(s, y), ...] out of the lower skin."""
    if np.ndim(bounds) == 1:
        s0, s1, y0, y1 = bounds
        poly = [(s0, y0), (s1, y0), (s1, y1), (s0, y1)]
    else:
        poly = [tuple(p) for p in bounds]
    P = np.array(poly, float)
    if np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]) < 0:
        P = P[::-1]
    lo_, hi_ = P.min(0), P.max(0)
    vertices, faces, materials = md.verts.tolist(), [], []
    for face, material in zip(md.faces, md.mat):
        p = md.verts[list(face)]
        lo, hi = p.min(axis=0), p.max(axis=0)
        c = p.mean(0)
        if hi[0] <= lo_[0] or lo[0] >= hi_[0] or hi[1] <= lo_[1] or lo[1] >= hi_[1] or abs(c[2] - surface(c[0], c[1])) > tol:
            faces.append(face)
            materials.append(material)
            continue
        polygon = list(p)
        for a_, b_ in zip(P, np.roll(P, -1, axis=0)):
            n = np.array([-(b_ - a_)[1], (b_ - a_)[0]])
            n = n / np.linalg.norm(n)
            inside, outside = [], []
            for a, b in zip(polygon, polygon[1:] + polygon[:1]):
                da, db = np.dot(a[:2] - a_, n), np.dot(b[:2] - a_, n)
                (inside if da >= 0 else outside).append(a)
                if (da < 0) != (db < 0):
                    q = a + (b - a) * da / (da - db)
                    inside.append(q)
                    outside.append(q)
            if len(outside) >= 3:
                start = len(vertices)
                vertices.extend(outside)
                faces.append(tuple(range(start, start + len(outside))))
                materials.append(material)
            polygon = inside
            if len(polygon) < 3:
                break
    return G.MD(vertices, faces, materials, md.name)


def well(bounds, surface, depth, frames=4, pipes=(0.22, 0.76), roof_z=None):
    """Open-bottomed painted bay: roof, side walls, frames across it and pipes along it. Slots: 0 walls, 1 roof, 2 metal.
    `depth` may be a function of (s, y)."""
    s0, s1, y0, y1 = bounds
    md = G.MD()
    stations = np.linspace(s0, s1, 2 * frames + 1)
    spans = y0 + (y1 - y0) * np.sin(np.linspace(0, math.pi / 2, 13)) if y0 < 0.1 < y1 else np.linspace(y0, y1, 5)     # belly: finer where it rounds
    floor = np.array([[(s, y, surface(s, y)) for y in spans] for s in stations])
    roof = floor.copy()
    deep = np.array([[depth(s, y) for y in spans] for s in stations]) if callable(depth) else depth
    roof[:, :, 2] = roof[:, :, 2] + deep if roof_z is None else roof_z
    md.add(G.grid(roof), 1)
    for edge in (0, -1):
        for wall in ([floor[edge], roof[edge]], [floor[:, edge], roof[:, edge]]):
            g = G.grid(wall)
            inward = np.array([(s0 + s1) / 2, (y0 + y1) / 2, 0]) - g.verts.mean(0)
            md.add(g if np.dot(_facing(g, 0)[:2], inward[:2]) > 0 else g.flipped(), 0)
    for i in range(1, 2 * frames, 2):
        s = stations[i]
        zr = roof[i, :, 2].min()
        for y in (y0 + 0.006, y1 - 0.006):
            md.add(G.box((s, y, (surface(s, y) + zr) / 2 + 0.01), (0.016, 0.012, zr - surface(s, y) - 0.02)), 0)
        md.add(G.box((s, (y0 + y1) / 2, zr - 0.012), (0.016, y1 - y0 - 0.004, 0.024)), 0)
    for k, frac in enumerate(pipes):
        y = y0 + (y1 - y0) * frac
        path = [(s, y + 0.006 * math.sin(s * 23 + k), roof[:, :, 2].min() - 0.030 - 0.012 * k) for s in np.linspace(s0 + 0.01, s1 - 0.01, 9)]
        md.add(G.tube(path, 0.0065 - 0.002 * (k % 2), n=7), 2)
    return md


def skin_panel(outline, zfun, thick=0.012, ns=8, ny=4, offset=0.0015):
    """Solid door hugging the lower skin z = zfun(s, y). Outline: a function v -> (s0, s1) for v in 0..1 across with its y0, y1;
    rows (y, s0, s1); or bounds (s0, s1, y0, y1). Slot 0 outside, 1 inside and edges."""
    if callable(outline[0]):
        fn, y0, y1 = outline
    elif np.ndim(outline) == 2:
        q = np.asarray(outline, float)
        y0, y1 = q[0, 0], q[-1, 0]
        ny = 2 * len(q) - 2
        fn = lambda v: tuple(np.interp(y0 + (y1 - y0) * v, q[:, 0], q[:, k]) for k in (1, 2))                   # noqa: E731
    else:
        s0, s1, y0, y1 = outline
        fn = lambda v: (s0, s1)                                                                                 # noqa: E731
    V = np.sin(np.linspace(0, math.pi / 2, ny + 1)) if ny > 8 else np.linspace(0, 1, ny + 1)          # finer at the rounded edge
    if np.ndim(outline) == 2:
        V = (np.sort(np.r_[q[:, 0], (q[1:, 0] + q[:-1, 0]) / 2]) - y0) / (y1 - y0)                    # every corner has its row
    outer = np.zeros((ns + 1, ny + 1, 3))
    for c, v in enumerate(V):
        a, b = fn(v)
        y = y0 + (y1 - y0) * v
        for r, u in enumerate(np.linspace(0, 1, ns + 1)):
            s = a + (b - a) * u
            outer[r, c] = (s, y, zfun(s, y) - offset)
    inner = outer.copy()
    inner[..., 2] += thick
    md = G.MD()
    md.add(G.grid(outer), 0)
    md.add(G.grid(inner, flip=True), 1)
    loop = [(0, c) for c in range(ny + 1)] + [(r, ny) for r in range(1, ns + 1)] + [(ns, c) for c in range(ny - 1, -1, -1)] + \
           [(r, 0) for r in range(ns - 1, 0, -1)]
    sheets = len(md.faces)
    md.add(G.grid(np.array([[outer[i] for i in loop + loop[:1]], [inner[i] for i in loop + loop[:1]]])), 1)
    mid = md.verts.mean(0)
    if _facing(md, 0)[2] > 0:                                   # the outside looks down
        md.faces[:sheets] = [f[::-1] for f in md.faces[:sheets]]
    if np.dot(_facing(md, sheets), md.verts[list(md.faces[sheets])].mean(0) - mid) < 0:
        md.faces[sheets:] = [f[::-1] for f in md.faces[sheets:]]
    return md


def _facing(md, i):
    p = md.verts[list(md.faces[i])]
    return np.cross(p[1] - p[0], p[2] - p[0])


def door_ribs(panel, bounds, surface, n=4, lift=0.017):
    """Stamped stiffeners on the inside of a door: bounds (s0, s1, y0, y1) or rows (y, s0, s1)."""
    if np.ndim(bounds) == 2:
        q = np.asarray(bounds, float)
        at = lambda u, y: (np.interp(y, q[:, 0], q[:, 1]) + 0.035) * (1 - u) + (np.interp(y, q[:, 0], q[:, 2]) - 0.035) * u      # noqa: E731
        Y = np.linspace(q[0, 0] + 0.020, q[-1, 0] - 0.018, 9)
        for u in np.linspace(0, 1, n):
            panel.add(G.tube([(at(u, y), y, surface(at(u, y), y) + lift) for y in Y], 0.008, n=6), 1)
        for y in (*q[1:-1, 0], q[-1, 0] - 0.024):
            panel.add(G.tube([(at(u, y), y, surface(at(u, y), y) + lift) for u in np.linspace(0, 1, 5)], 0.007, n=6), 1)
        return panel
    s0, s1, y0, y1 = bounds
    for s in np.linspace(s0 + 0.05, s1 - 0.05, n):
        panel.add(G.tube([(s, y, surface(s, y) + lift) for y in np.linspace(y0 + 0.018, y1 - 0.018, 7)], 0.008, n=6), 1)
    for y in (y0 + 0.024, y1 - 0.024):
        panel.add(G.tube([(s, y, surface(s, y) + lift) for s in np.linspace(s0 + 0.03, s1 - 0.03, 5)], 0.007, n=6), 1)
    return panel


# ----------------------------------------------------------------------------------------------------------------------
# Landing gear
def rod(pts, radii, n=12, squash=1.0, side=(0, 1.0, 0)):
    """Closed tube with a radius per point; squash flattens it across `side`."""
    P = np.asarray(pts, float)
    R = np.broadcast_to(np.asarray(radii, float), (len(P),))
    rings = []
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    for i in range(len(P)):
        t = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
        t = t / np.linalg.norm(t)
        u = np.asarray(side, float) - t * np.dot(side, t)
        if np.linalg.norm(u) < 0.1:
            u = np.cross(t, (0, 0, 1.0))
        u = u / np.linalg.norm(u)
        v = np.cross(t, u)
        rings.append([P[i] + R[i] * (squash * math.cos(x) * u + math.sin(x) * v) for x in a])
    md = G.grid(np.array(rings), wrap=True, cap0=True, cap1=True)
    return md if _volume(md) > 0 else md.flipped()


def _volume(md):
    v = 0.0
    c = md.verts.mean(0)
    for f in md.faces:
        p = md.verts[list(f)] - c
        for k in range(1, len(f) - 1):
            v += np.dot(p[0], np.cross(p[k], p[k + 1]))
    return v


def ring(at, axis, r, w, n=20):
    """Collar around an axis."""
    k = min(0.004, w / 4)
    return G.revolve([(-w / 2, r - k), (-w / 2 + k, r), (w / 2 - k, r), (w / 2, r - k)], at, axis=axis, n=n)


def bolt(at, axis, r=0.012, w=0.02):
    return G.revolve([(-w / 2, r), (w / 2, r), (w / 2 + 0.003, r * 0.7)], at, axis=axis, n=6)


# slots of the gear parts: 0 painted casting, 1 chrome, 2 lamp glass, 3 rubber / hoses
def nose_leg():
    """Upper part of the nose leg: casting with trunnion, brace rods, steering unit, hoses, taxi lamp."""
    s0, _, z0 = G.NOSE_PIVOT
    top, low = np.array([s0, 0, z0]), np.array([4.379, 0, 0.560])
    ax = (low - top) / np.linalg.norm(low - top)
    at = lambda z: top + (low - top) * (z0 - z) / (z0 - 0.560)                                                  # noqa: E731
    md = G.MD()
    md.add(rod([at(z0 + 0.03), at(1.10), at(0.92), at(0.74), at(0.62), at(0.560)], [0.050, 0.060, 0.056, 0.052, 0.050, 0.046], n=18), 0)
    md.add(rod([(s0, -0.142, z0), (s0, 0.142, z0)], 0.027, n=14), 1)
    md.add(rod([(s0, -0.10, z0), (s0, 0.10, z0)], 0.042, n=14), 0)
    for sd in (-1, 1):
        md.add(rod([(s0 + 0.01, sd * 0.092, z0 - 0.02), at(0.90) + [0, sd * 0.045, 0]], [0.022, 0.016], n=10), 0)    # A-frame
        md.add(rod([at(0.72) + [-0.045, sd * 0.030, 0], (4.232, sd * 0.052, 0.945), (4.150, sd * 0.070, 1.110)], [0.014, 0.016, 0.013], n=8), 0)
        md.add(ring(at(0.72) + [-0.045, sd * 0.030, 0], (0, 1, 0), 0.020, 0.024, n=12), 1)
    md.add(ring(at(1.02), ax, 0.066, 0.030), 0)
    md.add(ring(at(0.80), ax, 0.061, 0.022), 1)
    # steering unit: collar, two actuator cylinders and the valve block ahead of the leg
    md.add(ring(at(0.650), ax, 0.066, 0.075, n=22), 0)
    md.add(ring(at(0.585), ax, 0.058, 0.026, n=22), 1)
    for sd in (-1, 1):
        md.add(rod([at(0.655) + [-0.075, sd * 0.052, 0.008], at(0.655) + [0.085, sd * 0.062, 0.0]], 0.021, n=12), 0)
        md.add(ring(at(0.655) + [-0.070, sd * 0.052, 0.008], (1, 0, 0), 0.024, 0.014, n=12), 1)
    md.add(G.box(at(0.700) + [-0.098, 0.006, 0.0], (0.074, 0.078, 0.092)), 0)
    md.add(G.box(at(0.765) + [-0.090, -0.012, 0.0], (0.040, 0.040, 0.036)), 3)
    for k, (dy, dz) in enumerate(((0.022, 0.02), (-0.020, 0.0), (0.004, -0.03))):
        md.add(rod([at(0.70) + [-0.136, dy, dz], at(0.70) + [-0.150, dy, dz]], 0.010, n=8), 1)
    for k, (y, r) in enumerate(((0.050, 0.0065), (-0.046, 0.0055), (0.032, 0.0045))):
        md.add(rod([at(1.12) + [0.020 + .01 * k, y, 0], at(0.98) + [0.052, y * 1.15, 0], at(0.84) + [0.046, y * 1.1, 0], at(0.76) + [-0.02, y * 1.35, 0],
                    at(0.70) + [-0.075, y * 1.1, 0.03]], r, n=6), 3)
    lamp = at(0.880) + [-0.062, 0, 0]
    md.add(G.revolve([(0.045, 0.018), (0.018, 0.046), (-0.012, 0.050), (-0.022, 0.050)], lamp, axis=(1, 0, 0), n=20, close1=False), 0)
    md.add(G.revolve([(-0.018, 0.047), (-0.026, 0.036), (-0.030, 0.0)], lamp, axis=(1, 0, 0), n=20, close0=False), 2)
    return md


def nose_fork():
    """Sliding part of the nose leg: chrome strut, steering arms, fork. The wheel hangs on it."""
    s, _, z = G.NOSE_AXLE
    top, low = np.array([4.3635, 0, 0.720]), np.array([4.390, 0, 0.470])
    ax = (low - top) / np.linalg.norm(low - top)
    md = G.MD()
    md.add(rod([top, low], 0.034, n=18), 1)
    md.add(ring((4.389, 0, 0.486), ax, 0.050, 0.030, n=20), 0)
    w = G.NOSE_W / 2 + 0.024
    half = [(s, w, z - 0.012), (s, w, z + 0.060), (4.398, w, 0.350), (4.396, w - 0.006, 0.408), (4.394, w - 0.030, 0.448), (4.391, 0.040, 0.474), (4.390, 0.0, 0.480)]
    path = half + [(p[0], -p[1], p[2]) for p in half[::-1][1:]]
    r = [0.026, 0.019, 0.020, 0.023, 0.028, 0.034, 0.036]
    md.add(rod(path, r + r[::-1][1:], n=12, squash=0.62), 0)
    for sd in (-1, 1):
        md.add(ring((s, sd * w, z), (0, 1, 0), 0.032, 0.034, n=16), 0)
        md.add(bolt((s, sd * (w + 0.020), z), (0, sd, 0), 0.017, 0.012), 1)
        # steering arms ahead of the strut
        md.add(rod([(4.380, sd * 0.046, 0.500), (4.300, sd * 0.058, 0.508), (4.238, sd * 0.020, 0.512)], [0.015, 0.012, 0.011], n=8), 0)
    md.add(rod([(4.236, -0.026, 0.512), (4.236, 0.026, 0.512)], 0.013, n=10), 1)
    md.add(rod([(s, -w, z), (s, w, z)], 0.020, n=12), 1)
    return md


# torque links: (upper pivot, lower pivot, how far the knee stands behind the line between them). The rig stretches the
# pair along that line and draws the knee in as the strut extends (model.js), so both arms keep their length.
LINKS = {'nose': ((4.402, 0, 0.612), (4.408, 0, 0.486), 0.110)}
LINKS.update({side: ((9.126, sd * (G.MAIN_LEG_Y - .008), 0.665), (9.126, sd * G.MAIN_LEG_Y, 0.460), 0.160) for side, sd in (('L', -1), ('R', 1))})


def torque_link(which):
    u, l, reach = LINKS[which]
    u, l = np.array(u, float), np.array(l, float)
    ax = (l - u) / np.linalg.norm(l - u)
    aft = np.array([1.0, 0, 0]) - ax[0] * ax
    knee = (u + l) / 2 + aft / np.linalg.norm(aft) * reach
    md = G.MD()
    w, tip, r0, r1 = (0.034, 0.012, 0.015, 0.012) if which == 'nose' else (0.028, 0.012, 0.018, 0.012)
    for p in (u, l):
        for sd in (-1, 1):
            md.add(rod([p + [0, sd * w, 0], knee + [0, sd * tip, 0]], [r0, r1], n=8), 0)
        if which != 'nose':          # the web between the two arms of a main link
            a, b = p + (knee - p) * 0.22, p + (knee - p) * 0.92
            md.add(rod([a, b], [0.020, 0.010], n=8, squash=1.4), 0)
    md.add(rod([knee + [0, -0.030, 0], knee + [0, 0.030, 0]], 0.013, n=10), 1)
    return md


def main_leg(sd):
    """Fixed-length upper part of a main leg (right: sd = 1). It stands on the inner side of its wheel."""
    s, y0, z0 = G.MAIN_PIVOT
    yl = G.MAIN_LEG_Y
    at = lambda z: np.array([s, y0 + (yl - y0) * (z0 - z) / (z0 - 0.265), z])                                    # noqa: E731
    ax = (at(0.3) - at(1.2)) / 0.9
    k = math.radians(G.MAIN_SKEW)
    t = np.array([math.cos(k), -math.sin(k), 0.0])
    md = G.MD()
    md.add(rod([at(z0) - t * 0.190, at(z0) + t * 0.190], 0.030, n=14), 1)
    md.add(rod([at(z0) - t * 0.120, at(z0) + t * 0.120], 0.043, n=14), 0)
    md.add(rod([at(z0 + 0.02), at(1.10), at(0.95), at(0.70), at(0.630)], [0.052, 0.054, 0.049, 0.048, 0.046], n=18), 0)
    for z, r, w, m in ((1.02, 0.057, 0.026, 0), (0.86, 0.060, 0.060, 0), (0.800, 0.054, 0.016, 1), (0.655, 0.055, 0.036, 0), (0.632, 0.051, 0.012, 1)):
        md.add(ring(at(z), ax, r, w), m)
    # lugs: brace on the inner side, door link on the outer side, torque link behind
    md.add(G.box(at(0.86) + [0, -0.062, 0], (0.050, 0.040, 0.050)), 0)
    md.add(G.box(at(0.75) + [0.0, 0.058, 0], (0.036, 0.036, 0.030)), 0)
    md.add(rod([at(0.665) + [0.046, -0.036, 0], at(0.665) + [0.046, 0.036, 0]], 0.013, n=10), 1)
    # brake and squat-switch lines
    for j, (dy, dx, r) in enumerate(((-0.030, -0.050, 0.0065), (0.018, -0.056, 0.0055), (-0.012, 0.056, 0.0045))):
        md.add(rod([at(1.14) + [dx * .9, dy, 0], at(0.98) + [dx * 1.15, dy, 0], at(0.84) + [dx * 1.3, dy, 0], at(0.70) + [dx * 1.2, dy, 0],
                    at(0.62) + [dx * 1.7, dy - .012, 0], at(0.545) + [dx * 1.9, dy - 0.02, 0], at(0.44) + [dx * 1.1, dy - 0.03, 0]], r, n=6), 3)
        md.add(ring(at(0.98) + [dx * 1.15, dy, 0], (0, 0, 1), r + 0.004, 0.018, n=8), 1)
    return md if sd > 0 else md.mirrored()


def main_slide(sd):
    """Sliding part: chrome strut, the forging down to the axle, brake pack."""
    s, y0, z0 = G.MAIN_PIVOT
    yl, zw = G.MAIN_LEG_Y, G.MAIN_STATIC
    md = G.MD()
    md.add(rod([(s, yl - 0.014, 0.900), (s, yl, 0.470)], 0.0345, n=18), 1)
    md.add(rod([(s, yl, 0.505), (s, yl, 0.455), (s, yl - 0.004, 0.380), (s, yl, zw + 0.040), (s, yl, zw - 0.034)], [0.040, 0.046, 0.038, 0.042, 0.036], n=16), 0)
    md.add(ring((s, yl, 0.485), (0, 0, 1), 0.050, 0.022), 0)
    md.add(rod([(s + 0.040, yl - 0.036, 0.460), (s + 0.040, yl + 0.036, 0.460)], 0.013, n=10), 1)
    md.add(rod([(s, yl - 0.040, zw), (s, G.MAIN_WHEEL_Y + 0.095, zw)], 0.026, n=14), 1)
    # brake pack on the inner side of the wheel
    md.add(G.revolve([(0, 0.060), (0.004, 0.112), (0.020, 0.118), (0.048, 0.118), (0.050, 0.060)], (s, yl + 0.020, zw), axis=(0, 1, 0), n=26), 3)
    for a in np.linspace(0, math.tau, 6, endpoint=False):
        md.add(rod([(s + 0.092 * math.cos(a), yl + 0.004, zw + 0.092 * math.sin(a)), (s + 0.092 * math.cos(a), yl + 0.028, zw + 0.092 * math.sin(a))],
                   0.015, n=8), 0)
    md.add(rod([(s - 0.055, yl - 0.030, 0.440), (s - 0.080, yl - 0.020, 0.370), (s - 0.080, yl + 0.010, zw + 0.05)], 0.006, n=6), 3)
    return md if sd > 0 else md.mirrored()


BRACE_TOP = (9.040, 1.190, 1.200)
BRACE_LOW = (9.080, 1.475, 0.862)


def main_brace(sd):
    """Side brace of a main leg; swings up into the wing as the leg goes in."""
    a, b = np.array(BRACE_TOP), np.array(BRACE_LOW)
    m = a + (b - a) * 0.60
    md = G.MD()
    md.add(rod([a + [-0.055, 0, 0], a + [0.055, 0, 0]], 0.020, n=10), 1)
    md.add(rod([a + [-0.040, 0, 0], m + [-0.018, 0, 0]], [0.018, 0.016], n=10), 0)
    md.add(rod([a + [0.040, 0, 0], m + [0.018, 0, 0]], [0.018, 0.016], n=10), 0)
    md.add(ring(m, (1, 0, 0), 0.030, 0.062, n=14), 0)
    md.add(rod([m, b], [0.022, 0.019], n=12), 0)
    md.add(ring(b, (1, 0, 0), 0.026, 0.050, n=14), 1)
    md.add(rod([a + [0.030, 0.03, 0.01], m + [0.030, -0.02, 0.030]], 0.009, n=8), 1)
    return md if sd > 0 else md.mirrored()


# ----------------------------------------------------------------------------------------------------------------------
# Airframe fittings
def hinges():
    """Hinge fittings under the wing: small fairings on the fixed part, one per hinge of the flap and the aileron."""
    parts = {name: G.MD() for name in ("wing", "lef", "flap", "aileron")}
    for name, ys, frac in (("lef", (1.45, 2.2, 2.95), G.LEF_C), ("flap", (0.95, 1.72), G.TEF_C), ("aileron", (2.06, 2.60), G.TEF_C)):
        for y in ys:
            c = G.wing_chord(y)
            s = G.wing_le(y) + frac * c
            z = wing_lower(s, y)
            if name == "lef":
                parts["wing"].add(G.box((s + 0.022, y, z - 0.001), (0.050, 0.050, 0.006)))
                continue
            rows = []
            for u, w, h in ((-0.14, 0.004, 0.0), (-0.10, 0.013, 0.012), (-0.03, 0.016, 0.022), (0.02, 0.013, 0.024), (0.055, 0.006, 0.014)):
                a = np.linspace(0, math.pi, 7)
                zz = wing_lower(s + u, y)
                rows.append([(s + u, y + w * math.cos(t), zz + 0.004 - (h + 0.004) * math.sin(t)) for t in a])
            parts["wing"].add(G.grid(np.array(rows), flip=True))
    return parts


def wing_thickness(s, y):
    y = abs(y)
    c = G.wing_chord(y)
    return float(2 * G.thick65(np.clip((s - G.wing_le(y)) / c, 0, 1), G.WING_T) * c)


def wing_lower(s, y):
    y = abs(y)
    c = G.wing_chord(y)
    x = np.clip((s - G.wing_le(y)) / c, 0, 1)
    return float(G.WING_Z - G.thick65(x, G.WING_T) * c + G.WING_CAM * 4 * x * (1 - x) * c)


def _blister(s0, s1, y, z, w, h, axis, n=9, m=9):
    """Streamlined half body on the skin. axis: outward unit vector (y, z)."""
    ax = np.array([0.0, *axis])
    side = np.cross((1.0, 0, 0), ax)
    rows = []
    for u in np.linspace(0, 1, m):
        k = (math.sin(math.pi * u ** 0.75)) ** 0.7 if 0 < u < 1 else 0.02
        rows.append([np.array([s0 + (s1 - s0) * u, y, z]) + side * (w * k * math.cos(t)) + ax * (h * k * math.sin(t) - 0.004) for t in np.linspace(0, math.pi, n)])
    md = G.grid(np.array(rows))
    p = md.verts.reshape(m, n, 3)
    q = np.cross(p[m // 2 + 1, n // 2] - p[m // 2, n // 2], p[m // 2, n // 2 + 1] - p[m // 2, n // 2])
    return md.flipped() if np.dot(q, ax) > 0 else md


def fittings():
    """Vents, scoops, drains, aerials. Slots: 0 skin, 1 metal, 2 dark."""
    md = G.MD()
    # belly scoops of the engine bays, the box in the middle and the square outlets behind them
    for y, w, h, s0, s1, m in ((-0.396, 0.075, 0.050, 10.52, 10.76, 0), (0.396, 0.075, 0.050, 10.52, 10.76, 0), (0.0, 0.070, 0.040, 10.50, 10.72, 0)):
        z = G.fus_bottom_z((s0 + s1) / 2, abs(y))
        rows = []
        for s, k in ((s0, 0.35), (s0 + 0.045, 0.92), (s0 + 0.09, 1.0), (s1 - 0.01, 1.0)):
            t = np.linspace(-math.pi / 2, math.pi / 2, 13)
            rows.append(np.column_stack([np.full(13, s), y + w * G._se(np.sin(t), 5), z + 0.004 - (h * k + 0.004) * G._se(np.cos(t), 5)]))
        g = G.grid(np.array(rows))
        md.add(g if _up(g) < 0 else g.flipped(), m)
        md.add(G.box((s1 - 0.012, y, z - h / 2 + 0.002), (0.004, 2 * w - 0.012, h - 0.008)), 2)
    for y in (-0.366, 0.366):
        z = G.fus_bottom_z(11.18, abs(y))
        md.add(G.box((11.18, y, z + 0.0005), (0.118, 0.092, 0.006)), 2)
        md.add(G.box((11.233, y, z - 0.001), (0.014, 0.098, 0.010)), 1)
    for y in (-0.132, 0.590):
        md.add(_blister(11.08, 11.32, y, G.fus_bottom_z(11.2, abs(y)) + 0.002, 0.026, 0.030, (0, -1)), 0)
    for y in (-0.43, 0.43):
        z = G.fus_bottom_z(12.64, abs(y))
        md.add(G.revolve([(0, 0.030), (0.010, 0.026), (0.018, 0.012), (0.020, 0)], (12.64, y, z - 0.002), axis=(0, 0, -1), n=16), 0)
    # two landing lamps let down out of the belly: drum with its glass looking ahead; oval port between them
    for s, y in BELLY_LAMPS:
        z = G.fus_bottom_z(s, abs(y))
        md.add(G.revolve([(-0.03, 0.062), (0.026, 0.066), (0.032, 0.060)], (s, y, z - 0.002), axis=(-0.45, 0, -1), n=22), 1)
    ring_ = [(6.71 + 0.034 * math.cos(a), 0.322 + 0.088 * math.sin(a)) for a in np.linspace(0, math.tau, 24, endpoint=False)]
    md.add(_disc(ring_, 0.002), 2)
    for sd in (-1, 1):
        # nacelle side: round port, two cooling slots; small square vents beside the nose bay
        y = G.fus_surface_y(10.66, 1.62) * sd
        md.add(G.revolve([(0, 0.036), (0.003, 0.036), (0.004, 0.028)], (10.66, y - sd * 0.002, 1.62), axis=(0, sd, 0.35), n=22), 1)
        md.add(G.revolve([(0.0042, 0.028), (0.0046, 0.0)], (10.66, y - sd * 0.002, 1.62), axis=(0, sd, 0.35), n=22, close0=False), 2)
        for z in (1.520, 1.410):
            y = max(G.fus_surface_y(11.55, z + k * 0.023) for k in (-1, 0, 1))
            md.add(G.box((11.505, sd * (y - 0.0125), z), (0.106, 0.028, 0.034 if z > 1.5 else 0.020)), 2)
        z = G.fus_bottom_z(4.45, 0.335)
        md.add(G.box((4.45, sd * 0.335, z + 0.002), (0.050, 0.040, 0.008)), 2)
        # strake on the upper nacelle side towards the exhaust: flush above, a sharp lower edge that stands off the skin
        rows = []
        for s in np.linspace(12.47, 13.875, 12):
            u = (s - 12.47) / 1.405
            z = 1.733 - 0.110 * u
            y, up = G.fus_surface_y(s, z), G.fus_surface_y(s, z + 0.075)
            out = 0.001 + 0.030 * min(1, 1.35 * u) ** 0.8
            rows.append([(s, sd * (up - 0.002), z + 0.075), (s, sd * ((y + up) / 2 + 0.55 * out), z + 0.036), (s, sd * (y + out), z), (s, sd * (y + out - 0.003), z - 0.004),
                         (s, sd * (y - 0.004), z - 0.006)])
        rows.append([(s + 0.004, sd * (G.fus_surface_y(s, q[2]) - 0.002), q[2]) for q in rows[-1]])                       # closed at the rear
        md.add(G.grid(np.array(rows), flip=sd > 0), 0)
        # lamp glass at the inner end of the leading-edge flap: metal bezel
        md.add(_lens_bezel(sd), 1)
    # aerials: short post behind the canopy; blade masts with a plate across the end on the spine and under the nose; small
    # blade further aft; air-data probe beside the nose mast (stations and sizes from the metric side view of 71-3046)
    z = G.fus_top_z(7.43, 0)
    md.add(G.box_poly_extrude([(7.415, z - 0.01), (7.460, z - 0.01), (7.438, z + 0.060), (7.412, z + 0.060)], -0.007, 0.007, axis='y'), 0)
    md.add(G.box((7.420, 0, z + 0.064), (0.050, 0.050, 0.009)), 2)
    z = G.fus_top_z(8.65, 0)
    md.add(_mast([(8.575, z - 0.02), (8.710, z - 0.02), (8.885, z + 0.285), (8.760, z + 0.285)], 0.010), 0)
    md.add(_plate((8.650, z + 0.303), (9.020, z + 0.263), 0.070), 0)
    md.add(G.box((8.645, 0, z + 0.001), (0.165, 0.052, 0.012)), 0)
    z = G.fus_top_z(9.60, 0)
    md.add(G.box((9.605, 0, z), (0.110, 0.040, 0.012)), 0)
    md.add(G.box_poly_extrude([(9.575, z), (9.615, z), (9.632, z + 0.055), (9.606, z + 0.055)], -0.005, 0.005, axis='y'), 0)
    z = G.fus_bottom_z(2.80, 0)
    md.add(_mast([(2.735, z + 0.02), (2.850, z + 0.02), (2.990, z - 0.300), (2.870, z - 0.300)], 0.009), 0)
    md.add(_plate((2.735, z - 0.296), (3.110, z - 0.326), 0.070), 2)
    md.add(G.box((2.795, 0, z - 0.001), (0.150, 0.050, 0.010)), 0)
    z = G.fus_bottom_z(3.27, 0.20)
    md.add(rod([(3.29, -0.20, z + 0.005), (3.24, -0.20, z - 0.030), (3.215, -0.20, z - 0.045)], [0.010, 0.009, 0.008], n=8), 2)
    md.add(rod([(3.150, -0.20, z - 0.050), (3.235, -0.20, z - 0.046)], [0.009, 0.013], n=8), 2)
    # two posts on the tail cone (static dischargers of the drag chute housing)
    for s in (13.905, 13.965):
        z = G.chute_top_z(s)
        md.add(rod([(s, 0, z - 0.01), (s, 0, z + 0.075)], [0.010, 0.007], n=8), 0)
    z = G.fus_bottom_z(2.47, 0)
    md.add(G.box((2.47, 0, z - 0.002), (0.120, 0.034, 0.010)), 1)
    md.add(rod([(2.47, 0, z), (2.475, 0, z - 0.045), (2.440, 0, z - 0.052)], [0.010, 0.009, 0.006], n=8), 1)
    # fuel-dump mast and the tail light body on the fin
    md.add(rod([(13.115, 0, 3.93), (13.150, 0, 3.93)], [0.020, 0.018], n=12), 0)
    return md


LOUVRE = (10.075, 10.365, 1.330, 1.725)      # s0, s1, z0, z1: the panel on 71-3046, open on 71-3048 and 71-3049


def louvre():
    """Air intake of the engine bay behind the wing, on both flanks, open: a dark opening in its frame with six slats that stand
    out of the skin. Closed it is a flush panel (panels.py); the model sinks this part into the skin (model.js)."""
    s0, s1, z0, z1 = LOUVRE
    md = G.MD()
    y = lambda s, z, out=0.0: G.fus_surface_y(s, z) + out                                                        # noqa: E731
    S = np.linspace(s0 + 0.012, s1 - 0.012, 5)
    Z = np.linspace(z0 + 0.012, z1 - 0.012, 9)
    md.add(_outward(G.grid(np.array([[(s, y(s, z, 0.0025), z) for z in Z] for s in S]))), 2)
    pitch = (z1 - z0 - 0.024) / 6
    for i in range(6):
        z = z0 + 0.012 + pitch * i
        for a, b in ((s0 + 0.014, (s0 + s1) / 2 - 0.006), ((s0 + s1) / 2 + 0.006, s1 - 0.014)):
            q = [[(s, y(s, z + 0.012, 0.001), z + 0.014), (s, y(s, z, 0.022), z + 0.044), (s, y(s, z, 0.020), z + 0.048), (s, y(s, z + 0.012, 0.001), z + 0.026)] for s in (a, b)]
            slat = G.grid(np.array(q), wrap=True, cap0=True, cap1=True)
            md.add(slat if _volume(slat) > 0 else slat.flipped(), 0)
    for a, b, c, d in ((s0, s1, z0, z0 + 0.012), (s0, s1, z1 - 0.012, z1), (s0, s0 + 0.012, z0, z1), (s1 - 0.012, s1, z0, z1), ((s0 + s1) / 2 - 0.006, (s0 + s1) / 2 + 0.006, z0, z1)):
        for u, v in zip(np.linspace(c, d, 9)[:-1], np.linspace(c, d, 9)[1:]) if d - c > .1 else ((c, d),):
            bar = G.grid(np.array([[(s, y(s, z, k), z) for z, k in ((u, 0.0), (u, 0.005), (v, 0.005), (v, 0.0))] for s in (a, b)]))
            md.add(_outward(bar), 0)
    md.add(md.mirrored())
    return md


def _outward(md):
    p = md.verts[list(md.faces[len(md.faces) // 2])]
    return md if np.cross(p[1] - p[0], p[2] - p[0])[1] > 0 else md.flipped()


def _mast(quad, half):
    """Swept blade with a lens section: (s, z) corners root front, root rear, tip rear, tip front."""
    (a, za), (b, zb), (c, zc), (d, zd) = quad
    rows = []
    for u in (0.0, 1.0):
        f, r, z0, z1 = a + (d - a) * u, b + (c - b) * u, za + (zd - za) * u, zb + (zc - zb) * u
        rows.append([(f + (r - f) * t, half * w, z0 + (z1 - z0) * t) for t, w in ((0, 0), (.12, .7), (.4, 1), (.75, .65), (1, .1), (.75, -.65), (.4, -1), (.12, -.7))])
    md = G.grid(np.array(rows), wrap=True, cap0=True, cap1=True)
    return md if _volume(md) > 0 else md.flipped()


def _plate(p, q, width):
    """Thin plate with rounded ends along (s, z) p -> q, `width` across."""
    r, n = width / 2, 7
    front = [(p[0] + r - r * math.sin(t), -r * math.cos(t)) for t in np.linspace(0, math.pi, n)]
    rear = [(q[0] - r + r * math.sin(t), r * math.cos(t)) for t in np.linspace(0, math.pi, n)]
    slope = (q[1] - p[1]) / (q[0] - p[0])
    md = G.grid(np.array([[(s, y, p[1] + slope * (s - p[0]) + dz) for s, y in front + rear] for dz in (-.004, .004)]), wrap=True, cap0=True, cap1=True)
    return md if _volume(md) > 0 else md.flipped()


BELLY_LAMPS = ((6.02, 0.325), (7.03, -0.325))


def _disc(ring_, out):
    P = [(s, y, G.fus_bottom_z(s, abs(y)) - out) for s, y in ring_]
    md = G.MD(P, [tuple(range(len(P)))])
    return md if _up(md) < 0 else md.flipped()


def _up(md):
    f = md.faces[len(md.faces) // 2]
    p = md.verts[list(f)]
    n = np.cross(p[1] - p[0], p[2] - p[0])
    return n[2]


def _lens_rows(grow=0.0, lift=0.0):
    rows = []
    for u in np.linspace(0, 1, 6):
        s = 7.775 - grow + (0.150 + 2 * grow) * u
        h = (0.020 + grow) * math.sin(math.pi * min(1, 0.12 + 0.88 * u) ** 0.7) ** 0.6 + 0.001
        rows.append([(s, 1.249 + lift + (0.012 + lift) * math.cos(t), 1.238 + h * math.sin(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, 7)])
    return np.array(rows)


def _lens_bezel(sd):
    g = G.grid(_lens_rows(0.004, -0.002), flip=True)
    return g if sd > 0 else g.mirrored()


def root_lens(sd):
    g = G.grid(_lens_rows(), flip=True)
    return g if sd > 0 else g.mirrored()
