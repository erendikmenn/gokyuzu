"""Konak Clock Tower and square. Blender metres, Z up. See tools/geo/tr/KONAK.md.

The footprint is aligned to the OSM survey of the four radial porches. Vertical
proportions use the documented 25 m height and front, detail and night views.
Near and middle models share the same structural axes and open arch geometry.
"""
from math import cos, sin, pi, radians, sqrt
import numpy as np

from istkit import extrude, ccw
from konak_materials import finishes
from occlusion import bake_ao

TAU = 2*pi
AXIS = radians(-14)
ROOT2 = sqrt(2)
UP = (0, 0, 1)
GATES = [AXIS+i*pi/2 for i in range(4)]
PORCHES = [a+pi/4 for a in GATES]


class Face:
    """A façade, with u along its positive tangent, z vertical and d outward."""

    def __init__(self, a, distance=0., centre=(0., 0.)):
        self.a = a
        self.n = nx, ny, _ = (cos(a), sin(a), 0.)
        self.x = centre[0]+distance*nx
        self.y = centre[1]+distance*ny

    def __call__(self, u, z, d=0.):
        nx, ny, _ = self.n
        return self.x-u*ny+d*nx, self.y+u*nx+d*ny, z

    def sub(self, u, d=0.):
        return Face(self.a, d, self(u, 0))

    def panel(self, mesh, left, right, bottom, top, d=0., repeat=(1, 1), col=None):
        u, v = repeat
        mesh.quad(self(left, bottom, d), self(right, bottom, d), self(right, top, d),
                  self(left, top, d), uv=[(0, 0), (u, 0), (u, v), (0, v)], col=col)

    def solid(self, mesh, x, z, d, width, height, depth, col=None):
        start, end = x-width/2, x+width/2
        y0, y1 = d-depth/2, d+depth/2
        for u, front, back in [(start, y0, y1), (end, y1, y0)]:
            mesh.quad(self(u, z, front), self(u, z, back), self(u, z+height, back), self(u, z+height, front),
                      col=col)
        self.panel(mesh, start, end, z, z+height, y1, col=col)
        self.panel(mesh, end, start, z, z+height, y0, col=col)
        mesh.quad(self(start, z+height, y0), self(start, z+height, y1),
                  self(end, z+height, y1), self(end, z+height, y0), col=col)

    def roundel(self, mesh, x, z, d, radius, count):
        for i in range(count):
            a, q = TAU*i/count, TAU*(i+1)/count
            mesh.tri(self(x, z, d), self(x+radius*cos(a), z+radius*sin(a), d),
                     self(x+radius*cos(q), z+radius*sin(q), d),
                     uv=[(.5, .5), (.5+.5*cos(a), .5+.5*sin(a)), (.5+.5*cos(q), .5+.5*sin(q))])

    def ring(self, mesh, x, z, d, outer, inner, count, bevel=.0):
        for i in range(count):
            a, q = TAU*i/count, TAU*(i+1)/count
            mesh.quad(self(x+outer*cos(a), z+outer*sin(a), d), self(x+outer*cos(q), z+outer*sin(q), d),
                      self(x+inner*cos(q), z+inner*sin(q), d+bevel), self(x+inner*cos(a), z+inner*sin(a), d+bevel))


def polygon(apothem, half_face):
    # Square with four cut corners. Broad faces centred on the four gates.
    return [Face(a, apothem)(v, 0)[:2] for a in GATES for v in (-half_face, half_face)]


def faces(apothem, half_face):
    for a in GATES:
        yield Face(a, apothem), half_face, True
        yield Face(a+pi/4, (apothem+half_face)/ROOT2), (apothem-half_face)/ROOT2, False


def slab(mesh, apothem, half_face, z, thickness, cap=True):
    extrude(mesh, polygon(apothem, half_face), z, z+thickness, top=cap, bottom=cap)


def cross_outline(front, notch, wing_width):
    # A 16-cornered plinth. Flat projecting parts carry the four pavilions.
    return ccw([Face(a)(u, 0, d)[:2] for a in PORCHES
                for u, d in ((-wing_width, notch), (-wing_width, front),
                             (wing_width, front), (wing_width, notch))])


