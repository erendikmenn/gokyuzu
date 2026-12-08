"""NF-5A cockpit art (project venv: pillow, numpy): the analog main instrument panel and the side-console tops, drawn
in metric layout so cockpit.py can map them by planar projection.

  .venv/bin/python blender/aircraft/nf5/cockpit_art.py

Outputs (assets/aircraft/nf5/_build/):
  ck_panel.png    main panel face, y -0.32..0.32 m (left..right as the pilot sees it), z 2.02..1.58 m (top..bottom)
  ck_console.png  console tops seen from the seat, y -0.46..0.46 m (image x, left console at the left), s 4.60..6.30 m
                  (image y, nose at the top)
The layout follows the F-5A's generic arrangement (flight instruments in a T around the attitude indicator, engine
instruments in two columns on the right, gear handle lower left); dials are drawn generically (no copied artwork).
"""
import os
import math
try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:          # imported by cockpit.py inside Blender for the DIALS layout only
    Image = ImageDraw = ImageFont = None

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(REPO, 'assets', 'aircraft', 'nf5', '_build')
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
if not os.path.exists(FONT):
    FONT = '/System/Library/Fonts/Helvetica.ttc'

# panel mapping (must match cockpit.py)
PANEL_Y = (-0.32, 0.32)
PANEL_Z = (2.02, 1.58)
PANEL_PPM = 3200
CON_S = (4.60, 6.30)
CON_Y = (-0.46, 0.46)
CON_PPM = 1400

PANEL_BG = (22, 23, 25)
FACE = (14, 14, 15)
INK = (232, 232, 226)
BEZEL = (58, 61, 64)

# instruments: (y, z, radius m, kind, label)
DIALS = [
    (0.000, 1.885, 0.058, 'adi', ''),
    (0.000, 1.748, 0.050, 'hsi', ''),
    (-0.135, 1.893, 0.042, 'asi', 'KNOTS'),
    (-0.135, 1.783, 0.033, 'aoa', 'AOA'),
    (-0.222, 1.818, 0.030, 'g', 'G'),
    (0.135, 1.893, 0.042, 'alt', 'ALT'),
    (0.135, 1.783, 0.036, 'vvi', 'VERT VEL'),
    (0.215, 1.928, 0.026, 'rpm', 'RPM'),
    (0.277, 1.928, 0.026, 'rpm', 'RPM'),
    (0.215, 1.866, 0.026, 'egt', 'EGT'),
    (0.277, 1.866, 0.026, 'egt', 'EGT'),
    (0.215, 1.804, 0.026, 'ff', 'FUEL FLOW'),
    (0.277, 1.804, 0.026, 'ff', 'FUEL FLOW'),
    (0.215, 1.742, 0.026, 'noz', 'NOZ'),
    (0.277, 1.742, 0.026, 'noz', 'NOZ'),
    (0.135, 1.675, 0.032, 'fuel', 'FUEL'),
    (-0.135, 1.675, 0.026, 'clock', ''),
    (0.215, 1.672, 0.022, 'oil', 'OIL'),
    (0.277, 1.672, 0.022, 'hyd', 'HYD'),
    (-0.222, 1.908, 0.026, 'mach', 'MACH'),
]


def font(px):
    return ImageFont.truetype(FONT, max(8, int(px)))


def pp(y, z):
    return ((y - PANEL_Y[0]) * PANEL_PPM, (PANEL_Z[0] - z) * PANEL_PPM)


def text_c(d, xy, t, px, fill=INK, angle=0, im=None):
    f = font(px)
    l, tp, r, b = f.getbbox(t)
    d.text((xy[0] - (r + l) / 2, xy[1] - (b + tp) / 2), t, font=f, fill=fill)


