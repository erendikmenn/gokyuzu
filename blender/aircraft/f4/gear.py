"""Landing gear of the F-4E with its wells and doors (body frame, see geom.py).

Shapes and proportions from the Jeju Aerospace Museum photographs of ROKAF F-4E 80-514 / 80-858 and the head-on photograph
of 73-1023 (docs/aircraft/f4-veri.md section 15); how it moves from T.O. 1F-4E-1: mains inboard, the strut shortened on
the way, wheels under fairing doors that stand slightly out of the wing, all their doors open while the gear is down; nose
leg aft, its forward door on the strut, one big door on the right edge of the well.

The doors are cut out of the skin in the retracted pose and then turned back with the leg, so they close flush. Every part is
returned in the parked pose (static load), the pose of the GLB. NODES gives each node's origin, axis and travel.
"""
import math
import numpy as np

import geom as G
from mesh import (MD, D2R, bolt_ring, box, box_poly_extrude, cut, cylinder, grid, pchip, revolve, rounded, shell, shrink,
                  smoothstep, tub, tube, turned)

# ---------------------------------------------------------------------------------------------------------------------- mains
MAIN_P = np.array([10.80, 2.74, 1.62])     # the swing axis runs fore and aft through the wing, over the wheel
WHEEL_M = np.array([G.MAIN_S, G.MAIN_Y, G.MAIN_CZ + G.MAIN_R - .012])
SHRINK = .16                               # the strut is this much shorter in the well (chosen so that the wheel fits)
STROKE = (.11, .07)                        # extension from the static height in flight, travel left to the stop: ESTIMATE
WELL_M = np.array([(10.355, 1.225), (11.195, 1.225), (11.195, 2.08), (11.14, 2.86), (10.50, 2.86), (10.355, 2.08)])
MAIN_A = np.array([10.70, 2.26, 1.60])     # side brace: on the wing ...
MAIN_B = np.array([10.74, 2.74, 1.24])     # ... and on the strut


def wing_skin(s, y, side):
    """Lower (-1) or upper (1) surface of the inner wing."""
    le, c = G.wing_le(y), G.wing_te(y) - G.wing_le(y)
    x = np.clip((s - le) / c, 0, 1)
    h = float(G.thick65(x, G.wing_tc(y))) * c + .00125 * x
    b = float(G.gear_bulge(s, y))
    z = G.WING_Z - (s - G.WING_REF) * G.wing_inc(y)
    return z + h + b if side > 0 else z - h - .35 * b


def zmap(fn):
    def move(V):
        V[:, 2] = [fn(s, y) for s, y in V[:, :2]]
        return V
    return move


def band(poly, y0, y1):
    """Part of a convex outline between two values of y."""
    for lim, sg in ((y0, 1), (y1, -1)):
        out, n = [], len(poly)
        for i in range(n):
            a, b = np.asarray(poly[i]), np.asarray(poly[(i + 1) % n])
            da, db = (a[1] - lim) * sg, (b[1] - lim) * sg
            if da >= 0:
                out.append(a)
            if da * db < 0:
                out.append(a + (b - a) * da / (da - db))
        poly = np.array(out)
    return poly


def deploy_main(V, slide=0.0):
    """Retracted pose -> parked pose of the right leg."""
    V = turned(V, MAIN_P, (1, 0, 0), 90)
    V[:, 2] -= slide
    return V


def ribs(lines, r=.007, mat='well', n=6):
    out = MD()
    for p in lines:
        out.add(tube(np.asarray(p, float), r, n), mat)
    return out


def tyre(c, R, W, rim, grooves, n=48):
    """Tyre about the y axis with circumferential grooves; rim = radius of its inner edge."""
    h = W / 2
    side = [(-h * .74, rim), (-h * .93, rim + .012), (-h, rim + (R - rim) * .42), (-h * .97, rim + (R - rim) * .70), (-h * .86, R - .022),
            (-h * .70, R - .006)]
    tread = []
    for g in grooves:
        tread += [(g - .006, R), (g - .0035, R - .009), (g + .0035, R - .009), (g + .006, R)]
    return revolve(side + tread + [(-x, r) for x, r in side[::-1]], c, axis=(0, 1, 0), n=n, close0=False, close1=False)


