"""Bundle adjustment behind camera.json: five photographs of Turkish F-4E 2020s, 19 airframe points (project venv + scipy).

  python blender/aircraft/f4/camera_solve.py [--write]

Only the picked pixels live here, no photograph. Loose priors hold what is published (span, track, symmetry, wheels on one
plane, level spine); the fore-aft positions are free within half a metre and more. Residuals: median 0.7 to
1.8 px per photo, 0.3 to 2 cm on the aircraft. Known weakness: the top view T was fitted on points at wing height, its high points (canopies, spine) come out
0.1 to 0.2 m too far forward, so heights and stations of the upper contour rest on F1 and F2 alone.
World: s aft of the radome tip, y right, z up from the main-wheel contact (geom.py adds dz = 0.07).
"""
import json
import os
import sys
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as R

HERE = os.path.dirname(os.path.abspath(__file__))
#        s, y, z start value; sigma of each (0 = fixed)
POINTS = {
    'tip': (0, 0, 1.55, 0, 0, 1), 'bow': (4.15, 0, 3.0, .6, 0, 1), 'wsb': (3.1, 0, 2.45, .6, 0, 1),
    'finLE': (13.52, 0, 3.25, .6, 0, 1), 'spine': (8.0, 0, 3.25, 0, 0, 1), 'finTop': (18.39, 0, 4.95, .6, 0, 1),
    'mL': (10.74, -2.73, 0, .6, .02, 0), 'mR': (10.74, 2.73, 0, .6, .02, 0),
    'nL': (3.62, -.13, -.05, .6, .03, .2), 'nR': (3.62, .13, -.05, .6, .03, .2),
    'sTE': (17.84, 2.5, 1.75, .8, .03, 1), 'sLE': (17.30, 2.5, 1.75, .8, .05, 1), 'wTE': (13.93, 5.855, 1.95, .6, .02, 1),
    'dog': (9.70, 4.064, 1.6, .6, .03, .3), 'rTF': (4.7, 1.0, 2.6, .5, .2, 1), 'rBF': (4.85, 1.0, 1.4, .5, .2, 1),
    'rBA': (5.6, 1.0, 1.3, .5, .3, 1), 'inX': (5.8, 1.35, 2.2, .4, .3, 1), 'cap': (12.4, 5.84, 1.95, .6, .05, 1)}
# photo -> (point with side, u, v, sigma in pixels); "+" right side, "-" mirrored to the left
PICKS = {
    'F2': [('tip', 215, 748, 1), ('bow', 575, 628, 2), ('wsb', 488, 671, 3), ('finLE', 1367, 614, 3), ('spine', 900, 608, 1.5),
           ('finTop', 1768, 476, 1.5), ('mL', 1188, 894, 1.5), ('mR', 1086, 889.5, 1.5), ('nL', 528, 896, 1.5), ('sTE-', 1808, 765, 1.5),
           ('sLE-', 1765, 756, 2), ('sTE+', 1694, 764, 1.5), ('sLE+', 1647, 757, 2), ('dog-', 1127, 760, 2), ('wTE-', 1531, 724.5, 2),
           ('cap-', 1394, 722, 2), ('rTF-', 634, 665, 2), ('rBF-', 648, 765, 3), ('rBA-', 727, 776, 2)],
    'F1': [('tip', 1804, 706, 1), ('bow', 1376, 572, 2), ('wsb', 1477, 622, 3), ('finLE', 556, 571, 3), ('finTop', 197, 450, 1.5),
           ('mR', 692, 873, 3), ('nR', 1429, 866, 1.5), ('spine', 1032, 559, 1.5), ('sTE+', 57, 715, 1.5), ('wTE+', 190, 667, 2),
           ('cap+', 363, 660, 2), ('rTF+', 1335, 615, 2), ('rBF+', 1318, 724, 3), ('rBA+', 1230, 731, 2)],
    'F5': [('tip', 983, 818, 1.5), ('bow', 969, 455, 3), ('finTop', 941, 34, 3), ('mR', 270, 1240, 1.5), ('mL', 1645, 1238, 1.5),
           ('nR', 946, 1251, 2), ('nL', 1006, 1253, 2), ('rTF+', 757, 569, 3), ('rBF+', 757, 868, 4), ('rTF-', 1182, 569, 3),
           ('rBF-', 1186, 868, 4), ('inX+', 621, 690, 2), ('inX-', 1316, 690, 2)],
    'F6': [('tip', 985, 582, 2), ('bow', 968, 353, 2), ('nR', 950, 1066, 1.5), ('nL', 1003, 1066, 1.5), ('mR', 485, 1050, 4),
           ('mL', 1430, 1047, 4), ('cap+', 16, 753, 2), ('cap-', 1886, 745, 2), ('inX+', 673, 620, 2), ('inX-', 1258, 620, 3)],
    'T': [('tip', 1760, 202, 2), ('wTE-', 113, 790, 2), ('wTE+', 1038, 1795, 2), ('dog-', 611, 618, 2), ('dog+', 1251, 1310, 2),
          ('sTE-', 27, 1415, 2), ('sTE+', 410, 1831, 2), ('sLE-', 74, 1369, 2), ('sLE+', 459, 1788, 2), ('finTop', 84, 1722, 4),
          ('cap-', 240, 680, 3), ('cap+', 1160, 1675, 3)]}
