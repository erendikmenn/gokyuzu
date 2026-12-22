"""Moving surfaces and fittings of the F-4E besides the landing gear (body frame, see geom.py): slats on their tracks, flaps,
ailerons and rudder with round noses, spoilers, speedbrakes, auxiliary air doors, hook, brake parachute, refuelling port,
nozzles with their feathers, canopies, lights. Travel: docs/aircraft/f4-veri.md section 7; what no source gives is marked
ESTIMATE. build() returns parts and nodes like gear.build().
"""
import math
import numpy as np

import geom as G
from gear import ribs, wing_skin, zmap
from mesh import (MD, D2R, bolt_ring, box, box_poly_extrude, cut, cylinder, grid, loft_closed, revolve, shell, shrink, smoothstep,
                  tub, tube, turned)

UP, DOWN = (lambda c, n: n[2] > .3), (lambda c, n: n[2] < -.3)


def mirror_node(d):
    """Hinge of the left part from the right one: the axis keeps its sense (positive opens / moves the edge down)."""
    d = dict(d)
    d['o'] = np.asarray(d['o'], float) * [1, -1, 1]
    d['ax'] = np.asarray(d['ax'], float) * [-1, 1, -1]
    if d.get('parent'):
        d['parent'] = d['parent'].replace('_R', '_L')
    return d


# ---------------------------------------------------------------------------------------------------------------------- wing
def nosed(y0, y1, n, nspan, g=.006):
    """Flap or aileron: the panel behind the hinge line with a half-round nose about the hinge."""
    loops, axis = [], []
    for y in np.linspace(y0, y1, nspan + 1):
        le, c = G.wing_le(y), G.wing_te(y) - G.wing_le(y)
        P = G.wing_loop(y, (G.hinge_s(y) + g - le) / c, 1.0, n)
        m, r = (P[0] + P[-1]) / 2, (P[0] - P[-1]) / 2
        R = np.linalg.norm(r)
        arc = [m - r * math.cos(t) - np.array([R, 0, 0]) * math.sin(t) for t in np.linspace(0, math.pi, 7)[1:-1]]
        loops.append(np.vstack([P, arc]))
        axis.append(m)
    return loft_closed(loops), axis


def slat_nose(y0, y1, outer=False, d=.11):
    """Fixed leading edge that the slat uncovers: a half ellipse from the front wall of the wing."""
    rows = []
    for y in np.linspace(y0, y1, 9):
        le, c = G.wing_le(y), G.wing_te(y) - G.wing_le(y)
        P = G.wing_loop(y, (G.slat_s(y) - le) / c, .5, 2, outer)
        a, b = P[0], P[-1]
        m, r = (a + b) / 2, (a - b) / 2
        rows.append([m + r * math.cos(t) - np.array([d, 0, 0]) * math.sin(t) for t in np.linspace(0, math.pi, 9)])
    return G.outward(grid(np.array(rows)), lambda p: p + [.5, 0, 0]).set_mat('skin')


def slat(k, outer):
    """Slat with its tracks. It turns about a line below the wing, so it runs forward and down and opens a slot."""
    y0, y1 = (4.106, 5.714) if outer else (2.426, 3.994)
    h, ang = (.30, 28) if outer else (.40, 20)                  # ESTIMATE: tunnel section [K4] 35 deg outboard, slot 1-4 %
    md = G.wing_panel(y0, y1, None, G.slat_s, 12, outer=outer, g1=.004).set_mat('skin')
    dih = np.array([0, -math.sin(G.DIH), math.cos(G.DIH)]) if outer else np.array([0, 0, 1.0])

    def te(y):
        z = G.WING_Z + (y - G.FOLD) * math.tan(G.DIH) if outer else G.WING_Z
        s = G.slat_s(y)
        return np.array([s, y, z - (s - G.WING_REF) * G.wing_inc(y)])
    a, b = te(y0) - dih * h, te(y1) - dih * h
    ax = (b - a) / np.linalg.norm(b - a)
    for f in ((.12, .5, .88) if not outer else (.10, .5, .90)):   # tracks: arcs about the same line
        p = te(y0 + (y1 - y0) * f)
        o = a + ax * np.dot(p - a, ax)
        rows = []
        for t in np.linspace(-4, ang + 6, 8):
            for_ = []
            for rr, w in ((-.013, -.009), (-.013, .009), (.013, .009), (.013, -.009)):
                q = o + (p - o) * (1 + (rr - .008) / h) + ax * w
                for_.append(turned(q[None], o, ax, t)[0])
            rows.append(for_)
        md.add(G.outward(grid(np.array(rows), wrap=True, cap0=True, cap1=True), lambda m, o=o, h=h: o + (m - o) / np.linalg.norm(m - o) * (h - .008)), 'strut')
    return md, dict(o=(a + b) / 2, ax=ax, open_angle=-ang * D2R)


