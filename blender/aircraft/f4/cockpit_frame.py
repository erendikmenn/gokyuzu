"""Structure round the front seat of the F-4E 2020: the bow with its bolts, cables and mirror housings, the beams under the sills,
canopy struts and handles, glare shield, console boxes, hoses. Pure numpy, body frame; cockpit.py lights and exports it.

Shapes follow photographs that were only looked at (docs/aircraft/f4-veri.md section 12); their sizes are estimates that fit the
exterior model. The exterior is not touched: the bow and the mirror housings here lie round the exterior's own."""
import math

import numpy as np

import cockpit_layout as L
import geom as G
from mesh import MD, box, box_poly_extrude, catmull, cylinder, grid, revolve, tube


def dome(c, axis, r, h=None, n=8, washer=False):
    """Bolt head or rivet."""
    h = h or r * .7
    prof = [(0, r), (h * .55, r * .92), (h * .92, r * .55)]
    if h < .003:                                                  # small rivets: a flat top is enough
        prof = [(0, r), (h * .8, r * .78)]
    if washer:
        prof = [(0, r * 1.32), (.0012, r * 1.28), (.0013, r)] + prof[1:]
    return revolve(prof, c, axis=axis, n=n, close0=False)


def slab(poly, h0, h1, c, mat):
    """Block standing on a plate: sides, then an edge of width c broken at 45 degrees. -> mesh in plate axes, outline of its top.
    poly: convex, counterclockwise as seen."""
    P = np.array(poly, float)
    n = len(P)
    e = np.roll(P, -1, 0) - P
    nrm = np.column_stack([-e[:, 1], e[:, 0]]) / np.maximum(np.linalg.norm(e, axis=1), 1e-9)[:, None]      # inwards
    a, b = np.roll(nrm, 1, 0), nrm
    top = P + (a + b) / np.maximum(1 + (a * b).sum(1), .2)[:, None] * c
    V = np.array([(*q, h0) for q in P] + [(*q, h1 - c) for q in P] + [(*q, h1) for q in top])
    F = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(2) for i in range(n)]
    return MD(V, F, [mat] * len(F)), [tuple(q) for q in top]


def bar(a, b, w, t, up=(0, 0, 1), c=.002):
    """Flat bar with broken edges from a to b: width w across, thickness t along `up`."""
    a, b, up = (np.asarray(v, float) for v in (a, b, up))
    d = L.unit(b - a)
    x = L.unit(np.cross(d, up))
    y = np.cross(x, d)
    w, t = w / 2, t / 2
    sec = [(-w + c, -t), (w - c, -t), (w, -t + c), (w, t - c), (w - c, t), (-w + c, t), (-w, t - c), (-w, -t + c)]
    m = (a + b) / 2
    return G.outward(grid(np.array([[p + x * u + y * v for u, v in sec] for p in (a, b)]), wrap=True, cap0=True, cap1=True), lambda p: m)


def smooth(P, n=5):
    return catmull(np.array(P, float), [n] * (len(P) - 1))


