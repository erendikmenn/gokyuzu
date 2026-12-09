"""SoloTürk display livery for the F-16C skin atlas (blender/aircraft/f16/textures.py --livery soloturk).

Published with the game and the asset pack by the owner's decision (2026-12-09), outside CC BY-NC 4.0: the names, the
scheme and the insignia of the Turkish Air Force and the SoloTürk team belong to their owners; this is an unofficial
fan depiction (ASSETS-LICENSE.md, "Display-team liveries").

v5 (2026-12-09), after a photo comparison (docs/aircraft/akrobasi.md §3.5): eagle head facing aft on both sides, ~20
narrow zebra stripes leaning aft, "TÜRK HAVA KUVVETLERİ" on the right side and "TURKISH AIR FORCE" on the left on the
black band, gold only on the upper aft fuselage (black with thin gold stripes below the stabilator line).

The scheme after the public photographs of the team's F-16C (Wikimedia Commons, CC0 / CC BY / CC BY-SA; list in
docs/aircraft/akrobasi.md): gloss black, white-silver "zebra" stripes over the forward fuselage that sweep back and fade
out behind the canopy, a gold aft fuselage and ventral area with black tiger stripes, gold arcs over the outer wings and
the stabilators, a gold eagle head on the fin, a red fin tip with the Turkish flag, grey radome.
The team emblem and the eagle are NOT copied: the eagle head is a simplified silhouette drawn here from a few curves,
the "SoloTürk" logotype is a plain word mark in a system font.

Everything is painted per texel from the world position the atlas texel maps to (textures.Surf: S along the fuselage
from the nose, Y to the right, Z up; region and normal), so the pattern runs continuously across UV seams. Shapes that
are easier to draw than to write as a formula (eagle, flag) are drawn in a world-space raster (s, z) and sampled.
"""
import math
import numpy as np
from PIL import Image, ImageDraw

BLACK = '#111214'
WHITE = '#dfe1e3'
GOLD = '#b48a52'
GOLD_HI = '#d9b57a'
GOLD_DARK = '#6f5330'
RED = '#d0121b'
RADOME = '#8a8e92'

# the small data stencil under the canopy (textures.py): the livery's own serial, not the service paint's
DATA_STENCIL = 'F-16C  91-0011'

# What the game needs besides the paint: textures.py writes it into assets/aircraft/f16/liveries.json (src/aircraft/livery.js)
META = {
    'name': 'SoloTürk',
    # the published default paint of the F-16C (owner's decision 2026-12-09); the standard grey stays selectable
    'default': True,
    'swatch': ['#111214', '#b48a52'],
    'materials': {'skin': {'roughness': 0.62}, 'skin_lod': {'roughness': 0.62}, 'skin_plain': {'color': 0x141517, 'roughness': 0.4}},
    # the wingtip stores stay: the team flies AIM-9-bodied smoke pods there (photos); only the live-round bands go
    'hideMaterials': ['band_yellow', 'band_brown'],
    # smoke from the tail of those pods (aim9x() in f16_parts.py: y 4.815, s 11.12, z 1.878 -> model x, z - CG_Z, s - CG_S)
    'smoke': {'color': 'white', 'points': [[-4.815, -0.02, 2.39], [4.815, -0.02, 2.39]]},
}


def _srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255.0


