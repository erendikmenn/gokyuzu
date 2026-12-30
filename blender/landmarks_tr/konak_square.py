"""Konak Square streetscape. The local origin is the clock tower, north is +Y."""
from math import cos, sin, pi, radians
import numpy as np

from istkit import lin, material, texture
from konak import Face, AXIS, TAU, turned, symbol
from konak_materials import grid, cobblestones


# Control heights relative to the monument platform, sampled from the game's
# graded 8 m Copernicus terrain. The square falls gently towards the waterfront.
X = [-72, -55, -39, -24, 0, 19, 31, 43, 55, 68, 82, 96]
Y = [-56, -42, -31, -20, -10, 0, 15, 30, 44, 61]
H = np.array([
    [-.36, -.26, -.13, .03, .41, 1.06, 1.78, 2.81, 3.96, 4.98, 5.53, 5.83],
    [-.40, -.27, -.13, -.02, .10, .37, .83, 1.65, 2.74, 3.99, 4.85, 5.22],
    [-.45, -.28, -.11, -.02, .01, .09, .36, .99, 1.96, 3.21, 4.27, 4.72],
    [-.53, -.29, -.09, -.01, 0, .01, .12, .59, 1.41, 2.59, 3.71, 4.23],
    [-.62, -.31, -.08, 0, 0, 0, .04, .39, 1.10, 2.19, 3.27, 3.81],
    [-.73, -.36, -.08, 0, 0, 0, .02, .31, .93, 1.92, 2.92, 3.43],
    [-.92, -.48, -.13, -.01, 0, 0, .05, .34, .91, 1.77, 2.60, 2.98],
    [-1.1, -.65, -.28, -.07, -.01, .03, .17, .53, 1.11, 1.88, 2.51, 2.75],
    [-1.21, -.82, -.45, -.20, -.02, .15, .41, .87, 1.49, 2.18, 2.61, 2.77],
    [-1.19, -.91, -.58, -.31, .07, .5, .92, 1.5, 2.12, 2.61, 2.89, 3.04],
])
GARDENS = [(-30., -4., 25.), (27., 19.5, 26.3), (35.1, 4.5, 17.3)]     # centre and length, all 3.86 wide


def ground(x, y):
    i = min(len(Y)-2, max(0, int(np.searchsorted(Y, y)-1)))
    t = np.clip((y-Y[i])/(Y[i+1]-Y[i]), 0., 1.)
    return .113 + np.interp(x, X, H[i]*(1-t)+H[i+1]*t)


def apron(n, night):
    """Ground immediately around the stairs, lit by the four side pavilions."""
    u, v = grid(n)
    x, y = (u-.5)*20, (v-.5)*20
    # Match the surrounding cobble courses where the inset meets the street.
    dx, dy = x*cos(AXIS)+y*sin(AXIS), y*cos(AXIS)-x*sin(AXIS)
    # The outer step has four diagonal projections and broad flat entrance edges.
    a, c = abs((dx+dy)*.70710678), abs((dy-dx)*.70710678)
    r = np.maximum(a, c)
    dist = np.maximum(r-6.1, np.minimum(np.minimum(a, c)-1.88, np.maximum(abs(dx), abs(dy))-4.074))
    occlusion = 1-.321*np.exp(-np.maximum(dist, 0)/.38)
    if not night:
        rows = ((-dy/4.26 % 1)*512).astype(int) % 512
        cols = ((dx/4.26 % 1)*512).astype(int) % 512
        return cobblestones(512)[rows, cols]*occlusion[..., None]
    glow = .176*np.exp(-((r-5.931)**2+np.minimum(a, c)**2)/7.2)
    glow += .121*np.exp(-((np.hypot(dx, dy)-4.72)**2)/8.)
    glow *= np.clip((10-np.maximum(abs(x), abs(y)))*.34, 0., 1.)
    energy = np.array([1., .675, .351])*glow[..., None]+.027
    # Keep dark gradients in a useful compression range. This map varies much
    # more slowly than the grout, so its setts use the mean stone reflectance.
    mean = np.array([.69, .65, .60])
    return mean*np.power(energy*occlusion[..., None]/.184, .455)