def main_wheel():
    """Tyre, white rim, brown finned brake cover on the inboard side, dished outboard face."""
    c, W, R = WHEEL_M, G.MAIN_W, G.MAIN_R
    out = MD(name='wheel_main')
    out.add(tyre(c, R, W, .218, (-.062, -.021, .021, .062), 40), 'tyre')
    inn = [(-.100, .222), (-.124, .224), (-.128, .214), (-.122, .200), (-.108, .192), (-.096, .190), (-.094, .172), (-.060, .166), (-.058, .02)]
    out.add(revolve(inn, c, axis=(0, 1, 0), n=36, close0=False, close1=False).flipped(), 'white')
    for k in range(9):                                          # drive keys of the rim
        a = 2 * math.pi * k / 9
        p = c + [.178 * math.cos(a), -.088, .178 * math.sin(a)]
        out.add(turned_box(p, (.030, .022, .016), a), 'white')
    out.add(revolve([(-.060, .155), (-.092, .155), (-.098, .149), (-.101, .085), (-.110, .078), (-.112, .036), (-.080, .032), (-.080, .002)], c,
                    axis=(0, 1, 0), n=30, close0=False).flipped(), 'brake')
    for k in range(18):
        a = 2 * math.pi * k / 18
        d = np.array([math.cos(a), 0, math.sin(a)])
        p = c + [0, -.103, 0]
        out.add(tube([p + d * .088, p + d * .143], .0052, 5), 'brake')
    out.add(bolt_ring(c + [0, -.110, 0], (0, -1, 0), .060, 9, .0085, .010), 'brake')
    out.add(bolt_ring(c + [0, -.099, 0], (0, -1, 0), .148, 18, .0055, .007), 'brake')
    out.add(revolve([(.100, .222), (.124, .224), (.128, .212), (.116, .196), (.070, .176), (.060, .120), (.075, .070), (.075, .002)], c, axis=(0, 1, 0),
                    n=30, close0=False), 'white')
    return out


def turned_box(c, size, a):
    """Box (radial, across, tangential) at angle a about the y axis."""
    b = box((0, 0, 0), size)
    ca, sa = math.cos(a), math.sin(a)
    V = b.verts
    b.verts = np.column_stack([V[:, 0] * ca - V[:, 2] * sa, V[:, 1], V[:, 0] * sa + V[:, 2] * ca]) + c
    return b


def scissor(a, tip, w0, w1, t, axis=(0, 1, 0)):
    """Torque link: a forged A from the wide hinge at a to the narrow apex at tip (hinge line along y)."""
    a, tip = np.asarray(a, float), np.asarray(tip, float)
    d = tip - a
    L = np.linalg.norm(d)
    d /= L
    n = np.cross(d, (0, 1, 0))
    out = MD()
    for sg in (-1, 1):
        rows = []
        for x, y, h, b in ((-.012, w0, t * .75, .014), (.02, w0, t, .016), (L * .55, (w0 + w1) * .5, t * .62, .012), (L, w1, t * .6, .012)):
            p = a + d * x + [0, sg * y, 0]
            rows.append([p + n * h + [0, b, 0], p + n * h - [0, b, 0], p - n * h - [0, b, 0], p - n * h + [0, b, 0]])
        out.add(G.outward(grid(np.array(rows), wrap=True, cap0=True, cap1=True), lambda m, sg=sg: a + d * np.dot(m - a, d) + [0, sg * np.interp(np.dot(m - a, d), [0, L], [w0, w1]), 0]))
    p = a + d * L * .42
    w = (w0 + w1) * .55
    out.add(box((0, 0, 0), (.02, 2 * w, t * .7)).transformed(lambda V: p + np.outer(V[:, 0], d) + V[:, 1:2] * [0, 1, 0] + np.outer(V[:, 2], n)))
    out.add(cylinder(a - [0, w0 + .026, 0], a + [0, w0 + .026, 0], t * .82, n=12))
    out.add(cylinder(tip - [0, w1 + .020, 0], tip + [0, w1 + .020, 0], t * .74, n=12))
    return out.set_mat('strut')


def link_apex(a, c, L, sg):
    """Apex of two links of length L between the hinges a (upper) and c (lower), bulging towards sg along s."""
    h = (a[2] - c[2]) / 2
    return np.array([(a[0] + c[0]) / 2 + sg * math.sqrt(L * L - h * h), a[1], (a[2] + c[2]) / 2])


LINK_M = (np.array([10.905, 2.74, 1.005]), np.array([10.905, 2.74, .815]), .205)


