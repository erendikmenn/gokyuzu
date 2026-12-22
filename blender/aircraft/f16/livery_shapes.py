"""Vector drawing kit for the F-16C liveries (blender/aircraft/f16/liveries/*.py): everything is drawn from outlines in
aircraft metres (s aft from the pitot, z up from the ground, y right), nothing from photographs' pixels.

Field        outlines on a plane -> signed distance (m), sampled at any texel: crisp at every atlas density, can be thinned
load         outlines of a livery: liveries/<id>.json, whole millimetres, measured on photographs fitted to the side plane
side_field   which outline a fuselage texel sees from the side (blends over the strakes and the wing roots)
stripes      procedural tiger stripes for the surfaces no photograph shows
letters      slanted block lettering, stroke by stroke (no font file), with an outline
flag_mark, roundel, star   Turkish crescent and star, roundel
"""
import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))


def srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255.0


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def ink(col, cover, colour):
    """Mix coverage 0..1 over col (sRGB); colour: hex, rgb or an array of rgb per texel."""
    c = srgb(colour) if isinstance(colour, str) else np.asarray(colour, np.float32)
    w = np.asarray(cover, np.float32)[..., None]
    return col * (1 - w) + c * w


def load(name):
    with open(os.path.join(HERE, 'liveries', f'{name}.json'), encoding='utf-8') as f:
        return json.load(f)


class Field:
    """Signed distance in metres (inside positive) to closed outlines [[u, v], ...]; overlapping outlines cut holes."""

    def __init__(self, loops, box, scale=1.0, ppm=250, reach=0.3):
        # the distance is only needed near the outlines: work on their own rectangle, `reach` wider
        P = np.concatenate([np.asarray(q, float) for q in loops]) * scale
        u0, v0 = np.maximum(P.min(0) - reach, (box[0], box[2]))
        u1, v1 = np.minimum(P.max(0) + reach, (box[1], box[3]))
        self.u0, self.v1, self.ppm, self.reach = u0, v1, ppm, reach
        w, h = int((u1 - u0) * ppm) + 2, int((v1 - v0) * ppm) + 2
        m = np.zeros((h, w), bool)
        for loop in loops:
            one = Image.new('1', (w, h))
            ImageDraw.Draw(one).polygon([((u * scale - u0) * ppm, (v1 - v * scale) * ppm) for u, v in loop], fill=1)
            m ^= np.asarray(one)
        d = (ndimage.distance_transform_edt(m) - ndimage.distance_transform_edt(~m)) / ppm
        self.d = ndimage.gaussian_filter(np.clip(d, -reach, reach).astype(np.float32), .7)

    def at(self, u, v):
        x, y = (np.asarray(u) - self.u0) * self.ppm, (self.v1 - np.asarray(v)) * self.ppm
        return ndimage.map_coordinates(self.d, [np.ravel(y), np.ravel(x)], order=1, mode='constant', cval=-self.reach).reshape(np.shape(u))

    def cover(self, u, v, inset=0.0, soft=0.0028):
        return smooth(-soft, soft, self.at(u, v) - inset)


SIDE_BOX = (0.0, 15.4, 0.3, 5.4)


def side_field(loops):
    return Field(loops, SIDE_BOX, scale=0.001)


def noise(u, v, seed=0):
    """Smooth value noise in -1..1, one cell per unit."""
    g = np.random.default_rng(seed).uniform(-1, 1, (64, 64)).astype(np.float32)
    u, v = np.broadcast_arrays(np.asarray(u, np.float32), np.asarray(v, np.float32))
    i, j = np.floor(u).astype(np.int32), np.floor(v).astype(np.int32)
    f, h = u - i, v - j
    f, h = f * f * (3 - 2 * f), h * h * (3 - 2 * h)
    i, j, i1, j1 = i & 63, j & 63, (i + 1) & 63, (j + 1) & 63
    return (g[j, i] * (1 - f) + g[j, i1] * f) * (1 - h) + (g[j1, i] * (1 - f) + g[j1, i1] * f) * h


