"""Two seated aircrew for the exterior GLB (node 'pilot'): flight helmet with visor and boom microphone, flight suit, survival
vest, harness, right hand on the cyclic, left hand on the collective, boots on the pedals. Seen through the cockpit windows
only: the rig hides the node in the cockpit view, where a head would enclose the camera.

One figure is built for the right seat and baked onto a small atlas (build.bake_crew: colour x soft light, like the seats);
the left-seat figure is a copy that shares its texels, so both are one mesh, one material, one draw. Plain colours, no
insignia or names. Design frame G (see lib.py), seat constants from interior.py."""
import math
import bpy
import numpy as np
from mathutils import Vector, Matrix
from lib import new_mesh_obj, prim_tube, prim_sphere, prim_rbox, merge_parts, loft_rings
import crew
import interior as I
import mats

COLORS = {   # sRGB, roughness (used by the bake only)
    'crew_suit': ('#6a664e', 0.9), 'crew_vest': ('#47463a', 0.85), 'crew_helmet': ('#4a4d40', 0.5),
    'crew_visor': ('#0c0d0e', 0.15), 'crew_skin': ('#a87a5c', 0.7), 'crew_glove': ('#3c3d33', 0.8),
    'crew_boot': ('#2b2722', 0.7), 'crew_strap': ('#2a2b2d', 0.9),
}
X = Vector((1, 0, 0))
ELBOW = {'R': lambda sx: Vector((sx + 0.245, 2.800, 1.405)), 'L': lambda sx: Vector((sx - 0.285, 2.655, 1.335))}


def KNEE(sx, s):
    return Vector((sx + s * 0.178, 3.085, 1.262))


