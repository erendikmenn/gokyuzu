"""NF-5A skin atlas painter (project venv: numpy, pillow, scipy).

  .venv/bin/python blender/aircraft/nf5/textures.py [--livery <name>]

Reads the Cycles bakes of build.py --bake (assets/aircraft/nf5/_bake: world position, world normal, surface class,
AO per atlas texel) and paints every texel from the world point it maps to, so the scheme runs on across UV seams.
Outputs (assets/aircraft/nf5/tex/):
  nf5_color.png 4096² (no AO), nf5_normal.png 2048², nf5_orm.png 1040² (R AO = glTF occlusion, G roughness, B metallic)
  + nf5_color_lod.jpg 1024² (AO multiplied in: the LOD has no ORM / normal map).
With --livery <name>: only the base colour of the livery liveries/<name>.py next to this file (the published display
livery: Türk Yıldızları) or, for any other name, the local brand file liveries/nf5/<name>.py (blender/common/brand.py
display_livery) -> nf5_color_<name>.jpg + _lod.jpg copy, and its entry in assets/aircraft/nf5/liveries.json.

The model's own paint (paint_default) is a FICTIONAL red-white display scheme without any national, team or unit
marking: the fallback when the livery package cannot be loaded. A livery module provides:
  paint(T)    -> (M, 3) sRGB base colour of the texels (T: the texel context below)
  META        -> the game's livery index entry (name, swatch, default, smoke, ...)
Texel context T: s (m aft of the pitot tip), y (right), z (above ground), ns / ny / nz (outward normal), region masks
fus / wing / tank / stab / fin, helpers T.hex(), T.s01(), T.stamp() (RGBA decal projected from the side / top / bottom),
T.fus_top(s), T.fus_width(s, z), geom (the geometry module).
"""
import os
import sys
import json
import time
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.append(os.path.join(REPO, 'blender', 'common'))
import geom as G  # noqa: E402
import brand  # noqa: E402

CACHE = os.path.join(REPO, 'assets', 'aircraft', 'nf5', '_bake')
OUT = os.path.abspath(os.environ.get('GOKYUZU_TEX_OUT') or os.path.join(REPO, 'assets', 'aircraft', 'nf5', 'tex'))
# must match skin.py
POS_OFF = np.array([4.5, 15.0 - G.CG_S, 1.5], np.float32)
POS_SCALE = np.array([9.0, 15.5, 5.0], np.float32)
Image.MAX_IMAGE_PIXELS = None
FONT_BOLD = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
if not os.path.exists(FONT_BOLD):
    FONT_BOLD = '/System/Library/Fonts/Helvetica.ttc'


