"""Mesh building blocks of the weapon models: bodies of revolution, fins, lofted boxes; colour lives in the vertices.

Own frame of a store: s metres aft of its nose, x right, z up. Blender: nose +Y, so (x, s, z) -> (x, -s, z).
One colour attribute and one material for everything: a whole load of weapons draws with one material and no texture.
"""
import math

import bmesh
import bpy


def srgb(h):
    """'#rrggbb' -> linear RGBA."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


class Shape:
    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def _add(self, verts, faces, colour):
        k = len(self.v)
        self.v += verts
        for i, f in enumerate(faces):
            self.f.append(tuple(k + j for j in f))
            self.c.append(colour[i] if isinstance(colour, list) else colour)

    def revolve(self, rings, seg=20, x=0.0, z=0.0, close=True):
        """rings: [(s, r, colour of the band that follows)]; r = 0 ends in a point."""
        verts, faces, cols, at = [], [], [], []
        for s, r, _ in rings:
            at.append(len(verts))
            n = 1 if r <= 1e-6 else seg
            for i in range(n):
                a = 2 * math.pi * (i + 0.5) / seg
                verts.append((x + r * math.sin(a), s, z + r * math.cos(a)))
        for k in range(len(rings) - 1):
            a, b = at[k], at[k + 1]
            pa, pb = rings[k][1] <= 1e-6, rings[k + 1][1] <= 1e-6
            for i in range(seg):
                j = (i + 1) % seg
                if pa and pb:
                    continue
                faces.append((a, b + i, b + j) if pa else (a + i, b, a + j) if pb else (a + i, b + i, b + j, a + j))
                cols.append(rings[k][2])
        if close:
            for k in (0, len(rings) - 1):
                if rings[k][1] > 1e-6:
                    faces.append(tuple(at[k] + i for i in range(seg)))
                    cols.append(rings[min(k, len(rings) - 2)][2])
        self._add(verts, faces, cols)
        return self

    def fin(self, angle, root, tip, r0, r1, t0, t1, colour, x=0.0, z=0.0):
        """A fin at `angle` (deg, 0 = up, 90 = right) with sharp edges: root/tip = (leading, trailing) s; thickness t0 -> t1."""
        a = math.radians(angle)
        out, side = (math.sin(a), math.cos(a)), (math.cos(a), -math.sin(a))
        verts = []
        for (le, te), r, t in ((root, r0, t0), (tip, r1, t1)):
            w = te - le
            for q, h in ((0, 0), (0.22, 0.5), (0.80, 0.5), (1, 0.08), (1, -0.08), (0.80, -0.5), (0.22, -0.5)):
                verts.append((x + out[0] * r + side[0] * h * t, le + q * w, z + out[1] * r + side[1] * h * t))
        n = 7
        faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n)), tuple(range(n))]
        self._add(verts, faces, colour)
        return self

    def loft(self, sections, colour):
        """sections: [(s, [(x, z), ...])], the same number of points in each; both ends closed."""
        n = len(sections[0][1])
        verts = [(x, s, z) for s, poly in sections for x, z in poly]
        faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
                 for k in range(len(sections) - 1) for i in range(n)]
        faces += [tuple(range(n)), tuple((len(sections) - 1) * n + i for i in range(n))]
        self._add(verts, faces, colour)
        return self

    def box(self, s0, s1, x0, x1, z0, z1, colour):
        p = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
        return self.loft([(s0, p), (s1, p)], colour)

    def add(self, other, x=0.0, s=0.0, z=0.0, roll=0.0):
        a = math.radians(roll)
        ca, sa = math.cos(a), math.sin(a)
        self._add([(x + px * ca + pz * sa, s + ps, z - px * sa + pz * ca) for px, ps, pz in other.v], other.f, list(other.c))
        return self

    def object(self, name, material, origin_s=0.0, sharp=32):
        me = bpy.data.meshes.new(name)
        me.from_pydata([(x, origin_s - s, z) for x, s, z in self.v], [], self.f)
        col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        for p in me.polygons:
            for li in p.loop_indices:
                col.data[li].color = self.c[p.index]
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < math.radians(sharp)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(material)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        return o


def ogive(length, r, n, colour, tip=0.0, s0=0.0):
    """Tangent ogive from a tip radius to r, denser towards the point: the usual shape of a radome."""
    rho = (r * r + length * length) / (2 * r)
    out = [(s0, 0.0, colour)]
    for i in range(1, n + 1):
        x = length * (i / n) ** 1.6
        y = math.sqrt(max(0.0, rho * rho - (length - x) ** 2)) + r - rho
        out.append((s0 + x, max(y, tip * min(1.0, (i / 2) ** 0.5)), colour))
    return out


def seams(rings, at, colour, w=0.004):
    """Panel joints: a thin dark ring at each s of `at`, on the profile as it is there."""
    out = list(rings)
    for s in at:
        for k in range(len(out) - 1):
            (s0, r0, c), (s1, r1, _) = out[k], out[k + 1]
            if s0 <= s and s + w <= s1:
                r = lambda x: r0 + (r1 - r0) * (x - s0) / (s1 - s0)
                out[k + 1:k + 1] = [(s, r(s), colour), (s + w, r(s + w), c)]
                break
    return out
