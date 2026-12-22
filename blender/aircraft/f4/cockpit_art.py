"""Faces of the front cockpit (cockpit_layout.py) as one image: assets/aircraft/f4/_art/cockpit.png, the top of the cockpit's
atlas. Drawn here from the layout tables; nothing is copied from a photograph. Run in the project venv before build.py --cockpit:

    .venv/bin/python blender/aircraft/f4/cockpit_art.py"""
import math
import os
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import cockpit_layout as L

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'assets', 'aircraft', 'f4', '_art', 'cockpit.png')
SS = 2                                                            # drawn at twice the size, then reduced
GREY, DECK, BLACK, CASE, SILL, WALL = (120, 126, 131), (52, 55, 58), (27, 28, 30), (34, 36, 38), (78, 85, 90), (92, 98, 103)
INK, DULL, AMBER, RED, GREEN, YELLOW = (226, 226, 216), (165, 168, 166), (214, 150, 48), (168, 36, 30), (70, 150, 84), (214, 178, 44)
FACES = ('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', '/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf', 'DejaVuSansCondensed-Bold.ttf')


@lru_cache(maxsize=80)
def font(px, face=0):
    for f in FACES[face:]:
        try:
            return ImageFont.truetype(f, px)
        except OSError:
            pass
    return ImageFont.load_default(size=px)


class Sheet:
    """Drawing surface of one plate in its own metres (x right, y up, zero in the middle)."""

    def __init__(self, plate, base, seed=1, grain=3.0):
        self.p = plate
        self.k = plate.px * SS
        w, h = plate.size()
        self.size = (w * SS, h * SS)
        rng = np.random.default_rng(seed)
        n = rng.normal(0, grain, (h, w, 1)).repeat(SS, 0).repeat(SS, 1)
        cloud = np.asarray(Image.fromarray(np.uint8(rng.uniform(90, 166, (6, 6)))).resize(self.size, Image.BICUBIC), float)[..., None] / 128
        self.im = Image.fromarray(np.uint8(np.clip(np.array(base, float) * (.93 + .07 * cloud) + n, 0, 255)))
        self.d = ImageDraw.Draw(self.im)

    def xy(self, x, y):
        return self.size[0] / 2 + x * self.k, self.size[1] / 2 - y * self.k

    def box(self, x0, y0, x1, y1, fill=None, line=None, w=.0006, r=0.0):
        a, b = self.xy(min(x0, x1), max(y0, y1)), self.xy(max(x0, x1), min(y0, y1))
        self.d.rounded_rectangle((*a, *b), radius=r * self.k, fill=fill, outline=line, width=max(1, round(w * self.k)) if line else 0)

    def disc(self, x, y, r, fill=None, line=None, w=.0006):
        a, b = self.xy(x - r, y + r), self.xy(x + r, y - r)
        self.d.ellipse((*a, *b), fill=fill, outline=line, width=max(1, round(w * self.k)) if line else 0)

    def line(self, pts, fill, w=.0008):
        self.d.line([self.xy(*p) for p in pts], fill=fill, width=max(1, round(w * self.k)), joint='curve')

    def poly(self, pts, fill):
        self.d.polygon([self.xy(*p) for p in pts], fill=fill)

    def text(self, x, y, s, h=.0034, fill=INK, anchor='mm', face=0):
        if s:
            self.d.text(self.xy(x, y), s, font=font(max(8, round(h * self.k * 1.28)), face), fill=fill, anchor=anchor)

    def screw(self, x, y, r=.0026):
        self.disc(x, y, r * 1.18, (22, 23, 24))
        self.disc(x, y, r, (118, 120, 120))
        a = (x * 7919 + y * 104729) % math.pi
        c, s = math.cos(a) * r * .8, math.sin(a) * r * .8
        self.line([(x - c, y - s), (x + c, y + s)], (40, 41, 42), .0007)

    def quarter(self, x, y, r=.0036):
        """Quarter-turn fastener of the console panels."""
        self.disc(x, y, r, (24, 25, 26))
        self.disc(x, y, r * .78, (96, 99, 100))
        self.line([(x - r * .6, y), (x + r * .6, y)], (25, 25, 26), .0009)

    def hazard(self, x0, y0, x1, y1, a=YELLOW, b=(24, 24, 24), step=.005):
        self.box(x0, y0, x1, y1, a)
        m = Image.new('L', self.size, 0)
        q, p = self.xy(x0, y1), self.xy(x1, y0)
        ImageDraw.Draw(m).rectangle((*q, *p), fill=255)
        s = Image.new('L', self.size, 0)
        ds, k = ImageDraw.Draw(s), step * self.k
        for i in range(-60, 120):
            u = q[0] + i * 2 * k
            ds.polygon([(u, p[1]), (u + k, p[1]), (u + k + (p[1] - q[1]), q[1]), (u + (p[1] - q[1]), q[1])], fill=255)
        self.im.paste(Image.new('RGB', self.size, b), mask=Image.fromarray(np.minimum(np.asarray(m), np.asarray(s))))
        self.d = ImageDraw.Draw(self.im)

    def scuff(self, seed, n=60, tone=26):
        """Paint worn to a lighter grey along edges and round the controls."""
        rng = np.random.default_rng(seed)
        o = Image.new('L', self.size, 0)
        d = ImageDraw.Draw(o)
        for _ in range(n):
            x, y, a, q = rng.uniform(0, self.size[0]), rng.uniform(0, self.size[1]), rng.uniform(0, math.pi), rng.uniform(4, 40)
            d.line((x, y, x + q * math.cos(a), y + q * math.sin(a)), fill=int(rng.uniform(20, 90)), width=int(rng.integers(1, 3)))
        self.im = Image.composite(Image.fromarray(np.uint8(np.clip(np.asarray(self.im, int) + tone, 0, 255))), self.im, o)
        self.d = ImageDraw.Draw(self.im)

    def done(self):
        return self.im.resize(self.p.size(), Image.LANCZOS)


