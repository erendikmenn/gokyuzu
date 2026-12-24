"""Building blocks of the F-22 cockpit (cockpit.py, ckhood.py, cksides.py): panel coordinates in the world, parts with their
place in the art atlas (UV layer 'art'), boxes, tubes, screws, controls. Layout: cklayout.py."""
import math

import bmesh
import numpy as np
from mathutils import Matrix, Vector

import cklayout as L
import geom as G
from geom import Y


def W(x, s, z):
    return Vector((x, Y(s), z))


def FP(facet, u, w, d=0.0):
    x, s, z = L.facet_point(facet, u, w, d)
    return W(x, s, z)


def FAX(facet):
    ex, ew, en = L.facet_axes(facet)
    f = lambda v: Vector((v[0], -v[1], v[2])).normalized()     # (x, s, z) -> world (x, y, z)
    return f(ex), f(ew), f(en)


# ------------------------------------------------------------------------------------------------ UV helpers
def uv_layer(bm):
    return bm.loops.layers.uv.get('art') or bm.loops.layers.uv.new('art')


def uv_planar(bm, faces, origin, ex, ey, Wm, Hm, region, flip_u=False, flip_v=False):
    """Project faces onto the plane (origin, ex, ey) covering Wm x Hm metres -> atlas region."""
    uv = uv_layer(bm)
    u0, v0, u1, v1 = L.region_uv(region)
    o, ex, ey = Vector(origin), Vector(ex), Vector(ey)
    for f in faces:
        for l in f.loops:
            p = l.vert.co - o
            a = min(1.0, max(0.0, p.dot(ex) / Wm))
            b = min(1.0, max(0.0, p.dot(ey) / Hm))
            if flip_u:
                a = 1 - a
            if flip_v:
                b = 1 - b
            l[uv].uv = (u0 + (u1 - u0) * a, v0 + (v1 - v0) * b)


def uv_patch(bm, faces, name):
    uv = uv_layer(bm)
    u0, v0, u1, v1 = L.region_uv('patch_' + name)
    c = ((u0 + u1) / 2, (v0 + v1) / 2)
    for f in faces:
        for l in f.loops:
            l[uv].uv = c


class Part:
    """Accumulates geometry with 'art' UVs; each add_* call assigns UVs to the newly created faces."""

    def __init__(self):
        self.bm = bmesh.new()
        uv_layer(self.bm)

    def new_faces(self, fn):
        fs = G.added(self.bm, lambda: fn(self.bm))
        for f in fs:
            f.normal_update()
        return fs

    def patch(self, fn, name):
        fs = self.new_faces(fn)
        uv_patch(self.bm, fs, name)
        return fs


def rbox(bm, center, size, rot=None, bevel=0.0, segs=1, mat=0):
    vs, fs = G.bm_box(bm, center, size, rot=rot, mat=mat)
    if bevel > 0:
        edges = list(dict.fromkeys(e for f in fs for e in f.edges))
        bmesh.ops.bevel(bm, geom=edges + vs, offset=bevel, segments=segs, affect='EDGES', profile=0.5)
    return fs


def frame_rot(ex, ey, ez):
    return Matrix((ex, ey, ez)).transposed()


def facet_box(bm, facet, u, w, su, sw, d0, d1, bevel=0, segs=1):
    """Box on a facet: centre (u, w), size (su, sw), from d0 to d1 along the facet normal."""
    ex, ew, en = FAX(facet)
    c = FP(facet, u, w, (d0 + d1) / 2)
    return rbox(bm, c, (su, sw, d1 - d0), frame_rot(-ex if facet == 'L' else ex, ew, en), bevel, segs)


def tube(P, points, radius, patch, hint=(0, 0, 1), sides=8):
    """Continuous cross sections keep the rounded trim smooth around bends."""
    pts = [Vector(p) for p in points]
    rows = []
    for i, pt in enumerate(pts):
        along = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
        u = (Vector(hint) - along * along.dot(Vector(hint))).normalized()
        v = u.cross(along)
        rows.append([pt + radius * (u * math.cos(a) + v * math.sin(a))
                     for a in np.linspace(0, math.tau, sides, endpoint=False)])
    P.patch(lambda b: G.bm_grid(b, np.array(rows), closed_v=True), patch)