def turned(mesh, centre, profile, sides, cap=False, phase=0., col=None):
    """Lathe with explicit profile changes including concave moulding and overhangs."""
    x, y = centre[:2]
    previous = None
    for z, r in profile:
        level = [(x+cos(TAU*j/sides+phase)*r, y+sin(TAU*j/sides+phase)*r, z) for j in range(sides)]
        if previous:
            for j in range(sides):
                mesh.quad(previous[j-1], previous[j], level[j], level[j-1], col=col)
        previous = level
    if cap:
        mesh.polygon(previous, ts=1.6)


def column(b, pos, z0, z1, r, key, simple=False):
    x, y = pos[:2]
    if simple or b.lod:
        turned(b[key], pos, [(z0, 1.05*r), (z1, .9*r)], [6, 5, 4][b.lod])
        return
    cornice = 1.7*r
    turned(b[key], pos, [(z0+cornice, r), (z1-cornice, .88*r)], 10)
    for end, sign in [(z0, 1), (z1, -1)]:
        rings = [(end+sign*a*r, w*r) for a, w in [(0, 1.59), (.57, 1.54), (1, 1.18), (1.26, 1.25), (1.71, .95)]]
        turned(b['trim'], (x, y), rings[::sign], 7)


def bulb(b, centre, z, radius):
    profile = [(z+h*radius, r*radius) for h, r in [(-1, .24), (-.53, .8), (0, 1), (.53, .8), (1, .14)]]
    turned(b['gilt'], centre, profile, 8)


def finial(b, centre, z, height, crescent=False):
    r = height*.12
    profile = [(z+height*h, r*w) for h, w in [(0, .9), (.17, .42), (.31, .31), (.65, .27), (.91, .18), (1., .08)]]
    turned(b['bronze'], centre, profile, 8)
    if b.lod < 2:
        bulb(b, centre, z+.21*height, r*.92)
        bulb(b, centre, z+.46*height, r*.66)
    if crescent:
        f = Face(AXIS, centre=centre)
        g = z+height+r
        for i in range(17):
            def p(j, k):
                a = .49*pi+(1.6*j/17+.20)*pi
                return f(k*r*cos(a), g+k*r*sin(a)+(.31*r if k < 1 else 0))
            b['bronze'].quad(p(i, 1.2), p(i+1, 1.2), p(i+1, .99), p(i, .99))


def cupola(b, centre, z, radius, height, key):
    n, rings = [(20, 7), (12, 4), (8, 2)][b.lod]
    profile = [(z+height*sin(a), max(.022, radius*cos(a))) for a in np.linspace(.0, pi/2, rings+1)]
    turned(b[key], centre, profile, n)
    if not b.lod:
        for i in range(0, n, 2):
            a = i*TAU/n
            for (z0, r0), (z1, r1) in zip(profile, profile[1:]):
                x, y = centre[:2]
                def edge(sign, h, r):
                    return (x+(r+.013)*cos(a+sign*.022), y+(r+.013)*sin(a+sign*.022), h+.016)
                b['trim'].quad(edge(-1, z0, r0), edge(1, z0, r0), edge(1, z1, r1), edge(-1, z1, r1))


def arch(b, f, span, opening, spring, apex, top, thickness, lobed=False, ornament=False):
    """Horseshoe openings, including a real soffit. Every opening remains hollow."""
    if lobed:
        shape = [(1., 0), (1.08, .15), (.92, .27), (.66, .34), (.68, .41), (.92, .55),
                 (.87, .69), (.56, .85), (0., 1)]
    else:
        shape = [(.88, 0), (1., .19), (1.03, .37), (.94, .55), (.78, .71), (.52, .83), (0., 1)]
    if b.lod:
        shape = shape[::2]
    r = opening*.5
    w = span*.5
    depth = thickness
    for sign in (-1, 1):
        path = [(sign*r*x, spring+t*(apex-spring)) for x, t in shape]
        for (u, z), (v, h) in zip(path, path[1:]):
            edge = sign*w
            # The outer jamb and arch reveal, including the underside.
            a, c = f(u, z), f(v, h)
            if ornament:
                uv = [((x/w+1)*.5, (y-spring)/(top-spring)) for x, y in [(u, z), (v, h), (edge, h), (edge, z)]]
                b['lace'].quad_facing(a, c, f(edge, h), f(edge, z), f.n, uv=uv)
            else:
                b['trim'].quad(a, c, f(edge, h), f(edge, z))
            b['sand'].quad(a, c, f(v, h, -depth), f(u, z, -depth))
            if not b.lod and ornament:
                b['sand'].quad(f(u, z, -depth), f(v, h, -depth), f(edge, h, -depth), f(edge, z, -depth))
                b['trim'].quad(f(u, z, .019), f(v, h, .019), f(v*1.14, h+.06, .019), f(u*1.14, z+.06, .019))
    f.panel(b['trim'], -w, w, apex, top)
    if not b.lod:
        f.panel(b['trim'], w, -w, apex, top, -depth)