def wing_parts(wing):
    """Right wing with the bays of speedbrake and spoilers cut in, its surfaces and their hinges."""
    P, N = {}, {}
    w = wing
    for n, (y0, y1) in (('ctl_flap_R', (1.276, 2.637)), ('ctl_aileron_R', (2.643, 3.994))):
        md, a = nosed(y0, y1, 10, 6)
        P[n] = G.outward(md, lambda p: np.array([p[0], p[1], G.WING_Z - (p[0] - G.WING_REF) * G.wing_inc(p[1])])).set_mat('skin')
        N[n] = dict(o=(a[0] + a[-1]) / 2, ax=a[-1] - a[0])
        for y in (y0, y1):                                       # red side edges (F4, F24)
            le, c = G.wing_le(y), G.wing_te(y) - G.wing_le(y)
        for i, f in enumerate(P[n].faces):
            q = P[n].verts[list(f)]
            if np.ptp(q[:, 1]) < 1e-4:
                P[n].mat[i] = 'red'
    for k, (y0, y1, outer) in enumerate(((2.42, 4.00, False), (4.10, 5.72, True)), 1):
        w = w.add(slat_nose(y0, y1, outer))
        P[f'ctl_slat_R_{k}'], N[f'ctl_slat_R_{k}'] = slat(k, outer)
    # spoilers: two pieces, hinged at their front edge
    for k, (y0, y1) in enumerate(((2.585, 3.258), (3.266, 3.945)), 1):
        ch = lambda y: float(np.interp(y, [2.58, 3.95], [.406, .315]))
        q = np.array([(G.hinge_s(y0) - .018 - ch(y0), y0), (G.hinge_s(y0) - .018, y0), (G.hinge_s(y1) - .018, y1), (G.hinge_s(y1) - .018 - ch(y1), y1)])
        full = w
        w, pc = cut(full, q, UP)
        bay = tub(pc, lambda V: V - [0, 0, .045], 'well')
        d = shell(cut(full, shrink(q, .0025), UP)[1], .010, 'red', 'red', move=lambda V: V - [0, 0, .010])
        a, b = np.r_[q[0], wing_skin(*q[0], 1)], np.r_[q[3], wing_skin(*q[3], 1)]
        for t in (.12, .5, .88):                                 # stiffeners and the jack that lifts it
            p0, p1 = a + (b - a) * t, np.r_[q[1], wing_skin(*q[1], 1)] * (1 - t) + np.r_[q[2], wing_skin(*q[2], 1)] * t
            d.add(tube([p0 * .9 + p1 * .1 - [0, 0, .014], p0 * .1 + p1 * .9 - [0, 0, .014]], .006, 6), 'red')
            bay.add(cylinder(p0 * .8 + p1 * .2 - [0, 0, .036], p0 * .3 + p1 * .7 - [0, 0, .036], .008, n=8), 'chrome')
        w = w.add(bay)
        P[f'ctl_spoiler_R_{k}'] = d
        N[f'ctl_spoiler_R_{k}'] = dict(o=(a + b) / 2 - [0, 0, .004], ax=b - a, open_angle=-45 * D2R)
    # speedbrake: behind the wheel well, hinged in front, red inside with big oval holes (photo 8510571)
    q = np.array([(11.262, 1.335), (11.715, 1.335), (11.715, 2.36), (11.262, 2.36)])
    full = w
    w, pc = cut(full, q, DOWN)
    bay = tub(pc, lambda V: V + [0, 0, .105], 'well')
    d = shell(cut(full, shrink(q, .003), DOWN)[1], .030, 'red', 'red', move=lambda V: V + [0, 0, .030])
    for y in (1.52, 1.85, 2.18):
        s = 11.50
        c = np.array([s, y, wing_skin(s, y, -1) + .031])
        ring = [[c + [.085 * math.cos(t) * k, .118 * math.copysign(abs(math.sin(t)) ** .7, math.sin(t)) * k, z] for t in np.linspace(0, 2 * math.pi, 20, endpoint=False)]
                for k, z in ((1.0, 0), (.95, .004), (.88, .002))]
        d.add(G.outward(grid(np.array(ring), wrap=True), lambda m, c=c: c - [0, 0, .2]), 'red')
        d.add(G.outward(MD(np.vstack([ring[2], [c + [0, 0, .001]]]), [(i, (i + 1) % 20, 20) for i in range(20)]), lambda m: m - [0, 0, 1]), 'dark')
    for y in (1.345, 2.35):
        d.add(tube([(11.30, y, wing_skin(11.3, y, -1) + .032), (11.69, y, wing_skin(11.69, y, -1) + .032)], .009, 6), 'red')
    p = np.array([11.42, 1.85, wing_skin(11.42, 1.85, -1) + .03])
    d.add(cylinder(p, p + [-.10, 0, .060], .017, n=10), 'chrome')
    bay.add(cylinder((11.275, 1.85, 1.58), (11.40, 1.85, 1.585), .028, n=12), 'strut')
    bay.add(ribs([[(s, 1.36, 1.575), (s, 2.34, 1.585)] for s in (11.45, 11.60)], .010), 'well')
    w = w.add(bay)
    P['ctl_speedbrake_R'] = d
    N['ctl_speedbrake_R'] = dict(o=(11.268, 1.85, wing_skin(11.268, 1.85, -1) + .004), ax=(0, 1, .035), open_angle=58 * D2R)     # ESTIMATE
    P['wing_R'] = w
    return P, N


