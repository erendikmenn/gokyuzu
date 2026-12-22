"""73-1046 at Florennes, June 2026: two greys, shark mouth, the eyes of Ataturk and "Istikbal goklerdedir" on the fin.

Reference (Wikimedia Commons): F-4E Terminator 73-1046.jpg, Gerard van der Schaaf, CC BY 4.0. The fin is the one of 77-0303 (F-4E Terminator 77-0303.jpg, same author and licence, traced by trace.py). No
photograph of the left side of the fin was found: it carries the same picture here.
"""
import importlib.util
import os

import markings as M

_s = importlib.util.spec_from_file_location('f4_fleet', os.path.join(os.path.dirname(__file__), 'panterler.py'))
F = importlib.util.module_from_spec(_s)
_s.loader.exec_module(F)
META = {'name': 'Atatürk', 'swatch': ['#1b1b1f', '#d3d4d8'], 'hide': ['strip_fin', 'pod']}


def eyes(T, col, side):
    """The picture is traced as seen from the right; from the left it stands the same way round."""
    f = T.fin & T.paint
    M.lay(T, col, 'fin_50yil_base', side, f, edge=True)
    M.lay(T, col, 'fin_50yil_motto', side, f, edge=True, flip=16.26 if side > 0 else None)


def paint(T):
    col = F.two_greys(T, '046', serial='73-1046')
    F.X.fin_pod(T, col, '#17171a')
    for sd in (-1, 1):
        eyes(T, col, sd)
    return col
