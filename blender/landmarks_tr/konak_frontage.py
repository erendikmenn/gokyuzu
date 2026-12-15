"""The two façades facing the clock. Original low-rise models for Konak Square."""
from math import pi, cos, sin, radians, sqrt
import numpy as np

from istkit import lin, material, texture, extrude, ccw
from konak import Face, TAU, column, turned, finial, cupola
from konak_materials import grid, stroke
from konak_square import ground, garden


def tiles(n):
    """White ground, turquoise tile joints, cobalt leaves and a central palmette."""
    x, y = grid(n)
    u, v = x*2-1, y*2-1
    a = np.arctan2(u, v)
    r = np.hypot(u, v)
    ink = np.zeros((n, n, 3)) + [.87, .87, .806]
    for i in range(6):
        theta = TAU*i/6
        q = u*cos(theta)+v*sin(theta)
        t = u*sin(theta)-v*cos(theta)
        arc = np.hypot((q-.645)*.51, t)
        ink[arc < .169] = [.13, .56, .57]
        ink[arc < .092] = [.09, .23, .48]
        ink[arc < .046] = [.95, .91, .81]
    ink[r < .398+.089*np.cos(8*a)] = [.085, .19, .397]
    ink[r < .27+.081*np.cos(8*a)] = [.178, .57, .58]
    ink[r < .142] = [.917, .895, .76]
    ink[np.abs(np.hypot(1-abs(u), 1-abs(v))-.324)<.039] = [.15, .45, .64]
    ink[np.maximum(abs(u), abs(v)) > .951] = [.14, .38, .484]
    return ink


def brick(n):
    u, v = grid(n)
    row = np.floor(6*v).astype(int)
    mortar = np.clip(1-np.minimum((v*6)%1, ((u*3+row*.5)%1)*2)/.056, 0, 1)
    grain = np.random.default_rng(313)
    blocks = grain.uniform(.87, 1.03, (6, 3))[row, (u*3+row*.5).astype(int)%3]
    body = blocks[..., None]*np.array([.887, .794, .651])
    band = (v*3)%1
    reddish = (band<.16)
    body[reddish] *= np.array([.83, .58, .51])
    body[band<.035] = [.86, .81, .694]
    return (body*(1-.26*mortar[..., None])+grain.normal(0, .028, (n, n, 1)))


def roof_tiles(n):
    u, v = grid(n)
    rib = np.cos(u*TAU*16)
    row = v*11 % 1
    h = .88+.08*rib-.17*stroke(row-.018, .056, .027)
    return h[..., None]*np.array([.835, .387, .228])


def timber_sash(n):
    """Dark timber frame, divided panes and the soft blue reflection of the bay."""
    u, v = grid(n)
    w = .39 + .42*v + .08*np.sin(17*u+v*1.52)
    shade = np.where(v > .37+.043*np.cos(22*u), 1., .721)
    sky = (w*shade)[..., None]*np.array([.58, .723, .84])
    bars = (np.abs(u-.5) < .023) | (np.abs(v*4-.5-np.floor(v*4)) > .455)
    edge = (abs(u-.5) > .45) | (abs(v-.5) > .475)
    sky[bars] = [.25, .148, .118]
    sky[edge] = [.296, .171, .136]
    return sky


def materials(b):
    for key, surface, glow, power in [
        ('brickwork', '#DBC29D', '#F2B67B', .186),
        ('ceramic', '#518C91', '#71CCC3', .217),
        ('sash', '#433228', '#FFB768', .17),
        ('shutter', '#233244', '#9DABAB', .13),
        ('arcade', '#E8C883', '#FFBF79', .194),
        ('tile_roof', '#AE5331', '#9E5534', .041),
        ('leadwork', '#736F65', '#BFC8D2', .064),
    ]:
        b.M[key] = material('konak_'+key+'_emit', color=lin(surface), rough=.67,
                            emissive=lin(glow), emissive_strength=power)
    if b.lod < 2:
        for key, recipe, count, power in [('brickwork', brick, 256, .22), ('ceramic', tiles, 128, .375),
                                         ('tile_roof', roof_tiles, 256, .071)]:
            name = f'konak{b.lod}_'+key
            tile = texture(name, lambda: recipe(count if b.lod == 0 else 128))
            b.M[key] = material(name+'_emit', albedo=tile, rough=.718, emissive_img=tile, emissive_strength=power)
        glass = texture('konak_sash', lambda: timber_sash(128))
        b.M['shutter'] = material('konak_window_emit', albedo=glass, rough=.24, metal=.097,
                                  emissive_img=glass, emissive_strength=.23)
        b.M['amber_window'] = material('konak_window_lit_emit', albedo=glass, rough=.24, metal=.097,
                                        emissive=lin('#FFCA7E'), emissive_strength=.71)
    if not b.lod:
        for key, cloth in [('flag', '#E00C21'), ('flag_white', '#FFFCF3')]:
            b.M[key] = material('konak_'+key+'_emit', color=lin(cloth), emissive=lin(cloth),
                                emissive_strength=.36, rough=.78, double_sided=True)