def crenels(b, f, count, half, z, h):
    """Split-leaf merlons, with open sky between the tips."""
    if b.lod > 0:
        return
    f.solid(b['trim'], 0, z-.045, -.028, 2*half, .116, .103)
    for k in range(count):
        step = half*2/count
        x = -half+(k+.5)*step
        top = [(-.47,0), (-.225,.28), (-.396,.55), (-.181,.525), (-.149,.812), (0,.955),
               (.149,.812), (.181,.525), (.396,.55), (.225,.28), (.47,0)]
        for (u, a), (v, c) in zip(top, top[1:]):
            start = f(x+u*step, z+a*h, .02)
            end = f(x+v*step, z+c*h, .02)
            b['trim'].tri(f(x, z+.013), start, end)
            b['sand'].quad(start, end, f(x+v*step, z+c*h, -.062), f(x+u*step, z+a*h, -.062))

def symbol(b, f, x, z, r, distance, key='trim'):
    # The contemporary medallions contain the crescent and a five-pointed star.
    n = 19
    for i in range(n):
        def p(j, inside):
            q = j/n
            t = .75 + q*(TAU-1.5)
            return f(x+r*(cos(t)+(.32*sin(q*pi) if inside else 0)),
                     z+r*sin(t)*(1-.19*sin(q*pi) if inside else 1), distance)
        b[key].quad(p(i, False), p(i+1, False), p(i+1, True), p(i, True))
    sx = x+.95*r
    for i in range(10):
        def point(j):
            t = j*pi/5
            radius = (.45 if j % 2 == 0 else .18)*r
            return f(sx+radius*cos(t), z+radius*sin(t), distance+.008)
        b[key].tri(f(sx, z, distance+.008), point(i), point(i+1))


def iron_gate(b, f):
    """A recessed, bronze-lit opening with a real radial wrought-iron grille."""
    f.panel(b['shadow'], -.76, .76, .78, 4.64, -.28)
    if b.lod:
        f.panel(b['iron'], -.67, .67, .8, 3.99, -.146)
        return
    f.panel(b['shadow'], -.65, .65, .85, 3.8, -.21, col=(.37, .28, .19))
    for u in np.linspace(-.635, .635, 7):
        f.panel(b['iron'], u-.019, u+.019, .8, 3.28, -.101)
        for z in (1.25, 2.09, 2.94):
            b['iron'].quad(f(u-.061, z, -.098), f(u, z+.114, -.098),
                           f(u+.061, z, -.098), f(u, z-.114, -.098))
    for z in (.95, 1.68, 2.51, 3.26):
        f.panel(b['iron'], -.653, .653, z, z+.041, -.092)
    for r in (.211, .495, .752):
        f.ring(b['iron'], 0, 3.66, -.112, r, r-.029, 24)
    for i in range(12):
        a = i*pi/6
        def point(r, o):
            return f(r*cos(a)-o*sin(a), 3.66+r*sin(a)+o*cos(a), -.109)
        b['iron'].quad(point(.21, -.014), point(.68, -.014), point(.68, .014), point(.21, .014))
    for s in (-1, 1):
        f.ring(b['trim'], s*.99, 4.56, .066, .21, .171, 20)
        symbol(b, f, s*.99, 4.56, .12, .073)


