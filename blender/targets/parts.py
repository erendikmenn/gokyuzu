"""Mesh building blocks of the ground and sea targets, on top of those of the weapon models (blender/weapons/shapes.py).

Frame: x right, s metres aft (the front of a thing looks to -s), z up, the origin on the ground or the waterline. In the game: x, y = z, z = s.
Damage is part of a model of its own: `torn` leaves pieces of a skin out, `Burn` blackens what lies near a place. Nothing here knows what
did it.
"""
import math

from shapes import Shape, srgb  # noqa: F401


def hash3(x, y, z):
    """Repeatable noise 0..1 of a place."""
    n = math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
    return n - math.floor(n)


def noise3(x, y, z):
    """Smooth noise 0..1."""
    i, j, k = math.floor(x), math.floor(y), math.floor(z)
    f = [t * t * (3 - 2 * t) for t in (x - i, y - j, z - k)]
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                out += hash3(i + a, j + b, k + c) * (f[0] if a else 1 - f[0]) * (f[1] if b else 1 - f[1]) * (f[2] if c else 1 - f[2])
    return out


def ragged(p, holes, grain=0.9):
    """How far a place lies inside the nearest hole, in metres, with a torn edge; holes: [(x, s, z, radius)]."""
    edge = (noise3(p[0] * grain, p[1] * grain, p[2] * grain) - 0.5) * 1.1
    return max(r * (1 + edge * 0.7) - math.dist(p, (x, s, z)) for x, s, z, r in holes)


