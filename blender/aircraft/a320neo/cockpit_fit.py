"""Fittings on the walls and the ceiling of the A320 flight deck: window rail with its clamps, tablet cradle, joints and fasteners of
the lining, defogging slots, loudspeakers, grab handles. All in the coloured control mesh of cockpit_trim.Trim: no extra draw call.
Places after photographs of real decks (ref/flightdeck/SOURCES.txt); the lining itself follows the game's fuselage."""
import math
import numpy as np

import cockpit_controls as CC
import cockpit_layout as CL
import layout as LY
from cockpit_trim import AFT, X, Z

B, unit = CL.B, CL.unit
HULL = 1.93                                 # radius of the lining: metres down the wall per radian


class Lining:
    """Points and directions on the lining of one side (or the ceiling)."""

    def __init__(self, pts, off):
        self.pts, self.off = pts, off

    def wall(self, s, th, down=0.0, d=0.0):
        s, th = np.atleast_1d(np.asarray(s, float)), np.atleast_1d(np.asarray(th, float))
        return self.pts(s, th + np.sign(th) * down / HULL, self.off + d)

    def roof(self, s, y, d=0.0):
        """Points of the ceiling above (s, y)."""
        s, y = np.broadcast_arrays(np.atleast_1d(np.asarray(s, float)), np.atleast_1d(np.asarray(y, float)))
        ths = np.linspace(-1.45, 1.45, 381)
        out = []
        for a, b in zip(s, y):
            across = self.pts(np.full_like(ths, a), ths, self.off)[:, 0]
            out.append(self.pts(np.array([a]), np.array([np.interp(b, across, ths)]), self.off + d)[0])
        return np.array(out)

    def up(self, s, y):
        """Unit vector from the ceiling into the room."""
        return unit(self.roof(s, y, .02)[0] - self.roof(s, y)[0])


def ribbon(t, colour, a, b, inward):
    """Flat strip between two lines of points."""
    for i in range(len(a) - 1):
        t.face(colour, [a[i], a[i + 1], b[i + 1], b[i]], inward)


def joint(t, L, s, y, studs=.10):
    """Joint of two ceiling panels along the points (s, y): dark gap, one bright edge, fasteners on both sides."""
    s, y = np.asarray(s, float), np.asarray(y, float)
    way = np.gradient(np.stack([s, y], 1), axis=0)
    way /= np.linalg.norm(way, axis=1)[:, None]
    side = np.stack([-way[:, 1], way[:, 0]], 1)
    line = lambda k, d: L.roof(s + side[:, 0] * k, y + side[:, 1] * k, d)
    inward = np.mean([L.up(a, b) for a, b in zip(s[::3], y[::3])], 0)
    ribbon(t, 'gap', line(-.0022, .0030), line(.0022, .0030), inward)
    ribbon(t, 'edge', line(.0022, .0032), line(.0036, .0032), inward)
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.stack([s, y], 1), axis=0), axis=1))]
    for q in np.arange(studs / 2, run[-1], studs):
        i = min(int(np.searchsorted(run, q)), len(s) - 1)
        a, b = np.interp(q, run, s), np.interp(q, run, y)
        for k in (-.017, .017):
            p, r = a + side[i, 0] * k, b + side[i, 1] * k
            t.stud(L.roof(p, r, .0020)[0], X, L.up(p, r), .0040)


def defog(t, L, side):
    """Slotted air outlet along the upper edge of the windscreen."""
    e = LY.ck_window_edge('ws', 3, 2, side, 15)
    p = L.wall(e[:, 0], e[:, 1])
    s, y = CL.S_CG - p[:, 1], p[:, 0]
    row = lambda ds, d: L.roof(s + ds, y, d)
    n = L.up(s[7], y[7])
    ribbon(t, 'graphite', row(.026, .004), row(.058, .004), n)
    ribbon(t, 'seal', row(.022, .0), row(.026, .004), n)
    ribbon(t, 'charcoal', row(.058, .004), row(.062, .0), n)
    for u in np.linspace(.4, len(s) - 1.4, 32):
        i = np.arange(len(s))
        a, b = np.interp([u - .10, u + .10], i, s), np.interp([u - .10, u + .10], i, y)
        q = [L.roof(a[0] + .034, b[0], .0046)[0], L.roof(a[1] + .034, b[1], .0046)[0], L.roof(a[1] + .050, b[1], .0046)[0], L.roof(a[0] + .050, b[0], .0046)[0]]
        t.face('gap', q, n)


