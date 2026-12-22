"""Ambient occlusion of the assembled airframe, baked with Cycles into the two texture sheets (ao_a.png, ao_b.png)."""
import os
import bpy

SKIN = ('airframe', 'flap', 'aileron', 'spoiler', 'elevator', 'rudder', 'door_', 'boom_tube')
HIDE = ('gear_', 'wheel_', 'fan_', 'boom_inner', 'director_lights', 'ruddevator')


def occlusion(sc, out, size=2048, samples=48):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    s.cycles.device = 'GPU'
    s.cycles.samples = samples
    world = bpy.data.worlds.new('ao')
    s.world = world
    world.light_settings.distance = 3.0
    images = {}
    for m in sc.mats:
        nt = m.node_tree
        img = bpy.data.images.new('ao_' + m.name[-1], size, size, alpha=False, float_buffer=False)
        img.generated_color = (1, 1, 1, 1)
        img.colorspace_settings.name = 'Non-Color'
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = img
        nt.nodes.active = n
        images[m.name[-1]] = img
    bpy.ops.object.select_all(action='DESELECT')
    first = None
    # the boom hangs at 30 degrees while the tail is baked, so its shadow is not printed on the belly
    for k, o in sc.nodes.items():
        if o.type != 'MESH':
            continue
        if k.startswith(HIDE):
            o.hide_render = True
        elif k.startswith(SKIN):
            o.select_set(True)
            first = first or o
    sc.nodes['boom_pitch'].rotation_mode = 'XYZ'
    sc.nodes['boom_pitch'].rotation_euler = (.52, 0, 0)
    bpy.context.view_layer.objects.active = first
    bpy.ops.object.bake(type='AO', margin=64, margin_type='EXTEND', use_clear=False)
    for k, img in images.items():
        img.filepath_raw = os.path.join(out, f'ao_{k}.png')
        img.file_format = 'PNG'
        img.save()