def street_finishes(b):
    def fibre(n):
        u, v = grid(n)
        cut = np.abs((7*u+13*v) % 1-.5) + np.abs((7*u-13*v) % 1-.5)
        tone = .56+.36*np.clip(cut*1.62, 0, 1)
        tone += np.random.default_rng(5312).normal(0, .04, (n, n))
        return tone[..., None]*np.array([.55, .42, .29])
    if not b.lod:
        bark = texture('konak_fibre', lambda: fibre(256))
        b.M['bark'] = material('konak_fibre_emit', albedo=bark, rough=.84, emissive=lin('#AE7950'), emissive_strength=.10)
        # Spiral fairy lights are baked into the two trunks. No point sprite per bulb.
        def fairy_lights():
            u, v = grid(256)
            dot = np.hypot((u*8) % 1-.5, (v*4+u) % 1-.5)
            light = .019+.94*np.exp(-dot**2/.005)+.24*np.exp(-dot**2/.047)
            return light[..., None]**.455*np.array([1., .806, .469])
        bulbs = texture('konak_lights', fairy_lights)
        b.M['palm'] = material('konak_palm_emit', albedo=bark, rough=.82, emissive_img=bulbs, emissive_strength=.92)
        # A warm pool is baked into the setts underneath a light. It does not
        # introduce a dynamic point light, receiver pass or transparent mesh.
        def lamp_pool():
            u, v = grid(256)
            dist = (u-.5)**2 + (v-.5)**2
            energy = .014+.37*np.maximum(1-4.1*dist, 0)**2
            shadow = np.clip(np.sqrt(dist)*17, .13, 1.)
            amber = np.clip((energy-.014)*6.3, 0, 1)[..., None]
            return (energy*shadow)[..., None]**.455*(np.array([1., .96, .9])-amber*np.array([0, .21, .38]))
        pool = texture('konak_ground_lamp', lamp_pool)
        rocks = texture('konak_setts', lambda: cobblestones(256))
        b.M['lit_paving'] = material('konak_lit_paving_emit', albedo=rocks, rough=.85,
                                     emissive_img=pool, emissive_strength=.99)
        paving = texture('konak_steps', lambda: apron(512, False), 'jpg')
        ground_light = texture('konak_flood', lambda: apron(128, True), 'png')
        b.M['flood'] = material('konak_flood_emit', albedo=paving, rough=.83,
                                emissive_img=ground_light, emissive_strength=.184)
    else:
        b.M['bark'] = b.M['wood']
    b.M['lawn'] = material('konak_lawn_emit', color=lin('#788445'), emissive=lin('#797638'),
                            emissive_strength=.068, rough=.93)
    b.M['spray'] = material('konak_spray_emit', color=lin('#B0D2CE'), emissive=lin('#A9DAF8'),
                             emissive_strength=.23, metal=.19, rough=.26, double_sided=True)


def slabs(b, xsteps, ysteps):
    # Taper into the existing street beds. Keep local UV scale and grout
    # continuous across faces.
    def vert(x, y):
        e = min(x+65, 85-x, y+49, 53-y)
        return x, y, ground(x, y)-max(0., 1-e/3.5)*.55
    def uv(x, y, _):
        return (x*cos(AXIS)+y*sin(AXIS))/4.26, (y*cos(AXIS)-x*sin(AXIS))/4.26
    for x0, x1 in zip(xsteps, xsteps[1:]):
        for y0, y1 in zip(ysteps, ysteps[1:]):
            pts = [vert(x0, y0), vert(x1, y0), vert(x1, y1), vert(x0, y1)]
            if not b.lod and min(x0, y0) >= -10 and max(x1, y1) <= 10:
                b['flood'].quad(*pts, uv=[(x*.05+.5, y*.05+.5) for x, y, _ in pts])
            else:
                b['court'].quad(*pts, uv=[uv(*v) for v in pts])