def ticks(d, cx, cy, R, a0, a1, n_major, n_minor, w=3, labels=None, lab_px=None, lab_r=0.60):
    """Scale from angle a0 to a1 (degrees, clockwise from 12 o'clock)."""
    for i in range(n_major * n_minor + 1):
        t = i / (n_major * n_minor)
        a = math.radians(a0 + (a1 - a0) * t)
        major = i % n_minor == 0
        r0 = R * (0.80 if major else 0.88)
        d.line([(cx + r0 * math.sin(a), cy - r0 * math.cos(a)), (cx + R * 0.96 * math.sin(a), cy - R * 0.96 * math.cos(a))],
               fill=INK, width=w if major else max(1, w // 2))
        if major and labels:
            k = i // n_minor
            if k < len(labels) and labels[k] != '':
                text_c(d, (cx + R * lab_r * math.sin(a), cy - R * lab_r * math.cos(a)), str(labels[k]),
                       lab_px or R * 0.22)


def needle(d, cx, cy, R, ang, col=INK, w=None, tail=0.18):
    a = math.radians(ang)
    w = w or max(3, int(R * 0.06))
    tip = (cx + R * 0.82 * math.sin(a), cy - R * 0.82 * math.cos(a))
    back = (cx - R * tail * math.sin(a), cy + R * tail * math.cos(a))
    d.line([back, tip], fill=col, width=w)
    d.ellipse((cx - w * 1.6, cy - w * 1.6, cx + w * 1.6, cy + w * 1.6), fill=(60, 60, 60))


def dial(im, y, z, r, kind, label):
    d = ImageDraw.Draw(im)
    cx, cy = pp(y, z)
    R = r * PANEL_PPM
    # bezel + face
    d.ellipse((cx - R * 1.16, cy - R * 1.16, cx + R * 1.16, cy + R * 1.16), fill=BEZEL)
    d.ellipse((cx - R * 1.04, cy - R * 1.04, cx + R * 1.04, cy + R * 1.04), fill=(20, 21, 22))
    for k in range(4):           # bezel screws
        a = math.radians(45 + 90 * k)
        sx, sy = cx + R * 1.10 * math.cos(a), cy + R * 1.10 * math.sin(a)
        d.ellipse((sx - R * 0.04, sy - R * 0.04, sx + R * 0.04, sy + R * 0.04), fill=(28, 28, 28))
    if kind == 'adi':
        ball = Image.new('RGBA', im.size, (0, 0, 0, 0))
        b = ImageDraw.Draw(ball)
        b.ellipse((cx - R, cy - R, cx + R, cy + R), fill=(150, 152, 150, 255))
        mask = Image.new('L', im.size, 0)
        ImageDraw.Draw(mask).ellipse((cx - R, cy - R, cx + R, cy + R), fill=255)
        ground = Image.new('L', im.size, 0)
        gd = ImageDraw.Draw(ground)
        tilt = math.radians(-4)
        pts = [(cx - 2 * R, cy + 0.06 * R - 2 * R * math.tan(tilt)), (cx + 2 * R, cy + 0.06 * R + 2 * R * math.tan(tilt)),
               (cx + 2 * R, cy + 2 * R), (cx - 2 * R, cy + 2 * R)]
        gd.polygon(pts, fill=255)
        from PIL import ImageChops
        gm = ImageChops.multiply(ground, mask)
        dark = Image.new('RGBA', im.size, (28, 28, 30, 255))
        ball.paste(dark, (0, 0), gm)
        im.alpha_composite(ball)
        d = ImageDraw.Draw(im)
        hx = R * 0.97 * math.cos(tilt)
        d.line([(cx - hx, cy + 0.06 * R - hx * math.tan(tilt)), (cx + hx, cy + 0.06 * R + hx * math.tan(tilt))],
               fill=INK, width=4)
        for k in (-2, -1, 1, 2):               # pitch ladder
            yy = cy + 0.06 * R - k * R * 0.22
            hw = R * (0.28 if k % 2 else 0.42)
            d.line([(cx - hw, yy), (cx + hw, yy)], fill=INK if k > 0 else (200, 200, 200), width=3)
        ticks(d, cx, cy, R, -60, 60, 4, 1, w=5)
        d.polygon([(cx, cy - R * 0.98), (cx - R * 0.06, cy - R * 0.84), (cx + R * 0.06, cy - R * 0.84)], fill=INK)
        # fixed aircraft symbol
        col = (240, 170, 30)
        d.line([(cx - R * 0.55, cy), (cx - R * 0.16, cy), (cx - R * 0.08, cy + R * 0.08)], fill=col, width=7)
        d.line([(cx + R * 0.55, cy), (cx + R * 0.16, cy), (cx + R * 0.08, cy + R * 0.08)], fill=col, width=7)
        d.ellipse((cx - 6, cy - 6, cx + 6, cy + 6), fill=col)
    elif kind == 'hsi':
        d.ellipse((cx - R, cy - R, cx + R, cy + R), fill=FACE)
        for i in range(72):
            a = math.radians(i * 5 - 20)
            major = i % 2 == 0
            r0 = R * (0.80 if major else 0.86)
            d.line([(cx + r0 * math.sin(a), cy - r0 * math.cos(a)), (cx + R * 0.94 * math.sin(a), cy - R * 0.94 * math.cos(a))],
                   fill=INK, width=3 if major else 2)
        for i, lab in enumerate(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33']):
            a = math.radians(i * 30 - 20)
            text_c(d, (cx + R * 0.66 * math.sin(a), cy - R * 0.66 * math.cos(a)), lab, R * 0.16)
        a = math.radians(35)
        col = (240, 200, 40)
        d.line([(cx - R * 0.55 * math.sin(a), cy + R * 0.55 * math.cos(a)), (cx + R * 0.55 * math.sin(a), cy - R * 0.55 * math.cos(a))],
               fill=col, width=6)
        d.polygon([(cx, cy - R * 0.99), (cx - R * 0.05, cy - R * 1.0 + R * 0.12), (cx + R * 0.05, cy - R * 1.0 + R * 0.12)],
                  fill=(240, 120, 30))
        d.line([(cx - R * 0.18, cy), (cx + R * 0.18, cy)], fill=INK, width=4)
        d.line([(cx, cy - R * 0.16), (cx, cy + R * 0.12)], fill=INK, width=4)
    else:
        d.ellipse((cx - R, cy - R, cx + R, cy + R), fill=FACE)
        lab_px = R * (0.21 if R < 0.03 * PANEL_PPM else 0.19)
        if kind == 'asi':
            ticks(d, cx, cy, R, 0, 330, 11, 5, labels=[0, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550],
                  lab_px=R * 0.14, lab_r=0.62)
            needle(d, cx, cy, R, 30 * 320 / 55)
        elif kind == 'mach':
            ticks(d, cx, cy, R, -120, 120, 6, 2, labels=['.4', '.6', '.8', '1', '1.2', '1.4', '1.6'], lab_px=R * 0.17)
            needle(d, cx, cy, R, -40)
        elif kind == 'alt':
            ticks(d, cx, cy, R, 0, 360, 10, 5, labels=list(range(10)), lab_px=R * 0.2)
            needle(d, cx, cy, R, 150, w=int(R * 0.05))
            needle(d, cx, cy, R * 0.62, 20, w=int(R * 0.08))
            d.rectangle((cx + R * 0.12, cy + R * 0.28, cx + R * 0.52, cy + R * 0.46), fill=(40, 40, 40))
            text_c(d, (cx + R * 0.32, cy + R * 0.37), '29.92', R * 0.13)
        elif kind == 'vvi':
            ticks(d, cx, cy, R, -255, 75, 6, 2, labels=['6', '4', '2', '0', '2', '4', '6'], lab_px=lab_px)
            needle(d, cx, cy, R, -90)
        elif kind == 'aoa':
            ticks(d, cx, cy, R, -135, 135, 6, 2, labels=[0, 5, 10, 15, 20, 25, 30], lab_px=lab_px * 0.9)
            needle(d, cx, cy, R, -60)
        elif kind == 'g':
            ticks(d, cx, cy, R, -135, 135, 5, 2, labels=[-4, -2, 0, 2, 4, 6], lab_px=lab_px)
            needle(d, cx, cy, R, -27)
        elif kind == 'rpm':
            ticks(d, cx, cy, R, -140, 140, 5, 2, labels=[0, 20, 40, 60, 80, 100], lab_px=lab_px)
            needle(d, cx, cy, R, -10)
        elif kind == 'egt':
            ticks(d, cx, cy, R, -140, 140, 6, 2, labels=[0, 2, 4, 6, 8, 10, 12], lab_px=lab_px)
            needle(d, cx, cy, R, -30)
        elif kind == 'ff':
            ticks(d, cx, cy, R, -140, 140, 5, 2, labels=[0, 2, 4, 6, 8, 10], lab_px=lab_px)
            needle(d, cx, cy, R, -90)
        elif kind == 'noz':
            ticks(d, cx, cy, R, -90, 90, 4, 2, labels=['C', '', '', '', 'O'], lab_px=lab_px)
            needle(d, cx, cy, R, -80)
        elif kind == 'fuel':
            ticks(d, cx, cy, R, -135, 135, 5, 2, labels=[0, 1, 2, 3, 4, 5], lab_px=lab_px)
            needle(d, cx, cy, R, 60)
        elif kind == 'clock':
            ticks(d, cx, cy, R, 0, 330, 11, 1, labels=[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], lab_px=R * 0.2)
            needle(d, cx, cy, R * 0.7, 300, w=int(R * 0.08))
            needle(d, cx, cy, R, 60, w=int(R * 0.05))
        else:  # oil, hyd
            ticks(d, cx, cy, R, -120, 120, 4, 2, labels=[0, 1, 2, 3, 4], lab_px=lab_px)
            needle(d, cx, cy, R, 20)
        if label:
            text_c(d, (cx, cy + R * 0.36 if kind not in ('alt',) else cy - R * 0.30), label, R * 0.12,
                   fill=(200, 200, 195))
    # glass sheen
    sheen = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(sheen).pieslice((cx - R, cy - R, cx + R, cy + R), 200, 250, fill=(255, 255, 255, 22))
    im.alpha_composite(sheen)


def lights(im, y0, z0, labels, cols, w=0.034, h=0.016, gap=0.006):
    d = ImageDraw.Draw(im)
    for i, (t, c) in enumerate(zip(labels, cols)):
        x0, y_ = pp(y0 + i * (w + gap), z0)
        x1, y1 = pp(y0 + i * (w + gap) + w, z0 - h)
        d.rectangle((x0 - 4, y_ - 4, x1 + 4, y1 + 4), fill=(20, 20, 20))
        d.rectangle((x0, y_, x1, y1), fill=c)
        text_c(d, ((x0 + x1) / 2, (y_ + y1) / 2), t, h * PANEL_PPM * 0.42, fill=(20, 18, 16))


def panel():
    W = int((PANEL_Y[1] - PANEL_Y[0]) * PANEL_PPM)
    H = int((PANEL_Z[0] - PANEL_Z[1]) * PANEL_PPM)
    im = Image.new('RGBA', (W, H), PANEL_BG + (255,))
    d = ImageDraw.Draw(im)
    # sub-panel outlines and fasteners
    for (ya, za, yb, zb) in ((-0.31, 2.00, -0.17, 1.62), (-0.17, 2.00, 0.17, 1.62), (0.17, 2.00, 0.31, 1.62)):
        x0, y0 = pp(ya, za)
        x1, y1 = pp(yb, zb)
        d.rectangle((x0, y0, x1, y1), outline=(70, 74, 78), width=6)
        for (fx, fy) in ((x0 + 22, y0 + 22), (x1 - 22, y0 + 22), (x0 + 22, y1 - 22), (x1 - 22, y1 - 22)):
            d.ellipse((fx - 9, fy - 9, fx + 9, fy + 9), fill=(90, 92, 94))
    for dl in DIALS:
        dial(im, *dl)
    d = ImageDraw.Draw(im)
    # warning lights under the glareshield, gear indicator, master caution
    lights(im, -0.10, 1.985, ['FIRE', 'FIRE', 'CAUT'], [(200, 40, 30), (200, 40, 30), (230, 160, 30)], w=0.05)
    lights(im, -0.29, 1.745, ['L', 'N', 'R'], [(50, 170, 60)] * 3, w=0.018, h=0.016, gap=0.004)
    text_c(d, pp(-0.257, 1.715), 'GEAR', 0.010 * PANEL_PPM)
    # gear handle plate
    x0, y0 = pp(-0.30, 1.705)
    x1, y1 = pp(-0.215, 1.630)
    d.rectangle((x0, y0, x1, y1), fill=(30, 30, 30), outline=(90, 90, 90), width=4)
    d.rectangle((x0 + 40, y0 + 30, x0 + 70, y1 - 30), fill=(10, 10, 10))
    text_c(d, ((x0 + x1) / 2 + 30, y0 + 40), 'UP', 30)
    text_c(d, ((x0 + x1) / 2 + 30, y1 - 40), 'DN', 30)
    # small switch rows lower centre
    for i in range(6):
        cx, cy = pp(-0.07 + i * 0.028, 1.655)
        d.ellipse((cx - 14, cy - 14, cx + 14, cy + 14), fill=(150, 150, 150))
        d.rectangle((cx - 4, cy - 40, cx + 4, cy), fill=(200, 200, 200))
        text_c(d, (cx, cy + 34), ['ARM', 'GUN', 'RKT', 'BOMB', 'JETT', 'SAFE'][i], 20)
    return im


def console():
    W = int((CON_Y[1] - CON_Y[0]) * CON_PPM)
    H = int((CON_S[1] - CON_S[0]) * CON_PPM)
    im = Image.new('RGBA', (W, H), (112, 117, 120, 255))   # console structure: mid grey
    d = ImageDraw.Draw(im)

    def cp(s, y):
        # the plates are laid out on a nominal 0.30..0.44 m band; the console tops run 0.25..0.345 m
        if abs(y) >= 0.28:
            y = math.copysign(0.25 + (abs(y) - 0.30) * (0.095 / 0.14), y)
        return ((y - CON_Y[0]) * CON_PPM, (s - CON_S[0]) * CON_PPM)

    def plate(s0, s1, y0, y1, label, knobs=(), toggles=(), digits=None):
        x0, a = cp(s0, y0)
        x1, b = cp(s1, y1)
        x0, x1 = min(x0, x1), max(x0, x1)
        d.rectangle((x0, a, x1, b), fill=(18, 18, 19), outline=(84, 88, 92), width=4)
        for fx, fy in ((x0 + 12, a + 12), (x1 - 12, a + 12), (x0 + 12, b - 12), (x1 - 12, b - 12)):
            d.ellipse((fx - 5, fy - 5, fx + 5, fy + 5), fill=(100, 100, 100))
        text_c(d, ((x0 + x1) / 2, a + 22), label, 18, fill=(215, 215, 210))
        for (s, y, r) in knobs:
            cx, cy = cp(s, y)
            R = r * CON_PPM * 0.75
            d.ellipse((cx - R, cy - R, cx + R, cy + R), fill=(15, 15, 15), outline=(120, 120, 120), width=3)
            d.line([(cx, cy), (cx + R * 0.8, cy - R * 0.4)], fill=(230, 230, 230), width=3)
        for (s, y) in toggles:
            cx, cy = cp(s, y)
            d.ellipse((cx - 9, cy - 9, cx + 9, cy + 9), fill=(170, 170, 170))
            d.ellipse((cx - 4, cy - 4, cx + 4, cy + 4), fill=(230, 230, 230))
        # a row of small toggle switches along the plate's aft edge
        for k in range(3):
            cx, cy = cp(s1 - 0.035, y0 + (y1 - y0) * (0.25 + 0.25 * k))
            d.rectangle((cx - 7, cy - 7, cx + 7, cy + 7), fill=(60, 60, 60))
            d.line([(cx, cy), (cx, cy - 18)], fill=(215, 215, 215), width=4)
        if digits:
            s, y, t = digits
            cx, cy = cp(s, y)
            d.rectangle((cx - 58, cy - 16, cx + 58, cy + 16), fill=(8, 8, 8))
            text_c(d, (cx, cy), t, 22, fill=(240, 190, 80))

    # left console (y < 0): throttle quadrant, fuel / engine start, UHF radio
    plate(4.92, 5.20, -0.44, -0.30, 'ENGINE', toggles=[(4.98, -0.40), (5.05, -0.40), (5.12, -0.40), (4.98, -0.34),
                                                         (5.05, -0.34)], knobs=[(5.14, -0.36, 0.014)])
    plate(5.20, 5.52, -0.44, -0.30, 'THROTTLE', toggles=[(5.47, -0.33)])
    x0, a = cp(5.26, -0.39)
    x1, b = cp(5.46, -0.35)
    d.rectangle((x0, a, x1, b), fill=(6, 6, 6))
    for k in range(6):
        yy = a + (b - a) * k / 5
        d.line([(x1 + 2, yy), (x1 + 12, yy)], fill=(220, 220, 220), width=3)
    plate(5.52, 5.86, -0.44, -0.30, 'UHF', knobs=[(5.60, -0.40, 0.016), (5.79, -0.40, 0.016), (5.69, -0.33, 0.012)],
          digits=(5.69, -0.37, '243.0'))
    plate(5.86, 6.18, -0.44, -0.30, 'FUEL', toggles=[(5.94, -0.38), (6.02, -0.38), (6.10, -0.38)],
          knobs=[(6.02, -0.33, 0.012)])
    # right console (y > 0): lights, nav, IFF, oxygen
    plate(4.92, 5.20, 0.30, 0.44, 'LIGHTS', knobs=[(4.99, 0.37, 0.013), (5.06, 0.37, 0.013), (5.13, 0.37, 0.013)])
    plate(5.20, 5.52, 0.30, 0.44, 'TACAN', knobs=[(5.27, 0.39, 0.016), (5.45, 0.39, 0.016)],
          digits=(5.36, 0.37, 'CH 109'))
    plate(5.52, 5.84, 0.30, 0.44, 'IFF', knobs=[(5.58, 0.40, 0.012), (5.66, 0.40, 0.012), (5.74, 0.40, 0.012)],
          toggles=[(5.58, 0.34), (5.66, 0.34), (5.74, 0.34)])
    plate(5.84, 6.18, 0.30, 0.44, 'OXYGEN', knobs=[(5.95, 0.37, 0.020)], toggles=[(6.08, 0.35), (6.08, 0.40)])
    return im


def main():
    os.makedirs(OUT, exist_ok=True)
    panel().convert('RGB').save(os.path.join(OUT, 'ck_panel.png'))
    console().convert('RGB').save(os.path.join(OUT, 'ck_console.png'))
    print('[nf5 ck art] ->', OUT)


if __name__ == '__main__':
    main()
