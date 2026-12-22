"""Crew, ejection seats and the two cockpits as they are seen from outside and over the shoulder (body frame, see geom.py).

Eye points: stations from docs/aircraft/f4-veri.md section 3; heights from the helmets in the side photographs yil60_L and
panterler_L (helmet top 0.33 to 0.35 m over the front sill, 0.23 m over the rear one: both clear of the canopy). Seat: Martin-Baker Mk 7 (T.O. 1F-4E-1
figure 1-47): drogue and parachute box above the head with two striped face-curtain handles, side beams with the gun,
folded harness. The front cockpit of the pilot's own view is cockpit.py; here it is a light stand-in with the same places.
"""
import math
import numpy as np

import geom as G
from mesh import MD, box, box_poly_extrude, cylinder, grid, loft_closed, revolve, shell, tube

EYE = {'front': np.array([4.61, 0, 2.985]), 'rear': np.array([6.08, 0, 3.180])}
FLOOR = 1.985


def ball(c, r, p=(1, 1, 1), n=20, m=12, a0=0.0, a1=math.pi, cut=None):
    """Super-ellipsoid with half axes r; the pole is up."""
    rows = []
    for a in np.linspace(a0 + 1e-3, a1 - 1e-3, m):
        rows.append([np.asarray(c, float) + [r[0] * math.sin(a) * math.cos(b), r[1] * math.sin(a) * math.sin(b), r[2] * math.cos(a)] for b in np.linspace(0, 2 * math.pi, n, endpoint=False)])
    return G.outward(grid(np.array(rows), wrap=True), lambda q: np.asarray(c, float))


def sect(s, z, w, d, n=20, k=.75, y=0.0, tilt=0.0):
    """Rounded cross-section: half width w (y), half depth d (s)."""
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    c, q = np.cos(a), np.sin(a)
    x = d * np.sign(c) * np.abs(c) ** k
    return np.column_stack([s + x, y + w * np.sign(q) * np.abs(q) ** k, z + x * tilt])


def taper(pts, r, n=10):
    """Limb along points with a radius for each."""
    pts = [np.asarray(p, float) for p in pts]
    rows = []
    for i, p in enumerate(pts):
        t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        t = t / np.linalg.norm(t)
        u = np.cross(t, (0, 1, 0)) if abs(t[1]) < .9 else np.cross(t, (0, 0, 1))
        u /= np.linalg.norm(u)
        v = np.cross(t, u)
        rows.append([p + r[i] * (math.cos(a) * u + math.sin(a) * v) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)])
    out = grid(np.array(rows), wrap=True, cap0=True, cap1=True)
    P = np.array(pts)
    return G.outward(out, lambda m: P[int(np.argmin(np.linalg.norm(P - m, axis=1)))])


