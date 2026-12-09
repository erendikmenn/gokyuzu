"""Türk Yıldızları display livery for the NF-5A skin atlas (blender/aircraft/nf5/textures.py --livery turkishstars).

Published with the game and the asset pack by the owner's decision (2026-12-09), outside CC BY-NC 4.0: the names, the
scheme and the insignia of the Turkish Air Force and the Türk Yıldızları team belong to their owners; this is an
unofficial fan depiction (ASSETS-LICENSE.md, "Display-team liveries").

m3 (2026-12-09): rebuilt from measurements. The side view was rectified into model coordinates (s m aft of the pitot
tip, z m above ground; similarity fit on the pitot, nozzle exit and fin-tip corners, ~117 px/m, residual < 3 cm) from
"Turkish Stars, Canadair NF-5A, 71-3046 - 2016 KLu Open Dagen" (Gerard van der Schaaf, CC BY 2.0, Wikimedia Commons);
the band / nose / grey panel / fin emblem / lettering positions below are read off that map. Under surfaces after
"Turkish Stars NF-5 (53713863074)" (CC BY 2.0, 2017) and "Turkish Stars 23-04-2017 Antalya" (CC BY-SA 2.0); upper
surfaces after "5. Islamic Solidarity Games 2021 Konya opening ceremony Turkish Stars 20220809 1" (CC BY 2.0),
"Turkish Stars Aerobatic Team" (CC BY-SA 4.0, 2019) and "Turkish Stars in Konya, 2025" (CC0); Turkish-language
lettering after "2016 KLu Open Dagen - 71-4026" (CC BY 2.0). See docs/aircraft/akrobasi.md (desen haritası).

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
F_TEAM = '/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf'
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


def text(t, cap_m, font, rgb):
    """Text image whose capital height is cap_m metres at PPM; returns (image, width in metres)."""
    probe = ImageFont.truetype(font, 400)
    _, tp, _, b = probe.getbbox('H')
    f = ImageFont.truetype(font, int(round(400 * cap_m * PPM / (b - tp))))
    asc, desc = f.getmetrics()
    im = Image.new('RGBA', (int(f.getlength(t)) + 40, asc + desc + 40), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((20, 20), t, font=f, fill=tuple(rgb) + (255,))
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


def team_name(cap=0.085):
    """'TÜRK ☾ YILDIZLARI': rounded bold capitals with a crescent and star between the words (white)."""
    a, wa = text('TÜRK', cap, F_TEAM, (255, 255, 255))
    b, wb = text('YILDIZLARI', cap, F_TEAM, (255, 255, 255))
    cs, wc = crescent_star(cap * 1.9, star_dx=0.55, star_r=0.30, thick=0.22)
    gap = cap * 0.25
    W = wa + gap + wc + gap + wb
    im = Image.new('RGBA', (int(W * PPM) + 4, int(cap * 2.1 * PPM)), (0, 0, 0, 0))
    base = int((im.height + cap * PPM) / 2)                  # letters' baseline: caps centred on the image
    im.alpha_composite(a, (0, base - a.height))
    im.alpha_composite(cs, (int((wa + gap) * PPM), (im.height - cs.height) // 2))
    im.alpha_composite(b, (int((wa + gap + wc + gap) * PPM), base - b.height))
    return im, W


def formation_stars(w=0.20):
    """Seven small white stars in an arrowhead (the team's formation), on the tip tanks."""
    c = Canvas(w, w * 0.8)
    for u, v in ((0.85, 0.5), (0.62, 0.70), (0.62, 0.30), (0.39, 0.90), (0.39, 0.10), (0.39, 0.5), (0.16, 0.5)):
        c.star(u * w, v * c.h, w * 0.085)
    return c.image((255, 255, 255)), w


def tank_number(cap=0.10):
    n, wn = text(NUMBER, cap, F_TEAM, (255, 255, 255))
    cs, wc = crescent_star(cap * 1.05, star_dx=0.66, star_r=0.30)
    W = wn + cap * 0.10 + wc
    im = Image.new('RGBA', (int(W * PPM) + 4, max(n.height, cs.height) + 4), (0, 0, 0, 0))
    im.alpha_composite(n, (0, (im.height - n.height) // 2))
    im.alpha_composite(cs, (int((wn + cap * 0.10) * PPM), (im.height - cs.height) // 2))
    return im, W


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
    bot = T.ft.bot_at(s)

    # --- nose cone: red to s 1.60 at the top and bottom, a point aft to s 1.78 at mid-height (photo 71-3046)
    peak = np.clip(1 - np.abs(z - 1.50) / 0.13, 0, 1) * (np.abs(ny) > 0.3)
    nose_end = 1.62 + 0.0 * peak
    put(red, f * s01(nose_end + e, nose_end - e, s))

    # --- belly: red under the whole fuselage aft of the nose cone
    nzu = np.interp(s, [8.5, 10.0], [-0.50, -0.66])
    under = s01(nzu, nzu - 0.10, nz) * (s > 1.6)
    put(red, f * under)

    # --- forward lower fuselage zebra (s 1.8-5.95): bands bowed toward the nose under the belly, sweeping aft and
    #     thinning as they climb the lower side to just below the cheat band (2017 under-views; 2016 side view)
    kb = [2.62, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 5.95]
    lo = np.interp(s, kb, [1.445, 1.36, 1.29, 1.23, 1.19, 1.16, 1.15, 1.15])
    hi = np.interp(s, kb, [1.445, 1.47, 1.49, 1.52, 1.56, 1.61, 1.66, 1.69])
    # (the 2016 beam-on photo shows the sides under the band white: the zebra stays on the downward-facing skin)
    u = np.clip((nz + 1.0) / 0.50, 0, 1)                                # 0 keel .. 1 where the skin faces sideways
    zone = f * (s > nose_end + 0.02) * (s < 5.95) * s01(-0.42, -0.55, nz)
    P = 0.60
    ph = (s - 1.86 + 0.16 * (ay / 0.42) ** 2 + 0.22 * u ** 1.5) / P
    fr = ph - np.floor(ph)
    rf = 0.47 - 0.22 * u
    is_red = s01(rf + 0.012 / P, rf - 0.012 / P, fr) * (ph > 0) * (ph < 6.95)
    put(white, zone)
    put(red, zone * is_red)

    # --- aft of the intakes, under the centre fuselage: thin white arcs on the red (s 6.0-8.9)
    ph2 = (s - 6.02 + 0.55 * (ay / 0.55) ** 2) / 0.50
    fr2 = ph2 - np.floor(ph2)
    arcs = s01(0.0, 0.015, fr2) * s01(0.19, 0.17, fr2) * (ph2 > 0) * (ph2 < 5)
    put(white, f * under * arcs * (s > 5.95) * (s < 8.9) * (ay < 0.62))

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
    put(red, f * stripe * (side | (s > 10.6)))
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
    put(red, (T.stab & (nz < 0)).astype(np.float32))
    xs = (s - G.stab_le(ay)) / np.maximum(G.stab_chord(ay), 0.3)
    put(red, (T.stab & (nz >= 0)) * s01(0.08, 0.095, xs) * s01(0.20, 0.185, xs))
    put(red, T.tank.astype(np.float32))
    # wings: red undersides; white top with a red stripe behind the leading edge, root to tip
    c = G.wing_chord(np.clip(ay, 0, G.WING_SEMI))
    x = (s - G.wing_le(np.clip(ay, 0, G.WING_SEMI))) / np.maximum(c, 0.3)
    put(red, T.wing * (nz < 0))
    put(red, T.wing * (nz >= 0) * s01(0.095, 0.105, x) * s01(0.195, 0.185, x))

    rgb = col
    # ------------------------------------------------------------------------------------------- markings
    fe, fw, fc = fin_emblem()
    T.stamp(rgb, fe, 'side', fc, fw, side=-1, mask=T.fin)
    T.stamp(rgb, fe.transpose(Image.FLIP_LEFT_RIGHT), 'side', fc, fw, side=1, mask=T.fin)
    # under the LEFT wing only: crescent opening outboard-aft, star outboard (2017 under-views)
    cs, cw = crescent_star(1.05, star_dx=0.78, star_r=0.24)
    T.stamp(rgb, cs, 'bottom', (8.58, 2.45), cw, side=-1, mask=T.wing, angle=-28)
    tn, tw = team_name()
    sh, shw = team_shield()
    af, afw = text('TÜRK HAVA KUVVETLERİ', 0.100, F_AF, hx(INK))
    bd, bdw = af_badge()
    num, numw = text(POSITION, 0.62, F_NUM, hx('#5f656c'))
    fs, fsw = formation_stars()
    tk, tkw = tank_number()
    for sd in (1, -1):
        T.stamp(rgb, tn, 'side', (4.93, 1.497), tw, side=sd, mask=T.fus)
        T.stamp(rgb, sh, 'side', (6.20, 1.48), shw, side=sd, mask=T.fus)
        T.stamp(rgb, af, 'side', (11.08, 1.475), afw, side=sd, mask=T.fus)
        T.stamp(rgb, bd, 'side', (12.30, 1.48), bdw, side=sd, mask=T.fus)
        T.stamp(rgb, num, 'side', (6.80, 2.26), numw, side=sd, mask=T.fus, facing=0.05)
        outer = T.tank & (T.y * sd > 0)
        T.stamp(rgb, fs, 'side', (7.50, 1.12), fsw, side=sd, mask=outer)
        T.stamp(rgb, tk, 'side', (8.98, 1.11), tkw, side=sd, mask=outer)
    return rgb