# ---------------------------------------------------------------------------------------------------------------------- tail
def stabilator():
    """All-moving tail with the slot behind its fixed leading-edge slat."""
    parts = []
    for c0, c1 in ((0.0, .115), (.138, 1.0)):
        loops = []
        for y in np.r_[np.linspace(G.STAB_Y0, G.STAB_Y1 - .02, 11), G.STAB_Y1]:
            le = np.array([G.stab_le(y), y, G.stab_z(y)])
            fr = ((1, 0, 0), (0, math.sin(G.STAB_ANH), math.cos(G.STAB_ANH)))
            c = G.stab_te(y) - G.stab_le(y)
            t = float(np.interp(y, [.3, 2.45, 2.475], [.04, .035, .018]))
            P = G.surface_piece(le, c, fr, c0, c1, t, 8 if c0 == 0 else 18)
            if c0:                                              # round nose of the main panel
                m, r = (P[0] + P[-1]) / 2, (P[0] - P[-1]) / 2
                R = np.linalg.norm(r) * 1.3
                P = np.vstack([P, [m - r * math.cos(a) - np.array([R, 0, 0]) * math.sin(a) for a in np.linspace(0, math.pi, 6)[1:-1]]])
            loops.append(P)
        md = G.outward(loft_closed(loops), lambda p: np.array([p[0], p[1], G.stab_z(p[1])]))
        parts.append(md.set_mat('skin'))
    md = parts[0].add(parts[1])
    for y in (.62, 1.05, 1.50, 1.95, 2.36):                      # brackets across the slot
        s, c = G.stab_le(y), G.stab_te(y) - G.stab_le(y)
        md.add(box((s + .127 * c, y, G.stab_z(y)), (.075 * c, .014, .030)), 'skin')
    ax = np.array([0, math.cos(G.STAB_ANH), -math.sin(G.STAB_ANH)])
    # root fairing disc that turns with it
    md.add(cylinder((G.STAB_PIVOT, .20, G.stab_z(.20)), (G.STAB_PIVOT, .42, G.stab_z(.42)), .060, n=16), 'metal')
    return md, dict(o=(G.STAB_PIVOT, .4, G.stab_z(.4)), ax=ax)


def rudder():
    loops, axis = [], []
    for z in np.linspace(G.RUD_Z0 + .006, G.RUD_Z1 - .006, 7):
        P = G.fin_loop(z, G.rudder_s, None, 9, g=.006)
        m, r = (P[0] + P[-1]) / 2, (P[0] - P[-1]) / 2
        R = np.linalg.norm(r)
        loops.append(np.vstack([P, [m - r * math.cos(a) - np.array([R, 0, 0]) * math.sin(a) for a in np.linspace(0, math.pi, 7)[1:-1]]]))
        axis.append(m)
    md = G.outward(loft_closed(loops), lambda p: np.array([p[0], 0, p[2]])).set_mat('skin')
    return md, dict(o=(axis[0] + axis[-1]) / 2, ax=axis[-1] - axis[0])


def hook():
    """Arresting hook between the nozzles: tapered bar, eye and shoe; pivot in the keel box."""
    p, q = np.array([14.62, 0, 1.585]), np.array([16.46, 0, 2.150])
    d = (q - p) / np.linalg.norm(q - p)
    n = np.array([-d[2], 0, d[0]])                              # up
    out = MD(name='ctl_hook')
    out.add(cylinder(p - [0, .062, 0], p + [0, .062, 0], .046, n=16), 'metal')
    out.add(tube([p, p + d * .25], .050, 12), 'metal')
    out.add(tube([p + d * .22, p + d * .9, q + d * .035], .037, 12), 'hook')
    ring = [q + d * .10 + d * .070 * math.cos(a) + np.array([0, .052 * math.sin(a), 0]) for a in np.linspace(0, 2 * math.pi, 15)]
    out.add(tube(ring, .020, 8), 'hook')
    tip = q + d * .17                                          # the shoe grips the far side of the eye
    shoe = [tip - d * .024 + n * .024, tip + d * .046 + n * .022, tip + d * .070 - n * .030, tip + d * .072 - n * .100, tip + d * .035 - n * .135, tip + d * .020 - n * .090, tip - d * .026 - n * .030]
    out.add(box_poly_extrude([(v[0], v[2]) for v in shoe], -.036, .036, axis='y'), 'hook')
    return out, dict(o=p, ax=(0, 1, 0), open_angle=51 * D2R)


