"""SoloTürk display livery for the F-16C skin atlas (blender/aircraft/f16/textures.py --livery soloturk).

Published with the game and the asset pack by the owner's decision (2026-12-09), outside CC BY-NC 4.0: the names, the
scheme and the insignia of the Turkish Air Force and the SoloTürk team belong to their owners; this is an unofficial
fan depiction (ASSETS-LICENSE.md, "Display-team liveries").

Black/gold 91-0011. The ventral crescent and star are projected once in aircraft metres across the skin,
doors and moving surfaces. The small eagle and lettering are original, simplified representations.
Photo registration, dimensions and limitations: docs/aircraft/akrobasi.md §3.6.
Wikimedia Commons visual references (no photo pixels in the atlas):
  Solo Turk F16 Underside.JPG — Melih Uçar, CC0.
  https://commons.wikimedia.org/wiki/File:Solo_Turk_F16_Underside.JPG
  The Royal International Air Tattoo 2014 d3s 1955 20175418600 o (49078082657).jpg — Bernardo Fernandez copado, CC BY 2.0.
  https://commons.wikimedia.org/wiki/File:The_Royal_International_Air_Tattoo_2014_d3s_1955_20175418600_o_(49078082657).jpg
  91-0011 General Dynamics F-16CG Night Falcon Turkish Air Force (14663875452).jpg — aceebee, CC BY-SA 2.0.
  https://commons.wikimedia.org/wiki/File:91-0011_General_Dynamics_F-16CG_Night_Falcon_Turkish_Air_Force_(14663875452).jpg
  F-16 Fighting Falcon at the 2014 Royal International Air Tattoo (14665731713).jpg — kevinmcgill, CC BY-SA 2.0.
  https://commons.wikimedia.org/wiki/File:F-16_Fighting_Falcon_at_the_2014_Royal_International_Air_Tattoo_(14665731713).jpg
  F16 - RIAT 2014 (14787616135).jpg — Tim Felce (Airwolfhound), CC BY-SA 2.0.
  https://commons.wikimedia.org/wiki/File:F16_-_RIAT_2014_(14787616135).jpg
  Solotürk kalkış için pistte.jpg — Erişim, CC BY-SA 4.0.
  https://commons.wikimedia.org/wiki/File:Solot%C3%BCrk_kalk%C4%B1%C5%9F_i%C3%A7in_pistte.jpg
  F16C Fighting Falcon - RIAT 2014 (14523196520).jpg — Tim Felce (Airwolfhound), CC BY-SA 2.0.
  https://commons.wikimedia.org/wiki/File:F16C_Fighting_Falcon_-_RIAT_2014_(14523196520).jpg
  General Dynamics F-16C 91-0011 Solo Turk (9251201276).jpg — Alan Wilson, CC BY-SA 2.0.
  https://commons.wikimedia.org/wiki/File:General_Dynamics_F-16C_91-0011_Solo_Turk_(9251201276).jpg
  Tail - F-16C Fighting Falcon 02 (14521373647).jpg — Ronnie Macdonald, CC BY 2.0.
  https://commons.wikimedia.org/wiki/File:Tail_-_F-16C_Fighting_Falcon_02_(14521373647).jpg
  General Dynamics F-16C 91-0011 Solo Turk (9251212946).jpg — Alan Wilson, CC BY-SA 2.0.
  https://commons.wikimedia.org/wiki/File:General_Dynamics_F-16C_91-0011_Solo_Turk_(9251212946).jpg
  General Dynamics F-16C ’91-0011’ (29448330126).jpg — Alan Wilson, CC BY-SA 2.0.
  https://commons.wikimedia.org/wiki/File:General_Dynamics_F-16C_%E2%80%9991-0011%E2%80%99_(29448330126).jpg
  SoloTurk F-16C Fighting Falcon at NATO Days 2026 in Ostrava, 20260919 1237 0988.jpg — Jakub Hałun, CC BY 4.0.
  https://commons.wikimedia.org/wiki/File:SoloTurk_F-16C_Fighting_Falcon_at_NATO_Days_2026_in_Ostrava%2C_20260919_1237_0988.jpg
  Turkish Air Force F-16C Fighting Falcon Solo Turk (42750256434).jpg — Dave_S., CC BY 2.0.
  https://commons.wikimedia.org/wiki/File:Turkish_Air_Force_F-16C_Fighting_Falcon_Solo_Turk_(42750256434).jpg
"""
import math
import numpy as np
from PIL import Image, ImageDraw