def stripes(u, v, pitch, duty, seed=1, wobble=.35, fork=.5):
    """Tiger stripes running along v, `pitch` metres apart in u, `duty` 0..1 (scalar or per texel) of them painted. The
    stripes swell, taper and break off; distance-like return value in metres, positive inside."""
    u, v = np.asarray(u, np.float32), np.asarray(v, np.float32)
    w = u + pitch * wobble * (noise(u / (pitch * 2.6), v / (pitch * 1.9), seed) + .45 * noise(u / pitch, v / (pitch * .9), seed + 1))
    t = w / pitch
    i = np.floor(t)
    f = np.abs(t - i - .5)
    size = duty * (1 + .55 * noise(i * 1.7 + 3, v / (pitch * 2.4) + i * 5.3, seed + 2)) - fork * np.clip(noise(i * 2.3, v / (pitch * 3.1) + i * 3.7, seed + 3) - .35, 0, 1)
    return (size * .5 - f) * pitch


def flame(s, z, length, height, thick=1.0, fork=0.0):
    """Outline of one flame-shaped stripe: its tip at (s, z), sweeping down and aft into a long point; fork > 0 splits it."""
    def curve(p, n=14):
        t = np.linspace(0, 1, n)[:, None]
        p = np.asarray(p, float)
        return ((1 - t) ** 3 * p[0] + 3 * t * (1 - t) ** 2 * p[1] + 3 * t * t * (1 - t) * p[2] + t ** 3 * p[3])
    over = curve([(0, 0), (.20, -.10), (.46, -.60), (1, -1)])
    under = curve([(1, -1), (.62, -1.04 - .08 * thick), (.26 - .12 * thick, -1.0 - .14 * thick), (0, 0)], 24)
    if fork:                                                     # a dark notch cut into the lower edge
        u = under[:, 0]
        under = np.vstack([under[u > .66], [(.47, -.80)], under[u < .52]])
    q = np.vstack([over, under])
    return [(s + length * u, z + height * v) for u, v in q]