def helmet(e, turn=0.0, nod=0.0):
    """Helmet with its double visor housing, dark visor, oxygen mask and hose; turn, nod: degrees."""
    out = MD(name='helmet')
    c = e + [.085, 0, .012]
    H = ball(c, (.152, .126, .150), n=26, m=15, a1=math.pi * .70)
    # cheeks reach lower than the forehead: push the front of the lower rim up
    V = H.verts
    f = np.clip((c[0] - .02 - V[:, 0]) / .12, 0, 1) * np.clip((c[2] + .02 - V[:, 2]) / .08, 0, 1)
    V[:, 2] += f * .05
    V[:, 0] += f * .035
    out.add(H, 'helmet')
    out.add(tube([c + [.147 * math.cos(b), .120 * math.sin(b), -.088 + .052 * max(0, -math.cos(b)) ** 2] for b in np.linspace(-2.2, 2.2, 15)], .009, 6), 'dark')
    # visor and its housing: strips of slightly larger spheres on the front
    for a0, a1, r, m in ((.62, 1.18, 1.055, 'helmet'), (1.14, 1.68, 1.030, 'visor')):
        rows = []
        for a in np.linspace(a0, a1, 6):
            rows.append([c + np.array([-.152 * math.sin(a) * math.cos(b), .126 * math.sin(a) * math.sin(b), .150 * math.cos(a)]) * r for b in np.linspace(-1.32, 1.32, 15)])
        S = G.outward(grid(np.array(rows)), lambda q: c).set_mat(m)
        out.add(S)
        if m == 'helmet':
            out.add(tube([p for p in rows[0]], .006, 5), 'helmet')
            out.add(tube([p for p in rows[-1]], .006, 5), 'dark')
    for sg in (-1, 1):
        out.add(cylinder(c + [-.02, sg * .118, -.028], c + [-.02, sg * .140, -.030], .026, n=12), 'dark')
    # mask: nose cone, bayonets, valve, hose down to the chest
    q = e + [-.045, 0, -.070]
    rows = [sect(q[0] + x, q[2] + z, w, d, 14, .8) for x, z, w, d in ((.030, .052, .030, .026), (.012, .020, .050, .050), (.004, -.022, .050, .050), (.010, -.050, .034, .036))]
    out.add(G.outward(loft_closed(rows), lambda m: q + [0, 0, -.01]), 'mask')
    out.add(cylinder(q + [-.030, 0, -.022], q + [-.062, 0, -.034], .021, n=12), 'mask')
    out.add(tube([q + [-.055, 0, -.030], q + [-.075, .012, -.085], q + [-.045, .040, -.175], q + [.02, .060, -.27], q + [.05, .085, -.33]], .019, 8), 'mask')
    for sg in (-1, 1):
        out.add(tube([q + [.01, sg * .045, .0], q + [.075, sg * .100, .015], c + [.0, sg * .128, -.05]], .007, 5), 'mask')
    if turn or nod:
        a, b = math.radians(turn), math.radians(nod)
        p = c + [.02, 0, -.10]
        V = out.verts - p
        V = np.column_stack([V[:, 0] * math.cos(b) - V[:, 2] * math.sin(b), V[:, 1], V[:, 0] * math.sin(b) + V[:, 2] * math.cos(b)])
        out.verts = np.column_stack([V[:, 0] * math.cos(a) - V[:, 1] * math.sin(a), V[:, 0] * math.sin(a) + V[:, 1] * math.cos(a), V[:, 2]]) + p
    return out


