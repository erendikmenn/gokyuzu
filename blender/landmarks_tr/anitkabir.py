"""Anıtkabir and the ceremonial axis. Metres, local +Y towards the rear of the mausoleum.

The 72 × 52 m datum is the lower podium. The square peristyle steps in on all
sides. The four court quadrants, insets and approach use the same axes as the
steps, rather than dating their positions from the terrain mesh.
"""
from math import cos, sin, pi, sqrt, hypot
import numpy as np

from istkit import lin
from memorial_surfaces import finishes
from memorial_reliefs import panel
from occlusion import bake_ao

TAU = 2*pi
SQUARE = -116.5
WALK = 3.58
DECK = WALK + 42*.155
PLINTH = DECK + 3*.215
PIER = 14.4
LINTEL = PLINTH + PIER
HALF_W, HALF_D = 20.75, 30.2
POST = 2.06
FRONT, BACK = -52, -181
ROAD = 262.20
END = -48.0
GATE = END - ROAD


def points(x, y, w, d):
    return [(x+a*w/2, y+b*d/2) for a, b in [(-1,-1), (1,-1), (1,1), (-1,1)]]


def tile(u=1, v=1):
    return [(0, 0), (u, 0), (u, v), (0, v)]


def rect(b, key, x, y, z, w, d, h, solid=False, *, faces='xXyYZ', ts=6, tint=None):
    a, c = (x-w/2, y-d/2, z), (x+w/2, y+d/2, z+h)
    b[key].box(a, c, ts=ts, faces=faces, col=tint)
    if solid:
        b.cbox(a, c)


def colour(b, name, x, y, z, w, d, h, **kw):
    rect(b, 'flat', x, y, z, w, d, h, tint=lin(name), **kw)


def floor(b, key, x, y, z, w, d, u=1, v=1, tint=None):
    b[key].quad(*[(a, c, z) for a, c in points(x, y, w, d)], uv=tile(u, v), col=tint)


def border(b, key, x, y, z, w, d, h, repeat=0, tint=None):
    p = points(x, y, w, d)
    for a, c in zip(p, p[1:]+p[:1]):
        u = max(1, round(hypot(a[0]-c[0], a[1]-c[1])/repeat)) if repeat else 1
        b[key].quad((*a, z), (*c, z), (*c, z+h), (*a, z+h), uv=tile(u), col=tint)


def roof(b, x, y, z, w, d, rise, inset, key='lead'):
    """Four falls and the flat lead centre, with the seams running down the slope."""
    a = points(x, y, w, d)
    c = points(x, y, w-2*inset, d-2*inset)
    top = z+rise
    for i in range(4):
        j = (i+1) % 4
        width = d if i%2 else w
        b[key].quad((*a[i], z), (*a[j], z), (*c[j], top), (*c[i], top),
                    uv=[(0,0), (width/5,0), ((width-inset)/5,inset/5), (inset/5,inset/5)])
        if not b.lod:
            b['gunmetal'].beam((*a[i], z+.035), (*c[i], top+.035), .105, .08, caps=False)
    floor(b, key, x, y, top, w-2*inset, d-2*inset, (w-2*inset)/5, (d-2*inset)/5)


def steps(b, n, start, finish, w0, w1, z0, z1, axis='y', centre=0):
    """Continuous tread and riser strip, with skirt faces at both ends of each step."""
    count = n if not b.lod else (max(1, round(n/3)) if b.lod == 1 else 1)
    def point(t, a, z):
        c = centre + a*(w0+(w1-w0)*t)*.5
        s = start + t*(finish-start)
        return (c, s, z) if axis == 'y' else (s, c, z)
    outward = -1 if finish > start else 1
    face = (0, outward, 0) if axis == 'y' else (outward, 0, 0)
    for i in range(count):
        t, u = i/count, (i+1)/count
        low = z0 + t*(z1-z0)
        high = z0 + u*(z1-z0)
        mb = b['tread' if axis == 'y' else 'ground']
        b['ground'].quad_facing(point(t,-1,low), point(t,1,low), point(t,1,high), point(t,-1,high),
                                face, col=(.76, .71, .67), ts=7)
        mb.quad_facing(point(t,-1,high), point(t,1,high), point(u,1,high), point(u,-1,high),
                       (0,0,1), ts=7)
        for sign in (-1, 1):
            side = (sign,0,0) if axis == 'y' else (0,sign,0)
            b['slab'].quad_facing(point(t,sign,z0-.4), point(u,sign,z0-.4), point(u,sign,high),
                                  point(t,sign,high), side)
    if b.meta:
        for i in range(min(6, n)):
            j = min(6, n)
            x, y, _ = point(i/j, -1, 0)
            p, q, _ = point((i+1)/j, 1, 0)
            b.cbox((min(x,p), min(y,q), z0-1), (max(x,p), max(y,q), z0+(z1-z0)*(i+1)/j))