def keel():
    """Box between the engine bays that carries the hook (photo 8510571), with the hook's jack and the drain pipes."""
    out = MD(name='keel')
    rows = []
    for s, w, z0, z1 in ((13.62, .100, 1.330, 1.60), (14.05, .098, 1.335, 1.63), (14.40, .092, 1.372, 1.655), (14.66, .074, 1.455, 1.672)):
        rows.append([[s, -w * .72, z0], [s, w * .72, z0], [s, w, z0 + .05], [s, w * .86, z1], [s, -w * .86, z1], [s, -w, z0 + .05]])
    out.add(G.outward(grid(np.array(rows), wrap=True, cap0=True), lambda m: np.array([m[0], 0, 1.5])), 'metal')
    out.add(MD(np.array([[14.64, .05, 1.48], [14.64, -.05, 1.48], [14.64, -.05, 1.655], [14.64, .05, 1.655]]), [(0, 1, 2, 3)]), 'dark')
    for sg in (-1, 1):
        out.add(box_poly_extrude([(14.50, 1.50), (14.66, 1.53), (14.69, 1.585), (14.66, 1.64), (14.50, 1.66)], sg * .066 - .006, sg * .066 + .006, axis='y'), 'metal')
        out.add(tube([(14.05, sg * .115, 1.33), (14.45, sg * .118, 1.35), (14.78, sg * .105, 1.40)], .012, 8), 'metal')
        out.add(bolt_ring((14.30, sg * .094, 1.50), (0, sg, 0), .045, 6, .006), 'metal')
    out.add(cylinder((14.30, 0, 1.44), (14.72, 0, 1.52), .020, n=12), 'chrome')
    return out


CHUTE_S, CHUTE_C = 18.2, np.array([18.2, 0, 2.86])


def tail_cone():
    """Parachute door at the end of the tail cone, the compartment behind it."""
    h = np.concatenate([G.uni_half(18.2)[:G.EDGE + 1], G.und_half(18.2)[1:]])
    ring = G._ring(h, 18.2)
    rows = []
    for a in np.linspace(0, 88, 7) * D2R:
        k = math.cos(a) * (1 - .06 * math.sin(a))
        rows.append(CHUTE_C + (ring - CHUTE_C) * [1, k, k] + [.30 * math.sin(a), 0, 0])
    out = G.outward(grid(np.array(rows), wrap=True, cap1=True), lambda m: CHUTE_C).set_mat('skin')          # painted like the fuselage (77-0286, 77-0288)
    inn = [CHUTE_C + (r - CHUTE_C) * [.93, .93, .93] for r in rows]
    out.add(G.outward(grid(np.array(inn), wrap=True, cap1=True), lambda m: CHUTE_C).flipped(), 'dark')
    out.add(grid(np.array([rows[0], inn[0]]), wrap=True), 'metal')
    out.add(cylinder(CHUTE_C + [.27, 0, 0], CHUTE_C + [.315, 0, 0], .026, n=14), 'metal')
    bay = [CHUTE_C + (ring - CHUTE_C) * [1, k, k] - [x, 0, 0] for x, k in ((0, .995), (.02, .90), (.45, .88))]
    well = G.outward(grid(np.array(bay), wrap=True, cap1=True), lambda m: CHUTE_C - [.2, 0, 0]).flipped().set_mat('dark')
    zb = ring[:, 2].min()
    return out, dict(o=(18.205, 0, zb + .008), ax=(0, 1, 0), open_angle=108 * D2R), well                  # ESTIMATE: hinged below


def chute():
    """16 ft ring-slot brake parachute, streaming aft of its attachment (origin); 20 gores, 9 cloth rings with slots. The lines
    meet well behind the tail and one riser goes on to the hook: 3.2 m, measured on a photograph of 77-0288 (section 15)."""
    n, R, lines, riser = 20, 1.62, 6.1, 3.2                     # inflated radius ~ 2/3 of the 2.44 m of the flat canopy: ESTIMATE
    o = np.array([18.05, 0, 2.80])
    out = MD(name='chute')
    prof = [(lines + 1.22 * math.cos(t), R * math.sin(t) ** .82) for t in np.linspace(.10, 1.62, 19)]     # crown -> skirt
    pt = lambda i, k: o + np.array([prof[i][0], prof[i][1] * (1 - .035 * (k % 2)) * math.cos(math.pi * k / n), prof[i][1] * (1 - .035 * (k % 2)) * math.sin(math.pi * k / n)])
    for i in range(0, 18, 2):
        rows = []
        for u in (0, .80):
            rows.append([pt(i, k) * (1 - u) + pt(i + 2 if i + 2 < 19 else 18, k) * u for k in range(2 * n)])
        out.add(grid(np.array(rows), wrap=True), 'cloth')
    for k in range(0, 2 * n, 2):
        q = [pt(i, k) for i in range(0, 19, 3)]
        w = np.cross(q[-1] - o, q[0] - o)
        w = w / (np.linalg.norm(w) + 1e-9) * .012
        out.add(grid(np.array([[v - w for v in q], [v + w for v in q]])), 'cloth')                      # tapes across the slots
        a, b = pt(18, k), o + [riser, 0, 0]
        w = np.cross(b - a, (0, 0, 1.0)) if abs((b - a)[2]) < 1 else np.cross(b - a, (0, 1.0, 0))
        w = w / np.linalg.norm(w) * .007
        out.add(MD(np.array([a - w, a + w, b + w * .5, b - w * .5]), [(0, 1, 2, 3)]), 'cloth')
    out.add(tube([o, o + [riser + .04, 0, 0]], .026, 6), 'cloth')
    return out, dict(o=o, ax=(0, 1, 0))


