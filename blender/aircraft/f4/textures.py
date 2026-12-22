"""F-4E skin painter (project venv: numpy, pillow, scipy).

  .venv/bin/python blender/aircraft/f4/textures.py [--livery <id>] [--quick]

Reads the bakes of build.py --bake (assets/aircraft/f4/_bake) and paints every texel from the point of the aircraft it lies
on. Without --livery: f4_color.jpg (the unmarked two-grey scheme of the repository), f4_orm.png, f4_normal.png and the
1024² copy for the far stand-in. With --livery: only the colour map of liveries/<id>.py and its entry in liveries.json.
--quick: every second texel (2048²), for judging a scheme. --proof DIR: only four views put together from the texels.

A livery module has META (the game's index entry) and paint(T) -> sRGB colour (M, 3) of the painted texels; T: Texels below.
Where: s metres aft of the radome tip, y to the right, z up (body frame, geom.py).
"""
import importlib.util
import json
import math
import os
import sys
import time

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
import geom as G  # noqa: E402
import panels  # noqa: E402

A = os.path.join(REPO, 'assets', 'aircraft', 'f4')
ORDER = ['panterler', '50yil', 'ataturk', '60yil', 'nato70', 'panter', 'kamuflaj']
CACHE = os.path.join(A, '_bake')
OUT = os.path.abspath(os.environ.get('GOKYUZU_TEX_OUT') or os.path.join(A, 'tex'))
Image.MAX_IMAGE_PIXELS = None
# as in skin.py (which needs bpy)
NAMES = ['skin', 'metal', 'dark', 'duct', 'fan', 'frame', 'nozzle', 'nozzle_in', 'black', 'tank', 'pod', 'pod_nose', 'tyre', 'strut', 'chrome', 'white', 'brake',
         'well', 'red', 'hook', 'liner', 'suit', 'vest', 'helmet', 'visor', 'mask', 'glove', 'boot', 'strap', 'seat', 'cushion', 'stripes', 'cockpit', 'console', 'glassdark']
CODE = {n: i + 1 for i, n in enumerate(NAMES)}
POS_OFF, POS_SCALE = np.array([6.5, 10.5, 2.5]), np.array([13.0, 21.0, 6.5])

# colour (sRGB), roughness, metal, mottling of the materials that no scheme repaints
FIXED = {
    'metal': ('#7f776d', .40, .85, .30), 'dark': ('#1a1a1b', .85, 0, .10), 'duct': ('#c9c9c4', .5, 0, .06), 'fan': ('#4a4a4c', .38, .8, .12), 'nozzle': ('#4d4845', .42, .78, .30),
    'nozzle_in': ('#2b2624', .75, .35, .35), 'black': ('#18191a', .5, 0, .10), 'pod': ('#b9b08d', .5, 0, .10), 'pod_nose': ('#3a3f2e', .5, 0, .08), 'tyre': ('#1c1c1c', .88, 0, .22),
    'strut': ('#cfd0cc', .42, 0, .12), 'chrome': ('#dcdcdc', .12, 1, .02), 'white': ('#e2e2dc', .38, 0, .10), 'brake': ('#4a3d35', .6, .5, .25), 'well': ('#cfcab2', .55, 0, .14),
    'red': ('#b81722', .45, 0, .10), 'hook': ('#c7c7c3', .42, .1, .15), 'liner': ('#2a2b2d', .6, 0, .08), 'suit': ('#5c6147', .9, 0, .16), 'vest': ('#454b35', .85, 0, .16),
    'helmet': ('#b9bbbc', .26, 0, .04), 'visor': ('#101114', .06, 0, .0), 'mask': ('#303330', .6, 0, .05), 'glove': ('#565b45', .85, 0, .12), 'boot': ('#191817', .5, 0, .12),
    'strap': ('#8a8265', .85, 0, .10), 'seat': ('#3b3d3f', .5, .15, .12), 'cushion': ('#474a35', .95, 0, .14), 'stripes': ('#e0b80f', .5, 0, .04), 'cockpit': ('#55595c', .6, 0, .10),
    'console': ('#242527', .55, 0, .10), 'glassdark': ('#0e1413', .12, 0, .0),
}


def s01(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


def lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - .055)


_NOISE = ndimage.zoom(np.random.default_rng(5).random((32, 32, 32), np.float32), 4, order=3, mode='grid-wrap', grid_mode=True)
_NOISE = ((_NOISE - _NOISE.mean()) / _NOISE.std() * .17 + .5).clip(0, 1).astype(np.float32)


_JIT = np.random.default_rng(9).random((1 << 20, 3), np.float32)


