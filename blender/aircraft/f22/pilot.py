"""Seated F-22 pilot figure (exterior views only; the rig hides it in cockpit view).

Lofted torso, limbs, a helmet with ear cups and mask; colours per vertex, one material plus the glossy visor.
Helmet, mask and harness after blender/aircraft/f22/ref/SOURCES.json: cockpit_closeup, front_close."""
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix

import geom as G
from geom import Y


def ellipsoid(bm, c, r, seg=16, rings=10, rot=None):
    """Ellipsoid centred at c with radii r=(rx, ry, rz)."""
    c = Vector(c)
    R = rot or Matrix.Identity(3)
    rows = []
    for i in range(rings + 1):
        th = math.pi * i / rings
        row = []
        for j in range(seg):
            ph = 2 * math.pi * j / seg
            p = Vector((math.sin(th) * math.cos(ph) * r[0], math.sin(th) * math.sin(ph) * r[1], math.cos(th) * r[2]))
            row.append(bm.verts.new(c + R @ p))
        rows.append(row)
    for i in range(rings):
        for j in range(seg):
            j2 = (j + 1) % seg
            G.add_face(bm, [rows[i][j], rows[i + 1][j], rows[i + 1][j2], rows[i][j2]])
    return rows


def limb(bm, pts, radii, seg=10):
    """Chain of tapered cylinders with ball joints."""
    for k in range(len(pts) - 1):
        G.bm_cylinder(bm, pts[k], pts[k + 1], radii[k], radii[k + 1], seg=seg, cap0=False, cap1=False)
    for p, r in zip(pts, radii):
        ellipsoid(bm, p, (r, r, r), seg=seg, rings=4 if seg < 9 else 6)


def orient_out(bm):
    """Outward normals for closed blobby parts: flip faces pointing towards the local centroid of their island."""
    bm.normal_update()
    islands = []
    seen = set()
    for f in bm.faces:
        if f in seen:
            continue
        stack, isl = [f], []
        seen.add(f)
        while stack:
            g = stack.pop()
            isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen:
                        seen.add(h)
                        stack.append(h)
        islands.append(isl)
    for isl in islands:
        c = sum((f.calc_center_median() for f in isl), Vector()) / len(isl)
        for f in isl:
            if f.normal.dot(f.calc_center_median() - c) < 0:
                f.normal_flip()


SUIT, VEST, STRAP, GLOVE = (0.118, 0.142, 0.083), (0.060, 0.072, 0.043), (0.028, 0.034, 0.024), (0.055, 0.066, 0.043)
BLACK, SHELL, EDGE, MASK, HOSE = (0.012, 0.012, 0.013), (0.235, 0.255, 0.245), (0.02, 0.02, 0.021), (0.060, 0.070, 0.062), (0.030, 0.034, 0.032)
SKIN, METAL, FITTING = (0.40, 0.23, 0.155), (0.30, 0.31, 0.32), (0.030, 0.032, 0.034)


def _materials():
    """Body: vertex colours. Visor: dark and glossy."""
    body = bpy.data.materials.new('f22_pilot')
    body.use_nodes = True
    nodes, links = body.node_tree.nodes, body.node_tree.links
    shader = nodes['Principled BSDF']
    shader.inputs['Roughness'].default_value = 0.66
    shader.inputs['Metallic'].default_value = 0.0
    paint = nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'Color'
    links.new(paint.outputs['Color'], shader.inputs['Base Color'])
    visor = bpy.data.materials.new('f22_pilot_visor')
    visor.use_nodes = True
    shader = visor.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = (0.030, 0.034, 0.030, 1)
    shader.inputs['Metallic'].default_value = 0.55
    shader.inputs['Roughness'].default_value = 0.10
    return [body, visor]


def P(x, s, z):
    return Vector((x, Y(s), z))


def collector():
    parts = []

    def part(fn, colour, mat=0, turn=True):
        """colour: one value, or a function of the point. turn: closed bodies face outward, 'ahead': a band on the chest."""
        b = bmesh.new()
        fn(b)
        if turn == 'ahead':
            b.normal_update()
            if sum(f.normal.y * f.calc_area() for f in b.faces) < 0:
                bmesh.ops.reverse_faces(b, faces=b.faces[:])
        elif turn:
            orient_out(b)
        parts.append((b, colour, mat))
    return parts, part


def assemble(parts, sharp=62):
    bm = bmesh.new()
    bm.verts.layers.float_color.new('Color')
    for b, colour, mat in parts:
        paint = b.verts.layers.float_color.new('Color')
        for v in b.verts:
            v[paint] = (*(colour(v.co) if callable(colour) else colour), 1.0)
        for f in b.faces:
            f.material_index = mat
        G.join_bm(bm, b)
    G.smooth_sharp(bm, sharp)
    return bm