# ---------------------------------------------------------------------------------------------------------------------- fuselage
def aux_doors(hull):
    """Auxiliary air doors under the engine bays, open while the gear handle is down (T.O. 1F-4E-1)."""
    q = np.array([(9.86, .185), (10.42, .185), (10.42, .545), (9.86, .545)])                                 # ESTIMATE from F5, F14
    P, N = {}, {}
    pick = lambda c, n: n[2] < -.3 and c[2] < 1.7
    full = hull
    hull, pc = cut(full, q, pick)
    bay = tub(pc, lambda V: V + [0, 0, .20], 'dark')
    for s in np.linspace(9.95, 10.33, 5):
        bay.add(tube([(s, .19, 1.52), (s, .54, 1.52)], .008, 6), 'metal')
    d = shell(cut(full, shrink(q, .003), pick)[1], .016, 'well', move=lambda V: V + [0, 0, .016])
    for s in (9.95, 10.14, 10.33):
        d.add(tube([(s, .20, 1.462), (s, .53, 1.462)], .008, 6), 'well')
    d.add(cylinder((10.14, .30, 1.47), (10.14, .43, 1.60), .011, n=8), 'chrome')
    hull, _ = cut(hull, q * [1, -1], pick)
    P['ctl_aux_door_R'] = d
    N['ctl_aux_door_R'] = dict(o=(10.14, .5415, 1.452), ax=(1, 0, 0), open_angle=78 * D2R)                   # ESTIMATE
    hull.add(bay).add(bay.mirrored())
    return hull, P, N


PORT_Q = np.array([(8.46, -.175), (8.89, -.125), (8.89, .125), (8.46, .175)])
PORT_ANG = 21.0                            # front edge 0.16 m above the spine: ESTIMATE from a photograph (section 9)


def refuel_port(hull):
    """Boom receptacle: a box in the spine, hinged at its aft edge, whose front end rises into the wind."""
    pick = lambda c, n: n[2] > .5 and c[2] > 3.1
    full = hull
    hull, pc = cut(full, PORT_Q, pick)
    hull.add(tub(pc, lambda V: V - [0, 0, .24], 'dark'))
    d = shell(cut(full, shrink(PORT_Q, .003), pick)[1], .17, 'metal', move=lambda V: V - [.0, 0, .17])
    top = 3.322
    s = 8.4625
    d.add(box_poly_extrude([(-.125, top - .150), (.125, top - .150), (.125, top - .025), (-.125, top - .025)], s - .003, s - .001, axis='s'), 'dark')
    frame = [(s - .006, y, z) for y, z in ((-.128, top - .153), (.128, top - .153), (.128, top - .022), (-.128, top - .022), (-.128, top - .153))]
    d.add(tube(frame, .008, 6), 'chrome')
    d.add(revolve([(0, .058), (.004, .060), (.006, .040), (.003, .036)], (s - .003, 0, top - .088), axis=(-1, 0, 0), n=20, close0=False), 'metal')
    return hull, d, dict(o=(8.886, 0, top - .004), ax=(0, 1, 0), open_angle=PORT_ANG * D2R)


# ---------------------------------------------------------------------------------------------------------------------- engines
N_PETAL = 24
PETAL_D, PETAL_R, PETAL_L = -.62, .474, .625


def noz_axis(side):
    ax = np.array([math.cos(G.NOZ_TILT), 0, -math.sin(G.NOZ_TILT)])
    up = np.array([math.sin(G.NOZ_TILT), 0, math.cos(G.NOZ_TILT)])
    return np.array([G.NOZ_S1, side * G.NOZ_Y, G.NOZ_Z - .02]), ax, up