# what is printed under and beside a control; the control itself is geometry (cockpit.py)
def control(S, kind, x, y, label, ground=DECK):
    if kind == 'gauge':
        gauge(S, x, y, .021, label, 35)
        return
    if kind == 'valve':
        S.disc(x, y, .028, (70, 73, 75), (30, 31, 32), .001)
        S.text(x, y + .036, label, .003)
        return
    if kind == 'window':
        S.box(x - .030, y - .0085, x + .030, y + .0085, (10, 11, 10), (90, 93, 94), .0008, .0015)
        S.text(x, y, label, .0088, (226, 92, 30))
        return
    if kind == 'cb':
        S.disc(x, y, .0052, (70, 72, 74))
        return
    if kind == 'rotary':
        for i in range(7):
            a = math.radians(-120 + 40 * i)
            c, s = math.sin(a), math.cos(a)
            S.line([(x + .0165 * c, y + .0165 * s), (x + .0195 * c, y + .0195 * s)], INK, .0008)
        S.text(x, y + .0245, label, .0032)
        return
    if kind == 'knob':
        for i in range(9):
            a = math.radians(-140 + 35 * i)
            c, s = math.sin(a), math.cos(a)
            S.line([(x + .0112 * c, y + .0112 * s), (x + .0132 * c, y + .0132 * s)], INK, .0006)
        S.text(x, y + .0172, label, .0029)
        return
    if kind == 'toggle':
        S.disc(x, y, .0068, tuple(int(v * .8) for v in ground))
        S.text(x, y + .0125, label, .0029)
        S.text(x, y - .0118, 'OFF', .0024, DULL)
        return
    if kind == 'guard':
        S.hazard(x - .012, y - .014, x + .012, y + .014, YELLOW if 'ARM' in label or 'JETT' in label else (150, 30, 26))
        S.text(x, y + .0185, label, .0030)
        return
    if kind == 'lamp':
        S.disc(x, y, .0060, (30, 31, 32))
        S.text(x, y - .0098, label, .0026)
        return
    if kind == 'button':
        S.box(x - .0075, y - .0075, x + .0075, y + .0075, (30, 31, 33), r=.001)
        S.text(x, y + .0115, label, .0028)


