"""Small exterior parts: antennas, probes, lamps, the fin cap with its HF probe and the pilot director lights."""
import math
import numpy as np
import shape as K
import atlas as T
from kit import A, B, mk, part, join, Shell, tint, MeshData, section_tube, ring

PI = math.pi


def on_body(S, th, off=0.0):
    p = K.body(S, th)
    n = np.cross(K.body(S + .02, th) - K.body(S - .02, th), K.body(S, th + .01) - K.body(S, th - .01))
    n /= np.linalg.norm(n)
    if n @ (p - [0, float(K.MID(S)), p[2]]) < 0:
        n = -n
    return p + n * off, n


def blade(S, th, h, c, w=.022, col='paint', sweep=.35, taper=.55):
    """Blade antenna standing on the skin."""
    p, n = on_body(S, th, -.01)
    ax = np.array([0, 0, 1.0]); lat = np.cross(n, ax)
    lat /= np.linalg.norm(lat)
    rows = []
    for k, f in ((0, 0), (.85, .85), (1.0, 1.0)):
        cc = c * (1 - (1 - taper) * f)
        o = p + n * h * k + ax * sweep * h * f
        u = np.array([(-.5, 0), (-.28, .8), (.05, 1), (.5, .12), (.5, -.12), (.05, -1), (-.28, -.8)]) * [cc, w * (1 - .3 * f)]
        rows.append(o + ax * u[:, :1] + lat * u[:, 1:])
    uv = np.tile(T.swatch('a', col), (8, 1))
    return section_tube(rows, lambda i: uv, A, close=(False, True))


def lamp(p, axis, r, h, col, sheet='a', n=10, ref=(0, 1, 0)):
    return part('lathe', [(r, 0), (r * .95, h * .55), (r * .6, h * .9), (0, h)], n=n, origin=p, axis=axis, ref=ref, sheet=sheet, col=col)


def body_details():
    out = [blade(9.1, 0, .34, .34), blade(12.6, .0, .16, .42, .05), blade(14.6, .0, .30, .30), blade(17.9, .0, .22, .5, .06),
           blade(24.2, 0, .32, .34), blade(27.6, 0, .18, .4, .05), blade(6.9, PI - .16, .26, .30, sweep=-.1), blade(13.9, PI, .34, .34, sweep=.4),
           blade(16.4, PI, .20, .5, .05), blade(22.4, PI, .32, .36), blade(23.9, PI + .12, .22, .26), blade(5.95, PI + .12, .16, .22)]
    # anti-collision beacons, red, above and below
    for S, th in ((15.6, 0), (21.6, PI)):
        p, n = on_body(S, th)
        out += [part('lathe', [(.12, -.02), (.115, .02), (.085, .03)], n=16, origin=p, axis=n, ref=(0, 0, 1), sheet='a', col='steel'),
                lamp(p + n * .02, n, .078, .13, 'lens_red', n=14, ref=(0, 0, 1))]
    # pitot probes and angle of attack vanes on the nose
    for sx in (1, -1):
        for S, y in ((2.90, -.30), (2.98, -.93)):
            th = float(np.interp(-y, -K.body(np.full(181, S), np.linspace(0, PI, 181))[:, 1], np.linspace(0, PI, 181)))
            a = th if sx > 0 else 2 * PI - th
            p, n = on_body(S, a)
            q = p + n * .11 + [0, 0, -.05]
            out += [part('tube', p, q, .020, .014, n=8, sheet='a', col='bare'), part('tube', q + [0, 0, .06], q - [0, 0, .20], .013, .008, n=8, sheet='a', col='bare')]
        p, n = on_body(3.35, 1.72 if sx > 0 else 2 * PI - 1.72)
        out.append(part('tube', p, p + n * .035, .045, n=12, sheet='a', col='bare'))
    # tail cone lamps: red above white
    z = K.BODY_END - K.HALF - .02
    out += [part('box', (0, 1.17, z + .01), (.10, .26, .10), sheet='a', col='paint'),
            lamp((0, 1.235, z + .05), (0, 0, 1), .046, .10, 'lens_red'), lamp((0, 1.105, z + .05), (0, 0, 1), .046, .10, 'lens_clear')]
    # HF wire from the crown to the fin
    a, b = np.array([0, K.TOP(13.2) + .0, 13.2 - K.HALF]), np.array([0, 5.55, float(K.FIN_LE(5.55)) - K.HALF])
    out.append(part('tube', a, a + [0, .22, .02], .016, n=6, sheet='a', col='paint'))
    t = np.linspace(0, 1, 9)[:, None]
    path = (a + [0, .22, .02]) * (1 - t) + b * t - np.array([0, 1.0, 0]) * .34 * 4 * t * (1 - t)
    prof = np.array([[1, 0], [-.5, -.87], [-.5, .87]]) * .008
    out.append(tint(mk.sweep(prof, path, up=(1, 0, 0)), 'a', 'cable'))
    # drain mast and the rendezvous strobe under the tail
    p, n = on_body(25.6, PI + .25)
    out.append(part('tube', p, p + n * .20 + [0, 0, .07], .018, .014, n=8, sheet='a', col='bare'))
    return join(*out)