def figure(e, stick, throttle, turn=0.0, nod=0.0):
    """Seated crew member; stick and throttle: where the right and the left hand are."""
    out = helmet(e, turn, nod)
    out.name = 'pilot'
    up = lambda z: float(np.interp(z, [-.86, -.40, -.235, -.165, -.10], [-.86, -.355, -.195, -.138, -.09]))      # shoulders close under the helmet
    at = lambda x, z: (e[0] + x, e[2] + up(z))
    rows = []
    for x, z, w, d in ((.10, -.86, .175, .130), (.105, -.78, .185, .140), (.105, -.66, .165, .128), (.105, -.52, .175, .130), (.115, -.40, .200, .130),
                       (.125, -.30, .215, .118), (.130, -.235, .190, .098), (.125, -.195, .110, .080), (.110, -.165, .066, .066), (.100, -.10, .060, .062)):
        rows.append(sect(*at(x, z), w, d, 22))
    out.add(G.outward(loft_closed(rows), lambda m: np.array([e[0] + .11, 0, m[2]])), 'suit')
    # survival vest and collar of the life preserver
    rows = [sect(*at(x, z), w, d, 22) for x, z, w, d in ((.100, -.60, .180, .142), (.100, -.50, .186, .148), (.108, -.38, .206, .146), (.118, -.30, .190, .134))]
    out.add(G.outward(grid(np.array(rows), wrap=True), lambda m: np.array([e[0] + .11, 0, m[2]])), 'vest')
    for sg in (-1, 1):
        out.add(taper([(e[0] - .030, sg * .070, e[2] + up(-.42)), (e[0] - .005, sg * .085, e[2] + up(-.30)), (e[0] + .07, sg * .095, e[2] + up(-.215)), (e[0] + .15, sg * .080, e[2] + up(-.195))], [.026, .034, .034, .026], 8), 'vest')
        for z, y in ((-.47, .085), (-.55, .08)):                     # pockets
            out.add(box((e[0] - .045, sg * y, e[2] + up(z)), (.035, .085, .065)), 'vest')
        # harness: shoulder straps to the seat, lap belt
        st = [(e[0] - .050, sg * .055, e[2] + up(-.52)), (e[0] - .040, sg * .065, e[2] + up(-.38)), (e[0] + .02, sg * .085, e[2] + up(-.235)), (e[0] + .12, sg * .085, e[2] + up(-.185)), (e[0] + .23, sg * .070, e[2] + up(-.16))]
        out.add(strap(st, .042, 'strap'))
        out.add(strap([(e[0] + .10, sg * .20, e[2] + up(-.80)), (e[0] - .02, sg * .155, e[2] + up(-.74)), (e[0] - .055, sg * .05, e[2] + up(-.725))], .045, 'strap'))
    out.add(cylinder((e[0] - .045, 0, e[2] + up(-.725)), (e[0] - .075, 0, e[2] + up(-.725)), .030, n=12), 'metal')
    # arms
    for sg, hand in ((1, np.asarray(stick, float)), (-1, np.asarray(throttle, float))):
        sh = np.array([e[0] + .125, sg * .195, e[2] - .235])
        w = hand + [.075, sg * .012, -.012]
        L1, L2 = .30, .27
        d = w - sh
        D = min(np.linalg.norm(d), L1 + L2 - .005)
        u = d / np.linalg.norm(d)
        a = (L1 ** 2 - L2 ** 2 + D ** 2) / (2 * D)
        n = np.array([.25, sg * .55, -.80])
        n = n - u * np.dot(n, u)
        n /= np.linalg.norm(n)
        el = sh + u * a + n * math.sqrt(max(L1 ** 2 - a ** 2, 0))
        out.add(taper([sh + [0, -sg * .03, .02], sh, sh * .5 + el * .5, el, el * .45 + w * .55, w], [.060, .068, .058, .052, .046, .036], 12), 'suit')
        out.add(taper([w + (el - w) * .12, w, w * .4 + hand * .6, hand, hand + [-.030, 0, -.004]], [.037, .034, .042, .044, .026], 10), 'glove')
        out.add(taper([hand + [.02, -sg * .035, .02], hand + [-.015, -sg * .030, .042]], [.014, .011], 7), 'glove')
    # legs
    for sg in (-1, 1):
        hip, knee, ank = np.array([e[0] + .06, sg * .095, e[2] - .80]), np.array([e[0] - .40, sg * .165, e[2] - .665]), np.array([e[0] - .70, sg * .125, FLOOR + .105 + (.20 if e[2] > 3.1 else 0)])
        out.add(taper([hip, hip * .5 + knee * .5 + [0, 0, .012], knee, knee * .45 + ank * .55, ank], [.092, .086, .066, .058, .045], 12), 'suit')
        out.add(box((e[0] - .19, sg * .145, e[2] - .650), (.17, .115, .012)), 'white' if sg < 0 else 'suit')       # kneeboard
        out.add(taper([ank + [0, 0, .06], ank + [.004, 0, -.02], ank + [-.02, 0, -.055], ank + [-.13, 0, -.045], ank + [-.175, 0, -.040]], [.052, .052, .055, .046, .030], 10), 'boot')
    return out


def strap(pts, w, mat):
    """Flat webbing along points, w wide (across y)."""
    P = np.array(pts, float)
    T = np.gradient(P, axis=0)
    out = []
    for p, t in zip(P, T):
        b = np.cross(t, np.cross((0, 1, 0), t))
        b /= np.linalg.norm(b)
        n = np.cross(t, b)
        n /= np.linalg.norm(n)
        out.append([p - b * w / 2 + n * .004, p + b * w / 2 + n * .004, p + b * w / 2 - n * .004, p - b * w / 2 - n * .004])
    C = P
    return G.outward(grid(np.array(out), wrap=True, cap0=True, cap1=True), lambda m: C[int(np.argmin(np.linalg.norm(C - m, axis=1)))]).set_mat(mat)


