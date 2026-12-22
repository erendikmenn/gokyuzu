"""UH-60M rotors (G frame): four wide-chord blades on a forged hub with elastomeric bearings, spindles, bolted cuffs,
lead-lag dampers, bifilar absorber and de-ice hoses; swashplate; canted tail rotor with its outboard pitch beam.

Everything outboard of the flapping hinge belongs to the blade nodes: they flap and feather as one piece, and the game
hides them behind the blur disc when the rotor turns. The four blades (and the four hub arms) are copies of one mesh, so
they share one place in the 'parts' atlas (custom property 'share', parts.py)."""
import math
import numpy as np
import bpy
from mathutils import Matrix, Vector
from lib import (new_mesh_obj, prim_cylinder, prim_tube, prim_box, prim_sphere, prim_rbox, merge_parts, transform_verts,
                 airfoil, loft_rings, join, mark_sharp)
from details import Kit, lathe, on_axis, bolt_circle, box_beam, hose
import outlines as OL

MAST_TILT = math.radians(3.0)                 # forward tilt of the main rotor shaft
HUB = (0.0, 0.65 * math.sin(MAST_TILT), 2.77 + 0.65 * math.cos(MAST_TILT))   # blade plane centre (G)
R_MAIN = 8.18
HINGE_R = 0.381                               # elastomeric bearing / flap hinge offset (15 in)
CHORD = 0.58                                  # UH-60M wide-chord blade
TR_HUB = (0.36, -9.92, 3.52)                 # tail rotor hub centre (G), right side of the pylon
TR_CANT = math.radians(20.0)
R_TAIL = 1.675
TR_CHORD = 0.246
SWASH_D = 0.600                               # swashplate below the hub: just above the transmission deck


def tf(vf, M):
    return transform_verts(vf[0], M), vf[1]


def slab(poly, z0, z1, b=0.006, holes=()):
    """Machined plate: outline (x, y) extruded from z0 to z1 with bevelled edges."""
    P = np.asarray(poly, float)
    d = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    n = np.stack([d[:, 1], -d[:, 0]], 1) / np.linalg.norm(d, axis=1)[:, None]
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    q = P - n * (b if area > 0 else -b)
    rings = [np.column_stack([a, np.full(len(P), z)]) for a, z in ((q, z0), (P, z0 + b), (P, z1 - b), (q, z1))]
    return loft_rings(rings, cap_start='ngon', cap_end='ngon')


def sym(half):
    """Close an outline given by its +y half (x increasing)."""
    return half + [(x, -y) for x, y in half[::-1] if abs(y) > 1e-9]


def bolts(pts, z, r=0.0085, h=0.011, up=1, washer=True):
    out = []
    for x, y in pts:
        if washer:
            out.append(on_axis(prim_cylinder(r * 1.5, r * 1.5, 0.003, n=8), (x, y, z), (0, 0, up)))
        out.append(on_axis(prim_cylinder(r, r * 0.94, h, n=6), (x, y, z), (0, 0, up)))
    return out


# ------------------------------------------------------------------------------------------------ main blade
def blade_mesh():
    """Main blade in the blade frame: origin at the flap hinge, span +X, leading edge +Y, up +Z."""
    af = airfoil(n=15, t=0.095, camber=0.012)
    npts = len(af)
    ell = [(0.5 - 0.5 * math.cos(2 * math.pi * j / npts + math.pi), 0.5 * math.sin(2 * math.pi * j / npts)) for j in range(npts)]
    rs = np.concatenate([[0.965, 1.05, 1.20, 1.38, 1.56, 1.74, 1.92], np.linspace(2.35, 7.40, 9), np.linspace(7.52, R_MAIN, 8)])
    rings = []
    for r in rs:
        twist = math.radians(-18.0) * (max(r, 1.9) / R_MAIN - 0.75)
        chord, sweep, anh, thick, root = CHORD, 0.0, 0.0, 1.0, 0.0
        if r < 1.92:                                      # root: a thick oval spar tube opening out into the aerofoil
            k = (1.92 - r) / (1.92 - 1.20)
            root = min(1.0, k)
            root = root * root * (3 - 2 * root)
        if r > 7.52:                                      # swept, tapered tip with slight anhedral
            k = (r - 7.52) / (R_MAIN - 7.52)
            sweep = (r - 7.52) * math.tan(math.radians(20.0))
            chord = CHORD * (1 - 0.40 * k ** 1.2)
            anh = -0.045 * k ** 1.6
            thick = 1 - 0.35 * k
        ct, st = math.cos(twist), math.sin(twist)
        pts = []
        for (xc, zc), (xe, ze) in zip(af, ell):
            yy = (0.25 - xc) * chord - sweep
            zz = zc * chord * thick
            yy = yy * (1 - root) + (0.105 - 0.210 * xe) * root
            zz = zz * (1 - root) + ze * 0.098 * root
            pts.append((r - HINGE_R, yy * ct - zz * st, yy * st + zz * ct + anh))
        rings.append(np.array(pts))
    return (*loft_rings(rings, cap_start='fan', cap_end='fan'), npts)


