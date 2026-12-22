"""Fin planform functions (station s vs height z above the fuselage axis). Pure python; shared by empennage.py and
textures.py. TE 35.52 + 0.217 (z - 2.38), rudder hinge 33.77 + 0.416 (z - 2.38) from the AC side view. LE and dorsal fillet from a
side photograph (renders/ref/a320neo/Fly_Jinnah_A320neo.jpg, camera fitted to the outline, +-4 cm): slope 0.848 from (30.96, 3.36) to the
rounded tip at z 8.10. That gives 21.2 m2 and 34.6 deg at the quarter chord; published 21.5 m2 and 34 deg."""
import math
import numpy as np

FIN_Z0, FIN_ZTIP = 1.40, 8.10


def fin_le_straight(z):
    """The leading edge without the dorsal fillet and the tip's rounding."""
    return 30.96 + 0.848 * (z - 3.36)


def fin_le(z):
    if z >= 3.36:
        le = fin_le_straight(z)
        if z > 7.85:
            k = (z - 7.85) / (FIN_ZTIP - 7.85)
            le += 0.36 * (1 - math.sqrt(max(0.0, 1 - k * k)))
        return le
    zz = [1.40, 1.95, 2.10, 2.19, 2.29, 2.37, 2.48, 2.68, 2.92, 3.19, 3.36]
    ss = [27.9, 28.30, 28.75, 29.08, 29.40, 29.66, 29.97, 30.25, 30.55, 30.81, 30.96]
    return float(np.interp(z, zz, ss))


def fin_te(z):
    return 35.52 + 0.217 * (z - 2.38)


def fin_hinge(z):
    return 33.77 + 0.416 * (z - 2.38)


def fin_circle(root=2.01, over=0.50):
    """Circle for an emblem that fills the fin (centre s, z, radius): touches the root and the trailing edge, and the leading edge cuts
    `over` metres off it (measured on photographs of TC-LSA)."""
    a, b = 0.848, 0.217
    la, lb = math.hypot(1, a), math.hypot(1, b)
    A = [[1 / la, -a / la, -1], [0, 1, -1], [-1 / lb, b / lb, -1]]
    s, z, r = np.linalg.solve(A, [(fin_le_straight(0)) / la - over, root, -fin_te(0) / lb])
    return float(s), float(z), float(r)