# ------------------------------------------------------------------------------------------------------------------------- the bow
def rib(K, prof, mat):
    """Profile (ds, lift) swept along the bow."""
    m = grid(np.array([[L.bow(k, ds, li) for ds, li in prof] for k in K]))
    q = m.verts[list(m.faces[(len(K) // 2) * (len(prof) - 1) + (len(prof) - 1) // 2])]
    if np.cross(q[1] - q[0], q[2] - q[0])[2] > 0:                    # seen from below
        m.flipped()
    return m.set_mat(mat)


def bow():
    out, K = MD(), np.linspace(-1, 1, 45)
    lo = L.BOW_IN
    a, b = .012 - .075, .012 + .075
    out.add(rib(K, [(a - .010, .000), (a - .010, lo + .010), (a, lo)], 'bow'))                 # front flange
    # aft flange, which hides the exterior's bow: bolted strip, groove, rubber seal
    out.add(rib(K, [(b, lo), (b + .0045, lo + .0025), (b + .0060, lo + .0165), (b + .0010, lo + .0170)], 'bow'))
    out.add(rib(K, [(b + .0010, lo + .0170), (b + .0050, lo + .0195), (b + .0085, lo + .0240), (b + .0085, lo + .0300), (b + .0040, .005)], 'rubber'))
    for k in np.linspace(-.93, .93, 38):
        p, q = L.bow(k, b + .0052, lo + .0095), L.bow(k, b + .02, lo + .0095)
        out.add(dome(p, (1, 0, 0), .0036, .0028, 6), 'bolt')
    for y0, y1 in ((-.060, -.040), (.056, .080)):                  # raised rails that carry the bolts
        out.add(rib(K, [(y0, lo + .001), (y0 + .002, lo - .006), (y1 - .002, lo - .006), (y1, lo + .001)], 'bow'))
        for k in np.linspace(-.955, .955, 27):
            m = (y0 + y1) / 2
            p = L.bow(k, m, lo - .0062)
            out.add(dome(p, L.bow(k, m, lo - .02) - p, .0056, .0045, 6), 'bolt')
    for sg in (-1, 1):                                            # foot of the bow: gusset ahead, bolted plate behind
        side = lambda pts, d: [(s, G.rim(s)[1] + z) for s, z in pts]
        y = lambda s: sg * (G.rim(s)[0] - .037)
        y0 = y(4.2)
        for pts, t, c in (([(4.045, .002), (4.262, .002), (4.268, .118), (4.240, .112), (4.205, .088), (4.165, .055), (4.110, .028), (4.050, .018)], .010, 'bow'),
                          ([(4.236, .004), (4.352, .004), (4.355, .026), (4.338, .046), (4.262, .046), (4.240, .034)], .008, 'bow')):
            P = np.array(side(pts, 0))
            m = P.mean(0)
            Q = m + (P - m) * .955
            rings = [[(s, y0 + sg * h, z) for s, z in q] for q, h in ((P, t), (P, -t + .003), (Q, -t))]
            out.add(G.outward(grid(np.array(rings), wrap=True, cap1=True), lambda p, m=m: np.array([m[0], y0 + sg * t, m[1]])), c)
        for s, z in ((4.262, .021), (4.332, .021), (4.298, .032)):
            out.add(dome((s, y0 - sg * .008, G.rim(s)[1] + z), (0, -sg, 0), .0064, .005, 8, True), 'bolt')
        for s, z in ((4.10, .014), (4.185, .040), (4.235, .085)):
            out.add(dome((s, y0 - sg * .010, G.rim(s)[1] + z), (0, -sg, 0), .0048, .004, 6), 'bolt')
        # cables clipped along the bow
        for r, ds, k0, k1, mat in ((.0056, .034, .30, .955, 'rubber'), (.0042, .024, .26, .955, 'rubber'), (.0032, .0425, .46, .955, 'cable')):
            K1 = np.linspace(k0, k1, 17)
            out.add(tube([L.bow(sg * k, ds + .0025 * math.sin(k * 31 + r * 900), lo - r - .0012 * (1 + math.sin(k * 23 + ds * 300))) for k in K1], r, 6), mat)
        for k in np.linspace(.36, .92, 7):
            p, q = L.bow(sg * k, .020, lo - .0135), L.bow(sg * k, .049, lo - .0135)
            up = L.unit(L.bow(sg * k, .034, lo) - L.bow(sg * k, .034, lo - .01))
            out.add(bar(p, q, .0070, .0022, up, .0006), 'case')
            for e in (p, q):
                out.add(bar(e, e + up * .0135, .0070, .0022, L.unit(q - p), .0006), 'case')
    # small boxes: junctions of the cables
    for k, ds, w, l, h, mat in ((-.60, -.016, .030, .036, .014, 'bow'), (.63, -.016, .030, .036, .014, 'bow')):
        p = L.bow(k, ds, lo - h / 2)
        up = L.unit(L.bow(k, ds, lo) - p)
        t = L.unit(L.bow(k + .01, ds, lo) - L.bow(k - .01, ds, lo))
        out.add(bar(p - t * l / 2, p + t * l / 2, w, h, up, .003), mat)
        for e in (-1, 1):
            out.add(dome(p + t * e * l * .34 - up * h / 2, -up, .0032, .0022, 6), 'bolt')
    return out


def rails():
    """Inside of the canopy's side rails: black, bolted, over the exterior's plain ones."""
    out = MD()
    S = np.linspace(4.372, 5.225, 12)
    prof = [(.997, -.014), (.984, -.029), (.965, -.030), (.962, -.026), (.935, -.026), (.932, -.030), (.905, -.030), (.892, -.024), (.888, .004)]
    for sg in (-1, 1):
        m = grid(np.array([[G.canopy_point(s, sg * k, li) for k, li in prof] for s in S]))
        q = m.verts[list(m.faces[3])]
        if np.cross(q[1] - q[0], q[3] - q[0])[1] * sg > 0:
            m.flipped()
        out.add(m.set_mat('bow'))
        for k, n, r in ((.919, 15, .0050), (.974, 9, .0062)):
            for s in np.linspace(4.41, 5.19, n):
                p, a = G.canopy_point(s, sg * k, -.0300), G.canopy_point(s, sg * k, -.04)
                out.add(dome(p, a - p, r, r * .75, 6), 'bolt')
        for s in (4.52, 4.86):                                    # locking claws in the groove
            a, b = (G.canopy_point(s + e, sg * .9485, -.029) for e in (-.030, .030))
            up = L.unit(G.canopy_point(s, sg * .9485, -.04) - G.canopy_point(s, sg * .9485, -.03))
            out.add(bar(a, b, .020, .012, up, .003), 'steel').add(bar(a + (b - a) * .3 + up * .007, a + (b - a) * .7 + up * .007, .012, .008, up, .002), 'case')
    return out


def mirrors(F):
    """Housings round the three mirrors of the exterior's canopy bow: rounded, on a short arm."""
    out = MD()
    b0, t0 = G.SEG['canopy'][0]
    for k in (-.42, 0, .42):
        p = G.canopy_point(t0 + .05 if k == 0 else (t0 + b0) / 2 + .02, k, -.045)
        def ring(w, h, r, s):
            q = []
            for cx, cz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
                for a in np.radians([a0 + 4, a0 + 45, a0 + 86]):
                    q.append(p + [s, cx * (w - r) + r * math.cos(a), cz * (h - r) + r * math.sin(a)])
            return q
        rings = [ring(.0440, .0125, .008, .0082), ring(.0465, .0150, .008, .0098), ring(.0560, .0235, .012, .0105), ring(.0590, .0265, .014, .0070), ring(.0590, .0265, .014, -.0060), ring(.0500, .0190, .012, -.0170)]
        out.add(G.outward(grid(np.array(rings), wrap=True, cap1=True), lambda m: p + [-.004, 0, 0]), 'case')
        F.add('mirror', [(x, y) for x, y in ((-.0438, -.0123), (.0438, -.0123), (.0438, .0123), (-.0438, .0123))], place=lambda x, y, p=p: p + [.0084, x, y])
        q = G.canopy_point(p[0] - .012, k, L.BOW_IN + .002)
        out.add(cylinder(p + [-.014, 0, .012], q, .0075, n=8), 'steel')
        out.add(revolve([(-.010, .006), (-.007, .0095), (.007, .0095), (.010, .006)], p + [-.016, 0, .006], axis=(0, 1, 0), n=8), 'case')
    return out


def compass():
    """Standby compass under the bow, on the right."""
    c = L.bow(.232, .046, -.070)
    out = MD()
    ax = L.unit(L.EYE - c)
    out.add(revolve([(-.026, .012), (-.024, .020), (-.012, .0255), (.012, .0255), (.016, .0235), (.016, .0190), (.0135, .0180)], c, axis=ax, n=18, close1=False), 'case')
    out.add(revolve([(.0132, .0182), (.0134, .001)], c, axis=ax, n=18, close0=False, close1=False), 'glassdark')
    x = L.unit(np.cross(ax, (0, 0, 1))) * -1
    z = np.cross(x, ax) * -1
    z = z if z[2] > 0 else -z
    face = lambda q: G.outward(MD(np.array(q), [(0, 1, 2, 3)]), lambda m: c)
    for i in range(7):
        u, h = -.0126 + i * .0042, .0060 if i % 2 == 0 else .0036
        p = c + ax * .0139 + x * u
        out.add(face([p - x * .0005, p + x * .0005, p + x * .0005 + z * h, p - x * .0005 + z * h]), 'white')
    p = c + ax * .0140
    out.add(face([p - x * .0006 - z * .013, p + x * .0006 - z * .013, p + x * .0006 + z * .013, p - x * .0006 + z * .013]), 'amber')
    for e in (-1, 1):
        out.add(bar(c + x * e * .012 + z * .020, L.bow(.232 + e * .02, .046, L.BOW_IN + .002), .008, .005, ax, .001), 'case')
    return out


# --------------------------------------------------------------------------------------------------------------- sides and floor
def beams(F):
    """Walls from the canopy rail down to the floor, with the light grey beams, the consoles and the struts of the canopy."""
    out = MD()
    for n in ('wall_L', 'wall_R', 'sill_L', 'sill_R', 'beam_L', 'beam_R'):
        F.sheet(n)
    S = np.r_[3.55, 3.75, 3.98, np.linspace(4.10, 5.30, 11)]
    for sg, tag in ((-1, 'L'), (1, 'R')):
        for part in range(4):                                     # rail | lip under the beam and recess | console | its side
            rows = []
            for s in S:
                ry, rz = G.rim(s)
                t, h = L.deck(s), L.beam_h(s)
                rows.append({0: [(ry + .004, rz + .010), (ry - .0035, rz + .008), (ry - .0045, rz + .0058)],
                             1: [(ry - .0405, rz + .0058), (ry - .0480, rz + .0035), (ry - .0525, rz - .006), (ry - .0455, rz - h), (ry - .0420, rz - h - .005), (ry + .010, rz - h - .005), (ry + .042, rz - h - .006), (ry + .070, t - .002)],
                             2: [(ry + .072, t - .002), (.270, t - .002), (.2625, t - .009)],
                             3: [(.2625, t - .009), (.2625, t - .070), (.2560, t - .074), (.2560, L.FLOOR)]}[part])
            m = grid(np.array([[(s, sg * y, z) for y, z in r] for s, r in zip(S, rows)]))
            w = len(rows[0]) - 1
            if part == 1:                                         # the beam's face carries artwork of its own (from s = 3.98)
                keep = [i for i in range(len(m.faces)) if not (i % w == 2 and i // w >= 2)]
                m.faces = [m.faces[i] for i in keep]
                m.mat = [('rubber', 'case', 'beam', 'beam', 'dark', 'dark', 'dark')[i % w] for i in keep]
            else:
                m.set_mat({0: 'dark', 2: 'console', 3: 'side'}[part])
            q = m.verts[list(m.faces[0])]
            c = np.cross(q[1] - q[0], q[3] - q[0])
            if (c[2] if part < 3 else -c[1] * sg) < 0:
                m.flipped()
            out.add(m)
        q = []                                                    # the sill goes on under the canopy's rear frame: the sky shone in there
        for t in (5.215, 5.345):
            ry, rz = G.rim(t)
            q += [(t, sg * (ry - .043), rz + .0052), (t, sg * (ry + .030), rz + .0052)]
        out.add(MD(np.array(q), [(2, 3, 1, 0) if sg > 0 else (0, 1, 3, 2)], ['dark']))
        # screws along the console's edge, its side panels
        for s in np.arange(4.13, 5.02, .075):
            out.add(dome((s, sg * .2620, L.deck(s) - .026), (0, -sg, 0), .0040, .0028, 6), 'steel')
            out.add(dome((s + .03, sg * .2555, L.deck(s) - .098), (0, -sg, 0), .0040, .0028, 6), 'steel')
        # big bolts of the beam
        p = L.PLATES['beam_' + tag]
        for s, y in L.BEAM_BOLTS:
            x = -sg * (sum(L.SILL) / 2 - s)
            a = p.at(x, y, 0)
            out.add(dome(a, p.at(x, y, .01) - a, .0074, .0062, 8, True), 'steel')
        # strut that carries the canopy, with its bracket, clamps and hose
        a, b = (np.array([s, sg * (G.rim(s)[0] - .002), G.rim(s)[1] - L.beam_h(s) - .030]) for s in (4.395, 5.08))
        d = L.unit(b - a)
        out.add(revolve([(0, .010), (.004, .0165), (.040, .0165), (.044, .0125), (.30, .0125), (.304, .0190), (.330, .0205), (.62, .0205), (.63, .0150)], a, axis=d, n=12), 'strut')
        for t in (.335, .47, .60):
            out.add(revolve([(0, .0205), (.001, .0235), (.013, .0235), (.014, .0205)], a + d * t, axis=d, n=12, close0=False, close1=False), 'steel')
        out.add(box_poly_extrude([(4.350, a[2] + .034), (4.425, a[2] + .034), (4.412, a[2] - .010), (4.396, a[2] - .020), (4.378, a[2] - .010)], a[1] - .020, a[1] - .014, axis='y'), 'beam')
        out.add(dome((4.395, a[1] - sg * .020, a[2]), (0, -sg, 0), .0085, .007, 8, True), 'steel')
        q = [a + d * u + [0, sg * v, w] for u, v, w in ((.03, .010, -.030), (.14, .014, -.036), (.28, .006, -.050), (.42, .010, -.044), (.60, .012, -.040), (.74, .010, -.050))]
        out.add(tube(smooth(q, 4), .0085, 7), 'canvas' if sg < 0 else 'rubber')
        q = [a + d * u + [0, sg * v, w] for u, v, w in ((.00, .022, -.052), (.16, .020, -.060), (.34, .018, -.072), (.56, .020, -.066), (.74, .022, -.074))]
        out.add(tube(smooth(q, 3), .0052, 6), 'cable')
    f = L.FLOOR
    out.add(MD(np.array([(3.50, -.262, f), (5.32, -.262, f), (5.32, .262, f), (3.50, .262, f)]), [(0, 1, 2, 3)], ['floor']))
    for sg in (-1, 1):                                            # foot troughs with their tread
        out.add(bar((3.80, sg * .150, f + .008), (4.26, sg * .150, f + .008), .165, .014, c=.004), 'trough')
        for i in range(7):
            out.add(box((3.90 + i * .050, sg * .150, f + .0165), (.012, .130, .003)), 'dark')
    out.add(MD(np.array([(3.55, -.50, 1.98), (3.55, .50, 1.98), (3.55, .30, 2.61), (3.55, -.30, 2.61)]), [(0, 1, 2, 3)], ['dark']))
    b = [(5.30, -.50, 1.98), (5.30, -.50, 2.70), (5.30, -.395, 2.90), (5.30, .395, 2.90), (5.30, .50, 2.70), (5.30, .50, 1.98)]
    m = MD(np.array(b), [tuple(range(6))[::-1]], ['wall'])
    q = m.verts[list(m.faces[0])]
    if sum(np.cross(q[k] - q[0], q[k + 1] - q[0])[0] for k in range(1, 5)) > 0:
        m.flipped()
    return out.add(m)


# ------------------------------------------------------------------------------------------------------------ glare shield, handles
HOOD_S = 3.990


def hood():
    """Glare shield: a leather-covered roof that comes down on both sides of the panel; its aft edge is a padded roll."""
    out = MD()
    n = 41
    A = np.linspace(-1, 1, n) * math.pi / 2
    def arch(s, w, t, b, p=3.4, sink=.020):
        """half width, top, foot; between the shoulders the roof lies lower"""
        r = []
        for a in A:
            x = w * math.copysign(abs(math.sin(a)) ** (2 / p), a)
            z = b + (t - b) * abs(math.cos(a)) ** (2 / p)
            z -= sink * math.exp(-(x / .105) ** 4)
            r.append((s, x, z))
        return r
    S = HOOD_S
    rows = [arch(3.42, .215, 2.665, 2.545, 2.6, 0), arch(3.62, .300, 2.715, 2.575, 2.8, .008), arch(3.80, .350, 2.768, 2.570, 3.1, .014), arch(3.93, .372, 2.792, 2.500, 3.4),
            arch(S - .012, .3775, 2.800, 2.470), arch(S, .3775, 2.799, 2.470), arch(S + .009, .3725, 2.793, 2.474), arch(S + .013, .3650, 2.784, 2.478), arch(S + .011, .3570, 2.775, 2.482), arch(S + .002, .3520, 2.769, 2.484), arch(3.915, .3500, 2.766, 2.480)]
    m = grid(np.array(rows))
    q = m.verts[list(m.faces[(n - 1) * 2 + (n - 1) // 4])]
    if np.cross(q[1] - q[0], q[2] - q[0])[2] < 0:
        m.flipped()
    out.add(m, 'hood')
    seam = [(p[0] - .020, p[1] * 1.0015, p[2] + .0006) for p in arch(S, .3782, 2.7985, 2.470)]
    out.add(tube(seam[1:-1], .0012, 4), 'thread')
    for sg in (-1, 1):                                            # snap studs on the leather, lamps on the cheeks
        for i in (6, 11, 15):
            j = i if sg < 0 else n - 1 - i
            a, b = np.array(arch(S - .034, .3775, 2.798, 2.470)[j]), np.array(arch(S - .034, .35, 2.76, 2.470)[j])
            out.add(dome(a, a - b, .0042, .0026, 6), 'steel')
        c = np.array([S + .008, sg * .3665, 2.655])
        out.add(revolve([(-.006, .010), (0, .0135), (.012, .0135), (.014, .0095), (.036, .0095), (.038, .012), (.046, .012), (.047, .008)], c, axis=(.80, -sg * .22, .22), n=10), 'steel')
        out.add(bar(c + [-.004, 0, -.004], c + [.002, sg * .004, -.052], .012, .005, (1, 0, 0), .001), 'case')
        w = [c + v for v in ([.030, -sg * .008, .006], [.050, -sg * .004, -.022], [.040, sg * .002, -.075], [.030, sg * .004, -.125], [.048, sg * .012, -.170])]
        out.add(tube(smooth(w, 4), .0030, 5), 'cable')
    return out


def handles():
    """Canopy jettison (yellow bar), canopy lock (black bar), hook handle, emergency brake, cable of the map light."""
    out = MD()
    for sg, mat in ((-1, 'yellow'), (1, 'case')):
        a, b = np.array([4.008, sg * .344, 2.692]), np.array([4.178, sg * .3265, 2.608])
        up = L.unit(np.cross(b - a, (0, 1, 0)))
        up = up if up[2] > 0 else -up
        n = np.array([0, -sg, 0])
        out.add(bar(a, b, .009, .026, up, .0025), mat)
        out.add(bar(a + (b - a) * .12 + n * .0050, a + (b - a) * .86 + n * .0050, .002, .010, up, .0006), 'dark' if sg < 0 else 'steel')
        out.add(bar(a + [-.014, 0, .006], a + [.012, 0, .002], .022, .022, c=.004), mat)
        out.add(bar(b - (b - a) * .10, b + [.030, sg * .002, -.004], .012, .030, up, .003), mat)
        out.add(dome(b + [.018, -sg * .007, -.003], (0, -sg, 0), .0075, .006, 8, True), 'steel')
        for q, w in ((a + [.004, 0, -.002], .016), (a + (b - a) * .62, .024)):      # pivot and guide on the wall
            out.add(cylinder(q, q + [0, sg * w, 0], .0065, n=8), 'case')
    a = np.array([3.955, .352, 2.500])                            # arresting hook, red and white
    k = a + [.108, -.004, .022]
    out.add(bar(a, k, .010, .014, c=.002), 'case').add(bar(k + [-.004, 0, 0], k + [.034, 0, .006], .020, .040, c=.004), 'red').add(bar(k + [.036, 0, .006], k + [.040, 0, .006], .021, .016, c=.001), 'white')
    p = L.PLATES['sub_L']                                         # emergency brake
    a, b = p.at(.057, -.050, 0), p.at(.057, -.050, .042)
    out.add(cylinder(a, b, .005, n=8), 'steel')
    q, d = p.at(.057, -.086, .042), (p.at(.057, -.016, .042) - p.at(.057, -.086, .042)) / 5
    for i in range(5):
        out.add(cylinder(q + d * i, q + d * (i + 1), .0088, n=8), 'yellow' if i % 2 == 0 else 'black')
    # coiled cable of the utility light: from the lamp on the sill down to the right console
    P = smooth([(4.186, .330, 2.584), (4.204, .312, 2.540), (4.232, .322, 2.494), (4.284, .346, 2.474), (4.330, .366, 2.486), (4.344, .372, 2.482)], 26)
    n = len(P)
    t = np.gradient(P, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    u = np.cross(t, (0, 1, 0))
    u /= np.linalg.norm(u, axis=1)[:, None]
    v = np.cross(t, u)
    w = np.arange(n) / (n - 1) * 2 * math.pi * 17
    r = .0098 * np.clip(np.minimum(np.arange(n), n - 1 - np.arange(n)) / 8, .15, 1)
    out.add(tube(P + (np.cos(w) * r)[:, None] * u + (np.sin(w) * r)[:, None] * v, .0027, 4), 'cord')
    c = np.array([4.344, .372, L.deck(4.344) + .002])             # its plug on the console
    out.add(revolve([(0, .0125), (.006, .0125), (.007, .0095), (.026, .0088), (.032, .0050), (2.484 - c[2], .0042)], c, axis=(0, 0, 1), n=10, close0=False), 'case')
    c = np.array([4.180, .334, 2.592])
    out.add(cylinder(c, c + [.006, .010, .016], .009, n=8), 'steel').add(revolve([(-.026, .010), (-.022, .0125), (.012, .0125), (.016, .0165), (.030, .0165), (.031, .0140)], c + [.004, -.006, .020], axis=(.86, -.30, -.30), n=12), 'case')
    return out


def fittings():
    """Behind the seat and under the panel: pipes, hoses, wiring; hooks on the sill."""
    out = MD()
    for y, r in ((-.17, .020), (-.06, .014), (.10, .022), (.20, .013)):
        out.add(tube([(5.27, y, 2.10), (5.27, y * 1.05, 2.70), (5.285, y, 2.86)], r, 8), 'metal')
    out.add(tube(smooth([(4.86, -.34, 2.55), (4.84, -.29, 2.62), (4.78, -.245, 2.58), (4.73, -.21, 2.48)], 4), .015, 8), 'rubber')
    out.add(tube(smooth([(4.95, -.36, 2.58), (4.98, -.39, 2.64), (5.10, -.39, 2.72), (5.24, -.35, 2.74)], 4), .011, 7), 'rubber')
    for sg in (-1, 1):                                            # canopy hooks on the sill
        for s in (4.56, 4.80, 5.04):
            ry, rz = G.rim(s)
            out.add(bar((s - .022, sg * (ry - .010), rz + .016), (s + .022, sg * (ry - .010), rz + .016), .011, .026, c=.003), 'steel')
        # wiring that leaves the panel and goes to the walls
        for i, (r, m) in enumerate(((.0055, 'rubber'), (.0040, 'cable'), (.0034, 'rubber'))):
            q = [(3.925, sg * (.300 + i * .012), 2.335), (3.985, sg * (.318 + i * .010), 2.318 - i * .008), (4.030, sg * (.330 + i * .008), 2.340), (4.060, sg * (.350 + i * .012), 2.372)]
            out.add(tube(smooth(q, 4), r, 6), m)
        q = [(3.935, sg * .10, 2.330), (3.965, sg * .145, 2.300), (3.965, sg * .21, 2.305), (3.930, sg * .26, 2.335)]
        out.add(tube(smooth(q, 4), .0042, 6), 'cable')
        # upright between panel and side plate, closing sheet behind them
        out.add(bar((3.975, sg * .300, 2.345), (3.975, sg * .300, 2.030), .050, .022, (1, 0, 0), .003), 'side')
        q = [(3.900, sg * .28, 2.74), (3.900, sg * .47, 2.66), (3.985, sg * .50, 2.20), (3.985, sg * .28, 2.20)]
        out.add(MD(np.array(q), [(0, 1, 2, 3) if sg < 0 else (3, 2, 1, 0)], ['dark']))
        p = L.PLATES['sub_L' if sg < 0 else 'sub_R']               # brackets that hold the side plates
        for x in (-.070, .070):
            a = p.at(x, .098, -.012)
            out.add(bar(a, a + [-.055, 0, .012], .016, .006, c=.001), 'beam')
    return out