def gauge(S, x, y, r, title, angle):
    """Small pressure gauge with a printed needle: its reading does not change in flight."""
    S.disc(x, y, r * 1.16, CASE, (70, 72, 74), .0006)
    S.disc(x, y, r, (12, 13, 14))
    for i in range(11):
        a = math.radians(-135 + 27 * i)
        c, s = math.sin(a), math.cos(a)
        S.line([(x + r * (.74 if i % 5 == 0 else .82) * c, y + r * (.74 if i % 5 == 0 else .82) * s), (x + r * .94 * c, y + r * .94 * s)], INK, r * .045)
    S.text(x, y - r * .48, title, r * .26)
    a = math.radians(angle)
    c, s = math.sin(a), math.cos(a)
    S.poly([(x - .22 * r * c + .07 * r * s, y - .22 * r * s - .07 * r * c), (x + .86 * r * c, y + .86 * r * s), (x - .22 * r * c - .07 * r * s, y - .22 * r * s + .07 * r * c)], INK)
    S.disc(x, y, r * .12, (90, 92, 92))


def case(S, x, y, r, square=True, k=1.0):
    """Mounting flange of a round instrument."""
    h = r * 1.20
    if square:
        S.box(x - h - .001, y - h - .001, x + h + .001, y + h + .001, (60, 63, 66), r=.006)
        S.box(x - h, y - h, x + h, y + h, CASE, (18, 19, 20), .0006, .005)
        for a in (-1, 1):
            for b in (-1, 1):
                S.screw(x + a * h * .86, y + b * h * .86, .0024)
    else:
        S.disc(x, y, h + .001, (60, 63, 66))
        S.disc(x, y, h, CASE, (18, 19, 20))


def main_panel(p):
    S = Sheet(p, GREY, 11)
    P = L.OUTLINE
    for i, a in enumerate(P):                                     # fasteners round the edge
        b = P[(i + 1) % len(P)]
        n = max(1, round(math.dist(a, b) / .09))
        for j in range(n):
            t = (j + .5) / n
            x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            S.quarter(x * (1 - .011 / max(abs(x), .1)), y * (1 - .011 / max(abs(y), .1)), .0034)
    for x0, y0, x1, y1 in ((-.330, -.196, -.160, .010), (.178, -.196, .307, .068), (-.074, -.172, .074, .110), (.090, .072, .285, .160)):
        S.box(x0, y0, x1, y1, None, (62, 66, 69), .0009, .004)    # joints of the sub-plates
    for k, (x, y, r) in L.DIALS['main'].items():
        case(S, x, y, r, not k.startswith(('flow', 'rpm', 'egt', 'nozzle')))
    case(S, L.RWR[0], L.RWR[1], L.RWR[2])
    for x, s in ((.209, 'L'), (.275, 'R')):
        S.text(x, .0755 - .006, s, .0042)
    S.box(.196, .163, .280, .184, (24, 25, 26), (74, 77, 80), .0008, .002)
    for i, s in enumerate(('FIRE', 'OVHT', 'FIRE', 'OVHT')):
        S.box(.199 + i * .0198, .166, .2168 + i * .0198, .181, (96, 24, 20), r=.001)
        S.text(.2079 + i * .0198, .1735, s, .0036, (232, 190, 176))
    S.box(.112, .163, .162, .184, (24, 25, 26), (74, 77, 80), .0008, .002)
    S.box(.115, .166, .159, .181, (128, 84, 22), r=.001)
    S.text(.137, .1735, 'MASTER CAUTION', .0036, (252, 226, 170))
    for s, x in L.LAMPS:
        S.box(x - .0125, -.0125, x + .0125, .0045, (24, 25, 26), r=.0015)
        S.text(x, -.019, s, .0030)
    S.box(-.300, -.055, -.216, -.030, (24, 25, 26), (74, 77, 80), .0008, .002)
    S.text(-.258, -.0425, 'CH 07', .0125, (226, 92, 30))
    for k, x, y, s in L.MAIN:
        control(S, k, x, y, s, GREY)
    S.hazard(-.196, -.072, -.160, -.027)
    S.text(-.178, -.078, 'MASTER ARM', .0034)
    S.text(0, -.200, 'F-4E 2020', .0040, DULL)
    S.scuff(5, 160, 20)
    return S.done()


def mfd(p):
    S = Sheet(p, (38, 40, 42), 12, 2)
    h = L.MFD[2] / 2
    S.box(-h - .004, -h - .004, h + .004, h + .004, (12, 13, 14), (72, 75, 78), .0008, .003)
    for x, y in L.MFD_KEYS:
        S.box(x - .0072, y - .0050, x + .0072, y + .0050, (78, 81, 84), (16, 17, 18), .0006, .001)
    for x, y, s in ((-.069, .081, 'BRT'), (.069, .081, 'CON'), (-.069, -.081, 'SYM'), (.069, -.081, 'PWR')):
        S.disc(x, y, .0068, (20, 21, 22))
        S.text(x, y - .0098 if y > 0 else y + .0098, s, .0028)
    for a in (-1, 1):
        for b in (-1, 1):
            S.screw(a * .0785, b * .066, .0022)
    return S.done()


