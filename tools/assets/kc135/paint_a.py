"""Texture sheet a of the KC-135R: fuselage, boom, small parts. Colours and markings follow photographs of THK
aircraft 58-0110, 62-3563 and 62-3567 (see README.md); every marking is drawn here, nothing is sampled."""
import math
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import shape as K
import atlas as T
from brush import (Canvas, F, FONT, FONT_N, FONT_R, box_sd, finish, letter, noise, path_dist, place, poly_sd, rgb, step)

GREY = rgb(151, 158, 162)
INK = rgb(30, 32, 35)
BLACK = rgb(26, 27, 29)
WHITE = rgb(226, 228, 226)
PI = math.pi

FRAMES = [3.02, 4.62, 5.97, 7.36, 10.52, 12.35, 14.3, 15.95, 17.55, 20.95, 22.7, 24.6, 26.45, 28.3, 30.2, 32.1, 34.0, 35.9, 37.6, 38.55]
LAPS = [.42, .86, 1.30, 2.06, 2.42, 2.80]           # section angles of the longitudinal joints

# the black nose: outline in side view (S, y), and the cockpit windows
MASK = [(1.29, -1.62), (1.33, -1.25), (1.375, -.89), (1.47, -.51), (1.66, -.23), (2.05, .02), (2.55, .165), (3.17, .315), (3.93, .475), (4.05, .690),
        (2.80, .660), (1.80, .625)]
W2 = [(2.44, .585), (2.77, .590), (2.60, .160), (2.27, .245)]
W3 = [(2.86, .590), (3.30, .590), (3.26, .365), (2.745, .200)]
W3B = [(3.36, .590), (3.88, .600), (3.34, .400)]
EYE1 = [(2.24, .705), (2.42, .715), (2.45, .82), (2.32, .82)]
EYE2 = [(2.50, .705), (2.80, .715), (2.78, .82), (2.56, .82)]
EYE3 = [(3.02, .725), (3.20, .725), (3.18, .80), (3.05, .80)]


def body(side, half, ao):
    r = T.BODY[(side, half)]
    cv = Canvas(r, GREY, .46)
    L = cv.u[0] + half * T.L_SPLIT
    S1 = K.body_len_inv(L)
    S1 = np.where(L > K.BODY_LEN, K.BODY_END + 0 * L, S1)
    th = K.body_arc_inv(np.clip(S1, .004, K.BODY_END - .004), cv.v[:, 0]).astype(F)
    S = np.broadcast_to(S1[None], th.shape).astype(F)
    P = K.body(S, th if side > 0 else 2 * PI - th).astype(F)
    x, y = P[..., 0], P[..., 1]
    ax = np.abs(x)
    R = (K.body_arc(S1, np.full(len(S1), PI)) / PI).astype(F)[None]          # metres per radian
    arc = cv.v
    cv.ao = ao
    # ---- paint and wear
    n1, n2, n3 = noise(S, arc, 2.6, 1, 3), noise(S, arc, .5, 2, 3), noise(S, arc, .09, 3, 2)
    streak = noise(S, arc, .11, 4, 3, aspect=9) * .6 + noise(S, arc, .34, 5, 2, aspect=7) * .4
    cv.shade(1 + .030 * n1 + .014 * n2 + .010 * n3 + .030 * streak)
    ribs = (S / .508) % 1 - .5                                               # frames and the skin drawn in between them
    cv.shade(1 - .030 * np.exp(-(ribs / .045) ** 2) * (1 + .7 * n2))
    cv.h += .00050 * np.cos(2 * PI * ribs) * step(.3, 1.4, S) + .00022 * noise(S, arc, .42, 6, 2)
    st = (arc / .235) % 1 - .5
    cv.h += .00010 * np.cos(2 * PI * st)
    # repainted panels
    for k, (a, b, c0, c1, g) in enumerate([(4.7, 5.9, .9, 1.8, 1.05), (9.0, 9.9, 3.2, 3.9, .93), (11.0, 12.3, 2.0, 2.7, 1.04), (13.0, 14.2, 1.0, 1.7, .965),
                                           (18.2, 19.9, 1.1, 1.8, 1.035), (22.8, 24.5, 1.4, 2.3, .96), (25.2, 26.4, 2.9, 3.6, 1.05), (31, 31.9, 1.6, 2.6, .955),
                                           (34.1, 35.8, 1.0, 1.7, 1.03)]):
        if (k % 2 == 0) == (side < 0):
            cv.shade(1 + (g - 1) * cv.fill(box_sd(S, arc, a, b, c0, c1, .03)))
    down = step(-.6, -2.3, y)                                                # grime gathers on the belly
    cv.shade(1 - .20 * down * (1 + .35 * n1 + .25 * n2))
    cv.c *= 1 - down[..., None] * np.array([.0, .02, .06], F)
    trail = noise(S, ax, .55, 7, 3, aspect=.12)
    cv.shade(1 - .16 * down * step(.05, .6, trail) * step(5.9, 7.5, S))
    # leaks behind the wheel wells and the pack exhausts
    for s0, a0, w, l in ((20.9, .55, .30, 7.0), (20.9, 1.25, .35, 5.0), (5.8, .25, .22, 6.0), (24.3, .2, .16, 4.0)):
        m = step(0, .25, S - s0) * np.exp(-np.clip(S - s0, 0, None) / (l * .45)) * np.exp(-((ax - a0) / w) ** 2) * step(-1.2, -1.9, y)
        cv.shade(1 - .34 * m * (1 + .5 * trail))
    cv.rough += .05 * n1 + .05 * n2 + .07 * down
    # ---- joints
    for f in FRAMES:
        cv.seam(S - f)
        cv.rivets(S - f - .022, arc); cv.rivets(S - f + .022, arc)
    for t in LAPS:
        d = (th - t) * R
        on = step(4.0, 4.6, S) * step(BLUNT, BLUNT - 1, S)
        d = np.where(on > .5, d, 9)
        cv.seam(d, .008, .0016, .22)
        cv.rivets(d - .02, S)
    crease = y + 1.10 + .55 * step(24.5, 33, S) * 1.0                        # the seam between the two lobes
    crease = np.where((S > 1.45) & (S < 33), crease, 9)
    cv.seam(crease, .014, .0030, .42)
    if half == 0:
        front(cv, side, S, arc, th, P, R)
    aft_and_common(cv, side, half, S, arc, th, P, R)
    cv.shade(.55 + .45 * ao)
    return cv