BLACK = '#10131a'
WHITE = '#b9bdc0'
GOLD = '#bf995b'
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
    # The clear finish multiplies the service aircraft's shared ORM roughness.
    'materials': {'skin': {'roughness': 0.27}, 'skin_lod': {'roughness': 0.27},
                  'skin_plain': {'color': 0x171a20, 'roughness': 0.4}, 'missile': {'color': 0x353a40}},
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

    def sample(self, u, v):
        values = np.asarray(self.im)
        x = np.clip(np.rint((u - self.u0) * self.ppm).astype(int), 0, self.w - 1)
        y = np.clip(np.rint((self.v1 - v) * self.ppm).astype(int), 0, self.h - 1)
        return values[y, x].astype(np.float32) / 255.0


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


def _ink(col, mask, colour):
    """Mix coverage in sRGB. The common texture pipeline linearises the completed base coat."""
    weight = mask[..., None]
    return col * (1 - weight) + colour * weight


def _star(s, y, centre_s, centre_y, radius):
    """Five points, one facing aft. Signed edge distance in the nearest half-sector."""
    x, v = s - centre_s, y - centre_y
    angle = np.abs((np.arctan2(v, x) + math.pi / 5) % (2 * math.pi / 5) - math.pi / 5)
    rr = np.hypot(x, v)
    outer_x = radius - rr * np.cos(angle)
    outer_y = rr * np.sin(angle)
    edge = math.tan(math.pi / 10) * outer_x - outer_y
    return _s01(-0.004, 0.004, edge)


def _underside(s, y, z, fuselage):
    # Two offset discs make ONE forward-opening crescent. Its clipped arms, aft body and
    # stabilator roots all use signed Y (mirroring Y here would reverse half the slashes).
    disc = 2.96 - np.hypot(s - 10.10, y)
    cut = np.hypot(s - 9.20, y) - 2.36
    moon = _s01(-0.005, 0.005, np.minimum(disc, cut))
    pitch = 0.268
    phase = (s + 0.59 * y) / pitch
    # Between the flat keel and the aft shelf the stripes turn up the nacelle.
    # The flank planes S + 0.30 Y ± 0.54 Z are fitted to the Fairford view (§3.6, B).
    # Advance one whole stripe from keel to shelf on each side so the outer
    # roots meet the original plan pattern without a phase jump or a mirrored V.
    span = np.abs(y)
    flank = fuselage & (s > 10.10) & (span > 0.50) & (span < 1.00)
    flank_y = span[flank]
    offset = pitch + (0.30 - 0.59) * (flank_y - 1.05) + 0.54 * (z[flank] - 1.965)
    offset += (pitch - offset) * _s01(0.82, 1.00, flank_y)
    phase[flank] += np.sign(y[flank]) * _s01(0.50, 0.65, flank_y) * offset / pitch
    star = _star(s, y, 6.40, 0, 1.10)
    return np.maximum(moon * _band(phase, 0.53, 0.024),
                      star * _band((s + 0.72 * y) / 0.211, 0.58, 0.030))


def _zebra(s, y, z, top):
    # A silver forebody with black slashes. Across the broad roots it breaks into the
    # tips of the dorsal silver star. On the belly the silver stops at the separate gold star.
    span = np.abs(y)
    upper_end = 7.78 + 1.86 * np.clip(1 - span / 0.88, 0, 1)
    lower_end = 5.82 - 0.58 * y
    end = lower_end + (upper_end - lower_end) * top
    sweep = (0.40 + 0.25 * _s01(3.6, 7.7, s)) * y
    sweep -= 0.36 * np.tanh(y / 0.5) * (z - 1.9)
    phase = (s + sweep + 0.05 * np.sin(2.0 * s + 1.4 * y)) / 0.346
    width = (0.64 - 0.16 * _s01(5.9, 8.1, s)) * _s01(0.0, 0.52, end - s)
    return _band(phase, width, 0.025) * _s01(2.20, 2.215, s)


def _gold_edge(z):
    return 10.88 + 1.25 * _s01(1.94, 2.98, z)


