"""The pilot's own chest and lap for the view down (the kit of crew_kit.py ends at shoulders and hips): flight suit, survival vest
with pockets, webbing of the harness with its fittings, oxygen hose, lap belt.

    chest = crew_chest.build(material, matrix, lap=matrix2)      # the material of a crew_kit part
    chest.parent = interior                                      # then crew_dress.dress(...)

matrix places the upper body: origin between the shoulder joints, x right, y ahead, z up along the spine. lap: origin between
the hip joints, y along the thighs. The head is the camera; everything ends at the collar."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

SUIT, VEST, FLAP = (0.118, 0.142, 0.083), (0.074, 0.086, 0.056), (0.086, 0.099, 0.064)
WEB, METAL, HOSE = (0.235, 0.222, 0.172), (0.33, 0.335, 0.34), (0.050, 0.053, 0.057)
LINING = (0.040, 0.043, 0.038)
P = 2.5
# height, half width, depth ahead, depth behind
BODY = np.array([(0.052, 0.062, 0.056, 0.058), (0.030, 0.076, 0.062, 0.066), (0.012, 0.118, 0.070, 0.074), (-0.010, 0.172, 0.086, 0.086),
                 (-0.050, 0.202, 0.108, 0.098), (-0.120, 0.206, 0.128, 0.108), (-0.200, 0.198, 0.136, 0.110), (-0.300, 0.184, 0.132, 0.110),
                 (-0.400, 0.176, 0.128, 0.110), (-0.500, 0.180, 0.122, 0.110)])
TO_LIMB = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))          # the spine along +Y, as crew_dress expects of limbs


def _body(z):
    r = BODY[::-1]
    return [float(np.interp(z, r[:, 0], r[:, k])) for k in (1, 2, 3)]


def front(x, z, off=0.0):
    w, f, _ = _body(z)
    u = min(0.985, abs(x) / (w + off))
    return Vector((x, (f + off) * (1 - u ** P) ** (1 / P), z))


class _Mesh:
    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.verts.layers.float_color.new('Color')

    def grid(self, rows, colour, closed=False, m=None, out=None):
        """out: a point inside, the faces turn away from it."""
        v = []
        for r in rows:
            v.append([self.bm.verts.new(m @ Vector(p) if m else p) for p in r])
            for q in v[-1]:
                q[self.col] = (*colour, 1)
        n, faces = len(rows[0]), []
        for a, b in zip(v[:-1], v[1:]):
            for j in range(n if closed else n - 1):
                faces.append(self.bm.faces.new((a[j], b[j], b[(j + 1) % n], a[(j + 1) % n])))
        for f in faces:
            f.smooth = True
            f.normal_update()
        if out is not None:
            c = m @ Vector(out) if m else Vector(out)
            if sum(f.normal.dot(f.calc_center_median() - c) for f in faces) < 0:
                bmesh.ops.reverse_faces(self.bm, faces=faces)

    def pad(self, centre, across, half, thick, colour, base=0.0, m=None, r=0.006):
        """Raised strip or pocket: `centre` is a line of (x, z) on the chest, `across` its direction sideways, half its half width.
        The rim falls to the cloth in a rounded edge, on all sides."""
        prof = [(-1.0, 0.0), (-1.0, 0.75), (-1 + r / half * 0.5, 1.0)] + [(t, 1.0) for t in np.linspace(-1 + r / half, 1 - r / half, 4 if half > 0.03 else 2)] + [(1 - r / half * 0.5, 1.0), (1.0, 0.75), (1.0, 0.0)]
        n = len(centre)
        rows = []
        for i, (x, z) in enumerate(centre):
            end = i in (0, n - 1)
            rows.append([front(x + across[0] * half * t, z + across[1] * half * t, base + thick * h) for t, h in prof])
            if end:
                low = [front(x + across[0] * half * t, z + across[1] * half * t, base) for t, _ in prof]
                rows.insert(0, low) if i == 0 else rows.append(low)
        self.grid(rows, colour, m=m, out=(0, 0, centre[n // 2][1]))

    def box(self, centre, axes, size, colour, m=None, ch=0.0015):
        """Chamfered block; axes: rows x, y, z."""
        b = bmesh.new()
        bmesh.ops.create_cube(b, size=1)
        for v in b.verts:
            v.co = Vector([c * s for c, s in zip(v.co, size)])
        bmesh.ops.bevel(b, geom=b.edges[:], offset=min(ch, min(size) * 0.45), segments=1, affect='EDGES')
        A = Matrix(axes).transposed()
        at = {}
        for v in b.verts:
            p = Vector(centre) + A @ v.co
            at[v] = self.bm.verts.new(m @ p if m else p)
            at[v][self.col] = (*colour, 1)
        flip = A.determinant() < 0
        for f in b.faces:
            vs = [at[v] for v in f.verts]
            self.bm.faces.new(vs[::-1] if flip else vs)
        b.free()

    def tube(self, path, radii, colour, sides=10, m=None):
        """radii: one, or one per point."""
        T = [(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized() for i in range(len(path))]
        u = T[0].orthogonal().normalized()
        for i, (p, t) in enumerate(zip(path, T)):
            u = (u - t * u.dot(t)).normalized()
            r = radii[i] if hasattr(radii, '__len__') else radii
            ring = [p + r * (math.cos(a) * u + math.sin(a) * t.cross(u)) for a in np.arange(sides) * math.tau / sides]
            if i:
                self.grid([last, ring], colour, True, m, (path[i - 1] + p) / 2)
            last = ring


def _spline(pts, n):
    pts = [Vector(p) for p in pts]
    pts = [2 * pts[0] - pts[1], *pts, 2 * pts[-1] - pts[-2]]
    out = []
    for t in np.linspace(0, len(pts) - 3 - 1e-9, n):
        i, u = int(t), t - int(t)
        a, b, c, d = pts[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    return out


def _axes(x, z):
    """Local axes on the chest: along the cloth sideways, out of it, up."""
    e = 0.004
    r = (front(x + e, z) - front(x - e, z)).normalized()
    up = (front(x, z + e) - front(x, z - e)).normalized()
    out = up.cross(r).normalized()
    return r, -out if out.y < 0 else out, up


def _upper(M, side):
    seg = 36
    rows = []
    for z in np.concatenate([np.linspace(0.052, -0.05, 8), np.linspace(-0.09, -0.50, 8)]):
        w, f, b = _body(z)
        fold = 0.0022 * math.sin(z * 95) * max(0, min(1, -z / 0.2))
        ring = []
        for j in range(seg):
            a = math.tau * j / seg
            c, s = math.cos(a), math.sin(a)
            ring.append(Vector(((w + fold) * math.copysign(abs(c) ** (2 / P), c), ((f if s > 0 else b) + fold) * math.copysign(abs(s) ** (2 / P), s), z)))
        rows.append(ring)
    M.grid(rows, SUIT, True, out=(0, 0, -0.2))
    ring = [Vector((0.066 * math.cos(a), 0.060 * math.sin(a) - 0.001, 0.048)) for a in np.linspace(0, math.tau, 25)]      # collar
    M.tube(ring, 0.0085, FLAP, 8)
    M.grid([[Vector((0.066 * k * math.cos(a), 0.060 * k * math.sin(a) - 0.001, z)) for a in np.arange(18) * math.tau / 18] for k, z in ((1.0, 0.046), (0.72, 0.030), (0.0, 0.024))], LINING, True, out=(0, 0, -0.2))      # who looks down into it sees no seat
    M.bm.verts.ensure_lookup_table()
    bmesh.ops.remove_doubles(M.bm, verts=M.bm.verts[-18:], dist=1e-6)                                                             # its middle is one point
    M.tube([front(0.0, z, 0.0012) for z in np.linspace(0.036, -0.085, 12)], 0.0028, FLAP, 6)                                     # zip of the suit
    for s in (-1, 1):
        # vest: two halves that meet at the middle, with a hem and two pockets each
        zs = np.linspace(-0.082, -0.400, 9)
        half = 0.078
        M.pad([(s * (0.004 + half), z) for z in zs], (s, 0), half, 0.0075, VEST)
        for z0, z1, w in ((-0.200, -0.275, 0.050), (-0.292, -0.385, 0.056)):
            M.pad([(s * 0.092, z) for z in np.linspace(z0, z1, 5)], (s, 0), w, 0.014, VEST, 0.007)
            M.pad([(s * 0.092, z) for z in np.linspace(z0 + 0.004, z0 - 0.026, 4)], (s, 0), w + 0.002, 0.0036, FLAP, 0.0205)
            r, o, up = _axes(s * 0.092, z0 - 0.018)
            M.box(front(s * 0.092, z0 - 0.018, 0.0250), (r, o, up), (0.014, 0.003, 0.010), METAL if z0 > -0.25 else FLAP)
        # harness: webbing over the shoulder, down the chest, adjuster and the release fitting on top of it
        way = lambda z: s * (0.088 + 0.012 * math.sin((z + 0.02) * 9))
        over = [Vector((s * 0.087, y, z)) for y, z in ((-0.075, 0.004), (-0.045, 0.024), (0.0, 0.033), (0.040, 0.026))]
        for dx, half, h0, h1, colour in ((0, 0.0215, 0.0062, 0.0116, WEB), (-0.013, 0.0017, 0.0112, 0.0123, FLAP), (0.013, 0.0017, 0.0112, 0.0123, FLAP)):
            rows = []
            for y0, y1, h in ((-1, -1, h0), (-1, -0.86, h1), (1, 0.86, h1), (1, 1, h0)):
                top = [p + Vector((dx + y1 * half, 0, h - 0.008)) for p in over]
                rows.append(top + [front(way(z) + dx + y1 * half, z, h) for z in np.linspace(-0.012, -0.330, 13)])
            M.grid(rows, colour, out=(s * 0.05, 0, -0.15))
        x, z = s * 0.0905, -0.040
        r, o, up = _axes(x, z)
        c = front(x, z, 0.0165)
        M.box(c, (r, o, up), (0.050, 0.010, 0.034), METAL, ch=0.003)
        M.box(c + o * 0.0065 - up * 0.004, (r, o, up), (0.034, 0.006, 0.016), HOSE, ch=0.002)
        for dx in (-0.0205, 0.0205):
            M.box(c + r * dx + o * 0.006, (r, o, up), (0.007, 0.004, 0.030), METAL, ch=0.0012)
        r, o, up = _axes(s * 0.098, -0.168)
        c = front(s * 0.098, -0.168, 0.0145)
        for dz in (-0.011, 0.0, 0.011):
            M.box(c + up * dz, (r, o, up), (0.052, 0.0055, 0.0055), METAL)
        for dx in (-0.026, 0.026):
            M.box(c + r * dx, (r, o, up), (0.005, 0.0055, 0.028), METAL)
    # chest strap with its snap
    M.pad([(x, -0.128) for x in np.linspace(-0.080, 0.080, 15)], (0, 1), 0.0130, 0.0030, WEB, 0.0092, r=0.003)
    r, o, up = _axes(0, -0.128)
    c = front(0, -0.128, 0.0145)
    M.box(c, (r, o, up), (0.044, 0.008, 0.032), METAL, ch=0.003)
    M.box(c + o * 0.005, (r, o, up), (0.022, 0.005, 0.014), HOSE, ch=0.0015)
    # oxygen hose from its connector on the strap down to the seat, corrugated; the lead of the headset beside it
    x = side * 0.100
    q = front(x, -0.098, 0.020)
    r, o, up = _axes(x, -0.098)
    M.box(q, (r, o, up), (0.032, 0.022, 0.044), HOSE, ch=0.005)
    M.box(q + o * 0.012, (r, o, up), (0.018, 0.004, 0.026), METAL)
    way = _spline([q - up * 0.018 + o * 0.002, q - up * 0.048 + o * 0.012, front(side * 0.132, -0.200, 0.034), front(side * 0.162, -0.300, 0.026), Vector((side * 0.205, 0.045, -0.395)), Vector((side * 0.225, -0.030, -0.440))], 40)
    M.tube(way, [0.0125 + 0.0018 * (i % 2) for i in range(40)], HOSE, 10)
    M.tube([p + Vector((side * -0.018, 0.003 * math.sin(i * 0.5), 0.002)) for i, p in enumerate(way[::3])], 0.0026, HOSE, 5)


def _lap(M, m):
    """Hips and the tops of the thighs, over the open ends of the kit's legs, and the lap belt."""
    seg = 26
    rows = []
    for y, w, up, dn in ((-0.10, 0.150, 0.085, 0.09), (-0.04, 0.184, 0.112, 0.10), (0.02, 0.192, 0.112, 0.10), (0.07, 0.186, 0.098, 0.10), (0.105, 0.170, 0.070, 0.09)):
        ring = []
        for j in range(seg):
            a = math.tau * j / seg
            c, s = math.cos(a), math.sin(a)
            ring.append(Vector((w * math.copysign(abs(c) ** 0.8, c), y, (up if s > 0 else dn) * math.copysign(abs(s) ** 0.8, s))))
        rows.append(ring)
    M.grid(rows, SUIT, True, m, (0, 0, 0))
    for s in (-1, 1):
        path = [Vector((s * x, y, z)) for x, y, z in ((0.098, 0.00, 0.0), (0.104, 0.06, 0.002), (0.112, 0.12, 0.006), (0.120, 0.18, 0.012))]
        M.tube(path, (0.104, 0.102, 0.098, 0.092), SUIT, 18, m)
    belt = lambda x: Vector((x, 0.062 - 1.1 * x * x, 0.118 - 0.9 * x * x - 5 * x ** 4))
    rows = []
    for d, h in ((-0.022, 0.0), (-0.0215, 0.004), (0.0, 0.0048), (0.0215, 0.004), (0.022, 0.0)):
        rows.append([belt(x) + Vector((0, d * 0.94, h - d * 0.30)) for x in np.linspace(-0.185, 0.185, 17)])
    M.grid(rows, WEB, m=m, out=(0, 0, 0))
    I = ((1, 0, 0), (0, 0.95, -0.30), (0, 0.30, 0.95))
    M.box(belt(0) + Vector((0, 0, 0.008)), I, (0.074, 0.056, 0.011), METAL, m, 0.004)
    M.box(belt(0) + Vector((0, 0.002, 0.015)), I, (0.036, 0.040, 0.006), HOSE, m, 0.002)
    for s in (-1, 1):
        M.box(belt(s * 0.094) + Vector((0, 0, 0.0065)), I, (0.010, 0.056, 0.007), METAL, m)
        M.box(belt(s * 0.124) + Vector((0, 0, 0.0055)), I, (0.010, 0.056, 0.007), METAL, m)


