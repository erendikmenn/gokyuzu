"""F-22 cockpit texture sources (project venv: .venv/bin/python blender/aircraft/f22/textures.py [cockpit] [displays]).

Writes into assets/aircraft/f22/src/ (build inputs, not shipped):
  cockpit_art.png   4096^2 art atlas (panel facets with display bezels + labels, ICP, consoles, side walls, seat,
                    placards, colour patches).  The Blender build bakes it (with ambient occlusion / soft interior
                    light) into the shipped cockpit texture.
  cockpit_props.png wear, roughness and metal of the same atlas (blender/common/ck_finish.py)
  key_light.png     backlight of the white keys, for the emission map
  cloth.png         weave of the flight suit and the gloves (blender/common/crew_dress.py)
  disp_*.png        render-only display pages (Cycles renders; the game draws live avionics instead)
Layout (positions of every display, control and label) comes from cklayout.py so art and geometry line up.
"""
import os
import sys
import math
import json
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cklayout as L  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(REPO, 'assets', 'aircraft', 'f22', 'src')
os.makedirs(OUT, exist_ok=True)

FONTS = {
    'b': '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
    'r': '/System/Library/Fonts/Supplemental/Arial.ttf',
    'n': '/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf',
    'd': '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf',
}
_fc = {}


def font(size, kind='n'):
    key = (int(size), kind)
    if key not in _fc:
        for p in (FONTS.get(kind), FONTS['b']):
            try:
                _fc[key] = ImageFont.truetype(p, max(6, int(size)))
                break
            except (OSError, TypeError):
                continue
        else:
            _fc[key] = ImageFont.load_default()
    return _fc[key]


CONTROLS = []               # (region, u, v, kind) in region metres -> cockpit_controls.json (3-D knobs/toggles)
LBL = (226, 228, 220)       # placard white (engraved, backlit look)
LBL_DIM = (150, 152, 148)
PANEL = (27, 30, 34)
PANEL2 = (36, 40, 44)
EDGE = (13, 14, 15)


class Region:
    """Draw in metres inside an atlas region: (u, v) with u right, v up, origin bottom-left."""

    def __init__(self, img, name):
        self.name = name
        self.img = img
        self.d = ImageDraw.Draw(img)
        (self.x0, self.y0, self.x1, self.y1), (self.wm, self.hm) = L.ART_REGIONS[name]
        self.sx = (self.x1 - self.x0) / self.wm
        self.sy = (self.y1 - self.y0) / self.hm
        self.mirror = name == 'lcon'       # drawn front to back like the right one, stored back to front: its lettering is
        # read from the seat, with the outboard side up

    def P(self, u, v):
        return (self.x0 + (self.wm - u if self.mirror else u) * self.sx, self.y1 - v * self.sy)

    def rect(self, u0, v0, u1, v1, fill=None, outline=None, width=1, radius=0):
        a, b = self.P(u0, v1)
        c, e = self.P(u1, v0)
        a, c = min(a, c), max(a, c)
        if radius:
            self.d.rounded_rectangle((a, b, c, e), radius=radius * self.sx, fill=fill, outline=outline, width=width)
        else:
            self.d.rectangle((a, b, c, e), fill=fill, outline=outline, width=width)

    def circle(self, u, v, r, fill=None, outline=None, width=1):
        x, y = self.P(u, v)
        R = r * self.sx
        self.d.ellipse((x - R, y - R, x + R, y + R), fill=fill, outline=outline, width=width)

    def line(self, pts, fill, width_m):
        self.d.line([self.P(*p) for p in pts], fill=fill, width=max(1, int(round(width_m * self.sx))))

    def text(self, u, v, s, h_m, fill=LBL, kind='n', anchor='mm'):
        f = font(h_m * self.sy * 1.35, kind)
        self.d.text(self.P(u, v), s, fill=fill, font=f, anchor=anchor)

    def fill(self, col):
        self.d.rectangle((self.x0, self.y0, self.x1, self.y1), fill=col)


# ------------------------------------------------------------------------------------------------ elements
def fastener(R, u, v, r=0.0032):
    R.circle(u, v, r, fill=(62, 64, 67), outline=(8, 8, 8), width=1)
    x, y = R.P(u, v)
    k = r * R.sx * 0.6
    R.d.line((x - k, y, x + k, y), fill=(12, 12, 12), width=1)


