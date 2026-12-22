"""Texel painter: a Canvas per texture region with colour, roughness, metal, height and normal layers."""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

F = np.float32
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
FONT_R = '/System/Library/Fonts/Supplemental/Arial.ttf'
FONT_N = '/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf'


def rgb(*c):
    """0..255 sRGB triple."""
    return np.array(c, F) / 255


def noise(u, v, size, seed, octaves=1, aspect=1.0):
    """Smooth value noise in -1..1 over metres; aspect stretches it along v."""
    out = 0
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        g = np.random.default_rng(seed * 101 + o).uniform(-1, 1, (256, 256)).astype(F)
        x, y = np.asarray(u, F) / size + 37.2 * o, np.asarray(v, F) / (size * aspect) + 11.7 * o
        xi, yi = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
        fx, fy = x - xi, y - yi
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        x0, x1, y0, y1 = xi & 255, (xi + 1) & 255, yi & 255, (yi + 1) & 255
        n = (g[y0, x0] * (1 - fx) + g[y0, x1] * fx) * (1 - fy) + (g[y1, x0] * (1 - fx) + g[y1, x1] * fx) * fy
        out = out + n * amp
        tot += amp
        amp *= .5
        size = size / 2
    return out / tot


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Canvas:
    def __init__(self, region, base, rough=.5, metal=0.0):
        self.r, self.d = region, region.d
        self.u, self.v = (a.astype(F) for a in region.texels())
        s = self.u.shape
        self.c = np.empty(s + (3,), F); self.c[:] = base
        self.rough = np.full(s, rough, F); self.metal = np.full(s, metal, F)
        self.h = np.zeros(s, F)
        self.ao = np.ones(s, F)
        self.n = None                                   # optional tangent-space normals (h, w, 3)

    # coverage helpers, all distances in metres
    def line(self, dist, width):
        return np.clip(.5 + (width / 2 - np.abs(dist)) * self.d, 0, 1)

    def fill(self, sd):
        """Inside where the signed distance is negative."""
        return np.clip(.5 - sd * self.d, 0, 1)

    def paint(self, m, colour, rough=None, metal=None):
        m = np.asarray(m, F)
        self.c += (np.asarray(colour, F) - self.c) * m[..., None]
        if rough is not None:
            self.rough += (rough - self.rough) * m
        if metal is not None:
            self.metal += (metal - self.metal) * m

    def shade(self, k):
        """Multiply the colour (1 = unchanged)."""
        self.c *= np.asarray(k, F)[..., None] if np.ndim(k) else k

    def seam(self, dist, width=.010, depth=.0022, dark=.30):
        """Panel gap: a dark hairline with a groove in the normal map and a faint dirty halo."""
        m = self.line(dist, width)
        self.h -= m * depth
        self.shade(1 - dark * m)
        self.shade(1 - .055 * np.exp(-(dist / .03) ** 2))

    def rivets(self, dist, along, pitch=.045, r=.0045, k=.10):
        a = (along / pitch) % 1 - .5
        m = np.clip(.5 + (r - np.hypot(dist, a * pitch)) * self.d, 0, 1)
        self.shade(1 - k * m)
        self.h += .0008 * m

    def stamp(self, mask, colour, rough=None):
        self.paint(mask, colour, rough)


def box_sd(x, y, x0, x1, y0, y1, r=0.0):
    """Signed distance to a rounded rectangle."""
    cx, cy, hx, hy = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    dx, dy = np.abs(x - cx) - hx + r, np.abs(y - cy) - hy + r
    return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - r


def poly_sd(x, y, pts):
    """Signed distance to a polygon (negative inside)."""
    p = np.asarray(pts, F)
    d = np.full(np.broadcast(x, y).shape, 1e9, F)
    inside = np.zeros(d.shape, bool)
    for i in range(len(p)):
        a, b = p[i], p[(i + 1) % len(p)]
        e = b - a
        t = np.clip(((x - a[0]) * e[0] + (y - a[1]) * e[1]) / (e @ e + 1e-12), 0, 1)
        d = np.minimum(d, np.hypot(x - a[0] - t * e[0], y - a[1] - t * e[1]))
        inside ^= ((a[1] > y) != (b[1] > y)) & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1] + 1e-12) + a[0])
    return np.where(inside, -d, d)


