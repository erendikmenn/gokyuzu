"""Front cockpit of the F-4E 2020 as the pilot sees it: f4_cockpit.glb (build.py --cockpit). Places and sources: cockpit_layout.py,
faces: cockpit_art.py. Body frame; exported in the exterior's frame, so model.js only has to hang it beside the exterior.

One atlas: the artwork at the top, everything else below it. Its light (sky through the canopy, corners dark) is baked in Cycles
and multiplied in. Controls that move are objects of their own with the same material; crew from the shared kit.

Nodes: interior > ck_main, cockpit_stick, cockpit_throttle, cockpit_pedal_L/R, cockpit_gear, cockpit_chute, gauge_glass, hud_glass,
screen_hud, screen_mfd_L, screen_rwr, dials_main and dials_ped (planes of the live dials; `places` in their extras), crew parts."""
import hashlib
import json
import math
import os
import time

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

import aircrew
import bpyutil as U
import cockpit_layout as L
import geom as G
import util
from mesh import MD, box, box_poly_extrude, cylinder, grid, revolve, tube

A = os.path.join(util.REPO, 'assets', 'aircraft', 'f4')
ART = os.path.join(A, '_art', 'cockpit.png')
CACHE = os.path.join(A, '_bake')
TEX = os.path.join(A, 'tex', 'f4_cockpit.jpg')
LIGHT = 2048                                                      # size of the baked light
SAMPLES = 96

# colours of what has no artwork: sRGB
PAINT = {'grey': (114, 120, 125), 'case': (30, 32, 34), 'black': (22, 23, 24), 'hood': (26, 27, 27), 'metal': (142, 144, 144), 'steel': (96, 98, 99), 'white': (216, 214, 202),
         'red': (158, 26, 22), 'yellow': (206, 164, 34), 'amber': (196, 122, 34), 'green': (48, 128, 66), 'rubber': (28, 28, 28), 'wall': (84, 90, 95), 'floor': (58, 61, 63),
         'sill': (74, 81, 86), 'seat': (52, 55, 57), 'cushion': (62, 66, 50), 'strap': (124, 116, 90), 'stripes': (206, 164, 34), 'console': (52, 55, 58), 'cockpit': (84, 90, 95), 'dark': (30, 31, 33), 'glassdark': (12, 14, 14)}


# ---------------------------------------------------------------------------------------------------------------------- pieces
def on(plate, md, x=0.0, y=0.0, h=0.0):
    """Move a piece modelled in plate axes (x right, y up, h out) to its place on the plate."""
    V = np.array([L.PLATES[plate].at(x + a, y + b, h + c) for a, b, c in md.verts])
    return MD(V, md.faces, list(md.mat))


class Faces:
    """Everything that shows artwork: polygons with their place on a plate."""

    def __init__(self):
        self.md, self.uv = MD(), []
        self.rects, self.height = L.pack()

    def pixel(self, plate, x, y):
        X, Y, w, h, turned = self.rects[plate]
        p = L.PLATES[plate]
        u, v = x / p.w + .5, .5 - y / p.h
        return (X + v * w, Y + (1 - u) * h) if turned else (X + u * w, Y + v * h)

    def add(self, plate, poly, h=0.0, place=None):
        """poly: corners (x, y), counterclockwise as seen; place: other position of the same artwork (pedals)."""
        p = L.PLATES[plate]
        at = place or (lambda x, y: p.at(x, y, h))
        n = len(self.md.verts)
        self.md.add(MD(np.array([at(x, y) for x, y in poly]), [tuple(range(len(poly)))], ['art']))
        self.uv.append([self.pixel(plate, x, y) for x, y in poly])
        return n

    def sheet(self, plate):
        """The whole plate, in strips when it is bent."""
        p = L.PLATES[plate]
        for i in range(p.n):
            if plate.startswith('con'):
                a, b = -p.h / 2 + p.h * i / p.n, -p.h / 2 + p.h * (i + 1) / p.n
                self.add(plate, [(-p.w / 2, a), (p.w / 2, a), (p.w / 2, b), (-p.w / 2, b)])
            else:
                a, b = -p.w / 2 + p.w * i / p.n, -p.w / 2 + p.w * (i + 1) / p.n
                for c, d in (((-p.h / 2, 0), (0, p.h / 2)) if plate.startswith('wall') else ((-p.h / 2, p.h / 2),)):
                    self.add(plate, [(a, c), (b, c), (b, d), (a, d)])


def prism(poly, h0, h1, mat, k=1.0):
    """Sides of a raised key or block (its top carries artwork); k: size of the top."""
    P = np.array(poly, float)
    c = P.mean(0)
    n = len(P)
    V = [(*q, h0) for q in P] + [(*(c + (q - c) * k), h1) for q in P]
    return MD(np.array(V), [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], [mat] * n)


def rect(x, y, w, h):
    return [(x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2)]