def blade_object(name, M):
    """Blade mesh with UVs: u = r / R (span), v = position around the airfoil (0 TE upper -> 0.5 LE -> 1 TE lower)."""
    v, f, npts = blade_mesh()
    nrings = (len(v) - 2) // npts
    n0 = len(v)                                  # behind them the trim tab, part of the blade: it goes when the blade blurs
    r0, r1 = 5.9 - HINGE_R, 6.6 - HINGE_R
    tv, tf = prim_box((r1 - r0, 0.060, 0.005), center=((r0 + r1) / 2, -0.75 * CHORD - 0.022, -0.004))
    v, f = list(v) + list(tv), list(f) + [tuple(i + n0 for i in q) for q in tf]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.update()
    uv = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        js = [vi % npts if vi < nrings * npts else -1 for vi in p.vertices]
        wrap = (0 in js) and (npts - 1 in js)
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            if vi >= n0:
                uv.data[li].uv = ((me.vertices[vi].co.x + HINGE_R) / R_MAIN, 0.05)
                continue
            j = npts / 2 if vi >= nrings * npts else vi % npts
            if vi < nrings * npts and wrap and j == 0:
                j = npts
            uv.data[li].uv = ((me.vertices[vi].co.x + HINGE_R) / R_MAIN, j / npts)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(M['blade'])
    me.update()
    test = [p for p in me.polygons if abs(p.center.x - 3.0) < 0.4 and abs(p.center.y) < 0.08]
    if test and max(test, key=lambda p: p.center.z).normal.z < 0:
        me.flip_normals()
    for p in me.polygons:
        p.use_smooth = True
    mark_sharp(ob, 70)
    return ob


# ------------------------------------------------------------------------------------------------ main hub
def hub_centre(k):
    """Everything on the axis: mast, hub barrel, bifilar pedestal, slip ring."""
    k.add('mast', lathe([(0.0, -0.74), (0.128, -0.74), (0.128, -0.655), (0.158, -0.650), (0.162, -0.640), (0.162, -0.615), (0.156, -0.606), (0.143, -0.590), (0.127, -0.548), (0.121, -0.500),
                         (0.121, -0.400), (0.131, -0.372), (0.139, -0.362), (0.139, -0.352), (0.143, -0.347), (0.143, -0.120), (0.0, -0.120)], n=36, axis='Z'), sharp=28)
    k.add('rotor', lathe([(0.0, -0.150), (0.150, -0.150), (0.172, -0.138), (0.180, -0.118), (0.205, -0.100), (0.212, -0.085), (0.212, 0.078), (0.200, 0.096), (0.165, 0.104), (0.150, 0.116),
                          (0.118, 0.128), (0.108, 0.150), (0.106, 0.205), (0.0, 0.205)], n=36, axis='Z'), sharp=30)
    k.add('steel', bolt_circle(0.163, 12, 0.010, 0.014, (0, 0, -0.146), (0, 0, -1)), bolt_circle(0.178, 12, 0.0095, 0.012, (0, 0, 0.100), (0, 0, 1), a0=0.26), sharp=30)
    # slip-ring housing with its square cover and four cable outlets
    k.add('rotor', lathe([(0.118, 0.246), (0.118, 0.262), (0.092, 0.268), (0.080, 0.290), (0.080, 0.345), (0.074, 0.352), (0.0, 0.352)], n=24, axis='Z'), sharp=30)
    sq = OL.rounded_poly([(0.105, 0.105), (-0.105, 0.105), (-0.105, -0.105), (0.105, -0.105)], 0.018, 3)
    k.add('rotor', slab(sq, 0.350, 0.370, 0.004), sharp=30)
    k.add('rotor', prim_rbox((0.100, 0.060, 0.022), (0, 0, 0.379), r=0.006, n=1), sharp=30)
    k.add('steel', *bolts([(a * 0.085, b * 0.085) for a in (-1, 1) for b in (-1, 1)], 0.370, 0.006, 0.007), sharp=30)