def path_dist(x, y, pts):
    """Distance to an open polyline."""
    p = np.asarray(pts, F)
    d = np.full(np.broadcast(x, y).shape, 1e9, F)
    for a, b in zip(p[:-1], p[1:]):
        e = b - a
        t = np.clip(((x - a[0]) * e[0] + (y - a[1]) * e[1]) / (e @ e + 1e-12), 0, 1)
        d = np.minimum(d, np.hypot(x - a[0] - t * e[0], y - a[1] - t * e[1]))
    return d


def sample(img, fx, fy):
    """Bilinear lookup of a float image at fractional positions 0..1; zero outside."""
    h, w = img.shape
    return ndi.map_coordinates(img, [fy * h - .5, fx * w - .5], order=1, mode='constant', cval=0, prefilter=False)


def place(cv, img, x, y, x0, x1, ytop, ybot):
    """Mask of an image laid over x0..x1 (left to right) and ytop..ybot in the canvas' own coordinates."""
    fx, fy = (x - x0) / (x1 - x0), (y - ytop) / (ybot - ytop)
    m = np.zeros(fx.shape, F)
    k = (fx > -.01) & (fx < 1.01) & (fy > -.01) & (fy < 1.01)
    if k.any():
        texel = abs(x1 - x0) * cv.d / img.shape[1]                 # canvas texels per image pixel
        im = ndi.gaussian_filter(img, .35 / texel) if texel < .7 else img
        m[k] = sample(im, fx[k], fy[k])
    return m


def text(s, font=FONT, size=220, stretch=1.0, spacing=0):
    """Lettering as a float mask cropped to its ink, cap height known from the crop."""
    f = ImageFont.truetype(font, size)
    if spacing:
        w = sum(f.getlength(c) + spacing for c in s)
    else:
        w = f.getlength(s)
    im = Image.new('L', (int(w) + size, size * 2), 0)
    d = ImageDraw.Draw(im)
    if spacing:
        x = size // 2
        for c in s:
            d.text((x, size // 3), c, 255, font=f); x += f.getlength(c) + spacing
    else:
        d.text((size // 2, size // 3), s, 255, font=f)
    a = np.asarray(im, F) / 255
    ys, xs = np.where(a > .1)
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    asc = f.getbbox('H')
    cap = asc[3] - asc[1]
    if stretch != 1:
        a = np.asarray(Image.fromarray((a * 255).astype('u1')).resize((int(a.shape[1] * stretch), a.shape[0]), 1), F) / 255
    # keep the baseline: rows of ink below the cap line's foot are cedillas, above are dots
    base = f.getbbox('H')[3] + size // 3
    return a, cap, (ys.min(), base)


def letter(cv, s, x, y, x0, ybase, cap, colour, x1=None, font=FONT, rough=None, flip=False, down=True, spacing=0, alpha=1.0, stretch=1.0):
    """Paint text with its left edge at x0, baseline at ybase and cap height `cap` (metres). x grows to the right as read;
    flip mirrors for surfaces whose u runs the other way. down: the canvas' y grows downwards."""
    img, c, (top, base) = text(s, font, spacing=spacing, stretch=stretch)
    k = cap / c
    w, h = img.shape[1] * k, img.shape[0] * k
    if x1 is not None:
        w = abs(x1 - x0)
    yt = (base - top) * k
    s_ = 1 if down else -1
    a, b = (x0, x0 + w) if not flip else (x0, x0 - w)
    m = place(cv, img, x, y, a, b, ybase - s_ * yt, ybase - s_ * yt + s_ * h) * alpha
    cv.paint(m, colour, rough)
    return w


def finish(cv, normal_gain=1.0):
    """(base, orm, normal) as uint8 arrays of the region."""
    gy, gx = np.gradient(cv.h * normal_gain, 1 / cv.d)
    n = np.stack([-gx, gy, np.ones_like(gx)], -1)
    if cv.n is not None:
        n = np.concatenate([n[..., :2] + cv.n[..., :2], cv.n[..., 2:]], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    to8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype('u1')            # noqa: E731
    orm = np.stack([cv.ao, cv.rough, cv.metal], -1)
    return to8(cv.c), to8(orm), to8(n * .5 + .5)
