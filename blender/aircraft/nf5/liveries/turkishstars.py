"""Türk Yıldızları display livery for the NF-5A skin atlas (blender/aircraft/nf5/textures.py --livery turkishstars).

Published with the game and the asset pack by the owner's decision (2026-12-09), outside CC BY-NC 4.0: the names, the
scheme and the insignia of the Turkish Air Force and the Türk Yıldızları team belong to their owners; this is an
unofficial fan depiction (ASSETS-LICENSE.md, "Display-team liveries").

The 2016–2025 display scheme is painted in model metres. The borders are read from metric orthophotos: photograph A (left
side) and P (right side), C (underside, two-seater) and H (upper wing), each with a camera solved from the published
dimensions of the airframe. The two sides carry different languages and fin emblems. Measurements, uncertainties,
photographic credits and links are in docs/aircraft/akrobasi.md §3.7. Shape references (Wikimedia Commons):

  A. Turkish Stars, Canadair NF-5A, 71-3046 - 2016 KLu Open Dagen — Gerard van der Schaaf, CC BY 2.0
     https://commons.wikimedia.org/wiki/File:Turkish_Stars,_Canadair_NF-5A,_71-3046_-_2016_KLu_Open_Dagen.jpg
  B. 2016 KLu Open Dagen - 71-4026 (28417215355) — Gerard van der Schaaf, CC BY 2.0
     https://commons.wikimedia.org/wiki/File:2016_KLu_Open_Dagen_-_71-4026_%2828417215355%29.jpg
  C. Turkish Stars 23-04-2017 Antalya — ErdenizS, CC BY-SA 2.0
     https://commons.wikimedia.org/wiki/File:Turkish_Stars_23-04-2017_Antalya.jpg
  D. Turkish Stars NF-5 (53713863074) — Erdeniz Sanlav, CC BY 2.0
     https://commons.wikimedia.org/wiki/File:Turkish_Stars_NF-5_%2853713863074%29.jpg
  E. NF-5 fighter jets in close formation, 2016 RNAF airshow — Hnapel, CC BY-SA 4.0
     https://commons.wikimedia.org/wiki/File:NF-5_fighter_jets_in_close_formation,_2016_RNAF_airshow.jpg
  F. TurkishStars Teknofest2019 (12) — CeeGee, CC BY-SA 4.0
     https://commons.wikimedia.org/wiki/File:TurkishStars_Teknofest2019_%2812%29.jpg
  H. Turkish Stars in Konya, 2025 — Jim van de Burgt, CC0
     https://commons.wikimedia.org/wiki/File:Turkish_Stars_in_Konya,_2025.jpg
  J. Turkish Stars - NF-5 - Vliegbasis Leeuwarden (27568783281) — Frans Berkelaar, CC BY 2.0
     https://commons.wikimedia.org/wiki/File:Turkish_Stars_-_NF-5_-_Vliegbasis_Leeuwarden_%2827568783281%29.jpg
  N. 2016 KLu Open Dagen - 71-3048 (28417216315) — Gerard van der Schaaf, CC BY 2.0
     https://commons.wikimedia.org/wiki/File:2016_KLu_Open_Dagen_-_71-3048_%2828417216315%29.jpg
  P. 2016 KLu Open Dagen - 71-3049 (28312169182) — Gerard van der Schaaf, CC BY 2.0
     https://commons.wikimedia.org/wiki/File:2016_KLu_Open_Dagen_-_71-3049_%2828312169182%29.jpg

Emblems and lettering are representative drawings (resmî işaretlerin temsilî kopyası): geometric crescent / star /
jets, system fonts, a plain shield and a plain round badge; the pilot's name and the signature on the spine are left
out on purpose.

Hooks for textures.py: paint(T) -> (M, 3) sRGB, META (the game's livery index entry).
"""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageChops

