"""Local panel coordinates. +x right, +y up the face, +z towards the operator."""
from functools import lru_cache
from math import sin, cos, pi
from mathutils import Vector as V
from mesh import BLACK, STEEL, WHITE, angles, steps

PANEL, BEZEL, TRIM, KEY = '53647a', '191f27', '8595a5', '343f4c'
PAD, EDGE, RUBBER, MARK = '262c34', '687b90', '10151b', 'e2e7df'


@lru_cache(None)
def tint(color, factor):
    return bytes(min(255, round(k*factor)) for k in bytes.fromhex(color)).hex()


def loft(part, rows, colors, caps=True, smooth=False):
    """Bake shadow at the foot and a narrow edge light into the section rings."""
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

    def plate(self, x, y, z, w, h, depth, color, r=.004, bevel=.0016, segments=2):
        """Chamfer a radiused outline. z is the visible face, not the centre."""
        r = min(r, w*.48, h*.48)
        b = min(bevel, r*.9, depth*.6)
        corners = [(-1, 1), (1, 1), (1, -1), (-1, -1)]
        def ring(d, inset):
            return [self.pt(x+i*(w/2-r)+(r-inset)*cos(t), y+j*(h/2-r)+(r-inset)*sin(t), d)
                    for k, (i, j) in enumerate(corners)
                    for t in steps(pi-k*pi/2, pi-(k+1)*pi/2, segments)]
        loft(self.part, [ring(z-depth, 0), ring(z-b, 0), ring(z, b)],
             [tint(color, .48), tint(color, 1.22), color])

    def line(self, x, y, z, w, h, color=MARK):
        self.part.patch([[self.pt(x+i*w/2, y+j*h/2, z) for j in (-1, 1)] for i in (-1, 1)], color)

    def dial(self, x, y, sections, count=16, fluted=False):
        rows, colors = [], []
        for z, r, color in sections:
            rows.append([self.pt(x+sin(t)*r*k, y+cos(t)*r*k, z)
                         for i, t in enumerate(angles(count))
                         for k in [.88 if fluted and i % 2 else 1]])
            colors.append(color)
        loft(self.part, rows, colors, smooth=not fluted)

    def screw(self, x, y, z):
        self.dial(x, y, [(z, .0038, BLACK), (z+.001, .0028, STEEL), (z+.0014, .0023, KEY)], 8)
        self.line(x, y, z+.0017, .0037, .0009, BLACK)

    def bezel(self, m, name, x=0, y=0, w=.36, h=.225, screws=True):
        # Seal, milled frame, black glass reveal. The live face alone has UVs.
        for z, fill, extra in [(.006, RUBBER, .026), (.011, KEY, .021), (.012, BEZEL, .009)]:
            self.plate(x, y, z, w+extra, h+extra, .007, fill, .006)
        face = m.part('screen_'+name, parent=m.skin, finish='glass')
        face.patch([[self.pt(x+i*w/2, y+j*h/2, .013) for j in (-1, 1)] for i in (-1, 1)], BLACK)
        if screws:
            for i in (-1, 1):
                for j in (-1, 1):
                    self.screw(x+i*(w/2+.006), y+j*(h/2+.006), .011)
            for i in range(-2, 3):
                self.line(x+.013*i, y+h/2+.006, .0116, .006, .0018, WHITE if i else '6efca3')
