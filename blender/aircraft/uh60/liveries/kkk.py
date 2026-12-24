"""Turkish Land Forces (Kara Kuvvetleri) three-tone camouflage for the UH-60 skin atlas (texgen.py --livery kkk).

An unofficial depiction, never the default paint and not in the public asset pack: the service's name and its markings
belong to their owner. The pattern is measured, not invented: the cameras of two photographs of S-70A 12307 were solved from
known points of the model (window corners, wheels, tail rotor hub, exhaust; mean error 4 px and 11 px, about 3 and 8 cm)
and the paint edges were traced in the pictures and projected on the side of the hull. (y, z) in metres, frame G.

  Sikorsky S-70 BlackHawk TurkishArmy Teknofest2021 (2) and (3) - CeeGee, CC BY-SA 4.0 (shape reference only)
  https://commons.wikimedia.org/wiki/File:Sikorsky_S-70_BlackHawk_TurkishArmy_Teknofest2021_(2).jpg
  https://commons.wikimedia.org/wiki/File:Sikorsky_S-70_BlackHawk_TurkishArmy_Teknofest2021_(3).jpg

ESTIMATES: both pictures show the left side only. The right side, the roof and the belly carry the bands of the left side
straight across. No national flag or roundel is visible on that side, so none is painted. The colours are read from sunlit
paint in the photographs and toned down for their strong contrast.

Hooks for texgen.py: META, FADED_K, paint(P) -> (n, 3) sRGB 0..1, marks(S, side, F).
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SAND, GREEN, BLACK = (160, 110, 73), (54, 64, 48), (39, 41, 45)
META = {'name': 'Kara Kuvvetleri', 'swatch': ['#364030', '#a06e49']}
FADED_K = (0.10, 1.10)           # upper surfaces: this much towards grey, this much lighter
INK = (14, 14, 15, 255)

NOSE = [(5.2, 4.4), (1.90, 4.4), (1.92, 2.42), (1.95, 2.38), (2.01, 2.25), (2.28, 2.19), (2.30, 2.15), (2.54, 2.06), (2.58, 1.99), (2.66, 1.90),
        (2.72, 1.60), (2.80, 1.37), (3.00, 1.21), (3.08, 1.08), (3.18, 0.97), (3.32, 0.90), (3.54, 0.86), (3.80, 0.87), (4.10, 0.93), (5.2, 1.00)]
CHIN = [(5.2, 0.74), (4.10, 0.75), (3.74, 0.73), (3.65, 0.70), (3.56, 0.64), (3.45, 0.50), (3.40, -0.4), (5.2, -0.4)]
BLACK_MID = [(1.28, 4.4), (1.30, 2.59), (1.32, 2.42), (1.40, 2.25), (1.48, 2.02), (1.49, 1.85), (1.42, 1.71), (1.43, 1.46), (1.47, 1.32),
             (1.50, 1.18), (1.48, 1.01), (1.55, 0.87), (1.61, 0.76), (1.59, 0.68), (1.53, 0.54), (1.45, -0.4),
             (0.16, -0.4), (0.18, 0.56), (0.18, 0.71), (0.22, 0.83), (0.29, 0.91), (0.38, 1.01), (0.38, 1.14), (0.43, 1.28), (0.46, 1.58),
             (0.48, 1.89), (0.42, 2.03), (0.29, 2.25), (0.27, 2.53), (0.22, 2.84), (0.20, 4.4)]
SAND_MID = [(-0.92, 4.4), (-0.84, 2.80), (-0.75, 2.70), (-0.71, 2.58), (-0.71, 2.47), (-0.76, 2.39), (-0.88, 2.34), (-0.99, 2.28), (-1.05, 2.22),
            (-1.07, 2.09), (-1.05, 1.98), (-1.04, 1.87), (-1.07, 1.71), (-1.15, 1.57), (-1.20, 1.44), (-1.18, 1.28), (-1.12, 1.17), (-1.10, 1.01),
            (-1.12, 0.88), (-1.17, 0.77), (-1.21, 0.67), (-1.28, 0.59), (-1.40, -0.4),
            (-2.25, -0.4), (-2.36, 0.62), (-2.47, 0.67), (-2.58, 0.73), (-2.61, 0.80), (-2.57, 0.85), (-2.50, 0.90), (-2.44, 0.98), (-2.46, 1.09),
            (-2.45, 1.27), (-2.39, 1.43), (-2.31, 1.53), (-2.22, 1.61), (-2.18, 1.72), (-2.19, 1.88), (-2.11, 2.00), (-2.08, 2.09), (-2.05, 2.20),
            (-1.99, 2.30), (-1.89, 2.35), (-1.82, 2.40), (-1.81, 2.46), (-1.87, 2.51), (-1.90, 2.57), (-1.87, 2.69), (-1.80, 4.4)]
BLACK_AFT = [(-1.50, 4.4), (-1.50, -0.4), (-3.72, -0.4), (-3.67, 0.72), (-3.65, 0.85), (-3.61, 0.93), (-3.54, 1.04), (-3.54, 1.15), (-3.49, 1.22),
             (-3.39, 1.28), (-3.30, 1.36), (-3.27, 1.46), (-3.26, 1.57), (-3.18, 1.65), (-3.09, 1.75), (-3.05, 1.89), (-3.00, 1.99), (-3.01, 2.26),
             (-3.00, 2.54), (-2.95, 4.4)]
SAND_TAIL = [(-4.12, 4.4), (-4.13, 2.12), (-4.14, 1.94), (-4.20, 1.89), (-4.34, 1.82), (-4.41, 1.74), (-4.45, 1.68), (-4.52, 1.61), (-4.62, 1.57),
             (-4.65, 1.51), (-4.69, 1.33), (-4.77, 1.24), (-4.87, 1.17), (-4.94, 1.06), (-4.94, 0.99), (-4.91, 0.89), (-4.85, 0.83), (-4.79, 0.77),
             (-4.70, -0.4), (-6.44, -0.4), (-6.47, 0.82), (-6.46, 0.93), (-6.40, 1.03), (-6.31, 1.12), (-6.20, 1.19), (-6.07, 1.28), (-6.02, 1.38),
             (-6.02, 1.52), (-5.99, 1.64), (-5.93, 1.71), (-5.83, 1.74), (-5.74, 1.77), (-5.74, 1.94), (-5.72, 4.4)]
SAND_PYLON = [(-7.70, 2.60), (-7.73, 1.77), (-7.80, 1.69), (-7.87, 1.56), (-7.92, 1.43), (-8.00, 1.33), (-8.13, 1.27), (-8.20, 1.20), (-8.24, 1.10),
              (-8.25, -0.4), (-11.4, -0.4), (-11.4, 2.10), (-9.81, 2.14), (-9.66, 2.23), (-9.54, 2.30), (-9.47, 2.44), (-9.15, 2.46), (-9.02, 2.48),
              (-8.92, 2.56), (-8.70, 2.70)]
# leading edge of the pylon (from the traced line back to the spar) and everything round the tail gearbox
BLACK_LE = [(-7.40, 1.90), (-8.09, 2.02), (-8.40, 1.88), (-8.80, 2.41), (-9.39, 3.19), (-9.58, 3.19), (-9.68, 3.13), (-9.89, 3.21), (-11.4, 3.24),
            (-11.4, 4.4), (-7.40, 4.4)]
# painted in this order over the green
BANDS = [(NOSE, SAND), (CHIN, SAND), (BLACK_MID, BLACK), (BLACK_AFT, BLACK), (SAND_MID, SAND), (SAND_TAIL, SAND), (SAND_PYLON, SAND), (BLACK_LE, BLACK)]

PPM, Y0, Z1 = 160, 5.3, 4.5      # raster of the pattern: x = Y0 - y, y = Z1 - z


def _round(poly, k=3):
    """The traced corners rounded off (Chaikin): a paint edge is sprayed freehand along a stencil."""
    p = np.array(poly, float)
    for _ in range(k):
        q = np.roll(p, -1, 0)
        p = np.stack([0.75 * p + 0.25 * q, 0.25 * p + 0.75 * q], 1).reshape(-1, 2)
    return p


def paint(P):
    im = Image.new('RGB', (int(17 * PPM) * 2, int(5 * PPM) * 2), GREEN)
    d = ImageDraw.Draw(im)
    for poly, c in BANDS:
        d.polygon([((Y0 - y) * PPM * 2, (Z1 - z) * PPM * 2) for y, z in _round(poly)], fill=c)
    im = im.filter(ImageFilter.GaussianBlur(2.2)).resize((im.width // 2, im.height // 2), Image.BOX)      # soft over about 1 cm
    a = np.asarray(im, np.float32) / 255
    u = np.clip((Y0 - P[:, 1]) * PPM, 0, im.width - 1.01)
    v = np.clip((Z1 - P[:, 2]) * PPM, 0, im.height - 1.01)
    i, j = u.astype(int), v.astype(int)
    fu, fv = (u - i)[:, None], (v - j)[:, None]
    return (a[j, i] * (1 - fu) + a[j, i + 1] * fu) * (1 - fv) + (a[j + 1, i] * (1 - fu) + a[j + 1, i + 1] * fu) * fv


def _line(S, a0, a1, z, h, s, F):
    """Lettering of cap height h, spaced out to run from a0 to a1."""
    s0 = min(S.px(a0, z)[0], S.px(a1, z)[0])
    s1 = max(S.px(a0, z)[0], S.px(a1, z)[0])
    f = F.font(F.F_NARROW, S.m(h) * 1.38)
    w = [f.getlength(c) for c in s]
    gap = (s1 - s0 - sum(w)) / max(1, len(s) - 1)
    x, y, fat = s0, S.px(a0, z)[1], max(1, round(S.m(h) * 0.024))      # (the strokes a quarter thicker, as on the photographs)
    for c, k in zip(s, w):
        S.dd.text((x, y), c, font=f, fill=INK, anchor='lm', stroke_width=fat, stroke_fill=INK)
        x += k + gap


def marks(S, side, F):
    """The lettering of the boom and the pylon (left side measured, right side the same places)."""
    _line(S, -4.68, -7.02, 1.445, 0.135, 'TÜRK KARA KUVVETLERİ', F)
    _line(S, -8.97, -9.52, 2.40, 0.150, '12307', F)
    _line(S, -9.03, -9.46, 2.205, 0.068, 'TEHLİKE', F)
    _line(S, -9.00, -9.46, 2.055, 0.068, 'UZAK DUR', F)
    z = 2.130                       # the arrow points aft, at the tail rotor
    S.poly([(-8.95, z - 0.021), (-9.50, z - 0.021), (-9.50, z - 0.045), (-9.64, z), (-9.50, z + 0.045), (-9.50, z + 0.021), (-8.95, z + 0.021)], INK)


def recolour_parts(img, drab):
    """The small hardware painted in the airframe's colour (parts atlas, sRGB 0..1): drab -> this scheme's green."""
    k = np.array(GREEN, np.float32) / np.array(drab, np.float32)
    lum = img @ np.array([0.3, 0.6, 0.1], np.float32)
    tint = np.abs(img / np.maximum(lum[..., None], 1e-3) - np.array(drab, np.float32) / (np.array(drab, np.float32) @ [0.3, 0.6, 0.1])).max(-1)
    w = np.clip((0.075 - tint) / 0.03, 0, 1) * np.clip((lum - 0.12) / 0.06, 0, 1) * np.clip((0.46 - lum) / 0.06, 0, 1)
    return img * (1 + (k - 1) * w[..., None])
