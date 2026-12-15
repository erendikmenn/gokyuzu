"""Bake short-range ambient occlusion into an istkit Build's existing vertex colours.

Run inside Blender, after the last modelling operation and before b.objects().
There are no additional runtime textures, shader branches or draw calls.
"""
from math import cos, pi, sin, sqrt

from mathutils import Vector
from mathutils.bvhtree import BVHTree


def bake_ao(b, *, distance=2.8, strength=.76, samples=18, bias=.009, skip=()):
    """Shade the lit faces of b in place. Distances are metres in Blender space.

    A deterministic cosine-weighted hemisphere and a short falloff keep recesses
    legible without painting the broad shadows already cast by the game's sun.
    skip takes material keys such as 'dial' or 'lamp'. They still cast occlusion.
    """
    if not isinstance(samples, int) or samples < 1:
        raise ValueError('samples must be a positive integer')
    if not (0 <= strength <= 1 and 0 < bias < distance):
        raise ValueError('expected strength in [0,1] and distance greater than the positive bias')
    if strength == 0:
        return b
    verts, faces = [], []
    for mb in b.mb.values():
        offset = len(verts)
        verts.extend(mb.v)
        faces.extend(tuple(offset+i for i in f) for f in mb.f if len(f) >= 3)
    if not faces:
        return b
    accel = BVHTree.FromPolygons(verts, faces)
    # Stable, evenly spaced samples of a unit disc projected onto the hemisphere.
    kernel = []
    for i in range(samples):
        u = (i+.5)/samples
        a = pi*(3-sqrt(5))*i
        kernel.append((sqrt(u)*cos(a), sqrt(u)*sin(a), sqrt(1-u)))
    directions = {}

    def rays(n):
        key = tuple(round(v*64) for v in n)
        if key not in directions:
            axis = Vector(key).normalized()
            side = axis.orthogonal().normalized()
            up = axis.cross(side)
            directions[key] = [side*x+up*y+axis*z for x, y, z in kernel]
        return directions[key]

    def occlusion(p, n, hemisphere):
        origin = p+n*bias
        weight = 0.
        for direction in hemisphere:
            hit = accel.ray_cast(origin, direction, distance)[3]
            if hit is not None:
                weight += (1-hit/distance)**2
        return weight/samples

    for key, mb in b.mb.items():
        if key in skip:
            continue
        tint = [1.]*len(mb.v)
        double = not b.M[key].use_backface_culling
        for face in mb.f:
            pts = [Vector(mb.v[i]) for i in face]
            if len(pts) < 3:
                continue
            n = (pts[1]-pts[0]).cross(pts[-1]-pts[0])
            if n.length_squared < 1e-16:
                continue
            n.normalize()
            centre = sum(pts, Vector((0, 0, 0)))/len(pts)
            front = rays(n)
            back = rays(-n) if double else None
            for index, v in zip(face, pts):
                # Move just inside the face to avoid starting on a coincident edge.
                toward = centre-v
                p = v+toward*min(.08, bias*3/max(1e-6, toward.length))
                shadow = occlusion(p, n, front)
                if back and shadow > .1:
                    shadow = min(shadow, occlusion(p, -n, back))
                tint[index] = min(tint[index], 1-strength*shadow)
        mb.col[:] = [tuple(value*k for value in rgb) for rgb, k in zip(mb.col, tint)]
    return b