def petal(side, k):
    """One feather at clock position k (0 = 3 o'clock seen from behind): overlaps its neighbour, inner liner plate."""
    c, ax, up = noz_axis(side)
    rt = np.array([0, 1.0, 0])
    a0 = 2 * math.pi * k / N_PETAL
    hw = math.pi / N_PETAL

    def pt(x, u, r):
        a = a0 + u * hw
        return c + ax * (PETAL_D + x) + r * (math.sin(a) * up + math.cos(a) * rt)
    X = [(0, 1.16, 0), (.10, 1.17, .003), (.30, 1.17, .001), (.50, 1.16, -.006), (.60, 1.12, -.011), (PETAL_L, .78, -.014)]
    U = np.linspace(-1, 1, 5)
    outer = np.array([[pt(x, u * w, PETAL_R + dr + .0060 * u + (.004 if abs(u) < .6 else 0)) for u in U] for x, w, dr in X])
    inner = np.array([[pt(x, u * w, PETAL_R + dr - .016 + .003 * u) for u in U] for x, w, dr in X])
    out = MD(name='petal')
    ref = pt(.3, 0, PETAL_R - .008)
    out.add(G.outward(grid(outer), lambda m: c + ax * np.dot(m - c, ax)), 'nozzle')
    out.add(G.outward(grid(inner), lambda m: c + ax * np.dot(m - c, ax)).flipped(), 'nozzle_in')
    rim = lambda A: np.vstack([A[0], A[1:, -1], A[-1][-2::-1], A[-2:0:-1, 0]])
    ra, rb = rim(outer), rim(inner)
    out.add(G.outward(grid(np.array([ra, rb]), wrap=True), lambda m: ref), 'nozzle')
    o = pt(0, 0, PETAL_R)
    return out, dict(o=o, ax=np.cross(ax, math.sin(a0) * up + math.cos(a0) * rt))


def nozzle(side):
    """Fixed shroud, liner, primary nozzle ring, afterburner duct with its flame holders."""
    c, ax, up = noz_axis(side)
    a = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    ring = lambda d, r: c + ax * d + r * (np.sin(a)[:, None] * up + np.cos(a)[:, None] * [0, 1, 0])
    ref = lambda m: c + ax * np.dot(m - c, ax)
    out = MD(name='nozzle')
    out.add(G.outward(grid(np.array([ring(d, r) for d, r in ((-1.02, .458), (-.76, .476), (-.70, .489), (-.585, .490), (-.580, .484))]), wrap=True), ref), 'nozzle')
    out.add(G.outward(grid(np.array([ring(d, r) for d, r in ((-.580, .484), (-.60, .468), (-.64, .452))]), wrap=True), ref).flipped(), 'nozzle')
    out.add(G.outward(grid(np.array([ring(d, r) for d, r in ((-.64, .452), (-.52, .395), (-.42, .368), (-.415, .356), (-.50, .378), (-.66, .425), (-1.36, .420))]), wrap=True, cap1=True), ref).flipped(), 'nozzle_in')
    for r in (.13, .235, .34):                                   # V gutters
        q = [c + ax * -1.22 + r * (math.sin(t) * up + math.cos(t) * np.array([0, 1, 0])) for t in np.linspace(0, 2 * math.pi, 25)]
        out.add(tube(q, .017, 5), 'nozzle_in')
    for k in range(8):
        t = 2 * math.pi * k / 8 + .2
        d = math.sin(t) * up + math.cos(t) * np.array([0, 1, 0])
        out.add(tube([c + ax * -1.24 + d * .06, c + ax * -1.24 + d * .415], .012, 5), 'nozzle_in')
    out.add(revolve([(0, .15), (.10, .11), (.18, .05), (.20, .004)], c + ax * -1.35, axis=ax, n=20, close0=False), 'nozzle_in')
    for k in range(12):                                          # hinge brackets round the shroud
        t = 2 * math.pi * (k + .5) / 12
        d = math.sin(t) * up + math.cos(t) * np.array([0, 1, 0])
        out.add(tube([c + ax * -.80 + d * .478, c + ax * -.60 + d * .497], .011, 5), 'nozzle')
    return out


# ---------------------------------------------------------------------------------------------------------------------- canopies
HINGE = {'canopy': (5.425, 3.338), 'canopy_rear': (6.80, 3.398)}    # upper aft edge: solved from photo 48382661727 (both open)
CAN_ANG = 50.0


def canopies():
    P, N = {}, {}
    for n in ('windscreen', 'canopy', 'canopy_rear'):
        md = shell(G.canopy_frame(n, wf=0 if n == 'windscreen' else .055), .020, 'liner')
        if n == 'windscreen':                                    # two posts of the flat pane, compass on the bow
            for sg in (-1, 1):
                q = [G.canopy_point(s, sg * k, .004) for s, k in ((3.10, .20), (3.40, .33), (3.75, .28), (4.10, .20), (4.17, .17))]
                md.add(tube(q, .012, 7), 'frame')
        else:
            (b0, t0), (b1, t1) = G.SEG[n]
            for sg in (-1, 1):                                   # sill rail with hooks
                rail = [G.canopy_point(s, sg * .985, -.012) for s in np.linspace(b0 + .03, b1 - .03, 7)]
                md.add(tube(rail, .013, 7), 'liner')
                for s in np.linspace(b0 + .10, b1 - .12, 4):
                    p = G.canopy_point(s, sg * .99, -.010)
                    md.add(box(p - [0, 0, .012], (.05, .014, .030)), 'chrome')
            for k in ((-.42, 0, .42) if n == 'canopy' else (-.36, .36)):     # mirrors on the front bow
                p = G.canopy_point(t0 + .05 if k == 0 else (t0 + b0) / 2 + .02, k, -.045)
                md.add(box(p, (.012, .105, .040)), 'liner')
                md.add(box(p + [.0065, 0, 0], (.002, .095, .032)), 'chrome')
            h = HINGE[n]
            for sg in (-1, 1):
                md.add(tube([(h[0] - .03, sg * .10, h[1] - .035), (h[0] - .16, sg * .10, h[1] - .055)], .013, 6), 'liner')
        P[n] = md
        P[n + '_glass'] = G.canopy_piece(n, 12 if n == 'windscreen' else 9).set_mat('glass')
        if n != 'windscreen':
            N[n] = dict(o=(HINGE[n][0], 0, HINGE[n][1]), ax=(0, 1, 0), open_angle=CAN_ANG * D2R)
            N[n + '_glass'] = dict(parent=n)
    for n, k in (('mid', 4), ('aft', 2)):
        P['canopy_' + n] = shell(G.canopy_piece(n, k).set_mat('skin'), .022, 'liner')
    # side windows of the fixed frame between the canopies (photo 48382661727)
    for sg in (-1, 1):
        q = [G.canopy_point(s, sg * k, .003) for s, k in ((5.36, .88), (5.70, .88), (5.68, .62), (5.45, .62))]
        P['canopy_mid'].add(G.outward(MD(np.array(q), [(0, 1, 2, 3)]), lambda m: np.array([m[0], 0, 2.6])), 'black')
    return P, N