BLUNT = 37.4


def door(cv, sd, band=0.0, tone=1.0):
    if band:
        cv.paint(cv.line(sd, band) * 1.0, BLACK, .45)
    cv.seam(sd, .012, .0032, .45)
    if tone != 1:
        cv.shade(1 + (tone - 1) * cv.fill(sd))


def panel(cv, u, v, x, y, w, h, r=.02, screws=True):
    sd = box_sd(u, v, x - w / 2, x + w / 2, y - h / 2, y + h / 2, r)
    cv.seam(sd, .008, .0014, .26)
    if screws:
        cv.rivets(sd + .022, np.arctan2(v - y, u - x) * max(w, h) / 2, .06, .004, .16)


def front(cv, side, S, arc, th, P, R):
    x, y = P[..., 0], P[..., 1]
    ax = np.abs(x)
    left = side < 0
    flip = side > 0
    gold = rgb(150, 128, 84)
    if left:                                                                 # main deck cargo door
        sd = box_sd(S, y, 7.48, 10.39, -.66, 1.60, .07)
        door(cv, sd, tone=1.018)
        for o in (0, .05, .11):
            cv.seam(np.where((S > 7.25) & (S < 10.62) & (y > .5), y - 1.47 - o, 9), .010, .002, .36)
        for k in (7.95, 9.70):
            cv.seam(box_sd(S, y, k - .17, k + .17, -.50, -.24, .03), .010, .0018, .32)
        for k in np.arange(7.75, 10.2, .48):
            cv.paint(cv.fill(np.hypot(S - k, y + .60) - .018), rgb(92, 97, 100))
        # crew entry door, outlined in black
        ent = poly_sd(S, y, [(3.46, -1.13), (4.60, -1.13), (4.68, -1.20), (4.66, -1.80), (4.58, -1.93), (4.45, -1.985), (3.38, -1.93)])
        door(cv, ent, .050)
        cv.seam(box_sd(S, y, 4.03, 4.24, -1.62, -1.38, .02), .009, .0016, .3)
        cv.paint(cv.fill(box_sd(S, y, 4.96, 5.10, -1.80, -1.54, .04)), rgb(64, 66, 68))
    else:
        sd = box_sd(S, y, 8.6, 9.5, -.52, .70, .08)
        door(cv, sd)
        for k in ((5.2, -1.45, .5, .32), (6.6, -.75, .44, .6), (11.4, -.7, .5, .4)):
            panel(cv, S, y, *k)
    # service panels, both sides
    for k in ((2.62, -1.28, .30, .20), (6.35, -1.62, .42, .28), (11.6, -1.5, .55, .30), (12.0, .10, .38, .5), (13.6, .55, .34, .34), (6.4, .25, .40, .30),
              (5.35, .85, .5, .3), (14.35, 1.05, .6, .25)):
        panel(cv, S, y, *k)
    for S0, y0, a, b in ((3.13, -1.62, .085, .060), (7.60, -1.88, .075, .13)):
        sd = np.hypot((S - S0) / a, (y - y0) / b) - 1
        cv.paint(np.clip(.5 - sd * a * cv.d, 0, 1), gold, .35)
        cv.seam(sd * a, .010, .001, .3)
    d = np.hypot(S - 10.80, y - .55)
    cv.paint(cv.fill(d - .062), rgb(70, 74, 77), .3); cv.paint(cv.fill(d - .040), rgb(25, 30, 34), .1)
    # over-wing escape hatch
    sd = box_sd(S, y, 15.14, 15.70, -.33, .88, .12)
    door(cv, sd, .050)
    cv.paint(cv.fill(box_sd(S, y, 15.34, 15.50, .26, .52, .07)), rgb(20, 24, 28), .08)
    cv.seam(box_sd(S, y, 15.34, 15.50, .26, .52, .07), .02, .003, .4)
    # titles
    w = 10.92 - 3.25
    cap = .435
    if left:
        letter(cv, 'TÜRK HAVA KUVVETLERİ', S, y, 3.25, -.44, cap, INK, 10.92, rough=.42, down=False)
        letter(cv, '0110', S, y, 2.12, -1.02, .155, INK, 2.56, font=FONT_N, down=False)
    else:
        letter(cv, 'TÜRK HAVA KUVVETLERİ', S, y, 10.92, -.44, cap, INK, 3.25, rough=.42, flip=True, down=False)
        letter(cv, '0110', S, y, 2.56, -1.02, .155, INK, 2.12, font=FONT_N, flip=True, down=False)
    s0 = 4.05
    letter(cv, '10. TANKER ÜS KOMUTANLIĞI', S, y, s0 if left else s0 + 1.62, -.80, .072, INK, s0 + 1.62 if left else s0, font=FONT, flip=flip, down=False)
    for i, line in enumerate(('DİKKAT: STATİK PORT', 'BOYAMAYINIZ')):
        letter(cv, line, S, y, 2.66 if left else 3.10, -.60 - i * .075, .034, INK, font=FONT_N, flip=flip, down=False, alpha=.85)
    cv.paint(cv.fill(box_sd(S, y, 2.68, 2.98, -.52, -.505)) + cv.fill(box_sd(S, y, 2.94, 2.96, -.52, -.36)), INK)
    letter(cv, 'İTFAİYE GİRİŞİ', S, y, 15.10 if left else 15.74, -.46, .055, INK, 15.74 if left else 15.10, font=FONT_N, flip=flip, down=False)
    # ---- black radome and anti-glare panel with its white edge
    m = poly_sd(S, y, MASK)
    crown = np.where((S < 1.90) & (y > .30), y - .625, 9)                    # across the top of the windscreen
    m = np.where(S < 1.29 + .04, -np.abs(m) if False else np.where((y < .625), -1, m), m)
    m = np.where((S < 1.80) & (y < .60) & (S < edge_S(y)), -1.0, m)
    dist = np.minimum(np.minimum(path_dist(S, y, MASK), np.abs(crown)), 9)
    inside = (m < 0) & (y < .640)
    sd = np.where(inside, -dist, dist)
    cv.paint(cv.fill(sd), BLACK * (1 + .10 * noise(S, arc, .5, 21, 3))[..., None], .42)
    cv.rough = np.where(sd < 0, .36 + .10 * noise(S, arc, .3, 22, 2) + .12 * step(1.5, 1.2, S), cv.rough)
    cv.paint(cv.line(sd - .022, .050), WHITE, .4)
    cv.seam(np.where(sd < -.02, S - 1.24 + .10 * (y + .7), 9), .008, .0012, .3)
    # ---- windows: flat panes, set in dark frames
    base = lambda s_: .385 - .185 * (s_ - 1.50)                                # noqa: E731
    post = 2.36 - .34 * (.585 - y)                                            # slanted post between windscreen and side window
    w1 = np.maximum.reduce([y - .585, base(S) - y, S - (post - .035), .034 - ax])
    panes = [w1, poly_sd(S, y, W2), poly_sd(S, y, W3), poly_sd(S, y, W3B), poly_sd(S, y, EYE1), poly_sd(S, y, EYE2), poly_sd(S, y, EYE3)]
    nT = basis(P)
    cv.n = np.zeros(S.shape + (3,), F); cv.n[..., 2] = 1
    for i, w in enumerate(panes):
        w = np.maximum(w, S - 4.2)
        glass = i not in (3, 6)
        fr = cv.line(w - .012, .030)
        cv.paint(fr, rgb(58, 61, 63) if i < 3 else rgb(120, 125, 128), .5)
        cv.h -= .004 * np.clip(-w / .015, 0, 1)
        g = cv.fill(w + .004)
        if not glass:
            cv.paint(g, BLACK if i == 3 else rgb(140, 146, 150), .4)
            continue
        # what is behind the glass: a dim flight deck, brighter towards the sill
        q = np.clip((y - .2) / .42, 0, 1)
        deep = (rgb(17, 21, 24) * (1 - q[..., None]) + rgb(34, 42, 47) * q[..., None]) * (1 + .35 * noise(S, y, .16, 30 + i, 2))[..., None]
        cv.paint(g, deep, .045)
        k = w < -.01
        if k.sum() > 50:                                                     # one plane per pane: flat reflections
            Q = P[k][::7]
            c = Q.mean(0)
            nrm = np.linalg.svd(Q - c, full_matrices=False)[2][2]
            if nrm @ (c - np.array([0, c[1] - .5, c[2] + 1.2])) < 0:
                nrm = -nrm
            t = np.stack([(nT[j][k] @ nrm) for j in range(3)], -1)
            t[:, :2] = np.clip(t[:, :2], -.75, .75); t[:, 2] = np.maximum(t[:, 2], .4)
            cv.n[k] = t
    # wipers at rest
    for a, b in (((1.56, .30), (2.02, .335)),):
        pass