def hub_arm(k):
    """One of the four arms (radial +X): forged barrel with its bearing, flange and stops."""
    from fairings import rrect
    rings = []
    for x, w, h, r in ((0.085, 0.330, 0.190, 0.055), (0.180, 0.300, 0.192, 0.060), (0.245, 0.262, 0.200, 0.078), (0.300, 0.246, 0.214, 0.095), (0.345, 0.246, 0.226, 0.108)):
        rings.append(np.array([(x, y, z - 0.008) for y, z in rrect(-w / 2, w / 2, -h / 2, h / 2, r, 5)]))
    k.add('rotor', loft_rings(rings, cap_start='ngon', cap_end='ngon'), sharp=40)
    # flange round the bearing, bolts, the laminated bearing inside
    k.add('rotor', on_axis(lathe([(0.098, 0.0), (0.139, 0.0), (0.142, 0.004), (0.142, 0.022), (0.138, 0.027), (0.104, 0.027), (0.098, 0.018)], n=28, axis='Z'), (0.340, 0, -0.008), (1, 0, 0)), sharp=30)
    k.add('steel', bolt_circle(0.123, 12, 0.0075, 0.010, (0.366, 0, -0.008), (1, 0, 0)), sharp=30)
    prof = [(0.104, 0.0)]
    for q in range(4):                                                                          # rubber and steel shims alternate
        prof += [(0.101 - 0.007 * q, 0.004 + 0.011 * q), (0.095 - 0.007 * q, 0.009 + 0.011 * q)]
    k.add('rubber', on_axis(lathe(prof + [(0.0, 0.050)], n=24, axis='Z'), (0.352, 0, -0.008), (1, 0, 0)), sharp=30)
    # machined pockets of the forging, droop stop below, flap stop above
    for s in (-1, 1):
        k.add('soot', on_axis(prim_cylinder(0.030, 0.030, 0.002, n=16), (0.235, s * 0.1335, -0.008), (0.14, s, 0)), sharp=30)
        k.add('rotor', on_axis(lathe([(0.029, 0.0), (0.030, 0.006), (0.038, 0.006), (0.041, 0.0)], n=18, axis='Z'), (0.235, s * 0.1325, -0.008), (0.14, s, 0)), sharp=30)
        k.add('rotor', prim_rbox((0.075, 0.034, 0.060), (0.300, s * 0.050, 0.122), r=0.010, n=2), sharp=35)
    k.add('rotor', prim_rbox((0.095, 0.110, 0.055), (0.295, 0, -0.140), r=0.014, n=2), sharp=35)
    k.add('steel', on_axis(prim_cylinder(0.013, 0.013, 0.150, n=10), (0.300, -0.075, -0.140), (0, 1, 0)), sharp=35)
    k.add('steel', on_axis(prim_cylinder(0.010, 0.010, 0.120, n=10), (0.302, -0.060, 0.128), (0, 1, 0)), sharp=35)
    # damper bracket on the trailing side
    k.add('rotor', prim_rbox((0.080, 0.080, 0.110), (0.205, -0.165, -0.004), r=0.016, n=2), sharp=35)
    k.add('steel', on_axis(prim_cylinder(0.014, 0.014, 0.130, n=10), (0.205, -0.196, -0.069), (0, 0, 1)), sharp=35)


def bifilar_arm(k):
    """Star plate arm between two blades with its wedge-shaped mass (radial +X of the arm)."""
    half = OL.rounded_poly([(0.0, 0.142), (0.090, 0.142), (0.200, 0.066), (0.330, 0.054), (0.430, 0.092), (0.462, 0.070), (0.470, 0.0), (0.470, -0.05), (0.0, -0.05)],
                           [0, 0.05, 0.10, 0.05, 0.03, 0.03, 0, 0, 0], 3)
    half = [tuple(p) for p in half if p[1] >= -1e-6 and p[0] >= 0.0]
    half = sorted([p for p in half], key=lambda p: 0)      # keep the walking order
    pts = [(x, y) for x, y in half]
    k.add('rotor', slab(pts[::-1] + [(x, -y) for x, y in pts], 0.206, 0.232, 0.005), sharp=30)
    # mass: two wedges, one above and one below the plate, on two pins
    w = OL.rounded_poly([(0.292, 0.070), (0.292, -0.070), (0.462, -0.142), (0.500, -0.118), (0.512, 0.0), (0.500, 0.118), (0.462, 0.142)], [0.02, 0.02, 0.02, 0.03, 0.2, 0.03, 0.02], 3)
    for z0, z1 in ((0.236, 0.282), (0.158, 0.202)):
        k.add('rotor2', slab(w, z0, z1, 0.008), sharp=30)
    for y in (-0.062, 0.062):
        k.add('steel', on_axis(prim_cylinder(0.0165, 0.0165, 0.142, n=12), (0.415, y, 0.149), (0, 0, 1)), sharp=35)
        k.add('gear_dark', on_axis(prim_cylinder(0.022, 0.022, 0.004, n=12), (0.415, y, 0.282), (0, 0, 1)), sharp=35)
    # lightening recess and bolts at the root
    k.add('soot', on_axis(prim_cylinder(0.026, 0.026, 0.002, n=16), (0.235, 0, 0.2315), (0, 0, 1)), sharp=30)
    k.add('rotor', on_axis(lathe([(0.025, 0.0), (0.026, 0.005), (0.032, 0.005), (0.035, 0.0)], n=16, axis='Z'), (0.235, 0, 0.231), (0, 0, 1)), sharp=30)
    k.add('steel', *bolts([(0.128, -0.045), (0.128, 0.045), (0.150, 0.0)], 0.232, 0.009, 0.010), sharp=30)