def ufc(p):
    S = Sheet(p, (44, 46, 49), 13, 2)
    S.box(-.080, -.051, .080, .051, None, (84, 88, 91), .0008, .003)
    for (x, y), s in zip(L.UFC_ROUND, ('COM', 'NAV', 'ILS', 'IFF', 'A/P', 'HUD')):
        S.disc(x, y, .0098, (18, 19, 20))
        S.disc(x, y, .0082, (206, 204, 192))
        S.text(x, y, s, .0036, (28, 28, 28))
    for (x, y), s in zip(L.UFC_KEYS, ('1', '2 N', '3', 'CLR', 'A/A', '4 W', '5', '6 E', 'ENT', 'A/G', '7', '8 S', '9', '0', 'NAV')):
        S.box(x - .0118, y - .0084, x + .0118, y + .0084, (18, 19, 20), r=.001)
        S.box(x - .0102, y - .0070, x + .0102, y + .0070, (208, 206, 194), r=.001)
        S.text(x, y, s, .0052, (26, 26, 26))
    for x in (-.060, -.030, .0, .030, .060):
        S.disc(x, -.0455, .0042, (20, 21, 22))
    return S.done()


def slot(p):
    S = Sheet(p, BLACK, 14, 1.5)
    S.box(-.083, -.030, .083, .030, None, (58, 60, 62), .0008, .003)
    for i in range(4):
        y = .018 - i * .012
        S.box(-.060, y - .0026, .060, y + .0026, (6, 6, 7), (48, 50, 52), .0006, .002)
    for x in (-.074, .074):
        for y in (-.022, .022):
            S.screw(x, y)
    return S.done()


def sub_l(p):
    S = Sheet(p, GREY, 15)
    S.box(-.078, -.095, .078, .095, None, (62, 66, 69), .0009, .004)
    S.text(-.012, .089, 'LANDING GEAR', .0036)
    for *_, x, y, r, s, a in [g for g in L.GAUGES if g[0] == 'sub_L']:
        gauge(S, x, y, r, s, a)
    for k, x, y, s in L.SUB_L:
        control(S, k, x, y, s, GREY)
    S.hazard(.040, -.090, .074, -.012)
    S.text(.057, -.004, 'EMER BRAKE', .0034)
    S.text(-.02, -.086, 'BRAKE PRESS 1000 PSI', .0030, DULL)
    for x in (-.072, .072):
        for y in (-.089, .089):
            S.quarter(x, y)
    S.scuff(6, 50, 20)
    return S.done()


def sub_r(p):
    S = Sheet(p, GREY, 16)
    S.box(-.078, -.095, .078, .080, (26, 27, 28), (70, 73, 76), .0009, .003)
    S.text(-.004, .088, 'WARNING LIGHTS', .0036)
    for i, row in enumerate(L.WARN):
        for j, s in enumerate(row):
            x, y = L.warn_xy(i, j)
            c = (74, 22, 19) if i == 0 else (64, 50, 22) if (i + j) % 5 else (28, 56, 34)
            S.box(x - .0168, y - .0060, x + .0168, y + .0060, c, (10, 10, 11), .0005, .001)
            S.text(x, y, s, .0042, (196, 176, 150) if i else (222, 170, 156))
    for y in (-.089, .089):
        S.quarter(-.072, y)
        S.quarter(.072, y)
    return S.done()


def ped(p):
    S = Sheet(p, GREY, 17)
    S.box(-.080, -.120, .080, .118, None, (62, 66, 69), .0009, .004)
    for k, (x, y, r) in L.DIALS['ped'].items():
        case(S, x, y, r)
    for *_, x, y, r, s, a in [g for g in L.GAUGES if g[0] == 'ped']:
        gauge(S, x, y, r, s, a)
    S.box(-.030, -.108, .030, -.084, (12, 13, 13), (80, 84, 86), .0008, .002)
    S.text(0, -.096, '6 3 9', .0165, INK)
    S.text(0, -.0785, 'ROUNDS REMAINING', .0032)
    for k, x, y, s in L.PED:
        control(S, k, x, y, s, GREY)
    for x in (-.074, .074):
        for y in (-.114, .112):
            S.quarter(x, y)
    S.scuff(7, 60, 20)
    return S.done()


