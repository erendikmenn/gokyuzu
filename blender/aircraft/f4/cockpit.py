"""Front cockpit of the F-4E 2020 as the pilot sees it: f4_cockpit.glb (build.py --cockpit). Places and sources: cockpit_layout.py,
faces: cockpit_art.py. Body frame; exported in the exterior's frame, so model.js only has to hang it beside the exterior.

One atlas: the artwork at the top, everything else below it. Its light (sky through the canopy, corners dark) is baked in Cycles
and multiplied in; so are the edges where the paint has worn off. A second image says how rough and how metallic each place is
(phones do without it). Controls that move are objects of their own with the same material; crew from the shared kit, its folds
shaded at the vertices. The structure round the seat is in cockpit_frame.py.

Nodes: interior > ck_main, cockpit_stick, cockpit_throttle, cockpit_pedal_L/R, cockpit_gear, cockpit_chute, gauge_glass, hud_glass,
screen_hud, screen_mfd_L, screen_rwr, dials_main and dials_ped (planes of the live dials; `places` in their extras), crew parts."""
import hashlib
import json
import math
import os
import struct
import time

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

import aircrew
import bpyutil as U
import cockpit_frame as C
import cockpit_layout as L
import geom as G
import util
from mesh import MD, box, box_poly_extrude, cylinder, grid, revolve, tube

A = os.path.join(util.REPO, 'assets', 'aircraft', 'f4')
ART = os.path.join(A, '_art', 'cockpit.png')
CACHE = os.path.join(A, '_bake')
TEX = os.path.join(A, 'tex', 'f4_cockpit.jpg')
ORM = os.path.join(A, 'tex', 'f4_cockpit_orm.jpg')                 # green: roughness, blue: metal
LIGHT = 2048                                                      # size of the baked light
SURFACE = 1024                                                    # size of the roughness and metal image
SAMPLES = int(os.environ.get('F4_SAMPLES', 128))                   # (a few for a quick look at shapes)
ROUND = 62                                                        # degrees: flatter edges are shaded round (faces weigh in by their area)

# what has no artwork: colour (sRGB), roughness, metal, how much of its edges is worn bare. Paint is matt: the game's lamp sits at
# the pilot's eye and would shine back from every plate that faces him
PAINT = {'grey': ((88, 91, 95), .80, 0, .9), 'case': ((27, 29, 31), .72, 0, .8), 'black': ((20, 21, 22), .55, 0, .35), 'hood': ((25, 26, 26), .86, 0, .10), 'bow': ((35, 36, 38), .70, 0, .9), 'bolt': ((84, 85, 84), .50, .35, .5),
         'metal': ((140, 141, 140), .34, .6, 0), 'steel': ((128, 129, 127), .42, .5, .3), 'white': ((206, 204, 192), .70, 0, 0), 'key': ((132, 132, 122), .75, 0, 0),
         'red': ((148, 24, 20), .42, 0, .3), 'yellow': ((186, 140, 26), .62, 0, .9), 'amber': ((196, 122, 34), .4, 0, 0), 'green': ((48, 128, 66), .4, 0, 0),
         'rubber': ((24, 24, 24), .72, 0, 0), 'cable': ((58, 56, 50), .66, 0, 0), 'cord': ((150, 140, 116), .70, 0, 0), 'canvas': ((112, 112, 96), .92, 0, 0), 'thread': ((92, 92, 86), .9, 0, 0),
         'wall': ((72, 77, 81), .82, 0, .6), 'side': ((92, 98, 103), .74, 0, 1), 'beam': ((132, 139, 145), .70, 0, 1), 'strut': ((122, 128, 132), .52, .15, .5), 'floor': ((50, 53, 55), .7, 0, .5), 'trough': ((78, 82, 84), .75, .2, 1),
         'seat': ((62, 65, 67), .78, 0, 0), 'frame': ((86, 90, 92), .66, 0, 1), 'frame_f': ((158, 163, 166), .66, 0, 1), 'tube': ((62, 65, 67), .60, 0, .5), 'tube_f': ((110, 114, 116), .60, 0, .5), 'cushion': ((62, 66, 50), .92, 0, 0), 'strap': ((124, 116, 90), .9, 0, 0), 'stripes': ((206, 164, 34), .70, 0, .2), 'console': ((62, 65, 68), .78, 0, .9), 'cockpit': ((84, 90, 95), .80, 0, .3),
         'lens_r': ((92, 18, 15), .22, 0, 0), 'lens_g': ((22, 62, 36), .22, 0, 0), 'lens_a': ((108, 66, 18), .22, 0, 0),
         'dark': ((26, 27, 29), .85, 0, .2), 'glassdark': ((9, 11, 11), .12, 0, 0)}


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
        e = 1.5                                                   # the rim of a plate must not pick up its neighbour in the image
        u, v = (min(max(k, e / n), 1 - e / n) for k, n in zip((u, v), (h, w) if turned else (w, h)))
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
        md, top = C.slab(rect(0, 0, .013, .013), 0, .005, .0014, 'case')
        return md.add(MD(np.array([(*q, .005) for q in top]), [(0, 1, 2, 3)], ['key']))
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
def square(h, n=24):
    """Square with round corners, one point per direction (the same directions as a circle of n points)."""
    a = np.arange(n) * 2 * math.pi / n
    r = h / (np.abs(np.cos(a)) ** 9 + np.abs(np.sin(a)) ** 9) ** (1 / 9)
    return np.column_stack([r * np.cos(a), r * np.sin(a)])


def case(F, plate, x, y, r, h):
    """Instrument in a square case that stands out of the panel: its glass and its face lie down in the ring."""
    n, k = 24, r * 1.20
    out, top = C.slab(square(k + .0012), 0, h, .0016, 'case')
    ring = disc(0, 0, r * 1.10, n)
    for i in range(n):
        j = (i + 1) % n
        F.add(plate, [(x + q[0], y + q[1]) for q in (top[i], top[j], ring[j], ring[i])], h)
    return out.add(turned([(h, r * 1.10), (h + .0020, r * 1.085), (h + .0020, r * 1.035), (.0010, r * .99)], n, ['black'] * 3, False))


def instruments(F):
    out, glass = MD(), MD()
    for plate, D in L.DIALS.items():
        for k, (x, y, r) in list(D.items()) + ([('rwr', L.RWR)] if plate == 'main' else []):
            small = k.startswith(('flow', 'rpm', 'egt', 'nozzle'))
            n = 20 if small else 24
            if small:
                out.add(on(plate, turned([(0, r * 1.24), (.0030, r * 1.23), (.0044, r * 1.19), (.0046, r * 1.12), (.0066, r * 1.10), (.0066, r * 1.03), (.0010, r * .985)], n, ['case', 'case', 'case', 'black', 'black', 'black'], False), x, y))
            else:
                out.add(on(plate, case(F, plate, x, y, r, L.CASE_H), x, y))
            glass.add(on(plate, MD(np.array([(*q, .0046 if small else .0072) for q in disc(0, 0, r * 1.03, n)]), [tuple(range(n))], ['glass']), x, y))
    for plate, x, y, r, *_ in L.GAUGES:
        out.add(on(plate, bezel(r, .0045, 16), x, y))
    return out, glass


