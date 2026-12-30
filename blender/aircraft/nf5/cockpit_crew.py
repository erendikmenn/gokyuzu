"""The pilot in the detailed cockpit. The shape of the gloves and boots comes from the shared kit (blender/common/crew_kit.py);
the suit, the anti-g trousers, the vest with its harness and the seams of the gloves are tailored here (cockpit_cloth.py).
Added after the bake (build.py cockpit()), so it can change without a new bake. Points in the cockpit's frame (s aft, y right,
z up); the shoulders stay behind the eye, out of the view ahead.
The anti-g trousers are an estimate: usual in fighters of this load factor, not seen on a photograph of the team."""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import cockpit as CK
import cockpit_cloth as CC
import geom as G
from cockpit_base import CON_IN, FLOOR_Z, rim, sill, spots
from cockpit_layout import CONSOLE_Z
from cockpit_cloth import Limb, Piece, smooth
from cockpit_view import Glances


def _at(s, y, z):
    return G.bl(s + CK.DS, y, z + CK.DZ)


STICK = (5.307, 0.0, 1.852)                  # the middle of the grip, which leans 10 degrees aft
THROTTLE = (5.330, -0.2995, 1.870)
# The right forearm lies on the thigh, the elbow outboard of it: legs apart round the stick, thighs low
ELBOW = {'R': (5.562, 0.232, 1.985), 'L': (5.585, -0.330, 1.905)}
SHOULDER = {'R': (0.222, 5.850, 2.040), 'L': (0.208, 5.840, 2.022)}
HIP = 0.122, 5.780, 1.728
KNEE = 0.196, 5.385, 1.832
BALL = 0.157, 5.012, 1.530
TOES = 0.95
# Height of the collar and of the lid in the trunk along the back [m]: the near plane of the camera (5 cm) must pass above the first at 1 g
# and above the second at full load, wherever the pilot looks (cockpit_view.py)
NECK, LID = 0.430, 0.372


def coarse(bm, faces):
    """Fewer triangles where the cloth comes into view only under load: its small facets join up, the outline stays."""
    edges = [e for e in {e for f in faces for e in f.edges} if len(e.link_faces) == 2 and all(f in faces for f in e.link_faces)]
    verts = [v for v in {v for f in faces for v in f.verts} if v.link_faces and all(f in faces for f in v.link_faces)]
    if edges:
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(40), use_dissolve_boundaries=False, verts=verts, edges=edges, delimit=set())


