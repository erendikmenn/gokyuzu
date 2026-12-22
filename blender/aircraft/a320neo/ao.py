"""Ambient occlusion of the small parts, baked with Cycles into their vertex colours (geo.tint) on the assembled aircraft: gear
down, flaps in, reversers stowed. The large skins take part with a weight per vertex (geo.shade)."""
import numpy as np
import bpy


def _corners(me):
    vi = np.zeros(len(me.loops), dtype=np.int32)
    me.loops.foreach_get('vertex_index', vi)
    n = np.zeros(len(me.loops) * 3, dtype=np.float32)
    me.corner_normals.foreach_get('vector', n)
    return vi, n.reshape(-1, 3)


def _unbury(me, vi, ao, dark=0.12, rounds=6):
    """Skins run on under one another: a buried vertex is black and would draw teeth along the joint. It takes the mean of its
    open neighbours, round after round."""
    n = len(me.vertices)
    v = np.bincount(vi, ao, n) / np.maximum(np.bincount(vi, minlength=n), 1)
    e = np.zeros(len(me.edges) * 2, dtype=np.int32)
    me.edges.foreach_get('vertices', e)
    a, b = e.reshape(-1, 2).T
    ok = v > dark
    for _ in range(rounds):
        k = np.bincount(a, ok[b], n) + np.bincount(b, ok[a], n)
        t = np.bincount(a, ok[b] * v[b], n) + np.bincount(b, ok[a] * v[a], n)
        new = ~ok & (k > 0)
        v[new] = t[new] / k[new]
        ok |= new
    return v[vi]


def bake(samples=48, distance=1.0, power=1.0, floor=0.18, skins=()):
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
        ao = _unbury(me, vi, ao) if o.name in skins else ao
        rgb = np.zeros(len(me.loops) * 4, dtype=np.float32)
        c.data.foreach_get('color', rgb)
        rgb = rgb.reshape(-1, 4)
        k = 1 - rgb[:, 3] * (1 - floor) * (1 - np.clip(ao, 0, 1) ** power)      # (alpha: geo.shade(); 0 with geo.tint(sky=True))
        rgb[:, 3] = 1.0
        rgb[:, :3] = np.round(rgb[:, :3] * k[:, None] * 1023) / 1023
        c.data.foreach_set('color', rgb.ravel())
        me.color_attributes.remove(me.color_attributes['ao'])
        me.color_attributes.active_color = me.color_attributes['Color']
        o.select_set(False)
    return len(objs)