def pitch_rod(k):
    """Pitch-change rod from the swashplate up to the horn of the spindle, forks at both ends."""
    a, b = Vector((0.325, 0.232, -0.560)), Vector((0.402, 0.232, -0.090))
    d = (b - a).normalized()
    L = (b - a).length
    k.add('rotor2', on_axis(lathe([(0.0, 0.03), (0.0175, 0.03), (0.0215, 0.045), (0.0215, L - 0.145), (0.0175, L - 0.135), (0.0, L - 0.135)], n=14, axis='Z'), a, d), sharp=35)
    k.add('steel', on_axis(lathe([(0.0, L - 0.14), (0.0135, L - 0.14), (0.0135, L - 0.105), (0.021, L - 0.104), (0.021, L - 0.080), (0.0135, L - 0.079), (0.0135, L - 0.03), (0.0, L - 0.03)], n=10, axis='Z'), a, d), sharp=30)
    k.add('rotor', on_axis(lathe([(0.0, -0.018), (0.030, -0.018), (0.034, -0.012), (0.034, 0.012), (0.030, 0.018), (0.0, 0.018)], n=16, axis='Z'), b, (0, 1, 0)),
          on_axis(lathe([(0.0, -0.018), (0.028, -0.018), (0.032, -0.012), (0.032, 0.012), (0.028, 0.018), (0.0, 0.018)], n=16, axis='Z'), a, (0, 1, 0)), sharp=30)


def build_main_rotor(M, root):
    """rotor_main (spins about local +Z Blender = +Y three), blade_1..4 children, rotor_main_blur, swashplate."""
    k = Kit(M)
    hub_centre(k)
    for i, key in enumerate(('label_yellow', 'label_blue', 'label_white', 'label_red')):         # thin identification band on each rod
        a, b = Vector((0.325, 0.232, -0.560)), Vector((0.402, 0.232, -0.090))
        q = a.lerp(b, 0.50)
        k.add(key, tf(on_axis(lathe([(0.0212, 0.0), (0.0222, 0.0), (0.0222, 0.014), (0.0212, 0.014)], n=14, axis='Z'), q, b - a), Matrix.Rotation(i * math.pi / 2, 4, 'Z')), sharp=30)
    rot = k.ob('rotor_main', 0.75, ('steel',))
    rot['parts'] = 'rotor_main'
    arms = []
    for fn, share, a0 in ((hub_arm, 'hubarm', 0.0), (bifilar_arm, 'bifilar', math.pi / 4), (pitch_rod, 'pitchrod', 0.0)):
        k = Kit(M)
        fn(k)
        base = k.ob(f'part_{share}_0', 0.65, ('steel',))
        for i in range(4):
            o = base if i == 0 else base.copy()
            if i:
                o.data = base.data.copy()
                o.name = f'part_{share}_{i}'
                bpy.context.scene.collection.objects.link(o)
            arms.append((o, share, a0 + i * math.pi / 2))
    for o, share, a in arms:
        o.data.transform(Matrix.Rotation(a, 4, 'Z'))
        o['parts'], o['share'] = 'rotor_main', share
        o.parent = rot
    rot.location = HUB
    rot.rotation_euler = (-MAST_TILT, 0, 0)
    rot.parent = root
    kb = Kit(M)
    spindle_and_cuff(kb)
    cuff0 = kb.ob('part_cuff_0', 0.55, ('gear_dark', 'steel'))
    blades = []
    for i in range(4):
        th = i * math.pi / 2
        ob = blade_object(f'blade_{i + 1}', M)
        cuff = cuff0
        if i:
            cuff = cuff0.copy()
            cuff.data = cuff0.data.copy()
            cuff.name = f'part_cuff_{i}'
            bpy.context.scene.collection.objects.link(cuff)
        cuff['parts'], cuff['share'] = ob.name, 'cuff'
        cuff.parent = ob
        ob.parent = rot
        ob.location = (HINGE_R * math.cos(th), HINGE_R * math.sin(th), 0.0)
        ob.rotation_euler = (0, 0, th)
        blades.append(ob)
    # blur disc (non-rotating, same tilt); it starts at the hub's arms: spindles and cuffs belong to the hidden blades
    blur = new_mesh_obj('rotor_main_blur', *disc_mesh(0.34, R_MAIN + 0.02, 72, cone_deg=2.5), mat=M['blur_main'], smooth=True)
    blur.location = HUB
    blur.rotation_euler = (-MAST_TILT, 0, 0)
    blur.parent = root
    # swashplate (non-rotating, the rig tilts it)
    k = Kit(M)
    swashplate(k)
    sw = k.ob('swashplate', 0.6, ('steel',))
    sw['parts'] = 'swashplate'
    sw.location = (HUB[0], HUB[1] - SWASH_D * math.sin(MAST_TILT), HUB[2] - SWASH_D * math.cos(MAST_TILT))
    sw.rotation_euler = (-MAST_TILT, 0, 0)
    sw.parent = root
    return rot, blades, blur, sw