def subpanel(R, u0, v0, u1, v1, tone=PANEL2, fast=True):
    R.rect(u0, v0, u1, v1, fill=tone, outline=EDGE, width=3)
    R.rect(u0 + 0.0025, v0 + 0.0025, u1 - 0.0025, v1 - 0.0025, outline=(46, 49, 51), width=2)
    if fast:
        m = 0.008
        for (u, v) in ((u0 + m, v0 + m), (u1 - m, v0 + m), (u0 + m, v1 - m), (u1 - m, v1 - m)):
            fastener(R, u, v)


def toggle(R, u, v, label, guard=False, pos=None, size=0.0062):
    CONTROLS.append((R.name, u, v, 'toggle_g' if guard else 'toggle'))
    R.circle(u, v, 0.0095, fill=(14, 14, 15), outline=(92, 94, 96), width=2)
    if guard:
        R.rect(u - 0.015, v - 0.017, u + 0.015, v + 0.017, fill=(120, 24, 20), outline=(168, 40, 34), width=3, radius=0.004)
    R.text(u, v + 0.0225, label, size)
    if pos:
        R.text(u, v - 0.021, pos, size * 0.8, LBL_DIM)


def knob(R, u, v, label, r=0.011, ticks=('OFF', '', '', '', 'BRT'), size=0.0062):
    CONTROLS.append((R.name, u, v, 'knob' if r > 0.008 else 'knob_s'))
    for k, t in enumerate(ticks):
        a = math.radians(225 - k * 270 / max(1, len(ticks) - 1))
        R.line([(u + r * 1.22 * math.cos(a), v + r * 1.22 * math.sin(a)),
                (u + r * 1.48 * math.cos(a), v + r * 1.48 * math.sin(a))], LBL, 0.0011)
        if t:
            R.text(u + r * 2.05 * math.cos(a), v + r * 1.75 * math.sin(a), t, size * 0.62, LBL_DIM)
    R.circle(u, v, r * 1.08, fill=(12, 12, 13))
    R.text(u, v + r + 0.0115, label, size)


def button(R, u, v, label, col=(120, 205, 140), w=0.024, h=0.016):
    CONTROLS.append((R.name, u, v, 'button'))
    R.rect(u - w / 2, v - h / 2, u + w / 2, v + h / 2, fill=(17, 18, 19), outline=(84, 86, 88), width=2)
    R.text(u, v, label, h * 0.40, col)


def facet_uv(facet, u, w):
    """Facet coordinates -> art-region metres (image x = pilot's left -> right)."""
    u0, u1, w0, w1 = L.facet_range(facet)
    if facet == 'L':
        return (u1 - u, w - w0)
    return (u - u0, w - w0)