def _s01(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def _band(phase, duty, soft):
    """1 inside the first `duty` of every unit period of `phase` (anti-aliased by `soft` periods)."""
    f = phase - np.floor(phase)
    return _s01(0, soft, f) * (1 - _s01(duty - soft, duty, f))


class WorldRaster:
    """A drawing in world coordinates (u, v) in metres, sampled at texel positions."""

    def __init__(self, u0, u1, v0, v1, ppm=200):
        self.u0, self.v1, self.ppm = u0, v1, ppm
        self.w, self.h = int((u1 - u0) * ppm) + 1, int((v1 - v0) * ppm) + 1
        self.im = Image.new('L', (self.w, self.h), 0)
        self.d = ImageDraw.Draw(self.im)

    def px(self, u, v):
        return ((u - self.u0) * self.ppm, (self.v1 - v) * self.ppm)

    def poly(self, pts, value=255):
        self.d.polygon([self.px(u, v) for u, v in pts], fill=value)

    def ellipse(self, cu, cv, ru, rv, value=255):
        a, b = self.px(cu - ru, cv + rv), self.px(cu + ru, cv - rv)
        self.d.ellipse([a, b], fill=value)

    def sample(self, U, V, blur=0):
        a = np.asarray(self.im if not blur else self.im.filter(__import__('PIL.ImageFilter').ImageFilter.GaussianBlur(blur)),
                       np.float32) / 255.0
        x = np.clip(((U - self.u0) * self.ppm).astype(np.int32), 0, self.w - 1)
        y = np.clip(((self.v1 - V) * self.ppm).astype(np.int32), 0, self.h - 1)
        return a[y, x]


def _spline(pts, n=12):
    """Catmull-Rom through the control points (closed outline)."""
    P = np.asarray(pts, np.float64)
    out = []
    m = len(P)
    for i in range(m):
        p0, p1, p2, p3 = P[(i - 1) % m], P[i], P[(i + 1) % m], P[(i + 2) % m]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return [tuple(p) for p in out]


def eagle_raster(PT):
    """Simplified eagle head on the fin, facing AFT (+S, toward the rudder) on both sides, as on the photographed fins
    (2013-2026): crown along the upper fin, hooked beak at the rudder, neck running down to the fin root. A plain
    silhouette of a few curves, not the team's emblem. Fin coordinates (s, z): root z 3.04, tip 5.0."""
    R = WorldRaster(11.0, 15.4, 2.6, 5.4, ppm=260)
    # beak high on the aft half (z ~4.1), crown following the leading edge, neck widening down to the root
    crown = _spline([(11.78, 3.10), (12.05, 3.36), (12.50, 3.74), (12.98, 4.08), (13.45, 4.27), (13.78, 4.32),
                     (14.02, 4.26)], 10)
    crown = crown[:len(crown) * 6 // 7]
    hook = [(14.12, 4.20), (14.18, 4.10), (14.15, 3.99), (14.08, 3.95), (14.05, 4.02)]
    head = ([(11.72, 3.04)] + crown + hook +
            [(13.78, 3.95), (13.58, 3.78), (13.50, 3.50), (13.52, 3.25), (13.60, 3.04)])
    R.poly(head, 255)
    # dark details: eye with a brow wedge running forward from it, beak gape
    cut = WorldRaster(11.0, 15.4, 2.6, 5.4, ppm=260)
    cut.ellipse(13.28, 3.96, 0.12, 0.075)
    cut.poly([(13.44, 4.06), (13.10, 4.10), (12.80, 4.04), (12.70, 3.98), (12.92, 4.00), (13.20, 4.01), (13.42, 3.98)])
    cut.poly([(14.06, 4.03), (13.80, 3.99), (13.56, 3.93), (13.54, 3.95), (13.78, 4.03), (14.04, 4.07)])
    # beak (lighter, separate tone)
    beak = WorldRaster(11.0, 15.4, 2.6, 5.4, ppm=260)
    beak.poly([(13.80, 4.31), (14.02, 4.26)] + hook + [(13.78, 3.95), (13.70, 4.12)])
    return R, cut, beak


def flag_raster(PT):
    """Red fin tip band with a white crescent and star (fin coordinates)."""
    R = WorldRaster(11.0, 15.4, 4.0, 5.4, ppm=260)
    W_ = WorldRaster(11.0, 15.4, 4.0, 5.4, ppm=260)
    z0, z1 = 4.62, 4.92
    R.poly([(PT.fin_le(z0) - 0.05, z0), (PT.fin_te(z0) + 0.30, z0), (PT.fin_te(z1) + 0.30, z1), (PT.fin_le(z1) - 0.05, z1)])
    cs, cz, r = 13.62, (z0 + z1) / 2, (z1 - z0) * 0.36
    W_.ellipse(cs, cz, r, r)
    R2 = WorldRaster(11.0, 15.4, 4.0, 5.4, ppm=260)
    R2.ellipse(cs + r * 0.25, cz, r * 0.8, r * 0.8)
    star = []
    sc, sz, sr = cs + r * 1.05, cz, r * 0.42
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5 + math.pi   # one point toward the crescent opening (aft)
        rr = sr if i % 2 == 0 else sr * 0.38
        star.append((sc + rr * math.cos(a + math.pi / 2), sz + rr * math.sin(a + math.pi / 2)))
    W_.poly(star)
    return R, W_, R2


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    """Linear base colour (H, W, 3) and a gloss mask (1 = show paint, used to cut the weathering)."""
    REG_FUS, REG_WINGU, REG_WINGL, REG_STABU, REG_STABL, REG_FIN, REG_MISC = regs
    reg = sf.REG
    fus = reg == REG_FUS
    black, white, gold, red = (_srgb(c) for c in (BLACK, WHITE, GOLD, RED))
    gold_hi, gold_dk = _srgb(GOLD_HI), _srgb(GOLD_DARK)
    H, W = S.shape
    col = np.broadcast_to(black, (H, W, 3)).copy()

    def put(mask, c):
        m = np.clip(mask, 0, 1)[..., None]
        return col * (1 - m) + c[None, None, :] * m

    # ---- forward fuselage zebra (sides and top; the belly gets the gold stripes)
    # stripes lean back with height and bend a little (the photographed pattern is hand drawn, not straight)
    warp = 0.10 * np.sin(Z * 2.7 + S * 0.9) + 0.06 * np.sin(S * 2.1)
    ph = (S - 0.55 * (Z - 1.6) + 0.6 * warp) / 0.32
    duty = 0.50 * (1 - 0.75 * _s01(6.2, 8.9, S))                     # stripes thin out toward the wing root
    zebra = _band(ph, np.maximum(duty, 0.02), 0.06) * _s01(2.22, 2.32, S) * (1 - _s01(8.3, 9.0, S))
    zebra *= fus * _s01(-0.55, -0.25, NZ)
    col = put(zebra, white)
    # canopy fairing / dorsal ahead of the fin: the zebra continues over the top
    top_z = ((reg == REG_MISC) & (S < 8.6)) * _band(ph, np.maximum(duty, 0.02), 0.06) * _s01(2.22, 2.32, S)
    col = put(top_z, white)

    # ---- gold: the upper aft fuselage behind the air force lettering, from the stabilator line up to the fin root
    # (photos 2023 / 2026: plain gold block); below the stabilator line the aft fuselage stays black with thin gold
    # diagonal stripes; the ventral fins stay black. Painted edges, a few cm of anti-aliasing.
    edge = 12.75 + 0.10 * np.sin(Z * 4.0 + 0.6)
    aft = fus * _s01(edge, edge + 0.05, S) * _s01(1.98, 2.03, Z)
    col = put(aft, gold)
    tiger_ph = (S - 0.85 * (Z - 1.6) + 0.07 * np.sin(Z * 6.0)) / 0.36
    low = fus * _s01(10.6, 10.75, S) * (1 - _s01(1.98, 2.03, Z)) * _s01(-0.75, -0.55, NZ)
    col = put(low * _band(tiger_ph, 0.22, 0.05), gold)
    # belly: gold diagonal stripes over the whole underside (photo from below)
    belly = fus * _s01(-0.35, -0.65, NZ) * _s01(9.6, 10.2, S)   # photos from below: black belly, gold stripes aft only
    bph = (S + 0.9 * Y) / 0.55
    col = put(belly * _band(bph, 0.30, 0.05), gold)

    # ---- wings and stabilators: gold arcs on the outer panels (both faces), black inboard
    for regw in (REG_WINGU, REG_WINGL):
        on = reg == regw
        r = np.hypot(S - 12.2, np.abs(Y) - 0.2)
        arcs = _band(r / 0.42, 0.30, 0.06) * _s01(2.4, 3.0, np.abs(Y)) * on
        col = put(arcs, gold)
    for regs_ in (REG_STABU, REG_STABL):
        on = reg == regs_
        sph = (S - 0.8 * np.abs(Y)) / 0.38
        col = put(_band(sph, 0.20, 0.06) * on, gold)

    # ---- fin: eagle head, red tip + flag; the rudder below the tip stays black
    fin = reg == REG_FIN
    eag, cut, bk = eagle_raster(PT)
    e = eag.sample(S, Z) * fin
    c = cut.sample(S, Z) * fin
    bm = bk.sample(S, Z) * fin
    # shading of the head: lighter feathers on the crown, darker toward the neck
    shade = _s01(3.0, 4.4, Z)[..., None]
    ecol = gold_dk[None, None, :] * (1 - shade) + gold_hi[None, None, :] * shade
    feather = _band((S * 0.6 + Z * 1.3) / 0.16, 0.5, 0.2) * _s01(3.1, 3.9, Z) * (1 - _s01(4.0, 4.3, Z))
    ecol = ecol * (1 - 0.10 * feather[..., None])
    m = e[..., None]
    col = col * (1 - m) + ecol * m
    col = put(bm * 0.85, _srgb('#e2c690'))
    col = put(c, black)
    fr, fw, fcut = flag_raster(PT)
    tip = fr.sample(S, Z) * (fin | (reg == REG_MISC) & (Z > 4.5))
    col = put(tip, red)
    crescent = np.clip(fw.sample(S, Z) - fcut.sample(S, Z), 0, 1) * tip
    col = put(crescent, _srgb('#f4f4f2'))
    # fin cap region (FCAP: separate atlas island) red as well
    radome = fus & (S < 2.205)
    col = np.where(radome[..., None], _srgb(RADOME)[None, None, :], col)
    return col, radome


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    """Lettering and insignia (sRGB RGBA overlay)."""
    k = LY.K_FUS
    for side_, sg in (('R', 1), ('L', -1)):
        # air force name on the black band above the gold aft fuselage: Turkish on the right side, English on the left
        cx, cy = fus_px_at(side_, 11.45, sg * 0.66, 2.60)
        st = text_stamp('TÜRK HAVA KUVVETLERİ' if side_ == 'R' else 'TURKISH AIR FORCE', 0.17 * k, (240, 240, 236, 255),
                        FONT_BOLD)
        paste(ov, st, cx, cy)
    # fin cap (FCAP: its own atlas island) red, like the tip band under it
    r = LY.REGIONS['FCAP']
    ImageDraw.Draw(ov).rectangle([r['x0'], r['y0'], r['x0'] + r['w'], r['y0'] + r['h']], fill=(208, 18, 27, 255))
    for name in ('FIN_R', 'FIN_L'):
        cx, cy = LY.planar_px(name, 14.10, 4.40, *LY.PLANAR_FLIPS[name])
        paste(ov, text_stamp('91-0011', 0.20 * LY.K_TAIL, (236, 236, 232, 255), FONT_BOLD), cx, cy)
    # roundels: upper left wing, lower right wing
    cx, cy = LY.planar_px('WU_L', 9.35, 3.05, *LY.PLANAR_FLIPS['WU_L'])
    paste(ov, insignia_tr(int(0.50 * LY.K_WING)), cx, cy, angle=90)
    cx, cy = LY.planar_px('WL_R', 9.35, 3.05, *LY.PLANAR_FLIPS['WL_R'])
    paste(ov, insignia_tr(int(0.50 * LY.K_WING)), cx, cy, angle=90)
    # SoloTürk word mark under the left wing (plain lettering, not the team logo)
    cx, cy = LY.planar_px('WL_L', 9.2, 2.6, *LY.PLANAR_FLIPS['WL_L'])
    paste(ov, text_stamp('SOLOTÜRK', 0.20 * LY.K_WING, (210, 170, 100, 255), FONT_BOLD), cx, cy, angle=90)


def roundel_tr(size_px):
    """Turkish Air Force roundel: red disc, white ring, red centre."""
    im = Image.new('RGBA', (size_px, size_px), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    s = size_px - 1
    d.ellipse([0, 0, s, s], fill=(208, 18, 27, 255))
    a = s * 0.25
    d.ellipse([a, a, s - a, s - a], fill=(244, 244, 242, 255))
    b = s * 0.375
    d.ellipse([b, b, s - b, s - b], fill=(208, 18, 27, 255))
    return im