def spline(points, n):
    """n points at even spacing on a Catmull-Rom curve through the given ones."""
    q = np.array([tuple(p) for p in points], float)
    q = np.vstack([2 * q[0] - q[1], q, 2 * q[-1] - q[-2]])
    fine = []
    for k in range(1, len(q) - 2):
        p0, p1, p2, p3 = q[k - 1:k + 3]
        t = np.linspace(0, 1, 24, endpoint=k == len(q) - 3)[:, None]
        fine.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t**2 + (3 * p1 - p0 - 3 * p2 + p3) * t**3))
    fine = np.vstack(fine)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))]
    at = np.linspace(0, d[-1], n)
    return np.stack([np.interp(at, d, fine[:, k]) for k in range(3)], 1)


def box(P, center, size, patch, rot=None, bevel=0.0, segs=1):
    return P.patch(lambda b: rbox(b, Vector(center), size, rot, bevel, segs), patch)


def rod(P, p0, p1, r, patch, r1=None, seg=12, foot=True):
    """foot=False: no lid at p0, where it stands on something."""
    return P.patch(lambda b: G.bm_cylinder(b, Vector(p0), Vector(p1), r, r if r1 is None else r1, seg=seg, cap0=foot), patch)


def ring(P, center, axis, R, r, patch, seg=20, rseg=6):
    return P.patch(lambda b: G.bm_torus(b, Vector(center), axis, R, r, seg, rseg), patch)


def across(n):
    """A unit vector square to n."""
    n = Vector(n).normalized()
    a = n.cross(Vector((0, 0, 1)))
    return (a if a.length > 0.2 else n.cross(Vector((0, 1, 0)))).normalized()


def screw(P, p, n, r=0.0045, patch='steel', slot=True):
    """Slotted head; the bake shades its rim."""
    p, n = Vector(p), Vector(n).normalized()
    P.patch(lambda b: G.bm_cylinder(b, p, p + n * 0.0016, r, r * 0.82, seg=8, cap0=False), patch)
    if slot:
        a = (across(n) + n.cross(across(n)) * (0.4 + 7 * (p.y % 0.1))).normalized() * r * 0.75
        c, t = p + n * 0.00175, n.cross(a).normalized() * r * 0.16
        P.patch(lambda b: G.bm_poly(b, [c - a - t, c + a - t, c + a + t, c - a + t]), 'black')


def plate(P, origin, ex, ey, w, h, thick, region, side='black', bevel=0.0018, segs=1, inset=0.0):
    """A plate with bevelled edges standing `thick` above its origin corner; `region` covers its face."""
    ex, ey = Vector(ex).normalized(), Vector(ey).normalized()
    n = ex.cross(ey)
    o = Vector(origin)
    fs = P.new_faces(lambda b: rbox(b, o + ex * w / 2 + ey * h / 2 + n * thick / 2, (w - 2 * inset, h - 2 * inset, thick), frame_rot(ex, ey, n), bevel, segs))
    front = [f for f in fs if f.normal.dot(n) > 0.9]
    if region.startswith('patch:'):
        uv_patch(P.bm, fs, region[6:])
    else:
        uv_patch(P.bm, fs, side)
        uv_planar(P.bm, front, o, ex, ey, w, h, region)
    return fs


def sweep(P, frames, section, patches, closed=False, flip=False):
    """Drives a section [(a, b), ...] along frames [(origin, A, B), ...]; patches: one name for all sides or one per side.
    Sides do not share corners, so every edge of the section stays sharp for the bake. flip: for mirrored frames, whose
    faces would look into the section (the material is one-sided)."""
    rows = [[o + A * a + B * b for a, b in section] for o, A, B in frames]
    n = len(section) if closed else len(section) - 1
    for k in range(n):
        j = (k + 1) % len(section)
        name = patches if isinstance(patches, str) else patches[k]
        if name:
            P.patch(lambda b: G.bm_grid(b, np.array([[r[k], r[j]] for r in rows]), flip=flip), name)