def panels(F):
    out = MD()
    for n in L.CONSOLES:                                          # (before the units on them: these share its place in the image)
        F.sheet(n)
    def block(plate, poly, h0, h1, c, mat, x=0.0, y=0.0):
        """Block with artwork on its top."""
        md, top = C.slab(poly, h0, h1, c, mat)
        out.add(on(plate, md, x, y))
        F.add(plate, [(x + a, y + b) for a, b in top], h1)
    block('main', L.OUTLINE, -.030, 0, .0030, 'grey')
    for x0, y0, x1, y1, h in L.MODULES:
        block('main', rect(0, 0, x1 - x0, y1 - y0), 0, h, .0014, 'case', (x0 + x1) / 2, (y0 + y1) / 2)
    for plate, d, c, m in (('sub_L', -.022, .003, 'case'), ('sub_R', -.022, .003, 'case'), ('ped', -.12, .004, 'grey'), ('slot', -.115, .005, 'case'), ('ufc', -.115, .004, 'case')):
        p = L.PLATES[plate]
        block(plate, rect(0, 0, p.w, p.h), d, 0, c, m)
    for plate, rows in (('main', L.MAIN), ('sub_L', L.SUB_L), ('ped', L.PED)):
        for k, x, y, s in rows:
            on_case = plate == 'main' and abs(x) < .05                # the two setting knobs of the HSI
            out.add(on(plate, knob(.0068, .011) if on_case else item(k, s), x, y, L.CASE_H if on_case else L.lift(x, y) if plate == 'main' else 0))
    # display bezel with its keys, screen set back in the frame
    p, h = L.PLATES['mfd'], L.MFD[2] / 2 + .002
    w, v, c = p.w / 2, p.h / 2, .0035
    out.add(on('mfd', C.slab(rect(0, 0, p.w, p.h), -.040, 0, c, 'case')[0]))
    w, v = w - c, v - c
    for q in ([(-w, -v), (w, -v), (h, -h), (-h, -h)], [(w, -v), (w, v), (h, h), (h, -h)], [(w, v), (-w, v), (-h, h), (h, h)], [(-w, v), (-w, -v), (-h, -h), (-h, h)]):
        F.add('mfd', q)
    k = h - .003
    out.add(on('mfd', MD(np.array([(*q, z) for z, e in ((0, h), (-.003, k), (-.010, k)) for q in rect(0, 0, 2 * e, 2 * e)]), [(4 * r + i, 4 * r + (i + 1) % 4, 4 * r + 4 + (i + 1) % 4, 4 * r + 4 + i) for r in range(2) for i in range(4)], ['black'] * 8)))
    for x, y in L.MFD_KEYS:
        block('mfd', rect(0, 0, .0144, .0100), 0, .0040, .0011, 'case', x, y)
    for x, y in ((-.069, .081), (.069, .081), (-.069, -.081), (.069, -.081)):
        out.add(on('mfd', knob(.0058, .009), x, y))
    # control panel below the head-up display: pale keys
    for x, y in L.UFC_ROUND:
        block('ufc', disc(0, 0, .0082, 12), 0, .0050, .0012, 'key', x, y)
    for x, y in L.UFC_KEYS:
        block('ufc', rect(0, 0, .0204, .0140), 0, .0050, .0013, 'key', x, y)
    for x in (-.060, -.030, .0, .030, .060):
        out.add(on('ufc', knob(.0040, .008), x, -.0455))
    for i, row in enumerate(L.WARN):                               # warning lights stand out a little
        for j, _ in enumerate(row):
            block('sub_R', rect(0, 0, .0338, .0122), 0, .0024, .0007, 'black', *L.warn_xy(i, j))
    for x, w in ((.137, .044), *((.2079 + i * .0198, .0178) for i in range(4))):
        block('main', rect(0, 0, w, .015), .003, .0072, .0008, 'black', x, .1735)
    for _, x in L.LAMPS:
        md, top = C.slab(rect(0, 0, .022, .014), .003, .0072, .0010, 'case')
        out.add(on('main', md.add(MD(np.array([(*q, .0072) for q in top]), [(0, 1, 2, 3)], ['key'])), x, -.004))
    for plate, mods in L.CONSOLES.items():                         # each unit of the consoles is a plate of its own
        for _, y0, y1, x0, x1, items in mods:
            md, top = C.slab(rect(0, 0, x1 - x0, y1 - y0), 0, .0040, .0013, 'console' if not items else 'case')
            out.add(on(plate, md, (x0 + x1) / 2, (y0 + y1) / 2))
            F.add(plate, [(a + (x0 + x1) / 2, b + (y0 + y1) / 2) for a, b in top], .0040)
            for k, x, y, s in items:
                piece = item(k, s)
                if piece is not None:
                    out.add(on(plate, piece, x, y, .0040))
    return out


def hud():
    """Projector, two cheek plates and the slanted combining glass. -> body, glass, screen corners (left/right, low/high)"""
    (s0, z0), (s1, z1), w = L.HUD['low'], L.HUD['high'], L.HUD['half']
    out = MD()
    out.add(C.bar((3.765, 0, 2.764), (3.996, 0, 2.764), .150, .050, c=.006), 'case')
    out.add(cylinder((3.930, 0, 2.788), (3.930, 0, 2.796), .062, n=24), 'black').add(cylinder((3.930, 0, 2.7961), (3.930, 0, 2.7966), .052, n=24), 'glassdark')
    d = L.unit([s1 - s0, 0, z1 - z0])
    n = np.array([d[2], 0, -d[0]])                                # aft and down
    for sg in (-1, 1):
        y = sg * (w + .0035)
        q = np.array([np.array([s0, z0]) + np.array([-.012, -.012]), np.array([3.955, 2.780]), np.array([s0 + .118, z0 + .052]), np.array([s1 + .012, z1 - .022]), np.array([s1 + .004, z1 + .003]), np.array([s1 - .012, z1 - .004])])
        m = q.mean(0)
        k = m + (q - m) * .955
        rings = [[(a, y + e, b) for a, b in r] for r, e in ((k, -.0034), (q, -.0020), (q, .0020), (k, .0034))]
        out.add(G.outward(MD(np.array(rings).reshape(-1, 3), [tuple(range(6)), tuple(range(18, 24))[::-1]] + [(6 * r + i, 6 * r + (i + 1) % 6, 6 * r + 6 + (i + 1) % 6, 6 * r + 6 + i) for r in range(3) for i in range(6)]), lambda p: np.array([m[0], y, m[1]])), 'case')
        for a, b in ((3.905, 2.803), (3.968, 2.852), (4.052, 2.978)):
            out.add(C.dome((a, y + sg * .0034, b), (0, sg, 0), .0046, .0030, 8), 'steel')
            out.add(C.dome((a, y - sg * .0034, b), (0, -sg, 0), .0046, .0030, 8), 'steel')
        # upright from the control panel to the glass, with the clamp knob
        out.add(C.bar((4.006, sg * .0895, 2.700), (4.000, sg * .0895, 2.800), .011, .020, (1, 0, 0), .002), 'case')
        out.add(turned([(-.002, .009), (.002, .0105), (.013, .0105), (.015, .0085)], 10).transformed(lambda v, sg=sg: np.column_stack([4.002 + v[:, 0], sg * (.095 + v[:, 2]), 2.792 + v[:, 1] * sg])), 'steel')
        # angle of attack lights beside the glass: three small lenses in a hooded case
        c = np.array([3.972, sg * .1235, 2.836])
        out.add(C.bar(c + [0, 0, -.034], c + [0, 0, .034], .024, .026, (1, 0, 0), .003), 'case').add(cylinder(c + [0, 0, -.06], c + [0, 0, -.03], .006, n=8), 'steel')
        for k, m in ((.020, 'lens_r'), (0, 'lens_g'), (-.020, 'lens_a')):
            out.add(revolve([(0, .0082), (.0045, .0082), (.0045, .0068), (.0015, .0064)], c + [.013, 0, k], axis=(1, 0, 0), n=10, close0=False, close1=False), 'black')
            out.add(revolve([(.0012, .0066), (.0030, .0040), (.0034, .001)], c + [.013, 0, k], axis=(1, 0, 0), n=10, close0=False), m)
    lo, hi = np.array([s0, 0, z0]), np.array([s1, 0, z1])
    corner = lambda y, t, e: lo + (hi - lo) * t + [0, y, 0] + n * e
    glass = MD(np.array([corner(-w, 0, 0), corner(w, 0, 0), corner(w, 1, 0), corner(-w, 1, 0)]), [(0, 1, 2, 3)], ['glass'])
    for e in (-.0012, .0012):                                     # the ground edge of the glass
        out.add(tube([corner(-w, 1, e), corner(w, 1, e)], .0011, 5), 'steel')
    return out, glass, [corner(a, t, .0010) for a, t in ((-w, 0), (w, 0), (w, 1), (-w, 1))]


