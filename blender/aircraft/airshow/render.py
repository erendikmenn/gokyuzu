"""Render the menu and gallery from the same original models used in flight.

After building and compressing the game art, run
blender -b -t 8 --python-exit-code 1 -P blender/aircraft/airshow/render.py -- f35
Append --quick for menu-only previews, --only thumb for one finished picture, or
--source path.glb for an uncompressed build when Blender lacks the Draco importer.
"""
import argparse
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'blender' / 'common'))
from util import add_camera, add_sun, nishita_sky  # noqa: E402


def matte(name, rgb, roughness):
    material = bpy.data.materials.new(name)
    if material.node_tree is None:
        material.use_nodes = True
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = roughness
    return material


def apron(z):
    ground = matte('Apron aggregate', (.147, .151, .158), .83)
    tree = ground.node_tree
    shader = tree.nodes['Principled BSDF']
    coords = tree.nodes.new('ShaderNodeTexCoord')
    noise = tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 2.5
    noise.inputs['Detail'].default_value = 5
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (.119, .125, .136, 1)
    ramp.color_ramp.elements[1].color = (.22, .216, .211, 1)
    tree.links.new(coords.outputs['Object'], noise.inputs['Vector'])
    tree.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'], shader.inputs['Base Color'])
    bpy.ops.mesh.primitive_plane_add(size=3600, location=(0, 0, z))
    bpy.context.object.data.materials.append(ground)
    seam = matte('Concrete joint', (.083, .091, .105), .96)
    for i in range(-9, 10):
        for axis in (0, 1):
            location = [0, 0, z + .0008]
            location[axis] = i * 5.4 - 1.19
            bpy.ops.mesh.primitive_plane_add(size=1, location=location)
            strip = bpy.context.object
            strip.scale = (160, .016, 1) if axis else (.016, 160, 1)
            strip.data.materials.append(seam)
    yellow = matte('Sun faded paint', (.68, .43, .067), .86)
    for y in (-9.63, -9.4):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, y, z + .0016))
        line = bpy.context.object
        line.scale = (57, .124, 1)
        line.data.materials.append(yellow)


def build(aircraft, source):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=str(source))
    # Open the doors as far as the game does (`gear` and `axes` in the model.js of each
    # aircraft). glTF (x, y, z) maps to Blender (x, -z, y).
    # The KAAN's doors are shut again once the legs are down, without the covers of the leg slots; so are the F-35's long
    # doors over the main wheels (gear_door_wheel_*).
    slots = bpy.data.objects.get('gear_slots')
    if slots:
        for part in (slots, *slots.children_recursive):
            part.hide_render = True
    rise, nose, main = (.075, 1.62, .92) if aircraft == 'f35' else (0, 1.75, 1.85)
    for side, sign in [] if slots else [('L', -1), ('R', 1)]:
        for group, travel, slope in [('nose', nose, rise), ('main', main, 0)]:
            part = bpy.data.objects['gear_door_' + group + '_' + side]
            part.rotation_mode = 'QUATERNION'
            part.rotation_quaternion = Quaternion(Vector((0, -sign, -sign * slope)).normalized(), travel)
    aperture = bpy.data.materials.get('canopy_glass')
    if aperture:
        shader = aperture.node_tree.nodes.get('Principled BSDF')
        if shader:
            shader.inputs['Alpha'].default_value = .51
            shader.inputs['Roughness'].default_value = .155
            shader.inputs['Metallic'].default_value = .22
    floor = bpy.data.objects['contact_nose'].matrix_world.translation.z
    if not -3 < floor < -1:
        raise ValueError('Unexpected aircraft coordinates')
    apron(floor + .002)
    sky = nishita_sky(17, 229, .36)
    for n in sky.node_tree.nodes:
        if n.type == 'TEX_SKY' and hasattr(n, 'sun_intensity'):
            n.sun_intensity = .35
    sun = add_sun(17, 229, 3.2, 1.25)
    sun.data.color = (1., .865, .713)
    scene.render.engine = 'CYCLES'
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.transparent_max_bounces = 6
    scene.cycles.seed = 35
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = -.68
    scene.render.resolution_percentage = 100
    scene.render.image_settings.color_mode = 'RGB'
    return scene


def render(args):
    src = args.source or ROOT / 'assets' / 'aircraft' / args.aircraft / '_orig' / (args.aircraft + '.glb')
    if not src.is_file():
        raise FileNotFoundError(src)
    dest = args.output or ROOT / 'renders' / 'aircraft' / args.aircraft
    dest.mkdir(parents=True, exist_ok=True)
    scene = build(args.aircraft, src)
    scale = 1.0 if args.aircraft == 'f35' else 1.4
    angles = {
        'thumb': ((-15.7, 16.8, .61), (.11, .91, -.21), 48),
        'hero': ((-15.7, 16.8, .61), (.11, .91, -.21), 48),
        'rear': ((12.9, -19.9, 6.2), (0, -1.5, .15), 52),
        'front': ((4.85, 22.35, -1.11), (0, .23, .11), 54),
        'detail': ((-7, 10.5, 2.65), (0, 4.08 if scale == 1 else 4.9, .68), 62),
    }
    for name, (pos, look, lens) in angles.items():
        if args.quick and name != 'thumb' or args.only and name != args.only:
            continue
        small = name == 'thumb'
        scene.render.resolution_x = 800 if small else 1920
        scene.render.resolution_y = 450 if small else 1080
        scene.cycles.samples = 8 if args.quick else 48
        scene.render.image_settings.file_format = 'JPEG'
        scene.render.image_settings.quality = 94
        camera = add_camera([x*scale for x in pos], [x*scale for x in look], lens, name)
        camera.data.clip_end = 2500
        scene.camera = camera
        scene.render.filepath = str(dest / (name + '.jpg'))
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('aircraft', choices=('f35', 'kaan'))
    parser.add_argument('--quick', action='store_true')
    parser.add_argument('--only', choices=('thumb', 'hero', 'rear', 'front', 'detail'))
    parser.add_argument('--source', type=Path)
    parser.add_argument('--output', type=Path)
    render(parser.parse_args(sys.argv[sys.argv.index('--') + 1:]))