# ---------------------------------------------------------------- lettering: strokes on a 4 x 6 cell, v up
_GLYPHS = {
    'A': [[(0, 0), (1.2, 6), (2.8, 6), (4, 0)], [(.7, 2.1), (3.3, 2.1)]], 'B': [[(0, 0), (0, 6), (3.2, 6), (4, 5.2), (4, 3.9), (3.2, 3.1), (0, 3.1)], [(3.2, 3.1), (4, 2.3), (4, .8), (3.2, 0), (0, 0)]],
    'C': [[(4, 6), (.8, 6), (0, 5.2), (0, .8), (.8, 0), (4, 0)]], 'D': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 1), (3, 0), (0, 0)]], 'E': [[(4, 6), (0, 6), (0, 0), (4, 0)], [(0, 3.1), (3.3, 3.1)]],
    'F': [[(4, 6), (0, 6), (0, 0)], [(0, 3.1), (3.3, 3.1)]], 'G': [[(4, 6), (.8, 6), (0, 5.2), (0, .8), (.8, 0), (4, 0), (4, 2.9), (2.2, 2.9)]], 'H': [[(0, 0), (0, 6)], [(4, 0), (4, 6)], [(0, 3), (4, 3)]],
    'I': [[(.5, 0), (.5, 6)]], 'K': [[(0, 0), (0, 6)], [(4, 6), (.5, 3), (4, 0)]], 'L': [[(0, 6), (0, 0), (4, 0)]], 'M': [[(0, 0), (0, 6), (2.4, 2.4), (4.8, 6), (4.8, 0)]],
    'N': [[(0, 0), (0, 6), (4, 0), (4, 6)]], 'O': [[(.8, 0), (0, .8), (0, 5.2), (.8, 6), (3.2, 6), (4, 5.2), (4, .8), (3.2, 0), (.8, 0)]], 'P': [[(0, 0), (0, 6), (3.2, 6), (4, 5.2), (4, 3.4), (3.2, 2.6), (0, 2.6)]],
    'R': [[(0, 0), (0, 6), (3.2, 6), (4, 5.2), (4, 3.6), (3.2, 2.8), (0, 2.8)], [(1.8, 2.8), (4, 0)]], 'S': [[(4, 6), (.8, 6), (0, 5.2), (0, 3.8), (.8, 3.1), (3.2, 3.1), (4, 2.4), (4, .8), (3.2, 0), (0, 0)]],
    'T': [[(0, 6), (4, 6)], [(2, 6), (2, 0)]], 'U': [[(0, 6), (0, .8), (.8, 0), (3.2, 0), (4, .8), (4, 6)]], 'V': [[(0, 6), (2, 0), (4, 6)]], 'Y': [[(0, 6), (2, 3), (4, 6)], [(2, 3), (2, 0)]], 'Z': [[(0, 6), (4, 6), (0, 0), (4, 0)]],
    '0': [[(.8, 0), (0, .8), (0, 5.2), (.8, 6), (3.2, 6), (4, 5.2), (4, .8), (3.2, 0), (.8, 0)]], '1': [[(.4, 6), (1.4, 6), (1.4, 0)]], '2': [[(0, 6), (3.2, 6), (4, 5.2), (4, 3.8), (3.2, 3.1), (.8, 3.1), (0, 2.4), (0, 0), (4, 0)]],
    '3': [[(0, 6), (3.2, 6), (4, 5.2), (4, .8), (3.2, 0), (0, 0)], [(1, 3.1), (4, 3.1)]], '4': [[(3, 0), (3, 6), (0, 2), (4.2, 2)]], '5': [[(4, 6), (0, 6), (0, 3.4), (3.2, 3.4), (4, 2.6), (4, .8), (3.2, 0), (0, 0)]],
    '6': [[(4, 6), (.8, 6), (0, 5.2), (0, .8), (.8, 0), (3.2, 0), (4, .8), (4, 2.5), (3.2, 3.3), (0, 3.3)]], '7': [[(0, 6), (4, 6), (1.4, 0)]], '8': [[(.8, 3.1), (0, 3.9), (0, 5.2), (.8, 6), (3.2, 6), (4, 5.2), (4, 3.9), (3.2, 3.1), (.8, 3.1), (0, 2.3), (0, .8), (.8, 0), (3.2, 0), (4, .8), (4, 2.3), (3.2, 3.1)]],
    '9': [[(0, 0), (3.2, 0), (4, .8), (4, 5.2), (3.2, 6), (.8, 6), (0, 5.2), (0, 3.5), (.8, 2.7), (4, 2.7)]], '-': [[(.5, 3), (3.5, 3)]], ' ': [],
}
_DOTS = {'İ': ('I', [(.5, 7.6)]), 'Ü': ('U', [(1, 7.6), (3, 7.6)]), 'Ö': ('O', [(1, 7.6), (3, 7.6)]), 'Ş': ('S', [(2, -1.5)]), 'Ç': ('C', [(2, -1.5)]), 'Ğ': ('G', [(1.4, 7.5), (2.6, 7.5)])}
_WIDE = {'M': 4.8, 'I': 1, 'İ': 1, '1': 1.8, ' ': 1.6}