def seat(F):
    """Mk H7 as it is seen from its own head rest. Pan and lower handle are the shared ones (aircrew.py); what stands beside and
    behind the pilot is made here: frame with its bolts, cushion, parachute pack, head box with sewn covers, gun beams."""
    whole, out = aircrew.seat(L.EYE), MD()
    s, _, z = L.EYE
    V = whole.verts - L.EYE
    high = lambda f: V[list(f)][:, 2].max()
    bad = {i for f, m in zip(whole.faces, whole.mat) if m == 'seat' and high(f) > -.60 for i in f}      # frame, head box, beams: whole bodies
    keep = [i for i, (f, m) in enumerate(zip(whole.faces, whole.mat)) if m not in ('red', 'metal') and not bad.intersection(f) and high(f) < {'cushion': -.86, 'stripes': -.3}.get(m, 9)]
    out.add(MD(whole.verts, [whole.faces[i] for i in keep], [whole.mat[i] for i in keep]))
    low = [i for i, m in enumerate(out.mat) if m == 'stripes']      # the handle between the thighs is banded, ring by ring
    for n, i in enumerate(low):
        out.mat[i] = 'stripes' if n // 7 % 2 else 'black'
    out.add(G.outward(box_poly_extrude([(s + .240, z - .92), (s + .330, z - .92), (s + .345, z - .20), (s + .262, z - .20)], -.175, .175, axis='y'), lambda q: np.array([s + .295, 0, z - .55])), 'frame')
    for n, q in L.SOFT.items():                                  # parachute pack, cushion of the back: the artwork laid round their corners
        for cell in q.cells():
            F.add(n, cell)
    # head box: two halves, their sides sewn covers in a metal edge; front as before, inside the broken edges
    prof = [(.235, -.130), (.360, -.130), (.385, .095), (.345, .125), (.265, .125), (.235, .090)]
    for n, sg in (('hs_L', -1), ('hs_R', 1)):
        p = L.PLATES[n]
        poly = [(-sg * (a - .310), b + .0025) for a, b in prof]
        half, top = C.slab(poly if sg < 0 else poly[::-1], -.1455, 0, .0075, 'frame')
        half = on(n, half)
        for i, q in enumerate(half.faces):                          # the lid is dull and dark
            a = half.verts[list(q)]
            if abs(L.unit(np.cross(a[1] - a[0], a[2] - a[0]))[2]) > .55 and a[:, 2].mean() > z:
                half.mat[i] = 'case'
        out.add(half)
        F.add(n, top)
    w, h = .1375, L.PLATES['box'].h / 2
    F.add('box', [(-w, -h), (w, -h), (w, h), (-w, h)])
    F.sheet('pad')
    out.add(box((s + .228, 0, z - .015), (.035, .20, .145)), 'cushion')
    for sg in (-1, 1):
        # side frame: its front leans with the back, round shoulder outside
        p = L.Plate('bf', .030, .79, 1, c=(s + .2505, sg * .189, z - .525), right=(0, -1, 0), up=(.0175, 0, .79))
        r = .020
        q = [(.015, -.395), (.015, .395 - .006), (.009, .395)] + [(-.015 + r - r * math.sin(a), .395 - r + r * math.cos(a)) for a in np.linspace(0, math.pi / 2, 4)] + [(-.015, -.395)]
        body, top = C.slab(q if sg > 0 else [(-a, b) for a, b in q[::-1]], -.085, 0, .004, 'frame')
        body.add(MD(np.array([(*a, 0) for a in top]), [tuple(range(len(top)))], ['frame']))
        out.add(MD(np.array([p.at(*v) for v in body.verts]), body.faces, list(body.mat)))
        for y in (.345, .275, .190, .090):
            out.add(C.dome(p.at(0, y), p.nrm, .0070, .0045, 6), 'bolt')
        # gun beam behind it, clamped to the head box, and the rocket tube outside
        a, b = np.array([s + .345, sg * .1885, z - .60]), np.array([s + .362, sg * .1885, z + .112])
        w, t, l, g = .0155, .022, .0055, .012                        # a channel, open ahead
        sec = [(-w, -t), (-w + l, -t), (-w + l + .001, -t + g), (w - l - .001, -t + g), (w - l, -t), (w, -t), (w, t), (-w, t)]
        out.add(G.outward(grid(np.array([[q + [v, u, 0] for u, v in sec] for q in (a, b)]), wrap=True, cap1=True), lambda q: (a + b) / 2), 'tube')
        at = lambda h: a + (b - a) * (h + .60) / .712
        for h in (-.060, .058):
            c0 = at(h) - [.024, 0, 0]
            out.add(C.bar([c0[0], sg * .146, z + h], [c0[0], sg * .2045, z + h], .026, .006, (1, 0, 0), .0012), 'steel')
            for y in (.158, .1885):
                out.add(C.dome((c0[0] - .003, sg * y, z + h), (-1, 0, 0), .0052, .004, 6), 'bolt')
        a, b = np.array([s + .335, sg * .230, z - .60]), np.array([s + .375, sg * .230, z - .035])
        t = np.linalg.norm(b - a)
        out.add(revolve([(0, .020), (t - .050, .020), (t - .048, .0225), (t - .012, .0225), (t - .004, .0200), (t, .0140)], a, axis=b - a, n=16), 'tube')
        if sg > 0:
            out.add(revolve([(0, .0125), (.030, .0125), (.036, .0095)], b, axis=b - a, n=12), 'red')
        o = a + (b - a) / t * .47                                  # strap that holds the tube to the frame
        out.add(revolve([(-.007, .0205), (-.006, .0232), (.006, .0232), (.007, .0205)], o, axis=b - a, n=12, close0=False, close1=False), 'steel')
        out.add(C.bar(o + [-.004, -sg * .012, 0], o + [-.004, -sg * .032, 0], .012, .010, (1, 0, 0), .0012), 'steel')
        p = np.array([s + .247, sg * .062, z + .078])              # face curtain handles: both ends in the box
        loop = [p + [-.050 * math.sin(a) ** .8, .042 * math.cos(a), .020 * math.sin(a)] for a in np.linspace(0, math.pi, 17)]
        ring = tube(loop, .0088, 10)
        ring.mat = ['stripes' if i // 10 // 2 % 2 else 'black' for i in range(len(ring.faces))]
        out.add(ring)
    F.sheet('rear')
    for i, f in enumerate(out.faces):                              # what faces ahead gets no sun and little sky: lighter paint, or it is a black hole
        q = out.verts[list(f)]
        if out.mat[i] in ('frame', 'tube') and L.unit(sum(np.cross(q[k] - q[0], q[k + 1] - q[0]) for k in range(1, len(q) - 1)))[0] < -.55:
            out.mat[i] += '_f'
    return out


def controls_fixed():
    """What stays of the controls: throttle quadrant, stick boot, pedal tubes."""
    out = MD()
    x0, x1, y0, y1 = L.QUADRANT
    con = L.PLATES['con_L']
    for x in (x0 + .012, .050, x1 - .004):                        # ribs with the two slots between them
        prof = [(y0 + .008, .0), (y1 - .008, .0), (y1 - .030, .018), ((y0 + y1) / 2, .030), (y0 + .030, .018)]
        w = .0065
        V = np.array([con.at(x + e * w, y, h) for e in (-1, 1) for y, h in prof])
        m = len(prof)
        out.add(G.outward(MD(V, [tuple(range(m)), tuple(range(m, 2 * m))[::-1]] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]), lambda q: V.mean(0)), 'case')
    s, _, z = L.STICK['foot']
    out.add(revolve([(-.02, .090), (.006, .086), (.012, .070), (.024, .066), (.030, .072), (.038, .058), (.047, .052), (.052, .058), (.060, .044), (.069, .038), (.074, .043), (.082, .029), (.092, .021), (.100, .0165)], (s, 0, z - .015), axis=(0, 0, 1), n=20), 'rubber')
    for sg in (-1, 1):
        out.add(tube([(3.64, sg * L.PEDAL['y'], 2.30), (3.70, sg * L.PEDAL['y'], 2.22), (3.74, sg * L.PEDAL['y'], 2.13)], .012, 8), 'steel')
    return out


