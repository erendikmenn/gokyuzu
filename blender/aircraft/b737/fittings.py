"""Fittings of the 737 flight deck: covers and clamps on the window posts, joints and fasteners of the lining, defogging slots, rim of the
overhead panel, rail and pads along the side walls, cradle of the pilots' tablet. All of them are coloured polygons (deck_trim.Trim) that
end up in flightdeck_parts: no draw call of their own. They follow the lining as built, found by casting rays at it."""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import deck_trim
import exterior as EXT
import fdlayout as FL
import interior as INT
import shape as S
from deck_trim import AFT, COLOURS, X, Z, post, unit

W = INT.TB                                  # deck frame -> Blender


class Layer:
    def __init__(self):
        self.polys = []

    def poly(self, corners, uvs, want):
        P = np.asarray(corners, float)
        n = INT.newell(P)
        if n @ n < 1e-18:
            return
        self.polys.append(P if n @ np.asarray(want) > 0 else P[::-1])


class Trim(deck_trim.Trim):
    def __init__(self):
        super().__init__(Layer)

    def pour(self, md, first):
        """Into a MeshData (Blender axes); the colour's place in COLOURS + first is the material slot."""
        v, base = [], md.nv
        for k, name in enumerate(COLOURS):
            for P in self.layers[name].polys:
                md.f.append(list(range(base + len(v), base + len(v) + len(P))))
                v.extend(P)
                md.uv.extend([(0.5, 0.5)] * len(P))
                md.mi.append(first + k)
                md.sharp.append(True)
        md.v = np.vstack([md.v, np.array(v)]) if base else np.array(v)

    def ribbon(self, colour, a, b, inward):
        """Flat strip between two lines of points."""
        for i in range(len(a) - 1):
            self.face(colour, [a[i], a[i + 1], b[i + 1], b[i]], inward)


class Lining:
    """The lining as built: points and directions on it (Blender axes)."""

    def __init__(self, shell):
        import bpy
        self.tree = BVHTree.FromObject(shell, bpy.context.evaluated_depsgraph_get())
        self.panes = {w.name: EXT.PaneFrame(w, 0.03) for w in EXT.cockpit_windows()}

    def hit(self, start, way):
        p, n, *_ = self.tree.ray_cast(Vector(start), Vector(way))
        if p is None:
            raise RuntimeError('no lining at %s' % (np.round(INT.from_b(np.asarray(start)), 2),))
        n = np.array(n)
        return np.array(p), n if n @ np.asarray(way) < 0 else -n

    def roof(self, x, y, d=0.0):
        p, n = self.hit(W(x, y, 3.45), (0, 0, 1))
        return p + n * d

    def wall(self, x, z, side, d=0.0):
        p, n = self.hit(W(x, side * .45, z), (side, 0, 0))
        return p + n * d

    def roof_line(self, xs, ys, d):
        return np.array([self.roof(x, y, d) for x, y in zip(xs, ys)])

    def edge(self, name, a, b, off, d, n=14, clear=False):
        """Points along the edge a -> b (corners of the window as drawn in shape.py), `off` metres outside the opening and `d` above the
        lining, measured into the room. clear: above its highest spots, not above its mean."""
        fr = self.panes[name]
        n, stations = (4 * n - 3 if clear else n), n
        a, b = np.array(a, float), np.array(b, float)
        e = unit(b - a)
        out = np.array([e[1], -e[0]])
        middle = fr.w.poly.mean(0)
        if (a - middle) @ out < 0:
            out = -out
        q = a + (b - a) * np.linspace(0, 1, n)[:, None] + out * off
        o = np.array([fr.w.to3(p, 0.0) for p in q])
        way = np.abs(fr.w.axis) if fr.w.kind == 'front' else fr.w.axis
        flat = o + way * (((fr.p0 - o) @ fr.n) / (way @ fr.n))[:, None]
        h = fr.height(self.tree, flat, -S.LINING_RIM)
        if clear:
            h = np.array([h[max(4 * i - 5, 0):4 * i + 6].min() for i in range(stations)])
            flat, n = flat[::4], stations
        k = np.exp(-.5 * (np.subtract.outer(np.arange(n), np.arange(n)) / 1.2) ** 2)       # (smoothed: the lining is faceted)
        h = (k / k.sum(1, keepdims=True)) @ h
        return flat + fr.n * (h - d)[:, None]


