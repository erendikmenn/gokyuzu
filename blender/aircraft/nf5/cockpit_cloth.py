"""Tailored cloth for the pilot in the cockpit view: limbs with folds, sewn pockets, seams, straps, all in vertex colours over
one weave. A garment is a tube round an axis (+Y, top = +Z); everything sewn on it is placed by angle and length."""
import math

import bpy
import numpy as np
from mathutils import Vector

TAU = 2 * math.pi


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Piece:
    """Mesh under construction: positions, colours (linear) and per-corner weave coordinates."""

    def __init__(self):
        self.V, self.C, self.F, self.UV = [], [], [], []

    def add(self, P, colour, faces, uv=None):
        o = len(self.V)
        self.V += [tuple(p) for p in P]
        colour = np.asarray(colour, float)
        self.C += [tuple(c) for c in (np.tile(colour, (len(P), 1)) if colour.ndim == 1 else colour)]
        for f in faces:
            self.F.append(tuple(i + o for i in f))
            self.UV.append([tuple(uv[i]) for i in f] if uv is not None else None)

    def grid(self, P, colour, uv, wrap=False, flip=False):
        """P: rows × columns × 3; wrap closes the columns."""
        R, C = P.shape[:2]
        o = len(self.V)
        self.V += [tuple(p) for p in P.reshape(-1, 3)]
        colour = np.asarray(colour, float)
        self.C += [tuple(c) for c in (np.tile(colour, (R * C, 1)) if colour.ndim == 1 else colour.reshape(-1, 3))]
        for r in range(R - 1):
            for c in range(C if wrap else C - 1):
                d = (c + 1) % C
                f = [r * C + c, r * C + d, (r + 1) * C + d, (r + 1) * C + c]
                t = [(uv(c, r)), (uv(c + 1, r)), (uv(c + 1, r + 1)), (uv(c, r + 1))]
                if flip:
                    f, t = f[::-1], t[::-1]
                self.F.append(tuple(i + o for i in f))
                self.UV.append(t)

    def cord(self, P, r, colour, sides=5, closed=False):
        """Round cord along points: piping, stitched seams, laces."""
        P = np.asarray(P, float)
        n = len(P)
        T = np.gradient(P, axis=0) if not closed else np.roll(P, -1, 0) - np.roll(P, 1, 0)
        T /= np.maximum(np.linalg.norm(T, axis=1), 1e-9)[:, None]
        up = np.array([0.31, 0.2, 0.93])
        rows = []
        for p, t in zip(P, T):
            u = up - t * np.dot(up, t)
            u /= max(np.linalg.norm(u), 1e-9)
            v = np.cross(t, u)
            a = np.arange(sides) * TAU / sides
            rows.append(p + r * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v))
        rows = np.array(rows + ([rows[0]] if closed else []))
        self.grid(rows, colour, lambda c, k: (c * 0.003, k * 0.004), wrap=True)

    def box(self, at, size, axes, colour, round_=0.25):
        """Block with chamfered edges; axes: rows (along, across, out)."""
        A = np.asarray(axes, float)
        A = A / np.linalg.norm(A, axis=1)[:, None]
        l, w, h = np.asarray(size, float) / 2
        b = min(l, w, 2 * h) * round_
        rings = [[(l - b, w - 2 * b), (l - b, -w + 2 * b), (l - 2 * b, -w + b), (-l + 2 * b, -w + b), (-l + b, -w + 2 * b), (-l + b, w - 2 * b), (-l + 2 * b, w - b), (l - 2 * b, w - b)]]
        rings = [[(l, w - b), (l, -w + b), (l - b, -w), (-l + b, -w), (-l, -w + b), (-l, w - b), (-l + b, w), (l - b, w)]] * 2 + rings
        P = np.array([[(x, y, z) for x, y in ring] for ring, z in zip(rings, (-h, h - b, h))]) @ A + np.asarray(at, float)
        self.grid(P, colour, lambda c, k: (c * 0.01, k * 0.01), wrap=True, flip=np.dot(np.cross(A[0], A[1]), A[2]) > 0)
        top = P[-1]
        f = tuple(range(8))
        self.add(top, colour, [f[::-1] if np.dot(np.cross(A[0], A[1]), A[2]) > 0 else f], [(i * 0.01, 0) for i in range(8)])

    def tab(self, at, size, axes, colour, thick=0.0):
        """Small flat thing: a printed mark, or with `thick` a plain block without its underside (zip tooth, eyelet)."""
        A = np.asarray(axes, float)
        A = A / np.linalg.norm(A, axis=1)[:, None]
        l, w = np.asarray(size[:2], float) / 2
        ring = np.array([(l, w), (l, -w), (-l, -w), (-l, w)])
        if np.dot(np.cross(A[0], A[1]), A[2]) > 0:
            ring = ring[::-1]
        at = np.asarray(at, float)
        P = [at + ring @ A[:2] * (0.8 if thick else 1) + A[2] * thick / 2]
        F = [(0, 1, 2, 3)]
        if thick:
            P.append(at + ring @ A[:2] - A[2] * thick / 2)
            F += [(4 + i, 4 + (i + 1) % 4, (i + 1) % 4, i) for i in range(4)]
        self.add(np.concatenate(P), colour, F, [(0.0, 0.0)] * (4 * len(P)))

    def mesh(self, name, weave=28.0):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.V, [], self.F)
        layer = me.uv_layers.new(name='UVMap')
        k = 0
        for t, f in zip(self.UV, self.F):
            if t is None:
                P = np.array([self.V[i] for i in f])
                drop = int(np.argmax(np.abs(np.cross(P[1] - P[0], P[2] - P[0]))))
                t = np.delete(P, drop, 1)
            for q in t:
                layer.data[k].uv = (q[0] * weave, q[1] * weave)
                k += 1
        paint = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        C = np.ones((len(self.V), 4), np.float32)
        C[:, :3] = np.clip(np.array(self.C), 0, 1)
        paint.data.foreach_set('color', C.ravel())
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(50))
        return me