def noise(p):
    """Smooth value noise with a period of 32 units, one feature per unit: nearest cell of a fine grid, dithered."""
    i = np.floor(p * 4 + _JIT[np.arange(len(p)) & (1 << 20) - 1]).astype(np.int32) & 127
    return _NOISE[i[:, 0], i[:, 1], i[:, 2]]


def fbm(p, octaves=3):
    amp, tot, norm, q = 1.0, np.zeros(len(p), np.float32), 0.0, p.astype(np.float32)
    for _ in range(octaves):
        tot += amp * noise(q)
        norm += amp
        amp *= .55
        q = q * 2.03 + 17.3
    return tot / norm


class Texels:
    """All texels of the atlas with their place on the aircraft."""
    s01, hex = staticmethod(s01), staticmethod(hexc)

    def __init__(self, quick=False):
        k = 2 if quick else 1
        load = lambda n: np.load(os.path.join(CACHE, n + '.npy'), mmap_mode='r')[::k, ::k]
        cls = np.array(load('cls'))
        self.mask = cls > 0
        self.H, self.W = cls.shape
        self.iy, self.ix = np.nonzero(self.mask)
        self.M = len(self.iy)
        self.cls, self.part = cls[self.mask], np.array(load('part'))[self.mask]
        P = np.array(load('pos'))[self.mask] * POS_SCALE - POS_OFF
        B = G.from_bl(P)
        self.s, self.y, self.z = (B[:, i].astype(np.float32) for i in range(3))
        N = np.array(load('nrm'), np.float32)[self.mask] * 2 - 1
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-6
        self.ns, self.ny, self.nz = -N[:, 1], N[:, 0], N[:, 2]
        ao = np.load(os.path.join(CACHE, 'ao.npy')).astype(np.float32)
        ao = ndimage.gaussian_filter(ao, .8)
        f = ao.shape[0] / self.H
        self.ao = np.clip(ao[(self.iy * f).astype(int), (self.ix * f).astype(int)], 0, 1)
        self.ay = np.abs(self.y)
        self.parts = json.load(open(os.path.join(CACHE, 'parts.json')))
        self.P = np.stack([self.s, self.y, self.z], 1)
        self.skin = np.isin(self.cls, [CODE['skin'], CODE['frame']])
        self.tank = self.cls == CODE['tank']
        self.wing = self.on('wing', 'ctl_flap', 'ctl_aileron', 'ctl_slat', 'ctl_spoiler', 'slat_fairings')
        self.fin = self.on('fin', 'ctl_rudder') & ~self.on('fin_fittings')
        self.stab = self.on('ctl_stab')
        self.fus = ~(self.wing | self.fin | self.stab | self.tank | self.on('inner_pylon', 'wing_tank', 'centre_tank', 'chaff', 'pod'))
        self.up = self.nz > 0
        # the painted outer skin only: not the inside of doors, ducts and frames
        self.paint = self.skin | self.tank
        # the light was baked with the gear down: the outer faces of the doors hang in the dark under the wing there, but lie open
        # in the belly in flight
        door = self.on('gear_door') & self.skin
        self.ao[door] = .72 + .28 * self.ao[door]

    def on(self, *names):
        ids = [i + 1 for i, n in enumerate(self.parts) if n.startswith(names)]
        return np.isin(self.part, ids)

    def look(self, pic, u, v, ch):
        """Channel of a panels.py picture at (u, v) metres, bilinear, 0..1."""
        a = pic[..., ch]
        X, Y = np.clip(u * panels.PX, 0, a.shape[1] - 2), np.clip(v * panels.PX, 0, a.shape[0] - 2)
        x, y = X.astype(np.int32), Y.astype(np.int32)
        fx, fy = (X - x).astype(np.float32), (Y - y).astype(np.float32)
        return ((a[y, x] * (1 - fx) + a[y, x + 1] * fx) * (1 - fy) + (a[y + 1, x] * (1 - fx) + a[y + 1, x + 1] * fx) * fy) / 255

    # ---- drawing
    def put(self, col, c, w):
        """Lay colour c over col with weight w (all texels)."""
        i = np.flatnonzero(w > .002)
        k = np.clip(w[i], 0, 1)[:, None]
        col[i] = col[i] * (1 - k) + (hexc(c) if isinstance(c, str) else np.asarray(c, np.float32)) * k

    def stamp(self, col, img, plane, centre, width, side=0, mask=None, angle=0.0, facing=.2, alpha=1.0):
        """RGBA picture on the aircraft. plane: 'side' (centre s, z), 'top' / 'bottom' (centre s, |y| or y); width in metres
        along the picture's x axis. side +1 right, -1 left, 0 both. It reads correctly for the one who looks at it: on the
        right side the nose is to the right. 'top' and 'bottom': the picture's top points forward."""
        if angle:
            w0 = img.width
            img = img.rotate(angle, expand=True, resample=Image.BICUBIC)
            width = width * img.width / w0
        a = np.asarray(img.convert('RGBA'), np.float32) / 255
        h = width * a.shape[0] / a.shape[1]
        base = self.paint if mask is None else mask
        for sd in ((1, -1) if side == 0 else (side,)):
            if plane == 'side':
                m = base & (self.ny * sd > facing) & (np.abs(self.s - centre[0]) < width / 2) & (np.abs(self.z - centre[1]) < h / 2)
                i = np.flatnonzero(m)
                u, v = (centre[0] - self.s[i]) * sd / width + .5, (centre[1] - self.z[i]) / h + .5
            else:
                cy = centre[1] * sd
                m = base & ((self.nz > facing) if plane == 'top' else (self.nz < -facing)) & (np.abs(self.y - cy) < width / 2) & (np.abs(self.s - centre[0]) < h / 2)
                i = np.flatnonzero(m)
                u, v = ((self.y[i] - cy) if plane == 'top' else (cy - self.y[i])) / width + .5, (self.s[i] - centre[0]) / h + .5
            if len(i):
                # the picture is finer than the atlas: average it down to the texel size first
                k = .42 * a.shape[1] / width / min(max(math.sqrt(len(i) / (width * h)), 110), 300)
                b = a
                if k > .6:
                    b = np.dstack([a[..., :3] * a[..., 3:], a[..., 3]])
                    b = np.dstack([ndimage.gaussian_filter(b[..., c], k, mode='constant', truncate=3) for c in range(4)])
                    b[..., :3] /= np.maximum(b[..., 3:], 1e-4)
                self._blend(col, b, i, u, v, alpha)
        return col

    def _blend(self, col, a, i, u, v, alpha):
        H, W = a.shape[:2]
        X, Y = np.clip(u * W - .5, 0, W - 1.001), np.clip(v * H - .5, 0, H - 1.001)
        x, y = X.astype(np.int32), Y.astype(np.int32)
        fx, fy = (X - x)[:, None].astype(np.float32), (Y - y)[:, None].astype(np.float32)
        x1, y1 = np.minimum(x + 1, W - 1), np.minimum(y + 1, H - 1)
        q = (a[y, x] * (1 - fx) + a[y, x1] * fx) * (1 - fy) + (a[y1, x] * (1 - fx) + a[y1, x1] * fx) * fy
        k = q[:, 3:4] * alpha
        col[i] = col[i] * (1 - k) + q[:, :3] * k


