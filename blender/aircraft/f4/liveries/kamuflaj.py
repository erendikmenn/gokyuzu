"""67-0273 of 111. Filo as an F-4E in the 1970s and 80s: tan and two greens over light grey, "1-273" on the intake.

Reference (Wikimedia Commons): McDonnell Douglas F-4E Phantom II, Turkey - Air Force JP6757861.jpg (left side). Its outlines
are given below in pixels of that photograph and turned into metres with the formation strips, the turbine line and the fin
as scale. Colours: FS 30219, 34102, 34079, 36622, faded as in the picture. The right side and the upper side of the wings
are not in the photograph: an estimate in the manner of the same scheme. The boxes of the 2020 upgrade are hidden.
"""
import numpy as np
from PIL import Image, ImageDraw

import markings as M

META = {'name': 'Kamuflaj', 'swatch': ['#a27d5c', '#434a38'], 'hide': ['parts_2020', 'chaff', 'pod']}
TAN, MED, DARK, GREY = '#9f7a5b', '#5b634f', '#3f4537', '#b4b4ac'
WEAR = 1.35


def side(pts):
    return M.smooth([(1.36 + (x - 126) / 61.9, 1.62 + (433 - y) / 61.9 + .020 * (1.36 + (x - 126) / 61.9)) for x, y in pts])


def tail(pts):
    return M.smooth([(13.99 + (x - 868) / 64.9, 3.28 + (367 - y) / 60.4 - .00065 * (1145 - x)) for x, y in pts])


