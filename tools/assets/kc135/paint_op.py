"""Paint of the boom operator's station: op_base, op_orm, op_nrm, op_emi.

    python3 paint_op.py <dir>            colour and relief (before the light is baked)
    python3 paint_op.py <dir> --light    roughness/occlusion and night light from op_day.npy, op_night.npy
"""
import math
import sys
import warnings
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import station as S
from brush import Canvas, F, FONT, FONT_N, box_sd, finish, letter, noise, path_dist, rgb, step

warnings.filterwarnings('ignore')
PI = math.pi
GREY, CONSOLE, CREAM = rgb(150, 153, 150), rgb(30, 31, 33), rgb(214, 212, 200)
GLOW = {}                                                                    # patch -> lit legends and dials at night


def wear(cv, k=1.0, seed=1):
    cv.shade(1 + k * (.05 * noise(cv.u, cv.v, .12, seed, 3) + .04 * noise(cv.u, cv.v, .012, seed + 1, 2)))
    cv.rough += .07 * k * noise(cv.u, cv.v, .05, seed + 2, 3)


def scratches(cv, colour, k, seed, size=.02):
    n = noise(cv.u, cv.v, size, seed, 4, aspect=.25) + .5 * noise(cv.u, cv.v, size * 4, seed + 1, 2)
    cv.paint(step(.62, .72, n) * k, colour, .35)


def screw(cv, x, y, r, head=(168, 170, 168), slot=None):
    d = np.hypot(cv.u - x, cv.v - y)
    m = cv.fill(d - r)
    cv.shade(1 - .35 * np.clip(np.exp(-((d - r) / (r * .3)) ** 2) * (d > r * .9), 0, 1))
    cv.paint(m, rgb(*head), .35, .55)
    cv.h += m * .0011 * np.clip(1 - (d / r) ** 4, 0, 1)
    a = (x * 991 + y * 377) if slot is None else slot
    c, s = math.cos(a), math.sin(a)
    X, Y = (cv.u - x) * c + (cv.v - y) * s, -(cv.u - x) * s + (cv.v - y) * c
    for p, q in ((X, Y), (Y, X)):
        k = cv.fill(np.maximum(np.abs(p) - r * .55, np.abs(q) - r * .13))
        cv.shade(1 - .7 * k); cv.h -= .0007 * k


def row(cv, v, pitch, r, **kw):
    n = int((cv.u.max() - cv.u.min()) / pitch)
    p = (cv.u.max() - cv.u.min()) / n
    for i in range(n):
        x = (i + .5) * p
        j = slice(max(int((x - 3 * r) * cv.d), 0), int((x + 3 * r) * cv.d) + 14)
        sub = object.__new__(Canvas)
        sub.__dict__.update(d=cv.d, **{k: getattr(cv, k)[:, j] for k in ('u', 'v', 'c', 'rough', 'metal', 'h')})
        screw(sub, x, v, r, **kw)


# ------------------------------------------------------------------ kinds
def seal(cv):
    cv.c[:] = rgb(26, 27, 27); cv.rough[:] = .62; wear(cv, 1, 3)


def greenframe(cv):
    cv.c[:] = rgb(140, 146, 132); cv.rough[:] = .5; wear(cv, 1, 11)
    cv.paint(step(.30, .55, noise(cv.u, cv.v, .20, 12, 3)) * .5, rgb(150, 150, 92))
    row(cv, .037, .062, .0062)


