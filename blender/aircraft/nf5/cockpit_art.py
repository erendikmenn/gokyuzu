"""Paint original instrument faces and engraved console legends in the aircraft's metric frame.
Run with .venv/bin/python. Photos are never sampled. Visual reference: Gulosten,
"Northrop F-5A(G) Freedom Fighter flight deck", CC BY-SA 4.0,
https://commons.wikimedia.org/wiki/File:Northrop_F-5A(G)_Freedom_Fighter_flight_deck.jpg
"""

import math
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from cockpit_layout import (
    PANEL_CAPS,
    CON_S,
    CON_Y,
    DIALS,
    MODULES,
    PANEL_Y,
    PANEL_Z,
    PULLS,
    OUTLINE,
    ROUND_CASES,
    TILES,
    module_outer,
)

OUT = Path(__file__).resolve().parents[3] / 'assets/aircraft/nf5/_build'
INK = (230, 228, 209)
DULL = (182, 186, 178)
DIAL = (20, 23, 24)
AMBER = (222, 161, 57)
PPM = 4000
CPM = 2600


@lru_cache(maxsize=60)
def font(px):
    for family in (
        '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf',
        'DejaVuSansCondensed-Bold.ttf',
        'DejaVuSans.ttf',
    ):
        try:
            return ImageFont.truetype(family, px)
        except OSError:
            pass
    return ImageFont.load_default(size=px)


def label(d, xy, text, size, color=INK):
    d.text(xy, text, font=font(max(7, round(size))), fill=color, anchor='mm')


def grain(w, h, base, seed):
    rng = np.random.default_rng(seed)
    noise = rng.normal(0, 2.6, (h, w, 1)).astype(np.int16)
    return Image.fromarray(np.uint8(np.clip(np.array(base) + noise, 0, 255)))


def pp(y, z):
    return ((y - PANEL_Y[0]) * PPM, (PANEL_Z[0] - z) * PPM)


def cp(s, y):
    return ((y - CON_Y[0]) * CPM, (s - CON_S[0]) * CPM)


def screw(d, x, y, r):
    d.ellipse(
        (x - r, y - r, x + r, y + r), fill=(39, 41, 40), outline=(135, 139, 133), width=max(1, round(r * 0.19))
    )
    for dx, dy in ((0.64, 0.35), (-0.33, 0.56)):
        d.line((x - r * dx, y - r * dy, x + r * dx, y + r * dy), fill=(12, 14, 15), width=max(1, round(r * 0.22)))


def polar(x, y, r, angle):
    a = math.radians(angle)
    return (x + r * math.sin(a), y - r * math.cos(a))


# Scale sweep, major labels, subdivisions.
SCALES = {
    'asi': (0, 330, ('0', '50', '100', '150', '200', '250', '300', '350', '400', '450', '500', '550'), 5),
    'alt': (0, 324, tuple(map(str, range(10))), 5),
    'vvi': (-252, 72, ('6', '4', '2', '0', '2', '4', '6'), 4),
    'aoa': (-135, 135, ('0', '5', '10', '15', '20', '25', '30'), 5),
    'mach': (-120, 120, ('.4', '.6', '.8', '1', '1.2', '1.4', '1.6'), 3),
    'g': (-120, 144, ('-2', '0', '2', '4', '6', '8'), 4),
    'rpm': (-140, 140, ('0', '2', '4', '6', '8', '10'), 5),
    'egt': (-140, 140, ('0', '2', '4', '6', '8', '10'), 4),
    'ff': (-140, 140, ('0', '2', '4', '6', '8', '10'), 2),
    'oil': (-128, 128, ('0', '25', '50', '75', '100'), 4),
    'fuel': (-135, 135, ('0', '1', '2', '3', '4', '5'), 4),
    'hyd': (-120, 120, ('0', '1', '2', '3', '4'), 4),
    'oxy': (-125, 125, ('E', '¼', '½', '¾', 'F'), 3),
    'clock': (0, 330, ('12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'), 5),
    'hsi': (-20, 310, ('N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'), 6),
}