def arch_window(b, f, width, height, sill, frame='stair', pane='shutter'):
    side = width*.5
    f.panel(b[frame], -side, side, sill, sill+height, .055)
    f.panel(b[pane], -side+.116, side-.116, sill+.079, sill+height-.15, .071)
    if b.lod:
        return
    f.solid(b[frame], 0, sill-.073, .103, width+.171, .131, .204)
    f.solid(b[frame], 0, sill+height-.112, .096, width+.171, .182, .23)
    f.panel(b['sash'], -.037, .037, sill, sill+height, .086)
    for v in (.29, .59, .84):
        level = sill+height*v
        f.panel(b['sash'], -side+.073, side-.073, level-.026, level+.026, .088)


def yali_portal(b, f, floor):
    """The turquoise tiled surround and deeply carved crest above the west door."""
    f.panel(b['teal'], -1.39, 1.39, floor+.078, floor+4.53, .031)
    arch_window(b, f.sub(0, .061), 1.769, 3.1, floor+.071, 'ivory', 'sash')
    for sign in (-1, 1):
        f.solid(b['trim'], sign*.958, floor+.08, .141, .272, 3.29, .19)
    f.solid(b['trim'], 0, floor+3.25, .132, 2.36, .202, .39)
    if b.lod:
        b['ivory'].tri(f(-1.15, floor+3.45, .181), f(1.15, floor+3.45, .181), f(0, floor+4.24, .181))
        return
    for j in range(9):
        x = -1.112+j*.278
        f.panel(b['jade'], x-.006, x+.006, floor+.078, floor+4.53, .046)
    for j in range(1, 16):
        y = floor+.278*j
        f.panel(b['jade'], -1.39, 1.39, y-.007, y+.007, .047)
    f.panel(b['lace'], -.807, .807, floor+2.758, floor+3.17, .174, repeat=(4, 1))
    for sign in (-1, 1):
        for i in range(2):
            u = sign*(.211+.353*i)
            for j in range(3):
                z = floor+.233+j*.704
                f.solid(b['wood'], u, z, .146, .291, .579, .047)
        profile = [(0, .89), (.088, .71), (.146, .68), (.138, .592), (.247, .527),
                   (.381, .331), (.553, .276), (.762, .193), (.95, .22), (1.091, .355), (1.164, .399)]
        for (x, h), (u, v) in zip(profile, profile[1:]):
            x, u = x*sign, u*sign
            y = floor+3.452
            a, c = f(x, y+h, .245), f(u, y+v, .245)
            b['lace'].quad_facing(f(x, y, .245), f(u, y, .245), c, a, f.n,
                                  uv=[(x, 0), (u, 0), (u, v), (x, h)])
            b['trim'].quad(a, c, f(u, y+v, .09), f(x, y+h, .09))
            b['trim'].quad(a, c, f(u, y+v-.043, .252), f(x, y+h-.043, .252))


def pointed_window(b, f, floor):
    # The tile panel continues above each grille into a pointed arch.
    level = floor+3.59
    outline = ((1.055, 0.), (.955, .448), (.733, .766), (0., 1.36))
    for sign in (-1, 1):
        for (x, z), (u, v) in zip(outline, outline[1:]):
            x, u = sign*x, sign*u
            b['trim'].tri_facing(f(0, level, .069), f(x, level+z, .069), f(u, level+v, .069), f.n)
            b['ceramic'].tri_facing(f(0, level+.13, .083), f(x*.753, level+.13+z*.691, .083),
                                    f(u*.753, level+.13+v*.691, .083), f.n,
                                    uv=[(0, 0), (2*x, 2*z), (2*u, 2*v)])


