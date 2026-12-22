"""Service livery "Atmaca" (hawk) for the F-16C skin atlas: 182 Filo's grey F-16C with the hawk on the fin.

The names, the scheme and the insignia belong to the Turkish Air Force; this is an unofficial fan depiction
(ASSETS-LICENSE.md, "Display-team liveries"). Not part of the public asset pack.

The hawk is an outline (atmaca.json) measured on the right side of 92-0001. Only right sides were found (92-0001,
92-0006, 92-0013, 92-0024), so the left fin is its mirror image; the lettering reads correctly on both. No
photograph's pixels are in the atlas. The greys are matched by eye to daylight pictures.
References, Jerry Gunner, CC BY 2.0:
  92-0001 an F-16C Fighting Falcon of 182º Filo Turkish Air Force (4539689937).jpg, Wikimedia Commons
  https://www.flickr.com/photos/13722921@N06/4540322524/   92-0013
"""
import numpy as np
import livery_shapes as LS
import livery_service as SV

DATA_STENCIL = 'F-16C  92-0001'
STRIP_LIGHTS = False          # none on the photographs
WEATHER = 1.0

META = {'name': 'Atmaca, 182 Filo', 'swatch': ['#90979b', '#c22433'], 'materials': SV.MATERIALS}

D = LS.load('atmaca')
LINE, EYE = LS.side_field(D['line']), LS.side_field(D['eye'])


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    col, radome = SV.grey(sf, S, Y, Z, NZ, regs)
    tail = sf.REG == regs[5]
    s, z = S[tail], Z[tail]
    c = LS.ink(col[tail], LINE.cover(s, z), '#2b2d31')
    c = LS.ink(c, EYE.cover(s, z), '#e8c42a')
    col[tail] = LS.ink(c, LS.smooth(4.725, 4.729, z) * LS.smooth(4.866, 4.862, z), '#c22433')
    return col, radome


def roundel_tr(size):
    return LS.roundel(size)


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    SV.marks(ov, LY, PT, fus_px_at, paste)
    kt = LY.K_TAIL
    for side in 'LR':
        SV.on_fin(ov, LY, paste, side, 14.14, 4.795, LS.letters('ATMACALAR', .088 * kt, (240, 240, 240, 255), None, weight=1.7, slant=0, gap=1.9, stretch=1.35))
        SV.on_fin(ov, LY, paste, side, 13.26, 3.90, SV.flag(round(.22 * kt), side == 'R'))
        SV.on_fin(ov, LY, paste, side, 12.70, 3.42, text_stamp('92-0001', .19 * kt, (44, 46, 50, 255), FONT_BOLD))