# ---------------------------------------------------------------------------------------------------------------------- moving parts
def moving(F):
    """name -> mesh, hinge, axis (of +x), all at rest"""
    P = {}
    foot, g = np.array(L.STICK['foot']), np.array(L.STICK['grip'])
    m = MD()
    stem = C.smooth([foot + [0, 0, .05], foot + [.002, 0, .16], g + [.040, 0, -.200], g + [.014, 0, -.112], g + [.007, 0, -.080]], 4)
    m.add(tube(stem, .0128, 12), 'metal')
    ax = np.array([-.10, 0, .995])
    m.add(revolve([(-.112, .0150), (-.110, .0195), (-.092, .0195), (-.090, .0165)], g + [.004, 0, 0], axis=ax, n=14), 'steel')
    m.add(revolve([(-.090, .0170), (-.078, .0185), (-.074, .0270), (-.068, .0285), (-.062, .0270), (-.052, .0232), (-.038, .0212), (-.010, .0222), (.022, .0214), (.044, .0236), (.058, .0268), (.076, .0282), (.090, .0268), (.099, .0220), (.103, .0140)], g, axis=ax, n=18), 'black')
    # head: hat switch, red release button on the left, a second button right, trigger ahead, lever for the little finger
    top = g + [-.010, 0, .100]
    m.add(revolve([(0, .0095), (.004, .0090), (.007, .0060), (.012, .0060), (.014, .0085), (.018, .0085), (.020, .0060)], top + [.003, .006, 0], axis=(.25, .10, .96), n=10), 'case')
    m.add(cylinder(top + [.006, -.017, -.014], top + [.016, -.024, -.006], .0085, n=10), 'case').add(revolve([(0, .0068), (.0045, .0066), (.0065, .0040)], top + [.016, -.024, -.006], axis=(.6, -.45, .5), n=10), 'red')
    m.add(cylinder(top + [.016, .012, -.018], top + [.025, .015, -.014], .0060, n=10), 'steel')
    m.add(C.bar(g + [-.026, 0, .062], g + [-.036, 0, .036], .010, .006, (1, 0, 0), .0015), 'steel').add(C.bar(g + [-.022, 0, -.030], g + [-.034, 0, -.062], .012, .005, (1, 0, 0), .0015), 'steel')
    m.add(cylinder(g + [.022, -.004, -.066], g + [.027, -.005, -.060], .0050, n=8), 'red')
    m.add(tube([q + [.0135, .004, 0] for q in stem[3:]], .0030, 5), 'rubber')
    for i in (5, 9, 12):
        m.add(revolve([(-.004, .0135), (-.003, .0150), (.003, .0150), (.004, .0135)], stem[i], axis=stem[i + 1] - stem[i - 1], n=12, close0=False, close1=False), 'rubber')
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
    m.add(cylinder(g + [.012, .032, .006], g + [.012, .038, .006], .008, n=10), 'steel').add(revolve([(0, .0066), (.004, .0062), (.006, .0036)], g + [-.014, .032, .008], axis=(0, 1, 0), n=10), 'red')
    m.add(C.bar(g + [-.006, .033, -.014], g + [.020, .033, -.014], .006, .008, (0, 0, 1), .001), 'steel')
    P['cockpit_throttle'] = (m, h, (0, 1, 0))
    for sg, t in ((-1, 'L'), (1, 'R')):
        c = np.array([L.PEDAL['s'], sg * L.PEDAL['y'], L.PEDAL['z']])
        ref = L.tilted('p', c, .130, .095, 20)
        m = on_ref(ref, prism(rect(0, 0, .130, .095), -.012, 0, 'steel'))
        m.add(box(c + [-.030, 0, .015], (.030, .020, .020)), 'steel')
        P['cockpit_pedal_' + t] = (m, c, (0, 1, 0), ref)
    h, k = np.array(L.GEAR['hinge']), np.array(L.GEAR['knob'])
    m = C.bar(h, k, .011, .012, c=.002).set_mat('case')
    m.add(C.bar(h + (k - h) * .12 + [0, 0, .0062], h + (k - h) * .80 + [0, 0, .0062], .004, .0012, c=.0003), 'steel')
    c = k + [.014, 0, .002]                                        # the wheel-shaped knob: a tyre with its hub
    m.add(revolve([(-.0165, .0110), (-.0160, .0190), (-.0120, .0245), (-.0040, .0262), (.0040, .0262), (.0120, .0245), (.0160, .0190), (.0165, .0110)], c, axis=(0, 1, 0), n=18, close0=False, close1=False), 'red')
    for e in (-1, 1):
        m.add(revolve([(.0165, .0112), (.0120, .0095), (.0125, .0040)], c, axis=(0, e, 0), n=12, close0=False), 'steel')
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
    """Colours with a little cloudiness, and for each a second output with wear (red), roughness (green) and metal (blue)."""
    M = {}
    for n, (c, rough, metal, wear) in {**PAINT, 'art': ((50, 50, 50), .8, 0, 0)}.items():
        m = M[n] = U.principled('ck_' + n, lin(c), .6)
        nt = m.node_tree
        N, link = nt.nodes.new, nt.links.new
        bsdf = nt.nodes['Principled BSDF']
        if n == 'art':
            t = N('ShaderNodeTexImage')
            t.image = bpy.data.images['f4_ck_art']
            uv = N('ShaderNodeUVMap')
            uv.uv_map = 'UVMap'
            link(uv.outputs[0], t.inputs[0])
            link(t.outputs[0], bsdf.inputs['Base Color'])
        else:
            where = N('ShaderNodeNewGeometry')
            total = None
            for scale, lo, hi in ((16, .80, 1.05), (60, .95, 1.03)):
                q = N('ShaderNodeTexNoise')
                q.inputs['Scale'].default_value, q.inputs['Detail'].default_value = scale, 4
                link(where.outputs['Position'], q.inputs['Vector'])
                r = N('ShaderNodeMapRange')
                for i, v in enumerate((.32, .68, lo, hi)):
                    r.inputs[1 + i].default_value = v
                link(q.outputs[0], r.inputs[0])
                if total is not None:
                    k = N('ShaderNodeMath')
                    k.operation = 'MULTIPLY'
                    link(total, k.inputs[0])
                    link(r.outputs[0], k.inputs[1])
                    total = k.outputs[0]
                else:
                    total = r.outputs[0]
            v = N('ShaderNodeVectorMath')
            v.operation = 'SCALE'
            v.inputs[0].default_value = lin(c)
            link(total, v.inputs['Scale'])
            link(v.outputs[0], bsdf.inputs['Base Color'])
        out = N('ShaderNodeCombineColor')
        out.inputs[1].default_value, out.inputs[2].default_value = rough, metal
        if wear:                                                  # an edge is where a rounded normal leaves the true one; noise breaks the line up
            g, b, d = N('ShaderNodeNewGeometry'), N('ShaderNodeBevel'), N('ShaderNodeVectorMath')
            b.samples, d.operation = 8, 'DOT_PRODUCT'
            b.inputs['Radius'].default_value = .0020
            link(b.outputs[0], d.inputs[0])
            link(g.outputs['Normal'], d.inputs[1])
            e = N('ShaderNodeMapRange')
            for i, v in enumerate((.985, .86, 0, wear)):
                e.inputs[1 + i].default_value = v
            link(d.outputs['Value'], e.inputs[0])
            q = N('ShaderNodeTexNoise')
            q.inputs['Scale'].default_value, q.inputs['Detail'].default_value = 120, 5
            link(g.outputs['Position'], q.inputs['Vector'])
            r = N('ShaderNodeMapRange')
            for i, v in enumerate((.42, .60, .06, 1)):
                r.inputs[1 + i].default_value = v
            link(q.outputs[0], r.inputs[0])
            k = N('ShaderNodeMath')
            k.operation = 'MULTIPLY'
            link(e.outputs[0], k.inputs[0])
            link(r.outputs[0], k.inputs[1])
            link(k.outputs[0], out.inputs[0])
        em = N('ShaderNodeEmission')
        em.name = 'surface'
        link(out.outputs[0], em.inputs[0])
    return M


