"""An original aerial interpretation of Gümüldür's colourful water park."""
from math import sin, cos, pi, hypot
from random import Random

from details import STONE, WHITE, CREAM, METAL, WOOD, COPPER, PANEL
from estates import YALI
from konak_pier import RED
from promenade import glow, palm
from resorts import site_frame
from seafront import CORAL, TURQUOISE, YELLOW, parasol

CELL = (-166, 330)
BLUE = (.04, .21, .72)
LEMON = (1., .87, .03)
SLATE = (.18, .23, .31)
TOWERS = [(-39, -28, 4.21, 15.5), (-5, -19, 7.69, 10.1),
          (9, -20, 5.45, 14.2), (21, -20, 3.81, 16.73)]
TURRETS = [(5, -58, 2.88, 11.7), (18, -61, 3.26, 14.41), (28, -49, 2.83, 12.55)]


def obstacles():
    for u, v, w, h in TOWERS:
        yield dict(a=YALI.at(u, v), p=YALI.rectangle(u-w, v-2.9, u+w, v+2.9), h=h+3.6, roof={'t': 'flat'})
    for u, v, r, h in TURRETS:
        yield dict(a=YALI.at(u, v), p=YALI.rectangle(u-r, v-r, u+r, v+r), h=h, roof={'t': 'flat'})


def run(t, points, radius, colour, enclosed=False, stripe=False):
    """Sweep a half shell or tube along the tangent to a descending curve."""
    n = (5 if t.far else 8) if enclosed else (3 if t.far else 5)
    angle = (2*pi if enclosed else pi)/n
    previous = []
    for i, (u, v, y) in enumerate(points):
        x0, z0, _ = points[max(0, i-1)]
        x1, z1, _ = points[min(i+1, len(points)-1)]
        d = hypot(x1-x0, z1-z0)
        c, s = (x1-x0)/d, (z1-z0)/d
        ring = [(u-s*radius*cos(j*angle), v+c*radius*cos(j*angle), y-radius*sin(j*angle)) for j in range(n+1)]
        if previous:
            for j in range(n):
                pts = [previous[j], ring[j], ring[j+1], previous[j+1]]
                shade = CREAM if enclosed and i%(3 if stripe else 11) == 0 else colour
                t.sheet(pts[::-1] if enclosed else pts, shade)
                if not enclosed and not t.far:
                    t.sheet(pts[::-1], WHITE)
        if (i%7 == 1 if len(points) > 20 else i in (2, 4)) and y > 3 and not t.far:
            t.post(u, v, 0, y-radius*.7, .23, STONE, 4)
        previous = ring


def helix(t, radius, high, colour):
    n = 33 if t.far else 70
    path = []
    # All three rails meet the west tower on the far side of the coil.
    for i in range(n+1):
        f = i/n
        a = -4.5*pi*(1-f)
        u = -40+radius*cos(a)
        v = -19+radius*.75*sin(a)
        path.append((u, v, high*(1-f)+3.54*f))
    path.extend([(-40+radius, -14, 2.69), (-40+radius, -8, 1.77), (-40+radius, 0, 1.21)])
    run(t, path, 1.05, colour, True)


def tower(t, width, height):
    h, w = height, width
    for u in (-w+.28, 0, w-.28):
        for v in (-2.28, 2.28):
            t.post(u, v, 0, h+2.63, .26, WHITE, 4)
    t.block(-w, -2.71, w, 2.71, h-.58, h, STONE, lid=WHITE)
    t.panel(-w, w, -2.71, h, h+1.01, COPPER, -1)
    for sign in (-1, 1):
        t.panel(-2.71, 2.71, w*sign, h, h+1.03, TURQUOISE, -sign, end=True)
    t.top(-w-.52, w+.52, -3.15, 0, h+2.58, CORAL, METAL, front=h+3.6)
    t.top(-w-.52, w+.52, 0, 3.15, h+3.6, CORAL, METAL, front=h+2.58)
    if not t.far:
        for k in range(1, 5):
            y = h*k/5
            t.top(-w, w, -2.42, -1.04, y, WHITE)
        for k in range(5):
            y0, y1 = k*h/5., (k+1)*h/5.
            if k%2:
                y0, y1 = y1, y0
            t.sheet([(-w, -.91, y0), (-w, -2.42, y0), (w, -2.42, y1), (w, -.91, y1)], STONE)
            t.sheet([(-w, -2.42, y0), (-w, -2.42, y0+.31), (w, -2.42, y1+.31), (w, -2.42, y1)], WHITE)
        glow(t, -1.4, 1.4, 0., h+2.18, h+2.64)