def paving(b):
    slabs(b, np.linspace(-65, 85, 31 if b.lod == 0 else 13),
          [-49, *range(-45, 51, 5), 53] if not b.lod else np.linspace(-49, 53, 9))
    # Basalt bands in the buff paving and broad, precisely mitred approach paths.
    count = 56 if not b.lod else 24
    if b.meta:
        b.meta.clear([(-56, -37), (68, -37), (69, 21), (46, 33), (20, 44), (-48, 45)])
    def plan(a, r):
        x, y = cos(a)*r, sin(a)*r
        return x, y, ground(x, y)+.033
    for i in range(count):
        a, q = TAU*i/count+AXIS, TAU*(i+1)/count+AXIS
        for inner, outer, mat in [(7.01, 7.21, 'basalt'), (7.21, 7.79, 'stair'), (7.79, 7.94, 'basalt'),
                                  (12.80, 13.07, 'basalt'), (21.09, 21.37, 'basalt')]:
            b[mat].quad(plan(a, inner), plan(a, outer), plan(q, outer), plan(q, inner))
        if not b.lod and i % 2 == 0:
            b['basalt'].quad(plan(a, 7.94), plan(a, 12.81), plan(a+.009, 12.81), plan(a+.009, 7.94))
    for i in range(8):
        f = Face(AXIS+i*pi/4)
        for side in (-1, 1):
            def point(x, r):
                x, y, _ = f(x, 0, r)
                return (x, y, ground(x, y)+.044)
            a, c = side*1.85-.136, side*1.85+.136
            for start, end in [(13.04, 21.16), (21.32, 26.6)]:
                b['basalt'].quad(point(a, start), point(a, end), point(c, end), point(c, start))


