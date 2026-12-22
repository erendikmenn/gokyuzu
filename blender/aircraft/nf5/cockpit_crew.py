"""The pilot in the detailed cockpit: gloves, sleeves, legs and boots from the shared kit (blender/common/crew_kit.py), on the
stick, both throttles and the pedals. Added after the bake (build.py cockpit()), so it can change without a new bake.
Points in the cockpit's frame (s aft, y right, z up); the shoulders stay behind the eye, out of the view ahead."""
import math

import bmesh
import numpy as np
from mathutils import Matrix, Vector

import cockpit as CK
import geom as G


def _at(s, y, z):
    return G.bl(s + CK.DS, y, z + CK.DZ)


STICK = (5.359, 0.0, 1.806)                  # the middle of the grip, which leans 10 degrees aft
THROTTLE = (5.330, -0.2995, 1.870)
# The right forearm lies on the thigh, the elbow outboard of it: legs apart round the stick, thighs low
ELBOW = {'R': (5.590, 0.240, 2.005), 'L': (5.585, -0.330, 1.905)}
SHOULDER = {'R': (0.225, 5.850, 2.100), 'L': (0.205, 5.835, 2.075)}
HIP = 0.122, 5.780, 1.728
KNEE = 0.196, 5.385, 1.832
BALL = 0.157, 5.012, 1.530
TOES = 0.95


def trim(root, eye):
    """Drops the faces that point away from every place the pilot's head can be: undersides of legs and arms, palms on the grip.
    `slack` allows for the turn of a part that moves with a control (sine of the angle)."""
    heads = [Vector(eye) + Vector(d) for d in ((0, 0, 0), (.15, 0, 0), (-.15, 0, 0), (0, .15, 0), (0, -.10, 0), (0, 0, .12), (0, 0, -.10))]
    before = after = 0
    for ob in root.children_recursive:
        if ob.type != 'MESH' or not ob.data.materials or ob.data.materials[0].name != 'crew':
            continue
        slack = 0.05 if ob.name.startswith(('crew_upper', 'crew_thigh')) else 0.40
        turn, at = ob.matrix_world.to_quaternion(), ob.matrix_world
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        away = []
        for f in bm.faces:
            n, c = turn @ f.normal, at @ f.calc_center_median()
            if all(n.dot((h - c).normalized()) < -slack for h in heads):
                away.append(f)
        before += len(bm.faces)
        bmesh.ops.delete(bm, geom=away, context='FACES')
        after += len(bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
    print('crew: %d of %d faces can face the pilot' % (after, before))


SUIT = (0.120, 0.0095, 0.0125)                # linear; the red flight suit of the team, as on the pilot seen from outside


def dye(root):
    """The kit's cloth is sage green. Türk Yıldızları pilots fly in red (photograph of 71-3046, docs/aircraft/akrobasi.md); the
    folds and seams stay, as shades of the new colour. Gloves and boots keep the kit's colours."""
    for ob in root.children_recursive:
        if ob.type != 'MESH' or not ob.name.startswith(('sleeve_', 'crew_upper', 'crew_thigh')):
            continue
        paint = ob.data.color_attributes['Color']
        c = np.empty(len(paint.data) * 4, np.float32)
        paint.data.foreach_get('color', c)
        c = c.reshape(-1, 4)
        cloth = (c[:, 1] > c[:, 0] * 0.95) & (c[:, 1] > c[:, 2] * 1.15)
        shade = c[cloth, 1] / np.median(c[cloth, 1])
        c[cloth, :3] = np.clip(np.array(SUIT) * shade[:, None], 0, 1)
        paint.data.foreach_set('color', c.ravel())
        print('crew: %s, %.0f %% of the colours are cloth' % (ob.name, cloth.mean() * 100))


def add(parts, room):
    from crew_kit import Crew
    crew = Crew('flight')
    turn = lambda *a: Matrix.Rotation(a[0], 3, a[1]).to_quaternion()                                             # noqa: E731
    wrist = crew.hand(parts['cockpit_stick'], 'R', 'stick', at=_at(*STICK), turn=turn(math.radians(10.4), 'X') @ turn(0.62, 'Z'), elbow=_at(*ELBOW['R']))
    crew.sleeve(room, 'R', wrist, _at(*ELBOW['R']))
    wrist = crew.hand(parts['cockpit_throttle'], 'L', 'throttle', at=_at(*THROTTLE), elbow=_at(*ELBOW['L']))
    crew.sleeve(room, 'L', wrist, _at(*ELBOW['L']))
    for side, sd in (('L', -1), ('R', 1)):
        p = lambda q: _at(q[1], sd * q[0], q[2])                                                                 # noqa: E731
        crew.upper_arm(room, side, _at(*ELBOW[side]), p(SHOULDER[side]))
        crew.thigh(room, side, p(HIP), p(KNEE))
        ankle = crew.boot(parts['cockpit_pedal_' + side], side, at=p(BALL), turn=(TOES, 0, 0))
        crew.shin(room, side, p(KNEE), ankle)
    trim(room, _at(5.72, 0.0, 2.30))
    dye(room)