# ---------------------------------------------------------------------------------------------------------------- the two greys
DARK, LIGHT, RADOME, TANK = '#6B747D', '#A3A5A6', '#1E1F22', '#4A5158'


def greys(T, dark=DARK, light=LIGHT, tank=TANK, radome=RADOME):
    """The Turkish two-grey scheme (data sheet section 11, items 26-28): dark above and behind, light nose sides, front of the
    intakes, fin and outer wing; dark below. Hard edges."""
    s, z, ay = T.s, T.z, T.ay
    col = np.tile(hexc(dark), (T.M, 1))
    e = .006
    # nose and intake sides. The upper edge follows the canopy sill; the light grey ends in a rounded corner on the intake
    # and in a slanted line above it (77-0296 through the solved camera)
    top = np.interp(s, [1.46, 1.56, 1.66, 1.9, 2.4, 3.0, 3.6, 4.3, 5.4, 6.56, 7.62], [2.9, 2.32, 2.25, 2.255, 2.33, 2.42, 2.49, 2.62, 2.88, 3.08, 3.20])
    end = np.where(z < 2.79, 6.98 + .28 * np.clip((z - 2.55) / .24, 0, 1) ** 2.4, 7.27 + (z - 2.79) * .95)
    side = T.fus & T.skin
    w = s01(top + e, top - e, z) * s01(end + e, end - e, s) * side * s01(-.80, -.70, T.nz) * ~(T.on('gun_fairing') & (s < 3.45))
    T.put(col, light, w)
    T.put(col, light, (T.fin & T.skin).astype(np.float32))
    # outer wing panels, upper side: light with the dark carried over the leading edge root
    T.put(col, light, T.wing * T.skin * (T.nz > 0) * s01(4.064 - e, 4.064 + e, ay))
    T.put(col, tank, T.tank.astype(np.float32))
    fin_pod(T, col)
    radome_paint(T, col, radome)
    return col


def fin_pod(T, col, c='#8e969d'):
    """Front of the antenna body at the fin tip (77-0286: light blue-grey; the special fins have it in a colour of theirs)."""
    T.put(col, c, (T.on('parts_2020') & T.skin & (T.z > 4.6)).astype(np.float32))