def zinc(cv):
    v = cv.v / cv.v.max()
    cv.c[:] = rgb(166, 160, 62); cv.rough[:] = .46
    cv.shade(1 + .08 * noise(cv.u, cv.v, .25, 21, 3) + .04 * noise(cv.u, cv.v, .02, 22, 2))
    cv.paint(step(.15, .7, noise(cv.u, cv.v, .33, 23, 4)) * .45, rgb(120, 128, 60))
    cv.paint(step(.35, .8, noise(cv.u, cv.v, .10, 24, 4)) * .35, rgb(96, 84, 44))
    for q in (.12, .47, .53, .90):                                           # rivet rows
        L = q * cv.v.max()
        a = ((cv.u / .030) % 1 - .5) * .030
        d = np.hypot(a, cv.v - L)
        m = cv.fill(d - .0034)
        cv.h += .0011 * m * np.clip(1 - (d / .0034) ** 2, 0, 1); cv.shade(1 + .10 * m - .3 * np.exp(-((d - .0042) / .0012) ** 2))
    n = 16
    p = cv.u.max() / n
    a = (cv.u % p) - p / 2
    d = np.hypot(a, (cv.v - .72 * cv.v.max())) - .026                        # lightening holes with a pressed rim
    cv.h += .003 * np.exp(-((d - .006) / .004) ** 2)
    cv.paint(cv.fill(d), rgb(18, 19, 14), .8)
    cv.shade(1 - .35 * np.exp(-np.maximum(d, 0) / .006) * (d > 0))
    d = np.hypot(np.maximum(np.abs(a) - .030, 0), cv.v - .30 * cv.v.max()) - .014
    cv.h += .003 * np.exp(-((d - .005) / .004) ** 2)
    cv.paint(cv.fill(d), rgb(18, 19, 14), .8)
    cv.shade(1 - .25 * step(.80, 1.0, v) - .15 * step(.15, 0, v))
    x = np.random.default_rng(5).uniform(0, cv.u.max(), 26)
    for i, k in enumerate(x):                                                # runs of old hydraulic fluid and grease pencil
        w = np.exp(-((cv.u - k - .01 * noise(cv.u * 0, cv.v, .04, 60 + i, 2)) / .004) ** 2) * step(.1 + .5 * (i % 5) / 5, .5 + .5 * (i % 5) / 5, v)
        cv.shade(1 - .22 * w)


def zincweb(cv):
    cv.c[:] = rgb(170, 164, 70); cv.rough[:] = .46; wear(cv, 1.2, 31)


def sealant(cv):
    cv.c[:] = rgb(176, 128, 40); cv.rough[:] = .55
    cv.h += .0005 * noise(cv.u, cv.v, .020, 41, 2)
    cv.shade(1 + .08 * noise(cv.u, cv.v, .05, 42, 3) - .14 * step(.2, .7, noise(cv.u, cv.v, .16, 43, 3)))


def frame(cv):
    cv.c[:] = rgb(158, 162, 160); cv.rough[:] = .42
    wear(cv, .9, 51)
    top = cv.v.max()
    cv.shade(1 - .22 * step(.45, .8, noise(cv.u, cv.v, .18, 52, 4)) * step(top * .7, top * .35, cv.v))
    cv.paint(step(.60, .66, noise(cv.u, cv.v, .030, 53, 4) + .35 * step(.012, 0, np.abs(cv.v - .040))) * .9, rgb(122, 126, 98), .5)
    scratches(cv, rgb(188, 190, 186), .55, 54, .012)
    if cv.name.startswith('sideframe'):
        return row(cv, .030, .055, .0050)
    row(cv, .0575, .046, .0056)
    row(cv, .0785, .092, .0040, head=(120, 122, 118))


def wall(cv):
    cv.c[:] = rgb(104, 107, 104); cv.rough[:] = .7; cv.shade(1 + .10 * noise(cv.u, cv.v, .3, 61, 3))
    for k in (.10, .27, .45):
        d = cv.v - k
        cv.h += .004 * np.exp(-(d / .012) ** 2); cv.seam(np.abs(d) - .016, .003, .0012, .5)
    p = .17
    a = np.abs((cv.u % p) - p / 2)
    cv.h += .003 * np.exp(-(a / .010) ** 2); cv.seam(a - .014, .003, .001, .5)
    cv.rivets(a - .008, cv.v, .022, .0022, .3)