# ------------------------------------------------------------------------------------------------ panel
def dirt(R, amount, seed=1):
    """Paint that has been cleaned for years: faint broad stains and rubbed streaks, laid over the finished region."""
    rng = np.random.default_rng(seed)
    w, h = R.x1 - R.x0, R.y1 - R.y0
    box = (R.x0, R.y0, R.x1, R.y1)
    low = Image.fromarray(np.uint8(rng.uniform(0, 255, (max(2, h // 60), max(2, w // 60))))).resize((w, h), Image.Resampling.BICUBIC)
    k = 1 + amount * (np.asarray(low, np.float32) / 127.5 - 1)
    a = np.asarray(R.img.crop(box), np.float32) * k[..., None]
    R.img.paste(Image.fromarray(np.uint8(a.clip(0, 255))), box)
    R.d = ImageDraw.Draw(R.img)


def draw_panels(img):
    for facet, reg in (('C', 'pan_C'), ('L', 'pan_L'), ('R', 'pan_R'), ('K', 'pan_K')):
        R = Region(img, reg)
        R.fill(PANEL)
        u0, u1, w0, w1 = L.facet_range(facet)
        W, H = u1 - u0, w1 - w0
        for name, (f, u, w, aw, ah) in L.DISPLAYS.items():
            if f == facet:
                cu, cv = facet_uv(facet, u, w)
                m = L.BEZEL['pmfd' if 'pmfd' in name else 'ufd' if 'ufd' in name else 'smfd']
                R.rect(cu - aw / 2 - m, cv - ah / 2 - m, cu + aw / 2 + m, cv + ah / 2 + m, fill=(22, 23, 25))
                if 'ufd' not in name:
                    marks(R, cu, cv, aw, ah, m)
        if facet == 'L':       # (art u = WING_W - u': left edge of the picture = outboard)
            subpanel(R, 0.006, 0.300, 0.144, 0.372)
            toggle(R, 0.032, 0.338, 'MASTER ARM', guard=True, pos='SIM', size=0.0048)
            button(R, 0.072, 0.340, 'FIRE', (236, 70, 58), 0.026, 0.020)
            button(R, 0.102, 0.340, 'OVHT', (236, 160, 46), 0.026, 0.020)
            button(R, 0.129, 0.340, 'APU', (236, 160, 46), 0.022, 0.020)
            R.text(0.100, 0.318, 'EXT      TEST', 0.0044, LBL_DIM)
            # gear panel outboard of the SMFD: the handle's slot, three lamps, the horn button
            subpanel(R, 0.004, 0.090, 0.088, 0.290)
            R.text(0.046, 0.276, 'LDG GEAR', 0.0064)
            for k in range(3):
                R.circle(0.026 + k * 0.020, 0.258, 0.0060, fill=(30, 128, 58), outline=(8, 8, 8), width=2)
            R.text(0.070, 0.222, 'UP', 0.0062)
            R.text(0.070, 0.150, 'DN', 0.0062)
            R.rect(0.030, 0.128, 0.052, 0.236, fill=(7, 7, 8), outline=(92, 94, 96), width=2, radius=0.004)
            button(R, 0.046, 0.106, 'HORN', (200, 200, 190), 0.032, 0.015)
        if facet == 'R':
            f, u, w, aw, ah = L.SFD
            cu, cv = facet_uv('R', u, w)
            R.rect(cu - aw / 2 - 0.012, cv - ah / 2 - 0.012, cu + aw / 2 + 0.012, cv + ah / 2 + 0.012, fill=(20, 21, 22))
            subpanel(R, 0.210, 0.090, 0.296, 0.310)
            knob(R, 0.232, 0.274, 'HUD', 0.008, ('OFF', '', 'DAY'), 0.0050)
            knob(R, 0.274, 0.274, 'BRT', 0.008, ('', '', ''), 0.0050)
            toggle(R, 0.232, 0.212, 'ANTI SKID', pos='OFF', size=0.0046)
            toggle(R, 0.274, 0.212, 'LDG LT', pos='TAXI', size=0.0046)
            toggle(R, 0.253, 0.140, 'HOOK', guard=True, pos='DN', size=0.0054)
        for (cu, cv) in ((0.010, 0.012), (W - 0.010, 0.012)):
            fastener(R, cu, cv)
        dirt(R, 0.10, ord(facet))


def marks(R, u, v, aw, ah, m):
    """Raised grey line round the glass and dashes between the keys (cockpit_ground.jpg)."""
    n = L.OSB_N
    for k in range(n - 1):
        t = ((k + 1) / n - 0.5) * 0.9
        for a, b in (((u + t * aw, v + ah / 2 + m * .35), (u + t * aw, v + ah / 2 + m * .65)), ((u + t * aw, v - ah / 2 - m * .35), (u + t * aw, v - ah / 2 - m * .65)),
                     ((u - aw / 2 - m * .35, v + t * ah), (u - aw / 2 - m * .65, v + t * ah)), ((u + aw / 2 + m * .35, v + t * ah), (u + aw / 2 + m * .65, v + t * ah))):
            R.line([a, b], (112, 114, 112), 0.0010)


def draw_icp(img):
    R = Region(img, 'icp')
    R.fill((24, 25, 27))
    W, H = L.ICP[3], L.ICP[4]
    ink = (12, 12, 12)
    top = ['COM\n1', 'COM\n2', 'NAV', 'STPT', 'ALT', 'IFF', 'LIST', 'MRK', 'SWAP']
    kw = 0.0165
    for k, t in enumerate(top):
        u, v = 0.011 + k * (W - 0.022) / 8, H - 0.016
        R.rect(u - 0.0095, v - 0.0095, u + 0.0095, v + 0.0095, fill=(9, 9, 10))
        R.rect(u - kw / 2, v - kw / 2, u + kw / 2, v + kw / 2, fill=L.PATCHES['key'])
        for j, ln in enumerate(t.split('\n')):
            R.text(u, v + (0.0035 if '\n' in t else 0) - j * 0.007, ln, 0.0050, ink, 'b')
    for k, t in enumerate(['1', '2', '3', '4', '5', '6', '7', '8', '9', 'RCL', '0', 'ENT']):
        u, v = 0.018 + (k % 3) * 0.024, H - 0.043 - (k // 3) * 0.022
        R.rect(u - 0.0095, v - 0.0095, u + 0.0095, v + 0.0095, fill=(9, 9, 10))
        R.rect(u - kw / 2, v - kw / 2, u + kw / 2, v + kw / 2, fill=L.PATCHES['key'])
        R.text(u, v, t, 0.0092 if len(t) < 2 else 0.0052, ink, 'b')
    u0, u1, v0, v1 = L.ICP_WIN
    R.rect(u0 - 0.002, v0 - 0.002, u1 + 0.002, v1 + 0.002, fill=(5, 6, 6))
    dirt(R, 0.07, 5)


def module(R, u0, w, title, items):
    """One Dzus-fastened control module, its lettering read from the seat."""
    Hm = R.hm
    R.rect(u0, 0.010, u0 + w, Hm - 0.010, fill=PANEL2, outline=(12, 13, 14), width=3)
    R.rect(u0 + 0.004, 0.014, u0 + w - 0.004, Hm - 0.014, outline=(48, 51, 53), width=2)
    for u in (u0 + 0.010, u0 + w - 0.010):
        for v in (0.021, Hm - 0.021):
            fastener(R, u, v, 0.0042)
    R.rect(u0 + 0.022, Hm - 0.031, u0 + w - 0.022, Hm - 0.015, fill=(12, 13, 14))
    R.text(u0 + w / 2, Hm - 0.023, title, 0.0088)
    for k, (kind, lab, pos) in enumerate(items):
        uu, vv = u0 + w * (k % 2 * 0.48 + 0.26), Hm - 0.078 - (k // 2) * 0.074
        if kind in 'tg':
            toggle(R, uu, vv, lab, guard=kind == 'g', pos=pos)
        elif kind == 'k':
            knob(R, uu, vv, lab)
        else:
            button(R, uu, vv, lab, w=0.032, h=0.020)


def draw_console(img, reg, side):
    """Console top: u along s (front -> back), v across (inboard -> outboard)."""
    R = Region(img, reg)
    R.fill((20, 21, 23))
    Hm = R.hm
    if side == 'L':
        s0, s1 = (s - L.CON_S[0] for s in L.THR_SLOT_S)
        v = abs(L.THROTTLE[0]) - L.CON_X[0]
        R.rect(0.004, 0.010, 0.334, Hm - 0.010, fill=(27, 29, 31), outline=(12, 13, 14), width=3)
        R.rect(s0, v - 0.034, s1, v + 0.034, fill=(6, 6, 7))
        for k in range(12):
            uu = s0 + 0.008 + (s1 - s0 - 0.016) * k / 11
            R.line([(uu, v + 0.041), (uu, v + (0.052 if k % 3 == 0 else 0.047))], LBL, 0.0012)
        for uu, t in ((s0 + 0.018, 'MAX'), (s0 + 0.085, 'MIL'), (s1 - 0.075, 'IDLE'), (s1 - 0.012, 'OFF')):
            R.text(uu, v + 0.061, t, 0.0078)
        R.text(0.170, 0.031, 'THROTTLE FRICTION', 0.0066)
        for u in (0.018, 0.318):
            fastener(R, u, 0.022, 0.0042), fastener(R, u, Hm - 0.022, 0.0042)
        R.text(0.170, Hm - 0.030, 'FLAPS  AUTO      SPD BRK', 0.0066, LBL_DIM)
    else:
        v, sc = L.STICK[0] - L.CON_X[0], L.STICK[1] - L.CON_S[0]
        R.rect(0.004, 0.010, 0.518, Hm - 0.010, fill=(27, 29, 31), outline=(12, 13, 14), width=3)
        R.circle(sc, v, 0.058, fill=(10, 10, 11), outline=(78, 80, 82), width=3)
        R.text(0.225, Hm - 0.034, 'TRIM', 0.0076)
        R.text(0.225, Hm - 0.058, 'ROLL  L  R', 0.0056, LBL_DIM)
        for u in (0.018, 0.196, 0.502):
            fastener(R, u, 0.022, 0.0042), fastener(R, u, Hm - 0.022, 0.0042)
    for u0, w, title, items in L.CONSOLES[side]:
        module(R, u0, w, title, items)
    dirt(R, 0.12, 31 if side == 'L' else 47)


def draw_walls(img):
    grey, ink = (70, 77, 82), (206, 208, 202)
    R = Region(img, 'breakers')
    R.fill((52, 57, 61))
    R.text(0.165, 0.112, 'CIRCUIT BREAKERS', 0.0062)
    names = ['FCS', 'CNI', 'IFF', 'ECS', 'HUD', 'LTS', 'GEN', 'OBOGS', 'TRIM', 'SMS', 'RDR', 'EW', 'INS', 'FUEL', 'GEAR', 'HYD', 'APU', 'ICAW', 'VMS', 'BATT', 'SEAT', 'CTR']
    for row in range(3):
        R.line([(0.012, 0.0785 - row * 0.032), (0.318, 0.0785 - row * 0.032)], (92, 96, 98), 0.0008)
        for k in range(11):
            cu, cv = 0.024 + k * 0.0282, 0.089 - row * 0.032
            CONTROLS.append(('breakers', cu, cv, 'breaker'))
            R.circle(cu, cv, 0.0070, fill=(12, 12, 13), outline=(104, 106, 108), width=2)
            R.text(cu, cv - 0.0135, names[(row * 7 + k) % len(names)], 0.0048)
    R = Region(img, 'service')
    R.fill(grey)
    R.rect(0.020, 0.080, 0.110, 0.108, fill=(150, 152, 147), outline=(20, 20, 20), width=2)
    for k, t in enumerate(('G-SUIT / OBOGS', 'SERVICE PRESSURE 35 - 45 PSI', 'DISCONNECT BEFORE EGRESS')):
        R.text(0.065, 0.1015 - k * 0.0080, t, 0.0048 if k == 0 else 0.0036, (26, 26, 28), 'b')
    R.text(0.160, 0.100, 'GND TEST', 0.0052, ink)
    for k in range(3):
        R.circle(0.140 + k * 0.020, 0.084, 0.0062, fill=(16, 17, 18), outline=(120, 124, 126), width=2)
    R.text(0.052, 0.046, 'CANOPY JETT', 0.0066, ink)
    R.text(0.052, 0.036, 'PULL', 0.0060, (222, 178, 40), 'b')
    R = Region(img, 'connect')
    R.fill(grey)
    for cu, t in ((0.040, 'OXYGEN'), (0.105, 'COMM'), (0.170, 'G-VALVE')):
        R.text(cu, 0.103, t, 0.0056, ink)
    R.text(0.214, 0.060, 'TEST', 0.0056, ink)
    R.line([(0.006, 0.112), (0.234, 0.112)], (92, 96, 98), 0.0008)
    for reg in ('breakers', 'service', 'connect'):
        R = Region(img, reg)
        for u in (0.007, R.wm - 0.007):
            for v in (0.007, R.hm - 0.007):
                fastener(R, u, v, 0.0040)
        dirt(R, 0.16, len(reg))
    R = Region(img, 'rail_L')
    R.fill(L.PATCHES['black'])
    R.rect(0.002, 0.002, R.wm - 0.002, R.hm - 0.002, outline=(150, 152, 146), width=3)
    R.text(0.0400, 0.0093, 'CANOPY RAIL', 0.0050, LBL, 'b')
    R.text(0.0890, 0.0093, 'NO STEP', 0.0050, (214, 170, 48), 'b')
    R = Region(img, 'rail_R')
    R.fill(L.PATCHES['black'])
    R.rect(0.0015, 0.0015, R.wm - 0.0015, R.hm - 0.0015, outline=(206, 206, 198), width=5)
    R.text(0.022, 0.0205, 'CANOPY', 0.0050, LBL, 'b')
    R.text(0.022, 0.0115, 'SWITCH', 0.0050, LBL, 'b')
    R.text(0.074, 0.0240, 'UP', 0.0050)
    R.text(0.074, 0.0080, 'DN', 0.0050)
    R = Region(img, 'eject')
    R.fill((206, 158, 22))
    R.text(R.wm / 2, 0.0195, 'EMERGENCY', 0.0092, (20, 20, 20), 'b')
    R.text(R.wm / 2, 0.0075, 'CANOPY RELEASE', 0.0074, (20, 20, 20), 'b')
    R = Region(img, 'chart')
    R.fill((150, 146, 128))
    rnd = random.Random(6)
    for k in range(9):
        r = rnd.uniform(0.010, 0.030)
        a, b = rnd.uniform(r, R.wm - r), rnd.uniform(r, R.hm - r)
        R.circle(a, b, r, fill=[(178, 190, 150), (160, 186, 196), (206, 178, 132)][k % 3])
    for k in range(7):
        R.line([(0, k * 0.02), (R.wm, k * 0.02)], (120, 124, 130), 0.0006)
        R.line([(k * 0.02, 0), (k * 0.02, R.hm)], (120, 124, 130), 0.0006)
    R.line([(0.01, 0.02), (0.05, 0.07), (0.11, 0.10)], (176, 40, 92), 0.0016)
    R.rect(0, R.hm - 0.046, R.wm, R.hm, fill=(26, 44, 74))                     # the cover, all that looks out of the pocket
    R.rect(0, R.hm - 0.0475, R.wm, R.hm - 0.046, fill=(170, 40, 36))
    R.text(R.wm / 2, R.hm - 0.013, 'TPC F-3C', 0.0125, (216, 214, 200), 'b')
    R.text(R.wm / 2, R.hm - 0.029, 'TACTICAL PILOTAGE CHART', 0.0056, (190, 192, 186), 'b')
    R.text(R.wm / 2, R.hm - 0.038, '1:500 000', 0.0050, (190, 192, 186))
    R = Region(img, 'master')
    R.fill((14, 14, 15))
    for u0, col, t in ((0.0015, (98, 20, 17), 'WARN'), (0.0270, (118, 76, 16), 'CAUT')):       # unlit lenses behind a grid
        R.rect(u0, 0.0015, u0 + 0.0235, 0.0219, fill=col)
        for k in range(1, 6):
            R.line([(u0 + k * 0.0039, 0.0015), (u0 + k * 0.0039, 0.0219)], tuple(int(c * .55) for c in col), 0.0006)
        R.text(u0 + 0.01175, 0.0150, 'MASTER', 0.0036, (232, 214, 196), 'b')
        R.text(u0 + 0.01175, 0.0080, t, 0.0044, (232, 214, 196), 'b')


def draw_misc(img):
    R = Region(img, 'seat')
    R.fill((56, 60, 48))
    for k in range(13):
        R.line([(0, k * 0.04), (R.wm, k * 0.04)], (40, 43, 34), 0.004)
        R.line([(0, k * 0.04 + 0.006), (R.wm, k * 0.04 + 0.006)], (74, 78, 64), 0.0012)
    for k in range(9):
        R.line([(k * 0.06, 0), (k * 0.06, R.hm)], (47, 51, 40), 0.002)
    dirt(R, 0.18, 3)
    R = Region(img, 'headbox')
    R.fill((25, 27, 26))
    R.rect(0.04, 0.16, R.wm - 0.04, 0.29, fill=(18, 18, 18))
    R.text(R.wm / 2, 0.26, 'WARNING', 0.018, (236, 190, 30), 'b')
    R.text(R.wm / 2, 0.225, 'EJECTION SEAT', 0.012, (230, 230, 220), 'b')
    R.text(R.wm / 2, 0.195, 'ACES II', 0.012, (230, 230, 220), 'b')
    R.rect(0.01, 0.01, R.wm - 0.01, R.hm - 0.01, outline=(14, 15, 15), width=5)
    x0, y0, x1, y1 = L.ART_REGIONS['stripe'][0]
    st = Image.new('RGB', (x1 - x0, y1 - y0), (18, 18, 18))
    sd = ImageDraw.Draw(st)
    for k in range(-80, x1 - x0 + 80, 64):
        sd.polygon([(k, y1 - y0), (k + 32, y1 - y0), (k + 32 + 80, 0), (k + 80, 0)], fill=(214, 168, 24))
    img.paste(st, (x0, y0))
    for reg, col, seed in (('deck', (30, 32, 34), 2), ('floor', (92, 101, 109), 3), ('bulk', (70, 77, 83), 4)):
        R = Region(img, reg)
        R.fill(col)
        rnd = random.Random(seed)
        for k in range(1800):
            u, v = rnd.uniform(0, R.wm), rnd.uniform(0, R.hm)
            c = rnd.randint(-6, 6)
            R.circle(u, v, 0.002, fill=tuple(max(0, x + c) for x in col))
        for k in range(4):
            fastener(R, 0.05 + k * 0.12, 0.03)
            fastener(R, 0.05 + k * 0.12, R.hm - 0.03)


def draw_props():
    """Wear, roughness, metal (0..255) for every region and patch of the atlas."""
    size = L.ART // 4
    img = Image.new('RGB', (size, size), tuple(round(255 * x) for x in L.FINISH_ART))
    d = ImageDraw.Draw(img)
    box = lambda r, m=0: tuple(round(x / 4) for x in (r[0] - m, r[1] - m, r[2] + m, r[3] + m))
    for name, finish in L.FINISH_REGION.items():
        d.rectangle(box(L.ART_REGIONS[name][0]), fill=tuple(round(255 * x) for x in finish))
    for name, (_, wear, rough, metal) in L.FINISH.items():
        d.rectangle(box(L.patch_rect(name), 8), fill=tuple(round(255 * x) for x in (wear, rough, metal)))
    img.save(os.path.join(OUT, 'cockpit_props.png'))


def make_cockpit_art():
    CONTROLS.clear()
    img = Image.new('RGB', (L.ART, L.ART), (30, 32, 34))
    draw_panels(img)
    draw_icp(img)
    draw_console(img, 'lcon', 'L')
    draw_console(img, 'rcon', 'R')
    draw_walls(img)
    draw_misc(img)
    d = ImageDraw.Draw(img)
    for name, col in L.PATCHES.items():
        x0, y0, x1, y1 = L.patch_rect(name)
        d.rectangle((x0 - 8, y0 - 8, x1 + 8, y1 + 8), fill=col)
    img = img.filter(ImageFilter.GaussianBlur(0.5))
    img.save(os.path.join(OUT, 'cockpit_art.png'))
    draw_props()
    import subprocess
    subprocess.run([sys.executable, os.path.join(REPO, 'blender', 'common', 'crew_cloth.py'), os.path.join(OUT, 'cloth.png')], check=True)
    light = Image.new('RGB', (L.KEYLIGHT, L.KEYLIGHT))
    light.paste((132, 136, 128), (L.KEYLIGHT // 2, 0, L.KEYLIGHT, L.KEYLIGHT // 2))       # it shows at night only
    light.save(os.path.join(OUT, 'key_light.png'))
    with open(os.path.join(OUT, 'cockpit_controls.json'), 'w') as f:
        json.dump(CONTROLS, f)


# ================================================================================================
# render-only display pages (Cycles renders; the game draws live avionics instead)
# ================================================================================================
def make_display_pages(out=OUT):
    G_ = (60, 255, 110)
    W_ = (235, 240, 235)
    C_ = (90, 220, 255)
    Y_ = (255, 220, 60)
    R_ = (255, 70, 60)

    def tsd(size=1024):
        im = Image.new('RGB', (size, size), (4, 6, 9))
        d = ImageDraw.Draw(im)
        cx, cy = size / 2, size * 0.66
        for r in (0.2, 0.4, 0.6):
            R = r * size
            d.arc((cx - R, cy - R, cx + R, cy + R), 0, 360, fill=(40, 60, 170), width=3)
        d.polygon([(cx - 150, cy - 520), (cx + 150, cy - 520), (cx + 30, cy - 40), (cx - 30, cy - 40)], outline=W_)
        d.polygon([(cx, cy - 26), (cx - 16, cy + 18), (cx, cy + 8), (cx + 16, cy + 18)], fill=W_)
        for (x, y, col) in ((0.36, 0.34, C_), (0.58, 0.28, C_), (0.52, 0.46, G_), (0.3, 0.2, R_)):
            X, Yp = x * size, y * size
            d.polygon([(X, Yp + 18), (X - 14, Yp - 10), (X + 14, Yp - 10)], outline=col, width=3)
            d.line((X, Yp - 10, X, Yp - 40), fill=col, width=3)
        d.text((60, 40), '349/111 BE', fill=(255, 80, 230), font=font(34))
        d.text((size - 180, 60), '80', fill=W_, font=font(40))
        d.rectangle((2, 2, size - 3, size - 3), outline=(40, 50, 60), width=4)
        return im

    def sms(size=768):
        im = Image.new('RGB', (size, size), (4, 6, 8))
        d = ImageDraw.Draw(im)
        d.text((size * 0.08, 60), 'MENU', fill=G_, font=font(34))
        d.rectangle((size * 0.28, size * 0.34, size * 0.72, size * 0.42), outline=G_, width=3)
        d.text((size * 0.31, size * 0.35), 'AIM-120C--READY', fill=G_, font=font(34))
        d.polygon([(size * 0.2, size * 0.6), (size * 0.5, size * 0.52), (size * 0.8, size * 0.6), (size * 0.5, size * 0.72)],
                  outline=G_)
        for k in range(6):
            x = size * (0.32 + k * 0.07)
            d.rectangle((x, size * 0.58, x + 26, size * 0.64), outline=G_, width=2)
        d.text((size * 0.06, size * 0.86), 'AUTO\nUNCAGE', fill=G_, font=font(26))
        d.text((size * 0.8, size * 0.86), 'EXCH\nPROG', fill=G_, font=font(26))
        d.rectangle((2, 2, size - 3, size - 3), outline=(40, 50, 60), width=4)
        return im

    def ufd(w=384, h=512):
        im = Image.new('RGB', (w, h), (3, 7, 5))
        d = ImageDraw.Draw(im)
        lines = ['COM1  243.000', 'COM2  251.250', 'NAV   TCN 35X', 'IFF   M3 4211', 'FUEL  18.2', 'BINGO 5.0',
                 '* ICAW CLEAR *']
        for k, t in enumerate(lines):
            d.text((20, 24 + k * 64), t, fill=G_ if k < 6 else Y_, font=font(40))
        return im

    def hud(w=1024, h=900):
        im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        g = (80, 255, 120, 255)
        cx, cy = w / 2, h * 0.42
        for k in range(-3, 4):
            Yp = cy + k * 120
            if k == 0:
                d.line((cx - 330, Yp, cx - 60, Yp), fill=g, width=4)
                d.line((cx + 60, Yp, cx + 330, Yp), fill=g, width=4)
                continue
            for L_ in [(cx - 220, Yp, cx - 90, Yp), (cx + 90, Yp, cx + 220, Yp)]:
                d.line(L_, fill=g, width=3)
            d.text((cx - 280, Yp - 14), f'{-k * 5}', fill=g, font=font(28))
        d.ellipse((cx - 20, cy + 40, cx + 20, cy + 80), outline=g, width=4)
        d.line((cx - 50, cy + 60, cx - 20, cy + 60), fill=g, width=4)
        d.line((cx + 20, cy + 60, cx + 50, cy + 60), fill=g, width=4)
        d.line((cx, cy + 40, cx, cy + 18), fill=g, width=4)
        d.rectangle((60, cy - 30, 200, cy + 30), outline=g, width=4)
        d.text((80, cy - 22), '412', fill=g, font=font(44))
        d.rectangle((w - 230, cy - 30, w - 60, cy + 30), outline=g, width=4)
        d.text((w - 212, cy - 22), '12450', fill=g, font=font(44))
        for k in range(-5, 6):
            X = cx + k * 70
            d.line((X, 60, X, 80 if k % 2 else 95), fill=g, width=3)
            if k % 2 == 0:
                d.text((X - 18, 100), f'{(29 + k // 2) % 36:02d}', fill=g, font=font(30))
        d.text((60, h - 120), 'G 1.2', fill=g, font=font(34))
        d.text((w - 220, h - 120), 'M 0.72', fill=g, font=font(34))
        return im

    tsd().save(os.path.join(out, 'disp_pmfd.png'))
    sms().save(os.path.join(out, 'disp_smfd.png'))
    ufd().save(os.path.join(out, 'disp_ufd.png'))
    hud().save(os.path.join(out, 'disp_hud.png'))


if __name__ == '__main__':
    what = sys.argv[1:] or ['cockpit', 'displays']
    if 'cockpit' in what:
        make_cockpit_art()
        print('cockpit art written')
    if 'displays' in what or 'cockpit' in what:
        make_display_pages()
        print('display pages written')