def radome_paint(T, col, c=RADOME):
    """Radome and the front of the gun fairing."""
    T.put(col, c, T.on('fuselage', 'pitot') * T.skin * s01(.004, -.004, T.s - np.interp(T.z, [1.4, 1.8, 2.2], [1.40, 1.36, 1.30])))
    T.put(col, c, T.on('gun_fairing') * T.skin * s01(1.32, 1.31, T.s))


# ---------------------------------------------------------------------------------------------------------------- relief and wear
class Surface:
    """What all schemes share: panel lines, rivets, patches, dirt, metals; roughness, metal and height."""

    def __init__(self, T):
        PI = panels.build()
        s, y, z, ay, nz, ny = T.s, T.y, T.z, T.ay, T.nz, T.ny
        L, R, D = (np.zeros(T.M, np.float32) for _ in range(3))

        def use(m, name, v):
            i = np.flatnonzero(m)
            L[i], R[i] = T.look(PI[name], s[i], v[i], 0), T.look(PI[name], s[i], v[i], 1)
            D[i] = T.look(PI[name], s[i], v[i], 2) - 128 / 255
        self.halo = np.zeros(T.M, np.float32)
        soft = {n: ndimage.uniform_filter(p[..., 0], 21) for n, p in PI.items()}          # dirt that has gathered along the joints

        def use(m, name, v, use=use):
            use(m, name, v)
            i = np.flatnonzero(m)
            self.halo[i] = T.look(soft[name][..., None], s[i], v[i], 0)
        solid = T.skin | (T.cls == CODE['metal'])
        flank = solid & T.fus & (np.abs(ny) > np.abs(nz) * .9)
        use(flank, 'fus', z)
        use(solid & T.fus & ~flank & (nz > 0), 'spine', ay)
        use(solid & T.fus & ~flank & (nz <= 0), 'belly', ay)
        use(T.fin & solid, 'fin', z)
        use(T.wing & T.skin & (nz > 0), 'wing_up', ay)
        use(T.wing & T.skin & (nz <= 0), 'wing_low', ay)
        use(T.stab, 'stab', ay)
        # tanks and pod: joints of the three sections, the long seam, filler caps
        for m, s0, s1, zc in ((T.on('centre_tank'), *T_SPAN['centre'], None), (T.on('wing_tank'), *T_SPAN['wing'], None)):
            i = np.flatnonzero(m & T.tank)
            if len(i):
                f = (s[i] - s0) / (s1 - s0)
                for q in (.075, .215, .30, .72, .945):
                    d = np.abs(f - q) * (s1 - s0)
                    L[i] = np.maximum(L[i], s01(.008, .002, d))
                    ph = (np.arctan2(nz[i], ny[i]) * .33) % .05 - .025
                    R[i] = np.maximum(R[i], s01(.006, .002, np.hypot(d - .02, ph)))
                L[i] = np.maximum(L[i], .7 * s01(.03, .008, np.abs(nz[i])) * (np.abs(f - .5) < .43))
        self.line, self.rivet, self.patch = L, R, D
        P = T.P
        mott = fbm(P * 1.7 + 3, 3) - .5
        fine = fbm(P * np.array([5, 9, 9]) + 40, 2) - .5
        flow = fbm(P * np.array([.55, 7, 7]) + 11, 3)                       # streaks along the airflow
        run = fbm(P * np.array([9, 9, .8]) + 23, 2)                         # runs down the sides
        self.mott = mott
        # dirt: collects at the lines, behind the wing roots, on the belly and round the gear
        belly = s01(.1, -.7, nz) * T.fus
        dirt = .10 + .20 * s01(.45, .75, flow) + .10 * s01(.5, .8, run) * (np.abs(ny) > .5) + .30 * belly * s01(6, 9, s)
        dirt += .22 * (1 - T.ao) + .9 * self.halo * (.4 + 1.2 * s01(.4, .7, flow))
        dirt += .22 * T.wing * s01(.40, .75, flow) * s01(G.hinge_s(0) - 1.0, G.hinge_s(0) + .4, s + .30 * ay)
        self.dirt = np.clip(dirt, 0, 1)
        # engine heat on the skin over and behind the nozzles
        burn = T.fus * s01(12.6, 14.6, s) * s01(2.35, 1.75, z) + .55 * T.fus * s01(1.95, 1.60, z) * s01(12.0, 13.6, s)
        self.burn = np.clip(burn * (.55 + .8 * flow), 0, 1)
        # sheets that wear no paint on any of the aircraft (77-0296, 77-0288, 77-0303): the stepped heat shield over each nozzle,
        # the lip round the nozzle and the tail cone behind the fin
        flat = T.fus & T.skin & (np.abs(ny) > .15)
        e = lambda v, a: s01(-.003, .003, v - a)
        shield = e(s, 14.77) * e(z, np.interp(s, [14.77, 16.4], [2.38, 2.405])) * e(np.interp(s, [14.77, 15.84, 16.40, 16.67], [2.52, 2.715, 2.82, 2.84]), z) * (s < 16.67)
        lip = e(s, 14.11) * e(14.77, s) * e(2.375, z)
        cone = e(s, 16.67) * T.fus * T.skin * ~T.on('fin_fittings', 'chute_door')           # the mast and the parachute door are painted
        self.shield, self.lip, self.cone = shield * flat, lip * flat, cone
        self.bare = np.maximum(np.maximum(self.shield, self.lip), cone) * ~T.on('parts_2020')
        self.dirt *= 1 - .6 * self.bare
        self.gun = T.on('gun_fairing', 'gear_door_nose_fwd') * s01(3.6, 1.0, s) * s01(.35, .7, flow) * s01(.3, -.5, nz) * .55
        self.flow, self.fine, self.run = flow, fine, run

    def finish(self, T, col, wear=1.0):
        """sRGB scheme -> linear colour of all texels with patches, wear and the fixed materials."""
        base = lin(col)
        k = T.paint.astype(np.float32)
        base *= (1 + k * wear * (.16 * self.mott + .10 * self.fine + .34 * self.patch * T.skin))[:, None]
        d = (self.dirt * wear * k)[:, None]
        base = base * (1 - .42 * d) + lin(hexc('#3a352d')) * .20 * d * base.mean(1, keepdims=True) / .16
        base *= (1 - .40 * self.line * k)[:, None]
        base *= (1 - .34 * self.rivet * k)[:, None]
        for w, c, a in ((self.burn * T.skin, '#2d2622', .62), (self.gun, '#191817', .8)):
            w = (w * a)[:, None]
            base = base * (1 - w) + lin(hexc(c)) * w
        # worn leading edges and steps: bare metal shows in small flakes
        edge = T.skin * (T.ns < -.72) * (T.wing | T.fin | T.stab) * s01(.60, .72, fbm(T.P * 16 + 5, 2)) * .6 * wear
        base = base * (1 - edge[:, None]) + lin(hexc('#9b9a96')) * edge[:, None]
        for n, (c, r, m, q) in FIXED.items():
            i = np.flatnonzero(T.cls == CODE[n])
            if not len(i) or n == 'tank':
                continue
            v = lin(hexc(c)) * (1 + q * (1.6 * self.mott[i] + 1.1 * self.fine[i]))[:, None]
            base[i] = v
        self._special(T, base)
        return np.clip(base, 0, 1)

    def _special(self, T, base):
        s, z, ay = T.s, T.z, T.ay
        # bare rear end: single sheets of different tone, straw and blue temper colours, soot behind the nozzles
        m = T.cls == CODE['metal']
        inner = T.stab & T.skin & (ay < 1.31)
        i = np.flatnonzero(self.bare > 0)
        c = np.empty((len(i), 3), np.float32)
        pale, warm, cone = lin(hexc('#b3a898')), lin(hexc('#7d6f60')), lin(hexc('#918d87'))
        q = s01(14.9, 16.2, s[i] + .25 * (self.flow[i] - .5))[:, None]
        c[:] = pale * (1 - q) + warm * q
        k = self.cone[i][:, None]
        c = c * (1 - k) + cone * (1 - .22 * s01(17.3, 17.9, s[i]))[:, None] * k
        door = (np.abs(s[i] - 17.02) < .31) & (np.abs(z[i] - 2.89) < .125) & (np.abs(T.ny[i]) > .4)
        c = np.where((door & (T.y[i] > 0))[:, None], lin(hexc('#69737c')), np.where(door[:, None], c * .82, c))
        seal = (np.abs(s[i] - 17.35) < .012) & (z[i] > 2.88)
        c = np.where(seal[:, None], lin(hexc('#8d9a5a')), c)
        c *= (1 + .38 * self.mott[i] + .30 * self.fine[i] - .20 * s01(.5, .8, self.run[i]))[:, None]
        c *= (1 - .50 * self.line[i] - .30 * self.rivet[i])[:, None]
        soot = s01(15.4, 16.6, s[i]) * s01(2.75, 2.42, z[i]) * (1 - self.cone[i])
        c = c * (1 - .7 * soot[:, None]) + lin(hexc('#2a221c')) * .7 * soot[:, None]
        k = self.bare[i][:, None]
        base[i] = base[i] * (1 - k) + c * k
        i = np.flatnonzero((m & T.fus) | inner)
        sheet = np.floor(s[i] / .46) * 7.1 + np.floor((z[i] + ay[i] * .8) / .33) * 3.7
        tone = (np.sin(sheet * 12.9898) * 43758.5453) % 1
        c = lin(np.stack([.52 + .10 * tone, .485 + .10 * tone, .44 + .11 * tone], 1).astype(np.float32))
        fl = self.flow[i]
        heat = np.clip(s01(2.75, 1.7, z[i]) * s01(13.0, 14.4, s[i]) * s01(18.4, 15.5, s[i]) * (.5 + .9 * fl), 0, 1)
        heat = np.where(inner[i] & (T.nz[i] > 0), .22 * heat, heat)                     # the upper side stays grey metal
        c = c * (1 - .75 * heat[:, None]) + lin(hexc('#3a2b22')) * .75 * heat[:, None]
        blue = s01(.35, .55, heat) * s01(.85, .6, heat) * s01(.45, .62, self.fine[i] + .5)
        c = c * (1 + blue[:, None] * np.array([-.22, -.05, .22], np.float32))
        c *= (1 - .55 * self.line[i] - .25 * self.rivet[i] - .35 * s01(.55, .8, fl) * heat)[:, None] * (1 + .3 * self.mott[i])[:, None]
        k = inner[i][:, None] * s01(17.75, 18.0, s[i])[:, None] * s01(1.31, .5, ay[i])[:, None]
        k = k * np.where(T.nz[i] > 0, .35, 1)[:, None]
        c = c * (1 - .5 * k) + lin(hexc('#33241b')) * .5 * k
        up = (inner[i] & (T.nz[i] > 0))[:, None]                                       # grey-brown, hardly paler than the paint beside it
        c = np.where(up, c * .30 + lin(hexc('#76726e')) * .58, c)
        base[i] = c
        # leading edge of the stabilator: bright bare sheet over the whole span
        w = (T.stab & T.skin) * s01(.034, .020, (s - G.stab_le(ay)) / np.maximum(G.stab_te(ay) - G.stab_le(ay), .5))
        self.edge = w
        w = w[:, None] * .9
        base[:] = base * (1 - w) + lin(hexc('#b9b6b0')) * (1 + .4 * self.mott)[:, None] * w
        self.inner = inner
        # feathers: blue-grey at the hinge, brown further aft, black streaks, a bright worn ridge
        i = np.flatnonzero(T.on('petal'))
        c0 = noz()
        d = np.stack([s[i], T.y[i], z[i]], 1) - c0[0]
        x = np.clip((d @ c0[1] + .62) / .62, 0, 1)
        a = np.arctan2(d @ c0[2], d[:, 1])
        c = lin(hexc('#8b8279'))[None] * (1 - x[:, None]) + lin(hexc('#6e5f52'))[None] * x[:, None]
        st = .5 + .5 * np.sin(a * 190 + 3 * np.sin(x * 9))
        c = c * (1 - .35 * (st * s01(.2, .9, x))[:, None])
        temper = np.exp(-((x - .30) / .10) ** 2)
        c = c * (1 + temper[:, None] * np.array([-.10, .02, .22], np.float32) + np.exp(-((x - .52) / .12) ** 2)[:, None] * np.array([.30, .12, -.08], np.float32))
        c *= (1 - .6 * s01(.93, 1.0, x))[:, None]
        inside = T.cls[i] == CODE['nozzle_in']
        c[inside] = lin(hexc('#4a423b'))[None] * (.55 + .5 * st[inside])[:, None] * (1 - .35 * x[inside])[:, None]
        base[i] = c
        # tyres: dusty flanks; wheel wells: hydraulic stains; striped handles
        i = np.flatnonzero(T.cls == CODE['well'])
        door = T.on('gear_door')[i]                              # open to the daylight and wiped: paler, hardly stained (77-0286, 77-0296)
        base[i[door]] = lin(hexc('#cbc7bc')) * (1 + .22 * self.mott[i[door]] + .15 * self.fine[i[door]])[:, None]
        w = (s01(.52, .72, self.run[i]) * np.where(door, .10, .45))[:, None]
        base[i] = base[i] * (1 - w) + lin(hexc('#5d5238')) * w
        i = np.flatnonzero(T.cls == CODE['stripes'])
        q = ((s[i] * 1.0 + T.y[i] * 1.0 + z[i]) / .028) % 1 > .5
        base[i[q]] = lin(hexc('#151515'))
        # main wheels: grey rims with brake dust (only the nose wheels are white); red slip mark on the nose rims
        i = np.flatnonzero(T.on('wheel_main') & (T.cls == CODE['white']))
        base[i] = lin(hexc('#8d887b')) * (1 + .5 * self.mott[i] + .3 * self.fine[i])[:, None]
        i = np.flatnonzero(T.on('wheel_nose') & (T.cls == CODE['white']))
        a = np.arctan2(z[i] - (G.NOSE_CZ + G.NOSE_R - .008), s[i] - G.NOSE_S)
        r = np.hypot(z[i] - (G.NOSE_CZ + G.NOSE_R - .008), s[i] - G.NOSE_S)
        w = (np.clip((.011 - np.abs(a - .6) * r) / .005 + .5, 0, 1) * (np.abs(a - .6) < 1))[:, None]
        base[i] = base[i] * (1 - w) + lin(hexc('#b81722')) * w

    def orm(self, T):
        """Occlusion, roughness, metal."""
        rough = np.full(T.M, .5, np.float32)
        metal = np.zeros(T.M, np.float32)
        k = T.paint
        rough[k] = (.46 + .14 * self.mott + .16 * self.dirt + .10 * self.line)[k]
        rad = (T.on('fuselage', 'pitot') & (T.s < 1.41)) | (T.on('gun_fairing') & (T.s < 1.315))
        rough[rad & T.skin] = (.33 + .10 * self.mott)[rad & T.skin]
        rough[T.tank] = (.40 + .15 * self.mott + .12 * self.dirt)[T.tank]
        for n, (_, r, m, q) in FIXED.items():
            i = T.cls == CODE[n]
            rough[i], metal[i] = r + .25 * q * self.fine[i] + .3 * q * self.mott[i], m
        i = self.inner | ((T.cls == CODE['metal']) & T.fus)
        rough[i], metal[i] = np.clip(.38 + .35 * self.burn + .25 * self.fine, .2, .8)[i], np.clip(.92 - .5 * self.burn, .3, 1)[i]
        i = T.on('petal') & (T.cls == CODE['nozzle'])            # scaled steel, paler in the sun than it is shiny (77-0286)
        rough[i], metal[i] = (.50 + .25 * self.fine)[i], .45
        i = self.inner & (T.nz > 0)                              # stabilator, upper side: dull grey sheet, not a mirror for the ground
        rough[i], metal[i] = (.50 + .25 * self.fine)[i], .22
        w = np.maximum(self.bare, self.edge)
        rough, metal = rough * (1 - w) + (.46 + .2 * self.fine + .25 * self.mott) * w, metal * (1 - w) + .55 * w
        occ = np.clip(T.ao ** .85 * (1 - .22 * self.line), .08, 1)
        return np.stack([occ, np.clip(rough, .05, 1), np.clip(metal, 0, 1)], 1)

    def height(self, T):
        h = -.62 * self.line - .34 * self.rivet * (1 - .5 * self.bare)      # flush rivets: more colour than relief
        i = np.flatnonzero(T.cls == CODE['tyre'])
        h[i] += .25 * self.fine[i]
        i = np.flatnonzero(np.isin(T.cls, [CODE[n] for n in ('suit', 'vest', 'cushion', 'glove')]))
        h[i] += 2.2 * fbm(T.P[i] * 26, 2)
        return h