def quilt(cv):
    cv.c[:] = rgb(112, 116, 118); cv.rough[:] = .52
    pu, pv = .105, .105
    a, b = np.abs((cv.u % pu) - pu / 2), np.abs((cv.v % pv) - pv / 2)
    ea, eb = pu / 2 - a, pv / 2 - b                                          # distance to the seams
    puff = np.sqrt(np.clip(1 - np.exp(-np.minimum(ea, eb) / .012), 0, 1))
    cv.h += .010 * puff + .0016 * noise(cv.u, cv.v, .02, 71, 3) * (1.1 - puff)
    cv.shade(.62 + .38 * puff); cv.shade(1 + .07 * noise(cv.u, cv.v, .09, 72, 4))
    for e, l in ((ea, cv.v), (eb, cv.u)):
        cv.paint(cv.line(e, .0016) * (((l / .0065) % 1) < .62), rgb(150, 60, 48), .6)
    d = np.hypot(ea, eb)                                                     # snap buttons at the crossings
    cv.paint(cv.fill(d - .0068), rgb(40, 41, 43), .35, .3); cv.h += .002 * cv.fill(d - .0060)


def leather(cv):
    cv.c[:] = rgb(34, 33, 32); cv.rough[:] = .5
    cv.h += .0006 * noise(cv.u, cv.v, .004, 81, 3) + .0016 * noise(cv.u, cv.v, .03, 82, 2, aspect=.3)
    cv.shade(1 + .3 * noise(cv.u, cv.v, .05, 83, 3))


def black(cv):
    cv.c[:] = rgb(27, 28, 29); cv.rough[:] = .5; wear(cv, 1.4, 91); scratches(cv, rgb(120, 122, 120), .35, 92, .01)


def sidepanel(cv):
    cv.c[:] = rgb(36, 37, 39); cv.rough[:] = .55; wear(cv, 1.2, 95)
    W, H = cv.u.max(), cv.v.max()
    for x in (.02, W - .02):
        for y in (.02, H - .02):
            screw(cv, x, y, .0050)
    cv.seam(box_sd(cv.u, cv.v, .035, W - .035, .05, H - .05, .012), .003, .001, .5)


def legend(cv, s, x, y, cap=.0044, colour=CREAM, w=None):
    """Engraved white lettering centred on x."""
    before = cv.c.copy()
    from brush import text
    img, c, _ = text(s, FONT_N)
    wid = img.shape[1] * cap / c
    letter(cv, s, cv.u, cv.v, x - wid / 2, y, cap, colour, font=FONT_N, rough=.5)
    return before


