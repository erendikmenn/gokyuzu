"""Seafront hotel silhouettes, continuous balcony bands and planted courtyards."""
from math import cos, sin, pi

from details import Frame, CREAM, WHITE, STONE, STUCCO, METAL, PANEL, sides
from estates import CACTUS, KESRE, ROYAL, EFE, BABYLON, CAFE
from promenade import lantern, palm, flag, glow
from seafront import parasol
import city_mesh as mesh

CLAY = (.91, .36, .19)
GLASS = (.14, .37, .46)
SCREEN = (.06, .21, .24)
BLUEGLASS = (.24, .69, .83)
IVORY = (1, .96, .87)


def site_frame(b, site, u, v, anchor=None, turn=0):
    headings = [(site.c, site.s), (-site.s, site.c), (-site.c, -site.s), (site.s, -site.c)]
    return Frame(b, site.at(u, v), headings[turn], anchor)


def galleries(t, span, height, levels, rail, *, depth=1.52, white=False):
    """Wide balconies in front of a recessed curtain wall."""
    rooms = max(1, round(2*span/4.23))
    for k in range(levels):
        y = height*k/levels+.06
        top = height*(k+1)/levels
        t.panel(-span, span, .27, y, top-.07, (.81, .97, 1.), style='glass_blue')
        t.panel(-span-.15, span+.15, depth, top-.33, top+.08, WHITE)
        if t.far:
            continue
        t.top(-span-.15, span+.15, -.17, depth, top+.08, IVORY)
        if k:
            t.panel(-span, span, depth-.036, y, y+.78, rail)
            t.top(-span, span, depth-.21, depth+.022, y+.82, WHITE)
        for j in range(rooms+1):
            u = span*(2*j/rooms-1)
            t.panel(u-.086, u+.086, depth+.026, y, top-.33, IVORY)
            if j in (0, rooms):
                side = 1 if j == 0 else -1
                t.panel(-.31, depth, u, y, top+.08, WHITE, side, end=True)
            elif white:
                t.panel(u-.17, u+.17, .33, y+.57, top-.31, WHITE)
    t.panel(-span-.19, span+.19, depth, height-.02, height+.28, WHITE)


def crown(t, left, right, back, front, y, rise=1.5):
    """Low red gable with a pale eave facing the bay."""
    mid = .5*(back+front)
    t.top(left, right, back, mid, y, CLAY, METAL, front=y+rise)
    t.top(left, right, mid, front, y+rise, CLAY, METAL, front=y)
    t.top(left, right, mid-.17, mid+.17, y+rise+.019, CLAY)
    t.panel(left, right, front, y-.3, y+.04, CREAM)
    for sign, u in [(1, right), (-1, left)]:
        t.tri([(u, back, y), (u, mid, y+rise), (u, front, y)][::sign], IVORY)


def roof_panels(t, x, z, count, y):
    for k in range(count):
        a = x+k*3.31
        t.top(a, a+3, z, z+3.71, y+1.28, PANEL, METAL, front=y+.25)
        t.panel(a, a+3, z, y, y+1.29, STONE, -1)
        t.top(a+1.41, a+1.51, z, z+3.71, y+1.32, STONE, front=y+.29)


def grand_efe(b, r):
    # The two long courtyard faces meet at right angles around the mapped pool.
    height = r['h']-1.46
    b.building(dict(r, c=IVORY, h=height, side=mesh.LAYER[STUCCO], rc=CREAM))
    faces = [site_frame(b, EFE, 22.87, -.91, r['a']), site_frame(b, EFE, -3.01, 15.37, r['a'], 3)]
    for t in faces:
        galleries(t, 19.64, height, r['lv'], GLASS, white=True)
        crown(t, -19.91, 16.72, -16.63, .29, height+.12, 1.34)
    if not b.lod:
        t = site_frame(b, EFE, 0, 0, r['a'])
        t.block(-21, -17, -9, -9, height, height+1.4, WHITE, lid=CREAM)
        for u in (-20, -16, -12):
            t.panel(u, u+2.4, -8.95, height+.41, height+1.22, SCREEN)


def kesre(b, r):
    side = -1 if r['id'].endswith(':0') else 1
    h = r['h']-1.37
    b.building(dict(r, h=h, c=IVORY, side=mesh.LAYER['glass_blue'], rc=WHITE))
    t = site_frame(b, KESRE, side*25, -6, r['a'])
    # Turquoise glazed round end, with a white rim at every floor.
    n = 10
    arc = [(12.14*cos(k*pi/n), 11.17*sin(k*pi/n)) for k in range(n+1)]
    for i in range(n):
        a, d = arc[i], arc[i+1]
        t.quad(t.p(d, .0), t.p(a, .0), t.p(a, h), t.p(d, h), BLUEGLASS, 'glass_blue')
        if not b.lod:
            p, q = (x*1.01 for x in a)
            t.block(p-.079, q-.08, p+.079, q+.08, 0., h, IVORY)
    for k in range(1, r['lv']+1):
        y = h*k/r['lv']
        radius = 1.21 if k == 1 else 1.091
        rim = [(u*radius, v*radius) for u, v in arc]
        for j in range(n):
            a, d = rim[j], rim[j+1]
            t.quad(t.p(d, y-.35), t.p(a, y-.35), t.p(a, y+.08), t.p(d, y+.08), WHITE)
            if not b.lod:
                t.quad(t.p(a, y+.08), t.p(arc[j], y+.08), t.p(arc[j+1], y+.08),
                       t.p(d, y+.08), IVORY)
    for d in (-1, 1):
        f = site_frame(b, KESRE, side*25+12*d, -29, r['a'], 3 if d > 0 else 1)
        galleries(f, 22.85, h, r['lv'], (.29, .57, .65), depth=1.26)
    if not b.lod:
        t.block(-8, -28, 7, -19, h, h+1.31, WHITE, lid=IVORY)
        roof_panels(t, -8, -11, 5, h)
        roof_panels(t, -8, -5.7, 5, h)