def edge_S(y):
    p = np.array(MASK[:9])
    return np.interp(y, p[:, 1], p[:, 0])


def basis(P):
    """Tangent (+u), bitangent (up the image) and normal of the surface at every texel."""
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    t = du / (np.linalg.norm(du, axis=-1, keepdims=True) + 1e-9)
    b = -dv / (np.linalg.norm(dv, axis=-1, keepdims=True) + 1e-9)
    n = np.cross(t, b)
    # mirrored side: keep the normal pointing outwards
    c = P - np.array([0, 0, 0], F) - np.stack([0 * P[..., 0], np.clip(P[..., 1], -.6, .0), P[..., 2]], -1)
    s = np.sign((n * c).sum(-1, keepdims=True))
    return t, b, n * s


def aft_and_common(cv, side, half, S, arc, th, P, R):
    x, y = P[..., 0], P[..., 1]
    ax = np.abs(x)
    left, flip = side < 0, side > 0
    keel = step(-1.6, -2.0, y)
    # yellow centreline for the receiver
    sd = np.maximum.reduce([ax - .085, 6.3 - S, S - 26.2, y + 1.2])
    cv.paint(cv.fill(sd) * (1 - .22 * step(.1, .6, noise(S, ax, .22, 41, 3))), rgb(214, 170, 44), .5)
    if half == 0:
        return
    panes = ((21.6, .55, .5, .34), (23.6, .9, .44, .44), (25.4, .25, .6, .42), (28.9, .75, .5, .36), (33.2, .35, .5, .34), (35.0, .6, .42, .5), (36.9, .5, .5, .4),
             (24.0, -1.15, .7, .34), (26.3, -.9, .46, .46), (31.4, -.35, .7, .5), (33.6, -.1, .42, .34))
    for k in panes:
        panel(cv, S, y, *k)
    if left:
        for s0 in (26.75, 27.32):                                            # cabin pressure outflow valves
            d = np.hypot(S - s0, y + .12)
            cv.paint(cv.fill(d - .20), rgb(146, 122, 82), .38, .35)
            cv.shade(1 - .5 * cv.fill(d - .13)); cv.seam(d - .20, .016, .003, .45)
            cv.h -= .004 * cv.fill(d - .13)
        m = step(0, .3, S - 27.5) * np.exp(-np.clip(S - 27.5, 0, None) / 1.6) * np.exp(-((y + .16) / .16) ** 2)
        cv.shade(1 - .22 * m)
    else:
        door(cv, box_sd(S, y, 26.05, 26.72, -.55, .80, .12), .045)
    # Turkish Air Force roundel
    d = np.hypot(S - 30.15, y - .42)
    cv.paint(cv.fill(d - .455), WHITE, .42)
    cv.paint(cv.fill(d - .440), rgb(190, 33, 38), .42); cv.paint(cv.fill(d - .293), rgb(232, 232, 228), .42); cv.paint(cv.fill(d - .147), rgb(190, 33, 38), .42)
    # scuffing where the stabiliser moves
    sd = box_sd(S, y, 33.4, 39.0, .20, 1.46, .3)
    cv.paint(cv.fill(sd) * .35, GREY * .93, .5)
    cv.seam(np.where(S > 33.2, sd, 9), .012, .002, .30)
    letter(cv, 'BASMAYINIZ', S, y, 34.4 if left else 35.0, 1.52, .045, INK, font=FONT_N, flip=flip, down=False, alpha=.8)
    # ---- boom operator's pod: aft window in its frame and the two side lights
    if True:
        frame = poly_sd(S, ax, [(29.86, -.6), (29.86, .46), (30.02, .60), (30.95, .60), (31.16, .40), (31.16, -.6)])
        frame = np.where(y < -.9, frame, 9)
        glass = poly_sd(S, ax, [(29.98, -.5), (29.98, .40), (30.08, .49), (30.84, .49), (31.00, .33), (31.00, -.5)])
        glass = np.where(y < -.9, glass, 9)
        cv.paint(cv.fill(frame), rgb(88, 92, 94), .5)
        cv.seam(frame, .014, .003, .45)
        cv.rivets(frame + .03, S * 1.0 + ax, .05, .005, .25)
        cv.paint(cv.fill(glass), rgb(15, 19, 22), .05)
        cv.h -= .012 * np.clip(-glass / .03, 0, 1)
        cv.seam(glass, .012, .002, .5)
        for S0, x0, a, b in ((29.05, .80, .22, .12),):
            sd = np.where(y < -.9, box_sd(S, ax, S0 - a, S0 + a, x0 - b, x0 + b, .09), 9)
            cv.paint(cv.fill(sd - .035), rgb(92, 96, 98), .5); cv.paint(cv.fill(sd), rgb(16, 20, 23), .06)
            cv.seam(sd, .014, .003, .5)
        # fairing of the boom fork
        fork = np.where(y < -.4, poly_sd(S, ax, [(31.9, -.5), (31.9, .30), (32.6, .42), (33.6, .30), (34.4, .16), (34.4, -.5)]), 9)
        cv.seam(fork, .012, .002, .35)
        cv.shade(1 - .12 * cv.fill(fork))