def disc(x, y, r, n=12):
    return [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def turned(profile, n=12, mats=None, lid=True):
    """Body of revolution standing on the plate: profile of (h, r)."""
    md = revolve(profile, (0, 0, 0), axis=(0, 0, 1), n=n, up=(0, 1, 0), close0=False, close1=lid)
    if mats:
        k = []
        for m in mats:
            k += [m] * n
        md.mat = (k + [mats[-1]] * len(md.faces))[:len(md.faces)]
    return md


def toggle(sw=1):
    md = turned([(0, .0060), (.0026, .0060), (.0030, .0036)], 6, ['metal'])
    a = math.radians(24 * sw)
    d = np.array([0, math.sin(a), math.cos(a)])
    md.add(revolve([(.002, .0018), (.0125, .0024), (.0165, .0034), (.0185, .0018)], (0, 0, 0), axis=d, n=6, up=(1, 0, 0), close0=False), 'metal')
    return md


def knob(r=.0095, h=.013, mat='black'):
    a = np.arange(12) * 2 * math.pi / 12
    k = np.where(np.arange(12) % 2, .90, 1.0) * r
    rows = [np.column_stack([k * f * np.cos(a), k * f * np.sin(a), np.full(12, z)]) for z, f in ((0, 1), (h * .9, .93), (h, .78))]
    md = grid(np.array(rows), wrap=True, cap1=True).set_mat(mat)
    md.add(box((0, r * .45, h + .0004), (.0014, r * .8, .0010)), 'white')
    return md


def selector():
    md = turned([(0, .0150), (.004, .0145), (.005, .0135)], 14, ['black'])
    md.add(box_poly_extrude([(-.0145, .004), (.0145, .004), (.012, .016), (-.012, .016)], -.0036, .0036, axis='y').transformed(lambda p: np.column_stack([p[:, 1], p[:, 0], p[:, 2]])), 'black')
    md = fix(md)
    md.add(box((0, .010, .0163), (.0012, .008, .0008)), 'white')
    return md


def fix(md):
    """Outward faces for convex pieces that were turned about after they were made."""
    c = md.verts.mean(0)
    for i, f in enumerate(md.faces):
        q = md.verts[list(f)]
        n = sum((np.cross(q[k] - q[0], q[k + 1] - q[0]) for k in range(1, len(q) - 1)), np.zeros(3))
        if np.dot(n, q.mean(0) - [c[0], c[1], min(c[2], q[:, 2].mean())]) < -1e-12:
            md.faces[i] = f[::-1]
    return md


def guard(mat):
    prof = [(-.0125, .001), (-.0125, .008), (-.007, .0135), (.006, .0135), (.0125, .006), (.0125, .001)]      # y, h
    n = len(prof)
    V = [(-.0065, y, h) for y, h in prof] + [(.0065, y, h) for y, h in prof]
    md = MD(np.array(V), [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [((i + 1) % n, i, n + i, n + (i + 1) % n) for i in range(n)], [mat] * (n + 2))
    return fix(md)


def item(kind, label):
    if kind == 'toggle':
        return toggle(1 if sum(map(ord, label)) % 3 else -1)
    if kind == 'knob':
        return knob()
    if kind == 'rotary':
        return selector()
    if kind == 'guard':
        return guard('yellow' if label in ('', 'JETT') else 'red')
    if kind == 'lamp':
        return turned([(0, .0056), (.0030, .0056), (.0034, .0042), (.0056, .0030)], 10, ['case', 'case', 'amber' if label in ('OUT', 'LO', 'RI') else 'green'])
    if kind == 'button':
        return prism(rect(0, 0, .013, .013), 0, .005, 'case', .86).add(MD(np.array([(*q, .005) for q in rect(0, 0, .0112, .0112)]), [(0, 1, 2, 3)], ['steel']))
    if kind == 'cb':
        return turned([(0, .0040), (.006, .0036), (.0064, .0030)], 7, ['black'])
    if kind == 'valve':
        return turned([(0, .0265), (.006, .0255), (.008, .018), (.009, .0125), (.020, .0125), (.022, .009)], 18, ['steel', 'steel', 'steel', 'metal', 'metal'])
    if kind == 'gauge':
        return bezel(.021, .004)
    return None


def bezel(r, h=.0060, n=20):
    """Retaining ring round a face; the face itself (artwork or live) lies at its foot."""
    return turned([(0, r * 1.12), (h, r * 1.10), (h, r * 1.02), (.0010, r * .985)], n, ['case', 'black', 'black'], False)


# ---------------------------------------------------------------------------------------------------------------------- fixed parts
def instruments(F):
    out, glass = MD(), MD()
    for plate, D in L.DIALS.items():
        for k, (x, y, r) in list(D.items()) + ([('rwr', L.RWR)] if plate == 'main' else []):
            n = 28 if r > .05 else 20
            out.add(on(plate, bezel(r, .0075 if r > .05 else .0060, n), x, y))
            glass.add(on(plate, MD(np.array([(*q, .0046) for q in disc(0, 0, r * 1.01, n)]), [tuple(range(n))], ['glass']), x, y))
    for plate, x, y, r, *_ in L.GAUGES:
        out.add(on(plate, bezel(r, .004, 16), x, y))
    return out, glass


def panels(F):
    out = MD()
    F.add('main', L.OUTLINE)
    out.add(on('main', prism(L.OUTLINE, -.030, 0, 'grey')))
    for plate in ('sub_L', 'sub_R', 'ped', 'slot', 'ufc'):
        p = L.PLATES[plate]
        q = rect(0, 0, p.w, p.h)
        F.add(plate, q)
        out.add(on(plate, prism(q, {'ufc': -.055, 'slot': -.05, 'ped': -.10}.get(plate, -.03), 0, 'grey' if plate in ('sub_L', 'sub_R', 'ped') else 'case')))
    for plate, rows in (('main', L.MAIN), ('sub_L', L.SUB_L), ('ped', L.PED)):
        for k, x, y, s in rows:
            out.add(on(plate, item(k, s), x, y))
    # display bezel with its keys, screen set back in the frame
    p, h = L.PLATES['mfd'], L.MFD[2] / 2 + .002
    w, v = p.w / 2, p.h / 2
    for q in ([(-w, -v), (w, -v), (h, -h), (-h, -h)], [(w, -v), (w, v), (h, h), (h, -h)], [(w, v), (-w, v), (-h, h), (h, h)], [(-w, v), (-w, -v), (-h, -h), (-h, h)]):
        F.add('mfd', q)
    out.add(on('mfd', prism(rect(0, 0, p.w, p.h), -.040, 0, 'case')))
    out.add(on('mfd', MD(np.array([(*q, z) for z in (0, -.007) for q in rect(0, 0, 2 * h, 2 * h)]), [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)], ['black'] * 4)))
    for x, y in L.MFD_KEYS:
        q = rect(x, y, .0144, .0100)
        out.add(on('mfd', prism(q, 0, .0034, 'case')))
        F.add('mfd', q, .0034)
    for x, y in ((-.069, .081), (.069, .081), (-.069, -.081), (.069, -.081)):
        out.add(on('mfd', knob(.0058, .009), x, y))
    # control panel below the head-up display: white keys
    for x, y in L.UFC_ROUND:
        q = disc(x, y, .0082, 12)
        out.add(on('ufc', prism(q, 0, .0045, 'white')))
        F.add('ufc', q, .0045)
    for x, y in L.UFC_KEYS:
        q = rect(x, y, .0204, .0140)
        out.add(on('ufc', prism(q, 0, .0045, 'white')))
        F.add('ufc', q, .0045)
    for x in (-.060, -.030, .0, .030, .060):
        out.add(on('ufc', knob(.0040, .008), x, -.0455))
    for i, row in enumerate(L.WARN):                               # warning lights stand out a little
        for j, _ in enumerate(row):
            q = rect(*L.warn_xy(i, j), .0336, .0120)
            out.add(on('sub_R', prism(q, 0, .0022, 'black')))
            F.add('sub_R', q, .0022)
    for y in (.1735,):
        for x, w in ((.137, .044), *((.2079 + i * .0198, .0178) for i in range(4))):
            q = rect(x, y, w, .015)
            out.add(on('main', prism(q, 0, .003, 'black')))
            F.add('main', q, .003)
    for _, x in L.LAMPS:
        out.add(on('main', prism(rect(x, -.004, .022, .014), 0, .003, 'case')).add(on('main', MD(np.array([(*q, .003) for q in rect(x, -.004, .022, .014)]), [(0, 1, 2, 3)], ['green' if x < -.29 else 'amber']))))
    # handles: canopy jettison (yellow), emergency brake (striped), hook (red and white)
    a = np.array([4.005, -.352, 2.560])
    out.add(cylinder(a, a + [.055, .004, -.006], .0045, n=8), 'steel').add(box(a + [.062, .004, -.007], (.014, .052, .024)), 'yellow')
    a = L.PLATES['sub_L'].at(.057, -.050, 0)
    b = L.PLATES['sub_L'].at(.057, -.050, .055)
    out.add(cylinder(a, b, .005, n=8), 'steel')
    d = (L.PLATES['sub_L'].at(.057, -.02, .055) - L.PLATES['sub_L'].at(.057, -.08, .055)) / 5
    q = L.PLATES['sub_L'].at(.057, -.08, .055)
    for i in range(5):
        out.add(cylinder(q + d * i, q + d * (i + 1), .0085, n=8), 'yellow' if i % 2 == 0 else 'black')
    a = np.array([4.010, .345, 2.545])
    out.add(cylinder(a, a + [.075, -.006, -.010], .0050, n=8), 'steel').add(box(a + [.085, -.007, -.012], (.026, .016, .044)), 'red').add(box(a + [.0985, -.007, -.012], (.002, .0165, .015)), 'white')
    # behind the panels: closing sheets to the walls and to the floor
    for sg in (-1, 1):
        q = [(3.990, sg * .30, 2.72), (3.990, sg * .47, 2.66), (4.020, sg * .47, 2.24), (4.020, sg * .30, 2.24)]
        out.add(MD(np.array(q), [(0, 1, 2, 3) if sg < 0 else (3, 2, 1, 0)], ['wall']))
    return out


def hood():
    """Glare shield, flocked black, from under the windscreen to the panel."""
    rows = []
    for s, z, w in ((3.36, 2.640, .20), (3.55, 2.705, .285), (3.78, 2.765, .330), (3.930, 2.792, .338), (3.956, 2.788, .338), (3.962, 2.776, .336)):
        t = np.linspace(-1, 1, 17)
        r = [[s, w * k, z - .012 * abs(k) ** 2 - .075 * abs(k) ** 7] for k in t]
        ry, rz = G.rim(s)                                         # skirts down to the sills
        rows.append([[s, -max(ry - .022, w + .004), min(rz + .009, r[0][2])]] + r + [[s, max(ry - .022, w + .004), min(rz + .009, r[0][2])]])
    top = np.array(rows)
    out = grid(top)
    n = np.cross(top[2, 9] - top[2, 8], top[3, 8] - top[2, 8])
    if n[2] < 0:
        out.flipped()
    low = top[-1] - [.006, 0, .016]
    lip = grid(np.array([top[-1], low, low - [.10, 0, 0]]))
    q = lip.verts[list(lip.faces[0])]
    if np.cross(q[1] - q[0], q[2] - q[0])[0] < 0:
        lip.flipped()
    return out.add(lip).set_mat('hood')


def hud():
    """Projector, two cheek plates and the slanted combining glass. -> body, glass, screen corners (left/right, low/high)"""
    (s0, z0), (s1, z1), w = L.HUD['low'], L.HUD['high'], L.HUD['half']
    out = MD()
    out.add(box((3.880, 0, 2.764), (.235, .150, .050)), 'case')
    out.add(cylinder((3.930, 0, 2.788), (3.930, 0, 2.796), .062, n=24), 'black').add(cylinder((3.930, 0, 2.7961), (3.930, 0, 2.7966), .052, n=24), 'glassdark')
    d = L.unit([s1 - s0, 0, z1 - z0])
    n = np.array([d[2], 0, -d[0]])                                # aft and down
    for sg in (-1, 1):
        y = sg * (w + .003)
        q = [np.array([s0, z0]) + np.array([-.012, -.012]), np.array([3.955, 2.780]), np.array([s0 + .118, z0 + .052]), np.array([s1 + .012, z1 - .022]), np.array([s1 + .004, z1 + .003]), np.array([s1 - .012, z1 - .004])]
        out.add(box_poly_extrude(q, y - .0025, y + .0025, axis='y'), 'case')
        out.add(cylinder((3.900, y - sg * .004, 2.806), (3.900, y + sg * .010, 2.806), .010, n=10), 'steel')
        # angle of attack lights beside the glass
        c = np.array([3.965, sg * .122, 2.835])
        out.add(box(c, (.030, .024, .064)), 'case').add(cylinder(c + [0, 0, -.05], c, .006, n=6), 'steel')
        for k, m in ((.019, 'red'), (0, 'green'), (-.019, 'amber')):
            out.add(box(c + [.0155, 0, k], (.0015, .015, .012)), m)
    lo, hi = np.array([s0, 0, z0]), np.array([s1, 0, z1])
    corner = lambda y, t, e: lo + (hi - lo) * t + [0, y, 0] + n * e
    glass = MD(np.array([corner(-w, 0, 0), corner(w, 0, 0), corner(w, 1, 0), corner(-w, 1, 0)]), [(0, 1, 2, 3)], ['glass'])
    for e in (-.0012, .0012):                                     # the ground edge of the glass
        out.add(tube([corner(-w, 1, e), corner(w, 1, e)], .0011, 5), 'steel')
    return out, glass, [corner(a, t, .0010) for a, t in ((-w, 0), (w, 0), (w, 1), (-w, 1))]


def shell_(F):
    """Side walls, consoles, floor, bulkheads."""
    out = MD()
    for n in ('con_L', 'con_R', 'wall_L', 'wall_R', 'sill_L', 'sill_R', 'arch', 'box', 'pad'):
        F.sheet(n)
    S = np.linspace(3.55, 5.30, 11)
    for sg in (-1, 1):
        rows = []
        for s in S:
            ry, rz = G.rim(s)
            t = L.deck(s)
            rows.append([(s, sg * (ry + .004), rz + .010), (s, sg * (ry - .0045), rz + .006), (s, sg * (ry - .0045), rz - .001), (s, sg * (ry - .050), rz + .004), (s, sg * (ry - .050), rz - .012), (s, sg * (ry - .010), rz - .034),
                         (s, sg * (ry + .056), rz - .15), (s, sg * (ry + .076), t - .002), (s, sg * .262, t - .002), (s, sg * .262, L.FLOOR)])
        m = grid(np.array(rows))
        k = len(rows[0]) - 1
        m.mat = [('sill', 'sill', 'sill', 'sill', 'sill', 'wall', 'wall', 'console', 'wall')[i % k] for i in range(len(m.faces))]
        q = m.verts[list(m.faces[k - 1])]                         # the inner face must look inwards
        if np.cross(q[1] - q[0], q[2] - q[0])[1] * sg > 0:
            m.flipped()
        out.add(m)
        out.add(box((sum(L.CON_S) / 2, sg * .350, L.deck(4.55) - .20), (.89, .004, .004)), 'wall')
    f = L.FLOOR
    out.add(MD(np.array([(3.50, -.27, f), (5.32, -.27, f), (5.32, .27, f), (3.50, .27, f)]), [(0, 1, 2, 3)], ['floor']))
    for sg in (-1, 1):                                            # heel plates
        out.add(box((4.02, sg * .132, f + .006), (.30, .150, .012)), 'steel')
        for i in range(6):
            out.add(box((3.91 + i * .045, sg * .132, f + .0135), (.010, .130, .003)), 'case')
    out.add(MD(np.array([(3.55, -.50, 1.98), (3.55, .50, 1.98), (3.55, .30, 2.61), (3.55, -.30, 2.61)]), [(0, 1, 2, 3)], ['case']))
    b = [(5.30, -.50, 1.98), (5.30, -.50, 2.70), (5.30, -.395, 2.90), (5.30, .395, 2.90), (5.30, .50, 2.70), (5.30, .50, 1.98)]
    out.add(MD(np.array(b), [tuple(range(6))[::-1]], ['wall']))
    q = out.verts[list(out.faces[-1])]
    if sum(np.cross(q[k] - q[0], q[k + 1] - q[0])[0] for k in range(1, 5)) > 0:
        out.faces[-1] = out.faces[-1][::-1]
    # pipes and boxes behind the seat, hoses along the left wall, map light on the right sill
    for y, r in ((-.17, .020), (-.06, .014), (.10, .022), (.20, .013)):
        out.add(tube([(5.27, y, 2.10), (5.27, y * 1.05, 2.70), (5.285, y, 2.86)], r, 8), 'metal')
    out.add(tube([(4.92, -.30, 2.51), (4.88, -.27, 2.56), (4.80, -.235, 2.52), (4.74, -.20, 2.44)], .015, 8), 'rubber')
    out.add(tube([(4.95, -.40, 2.52), (4.98, -.42, 2.62), (5.10, -.41, 2.70), (5.24, -.36, 2.72)], .011, 7), 'rubber')
    c = np.array([4.70, .385, G.rim(4.70)[1] + .004])
    out.add(cylinder(c + [0, .01, 0], c + [-.01, -.018, .022], .009, n=8), 'steel').add(cylinder(c + [.012, -.030, .024], c + [-.040, -.016, .030], .0125, n=12), 'black').add(cylinder(c + [-.040, -.016, .030], c + [-.0415, -.0156, .0302], .010, n=12), 'white')
    for sg in (-1, 1):                                            # canopy hooks on the sill
        for s in (4.42, 4.72, 5.02):
            ry, rz = G.rim(s)
            out.add(box((s, sg * (ry - .010), rz + .018), (.045, .012, .024)), 'steel')
    # compass on the windscreen arch
    c = np.array([4.150, .236, 2.940])
    out.add(cylinder(c, c + [.044, -.004, 0], .022, n=16), 'case').add(cylinder(c + [.044, -.004, 0], c + [.0455, -.004, 0], .0175, n=16), 'glassdark').add(tube([c + [.02, 0, .02], c + [.018, .014, .040]], .006, 6), 'case')
    for i in range(5):
        out.add(box(c + [.0460, -.016 + i * .006, .002 + (i % 2) * .002], (.0006, .0010, .007)), 'white')
    return out


def seat():
    out = aircrew.seat(L.EYE)
    run = 0
    for i, m in enumerate(out.mat):                               # the pull handles are banded, ring by ring
        run = run + 1 if m == 'stripes' else 0
        if m == 'stripes' and (run - 1) // 6 % 2:
            out.mat[i] = 'black'
    return out


def controls_fixed():
    """What stays of the controls: throttle quadrant, stick boot, pedal tubes."""
    out = MD()
    x0, x1, y0, y1 = L.QUADRANT
    con = L.PLATES['con_L']
    for x in (x0 + .010, .000, .016, x1 - .010):                  # ribs with the two slots between them
        prof = [(y0 + .008, .0), (y1 - .008, .0), (y1 - .030, .018), ((y0 + y1) / 2, .030), (y0 + .030, .018)]
        w = .0065
        V = np.array([con.at(x + e * w, y, h) for e in (-1, 1) for y, h in prof])
        m = len(prof)
        out.add(G.outward(MD(V, [tuple(range(m)), tuple(range(m, 2 * m))[::-1]] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]), lambda q: V.mean(0)), 'case')
    s, _, z = L.STICK['foot']
    out.add(revolve([(-.02, .085), (.010, .080), (.022, .058), (.030, .062), (.040, .046), (.048, .050), (.058, .034), (.068, .038), (.080, .020), (.090, .018)], (s, 0, z - .015), axis=(0, 0, 1), n=20), 'rubber')
    for sg in (-1, 1):
        out.add(tube([(3.64, sg * L.PEDAL['y'], 2.30), (3.70, sg * L.PEDAL['y'], 2.22), (3.74, sg * L.PEDAL['y'], 2.13)], .012, 8), 'steel')
    return out


