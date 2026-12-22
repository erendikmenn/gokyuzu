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
import interior as I
import mats

COLORS = {   # sRGB, roughness (used by the bake only)
    'crew_suit': ('#6a664e', 0.9), 'crew_vest': ('#47463a', 0.85), 'crew_helmet': ('#4a4d40', 0.5),
    'crew_visor': ('#0c0d0e', 0.15), 'crew_skin': ('#a87a5c', 0.7), 'crew_glove': ('#3c3d33', 0.8),
    'crew_boot': ('#2b2722', 0.7), 'crew_strap': ('#2a2b2d', 0.9),
}
X = Vector((1, 0, 0))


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
    collective = Vector((sx - 0.33, 3.05, 1.005))
    for s, elbow, grip in ((1, Vector((sx + 0.235, 2.81, 1.44)), Vector((sx + 0.005, 3.205, I.FLOOR_CP + 0.67))),
                           (-1, Vector((sx - 0.265, 2.73, 1.37)), collective)):
        shoulder = hip + up * 0.445 + X * (s * 0.185)
        wrist = grip + (elbow - grip).normalized() * 0.075
        ball('crew_suit', shoulder, (0.062, 0.062, 0.066), n=9, m=5)
        add('crew_suit', prim_tube([tuple(shoulder), tuple(shoulder.lerp(elbow, 0.5)), tuple(elbow), tuple(elbow.lerp(wrist, 0.35)), tuple(wrist)],
                                   [0.054, 0.052, 0.045, 0.043, 0.032], n=9))
        ball('crew_glove', grip + Vector((0, -0.004, 0.012)), (0.040, 0.050, 0.044), n=8, m=5)
    # ---- legs around the cyclic, boots on the pedals (crew.pedals)
    for s in (-1, 1):
        hj, knee = hip + X * (s * 0.092) - Vector((0, 0, 0.012)), Vector((sx + s * 0.175, 3.10, 1.265))
        ankle, toe = Vector((sx + s * 0.128, 3.555, 0.875)), Vector((sx + s * 0.125, 3.795, 0.965))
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
