"""UH-60M hull texture generator (run with the repo venv python, called by build.py).

    python texgen.py <cache_dir> <out_dir> [--size 4096]

Inputs (from bake.py, Blender pixel order: row 0 = v 0 = bottom): pos.npy / nrm.npy (G-frame world position and normal
per texel), ao.npy, mask.npy. Outputs: hull_base.jpg (sRGB), hull_orm.jpg (R = AO, G = roughness, B = metal),
hull_nrm.png (tangent-space, OpenGL / +Y), plus debug sheets. Everything is derived from the 3D position of the texel,
so panel lines, stencils and weathering are continuous across UV seams. Relief (seams, rivet heads, the quilting of thin
skin between the stringers) is composed as a height field in texels and turned into normals per texel, so a rivet keeps
its slope whatever the texel density. Boom markings (MARKINGS) are fictional by
default; a real airframe's serial and the service title are a local opt-in in markings.json["uh60"]
(blender/common/brand.py).
"""
import os
import sys
import math
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(HERE)
sys.path.append(os.path.join(HERE, '..', '..', 'common'))
import brand  # noqa: E402
import outlines as OL  # noqa: E402

CACHE, OUT = sys.argv[1], sys.argv[2]
LIVERY = sys.argv[sys.argv.index('--livery') + 1] if '--livery' in sys.argv else ''
LIV = brand.display_livery('uh60', LIVERY) if LIVERY else None      # only the base colour of a display livery (liveries/<name>.py)
os.makedirs(OUT, exist_ok=True)
T0 = time.time()


def log(*a):
    print(f'[texgen {time.time() - T0:5.1f}s]', *a, flush=True)


FONT_DIR = '/System/Library/Fonts/Supplemental/'
F_STENCIL = FONT_DIR + 'DIN Condensed Bold.ttf'
F_NARROW = FONT_DIR + 'Arial Narrow Bold.ttf'
F_NARROW_R = FONT_DIR + 'Arial Narrow.ttf'


def font(path, px):
    return ImageFont.truetype(path, max(6, int(px)))


# ------------------------------------------------------------------------------------------------------------ sheets
PPM = 400.0          # sheet pixels per metre
SS = 2               # supersampling for drawing
RIVET_PITCH, RIVET_SIZE = 0.74, 0.74      # rows as fine as in the photographs: heads of ~7 mm every 31 to 37 mm
Y0, Y1 = -11.3, 5.1  # fore/aft extent
Z0, Z1 = -0.2, 4.3
X0, X1 = -2.7, 2.7