def gallery(b):
    """Deep portico, recessed bronze portal and the rear window on the hall axis."""
    z = PLINTH
    if b.lod == 2:
        rect(b, 'portico', 0, 0, z, 38.5, 56.5, PIER)
        rect(b, 'shade', 0, -28.31, z, 11.1, .2, PIER)
        return
    # There is no solid backing plane behind the central entrance.
    for s in (-1, 1):
        rect(b, 'slab', s*11.85, 0, z, 10.2, 52.2, PIER, faces='xXyY', tint=(.85,.77,.71))
        rect(b, 'shade', s*6.52, 0, z, .46, 52, PIER, faces='xXyY')
        rect(b, 'bronze', s*6.36, -26.19, z, .8, .31, PIER)
        rect(b, 'gilt', s*6.64, -26.35, z, .04, .04, PIER)
        rect(b, 'bronze', s*6.28, 25.9, z, .52, .24, PIER)
        if b.lod == 0:
            # A pair of inscription fields. Fine, non-legible metal type bands at game scale.
            for j in range(38):
                w = 7.6 if j not in (0, 1, 12, 22, 37) else (4.6 if j < 2 else 6.1)
                rect(b, 'gilt', s*11.9, -26.125, z+12.75-.26*j, w, .044, .055, faces='y')
            for j in range(6):
                y = -18+j*6.4
                rect(b, 'bronze', s*6.17, y, z+.6, .22, .36, 4.9)
                rect(b, 'rail', s*6.15, y, z+5.5, .33, .42, .52)
    # Deep interior and a backlit grille. Bronze panels stand at the sides.
    colour(b, '#49332a', 0, 0, z+.012, 13.48, 51.95, .04)
    rect(b, 'lit_glass', 0, 26, z, 12.8, .15, PIER)
    for i in range(-6, 7):
        p = .124 if i % 3 else .26
        rect(b, 'bronze', i, 26.02, z, p, .32, PIER)
    for j in range(1, 14):
        rect(b, 'bronze', 0, 26.01, z+j, 12.66, .335, .08)
    rect(b, 'bronze', 0, -26.14, z+12.9, 12.9, .56, 1.5)
    for s in (-1, 1):
        for x in [2.29, 5.37]:
            rect(b, 'bronze', s*x, -26.35, z, .25, .52, 13.14)
        rect(b, 'gunmetal', s*4.0, -26.18, z, 3.2, .12, 12.9)
        if b.lod == 0:
            for u in np.linspace(2.4, 5.6, 8):
                rect(b, 'bronze', s*u, -26.32, z, .046, .22, 12.9)
            for j in range(1, 22):
                rect(b, 'bronze', s*3.94, -26.35, z+j*.59, 3.08, .28, .06)
    # Dark bands set into the polished approach.
    for i in range(-4, 5):
        x = i*4.375
        for s in (-1, 1):
            colour(b, '#645145', x, s*26.4, z+.015, 4.41, .15, .02, faces='Z')
            colour(b, '#645145', x+.62, s*28.0, z+.016, .14, 3.10, .018, faces='Z')
    rect(b, 'slab', 0, 18.8, z, 5.6, 3.72, .52)
    colour(b, '#853f36', 0, 18.8, z+.52, 4.45, 2.65, 1.1)
    if not b.lod:
        for i in range(27):
            rect(b, 'amber', 0, -25.6+i*1.96, LINTEL-.45, 12.6, .40, .50, faces='yYz')


def monument(b):
    # Museum level, terrace lip and three shallow steps under the outer columns.
    rect(b, 'slab', 0, 0, -4, 52, 72, DECK+3.35, True, faces='xXyY')
    rect(b, 'portico', 0, 0, DECK-.66, 52.3, 72.25, .35)
    rect(b, 'ground', 0, 0, DECK-.31, 52.1, 72.08, .31, ts=8)
    if b.lod < 2:
        for s in (-1, 1):
            for i in range(15):
                y = -31.4 + i*4.48
                rect(b, 'bronze', s*26.04, y, DECK-3.2, .15, .91, 1.02)
                if not b.lod:
                    rect(b, 'shade', s*26.128, y, DECK-3.1, .06, .74, .77)
                    rect(b, 'slab', s*26.12, y, DECK-3.32, .34, 1.23, .13)
            for i in range(9):
                rect(b, 'bronze', (i-4)*4.65, 36.035, DECK-3.23, .99, .1, 1.04)
    for k in range(3 if b.lod < 2 else 1):
        w = 2*HALF_W + 2.94 - k*.87
        d = 2*HALF_D + 2.94 - k*.87
        rect(b, 'ground', 0, 0, DECK+.215*k, w, d, .215 if b.lod < 2 else .645, ts=6)
    b.cbox((-HALF_W,-HALF_D,DECK), (HALF_W,HALF_D,LINTEL+2.6))
    gallery(b)
    if b.lod < 2:
        # Eight intermediate piers and two corner piers on each end face.
        row_x = np.linspace(-HALF_W+POST/2, HALF_W-POST/2, 10)
        centres = []
        for s in (-1, 1):
            centres += [(x, s*(HALF_D-POST/2)) for x in row_x]
            centres += [(s*(HALF_W-POST/2), y) for y in np.linspace(-HALF_D+POST/2, HALF_D-POST/2, 16)[1:-1]]
        for x, y in centres:
            border(b, 'post', x, y, PLINTH, POST, POST, PIER)
            if not b.lod:
                rect(b, 'portico', x, y, PLINTH, POST+.047, POST+.047, .18)
                rect(b, 'slab', x, y, LINTEL-.14, POST+.045, POST+.045, .14, faces='xXyYz')
    # The underside must span the full opening, including the corners.
    w, d = HALF_W*2, HALF_D*2
    rect(b, 'amber', 0, 0, LINTEL, w+.14, d+.14, .23, faces='xXyYz')
    rect(b, 'slab', 0, 0, LINTEL+.23, w+.03, d+.03, 1.16, faces='xXyY')
    border(b, 'border', 0, 0, LINTEL+1.39, w+.12, d+.12, .87, 3.9)
    rect(b, 'portico', 0, 0, LINTEL+2.26, w+.54, d+.54, .21, faces='xXyYz')
    rect(b, 'lead', 0, 0, LINTEL+2.47, w+.75, d+.75, .13)
    roof(b, 0, 0, LINTEL+2.6, w-.08, d-.08, 1.36, 8.22)
    if not b.lod:
        z = LINTEL+3.96
        for s in (-1, 1):
            rect(b, 'gunmetal', s*12.52, 0, z, .14, 44.2, .09)
            rect(b, 'gunmetal', 0, s*21.96, z, 25.14, .16, .09)
        for x in range(-10, 11, 2):
            rect(b, 'lead', x, 0, z, .061, 43.76, .072)
        for y in [-14.6, -7.3, 0, 7.3, 14.6]:
            rect(b, 'gunmetal', 0, y, z, 24.97, .15, .081)
        for x in row_x[1:-1]:
            for s in (-1, 1):
                b.light((x, s*30.48, PLINTH+.12), color='#ffce92', size=.68,
                        period=0, kind='lamp', intensity=.28)