def base(b):
    # The three white marble steps wrap around all four projecting fountains.
    for i, (front, cut, width) in enumerate([(6.14, 3.99, 2.73), (5.83, 3.75, 2.42), (5.52, 3.51, 2.11)]):
        a = cross_outline(front, cut, width)
        h = .36+i*.216
        extrude(b['stair'], a, h-(.89 if i == 0 else .223), h)
        if b.lod == 0:
            extrude(b['ivory'], [(x*1.008, y*1.008) for x, y in a], h-.047, h+.004, top=False)
    if b.lod < 2:
        slab(b['shadow'], 2.77, 1.23, .71, 4.59)
        for f, half, main in faces(3.06, 1.33):
            if not main:
                f.panel(b['honey'], -half, half, .76, 5.26, repeat=(.76, 1.19))
                continue
            for sign in (-1, 1):
                a = f.sub(sign*.998)
                a.panel(b['honey'], -.342, .342, .79, 3.33, repeat=(.22, .77))
                a.panel(b['honey'], -.35, .35, .79, 3.33, -.23, repeat=(.22, .77))
                a.solid(b['stair'], 0, .77, -.086, .69, .22, .26)
                if not b.lod:
                    a.panel(b['lace'], -.296, .296, 3.34, 4.92, .041, repeat=(1, 2.6))
                    b['sand'].quad(f(sign*.65, .8), f(sign*.65, 3.4), f(sign*.65, 3.4, -.33), f(sign*.65, .8, -.33))
            arch(b, f, half*2, 1.49, 3.27, 4.58, 5.04, .286, ornament=True)
            iron_gate(b, f)
            f.panel(b['honey'], -half, half, 5.04, 5.4)
            if not b.lod:
                f.panel(b['lace'], -half, half, 5.03, 5.22, .013, repeat=(7.3, .65))
            crenels(b, f.sub(0, .08), 5, half, 5.47, .36)
    else:
        slab(b['sand'], 3.06, 1.33, .74, 4.6)
        for a in GATES:
            Face(a, 3.08).panel(b['iron'], -.69, .69, .8, 4.15)
    slab(b['trim'], 3.16, 1.39, 5.26, .22)
    if not b.lod:
        slab(b['shadow'], 3.115, 1.35, 5.19, .066, False)
    slab(b['sand'], 2.76, 1.45, 5.47, .48)
    b.ccap((0, 0, .4), (0, 0, 3.19), 3.07, True)


def fountain(b, f):
    """Three stone basins and taps around one central scalloped spray bowl."""
    x, y, _ = f(0, 0)
    f.solid(b['sand'], 0, .785, 0, 2.12, .69, 1.99)
    f.solid(b['ivory'], 0, 1.475, 0, 2.17, .172, 2.05)
    for turn in (-pi/2, 0, pi/2):
        g = Face(f.a+turn, 1.047, (x, y))
        g.solid(b['stair'], 0, .787, .26, 1.23, .44, .54)
        g.solid(b['water'], 0, 1.222, .274, 1.203, .024, .496)
        for d in (.01, .555):
            g.solid(b['ivory'], 0, 1.203, d, 1.36, .102, .096)
        for s in (-1, 1):
            g.solid(b['ivory'], .628*s, 1.203, .282, .11, .102, .492)
        if not b.lod:
            # Rounded apron and the brass tap, backed by a carved escutcheon.
            for j in range(5):
                u = (j-2)*.22
                g.solid(b['trim'], u, .884, .535, .19, .28, .115)
            g.solid(b['trim'], 0, 1.58, .018, .55, .163, .096)
            g.roundel(b['trim'], 0, 1.72, .062, .199, 12)
            g.roundel(b['bronze'], 0, 1.62, .07, .092, 12)
            g.solid(b['gilt'], 0, 1.585, .154, .053, .057, .194)
            g.solid(b['ivory'], 0, 1.24, .236, .012, .34, .012)
    if not b.lod:
        turned(b['stair'], (x, y), [(1.64, .18), (1.81, .104), (2.43, .085), (2.53, .221)], 10)
        for i in range(24):
            def lip(j, z, r):
                a = TAU*j/24
                return x+r*cos(a), y+r*sin(a), z+(.043 if j % 2 else 0)
            for z0, r0, z1, r1 in [(2.47, .13, 2.59, .34), (2.59, .34, 2.76, .415)]:
                b['ivory'].quad(lip(i, z0, r0), lip(i+1, z0, r0), lip(i+1, z1, r1), lip(i, z1, r1))
            b['water'].tri((x, y, 2.76), lip(i, 2.759, .4), lip(i+1, 2.759, .4))