# ---------------------------------------------------------------------------------------------------------------------- moving parts
def moving(F):
    """name -> mesh, hinge, axis (of +x), all at rest"""
    P = {}
    foot, g = np.array(L.STICK['foot']), np.array(L.STICK['grip'])
    m = MD()
    m.add(tube([foot + [0, 0, .05], foot + [-.004, 0, .17], g + [.012, 0, -.110], g + [.004, 0, -.068]], .0115, 10), 'steel')
    m.add(revolve([(-.072, .017), (-.066, .026), (-.055, .024), (-.040, .0215), (.0, .0225), (.030, .0215), (.050, .025), (.070, .027), (.088, .026), (.096, .018)], g, axis=(-.10, 0, .995), n=16), 'black')
    top = g + [-.010, 0, .090]
    m.add(revolve([(0, .009), (.006, .0065), (.012, .0085), (.016, .006)], top + [.004, 0, .004], axis=(0, 0, 1), n=8), 'case')
    m.add(cylinder(top + [.012, -.014, -.008], top + [.022, -.015, -.006], .0062, n=10), 'red')
    m.add(cylinder(top + [.013, .013, -.016], top + [.022, .014, -.015], .0055, n=10), 'steel')
    m.add(box(g + [-.030, 0, .050], (.012, .010, .030)), 'steel')                                                     # trigger
    P['cockpit_stick'] = (m, foot, (0, 1, 0))
    h, g = np.array(L.THROTTLE['hinge']), np.array(L.THROTTLE['grip'])
    m = MD()
    for y in (-.0165, .0165):
        m.add(box_poly_extrude([(h[0] - .012, 2.36), (h[0] + .012, 2.36), (g[0] + .012, g[2] - .020), (g[0] - .014, g[2] - .020)], g[1] + y - .003, g[1] + y + .003, axis='y'), 'metal')
        q = g + [0, y, 0]
        rows = []
        for y1, k in ((-.0155, .86), (-.0125, 1), (.0125, 1), (.0155, .86)):
            rows.append([q + [.044 * k * math.copysign(abs(math.cos(a)) ** .6, math.cos(a)), y1, .029 * k * math.copysign(abs(math.sin(a)) ** .75, math.sin(a))] for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)])
        m.add(G.outward(grid(np.array(rows), wrap=True, cap0=True, cap1=True), lambda p, q=q: q), 'black')
    m.add(cylinder(g + [.012, .032, .006], g + [.012, .038, .006], .008, n=8), 'steel')
    P['cockpit_throttle'] = (m, h, (0, 1, 0))
    for sg, t in ((-1, 'L'), (1, 'R')):
        c = np.array([L.PEDAL['s'], sg * L.PEDAL['y'], L.PEDAL['z']])
        ref = L.tilted('p', c, .130, .095, 20)
        m = on_ref(ref, prism(rect(0, 0, .130, .095), -.012, 0, 'steel'))
        m.add(box(c + [-.030, 0, .015], (.030, .020, .020)), 'steel')
        P['cockpit_pedal_' + t] = (m, c, (0, 1, 0), ref)
    h, k = np.array(L.GEAR['hinge']), np.array(L.GEAR['knob'])
    m = cylinder(h, k, .0055, n=8).set_mat('steel')
    m.add(G.outward(revolve([(-.013, .010), (-.011, .019), (0, .022), (.011, .019), (.013, .010)], k + [.012, 0, 0], axis=(0, 1, 0), n=16), lambda p: k + [.012, 0, 0]), 'red')
    P['cockpit_gear'] = (m, h, (0, 1, 0))
    h, e = np.array(L.CHUTE['hinge']), np.array(L.CHUTE['end'])
    m = box_poly_extrude([(h[0], h[2] - .008), (e[0], e[2] - .010), (e[0], e[2] + .010), (h[0], h[2] + .008)], h[1] + .002, h[1] + .010, axis='y').set_mat('steel')
    m.add(cylinder(e + [-.085, .010, -.017], e + [.004, .012, .001], .0105, n=10), 'red')
    P['cockpit_chute'] = (m, h, (0, 1, 0))
    return P