def build_figure(parent, sx=I.SEAT_X):
    """Objects of one figure (one per colour) in the seat at x = sx."""
    parts = {}

    def add(key, vf):
        parts.setdefault(key, []).append(vf)

    def ball(key, c, scale, n=12, m=8):
        add(key, prim_sphere(1.0, n=n, m=m, center=tuple(c), scale=scale))

    ta = math.radians(13)                                      # back tilt of the seat (crew.crew_seat)
    up = Vector((0, -math.sin(ta), math.cos(ta)))
    fw = Vector((0, math.cos(ta), math.sin(ta)))
    hip = Vector((sx, I.SEAT_Y0 - 0.33, I.SEAT_ZP + 0.095))

    def torso(key, rows, n=14):
        """Elliptic sections up the back: (height along the back, half width, half depth, forward shift)."""
        rings = []
        for h, rx, ry, df in rows:
            c = hip + up * h + fw * df
            rings.append(np.array([tuple(c + X * (rx * math.cos(a)) + fw * (ry * math.sin(a)))
                                   for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]))
        add(key, loft_rings(rings, cap_start='fan', cap_end='fan'))
    torso('crew_suit', [(-0.10, 0.150, 0.095, 0.0), (0.0, 0.178, 0.125, 0.0), (0.14, 0.158, 0.115, 0.0), (0.30, 0.172, 0.122, 0.005),
                        (0.42, 0.190, 0.115, 0.0), (0.49, 0.165, 0.090, 0.0), (0.535, 0.090, 0.068, 0.005)])
    torso('crew_vest', [(0.08, 0.166, 0.128, 0.006), (0.18, 0.172, 0.142, 0.012), (0.34, 0.182, 0.148, 0.012), (0.44, 0.160, 0.126, 0.006)])
    for ox, h, w, tall in ((-0.095, 0.17, 0.085, 0.11), (0.095, 0.17, 0.085, 0.11), (-0.09, 0.32, 0.075, 0.09), (0.095, 0.31, 0.06, 0.12)):
        add('crew_vest', prim_rbox((w, tall, 0.045), tuple(hip + up * h + fw * 0.145 + X * ox), r=0.012, n=1, axes=(X, up, fw)))
    for s in (-1, 1):                                          # shoulder harness
        pts = [hip + up * 0.52 + X * (s * 0.085) - fw * 0.05, hip + up * 0.515 + X * (s * 0.085) + fw * 0.075,
               hip + up * 0.38 + X * (s * 0.075) + fw * 0.163, hip + up * 0.06 + X * (s * 0.02) + fw * 0.150]
        add('crew_strap', prim_tube([tuple(p) for p in pts], 0.016, n=5))
    # ---- head: helmet shell, ear cups, dark visor down, lower face, microphone boom, night-vision mount
    neck = hip + up * 0.50 + fw * 0.01
    head = Vector((sx, hip.y - 0.055, I.SEAT_ZP + 0.755))
    add('crew_suit', prim_tube([tuple(neck), tuple(head - Vector((0, 0.01, 0.07)))], [0.062, 0.056], n=10, cap=False))
    ball('crew_helmet', head, (0.122, 0.146, 0.134), n=16, m=10)
    ball('crew_visor', head + Vector((0, 0.030, -0.004)), (0.113, 0.135, 0.078), n=16, m=8)
    ball('crew_skin', head + Vector((0, 0.048, -0.078)), (0.060, 0.080, 0.066), n=10, m=6)
    for s in (-1, 1):
        ball('crew_helmet', head + Vector((s * 0.104, 0.012, -0.052)), (0.034, 0.050, 0.062), n=8, m=5)
    add('crew_helmet', prim_rbox((0.050, 0.022, 0.046), tuple(head + Vector((0, 0.138, 0.070))), r=0.006, n=1))
    boom = [head + Vector((-0.118, 0.045, -0.070)), head + Vector((-0.080, 0.118, -0.098)), head + Vector((-0.020, 0.140, -0.104))]
    add('crew_strap', prim_tube([tuple(p) for p in boom], 0.007, n=4))
    # ---- arms: right hand on the cyclic grip, left hand on the collective
    for s, elbow, grip in ((1, ELBOW['R'](sx), crew.grip_cyclic(sx)), (-1, ELBOW['L'](sx), crew.grip_collective(sx))):
        shoulder = hip + up * 0.445 + X * (s * 0.185)
        wrist = grip + (elbow - grip).normalized() * 0.075
        ball('crew_suit', shoulder, (0.062, 0.062, 0.066), n=9, m=5)
        add('crew_suit', prim_tube([tuple(shoulder), tuple(shoulder.lerp(elbow, 0.5)), tuple(elbow), tuple(elbow.lerp(wrist, 0.35)), tuple(wrist)],
                                   [0.054, 0.052, 0.045, 0.043, 0.032], n=9))
        ball('crew_glove', grip + Vector((0, -0.004, 0.012)), (0.040, 0.050, 0.044), n=8, m=5)
    # ---- legs around the cyclic, boots on the pedals (crew.pedals)
    for s in (-1, 1):
        hj, knee = hip + X * (s * 0.092) - Vector((0, 0, 0.012)), KNEE(sx, s)
        ball_ = crew.pad_pedal(sx, s)
        ankle, toe = ball_ + Vector((0, -0.165, -0.040)), ball_ + Vector((0, 0.0, 0.035))
        add('crew_suit', prim_tube([tuple(hj), tuple(hj.lerp(knee, 0.5)), tuple(knee), tuple(knee.lerp(ankle, 0.35)), tuple(ankle)],
                                   [0.086, 0.078, 0.062, 0.060, 0.046], n=10))
        add('crew_boot', prim_tube([tuple(ankle + Vector((0, -0.045, 0.02))), tuple(ankle.lerp(toe, 0.35)), tuple(toe)], [0.052, 0.050, 0.036], n=8))
    objs = []
    for key, group in parts.items():
        colour, rough = COLORS[key]
        v, f = merge_parts(group)
        o = new_mesh_obj(f'pilot_{key}', v, f, mats.principled(key, colour, rough=rough), smooth=True, sharp_deg=50)
        o.parent = parent
        objs.append(o)
    return objs


