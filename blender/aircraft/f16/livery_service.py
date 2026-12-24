"""What the Turkish service F-16s have in common, for the liveries on a grey jet (liveries/*.py): the three greys, the
stencils and roundels, and the 2014 pair of tiger jets, which differ in colour only. Drawing kit: livery_shapes.py.

Greys: FS 36118 above, FS 36270 on the nose and the fin, FS 36375 below, matched by eye to daylight photographs (93-0003,
92-0013, 92-0001) in the game's own light: its sun is warm, so they are bluer here than the paint is. Roundels: fuselage sides, upper left and lower right wing. The pair on the
fuselage was measured on five photographs (90-0014, 88-0035, 92-0013, 92-0014, 93-0674) through a camera solved for each from the nose,
the fin, the wheels and the nozzle: station 7.58 … 7.78, 0.40 m across, low on the shoulder, just ahead of the walkway's corner.
"""
import numpy as np
from PIL import Image, ImageDraw
import f16_layout as LY
import livery_shapes as LS

UPPER, MIDDLE, LOWER, RADOME = '#66717d', '#7f8c9b', '#8f9ba8', '#7d8895'
MATERIALS = {'skin_plain': {'color': 0x7d8895}}
BLACK = '#17181d'


def grey(sf, S, Y, Z, NZ, regs):
    """The service scheme: (col, radome mask)."""
    fus, wu, wl, su, sl, fin, misc = regs
    reg = sf.REG
    col = np.broadcast_to(LS.srgb(LOWER), (*S.shape, 3)).copy()
    body = reg == fus
    s, y, z, nz = S[body], Y[body], Z[body], NZ[body]
    c = np.broadcast_to(LS.srgb(LOWER), (*s.shape, 3))
    wave = .05 * LS.noise(s * 1.3, z * 2, 3)
    side = LS.smooth(1.84, 1.92, z + wave * .6) * LS.smooth(-.55, -.35, nz)
    c = LS.ink(c, side, MIDDLE)
    aft = LS.smooth(-.05, .05, s - (4.05 + .75 * (2.45 - z)) + wave)              # the dark grey starts under the canopy
    c = LS.ink(c, side * aft, UPPER)
    col[body] = c
    for r, tone in ((wu, UPPER), (su, UPPER), (wl, LOWER), (sl, LOWER), (fin, MIDDLE), (misc, LOWER)):
        col[reg == r] = LS.srgb(tone)
    for name, tone in (('DORSAL', MIDDLE), ('FCAP', MIDDLE), ('CANF', UPPER), ('VF_RO', MIDDLE), ('VF_RI', MIDDLE), ('VF_LO', MIDDLE), ('VF_LI', MIDDLE)):
        col[LS.region(LY, name)] = LS.srgb(tone)
    radome = body & (S < 2.205)
    col[radome] = LS.srgb(RADOME)
    return col, radome


def marks(ov, LY, PT, fus_px_at, paste, wings=True):
    """Roundels and the orange turbine line."""
    k, kw = LY.K_FUS, LY.K_WING
    for side, sg in (('L', -1), ('R', 1)):
        paste(ov, LS.roundel(round(.40 * k)), *fus_px_at(side, 7.69, sg * .74, 2.14))
        a, b = fus_px_at(side, 11.30, sg * .85, 1.84), fus_px_at(side, 11.34, sg * .8, 1.25)
        ImageDraw.Draw(ov).line([a, b], fill=(206, 104, 44, 235), width=max(2, round(.022 * k)))
    if wings:
        for name in ('WU_L', 'WL_R'):
            u, v = LY.planar_px(name, 9.75, 3.45, *LY.PLANAR_FLIPS[name])
            paste(ov, LS.roundel(round(.50 * kw)), u, v)


