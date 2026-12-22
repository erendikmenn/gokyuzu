"""Texture sheet b of the KC-135R: wing, tail, nacelles, pylons, wheels, spinner."""
import math
import sys
import numpy as np
import shape as K
import atlas as T
from brush import Canvas, F, FONT, FONT_N, box_sd, letter, noise, path_dist, place, poly_sd, rgb, step
from paint_a import BLACK, GREY, INK, WHITE, crop, door, load_ao, panel, run, save, sheets, swatches

PI = math.pi
RED = rgb(200, 34, 36)


def skin(cv, s, w, t, seed, flow=True):
    """Paint and wear of a lifting surface: s span, w metres behind the leading edge, t chord fraction."""
    n1, n2 = noise(s, w, 2.2, seed, 3), noise(s, w, .32, seed + 1, 3)
    streak = noise(s, w, .10, seed + 2, 3, aspect=14)
    cv.shade(1 + .035 * n1 + .016 * n2 + .030 * streak * (1 if flow else .3) + .010 * noise(s, w, .05, seed + 3, 2))
    cv.rough += .05 * n1 + .05 * n2
    cv.paint(step(.035, .0, t) * .35, rgb(168, 172, 172), .34, .25)         # polished leading edge


def lift(kind, upper, ao):
    r = (T.WING if kind == 'wing' else T.STAB)['up' if upper else 'low']
    cv = Canvas(r, GREY * (1.0 if upper else .985), .45)
    root, tip, le, te = ((K.W_ROOT, K.W_TIP, K.wing_le, K.wing_te) if kind == 'wing' else (K.STAB_ROOT, K.STAB_TIP, K.stab_le, K.stab_te))
    s = np.clip(cv.u + root, root - .06, tip)
    c = (te(s) - le(s)).astype(F)
    w = cv.v
    t = w / c
    z = (le(s) + w).astype(F)                                                # station S
    cv.ao = ao
    skin(cv, s, w, t, 100 + 10 * upper + (kind == 'stab') * 40)
    k = 1 / math.sqrt(1 + .62 ** 2)
    if kind == 'wing':
        wing(cv, upper, s, w, t, z, c, k)
    else:
        stab(cv, upper, s, w, t, z, c, k)
    cv.shade(.55 + .45 * ao)
    return cv