def seat(e):
    """Mk 7 seat around the eye point e."""
    out = MD(name='seat')
    s, z = e[0], e[2]
    lean = lambda h: .245 + (h + .85) * .10                       # the beams lean back 6 degrees
    # two beams with the drogue gun and the rocket pack tubes
    for sg in (-1, 1):
        a, b = np.array([s + lean(-.95), sg * .165, z - .95]), np.array([s + lean(.16), sg * .165, z + (.16 if z < 3.1 else .10)])
        out.add(taper([a, b], [.032, .030], 8), 'seat')
        out.add(cylinder((s + .20, sg * .222, z - .60), (s + .27, sg * .222, z - .02), .026, n=12), 'metal')
        out.add(box((s + .10, sg * .235, z - .83), (.40, .026, .17)), 'seat')
        out.add(box((s - .02, sg * .235, z - .735), (.20, .032, .030)), 'seat')
    out.add(cylinder((s + .20, .222, z - .02), (s + .205, .222, z + .045), .017, n=10), 'red')
    # back, pan, cushions
    out.add(box_poly_extrude([(s + .24, z - .92), (s + .33, z - .92), (s + .345, z - .12), (s + .255, z - .12)], -.19, .19, axis='y'), 'seat')
    out.add(box((s + .05, 0, z - .955), (.46, .43, .09)), 'seat')
    out.add(G.outward(loft_closed([sect(s + .05, z - .92 + h, .19 - .02 * (h > .03), .20 - .02 * (h > .03), 20, .4) for h in (0, .03, .045)]), lambda m: np.array([s + .05, 0, z - .93])), 'cushion')
    out.add(box_poly_extrude([(s + .195, z - .84), (s + .24, z - .85), (s + .255, z - .26), (s + .225, z - .24)], -.16, .16, axis='y'), 'cushion')
    # parachute and drogue box with the head rest
    top = .125 if z < 3.1 else .085
    poly = [(s + .235, z - .13), (s + .36, z - .13), (s + .385, z + top - .03), (s + .345, z + top), (s + .265, z + top), (s + .235, z + top - .035)]
    out.add(box_poly_extrude(poly, -.145, .145, axis='y'), 'seat')
    out.add(box((s + .228, 0, z - .015), (.035, .20, .145)), 'cushion')
    for sg in (-1, 1):                                            # face curtain handles, yellow and black
        p = np.array([s + .235, sg * .062, z + top - .012])
        loop = [p + [-.012 - .030 * math.sin(a), .042 * math.cos(a), .012 * math.sin(a)] for a in np.linspace(0, math.pi, 9)]
        out.add(tube(loop, .0095, 6), 'stripes')
        out.add(box((s + .30, sg * .100, z + top + .004), (.075, .045, .018)), 'metal')
    p = np.array([s - .185, 0, z - .880])                          # lower ejection handle between the thighs
    out.add(tube([p + [.02, -.035, -.03], p + [-.01, -.040, .055], p + [-.018, 0, .082], p + [-.01, .040, .055], p + [.02, .035, -.03]], .009, 7), 'stripes')
    return out


def tub(s0, s1, ends=(True, True)):
    """Lining between two stations: sill, side walls, consoles, floor."""
    rows = []
    S = np.linspace(s0, s1, 7)
    for s in S:
        ry, rz = G.rim(s)
        h = G.fwd_half(s)
        wall = lambda z, s=s, h=h: float(np.interp(z, h[::-1][:, 1], h[::-1][:, 0])) - .045
        ct = rz - .33                                             # console top
        right = [(ry - .004, rz + .002), (ry - .012, rz - .03), (min(wall(rz - .14), ry + .055), rz - .14), (min(wall(ct), ry + .075), ct), (.268, ct), (.262, ct - .012), (.262, FLOOR)]
        rows.append([[s, y, z] for y, z in right] + [[s, -y, z] for y, z in right[::-1]])
    R = np.array(rows)
    n = R.shape[1]
    out = MD()
    md = G.outward(grid(R), lambda m: np.array([m[0], 0, 2.55])).flipped()
    k = n - 1
    md.mat = ['cockpit'] * len(md.faces)
    for i, f in enumerate(md.faces):
        q = md.verts[list(f)]
        if np.ptp(q[:, 1]) > .03 and abs(q[:, 2].mean() - (G.rim(q[:, 0].mean())[1] - .33)) < .02 and abs(q[:, 1].mean()) > .25:
            md.mat[i] = 'console'
    out.add(md)
    for s, on, sg in ((s0, ends[0], 1), (s1, ends[1], -1)):
        if on:
            i = 0 if sg > 0 else -1
            out.add(G.outward(MD(R[i], [tuple(range(n))]), lambda m, sg=sg: m - [sg, 0, 0]), 'cockpit')
    _ = k
    return out


