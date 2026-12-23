"""Spanwise layout of the A320neo wing moving surfaces (right wing, meters from the centreline). Pure python;
shared by wing.py (geometry) and textures.py (outlines)."""
import numpy as np
import layout as LY

SLATS = [(2.30, 4.55), (6.85, 9.15), (9.18, 11.50), (11.53, 13.80), (13.83, 16.00)]
FLAPS = [(2.00, 6.40), (6.48, 12.40)]
SPOILERS = [(4.95, 6.36), (6.92, 8.28), (8.31, 9.67), (9.70, 11.03), (11.06, 12.36)]
AILERON = (12.52, 15.90)
FTF = [4.87, 8.30, 11.91]               # flap-track fairing span stations (AC planform dimensions)
XS = 0.12                               # slat chord fraction
X_SP0, X_SP1 = 0.62, 0.835              # spoiler hinge and trailing edge
X_FL_LOW = 0.72                         # flap: lower surface split
X_LIP = 0.795                           # fixed panel inside the flap's lower surface
X_SHROUD = 0.835                        # fixed shroud trailing edge (no spoiler)
X_AIL = 0.745

# Inboard of the kink the trailing edge runs straight across while the leading edge sweeps on: spoiler hinge, flap and shroud stay
# near the trailing edge there (the main gear leg, station 17.71, stands in front of the flap). The fractions above hold from the
# kink outwards; `warp` turns them into the true chord fraction at any span, on straight lines to these stations at y = 2.0.
Y_KINK = 6.44
Y_IN = 2.0
S_IN = {X_SP0: 17.55, X_FL_LOW: 17.98, X_LIP: 18.16, X_SP1: 18.30}
_NOM = [0.0, 0.45, X_SP0, X_FL_LOW, X_LIP, X_SP1, 1.0]


def _true(y):
    if y >= Y_KINK:
        return _NOM
    le, te = LY.wing_le(y), float(LY.wing_te(y))
    lk, tk = LY.wing_le(Y_KINK), float(LY.wing_te(Y_KINK))
    k = (y - Y_IN) / (Y_KINK - Y_IN)
    return [x if x not in S_IN else ((1 - k) * S_IN[x] + k * (lk + x * (tk - lk)) - le) / (te - le) for x in _NOM]


def warp(y, x):
    """True chord fraction of the layout fraction x at span y."""
    return np.interp(x, _NOM, _true(y))


def unwarp(y, s):
    """Layout fraction at span y and station s."""
    le, te = LY.wing_le(y), float(LY.wing_te(y))
    return np.interp((s - le) / (te - le), _true(y), _NOM)


# Wing sheet: u along the span, v along the chord in layout fractions, both wings share it. The leading edge is the middle row,
# upper surface above it and lower below, so joints along the span are straight rows and nothing smears round the nose.
U_Y0, U_Y1 = 0.8, 18.0


def sheet_u(y):
    return (y - U_Y0) / (U_Y1 - U_Y0)


def sheet_v(x, upper):
    """0..1 from the bottom of the sheet. The square root gives the strongly curved nose its share of rows."""
    g = (x + 0.10 * np.sqrt(np.maximum(x, 0.0))) / 1.10 * 0.996
    return 0.5 + 0.5 * g if upper else 0.5 - 0.5 * g


# The strip u < 0.06 (inside the fuselage) holds the flap-track fairings (v > 0.5: along the fairing, u: around it) and plain
# colours for hidden faces.
SWATCH = {n: (0.03, 0.03 + 0.06 * i) for i, n in enumerate(('metal', 'primer', 'grey', 'dark', 'black', 'edge'))}
FTF_UV = (0.004, 0.054, 0.55, 0.97)     # u0, u1, v0, v1
