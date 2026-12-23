"""Both pilots of the detailed flight deck, from the shared crew kit (blender/common/crew_kit.py) and airline_crew.py: the captain's left
hand round the outboard horn of the wheel, the right hand on the thrust levers, boots on the pedals; the first officer beside him, hands
at rest, feet on the linked pedals. Added after the bake and the joins; one material, so the whole crew is one draw call.

The eyes are 80 cm above the seat and 10 cm ahead of the hips (Boeing D6-58325-7), and the knees pass below the wheel. The thrust levers move
the hand by half a metre, more than one forearm can follow: the game bends the captain's arms at the elbow (reach() in airline_crew.py
and bindReach() in src/aircraft/b737/model.js, the same two-bone solution). It finds the shoulders at shoulder_L / _R."""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

import fdlayout as FL
import interior as INT
from airline_crew import CAPTAIN, SHOULDER, TROUSERS, TRUNK, UPPER, X, Body, lift, loose_grip, open_end, reach, shirt_sleeve, weave, woven, wrist_watch
from materials import TEX

HIP = (3.190, 3.060)                                    # (X, Z) in the deck frame
KNEE = (2.815, 0.275, 3.080)                            # X, either side of the pilot's middle, Z: apart and low, the horns of a turned wheel pass between them
POLE = {'L': (-0.45, -0.55, -0.70), 'R': (0.10, -0.80, -0.60)}      # where the elbows point (Blender axes)


def W(x, y, z):
    return Vector([float(v) for v in INT.TB(x, y, z)])


def turn(axis, degrees):
    return Matrix.Rotation(math.radians(degrees), 3, axis)


def build():
    """-> (meshes of the captain's body, static meshes of the first officer) for the culling of unseen faces"""
    from crew_kit import Crew
    kit = Crew('airline')
    ob = bpy.data.objects
    room = ob['interior']
    like = next(iter(kit.parts.values()))
    woven(like.materials[0], os.path.join(TEX, 'ck_cloth.png'))
    before = set(room.children_recursive)
    gx, gy, gz = INT.YOKE_GRIP
    lever, r = math.radians(FL.THR_IDLE), FL.TQ_R + 0.215 + 0.020          # thrust levers at idle
    up, n = INT.pedal_axes()
    toes = turn('X', 90 - math.degrees(INT.PEDAL_TILT)).to_quaternion()
    for yc, pre in ((FL.EYE_CAPT[1], ''), (FL.EYE_FO[1], 'c')):
        me = Body(W(HIP[0], yc, HIP[1]), W(FL.EYE_CAPT[0] + (.075 if pre else 0), yc, FL.EYE_CAPT[2] - (.045 if pre else 0)), TRUNK if pre else CAPTAIN)
        me.trunk()
        if pre:
            me.head()
        legs = {}
        for side, s in (('L', -1), ('R', 1)):
            ball = np.array((INT.PEDAL_FOOT[0], yc + s * INT.PEDAL_DY, INT.PEDAL_FOOT[1])) + up * 0.135 + n * 0.013
            tag = pre + 'foot_' + side
            ankle = kit.boot(ob['rudder_pedal_' + side], side, at=W(*ball), turn=toes, tag=tag)
            hip, knee = me.at(.0, s * .095, .0), W(KNEE[0], yc + s * KNEE[1], KNEE[2])
            me.leg(hip, knee)
            legs[side] = hip, knee
            shirt_sleeve(kit.shin(room, side, knee, ankle, tag=tag), TROUSERS, creases=(23 + (side == 'R'), ((.06, .06, 10, .0045, .12, .016), (.32, .07, 12, .0055, .12, .015))))
            weave(ob['boot_' + side + ('.001' if pre else '')])
        if pre:
            rest = lambda side, s: legs[side][0].lerp(legs[side][1], .74) + Vector((-s * .012, 0, .092 if s < 0 else .058))
            pose = {side: (rest(side, s), turn('Z', s * 34) @ turn('X', -12), 'lever', room) for side, s in (('L', -1), ('R', 1))}
        else:
            pose = {'L': (W(INT.YOKE_HUB[0] + gx, yc - gy, INT.YOKE_HUB[1] + gz), turn('Y', 9) @ turn('Z', INT.GRIP_TURN), 'yoke', ob['yoke_L']),
                    'R': (W(FL.TQ_PIVOT[0] + math.sin(lever) * r, 0.0, FL.TQ_PIVOT[1] + math.cos(lever) * r), Matrix.Rotation(lever, 3, 'X') @ turn('Z', -20), 'lever', ob['lever_thrust_1'])}
        for side, (at, pointing, grip, control) in pose.items():
            s = -1 if side == 'L' else 1
            q = pointing.to_quaternion()
            wrist = Matrix.Translation(at) @ q.to_matrix().to_4x4() @ kit.empties['wrist_airline_%s_%s' % (grip, side)]
            joint = me.at(SHOULDER[1], s * SHOULDER[0])
            shoulder, elbow = reach(joint, wrist, Vector(POLE[side]) if not pre else Vector((s * .42, -.6, -.3)))
            kit.hand(control, side, grip, at=at, turn=q, tag=pre + side, elbow=elbow)
            bpy.context.view_layer.update()
            hand = ob['hand_' + pre + side]
            if side == 'L':
                wrist_watch(hand, wrist, elbow)
            weave(hand)
            if not pre:
                loose_grip(control, side, at)
            seed = 3 + 2 * len(pre) + (side == 'R')
            fore = kit.sleeve(room, side, wrist, elbow, tag=pre + side)
            shirt_sleeve(fore, creases=(seed, ((.035, .05, 15, .0052, .11, .012), (.13, .05, 9, .0034, .12, .013), (.225, .03, 9, .0036, .10, .010))))
            arm = kit.upper_arm(room, side, elbow, shoulder)
            open_end(arm, UPPER)
            shirt_sleeve(arm, creases=(seed + 10, ((.05, .05, 13, .0050, .11, .013), (.17, .07, 9, .0034, .12, .014))))
            if pre:
                me.elbow(elbow, fore, arm)
            else:
                kit._empty('shoulder_' + side, room, joint)
            print('crew %s%s: shoulder moved %.3f, elbow %s' % (pre, side, (joint - shoulder).length, np.round(INT.from_b(elbow), 2)))
        me.join('crew_body' + pre, room, like)
    new = [o for o in set(room.children_recursive) - before if o.type == 'MESH']
    lift(new)
    return [ob['crew_body']], [o for o in new if o.parent is room and (o.name.startswith(('sleeve_c', 'crew_bodyc', 'hand_c')) or (o.name.startswith('crew_') and o.name.endswith('.001')))]