def turret(t, r, height):
    n = 7 if t.far else 12

    def ring(size):
        return [(size*cos(i*2*pi/n), size*sin(i*2*pi/n)) for i in range(n)]

    h = .62*height
    t.shell(ring(r), 0., h, CREAM)
    t.shell(ring(r), h, h+.39, WOOD, upper=ring(r*1.13))
    t.shell(ring(r*1.17), h+.39, height, SLATE, upper=ring(.09), style=METAL)
    if not t.far:
        for k in range(3, n):
            a = k*2*pi/n
            x, z = r*cos(a)*.986, r*sin(a)*.986
            t.block(x-.25, z-.25, x+.25, z+.25, h-1.73, h-.18, SLATE)
        t.post(0, 0, height-.31, height+.88, .11, YELLOW, 4)


def draw(b, key):
    if key != CELL:
        return
    for u, v, r, h in TURRETS:
        turret(site_frame(b, YALI, u, v), r, h)
    gate = site_frame(b, YALI, 11.7, -58.9, turn=2)
    gate.block(-5.8, -3.4, 5.81, 2.51, 0., 5.91, CREAM)
    gate.top(-5.8, 5.81, -3.4, 2.51, 5.91, SLATE)
    gate.panel(-1.98, 1.98, 2.59, 0, 2.45, PANEL)
    arc = [(1.98*cos(i*pi/10), 2.59, 2.45+1.98*sin(i*pi/10)) for i in range(11)]
    for i in range(10):
        gate.tri([(0, 2.59, 2.45), arc[i], arc[i+1]], PANEL)
    for i in range(8):
        u = -5.61+1.48*i
        gate.block(u, 1.89, u+.83, 2.47, 5.91, 6.61, STONE, lid=CREAM)
    for u, v, w, h in TOWERS:
        tower(site_frame(b, YALI, u, v), w, h)
    t = site_frame(b, YALI, 0, 0)
    for n, colour in enumerate((BLUE, LEMON, CORAL)):
        helix(t, 8.4+n*3.52, 14.9+.21*n, colour)
    for u, v, w, h in TOWERS[1:]:
        count = int(w/.96)-1
        for i in range(count):
            x = u+(i-(count-1)/2)*2.24
            c = (BLUE, RED, LEMON, TURQUOISE, CORAL)[i%5]
            if u > 15:
                c = (RED, BLUE)[i]
                if i == 1:
                    tube = [(x, v+1.2, h+.91), (x+4.19, -16, h+.91),
                            (x+7.23, -11, 14.), (x+7.14, -7, 11.23),
                            (x+3.73, -.51, 6.93), (x+5.57, 4.22, 4.31),
                            (x+9.63, 8.91, 2.14), (x+10.1, 15.67, 1.31)]
                    run(t, tube, 1.24, BLUE, True, True)
                    continue
            slope = [(x, v+1.2, h+.92), (x, v+3.4, h+.92), (x, -12, h*.88+.57),
                     (x, -5.7, h*.45+.62), (x, 2., h*.22+1.23),
                     (x, 7., 2.83), (x, 11., 1.49), (x, 15.3, 1.12)]
            run(t, slope, .974, c)
    for i in range(8):
        palm(site_frame(b, YALI, -68+18*i, 43), 22+i, 9.13+.25*(i%3))
    if not b.lod:
        rng = Random(513)
        for u in range(-54, 50, 5):
            parasol(site_frame(b, YALI, u, 35), rng.randrange(170), 'linen')
        for v in range(-5, 34, 5):
            parasol(site_frame(b, YALI, 43, v), rng.randrange(170), 'sky')
