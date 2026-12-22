"""The boom operator's station: what he sees lying on his stomach, looking aft and down through the pod's window.

Everything is laid out in the eye frame S: origin at the operator's eye, x to the right of the view, y up, -z along the view
(28 degrees below the tanker's axis, looking aft). Every surface is a grid patch with its own rectangle in one 2048 sheet, so
light can be baked on it. operator.py turns the patches into a mesh, paint_op.py paints them: both read this module.
"""
import math
import numpy as np

PI = math.pi
N, PAD = 2048, 6
EYE = (0.0, -1.42, 8.85)
PITCH = math.radians(-28)


def to_model():
    """S -> model matrix: the view's right is the aircraft's left."""
    c, s = math.cos(PITCH), math.sin(PITCH)
    rx = np.array([[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]], float)
    ry = np.diag([-1.0, 1, -1, 1])
    m = ry @ rx
    m[:3, 3] = EYE
    return m


class Patch:
    """Grid of points (rows, cols, 3) with metric u (across, cols) and v (down, rows); d texels per metre."""

    def __init__(self, name, kind, P, U, V, d, node='station', out=None, skip=None, smooth=True):
        self.name, self.kind, self.P, self.d, self.node, self.skip, self.smooth = name, kind, np.asarray(P, float), float(d), node, skip, smooth
        self.U = np.broadcast_to(np.asarray(U, float), self.P.shape[:2]).copy()
        V = np.asarray(V, float)
        self.V = np.broadcast_to(V[:, None] if V.ndim == 1 else V, self.P.shape[:2]).copy()
        self.u0, self.v0 = self.U.min(), self.V.min()
        self.w = int(math.ceil((self.U.max() - self.u0) * d)) + 2 * PAD
        self.h = int(math.ceil((self.V.max() - self.v0) * d)) + 2 * PAD
        self.x = self.y = 0
        # which side is seen: away from `out` (a point or one per row), default towards the eye
        Q = self.P
        n = np.cross(Q[1:, :-1] - Q[:-1, :-1], Q[:-1, 1:] - Q[:-1, :-1]) + np.cross(Q[:-1, 1:] - Q[1:, 1:], Q[1:, :-1] - Q[1:, 1:])
        c = (Q[1:, 1:] + Q[:-1, :-1]) / 2
        if out is None:
            want = -c
        else:
            o = np.asarray(out, float)
            o = (o[1:] + o[:-1])[:, None] / 2 if o.ndim == 2 else o
            want = c - o
        self.flip = (n * want).sum() > 0

    def uv(self):
        a = self.x + PAD + (self.U - self.u0) * self.d
        b = self.y + PAD + (self.V - self.v0) * self.d
        return np.stack([a / N, 1 - b / N], -1)

    def texels(self):
        a, b = np.meshgrid(np.arange(self.w) + .5, np.arange(self.h) + .5)
        return (a - PAD) / self.d + self.u0, (b - PAD) / self.d + self.v0


def length(P, axis):
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=axis), axis=-1).mean(1 - axis))])


def sheet(name, kind, P, d, **kw):
    P = np.asarray(P, float)
    return Patch(name, kind, P, length(P, 1), length(P, 0), d, **kw)


def frame_of(axis, ref=(0, 1, 0)):
    a = np.asarray(axis, float); a = a / np.linalg.norm(a)
    r = np.asarray(ref, float)
    if abs(a @ r) > .95 * np.linalg.norm(r):
        r = np.array([1.0, 0, 0])
    x = np.cross(r, a); x /= np.linalg.norm(x)
    return x, np.cross(a, x), a


