"""Landing gear of the KC-135R: twin nose wheels folding forward, four-wheel main trucks folding into the belly."""
import math
import numpy as np
import shape as K
import atlas as T
from kit import B, mk, part, join, Shell, frame, tint

PI = math.pi
X = np.array([1.0, 0, 0])


def tyre(c, r, w, hub, side, kind, q=1.0):
    """Tyre and rim round a lateral axle; side: +1 when the dished outer face looks to +x."""
    n = 32 if q > .6 else 10
    h = w / 2
    c = np.asarray(c, float)
    tread = [(.985, -.62), (.998, -.40), (1.0, -.13), (1.0, .13), (.998, .40), (.985, .62)]
    wall = [(.985, .62), (.955, .80), (.90, .93), (.80, 1.0), (.70, .99), (hub / r * 1.05, .90), (hub / r, .80)]
    reg = T.WHEEL[kind]
    R = reg.w / reg.d / 2 - T.PAD / reg.d
    md = part('lathe', [(a * r, b * h) for a, b in tread], n=n, origin=c, axis=X, ref=(0, 1, 0), col='rubber')
    # tread texels: length round the tyre, width across
    v = np.array(md.v) - c
    uv = []
    for f in md.f:
        a = np.unwrap([math.atan2(v[i, 2], v[i, 1]) for i in f])
        uv += [tuple(T.TREAD.uv(.02 + .22 * (v[i, 0] / w + .5), (t % (2 * PI) if False else (t + PI) / (2 * PI)) * 1.2 + .01)) for i, t in zip(f, a)]
    md.uv = uv
    out = [md]
    for s in (1, -1):
        rim = wall + ([(hub / r * .96, .66), (hub / r * .80, .52), (hub / r * .52, .50), (hub / r * .40, .60), (hub / r * .36, .78), (0, .80)]
                      if s == side else [(hub / r * .96, .55), (hub / r * .9, .1), (0, .1)])
        m = mk.lathe([(a * r, s * b * h) for a, b in rim], n=n, origin=c, axis=X, ref=(0, 1, 0))
        if s < 0:
            m.flip()
        v = np.array(m.v) - c
        m.uv = [tuple(reg.uv(R + v[i, 2], R - v[i, 1])) for f in m.f for i in f]
        m.mi = [B] * len(m.f)
        out.append(m)
    return join(*out)


def rod(a, b, r, col='gloss', n=10, r1=None):
    return part('tube', a, b, r, r1, n=n, ref=(0, 0, 1) if abs(b[2] - a[2]) < .8 * np.linalg.norm(np.subtract(b, a)) else (0, 1, 0), col=col)


def line(path, r=.011, col='hose', n=5):
    prof = np.array([[math.cos(t), -math.sin(t)] for t in np.linspace(0, 2 * PI, n, endpoint=False)]) * r
    path = np.asarray(path, float)
    d = path[-1] - path[0]
    up = (0, 0, 1) if abs(d[2]) < .7 * np.linalg.norm(d) else (1, 0, 0)
    return tint(mk.sweep(prof, path, up=up), 'b', col)


def link(a, m, b, w0, w1, t=.035, axis=X):
    """Pair of torque links hinged at m."""
    out = []
    for p, q_, wa, wb in ((a, m, w0, w1), (b, m, w0, w1)):
        p, q_ = np.asarray(p, float), np.asarray(q_, float)
        for s in (1, -1):
            out.append(rod(p + X * s * wa, q_ + X * s * wb, t / 2, 'gloss', 8))
        out.append(rod(p - X * wa, p + X * wa, t * .62, 'steel', 8))
    out.append(rod(np.asarray(m) - X * (w1 + .03), np.asarray(m) + X * (w1 + .03), t * .55, 'steel', 8))
    return out


