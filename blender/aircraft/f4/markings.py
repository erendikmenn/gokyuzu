"""Markings of the Turkish F-4E 2020s for the livery modules (project venv): traced art, roundels, flag, stencils.

Places are metres in the body frame (geom.py). They were read off 77-0296 through the camera solved for its photograph
(camera.json, F2) and off the plan view of 73-1052; sizes and wording follow the photographs in docs/aircraft/f4-veri.md.
The insignia of the Turkish Air Force and the squadron's artwork belong to their owners: this is an unofficial depiction,
used only in the livery packages, never in the plain scheme of the repository.
"""
import json
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

import geom as G

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.abspath(os.path.join(HERE, '..', '..', '..', 'assets', 'aircraft', 'f4', '_art'))
FONTS = '/System/Library/Fonts/Supplemental/'
DIN, DIN_C, ARIAL_B, BLACK_I = FONTS + 'DIN Alternate Bold.ttf', FONTS + 'DIN Condensed Bold.ttf', FONTS + 'Arial Bold.ttf', FONTS + 'Arial Black.ttf'
RED, WHITE, INK, PALE = '#c8202e', '#e9e9e6', '#43484d', '#a9afb4'
_cam = json.load(open(os.path.join(HERE, 'camera.json')))
CAM = np.array(_cam['photos']['F2']['pos']) + [0, 0, _cam['dz']]


def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


class Art:
    """A picture of trace.py: colours and alpha over a box of the side plane."""

    def __init__(self, name):
        m = json.load(open(os.path.join(ART, name + '.json')))
        self.box, self.ppm = m['box'], m['ppm']
        self.a = np.asarray(Image.open(os.path.join(ART, name + '.png')).convert('RGBA'), np.float32) / 255

    def at(self, s, z):
        """RGBA at the points (premultiplied sampling); outside the box: transparent."""
        x, y = (s - self.box[0]) * self.ppm - .5, (self.box[3] - z) * self.ppm - .5
        h, w = self.a.shape[:2]
        inside = (x >= 0) & (y >= 0) & (x < w - 1) & (y < h - 1)
        x, y = np.clip(x, 0, w - 1.001), np.clip(y, 0, h - 1.001)
        i, j = x.astype(np.int32), y.astype(np.int32)
        fx, fy = (x - i)[:, None].astype(np.float32), (y - j)[:, None].astype(np.float32)
        q = (self.a[j, i] * (1 - fx) + self.a[j, i + 1] * fx) * (1 - fy) + (self.a[j + 1, i] * (1 - fx) + self.a[j + 1, i + 1] * fx) * fy
        q[:, 3] *= inside
        return q


def lay(T, col, name, side, mask, plane=None, flip=None, move=(0, 0), facing=.12, edge=False, tint=None, zoom=None):
    """Lay a traced picture on one side (+1 right, -1 left). It was traced on the left side or mirrored to it: the right side
    shows it mirrored unless flip is given, the s about which lettering is turned round so that it reads there. plane: the y of
    the plane the photograph was laid out on, for art on round parts. edge: also where the surface turns away from the viewer. zoom:
    (factor, s, z), the size about that point."""
    A = Art(name)
    i = np.flatnonzero(mask & ((np.where(np.abs(T.ny) > .25, T.ny, T.y) * side >= 0) if edge else (T.ny * side > facing)))
    s, z = T.s[i], T.z[i]
    if plane is not None:
        y = T.y[i] * -side                                   # as if on the left side
        k = (plane - CAM[1]) / (y - CAM[1])
        s, z = CAM[0] + (s - CAM[0]) * k, CAM[2] + (z - CAM[2]) * k
    if zoom:
        s, z = zoom[1] + (s - zoom[1]) / zoom[0], zoom[2] + (z - zoom[2]) / zoom[0]
    s, z = s - move[0], z - move[1]
    if flip is not None:
        s = 2 * flip - s
    q = A.at(s, z)
    k = q[:, 3:4]
    col[i] = col[i] * (1 - k) + (q[:, :3] if tint is None else rgb(tint)) * k


def pylons(T):
    return (T.on('inner_pylon') | (T.on('wing_tank', 'centre_tank') & ~T.tank)) & T.paint


