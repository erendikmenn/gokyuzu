"""Inspect the delivered bridges with CPU Cycles. Uses exported pre-KTX geometry and the map's cached terrain.
Run from the repo root: blender -b -P blender/landmarks_ist/bosphorus_render.py -- bogazici fsm yss
"""

import json
import math
from pathlib import Path
import struct
import sys
import zlib

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets/ist/landmarks'
TERRAIN = ROOT / '.cache/assets/assets/ist/terrain'
OUT = ROOT / 'renders/bridges/blender'
BEFORE = ROOT / 'renders/bridges/before'


def solid(name, color, roughness=0.8):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Roughness'].default_value = roughness
    return m, bs


def mesh(name, vertices, faces, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def terrain(meta):
    """Decode the same bordered height records as terrain-heights.js. Image tiles carry land coverage."""
    header = zlib.decompress((TERRAIN / 'index.bin').read_bytes())
    info = json.loads(header[4 : 4 + struct.unpack_from('<I', header)[0]])
    scale = info['rootSize'] / 64
    ox, oz = meta['origin']['x'], meta['origin']['z']
    sn, cs = math.sin(meta['heading']), math.cos(meta['heading'])
    i0 = int((ox - info['rootMinX']) / scale)
    j0 = int((oz - info['rootMinZ']) / scale)
    for i in range(i0 - 2, i0 + 3):
        for j in range(j0 - 2, j0 + 3):
            tile = TERRAIN / f'hz/6/{i // 2}_{j // 2}.bin'
            img = TERRAIN / f'img/6/{i}_{j}.webp'
            if not tile.exists() or not img.exists():
                continue
            data = zlib.decompress(tile.read_bytes())
            n = struct.unpack_from('<H', data)[0]
            keys = list(zip(data[4 : 4 + n * 2 : 2], data[5 : 4 + n * 2 : 2]))
            if (i % 2, j % 2) not in keys:
                continue
            off = ((4 + 2 * n + 3) // 4) * 4 + keys.index((i % 2, j % 2)) * info['tileBytes']
            zmin, step = struct.unpack_from('<ff', data, off)
            parts = np.frombuffer(data, np.uint8, count=2 * 67 * 67, offset=off + 8).reshape(2, 67, 67)
            u = parts[0].astype(np.int32) * 256 + parts[1]
            heights = (np.cumsum(np.cumsum((u >> 1) ^ -(u & 1), axis=1), axis=0) & 65535) * step + zmin
            vertices, faces = [], []
            for r in range(65):
                for c in range(65):
                    dx = info['rootMinX'] + (i + c / 64) * scale - ox
                    dz = info['rootMinZ'] + (j + r / 64) * scale - oz
                    vertices.append((dx * cs + dz * sn, dx * sn - dz * cs, heights[r + 1, c + 1] - 0.25))
                    a = r * 65 + c
                    if c < 64 and r < 64:
                        faces.append((a, a + 65, a + 66, a + 1))
            mat, bs = solid('land', (0.22, 0.29, 0.15))
            tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
            tex.image = bpy.data.images.load(str(img))
            mat.node_tree.links.new(tex.outputs['Color'], bs.inputs['Base Color'])
            mat.node_tree.links.new(tex.outputs['Alpha'], bs.inputs['Alpha'])
            obj = mesh('Copernicus', vertices, faces, mat)
            uv = obj.data.uv_layers.new()
            uv.data.foreach_set(
                'uv', [v for face in faces for idx in face for v in (idx % 65 / 64, 1 - idx // 65 / 64)]
            )


def world(scene):
    scene.world = bpy.data.worlds.new('sky')
    scene.world.use_nodes = True
    w = scene.world.node_tree
    bg = w.nodes.get('Background')
    tex = w.nodes.new('ShaderNodeTexCoord')
    sep = w.nodes.new('ShaderNodeSeparateXYZ')
    ramp = w.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.69, 0.81, 0.91, 1)
    ramp.color_ramp.elements[1].color = (0.19, 0.41, 0.71, 1)
    w.links.new(tex.outputs['Normal'], sep.inputs[0])
    invert = w.nodes.new('ShaderNodeMath')
    invert.operation = 'MULTIPLY'
    invert.inputs[1].default_value = -2.8
    w.links.new(sep.outputs['Z'], invert.inputs[0])
    w.links.new(invert.outputs[0], ramp.inputs[0])
    w.links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.82
    bpy.ops.object.light_add(type='SUN', location=(-180, -180, 400))
    sun = bpy.context.object.data
    bpy.context.object.rotation_euler = (math.radians(38), math.radians(-32), math.radians(-25))
    sun.energy, sun.angle = 3.1, math.radians(2.4)
    sea, bs = solid('Strait', (0.025, 0.145, 0.20), 0.26)
    noise = sea.node_tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 0.63
    coord = sea.node_tree.nodes.new('ShaderNodeTexCoord')
    sea.node_tree.links.new(coord.outputs['Object'], noise.inputs['Vector'])
    bump = sea.node_tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.22
    bump.inputs['Distance'].default_value = 0.22
    sea.node_tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    sea.node_tree.links.new(bump.outputs[0], bs.inputs['Normal'])
    mesh(
        'Bosphorus',
        [(-16000, -16000, 0), (16000, -16000, 0), (16000, 16000, 0), (-16000, 16000, 0)],
        [(0, 1, 2, 3)],
        sea,
    )
    return sun, bg


def night(scene, key, meta, sun, bg):
    bg.inputs[1].default_value = 0.025
    sun.energy = 0.035
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        bs = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bs and ('_tower_bridgeled' in m.name or ('bs_yss' in m.name and '_suspender_cable' in m.name)):
            bs.inputs['Emission Color'].default_value = (0.955, 0.018, 0.036, 1)
            bs.inputs['Emission Strength'].default_value = 0.72 if '_tower_' in m.name else 0.34
    lights = meta['lights'] + meta['bridgeLights']
    if key != 'yss':
        H, x0, x1, z0 = (537, 15.3, 16.5, 71) if key == 'bogazici' else (545, 17.6, 19.4, 70.5)
        for side in (-1, 1):
            for s in np.linspace(-H, H, round(2 * H / 10) + 1)[1:-1]:
                u = (s / H) ** 2
                lights.append({'p': [side * (x0 + (x1 - x0) * u), z0 + (164 - z0) * u, s], 'c': '#dbe8ff', 's': 2.2})
    groups = {}
    for light in lights:
        verts, faces = groups.setdefault(light['c'], ([], []))
        x, h, minus_s = light['p']
        r = max(light['s'] * 0.42, 1.05)
        idx = len(verts)
        verts.extend(
            [
                (x + r, -minus_s, h),
                (x, -minus_s + r, h),
                (x - r, -minus_s, h),
                (x, -minus_s - r, h),
                (x, -minus_s, h + r),
                (x, -minus_s, h - r),
            ]
        )
        for j in range(4):
            faces.extend([(idx + j, idx + (j + 1) % 4, idx + 4), (idx + (j + 1) % 4, idx + j, idx + 5)])
    for color, (verts, faces) in groups.items():
        rgb = [((int(color[i : i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (1, 3, 5)]
        m, bs = solid('LED ' + color, rgb)
        bs.inputs['Emission Color'].default_value = (*rgb, 1)
        bs.inputs['Emission Strength'].default_value = 4.0
        mesh('fixtures', verts, faces, m)


def render(key):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    meta = json.loads((ASSETS / f'{key}.json').read_bytes())
    source = ASSETS / '_orig' / f'{key}.glb'
    bpy.ops.import_scene.gltf(filepath=str(source if source.exists() else ASSETS / f'{key}.glb'))
    terrain(meta)
    sun, bg = world(scene)
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.clip_start, camera.data.clip_end = 0.12, 30000
    camera.data.sensor_fit = 'VERTICAL'
    scene.camera = camera
    b = meta['bridge']
    H = b['half']
    mid = min(b['deck'], key=lambda d: abs(d['s']))['top']
    stage = {'side300': ((-300, -H, mid + 15), (0, -H * 0.55, mid + 40), 60)}
    records = json.loads((BEFORE / 'shots_night.json').read_bytes()) + json.loads((BEFORE / 'shots.json').read_bytes())
    for rec in records:
        mode = rec['pose'].get('cam')
        if not rec['file'].startswith(key + '_') or mode not in ('chase', 'cockpit'):
            continue
        wx, h, wz = rec['cam']['pos']
        dx, dz = wx - b['x'], wz - b['z']
        cs, sn = math.cos(meta['heading']), math.sin(meta['heading'])
        x, y = dx * cs + dz * sn, dx * sn - dz * cs
        if mode == 'chase':
            # Same settled eye and chase look-ahead as src/ui/camera.js. F-16 spawn speed is 180 m/s.
            altitude = max(25, b['clear'] - 28)
            arm_height = h - rec['pose']['ac']['alt']
            distance = math.hypot(x + 450, y)
            speed_t = (180 - 50) / (330 - 50)
            fov = 57 + 12 * speed_t**2 * (3 - 2 * speed_t)
            stage['lowpass'] = (
                (x, y, altitude + arm_height),
                (-450 + 3 * distance, 0, altitude + 0.62 * arm_height),
                fov,
            )
        else:
            # The before capture stores the eye; bridgePoses supplies the horizontal sightline.
            target = np.array([350, H * 0.65])
            target /= np.linalg.norm(target)
            h += mid + 30 - rec['pose']['ac']['alt']
            stage['cockpit'] = (
                (x, y, h),
                (x + target[0] * 100, y + target[1] * 100, h - 100 * math.tan(math.radians(2))),
                74,
            )
    road = np.array([[d['s'], d['top'] - 1.4] for d in b['deck']])
    s = -H * 0.35
    lane = 12 if key == 'yss' else 3
    stage['surucu'] = (
        (-lane, s, np.interp(s, road[:, 0], road[:, 1]) + 1.7),
        (-lane, -H, mid + (36 if key == 'yss' else 9)),
        50,
    )
    stage['kule'] = ((-92, -H + 94, meta['bridge']['towerTop'] - 17), (0, -H, meta['bridge']['towerTop'] - 24), 45)
    if key == 'bogazici':
        match = ((-155, -H + 185, 7), (0, -H - 27, 76), 48)
    elif key == 'fsm':
        match = ((260, -H + 170, 9), (0, -H, 73), 39)
    else:
        match = ((420, -H - 250, 9), (0, -H + 328, 212), 52)
    stage['foto_aci'] = match
    stage['gece'] = ((-H * 1.65, -H * 0.95, mid + 35), (0, 0, mid + 30), 43)
    for view, (pos, look, fov) in stage.items():
        scene.render.resolution_x, scene.render.resolution_y = (
            (960, 1280)
            if view == 'foto_aci' and key == 'fsm'
            else (1280, 854)
            if view == 'foto_aci' and key == 'bogazici'
            else (1280, 720)
        )
        if view == 'gece':
            night(scene, key, meta, sun, bg)
        camera.location = pos
        camera.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
        camera.data.angle = math.radians(fov)
        scene.render.filepath = str(OUT / f'{key}_{view}.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for key in sys.argv[sys.argv.index('--') + 1 :]:
        render(key)