SPINE_DIR = {'F2': (1, .013), 'F1': (1, -.03)}               # the spine is picked as a line, only the normal error counts
SIZE = {'F1': (1920, 1440), 'F2': (1920, 1280), 'F5': (1920, 1280), 'F6': (1920, 1277), 'T': (1921, 1940)}
#        start camera (s, y, z), target, focal length in pixels
START = {'F2': ((9.3, -60., 2.5), (9., 0, 2.), 5200), 'F1': ((8., 32., 1.9), (9., 0, 2.), 3000), 'F5': ((-90., 0, 3.), (5., 0, 2.), 25000),
         'F6': ((-10., 0, .9), (5., 0, 2.), 1500), 'T': ((9., .01, 40.), None, 4000)}
NAMES = list(POINTS)


def look(p, t):
    """World axes (y, -s, z) -> camera axes (right, down, forward)."""
    if t is None:                                            # T looks straight down, nose to the upper right
        return np.array([[.707, .707, 0], [.707, -.707, 0], [0, 0, -1.]])
    d = np.array([t[1] - p[1], p[0] - t[0], t[2] - p[2]])
    d /= np.linalg.norm(d)
    r = np.cross(d, [0, 0, 1])
    r /= np.linalg.norm(r)
    return np.array([r, -np.cross(r, d), d])


def pack():
    x = [v for n in NAMES for v in POINTS[n][:3]]
    for k in PICKS:
        p, t, f = START[k]
        x += [*p, *R.from_matrix(look(p, t)).as_rotvec(), np.log(f)]
    return np.array(x + [0] * (2 * len(PICKS)), float)       # per photo: height error of the main and nose contacts


def unpack(x):
    P = {n: x[3 * i:3 * i + 3] for i, n in enumerate(NAMES)}
    o, C = 3 * len(NAMES), {}
    for k in PICKS:
        C[k] = (x[o:o + 3], x[o + 3:o + 6], np.exp(x[o + 6]))
        o += 7
    return P, C, {k: x[o + 2 * i:o + 2 * i + 2] for i, k in enumerate(PICKS)}


def project(C, q, size):
    p, rv, f = C
    c = R.from_rotvec(rv).as_matrix() @ np.array([q[1] - p[1], p[0] - q[0], q[2] - p[2]])
    return np.array([size[0] / 2 + f * c[0] / c[2], size[1] / 2 + f * c[1] / c[2]])


def errors(x):
    """Pixel errors: photo, point -> vector (or the one number of the spine line)."""
    P, C, D = unpack(x)
    out = {}
    for k, L in PICKS.items():
        for n, u, v, s in L:
            b = n.rstrip('+-')
            q = P[b].copy()
            q[1] *= -1 if n.endswith('-') else 1
            q[2] += D[k][0] if b in ('mL', 'mR') else D[k][1] if b in ('nL', 'nR') else 0
            e = project(C[k], q, SIZE[k]) - (u, v)
            if n == 'spine':
                d = np.array(SPINE_DIR[k]) / np.linalg.norm(SPINE_DIR[k])
                e = np.array([e @ [-d[1], d[0]]])
            out[k, n] = (e, s)
    return out


def residuals(x):
    P, _, D = unpack(x)
    r = [v / s for e, s in errors(x).values() for v in e]
    for n in NAMES:
        r += [(q - q0) / max(sg, 1e-4) for q, q0, sg in zip(P[n], POINTS[n][:3], POINTS[n][3:])]
    r += [(P['mL'][0] - P['mR'][0]) / .01, (P['nL'][0] - P['nR'][0]) / .01, (P['spine'][2] - P['finLE'][2]) / .004]
    for k in PICKS:
        r += [D[k][0] / .03, D[k][1] / .05]
    return np.array(r)


if __name__ == '__main__':
    sol = least_squares(residuals, pack(), x_scale='jac', loss='soft_l1', max_nfev=600)
    P, C, D = unpack(sol.x)
    print('cost', round(sol.cost, 2))
    for n in NAMES:
        print(f'{n:7s} s {P[n][0]:7.3f}  y {P[n][1]:6.3f}  z {P[n][2]:6.3f}')
    E = errors(sol.x)
    for k in PICKS:
        e = np.array([np.linalg.norm(v[0]) for (p, _), v in E.items() if p == k])
        print(f'{k}: camera {np.round(C[k][0], 2)}, f {C[k][2]:.0f} px, error median {np.median(e):.1f} px, max {e.max():.1f} px')
    path = os.path.join(HERE, 'camera.json')
    J = json.load(open(path))
    print('largest difference to camera.json', max(abs(np.array(J['photos'][k]['pos']) - C[k][0]).max() for k in PICKS).round(4))
    if '--write' in sys.argv:
        J['points'] = {n: [round(float(v), 4) for v in P[n]] for n in NAMES}
        for k in PICKS:
            J['photos'][k].update(pos=[float(v) for v in C[k][0]], rot=[float(v) for v in C[k][1]], f=float(C[k][2]))
        json.dump(J, open(path, 'w'), indent=1)