def mosque(b):
    # Yalı Camii's octagonal hall, high tiled windows and small stone minaret.
    centre = (52.33, 19.79)
    floor = 1.312
    angle = radians(-2.3)
    a = 5.012
    corners = [Face(angle+i*pi/4, a, centre)(-a*(sqrt(2)-1), 0)[:2] for i in range(8)]
    def offset(s):
        return [(centre[0]+(x-centre[0])*s, centre[1]+(y-centre[1])*s) for x, y in corners]
    extrude(b['stair'], offset(1.063), -.56, floor)
    extrude(b['brickwork'], ccw(corners), floor, floor+5.37, ts_u=2.62, ts_v=2.82)
    extrude(b['sand'], offset(1.046), floor+5.37, floor+5.55)
    if b.lod < 2:
        for i in range(8):
            f = Face(angle+i*pi/4, a, centre)
            if i == 3:
                yali_portal(b, f, floor)
                continue
            f.panel(b['ceramic'], -1.32, 1.32, floor+.49, floor+5.113, .029, repeat=(7, 12))
            f.panel(b['trim'], -1.055, 1.055, floor+.715, floor+3.59, .062)
            f.panel(b['shutter' if i % 3 else 'amber_window'], -.855, .855, floor+.91, floor+3.49, .084)
            pointed_window(b, f, floor)
            if not b.lod:
                for u in (-.60, -.38, 0, .38, .60):
                    f.panel(b['sash'], u-.033, u+.033, floor+.902, floor+3.49, .107)
                for j in range(7):
                    h = floor+1.122+j*.366
                    f.panel(b['iron'], -.847, .847, h, h+.041, .125)
                b.light(f(0, floor+4.94, .217), color='#ffd895', size=.9, period=0, kind='lamp', intensity=.53)
        extrude(b['trim'], offset(1.088), floor+5.53, floor+5.71)
    if b.lod == 2:
        cupola(b, centre, floor+5.521, 4.94, 3.446, 'leadwork')
    else:
        n = 36 if not b.lod else 18
        profile = [(floor+5.522+3.446*sin(a), max(.038, 4.942*cos(a))) for a in np.linspace(0, pi/2, 7)]
        turned(b['leadwork'], centre, profile, n)
        if not b.lod:
            # Lead seams follow the curvature to the lantern instead of crossing
            # it as straight lines. A shallow lip catches grazing sunlight.
            for i in range(n):
                g = Face(i*TAU/n, centre=centre)
                for (h, r), (z, s) in zip(profile, profile[1:]):
                    b['leadwork'].quad(g(-.049, h+.009, r+.018), g(.009, h+.074, r+.064),
                                       g(.009, z+.074, s+.064), g(-.049, z+.009, s+.018))
    if b.lod < 2:
        finial(b, centre, floor+8.95, 1.125, True)
    if b.meta:
        b.meta.capsule((*centre, 1.26), (*centre, 5.24), 5.05, 'Konak · Yalı Camii', True)
    tower = (53., 25.75)
    turned(b['brickwork'], tower, [(.81, 1.13), (5.79, 1.11), (6.8, .754), (17.74, .67), (18.02, .738)], [16, 12, 8][b.lod])
    turned(b['sand'], tower, [(13.19, .69), (13.82, 1.331), (14.06, 1.415), (14.71, 1.278)], [20, 14, 8][b.lod], True)
    if not b.lod:
        for i in range(16):
            f = Face(TAU*i/16, 1.318, tower)
            f.panel(b['lace'], -.258, .258, 14.011, 14.7, .061)
            f.solid(b['sand'], 0, 13.77, -.218, .237, .384, .304)
        turned(b['trim'], tower, [(14.7, 1.286), (14.806, 1.367)], 20)
    turned(b['leadwork'], tower, [(18., .775), (21.29, .071)], [14, 10, 7][b.lod])
    if b.lod < 2:
        finial(b, tower, 21.25, .785, True)
    if b.meta:
        b.meta.capsule((*tower, 1.2), (*tower, 17.6), .84, 'Konak · Yalı Camii minaresi', True)
        b.meta.capsule((*tower, 17.6), (*tower, 22.16), .31, 'Konak · Yalı Camii minaresi')