def urn(b, x, y, z):
    # Low bronze torcheres set into the two stair parapets.
    n = 16 if b.lod == 0 else 8
    values = [(0.,.45), (.17,.31), (.43,.38), (.74,.87), (.84,.90), (.84,.78), (.67,.56)]
    if b.lod:
        values = [(0.,.38), (.4,.41), (.81,.89)]
    mesh = b['bronze']
    for (v, r), (t, q) in zip(values, values[1:]):
        for i in range(n):
            def p(j, radius, h):
                return x+radius*cos(TAU*j/n), y+radius*sin(TAU*j/n), z+h
            mesh.quad(p(i,r,v), p(i+1,r,v), p(i+1,q,t), p(i,q,t))
    h, r = values[-1]
    b['gunmetal'].cylinder((x,y,z+h-.049), r, .05, sides=n)


def relief(b, x, y, z, s):
    """Shallow stone reliefs. A rhythm of draped forms with stepped profiles."""
    rect(b, 'slab', x, y, z, 18.35, .26, 4.31, tint=(.96,.95,.94))
    if b.lod:
        return
    panel(b, x, y, z, s)
    for a in (z-.06, z+4.3):
        rect(b, 'slab', x, y, a, 18.7, .42, .14)
    rect(b, 'slab', x, y, z+.28, 17.9, .50, .12)


def approach(b):
    # 42 actual treads including the broad landing, flanked by ten bowls.
    h = DECK - WALK
    steps(b, 16, FRONT-1.58, -47.18, 43.3, 42.7, WALK, WALK+16*.155)
    rect(b, 'tread', 0, -46.12, WALK-.09, 42.75, 2.14, h*16/42+.09)
    steps(b, 26, -45.05, -36, 42.7, 41, WALK+16*.155, DECK)
    for s in (-1, 1):
        x = s*31.88
        top = WALK+5.15
        rect(b, 'slab', x, -43.55, -4.6, 21.50, 16.9, top+4.26, True)
        rect(b, 'portico', x, -43.54, top-.34, 21.71, 17.21, .34)
        rect(b, 'slab', x, -36.33, top, 21.49, 2.49, DECK-top)
        # The inner return follows the slope of the steps.
        rect(b, 'slab', s*21.07, -40.54, 1, 1.36, 9.22, DECK-1)
        if b.lod < 2:
            relief(b, x, -52.085, WALK+.28, s)
            for k in range(5):
                urn(b, s*(23.78+3.92*k), -49.57, top)
        rect(b, 'slab', s*34.16, -30, -3.8, 16.4, 10.27, DECK+3.8, True)
        rect(b, 'portico', s*34.16, -30, DECK, 16.53, 10.44, .16)
    z = WALK+16*.155
    rect(b, 'tread', 0, -45.08, z-.1, 5.42, 2.12, .34, True)
    rect(b, 'tread', 0, -45.36, z+.24, 4.91, 1.72, 1.87)
    rect(b, 'tread', 0, -45.31, z+2.11, 5.20, 2.01, .24)
    if not b.lod:
        # Radial marble carving on the central rostrum.
        for i in range(32):
            a = pi*i/16
            def pt(t, r, y=-46.25):
                return r*cos(t), y, z+1.225+r*sin(t)
            b['tread'].quad(pt(a,.80), pt(a+pi/16,.80), pt(a+pi/16,.72,-46.32), pt(a,.72,-46.32))
            b['portico'].tri(pt(a,.72,-46.32), pt(a+pi/16,.72,-46.32), pt(0,0,-46.27),
                             col=(.74,.77,.83) if i%2 else (.94,.92,.89))
        for x in (-2.24, 2.24):
            rect(b, 'ground', x, -45.96, z+.22, .18, .73, 1.94)