T_SPAN = {'centre': (6.30, 12.75), 'wing': (G.TANK_S0, G.TANK_S0 + 6.11)}            # geom.py centre_tank(), wing_tank()


def noz():
    ax = np.array([math.cos(G.NOZ_TILT), 0, -math.sin(G.NOZ_TILT)])
    return np.array([G.NOZ_S1, G.NOZ_Y, G.NOZ_Z - .02]), ax, np.array([math.sin(G.NOZ_TILT), 0, math.cos(G.NOZ_TILT)])


# ---------------------------------------------------------------------------------------------------------------- output
class Writer:
    def __init__(self, T):
        self.T = T
        self.near = ndimage.distance_transform_edt(~T.mask, return_distances=False, return_indices=True)

    def image(self, v):
        T = self.T
        a = np.zeros((T.H, T.W) + v.shape[1:], np.float32)
        a[T.iy, T.ix] = v
        return a[self.near[0], self.near[1]]

    def save(self, v, name, size=None, **k):
        im = Image.fromarray((np.flipud(np.clip(self.image(v), 0, 1)) * 255 + .5).astype(np.uint8))
        if size and size != im.width:
            im = im.resize((size, size), Image.Resampling.BOX if name.endswith('.png') else Image.Resampling.LANCZOS)
        os.makedirs(OUT, exist_ok=True)
        tmp = os.path.join(OUT, '.' + name)
        im.save(tmp, **k)
        os.replace(tmp, os.path.join(OUT, name))