def letters(text, height, fill, edge=None, weight=1.15, rim=.42, slant=.22, gap=1.75, stretch=1.0):
    """RGBA stamp of block letters, `height` px tall; weight and rim in cell units (6 to a letter's height)."""
    ss = 3
    k = height * ss / 6.0
    pad = (weight / 2 + (rim if edge else 0) + .3) * k
    x, strokes, dots = 0.0, [], []
    for ch in text:
        base, extra = _DOTS.get(ch, (ch, []))
        strokes += [[(x + u * stretch, v) for u, v in line] for line in _GLYPHS[base]]
        dots += [(x + u * stretch, v) for u, v in extra]
        x += (_WIDE.get(ch, 4) + gap) * stretch
    w, top, low = (x - gap * stretch), (8.4 if dots and max(d[1] for d in dots) > 6 else 6), (-1.9 if dots and min(d[1] for d in dots) < 0 else 0)
    size = (int((w + slant * (top - low)) * k + 2 * pad) + 1, int((top - low) * k + 2 * pad) + 1)
    at = lambda u, v: (pad + (u + slant * (v - low)) * k, pad + (top - v) * k)

    def layer(t):
        m = Image.new('L', size, 0)
        d = ImageDraw.Draw(m)
        r = t * k / 2
        for line in strokes:
            p = [at(*q) for q in line]
            d.line(p, fill=255, width=max(1, int(round(2 * r))), joint='curve')
            for q in (p[0], p[-1]):
                d.rectangle([q[0] - r * .92, q[1] - r * .92, q[0] + r * .92, q[1] + r * .92], fill=255)
        for q in dots:
            cx, cy = at(*q)
            d.rectangle([cx - r, cy - r, cx + r, cy + r], fill=255)
        return m
    im = Image.new('RGBA', size, (0, 0, 0, 0))
    if edge:
        im.paste(Image.new('RGBA', size, edge), mask=layer(weight + 2 * rim))
    im.paste(Image.new('RGBA', size, fill), mask=layer(weight))
    return im.resize((max(1, size[0] // ss), max(1, size[1] // ss)), Image.LANCZOS)


# ---------------------------------------------------------------- national marks
def star_points(cx, cy, r, turn=0.0):
    out = []
    for i in range(10):
        a = turn + i * math.pi / 5
        q = r if i % 2 == 0 else r * .381966
        out.append((cx + q * math.cos(a), cy + q * math.sin(a)))
    return out


def crescent_star(height, colour=(245, 245, 242, 255), mirror=False):
    """Crescent and star of the Turkish flag law (2893): outer disc .5, inner .4, their centres .0625, star disc .25 of the
    flag's height; stamp tight around the two. The crescent opens to the right (mirror: to the left)."""
    ss = 4
    g = height * ss * 2.0                       # the flag's height for this emblem height
    w, h = int(g * .80), int(g * .5) + 2
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    c = (g * .25, h / 2)
    d.ellipse([c[0] - g * .25, c[1] - g * .25, c[0] + g * .25, c[1] + g * .25], fill=255)
    i = (c[0] + g * .0625, h / 2)
    d.ellipse([i[0] - g * .2, i[1] - g * .2, i[0] + g * .2, i[1] + g * .2], fill=0)
    sx = i[0] - g * .2 + g / 3 + g * .125        # the star's near point lies on the line that closes the crescent
    d.polygon([(x, y) for x, y in star_points(sx, h / 2, g * .125, math.pi)], fill=255)
    if mirror:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    out = Image.new('RGBA', im.size, colour)
    out.putalpha(im)
    return out.resize((w // ss, h // ss), Image.LANCZOS)


def roundel(size, red=(208, 18, 27, 255), white=(244, 244, 242, 255)):
    """Turkish Air Force roundel: red disc, white ring, red centre."""
    ss = 4
    n = size * ss
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for k, c in ((0, red), (.25, white), (.375, red)):
        d.ellipse([n * k / 1.0, n * k / 1.0, n - 1 - n * k, n - 1 - n * k], fill=c)
    return im.resize((size, size), Image.LANCZOS)


def region(LY, name):
    r = LY.REGIONS[name]
    return np.s_[r['y0']:r['y0'] + r['h'], r['x0']:r['x0'] + r['w']]


def dorsal_z(PT, LY, S):
    """Height of the texels of the DORSAL island (its rows are the way around the box)."""
    r = LY.REGIONS['DORSAL']
    arc = (np.arange(r['h'], dtype=np.float32)[:, None] + 0.5) / r['k']
    keys = np.asarray(PT.DORSAL_KEYS)
    top, half, low = (np.interp(S, keys[:, 0], keys[:, i]) for i in (1, 2, 3))
    return np.maximum(low, top - np.maximum(0, arc - half))