def square(b):
    z = WALK-.48
    # The court is 129 × 84.25 m. The stair forecourt stays pale and open.
    rect(b, 'slab', 0, SQUARE, -5.82, 85.4, 129, z+5.82, True, faces='xXyY')
    for i in range(3):
        t = i*.52
        x = 33.82 + t
        y = 39.31 + t
        level = z + .16*i
        for s in (-1, 1):
            rect(b, 'ground', s*(x+.26), SQUARE, level, .525, y*2, .16)
            rect(b, 'ground', 0, SQUARE+s*(y+.26), level, 2*x+1.045, .521, .16)
    w, d = 35.38, 40.87
    for s in (-1, 1):
        x = s*(w+42.709)*.5
        rect(b, 'ground', x, SQUARE, z-.15, 42.709-w, d*2, .63, ts=8)
        y = SQUARE+s*(64.5+d)*.5
        rect(b, 'ground', 0, y, z-.15, 85.43, 64.5-d, .63, ts=8)
    # 360 fields in four quadrants and thirteen medallions across the centre.
    floor(b, 'ground', 0, SQUARE, z, 67.66, 78.65, 8, 10)
    if b.lod == 2:
        floor(b, 'rug', 0, SQUARE, z+.05, 65.2, 76.8)
        return
    for s in (-1, 1):
        for j in (-1, 1):
            x, y = 17.04*s, SQUARE+20.12*j
            floor(b, 'rug', x, y, z+.055, 31.14, 35.98, 9, 10)
            for a in (-1,1):
                colour(b, '#7b5e41', x+15.79*a, y, z+.065, .10, 36.53, .021, faces='Z')
                colour(b, '#7b5e41', x, y+18.21*a, z+.065, 31.66, .10, .021, faces='Z')
    floor(b, 'rug', 0, SQUARE, z+.055, 64.8, 2.86, 13, 1)
    for s in (-1, 1):
        colour(b, '#82664e', 0, SQUARE+s*1.59, z+.06, 65.62, .089, .023, faces='Z')
    if not b.lod:
        for x in (-2.68, -2.52, 2.52, 2.68):
            colour(b, '#ae8a69', x, -65.19, WALK+.02, .067, 21, .01, faces='Z')


def build(b):
    finishes(b)
    if b.lod == 2:
        return distant(b)
    if b.meta:
        b.meta.clear(points(0, -74, 118, 241))
        b.meta.clear(points(-187, SQUARE, 288, 31))
        b.meta.clear(points(GATE-4, SQUARE, 45, 60))
    monument(b)
    square(b)
    approach(b)
    precinct(b)
    avenue(b)
    gardens(b)
    if b.lod < 2:
        bake_ao(b, distance=5.2, strength=.77, samples=18 if not b.lod else 9,
                bias=.009, skip={'cloth', 'gilt', 'rail', 'post', 'lead', 'ground', 'tread', 'relief'})
        for mesh in b.mb.values():
            mesh.col[:] = [tuple(round(v*127)/127 for v in c) for c in mesh.col]
    return b


def tower(b, x, y, w, d, entrance=False):
    """Low, taper-roofed masonry towers with bronze entrance and stone surrounds."""
    z = WALK+7.51
    rect(b, 'slab', x, y, -5.2, w, d, z+5.2, True, faces='xXyY')
    rect(b, 'portico', x, y, z, w+.17, d+.17, .32, faces='xXyYz')
    rect(b, 'lead', x, y, z+.32, w+.36, d+.36, .16)
    if b.lod < 2:
        rect(b, 'slab', x, y, WALK, w+.15, d+.15, .43)
        rect(b, 'slab', x, y, z-.41, w+.055, d+.055, .235)
    p = points(x, y, w+.36, d+.36)
    apex = z+2.56
    for a, c in zip(p, p[1:]+p[:1]):
        b['lead'].tri((*a,z+.47), (*c,z+.47), (x,y,apex))
        if not b.lod:
            b['gunmetal'].beam((*a,z+.504), (x,y,apex+.044), .077, .085, caps=False)
    if b.lod == 2:
        return
    b['bronze'].cylinder((x,y,apex-.12), .17, .40, r_top=.114, sides=8)
    b['gilt'].cylinder((x,y,apex+.25), .075, .93, r_top=.036, sides=6)
    if not b.lod:
        for s in (-1,1):
            b['gilt'].beam((x,y,apex+.75), (x+.23*s,y,apex+1.29), .060,.059)
    for side in (-1, 1):
        # Doors face the court or the avenue. Slit windows look out of the perimeter.
        for axis in (0,1):
            entry = ((side*x < 0 and not entrance) if axis == 0 else (side*(y-SQUARE)<0 and entrance))
            edge = w/2 if axis == 0 else d/2
            def strip(key, dx, offset, bottom, u, thick, height):
                if axis == 0:
                    rect(b, key, x+side*(edge+offset), y+dx, bottom, thick, u, height)
                else:
                    rect(b, key, x+dx, y+side*(edge+offset), bottom, u, thick, height)
            u = 2.64 if entry else 1.24
            q = WALK+.28 if entry else WALK+1.51
            h = 4.4 if entry else 3.26
            strip('bronze', 0, .024, q, u, .055, h)
            if not b.lod:
                strip('shade', 0, .059, q+.21, u-.27, .04, h-.37)
                strip('slab', 0, .13, q+h, u+.71, .42, .345)
                strip('slab', 0, .185, q+h+.36, u+.866, .5, .128)
                strip('bronze', 0, .09, q, .056, .08, h)
                if not entry:
                    strip('slab', 0, .076, q-.14, u+.25, .23, .14)
                for sign in (-1,1):
                    strip('slab', sign*(u/2+.071), .08, q, .158, .21, h)
                    strip('bronze', sign*(u/2+.79), .126, q+h-.77, .23, .23, .32)
                    strip('rail', sign*(u/2+.79), .149, q+h-.83, .16, .12, .17)
                    if entry:
                        strip('gilt', sign*.137, .121, q+1.2, .048, .084, .52)
                if entry:
                    strip('ground', 0, .55, WALK, 3.54, 1.1, .15)
                    strip('ground', 0, .28, WALK+.15, 3.39, .625, .15)