def dial(d, y, z, radius, kind, legend):
    x, v = pp(y, z)
    r = radius * PPM
    # Flange face is projected onto its own raised mesh. Fasteners sit outside the retaining ring.
    round_case = kind in ROUND_CASES
    bounds = (x - 1.15 * r, v - 1.15 * r, x + 1.15 * r, v + 1.15 * r)
    if round_case:
        d.ellipse(bounds, fill=(40, 45, 44), outline=(83, 88, 82), width=3)
    else:
        d.rounded_rectangle(bounds, radius=r * 0.22, fill=(38, 42, 43), outline=(70, 77, 74), width=3)
    for a in (-1, 1):
        for b in (-1, 1):
            offset = 0.792 if round_case else 0.94
            screw(d, x + a * offset * r, v + b * offset * r, r * (0.054 if round_case else 0.085))
    box = (x - r, v - r, x + r, v + r)
    d.ellipse(box, fill=DIAL)
    if kind == 'adi':
        d.pieslice(box, 180, 360, fill=(72, 145, 183))
        d.pieslice(box, 0, 180, fill=(109, 69, 42))
        d.line((x - r, v, x + r, v), fill=INK, width=4)
        for i in (-3, -2, -1, 1, 2, 3):
            h = r * (0.19 if i % 2 else 0.33)
            d.line((x - h, v + i * r * 0.19, x + h, v + i * r * 0.19), fill=INK, width=3)
            if abs(i) == 2:
                label(d, (x + h + 0.12 * r, v + i * r * 0.19), '20', r * 0.12)
        for a in (-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60):
            d.line([polar(x, v, r * 0.82, a), polar(x, v, r * 0.97, a)], fill=INK, width=4)
        return
    start, end, labels, sub = SCALES[kind]
    divisions = (len(labels) - 1) * sub
    for i in range(divisions + (sub if kind in ('hsi', 'alt', 'clock') else 1)):
        a = start + (end - start) * i / divisions
        major = i % sub == 0
        if major and i // sub < len(labels):
            label(d, polar(x, v, r * 0.66, a), labels[i // sub], r * (0.18 if kind == 'asi' else 0.23))
        d.line(
            [polar(x, v, r * (0.79 if major else 0.89), a), polar(x, v, r * 0.97, a)],
            fill=INK,
            width=4 if major else 2,
        )
    if kind in ('rpm', 'egt', 'oil', 'ff', 'hyd', 'oxy', 'fuel'):
        # Printed colour sectors sit inside the graduations; colours remain visible under glass.
        green, yellow, red = (61, 184, 112), (242, 192, 56), (232, 67, 48)
        sectors = (
            ((-132, -99, red), (-98, -66, yellow), (-65, 83, green))
            if kind in ('oxy', 'fuel', 'hyd')
            else ((-87, 57, green), (58, 94, yellow), (95, 127, red))
        )
        for lo, hi, color in sectors:
            pts = [polar(x, v, r * 0.795, a) for a in np.linspace(lo, hi, 30)]
            d.line(pts, fill=color, width=max(5, round(r * 0.085)))
        d.line([polar(x, v, r * 0.78, sectors[-1][1]), polar(x, v, r * 0.96, sectors[-1][1])], fill=red, width=4)
    if kind in ('alt', 'fuel', 'ff'):
        d.rectangle(
            (x - 0.34 * r, v - 0.42 * r, x + 0.34 * r, v - 0.22 * r),
            fill=(45, 48, 45),
            outline=(90, 93, 85),
            width=2,
        )
        label(d, (x, v - 0.32 * r), {'alt': '01000', 'fuel': '02800', 'ff': '01800'}[kind], r * 0.18)
    if kind == 'hsi':
        for radius in (0.46, 0.51):
            d.ellipse(
                (x - r * radius, v - r * radius, x + r * radius, v + r * radius), outline=(94, 103, 99), width=2
            )
        for orientation in (30, 210):
            d.polygon(
                [
                    polar(x, v, r * 0.92, orientation),
                    polar(x, v, r * 0.70, orientation - 6),
                    polar(x, v, r * 0.70, orientation + 6),
                ],
                fill=(238, 177, 54),
            )
        for i in (-2, -1, 1, 2):
            xx = x + i * r * 0.12
            d.ellipse((xx - 3, v - 3, xx + 3, v + 3), fill=INK)
        d.line((x - r * 0.24, v, x + r * 0.24, v), fill=INK, width=5)
        d.line((x, v - r * 0.15, x, v + r * 0.24), fill=INK, width=5)
        d.line((x - r * 0.09, v + r * 0.15, x + r * 0.09, v + r * 0.15), fill=INK, width=3)
        label(d, (x - r * 0.35, v + r * 0.35), 'HDG', r * 0.14, AMBER)
    label(d, (x, v + r * 0.32), legend, r * 0.16)


def placard(d, y, z, w, h, title):
    a, b = pp(y, z)
    c, e = pp(y + w, z - h)
    d.rounded_rectangle((a, b, c, e), radius=6, fill=(33, 36, 37), outline=(92, 97, 97), width=3)
    label(d, ((a + c) / 2, b + PPM * 0.008), title, PPM * 0.006)
    for x in (a + 10, c - 10):
        for v in (b + 10, e - 10):
            screw(d, x, v, 6)


def sheet_wear(d):
    """Quarter-turn fasteners round the edge of the grey sheet, scuffs where hands and boots pass."""
    rng = np.random.default_rng(41)
    P = np.array([*OUTLINE, OUTLINE[0]], float)
    centre = np.array([0.0, 1.93])
    for a, b in zip(P[:-1], P[1:]):
        n = max(1, round(float(np.linalg.norm(b - a)) / 0.062))
        for i in range(n):
            q = a + (b - a) * (i + 0.5) / n
            q = q + (centre - q) / np.linalg.norm(centre - q) * 0.0095
            x, v = pp(*q)
            d.ellipse((x - 17, v - 17, x + 17, v + 17), fill=(101, 107, 110), outline=(152, 158, 160), width=2)
            screw(d, x, v, 12)
        for _ in range(int(n * 26)):                          # paint rubbed off along the edge
            q = a + (b - a) * rng.uniform(0, 1)
            q = q + (centre - q) / np.linalg.norm(centre - q) * abs(rng.normal(0, 0.0022))
            x, v = pp(*q)
            r = rng.uniform(1, 5)
            d.ellipse((x - r * 2, v - r, x + r * 2, v + r), fill=(168, 172, 172) if rng.random() < 0.7 else (84, 86, 84))
    for _ in range(420):
        x, v = rng.uniform(0, d.im.size[0]), rng.uniform(0, d.im.size[1])
        a, l = rng.normal(0.4, 0.5), rng.uniform(6, 60)
        k = int(rng.integers(-15, 17))
        d.line((x, v, x + l * math.cos(a), v + l * math.sin(a)), fill=(126 + k, 132 + k, 134 + k), width=int(rng.integers(1, 3)))


def panel():
    im = grain(round((PANEL_Y[1] - PANEL_Y[0]) * PPM), round((PANEL_Z[0] - PANEL_Z[1]) * PPM), (126, 132, 135), 11)
    d = ImageDraw.Draw(im)
    sheet_wear(d)
    for args in DIALS:
        dial(d, *args)
    placard(d, -0.347, 2.007, 0.104, 0.179, 'LANDING GEAR')
    for y, z, letter in ((-0.293, 1.960, 'N'), (-0.316, 1.928, 'L'), (-0.270, 1.928, 'R')):
        x, v = pp(y, z)
        d.ellipse((x - 22, v - 22, x + 22, v + 22), fill=(22, 36, 28), outline=(130, 143, 128), width=4)
        label(d, (x, v), letter, 26, (155, 211, 142))
    label(d, pp(-0.295, 1.844), 'DOWN', 25)
    # Silkscreen, chrome lamp collars and wheel travel marking on the gear box.
    label(d, pp(-0.294, 1.980), 'POSITION', 23)
    for y, z in ((-0.293, 1.960), (-0.316, 1.928), (-0.270, 1.928)):
        x, v = pp(y, z)
        d.arc((x - 32, v - 32, x + 32, v + 32), 205, 495, fill=(151, 157, 151), width=4)
    label(d, pp(-0.261, 1.892), 'UP', 22)
    x, v = pp(-0.267, 1.875)
    d.line((x, v - 34, x, v + 42), fill=DULL, width=3)
    for y, z, w, h, _ in PULLS:
        x, v = pp(y, z)
        d.rounded_rectangle(
            (x - w * PPM * 0.54, v - h * PPM * 0.55, x + w * PPM * 0.54, v + h * PPM * 0.55),
            7,
            fill=(37, 41, 39),
            outline=(100, 103, 96),
            width=3,
        )
    label(d, pp(-0.232, 1.888), 'HOOK', 19, (24, 26, 27))
    # Compact magnetic compass strip under the coaming.
    x, v = pp(-0.012, 2.095)
    d.rounded_rectangle(
        (x - 148, v - 55, x + 148, v + 55), radius=10, fill=(12, 18, 18), outline=(123, 132, 122), width=4
    )
    for j in range(-6, 7):
        xx = x + 20 * j
        d.line((xx, v - 46, xx, v - (25 if j % 3 == 0 else 35)), fill=INK, width=3)
    label(d, (x, v + 8), '33      N      03', 40)
    d.line((x, v + 22, x, v + 46), fill=AMBER, width=5)
    placard(d, 0.283, 2.010, 0.064, 0.178, 'CAUTION')
    for i, t in enumerate(('GEN L', 'GEN R', 'FUEL', 'OIL', 'PRESS', 'PITOT', 'AUX')):
        x, v = pp(0.315, 1.978 - 0.019 * i)
        d.rectangle((x - 88, v - 22, x + 88, v + 22), fill=(78, 63, 44), outline=(120, 108, 84), width=3)
        label(d, (x, v), t, 30, (207, 173, 107))
    placard(d, -0.330, 1.813, 0.173, 0.058, 'FLAPS     TRIM')
    placard(d, -0.152, 1.841, 0.237, 0.077, 'ARMAMENT')
    placard(d, 0.155, 1.834, 0.185, 0.077, 'ENGINE     MONITOR')
    placard(d, -0.135, 1.754, 0.265, 0.061, 'COMMUNICATION')
    for y in (-0.091, 0.058):
        x, v = pp(y, 2.094)
        d.rounded_rectangle(
            (x - 79, v - 23, x + 79, v + 23), radius=5, fill=(98, 49, 41), outline=(51, 49, 45), width=4
        )
        label(d, (x, v), 'FIRE', 29, (225, 176, 149))
    for y, letters in ((-0.11, 'VOLUME'), (-0.055, 'MODE'), (0, 'CHANNEL'), (0.055, 'PRESET'), (0.105, 'TONE')):
        label(d, pp(y, 1.702), letters, 17)
    for i, t in enumerate(('SAFE', 'OFF', 'SELECT', 'TEST')):
        label(d, pp(-0.114 + i * 0.052, 1.779), t, 22)
    for y, name in ((0.184, 'TEMP'), (0.225, 'FUEL'), (0.266, 'OIL'), (0.307, 'TEST')):
        label(d, pp(y, 1.771), name, 22)
    for y, name in ((-0.275, 'FLAPS'), (-0.208, 'TRIM')):
        label(d, pp(y, 1.764), name, 22)
    for y in (0.179, 0.246):
        label(d, pp(y, 2.110), 'LEFT' if y < 0.2 else 'RIGHT', 23, (24, 26, 27))
    for y, z, kind in PANEL_CAPS:
        x, v = pp(y, z)
        d.ellipse((x - 31, v - 31, x + 31, v + 31), outline=(147, 148, 134), width=3)
        label(d, (x, v + 39), 'IND' if kind == 'lamp' else 'CB', 14)
    # Half-round panels, DZUS heads, graduated sectors and pilot lights occupy the gaps between controls.
    for y, z, n, step in [
        (-0.135, 1.817, 7, 0.030),
        (0.166, 1.812, 7, 0.026),
        (-0.319, 1.797, 3, 0.048),
        (-0.128, 1.738, 8, 0.032),
    ]:
        for i in range(n):
            x, v = pp(y + i * step, z)
            d.rounded_rectangle(
                (x - 12, v - 6, x + 12, v + 7), 3, fill=(28, 34, 29), outline=(104, 110, 101), width=2
            )
            d.line((x - 8, v, x + 7, v), fill=(138, 156, 114) if i % 3 else (184, 113, 62), width=3)
    for y, z in (
        [(-0.114 + i * 0.052, 1.801) for i in range(4)]
        + [(0.184 + i * 0.041, 1.797) for i in range(4)]
        + [(-0.11 + i * 0.055, 1.725) for i in range(5)]
        + [(-0.275, 1.786), (-0.208, 1.786)]
    ):
        x, v = pp(y, z)
        for a in range(-120, 121, 40):
            d.line([polar(x, v, 48, a), polar(x, v, 58, a)], fill=DULL, width=3)
        d.arc((x - 50, v - 50, x + 50, v + 50), 150, 388, fill=(131, 135, 123), width=2)
    return im


def console():
    im = grain(round((CON_Y[1] - CON_Y[0]) * CPM), round((CON_S[1] - CON_S[0]) * CPM), (88, 96, 97), 32)
    d = ImageDraw.Draw(im)
    for side, s0, s1, title, items, readout in MODULES:
        outer = module_outer((s0 + s1) / 2)
        a, b = cp(s0, side * 0.250)
        c, e = cp(s1, side * outer)
        a, c = sorted((a, c))
        d.rounded_rectangle((a, b, c, e), radius=9, fill=(30, 33, 34), outline=(108, 113, 110), width=3)
        for x in (a + 12, c - 12):
            d.rectangle((x - 8, b + 5, x + 8, e - 5), fill=(59, 65, 62))
            for v in np.linspace(b + 18, e - 18, max(3, round((e - b) / 100))):
                screw(d, x, v, 8)
        # Narrow slotted lamp strip next to the outboard fasteners.
        xx = c - 30 if side == 1 else a + 30
        for v in np.arange(b + 40, e - 12, 29):
            d.rounded_rectangle((xx - 4, v, xx + 4, v + 17), 2, fill=(152, 142, 106), outline=(69, 69, 58))
        label(d, ((a + c) / 2, b + 25), title, 23)
        d.line((a + 38, b + 42, c - 38, b + 42), fill=DULL, width=2)
        for s, y, kind, legend in items:
            x, v = cp(s, side * y)
            label(d, (x, v + 0.017 * CPM), legend, 17)
            if kind == 'knob':
                for angle in range(-140, 141, 28):
                    d.line([polar(x, v, 29, angle), polar(x, v, 36, angle)], fill=DULL, width=3)
                d.arc((x - 31, v - 31, x + 31, v + 31), 130, 410, fill=(124, 130, 124), width=2)
            elif kind == 'guard':
                d.rounded_rectangle(
                    (x - 26, v - 32, x + 26, v + 26), 3, fill=(31, 31, 29), outline=(181, 168, 127), width=3
                )
            elif kind == 'lamp':
                d.ellipse((x - 18, v - 18, x + 18, v + 18), fill=(63, 70, 62), outline=DULL, width=3)
            else:
                d.line((x + 17, v - 17, x + 17, v + 17), fill=DULL, width=2)
                label(d, (x + 28, v - 19), 'I', 13)
                label(d, (x + 28, v + 17), 'O', 13)
        if title != 'THROTTLE':
            x = (a + c) / 2
            v = b + (e - b) * (0.59 if readout else 0.49)
            if title in ('ENGINE START', 'FUEL SYSTEM', 'OXYGEN', 'ELECTRICAL'):
                rr = min(37, (c - a) * 0.12)
                d.ellipse((x - rr, v - rr, x + rr, v + rr), fill=(16, 19, 19), outline=(154, 161, 151), width=4)
                for ang in range(-130, 131, 26):
                    d.line([polar(x, v, rr * 0.68, ang), polar(x, v, rr * 0.90, ang)], fill=INK, width=2)
                d.line([(x, v), polar(x, v, rr * 0.71, 37)], fill=INK, width=3)
                label(d, (x, v + rr * 0.34), 'PSI' if title != 'ELECTRICAL' else 'V', 12)
            else:
                for i in range(4):
                    d.rounded_rectangle(
                        (x - 14, v - 24 + i * 14, x + 14, v - 16 + i * 14),
                        2,
                        fill=(108, 120, 98) if i == 1 else (73, 79, 73),
                        outline=(29, 32, 29),
                    )
            for i in range(4):
                xx = a + (c - a) * (0.24 + i * 0.175)
                yy = e - 24
                d.ellipse((xx - 5, yy - 5, xx + 5, yy + 5), fill=(114, 120, 104), outline=(26, 29, 27), width=2)
        if readout:
            x, v = cp(s0 + (s1 - s0) * 0.255, side * ((0.250 + outer) / 2))
            d.rectangle((x - 88, v - 23, x + 88, v + 23), fill=(19, 26, 25), outline=(116, 118, 99), width=3)
            label(d, (x, v), readout, 40, (212, 202, 155))
        if title == 'THROTTLE':
            for y in (0.284, 0.315):
                x, v = cp(5.257, -y)
                d.rounded_rectangle((x - 9, v, x + 9, v + 0.143 * CPM), radius=8, fill=(11, 14, 14))
            for i, t in enumerate(('MAX', 'MIL', 'IDLE')):
                label(d, cp(5.27 + 0.059 * i, -0.344), t, 18)
    return im


def fittings():
    sheet = Image.new('RGB', (2048, 1024), (39, 43, 42))
    rng = np.random.default_rng(508)
    for name, (left, top, right, bottom) in TILES.items():
        w, h = right - left, bottom - top
        tile = grain(w, h, (53, 56, 54), int(rng.integers(99999)))
        d = ImageDraw.Draw(tile)
        if name in ('CHUTE', 'EMER GEAR', 'HOOK'):
            tile = Image.new('RGB', (w, h), (229, 174, 51))
            if h > w:
                tile = tile.transpose(Image.Transpose.ROTATE_90)
            ww, hh = tile.size
            pen = ImageDraw.Draw(tile)
            for k in range(-hh, ww + hh, 35):
                pen.line((k, hh, k + hh * 0.46, 0), fill=(25, 28, 25), width=15)
            pen.rounded_rectangle((ww * 0.19, hh * 0.19, ww * 0.81, hh * 0.81), 4, fill=(231, 177, 51))
            label(pen, (ww * 0.5, hh * 0.5), 'L/G DOWN' if name == 'EMER GEAR' else name, hh * 0.53, (27, 28, 25))
            if h > w:
                tile = tile.transpose(Image.Transpose.ROTATE_270)
        elif name == 'chart':
            # folded flying chart: land, water, height lines, a grid and the pencilled route
            tile = Image.new('RGB', (w, h), (112, 109, 92))
            d = ImageDraw.Draw(tile)
            d.polygon([(0, h), (0, h * .55), (w * .20, h * .42), (w * .38, h * .66), (w * .60, h * .58), (w * .72, h)], fill=(84, 103, 108))
            for k in range(7):
                x, y, r = rng.uniform(w * .3, w), rng.uniform(0, h * .6), rng.uniform(8, 24)
                for q in (1.0, 0.66, 0.36):
                    d.ellipse((x - 1.6 * r * q, y - r * q, x + 1.6 * r * q, y + r * q), outline=(96, 80, 60))
            for x in range(20, w, 40):
                d.line((x, 0, x, h), fill=(74, 76, 74))
            for y in range(14, h, 36):
                d.line((0, y, w, y), fill=(74, 76, 74))
            d.line((14, h * .30, w * .45, h * .22, w - 20, h * .52), fill=(120, 36, 30), width=3)
            for x in (w // 3, 2 * w // 3):                    # folds
                d.line((x, 0, x, h), fill=(66, 64, 54), width=2)
                d.line((x + 2, 0, x + 2, h), fill=(134, 131, 114), width=1)
        elif name.startswith('floor'):
            # Rolled, anti-slip metal. Heel scuffing follows the pedal travel.
            for y in range(-20, h + 16, 16):
                for x in range(-16, w + 15, 15):
                    x += (y // 16 % 2) * 7
                    d.line((x, y + 4, x + 5, y - 2), fill=(83, 86, 80), width=2)
                    d.line((x + 2, y + 5, x + 7, y - 1), fill=(35, 37, 36), width=2)
            for _ in range(4300):
                x, y = rng.normal((w * 0.49, h * 0.56), (w * 0.21, h * 0.30))
                v = int(rng.choice((38, 45, 74, 78, 84, 92)))
                d.line(
                    (x, y, x + rng.uniform(-2, 2), y + rng.uniform(1, 9)),
                    fill=(v, v + 1, v - 2),
                    width=int(rng.integers(1, 4)),
                )
            for x in (12, w - 12):
                for y in (12, h * 0.34, h * 0.67, h - 12):
                    screw(d, x, y, 7)
        elif name.startswith('pedal'):
            d.rounded_rectangle((2, 2, w - 3, h - 3), 22, fill=(104, 109, 105), outline=(58, 63, 61), width=8)
            for y in (18, 34, 164, 181, 198):
                d.rounded_rectangle((24, y, w - 24, y + 5), 2, fill=(52, 59, 55))
                d.line((27, y + 7, w - 27, y + 7), fill=(174, 178, 162), width=2)
            d.rounded_rectangle(
                (39, h * 0.31, w - 40, h * 0.66), 7, fill=(133, 136, 122), outline=(67, 73, 67), width=3
            )
            label(d, (w / 2, h * 0.49), 'N O R T H R O P', 41, (42, 49, 46))
            for x in (52, w - 54):
                screw(d, x, h * 0.51, 6)
        elif name.startswith('mirror'):
            # A distinct view through each rear quarter, painted in subdued reflecting-glass values.
            side = {'mirror_l': -1, 'mirror_c': 0, 'mirror_r': 1}[name]
            sky = np.linspace((46, 70, 83), (99, 116, 117), h)[:, None, :]
            tile = Image.fromarray(np.uint8(np.broadcast_to(sky, (h, w, 3)).copy()))
            d = ImageDraw.Draw(tile)
            horizon = h * (0.46 + 0.025 * side)
            d.polygon(
                [(0, horizon + side * 8), (0.36 * w, horizon - 4), (w, horizon - side * 6), (w, h), (0, h)],
                fill=(66, 76, 72),
            )
            d.polygon(
                [(0, h), (w * 0.17, h * 0.64), (w * 0.60, h * 0.57), (w * 0.85, h * 0.72), (w, h * 0.71), (w, h)],
                fill=(35, 43, 43),
            )
            mx = w * (0.5 - 0.33 * side)
            d.rounded_rectangle(
                (mx - 27, h * 0.50, mx + 25, h + 8), 9, fill=(27, 32, 31), outline=(67, 70, 62), width=3
            )
            d.arc((-w * 0.22, -h * 0.08, w * 1.22, h * 2.25), 202, 336, fill=(34, 43, 46), width=7)
            d.arc((-w * 0.22, -h * 0.08, w * 1.22, h * 2.25), 202, 336, fill=(94, 108, 107), width=2)
        elif name == 'pedestal':
            for j, (title, legends) in enumerate(
                (
                    ('VHF / COMM', ('VOL', 'PRESET')),
                    ('INTERPHONE', ('COMM', 'AUX')),
                    ('NAV RECEIVER', ('MODE', 'GAIN')),
                )
            ):
                y0 = j * h / 3
                d.rounded_rectangle(
                    (3, y0 + 4, w - 4, y0 + h / 3 - 4),
                    10,
                    fill=(31 + j * 3, 36 + j * 3, 35 + j * 3),
                    outline=(127, 129, 116),
                    width=4,
                )
                label(d, (w * 0.5, y0 + 26), title, 27)
                for x, legend in zip((w * 0.24, w * 0.76), legends):
                    d.arc((x - 42, y0 + 79, x + 42, y0 + 163), 125, 417, fill=DULL, width=4)
                    for a in range(-120, 121, 40):
                        d.line([polar(x, y0 + 121, 43, a), polar(x, y0 + 121, 53, a)], fill=INK, width=4)
                    label(d, (x, y0 + 194), legend, 22)
                for x in (17, w - 17):
                    for y in (y0 + 17, y0 + h / 3 - 17):
                        screw(d, x, y, 8)
            for i in range(5):
                d.rectangle(
                    (w * 0.46, 67 + i * 23, w * 0.55, 78 + i * 23), fill=(104, 112, 86), outline=(145, 150, 135)
                )
        else:
            leftside = name.endswith('_l')
            if name.startswith('sill'):
                d.rounded_rectangle((3, 3, w - 4, h - 4), 12, fill=(50, 57, 55), outline=(133, 139, 126), width=5)
                for x in range(19, w, 76):
                    screw(d, x, 16, 7)
                    screw(d, x, h - 16, 7)
                label(
                    d,
                    (w * 0.47, h * 0.42),
                    'CANOPY RAIL    •    LEFT' if leftside else 'CANOPY RAIL    •    RIGHT',
                    32,
                )
                label(d, (w * 0.49, h * 0.72), 'LOCK     |     INDEX     |     RELEASE', 21, DULL)
            else:
                # white plate; on the right the warning of the photographs, shortened, with its two arrows; the left one is an estimate
                red, ink = (150, 30, 25), (32, 34, 35)
                d.rounded_rectangle((0, 0, w - 1, h - 1), 12, fill=(196, 194, 183), outline=(120, 120, 112), width=5)
                label(d, (w / 2, h * 0.165), 'CAUTION', 58, red)
                if leftside:
                    for k, text in enumerate(('CANOPY MUST BE CLOSED AND LOCKED', 'BEFORE ENGINE RUN-UP')):
                        label(d, (w / 2, h * (0.44 + 0.20 * k)), text, 36, ink)
                else:
                    for k, text in enumerate(('DO NOT MOVE CANOPY HANDLE AFT', 'ABOVE 50 KNOTS')):
                        label(d, (w / 2, h * (0.38 + 0.165 * k)), text, 37, red)
                    y0, y1 = h * 0.66, h * 0.93
                    for x, sd, text in ((w * .34, -1, 'CLOSED'), (w * .66, 1, 'OPEN')):
                        d.rectangle((x - 78, y0, x + 78, y1), outline=ink, width=5)
                        label(d, (x, (y0 + y1) / 2), text, 33, ink)
                        tip = x + sd * 150
                        d.line((x + sd * 78, (y0 + y1) / 2, tip - sd * 20, (y0 + y1) / 2), fill=ink, width=8)
                        d.polygon([(tip, (y0 + y1) / 2), (tip - sd * 30, y0 + 14), (tip - sd * 30, y1 - 14)], fill=ink)
                for x in (23, w - 24):
                    for y in (24, h - 24):
                        screw(d, x, y, 8)
        sheet.paste(tile, (left, top))
    return sheet


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    panel().save(OUT / 'ck_panel.png')
    console().save(OUT / 'ck_console.png')
    fittings().save(OUT / 'ck_fittings.png')