# ---------------------------------------------------------------------------------------------------------------------- lights
def side_y(s, z):
    h = G.fwd_half(s) if s < G.JOIN else G.uni_half(s)
    k = h[G.COL[3 if s < G.JOIN else 6]:G.COL[10] + 1][::-1]
    return float(np.interp(z, k[:, 1], k[:, 0]))


def strips():
    """Electroluminescent formation strips: nose, rear fuselage, fin, wing tips (own node, glows at night)."""
    out = MD(name='strips')
    r = MD()
    # three lamps in a row each, places from the rectified photograph of 77-0296
    for s0, s1, z, h in ((3.595, 4.470, 1.735, .021), (8.00, 8.93, 2.287, .027)):
        w = (s1 - s0) / 3
        for k in range(3):
            rows = [[(s, side_y(s, z + d) + .0025, z + d) for d in (-h, h)] for s in np.linspace(s0 + k * w + .004, s0 + (k + 1) * w - .004, 3)]
            r.add(G.outward(grid(np.array(rows)), lambda m: m * [1, .5, 1]))
    a, b = np.array([15.98, 3.765]), np.array([17.12, 4.455])
    d = (b - a) / np.linalg.norm(b - a)
    e = np.array([-d[1], d[0]]) * .032

    def fy(s, z):
        q = G.fin_loop(z, None, None, 30)[:31]
        return float(np.interp(s, q[:, 0], q[:, 1]))
    rows = [[(p[0], fy(*p) + .0025, p[1]) for p in (a + (b - a) * t - e, a + (b - a) * t + e)] for t in np.linspace(0, 1, 7)]
    fin = G.both(MD(name='strip_fin').add(G.outward(grid(np.array(rows)), lambda m: m * [1, 0, 1])).set_mat('strip'))
    rows = []
    for s in np.linspace(12.95, 13.45, 4):
        rows.append([(s, y, tip_z(s, y) + .0025) for y in (5.60, 5.65)])
    r.add(G.outward(grid(np.array(rows)), lambda m: m - [0, 0, 1]))
    return G.both(out.add(r).set_mat('strip')), fin


def tip_z(s, y):
    P = G.wing_loop(y, 0, 1, 26, True)[:27]
    return float(np.interp(s, P[:, 0], P[:, 2]))


L_NAV = np.array([12.52, 5.848, G.wing_tip_z(12.5)])


def lamps():
    """Lenses: position lights on the wing tips and the fin, red anti-collision light, three fuselage lights."""
    out = {'lens_red': MD(), 'lens_green': MD(), 'lens_white': MD()}
    dome = [(0, 1.0), (.35, .86), (.62, .52), (.74, .03)]
    for sg, n in ((1, 'lens_green'), (-1, 'lens_red')):
        md = revolve([(x * .040, r * .036) for x, r in dome], L_NAV * [1, sg, 1] + [.02, 0, 0], axis=(0, sg, 0), n=14, close0=False)
        md.verts = (md.verts - L_NAV * [1, sg, 1]) * [1.9, 1, .75] + L_NAV * [1, sg, 1]
        out[n].add(md)
        md = revolve([(x * .03, r * .018) for x, r in dome], (13.80, sg * 5.80, G.wing_tip_z(0) - .012), axis=(1, 0, 0), n=10, close0=False)
        out[n].add(md)
    p = np.array([G.fin_le(3.95) + .02, 0, 3.95])
    d = np.array([-.42, 0, .91]) * 0 + np.array([-.9, 0, .42])
    out['lens_red'].add(revolve([(-.03, .034)] + [(x * .05, r * .034) for x, r in dome], p, axis=d, n=16, close0=False))
    out['lens_white'].add(revolve([(x * .04, r * .022) for x, r in dome], (18.44, 0, 4.88), axis=(1, 0, 0), n=12, close0=False))
    for c, ax in (((7.22, 0, G.uni_half(7.22)[0, 1]), (0, 0, 1)), ((6.62, .92, 1.460), (0, 0, -1)), ((6.62, -.92, 1.460), (0, 0, -1))):
        out['lens_white'].add(revolve([(x * .025, r * .045) for x, r in dome], c, axis=ax, n=16, close0=False))
    return {k: v.set_mat(k) for k, v in out.items()}