def s01(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255.0


def to_lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


# ------------------------------------------------------------------------------------------------ value noise
_rng = np.random.RandomState(5)
_PERM = np.concatenate([_rng.permutation(256)] * 2).astype(np.int32)
_VAL = _rng.rand(256).astype(np.float32)


def vnoise(p):
    pi = np.floor(p).astype(np.int32)
    pf = (p - pi).astype(np.float32)
    w = pf * pf * (3 - 2 * pf)
    xi, yi, zi = pi[:, 0] & 255, pi[:, 1] & 255, pi[:, 2] & 255
    out = np.zeros(len(p), np.float32)
    for dx in (0, 1):
        wx = w[:, 0] if dx else 1 - w[:, 0]
        for dy in (0, 1):
            wy = w[:, 1] if dy else 1 - w[:, 1]
            for dz in (0, 1):
                wz = w[:, 2] if dz else 1 - w[:, 2]
                h = _PERM[_PERM[_PERM[(xi + dx) & 255] + ((yi + dy) & 255)] + ((zi + dz) & 255)]
                out += wx * wy * wz * _VAL[h]
    return out


def fbm(p, octaves=3):
    amp, tot, norm, q = 1.0, np.zeros(len(p), np.float32), 0.0, p.copy()
    for _ in range(octaves):
        tot += amp * vnoise(q)
        norm += amp
        amp *= 0.5
        q = q * 2.03 + 17.3
    return tot / norm


# ------------------------------------------------------------------------------------------------ fuselage tables
class FusTable:
    """Half width of the fuselage at (s, z) and its top / bottom lines, tabulated from geom.half_section."""

    def __init__(self):
        self.s = np.arange(G.FUS_S0, G.FUS_S1 + 1e-6, 0.01)
        self.z = np.arange(0.80, 2.80, 0.005)
        Wt = np.zeros((len(self.s), len(self.z)), np.float32)
        self.top = np.zeros(len(self.s), np.float32)
        self.bot = np.zeros(len(self.s), np.float32)
        for i, s in enumerate(self.s):
            h = G.half_section(s)
            k = int(np.argmax(h[:, 0]))
            up, lo = h[:k + 1], h[k:]
            w = np.zeros(len(self.z), np.float32)
            zu = up[::-1, 1]
            m = self.z >= h[k, 1]
            w[m] = np.interp(self.z[m], zu, up[::-1, 0], right=0.0)
            m2 = ~m
            w[m2] = np.interp(self.z[m2], lo[::-1, 1], lo[::-1, 0], left=0.0)
            Wt[i] = w
            self.top[i], self.bot[i] = h[0, 1], h[-1, 1]
        self.W = Wt

    def width(self, s, z):
        i = np.clip(np.round((s - self.s[0]) / 0.01).astype(np.int32), 0, len(self.s) - 1)
        j = np.clip(np.round((z - self.z[0]) / 0.005).astype(np.int32), 0, len(self.z) - 1)
        out = self.W[i, j]
        return np.where((s < self.s[0]) | (s > self.s[-1]), 0.0, out)

    def top_at(self, s):
        return np.interp(s, self.s, self.top)

    def bot_at(self, s):
        return np.interp(s, self.s, self.bot)


# ------------------------------------------------------------------------------------------------ texel context
class Texels:
    def __init__(self):
        t0 = time.time()
        pos = np.load(os.path.join(CACHE, 'pos.npy')).astype(np.float32)
        self.H, self.W = pos.shape[:2]
        nrm = np.load(os.path.join(CACHE, 'nrm.npy')).astype(np.float32)
        cls = np.load(os.path.join(CACHE, 'cls.npy'), mmap_mode='r')[..., 0]
        if cls.shape != (self.H, self.W):  # older bakes stored classes at half resolution
            cls = ndimage.zoom(cls.astype(np.float32), (self.H / cls.shape[0], self.W / cls.shape[1]), order=0)
        ao = np.load(os.path.join(CACHE, 'ao.npy')).astype(np.float32)[..., 0]
        ao = ndimage.zoom(ndimage.gaussian_filter(ao, 1.0), self.H / ao.shape[0], order=1)
        self.mask = pos[..., 3] > 0.5
        self.iy, self.ix = np.nonzero(self.mask)
        P = pos[self.iy, self.ix, :3] * POS_SCALE - POS_OFF
        N = nrm[self.iy, self.ix, :3] * 2 - 1
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-6
        del pos, nrm
        self.s = (G.CG_S - P[:, 1]).astype(np.float32)
        self.y = P[:, 0].astype(np.float32)
        self.z = (P[:, 2] + G.CG_Z).astype(np.float32)
        self.ns, self.ny, self.nz = -N[:, 1], N[:, 0], N[:, 2]
        self.cls = cls[self.iy, self.ix]
        self.ao = np.clip(ao[self.iy, self.ix], 0, 1)
        self.M = len(self.s)
        self.paint = self.cls < 0.2
        self.dark = (self.cls >= 0.2) & (self.cls < 0.4)
        self.hot = (self.cls >= 0.4) & (self.cls < 0.6)
        self.bright = (self.cls >= 0.6) & (self.cls < 0.8)
        # The three backing stems sit outside the cockpit mesh but are also
        # visible from the pilot eye. Their finish matches the inner bow.
        mirror_stems = self.bright & (np.abs(self.s - G.WS_BOW - 0.035) < 0.020) & (np.abs(self.y) < 0.21)
        self.dark |= mirror_stems
        self.bright &= ~mirror_stems
        self.bay = (self.cls >= 0.8) & (self.cls < 0.87)
        self.geom = G
        self.ft = FusTable()
        self.ay = np.abs(self.y)
        self._regions()
        print(f'[nf5 tex] {self.M} texels ({self.mask.mean() * 100:.0f} % of the atlas), load {time.time() - t0:.1f}s')

    def fus_top(self, s):
        return self.ft.top_at(s)

    def fus_width(self, s, z):
        return self.ft.width(s, z)

    def _regions(self):
        s, ay, z = self.s, self.ay, self.z
        fw = self.ft.width(s, z)
        outside = ay > fw + 0.004
        self.tank = (np.hypot(ay - G.TANK_Y, z - G.TANK_Z) < 0.24) & (s > G.TANK_S0 - 0.1) & (s < G.TANK_S1 + 0.2)
        finlet = (s > G.TANK_S1-.67) & (s < G.TANK_S1-.12) & (np.abs(z-G.TANK_Z) < .012)
        self.tank |= finlet & (ay > G.TANK_Y-.272) & (ay < G.TANK_Y)
        self.fin = (ay < 0.075) & (z > self.ft.top_at(s) - 0.004) & (s > 10.0) & ~self.tank
        # The chute fairing continues the fuselage stripe across the centreline.
        # Its crown sits above the fuselage profile, like the much thinner fin.
        self.fin &= ~((self.cls > .13) & (self.cls < .19))
        stz = G.STAB_Z0 - (ay - G.STAB_Y0) * math.tan(G.STAB_ANH)
        self.stab = (s > 11.6) & outside & (np.abs(z - stz) < 0.07) & (ay < 2.25) & ~self.tank
        self.wing = (s > 5.9) & (s < 10.4) & (ay > 0.84) & (ay < G.TANK_Y) & (np.abs(z - G.WING_Z) < 0.09) & \
            ~self.tank & ~self.stab
        self.fus = ~(self.tank | self.fin | self.stab | self.wing)
        self.upper = self.nz > 0

    # helpers for painters
    hex = staticmethod(hexc)
    s01 = staticmethod(s01)

    def stamp(self, col, img, plane, center, width, side=0, mask=None, angle=0.0, facing=0.25):
        """Composite an RGBA PIL image (sRGB) onto col (M, 3, sRGB), projected from 'side' (center (s, z)), 'top' or
        'bottom' (center (s, y)); width in metres along the image x axis. side: +1 right / -1 left / 0 both.
        Text reads correctly from the viewer's side (nose to the right on the right side, to the left on the left)."""
        if angle:
            img = img.rotate(angle, expand=True, resample=Image.BICUBIC)
        a = np.asarray(img, np.float32) / 255.0
        h_px, w_px = a.shape[:2]
        mpp = width / w_px
        hgt = h_px * mpp
        sel = np.ones(self.M, bool) if mask is None else mask.copy()
        if plane == 'side':
            sides = (1, -1) if side == 0 else (side,)
            for sd in sides:
                m = sel & (self.ny * sd > facing)
                u = ((center[0] - self.s) * sd) / width + 0.5
                v = (center[1] - self.z) / hgt + 0.5
                self._blend(col, a, m, u, v)
        else:
            want = self.nz > facing if plane == 'top' else self.nz < -facing
            sides = (1, -1) if side == 0 else (side,)
            for sd in sides:
                cy = center[1] * sd
                m = sel & want
                if side == 0 and center[1] != 0:
                    m &= (self.y * sd) > 0
                u = ((self.y - cy) if plane == 'top' else (cy - self.y)) / width + 0.5
                v = (self.s - center[0]) / hgt + 0.5
                self._blend(col, a, m, u, v)
        return col

    def _blend(self, col, a, m, u, v):
        m = m & (u >= 0) & (u < 1) & (v >= 0) & (v < 1)
        idx = np.nonzero(m)[0]
        if not len(idx):
            return
        H, W = a.shape[:2]
        X = np.clip(u[idx] * W - 0.5, 0, W - 1.001)
        Y = np.clip(v[idx] * H - 0.5, 0, H - 1.001)
        x0, y0 = X.astype(np.int32), Y.astype(np.int32)
        fx, fy = (X - x0)[:, None], (Y - y0)[:, None]
        x1, y1 = np.minimum(x0 + 1, W - 1), np.minimum(y0 + 1, H - 1)
        smp = (a[y0, x0] * (1 - fx) + a[y0, x1] * fx) * (1 - fy) + (a[y1, x0] * (1 - fx) + a[y1, x1] * fx) * fy
        al = smp[:, 3:4]
        col[idx] = col[idx] * (1 - al) + smp[:, :3] * al


def text_img(text, height_px, rgb=(255, 255, 255), font=FONT_BOLD):
    f = ImageFont.truetype(font, int(height_px))
    l, t, r, b = f.getbbox(text)
    im = Image.new('RGBA', (r - l + 8, b - t + 8), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((4 - l, 4 - t), text, font=f, fill=tuple(rgb) + (255,))
    return im


# ------------------------------------------------------------------------------------------------ the repository's paint
def paint_default(T):
    """Fictional display scheme ("Gökyüzü" house colours): gloss white, a deep red belly below a sweeping line with a
    thin navy pinstripe, red nose tip, red fin top with a white sweep, red-tipped tanks and stabilators, red wing
    undersides. No markings of any kind."""
    WHITE, RED, NAVY = hexc('#f1f1ee'), hexc('#a2101c'), hexc('#1d2a4a')
    s, y, z, ay, nz = T.s, T.y, T.z, T.ay, T.nz
    col = np.tile(WHITE, (T.M, 1))

    def put(c, w):
        w = np.clip(w, 0, 1)[:, None]
        col[:] = col * (1 - w) + c[None, :] * w

    # fuselage: belly line rises from z 1.18 at the nose to 1.62 at the tail; navy pinstripe 4 cm above it
    line = np.interp(s, [0.5, 3.0, 6.0, 10.0, 13.9], [1.32, 1.20, 1.18, 1.40, 1.62])
    f = T.fus
    put(RED, f * s01(line + 0.012, line - 0.012, z))
    d = np.abs(z - (line + 0.07))
    put(NAVY, f * s01(0.020, 0.012, d) * (s > 1.6))
    put(RED, f * s01(1.02, 0.98, s))                                   # nose tip
    # fin: red upper half with a white sweep
    zf = np.interp(s, [10.5, 13.5], [2.9, 3.4])
    put(RED, T.fin * s01(zf - 0.01, zf + 0.01, z))
    put(NAVY, T.fin * s01(0.02, 0.012, np.abs(z - (zf - 0.06))))
    put(NAVY, T.fin * s01(0.012, 0.007, np.abs(z - (zf - 0.12))))
    # tanks: red nose + tail cones; stabilators: red tips; wings: red undersides + red tip band on top
    put(RED, T.tank * (s01(G.TANK_S0 + 0.95, G.TANK_S0 + 0.9, s) + s01(G.TANK_S1 - 0.55, G.TANK_S1 - 0.5, s)))
    put(RED, T.stab * s01(1.60, 1.64, ay))
    put(RED, T.wing * (nz < 0))
    put(RED, T.wing * (nz >= 0) * s01(3.20, 3.24, ay))
    put(NAVY, T.wing * (nz >= 0) * s01(0.020, 0.012, np.abs(ay - 3.13)))
    return col


# ------------------------------------------------------------------------------------------------ panel lines
def panel_lines(T):
    """Height field (M,) of recessed panel lines, from world-space rules (approximate F-5 breakdown)."""
    s, y, z, ay = T.s, T.y, T.z, T.ay
    w = 0.012
    L = np.zeros(T.M, np.float32)

    def ln(d, width=w):
        distance = np.abs(d)
        # Recess and a softer grime shoulder, integrated by the colour mip chain.
        return .78 * s01(width, .30 * width, distance) + .22 * s01(2.7 * width, .45 * width, distance)
    f = T.fus
    for sk in (1.05, 2.05, 2.62, 3.30, 4.02, 6.55, 7.35, 8.45, 9.55, 10.55, 11.55, 12.45, 13.30):
        L = np.maximum(L, f * ln(s - sk))
    # Stagger the lower stringer seam at the aft bay joint; the rear access
    # panels sit below the lettering on the white flank.
    for zk, s0, s1 in ((1.46, 2.1, 9.55), (1.37, 9.55, 13.3), (1.98, 6.6, 12.0), (1.15, 2.6, 12.5)):
        L = np.maximum(L, f * ln(z - zk) * (s > s0) * (s < s1))
    for s0, s1, z0, z1 in ((3.45, 3.95, 1.55, 1.90), (7.55, 8.25, 1.55, 1.92), (9.7, 10.4, 1.20, 1.42),
                           (11.7, 12.3, 1.55, 1.85), (2.2, 2.55, 1.20, 1.42)):
        inside = (s > s0 - w) & (s < s1 + w) & (z > z0 - w) & (z < z1 + w)
        d = np.minimum.reduce([np.abs(s - s0), np.abs(s - s1), np.abs(z - z0), np.abs(z - z1)])
        L = np.maximum(L, f * inside * (T.ay > 0.25) * ln(d))
    # Skin joints break at access bays and control-surface boundaries.
    c = G.wing_chord(np.clip(ay, 0, G.WING_SEMI))
    x = (s - G.wing_le(np.clip(ay, 0, G.WING_SEMI))) / np.maximum(c, 0.3)
    for xf in (0.285, 0.42, 0.66):
        L = np.maximum(L, T.wing * ln((x - xf) * c))
    for yk, x0, x1 in ((1.35,.13,.79), (1.88,.28,.66), (2.45,.11,.80), (2.88,.42,.74), (3.30,.14,.77)):
        L = np.maximum(L, T.wing * ln(ay - yk) * (x > x0) * (x < x1))
    # fin and stabilators
    L = np.maximum(L, T.stab * ln(ay - 1.15))
    # tanks: two joints
    L = np.maximum(L, T.tank * (ln(s - 7.15) + ln(s - 9.05)))
    for z0 in (2.45, 2.98, 3.52):
        L = np.maximum(L, T.fin * ln(z-z0))
    for station in (8.02, 8.86):
        L = np.maximum(L, T.tank * ln(s-station))
    # Flush circular filler and inspection covers projected onto horizontal panels.
    for station, span, radius in ((8.03,1.58,.096),(8.73,2.05,.074),(8.10,G.TANK_Y,.062)):
        radius_error = np.hypot(s-station, ay-span) - radius
        L = np.maximum(L, (T.tank | T.wing) * T.upper * ln(radius_error,.006))
    return np.clip(L, 0, 1) * T.paint


def fasteners(T):
    """Flush fastener heads on structural seams, spaced in metres on the actual aircraft."""
    field = np.zeros(T.M, np.float32)

    def row(region, across, along, pitch):
        idx = np.flatnonzero(region & (np.abs(across) < 0.009))
        if len(idx):
            phase = (along[idx] + pitch / 2) % pitch - pitch / 2
            head = s01(0.008, 0.003, np.hypot(across[idx], phase))
            field[idx] = np.maximum(field[idx], head)

    side = T.fus & (np.abs(T.ny) > 0.42) & T.paint
    for height, start, end in ((1.169,2.7,12.6), (1.478,2.7,9.55), (1.388,9.55,12.6), (1.956,2.7,12.6)):
        row(side & (T.s > start) & (T.s < end), T.z - height, T.s, 0.067)
    for station in (2.64, 3.32, 6.57, 7.37, 8.47, 9.57, 10.57, 11.57, 12.47, 13.32):
        row(side, T.s - station, T.z, 0.061)
    chord = G.wing_chord(T.ay)
    for frac in (0.431, 0.673):
        row(T.wing & T.paint, T.s - G.wing_le(T.ay) - frac * chord, T.ay, 0.070)
    for span in (1.37, 2.47, 3.32):
        row(T.wing & T.paint, T.ay - span, T.s, 0.070)
    for height in (2.47, 3.00, 3.54):
        row(T.fin & T.paint, T.z - height, T.s, 0.064)
    return field


# ------------------------------------------------------------------------------------------------ main
def build(livery=None):
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    T = Texels()
    LIV = None
    if livery:
        LIV = brand.display_livery('nf5', livery)
        if livery == 'turkishstars':
            # At the dorsal fillet the broad fin bounds also catch the nearly
            # horizontal fuselage crown. It must receive the surrounding coat.
            deck = (T.fin & (T.s < G.fin_le(2.30)) & (T.nz > .95)
                    & (T.z <= T.fus_top(T.s) + .002))
            T.fin[deck] = False
            T.fus[deck] = True
        base = np.asarray(LIV.paint(T), np.float32)
        if livery == 'turkishstars':
            # On the aft stripe the old physical blend still spans several of
            # the denser texels. Tighten only mixtures of the two paint colours
            # about 50% coverage; this keeps the measured stripe centre fixed.
            aft = T.paint & T.fus & (T.s > 7.0) & (T.s < 13.97) & (T.z > 1.55) & (T.z < 2.09)
            white, red = hexc(LIV.WHITE), hexc(LIV.RED)
            axis = red - white
            coverage = np.clip(((base[aft] - white) @ axis) / np.dot(axis, axis), 0, 1)
            mix = white + coverage[:, None] * axis
            edge = (coverage > 0) & (coverage < 1) & (np.max(np.abs(base[aft] - mix), axis=1) < .006)
            base[np.flatnonzero(aft)[edge]] = white + s01(.12, .88, coverage[edge])[:, None] * axis
    else:
        base = paint_default(T)
    # inside faces of the windscreen / canopy frames and the canopy's aft fairing (two-sided parts): cockpit grey,
    # whatever the livery paints outside
    inner = (T.s > 4.0) & (T.s < 6.6) & (T.z > 1.95) & (T.ay < 0.62) & \
        (T.ny * T.y + T.nz * (T.z - 2.10) < -0.05 * np.hypot(T.y, T.z - 2.10))
    base[inner] = hexc('#3d4246')
    # Small maintenance marks on the underside and outboard upper wing, clear of display artwork.
    for label, plane, pos, width in [('FUEL','top',(8.17,1.58),.104),
                                      ('LIFT','bottom',(8.48,1.22),.102),
                                      ('SERVICE','side',(3.68,1.18),.151)]:
        T.stamp(base, text_img(label,48,(93,91,88)),plane,pos,width,mask=T.paint)
    base = to_lin(base)
    P = np.stack([T.s, T.y, T.z], 1)
    # light weathering: a display aircraft is kept clean (gloss paint, faint mottling, belly and exhaust grime)
    mott = fbm(P * np.array([1.6, 1.6, 1.6]) + 3.0, 3)
    # Keep the weathering low-frequency so it survives mipmapping.
    base *= (0.975 + 0.04 * mott)[:, None]
    lines = panel_lines(T)
    rivets = fasteners(T)
    seam_ink = .81 + .055 * mott
    # The high-contrast nose bands and fin emblem need less dirt than the
    # white access panels. The recess is still present in roughness and relief.
    seam_ink[T.fin | T.tank] *= .52
    seam_ink[T.fus & (T.s < 5.9)] *= .72
    if livery == 'turkishstars':
        title_field = LIV.service_title_field(T)
        seam_ink *= 1 - title_field
        rivets *= 1 - title_field
    base *= ((1 - seam_ink * lines) * (1 - .23 * rivets))[:, None]
    belly = s01(-0.3, -0.85, T.nz) * T.fus * (T.s > 6.0) * (T.s < 11.5)
    base *= (1 - 0.12 * belly * fbm(P * 2.2 + 9.0, 2))[:, None]
    soot = T.fus * s01(12.6, 13.86, T.s) * (0.6 + 0.4 * fbm(P * 3.0 + 1.0, 2))
    soot_col = to_lin(hexc('#3c3a37'))
    base = base * (1 - 0.30 * soot[:, None]) + soot_col[None, :] * 0.30 * soot[:, None]
    # metal / dark classes
    base = np.where(T.bay[:,None],to_lin(hexc('#939a96'))[None,:],base)
    # The fixed ring reflects more sky than the oxidised leaves. Their overlap
    # and alternating heat patina follow the twelve modelled petals on each exit.
    station = T.s[T.hot]
    phase = np.arctan2(T.z[T.hot] - G.NOZ_Z, T.ay[T.hot] - G.NOZ_Y) * 12
    leaves = s01(14.101, 14.119, station)
    seam = s01(.71, .995, np.cos(phase))
    temper = np.exp(-((station - 14.083) / .047) ** 2)
    hot_col = to_lin(hexc('#66605b')) * (1 - leaves[:,None]) + to_lin(hexc('#393537')) * leaves[:,None]
    hot_col *= (0.94 + .13 * mott[T.hot] - .42 * leaves * seam + .13 * leaves * np.sin(phase / 2))[:,None]
    hot_col *= 1 + temper[:,None] * np.array([.23,-.11,.07],np.float32)
    base[T.hot] = hot_col
    base = np.where(T.dark[:, None], to_lin(hexc('#151515'))[None, :], base)
    base = np.where(T.bright[:, None], to_lin(hexc('#c9cbcd'))[None, :], base)
    print(f'[nf5 tex] paint {time.time() - t0:.1f}s')

    # The full model reads ambient occlusion from ORM red. The LOD uses colour alone,
    # so its smaller atlas includes part of the baked occlusion.
    H, W = T.H, T.W
    suffix = f'_{livery}' if livery else ''
    # The livery GLB embeds JPEG before KTX2 conversion. Near-lossless source
    # edges leave fewer ringing artefacts for the final block encoder to preserve.
    full = f'nf5_color{suffix}.jpg' if livery else 'nf5_color.png'
    for ao_k, name in ((0.0, full), (0.45, f'nf5_color{suffix}_lod.jpg')):
        img = np.zeros((H, W, 3), np.float32)
        pixels = to_srgb(base * (1 - ao_k + ao_k * T.ao)[:, None])
        if livery == 'turkishstars' and ao_k == 0:
            # Limit the extra UASTC entropy of the upper red gradient, keeping
            # the original precision of lettering, fin and underside graphics.
            red_coat = (T.nz > 0) & ~T.fin & (pixels[:, 0] > pixels[:, 1] + .18) & (pixels[:, 0] < .65)
            pixels[red_coat] = np.rint(pixels[red_coat] * (255 / 8)) * (8 / 255)
        img[T.iy, T.ix] = pixels
        del pixels
        img = fill(img, T.mask)
        out = Image.fromarray((np.flipud(np.clip(img, 0, 1)) * 255 + 0.5).astype(np.uint8))
        if name.endswith('.png'):
            out.save(os.path.join(OUT, name), compress_level=6)
        elif ao_k == 0:
            if livery == 'turkishstars':
                # Keep the 4K coverage of thin lettering and tapered strokes. Rounding
                # the final sRGB noise by at most 2/255 costs less in the KTX2 blocks.
                levels = [min(255, 4 * ((value + 2) // 4)) for value in range(256)]
                out = out.point(levels * 3)
            out.save(os.path.join(OUT, name), quality=100, keep_rgb=True)
        else:   # (a livery's LOD copy at 512²: in the hero profile it is UASTC, ~0.25 MB instead of ~1 MB at 1024²)
            n = 512 if livery else 1024
            out.resize((n, n), Image.LANCZOS).save(os.path.join(OUT, name), quality=90)
    del img
    if LIV is not None:
        brand.write_livery_index(os.path.join(OUT, '..', 'liveries.json'), 'nf5', livery,
                                 {**LIV.META, 'url': f'nf5_livery_{livery}.glb'})
        print(f'[nf5 tex] livery {livery} done {time.time() - t0:.1f}s')
        return

    # ORM: gloss paint, metals
    rough = 0.28 + 0.07 * (mott - 0.5) + 0.12 * lines + 0.07 * rivets + 0.10 * belly + 0.25 * soot
    metal = np.zeros(T.M, np.float32)
    rough[T.hot] = .37 + .19 * leaves + .08 * seam * leaves + .035 * mott[T.hot]
    metal[T.hot] = .90 - .24 * leaves - .08 * seam * leaves
    rough = np.where(T.bay, 0.48, rough)
    metal = np.where(T.bay, 0.24, metal)
    rough = np.where(T.dark, 0.85, rough)
    rough = np.where(T.bright, 0.15, rough)
    metal = np.where(T.bright, 1.0, metal)
    orm = np.zeros((H, W, 3), np.float32)
    orm[..., 0] = 1
    orm[T.iy, T.ix, 0] = np.clip(T.ao * (1 - .20 * lines), 0.15, 1)
    orm[T.iy, T.ix, 1] = np.clip(rough, 0.05, 1)
    orm[T.iy, T.ix, 2] = metal
    orm = fill(orm, T.mask)
    oi = Image.fromarray((np.flipud(orm) * 255 + 0.5).astype(np.uint8))
    # Area-filter linear material coverage independently of the fine paint edges.
    oi.resize((1040, 1040), Image.Resampling.BOX).save(os.path.join(OUT, 'nf5_orm.png'))
    del orm
    # normal map from the height field (UV-space gradient; smart-project islands keep metric aspect)
    hgt = np.zeros((H, W), np.float32)
    hgt[T.iy, T.ix] = -lines + .46 * rivets
    hgt = fill(hgt[..., None], T.mask)[..., 0]
    hgt = ndimage.gaussian_filter(hgt, 0.8)
    gy, gx = np.gradient(hgt)
    k = 0.86
    n = np.stack([-gx * k, -gy * k, np.ones_like(hgt)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # Average tangent vectors for the 2K map and restore unit length before encoding.
    n = n.reshape(H // 2, 2, W // 2, 2, 3).mean(axis=(1, 3))
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    ni = Image.fromarray((np.flipud(n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8))
    ni.save(os.path.join(OUT, 'nf5_normal.png'))
    print(f'[nf5 tex] written in {time.time() - t0:.1f}s')


def fill(img, mask):
    idx = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[idx[0], idx[1]]


if __name__ == '__main__':
    build(sys.argv[sys.argv.index('--livery') + 1] if '--livery' in sys.argv else None)
