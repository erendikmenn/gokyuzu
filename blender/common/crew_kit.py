"""The crew of a cockpit for the Blender builds: hands on the controls, forearms, upper arms, legs, boots.

The parts come from blender/common/crew_kit.glb (written by `node tools/assets/crew/build.mjs`, which also explains the frames).
Everything here is in Blender axes: x right, y ahead, z up, metres, world space, all controls at rest.

    from crew_kit import Crew                                    # blender/common on sys.path
    crew = Crew('flight')                                        # flight | army | airline
    wrist = crew.hand(stick, 'R', 'stick', at=grip_centre)       # below the moving object `stick`
    crew.sleeve(interior, 'R', wrist, elbow)                     # elbow about 0.25 ... 0.29 m from the wrist
    crew.upper_arm(interior, 'R', elbow, shoulder)
    crew.thigh(interior, 'R', hip, knee)
    ankle = crew.boot(pedal_r, 'R', at=ball_of_the_foot, tag='foot_R')
    crew.shin(interior, 'R', knee, ankle, tag='foot_R')

Grips (frame: the origin is on the control at mid-palm): stick and yoke stand along +z, twist lies along +y, throttle is a
block 66 x 92 x 62 mm, lever one of 104 x 42 x 44 mm. A stick between the knees: turn=(0, 0, 0.6) for the right hand, so that
the arm comes from the elbow without a bend at the wrist.

Add the crew after baking and joining: it is not part of a baked atlas, and a joined hand would no longer move.
The hands have fixed shapes; for another size of control the Node kit takes `shape`.

The game ties sleeve_<tag> to wrist_<tag> (src/aircraft/cockpit-arms.js) and draws all of it in one call
(src/aircraft/cockpit-parts.js); the parts keep their own material 'crew' (vertex colours, no texture) for that.
"""
import math
import os

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

GLB = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'crew_kit.glb')
LENGTH = dict(sleeve=0.27, upper=0.28, thigh=0.43, shin=0.40)     # as in tools/assets/crew/kit.mjs
AHEAD = Vector((0, 1, 0))


def _material():
    for mat in bpy.data.materials:
        if mat.get('crew_kit'):
            return mat
    mat = bpy.data.materials.new('crew')
    mat['crew_kit'] = 1
    if hasattr(mat, 'use_nodes'):
        mat.use_nodes = True
    mat.use_backface_culling = True
    tree = mat.node_tree
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = 0.84
    shader.inputs['Metallic'].default_value = 0.0
    paint = tree.nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'Color'
    tree.links.new(paint.outputs['Color'], shader.inputs['Base Color'])
    return mat


class Crew:
    def __init__(self, look='flight', glb=GLB):
        self.look = look
        before = {k: set(getattr(bpy.data, k)) for k in ('objects', 'materials', 'collections')}
        bpy.ops.import_scene.gltf(filepath=glb)
        new = [o for o in bpy.data.objects if o not in before['objects']]
        self.parts, self.empties = {}, {}
        for o in new:
            name = o.name.split('.')[0]
            if o.type == 'MESH':
                mesh = o.data
                mesh.use_fake_user = True
                mesh.color_attributes[0].name = 'Color'
                self.parts[name] = mesh
            else:
                self.empties[name] = o.matrix_world.translation.copy()
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        for m in [m for m in bpy.data.materials if m not in before['materials']]:
            bpy.data.materials.remove(m)
        for mesh in self.parts.values():
            mesh.materials.clear()
            mesh.materials.append(_material())
        for c in [c for c in bpy.data.collections if c not in before['collections']]:
            bpy.data.collections.remove(c)

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _link(obj, parent, world):
        for c in (parent.users_collection if parent and parent.users_collection else [bpy.context.scene.collection]):
            c.objects.link(obj)
        if parent:
            bpy.context.view_layer.update()
            obj.parent = parent
            obj.matrix_parent_inverse = Matrix()
            obj.rotation_mode = 'QUATERNION'
            obj.matrix_basis = parent.matrix_world.inverted() @ world
        else:
            obj.rotation_mode = 'QUATERNION'
            obj.matrix_basis = world
        bpy.context.view_layer.update()
        return obj

    @staticmethod
    def _pose(at, turn):
        q = turn if isinstance(turn, Quaternion) else Euler(turn or (0, 0, 0)).to_quaternion()
        return Matrix.Translation(Vector(at)) @ q.to_matrix().to_4x4()

    def _part(self, kind, key, name, parent, world, stretch=1.0):
        mesh = self.parts[kind + '_' + key].copy()
        mesh.use_fake_user = False
        mesh.name = name
        if stretch != 1.0:
            mesh.transform(Matrix.Diagonal((1, stretch, 1, 1)))
        return self._link(bpy.data.objects.new(name, mesh), parent, world)

    def _limb(self, kind, side, name, parent, start, end):
        start, way = Vector(start), Vector(end) - Vector(start)
        world = Matrix.Translation(start) @ AHEAD.rotation_difference(way).to_matrix().to_4x4()
        return self._part(kind, self.look + '_' + side, name, parent, world, way.length / LENGTH[kind])

    def _empty(self, name, parent, world):
        return self._link(bpy.data.objects.new(name, None), parent, Matrix.Translation(world))

    # ------------------------------------------------------------------ parts
    def hand(self, control, side, grip, at, turn=None, tag=None, elbow=None):
        """Hand below the moving object `control`, with wrist_<tag>. Returns the wrist (world). With `elbow` the bend at the
        wrist is checked: turn the hand or move the elbow when it is more than 40 degrees at rest."""
        tag = tag or side
        world = self._pose(at, turn)
        key = '%s_%s_%s' % (self.look, grip, side)
        self._part('hand', key, 'hand_' + tag, control, world)
        wrist = world @ self.empties['wrist_' + key]
        self._empty('wrist_' + tag, control, wrist)
        if elbow is not None:
            arm = world.to_3x3() @ (self.empties['elbow_' + key] - self.empties['wrist_' + key])
            bend = math.degrees(arm.angle(Vector(elbow) - wrist))
            if bend > 40:
                print('crew: %s (%s) bends %.0f degrees at the wrist' % (tag, grip, bend))
        return wrist

    def sleeve(self, parent, side, wrist, elbow, tag=None):
        return self._limb('sleeve', side, 'sleeve_' + (tag or side), parent, elbow, wrist)

    def upper_arm(self, parent, side, elbow, shoulder):
        return self._limb('upper', side, 'crew_upper_' + side, parent, elbow, shoulder)

    def thigh(self, parent, side, hip, knee):
        return self._limb('thigh', side, 'crew_thigh_' + side, parent, hip, knee)

    def shin(self, parent, side, knee, ankle, tag=None):
        return self._limb('shin', side, 'sleeve_' + (tag or 'foot_' + side), parent, knee, ankle)

    def boot(self, pedal, side, at, turn=None, tag=None):
        tag = tag or 'foot_' + side
        world = self._pose(at, turn)
        self._part('boot', self.look + '_' + side, 'boot_' + side, pedal, world)
        ankle = world @ self.empties['ankle_%s_%s' % (self.look, side)]
        self._empty('wrist_' + tag, pedal, ankle)
        return ankle