def main_leg():
    """Upper part of the right leg: trunnion, cylinder, lugs, pipes, upper strut door."""
    P = MAIN_P
    x, y = P[0], P[1]
    out = MD(name='gear_main')
    out.add(cylinder((x - .27, y, P[2]), (x + .27, y, P[2]), .066, n=20), 'strut')
    out.add(revolve([(0, .070), (.10, .082), (.18, .078), (.30, .078), (.33, .096), (.44, .100), (.47, .088), (.60, .086), (.62, .098), (.70, .098), (.715, .088), (.72, .066)],
                    P, axis=(0, 0, -1), n=28), 'strut')
    out.add(cylinder((x - .115, y, 1.24), (x + .03, y, 1.24), .046, n=16), 'strut')                    # side brace lug
    out.add(cylinder((x - .13, y, 1.24), (x - .115, y, 1.24), .030, n=6), 'chrome')
    # rear brace from the wing's aft bearing, with its folding knee and the lock spring
    out.add(tube([(x + .26, y + .03, 1.585), (x + .115, y + .06, 1.18)], .023, 12), 'strut')
    out.add(tube([(x + .115, y + .06, 1.18), (x + .078, y + .02, 1.02)], .027, 10), 'strut')
    out.add(cylinder((x + .115, y + .03, 1.18), (x + .115, y + .092, 1.18), .034, n=14), 'strut')
    out.add(tube([(x + .20, y + .055, 1.50), (x + .125, y + .035, 1.27), (x + .10, y + .03, 1.12)], .006, 6), 'dark')
    # brake and anti-skid lines, junction block, the jack that shortens the strut
    out.add(box((x + .095, y - .035, 1.07), (.045, .06, .085)), 'strut')
    out.add(cylinder((x - .03, y - .105, 1.36), (x - .03, y - .105, 1.08), .024, n=12), 'strut')
    out.add(cylinder((x - .03, y - .105, 1.08), (x - .03, y - .105, .94), .012, n=10), 'chrome')
    for k, (dy, r) in enumerate(((-.088, .0065), (-.100, .005), (.090, .005))):
        ds = (.03, .055, -.055)[k]
        out.add(tube([(x + ds, y + dy, 1.56), (x + ds, y + dy * 1.04, 1.32), (x + ds + .015, y + dy * 1.18, 1.22), (x + ds, y + dy * 1.1, 1.08),
                      (x + ds, y + dy, .93)], r, 6), 'dark' if k else 'chrome')
    out.add(tube([(x + .055, y - .10, .93), (x + .12, y - .13, .88), (x + .13, y - .10, .80), (x + .06, y - .07, .77)], .0065, 7), 'dark')
    for dz in (.10, .135):                                       # door brackets
        out.add(cylinder((x, y, P[2] - .28 - dz * 2), (x, y + .125, P[2] - .28 - dz * 2), .017, n=8), 'strut')
    return out


def main_slide():
    """Lower part: chrome piston, fork that passes outboard of the tyre, axle, lower strut door."""
    c, x, y = WHEEL_M, MAIN_P[0], MAIN_P[1]
    out = MD(name='slide_main')
    out.add(cylinder((x, y, 1.16), (x, y, .855), .060, n=24), 'chrome')
    out.add(revolve([(0, .064), (.008, .084), (.050, .086), (.075, .072), (.082, .040)], (x, y, .868), axis=(0, 0, -1), n=24), 'strut')
    # fork: over the tyre, down its outer side
    path = [((x, y, .822), (.066, .034)), ((x - .004, y + .085, .824), (.064, .034)), ((x - .010, y + .138, .800), (.058, .034)),
            ((x - .016, y + .156, .740), (.052, .021)), ((x - .024, y + .157, .60), (.046, .017)), ((x - .030, y + .156, c[2] + .03), (.052, .018)),
            ((c[0], y + .155, c[2] - .055), (.040, .018))]
    rows = []
    for i, (p, (a, b)) in enumerate(path):
        q0, q1 = np.asarray(path[max(i - 1, 0)][0], float), np.asarray(path[min(i + 1, len(path) - 1)][0], float)
        t = (q1 - q0) / np.linalg.norm(q1 - q0)
        n = np.cross((1, 0, 0), t)
        n /= np.linalg.norm(n)
        w = np.linspace(0, 2 * math.pi, 12, endpoint=False)
        rows.append([np.asarray(p) + np.array([1, 0, 0]) * a * np.sign(math.cos(v)) * abs(math.cos(v)) ** .7 + n * b * np.sign(math.sin(v)) * abs(math.sin(v)) ** .7 for v in w])
    out.add(G.outward(grid(np.array(rows), wrap=True, cap0=True, cap1=True), lambda m: np.asarray(path[int(np.argmin([np.linalg.norm(np.asarray(p) - m) for p, _ in path]))][0])), 'strut')
    out.add(cylinder((c[0], y + .172, c[2]), (c[0], y - .06, c[2]), .034, n=16), 'chrome')
    out.add(cylinder((c[0], y + .172, c[2]), (c[0], y + .182, c[2]), .030, n=6), 'chrome')
    return out