def console(p):
    S = Sheet(p, GREY, 21 if p.name == 'con_L' else 22)
    if p.name == 'con_L':
        x0, x1, y0, y1 = L.QUADRANT
        S.box(x0, y0, x1, y1, (36, 38, 40), (74, 77, 80), .0008, .003)
        for y, s in ((.318, 'MIL'), (.332, 'MAX'), (.100, 'OFF'), (.140, 'IDLE')):
            S.text(x0 + .008, y - .004, s, .0036)
    for i, (title, y0, y1, x0, x1, items) in enumerate(L.CONSOLES[p.name]):
        blank = not items
        S.box(x0, y0, x1, y1, (66, 70, 73) if blank else DECK, (26, 27, 29), .0010, .003)
        S.box(x0 + .0012, y0 + .0012, x1 - .0012, y1 - .0012, None, (84, 88, 91), .0004, .002)
        S.text((x0 + x1) / 2, y0 + .0042, title, .0036 if x1 - x0 > .05 else .0030)
        if x1 - x0 > .03:
            for a in (x0 + .0055, x1 - .0055):
                for b in (y0 + .0055, y1 - .0055):
                    S.quarter(a, b, .0030)
        for k, x, y, s in items:
            control(S, k, x, y, s)
    S.scuff(31, 220, 24)
    return S.done()


def wall(p):
    """Side wall between sill and console: painted sheet with stiffeners, rivets, placards."""
    S = Sheet(p, WALL, 41 if p.name == 'wall_L' else 42)
    w, h = p.w / 2, p.h / 2
    for i in range(6):
        x = -w + (i + .5) * p.w / 6
        S.box(x - .012, -h, x + .012, h, (99, 105, 110), (66, 70, 74), .001)
        for j in range(12):
            S.disc(x, -h + .012 + j * .0235, .0026, (74, 78, 82), (120, 126, 130), .0008)
    for y in (-.06, .055):
        S.box(-w, y - .007, w, y + .007, (99, 105, 110), (70, 74, 78), .001)
        for j in range(44):
            S.disc(-w + .012 + j * .024, y, .0024, (74, 78, 82), (120, 126, 130), .0008)
    if p.name == 'wall_L':
        S.box(-.06, -.03, .10, .035, (30, 31, 33), (120, 124, 126), .001, .003)
        S.text(.02, .018, 'CANOPY', .009)
        S.text(-.02, -.012, 'OPEN   CLOSE', .007)
        S.box(-.34, -.03, -.22, .03, (196, 190, 160), (40, 40, 40), .001, .002)
        for i in range(5):
            S.text(-.28, .020 - i * .010, ('TAKE-OFF', 'FLAPS 1/2', 'SLATS OUT', 'TRIM SET', 'CANOPY LOCK')[i], .0068, (30, 30, 30))
    else:
        S.box(-.36, -.045, .02, .045, (40, 42, 44), (110, 114, 118), .001, .003)
        for i in range(3):
            for j in range(16):
                S.disc(-.345 + j * .0235, .028 - i * .028, .0055, (18, 18, 19), (120, 122, 122), .0008)
        S.text(-.17, .040, 'CIRCUIT BREAKERS', .006)
        S.box(.12, -.03, .25, .03, (196, 190, 160), (40, 40, 40), .001, .002)
        for i in range(5):
            S.text(.185, .020 - i * .010, ('LANDING', 'GEAR DOWN', 'HOOK UP', 'AOA 19.2', 'CHUTE')[i], .0068, (30, 30, 30))
    S.scuff(43, 160, 22)
    return S.done()


