"""Mistral İzmir in the regional landmark frame. X east, Y north, Z up, metres.

The tower centres and azimuths use OSM 1304501848 and 1304501849.
See tools/geo/tr/MISTRAL.md for the façade, podium and roof references.
"""
from math import cos, hypot, pi, radians, sin
import numpy as np

from istkit import lin
from mistral_surface import prepare
from occlusion import bake_ao


OFFICE = (66.36, 8.09, radians(25.3))
HOUSE = (-66.36, -8.09, radians(-5.26))
DECK = 10.25
ZINC = lin('#81959F')
TRIM = lin('#CFDCE1')
IVORY = lin('#EEF1EA')
IRON = lin('#344852')
SHADOW = lin('#1C3241')
SKY = lin('#568796')


def xy(axis, x, y, turn=0):
    a, b, angle = axis
    c, s = cos(angle+turn), sin(angle+turn)
    return a+x*c-y*s, b+x*s+y*c


def at(loop, z):
    return [(*p, z) for p in loop]


def smaller(loop, scale, centre=None):
    x, y = centre or np.mean(loop, axis=0)
    return [(x+(u-x)*scale, y+(v-y)*scale) for u, v in loop]


def sides(loop):
    return zip(loop, loop[1:]+loop[:1])


def wrap(m, bottom, top, colour=None, uv=None, phase=0.):
    """Join matching CCW contours, with continuous texture coordinates across the folds."""
    n = len(bottom)
    for i, (p, q) in enumerate(sides(bottom)):
        tex = None
        if uv:
            repeat, lo, hi = uv
            a, b = phase+i*repeat/n, phase+(i+1)*repeat/n
            tex = [(a, lo), (b, lo), (b, hi), (a, hi)]
        m.quad(p, q, top[(i+1) % n], top[i], uv=tex, col=colour)


def wall(m, ring, z0, z1, colour=None, uv=None):
    wrap(m, at(ring, z0), at(ring, z1), colour, uv)


def form(m, axis, x, y, z, w, d, h, colour, faces='xXyYZ'):
    u, v = xy(axis, x, y)
    c, s = cos(axis[2]), sin(axis[2])
    m.obox((u, v, z+h/2), (c, s, 0), (-s, c, 0), (0, 0, 1),
           w/2, d/2, h/2, faces=faces, col=colour)


def solid(b, axis, x, y, lo, hi, w, d):
    u, v = xy(axis, x, y)
    b.cbox((u-w/2, v-d/2, lo), (u+w/2, v+d/2, hi), axis[2])


def strip(m, p, q, vector, colour=None):
    """Thin sheet stock for rails and bracing. The material is two-sided."""
    a, d = np.array(p), np.array(q)
    t = .5*np.asarray(vector)
    m.quad(a-t, d-t, d+t, a+t, col=colour)


def twist(t):
    # Alternating, opposite sweeps on either side of the arcade. The core
    # stays straight. Only the outer glass or balcony outline turns.
    return cos(3*pi*t) - .23*cos(pi*t)


def folded(z):
    t = max(0., min(1., (z-13)/187))
    turn = radians(5.6)*twist(t)
    # Four facets per elevation with a recessed seam down the middle.
    # A floor is about 950 m² inside this second skin.
    quarter = [(-16.7, 13.0), (-8.95, 16.0), (-.65, 14.8), (7.25, 18.4)]
    contour = []
    for _ in range(4):
        contour.extend(xy(OFFICE, x, y, turn) for x, y in quarter)
        quarter = [(y, -x) for x, y in quarter]
    return contour[::-1]


def balcony(z, coarse=False):
    t = max(0., min(1., (z-12.7)/129))
    turn = radians(-6.2)*twist(t)
    # The two opposite terraces flare in turn. Keep their tangent breaks
    # even on the skyline mesh, so a side view is never just a cuboid.
    x, y = 14.65, 17.35
    d = 1.8
    quarter = [(x, y-d), (x-.52, y-.52), (x-d, y)]
    other = [(-x+d, y), (-x+.52, y-.52), (-x, y-d)]
    if coarse:
        quarter.pop(1)
        other.pop(1)
    half = quarter + [(1.5*twist(t), y+1.05)] + other + [(-x-.82, 2.8*twist(t))]
    return [xy(HOUSE, a, b, turn) for a, b in half+[(-u, -v) for u, v in half]]