def on_ref(plate, md):
    return MD(np.array([plate.at(*v) for v in md.verts]), md.faces, list(md.mat))


# ---------------------------------------------------------------------------------------------------------------------- Blender
def lin(c):
    v = np.asarray(c, float) / 255
    return tuple(np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4))


def materials():
    M = {}
    for n, c in PAINT.items():
        M[n] = U.principled('ck_' + n, lin(c), .6)
    m = M['art'] = U.principled('ck_art', (.2, .2, .2), .6)
    nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images['f4_ck_art']
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'UVMap'
    nt.links.new(uv.outputs[0], t.inputs[0])
    nt.links.new(t.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
    return M


def art_image(height):
    """The artwork at the top of a square image, as numpy (rows from the bottom, like Blender's pixels)."""
    im = bpy.data.images.load(ART)
    assert tuple(im.size) == (L.ATLAS, height), 'cockpit_art.py is older than the layout: run it again'
    v = np.empty(L.ATLAS * height * 4, np.float32)
    im.pixels.foreach_get(v)
    bpy.data.images.remove(im)
    full = np.zeros((L.ATLAS, L.ATLAS, 4), np.float32)
    full[L.ATLAS - height:] = v.reshape(height, L.ATLAS, 4)
    full[..., 3] = 1
    img = bpy.data.images.new('f4_ck_art', L.ATLAS, L.ATLAS)
    img.pixels.foreach_set(full.ravel())
    img.update()
    return full


def unwrap(ob, F):
    """Artwork keeps its pixels; the rest is unfolded into the space below."""
    me = ob.data
    lay = me.uv_layers.new(name='UVMap')
    me.uv_layers.active = lay
    art = [i for i, s in enumerate(me.materials) if s.name == 'ck_art'][0]
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode='EDIT')
    bm = bmesh.from_edit_mesh(me)
    for f in bm.faces:
        f.select = f.material_index != art
    bmesh.update_edit_mesh(me)
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.0016, area_weight=.2)
    bpy.ops.object.mode_set(mode='OBJECT')
    n = len(me.loops)
    uv = np.empty(n * 2, np.float32)
    lay = me.uv_layers['UVMap']
    lay.data.foreach_get('uv', uv)
    uv = uv.reshape(n, 2)
    slot = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('material_index', slot)
    start = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('loop_start', start)
    total = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('loop_total', total)
    free = 1 - (F.height + 8) / L.ATLAS
    mask = np.repeat(slot == art, total)
    uv[~mask] = uv[~mask] * [.996, free - .004] + .002
    k = 0
    for i in np.flatnonzero(slot == art):
        q = F.uv[k]
        assert len(q) == total[i], 'art faces out of step'
        for j, (x, y) in enumerate(q):
            uv[start[i] + j] = (x / L.ATLAS, 1 - y / L.ATLAS)
        k += 1
    assert k == len(F.uv)
    lay.data.foreach_set('uv', uv.astype(np.float32).ravel())
    return free


