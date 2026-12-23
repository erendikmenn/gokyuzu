"""Ships of İstanbul: vapur, passenger motors, tankers, bulk carriers, a cruise ship at Galataport, yachts in the marinas.

Run:  blender -b -P blender/landmarks_ist/ships.py [-- gemi_bogaz gemi_halic ...]   (all sites without names), then
      GEO_REGION=ist .cache/venv/bin/python tools/geo/landmarks_ist_index.py and python3 tools/geo/ist_to_tr.py
Places: blender/landmarks_ist/layout_ships.json (tools/geo/landmarks_ist_ships.py). One landmark per harbour / reach.

No textures: every part is flat vertex colour, so each site is one or two draw calls at every distance (landmarks.js
collapseLod). They stand still: moored, at anchor or in a marina (wake() is unused since the sailing ships came). Sea level = 0, base absolute.
Vapur: Paşabahçe, 73.99 x 13.71 m, 1952 (tr.wikipedia); black hull, white decks, yellow funnel with a black top. The other
sizes, all heights over the water and all liveries except the vapur's are typical for the kind (estimates).
"""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from istkit import Build, export_landmark, lin, material, mats, np, reset_scene  # noqa: E402
from lmkit import MB  # noqa: E402

LAY = json.load(open(os.path.join(HERE, 'layout_ships.json')))
NAME = {'vapur': 'Vapur', 'motor': 'Yolcu motoru', 'arabali': 'Arabalı vapur', 'deniz_otobusu': 'Deniz otobüsü', 'tanker': 'Tanker', 'dokme': 'Kuru yük gemisi',
        'konteyner': 'Konteyner gemisi', 'koster': 'Koster', 'kruvaziyer': 'Yolcu gemisi', 'romorkor': 'Römorkör', 'balikci': 'Balıkçı teknesi', 'yat': 'Yat',
        'yelkenli': 'Yelkenli', 'kayik': 'Kayık'}      # what the player reads after a collision
_C = {}


def C(h):
    if h not in _C:
        _C[h] = tuple(lin(h))
    return _C[h]


WHITE, CREAM, BLACK, GREY, RED, YEL = '#F1F2EF', '#E6DFCC', '#15181B', '#8B9093', '#8C2B22', '#E3A51E'
WOOD, NAVY, ORANGE, FOAM, WASH = '#9A7046', '#1D3557', '#D9601F', '#8FB3B6', '#D5E6E6'


def ship_mats():
    for lod in (0, 1, 2):
        M = mats(lod)
        M.setdefault('flat', material(f'ist{lod}_flat', color=(1, 1, 1), rough=0.55))
        M.setdefault('win', material(f'ist{lod}_win_emit', color=lin('#27323B'), rough=0.25, emissive=lin('#FFD59A'), emissive_strength=1.1))


