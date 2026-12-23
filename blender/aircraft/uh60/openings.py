"""Doors, windows and windshield cut out of the solidified fuselage skin (exact booleans), plus glass panels."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
from lib import new_mesh_obj, boolean, duplicate, add_modifier_apply, join
import hull
from outlines import (grow, CREW_DOOR, CREW_WIN, GUNNER_WIN, GUNNER_WIN_B, CABIN_DOOR, CABIN_OPEN, CABIN_WIN_A,
                      CABIN_WIN_B, CHIN_WIN, WS_PANE, WS_CENTER, BROW_WIN)

SKIN_T = 0.03   # skin thickness (solidify inward)
DOOR_GAP = 0.004  # visible gap around the crew doors


def subdivided(poly, step=0.035):
    """Extra points along long edges: on a curved skin the cut follows the outline instead of taking short cuts."""
    out = []
    for i in range(len(poly)):
        a, b = np.asarray(poly[i], float), np.asarray(poly[(i + 1) % len(poly)], float)
        n = max(1, int(np.linalg.norm(b - a) / step))
        out += [tuple(a + (b - a) * k / n) for k in range(n)]
    return out


def prism(name, poly2d, to3d, t0, t1, mat=None):
    """Closed prism: to3d(a, b, t) -> xyz. poly2d is a closed 2D polygon (counter-clockwise or not)."""
    n = len(poly2d)
    verts = [to3d(a, b, t0) for a, b in poly2d] + [to3d(a, b, t1) for a, b in poly2d]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        i1 = (i + 1) % n
        faces.append((i, i1, n + i1, n + i))
    ob = new_mesh_obj(name, verts, faces, None, smooth=False)
    # cutter faces land in material slot 2 ('rim') of whatever they cut (boolean INDEX material mode)
    for _ in range(3):
        ob.data.materials.append(None)
    for p in ob.data.polygons:
        p.material_index = 2
    return ob


def side_prism(name, poly, side, mat=None, x0=0.25, x1=2.2):
    """Prism through the right (side=+1) or left (-1) skin; poly in (y, z)."""
    poly = subdivided(poly)
    return prism(name, poly, lambda a, b, t: (side * t, a, b), x0, x1, mat)


def pane_normal(side):
    """Outward unit normal of a windscreen pane: side = 1 right, -1 left, 0 centre."""
    n = np.array([side * hull.WS_NX, hull.WS_NY, hull.WS_NZ])
    return n / np.linalg.norm(n)


def ws_point(x, z, side, t=0.0):
    """Point of a pane at its front-view position (x, z), t metres in front of it."""
    y = float(hull.windscreen_y(x, z)) if side else float(hull.windscreen_y(0.0, z))
    return tuple(np.array([x, y, z]) + pane_normal(side) * t)


def ws_prism(name, poly, side, mat=None):
    return prism(name, poly, lambda a, b, t: ws_point(a, b, side, t), -0.12, 0.12, mat)


def roof_prism(name, poly, z0=1.93, z1=2.45):
    """Vertical prism through the roof; poly in (x, y)."""
    return prism(name, poly, lambda a, b, t: (a, b, t), z0, z1)


def mirrored(poly):
    return [(-a, b) for a, b in poly][::-1]


class SkinNormals:
    """Smooth normals of an uncut skin, for the pieces cut out of it. A boolean leaves large many-sided faces around an
    opening; shaded with their own normals they show as dents and streaks. Their corners take the uncut skin's instead."""

    def __init__(self, ob):
        me = ob.data
        me.calc_loop_triangles()
        cn = me.corner_normals
        self.tris = [tuple(t.vertices) for t in me.loop_triangles]
        self.nrm = [tuple(Vector(cn[i].vector) for i in t.loops) for t in me.loop_triangles]
        self.co = [v.co.copy() for v in me.vertices]
        self.tree = BVHTree.FromPolygons(self.co, self.tris)

    def at(self, p):
        q, _, i, _ = self.tree.find_nearest(p)
        a, b, c = (self.co[k] for k in self.tris[i])
        w = barycentric_transform(q, a, b, c, Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
        n = self.nrm[i]
        return (n[0] * max(w.x, 0) + n[1] * max(w.y, 0) + n[2] * max(w.z, 0)).normalized()

    def apply(self, ob, slot):
        """slot: material index of the skin faces (None: every face); other faces keep their own normals."""
        me = ob.data
        own = [Vector(n.vector) for n in me.corner_normals]
        off = ob.matrix_world.translation
        for p in me.polygons:
            if slot is not None and p.material_index != slot:
                continue
            c = p.center
            for li in p.loop_indices:
                v = me.vertices[me.loops[li].vertex_index].co
                n = self.at(v + (c - v) * min(0.2, 0.004 / max((c - v).length, 1e-6)) + off)     # (a little inside: creases)
                if n.dot(p.normal) > 0.5:
                    own[li] = n
        me.normals_split_custom_set([tuple(n) for n in own])


def solidify_skin(ob, thickness=SKIN_T):
    # (no even offset: along the sharp A pillar it throws inner points out through the skin, seen as light shards)
    add_modifier_apply(ob, 'SOLIDIFY', thickness=thickness, offset=-1.0, material_offset=1, material_offset_rim=2,
                       use_even_offset=False, use_quality_normals=True)
    return ob


def thin_inner(ob, slot=1, y_aft=-1.9):
    """The inner skin needs no even mesh: merge its nearly flat faces; drop it behind the cabin's aft bulkhead."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    y0 = ob.matrix_world.translation.y
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == slot and max(v.co.y for v in f.verts) + y0 < y_aft], context='FACES')
    inner = [f for f in bm.faces if f.material_index == slot]
    edges = [e for e in bm.edges if e.link_faces and all(f.material_index == slot for f in e.link_faces) and len(e.link_faces) == 2]
    verts = [v for v in bm.verts if v.link_faces and all(f.material_index == slot for f in v.link_faces)]
    if inner:
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(7), use_dissolve_boundaries=False, verts=verts, edges=edges, delimit={'MATERIAL'})
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if f.material_index == slot and len(f.verts) > 4])
    bm.to_mesh(ob.data)
    bm.free()


def slim(ob, angle, slot=0, fine=None):
    """Merge the nearly flat faces of a skin and keep its shading: the corners take the dense mesh's normals.
    fine = (test, angle): another limit where test(point) holds. The shadow map is drawn with these faces: where the skin
    turns away from the sun within one large face, the edge of the light shows as a saw."""
    dense = SkinNormals(ob)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    faces = [f for f in bm.faces if f.material_index == slot]
    keep = set(faces)
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and all(f in keep for f in e.link_faces) and e.smooth]
    verts = [v for v in bm.verts if v.link_faces and all(f in keep for f in v.link_faces) and all(e.smooth for e in v.link_edges)]
    near = fine[0] if fine else (lambda p: False)
    parts = [(angle, [v for v in verts if not near(v.co)], [e for e in edges if not any(near(v.co) for v in e.verts)])]
    if fine:                                        # (first: the two sets share no edge, but the call may drop elements)
        parts.insert(0, (fine[1], [v for v in verts if near(v.co)], [e for e in edges if all(near(v.co) for v in e.verts)]))
    for a, vs, es in parts:
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(a), use_dissolve_boundaries=False, verts=[v for v in vs if v.is_valid],
                                 edges=[e for e in es if e.is_valid], delimit={'SHARP', 'MATERIAL'})
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.validate(clean_customdata=False)        # the dissolve can leave a face twice: the exporter would warn about it
    dense.apply(ob, slot)
    return ob


def outer_only(ob, keep_index=0):
    """Delete all faces not using material index keep_index (i.e. keep the outer skin surface)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    dead = [f for f in bm.faces if f.material_index != keep_index]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def fix_slots(ob, n):
    """Boolean cutter faces may land in extra (empty) slots: move them to slot n-1 ('rim') and drop extra slots."""
    me = ob.data
    for p in me.polygons:
        if p.material_index >= n:
            p.material_index = n - 1
    while len(me.materials) > n:
        me.materials.pop(index=len(me.materials) - 1)


def offset_along_normals(ob, d):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * d
    bm.to_mesh(ob.data)
    bm.free()


def cut_openings(fuse, M):
    """fuse: closed fuselage skin with material slots [hull, int_wall, rim]. Returns dict of new objects."""
    outer = SkinNormals(fuse)            # the loft's own smooth normals, before any cutting
    solidify_skin(fuse)
    src = duplicate(fuse, '_fuse_src')   # uncut solid skin for door panels / glass
    out = {'doors': {}, 'glass': []}
    cutters = []
    # --- door panels (intersections), cut before the fuselage openings
    for side, sname in ((1, 'R'), (-1, 'L')):
        # crew doors: pilot sits right
        dn = 'door_pilot' if side > 0 else 'door_copilot'
        d = duplicate(src, dn)
        boolean(d, side_prism('_c', CREW_DOOR, side, x0=0.62), 'INTERSECT', keep_cutter=False)
        w = side_prism('_w', CREW_WIN, side, x0=0.62)
        boolean(d, w, 'DIFFERENCE')
        g = duplicate(src, f'glass_{dn}')
        boolean(g, w, 'INTERSECT', keep_cutter=False)
        outer_only(g)
        offset_along_normals(g, -0.012)
        out['doors'][dn] = d
        out['glass'].append((g, d))
        # cabin sliding doors
        cn = f'door_cabin_{sname}'
        d = duplicate(src, cn)
        boolean(d, side_prism('_c', CABIN_DOOR, side), 'INTERSECT', keep_cutter=False)
        for k, poly in enumerate((CABIN_WIN_A, CABIN_WIN_B)):
            w = side_prism('_w', poly, side)
            boolean(d, w, 'DIFFERENCE')
            g = duplicate(src, f'glass_{cn}_{k}')
            boolean(g, w, 'INTERSECT', keep_cutter=False)
            outer_only(g)
            offset_along_normals(g, -0.012)
            g.data.transform(Matrix.Translation((side * 0.024, 0, 0)))
            out['glass'].append((g, d))
        # door stands proud of the skin (external rails)
        d.data.transform(Matrix.Translation((side * 0.024, 0, 0)))
        out['doors'][cn] = d
        # fixed windows in the fuselage
        for poly, gname in ((GUNNER_WIN, f'glass_gunner_{sname}'), (GUNNER_WIN_B, f'glass_gunner2_{sname}'),
                            (CHIN_WIN, f'glass_chin_{sname}')):
            w = side_prism('_w', poly, side)
            g = duplicate(src, gname)
            boolean(g, w, 'INTERSECT')
            outer_only(g)
            offset_along_normals(g, -0.012)
            out['glass'].append((g, None))
            cutters.append(w)
        cutters.append(side_prism('_c', grow(CREW_DOOR, DOOR_GAP), side, x0=0.62))
        # eyebrow window in the roll of the roof
        w = roof_prism('_w', list(BROW_WIN) if side > 0 else mirrored(BROW_WIN))
        g = duplicate(src, f'glass_brow_{sname}')
        boolean(g, w, 'INTERSECT')
        outer_only(g)
        offset_along_normals(g, -0.010)
        out['glass'].append((g, None))
        cutters.append(w)
        cutters.append(side_prism('_c', CABIN_OPEN, side))
    # windshield panes (right, left, centre)
    for s, nm in ((1, 'R'), (-1, 'L'), (0, 'C')):
        w = ws_prism('_ws', list(WS_CENTER) if s == 0 else list(WS_PANE) if s > 0 else mirrored(WS_PANE), s)
        g = duplicate(src, f'glass_windshield_{nm}')
        boolean(g, w, 'INTERSECT')
        outer_only(g)
        offset_along_normals(g, -0.012)
        out['glass'].append((g, None))
        cutters.append(w)
    # cut all openings from the fuselage in one union
    for c in cutters:
        boolean(fuse, c, 'DIFFERENCE', keep_cutter=False)
    for o in [fuse] + list(out['doors'].values()):
        fix_slots(o, 3)
    bpy.data.objects.remove(src, do_unlink=True)
    for g, _ in out['glass']:
        g.data.materials.clear()
        g.data.materials.append(M['glass'])
        outer.apply(g, None)
    for o in [fuse] + list(out['doors'].values()):
        thin_inner(o)
        outer.apply(o, 0)
    return out