def main_doors(wing):
    """Inner door, outer door and the two strut doors of the right gear. wing: the uncut wing skin."""
    low = lambda c, n: n[2] < -.3
    g = .0035
    D = {}
    inner = lambda V: V + [0, 0, .016]
    # wheel door, hinged beside the fuselage
    q = rounded(shrink(band(WELL_M, 1.225, 1.70), g), [.10, .10, .015, .015])
    d = shell(cut(wing, q, low)[1], .016, edge='dark', move=inner)
    for s in np.linspace(10.45, 11.10, 6):
        d.add(ribs([[(s, y, wing_skin(s, y, -1) + .020) for y in np.linspace(1.245, 1.68, 6)]], .008))
    for y in (1.26, 1.665):
        d.add(ribs([[(s, y, wing_skin(s, y, -1) + .020) for s in np.linspace(10.42, 11.13, 8)]], .008))
    d.add(tube([(10.80, 1.44, wing_skin(10.8, 1.44, -1) + .03), (10.80, 1.30, 1.60)], .012, 8), 'strut')         # its actuator rod
    d.add(tube([(10.92, 1.40, wing_skin(10.9, 1.40, -1) + .02), (10.92, 1.27, 1.55)], .008, 6), 'strut')
    D['gear_door_main_R_inner'] = d
    # small door at the top of the strut, hinged outboard
    q = shrink(band(WELL_M, 2.535, 2.86), g)
    d = shell(cut(wing, q, low)[1], .014, edge='dark', move=lambda V: V + [0, 0, .014])
    for s in (10.60, 10.82, 11.04):
        d.add(ribs([[(s, y, wing_skin(s, y, -1) + .018) for y in (2.56, 2.70, 2.84)]], .008))
    D['gear_door_main_R_outer'] = d
    # upper strut door
    q = shrink(band(WELL_M, 2.06, 2.53), g)
    d = shell(cut(wing, q, low)[1], .016, edge='dark', move=inner)
    for s in np.linspace(10.52, 11.08, 5):
        d.add(ribs([[(s, y, wing_skin(s, y, -1) + .020) for y in np.linspace(2.08, 2.51, 5)]], .009))
    d.add(ribs([[(s, 2.30, wing_skin(s, 2.30, -1) + .020) for s in np.linspace(10.45, 11.14, 6)]], .009))
    d.verts = deploy_main(d.verts)
    D['gear_door_main_R_strut'] = d
    # lower strut door: a shallow blister over the tyre, its upper end slides behind the upper door
    Y, T = np.linspace(1.704, 2.34, 12), np.linspace(-1, 1, 17)
    rows = []
    for y in Y:
        o = band(WELL_M, y - .001, y + .001)
        s0, s1 = o[:, 0].min() + g, o[:, 0].max() - g
        lift = -.052 * float(1 - smoothstep(1.98, 2.06, y)) + .028 * float(smoothstep(2.0, 2.07, y))
        k = float(smoothstep(1.700, 1.80, y))
        rows.append([[(s0 + s1) / 2 + t * (s1 - s0) / 2, y, wing_skin((s0 + s1) / 2 + t * (s1 - s0) / 2, y, -1)
                      + (lift * (1 - abs(t) ** 7) * (.25 + .75 * k) if lift < 0 else lift)] for t in T])
    d = shell(G.outward(grid(np.array(rows)), lambda m: m + [0, 0, 1]).set_mat('skin'), .014, edge='dark', move=lambda V: V + [0, 0, .014])
    for s in np.linspace(10.50, 11.06, 5):
        d.add(ribs([[(s, y, wing_skin(s, y, -1) - .030) for y in np.linspace(1.75, 1.97, 4)]], .009))
    d.verts = deploy_main(d.verts, SHRINK)
    D['gear_door_main_R_wheel'] = d
    return D


def main_well(piece):
    """Cream lining of the wing well up to the upper skin, with frames, stiffeners and pipes."""
    up = lambda s, y: wing_skin(s, y, 1) - .012
    out = tub(piece, zmap(up), lip=.03)
    out.name = 'well_main'
    for s in np.linspace(10.43, 11.12, 7):
        Y = np.linspace(1.24, 2.05 if s < 10.47 else 2.75, 9)
        out.add(ribs([[(s, y, up(s, y) - .010) for y in Y]], .013, n=6))
    for y in (1.36, 1.62, 1.88, 2.14):
        out.add(ribs([[(s, y, up(s, y) - .006) for s in np.linspace(10.38, 11.16, 8)]], .008))
    for k, (y, r, m) in enumerate(((1.262, .012, 'well'), (1.300, .008, 'dark'), (1.245, .008, 'chrome'))):
        z = 1.54 + .045 * k
        out.add(tube([(10.372, y + .02, z), (10.46, y, z + .01), (10.8, y + .004, z - .01), (11.05, y, z + .012), (11.17, y + .02, z)], r, 7), m)
    for y0, y1, s, r in ((1.30, 2.60, 10.385, .010), (1.35, 2.70, 11.165, .012)):
        out.add(tube([(s, y0, 1.60), (s, (y0 + y1) / 2 - .1, 1.585)] if s < 10.4 else [(s, y0, 1.61), (s, 2.05, 1.60)], r, 7), 'chrome')
    out.add(box((10.42, 1.95, 1.63), (.07, .13, .08)), 'well')
    out.add(cylinder((10.60, 2.26, 1.60), (10.78, 2.26, 1.60), .040, n=14), 'strut')                     # bearing of the side brace
    return out


# ---------------------------------------------------------------------------------------------------------------------- nose gear
NOSE_P = np.array([3.60, 0.0, 1.62])
WHEEL_N = np.array([G.NOSE_S, 0.0, G.NOSE_CZ + G.NOSE_R - .008])
NOSE_A = np.array([4.44, 0.0, 1.81])       # retraction jack in the roof of the well
NOSE_B = np.array([3.655, 0.0, 1.22])
NOSE_STROKE = (.07, .06)                    # the leg stays extended in the well: that folds the torque links flat
WELL_N = np.array([(3.49, -.262), (5.33, -.262), (5.33, .262), (3.49, .262)])
N_ROOF = 1.955
FWD_S0, FWD_S1 = 3.495, 4.22               # door on the strut
LINK_N = (np.array([3.555, 0, .800]), np.array([3.575, 0, .475]), .222)