class Sheet:
    """A planar projection sheet. kind: 'R' (right side, u=y), 'L' (left side, u=-y), 'T' (top, u=x v=y), 'B' (bottom, u=-x)."""

    def __init__(self, kind):
        self.kind = kind
        if kind in 'RL':
            self.W, self.H = int((Y1 - Y0) * PPM), int((Z1 - Z0) * PPM)
        else:
            self.W, self.H = int((X1 - X0) * PPM), int((Y1 - Y0) * PPM)
        s = SS
        self.panel = Image.new('L', (self.W * s, self.H * s), 255)     # 0 = seam groove
        self.rivet = Image.new('L', (self.W * s, self.H * s), 0)       # 255 = rivet head
        self.decal = Image.new('RGBA', (self.W * s, self.H * s), (0, 0, 0, 0))
        self.wear = Image.new('L', (self.W * s, self.H * s), 0)        # 255 = scuffed / worn paint
        # half-size layers: large soft shapes only
        self.row = Image.new('L', (self.W, self.H), 0)                 # 255 = line of a rivet row (skin quilting)
        self.tone = Image.new('L', (self.W, self.H), 128)              # paint tone per skin panel (128 = neutral)
        self.walk = Image.new('L', (self.W, self.H), 0)                # 255 = non-skid walkway
        self.dl, self.dt, self.dk = ImageDraw.Draw(self.row), ImageDraw.Draw(self.tone), ImageDraw.Draw(self.walk)
        self.emit = Image.new('L', (self.W * s, self.H * s), 0)        # 255 = electroluminescent formation light
        self.dp = ImageDraw.Draw(self.panel)
        self.dr = ImageDraw.Draw(self.rivet)
        self.dd = ImageDraw.Draw(self.decal)
        self.dw = ImageDraw.Draw(self.wear)
        self.de = ImageDraw.Draw(self.emit)

    # metres -> supersampled pixel
    def px(self, a, b):
        s = SS * PPM
        if self.kind == 'R':
            return ((a - Y0) * s, (Z1 - b) * s)          # a = y, b = z
        if self.kind == 'L':
            return ((Y1 - a) * s, (Z1 - b) * s)
        if self.kind == 'T':
            return ((a - X0) * s, (Y1 - b) * s)          # a = x, b = y
        return ((X1 - a) * s, (Y1 - b) * s)              # bottom: mirrored

    def m(self, d):
        return d * SS * PPM

    # --- drawing primitives (coordinates in metres)
    def seam(self, pts, w=0.0034, closed=False):
        p = [self.px(*q) for q in pts]
        if closed:
            p = p + [p[0]]
        self.dp.line(p, fill=0, width=max(1, int(round(self.m(w)))), joint='curve')

    def rect_seam(self, a0, b0, a1, b1, r=0.03, w=0.0034):
        p0, p1 = self.px(a0, b0), self.px(a1, b1)
        box = [min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])]
        self.dp.rounded_rectangle(box, radius=self.m(r), outline=0, width=max(1, int(round(self.m(w)))))

    def half(self, a, b):
        x, y = self.px(a, b)
        return x / SS, y / SS

    def rivets(self, pts, pitch=0.042, r=0.0048, offset=0.0, quilt=True):
        """Rivet row along a polyline (universal heads, visible from near; the skin dips a little along the row)."""
        pitch, r = pitch * RIVET_PITCH, r * RIVET_SIZE
        if quilt:
            self.dl.line([self.half(*q) for q in pts], fill=255, width=2)
        for (a0, b0), (a1, b1) in zip(pts[:-1], pts[1:]):
            L = math.hypot(a1 - a0, b1 - b0)
            if L < 1e-6:
                continue
            n = max(1, int(L / pitch))
            for k in range(n + 1):
                t = k / n
                a, b = a0 + (a1 - a0) * t, b0 + (b1 - b0) * t
                if offset:
                    # offset perpendicular to the row
                    nx, ny = -(b1 - b0) / L, (a1 - a0) / L
                    a, b = a + nx * offset, b + ny * offset
                x, y = self.px(a, b)
                rr = self.m(r)
                self.dr.ellipse([x - rr, y - rr, x + rr, y + rr], fill=255)

    def rect_rivets(self, a0, b0, a1, b1, inset=0.018, pitch=0.05):
        a0, a1, b0, b1 = min(a0, a1), max(a0, a1), min(b0, b1), max(b0, b1)
        pts = [(a0 + inset, b0 + inset), (a1 - inset, b0 + inset), (a1 - inset, b1 - inset), (a0 + inset, b1 - inset), (a0 + inset, b0 + inset)]
        self.rivets(pts, pitch, r=0.0058, quilt=False)

    def panel_tone(self, a0, b0, a1, b1, v, r=0.0):
        """Paint tone of one skin panel: v = relative brightness (+0.05 = 5 % lighter)."""
        p0, p1 = self.half(a0, b0), self.half(a1, b1)
        bx = [min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])]
        self.dt.rounded_rectangle(bx, radius=r * PPM, fill=int(round(128 + 500 * v)))

    def patch(self, a, b, w, h, v, rot=0.0):
        """Touch-up paint: a hand-masked rectangle, a little turned."""
        c, s_ = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        q = [(a + c * u - s_ * t, b + s_ * u + c * t) for u, t in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]
        self.dt.polygon([self.half(*p) for p in q], fill=int(round(128 + 500 * v)))

    def walkway(self, a0, b0, a1, b1, r=0.03):
        p0, p1 = self.half(a0, b0), self.half(a1, b1)
        bx = [min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])]
        self.dk.rounded_rectangle(bx, radius=r * PPM, fill=255)

    def ring(self, poly, col, d0, d1):
        """A band of paint / rubber around an opening, d0..d1 metres outside its outline."""
        self.dd.polygon([self.px(*q) for q in OL.grow(poly, d1)], fill=col)
        if d0 > 0:
            self.dd.polygon([self.px(*q) for q in OL.grow(poly, d0)], fill=(0, 0, 0, 0))

    def rivet_ring(self, poly, d, pitch=0.05, r=0.0052):
        """Fasteners at an even pitch around an opening: screw heads, a little larger than the skin's rivets."""
        r = r * 0.86
        q = np.asarray(OL.grow(poly, d) + [OL.grow(poly, d)[0]], float)
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        for t in np.arange(0, L[-1], L[-1] / max(8, round(L[-1] / pitch))):
            x, y = self.px(np.interp(t, L, q[:, 0]), np.interp(t, L, q[:, 1]))
            rr = self.m(r)
            self.dr.ellipse([x - rr, y - rr, x + rr, y + rr], fill=255)

    def text(self, a, b, s, h, fnt=F_NARROW, fill=(18, 18, 16, 235), anchor='mm', spacing=0.0, rot=0):
        """Text centred at (a, b) metres, cap height h metres."""
        f = font(fnt, self.m(h) * 1.38)
        x, y = self.px(a, b)
        if rot == 0:
            self.dd.text((x, y), s, font=f, fill=fill, anchor=anchor)
        else:
            tw = int(f.getlength(s)) + 20
            th = int(self.m(h) * 2.2) + 20
            im = Image.new('RGBA', (tw, th), (0, 0, 0, 0))
            ImageDraw.Draw(im).text((tw / 2, th / 2), s, font=f, fill=fill, anchor='mm')
            im = im.rotate(rot, expand=True, resample=Image.BICUBIC)
            self.decal.alpha_composite(im, (int(x - im.width / 2), int(y - im.height / 2)))

    def poly(self, pts, fill):
        self.dd.polygon([self.px(*q) for q in pts], fill=fill)
        if fill == FORM:
            self.de.polygon([self.px(*q) for q in pts], fill=255)

    def box(self, a0, b0, a1, b1, fill, r=0.0):
        p0, p1 = self.px(a0, b0), self.px(a1, b1)
        bx = [min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])]
        if r:
            self.dd.rounded_rectangle(bx, radius=self.m(r), fill=fill)
        else:
            self.dd.rectangle(bx, fill=fill)
        if fill == FORM:
            self.de.rectangle(bx, fill=255)

    def outline_box(self, a0, b0, a1, b1, col, w=0.012, r=0.0):
        p0, p1 = self.px(a0, b0), self.px(a1, b1)
        bx = [min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])]
        self.dd.rounded_rectangle(bx, radius=self.m(r), outline=col, width=max(1, int(self.m(w))))

    def wear_blob(self, a0, b0, a1, b1, v=255):
        p0, p1 = self.px(a0, b0), self.px(a1, b1)
        bx = [min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])]
        self.dw.ellipse(bx, fill=v)

    def finish(self):
        """Downsample to arrays (float 0..1)."""
        def ds(im):
            return np.asarray(im.resize((self.W, self.H), Image.BOX), dtype=np.float32) / 255.0
        self.P = ds(self.panel)
        self.Rv = ds(self.rivet)
        self.D = ds(self.decal)            # straight alpha
        self.Wr = ndimage.gaussian_filter(ds(self.wear), 6)
        self.Em = ds(self.emit)
        # the skin dips ~16 mm either side of a rivet row
        q = ndimage.gaussian_filter(np.asarray(self.row, np.float32) / 255.0, 0.013 * PPM)
        self.Q = np.clip(q / (2.0 / (0.013 * PPM * math.sqrt(2 * math.pi))), 0, 1.4)
        self.Tn = ndimage.gaussian_filter((np.asarray(self.tone, np.float32) - 128.0) / 500.0, 0.8)
        self.Wk = ndimage.gaussian_filter(np.asarray(self.walk, np.float32) / 255.0, 0.8)
        del self.panel, self.rivet, self.decal, self.wear, self.row, self.tone, self.walk, self.emit
        del self.dp, self.dr, self.dd, self.dw, self.de, self.dl, self.dt, self.dk
        self.St = self.make_streaks() if self.kind in 'RL' else None
        self.Af = self.make_aft()

    def make_streaks(self, L=0.24):
        """Grime washed down from seams / fasteners: sources smeared downward with exponential decay, thin columns."""
        src = np.clip((1 - self.P) * 0.45 + self.Rv * 0.8, 0, 1)
        rng = np.random.default_rng(5 if self.kind == 'R' else 6)
        H, W = src.shape
        r = rng.random(W).astype(np.float32)
        col = np.where(r > 0.86, rng.uniform(0.3, 1.0, W).astype(np.float32), 0.0)     # ~14 % of columns streak
        col = ndimage.gaussian_filter1d(col, 1.7) * 2.4
        lowf = ndimage.gaussian_filter1d(rng.random(W).astype(np.float32), 60)
        col *= np.clip((lowf - lowf.min()) / (np.ptp(lowf) + 1e-6) * 1.6, 0.2, 1.0)
        col = np.clip(col, 0, 1)
        decay = math.exp(-1.0 / (L * PPM))
        out = np.zeros_like(src)
        acc = np.zeros(W, np.float32)
        for r in range(H):                  # row 0 = top (high z): streaks run toward larger rows (down)
            acc = np.maximum(src[r] * col, acc * decay)
            out[r] = acc
        return ndimage.gaussian_filter(out, (2.0, 0.6))

    def make_aft(self, L=0.16):
        """Dirt dragged aft from seams and fasteners by the slipstream and the rotor wash."""
        src = np.clip((1 - self.P) * 0.55 + self.Rv * 0.75, 0, 1)
        along_rows = self.kind in 'TB'                         # top / bottom sheets: aft = down the image (y falls)
        if not along_rows:
            src = src.T                                        # work on (y axis, other axis)
            if self.kind == 'R':
                src = src[::-1]                                # R sheet: aft = toward smaller columns
        n = src.shape[1]
        rng = np.random.default_rng(15)
        thin = ndimage.gaussian_filter1d(rng.random(n).astype(np.float32), 1.6)
        thin = np.clip((thin - thin.mean()) / (thin.std() + 1e-6) * 0.45 + 0.42, 0, 1)
        decay = math.exp(-1.0 / (L * PPM))
        out = np.zeros_like(src)
        acc = np.zeros(n, np.float32)
        for r in range(src.shape[0]):
            acc = np.maximum(src[r] * thin, acc * decay)
            out[r] = acc
        out = ndimage.gaussian_filter(out, (0.6, 1.2))
        if not along_rows:
            if self.kind == 'R':
                out = out[::-1]
            out = out.T
        return out

    def coords(self, a, b):
        """metres -> (row, col) float pixel coords of the downsampled sheet."""
        if self.kind == 'R':
            c, r = (a - Y0) * PPM, (Z1 - b) * PPM
        elif self.kind == 'L':
            c, r = (Y1 - a) * PPM, (Z1 - b) * PPM
        elif self.kind == 'T':
            c, r = (a - X0) * PPM, (Y1 - b) * PPM
        else:
            c, r = (X1 - a) * PPM, (Y1 - b) * PPM
        return np.stack([r - 0.5, c - 0.5])

    def sample(self, arr, a, b, cval=0.0):
        co = self.coords(a, b)
        if arr.ndim == 2:
            return ndimage.map_coordinates(arr, co, order=1, mode='constant', cval=cval)
        return np.stack([ndimage.map_coordinates(arr[..., k], co, order=1, mode='constant', cval=cval) for k in range(arr.shape[2])], -1)


# ------------------------------------------------------------------------------------------------------------ layout
# Boom markings. The defaults are fictional: an FY26 serial outside the block the Army numbers its UH-60Ms in, and no
# service title (a service's name is its registered trademark). A real airframe's serial and service title are a local
# opt-in kept outside git: markings.json["uh60"] = {"serial": ..., "service_title": ...} in the brand directory
# (blender/common/brand.py).
MARKINGS = brand.markings('uh60', {'serial': '26-01026', 'service_title': ''})
SERIAL = MARKINGS['serial']
BLACK = (22, 23, 21, 236)
LOWVIS = (128, 128, 118, 225)      # UH-60M low-visibility markings: light grey on the dark green
STENCIL = (24, 25, 23, 215)
FORM = (70, 72, 60, 255)           # formation-light strips by day: a dull panel, hardly lighter than the paint (they glow at night)
GASKET = (40, 41, 39, 240)         # window seals: black rubber, a little greyed by the sun
RUBBER = (30, 31, 29, 240)
SEALANT = (58, 60, 54, 190)        # edge of the chin windows: hardly darker than the skin

# belly / crown lines of the tail cone (y, z): the stringer rows fan out between them
CONE_Y = np.array([-9.6, -8.8, -7.5, -6.2, -5.0, -4.1, -3.3])
CONE_B = np.array([0.90, 0.86, 0.78, 0.69, 0.56, 0.50, 0.46])
CONE_T = np.array([1.40, 1.44, 1.555, 1.725, 1.875, 1.985, 2.13])
CABIN_FRAMES = (-1.35, -1.78, -2.17, -2.55, -2.92, -3.28)
CONE_FRAMES = tuple(-3.28 - 0.52 * k for k in range(1, 12))
STRINGERS = (0.10, 0.22, 0.34, 0.46, 0.58, 0.70, 0.82, 0.93)