def sill(p):
    """Canopy sill: grey ledge with its screw rows, the black pressure seal of the canopy along the outer half."""
    S = Sheet(p, SILL, 51, 2)
    w, h = p.w / 2, p.h / 2
    S.box(-w, -h, w, -h + .003, (58, 63, 67))
    S.box(-w, h - .003, w, h, (40, 42, 44))
    a, b = .002, .014                                           # the picture's upper edge lies outboard
    S.box(-w, a, w, b, (24, 25, 26), (44, 46, 48), .001)
    S.box(-w, (a + b) / 2 - .0012, w, (a + b) / 2 + .0012, (38, 39, 41))
    n = 38
    for i in range(n):
        x, y = -w + (i + .5) * p.w / n, -.010
        S.disc(x + .0004, y - .0004, .0036, (52, 57, 61))
        S.disc(x, y, .0031, (104, 112, 118), (66, 72, 77), .0005)
    S.scuff(53, 220, 16)
    return S.done()


def pedal(p):
    S = Sheet(p, (84, 86, 87), 61)
    for i in range(6):
        y = -.036 + i * .0145
        S.box(-.056, y - .0035, .056, y + .0035, (30, 31, 32), (120, 122, 122), .0006, .001)
    S.text(0, .0425, 'McDONNELL', .008, (150, 152, 152))
    S.scuff(63, 60, 40)
    return S.done()


def arch(p):
    S = Sheet(p, (58, 61, 64), 71)
    w, h = p.w / 2, p.h / 2
    S.box(-w, -.0035, w, .0035, (16, 17, 18))                     # rubber seal between windscreen and canopy
    for y in (-.0555, .0555):
        S.box(-w, y - .0035, w, y + .0035, (34, 36, 38))
    n = 52
    for i in range(n):
        for y in (-.034, .034):
            x = -w + (i + .5) * p.w / n
            S.disc(x, y, .0058, (34, 36, 38))
            S.disc(x, y, .0044, (112, 116, 118), (70, 73, 75), .0007)
    for x in (-.30, .30):
        S.box(x - .045, .012, x + .045, .026, (206, 202, 188), (30, 30, 30), .0008, .001)
        S.text(x, .019, 'CANOPY LOCKED' if x < 0 else 'KANOPİ KİLİTLİ', .0085, (30, 30, 30), face=1)
    S.scuff(73, 200, 22)
    return S.done()


def box(p):
    S = Sheet(p, (50, 53, 55), 81)
    S.box(-.140, -.108, .140, .108, None, (30, 31, 33), .0012, .004)
    for x in (-.130, .130):
        for i in range(6):
            S.screw(x, -.095 + i * .038, .0030)
    for x in (-.119, .119):
        S.box(x - .009, -.06, x + .009, .06, (124, 116, 90), (70, 66, 52), .0008)
        S.box(x - .012, -.012, x + .012, .010, (150, 152, 152), (60, 61, 62), .001, .002)
    S.box(-.100, -.106, .100, -.090, (198, 40, 32), r=.001)
    S.text(0, -.098, 'DİKKAT  FIRLATMA KOLTUĞU', .0098, (236, 232, 220), face=1)
    S.scuff(83, 70, 26)
    return S.done()


def pad(p):
    S = Sheet(p, (66, 70, 54), 85, 5)
    for i in range(5):
        x = -.078 + i * .039
        S.line([(x, -.068), (x, .068)], (40, 43, 32), .0022)
        S.line([(x + .0018, -.068), (x + .0018, .068)], (92, 96, 76), .0008)
    S.box(-.095, -.067, .095, .067, None, (40, 43, 32), .0022, .010)
    S.text(0, .054, 'MARTIN-BAKER  MK H7', .0070, (160, 156, 132))
    S.scuff(87, 50, 18)
    return S.done()


DRAW = {'arch': arch, 'box': box, 'pad': pad, 'main': main_panel, 'mfd': mfd, 'ufc': ufc, 'slot': slot, 'sub_L': sub_l, 'sub_R': sub_r, 'ped': ped, 'con_L': console, 'con_R': console,
        'wall_L': wall, 'wall_R': wall, 'sill_L': sill, 'sill_R': sill, 'pedal': pedal}


def main():
    rects, height = L.pack()
    A = Image.new('RGB', (L.ATLAS, height), GREY)
    for name, (x, y, w, h, turned) in rects.items():
        im = DRAW[name](L.PLATES[name])
        A.paste(im.transpose(Image.ROTATE_90) if turned else im, (x, y))      # turned: the plate's up points left
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    A.save(OUT)
    print('[f4 cockpit] art', A.size, os.path.getsize(OUT), 'B')


if __name__ == '__main__':
    main()