def rail(t, L, side):
    """Aluminium rail of the sliding window with its stops, and the striped release marks below it."""
    e = CC.sill_line(side)
    e = e[(e[:, 0] > 1.85) & (e[:, 0] < 3.35)]
    s = np.linspace(e[0, 0], 3.28, 22)
    th = np.interp(s, e[:, 0], e[:, 1])
    shape = ((.075, .0), (.075, .010), (.079, .0135), (.083, .0135), (.0845, .009), (.0905, .009), (.092, .0135), (.096, .0135), (.100, .010), (.100, .0))
    t.sweep(('gap', 'graphite', 'edge', 'silver', 'gap', 'seal', 'gap', 'silver', 'edge', 'graphite'),
            np.stack([L.wall(s, th, dn, d) for dn, d in shape], 1), 'graphite')

    def frame(at, down, d=0.0):
        a = np.interp(at, e[:, 0], e[:, 1])
        c = L.wall(at, a, down, d)[0]
        along = unit(L.wall(at + .02, a, down, d)[0] - L.wall(at - .02, a, down, d)[0])
        v = unit(L.wall(at, a, down + .01, d)[0] - c)
        n = unit(np.cross(along, v))
        return c, along, v, n if n[0] * side < 0 else -n
    for at in (1.955, 2.255, 2.60, 2.95):
        c, u, v, n = frame(at, .0875)
        t.box('gap', c + n * .009, u, v, .052, .037, .018)
        t.box('graphite', c + n * .013, u, v, .046, .031, .016, 'trim')
        t.box('edge', c + n * .0215 - v * .012, u, v, .042, .0016, .0012)
        for x in (-.015, .015):
            t.stud(c + n * .0212 + u * x + v * .003, u, n, .0042)
    # fasteners of the wall lining below the rail
    for at in np.arange(1.88, 3.2, .12):
        c, u, v, n = frame(at, .118, .0004)
        t.stud(c, u, n, .0040)
    # yellow and black release marks beside the window handle
    c, u, v, n = frame(2.335, .145, .0008)
    c2, *_ = frame(2.455, .145, .0008)
    u = unit(c2 - c)
    t.box('gap', (c + c2) / 2 + n * .001, u, v, .128, .030, .004, 'seal')
    for k in range(6):
        a = c + n * .0036 + u * (.004 + .0195 * k)
        t.face('yellow', [a - v * .0115, a + u * .009 - v * .0115, a + u * .0165 + v * .0115, a + u * .0075 + v * .0115], n)