def build(material, matrix, lap, hose=1, nod=0.0):
    """hose: the side on which the oxygen hose hangs, 1 right. nod: slope of the neckline, for a pilot who leans far back and
    holds the head upright: the front of the collar goes down with the chin and stays clear of the near plane."""
    M = _Mesh()
    _upper(M, hose)
    step = lambda t: (lambda k: k * k * (3 - 2 * k))(max(0.0, min(1.0, t)))
    for v in M.bm.verts if nod else ():                                  # (the harness on the shoulders stays where it is)
        v.co.z -= nod * max(0.0, v.co.y + 0.061) * step((v.co.z + 0.03) / 0.075) * step((0.070 - abs(v.co.x)) / 0.025)
    _lap(M, matrix.inverted() @ lap)
    M.bm.normal_update()
    me = bpy.data.meshes.new('crew_chest')
    M.bm.to_mesh(me)
    M.bm.free()
    me.transform(TO_LIMB)
    me.set_sharp_from_angle(angle=math.radians(50))
    me.materials.append(material)
    o = bpy.data.objects.new('crew_chest', me)
    bpy.context.scene.collection.objects.link(o)
    o.matrix_world = matrix @ TO_LIMB.inverted()
    return o


BAND = 0.09                                       # the last piped edge of an upper arm lies this far below its end (crew_dress.py)


