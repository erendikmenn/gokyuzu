"""Local A350 paint selection and planar outlines in metres. No image files."""
from math import cos, sin, pi
from os import getenv
import brand
from mesh import steps

THY = getenv('IRTIFA_A350_THY') == '1' and brand.enabled()
RED = 'd50921'


def fill(part, row, nxt, color, reverse=False):
    """Join two edges, collapsing a tapered end into a single triangle."""
    quad = [row[0], nxt[0], nxt[1], row[1]]
    for i in (3, 1):
        if all(abs(a-b) < 1e-6 for a, b in zip(quad[i], quad[(i+1) % len(quad)])):
            quad.pop(i)
    if len(quad) < 3:
        return
    start = len(part.verts)
    part.verts.extend(reversed(quad) if reverse else quad)
    part.colors.extend([color]*len(quad))
    part.faces.append(tuple(range(start, start+len(quad))))
    part.smooth.append(True)


def strips(paths, spacing=1):
    """Even-odd horizontal fill. Include every corner, even on a coarse LOD."""
    edges = []
    for path in paths:
        for p, q in zip(path, path[1:]+path[:1]):
            if p[1] != q[1]:
                edges.append((p, q) if p[1] < q[1] else (q, p))
    ys = sorted({p[1] for edge in edges for p in edge})
    for lo, hi in zip(ys, ys[1:]):
        active = [(x, y, (xx-x)/(yy-y)) for (x, y), (xx, yy) in edges if y <= lo and yy >= hi]
        active.sort(key=lambda edge: edge[0]+((lo+hi)/2-edge[1])*edge[2])
        for a, b in zip(active[::2], active[1::2]):
            def row(y):
                return (y, a[0]+(y-a[1])*a[2], b[0]+(y-b[1])*b[2])
            levels = steps(lo, hi, 1+int((hi-lo)/spacing))
            for y, yy in zip(levels, levels[1:]):
                yield row(y), row(yy)


def bezier(a, b, c, d, n):
    return [tuple((1-t)**3*j+3*t*(1-t)**2*k+3*t*t*(1-t)*l+t**3*m for j, k, l, m in zip(a, b, c, d))
            for t in steps(0, 1, n)]


def roundel(s, h, radius, lod):
    """White rim and swept goose. Local x points forward on both sides."""
    n = 12 if lod else 24
    def circle(r):
        return [(r*sin(a), r*cos(a)) for a in steps(0, pi, n)]+[
            (-r*sin(a), r*cos(a)) for a in reversed(steps(0, pi, n)[1:-1])]

    # Wing, breast, long neck and the return into the trailing feather.
    tip, throat = (-.535, .766), (.017, -.094)
    wing = bezier(tip, (-.062, .54), (.153, .2), throat, n)
    bird = wing+[(.927, .11), (-.64, -.68)]
    bird += bezier((-.64, -.68), (-.224, -.39), (-.265, .422), tip, n)[1:-1]
    for paths in [[circle(1), circle(.929)], [bird]]:
        for pair in strips(paths, .12 if lod else .06):
            yield tuple((h+radius*y, s-radius*b, s-radius*a) for y, a, b in pair)