# ------------------------------------------------------------------ boom sheet: u round the tube from the top, v along it
def boom(ao):
    cv = Canvas(T.BOOM, GREY * 1.01, .44)
    a, z = cv.u / T.BOOM_CIRC, cv.v - .2
    n1, n2 = noise(cv.u, z, .5, 51, 3), noise(cv.u, z, .05, 52, 2)
    cv.shade(1 + .035 * n1 + .015 * n2 - .05 * step(.1, .7, noise(cv.u, z, .06, 53, 3, aspect=12)))
    for s in (.42, 1.9, 3.3, 4.85, 5.66, 6.32, 7.02, 7.86, 8.36):
        cv.seam(z - s, .010, .003, .5); cv.rivets(z - s - .02, cv.u, .04, .005, .3); cv.rivets(z - s + .02, cv.u, .04, .005, .3)
    for s in (.25, .5, .75):
        d = (a - s) * T.BOOM_CIRC
        cv.seam(d, .007, .002, .35)
        cv.rivets(np.where(z > 5.5, d - .018, 9), z, .045, .005, .22)
    for s in (5.60, 7.05):                                                    # ground support lines and their note
        cv.paint(cv.line(z - s - .10, .012) * ((cv.u / .06) % 1 < .6), INK)
        for c in (.24, .74):
            x = (cv.u / T.BOOM_CIRC - c) * T.BOOM_CIRC
            for i, t in enumerate(('DİKKAT', 'YERDE BUMU SİYAH', 'ÇİZGİLER ARASINDAN', 'DESTEKLEYİNİZ')):
                letter(cv, t, z, x, s - .33, -.08 + i * .042, .026, INK, font=FONT_N, down=True, alpha=.85)
    for c, w in ((.36, .18), (.64, .18)):
        panel(cv, cv.u, z, c * T.BOOM_CIRC, 6.65, w, .30)
        panel(cv, cv.u, z, c * T.BOOM_CIRC, 2.6, w * .7, .24)
    m = step(.35, 0, np.abs(z - K.RUDD_Z)) * np.exp(-((np.minimum(np.abs(a - .16), np.abs(a - .84)) * T.BOOM_CIRC) / .13) ** 2)
    cv.shade(1 - .35 * m)
    cv.shade(1 - .16 * step(8.1, 8.6, z))                                    # soot and fuel by the mouth
    cv.paint(cv.line(z - 8.56, .05) * .0, INK)
    cv.ao = ao
    cv.shade(.55 + .45 * ao)
    return cv