def fin_fittings():
    """Forked ram-air probe on the leading edge, cooling intake at the root of the fin, dump mast; the probe on the nose."""
    out = MD(name='fin_fittings')
    for sg in (-1, 1):
        out.add(tube([(15.28, sg * .010, 4.105), (15.18, sg * .028, 4.12), (14.98, sg * .030, 4.12)], .010, 8), 'metal')
    out.add(tube([(15.36, 0, 4.09), (15.26, 0, 4.108)], .020, 8), 'metal')
    y = side_y(2.90, 1.96)                                       # angle-of-attack probe, right side only (77-0288, 73-1046)
    ax = np.array([-.22, .97, .06]) / np.linalg.norm([-.22, .97, .06])
    out.add(revolve([(-.006, .034), (.004, .034), (.006, .017), (.075, .0125), (.112, .0045), (.114, .001)], (2.90, y, 1.96), axis=ax, n=14, close0=False), 'metal')
    P = [(16.90, .035), (18.42, .045), (18.47, .060), (18.60, .115)]
    poly = [(s, w) for s, w in P] + [(s, -w) for s, w in P[::-1]]
    out.add(box_poly_extrude(poly, 3.112, 3.166, axis='z'), 'skin')
    out.add(MD(np.array([[13.02, -.062, 3.318], [13.02, .062, 3.318], [13.10, 0, 3.46]]), [(0, 2, 1)]), 'dark')
    return out


# ---------------------------------------------------------------------------------------------------------------------- assembly
def build(wing, hull):
    """wing: right wing with its well; hull: welded fuselage. -> parts, nodes, points"""
    P, N = wing_parts(wing)
    P['ctl_stabilator_R'], N['ctl_stabilator_R'] = stabilator()
    hull, p, n = aux_doors(hull)
    P.update(p), N.update(n)
    for k in [k for k in P if '_R' in k]:
        P[k.replace('_R', '_L')] = P[k].mirrored()
    for k in [k for k in N if '_R' in k]:
        N[k.replace('_R', '_L')] = mirror_node(N[k])
    hull, P['ctl_refuel_port'], N['ctl_refuel_port'] = refuel_port(hull)
    P['ctl_rudder'], N['ctl_rudder'] = rudder()
    P['ctl_hook'], N['ctl_hook'] = hook()
    P['chute_door'], N['chute_door'], w = tail_cone()
    P['chute'], N['chute'] = chute()
    assert hull.verts[:, 0].max() < 18.25, 'the fuselage ends where the parachute door begins: two caps in one place flicker'
    hull.add(w)
    P['fuselage'] = hull
    P['keel'] = keel()
    for t, side in (('1', -1), ('2', 1)):
        P['nozzle_fix_' + t] = nozzle(side)
        for k in range(N_PETAL):
            n = f'petal_{t}_{k:02d}'
            P[n], N[n] = petal(side, k)
    p, n = canopies()
    P.update(p), N.update(n)
    (P['strips'], P['strip_fin']), P['fin_fittings'] = strips(), fin_fittings()
    P.update(lamps())
    pt = {}
    for t, side in (('1', -1), ('2', 1)):
        c, ax, _ = noz_axis(side)
        pt['nozzle_' + t], pt['engine_' + t] = dict(o=c), dict(o=c - ax * 3.4)
        pt['smoke_' + 'LR'[side > 0]] = dict(o=c + ax * .3)
    for s, sg in (('L', -1), ('R', 1)):
        pt['light_nav_' + s] = dict(o=L_NAV * [1, sg, 1] + [0, sg * .03, 0])
        pt['light_strobe_bottom_' + s] = dict(o=(6.62, sg * .92, 1.42))
        pt['contact_main_' + s] = dict(o=(G.MAIN_S, sg * G.MAIN_Y, G.MAIN_CZ))
    pt['contact_nose'] = dict(o=(G.NOSE_S, 0, G.NOSE_CZ))
    pt['light_tail'] = dict(o=(18.50, 0, 4.88))
    pt['light_beacon'] = dict(o=(G.fin_le(3.95) - .05, 0, 3.97))
    pt['light_strobe_top'] = dict(o=(7.22, 0, 3.42))
    pt['light_landing'] = dict(o=(3.42, 0, .705), parent='gear_nose')
    pt['light_taxi'] = dict(o=(3.18, 0, .76), parent='gear_door_nose_fwd')
    return P, N, pt