def cone_z(y, f):
    b, t = np.interp(y, CONE_Y, CONE_B), np.interp(y, CONE_Y, CONE_T)
    return b + (t - b) * f


def scatter_patches(S, rng, n, a0, a1, b0, b1, size=(0.10, 0.42)):
    """Touch-up paint: mostly darker (fresh, not faded yet), a few lighter ones."""
    for _ in range(n):
        w, h = rng.uniform(*size), rng.uniform(size[0] * 0.7, size[1] * 0.7)
        v = -rng.uniform(0.03, 0.07) if rng.random() < 0.72 else rng.uniform(0.02, 0.045)      # (stronger ones read as square stains)
        S.patch(rng.uniform(a0, a1), rng.uniform(b0, b1), w, h, v, rng.normal(0, 2.5))


def fuse_side_layout(S, side):
    """Panel seams, rivets and stencils on a side sheet. side = +1 right, -1 left."""
    rng = np.random.default_rng(40 + side)
    tone = lambda s=0.045: float(np.clip(rng.normal(0, s), -0.09, 0.09))
    # --- paint tone, skin panel by skin panel (each was sprayed, faded and touched up on its own)
    ys = (4.8, 4.33, 3.63, 2.50, 1.30, -0.99) + CABIN_FRAMES
    zs = (0.3, 0.63, 0.95, 1.25, 1.62, 2.02, 2.4)
    for y0, y1 in zip(ys[:-1], ys[1:]):
        for z0, z1 in zip(zs[:-1], zs[1:]):
            S.panel_tone(y0, z0, y1, z1, tone())
    fr = (-3.28,) + CONE_FRAMES
    for y0, y1 in zip(fr[:-1:2], list(fr[2::2]) + [fr[-1]]):
        for f0, f1 in ((-0.2, 0.34), (0.34, 0.70), (0.70, 1.3)):
            S.panel_tone(y0, float(cone_z((y0 + y1) / 2, f0)), y1, float(cone_z((y0 + y1) / 2, f1)), tone())
    S.panel_tone(0.86, 0.58, -0.90, 1.985, 0.03 if side > 0 else -0.035, r=0.05)          # the cabin doors come off for painting
    S.panel_tone(0.42, 2.09, 0.02, 2.80, tone(0.05))                                      # engine: intake section, cowl door, exhaust
    S.panel_tone(0.02, 2.09, -1.40, 2.80, tone(0.05))
    S.panel_tone(-1.43, 2.09, -3.30, 2.80, -0.05)
    for z0, z1 in ((1.45, 1.86), (1.86, 2.35), (2.35, 2.9), (2.9, 3.9)):                  # pylon skins
        S.panel_tone(-7.9, z0, -11.0, z1, tone(0.04))
    S.panel_tone(2.96, 0.44, 1.90, 0.82, tone(0.05))                                       # drag-beam fairing
    scatter_patches(S, rng, 14, -3.1, 4.0, 0.55, 2.0)
    scatter_patches(S, rng, 14, -8.6, -3.3, 0.8, 1.7)
    scatter_patches(S, rng, 6, -10.2, -8.6, 1.6, 3.2, (0.08, 0.3))
    scatter_patches(S, rng, 5, -2.4, 0.8, 2.15, 2.7, (0.08, 0.3))
    # paint renewed around the windows and along the door edge
    for poly in (OL.GUNNER_WIN, OL.GUNNER_WIN_B, OL.CHIN_WIN):
        S.dt.polygon([S.half(*q) for q in OL.grow(poly, 0.06)], fill=int(128 - 500 * 0.05))

    # --- circumferential frames (rivet rows) and skin joints (seams)
    frames = [(4.33, 0.60, 1.36, 'seam'), (3.63, 0.55, 1.42, 'rivet'), (2.50, 0.50, 2.03, 'rivet'), (2.28, 0.48, 2.03, 'rivet'),
              (2.06, 0.47, 2.03, 'seam'), (1.65, 0.47, 1.17, 'rivet'), (1.30, 0.47, 1.98, 'seam'), (-0.99, 0.40, 2.05, 'seam'), (-1.35, 0.42, 2.05, 'rivet'), (-1.78, 0.40, 2.10, 'rivet'),
              (-2.17, 0.42, 2.10, 'rivet'), (-2.55, 0.44, 2.10, 'seam'), (-2.92, 0.46, 2.10, 'rivet'), (-3.28, 0.48, 2.05, 'seam')]
    for y, z0, z1, kind in frames:
        if kind == 'seam':
            S.seam([(y, z0), (y, z1)])
            S.rivets([(y + 0.022, z0), (y + 0.022, z1)])
            S.rivets([(y - 0.022, z0), (y - 0.022, z1)], quilt=False)
        else:
            S.rivets([(y, z0), (y, z1)])
    for k, y in enumerate(CONE_FRAMES):
        S.rivets([(y, float(cone_z(y, 0.0))), (y, float(cone_z(y, 1.0)))], pitch=0.045)
        if k in (3, 7):
            S.seam([(y - 0.024, float(cone_z(y, 0.0))), (y - 0.024, float(cone_z(y, 1.0)))])
            S.rivets([(y - 0.048, float(cone_z(y, 0.0))), (y - 0.048, float(cone_z(y, 1.0)))], pitch=0.045, quilt=False)
    # --- longitudinal seams / stringers
    S.seam([(3.65, 0.63), (-3.28, 0.63)])          # lower longeron / floor line
    S.rivets([(3.65, 0.60), (-3.28, 0.60)])
    S.rivets([(3.65, 0.52), (-3.28, 0.48)])
    S.seam([(2.50, 2.02), (-3.28, 2.02)])          # upper longeron
    S.rivets([(2.50, 2.05), (-3.28, 2.05)])
    for z in (0.79, 0.95, 1.11, 1.27, 1.43, 1.59, 1.75, 1.90):
        S.rivets([(-1.03, z), (-3.28, z)], pitch=0.045)
        S.rivets([(2.50, z), (2.08 if z > 1.0 else 1.32, z)], pitch=0.045)
    S.rivets([(1.27, 1.80), (1.27, 1.20), (0.89, 1.20), (0.89, 1.80)], pitch=0.045, quilt=False)          # stores column
    S.rivets([(1.24, 1.50), (0.92, 1.50)], pitch=0.045, quilt=False)
    for f in STRINGERS:                                            # tail-cone stringers
        yy = np.linspace(-3.28, -9.0, 24)
        S.rivets([(float(y), float(cone_z(y, f))) for y in yy], pitch=0.045)
    for f in (0.28, 0.76):
        S.seam([(float(y), float(cone_z(y, f))) for y in np.linspace(-3.28, -9.0, 24)])
    # --- nose: chin window frame, avionics door (it covers the top and the front of the nose), drag-beam fairing
    S.rivet_ring(OL.CHIN_WIN, 0.026, 0.045)
    S.seam([(4.33, 0.86), (4.74, 0.86)])
    S.rivets([(4.36, 0.89), (4.72, 0.89)], pitch=0.05, quilt=False)
    S.outline_box(3.10, 0.66, 3.22, 0.74, STENCIL, w=0.006)
    S.rivets([(2.88, 0.50), (2.02, 0.50)], pitch=0.05, quilt=False)
    S.rivets([(2.50, 0.775), (2.02, 0.632)], pitch=0.05, quilt=False)
    S.seam([(2.56, 0.47), (2.56, 0.80)])
    # --- crew door frame (the door edge is geometry; add doubler rivets around it)
    S.rivet_ring(OL.CREW_DOOR, 0.032, 0.045)
    S.rivet_ring(OL.CREW_WIN, 0.034, 0.05)
    S.text(3.05, 0.975, 'EMERGENCY  EXIT', 0.022, F_STENCIL, STENCIL)
    S.text(2.75, 1.19, 'PUSH', 0.02, F_STENCIL, STENCIL)
    S.box(2.70, 1.12, 2.80, 1.15, (30, 30, 28, 200))
    # --- gunner window frame
    for poly in (OL.GUNNER_WIN, OL.GUNNER_WIN_B):
        S.rivet_ring(poly, 0.030, 0.045)
    S.rivets([(2.03, 1.165), (1.30, 1.165)], pitch=0.045, quilt=False)
    S.rivets([(2.66, 2.055), (1.72, 2.055)], pitch=0.045, quilt=False)                     # gutter
    # cabin door: handle recess + stencils (the door itself is a separate object, same atlas)
    S.box(0.62, 1.05, 0.78, 1.10, (26, 26, 24, 230), r=0.01)
    S.text(0.70, 1.00, 'PULL TO OPEN', 0.018, F_STENCIL, STENCIL)
    S.text(0.25, 0.72, 'DO NOT STEP', 0.02, F_STENCIL, STENCIL)
    S.rect_seam(-0.875, 0.605, 0.835, 1.960, r=0.04, w=0.004)
    S.rivets([(0.82, 1.938), (-0.86, 1.938)], pitch=0.05)
    S.rivets([(0.82, 0.630), (-0.86, 0.630)], pitch=0.05)
    S.rivets([(0.815, 1.92), (0.815, 0.65)], pitch=0.05)
    S.rivets([(-0.855, 1.92), (-0.855, 0.65)], pitch=0.05)
    S.rivets([(0.80, 1.165), (-0.84, 1.165)], pitch=0.05)
    S.rivets([(0.80, 0.90), (-0.84, 0.90)], pitch=0.05)
    S.rivets([(0.0, 1.92), (0.0, 0.65)], pitch=0.05)
    # --- window seals (thin weathered rubber) + black exit corner brackets around the cabin-door and gunner windows
    for poly in (OL.CREW_WIN, OL.GUNNER_WIN, OL.GUNNER_WIN_B, OL.CABIN_WIN_A, OL.CABIN_WIN_B, OL.CHIN_WIN):
        S.ring(poly, GASKET if poly is not OL.CHIN_WIN else SEALANT, 0.0, 0.011 if poly is not OL.CHIN_WIN else 0.005)
    for poly in (OL.CABIN_WIN_A, OL.CABIN_WIN_B, OL.GUNNER_WIN, OL.GUNNER_WIN_B):
        q = np.asarray(poly)
        y0, y1, z0, z1 = q[:, 0].min(), q[:, 0].max(), q[:, 1].min(), q[:, 1].max()
        L, d = 0.055, 0.045
        for (yc, zc, sy, sz) in ((y0 - d, z0 - d, 1, 1), (y1 + d, z0 - d, -1, 1), (y0 - d, z1 + d, 1, -1), (y1 + d, z1 + d, -1, -1)):
            S.box(yc, zc, yc + sy * L, zc + sz * 0.011, STENCIL)
            S.box(yc, zc, yc + sy * 0.011, zc + sz * L, STENCIL)
    # --- rescue marking and CUT HERE marks on the aft cabin
    yc = -1.565
    for sy, sz in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        S.box(yc + sy * 0.17, 1.51 + sz * 0.22, yc + sy * 0.10, 1.51 + sz * 0.208, STENCIL)
        S.box(yc + sy * 0.17, 1.51 + sz * 0.22, yc + sy * 0.158, 1.51 + sz * 0.15, STENCIL)
    S.text(yc, 1.80, 'RESCUE', 0.03, F_STENCIL, STENCIL)
    S.text(yc, 1.22, 'CUT HERE IN EMERGENCY', 0.015, F_STENCIL, STENCIL)
    # --- aft fuselage access panels
    if side > 0:
        S.rect_seam(-1.95, 0.95, -2.95, 1.75, r=0.04)
        S.rect_rivets(-1.95, 0.95, -2.95, 1.75)
        S.text(-2.45, 1.35, 'AVIONICS COMPT', 0.02, F_STENCIL, STENCIL)
        S.rect_seam(-3.55, 1.05, -4.25, 1.45, r=0.03)
        S.rect_rivets(-3.55, 1.05, -4.25, 1.45)
    else:
        # fuel: gravity filler + pressure refuel panel (left side)
        S.rect_seam(-2.10, 1.00, -2.75, 1.45, r=0.03)
        S.rect_rivets(-2.10, 1.00, -2.75, 1.45)
        S.text(-2.42, 1.53, 'JP-8', 0.035, F_STENCIL, STENCIL)
        S.text(-2.42, 0.92, 'PRESSURE REFUEL', 0.018, F_STENCIL, STENCIL)
        S.outline_box(-2.95, 1.30, -3.13, 1.48, STENCIL, w=0.006, r=0.09)
        S.text(-3.04, 1.55, 'FUEL', 0.022, F_STENCIL, STENCIL)
        S.rect_seam(-3.55, 1.05, -4.25, 1.45, r=0.03)
        S.rect_rivets(-3.55, 1.05, -4.25, 1.45)
    # --- service title along the tail boom (UH-60M; local opt-in only, MARKINGS)
    if LIV:
        LIV.marks(S, side, sys.modules[__name__])
    elif MARKINGS['service_title']:
        S.text(-3.95, 1.50, MARKINGS['service_title'], 0.14, F_NARROW, BLACK)
    # tail cone: NO STEP / handhold / static port
    S.text(-7.0, 1.72, 'NO STEP', 0.03, F_STENCIL, STENCIL)
    S.outline_box(-3.62, 1.72, -3.70, 1.80, STENCIL, w=0.004, r=0.04)
    # small data stencils (unreadable from outside a few metres, as on the aircraft)
    for y, z in ((2.18, 0.86), (1.60, 1.36), (-1.12, 0.74), (-2.32, 0.72), (-3.05, 1.12), (-5.7, 0.98), (-8.2, 1.12)):
        for k in range(3):
            w = rng.uniform(0.07, 0.13)
            S.box(y - w / 2, z - k * 0.016, y + w / 2, z - k * 0.016 - 0.007, (26, 27, 25, 150))
    # --- engine / doghouse side (cowlings)
    S.seam([(0.02, 2.24), (-1.40, 2.24)])
    S.seam([(0.02, 2.09), (0.02, 2.74)], w=0.0045)
    S.rivets([(-0.03, 2.275), (-1.36, 2.275)], pitch=0.05)
    for y in (0.35, 0.045, -0.008, -0.48, -0.94, -1.375):
        S.rivets([(y, 2.10), (y, 2.72)], pitch=0.05, quilt=y in (-0.48, -0.94))
    S.rivets([(-1.47, 2.12), (-1.47, 2.70)], pitch=0.045)
    S.rivets([(-1.95, 2.16), (-1.95, 2.52)], pitch=0.045)
    # transmission fairing
    S.rivets([(2.45, 2.13), (0.46, 2.13)], pitch=0.05)
    S.rivets([(2.20, 2.40), (1.05, 2.40)], pitch=0.05)
    S.seam([(1.30, 2.10), (1.30, 2.66)])
    S.rivets([(1.325, 2.10), (1.325, 2.66)], pitch=0.05)
    S.rivets([(1.90, 2.10), (1.90, 2.56)], pitch=0.05)
    S.text(0.74, 2.47, 'NO STEP', 0.034, F_STENCIL, LOWVIS)
    for y in (-0.22, -0.72, -1.12):                                     # cowl latches
        S.box(y - 0.035, 2.155, y + 0.035, 2.185, (30, 31, 29, 210), r=0.006)
        S.rect_seam(y - 0.04, 2.15, y + 0.04, 2.19, r=0.006, w=0.0025)
    S.text(-0.45, 2.60, 'NO STEP', 0.025, F_STENCIL, STENCIL)
    S.text(-0.72, 2.45, 'ENG NO. %d' % (2 if side > 0 else 1), 0.03, F_STENCIL, STENCIL)
    # transmission / aft doghouse panels
    S.rivets([(-3.22, 2.02), (-3.22, 2.40)], pitch=0.045)
    S.rivets([(-3.80, 1.98), (-3.80, 2.25)], pitch=0.045)
    S.rivets([(-2.70, 2.10), (-4.40, 1.96)], pitch=0.045)
    S.rect_seam(-3.30, 2.06, -3.72, 2.28, r=0.02)
    # --- formation lights (strips): nose, doghouse, tail cone, pylon
    for (yc, zc, L, ang) in ((2.77, 0.640, 0.140, 90), (1.62, 2.27, 0.34, 0), (-6.35, 1.50, 0.34, -5), (-9.05, 2.88, 0.30, 45)):
        dx, dz = 0.5 * L * math.cos(math.radians(ang)), 0.5 * L * math.sin(math.radians(ang))
        for w, k, fill in ((0.029, 1.05, (40, 41, 37, 255)), (0.022, 1.0, FORM)):       # rubber edge, then the lamp
            nx, nz = -math.sin(math.radians(ang)) * w, math.cos(math.radians(ang)) * w
            ex, ez = dx * k, dz * k
            S.poly([(yc - ex - nx, zc - ez - nz), (yc + ex - nx, zc + ez - nz), (yc + ex + nx, zc + ez + nz), (yc - ex + nx, zc - ez + nz)], fill)
    # --- tail pylon: fold hinge, spar rivets, gearbox cover, serial, warning
    le = lambda z: -7.97 - (z - 1.60) * 0.994
    te = lambda z: float(np.interp(z, (1.3, 1.9, 2.3, 2.62, 3.0, 3.3), (-9.56, -9.69, -9.81, -10.09, -10.42, -10.66)))
    S.seam([(-8.20, 1.80), (-9.66, 1.80)], w=0.0045)       # fold line
    S.rivets([(-8.17, 1.76), (-9.64, 1.76)])
    S.rivets([(-8.23, 1.84), (-9.66, 1.84)])
    S.seam([(le(1.45) - 0.30, 1.45), (le(3.55) - 0.30, 3.55)])                                  # front spar
    for f0 in (0.325, 0.66):
        S.rivets([(le(1.45) - f0, 1.45), (le(3.45) - f0, 3.45)])
    S.rivets([(te(z) + 0.10, z) for z in (1.50, 1.90, 2.30, 2.62, 3.00, 3.30)])
    for z in (1.55, 2.26, 2.48, 2.72, 2.98, 3.22, 3.42):   # pylon ribs
        S.rivets([(le(z) - 0.33, z), (te(z) + 0.10, z)], pitch=0.045)
    if not LIV:
        S.text(-9.03, 2.06, SERIAL.split('-')[1], 0.19, F_NARROW, LOWVIS, rot=0)
        S.text(-9.30, 2.60, SERIAL, 0.045, F_NARROW, LOWVIS)
        S.text(-9.00, 1.68, 'DANGER', 0.06, F_STENCIL, LOWVIS)
        S.text(-9.00, 1.58, 'KEEP CLEAR OF ROTOR', 0.030, F_STENCIL, LOWVIS)
    # tie-down / jack symbols
    for (yc, zc) in ((2.1, 0.55), (-1.6, 0.52), (-6.0, 0.78)):
        S.poly([(yc - 0.04, zc - 0.03), (yc + 0.04, zc - 0.03), (yc, zc + 0.04)], (24, 24, 22, 200))
    # --- wear masks: door sills, steps, handholds, doghouse access
    S.wear_blob(-0.95, 0.52, 0.92, 0.70)
    S.wear_blob(2.5, 0.84, 3.62, 1.02)
    S.wear_blob(0.60, 0.95, 0.80, 1.18)
    S.wear_blob(-2.4, 1.9, -2.0, 2.3)
    S.wear_blob(2.7, 1.1, 2.85, 1.25)
    S.wear_blob(-0.90, 1.92, 0.86, 2.02, 150)                # under the door rail
    S.wear_blob(0.33, 2.06, 0.46, 2.76, 150)                 # inlet lip