def arcade(b, sign, lo, hi, across=False):
    """An open, shaded loggia between two towers."""
    count = 21 if across else 10
    def row(key, u, v, z, w, d, h, **kw):
        if across:
            rect(b, key, u, BACK-v, z, w, d, h, **kw)
        else:
            rect(b, key, sign*(42.125+v), u, z, d, w, h, **kw)
    mid, length = (lo+hi)*.5, hi-lo
    h = 6.23
    row('slab', mid, 6.23, -5.26, length, 12.59, WALK+5.2, solid=True)
    row('ground', mid, 6.23, WALK-.06, length, 12.65, .11)
    row('slab', mid, 9.01, WALK, length, 6.35, h, solid=True, tint=(.83,.78,.73))
    if b.lod == 2:
        row('shade', mid, 2., WALK, length, 1., h)
    else:
        step = length/count
        for i in range(count):
            u = lo + (i+.5)*step
            row('portico', u, .64, WALK, 1.075, 1.13, h, solid=True)
            if not b.lod:
                row('slab', u, .64, WALK, 1.22, 1.29, .245)
                row('slab', u, .64, WALK+h-.315, 1.28, 1.32, .265, faces='xXyYz')
                if i < count-1:
                    row('bronze', u+.5*step, 5.746, WALK, 2.07, .21, 3.89)
                    row('slab', u+.5*step, 5.61, WALK+3.89, 2.31, .29, .21)
                    row('rail', u+.5*step, 5.585, WALK+4.48, .38, .31, .20)
                row('bronze', u, 12.21, WALK+2.2, .92, .097, 1.87)
                row('bronze', u, 12.21, WALK-1.68, .76, .09, .89)
                row('slab', u, 3.54, WALK+h-.36, .4, 4.88, .36, faces='xXyYz')
        row('slab', mid, 12.32, WALK-.39, length, .64, .26)
    row('amber', mid, 6.23, WALK+h, length, 12.62, .62, faces='xXyYz')
    row('lead', mid, 6.23, WALK+h+.62, length, 13, .14)
    if b.lod < 2:
        roof(b, mid if across else sign*48.355, BACK-6.23 if across else mid, WALK+h+.76,
             length if across else 12.87, 12.87 if across else length, .79, 4.96)


def precinct(b):
    for side in (-1,1):
        x = side*48.44
        for y in (FRONT+5.3, SQUARE+14.5, SQUARE-14.5, BACK-5.32):
            tower(b, x, y, 12.63, 10.66)
        arcade(b, side, SQUARE+19.81, FRONT)
        arcade(b, side, BACK, SQUARE-19.81)
        rect(b, 'slab', x, -38.53, -3., 12.64, 5.72, WALK+3.)
        rect(b, 'slab', x, SQUARE, -4.6, 12.68, 18.52, WALK+4.6)
        rect(b, 'ground', x, SQUARE, WALK-.11, 12.69, 18.55, .12)
    arcade(b, 1, -42.135, 42.135, across=True)
    # The raised stone memorial opposite the main stair.
    for i in range(3 if b.lod < 2 else 1):
        rect(b, 'ground', 0, BACK+4.08, WALK+i*.183, 9.64-i*.70, 6.24-i*.63, .184)
    rect(b, 'slab', 0, BACK+4.08, WALK+.53, 5.55, 2.9, .60)
    rect(b, 'ground', 0, BACK+4.08, WALK+1.13, 5.27, 2.57, .82)
    # Çankaya entrance and Turkish flag. All edges use the same height datum.
    steps(b, 28, 67, 54.76, 19.45, 18.43, -.30, WALK, axis='x', centre=SQUARE)
    for sign in (-1,1):
        rect(b, 'slab', 58.5, SQUARE+sign*9.51, -2.7, 7.62, .62, WALK+2.93)
    for i in range(4 if b.lod < 2 else 1):
        rect(b, 'ground', 51.25, SQUARE, WALK+.21*i, 6.42-.77*i, 7.96-.88*i, .22)
    z = WALK+.84
    rect(b, 'ground', 51.25, SQUARE, z, 2.47, 3.24, .97)
    top = WALK+32.3
    b['platinum'].cylinder((51.25,SQUARE,z+.91), .19, top-z-.91,
                            sides=[12,8,5][b.lod], r_top=.098)
    b.ccap((51.25,SQUARE,z), (51.25,SQUARE,top), .18, True)
    if b.lod < 2:
        b['gilt'].cylinder((51.25,SQUARE,top), .142, .19, r_top=.10, sides=10)
        for s in (-1, 1):
            b.light((51.25, SQUARE+s*2.4, z+.23), color='#fff3d0', size=1.3,
                    period=0, kind='lamp', intensity=.59)
    def cloth(t, v):
        w = 9.12
        a = 7.1*t-.78*v
        trace = .103*t*sin(a) + .022*t*sin(16*t+v)
        return 51.25+w*(.81*t+.47*trace), SQUARE+w*(.47*t-.81*trace), top-.20-w*(v*2/3+.11*t+.033*t*cos(a))
    count, rows = ([28,13,3][b.lod], [6,2,1][b.lod])
    for i in range(count):
        for j in range(rows):
            u, v, r, s = i/count, j/rows, (i+1)/count, (j+1)/rows
            b['cloth'].quad(cloth(u,v), cloth(r,v), cloth(r,s), cloth(u,s),
                            uv=[(u,1-v), (r,1-v), (r,1-s), (u,1-s)])