def lathe(name, kind, prof, o, axis, d, n=14, ref=(0, 1, 0), node='station', lobes=None):
    """prof: (radius, height) from the foot to the top. lobes: (count, depth) flutes on it."""
    x, y, a = frame_of(axis, ref)
    t = np.linspace(0, 2 * PI, n + 1)
    pr = np.asarray(prof, float)
    r = pr[:, 0][:, None] * np.ones(n + 1)
    if lobes:
        k = np.clip(pr[:, 2] if pr.shape[1] > 2 else 1, 0, 1)
        r = r * (1 - np.asarray(k)[:, None] * lobes[1] * (.5 + .5 * np.cos(lobes[0] * t)))
    P = np.asarray(o, float) + (r * np.cos(t))[..., None] * x + (r * np.sin(t))[..., None] * y + pr[:, 1][:, None, None] * a
    v = np.concatenate([[0], np.cumsum(np.hypot(np.diff(pr[:, 0]), np.diff(pr[:, 1])))])
    c = np.asarray(o, float) + a * (pr[:, 1].min() - .3 * np.ptp(pr[:, 1]) - .2 * pr[:, 0].max())
    return Patch(name, kind, P, t * pr[:, 0].max(), v, d, node=node, out=c)


def spline(pts, n):
    """Catmull-Rom through the points."""
    p = np.asarray(pts, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for t in np.linspace(0, len(p) - 3 - 1e-9, n):
        i = int(t); f = t - i
        a, b, c, d = p[i:i + 4]
        out.append(.5 * ((2 * b) + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)


def tube(name, kind, path, r, d, n=10, node='station', ribs=0, depth=0.0):
    path = np.asarray(path, float)
    m = len(path)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    T = np.gradient(path, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    x, _, _ = frame_of(T[0])
    t = np.linspace(0, 2 * PI, n + 1)
    P = np.empty((m, n + 1, 3))
    r = np.broadcast_to(r, m) * (1 - depth * (.5 + .5 * np.cos(2 * PI * ribs * s / s[-1])) if ribs else 1.0)
    for i in range(m):
        x = x - T[i] * (x @ T[i]); x /= np.linalg.norm(x)
        y = np.cross(T[i], x)
        P[i] = path[i] + r[i] * (np.cos(t)[:, None] * x + np.sin(t)[:, None] * y)
    return Patch(name, kind, P, t * r.max(), s, d, node=node, out=path)


def block(name, kind, o, ex, ey, ez, d, node='station', faces='FLRTB', bevel=.12):
    """Box round o with half axes ex, ey, ez (ez towards the viewer); the front has a bevelled edge."""
    o, ex, ey, ez = (np.asarray(a, float) for a in (o, ex, ey, ez))
    k = min(np.linalg.norm(ex), np.linalg.norm(ey)) * bevel
    a, b = 1 - k / np.linalg.norm(ex), 1 - k / np.linalg.norm(ey)
    c = 1 - k / np.linalg.norm(ez)
    ring = lambda sx, sy, z: np.array([o + ex * x * sx + ey * y * sy + ez * z for x, y in ((-1, 1), (1, 1), (1, -1), (-1, -1), (-1, 1))])  # noqa: E731
    rows = np.stack([ring(1, 1, -1), ring(1, 1, c), ring(a, b, 1)])
    u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring(1, 1, 0), axis=0), axis=1))])
    v = length(rows, 0)
    top = np.array([[o + ex * x * a + ey * y * b + ez for x in (-1, 1)] for y in (1, -1)])
    return [Patch(name + '_side', kind, rows, u, v, d, node=node, out=o, smooth=False), sheet(name + '_top', kind, top, d, node=node, out=o)]


# ------------------------------------------------------------------ outlines of the window
def outline(poly, c, n=144, soft=2.2):
    """Rounded polygon sampled by direction from c, starting straight up, going right."""
    p = np.asarray(poly, float) - c
    t = np.linspace(0, 2 * PI, n, endpoint=False)
    D = np.stack([np.sin(t), np.cos(t)], -1)
    r = np.full(n, 1e9)
    for a, b in zip(p, np.roll(p, -1, 0)):
        e = b - a
        den = D[:, 0] * -e[1] + D[:, 1] * e[0]
        s = (a[0] * -e[1] + a[1] * e[0]) / np.where(np.abs(den) < 1e-9, 1e-9, den)
        ok = s > 0
        q = D * s[:, None]
        w = ((q - a) @ e) / (e @ e)
        ok &= (w >= -1e-6) & (w <= 1 + 1e-6)
        r = np.where(ok & (s < r), s, r)
    g = np.exp(-.5 * (np.arange(-9, 10) / soft) ** 2); g /= g.sum()
    r = np.convolve(np.concatenate([r[-9:], r, r[:9]]), g, 'valid')
    return D * r[:, None] + c