class Part(Shape):
    def surface(self, at, nu, nv, colour, cell=None, ru=1, rv=1, torn=None, curl=0.5, grain=0.9):
        """A skin through at(u, v), u and v 0..1: nu × nv pieces, the cell of the texture every ru × rv pieces.
        torn: holes (see ragged); the skin around them bends inwards by curl metres."""
        P = [[at(i / nu, j / nv) for i in range(nu + 1)] for j in range(nv + 1)]
        if torn:
            mid = [sum(p[k] for row in P for p in row) / ((nu + 1) * (nv + 1)) for k in range(3)]
            deep = [[ragged(p, torn, grain) for p in row] for row in P]
            for j, row in enumerate(P):
                for i, p in enumerate(row):
                    k = max(0.0, 1 + deep[j][i] / 1.6) if deep[j][i] < 0 else 1.0
                    if k:
                        d = [m - q for m, q in zip(mid, p)]
                        n = math.hypot(*d) or 1
                        j1 = (hash3(*p) * 0.7 + 0.5) * k * curl
                        row[i] = tuple(q + e / n * j1 for q, e in zip(p, d))
        verts = [p for row in P for p in row]
        faces, uvs = [], []
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                q = (a, a + 1, a + nu + 2, a + nu + 1)
                w = None
                if cell:
                    u0, v0, w0, h0 = cell
                    u = [u0 + w0 * (i % ru + k) / ru for k in (0, 1)]
                    v = [v0 + h0 * (j % rv + k) / rv for k in (0, 1)]
                    w = [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]
                for t in ((0, 1, 2), (0, 2, 3)) if torn else ((0, 1, 2, 3),):
                    if torn and sum(deep[j + (k > 1)][i + (k in (1, 2))] for k in t) / 3 > 0:
                        continue
                    faces.append(tuple(q[k] for k in t))
                    uvs.append([w[k] for k in t] if w else None)
        return self._add(verts, faces, colour, uvs)

    def sheet(self, a, b, c, d, nu, nv, colour, cell=None, ru=1, rv=1, **k):
        """A flat or bent skin between four corners: a lower left, b lower right, c upper right, d upper left."""
        mix = lambda p, q, t: tuple(m + (n - m) * t for m, n in zip(p, q))
        return self.surface(lambda u, v: mix(mix(a, b, u), mix(d, c, u), v), nu, nv, colour, cell, ru, rv, **k)

    def block(self, x0, x1, s0, s1, z0, z1, colour, cell=None, n=(1, 1, 1), bottom=False, top=True):
        """A box whose faces show a cell; n: pieces along x, s, z."""
        nx, ns, nz = n
        c = [(x0, s1), (x1, s1), (x1, s0), (x0, s0)]
        for k in range(4):
            (ax, as_), (bx, bs) = c[k], c[(k + 1) % 4]
            self.sheet((ax, as_, z0), (bx, bs, z0), (bx, bs, z1), (ax, as_, z1), nx if k % 2 == 0 else ns, nz, colour, cell)
        if top:
            self.sheet((x0, s1, z1), (x1, s1, z1), (x1, s0, z1), (x0, s0, z1), nx, ns, colour, cell)
        if bottom:
            self.sheet((x0, s0, z0), (x1, s0, z0), (x1, s1, z0), (x0, s1, z0), nx, ns, colour, cell)
        return self

    def turned(self, other, axis):
        """Another shape whose own long axis s becomes 'x' or 'z' (a wheel, a tank that stands)."""
        put = {'x': lambda x, s, z: (s, -x, z), 'z': lambda x, s, z: (x, -z, s)}[axis]
        return self._add([put(*p) for p in other.v], other.f, list(other.c), list(other.t))

    def drum(self, x, s, z0, z1, r, seg, colour, r1=None):
        """A round post."""
        p = Part()
        p.revolve([(z0, r, colour), (z1, r if r1 is None else r1, colour)], seg)
        p.v = [(a + x, b, c - s) for a, b, c in p.v]
        return self.turned(p, 'z')

    def bar(self, a, b, w, colour, h=None):
        """A straight beam, w wide and h high, from a to b."""
        h = w if h is None else h
        d = [q - p for p, q in zip(a, b)]
        n = math.hypot(*d) or 1
        d = [q / n for q in d]
        side = (d[1], -d[0], 0) if abs(d[2]) < 0.99 else (1, 0, 0)
        m = math.hypot(*side)
        side = [q / m for q in side]
        up = (side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0])
        ring = lambda p: [tuple(p[k] + side[k] * i * w / 2 + up[k] * j * h / 2 for k in range(3)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        return self._add(ring(a) + ring(b), [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (3, 2, 1, 0), (4, 5, 6, 7)], colour)

    def rail(self, path, h, colour, step=2.0, r=0.03):
        """A railing along the points (x, s, z): posts, a top bar and one between."""
        for a, b in zip(path, path[1:]):
            lift = lambda p, k: (p[0], p[1], p[2] + h * k)
            for k in (0.5, 1):
                self.bar(lift(a, k), lift(b, k), 2 * r, colour)
            n = max(1, round(math.dist(a, b) / step))
            for i in range(n + 1):
                p = tuple(q + (w - q) * i / n for q, w in zip(a, b))
                self.bar(p, lift(p, 1), 2 * r, colour)
        return self

    def scrap(self, rng, n, x0, x1, s0, s1, size, colours, cell=None, ground=0.0):
        """Bent pieces that lie about."""
        for _ in range(n):
            x, s, a = rng.uniform(x0, x1), rng.uniform(s0, s1), rng.uniform(0, 2 * math.pi)
            l, w, tilt = size * rng.uniform(0.35, 1), size * rng.uniform(0.15, 0.6), rng.uniform(-0.25, 0.25)
            u, v = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
            at = lambda i, j, h: (x + u[0] * i * l / 2 + v[0] * j * w / 2, s + u[1] * i * l / 2 + v[1] * j * w / 2, ground + 0.04 + h)
            rise = abs(tilt) * l
            self.sheet(at(-1, -1, 0), at(1, -1, rise), at(1, 1, rise * rng.uniform(0.2, 1)), at(-1, 1, rng.uniform(0, 0.2) * w), 2, 1, rng.choice(colours), cell)
        return self

    def moved(self, fn, start=0):
        """Every point from number `start` on through fn(x, s, z): a thing that leans, sinks or sags."""
        self.v[start:] = [fn(*p) for p in self.v[start:]]
        return self


def lean(roll=0.0, pitch=0.0, turn=0.0, at=(0, 0, 0), to=None):
    """Turned about the point `at` (degrees: to the right side, nose down, clockwise from above), then moved there `to`."""
    r, p, t = (math.radians(a) for a in (roll, pitch, turn))
    to = to or at

    def fn(x, s, z):
        x, s, z = x - at[0], s - at[1], z - at[2]
        x, z = x * math.cos(r) + z * math.sin(r), -x * math.sin(r) + z * math.cos(r)
        s, z = s * math.cos(p) - z * math.sin(p), s * math.sin(p) + z * math.cos(p)
        x, s = x * math.cos(t) - s * math.sin(t), x * math.sin(t) + s * math.cos(t)
        return x + to[0], s + to[1], z + to[2]
    return fn


class Burn:
    """Soot around places [(x, s, z, radius, how black 0..1)], with bare rusty metal where it burned most."""
    SOOT, RUST = srgb('#1b1a19')[:3], srgb('#5b4031')[:3]

    def __init__(self, *places):
        self.places = places

    def __call__(self, p, c):
        k = 0.0
        for x, s, z, r, much in self.places:
            d = math.dist(p, (x, s, z)) / r
            if d < 1.3:
                n = noise3(p[0] * 2.1 / r ** 0.5, p[1] * 2.1 / r ** 0.5, p[2] * 2.1 / r ** 0.5)
                k = max(k, much * min(1, max(0, (1.25 - d + (n - 0.5) * 0.7) * 1.5)))
        if not k:
            return c
        rust = max(0, noise3(p[0] * 1.3 + 40, p[1] * 1.3, p[2] * 1.3) - 0.5) * 1.5 * k
        to = [a + (b - a) * rust for a, b in zip(self.SOOT, self.RUST)]
        return tuple(q + (w - q) * k for q, w in zip(c[:3], to)) + (1.0,)