def loft(b, rows, seg=22, power=2.5):
    """Superellipse sections: (centre, half width, half depth ahead, half depth behind)."""
    grid = []
    for c, wide, front, back in rows:
        ring = []
        for j in range(seg):
            a = math.tau * j / seg
            ca, sa = math.cos(a), math.sin(a)
            ring.append(c + Vector((wide * math.copysign(abs(ca) ** (2 / power), ca),
                                    (front if sa > 0 else back) * math.copysign(abs(sa) ** (2 / power), sa), 0)))
        grid.append(ring)
    G.bm_grid(b, np.array(grid), closed_v=True)
    G.bm_poly(b, grid[0])
    G.bm_poly(b, grid[-1])


def torso(part, neck=True, dz=0.0):
    """Suit, survival vest with pockets, riser straps with their fittings. neck=False: the wearer's own view, finer."""
    seg = 22 if neck else 36
    spine = [(4.545, 0.13, 0.165, 0.13, 0.11), (4.565, 0.24, 0.172, 0.135, 0.11), (4.600, 0.38, 0.170, 0.125, 0.11),
             (4.640, 0.52, 0.196, 0.125, 0.11), (4.668, 0.62, 0.212, 0.108, 0.11), (4.690, 0.685, 0.165, 0.080, 0.085),
             (4.695, 0.725, 0.078, 0.066, 0.064), (4.690, 0.765, 0.064, 0.062, 0.060)]
    part(lambda b: loft(b, [(P(0, s, z + dz), w, f, r) for s, z, w, f, r in (spine if neck else spine[:7])], seg=seg), SUIT)
    vest = [(4.600, 0.37, 0.176, 0.150, 0.112), (4.612, 0.42, 0.190, 0.158, 0.114), (4.640, 0.52, 0.203, 0.150, 0.114),
            (4.664, 0.60, 0.176, 0.128, 0.114), (4.680, 0.655, 0.128, 0.102, 0.100)]
    part(lambda b: loft(b, [(P(0, s, z + dz), w, f, r) for s, z, w, f, r in vest], seg=seg), VEST)

    def front(x, z, off):
        """Point on the front of the suit or the vest, whichever is further ahead."""
        best = None
        for rows in (spine, vest):
            if not rows[0][1] <= z <= rows[-1][1]:
                continue
            s, w, f = (float(np.interp(z, [r[1] for r in rows], [r[c] for r in rows])) for c in (0, 2, 3))
            y = Y(s) + f * max(0.0, 1 - min(1.0, abs(x) / w) ** 2.5) ** 0.4
            best = y if best is None else max(best, y)
        return Vector((x, best + off, z + dz))
    for sx in (-1, 1):
        if neck:
            part(lambda b: ellipsoid(b, P(sx * 0.095, 4.470, 0.440 + dz), (0.052, 0.030, 0.048), seg=10, rings=8), STRAP)
        path = [front(sx * x, z, 0) for x, z in ((0.128, 0.24), (0.122, 0.32), (0.112, 0.40), (0.102, 0.48), (0.098, 0.54), (0.100, 0.60), (0.106, 0.64), (0.110, 0.672))]
        rows = []
        for p in path:
            z = p.z - dz
            rows.append([front(p.x + dx, z, off) for dx, off in ((-0.021, -0.001), (-0.019, 0.007), (0.0, 0.008), (0.019, 0.007), (0.021, -0.001))])
        rows += [[P(sx * 0.112 + dx, s, z + dz + off) for dx, off in ((-0.021, 0), (-0.019, 0.005), (0, 0.006), (0.019, 0.005), (0.021, 0))] for s, z in ((4.690, 0.702), (4.770, 0.660))]
        part(lambda b: G.bm_grid(b, np.array(rows)), STRAP, turn='ahead')
        fit = front(sx * 0.100, 0.590, 0.006)
        part(lambda b: rbox3(b, fit, (0.040, 0.010, 0.030), Matrix.Rotation(math.radians(-28), 3, 'X')), METAL if neck else FITTING)


def rbox3(b, c, size, rot):
    """Small bevelled block."""
    hx, hy, hz = (v / 2 for v in size)
    q = 0.72
    rings = [[c + rot @ Vector((x * hx * m, y, z * hz * m)) for x, z in ((-1, -q), (-q, -1), (q, -1), (1, -q), (1, q), (q, 1), (-q, 1), (-1, q))]
             for y, m in ((-hy, 1.0), (hy * 0.4, 1.0), (hy, 0.8))]
    G.bm_grid(b, np.array(rings), closed_v=True)
    G.bm_poly(b, rings[-1])


