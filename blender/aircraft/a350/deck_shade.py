"""Bake local occlusion into the deck's paint before Model.emit converts axes."""
from math import cos, sin, pi, sqrt
from mathutils import Vector as V, geometry
from mathutils.bvhtree import BVHTree
from deck_kit import tint, MARK
from mesh import WHITE


def shade(m):
    # Same cosine-weighted dome as common/deck_finish.vertex_shade, evaluated
    # on the raw metre-space points. Exclude glazing, paint strokes and moving
    # levers from the blockers so they cannot leave ghost shadows in flight.
    fixed = {'interior', 'instrument_panel', 'overhead', 'switches'}
    verts, faces = [], []
    for p in m.parts:
        if p.name in fixed:
            base = len(verts)
            verts.extend(p.verts)
            faces.extend(tuple(base+i for i in f) for f in p.faces if p.colors[f[0]] not in (WHITE, MARK))
    tree = BVHTree.FromPolygons(verts, faces)
    rays = []
    for i in range(16):
        r = (i+.5)/16
        a = i*pi*(3-sqrt(5))
        rays.append((sqrt(r)*cos(a), sqrt(r)*sin(a), sqrt(1-r)))

    for p in m.parts:
        if p.name.startswith('screen_'):
            continue
        points = [V(v) for v in p.verts]
        normals = [V() for _ in points]
        for f in p.faces:
            normal = geometry.normal([points[i] for i in f])
            for i in f:
                normals[i] += normal
        for i, (pt, n) in enumerate(zip(points, normals)):
            if p.colors[i] in (WHITE, MARK) or n.length_squared < .001:
                continue
            n.normalize()
            u = n.orthogonal().normalized()
            v = n.cross(u)
            start = pt+n*.0012
            blocked = 0
            for x, y, z in rays:
                distance = tree.ray_cast(start, x*u+y*v+z*n, .115)[3]
                if distance is not None:
                    blocked += 1-(distance/.115)**.7
            # Approximate the linear attenuation in sRGB, quantise the palette.
            level = (1-.76*blocked/len(rays))**.45
            p.colors[i] = tint(p.colors[i], round(level*32)/32)
