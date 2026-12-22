"""73-1023 at RIAT, July 2024: black nose with the panther breaking out of the grey, "Tribute to old Phantom Phighters" fin.

References (Wikimedia Commons): RAF Fairford hosts Royal International Air Tattoo 2024 (8543012).jpg, U.S. Air Force, public
domain (nose, right side); 77-0288 F-4E Phantom Turkish Air Force Konya AFB 30.6.22.jpg, Colin Cooke, CC BY-SA 2.0 (fin,
left side); Phantom (53877372465).jpg, Airwolfhound, CC BY-SA 2.0 (blue tanks, left side). All traced by trace.py and mirrored to the
other side.
"""
import copy
import importlib.util
import os

import numpy as np

import geom as G
import markings as M

_s = importlib.util.spec_from_file_location('f4_fleet', os.path.join(os.path.dirname(__file__), 'panterler.py'))
F = importlib.util.module_from_spec(_s)
_s.loader.exec_module(F)
WEAR = 1.3
META = {'name': 'Panter', 'swatch': ['#151618', '#c8222e'], 'hide': ['strip_fin', 'pod']}


def paint(T):
    col = F.two_greys(T, '023', mouth=False, serial='73-1023')
    F.X.fin_pod(T, col, '#9fb0b8')
    nose = (T.fus | T.on('gun_fairing')) & T.paint
    T.put(col, '#151618', nose * ((T.s < .9) | (T.on('gun_fairing') & (T.s < 1.42)) | (T.fus & ~T.on('gun_fairing')) * (T.nz < -.5) * (T.s < np.interp(np.abs(T.y), [0, .55], [2.3, 2.05]))).astype(np.float32))
    for sd in (-1, 1):
        M.lay(T, col, 'nose_panter', sd, nose, plane=-.55, facing=-.35)
        f = T.fin & T.paint
        M.lay(T, col, 'fin_panter_base', sd, f, edge=True)
        M.lay(T, col, 'fin_panter_text', sd, f, edge=True, flip=None if sd < 0 else 17.54)
    # tanks: blue nose and back over a white line that rises to the back at the rear; 75 years of NATO
    k = T.tank & T.on('wing_tank')
    # heights as in the photograph: the tank's axis at 1.1125 there, its radius .37, seen from 4 degrees below
    d = T.s - G.TANK_S0
    h = np.clip((T.z - G.TANK_Z0 - (G.TANK_Z1 - G.TANK_Z0) * d / G.TANK_PROF[-1, 0]) / np.interp(d, *G.TANK_PROF.T), -1, 1)
    V = copy.copy(T)
    V.z = 1.1125 + .37 * np.sin(np.arcsin(h) + np.radians(4))
    line = np.interp(T.s, [6.9, 7.9, 8.5, 9.0, 9.5, 10.0, 10.75, 11.25, 11.6, 12.0], [.68, .86, .965, 1.085, 1.185, 1.265, 1.395, 1.435, 1.45, 1.50])
    T.put(col, M.WHITE, k * T.s01(line - np.interp(T.s, [8, 11], [.050, .026]), line - np.interp(T.s, [8, 11], [.044, .020]), V.z))
    T.put(col, '#1f6fb8', k * T.s01(line - .002, line + .004, V.z))
    for sd in (-1, 1):
        M.lay(V, col, 'tank_panter', sd, k & (T.y * sd > G.TANK_Y), flip=None if sd < 0 else 8.46)
    return col