def build_chest(material):
    """The pilot's own chest and lap for the cockpit view, in the crew kit's material; the head is the camera."""
    parts, part = collector()
    torso(part, neck=False, dz=-0.045)
    # lap: hips and the tops of the thighs, over the open ends of the crew kit's legs
    part(lambda b: loft(b, [(P(0, 4.560, 0.115), 0.150, 0.09, 0.09), (P(0, 4.545, 0.160), 0.182, 0.125, 0.11), (P(0, 4.545, 0.215), 0.190, 0.135, 0.11),
                            (P(0, 4.560, 0.270), 0.172, 0.110, 0.11), (P(0, 4.580, 0.310), 0.150, 0.080, 0.10)], seg=28), SUIT)
    for sx in (-1, 1):
        part(lambda b: limb(b, [P(sx * 0.100, 4.560, 0.205), P(sx * 0.124, 4.445, 0.214), P(sx * 0.140, 4.375, 0.224)], [0.104, 0.101, 0.090], seg=20), SUIT)
    # lap belt with its buckle
    belt = [(P(x, 4.560 - 0.150 * math.cos(x / 0.23 * 1.3) ** 0.8, 0.300 - 0.55 * x * x), x) for x in np.linspace(-0.2, 0.2, 15)]
    part(lambda b: G.bm_grid(b, np.array([[p + Vector((0, 0.006 * k, 0.022 - 0.022 * k)) for p, _ in belt] for k in (0, 1, 2)])), STRAP, turn='ahead')
    return G.new_object('crew_chest', assemble(parts), [material])