class Limb:
    """Sleeve or trouser leg: rows (y, half width, height above, depth below, x, z) and its folds."""

    def __init__(self, rows, length, folds, seed, sag=0.0014, calm=None, sewn=()):
        self.rows, self.L = np.array(rows, float), length
        rng = np.random.default_rng(seed)
        self.creases = []
        for y, spread, count, depth, width in folds:
            for _ in range(count):
                self.creases.append((y + rng.normal(0, spread), rng.uniform(-math.pi, math.pi), rng.uniform(0.55, 1.35), rng.normal(0, 0.012),
                                     depth * rng.uniform(0.55, 1.15), width * rng.uniform(0.75, 1.3), rng.uniform(-0.010, 0.010)))
        self.waves = [(rng.integers(1, 5), rng.uniform(15, 48), rng.uniform(0, TAU), rng.uniform(0.4, 1)) for _ in range(6)]
        self.sag, self.calm = sag, calm                    # calm (y0, y1): the folds grow from nothing over this length
        self.sewn = sewn                                   # angles of long seams: the double cloth there folds less
        self.net = None                                    # the points of cover(), for what is sewn on it

    def shape(self, y):
        import geom as G
        return [G.pchip(self.rows[:, 0] * self.L, self.rows[:, k], np.clip(y, self.rows[0, 0] * self.L, self.rows[-1, 0] * self.L)) for k in range(1, 6)]

    def fold(self, a, y):
        """Height of the cloth over its cut: sharp valleys between two soft ridges."""
        a, y = np.asarray(a, float), np.asarray(y, float)
        h = np.zeros(np.broadcast(a, y).shape)
        for y0, a0, half, tilt, depth, width, bend in self.creases:
            da = (a - a0 + math.pi) % TAU - math.pi
            t = (y - y0 - tilt * da - bend * da * da) / width
            h += depth * (-1.15 * np.exp(-(t / 0.55) ** 2) + 0.62 * np.exp(-((np.abs(t) - 1.25) / 0.75) ** 2)) * np.exp(-(da / half) ** 4)
        for n, k, p, w in self.waves:
            h += self.sag * w * np.sin(n * a + k * y + p) * 0.6
        if self.calm:
            h = h * smooth(*self.calm, y)
        for a0 in self.sewn:
            h = h * (1 - 0.72 * np.exp(-(((a - a0 + math.pi) % TAU - math.pi) / 0.26) ** 2))
        return np.clip(h, -0.009, 0.009)

    def at(self, a, y, lift=0.0, fold=True):
        a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
        w, up, down, x, z = [v.reshape(a.shape) for v in self.shape(y.ravel())]
        h = np.where(np.cos(a) >= 0, up, down)
        d = lift + (self.fold(a, y) if fold else 0)
        return np.stack([x + (w + d) * np.sin(a), y, z + (h + d) * np.cos(a)], -1)

    def cover(self, piece, colour, y0, y1, na, ny, lift=0.0, tint=None):
        """The cloth itself. Valleys are darker, ridges catch the light; tint(a, y) may give (colour, lift) by place."""
        a, y = np.arange(na) * TAU / na - math.pi, np.linspace(y0, y1, ny)
        A, Y = np.meshgrid(a, y)
        f = self.fold(A, Y)
        C = np.tile(np.asarray(colour, float), (*A.shape, 1))
        D = np.full(A.shape, float(lift))
        if tint:
            C, more = tint(A, Y, C)
            D += more
        C *= (1.0 + np.clip(f / 0.0055, -0.62, 0.30))[..., None]
        r = float(self.rows[:, 1].mean())
        self.net = self.at(A, Y, D), y0, y1
        piece.grid(self.net[0], C, lambda c, k: ((c * TAU / na) * r, y0 + (y1 - y0) * k / (ny - 1)), wrap=True, flip=False)

    def facet(self, a, y, lift):
        """Point on the flat faces of the cloth as they are drawn, not on the round surface they stand for."""
        P, y0, y1 = self.net
        R, C = P.shape[:2]
        c, r = ((a + math.pi) / TAU * C) % C, min(max((y - y0) / (y1 - y0) * (R - 1), 0), R - 1 - 1e-6)
        i, j = int(c) % C, int(r)
        u, v, k = c - int(c), r - j, (i + 1) % C
        p, q, s, t = P[j, i], P[j, k], P[j + 1, i], P[j + 1, k]
        n = np.cross(q - p + t - s, s - p + t - q)
        n /= max(np.linalg.norm(n), 1e-9)
        if np.dot(n, p - P[j].mean(0)) < 0:
            n = -n
        one = p + (q - p) * u + (t - q) * v if u > v else p + (t - s) * u + (s - p) * v            # the two ways to split the quad
        two = p + (q - p) * u + (s - p) * v if u + v < 1 else t + (s - t) * (1 - u) + (q - t) * (1 - v)
        return max(one, two, key=lambda x: np.dot(x, n)) + n * lift

    def seam(self, piece, path, colour, r=0.0013, lift=None, steps=None, sides=4):
        """Sewn line through (angle, y) points. Without `lift` it lies on the drawn faces of the cloth: a point at every edge
        it crosses. With `lift` it runs that far above the round surface (on pockets); lift(angle, y) may give it by place."""
        path = np.asarray(path, float)
        if lift is None:
            P, y0, y1 = self.net
            R, C = P.shape[:2]
            pts = []
            for (a0, b0), (a1, b1) in zip(path[:-1], path[1:]):
                T = {0.0, 1.0}
                for lo, hi, start, step in ((a0, a1, -math.pi, TAU / C), (b0, b1, y0, (y1 - y0) / (R - 1))):
                    if abs(hi - lo) > 1e-6:
                        k0, k1 = sorted(((lo - start) / step, (hi - start) / step))
                        T |= {((k * step + start) - lo) / (hi - lo) for k in range(math.ceil(k0), math.floor(k1) + 1)}
                pts += [self.facet(a0 + (a1 - a0) * t, b0 + (b1 - b0) * t, r * 0.35) for t in sorted(T)]
            keep = [pts[0]]
            for q in pts[1:]:
                if np.linalg.norm(q - keep[-1]) > 0.0016:
                    keep.append(q)
            piece.cord(keep, r, colour, sides)
            return
        d = np.r_[0, np.cumsum(np.hypot(np.diff(path[:, 0]) * 0.06, np.diff(path[:, 1])))]
        n = steps or max(3, int(d[-1] / 0.0095) + 1)
        u = np.linspace(0, d[-1], n)
        a, y = np.interp(u, d, path[:, 0]), np.interp(u, d, path[:, 1])
        piece.cord(self.at(a, y, (lift(a, y) if callable(lift) else lift) + 0.0014), r, colour, sides)                      # clear of the cloth's facets

    def patch(self, piece, a0, a1, y0, y1, lift, colour, na=7, ny=9, puff=0.0, stitch=None):
        """Pocket, flap or patch: raised cloth with its edges turned down; stitch: colour of the line round the edge."""
        def height(u, v):
            return lift + puff * np.sqrt(np.clip(np.sin(math.pi * np.clip(u, 0, 1)) * np.sin(math.pi * np.clip(v, 0, 1)), 0, 1))
        us, vs = np.r_[0, 0.001, np.linspace(0.05, 0.95, na), 0.999, 1], np.r_[0, 0.001, np.linspace(0.04, 0.96, ny), 0.999, 1]
        P, C = np.zeros((len(vs), len(us), 3)), np.zeros((len(vs), len(us), 3))
        for j, v in enumerate(vs):
            for i, u in enumerate(us):
                rim = i in (0, len(us) - 1) or j in (0, len(vs) - 1)
                h = -0.0016 if rim else height(u, v) * (0.35 if 0.0011 > min(u, v) or 0.9989 < max(u, v) else 1.0)
                P[j, i] = self.at(a0 + (a1 - a0) * u, y0 + (y1 - y0) * v, h)
                C[j, i] = np.asarray(colour) * (0.55 if rim else 1.0 + 0.10 * math.sin(9 * u + 7 * v))
        piece.grid(P, C, lambda c, k: (us[min(c, len(us) - 1)] * abs(a1 - a0) * 0.07, vs[k] * (y1 - y0)), flip=(a1 > a0) != (y1 > y0))
        if stitch is not None:
            q = 0.10
            loop = [(a0 + (a1 - a0) * u, y0 + (y1 - y0) * v) for u, v in ((q, q), (1 - q, q), (1 - q, 1 - q), (q, 1 - q), (q, q))]
            self.seam(piece, loop, stitch, 0.0009, lift + puff * 0.45)
        return lambda a, y: height((np.asarray(a) - a0) / (a1 - a0), (np.asarray(y) - y0) / (y1 - y0))         # what lies on it: a zip

    def ring(self, piece, y0, y1, lift, colour, na=28, fold=False, rim=0.0012):
        """Strap or cuff all round."""
        a = np.arange(na) * TAU / na - math.pi
        rows = [self.at(a, y0, -0.001, fold), self.at(a, y0, lift - rim, fold), self.at(a, y0 + rim, lift, fold), self.at(a, y1 - rim, lift, fold), self.at(a, y1, lift - rim, fold), self.at(a, y1, -0.001, fold)]
        C = np.tile(np.asarray(colour, float), (6, na, 1))
        C[[0, 5]] *= 0.4
        piece.grid(np.array(rows), C, lambda c, k: (c * 0.012, k * 0.006), wrap=True)

    def axes(self, a, y):
        """(along, across, out) at a point of the surface."""
        p = lambda da, dy, dl: self.at(a + da, y + dy, dl, False)                                                 # noqa: E731
        along, across = p(0, 0.004, 0) - p(0, -0.004, 0), p(0.05, 0, 0) - p(-0.05, 0, 0)
        return np.array([along, across, p(0, 0, 0.01) - p(0, 0, 0)])