def wing_details():
    """Navigation lamps in the tips, landing lights in the root, vortex generators, static wicks (right side, mirrored later)."""
    out = []
    for s in np.arange(10.4, 17.4, .55):
        t = .30
        p = K.wing(np.array([s]), np.array([t]), True)[0]
        a = .28 if int(round(s / .55)) % 2 else -.10
        out.append(part('box', p + [0, .022, 0], (.004, .045, .11), axes=np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]]), col='paint'))
    for s in (14.2, 15.6, 17.2, 18.4, 19.2):
        p = K.wing(np.array([s]), np.array([1.0]), True)[0]
        out.append(part('tube', p - [0, 0, .02], p + [.02, -.01, .16], .006, .003, n=4, ref=(0, 1, 0), col='cable'))
    return join(*out)


def tip_lamp(side):
    s = 19.72
    c = float(K.wing_te(s) - K.wing_le(s))
    p = K.wing(np.array([s]), np.array([.035]), True)[0] * [1, 1, 1]
    q = K.wing(np.array([s]), np.array([.035]), False)[0]
    o = (p + q) / 2
    m = part('lathe', [(0, -.16), (.035, -.13), (.058, -.05), (.060, .06), (.03, .14), (0, .16)], n=12, origin=o, axis=(.52, .03, .85), ref=(0, 1, 0),
             col='lens_green' if side > 0 else 'lens_red')
    o = o.copy()
    if side < 0:
        m.mirror_x(); o[0] *= -1
    return m, o


def fin_cap():
    """Rounded cap with the long HF probe ahead and a short point behind; origin in model space."""
    zf, za = float(K.FIN_LE(8.72)) - K.HALF, float(K.fin_te(8.72)) - K.HALF
    y = 8.86
    st = [(zf - 2.30, .004, .004), (zf - 2.0, .020, .020), (zf - 1.0, .046, .046), (zf - .25, .085, .080), (zf + .4, .125, .12), (zf + 1.1, .14, .13),
          (za - .5, .12, .11), (za + .1, .075, .075), (za + .55, .03, .03), (za + .72, .006, .006)]
    n = 14
    R = [ring((0, y + .02 * i / 9, z), rx, ry, n) for i, (z, rx, ry) in enumerate(st)]
    uv = lambda i: np.tile(T.swatch('b', 'paint' if i > 2 else 'steel'), (n + 1, 1))      # noqa: E731
    return section_tube(R, uv, B, close=(True, True))


# ------------------------------------------------------------------ pilot director lights
# two strips under the forward belly. Segments run front to rear; the last number is what the rig lights up.
PDL_S0, PDL_X = 7.55, .56
PDL_W = .30
PDL_SEG = [('letter', .52), ('red', .62), ('white', .10), ('green', .62), ('white', .10), ('centre', .72), ('white', .10), ('green', .62),
           ('white', .10), ('red', .62), ('letter', .52)]


def director_lights():
    """Light panels as one mesh of quads. uv: u = (strip + place across) / 2, strip 0 elevation, 1 telescope;
    v = (segment + place along) / 16. The rig draws the 2 x 16 cells."""
    m = MeshData()
    meta = []
    for strip, x in ((0, -PDL_X), (1, PDL_X)):
        s = PDL_S0
        for k, (kind, L) in enumerate(PDL_SEG):
            a, b = s + .02, s + L - .02
            cells = 3
            for i in range(cells):
                for S0, S1 in ((a, (a + b) / 2), ((a + b) / 2, b)):
                    q, uv = [], []
                    for S_, c in ((S0, i), (S0, i + 1), (S1, i + 1), (S1, i)):
                        x_ = x - PDL_W / 2 + PDL_W * c / cells
                        q.append([x_, K.body(S_, K.body_angle(S_, x_))[1] - .034, S_ - K.HALF])
                        uv.append(((strip + c / cells) / 2, 1 - (k + (S_ - a) / (b - a)) / 16))      # glTF turns v over
                    m.add(np.array(q), [[0, 1, 2, 3]], uv, mat=A)
            meta.append((strip, k, kind, a, b))
            s += L
    return m, meta


def director_housing():
    """Dark trays round the light strips."""
    out = []
    L = sum(l for _, l in PDL_SEG)
    for x in (-PDL_X, PDL_X):
        s = Shell()
        rows = []
        for S in np.linspace(PDL_S0 - .10, PDL_S0 + L + .10, 7):
            r = []
            for dx, dy in ((-.25, .01), (-.19, -.026), (.19, -.026), (.25, .01)):
                r.append([x + dx, K.body(S, K.body_angle(S, x + dx))[1] + dy, S - K.HALF])
            rows.append(r)
        I = s.verts(np.array(rows))
        s.plain(I, 'a', 'black', A, flip=False)
        for k, f in ((0, True), (-1, False)):
            s.face(I[k] if f else I[k][::-1], [T.swatch('a', 'black')] * 4, A, True)
        out.append(s.mesh())
    return join(*out)