def top_layout(S):
    rng = np.random.default_rng(77)
    tone = lambda s=0.045: float(np.clip(rng.normal(0, s), -0.09, 0.09))
    for y0, y1 in ((4.75, 4.02), (4.02, 3.40), (3.40, 2.6), (2.6, 1.35), (1.35, 0.52), (0.52, -0.62), (-0.62, -1.40), (-1.40, -2.25), (-2.25, -3.05), (-3.05, -4.6)):
        for x0, x1 in ((-1.4, -0.36), (-0.36, 0.36), (0.36, 1.4)):
            S.panel_tone(x0, y0, x1, y1, tone())
    for sgn in (-1, 1):
        S.panel_tone(sgn * 0.02, -8.7, sgn * 1.2, -10.1, tone())
        S.panel_tone(sgn * 1.2, -8.7, sgn * 2.3, -10.1, tone())
    scatter_patches(S, rng, 10, -1.0, 1.0, -3.4, 2.6)
    scatter_patches(S, rng, 8, -2.1, 2.1, -9.9, -8.9, (0.08, 0.3))
    # doghouse cowling seams (x, y)
    for x in (-0.36, 0.36):
        S.seam([(x, 2.35), (x, -2.2)])
        S.rivets([(x + 0.02, 2.30), (x + 0.02, -2.15)], pitch=0.05)
        S.rivets([(x - 0.02, 2.30), (x - 0.02, -2.15)], pitch=0.05, quilt=False)
    for y in (1.35, 0.52, -0.62, -1.40, -2.25, -3.05):
        S.seam([(-0.62, y), (0.62, y)])
        S.rivets([(-0.62, y - 0.024), (0.62, y - 0.024)], pitch=0.05)
        S.rivets([(-0.62, y + 0.024), (0.62, y + 0.024)], pitch=0.05, quilt=False)
    S.rect_seam(-0.30, -2.35, 0.30, -2.95, r=0.04)               # oil cooler exhaust grille
    S.rect_rivets(-0.34, -2.31, 0.34, -2.99, inset=0.012)
    S.box(-0.27, -2.38, 0.27, -2.92, (14, 15, 14, 235), r=0.03)
    for k in range(9):
        yy = -2.42 - k * 0.055
        S.box(-0.25, yy, 0.25, yy - 0.012, (52, 53, 48, 255))
    # non-skid walkways on the cowlings
    for x0 in (-0.95, 0.55):
        S.walkway(x0, 0.0, x0 + 0.40, -1.34)
    S.text(0.0, 1.70, 'NO STEP', 0.03, F_STENCIL, STENCIL)
    S.text(0.0, -3.35, 'NO STEP', 0.03, F_STENCIL, STENCIL)
    # cockpit roof: panel + pitot
    S.rivets([(-0.24, 3.10), (-0.24, 2.62)], pitch=0.045)
    S.rivets([(0.24, 3.10), (0.24, 2.62)], pitch=0.045)
    for m in (1, -1):
        q = [(m * a, b) for a, b in OL.BROW_WIN]
        S.ring(q if m > 0 else q[::-1], GASKET, 0.0, 0.009)
        S.rivet_ring(q if m > 0 else q[::-1], 0.026, 0.045)
        q = [(m * a, OL.windscreen_y(a, b)) for a, b in OL.WS_PANE]
        S.ring(q if m < 0 else q[::-1], RUBBER, 0.0, 0.009)
        S.rivet_ring(q if m < 0 else q[::-1], 0.020, 0.05, r=0.0042)
    q = [(a, OL.windscreen_y(a, b)) for a, b in OL.WS_CENTER][::-1]
    S.ring(q, RUBBER, 0.0, 0.009)
    S.rivet_ring(q, 0.018, 0.05, r=0.0042)
    # nose: hinge line and sides of the avionics door
    S.seam([(-0.56, 4.02), (0.56, 4.02)], w=0.004)
    S.seam([(-0.56, 4.02), (-0.56, 4.55)])
    S.seam([(0.56, 4.02), (0.56, 4.55)])
    S.rivets([(-0.54, 4.045), (0.54, 4.045)], pitch=0.045, quilt=False)
    S.rivets([(-0.54, 3.995), (0.54, 3.995)], pitch=0.045)
    for m in (-1, 1):
        S.rivets([(m * 0.535, 4.05), (m * 0.535, 4.52)], pitch=0.05, quilt=False)
        S.rivets([(m * 0.585, 3.70), (m * 0.585, 4.50)], pitch=0.045)
    # cabin roof rivet rows (outside the doghouse)
    for x in (-0.95, 0.95):
        S.rivets([(x, 2.4), (x, -3.2)], pitch=0.05)
    for y in (2.0, 1.47, 0.95, 0.4, -0.2, -0.93, -1.78, -2.55, -3.28):
        for sgn in (-1, 1):
            S.rivets([(sgn * 0.72, y), (sgn * 1.15, y)], pitch=0.05)
    # tail cone top: drive shaft cover seams + rivets, NO STEP
    for x in (-0.19, 0.19):
        S.seam([(x, -3.9), (x, -7.6)])
        S.rivets([(x * 1.2, -3.9), (x * 1.2, -7.6)], pitch=0.045)
    y = -3.9
    while y > -7.6:
        S.seam([(-0.19, y), (0.19, y)])
        S.rivets([(-0.17, y - 0.022), (0.17, y - 0.022)], pitch=0.05, quilt=False)
        S.rivets([(-0.17, y + 0.022), (0.17, y + 0.022)], pitch=0.05, quilt=False)
        y -= 0.62
    for y in CONE_FRAMES:
        for sgn in (-1, 1):
            S.rivets([(sgn * 0.24, y), (sgn * 0.6, y)], pitch=0.045)
    for yc in (-4.8, -6.4):
        S.text(0.33, yc, 'NO STEP', 0.03, F_STENCIL, STENCIL, rot=90)
        S.text(-0.33, yc, 'NO STEP', 0.03, F_STENCIL, STENCIL, rot=-90)
    # stabilator: spar and rib rivet lines + NO STEP
    for sgn in (-1, 1):
        for yy in (-9.02, -9.12, -9.42, -9.72):
            S.rivets([(sgn * 0.25, yy), (sgn * 2.12, yy)], pitch=0.05)
        for xx in (0.45, 0.82, 1.6, 1.95):
            S.rivets([(sgn * xx, -8.95), (sgn * xx, -9.88)], pitch=0.05)
        S.seam([(sgn * 1.2, -8.82), (sgn * 1.2, -9.95)])
        S.rivets([(sgn * 1.178, -8.9), (sgn * 1.178, -9.9)], pitch=0.05)
        S.rivets([(sgn * 1.222, -8.9), (sgn * 1.222, -9.9)], pitch=0.05, quilt=False)
        S.text(sgn * 1.0, -9.57, 'NO STEP', 0.035, F_STENCIL, STENCIL)
    # formation strip on the cabin roof edges
    for sgn in (-1, 1):
        S.box(sgn * 1.0 - 0.02, 0.2, sgn * 1.0 + 0.02, -0.15, FORM)
    # wear on the walkways next to the mast
    S.wear_blob(-0.7, 1.2, -0.2, -0.9, 200)
    S.wear_blob(0.2, 1.2, 0.7, -0.9, 200)