def console_fit(s0, s1, seed):
    """Boxes, knobs and levers on both consoles, enough for the look through the canopy."""
    out = MD()
    rng = np.random.default_rng(seed)
    for sg in (-1, 1):
        s = s0
        while s < s1 - .05:
            L = float(rng.uniform(.07, .15))
            L = min(L, s1 - s)
            zt = G.rim(s + L / 2)[1] - .33
            out.add(box((s + L / 2, sg * .345, zt + .007), (L - .008, .125, .014)), 'console')
            for _ in range(int(rng.integers(1, 4))):
                p = (s + float(rng.uniform(.02, L - .02)), sg * float(rng.uniform(.30, .39)), zt + .014)
                out.add(cylinder(p, (p[0], p[1], p[2] + .014), float(rng.uniform(.006, .012)), n=8), 'dark')
            s += L
    return out


def coaming(s0, s1, z0, z1, w, face):
    """Glare shield over an instrument panel, inside the sills; face: station of the panel."""
    rows = []
    for s, z, k in ((s0, z0, .96), (s0 + .06, z0 + .012, 1.0), (s1 - .05, z1, 1.0), (s1, z1 - .012, .97)):
        a = np.linspace(-1, 1, 13)
        rows.append([[s, min(w * k, G.rim(s)[0] - .010) * t, z - .10 * abs(t) ** 3.2] for t in a])
    top = np.array(rows)
    out = shell(G.outward(grid(top), lambda m: m - [0, 0, 1]), .014, 'dark')
    out.set_mat('dark')
    out.add(box_poly_extrude([(-w * .93, z1 - .10), (w * .93, z1 - .10), (w * .90, z1 - .40), (w * .40, z1 - .52), (-w * .40, z1 - .52), (-w * .90, z1 - .40)], face - .012, face, axis='s'), 'cockpit')
    return out


def nose_deck(s0, s1, top):
    """Matt black deck between the sills in the point of the windscreen, from s0 to s1; the front of the coaming (z of its middle:
    top) stands on it at s1, its sides go down to the sills behind that."""
    out = MD()
    rows = []
    for s in np.linspace(s0, s1, 9):
        ry, rz = G.rim(s)
        rows.append([[s, (ry + .004) * t, rz - .006 + .012 * (1 - t * t)] for t in np.linspace(-1, 1, 9)])
    out.add(G.outward(grid(np.array(rows)), lambda m: m - [0, 0, 1]), 'dark')
    a = np.linspace(-1, 1, 13)
    ry, rz = G.rim(s1)
    y = (ry - .010) * a
    out.add(G.outward(grid(np.array([np.column_stack([np.full(13, s1 + .001), y, top - .10 * np.abs(a) ** 3.2]), np.column_stack([np.full(13, s1), (ry + .002) * a, np.full(13, rz - .006)])])),
                      lambda m: m + [1, 0, 0]), 'dark')
    return out


STICK = {'front': (4.245, 2.40), 'rear': (5.735, 2.56)}
THROTTLE = {'front': (4.33, 2.490), 'rear': (5.80, 2.62)}


def levers(where):
    s, z = STICK[where]
    out = MD()
    f = FLOOR + (.02 if where == 'front' else .10)
    out.add(tube([(s + .02, 0, f), (s + .035, 0, f + .20), (s + .01, 0, z - .06)], .013, 8), 'dark')
    out.add(taper([(s + .012, 0, z - .07), (s, 0, z), (s - .012, 0, z + .055), (s - .020, 0, z + .075)], [.019, .021, .024, .018], 10), 'dark')
    s, z = THROTTLE[where]
    for y in (-.300, -.335):
        out.add(cylinder((s + .02, y, z - .10), (s, y, z), .008, n=8), 'metal')
    out.add(cylinder((s, -.288, z), (s, -.350, z), .021, n=12), 'dark')
    return out