def show(m, what):
    """Send a material's colour ('Principled BSDF') or its wear, roughness and metal ('surface') to the output."""
    nt = m.node_tree
    end = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    nt.links.new(nt.nodes[what].outputs[0], end.inputs['Surface'])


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
    im = bpy.data.images.load(ART.replace('.png', '_metal.png'))     # kept in the fourth channel: where metal lies bare
    im.pixels.foreach_get(v)
    bpy.data.images.remove(im)
    full[L.ATLAS - height:, :, 3] = v.reshape(height, L.ATLAS, 4)[..., 0]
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
    bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=.0014, area_weight=.2)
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
    h = hashlib.sha256(f'{LIGHT} {SAMPLES} 5 {sorted(PAINT.items())}'.encode())
    for o in obs:
        for data, attr, w in ((o.data.vertices, 'co', 3), *((l.data, 'uv', 2) for l in o.data.uv_layers)):
            v = np.empty(len(data) * w, np.float32)
            data.foreach_get(attr, v)
            h.update(np.round(v, 4).tobytes())
    return h.hexdigest()


def bake(ob, full, free, dark):
    """Colour x light -> tex/f4_cockpit.jpg. The light is kept: a change of the artwork alone does not bake again."""
    os.makedirs(CACHE, exist_ok=True)
    path, sig = os.path.join(CACHE, 'cockpit.npz'), signature([ob, dark])
    old = np.load(path) if os.path.exists(path) else None
    sc = util.setup_cycles(samples=SAMPLES, width=64, height=64)      # (the crew's folds are baked with it too, also when the light is an old one)
    sc.cycles.use_denoising = False
    sc.cycles.diffuse_bounces = 4
    if os.environ.get('F4_CPU'):
        sc.cycles.device = 'CPU'
    w = bpy.data.worlds.new('ck_sky')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    sc.world = w
    if old is not None and str(old['sig']) == sig:
        light, flat, surf = (old[k].astype(np.float32) for k in ('light', 'flat', 'surf'))
    else:
        t0 = time.time()
        others = [o for o in sc.objects if o.type == 'MESH' and o not in (ob, dark) and not o.hide_render]
        for o in others:
            o.hide_render = True
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        got = []
        for name, size, kw in (('ck_flat', L.ATLAS, dict(type='DIFFUSE', pass_filter={'COLOR'})), ('ck_light', LIGHT, dict(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})), ('ck_surf', L.ATLAS, dict(type='EMIT'))):
            im = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
            im.generated_color = (0, 0, 0, 0)
            for m in ob.data.materials:
                nt = m.node_tree
                n = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage')
                n.name, n.image = 'bake', im
                nt.nodes.active = n
                show(m, 'surface' if name == 'ck_surf' else 'Principled BSDF')
            sc.cycles.samples = {'ck_flat': 2, 'ck_light': SAMPLES, 'ck_surf': 8}[name]
            bpy.ops.object.bake(uv_layer='UVMap', margin=5, use_clear=True, **kw)
            v = np.empty(size * size * 4, np.float32)
            im.pixels.foreach_get(v)
            got.append(v.reshape(size, size, 4))
        for m in ob.data.materials:
            m.node_tree.nodes.remove(m.node_tree.nodes['bake'])
            show(m, 'Principled BSDF')
        for o in others:
            o.hide_render = False
        flat, surf = got[0][..., :3], got[2][..., :3]
        a = (got[1][..., 3] > .5).astype(np.float32)
        light = blur(got[1][..., :3].mean(-1) * a, 2) / np.maximum(blur(a, 2), 1e-3) * (blur(a, 1) > 0)
        assert (light > .001).mean() > .1, 'the bake came out black: the graphics card ran out of memory? (F4_CPU=1 bakes on the processor)'
        np.savez(path, sig=sig, light=light.astype(np.float16), flat=flat.astype(np.float16), surf=surf.astype(np.float16))
        print(f'[f4] cockpit baked in {time.time() - t0:.0f} s', flush=True)
    ref = float(np.percentile(light[light > .001], 95))
    f = np.clip(.22 + .80 * np.power(np.clip(light / ref, 0, 3), .78), .22, 1.0)
    f = f.repeat(L.ATLAS // LIGHT, 0).repeat(L.ATLAS // LIGHT, 1)
    f = blur(f, 1)
    top = L.ATLAS - round((1 - free) * L.ATLAS) + 4
    col, wear = flat.copy(), np.clip(surf[..., 0], 0, 1) * np.clip((f - .30) * 3, 0, 1)      # (no wear down in the corners)
    line = blur((wear > .08).astype(np.float32), 12)               # worn edges are lines: whole faces are where two bodies touch
    wear *= np.clip((.62 - line) * 6, 0, 1)
    s = full[top:, :, :3]
    col[top:] = np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
    wear[top:] = 0
    bare = np.array(lin((150, 151, 148)), np.float32)
    col += (bare - col) * (wear * .72)[..., None]
    save(np.where((v := np.clip(spread(col * f[..., None], light), 0, 1)) <= .0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - .055), TEX, 93)
    rough, metal = surf[..., 1] + (.42 - surf[..., 1]) * wear, np.maximum(surf[..., 2], .60 * wear)
    rough[top:], metal[top:] = .80 - .36 * full[top:, :, 3], .60 * full[top:, :, 3]
    o = np.stack([np.ones_like(rough), np.clip(rough, .05, 1), np.clip(metal, 0, 1)], -1)
    k = L.ATLAS // SURFACE
    o = o.reshape(SURFACE, k, SURFACE, k, 3).mean((1, 3))
    save(o, ORM, 90)
    print('[f4] cockpit atlas', os.path.getsize(TEX), 'B, surface', os.path.getsize(ORM), 'B')


def spread(a, light):
    """Fill the space between the islands with the colours round it: small copies of the image do not go dark at the seams."""
    k = (light > 0).repeat(len(a) // len(light), 0).repeat(len(a) // len(light), 1).astype(np.float32)[..., None]
    levels = [(a * k, k)]
    while len(levels[-1][0]) > 4:
        levels.append(tuple(v.reshape(len(v) // 2, 2, len(v) // 2, 2, -1).mean((1, 3)) for v in levels[-1]))
    low = levels[-1][0] / np.maximum(levels[-1][1], 1e-6)
    for c, w in levels[-2::-1]:
        low = np.where(w > 1e-3, c / np.maximum(w, 1e-3), low.repeat(2, 0).repeat(2, 1))
    return np.where(k > 0, a, low)


def save(a, path, quality):
    n = len(a)
    im = bpy.data.images.new(os.path.basename(path)[:-4], n, n)
    im.pixels.foreach_set(np.concatenate([a, np.ones_like(a[..., :1])], -1).astype(np.float32).ravel())
    im.filepath_raw, im.file_format = path, 'JPEG'
    bpy.context.scene.render.image_settings.quality = quality
    im.save()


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
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    t, o, s = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeSeparateColor')
    t.image, o.image = bpy.data.images.load(TEX, check_existing=False), bpy.data.images.load(ORM, check_existing=False)
    o.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(t.outputs[0], b.inputs['Base Color'])
    nt.links.new(o.outputs[0], s.inputs[0])
    nt.links.new(s.outputs[1], b.inputs['Roughness'])
    nt.links.new(s.outputs[2], b.inputs['Metallic'])
    m.use_backface_culling = True                                 # unseen() turned every face to the pilot; measured: the cockpit costs the graphics card a seventh less
    return m


def mark(path):
    """Notes for tools/assets/textures.mjs in the finished file: the images are packed small (looked at in the game: no
    difference, a quarter of the bytes), phones do without the surface."""
    b = open(path, 'rb').read()
    n = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20 + n])
    for im in j['images']:
        im['extras'] = {'colour': 'etc1s'}
    for m in j['materials']:
        if m['name'] == 'ck_baked':
            m['extras'] = {'phone': {'roughnessFactor': .74, 'metallicFactor': 0}}
    t = json.dumps(j, separators=(',', ':')).encode()
    t += b' ' * (-len(t) % 4)
    rest = b[20 + n:]
    with open(path + '.new', 'wb') as f:
        f.write(b[:8] + struct.pack('<III', 20 + len(t) + len(rest), len(t), 0x4E4F534A) + t + rest)
    os.replace(path + '.new', path)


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


def round_off(arm, at):
    """Closes the upper arm with a round shoulder in its own colour."""
    bpy.context.view_layer.update()
    into = arm.matrix_world.inverted() @ at
    v = np.array([p.co for p in arm.data.vertices])
    long = int(np.argmax(np.ptp(v, axis=0)))
    way = 1 if v[:, long].mean() < into[long] else -1
    end = v[v[:, long] * way > (v[:, long] * way).max() - .012]      # its last ring
    into = Vector(end.mean(0))
    r = np.median(np.linalg.norm(np.delete(end - np.array(into), long, 1), axis=1)) * .96
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=9, radius=1)
    ball = bpy.context.object
    ball.data.transform(Matrix.Translation(into) @ Matrix.Scale(r, 4))
    ball.matrix_world = arm.matrix_world
    ball.data.shade_smooth()
    was = arm.data.color_attributes['Color']
    c = np.empty(len(was.data) * 4, np.float32)
    was.data.foreach_get('color', c)
    a = ball.data.color_attributes.new('Color', was.data_type, was.domain)
    a.data.foreach_set('color', np.tile(np.median(c.reshape(-1, 4), 0), len(a.data)).astype(np.float32))
    ball.data.materials.append(arm.data.materials[0])
    bpy.ops.object.select_all(action='DESELECT')
    ball.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.join()


def hollows(me):
    """How deep each point lies between its neighbours (0 flat or raised): the gaps between fingers, the folds."""
    p, n, e = np.empty(len(me.vertices) * 3), np.empty(len(me.vertices) * 3), np.empty(len(me.edges) * 2, int)
    me.vertices.foreach_get('co', p)
    me.vertices.foreach_get('normal', n)
    me.edges.foreach_get('vertices', e)
    p, n, e = p.reshape(-1, 3), n.reshape(-1, 3), e.reshape(-1, 2)
    e = np.concatenate([e, e[:, ::-1]])
    d = p[e[:, 1]] - p[e[:, 0]]
    c = (n[e[:, 0]] * d).sum(1) / np.maximum(np.linalg.norm(d, axis=1), 1e-9)
    count = np.maximum(np.bincount(e[:, 0], minlength=len(p)), 1)
    c = np.bincount(e[:, 0], c, len(p)) / count
    return np.clip((c + np.bincount(e[:, 0], c[e[:, 1]], len(p)) / count) / 2, 0, 1)


def trim(parts):
    """Leaves out the far side of arms and legs: faces that look away from every place of the head (the controls
    turn the hands by up to 12 degrees, the arms by 5: with room to spare). The trunk keeps still: it also loses what vest, straps
    and collar cover."""
    from mathutils.bvhtree import BVHTree
    eyes = [Vector(G.to_bl([L.EYE + np.array(e)])[0]) for e in HEAD]
    for o in parts:
        turn = o.matrix_world.to_3x3().inverted().transposed()
        still = o.name == 'crew_chest'
        spare = 0 if still else -.30 if o.name.startswith('hand') else -.12
        bm = bmesh.new()
        bm.from_mesh(o.data)
        tree = BVHTree.FromBMesh(bm) if still else None
        inside = o.matrix_world.inverted()

        def shown(f):
            c = f.calc_center_median()
            for e in (inside @ e for e in eyes):
                for p in [c] + [c.lerp(v.co, .9) for v in f.verts]:
                    d = e - p
                    if d.dot(f.normal) > 0 and tree.ray_cast(p + d.normalized() * 3e-4, d.normalized(), d.length)[0] is None:
                        return True
            return False
        away = []
        for f in bm.faces:
            n, c = (turn @ f.normal).normalized(), o.matrix_world @ f.calc_center_median()
            if all(n.dot((e - c).normalized()) < spare for e in eyes) or still and not shown(f):
                away.append(f)
        bmesh.ops.delete(bm, geom=away, context='FACES')
        bm.to_mesh(o.data)
        bm.free()


def people(root, ob):
    """Hands on stick and throttles, legs on the pedals, the trunk with vest and lap between them. -> the parts"""
    import crew_chest
    from crew_kit import Crew
    B = lambda p: Vector(G.to_bl([p])[0])
    crew = Crew('flight')
    before = set(root.children_recursive)
    g = np.array(L.STICK['grip'])
    elbow, shoulder = B((4.445, .212, 2.445)), B((4.800, .222, 2.690))
    w = crew.hand(ob['cockpit_stick'], 'R', 'stick', at=B(g + [0, 0, .004]), turn=(0, 0, .65), elbow=elbow)
    crew.sleeve(root, 'R', w, elbow)
    crew.upper_arm(root, 'R', elbow, shoulder)
    elbow, shoulder = B((4.535, -.330, 2.545)), B((4.800, -.222, 2.690))
    w = crew.hand(ob['cockpit_throttle'], 'L', 'throttle', at=B(L.THROTTLE['grip']), elbow=elbow)
    crew.sleeve(root, 'L', w, elbow)
    crew.upper_arm(root, 'L', elbow, shoulder)
    for o in root.children_recursive:                             # slim upper arms: they pass close by the eye
        if o.name.startswith('crew_upper'):
            o.data.transform(Matrix.Diagonal((.82, 1, .82, 1)))
            round_off(o, B((4.800, .222 if o.name.endswith('R') else -.222, 2.690)))
    for sg, t in ((-1, 'L'), (1, 'R')):
        knee = B((4.215, sg * .170, 2.325))
        crew.thigh(root, t, B((4.660, sg * .095, 2.190)), knee)
        ank = crew.boot(ob['cockpit_pedal_' + t], t, at=B((L.PEDAL['s'] + .012, sg * L.PEDAL['y'], L.PEDAL['z'])), turn=(math.radians(38), 0, 0), tag='foot_' + t)
        crew.shin(root, t, knee, ank, tag='foot_' + t)
    # it leans with the cushion, far enough aft that a head that bows (camera.js: 8 cm aft, 10 cm down) does not look into the collar
    s, _, z = L.EYE
    lean = Matrix.Rotation(math.radians(13), 4, 'X')
    body = crew_chest.build(next(iter(crew.parts.values())).materials[0], Matrix.Translation(B((s + .170, 0, z - .235))) @ lean,
                            Matrix.Translation(B((4.660, 0, 2.190))) @ Matrix.Rotation(math.radians(12), 4, 'X'), nod=.15)
    body.parent = root
    bpy.context.view_layer.update()
    return [o for o in root.children_recursive if o not in before and o.type == 'MESH']


def crew_alone(path, cockpit):
    """Only the crew, shaded in the finished cockpit file: for tools/assets/attach-node.mjs, when the atlas is not to be baked again."""
    util.reset_scene()
    util.setup_cycles(samples=SAMPLES, gpu=False, width=64, height=64).world = bpy.data.worlds.new('sky')
    bpy.ops.import_scene.gltf(filepath=cockpit)
    root = bpy.data.objects['interior']
    for o in [o for o in root.children_recursive if o.type == 'MESH' and o.data.materials[0].name == 'crew']:
        bpy.data.objects.remove(o)
    parts = people(root, {o.name: o for o in root.children_recursive})
    shade(parts)
    trim(parts)
    util.export_glb(path, objects=[root] + parts, draco=True, quantization=(13, 7, 12))
    for o in parts:
        print(f'[f4] {o.name}: {U.tri_count(o)} tris')


def shade(parts):
    """Folds, fingers and the shade of the cockpit in the crew's vertex colours; cloth and gloves a little greyer than the kit's."""
    sc = bpy.context.scene
    sc.cycles.samples = 48
    sc.cycles.device = 'CPU'                                      # (a small bake, and it must not fail when others fill the graphics memory)
    sc.world.light_settings.distance = .16
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        a = o.data.color_attributes['Color']
        o.data.color_attributes.active_color = o.data.color_attributes.new('ao', 'FLOAT_COLOR', a.domain)
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    eye = Vector(G.to_bl([L.EYE])[0])
    for o in parts:
        # the cloth is laid on as the pilot looks at it (no seams, no points split in the file): v along the limb, u round it
        q = np.array([o.matrix_world @ p.co for p in o.data.vertices])
        to = q.mean(0) - np.array(eye)
        to /= np.linalg.norm(to)
        flat = q - q.mean(0)
        flat -= np.outer(flat @ to, to)
        along = np.linalg.svd(flat, full_matrices=False)[2][0]
        place = np.column_stack([flat @ np.cross(along, to), flat @ along]) / .14
        place -= np.floor(place.min(0))
        who = np.empty(len(o.data.loops), np.int32)
        o.data.loops.foreach_get('vertex_index', who)
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='UVMap').data.foreach_set('uv', place[who].astype(np.float32).ravel())
        c, s = o.data.color_attributes['Color'], o.data.color_attributes['ao']
        v, k = (np.empty(len(c.data) * 4, np.float32) for _ in range(2))
        c.data.foreach_get('color', v)
        s.data.foreach_get('color', k)
        v, k = v.reshape(-1, 4), np.clip(k.reshape(-1, 4)[:, :1], 0, 1)
        if c.domain == 'CORNER':                                  # one shade per point: corners that differ would split it in the file
            k = (np.bincount(who, k[:, 0]) / np.maximum(np.bincount(who), 1))[who][:, None]
        deep = hollows(o.data)
        deep = (deep if c.domain == 'POINT' else deep[who])[:, None]
        grey = v[:, :3] @ np.array([[.2126], [.7152], [.0722]], np.float32)
        tone = .60 if o.name.startswith('hand') else .54 if 'upper' in o.name else .62
        if c.domain == 'POINT':
            at = [o.matrix_world @ p.co for p in o.data.vertices]
        else:
            at = [o.matrix_world @ o.data.vertices[l.vertex_index].co for l in o.data.loops]
        cloth = np.array([noise.noise(p * 22) * .5 + noise.noise(p * 70) * .5 for p in at], np.float32)[:, None]
        v[:, :3] = (v[:, :3] + (grey - v[:, :3]) * .42) * tone * (.12 + .96 * k ** 1.7) * (1 + .16 * cloth) * np.exp(-3.2 * deep)
        c.data.foreach_set('color', v.ravel())
        o.data.color_attributes.remove(o.data.color_attributes['ao'])
        o.data.color_attributes.active_color = o.data.color_attributes['Color']


def cloth(m):
    """Multiplies the cloth of cockpit_art.py into the crew's vertex colours."""
    im = bpy.data.images.load(TEX.replace('.jpg', '_cloth.jpg'))
    im.name = 'f4_cockpit_cloth'
    nt = m.node_tree
    base = nt.nodes['Principled BSDF'].inputs['Base Color']
    tex, mix = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeMix')
    tex.image = im
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    nt.links.new(tex.outputs['Color'], mix.inputs['A'])
    nt.links.new(base.links[0].from_socket, mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], base)


