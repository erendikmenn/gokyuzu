"""Historic monuments for the city tiles: more kinds for kit.py, attached to mapped outlines in data/tr/city-overrides.json.

Dimensions come from the rows (with their source); proportions not measured anywhere follow photographs and are estimates.
Local axes as in kit.py: u along the bearing (front at +u where a building has a front), v to its right, y up.
"""
import math

import numpy as np

from shapely import Point, Polygon, box

import city_mesh as mesh
import figures
import rock  # noqa: F401  (its kind)
from kit import CONCRETE, LAYER, METAL, PLAIN, STONE, STONEWORK, WHITE, kind

LEAD, TILE, PLASTER, TURQUOISE = (.52, .56, .6), 'roof_tile', 'blank_stucco', (.12, .62, .6)
GOLD, MARBLE, TUFF = (.95, .76, .3), (1.25, 1.27, 1.3), (1.12, 1.08, 1.02)


def circle(u, v, r, n, phase=0.):
    return [(u + r*math.cos(phase + 2*math.pi*i/n), v + r*math.sin(phase + 2*math.pi*i/n)) for i in range(n)]


def dome(k, u, v, r, y, rise, color=LEAD, n=12, steps=3, style=METAL):
    a = [math.pi/2*i/steps for i in range(steps+1)]
    for p, q in zip(a, a[1:]):
        k.drum(u, v, r*math.cos(p), max(.04, r*math.cos(q)), y + rise*math.sin(p), y + rise*math.sin(q), color, n, style)


def half_dome(k, u, v, r, y, rise, face, color=LEAD, n=8, steps=3):
    """Quarter sphere leaning on a wall, looking towards the angle `face`."""
    ang = [face - math.pi/2 + math.pi*i/n for i in range(n+1)]
    lat = [math.pi/2*i/steps for i in range(steps+1)]
    at = lambda t, p: (u + r*math.cos(p)*math.cos(t), v + r*math.cos(p)*math.sin(t), y + rise*math.sin(p))
    for p, q in zip(lat, lat[1:]):
        for a, b in zip(ang, ang[1:]):
            k.face([at(b, p), at(a, p), at(a, q), at(b, q)] if q < math.pi/2 - .01 else [at(b, p), at(a, p), at(a, q)], color, METAL)


def minaret(k, u, v, r, h, color=(.97, .96, .93), balconies=2, cap=LEAD):
    n = 8 if k.near else 4
    top, foot = h*.86, h*.12
    k.box(u-r*1.35, v-r*1.35, u+r*1.35, v+r*1.35, 0, foot, color, STONEWORK if r > 1.7 else PLAIN)
    k.drum(u, v, r, r*.86, foot, top, color, n)
    for i in range(balconies if k.near else 1):
        y = h*(.79 - .17*i)
        k.drum(u, v, r*.95, r*1.6, y-1.6, y, color, n)
        k.drum(u, v, r*1.6, r*1.6, y, y+1.1, color, n, top=color)
    k.drum(u, v, r*.98, .05, top, h, cap, n, METAL)


# ----------------------------------------------------------------------------------------------------- Ottoman mosques
def grand_solids(r):
    a, w, y = r['hall']/2, r['wide']/2, r['h']
    R = r['r']
    out = [(y, box(-a, -w, a, w)), (r['top'] - R*.35, Point(0, 0).buffer(R*.8, 6)), (y + (r['top']-y)*.45, Point(0, 0).buffer(R*1.35, 6))]
    if r.get('court'):
        out.append((r.get('court_h', 9), box(-a-r['court'], -w, -a, w)))
    return out + [(h, Point(u, v).buffer(m+1, 4)) for u, v, m, h in r['minarets']]


@kind('grand', grand_solids)
def grand(k, r):
    """Domed mosque: prayer hall under one great dome (radius r, crown `top`), half domes, arcaded court, minarets."""
    a, w, y, R, top = r['hall']/2, r['wide']/2, r['h'], r['r'], r['top']
    c, lead = tuple(r.get('c', WHITE)), tuple(r.get('lead', LEAD))
    skin = r.get('skin', 'civic_stone')
    n = 16 if k.near else 10
    k.box(-a, -w, a, w, 0, y*.62, c, skin, lead, METAL)
    k.box(-a*.86, -w*.86, a*.86, w*.86, y*.62, y, c, skin, lead, METAL)
    spring = top - R*.92                              # where the dome sits on its drum
    lift = spring - y
    s = R*1.02
    k.loft(circle(0, 0, R*1.34, 8, math.pi/8), circle(0, 0, R*1.22, 8, math.pi/8), y, y + lift*.5, c, skin, lead, METAL)
    k.drum(0, 0, R*1.04, R*1.04, y + lift*.5, spring, c, n, skin)
    dome(k, 0, 0, R*1.02, spring, top-spring, lead, n, 5 if k.near else 3)
    k.drum(0, 0, .35, .05, top-.2, top+R*.16, GOLD, 4, METAL)
    halves = r.get('halves', 4)
    for i in range(halves):
        t = 2*math.pi*i/halves + (math.pi/4 if r.get('diagonal') else 0)
        half_dome(k, s*.98*math.cos(t), s*.98*math.sin(t), R*(.8 if halves == 4 else .5), y*.98, lift*.72, t, lead, 8 if k.near else 5, 3 if k.near else 2)
    if k.near:                                        # weight towers round the drum, small domes on the corners
        for i in range(8 if r.get('diagonal') else 4):
            t = math.pi/4*(i if r.get('diagonal') else 2*i+1) + (math.pi/8 if r.get('diagonal') else 0)
            u, v = R*1.24*math.cos(t), R*1.24*math.sin(t)
            k.drum(u, v, R*.09, R*.09, y, spring, c, 6)
            dome(k, u, v, R*.1, spring, R*.13, lead, 6, 2)
        for su in (-1, 1):
            for sv in (-1, 1):
                rr = min(a, w)*.17
                k.drum(su*a*.68, sv*w*.68, rr*1.05, rr*1.05, y, y+rr*.35, c, 8)
                dome(k, su*a*.68, sv*w*.68, rr, y+rr*.35, rr*.8, lead, 8, 2)
    C = r.get('court', 0)
    if C:
        q, H = r.get('gallery', 6.5), r.get('court_h', 9)
        u0, u1 = -a-C, -a
        for x in ((u0, -w, u1, -w+q), (u0, w-q, u1, w), (u0, -w+q, u0+q, w-q)):
            k.box(*x, 0, H, c, skin, lead, METAL)
        k.cap([(u0+q, -w+q), (u1, -w+q), (u1, w-q), (u0+q, w-q)], .3, (.95, .94, .9), PLAIN)
        if k.near:
            spots = [(u0+q/2, v) for v in np.linspace(-w+q/2, w-q/2, max(3, round(2*w/q)))]
            for u in np.linspace(u0+q*1.5, u1-q/2, max(2, round(C/q)-1)):
                spots += [(u, -w+q/2), (u, w-q/2)]
            for u, v in spots:
                dome(k, u, v, q*.42, H, q*.36, lead, 8, 2)
            k.drum((u0+u1)/2, 0, 2.6, 2.6, .3, 3.4, c, 8)
            k.drum((u0+u1)/2, 0, 3.2, .1, 3.4, 5.6, lead, 8, METAL)
    for u, v, m, h in r['minarets']:
        minaret(k, u, v, m, h, c if r.get('stone') else (.97, .96, .93), r.get('balconies', 3))