def wing(cv, upper, s, w, t, z, c, k):
    straight = 18.87 + .495 * s
    c0 = straight - (10.25 + .786 * s)                                       # chord without the root fillet
    f = (z - (10.25 + .786 * s)) / c0
    spar1, spar2 = (f - .145) * c0 * k, (f - np.interp(s, [1.2, 7.2, 20], [.66, .655, .60])) * c0 * k
    for d in (spar1, spar2):
        cv.seam(d, .010, .0020, .32); cv.rivets(d - .025, s); cv.rivets(d + .025, s)
    box = (spar1 > 0) & (spar2 < 0)
    # chordwise skin joints and ribs
    for i, x in enumerate(np.arange(2.3, 19.8, .62)):
        d = s - x + .30 * (f - .4) * 0
        cv.shade(1 - .020 * np.exp(-(d / .035) ** 2))
        cv.h += .0003 * np.exp(-(d / .06) ** 2)
        if i % 4 == 1:
            cv.seam(np.where(box, d, 9), .009, .0018, .30); cv.rivets(np.where(box, d - .022, 9), w)
        if i % 3 == 0:
            cv.seam(np.where(spar1 < -.02, d, 9), .008, .0016, .28)
        if i % 5 == 2:
            cv.seam(np.where(spar2 > .02, d, 9), .008, .0016, .28)
    for q in (.30, .44, .56):                                                # stringer laps of the wing box
        d = (f - q) * c0 * k
        cv.seam(np.where(box, d, 9), .007, .0012, .18)
    # hinge lines and edges of the movable surfaces
    for d in (K.FLAP_IN, K.AIL_IN, K.FLAP_OUT, K.AIL_OUT):
        a, b = d['s']
        e = (z - d['cut'](s)) * k
        cv.seam(np.where((s > a) & (s < b), e, 9), .016, .003, .45)
        cv.shade(1 - .10 * np.exp(-(e / .05) ** 2) * ((s > a) & (s < b)))
        if d is K.AIL_OUT or d is K.AIL_IN:                                  # trim and balance tabs
            tab = np.maximum.reduce([a + .5 - s, s - (a + .5 + (1.1 if d is K.AIL_OUT else .8)), (te_(s) - z) * k - .19])
            cv.seam(tab, .010, .002, .4)
    if upper:
        for a, b in ((4.05, 5.44), (5.44, 6.83), (9.80, 11.28), (11.28, 12.76)):
            e = (K.FLAP_IN if a < 8 else K.FLAP_OUT)['cut'](s) - .80
            sd = np.maximum.reduce([a - s, s - b, (e - z) * k, (z - e - .80) * k])
            cv.seam(sd, .014, .003, .4)
            for g in np.arange(a + .2, b, .30):
                cv.paint(cv.fill(np.hypot(s - g, (z - e - .10) * k) - .012), rgb(96, 100, 103))
        # walkways: black outlines and lettering
        lane = [(1.9, .20), (1.9, .60), (6.9, .60), (6.9, .20)]
        for (a, fa), (b, fb) in zip(lane, lane[1:] + lane[:1]):
            pa, pb = [(q, 10.25 + .786 * q + g * (8.62 - .291 * q)) for q, g in ((a, fa), (b, fb))]
            d = path_dist(s, z, [pa, pb])
            cv.paint(cv.line(d, .035) * (((s + z) / .22) % 1 < .62) * .8, INK)
        for x, g in ((3.0, .625), (5.6, .625), (8.4, .30), (10.5, .30), (12.8, .30), (15.2, .30), (17.4, .30)):
            zz = 10.25 + .786 * x + g * (8.62 - .291 * x)
            u_ = (s - x) * k * 1.0 + (z - zz) * .62 * k
            v_ = (z - zz) * k - (s - x) * .62 * k
            letter(cv, 'BASMAYINIZ', u_, v_, 0, 0, .062, INK, font=FONT_N, alpha=.85)
        # fuel vents and filler caps
        for x, g in ((4.6, .36), (7.9, .40), (11.6, .42), (15.8, .42)):
            zz = 10.25 + .786 * x + g * (8.62 - .291 * x)
            d = np.hypot(s - x, z - zz)
            cv.seam(d - .11, .010, .002, .4); cv.paint(cv.line(d - .15, .010) * .7, rgb(176, 48, 40))
            m = step(0, .1, z - zz) * np.exp(-np.clip(z - zz, 0, None) / 1.1) * np.exp(-((s - x) / .09) ** 2)
            cv.shade(1 - .16 * m)
    else:
        # tank access panels between the spars: two rows of ovals
        for x in np.arange(2.75, 19.3, .62):
            for g in (.27, .50):
                zz = 10.25 + .786 * x + g * (8.62 - .291 * x)
                a, b = .17, min(.26, .09 * (8.62 - .291 * x) * .5)
                sd = (np.hypot((s - x) / a, (z - zz - .7 * (s - x)) / b) - 1) * a
                if any(abs(x - e['x']) < .5 for e in K.ENGINES):
                    continue
                cv.seam(sd, .008, .0016, .30); cv.rivets(sd + .025, np.arctan2(z - zz, s - x) * .2, .05, .004, .2)
        # exhaust stains behind the engines and seeping fuel
        for e in K.ENGINES:
            z0 = float(K.wing_le(e['x'])) + 1.6
            m = step(-.4, 2.2, z - z0) * np.exp(-((s - e['x']) / .62) ** 2)
            cv.shade(1 - .26 * m * (1 + .4 * noise(s, w, .16, 77, 3, aspect=8)))
            cv.c *= 1 - m[..., None] * np.array([.0, .015, .04], F)
        leak = step(.35, .8, noise(s, w, .22, 78, 3, aspect=10))
        cv.shade(1 - .10 * leak * (spar1 > 0))
        # landing gear strut fairing edge and the root lamps' panel
        cv.seam(np.where(s < 4.2, box_sd(s, z, 2.05, 3.98, 18.62, 19.88, .05), 9), .014, .003, .45)
    # landing lights in the root leading edge: two clear lenses each side
    for x in (2.35, 2.72) if True else ():
        d = np.maximum(np.abs(s - x) - .14, t - .030)
        cv.paint(cv.fill(d), rgb(196, 200, 200), .08, .5)
        cv.seam(np.where(t < .2, d, 9), .012, .002, .4)
    # soot and scuffs over the flaps
    if upper:
        for e in K.ENGINES:
            m = step(.62, .95, f) * np.exp(-((s - e['x']) / .7) ** 2)
            cv.shade(1 - .10 * m)