class Ship:
    """Parts of one ship in its own frame: +Y forward, +X starboard, z = 0 on the water, origin amidships."""

    def __init__(self, kind, lod, rnd):
        self.L, self.B = LAY['size'][kind]
        self.lod, self.r, self.f, self.w = lod, rnd, MB(), MB()
        self.boxes, self.lights = [], []

    # ------------------------------------------------------------------ parts
    def outline(self, n, stern=0.78, fore=0.4, p=2.1, w=1.0, cut=0.0):
        """Deck outline, counter-clockwise from the starboard quarter; cut shortens the bow (rake)."""
        t = [-1, -0.55, 0.4, 0.8, 1] if n < 6 else list(np.linspace(-1, -0.5, 3)) + list(np.linspace(fore, 1, n - 3))
        half = []
        for u in t:
            b = stern + (1 - stern) * min(1, (u + 1) / 0.45) ** 0.6 if u < -0.55 else 1.0 if u <= fore else max(0.02, 1 - ((u - fore) / (1 - fore)) ** p)
            half.append((b * w * self.B / 2, u * self.L / 2 - (cut * max(0, (u - fore) / (1 - fore)) if u > fore else 0)))
        return half + [(-x, y) for x, y in reversed(half)]

    def hull(self, z, col, boot=RED, deck=WOOD, stern=0.78, fore=0.4, p=2.1, sheer=0.0, wl=0.8, band=None):
        n = {0: 11, 1: 7, 2: 5}[self.lod]
        rake = self.L * 0.035
        lv = [(-1.0, 0.9, 2 * rake, boot), (wl, 0.96, rake, boot)] + ([(z * 0.72, 0.99, rake * 0.3, col)] if band else []) + [(z, 1.0, 0.0, band or col)]
        rings = []
        for zz, w, cut, c in lv:
            O = self.outline(n, stern, fore, p, w, cut)
            top = zz == z
            rings.append([(x, y, zz + (sheer * max(0, y / (self.L / 2)) ** 2 if top else 0)) for x, y in O])
        for (A, Q), c in zip(zip(rings[:-1], rings[1:]), [q[3] for q in lv[1:]]):
            for i in range(len(A)):
                j = (i + 1) % len(A)
                self.f.quad(A[i], A[j], Q[j], Q[i], col=C(c))
        self.f.polygon(rings[-1], col=C(deck))
        self.boxes.append(((-self.B / 2, -self.L / 2, -1), (self.B / 2, self.L * 0.4, z)))

    def house(self, y0, y1, w, z0, z1, col=WHITE, front=0.0, rows=0, step=1.8, hit=True, roof=None, win=(0.55, 0.62)):
        """Deck house of width w from y0 to y1; front = depth of the rounded front; rows of windows on the sides."""
        x = w / 2
        P = [(x, y0), (x, y1 - front), (-x, y1 - front), (-x, y0)]
        if front > 0:
            P = [(x, y0), (x, y1 - front), (x * 0.62, y1), (-x * 0.62, y1), (-x, y1 - front), (-x, y0)]
        self.f.prism(P, z0, z1, top=roof is None, col=C(col))
        if roof:
            self.f.polygon([(px, py, z1) for px, py in P], col=C(roof))
        if hit:
            self.boxes.append(((-x, y0, z0), (x, y1, z1)))
        if not rows:
            return
        h = (z1 - z0) / rows
        for k in range(rows):
            a, b = z0 + h * (k + 0.5 - win[1] / 2 + 0.05), z0 + h * (k + 0.5 + win[1] / 2 + 0.05)
            ya, yb = y0 + 0.8, y1 - front - 0.8
            n = max(1, int((yb - ya) / step)) if self.lod == 0 else 1
            d = (yb - ya) / n
            for i in range(n):
                p, q = ya + d * i, ya + d * (i + (win[0] if n > 1 else 1))
                for s in (1, -1):
                    e = s * (x + 0.05)
                    Q = [(e, p, a), (e, q, a), (e, q, b), (e, p, b)]
                    self.w.quad(*(Q if s > 0 else Q[::-1]))
            if self.lod < 2:
                e = x * (0.6 if front else 0.94)
                self.w.quad((e, y1 + 0.05, a), (-e, y1 + 0.05, a), (-e, y1 + 0.05, b), (e, y1 + 0.05, b))

    def box(self, x, y, z, w, l, h, col, hit=False):
        """Box centred on (x, y) standing on z."""
        self.f.box((x - w / 2, y - l / 2, z), (x + w / 2, y + l / 2, z + h), faces='xXyYZ', col=C(col))
        if hit:
            self.boxes.append(((x - w / 2, y - l / 2, z), (x + w / 2, y + l / 2, z + h)))

    def funnel(self, y, z, r, h, col, top=BLACK, x=0.0, long=1.5):
        n = {0: 14, 1: 8, 2: 5}[self.lod]
        P = [(x + r * math.cos(a), y + r * long * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]
        self.f.prism(P, z, z + h * 0.8, top=False, col=C(col))
        self.f.prism(P, z + h * 0.8, z + h, col=C(top))
        self.boxes.append(((x - r, y - r * long, z), (x + r, y + r * long, z + h)))

    def mast(self, y, z, h, r=0.12, x=0.0, col=GREY, light=True):
        if self.lod < 2:
            self.f.beam((x, y, z), (x, y, z + h), 2 * r, 2 * r, up=(0, 1, 0), col=C(col))
        if light:
            self.lights.append(((x, y, z + h + 0.3), '#FFF1D6', 3.0))

    def wake(self):
        """Foam: loose flecks in the churned strip behind the stern, thinning out, and a thin wave from each side of the bow."""
        L, B, r = self.L, self.B, random.Random(int(self.L * 10))
        n = {0: 110, 1: 45, 2: 10}[self.lod]
        for i in range(n):
            q = (i + 0.5) / n
            y = -L * 0.47 - 2.4 * L * q ** 1.5
            half = B * (0.26 + 0.22 * q)
            x = r.uniform(-half, half) if self.lod < 2 else 0.0
            l, w = L * r.uniform(0.03, 0.09), B * r.uniform(0.03, 0.10) * (1 - 0.6 * q)
            if self.lod == 2:
                l, w = L * 0.09, B * 0.16 * (1 - q)
            sk = r.uniform(-w, w)
            self.f.quad((x - w, y - l, 0.13), (x + w * 0.4, y - l * 0.7, 0.13), (x + w + sk, y + l, 0.13), (x - w * 0.5 + sk, y + l * 0.8, 0.13),
                        col=C(WASH if q < 0.25 else FOAM))
        if self.lod < 2:            # 19 degrees from the course
            for s in (1, -1):
                pts = [(s * (B * 0.12 + a * L * 0.33), L * 0.47 - a * L, (1.3 - a) * min(1, a * 6 + 0.3) * B * 0.045) for a in np.linspace(0, 1.25, 7 if self.lod == 0 else 4)]
                for (x0, y0, w0), (x1, y1, w1) in zip(pts[:-1], pts[1:]):
                    self.f.quad_facing((x0, y0, 0.12), (x1, y1, 0.12), (x1 + s * w1, y1 + w1 * 0.3, 0.12), (x0 + s * w0, y0 + w0 * 0.3, 0.12), outward=(0, 0, 1),
                                       col=C(WASH if y0 > L * 0.1 else FOAM))

    # ------------------------------------------------------------------ kinds
    def vapur(self):
        L = self.L
        self.hull(2.4, BLACK, deck=WOOD, stern=0.7, fore=0.45, p=1.9, sheer=1.4, wl=0.7)
        self.house(-L * 0.43, L * 0.34, self.B * 0.94, 2.4, 5.1, WHITE, front=5, rows=1, step=1.7)
        self.house(-L * 0.36, L * 0.27, self.B * 0.76, 5.1, 7.7, WHITE, front=4, rows=1, step=1.7)
        self.f.prism([(5.9, -L * 0.42), (5.9, L * 0.24), (-5.9, L * 0.24), (-5.9, -L * 0.42)], 7.7, 7.9, bottom=self.lod == 0, col=C(CREAM))
        if self.lod == 0:           # the open side decks: posts between the lower and the upper roof
            for y in np.arange(-L * 0.41, L * 0.23, 3.4):
                for s in (1, -1):
                    self.box(s * 5.8, y, 5.1, 0.14, 0.14, 2.6, WHITE)
            for y in (-14, -7, 1):
                for s in (1, -1):
                    self.box(s * 4.7, y, 8.1, 1.7, 5.4, 1.1, ORANGE if y == 1 else WHITE)
        self.house(L * 0.15, L * 0.245, self.B * 0.56, 7.9, 10.4, WOOD if self.lod < 2 else WHITE, front=2, rows=1, step=1.4)
        self.funnel(-1.5, 7.9, 1.55, 7.2, YEL)
        self.mast(L * 0.13, 10.4, 7.5)
        self.mast(-L * 0.3, 7.9, 7.0)

    def motor(self):
        L, B = self.L, self.B
        self.hull(1.9, self.r.choice([WHITE, WHITE, NAVY]), deck=GREY, stern=0.85, sheer=1.0, wl=0.5)
        self.house(-L * 0.42, L * 0.27, B * 0.9, 1.9, 4.4, WHITE, front=4, rows=1, step=1.6)
        self.house(-L * 0.12, L * 0.2, B * 0.76, 4.4, 6.7, WHITE, front=2.5, rows=1, step=1.6)
        self.f.prism([(B * 0.42, -L * 0.42), (B * 0.42, -L * 0.12), (-B * 0.42, -L * 0.12), (-B * 0.42, -L * 0.42)], 6.55, 6.7, bottom=True, col=C(self.r.choice([NAVY, WHITE, '#2F6E8F'])))
        self.mast(L * 0.05, 6.7, 3.5)

    def arabali(self):
        L, B = self.L, self.B
        self.hull(3.2, NAVY, deck='#3E4245', stern=0.6, fore=0.7, p=3.0)
        for s in (1, -1):
            self.f.box((s * B * 0.5 - (0.9 if s > 0 else 0), -L * 0.33, 3.2), (s * B * 0.5 + (0 if s > 0 else 0.9), L * 0.33, 6.4), faces='xXyYZ', col=C(WHITE))
        self.house(-L * 0.26, L * 0.26, B * 0.96, 7.6, 10.2, WHITE, rows=1, step=1.8, front=2)
        self.f.box((-B * 0.48, -L * 0.3, 7.2), (B * 0.48, L * 0.3, 7.6), faces='xXyYZz', col=C(CREAM))
        self.house(-3, 4, B * 0.5, 10.2, 12.8, WHITE, front=1, rows=1, step=1.3)
        if self.lod < 2:
            for x in (-5.4, -1.8, 1.8, 5.4):
                for y in np.arange(-L * 0.36, L * 0.37, 5.6):
                    if self.r.random() < 0.8:
                        self.box(x, y, 3.2, 1.8, 4.3, 1.45, self.r.choice([WHITE, BLACK, GREY, '#A32B22', '#2B4B7A', '#B8BCBE']))
        self.funnel(-9, 10.2, 0.9, 4.5, NAVY)
        self.mast(2, 12.8, 5)

    def deniz_otobusu(self):
        L, B = self.L, self.B
        for s in (1, -1):
            self.f.prism([(s * B * 0.5, -L / 2), (s * B * 0.5, L * 0.3), (s * B * 0.36, L / 2), (s * B * 0.24, L * 0.3), (s * B * 0.24, -L / 2)][::s], -0.6, 2.2, col=C('#1F4E8C'))
        self.f.box((-B / 2, -L / 2, 2.0), (B / 2, L * 0.36, 2.4), faces='xXyYZz', col=C(WHITE))
        self.house(-L * 0.46, L * 0.38, B * 0.96, 2.4, 5.0, WHITE, front=8, rows=1, step=1.5)
        self.house(-L * 0.2, L * 0.2, B * 0.7, 5.0, 7.3, WHITE, front=4, rows=1, step=1.5)
        self.mast(L * 0.02, 7.3, 4)

    def aft_house(self, y, w, z, floors, wings, funnel):
        """Accommodation block with the bridge on top and the funnel behind it."""
        h = 2.8 * floors
        self.house(y, y + 11, w, z, z + h, WHITE, rows=floors, step=2.6, win=(0.4, 0.42))
        self.house(y + 2, y + 12, w * 0.8, z + h, z + h + 3, WHITE, rows=1, step=1.6, win=(0.85, 0.5))
        self.f.box((-wings, y + 7, z + h), (wings, y + 10, z + h + 1.1), faces='xXyYZz', col=C(WHITE))
        self.funnel(y - 5, z, 2.6, h + 2.5, funnel, long=1.3)
        self.mast(y + 6, z + h + 3, 8, 0.25)

    def tanker(self):
        L, B, z = self.L, self.B, 9.5
        self.hull(z, self.r.choice([BLACK, '#23364A', '#5A1F1C']), deck='#7B3A2D', stern=0.8, fore=0.66, p=2.4, wl=3.0)
        self.aft_house(-L * 0.42, B * 0.72, z, 5, B * 0.5, self.r.choice([YEL, NAVY, '#B0352B']))
        self.box(0, L * 0.06, z, 3.2, L * 0.72, 1.5, '#A35442')
        if self.lod < 2:
            for x in (-2.4, 2.4):
                self.f.beam((x * 1.6, -L * 0.28, z + 1.6), (x * 1.6, L * 0.4, z + 1.6), 0.7, 0.7, col=C('#B9BDBE'))
            for y in np.arange(-L * 0.24, L * 0.38, 17):
                self.box(0, y, z, B * 0.86, 1.0, 1.0, '#93503F')
            for s in (1, -1):
                self.f.beam((s * 5, L * 0.03, z), (s * 5, L * 0.03, z + 13), 1.1, 1.1, up=(0, 1, 0), col=C(WHITE))
                self.f.beam((s * 5, L * 0.03, z + 12.5), (s * 5, L * 0.03 + 15, z + 15), 0.8, 0.8, col=C(WHITE))
        self.box(0, L * 0.45, z, B * 0.42, L * 0.06, 2.2, '#7B3A2D')
        self.mast(L * 0.44, z + 2.2, 9, 0.2)

    def dokme(self):
        L, B, z = self.L, self.B, 10.0
        self.hull(z, self.r.choice(['#22405F', BLACK, '#2F5D50', '#6E231E']), deck='#6D4A3B', stern=0.8, fore=0.66, p=2.4, wl=3.4)
        self.aft_house(-L * 0.43, B * 0.76, z, 5, B * 0.5, self.r.choice(['#B0352B', NAVY, '#2F5D50']))
        lid = self.r.choice(['#7F8C86', '#8D5A43', '#6F7F8D'])
        for k in range(5):
            y = -L * 0.24 + k * L * 0.143
            self.box(0, y, z, B * 0.56, L * 0.1, 2.0, lid, hit=self.lod == 0)
            if k < 4 and self.lod < 2:
                yc = y + L * 0.0715
                self.box(0, yc, z, 2.4, 2.4, 13, YEL if lid != '#8D5A43' else WHITE)
                self.f.beam((0, yc + 1, z + 11), (0, yc + L * 0.1, z + 16.5), 1.2, 1.4, col=C(YEL if lid != '#8D5A43' else WHITE))
        self.mast(L * 0.44, z, 11, 0.2)

    def konteyner(self):
        L, B, z = self.L, self.B, 10.5
        self.hull(z, self.r.choice(['#27507A', '#1E3B2E', '#7A1F24']), deck='#5B4038', stern=0.86, fore=0.6, p=2.3, wl=3.6)
        self.aft_house(-L * 0.33, B * 0.86, z, 6, B * 0.5, NAVY)
        cols = ['#8E2F27', '#2C5C8A', '#C9702B', '#B9BEC0', '#2F6E57', '#5C6670', '#D8D5CB', '#1E6FA0']
        rows = {0: 6, 1: 3, 2: 1}[self.lod]
        y, w = -L * 0.47, B * 0.94 / rows
        while y < L * 0.41:
            if -L * 0.385 < y < -L * 0.255:
                y = -L * 0.25
                continue
            tiers = 3 + self.r.randrange(3)
            half = min(1.0, (L * 0.5 - y) / (L * 0.22))
            for i in range(rows):
                x = -B * 0.47 + w * (i + 0.5)
                if abs(x) + w / 2 > B * 0.47 * half + 0.1 and rows > 1:
                    continue
                t = max(1, tiers - self.r.randrange(2)) if self.lod < 2 else tiers
                if self.lod == 0:
                    for q in range(t):
                        self.box(x, y + 6, z + 1.2 + 2.6 * q, w - 0.15, 12.0, 2.55, self.r.choice(cols))
                else:
                    self.box(x, y + 6, z + 1.2, (w - 0.15) * (half if rows == 1 else 1), 12.0, 2.6 * t, self.r.choice(cols))
            y += 13.6
        self.boxes.append(((-B * 0.47, -L * 0.25, z), (B * 0.47, L * 0.36, z + 13)))
        self.mast(L * 0.46, z, 8, 0.2)

    def koster(self):
        L, B, z = self.L, self.B, 5.0
        self.hull(z, self.r.choice(['#1F4468', '#7A2A22', '#24543F', BLACK]), deck='#71503F', stern=0.82, fore=0.6, p=2.2, wl=1.6, sheer=1.4)
        self.aft_house(-L * 0.42, B * 0.8, z, 3, B * 0.46, self.r.choice([YEL, WHITE, '#B0352B']))
        for y in (-L * 0.09, L * 0.17):
            self.box(0, y, z, B * 0.68, L * 0.22, 1.9, self.r.choice(['#5F7D6B', '#7D8A92']))
        self.mast(L * 0.33, z, 9, 0.2)

    def kruvaziyer(self):
        L, B, z = self.L, self.B, 13.0
        self.hull(z, WHITE, boot='#2B4A6B', deck='#A98A62', stern=0.88, fore=0.5, p=2.0, wl=1.5, sheer=3.0)
        for a in ((6.0, 8.0), (9.5, 11.0)):         # portholes
            for s in (1, -1):
                e = s * (B / 2 + 0.06)
                n = 60 if self.lod == 0 else 1
                d = L * 0.7 / n
                for i in range(n):
                    p = -L * 0.45 + d * i
                    Q = [(e, p, a[0]), (e, p + d * (0.5 if n > 1 else 1), a[0]), (e, p + d * (0.5 if n > 1 else 1), a[1]), (e, p, a[1])]
                    self.w.quad(*(Q if s > 0 else Q[::-1]))
        for k in range(8):
            inset = max(0, k - 4) * 6
            self.house(-L * 0.47 + max(0, k - 5) * 9, L * 0.36 - inset - k * 1.8, B * (0.98 if k > 0 else 0.86), z + 2.8 * k, z + 2.8 * (k + 1), WHITE, front=10,
                       rows=1, step=3.0, win=(0.72, 0.6), hit=False, roof='#C9B58F' if k == 7 else None)
        top = z + 22.4
        self.boxes.append(((-B / 2, -L * 0.47, z), (B / 2, L * 0.34, top)))
        if self.lod < 2:
            for s in (1, -1):
                for y in np.arange(-L * 0.3, L * 0.22, 14):
                    self.box(s * (B / 2 - 0.4), y, z + 0.2, 3.0, 10.5, 2.4, ORANGE)
        for y in (-L * 0.02, L * 0.1):
            self.f.box((-5, y - 8, top), (5, y + 8, top + 0.2), faces='Z', col=C('#4FB3C4'))
        self.house(L * 0.17, L * 0.25, B * 0.8, top, top + 3.2, WHITE, front=5, rows=1, step=2)
        self.house(-L * 0.36, -L * 0.18, B * 0.6, top, top + 3.5, WHITE, front=5, rows=1, step=2.5)
        self.funnel(-L * 0.27, top + 3.5, 4.2, 11, '#1F4E8C', top=WHITE, long=2.0)
        self.mast(L * 0.19, top + 3.2, 10, 0.5)

    def romorkor(self):
        L, B = self.L, self.B
        self.hull(2.6, BLACK, deck='#7B3A2D', stern=0.9, fore=0.3, wl=0.8, sheer=1.6)
        self.house(-L * 0.12, L * 0.2, B * 0.62, 2.6, 5.2, CREAM, front=1.5, rows=1, step=1.6)
        self.house(-L * 0.02, L * 0.17, B * 0.5, 5.2, 7.8, WHITE, front=1.5, rows=1, step=1.2, win=(0.8, 0.5))
        self.funnel(-L * 0.07, 5.2, 0.7, 3.6, YEL)
        self.mast(L * 0.05, 7.8, 5)

    def balikci(self):
        L, B = self.L, self.B
        self.hull(1.8, self.r.choice(['#2C6CA3', WHITE, '#2F6E57', '#B0452E']), deck='#8E7B62', stern=0.8, fore=0.2, sheer=1.7, wl=0.5)
        self.house(-L * 0.02, L * 0.2, B * 0.55, 1.8, 4.4, WHITE, front=1, rows=1, step=1.2)
        if self.lod < 2:
            self.box(0, -L * 0.28, 1.8, B * 0.6, L * 0.2, 0.9, '#4C5F43')
        self.mast(-L * 0.06, 1.8, 7.5, 0.13)

    def yat(self):
        L, B = self.L * self.r.uniform(0.75, 1.35), self.B
        self.L = L
        self.hull(1.3, self.r.choice([WHITE, WHITE, WHITE, NAVY]), boot='#2B3440', deck='#C9B490', stern=0.9, fore=0.1, p=1.8, wl=0.15, sheer=0.7)
        if self.lod < 2:
            self.house(-L * 0.2, L * 0.2, B * 0.68, 1.3, 2.5, WHITE, front=2.2, rows=1, step=9, win=(1, 0.5), hit=False)
            self.house(-L * 0.18, L * 0.02, B * 0.56, 2.5, 3.3, self.r.choice([WHITE, CREAM, NAVY]), front=0.8, hit=False)
        else:
            self.box(0, 0, 1.3, B * 0.6, L * 0.4, 1.6, WHITE)

    def yelkenli(self):
        L, B = self.L * self.r.uniform(0.8, 1.3), self.B
        self.L = L
        self.hull(1.1, self.r.choice([WHITE, WHITE, WHITE, '#24405E']), boot='#2B3440', deck='#C7AD84', stern=0.7, fore=0.0, p=1.7, wl=0.15, sheer=0.3)
        if self.lod == 0:
            self.house(-L * 0.1, L * 0.18, B * 0.5, 1.1, 1.6, WHITE, front=1, hit=False)
        self.f.beam((0, L * 0.08, 1.1), (0, L * 0.08, 1.1 + L * 1.15), 0.2, 0.2, up=(0, 1, 0), col=C('#D9DCDC'), caps=False)
        self.f.beam((0, L * 0.06, 2.3), (0, -L * 0.3, 2.3), 0.35, 0.35, col=C(self.r.choice(['#26456B', CREAM, '#7A2A22'])), caps=False)

    def kayik(self):
        self.hull(0.7, self.r.choice([WHITE, '#2C6CA3', '#B0452E', '#2F6E57']), boot='#6B4A36', deck='#9C7C58', stern=0.6, fore=0.0, p=1.8, wl=0.1, sheer=0.4)


def build(cid, lod):
    s = LAY['sites'][cid]
    b = Build(cid, s['name'], lod)
    ox, oz = s['origin']['x'], s['origin']['z']
    for k, (kind, x, z, hdg, wake) in enumerate(s['ships']):
        q = Ship(kind, lod, random.Random(1000 * len(cid) + 37 * k + ord(cid[5])))     # the same ship at every distance
        getattr(q, kind)()
        top = max(v[2] for v in q.f.v)
        assert top <= LAY['top'][kind], f'{kind} is {top:.1f} m high: update TOP in landmarks_ist_ships.py'
        if wake:
            q.wake()
        a = -math.radians(hdg)
        off = (x - ox, -(z - oz), 0.0)
        for key, mb in (('flat', q.f), ('win', q.w)):
            if len(mb):
                b[key].merge(mb, off, a)
        if not b.meta:
            continue
        c, n = math.cos(a), math.sin(a)
        P = lambda p: (p[0] * c - p[1] * n + off[0], p[0] * n + p[1] * c + off[1], p[2])      # noqa: E731, B023
        small = q.L < 30
        for lo, hi in q.boxes[:1] if small else q.boxes:
            m = P([(lo[i] + hi[i]) / 2 for i in range(3)])
            h = [(hi[i] - lo[i]) / 2 for i in range(3)]
            b.meta.box([m[i] - h[i] for i in range(3)], [m[i] + h[i] for i in range(3)], NAME[kind], a)
        for p, col, size in q.lights if not small else []:
            b.meta.light(P(p), col, size, kind='lamp')
        if wake and not small:      # side lights
            for sx, col in ((1, '#28FF6A'), (-1, '#FF3020')):
                b.meta.light(P((sx * q.B / 2, q.L * 0.18, 6.0)), col, 2.2, kind='lamp')
    return b


def main():
    reset_scene()
    ship_mats()
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(LAY['sites'])
    for cid in names:
        s = LAY['sites'][cid]
        export_landmark(cid, s['name'], lambda lod, c=cid: build(c, lod), (s['origin']['x'], s['origin']['z']), 0.0, base='absolute',
                        dists=(1300, 3600), draco_bits=17)


if __name__ == '__main__':
    main()