def front():
    """Stand-in of the front cockpit (node interior_lite)."""
    e = EYE['front']
    out = tub(3.36, 5.32)
    out.add(console_fit(4.02, 4.80, 3))
    out.add(coaming(3.30, 3.955, 2.655, 2.800, .325, 3.965)).add(nose_deck(3.02, 3.30, 2.655))
    for sg in (-1, 1):                                            # its skirts down to the sills
        S = np.linspace(3.30, 3.95, 9)
        w = np.interp(S, [3.30, 3.36, 3.905, 3.955], [min(.312, G.rim(3.30)[0] - .010), G.rim(3.36)[0] - .010, .325, .315])
        z = np.interp(S, [3.30, 3.36, 3.905, 3.955], [2.655, 2.667, 2.800, 2.788]) - .10
        out.add(G.outward(grid(np.array([np.column_stack([S, sg * w, z]), np.array([[s, sg * (G.rim(s)[0] - .002), G.rim(s)[1] - .004] for s in S])])), lambda m: np.array([m[0], 0, m[2] - .3])), 'dark')
    # displays: two dark screens, a grey hood in the middle, dials
    for y in (-.205, .205):
        out.add(box((3.972, y, 2.52), (.012, .165, .165)), 'metal')
        out.add(box((3.979, y, 2.52), (.004, .135, .135)), 'glassdark')
    for y, z, r in ((-.055, 2.60, .045), (.055, 2.60, .045), (0, 2.49, .055), (-.075, 2.42, .030), (.075, 2.42, .030), (0, 2.38, .035)):
        out.add(cylinder((3.963, y, z), (3.976, y, z), r, n=16), 'metal')
        out.add(cylinder((3.976, y, z), (3.978, y, z), r * .86, n=16), 'glassdark')
    # head-up display: body, side plates of the slanted glass, control panel below (places: cockpit.py)
    out.add(box((3.88, 0, 2.775), (.26, .15, .05)), 'black')
    out.add(box((4.00, 0, 2.735), (.05, .17, .115)), 'metal')
    for sg in (-1, 1):
        out.add(box_poly_extrude([(3.84, 2.79), (3.93, 2.79), (4.085, 2.985), (4.06, 3.000)], sg * .090 - .003, sg * .090 + .003, axis='y'), 'black')
    out.add(levers('front')).add(seat(e))
    # turtle deck behind the seat with the pipes of the canopy jettison system
    out.add(box((5.18, 0, 2.62), (.10, .50, .50)), 'cockpit')
    for y, r in ((-.16, .022), (-.05, .016), (.09, .025), (.19, .014)):
        out.add(tube([(5.10, y, 2.40), (5.11, y * 1.05, 2.78), (5.17, y, 2.86)], r, 7), 'metal')
    out.name = 'interior_lite'
    return out


def rear():
    """Rear cockpit, seat and controls (always there)."""
    e = EYE['rear']
    out = tub(5.33, 6.76)
    out.add(console_fit(5.60, 6.25, 5))
    out.add(coaming(5.36, 5.505, 2.985, 3.030, .300, 5.515))
    out.add(box((5.522, 0, 2.79), (.012, .175, .175)), 'metal')
    out.add(box((5.529, 0, 2.79), (.004, .145, .145)), 'glassdark')
    for y, z, r in ((-.17, 2.86, .040), (.17, 2.86, .040), (-.18, 2.76, .036), (.18, 2.76, .036), (-.16, 2.67, .030), (.16, 2.67, .030), (0, 2.65, .034)):
        out.add(cylinder((5.513, y, z), (5.526, y, z), r, n=14), 'metal')
        out.add(cylinder((5.526, y, z), (5.528, y, z), r * .86, n=14), 'glassdark')
    out.add(levers('rear')).add(seat(e))
    out.add(box((6.66, 0, 2.86), (.08, .46, .52)), 'cockpit')
    for y, r in ((-.17, .02), (-.02, .015), (.12, .024)):
        out.add(tube([(6.60, y, 2.60), (6.60, y, 3.02), (6.68, y, 3.10)], r, 7), 'metal')
    out.name = 'interior_rear'
    return out


def build():
    """-> parts, points"""
    P = {'interior_lite': front(), 'interior_rear': rear(),
         'pilot': figure(EYE['front'], (STICK['front'][0], 0, STICK['front'][1]), (THROTTLE['front'][0], -.318, THROTTLE['front'][1])),
         'pilot_rear': figure(EYE['rear'], (STICK['rear'][0], 0, STICK['rear'][1]), (THROTTLE['rear'][0], -.318, THROTTLE['rear'][1]), turn=9, nod=2)}
    return P, {'eye_pilot': dict(o=EYE['front']), 'eye_copilot': dict(o=EYE['rear'])}