def te_(s):
    return 18.87 + .495 * s


def stab(cv, upper, s, w, t, z, c, k):
    hinge = (z - K.ELEVATOR['cut'](s)) * .9
    on = (s > .8) & (s < 5.7)
    cv.seam(np.where(on, hinge, 9), .016, .003, .45)
    cv.shade(1 - .10 * np.exp(-(hinge / .05) ** 2) * on)
    for q in (.14, .36):
        d = (t - q) * c * .8
        cv.seam(np.where(hinge < 0, d, 9), .008, .0016, .28); cv.rivets(np.where(hinge < 0, d - .022, 9), s)
    for i, x in enumerate(np.arange(.9, 5.9, .49)):
        cv.shade(1 - .02 * np.exp(-((s - x) / .035) ** 2))
        if i % 3 == 1:
            cv.seam(s - x, .008, .0016, .28)
    tab = np.maximum.reduce([1.0 - s, s - 3.3, (K.stab_te(s) - z) * .9 - .24])
    cv.seam(tab, .010, .0022, .42)
    if upper:
        letter(cv, 'BASMAYINIZ', s, z - .821 * (s - 1.6), 1.6, 36.15, .06, INK, font=FONT_N, alpha=.8)


# ------------------------------------------------------------------ fin
def bezier(p, n=14):
    p = np.array(p, float)
    t = np.linspace(0, 1, n)[:, None]
    if len(p) == 3:
        return (1 - t) ** 2 * p[0] + 2 * t * (1 - t) * p[1] + t * t * p[2]
    return (1 - t) ** 3 * p[0] + 3 * t * (1 - t) ** 2 * p[1] + 3 * t * t * (1 - t) * p[2] + t ** 3 * p[3]


def wolf(cv, x, y, scale):
    """She-wolf's head over a swept wing, drawn from scratch as curves. x forward, y up, about one unit tall."""
    x, y = x / scale, y / scale
    j = lambda *a: np.concatenate(a)                                          # noqa: E731
    put = lambda pts, grow=0.0: cv.fill((poly_sd(x, y, pts) - grow) * scale)  # noqa: E731
    # wing: five feathers fanning up and back, each cut free from the next
    for i in range(5):
        a = i / 4
        tip = np.array([-.56 + .30 * a, .80 - .66 * a])
        root = np.array([.26 - .02 * a, .34 - .30 * a])
        low = root + [-.02, -.085]
        f_ = j(bezier([root, root * .55 + tip * .45 + [.02, -.055], tip]), bezier([tip, tip * .45 + low * .55 + [-.05, -.10], low]))
        cv.paint(put(f_, .020), GREY, .45)
        cv.paint(put(f_), INK, .42)
    # neck and breast
    neck = j(bezier([(.10, .74), (.02, .62), (.02, .50), (.10, .40)]), bezier([(.10, .40), (.28, .30), (.34, .12), (.31, -.06)]),
             bezier([(.31, -.06), (.44, .06), (.49, .22), (.42, .40)]), bezier([(.42, .40), (.40, .46), (.40, .50), (.42, .55)]))
    head = j(bezier([(.10, .74), (.13, .80), (.17, .84), (.20, .86)]), bezier([(.20, .86), (.20, .93), (.20, .99), (.215, 1.05)]),
             bezier([(.215, 1.05), (.27, 1.01), (.31, .96), (.335, .91)]), bezier([(.335, .91), (.36, .97), (.39, 1.01), (.425, 1.04)]),
             bezier([(.425, 1.04), (.44, .97), (.45, .91), (.45, .845)]), bezier([(.45, .845), (.50, .80), (.54, .775), (.60, .75)]),
             bezier([(.60, .75), (.655, .735), (.69, .71), (.695, .675)]), bezier([(.695, .675), (.69, .63), (.665, .605), (.62, .595)]),
             bezier([(.62, .595), (.55, .585), (.48, .57), (.42, .55)]), [(.25, .50)])
    cv.paint(np.maximum(put(neck, .020), put(head, .020)), GREY, .45)
    cv.paint(np.maximum(put(neck), put(head)), INK, .42)
    # light mask: brow, cheek and lower jaw stay grey, the eye and the mouth line dark
    cheek = j(bezier([(.40, .80), (.47, .775), (.53, .745), (.60, .715)]), bezier([(.60, .715), (.60, .70), (.60, .69), (.60, .675)]),
              bezier([(.60, .675), (.53, .67), (.47, .655), (.43, .625)]), bezier([(.43, .625), (.40, .66), (.36, .69), (.31, .71)]),
              bezier([(.31, .71), (.33, .75), (.36, .78), (.40, .80)]))
    jaw = j(bezier([(.60, .650), (.53, .645), (.48, .630), (.435, .600)]), bezier([(.435, .600), (.50, .607), (.56, .612), (.62, .622)]))
    ruff = j(bezier([(.30, .66), (.36, .64), (.39, .60), (.395, .555)]), bezier([(.395, .555), (.37, .44), (.34, .36), (.25, .30)]),
             bezier([(.25, .30), (.28, .42), (.28, .56), (.30, .66)]))
    ear = [(.415, .985), (.375, .925), (.425, .875)]
    cv.paint(np.maximum.reduce([put(cheek), put(jaw), put(ruff), put(ear)]), GREY * 1.08, .42)
    eye = [(.405, .735), (.445, .752), (.485, .738), (.445, .722)]
    cv.paint(put(eye), INK, .42)