# ---------------------------------------------------------------------------------------------------------------- drawn marks
def disc(T, col, i, d, r, c, soft=.006):
    w = np.clip((r - d) / soft + .5, 0, 1)[:, None]
    col[i] = col[i] * (1 - w) + rgb(c) * w


def roundel(T, col, plane, centre, r=.178, mask=None):
    """Red, white, red; plane 'left', 'right' (centre s, z), 'top', 'bottom' (centre s, y)."""
    m = T.paint if mask is None else mask
    if plane in ('left', 'right'):
        sd = 1 if plane == 'right' else -1
        i = np.flatnonzero(m & (T.ny * sd > .1) & (np.abs(T.s - centre[0]) < r * 1.3) & (np.abs(T.z - centre[1]) < r * 1.5))
        d = np.hypot(T.s[i] - centre[0], T.z[i] - centre[1])
    else:
        up = 1 if plane == 'top' else -1
        i = np.flatnonzero(m & (T.nz * up > .1) & (np.abs(T.s - centre[0]) < r * 1.3) & (np.abs(T.y - centre[1]) < r * 1.3))
        d = np.hypot(T.s[i] - centre[0], T.y[i] - centre[1])
    for f, c in ((1, RED), (.67, WHITE), (.33, RED)):
        disc(T, col, i, d, r * f, c)


def polyline(T, col, pts, width, c, v, mask, axis=None):
    """Line through (s, v) points; v: the other coordinate of every texel."""
    u = T.s if axis is None else axis
    lo, hi = np.min(pts, 0) - width, np.max(pts, 0) + width
    i = np.flatnonzero(mask & (u > lo[0]) & (u < hi[0]) & (v > lo[1]) & (v < hi[1]))
    d = np.full(len(i), 9.0)
    for a, b in zip(pts[:-1], pts[1:]):
        a, b = np.array(a, float), np.array(b, float)
        e = b - a
        t = np.clip(((u[i] - a[0]) * e[0] + (v[i] - a[1]) * e[1]) / (e @ e), 0, 1)
        d = np.minimum(d, np.hypot(u[i] - a[0] - t * e[0], v[i] - a[1] - t * e[1]))
    w = np.clip((width / 2 - d) / .0062 + .5, 0, 1)[:, None].astype(np.float32)
    col[i] = col[i] * (1 - w) + rgb(c) * w


def area(T, pts, u, v, soft=.004, ppm=250):
    """0..1 inside a closed outline over the coordinates u, v (arrays over the texels)."""
    p = np.array(pts, float)
    lo, hi = p.min(0) - .05, p.max(0) + .05
    im = Image.new('L', tuple(np.ceil((hi - lo) * ppm).astype(int)))
    ImageDraw.Draw(im).polygon([tuple(q) for q in (p - lo) * ppm], fill=255)
    a = ndimage.gaussian_filter(np.asarray(im, np.float32) / 255, max(.5, soft * ppm))
    out = np.zeros(T.M, np.float32)
    i = np.flatnonzero((u > lo[0]) & (u < hi[0]) & (v > lo[1]) & (v < hi[1]))
    x, y = np.clip((u[i] - lo[0]) * ppm - .5, 0, a.shape[1] - 1.01), np.clip((v[i] - lo[1]) * ppm - .5, 0, a.shape[0] - 1.01)
    k, j = x.astype(int), y.astype(int)
    fx, fy = x - k, y - j
    out[i] = (a[j, k] * (1 - fx) + a[j, k + 1] * fx) * (1 - fy) + (a[j + 1, k] * (1 - fx) + a[j + 1, k + 1] * fx) * fy
    return out


def smooth(pts, n=8):
    """Closed outline rounded with a Catmull-Rom curve."""
    p = np.array(pts, float)
    a, b, c, d = np.roll(p, 1, 0), p, np.roll(p, -1, 0), np.roll(p, -2, 0)
    out = []
    for i in range(len(p)):
        for t in np.arange(n) / n:
            out.append(.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3))
    return np.array(out)


