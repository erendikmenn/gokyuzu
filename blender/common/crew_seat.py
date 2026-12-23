"""What a pilot sees of the own seat beside and behind the shoulders: sewn cushions, painted metal with its fittings.
Drawn with the crew's cloth (crew_dress.py), so it adds no draw, and the weave stays sharp a hand's breadth from the eye, where the
atlas of a cockpit has one texel for every 1.6 mm.

    M = Seat()                                        # x right, y out of the back towards the pilot, z up along it
    M.cushion(...), M.plate(...), ...
    seat = M.build('crew_seat', material, matrix)     # the material of a crew_kit part
    seat.parent = interior                            # then crew_dress.dress(...)"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector

from crew_chest import _Mesh

THREAD = (0.40, 0.385, 0.32)
STEEL, FRAME, BLACK = (0.27, 0.28, 0.285), (0.070, 0.077, 0.082), (0.026, 0.027, 0.029)
I = ((1, 0, 0), (0, 1, 0), (0, 0, 1))


class Seat(_Mesh):
    def __init__(self):
        super().__init__()
        self.bare = self.bm.faces.layers.int.new('plain')             # no weave on it: paint, metal

    def plain(self, make, *a, **k):
        before = set(self.bm.faces)
        make(*a, **k)
        for f in self.bm.faces:
            if f not in before:
                f[self.bare] = 1

    def turned(self, matrix, make, *a, **k):
        """What `make` adds, in other axes."""
        before = set(self.bm.verts)
        make(*a, **k)
        for v in self.bm.verts:
            if v not in before:
                v.co = matrix @ v.co

    # ------------------------------------------------------------------ sewn
    def cushion(self, x, z, y0, thick, colour, across=(), along=(), r=0.013, groove=0.0055, piping=None, thread=0.0, crown=0.0):
        """Rounded block on the plane y0 over x = (x0, x1), z = (z0, z1), with seams: `across` at these x, `along` at these z.
        thread: the stitches beside them show from this z up; None: no stitches."""
        def line(a, b, seams):
            pts = [(a, 0.0), (a, 0.62), (a + r * 0.3, 0.90), (a + r, 1.0)]
            for s in sorted(seams):
                pts += [(s - 0.0075, 1.0), (s - 0.0028, 1 - 0.6 * groove / thick), (s, 1 - groove / thick), (s + 0.0028, 1 - 0.6 * groove / thick), (s + 0.0075, 1.0)]
            pts += [(b - r, 1.0), (b - r * 0.3, 0.90), (b, 0.62), (b, 0.0)]
            out = []                                                    # wide fields get points of their own: shade and crown
            for p, q in zip(pts, pts[1:]):
                n = max(1, round((q[0] - p[0]) / 0.055))
                out += [(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n) for i in range(n)]
            return out + [pts[-1]]
        cx, cz, hx, hz = (x[0] + x[1]) / 2, (z[0] + z[1]) / 2, (x[1] - x[0]) / 2, (z[1] - z[0]) / 2
        px, pz = 2 * hx / 0.020, 2 * hz / 0.020                          # corners of about 1 cm

        def at(u, v, h):
            u, v = (u - cx) / hx, (v - cz) / hz
            k = max(1.0, (abs(u) ** px + abs(v) ** pz) ** (1 / min(px, pz)))
            u, v = u / k, v / k
            return Vector((cx + u * hx, y0 + thick * h + crown * (1 - u * u) * (1 - v * v), cz + v * hz))
        rows = [[at(u, v, min(hu, hv)) for u, hu in line(*x, across)] for v, hv in line(*z, along)]
        self.grid(rows, colour, out=(cx, y0 - 0.05, cz))
        if thread is not None:
            top = lambda u, v: at(u, v, 1.0) + Vector((0, 0.0007, 0))
            for s in across:
                for d in (-0.0105, 0.0105):
                    self._stitch([top(s + d, v) for v in np.arange(max(thread, z[0] + r), z[1] - r, 0.009)], (1, 0, 0))
            for s in along:
                for d in (-0.0105, 0.0105):
                    self._stitch([top(u, s + d) for u in np.arange(x[0] + r, x[1] - r, 0.009)], (0, 0, 1))
        if piping:
            n = 24
            ring = []
            for i in range(n + 1):
                a = math.tau * i / n
                c, s = math.cos(a), math.sin(a)
                k = (abs(c) ** px + abs(s) ** pz) ** (-1 / min(px, pz))
                ring.append(Vector((cx + c * k * (hx - 0.0015), y0 + thick * 0.80, cz + s * k * (hz - 0.0015))))
            self.tube(ring, 0.0034, piping, 4)

    def _stitch(self, pts, wide):
        w = Vector(wide) * 0.00065
        for p, q in zip(pts[:-1], pts[1:]):
            q = p.lerp(q, 0.62)
            self.grid([[p - w, p + w], [q - w, q + w]], THREAD, out=p - Vector((0, 1, 0)))

    # ------------------------------------------------------------------ metal
    def plate(self, centre, size, colour, ch=0.002, axes=I):
        self.plain(self.box, centre, axes, size, colour, ch=ch)

    def rivet(self, p, r=0.0034, colour=STEEL, n=6):
        ring = lambda k, h: [self.bm.verts.new((p[0] + r * k * math.cos(t), p[1] + r * h, p[2] + r * k * math.sin(t))) for t in -np.arange(n) * math.tau / n]
        a, b = ring(1.0, -0.1), ring(0.72, 0.42)
        for v in a + b:
            v[self.col] = (*colour, 1)
        for f in [self.bm.faces.new(b)] + [self.bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]:
            f[self.bare], f.smooth = 1, True

    def bolt(self, p, r=0.0085, n=10):
        """Washer, hexagon head, its socket."""
        p = Vector(p)
        ring = lambda k, h, m=n: [p + Vector((r * k * math.cos(t), h * r, r * k * math.sin(t))) for t in np.arange(m) * math.tau / m]
        self.plain(self.grid, [ring(1.0, -0.1), ring(0.96, 0.22), ring(0.70, 0.22)], STEEL, True, None, tuple(p - Vector((0, r, 0))))
        self.plain(self.grid, [ring(0.66, 0.2, 6), ring(0.62, 0.72, 6), ring(0.34, 0.74, 6)], STEEL, True, None, tuple(p - Vector((0, r, 0))))
        self.plain(self.grid, [ring(0.34, 0.74, 6), ring(0.02, 0.42, 6)], BLACK, True, None, tuple(p - Vector((0, r, 0))))

    def quad(self, pts, colour):
        """Paint on a face that looks along +y: four corners."""
        a, b, c, d = (Vector(p) for p in pts)
        self.plain(self.grid, [[a, b], [d, c]], colour, False, None, tuple((a + c) / 2 - Vector((0, 1, 0))))

    def label(self, x, z, y, colour, lines=0, ink=(0.62, 0.61, 0.57), rim=True):
        """Placard over x, z on the plane y, with its border and `lines` of print along its long side."""
        q = lambda x0, x1, z0, z1, h, c: self.quad(((x0, y + h, z0), (x1, y + h, z0), (x1, y + h, z1), (x0, y + h, z1)), c)
        (x0, x1), (z0, z1) = x, z
        if rim:
            q(x0, x1, z0, z1, 0.0006, ink)
            x0, x1, z0, z1 = x0 + 0.0012, x1 - 0.0012, z0 + 0.0012, z1 - 0.0012
        q(x0, x1, z0, z1, 0.0010, colour)
        tall = z1 - z0 > x1 - x0
        a0, a1, b0, b1 = (z0, z1, x0, x1) if tall else (x0, x1, z0, z1)
        for i in range(lines):
            b = b0 + (b1 - b0) * (i + 0.5) / lines
            t = (b1 - b0) / lines * 0.20
            at = a0 + (a1 - a0) * 0.10
            for w in ((0.30, 0.16, 0.24), (0.18, 0.38), (0.26, 0.20, 0.14))[i % 3]:                    # words
                e = at + (a1 - a0) * w
                q(*((b - t, b + t, at, e) if tall else (at, e, b - t, b + t)), 0.0014, ink)
                at = e + (a1 - a0) * 0.045

    def stripes(self, x, z, y, n=6, a=(0.50, 0.36, 0.035), b=(0.022, 0.022, 0.024)):
        """Warning stripes on a strip that stands along z."""
        (x0, x1), (z0, z1), w = x, z, x[1] - x[0]
        self.quad(((x0, y + 0.0006, z0), (x1, y + 0.0006, z0), (x1, y + 0.0006, z1), (x0, y + 0.0006, z1)), b)
        step = (z1 - z0 - w) / (n - 0.5)
        for i in range(n):
            s = z0 + i * step
            self.quad(((x0, y + 0.0010, s), (x1, y + 0.0010, s + w), (x1, y + 0.0010, s + w + step / 2), (x0, y + 0.0010, s + step / 2)), a)

    def rim(self, loops, looks, colour, n=6):
        """A frame: rectangular rings (half width, z0, z1, y) joined in turn, n points a side. looks: where each strip looks,
        'front', 'in' (the reveal) or 'out'."""
        def ring(hx, z0, z1, y):
            c = [(-hx, z0), (hx, z0), (hx, z1), (-hx, z1)]
            return [Vector((p[0] + (q[0] - p[0]) * i / n, y, p[1] + (q[1] - p[1]) * i / n)) for p, q in zip(c, c[1:] + c[:1]) for i in range(n)]
        for a, b, look in zip(loops, loops[1:], looks):
            before = set(self.bm.faces)
            self.plain(self.grid, [ring(*a), ring(*b)], colour, True)
            mid = (a[1] + a[2]) / 2
            turn = []
            for f in self.bm.faces:
                if f not in before:
                    c = f.calc_center_median()
                    want = Vector((0, 1, 0)) if look == 'front' else Vector((c.x, 0, (c.z - mid) * a[0] / (a[2] - a[1]) * 2)) * (-1 if look == 'in' else 1)
                    if f.normal.dot(want) < 0:
                        turn.append(f)
            bmesh.ops.reverse_faces(self.bm, faces=turn)

    def build(self, name, material, matrix):
        self.bm.normal_update()
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.set_sharp_from_angle(angle=math.radians(42))
        me.materials.append(material)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        o.matrix_world = matrix
        return o