def paint(T):
    s, y, z, ay = T.s, T.y, T.z, T.ay
    col = np.tile(M.rgb(DARK), (T.M, 1)).astype(np.float32)
    up = T.fus & T.skin
    # the two sides meet on the back in a wandering line, not on the centre line
    turn = np.interp(s, [1.3, 3.4, 5.2, 7.5, 16], [.0, .10, .12, .34, .10]) * np.sin(s * 1.75 + .4) + np.interp(s, [5, 7.5, 14, 16], [0, .12, .12, 0]) * np.sin(s * 4.3)
    L, R = up & (y <= turn), up & (y > turn)

    def put(c, pts, m, u=s, v=z):
        T.put(col, c, M.area(T, pts, u, v, .012) * m)
    put(MED, side([(110, 395), (150, 397), (185, 397), (203, 408), (214, 422), (206, 434), (200, 470), (110, 470)]), L)
    put(MED, side([(850, 405), (868, 386), (890, 362), (893, 335), (960, 335), (985, 372), (1002, 380), (1010, 430), (850, 440)]), L)
    put(TAN, side([(400, 372), (404, 354), (440, 335), (500, 322), (517, 343), (526, 356), (529, 369), (560, 371), (592, 378), (613, 390), (621, 404), (628, 418), (641, 430), (690, 437), (690, 452),
                   (470, 446), (474, 437), (500, 432), (515, 424), (524, 408), (530, 393), (520, 380), (502, 372), (450, 373)]), L)
    put(TAN, side([(708, 440), (724, 419), (733, 404), (739, 398), (745, 401), (745, 415), (757, 425), (764, 440)]), L)
    put(TAN, side([(942, 349), (975, 361), (999, 376), (1000, 387), (1085, 387), (1100, 340), (942, 330)]), L)
    # right side: estimate
    put(MED, M.smooth([(1.0, 2.9), (3.1, 2.9), (3.6, 2.2), (3.1, 1.7), (3.4, 1.2), (1.0, 1.0)]), R)
    put(TAN, M.smooth([(3.7, 3.1), (5.6, 3.4), (6.6, 3.5), (6.9, 2.9), (6.1, 2.4), (5.5, 1.9), (5.7, 1.3), (4.6, 1.2), (4.5, 1.9), (4.0, 2.4)]), R)
    put(MED, M.smooth([(7.6, 3.6), (9.6, 3.6), (9.9, 3.0), (9.2, 2.4), (9.5, 1.5), (7.9, 1.5), (8.3, 2.3), (7.8, 2.9)]), R)
    put(TAN, M.smooth([(10.7, 1.5), (11.0, 2.2), (11.4, 2.8), (12.3, 3.1), (12.6, 3.6), (14.6, 3.6), (14.4, 3.0), (13.6, 2.6), (13.0, 1.9), (13.1, 1.4)]), R)
    # fin
    fl, fr = T.fin & T.skin & (np.where(np.abs(T.ny) > .25, T.ny, y) <= 0), T.fin & T.skin & (np.where(np.abs(T.ny) > .25, T.ny, y) > 0)
    put(MED, tail([(1035, 280), (1080, 279), (1160, 279), (1175, 240), (1030, 240)]), fl | fr)
    tan = [(938, 372), (936, 352), (950, 338), (965, 331), (978, 319), (990, 314), (1006, 310), (1025, 302), (1045, 295), (1059, 297), (1068, 306), (1076, 315), (1090, 318), (1110, 313), (1130, 308), (1146, 313),
           (1150, 321), (1135, 324), (1116, 330), (1104, 345), (1093, 366), (1090, 376)]
    put(TAN, tail(tan), fl)
    put(TAN, tail([(900, 372), (905, 345), (935, 327), (965, 330), (990, 345), (1010, 340), (1030, 318), (1060, 305), (1095, 300), (1120, 306), (1160, 300), (1160, 335), (1120, 340), (1085, 352), (1070, 376)]), fr)
    # wings and stabilators from above: estimate
    w = T.wing & T.skin & (T.nz > 0)
    for c, pts in ((TAN, [(7.0, -.9), (7.8, -1.6), (8.8, -2.6), (9.7, -3.0), (10.7, -2.6), (10.4, -1.9), (10.7, -1.3), (10.0, -.8)]),
                   (MED, [(9.6, -3.3), (10.7, -3.6), (12.1, -3.1), (13.6, -3.5), (13.5, -4.5), (12.0, -4.9), (10.5, -4.4)]),
                   (TAN, [(11.0, -6.2), (11.5, -5.3), (12.5, -5.0), (13.8, -5.3), (13.8, -6.3)]),
                   (MED, [(7.0, .9), (9.0, .9), (9.8, 1.6), (9.0, 2.5), (8.0, 2.0)]),
                   (TAN, [(9.2, 2.6), (10.2, 2.0), (11.5, 1.6), (13.6, 1.9), (13.6, 3.2), (11.7, 3.6), (10.5, 3.9), (9.5, 3.5)]),
                   (MED, [(11.0, 5.3), (12.0, 4.8), (13.8, 5.0), (13.8, 6.3), (11.0, 6.3)])):
        put(c, M.smooth(pts), w, s, y)
    st = T.stab & T.skin & (T.nz > 0)
    put(TAN, M.smooth([(16.6, -2.9), (17.0, -2.25), (18.0, -2.1), (18.9, -2.2), (18.9, -3.0)]), st, s, y)
    put(MED, M.smooth([(16.0, 1.2), (17.0, 1.7), (18.9, 1.5), (18.9, 2.3), (17.2, 2.4), (16.0, 2.0)]), st, s, y)
    # light grey below
    edge = np.interp(s, [0, 1.4, 5.0, 5.4, 7.2, 7.7, 13, 14.5, 18], [1.36, 1.37, 1.44, 1.42, 1.42, 1.62, 1.66, 1.9, 2.6])
    below = up * T.s01(.012, -.012, z - edge) + (T.wing | T.stab) * T.skin * (T.nz <= 0) + (T.on('gun_fairing') | T.on('gear_door')) * T.paint
    T.put(col, GREY, np.clip(below, 0, 1))
    T.put(col, '#1b1c20', T.on('fuselage', 'pitot') * T.skin * T.s01(1.365, 1.355, s) + T.on('gun_fairing') * T.skin * (s < 1.62))
    k = T.tank
    T.put(col, '#454b42', k.astype(np.float32))
    T.put(col, GREY, k * T.s01(-.10, -.16, T.nz))
    T.put(col, GREY, M.pylons(T).astype(np.float32))
    # marks
    fus, fin = T.fus & T.paint, T.fin & T.paint
    red, yellow = '#c4242c', '#e2b21c'
    for x, h in ((4.25, 2.47), (5.90, 2.82)):
        im = M.danger()
        a = np.asarray(im).copy()
        a[..., :3] = [int(v * 255) for v in M.rgb(red)]
        T.stamp(col, Image.fromarray(a), 'side', (x, h), .33, 0, fus)
    r = Image.new('RGBA', (520, 120), (0, 0, 0, 0))
    d = ImageDraw.Draw(r)
    c = tuple(int(v * 255) for v in M.rgb(yellow)) + (255,)
    d.polygon([(4, 60), (80, 6), (80, 28), (516, 28), (516, 92), (80, 92), (80, 114)], fill=c)
    f = M.ImageFont.truetype(M.ARIAL_B, 56)
    T.stamp(col, r.transpose(Image.FLIP_LEFT_RIGHT), 'side', (4.55, 1.93), .52, 1, fus)
    T.stamp(col, r, 'side', (4.55, 1.93), .52, -1, fus)
    for sd in (-1, 1):
        M.write(T, col, 'RESCUE', 'side', (4.58, 1.93), .045, '#1b1b1b', font=M.ARIAL_B, side=sd, mask=fus)
        T.stamp(col, M.block('1-273'), 'side', (7.02, 2.24), 1.42, sd, fus)
        M.write(T, col, '67-273', 'side', (16.92, 3.62), .15, '#16171a', font=M.DIN, side=sd, mask=fin, stretch=1.15)
    im = M.flag()
    T.stamp(col, im, 'side', (17.30, 4.17), .36, -1, fin)
    T.stamp(col, im.transpose(Image.FLIP_LEFT_RIGHT), 'side', (17.30, 4.17), .36, 1, fin)
    M.engine_line(T, col, red)
    M.wings(T, col, red, walk=False)
    M.flaps(T, col)
    M.door_number(T, col, '273', '#1b1b1b')
    return col