def main_gear(side, q=1.0):
    """leg (on the retraction axis), piston with the truck beam, brace, the two axles' wheels, strut door, bay shadow."""
    G = K.MAIN
    z = G['S'] - K.HALF
    x, px, py = side * G['x'], side * G['pivot'][0], G['pivot'][1]
    ya = K.GROUND + G['axle']
    top = np.array([px, py, z]); axle = np.array([x, ya, z])
    d = (axle - top) / np.linalg.norm(axle - top)
    at = lambda t: top + d * t                                                            # noqa: E731
    L = np.linalg.norm(axle - top)
    leg = [rod(at(-.06), at(1.12), .135, 'gloss', 20), rod(at(1.02), at(1.13), .158, 'gloss', 20), rod(at(.30), at(.36), .152, 'gloss', 20),
           rod(top - [0, 0, .55], top + [0, 0, .62], .085, 'gloss', 14), rod(at(1.13), at(1.16), .125, 'steel', 20),
           part('box', at(.72) + [0, 0, .15], (.16, .30, .13), col='gloss'), part('box', at(.72) - [0, 0, .15], (.16, .22, .13), col='gloss'),
           rod(at(.55) + [0, 0, .17], top + [0, .05, .62], .045, 'gloss'), rod(at(.55) - [0, 0, .17], top + [0, .05, -.55], .045, 'gloss')]
    for k, (o, r) in enumerate(((.17, .013), (.20, .010), (-.17, .013), (-.21, .010))):
        leg.append(line([at(0) + [-side * .05, 0, o], at(.5) + [-side * .09, 0, o * .95], at(1.05) + [-side * .08, 0, o * .9],
                         at(1.45) + [-side * .13, 0, o * 1.05]], r))
    leg += link(at(1.0) + [0, 0, .15], at(1.33) + [0, 0, .47], at(1.60) + [0, 0, .14], .10, .05, .06)
    piston = [rod(at(1.0), at(L - .02), .092, 'chrome', 20), rod(at(L - .24), at(L - .02), .135, 'gloss', 16),
              part('box', axle, (.20, .22, 1.30), col='gloss'), rod(axle - [0, 0, .84], axle + [0, 0, .84], .075, 'gloss', 12),
              rod(axle + [side * -.13, .16, -.52], axle + [side * -.13, .16, .52], .022, 'steel', 8),
              part('box', at(L - .22) + [0, 0, .12], (.20, .10, .12), col='gloss')]
    for s in (1, -1):
        c = axle + [0, 0, s * G['dz']]
        piston.append(rod(c - X * .60, c + X * .60, .058, 'steel', 12))
        for t in (1, -1):
            piston.append(rod(c + X * t * .17, c + X * t * .33, .235, 'dark', 20))
            piston.append(line([c + [t * .20, .05, 0], c + [t * .15, .22, -s * .12], axle + [t * .11, .13, s * .22]], .010))
    piston.append(line([at(1.45) + [-side * .13, 0, .18], at(1.62) + [-side * .16, 0, .24], at(L - .1) + [-side * .13, 0, .28]], .011))
    wheels = {}
    for name, s in (('f', -1), ('a', 1)):
        c = axle + [0, 0, s * G['dz']]
        wheels[name] = (join(*[tyre(c + X * t * G['dx'], G['r'], G['w'], .275, t, 'main', q) for t in (1, -1)]), c)
    b0, b1 = at(.98), np.array([side * 1.98, -1.62, z - .10])
    brace = [rod(b0 + [0, 0, s * .10], b1 + [0, 0, s * .20], .048, 'gloss', 10) for s in (1, -1)]
    mid = (b0 + b1) / 2
    brace += [rod(mid - [0, 0, .17], mid + [0, 0, .17], .040, 'steel', 8), rod(mid, at(.12) + [0, 0, .0], .030, 'gloss', 8)]
    # curved strut door outboard of the leg
    s = Shell()
    u, v = np.meshgrid(np.linspace(-.56, .56, 7), np.linspace(-.02, 1.52, 7))
    bow = .10 * (1 - (u / .56) ** 2)
    P = top + d * v[..., None] + X * side * (.19 + bow)[..., None] + np.array([0, 0, 1.0]) * (u * (1 - .16 * np.clip(v, 0, 2) / 1.5))[..., None]
    I, J = s.verts(P), s.verts(P - X * side * .035)
    f = side > 0
    s.quads(I, np.broadcast_to(np.array(T.swatch('b', 'paint')), I.shape + (2,)), B, flip=not f)
    s.plain(J, 'b', 'white', B, flip=f)
    for a, b, g in ((I[0], J[0], f), (I[-1], J[-1], not f), (I[:, 0], J[:, 0], not f), (I[:, -1], J[:, -1], f)):
        s.plain(np.stack([a, b]), 'b', 'white', B, flip=g, flat=True)
    leg.append(s.mesh())
    for t in (.35, 1.1):
        leg.append(rod(at(t) + X * side * .10, at(t) + X * side * .24, .03, 'gloss', 8))
    # the open leg slot under the wing: a dark sheet just below the skin
    bay = Shell()
    xs = np.linspace(2.05, 3.98, 8); zs = np.linspace(z - .60, z + .60, 5)
    XX, ZZ = np.meshgrid(xs, zs, indexing='ij')
    le, c = K.wing_le(XX), K.wing_te(XX) - K.wing_le(XX)
    W = K.wing(XX, (ZZ + K.HALF - le) / c, False)
    W[..., 1] -= .014; W[..., 0] *= side
    I = bay.verts(W)
    bay.plain(I, 'b', 'well', B, flip=side > 0)
    return dict(leg=join(*leg), piston=join(*piston), brace=join(*brace), wheels=wheels, bay=bay.mesh(), top=top, axle=axle, axis=d,
                brace_at=b0)