def signature(obs):
    h = hashlib.sha256(f'{LIGHT} {SAMPLES} 3 {sorted(PAINT.items())}'.encode())
    for o in obs:
        for data, attr, w in ((o.data.vertices, 'co', 3), (o.data.uv_layers['UVMap'].data, 'uv', 2)):
            v = np.empty(len(data) * w, np.float32)
            data.foreach_get(attr, v)
            h.update(np.round(v, 4).tobytes())
    return h.hexdigest()


def bake(ob, full, free):
    """Colour x light -> tex/f4_cockpit.jpg. The light is kept: a change of the artwork alone does not bake again."""
    os.makedirs(CACHE, exist_ok=True)
    path, sig = os.path.join(CACHE, 'cockpit.npz'), signature([ob])
    old = np.load(path) if os.path.exists(path) else None
    if old is not None and str(old['sig']) == sig:
        light, flat = old['light'].astype(np.float32), old['flat'].astype(np.float32)
    else:
        t0 = time.time()
        sc = util.setup_cycles(samples=SAMPLES, width=64, height=64)
        sc.cycles.use_denoising = False
        sc.cycles.diffuse_bounces = 4
        w = bpy.data.worlds.new('ck_sky')
        w.use_nodes = True
        w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
        sc.world = w
        others = [o for o in sc.objects if o.type == 'MESH' and o is not ob and not o.hide_render]
        for o in others:
            o.hide_render = True
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        got = []
        for name, size, kw in (('ck_flat', L.ATLAS, dict(type='DIFFUSE', pass_filter={'COLOR'})), ('ck_light', LIGHT, dict(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}))):
            im = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
            im.generated_color = (0, 0, 0, 0)
            for m in ob.data.materials:
                nt = m.node_tree
                n = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage')
                n.name, n.image = 'bake', im
                nt.nodes.active = n
            sc.cycles.samples = 2 if name == 'ck_flat' else SAMPLES
            bpy.ops.object.bake(uv_layer='UVMap', margin=5, use_clear=True, **kw)
            v = np.empty(size * size * 4, np.float32)
            im.pixels.foreach_get(v)
            got.append(v.reshape(size, size, 4))
        for m in ob.data.materials:
            m.node_tree.nodes.remove(m.node_tree.nodes['bake'])
        for o in others:
            o.hide_render = False
        flat = got[0][..., :3]
        a = (got[1][..., 3] > .5).astype(np.float32)
        light = blur(got[1][..., :3].mean(-1) * a, 1) / np.maximum(blur(a, 1), 1e-3) * (blur(a, 1) > 0)
        np.savez_compressed(path, sig=sig, light=light.astype(np.float16), flat=flat.astype(np.float16))
        print(f'[f4] cockpit baked in {time.time() - t0:.0f} s', flush=True)
    ref = float(np.percentile(light[light > .001], 95))
    f = np.clip(.32 + .82 * np.power(np.clip(light / ref, 0, 3), .72), .32, 1.12)
    f = f.repeat(L.ATLAS // LIGHT, 0).repeat(L.ATLAS // LIGHT, 1)
    f = blur(f, 1)
    top = L.ATLAS - round((1 - free) * L.ATLAS) + 4
    col = flat.copy()
    s = full[top:, :, :3]
    col[top:] = np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
    out = np.clip(col * f[..., None], 0, 1)
    out = np.where(out <= .0031308, out * 12.92, 1.055 * np.power(out, 1 / 2.4) - .055)
    im = bpy.data.images.new('f4_cockpit', L.ATLAS, L.ATLAS)
    im.pixels.foreach_set(np.concatenate([out, np.ones_like(out[..., :1])], -1).astype(np.float32).ravel())
    im.filepath_raw, im.file_format = TEX, 'JPEG'
    bpy.context.scene.render.image_settings.quality = 93
    im.save()
    print('[f4] cockpit atlas', os.path.getsize(TEX), 'B')


def blur(a, r):
    k = 2 * r + 1
    for ax in (0, 1):
        p = [(0, 0)] * a.ndim
        p[ax] = (r + 1, r)
        c = np.cumsum(np.pad(a, p, mode='edge'), axis=ax, dtype=np.float64)
        n = a.shape[ax]
        a = ((np.take(c, range(k, n + k), ax) - np.take(c, range(0, n), ax)) / k).astype(np.float32)
    return a


def final_material():
    m = bpy.data.materials.new('ck_baked')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = .62
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(TEX, check_existing=False)
    m.node_tree.links.new(t.outputs[0], b.inputs['Base Color'])
    return m


def quad(name, corners, mat):
    """Screen: corners lower left, lower right, upper right, upper left as the pilot sees them. v runs down: the exporter turns it
    over, and the game's canvas textures have their top at v = 1."""
    o = U.mesh_object(MD(np.array(corners), [(0, 1, 2, 3)], ['s']), name, {'s': mat}, smooth=False, merge=0)
    uv = o.data.uv_layers.new(name='UVMap')
    for i, q in enumerate(((0, 1), (1, 1), (1, 0), (0, 0))):
        uv.data[i].uv = q
    return o


def hud_screen(corners, mat, rows=16, cols=8):
    """The symbols' surface on the slanted glass: its texture is laid out in degrees at the pilot's eye, so that a degree of
    the picture is a degree of the world behind it."""
    a, b, c, d = (np.array(q, float) for q in corners)
    P = np.array([[a + (b - a) * u + (d - a) * v + (a - b + c - d) * u * v for u in np.linspace(0, 1, cols + 1)] for v in np.linspace(0, 1, rows + 1)])
    k = lambda i, j: i * (cols + 1) + j
    o = U.mesh_object(MD(P.reshape(-1, 3), [(k(i, j), k(i, j + 1), k(i + 1, j + 1), k(i + 1, j)) for i in range(rows) for j in range(cols)], ['s'] * (rows * cols)), 'screen_hud', {'s': mat}, smooth=False, merge=0)
    q = G.to_bl(P.reshape(-1, 3)) - G.to_bl(L.EYE[None])          # the game's axes: x right, y ahead, z up
    V = L.HUD_VIEW
    u = .5 + np.degrees(np.arctan2(q[:, 0], q[:, 1])) / V['width']
    v = (V['top'] - np.degrees(np.arctan2(q[:, 2], q[:, 1]))) / V['height']                # (runs down, see quad)
    uv = o.data.uv_layers.new(name='UVMap')
    for l in o.data.loops:
        uv.data[l.index].uv = (u[l.vertex_index], v[l.vertex_index])
    return o


def people(root, ob):
    """Hands on stick and throttles, legs on the pedals."""
    from crew_kit import Crew
    B = lambda p: Vector(G.to_bl([p])[0])
    crew = Crew('flight')
    g = np.array(L.STICK['grip'])
    elbow, shoulder = B((4.590, .200, 2.475)), B((4.745, .190, 2.740))
    w = crew.hand(ob['cockpit_stick'], 'R', 'stick', at=B(g + [0, 0, .004]), turn=(0, 0, .65), elbow=elbow)
    crew.sleeve(root, 'R', w, elbow)
    crew.upper_arm(root, 'R', elbow, shoulder)
    elbow, shoulder = B((4.665, -.335, 2.500)), B((4.745, -.190, 2.740))
    w = crew.hand(ob['cockpit_throttle'], 'L', 'throttle', at=B(L.THROTTLE['grip']), elbow=elbow)
    crew.sleeve(root, 'L', w, elbow)
    crew.upper_arm(root, 'L', elbow, shoulder)
    for sg, t in ((-1, 'L'), (1, 'R')):
        knee = B((4.215, sg * .170, 2.325))
        crew.thigh(root, t, B((4.660, sg * .095, 2.190)), knee)
        ank = crew.boot(ob['cockpit_pedal_' + t], t, at=B((L.PEDAL['s'] + .012, sg * L.PEDAL['y'], L.PEDAL['z'])), turn=(math.radians(38), 0, 0), tag='foot_' + t)
        crew.shin(root, t, knee, ank, tag='foot_' + t)


def build(path):
    util.reset_scene()
    F = Faces()
    full = art_image(F.height)
    M = materials()
    md = MD()
    dials, covers = instruments(F)
    body, glass, corners = hud()
    for part in (dials, panels(F), hood(), body, shell_(F), controls_fixed(), seat()):
        md.add(part)
    for plate, mods in L.CONSOLES.items():
        for _, _, _, _, _, items in mods:
            for k, x, y, s in items:
                piece = item(k, s)
                if piece is not None:
                    md.add(on(plate, piece, x, y))
    P = moving(F)
    ped = L.PLATES['pedal']
    split = {}
    for n, (m, *_rest) in P.items():
        split[n] = [len(md.faces), len(md.faces) + len(m.faces)]
        md.add(m)
    own = {}                                                      # artwork that belongs to a moving part
    for t in ('L', 'R'):
        k = len(F.uv)
        ref = P['cockpit_pedal_' + t][3]
        F.add('pedal', rect(0, 0, ped.w, ped.h), 0, lambda x, y, ref=ref: ref.at(x, y, .0004))
        own['cockpit_pedal_' + t] = k
    n0 = len(md.faces)
    md.add(F.md)
    part = np.zeros(len(md.faces), np.int32)
    names = list(P)
    for i, n in enumerate(names):
        part[split[n][0]:split[n][1]] = i + 1
        if n in own:
            part[n0 + own[n]] = i + 1
    ob = U.mesh_object(md, 'ck_main', M, auto_angle=38, merge=0)
    assert len(ob.data.polygons) == len(md.faces), 'faces lost'
    a = ob.data.attributes.new('part', 'INT', 'FACE')
    a.data.foreach_set('value', part)
    free = unwrap(ob, F)
    bake(ob, full, free)
    fin = final_material()
    ob.data.materials.clear()
    ob.data.materials.append(fin)
    ob.data.polygons.foreach_set('material_index', np.zeros(len(ob.data.polygons), np.int32))
    root = U.empty('interior', (0, 0, 0), size=.3)
    out = {}
    for i, n in enumerate(['ck_main'] + names):
        o = bpy.data.objects.new('_' + n, ob.data.copy())
        U.link(o)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        key = bm.faces.layers.int['part']
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[key] != i], context='FACES')
        bm.to_mesh(o.data)
        bm.free()
        o.data.attributes.remove(o.data.attributes['part'])
        out[n] = o
    bpy.data.objects.remove(ob)
    for n, o in out.items():
        o.name = o.data.name = n
        if n in P:
            U.set_origin_basis(o, G.to_bl([P[n][1]])[0], G.vec_bl(P[n][2]))
        U.parent_keep(o, root)
    cover = U.mesh_object(covers, 'gauge_glass', {'glass': U.principled('gauge_glass', (.16, .20, .22), .06, 0, alpha=.07)}, merge=0)
    comb = U.mesh_object(glass, 'hud_glass', {'glass': U.principled('hud_glass', (.20, .34, .30), .06, 0, alpha=.10)}, merge=0)
    dark = U.principled('screen', (.004, .006, .005), .3)
    x, y, a = L.MFD
    S = {'screen_mfd_L': [L.PLATES['mfd'].at(*q, -.006) for q in rect(x, y, a, a)],
         'screen_rwr': [L.PLATES['main'].at(*q, .0016) for q in rect(L.RWR[0], L.RWR[1], 2 * L.RWR[2], 2 * L.RWR[2])]}
    for o in [cover, comb, hud_screen(corners, dark)] + [quad(n, c, dark) for n, c in S.items()]:
        U.parent_keep(o, root)
    for plate, D in L.DIALS.items():                              # planes of the live dials: x right, y up, z to the pilot
        p = L.PLATES[plate]
        e = U.empty('dials_' + plate, size=.05)
        X, Y, Z = (Vector(G.vec_bl(v)) for v in (p.r, p.u, p.nrm))
        R = Matrix((X, -Z, Y)).transposed().to_4x4()               # the exporter makes Blender's local z the y, and -y the z
        e.matrix_world = Matrix.Translation(Vector(G.to_bl([p.at(0, 0, .0018)])[0])) @ R
        e['places'] = json.dumps({k: [round(float(q), 5) for q in v] for k, v in D.items()})
        U.parent_keep(e, root)
    people(root, out)
    objs = [root] + list(root.children_recursive)
    util.export_glb(path, objects=objs, draco=True)
    me = [o for o in objs if o.type == 'MESH']
    print(f'[f4] {path} {os.path.getsize(path)} B, {sum(U.tri_count(o) for o in me)} tris ({U.tri_count(out["ck_main"])} fixed), {len(me)} meshes')