def belly(s, y):
    h = G.fwd_half(min(s, 6.0))
    k = h[G.COL[8]:][::-1]
    return float(np.interp(abs(y), k[:, 0], k[:, 1]))


def under(s, n=25):
    """Lower outline of the aircraft across the nose well at station s: the gun fairing where it hangs below the belly."""
    b = [belly(s, y) for y in (0, .262)]
    w, zt, zb = pchip(G.GUN[:, 0], G.GUN[:, 1:], min(s, 4.85))[0]
    zb = zb if s <= 4.85 else b[0]
    d = max(b[0] - zb, 0.0)
    w = min(w, .259)
    f = np.linspace(-1, 1, n)
    y = np.where(np.abs(f) < .86, w * np.sin(np.clip(np.abs(f) / .86, 0, 1) * math.pi / 2) ** .80 * np.sign(f), np.sign(f) * (w + (.2595 - w) * (np.abs(f) - .86) / .14))
    z = []
    for q in y:
        flat = belly(s, q)
        u = min(abs(q) / w, 1)
        z.append(min(flat, flat - d * (1 - u ** 3.2) ** (1 / 2.2)))
    return np.column_stack([np.full(n, s), y, z])


def nose_door_skin(s0, s1, m):
    return G.outward(grid(np.array([under(s) for s in np.linspace(s0, s1, m)])), lambda p: p + [0, 0, 1]).set_mat('skin')


def _fwd_pose():
    """Turn (degrees, centre) from the strut door's place on the retracted leg to where it stands when the gear is down
    (upper edge close under the fairing, lower edge 0.4 m ahead of the strut: photographs of 80-514 and 77-0286)."""
    a, b = under(FWD_S0)[12], under(FWD_S1)[12]
    r = [turned(p[None], NOSE_P, (0, 1, 0), 90)[0] for p in (a, b)]
    z = [complex(p[0], p[2]) for p in r]
    w0, w1 = complex(3.440, 1.165), complex(3.215, .475)
    q = (w1 - w0) / (z[1] - z[0])
    q /= abs(q)
    m0, m1 = (z[0] + z[1]) / 2, (w0 + w1) / 2
    c = (m1 - q * m0) / (1 - q)
    ang = math.degrees(math.atan2(q.imag, q.real))              # in the (s, z) plane, s towards z
    return -ang, np.array([c.real, 0.0, c.imag])


def nose_leg():
    x = NOSE_P[0]
    out = MD(name='gear_nose')
    out.add(cylinder((x, -.17, NOSE_P[2]), (x, .17, NOSE_P[2]), .050, n=18), 'strut')
    for sg in (-1, 1):
        out.add(tube([(x, sg * .15, NOSE_P[2]), (x + .01, sg * .05, 1.30)], .024, 8), 'strut')
    out.add(revolve([(0, .058), (.30, .066), (.36, .078), (.46, .078), (.49, .068), (.70, .068), (.72, .076), (.76, .076), (.775, .100), (.80, .104), (.825, .104), (.84, .090),
                     (.875, .086), (.885, .050)], (x, 0, NOSE_P[2]), axis=(.05, 0, -1), n=28), 'strut')
    out.add(cylinder((3.655, -.062, 1.22), (3.655, .062, 1.22), .052, n=18), 'strut')                  # jack lug with its cap
    out.add(cylinder((3.655, .062, 1.22), (3.655, .070, 1.22), .038, n=18), 'chrome')
    # steering unit with its valves on the left, lock cylinder on the right
    out.add(cylinder((x - .02, -.115, 1.10), (x + .012, -.115, .84), .038, n=16), 'strut')
    out.add(cylinder((x - .025, -.115, 1.20), (x - .02, -.115, 1.10), .018, n=12), 'strut')
    out.add(box((x - .065, -.105, 1.02), (.075, .06, .085)), 'strut')
    out.add(box((x - .060, -.112, .90), (.085, .07, .12)), 'strut')
    out.add(bolt_ring((x - .103, -.112, .90), (-1, 0, 0), .028, 4, .007, .006), 'strut')
    out.add(cylinder((x + .045, .085, 1.42), (x + .05, .085, 1.16), .026, n=14), 'strut')
    out.add(cylinder((x + .05, .085, 1.16), (x + .055, .080, .98), .010, n=8), 'chrome')
    for a, b, c, r in ((.075, .055, .0, .006), (-.072, .06, .01, .006), (-.06, -.045, .02, .0045), (.06, -.05, -.01, .0045)):
        out.add(tube([(x + b, a, 1.56), (x + b * 1.05, a * 1.1, 1.30), (x + b + c, a * 1.25, 1.10), (x + b + c, a * 1.2, .92), (x + b, a, .84)], r, 6), 'dark')
    out.add(cylinder((x - .10, 0, .745), (x - .015, 0, .762), .012, n=8), 'strut')
    # landing light under the door, on the strut
    out.add(revolve([(0, .030), (.045, .056), (.060, .058)], (x - .083, 0, .705), axis=(-1, 0, -.08), n=20), 'strut')
    out.add(revolve([(.058, .054), (.066, .040), (.069, .004)], (x - .083, 0, .705), axis=(-1, 0, -.08), n=20, close0=False), 'lamp')
    # links that carry the door
    for z0, p in ((1.15, (3.435, 1.10)), (.90, (3.450, .87))):
        for sg in (-1, 1):
            out.add(tube([(x - .03, sg * .045, z0), (p[0], sg * .09, p[1])], .010, 7), 'strut')
    return out