def crown_ring(axis, base):
    # Both roofs climb diagonally. The residence carries a white open lattice
    # across the entire roof. The office frame is open above the plant.
    v = [y-.34*x if axis == OFFICE else .42*x+y for x, y in base]
    low, high = (202.6, 216.) if axis == OFFICE else (145., 154.)
    return [(*p, low+(n-min(v))*(high-low)/(max(v)-min(v))) for p, n in zip(base, v)]


def skyline(b, axis, shape, roof, tint):
    m = b['office' if axis == OFFICE else 'residence']
    # Five contours, no textures. The asymmetric crown and inflections survive.
    levels = [DECK, *[DECK+(roof-DECK)*p/3 for p in (1, 2)], roof]
    loops = [at(shape(z), z) for z in levels]
    rim = crown_ring(axis, shape(roof))
    loops.append(rim)
    for i, (a, d) in enumerate(zip(loops, loops[1:])):
        wrap(m, a, d, TRIM if i == 3 and axis == HOUSE else tint)
    m.polygon(rim, col=ZINC)


def roundel(b, p, q):
    """An inset blue disk, bright bezel and two stylised waves on the office crest."""
    a, d = np.asarray(p), np.asarray(q)
    along = (d-a) / np.linalg.norm(d-a)
    out = np.array([along[1], -along[0]])
    centre2 = (a+d)/2 + out*.6
    up = np.array([0., 0., 1.])
    front = np.array([*out, 0.])
    centre = np.array([*centre2, 199.7])
    radius, steps = 2.83, 14 if b.lod else 30
    def circle(r, k):
        angle = 2*pi*k/steps
        return centre + r*(cos(angle)*np.array([*along, 0.])+sin(angle)*up)

    for k in range(steps):
        start, end = circle(radius, k), circle(radius, k+1)
        b['veil'].tri(centre, start, end, col=lin('#2859A8'))
        b['led'].quad(start, end, circle(radius+.24, k+1), circle(radius+.24, k))
        if not b.lod:
            b['veil'].quad(start, end, end-front*.46, start-front*.46, col=ZINC)
    if not b.lod:
        for offset in (-.43, .43):
            points = [centre + front*.05 + np.array([*(x*along), offset+.37*sin(x*1.36)])
                      for x in np.linspace(-2.29, 2.29, 11)]
            for a, d in zip(points, points[1:]):
                strip(b['led'], a, d, (0, 0, .29))