def pavilion(b, a):
    f = Face(a, 4.025)
    x, y, _ = f(0, 0)
    if b.meta:
        b.meta.obox((x, y, 3.25), (-sin(a), cos(a)), 1.19, 1.16, 2.76, 'Saat Kulesi · sebil')
    if b.lod < 2:
        fountain(b, f)
        for side in (-1, 1):
            for back in (-1, 1):
                column(b, f(side*.94, 0, back*.795), 1.58, 3.57, .111, 'rose', False)
        for turn in (-pi/2, 0, pi/2):
            outward = 1.03 if not turn else 1.14
            g = Face(a+turn, outward, (x, y))
            span = 2.35 if not turn else 1.98
            arch(b, g, span, span*.728, 3.49, 4.9, 5.24, .286, ornament=True)
            crenels(b, g, 4, span*.489, 5.44, .31)
        f.solid(b['shadow'], 0, 5.18, 0, 2.336, .094, 2.181)
        f.solid(b['trim'], 0, 5.25, 0, 2.54, .196, 2.29)
        b.light((x, y, 4.81), color='#fff4d6', size=.52, period=0, kind='lamp', intensity=.52)
    else:
        f.solid(b['sand'], 0, .72, 0, 2.1, 4.74, 1.99)
    cupola(b, (x, y), 5.44, 1.02, .906, 'sand')
    if b.lod < 2:
        finial(b, (x, y), 6.34, .72)


def gallery(b):
    # 40 marble supports. Each broad face has four openings, each bevel two.
    slab(b['trim'], 2.79, 1.51, 5.93, .23)
    if b.lod == 2:
        slab(b['iron'], 2.29, 1.14, 6.16, 3.04)
        for a in GATES:
            f = Face(a, 2.61)
            for u in (-1.28, 0, 1.28):
                column(b, f(u, 0), 6.14, 9.16, .13, 'ivory')
    else:
        slab(b['shadow'], 1.5, .82, 6.16, 3.07)
        for i, (f, half, main) in enumerate(faces(2.63, 1.46)):
            n = 4 if main else 2
            # Cluster three shafts at each junction of a long and short face.
            start, end = -half+.081, half-.081
            step = (end-start)/n
            for j in range(n+1):
                hue = 'rose' if (i+j) % 2 else 'jade'
                u = start+j*step
                column(b, f(u, 0), 6.22, 8.53, .092, hue)
                f.solid(b['stair'], u, 6.15, 0, .229, .248, .25)
            if not main:
                for sign in (-1, 1):
                    column(b, f(sign*(half-.16), 0, -.205), 6.18, 8.61, .096,
                           'rose' if sign < 0 else 'jade')
            for j in range(n):
                arc = f.sub(start+(j+.5)*step, .151)
                arch(b, arc, step+.028, step*.765, 8.38, 9.09, 9.28, .295, lobed=True)
            if main:
                b.light(f(0, 8.73, -.2), color='#ffdcad', size=1.23, period=0, kind='lamp', intensity=.7)
            if not b.lod:
                f.panel(b['lace'], -half, half, 9.154, 9.308, .157, repeat=(n*2, .77))
    slab(b['sand'], 2.81, 1.56, 9.245, .17)
    slab(b['trim'], 2.935, 1.58, 9.405, .16)
    for f, half, main in faces(2.86, 1.55):
        crenels(b, f, 7 if main else 4, half, 9.55, .383)
    b.ccap((0, 0, 6.6), (0, 0, 7.15), 2.65, True)

