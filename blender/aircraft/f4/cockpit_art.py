"""Faces of the front cockpit (cockpit_layout.py) as one image: assets/aircraft/f4/_art/cockpit.png, the top of the cockpit's
atlas, and beside it cockpit_metal.png: where the metal lies bare (screws, rivets, chipped paint). Drawn here from the layout tables; nothing is copied from a photograph. Run in the project venv before build.py --cockpit:

    .venv/bin/python blender/aircraft/f4/cockpit_art.py"""
import math
import os
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import cockpit_layout as L

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'assets', 'aircraft', 'f4', '_art', 'cockpit.png')
SS = 2                                                            # drawn at twice the size, then reduced
GREY, DECK, BLACK, CASE, SILL, WALL = (92, 96, 100), (41, 43, 46), (24, 25, 27), (28, 30, 32), (62, 66, 70), (70, 75, 79)
PLATE, SIDE, BEAM = (42, 44, 47), (33, 35, 37), (126, 133, 139)                       # black sub-plates of the panel; the light grey beams under the sills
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

    def __init__(self, plate, base, seed=1, grain=1.4):
        self.p = plate
        self.k = plate.px * SS
        w, h = plate.size()
        self.size = (w * SS, h * SS)
        rng = np.random.default_rng(seed)
        n = rng.normal(0, grain, (h, w, 1)).repeat(SS, 0).repeat(SS, 1)
        cloud = np.asarray(Image.fromarray(np.uint8(rng.uniform(90, 166, (6, 6)))).resize(self.size, Image.BICUBIC), float)[..., None] / 128
        self.im = Image.fromarray(np.uint8(np.clip(np.array(base, float) * (.93 + .07 * cloud) + n, 0, 255)))
        self.d = ImageDraw.Draw(self.im)
        self.m = Image.new('L', self.size, 0)                     # bare metal
        self.dm = ImageDraw.Draw(self.m)

    def bare(self, x, y, r, v=255):
        self.dm.ellipse((*self.xy(x - r, y + r), *self.xy(x + r, y - r)), fill=v)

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
        self.disc(x, y, r * 1.22, (18, 19, 20))
        self.disc(x, y, r, (112, 113, 112))
        self.disc(x + r * .12, y + r * .16, r * .62, (138, 139, 137))
        self.bare(x, y, r, 215)
        a = (x * 7919 + y * 104729) % math.pi
        c, s = math.cos(a) * r * .8, math.sin(a) * r * .8
        self.line([(x - c, y - s), (x + c, y + s)], (40, 41, 42), .0007)

    def quarter(self, x, y, r=.0036):
        """Quarter-turn fastener of the console panels."""
        self.disc(x, y, r, (20, 21, 22))
        self.disc(x, y, r * .78, (92, 94, 94))
        self.disc(x + r * .1, y + r * .13, r * .48, (122, 124, 122))
        self.bare(x, y, r * .78, 200)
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

    def plate(self, x0, y0, x1, y1, base=PLATE, r=.004, seed=0, chip=26):
        """A plate of its own on top of the panel: colour, lit upper edge, dark joint, paint chipped along the edges."""
        self.box(x0 - .0012, y0 - .0012, x1 + .0012, y1 + .0012, (17, 18, 19), r=r)
        self.box(x0, y0, x1, y1, base, r=r)
        self.box(x0 + .0003, y0 + .0003, x1 - .0003, y1 - .0003, None, tuple(min(255, v + 26) for v in base), .0005, r)
        self.chips([(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)], chip, seed + 7)

    def chips(self, pts, n, seed=0, size=.0016, tone=(128, 130, 129)):
        """Bare spots where the paint is rubbed off, along a line and thickest near its corners."""
        rng = np.random.default_rng(seed)
        P = np.array(pts, float)
        for _ in range(n):
            i = int(rng.integers(0, len(P) - 1))
            u = rng.beta(.5, .5)
            q = P[i] + (P[i + 1] - P[i]) * u + rng.normal(0, .0005, 2)
            d = (P[i + 1] - P[i]) / max(np.linalg.norm(P[i + 1] - P[i]), 1e-9)
            a, b = size * rng.uniform(.4, 2.6), size * rng.uniform(.15, .45)
            m = np.array([-d[1], d[0]])
            poly = [q + d * a * math.cos(w) * rng.uniform(.6, 1) + m * b * math.sin(w) * rng.uniform(.6, 1) for w in np.linspace(0, 2 * math.pi, 8, endpoint=False)]
            k = rng.uniform(.75, 1.05)
            self.poly(poly, tuple(int(v * k) for v in tone))
            self.dm.polygon([self.xy(*v) for v in poly], fill=int(rng.uniform(120, 220)))

    def grime(self, seed, k=.20):
        """Dirt in soft clouds, denser towards the plate's edges."""
        rng = np.random.default_rng(seed)
        w, h = self.size
        n = sum(np.asarray(Image.fromarray(np.uint8(rng.uniform(0, 255, (max(2, h * c // max(w, h)), max(2, w * c // max(w, h)))))).resize((w // 4, h // 4), Image.BICUBIC), float) / 255 * a for c, a in ((9, .5), (28, .3), (90, .2)))
        y, x = np.mgrid[0:h // 4, 0:w // 4]
        e = np.minimum(np.minimum(x, w // 4 - 1 - x), np.minimum(y, h // 4 - 1 - y)) / (.012 * self.k / 4)
        f = 1 - k * (np.clip((n - .35) * 2.2, 0, 1) * .7 + .5 * np.exp(-e))
        f = np.asarray(Image.fromarray(np.uint8(np.clip(f, 0, 1) * 255)).resize(self.size, Image.BICUBIC), float)[..., None] / 255
        self.im = Image.fromarray(np.uint8(np.asarray(self.im, float) * f))
        self.d = ImageDraw.Draw(self.im)

    def rivets(self, pts, r=.0024, base=(120, 126, 130)):
        for x, y in pts:
            self.disc(x + .0003, y - .0005, r * 1.25, tuple(int(v * .55) for v in base))
            self.disc(x, y, r, base)
            self.disc(x - r * .1, y + r * .3, r * .5, tuple(min(255, int(v * 1.18)) for v in base))

    def scuff(self, seed, n=60, tone=26):
        """Fine scratches."""
        rng = np.random.default_rng(seed)
        o = Image.new('L', self.size, 0)
        d = ImageDraw.Draw(o)
        for _ in range(n):
            x, y, a, q = rng.uniform(0, self.size[0]), rng.uniform(0, self.size[1]), rng.uniform(0, math.pi), rng.uniform(4, 40)
            l = (x, y, x + q * math.cos(a), y + q * math.sin(a))
            v = int(rng.uniform(20, 90))
            d.line(l, fill=v, width=int(rng.integers(1, 3)))
            self.dm.line(l, fill=v, width=1)
        self.im = Image.composite(Image.fromarray(np.uint8(np.clip(np.asarray(self.im, int) + tone, 0, 255))), self.im, o)
        self.d = ImageDraw.Draw(self.im)

    def done(self):
        return self.im.resize(self.p.size(), Image.LANCZOS), self.m.resize(self.p.size(), Image.BOX)


# what is printed under and beside a control; the control itself is geometry (cockpit.py)
def control(S, kind, x, y, label, ground=DECK, big=1.0):
    """big: size of the lettering; on the panels it is larger than life, or it could not be read at the game's resolution."""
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
        S.text(x, y + .0215 + .0032 * big, label, .0034 * big)
        return
    if kind == 'knob':
        for i in range(9):
            a = math.radians(-140 + 35 * i)
            c, s = math.sin(a), math.cos(a)
            S.line([(x + .0112 * c, y + .0112 * s), (x + .0132 * c, y + .0132 * s)], INK, .0006)
        S.text(x, y + .0150 + .0024 * big, label, .0031 * big)
        return
    if kind == 'toggle':
        S.disc(x, y, .0068, tuple(int(v * .8) for v in ground))
        S.text(x, y + .0100 + .0025 * big, label, .0031 * big)
        S.text(x, y - .0118, 'OFF', .0024 * min(big, 1.3), DULL)
        return
    if kind == 'guard':
        S.hazard(x - .012, y - .014, x + .012, y + .014, YELLOW if 'ARM' in label or 'JETT' in label else (150, 30, 26))
        S.text(x, y + .0185, label, .0030)
        return
    if kind == 'lamp':
        S.disc(x, y, .0060, (30, 31, 32))
        S.text(x, y - .0074 - .0024 * big, label, .0027 * big)
        return
    if kind == 'button':
        S.box(x - .0075, y - .0075, x + .0075, y + .0075, (30, 31, 33), r=.001)
        S.text(x, y + .0092 + .0024 * big, label, .0030 * big)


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
    """Front of an instrument case: black, screws in its corners, the ring round the glass."""
    h = r * 1.20
    if square:
        S.box(x - h - .0035, y - h - .0035, x + h + .0035, y + h + .0035, (20, 21, 22), r=.009)
        S.box(x - h, y - h, x + h, y + h, CASE, (62, 65, 67), .0005, .006)
        for a in (-1, 1):
            for b in (-1, 1):
                S.screw(x + a * h * .84, y + b * h * .84, .0026)
        S.chips([(x - h, y - h), (x + h, y - h), (x + h, y + h), (x - h, y + h), (x - h, y - h)], 14, int((x + 1) * 9973 + (y + 1) * 7919), .0011)
    else:
        S.disc(x, y, h * 1.05, (30, 31, 33))
        for i in range(3):
            a = math.radians(45 + 120 * i)
            S.screw(x + h * 1.13 * math.cos(a), y + h * 1.13 * math.sin(a), .0016)
    S.disc(x, y, r * 1.10, (19, 20, 21), (74, 77, 79), .0006)


def main_panel(p):
    S = Sheet(p, GREY, 11)
    P = L.OUTLINE
    S.chips(P + P[:1], 90, 3, .0020)
    # joints of the panel's own plates and the plates that stand on it
    for x0, y0, x1, y1 in ((-.330, -.203, -.148, .016), (.171, -.203, .326, .074), (-.073, -.203, .073, .078), (.078, -.134, .166, .070), (.086, .066, .330, .190), (-.146, -.203, -.078, .070)):
        S.box(x0, y0, x1, y1, None, (34, 36, 38), .0010, .004)
        S.box(x0 + .001, y0 - .001, x1 + .001, y1 - .001, None, (112, 115, 119), .0005, .004)
    for i, (x0, y0, x1, y1, _) in enumerate(L.MODULES):
        S.plate(x0, y0, x1, y1, PLATE, .003, i)
        for a in (x0 + .0065, x1 - .0065):
            for b in (y0 + .0065, y1 - .0065):
                S.screw(a, b, .0024)
    for x, y in ((-.318, .150), (-.318, .060), (.318, .150), (.322, .090), (-.150, .200), (.150, .203), (.262, .203), (.245, -.199), (.319, -.090), (.319, -.199), (.319, .010), (.177, -.199), (.177, .010), (-.086, .058), (.086, .062), (-.140, .062)):
        S.quarter(x, y, .0038)
    for k, (x, y, r) in L.DIALS['main'].items():
        case(S, x, y, r, not k.startswith(('flow', 'rpm', 'egt', 'nozzle')))
    case(S, L.RWR[0], L.RWR[1], L.RWR[2])
    for x, s in ((.206, 'L'), (.271, 'R')):
        S.text(x, .0690, s, .0064)
    for y, s in ((.035, 'FUEL'), (-.030, 'RPM'), (-.095, 'EGT'), (-.160, 'NOZ')):
        S.text(.2385, y - .001, s, .0042, DULL)
    for i, s in enumerate(('FIRE', 'OVHT', 'FIRE', 'OVHT')):
        S.box(.199 + i * .0198, .166, .2168 + i * .0198, .181, (74, 20, 17), (12, 12, 12), .0008, .001)
        S.text(.2079 + i * .0198, .1735, s, .0062, (216, 150, 134))
    S.box(.115, .166, .159, .181, (92, 60, 18), (12, 12, 12), .0008, .001)
    S.text(.137, .1735, 'MASTER CAUTION', .0060, (240, 200, 128))
    for s, x in L.LAMPS:
        S.box(x - .0125, -.0125, x + .0125, .0045, (16, 17, 18), r=.0015)
        S.text(x, -.0185, s, .0062)
    S.box(-.300, -.0555, -.216, -.0265, (15, 16, 17), (74, 77, 80), .0008, .002)
    S.text(-.258, -.0410, 'CH 07', .0140, (226, 92, 30))
    S.text(-.313, -.0410, 'UHF', .0056, DULL)
    for k, x, y, s in L.MAIN:
        control(S, k, x, y, s, PLATE if L.lift(x, y) else CASE, 2.0)
    S.hazard(-.194, -.056, -.155, -.0235)
    S.line([(-.322, -.131), (-.161, -.131)], (96, 99, 102), .0006)
    S.text(-.180, -.124, 'WEAPON', .0050, DULL)
    S.text(-.180, -.138, 'RADAR', .0050, DULL)
    S.text(-.112, -.1595, 'F-4E 2020', .0056, DULL)
    S.box(-.142, -.196, -.088, -.166, (22, 23, 24), (92, 95, 98), .0006, .0015)
    for i, s in enumerate(('LIMITS', 'MAX 750 KCAS', 'GEAR 250', 'FLAPS 250')):
        S.text(-.115, -.1705 - i * .0072, s, .0050, DULL)
    S.scuff(5, 160, 20)
    S.grime(6, .22)
    return S.done()


def mfd(p):
    S = Sheet(p, (33, 35, 37), 12, 1.2)
    h = L.MFD[2] / 2
    S.box(-h - .004, -h - .004, h + .004, h + .004, (12, 13, 14), (72, 75, 78), .0008, .003)
    for x, y in L.MFD_KEYS:
        S.box(x - .0072, y - .0050, x + .0072, y + .0050, (62, 65, 68), (14, 15, 16), .0006, .001)
        S.line([(x - .0030, y), (x + .0030, y)], (176, 178, 170), .0008)
    for x, y, s in ((-.069, .081, 'BRT'), (.069, .081, 'CON'), (-.069, -.081, 'SYM'), (.069, -.081, 'PWR')):
        S.disc(x, y, .0068, (20, 21, 22))
        S.text(x, y - .0105 if y > 0 else y + .0105, s, .0046)
    for a in (-1, 1):
        for b in (-1, 1):
            S.screw(a * .0785, b * .066, .0022)
    S.chips([(-.082, -.092), (.082, -.092), (.082, .092), (-.082, .092), (-.082, -.092)], 40, 5, .0014)
    S.grime(8, .16)
    return S.done()


def ufc(p):
    S = Sheet(p, (32, 34, 36), 13, 1.2)
    S.box(-.080, -.051, .080, .051, None, (92, 95, 98), .0007, .003)
    S.box(-.0665, -.0400, .0665, .0230, (30, 32, 34), (64, 67, 70), .0005, .002)
    for (x, y), s in zip(L.UFC_ROUND, ('COM', 'NAV', 'ILS', 'IFF', 'A/P', 'HUD')):
        S.disc(x, y, .0100, (14, 15, 16))
        S.disc(x, y, .0082, (134, 134, 124))
        S.text(x, y, s, .0046, (12, 12, 12))
    for (x, y), s in zip(L.UFC_KEYS, ('1', '2 N', '3', 'CLR', 'A/A', '4 W', '5', '6 E', 'ENT', 'A/G', '7', '8 S', '9', '0', 'NAV')):
        S.box(x - .0118, y - .0084, x + .0118, y + .0084, (13, 14, 15), r=.001)
        S.box(x - .0102, y - .0070, x + .0102, y + .0070, (134, 134, 124), r=.001)
        S.text(x, y, s, .0078 if len(s) < 3 else .0064, (12, 12, 12))
    for x, s in zip((-.060, -.030, .0, .030, .060), ('SYM', 'BRT', 'DRIFT', 'TEST', 'PWR')):
        S.disc(x, -.0455, .0048, (14, 15, 16))
        S.text(x + .0062, -.0455, s, .0026, DULL, 'lm')
    for x in (-.0765, .0765):
        for y in (-.047, .047):
            S.screw(x, y, .0024)
        S.box(x - .0032, -.030, x + .0032, .022, (22, 23, 24), (74, 77, 80), .0005, .001)
    S.chips([(-.082, -.053), (.082, -.053), (.082, .053), (-.082, .053), (-.082, -.053)], 34, 9, .0014)
    S.grime(9, .16)
    return S.done()


def slot(p):
    S = Sheet(p, (30, 31, 33), 14, 1.2)
    S.box(-.083, -.021, .083, .021, None, (66, 68, 70), .0007, .003)
    S.box(-.062, -.016, .062, -.004, (5, 5, 6), (70, 72, 74), .0008, .002)
    S.line([(-.060, -.0045), (.060, -.0045)], (112, 114, 114), .0009)
    S.text(0, .008, 'VIDEO TAPE', .0068, DULL)
    for x in (-.074, .074):
        for y in (-.015, .015):
            S.screw(x, y)
    S.chips([(-.086, -.024), (.086, -.024), (.086, .024), (-.086, .024), (-.086, -.024)], 26, 10, .0015)
    S.grime(10, .16)
    return S.done()


def sub_l(p):
    S = Sheet(p, SIDE, 15)
    S.box(-.0795, -.097, .0795, .097, None, (98, 101, 104), .0006, .003)
    S.text(-.012, .0885, 'LANDING GEAR', .0066)
    S.line([(-.074, .0335), (.074, .0335)], (90, 93, 96), .0006)
    for *_, x, y, r, s, a in [g for g in L.GAUGES if g[0] == 'sub_L']:
        gauge(S, x, y, r, s, a)
    for k, x, y, s in L.SUB_L:
        control(S, k, x, y, s, SIDE, 1.9)
    S.hazard(.040, -.090, .074, -.012)
    S.text(.054, -.0055, 'EMER BRAKE', .0056)
    S.text(-.02, -.084, 'BRAKE 1000 PSI', .0056, DULL)
    for x in (-.073, .073):
        for y in (-.090, .090):
            S.screw(x, y, .0028)
    S.chips([(-.082, -.1), (.082, -.1), (.082, .1), (-.082, .1), (-.082, -.1)], 60, 11, .0018)
    S.scuff(6, 50, 20)
    S.grime(11, .20)
    return S.done()


def sub_r(p):
    S = Sheet(p, SIDE, 16)
    S.box(-.078, -.095, .078, .080, (14, 15, 16), (84, 87, 90), .0008, .003)
    S.text(-.004, .0875, 'WARNING LIGHTS', .0064)
    for i, row in enumerate(L.WARN):                              # unlit: brown-grey glass with its lettering just readable
        for j, s in enumerate(row):
            x, y = L.warn_xy(i, j)
            c = (36, 14, 12) if i == 0 else (27, 25, 22) if (i + j) % 5 else (21, 27, 23)
            S.box(x - .0168, y - .0060, x + .0168, y + .0060, c, (9, 9, 10), .0005, .001)
            S.box(x - .0158, y + .0030, x + .0158, y + .0050, tuple(v + 6 for v in c))
            S.text(x, y - .0006, s, .0074, (178, 166, 146) if i else (206, 150, 134))
    for y in (-.090, .090):
        S.screw(-.073, y, .0028)
        S.screw(.073, y, .0028)
    S.chips([(-.082, -.1), (.082, -.1), (.082, .1), (-.082, .1), (-.082, -.1)], 60, 12, .0018)
    S.grime(12, .16)
    return S.done()


def ped(p):
    S = Sheet(p, GREY, 17)
    S.plate(-.081, -.075, .081, .118, PLATE, .004, 20)
    for k, (x, y, r) in L.DIALS['ped'].items():
        case(S, x, y, r)
    for *_, x, y, r, s, a in [g for g in L.GAUGES if g[0] == 'ped']:
        gauge(S, x, y, r, s, a)
    S.plate(-.034, -.115, .034, -.078, (30, 32, 34), .003, 21, 10)
    S.box(-.030, -.110, .030, -.090, (9, 10, 10), (80, 84, 86), .0008, .002)
    S.text(0, -.100, '6 3 9', .0165, INK)
    S.text(0, -.0840, 'ROUNDS REMAINING', .0050)
    for k, x, y, s in L.PED:
        control(S, k, x, y, s, PLATE, 1.6)
    for x in (-.075, .075):
        for y in (-.114, -.068, .111):
            S.screw(x, y, .0028)
    S.chips([(-.086, -.125), (.086, -.125), (.086, .125), (-.086, .125), (-.086, -.125)], 70, 13, .0020)
    S.scuff(7, 60, 20)
    S.grime(13, .22)
    return S.done()


def console(p):
    S = Sheet(p, GREY, 21 if p.name == 'con_L' else 22)
    if p.name == 'con_L':
        x0, x1, y0, y1 = L.QUADRANT
        S.box(x0, y0, x1, y1, (30, 32, 34), (74, 77, 80), .0008, .003)
        for y, s in ((.418, 'MIL'), (.434, 'MAX'), (.262, 'OFF'), (.300, 'IDLE')):
            S.text(x0 + .008, y - .004, s, .0038)
    for i, (title, y0, y1, x0, x1, items) in enumerate(L.CONSOLES[p.name]):
        blank = not items
        S.plate(x0, y0, x1, y1, (62, 65, 68) if blank else DECK, .003, 40 + i, 22)
        S.text((x0 + x1) / 2, y0 + .0058, title, .0056 if x1 - x0 > .05 else .0040)
        if x1 - x0 > .03:
            for a in (x0 + .0060, x1 - .0060):
                for b in (y0 + .0060, y1 - .0060):
                    S.quarter(a, b, .0034)
        for k, x, y, s in items:
            control(S, k, x, y, s, DECK, 1.35)
    S.scuff(31, 220, 24)
    S.grime(14 if p.name == 'con_L' else 15, .26)
    return S.done()


def wall(p):
    """Side wall between beam and console: painted sheet with stiffeners, rivets, placards. It lies in the shade."""
    S = Sheet(p, WALL, 41 if p.name == 'wall_L' else 42)
    w, h = p.w / 2, p.h / 2
    up = tuple(v + 10 for v in WALL)
    for i in range(6):
        x = -w + (i + .5) * p.w / 6
        S.box(x - .013, -h, x + .013, h, up, (40, 43, 46), .0014)
        S.rivets([(x + a * .008, -h + .012 + j * .0235) for j in range(12) for a in (-1, 1)], .0021, (92, 97, 101))
    for y in (-.06, .055):
        S.box(-w, y - .008, w, y + .008, up, (40, 43, 46), .0014)
        S.rivets([(-w + .012 + j * .024, y) for j in range(44)], .0022, (92, 97, 101))
    if p.name == 'wall_L':
        S.plate(-.06, -.03, .10, .035, (30, 31, 33), .003, 70)
        S.text(.02, .018, 'CANOPY', .009)
        S.text(-.02, -.012, 'OPEN   CLOSE', .007)
        S.plate(-.34, -.03, -.22, .03, (182, 176, 148), .002, 71)
        for i in range(5):
            S.text(-.28, .020 - i * .010, ('TAKE-OFF', 'FLAPS 1/2', 'SLATS OUT', 'TRIM SET', 'CANOPY LOCK')[i], .0068, (30, 30, 30))
    else:
        S.plate(-.36, -.045, .02, .045, (40, 42, 44), .003, 72)
        for i in range(3):
            for j in range(16):
                S.disc(-.345 + j * .0235, .028 - i * .028, .0055, (18, 18, 19), (120, 122, 122), .0008)
        S.text(-.17, .040, 'CIRCUIT BREAKERS', .006)
        S.plate(.12, -.03, .25, .03, (182, 176, 148), .002, 73)
        for i in range(5):
            S.text(.185, .020 - i * .010, ('LANDING', 'GEAR DOWN', 'HOOK UP', 'AOA 19.2', 'CHUTE')[i], .0068, (30, 30, 30))
    S.scuff(43, 160, 22)
    S.grime(44, .42)
    return S.done()


def sill(p):
    """Ledge on top of the beam with its screw row; outboard the black pressure seal of the canopy."""
    S = Sheet(p, SILL, 51, 1.2)
    w, h = p.w / 2, p.h / 2
    S.chips([(-w, -h + .001), (w, -h + .001)], 190, 54, .0030)
    S.box(-w, .004, w, h, (24, 25, 26), (44, 46, 48), .001)
    S.box(-w, .0098, w, .0122, (44, 46, 48))
    n = 30
    for i in range(n):
        S.screw(-w + (i + .5) * p.w / n, -.0070, .0030)
    S.scuff(53, 220, 16)
    S.grime(52, .25)
    return S.done()


def beam(p):
    """Light grey beam under the sill: lightening holes, rivets, rubbed edges, the canopy's red placards. Its big bolts are geometry."""
    left = p.name == 'beam_L'
    S = Sheet(p, BEAM, 55 if left else 56)
    w, h, f = p.w / 2, p.h / 2, 1 if left else -1                 # f: where forward is in the picture
    at = lambda s: f * (sum(L.SILL) / 2 - s)
    S.line([(-w, h - .012), (w, h - .012)], (78, 83, 88), .0010)
    S.line([(-w, h - .0132), (w, h - .0132)], (168, 175, 180), .0006)
    S.rivets([(-w + .010 + i * .0205, h - .0062) for i in range(int(p.w / .0205))], .0019, (146, 152, 157))
    S.rivets([(-w + .010 + i * .0205, -h + .0065) for i in range(int(p.w / .0205))], .0019, (146, 152, 157))
    for s in L.BEAM_JOINTS:
        S.line([(at(s), -h), (at(s), h)], (52, 56, 60), .0012)
        S.line([(at(s) + .0012, -h), (at(s) + .0012, h)], (170, 176, 181), .0006)
        S.rivets([(at(s) + a * .007, -.034 + .011 * j) for a in (-1, 1) for j in range(7)], .0018, (146, 152, 157))
    for s, y, r in L.BEAM_HOLES:
        S.disc(at(s), y, r * 1.24, (106, 112, 118), (92, 98, 103), .0006)
        S.disc(at(s), y, r, (13, 13, 14))
        S.d.arc((*S.xy(at(s) - r, y + r), *S.xy(at(s) + r, y - r)), 20, 160, fill=(172, 178, 182), width=max(1, round(.0011 * S.k)))
    for s, y in L.BEAM_BOLTS:                                     # dirt ring round each bolt
        S.disc(at(s), y, .0118, (96, 101, 106))
    a, b = at(4.112), at(4.225)
    S.box(min(a, b), .017, max(a, b), .031, (164, 34, 28), (92, 20, 17), .0006, .001)
    S.text((a + b) / 2, .024, 'EMERGENCY CANOPY' if left else 'CANOPY UNLOCK', .0088, (236, 230, 218))
    a, b = at(4.62), at(4.81)
    S.box(min(a, b), -.034, max(a, b), -.004, (28, 29, 31), (150, 152, 150), .0006, .001)
    for i, s in enumerate(('RESCUE', 'TURN HANDLE 90 DEG') if left else ('OXYGEN', 'CHECK BEFORE FLIGHT')):
        S.text((a + b) / 2, -.0120 - i * .0135, s, .0120 if i == 0 else .0092)
    S.chips([(-w, h - .001), (w, h - .001)], 200, 57, .0034, (170, 173, 172))
    S.chips([(-w, -h + .001), (w, -h + .001)], 260, 58, .0034, (170, 173, 172))
    S.scuff(59, 320, -26)
    S.scuff(60, 200, 22)
    S.grime(59 if left else 61, .34)
    return S.done()


def pedal(p):
    S = Sheet(p, (74, 76, 77), 61)
    for i in range(6):
        y = -.036 + i * .0145
        S.box(-.056, y - .0035, .056, y + .0035, (26, 27, 28), (112, 114, 114), .0006, .001)
    S.text(0, .0425, 'McDONNELL', .008, (150, 152, 152))
    S.scuff(63, 90, 44)
    S.grime(64, .35)
    return S.done()


def arch(p):
    """Inner face of the bow: black, dense bolts (the big ones are geometry), the seal between windscreen and canopy."""
    S = Sheet(p, (38, 40, 42), 71)
    w, h = p.w / 2, p.h / 2
    y0 = -L.ARCH_SEAL
    S.box(-w, y0 - .0045, w, y0 + .0045, (11, 11, 12))
    for a in (-.0055, .0055):
        S.line([(-w, y0 + a), (w, y0 + a)], (86, 89, 91), .0008)
    for y in (-h + .0045, h - .0045):
        S.box(-w, y - .0045, w, y + .0045, (36, 38, 40), (74, 76, 78), .0006)
    for y, n in ((-.050, 58), (.048, 58)):
        for i in range(n):
            S.screw(-w + (i + .5) * p.w / n, y, .0030)
    for i in range(9):                                            # joints of the forged pieces
        x = -w + (i + .5) * p.w / 9
        S.line([(x, -h), (x, y0 - .006)], (14, 15, 16), .0011)
        S.line([(x + .0012, -h), (x + .0012, y0 - .006)], (80, 83, 85), .0005)
    for x in (-.47, .47):
        S.box(x - .050, .016, x + .050, .031, (190, 186, 170), (24, 24, 24), .0008, .001)
        S.text(x, .0235, 'CANOPY LOCKED' if x < 0 else 'KANOPİ KİLİTLİ', .0088, (30, 30, 30), face=1)
    for y in (-h + .001, y0 - .006, y0 + .006, h - .001):
        S.chips([(-w, y), (-w / 2, y), (0, y), (w / 2, y), (w, y)], 110, int(1000 + y * 9000), .0028, (112, 113, 110))
    S.scuff(73, 240, 22)
    S.grime(74, .3)
    return S.done()


def box(p):
    S = Sheet(p, (150, 155, 158), 81, .4)
    S.box(-.136, -.108, .136, .108, None, (70, 73, 75), .0012, .004)
    for x in (-.129, .129):
        for i in range(6):
            S.screw(x, -.095 + i * .038, .0030)
    for x in (-.119, .119):
        S.box(x - .009, -.06, x + .009, .06, (124, 116, 90), (70, 66, 52), .0008)
        S.box(x - .012, -.012, x + .012, .010, (150, 152, 152), (60, 61, 62), .001, .002)
    S.box(-.100, -.106, .100, -.090, (198, 40, 32), r=.001)
    S.text(0, -.098, 'DİKKAT  FIRLATMA KOLTUĞU', .0098, (236, 232, 220), face=1)
    S.scuff(83, 70, 26)
    return S.done()


def mirror(p):
    """What the three mirrors show: sky, haze on the horizon, ground; the seat's head box and the rear frame dark in front of it."""
    S = Sheet(p, (120, 130, 138), 91, 1)
    w, h = p.w / 2, p.h / 2
    stops = [(-h, (92, 92, 84)), (-.0045, (126, 128, 122)), (-.0025, (188, 194, 194)), (.002, (166, 182, 194)), (h, (84, 112, 146))]
    n = 40
    for i in range(n):
        y = -h + p.h * i / n
        (a, c), (b, d) = next((q, r) for q, r in zip(stops, stops[1:]) if y <= r[0] + 1e-9)
        k = (y - a) / (b - a)
        S.box(-w, y, w, y + p.h / n * 1.3, tuple(round(u + (v - u) * k) for u, v in zip(c, d)))
    S.poly([(-.017, -h), (-.015, .0015), (-.011, .0040), (.011, .0040), (.015, .0015), (.017, -h)], (38, 41, 43))
    S.box(-w, .0088, w, h, (34, 36, 38))
    S.box(-w, -h, w, -h + .0022, (52, 55, 57))
    S.scuff(92, 14, 14)
    return S.done()


def pad(p):
    S = Sheet(p, (164, 166, 128), 85, .4)
    for i in range(5):
        x = -.078 + i * .039
        S.line([(x, -.068), (x, .068)], (40, 43, 32), .0022)
        S.line([(x + .0018, -.068), (x + .0018, .068)], (184, 186, 146), .0008)
    S.box(-.095, -.067, .095, .067, None, (40, 43, 32), .0022, .010)
    S.text(0, .054, 'MARTIN-BAKER  MK H7', .0070, (52, 54, 42))
    S.scuff(87, 50, 18)
    return S.done()


def stitch(S, pts, tone, step=.0042, w=.0009):
    """A seam: the cloth drawn in along the line, the thread on it."""
    S.line(pts, tuple(int(v * .42) for v in tone), w * 2.6)
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(1, round(math.hypot(x1 - x0, y1 - y0) / step))
        for i in range(n):
            a, b = (i + .18) / n, (i + .80) / n
            S.line([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * b, y0 + (y1 - y0) * b)], tuple(min(255, int(v * 1.30)) for v in tone), w)


def box_side(p):
    """Side of the head box: metal edge with its rivets, padded cover in ribs sewn on it, webbing with a buckle. Light colours: the
    gun beam stands close beside it and keeps it in the shade."""
    left = p.name == 'hs_L'
    m = 1 if left else -1                                         # x runs aft on the left side, ahead on the right
    S = Sheet(p, (170, 174, 177), 86, .4)
    P = [(-.058, -.108), (.032, -.108), (.050, .080), (.022, .104), (-.044, .104), (-.058, .084)]
    P = [(m * x, y) for x, y in P]
    c = np.mean(P, 0)
    grow = lambda e: [tuple(c + (np.array(q) - c) * (1 + e / np.linalg.norm(np.array(q) - c))) for q in P]
    S.poly(grow(.0040), (30, 31, 32))
    tone = np.array((172, 167, 130))
    y0, y1, n = -.108, .104, 5
    rows = 150
    for i in range(rows):                                         # ribs: round, their upper halves lighter
        a, b = y0 + (y1 - y0) * i / rows, y0 + (y1 - y0) * (i + 1.3) / rows
        t = ((a - y0) / (y1 - y0) * n) % 1
        f = .60 + .46 * math.sin(math.pi * min(1, t * .9 + .06)) ** .7 + .10 * (t - .5)
        x0 = min(q for q, _ in P)
        x1 = max(q for q, _ in P)
        S.box(x0, a, x1, b, tuple(int(v * f) for v in tone))
    # what stands over the cover's outline is painted metal again
    k = Image.new('L', S.size, 255)
    ImageDraw.Draw(k).polygon([S.xy(*q) for q in grow(.0005)], fill=0)
    T = Sheet(p, (170, 174, 177), 86, .4)
    T.poly(grow(.0040), (30, 31, 32))
    S.im.paste(T.im, mask=k)
    S.d = ImageDraw.Draw(S.im)
    for i in range(1, n):
        y = y0 + (y1 - y0) * i / n
        x0, x1 = sorted((m * -.0555, m * (.032 + (y + .108) / .188 * .018 - .003)))
        stitch(S, [(x0, y), (x1, y)], tone)
    inner = grow(-.0050)
    stitch(S, inner + inner[:1], tone)
    x = m * -.018                                                 # webbing over the cover, buckle, press stud
    S.box(x - .0135, -.112, x + .0135, .108, (84, 78, 58))
    S.box(x - .0125, -.112, x + .0125, .108, (178, 167, 132))
    for e in (-.0095, .0095):
        stitch(S, [(x + e, -.110), (x + e, .106)], (164, 153, 120), .0038, .0007)
    S.box(x - .0170, -.020, x + .0170, .004, (40, 41, 42), r=.002)
    S.box(x - .0160, -.019, x + .0160, .003, (214, 217, 215), (120, 123, 122), .0008, .002)
    S.box(x - .0115, -.0125, x + .0115, -.0035, (46, 45, 38))
    S.bare(x, .000, .003, 180)
    S.disc(x, .060, .0050, (52, 53, 52)); S.disc(x, .060, .0042, (150, 152, 150)); S.disc(x + .0006, .0608, .0022, (178, 180, 176))
    S.box(m * .020 - .0125, .058, m * .020 + .0125, .071, (170, 34, 28), (214, 208, 196), .0007, .001)
    S.text(m * .020, .0645, 'DİKKAT', .0062, (236, 232, 220), face=1)
    edge = [(-.069, y) for y in np.linspace(-.118, .082, 9)] + [(x, -.120) for x in (-.045, -.020, .005, .030)] + [(.0425 + (y + .118) * .087, y) for y in np.linspace(-.105, .080, 7)] + [(x, .1155) for x in (-.040, -.012, .016)]
    S.rivets([(m * x, y) for x, y in edge], .0022, (196, 200, 201))
    S.grime(90 + left, .30)
    return S.done()


def ribs(S, x0, y0, x1, y1, n, tone, across=True):
    """Padding between seams: each rib round, light above and dark in the seam."""
    m = 40
    for i in range(n * m):
        t = (i + .5) / m % 1
        f = .66 + .40 * math.sin(math.pi * min(1, t * .92 + .05)) ** .7 + (.08 * (t - .5) if across else 0)
        c = tuple(min(255, int(v * f)) for v in tone)
        a, b = i / (n * m), (i + 1.3) / (n * m)
        S.box(*((x0, y0 + (y1 - y0) * a, x1, y0 + (y1 - y0) * b) if across else (x0 + (x1 - x0) * a, y0, x0 + (x1 - x0) * b, y1)), c)


def studs(S, pts, r=.0043):
    for x, y in pts:
        S.disc(x, y, r * 1.2, (56, 56, 46))
        S.disc(x, y, r, (138, 138, 130))
        S.disc(x + r * .14, y + r * .18, r * .5, (172, 172, 164))
        S.bare(x, y, r * .95, 170)


def pack(p):
    """Parachute pack: olive canvas, piped edge, flap with press studs, the shoulder straps that come out over it."""
    tone = (164, 162, 122)
    S = Sheet(p, tone, 92, .4)
    w, h = p.w / 2, p.h / 2
    K = L.SOFT['pack']
    y1 = -h + K.n0                                                # where the front begins to curl over
    rng = np.random.default_rng(93)
    for _ in range(30):                                           # creases, across where the cloth turns the corners
        x, y = rng.choice([-1, 1]) * rng.normal(K.f + .02, .035), rng.uniform(-h, h)
        l, d = rng.uniform(.010, .034), rng.normal(0, .004)
        S.line([(x - l / 2, y - d), (x, y), (x + l / 2, y + d)], tuple(int(v * .90) for v in tone), .0020)
        S.line([(x - l / 2, y - d + .0016), (x, y + .0016), (x + l / 2, y + d + .0016)], tuple(int(v * 1.06) for v in tone), .0016)
    for x in (-K.f - K.r * .8, K.f + K.r * .8):                   # seams up the corners
        for e in (-.0042, .0042):
            stitch(S, [(x + e, -h), (x + e, h)], tone)
        S.line([(x, -h), (x, h)], (66, 66, 48), .0016)
    for y in (y1 + .012, y1 + .021):                              # double seam round the upper edge, piping between
        stitch(S, [(-w, y), (w, y)], tone)
    S.line([(-w, y1 + .0165), (w, y1 + .0165)], (74, 72, 52), .0052)
    S.line([(-w, y1 + .0172), (w, y1 + .0172)], (164, 160, 124), .0026)
    S.line([(-w, y1 - .012), (w, y1 - .012)], (58, 58, 44), .0018)       # lower edge of the flap
    stitch(S, [(-w, y1 - .006), (w, y1 - .006)], tone)
    studs(S, [(x, y1 - .001) for x in (-.222, -.160, -.118, .118, .160, .222)])
    straps(S, -h, h)
    S.grime(95, .30)
    v = (np.arange(S.size[1]) + .5) / S.size[1] * p.h             # the top lies in the sun, the front in the shade of the head box
    k = np.interp(v, [0, K.top + K.n1 * .3, K.top + K.n1 * .9], [.64, .69, 1.0])
    S.im = Image.fromarray(np.uint8(np.asarray(S.im, float) * k[:, None, None]))
    return S.done()


def straps(S, y0, y1):
    for x in (-.076, .076):
        S.box(x - .0245, y0, x + .0245, y1, (70, 67, 50))
        S.box(x - .0225, y0, x + .0225, y1, (174, 164, 128))
        for e in (-.0185, .0185):
            stitch(S, [(x + e, y0), (x + e, y1)], (162, 152, 118), .0040, .0008)


def back(p):
    """Cushion of the back: ribs of canvas in a plain border, shoulder straps down over it with their adjusters."""
    tone = (176, 173, 132)
    S = Sheet(p, tone, 96, .4)
    w, h = p.w / 2, p.h / 2
    K = L.SOFT['back']
    a, y0, y1 = K.f - .004, -h + .030, -h + K.n0 - .012
    ribs(S, -a, y0, a, y1, 9, tone)
    for i in range(10):
        y = y0 + (y1 - y0) * i / 9
        stitch(S, [(-a, y), (a, y)], tone, .0050, .0010)
    for x in (-a, a):
        S.line([(x, -h), (x, h)], (70, 69, 50), .0040)
        S.line([(x + .0004, -h), (x + .0004, h)], (164, 160, 124), .0020)       # piping
        stitch(S, [(x + math.copysign(.0065, x), -h), (x + math.copysign(.0065, x), h)], tone, .0050, .0010)
    y = -h + K.n0 + K.n1 * .5
    S.line([(-w, y), (w, y)], (70, 69, 50), .0050)
    S.line([(-w, y + .0006), (w, y + .0006)], (164, 160, 124), .0026)
    straps(S, -h + .060, h)
    for x in (-.076, .076):                                       # adjusters, ends of the straps
        for y in (.165, -h + .075):
            S.box(x - .0290, y - .017, x + .0290, y + .017, (44, 45, 44), r=.004)
            S.box(x - .0275, y - .0155, x + .0275, y + .0155, (160, 162, 160), (92, 94, 93), .0012, .004)
            S.box(x - .0205, y - .0050, x + .0205, y + .0050, (56, 54, 44))
            S.bare(x - .022, y + .010, .004, 180)
            S.bare(x + .022, y - .010, .004, 180)
    S.grime(98, .30)
    return S.done()


def rear(p):
    """Bulkhead behind the seat: riveted sheet with stiffeners, an access door, clips of the pipes that run up it."""
    S = Sheet(p, (104, 110, 114), 101, .4)
    w, h = p.w / 2, p.h / 2
    dark, light = (52, 55, 58), (142, 149, 153)
    for x in (-.30, -.115, .155, .33):                            # upright stiffeners: hat sections
        S.box(x - .017, -h, x + .017, h, (120, 127, 131))
        S.box(x - .017, -h, x - .011, h, light)
        S.box(x + .011, -h, x + .017, h, (74, 79, 82))
        for e in (-.024, .024):
            S.line([(x + e, -h), (x + e, h)], dark, .0012)
            S.rivets([(x + e * .86, y) for y in np.arange(-h + .015, h, .030)], .0026, (128, 134, 138))
    for y in (.150, -.040):                                       # cross member over them
        S.box(-w, y - .017, w, y + .017, (124, 131, 135))
        S.box(-w, y + .011, w, y + .017, light)
        S.box(-w, y - .019, w, y - .012, (66, 70, 73))
        S.rivets([(x, y) for x in np.arange(-w + .012, w, .028)], .0028, (134, 140, 144))
    S.box(-.080, -.012, .118, .124, (112, 118, 122), dark, .0016, .010)      # door
    for x in (-.068, .019, .106):
        for y in (0, .112):
            S.quarter(x, y, .0060)
    S.box(-.020, .040, .058, .078, (196, 192, 176), (40, 40, 40), .0010, .002)
    for i, l in enumerate((.060, .048, .056)):
        S.box(-.012, .068 - i * .010, -.012 + l, .0705 - i * .010, (70, 70, 66))
    for y in (h - .004, -h + .004):
        S.box(-w, y - .004, w, y + .004, dark)
    S.chips([(-w, .133), (0, .133), (w, .133)], 60, 102, .0030)
    S.scuff(103, 24, 22)
    S.grime(104, .28)
    return S.done()


DRAW = {'arch': arch, 'box': box, 'pad': pad, 'main': main_panel, 'mfd': mfd, 'ufc': ufc, 'slot': slot, 'sub_L': sub_l, 'sub_R': sub_r, 'ped': ped, 'con_L': console, 'con_R': console,
        'wall_L': wall, 'wall_R': wall, 'sill_L': sill, 'sill_R': sill, 'beam_L': beam, 'beam_R': beam, 'pedal': pedal, 'mirror': mirror, 'hs_L': box_side, 'hs_R': box_side, 'pack': pack, 'back': back, 'rear': rear}


def cloth(n=256):
    """Flight suit and gloves, .14 m of it, grey (it is multiplied into the crew's colours). Repeats without a seam: noise shaped in
    its frequencies is periodic. Fibres and creases run along x, which cockpit.py lays along the limb's girth."""
    rng = np.random.default_rng(5)
    fy, fx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing='ij')
    def noise(sx, sy, low=0):
        k = np.exp(-(fx / sx) ** 2 - (fy / sy) ** 2) * (np.hypot(fx, fy) > low)
        a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * k).real
        return a / a.std()
    fibre, mottle = noise(8, 26, 6), noise(7, 7)
    crease = np.exp(-np.abs(noise(1.6, 9, 2)) * 5) * np.clip(noise(3, 5) * .9, 0, 1)      # short folds that fade out at both ends
    crease -= crease.mean()
    weave = np.sin(np.arange(n) * 2 * math.pi * 64 / n)
    v = .80 + .034 * fibre + .034 * mottle - .26 * crease + .14 * np.roll(crease, 4, 0) + .018 * (weave[:, None] + weave[None, :])
    return Image.fromarray((np.clip(v, .25, 1) * 255).astype(np.uint8)).convert('RGB')


def main():
    rects, height = L.pack()
    cloth().save(os.path.join(os.path.dirname(OUT), '..', 'tex', 'f4_cockpit_cloth.jpg'), quality=88)
    A, B = Image.new('RGB', (L.ATLAS, height), GREY), Image.new('L', (L.ATLAS, height), 0)
    for name, (x, y, w, h, turned) in rects.items():
        for to, im in zip((A, B), DRAW[name](L.PLATES[name])):
            to.paste(im.transpose(Image.ROTATE_90) if turned else im, (x, y))      # turned: the plate's up points left
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    A.save(OUT)
    B.save(OUT.replace('.png', '_metal.png'))
    print('[f4 cockpit] art', A.size, os.path.getsize(OUT), 'B')


if __name__ == '__main__':
    main()