def trim(root, eye):
    """Drops what no look of the pilot can show (cockpit_view.py): faces that point away, and on the parts that keep still also those
    hidden by other still parts (cloth below pockets and belts, the back against the seat, the cushion under the legs). `slack` allows
    for the turn of a part that moves with a control (sine of the angle). Small faces of the cockpit that come into view only
    where the load pushes the head into the shoulders stay out: they lie on larger ones."""
    from mathutils.bvhtree import BVHTree
    look = Glances(eye)
    crew = [o for o in root.children_recursive if o.type == 'MESH' and o.data.materials and o.data.materials[0].name == 'crew']
    still = [o for o in crew if o.name.startswith('crew_')]
    V, F = [], []
    main = next(o for o in root.children_recursive if o.type == 'MESH' and o.name == 'ck_main')
    still.append(main)
    for ob in still:
        k = len(V)
        V += [ob.matrix_world @ v.co for v in ob.data.vertices]
        F += [[i + k for i in p.vertices] for p in ob.data.polygons]
    tree = BVHTree.FromPolygons(V, F)
    before = after = loaded = 0
    for ob in crew + [main]:
        slack = 0.0 if ob in still else 0.40
        turn, at = ob.matrix_world.to_quaternion(), ob.matrix_world
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        away, rare = [], set()
        for f in bm.faces:
            n, c = turn @ f.normal, at @ f.calc_center_median()
            which = look.facing(c, n, slack)
            seen = 2 if len(which) else 0
            lids = ob is not main and f.calc_area() > 16e-4                # often only a corner of these can be seen: they stay whole
            if seen and ob in still and not lids:
                seen = look.sees(tree, spots(c, [at @ v.co for v in f.verts]), n, which)
                if seen == 1:
                    seen = ob is not main or f.calc_area() > 15e-4
                    loaded += bool(seen)
                    if seen and ob is not main:
                        rare.add(f)
            if not seen:
                away.append(f)
        before += len(bm.faces)
        coarse(bm, rare)
        bmesh.ops.delete(bm, geom=away, context='FACES')
        after += len(bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
    print('crew: %d of %d faces of pilot and cockpit can be seen, %d of them only under load' % (after, before, loaded))


# linear colours. The red of the team's flight suit is that of the pilot seen from outside (photograph of 71-3046, docs/aircraft/
# akrobasi.md), a little deeper because the light in here is baked separately.
RED, RED_SEAM = (0.106, 0.0108, 0.0122), (0.040, 0.0048, 0.0056)
SAGE, SAGE_SEAM, SAGE_EDGE = (0.066, 0.076, 0.048), (0.024, 0.029, 0.018), (0.110, 0.122, 0.080)
STRAP, STRAP_SEAM = (0.165, 0.152, 0.098), (0.070, 0.064, 0.042)
SHIRT = (0.0150, 0.0062, 0.0064)
BLACK, STEEL, BRASS = (0.014, 0.015, 0.015), (0.330, 0.340, 0.345), (0.330, 0.250, 0.110)
GLOVE, PALM, GLOVE_SEAM = (0.052, 0.060, 0.042), (0.040, 0.038, 0.033), (0.025, 0.028, 0.021)
PAPER, INK = (0.430, 0.418, 0.360), (0.030, 0.032, 0.034)

# Joints of the kit's gloves in the frame of the grip (x right, y ahead, z up), from grasp() in tools/assets/crew/hand.mjs
JOINTS = {
    'stick': dict(wrist=(.038, -.066, -.0064), elbow=(.100, -.990, -.100), ahead=(.1002, .982, .1603), back=(.9775, -.1272, .1681), side=(-.1854, -.1399, .9727),
                  fingers=(((.0451, .0192, .0350), (.0101, .0491, .0340), (-.0154, .0429, .0277)), ((.0512, .0248, .0154), (.0040, .0396, .0085), (-.0263, .0366, .0023)),
                           ((.0514, .0212, -.0062), (.0090, .0379, -.0125), (-.0195, .0406, -.0174)), ((.0458, .0149, -.0261), (.0146, .0341, -.0312), (-.0060, .0410, -.0347))),
                  thumb=((.0295, -.0483, .0151), (.0021, -.0436, .0518), (-.0293, -.0352, .0618), (-.0315, -.0118, .0663))),
    'throttle': dict(wrist=(-.005, -.0687, .0605), elbow=(-.0797, -.9966, .0199), ahead=(-.0602, .9931, -.1003), back=(-.1024, .0938, .9903), side=(.9929, .0699, .0961),
                     fingers=(((.0160, .0238, .0570), (.0185, .0578, .0260), (.0213, .0557, -.0007)), ((-.0053, .0255, .0566), (-.0045, .0618, .0222), (-.0012, .0562, -.0081)),
                              ((-.0249, .0169, .0524), (-.0273, .0554, .0274), (-.0246, .0547, -.0015)), ((-.0408, .0050, .0438), (-.0426, .0271, .0142), (-.0417, .0318, -.0073))),
                     thumb=((.0143, -.0481, .0535), (.0459, -.0204, .0348), (.0459, .0079, .0159), (.0439, .0292, .0049))),
}


def upright(start, end, up=(0, 0, 1)):
    """Frame of a limb that points anywhere: +Y along it, +Z as far up as it goes."""
    y = (Vector(end) - Vector(start)).normalized()
    z = (Vector(up) - y * y.dot(Vector(up))).normalized()
    M = Matrix((y.cross(z), y, z)).transposed().to_4x4()
    M.translation = Vector(start)
    return M


def dress(ob, piece):
    """The tailored mesh takes the place of the kit's, in the same node."""
    old, name = ob.data, ob.data.name
    ob.data = piece.mesh(name + '_cut')
    ob.data.materials.append(material())
    bpy.data.meshes.remove(old)
    ob.data.name = name


def forearm(side, L):
    p = Piece()
    s = 1 if side == 'R' else -1
    k = L / 0.27
    cloth = Limb([(-.05, .050, .047, .047, 0, 0), (.04, .055, .051, .051, 0, 0), (.20, .060, .054, .054, 0, 0), (.42, .056, .050, .050, 0, 0), (.62, .050, .045, .045, 0, 0), (.80, .0455, .040, .040, 0, 0),
                  (.90, .0435, .037, .037, 0, 0), (1.0, .0415, .035, .035, 0, 0)], L,
                 [(.055 * k, .016, 5, .0050, .0085), (.090 * k, .022, 6, .0046, .0075), (.150 * k, .025, 5, .0034, .0070), (.205 * k, .014, 6, .0036, .0055)], 11 if side == 'R' else 23, calm=(0.020, 0.070), sewn=(-s,))
    end = L - 0.026
    cloth.cover(p, RED, -0.012, end, 22, 28)
    # sleeve seam with its two rows of stitches, a welt at the elbow
    cloth.seam(p, [(-s * 1.0, -0.010), (-s * 1.0, end - 0.030)], np.array(RED) * 0.72, 0.0022)
    cloth.seam(p, [(-s * 0.93, -0.010), (-s * 0.93, end - 0.030)], RED_SEAM, 0.0009)
    # cuff: turned hem, hook-and-loop tab
    cloth.ring(p, end - 0.030, end, 0.0022, np.array(RED) * 0.82)
    cloth.seam(p, [(a, end - 0.026) for a in np.linspace(-3.1, 3.1, 24)], RED_SEAM, 0.0008, 0.0022)
    cloth.patch(p, s * 0.15, s * 1.45, end - 0.027, end - 0.004, 0.0048, RED_SEAM, 7, 3, 0, np.array(RED) * 1.2)
    # dark inside of the cuff, knitted wrist of the glove
    a = np.arange(20) * CC.TAU / 20 - math.pi
    ring = lambda y, r: np.stack([r * np.sin(a), np.full(20, y), r * .93 * np.cos(a)], -1)                       # noqa: E731
    p.grid(np.array([ring(end, .041), ring(end, .036), ring(end - .03, .033)]), BLACK, lambda c, j: (c * .01, j * .01), wrap=True)
    # the glove's own gauntlet: padded, with two ribs, wide enough to fill the sleeve
    rows = [(L - .062, .0330), (L - .030, .0335), (L - .024, .0352), (L - .018, .0338), (L - .012, .0352), (L - .006, .0335), (L + .001, .0325), (L + .008, .0275), (L + .015, .0170), (L + .019, .0006)]
    p.grid(np.array([ring(y, r) for y, r in rows]), np.array(GLOVE) * np.array([.7, .75, 1.0, .55, 1.0, .6, .8, .7, .6, .5])[:, None, None] * np.ones((1, 20, 1)), lambda c, j: (c * .008, rows[j][0]), wrap=True)
    if side == 'L':
        watch(p, cloth, end - 0.050)
    return p


def watch(p, cloth, y):
    """Worn over the sleeve: strap, steel case, black dial with its marks."""
    cloth.ring(p, y - 0.011, y + 0.011, 0.0030, BLACK, 26, True)
    c = cloth.at(0.05, y, 0.0, False)
    axes = cloth.axes(0.05, y)
    F, R, N = [v / np.linalg.norm(v) for v in axes]
    a = np.arange(24) * CC.TAU / 24
    disc = lambda r, h: c + r * (np.cos(a)[:, None] * R + np.sin(a)[:, None] * F) + N * h                         # noqa: E731
    p.grid(np.array([disc(.0205, .000), disc(.0212, .006), disc(.0205, .0105), disc(.0178, .0118), disc(.0172, .0108)]), STEEL, lambda q, j: (q * .005, j * .003), wrap=True)
    p.add(disc(.0174, .0109), BLACK, [tuple(range(24))], [(0, 0)] * 24)
    for k in range(12):
        t = k * CC.TAU / 12
        d = R * math.sin(t) + F * math.cos(t)
        p.tab(c + d * .0142 + N * .0116, (.0040 if k % 3 == 0 else .0024, .0013), (d, np.cross(N, d), N), (.55, .62, .52))
    for t, l, w in ((5.25, .0085, .0017), (0.95, .0125, .0012)):
        d = R * math.sin(t) + F * math.cos(t)
        p.tab(c + d * l / 2 + N * .0121, (l, w), (d, np.cross(N, d), N), (.62, .66, .58))
    p.box(c + R * .0230 + N * .005, (.004, .005, .005), (R, F, N), STEEL)


def upper(side, L):
    p = Piece()
    s = 1 if side == 'R' else -1
    cloth = Limb([(-.17, .067, .064, .064, 0, 0), (-.04, .068, .065, .065, 0, 0), (.10, .070, .067, .067, 0, 0), (.40, .072, .070, .070, 0, 0), (.75, .080, .080, .080, 0, 0), (1.00, .082, .080, .084, 0, 0), (1.12, .074, .068, .078, 0, 0), (1.24, .052, .040, .050, 0, -.006), (1.31, .002, .002, .002, 0, -.016)], L,
                 [(.012, .018, 7, .0066, .0090), (.070, .020, 5, .0052, .0085), (.150, .035, 5, .0036, .0120), (.215, .025, 6, .0046, .0190), (.285, .025, 6, .0050, .0210)], 31 if side == 'R' else 47, 0.0022, calm=(-0.010, 0.040), sewn=(s * 1.2,))
    cloth.cover(p, RED, -0.048, L * 1.31, 24, 36)
    # what the camera shows inside when it cuts the shoulder open (core)
    p.grid(np.array([[(-w, y, -0.004), (w, y, -0.004)] for y, w in ((L * .45, .066), (L * .80, .075), (L * 1.08, .072), (L * 1.24, .046))]), np.array(RED) * 0.8, lambda q, j: (q * .13, j * .1))
    cloth.seam(p, [(s * 1.18, -0.046), (s * 1.18, L * 0.90)], np.array(RED) * 0.72, 0.0024)
    cloth.seam(p, [(s * 1.25, -0.046), (s * 1.25, L * 0.90)], RED_SEAM, 0.0010)
    cloth.seam(p, [(-3.1, -0.043), (0, -0.043), (3.1, -0.043)], np.array(RED) * 0.62, 0.0022)               # hem over the forearm
    # armhole
    ring = np.linspace(-math.pi, math.pi, 73)[:-1]
    for y, r, colour in ((L * 0.93, 0.0030, np.array(RED) * 0.72), (L * 0.93 - 0.009, 0.0011, RED_SEAM)):
        p.cord(cloth.at(ring, np.full(72, y), 0.0012), r, colour, 4, True)
    # reinforced elbow
    cloth.seam(p, [(-2.4, 0.052), (-1.2, 0.040), (0, 0.036), (1.2, 0.040), (2.4, 0.052)], RED_SEAM, 0.0010)
    # pencil pocket (left), zipped pocket (right)
    a = -s * 0.10
    if side == 'L':
        cloth.patch(p, a - 0.42, a + 0.42, 0.060, 0.178, 0.0036, np.array(RED) * 0.92, 7, 9, 0.0030, RED_SEAM)
        for k in (-0.14, 0.14):
            cloth.seam(p, [(a + k, 0.066), (a + k, 0.172)], RED_SEAM, 0.0010, 0.0056)
        cloth.patch(p, a - 0.44, a + 0.44, 0.158, 0.186, 0.0078, np.array(RED) * 0.78, 7, 3, 0.0010, RED_SEAM)
        for k, colour in ((-0.24, BLACK), (0.02, STEEL)):
            q = [cloth.at(a + k, y, 0.0100, False) for y in (0.148, 0.200, 0.214)]
            p.cord([q[0], q[1]], 0.0042, colour, 8)
            p.cord([q[1], q[2]], 0.0024, STEEL, 6)
    else:
        on = cloth.patch(p, a - 0.45, a + 0.45, 0.050, 0.170, 0.0030, np.array(RED) * 0.93, 7, 9, 0.0034, RED_SEAM)
        zipper(p, cloth, [(a - 0.26, 0.062), (a + 0.12, 0.158)], on, 0.0021)
    return p


def zipper(p, cloth, path, lift, r=0.0030):
    """`lift` over the cut of the cloth, or the height of the pocket it is sewn on: lift(angle, y)."""
    if callable(lift):
        on, lift = lift, lambda a, y: on(a, y) + 0.0030                # (the pocket's flat facets rise above its curve: the zip sank into them)
    else:
        flat, lift = lift, lambda a, y: flat
    (a0, y0), (a1, y1) = path
    n = max(8, int(math.hypot(y1 - y0, (a1 - a0) * 0.06) / 0.0040))
    cloth.seam(p, path, BLACK, r, lambda a, y: lift(a, y) - 0.0014)
    for i in range(n):
        u = (i + 0.5) / n
        A = cloth.axes(a0 + (a1 - a0) * u, y0 + (y1 - y0) * u)
        p.tab(cloth.at(a0 + (a1 - a0) * u, y0 + (y1 - y0) * u, lift(a0 + (a1 - a0) * u, y0 + (y1 - y0) * u) + r + 0.0002, False), (0.0017, 0.0036), A, np.array(BRASS) * 0.42)
    A = cloth.axes(a1, y1)
    p.box(cloth.at(a1, y1, lift(a1, y1) + r, False), (0.009, 0.0062, 0.0034), A, np.array(BRASS) * 0.55)
    p.box(cloth.at(a1 + 0.02, y1 - 0.009, lift(a1, y1) + r + 0.0006, False), (0.012, 0.0036, 0.0014), A, np.array(BRASS) * 0.40)


def thigh(side, L):
    """Red suit with the anti-g trousers over it: cut out at the knee, laced on the outside, zip on the inside."""
    p = Piece()
    s = 1 if side == 'R' else -1
    k = L / 0.43
    knee = L - 0.055
    cloth = Limb([(-.04, .092, .086, .074, 0, 0), (.0, .096, .088, .074, 0, 0), (.25, .095, .087, .070, 0, 0), (.50, .088, .083, .066, 0, 0), (.72, .079, .077, .064, 0, 0), (.86, .074, .074, .068, 0, 0),
                  (.98, .073, .074, .082, 0, 0), (1.08, .070, .066, .096, 0, -.004), (1.17, .058, .046, .096, 0, -.012), (1.24, .034, .018, .080, 0, -.022), (1.27, .004, .002, .004, 0, -.050)], L,
                 [(.050 * k, .025, 6, .0056, .0110), (.150 * k, .035, 5, .0036, .0100), (.260 * k, .030, 5, .0036, .0085), (.330 * k, .016, 8, .0062, .0085), (.400 * k, .020, 7, .0052, .0080)], 61 if side == 'R' else 83, 0.0018, sewn=(-0.40, 0.40))
    edge = lambda a: knee - 0.058 - 0.030 * np.cos(np.asarray(a) - s * 0.15)                                      # noqa: E731

    def tint(A, Y, C):
        over = Y < edge(A)
        C = np.where(over[..., None], np.array(SAGE), C)
        return C, 0.0034 * smooth(0.004, -0.002, Y - edge(A))
    cloth.cover(p, RED, -0.02, L * 1.27, 28, 46, tint=tint)
    ring = np.linspace(-math.pi, math.pi, 41)[:-1]
    p.cord(cloth.at(ring, edge(ring) + 0.001, 0.0030), 0.0036, SAGE_SEAM, 6, True)
    cloth.seam(p, [(a, float(edge(a)) - 0.011) for a in np.linspace(-3.1, 3.1, 40)], SAGE_SEAM, 0.0009)
    # knee: darts of the suit
    for q in (-0.42, 0.42):
        cloth.seam(p, [(q, float(edge(q)) + 0.006), (q * 0.93, L * 1.12)], np.array(RED) * 0.62, 0.0017)
        cloth.seam(p, [(q * 1.13, float(edge(q)) + 0.006), (q * 1.06, L * 1.12)], np.array(RED) * 0.5, 0.0008)
    # bladder panel on top, its welded edge
    for q in (-0.62, 0.62):
        cloth.seam(p, [(q, 0.0), (q, float(edge(q)) - 0.012)], SAGE_SEAM, 0.0012)
        cloth.seam(p, [(q * 1.09, 0.0), (q * 1.09, float(edge(q)) - 0.012)], SAGE_EDGE, 0.0007)
    lacing(p, cloth, s * 1.10, 0.030, float(edge(s * 1.10)) - 0.022)
    zipper(p, cloth, [(-s * 1.12, 0.020), (-s * 1.02, float(edge(1.0)) - 0.020)], 0.0052)
    if side == 'R':
        # cargo pocket with its flap, a torch clipped in the corner
        cloth.patch(p, -0.56, 0.56, 0.085, 0.262, 0.0052, np.array(SAGE) * 1.04, 9, 11, 0.0085, SAGE_SEAM)
        cloth.patch(p, -0.60, 0.60, 0.216, 0.272, 0.0118, np.array(SAGE) * 1.16, 9, 5, 0.0030, SAGE_SEAM)
        for q in (-0.34, 0.34):
            A = cloth.axes(q, 0.230)
            c = cloth.at(q, 0.228, 0.0150, False)
            t = np.arange(10) * CC.TAU / 10
            A = [v / np.linalg.norm(v) for v in A]
            snap = lambda r, h: c + r * (np.cos(t)[:, None] * A[1] + np.sin(t)[:, None] * A[0]) + A[2] * h        # noqa: E731
            p.grid(np.array([snap(.0066, 0), snap(.0062, .0018), snap(.0030, .0026), snap(.0004, .0020)]), BRASS, lambda c_, j: (c_ * .003, j * .003), wrap=True)
    else:
        kneeboard(p, cloth)
    return p


def lacing(p, cloth, a, y0, y1):
    """Two rows of eyelets with a crossed cord over a dark gap."""
    cloth.patch(p, a - 0.17, a + 0.17, y0 - 0.010, y1 + 0.010, 0.0042, np.array(SAGE_SEAM) * 0.7, 3, 9)
    n = max(4, int((y1 - y0) / 0.019))
    left, right = [], []
    for i in range(n):
        y = y0 + (y1 - y0) * i / (n - 1)
        for q, row in ((a - 0.20, left), (a + 0.20, right)):
            row.append(cloth.at(q, y, 0.0062, False))
            A = cloth.axes(q, y)
            p.tab(cloth.at(q, y, 0.0056, False), (0.0066, 0.0066), A, STEEL, 0.0024)
    for i in range(n - 1):
        for u, v, up in ((left[i], right[i + 1], .0018), (right[i], left[i + 1], .0030)):
            mid = (u + v) / 2
            A = cloth.axes(a, y0 + (y1 - y0) * (i + .5) / (n - 1))
            p.cord([u, mid + A[2] / np.linalg.norm(A[2]) * up, v], 0.0016, SAGE_EDGE, 4)


def kneeboard(p, cloth):
    """Clipboard strapped to the left thigh: card with the lines of the display, clip, pencil."""
    y0, y1, w = 0.120, 0.262, 0.100
    mid = (y0 + y1) / 2
    A = [v / np.linalg.norm(v) for v in cloth.axes(0.0, mid)]
    A[0] = cloth.at(0, y1, 0, False) - cloth.at(0, y0, 0, False)
    A[0] = A[0] / np.linalg.norm(A[0])
    A[2] = np.cross(A[1], A[0])
    A[2] = A[2] / np.linalg.norm(A[2]) * np.sign(np.dot(A[2], cloth.axes(0, mid)[2]))
    c = cloth.at(0.0, mid, 0.0145, False)
    at = lambda u, v, h: c + A[0] * u + A[1] * v + A[2] * h                                                       # noqa: E731
    cloth.ring(p, y0 + 0.030, y0 + 0.062, 0.0052, BLACK, 30, True)
    cloth.ring(p, y1 - 0.052, y1 - 0.020, 0.0052, BLACK, 30, True)
    p.box(at(0, 0, -0.004), (y1 - y0 + .006, w + .006, .010), A, np.array(BLACK) * 1.6, 0.4)
    p.box(at(0, 0, 0.0022), (y1 - y0, w, .0030), A, (0.105, 0.112, 0.112), 0.6)
    p.box(at(-0.004, 0, 0.0042), (y1 - y0 - .024, w - .014, .0012), A, PAPER, 0.3)
    p.box(at(-0.012, 0.002, 0.0050), (y1 - y0 - .036, w - .018, .0008), A, np.array(PAPER) * 1.12, 0.3)
    rng = np.random.default_rng(4)
    for i in range(9):
        u = 0.036 - 0.0108 * i
        if i == 0:
            p.tab(at(u, 0, 0.0058), (.0050, .056), A, (0.30, 0.03, 0.025))
            continue
        p.tab(at(u, -0.034, 0.0058), (.0044, .0044), A, INK)
        x = -0.026
        while x < 0.034:
            l = float(rng.uniform(.006, .017))
            p.tab(at(u, x + l / 2, 0.0058), (.0024, l), A, INK)
            x += l + .003
    p.box(at((y1 - y0) / 2 - .008, 0, .0066), (.014, .060, .0060), A, STEEL, 0.4)
    p.cord([at((y1 - y0) / 2 - .003, -.026, .0110), at((y1 - y0) / 2 - .003, .026, .0110)], .0034, STEEL, 8)
    p.cord([at(-.058, w / 2 - .003, .0070), at(.040, w / 2 - .003, .0070)], .0034, (.30, .20, .03), 6)
    p.cord([at(.040, w / 2 - .003, .0070), at(.052, w / 2 - .003, .0070)], .0022, (.38, .29, .17), 6)


def shin(side, L):
    p = Piece()
    cloth = Limb([(-.05, .064, .068, .064, 0, 0), (.10, .069, .072, .068, 0, 0), (.35, .069, .069, .069, 0, 0), (.65, .063, .062, .062, 0, 0), (.90, .060, .061, .061, 0, 0), (1.0, .053, .053, .053, 0, 0)], L,
                 [(.05, .02, 5, .005, .009), (.16, .04, 5, .004, .009), (.29, .03, 7, .005, .008)], 101 if side == 'R' else 117)

    def tint(A, Y, C):
        over = (Y > 0.085) & (Y < L * 0.86)
        return np.where(over[..., None], np.array(SAGE), C), 0.0030 * over
    cloth.cover(p, RED, -0.02, L * 0.98, 14, 13, tint=tint)
    return p


def torso():
    """Vest and harness over the red suit, down to the lap belt; the pilot sees it when he looks at his lap."""
    p = Piece()
    cloth = Limb([(-.06, .172, .118, .10, 0, 0), (.06, .178, .128, .10, 0, 0), (.24, .172, .126, .10, 0, 0), (.50, .172, .122, .10, 0, 0), (.74, .182, .126, .10, 0, 0), (.90, .166, .100, .10, 0, 0), (.945, .122, .079, .09, 0, 0), (.970, .088, .064, .07, 0, 0), (.990, .074, .056, .06, 0, 0), (1.05, .072, .056, .06, 0, 0)], 0.45,
                 [(.05, .02, 7, .006, .012), (.16, .04, 6, .005, .012), (.30, .05, 6, .005, .012)], 211, 0.0018)
    cloth.cover(p, RED, -0.03, NECK, 26, 22)
    top = lambda a: 0.392 - 0.050 * np.cos(np.asarray(a) * 2.2) ** 2                                             # noqa: E731
    a, v = np.meshgrid(np.linspace(-1.5, 1.5, 23), np.linspace(0, 1, 17))
    y = 0.062 + (top(a) - 0.062) * v
    rim = np.maximum(np.abs(a) / 1.5, np.abs(v * 2 - 1)) > 0.999
    C = np.array(SAGE) * (1 + np.clip(cloth.fold(a, y) / 0.0055, -0.6, 0.3))[..., None] * np.where(rim, 0.4, 0.95)[..., None]
    p.grid(cloth.at(a, y, np.where(rim, -0.001, 0.0062)), C, lambda q, j: (q * 0.023, j * 0.020))
    edge = np.r_[np.column_stack([np.full(10, -1.5), np.linspace(.064, float(top(1.5)), 10)]), np.column_stack([np.linspace(-1.5, 1.5, 30), top(np.linspace(-1.5, 1.5, 30))]), np.column_stack([np.full(10, 1.5), np.linspace(float(top(1.5)), .064, 10)])]
    p.cord(cloth.at(edge[:, 0], edge[:, 1], 0.0050), 0.0038, SAGE_SEAM, 5)
    zipper(p, cloth, [(0.0, 0.085), (0.0, 0.330)], 0.0075)
    for s in (-1, 1):
        cloth.patch(p, s * 0.62, s * 1.18, 0.110, 0.205, 0.0100, np.array(SAGE) * 1.05, 7, 7, 0.0090, SAGE_SEAM)
        cloth.patch(p, s * 0.60, s * 1.20, 0.178, 0.214, 0.0180, np.array(SAGE) * 1.18, 7, 3, 0.0030, SAGE_SEAM)
        # shoulder harness down to the buckle
        rows = [(s * 0.62, 0.345), (s * 0.56, 0.310), (s * 0.44, 0.250), (s * 0.34, 0.180), (s * 0.16, 0.085), (s * 0.05, 0.045)]
        strap(p, cloth, rows, 0.021, 0.0125)
        # lap belt
        strap(p, cloth, [(s * 1.75, -0.030), (s * 1.30, 0.000), (s * 0.80, 0.022), (s * 0.12, 0.030)], 0.024, 0.0175)
        A = cloth.axes(s * 0.62, 0.026)
        p.box(cloth.at(s * 0.62, 0.026, 0.0215, False), (.060, .026, .006), A, STEEL, .3)
    # folded collar all round, closed inside by the shirt
    front = np.linspace(-math.pi, math.pi, 30, endpoint=False)
    rows, tone = [], []
    for y, lift, k in ((-.004, .000, .4), (-.002, .0095, .75), (.010, .0140, .95), (.021, .0110, 1.0), (.024, .0050, .85), (.019, -.0040, .35), (.008, -.0120, .12)):
        rows.append(cloth.at(front, np.full(30, NECK + y) - 0.012 * np.exp(-(front / 0.35) ** 2), lift, False))
        tone.append(np.tile(np.array(RED) * k, (30, 1)))
    middle = rows[-1].mean(0)
    rows.append(middle + (rows[6] - middle) * 0.80 - np.array([0, 0.002, 0]))
    tone.append(np.tile(np.array(SHIRT), (30, 1)))
    p.grid(np.array(rows), np.array(tone), lambda q, j: (q * .014, j * .012), wrap=True)
    lid(p, rows[-1], SHIRT)
    core(p, cloth, LID)
    A = [v / np.linalg.norm(v) for v in cloth.axes(0, 0.034)]
    c = cloth.at(0, 0.034, 0.0240, False)
    t = np.arange(20) * CC.TAU / 20
    disc = lambda r, h: c + r * (np.cos(t)[:, None] * A[1] + np.sin(t)[:, None] * A[0]) + A[2] * h                # noqa: E731
    p.grid(np.array([disc(.033, -.006), disc(.034, .004), disc(.031, .008), disc(.024, .0085), disc(.023, .012), disc(.019, .0135), disc(.0005, .0135)]), np.array(STEEL) * .8, lambda q, j: (q * .008, j * .006), wrap=True)
    p.box(c + A[2] * .0145, (.006, .034, .004), A, (.34, .035, .02), .3)
    return p


def lid(p, ring, tone):
    """Closes a ring of points, straight across from one side to the other: without a point in the middle nothing can stay open there."""
    half = len(ring) // 2
    p.grid(np.array([ring[:half], ring[:half - 1:-1]]), np.array(tone), lambda q, j: (q * .02, j * .1))


def core(p, cloth, y):
    """The body is hollow. Under load the head comes so low that the camera cuts the shoulders open: a lid of the same red closes
    the trunk below that cut."""
    a = np.linspace(-math.pi, math.pi, 14, endpoint=False)
    lid(p, cloth.at(a, np.full(14, y), -0.001), np.array(RED) * 0.8)


def tray():
    """Dark sheets under the consoles' lids, below and behind the seat, in front of the pedals and behind the forward side walls. What
    is left open between the modules of the consoles, the seat and the walls is a few millimetres wide and falls between the points
    trim() looks at, so these are added after it, like the seal of the canopy."""
    p = Piece()
    sheet = lambda rows, flip: p.grid(np.array(rows), BLACK, lambda q, j: (0.0, 0.0), flip=flip)                 # noqa: E731
    for s in (-1, 1):
        for z, inner, wall, S in ((CONSOLE_Z - 0.0015, CON_IN + 0.001, 0.010, (4.93, 5.60, 6.20)), (1.585, CON_IN + 0.003, -0.015, (5.15, 5.50))):
            sheet([[_at(q, s * inner, z), _at(q, s * (rim(q)[0] + wall), z)] for q in S], s > 0)
        sheet([[_at(q, s * (rim(q)[0] + 0.008), z) for z in (CONSOLE_Z, rim(q)[1] - 0.020)] for q in (4.20, 4.60, 5.02)], s < 0)
    sheet([[_at(q, y * (rim(q)[0] - 0.015), 1.585) for y in (-1, 1)] for q in (5.50, 6.21)], True)              # below the seat
    w, top = sill(6.43)
    sheet([[_at(6.43, y, z) for y in (-w + 0.013, w - 0.013)] for z in (FLOOR_Z, top - 0.004)], True)
    sheet([[_at(q, y, FLOOR_Z - 0.002) for y in (-0.35, 0.35)] for q in (4.17, 5.00)], True)
    # seal behind the rear edge of the canopy: a few millimetres of sky showed over the headrest between its lining and the spine
    edge = lambda k: G.canopy_rear(G.col_v(k)) + 0.006                                                           # noqa: E731
    sheet([[_at(q - G.CK_DS, y, z - G.CK_DZ) for q, y, z in G.canopy_rows((edge, edge), lift=-d)[0]] for d in (0.030, 0.002)], True)
    return p


def yoke():
    """Shoulder pads of the vest and the harness over them, from the chest to the seat back (points in the cockpit's frame)."""
    p = Piece()
    for s in (-1, 1):
        path = np.array([(5.676, .118, 1.945), (5.694, .124, 2.000), (5.728, .131, 2.055), (5.776, .134, 2.092), (5.826, .132, 2.100), (5.868, .124, 2.088), (5.900, .114, 2.050)])
        P = np.array([_at(q[0], s * q[1], q[2]) for q in path])
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        u = np.linspace(0, d[-1], 19)
        P = np.column_stack([G.pchip(d, P[:, k], u) for k in range(3)])
        T = np.gradient(P, axis=0)
        T /= np.linalg.norm(T, axis=1)[:, None]
        W = np.cross(np.array([1.0, 0, 0]), T)                                                # out of the shoulder
        N = W / np.linalg.norm(W, axis=1)[:, None]
        N *= np.sign(N[:, 2].sum())
        A = np.cross(N, T)
        A /= np.linalg.norm(A, axis=1)[:, None]

        def band(profile, colours):
            rows = np.array([[c + a * x + n * h - n * abs(x) ** 2 * 5.0 for x, h in profile] for c, a, n in zip(P, A, N)])
            C = np.tile(np.array(colours), (len(P), 1, 1))
            m = len(profile) // 2 - 1                                                         # the flat in the middle
            inward = np.dot(np.cross(rows[1, m] - rows[0, m], rows[0, m + 1] - rows[0, m]), N[0]) < 0
            p.grid(rows, C, lambda q, j: (q * .012, j * .017), flip=not inward)
        g = np.array(SAGE)
        band([(-.056, -.020), (-.054, .004), (-.047, .011), (-.044, .0095), (-.022, .0135), (.022, .0135), (.044, .0095), (.047, .011), (.054, .004), (.056, -.020)],
             [g * .3, g * .8, g * 1.1, g * .55, g, g, g * .55, g * 1.1, g * .8, g * .3])
        w = np.array(STRAP)
        band([(-.0225, .012), (-.0225, .0165), (-.0195, .0178), (-.0165, .0170), (.0165, .0170), (.0195, .0178), (.0225, .0165), (.0225, .012)],
             [w * .4, w * .7, w * 1.1, w * .9, w * .9, w * 1.1, w * .7, w * .4])
        i = 6
        ax = (T[i], A[i], N[i])
        p.box(P[i] + N[i] * .0185, (.032, .056, .0050), ax, np.array(STEEL) * .62, .3)
        p.box(P[i] + N[i] * .0215 + T[i] * .006, (.008, .046, .0050), ax, np.array(STEEL) * .40, .3)
        p.box(P[i] + N[i] * .0205 - T[i] * .012, (.008, .046, .0030), ax, STRAP_SEAM, .3)
    return p


def strap(p, cloth, path, half, lift):
    """Webbing laid over the vest: flat, with a stitched edge."""
    P = np.array([cloth.at(a, y, 0, False) for a, y in path])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    u = np.linspace(0, d[-1], int(d[-1] / .016) + 2)
    a, y = np.interp(u, d, [q[0] for q in path]), np.interp(u, d, [q[1] for q in path])
    rows = []
    for i in range(len(u)):
        c, n = cloth.at(a[i], y[i], lift, False), cloth.axes(a[i], y[i])[2]
        j, k = max(i - 1, 0), min(i + 1, len(u) - 1)
        t = cloth.at(a[k], y[k], lift, False) - cloth.at(a[j], y[j], lift, False)
        w = np.cross(t, n)
        w /= np.linalg.norm(w)
        n = n / np.linalg.norm(n)
        rows.append([c - w * half - n * .004, c - w * half, c - w * half * .86 + n * .0012, c + w * half * .86 + n * .0012, c + w * half, c + w * half - n * .004])
    C = np.tile(np.array(STRAP), (len(rows), 6, 1))
    C[:, [0, 1, 4, 5]] *= .55
    p.grid(np.array(rows), C, lambda q, j: (q * .012, j * .016))


def glove(ob, grip):
    """New colours for the kit's hand, seams on its back, knuckle pads and the wrist strap, joined to it."""
    me = ob.data
    paint = me.color_attributes['Color']
    c = np.empty(len(paint.data) * 4, np.float32)
    paint.data.foreach_get('color', c)
    c = c.reshape(-1, 4)
    palm = c[:, 1] < c[:, 0] * 1.15
    shade = np.where(palm, c[:, 1] / 0.2122, c[:, 1] / 0.0976)
    J = JOINTS[grip]
    P = np.array([v.co for v in me.vertices])
    if paint.domain == 'CORNER':
        idx = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get('vertex_index', idx)
        P = P[idx]
    for f in (*J['fingers'], J['thumb']):                                         # creases over the joints
        for q in f[1:3]:
            d = np.linalg.norm(P - np.array(q), axis=1)
            shade = shade * (1 - 0.55 * np.exp(-((d - 0.0095) / 0.0030) ** 2) * (np.sin(P @ np.array([900., 700, 800])) > -0.3))
    c[:, :3] = np.where(palm[:, None], np.array(PALM), np.array(GLOVE)) * shade[:, None] * 1.05
    paint.data.foreach_set('color', c.ravel())
    CC.box_weave(me, 44.0)

    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices for p in me.polygons])
    F, D, S = (np.array(J[k]) for k in ('ahead', 'back', 'side'))
    wrist = np.array(J['wrist'])
    roots = [np.array(f[0]) for f in J['fingers']]

    def onto(q, way, lift):
        hit = tree.ray_cast(Vector(np.asarray(q) + way * 0.035), Vector(-way), 0.06)
        return np.array(hit[0]) + np.array(hit[1]) * lift if hit[0] is not None else None

    def line(a, b, r, colour, bend=0.0, n=8):
        pts = [onto(a + (b - a) * u + S * bend * math.sin(math.pi * u), D, 0.0004) for u in np.linspace(0, 1, n)]
        pts = [q for q in pts if q is not None]
        if len(pts) > 2:
            p.cord(pts, r, colour, 3)

    p = Piece()
    for i in range(3):                                                            # three raised seams from the wrist to the webs
        a = wrist + F * 0.024 + S * (0.010 - 0.010 * i)
        b = (roots[i] + roots[i + 1]) / 2 + F * 0.002
        line(a, b, 0.0011, GLOVE_SEAM)
    line(wrist + F * 0.018 + S * 0.021, np.array(J['thumb'][1]) + D * 0.004, 0.0010, GLOVE_SEAM)
    for f in J['fingers']:                                                        # padded knuckles, a seam over the first bone
        a, b = np.array(f[0]), np.array(f[1])
        way = (b - a) / np.linalg.norm(b - a)
        out = D - way * np.dot(D, way)
        out /= np.linalg.norm(out)
        out = (out + D) / np.linalg.norm(out + D)
        rows, w = [], np.cross(out, way)
        for h in (0, 0.45, 0.8, 1):
            t = np.linspace(0, CC.TAU, 10, endpoint=False)
            k = math.sqrt(max(1 - h * h, 0.0))
            rows.append(a + out * (0.0082 + 0.0046 * h) + k * (np.cos(t)[:, None] * way * 0.0125 + np.sin(t)[:, None] * w * 0.0078))
        P0 = np.array(rows)
        centre = P0[-1].mean(0)
        flip = np.dot(np.cross(P0[0, 1] - P0[0, 0], P0[1, 0] - P0[0, 0]), P0[0, 0] - (centre - out * .004)) < 0
        p.grid(P0, np.array(PALM) * 0.72, lambda q, j: (q * .004, j * .004), wrap=True, flip=flip)
    for f in (*J['fingers'], J['thumb']):                                         # quilted joints on the outside of the bend
        q = [np.array(v) for v in f[-3:]]
        w1, w2 = [(v - u) / np.linalg.norm(v - u) for u, v in zip(q[:-1], q[1:])]
        axis = np.cross(w1, w2)
        axis /= max(np.linalg.norm(axis), 1e-6)
        for at, way in ((q[1], w1 + w2), (q[2], w2)):
            way = way / np.linalg.norm(way)
            out = np.cross(way, axis)
            for ds in (-0.0042, 0.0, 0.0042):                                     # three ribs
                a = np.linspace(-1.15, 1.15, 7)
                p.cord([at + way * ds + 0.0100 * (np.cos(t) * out + np.sin(t) * axis) for t in a], 0.0019, np.array(GLOVE) * (0.95 if ds else 1.15), 4)
    # strap round the wrist with its tab
    E = np.array(J['elbow'])
    e = E - 0
    u = np.cross(e, D)
    u /= np.linalg.norm(u)
    v = np.cross(u, e)
    v /= np.linalg.norm(v)
    if np.dot(v, D) < 0:
        v = -v
    t = np.arange(24) * CC.TAU / 24
    ring = lambda k, r, q: wrist + e * k + np.cos(t)[:, None] * u * r + np.sin(t)[:, None] * v * q                # noqa: E731
    rows = np.array([ring(-.0185, .0260, .0190), ring(-.0180, .0312, .0245), ring(-.0050, .0306, .0242), ring(-.0040, .0250, .0190)])
    out = np.dot(np.cross(rows[0, 1] - rows[0, 0], rows[2, 0] - rows[1, 0]), rows[1, 0] - wrist)
    p.grid(rows, np.array(GLOVE_SEAM) * 0.8, lambda q, j: (q * .007, j * .005), wrap=True, flip=out < 0)
    p.box(wrist - e * 0.0115 + v * 0.0250 + u * 0.004, (.026, .0135, .0032), (u, e, v), np.array(PALM) * .8, .3)
    seams = bpy.data.objects.new(ob.name.replace('hand_', 'glove_'), p.mesh(ob.name.replace('hand_', 'glove_')))
    seams.data.materials.append(me.materials[0])
    bpy.context.scene.collection.objects.link(seams)
    seams.matrix_world = ob.matrix_world
    # one part: the hand and what is sewn on it
    bpy.ops.object.select_all(action='DESELECT')
    seams.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.join()