def niche(b, f):
    f.panel(b['shadow'], -.392, .392, 12.64, 14.02, .021)
    f.panel(b['iron'], -.304, .304, 12.71, 13.87, .029)
    arch(b, f.sub(0, .109), .896, .54, 13.57, 14.08, 14.28, .096, lobed=True)
    f.solid(b['ivory'], 0, 12.43, .243, .958, .164, .58)
    f.solid(b['trim'], 0, 12.584, .482, .928, .297, .117)
    if not b.lod:
        for side in (-1, 1):
            column(b, f(.341*side, 0, .076), 12.6, 13.65, .043, 'stair')
            f.solid(b['trim'], side*.41, 12.58, .204, .059, .303, .453)
            f.solid(b['sand'], side*.313, 12.291, .16, .119, .162, .294)
        f.panel(b['lace'], -.372, .372, 12.62, 12.836, .546, repeat=(3.5, 1))
        for i in range(-3, 4):
            f.panel(b['bronze'], .068*i-.012, .068*i+.012, 12.817, 13.76, .04)
            f.panel(b['bronze'], -.253, .253, 13.31+.097*i, 13.334+.097*i, .041)
    f.panel(b['sand'], -.52, .52, 16., 17.06, .027)
    if b.lod == 0:
        f.roundel(b['shadow'], 0, 16.47, .029, .486, 26)
        f.ring(b['trim'], 0, 16.47, .041, .535, .476, 22)
        f.ring(b['shadow'], 0, 16.47, .057, .445, .426, 22)
        symbol(b, f, -.083, 16.469, .286, .086)


def shaft(b):
    if b.lod == 2:
        slab(b['lattice'], 1.213, .711, 9.5, 8.61)
    else:
        for f, half, main in faces(1.205, .705):
            # Vertical stone beads frame individually UV-aligned diagonal screens.
            f.panel(b['lattice'], -half, half, 9.48, 17.44, repeat=(1.5 if main else .75, 7.0))
            for sign in (-1, 1):
                f.solid(b['trim'], sign*(half-.033), 9.55, .009, .066, 7.77, .086)
            if main:
                niche(b, f)
    b.ccap((0, 0, 9.55), (0, 0, 17.48), 1.28, True)


def muqarnas(b):
    """Three offset tiers of pendant corbels. The pockets are hollow at LOD 0."""
    for row in range(3):
        at, half = 1.273+.132*row, .738+.064*row
        z = 17.303+row*.25
        slab(b['shadow' if b.lod == 0 else 'sand'], at-.063, half, z-.021, .289)
        if b.lod:
            continue
        for f, span, broad in faces(at, half):
            count = (7 if broad else 3) + row % 2
            dx = 2*span/count
            for j in range(count):
                u = -span+(j+.5)*dx
                for sign in (-1, 1):
                    p = f(u+sign*dx*.49, z-.056, .002)
                    q = f(u+sign*dx*.333, z+.12, .051)
                    t = f(u, z+.213, .09)
                    a = f(u+sign*dx*.5, z+.29, .115)
                    b['trim'].tri(p, q, a)
                    b['trim'].tri(a, q, t)
                    b['trim'].tri(a, t, f(u, z+.29, .115))
                    b['sand'].quad(p, q, f(u+sign*dx*.333, z+.12, -.063), f(u+sign*dx*.49, z-.056, -.065))
                    b['sand'].quad(q, t, f(u, z+.213, -.063), f(u+sign*dx*.333, z+.12, -.063))
    slab(b['trim'], 1.675, .946, 18.045, .157)