def bottom_layout(S):
    rng = np.random.default_rng(78)
    tone = lambda s=0.05: float(np.clip(rng.normal(0, s), -0.09, 0.09))
    ys = (4.28, 3.63, 2.47, 1.47, 0.45, -0.93, -1.78, -2.55, -3.28)
    for y0, y1 in zip(ys[:-1], ys[1:]):
        for x0, x1 in ((-1.3, -0.55), (-0.55, 0.55), (0.55, 1.3)):
            S.panel_tone(x0, y0, x1, y1, tone())
    scatter_patches(S, rng, 14, -1.0, 1.0, -3.2, 3.6)
    # belly frames continue + panels
    for y in ys:
        S.seam([(-1.1, y), (1.1, y)])
        S.rivets([(-1.1, y - 0.022), (1.1, y - 0.022)], pitch=0.045)
    for y in (3.05, 1.97, 0.95, -0.25, -1.35, -2.17, -2.92):
        S.rivets([(-1.1, y), (1.1, y)], pitch=0.045)
    for x in (-0.55, 0.55):
        S.seam([(x, 3.6), (x, -3.2)])
        S.rivets([(x + 0.02, 3.6), (x + 0.02, -3.2)], pitch=0.05)
    for x in (-0.9, -0.28, 0.28, 0.9):
        S.rivets([(x, 3.6), (x, -3.2)], pitch=0.05)
    # cargo hook door
    S.rect_seam(-0.35, 0.45, 0.35, -0.55, r=0.05)
    S.rect_rivets(-0.35, 0.45, 0.35, -0.55)
    S.text(0, -0.70, 'CARGO HOOK', 0.03, F_STENCIL, STENCIL)
    # fuel sump drains / belly panels aft
    S.rect_seam(-0.45, -1.9, 0.45, -3.1, r=0.04)
    S.rect_rivets(-0.45, -1.9, 0.45, -3.1)
    S.text(0, -2.5, 'FUEL DRAIN', 0.03, F_STENCIL, STENCIL)
    # tail cone underside
    for y in CONE_FRAMES:
        S.rivets([(-0.45, y), (0.45, y)], pitch=0.045)
    S.seam([(0, -3.3), (0, -8.9)])
    for x in (-0.12, 0.12):
        S.rivets([(x, -3.3), (x, -8.9)], pitch=0.05)
    # stabilator underside
    for sgn in (-1, 1):
        for yy in (-9.02, -9.12, -9.42, -9.72):
            S.rivets([(sgn * 0.25, yy), (sgn * 2.12, yy)], pitch=0.05)
        for xx in (0.45, 0.82, 1.2, 1.6, 1.95):
            S.rivets([(sgn * xx, -8.95), (sgn * xx, -9.88)], pitch=0.05)
    S.wear_blob(-0.8, 3.2, 0.8, 1.6, 120)


