"""Tiger livery "Kaplan 2014, mavi" for the F-16C skin atlas: 93-0691 of 192 Filo at the NATO Tiger Meet 2014.

The names, the scheme and the insignia belong to the Turkish Air Force; this is an unofficial fan depiction
(ASSETS-LICENSE.md, "Display-team liveries"). Not part of the public asset pack.

The real aircraft is a two-seater (F-16D); the scheme is carried over to the C. The tiger is an outline drawing
(kaplan2014mavi.json) measured on the left side, the only side found; the right fin is its mirror image with readable
lettering. The slashes and spears of the aft fuselage and the tailplanes are drawn by eye after the same pictures. No
photograph's pixels are in the atlas. The squadron name sits on the fin instead of its root, because the root's atlas
island serves both sides. The painted tanks are not carried by the model.
References:
  https://www.flickr.com/photos/ajw1970/14814599103/   Alan Wilson (HawkeyeUK), CC BY-SA 2.0
  2014SchleswigJagel-8111.jpg, 2014SchleswigJagel-8256.jpg, Wikimedia Commons, Jim van de Burgt, CC0
"""
import livery_shapes as LS
import livery_service as SV

DATA_STENCIL = 'F-16D  93-0691'
STRIP_LIGHTS = False          # none on the photographs
WEATHER = 1.0

META = {'name': 'Kaplan 2014, mavi', 'swatch': ['#2f62c4', '#17181d'], 'materials': SV.MATERIALS}

D = LS.load('kaplan2014mavi')
D['poster'].append(['#ff4a22', D['eye']])
TIGER = SV.Tiger2014(D, '#15161c', '#2a50b4', '#3f8fd6', None)


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    return TIGER.paint(sf, S, Y, Z, NZ, PT, regs, stabs=True)


def roundel_tr(size):
    return LS.roundel(size)


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    TIGER.marks(ov, LY, PT, fus_px_at, paste, (232, 234, 238, 255))