def joint(t, L, xs, ys, studs=.10):
    """Joint of two panels of the ceiling along (xs, ys) of the deck: dark gap, one bright edge, fasteners on both sides."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    way = np.gradient(np.stack([xs, ys], 1), axis=0)
    way /= np.linalg.norm(way, axis=1)[:, None]
    across = np.stack([-way[:, 1], way[:, 0]], 1)
    line = lambda k, d: L.roof_line(xs + across[:, 0] * k, ys + across[:, 1] * k, d)
    t.ribbon('gap', line(-.0024, .0026), line(.0024, .0026), -Z)
    t.ribbon('edge', line(.0024, .0029), line(.0040, .0029), -Z)
    run = np.r_[0, np.cumsum(np.hypot(np.diff(xs), np.diff(ys)))]
    for q in np.arange(studs / 2, run[-1], studs):
        i = min(int(np.searchsorted(run, q)), len(xs) - 1)
        a, b = np.interp(q, run, xs), np.interp(q, run, ys)
        for k in (-.018, .018):
            p, n = L.hit(W(a + across[i, 0] * k, b + across[i, 1] * k, 3.45), (0, 0, 1))
            t.stud(p + n * .0016, X, n, .0042)


def window_posts(t, L):
    w1, w2, w3 = S.WIN_W1, S.WIN_W2, S.WIN_W3
    room = W(3.05, 0, 3.75)
    edge = lambda name, w, i, j, off=.016, d=.0055: L.edge(name, w[i], w[j], off, d)
    post(t, [edge('W1L', w1, 0, 3), edge('W1R', w1, 0, 3)], True, room)
    for s, tag in ((-1, 'L'), (1, 'R')):
        post(t, [edge('W1' + tag, w1, 1, 2), edge('W2' + tag, w2, 0, 3)], False, room)
        post(t, [edge('W2' + tag, w2, 1, 2), edge('W3' + tag, w3, 0, 5)], False, room)
        defog(t, L, tag, s)
        # rubber seal and a worn bead round the opening of every pane
        for name, w in (('W1', w1), ('W2', w2), ('W3', w3)):
            for i in range(len(w)):
                j = (i + 1) % len(w)
                rows = [L.edge(name + tag, w[i], w[j], o, d, 12) for o, d in ((-.006, -.012), (-.003, .003), (.003, .0068), (.0065, .0068), (.0085, .0050))]
                for c, a, b in zip(('seal', 'seal', 'edge' if name != 'W1' or i else 'graphite', 'graphite'), rows, rows[1:]):
                    t.ribbon(c, a, b, room - a[6])


def defog(t, L, tag, side):
    """Moulded air outlet along the upper edge of the windshield: a cove from the glass up to a raised band with a row of slots. The lining
    is uneven there (a corner of the cut skin lies 5 mm from the glass), so every edge of the moulding is a smooth curve over its highest spot."""
    n = 26
    u = np.linspace(-1, 1, n)
    row = lambda o, d, clear=False: L.edge('W1' + tag, S.WIN_W1[3], S.WIN_W1[2], o, d, n, clear)
    lo, hi = row(.036, 0), row(.080, 0)
    out = np.cross(lo[-1] - lo[0], hi[n // 2] - lo[n // 2])
    out = unit(out if out @ (W(3.05, 0, 3.6) - lo[n // 2]) > 0 else -out)

    def mould(o, d):
        q = row(o, 0, True)
        curve = np.stack([np.polyval(np.polyfit(u, q[:, k], 3), u) for k in range(3)], 1)
        high = float(((q - curve) @ out)[2:-2].max())
        print('fittings: outlet %s, %.0f mm from the glass: raised %.1f mm' % (tag, 1000 * o, 1000 * high))
        return curve + out * (max(high, 0) + d)
    offs = (.010, .016, .023, .031, .036, .080, .084)
    lo, hi = mould(.036, .0085), mould(.080, .0085)
    rows = [row(.010, -.006), mould(.016, .003), mould(.023, .003), lo - out * .0035 + (lo - hi) * .08, lo, hi, row(.084, -.006)]
    for c, p, q in zip(('charcoal', 'graphite', 'graphite', 'edge', 'graphite', 'charcoal'), rows, rows[1:]):
        t.ribbon(c, p, q, out)
    floor = [row(o, -.010) for o in offs]
    for k, way in ((0, -1), (n - 1, 1)):                       # (its ends)
        for p, q, e, f in zip(rows, rows[1:], floor, floor[1:]):
            t.face('charcoal', [p[k], q[k], f[k], e[k]], unit(lo[-1] - lo[0]) * way)
    at = lambda x, v, d: np.array([np.interp(x, np.arange(n), (lo + (hi - lo) * v)[:, k]) for k in range(3)]) + out * d
    for x in np.arange(1.0, n - 2.0, .62):
        t.face('gap', [at(x, .16, .0014), at(x + .30, .16, .0014), at(x + .30, .84, .0014), at(x, .84, .0014)], out)
        t.face('trim', [at(x + .30, .16, .0014), at(x + .345, .16, .0014), at(x + .345, .84, .0014), at(x + .30, .84, .0014)], out)


def ceiling(t, L):
    for s in (-1, 1):
        joint(t, L, np.linspace(2.90, 4.10, 13), np.full(13, s * .465))
        joint(t, L, np.linspace(3.52, 4.10, 8), s * np.linspace(.800, 1.000, 8))
        for x, y in ((3.27, .655), (3.70, .855)):
            joint(t, L, np.full(6, x), s * np.linspace(.465, y, 6), .09)
        # grab handle over the side windows
        a, b = (W(*INT.from_b(L.roof(x, s * .840, .034))) for x in (3.55, 3.80))
        t.rod('charcoal', a, b, .0105, 10, 'graphite')
        for p, x in ((a, 3.565), (b, 3.785)):
            q, n = L.hit(W(x, s * .840, 3.45), (0, 0, 1))
            t.rod('graphite', q, q + n * .036, .013, 10, 'trim')
            t.rod('trim', q, q + n * .004, .022, 12, 'graphite')


def overhead_rim(t):
    """Folded frame round the overhead panel, with its fasteners."""
    (fo, fd, fl), (ao, ad, al) = FL.ov_frames()
    half = FL.OV_W / 2
    turn = lambda d: np.array((d[1], -d[0], d[2]), float)
    knee = np.array((fo[0], 0, fo[2])) + np.asarray(fd) * fl
    legs = ((np.array((fo[0], 0, fo[2])), np.asarray(fd), fl), (knee, np.asarray(ad), al))
    for o, d, length in legs:
        way = turn(d)
        n = np.cross(X, way)
        n = n if n[2] < 0 else -n                                     # out of the panel, down to the crew
        for s in (-1, 1):
            c = W(*(o + d * length / 2)) + X * s * (half + .009)
            t.box('graphite', c + n * .002, way, X, length, .024, .020, 'trim')
            t.box('edge', c + n * .0124 - X * s * .0105, way, X, length, .0022, .0018)
            for q in np.arange(.05, length, .10):
                t.stud(c + way * (q - length / 2) + n * .0120 + X * s * .002, X, n, .0042)
    for o, d, k in ((legs[0][0], np.asarray(fd), -1), (knee + np.asarray(ad) * al, np.asarray(ad), 1)):
        way = turn(d)
        n = np.cross(X, way)
        n = n if n[2] < 0 else -n
        c = W(*o) + way * k * .009
        t.box('graphite', c + n * .002, X, way, FL.OV_W + .042, .024, .020, 'trim')
        t.box('edge', c + n * .0124 - way * k * .0105, X, way, FL.OV_W, .0022, .0018)
        for x in np.arange(-half + .05, half, .10):
            t.stud(c + X * x + n * .0120, X, n, .0042)


def side_wall(t, L, side):
    """Ledge under the side windows: aluminium rail, padded arm rest, clamps, joints of the wall, release marks of the window."""
    xs = np.linspace(2.60, 3.98, 24)
    top = np.array([W(x, side * INT.wall_y(x, 1), INT.WALL[1][0]) for x in xs])
    inb = np.array([-side, 0, 0.])
    shape = ((-.012, .0), (-.012, .007), (-.004, .011), (.006, .011), (.010, .006), (.010, -.012), (.006, -.015), (-.002, -.015))
    t.sweep(('gap', 'graphite', 'edge', 'silver', 'edge', 'graphite', 'seal', 'gap'), np.stack([top + inb * a + Z * b for a, b in shape], 1), 'graphite')
    p = lambda x, k, f: W(x, side * ((1 - f) * INT.wall_y(x, k) + f * INT.wall_y(x, k + 1)), (1 - f) * INT.WALL[k][0] + f * INT.WALL[k + 1][0])

    def frame(x, k, f):
        c = p(x, k, f)
        u = unit(p(x + .02, k, f) - p(x - .02, k, f))
        v = unit(p(x, k, f + .05) - p(x, k, f - .05) if .05 < f < .95 else p(x, k, .9) - p(x, k, .1))
        n = unit(np.cross(u, v))
        return c, u, v, n if n @ inb > 0 else -n
    # clamps of the rail
    for x in (2.68, 2.93, 3.48, 3.78):
        c, u, v, n = frame(x, 1, .10)
        t.box('gap', c + n * .004, u, v, .046, .034, .012)
        t.box('graphite', c + n * .010, u, v, .040, .028, .014, 'trim')
        t.box('edge', c + n * .0175 - v * .010, u, v, .036, .0016, .0014)
        for a in (-.012, .012):
            t.stud(c + n * .0172 + u * a + v * .003, u, n, .0040)
    # joints and fasteners: down the dark band, and in a row over the light part below it
    for x in (2.80, 3.14, 3.46, 3.84):
        a, b = frame(x, 1, .06), frame(x, 1, .96)
        t.box('gap', (a[0] + b[0]) / 2 + a[3] * .0006, a[1], a[2], .0040, .140, .0016)
        t.box('edge', (a[0] + b[0]) / 2 + a[3] * .0008 + a[1] * .0030, a[1], a[2], .0014, .140, .0016)
    for x in np.arange(2.58, 4.0, .085):
        c, u, v, n = frame(x, 1, .93)
        t.stud(c + n * .0006, u, n, .0038)
    for x in np.arange(2.56, 4.0, .115):
        c, u, v, n = frame(x, 3, .10)
        t.stud(c + n * .0006, u, n, .0044)
    # yellow and black release marks beside the crank of the window
    c, u, v, n = frame(3.225, 0, .5)
    a, b = W(3.02, side * INT.wall_y(3.02, 0), INT.WALL[0][0]), W(3.16, side * INT.wall_y(3.16, 0), INT.WALL[0][0])
    u, m = unit(b - a), (a + b) / 2 + inb * .024 - Z * .002
    v = unit(np.cross(Z, u))
    t.box('gap', m, u, v, .134, .026, .006, 'seal')
    for k in range(6):
        q = m - u * .061 + Z * .0036 + u * .0205 * k
        t.face('yellow', [q - v * .010, q + u * .010 - v * .010, q + u * .0175 + v * .010, q + u * .0075 + v * .010], Z)
    # padded arm rest on the ledge
    a, b = 3.50, 3.86
    ring = []
    for x in np.r_[a, a + .012, np.linspace(a + .03, b - .03, 5), b - .012, b]:
        k = .55 if x in (a, b) else .9 if x in (a + .012, b - .012) else 1
        o = W(x, side * (INT.wall_y(x, 0) - .024), INT.WALL[0][0] - .004)
        ring.append([o + inb * dy * k + Z * dz * k for dy, dz in ((-.030, 0), (-.030, .020), (-.022, .030), (.016, .031), (.030, .022), (.033, .004), (.028, -.004))])
    t.sweep(('gap', 'charcoal', 'graphite', 'graphite', 'graphite', 'charcoal', 'seal'), ring, 'charcoal')


def console_edge(t, side):
    """Worn strip and fasteners along the inboard edge of the low console."""
    y = side * (FL.CONSOLE_Y_IN + .006)
    c = W((FL.CONSOLE_X0 + FL.CONSOLE_X1) / 2, y, FL.CONSOLE_Z + .003)
    length = FL.CONSOLE_X1 - FL.CONSOLE_X0
    t.box('trim', c, AFT, X, length, .018, .006, 'paint')
    t.box('edge', c - X * side * .0085 + Z * .002, AFT, X, length, .0026, .004, 'edge')
    for x in np.arange(FL.CONSOLE_X0 + .04, FL.CONSOLE_X1, .115):
        t.stud(W(x, y + side * .001, FL.CONSOLE_Z + .006), AFT, Z, .0040)


def shield(t):
    """Rolled seams of the glareshield: a bright worn lip along its aft edge, its joints, padded rim under the mode panel."""
    ys = np.r_[np.linspace(-.90, -.72, 6), np.linspace(-.70, .70, 15), np.linspace(.72, .90, 6)]

    def rim(y, dx, dz):
        a = abs(y)
        sx = INT.gs_x_aft(a)
        return W(FL.GS_FACE_TOP[0] + sx + dx, y, FL.GS_FACE_TOP[1] + dz)
    line = lambda dx, dz: np.array([rim(y, dx, dz) for y in ys])
    prof = ((-.012, .0165), (.001, .0115), (.0062, .003), (.0060, -.004), (.0010, -.006))
    rows = [line(*q) for q in prof]
    for c, a, b in zip(('charcoal', 'graphite', 'charcoal', 'seal'), rows, rows[1:]):
        t.ribbon(c, a, b, Z * .5 + AFT)
    for y in (-.70, -.36, .36, .70):
        t.box('gap', rim(y, -.014, .0178), AFT, X, .030, .0024, .0014)
        t.box('gap', rim(y, .0060, .0), Z, X, .012, .0024, .0016)
    lower = lambda dx, dz: np.array([W(FL.GS_FACE_BOT[0] + dx, y, FL.GS_FACE_BOT[1] + dz) for y in np.linspace(-.69, .69, 9)])
    rows = [lower(*q) for q in ((-.002, .002), (.007, .002), (.010, -.003), (.008, -.010), (-.004, -.012))]
    for c, a, b, want in zip(('seal', 'graphite', 'charcoal', 'gap'), rows, rows[1:], (Z, AFT + Z, AFT, -Z)):
        t.ribbon(c, a, b, want)
    for y in np.arange(-.63, .64, .18):
        t.stud(W(FL.GS_FACE_BOT[0] + .0102, y, FL.GS_FACE_BOT[1] - .004), X, unit(AFT), .0036)


def tablet(t, p, side):
    """Cradle of the tablet: raised rim, corner clamps, an arm from the ledge of the side window, the lead to the wall."""
    turn = lambda d: np.array((d[1], -d[0], d[2]), float)
    U, V, N = turn(p.x), turn(p.y), turn(p.n)
    f = lambda x, y, d=0.0: W(*p.P(x, y, d))
    w, h = p.w, p.h
    for x, y, a, b in ((w / 2, .004, w, .008), (w / 2, h - .004, w, .008), (.004, h / 2, .008, h), (w - .004, h / 2, .008, h)):
        t.box('charcoal', f(x, y, .0010), U, V, a, b, .004, 'graphite')
    for x in (.030, w - .030):
        for y, k in ((-.003, 1), (h + .003, -1)):
            t.box('graphite', f(x, y, -.004), U, V, .034, .010, .024, 'trim')
            t.box('edge', f(x, y + k * .006, .0075), U, V, .030, .010, .002, 'edge')
    t.box('charcoal', f(w / 2, h / 2, -.020), U, V, w * .62, h * .60, .018, 'graphite')
    back = f(w / 2, h * .45, -.030)
    x = FL.EFB['at'][0] + .045
    foot = W(x, side * (INT.wall_y(x, 1) - .002), 3.392)
    knee = (back + foot) / 2 - Z * .028
    for a, b in ((back, knee), (knee, foot)):
        t.rod('graphite', a, b, .0085, 9, 'graphite')
    for q in (back, knee):
        t.rod('trim', q - U * .015, q + U * .015, .0135, 12, 'edge')
    t.box('graphite', foot, AFT, Z, .066, .046, .014, 'trim')
    lead = f(w if side > 0 else 0, h * .30, -.008)
    out = np.array([side, 0, 0.])
    way = [lead, lead + out * .014 - Z * .020, lead + out * .022 - Z * .052 + AFT * .02, lead + out * .024 - Z * .070 + AFT * .07]
    for a, b in zip(way, way[1:]):
        t.rod('seal', a, b, .0028, 5)


def pedestal_edges(t):
    """Worn corner strips and fasteners on the control stand and round the radio panel behind it."""
    z = lambda x: FL.P8_Z0 + (FL.P8_Z1 - FL.P8_Z0) * (x - FL.P8_X0) / (FL.P8_X1 - FL.P8_X0)
    for s in (-1, 1):
        a, b = (W(x, s * (FL.P8_HALF + .001), z(x) + .001) for x in (FL.P8_X0, FL.P8_X1))
        u = unit(b - a)
        t.box('trim', (a + b) / 2, u, X, np.linalg.norm(b - a), .012, .007, 'paint')
        t.box('edge', (a + b) / 2 + X * s * .0052 + Z * .0022, u, X, np.linalg.norm(b - a), .0024, .0040, 'edge')
        for q in np.arange(.06, .66, .09):
            t.stud(a + u * q - X * s * .001 + Z * .0036, u, Z, .0034)
        xs = np.linspace(FL.TQ_X0 + .02, FL.TQ_X1 - .005, 15)
        arc = np.array([W(x, s * FL.TQ_HALF, FL.tq_top_z(x)) for x in xs])
        t.sweep(('trim', 'edge', 'paint', 'trim'), np.stack([arc + X * s * a + Z * b for a, b in ((-.007, -.001), (-.006, .0035), (.0028, .0030), (.0030, -.012))], 1), 'trim')


def build(L, panels):
    """-> Trim with everything; L: Lining, panels: fdlayout.layout()"""
    t = Trim()
    window_posts(t, L)
    ceiling(t, L)
    overhead_rim(t)
    shield(t)
    pedestal_edges(t)
    for side, tag in ((-1, 'L'), (1, 'R')):
        side_wall(t, L, side)
        console_edge(t, side)
        tablet(t, panels['efb_' + tag], side)
    return t