def proof(T, base, path, ppm=100):
    """Left, right, top and bottom view of the painted aircraft, put together from the texels alone (no renderer)."""
    c = srgb(base) * (.55 + .45 * T.ao)[:, None]
    outer = np.isin(T.cls, [CODE[n] for n in ('skin', 'tank', 'metal', 'frame', 'dark', 'nozzle', 'pod', 'black', 'white', 'tyre', 'strut')])
    views = []
    for n, d, u, v, box in ((-T.ny, -T.y, T.s, -T.z, (-.7, 18.9, -5.1, -.3)), (T.ny, T.y, -T.s, -T.z, (-18.9, .7, -5.1, -.3)),
                            (T.nz, T.z, T.s, -T.y, (-.7, 18.9, -6.0, 6.0)), (-T.nz, -T.z, T.s, T.y, (-.7, 18.9, -6.0, 6.0))):
        i = np.flatnonzero(outer & (n > .02) & (u > box[0]) & (u < box[1]) & (v > box[2]) & (v < box[3]))
        i = i[np.argsort(d[i])]
        im = np.full((int((box[3] - box[2]) * ppm) + 1, int((box[1] - box[0]) * ppm) + 1, 3), .62, np.float32)
        im[((v[i] - box[2]) * ppm).astype(int), ((u[i] - box[0]) * ppm).astype(int)] = c[i] * (.72 + .28 * n[i])[:, None]
        views.append(im)
    side, plan = np.concatenate(views[:2], 0), np.concatenate(views[2:], 0)
    w = max(side.shape[1], plan.shape[1])
    Image.fromarray((np.clip(np.concatenate([np.pad(x, ((0, 0), (0, w - x.shape[1]), (0, 0))) for x in (side, plan)], 0), 0, 1) * 255).astype(np.uint8)).save(path, quality=92)