HEAD = [(x, y, z) for x in (-.07, .20) for y in (-.21, .21) for z in (-.17, .14)] + [(-.09, 0, -.04), (.22, 0, 0), (.02, -.24, 0), (.02, .24, 0), (.02, 0, -.20), (.02, 0, .17), (0, 0, 0), (.06, 0, -.06)]


def unseen(md, plates):
    """Splits md into what an eye can see and what it cannot (plates: the artwork, which stands in the way too): the pilot's head turns, leans and is pushed about in the box HEAD (camera.js:
    neck of 10 cm, lean of 11 cm, up to 7 cm of g), so the far sides of bolts and the undersides of plates never come into view."""
    from mathutils.bvhtree import BVHTree
    V = np.asarray(md.verts, float)
    whole = MD(V.copy(), md.faces, list(md.mat)).add(plates)
    tree = BVHTree.FromPolygons([tuple(v) for v in whole.verts], whole.faces)
    eyes = [Vector(L.EYE + np.array(e)) for e in HEAD]
    seen, turned, backs = [], [], []
    for i, f in enumerate(md.faces):
        q = V[list(f)]
        pts = []
        nrm = L.unit(sum(np.cross(q[k] - q[0], q[k + 1] - q[0]) for k in range(1, len(q) - 1)))
        for a, b, c in ((q[0], q[k], q[k + 1]) for k in range(1, len(q) - 1)):
            n = int(np.clip(math.ceil(max(np.linalg.norm(a - b), np.linalg.norm(b - c), np.linalg.norm(c - a)) / .02), 2, 9))
            pts += [(a * (u + .06) + b * (v + .06) + c * (n - u - v + .06)) / (n + .18) for u in range(n + 1) for v in range(n + 1 - u)]
        def free(e, p, off=2e-4):
            d = e - p
            r = d.length
            return tree.ray_cast(p + d * (off / r), d / r, r)[0] is None
        seen.append(any(free(e, Vector(p)) for e in eyes for p in pts))
        if not seen[-1]:
            continue
        # the paint is one-sided: a face looks to where it is seen from (points well inside it, so that no ray starts beyond a neighbour)
        c = q.mean(0)
        inner = [Vector(c + (p - c) * .7) for p in pts]
        n = [sum(free(e, p, 5e-5) for e in eyes if s * float(nrm @ (np.array(e) - c)) > .002 for p in inner) for s in (1, -1)]
        if n[1] > n[0]:
            turned.append(i)
        area = np.linalg.norm(sum(np.cross(q[k] - q[0], q[k + 1] - q[0]) for k in range(1, len(q) - 1))) / 2
        if min(n) > .02 * len(pts) * len(eyes) and area > 5e-5:
            backs.append(i)
    faces, mats = list(md.faces), list(md.mat)
    for i in turned:
        faces[i] = tuple(faces[i])[::-1]
    for i in backs:
        faces.append(tuple(range(len(V), len(V) + len(faces[i]))))
        V = np.concatenate([V, V[list(faces[i])[::-1]]])
        mats.append(mats[i])
        seen.append(True)
    print(f'[f4] cockpit: {len(turned)} faces turned to the pilot, {len(backs)} seen from both sides')
    total = md.tris()
    md = MD(V, faces, mats)
    parts = []
    for want in (True, False):
        faces = [f for f, k in zip(md.faces, seen) if k == want]
        used = np.unique(np.concatenate(faces))
        at = np.zeros(len(V), int)
        at[used] = np.arange(len(used))
        parts.append(MD(V[used], [tuple(at[list(f)]) for f in faces], [m for m, k in zip(md.mat, seen) if k == want]))
    print(f'[f4] cockpit: {parts[1].tris()} of {total} triangles are never in view')
    return parts