def star(x, y, cx, cy, r, rot):
    pts = []
    for i in range(10):
        q = r if i % 2 == 0 else r * .382
        a = rot + i * PI / 5
        pts.append((cx + q * math.cos(a), cy + q * math.sin(a)))
    return poly_sd(x, y, pts)


def flag(cv, x, y, G):
    """Turkish flag, height G, hoist at x = 0 with x running towards the fly, y down from the top. Proportions of law 2893."""
    cv.paint(cv.fill(box_sd(x, y, 0, 1.5 * G, 0, G)), RED, .42)
    cy = G / 2
    a = np.hypot(x - .5 * G, y - cy) - .25 * G
    b = np.hypot(x - (.5 + .0625) * G, y - cy) - .2 * G
    cv.paint(cv.fill(np.maximum(a, -b)), rgb(236, 236, 232), .42)
    cv.paint(cv.fill(star(x, y, (.5 + .0625 - .2 + 1 / 3 + .125) * G, cy, .125 * G, PI)), rgb(236, 236, 232), .42)


def fin(right, ao):
    cv = Canvas(T.FIN['r' if right else 'l'], GREY, .45)
    y = np.clip(cv.u + K.FIN_ROOT, K.FIN_ROOT - .05, K.FIN_TIP + .05)
    le, te = K.FIN_LE(y).astype(F), K.fin_te(y).astype(F)
    w = cv.v
    t = w / (te - le)
    S = le + w
    cv.ao = ao
    skin(cv, y, w, t, 160)
    # stains: exhaust gases curl up behind the wing root
    m = step(.2, .9, noise(S, y, .9, 171, 3) + .55 - np.abs(y - 3.2) * .28) * step(33.4, 35.2, S)
    cv.shade(1 - .13 * m); cv.c *= 1 - m[..., None] * np.array([0, .008, .02], F)
    hinge = (S - K.RUDDER['cut'](y)) * .97
    on = (y > 1.98) & (y < 7.66)
    cv.seam(np.where(on, hinge, 9), .016, .003, .5)
    cv.seam(np.where(hinge > 0, np.minimum(np.abs(y - 1.98), np.abs(y - 7.66)), 9), .014, .003, .45)
    for h in (2.05, 2.95, 4.1, 5.2, 6.3, 7.35):                              # rudder hinges
        cv.paint(cv.fill(box_sd(hinge, y, -.045, .035, h - .05, h + .05, .01)), rgb(44, 46, 48))
    for q in (.16, .42):
        d = (t - q) * (te - le) * .85
        cv.seam(np.where((hinge < 0) & (y > 2.2), d, 9), .008, .0016, .26); cv.rivets(np.where(hinge < 0, d - .022, 9), y)
    for i, h in enumerate(np.arange(1.95, 8.7, .52)):
        cv.shade(1 - .02 * np.exp(-((y - h) / .035) ** 2))
        if i % 3 == 0:
            cv.seam(np.where(hinge < 0, y - h, 9), .008, .0016, .26)
    tab = np.maximum.reduce([2.55 - y, y - 4.75, (te - S) - .26])
    cv.seam(np.where(hinge > .1, tab, 9), .010, .0022, .42)
    comb = ((y / .085) % 1 < .5) & ((te - S) < .13) & (((y > 4.85) & (y < 7.6)) | ((y > 2.0) & (y < 2.5)))
    cv.shade(1 - .22 * comb)                                                 # vortex strips on the rudder's trailing edge
    cv.seam(np.where(S < 32.6, y - 2.02, 9), .010, .002, .3)
    for S0, y0, a, b in ((33.0, 1.78, .5, .22), (34.4, 2.35, .42, .5), (35.3, 2.4, .36, .3), (36.0, 4.4, .4, .4), (35.0, 3.7, .3, .3)):
        panel(cv, S, y, S0, y0, a, b)
    # ---- markings, x as read on this side
    X = -S if right else S
    fx = lambda a: -a if right else a                                         # noqa: E731
    f_ = 1 if not right else -1

    def words(s, S0, S1, y0, cap, col, font=FONT, rough=.42):
        a, b = (S0, S1) if not right else (S1, S0)
        letter(cv, s, X, y, fx(a), y0, cap, col, fx(b), font=font, down=False, rough=rough)
    band = np.maximum(y - 8.32, 7.86 - y)
    cv.paint(cv.fill(band - .045), WHITE, .42); cv.paint(cv.fill(band), BLACK, .42)
    l0, l1 = float(K.FIN_LE(8.1)), float(K.fin_te(8.1))
    words('ASENALAR', l0 + .30, l1 - .42, 7.985, .21, WHITE)
    cx = 37.02
    wolf(cv, (-(S - cx)), y - 6.50, 1.0)                                    # looks forward on both sides
    fy, G = 6.16, .60
    s0 = 36.38
    u_ = (S - s0) if not right else (s0 + 1.5 * G - S)
    flag(cv, u_, fy - y, G)
    words('58-0110', 35.42, 36.98, 4.68, .30, INK, FONT_N)
    words('TURKISH AIR FORCE', 33.72, 36.55, 2.90, .265, INK, FONT_N)
    cv.shade(.55 + .45 * ao)
    return cv