def add_copilot(ob):
    """Append the left-seat copy (same UVs, so the same texels) to the baked figure's mesh."""
    twin = ob.copy()
    twin.data = ob.data.copy()
    twin.data.transform(Matrix.Translation((-2 * I.SEAT_X, 0, 0)))
    bpy.context.scene.collection.objects.link(twin)
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob, twin], selected_editable_objects=[ob, twin]):
        bpy.ops.object.join()
    return ob


# ------------------------------------------------------------------------------------------------ the crew in the cockpit file
SUIT = ('#857c62', '#5d6749', '#4d4233')                    # as the army look of the shared kit (tools/assets/crew/kit.mjs)
VEST, WEB = '#4b4a38', '#2f2e27'


def _camo(p):
    """Which of the three suit colours: soft blotches of about 9 cm."""
    from mathutils import noise
    q = Vector(p) * 11.0
    a, b = noise.noise(q), noise.noise(q * 1.7 + Vector((7.3, 1.1, 4.2)))
    return SUIT[2] if b > 0.22 else SUIT[1] if a > 0.05 else SUIT[0]


def _body(name, parent, parts, like):
    """One mesh in the kit's material: colour per vertex, nothing else, so it joins the crew's single draw."""
    obs = []
    for key, vf in parts:
        o = new_mesh_obj(name, vf[0], vf[1], like.materials[0], smooth=True, sharp_deg=50)
        ref = like.color_attributes[0]
        lay = o.data.color_attributes.new('Color', ref.data_type, 'POINT')
        for v in o.data.vertices:
            lay.data[v.index].color = (*mats.srgb(_camo(v.co) if key == 'camo' else key)[:3], 1.0 if key in ('camo', VEST) else 0.5)      # (0.5: no cloth, for finish.dress)
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        obs.append(o)
    from lib import join
    ob = join(obs, name)
    ob.data.name = name
    ob.parent = parent
    return ob


def _torso(sx, head_too):
    """Trunk in the seat: suit with its collar, survival vest with pouches. The pilot whose eyes the camera has ends there
    (head_too: the other one has a neck and a helmet in the collar, crew.helmet)."""
    ta = math.radians(13)
    up, fw = Vector((0, -math.sin(ta), math.cos(ta))), Vector((0, math.cos(ta), math.sin(ta)))
    hip = Vector((sx, I.SEAT_Y0 - 0.33, I.SEAT_ZP + 0.095))
    out = []

    def rings(rows, n=26, m=16):
        R = np.array(rows, float)
        rows = [[np.interp(h, R[:, 0], R[:, k]) for k in range(4)] for h in np.linspace(R[0, 0], R[-1, 0], m)]
        rs = []
        for h, rx, ry, df in rows:
            c = hip + up * h + fw * df
            ring = []
            for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
                ca, sa = math.cos(a), math.sin(a)
                q = (abs(ca) ** 2.6 + abs(sa) ** 2.6) ** (-1 / 2.6)          # a chest is flatter than an ellipse
                ring.append(tuple(c + X * (rx * ca * q) + fw * (ry * sa * q)))
            rs.append(np.array(ring))
        return loft_rings(rs, cap_start='fan', cap_end='fan')
    out.append(('camo', rings([(-0.10, 0.145, 0.090, 0), (0.0, 0.172, 0.118, 0), (0.14, 0.152, 0.110, 0), (0.30, 0.168, 0.116, 0.005),
                               (0.42, 0.184, 0.108, 0), (0.47, 0.168, 0.090, 0), (0.505, 0.120, 0.074, 0), (0.535, 0.082, 0.066, 0.005)], m=22)))
    out.append((VEST, rings([(0.07, 0.158, 0.120, 0.006), (0.09, 0.166, 0.132, 0.010), (0.18, 0.168, 0.138, 0.012), (0.34, 0.176, 0.142, 0.012),
                             (0.42, 0.164, 0.128, 0.007), (0.445, 0.150, 0.112, 0.004), (0.475, 0.120, 0.078, 0)], m=20)))       # (its top edge ends inside the suit)
    for ox, h, w, tall, d in ((-0.108, 0.16, 0.080, 0.12, 0.055), (0.108, 0.16, 0.080, 0.12, 0.055), (0.0, 0.13, 0.090, 0.07, 0.035),
                              (-0.095, 0.31, 0.070, 0.10, 0.050), (0.098, 0.30, 0.056, 0.13, 0.048)):
        c = hip + up * h + fw * 0.148 + X * ox
        out.append((VEST, prim_rbox((w, tall, d), tuple(c), r=0.012, n=2, axes=(X, up, fw))))
        out.append((WEB, prim_rbox((w * 1.04, tall * 0.34, d * 1.10), tuple(c + up * tall * 0.36), r=0.010, n=1, axes=(X, up, fw))))
    for s in (-1, 1):                                       # over the ends of the kit's upper arms
        out.append(('camo', prim_sphere(1.0, n=14, m=9, center=tuple(hip + up * 0.447 + X * (s * 0.176)), scale=(0.064, 0.066, 0.068))))
    # (belts, buckle and the other pilot's helmet: crew.belts, crew.helmet)
    ring = lambda h, rx, ry: np.array([tuple(hip + up * h + fw * 0.006 + X * (rx * math.cos(a)) + fw * (ry * math.sin(a))) for a in np.linspace(0, 2 * math.pi, 26, endpoint=False)])
    out.append(('camo', loft_rings([ring(0.512, 0.094, 0.079), ring(0.545, 0.084, 0.072), ring(0.562, 0.081, 0.070), ring(0.566, 0.076, 0.065), ring(0.560, 0.072, 0.061), ring(0.530, 0.070, 0.059)])))
    if not head_too:
        out.append((WEB, loft_rings([ring(0.533, 0.071, 0.060), ring(0.5335, 0.030, 0.025)], cap_end='fan')))
    return out