def many_domes_solids(r):
    a, b, h, (nu, nv) = r['len']/2, r['wide']/2, r['h'], r['domes']
    R = min(a/nu, b/nv)*.86
    return [(h, box(-a, -b, a, b))] + [(h + (1.5 if j == nv//2 else .8) + R*.82, Point(-a+2*a*(i+.5)/nu, -b+2*b*(j+.5)/nv).buffer(R*.6, 4))
                                       for i in range(nu) for j in range(nv)] \
        + [(y, Point(u, v).buffer(m+1, 4)) for u, v, m, y in r['minarets']]


@kind('many_domes', many_domes_solids)
def many_domes(k, r):
    """Early Ottoman great mosque: a hall under rows of equal domes (Bursa Ulu Cami: 5 × 4)."""
    a, b, h, c = r['len']/2, r['wide']/2, r['h'], tuple(r.get('c', WHITE))
    nu, nv = r['domes']
    k.box(-a, -b, a, b, 0, h, c, 'civic_stone', LEAD, METAL)
    R = min(a/nu, b/nv)*.86
    for i in range(nu):
        for j in range(nv):
            u, v = -a + 2*a*(i+.5)/nu, -b + 2*b*(j+.5)/nv
            up = 1.5 if j == nv//2 else .8
            if k.near:
                k.drum(u, v, R*1.03, R*1.03, h, h+up, c, 8)
            dome(k, u, v, R, h+up, R*.82, LEAD, 10 if k.near else 6, 3 if k.near else 2)
    for u, v, m, y in r['minarets']:
        minaret(k, u, v, m, y, c, 1)


@kind('tomb', lambda r: [(r['h']*.62, Point(0, 0).buffer(r['r'], 6)), (r['h']*.85, Point(0, 0).buffer(r['r']*.5, 4)), (r['h']*.97, Point(0, 0).buffer(r['r']*.2, 4))])
def tomb(k, r):
    """Seljuk tomb tower: polygonal or fluted body under a cone or pyramid; `r['wall']` = share of the body."""
    n, R, h = r.get('n', 8), r['r'], r['h']
    y, c, roof = h*r.get('wall', .55), tuple(r.get('c', STONE)), tuple(r.get('roof', STONE))
    skin = r.get('skin', STONEWORK)
    if r.get('flutes') and k.near:
        m = n*2
        star = lambda s: [(R*s*(1.0 if i % 2 else .88)*math.cos(math.pi*2*i/m), R*s*(1.0 if i % 2 else .88)*math.sin(math.pi*2*i/m)) for i in range(m)]
        k.loft(star(1), star(1), 0 if not r.get('base') else r['base'], y, c, skin)
        k.loft(star(1.05), [(p[0]*.01, p[1]*.01) for p in star(1)], y, h, roof, r.get('cover', PLAIN))
    else:
        k.drum(0, 0, R, R, 0 if not r.get('base') else r['base'], y, c, n, skin)
        k.drum(0, 0, R*1.07, .06, y, h, roof, n, r.get('cover', STONEWORK))
    if r.get('base'):
        s = R*1.15
        k.box(-s, -s, s, s, 0, r['base'], c, skin, LEAD)


@kind('fluted', lambda r: [(r['h'], Point(0, 0).buffer(r['r']+1, 4))])
def fluted(k, r):
    """Yivli Minare: square stone foot, eight half-round flutes of brick, balcony and cone."""
    h, R, c = r['h'], r['r'], tuple(r.get('c', (1.05, .62, .44)))
    k.box(-R*1.02, -R*1.02, R*1.02, R*1.02, 0, h*.17, STONE, STONEWORK)
    y = h*.78
    if k.near:
        m = 32
        ring = [(R*(.78+.2*abs(math.sin(math.pi*8*i/m)))*math.cos(2*math.pi*i/m), R*(.78+.2*abs(math.sin(math.pi*8*i/m)))*math.sin(2*math.pi*i/m)) for i in range(m)]
        k.loft(ring, ring, h*.17, y, c, PLAIN)
    else:
        k.drum(0, 0, R*.92, R*.92, h*.17, y, c, 8)
    k.drum(0, 0, R*1.15, R*1.15, y, y+1.2, STONE, 12 if k.near else 6, PLAIN, STONE)
    k.drum(0, 0, R*.5, R*.5, y+1.2, h*.92, c, 8)
    k.drum(0, 0, R*.58, .05, h*.92, h, LEAD, 8, METAL)


# ------------------------------------------------------------------------------------------------------------ churches
@kind('church', lambda r: [(r['eaves']+r.get('pitch', 2.5)*.5, box(-r['len']/2, -r['arm']/2, r['len']/2, r['arm']/2)),
                           (r['eaves']+r.get('pitch', 2.5)*.5, box(-r['arm']/2, -r['wide']/2, r['arm']/2, r['wide']/2)),
                           (r['h']-(r['h']-r['drum_top'])*.4, Point(0, 0).buffer(r['r']*.8, 4))])
def church(k, r):
    """Armenian cross church: arms under gables, tall drum, pyramid roof. h = tip of the roof."""
    c, roof, e = tuple(r.get('c', TUFF)), tuple(r.get('roof', TUFF)), r['eaves']
    low = r.get('corners')
    if low:                                           # rooms between the arms
        k.box(-r['len']/2*.98, -r['wide']/2*.98, r['len']/2*.98, r['wide']/2*.98, 0, low, c, STONEWORK, roof, STONEWORK)
    gable(k, -r['len']/2, -r['arm']/2, r['len']/2, r['arm']/2, e, r.get('pitch', 2.5), c, roof, STONEWORK, STONEWORK)
    gable(k, -r['arm']/2, -r['wide']/2, r['arm']/2, r['wide']/2, e, r.get('pitch', 2.5), c, roof, STONEWORK, STONEWORK, across=True)
    if r['h'] > e+3:
        n = r.get('n', 16) if k.near else 8
        k.drum(0, 0, r['r'], r['r'], e, r['drum_top'], c, n, STONEWORK, top=(.3, .28, .26))
        if not r.get('open'):
            k.drum(0, 0, r['r']*1.1, .05, r['drum_top'], r['h'], roof, n, STONEWORK)


def gable(k, u0, v0, u1, v1, eaves, pitch, c, roof, skin, cover, across=False):
    """Walls and a pitched roof; the ridge runs along u, or along v when `across`."""
    ring = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    k.loft(ring, ring, 0, eaves, c, skin)
    o, y = .5, eaves + pitch
    at = (lambda u, v, h: (u, v, h)) if not across else (lambda u, v, h: (v, u, h))
    if across:
        u0, v0, u1, v1 = v0, u0, v1, u1
    m = (v0+v1)/2
    for v, s in ((v0-o, -1), (v1+o, 1)):
        k.facing([at(u0-o*.4, v, eaves), at(u1+o*.4, v, eaves), at(u1+o*.4, m, y), at(u0-o*.4, m, y)], at(0, s, 2.), roof, cover)
    for u, s in ((u0, -1), (u1, 1)):
        k.facing([at(u, v0, eaves), at(u, v1, eaves), at(u, m, y)], at(s, 0, 0), c, skin)


@kind('hall', lambda r: [(r['h']+r.get('pitch', 2.5)*.5, box(-r['len']/2, -r['wide']/2, r['len']/2, r['wide']/2))])
def hall(k, r):
    """Plain building with a pitched roof (`across`: ridge along v); battered foot for walls on a cliff."""
    a, b = r['len']/2, r['wide']/2
    gable(k, -a, -b, a, b, r['h'], r.get('pitch', 2.5), tuple(r.get('c', WHITE)), tuple(r.get('roof', WHITE)), r.get('skin', PLASTER),
          r.get('cover', TILE), r.get('across', False))


@kind('gothic', lambda r: [(r['h'], box(-r['len']/2, -r['nave']/2, r['len']/2, r['nave']/2)),
                           (r['aisle'], box(-r['len']/2, -r['wide']/2, r['len']/2, r['wide']/2)),
                           (r['towers'], box(-r['len']/2, -r['wide']/2, -r['len']/2+r['square'], r['wide']/2))]
      + [(h, Point(u, v).buffer(m+1, 4)) for u, v, m, h in r['minarets']])
def gothic(k, r):
    """French cathedral of Cyprus: flat terrace roofs, flying buttresses, polygonal apse (+u), two unfinished west towers."""
    a, n, w, h, s, c = r['len']/2, r['nave']/2, r['wide']/2, r['h'], r['square'], tuple(r.get('c', STONE))
    apse = [(a-n, -n)] + [(a-n+n*math.cos(t), n*math.sin(t)) for t in np.linspace(-math.pi/2, math.pi/2, 7)][1:-1] + [(a-n, n)]
    k.loft([(-a, -n)]+apse+[(-a, n)], [(-a, -n)]+apse+[(-a, n)], 0, h, c, STONEWORK, STONE, CONCRETE)
    for sv in (-1, 1):
        k.box(-a, min(sv*n, sv*w), a-n*1.1, max(sv*n, sv*w), 0, r['aisle'], c, STONEWORK, STONE, CONCRETE)
        k.box(-a-.6, min(sv*(w-s), sv*(w+.6)), -a+s, max(sv*(w-s), sv*(w+.6)), 0, r['towers'], c, STONEWORK, STONE, CONCRETE)
        bays = r.get('bays', 6)
        for i in range(1, bays+1):
            u = -a+s + (2*a-s-n*1.3)*i/(bays+.4)
            k.box(u-.7, min(sv*w, sv*(w+2.2)), u+.7, max(sv*w, sv*(w+2.2)), 0, r['aisle']+3.4, c, STONEWORK)
            if k.near:
                k.beam((u, sv*(w+.8), r['aisle']+2.4), (u, sv*n, h-2.6), 1., c, STONEWORK)
                k.face([(u+2.6, sv*(w+.05), r['aisle']*.3), (u+4.6, sv*(w+.05), r['aisle']*.3), (u+4.6, sv*(w+.05), r['aisle']*.86), (u+2.6, sv*(w+.05), r['aisle']*.86)][::1 if sv > 0 else -1],
                       (.2, .22, .26), PLAIN)
                k.face([(u+2.4, sv*(n+.05), r['aisle']+1.2), (u+4.8, sv*(n+.05), r['aisle']+1.2), (u+4.8, sv*(n+.05), h-1.6), (u+2.4, sv*(n+.05), h-1.6)][::1 if sv > 0 else -1],
                       (.2, .22, .26), PLAIN)
    if k.near:                                        # west front: three gabled porches, great window
        for v, half, y in ((0, n*.72, h*.5), (-(n+w)/2, (w-n)*.42, h*.42), ((n+w)/2, (w-n)*.42, h*.42)):
            k.face([(-a-.7, v-half, 0), (-a-.7, v+half, 0), (-a-.7, v+half*.8, y*.62), (-a-.7, v-half*.8, y*.62)][::-1], (.3, .27, .24), PLAIN)
            k.face([(-a-.75, v-half*1.1, y*.62), (-a-.75, v+half*1.1, y*.62), (-a-.75, v, y)][::-1], c, STONEWORK)
        k.face([(-a-.1, -n*.5, h*.52), (-a-.1, n*.5, h*.52), (-a-.1, n*.34, h*.9), (-a-.1, -n*.34, h*.9)][::-1], (.2, .22, .28), PLAIN)
    for u, v, m, y in r['minarets']:
        k.drum(u, v, m, m*.85, r['towers'], y*.88, (.95, .93, .88), 8 if k.near else 4)
        k.drum(u, v, m*1.6, m*1.6, y*.74, y*.74+1.1, (.95, .93, .88), 8 if k.near else 4, top=WHITE)
        k.drum(u, v, m, .05, y*.88, y, LEAD, 8 if k.near else 4, METAL)


# ----------------------------------------------------------------------------------------------------------- antiquity
def theatre_profile(r):
    """(radius, height) along the seats, from the edge of the orchestra to the top row."""
    R, q, h = r['r'], r['orchestra'], r['h']
    tiers = r.get('tiers', 2)
    out = [(q, r.get('podium', 1.2))]
    for i in range(tiers):
        a, b = i/tiers, (i+1)/tiers
        y0 = out[-1][1] + (1.6 if i else 0)
        if i:
            out.append((q + (R*.96-q)*a + 1.6, out[-1][1]))
        out += [(q + (R*.96-q)*a + (1.6 if i else 0), y0), (q + (R*.96-q)*b, r.get('podium', 1.2) + (h-r.get('podium', 1.2))*b)]
    return out


@kind('theatre', lambda r: [(r['h']*.55, sector(r, 1.).difference(sector(r, .55))), (r['h']*.9, sector(r, 1.).difference(sector(r, .8)))]
      + ([(r['stage'][2], box(-r['stage'][1]-r['gap'], -r['stage'][0]/2, -r['gap'], r['stage'][0]/2))] if r.get('stage') else []))
def theatre(k, r):
    """Roman theatre, seats rising towards +u, stage building [length, depth, height] at `gap` behind the centre.
    `lift` = [[terrain above the anchor per ring] per ray] from structures.drape keeps the seats out of the hillside."""
    prof, span = theatre_profile(r), math.radians(r.get('span', 200))
    n = 28 if k.near else 12
    c = tuple(r.get('c', MARBLE))
    lift = r.get('lift')
    def at(i, m):
        t = -span/2 + span*i/n
        rad, y = prof[m]
        if lift:                                      # rows: rays × profile points, interpolated along the rays
            s = i/n*(len(lift)-1)
            a = min(int(s), len(lift)-2)
            y = max(y, lift[a][m]*(1-s+a) + lift[a+1][m]*(s-a))
        return rad*math.cos(t), rad*math.sin(t), y
    flat = lambda p, y: (p[0], p[1], y)
    for i in range(n):
        t = -span/2 + span*(i+.5)/n
        away, back = (math.cos(t), math.sin(t), 0), (-math.cos(t), -math.sin(t), .5)
        tint = tuple(x*(1. if i % 4 else .86) for x in c)          # stairways between the wedges
        for m in range(len(prof)-1):
            k.facing([at(i, m), at(i+1, m), at(i+1, m+1), at(i, m+1)], back, tint, STONEWORK)
        k.facing([flat(at(i, 0), .1), flat(at(i+1, 0), .1), at(i+1, 0), at(i, 0)], back, c, STONEWORK)
        a, b = at(i, len(prof)-1), at(i+1, len(prof)-1)            # rim and outer wall
        out = lambda p, y: (p[0]/prof[-1][0]*r['r'], p[1]/prof[-1][0]*r['r'], y)
        k.facing([a, b, out(b, b[2]), out(a, a[2])], (0, 0, 1), c, STONEWORK)
        k.facing([out(a, 0), out(b, 0), out(b, b[2]), out(a, a[2])], away, c, STONEWORK)
    for i, s in ((0, -1), (n, 1)):                                  # flank walls of the two wings
        t = -span/2 + span*i/n
        ring = [at(i, m) for m in range(len(prof))]
        for p, q in zip(ring, ring[1:]):
            if math.dist(p[:2], q[:2]) > .1:
                k.facing([flat(p, 0), flat(q, 0), q, p], (-s*math.sin(t), s*math.cos(t), 0), c, STONEWORK)
    k.cap(circle(0, 0, r['orchestra'], 16), .3, (1.1, 1.08, 1.02), STONEWORK)
    if r.get('stage'):
        L, D, H = r['stage']
        g = r['gap']
        k.box(-g-D, -L/2, -g, L/2, 0, H, c, STONEWORK, STONE, CONCRETE)
        if k.near:
            for i in range(3):                        # rows of openings on both long sides
                for j in range(int(L//7)):
                    v, y = -L/2 + 3.5 + j*7, H*(.16 + .28*i)
                    for u, s in ((-g+.06, 1), (-g-D-.06, -1)):
                        k.face([(u, v-1, y), (u, v+1, y), (u, v+1, y+H*.13), (u, v-1, y+H*.13)][::s], (.2, .18, .16), PLAIN)


def sector(r, s):
    t = np.linspace(-math.radians(r.get('span', 200))/2, math.radians(r.get('span', 200))/2, 17)
    return Polygon([(0, 0)] + [(r['r']*s*math.cos(a), r['r']*s*math.sin(a)) for a in t]).buffer(0)


@kind('columns', lambda r: [(r['h'], box(-r['len']/2, -r['wide']/2, r['len']/2, r['wide']/2))])
def columns(k, r):
    """Temple or colonnade: steps, columns round the edge (`only`: how many still stand), entablature, gable."""
    a, b, h, c = r['len']/2, r['wide']/2, r['h'], tuple(r.get('c', MARBLE))
    base = r.get('base', 1.5)
    for i in range(3 if k.near else 1):
        k.box(-a-1.5+i*.5, -b-1.5+i*.5, a+1.5-i*.5, b+1.5-i*.5, base*i/3, base*(i+1)/3 if k.near else base, c, STONEWORK, c, PLAIN)
    nu, nv = r['n']
    spots = [(-a + 2*a*i/(nu-1), s*b) for i in range(nu) for s in (-1, 1)] + [(s*a, -b + 2*b*j/(nv-1)) for j in range(1, nv-1) for s in (-1, 1)]
    spots.sort(key=lambda p: (-p[0], p[1]))
    standing = spots[:r['only']] if 'only' in r else spots
    top = h - r.get('gable', 0) - 1.8
    rad = r.get('r', .8)
    for u, v in standing:
        k.drum(u, v, rad, rad*.86, base, top, c, 8 if k.near else 4)
        if k.near:
            k.box(u-rad*1.25, v-rad*1.25, u+rad*1.25, v+rad*1.25, top-.9, top, c)
    us, vs = [p[0] for p in standing], [p[1] for p in standing]
    u0, u1, v0, v1 = min(us)-rad, max(us)+rad, min(vs)-rad, max(vs)+rad
    k.box(u0, v0, u1, v1, top, top+1.8, c, STONEWORK, c, PLAIN, bottom=True)
    if r.get('gable'):
        m = (v0+v1)/2
        f = [(u1, v0, top+1.8), (u1, v1, top+1.8), (u1, m, h)]
        g = [(u0, *p[1:]) for p in f]
        k.face(f, c, STONEWORK)
        k.face(g[::-1], c, STONEWORK)
        k.face([g[0], f[0], f[2], g[2]][::-1], c, STONEWORK)
        k.face([f[1], g[1], g[2], f[2]][::-1], c, STONEWORK)


@kind('front', lambda r: [(r['h'], box(-r['deep'], -r['wide']/2, 0, r['wide']/2))])
def front(k, r):
    """Two-storey columned façade (Library of Celsus): wall behind pairs of columns, looks towards +u."""
    w, h, d, c = r['wide']/2, r['h'], r['deep'], tuple(r.get('c', MARBLE))
    for i in range(3):
        k.box(-d*.2, -w-1, 4.2-i*.8, w+1, i*.7, (i+1)*.7, c, STONEWORK, c, PLAIN)
    k.box(-1.6, -w, 0, w, 2.1, h*.93, c, STONEWORK, c, PLAIN)
    for y0, y1, shift, r0 in ((2.1, h*.52, 0, .55), (h*.58, h*.9, 1, .45)):
        pairs = 4 if not shift else 3
        for i in range(pairs):
            v = -w + 2*w*(i+.5)/pairs
            for s in (-1.4, 1.4):
                k.drum(2., v+s, r0, r0*.86, y0, y1, c, 8 if k.near else 4)
            k.box(-.1, v-2.2, 2.8, v+2.2, y1, y1+h*.06, c, PLAIN, c, PLAIN, bottom=True)
        if k.near:
            for i in range(3):
                v = -w + 2*w*(i+1)/4
                k.face([(.05, v-1.1, y0+.6), (.05, v+1.1, y0+.6), (.05, v+1.1, y1-1.6), (.05, v-1.1, y1-1.6)], (.16, .16, .18), PLAIN)
    for sv in (-1, 1):
        k.box(-d, min(sv*w, sv*(w-1.2)), -1.6, max(sv*w, sv*(w-1.2)), 0, h*.45, c, STONEWORK)
    k.box(-d, -w, -d+1.2, w, 0, h*.45, c, STONEWORK)


@kind('colossi', lambda r: [(r['h'], box(-2, -r['gap']*r['n']/2, 3, r['gap']*r['n']/2))])
def colossi(k, r):
    """Row of seated gods (Nemrut): bodies of stone blocks, hands on the knees, no heads: those lie upright on the terrace in front (+u);
    a lion and an eagle at each end."""
    n, h, c, head = r['n'], r['h'], tuple(r.get('c', (1., .96, .88))), tuple(r.get('face', (.72, .67, .58)))
    down = lambda y: y - (1.8 if k.near else 0)      # (structures.SUNK is for the far levels)
    for i in range(n):
        v, f = (i-(n-1)/2)*r['gap'], 1 - .05*abs(i-(n-1)/2)
        H = h*f
        k.box(-2.4, v-2.6, .4, v+2.6, 0, H*.44, c, STONEWORK, c, STONEWORK)                     # throne
        k.box(-2.4, v-2.3, -1.5, v+2.3, H*.44, H*.8, c, STONEWORK, c, STONEWORK)                # its back
        for t in (-1.15, 1.15):
            k.box(.4, v+t-.85, 3., v+t+.85, H*.2, H*.44, c, STONEWORK, c, STONEWORK, bottom=True)      # thigh and knee
            k.box(1.8, v+t-.7, 3.1, v+t+.7, 0, H*.2, c, STONEWORK)                              # shin
            k.box(-.7, v+t*1.75-.45, 2.2, v+t*1.75+.45, H*.44, H*.55, c, STONEWORK, c, STONEWORK)      # forearm on the knee
        k.loft([(-1.6, v-1.5), (.5, v-1.5), (.5, v+1.5), (-1.6, v+1.5)], [(-1.6, v-2.35), (.3, v-2.35), (.3, v+2.35), (-1.6, v+2.35)], H*.44, H*.86, c, STONEWORK)
        k.loft([(-1.6, v-2.35), (.3, v-2.35), (.3, v+2.35), (-1.6, v+2.35)], [(-1.2, v-.8), (0, v-.8), (0, v+.8), (-1.2, v+.8)], H*.86, H, c, STONEWORK, c, STONEWORK)
        y = down(r['heads'][i]) if 'heads' in r else 0         # ground under the head, from structures.seated
        k.drum(9., v, .8, 1.1, y-3 if 'heads' in r else 0, y+.9, head, 8, PLAIN)
        k.drum(9., v, 1.1, 1.0, y+.9, y+1.9, head, 8, PLAIN)
        k.drum(9., v, 1.0, .2 if i % 2 else .75, y+1.9, y+3.1, head, 8, PLAIN, top=head)         # pointed tiara or crown
        if k.near:
            k.box(9.9, v-.16, 10.35, v+.16, y+.9, y+1.6, head, PLAIN, head, PLAIN, bottom=True)  # nose
    for s in (-1, 1):
        v = s*((n-1)/2*r['gap'] + 5.2)
        k.box(-1.6, v-.9, .2, v+.9, 0, 2.2, c, STONEWORK, c, STONEWORK)                          # eagle: body, breast, head
        k.loft([(-1.4, v-.95), (0, v-.95), (0, v+.95), (-1.4, v+.95)], [(-1., v-.45), (-.1, v-.45), (-.1, v+.45), (-1., v+.45)], 2.2, 3.4, c, STONEWORK, c, STONEWORK)
        v += s*2.8
        k.box(-1.6, v-.8, 0, v+.8, 0, 1.9, c, STONEWORK, c, STONEWORK)                           # lion: haunch, chest, head
        k.box(-.2, v-.7, 1., v+.7, 0, 2.3, c, STONEWORK, c, STONEWORK)
        k.box(.1, v-.75, 1.4, v+.75, 2.3, 3.4, c, STONEWORK, c, STONEWORK, bottom=True)


def slope_of(r, d):
    """Height of the cone over its anchor, `d` metres from its axis: a rounded tip, then the angle of repose of loose stones."""
    return r['h'] - r['lean']*(math.hypot(d, r['tip'])-r['tip'])


@kind('mound', lambda r: [(slope_of(r, r['r']*(s-.1)), Point(0, 0).buffer(r['r']*s, 6)) for s in (1, .8, .6, .4, .2)])
def mound(k, r):
    """Heap of gravel on a summit (Nemrut): a cone of its own shape that goes into the ground all round. `rays` (structures.heap): per
    direction the radius and the height where it meets the ground, and the height of the hidden foot 6 m further out. The near level
    drops what lies below the anchor's ground (city.js), so there the cone hangs on `seat`, a place further down the slope."""
    rays = r['rays'] if k.near else r['rays'][::2]
    n, steps, up = len(rays), (.05, .12, .2, .3, .4, .5, .6, .7, .8, .9, 1.) if k.near else (.12, .35, .7, 1.), r['seat'][2] if k.near else 0.
    b, P, N, C, rnd = k.builder, [], [], [], np.random.default_rng(7)
    for i, (foot, y, deep) in enumerate(rays):
        t = 2*math.pi*i/n
        a, e = math.cos(t), math.sin(t)
        bend = (r['h']-y)/(r['h']-slope_of(r, foot))                   # (this side is as steep as it takes to reach the ground)
        for d, h in [(foot*q, r['h']-(r['h']-slope_of(r, foot*q))*bend) for q in steps] + [(foot+6, deep)]:
            x, _, z = k.w(d*a, d*e, 0)
            g = r['lean']*bend*d/math.hypot(d, r['tip'])
            o, q = k.w(0, 0, 0), k.w(a*g, e*g, 1)
            m = math.hypot(g, 1)
            P.append((x, h+up, z)), N.append(tuple((q[c]-o[c])/m for c in range(3))), C.append(rnd.uniform(.88, 1.))
    x, _, z = k.w(0, 0, 0)
    P.append((x, r['h']+up, z)), N.append((0., 1., 0.)), C.append(1.)
    w, top, I = len(steps)+1, len(P)-1, []
    for i in range(n):
        p, q = i*w, (i+1) % n*w
        I += [top, p, q]
        for c in range(w-1):
            I += [p+c, p+c+1, q+c+1, p+c, q+c+1, q+c]
    a, c, e = (P[v] for v in I[:3])
    if mesh.face_normal(a, c, e)[1] < 0:
        I = [v for f in range(0, len(I), 3) for v in (I[f], I[f+2], I[f+1])]
    seat = b.L(*r['seat'][:2]) if k.near else k.anchor
    # (pale stones: the atlas's gravel is a dark flat roof with a drain; one plain field of the panel, mottled by the vertices' colours)
    b.buf.poly(P, [(.1, .06)]*len(P), I, LAYER[PLAIN], (1., 1., 1.), seat, k.seed, (0., 1., 0.))
    b.buf.N[-len(N):] = N
    b.buf.C[-len(C):] = [tuple(t*q for t in r['c']) for q in C]


@kind('hut', lambda r: [(r['h'], box(-r['len']/2, -r['w']/2, r['len']/2, r['w']/2))])
def hut(k, r):
    """Low guard or tool shed: plain stone walls, a door, a flat roof with a small eave."""
    a, c, h = r['len']/2, r['w']/2, r['h']
    k.box(-a, -c, a, c, 0, h-.2, tuple(r.get('c', (.86, .82, .74))), STONEWORK)
    k.box(-a-.25, -c-.25, a+.25, c+.25, h-.2, h, tuple(r.get('roof', (.8, .79, .76))), PLAIN, tuple(r.get('roof', (.8, .79, .76))), CONCRETE, bottom=True)
    if k.near:
        k.face([(a+.03, -.5, .06), (a+.03, .5, .06), (a+.03, .5, 2.05), (a+.03, -.5, 2.05)], (.3, .27, .24), PLAIN)


# ------------------------------------------------------------------------------------------------- castles, memorials
@kind('turret', lambda r: [(r['h'], box(-r['r'], -r['r'], r['r'], r['r']) if r.get('square') else Point(0, 0).buffer(r['r'], 6))])
def turret(k, r):
    """Castle tower with battlements, square or round; optional cone roof and flag."""
    R, h, c = r['r'], r['h'], tuple(r.get('c', STONE))
    n = 4 if r.get('square') else (14 if k.near else 8)
    rr, ph = (R*math.sqrt(2), math.pi/4) if r.get('square') else (R, 0.)
    k.drum(0, 0, rr*1.05, rr, 0, h-1.2, c, n, STONEWORK, phase=ph)
    k.drum(0, 0, rr*1.06, rr*1.06, h-1.2, h, c, n, STONEWORK, top=(.66, .62, .54), phase=ph, top_style=CONCRETE)
    if r.get('cone'):
        k.drum(0, 0, rr*1.12, .05, h, h+r['cone'], tuple(r.get('roof', LEAD)), n, r.get('cover', METAL), phase=ph)
    elif k.near:
        ring = circle(0, 0, rr*1.05, n, ph)
        m = max(1, round(math.dist(ring[0], ring[1])/2.8))
        for i in range(n):
            a, b = ring[i], ring[(i+1) % n]
            for j in range(m):
                p, q = [(a[0]+(b[0]-a[0])*s, a[1]+(b[1]-a[1])*s) for s in ((j+.2)/m, (j+.75)/m)]
                for A, B in ((p, q), (q, p)):
                    k.face([(*A, h), (*B, h), (*B, h+1.4), (*A, h+1.4)], c, STONEWORK)


@kind('abide', lambda r: [(r['h'], box(-r['s']/2, -r['s']/2, r['s']/2, r['s']/2))])
def abide(k, r):
    """Çanakkale Martyrs' Memorial: four battered piers of grey stone on a terrace, a concrete slab with a raised rim, the flag as a
    mosaic on its underside. Photographs: Wikimedia Commons, category Çanakkale Martyrs' Memorial (looked at, not used)."""
    s, h, p, t = r['s']/2, r['h'], r['pier'], r['slab']
    c, slab = tuple(r.get('c', (1.06, 1.04, 1.02))), (.8, .82, .82)
    base, wide = 1.6, s*2.2
    k.box(-wide, -wide, wide, wide, 0, base, c, STONEWORK, (.98, .95, .9), PLAIN)
    if k.near:
        for i in range(1, 4):                       # steps up to the terrace on the side of the square
            k.box(wide+.9*(i-1), -s, wide+.9*i, s, 0, base-.4*i, (.96, .94, .9), PLAIN, (.98, .95, .9), PLAIN)
        for u0, v0, u1, v1 in ((-wide, wide-.5, wide, wide), (-wide, -wide, wide, -wide+.5), (-wide, -wide+.5, -wide+.5, wide-.5), (wide-.5, -wide+.5, wide, -s), (wide-.5, s, wide, wide-.5)):
            k.box(u0, v0, u1, v1, base, base+.8, c, STONEWORK, (.98, .95, .9), PLAIN)
    for su in (-1, 1):
        for sv in (-1, 1):
            foot = [(su*s, sv*s), (su*(s-p), sv*s), (su*(s-p), sv*(s-p)), (su*s, sv*(s-p))]
            head = [(su*s*.94, sv*s*.94), (su*(s-p), sv*s*.94), (su*(s-p), sv*(s-p)), (su*s*.94, sv*(s-p))]
            k.loft(foot, head, base, h-t, c, STONEWORK)
            if k.near:                              # the reliefs at the feet
                m = s-p/2
                k.box(su*m-2.6, sv*(s+.02)-.12, su*m+2.6, sv*(s+.02)+.12, base+1.2, base+4.6, (.99, .97, .92), PLAIN)
                k.box(su*(s+.02)-.12, sv*m-2.6, su*(s+.02)+.12, sv*m+2.6, base+1.2, base+4.6, (.99, .97, .92), PLAIN)
    q = s*.96
    k.box(-q, -q, q, q, h-t, h-(.9 if k.near else 0), slab, PLAIN, (.78, .79, .79), PLAIN, bottom=True)
    if k.near:                                      # the rim round the roof
        w = q-1.3
        for u0, v0, u1, v1 in ((-q, -q, q, -w), (-q, w, q, q), (-q, -w, -w, w), (w, -w, q, w)):
            k.box(u0, v0, u1, v1, h-.9, h, slab, PLAIN, (.86, .87, .87), PLAIN)
    m = s-p
    k.cap([(-m, -m), (m, -m), (m, m), (-m, m)], h-t-.1, (.86, .06, .08), PLAIN, down=True)
    if k.near:                                        # crescent and star, seen from below
        moon = [(-m*.25+m*.5*math.cos(a), m*.5*math.sin(a)) for a in np.linspace(.6, 2*math.pi-.6, 13)]
        inner = [(-m*.12+m*.4*math.cos(a), m*.4*math.sin(a)) for a in np.linspace(.8, 2*math.pi-.8, 13)]
        for a, b, d, e in zip(moon, moon[1:], inner[1:], inner):
            k.cap([a, b, d, e], h-t-.16, WHITE, PLAIN, down=True)
        star = [(m*.42+m*(.24 if i % 2 == 0 else .1)*math.cos(math.pi+math.pi*i/5), m*(.24 if i % 2 == 0 else .1)*math.sin(math.pi+math.pi*i/5)) for i in range(10)]
        for i in range(10):
            k.cap([(m*.42, 0), star[i], star[(i+1) % 10]], h-t-.16, WHITE, PLAIN, down=True)


# --------------------------------------------------------------------------------------------------- Conkbayırı, Zafertepe
LIME, BRONZE = (1.2, 1.24, 1.28), (.2, .19, .17)


@kind('tablet', lambda r: [(r['h'], box(-r['w']/2, -r['sag']-r['t'], r['w']/2, 0))])
def tablet(k, r):
    """One of the five curved tablets of the Mehmetçik memorial on Conkbayırı: the written side is hollow and looks to +v."""
    w, h, t, sag, n = r['w'], r['h'], r['t'], r['sag'], 6 if k.near else 2
    foot, cut = h*.18, w*.17

    def outline(half):
        us = [half*(2*i/n-1) for i in range(n+1)]
        back = lambda u: -sag*(1-(2*u/w)**2)
        return [(u, back(u)) for u in us] + [(u, back(u)-t) for u in us[::-1]]
    k.loft(outline(w/2-cut), outline(w/2), 0, foot, LIME, STONEWORK)
    ring = outline(w/2)
    k.loft(ring, ring, foot, h, LIME, STONEWORK)
    for i in range(n):                              # (the outline is hollow: its top in slices)
        k.cap([ring[i], ring[i+1], ring[2*n-i], ring[2*n+1-i]], h, (1.05, 1.03, .97), PLAIN)
    if k.near:                                      # the field with the inscription
        us = [w*.44*(2*i/n-1) for i in range(n+1)]
        for a, b in zip(us, us[1:]):
            va, vb = (-sag*(1-(2*u/w)**2)+.06 for u in (a, b))
            k.facing([(a, va, h*.27), (b, vb, h*.27), (b, vb, h*.93), (a, va, h*.93)], (0, 1, 0), (.93, .89, .8), PLAIN)


@kind('cross-pylon', lambda r: [(r['h'], box(-r['s']/2, -r['s']/2, r['s']/2, r['s']/2))])
def cross_pylon(k, r):
    """New Zealand memorial on Chunuk Bair: a Greek cross in plan that gets narrower towards the top."""
    s, h = r['s']/2, r['h']
    plus = lambda a, b: [(a, -b), (a, b), (b, b), (b, a), (-b, a), (-b, b), (-a, b), (-a, -b), (-b, -b), (-b, -a), (b, -a), (b, -b)]
    k.box(-s, -s, s, s, 0, .5, LIME, STONEWORK, (1, .97, .9), PLAIN)
    k.loft(plus(s*.8, s*.46), plus(s*.76, s*.43), .5, 2.4, LIME, STONEWORK)
    k.loft(plus(s*.72, s*.4), plus(s*.46, s*.25), 2.4, h-.6, LIME, STONEWORK)
    k.loft(plus(s*.46, s*.25), plus(s*.36, s*.18), h-.6, h, LIME, STONEWORK, (1.02, 1, .93), PLAIN)


@kind('statue', lambda r: [(r['h'], box(-r['s']/2, -r['s']/2, r['s']/2, r['s']/2))]+([(.6, box(-r['terrace'][0]/2, -r['terrace'][1]/2, r['terrace'][0]/2, r['terrace'][1]/2))] if r.get('terrace') else []))
def statue(k, r):
    """A bronze figure (figures.py: its pose) on a battered stone base with an inscription; it looks along +u. `cap`: a slab on top of
    the base; `terrace`: length and width of the paved platform round it; `sides`: inscriptions on both flanks too."""
    s, h, f = r['s']/2, r['h'], r['figure']
    m = f/1.8                                       # (the figure is 1.8 high, the rock or plate under it a little more)
    floor, b = (.6 if r.get('terrace') else 0.), h-f
    c, marble, bronze = tuple(r.get('c', (.86, .85, .81))), (.97, .97, .95), np.asarray(r.get('bronze', BRONZE))
    sq = lambda a: [(-a, -a), (a, -a), (a, a), (-a, a)]
    out = ((1, 0), (0, 1), (-1, 0), (0, -1))

    def block(a0, a1, y0, y1, color=c, top=True):   # four walls of stone slabs, narrower at the top
        A, B = sq(a0), sq(a1)
        for i, (p, q) in enumerate(((1, 2), (2, 3), (3, 0), (0, 1))):
            k.slab([(*A[p], y0), (*A[q], y0), (*B[q], y1), (*B[p], y1)], (*out[i], 0), color, 2)
        if top:
            k.cap(B, y1, color, PLAIN)

    if r.get('terrace'):
        L, W = r['terrace'][0]/2, r['terrace'][1]/2
        pave, wall = (.72, .68, .66), (.74, .69, .65)
        for grow, y0, y1 in ((.5, -3., .3), (0, .3, .6)) if k.near else ((0, -3., .6),):
            q = [(-L-grow, -W-grow), (L+grow, -W-grow), (L+grow, W+grow), (-L-grow, W+grow)]
            for i in range(4):
                j = (i+1) % 4
                k.slab([(*q[i], y0), (*q[j], y0), (*q[j], y1), (*q[i], y1)], (q[i][0]+q[j][0], q[i][1]+q[j][1], 0), wall, 2)
            k.cap(q, y1, pave, PLAIN)
    foot = floor+(b-floor)*.09
    block(s, s*.98, floor-(0 if r.get('terrace') else 1.5), foot)
    top = b-(.32 if r.get('cap') else 0)
    lean = lambda y: s*(.93-.27*(y-foot)/(top-foot))
    block(lean(foot), lean(top), foot, top)
    if r.get('cap'):
        block(s*.76, s*.78, top, b)
        k.cap(sq(s*.76), top, c, PLAIN, down=True)
    for i, (du, dv) in enumerate(out if r.get('sides') else out[:1]):
        if i == 2:
            continue
        y0, y1 = foot+(top-foot)*.12, foot+(top-foot)*.93
        w0, w1, a0, a1 = lean(y0)*.8, lean(y1)*.8, lean(y0)+.05, lean(y1)+.05
        P = [(du*a+dv*w*-g, dv*a+du*w*g, y) for a, w, g, y in ((a0, w0, 1, y0), (a0, w0, -1, y0), (a1, w1, -1, y1), (a1, w1, 1, y1))]
        k.slab(P, (du, dv, .2), marble)
        if k.near:
            k.writing(P, (du, dv, .2), 13 if i == 0 else 10, seed=i+3)
    P, N, light, T, stuff = figures.figure(r['pose'], 12000 if k.near else 260)
    tone = np.asarray((1., 1.4, .55, .62, .9))[stuff]                                            # cloth, skin, leather, hat, ground: rubbed bronze and dark
    k.solid(P*m+(0, 0, b-P[:, 2].min()*m*.55), N, np.minimum(bronze*((.45+.55*light)*tone)[:, None], 1), T)
    if k.near and r['pose'] == 'conkbayiri':        # the riding crop in the hand behind his back
        y = b-P[:, 2].min()*m*.55
        a, e = (-.13*m, .33*m, y+1.03*m), (-.3*m, -.42*m, y+.73*m)
        k.beam(a, e, .028, tuple(bronze), PLAIN)
        loop = [(e[0]-.05*m*(1-math.cos(t)), e[1]-.02*m, e[2]-.09*m*(1-math.cos(t))/1.1+.035*m*math.sin(t)) for t in np.linspace(0, 2*math.pi, 9)]
        for p, q in zip(loop, loop[1:]):
            k.beam(p, q, .016, tuple(bronze), PLAIN)


@kind('blades', lambda r: [(r['h'], box(-2.5, -2.5, 2.5, 2.5)), (r['h']*.3, box(-7, -12, 7, 11))])
def blades(k, r):
    """Victory monument on Zafertepe: a tall pier of grey stone slabs that flares to one side below its middle, and triangular blades
    round it, like stacked arms. Outline and order from photographs (Wikimedia Commons, Zafertepe Çalköy Zafer Anıtı, looked at, not
    used), heights estimated. Local axes: +u towards the lawn with the inscriptions, -v to the right of who stands there."""
    h, c, top = r['h'], (.8, .775, .72), (.86, .84, .79)
    pave = [(-8, -13), (4, -13), (6.5, -9), (6.5, 7), (3, 12), (-8, 12)]
    for a, y, foot in ((1.05, .3, -1.5), (1., .5, .3)):  # two low steps round it, the lower one down into the slope
        ring = [(u*a, v*a) for u, v in pave]
        for p, q in zip(ring, ring[1:]+ring[:1]):
            k.slab([(*p, foot), (*q, foot), (*q, y), (*p, y)], ((p[0]+q[0])/2, (p[1]+q[1])/2, 0), (.7, .69, .66), 2)
        k.cap(ring, y, (.72, .71, .68), PLAIN)

    def blade(a, b, ha, hb, t):
        """Upright slab from a to b (x to the right, d away from the visitor), its top falling from ha to hb."""
        A, B = (-a[1], -a[0]), (-b[1], -b[0])
        m = math.dist(A, B)
        x, y = (B[0]-A[0])/m, (B[1]-A[1])/m
        n = (-y*t/2, x*t/2)
        side = lambda s: [(A[0]+s*n[0], A[1]+s*n[1]), (B[0]+s*n[0], B[1]+s*n[1])]
        L, R = side(-1), side(1)
        for s, (p, q) in ((-1, L), (1, R)):
            k.slab([(*p, .4), (*q, .4), (*q, hb), (*p, ha)], (s*n[0], s*n[1], 0), c, 2)
        k.slab([(*L[0], .4), (*R[0], .4), (*R[0], ha), (*L[0], ha)], (-x, -y, 0), c, 2)
        k.slab([(*L[1], .4), (*R[1], .4), (*R[1], hb), (*L[1], hb)], (x, y, 0), c, 2)
        k.slab([(*L[0], ha), (*R[0], ha), (*R[1], hb), (*L[1], hb)], (0, 0, 1), top, 2)

    # the pier: (height, half its width, its front, its back), the back flares out below the middle
    prof = [(.4, 1.0, -1., 4.1), (h*.2, .88, -.92, 2.9), (h*.36, .76, -.82, 1.95), (h*.5, .66, -.74, 1.25), (h, .38, -.42, .5)]
    lean = math.radians(38)                          # it stands a little across: from the lawn both its edge and its flank are seen
    turn = lambda x, d: (-(d*math.cos(lean)-x*math.sin(lean)), -(d*math.sin(lean)+x*math.cos(lean)))
    ring = lambda w, f, g: [turn(-w, f), turn(w, f), turn(w, g), turn(-w, g)]
    rows = [(y, ring(w, f, g)) for y, w, f, g in (prof if k.near else [prof[0], prof[3], prof[4]])]
    for (y0, a), (y1, b) in zip(rows, rows[1:]):
        for i in range(4):
            j = (i+1) % 4
            mid = [(a[i][q]+a[j][q])/2-sum(p[q] for p in a)/4 for q in (0, 1)]
            k.slab([(*a[i], y0), (*a[j], y0), (*b[j], y1), (*b[i], y1)], (*mid, 0), c, 2)
    k.cap(rows[-1][1], h, top, PLAIN)
    blade((1.7, 2.), (5.4, 2.6), h*.57, .55, .8)    # behind the pier, falling to the right
    blade((9.8, -2.4), (1.4, -2.), 3.4, .6, .8)     # the low one in front, rising to the right
    blade((6., 2.2), (12., 5.4), h*.42, .55, .8)    # the outer one on the right
    blade((-4.6, 2.), (-11., 3.2), 4.6, .55, .8)    # and the one on the left
    if k.near:                                      # two white slabs with inscriptions on the lawn, the name on a plate
        for x in (-6.5, -.5):
            k.box(8.6, -x-1.9, 10., -x+1.9, 0, .35, (1.1, 1.1, 1.08), PLAIN, (1.12, 1.12, 1.1), PLAIN)
            for n in range(4):
                k.cap([(8.85+.28*n, -x-1.6), (8.95+.28*n, -x-1.6), (8.95+.28*n, -x+1.6), (8.85+.28*n, -x+1.6)], .37, (.4, .4, .4), PLAIN)
        k.box(9.2, -8.2, 9.4, -4.4, .5, 2.5, (1.1, 1.1, 1.08), PLAIN)
        for n in range(4):
            w = (1., 1.5, 1.7, 1.4)[n]
            k.facing([(9.43, -6.3-w, 2.18-.42*n), (9.43, -6.3+w, 2.18-.42*n), (9.43, -6.3+w, 1.98-.42*n), (9.43, -6.3-w, 1.98-.42*n)], (1, 0, 0), (.12, .14, .2), PLAIN)


# --------------------------------------------------------------------------------------------------------- Cappadocia
@kind('fairy', lambda r: [(r['h']*.55, Point(0, 0).buffer(r['r']*.75, 4))])
def fairy(k, r):
    """Fairy chimney: tuff cone, some with a dark basalt cap; the shape comes from its seed."""
    q, h, R = r.get('seed', .5), r['h'], r['r']
    n = 8 if k.near else 5
    c = tuple(x*(.94+.12*q) for x in (.58, .46, .33))
    prof = [(1.05, -.5), (.86, .22), (.62, .5), (.5, .74), (.3, .93), (.05, 1.)] if k.near else [(1.05, -.5), (.6, .5), (.05, 1.)]
    bend = lambda i, y: 1 + .16*math.sin(i*2.4 + q*20 + y*3)
    rings = [([(R*s*bend(i, y)*math.cos(2*math.pi*i/n) + R*.2*y*math.sin(q*40), R*s*bend(i, y)*math.sin(2*math.pi*i/n)) for i in range(n)], y*h) for s, y in prof]
    capped = q > .6
    for (a, y0), (b, y1) in list(zip(rings, rings[1:]))[:-1 if capped and k.near else None]:
        k.loft(a, b, y0, y1, c, 'panel')
    if capped:
        u = R*.2*math.sin(q*40)
        k.drum(u, 0, R*.5, R*.62, h*.9, h*.96, (.4, .36, .34), n)
        k.drum(u, 0, R*.62, R*.2, h*.96, h*1.08, (.45, .41, .38), n, top=(.45, .41, .38))


@kind('crag', lambda r: [(r['h']*.5, Polygon(r['p']).buffer(0).buffer(-r['r']*.12)), (r['h']*.85, Point(*r.get('peak', (0, 0))).buffer(r['r']*.35, 5))])
def crag(k, r):
    """Rock castle (Uçhisar, Ortahisar): stepped, noisy tower of tuff over an outline, pierced by dark rooms."""
    ring, h, (pu, pv) = [tuple(p) for p in r['p']], r['h'], r.get('peak', (0, 0))
    n = len(ring)
    prof = [(1., -1.5), (.86, .2*h), (.68, .42*h), (.5, .66*h), (.36, .86*h), (.2, h)]
    noise = lambda i, m: 1 + .14*math.sin(i*2.3+m*1.7) + .1*math.sin(i*5.1+m*3.3)
    rings = [([(pu+(u-pu)*s*noise(i, m), pv+(v-pv)*s*noise(i, m)) for i, (u, v) in enumerate(ring)], y) for m, (s, y) in enumerate(prof)]
    c = (.56, .45, .32)
    for m, ((a, y0), (b, y1)) in enumerate(zip(rings, rings[1:])):
        k.loft(a, b, y0, y1, tuple(x*(1-.03*(m % 2)) for x in c), 'panel')
        if k.near and m:
            for i in range(n):
                if (i*7+m*3) % 5 > 1:
                    continue
                A, B, C, D = a[i], a[(i+1) % n], b[(i+1) % n], b[i]
                mix = lambda s, t: tuple((A[q]*(1-s)+B[q]*s)*(1-t) + (D[q]*(1-s)+C[q]*s)*t for q in (0, 1))
                out = lambda p: (pu+(p[0]-pu)*1.015, pv+(p[1]-pv)*1.015)
                q = [(*out(mix(s, t)), y0+(y1-y0)*t) for s, t in ((.4, .35), (.58, .35), (.58, .62), (.4, .62))]
                area = sum(ring[j-1][0]*ring[j][1]-ring[j][0]*ring[j-1][1] for j in range(n))
                k.face(q[::-1] if area > 0 else q, (.16, .14, .13), PLAIN)
    k.cap(rings[-1][0], h, c, 'panel')


BALLOONS = [((.9, .14, .12), (.98, .8, .2)), ((.12, .32, .72), (.98, .98, .98)), ((.98, .6, .12), (.75, .1, .12)), ((.15, .5, .3), (.98, .85, .25)),
            ((.55, .2, .55), (.98, .75, .3)), ((.95, .95, .95), (.85, .12, .14)), ((.1, .55, .7), (.98, .5, .15)), ((.98, .82, .18), (.12, .2, .5))]


@kind('balloon')                                      # no collision: a column down to the ground would be a wall in the air
def balloon(k, r):
    """Hot-air balloon with its basket `up` metres above the ground; envelope about 20 m across (typical, 16–20 people)."""
    R, y = r.get('r', 9.5), r['up']
    a, b = BALLOONS[int(r.get('seed', 0)*997) % len(BALLOONS)]
    n = 16 if k.near else 8
    prof = [(.16, 0), (.42, .55), (.74, 1.05), (.97, 1.6), (1., 1.95), (.9, 2.4), (.62, 2.75), (.03, 2.92)]
    if not k.near:
        prof = [prof[0], prof[2], prof[4], prof[5], prof[7]]
    foot = y + 6
    for (s0, t0), (s1, t1) in zip(prof, prof[1:]):
        for i in range(n):
            t = [2*math.pi*(i+m)/n for m in (0, 1)]
            p = lambda s, q, z: (R*s*math.cos(q), R*s*math.sin(q), foot+R*z)
            k.face([p(s0, t[1], t0), p(s0, t[0], t0), p(s1, t[0], t1), p(s1, t[1], t1)], a if (i//2) % 2 else b, PLAIN)
    if k.near:
        k.box(-2.2, -1.3, 2.2, 1.3, y, y+1.3, (.62, .42, .24), PLAIN, (.3, .2, .14), PLAIN, bottom=True)
        for su in (-1, 1):
            for sv in (-1, 1):
                k.beam((su*2, sv*1.2, y+1.3), (su*R*.14, sv*R*.14, foot), .14, (.3, .3, .32))