def console(cv):
    cv.c[:] = CONSOLE; cv.rough[:] = .46
    wear(cv, 1.6, 101)
    cv.shade(1 + .35 * step(.2, .8, noise(cv.u, cv.v, .09, 104, 4)))
    ink0 = cv.c.copy()
    W, H = S.CW, S.CH
    L = lambda s, x, y, cap=.0044: legend(cv, s, x, y, cap)                  # noqa: E731
    ln = lambda pts: cv.paint(cv.line(path_dist(cv.u, cv.v, pts), .0009), CREAM, .5)   # noqa: E731
    G = S.GAUGES
    for k, s in (('az', 'AZIMUTH'), ('tel', 'TELESCOPE'), ('el', 'ELEVATION'), ('flow', 'FUEL FLOW')):
        L(s, G[k][0], G[k][1] + G[k][2] * 1.17 + .0062, .0042)
    L('SIGNAL COIL', .196, .0135, .0040); ln([(.172, .0118), (.134, .0118), (.134, .058), (.258, .058), (.258, .0118), (.220, .0118)])
    for k, s in (('ready', 'READY'), ('contact', 'CONTACT'), ('disconnect', 'DISC')):
        L(s, S.SIGNALS[k][0], .0545, .0036)
    L('PWR', -.335, .0335, .0036); L('HOIST', -.300, .0335, .0036); L('OFF', -.335, .0625, .0034); L('LOWER', -.300, .0625, .0034)
    L('BOOM', -.3175, .0180, .0044); ln([(-.330, .0162), (-.353, .0162), (-.353, .072), (-.282, .072), (-.282, .0162), (-.305, .0162)])
    # knob rows
    for (x, y), s in zip(S.KNOBS, ('ELEV', 'TELESCOPE', 'MASTER', 'WING', 'NACELLE', 'TAIL', 'UNDERBODY', 'PANEL', 'FLOOD', 'GAGES', 'BOOM NOZ', 'MARKER')):
        L(s, x, y - .0212, .0038); L('OFF', x - .0190, y + .0130, .0030); L('BRT', x + .0190, y + .0130, .0030)
        for a in np.linspace(-2.3, 2.3, 9):
            c, s_ = math.sin(a), -math.cos(a)
            cv.paint(cv.line(path_dist(cv.u, cv.v, [(x + c * .0170, y + s_ * .0170), (x + c * .0192, y + s_ * .0192)]), .0007), CREAM)
    for x0, x1, y, s in ((-.325, -.150, .124, 'PILOT DIRECTOR LIGHTS'), (-.126, .163, .124, 'EXTERIOR LIGHTING'), (-.325, -.150, .1970, 'PANEL LIGHTING'), (-.126, .003, .1970, 'BOOM LIGHTS')):
        m = (x0 + x1) / 2; half = len(s) * .00145 + .004
        L(s, m, y + .0019, .0042)
        ln([(m - half, y), (x0, y), (x0, y + .006)]); ln([(m + half, y), (x1, y), (x1, y + .006)])
    L('DIRECTOR LIGHTS', .100, .1985, .0042); L('GROUND TEST', .100, .2040, .0038)
    for x, s in ((.062, 'ELEV'), (.100, 'TEL'), (.138, 'ALL')):
        L(s, x, .2115, .0034); L('OFF', x, .2415, .0032)
    L('INTERPHONE', .2325, .129, .0040)
    for x, s in ((.215, 'CALL'), (.250, 'HOT MIC')):
        L(s, x, .1385, .0034); L('NORM', x, .1685, .0032)
    L('WARNING', .222, .194, .0050); L('DO NOT EXTEND BOOM', .222, .2025, .0034); L('BELOW 200 KIAS', .222, .2085, .0034); L('SEE T.O. 1C-135-1', .222, .2145, .0034)
    ln([(.183, .186), (.261, .186), (.261, .220), (.183, .220), (.183, .186)])
    for (x, y), s in zip(S.SIDE_KNOBS, ('THUNDERSTORM', 'INSTR POD', 'HEAT', 'DEFOG')):
        L(s, x, y - .0235, .0038)
        for a in np.linspace(-2.3, 2.3, 9):
            c, s_ = math.sin(a), -math.cos(a)
            cv.paint(cv.line(path_dist(cv.u, cv.v, [(x + c * .0192, y + s_ * .0192), (x + c * .0214, y + s_ * .0214)]), .0007), CREAM)
    GLOW[cv.name] = np.clip((np.abs(cv.c - ink0).mean(-1)) * 1.7, 0, 1)[..., None] * rgb(255, 236, 205) * .30
    # module splits, Dzus fasteners, handling wear
    for y in (.1165, .1890):
        d = np.where(cv.u < .27, np.abs(cv.v - y), 1)
        cv.seam(d, .0016, .0012, .6)
    for x in (-.360, .262):
        for y in (.010, .102, .178, .273):
            screw(cv, x, y, .0042, head=(128, 130, 128))
    for x, y in ((.284, .010), (.360, .010), (.284, .273), (.360, .273)):
        screw(cv, x, y, .0042, head=(128, 130, 128))
    n = noise(cv.u, cv.v, .010, 105, 4) + .4 * noise(cv.u, cv.v, .05, 106, 2)
    cv.paint(step(.68, .80, n) * .5, rgb(112, 114, 112), .35, .4)
    # a strip of grey tape, as in every pod
    d = box_sd(cv.u * .996 + cv.v * .087, cv.v * .996 - cv.u * .087, .188, .254, .070, .088)
    m = cv.fill(d + .0012 * noise(cv.u, cv.v, .004, 107, 2))
    cv.paint(m, rgb(132, 134, 134) * (1 + .09 * noise(cv.u, cv.v, .0016, 108, 2, aspect=9))[..., None], .38); cv.h += .0006 * m
    GLOW[cv.name] *= (1 - m)[..., None]