def spindle_and_cuff(k):
    """Blade frame (origin = flap hinge, span +X, leading edge +Y): spindle out of the bearing, forged beam with pockets,
    pitch horn, damper, bolted cuff over the blade root, de-ice hose from the slip ring."""
    k.add('rotor', on_axis(lathe([(0.0, 0.0), (0.072, 0.0), (0.082, 0.008), (0.082, 0.030), (0.068, 0.042), (0.060, 0.070), (0.062, 0.110), (0.0, 0.110)], n=24, axis='Z'), (0.018, 0, -0.008), (1, 0, 0)), sharp=30)
    k.add('steel', bolt_circle(0.071, 8, 0.0065, 0.008, (0.048, 0, -0.008), (1, 0, 0)), sharp=30)
    # forged beam: flanges above and below a recessed web, opening into the fork that holds the cuff
    fl = OL.rounded_poly(sym([(0.082, 0.058), (0.150, 0.066), (0.270, 0.050), (0.350, 0.062), (0.420, 0.094), (0.560, 0.094)]), [0.02, 0.06, 0.08, 0.05, 0.03, 0.02, 0.02, 0.03, 0.05, 0.08, 0.06, 0.02], 3)
    for z0, z1 in ((0.034, 0.062), (-0.074, -0.046)):
        k.add('rotor', slab(fl, z0, z1, 0.006), sharp=30)
    web = OL.rounded_poly(sym([(0.080, 0.048), (0.160, 0.040), (0.270, 0.024), (0.350, 0.040), (0.410, 0.074), (0.520, 0.074)]), 0.02, 2)
    k.add('rotor', slab(web, -0.050, 0.038, 0.002), sharp=30)
    for s in (-1, 1):                                                                             # ribs across the pockets
        for x, y in ((0.205, 0.046), (0.325, 0.046)):
            k.add('rotor', prim_rbox((0.016, 0.034, 0.088), (x, s * (y - 0.010), -0.006), r=0.005, n=1), sharp=35)
    # cuff: gusset plates above and below the blade root with their two rows of bolts
    ga = OL.rounded_poly(sym([(0.455, 0.100), (0.560, 0.128), (0.700, 0.140), (0.860, 0.128), (1.080, 0.086), (1.130, 0.060)]), [0.02, 0.05, 0.10, 0.12, 0.03, 0.02, 0.02, 0.03, 0.12, 0.10, 0.05, 0.02], 3)
    for up in (1, -1):
        zc = -0.006
        v, f = slab(ga, 0.050, 0.068, 0.004)
        v = np.array(v)
        v[:, 2] -= 0.016 * np.clip((v[:, 0] - 0.62) / 0.5, 0, 1)                                  # lies on the tapering root
        v[:, 2] = zc + up * v[:, 2]
        k.add('rotor2', ([tuple(a) for a in v], f if up > 0 else [q[::-1] for q in f]), sharp=30)
        row = [(x, s * y) for s in (-1, 1) for x, y in ((0.640, 0.112), (0.695, 0.114), (0.750, 0.112), (0.805, 0.108), (0.860, 0.101), (0.915, 0.092), (0.970, 0.082), (1.025, 0.072))]
        for x, y in row:
            z = zc + up * (0.068 - 0.016 * min(1.0, max(0.0, (x - 0.62) / 0.5)))
            k.add('gear_dark', *bolts([(x, y)], z, 0.0100, 0.017, up, washer=False), sharp=30)
        for s in (-1, 1):                                                                         # the two retention pins in the fork
            k.add('steel', on_axis(lathe([(0.0, 0.0), (0.032, 0.0), (0.032, 0.010), (0.022, 0.012), (0.022, 0.026), (0.018, 0.030), (0.0, 0.030)], n=16, axis='Z'), (0.505, s * 0.056, zc + up * 0.066), (0, 0, up)), sharp=30)
    k.add('rotor2', prim_rbox((0.170, 0.236, 0.092), (0.690, 0, -0.006), r=0.034, n=3), sharp=40)                                          # filler between the plates
    # pitch horn on the leading side, reaching back to the pitch rod
    k.add('rotor', box_beam((0.130, 0.050, -0.020), (0.030, 0.205, -0.075), (0.085, 0.080), (0.040, 0.050), r=0.014), sharp=35)
    for s in (-1, 1):
        k.add('rotor', on_axis(lathe([(0.0, -0.007), (0.030, -0.007), (0.033, 0.0), (0.030, 0.007), (0.0, 0.007)], n=16, axis='Z'), (0.021, 0.232 + s * 0.029, -0.090), (0, 1, 0)), sharp=30)
    k.add('rotor', prim_rbox((0.040, 0.075, 0.026), (0.030, 0.232, -0.056), r=0.008, n=1), sharp=35)
    k.add('steel', on_axis(prim_cylinder(0.011, 0.011, 0.098, n=8), (0.021, 0.183, -0.090), (0, 1, 0)), sharp=35)
    # lead-lag damper: cylinder with end caps and reservoir, piston, lug on the beam
    p0, p1 = Vector((0.205 - HINGE_R, -0.232, -0.004)), Vector((0.360, -0.150, -0.004))
    d = (p1 - p0).normalized()
    L = (p1 - p0).length
    k.add('damper', on_axis(lathe([(0.0, 0.028), (0.034, 0.028), (0.050, 0.040), (0.056, 0.046), (0.056, 0.080), (0.050, 0.086), (0.050, 0.255), (0.056, 0.261), (0.056, 0.292), (0.048, 0.298), (0.026, 0.302), (0.0, 0.302)], n=20, axis='Z'), p0, d), sharp=30)
    k.add('damper', on_axis(prim_rbox((0.044, 0.060, 0.120), (0, 0.058, 0.165), r=0.014, n=2), p0, d), sharp=35)
    k.add('label_white', on_axis(prim_box((0.0015, 0.030, 0.060), center=(0.0503, 0.0, 0.170)), p0, d), sharp=30)
    k.add('piston', on_axis(prim_cylinder(0.0165, 0.0165, L - 0.33, n=12), p0 + d * 0.300, d), sharp=35)
    for p in (p0, p1):
        k.add('rotor', on_axis(lathe([(0.0, -0.022), (0.030, -0.022), (0.034, -0.014), (0.034, 0.014), (0.030, 0.022), (0.0, 0.022)], n=16, axis='Z'), p, (0, 0, 1)), sharp=30)
    k.add('rotor', on_axis(prim_cylinder(0.022, 0.022, 0.05, n=12), p1 - d * 0.065, d), sharp=35)
    for z in (0.026, -0.034):
        k.add('rotor', prim_rbox((0.075, 0.115, 0.016), (0.360, -0.098, z), r=0.006, n=1), sharp=35)
    k.add('steel', on_axis(prim_cylinder(0.012, 0.012, 0.096, n=8), (0.360, -0.150, -0.052), (0, 0, 1)), sharp=35)
    # de-ice junction box on the cuff, connector, hose arching over from the slip ring
    k.add('gear_dark', prim_rbox((0.110, 0.080, 0.050), (0.610, 0.020, 0.088), r=0.010, n=1), sharp=35)
    k.add('steel', *bolts([(0.610 + a * 0.042, 0.020 + b * 0.028) for a in (-1, 1) for b in (-1, 1)], 0.113, 0.0045, 0.004, washer=False), sharp=30)
    k.add('steel', on_axis(lathe([(0.0, 0.0), (0.019, 0.0), (0.019, 0.012), (0.014, 0.014), (0.014, 0.034), (0.0, 0.034)], n=12, axis='Z'), (0.560, 0.020, 0.092), (-0.86, 0, 0.5)), sharp=30)
    hose(k, 'rubber', [(-0.300, 0.012, 0.318), (-0.225, 0.016, 0.326), (-0.05, 0.022, 0.300), (0.170, 0.028, 0.300), (0.360, 0.028, 0.268), (0.470, 0.024, 0.190), (0.532, 0.020, 0.112)], 0.0125, n=18, m=7)
    k.add('steel', on_axis(lathe([(0.0, 0.0), (0.022, 0.0), (0.022, 0.016), (0.015, 0.020), (0.015, 0.045), (0.0, 0.045)], n=12, axis='Z'), (-0.303, 0.012, 0.318), (1, 0.03, 0.05)), sharp=30)
    # thin cable along the beam with its clips
    hose(k, 'rubber', [(0.560, -0.010, 0.086), (0.400, -0.045, 0.074), (0.240, -0.028, 0.072), (0.110, -0.052, 0.076), (0.060, -0.085, 0.040)], 0.006, n=12, m=5)
    for x in (0.180, 0.330):
        k.add('steel', prim_rbox((0.016, 0.030, 0.012), (x, -0.034, 0.068), r=0.003, n=1), sharp=35)