def lamp(b, x, y, angle=0):
    z = ground(x, y)
    if not b.lod:
        pts = [(x+i, y+j, ground(x+i, y+j)+.061) for i, j in [(-2, -2), (2, -2), (2, 2), (-2, 2)]]
        b['lit_paving'].quad(*pts, uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    profile = [(z-.15, .175), (z+.12, .17), (z+.35, .104), (z+3.5, .061)] if not b.lod else [(z-.2, .117), (z+3.49, .079)]
    turned(b['iron'], (x, y), profile, [8, 5][b.lod])
    turned(b['amber'], (x, y), [(z+3.45, .114), (z+3.98, .372)], 8, cap=True)
    if not b.lod:
        turned(b['iron'], (x, y), [(z+3.97, .39), (z+4.04, .368)], 8)
        turned(b['amber'], (x, y), [(z+4.015, .35), (z+4.089, .092)], 8, cap=True)
        for i in range(5):
            a = TAU*i/5
            p = Face(a, centre=(x, y))
            b['iron'].beam(p(0, z+3.45, .122), p(0, z+4.05, .38), .027, .031, caps=False)
        symbol(b, Face(angle, centre=(x, y)), -.037, z+4.43, .339, 0, 'iron')
        b.light((x, y, z+3.9), color='#ffdfa3', size=1.31, period=0, kind='lamp', intensity=.8)


def bench(b, x, y, a):
    f = Face(a, centre=(x, y))
    z = ground(x, y)
    for u in (-.782, .782):
        f.solid(b['iron'], u, z-.13, 0, .14, .601, .506)
        f.solid(b['iron'], u, z+.43, -.187, .106, .481, .077)
    if not b.lod:
        for i in range(4):
            f.solid(b['wood'], 0, z+.427, -.16+i*.133, 1.99, .058, .123)
            f.solid(b['wood'], 0, z+.513+i*.115, -.195-i*.022, 1.99, .104, .064)
    else:
        f.solid(b['wood'], 0, z+.42, .04, 1.98, .08, .546)
        f.solid(b['wood'], 0, z+.501, -.19, 1.98, .438, .07)


def palm(b, x, y, height, seed, hero):
    """Date palms with arcing fronds. At distance each leaf becomes one folded vane."""
    rng = np.random.default_rng(seed)
    z = ground(x, y)
    n = [11, 7, 4][b.lod]
    lean = rng.uniform(-.33, .33)
    foliage = (x+lean, y-.14, z+height)
    def trunk(u, a, r):
        return x+lean*u+r*cos(a), y-.14*u+r*sin(a), z+height*u
    steps = [(-.023, .408), (.061, .315), (.79, .264), (.91, .314), (.958, .496), (1, .47)] if not b.lod else [(-.04, .344), (1, .31)]
    for (u0, r0), (u1, r1) in zip(steps, steps[1:]):
        for j in range(n):
            a, c = TAU*j/n, TAU*(j+1)/n
            bark = 'palm' if not b.lod and hero and u0 >= .06 and u1 < .86 else 'bark'
            b[bark].quad(trunk(u0, a, r0), trunk(u0, c, r0), trunk(u1, c, r1), trunk(u1, a, r1),
                           uv=[(j/n, u0*6), ((j+1)/n, u0*6), ((j+1)/n, u1*6), (j/n, u1*6)])
    if b.lod < 2:
        turned(b['basalt'], (x, y), [(z-.11, .99), (z+.172, .979)], 10, cap=True)
        turned(b['lawn'], (x, y), [(z+.162, .86), (z+.192, .86)], 10, cap=True)
    if b.lod == 0 and hero:
        for j in range(16):
            a, c = TAU*j/16, TAU*(j+1)/16
            f = Face(a, centre=(x, y))
            g = Face(c, centre=(x, y))
            b['iron'].beam(f(0, z+.074, 1.06), f(0, z+.484, 1.06), .027, .03, caps=False)
            b['iron'].beam(f(0, z+.437, 1.06), g(0, z+.437, 1.06), .031, .032, caps=False)
    if not b.lod:
        b.ccap((x, y, z), foliage, .315, True)
    leaves = ([31, 18, 6] if hero else [18, 10, 6])[b.lod]
    for i in range(leaves):
        a = 2.399963*i + seed*.41
        scale = min(height/11, 1.05)
        span = rng.uniform(3.21, 4.43)*scale
        high = i/(leaves-1)
        bend = rng.uniform(-.39, .39)
        length = span*(1-.51*high**3)
        lift = 4.4*scale*(1+.27*high)
        droop = (-2.56+high*5.14)*scale
        base = Face(a, centre=foliage)
        steps = (10 if hero else 4) if not b.lod else (3 if b.lod == 1 else 1)
        tone = .56 + high*.58 + rng.uniform(-.12, .12)
        col = (tone, tone*(.83+.16*high), tone*.82)
        def pt(t, sign, tip=False):
            u = t*t*bend + sign*(.485 if tip else .229)*sin(pi*t)**.54
            h = foliage[2]+t*droop+t*(1-t)*lift
            return base(u, h-abs(sign)*(.16 if tip else .06), length*t)
        for j in range(steps):
            t, q = j/steps, (j+1)/steps
            if b.lod == 2:
                b['frond'].tri(pt(0, 0), pt(.42, -2), pt(1, 0), col=col)
                b['frond'].tri(pt(0, 0), pt(.42, 2), pt(1, 0), col=col)
            else:
                if j == 0:
                    b['frond'].tri(pt(0, 0), pt(q, 1), pt(q, -1), col=col)
                elif j == steps-1:
                    b['frond'].tri(pt(t, -1), pt(t, 1), pt(1, 0), col=col)
                else:
                    b['frond'].quad(pt(t, -1), pt(t, 1), pt(q, 1), pt(q, -1), col=col)
                if not b.lod:
                    for sign in (-1, 1):
                        b['frond'].tri(pt(t, 0), pt(q, 0), pt(min(.985, q+.084), sign, True), col=col)

def pool(b):
    """The long western fountain, with a stepped stone coping and a line of fans."""
    f = Face(radians(-17), centre=(-46.87, 25.92))
    f.solid(b['basalt'], 0, -.94, 0, 54.36, .972, 5.21)
    f.solid(b['water'], 0, .027, 0, 53.98, .072, 4.88)
    for sign in (-1, 1):
        f.solid(b['stair'], 0, .022, sign*2.514, 54.53, .216, .32)
        f.solid(b['stair'], sign*27.056, .022, 0, .315, .216, 5.07)
    if not b.lod:
        for k in range(20):
            u = -25.5+k*2.685
            h = .877+.427*cos(.85*k)
            for x, side in [(-.22, -1), (0, 1), (.179, -1)]:
                b['spray'].tri(f(u+x-.05, .11), f(u+x, .11, side*.08),
                               f(u+x+.106, h, side*.13))
            if k % 2:
                b.light(f(u, .21), color='#a9d8fa', size=.61, period=0, kind='lamp', intensity=.63)


def garden(b, x, y, a, length, width):
    f = Face(a, centre=(x, y))
    z = ground(x, y)
    f.solid(b['basalt'], 0, z-.32, 0, length, .67, width)
    f.solid(b['lawn'], 0, z+.335, 0, length-.53, .078, width-.4)
    if not b.lod:
        for i in range(round(length/2)-1):
            j = -length/2+2*i+2
            for sign in (-1, 1):
                f.solid(b['frond'], j, z+.382, sign*(width*.5-.67), 2.06, .443+.11*sin(i), .709)


def far_square(b):
    """The square from 3 km on: paving, pool and lawns in plain colours. The paving keeps the near one's heights within
    16 cm, so the ground covers the same edges. (Without it the aerial picture lay where the paving had just been.)"""
    slabs(b, [-65, -52.5, -15, 22.5, 35, 47.5, 72.5, 85], [-49, -36.25, -10.75, 14.75, 40.25, 53])
    def top(mesh, f, z, length, width):
        u, d = length/2, width/2
        mesh.quad(f(-u, z, -d), f(-u, z, d), f(u, z, d), f(u, z, -d))
    top(b['water'], Face(radians(-17), centre=(-46.87, 25.92)), .22, 53.98, 4.88)
    for x, y, length in GARDENS:
        top(b['lawn'], Face(AXIS, centre=(x, y)), ground(x, y)+.6, length-.53, 3.46)


def square(b):
    street_finishes(b)
    if b.lod == 2:
        far_square(b)
    if b.lod < 2:
        paving(b)
        pool(b)
        for x, y, length in GARDENS:
            garden(b, x, y, AXIS, length, 3.86)
        # Benches face the monument and the western fountain. Keep the east-west
        # path, the northern edge and both central palm circles unobstructed.
        for x, y, a in [(-23.3, 5.6, AXIS), (25.6, -5.9, AXIS+pi)]:
            side = Face(a, centre=(x, y))
            for k in (-15, -10, -5.2, 5.2, 10, 15):
                u, v, _ = side(k, 0)
                bench(b, u, v, a)
            for k in (-17, -7.5, 7.5, 17):
                u, v, _ = side(k, 0)
                lamp(b, u, v, a)
        for x, y in [(-13.7, 19.5), (11.3, 18.4), (12.9, -20.73), (-12.6, -18.67)]:
            lamp(b, x, y, AXIS)
    # Two mature palms flank the clock. This line of street trees follows the
    # locations in the OSM survey of the southern end of the square.
    palm(b, -2.05, 11.35, 11.9, 231, True)
    palm(b, -5.84, -8.59, 13.5, 257, True)
    if b.lod < 2:
        for i, (x, y) in enumerate([(-39.17, -25.71), (-33.48, -27.24), (-26.34, -29.33),
                                    (-19.47, -31.34), (-5.35, -34.77), (5.94, -36.1),
                                    (55.08, -1.), (61.34, 23.29)]):
            palm(b, x, y, 8.4+1.27*sin(i*4.6), 440+i, False)