# ------------------------------------------------------------------ engines
def nacelle(ao):
    cv = Canvas(T.NAC, GREY, .43)
    a, run_ = cv.u / 1.15, cv.v
    d = run_ - 1.60                                                          # behind the highlight; negative inside the inlet
    side = np.minimum(a, 2 * PI - a)                                         # 0 top .. pi bottom
    cv.ao = ao
    n1, n2 = noise(cv.u, d, 1.1, 201, 3), noise(cv.u, d, .16, 202, 3)
    cv.shade(1 + .035 * n1 + .02 * n2 + .03 * noise(cv.u, d, .09, 203, 3, aspect=9))
    lip = np.maximum(-d - .20, d - .17)
    cv.paint(cv.fill(lip), rgb(188, 190, 190) * (1 + .08 * noise(cv.u, d, .05, 204, 3, aspect=.12))[..., None], .20, .95)
    cv.rough += np.where(lip < 0, .08 * n1, 0)
    cv.seam(d - .17, .010, .002, .4)
    inside = step(-.18, -.24, d)
    cv.paint(inside, rgb(118, 122, 124), .5, .1)
    cv.shade(1 - .5 * inside * step(-.5, -1.35, d))
    for k in np.arange(-1.40, -.3, .16):
        cv.shade(1 - .10 * cv.line(d - k, .012) * inside)
    cv.paint(cv.line(d + 1.02, .045) * inside, rgb(150, 142, 118), .5)       # abradable ring ahead of the fan
    for k in (.95, 2.02, 3.02, 3.98):
        cv.seam(np.where(d > .2, d - k, 9), .012, .0026, .42); cv.rivets(np.where(d > .2, d - k - .025, 9), cv.u)
    for q in (0, PI):                                                         # cowl split at the top and the bottom latches
        e = (side - q) * 1.15
        cv.seam(np.where((d > .95) & (d < 3.98), e, 9), .012, .0026, .42)
    for k in (1.3, 1.75, 2.35, 2.75, 3.3, 3.7):
        cv.seam(np.where(d > .9, box_sd((side - PI) * 1.15, d, -.16, .16, k - .07, k + .07, .02), 9), .008, .0014, .35)
    for q, k, w, h in ((1.35, 1.45, .55, .42), (2.1, 2.5, .42, .34), (.9, 2.55, .5, .3), (2.45, 1.4, .26, .26)):
        panel(cv, side * 1.15, d, q * 1.15, k, w, h, .04)
    e = np.hypot(side * 1.15 - 2.42, d - .62)
    cv.paint(cv.fill(e - .055), rgb(150, 128, 90), .35, .4); cv.seam(e - .055, .012, .002, .5)
    cv.paint(cv.line(np.where((d > 1.15) & (d < 3.6), (side - 2.02) * 1.15, 9), .018) * .85, INK)
    for s in (1, -1):
        letter(cv, 'TEHLİKE  -  HAVA ALIĞI', np.where(a < PI, 1, -1) * s * (cv.v * 0 + side * 1.15 - 1.30), d, 0, .80, .05, rgb(176, 40, 34), font=FONT_N, alpha=.9) if s > 0 else None
    aft = step(2.9, 4.2, d)
    cv.shade(1 - .22 * aft * (1 + .5 * n2)); cv.c *= 1 - aft[..., None] * np.array([0, .02, .05], F)
    cv.paint(cv.fill(3.98 - d) * .7, rgb(120, 118, 114), .36, .7)
    drip = np.exp(-((side - PI) / .22) ** 2) * step(.6, 3.6, d)
    cv.shade(1 - .22 * drip * (1 + .5 * n2))
    cv.shade(.5 + .5 * ao)
    return cv