def dial(cv):
    k = cv.name[5:]
    x, y = cv.u, cv.v
    R = S.GAUGES[k][2]
    r, a = np.hypot(x, y) / R, np.arctan2(x, -y)
    cv.c[:] = rgb(14, 15, 16); cv.rough[:] = .35
    cv.shade(1 + .2 * noise(x, y, .02, 111, 2))
    ink = np.zeros(x.shape + (3,), F)

    def arc(a0, a1, r0, r1, c):
        m = cv.fill(np.maximum(np.maximum(r0 - r, r - r1) * R, np.maximum(a0 - a, a - a1) * r * R))
        cv.paint(m, rgb(*c)); ink[:] = np.maximum(ink, m[..., None] * rgb(*c))

    def tick(t, r0, w=.0008, c=(226, 224, 208), r1=.95):
        p = np.array([math.sin(t), -math.cos(t)]) * R
        m = cv.line(path_dist(x, y, [p * r0, p * r1]), w)
        cv.paint(m, rgb(*c)); ink[:] = np.maximum(ink, m[..., None] * rgb(*c))

    def num(s, t, q=.62, cap=.0052, c=(226, 224, 208)):
        from brush import text
        img, cc, _ = text(s, FONT_N)
        w = img.shape[1] * cap / cc
        px, py = math.sin(t) * R * q, -math.cos(t) * R * q
        before = cv.c.copy()
        letter(cv, s, x, y, px - w / 2, py + cap / 2, cap, rgb(*c), font=FONT_N)
        ink[:] = np.maximum(ink, np.abs(cv.c - before))
    D = math.radians
    if k == 'az':
        for i in range(-30, 31, 5):
            tick(D(i * 4), .78 if i % 10 == 0 else .86, .0011 if i % 10 == 0 else .0007)
        for i in (-30, -20, -10, 0, 10, 20, 30):
            num(str(abs(i)), D(i * 4), .60, .0046)
        arc(D(-40), D(40), .955, 1.0, (40, 150, 70)); num('L', D(-90), .22, .005); num('R', D(90), .22, .005)
    elif k == 'tel':
        f = lambda ft: D(-135 + 270 * ft / 19)                               # noqa: E731
        for i in range(0, 20):
            tick(f(i), .78 if i % 2 == 0 else .86, .0011 if i % 2 == 0 else .0007)
        for i in range(0, 19, 4):
            num(str(i), f(i), .60, .0050)
        arc(f(6), f(18.4), .955, 1.0, (40, 150, 70)); arc(f(11.6), f(12.8), .82, .955, (40, 150, 70)); arc(f(0), f(6), .955, 1.0, (200, 160, 40)); arc(f(18.4), f(19), .955, 1.0, (190, 36, 28))
        num('FEET', PI, .40, .0040)
    elif k == 'el':
        f = lambda d_: D((d_ - 25) * 4.8)                                    # noqa: E731
        for i in range(0, 51, 5):
            tick(f(i), .78 if i % 10 == 0 else .86, .0011 if i % 10 == 0 else .0007)
        for i in range(0, 51, 10):
            num(str(i), f(i), .60, .0050)
        arc(f(20), f(40), .955, 1.0, (40, 150, 70)); arc(f(40), f(50), .955, 1.0, (190, 36, 28)); num('DEGREES', PI, .42, .0036)
    else:
        f = lambda q: D(-110 + 220 * q)                                      # noqa: E731
        for i in range(0, 9):
            tick(f(i / 8), .78 if i % 2 == 0 else .86, .0010)
        for i in range(0, 9, 2):
            num(str(i), f(i / 8), .58, .0042)
        arc(f(.55), f(.9), .955, 1.0, (40, 150, 70)); num('LB/MIN', PI, .52, .0032); num('X1000', PI, .30, .0030)
    cv.shade(1 - .5 * step(.88, 1.02, r))
    GLOW[cv.name] = np.clip(ink, 0, 1) * .55 + .012