def lettering(b, f):
    """Draw the visible public building inscription with short bronze strokes."""
    letters = {
        'T': ['0646', '2620'], 'C': ['451605011040'], 'İ': ['0646', '2620', '0040', '2728'],
        'Z': ['06460040'], 'M': ['0006234640'], 'R': ['00063645433303', '2340'],
        'L': ['060040'], 'H': ['0600', '4640', '0343'], 'Ü': ['060110304146', '1718', '3738'],
        'K': ['0600', '0346', '0340'], 'E': ['46060040', '0333'], 'O': ['163645413010010516'],
        'N': ['00064046'], 'A': ['002640', '1232'], 'Ğ': ['451605011030424323', '172637'],
        'I': ['0646', '2620', '0040'],
    }
    for text, y, step in [('T C', 19.608, .371), ('İZMİR İLİ', 19.037, .405),
                          ('HÜKÜMET KONAĞI', 18.44, .415)]:
        for i, ch in enumerate(text):
            left = (i-len(text)/2)*step+.13*step
            if ch == ' ':
                continue
            for item in letters[ch]:
                points = [(left+step*int(u)/6, y+step*int(v)/6.5) for u, v in zip(item[::2], item[1::2])]
                for (x0, y0), (x1, y1) in zip(points, points[1:]):
                    length = max(.0001, ((x1-x0)**2+(y1-y0)**2)**.5)
                    dx, dy = (y1-y0)*.034/length, (x0-x1)*.034/length
                    b['iron'].quad(f(x0-dx, y0-dy), f(x0+dx, y0+dy), f(x1+dx, y1+dy), f(x1-dx, y1-dy))


def colonnade(b, f, centre, step, z0, z1, depth, width):
    for i in range(4):
        u = centre+(i-1.5)*step
        column(b, f(u, 0), z0, z1-1.22, width, 'stair')
        f.solid(b['trim'], u, z0-.03, 0, width*2.6, .51, width*2.6)
    for i in range(3):
        u = centre+(i-1)*step
        n = 10 if not b.lod else 6
        def edge(k, d):
            a = pi*k/n
            return f(u+step*.5*cos(a), z1-1.302+.934*sin(a), d)
        for j in range(n):
            a, c = edge(j, .17), edge(j+1, .17)
            b['sand'].quad(a, c, f(u+step*.5*cos(pi*(j+1)/n), z1, .17), f(u+step*.5*cos(pi*j/n), z1, .17))
            if not b.lod:
                b['ivory'].quad_facing(a, c, edge(j+1, -depth), edge(j, -depth), (0, 0, -1))
        if not b.lod:
            b.light(f(u, z1-.65, -.94), color='#ffe7b5', size=1.56, period=0, kind='lamp', intensity=.67)


def balcony(b, f, width, z):
    f.solid(b['iron'], 0, z+1.014, .026, width, .052, .099)
    if not b.lod:
        for u in np.linspace(-width*.5, width*.5, int(width/.179)+1):
            f.panel(b['iron'], u-.024, u+.024, z, z+1.03, .032)