# Coloured bands of the telescoping tube, metres from the fixed tube's mouth when each one is in the middle of the
# mouth: matches the fore and aft director lights (28..47 ft; green in the middle).
BANDS = [(0, 1.8, 'red'), (1.8, 2.55, 'yellow'), (2.55, 4.55, 'green'), (4.55, 5.2, 'yellow'), (5.2, 6.4, 'red')]
BAND_C = {'red': rgb(196, 44, 32), 'yellow': rgb(222, 178, 38), 'green': rgb(42, 128, 66)}


def inner():
    """v = 0 is the tube's inner end; the nozzle starts at v = 6.35. Extension e shows v = 6.35 - (e - .92) at the mouth."""
    cv = Canvas(T.INNER, rgb(74, 77, 78), .30, .35)
    a, v = cv.u / T.INNER_CIRC, cv.v
    e = 6.35 + (.10 + 1.02) - v                                              # extension at which this ring leaves the mouth
    c = np.zeros(cv.c.shape, F)
    for lo, hi, k in BANDS:
        cv.paint(np.where((e >= lo) & (e < hi), 1, 0), BAND_C[k], .38, .0)
    base = cv.fill(-(e - 1.12))
    dark = np.clip((1.12 - e) * cv.d, 0, 1)
    cv.paint(dark, rgb(66, 69, 71), .33, .3)
    # chevrons point the way the receiver has to move
    for lo, hi, k in BANDS:
        if k != 'red':
            continue
        s = 1 if lo < 1 else -1
        z = (e - (lo + hi) / 2) * s + .055 * np.abs(((a * 4) % 1) - .5) * 2
        m = ((z / .16) % 1 < .38) & (np.abs(e - (lo + hi) / 2) < .34)
        cv.paint(m.astype(F), BAND_C['yellow'], .38)
    for lo, hi, k in BANDS[1:]:
        cv.paint(cv.line(e - lo, .035), rgb(232, 230, 220), .4)
    for t in (.12, .38, .62, .88):                                           # guide rails and their wear
        d = (a - t) * T.INNER_CIRC
        cv.paint(cv.line(d, .012) * .8, rgb(128, 130, 128), .22, .8)
        cv.h -= .001 * cv.line(d, .016)
    n = noise(cv.u, v, .035, 61, 3, aspect=14)
    cv.shade(1 + .10 * n - .16 * step(.25, .8, noise(cv.u, v, .16, 62, 3)))
    cv.rough += .10 * n
    return cv