def carving(b, x, y, z, direction, rows, sides=8, tint=(1,1,1), smooth=True):
    """Joined elliptical profiles in a sculptor's local frame (forward = +Y)."""
    m = b['portico']
    base = len(m.v)
    for i, (height, rx, ry, cy, cx) in enumerate(rows):
        band = [(x+direction*(cx+rx*cos((k+.5)*TAU/sides)),
                 y+direction*(cy+ry*sin((k+.5)*TAU/sides)), z+height) for k in range(sides)]
        index = m.add_verts(band, col=tint)
        if i:
            for k in range(sides):
                a, c = index+k, index+(k+1)%sides
                m.face((a-sides, c-sides, c, a), tile(), smooth=smooth)
    m.face(list(range(base+sides-1, base-1, -1)), [(0,0)]*sides)
    m.face(list(range(index, index+sides)), [(0,0)]*sides)


def lion(b, x, side):
    """A recumbent stylised Hittite lion facing the processional paving."""
    y = SQUARE+side*8.14
    rect(b, 'slab', x, y, WALK-.07, 1.83, 3.08, .52)
    rect(b, 'portico', x, y, WALK+.45, 1.69, 2.97, .134)
    z = WALK+.584
    def shape(rows, n=8, t=1, smooth=True):
        carving(b, x, y, z, -side, rows, n, (t,t,t), smooth)
    if b.lod:
        shape([(0,.76,1.52,0,0),(.57,.72,1.44,-.03,0),(.95,.52,1.12,-.12,0)], 6)
        shape([(.73,.52,.6,.75,0),(1.63,.57,.68,.78,0)], 6)
        return
    # Shoulder and torso, squared haunches, and the mane meeting the chest.
    shape([(0,.61,1.27,-.16,0),(.28,.66,1.34,-.16,0),(.68,.59,1.22,-.17,0),
           (.94,.45,.98,-.14,0),(1.04,.22,.75,-.12,0)], 12)
    shape([(.17,.48,.51,.53,0),(.71,.64,.57,.52,0),(1.08,.63,.52,.52,0),
           (1.34,.54,.49,.56,0),(1.59,.44,.4,.57,0)], 10, .95, False)
    shape([(.83,.37,.39,.85,0),(1.05,.59,.52,.86,0),(1.5,.58,.49,.87,0),
           (1.66,.47,.42,.84,0),(1.75,.24,.29,.82,0)], 10)
    shape([(1.02,.31,.25,1.22,0),(1.15,.39,.3,1.22,0),(1.29,.26,.25,1.23,0)], 8)
    shape([(1.235,.18,.106,1.45,0),(1.326,.213,.117,1.434,0),(1.388,.098,.067,1.40,0)], 6,.67)
    shape([(.89,.24,.16,1.26,0),(.97,.3,.23,1.27,0),(1.017,.31,.21,1.26,0)], 6,.9)
    for d in (-1,1):
        shape([(.02,.266,.68,-.67,.48*d),(.39,.29,.65,-.67,.48*d),
               (.67,.21,.48,-.73,.48*d),(.79,.11,.28,-.71,.43*d)], 7)
        shape([(0,.253,.69,.79,.365*d),(.23,.26,.689,.77,.365*d),
               (.337,.189,.55,.73,.36*d)], 7, .965)
        shape([(1.44,.142,.162,.71,.4*d),(1.655,.176,.18,.7,.44*d),
               (1.832,.088,.115,.7,.476*d)], 6)
        # Brow, deeply set eye, and three rounded toes.
        shape([(1.35,.064,.063,1.25,.294*d),(1.421,.104,.093,1.25,.294*d),
               (1.46,.072,.076,1.26,.294*d)], 6, .55)
        shape([(1.443,.214,.162,1.174,.292*d),(1.497,.228,.194,1.172,.294*d),
               (1.563,.181,.141,1.172,.304*d)], 6, .97, False)
        for k in range(3):
            cx = d*(.223+k*.143)
            shape([(.008,.092,.19,1.30,cx),(.155,.085,.155,1.31,cx),(.23,.047,.102,1.29,cx)], 5)
        for i in range(4):
            a = .71+i*.188
            c = .515+.037*cos(i*1.25)
            shape([(a,.138,.113,c,.562*d),(a+.155,.107,.21,c,.568*d),
                   (a+.219,.093,.17,c,.527*d)], 5, .9, False)