# ------------------------------------------------------------------------------------------------------------ noise
BB_LO = np.array([X0, Y0, Z0], np.float32)


def noise_grid(cell, seed, sigma=1.0):
    dims = (np.array([X1 - X0, Y1 - Y0, Z1 - Z0]) / np.array(cell)).astype(int) + 3
    g = np.random.default_rng(seed).standard_normal(tuple(dims)).astype(np.float32)
    g = ndimage.gaussian_filter(g, sigma, mode='wrap')
    g /= g.std() + 1e-6
    return g, np.array(cell, np.float32)


def noise_at(grid, P):
    g, cell = grid
    co = ((P - BB_LO) / cell).T
    return ndimage.map_coordinates(g, co, order=3, mode='nearest', prefilter=False)


def fbm(P, cells, seed, weights=None):
    out = np.zeros(len(P), np.float32)
    weights = weights or [1.0 / (i + 1) for i in range(len(cells))]
    for i, c in enumerate(cells):
        out += weights[i] * noise_at(noise_grid(c, seed + i, 1.2), P)
    return out / sum(weights)


def srgb_to_lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------------------ main
def rgb(r, g, b):
    return srgb_to_lin(np.array([r, g, b]) / 255.0)


# lustreless "helo drab" as UH-60Ms show it in daylight (photographs with a white reference in the picture), kept a little
# cooler than in the photographs: the game's sun is warm and its tone curve deepens the hue of dark paint
DRAB_SRGB = (65, 69, 61)           # = ARMY_GREEN in mats.py (the hardware wears the same paint)
DRAB = rgb(*DRAB_SRGB)
FADED = rgb(78, 81, 74)            # upper surfaces, years of sun
DUST = rgb(93, 89, 79)
EROSION = rgb(33, 35, 35)          # polyurethane erosion coat on the pylon's and stabilator's leading edges
WALK = rgb(44, 46, 44)
RELIEF = 2.0                       # normal strength of the height field (heights in texels)


def write_livery(base):
    """hull_base_<livery>.jpg, parts_base_<livery>.jpg (when the parts atlas is baked) next to the standard maps."""
    im = Image.fromarray((np.clip(base[::-1], 0, 1) * 255 + 0.5).astype(np.uint8))
    im.save(os.path.join(OUT, f'hull_base_{LIVERY}.jpg'), quality=92)
    parts = os.path.join(OUT, 'parts_base.jpg')
    if os.path.exists(parts):
        a = np.asarray(Image.open(parts).convert('RGB'), np.float32) / 255
        a = LIV.recolour_parts(a, DRAB_SRGB)
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, f'parts_base_{LIVERY}.jpg'), quality=92)
    brand.write_livery_index(os.path.join(OUT, 'liveries.json'), 'uh60', LIVERY, {**LIV.META, 'url': f'uh60_livery_{LIVERY}.glb'})
    log('livery saved')


