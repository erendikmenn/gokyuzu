"""The one texture of all stores: a strip of paint around every body, cells with lettering, patterns for the fins.

A strip runs nose to tail along u and once around the body along v (0 = top, a quarter = right side), so joints, screws, bands and
stains cost no triangle. Lettering needs more pixels than a strip has: a cell is a finer copy of a piece of the strip with
the words on it, and the body's own faces show it (Shape.grid, `decals`); nothing lies on top of anything.
Generic wording only: no unit marks, serial numbers or makers' names.
"""
import blf
import imbuf
import numpy as np

SIZE = 2048
ROWS = 72           # px once around a body
PAD = 5             # px of the same paint around everything, against bleeding in the small mip levels
MM = (1.2, 1.7)     # mm per px in a lettering cell: small ones, those higher than 11 cm (their words are larger)


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def _noise(h, w, cells, rng):
    """Smooth noise -1..1, seamless around (rows)."""
    ny, nx = cells
    g = rng.uniform(-1, 1, (ny, nx + 1))
    g = np.vstack([g, g[:1]])
    y, x = np.linspace(0, ny, h, endpoint=False), np.linspace(0, nx, w, endpoint=False)
    i, j = y.astype(int), x.astype(int)
    f = lambda t: t * t * (3 - 2 * t)
    fy, fx = f(y - i)[:, None], f(x - j)[None]
    return (g[i][:, j] * (1 - fx) + g[i][:, j + 1] * fx) * (1 - fy) + (g[i + 1][:, j] * (1 - fx) + g[i + 1][:, j + 1] * fx) * fy


def _text(words, px):
    """Coverage picture of one line of lettering with capitals `px` high; its rows are top down."""
    size = px / 0.727                                     # (cap height of Blender's own font)
    blf.size(0, size)
    w = int(blf.dimensions(0, words)[0]) + 6
    h = int(px * 1.75) + 4                                # room for the breve of a capital G and for a tail below
    im = imbuf.new((w, h))
    with blf.bind_imbuf(0, im):
        blf.color(0, 1, 1, 1, 1)
        blf.position(0, 2, px * 0.3 + 2, 0)
        blf.draw_buffer(0, words)
    with im.with_buffer() as b:
        a = np.array(b, np.float32).reshape(h, w, -1)[:, :, 3] / 255
    return a[::-1]


class Strip:
    def __init__(self, atlas, x, y, w, rows, length, seed):
        self.atlas, self.x, self.y, self.w, self.rows, self.length = atlas, x, y, w, rows, length
        self.rng = np.random.default_rng(seed)
        self.a = np.ones((rows, w, 3), np.float32)

    def uv(self, s, turn):
        """turn: 0..1 around from the top (a little more than 1 is fine: the paint goes on)."""
        return ((self.x + min(max(s / self.length, 0), 1) * self.w) / SIZE, 1 - (self.y + turn * self.rows) / SIZE)

    def _cols(self, s0, s1):
        """How much of every column lies between s0 and s1."""
        c = np.arange(self.w)
        a, b = s0 / self.length * self.w, s1 / self.length * self.w
        return np.clip(np.minimum(c + 1, b) - np.maximum(c, a), 0, 1)

    def _rows(self, t0, t1):
        r = np.arange(self.rows)
        return sum(np.clip(np.minimum(r + 1, t1 * self.rows + k * self.rows) - np.maximum(r, t0 * self.rows + k * self.rows), 0, 1) for k in (-1, 0, 1)).clip(0, 1)

    def _mix(self, cover, colour, alpha=1.0):
        m = (cover * alpha)[..., None]
        self.a = self.a * (1 - m) + rgb(colour) * m
        return self

    def band(self, s0, s1, colour, alpha=1.0, t0=0.0, t1=1.0):
        rows = np.ones(self.rows) if t1 - t0 >= 1 else self._rows(t0, t1)
        return self._mix(rows[:, None] * self._cols(s0, s1)[None], colour, alpha)

    def base(self, *parts):
        """(from s, colour), each up to the next."""
        for k, (s, colour) in enumerate(parts):
            self.band(s, parts[k + 1][0] if k + 1 < len(parts) else self.length, colour)
        return self

    def joints(self, at, colour='#33373a', alpha=0.75, w=0.0035):
        for s in at:
            self.band(s, s + w, colour, alpha).band(s + w, s + 2 * w, '#ffffff', 0.10)
        return self

    def screws(self, s, n, colour='#3f4446', alpha=0.7, first=0.0, d=0.007, circ=0.5):
        """A ring of n screws; circ: the body's girth in metres there."""
        for k in range(n):
            t = first + k / n
            self.band(s - d / 2, s + d / 2, colour, alpha, t - d / circ / 2, t + d / circ / 2)
        return self

    def row(self, t, s0, s1, n, colour='#3f4446', alpha=0.7, d=0.007, circ=0.5):
        """n screws in a line along the body."""
        for k in range(n):
            s = s0 + (s1 - s0) * k / max(1, n - 1)
            self.band(s - d / 2, s + d / 2, colour, alpha, t - d / circ / 2, t + d / circ / 2)
        return self

    def hatch(self, s0, s1, t0, t1, colour='#33373a', alpha=0.6, fill=None, w=0.004):
        dt = 1.0 / self.rows
        if fill:
            self.band(s0, s1, fill, 1, t0, t1)
        for a in ((s0, s1, t0, t0 + dt), (s0, s1, t1 - dt, t1), (s0, s0 + w, t0, t1), (s1 - w, s1, t0, t1)):
            self.band(a[0], a[1], colour, alpha, a[2], a[3])
        return self

    def wear(self, amount=1.0, streaks=0.5):
        """Handling marks and grime, darker below; smooth, so the file stays small."""
        n = 0.030 * _noise(self.rows, self.w, (3, 14), self.rng) + 0.022 * _noise(self.rows, self.w, (9, 70), self.rng)
        n += 0.05 * streaks * np.minimum(0, _noise(self.rows, self.w, (18, 9), self.rng))
        below = np.cos(np.arange(self.rows) / self.rows * 2 * np.pi)[:, None]
        self.a = np.clip(self.a * (1 + amount * (n + 0.025 * below)[..., None]), 0, 1)
        return self