def shoulders(material, matrix, arms):
    """The kit's upper arms end in a cap that stands beside the neck: it goes, and from its last seam on this carries the arm over
    the joint, down and into the vest. arms: (elbow, shoulder, object) for each side, as given to and made by crew_kit.upper_arm;
    matrix: that of the chest. Before crew_dress.dress."""
    M, back, seg = _Mesh(), matrix.inverted(), 20
    cloth = M.bm.loops.layers.uv.new('cloth')                            # its own unwrap: folds run round it as round the arm
    for elbow, joint, arm in arms:
        a, b = back @ Vector(elbow), back @ Vector(joint)
        d, s = (b - a).normalized(), math.copysign(1, b.x)
        end = max(v.co.y for v in arm.data.vertices)
        arm.data['end'] = end                                            # crew_dress measures its seams from there
        bm = bmesh.new()
        bm.from_mesh(arm.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > end - BAND + 0.0045], context='VERTS')
        bm.to_mesh(arm.data)
        bm.free()
        seam, inner = a + d * (end - BAND), Vector((s * 0.085, 0.004, -0.066))
        # a short round bend from the arm's direction to that of the vest, then straight in
        p, goal = seam + d * 0.012, (inner - seam - d * 0.024).normalized()
        about, angle = d.cross(goal).normalized(), d.angle(goal)
        path = [(seam - d * 0.022, d, 0.0735, 0.0), (seam - d * 0.004, d, 0.0766, 0.0), (p, d, 0.0770, 0.0)]          # (place, direction, radius, turn); level where it leaves the sleeve: a slope there faces ahead, away from the light
        for i in range(1, 9):
            t = Matrix.Rotation(angle * (i - 0.5) / 8, 3, about) @ d
            p = p + t * 0.021 * angle / 8
            path.append((p, Matrix.Rotation(angle * i / 8, 3, about) @ d, 0.0770 - 0.0165 * (i / 8) ** 1.1, angle / 8))
        t = (inner - p).normalized()
        c = p.lerp(inner, 0.42)
        path.append((c, t, 0.0550, 0.0))
        path.append((inner, t, 0.046, 0.0))
        rows, skirt, u, far, last = [], [], d.orthogonal(), [], 0.0
        for i, (p, t, r, turn) in enumerate(path):
            u = (u - t * u.dot(t)).normalized()
            v = t.cross(u)
            last += (p - path[i - 1][0]).length + 0.6 * r * turn if i else 0.0             # (the outside of the bend is the side one sees)
            rows.append([p + (u * math.cos(x) + v * math.sin(x)) * r for x in np.arange(seg) * math.tau / seg])
            far.append(last)
        # the shoulder is thinner than the arm: on the inside of the bend the arm's end closes over it
        p, t, r, _ = path[2]
        hinge = about.cross(d)
        for ahead, k in ((0.013, 0.0745), (0.023, 0.0650), (0.028, 0.0500)):
            ring = []
            for q in rows[2]:
                side = (q - p) / r
                w = max(0.0, min(1.0, side.dot(hinge) * 2.2 + 0.3))
                ring.append(q + (d * ahead + side * (k - r)) * w)
            skirt.append(ring)
        n0, f0 = len(M.bm.verts), len(M.bm.faces)
        M.grid(rows, SUIT, True, out=path[6][0])
        M.grid([rows[2], *skirt], SUIT, True, out=path[2][0])
        far += [far[2] + ahead for ahead in (0.0, 0.013, 0.025, 0.041)]
        M.bm.verts.index_update()
        M.bm.faces.ensure_lookup_table()
        for f in M.bm.faces[f0:]:
            at = [divmod(l.vert.index - n0, seg) for l in f.loops]
            wrap = max(q for _, q in at) - min(q for _, q in at) > 1
            for l, (row, q) in zip(f.loops, at):
                l[cloth].uv = ((q + seg if wrap and q == 0 else q) / seg * 3, far[row] / 0.17 + 0.31 * s)
    bmesh.ops.delete(M.bm, geom=[f for f in M.bm.faces if f.calc_area() < 1e-8], context='FACES')
    M.bm.normal_update()
    me = bpy.data.meshes.new('crew_shoulders')
    M.bm.to_mesh(me)
    M.bm.free()
    me.set_sharp_from_angle(angle=math.radians(60))
    me.materials.append(material)
    o = bpy.data.objects.new('crew_shoulders', me)
    bpy.context.scene.collection.objects.link(o)
    o.matrix_world = matrix
    return o
