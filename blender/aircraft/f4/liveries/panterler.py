"""111. Filo "Panterler", 77-0286 as flown at RIAT, July 2024: shark mouth, two greys, grey panther on the fin. The default paint.

References (Wikimedia Commons): Phantom (54046936718).jpg, Airwolfhound, CC BY-SA 2.0 (left side, fin); 2019 Royal
International Air Tattoo 1P4A7481 (48382664702).jpg, wallycacsabre, CC BY 2.0 (mouth, eye, signature, stencils);
McDonnell F-4E 2020 Phantom II '77-0288' (34176366242).jpg, Alan Wilson, CC BY-SA 2.0 (right side). Art: trace.py.
"""
import numpy as np
from PIL import Image

import markings as M
import textures as X

WEAR = 1.3
CHIN = '#3A3C3F'                         # 77-0286 and 77-0296, against the dark grey behind it in the same photographs
META = {'name': 'Panterler', 'swatch': ['#6b747d', '#e9e9e6'], 'default': True, 'hide': ['pod']}


def fin(T, col, serial, flag_at=(17.215, 4.125), number_at=(16.63, 3.595)):
    """Flag, serial number and the PANTERLER band at the tip."""
    f = T.fin & T.paint
    band = f * T.s01(4.765, 4.772, T.z) * T.s01(4.938, 4.931, T.z)
    T.put(col, '#737c83', band * (T.s > 16.5))
    M.write(T, col, 'PANTERLER', 'side', (17.47, 4.845), .072, '#b4b7b8', font=M.BLACK_I, mask=f, slant=12)
    im = M.flag()                                            # the hoist is in front on both sides
    T.stamp(col, im, 'side', flag_at, .372, -1, f)
    T.stamp(col, im.transpose(Image.FLIP_LEFT_RIGHT), 'side', flag_at, .372, 1, f)
    M.write(T, col, serial, 'side', number_at, .125, '#24272b', font=M.DIN, mask=f, stretch=1.18)


def two_greys(T, digits, mouth=True, arrow=True, serial=None):
    """Everything the fleet shares: greys, mouth and eye, stencils, roundels. With the mouth goes an almost black gun fairing."""
    col = X.greys(T)
    if mouth:
        T.put(col, CHIN, (T.on('gun_fairing') & T.skin).astype(np.float32))
        M.shark(T, col)
    M.stencils(T, col, arrow=arrow, serial=serial or '77-0' + digits)
    M.wings(T, col)
    M.flaps(T, col)
    M.door_number(T, col, digits, paint=CHIN if mouth else X.DARK)
    return col


def paint(T):
    col = two_greys(T, '286')
    fin(T, col, '77-0286')
    for sd in (-1, 1):
        M.lay(T, col, 'fin_panterler', sd, T.fin & T.paint, edge=True)
    return col
