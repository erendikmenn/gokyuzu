"""What makes a flight deck look used and lit, for the Blender builds: marks of wear for the baked shell (wear_material(), wear()), soft
shade in the corners of vertex-coloured parts (vertex_shade()), and dropping faces no eye can see (seen_faces(), drop_faces())."""
import math

import bpy
import numpy as np


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wear_material():
    """Emission = (openness of the corners within 7 cm, sharpness of convex edges, noise), for one EMIT bake."""
    m = bpy.data.materials.new('bake_wear')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    new = nt.nodes.new
    out, em, rgb = new('ShaderNodeOutputMaterial'), new('ShaderNodeEmission'), new('ShaderNodeCombineColor')
    room, edge = new('ShaderNodeAmbientOcclusion'), new('ShaderNodeAmbientOcclusion')
    room.samples, room.inputs['Distance'].default_value = 8, 0.07
    edge.samples, edge.inputs['Distance'].default_value, edge.inside, edge.only_local = 8, 0.006, True, True
    at = new('ShaderNodeNewGeometry')
    fine, broad, mix = new('ShaderNodeTexNoise'), new('ShaderNodeTexNoise'), new('ShaderNodeMix')
    fine.inputs['Scale'].default_value, fine.inputs['Detail'].default_value, fine.inputs['Roughness'].default_value = 55, 6, 0.7
    broad.inputs['Scale'].default_value, broad.inputs['Detail'].default_value = 7, 3
    mix.inputs[0].default_value = 0.25
    for n in (fine, broad):
        nt.links.new(at.outputs['Position'], n.inputs['Vector'])
    value = lambda n: n.outputs[0]
    nt.links.new(value(fine), mix.inputs[2])
    nt.links.new(value(broad), mix.inputs[3])
    nt.links.new(room.outputs['AO'], rgb.inputs[0])
    nt.links.new(edge.outputs['AO'], rgb.inputs[1])
    nt.links.new(mix.outputs[0], rgb.inputs[2])
    nt.links.new(rgb.outputs[0], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    return m


def wear(col, w):
    """Shell colour (linear) with the marks of use. w: the bake of wear_material()."""
    room, edge, grain = np.clip(w[..., 0], 0, 1), 1 - np.clip(w[..., 1], 0, 1), w[..., 2]
    col = col * (0.40 + 0.60 * room ** 1.2)[..., None]
    rub = smoothstep(0.16, 0.42, edge) * smoothstep(0.36, 0.60, grain) * 0.72
    col = col * (1 + 0.20 * (np.clip(grain, 0.25, 0.75) - 0.5) * 2)[..., None]
    return col * (1 - rub)[..., None] + (col * 1.9 + 0.022) * rub[..., None]


def vertex_shade(objs, blockers, reach=0.07, rays=20, floor=0.34, grain=0.10):
    """Multiplies the vertex colours of `objs` by the openness of each corner within `reach` metres, and by a fine mottling: the soft
    shadow in the corners that the baked shell has, for the parts that carry no texture."""
    from mathutils import Vector, noise
    from mathutils.bvhtree import BVHTree
    verts, polys = [], []
    for o in blockers:
        k = len(verts)
        verts.extend(o.matrix_world @ v.co for v in o.data.vertices)
        polys.extend(tuple(k + i for i in f.vertices) for f in o.data.polygons)
    tree = BVHTree.FromPolygons(verts, polys)
    golden = math.pi * (3 - math.sqrt(5))
    dome = []
    for i in range(rays):                                   # (cosine-weighted directions around +z)
        u = (i + .5) / rays
        dome.append((math.sqrt(u) * math.cos(golden * i), math.sqrt(u) * math.sin(golden * i), math.sqrt(1 - u)))
    for o in objs:
        me = o.data
        lay = me.color_attributes[0]
        M, N = o.matrix_world, o.matrix_world.to_3x3()
        done = {}
        normals = me.corner_normals
        factor = np.ones(len(me.loops), np.float32)
        for l in me.loops:
            n = (N @ normals[l.index].vector).normalized()
            key = (l.vertex_index, round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if key not in done:
                p = M @ me.vertices[l.vertex_index].co
                a = n.orthogonal().normalized()
                b = n.cross(a)
                start, open_ = p + n * .0012, 0.0
                for x, y, z in dome:
                    hit = tree.ray_cast(start, a * x + b * y + n * z, reach)[3]
                    open_ += 1 if hit is None else (hit / reach) ** .7
                k = floor + (1 - floor) * open_ / rays
                done[key] = k * (1 + grain * noise.noise(p * 90) + grain * .8 * noise.noise(p * 17))
            factor[l.index] = done[key]
        c = np.empty(len(lay.data) * 4, np.float32)
        lay.data.foreach_get('color', c)
        c = c.reshape(-1, 4)
        if lay.domain == 'POINT':
            total, count = np.zeros(len(me.vertices)), np.zeros(len(me.vertices))
            at = np.array([l.vertex_index for l in me.loops])
            np.add.at(total, at, factor)
            np.add.at(count, at, 1)
            factor = total / np.maximum(count, 1)
        c[:, :3] = np.clip(c[:, :3] * factor[:, None], 0, 1)
        lay.data.foreach_set('color', c.ravel())
        me.update()


def seen_faces(objs, blockers, eyes, step=0.028, ring=False):
    """{object: bool per face}: faces turned towards one of the eye points with a free line to it from any of the sample points. The
    samples lie at most about `step` apart; large faces also stay when a neighbour is seen (a gap can be narrower than that). ring: every
    face stays that touches a seen one, even at a corner: for a surface that shows through slits, from places between the eye points."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    verts, polys = [], []
    for o in blockers:
        k = len(verts)
        verts.extend(o.matrix_world @ v.co for v in o.data.vertices)
        polys.extend(tuple(k + i for i in f.vertices) for f in o.data.polygons)
    tree = BVHTree.FromPolygons(verts, polys)
    result = {}
    for o in objs:
        me, M = o.data, o.matrix_world
        N = M.to_3x3()
        co = [M @ v.co for v in me.vertices]
        seen = np.zeros(len(me.polygons), bool)
        large = np.zeros(len(me.polygons), bool)
        for f in me.polygons:
            n = (N @ f.normal).normalized()
            pts = [co[i] for i in f.vertices]
            c = sum(pts, Vector()) / len(pts)
            size = max((p - c).length for p in pts)
            large[f.index] = size > 0.03
            samples = [c] + [c.lerp(p, 0.93) for p in pts]
            if size > 0.012:
                samples += [c.lerp((pts[i] + pts[i - 1]) / 2, 0.95) for i in range(len(pts))]
            if size > min(0.03, step):
                m = min(int(size / step) + 1, 14)
                for i in range(len(pts)):
                    a, b = pts[i - 1] - c, pts[i] - c
                    samples += [c + a * (u / m) + b * (v / m) for u in range(1, m) for v in range(0, m - u + 1)]
            for e in eyes:
                if n.dot(e - c) <= 0 and size < 0.03:
                    continue
                for p in samples:
                    w = e - p
                    if n.dot(w) <= 0:
                        continue
                    d = w.length
                    if tree.ray_cast(p + n * 0.0004, w / d, d)[0] is None:
                        seen[f.index] = True
                        break
                if seen[f.index]:
                    break
        shared = {}
        for f in me.polygons:
            for k in f.vertices if ring else f.edge_keys:
                shared.setdefault(tuple(co[k].to_tuple(5)) if ring else k, []).append(f.index)
        near = seen.copy()
        for faces in shared.values():
            if any(seen[i] for i in faces):
                for i in faces:
                    near[i] |= ring or large[i]
        result[o] = near
    return result


def split_large(o, length):
    """Cuts large faces down to about `length`, so that the hidden part of one can go. Narrow strips stay: they cost little."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    wide = lambda: [f for f in bm.faces if f.calc_area() > 0.6 * length ** 2]
    if wide():
        for _ in range(8):
            faces = wide()
            if not faces:
                break
            bmesh.ops.triangulate(bm, faces=faces)
            edges = {max(f.edges, key=lambda e: e.calc_length()) for f in wide()}
            bmesh.ops.subdivide_edges(bm, edges=list(edges), cuts=1, use_grid_fill=True)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bm.to_mesh(o.data)
        o.data.update()
    bm.free()


def drop_faces(o, drop):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(drop)[0]], context='FACES')
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()