def nose_slide():
    c = WHEEL_N
    out = MD(name='slide_nose')
    out.add(cylinder((3.632, 0, .92), (3.655, 0, .50), .043, n=22), 'chrome')
    out.add(revolve([(0, .046), (.006, .060), (.055, .062), (.085, .046), (.30, .032), (.315, .010)], (3.655, 0, .520), axis=(.05, 0, -1), n=20), 'strut')
    out.add(cylinder(c - [0, .205, 0], c + [0, .205, 0], .021, n=14), 'chrome')
    out.add(cylinder(c - [0, .040, 0], c + [0, .040, 0], .036, n=16), 'strut')
    out.add(tube([(3.70, .012, .50), (3.735, .020, .40), (3.715, .020, .28)], .010, 8), 'strut')              # tow lug
    return out


def nose_wheels():
    out = MD(name='wheel_nose')
    for sg in (-1, 1):
        c = WHEEL_N + [0, sg * G.NOSE_Y, 0]
        out.add(tyre(c, G.NOSE_R, G.NOSE_W, .124, (-.024, 0, .024), 30), 'tyre')
        ax = (0, sg, 0)
        out.add(revolve([(.046, .127), (.062, .128), (.064, .120), (.058, .112), (.040, .106), (.034, .070), (.046, .050), (.052, .034), (.060, .030), (.062, .004)], c, axis=ax,
                        n=24, close0=False), 'white')
        out.add(revolve([(.046, .127), (.062, .128), (.062, .118), (.030, .104), (.024, .03)], c, axis=(0, -sg, 0), n=24, close0=False), 'white')
        out.add(revolve([(.056, .026), (.082, .024), (.086, .018), (.088, .004)], c, axis=ax, n=14, close0=False), 'strut')
        for k in range(6):                                      # lightening holes
            a = 2 * math.pi * (k + .5) / 6
            p = c + np.array([.088 * math.cos(a), sg * .0375, .088 * math.sin(a)])
            out.add(revolve([(0, .0105), (.0008, .0095), (.001, .001)], p, axis=ax, n=10, close0=False), 'dark')
    return out


def nose_doors():
    ang, c = _fwd_pose()
    D = {}
    d = shell(nose_door_skin(FWD_S0, FWD_S1, 11), .014, edge='dark')
    for s in np.linspace(3.60, 4.12, 5):
        u = under(s, 13)[2:-2]
        d.add(ribs([u * [1, .93, 1] + [0, 0, .024]], .008))
    for y in (-.17, .17):
        d.add(ribs([[(s, y, under(s)[int(12 + 9 * np.sign(y))][2] + .055) for s in (3.56, 3.8, 4.0, 4.16)]], .010, 'strut'))
    for s, h in ((3.58, .075), (3.86, .17)):                     # its lugs towards the strut
        for sg in (-1, 1):
            z = under(s)[int(12 + 4 * sg)][2]
            d.add(tube([(s, sg * .10, z + .012), (s + .02, sg * .09, z + h)], .012, 7), 'strut')
    # taxi light behind a round window near the lower edge
    p = under(4.02)[12]
    d.add(revolve([(-.004, .074), (.004, .074), (.006, .066)], p, axis=(.18, 0, -1), n=28, close0=False), 'strut')
    d.add(revolve([(.004, .066), (.012, .045), (.015, .004)], p, axis=(.18, 0, -1), n=24, close0=False), 'lamp')
    d.verts = turned(turned(d.verts, NOSE_P, (0, 1, 0), 90), c, (0, 1, 0), ang)
    D['gear_door_nose_fwd'] = d
    d = shell(nose_door_skin(FWD_S1 + .006, 5.325, 13), .016, edge='dark')
    for s in np.linspace(4.33, 5.20, 8):
        d.add(ribs([under(s, 15)[1:-1] * [1, .96, 1] + [0, 0, .024]], .009))
    for y in (-.20, .20):
        d.add(ribs([[(s, y, belly(s, y) + .022) for s in np.linspace(4.30, 5.24, 8)]], .009))
    # blade aerial on its outer face
    zb = under(4.72)[12][2]
    d.add(box_poly_extrude([(4.62, zb + .01), (4.78, zb + .012), (4.76, zb - .085), (4.70, zb - .088)], -.008, .008, axis='y'), 'white')
    for s in (4.32, 4.75, 5.18):
        d.add(cylinder((s - .035, .258, belly(s, .258) + .006), (s + .035, .258, belly(s, .258) + .006), .010, n=10), 'strut')
    D['gear_door_nose_R'] = d
    return D


