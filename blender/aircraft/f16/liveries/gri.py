"""Service livery "192 Filo gri" for the F-16C skin atlas: the everyday grey of 192 Filo with the twin tigers on the fin.

The names, the scheme and the insignia belong to the Turkish Air Force; this is an unofficial fan depiction
(ASSETS-LICENSE.md, "Display-team liveries"). Not part of the public asset pack.

The tigers are outlines (gri.json) measured on the right side of 91-0022 and mirrored to the left, where 93-0003 shows
the same drawing facing forward; the serial is 93-0003's. No photograph's pixels are in the atlas. The greys are
matched by eye to daylight pictures. The drop tanks of the pictures are not carried by the model.
Flickr references, Alan Wilson (HawkeyeUK), CC BY-SA 2.0:
  https://www.flickr.com/photos/ajw1970/31671360506/   93-0003, left side
  https://www.flickr.com/photos/ajw1970/31465647910/   91-0022, right side
"""
import numpy as np
import livery_shapes as LS
import livery_service as SV

DATA_STENCIL = 'F-16C  93-0003'
STRIP_LIGHTS = False          # none on the photographs
WEATHER = 1.0

META = {'name': '192 Filo gri', 'swatch': ['#7f8c9b', '#e9b41c'], 'materials': SV.MATERIALS}

LINE = LS.side_field(LS.load('gri')['line'])
BAND = (4.685, 4.862)


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    col, radome = SV.grey(sf, S, Y, Z, NZ, regs)
    tail = sf.REG == regs[5]
    s, z = S[tail], Z[tail]
    c = LS.ink(col[tail], LINE.cover(s, z), '#24262a')
    # yellow band with black teeth from both edges
    lo, hi = BAND
    t = (z - lo) / (hi - lo)
    band = LS.smooth(lo, lo + .004, z) * LS.smooth(hi, hi - .004, z)
    c = LS.ink(c, band, '#e9b41c')
    p = .150
    tooth = lambda phase, h: h * p * .34 - np.abs((((s + .10 * t) / p + phase) % 1) - .5) * p
    black = np.maximum(tooth(0, 1 - t * 1.15), tooth(.5, 1.15 * t - .15))
    col[tail] = LS.ink(c, band * LS.smooth(-.003, .003, black), '#17181a')
    return col, radome


def roundel_tr(size):
    return LS.roundel(size)


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    SV.marks(ov, LY, PT, fus_px_at, paste)
    kt = LY.K_TAIL
    for side in 'LR':
        SV.on_fin(ov, LY, paste, side, 13.31, 3.94, SV.flag(round(.21 * kt), side == 'R'))
        SV.on_fin(ov, LY, paste, side, 12.75, 3.47, text_stamp('93-0003', .19 * kt, (32, 34, 37, 255), FONT_BOLD))
