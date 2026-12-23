"""77-0296 of 111. Filo at RIAT, July 2019: 60 years of the F-4 and the panther with the Spook on the fin, shark mouth.

References (Wikimedia Commons): 2019 Royal International Air Tattoo 1P4A7481 (48382664702).jpg, wallycacsabre, CC BY 2.0
(left side, traced by trace.py). On the right side the real aircraft carries the same picture mirrored with the lettering
turned to read; the places of the lines there follow a photograph that was only looked at.
"""
import importlib.util
import os

import markings as M

_s = importlib.util.spec_from_file_location('f4_fleet', os.path.join(os.path.dirname(__file__), 'panterler.py'))
F = importlib.util.module_from_spec(_s)
_s.loader.exec_module(F)
WEAR = 1.3
META = {'name': '60. Yıl', 'swatch': ['#d8a23c', '#a52a25'], 'hide': ['strip_fin', 'pod']}


def paint(T):
    col = F.two_greys(T, '296')
    F.X.fin_pod(T, col, '#b3202a')
    f = T.fin & T.paint
    M.lay(T, col, 'fin_60yil', -1, f, edge=True)
    M.lay(T, col, 'fin_60yil_base', 1, f, edge=True)
    for name, turn in (('60', 16.40), ('filo', 16.50), ('years', 16.30), ('phantom', 16.37)):
        M.lay(T, col, 'fin_60yil_' + name, 1, f, edge=True, flip=turn)
    return col