def ruddevator(upper):
    cv = Canvas(T.RUDD['up' if upper else 'low'], rgb(27, 28, 30), .42)
    c, s = cv.u - .05, cv.v + .2
    cv.shade(1 + .12 * noise(c, s, .3, 71, 3) + .06 * noise(c, s, .03, 72, 2))
    cv.paint(step(.05, .0, c - .02) * .55, rgb(98, 98, 96), .4, .3)           # worn leading edge
    for k in (.56, 1.62):
        cv.seam(s - k, .006, .0012, .3); cv.rivets(s - k - .02, c, .05, .004, .2)
    # TUAF reads along the span, from both sides
    x0, x1, yb = (.72, 1.50, .30)
    if upper:
        letter(cv, 'TUAF', s, c, 1.52, .23, .30, rgb(222, 222, 216), .62, font=FONT, flip=True, down=False, rough=.45)
    else:
        letter(cv, 'TUAF', s, c, .62, .53, .30, rgb(222, 222, 216), 1.52, font=FONT, down=True, rough=.45)
    return cv


# flat colours for the small parts: colour, roughness, metal
SW = dict(paint=((151, 158, 162), .46, 0), dark=((38, 39, 40), .6, .2), white=((204, 206, 202), .42, 0), gloss=((196, 199, 198), .32, 0),
          steel=((138, 140, 140), .34, .9), chrome=((205, 207, 208), .16, 1), black=((20, 20, 21), .55, 0), rubber=((28, 28, 29), .86, 0),
          zinc=((150, 158, 66), .55, 0), red=((168, 40, 32), .45, 0), yellow=((214, 170, 44), .45, 0), bronze=((126, 100, 78), .42, .75),
          bare=((168, 170, 170), .28, .9), hose=((34, 35, 36), .6, 0), lens_red=((168, 22, 16), .12, 0), lens_green=((18, 132, 74), .12, 0),
          lens_clear=((198, 204, 206), .10, .2), glass=((16, 20, 23), .05, 0), well=((112, 118, 82), .7, 0), hot=((158, 140, 118), .40, .7),
          fan=((92, 95, 99), .30, .85), cable=((40, 41, 42), .5, .3), brass=((160, 132, 78), .35, .8), orange=((205, 92, 30), .5, 0))