def main():
    pos = np.load(os.path.join(CACHE, 'pos.npy'))
    nrm = np.load(os.path.join(CACHE, 'nrm.npy'))
    ao = np.load(os.path.join(CACHE, 'ao.npy'))[..., 0]
    ao = ndimage.median_filter(ao, 5)                  # (the bake's sampling noise would cost megabytes)
    mask = np.load(os.path.join(CACHE, 'mask.npy'))[..., 3] > 0.5
    H, W = mask.shape
    cover = pos[..., 3] > 0.5                          # texels with baked data (incl. margins)
    log('loaded', H, W, 'valid', int(mask.sum()), 'covered', int(cover.sum()))
    idx = np.nonzero(cover)
    P = pos[..., :3][idx].astype(np.float32)
    N = nrm[..., :3][idx].astype(np.float32)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-6
    A = np.clip(ao[idx], 0, 1)
    n = len(P)

    # ---- sheets
    sheets = {k: Sheet(k) for k in 'RLTB'}
    fuse_side_layout(sheets['R'], 1)
    fuse_side_layout(sheets['L'], -1)
    top_layout(sheets['T'])
    bottom_layout(sheets['B'])
    for s in sheets.values():
        s.finish()
    log('sheets drawn')
    # debug previews of the sheets
    for k, s in sheets.items() if not LIV else ():
        im = (np.clip(s.P * (1 - s.Rv * 0.6) * (1 + s.Tn), 0, 1) * 220).astype(np.uint8)
        Image.fromarray(im).resize((s.W // 3, s.H // 3)).save(os.path.join(OUT, f'dbg_sheet_{k}.png'))

    # ---- triplanar weights
    k = 6.0
    wR = np.clip(N[:, 0], 0, 1) ** k
    wL = np.clip(-N[:, 0], 0, 1) ** k
    wT = np.clip(N[:, 2], 0, 1) ** k
    wB = np.clip(-N[:, 2], 0, 1) ** k
    ws = wR + wL + wT + wB + 1e-6
    wR, wL, wT, wB = wR / ws, wL / ws, wT / ws, wB / ws
    # front/aft facing surfaces (|N.y| large) get the blend of whatever projections are left: fine.

    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    layers = {key: np.zeros(n, np.float32) for key in ('panel', 'rivet', 'quilt', 'tone', 'walk', 'wear', 'down', 'aft', 'emit')}
    decal = np.zeros((n, 4), np.float32)
    for key, w, a, b in (('R', wR, y, z), ('L', wL, y, z), ('T', wT, x, y), ('B', wB, x, y)):
        s = sheets[key]
        sel = w > 0.02
        if not sel.any():
            continue
        ws_, a_, b_ = w[sel], a[sel], b[sel]
        for name, arr in (('panel', 1 - s.P), ('rivet', s.Rv), ('quilt', s.Q), ('tone', s.Tn), ('walk', s.Wk), ('wear', s.Wr),
                          ('down', s.St), ('aft', s.Af), ('emit', s.Em)):
            if arr is not None:
                layers[name][sel] += ws_ * s.sample(arr, a_, b_)
        decal[sel] += ws_[:, None] * s.sample(s.D, a_, b_)
    sheets.clear()
    seam, rivet = np.clip(layers['panel'], 0, 1), np.clip(layers['rivet'], 0, 1)
    # surface marks only where the projection is fairly perpendicular (no smeared text or rivets on curved edges)
    dproj = np.maximum.reduce([np.abs(N[:, 0]), np.abs(N[:, 2])])
    flat = smoothstep(0.50, 0.72, dproj)
    rivet *= flat
    layers['quilt'] *= flat
    decal[:, 3] *= smoothstep(0.55, 0.8, dproj)
    log('sheets sampled')

    up = smoothstep(0.15, 0.9, N[:, 2])
    side = 1 - np.abs(N[:, 2])
    n_big = fbm(P, [(1.3, 1.3, 1.3), (0.45, 0.45, 0.45)], 21)
    n_mid = fbm(P, [(0.30, 0.30, 0.30), (0.10, 0.10, 0.10)], 11)
    n_fine = noise_at(noise_grid((0.035, 0.035, 0.035), 13), P)

    # ---- paint: base tone, tone of each skin panel, soft mottling
    if LIV:
        col = srgb_to_lin(LIV.paint(P)).astype(np.float32)
        k_grey, k_light = LIV.FADED_K
        faded = (col + (col.mean(1, keepdims=True) - col) * k_grey) * k_light
    else:
        col = np.tile(DRAB, (n, 1)).astype(np.float32)
        faded = FADED
    # erosion coat on the leading edges of the pylon and the stabilator
    y_le = -7.97 - (z - 1.60) * 0.994
    ero = (z > 1.80) * (y < -7.6) * smoothstep(-0.430, -0.422, y - y_le) * smoothstep(1.86, 1.868, z)
    ero = np.maximum(ero, (np.abs(z - 1.47) < 0.14) * (np.abs(x) > 0.34) * (y < -8.6) * smoothstep(-0.125, -0.118, y + 8.80 + 0.09 * np.abs(x) / 2.19))
    ero = ero.astype(np.float32) * (0 if LIV else 1)        # (a livery paints its own leading edges)
    lum = 1.0 + 1.25 * layers['tone'] + 0.026 * n_big + 0.022 * n_mid + 0.014 * n_fine
    col *= lum[:, None]
    col *= 1.0 + 0.018 * np.stack([n_big, 0.2 * n_big, -1.2 * n_big], 1)                     # some panels warmer, some greyer
    # sun-faded upper surfaces: lighter, greyer
    fade = np.clip(up * (0.62 + 0.14 * n_mid) + 0.05 * smoothstep(0.2, 0.9, side) * n_big, 0, 1)
    col += (faded * lum[:, None] - col) * (0.75 * fade)[:, None]
    col += (EROSION * (1 + 0.05 * n_mid + 0.03 * n_fine)[:, None] - col) * ero[:, None]
    walk = np.clip(layers['walk'], 0, 1) * smoothstep(0.6, 0.8, N[:, 2])
    col += (WALK * (1 + 0.10 * n_mid + 0.10 * n_fine)[:, None] - col) * (0.85 * walk)[:, None]

    # ---- jambs of the windows: the black rubber the panes sit in, seen from outside and from the seats
    jamb = np.zeros(n, bool)

    def edge_of(poly, a, b):
        """Points within 5 mm of a closed outline."""
        q = np.asarray(poly, np.float32)
        near = (a > q[:, 0].min() - 0.01) & (a < q[:, 0].max() + 0.01) & (b > q[:, 1].min() - 0.01) & (b < q[:, 1].max() + 0.01)
        i = np.nonzero(near)[0]
        pa, pb = a[i], b[i]
        best = np.full(len(i), 9.0, np.float32)
        for (a0, b0), (a1, b1) in zip(q, np.roll(q, -1, 0)):
            da, db = a1 - a0, b1 - b0
            t = np.clip(((pa - a0) * da + (pb - b0) * db) / max(da * da + db * db, 1e-9), 0, 1)
            best = np.minimum(best, np.hypot(pa - a0 - t * da, pb - b0 - t * db))
        return i[best < 0.005]
    for poly in OL.SIDE_WINDOWS:
        i = edge_of(poly, y, z)
        jamb[i[np.abs(N[i, 0]) < 0.6]] = True
    front = y > OL.windscreen_y(np.abs(x), z) - 0.12
    for poly, sgn in ((OL.WS_CENTER, 1), (OL.WS_PANE, 1), (OL.WS_PANE, -1)):
        i = edge_of(poly, sgn * x, z)
        nx = 0.0 if poly is OL.WS_CENTER else sgn * OL.WS_NX
        d = np.array([nx, OL.WS_NY, OL.WS_NZ]) / math.sqrt(nx * nx + OL.WS_NY ** 2 + OL.WS_NZ ** 2)
        jamb[i[front[i] & (np.abs(N[i] @ d.astype(np.float32)) < 0.6)]] = True
    i = edge_of(OL.BROW_WIN, np.abs(x), y)
    jamb[i[(z[i] > 1.9) & (np.abs(N[i, 2]) < 0.6)]] = True
    col[jamb] = rgb(36, 37, 35)
    log('window jambs', int(jamb.sum()))

    # ---- decals (paint): under the dirt
    da = np.clip(decal[:, 3], 0, 1)
    dc = srgb_to_lin(np.clip(decal[:, :3] / np.maximum(decal[:, 3:4], 1e-4), 0, 1))
    dc *= (1 + 0.6 * layers['tone'] + 0.03 * n_mid)[:, None]
    da_w = da * (1 - 0.16 * smoothstep(0.6, 2.0, n_fine + 0.5 * n_mid))                    # stencils wear thin
    col += (dc - col) * da_w[:, None]

    # ---- dirt: streaks aft of seams and fasteners, washed-down streaks on the sides, dust below
    aft = np.clip(layers['aft'], 0, 1) * (0.55 + 0.35 * np.clip(n_big + 0.4, 0, 1.5))
    down = np.clip(layers['down'], 0, 1) * side
    col *= (1 - 0.20 * aft * (0.7 + 0.5 * up) - 0.17 * down)[:, None]
    grime = smoothstep(0.1, -0.7, N[:, 2]) * (0.45 + 0.25 * n_mid)
    grime += smoothstep(0.98, 0.45, z) * 0.45 * (0.6 + 0.4 * n_mid) * (y > -9)
    grime = np.clip(grime, 0, 1)
    col += (DUST * (0.62 + 0.08 * n_fine)[:, None] - col) * (0.30 * grime)[:, None]
    # exhaust soot: HIRSS exits (outboard, aft) + APU exhaust (left aft doghouse) -> aft upper surfaces
    soot = np.zeros(n, np.float32)
    for sx in (-1, 1):
        ex = np.array([sx * 1.10, -2.75, 2.60], np.float32)
        d = P - ex
        along = -d[:, 1]                                  # distance aft of the exit
        lat = np.sqrt((d[:, 0] - sx * 0.25 * np.clip(along, 0, 5)) ** 2 + (d[:, 2] + 0.10 * np.clip(along, 0, 5)) ** 2)
        soot += np.exp(-(lat / (0.25 + 0.12 * np.clip(along, 0, 6))) ** 2) * smoothstep(-0.3, 0.2, along) * np.exp(-np.clip(along, 0, 9) / 3.0)
    apu = np.array([-0.55, -3.15, 2.30], np.float32)
    d = P - apu
    along = -d[:, 1]
    lat = np.sqrt(d[:, 0] ** 2 + (d[:, 2] + 0.05 * along) ** 2)
    soot += 0.8 * np.exp(-(lat / (0.12 + 0.08 * np.clip(along, 0, 6))) ** 2) * smoothstep(-0.1, 0.15, along) * np.exp(-np.clip(along, 0, 9) / 2.2)
    soot = np.clip(soot * (0.80 + 0.30 * n_mid), 0, 1)
    col *= (1 - 0.66 * soot)[:, None]
    # oil / hydraulic stains below the transmission + engine drains (dark, glossy)
    oil_n = fbm(P, [(0.12, 0.12, 0.5), (0.05, 0.05, 0.25)], 71)
    oil = smoothstep(0.6, 1.8, oil_n) * smoothstep(0.3, -0.5, N[:, 2]) * smoothstep(1.2, 0.2, np.abs(y + 0.3))
    oil += smoothstep(0.9, 2.0, oil_n) * smoothstep(2.3, 2.9, z) * (np.abs(y) < 1.3) * (np.abs(x) < 0.6) * 0.7     # around the mast base
    oil = np.clip(oil, 0, 1)
    col *= (1 - 0.35 * oil)[:, None]

    # ---- texture-space helpers
    def to_map(v):
        m = np.zeros((H, W) + v.shape[1:], np.float32)
        m[idx] = v
        return m
    nimg, pimg = to_map(N), to_map(P)
    Tv = np.roll(pimg, -1, 1) - np.roll(pimg, 1, 1)
    Bv = np.roll(pimg, -1, 0) - np.roll(pimg, 1, 0)
    dpx, dpy = np.linalg.norm(Tv, axis=2) + 1e-5, np.linalg.norm(Bv, axis=2) + 1e-5
    valid_d = (dpx < 0.03) & (dpy < 0.03)
    ok = valid_d & cover & np.roll(cover, 1, 0) & np.roll(cover, -1, 0) & np.roll(cover, 1, 1) & np.roll(cover, -1, 1)
    blur = lambda m, sg: ndimage.gaussian_filter(m, sg) / np.maximum(ndimage.gaussian_filter(cover.astype(np.float32), sg), 0.2)

    # seams hold dirt in a thin dark core with a soft halo; paint cracks to a ring around each rivet, its head stays cleaner
    smap, rmap = to_map(seam), to_map(rivet)
    halo_s = np.clip(blur(smap, 3.0)[idx] - 0.35 * seam, 0, 1)
    halo_r = np.clip(blur(rmap, 1.5)[idx] * 1.6 - rivet, 0, 1)
    col *= (1 - 0.54 * smoothstep(0.05, 0.70, seam))[:, None]
    col *= (1 - 0.34 * halo_s - 0.24 * halo_r * (0.7 + 0.3 * np.clip(n_mid, -1, 1)))[:, None]
    col *= (1 + 0.10 * rivet)[:, None]

    # edge wear from the curvature of the baked normal field, rubbed sills and steps
    curv = (np.sum((np.roll(nimg, -1, 1) - np.roll(nimg, 1, 1)) * Tv, 2) / dpx ** 2
            + np.sum((np.roll(nimg, -1, 0) - np.roll(nimg, 1, 0)) * Bv, 2) / dpy ** 2)
    curv = ndimage.gaussian_filter(np.where(valid_d, curv, 0), 1.0)[idx]
    edge = smoothstep(28.0, 70.0, curv) * smoothstep(0.1, 1.2, fbm(P, [(0.06, 0.06, 0.06), (0.025, 0.025, 0.025)], 81))
    wear = np.clip(layers['wear'] * smoothstep(0.1, 1.3, fbm(P, [(0.05, 0.05, 0.05), (0.02, 0.02, 0.02)], 91)), 0, 1)
    worn = np.clip(edge * 0.45 + wear * 0.55, 0, 1)
    col += (rgb(116, 119, 109) - col) * (0.34 * worn)[:, None]
    chip_n = noise_at(noise_grid((0.010, 0.010, 0.010), 101), P)
    chip = (worn > 0.5) & (chip_n > 1.7)
    chip |= (rivet > 0.75) & (chip_n > 2.3)                      # a few rivet heads rubbed to the metal
    col[chip] = rgb(142, 143, 139)
    # ambient occlusion: a hint in the paint (dirt settles where it is dark), the rest in the ORM's R channel
    col *= (0.80 + 0.20 * A)[:, None]
    log('colour done')

    if LIV:                                            # the other maps are those of the standard paint
        base_img = np.zeros((H, W, 3), np.float32)
        base_img[idx] = lin_to_srgb(col)
        ri, ci = ndimage.distance_transform_edt(~cover, return_distances=False, return_indices=True)
        write_livery(base_img[ri, ci])
        return

    # ---- roughness / metal
    rough = (0.70 + 0.035 * n_big + 0.035 * n_mid + 0.5 * np.clip(layers['tone'], -0.15, 0.1) + 0.08 * grime + 0.10 * aft
             - 0.22 * oil + 0.12 * soot - 0.15 * worn - 0.05 * da - 0.06 * rivet + 0.12 * halo_s - 0.16 * ero + 0.20 * walk)
    rough -= 0.10 * smoothstep(0.9, 2.0, fbm(P, [(0.3, 0.3, 0.3), (0.1, 0.1, 0.1)], 111))          # greasy hand-touched areas
    rough = np.clip(rough, 0.28, 0.95)
    metal = np.where(chip, 0.8, 0.0).astype(np.float32)

    # ---- height (texels) -> tangent-space normal map
    fine = ndimage.gaussian_filter(to_map(-1.15 * seam + 0.36 * rivet), 0.6)
    # thin skin: it dips along the rivet rows and is never quite flat in between; non-skid grit
    # (only the stronger dents: a map that is never flat costs five times the download)
    dent = noise_at(noise_grid((0.20, 0.20, 0.20), 201, 1.2), P)
    dent = np.sign(dent) * np.maximum(np.abs(dent) - 1.1, 0)
    wavy = -0.27 * layers['quilt'] + 0.7 * dent * smoothstep(0.5, 0.9, dproj)
    grit = 0.30 * walk * noise_at(noise_grid((0.012, 0.012, 0.012), 203, 0.7), P)
    h = fine + to_map(wavy + grit)
    dhdu = np.where(ok, (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5, 0)
    dhdv = np.where(ok, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5, 0)
    still = np.hypot(dhdu, dhdv) < 0.017                     # under 2 degrees: flat (the map stays small)
    dhdu, dhdv = np.where(still, 0, dhdu), np.where(still, 0, dhdv)
    nts = np.stack([-dhdu * RELIEF, -dhdv * RELIEF, np.ones_like(dhdu)], -1)
    nts /= np.linalg.norm(nts, axis=2, keepdims=True)
    log(f'normals not flat: {100 * (~still)[mask].mean():.1f} %')
    tilt = np.degrees(np.arccos(np.clip(nts[..., 2][mask], -1, 1)))
    log(f'normal map done: mean tilt {tilt.mean():.2f} deg, over 10 deg {100 * (tilt > 10).mean():.2f} %; '
        f'albedo mean {col[mask[idx]].mean(0).round(4)}')

    # ---- assemble images, fill the empty atlas space from the nearest texel (mip-safe)
    base_img = to_map(lin_to_srgb(col))
    orm_img = to_map(np.stack([0.35 + 0.65 * A, rough, metal], 1))
    nrm_img = nts * 0.5 + 0.5
    ri, ci = ndimage.distance_transform_edt(~cover, return_distances=False, return_indices=True)
    base_img = base_img[ri, ci]
    orm_img = orm_img[ri, ci]
    nrm_img = np.where(cover[..., None], nrm_img, np.array([0.5, 0.5, 1.0], np.float32))
    # Blender pixel rows start at the bottom -> flip for image files
    def save(img, name, q=92, size=None):
        a = (np.clip(img[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)
        im = Image.fromarray(a)
        if size and size != im.width:
            im = im.resize((size, size), Image.BOX)
        im.save(os.path.join(OUT, name), quality=q, subsampling=0 if 'nrm' in name else 2)
    em_img = to_map(np.stack([layers['emit'] * 0.75, layers['emit'] * 1.0, layers['emit'] * 0.55], 1) * smoothstep(0.55, 0.8, dproj)[:, None])
    em_img = em_img[ri, ci] * cover[..., None]
    save(em_img, 'hull_emit.jpg', 90, 2048)
    save(base_img, 'hull_base.jpg', 92)
    save(orm_img, 'hull_orm.jpg', 92, 512)               # (soft content: a larger one only costs download)
    save(nrm_img, 'hull_nrm.png')                        # (PNG: JPEG noise on the flat skin costs a third more download)
    log('saved')


if __name__ == '__main__':
    main()
