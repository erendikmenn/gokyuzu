"""A350 lofts in metres (right, height above apron, station aft of nose).
One mesh per rigid part, one paint layer using vertex colours, no image dependencies.
"""
import json
from math import cos, sin, tau
from pathlib import Path
from types import SimpleNamespace

import bpy
from mathutils import Vector as V

ROOT = Path(__file__).resolve().parents[3]
G = SimpleNamespace(**json.loads((ROOT / 'src/aircraft/a350/layout.json').read_text()))
CG = V((0, G.datum, G.cg))
WHITE, INK, SEAM, GREY = 'f2f6fb', '102034', '526277', 'bac6d2'
BLUE, TEAL, GOLD = '123765', '00b6bf', 'ffb638'
STEEL, DARK, BLACK = '91a1b2', '293140', '0c1016'
SIDES = [(-1, 'L'), (1, 'R')]


def blender(p):
    x, y, z = p
    return (x, -z, y)


def steps(a, b, n):
    return [a + (b-a)*i/n for i in range(n+1)]


def angles(n):
    return [i*tau/n for i in range(n)]


def interp(table, x):
    """Non-uniform cubic Hermite interpolation, zero slope across local extrema."""
    i = next((i for i in range(len(table)-1) if table[i+1][0] >= x), len(table)-2)
    a, b = table[i:i+2]
    h = b[0]-a[0]
    t = max(0, min(1, (x-a[0])/h))

    def slope(i, k):
        l, c, r = table[max(0, i-1)], table[i], table[min(len(table)-1, i+1)]
        if (c[k]-l[k])*(r[k]-c[k]) <= 0:
            return 0
        return h*(r[k]-l[k])/(r[0]-l[0])
    return tuple(a[k]+(b[k]-a[k])*t*t*(3-2*t)+t*(1-t)*((1-t)*slope(i, k)-t*slope(i+1, k))
                 for k in range(1, len(a)))


class Part:
    def __init__(self, name, pivot=CG, parent=None, finish='paint', axis=None):
        self.pivot = V(pivot)
        self.parent = parent
        self.name = name
        self.finish = finish
        self.axis = axis
        self.verts, self.faces, self.colors, self.smooth = [], [], [], []

    def patch(self, rows, color, loop=False, caps=False, reverse=False, smooth=True, omit=None):
        base = len(self.verts)
        n = len(rows[0])
        for row in rows:
            self.verts.extend(row)
            self.colors.extend([color]*n)

        def face(f, sm):
            self.faces.append(f[::-1] if reverse else f)
            self.smooth.append(sm)
        for i in range(len(rows)-1):
            k = base+i*n
            for j in range(n if loop else n-1):
                if omit and omit(i, j):
                    continue
                l = (j+1) % n
                face((k+j, k+n+j, k+n+l, k+l), smooth)
        if caps:
            face(tuple(range(base, base+n)), False)
            last = len(self.verts)
            face(tuple(range(last-1, last-n-1, -1)), False)

    def tube(self, a, b, radius, color, n=10, end=None):
        a, b = V(a), V(b)
        axis = (b-a).normalized()
        u = axis.orthogonal().normalized()
        v = u.cross(axis)
        ring = [u*cos(t)+v*sin(t) for t in angles(n)]
        self.patch([[p+d*r for d in ring] for p, r in ((a, radius), (b, end or radius))], color, True, True)

    def line(self, pts, radius, color, n=6):
        for a, b in zip(pts, pts[1:]):
            self.tube(a, b, radius, color, n)

    def box(self, p, size, color):
        x, y, z = p
        a, b, c = (s/2 for s in size)
        self.patch([[(x+i*a, y+j*b, z+k*c) for i, j in [(-1, 1), (1, 1), (1, -1), (-1, -1)]]
                    for k in [-1, 1]], color, True, True, smooth=False)

    def emit(self, materials):
        mesh = None
        if self.faces:
            mesh = bpy.data.meshes.new(self.name)
            mesh.from_pydata([blender(V(p)-self.pivot) for p in self.verts], [], self.faces)
            mesh.polygons.foreach_set('use_smooth', self.smooth)
            mesh.materials.append(materials[self.finish])
            col = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
            palette = {s: tuple(v/255 for v in bytes.fromhex(s))+(1,) for s in set(self.colors)}
            col.data.foreach_set('color_srgb', [c for s in self.colors for c in palette[s]])
            mesh.color_attributes.active_color = col
            if self.name.startswith('screen_'):
                uv = mesh.uv_layers.new()
                for loop in mesh.loops:
                    uv.data[loop.index].uv = [(0, 0), (0, 1), (1, 0), (1, 1)][loop.vertex_index]
            mesh.update()
        self.obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(self.obj)
        if self.parent:
            self.obj.parent = self.parent.obj
        self.obj.location = blender(self.pivot-(self.parent.pivot if self.parent else CG))
        if self.axis is not None:
            self.obj['hinge'] = list(V(self.axis).normalized())


class Model:
    def __init__(self, lod=False):
        self.lod = lod
        self.parts = []
        self.skin = self.part('airframe')

    def part(self, name, pivot=CG, parent=None, finish='paint', axis=None):
        if self.lod and self.parts:
            return self.skin
        p = Part(name, pivot, parent, finish, axis)
        self.parts.append(p)
        return p

    def emit(self):
        materials = {}
        for name, roughness, metal in [('paint', .32, .1), ('alloy', .28, .68),
                                       ('satin', .61, .08), ('glass', .11, .42)]:
            mat = bpy.data.materials.new('a350_'+name)
            mat.use_nodes = True
            tree = mat.node_tree
            bsdf = tree.nodes.get('Principled BSDF')
            bsdf.inputs['Roughness'].default_value = roughness
            bsdf.inputs['Metallic'].default_value = metal
            color = tree.nodes.new('ShaderNodeVertexColor')
            color.layer_name = 'Color'
            tree.links.new(color.outputs['Color'], bsdf.inputs['Base Color'])
            materials[name] = mat
        for p in self.parts:
            p.emit(materials)