def government_house(b):
    # Two storeys and three porticoes frame the square. Four shorter roof
    # planes follow the L-shaped rear court and meet the retained street block.
    from istkit import gable_hip
    from konak import symbol

    angle = radians(169.1)
    f = Face(angle, centre=(75.84, -19.2))
    outline = [(-21.39, 0), (21.1, 0), (21.1, -70), (2.64, -70), (2.64, -52.4), (9.19, -52.4),
               (9.19, -22.41), (-17.95, -22.41), (-17.95, -12.76), (-21.39, -12.76)]
    ring = [f(u, 0, d)[:2] for u, d in outline]
    extrude(b['arcade'], ring, .68, 18.36, top=True)
    for u, d, hl, hs, z, height, a in [
        (-.18, -6.44, 21.9, 6.95, 18.36, 2.56, angle+pi/2),
        (-4.39, -17.45, 14.1, 5.3, 18.355, 1.78, angle+pi/2),
        (15.2, -41.2, 29.39, 6.47, 18.36, 2.01, angle),
        (5.91, -61.27, 9.33, 3.68, 18.36, 1.41, angle),
    ]:
        gable_hip(b['tile_roof'], *f(u, 0, d)[:2], a, hl, hs, z, height, ts=5.)
        if b.meta:
            b.meta.obox(f(u, (3.29+z+height)/2, d), (-sin(a), cos(a)),
                        hl, hs, (z+height-3.29)/2, 'Konak · Hükümet Konağı')
    f.solid(b['trim'], -.15, 17.68, .02, 42.8, .637, .63)
    f.solid(b['trim'], -.15, 11.44, .006, 42.7, .217, .352)
    f.solid(b['sand'], -.15, .53, .021, 42.8, 4.54, .41)
    # Projecting central balcony and slender triangular pediment.
    f.solid(b['arcade'], 0, 11.44, 1.45, 11.56, 6.87, 3.07)
    f.solid(b['trim'], 0, 11.38, 1.49, 11.71, .39, 3.46)
    if b.meta:
        b.meta.obox(f(0, 12.53, 1.51), (-sin(angle), cos(angle)), 1.62, 5.86, 7.98, 'Konak · revak')
        b.meta.obox(f(0, 4.23, 5.14), (-sin(angle), cos(angle)), 2.43, 6.14, 1.72, 'Konak · merdiven')
    b['arcade'].tri(f(-5.8, 18.295, 2.99), f(5.8, 18.295, 2.99), f(0, 20.893, 2.99))
    for sign in (-1, 1):
        a, c = f(sign*5.84, 18.315, 3.), f(0, 20.979, 3.)
        b['tile_roof'].quad_facing(a, c, f(0, 20.979, -3.31), f(sign*5.84, 18.315, -3.31), (0, 0, 1))
        b['trim'].beam(a, c, .436, .236, up=f.n)
    if b.lod == 2:
        return
    for centre, step, depth, sill in [(-16.9, 2.59, .22, 5.61), (-9.28, 2.207, .19, 5.67),
                                       (0., 3.34, 3.05, 5.78), (9.28, 2.207, .19, 5.67), (16.67, 2.59, .22, 5.61)]:
        for j in (-1, 0, 1):
            u = centre+j*step
            screen = 'amber_window' if (round(abs(u)*5)+j)%4 == 0 else 'shutter'
            arch_window(b, f.sub(u, depth), 2.17 if not centre else 1.594, 3.8, 12.608, pane=screen)
            arch_window(b, f.sub(u, .022), 2.135 if not centre else 1.539,
                        4.32 if not centre else 3.261, sill, pane='sash' if not centre else screen)
            if not b.lod:
                f.solid(b['trim'], u, 16.429, depth+.133, 2.384 if not centre else 1.84, .153, .343)
        if abs(centre) < 13:
            d = 2.91 if not centre else 1.24
            top = 11.428 if not centre else 10.84
            colonnade(b, f.sub(0, d), centre, step, sill, top, d, .194 if not centre else .141)
            if centre:
                f.solid(b['trim'], centre, top-.025, d*.5, 6.91, .38, d+.379)
            balcony(b, f.sub(centre, d+.181), 11.12 if not centre else 6.75, top+.344)
    for i in range(12):
        h = 5.803-(i+1)*.214
        f.solid(b['sand'], 0, .73, 3.32+i*.356, 11.95, h-.73, .427)
    for sign in (-1, 1):
        for u in (5.551, 12.92, 20.99):
            f.solid(b['trim'], sign*u, 5.0, .286, .405, 12.74, .327)
        f.solid(b['stair'], sign*6.05, 2.48, 5.21, .51, 3.52, 4.42)
    if not b.lod:
        lettering(b, f.sub(0, 3.097))
        # Rear and side elevations are visible from the approaches over Kemeraltı.
        for sign, length in [(-1, 12.64), (1, 69.88)]:
            side = Face(angle+sign*pi/2, centre=f(21.11 if sign > 0 else -21.402, 0))
            for j in range(int(length/3.6)):
                g = side.sub(sign*(j*3.6+2.17), .03)
                for z in (7.24, 12.88):
                    g.panel(b['trim'], -.814, .814, z-.12, z+3.081)
                    g.panel(b['shutter' if j % 3 else 'amber_window'], -.715, .715, z, z+2.96, .025)
                    g.panel(b['sash'], -.042, .042, z, z+2.96, .048)
        for sign in (-1, 1):
            v = f.sub(sign*7.71, 8.94)
            z0 = ground(v.x, v.y)
            turned(b['iron'], (v.x, v.y), [(z0-.25, .099), (23.46, .062)], 8)
            turned(b['gilt'], (v.x, v.y), [(23.428, .122), (23.72, .046)], 8, True)
            def cloth(u, h, d=0.):
                return v(u, h-.096*u, d+.173*sin(3.91*u+.32*h+sign))
            for i in range(10):
                u = i*.257
                b['flag'].quad(cloth(u, 21.667), cloth(u+.257, 21.667),
                               cloth(u+.257, 23.38), cloth(u, 23.38))
            for side in (-1, 1):
                symbol(b, cloth, .914, 22.522, .461, side*.055, 'flag_white')
            lawn = f.sub(15.4*sign, 1.63)
            garden(b, lawn.x, lawn.y, angle, 10.74, 2.5)


def frontage(b):
    materials(b)
    mosque(b)
    government_house(b)