RED = '#a90f27'                 # gloss red albedo (sunlit photos read ~ sRGB 205,20,45 after exposure)
WHITE = '#f4f4f1'
# The greys of the upper side are a metallic silver on the aircraft. The atlas shares its metalness with the standard paint, so
# they carry the brightness the silver has on the photographs (71-3046, 71-3048, 71-3049) as a plain colour.
GREY = '#9ba1a7'                # anti-glare band
SPINE = '#aab0b5'               # dorsal panel behind the canopy, pinstripe, position number
FIELD = '#8b9096'               # fields over the roots of wing and stabiliser, rear of the stabiliser
PEARL = '#d3d6d5'               # light grey fields of the upper wing
INK = '#202326'
NUMBER = '46'                   # tip-tank number (tail number of 71-3046)
POSITION = '7'                  # formation position on the spine (71-3046 flew as no. 7 in 2016)
# Word by word from the reader's left to right, first and last station (71-3046 on the left, 71-3049 on the right): the two
# drain slots at 11.50 (panels.py) stand in the gap before the word FORCE, and behind TÜRK. Caps .112 m, centred between the slots.
SERVICE_TITLES = {
    -1: (('TURKISH', 10.563, 11.143), ('AIR', 11.209, 11.419), ('FORCE', 11.562, 11.980)),
    1: (('TÜRK', 11.866, 11.562), ('HAVA', 11.436, 11.153), ('KUVVETLERİ', 11.068, 10.374)),
}
TITLE_Z, TITLE_CAP = 1.485, .112
F_TEAM = '/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf'
F_AF = '/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf'
F_NUM = '/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf'

# smoke oil is sprayed into the exhaust: the trails leave the two nozzles (geom.NOZ_EXIT 14.31 + 0.12, y ±0.28,
# z 1.515) -> model [y, z - CG_Z, s - CG_S]
META = {
    'name': 'Türk Yıldızları',
    'default': True,
    'swatch': [RED, WHITE],
    'smoke': {'colors': ['white', 'red'], 'points': [[-0.28, 0.165, 6.03], [0.28, 0.165, 6.03]]},
}

PPM = 1200                      # pixels per metre of the decal canvases (several times the atlas texel density)


