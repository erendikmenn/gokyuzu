"""Both pilots of the detailed A320 flight deck, from the shared crew kit (blender/common/crew_kit.py): the captain's left hand on the
side stick, the right hand on the thrust levers, boots on the pedals; the first officer beside him with the hands at rest. The kit has
no trunk and no head, so both are made here in the kit's material (colour per vertex): the whole crew stays one draw call.

They fly in shirt sleeves, as crews do: white shirt with epaulettes (four bars, three for the first officer), tie, dark trousers. The
kit's uniform jacket gives the sleeves with their folds; shirt_sleeve() takes the gold rings off and colours the cloth.
One small grey weave (ck_cloth.png, cockpit_tex.py) lies over all cloth, multiplied by the colour per vertex; skin, straps and shoes
sit on a plain spot of it.

Added after the bake and the joins. The captain has no neck: the camera sits where his eyes are and comes down to a hand's breadth above
it when the head looks down. The chest closes in a smooth slope that runs back below the camera, shirt and tie with it.
The thrust levers move the hand farther than a forearm can follow, so the game bends the captain's arms at the elbow: reach() here
and bindReach() in src/aircraft/a320neo/model.js are the same solution; it starts at the nodes shoulder_L / _R."""
import math
import os

import bpy
from mathutils import Matrix, Vector

import cockpit
import cockpit_layout as CL
from airline_crew import CAPTAIN, SHIN, SHOULDER, THIGH, TROUSERS, TRUNK, X, Body, lift, loose_grip, open_end, reach, shirt_sleeve, weave, woven, wrist_watch

HIP = dict(s=2.405, z=-0.050)
POLE = {'L': (-0.45, -0.55, -0.75), 'R': (0.55, -0.25, -0.80)}      # where the elbows point (Blender axes)


def build(room):
    """Adds the crew below `room` (the node interior). -> static meshes of the first officer (for the culling of unseen faces)"""
    from crew_kit import Crew
    kit = Crew('airline')
    ob = bpy.data.objects
    like = next(iter(kit.parts.values()))
    woven(like.materials[0], os.path.join(cockpit.TEX, 'ck_cloth.png'))
    fr = next(p for p in CL.all_panels() if p['name'] == 'ped_main')
    fr, w = fr['frame'], fr['w']
    lever = fr.p(w / 2, CL.QUAD['yc'], -CL.QUAD['depth']) + fr.N * (CL.QUAD['R'] + 0.146)
    before = set(room.children_recursive)
    for sx, pre in ((-CL.EYE['y'], ''), (CL.EYE['y'], 'c')):
        me = Body(CL.B(HIP['s'], sx, HIP['z']), CL.B(CL.EYE['s'], sx, CL.EYE['z']), TRUNK if pre else CAPTAIN)
        me.trunk()
        if pre:
            me.head()
        out = -1 if sx < 0 else 1
        stick = Vector(CL.B(CL.STICK['s'], out * CL.STICK['y'], CL.CONS_Z)) + Vector((0, .016, .118))
        o_side, i_side = ('L', 'R') if sx < 0 else ('R', 'L')
        pose = {o_side: (stick, Matrix.Rotation(math.radians(-20) * out, 3, 'Z') @ Matrix.Rotation(math.radians(-8), 3, 'X') @ Matrix.Rotation(math.radians(-12) * out, 3, 'Y'), 'stick', ob['ck_stick_' + ('fo' if pre else 'capt')])}
        if pre:                                                      # left hand on the thigh
            knee = me.hip + X * -.12 + Vector((0, .30, .070))
            pose[i_side] = (knee, Matrix.Rotation(math.radians(-22), 3, 'Z') @ Matrix.Rotation(math.radians(-6), 3, 'X'), 'lever', room)
        else:
            pose[i_side] = (Vector(lever), Matrix.Rotation(math.radians(-30), 3, 'Z'), 'lever', ob['ck_thr_1'])
        for side, (at, turn, grip, control) in pose.items():
            s = -1 if side == 'L' else 1
            q = turn.to_quaternion()
            wrist = Matrix.Translation(at) @ q.to_matrix().to_4x4() @ kit.empties['wrist_airline_%s_%s' % (grip, side)]
            joint = me.at(SHOULDER[1], s * SHOULDER[0])
            pole = Vector(POLE[side])
            if pre and side == 'L':
                pole = Vector((-.5, -.5, -.3))
            shoulder, elbow = reach(joint, wrist, pole)
            kit.hand(control, side, grip, at=at, turn=q, tag=pre + side, elbow=elbow)
            bpy.context.view_layer.update()
            hand = ob['hand_' + pre + side]
            if side == 'L':
                wrist_watch(hand, wrist, elbow)
            weave(hand)
            if not pre and side == 'R':
                loose_grip(control, side, at)
            seed = 3 + 2 * len(pre) + (side == 'R')
            fore = kit.sleeve(room, side, wrist, elbow, tag=pre + side)
            shirt_sleeve(fore, creases=(seed, ((.035, .05, 15, .0052, .11, .012), (.13, .05, 9, .0034, .12, .013), (.225, .03, 9, .0036, .10, .010))))
            upper = kit.upper_arm(room, side, elbow, shoulder)
            open_end(upper, (shoulder - elbow).length)
            shirt_sleeve(upper, creases=(seed + 10, ((.05, .05, 13, .0050, .11, .013), (.17, .07, 9, .0034, .12, .014))))
            if pre:
                me.elbow(elbow, fore, upper)
            else:
                kit._empty('shoulder_' + side, room, joint)
            print('crew %s%s: shoulder moved %.3f, elbow s %.2f y %.2f z %.2f' % (pre, side, (joint - shoulder).length, CL.S_CG - elbow.y, elbow.x, elbow.z))
        for side, s in (('L', -1), ('R', 1)):
            pedal = ob['ck_pedal_%s_%s' % ('fo' if pre else 'capt', side)]
            tilt = math.radians(CL.PEDAL['tilt'])
            upw, nrm = Vector((0, math.sin(tilt), math.cos(tilt))), Vector((0, -math.cos(tilt), math.sin(tilt)))
            ball = Vector(CL.B(CL.PEDAL['s'], sx + s * CL.PEDAL['dy'], CL.PEDAL['z'])) + upw * .010 + nrm * .017
            tag = pre + 'foot_' + side
            ankle = kit.boot(pedal, side, at=ball, turn=Matrix.Rotation(math.pi / 2 - tilt, 3, 'X').to_quaternion(), tag=tag)
            hip = me.at(.0, s * .095, .0)
            _, knee = reach(hip, ankle, Vector((s * .18, .3, 1)), THIGH, SHIN)
            me.leg(hip, knee)
            shirt_sleeve(kit.shin(room, side, knee, ankle, tag=tag), TROUSERS, creases=(23 + (side == 'R'), ((.06, .06, 10, .0045, .12, .016), (.32, .07, 12, .0055, .12, .015))))
            weave(ob['boot_' + side + ('.001' if pre else '')])
            print('crew %s knee s %.2f y %.2f z %.2f' % (tag, CL.S_CG - knee.y, knee.x, knee.z))
        me.join('crew_body' + pre, room, like)
    lift(o for o in set(room.children_recursive) - before if o.type == 'MESH')
    return [o for o in room.children_recursive if o not in before and o.type == 'MESH' and o.parent is room and
            (o.name.startswith(('sleeve_c', 'crew_bodyc')) or (o.name.startswith('crew_') and o.name.endswith('.001')))]
