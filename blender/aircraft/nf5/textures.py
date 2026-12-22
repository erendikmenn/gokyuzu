"""NF-5A skin atlas painter (project venv: numpy, pillow, scipy).

  .venv/bin/python blender/aircraft/nf5/textures.py [--livery <name>] [--draft]
  (--draft: every second texel, a 2048² colour atlas for trying a scheme; never ship it)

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
fus / nacelle / duct / wing / tank / stab / fin, helpers T.hex(), T.s01(), T.stamp() (RGBA decal projected from the side / top / bottom),
T.fus_top(s), T.of('body', ...) (parts), geom (the geometry module).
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
import panels  # noqa: E402
from exterior_detail import LOUVRE  # noqa: E402

# parts baked per texel; must match bpyutil.PARTS
PARTS = {'body': 1, 'nacelle': 2, 'wing': 3, 'tank': 4, 'fin': 5, 'stab': 6, 'frame': 7, 'fitting': 8, 'chute': 9, 'nozzle': 10, 'duct': 11, 'bay': 12}

CACHE = os.path.join(REPO, 'assets', 'aircraft', 'nf5', '_bake')
OUT = os.path.abspath(os.environ.get('GOKYUZU_TEX_OUT') or os.path.join(REPO, 'assets', 'aircraft', 'nf5', 'tex'))
# must match skin.py
POS_OFF = np.array([4.5, 15.0 - G.CG_S, 1.5], np.float32)
POS_SCALE = np.array([9.0, 15.5, 5.0], np.float32)
Image.MAX_IMAGE_PIXELS = None
DRAFT = '--draft' in sys.argv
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


# ------------------------------------------------------------------------------------------------ texel context
class Texels:
    def __init__(self):
        t0 = time.time()
        k = slice(None, None, 2 if DRAFT else 1)
        pos = np.load(os.path.join(CACHE, 'pos.npy'), mmap_mode='r')[k, k].astype(np.float32)
        self.H, self.W = pos.shape[:2]
        nrm = np.load(os.path.join(CACHE, 'nrm.npy'), mmap_mode='r')[k, k].astype(np.float32)
        cls = np.load(os.path.join(CACHE, 'cls.npy'), mmap_mode='r')[k, k, 0]
        part = np.load(os.path.join(CACHE, 'part.npy'), mmap_mode='r')[k, k, 0]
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
        self.part = part[self.iy, self.ix]
        self.ao = np.clip(ao[self.iy, self.ix], 0, 1)
        self.M = len(self.s)
        self.paint = self.cls < 0.2
        self.dark = (self.cls >= 0.2) & (self.cls < 0.4)
        self.hot = (self.cls >= 0.4) & (self.cls < 0.6)
        self.bright = (self.cls >= 0.6) & (self.cls < 0.8)
        self.bay = (self.cls >= 0.8) & (self.cls < 0.87)
        self.geom = G
        self.ay = np.abs(self.y)
        st = np.arange(G.FUS_S0, G.FUS_S1 + 1e-6, 0.02)
        self._st, self._top = st, np.array([G.fus_top_z(v, 0) for v in st])
        self._regions()
        self._gaps()
        self._soften()
        print(f'[nf5 tex] {self.M} texels ({self.mask.mean() * 100:.0f} % of the atlas), load {time.time() - t0:.1f}s')

    def of(self, *names):
        return np.isin(self.part, [PARTS[n] for n in names])

    def _regions(self):
        """Regions by the part the texel belongs to (baked): no guessing from the position."""
        self.tank, self.fin, self.stab, self.wing = (self.of(n) for n in ('tank', 'fin', 'stab', 'wing'))
        self.nacelle, self.duct, self.fitting = self.of('nacelle'), self.of('duct'), self.of('fitting')
        self.fus = self.of('body', 'nacelle', 'frame', 'fitting', 'chute')
        self.upper = self.nz > 0

    def _gaps(self):
        """`gap`: walls of the slits round the control surfaces and doors, which see no sky. A shadow map cannot shade a slit of
        a few millimetres: painted like the skin they shine through as dotted lines, so they are kept black. The skin under the
        louvre is lit again: the bake has the louvre open over it, closed it is plain skin."""
        across = np.where(self.fin, np.abs(self.ny), np.abs(self.nz)) < .5
        moving = (self.wing | self.fin) & self.paint
        # (the bake's noise averaged out over the wall: even patches of paint, which the texture blocks hold for almost nothing)
        walls = np.zeros((2, self.H, self.W), np.float32)
        walls[:, self.iy, self.ix] = np.stack([moving & across, self.ao * (moving & across)])
        area, light = (ndimage.gaussian_filter(w, 5 if DRAFT else 10)[self.iy, self.ix] for w in walls)
        self.gap = (moving & across & (light < .30 * area)).astype(np.float32)
        near = self.bay & across                                 # the first centimetres of a bay's wall and the rims of its doors
        depth = self.z[near] - self._skin_under(self.s[near], self.ay[near])
        self.gap[near] = depth < .020
        s0, s1, z0, z1 = LOUVRE
        near = np.nonzero(self.nacelle & (self.s > s0 - .04) & (self.s < s1 + .04) & (self.z > z0 - .04) & (self.z < z1 + .04))[0]
        gs, gz = np.linspace(s0 - .04, s1 + .04, 12), np.linspace(z0 - .04, z1 + .04, 40)
        table = np.array([[G.fus_surface_y(u, v) for v in gz] for u in gs], np.float32)
        skin = ndimage.map_coordinates(table, [np.interp(self.s[near], gs, np.arange(12)), np.interp(self.z[near], gz, np.arange(40))], order=1)
        near = near[(self.ay[near] < skin + .0012) & (np.abs(self.ny[near]) > .7)]
        self.ao[near] = np.maximum(self.ao[near], .97)

    @staticmethod
    def _skin_under(s, y):
        gs, gy = np.linspace(2.9, 9.7, 137), np.linspace(0, 1.8, 37)
        table = np.array([[min(G.fus_bottom_z(u, v), 1.30) if v < .72 else G.WING_Z - .06 for v in gy] for u in gs], np.float32)
        return ndimage.map_coordinates(table, [np.interp(s, gs, np.arange(137)), np.interp(y, gy, np.arange(37))], order=1, mode='nearest')

    def _soften(self):
        """The bake sees the aircraft with everything closed: bays and inner faces of the doors come out black, although they are
        only seen open. They get the shade of an open bay instead, darker toward its roof; the duct fades with its depth, and
        everything else keeps a floor of sky light."""
        a = .28 + .72 * self.ao
        b = self.bay
        deep = np.clip((self.z[b] - self._skin_under(self.s[b], self.ay[b])) / .30, 0, 1)
        a[b] = .86 - .44 * deep ** .7
        d = self.duct & self.paint
        a[d] = np.maximum(self.ao[d], np.interp(self.s[d], [6.2, 6.6, 7.2, 8.0, 9.0], [.85, .60, .38, .22, .14]))
        self.ao = a.astype(np.float32)

    def fus_top(self, s):
        return np.interp(s, self._st, self._top)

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
    navy pinstripe, matt anti-glare panel, red nose tip, red fin top, red-tipped tanks and stabilisers, red wing
    undersides. No national, team or unit markings of any kind; only plain maintenance notes."""
    WHITE, RED, NAVY, DARK = hexc('#f1f1ee'), hexc('#a2101c'), hexc('#1d2a4a'), hexc('#2b2e31')
    s, y, z, ay, nz = T.s, T.y, T.z, T.ay, T.nz
    col = np.tile(WHITE, (T.M, 1))
    e = .006
    ez = e * np.maximum(np.sqrt(np.clip(1 - nz**2, 0, 1)), .06)   # the same edge for borders given by the height

    def put(c, w):
        w = np.clip(w, 0, 1)[:, None]
        col[:] = col * (1 - w) + c[None, :] * w

    # body: the red belly rises from the nose to the tail, the pinstripe runs 7 cm above it
    f = T.fus.astype(np.float32)
    line = np.interp(s, [0.5, 3.0, 6.0, 8.0, 10.0, 12.0, 13.9], [1.27, 1.20, 1.21, 1.29, 1.42, 1.56, 1.66])
    put(RED, f * s01(line + ez, line - ez, z))
    put(NAVY, f * s01(.017, .010, np.abs(z - (line + .07))) * (s > 1.6))
    put(RED, f * s01(1.055 + e, 1.055 - e, s))
    # anti-glare panel: from behind the nose joint to the windscreen, its edges closing toward the front
    half = np.interp(s, [2.35, 2.9, 4.3], [.10, .185, .285])
    put(DARK, T.of('body') * (nz > .2) * s01(2.35 - e, 2.35 + e, s) * (s < 4.60) * s01(half + e, half - e, ay) * (z > 1.55))
    # fin: red top over two navy lines
    zf = np.interp(s, [10.5, 13.5], [2.80, 3.30])
    put(RED, T.fin * s01(zf - e, zf + e, z))
    for d, w in ((.060, .013), (.115, .008)):
        put(NAVY, T.fin * s01(w + .004, w - .003, np.abs(z - (zf - d))))
    # tanks: red nose and tail cones; stabilisers: red tips; wings: red undersides and tips
    put(RED, T.tank * np.maximum(s01(8.45 + e, 8.45 - e, s), s01(10.35 - e, 10.35 + e, s)))
    put(RED, T.stab * s01(1.62 - e, 1.62 + e, ay))
    put(RED, T.wing * (nz < 0))
    put(RED, T.wing * (nz >= 0) * s01(3.22 - e, 3.22 + e, ay))
    put(NAVY, T.wing * (nz >= 0) * s01(.018, .012, np.abs(ay - 3.13)))
    put(hexc('#d9dbd9'), T.duct)
    ink = (93, 91, 88)
    for label, plane, pos, width in (('FUEL', 'top', (8.60, 1.42), .104), ('LIFT', 'bottom', (8.48, 1.22), .102), ('SERVICE', 'side', (4.63, 1.485), .110),
                                     ('NO STEP', 'top', (9.86, 1.35), .17), ('GND', 'side', (6.02, 1.29), .05), ('OIL', 'side', (10.22, 1.29), .06)):
        T.stamp(col, text_img(label, 48, ink), plane, pos, width, mask=T.paint)
    # ejection-seat triangle under the canopy, intake warning ahead of the lip (generic safety signs)
    for (sx, zx), h, label in (((5.62, 1.735), .105, 'EJECTION SEAT'), ((5.80, 1.50), .125, 'JET INTAKE')):
        im = Image.new('RGBA', (400, 360), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d.polygon([(6, 8), (394, 8), (200, 352)], fill=(168, 20, 28, 255), outline=(240, 240, 236, 255), width=9)
        for i, word in enumerate(('DANGER', label)):
            t = text_img(word, 44, (245, 245, 242))
            t = t.resize((round((250, 210)[i] * min(1, t.width / (250, 210)[i])), t.height))
            im.alpha_composite(t, (200 - t.width // 2, 34 + 56 * i))
        T.stamp(col, im, 'side', (sx, zx), h * 400 / 360, mask=T.fus & T.paint)
    return col


# ------------------------------------------------------------------------------------------------ main
def build(livery=None):
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    T = Texels()
    LIV = None
    if livery:
        LIV = brand.display_livery('nf5', livery)
        base = np.asarray(LIV.paint(T), np.float32)
    else:
        base = paint_default(T)
    # inside faces of the windscreen / canopy frames: cockpit grey, whatever the livery paints outside
    inner = T.of('frame') & (T.ny * T.y + T.nz * (T.z - 1.98) + T.ns * .25 * np.sign(T.s - 5.4) < -.05 * np.hypot(T.y, T.z - 1.98))
    base[inner] = hexc('#34383b')
    base = to_lin(base)
    P = np.stack([T.s, T.y, T.z], 1)
    # light weathering: a display aircraft is kept clean (gloss paint, faint mottling, belly and exhaust grime)
    mott = fbm(P * 1.6 + 3.0, 3)
    base *= (0.975 + 0.04 * mott)[:, None]
    lines, rivets, holes = panels.fields(T)
    holes[T.fin] *= .7                                       # the recess in the fin is painted, dark only by its depth
    grime = np.ones(T.M, np.float32)
    grime[T.fin | T.tank] = .7
    if livery == 'turkishstars':
        title_field = LIV.service_title_field(T)
        grime *= 1 - .8 * title_field
    base *= (1 - .52 * grime * lines - .30 * grime * rivets)[:, None]
    # streaks: thin trails of oil and dust aft of the joints on the belly, soot film on the tail behind the drain pipes
    down = s01(-0.25, -0.80, T.nz) * T.of('body', 'nacelle')
    streak = fbm(P * np.array([.55, 14, 14]) + 9.0, 2)
    belly = down * s01(5.8, 7.6, T.s) * s01(13.9, 12.4, T.s)
    base *= (1 - .16 * belly * s01(.42, .75, streak))[:, None]
    soot = T.of('body', 'nacelle') * s01(13.45, 13.90, T.s) * (.5 + .5 * fbm(P * 3.0 + 1.0, 2))
    base += (to_lin(hexc('#57534e')) - base) * (.22 * soot)[:, None]
    base *= (1 - .93 * holes)[:, None]
    # the duct darkens inward: hardly any sky reaches the compressor face
    base[T.duct & T.paint] *= np.interp(T.s[T.duct & T.paint], [6.35, 7.0, 8.0, 9.5], [1, .62, .26, .10])[:, None]
    base[T.duct & T.paint & (T.s > 8.97)] = to_lin(hexc('#35373a'))      # bare metal behind the guide vanes, in every paint
    # the pitot tube ahead of its painted base
    tube = T.fitting & (T.s < .28)
    base[tube] = to_lin(hexc('#a9adae'))
    # metal / dark classes
    base = np.where(T.bay[:,None],to_lin(hexc('#939a96'))[None,:],base)
    # plain steel tail pipes: a weld seam behind the skin, straw and blue heat tint toward the lip
    station = T.s[T.hot]
    seam = np.maximum(s01(.014, .004, np.abs(station - 14.102)), .7 * s01(.008, .002, np.abs(station - 14.288)))
    turn = np.arctan2(T.z[T.hot] - G.NOZ_Z, T.ay[T.hot] - G.NOZ_Y)
    brush = vnoise(np.stack([station * 5, np.cos(turn) * 26, np.sin(turn) * 26], 1))
    tint = s01(14.05, 14.30, station)[:, None]
    hot_col = to_lin(hexc('#746d66')) * (1 - tint) + to_lin(hexc('#5d5148')) * tint
    base[T.hot] = hot_col * (.90 + .14 * brush + .06 * mott[T.hot] - .30 * seam)[:, None]
    base = np.where(T.dark[:, None], to_lin(hexc('#151515'))[None, :], base)
    base = np.where(T.bright[:, None], to_lin(hexc('#c9cbcd'))[None, :], base)
    base += (to_lin(hexc('#141312')) - base) * T.gap[:, None]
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
    rough = 0.24 + 0.07 * (mott - 0.5) + 0.16 * lines + 0.08 * rivets + 0.12 * belly * streak + 0.22 * soot
    metal = np.zeros(T.M, np.float32)
    rough[T.duct] = .5
    rough[T.hot] = .30 + .12 * tint[:, 0] + .10 * brush + .15 * seam
    metal[T.hot] = .88
    metal[tube], rough[tube] = .8, .3
    rough = np.where(T.bay, 0.48, rough)
    metal = np.where(T.bay, 0.24, metal)
    rough = np.where(T.dark, 0.85, rough)
    rough = np.where(T.bright, 0.15, rough)
    metal = np.where(T.bright, 1.0, metal)
    rough, metal = rough + (.9 - rough) * T.gap, metal * (1 - T.gap)
    orm = np.zeros((H, W, 3), np.float32)
    orm[..., 0] = 1
    orm[T.iy, T.ix, 0] = np.clip(T.ao * (1 - .20 * lines) * (1 - .8 * holes), 0.12, 1)
    orm[T.iy, T.ix, 1] = np.clip(rough, 0.05, 1)
    orm[T.iy, T.ix, 2] = metal
    orm = fill(orm, T.mask)
    oi = Image.fromarray((np.flipud(orm) * 255 + 0.5).astype(np.uint8))
    # Area-filter linear material coverage independently of the fine paint edges.
    oi.resize((1040, 1040), Image.Resampling.BOX).save(os.path.join(OUT, 'nf5_orm.png'))
    del orm
    # normal map from the height field (UV-space gradient; smart-project islands keep metric aspect)
    hgt = np.zeros((H, W), np.float32)
    hgt[T.iy, T.ix] = -lines - .35 * rivets - 1.6 * holes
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