def crown(b, axis, base, z):
    """Stock rails, exposed diagonals and shadowed rooftop service courts."""
    res = axis == HOUSE
    m, truss = b['fabric'], b['porcelain' if res else 'veil']
    top = crown_ring(axis, base)
    tint = IVORY if res else SKY
    m.polygon(at(base, z), col=ZINC)
    wall(m, base, z-.18, z+.44, tint)
    n = len(base)
    for i, (p, q) in enumerate(sides(top)):
        v = np.subtract(q, p)
        v[2] = 0
        v *= .18 / np.linalg.norm(v)
        strip(truss, p, q, (0, 0, .43), tint)
        if not res:
            # Recess the wind screen behind the outer frame.
            u, w = smaller([p[:2], q[:2]], .991, OFFICE[:2])
            truss.quad((*u, z+.26), (*w, z+.26),
                       (*w, z+.58*(q[2]-z)), (*u, z+.58*(p[2]-z)), col=SKY)
        if res or i % 4 < 2:
            edge = np.array((v[1], -v[0], 0))*.37
            strip(b['led'], p+edge, q+edge, (0, 0, .16))
        if not res and i in (5, 13):
            roundel(b, p[:2], q[:2])
        bays = max(1, round(hypot(q[0]-p[0], q[1]-p[1])/(2.65 if not b.lod else 8)))
        for j in range(bays):
            a = np.array(p)+(np.subtract(q, p)*j/bays)
            d = np.array(p)+(np.subtract(q, p)*(j+1)/bays)
            anchor = (*a[:2], z+.12)
            strip(truss, anchor, a, v, tint)
            if not b.lod:
                strip(truss, anchor, d, v*1.03, tint)
                if res:
                    strip(truss, (*d[:2], z+.12), a, v, tint)
                for h in (.33, .66):
                    strip(truss, (*a[:2], z+h*(a[2]-z)), (*d[:2], z+h*(d[2]-z)), (0, 0, .12), tint)
        if i % 4 == 0:
            b.light(p, size=2.4, period=1.8, intensity=.92)
    if res:
        # Transverse and longitudinal members lie on the same pitched plane.
        corners = np.asarray([top[i] for i in (0, n//2-2, n//2, n-2)])
        def rail(u, v):
            a, b, c, d = corners
            return (1-v)*((1-u)*a+u*b) + v*((1-u)*d+u*c)
        bays = 3 if b.lod else 9
        for i in range(bays+1):
            t = i/bays
            strip(truss, rail(t, 0), rail(t, 1), (.25, 0, .07), IVORY)
            strip(truss, rail(0, t), rail(1, t), (0, .25, .07), IVORY)
            if not b.lod and i < bays:
                for j in range(bays):
                    u = j/bays
                    v = (j+1)/bays
                    strip(truss, rail(t, u), rail((i+1)/bays, v), (.19,-.19,0), TRIM)
    form(m, axis, 0, 0, z+.02, 14, 15, 2.25, IRON)
    form(m, axis, 0, 0, z+2.27, 14.35, 15.35, .2, ZINC)
    if not b.lod:
        for x in (-4.5, 0, 4.5):
            for y in (-4.5, 0, 4.5):
                form(m, axis, x, y, z+2.47, 3.42, 3.5, .93, TRIM)
                u, v = xy(axis, x, y)
                m.cylinder((u, v, z+3.42), 1.27, .15, sides=10, col=IRON)
                m.cylinder((u, v, z+3.58), .43, .12, sides=8, col=ZINC)
        for x in (-9.5, 9.5):
            form(m, axis, x, 0, z+.1, 1.65, 12., 1.14, TRIM)
            for j in range(7):
                form(m, axis, x, j*1.6-4.8, z+1.27, 1.4, 1.25, .04, IRON, faces='Z')
    # Follow the roof incline with two collision steps.
    solid(b, axis, 0, 0, z, min(p[2] for p in top), 26 if res else 31, 31)
    solid(b, axis, 0, 6.5, min(p[2] for p in top), max(p[2] for p in top), 24, 17)


def office(b):
    bottom, roof, floors = 13.05, 199.8, 46
    if b.lod == 2:
        skyline(b, OFFICE, folded, roof, lin('#41677D'))
        return
    core = smaller(folded(bottom), .83, OFFICE[:2])
    wall(b['office'], core, DECK, bottom, (.74, .74, .74), (3, 0, .082))
    wrap(b['fabric'], at(core, bottom), at(folded(bottom), bottom), IRON)
    wall(b['silver'], folded(bottom), bottom-.24, bottom, ZINC)
    solid(b, OFFICE, 0, 0, DECK, bottom, 26.8, 26.8)

    pitch = (roof-bottom)/floors
    stride = 3 if b.lod else 1
    for i in range(0, floors, stride):
        j = min(i+stride, floors)
        a, z = bottom+i*pitch, bottom+j*pitch
        start, end = folded(a), folded(z)
        # Move the atlas by whole rooms between repeats, keeping mullions aligned.
        wrap(b['office'], at(start, a), at(end, z), uv=(4, i/12, j/12), phase=(i//12)/4)
        if i in (3, 9, 21, 30):
            for k, (p, q) in enumerate(sides(smaller(start, 1.012, OFFICE[:2]))):
                if k % 4 != 2:
                    strip(b['amber'], (*p, a+.42), (*q, a+.42), (0, 0, .43))
        if not b.lod:
            # The plant floors have deep vents behind four narrow faces.
            for k in (0, 4, 8, 12):
                if i not in (7, 18, 29, 40):
                    continue
                p, q = smaller(start, 1.007, OFFICE[:2])[k:k+2]
                r, s = smaller(end, 1.007, OFFICE[:2])[k:k+2]
                for h in (.12, .32, .52):
                    pt = np.array(p)*(1-h) + np.array(r)*h
                    qt = np.array(q)*(1-h) + np.array(s)*h
                    strip(b['veil'], (*pt, a+h*pitch), (*qt, a+h*pitch), (0, 0, .61), IRON)
            # Sixteen vertical folds catch the light at grazing angles.
            for k in range(16):
                p = np.array(start[k])
                outward = (p-OFFICE[:2])*.004
                d = np.subtract(start[(k+1) % 16], start[k-1])
                width = d*.13/np.linalg.norm(d)
                strip(b['veil'], (*(p+outward), a), (*(end[k]+outward), z), (*width, 0), IRON)
        if i % 6 == 0:
            solid(b, (*OFFICE[:2], OFFICE[2]+radians(5.6)*twist((i+3)/floors)), 0, 0,
                  a, min(roof, a+6*pitch), 33.4, 33.4)
    crown(b, OFFICE, folded(roof), roof)


def apartments(b):
    bottom, roof, floors = 12.7, 141.4, 36
    if b.lod == 2:
        skyline(b, HOUSE, lambda z: balcony(z, True), roof, lin('#A7BAC4'))
        return
    m = b['fabric']
    lobby = smaller(balcony(bottom), .79, HOUSE[:2])
    wall(b['residence'], lobby, DECK, bottom, uv=(3, .015, .119))
    solid(b, HOUSE, 0, 0, DECK, bottom, 22, 29)
    wrap(m, at(lobby, bottom), at(balcony(bottom), bottom), IRON)
    pitch = (roof-bottom)/floors
    for i in range(floors):
        z0, z1 = bottom+i*pitch, bottom+(i+1)*pitch
        outer, next_outer = balcony(z0, b.lod), balcony(z1, b.lod)
        # LOD1 retains the actual projected slabs. The guard and glazing
        # share a textured face behind a shallower reveal.
        inner = smaller(outer, .94 if b.lod else .836, HOUSE[:2])
        upper = smaller(next_outer, .94 if b.lod else .836, HOUSE[:2])
        rim = z0+.68
        wall(b['silver'], outer, z0, rim, IVORY)
        wrap(m, at(outer, rim), at(inner, rim), ZINC)
        wrap(b['residence'], at(inner, rim), at(upper, z1), uv=(3, i/8, (i+1)/8),
             phase=((i//8*3 + 2*i) % 8)/8)
        wrap(m, at(upper, z1), at(next_outer, z1), IRON)
        # A short light bar on either side of each curved balcony corner.
        corner = len(outer)//4
        for k, (p, q) in enumerate(sides(smaller(outer, 1.005, HOUSE[:2]))):
            v = np.subtract(q, p)
            if k % corner == corner-2:
                strip(b['led'], (*p, rim-.16), (*(p+v*.32), rim-.16), (0, 0, .18))
            elif k % corner == corner-1:
                strip(b['led'], (*(q-v*.21), rim-.16), (*q, rim-.16), (0, 0, .18))
        if not b.lod:
            edge = smaller(outer, .992, HOUSE[:2])
            wall(b['veil'], edge, rim, rim+.91, lin('#607D8D'))
            wall(b['silver'], edge, rim+.91, rim+.986, TRIM)
            for k, (p, q) in enumerate(sides(edge)):
                if k % 4 in (0, 2, 3):
                    v = np.subtract(q, p)
                    width = v*.07/np.linalg.norm(v)
                    strip(b['veil'], (*p, rim), (*p, rim+.96), (*width, 0), TRIM)
                if k % 4 == 1:
                    # External louvres shade the corner loggias.
                    edge0 = p + .2*np.subtract(edge[k-1], p)
                    edge1 = q + .23*np.subtract(edge[(k+2) % 16], q)
                    for j in range(5):
                        height = rim+1.24+j*.35
                        strip(b['porcelain'], (*edge0, height), (*edge1, height), (0, 0, .21), IVORY)
        if i % 6 == 0:
            solid(b, (*HOUSE[:2], HOUSE[2]+radians(-6.2)*twist((i+3)/floors)), 0, 0,
                  z0, z0+6*pitch, 28.9, 34.6)
    crown(b, HOUSE, balcony(roof, b.lod), roof)


# Roof perimeter and control lines follow the old shop and hotel footprints,
# set back from the D300 carriageways. The central court stays open to the sky.
WEST = [(-129., -19.5), (-37.6, -28.9), (-43.2, 16.1), (-126.7, 2.3)]
CENTRE = [(-34.2, -29.6), (-11.75, -33.3), (-27.4, 19.7), (-40.35, 16.8)]
EAST = [(18.1, -36.6), (103.6, 3.9), (89.5, 34.), (-10.84, 20.)]
LOT = [(-144., -22.6), (-29., -35.7), (-10., -49.7), (10., -47.2), (114., 5.2),
       (91.3, 36.3), (-145.2, .9)]


def shopfront(b, loop):
    """Two levels of shop windows and recessed entrances under the roof overhang."""
    m = b['fabric']
    window = b['residence']
    core = smaller(loop, .85)
    m.prism(loop, DECK-.65, DECK, bottom=True, col=TRIM)
    m.polygon(at(smaller(loop, .948), DECK+.026), col=lin('#B6C3C8'))
    wall(b['silver'], loop, DECK-.87, DECK-.65, IVORY)
    wall(b['amber'], smaller(loop, .996), DECK-1.08, DECK-.87)
    wall(m, core, 4.94, 5.59, ZINC)
    for p, q in sides(core):
        length = hypot(q[0]-p[0], q[1]-p[1])
        bays = max(1, round(length/6.25))
        for i, lo, hi in [(0, .45, 4.95), (1, 5.55, DECK-.58)]:
            y = i/8
            window.quad((*p, lo), (*q, lo), (*q, hi), (*p, hi),
                        uv=[(0, y), (bays/4, y), (bays/4, y+.125), (0, y+.125)])
        if b.lod:
            continue
        v = np.subtract(q, p)/length
        out = np.array([v[1], -v[0]])
        for i in range(bays):
            a = p + v*(i*length/bays)
            c = a + .5*v*(length/bays)
            m.cylinder((*a, .58), .24, 9., sides=6, cap_top=False, col=ZINC)
            if i % 4 == 1:
                form(m, (*c, np.arctan2(v[1], v[0])), 0, -1.06, 3.91, length/bays-.22, 2.13, .17, IRON, 'xXyYzZ')
                for j in (-1, 1):
                    post = c + j*v*(length/bays*.43) + out*2
                    m.cylinder((*post, .57), .08, 3.38, sides=5, cap_top=False, col=IRON)
            if i % 3 == 1:
                a = a + out*.14
                strip(b['amber'], (*a, 4.62), (*(a+v*(length/bays-.35)), 4.62), (0, 0, .25))
    # Thin parapets sit outside the colonnade. A second paving line inset
    # from each edge outlines the angular plan on high approaches.
    for p, q in sides(smaller(loop, .986)):
        length = hypot(q[0]-p[0], q[1]-p[1])
        m.beam((*p, DECK+.075), (*q, DECK+.075), .25, .22, caps=False, col=IVORY)
        if b.lod:
            continue
        delta = np.subtract(q, p)
        perpendicular = np.array([-delta[1], delta[0]])/length
        offset = perpendicular*1.74
        strip(b['veil'], (*(p+offset), DECK+.071), (*(q+offset), DECK+.071),
              (*(.12*perpendicular), 0), ZINC)
        v = np.subtract(q, p)/length
        for i in range(max(1, int(length/11))):
            x, y = p + v*11*i
            m.cylinder((x, y, .38), .28, 9.12, sides=8, cap_top=False, col=IRON)
            if not i % 3:
                b.light((x, y, 8.82), color='#FFD6AD', size=1.09, period=0, kind='lamp', intensity=.55)


def walk(b, p, q, width, z, depth, lit=False):
    """Pedestrian bridges and the two diagonals across the open roof."""
    m = b['fabric']
    m.beam((*p, z), (*q, z), width, depth, col=TRIM)
    v = np.subtract(q, p)
    span = np.linalg.norm(v)
    dx, dy = v/span
    if b.meta:
        b.meta.obox((*(np.add(p, q)/2), z), (dx, dy), width/2, span/2, depth/2, b.name)
    if b.lod:
        return
    for sign in (1, -1):
        offset = np.array([-dy, dx])*sign*(width/2-.14)
        a, d = p+offset, q+offset
        height = z+depth/2
        strip(b['veil'], (*a, height+.46), (*d, height+.46), (0, 0, .91), SKY)
        m.beam((*a, height+.93), (*d, height+.93), .10, .09, caps=False, col=IRON)
        for t in np.linspace(.025, .975, round(span/3.2)):
            pt = a + (d-a)*t
            strip(b['veil'], (*pt, height), (*pt, height+.93), (dx*.094, dy*.094, 0), ZINC)
        if lit:
            strip(b['amber'], (*a, z-depth/2-.08), (*d, z-depth/2-.08), (0, 0, .16))


def market(b):
    m = b['fabric']
    if b.lod == 2:
        # Three separated wings keep the slots of the arcade in the aerial silhouette.
        for shape in (WEST, CENTRE, EAST):
            m.prism(shape, -1, DECK, col=SKY)
            m.polygon(at(smaller(shape, .94), DECK+.22), col=TRIM)
        return
    if b.meta:
        b.meta.clear(LOT)
    m.prism(LOT, -1.22, .63, col=ZINC)
    m.prism(smaller(LOT, .985), .63, .76, col=lin('#C6C2B9'))
    for roof in (WEST, CENTRE, EAST):
        shopfront(b, roof)
    for u, v, w, d in [(-45, -1, 32, 19), (-12, .4, 35, 29), (14, 1., 21, 32)]:
        solid(b, HOUSE, u, v, 0, DECK, w, d)
    for u, v, w, d in [(-39, 7, 32, 46), (-7, .1, 33, 35), (17, -1.6, 17, 29)]:
        solid(b, OFFICE, u, v, 0, DECK, w, d)
    solid(b, (-26.5, -6., radians(12.8)), 0, 0, 0, DECK, 14.2, 43.3)
    # A pedestrian street separates the tower bases. Preserve gaps in both levels.
    for p, q, width in [((-41., 12.), (-4., 19.), 4.3), ((-37., -25.), (19., -32.7), 4.2),
                        ((-21., -8.4), (6., 2.), 5.5)]:
        walk(b, p, q, width, DECK-.56, .72, True)
    for p, q in [((-20., -17.), (12., -11.8)), ((-26., 6.), (1., 9.8))]:
        walk(b, p, q, 3.8, 5.4, .44)
    # Roof lights at the west end and beside the glazed office atrium.
    for axis, x, y, w, d in [(HOUSE, -40.2, -.8, 20., 8.), (OFFICE, 24.2, -1.8, 8., 23.)]:
        form(m, axis, x, y, DECK+.04, w+.84, d+.84, .33, IVORY)
        form(m, axis, x, y, DECK+.39, w, d, .16, SKY)
        if not b.lod:
            for t in np.arange(-w/2+.22, w/2, 1.85):
                form(m, axis, x+t, y, DECK+.56, .11, d, .09, ZINC)
            for t in np.arange(-d/2+.29, d/2, 2.56):
                form(m, axis, x, y+t, DECK+.56, w, .09, .08, IRON)
    if not b.lod:
        terrace(b)
        street(b)


def terrace(b):
    m = b['fabric']
    # Light wells and fans tucked into the service corners, outside the
    # residential balconies and slightly behind each parapet.
    for axis, x, y in [(OFFICE, -52.7, -11.), (OFFICE, -49., 23.),
                       (HOUSE, -50.5, -11.), (HOUSE, -22.7, -8.)]:
        form(m, axis, x, y, DECK+.04, 8.2, 4.1, .26, ZINC)
        form(m, axis, x, y, DECK+.30, 7.9, 3.7, .025, IRON, 'Z')
        for dx in (-2.36, 0., 2.36):
            form(m, axis, x+dx, y, DECK+.325, 1.96, 2.47, .74, TRIM)
            a, d = xy(axis, x+dx, y)
            m.cylinder((a, d, DECK+1.066), .79, .10, sides=8, col=IRON)
            form(m, axis, x+dx, y, DECK+1.17, 1.46, .19, .06, ZINC)
    # Perimeter frames and the two transverse fences of the rooftop court.
    axis, x, y, w, d = OFFICE, -36., 2.6, 15.5, 22.4
    form(m, axis, x, y, DECK+.045, w+.56, d+.56, .23, TRIM)
    form(m, axis, x, y, DECK+.29, w, d, .04, lin('#427671'))
    for i in (-1, 0, 1):
        form(m, axis, x+i*w*.41, y, DECK+.36, .1, d*.87, .03, TRIM)
        form(m, axis, x, y+i*d*.43, DECK+.36, w*.82, .1, .02, TRIM)
    for side in (-1, 1):
        for j in range(5):
            u = x-w/2+j*w/4
            form(m, axis, u, y+side*d/2, DECK+.36, .09, .09, 2.95, IRON)
        form(m, axis, x, y+side*d/2, DECK+3.31, w+.22, .09, .08, IRON)
        for j in range(1, 9):
            form(m, axis, x, y+side*d/2, DECK+.35+2.95*j/9, w, .03, .03, IRON, 'yY')
        for j in range(1, 6):
            form(m, axis, x+side*w/2, y-d/2+j*d/6, DECK+.36, .09, .09, 2.95, IRON)
        form(m, axis, x+side*w/2, y, DECK+3.31, .09, d, .08, IRON)
        form(m, axis, x+side*w/2, y, DECK+1.36, .05, d, .05, IRON)
    # The lower diagonal struts are visible from a pass along the avenue.
    for axis, x, y in [(HOUSE, 12., -16.4), (HOUSE, 22., -16.4), (OFFICE, -49., -18.)]:
        foot = (*xy(axis, x, y), .72)
        for dx in (-3.5, 3.5):
            m.beam(foot, (*xy(axis, x+dx, y), DECK-.62), .39, .53, col=ZINC)


def street(b):
    m = b['fabric']
    # Low, open shop canopies line the two south-facing service bays.
    for x, y, yaw, span in [(-103, -25, -5, 10.), (-91, -26, -5, 10.2),
                            (-72, -27.4, -5, 7.2), (-61, -28, -5, 10.2),
                            (21, -36.4, 25, 7.), (46, -24.1, 25, 11.), (59, -18, 25, 9.8)]:
        axis = (x, y, radians(yaw))
        form(m, axis, 0, 0, .76, span, 4.7, .24, IRON)
        form(m, axis, 0, 0, 3.7, span+.3, 4.98, .31, IRON, 'xXyYzZ')
        strip(b['amber'], (*xy(axis, -span/2, -2.47), 3.59),
              (*xy(axis, span/2, -2.47), 3.59), (0, 0, .2))
        for v in (-2.18, 2.18):
            for u in (-span*.47, span*.47):
                form(m, axis, u, v, .99, .14, .14, 2.71, IRON)
        for i in range(12):
            form(m, axis, span*(i-5.5)/12, 0, 4.01, span/20, 4.65, .1, lin('#BA9371'))
        for u in (-span*.27, 0, span*.27):
            form(m, axis, u, .25, 1., .15, .15, .65, IRON)
            form(m, axis, u, .25, 1.65, 1.1, 1.08, .075, TRIM)
            form(m, axis, u, 1.4, 1., 1.36, .48, .5, ZINC)
        b.light((*xy(axis, 0, -2.4), 3.61), color='#FFCB8B', size=1.33, period=0, kind='lamp', intensity=.7)
    # Rise to the south edge of the lower gallery. Align the final step
    # with the inclined plan of the bridge and support the flights below.
    slope = np.arctan2(5.2, 32.)
    gallery = (-20., -17., slope)
    for x in (10., 17.5):
        axis = (*xy(gallery, x, -1.9-7.2), slope)
        rise = (5.62-.76)/24
        for step in range(24):
            form(m, axis, 0, (step+.5)*.3, .76+step*rise, 2.7, .3, rise, TRIM)
        for dx in (-1.42, 1.42):
            m.beam((*xy(axis, dx, 0), .62), (*xy(axis, dx, 7.2), 5.48), .22, .4, col=ZINC)
            m.beam((*xy(axis, dx, 0), 1.7), (*xy(axis, dx, 7.2), 6.56), .12, .12, col=IRON)
            for y in (0, 2.4, 4.8, 7.2):
                form(m, axis, dx, y, .76+y*rise/.3, .105, .105, .94, IRON)
    for p, q in [((-123, -22.8), (-85, -26.3)), ((-54, -29.), (-38, -31.7)),
                 ((23., -42.), (87., -10.95)), ((-122., 5.), (79., 35.8))]:
        dist = hypot(p[0]-q[0], p[1]-q[1])
        for t in np.linspace(.01, .99, round(dist/4)):
            pt = p+np.subtract(q, p)*t
            m.cylinder((*pt, .76), .115, .86, sides=6, col=IRON)
    # Slightly varied crowns from two small six-sided fans. These are part of
    # the single static podium mesh, not separate tree models or billboards.
    for i, (x, y) in enumerate([(-136, -6), (-134, -12), (-113, -23.36),
                                (-82, -27), (-50, -29), (-39, -31), (-31, -33),
                                (31, -36), (36, -32.5), (53, -25), (67, -17),
                                (77, -12), (89, -6), (107, 6), (100, 15)]):
        m.cylinder((x, y, .69), 1.82, .6, sides=9, col=TRIM)
        m.cylinder((x, y, 1.3), 1.56, .06, sides=9, col=lin('#748049'))
        m.cylinder((x, y, 1.34), .15, 3.2, sides=6, cap_top=False, col=lin('#765939'))
        for top in range(2):
            contour = [(x+(2-.64*top)*cos(pi*j/3+i), y+(2-.64*top)*sin(pi*j/3+i)) for j in range(6)]
            z = 4.12 + i % 4*.35+top
            wrap(m, at(smaller(contour, .42), z-1.1), at(contour, z), lin('#49653A'))
            wrap(m, at(contour, z), at(smaller(contour, .48), z+1.23), lin('#71823B') if i % 2 else lin('#59753A'))
            m.polygon(at(smaller(contour, .48), z+1.23), col=lin('#87985B'))


def build(b):
    prepare(b)
    market(b)
    office(b)
    apartments(b)
    if not b.lod:
        bake_ao(b, distance=1.95, strength=.52, samples=16,
                skip=('led', 'amber', 'office', 'residence', 'porcelain'))
        # Preserve small changes in dark metals with a perceptual palette.
        for key in ('fabric', 'silver', 'veil'):
            rgb = np.asarray(b[key].col)
            b[key].col[:] = np.square(np.rint(np.sqrt(rgb)*127)/127).tolist()
    # The common mesh writer emits a UV set for every material. Constant
    # coordinates compress away on all the untextured sheet metal and glass.
    for key, mesh in b.mb.items():
        if b.lod == 2 or key not in ('office', 'residence'):
            mesh.uv[:] = [[(0., 0.)]*len(face) for face in mesh.f]
    return b