def clock(b, f):
    z = 19.173
    if b.lod == 2:
        f.roundel(b['dial'], 0, z, .05, .578, 10)
        return
    n = [44, 20][b.lod]
    f.roundel(b['dial'], 0, z, .129, .586, n)
    f.ring(b['iron'], 0, z, .078, .694, .647, n, .108)
    f.ring(b['iron'], 0, z, .186, .648, .577, n, -.061)
    # The two tapered hands have separate lengths, tails and axial pin.
    for angle, scale in [(pi*2*10.15/12, .326), (pi*2*9/60, .469)]:
        def p(length, width):
            return f(sin(angle)*length+cos(angle)*width, z+cos(angle)*length-sin(angle)*width, .203)
        b['iron'].quad(p(-.11, -.019), p(scale*.58, -.023), p(scale, 0), p(scale*.58, .022))
        b['iron'].tri(p(-.11, -.02), p(scale*.58, .022), p(-.11, .019))
    f.roundel(b['iron'], 0, z, .211, .054, 10)
    if b.lod == 0:
        f.roundel(b['gilt'], 0, z, .216, .027, 8)
        # Eight-pointed surround. The dial and its bezel sit proud of the recess.
        for j in range(16):
            def v(i, inner):
                a = i*pi/8
                r = (.932 if i % 2 == 0 else .686)-(.038 if inner else 0)
                return f(cos(a)*r, z+sin(a)*r, .071)
            b['trim'].quad(v(j, 0), v(j+1, 0), v(j+1, 1), v(j, 1))
        f.ring(b['bronze'], 0, z, .187, .653, .641, n)


def drum(b):
    for f, half, broad in faces(1.638, .95):
        f.panel(b['lace'], -half, half, 18.20, 20.19, repeat=(1, 1 if broad else 2))
        if b.lod < 2:
            for sign in (-1, 1):
                f.solid(b['trim'], sign*(half-.054), 18.247, .04, .074, 1.86, .081)
                f.solid(b['trim'], 0, 19.14+sign*.92, .037, 2*half, .065, .069)
        if broad:
            clock(b, f)
    slab(b['shadow'], 1.66, .93, 20.175, .074)
    slab(b['trim'], 1.73, .98, 20.246, .214)
    slab(b['ivory'], 1.789, 1.01, 20.45, .127)
    for f, half, main in faces(1.736, 1.003):
        crenels(b, f, 4 if main else 2, half, 20.56, .345)
    b.ccap((0, 0, 17.92), (0, 0, 19.01), 1.73, True)


def lantern(b):
    # The bell is visible through the twelve open lobed arches.
    slab(b['sand'], 1.002, .532, 20.55, .19)
    if b.lod < 2:
        turned(b['bronze'], (0, 0), [(21.514, .38), (21.63, .289), (22.17, .197), (22.31, .068)], 10)
        turned(b['iron'], (0, 0), [(21.32, .047), (22.45, .047)], 6)
        for f, half, main in faces(.936, .543):
            n = 2 if main else 1
            step = 2*half/n
            for i in range(n):
                u = -half+step*i
                column(b, f(u, 0), 20.68, 22.167, .075, 'jade')
                arch(b, f.sub(u+step*.5, .095), step+.046, step*.73, 22.03, 22.612, 22.73, .213, lobed=True)
            crenels(b, f.sub(0, .114), n, half, 22.848, .213)
        for a in GATES:
            b.light(Face(a, .537)(0, 22.193), color='#ffeaca', size=.91, period=0, intensity=.74, kind='lamp')
    else:
        slab(b['bronze'], .88, .51, 20.74, 1.93)
    slab(b['ivory'], 1.071, .638, 22.677, .19)
    cupola(b, (0, 0), 22.856, .947, .677, 'teal')
    finial(b, (0, 0), 23.503, 1.214, True)
    b.ccap((0, 0, 20.32), (0, 0, 22.62), 1.03)
    b.ccap((0, 0, 22.66), (0, 0, 24.978), .071)

def build(b):
    from konak_square import square
    from konak_frontage import frontage
    finishes(b)
    base(b)
    for a in PORCHES:
        pavilion(b, a)
    gallery(b)
    shaft(b)
    muqarnas(b)
    drum(b)
    lantern(b)
    square(b)
    frontage(b)
    if b.lod < 2:
        bake_ao(b, distance=1.9, strength=.80, samples=24 if b.lod == 0 else 10,
                bias=.006, skip={'dial', 'amber', 'water', 'frond', 'court', 'spray', 'lit_paving', 'flood'})
        # The exporter stores vertex colours as four 16-bit channels. Stabilise
        # redundant near-equal visibility values before Draco's colour predictor.
        for mb in b.mb.values():
            mb.col[:] = [tuple(round(v*127)/127 for v in c) for c in mb.col]
    return b