def flag(height, mirror):
    """The national flag, 2:3; the crescent leads."""
    g = height * 4
    im = Image.new('RGBA', (round(g * 1.5), g), (205, 28, 36, 255))
    e = LS.crescent_star(g / 2, mirror=mirror)
    x = round(g * .25)
    im.alpha_composite(e, (im.width - x - e.width if mirror else x, (g - e.height) // 2))
    return im.resize((round(height * 1.5), height), Image.LANCZOS)


def on_fin(ov, LY, paste, side, s, z, stamp, angle=0.0):
    name = f'FIN_{side}'
    paste(ov, stamp, *LY.planar_px(name, s, z, *LY.PLANAR_FLIPS[name]), angle=angle)


# ---------------------------------------------------------------- the pair of the NATO Tiger Meet 2014
class Tiger2014:
    """94-0090 (red) and 93-0691 (blue): one drawing, two sets of colours."""

    def __init__(self, data, base, slash, slash_fin, glow):
        self.layers = [(tone, LS.side_field(q)) for tone, q in data['poster'] if q]
        self.base, self.slash, self.slash_fin, self.glow = base, slash, slash_fin, glow
        q = lambda *p: LS.Field([list(p)], LS.SIDE_BOX)
        # black field of the aft fuselage above this line, white spears and slashes, read off the left side pictures
        self.field = LS.Field([[(9.02, 2.62), (9.55, 2.38), (10.2, 2.17), (11.05, 2.02), (11.9, 1.95), (13.42, 1.93), (13.42, 3.3), (9.02, 3.3)]], LS.SIDE_BOX)
        self.spears = LS.Field([[(11.38, 2.50), (13.36, 2.44), (13.36, 2.21)]], LS.SIDE_BOX), LS.Field([[(10.85, 2.22), (12.95, 2.06), (12.95, 1.97)]], LS.SIDE_BOX)
        cut = lambda s, z, l, h, w: [(s, z), (s + .22 * l + w * .42, z - .34 * h), (s + .62 * l + w * .56, z - .72 * h), (s + l + w * .35, z - h), (s + l - w * .25, z - h), (s + .42 * l - w * .02, z - .62 * h), (s + .14 * l, z - .28 * h)]
        self.cuts = LS.Field([cut(9.62, 2.68, .72, .72, .22), cut(10.24, 2.84, .86, .88, .30), cut(10.98, 3.04, 1.05, 1.06, .36), cut(11.86, 3.42, 1.35, 1.44, .44)], LS.SIDE_BOX)
        self.swoosh = q((12.72, 3.10), (13.02, 2.90), (13.42, 2.78), (14.25, 2.74), (14.25, 3.05), (13.55, 3.00), (13.12, 3.10))
        self.below = q((13.02, 2.80), (13.45, 2.70), (14.25, 2.66), (14.25, 2.60), (13.35, 2.58))

    def poster(self, col, s, z, soft=.003):
        for tone, f in self.layers:
            col = LS.ink(col, f.cover(s, z, 0, soft), tone)
        return col

    def root(self, col, s, z):
        col = LS.ink(col, self.cuts.cover(s, z), self.slash_fin)
        shade = LS.srgb('#8d9298') + (LS.srgb('#e6e8ec') - LS.srgb('#8d9298')) * LS.smooth(2.76, 3.02, z)[..., None]
        col = LS.ink(col, self.below.cover(s, z), self.slash_fin)
        return LS.ink(col, self.swoosh.cover(s, z), shade)

    def paint(self, sf, S, Y, Z, NZ, PT, regs, stabs):
        fus, wu, wl, su, sl, fin, misc = regs
        reg, LY = sf.REG, PT.LY
        col, radome = grey(sf, S, Y, Z, NZ, regs)
        body = reg == fus
        s, z = S[body], Z[body]
        f = self.field.at(s, z)
        black = LS.smooth(-.004, .004, f) * LS.smooth(1.93, 1.945, z)
        c = LS.ink(col[body], LS.smooth(-.10, 0, f) * .55 * LS.smooth(1.93, 1.945, z) * LS.smooth(9.2, 10.2, s), '#d6dade')      # its pale edge
        c = LS.ink(c, black, self.base)
        c = LS.ink(c, black * self.cuts.cover(s, z), self.slash)
        for spear in self.spears:
            c = LS.ink(c, black * spear.cover(s, z), '#dfe2e6')
        col[body] = c
        tail = reg == fin
        s, z = S[tail], Z[tail]
        c = np.broadcast_to(LS.srgb(self.base), (*s.shape, 3)).copy()
        high = LS.smooth(3.12, 3.16, z)
        c = self.root(c, s, z) * (1 - high[..., None]) + self.poster(c, s, z) * high[..., None]
        # the front of the root, where the lettering stands: slashes only
        front = 1 - LS.smooth(-.01, .01, s - (12.72 - .75 * (z - 3.1)))
        c = c * (1 - front[..., None]) + self.root(np.broadcast_to(LS.srgb(self.base), (*s.shape, 3)), s, z) * front[..., None]
        col[tail] = LS.ink(c, LS.smooth(4.80, 4.805, z), self.base)
        r = LS.region(LY, 'DORSAL')
        z = LS.dorsal_z(PT, LY, S[r])
        col[r] = self.root(np.broadcast_to(LS.srgb(self.base), (*z.shape, 3)), S[r], z)
        col[LS.region(LY, 'FCAP')] = LS.srgb(self.base)
        for name in ('VF_RO', 'VF_LO'):                                    # black ventral fins with the small tiger
            r = LS.region(LY, name)
            c = np.broadcast_to(LS.srgb(self.base), (*S[r].shape, 3))
            col[r] = self.small(c, S[r], Z[r])
        if stabs:
            w = reg == su
            s, y = S[w], np.abs(Y[w]) - PT.STAB_Y0
            d = LS.stripes(y * .8 - .55 * (s - 13.2), s * .7, .36, .50, seed=61, wobble=.3, fork=.4)
            c = LS.ink(np.broadcast_to(LS.srgb(self.base), (*s.shape, 3)), LS.smooth(-.003, .003, d), self.slash)
            wedge = LS.Field([[(12.55, .30), (14.3, .52), (14.3, .22)]], (12, 15, -.5, 3))
            col[w] = LS.ink(c, wedge.cover(s, y), '#dfe2e6')
        return col, radome

    def small(self, col, s, z):
        """The head of the fin once more, about a third of its size, on the ventral fin."""
        u, v = 13.55 + (s - 10.98) / .30, 3.98 + (z - .98) / .30
        inside = LS.smooth(1.02, .92, np.hypot((u - 13.62) / .66, (v - 3.98) / .72))
        return LS.ink(col, inside, self.poster(np.broadcast_to(LS.srgb(self.base), (*np.shape(s), 3)), u, v, .009))

    def marks(self, ov, LY, PT, fus_px_at, paste, tone_cap):
        marks(ov, LY, PT, fus_px_at, paste)
        kt = LY.K_TAIL
        white = (232, 234, 238, 255)
        for side in 'LR':
            a, b = (12.18, .46) if side == 'L' else (12.52, -.46)
            rim = None if side == 'L' else (23, 24, 29, 255)               # (read from this side the word starts on the pale fur)
            on_fin(ov, LY, paste, side, a, 3.375, LS.letters('192', .20 * kt, white, rim, weight=1.6, rim=.8, slant=.30, gap=2.0, stretch=1.25))
            on_fin(ov, LY, paste, side, a + b * 1.04, 3.415, LS.letters("NCİ", .052 * kt, white, None, weight=1.1, slant=.30, gap=2.0, stretch=1.2))
            on_fin(ov, LY, paste, side, a + b * .96, 3.325, LS.letters('FİLO', .056 * kt, white, None, weight=1.1, slant=.30, gap=2.0, stretch=1.2))
            on_fin(ov, LY, paste, side, 12.45, 3.185, LS.letters('KAPLANLAR', .105 * kt, white, rim, weight=1.5, rim=.9, slant=.30, gap=2.1, stretch=1.22))
            on_fin(ov, LY, paste, side, 14.02, 4.915, LS.letters('NTM 2014', .092 * kt, tone_cap, None, weight=1.3, slant=.25, gap=2.0, stretch=1.25))
            on_fin(ov, LY, paste, side, 14.76, 4.915, flag(round(.115 * kt), side == 'R'))
            name = f'VF_{side}O'
            flip = LY.PLANAR_FLIPS[name]
            paste(ov, LS.letters('192', .13 * kt, white, None, weight=1.6, slant=.25, gap=2.0, stretch=1.15), *LY.planar_px(name, 11.46, 1.03, *flip))
            paste(ov, LS.letters('TIGERS', .072 * kt, white, None, weight=1.4, slant=.25, gap=2.1, stretch=1.25), *LY.planar_px(name, 11.50, .88, *flip))