def figures(b, y, s):
    """Two groups of three carved figures flank the upper landing."""
    x = GATE-2.74
    rect(b, 'slab', x, y, WALK, 2.83, 4.91, .66)
    rect(b, 'ground', x, y, WALK+.66, 3.01, 5.12, .22)
    rect(b, 'portico', x, y, WALK+.88, 2.6, 4.77, .235)
    for i in range(3):
        u, v = x + (.34 if i==1 else -.18), y+(i-1)*1.34
        h = 3.26 + .20*cos(i*pi+.25*s)
        z = WALK+1.115
        if b.lod:
            carving(b,u,v,z,1,[(0,.51,.54,0,0),(h,.38,.56,0,0)],6)
            continue
        carving(b,u,v,z,1,[(0,.49,.58,0,0),(.41,.43,.51,0,0),(1.76,.32,.49,0,0),
                           (h-.4,.4,.59,0,0),(h-.16,.31,.51,0,0),(h,.25,.22,0,0)],9)
        carving(b,u-.052,v,z+h-.07,1,[(0,.23,.22,0,0),(.22,.34,.28,0,-.04),
                                       (.61,.29,.25,0,0),(.70,.15,.13,0,0)],8)
        for a in (-1,1):
            b['portico'].tube([(u,v+a*.49,z+h-.32), (u-.09,v+a*.61,z+h-1.0),
                                (u-(.60 if s>0 else .32),v+a*.46,z+h-1.4)], .154, sides=6, closed_ends=True)


def cypress(b, x, y, z, h, i):
    # Stagger the crowns and shades without producing a random forest wall.
    m = b['foliage']
    n = 7 if not b.lod else 5
    r = h*(.141+.023*cos(2.4*i))
    col = lin(['#44563a','#3c553b','#405037','#526441','#4c5e38'][i%5])
    if not b.lod:
        b['flat'].cylinder((x,y,z-.15), .15, .24*h+.18, sides=4, cap_top=False, col=lin('#6c5539'))
    levels = [(.07,.61),(.27,1),(.59,.925),(.882,.547),(.993,.071)] if not b.lod else [(.08,.86),(.68,.8),(.97,.09)]
    start = len(m.v)
    for k, (f, radius) in enumerate(levels):
        t = .89+.7*f
        q = m.add_verts([(x+radius*r*cos(j*TAU/n+i+.085*k)*(1+.087*sin(3*j*i+k))+.16*f*sin(i),
                          y+radius*r*sin(j*TAU/n+i+.085*k)*(1+.09*cos(2*j+k*i)), z+f*h) for j in range(n)], col=tuple(a*t for a in col))
        if k:
            for j in range(n):
                a, c = q+j, q+(j+1)%n
                u, u1 = j/n, (j+1)/n
                v0, v1 = levels[k-1][0]*1.85, f*1.85
                m.face((a-n,c-n,c,a), [(u,v0),(u1,v0),(u1,v1),(u,v1)], smooth=True)
    m.face(list(range(start+n-1,start-1,-1)),[(0,0)]*n)
    m.face(list(range(q,q+n)),[(0,0)]*n)


def avenue(b):
    middle = END-ROAD/2
    # 12.80 m between the kerbs, with green joints between the stones.
    rect(b, 'slab', middle, SQUARE, -1.5, ROAD, 13.02, WALK+1.5, True, faces='xXyY')
    floor(b, 'path', middle, SQUARE, WALK, ROAD, 12.8, 46, 2.25)
    rect(b, 'ground', GATE-4.25, SQUARE, -2, 8.51, 26, WALK+2, solid=True)
    steps(b, 26, GATE-20.11, GATE-8.5, 28.77, 26.06, .37, WALK, axis='x', centre=SQUARE)
    for side in (-1,1):
        tower(b, GATE-1.79, SQUARE+side*19.26, 12.8, 12.56, entrance=True)
        figures(b, SQUARE+side*9.06, side)
        y = SQUARE+side*10.35
        colour(b, '#748048', middle, y, -.82, ROAD, 7.92, WALK+.8)
        rect(b, 'ground', middle, SQUARE+side*6.49, WALK-.014, ROAD, .216, .152)
        rect(b, 'ground', middle, SQUARE+side*14.24, WALK-.101, ROAD, .43, .26)
        rect(b, 'slab', middle, SQUARE+side*14.50, -1.2, ROAD, .28, WALK+1.26)
        if b.lod == 2:
            continue
        for k in range(6):
            pair = GATE+24.6+k*42.6
            for offset in (-1.65,1.65):
                lion(b, pair+offset, side)
            for sign in (-1,1):
                x = pair+sign*11.55
                colour(b, '#486035', x, SQUARE+side*8.21, WALK-.14, 16.01, 1.67, .79)
                if not b.lod:
                    # Small clumps of warm red and cream just above the hedge.
                    for i in range(14):
                        cx = x-7.25+i*1.10
                        cy = SQUARE+side*(8.15+.39*sin(i*2.67+.46*k))
                        m = b['flat']
                        m.cylinder((cx,cy,WALK+.61),.29,.192+.12*sin(i*8+sign),r_top=.15,
                                   sides=5,col=lin(['#aa3631','#943931','#d2a890','#8a4836','#912c2c'][i%5]))
            if b.meta:
                b.light((pair,SQUARE+side*6.76,WALK+.25), color='#e8c28f', size=.88, period=0, kind='lamp', intensity=.29)
        n = 79 if not b.lod else 52
        for i in range(n):
            x = GATE+6+(ROAD-15)*i/(n-1)
            cypress(b, x, SQUARE+side*(11.71+.31*sin(i*1.6)), WALK-.21, 8.73+1.17*sin(i*1.024+side), i+side)


