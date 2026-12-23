"""Panel lines, fasteners and small openings of the NF-5A skin, in metres.

Every line is read from three metric orthophotos made with solved cameras (docs/aircraft/nf5-veri.md, "Skin"): the left side
of 71-3039, the underside of the preserved K-3020 and its port wing from below. The upper wing and the upper deck are drawn
after photographs without a solved camera (estimates). The lines are drawn once per projection on a sheet (Sheet) and read by
the texels that face it; frames that run around the body are computed from the station alone, so they meet across sheets.
"""
import math
import numpy as np
from PIL import Image, ImageDraw

PPM, SS = 420, 3                       # sheet resolution, pixels per metre, and supersampling
LINE = 0.0042                          # width of a skin joint (m)
HEAD = 0.0034                          # radius of a fastener head (m)


class Sheet:
    """Three coverage masks (joints, fasteners, openings) in the metric plane (u, v)."""

    def __init__(self, u0, u1, v0, v1):
        self.box = (u0, u1, v0, v1)
        size = (round((u1 - u0) * PPM * SS), round((v1 - v0) * PPM * SS))
        self.img = [Image.new('L', size, 0) for _ in range(3)]
        self.pen = [ImageDraw.Draw(i) for i in self.img]

    def at(self, p):
        return ((p[0] - self.box[0]) * PPM * SS, (p[1] - self.box[2]) * PPM * SS)

    def line(self, *pts, w=LINE, ink=255):
        self.pen[0].line([self.at(p) for p in pts], fill=ink, width=max(1, round(w * PPM * SS)), joint='curve')

    def dots(self, *pts, pitch=0.045, r=HEAD, ink=255):
        k = r * PPM * SS
        for a, b in zip(pts, pts[1:]):
            n = max(1, round(math.dist(a, b) / pitch))
            for i in range(n + 1):
                x, y = self.at((a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n))
                self.pen[1].ellipse([x - k, y - k, x + k, y + k], fill=ink)

    def rect(self, u0, u1, v0, v1, dots=0.045, inset=0.014, r=0.012, ink=255, w=LINE):
        (a, b), (c, d) = self.at((u0, v0)), self.at((u1, v1))
        self.pen[0].rounded_rectangle([a, b, c, d], r * PPM * SS, outline=ink, width=max(1, round(w * PPM * SS)))
        if dots:
            i = inset
            self.dots((u0 + i, v0 + i), (u1 - i, v0 + i), (u1 - i, v1 - i), (u0 + i, v1 - i), (u0 + i, v0 + i), pitch=dots)

    def disc(self, u, v, r, dots=0):
        x, y = self.at((u, v))
        k = r * PPM * SS
        self.pen[0].ellipse([x - k, y - k, x + k, y + k], outline=255, width=max(1, round(LINE * PPM * SS)))
        for i in range(dots):
            a = math.tau * i / dots
            p = (u + (r - .012) * math.cos(a), v + (r - .012) * math.sin(a))
            self.dots(p, p)

    def hole(self, u0, u1, v0, v1, ink=255):
        (a, b), (c, d) = self.at((u0, v0)), self.at((u1, v1))
        self.pen[2].rounded_rectangle([a, b, c, d], .004 * PPM * SS, fill=ink)

    def louvre(self, u0, u1, v0, v1, n):
        """Pressed slots: a frame with n dark slits along u."""
        self.rect(u0, u1, v0, v1, dots=0)
        for i in range(n):
            v = v0 + (v1 - v0) * (i + .5) / n
            self.hole(u0 + .012, u1 - .012, v - .004, v + .004, 200)

    def read(self, out, sel, u, v):
        """Bilinear read of the three masks into the fields of the selected texels (maximum)."""
        idx = np.nonzero(sel)[0]
        u, v = (u[idx] - self.box[0]) * PPM - .5, (v[idx] - self.box[2]) * PPM - .5
        for field, img in zip(out, self.img):
            a = np.asarray(img.resize((img.width // SS, img.height // SS), Image.BOX), np.float32) / 255
            h, w = a.shape
            ok = (u > 0) & (v > 0) & (u < w - 1.01) & (v < h - 1.01)
            x0, y0 = u[ok].astype(np.int32), v[ok].astype(np.int32)
            fx, fy = u[ok] - x0, v[ok] - y0
            val = (a[y0, x0] * (1 - fx) + a[y0, x0 + 1] * fx) * (1 - fy) + (a[y0 + 1, x0] * (1 - fx) + a[y0 + 1, x0 + 1] * fx) * fy
            t = idx[ok]
            field[t] = np.maximum(field[t], val)


def side():
    """Both flanks, (s, z). Left side of 71-3039; the right side has the same breakdown."""
    c = Sheet(1.0, 14.0, 1.0, 2.50)
    # nose: seam of the upper access doors, their front end leaning with the frame, three vent slots
    c.line((1.60, 1.42), (2.30, 1.545), (3.15, 1.625))
    c.dots((2.35, 1.555), (3.12, 1.622), pitch=.098)
    c.line((3.215, 1.705), (3.145, 1.567), (4.50, 1.545))
    c.line((4.515, 1.60), (4.505, 1.08))
    c.dots((3.145, 1.58), (3.10, 1.38), (3.05, 1.20), pitch=.10)
    c.dots((2.35, 1.178), (3.05, 1.170), pitch=.098)
    c.dots((4.53, 1.20), (4.62, 1.165), (6.0, 1.165), pitch=.092)
    for s in (3.37, 3.845, 4.335):
        lean = .05 if s < 3.5 else (.03 if s < 4 else 0)
        for k in (-1, 1):
            c.line((s + k * .013, 1.59), (s + k * .013 + lean, 1.725), w=.003)
        c.line((s - .013 + lean, 1.725), (s + .013 + lean, 1.725), w=.003)
        c.line((s - .013 + lean * .4, 1.645), (s + .013 + lean * .4, 1.645), w=.003)
        c.hole(s - .013, s + .013, 1.590, 1.604)
    # cockpit side: electrical panel with two filler caps, canopy handle recess, small doors, equipment door behind the seat
    c.rect(4.560, 4.705, 1.512, 1.640, dots=.032)
    c.disc(4.592, 1.442, .017)
    c.disc(4.592, 1.395, .017)
    c.rect(4.62, 4.735, 1.790, 1.806, dots=0, r=.007)
    c.rect(5.76, 5.815, 1.785, 1.830, dots=0)
    c.rect(5.905, 6.035, 1.700, 1.840, dots=.038)
    c.rect(5.54, 5.60, 1.33, 1.42, dots=.03)
    c.rect(5.57, 5.62, 1.215, 1.27, dots=0)
    c.rect(5.985, 6.035, 1.315, 1.375, dots=.03)
    c.line((6.045, 1.665), (6.125, 1.965), (6.62, 1.985), (6.60, 1.690), (6.045, 1.665))
    c.dots((6.065, 1.685), (6.140, 1.950), (6.60, 1.970), pitch=.040)
    c.dots((6.605, 1.970), (6.585, 1.705), pitch=.038)
    # behind the canopy: vent, avionics doors on the spine and the seam below them
    c.rect(6.985, 7.085, 2.198, 2.222, dots=0, r=.009)
    c.hole(6.995, 7.075, 2.205, 2.215, 170)
    c.line((7.145, 2.225), (7.150, 2.090), (8.03, 2.012), (8.50, 1.955), (8.80, 1.900))
    c.dots((7.17, 2.115), (8.02, 2.035), (8.5, 1.976), pitch=.066)
    c.line((7.595, 2.200), (7.597, 2.120))
    c.line((8.045, 2.075), (8.045, 2.012))
    c.line((9.60, 2.135), (9.645, 2.08), (9.655, 1.99))
    c.line((10.25, 2.06), (10.262, 1.97), (10.262, 1.90))
    # nacelle: ring joints, bleed doors, access panels, fasteners of the duct frames
    c.line((7.79, 1.72), (7.79, 1.30))
    c.dots((7.77, 1.70), (7.77, 1.32), pitch=.043)
    c.dots((7.815, 1.70), (7.815, 1.32), pitch=.043)
    c.dots((8.07, 1.74), (8.07, 1.35), pitch=.046)
    c.dots((8.13, 1.74), (8.13, 1.35), pitch=.046)
    c.line((7.08, 1.285), (7.36, 1.312), (8.45, 1.325), (9.4, 1.335))
    c.dots((8.30, 1.352), (9.35, 1.352), pitch=.040)
    c.dots((8.30, 1.385), (9.35, 1.385), pitch=.040)
    for s in (9.345, 9.415):
        c.dots((s, 1.70), (s, 1.34), pitch=.046)
    c.line((9.475, 1.80), (9.475, 1.16))
    c.rect(10.075, 10.365, 1.330, 1.725, dots=.036)
    for z in (1.40, 1.465, 1.53, 1.60, 1.665):
        c.line((10.10, z), (10.34, z), w=.003)
    c.line((10.035, 1.745), (10.035, 1.32))
    c.dots((10.050, 1.74), (10.050, 1.33), pitch=.040)
    c.dots((10.392, 1.73), (10.392, 1.33), pitch=.030)
    c.disc(10.672, 1.605, .031)
    c.hole(10.650, 10.694, 1.590, 1.620, 150)
    c.line((10.80, 1.82), (10.80, 1.16))
    for s in (10.545, 10.765):
        c.dots((s, 1.70), (s, 1.33), pitch=.052)
    c.rect(10.925, 11.10, 1.495, 1.705, dots=.044)
    for z0, z1 in ((1.505, 1.543), (1.400, 1.424)):
        c.rect(11.435, 11.565, z0 - .008, z1 + .008, dots=0)
        c.hole(11.447, 11.553, z0, z1)
    c.line((11.455, 1.385), (11.455, 1.33), (11.565, 1.33), (11.565, 1.385))
    c.rect(11.86, 12.00, 1.255, 1.40, dots=.04)
    c.dots((11.87, 1.475), (12.01, 1.475), pitch=.036)
    c.rect(12.07, 12.265, 1.425, 1.700, dots=.040)
    c.line((12.62, 1.625), (12.33, 1.405))
    c.dots((12.55, 1.690), (12.95, 1.660), (13.80, 1.592), pitch=.098)
    c.line((12.47, 1.80), (12.47, 1.62))
    c.line((13.20, 1.78), (13.20, 1.13))
    c.dots((13.22, 1.50), (13.22, 1.15), pitch=.05)
    # seam along the wing root and to the tail
    c.line((9.4, 1.312), (11.75, 1.300), (12.6, 1.23))
    c.dots((9.5, 1.285), (11.7, 1.275), pitch=.070)
    return c


def belly():
    """Underside, (s, y), y to the right. K-3020."""
    c = Sheet(1.0, 14.0, -1.05, 1.05)
    c.dots((1.93, -.26), (2.6, -.345), (3.07, -.40), pitch=.075)
    c.dots((1.93, .20), (2.5, .285), (3.07, .34), pitch=.075)
    c.line((3.10, .335), (3.9, .405), (4.48, .435))
    c.line((1.60, .165), (2.4, .265), (3.10, .335))
    for side in (-1, 1):
        c.rect(3.915, 4.405, side * .16 if side > 0 else -.39, .39 if side > 0 else -.17, dots=0)
        lo, hi = (.17, .375) if side > 0 else (-.375, -.17)
        for a, b in (((3.93, lo), (4.39, lo)), ((3.93, hi), (4.39, hi))):
            for i in range(12):
                u = a[0] + (b[0] - a[0]) * (i + .3) / 12
                c.line((u, a[1]), (u + .022, a[1]), w=.0055)
        c.hole(4.435, 4.475, side * .335 - .016, side * .335 + .016)
    c.dots((4.52, -.225), (4.86, -.205), (5.5, -.16), pitch=.085)
    c.dots((4.52, .135), (5.5, .118), pitch=.085)
    c.dots((4.87, -.38), (4.87, .38), pitch=.095)
    c.line((4.855, -.42), (4.855, .42), ink=120)
    c.dots((5.555, -.40), (5.555, .40), pitch=.080)
    for s in (5.93, 6.105):
        c.dots((s, -.42), (s, .42), pitch=.058)
    c.line((6.095, -.44), (6.095, .44), ink=150)
    c.disc(6.00, -.185, .052)
    c.line((6.465, -.38), (6.465, -.20))
    c.rect(6.455, 6.52, .255, .355, dots=.03)
    for y in (-.345, -.24):
        c.hole(6.700, 6.724, y - .014, y + .014)
    c.dots((6.712, -.36), (6.712, -.22), pitch=.035)
    c.line((6.765, -.46), (6.765, .46))
    c.dots((6.785, -.44), (6.785, .44), pitch=.062)
    c.dots((5.60, .135), (6.3, .155), (7.72, .160), pitch=.078)
    c.dots((5.60, -.135), (6.3, -.125), (6.75, -.115), pitch=.078)
    c.disc(7.055, 0, .026)
    c.rect(7.215, 7.275, -.06, .06, dots=.028)
    c.rect(6.805, 6.955, .265, .345, dots=0)
    c.disc(7.64, -.135, .017)
    c.line((7.785, -.74), (7.785, .74))
    for s in (7.76, 7.81):
        c.dots((s, -.72), (s, .72), pitch=.055)
    c.line((7.80, -.27), (8.10, -.10), ink=170)
    c.line((7.80, .27), (8.10, .10), ink=170)
    for side in (-1, 1):
        c.line((6.55, side * .66), (7.77, side * .68))
        c.dots((6.62, side * .64), (7.72, side * .66), pitch=.072)
        c.line((7.12, side * .55), (7.12, side * .76))
        c.line((7.48, side * .55), (7.48, side * .76))
        c.disc(7.24, side * .69, .062, dots=8)
        c.disc(7.69, side * .425, .016)
        c.disc(7.69, side * .47, .012)
    # behind the wheel bays
    c.line((9.475, -.80), (9.475, .80))
    c.dots((9.500, -.78), (9.500, .78), pitch=.055)
    for y in (-.222, -.205, .200, .222):
        c.line((9.48, y), (10.82, y), w=.003)
    for s in (9.52, 9.70, 9.90, 10.06, 10.24, 10.45, 10.65):
        for side in (-1, 1):
            c.dots((s, side * .255), (s, side * .74), pitch=.082)
    c.dots((9.52, -.18), (10.34, -.18), pitch=.05)
    c.dots((9.52, .175), (10.34, .175), pitch=.05)
    c.rect(10.345, 10.78, -.145, .125, dots=.045)
    c.line((9.88, .225), (9.88, .74), ink=150)
    c.line((9.88, -.74), (9.88, -.225), ink=150)
    c.line((10.92, -.74), (10.85, -.60), (10.83, -.30), (10.83, .30), (10.85, .60), (10.92, .74))
    c.dots((10.86, -.55), (10.855, .55), pitch=.060)
    for side in (-1, 1):
        a, b = (.265, .485) if side > 0 else (-.485, -.265)
        c.rect(11.03, 11.27, a, b, dots=.048)
        c.hole(11.222, 11.258, a + .025, b - .025)
        c.disc(10.955, side * .39, .040)
        c.disc(11.60, side * .325, .048)
        c.rect(11.51, 11.70, min(side * .25, side * .44), max(side * .25, side * .44), dots=.045)
        c.rect(11.975, 12.37, min(side * .185, side * .43), max(side * .185, side * .43), dots=.048)
        for y in (.265, .335):
            c.line((12.03, side * y), (12.31, side * y), w=.003)
        c.line((12.03, side * .265), (12.03, side * .335), w=.003)
        c.line((12.31, side * .265), (12.31, side * .335), w=.003)
        c.rect(12.80, 12.90, min(side * .24, side * .32), max(side * .24, side * .32), dots=0)
        c.rect(13.06, 13.16, min(side * .24, side * .32), max(side * .24, side * .32), dots=0)
        c.disc(13.63, side * .285, .010)
        c.dots((12.54, side * .22), (12.54, side * .60), pitch=.05)
    c.rect(11.50, 11.66, -.185, -.055, dots=.03)
    c.rect(11.50, 11.66, .085, .225, dots=.04)
    c.line((11.48, -.74), (11.48, .74), ink=150)
    c.dots((11.46, -.70), (11.46, .70), pitch=.065)
    for k in (0, .045):
        c.line((11.98 + k, -.80), (11.84 + k, -.60), (11.80 + k, -.40), (11.80 + k, .40), (11.84 + k, .60), (11.98 + k, .80))
    c.line((11.92, -.185), (12.56, -.185))
    c.line((11.92, .235), (12.56, .235))
    c.dots((11.94, -.165), (12.54, -.165), pitch=.055)
    c.dots((11.94, .215), (12.54, .215), pitch=.055)
    c.line((12.565, -.78), (12.565, .78), ink=170)
    c.line((13.20, -.70), (13.20, .70), ink=170)
    c.disc(11.59, .02, .012)
    return c


def deck():
    """Upper side, (s, |y|) (estimate: after photographs without a solved camera)."""
    c = Sheet(1.0, 14.0, -.05, 1.05)
    c.line((3.20, 0), (3.215, .20))
    c.rect(3.42, 4.10, -.04, .17, dots=.06)
    c.line((7.15, 0), (7.15, .25))
    c.line((7.597, 0), (7.597, .24))
    c.line((8.045, 0), (8.045, .26))
    c.line((7.15, .12), (9.60, .12), ink=150)
    c.dots((7.18, .135), (9.58, .135), pitch=.066)
    c.line((9.60, 0), (9.60, .2))
    c.line((10.25, 0), (10.25, .2))
    for s in (7.79, 9.475, 10.80, 11.80, 12.47, 13.20):
        c.line((s, .30), (s, 1.0))
        c.dots((s + .02, .32), (s + .02, .80), pitch=.055)
    c.rect(11.62, 12.10, .33, .60, dots=.05)
    c.rect(12.62, 13.05, .30, .50, dots=.05)
    return c


def wing(lower):
    """Wing, (s, |y|). Lower side: K-3020; upper side: the same spars and ribs, fewer doors (estimate)."""
    c = Sheet(6.5, 10.8, .6, 3.9)
    # spars: front, middle, rear
    front, mid, rear = ((8.26, 1.30), (9.50, 3.50)), ((8.845, .90), (9.115, 1.80), (9.40, 2.76), (9.62, 3.50)), \
        ((9.565, .90), (9.655, 1.95), (9.745, 2.76), (9.83, 3.55))
    c.line(*front, ink=150)
    c.dots(*front, pitch=.055)
    c.dots(*[(s + .03, y) for s, y in front], pitch=.055)
    if lower:
        mid = mid[1:]                                       # inboard of it lies the door of the main leg (geom.py MAIN_BAY_W)
    c.line(*mid, ink=140)
    c.dots(*mid, pitch=.058)
    c.line(*rear, ink=190)
    c.dots(*[(s - .02, y) for s, y in rear], pitch=.052)
    # ribs
    for y, a, b in ((1.655, 9.53 if lower else 9.09, 9.68), (2.21, 8.70, 9.30), (2.585, 9.30, 9.72), (3.00, 9.03, 9.78)):
        c.line((a, y), (b, y), ink=150)
        c.dots((a, y - .017), (b, y - .017), pitch=.052)
    if lower:
        c.line((9.565, .90), (9.80, .855), (9.80, .72))
        c.rect(7.58, 8.00, .86, 1.09, dots=.05, r=.05)
        c.rect(8.02, 8.21, .78, .90, dots=.045)
        for s, y in ((8.42, 1.62), (8.44, 1.78), (8.78, 2.47), (9.06, 3.03), (9.31, 3.45)):
            c.dots((s, y - .04), (s, y + .04), pitch=.03)
        c.rect(8.72, 9.10, 2.14, 2.26, dots=.045)
        c.rect(9.15, 9.33, 1.86, 1.97, dots=.045)
        c.rect(9.42, 9.61, 1.30, 1.32, dots=0)
        c.rect(9.50, 9.56, 2.88, 2.95, dots=.03)
        c.dots((9.675, 1.97), (9.70, 2.12), pitch=.036, r=.006)
    else:
        c.rect(8.42, 8.78, 1.32, 1.52, dots=.05)
        c.disc(8.66, 1.98, .062, dots=8)
        c.rect(9.42, 9.62, 2.10, 2.32, dots=.045)
        c.line((7.80, 1.245), (8.26, 1.30), ink=170)
    return c


def stab():
    c = Sheet(11.6, 13.8, .5, 2.3)
    c.line((12.22, .66), (13.06, 2.10), ink=170)
    c.dots((12.24, .66), (13.08, 2.10), pitch=.05)
    c.line((12.98, .66), (13.28, 2.10), ink=170)
    c.dots((12.96, .66), (13.26, 2.10), pitch=.05)
    c.line((12.02, .86), (13.40, .86))
    c.dots((12.05, .885), (13.38, .885), pitch=.055)
    c.line((12.80, 1.95), (13.52, 1.95), ink=190)
    c.dots((12.62, 1.42), (13.14, 1.42), pitch=.05)
    return c


def fin():
    """Fin and rudder, (s, z), both sides."""
    c = Sheet(10.0, 13.6, 1.65, 4.05)
    c.line((11.15, 2.10), (12.60, 4.0), ink=0)
    c.dots((11.40, 2.10), (12.46, 3.65), pitch=.052)
    c.line((11.38, 2.10), (12.44, 3.65), ink=130)
    c.line((12.90, 1.90), (12.90, 3.68), ink=130)
    c.dots((12.87, 1.92), (12.87, 3.68), pitch=.055)
    c.line((12.17, 3.715), (13.15, 3.690))
    c.dots((12.20, 3.690), (13.12, 3.665), pitch=.05)
    for z in (2.42, 3.05):
        c.dots((10.75 + .62 * z - .75, z), (12.88, z), pitch=.056)
    c.line((10.98, 2.30), (11.12, 2.12), (11.17, 1.95), ink=190)
    c.rect(12.245, 12.445, 3.285, 3.415, dots=.036)
    c.hole(12.295, 12.425, 3.318, 3.386)
    c.rect(12.99, 13.07, 2.895, 2.955, dots=0)
    c.disc(12.760, 3.52, .058, dots=6)
    for z in (3.18, 3.35, 3.52):
        c.line((13.10, z), (13.20, z - .004), ink=170)
    c.dots((12.96, 2.0), (12.96, 2.80), pitch=.055)
    for z in (2.18, 2.42, 2.65):
        c.dots((12.98, z), (13.30, z), pitch=.05)
    return c


# frames that run around the whole body: station, parts, ink
RINGS = ((1.055, 'body', 1.0), (3.105, 'body', .55), (4.505, 'body', .8), (12.475, 'body', .5))
TANK_RINGS = (7.735, 8.42, 9.12, 10.20)


def fields(T):
    """Coverage (M,) of joints, fasteners and dark openings for the texels of the painter's context."""
    out = [np.zeros(T.M, np.float32) for _ in range(3)]
    shell = T.of('body', 'nacelle') & T.paint
    flat = np.abs(T.nz)
    side().read(out, shell & (np.abs(T.ny) > .5) & (flat <= .8), T.s, T.z)
    belly().read(out, shell & (T.nz < -.60), T.s, T.y)
    deck().read(out, shell & (T.nz > .80), T.s, T.ay)
    for lower in (True, False):
        wing(lower).read(out, T.wing & T.paint & ((T.nz < -.5) if lower else (T.nz > .5)), T.s, T.ay)
    stab().read(out, T.stab & T.paint, T.s, T.ay)
    fin().read(out, T.fin & T.paint & (np.abs(T.ny) > .5), T.s, T.z)

    def ring(region, station, ink):
        d = np.abs(T.s - station)
        out[0][:] = np.maximum(out[0], ink * region * T.s01(LINE * .85, LINE * .15, d))
    for station, part, ink in RINGS:
        ring(T.of(part) & T.paint, station, ink)
    for station in TANK_RINGS:
        ring(T.tank & T.paint, station, .85)
    return out