def man_controls(inter, node=None):
    """Both pilots of the cockpit file from the shared crew kit (blender/common/crew_kit.py): hands on the cyclic and the
    collective, boots on the pedals, each below the control it holds. `node(name)`: the moving object; None = a still preview.
    Only after the bake: the parts keep the kit's vertex colours."""
    from mathutils import Euler, Quaternion
    from crew_kit import Crew
    kit = Crew('army')
    node = node or (lambda name: inter)
    ped = math.atan2(crew.PED_UP.z, crew.PED_UP.y)
    pn = Vector((0, -crew.PED_UP.z, crew.PED_UP.y))
    for sx, pre in ((I.SEAT_X, ''), (-I.SEAT_X, 'c')):
        ta = math.radians(13)
        up = Vector((0, -math.sin(ta), math.cos(ta)))
        hip = Vector((sx, I.SEAT_Y0 - 0.33, I.SEAT_ZP + 0.095))
        eR, eL = ELBOW['R'](sx), ELBOW['L'](sx)
        lean = Euler((math.radians(-12), 0, 0)).to_quaternion() @ Quaternion((0, 0, 1), 0.60)
        w = kit.hand(node('ctl_cyclic_' + ('R' if sx > 0 else 'L')), 'R', 'stick', at=crew.grip_cyclic(sx), turn=lean, tag=pre + 'R', elbow=eR)
        kit.sleeve(inter, 'R', w, eR, tag=pre + 'R')
        way = crew.COL_WAY
        w2 = kit.hand(node('ctl_collective'), 'L', 'twist', at=crew.grip_collective(sx), turn=Euler((math.atan2(way.z, way.y), 0, 0)).to_quaternion(),
                      tag=pre + 'L', elbow=eL)
        kit.sleeve(inter, 'L', w2, eL, tag=pre + 'L')
        for s, side, e in ((1, 'R', eR), (-1, 'L', eL)):
            kit.upper_arm(inter, side, e, hip + up * 0.445 + X * (s * 0.178))
            knee = KNEE(sx, s)
            kit.thigh(inter, side, hip + X * (s * 0.095), knee)
            ankle = kit.boot(node('ctl_pedal_' + side), side, at=crew.pad_pedal(sx, s) + pn * 0.013, turn=Euler((ped, 0, 0)).to_quaternion(), tag=pre + 'foot_' + side)
            kit.shin(inter, side, knee, ankle, tag=pre + 'foot_' + side)
            print('crew %s%s: arm %.3f + %.3f, leg %.3f + %.3f' % (pre, side, (e - hip - up * 0.445 - X * (s * 0.178)).length,
                  ((w if s > 0 else w2) - e).length, (knee - hip - X * (s * 0.095)).length, (ankle - knee).length))
        _body('crew_body' + pre, inter, _torso(sx, sx < 0), next(iter(kit.parts.values())))
    for o in [o for o in bpy.data.objects if o.name.startswith('boot_') and o.type == 'MESH']:
        lace(o)