def nose_well(piece):
    """Cream well with frames, pipe runs along both walls, the bow the jack hangs on and the pressed rear end."""
    out = tub(piece, zmap(lambda s, y: N_ROOF if s > 3.55 else 1.80), lip=.03)
    out.name = 'well_nose'
    w = .262
    for s in (3.72, 3.95, 4.18, 4.41, 4.64):
        z0 = belly(s, w) + .02
        out.add(tube([(s, -w + .010, z0), (s, -w + .010, N_ROOF - .012), (s, w - .010, N_ROOF - .012), (s, w - .010, z0)], .014, 6), 'well')
    for k, (z, r, m) in enumerate(((1.52, .010, 'well'), (1.575, .007, 'chrome'), (1.61, .006, 'dark'), (1.67, .012, 'well'), (1.72, .007, 'chrome'),
                                   (1.765, .006, 'well'), (1.83, .010, 'well'), (1.87, .006, 'dark'))):
        for sg in (-1, 1):
            a = sg * (w - .030 - .004 * (k % 3))
            j = .012 * math.sin(k * 2.1 + sg)
            out.add(tube([(3.53, a, z), (3.85, a, z + j), (4.02, a - sg * .012, z + .02 + j), (4.35, a, z + .015), (4.62, a - sg * .01, z - j), (4.74, a, z)], r, 7), m)
    for y in (-.15, -.08, .06, .13):
        out.add(tube([(3.60, y, N_ROOF - .02), (4.1, y + .012, N_ROOF - .026), (4.40, y, N_ROOF - .02), (4.72, y - .01, N_ROOF - .02)], .007, 7), 'chrome' if y > 0 else 'well')
    for c, d in (((3.90, -.205, 1.66), (.12, .07, .10)), ((4.28, .208, 1.60), (.10, .07, .14)), ((4.55, -.212, 1.74), (.09, .06, .12)), ((3.66, .10, 1.90), (.10, .10, .06))):
        out.add(box(c, d), 'well')
    out.add(cylinder((4.10, -.20, 1.80), (4.36, -.20, 1.82), .035, n=14), 'well')                      # accumulator
    out.add(cylinder((4.44, -.13, 1.81), (4.44, .13, 1.81), .030, n=14), 'strut')
    a = np.linspace(.12, math.pi - .12, 11)
    bow = np.column_stack([np.full(11, 4.76), .205 * np.cos(a), 1.56 + .33 * np.sin(a)])
    out.add(tube(bow, .026, 8), 'well')
    for z in np.linspace(1.50, 1.90, 9):                         # pressed panels round the wheels
        for sg in (-1, 1):
            out.add(tube([(4.82, sg * (w - .006), z), (5.24, sg * (w - .006), z)], .012, 6), 'well')
    for s in np.linspace(4.86, 5.22, 9):
        out.add(tube([(s, -w + .02, N_ROOF - .004), (s, w - .02, N_ROOF - .004)], .013, 6), 'well')
    return out