def _fin_coat(s, z):
    # Original simplified aft-facing bird, one continuous neck across the fin root fairing.
    head = WorldRaster(11.2, 15.2, 2.4, 5.25, 440)
    head.poly(_spline([(11.84, 2.48), (12.12, 3.04), (12.30, 3.56), (12.61, 3.88),
                       (13.35, 4.22), (13.66, 4.18), (13.88, 4.24), (14.10, 4.16),
                       (14.20, 3.97), (14.14, 3.78), (14.05, 3.70), (14.03, 3.86),
                       (13.84, 3.82), (13.65, 3.61), (13.54, 3.11), (13.59, 2.48)]))
    # Simple brow, pupil and hooked beak. Keep the bird flat against the charcoal fin.
    head.ellipse(13.25, 3.78, 0.085, 0.080, 0)
    head.poly([(13.00, 3.78), (13.15, 3.90), (13.42, 3.95), (13.32, 3.84)], 0)
    head.poly(_spline([(13.70, 3.85), (13.78, 4.02), (13.97, 4.09), (14.07, 3.96),
                       (13.95, 3.99), (13.84, 3.94)]), 0)
    return head.sample(s, z)


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    """Base colour on the existing atlas, and the radome mask used by textures.py."""
    fus, wu, wl, su, sl, fin, misc = regs
    reg = sf.REG
    col = np.broadcast_to(_srgb(BLACK), (*S.shape, 3)).copy()
    silver, gold = _srgb(WHITE), _srgb(GOLD)
    # Signed world coordinates on both faces, including the flaperons and the closed gear doors.
    body = (reg == fus) | (reg == wu)
    s, y, z = S[body], Y[body], Z[body]
    # The broad flat strake changes face at its edge. On the round nose the paint wraps the sides.
    upper = np.where(reg[body] == wu, 1, _s01(-0.33, 0.28, NZ[body]))
    top_side = _s01(1.55, 1.94, z)
    blend = np.maximum(upper, top_side * _s01(-0.95, -0.18, NZ[body]))
    # On the lower intake the pale stripes narrow and turn graphite before the gold star.
    intake = (reg[body] == fus) * _s01(3.9, 4.9, s) * (1 - _s01(1.71, 1.99, z))
    nose_tone = _ink(silver, intake, _srgb('#606461'))
    col[body] = _ink(col[body], _zebra(s, y, z, blend), nose_tone)
    aft = _s01(-0.008, 0.008, s - _gold_edge(z)) * _s01(1.945, 1.96, z)
    col[body] = _ink(col[body], aft * (reg[body] == fus), gold)

    lower = ((reg == fus) & (Z < 1.98)) | (reg == wl) | (reg == sl)
    cover = _underside(S[lower], Y[lower], Z[lower], reg[lower] == fus)
    col[lower] = _ink(col[lower], cover, _srgb('#cda350'))

    wing = reg == wu
    s, y = S[wing], np.abs(Y[wing])
    # Original low-contrast bird on the upper port wing, visible under raking light in the top photo.
    bird = WorldRaster(8.0, 10.95, 0.8, 4.65, 250)
    bird.poly(_spline([(10.36, 1.24), (10.25, 2.08), (10.04, 3.09), (9.68, 3.59),
                       (9.40, 3.58), (9.35, 3.33), (9.52, 3.43), (9.76, 3.17),
                       (9.84, 2.61), (9.21, 1.49), (9.96, 2.16)]))
    col[wing] = _ink(col[wing], bird.sample(s, y) * (Y[wing] < 0), _srgb('#20232b'))
    # Five tapered black cuts enter each gold stabilator from its trailing edge.
    stab = reg == su
    s, y = S[stab], np.abs(Y[stab]) - PT.STAB_Y0
    trailing = np.interp(y, [0, 1.477, PT.STAB_SPAN], [PT.stab_te(t) for t in (0, 1.477, PT.STAB_SPAN)])
    chord = np.clip((s - PT.stab_le(y)) / np.maximum(0.12, trailing - PT.stab_le(y)), 0, 1)
    cuts = _band((y + 0.52 * (1 - chord) ** 1.7) / 0.355, 0.33 * chord ** 1.5, 0.025)
    col[stab] = _ink(gold, cuts, _srgb(BLACK))

    # These two loft islands share UVs on their port and starboard halves. Both sides of the
    # dorsal neck therefore use the same measured side silhouette and the cap stays charcoal.
    layout = PT.LY
    def island(name):
        r = layout.REGIONS[name]
        return np.s_[r['y0']:r['y0'] + r['h'], r['x0']:r['x0'] + r['w']]

    # Upper clamshells meet the gold stabilator roots. Each panel has its own existing UV cell.
    brake = layout.REGIONS['SB']
    for cell in (0, 2):
        x, y = layout.sb_cell(cell)
        col[y:y + brake['h'], x:x + brake['w']] = gold

    dorsal = island('DORSAL')
    r = layout.REGIONS['DORSAL']
    arc = (np.arange(r['h'], dtype=np.float32)[:, None] + 0.5) / r['k']
    s = S[dorsal]
    keys = np.asarray(PT.DORSAL_KEYS)
    z = np.maximum(np.interp(s, keys[:, 0], keys[:, 3]),
                   np.interp(s, keys[:, 0], keys[:, 1]) - np.maximum(0, arc - np.interp(s, keys[:, 0], keys[:, 2])))
    col[dorsal] = _ink(col[dorsal], _fin_coat(s, z), gold)
    fairing = island('CANF')
    s = S[fairing]
    col[fairing] = _ink(col[fairing], _zebra(s, np.zeros_like(s), Z[fairing], 1), silver)

    tail = reg == fin
    s, z = S[tail], Z[tail]
    col[tail] = _ink(col[tail], _fin_coat(s, z), gold)
    flag = _s01(4.77, 4.78, z) * (1 - _s01(4.98, 4.99, z))
    col[tail] = _ink(col[tail], flag, _srgb(RED))
    cs, cz = 14.28, 4.88
    outer = 0.084 - np.hypot(s - cs, z - cz)
    inner = np.hypot(s - cs - 0.030, z - cz) - 0.070
    moon = _s01(-0.003, 0.003, np.minimum(outer, inner))
    col[tail] = _ink(col[tail], np.maximum(moon, _star(s, z, cs + 0.098, cz, 0.040)), _srgb('#f5f3e8'))

    radome = (reg == fus) & (S < 2.205)
    col[radome] = _srgb(RADOME)
    return col, radome