def grow(o, off):
    t = np.roll(o, -1, 0) - np.roll(o, 1, 0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    return o + np.stack([-t[:, 1], t[:, 0]], -1) * off


def lift(o, z):
    o = np.vstack([o, o[:1]])
    return np.column_stack([o, np.broadcast_to(-np.asarray(z, float), len(o))])


C = np.array([0, .02])
OUTER = outline([(-.43, .408), (.43, .408), (.647, .13), (.647, -.05), (.40, -.29), (-.40, -.29), (-.647, -.05), (-.647, .13)], C)
INNER = outline([(-.35, .265), (.35, .265), (.456, .15), (.456, -.10), (.34, -.214), (-.34, -.214), (-.456, -.10), (-.456, .15)], C)
D_OUT, D_IN = 1.12, .64

# ------------------------------------------------------------------ console: metres from the middle of its top edge, y down
CW, CH = .37, .285
C_TOP, C_LOW = np.array([0, -.268, -.605]), np.array([0, -.398, -.352])
C_DOWN = (C_LOW - C_TOP) / np.linalg.norm(C_LOW - C_TOP)
C_OUT = np.cross([1.0, 0, 0], -C_DOWN)


def on_console(x, y, h=0.0):
    return C_TOP + np.array([1.0, 0, 0]) * x + C_DOWN * y + C_OUT * h


GAUGES = {'az': (-.205, .056, .036), 'tel': (-.112, .058, .041), 'el': (-.012, .058, .041), 'flow': (.080, .052, .031)}
KNOBS = [(-.300, .152), (-.238, .152), (-.176, .152), (-.100, .152), (-.024, .152), (.062, .152), (.138, .152),
         (-.300, .225), (-.238, .225), (-.176, .225), (-.100, .225), (-.024, .225)]
SIDE_KNOBS = [(.316, .042), (.316, .106), (.316, .170), (.316, .234)]
TOGGLES = [(-.335, .046), (-.300, .046), (.062, .225), (.100, .225), (.138, .225), (.215, .152), (.250, .152)]
SIGNALS = {'ready': (.150, .036), 'contact': (.196, .036), 'disconnect': (.242, .036)}


def side_window(i, j):
    """Cells of the wall left open for the two side windows."""
    n = len(OUTER) + 1
    return 2 <= i < 4 and (29 <= j <= 37 or n - 39 <= j <= n - 31)


def build():
    out = []
    X = np.array([1.0, 0, 0])
    n = len(OUTER) + 1
    # outer opening in the pod's skin: edge, black seal, screwed frame
    rows = [lift(OUTER, D_OUT + .10), lift(OUTER, D_OUT + .012), lift(grow(OUTER, .004), D_OUT + .002), lift(grow(OUTER, .013), D_OUT - .002),
            lift(grow(OUTER, .022), D_OUT + .002)]
    out.append(sheet('seal', 'seal', rows, 440))
    rows = [lift(grow(OUTER, .022), D_OUT + .004), lift(grow(OUTER, .024), D_OUT - .012), lift(grow(OUTER, .062), D_OUT - .012), lift(grow(OUTER, .064), D_OUT)]
    out.append(sheet('skinframe', 'greenframe', rows, 540))
    # cavity between skin and pressure window, in yellow-green primer, with stiffeners standing on it
    a, b = grow(OUTER, .064), grow(INNER, .012)
    f = np.linspace(0, 1, 9)
    bulge = lambda t: .035 * math.sin(PI * t)                                 # noqa: E731
    rows = [lift(grow(a * (1 - t) + b * t, bulge(t)), (D_OUT) * (1 - t) + (D_IN + .03) * t) for t in f]
    out.append(sheet('cavity', 'zinc', rows, 560))
    m = grow(a * .5 + b * .5, .035)
    for k in range(6, n - 1, 9):                                             # webs
        p0, p1 = lift(a, D_OUT)[k], lift(b, D_IN + .03)[k]
        inw = np.append(C - m[k], 0); inw /= np.linalg.norm(inw)
        tan = np.cross(inw, (p1 - p0) / np.linalg.norm(p1 - p0))
        w = []
        for t in np.linspace(.04, .96, 7):
            i = min(int(t * 8), 7); g = t * 8 - i
            q = rows[i][k] * (1 - g) + rows[i + 1][k] * g
            w.append([q - inw * .002 + tan * .0045, q + inw * .030 * math.sin(PI * min(max(t, .12), .88)) + tan * .0045,
                      q + inw * .030 * math.sin(PI * min(max(t, .12), .88)) - tan * .0045, q - inw * .002 - tan * .0045])
        out.append(sheet(f'web{k}', 'zincweb', np.swapaxes(np.array(w), 0, 1), 420, out=np.mean([p0, p1], 0) - inw * .2, smooth=False))
    # pressure window: sealant bead, thick riveted frame
    rows = [lift(INNER, D_IN + .028), lift(grow(INNER, .001), D_IN + .006), lift(grow(INNER, .005), D_IN), lift(grow(INNER, .010), D_IN + .001),
            lift(grow(INNER, .012), D_IN + .006)]
    out.append(sheet('bead', 'sealant', rows, 760))
    rows = [lift(grow(INNER, .010), D_IN + .008), lift(grow(INNER, .012), D_IN - .020), lift(grow(INNER, .015), D_IN - .023), lift(grow(INNER, .056), D_IN - .023),
            lift(grow(INNER, .059), D_IN - .020), lift(grow(INNER, .060), D_IN + .02)]
    out.append(sheet('frame', 'frame', rows, 745))
    # wall of the pod round it, with a hole for each side window
    F0 = grow(INNER, .058)
    big = outline([(-1.15, .66), (1.15, .66), (1.15, -.60), (-1.15, -.60)], C, soft=5)
    ts = [0, .10, .22, .34, .5, .72, 1.0]
    rows = [lift(F0 * (1 - t) + big * t, (D_IN + .015) * (1 - t) + .30 * t + .03 * math.sin(PI * t)) for t in ts] + [lift(big * 1.04, -.35)]
    out.append(sheet('wall', 'wall', rows, 250, skip=side_window))
    W = np.array(rows)
    for s, js in ((1, (28, 39)), (-1, (n - 40, n - 29))):
        # frame round the hole, proud of the wall
        i0, i1 = 2, 4
        k = np.array([W[i0, js[0]], W[i0, js[1]], W[i1, js[1]], W[i1, js[0]]])
        mid = k.mean(0)
        o = np.vstack([k, k[:1]])
        inn = mid + (o - mid) * .80
        toeye = -mid / np.linalg.norm(mid)
        dense = lambda q: np.concatenate([np.linspace(q[i], q[i + 1], 7)[:-1] for i in range(4)] + [q[-1:]])      # noqa: E731
        o, inn = dense(o), dense(inn)
        rr = [mid + (o - mid) * 1.06, mid + (o - mid) * 1.04 + toeye * .018, inn + toeye * .018, inn - toeye * .03]
        out.append(sheet(f'sideframe{s}', 'frame', rr, 520, smooth=False))
    # overhead blanket hanging into the view, with a rolled edge
    u = np.linspace(-1, 1, 41)
    rows = []
    for t in np.linspace(0, 1, 13):
        y = .322 + .018 * np.cos(u * 1.4) + .22 * t ** 1.3 - .012 * np.exp(-t * 14)
        z = .600 - .34 * t + .020 * np.sin(u * 7) * t * (1 - t)
        puff = .010 * np.abs(np.sin(u * PI * 4)) ** .6 * np.abs(math.sin(t * PI * 3)) ** .6
        rows.append(np.column_stack([u * (.52 + .4 * t), y - puff, -(z - puff)]))
    top = np.array(rows)
    lip = top[0] + [0, .02, -.03]
    out.append(sheet('blanket', 'quilt', np.concatenate([lip[None], top]), 520))
    # leather roll between frame and console
    p = np.column_stack([np.linspace(-.44, .44, 25), -.272 - .004 * np.cos(np.linspace(-9, 9, 25)), np.full(25, -.612)])
    out.append(tube('roll', 'leather', p, .0135, 700, n=10))
    # console
    g = np.array([[on_console(x, y) for x in np.linspace(-CW, CW, 9)] for y in np.linspace(0, CH, 5)])
    out.append(Patch('console', 'console', g, np.linspace(-CW, CW, 9), np.linspace(0, CH, 5), 1400))
    for s in (-1, 1):                                                         # raised rails at its sides
        out += block(f'rail{s}', 'black', on_console(s * (CW + .010), CH / 2, .004), X * .010, -C_DOWN * CH / 2, C_OUT * .012, 420)
        # side walls falling away outboard, with a map pocket
        q = np.array([[on_console(s * (CW + .02 + .30 * a), CH * b, .02 + .16 * a) for a in np.linspace(0, 1, 5)] for b in np.linspace(0, 1, 4)])
        out.append(sheet(f'flank{s}', 'sidepanel', q, 520))
    out += block('split', 'black', on_console(.272, CH / 2, .001), X * .0035, -C_DOWN * CH / 2, C_OUT * .003, 420)
    for k, (x, y, r) in GAUGES.items():
        o = on_console(x, y)
        out.append(lathe('bezel_' + k, 'bezel', [(r * 1.17, 0), (r * 1.17, .004), (r * 1.10, .007), (r * 1.02, .007), (r * .97, .003), (r * .97, .0004)], o, C_OUT, 700, 32, ref=-C_DOWN))
        t = np.linspace(0, 2 * PI, 33)
        P = np.array([[on_console(x + q * math.sin(a), y - q * math.cos(a), .0008) for a in t] for q in (0, r)])
        U = np.array([q * np.sin(t) for q in (0, r)]); V = np.array([-q * np.cos(t) for q in (0, r)])
        out.append(Patch('dial_' + k, 'dial_' + k, P, U, V, 1700))
        # needle on its own node, pointing up at rest
        nd = [[-.0016, .30], [-.0011, -.55], [0, -.84], [.0011, -.55], [.0016, .30]]
        a = np.array([on_console(x + p, y + q * r, .0032) for p, q in nd])
        b = np.array([on_console(x, y + q * r, .0040) for _, q in nd])
        out.append(sheet('needle_' + k, 'needle', np.stack([a, b]), 900, node='needle_' + k, smooth=False))
        out[-1].flip = np.cross(b[0] - a[0], a[1] - a[0]) @ C_OUT > 0
        out.append(lathe('hub_' + k, 'black', [(.0042, 0), (.0040, .0022), (0, .0026)], on_console(x, y, .003), C_OUT, 700, 12))
    for i, (x, y) in enumerate(KNOBS + SIDE_KNOBS):
        big_ = i >= len(KNOBS)
        r = .0135 if big_ else .0118
        a = .7 * math.sin(i * 2.4)
        ref = -C_DOWN * math.cos(a) + X * math.sin(a)
        out.append(lathe(f'knob{i}', 'knob', [(r * 1.32, 0, 0), (r * 1.30, .0035, 0), (r * 1.02, .0060, 0), (r, .0070, 1), (r * .92, .0165, 1), (r * .84, .0180, 1), (0, .0182, 0)],
                         on_console(x, y), C_OUT, 820, 24, ref=ref, lobes=(6, .17)))
        tip = ref / np.linalg.norm(ref)
        P = np.array([[on_console(x, y, .0186) + tip * r * q + np.cross(C_OUT, tip) * w for w in (-.0011, .0011)] for q in (.95, .1)])
        out.append(sheet(f'mark{i}', 'white', P, 900))
    for i, (x, y) in enumerate(TOGGLES):
        o = on_console(x, y)
        out.append(lathe(f'nut{i}', 'steel', [(.0062, 0), (.0062, .0022), (.0046, .0030), (.0034, .0042)], o, C_OUT, 700, 6))
        d = C_OUT + C_DOWN * (.42 if i % 2 else -.42)
        out.append(lathe(f'bat{i}', 'steel', [(.0016, 0), (.0021, .008), (.0027, .0155), (.0022, .0175), (0, .0180)], o + C_OUT * .003, d, 700, 8))
    for k, (x, y) in SIGNALS.items():
        o = on_console(x, y)
        out.append(lathe('ring_' + k, 'bezel', [(.0150, 0), (.0150, .004), (.0128, .0055), (.0120, .0040)], o, C_OUT, 700, 20))
        cap = [(.0121, .0030), (.0112, .0080), (.0070, .0104), (0, .0112)]
        out.append(lathe('cap_' + k, 'cap_' + k, cap, o, C_OUT, 700, 18))
        out.append(lathe('lit_' + k, 'white', [(r * 1.03, h * 1.03) for r, h in cap], o, C_OUT, 200, 18, node='lit_' + k))
    # circuit breaker panel, upper left, facing him
    o = np.array([-.700, .185, -.505]); fz = -o / np.linalg.norm(o); fx = np.cross([0, 1, 0], fz); fx /= np.linalg.norm(fx); fy = np.cross(fz, fx)
    W_, H_ = .105, .155
    g = np.array([[o + fx * a * W_ + fy * b * H_ for a in np.linspace(-1, 1, 3)] for b in np.linspace(1, -1, 4)])
    out.append(Patch('breakers', 'breakers', g, np.linspace(-W_, W_, 3), np.linspace(-H_, H_, 4), 1000))
    out += block('breakbox', 'black', o - fz * .022, fx * (W_ + .006), fy * (H_ + .006), fz * .020, 420)
    for i in range(5):
        for j in range(7):
            c = o + fx * (-.080 + .040 * i) + fy * (.118 - .040 * j)
            out.append(lathe(f'cb{i}{j}', 'breaker', [(.0072, 0), (.0070, .003), (.0044, .0036), (.0044, .0105), (.0036, .0115), (0, .0117)], c, fz, 620, 9))
    # grey tubular struts and brackets left, corrugated air hose and cables right
    grey = lambda k, pts, r, m_=2, nn=12: out.append(tube(k, 'strut', spline(pts, m_) if m_ > 2 else pts, r, 520, n=nn))                     # noqa: E731
    grey('strut0', [(-.560, .50, -.590), (-.530, -.30, -.600)], .0125)
    grey('strut1', [(-.605, .50, -.560), (-.590, -.34, -.560)], .0095)
    grey('strut2', [(-.545, .06, -.590), (-.86, -.10, -.36)], .0085)
    grey('strut3', [(.560, .50, -.60), (.575, -.32, -.60)], .0115)
    for y in (.215, -.055):
        x = -.545 + (y - .1) * -.0375
        out += block(f'clamp{y}', 'strut', (x - .022, y, -.578), X * .046, np.array([0, .016, 0]), np.array([0, 0, .020]), 520)
        for q in (-.034, .034):
            out.append(lathe(f'bolt{y}{q}', 'steel', [(.0058, 0), (.0058, .0035), (.0040, .0045), (0, .0046)], (x - .022 + q * .85, y, -.558), (0, 0, 1), 700, 6))
    path = spline([(.05, .372, -.545), (.20, .352, -.560), (.36, .318, -.572), (.485, .235, -.575), (.530, .10, -.570), (.545, -.06, -.560), (.60, -.20, -.52), (.70, -.33, -.42)], 260)
    out.append(tube('hose', 'hose', path, .0215, 560, n=12, ribs=74, depth=.20))
    for k, (dx, r) in enumerate(((.0, .0042), (.012, .0034), (.021, .0030))):
        out.append(tube(f'cable{k}', 'cable', spline([(.612 + dx, .46, -.56), (.606 + dx, .2, -.575), (.622 + dx, .02, -.57), (.60 + dx, -.13, -.575), (.64 + dx, -.31, -.50)], 26), r, 420, n=6))
    for y in (.30, .10, -.09):
        out += block(f'tie{y}', 'strut', (.618, y, -.557), X * .024, np.array([0, .006, 0]), np.array([0, 0, .006]), 520)
    # flood lamp in the top left corner of the frame
    o, a = np.array([-.408, .292, -.585]), np.array([.40, -.62, .55])
    out.append(lathe('lamp', 'black', [(.012, -.020), (.017, -.012), (.018, .008), (.0165, .010), (.0145, .004)], o, a, 700, 18))
    out.append(lathe('lampglass', 'lampglass', [(.0146, .004), (.008, .0062), (0, .0068)], o, a, 700, 18))
    # telescope lever (left hand) and flight stick (right hand); both turn on their own nodes
    out.append(tube('lever_shaft', 'steel', spline([(-.478, -.44, -.44), (-.472, -.33, -.49), (-.462, -.262, -.525)], 9), .0075, 420, n=10, node='lever'))
    out.append(tube('lever_grip', 'grip', spline([(-.520, -.250, -.520), (-.462, -.240, -.532), (-.404, -.250, -.520)], 13), .0165 * (1 - .45 * np.abs(np.linspace(-1, 1, 13)) ** 6), 700, n=14, node='lever'))
    for s, x in ((-1, -.5215), (1, -.4025)):
        out.append(lathe(f'lever_cap{s}', 'grip', [(.0092, 0), (.0075, .003), (0, .0042)], (x, -.2505, -.5195), (s, -.12, .1), 500, 12, node='lever'))
    out.append(lathe('boot', 'leather', [(.045, 0), (.040, .012), (.030, .016), (.032, .026), (.021, .032), (.022, .042), (.013, .050)], (.462, -.452, -.44), (0, 1, -.35), 460, 16))
    out.append(tube('stick_shaft', 'steel', spline([(.462, -.44, -.44), (.460, -.35, -.475)], 5), .010, 420, n=10, node='stick'))
    y = np.linspace(0, 1, 15)
    rad = np.interp(y, [0, .06, .14, .30, .45, .62, .80, .90, .97, 1], [.014, .0205, .0185, .0200, .0185, .0205, .0230, .0235, .0170, .004])
    out.append(tube('stick_grip', 'grip', np.column_stack([.460 - .012 * y ** 2, -.352 + .134 * y, -.474 - .030 * y + .020 * y ** 3]), rad, 760, n=16, node='stick'))
    out.append(lathe('stick_button', 'redcap', [(.0062, 0), (.0062, .005), (.0045, .0066), (0, .0068)], (.449, -.229, -.4625), (-.1, .35, 1), 700, 12, node='stick'))
    out.append(lathe('stick_hat', 'steel', [(.0070, 0), (.0070, .004), (.0040, .0052), (.0046, .0085), (0, .0092)], (.462, -.250, -.4595), (.1, .25, 1), 700, 12, node='stick'))
    pack(out)
    return out


NODES = {**{f'needle_{k}': on_console(x, y) for k, (x, y, r) in GAUGES.items()}, 'lever': (-.478, -.44, -.44), 'stick': (.462, -.44, -.44),
         **{f'lit_{k}': on_console(x, y) for k, (x, y) in SIGNALS.items()}}


def glass():
    """The pressure window's pane: a fan with u, v = 0..1 over the opening."""
    o = lift(grow(INNER, .004), D_IN + .010)
    lo, hi = o.min(0), o.max(0)
    P = np.vstack([o[:-1], [[*C, -(D_IN + .010)]]])
    uv = (P[:, :2] - lo[:2]) / (hi - lo)[:2]
    n = len(P) - 1
    return P, [[i, (i + 1) % n, n] for i in range(n)], uv


def pack(patches):
    """Skyline packing: every rectangle goes where its top edge ends up highest on the sheet."""
    sky = np.zeros(N, int)
    for p in sorted(patches, key=lambda p: (-p.h, -p.w)):
        assert p.w <= N, (p.name, p.w)
        top = np.lib.stride_tricks.sliding_window_view(sky, p.w)[::4].max(1)
        k = int(np.argmin(top))
        p.x, p.y = 4 * k, int(top[k])
        sky[p.x:p.x + p.w] = p.y + p.h
        assert p.y + p.h <= N, (p.name, p.w, p.h, p.y)
    return int(sky.max())


if __name__ == '__main__':
    ps = build()
    print(len(ps), 'patches, sheet used to row', pack(ps), 'triangles', sum(2 * (p.P.shape[0] - 1) * (p.P.shape[1] - 1) for p in ps))
