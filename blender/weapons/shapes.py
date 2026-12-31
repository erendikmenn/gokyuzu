"""Mesh building blocks of the weapon models: skins around sections, fins with bevelled edges, lugs, cables, boxes.

Own frame of a store: s metres aft of its nose, x right, z up; an `angle` is degrees from up towards the right. Blender: nose +Y,
so (x, s, z) -> (x, -s, z). One material and one texture (atlas.py) for everything: a face shows its strip or cell of the
texture, or, with a colour of its own, the texture's white corner times that colour.
"""
import math

import bmesh
import bpy


def srgb(h):
    """'#rrggbb' -> linear RGBA."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


WHITE = (1.0, 1.0, 1.0, 1.0)


def polar(angle, r, side=0.0):
    a = math.radians(angle)
    return r * math.sin(a) + side * math.cos(a), r * math.cos(a) - side * math.sin(a)


def circle(r, seg, x=0.0, z=0.0):
    return [(x + r * math.sin(2 * math.pi * (i + 0.5) / seg), z + r * math.cos(2 * math.pi * (i + 0.5) / seg)) for i in range(seg)]


class Shape:
    blank = (0.0, 0.0)          # uv of the texture's white corner (set by the build)

    def __init__(self):
        self.v, self.f, self.c, self.t = [], [], [], []

    def _add(self, verts, faces, colours, uvs=None):
        k = len(self.v)
        self.v += verts
        for i, f in enumerate(faces):
            self.f.append(tuple(k + j for j in f))
            self.c.append(colours[i] if isinstance(colours, list) else colours)
            self.t.append(uvs[i] if uvs and uvs[i] else [self.blank] * len(f))
        return self

    def grid(self, sections, skin=None, decals=(), start=0.0):
        """sections: [(s, [(x, z), ...], colour)], the same number of points in each; colour is of the band that follows, None = the skin's
        paint. s may be a function of (x, z): a raked section. decals: [(s0, s1, first face, faces, cell)], cells of Atlas.words.
        start: where around the body (turns) the first point lies; the way round comes from the longest section."""
        flat = lambda sec: sec[0] if not callable(sec[0]) else None
        sections = list(sections)
        for s0, s1, *_ in decals:
            for s in (s0, s1):
                for k in range(len(sections) - 1):
                    a, b = flat(sections[k]), flat(sections[k + 1])
                    if a is not None and b is not None and a + 1e-6 < s < b - 1e-6:
                        t = (s - a) / (b - a)
                        poly = [(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for p, q in zip(sections[k][1], sections[k + 1][1])]
                        sections.insert(k + 1, (s, poly, sections[k][2]))
                        break
        n = len(sections[0][1])
        girth = lambda p: [math.dist(p[i], p[(i + 1) % n]) for i in range(n)]
        g = max((girth(sec[1]) for sec in sections), key=sum)
        turn, total = [start], sum(g) or 1
        for q in g:
            turn.append(turn[-1] + q / total)
        verts = [(x, s(x, z) if callable(s) else s, z) for s, poly, _ in sections for x, z in poly]
        faces, cols, uvs = [], [], []
        for k in range(len(sections) - 1):
            for i in range(n):
                j = (i + 1) % n
                q = (k * n + i, (k + 1) * n + i, (k + 1) * n + j, k * n + j)
                colour, uv = sections[k][2], None
                if colour is None:
                    colour = WHITE
                    uv = [skin.uv(verts[q[0]][1], turn[i]), skin.uv(verts[q[1]][1], turn[i]), skin.uv(verts[q[2]][1], turn[i + 1]), skin.uv(verts[q[3]][1], turn[i + 1])]
                    for s0, s1, first, count, (u, v, w, h) in decals:
                        sa, sb = verts[q[0]][1], verts[q[1]][1]
                        if first <= i < first + count and sa >= s0 - 1e-6 and sb <= s1 + 1e-6:
                            at = lambda m: verts[k * n + (first + m) % n]
                            up, right = at(count)[2] > at(0)[2], at(0)[0] + at(count)[0] > 0
                            fx = [(p - s0) / (s1 - s0) for p in (sa, sb)]
                            fx = [1 - p for p in fx] if right else fx
                            fz = [(i - first + p) / count for p in (0, 1)]
                            fz = fz if up else [1 - p for p in fz]
                            uv = [(u + fx[0] * w, v + fz[0] * h), (u + fx[1] * w, v + fz[0] * h), (u + fx[1] * w, v + fz[1] * h), (u + fx[0] * w, v + fz[1] * h)]
                faces.append(q); cols.append(colour); uvs.append(uv)
        for k in (0, len(sections) - 1):
            faces.append(tuple(k * n + i for i in range(n)))
            cols.append(sections[min(k, len(sections) - 2)][2] or WHITE)
            uvs.append([skin.uv(verts[k * n][1], 0.5)] * n if sections[min(k, len(sections) - 2)][2] is None else None)
        return self._add(verts, faces, cols, uvs)

    def revolve(self, rings, seg=20, skin=None, decals=(), x=0.0, z=0.0):
        """rings: [(s, r, colour or None = paint)]; decals: [(s0, s1, angle, faces, cell)]."""
        put = [(a, b, round(angle * seg / 360 - n / 2 - 0.5) % seg, n, cell) for a, b, angle, n, cell in decals]
        return self.grid([(s, circle(r, seg, x, z), c) for s, r, c in rings], skin, put, 0.5 / seg)

    def blade(self, angle, outline, t, colour, edge=0.012, tip=None, cell=None, x=0.0, z=0.0, coarse=False):
        """A fin at `angle`: outline [(s, r), ...] from the root's leading edge over the tip to the root's trailing edge, flat sides `t` thick
        (`tip`: at the tip) and edges bevelled over `edge` metres."""
        n = len(outline)
        r0, r1 = min(p[1] for p in outline), max(p[1] for p in outline)
        s0, s1 = min(p[0] for p in outline), max(p[0] for p in outline)
        uv = lambda p: (cell[0] + (p[0] - s0) / (s1 - s0) * cell[2], cell[1] + (p[1] - r0) / (r1 - r0) * cell[3]) if cell else self.blank
        put = lambda p, h: (x + polar(angle, p[1], h)[0], p[0], z + polar(angle, p[1], h)[1])
        if coarse:
            return self._add([put(p, 0) for p in outline], [tuple(range(n))], colour, [[uv(p) for p in outline]])
        area = sum(outline[i][0] * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * outline[i][1] for i in range(n))
        turn = 1 if area > 0 else -1

        def line(i):                                      # edge i → i + 1 moved inwards; the root's edge stays
            (a, b), (c, d) = outline[i % n], outline[(i + 1) % n]
            m = math.hypot(c - a, d - b)
            nx, ny, off = -(d - b) / m * turn, (c - a) / m * turn, 0 if i % n == n - 1 else edge
            return nx, ny, nx * (a + nx * off) + ny * (b + ny * off)
        inner = []
        for i in range(n):
            (a, b, p), (c, d, q) = line(i - 1 + n), line(i)
            det = a * d - b * c
            inner.append(((p * d - b * q) / det, (a * q - p * c) / det) if abs(det) > 1e-9 else outline[i])
        tip = t if tip is None else tip
        half = lambda p: (t + (tip - t) * (p[1] - r0) / (r1 - r0)) / 2
        thin = 0.0012
        verts = [put(p, h) for h in (thin, -thin) for p in outline] + [put(p, h * half(p)) for h in (1, -1) for p in inner]
        flat = outline + outline + inner + inner
        faces = [tuple(2 * n + i for i in range(n)), tuple(3 * n + i for i in reversed(range(n)))]
        for i in range(n - 1):
            faces += [(i, i + 1, 2 * n + i + 1, 2 * n + i), (n + i + 1, n + i, 3 * n + i, 3 * n + i + 1), (i + 1, i, n + i, n + i + 1)]
        faces.append((0, 2 * n, 3 * n - 1, n - 1, 2 * n - 1, 4 * n - 1, 3 * n, n))
        return self._add(verts, faces, colour, [[uv(flat[j]) for j in f] for f in faces])

    def loft(self, sections, colour, angle=0.0, x=0.0, z=0.0, skin=None, start=0.0, decals=()):
        """sections: [(s, [(side, out), ...])] in the frame of `angle`; both ends closed."""
        turned = lambda poly: [(x + polar(angle, out, side)[0], z + polar(angle, out, side)[1]) for side, out in poly]
        return self.grid([(s, turned(poly), colour) for s, poly in sections], skin, decals, start)

    def box(self, s0, s1, x0, x1, z0, z1, colour, angle=0.0):
        p = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
        return self.loft([(s0, p), (s1, p)], colour, angle)

    def fairing(self, angle, s0, s1, w, r, h, colour, nose=0.06, tail=0.06, skin=None):
        """A long low cover on a body of radius r: half width w, h high, its ends sloping down."""
        p = lambda k, e: [(-w * k, r * 0.93), (w * k, r * 0.93), (w * k, r + h * e * 0.55), (w * k * 0.62, r + h * e), (-w * k * 0.62, r + h * e), (-w * k, r + h * e * 0.55)]
        return self.loft([(s0, p(0.55, 0.02)), (s0 + nose, p(1, 1)), (s1 - tail, p(1, 1)), (s1, p(0.55, 0.02))], colour, angle, skin=skin)

    def stub(self, angle, s, r0, r1, radius, colour, seg=8, top=1.0):
        """A round boss that stands on the skin: the axle of a fin, a well, a plug."""
        ring = lambda r, k: [(polar(angle, r, k * radius * math.cos(2 * math.pi * i / seg)), s + k * radius * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
        verts = [(p[0], t, p[1]) for r, k in ((r0, 1.0), (r1, top)) for p, t in ring(r, k)]
        return self._add(verts, [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)] + [tuple(range(seg, 2 * seg)), tuple(range(seg))], colour)

    def tube(self, path, r, colour, sides=3):
        """A cable, wire or bent bar through the points (x, s, z)."""
        from mathutils import Vector
        P = [Vector(p) for p in path]
        up, verts = None, []
        for i, p in enumerate(P):
            d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            up = (up - d * up.dot(d)) if up is not None else d.orthogonal()
            up.normalize()
            side = d.cross(up)
            verts += [tuple(p + up * (r * math.cos(2 * math.pi * (k + 0.5) / sides)) + side * (r * math.sin(2 * math.pi * (k + 0.5) / sides))) for k in range(sides)]
        faces = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(len(P) - 1) for k in range(sides)]
        return self._add(verts, faces + [tuple(range(sides)), tuple((len(P) - 1) * sides + k for k in range(sides))], colour)

    def lug(self, s, r, top, colour, w=0.019, bar=0.0062):
        """A suspension lug: an eye across the body, screwed into a boss; `top`: its height over the axis."""
        self.stub(0, s, r - 0.01, r + 0.008, w + 0.006, colour)
        rise = top - bar - w
        arch = [(-w, s, r)] + [(-w * math.cos(a), s, rise + w * math.sin(a)) for a in (0, math.pi / 4, math.pi / 2, 3 * math.pi / 4, math.pi)] + [(w, s, r)]
        k = len(self.v)
        self.tube(arch, bar * math.sqrt(2), colour, 4)
        high = max(v[2] for v in self.v[k:])
        self.v[k:] = [(x, q, z + (top - high if z > r + 0.004 else 0)) for x, q, z in self.v[k:]]
        return self

    def add(self, other, x=0.0, s=0.0, z=0.0, roll=0.0):
        a = math.radians(roll)
        ca, sa = math.cos(a), math.sin(a)
        return self._add([(x + px * ca + pz * sa, s + ps, z - px * sa + pz * ca) for px, ps, pz in other.v], other.f, list(other.c), list(other.t))

    def object(self, name, material, origin_s=0.0, sharp=34):
        me = bpy.data.meshes.new(name)
        me.from_pydata([(x, origin_s - s, z) for x, s, z in self.v], [], self.f)
        col, uv = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'), me.uv_layers.new(name='UVMap')
        for p in me.polygons:
            for k, li in enumerate(p.loop_indices):
                col.data[li].color = self.c[p.index]
                uv.data[li].uv = self.t[p.index][k]
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)      # the points of noses
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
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


def ogive(length, r, n, tip=0.0, s0=0.0, colour=None):
    """Tangent ogive from a tip radius to r, denser towards the point: the usual shape of a radome."""
    rho = (r * r + length * length) / (2 * r)
    out = [(s0, 0.0, colour)]
    for i in range(1, n + 1):
        x = length * (i / n) ** 1.6
        y = math.sqrt(max(0.0, rho * rho - (length - x) ** 2)) + r - rho
        out.append((s0 + x, max(y, tip * min(1.0, (i / 2) ** 0.5)), colour))
    return out


def rounded(top, bottom, z0, z1, r, n=3, side=0):
    """Section of a cruise missile's body: half widths at the top and bottom, corners of radius r with n points each, clockwise from
    the top's middle. side > 0: the flanks get a strip that high (m) around the middle for lettering."""
    out = []
    for (x, z, a0) in ((top, z1, 0), (bottom, z0, 90), (-bottom, z0, 180), (-top, z1, 270)):
        cx, cz = x - math.copysign(r, x), z - (r if z == z1 else -r)
        out += [(cx + r * math.sin(math.radians(a0 + 90 * k / (n - 1))), cz + r * math.cos(math.radians(a0 + 90 * k / (n - 1)))) for k in range(n)]
        if side and a0 in (0, 180):
            mid, side = (z0 + z1) / 2, min(side, (z1 - z0 - 2 * r) * 0.9)
            for h in ((side / 2, -side / 2) if a0 == 0 else (-side / 2, side / 2)):
                out.append((math.copysign(bottom + (top - bottom) * (mid + h - z0) / (z1 - z0), x), mid + h))
    return out
