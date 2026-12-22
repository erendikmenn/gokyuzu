"""Tiger livery "Ay yıldızlı kaplan" for the F-16C skin atlas: 93-0696 of 192 Filo, 2010 to 2011.

The names, the scheme and the insignia belong to the Turkish Air Force; this is an unofficial fan depiction
(ASSETS-LICENSE.md, "Display-team liveries"). Not part of the public asset pack.

The real aircraft is a two-seater (F-16D); the scheme is carried over to the C. Both sides are the aircraft's own: the
crescent, the star and 192 on the left, the tiger's face on the right. Outlines (ayyildiz.json) were measured on
photographs of each side; the airbrushed flames are three tones over a glow with soft edges. No photograph's pixels are in the
atlas. The fin root's island serves both sides, so it carries the left side's flames, and "NTM 2011" stands
above it on the fin. Not from a photograph: the flames on the tailplanes' upper sides are drawn by eye. The two striped tanks are not carried by the model.
References:
  https://www.flickr.com/photos/13722921@N06/5064869239/   left side, Jerry Gunner, CC BY 2.0
  General Dynamics F-16D Fighting Falcon, Turkey - Air Force JP7124865.jpg, Wikimedia Commons,
    right side, Aldo Bidini, GFDL 1.2
"""
import numpy as np
import livery_shapes as LS
import livery_service as SV

DATA_STENCIL = 'F-16D  93-0696'
STRIP_LIGHTS = False          # none on the photographs
WEATHER = .8

META = {'name': 'Ay yıldızlı kaplan', 'swatch': ['#c01f2b', '#ee6a22'], 'materials': SV.MATERIALS}

D = LS.load('ayyildiz')
F = {k: LS.side_field(D[k]) for k in ('white', 'num', 'numred')}
TIGER = [(tone, LS.side_field(q)) for tone, q in D['tiger'] if q]
FLAMES = {k: [(tone, LS.side_field(q)) for tone, q in D[k] if q] for k in ('fL', 'fR')}
NIGHT = '#1c1d24'
# where the flames were measured; they fade out along its edge
AREA = LS.Field([[(9.05, 2.06), (9.15, 2.60), (10.5, 2.92), (11.45, 3.12), (11.95, 3.34), (12.9, 3.20), (13.30, 2.95), (13.25, 2.10)]], LS.SIDE_BOX)


def _flames(col, s, z, side, soft=.012):
    k = LS.smooth(0, .10, AREA.at(s, z))
    col = LS.ink(col, FLAMES[side][0][1].cover(s, z, -.03, .05) * k * .8, '#7a2c16')          # their glow on the ground
    for tone, f in FLAMES[side]:
        col = LS.ink(col, f.cover(s, z, 0, soft) * k, tone)
    return col


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    fus, wu, wl, su, sl, fin, misc = regs
    reg, LY = sf.REG, PT.LY
    col, radome = SV.grey(sf, S, Y, Z, NZ, regs)
    body = reg == fus
    s, z, left = S[body], Z[body], (sf.SIDE[body] < 0) if hasattr(sf, 'SIDE') else Y[body] < 0
    up = LS.smooth(1.95, 2.00, z)
    dark = LS.smooth(9.3, 11.6, s + .5 * (z - 2.3) + .25 * LS.noise(s * 2.2, z * 5, 9)) * up
    c = LS.ink(col[body], dark, NIGHT)
    zz = np.maximum(z, 2.07)
    a, b = _flames(c, s, zz, 'fL'), _flames(c, s, zz, 'fR')
    f = np.where(left[..., None], a, b)
    col[body] = c * (1 - up[..., None]) + f * up[..., None]

    # fins: each side its own picture
    for side in 'LR':
        r = LS.region(LY, f'FIN_{side}')
        s, z = S[r], Z[r]
        c = np.broadcast_to(LS.srgb(NIGHT), (*s.shape, 3)).copy()
        if side == 'L':
            glow = LS.smooth(3.95, 4.45, z + .10 * LS.noise(s * 3, z * 3, 4) + .10 * (s - 13.8))
            c = LS.ink(c, glow, '#b3202a')
            c = LS.ink(c, glow * .45 * LS.smooth(.25, .7, LS.noise(s * 1.4, z * 9, 12)), '#5a1119')
            c = _flames(c, s, z, 'fL')
            inside = LS.smooth(PT.fin_le(z) + .16, PT.fin_le(z) + .19, s) if callable(PT.fin_le) else 1
            for key, tone in (('white', '#eceae6'), ('num', '#e4e2de'), ('numred', '#c8322b')):
                c = LS.ink(c, F[key].cover(s, z) * inside, tone)
            c = LS.ink(c, LS.smooth(4.865, 4.87, z), '#b3202a')
        else:
            lower = _flames(c, s, z, 'fR')
            face = c
            for tone, f in TIGER:
                face = LS.ink(face, f.cover(s, z, 0, .004), tone)
            k = LS.smooth(3.26, 3.40, z + .30 * (s - 12.9))[..., None]
            c = lower * (1 - k) + face * k
            c = LS.ink(c, LS.smooth(4.865, 4.87, z) * LS.smooth(14.25, 14.30, s), '#e6e2da')
        col[r] = c
    r = LS.region(LY, 'DORSAL')
    z = LS.dorsal_z(PT, LY, S[r])
    c = LS.ink(np.broadcast_to(LS.srgb(SV.UPPER), (*z.shape, 3)), LS.smooth(9.2, 9.9, S[r]), NIGHT)
    col[r] = _flames(c, S[r], z, 'fL')
    col[LS.region(LY, 'FCAP')] = LS.srgb('#b3202a')

    # tailplanes: the flames run out over the root, the tip stays grey
    w = reg == su
    s, y = S[w], np.abs(Y[w]) - PT.STAB_Y0
    c = LS.ink(col[w], LS.smooth(1.25, .55, y), '#2c3246')
    lick = LS.smooth(.15, .45, y) * LS.smooth(1.65, .95, y + .25 * LS.noise(s * 5, y, 15))
    d = LS.stripes(s + .22 * y, y * .5, .10, .62, seed=71, wobble=.6, fork=.8)
    c = LS.ink(c, lick * LS.smooth(-.012, .012, d), '#d9581e')
    col[w] = LS.ink(c, lick * LS.smooth(-.004, .020, d - .018), '#f58a34')
    return col, radome


def roundel_tr(size):
    return LS.roundel(size)


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    SV.marks(ov, LY, PT, fus_px_at, paste)
    kt = LY.K_TAIL
    white = (236, 234, 230, 255)
    SV.on_fin(ov, LY, paste, 'L', 13.18, 3.245, LS.letters('KAPLANLAR', .115 * kt, white, None, weight=1.0, slant=.10, gap=2.2, stretch=1.45))
    SV.on_fin(ov, LY, paste, 'R', 12.10, 3.20, LS.letters('NTM 2011', .105 * kt, white, None, weight=1.1, slant=.12, gap=1.9, stretch=1.0))
    for side in 'LR':
        SV.on_fin(ov, LY, paste, side, 14.78, 4.935, SV.flag(round(.10 * kt), side == 'R'))