def build(path):
    util.reset_scene()
    F = Faces()
    full = art_image(F.height)
    M = materials()
    md = MD()
    dials, covers = instruments(F)
    body, glass, corners = hud()
    for part in (dials, panels(F), body, C.bow(), C.rails(), C.mirrors(F), C.compass(), C.beams(F), C.hood(), C.handles(), C.fittings(), controls_fixed(), seat(F)):
        md.add(part)
    F.sheet('arch')
    md, rest = unseen(md, F.md)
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
    ob = U.mesh_object(md, 'ck_main', M, auto_angle=ROUND, merge=0)
    assert len(ob.data.polygons) == len(md.faces), f'faces lost: {len(md.faces)} -> {len(ob.data.polygons)}'
    a = ob.data.attributes.new('part', 'INT', 'FACE')
    a.data.foreach_set('value', part)
    free = unwrap(ob, F)
    dark = U.mesh_object(rest, 'ck_unseen', M, auto_angle=ROUND, merge=0)      # keeps the light out, is not exported
    bake(ob, full, free, dark)
    bpy.data.objects.remove(dark)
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
        bm = bmesh.new()                                          # neighbours share their points: smaller file, round edges
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-6)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
        bm.to_mesh(o.data)
        bm.free()
        o.data.set_sharp_from_angle(angle=math.radians(ROUND))
        w = o.modifiers.new('weigh', 'WEIGHTED_NORMAL')
        w.keep_sharp = True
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
    S = {'screen_mfd_L': [L.PLATES['mfd'].at(*q, -.0085) for q in rect(x, y, a, a)],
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
    crew = people(root, out)
    shade(crew)
    cloth(crew[0].data.materials[0])
    trim(crew)
    objs = [root] + list(root.children_recursive)
    util.export_glb(path, objects=objs, draco=True, quantization=(13, 7, 12))
    mark(path)
    me = [o for o in objs if o.type == 'MESH']
    print(f'[f4] {path} {os.path.getsize(path)} B, {sum(U.tri_count(o) for o in me)} tris ({U.tri_count(out["ck_main"])} fixed), {len(me)} meshes')
