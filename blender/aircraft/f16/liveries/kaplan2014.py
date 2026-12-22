"""Tiger livery "Kaplan 2014, kırmızı" for the F-16C skin atlas: 94-0090 of 192 Filo at the NATO Tiger Meet 2014.

The names, the scheme and the insignia belong to the Turkish Air Force; this is an unofficial fan depiction
(ASSETS-LICENSE.md, "Display-team liveries"). Not part of the public asset pack.

The tiger's head is an outline drawing (kaplan2014.json) measured on the left side, the only side found; the right fin is
its mirror image with readable lettering. The slashes and spears of the aft fuselage are drawn by eye after the same
pictures. No photograph's pixels are in the atlas. The squadron name sits on the fin instead of its root, because the
root's atlas island serves both sides. The tailplanes' upper side was in no picture and stays grey. The two painted
tanks are not carried by the model.
References:
  https://www.flickr.com/photos/ajw1970/14608217737/   Alan Wilson (HawkeyeUK), CC BY-SA 2.0
  2014SchleswigJagel-8128.jpg, Wikimedia Commons       Jim van de Burgt, CC0
"""
import livery_shapes as LS
import livery_service as SV

DATA_STENCIL = 'F-16C  94-0090'
STRIP_LIGHTS = False          # none on the photographs
WEATHER = 1.0

META = {'name': 'Kaplan 2014, kırmızı', 'swatch': ['#d8402f', '#17181d'], 'materials': SV.MATERIALS}

TIGER = SV.Tiger2014(LS.load('kaplan2014'), '#17171c', '#d23a33', '#d23a33', None)


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    return TIGER.paint(sf, S, Y, Z, NZ, PT, regs, stabs=False)


def roundel_tr(size):
    return LS.roundel(size)


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    TIGER.marks(ov, LY, PT, fus_px_at, paste, (222, 58, 48, 255))