def disc_mesh(r0, r1, n=64, cone_deg=0.0, rings=5):
    verts, faces = [], []
    rs = np.linspace(r0, r1, rings)
    for r in rs:
        dz = (r - r0) * math.tan(math.radians(cone_deg))
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((r * math.cos(a), r * math.sin(a), dz))
    for k in range(rings - 1):
        for i in range(n):
            i1 = (i + 1) % n
            faces.append((k * n + i, k * n + i1, (k + 1) * n + i1, (k + 1) * n + i))
    return verts, faces


def swashplate(k):
    """Rotating ring with the four rod lugs over the stationary star, scissors; most of it sits in the deck's opening."""
    k.add('rotor', lathe([(0.185, 0.0), (0.330, 0.0), (0.338, 0.006), (0.338, 0.030), (0.330, 0.036), (0.250, 0.038), (0.240, 0.052), (0.195, 0.052), (0.185, 0.046)], n=40, axis='Z'), sharp=30)
    k.add('rotor2', lathe([(0.180, -0.070), (0.322, -0.070), (0.330, -0.062), (0.330, -0.016), (0.318, -0.008), (0.180, -0.008)], n=40, axis='Z'), sharp=30)
    k.add('steel', bolt_circle(0.292, 16, 0.0075, 0.009, (0, 0, 0.036), (0, 0, 1)), sharp=30)
    for i in range(4):
        R = Matrix.Rotation(i * math.pi / 2, 4, 'Z')
        for s in (-1, 1):
            k.add('rotor', tf(prim_rbox((0.080, 0.016, 0.062), (0.325, 0.232 + s * 0.028, 0.032), r=0.007, n=1), R), sharp=35)
        k.add('rotor', tf(prim_rbox((0.120, 0.074, 0.028), (0.292, 0.226, 0.010), r=0.009, n=1), R), sharp=35)
        k.add('steel', tf(on_axis(prim_cylinder(0.010, 0.010, 0.094, n=8), (0.325, 0.185, 0.040), (0, 1, 0)), R), sharp=35)
    for a in (0.8, 0.8 + math.pi):                                                                 # rotating scissors up to the mast
        R = Matrix.Rotation(a, 4, 'Z')
        k.add('rotor', tf(box_beam((0.275, 0.0, 0.044), (0.225, 0.0, 0.150), (0.060, 0.022), (0.038, 0.020), r=0.006), R),
              tf(box_beam((0.225, 0.0, 0.150), (0.146, 0.0, 0.092), (0.038, 0.020), (0.060, 0.022), r=0.006), R), sharp=35)
        k.add('steel', tf(on_axis(prim_cylinder(0.011, 0.011, 0.072, n=8), (0.225, -0.036, 0.150), (0, 1, 0)), R), sharp=35)


