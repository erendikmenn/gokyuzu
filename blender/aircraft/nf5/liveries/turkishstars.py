"""Türk Yıldızları display livery for the NF-5A skin atlas (blender/aircraft/nf5/textures.py --livery turkishstars).

Published with the game and the asset pack by the owner's decision (2026-12-09), outside CC BY-NC 4.0: the names, the
scheme and the insignia of the Turkish Air Force and the Türk Yıldızları team belong to their owners; this is an
unofficial fan depiction (ASSETS-LICENSE.md, "Display-team liveries").

The 2016–2025 display scheme is painted in model metres. Side fits use pitot, nozzle and fin-tip corners.
Two independent underside views establish the pitch and direction of the belly scallops and the port-wing
mark. The two sides carry different languages and fin emblems. Measurements, uncertainties, photographic
credits and links are in docs/aircraft/akrobasi.md §3.7. Shape references (Wikimedia Commons):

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
GREY = '#767c83'                # anti-glare band, position number
SPINE = '#8e9399'               # dorsal panel behind the canopy, lower aft swooshes
INK = '#202326'
NUMBER = '46'                   # tip-tank number (tail number of 71-3046)
POSITION = '7'                  # formation position on the spine (71-3046 flew as no. 7 in 2016)
# Station, printed width/height and extra letter spacing in metres. The English
# capitals have the same stroke scale as the Turkish capitals without accents.
SERVICE_TITLES = {
    -1: ('TURKISH AIR FORCE', 10.89, 1.56, .127, .0098),
    1: ('TÜRK HAVA KUVVETLERİ', 10.81, 1.72, .153, 0),
}
F_TEAM = '/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf'
F_AF = '/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf'
F_NUM = '/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf'

# smoke oil is sprayed into the exhaust: the trails leave the two nozzles (geom.NOZ_EXIT 14.36 + 0.25, y ±0.30,
# z 1.305) -> model [y, z - CG_Z, s - CG_S]
META = {
    'name': 'Türk Yıldızları',
    'default': True,
    'swatch': [RED, WHITE],
    'smoke': {'colors': ['white', 'red'], 'points': [[-0.3, -0.045, 6.86], [0.3, -0.045, 6.86]]},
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


def fin_emblem():
    """Fin emblem as photographed on 71-3046 (left side, x = aft): a crescent whose upper horn becomes three smoke
    trails led by three small jets, and a star at the opening. Returns (image, width m, centre (s, z))."""
    s0, z0 = 11.85, 2.25
    c = Canvas(1.30, 1.20)
    C1, R = (12.43 - s0, 2.80 - z0), 0.47
    C2, r2 = (12.585 - s0, 2.835 - z0), 0.395
    c.circle(*C1, R)
    c.circle(*C2, r2, 0)
    wedge = Image.new('L', c.m.size, 255)                   # the trail sector (40..150 deg about C1) is drawn apart
    pts = [c.P(*C1)] + [c.P(C1[0] + 2 * math.cos(math.radians(a)), C1[1] + 2 * math.sin(math.radians(a)))
                        for a in np.linspace(40, 150, 24)]
    ImageDraw.Draw(wedge).polygon(pts, fill=0)
    c.m = ImageChops.multiply(c.m, wedge)
    c.d = ImageDraw.Draw(c.m)
    for rr, wid, a_end in ((0.445, 0.050, 72), (0.375, 0.046, 66), (0.305, 0.042, 61)):
        po, pi = [], []
        for a in np.linspace(152, a_end, 60):
            t = (152 - a) / (152 - a_end)
            hw = wid * (1 - 0.55 * t) / 2
            ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
            po.append((C1[0] + (rr + hw) * ca, C1[1] + (rr + hw) * sa))
            pi.append((C1[0] + (rr - hw) * ca, C1[1] + (rr - hw) * sa))
        c.poly(po + pi[::-1])
        a = math.radians(a_end - 4)                          # small jet heading along the clockwise tangent
        hx_, hy_ = C1[0] + rr * math.cos(a), C1[1] + rr * math.sin(a)
        tx, ty = math.sin(a), -math.cos(a)
        nx, ny = -ty, tx
        L = 0.075

        def J(u, v):
            return (hx_ + tx * u * L + nx * v * L, hy_ + ty * u * L + ny * v * L)
        c.poly([J(0.75, 0), J(0.05, 0.12), J(-0.05, 0.55), J(-0.25, 0.55), J(-0.30, 0.10), J(-0.55, 0.25),
                J(-0.62, 0.22), J(-0.55, 0), J(-0.62, -0.22), J(-0.55, -0.25), J(-0.30, -0.10), J(-0.25, -0.55),
                J(-0.05, -0.55), J(0.05, -0.12)])
    c.star(12.885 - s0, 2.575 - z0, 0.175, rot=math.radians(14))
    return c.image((255, 255, 255)), c.w, (s0 + c.w / 2, z0 + c.h / 2)


def paste_centered(dst, src, fx, fy):
    dst.alpha_composite(src, (int(dst.width * fx - src.width / 2), int(dst.height * fy - src.height / 2)))


def team_shield(h=0.22):
    """Representative team badge: white-edged red shield with a white header bar, a white crescent and star."""
    w = h * 0.82
    c = Canvas(w, h)
    c.poly([(0.0, h), (w, h), (w, h * 0.42), (w / 2, 0.0), (0.0, h * 0.42)])
    im = c.image(hx(WHITE))
    e = h * 0.07
    c = Canvas(w, h)
    c.poly([(e, h * 0.78), (w - e, h * 0.78), (w - e, h * 0.44), (w / 2, e * 1.6), (e, h * 0.44)])
    im.alpha_composite(c.image(hx(RED)))
    cs, _ = crescent_star(h * 0.40, star_dx=0.70, star_r=0.28)
    paste_centered(im, cs, 0.5, 0.52)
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


def team_name(words, emblem, cap=0.085):
    """Italic inscription crossing the central crescent; visible capital height is independent of total width."""
    left, _ = text(words[0], cap, F_TEAM, hx(WHITE))
    right, _ = text(words[1], cap, F_TEAM, hx(WHITE))
    mark = emblem.crop(emblem.getbbox())
    mark.thumbnail((round(.185 * PPM), round(.195 * PPM)), Image.Resampling.LANCZOS)
    w = left.width + right.width + round(.09 * PPM)
    im = Image.new('RGBA', (w, round(.21 * PPM)))
    im.alpha_composite(mark, (left.width, (im.height - mark.height) // 2))
    for tile, x in ((left, 0), (right, w - right.width)):
        im.alpha_composite(tile, (x, (im.height - tile.height) // 2))
    return im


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
    for side, (_, station, width, height, _) in SERVICE_TITLES.items():
        along = T.s01(width / 2 + .04, width / 2, np.abs(T.s - station))
        across = T.s01(height / 2 + .025, height / 2, np.abs(T.z - 1.50))
        field += T.fus * (T.ny * side > .25) * along * across
    return field


def underwing_emblem():
    """Port lower wing, seen from below. Path points are (station, distance from centreline), in metres."""
    s0, s1, y0, y1 = 7.45, 9.0, 1.48, 2.88
    c = Canvas(y1 - y0, s1 - s0)
    def xy(p):
        return (p[1] - y0, s1 - p[0])

    # One continuous cubic spine. Three tapered tracks open out at its forward
    # horn, meeting edge to edge across the solid blade. Keep each tip aft of
    # the swept leading edge, even on the coarser phone atlas.
    controls = np.array([(7.84, 2.52), (7.83, 1.66), (8.64, 1.44), (8.84, 2.34)])
    for track, start in ((-1, .033), (0, .016), (1, 0)):
        u = np.linspace(start, 1, 128)
        v = 1 - u
        center = np.column_stack((v**3, 3*v*v*u, 3*v*u*u, u**3)) @ controls
        tangent = np.column_stack((3*v*v, 6*v*u, 3*u*u)) @ np.diff(controls, axis=0)
        normal = np.column_stack((-tangent[:, 1], tangent[:, 0])) / np.linalg.norm(tangent, axis=1)[:, None]
        width = np.interp(u, [0, .16, .34, .52, .68, .85, 1], [.18, .17, .14, .116, .102, .064, 0])
        middle = center + normal * (track * width / 3)[:, None]
        half = width * np.interp(u, [start, .10, .22, .37, 1], [0, .075, .11, .17, .17])
        offset = normal * half[:, None]
        outline = np.concatenate((middle + offset, (middle - offset)[::-1]))
        c.poly([xy(point) for point in outline])
    c.star(*xy((8.73, 2.60)), .192, rot=math.radians(-81))
    return c.image(hx(WHITE)), c.w, ((s0 + s1) / 2, (y0 + y1) / 2)


def belly_bands(T, under):
    """Measured white intervals at |y|=.22 m, carried continuously over the belly, doors and wing roots."""
    coverage = np.zeros(T.M, np.float32)
    selection = (under > 0) & (T.s < 10.8) & (T.ay < .98)
    station, span = T.s[selection], T.ay[selection]
    # Each apex is forward of its two horns. A filleted V gives a round apex and straighter outer arms.
    sweep = np.sqrt(span**2 + .34**2) - math.hypot(.22, .34)
    slope = np.interp(station, (2., 5., 6.7, 9.9), (.68, 1.05, 1.55, 2.12))
    u = station - slope * sweep
    reach = np.interp(station, (2.0, 5.3, 6.3, 8.5, 10.8), (.39, .52, .67, .84, .94))
    taper = T.s01(reach, reach - .13, span)
    w = T.s01(2.556, 2.544, u)  # continuous white collar immediately behind the red nose
    for start, end in ((2.87, 3.28), (3.56, 4.04), (4.33, 4.72), (5.07, 5.48),
                       (5.86, 6.17), (6.56, 6.86), (7.32, 7.57), (8.12, 8.36), (8.96, 9.13)):
        half_width = (end - start) * .5 * taper
        distance = half_width - np.abs(u - (start + end) * .5)
        w = np.maximum(w, T.s01(-.006, .006, distance) * T.s01(0, .04, taper))
    coverage[selection] = w
    return coverage * under


# ------------------------------------------------------------------------------------------------ the paint
def paint(T):
    G = T.geom
    s01 = T.s01
    s, z, ay, nz, ny = T.s, T.z, T.ay, T.nz, T.ny
    red, white, grey, spine = T.hex(RED), T.hex(WHITE), T.hex(GREY), T.hex(SPINE)
    col = np.tile(white, (T.M, 1))

    def put(c, w):
        w = np.clip(w, 0, 1)[:, None]
        col[:] = col * (1 - w) + c[None, :] * w

    f = T.fus.astype(np.float32)
    e = 0.009                                               # edge softness (m): crisp paint lines
    side = np.abs(ny) > 0.12

    # The red cap has a mildly scalloped base. Its central tip extends aft on the sides.
    nose_end = 1.61 + .085 * np.exp(-((z-1.49)/.075)**2) * np.abs(ny)
    kb = [2.62, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 5.95]
    lo = np.interp(s, kb, [1.445, 1.36, 1.29, 1.23, 1.19, 1.16, 1.15, 1.15])
    hi = np.interp(s, kb, [1.445, 1.47, 1.49, 1.52, 1.56, 1.61, 1.66, 1.69])
    nzu = np.interp(s, [5.45, 6.6, 9.6, 10.4], [-.74, -.25, -.28, -.65])
    under = f * s01(nzu+.03, nzu-.08, nz)
    put(red, under)
    put(red, f * s01(nose_end + e, nose_end - e, s))

    # --- cheat band: point at s 2.62, widening to the intake lip
    band = s01(lo - e, lo + e, z) * s01(hi + e, hi - e, z) * (s > 2.60) * (s < 5.97) * side
    put(red, f * band)
    put(red, f * s01(6.02, 5.98, s) * (s > 5.6) * (ay > 0.42) * (z > 1.10) * (z < 1.72))   # intake lips
    # pinstripe above the band from s 4.2, closing onto the aft stripe at the intake top
    pz = np.interp(s, [4.2, 5.0, 5.6, 6.05], [1.60, 1.665, 1.70, 1.712])
    pw = 0.010 * s01(4.2, 4.6, s)
    put(red, f * side * s01(pw + 0.003, pw - 0.003, np.abs(z - pz)) * (s > 4.2) * (s < 6.1))
    # aft stripe: from the intake top to the fin, then the whole upper aft fuselage under the fin
    ks = [6.0, 6.25, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5, 10.0, 10.5, 11.0, 12.0, 12.5, 13.0, 13.5, 13.75, 13.95]
    lo2 = np.interp(s, ks, [1.705, 1.72, 1.73, 1.76, 1.80, 1.82, 1.82, 1.81, 1.80, 1.81, 1.81, 1.81, 1.79, 1.77, 1.71,
                            1.65, 1.61, 1.58])
    hi2 = np.interp(s, ks[:12], [1.722, 1.745, 1.78, 1.84, 1.89, 1.92, 1.95, 1.99, 2.03, 2.06, 2.08, 2.30])
    hi2 = np.where(s > 10.95, 9.0, hi2)
    stripe = s01(lo2 - e, lo2 + e, z) * s01(hi2 + e, hi2 - e, z) * (s > 6.0) * (s < 13.97)
    # The stripe's height profile meets the deck around s=10.55. Carry that
    # boundary across the crown as it rises past the side-facing texels.
    put(red, f * stripe * (side | (s > 10.0)))
    put(red, f * (s > 13.40) * (ay < 0.235) * s01(1.53, 1.56, z))       # tail cone fairing

    # --- grey anti-glare band ahead of the windscreen: across the top at s 3.12-3.45, bowing aft down each side to
    #     z 1.70 at s 3.35, then a tapering grey edge aft under the windscreen to s 4.5
    zq = np.clip((z - 1.70) / 0.30, 0, 1)
    front = 3.33 - 0.21 * np.sqrt(zq)
    rear = 3.62 - 0.17 * np.sqrt(zq)
    bow = s01(front - e, front + e, s) * s01(rear + e, rear - e, s) * (z > 1.685)
    tail_w = np.interp(s, [3.4, 3.8, 4.2, 4.55], [0.075, 0.05, 0.03, 0.0])
    edge = side * (s > 3.4) * (s < 4.55) * s01(1.69 + tail_w + e, 1.69 + tail_w - e, z) * (z > 1.675)
    put(grey, f * np.maximum(bow, edge))

    # --- dorsal panel behind the canopy: light grey above z ~2.07 from s 7.75 (curved front edge) to the fin
    sp_lo = np.interp(s, [7.75, 9.0, 10.0, 10.6], [2.08, 2.06, 2.03, 2.02])
    sp_front = 7.72 + 0.55 * np.clip(z - 2.07, 0, 0.5)
    put(spine, f * s01(sp_lo - e, sp_lo + e, z) * s01(sp_front - e, sp_front + e, s) * (s < 10.9) * (1 - stripe))

    # --- fin + rudder red down to the fuselage band (photo 71-3046: no grey wedge at the rudder root);
    #     stabilators: red undersides, white top with a red stripe behind the leading edge
    put(red, T.fin.astype(np.float32))
    tip_height = np.interp(s, [12.40, 13.15], [3.95, 3.90])
    put(T.hex('#5d1021'), T.fin * s01(12.40, 12.45, s) * s01(tip_height-.006, tip_height+.006, z))
    put(red, (T.stab & (nz < 0)).astype(np.float32))
    put(red, T.tank.astype(np.float32))
    c = G.wing_chord(np.clip(ay, 0, G.WING_SEMI))
    xw = (s - G.wing_le(np.clip(ay, 0, G.WING_SEMI))) / np.maximum(c, .3)
    xs = (s - G.stab_le(ay)) / np.maximum(G.stab_chord(ay), .3)
    put(red, T.wing * (nz < 0))
    for surface, chord, x, stations, centers, widths in (
        (T.wing, c, xw, [.84, 1.52, 2.06, 2.60, 3.06, 3.52, 3.74],
         [.15, .22, .32, .47, .53, .55, .56], [0, .012, .039, .14, .21, .27, .27]),
        (T.stab, G.stab_chord(ay), xs, [.25, .8, 1.45, 2.14],
         [.16, .25, .41, .57], [0, .033, .09, .24]),
    ):
        upper = surface & (nz >= 0)
        center = np.interp(ay, stations, centers)
        width = np.interp(ay, stations, widths)
        # Light grey rear field, white channels either side of the tapered red sweep.
        aft = x - center - width / 2
        put(T.hex('#d4d6d3'), upper * s01(.055, .12, aft) * s01(1., .90, x))
        dist = (.5 * width - np.abs(x-center)) * np.maximum(chord, .3)
        put(red, upper * s01(-.004, .004, dist) * s01(.001, .014, width))

    underside = np.maximum(under, (T.wing & (nz < 0) & (ay < .98)).astype(np.float32))
    put(white, belly_bands(T, underside) * s01(nose_end-e, nose_end+e, s))
    # The tank and upper deck share the fin's glossy skin material. Offset the
    # sky-facing red locally, before white markings, leaving the vertical fin alone.
    upper_red = T.tank | T.wing | T.stab | (T.fus & (s > 6.0) & (z > 1.70))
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
    simple, sw = crescent_star(.82, star_dx=1.04, star_r=.42, thick=.34)
    T.stamp(rgb, simple.transpose(Image.Transpose.FLIP_LEFT_RIGHT), 'side', (12.60, 2.68), sw, side=1, mask=T.fin)
    emblem, width, anchor = underwing_emblem()
    T.stamp(rgb, emblem, 'bottom', anchor, width, side=-1, mask=T.wing)

    shield, shw = team_shield(.22)
    badge, bdw = af_badge(.20)
    num, _ = text(POSITION, .38, F_NUM, hx('#92979a'))
    num = num.resize((round(.56 * PPM), num.height), Image.Resampling.LANCZOS)
    stars, starw = formation_stars()
    for sd, words, team_width in ((-1, ('TURKISH', 'STARS'), .86), (1, ('TÜRK', 'YILDIZLARI'), .90)):
        service, station, service_width, height_m, tracking_m = SERVICE_TITLES[sd]
        team = team_name(words, fe)
        lettering, _ = text(service, .115, F_AF, hx(INK), stroke_m=.0032, tracking_m=tracking_m)
        # Match the measured width without squashing the Turkish diacritics into the stripe.
        height = max(1, round(lettering.width * height_m / service_width))
        lettering = lettering.resize((lettering.width, height), Image.Resampling.LANCZOS)
        T.stamp(rgb, team, 'side', (5.15, 1.49), team_width, side=sd, mask=T.fus)
        T.stamp(rgb, shield, 'side', (6.24, 1.47), shw, side=sd, mask=T.fus)
        T.stamp(rgb, lettering, 'side', (station, 1.50), service_width, side=sd, mask=T.fus)
        T.stamp(rgb, badge, 'side', (12.20, 1.48), bdw, side=sd, mask=T.fus)
        T.stamp(rgb, num, 'side', (6.66, 2.30), .56, side=sd, mask=T.fus, facing=.05)
        outer = T.tank & (T.y * sd > 0)
        T.stamp(rgb, stars, 'side', (7.50, 1.12), starw, side=sd, mask=outer)
        T.stamp(rgb, tank_number(sd), 'side', (8.98, 1.12), .42, side=sd, mask=outer)
    return rgb