class Atlas:
    def __init__(self):
        self.a = np.ones((SIZE, SIZE, 3), np.float32)
        self.strips, self.cells = [], []
        self.half = [0, 0]                                # next free row of the two columns of strips
        self.shelves = []

    def strip(self, length, rows=ROWS, wide=False):
        """Paint for a body `length` m long. All strips come before the first cell."""
        c = 0 if wide or self.half[0] <= self.half[1] else 1
        y = (max(self.half) if wide else self.half[c]) + PAD
        s = Strip(self, c * SIZE // 2 + PAD, y, (SIZE if wide else SIZE // 2) - 2 * PAD, rows, length, len(self.strips) + 7)
        for k in ((0, 1) if wide else (c,)):
            self.half[k] = y + rows + PAD
        self.strips.append(s)
        return s

    def _place(self, w, h):
        """The lowest shelf it fits well, or a new one."""
        w, h = w + 2 * PAD, h + 2 * PAD
        fits = [s for s in self.shelves if s[2] >= h and s[0] + w <= SIZE]
        s = min(fits, key=lambda s: s[2]) if fits else None
        if s is None or s[2] > 1.35 * h:
            y = self.used()
            if y + h <= SIZE:
                s = [0, y, h]
                self.shelves.append(s)
            elif s is None:
                raise RuntimeError('the atlas is full')
        s[0] += w
        return s[0] - w + PAD, s[1] + PAD

    def used(self):
        return self.shelves[-1][1] + self.shelves[-1][2] if self.shelves else max(self.half)

    def _put(self, a):
        h, w = a.shape[:2]
        x, y = self._place(w, h)
        self.a[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = np.pad(a, ((PAD, PAD), (PAD, PAD), (0, 0)), 'edge')
        self.cells.append((x, y, w, h))
        return (x / SIZE, 1 - (y + h) / SIZE, w / SIZE, h / SIZE)          # u, v of the lower left, width, height

    def words(self, strip, s0, s1, t0, t1, height, lines, colour, left):
        """A lettering cell: the strip between s0..s1 and t0..t1 (turns), `height` m high, with lines [(words, capitals in m, x 0..1)].
        left: seen from the left side (the nose at the reader's left). Returns the cell for Shape.grid."""
        mm = MM[height > 0.11]
        w, h = int((s1 - s0) * 1000 / mm), int(height * 1000 / mm)
        cs = (s0 + (s1 - s0) * (np.arange(w) + 0.5) / w) / strip.length * strip.w - 0.5
        rs = (t0 + (t1 - t0) * (np.arange(h) + 0.5) / h) * strip.rows - 0.5
        c0, r0 = np.floor(cs).astype(int), np.floor(rs).astype(int)
        fc, fr = (cs - c0)[None, :, None], (rs - r0)[:, None, None]
        g = lambda r, c: strip.a[r % strip.rows][:, c.clip(0, strip.w - 1)]
        a = (g(r0, c0) * (1 - fc) + g(r0, c0 + 1) * fc) * (1 - fr) + (g(r0 + 1, c0) * (1 - fc) + g(r0 + 1, c0 + 1) * fc) * fr
        # as it lies on the strip: s to the right, turns downward. On the left side a reader sees turns upward, on the right one s to the left
        a = a[::-1] if left else a[:, ::-1]
        a = a.copy()
        total = sum(l[1] * 1.5 for l in lines) * 1000 / mm
        y = (h - total) / 2
        for words, cap, at in lines:
            px = cap * 1000 / mm
            m = _text(words, px)
            top, x = int(y + px * 0.25 - px * 0.42 - 2), int(at * w)
            r = slice(max(0, top), min(h, top + m.shape[0]))
            m = m[r.start - top:r.stop - top, :max(0, w - x)]
            k = (m * 0.92)[..., None]
            a[r, x:x + m.shape[1]] = a[r, x:x + m.shape[1]] * (1 - k) + rgb(colour) * k
            y += px * 1.5
        return self._put(a)

    def pattern(self, w, h, draw):
        """A cell that multiplies the vertex colours: draw(x 0..1, y 0..1 from the root) → brightness, coordinates as arrays."""
        y, x = np.mgrid[0:h, 0:w]
        return self._put(np.repeat(np.clip(draw((x + 0.5) / w, 1 - (y + 0.5) / h), 0, 1)[..., None], 3, 2).astype(np.float32))

    def image(self):
        """The finished picture as bytes, bottom row first (as Blender has it)."""
        for s in self.strips:
            p = np.pad(np.pad(s.a, ((PAD, PAD), (0, 0), (0, 0)), 'wrap'), ((0, 0), (PAD, PAD), (0, 0)), 'edge')
            self.a[s.y - PAD:s.y + s.rows + PAD, s.x - PAD:s.x + s.w + PAD] = p
        return np.round(self.a[::-1] * 255).astype(np.uint8)
