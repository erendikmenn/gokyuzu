"""The captain in the detailed flight deck: hands on the yoke and the thrust levers, forearms, upper arms, legs, boots on the
pedals (blender/common/crew_kit.py) and a jacket between them (torso() below: the kit has none), so that a look to the side
does not end at a loose sleeve. Added after the bake and the joins. The right-hand seat stays empty: the kit has no head, and
a body without one would look wrong from the captain's eye.

The thrust levers move the hand by half a metre, more than one forearm can follow: the game bends the arms at the elbow
(reach() here and in src/aircraft/b737/model.js, the same two-bone solution). It finds the shoulders at shoulder_L / _R."""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import fdlayout as FL
import interior as INT
from crew_kit import Crew

UPPER, FORE = 0.30, 0.275
YC = FL.EYE_CAPT[1]
# shoulders in the deck frame (13 cm behind the eye, 23 cm below it) and where the elbows like to point
SHOULDER = {'L': (3.225, YC - 0.200, 3.565), 'R': (3.220, YC + 0.195, 3.565)}
POLE = {'L': (0.55, -0.45, -0.70), 'R': (0.80, 0.10, -0.60)}


def W(x, y, z):
    return Vector([float(v) for v in INT.TB(x, y, z)])


def turn(d):
    return Vector((d[1], -d[0], d[2]))


def reach(shoulder, wrist, pole):
    """Elbow of an arm with fixed lengths. Too far away: the shoulder comes forward. Returns (shoulder, elbow)."""
    way = wrist - shoulder
    far = 0.985 * (UPPER + FORE)
    if way.length > far:
        shoulder = wrist - way.normalized() * far
        way = wrist - shoulder
    d = way.length
    u = way / d
    a = (UPPER ** 2 - FORE ** 2 + d * d) / (2 * d)
    side = pole - u * pole.dot(u)
    return shoulder, shoulder + u * a + side.normalized() * math.sqrt(max(UPPER ** 2 - a * a, 0.0))


def close_end(mesh):
    """The kit's upper arm ends at the shoulder in an open ring 4 mm wide; the captain's eye is a hand's width away and sees a hole."""
    top = max(v.co.y for v in mesh.vertices)
    ring = [v for v in mesh.vertices if v.co.y > top - 0.004 and math.hypot(v.co.x, v.co.z) < 0.0025]
    if not ring:
        raise RuntimeError('crew kit: no open ring at the shoulder of ' + mesh.name)
    for v in ring:
        v.co = (0.0, top, 0.0)


def torso(crew, room):
    """The jacket from the seat to the collar, in the cloth of the sleeves; static; it leans
    forward to the shoulders and stays 3 cm behind the eye at its nearest."""
    cloth = crew.parts['upper_airline_L']
    paint = cloth.color_attributes[0]
    shade = np.median(np.array([c.color[:] for c in paint.data]), 0)
    n, rings = 20, ((3.300, 3.080, 0.125, 0.180), (3.290, 3.180, 0.118, 0.172), (3.268, 3.300, 0.112, 0.168), (3.243, 3.420, 0.112, 0.184),
                    (3.228, 3.510, 0.104, 0.206), (3.222, 3.566, 0.092, 0.208), (3.222, 3.604, 0.078, 0.160), (3.224, 3.626, 0.066, 0.100),
                    (3.226, 3.655, 0.060, 0.066))
    ring = lambda x, z, a, b: [W(x + a * math.cos(t), YC + b * math.sin(t), z) for t in np.linspace(0, 2 * math.pi, n + 1)[:-1]]
    v = [p for r in rings for p in ring(*r)]
    f = [(k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j) for k in range(len(rings) - 1) for j in range(n)]
    f.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    mesh = bpy.data.meshes.new('crew_torso')
    mesh.from_pydata(v, [], f)
    mid = W(3.26, YC, 3.4)
    if sum((p.center - mid).dot(p.normal) for p in mesh.polygons) < 0:
        mesh.flip_normals()
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    col = mesh.color_attributes.new('Color', paint.data_type, paint.domain)
    for c in col.data:
        c.color = shade
    mesh.materials.append(cloth.materials[0])
    crew._link(bpy.data.objects.new('crew_torso', mesh), room, Matrix())


def build():
    crew = Crew('airline')
    room = bpy.data.objects['interior']
    torso(crew, room)
    ob = bpy.data.objects
    # left hand on the outboard horn of the wheel; the horn leans in at the top
    gx, gy, gz = INT.YOKE_GRIP
    hx, hz = INT.YOKE_HUB
    at = {'L': W(hx + gx, YC - gy, hz + gz)}
    pose = {'L': Matrix.Rotation(math.radians(8), 3, 'Y')}
    # right hand over both thrust levers (idle: 13.7 degrees aft), fingers a little to the right as the arm comes from the left
    lever = math.radians(13.7)
    r = FL.TQ_R + 0.215 + 0.020
    at['R'] = W(FL.TQ_PIVOT[0] + math.sin(lever) * r, 0.0, FL.TQ_PIVOT[1] + math.cos(lever) * r)
    pose['R'] = Matrix.Rotation(lever, 3, 'X') @ Matrix.Rotation(math.radians(-20), 3, 'Z')
    control = {'L': (ob['yoke_L'], 'yoke'), 'R': (ob['lever_thrust_1'], 'lever')}
    for s in ('L', 'R'):
        obj, grip = control[s]
        q = pose[s].to_quaternion()
        wrist = Matrix.Translation(at[s]) @ q.to_matrix().to_4x4() @ crew.empties['wrist_airline_%s_%s' % (grip, s)]
        shoulder, elbow = reach(W(*SHOULDER[s]), wrist, turn(POLE[s]))
        crew.hand(obj, s, grip, at=at[s], turn=q, elbow=elbow)
        crew.sleeve(room, s, wrist, elbow)
        close_end(crew.upper_arm(room, s, elbow, shoulder).data)
        crew._empty('shoulder_' + s, room, W(*SHOULDER[s]))
    # legs
    up, n = INT.pedal_axes()
    toes = Matrix.Rotation(math.pi / 2 - INT.PEDAL_TILT, 3, 'X').to_quaternion()
    for s, sign in (('L', -1), ('R', 1)):
        knee = W(2.880, YC + sign * 0.165, FL.SEAT_Z + 0.125)
        crew.thigh(room, s, W(3.285, YC + sign * 0.095, FL.SEAT_Z + 0.070), knee)
        ball = np.array((INT.PEDAL_FOOT[0], YC + sign * INT.PEDAL_DY, INT.PEDAL_FOOT[1])) + up * 0.135 + n * 0.013
        ankle = crew.boot(ob['rudder_pedal_' + s], s, at=W(*ball), turn=toes)
        crew.shin(room, s, knee, ankle)