def terraced(b, r):
    h = r['h']-.51
    b.building(dict(r, c=WHITE, h=h, rc=CREAM))
    cactus = r['id'] == 'w461860299:0'
    colour = GLASS if cactus else (.21, .43, .59)
    for _, width, t in sides(b, r):
        if width < 14:
            continue
        galleries(t, width*.47, h, r['lv'], colour, depth=1.32, white=cactus)
    if cactus:
        t = site_frame(b, CACTUS, 0, 0, r['a'])
        crown(t, -44.61, 61.52, -34.52, -12.43, h+.02, .47)
        crown(t, -2.46, 20.5, -12.5, -2.34, h+.05, .46)
        for a in (-38, -16, 29, 51):
            t.panel(a, a+1.13, -11.49, 0., h, CLAY)


def build(b, r):
    oid = r['id']
    if oid == 'w371504194':
        grand_efe(b, r)
    elif oid in ('w456756015:0', 'w456756015:1'):
        kesre(b, r)
    elif oid == 'w461860299:0' or (oid.startswith('w461862357:') and r['lv'] > 1):
        terraced(b, r)
    else:
        return False
    return True


def obstacles():
    yield dict(a=EFE.at(45.5, 77.5), p=EFE.rectangle(29, 68, 62, 87),
               h=4.36, roof={'t': 'flat'})


def efe_deck(b):
    centre = EFE.at(45.5, 77.5)
    t = site_frame(b, EFE, 45.5, 77.5)
    t.block(-16.5, -9.5, 16.5, 9.5, 3.7, 4.36, IVORY)
    t.top(-16.5, 16.5, -9.5, 9.5, 4.36, (.83, .75, .59))
    t.block(-14.5, -8.3, 14.5, 5.97, .0, 3.7, WHITE, style='glass_blue')
    for u in range(-15, 16, 5):
        t.block(u-.16, 8.17, u+.16, 8.59, 0., 3.7, WHITE)
        if not b.lod:
            for v in (-6.6, -2.26, 2.26, 6.6):
                parasol(site_frame(b, EFE, 45.5+u, 77.5+v, centre), u*11+round(3*v), 'mix', base=4.38)
    for v in (-9.41, 9.41):
        t.panel(-16.43, 16.43, v, 4.34, 4.75, CREAM, -1 if v < 0 else 1)
    for u in range(-12, 14, 6):
        glow(t, u-.66, u+.66, 6.06, 2.83, 3.39)


def garden(b, site, palms, rows, lights):
    for i, (u, v) in enumerate(palms):
        palm(site_frame(b, site, u, v), i+72, 8.5+.43*(i*3%7))
    if b.lod:
        return
    for u, v, count, paint in rows:
        for i in range(count):
            parasol(site_frame(b, site, u+4.53*i, v), i*41+int(u), paint)
    for u, v in lights:
        lantern(site_frame(b, site, u, v))


def draw(b, key):
    if key == (-157, 336):
        efe_deck(b)
        garden(b, EFE, [(1, 15), (5, 37), (1, 53), (7, 66), (56, 47), (54, 59), (26, 79),
                        (-9, 76), (-27, 79), (27, 9), (42, 15), (57, 22)],
               [(-21, 83, 10, 'mix'), (13, 28, 7, 'poppy'), (12, 64, 9, 'sky')],
               [(6, 24), (6, 56), (47, 29), (49, 59)])
    if key == (-155, 338):
        garden(b, KESRE, [(u, v) for u in (-47, -4, 4, 48) for v in (13, 31, 45) if u != -47 or v != 31],
               [(-32, 34, 6, 'sky'), (9, 34, 6, 'sky'), (-31, 9, 6, 'linen'), (9, 9, 6, 'linen')],
               [(-4, 37), (4, 37), (-36, 19), (37, 19)])
        flag(site_frame(b, KESRE, 5, 56), h=10.)
    if key == (-166, 330):
        garden(b, ROYAL, [(u, 39) for u in (-132, -112, -93, -73, -53, -33, -13, 7, 27, 47, 66, 111, 131)],
               [(-116, -7, 9, 'linen'), (-98, 32, 6, 'poppy'), (-70, 23, 14, 'linen'),
                (53, 18, 12, 'sky')], [(-62, 31), (-32, 31), (18, 31), (63, 32), (121, 34)])
        garden(b, CAFE, [(-21, 33), (28, 34), (41, 28)], [(-25, 19, 5, 'mix')], [(3, 24)])
    if key == (-165, 331):
        garden(b, CACTUS, [(-58, 24), (-55, 4), (-39, 27), (27, 23), (37, 26), (49, 28)],
               [(-48, -2, 7, 'sky'), (-50, 25, 7, 'linen')], [(-15, 7), (-15, 19), (15, 17)])
    if key == (-157, 335):
        garden(b, BABYLON, [(-17, 14), (8, 14), (-16, -6)], [(-11, -5, 4, 'sky')], [(12, 4)])