# ---------------------------------------------------------------------------------------------------------------- light
def sky(objects, solids, rays=40, floor=0.30):
    """Multiplies the vertex colours with the share of the sky each point sees: contact shadows between fingers, arms, legs
    and the cockpit, like the light in the baked atlas."""
    from mathutils.bvhtree import BVHTree
    V, F = [], []
    for ob in solids:
        o = len(V)
        V += [ob.matrix_world @ v.co for v in ob.data.vertices]
        F += [[i + o for i in p.vertices] for p in ob.data.polygons]
    tree = BVHTree.FromPolygons(V, F)
    k = np.arange(rays) + 0.5
    r, phi = np.sqrt(k / rays), k * math.pi * (3 - math.sqrt(5))
    hemi = np.column_stack([r * np.cos(phi), r * np.sin(phi), np.sqrt(1 - r * r)])
    for ob in objects:
        me = ob.data
        paint = me.color_attributes['Color']
        c = np.empty(len(paint.data) * 4, np.float32)
        paint.data.foreach_get('color', c)
        c = c.reshape(-1, 4)
        M = ob.matrix_world
        R = M.to_3x3()
        light = np.zeros(len(me.vertices))
        for i, v in enumerate(me.vertices):
            n = (R @ v.normal).normalized()
            p = M @ v.co + n * 0.0012
            t = n.orthogonal().normalized()
            b = n.cross(t)
            for x, y, z in hemi:
                d = t * x + b * y + n * z
                if tree.ray_cast(p, d, 1.2)[0] is None:
                    light[i] += 0.45 + 0.55 * max(d.z, 0) if d.z > -0.1 else 0.1
        light /= rays
        gain = floor + 1.05 * np.clip(light / 0.72, 0, 1) ** 0.75
        if paint.domain == 'CORNER':
            idx = np.empty(len(me.loops), np.int32)
            me.loops.foreach_get('vertex_index', idx)
            gain = gain[idx]
        c[:, :3] = np.clip(c[:, :3] * gain[:, None], 0, 1)
        paint.data.foreach_set('color', c.ravel())