def build_pilot():
    """Posed on the cklayout seat: hips on the cushion, right hand on the side-stick, left hand on the throttles."""
    import cklayout as L
    E = Vector((L.EYE[0], Y(L.EYE[1]), L.EYE[2]))
    parts, part = collector()

    torso(part)

    # ---------------------------------------------------------------- arms with gloves, legs
    for sx, (gx, gs, gz), wrist in ((1, (L.STICK[0] - 0.004, L.STICK[1] + 0.002, L.STICK[2] + 0.140), (L.STICK[0] + 0.02, 4.385, L.STICK[2] + 0.128)),
                                    (-1, (L.THROTTLE[0], L.THROTTLE[1], L.CON_Z + 0.160), (L.THROTTLE[0], 4.485, L.CON_Z + 0.186))):
        elbow, hand = P(sx * 0.345, 4.700, 0.375), P(*wrist)
        part(lambda b: limb(b, [P(sx * 0.196, 4.688, 0.642), P(sx * 0.285, 4.705, 0.520), elbow], [0.068, 0.060, 0.050]), SUIT)
        part(lambda b: limb(b, [elbow, elbow.lerp(hand, 0.45), hand], [0.050, 0.047, 0.036]), SUIT)
        part(lambda b: limb(b, [hand.lerp(elbow, 0.16), P(gx, gs, gz)], [0.039, 0.036]), GLOVE)
        grip = P(gx, gs, gz)
        for k in range(4):
            low = Vector((0, 0, -0.026 * k + 0.020)) if sx > 0 else Vector((0.026 * k - 0.040, 0, 0))
            ahead = Vector((0, 0.040, 0))
            part(lambda b: limb(b, [grip + low, grip + low + ahead, grip + low + ahead * 0.9 + Vector((-sx * 0.024, 0, -0.006) if sx > 0 else (0, 0, -0.026))],
                                [0.014, 0.0125, 0.011], seg=6), GLOVE)
    for sx in (-1, 1):
        part(lambda b: limb(b, [P(sx * 0.105, 4.530, 0.205), P(sx * 0.165, 4.280, 0.265), P(sx * 0.215, 4.070, 0.270)], [0.094, 0.084, 0.068], seg=14), SUIT)
        part(lambda b: limb(b, [P(sx * 0.215, 4.070, 0.260), P(sx * 0.195, 3.880, 0.060), P(sx * 0.175, 3.730, -0.110)], [0.062, 0.056, 0.046], seg=10), SUIT)
        part(lambda b: ellipsoid(b, P(sx * 0.175, 3.660, -0.085), (0.048, 0.075, 0.105), seg=12, rings=8), BLACK)

    # ---------------------------------------------------------------- helmet: shell with ear cups, dark edge roll, visor, mask, hose
    hc = E + Vector((0, -0.095, 0.022))

    def shell(th, ph, grow=0.0):
        """Point of the shell; th from the crown, ph from straight ahead [deg]."""
        a, c = math.radians(th), math.radians(ph)
        ear = math.exp(-((abs(ph) - 88) / 26) ** 2 - ((th - 101) / 24) ** 2)
        brow = 0.010 * math.exp(-(ph / 60) ** 2 - ((th - 58) / 16) ** 2)
        rx, ry, rz = 0.126 + 0.013 * ear + grow, 0.150 + brow + grow, 0.146 + grow
        return hc + Vector((rx * math.sin(a) ** 0.92 * math.sin(c), ry * math.sin(a) ** 0.92 * math.cos(c), rz * math.cos(a)))

    def low(ph):
        """Lower edge of the shell: over the brow in front, below the ears at the sides, at the nape behind."""
        return 82 + 44 * smooth((abs(ph) - 44) / 26) - 6 * smooth((abs(ph) - 120) / 50)

    def smooth(x):
        x = min(1.0, max(0.0, x))
        return x * x * (3 - 2 * x)
    angles = [-180 + 360 * j / 40 for j in range(40)]

    def crown(b):
        G.bm_grid(b, np.array([[shell(2 + (low(ph) - 2) * i / 13, ph) for ph in angles] for i in range(14)]), closed_v=True)
        G.bm_poly(b, [shell(2, ph) for ph in angles])
    part(crown, SHELL)
    part(lambda b: G.bm_grid(b, np.array([[shell(low(ph) + d, ph, g) for ph in angles] for d, g in ((-2.5, 0.0005), (-1.5, 0.004), (1.5, 0.004), (3.0, -0.003), (2.0, -0.020))]),
                             closed_v=True), EDGE)
    part(lambda b: ellipsoid(b, hc + Vector((0, 0.008, -0.030)), (0.098, 0.112, 0.118), seg=18, rings=12),
         lambda p: SKIN if p.y > hc.y + 0.05 and p.z < hc.z + 0.02 else BLACK)
    part(lambda b: G.bm_cylinder(b, hc + Vector((0, -0.030, -0.155)), hc + Vector((0, -0.012, -0.070)), 0.060, 0.062, seg=14), SKIN)
    wide = [-66 + 132 * j / 16 for j in range(17)]
    part(lambda b: G.bm_grid(b, np.array([[shell(50 + 47 * i / 7, ph, 0.0065 - 0.004 * (abs(ph) / 66) ** 4) for ph in wide] for i in range(8)])), BLACK, mat=1)
    part(lambda b: G.bm_grid(b, np.array([[shell(47 + 5 * i / 3, ph, (0.002, 0.010, 0.010, 0.006)[i]) for ph in wide] for i in range(4)])), EDGE)
    mouth = hc + Vector((0, 0.128, -0.082))
    lean = Matrix.Rotation(math.radians(24), 3, 'X')
    part(lambda b: ellipsoid(b, mouth, (0.046, 0.046, 0.060), seg=14, rings=10, rot=lean), MASK)
    part(lambda b: G.bm_cylinder(b, mouth + lean @ Vector((0, 0.030, -0.012)), mouth + lean @ Vector((0, 0.060, -0.016)), 0.026, 0.022, seg=14), HOSE)
    for sx in (-1, 1):          # bayonet straps to the ear cups
        part(lambda b: G.bm_grid(b, np.array([[mouth + Vector((sx * 0.040, 0.012, dz)), mouth + Vector((sx * 0.086, -0.030, dz + 0.012)),
                                               shell(103, sx * 68, 0.006) + Vector((0, 0, dz))] for dz in (-0.009, 0.009)])), BLACK, turn=False)
        part(lambda b: G.bm_grid(b, np.array([[mouth + Vector((sx * 0.040, 0.012, dz)), mouth + Vector((sx * 0.086, -0.030, dz + 0.012)),
                                               shell(103, sx * 68, 0.006) + Vector((0, 0, dz))] for dz in (-0.009, 0.009)]), flip=True), BLACK, turn=False)
    # corrugated hose from the mask down to the connector on the right side of the chest
    ctrl = [mouth + lean @ Vector((0, 0.030, -0.040)), mouth + Vector((0.010, 0.030, -0.125)), P(0.060, 4.440, 0.560), P(0.095, 4.460, 0.500)]
    rows = []
    for i in range(37):
        u = i / 36
        q = [(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3]
        c = sum((w * p for w, p in zip(q, ctrl)), Vector())
        d = sum((w * p for w, p in zip([-(1 - u) ** 2, (1 - u) * (1 - 3 * u), u * (2 - 3 * u), u * u], ctrl)), Vector()).normalized()
        side = d.cross(Vector((1, 0, 0))).normalized()
        up = d.cross(side)
        r = 0.0165 if i % 2 else 0.0135
        rows.append([c + r * (side * math.cos(a) + up * math.sin(a)) for a in np.linspace(0, math.tau, 8, endpoint=False)])
    part(lambda b: G.bm_grid(b, np.array(rows), closed_v=True), HOSE)

    return G.new_object('pilot', assemble(parts), _materials())