def hx(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


# ------------------------------------------------------------------------------------------------ decal drawing
class Canvas:
    """Coverage mask in metres (x right, y up), drawn at 2x and downsampled for clean edges."""

    def __init__(self, w, h, ppm=PPM, ss=2):
        self.k = ppm * ss
        self.ss = ss
        self.w, self.h = w, h
        self.m = Image.new('L', (int(round(w * self.k)), int(round(h * self.k))), 0)
        self.d = ImageDraw.Draw(self.m)

    def P(self, x, y):
        return (x * self.k, (self.h - y) * self.k)

    def circle(self, cx, cy, r, fill=255):
        self.d.ellipse([*self.P(cx - r, cy + r), *self.P(cx + r, cy - r)], fill=fill)

    def poly(self, pts, fill=255):
        self.d.polygon([self.P(x, y) for x, y in pts], fill=fill)

    def star(self, cx, cy, r, rot=0.0, fill=255, inner=0.382):
        pts = []
        for k in range(10):
            a = math.pi / 2 + rot + k * math.pi / 5
            rr = r if k % 2 == 0 else r * inner
            pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
        self.poly(pts, fill)

    def image(self, rgb):
        m = self.m.resize((max(1, self.m.width // self.ss), max(1, self.m.height // self.ss)), Image.LANCZOS)
        im = Image.new('RGBA', m.size, tuple(rgb) + (255,))
        im.putalpha(m)
        return im


def text(t, cap_m, font, rgb, stroke_m=0, tracking_m=0):
    """Text image whose capital height is cap_m metres at PPM; returns (image, width in metres)."""
    probe = ImageFont.truetype(font, 400)
    _, tp, _, b = probe.getbbox('H')
    f = ImageFont.truetype(font, int(round(400 * cap_m * PPM / (b - tp))))
    asc, desc = f.getmetrics()
    tracking = tracking_m * PPM
    w = round(f.getlength(t) + tracking * (len(t) - 1)) + 40
    im = Image.new('RGBA', (w, asc + desc + 40), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    style = dict(font=f, fill=tuple(rgb) + (255,), stroke_width=round(stroke_m * PPM))
    if tracking:
        for i, ch in enumerate(t):
            x = f.getlength(t[:i + 1]) - f.getlength(ch) + i * tracking
            draw.text((20 + round(x), 20), ch, **style)
    else:
        draw.text((20, 20), t, **style)
    im = im.crop(im.getbbox())
    return im, im.width / PPM


def crescent_star(D, rgb=(255, 255, 255), star_dx=0.72, star_r=0.25, thick=0.25):
    """Plain crescent + five-pointed star, D = crescent outer diameter (m); opens toward +x. (image, width m)"""
    R = D / 2
    c = Canvas(R * (1 + star_dx + star_r) + R * 0.15, D + 0.01)
    cx, cy = R + 0.005, c.h / 2
    c.circle(cx, cy, R)
    c.circle(cx + R * thick, cy, R * (1 - thick * 0.8), 0)
    c.star(cx + R * star_dx, cy, R * star_r, rot=math.pi / 2)        # a point toward the crescent
    return c.image(rgb), c.w


def curve(points, n=10):
    """Smooth line through the points (Catmull-Rom), from the first to the last."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    out = [.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
           for a, b, c, d in zip(p, p[1:], p[2:], p[3:])]
    return np.vstack(out + [p[-2:-1]])


def jet(c, x, y, heading, length):
    """Small aircraft seen from above, nose along the heading (radians)."""
    shapes = (((.50, 0), (.34, .045), (-.42, .055), (-.50, 0), (-.42, -.055), (.34, -.045)),
              ((.14, 0), (-.12, .36), (-.24, .36), (-.14, 0), (-.24, -.36), (-.12, -.36)),
              ((-.28, 0), (-.42, .19), (-.50, .19), (-.44, 0), (-.50, -.19), (-.42, -.19)))
    ca, sa = math.cos(heading) * length, math.sin(heading) * length
    for shape in shapes:
        c.poly([(x + u * ca - v * sa, y + u * sa + v * ca) for u, v in shape])


# Outline of the left fin emblem (station, height), read from the metric orthophoto of 71-3046: a crescent whose upper horn
# splits into three smoke trails. Each row is one smooth stretch; the stretches meet in tips and notches.
FIN_LEFT = (
    ((12.80, 2.43), (12.70, 2.366), (12.60, 2.326), (12.50, 2.313), (12.40, 2.325), (12.30, 2.36), (12.20, 2.42), (12.10, 2.525), (12.035, 2.65),
     (12.00, 2.78), (12.00, 2.87), (12.02, 2.96), (12.06, 3.04), (12.12, 3.115), (12.20, 3.18), (12.29, 3.225)),
    ((12.29, 3.225), (12.20, 3.14), (12.13, 3.03), (12.09, 2.92), (12.07, 2.80)),
    ((12.07, 2.80), (12.095, 2.90), (12.145, 3.00), (12.21, 3.09), (12.28, 3.15), (12.36, 3.185)),
    ((12.36, 3.185), (12.28, 3.12), (12.21, 3.02), (12.165, 2.90), (12.145, 2.76)),
    ((12.145, 2.76), (12.175, 2.86), (12.22, 2.96), (12.28, 3.05), (12.35, 3.105), (12.43, 3.135)),
    ((12.43, 3.135), (12.35, 3.08), (12.29, 3.00), (12.245, 2.90), (12.225, 2.79), (12.235, 2.68), (12.27, 2.58), (12.33, 2.50), (12.41, 2.435),
     (12.50, 2.40), (12.60, 2.39), (12.70, 2.40), (12.80, 2.43)))


def fin_emblem():
    """Left fin: crescent with three trails, three small jets ahead of them, and an upright star.
    Returns (image, width m, centre (s, z)); x = aft."""
    s0, z0 = 11.95, 2.27
    c = Canvas(1.20, 1.08)
    c.poly(np.vstack([curve(row) for row in FIN_LEFT]) - (s0, z0))
    for s, z in ((12.365, 3.255), (12.435, 3.210), (12.505, 3.165)):
        jet(c, s - s0, z - z0, math.radians(21), .118)
    c.star(12.93 - s0, 2.585 - z0, .178)
    return c.image((255, 255, 255)), c.w, (s0 + c.w / 2, z0 + c.h / 2)


def fin_emblem_right():
    """Right fin: plain crescent and star (photograph P, shifted to the fin lamp's station)."""
    s0, z0 = 12.0, 2.22
    c = Canvas(1.16, .84)
    c.circle(12.415 - s0, 2.64 - z0, .385)
    c.circle(12.516 - s0, 2.64 - z0, .302, 0)
    c.star(12.90 - s0, 2.64 - z0, .181, rot=math.pi / 2)
    return c.image((255, 255, 255)), c.w, (s0 + c.w / 2, z0 + c.h / 2)


def paste_centered(dst, src, fx, fy):
    dst.alpha_composite(src, (int(dst.width * fx - src.width / 2), int(dst.height * fy - src.height / 2)))


def team_shield(h=0.33):
    """Representative team badge: white-edged red shield with a round foot, a row of eight stars in its white head, a white
    crescent and star across a plain bar (no lettering)."""
    w = h * .86

    def outline(e, top):
        t = np.linspace(0, math.pi, 40)
        foot = h * .50
        return [(e, top)] + [(w / 2 - (w / 2 - e) * math.cos(a), foot - (foot - e) * math.sin(a) ** .85) for a in t] + [(w - e, top)]
    c = Canvas(w, h)
    c.poly(outline(0, h))
    im = c.image(hx(WHITE))
    e = h * .035
    c = Canvas(w, h)
    c.poly(outline(e, h * .80))
    for i in range(8):
        c.star(w * (.10 + .80 * i / 7), h * .90, h * .036)
    im.alpha_composite(c.image(hx(RED)))
    c = Canvas(w, h)
    c.poly([(e * 1.6, h * .475), (w - e * 1.6, h * .475), (w - e * 1.6, h * .515), (e * 1.6, h * .515)])
    im.alpha_composite(c.image(hx(WHITE)))
    cs, _ = crescent_star(h * .36, star_dx=.70, star_r=.30)
    paste_centered(im, cs, .52, .52)
    return im, w


def af_badge(d=0.20):
    """Representative round badge (stands in for the air force emblem): dark ring, crescent and star."""
    c = Canvas(d, d)
    c.circle(d / 2, d / 2, d / 2)
    c.circle(d / 2, d / 2, d / 2 * 0.86, 0)
    im = c.image(hx(INK))
    cs, _ = crescent_star(d * 0.52, rgb=hx(INK), star_dx=0.72, star_r=0.27)
    paste_centered(im, cs, 0.52, 0.5)
    return im, d


def team_name(words, emblem, side):
    """Italic inscription with the crescent standing across it: the first word ends at the crescent, the second starts inside it.
    Sizes from the metric side views; returns (image, width m)."""
    total, first, mark_at, second = (.79, .385, .405, .505) if side < 0 else (.86, .295, .275, .385)
    im = Image.new('RGBA', (round(total * PPM), round(.32 * PPM)))
    mark = emblem.crop(emblem.getbbox())
    mark = mark.resize((round(.30 * PPM * mark.width / mark.height), round(.30 * PPM)), Image.Resampling.LANCZOS)
    im.alpha_composite(mark, (round(mark_at * PPM), round(.01 * PPM)))
    base = round(.200 * PPM)                                # base line of the letters, from the upper edge
    for word, x0, x1 in ((words[0], 0, first), (words[1], second, total)):
        tile, _ = text(word, .068, F_TEAM, hx(WHITE))
        tile = tile.resize((round((x1 - x0) * PPM), tile.height), Image.Resampling.LANCZOS)
        im.alpha_composite(tile, (round(x0 * PPM), base - tile.height))
    return im, total


def formation_stars(w=.22):
    """Eight small white marks in the 1/2/3/2 arrangement visible on tank 46."""
    c = Canvas(w, w * .56)
    for y, xs in ((.88, (.50,)), (.64, (.29, .71)), (.39, (.08, .50, .92)), (.14, (.29, .71))):
        for x in xs:
            c.star(x * w, y * c.h, w * .077)
    return c.image(hx(WHITE)), w


def tank_number(side):
    digits, _ = text(NUMBER, .12, F_NUM, hx(WHITE))
    badge, _ = crescent_star(.12)
    # In the starboard photograph the star lies between the crescent and the digits.
    # The side projector already gives the decal its outside reading direction.
    pieces = (digits, badge) if side < 0 else (badge, digits)
    gap = round(.012 * PPM)
    im = Image.new('RGBA', (sum(i.width for i in pieces) + gap, max(i.height for i in pieces)))
    im.alpha_composite(pieces[0], (0, (im.height - pieces[0].height) // 2))
    im.alpha_composite(pieces[1], (pieces[0].width + gap, (im.height - pieces[1].height) // 2))
    return im


def service_title_field(T):
    """Feather the panel weathering around the printed bounds on each flank."""
    field = np.zeros(T.M, np.float32)
    for side, words in SERVICE_TITLES.items():
        a, b = sorted((words[0][1], words[-1][2]))
        along = T.s01((b - a) / 2 + .04, (b - a) / 2, np.abs(T.s - (a + b) / 2))
        across = T.s01(TITLE_CAP / 2 + .035, TITLE_CAP / 2 + .01, np.abs(T.z - TITLE_Z))
        field += T.fus * (T.ny * side > .25) * along * across
    return field


# Outline of the emblem under the port wing (station, distance from the centreline), read from photograph C. The wing bends
# up in flight: the position lamp shows by how much the outer part appears too far forward and inboard (settle()).
UNDER_WING = (
    ((9.49, 2.33), (9.50, 2.20), (9.485, 2.07), (9.43, 1.93), (9.33, 1.82), (9.20, 1.745), (9.05, 1.71), (8.90, 1.715), (8.75, 1.755), (8.62, 1.84),
     (8.53, 1.95), (8.475, 2.07), (8.445, 2.17), (8.43, 2.27)),
    ((8.43, 2.27), (8.47, 2.19), (8.50, 2.08), (8.55, 1.98), (8.62, 1.90), (8.72, 1.85)),
    ((8.72, 1.85), (8.62, 1.94), (8.565, 2.03), (8.53, 2.13), (8.505, 2.23), (8.50, 2.33)),
    ((8.50, 2.33), (8.53, 2.24), (8.56, 2.13), (8.61, 2.03), (8.68, 1.95), (8.79, 1.89)),
    ((8.79, 1.89), (8.69, 1.97), (8.635, 2.07), (8.60, 2.18), (8.585, 2.28), (8.59, 2.37)),
    ((8.59, 2.37), (8.625, 2.27), (8.66, 2.16), (8.72, 2.06), (8.81, 1.99), (8.95, 1.945), (9.08, 1.93), (9.20, 1.945), (9.30, 1.985), (9.39, 2.06),
     (9.45, 2.17), (9.49, 2.33)))


def underwing_emblem():
    """Port lower wing, seen from below. Returns (image, width m, centre (s, |y|))."""
    s0, s1, y0, y1 = 8.35, 9.80, 1.65, 2.95
    c = Canvas(y1 - y0, s1 - s0)

    def settle(p):
        p = np.asarray(p, float)
        t = np.clip((p[..., 1] - 1.2) / 2, 0, None) ** 1.5
        return p + np.stack([.20 * t, .15 * t], -1)
    q = settle(np.vstack([curve(row) for row in UNDER_WING]))
    c.poly(np.column_stack([q[:, 1] - y0, s1 - q[:, 0]]))
    s, y = settle((9.385, 2.555))
    c.star(y - y0, s1 - s, .183, rot=math.radians(-94))
    return c.image(hx(WHITE)), c.w, ((s0 + s1) / 2, (y0 + y1) / 2)


# Red scales of the forward belly: front apex, rear apex, horn (station, distance from the centreline)
SCALES = ((2.58, 2.84, 3.26, .32), (3.36, 3.68, 4.16, .36), (4.12, 4.46, 5.02, .39), (4.85, 5.20, 5.76, .41), (5.58, 5.99, 6.44, .43))
# White bands behind the intakes, at the centreline; all sweep aft along the same curve
BANDS = ((5.99, 6.32), (6.75, 7.03), (7.52, 7.76), (8.34, 8.55), (9.14, 9.29))
SWEEP = np.array([[0, 0], [.06, .006], [.12, .022], [.18, .048], [.24, .088], [.30, .148], [.36, .25], [.42, .42], [.50, .65], [.60, .90], [.70, 1.13], [.80, 1.33]])
BAND_END = .765                 # the bands run out in a point at the outer edge of the nacelle


def belly_white(T):
    """White share of the underside: forward of the intakes a white belly with red scales whose horns point aft; behind
    them a red belly with white bands that run out over the nacelles and the wing roots."""
    s01, s, span = T.s01, T.s, T.ay
    e = .006
    fwd = np.ones(T.M, np.float32)
    for front, rear, horn, half in SCALES:
        t = np.clip(span / half, 0, 1)
        a, b = front + (horn - front) * t**3.4, rear + (horn - rear) * t**2.4
        fwd -= s01(a - e, a + e, s) * s01(b + e, b - e, s) * (span < half)
    u = s - np.interp(span, SWEEP[:, 0], SWEEP[:, 1])
    slope = np.interp(span, SWEEP[:-1, 0], np.diff(SWEEP[:, 1]) / np.diff(SWEEP[:, 0]))
    soft = e * np.sqrt(1 + slope**2)                       # the same edge width across the swept part
    aft = np.zeros(T.M, np.float32)
    keep = np.sqrt(np.clip((BAND_END - span) / .22, 0, 1))
    for a, b in BANDS:
        b = a + (b - a) * keep
        aft = np.maximum(aft, s01(a - soft, a + soft, u) * s01(b + soft, b - soft, u) * (keep > .1))
    body = ~T.nacelle
    return np.where(body & (s < 5.99 + np.interp(span, SWEEP[:, 0], SWEEP[:, 1])), np.clip(fwd, 0, 1), aft)


# ------------------------------------------------------------------------------------------------ the paint
def paint(T):
    G = T.geom
    s01, at = T.s01, np.interp
    s, z, ay, nz, ny = T.s, T.z, T.ay, T.nz, T.ny
    red, white, grey, spine, field = T.hex(RED), T.hex(WHITE), T.hex(GREY), T.hex(SPINE), T.hex(FIELD)
    col = np.tile(white, (T.M, 1))

    def put(c, w):
        w = np.clip(w, 0, 1)[:, None]
        col[:] = col * (1 - w) + c[None, :] * w

    e = 0.006                                               # half the edge softness (m): crisp paint lines
    ez = e * np.maximum(np.sqrt(np.clip(1 - nz**2, 0, 1)), .06)   # the same edge for borders given by the height
    f = T.fus.astype(np.float32)
    body, nac = f * ~T.nacelle, T.nacelle.astype(np.float32)

    # --- underside. The red belly ends at the lower edge of the flanks and, behind the intakes, at the wing root.
    edge = at(s, [2.4, 3.2, 4.2, 5.6, 6.2, 7.2, 7.5, 9.90, 10.3], [1.092, 1.092, 1.082, 1.090, 1.09, 1.12, 1.24, 1.24, 1.12])
    under = f * s01(edge + ez, edge - ez, z) * (nz < .35) * (s < 10.3)
    under = np.maximum(under, nac * s01(1.185 + ez, 1.185 - ez, z) * (nz < 0) * (s < 7.6))
    # behind the wing it is not seen from the side (photographs P and S: white down to the lower edge)
    keel = at(s, [10.3, 11.5, 12.0, 12.7, 13.4, 13.9], [.58, .57, .54, .47, .42, .39])
    under = np.maximum(under, f * s01(keel + e, keel - e, ay) * (nz < -.2) * (s >= 10.3) * (s < 13.90))
    wing_under = (T.wing & (nz < 0)).astype(np.float32)
    put(red, np.maximum(under, wing_under))
    put(white, under * belly_white(T))

    # --- red nose; the points of its scalloped rear edge lie on the flanks at z 1.30
    cap = at(z, [1.02, 1.10, 1.15, 1.20, 1.26, 1.30, 1.34, 1.40, 1.44, 1.50], [1.68, 1.70, 1.725, 1.77, 1.85, 1.915, 1.83, 1.725, 1.68, 1.62])
    put(red, body * s01(cap + e, cap - e, s))

    put(red, T.fitting * (s > .28) * (s < .90))            # the pitot's base carries the red of the nose
    put(red, T.fitting * (s > 6.6) * (z < 1.24))           # fairings, scoops and lamps' frames on the red belly
    put(white, T.fitting * (s > 2.6) * (s < 3.16) * (z < 1.02))       # blade aerial under the nose

    # --- red band: a point at s 2.75, over the flank to the intake, over the crest of the nacelle and up to the fin
    KU = [2.75, 3.30, 3.75, 4.70, 5.15, 5.60, 6.05, 6.42, 6.80, 7.17, 7.56, 8.09, 8.68, 9.30, 10.0, 10.5, 10.9]
    ZU = [1.303, 1.355, 1.400, 1.500, 1.550, 1.600, 1.650, 1.700, 1.750, 1.800, 1.850, 1.900, 1.950, 2.000, 2.050, 2.085, 2.40]
    hi = at(s, KU, ZU)
    hi = np.where(s > 10.85, 9.0, hi)
    lo_nac = at(s, [6.0, 6.3, 6.84, 7.4, 8.3, 9.2, 10.2, 10.6], [1.615, 1.635, 1.70, 1.75, 1.80, 1.80, 1.72, 1.55])
    # Behind s 7 the lower edge lies on the inner slope of the nacelle's crest: there the border is given by the distance from
    # the centreline (photograph H); the crest itself is white, the trough beside the fin red down to the chute.
    lo = np.where(T.nacelle, lo_nac, at(s, [2.75, 3.9, 5.0, 6.2, 6.6, 6.9, 7.3, 7.8], [1.303, 1.270, 1.238, 1.200, 1.200, 1.70, 1.74, 1.50]))
    inner = at(s, [7.2, 7.6, 8.5, 9.4, 10.1, 10.8, 11.6, 12.6, 14.0], [.60, .50, .40, .305, .245, .225, .215, .205, .205])
    band = f * s01(lo - ez, lo + ez, z) * s01(hi + ez, hi - ez, z) * s01(inner + e, inner - e, ay) * (s > 2.75) * (s < 14.0)
    band *= (np.abs(ny) > .1) | (s > 9.0)
    put(red, band)
    put(red, T.of('chute').astype(np.float32))              # drag chute housing under the rudder

    # --- intakes: the outer lip bright, the inner wall and the floor red like the band that runs into them, darker further in
    lip = at(z, [1.2, 1.3, 1.45, 1.6], [6.33, 6.31, 6.25, 6.05])
    duct = T.duct.astype(np.float32)
    put(red, duct)
    put(T.hex('#7d0a1c'), duct * s01(6.7, 7.3, s))
    rim = nac * (s < lip + .02) * (s < 6.45) * (T.ns < -.35)
    put(red, rim)
    put(T.hex('#e9ebea'), rim * s01(.625, .65, ay))

    # --- grey anti-glare band: across the nose ahead of the windscreen, swept aft down each flank, running out in a stripe
    front = at(z, [1.505, 1.52, 1.56, 1.62, 1.70, 1.78, 1.82], [3.62, 3.52, 3.42, 3.335, 3.265, 3.225, 3.20])
    rear = at(z, [1.52, 1.535, 1.56, 1.62, 1.70, 1.78, 1.86], [4.30, 3.95, 3.84, 3.745, 3.665, 3.61, 3.565])
    put(grey, body * s01(front - e, front + e, s) * s01(rear + e, rear - e, s) * s01(1.502, 1.510, z) * (s < 4.35))
    pz = at(s, [3.9, 4.3, 4.6, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 7.9], [1.520, 1.527, 1.550, 1.597, 1.660, 1.720, 1.790, 1.858, 1.915, 1.945])
    pw = at(s, [3.9, 4.2, 5.0, 6.2, 7.0, 7.95], [.018, .013, .010, .011, .009, .0]) + 1e-4
    put(spine, body * (np.abs(ny) > .2) * s01(pw + .003, pw - .002, np.abs(z - pz)) * (s > 3.9) * (s < 7.9))

    # --- grey spine from s 7.9 to 10.3, its front edge swept up and aft
    sp_lo = at(s, [7.8, 8.5, 9.5, 10.3], [1.985, 2.005, 2.045, 2.085])
    sp_front = at(z, [1.98, 2.02, 2.08, 2.15, 2.22, 2.30, 2.36], [7.88, 7.955, 8.02, 8.07, 8.105, 8.135, 8.15])
    put(spine, body * s01(sp_lo - ez, sp_lo + ez, z) * s01(sp_front - e, sp_front + e, s) * (s < 10.32) * (1 - band))

    # --- grey fields over the wing root and over the stabiliser, both with a round aft end
    flank = f * (np.abs(ny) > .15)
    for end, top, r, foot, rise in ((10.24, 1.445, .15, G.WING_Z, ((7.50, 1.29), (8.60, 1.33), (9.50, 1.415), (9.90, 1.440))),
                                    (13.32, 1.378, .12, 1.10, ((11.85, 1.11), (12.50, 1.22), (12.85, 1.32), (13.05, 1.365)))):
        ks, kz = zip(*rise, (end - r, top))
        crest = at(s, ks, kz)
        tail = np.hypot(np.maximum(s - (end - r), 0), np.maximum(z - (top - r), 0)) - r
        put(field, flank * s01(foot - ez, foot + ez, z) * s01(crest + ez, crest - ez, z) * s01(e, -e, tail) * (s > ks[0]) * (s < end) * (nz > -.5))

    # --- fin, rudder and tip tanks red, dark cap on the fin; underside of the stabiliser red
    put(red, (T.fin | T.tank | (T.stab & (nz < 0))).astype(np.float32))
    put(T.hex('#5d1021'), T.fin * s01(3.975, 3.985, z))

    # --- upper wing: a red sweep from the leading edge at the root to the rear of the tip, between white channels
    up = (T.wing & (nz >= 0)).astype(np.float32)
    mid = at(ay, [1.20, 1.60, 1.80, 2.00, 2.30, 2.60, 3.00, 3.30, 3.72], [8.02, 8.36, 8.60, 8.84, 9.10, 9.33, 9.57, 9.69, 9.80])
    half = at(ay, [1.20, 1.60, 2.00, 2.30, 2.60, 3.00, 3.72], [.003, .018, .048, .074, .100, .125, .150])
    d = np.abs(s - mid)
    channel = half + at(ay, [1.2, 1.6, 2.6, 3.7], [.04, .075, .11, .12])
    put(T.hex(PEARL), up * s01(channel - e, channel + e, d))
    put(red, up * s01(half + e, half - e, d) * (ay > 1.18))
    st = (T.stab & (nz >= 0)).astype(np.float32)
    mid = at(ay, [.80, 1.35, 1.65, 1.95, 2.15], [12.20, 12.60, 12.81, 13.00, 13.10])
    half = at(ay, [.80, 1.35, 2.15], [.003, .035, .090])
    d = np.abs(s - mid)
    # behind the stripes the grey of the field on the flank goes on, ahead of them a lighter one
    clear = st * s01(half + .07 - e, half + .07 + e, d)
    put(field, clear * (s > mid))
    put(T.hex(PEARL), clear * (s < mid))
    put(red, st * s01(half + e, half - e, d))

    # The tank and upper deck share the fin's glossy skin material. Offset the
    # sky-facing red locally, before white markings, leaving the vertical fin alone.
    upper_red = T.tank | T.wing | T.stab | (T.fus & (s > 6.0) & (z > 1.62))
    red_coverage = np.clip((col[:, 0] - col[:, 1]) / (red[0] - red[1]), 0, 1)
    exposure = upper_red * s01(-.04, .66, nz) * red_coverage
    col += exposure[:, None] * (T.hex('#700014') - red)
    # The deck is less exposed than the tank crown. Retain enough red pigment
    # there to keep broad, neutral reflections from turning the coat grey.
    col[:, 0] += exposure * T.fus * (17 / 255)
    rgb = col
    fe, fw, fc = fin_emblem()
    T.stamp(rgb, fe, 'side', fc, fw, side=-1, mask=T.fin)
    # The right fin has a plain crescent with an aft star, in both single- and two-seat photos.
    simple, sw, sc = fin_emblem_right()
    T.stamp(rgb, simple.transpose(Image.Transpose.FLIP_LEFT_RIGHT), 'side', sc, sw, side=1, mask=T.fin)
    emblem, width, anchor = underwing_emblem()
    T.stamp(rgb, emblem, 'bottom', anchor, width, side=-1, mask=T.wing)

    shield, shw = team_shield()
    badge, bdw = af_badge(.235)
    num, _ = text(POSITION, .38, F_NUM, hx(SPINE))
    num = num.resize((round(.68 * PPM), round(.42 * PPM)), Image.Resampling.LANCZOS)
    stars, starw = formation_stars()
    for sd, words in ((-1, ('TURKISH', 'STARS')), (1, ('TÜRK', 'YILDIZLARI'))):
        team, team_width = team_name(words, fe, sd)
        for word, first, last in SERVICE_TITLES[sd]:
            lettering, _ = text(word, TITLE_CAP, F_AF, hx(INK), stroke_m=.0032)
            width = abs(last - first)
            above = lettering.height / PPM - TITLE_CAP                # (the dots of Ü and İ stand over the capitals)
            lettering = lettering.resize((lettering.width, max(1, round(lettering.width / width * lettering.height / PPM))), Image.Resampling.LANCZOS)
            T.stamp(rgb, lettering, 'side', ((first + last) / 2, TITLE_Z + above / 2), width, side=sd, mask=T.fus)
        T.stamp(rgb, team, 'side', (5.40 + .02 * (sd > 0), 1.40), team_width, side=sd, mask=T.fus)
        T.stamp(rgb, shield, 'side', (6.60 + .03 * (sd > 0), 1.40), shw, side=sd, mask=T.fus)
        T.stamp(rgb, badge, 'side', (12.23 - .15 * (sd > 0), TITLE_Z - .01), bdw, side=sd, mask=T.fus)
        T.stamp(rgb, num, 'side', (6.80, 2.21), .68, side=sd, mask=T.fus, facing=.05)
        outer = T.tank & (T.y * sd > 0)
        T.stamp(rgb, stars, 'side', (8.80, G.tank_at(8.80)[2]), starw, side=sd, mask=outer)
        T.stamp(rgb, tank_number(sd), 'side', (10.28, G.tank_at(10.28)[2]), .44, side=sd, mask=outer)
    return rgb