def nose_gear(q=1.0):
    G = K.NOSE
    z = G['S'] - K.HALF
    ya = K.GROUND + G['r']
    top = np.array([0, -1.72, z]); axle = np.array([0, ya, z + .05])
    d = (axle - top) / np.linalg.norm(axle - top)
    at = lambda t: top + d * t                                                            # noqa: E731
    L = np.linalg.norm(axle - top)
    leg = [rod(at(-.05), at(.86), .085, 'gloss', 18), rod(top - X * .36, top + X * .36, .065, 'gloss', 12), rod(at(.80), at(.90), .108, 'gloss', 18),
           rod(at(.60), at(.74), .118, 'gloss', 18), part('box', at(.66) + [0, 0, .12], (.30, .12, .10), col='gloss')]
    for s in (1, -1):                                            # steering cylinders, drag struts, lines
        leg.append(rod(at(.67) + [s * .15, .0, -.16], at(.67) + [s * .15, .0, .12], .038, 'gloss', 10))
        leg.append(rod(at(.67) + [s * .15, .0, .12], at(.67) + [s * .13, .0, .22], .018, 'chrome', 8))
        leg.append(rod(at(.55) + [s * .06, 0, -.03], np.array([s * .26, -1.72, z - .98]), .036, 'gloss', 10))
        leg.append(line([at(.05) + [s * .11, 0, .03], at(.45) + [s * .11, 0, .05], at(.95) + [s * .10, 0, .06]], .010))
    leg += link(at(.84) + [0, 0, .10], at(1.0) + [0, 0, .28], at(1.16) + [0, 0, .08], .06, .035, .04)
    lamp = at(.96) + [0, .02, -.16]                              # taxi light on the front of the strut
    leg += [part('lathe', [(.10, -.004), (.112, 0), (.10, .05), (.05, .12), (0, .13)], n=20, origin=lamp, axis=(0, 0, 1), ref=(0, 1, 0), col='gloss'),
            part('lathe', [(0, .008), (.06, .004), (.10, -.004)], n=20, origin=lamp, axis=(0, 0, 1), ref=(0, 1, 0), col='lens_clear'),
            part('box', at(.96) + [0, .02, -.06], (.10, .10, .08), col='gloss')]
    piston = [rod(at(.80), at(L), .060, 'chrome', 16), rod(at(L - .16), at(L + .05), .088, 'gloss', 14), rod(axle - X * .42, axle + X * .42, .048, 'steel', 12),
              rod(at(L + .02), at(L + .02) + [0, .0, -.15], .03, 'gloss', 8)]
    wheels = join(*[tyre(axle + X * t * G['dx'], G['r'], G['w'], .215, t, 'nose', q) for t in (1, -1)])
    return dict(leg=join(*leg), piston=join(*piston), wheels=wheels, top=top, axle=axle, axis=d, lamp=lamp)
