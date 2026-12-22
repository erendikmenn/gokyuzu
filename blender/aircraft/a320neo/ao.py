"""Ambient occlusion of the small parts, baked with Cycles into their vertex colours (geo.tint) on the assembled aircraft: gear
down, flaps in, reversers stowed. Vertices are fine enough for this on struts, blades and liners; the large skins get theirs in
their textures."""
import numpy as np
import bpy


def _corners(me):
    vi = np.zeros(len(me.loops), dtype=np.int32)
    me.loops.foreach_get('vertex_index', vi)
    n = np.zeros(len(me.loops) * 3, dtype=np.float32)
    me.corner_normals.foreach_get('vector', n)
    return vi, n.reshape(-1, 3)


def bake(samples=48, distance=1.0, power=1.0, floor=0.18):
    """Multiply every mesh's 'Color' by its occlusion: (floor .. 1) = open sky fraction within `distance` metres."""
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and 'Color' in o.data.color_attributes and len(o.data.loops)]
    if not objs:
        return 0
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.seed = 0
    sc.cycles.use_denoising = False
    if sc.world is None:
        sc.world = bpy.data.worlds.new('ao')
    sc.world.light_settings.distance = distance
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        a = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
        o.data.color_attributes.active_color = a
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type='AO')
    for o in objs:
        me = o.data
        a, c = me.color_attributes['ao'], me.color_attributes['Color']
        ao = np.zeros(len(me.loops) * 4, dtype=np.float32)
        a.data.foreach_get('color', ao)
        ao = ao.reshape(-1, 4)[:, 0]
        # the corners that share a vertex and a normal share the value too, or sampling noise would split every vertex
        vi, n = _corners(me)
        key = np.column_stack([vi, np.round(n * 50).astype(np.int32)])
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.ravel()
        ao = (np.bincount(inv, ao) / np.bincount(inv))[inv]
        rgb = np.zeros(len(me.loops) * 4, dtype=np.float32)
        c.data.foreach_get('color', rgb)
        rgb = rgb.reshape(-1, 4)
        k = np.where(rgb[:, 3] < 0.5, 1.0, floor + (1 - floor) * np.clip(ao, 0, 1) ** power)      # (alpha 0: geo.tint(sky=True))
        rgb[:, 3] = 1.0
        rgb[:, :3] = np.round(rgb[:, :3] * k[:, None] * 1023) / 1023
        c.data.foreach_set('color', rgb.ravel())
        me.color_attributes.remove(me.color_attributes['ao'])
        me.color_attributes.active_color = me.color_attributes['Color']
        o.select_set(False)
    return len(objs)