def livery(name):
    spec = importlib.util.spec_from_file_location('f4_livery_' + name, os.path.join(HERE, 'liveries', name + '.py'))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def main():
    t = time.time()
    quick = '--quick' in sys.argv
    T = Texels(quick)
    print(f'[f4 tex] {T.M} texels {time.time() - t:.1f} s')
    S = Surface(T)
    print(f'[f4 tex] surface {time.time() - t:.1f} s')
    names = sys.argv[sys.argv.index('--livery') + 1].split(',') if '--livery' in sys.argv else [None]
    W = Writer(T)
    for n in names:
        L = livery(n) if n else None
        col = L.paint(T) if n else greys(T)
        base = S.finish(T, col, getattr(L, 'WEAR', 1.0) if n else 1.0)
        suffix = f'_{n}' if n else ''
        if '--proof' in sys.argv:
            proof(T, base, os.path.join(sys.argv[sys.argv.index('--proof') + 1], f'proof{suffix}.jpg'))
            print(f'[f4 tex] proof of {n or "two greys"} {time.time() - t:.1f} s')
            continue
        W.save(srgb(base), f'f4_color{suffix}.jpg', None if n else 2048, quality=95, subsampling=0)      # the plain greys only show until a paint is loaded
        W.save(srgb(base * (.45 + .55 * T.ao)[:, None]), f'f4_color{suffix}_lod.jpg', 512 if n else 1024, quality=90)
        if n:
            sys.path.append(os.path.join(REPO, 'blender', 'common'))
            import brand
            brand.write_livery_index(os.path.join(A, 'liveries.json'), 'f4', n, {**L.META, 'url': f'f4_livery_{n}.glb'})
        print(f'[f4 tex] {n or "two greys"} {time.time() - t:.1f} s')
    if names != [None] and '--proof' not in sys.argv:            # the menu shows the paints in the order of the file
        idx = os.path.join(A, 'liveries.json')
        have = json.load(open(idx, encoding='utf-8'))
        with open(idx + '.new', 'w', encoding='utf-8') as f:
            json.dump({k: have[k] for k in sorted(have, key=lambda k: ORDER.index(k) if k in ORDER else 99)}, f, ensure_ascii=False, indent=1)
        os.replace(idx + '.new', idx)
    if names == [None] and '--proof' not in sys.argv:
        # steps of 3 % after a light smoothing: not visible, and even areas compress to almost nothing
        im = ndimage.gaussian_filter(np.flipud(W.image(S.orm(T))), (1.6, 1.6, 0))
        k = 1024 if quick else 1536
        im = np.asarray(Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).resize((k, k), Image.Resampling.BOX), np.float32)
        Image.fromarray(np.clip(np.round(im / 8) * 8, 12, 255).astype(np.uint8)).save(os.path.join(OUT, 'f4_orm.png'))
        h = ndimage.gaussian_filter(W.image(S.height(T)), .7)
        gy, gx = np.gradient(h)
        n = np.stack([-gx * .75, -gy * .75, np.ones_like(h)], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        q = np.round(np.flipud(n) * 127)
        q[(np.abs(q[..., 0]) < 4) & (np.abs(q[..., 1]) < 4)] = (0, 0, 127)              # truly flat between the joints
        Image.fromarray((q + 128).astype(np.uint8)).save(os.path.join(OUT, 'f4_normal.png'))
        print(f'[f4 tex] relief {time.time() - t:.1f} s')


if __name__ == '__main__':
    main()