def contrast_markings(ov, coat, LY, text_stamp, font):
    """Select ink from the linear-light paint directly beneath each shoulder-title texel."""
    k = LY.K_FUS
    for side, title in [('L', 'TURKISH AIR FORCE'), ('R', 'TÜRK HAVA KUVVETLERİ')]:
        stamp = text_stamp(title, 0.24 * k, (255, 255, 255, 255), font).getchannel('A')
        mask = stamp.crop(stamp.getbbox()).resize((round(2.48 * k), round(0.17 * k)), Image.Resampling.LANCZOS)
        cx, cy = LY.fus_px(side, 10.91, 0.63)
        x, y = round(cx - mask.width / 2), round(cy - mask.height / 2)
        patch = coat[y:y + mask.height, x:x + mask.width]
        luma = patch @ [0.2126, 0.7152, 0.0722]
        ink = np.where(luma[..., None] > 0.17, (10, 10, 12), (248, 247, 242)).astype(np.uint8)
        letters = Image.fromarray(ink).convert('RGBA')
        letters.putalpha(mask)
        ov.alpha_composite(letters, (x, y))


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    # The right shoulder carries a small dark-gold badge forward of the tail. Abstract wings and disc.
    badge = Image.new('RGBA', (84, 43))
    d = ImageDraw.Draw(badge)
    bronze = (133, 99, 54, 255)
    d.polygon([(5, 7), (36, 19), (42, 26), (66, 10), (79, 7), (64, 26), (44, 33), (23, 25)], fill=bronze)
    d.ellipse((32, 14, 51, 33), outline=bronze, width=3)
    paste(ov, badge, *LY.fus_px('R', 12.68, 0.64))
    for name in ('FIN_R', 'FIN_L'):
        u, v = LY.planar_px(name, 13.92, 4.57, *LY.PLANAR_FLIPS[name])
        paste(ov, text_stamp('91-0011', 0.19 * LY.K_TAIL, (191, 192, 186, 255), FONT_BOLD), u, v)
    for name in ('WU_R', 'WL_L'):
        u, v = LY.planar_px(name, 10.00, 3.65, *LY.PLANAR_FLIPS[name])
        paste(ov, insignia_tr(round(0.38 * LY.K_WING)), u, v)
    # Substitute readable type for the small script and anniversary graphic on the ventral fins.
    for name, label in [('VF_LO', 'SOLOTÜRK'), ('VF_RO', '100')]:
        u, v = LY.planar_px(name, 11.37, 0.91, *LY.PLANAR_FLIPS[name])
        paste(ov, text_stamp(label, 0.13 * LY.K_TAIL, (194, 174, 131, 255), FONT_BOLD), u, v)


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