def weave_map(folder, size=128):
    """Twill, near white, multiplied with the vertex colours: one repeat is 3.6 cm of cloth."""
    from pathlib import Path
    y, x = np.mgrid[0:size, 0:size]
    rng = np.random.default_rng(7)
    period = size / 16
    rib = 0.5 + 0.5 * np.cos(TAU * (x + y) / period)                       # diagonal of the twill
    pick = 0.5 + 0.5 * np.cos(TAU * (x - y) / (2 * period))
    slub = np.zeros((size, size))
    for _ in range(24):                                                  # thicker threads here and there
        a, b, n = rng.integers(0, size, 2).tolist() + [int(rng.integers(16, 70))]
        k = np.arange(n)
        slub[(a - k) % size, (b + k) % size] += rng.uniform(-0.5, 0.6)
    slub = (slub + np.roll(slub, 1, 1) + np.roll(slub, 1, 0)) / 1.6
    tone = 0.80 + 0.17 * (0.72 * rib + 0.28 * pick * rib) + 0.10 * slub + rng.normal(0, 0.034, (size, size))
    im = bpy.data.images.new('nf5_weave', size, size, alpha=False)
    rgb = np.repeat(np.clip(tone, 0, 1)[..., None], 3, 2)
    im.pixels.foreach_set(np.concatenate([rgb, np.ones((size, size, 1))], -1).astype(np.float32).ravel())
    im.filepath_raw, im.file_format = str(Path(folder) / 'nf5_weave.png'), 'PNG'
    im.save()
    return im


def box_weave(me, scale):
    """Weave coordinates for a mesh without any: flat projection by the direction of each face."""
    layer = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = p.normal
        drop = max(range(3), key=lambda k: abs(n[k]))
        for li in p.loop_indices:
            q = me.vertices[me.loops[li].vertex_index].co
            u = [q[k] for k in range(3) if k != drop]
            layer.data[li].uv = (u[0] * scale, u[1] * scale)


__all__ = ['Piece', 'Limb', 'Vector', 'box_weave', 'sky', 'smooth', 'weave_map', 'TAU']