def bezel(cv):
    cv.c[:] = rgb(22, 23, 24); cv.rough[:] = .4; wear(cv, 1.5, 121)


def needle(cv):
    cv.c[:] = rgb(236, 226, 150); cv.rough[:] = .5
    GLOW[cv.name] = np.broadcast_to(rgb(255, 240, 170) * .5, cv.c.shape).copy()


def white(cv):
    cv.c[:] = rgb(226, 224, 214); cv.rough[:] = .5
    GLOW[cv.name] = np.broadcast_to(rgb(255, 236, 205) * .12, cv.c.shape).copy()


def knob(cv):
    cv.c[:] = rgb(150, 151, 148); cv.rough[:] = .42; wear(cv, 1.2, 131)
    cv.shade(1 - .25 * step(.10, .75, noise(cv.u, cv.v, .012, 132, 3)))


def steel(cv):
    cv.c[:] = rgb(158, 160, 160); cv.rough[:] = .3; cv.metal[:] = .85; wear(cv, 1, 141)


def strut(cv):
    cv.c[:] = rgb(140, 144, 142); cv.rough[:] = .45; wear(cv, 1, 151)
    cv.paint(step(.62, .70, noise(cv.u, cv.v, .02, 152, 4)) * .8, rgb(110, 112, 84), .5)


def hose(cv):
    n = 74 * cv.v / cv.v.max()
    cv.c[:] = rgb(44, 45, 47); cv.rough[:] = .58
    cv.shade(1 - .45 * (.5 + .5 * np.cos(2 * PI * n))); wear(cv, 1.6, 161)
    cv.paint(step(.4, .9, noise(cv.u, cv.v, .07, 162, 3)) * .25 * (.5 - .5 * np.cos(2 * PI * n)), rgb(120, 120, 116))


def cable(cv):
    cv.c[:] = rgb(170, 168, 158) if cv.name[-1] == '1' else rgb(52, 53, 54); cv.rough[:] = .5


def grip(cv):
    cv.c[:] = rgb(26, 26, 27); cv.rough[:] = .55
    a = np.sin(cv.u * 2 * PI / .0032) * np.sin(cv.v * 2 * PI / .0032)
    cv.h += .00035 * np.clip(a, 0, 1); cv.shade(1 + .25 * np.clip(a, 0, 1)); wear(cv, 1.4, 171)


def redcap(cv):
    cv.c[:] = rgb(150, 24, 18); cv.rough[:] = .35


def lampglass(cv):
    cv.c[:] = rgb(214, 206, 186); cv.rough[:] = .2
    GLOW[cv.name] = np.broadcast_to(rgb(255, 226, 176), cv.c.shape).copy()


def breaker(cv):
    cv.c[:] = rgb(24, 25, 26); cv.rough[:] = .45
    cv.paint(step(.0125, .0135, cv.v), rgb(206, 206, 200), .5)


