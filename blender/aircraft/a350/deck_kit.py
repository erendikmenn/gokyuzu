"""Local panel coordinates. +x right, +y up the face, +z towards the operator."""
from functools import lru_cache
from math import sin, cos, pi
from mathutils import Vector as V
from mesh import BLACK, STEEL, WHITE, angles, steps
from deck_print import legend

PANEL, BEZEL, TRIM, KEY = '53647a', '191f27', '8595a5', '343f4c'
PAD, EDGE, RUBBER, MARK = '262c34', '687b90', '10151b', 'e2e7df'


@lru_cache(None)
def tint(color, factor):
    return bytes(min(255, round(k*factor)) for k in bytes.fromhex(color)).hex()


def loft(part, rows, colors, caps=True, smooth=False):
    """Bake shadow at the foot and a narrow edge light into the section rings."""
    assert len(rows) == len(colors), part.name
    part.patch(rows, colors[0], loop=True, caps=caps, smooth=smooth)
    count = len(rows[0])
    part.colors[-len(rows)*count:] = [c for c in colors for _ in range(count)]


class Panel:
    def __init__(self, part, center, rake=0, yaw=0):
        self.part, self.center = part, V(center)
        self.u = V((cos(yaw), 0, -sin(yaw)))
        self.v = V((-sin(yaw)*sin(rake), cos(rake), -cos(yaw)*sin(rake)))
        self.n = self.u.cross(self.v)

    def pt(self, x, y, z=0):
        return self.center + self.u*x + self.v*y + self.n*z

    def plate(self, x, y, z, w, h, depth, color, r=.004, bevel=.0016, segments=2, base=None):
        """Chamfer a radiused outline. z is the visible face, not the centre."""
        r = min(r, w*.48, h*.48)
        b = min(bevel, r*.9, depth*.6)
        corners = [(-1, 1), (1, 1), (1, -1), (-1, -1)]

        def ring(d, inset):
            return [self.pt(x+i*(w/2-r)+(r-inset)*cos(t), y+j*(h/2-r)+(r-inset)*sin(t), d)
                    for k, (i, j) in enumerate(corners)
                    for t in steps(pi-k*pi/2, pi-(k+1)*pi/2, segments)]
        if base:
            # Fade into the surrounding paint at the edge of the contact shadow.
            height, paint, width = base
            loft(self.part, [ring(height+.00035, -width), ring(height+.0004, .0001)],
                 [paint, tint(paint, .41)], caps=False)
        loft(self.part, [ring(z-depth, 0), ring(z-b, 0), ring(z, b)],
             [tint(color, .48), tint(color, 1.22), color])

    def line(self, x, y, z, w, h, color=MARK):
        self.part.patch([[self.pt(x+i*w/2, y+j*h/2, z) for j in (-1, 1)] for i in (-1, 1)], color)

    def dial(self, x, y, sections, count=16, fluted=False):
        rows, colors = [], []
        profile = []
        for i, t in enumerate(angles(count)):
            k = .88 if fluted and i % 2 else 1
            profile.append((sin(t)*k, cos(t)*k))
        for z, r, color in sections:
            rows.append([self.pt(x+u*r, y+v*r, z) for u, v in profile])
            colors.append(color)
        loft(self.part, rows, colors, smooth=not fluted)

    def screw(self, x, y, z):
        self.dial(x, y, [(z, .0038, BLACK), (z+.001, .0028, STEEL), (z+.0014, .0023, KEY)], 8)
        self.line(x, y, z+.0017, .0037, .0009, BLACK)

    def bezel(self, m, name, x=0, y=0, w=.36, h=.225, screws=True):
        # Seal, milled frame, black glass reveal. The live face alone has UVs.
        for z, fill, extra in [(.006, RUBBER, .026), (.011, KEY, .021), (.012, BEZEL, .009)]:
            self.plate(x, y, z, w+extra, h+extra, .007, fill, .006,
                       base=(0, PANEL, .004) if z == .006 else None)
        face = m.part('screen_'+name, parent=m.skin, finish='glass')
        face.patch([[self.pt(x+i*w/2, y+j*h/2, .013) for j in (-1, 1)] for i in (-1, 1)], BLACK)
        if screws:
            for i in (-1, 1):
                for j in (-1, 1):
                    self.screw(x+i*(w/2+.006), y+j*(h/2+.006), .011)
            for i in range(-2, 3):
                self.line(x+.013*i, y+h/2+.006, .0116, .006, .0018, WHITE if i else '6efca3')

    def label(self, x, y, z, name, h=.007, color=MARK):
        legend(self, x, y, z, name, h, color)

    def button(self, x, y, z, name='', w=.028, h=.022, lamp=None, color=KEY):
        self.plate(x, y, z+.002, w+.004, h+.004, .004, RUBBER, .003, .001, 1, (z, PANEL, .002))
        self.plate(x, y, z+.007, w, h, .006, color, .002, .0014, 1)
        if name:
            self.label(x, y-(.003 if lamp else 0), z+.0076, name, min(.006, w*.84/len(name), h*.52))
        if lamp:
            self.line(x, y+h*.25, z+.0077, w*.62, .0027, lamp)

    def knob(self, x, y, z, r=.014, angle=0, scale=True, push=False):
        # Contact shadow, collar, exposed shaft, alternating lands and grooves.
        def rings(profile):
            return [(z+d*r, w*r, color) for d, w, color in profile]
        self.dial(x, y, rings([(0, 1.38, KEY), (.06, 1.3, RUBBER), (.19, 1.15, TRIM),
                               (.28, 1.05, KEY), (.34, .75, BLACK), (.78, .66, STEEL)]), 20)
        if scale:
            for a in steps(-2.27, 2.27, 11):
                self.line(x+sin(a)*1.61*r, y+cos(a)*1.61*r, z+.0009, .0015, .0022)
        lift = .72 if push else .42
        self.dial(x, y, rings([(lift, .93, KEY), (lift+.13, 1, TRIM), (lift+1, .96, 'a5b1bc'),
                               (lift+1.13, .84, WHITE)]), 32 if push else 24, True)
        self.dial(x, y, rings([(lift+1.12, .84, STEEL), (lift+1.19, .73, 'cad0d1'),
                               (lift+1.23, .68, TRIM)]), 20)
        top = z+(lift+1.26)*r
        if push:
            self.label(x, y, top, '<>', .006, RUBBER)
        else:
            self.part.patch([[self.pt(x+(i*cos(angle)+j*sin(angle))*r,
                                      y+(j*cos(angle)-i*sin(angle))*r, top)
                              for j in (.05, .78)] for i in (-.1, .1)], RUBBER)