def control(P, p, n, xa, kind):
    """Knobs, toggles, guards and breakers of the panels. xa: across, as read from the seat."""
    n, xa = Vector(n).normalized(), Vector(xa).normalized()
    yv = n.cross(xa).normalized()
    if kind.startswith('knob'):
        r = 0.0115 if kind == 'knob' else 0.0078
        rod(P, p, p + n * 0.002, r * 1.12, 'black', seg=12, foot=False)
        rings = []
        for h, radius in ((0.001, r), (0.010, r * 0.94), (0.0125, r * 0.80)):         # fluted skirt: light catches it without a normal map
            rings.append([p + n * h + (radius * (1 if j % 3 else 0.88)) * (xa * math.cos(j * math.tau / 15) + yv * math.sin(j * math.tau / 15)) for j in range(15)])
        P.patch(lambda b: G.bm_grid(b, np.array(rings), closed_v=True, flip=True), 'grip')
        P.patch(lambda b: G.bm_poly(b, rings[-1]), 'black')
        rod(P, p + n * 0.0124, p + n * 0.0136, r * 0.60, 'gray', r * 0.55, seg=12, foot=False)
        a = 0.9 + 60 * (abs(p.x) + abs(p.y)) % 4.2
        d = xa * math.cos(a) + yv * math.sin(a)
        box(P, p + n * 0.0137 + d * r * 0.34, (r * 0.78, 0.0018, 0.0008), 'key', frame_rot(d, n.cross(d), n))
    elif kind.startswith('toggle'):
        rod(P, p, p + n * 0.0016, 0.0088, 'steel', seg=6, foot=False)
        rod(P, p + n * 0.001, p + n * 0.007, 0.0058, 'metal', 0.0050, seg=10, foot=False)
        tip = p + n * 0.026 + yv * (0.008 if int(abs(p.x + p.y) * 1000) % 3 else -0.008)
        rod(P, p + n * 0.006, tip, 0.0019, 'chrome', 0.0030, seg=7, foot=False)
        rod(P, tip - n * 0.001, tip + n * 0.003, 0.0034, 'chrome', 0.0024, seg=8)
        if kind == 'toggle_g':
            for k in (-1, 1):
                tube(P, [p + xa * k * 0.0115 + yv * y + n * z for y, z in ((-0.015, 0), (-0.015, 0.012), (-0.011, 0.022), (0.010, 0.022), (0.015, 0.016), (0.015, 0))],
                     0.0016, 'red', hint=xa, sides=6)
            box(P, p + n * 0.0225 - yv * 0.001, (0.024, 0.021, 0.0016), 'red', frame_rot(xa, yv, n), 0.0006)
    elif kind == 'breaker':
        rod(P, p, p + n * 0.0022, 0.0062, 'steel', seg=10, foot=False)
        rod(P, p + n * 0.002, p + n * 0.0085, 0.0042, 'black', 0.0036, seg=9, foot=False)
        rod(P, p + n * 0.0084, p + n * 0.0090, 0.0024, 'key', seg=6, foot=False)




EYE_W = W(*L.EYE)


def grid(P, rows, patch, toward=EYE_W, closed_v=False):
    """Open surface through rows of points, its front to `toward` (a point) whatever the order of the rows."""
    fs = P.patch(lambda b: G.bm_grid(b, np.array([[tuple(p) for p in r] for r in rows]), closed_v=closed_v), patch)
    if sum(f.normal.dot(Vector(toward) - f.calc_center_median()) * f.calc_area() for f in fs) < 0:
        for f in fs:
            f.normal_flip()
    return fs


def key(P, c, ex, ey, n, size=0.0112, patch='key'):
    """Flush push button: a dark well and a low cap with rounded edges."""
    rot = frame_rot(ex, ey, n)
    e = size / 2 + 0.0021
    P.patch(lambda b: G.bm_poly(b, [c + n * 0.0006 + rot @ Vector((x * e, y * e, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]), 'black')
    return P.patch(lambda b: rbox(b, c + n * 0.0014, (size, size, 0.0030), rot, 0.0011), patch)