def torn(pts, amp=.2, step=.17, seed=1):
    """An open line with brush-like jags to both sides."""
    rng = np.random.default_rng(seed)
    p = np.array(pts, float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    n = max(4, int(d[-1] / step))
    t = np.linspace(0, d[-1], n + 1)
    t[1:-1] += rng.uniform(-.3, .3, n - 1) * step
    q = np.stack([np.interp(t, d, p[:, i]) for i in (0, 1)], 1)
    g = np.gradient(q, axis=0)
    g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-9
    q += np.stack([-g[:, 1], g[:, 0]], 1) * (np.where(np.arange(n + 1) % 2, 1, -1) * amp * rng.uniform(.25, 1, n + 1))[:, None]
    q += g * (rng.uniform(-.6, .6, n + 1) * amp)[:, None]
    return q


def star(cx, cy, r, turn=0.0):
    return [(cx + (r if k % 2 == 0 else r * .382) * math.cos(turn + k * math.pi / 5), cy + (r if k % 2 == 0 else r * .382) * math.sin(turn + k * math.pi / 5)) for k in range(10)]


def flag(h=400):
    """The Turkish flag to the proportions of law 2893 (height G, length 1.5 G), hoist on the left."""
    k = 4
    g = h * k
    im = Image.new('RGBA', (int(1.5 * g), g), RED)
    d = ImageDraw.Draw(im)
    dot = lambda x, r, c: d.ellipse([(x - r) * g, (.5 - r) * g, (x + r) * g, (.5 + r) * g], fill=c)
    dot(.5, .25, WHITE)
    dot(.5625, .20, RED)
    d.polygon([(x * g, y * g) for x, y in star(.8208, .5, .125, math.pi)], fill=WHITE)
    return im.resize((int(1.5 * h), h), Image.LANCZOS)


def text(words, font, colour, size=120, slant=0.0, gap=1.12, align='centre', stretch=1.0):
    """Lines of type as a tight RGBA picture."""
    f = ImageFont.truetype(font, size)
    rows = words.split('\n')
    bb = [f.getbbox(r) for r in rows]
    w, top = max(b[2] - b[0] for b in bb), min(b[1] for b in bb)
    h = int(size * .74)
    im = Image.new('L', (w + 8, int(h * gap * 1.3 * (len(rows) - 1)) + 2 * size))               # room for the dot of İ and the tail of Ş
    d = ImageDraw.Draw(im)
    for i, (r, b) in enumerate(zip(rows, bb)):
        x = 4 - b[0] + (0 if align == 'left' else (w - b[2] + b[0]) / 2)
        d.text((x, 4 - top + i * h * gap * 1.3), r, font=f, fill=255)
    if slant:
        k = math.tan(math.radians(slant))
        im = im.transform((im.width + int(k * im.height), im.height), Image.AFFINE, (1, k, -k * im.height, 0, 1, 0), Image.BICUBIC)
    im = im.crop(im.getbbox())
    if stretch != 1:
        im = im.resize((int(im.width * stretch), im.height), Image.LANCZOS)
    out = Image.new('RGBA', im.size, tuple(int(v * 255) for v in rgb(colour)) + (0,))
    out.putalpha(im)
    return out


def write(T, col, words, plane, centre, height, colour, font=DIN, side=0, mask=None, **k):
    """Type of the given cap height in metres."""
    im = text(words, font, colour, **k)
    b = ImageFont.truetype(font, 120).getbbox('H')
    T.stamp(col, im, plane, centre, height * im.width / (b[3] - b[1]), side, mask)


def danger(size=300, c=INK, field='#a3a5a6'):
    """Ejection-seat triangle, 0.21 m wide in a picture of 0.335 m: grey field, TEHLİKE along its three sides (77-0296)."""
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = tuple(int(v * 255) for v in rgb(c)) + (255,)
    q = [(size * .5 + size * .36 * math.cos(a), size * .5 + size * .36 * math.sin(a)) for a in (math.pi / 2, math.pi * 7 / 6, math.pi * 11 / 6)]
    d.polygon(q, fill=c)
    f = ImageFont.truetype(ARIAL_B, int(size / 7.6))
    for i, w in enumerate(('FIRLATICILI', 'SANDALYE')):
        g = ImageFont.truetype(ARIAL_B, size // 24)
        d.text((size * .5 - g.getlength(w) / 2, size * (.355 + i * .055)), w, font=g, fill=tuple(int(v * 255) for v in rgb(field)) + (255,))
    for ang in (0, 120, 240):
        t = Image.new('RGBA', im.size, (0, 0, 0, 0))
        ImageDraw.Draw(t).text((size * .5 - f.getlength('TEHLİKE') / 2, size * .176), 'TEHLİKE', font=f, fill=c)
        im.alpha_composite(t.rotate(ang, center=(size * .5, size * .5), resample=Image.BICUBIC))
    return im


def rescue(size=120):
    """RESCUE/KURTAR arrow, pointing left."""
    w = int(size * 4.75)
    im = Image.new('RGBA', (w, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = tuple(int(v * 255) for v in rgb(INK)) + (255,)
    p = [(4, size / 2), (size * .85, 4), (size * .85, size * .22), (w - 4, size * .22), (w - 4, size * .78), (size * .85, size * .78), (size * .85, size - 4)]
    d.line(p + p[:2], fill=c, width=max(5, size // 14), joint='curve')
    f = ImageFont.truetype(ARIAL_B, int(size * .40))
    d.text((size * .92, size * .26), 'RESCUE/KURTAR', font=f, fill=c)
    return im


def sides(T):
    """-> two masks for marks seen from the side, so that none lands on two surfaces: the fuselage without the splitter plates
    and the intakes' shoulders; the intakes without the wall behind the splitter plates."""
    fus, end = T.fus & T.paint, T.s < 6.97
    return fus & ~(end & (T.s > 4.76) & (T.ay > .82)), fus & ~(end & (T.s > 5.55) & (T.ay < 1.0))


def rescue_marks(T, col, fus, dark, arrow):
    """Around the front cockpit, read off 77-0296 (left) and 77-0288 (right): the outside release lines of the canopies with
    their handles, rescue arrow, plates and static ports; on the right side the rescue text, the cooling vent and no lines."""
    L, R = fus & (T.ny < -.3), fus & (T.ny > .3)
    line = lambda m, pts, w, c=dark: polyline(T, col, pts, w, c, T.z, m)
    small = lambda sd, words, at, h, **k: write(T, col, words, 'side', at, h, dark, font=ARIAL_B, side=sd, mask=fus, **k)
    if arrow:
        T.stamp(col, rescue(), 'side', (4.385, 1.90), .505, -1, fus)
    for pts, w in (([(4.472, 2.66), (4.497, 2.215)], .022), ([(4.66, 2.675), (4.665, 2.62)], .022), ([(4.685, 2.455), (4.755, 1.765)], .025),
                   ([(4.99, 2.72), (5.015, 2.63)], .030), ([(6.61, 2.925), (6.61, 2.79)], .034)):
        line(L, pts, w)
    line(L, [(6.56, 2.945), (6.585, 2.962), (6.61, 2.967), (6.635, 2.962), (6.66, 2.945)], .007)              # arc over the handle
    line(L, [(4.415, 2.13), (4.575, 2.13), (4.575, 2.21), (4.415, 2.21), (4.415, 2.13)], .006)
    line(L, [(3.99, 1.865), (4.12, 1.865), (4.12, 1.935), (3.99, 1.935), (3.99, 1.865)], .004)
    line(L, [(3.925, 1.90), (3.955, 1.90)], .010)
    small(-1, 'BAS\n2', (4.495, 2.17), .016)
    small(-1, 'BAS', (4.78, 1.72), .016)
    # plates too small to read on the photographs: rows of type, no invented words
    for m, x, z, w, rows in ((L, 3.79, 1.90, .09, 4), (L, 4.50, 1.63, .23, 4), (L, 6.445, 2.915, .11, 3), (L, 4.835, 2.70, .11, 3), (R, 4.10, 1.865, .30, 4)):
        for k in range(rows):
            y, x0 = z + (rows - 1 - 2 * k) * .0095, x
            while x0 < x + w * (1 - .12 * (k * 7 % 3)):
                e = min(x0 + .018 + .021 * ((x0 * 997 + k * 3) % 1), x + w)
                line(m, [(x0, y), (e, y)], .0085)
                x0 = e + .017
    for x, z, r in ((4.635, 2.54, .021), (5.445, 2.755, .023), (5.545, 2.77, .023)):                          # release buttons
        i = np.flatnonzero(L & (np.hypot(T.s - x, T.z - z) < r * 1.5))
        d = np.hypot(T.s[i] - x, T.z[i] - z)
        for f, c in ((1, dark), (.62, LIGHT_INK), (.30, dark)):
            disc(T, col, i, d, r * f, c)
    small(1, 'RESCUE/KURTAR', (4.25, 1.95), .026)
    for m, x, z in ((L, 3.545, 1.675), (R, 3.545, 1.655)):                                                    # static ports, the plate round the light strip
        i = np.flatnonzero(m & (np.hypot(T.s - x, T.z - z) < .06))
        for a in range(5):
            disc(T, col, i, np.hypot(T.s[i] - x - .027 * math.cos(1.257 * a), T.z[i] - z - .027 * math.sin(1.257 * a)), .009, '#202224')
        line(m, [(3.565, 1.697), (4.50, 1.697), (4.50, 1.774), (3.565, 1.774), (3.565, 1.697)], .006)
    i = np.flatnonzero(L & (np.hypot(T.s - 2.815, T.z - 2.225) < .04))
    disc(T, col, i, np.hypot(T.s[i] - 2.815, T.z[i] - 2.225), .018, '#17181a')
    i = np.flatnonzero(R & (np.hypot(T.s - 3.13, T.z - 1.84) < .08))
    u, v = T.s[i] - 3.13, T.z[i] - 1.84
    k = (np.hypot(u, v) < .062) & (np.abs(((u + .35 * v) / .021) % 1 - .5) < .30)
    col[i] = np.where(k[:, None], rgb('#1a1b1d'), col[i])


LIGHT_INK = '#a3a5a6'


def intake_lamp(T, col, fus):
    """The white position lamp on the side of each intake in its brown ring."""
    i = np.flatnonzero(fus & (np.abs(T.ny) > .3) & (np.hypot(T.s - 6.755, T.z - 1.828) < .07))
    u, v = T.s[i] - 6.755, T.z[i] - 1.828
    disc(T, col, i, np.hypot(u - .006, v * 1.55), .046, '#6d3f2c')
    disc(T, col, i, np.hypot(u, v), .022, '#f1efe8')


def stencils(T, col, dark=INK, pale=PALE, red=RED, signature='left', numbers=True, line=True, arrow=True, serial='', triangle=None):
    """Danger and rescue marks, panel numbers, engine line and roundels, hook warning. dark: on the light grey, pale: on the dark;
    triangle: colour of the seat warning when not the dark one; arrow: 77-0286 and 77-0296 wear it, 77-0288 does not."""
    body, fus = sides(T)
    for x, z in ((4.245, 2.465), (6.01, 2.825)):
        T.stamp(col, danger(600, triangle or dark, '#1c1d1f' if triangle else LIGHT_INK), 'side', (x, z), .335, 0, body)
    rescue_marks(T, col, body, dark, arrow)
    intake_lamp(T, col, fus)
    if numbers:
        for w, x, z, c, s in (('170\n170', 2.855, 1.838, dark, ''), ('172', 3.12, 1.90, dark, ''), ('174\n174', 3.37, 1.88, dark, ''), ('168', 2.24, 1.915, dark, ''), ('5#   5#', 3.69, 2.155, dark, 1),
                              ('9#   9#', 4.17, 2.155, dark, 1), ('179#', 3.56, 1.53, dark, 1), ('179#', 4.03, 1.54, dark, 1), ('166', 2.29, 1.19, pale, ''), ('171', 2.97, 1.25, pale, ''),
                              ('170 170', 3.43, 1.365, pale, ''), ('12#\n12#', 6.31, 1.98, dark, 1), ('10#\n10#', 5.845, 1.89, dark, 1), ('125#  125#', 6.675, 1.95, dark, 1),
                              ('31#   31#', 7.16, 2.205, pale, 1), ('33#\n33#', 7.78, 2.45, pale, 1), ('36#\n36#', 7.945, 2.44, pale, 1), ('133#', 8.45, 2.375, pale, 1), ('121#  121#', 9.19, 2.53, pale, 1),
                              ('45#  45#', 9.71, 2.89, pale, 1), ('9R\n9R', 9.88, 2.62, pale, 0), ('105\n105', 10.29, 2.60, pale, ''), ('81\n81', 10.79, 2.58, pale, ''), ('130#  130#', 10.66, 2.24, pale, 1),
                              ('130#  130#', 9.70, 1.96, pale, 1), ('47#  47#', 10.66, 1.93, pale, 1), ('54#  54#', 12.29, 2.41, pale, 1), ('154  154', 13.88, 2.89, pale, ''), ('61\n61', 14.90, 3.03, pale, ''),
                              ('63  63', 15.87, 3.04, pale, ''), ('57#  57#', 14.40, 3.14, pale, 1)):
            if s == 0:
                continue
            for sd, k in ((-1, 'L'), (1, 'R')):
                write(T, col, w.replace('#', k), 'side', (x, z), .034, c, side=sd, mask=fus)
        write(T, col, 'HAVA KUVVETLERİ\n' + (f'SERİ NO {serial}\n' if serial else '') + 'BU UÇAĞA JP-8 SINIFI\nYAKITLA SERVİS YAPINIZ\nTANITICI LEVHAYI\nYERLEŞTİR', 'side', (5.905, 2.235), .0205, dark,
              font=ARIAL_B, side=-1, mask=fus, align='left')
        q = [(6.258, 1.663), (6.632, 1.663), (6.632, 1.897), (6.258, 1.897), (6.258, 1.663)]                  # weapon door on the left intake only
        for e in zip(q, q[1:]):
            polyline(T, col, list(e), .025, dark, T.z, fus & (T.ny < -.3))
        write(T, col, 'SİLAH', 'side', (6.45, 1.862), .026, dark, font=ARIAL_B, side=-1, mask=fus)
    if line:
        engine_line(T, col, red)
    for sd in (-1, 1):
        write(T, col, 'TEHLİKE\nDURDURMA KANCASI', 'side', (15.42, 2.825), .040, red, font=ARIAL_B, side=sd, mask=fus)
        i = np.flatnonzero(fus & (T.ny * sd > .1) & (np.abs(T.s - 15.46) < .05) & (T.z > 2.64) & (T.z < 2.75))
        s, z = np.abs(T.s[i] - 15.46), T.z[i]
        w = ((z > 2.695) & (s < .018) | (z <= 2.695) & (s < (z - 2.64) * .8))[:, None]
        col[i] = np.where(w, rgb(red), col[i])
    if signature in ('left', 'both'):
        lay(T, col, 'signature', -1, fus, plane=-1.25)
    if signature == 'both':
        lay(T, col, 'signature', 1, fus, plane=-1.25, flip=7.42)


def engine_line(T, col, red=RED, over_top=True):
    """The red line of the turbine plane with the roundels on it."""
    fus = T.fus & T.paint
    for sd in (-1, 1):
        m = fus & (T.y * sd > 0) & (T.s < 13)
        polyline(T, col, [(11.86, 1.80), (11.86, 2.45), (11.81, 2.66), (11.73, 2.80), (11.66, 3.10), (11.64, 3.45)], .046, red, T.z, m & (np.abs(T.ny) > .35))
        polyline(T, col, [(11.80, 2.70), (11.73, 2.80), (11.66, 3.10), (11.64, 3.45)], .046, red, T.z, m & (np.abs(T.ny) <= .35) & (T.nz > 0))
        roundel(T, col, 'right' if sd > 0 else 'left', (11.863, 2.30))


def block(words, colour='#141414', edge='#efefec', size=200):
    """Block figures of the 1970s with cut corners and an outline."""
    P = {'1': (1.0, [[(.5, 0), (.5, 4)]]), '-': (1.1, [[(0, 2.1), (1.1, 2.1)]]), '7': (2, [[(0, 0), (2, 0), (2, .7), (.9, 4)]]),
         '2': (2, [[(0, 1), (0, .45), (.45, 0), (1.55, 0), (2, .45), (2, 1.5), (0, 3.25), (0, 4), (2, 4)]]),
         '3': (2, [[(0, .9), (0, .45), (.45, 0), (1.55, 0), (2, .45), (2, 1.6), (1.6, 2), (.8, 2)], [(1.6, 2), (2, 2.4), (2, 3.55), (1.55, 4), (.45, 4), (0, 3.55), (0, 3.1)]])}
    k, gap = size / 4.9, 1.25
    W = sum(P[c][0] + gap for c in words)
    im = Image.new('RGBA', (int((W + .3) * k), size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for w, c in ((.95, edge), (.62, colour)):
        x = .7
        for ch in words:
            for l in P[ch][1]:
                q = [((x + a) * k, (b + .45) * k) for a, b in l]
                e = (w - .62) / 2 * k                                                   # square ends, longer by the outline
                for end, nxt in ((0, 1), (-1, -2)):
                    v = np.subtract(q[end], q[nxt])
                    q[end] = tuple(np.add(q[end], v / np.hypot(*v) * e))
                d.line(q, fill=c, width=round(w * k), joint='curve')
            x += P[ch][0] + gap
    return im


def wings(T, col, red=RED, roundels=True, walk=True):
    """Roundels on the outer panels (left above, right below), red no-step lines behind the slats."""
    if walk:
        for sd in (-1, 1):
            polyline(T, col, [(8.52, 2.35), (10.32, 4.03)], .030, red, np.abs(T.y), T.wing & T.skin & (T.nz > .1) & (T.y * sd > 0))
    if roundels:
        roundel(T, col, 'top', (12.46, -4.82), .19, T.wing & T.skin)
        roundel(T, col, 'bottom', (12.50, 4.90), .19, T.wing & T.skin)


def flaps(T, col, red='#a81d28'):
    """Flap sides, spoiler and speed-brake insides."""
    w = (T.on('ctl_flap') & (np.abs(T.ny) > .8)) | (T.on('ctl_spoiler') & (T.nz < -.3)) | (T.on('ctl_speedbrake') & (T.nz > .2))
    T.put(col, red, w.astype(np.float32))


DOOR_A, DOOR_B = np.array([3.440, 1.165]), np.array([3.215, .475])       # crest of the strut door, upper and lower end (gear._fwd_pose)


def door_number(T, col, digits, c='#141517', paint=None):
    """Last three digits of the serial on both walls of the front door of the nose gear, reading along it with their feet
    towards the strut (left side: photographs of 77-0286 and 77-0296; the right side is taken as its mirror: ESTIMATE)."""
    m = T.on('gear_door_nose_fwd') & T.paint
    if paint:
        T.put(col, paint, m.astype(np.float32))
    d = (DOOR_B - DOOR_A) / np.linalg.norm(DOOR_B - DOOR_A)
    mid = DOOR_A + d * .27 + np.array([-d[1], d[0]]) * .100
    im = text(digits, DIN, c, stretch=1.38)
    tilt = math.degrees(math.atan2(-d[1], -d[0]))
    for sd in (-1, 1):
        T.stamp(col, im, 'side', mid, .104 * im.width / im.height, sd, m, angle=-sd * tilt, facing=.45)


def shark(T, col):
    """Mouth and eye of the squadron; everything ahead of the mouth on the gun fairing is black."""
    m = (T.fus | T.on('gun_fairing')) & T.paint
    black = '#141416'
    T.put(col, black, T.on('gun_fairing') * T.skin * (T.s < np.interp(T.z, [1.08, 1.30, 1.42], [1.80, 1.95, 2.1])).astype(np.float32) * (T.s < np.interp(T.z, [1.09, 1.25, 1.33], [1.76, 1.88, 2.02])))
    under = T.fus & T.skin & (T.nz < -.55) & (T.s < 1.9)
    T.put(col, black, under.astype(np.float32))
    for sd in (-1, 1):
        lay(T, col, 'mouth', sd, m, plane=-.48, facing=.02)
        lay(T, col, 'eye', sd, m, plane=-.48)
