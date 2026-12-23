"""Cockpit texture bake: art atlas (UV 'art') + soft interior light / ambient occlusion -> one unique-UV colour map.

1. every baked cockpit mesh gets a second UV layer 'bake' (smart project, panels/consoles/ICP scaled up for more texels,
   packed together into one 0..1 layout)
2. Cycles bakes the art through UV 'art', sky irradiance with the airframe and tub as occluders, and short-range AO.
3. blender/common/ck_finish.py adds worn edges, paint grain and the roughness / metal of each paint (cockpit_props.png)
   -> f22_cockpit.jpg (4096^2) and f22_cockpit_orm.png (1024^2). The final material uses UV 'bake' for both and a second
   UV set for the backlight of the white keys.
"""
import os
import hashlib
from pathlib import Path
import numpy as np
import bpy
import ck_finish as F
from geom import Y

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TEX = os.path.join(REPO, 'assets', 'aircraft', 'f22', 'tex')
CACHE = os.environ.get('F22_BAKE_CACHE') or os.path.join(REPO, 'assets', 'aircraft', 'f22', '_bake')
SRC = os.path.join(REPO, 'assets', 'aircraft', 'f22', 'src')

DETAIL_SCALE = 2.4          # texel density boost for faces mapped to panel / console / ICP art


def _is_detail_uv(uvs):
    """Face UVs inside the high-detail art regions (panels, consoles, ICP, walls) -> boost."""
    import cklayout as L
    for name in ('pan_C', 'pan_L', 'pan_R', 'pan_K', 'icp', 'lcon', 'rcon', 'master', 'rail_L', 'rail_R', 'eject', 'breakers', 'service', 'connect'):
        u0, v0, u1, v1 = L.region_uv(name)
        if all(u0 - 1e-4 <= u <= u1 + 1e-4 and v0 - 1e-4 <= v <= v1 + 1e-4 for (u, v) in uvs):
            return True
    return False


def make_bake_uv(objs, margin=0.0012):
    """Unique UV layout over all objects (one shared 0..1 space)."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        me = o.data
        if 'bake' in me.uv_layers:
            me.uv_layers.remove(me.uv_layers['bake'])
        lay = me.uv_layers.new(name='bake')
        me.uv_layers.active = lay
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    import math
    bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=margin, area_weight=0.0, correct_aspect=True,
                             scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    # texel density per face class (islands are scaled about the UV origin, then everything is re-packed): lettered art
    # x DETAIL_SCALE, painted parts x 1 where the pilot sees them, half below the knees and behind the seat, plain big surfaces x 0.5
    import cklayout as L
    big = [L.region_uv(n) for n in ('floor', 'bulk', 'deck', 'headbox', 'seat')]
    for o in objs:
        me = o.data
        art = me.uv_layers['art'].data
        bk = me.uv_layers['bake'].data
        for poly in me.polygons:
            li = list(poly.loop_indices)
            uvs = [tuple(art[i].uv) for i in li]
            c = o.matrix_world @ poly.center
            if _is_detail_uv(uvs):
                k = DETAIL_SCALE
            elif any(all(r[0] - 1e-4 <= u <= r[2] + 1e-4 and r[1] - 1e-4 <= v <= r[3] + 1e-4 for (u, v) in uvs) for r in big):
                k = 0.5
            else:
                k = 1.0 if c.z > 0.12 and c.y > Y(4.72) and abs(c.x) < 0.56 else 0.5
            for i in li:
                u, v = bk[i].uv
                bk[i].uv = (u * k, v * k)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    try:
        bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, scale=True, margin=margin,
                                margin_method='SCALED', shape_method='AABB')
    except TypeError:
        bpy.ops.uv.pack_islands(rotate=True, margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.scene.tool_settings.use_uv_select_sync = False


def bake_signature(objs, art_path, props_path):
    """Hash the packed cockpit layout, its source artwork and the finish."""
    digest = hashlib.sha256()
    for f in (art_path, props_path, F.__file__, os.path.join(F.HERE, 'ck_finish_comp.py')):
        digest.update(Path(f).read_bytes())
    digest.update(bpy.app.version_string.encode())
    for o in objs:
        me = o.data
        xyz = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', xyz)
        digest.update(xyz)
        for name in ('art', 'bake'):
            uv = np.empty(len(me.loops) * 2, np.float32)
            me.uv_layers[name].data.foreach_get('uv', uv)
            digest.update(uv)
    return digest.hexdigest()


def bake(objs, art_path, props_path, occluders=(), size=4096, light_size=2048, samples=64):
    """Write colour, occluded irradiance, edges, grain and paint data in linear space, v=0 at row 0."""
    os.makedirs(CACHE, exist_ok=True)
    F.cycles(1)
    np.save(os.path.join(CACHE, 'ck_col.npy'), F.emit_bake(objs, 'bake', size, F.image_socket(art_path, 'art', 'Linear', data=False), 1, 'ck_col').astype(np.float16))
    np.save(os.path.join(CACHE, 'ck_light.npy'), F.interior_light(objs, 'bake', occluders, light_size, samples).astype(np.float16))
    F.passes(objs, 'bake', CACHE, F.image_socket(props_path, 'art'), size, size // 2)


def composite(colour, orm):
    F.composite(CACHE, colour, orm, orm_size=1024)


def lite_material(path):
    """The stand-in in the exterior file: colour alone."""
    m = bpy.data.materials.new('f22_cockpit_lite')
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    uv, tx = nt.nodes.new('ShaderNodeUVMap'), nt.nodes.new('ShaderNodeTexImage')
    uv.uv_map = 'bake'
    tx.image = bpy.data.images.load(path, check_existing=False)
    nt.links.new(uv.outputs['UV'], tx.inputs['Vector'])
    nt.links.new(tx.outputs['Color'], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.88
    p.inputs['Specular IOR Level'].default_value = 0.11
    m.diffuse_color = (0.1, 0.1, 0.1, 1)
    return m


def final_material(colour, orm, light_path):
    m = F.material('ck_baked', colour, orm, 'bake')
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    uv, light = nt.nodes.new('ShaderNodeUVMap'), nt.nodes.new('ShaderNodeTexImage')
    uv.uv_map = 'key_light'
    light.image = bpy.data.images.load(light_path)
    nt.links.new(uv.outputs['UV'], light.inputs['Vector'])
    nt.links.new(light.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 0.55
    return m


def apply(objs, mat):
    import cklayout as L
    for o in objs:
        me = o.data
        me.materials.clear()
        me.materials.append(mat)
        for poly in me.polygons:
            poly.material_index = 0
        # the white keys sample the lit quarter of the backlight map, everything else its black
        art_uv = np.empty((len(me.loops), 2), np.float32)
        me.uv_layers['art'].data.foreach_get('uv', art_uv.ravel())
        uv = np.full_like(art_uv, 0.25)
        u0, v0, u1, v1 = L.region_uv('patch_key')
        uv[np.all((art_uv >= (u0, v0)) & (art_uv <= (u1, v1)), axis=1)] = 0.75
        me.uv_layers.remove(me.uv_layers['art'])
        me.uv_layers.new(name='key_light').data.foreach_set('uv', uv.ravel())
        me.uv_layers['bake'].active = True
        me.uv_layers['bake'].active_render = True