def tablet(t, pn, side):
    """Cradle of the tablet: raised rim, corner clamps, a stand on the desk, the lead to the wall."""
    f, W, H = pn['frame'], pn['w'], pn['h']
    U, V, N = f.U, f.V, f.N
    for x, y, w, h in ((W / 2, .004, W, .008), (W / 2, H - .004, W, .008), (.004, H / 2, .008, H), (W - .004, H / 2, .008, H)):
        t.box('charcoal', f.p(x, y, .0005), U, V, w, h, .003, 'graphite')
    for x in (.030, W - .030):
        for y, k in ((-.003, 1), (H + .003, -1)):
            t.box('graphite', f.p(x, y, -.003), U, V, .034, .010, .022, 'trim')
            t.box('edge', f.p(x, y + k * .006, .0075), U, V, .030, .010, .002, 'edge')
    t.box('charcoal', f.p(W / 2, H / 2, -.017), U, V, W * .62, H * .60, .018, 'graphite')
    foot = f.p(W / 2, H * .56, -.02)
    base = np.array([foot[0], foot[1], CL.CONS_Z - .001])
    t.box('graphite', base + Z * .004, U, unit(np.cross(Z, U)), .150, .110, .010, 'trim')
    for a in (-.062, .062):
        for b in (-.042, .042):
            t.stud(base + U * a + unit(np.cross(Z, U)) * b + Z * .0092, U, Z, .0045)
    t.rod('graphite', base + Z * .004, foot, .016, 10)
    out = U if side > 0 else -U                                  # lead: out of the edge on the wall's side, down into a grommet in the desk
    a = f.p(0 if side < 0 else W, H * .42, -.006)
    end = np.array([*(a + out * .012)[:2], CL.CONS_Z])
    way = [a, a + out * .010 - Z * .003, a + out * .016 - Z * .014, end + out * .003 + Z * .020, end]
    for p, q in zip(way, way[1:]):
        t.rod('seal', p, q, .0026, 6)
    t.rod('graphite', end - Z * .001, end + Z * .0045, .0085, 12, 'trim')


def ceiling(t, L):
    for side in (-1, 1):
        defog(t, L, side)
        # joints: beside the overhead panel, out to the side window, and across in front of the seats
        joint(t, L, np.linspace(2.02, 3.25, 15), np.full(15, side * .345))
        joint(t, L, np.linspace(2.225, 3.25, 13), np.full(13, side * .800))
        joint(t, L, np.full(7, 2.225), np.linspace(side * .345, side * .800, 7))
        # loudspeaker: nested rings around a dark mesh
        c, n = L.roof(2.335, side * .575, .001)[0], L.up(2.335, side * .575)
        for r, d0, d1, edge, cap in ((.062, -.012, .013, 'graphite', 'trim'), (.052, .013, .0145, 'edge', 'gap')):
            t.rod(edge, c + n * d0, c + n * d1, r, 18, cap)
        u = unit(np.cross(n, AFT))
        w = np.cross(n, u)
        for k in np.arange(-.036, .037, .012):
            half = math.sqrt(.047 ** 2 - k * k)
            t.box('graphite', c + n * .016 + w * k, u, w, 2 * half, .0050, .003, 'trim')
        for a in np.arange(4) * math.pi / 2 + .785:
            t.stud(c + n * .0132 + .057 * (math.cos(a) * u + math.sin(a) * w), u, n, .0036)
        # grab handle over the side window
        a, b = L.roof(2.36, side * .93, .034)[0], L.roof(2.60, side * .93, .034)[0]
        t.rod('charcoal', a, b, .0105, 10, 'graphite')
        for p, s in ((a, 2.375), (b, 2.585)):
            q = L.roof(s, side * .93)[0]
            m = L.up(s, side * .93)
            t.rod('graphite', q, q + m * .036, .013, 10, 'trim')
            t.rod('trim', q, q + m * .004, .022, 12, 'graphite')


def console_edge(t, side):
    """Bright worn strip and fasteners along the inboard edge of the side console."""
    y = side * (CL.CONS_Y0 + .010)
    t.box('trim', B(2.385, y, CL.CONS_Z + .0015), AFT, X, 1.22, .026, .005, 'paint')
    t.box('edge', B(2.385, y - side * .0125, CL.CONS_Z + .0030), AFT, X, 1.22, .0028, .004, 'edge')
    for s in np.arange(1.83, 2.99, .115):
        t.stud(B(s, y + side * .002, CL.CONS_Z + .0042), AFT, Z, .0042)


def fittings(t, lining, off, panels):
    L = Lining(lining, off)
    ceiling(t, L)
    for side, tag in ((-1, 'capt'), (1, 'fo')):
        rail(t, L, side)
        console_edge(t, side)
        tablet(t, panels['efb_' + tag], side)