def swatches(sheet, base, orm, nrm):
    for name, (c, r, m) in SW.items():
        x, y, w = T.swatch_px(sheet, name)
        g = np.random.default_rng(len(name)).normal(0, 1, (w, w)).astype(F)
        g = ndi.gaussian_filter(g, 2) * 2
        base[y:y + w, x:x + w] = np.clip(np.array(c, F) * (1 + .03 * g[..., None]), 0, 255)
        orm[y:y + w, x:x + w] = np.stack([np.full((w, w), 255), np.full((w, w), r * 255), np.full((w, w), m * 255)], -1)


def sheets():
    """Empty base, orm, normal sheets with sensible defaults."""
    b = np.empty((T.N, T.N, 3), 'u1'); b[:] = 140
    o = np.empty_like(b); o[:] = (255, 128, 0)
    n = np.empty_like(b); n[:] = (128, 128, 255)
    return b, o, n


def _job(j):
    fn, args = j
    cv = fn(*args)
    return (cv.r.x, cv.r.y, cv.r.w, cv.r.h), finish(cv)


def run(sheet, jobs):
    """Paint the regions in parallel processes and lay them into the sheet."""
    from multiprocessing import Pool
    with Pool(min(len(jobs), 8)) as p:
        for (x, y, w, h), layers in p.imap_unordered(_job, jobs):
            for dst, a in zip(sheet, layers):
                dst[y:y + h, x:x + w] = a


def load_ao(path, n=T.N):
    im = Image.open(path).convert('L')
    a = np.asarray(im, F) / 255
    a = ndi.gaussian_filter(a, .8)
    return np.asarray(Image.fromarray((a * 255).astype('u1')).resize((n, n), Image.BICUBIC), F) / 255


def crop(a, r):
    return a[r.y:r.y + r.h, r.x:r.x + r.w]


def save(sheet, out, k):
    base, orm, nrm = sheet
    Image.fromarray(base).save(f'{out}/{k}_base.png', compress_level=1)
    Image.fromarray(orm).resize((T.N // 2, T.N // 2), Image.BOX).save(f'{out}/{k}_orm.png', compress_level=1)
    n = np.asarray(Image.fromarray(nrm).resize((T.N // 2, T.N // 2), Image.BOX), F) / 127.5 - 1
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    Image.fromarray(((n * .5 + .5) * 255 + .5).astype('u1')).save(f'{out}/{k}_nrm.png', compress_level=1)


if __name__ == '__main__':
    out = sys.argv[1]
    ao = load_ao(f'{out}/ao_a.png')
    sheet = sheets()
    run(sheet, [(body, (side, half, crop(ao, r))) for (side, half), r in T.BODY.items()]
        + [(boom, (crop(ao, T.BOOM),)), (inner, ()), (ruddevator, (True,)), (ruddevator, (False,))])
    swatches('a', *sheet)
    save(sheet, out, 'a')