# ------------------------------------------------------------------------------------------------ tail rotor
def build_tail_rotor(M, root):
    """rotor_tail: origin on the shaft axis at the hub, local +X = shaft axis outboard (canted 20 deg up).
    Bearingless crossbeam rotor: hub plates clamping two flat spars; outboard, on a bright shaft, the pitch beam with four
    tapered arms and links down to the blades' horns."""
    X = (1, 0, 0)
    k = Kit(M)
    k.add('steel', on_axis(prim_cylinder(0.058, 0.058, 0.30, n=20), (-0.34, 0, 0), X), sharp=35)
    k.add('rotor', on_axis(lathe([(0.0, -0.095), (0.078, -0.095), (0.128, -0.080), (0.134, -0.074), (0.134, -0.052), (0.128, -0.046), (0.0, -0.046)], n=28, axis='Z'), (0, 0, 0), X), sharp=30)
    k.add('rotor', on_axis(lathe([(0.0, 0.078), (0.122, 0.078), (0.128, 0.084), (0.128, 0.104), (0.120, 0.110), (0.070, 0.114), (0.055, 0.128), (0.050, 0.150), (0.0, 0.150)], n=28, axis='Z'), (0, 0, 0), X), sharp=30)
    k.add('steel', bolt_circle(0.100, 8, 0.0105, 0.018, (0.108, 0, 0), X, a0=math.pi / 8), bolt_circle(0.100, 8, 0.0105, 0.016, (-0.078, 0, 0), (-1, 0, 0), a0=math.pi / 8), sharp=30)
    k.add('piston', on_axis(prim_cylinder(0.034, 0.034, 0.215, n=20), (0.140, 0, 0), X), sharp=35)
    # pitch beam: a spider of four tapered arms
    k.add('rotor', on_axis(lathe([(0.0, 0.0), (0.056, 0.0), (0.060, 0.005), (0.060, 0.046), (0.054, 0.052), (0.040, 0.054), (0.038, 0.068), (0.0, 0.068)], n=20, axis='Z'), (0.330, 0, 0), X), sharp=30)
    k.add('steel', on_axis(prim_cylinder(0.022, 0.020, 0.024, n=6), (0.396, 0, 0), X), sharp=30)
    hub = k.ob('rotor_tail', 0.75, ('steel',))
    hub['parts'] = 'rotor_tail'
    hub.location = TR_HUB
    hub.rotation_euler = (0, -TR_CANT, 0)
    hub.parent = root
    horn = Vector((0.045, -0.118, 0.330))                      # pitch horn, ahead of the leading edge, in the blade frame
    k = Kit(M)
    k.add('rotor', on_axis(loft_rings([np.array([(a * w / 2, b * h / 2, z) for a, b in ((-1, -0.6), (-0.6, -1), (0.6, -1), (1, -0.6), (1, 0.6), (0.6, 1), (-0.6, 1), (-1, 0.6))])
                                       for z, w, h in ((0.040, 0.062, 0.046), (0.120, 0.050, 0.036), (0.215, 0.032, 0.026), (0.232, 0.026, 0.020))], cap_start='ngon', cap_end='ngon'),
                           (0.356, 0, 0), (0, -0.36, 1.0)), sharp=30)
    tip = Vector((0.356, 0, 0)) + Vector((0, -0.36, 1.0)).normalized() * 0.215
    d = (horn - tip).normalized()
    L = (horn - tip).length
    k.add('rotor2', on_axis(lathe([(0.0, 0.02), (0.008, 0.02), (0.012, 0.03), (0.012, L * 0.45), (0.0, L * 0.45)], n=10, axis='Z'), tip, d), sharp=30)
    k.add('steel', on_axis(lathe([(0.0, L * 0.45), (0.0075, L * 0.45), (0.0075, L * 0.56), (0.012, L * 0.565), (0.012, L * 0.62), (0.0075, L * 0.625), (0.0075, L - 0.015), (0.0, L - 0.015)], n=8, axis='Z'), tip, d), sharp=30)
    k.add('label_blue', on_axis(lathe([(0.0118, L * 0.24), (0.0126, L * 0.24), (0.0126, L * 0.27), (0.0118, L * 0.27)], n=10, axis='Z'), tip, d), sharp=30)
    for p in (tip, horn):
        k.add('steel', on_axis(lathe([(0.0, -0.013), (0.017, -0.013), (0.020, 0.0), (0.017, 0.013), (0.0, 0.013)], n=12, axis='Z'), p, (0, 1, 0.36)), sharp=30)
    base = k.ob('part_spider_0')
    for i in range(4):
        o = base if i == 0 else base.copy()
        if i:
            o.data = base.data.copy()
            o.name = f'part_spider_{i}'
            bpy.context.scene.collection.objects.link(o)
        o['parts'], o['share'] = 'rotor_tail', 'spider'
        o.parent = hub
    for i in range(1, 4):
        bpy.data.objects[f'part_spider_{i}'].data.transform(Matrix.Rotation(i * math.pi / 2, 4, 'X'))
    af = airfoil(n=9, t=0.10)
    blades = []
    for i in range(4):
        dx = 0.045 * (i % 2)                                   # the two crossbeams lie one on the other
        rings = []
        for r in (0.345, 0.42, 0.52, 0.65, 0.95, 1.30, 1.58, 1.655, R_TAIL):
            twist = math.radians(-18.0) * (r / R_TAIL - 0.75)
            u = min(1.0, max(0.0, (0.62 - r) / 0.26))          # root: an oval torque tube
            k_ = 1.0 - (0.28 * (r - 1.58) / (R_TAIL - 1.58) if r > 1.58 else 0.0)
            pts = []
            for j, (xc, zc) in enumerate(af):
                a = 2 * math.pi * j / len(af)
                yy, xx = (xc - 0.25) * TR_CHORD, zc * TR_CHORD * k_
                yy = yy * (1 - u) + 0.072 * math.cos(a) * u
                xx = xx * (1 - u) + 0.034 * math.sin(a) * u
                pts.append((yy * math.sin(twist) + xx * math.cos(twist) + dx, yy * math.cos(twist) - xx * math.sin(twist), r))
            rings.append(np.array(pts))
        kt = Kit(M)
        kt.add('blade_flat', loft_rings(rings, cap_start='fan', cap_end='fan'), sharp=60)
        kt.add('rotor2', prim_rbox((0.030, 0.092, 0.330), (dx - 0.006, 0, 0.170), r=0.008, n=1), sharp=35)                      # flat spar out of the hub
        kt.add('rotor', prim_rbox((0.088, 0.160, 0.085), (dx, 0, 0.345), r=0.022, n=2), sharp=35)                            # root fitting
        kt.add('rotor', box_beam((dx * 0.8, -0.055, 0.335), (0.045, -0.118, 0.330), (0.034, 0.040), (0.020, 0.026), r=0.006), sharp=35)
        kt.add('steel', *[on_axis(prim_cylinder(0.0075, 0.0075, 0.098, n=6), (dx - 0.049, y, z), X) for y in (-0.050, 0.050) for z in (0.322, 0.370)], sharp=30)
        b = kt.ob(f'tail_blade_{i + 1}')
        b['parts'], b['share'] = b.name, f'tblade{i % 2}'
        b.parent = hub
        b.rotation_euler = (i * math.pi / 2, 0, 0)
        blades.append(b)
    blur = new_mesh_obj('rotor_tail_blur', *disc_mesh(0.18, R_TAIL + 0.01, 48, rings=4), mat=M['blur_tail'], smooth=True)
    # disc mesh is in local XY (normal Z); rotate so its normal is the shaft axis (local X of rotor_tail)
    blur.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
    blur.location = (TR_HUB[0] + 0.03 * math.cos(TR_CANT), TR_HUB[1], TR_HUB[2] + 0.03 * math.sin(TR_CANT))
    blur.rotation_euler = (0, -TR_CANT, 0)
    blur.parent = root
    return hub, blades, blur