def breakers(cv):
    cv.c[:] = CONSOLE; cv.rough[:] = .5; wear(cv, 1.4, 181)
    name = ('BOOM', 'HOIST', 'SIGNAL', 'PDL ELV', 'PDL TEL', 'FLOOD', 'NOZ LT', 'MARKER', 'POD HT', 'DEFOG', 'ICS', 'RUDD', 'AZ IND', 'EL IND', 'TEL IND', 'FLOW')
    ink = cv.c.copy()
    for i in range(5):
        for j in range(7):
            x, y = -.080 + .040 * i, -.118 + .040 * j
            legend(cv, name[(i * 7 + j * 3) % 16], x, y + .0165, .0040)
            for s in (-1, 1):
                cv.paint(cv.line(np.where(np.abs(cv.v - y) < .009, cv.u - x - s * .013, 1), .0008), CREAM)
    GLOW[cv.name] = np.clip(np.abs(cv.c - ink).mean(-1) * 1.6, 0, 1)[..., None] * rgb(255, 236, 205) * .10
    for x in (-.097, .097):
        for y in (-.147, .147):
            screw(cv, x, y, .0048, head=(128, 130, 128))


def cap(colour):
    def f(cv):
        cv.c[:] = rgb(*colour); cv.rough[:] = .25
    return f


KINDS = {k: v for k, v in globals().items() if callable(v)}
KINDS.update({f'dial_{k}': dial for k in S.GAUGES}, cap_ready=cap((150, 160, 166)), cap_contact=cap((22, 74, 40)), cap_disconnect=cap((112, 70, 14)))


def paint(p):
    cv = Canvas(p, rgb(128, 128, 128))
    cv.name = p.name
    KINDS[p.kind](cv)
    return (p.x, p.y, p.w, p.h), finish(cv), cv.d, GLOW.get(p.name)


def main(out, lit):
    N = S.N
    if not lit:
        from multiprocessing import Pool
        base = np.full((N, N, 3), 60, 'u1'); orm = np.zeros((N, N, 3), 'u1'); orm[:] = (255, 140, 0)
        nrm = np.zeros((N, N, 3), 'u1'); nrm[:] = (128, 128, 255); glow = np.zeros((N, N, 3), np.float16)
        with Pool(8) as pool:
            for (x, y, w, h), (b, o, n), d, g in pool.imap_unordered(paint, S.build()):
                base[y:y + h, x:x + w] = b; orm[y:y + h, x:x + w] = o; nrm[y:y + h, x:x + w] = n
                if g is not None:
                    glow[y:y + h, x:x + w] = g
        for k, a in (('base', base), ('orm0', orm), ('nrm', nrm)):
            Image.fromarray(a).save(f'{out}/op_{k}.png', compress_level=1)
        np.save(f'{out}/op_glow.npy', glow)
        return
    soft = lambda a: ndi.gaussian_filter(np.asarray(a, F), (.9, .9, 0))      # noqa: E731
    day, night = soft(np.load(f'{out}/op_day.npy')).mean(-1), soft(np.load(f'{out}/op_night.npy'))
    orm = np.asarray(Image.open(f'{out}/op_orm0.png')).copy()
    orm[..., 0] = np.clip(.07 + 1.25 * np.clip(day, 0, 1) ** .42, 0, 1) * 255      # an eye used to the dark
    Image.fromarray(orm).resize((N // 2, N // 2), Image.BOX).save(f'{out}/op_orm.png', compress_level=1)
    base = (np.asarray(Image.open(f'{out}/op_base.png'), F) / 255) ** 2.2
    e = 1 - np.exp(-base * night * np.array([1.0, .78, .52], F) * 5.0) + np.load(f'{out}/op_glow.npy').astype(F) ** 2.2
    Image.fromarray((np.clip(e, 0, 1) ** (1 / 2.2) * 255 + .5).astype('u1')).save(f'{out}/op_emi.png', compress_level=1)
    print('day', float(np.percentile(day, 50)), float(day.max()), 'night', float(np.percentile(night, 90)))


if __name__ == '__main__':
    main(sys.argv[1], '--light' in sys.argv)