def pylon(k, ao):
    cv = Canvas(T.PYLON[k], GREY, .45)
    z, h = cv.u, cv.v
    cv.shade(1 + .035 * noise(z, h, .8, 211 + k, 3) + .03 * noise(h, z, .1, 213, 3, aspect=9))
    for q in (1.1, 2.4, 3.6, 4.9, 6.0):
        cv.seam(z - q, .009, .002, .34); cv.rivets(z - q - .022, h)
    cv.seam(h - .98 - .02 * z, .008, .0016, .3)
    for q in ((1.75, .62, .5, .22), (3.0, .75, .6, .26), (4.3, .80, .5, .22)):
        panel(cv, z, h, *q)
    m = step(2.6, 5.0, z) * step(.6, 1.3, h)
    cv.shade(1 - .28 * m * (1 + .4 * noise(h, z, .12, 216, 3, aspect=8)))
    cv.c *= 1 - m[..., None] * np.array([0, .02, .05], F)
    cv.ao = ao
    cv.shade(.55 + .45 * ao)
    return cv


# ------------------------------------------------------------------ wheels
def wheel(kind):
    r = T.WHEEL[kind]
    cv = Canvas(r, rgb(30, 30, 31), .85)
    R = r.w / r.d / 2 - T.PAD / r.d
    x, y = cv.u - R, cv.v - R
    d = np.hypot(x, y)
    a = np.arctan2(y, x)
    ro, hub = (K.MAIN['r'], .275) if kind == 'main' else (K.NOSE['r'], .215)
    cv.shade(1 + .10 * noise(x, y, .09, 221, 3) + .05 * noise(d * 8, a, .3, 222, 2))
    for k in (.72, .80, .945):
        cv.h -= .0015 * cv.line(d - ro * k, .006); cv.shade(1 - .25 * cv.line(d - ro * k, .006))
    word = 'DUNLOP' if False else 'AIRCRAFT RIB'
    dust = step(ro * .86, ro, d)
    cv.paint(dust * .25, rgb(92, 86, 78), .9)
    n = 12 if kind == 'main' else 8
    for k in range(3):                                                       # moulded size marks
        aa = (a - k * 2 * PI / 3 + PI) % (2 * PI) - PI
        letter(cv, '49X17' if kind == 'main' else '38X11', aa * ro * .87, d - ro * .87, -.10, .015, .030, rgb(58, 58, 58), font=FONT_N, flip=False)
    rim = d < hub * 1.06
    cv.paint(cv.fill(d - hub * 1.04), rgb(188, 190, 188) if kind == 'nose' else rgb(150, 153, 152), .38, .1)
    cv.shade(np.where(rim, 1 - .12 * step(.2, .8, noise(x, y, .05, 224, 3)), 1))
    cv.seam(np.where(rim, d - hub * .97, 9), .008, .003, .45)
    for i in range(n):
        q = i * 2 * PI / n
        e = np.hypot(x - hub * .80 * math.cos(q), y - hub * .80 * math.sin(q))
        cv.paint(cv.fill(e - .010), rgb(110, 112, 112), .3, .8); cv.seam(e - .012, .006, .002, .4)
        q += PI / n
        e = np.hypot(x - hub * .60 * math.cos(q), y - hub * .60 * math.sin(q))
        cv.paint(cv.fill(e - hub * .085), rgb(22, 23, 24), .8); cv.seam(e - hub * .09, .006, .003, .3)
    cv.paint(cv.fill(d - hub * .36), rgb(168, 170, 168), .35, .3); cv.seam(d - hub * .36, .006, .002, .5)
    cv.shade(np.where(rim, .72 + .28 * step(0, hub * .9, np.abs(d - hub * .55) + hub * .25), 1))
    return cv


