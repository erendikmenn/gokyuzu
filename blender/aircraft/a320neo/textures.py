"""Livery + material textures for the A320neo "Gökyüzü Hava Yolları" TC-GKA (fictional airline).

Run with the repo venv (PIL + numpy + scipy):  .venv/bin/python blender/aircraft/a320neo/textures.py [names...]
Writes blender/aircraft/a320neo/build/tex/* (GOKYUZU_TEX_OUT=<dir>: elsewhere).
Livery: the fictional 'gokyuzu' house livery below. LIVERY=<name> (or A320_LIVERY=<name>) paints a local livery module
instead, <brand dir>/liveries/a320neo/<name>.py (outside git, blender/common/brand.py). A livery module may provide:
  fuselage_side(T, side) -> Side canvas     tail(T)     nacelle(T)          (T = this module; each replaces that part)
  TAIL_SOOT (tail-cone soot, 0.55)   BELLY_COLOR / BELLY_JOINT (sRGB)   REG_PLATE (cockpit_layout.py)
The fuselage livery is designed on two side-view canvases (meters,
nose left / nose right) and projected laterally onto the fuselage UV layout (u = s / L, v = theta / 2pi, see
layout.py); cockpit window frames are painted directly in UV space. Wing/HT use planform-projection UVs, the fin
and sharklets side-projection UVs (see wing.py / empennage.py).
"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.append(os.path.join(HERE, '..', '..', 'common'))
import empennage_layout  # noqa: E402
import layout as LY  # noqa: E402
import brand  # noqa: E402

OUT = os.environ.get('GOKYUZU_TEX_OUT') or os.path.join(HERE, 'build', 'tex')
os.makedirs(OUT, exist_ok=True)
RNG = np.random.default_rng(320)
LIV = brand.livery_module('a320neo', 'A320_LIVERY')     # None: the built-in fictional livery
if hasattr(LIV, 'fin_emblem_geometry'):                 # an emblem that fills the fin follows the fin's own outline
    LIV.fin_emblem_geometry = lambda: empennage_layout.fin_circle()

FONT_AV = '/System/Library/Fonts/Avenir Next.ttc'
FONT_HN = '/System/Library/Fonts/HelveticaNeue.ttc'
FONT_DIN = '/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf'

# palette (sRGB)
WHITE = (244, 246, 248)
BLUE = (14, 38, 96)          # deep "gökyüzü" blue
BLUE2 = (22, 64, 142)        # lighter accent blue
ORANGE = (242, 128, 28)
GREY_WING = (182, 187, 193)
GREY_LOW = (192, 196, 201)
DARK = (34, 38, 43)


def font(path, size, index=0):
    return ImageFont.truetype(path, int(size), index=index)


def save_jpg(img, name, q=90):
    p = os.path.join(OUT, name)
    img.convert('RGB').save(p, quality=q, optimize=True, subsampling=0)
    print('wrote', name, img.size, os.path.getsize(p) // 1024, 'KB')


def save_png(img, name):
    p = os.path.join(OUT, name)
    img.save(p, optimize=True)
    print('wrote', name, img.size, os.path.getsize(p) // 1024, 'KB')


def noise(h, w, scale, seed=0, octaves=3):
    """Smooth value noise in [0,1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        gh, gw = max(2, int(h / scale) + 2), max(2, int(w / scale) + 2)
        g = rng.random((gh, gw))
        z = ndimage.zoom(g, (h / (gh - 1), w / (gw - 1)), order=3)[:h, :w]
        acc += z * amp
        tot += amp
        amp *= 0.5
        scale /= 2.2
    acc /= tot
    return (acc - acc.min()) / (np.ptp(acc) + 1e-9)


def normal_from_height(h, strength=2.0):
    gy, gx = np.gradient(h.astype(np.float32))
    nx, ny, nz = -gx * strength, gy * strength, np.ones_like(h, dtype=np.float32)
    n = np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack([nx / n, ny / n, nz / n], -1) * 0.5 + 0.5
    return Image.fromarray((rgb * 255).clip(0, 255).astype(np.uint8))


def rounded_rect(d, box, r, fill=None, outline=None, width=1):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


class Overlay:
    """Fine markings over a finished sheet, drawn at twice its size and blended down, so that thin lines stay smooth. Used after
    the livery hooks: the joints, latches and stencils of a part are the same in every paint. P maps metres to 0..1 (u right,
    v down). With height=True joints are also engraved into `self.h` for a normal map."""
    K = 2

    def __init__(self, base, P, height=False):
        self.name = base if isinstance(base, str) else None
        self.base = Image.open(os.path.join(OUT, base)).convert('RGB') if self.name else base
        W, H = self.base.size
        self.W, self.H = W * self.K, H * self.K
        self.P = P and (lambda *a: (lambda u, v: (u * self.W, v * self.H))(*P(*a)))
        self.ov = Image.new('RGBA', (self.W, self.H), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.ov)
        self.h = Image.new('L', (self.W, self.H), 128) if height else None
        self.hd = ImageDraw.Draw(self.h) if height else None

    def line(self, pts, c, w, a=255, deep=0):
        """Polyline through metre points, `w` pixels of the finished sheet wide; deep: groove (> 0) or ridge (< 0), of 128."""
        q, w = [self.P(*p) for p in pts], max(1, round(w * self.K))
        if a:
            self.d.line(q, fill=(*c, a), width=w, joint='curve')
        if deep and self.h:
            self.hd.line(q, fill=128 - deep, width=w + 1, joint='curve')

    def poly(self, pts, fill=None, line=None, w=1, a=255, deep=0):
        q = [self.P(*p) for p in pts]
        if fill:
            self.d.polygon(q, fill=(*fill, a))
        if line:
            self.d.line(q + q[:2], fill=(*line, a), width=max(1, round(w * self.K)), joint='curve')
        if deep and self.h:
            self.hd.line(q + q[:2], fill=128 - deep, width=max(1, round(w * self.K)) + 1, joint='curve')

    def dots(self, pts, c, r, a=255, deep=0):
        """Rivets: discs of `r` finished pixels."""
        r *= self.K
        for p in pts:
            x, y = self.P(*p)
            self.d.ellipse([x - r, y - r, x + r, y + r], fill=(*c, a))
            if deep and self.h:
                self.hd.ellipse([x - r, y - r, x + r, y + r], fill=128 - deep)

    def flat(self):
        """The sheet with the markings blended in, float RGB."""
        out = np.asarray(self.base, dtype=np.float32).copy()
        k, n = self.K, 256
        for y in range(0, out.shape[0], n):
            a = np.asarray(self.ov.crop((0, y * k, self.W, min(y + n, out.shape[0]) * k)), dtype=np.float32) / 255
            a[..., :3] *= a[..., 3:]                                # premultiplied, so that empty pixels add no colour
            a = a.reshape(a.shape[0] // k, k, self.W // k, k, 4).mean(axis=(1, 3))
            out[y:y + n] = out[y:y + n] * (1 - a[..., 3:]) + a[..., :3] * 255
        return out

    def save(self, q=90):
        save_jpg(Image.fromarray(self.flat().clip(0, 255).astype(np.uint8)), self.name, q=q)

    def normal(self, size, strength, soft=0.7):
        """Normal map of the engraved joints at `size` pixels."""
        h = np.asarray(self.h.resize(size, Image.BOX), dtype=np.float32) / 128 - 1
        return normal_from_height(ndimage.gaussian_filter(h, soft), strength)


def ring(cx, cy, rx, ry=None, n=28, k=2.0, a0=0.0, a1=2 * math.pi):
    """Points of a circle, ellipse or (k > 2) rounded rectangle about (cx, cy), metres."""
    ry = rx if ry is None else ry
    f = lambda v: math.copysign(abs(v) ** (2 / k), v)
    return [(cx + rx * f(math.cos(a)), cy + ry * f(math.sin(a))) for a in np.linspace(a0, a1, n, endpoint=False)]


# ================================================================================================ fuselage
PPM = 320                    # side canvas pixels per meter
S0, S1 = -0.3, 37.9
Z0, Z1 = -2.35, 2.35
CW, CH = int((S1 - S0) * PPM), int((Z1 - Z0) * PPM)


def belly_line(s):
    """Height of the white/blue boundary (top of the orange stripe gap) along the fuselage."""
    ss = [0.0, 0.8, 2.0, 4.0, 7.0, 12.0, 20.0, 24.0, 26.5, 28.5, 30.5, 32.5, 34.5, 38.0]
    zz = [-1.55, -1.25, -0.98, -0.78, -0.62, -0.55, -0.52, -0.46, -0.25, 0.20, 0.95, 1.65, 2.3, 2.6]
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(ss, zz)(s)


class Side:
    """Side-view canvas in meters. side=-1: left (nose on the left), side=+1: right (nose on the right)."""

    def __init__(self, side, bg=WHITE):
        self.side = side
        self.img = Image.new('RGB', (CW, CH), bg)
        self.d = ImageDraw.Draw(self.img)

    def px(self, s, z):
        x = (s - S0) * PPM if self.side < 0 else (S1 - s) * PPM
        return x, (Z1 - z) * PPM

    def rect(self, s0, s1, z0, z1):
        xa, ya = self.px(s0, z1)
        xb, yb = self.px(s1, z0)
        return (min(xa, xb), min(ya, yb), max(xa, xb), max(ya, yb))

    def poly(self, pts):
        return [self.px(s, z) for s, z in pts]


def hook(name):
    """The livery module's replacement for a built-in part, or None."""
    return getattr(LIV, name, None)


def draw_fuselage_side(side):
    if hook('fuselage_side'):
        return LIV.fuselage_side(sys.modules[__name__], side)
    C = Side(side)
    d = C.d
    # ---- belly blue + orange pinstripe (stripe separated from the blue by a thin white gap)
    ss = np.linspace(S0, S1, 800)
    zb = belly_line(ss)
    blue_poly = [(s, z) for s, z in zip(ss, zb)] + [(S1, Z0 - 1), (S0, Z0 - 1)]
    d.polygon(C.poly(blue_poly), fill=BLUE)
    stripe_lo = [(s, z + 0.045) for s, z in zip(ss, zb)]
    stripe_hi = [(s, z + 0.045 + 0.10 * (1 + 0.25 * np.clip((s - 24) / 8, 0, 1))) for s, z in zip(ss, zb)]
    d.polygon(C.poly(stripe_lo + stripe_hi[::-1]), fill=ORANGE)
    # thin lighter-blue sweep inside the blue at the rear (depth)
    sw_lo = [(s, z - 0.30 - 0.25 * np.clip((s - 22) / 10, 0, 1)) for s, z in zip(ss, zb) if s > 21]
    sw_hi = [(s, z - 0.16) for s, z in zip(ss, zb) if s > 21]
    if sw_lo:
        d.polygon(C.poly(sw_lo + sw_hi[::-1]), fill=BLUE2)
    # ---- radome: slightly warmer grey-white, seam at s = 1.25, lightning diverter strips
    top, bot, hw = LY.prof(1.25)
    rad = [(s, z) for s, z in zip(np.linspace(0, 1.25, 60), np.linspace(0, 0, 60))]
    d.rectangle(C.rect(-0.3, 1.25, -0.2, 2.35), fill=(236, 237, 236))
    for zz in (-0.15, 0.10, 0.32):
        d.line(C.poly([(0.05, zz * 0.3), (1.22, zz)]), fill=(150, 150, 150), width=2)
    d.line(C.poly([(1.25, -2.4), (1.25, 2.4)]), fill=(120, 124, 128), width=3)
    # re-apply blue under the radome where the belly line is (radome bottom is blue too)
    blue_nose = [(s, z) for s, z in zip(ss, zb) if s < 1.3] + [(1.3, Z0 - 1), (S0, Z0 - 1)]
    d.polygon(C.poly(blue_nose), fill=BLUE)
    # ---- cabin windows
    for s in LY.CABIN_WINDOWS:
        window(C, s)
    # ---- doors and exits
    for name, sc, w, zb0, zt0, sides, r in LY.DOORS:
        if side not in sides:
            continue
        door(C, name, sc, w, zb0, zt0, r)
    for s in LY.EXIT_WINDOWS:
        window(C, s)
    # ---- titles: "Gökyüzü" + "HAVA YOLLARI"
    titles(C)
    # ---- registration (white on the blue tail sweep) and flag
    reg = 'TC-GKA'
    f = font(FONT_HN, 0.52 * PPM, 1)
    tw = f.getlength(reg)
    s_c = 31.6
    x, y = C.px(s_c, 0.06)
    d.text((x - tw / 2, y - 0.55 * PPM), reg, font=f, fill=(250, 250, 250))
    flag(C, 27.9, 1.18, 0.62)
    # ---- small placards / markings
    placards(C)
    # ---- aircraft name under the cockpit
    fn = font(FONT_AV, 0.17 * PPM, 1)
    nm = 'Kapadokya'
    x, y = C.px(3.35, 0.10)
    tw = fn.getlength(nm)
    d.text((x - tw / 2, y), nm, font=fn, fill=BLUE)
    panel_lines(C)
    return C


def window(C, *a):
    """Windows, doors, placards and joints are the same in every paint: fuselage_detail() draws them over the finished sheet.
    The livery modules still call these four."""


door = placards = panel_lines = window


def titles(C):
    d = C.d
    # main title
    t = 'Gökyüzü'
    f = font(FONT_AV, 1.02 * PPM, 8)           # Avenir Next Heavy
    tw = f.getlength(t)
    s_start = 7.3
    z_base = 1.00
    asc = f.getbbox('G')[1]
    if C.side < 0:
        x, y = C.px(s_start, z_base)
        x0 = x
    else:
        x, y = C.px(s_start, z_base)
        x0 = x - tw
    top_y = C.px(0, z_base + 0.78)[1]
    d.text((x0, top_y - asc), t, font=f, fill=BLUE)
    # sub-title, letter spaced, orange, right after the main title on the same baseline
    sub = 'HAVA YOLLARI'
    fs = font(FONT_AV, 0.34 * PPM, 0)
    sp = 0.055 * PPM
    widths = [fs.getlength(ch) for ch in sub]
    total = sum(widths) + sp * (len(sub) - 1)
    gap = 0.28 * PPM
    if C.side < 0:
        xs = x0 + tw + gap
    else:
        xs = x0 - gap - total
    yb = C.px(0, z_base + 0.26)[1] - fs.getbbox('H')[1]
    for ch, wch in zip(sub, widths):
        d.text((xs, yb), ch, font=fs, fill=BLUE2)
        xs += wch + sp


def flag(C, s, z, w):
    """Turkish flag (ratio 3:2), crescent and star, centred at (s, z)."""
    h = w * 2 / 3
    x0, y0, x1, y1 = C.rect(s - w / 2, s + w / 2, z - h / 2, z + h / 2)
    W, H = int(x1 - x0), int(y1 - y0)
    im = Image.new('RGB', (W * 4, H * 4), (227, 10, 23))
    dd = ImageDraw.Draw(im)
    G = H * 4
    cx, cy = 0.5 * G, 0.5 * G           # outer crescent centre at 1/2 G from the hoist
    ro = 0.25 * G
    dd.ellipse([cx - ro, cy - ro, cx + ro, cy + ro], fill=(255, 255, 255))
    ci = cx + 0.0625 * G
    ri = 0.2 * G
    dd.ellipse([ci - ri, cy - ri, ci + ri, cy + ri], fill=(227, 10, 23))
    sx = cx + 0.333 * G + 0.0625 * G * 0 - 0.02 * G
    rs = 0.125 * G
    pts = []
    for k in range(10):
        a = -math.pi / 2 + k * math.pi / 5 + math.pi / 2 * 0
        r = rs if k % 2 == 0 else rs * 0.382
        ang = math.radians(-90) + k * math.pi / 5 + math.radians(90) * 0
        pts.append((sx + r * math.cos(ang + math.pi / 2 * 0), cy + r * math.sin(ang)))
    # rotate star so one point faces the hoist (left)
    rot = [(sx + (px - sx) * math.cos(-math.pi / 2) - (py - cy) * math.sin(-math.pi / 2),
            cy + (px - sx) * math.sin(-math.pi / 2) + (py - cy) * math.cos(-math.pi / 2)) for px, py in pts]
    dd.polygon(rot, fill=(255, 255, 255))
    im = im.resize((W, H), Image.LANCZOS)
    if C.side > 0:
        im = im.transpose(Image.FLIP_LEFT_RIGHT).transpose(Image.FLIP_LEFT_RIGHT)   # flags read hoist-first
    C.img.paste(im, (int(x0), int(y0)))


def between_windows():
    """Stations of the frames: midway between the cabin windows, continued fore and aft at the frame pitch of 0.533 m."""
    w = sorted(LY.CABIN_WINDOWS + LY.EXIT_WINDOWS)
    mid = [(a + b) / 2 for a, b in zip(w, w[1:]) if b - a < 0.7]
    return sorted(mid + list(np.arange(mid[0] - 0.533, 1.4, -0.533)) + list(np.arange(mid[-1] + 0.533, 36.9, 0.533)))


JOINTS = (6.42, 8.57, 12.89, 16.23, 21.06, 24.28, 28.0, 31.2, 33.4, 35.4)      # section and skin joints (estimate, snapped to frames)
LAPS = (24, 62, 97, 121, 150)                                                   # lengthwise lap joints, degrees from the top (estimate)


def fuselage():
    """Paint of both side canvases on the two rows of the sheet (layout.fus_uv), with weathering."""
    W = H = 4096
    sides = {-1: draw_fuselage_side(-1), 1: draw_fuselage_side(+1)}
    col, S, P, Z = (np.empty((H, W) + q, np.float32) for q in ((3,), (), (), ()))
    for rear, y0 in ((0, 0), (1, H // 2)):
        for y in range(y0, y0 + H // 2, 256):
            acc = 0
            for dx, dy in ((0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)):         # four samples a pixel: smooth lettering
                u, v = np.meshgrid((np.arange(W) + dx) / W, 1 - (np.arange(y, y + 256) + dy) / H)
                s, phi = LY.fus_sp(u, v, rear)
                phi = np.clip(phi, -math.pi, math.pi)
                _, z = LY.surface(np.clip(s, 0, LY.L_FUS), np.mod(phi, 2 * math.pi))
                q = np.empty(s.shape + (3,), np.float32)
                for side, C in sides.items():
                    m = (phi < 0) == (side < 0)
                    at = [(Z1 - z[m]) * PPM, (s[m] - S0) * PPM if side < 0 else (S1 - s[m]) * PPM]
                    a = np.asarray(C.img)
                    for k in range(3):
                        q[..., k][m] = ndimage.map_coordinates(a[..., k], at, order=1, mode='nearest', output=np.float32)
                acc = acc + q / 4
            col[y:y + 256], S[y:y + 256], P[y:y + 256], Z[y:y + 256] = acc, s, phi, z
    # weathering: grime on the lower half with streaks along the airflow, soot at the tail cone, drains
    up = lambda n: np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), dtype=np.float32) / 255
    soft, streak = up(noise(H // 8, W // 8, 24, seed=1)), up(noise(H // 4, W // 64, 6, seed=2, octaves=3))
    low = np.clip((-Z - 0.5) / 1.5, 0, 1)
    dirt = low * (0.035 + 0.07 * soft + 0.08 * np.clip(streak - 0.45, 0, 1)) + 0.02 * soft
    for s0, phi0, w, a in ((26.0, 3.05, 0.05, 0.30), (9.2, 3.05, 0.04, 0.22), (23.9, 2.75, 0.10, 0.14), (28.6, -2.5, 0.05, 0.16)):
        k = np.clip(S - s0, 0, None)
        dirt += a * np.exp(-((P - phi0) / (w + 0.012 * k)) ** 2) * np.clip(k / 0.2, 0, 1) * np.exp(-k / 3.0)
    dirt = np.clip(dirt, 0, 0.8)[..., None]
    soot = (np.clip((S - 35.2) / 2.2, 0, 1) ** 1.5 * (0.55 + 0.3 * soft) * getattr(LIV, 'TAIL_SOOT', 0.55))[..., None]
    col = col * (1 - dirt) + np.float32((96, 88, 76)) * dirt
    col = col * (1 - soot) + np.float32((35, 33, 30)) * soot
    rough = np.asarray(Image.fromarray((0.25 + 0.09 * soft + 0.10 * low + 0.25 * soot[..., 0] / 0.55).astype(np.float32)).resize((1024, 1024), Image.BOX))
    fuselage_detail(Image.fromarray(col.clip(0, 255).astype(np.uint8)), rough)


def fuselage_detail(base, rough):
    """Joints, rivets, windows, doors, panels and stencils over the painted fuselage; the same in every livery."""
    o = Overlay(base, None, height=True)
    gloss = Image.new('L', (1024, 1024), 0)
    gd = ImageDraw.Draw(gloss)
    seam, soft, gap, ink = (108, 112, 118), (138, 142, 148), (44, 46, 50), (70, 72, 76)
    red = (196, 30, 32)
    A = lambda pts, side: [(s, float(LY.phi_at(s, z, side))) for s, z in pts]           # (station, height) -> (station, angle)

    def box(s0, s1, z0, z1, r=0.02):
        """Rounded rectangle, straight edges with a point every 6 cm."""
        q = []
        for cx, cz, a0 in ((s1 - r, z1 - r, 0), (s0 + r, z1 - r, 90), (s0 + r, z0 + r, 180), (s1 - r, z0 + r, 270)):
            q += [(cx + r * math.cos(math.radians(a)), cz + r * math.sin(math.radians(a))) for a in np.linspace(a0, a0 + 90, 7)]
        q.append(q[0])
        out = []
        for (a, b), (c, d) in zip(q, q[1:]):
            n = max(1, int(math.hypot(c - a, d - b) / 0.06))
            out += [(a + (c - a) * k / n, b + (d - b) * k / n) for k in range(n)]
        return out

    def clear(pts, side):
        """Take the joints away under a door."""
        q = [o.P(*p) for p in A(pts, side)]
        o.d.polygon(q, fill=(0, 0, 0, 0))
        o.hd.polygon(q, fill=128)

    def dent(pts, side, depth):
        o.hd.polygon([o.P(*p) for p in A(pts, side)], fill=128 - depth)

    def text(s, z, side, txt, cap, c=ink, index=1, a=235):
        """One line of lettering centred on (s, z), capitals `cap` metres high."""
        kx, ky = o.W / LY.FUS_SPAN, o.H * (0.5 - 2 * LY.FUS_PAD) / (2 * math.pi * 2.02)          # pixels per metre
        f = font(FONT_HN, 64, index)
        x0, y0, x1, y1 = f.getbbox(txt)
        m = Image.new('L', (x1 - x0 + 4, y1 - y0 + 4), 0)
        ImageDraw.Draw(m).text((2 - x0, 2 - y0), txt, font=f, fill=a)
        q = cap / (64 * 0.714)
        m = m.resize((max(1, round(m.width * q * kx)), max(1, round(m.height * q * ky))), Image.LANCZOS)
        if side > 0:
            m = m.transpose(Image.ROTATE_180)
        x, y = o.P(*A([(s, z)], side)[0])
        o.ov.paste(Image.new('RGBA', m.size, (*c, 255)), (round(x - m.width / 2), round(y - m.height / 2)), m)

    def window(s, z, side, w, h, shade=0.0):
        """Pane behind a rubber seal in its light frame; shade: part of the height covered by the blind."""
        r = lambda k: ring(s, z, w / 2 + k, h / 2 + k, n=40, k=3.0)
        o.poly(A(r(0.026), side), (205, 208, 211), (150, 154, 160), 1.0)
        o.poly(A(r(0.004), side), (52, 55, 60))
        o.poly(A(r(-0.010), side), (24, 27, 33))
        o.poly(A([(a, b) for a, b in r(-0.030)], side), None, (78, 80, 84), 1.4, 150)                    # inner pane's edge
        if shade > 0:
            q = [(a, max(b, z + h / 2 - 0.02 - shade * (h - 0.04))) for a, b in r(-0.022)]
            o.poly(A(q, side), (158, 158, 154))
            o.line(A(sorted(q, key=lambda p: p[1])[:2], side), (96, 96, 96), 1.0)
        dent(r(0.004), side, 60)
        q = [o.P(*p) for p in A(r(-0.004), side)]
        gd.polygon([(x * 1024 / o.W, y * 1024 / o.H) for x, y in q], fill=255)

    def panel(s, z, w, h, side, latches=2, deep=45):
        q = box(s - w / 2, s + w / 2, z - h / 2, z + h / 2, 0.018)
        o.poly(A(q, side), None, seam, 1.4, 190, deep=deep)
        for k in range(latches):
            x = s - w / 2 + (k + 1) * w / (latches + 1)
            o.poly(A(box(x - 0.018, x + 0.018, z - h / 2 + 0.02, z - h / 2 + 0.045, 0.004), side), None, seam, 1.0, 170)

    def dashes(s, z, side, r, n=10):
        """Red broken ring around a probe."""
        for k in range(n):
            a = np.linspace(k, k + 0.45, 5) * 2 * math.pi / n
            o.line(A([(s + r * math.cos(t), z + r * math.sin(t)) for t in a], side), red, 3.0)

    frames = between_windows()
    for rear in (0, 1):
        o.P = lambda s, phi, rear=rear: (lambda q: (float(q[0]) * o.W, (1 - float(q[1])) * o.H))(LY.fus_uv(s, phi, rear))
        rad = math.radians
        # ---- frames and joints with their rivets
        around = np.linspace(-math.pi, math.pi, 90)
        for f in frames:
            o.dots([(f, p) for p in np.arange(-3.10, 3.12, 0.030)], soft, 0.75, 34, deep=5)
        for f in JOINTS:
            f = min(frames, key=lambda q: abs(q - f))
            o.line([(f, p) for p in around], seam, 1.3, 135, deep=34)
            for d in (-0.022, 0.022):
                o.dots([(f + d, p) for p in np.arange(-3.12, 3.12, 0.018)], soft, 0.75, 75, deep=8)
        for a in LAPS:
            for p in (rad(a), -rad(a)):
                x = np.arange(3.0, 36.4, 0.4)
                o.line([(s, p) for s in x], seam, 1.2, 100, deep=26)
                for d in (-0.012, 0.012):
                    o.dots([(s, p + d) for s in np.arange(3.0, 36.4, 0.045)], soft, 0.75, 45, deep=6)
        # ---- radome: joint with its screws, lightning strips
        o.line([(1.25, p) for p in around], gap, 2.0, 200, deep=60)
        o.dots([(1.285, p) for p in np.arange(-3.12, 3.12, 0.05)], ink, 0.9, 150, deep=14)
        for p in np.arange(-157.5, 180, 45):
            o.line([(s, rad(p)) for s in np.linspace(0.22, 1.20, 12)], (150, 152, 154), 1.5, 210, deep=-14)
        for side in (-1, 1):
            # ---- cabin windows, stencils
            for s in LY.CABIN_WINDOWS:
                window(s, LY.WIN_Z, side, LY.WIN_W, LY.WIN_H, LY.BLINDS[s, side])
            for name, sc, w, zb, zt, on, r in LY.DOORS:
                if side not in on:
                    continue
                q = box(sc - w / 2, sc + w / 2, zb, zt, r)
                clear(q, side)
                cargo = name.startswith('cargo')
                if not cargo:                                        # contrasting band around the exits
                    o.poly(A(box(sc - w / 2 - 0.028, sc + w / 2 + 0.028, zb - 0.028, zt + 0.028, r + 0.028), side), None, (128, 132, 138), 8.0, 210)
                o.poly(A(q, side), None, gap, 2.6, 235, deep=80)
                rivet = [p for k, p in enumerate(box(sc - w / 2 + 0.035, sc + w / 2 - 0.035, zb + 0.035, zt - 0.035, r))]
                o.dots(A(rivet, side), soft, 0.8, 80, deep=8)
                if name.startswith('door'):
                    o.poly(A(box(sc - w / 2 - 0.09, sc + w / 2 + 0.09, zb - 0.115, zb - 0.05, 0.02), side), (92, 94, 98), gap, 1.2)      # sill plate
                    window(sc, 0.74, side, 0.19, 0.24)
                    h = sc + 0.21
                    o.poly(A(box(h - 0.075, h + 0.075, 0.40, 0.50, 0.012), side), (214, 216, 218), ink, 1.5, 235, deep=50)
                    o.poly(A(box(h - 0.06, h + 0.06, 0.437, 0.465, 0.008), side), (150, 153, 157), ink, 1.0)
                    o.poly(A(box(sc - 0.30, sc - 0.17, 0.62, 0.86, 0.008), side), (236, 236, 234), ink, 0.9, 235)              # operating placard
                    for k in range(5):
                        o.line(A([(sc - 0.285, 0.83 - 0.035 * k), (sc - 0.19, 0.83 - 0.035 * k)], side), red if k == 0 else ink, 1.4, 200)
                    text(sc, 1.13, side, 'EXIT', 0.05, red)
                    o.poly(A(ring(sc + 0.24, 0.30, 0.03, 0.03, n=20), side), (232, 196, 40), ink, 1.0)
                    text(sc, zb + 0.10, side, 'CAUTION  SLIDE ARMED', 0.022, red)
                elif cargo:
                    o.line(A([(sc - w / 2 + 0.04, zt - 0.055), (sc + w / 2 - 0.04, zt - 0.055)], side), seam, 1.6, 200, deep=40)
                    for s in np.arange(sc - w / 2 + 0.12, sc + w / 2 - 0.08, 0.155):
                        o.line(A([(s, zt - 0.055), (s, zt)], side), seam, 1.2, 150)                                                   # piano hinge
                        o.poly(A(box(s - 0.022, s + 0.022, zb + 0.03, zb + 0.10, 0.006), side), None, seam, 1.2, 170)                 # latch covers
                    o.poly(A(box(sc - 0.13, sc + 0.13, zb + 0.19, zb + 0.29, 0.012), side), (212, 214, 216), ink, 1.4, 235, deep=50)
                    o.line(A([(sc - 0.09, zb + 0.24), (sc + 0.09, zb + 0.24)], side), ink, 3.0)
                    for d in (-0.30, 0.30):
                        o.poly(A(box(sc + d - 0.07, sc + d + 0.07, zt - 0.20, zt - 0.10, 0.012), side), None, seam, 1.3, 180, deep=40)
                    text(sc - 0.34, zb + 0.24, side, 'PUSH', 0.028)
                    text(sc + 0.36, zb + 0.24, side, 'PULL', 0.028)
                else:
                    window(sc, LY.WIN_Z, side, LY.WIN_W, LY.WIN_H)
                    text(sc, 0.40, side, 'EXIT', 0.045, red)
                    o.poly(A(box(sc - 0.055, sc + 0.055, 0.93, 0.99, 0.01), side), (222, 224, 226), red, 1.6)
                    text(sc, 0.27, side, 'PUSH TO OPEN', 0.018)
            # ---- probes: broken rings, the square plate of the angle-of-attack vane (stations as in details.PROBES)
            import details_layout as DL
            for s, z in DL.RINGED:
                dashes(s, z, side, 0.15)
            s, z = DL.AOA
            o.poly(A(box(s - 0.085, s + 0.085, z - 0.095, z + 0.095, 0.008), side), (72, 74, 78), ink, 1.2)
            # ---- service panels and stencils
            for s, z, w, h in ((3.62, -1.38, 0.36, 0.26), (6.30, -1.55, 0.42, 0.28), (25.0, -1.60, 0.40, 0.28), (30.6, -0.98, 0.34, 0.24)) + \
                    (((28.9, -1.25, 0.46, 0.34), (10.15, -1.55, 0.32, 0.24)) if side < 0 else ((24.55, -1.35, 0.42, 0.30), (31.6, -0.55, 0.30, 0.22))):
                panel(s, z, w, h, side)
                text(s, z + 0.03, side, 'SERVICE', 0.022)
            text(5.92, -0.72, side, 'STATIC PORTS  KEEP CLEAR', 0.020, red)
            text(20.4, 1.46, side, 'NO STEP', 0.03, a=170)
            for s in (4.40, 33.3):
                text(s, -1.05 if s < 9 else 0.35, side, 'HOIST POINT', 0.022)
                o.poly(A(ring(s, (-1.13 if s < 9 else 0.27), 0.028, 0.028, n=20), side), None, ink, 1.3, 220)
            # drain holes
            for s in np.arange(6.8, 27.5, 1.6):
                o.dots(A([(s, -1.93)], side), ink, 2.0, 150)
    out = o.flat()
    save_jpg(Image.fromarray(out.clip(0, 255).astype(np.uint8)), 'fuselage_color.jpg', q=91)
    g = np.asarray(gloss, dtype=np.float32) / 255
    rough = rough * (1 - g) + 0.05 * g
    save_png(Image.fromarray((np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1) * 255).clip(0, 255).astype(np.uint8)), 'fuselage_orm.png')
    save_png(o.normal((2048, 2048), 1.5), 'fuselage_normal.png')


# ================================================================================================ wing / HT
def wing():
    """Wing sheet (wing_layout.sheet_u / sheet_v): leading edge in the middle row, upper surface above, lower below."""
    import wing_layout as WL
    W, H = 4096, 4096
    PM = W / (WL.U_Y1 - WL.U_Y0)                                    # pixels per metre along the span (238)
    UP, LO = True, False
    PX = lambda y, x, up: (WL.sheet_u(y), 1 - float(WL.sheet_v(x, up)))              # chord fraction of the layout
    PS = lambda y, s, up: PX(y, float(WL.unwarp(y, s)), up)                          # station (metres)
    top, low, bare = (186, 190, 194), (198, 201, 203), (188, 190, 193)
    img = Image.new('RGB', (W, H), top)
    d = ImageDraw.Draw(img)
    d.rectangle([0, H // 2, W, H], fill=low)
    met = Image.new('L', (W, H), 0)
    md = ImageDraw.Draw(met)
    r0, r1 = PX(9, 0.052, UP)[1] * H, PX(9, 0.045, LO)[1] * H
    for q, c in ((d, bare), (md, 255)):                             # bare metal leading edge
        q.rectangle([0, r0, W, r1], fill=c)
    base = np.asarray(img, dtype=np.float32)
    # weathering: soft patches, and streaks along the chord
    big = noise(H // 8, W // 8, 26, seed=5)
    streak = np.asarray(Image.fromarray((noise(H // 64, W // 2, 7, seed=11, octaves=2) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), dtype=np.float32) / 255
    big = np.asarray(Image.fromarray((big * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), dtype=np.float32) / 255
    base *= (0.965 + 0.05 * big + 0.03 * (streak - 0.5))[..., None]
    o = Overlay(Image.fromarray(base.clip(0, 255).astype(np.uint8)), lambda f, y, v, up: f(y, v, up), height=True)
    seam, soft, black = (92, 96, 102), (128, 132, 138), (34, 36, 39)
    cols = lambda y, a, b, up, n=24: [(PX, y, x, up) for x in np.linspace(a, b, n)]
    row = lambda x, a, b, up: [(PX, a, x, up), (PX, b, x, up)]

    def chord(y):
        return float(LY.wing_te(y)) - LY.wing_le(y)

    def rivets(x, a, b, up, step=0.045):
        o.dots([(PX, y, x, up) for y in np.arange(a, b, step)], soft, 0.9, 70, deep=10)

    def shape(y, s, ry, rs, up, k=2.0, **kw):
        o.poly([(PS, py, ps, up) for py, ps in ring(y, s, ry, rs, n=36, k=k)], **kw)
    for up in (UP, LO):
        for x in (0.165, 0.60):                                     # front and rear spar
            o.line(row(x, 1.9, 16.2, up), seam, 1.4, 150, deep=60)
            for dx in (-0.006, 0.006):
                rivets(x + dx, 2.0, 16.2, up)
        for y in (4.70, 8.95, 13.1):                                # skin splices
            o.line(cols(y, 0.165, 0.60, up), seam, 1.6, 150, deep=60)
        for k, y in enumerate(np.arange(2.25, 16.2, 0.60)):         # ribs
            n = int(chord(y) * 0.435 / 0.06)
            o.dots([(PX, y, x, up) for x in np.linspace(0.17, 0.595, n)], soft, 0.8, 36, deep=6)
        for a, b in WL.SLATS:
            for y in (a, b):
                o.line(cols(y, 0.0, WL.XS if up else 0.075, up), black, 2.2, 190, deep=70)
            o.line(row(WL.XS if up else 0.075, a, b, up), black, 2.2, 200, deep=70)
            for y in (a + 0.22 * (b - a), a + 0.78 * (b - a)):      # track doors
                o.poly([(PX, y + q, x, up) for q, x in ((-0.05, 0.05), (0.05, 0.05), (0.05, 0.118), (-0.05, 0.118))] if up else
                       [(PX, y + q, x, up) for q, x in ((-0.07, 0.078), (0.07, 0.078), (0.07, 0.112), (-0.07, 0.112))], None, seam, 1.4, 130, deep=40)
        a, b = WL.AILERON
        for y in (a, b):
            o.line(cols(y, WL.X_AIL, 1.0, up), black, 2.4, 200, deep=70)
        o.line(row(WL.X_AIL, a, b, up), black, 2.4, 200, deep=70)
        rivets(WL.X_AIL + 0.03, a, b, up, 0.05)
        for a, b in WL.FLAPS:
            for y in (a, b):
                o.line(cols(y, WL.X_SHROUD if up else WL.X_FL_LOW, 1.0, up), black, 2.6, 200, deep=70)
            for x in (0.90, 0.968):
                rivets(x, a, b, up, 0.05)
            for y in np.arange(a + 0.7, b - 0.3, 0.8):
                o.dots([(PX, y, x, up) for x in np.linspace(0.87, 0.965, 9)], soft, 0.8, 36, deep=6)
    # ---- upper surface
    for a, b in WL.SPOILERS:
        o.poly([(PX, a, WL.X_SP0, UP), (PX, b, WL.X_SP0, UP), (PX, b, WL.X_SP1, UP), (PX, a, WL.X_SP1, UP)], (176, 180, 185), black, 2.4, 235, deep=70)
        for x in (WL.X_SP0 + 0.012, WL.X_SP1 - 0.010):
            rivets(x, a + 0.05, b - 0.03, UP, 0.05)
    o.line(row(WL.X_SHROUD, 2.0, 12.4, UP), black, 2.6, 200, deep=60)
    # black limits of the walkway along both spars (wing.WALKWAY)
    for x in (0.178, 0.588):
        o.line(row(x, 2.1, 12.55, UP), black, 16.0, 235)
    o.line(cols(12.55, 0.178, 0.588, UP), black, 9.0, 235)
    for a, b in WL.FLAPS:                                           # print of the shroud seal on the flap
        o.line(row(0.882, a + 0.03, b - 0.03, UP), (104, 104, 104), 9, 105)
    shape(12.95, LY.wing_le(12.95) + 0.36 * chord(12.95), 0.075, 0.075, UP, fill=(150, 154, 159), line=seam, w=1.6, deep=50)
    for y in np.arange(2.7, 15.8, 1.45):
        shape(y, LY.wing_le(y) + 0.142 * chord(y), 0.09, 0.045, UP, k=6, line=seam, w=1.3, a=150, deep=40)
    # ---- lower surface: tank covers with their screws, fuel drains, vent
    for x0, off in ((0.285, 0.0), (0.455, 0.30)):
        for y in np.arange(2.55 + off, 15.3, 0.60 if x0 < 0.4 else 1.20):
            if chord(y) * 0.13 < 0.22 and x0 > 0.4:
                continue
            s = LY.wing_le(y) + x0 * chord(y)
            ry, rs = 0.205, min(0.115, chord(y) * 0.055)
            shape(y, s, ry, rs, LO, k=2.6, line=seam, w=1.8, a=175, deep=60)
            o.dots([(PS, py, ps, LO) for py, ps in ring(y, s, ry * 0.88, rs * 0.84, n=22, k=2.6)], soft, 0.9, 120, deep=30)
    for y, x in ((3.4, 0.37), (6.9, 0.37), (9.6, 0.38), (13.4, 0.38)):
        s = LY.wing_le(y) + x * chord(y)
        shape(y, s, 0.030, 0.030, LO, fill=(70, 72, 76), line=black, w=1.4, deep=60)
        for k in range(7):
            o.line([(PS, y + 0.012 * (k - 3), s + 0.03, LO), (PS, y + 0.02 * (k - 3), s + 0.45 + 0.09 * ((k * 5) % 7), LO)], (112, 98, 78), 4, 26)
    y, s = 14.35, LY.wing_le(14.35) + 0.36 * chord(14.35)           # NACA tank vent
    o.poly([(PS, y, s - 0.16, LO), (PS, y + 0.02, s - 0.04, LO), (PS, y + 0.055, s + 0.10, LO), (PS, y - 0.055, s + 0.10, LO), (PS, y - 0.02, s - 0.04, LO)], (40, 42, 45), seam, 1.4, deep=60)
    o.line(row(WL.X_FL_LOW, 2.0, 12.4, LO), black, 2.6, 210, deep=60)
    # ---- flap-track fairings and plain colours in the strip inside the fuselage
    u0, u1, v0, v1 = WL.FTF_UV
    F = lambda j, t, _: (u0 + (u1 - u0) * j, 1 - (v0 + (v1 - v0) * t))
    o.poly([(F, -0.06, -0.06, 0), (F, 1.06, -0.06, 0), (F, 1.06, 1.06, 0), (F, -0.06, 1.06, 0)], (199, 201, 203))
    for t in (0.16, 0.30, 0.70, 0.84):
        o.line([(F, 0, t, 0), (F, 1, t, 0)], seam, 2.0, 170, deep=60)
    for t in np.linspace(0.03, 0.97, 60):
        o.dots([(F, j, t, 0) for j in (0.27, 0.73)], soft, 0.9, 110)
    for j in (0.38, 0.62):
        o.poly([(F, j - 0.05, 0.42, 0), (F, j + 0.05, 0.42, 0), (F, j + 0.05, 0.54, 0), (F, j - 0.05, 0.54, 0)], None, seam, 1.6, 170, deep=50)
    for k in range(12):
        o.line([(F, 0.40 + 0.018 * k, 0.45 + 0.02 * ((k * 5) % 7), 0), (F, 0.40 + 0.018 * k, 0.9, 0)], (92, 84, 72), 5, 34)
    sw = dict(metal=(178, 180, 183), primer=(92, 96, 90), grey=(204, 206, 207), dark=(50, 52, 55), black=(17, 17, 18), edge=(122, 125, 130))
    for n, (u, v) in WL.SWATCH.items():
        x0, x1, y0, y1 = 0, 0.0585 * W, (1 - v - 0.028) * H, (1 - v + 0.028) * H
        o.d.rectangle([x0 * 2, y0 * 2, x1 * 2, y1 * 2], fill=(*sw[n], 255))
        md.rectangle([x0, y0, x1, y1], fill=255 if n == 'metal' else 0)
    arr = o.flat()
    # exhaust soot under the wing and flaps behind the engines (y ~ 5.75), grime towards the trailing edge
    yy = WL.U_Y0 + (np.arange(W) + 0.5) / PM
    rows = (np.arange(H) + 0.5) / H
    aft = np.clip((rows - 0.80) / 0.2, 0, 1) * (rows > 0.5)
    soot = (np.exp(-((yy - LY.ENG_Y) / 0.8) ** 2)[None, :] * aft[:, None] * 0.20 + 0.05 * aft[:, None] * streak) * (yy > 1.9)[None, :]
    arr = arr * (1 - soot[..., None]) + np.array([46, 42, 38]) * soot[..., None]
    save_jpg(Image.fromarray(arr.clip(0, 255).astype(np.uint8)), 'wing_color.jpg', q=90)
    size = (256, 256)                                               # slow changes only: a larger sheet is noise to the encoder
    metal = np.asarray(met.resize(size, Image.BOX), dtype=np.float32) / 255
    rough = 0.40 + 0.05 * np.asarray(Image.fromarray(big).resize(size, Image.BOX)) - 0.06 * metal
    orm = np.stack([np.ones_like(rough), rough, metal * 0.85], -1)
    save_png(Image.fromarray((orm * 255).clip(0, 255).astype(np.uint8)), 'wing_orm.png')
    save_png(o.normal((2048, 2048), 1.6), 'wing_normal.png')


def htail():
    """Tailplane sheet: u = (|y| - 0.6) / 6; upper surface in the upper half, lower below, the leading edges meeting in the middle."""
    W, H = 1024, 2048
    P = lambda y, s, up: ((y - 0.6) / 6.0, 0.5 - 0.5 * (s - 31.6) / 5.6 if up else 0.5 + 0.5 * (s - 31.6) / 5.6)
    le = lambda y: 32.11 + 0.7235 * (y - 1.35)
    te = lambda y: 35.70 + 0.22 * (y - 1.34)
    at = lambda y, x: le(y) + x * (te(y) - le(y))
    hinge = lambda y: at(y, float(np.interp(y, [1.35, 6.225], [0.70, 0.62])))
    big = np.asarray(Image.fromarray((noise(H // 8, W // 8, 22, seed=9) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), dtype=np.float32) / 255
    base = np.empty((H, W, 3), np.float32)
    base[:H // 2], base[H // 2:] = (190, 194, 197), (197, 200, 202)
    base *= (0.97 + 0.04 * big)[..., None]
    o = Overlay(Image.fromarray(base.clip(0, 255).astype(np.uint8)), P)
    seam, soft = (92, 96, 102), (126, 130, 136)
    ys = np.linspace(0.8, 6.2, 50)
    for up in (True, False):
        o.poly([(y, le(y) - 0.03, up) for y in ys] + [(y, at(y, 0.075), up) for y in ys[::-1]], (194, 196, 198))     # bare leading edge
        o.line([(y, at(y, 0.075), up) for y in ys], seam, 1.4, 170)
        for x in (0.20, 0.47):
            o.line([(y, at(y, x), up) for y in ys], seam, 1.2, 130)
            o.dots([(y, at(y, x) + d, up) for y in np.arange(1.5, 6.1, 0.05) for d in (-0.025, 0.025)], soft, 0.7, 90)
        o.line([(y, hinge(y), up) for y in ys], (40, 42, 46), 3.0, 220)
        for y in (1.47, 6.03):
            o.line([(y, hinge(y), up), (y, te(y), up)], (40, 42, 46), 2.4, 210)
        for y in np.arange(1.75, 6.0, 0.42):
            o.dots([(y, s, up) for s in np.arange(at(y, 0.09), hinge(y) - 0.03, 0.06)], soft, 0.7, 70)
            o.dots([(y, s, up) for s in np.arange(hinge(y) + 0.05, te(y) - 0.03, 0.07)], soft, 0.7, 60)
        for y in (2.3, 3.6, 4.9):                                     # hinge brackets of the elevator
            o.poly([(y - 0.05, hinge(y) - 0.16, up), (y + 0.05, hinge(y) - 0.16, up), (y + 0.05, hinge(y), up), (y - 0.05, hinge(y), up)], None, seam, 1.3, 170)
        for y in (2.0, 2.9):
            o.poly([(a, b, up) for a, b in ring(y, at(y, 0.33), 0.11, 0.07, n=24, k=5)], None, seam, 1.3, 160)
    arr = o.flat()
    arr[-24:, :14] = (18, 18, 19)                                     # empennage.BLACK_TEXEL
    save_jpg(Image.fromarray(arr.clip(0, 255).astype(np.uint8)), 'htail_color.jpg', q=89)


def tail_detail():
    """Joints, hinge line and rivets over the painted fin; the same in every livery."""
    import empennage_layout as EL
    o = Overlay('tail_color.jpg', lambda s, z, right: ((0.39 * (1 - (s - 27.8) / 9.4)) if right else (0.40 + 0.39 * (s - 27.8) / 9.4), 1 - (z - 1.4) / 7.0))
    ink, dot = (12, 10, 12), (20, 16, 18)
    for r in (True, False):
        zz = np.linspace(2.40, 8.02, 30)
        o.line([(EL.fin_hinge(z), z, r) for z in zz], ink, 4.0, 190)
        for z in (2.40, 8.02):
            o.line([(EL.fin_hinge(z), z, r), (EL.fin_te(z), z, r)], ink, 3.0, 190)
        for f in (0.10, 0.42):                                        # leading edge joint, front spar
            q = [(EL.fin_le(z) + f * (EL.fin_te(z) - EL.fin_le(z)), z, r) for z in np.linspace(3.4, 7.8, 30)]
            o.line(q, ink, 1.8, 90)
        o.line([(EL.fin_le(7.72) + 0.02, 7.72, r), (EL.fin_hinge(7.72), 7.72, r)], ink, 1.8, 110)
        for z in np.arange(2.75, 7.7, 0.45):
            le, h, te = EL.fin_le(z), EL.fin_hinge(z), EL.fin_te(z)
            if z > 3.3:
                o.dots([(s, z, r) for s in np.arange(le + 0.12 * (te - le), h - 0.05, 0.07)], dot, 1.0, 70)
            o.dots([(s, z, r) for s in np.arange(h + 0.08, te - 0.05, 0.08)], dot, 1.0, 60)
        for z in (3.2, 4.7, 6.2, 7.4):                                # rudder hinge fairings
            h = EL.fin_hinge(z)
            o.poly([(h - 0.20, z - 0.05, r), (h, z - 0.05, r), (h, z + 0.05, r), (h - 0.20, z + 0.05, r)], None, ink, 1.6, 120)
        for s, z, a, b in ((33.0, 2.75, 0.28, 0.17), (32.2, 2.65, 0.20, 0.14), (33.4, 4.0, 0.16, 0.12)):
            o.poly([(x, y, r) for x, y in ring(s, z, a, b, n=28, k=5)], None, ink, 1.6, 120)
    o.save(q=90)


# ================================================================================================ tail (fin + sharklets)
def tail():
    if hook('tail'):
        return LIV.tail(sys.modules[__name__])
    W, H = 4096, 2048
    img = Image.new('RGB', (W, H), BLUE)
    d = ImageDraw.Draw(img)
    # fin: u right face = 0.39 * (1 - su), left face = 0.40 + 0.39 * su, su = (s - 27.8) / 9.4 ; v = (z - 1.4) / 7.0
    def P(s, z, right):
        su = (s - 27.8) / 9.4
        u = 0.39 * (1 - su) if right else 0.40 + 0.39 * su
        return (u * W, (1 - (z - 1.4) / 7.0) * H)
    import empennage_layout as EL
    for right in (True, False):
        # orange sweep along the lower rear of the fin + a light-blue band
        sw = [(29.0, 1.4), (33.5, 1.4), (37.3, 3.6), (37.3, 4.4), (33.0, 2.25), (29.0, 2.05)]
        d.polygon([P(s, z, right) for s, z in sw], fill=BLUE2)
        sw2 = [(29.0, 2.05), (33.0, 2.25), (37.3, 4.4), (37.3, 4.75), (33.0, 2.50), (29.0, 2.28)]
        d.polygon([P(s, z, right) for s, z in sw2], fill=ORANGE)
        logo(img, P, right)
        # rudder hinge line + panel lines
        zz = np.linspace(2.38, 8.1, 20)
        d.line([P(33.77 + 0.416 * (z - 2.38), z, right) for z in zz], fill=(8, 26, 70), width=4)
        for z in (3.4, 4.6, 5.8, 7.0):
            d.line([P(EL.fin_le(z) + 0.25, z, right), P(33.77 + 0.416 * (z - 2.38) - 0.05, z, right)], fill=(10, 30, 80), width=2)
        # tip cap slightly darker, LE erosion (lighter)
        d.line([P(EL.fin_le(z), z, right) for z in np.linspace(3.4, 7.9, 30)], fill=(60, 80, 120), width=10)
    # sharklet region: u 0.80..0.99 ; v = 0.01 + 0.23 * h / 2.6 (+0.25 for the inboard face)
    sx0 = int(0.80 * W)
    d.rectangle([sx0, 0, W, H], fill=BLUE)
    for base in (0.0, 0.25):
        # orange tip band (top 20 %) and a thin white line
        v_top = 0.01 + 0.23 * 1.0 + base
        v_band = 0.01 + 0.23 * 0.80 + base
        y_top, y_band = (1 - v_top) * H, (1 - v_band) * H
        d.rectangle([sx0, y_top - 20, W, y_band], fill=ORANGE)
        d.rectangle([sx0, y_band, W, y_band + 10], fill=(245, 245, 245))
        # small sun logo
        cx, cy = (0.80 + 0.19 * (22.0 - 20.4) / 3.0) * W, (1 - (0.01 + 0.23 * 0.45 + base)) * H
        r = 55
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=ORANGE)
    arr = np.asarray(img, dtype=np.float32) * (0.985 + 0.03 * noise(H, W, 160, seed=11)[..., None])
    save_jpg(Image.fromarray(arr.clip(0, 255).astype(np.uint8)), 'tail_color.jpg', q=90)
    rough = 0.30 + 0.08 * noise(H // 2, W // 2, 90, seed=12)
    orm = np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1)
    save_png(Image.fromarray((orm * 255).astype(np.uint8)), 'tail_orm.png')


def logo(img, P, right):
    """'Gökyüzü' emblem on the fin: a rising orange sun cut by three white sky swooshes."""
    cs, cz = 34.25, 5.05
    R = 1.28
    x0, y0 = P(cs - R, cz + R, right)
    x1, y1 = P(cs + R, cz - R, right)
    bx0, bx1 = min(x0, x1), max(x0, x1)
    by0, by1 = min(y0, y1), max(y0, y1)
    Wb, Hb = int(bx1 - bx0), int(by1 - by0)
    k = 3
    em = Image.new('RGBA', (Wb * k, Hb * k), (0, 0, 0, 0))
    dd = ImageDraw.Draw(em)
    w, h = Wb * k, Hb * k
    # sun
    dd.ellipse([w * 0.18, h * 0.10, w * 0.82, h * 0.74], fill=ORANGE + (255,))
    # three swooshes (white) sweeping up and back
    for i, (off, th) in enumerate(((0.52, 0.075), (0.66, 0.06), (0.79, 0.05))):
        pts_top, pts_bot = [], []
        for t in np.linspace(0, 1, 60):
            x = w * (0.02 + 0.98 * t)
            yc = h * (off - 0.34 * t ** 1.6)
            tt = th * h * (0.25 + 0.75 * math.sin(math.pi * min(1, t * 1.15)))
            pts_top.append((x, yc - tt / 2))
            pts_bot.append((x, yc + tt / 2))
        dd.polygon(pts_top + pts_bot[::-1], fill=(250, 250, 252, 255))
    em = em.resize((Wb, Hb), Image.LANCZOS)
    if not right:
        pass
    # the emblem is designed for "nose on the left" (left face); mirror for the right face so the swooshes
    # always sweep backwards
    if right:
        em = em.transpose(Image.FLIP_LEFT_RIGHT)
    img.paste(em, (int(bx0), int(by0)), em)


# ================================================================================================ engines etc.
def nacelle():
    if hook('nacelle'):
        return LIV.nacelle(sys.modules[__name__])
    W, H = 2048, 1024
    img = Image.new('RGB', (W, H), BLUE)
    d = ImageDraw.Draw(img)
    # u = x / 3.7 (x from the top lip, aft), v = theta / 2pi (0 top, 0.25 right side)
    def P(x, th):
        return (x / 3.7 * W, (1 - th / (2 * math.pi)) * H)
    # orange ring at the nose cowl / fan cowl split and a thin white line
    d.rectangle([P(0.62, 0)[0], 0, P(0.72, 0)[0], H], fill=ORANGE)
    d.rectangle([P(0.72, 0)[0], 0, P(0.745, 0)[0], H], fill=(240, 240, 240))
    # panel lines: nose cowl / fan cowl / reverser splits, fan-cowl hinge (top) and latches (bottom)
    for x in (0.67, 2.25):
        d.line([P(x, 0)[0], 0, P(x, 0)[0], H], fill=(8, 22, 60), width=4)
    for th in (0.0, math.pi):
        y = P(0, th)[1]
        d.line([P(0.67, 0)[0], y - 1, P(3.62, 0)[0], y - 1], fill=(8, 22, 60), width=3)
    for x in (1.0, 1.35, 1.7, 2.05):
        xx, yy = P(x, math.pi)
        d.rectangle([xx - 14, yy - 5, xx + 14, yy + 5], fill=(6, 18, 50))
    # titles on both sides: rendered in metric proportions then squeezed into the (x, theta) UV aspect
    ppm_u = W / 3.7                                   # px per meter along the engine
    ppm_v = H / (2 * math.pi * 1.26)                  # px per meter around the nacelle
    f = font(FONT_AV, 200, 8)
    t = 'Gökyüzü'
    tw = f.getlength(t)
    big = Image.new('RGBA', (int(tw) + 20, 260), (0, 0, 0, 0))
    ImageDraw.Draw(big).text((10, 0), t, font=f, fill=(245, 245, 245, 255))
    big = big.crop(big.getbbox())
    h_m = 0.26
    w_m = h_m * big.size[0] / big.size[1]
    txt0 = big.resize((int(w_m * ppm_u), int(h_m * ppm_v)), Image.LANCZOS)
    for th, flip in ((math.pi / 2, True), (3 * math.pi / 2, False)):
        txt = txt0.rotate(180) if flip else txt0
        x, y = P(1.45, th)
        img.paste(txt, (int(x - txt.size[0] / 2), int(y - txt.size[1] / 2)), txt)
    arr = np.asarray(img, dtype=np.float32)
    # soot toward the aft end of the reverser sleeve
    uu = np.linspace(0, 1, W)[None, :]
    soot = np.clip((uu * 3.7 - 3.0) / 0.6, 0, 1) * 0.25
    arr = arr * (1 - soot[..., None])
    save_jpg(Image.fromarray(arr.clip(0, 255).astype(np.uint8)), 'nacelle_color.jpg', q=90)


def nacelle_detail():
    """What every LEAP-1A cowl carries whatever its paint: lip rivets, joints, latches, access doors, hoist points, stencils.
    Coordinates: x aft of the top lip, c = metres around the cowl from the top, + to the right (radius about 1.26)."""
    R = 1.26
    o = Overlay('nacelle_color.jpg', lambda x, c: (x / 3.7, (1 - c / R / (2 * math.pi)) % 1.0))
    C = 2 * math.pi * R
    seam, soft = (84, 88, 94), (128, 132, 138)
    # rivets: along the lip joint, both sides of the cowl joints
    for x, step, a in ((0.243, 0.030, 170), (0.258, 0.030, 120), (0.635, 0.045, 90), (0.705, 0.045, 90), (2.215, 0.045, 90), (2.285, 0.045, 90)):
        o.dots([(x, C * k / round(C / step)) for k in range(round(C / step))], soft, 1.3, a)
    for x in (0.67, 2.25):
        o.line([(x, 0), (x, C * 0.4999)], seam, 2.6)
        o.line([(x, C * 0.5001), (x, C * 0.9999)], seam, 2.6)
    for c in (0.10, -0.10):                                         # hinge line beside the pylon
        o.line([(0.67, c % C), (3.6, c % C)], seam, 2.0, 200)
    b = C / 2                                                       # split and latches along the bottom
    o.line([(0.67, b), (3.6, b)], seam, 2.6)
    for x in (0.86, 1.28, 1.70, 2.08, 2.42, 2.80, 3.20):
        o.poly(ring(x, b, 0.085, 0.030, k=6), (150, 154, 160), seam, 1.6)
        o.line([(x - 0.05, b), (x + 0.05, b)], (60, 62, 66), 2)
    for side in (1, -1):
        at = lambda c: (side * c) % C
        def door(x, c, w, h, k=7, a=210):
            o.poly([(px, at(pc)) for px, pc in ring(x, c, w / 2, h / 2, k=k, n=40)], None, seam, 1.8, a)
        door(1.42, 2.36, 0.22, 0.17)                                # oil fill / starter valve access
        o.poly(ring(1.37, at(2.36), 0.022, 0.030, k=5), soft)
        o.poly(ring(1.47, at(2.36), 0.022, 0.030, k=5), soft)
        door(1.88, 2.92, 0.34, 0.26)                                # pressure relief door
        door(0.46, 1.62, 0.15, 0.10)
        door(2.72, 1.05, 0.30, 0.30, k=2.0, a=130)                  # sleeve actuator covers
        door(2.72, 2.95, 0.30, 0.30, k=2.0, a=130)
        for x, c in ((0.80, 0.50), (2.12, 0.42), (2.45, 0.50)):     # hoist points
            o.poly(ring(x, at(c), 0.032), None, soft, 1.6)
            o.poly(ring(x, at(c), 0.011), soft)
        # stencils on the lower side of the fan cowl: keep-out figure, ear protection, latch note
        for i, x in enumerate((0.96, 1.16, 1.35)):
            c = 2.72
            if i == 1:
                o.poly(ring(x, at(c), 0.062), (250, 250, 250), (28, 30, 34), 2.2)
                o.poly(ring(x, at(c - 0.030), 0.013), (28, 30, 34))
                o.line([(x, at(c - 0.012)), (x, at(c + 0.022))], (28, 30, 34), 6)
                o.line([(x - 0.044, at(c + 0.044)), (x + 0.044, at(c - 0.044))], (196, 30, 34), 4)
            else:
                o.poly(ring(x, at(c), 0.055, 0.062, k=9), (250, 250, 250), (120, 124, 130), 1.4)
                for j in range(4):
                    o.line([(x - 0.040, at(c - 0.036 + 0.022 * j)), (x + (0.040 if j % 2 else 0.022), at(c - 0.036 + 0.022 * j))], (196, 30, 34) if j == 0 else (60, 64, 70), 2.4)
        o.poly(ring(1.10, at(2.52), 0.05, 0.010, k=8), (196, 30, 34))
        o.poly(ring(2.05, at(2.60), 0.045, 0.009, k=8), (70, 74, 80))
        # streaks behind the latches and the drain
        for j in range(26):
            x = 1.6 + 1.9 * ((j * 37) % 26) / 26
            c = b / 1.0 - 0.05 - 0.55 * ((j * 11) % 26) / 26
            o.line([(x, at(c)), (min(x + 0.18 + 0.35 * ((j * 7) % 13) / 13, 3.58), at(c - 0.004))], (96, 88, 78), 2.2, 26)
    o.save()


def liner():
    """Perforated sound-absorbing skin of the inlet and the bypass duct: one tile of 96 mm, holes 12 mm apart (engine.py)."""
    n, k = 128, 8
    img = Image.new('L', (n * k, n * k), 240)
    d = ImageDraw.Draw(img)
    p = n * k / 8
    for i in range(-1, 9):
        for j in range(-1, 9):
            x, y = (i + 0.75 + 0.5 * (j % 2)) * p, (j + 0.75) * p
            d.ellipse([x - 0.27 * p, y - 0.27 * p, x + 0.27 * p, y + 0.27 * p], fill=70)
    save_jpg(img.resize((n, n), Image.BOX), 'liner_color.jpg', q=92)


def spinner():
    """Black cone with the white comma that shows from outside that the fan turns."""
    W, H = 512, 512
    # drawn as seen from the front (metres), then looked up for every texel (u = length along the cone, v = angle)
    n = 1024
    face = Image.new('L', (n, n), 0)
    d = ImageDraw.Draw(face)
    for i in range(400):                                            # tail at the top, round the left side, thick end inside
        t = i / 399
        a = math.radians(62 + 430 * t)
        r = 0.098 * (1 - t) ** 0.75 + 0.030 * t
        w = 0.004 + 0.017 * min(t * 1.25, 1) ** 0.8
        x, y = ((-0.045 + r * math.cos(a)) / 0.84 + 0.5) * n, (0.5 - r * math.sin(a) / 0.84) * n
        q = w / 0.84 * n
        d.ellipse([x - q, y - q, x + q, y + q], fill=255)
    face = np.asarray(face.filter(ImageFilter.GaussianBlur(1.0)), dtype=np.float32) / 255
    prof = np.array([(0.52, 0.0), (0.53, 0.035), (0.57, 0.085), (0.66, 0.160), (0.78, 0.245), (0.92, 0.325), (1.02, 0.370),
                     (1.10, 0.395), (1.18, 0.40)])                   # engine.SPINNER
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]
    r = np.interp((np.arange(W) + 0.5) / W * run[-1], run, prof[:, 1])
    a = 2 * math.pi * (1 - (np.arange(H) + 0.5) / H)
    x, y = -r[None, :] * np.sin(a)[:, None], r[None, :] * np.cos(a)[:, None]
    m = ndimage.map_coordinates(face, [(0.5 - y / 0.84) * n, (0.5 + x / 0.84) * n], order=1, mode='constant')
    arr = 20 + (238 - 20) * m[..., None] * np.ones(3)
    save_jpg(Image.fromarray(arr.clip(0, 255).astype(np.uint8)), 'spinner_color.jpg', q=92)


def tire():
    W, H = 512, 256
    img = Image.new('RGB', (W, H), (18, 18, 19))
    d = ImageDraw.Draw(img)
    # u across the tyre section (0..1 sidewall-tread-sidewall), v around: worn grey tread, black sidewalls, raised lettering
    d.rectangle([0.33 * W, 0, 0.67 * W, H], fill=(44, 43, 43))
    for u in (0.15, 0.85):
        for a, n in ((0.04, 9), (0.40, 6), (0.62, 8)):
            for k in range(n):
                y = (a + 0.022 * k) * H
                d.rectangle([u * W - 8, y, u * W + 8, y + 3], fill=(33, 33, 34))
    arr = np.asarray(img, dtype=np.float32)
    arr += 10 * noise(H, W, 20, seed=3)[..., None]
    save_jpg(Image.fromarray(arr.clip(0, 255).astype(np.uint8)), 'tire_color.jpg', q=88)


def belly():
    """Belly fairing: u along it (s 10.6 .. 23.9), v around (0 right upper join, 0.5 bottom centre, 1 left upper join)."""
    W, H = 2048, 1024
    base = np.float32(getattr(LIV, 'BELLY_COLOR', BLUE))
    u, v = np.meshgrid((np.arange(W) + 0.5) / W, (np.arange(H) + 0.5) / H)
    S = LY.BF_S0 + u * (LY.BF_S1 - LY.BF_S0)
    soft = noise(H, W, 90, seed=4)
    streak = np.asarray(Image.fromarray((noise(H // 2, W // 32, 5, seed=8) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), dtype=np.float32) / 255
    mid = np.exp(-((v - 0.5) / 0.24) ** 2)
    bay = np.exp(-((S - 17.3) / 1.3) ** 2) * mid                                        # oil and dust round the gear bays, carried aft
    aft = np.clip((S - 18.2) / 0.3, 0, 1) * np.exp(-np.clip(S - 18.2, 0, None) / 3.0) * mid * np.clip(streak - 0.35, 0, 1) * 2
    dirt = np.clip(0.16 * bay + 0.24 * aft + 0.05 * soft + 0.05 * mid, 0, 0.5)[..., None]
    arr = base * (1 - dirt) + np.float32((66, 60, 52)) * dirt
    o = Overlay(Image.fromarray(arr.clip(0, 255).astype(np.uint8)), lambda s, v: ((s - LY.BF_S0) / (LY.BF_S1 - LY.BF_S0), v))
    seam, ink, screw = (84, 88, 94), (34, 35, 38), (96, 100, 106)
    vs = np.linspace(0.02, 0.98, 60)

    def rivets(pts):
        o.dots(pts, screw, 0.75, 150)
    for s in (12.0, 13.55, 15.0, 16.22, 18.33, 19.9, 21.35, 22.6):
        o.line([(s, v) for v in vs], seam, 1.3, 210)
        for d in (-0.035, 0.035):
            rivets([(s + d, v) for v in np.arange(0.03, 0.98, 0.0095)])
    for v in (0.13, 0.235, 0.36, 0.64, 0.765, 0.87):
        for a, b in ((10.9, 16.22), (18.33, 23.6)) if 0.3 < v < 0.7 else ((10.9, 23.6),):
            o.line([(a, v), (b, v)], seam, 1.3, 210)
            for d in (-0.0045, 0.0045):
                rivets([(s, v + d) for s in np.arange(a + 0.05, b, 0.07)])

    def hatch(s, v, w, h, c=seam, a=230):
        q = [(x, y) for x, y in ring(s, v, w / 2, h / 2, n=40, k=9)]
        o.poly(q, None, c, 1.4, a)
        rivets([(s + (x - s) * 0.93, v + (y - v) * 0.90) for x, y in q[::1]])
    for s, v, w, h in ((12.8, 0.30, 0.9, 0.075), (12.8, 0.70, 0.9, 0.075), (14.25, 0.43, 0.8, 0.09), (14.25, 0.57, 0.8, 0.09), (19.1, 0.30, 0.7, 0.07),
                       (19.1, 0.70, 0.7, 0.07), (20.6, 0.42, 0.7, 0.08), (20.6, 0.58, 0.7, 0.08), (22.0, 0.5, 0.6, 0.09)):
        hatch(s, v, w, h)
    for side in (0.5 - 0.235, 0.5 + 0.235):                                             # ram air inlet and outlet of the air conditioning packs
        up = 1 if side < 0.5 else -1
        o.poly([(12.15, side + 0.03 * up), (12.55, side + 0.045 * up), (12.55, side - 0.0 * up), (12.15, side + 0.015 * up)], (22, 23, 25), ink, 1.4)
        o.poly([(15.25, side + 0.05 * up), (15.75, side + 0.05 * up), (15.75, side + 0.01 * up), (15.25, side + 0.01 * up)], (40, 41, 44), ink, 1.4)
        for x in np.arange(15.31, 15.75, 0.06):
            o.line([(x, side + 0.047 * up), (x, side + 0.013 * up)], (120, 122, 126), 1.6)
    M = LY.MAIN_DOOR                                                                    # gap of the main gear doors
    for sg in (-1, 1):
        q = [(s, LY.belly_uv(s, sg * y)[1]) for s, y in [(M['s0'], y) for y in np.linspace(M['y_hinge'], M['y_out'], 20)] +
             [(s, M['y_out']) for s in np.linspace(M['s0'], M['s1'], 20)] + [(M['s1'], y) for y in np.linspace(M['y_out'], M['y_hinge'], 20)] +
             [(s, M['y_hinge']) for s in np.linspace(M['s1'], M['s0'], 20)]]
        o.poly(q, None, ink, 3.4, 255)
    for s, v in ((11.4, 0.5), (18.7, 0.46), (18.7, 0.54), (23.2, 0.5)):
        o.dots([(s, v)], ink, 2.4)
    save_jpg(Image.fromarray(o.flat().clip(0, 255).astype(np.uint8)), 'belly_color.jpg', q=90)


def lod_textures():
    sizes = {'fuselage_color.jpg': (1024, 1024), 'wing_color.jpg': (1024, 1024), 'tail_color.jpg': (1024, 512),
             'htail_color.jpg': (512, 512), 'nacelle_color.jpg': (256, 512), 'belly_color.jpg': (256, 128),
             'spinner_color.jpg': (128, 128), 'tire_color.jpg': (128, 64)}
    for name, size in sizes.items():
        p = os.path.join(OUT, name)
        if os.path.exists(p):
            Image.open(p).convert('RGB').resize(size, Image.LANCZOS).save(os.path.join(OUT, 'lod_' + name), quality=85)
    print('lod textures written')


def with_detail(paint, detail):
    def run():
        paint()
        detail()
    return run


ALL = dict(fuselage=fuselage, wing=wing, htail=htail, tail=with_detail(tail, tail_detail), nacelle=with_detail(nacelle, nacelle_detail), liner=liner,
           spinner=spinner, tire=tire, belly=belly, lod=lod_textures)

if __name__ == '__main__':
    names = sys.argv[1:] or list(ALL)
    for n in names:
        ALL[n]()