# ---------------------------------------------------------------------------------------------------------------------- assembly
def telescope(a, b, r, L, mat):
    """Jack: cylinder from its bearing a towards b, L long."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    out = MD()
    out.add(revolve([(-.03, r * .5), (0, r * .86), (.03, r), (L - .05, r), (L - .045, r * 1.12), (L, r * 1.12), (L + .005, r * .7)], a, axis=d, n=20), mat)
    out.add(cylinder(a - [r, 0, 0] if abs(d[1]) > .3 else a - [0, r, 0], a + ([r, 0, 0] if abs(d[1]) > .3 else [0, r, 0]), r * .7, n=14), 'strut')
    return out


def build(wing, fuselage_fwd):
    """-> (parts, nodes, wing with its openings, forward fuselage with its opening). parts are for the right side where a side
    is in the name; nodes: name -> dict(o, ax, parent, props). Axes are body-frame directions."""
    low = lambda c, n: n[2] < -.3
    P, N = {}, {}
    wing2, pm = cut(wing, WELL_M, low)
    fwd2, pn = cut(fuselage_fwd, WELL_N, lambda c, n: n[2] < -.3 and c[2] < 1.7)
    P['well_main_R'], P['well_nose'] = main_well(pm), nose_well(pn)
    D = main_doors(wing)
    P['gear_main_R'], P['slide_main_R'], P['wheel_main_R'] = main_leg(), main_slide(), main_wheel()
    N['gear_main_R'] = dict(o=MAIN_P, ax=(-1, 0, 0), retract_angle=90 * D2R)
    N['slide_main_R'] = dict(o=(MAIN_P[0], MAIN_P[1], .86), ax=(0, 1, 0), parent='gear_main_R', shrink=SHRINK, extend=STROKE[0], bottom=STROKE[1])
    N['wheel_main_R'] = dict(o=WHEEL_M, ax=(0, 1, 0), parent='slide_main_R', radius=G.MAIN_R)
    a, c, L = LINK_M
    t = link_apex(a, c, L, 1)
    P['link_main_R_u'], P['link_main_R_l'] = scissor(a, t, .055, .022, .019), scissor(c, t - [0, .0, 0], .050, .010, .017)
    N['link_main_R_u'] = dict(o=a, ax=(0, 1, 0), parent='gear_main_R', link=L, half=(a[2] - c[2]) / 2)
    N['link_main_R_l'] = dict(o=c, ax=(0, 1, 0), parent='slide_main_R', link=-L, half=(a[2] - c[2]) / 2)
    P['brace_main_R'], P['rod_main_R'] = telescope(MAIN_A, MAIN_B, .046, .32, 'strut'), rod(MAIN_B, MAIN_A, .027, .40)
    N['brace_main_R'] = dict(o=MAIN_A, ax=(-1, 0, 0), aim='rod_main_R')
    N['rod_main_R'] = dict(o=MAIN_B, ax=(-1, 0, 0), parent='gear_main_R', aim='brace_main_R')
    P.update(D)
    # the doors on the strut are parts of their own: they stay in sight when the legs are hidden in the wells
    N['gear_door_main_R_strut'] = dict(o=MAIN_P, ax=(-1, 0, 0), parent='gear_main_R')
    N['gear_door_main_R_wheel'] = dict(o=(MAIN_P[0], MAIN_P[1], .86), ax=(0, 1, 0), parent='slide_main_R')
    N['gear_door_main_R_inner'] = dict(o=(10.78, 1.2285, wing_skin(10.78, 1.2285, -1) + .006), ax=(-1, 0, 0), open_angle=93 * D2R, sequence='early')
    N['gear_door_main_R_outer'] = dict(o=(10.82, 2.8565, wing_skin(10.82, 2.8565, -1) + .006), ax=(1, 0, 0), open_angle=134 * D2R, sequence='leg')
    # left side
    for n in [k for k in P if '_R' in k]:
        P[n.replace('_R', '_L')] = P[n].mirrored()
    for n in [k for k in N if '_R' in k]:
        d = dict(N[n])
        d['o'] = np.asarray(d['o'], float) * [1, -1, 1]
        d['ax'] = np.asarray(d['ax'], float) * ([-1, 1, 1] if abs(d['ax'][0]) > .5 else [1, 1, 1])
        for k in ('parent', 'aim'):
            if k in d:
                d[k] = d[k].replace('_R', '_L')
        N[n.replace('_R', '_L')] = d
    P['gear_nose'], P['slide_nose'], P['wheel_nose'] = nose_leg(), nose_slide(), nose_wheels()
    N['gear_nose'] = dict(o=NOSE_P, ax=(0, -1, 0), retract_angle=90 * D2R)
    N['slide_nose'] = dict(o=(3.64, 0, .74), ax=(0, 1, 0), parent='gear_nose', shrink=-NOSE_STROKE[0], extend=NOSE_STROKE[0], bottom=NOSE_STROKE[1])
    N['wheel_nose'] = dict(o=WHEEL_N, ax=(0, 1, 0), parent='slide_nose', radius=G.NOSE_R)
    a, c, L = LINK_N
    t = link_apex(a, c, L, -1)
    P['link_nose_u'], P['link_nose_l'] = scissor(a, t, .055, .016, .019), scissor(c, t, .040, .006, .017)
    N['link_nose_u'] = dict(o=a, ax=(0, 1, 0), parent='gear_nose', link=-L, half=(a[2] - c[2]) / 2)
    N['link_nose_l'] = dict(o=c, ax=(0, 1, 0), parent='slide_nose', link=L, half=(a[2] - c[2]) / 2)
    P['brace_nose'], P['rod_nose'] = telescope(NOSE_A, NOSE_B, .058, .56, 'well'), rod(NOSE_B, NOSE_A, .034, .46)
    N['brace_nose'] = dict(o=NOSE_A, ax=(0, 1, 0), aim='rod_nose')
    N['rod_nose'] = dict(o=NOSE_B, ax=(0, 1, 0), parent='gear_nose', aim='brace_nose')
    P.update(nose_doors())
    ang, ctr = _fwd_pose()
    N['gear_door_nose_fwd'] = dict(o=ctr, ax=(0, 1, 0), parent='gear_nose', fold_angle=-ang * D2R)
    N['gear_door_nose_R'] = dict(o=(4.75, .2585, belly(4.75, .2585) + .006), ax=(1, 0, 0), open_angle=94 * D2R, sequence='early')
    return P, N, wing2, fwd2


def rod(a, b, r, L):
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    out = MD()
    out.add(cylinder(a, a + d * L, r, n=16), 'chrome')
    out.add(revolve([(-.05, r * .7), (-.03, r * 1.35), (.05, r * 1.35), (.07, r * 1.02)], a, axis=d, n=16), 'strut')
    return out