_mat = None


def material():
    """The kit's material (the game finds it by the name crew) with a weave under the vertex colours."""
    global _mat
    if _mat is not None:
        return _mat
    from crew_kit import _material
    m = _mat = _material()
    nt = m.node_tree
    shader = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = 0.88
    paint = next(n for n in nt.nodes if n.type == 'VERTEX_COLOR')
    folder = os.path.join(CK.ART)
    os.makedirs(folder, exist_ok=True)
    a = nt.nodes.new('ShaderNodeTexImage')
    a.image = CC.weave_map(folder)
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs[0].default_value = 1.0
    nt.links.new(a.outputs['Color'], mix.inputs[6])
    nt.links.new(paint.outputs['Color'], mix.inputs[7])
    nt.links.new(mix.outputs[2], shader.inputs['Base Color'])
    return m


def add(parts, room):
    global _mat
    _mat = None
    from crew_kit import Crew
    crew = Crew('flight')
    material()
    turn = lambda *a: Matrix.Rotation(a[0], 3, a[1]).to_quaternion()                                             # noqa: E731
    wrists = {
        'R': crew.hand(parts['cockpit_stick'], 'R', 'stick', at=_at(*STICK), turn=turn(math.radians(10.4), 'X') @ turn(0.62, 'Z'), elbow=_at(*ELBOW['R'])),
        'L': crew.hand(parts['cockpit_throttle'], 'L', 'throttle', at=_at(*THROTTLE), elbow=_at(*ELBOW['L'])),
    }
    find = lambda name: next(o for o in room.children_recursive if o.name.split('.')[0] == name)                  # noqa: E731
    for side, sd in (('L', -1), ('R', 1)):
        glove(find('hand_' + side), 'stick' if side == 'R' else 'throttle')
        p = lambda q: _at(q[1], sd * q[0], q[2])                                                                 # noqa: E731
        long = lambda a, b: (Vector(b) - Vector(a)).length                                                       # noqa: E731
        elbow, shoulder, hip, knee = _at(*ELBOW[side]), p(SHOULDER[side]), p(HIP), p(KNEE)
        crew.sleeve(room, side, wrists[side], elbow)
        dress(find('sleeve_' + side), forearm(side, long(elbow, wrists[side])))
        crew.upper_arm(room, side, elbow, shoulder)
        arm = find('crew_upper_' + side)
        dress(arm, upper(side, long(elbow, shoulder)))
        arm.matrix_world = upright(elbow, shoulder)
        crew.thigh(room, side, hip, knee)
        dress(find('crew_thigh_' + side), thigh(side, long(hip, knee)))
        ankle = crew.boot(parts['cockpit_pedal_' + side], side, at=p(BALL), turn=(TOES, 0, 0))
        CC.box_weave(find('boot_' + side).data, 28.0)
        crew.shin(room, side, p(KNEE), ankle)
        dress(find('sleeve_foot_' + side), shin(side, long(knee, ankle)))
    body = bpy.data.objects.new('crew_torso', torso().mesh('crew_torso'))
    body.data.materials.append(material())
    room.users_collection[0].objects.link(body)
    # up the seat back, front = the limb's top
    body.parent = room
    body.matrix_world = upright(_at(5.795, 0, 1.675), _at(5.840, 0, 2.105), (0, 1, 0))
    pads = bpy.data.objects.new('crew_yoke', yoke().mesh('crew_yoke'))
    pads.data.materials.append(material())
    room.users_collection[0].objects.link(pads)
    pads.parent = room
    pads.matrix_world = Matrix.Identity(4)
    bpy.context.view_layer.update()
    trim(room, _at(5.72, 0.0, 2.30))
    under = bpy.data.objects.new('crew_tray', tray().mesh('crew_tray'))
    under.data.materials.append(material())
    room.users_collection[0].objects.link(under)
    bpy.ops.object.select_all(action='DESELECT')
    under.select_set(True)
    pads.select_set(True)
    bpy.context.view_layer.objects.active = pads
    bpy.ops.object.join()
    worn = [o for o in room.children_recursive if o.type == 'MESH' and o.data.materials and o.data.materials[0].name == 'crew']
    CC.sky(worn, worn + [o for o in room.children_recursive if o.type == 'MESH' and o.data.materials and o.data.materials[0].name == 'ck_baked'])