def lace(ob):
    """Boot of the kit (toe along +y, z up): crossed laces over a tongue and a toe cap seam instead of its short dark bars."""
    import bmesh
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    ref = ob.data.color_attributes[0]
    layers = bm.verts.layers if ref.domain == 'POINT' else bm.loops.layers
    col = (layers.float_color if ref.data_type == 'FLOAT_COLOR' else layers.color)[ref.name]
    tone = lambda f: [(v if ref.domain == 'POINT' else l)[col] for v, l in zip(f.verts, f.loops)]
    bars = [f for f in bm.faces if all(max(c[:3]) < 0.03 for c in tone(f)) and f.calc_center_median().z > 0.045 and abs(f.calc_center_median().x) < 0.019]
    bmesh.ops.delete(bm, geom=bars, context='FACES')
    tree = BVHTree.FromBMesh(bm)

    def top(x, y, up):
        p, n, *_ = tree.ray_cast(Vector((x, y, 0.40)), Vector((0, 0, -1)))
        return p + n * up

    def tube(pts, r, n, colour):
        v, f = prim_tube([tuple(p) for p in pts], r, n=n, cap=False)
        vs = [bm.verts.new(p) for p in v]
        for q in f:
            face = bm.faces.new([vs[i] for i in q])
            face.smooth = True
            for vert, loop in zip(face.verts, face.loops):
                (vert if ref.domain == 'POINT' else loop)[col] = (*colour, 1.0)
    cord, seam = mats.srgb('#b3a688')[:3], mats.srgb('#4b3c29')[:3]
    ys = np.linspace(-0.078, 0.022, 7)
    for a, b in zip(ys, ys[1:]):
        for s in (-1, 1):
            tube([top(s * 0.017 * (1 - 2 * t), a + (b - a) * t, 0.0012 + (0.0010 if s > 0 else 0)) for t in (0, 0.33, 0.67, 1)], 0.0018, 3, cord)
    for s in (-1, 1):                                       # edge of the lacing
        tube([top(s * 0.0205, y, 0.0004) for y in np.linspace(-0.086, 0.030, 6)], 0.0023, 3, seam)
    tube([top(x, 0.046 - 9.0 * x * x, 0.0003) for x in np.linspace(-0.034, 0.034, 9)], 0.0015, 3, seam)
    bm.normal_update()
    bm.to_mesh(ob.data)
    bm.free()


def join_still(parts):
    """What never moves of the crew (trunks, thighs, upper arms) as one mesh; hands, sleeves, shins and boots stay apart."""
    from lib import join
    still = [o for o in parts if o.name.startswith(('crew_body', 'crew_thigh', 'crew_upper'))]
    for o in still:
        mw = o.matrix_world.copy()
        o.data = o.data.copy() if o.data.users > 1 else o.data
        o.data.transform(o.parent.matrix_world.inverted() @ mw)
        o.matrix_parent_inverse.identity()
        o.matrix_basis.identity()
    return join(still, 'crew_still')