def distant(b):
    """Beyond 8.5 km. Keep the avenue, rhythm of piers and ten roof silhouettes."""
    rect(b, 'portico', 0, 0, -3, 52, 72, PLINTH+3)
    rect(b, 'shade', 0, 0, PLINTH, HALF_W*2-.45, HALF_D*2-.45, PIER)
    for s in (-1,1):
        for x in np.linspace(-HALF_W+POST/2, HALF_W-POST/2, 10):
            rect(b, 'amber', x, s*(HALF_D-.25), PLINTH, POST, .5, PIER, faces='Y' if s>0 else 'y')
        for y in np.linspace(-HALF_D+POST/2, HALF_D-POST/2, 16):
            rect(b, 'amber', s*(HALF_W-.25), y, PLINTH, .5, POST, PIER, faces='X' if s>0 else 'x')
    rect(b, 'portico', 0, 0, LINTEL, 42, 61, 2.55, faces='xXyY')
    roof(b, 0, 0, LINTEL+2.55, 42, 61, 1.36, 8.22)
    rect(b, 'plaza', 0, SQUARE, -5.82, 85.4, 129, WALK+5.82)
    floor(b, 'courtyard', 0, SQUARE, WALK+.035, 65.2, 76.8, tint=(.82,.81,.76))
    b['slab'].quad((-22,-53.5,WALK), (22,-53.5,WALK), (21,-36,DECK), (-21,-36,DECK))
    def block(x,y,w,d,h):
        rect(b, 'portico', x,y,-4,w,d,h+4,faces='xXyY')
        rect(b, 'lead',x,y,h,w+.21,d+.21,.54)
    block(0,-187.23,84.33,12.55,WALK+7.1)
    for s in (-1, 1):
        rect(b, 'slab',s*32,-38.37,-4.3,22,27.26,DECK+3.6)
        x = 48.44*s
        for y in (FRONT+5.3,SQUARE+14.5,SQUARE-14.5,BACK-5.32):
            tower(b,x,y,12.63,10.66)
        for k in (-1,1):
            block(x,SQUARE+k*42.1,12.59,44.8,WALK+7.16)
        tower(b,GATE-1.79,SQUARE+s*19.26,12.8,12.56,entrance=True)
        colour(b,'#384533',END-ROAD/2,SQUARE+s*10.96,WALK-1,ROAD,7.69,5.6)
    rect(b,'plaza',END-ROAD/2,SQUARE,-1,ROAD+20,14,WALK+1)
    rect(b,'ground',50.16,SQUARE,-5,16.28,18.55,WALK+5.2)
    b['platinum'].cylinder((51.25,SQUARE,WALK),.24,32.3,sides=5)
    b['flag'].quad((51.25,SQUARE,35.6),(59.2,SQUARE+4.51,34.6),
                   (59.2,SQUARE+4.51,28.59),(51.25,SQUARE,29.6))
    return b

def gardens(b):
    """Raised formal lawns, a stone apron, topiary and the service walk."""
    # Keep the broad landings readable from cruise height. The foot of the
    # museum sits on a flat terrain pin. A skirt closes the hillside seam.
    rect(b, 'slab', 0, 41.4, -1.22, 113.2, 11.22, 1.80)
    rect(b, 'ground', 0, 41.41, .58, 113.24, 11.28, .09, ts=9)
    for s in (-1,1):
        x = 41.27*s
        rect(b, 'slab', x, 5.43, -1.12, 30.5, 60.88, 1.67)
        rect(b, 'ground', x, 5.43, .55, 30.63, 60.91, .12, ts=8)
        for y in (-8.93, 20.56):
            rect(b,'slab', s*41.30, y, .67, 22.84, 25.62, .18)
            floor(b, 'foliage', s*41.30, y, .88, 22.54, 25.31, 1.77, 2, tint=lin('#99a155'))
            for a in (-1, 1):
                rect(b,'foliage', s*41.30, y+a*11.5, .87, 20.1, .69, .56, ts=2.6, tint=lin('#65703d'))
            for i in range(3):
                for j in (-1,1):
                    nx = s*(41.3+7.8*j)
                    k = 2*i+j+int(y)+s
                    cypress(b, nx, y+(i-1)*7.66, .92, 5.2+.66*cos(k), k)
        # Warm narrow bands around the head of the terrace and the arcade roof.
        rect(b,'slab',s*34.17,-30,DECK+.155,15.72,9.77,.21)
        rect(b,'ground',s*34.15,-30,DECK+.37,15.85,9.91,.09)
        rect(b,'lead',s*34.15,-30,DECK+.46,14.8,8.93,.09)
        rect(b,'slab',s*48.44,-38.63,1.23,12.60,5.65,DECK-1.18, solid=True)
        rect(b,'lead',s*48.44,-38.63,DECK+.05,12.68,5.71,.21)
        if not b.lod:
            for y in (-17.5,-.85,12.,30.65):
                for j in (-1,1):
                    rect(b,'portico',s*(41.55+13.05*j), y, .67, .43,.43,.57)
                    rect(b,'rail',s*(41.55+13.05*j), y, 1.24, .37,.37,.11)
            for i in range(12):
                x = s*(1+i*4.37)
                b['slab'].cylinder((x,43.74,.67), .39, .76, sides=6, cap_top=False)
                b['rail'].cylinder((x,43.74,1.41), .35, .16, sides=6)
    rect(b, 'slab', 0, 47.06, -.70, 113.42, .66, 1.9)
    rect(b, 'portico', 0, 47.06, 1.19, 113.67, .79, .16)