def tread():
    cv = Canvas(T.TREAD, rgb(34, 34, 35), .9)
    x, v = cv.u - .13, cv.v
    cv.shade(1 + .10 * noise(x, v, .05, 231, 3) + .08 * noise(x, v, .012, 232, 2))
    for g in (-.062, -.022, .022, .062):
        cv.shade(1 - .62 * cv.line(x - g, .009)); cv.h -= .006 * cv.line(x - g, .009)
    cv.paint(np.exp(-(x / .05) ** 2) * .16, rgb(98, 92, 84), .9)
    return cv


def spinner():
    cv = Canvas(T.SPIN, rgb(44, 46, 49), .38, .2)
    x, y = cv.u - .29, cv.v - .29
    d, a = np.hypot(x, y), np.arctan2(y, x)
    turn = (a / (2 * PI) + .5)
    e = np.abs(d - .02 - .115 * turn) - (.012 + .020 * turn)
    cv.paint(cv.fill(np.where(d < .20, e, 9)), rgb(222, 224, 220), .4, 0)
    cv.shade(1 + .06 * noise(x, y, .04, 241, 2))
    return cv


def leg():
    return Canvas(T.LEG, rgb(196, 199, 198), .32)


if __name__ == '__main__':
    out = sys.argv[1]
    ao = load_ao(f'{out}/ao_b.png')
    sheet = sheets()
    # wing, tail plane and fin share rectangles head to tail: paint both, keep the nearer one
    from multiprocessing import Pool
    from paint_a import _job
    pairs = [(T.WING, 'up', lift, ('wing', True)), (T.WING, 'low', lift, ('wing', False)), (T.STAB, 'up', lift, ('stab', True)),
             (T.STAB, 'low', lift, ('stab', False)), (T.FIN, 'l', fin, (False,)), (T.FIN, 'r', fin, (True,))]
    jobs = [(fn, (*args, crop(ao, reg[k]))) for reg, k, fn, args in pairs]
    single = [(nacelle, (crop(ao, T.NAC),)), (pylon, (0, crop(ao, T.PYLON[0]))), (pylon, (1, crop(ao, T.PYLON[1]))), (wheel, ('main',)), (wheel, ('nose',)),
              (tread, ()), (spinner, ()), (leg, ())]
    with Pool(8) as p:
        done = p.map(_job, jobs, chunksize=1)
        for (x, y, w, h), layers in p.imap_unordered(_job, single):
            for dst, a in zip(sheet, layers):
                dst[y:y + h, x:x + w] = a
    chord = {id(T.WING): lambda u: K.wing_te(np.minimum(u + K.W_ROOT, K.W_TIP)) - K.wing_le(np.minimum(u + K.W_ROOT, K.W_TIP)),
             id(T.STAB): lambda u: K.stab_te(np.minimum(u + K.STAB_ROOT, K.STAB_TIP)) - K.stab_le(np.minimum(u + K.STAB_ROOT, K.STAB_TIP)),
             id(T.FIN): lambda u: K.fin_te(np.clip(u + K.FIN_ROOT, K.FIN_ROOT, K.FIN_TIP)) - K.FIN_LE(np.clip(u + K.FIN_ROOT, K.FIN_ROOT, K.FIN_TIP))}
    for i in range(0, 6, 2):
        reg, k0 = pairs[i][0], pairs[i][1]
        over = []
        for k in (k0, pairs[i + 1][1]):                                      # metres beyond the trailing edge
            u, v = reg[k].texels()
            over.append(v - chord[id(reg)](np.clip(u, 0, None)))
        pick = (over[0] <= over[1])[..., None]
        r = reg[k0]
        for dst, a, b in zip(sheet, done[i][1], done[i + 1][1]):
            dst[r.y:r.y + r.h, r.x:r.x + r.w] = np.where(pick, a, b)
    swatches('b', *sheet)
    save(sheet, out, 'b')
