"""77-0288 of 111. Filo at RIAT, July 2019: 70 years of NATO, panther and Spook on the fin, blue tanks, shark mouth.

References (Wikimedia Commons): 2019 Royal International Air Tattoo 1P4A7496-001 (48382661727).jpg, wallycacsabre, CC BY
2.0 (left side of the fin, traced by trace.py); Steve Lynes, CC BY 2.0 (tanks). No photograph of the right side of the fin
was found: it is mirrored with readable lettering, as on the squadron's other special fins.
"""
import importlib.util
import os

import numpy as np

import markings as M

_s = importlib.util.spec_from_file_location('f4_fleet', os.path.join(os.path.dirname(__file__), 'panterler.py'))
F = importlib.util.module_from_spec(_s)
_s.loader.exec_module(F)
WEAR = 1.3
META = {'name': 'NATO 70', 'swatch': ['#3b4a86', '#e9e9e6'], 'hide': ['strip_fin', 'pod']}


def paint(T):
    col = F.two_greys(T, '288', arrow=False)
    F.X.fin_pod(T, col, '#b3202a')
    f = T.fin & T.paint
    M.lay(T, col, 'fin_nato70', -1, f, edge=True)
    M.lay(T, col, 'fin_nato70_base', 1, f, edge=True)
    M.lay(T, col, 'fin_nato70_70', 1, f, edge=True, flip=15.83)
    M.lay(T, col, 'fin_nato70_squadron', 1, f, edge=True, flip=17.48)
    # tanks: blue nose and back over a white line that falls from the back at the rear to the belly in front
    k = T.tank & T.on('wing_tank')
    line = np.interp(T.s, [6.9, 7.5, 8.3, 9.4, 10.6, 11.4, 12.2], [.70, .70, .76, .87, 1.03, 1.19, 1.40])
    T.put(col, M.WHITE, k * T.s01(line - .024, line - .018, T.z))
    T.put(col, '#2c3b7e', k * T.s01(line - .002, line + .004, T.z))
    for sd in (-1, 1):
        out = k & (T.y * sd > 3.35)
        # (turned round to read on the right, the tall "70" comes to lie where the white line rises: a little smaller there)
        zoom = None if sd < 0 else (.85, 7.77, 1.28)
        M.lay(T, col, 'tank_nato_text', sd, out, move=(0, -.19), flip=None if sd < 0 else 8.69, zoom=zoom)
        M.lay(T, col, 'tank_nato_star', sd, out, move=(0, -.19))
        M.lay(T, col, 'tank_nato_spook', sd, out, move=(0, -.19), zoom=zoom)
    return col
