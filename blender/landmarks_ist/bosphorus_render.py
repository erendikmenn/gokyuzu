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
from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from istkit import lin  # noqa: E402
from bosphorus_details import railing_height  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets/ist/landmarks'
TERRAIN = ROOT / '.cache/assets/assets/ist/terrain'
OUT = ROOT / 'renders/bridges/blender4'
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


def height_grid(info, level, i, j):
    tile = TERRAIN / f'hz/{level}/{i // 2}_{j // 2}.bin'
    if not tile.exists():
        return None
    data = zlib.decompress(tile.read_bytes())
    n = struct.unpack_from('<H', data)[0]
    keys = list(zip(data[4:4+2*n:2], data[5:4+2*n:2]))
    if (i % 2, j % 2) not in keys:
        return None
    off = ((4 + 2*n + 3) // 4) * 4 + keys.index((i % 2, j % 2)) * info['tileBytes']
    zmin, step = struct.unpack_from('<ff', data, off)
    parts = np.frombuffer(data, np.uint8, count=2*67*67, offset=off+8).reshape(2,67,67)
    u = parts[0].astype(np.int32) * 256 + parts[1]
    heights = (np.cumsum(np.cumsum((u >> 1) ^ -(u & 1), axis=1), axis=0) & 65535) * step + zmin
    return heights[1:66,1:66]


def terrain(meta):
    """Decode the same bordered height records as terrain-heights.js. Image tiles carry land coverage."""
    header = zlib.decompress((TERRAIN / 'index.bin').read_bytes())
    info = json.loads(header[4 : 4 + struct.unpack_from('<I', header)[0]])
    scale = info['rootSize'] / 64
    ox, oz = meta['origin']['x'], meta['origin']['z']
    sn, cs = math.sin(meta['heading']), math.cos(meta['heading'])
    i0 = int((ox - info['rootMinX']) / scale)
    j0 = int((oz - info['rootMinZ']) / scale)
    half = meta['bridge']['half']
    approach_tiles = {
        (int((ox + x*cs + station*sn - info['rootMinX'])/scale),
         int((oz + x*sn - station*cs - info['rootMinZ'])/scale))
        for side in (-1, 1) for x in (-90, 0, 90)
        for station in side*np.arange(half-215, half+285, 45)
    }
    for i in range(i0 - 2, i0 + 3):
        for j in range(j0 - 2, j0 + 3):
            img = TERRAIN / f'img/6/{i}_{j}.webp'
            if not img.exists():
                continue
            heights = height_grid(info, 6, i, j)
            if heights is None:
                continue
            # Use the published 8 m triangles around both shores in the inspection scene.
            if (i, j) in approach_tiles:
                fine = np.empty((257,257))
                for dj in range(4):
                    for di in range(4):
                        child = height_grid(info, 8, 4*i+di, 4*j+dj)
                        if child is None:
                            # Unpublished subtiles inherit the parent surface (usually open water).
                            patch = heights[dj*16:dj*16+17, di*16:di*16+17]
                            sample = np.linspace(0, 16, 65)
                            across = np.array([np.interp(sample, np.arange(17), row) for row in patch])
                            child = np.array([np.interp(sample, np.arange(17), col) for col in across.T]).T
                        fine[64*dj:64*dj+65,64*di:64*di+65] = child
                heights = fine
            else:
                heights = heights - 0.25
            count = heights.shape[0]
            quads = count - 1
            vertices, faces = [], []
            for r in range(count):
                for c in range(count):
                    dx = info['rootMinX'] + (i + c / quads) * scale - ox
                    dz = info['rootMinZ'] + (j + r / quads) * scale - oz
                    vertices.append((dx * cs + dz * sn, dx * sn - dz * cs, heights[r, c]))
                    a = r * count + c
                    if c < quads and r < quads:
                        faces.extend([(a, a+count, a+count+1), (a, a+count+1, a+1)])
            mat, bs = solid('land', (0.22, 0.29, 0.15))
            tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
            tex.image = bpy.data.images.load(str(img))
            mat.node_tree.links.new(tex.outputs['Color'], bs.inputs['Base Color'])
            mat.node_tree.links.new(tex.outputs['Alpha'], bs.inputs['Alpha'])
            obj = mesh('Copernicus', vertices, faces, mat)
            for face in obj.data.polygons:
                face.use_smooth = True
            uv = obj.data.uv_layers.new()
            uv.data.foreach_set(
                'uv', [v for face in faces for idx in face for v in (idx % count / quads, 1 - idx // count / quads)]
            )


def world(scene):
    scene.world = bpy.data.worlds.new('sky')
    scene.world.use_nodes = True
    w = scene.world.node_tree
    bg = w.nodes.get('Background')
    tex = w.nodes.new('ShaderNodeTexCoord')
    sep = w.nodes.new('ShaderNodeSeparateXYZ')
    ramp = w.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.55, 0.74, 0.93, 1)
    ramp.color_ramp.elements[1].color = (0.12, 0.32, 0.68, 1)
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
    bpy.context.object.rotation_euler = Vector((-0.70, 0.42, -0.64)).to_track_quat('-Z', 'Y').to_euler()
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


def night_surfaces(key, sun, bg, heading):
    bg.inputs[1].default_value = 0.025
    sun.energy = 0.035
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        nodes, links = m.node_tree.nodes, m.node_tree.links
        bs = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not bs or not ('_bridgeled' in m.name or ('bs_yss' in m.name and '_cable' in m.name)):
            continue
        color, gain = '#fa2534', 0.82
        if '_suspender_' in m.name:
            color = '#383842'
        elif '_edge_bridgeled' in m.name:
            color, gain = ('#d4bbff' if key == 'fsm' else '#ff2921'), 1.35
        elif '_tower_bridgeled' in m.name and key != 'yss':
            color, gain = ('#ffd2a0' if key == 'bogazici' else '#d6e2ff'), 0.42
        bs.inputs['Emission Color'].default_value = (*lin(color), 1)
        bs.inputs['Emission Strength'].default_value = gain
        if '_tower_bridgeled' in m.name:
            coord = nodes.new('ShaderNodeNewGeometry')
            sep = nodes.new('ShaderNodeSeparateXYZ')
            ramp = nodes.new('ShaderNodeMapRange')
            ramp.interpolation_type = 'SMOOTHSTEP'
            for name, v in [('From Min', 63 if key == 'fsm' else 4), ('From Max', 330 if key == 'yss' else 165),
                            ('To Min', 1.32*gain), ('To Max', 0.48*gain)]:
                ramp.inputs[name].default_value = v
            links.new(coord.outputs['Position'], sep.inputs[0])
            links.new(sep.outputs['Z'], ramp.inputs['Value'])
            strength = ramp.outputs[0]
            if key == 'bogazici':
                # Same face orientation and painted-panel luminance as the night WebGL material.
                cs, sn = math.cos(heading), math.sin(heading)
                facing = nodes.new('ShaderNodeVectorMath')
                facing.operation = 'DOT_PRODUCT'
                facing.inputs[1].default_value = Vector((0.70*cs-0.67*sn, 0.70*sn+0.67*cs, 0.16)).normalized()
                links.new(coord.outputs['Normal'], facing.inputs[0])
                absolute = nodes.new('ShaderNodeMath')
                absolute.operation = 'ABSOLUTE'
                links.new(facing.outputs['Value'], absolute.inputs[0])
                face = nodes.new('ShaderNodeMath')
                face.operation = 'MULTIPLY_ADD'
                face.inputs[1].default_value, face.inputs[2].default_value = 0.45, 0.55
                links.new(absolute.outputs[0], face.inputs[0])
                brightness = nodes.new('ShaderNodeRGBToBW')
                base = bs.inputs['Base Color']
                if base.is_linked:
                    links.new(base.links[0].from_socket, brightness.inputs[0])
                else:
                    brightness.inputs[0].default_value = base.default_value
                panels = nodes.new('ShaderNodeMapRange')
                panels.inputs['From Min'].default_value = 0.22/1.35
                panels.inputs['From Max'].default_value = 1/1.35
                panels.inputs['To Min'].default_value = 0.22
                links.new(brightness.outputs[0], panels.inputs['Value'])
                for factor in [face.outputs[0], panels.outputs[0]]:
                    product = nodes.new('ShaderNodeMath')
                    product.operation = 'MULTIPLY'
                    links.new(strength, product.inputs[0])
                    links.new(factor, product.inputs[1])
                    strength = product.outputs[0]
            links.new(strength, bs.inputs['Emission Strength'])


def night_points(key, meta, eye, forward, fov, height_px):
    """Camera-facing discs with a soft luminous core, sized in rendered pixels as in createGlow."""
    lights = meta['lights'] + meta['bridgeLights']
    if key != 'yss':
        H, x0, x1, z0 = (537, 15.3, 16.5, 71) if key == 'bogazici' else (545, 17.6, 19.4, 70.5)
        for side in (-1, 1):
            for i, s in enumerate(np.linspace(-H, H, round(2 * H / 10) + 1)[1:-1], 1):
                u = (s / H) ** 2
                color, size, gain = '#dbe8ff', 2.6, 1.25
                if key == 'fsm':
                    color, size, gain = ('#7a3cff' if i % 3 else '#2f6bff'), 3.0, 1.45
                lights.append({'p': [side * (x0 + (x1 - x0) * u), z0 + (164 - z0) * u, s],
                               'c': color, 's': size, 'i': gain})
    right = forward.cross(Vector((0, 0, 1))).normalized()
    up = right.cross(forward).normalized()
    scale = height_px / (2*math.tan(math.radians(fov)/2))
    groups = {}
    for light in lights:
        x, h, minus_s = light['p']
        centre = Vector((x, -minus_s, h))
        depth = (centre-eye).dot(forward)
        if depth <= 0.1:
            continue
        px = light['s'] * scale / depth
        is_lamp = light.get('k', 'lamp') == 'lamp'
        t = min(1.0, max(0.0, ((centre-eye).length-2200)/7800))
        reach = 1 - t*t*(3-2*t) if is_lamp else 1
        if reach == 0:
            continue
        min_px = 1 + 2.5*reach if is_lamp else 2.2
        gain = light.get('i', 1)*1.2*min(1, max(0.62 if is_lamp else 0, px/min_px))*reach**2
        radius = 0.5*max(min_px, px)*depth/scale
        if is_lamp:
            centre += (eye-centre) * min((0.9+depth/scale)/depth, 4/depth, 0.45)
        verts, faces, levels = groups.setdefault(light['c'], ([], [], []))
        levels.extend([gain]*4)
        start = len(verts)
        for u, v in [(-1,-1), (1,-1), (1,1), (-1,1)]:
            verts.append(centre + radius*(right*u+up*v))
        faces.append(tuple(range(start, start+4)))
    objects = []
    for color, (verts, faces, levels) in groups.items():
        m, bs = solid('LED '+color, (0,0,0))
        bs.inputs['Emission Color'].default_value = (*lin(color), 1)
        attr = m.node_tree.nodes.new('ShaderNodeAttribute')
        attr.attribute_name = 'lamp_gain'
        m.node_tree.links.new(attr.outputs['Fac'], bs.inputs['Emission Strength'])
        nodes, links = m.node_tree.nodes, m.node_tree.links
        distance = nodes.new('ShaderNodeVectorMath')
        distance.operation = 'DISTANCE'
        distance.inputs[1].default_value = (0.5,0.5,0)
        links.new(nodes.new('ShaderNodeTexCoord').outputs['UV'], distance.inputs[0])
        fade = nodes.new('ShaderNodeMapRange')
        fade.interpolation_type = 'SMOOTHERSTEP'
        fade.inputs['From Max'].default_value = 0.5
        fade.inputs['To Min'].default_value = 1
        fade.inputs['To Max'].default_value = 0
        links.new(distance.outputs['Value'], fade.inputs['Value'])
        links.new(fade.outputs[0], bs.inputs['Alpha'])
        obj = mesh('fixtures', verts, faces, m)
        intensity = obj.data.attributes.new('lamp_gain', 'FLOAT', 'POINT')
        intensity.data.foreach_set('value', [2.5*v for v in levels])
        uv = obj.data.uv_layers.new()
        uv.data.foreach_set('uv', [0,0,1,0,1,1,0,1]*len(faces))
        objects.append(obj)
    return objects


def render(key):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    meta = json.loads((ASSETS / f'{key}.json').read_bytes())
    source = ASSETS / '_orig' / f'{key}.glb'
    bpy.ops.import_scene.gltf(filepath=str(source if source.exists() else ASSETS / f'{key}.glb'))
    near = list(bpy.context.selected_objects)
    bpy.ops.import_scene.gltf(filepath=str(ASSETS / '_orig' / f'{key}_lod1.glb'))
    medium = list(bpy.context.selected_objects)
    bpy.ops.import_scene.gltf(filepath=str(ASSETS / f'{key}_lod2.glb'))
    far = list(bpy.context.selected_objects)
    cables = []
    for obj in near + medium:
        if obj.type != 'MESH' or not any(m and m.name.endswith('_cable') for m in obj.data.materials):
            continue
        data = obj.data
        base = np.array([v.co[:] for v in data.vertices])
        normals = np.zeros_like(base)
        for loop, normal in zip(data.loops, data.corner_normals):
            normals[loop.vertex_index] = normal.vector
        cables.append((obj, base, normals))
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
    road = np.array([[d['s'], d['top'] - railing_height(key)] for d in b['deck']])
    s = -H * 0.35
    lane = 12 if key == 'yss' else 3
    stage['surucu'] = (
        (-lane, s, np.interp(s, road[:, 0], road[:, 1]) + 1.7),
        (-lane, -H, mid + (36 if key == 'yss' else 9)),
        50,
    )
    stage['kule'] = ((-92, -H + 94, meta['bridge']['towerTop'] - 17), (0, -H, meta['bridge']['towerTop'] - 24), 45)
    stage['deck'] = ((-45,-H*0.25,mid+6),(0,-H*0.85,mid-2),55)
    # Fit to tower tips, foundations and road intersections in each 01_genel_yan photo.
    match, roll = {
        'bogazici': (((562.42,-250.07,9.21),(477.29,-301.37,20.21),26.424), -0.255),
        'fsm': (((1020.0,200.0,8.33),(921.31,184.01,10.36),45.171), -0.190),
        'yss': (((2940.0,-150.0,8.14),(2840.09,-146.38,10.25),23.099), 1.344),
    }[key]
    stage['foto_aci'] = match
    if key == 'bogazici':
        # Orchestrator's settled free camera, converted from world east/south to the bridge frame.
        cs, sn = math.cos(meta['heading']), math.sin(meta['heading'])
        dx, dz = 4400-b['x'], -1700-b['z']
        eye = np.array((cs*dx+sn*dz, sn*dx-cs*dz, 12.0))
        hdg = math.radians(13.6)
        sight = np.array((math.sin(hdg-meta['heading']), math.cos(hdg-meta['heading']), math.tan(math.radians(4.5))))
        stage['foto_aci'], roll = (eye, eye+100*sight, 17), 0
        stage['ortakoy'] = ((121,-580,21), (0,-646,36), 48)
        stage['beylerbeyi'] = ((-125,619,27), (0,664,34), 50)
        stage['kenar_ayagi'] = ((37,-732,42), (9,-757,46), 46)
    if key == 'fsm':
        stage['ankraj'] = ((-42,-705,77), (-19.4,-765,70), 38)
        stage['kutu_kiris'] = ((-27,-110,47), (4,-165,64), 51)
    if key == 'yss':
        stage['kiyi'] = ((-130,-550,64), (0,-666,9), 48)
    stage['gece'] = ((-H * 1.65, -H * 0.95, mid + 35), (0, 0, mid + 30), 43)
    stage['side300_night'] = stage['side300']
    stage['lowpass_night'] = stage['lowpass']
    stage['2km_night'] = ((-2050, 0, mid+15), (0,0,mid+20), 44)
    stage['6km_night'] = ((-6100, 0, mid+65), (0,0,mid+20), 38)
    if key == 'bogazici':
        stage['kule_night'] = stage['kule']
        stage['10km_night'] = ((-10000,0,mid+120), (0,0,mid+20), 17)
    fixtures = []
    for view, (pos, look, fov) in stage.items():
        scene.render.resolution_x, scene.render.resolution_y = (1440, 960) if view == 'foto_aci' else (1280, 720)
        scene.cycles.use_denoising = view != 'gece' and not view.endswith('_night')
        if view == 'gece':
            night_surfaces(key, sun, bg, meta['heading'])
        camera.location = pos
        orientation = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y')
        if view == 'foto_aci':
            orientation @= Quaternion((0,0,1), -math.radians(roll))
        camera.rotation_euler = orientation.to_euler()
        camera.data.lens = camera.data.sensor_height / (2 * math.tan(math.radians(fov)/2))
        distance = math.hypot(pos[0],pos[1])
        use_lod = sum(distance >= row['dist'] for row in meta['lods'][:2])
        for lod, group in enumerate([near, medium, far]):
            for obj in group:
                obj.hide_render = lod != use_lod
        if view == 'gece' or view.endswith('_night'):
            for obj in fixtures:
                bpy.data.objects.remove(obj, do_unlink=True)
            fixtures = night_points(key, meta, Vector(pos), (Vector(look)-Vector(pos)).normalized(),
                                    fov, scene.render.resolution_y)
        forward = np.array((Vector(look)-Vector(pos)).normalized())
        pixel = 2 * math.tan(math.radians(fov)/2) / scene.render.resolution_y
        for obj, base, normals in cables:
            if obj.hide_render:
                continue
            transform = np.array(obj.matrix_world)
            depth = np.maximum(0, (base @ transform[:3,:3].T + transform[:3,3] - pos) @ forward)
            t = np.clip((depth*0.5 - 2500)/1500, 0, 1)
            radius = depth*pixel*0.5*(1-t*t*(3-2*t))
            obj.data.vertices.foreach_set('co', (base+normals*radius[:,None]).astype('f').ravel())
            obj.data.update()
        scene.render.filepath = str(OUT / f'{key}_{view}.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for key in sys.argv[sys.argv.index('--') + 1 :]:
        render(key)
