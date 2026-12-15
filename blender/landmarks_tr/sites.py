"""Regional monuments for Gökyüzü. Blender, metres, Z up; exported +Y is altitude.

Position and axes from OSM building outlines. These are original procedural game
models, not downloaded meshes or photographs. See tools/geo/tr/README.md.
Run: blender --factory-startup -b --python-exit-code 1 -P blender/landmarks_tr/sites.py
"""
import json
from math import sin, cos, pi, radians, sqrt
from pathlib import Path
import sys

import numpy as np

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO/'blender/landmarks_ist'))
import istkit as kit
from istkit import Build, material, lin, dome, cone, extrude, ccw, ring, loft

OUT = REPO/'assets/tr/landmarks'
kit.lmkit.OUT = kit.OUT = str(OUT)
kit.lmkit.TEX = str(OUT/'_tex')
kit.URL = 'assets/tr/landmarks/'
SITES = {r['id']: r for r in json.loads((REPO/'data/tr/landmarks.json').read_text())['landmarks']}
TAU = 2*pi


def scene(name, lod):
    b = Build(name, SITES[name]['name'], lod)
    b.M = b.M.copy()
    for key, colour, rough, metal in [
        ('honey', '#D7B179', .8, .04), ('limestone', '#E7D4AE', .86, .01), ('frieze', '#AF885C', .71, .06),
        ('courtyard', '#C2B192', .91, .01), ('earth', '#92765B', .86, .03), ('paving', '#CEC5AA', .85, 0),
        ('joint', '#7C6959', .8, 0), ('shade', '#453932', .88, 0), ('deck', '#C8D1D3', .52, .27),
        ('platinum', '#F0F1E7', .48, .35), ('gunmetal', '#37424A', .40, .57), ('copper', '#609487', .55, .41),
        ('slateglass', '#25435B', .16, .55), ('green_glass', '#578695', .19, .48), ('brick', '#AE6040', .89, .03),
        ('flag', '#E00C21', .76, 0), ('flag_white', '#FFFCF3', .8, 0),
    ]:
        b.M[key] = material('tr_'+key, color=lin(colour), rough=rough, metal=metal, double_sided=key.startswith('flag'))
    # Static architectural uplighting follows the world's existing night factor.
    # Keep geometry and material count stable between day and night.
    for key, surface, light, power in [
        ('rail', '#E2E4DF', '#FFD4A1', .88), ('rim', '#DCE4E6', '#BAE3FF', .73),
        ('shaft', '#EEEEE8', '#E8D9CA', .17), ('dial', '#FFF6DB', '#FFE2B4', 1.6),
        ('plaza', '#C7BAA0', '#F6BC78', .07), ('lit_glass', '#284D63', '#77BFDF', .22),
        ('hallway', '#DEC9A6', '#FFD5A9', .29), ('brick_wash', '#B36C43', '#F98341', .15),
    ]:
        b.M[key] = material('tr_'+key+'_emit', color=lin(surface), rough=.32 if key == 'lit_glass' else .61,
                            emissive=lin(light), emissive_strength=power)
    if lod < 2:
        if name in ('anitkabir', 'saat_kulesi'):
            stone = kit.stone_tex(lod, 'tr_cream', base='#DEC49A', seed=512)
            b.M['honey'] = material(f'tr_travertine_{lod}_emit', albedo=stone, rough=.82,
                                      emissive_img=stone, emissive_strength=.21)
        if name in ('atakule', 'folkart'):
            glass, rough, _, light = kit.glass_facade(lod, 'tr_curtain', frame='#596A72', glass='#335974',
                cols=12, rows=11, win_w=.92, win_h=.79, lit=.38, seed=2403)
            b.M['windows'] = material(f'tr_blueglass_{lod}_emit', albedo=glass, rough_img=rough,
                                        emissive_img=light, emissive_strength=.95)
        if name == 'asansor':
            brick = kit.rubble_tex(lod, 'tr_bricks', base='#B66C48', seed=525)
            b.M['brick'] = material(f'tr_brick_{lod}', albedo=brick, rough=.84)
    else:
        b.M['windows'] = b.M['slateglass']
    return b


def box(b, mat, x, y, z, width, depth, h, ts=4.0, solid=False, faces='xXyYZ'):
    lo, hi = (x-width/2, y-depth/2, z), (x+width/2, y+depth/2, z+h)
    b[mat].box(lo, hi, ts=ts, faces=faces)
    if solid:
        b.cbox(lo, hi)


def band(b, mat, centre, radius, height, upper=None, n=None):
    n = n or [36, 20, 10][b.lod]
    b[mat].cylinder(centre, radius, height, sides=n, r_top=upper,
                    cap_bottom=upper is not None and upper < radius)


def lamp(b, p, scale=1.4, colour='#ffd7a2'):
    b.light(p, color=colour, size=scale, period=0, kind='lamp', intensity=.66)


def courtyard(b, outline):
    """Exclude generated trees under slabs and raised walkways, in glTF coordinates."""
    if b.meta:
        b.meta.clear(outline)


def cypress(b, x, y, z, height, index):
    """Tapered foliage with a slightly off-centre tip, in a single material batch."""
    seg = 6 if b.lod == 0 else 4
    radius = .16*height
    shade = .52 + .09*(index % 4)
    band(b, 'earth', (x, y, z-1.7), .2, height*.18+1.7, .14, 5)
    colour = (shade*.51, shade*.83, shade*.76)
    def radius_at(i, level):
        a = i*TAU/seg+index
        r = radius*(.72 if level == 0 else 1)
        return (x+r*cos(a), y+r*sin(a), z+(.15 if level == 0 else .41)*height)
    for i in range(seg):
        a, c = radius_at(i, 1), radius_at(i+1, 1)
        b['grass'].quad(radius_at(i, 0), radius_at(i+1, 0), c, a, col=colour)
        b['grass'].tri(a, c, (x+.2*sin(index), y+.12*cos(index), z+height), col=colour)


def kilim(lod):
    """Seamless four-by-four travertine inlay tile for the ceremonial ground."""
    def make():
        size = [512, 128][lod]
        v, u = (np.indices((size, size))+.5)/size*4
        row, col = v.astype(int), u.astype(int)
        x, y = abs(u-col-.5)*2, abs(v-row-.5)*2
        border = np.maximum(x, y)
        star = np.minimum(border, (x+y)*.707)
        index = (row+2*col) % 4
        stone = np.array([[.72, .63, .49], [.76, .67, .56], [.74, .65, .51], [.78, .69, .57]])[index]
        stone[border > .94] = [.87, .81, .7]
        stone[(border > .84) & (border < .91)] = [.54, .42, .31]
        stone[(x+y < .83) & (x+y > .71)] = [.58, .46, .35]
        stone[star < .38] = [.67, .52, .37]
        stone[star < .24] = [.81, .73, .64]
        stone[((x+y) < .21) & (index != 2)] = [.52, .42, .34]
        return stone * (1+np.random.default_rng(2304).normal(0, .022, (size, size, 1)))
    image = kit.texture(f'tr_kilim{lod}', make)
    return material(f'tr_kilim{lod}_emit', albedo=image, rough=.87, emissive_img=image, emissive_strength=.18)


def pyramid(mb, x, y, w, d, z, h):
    kit.hip_roof(mb, [(x+u*w/2, y+v*d/2) for u, v in [(-1, -1), (1, -1), (1, 1), (-1, 1)]], z, h)


def flag(b, x, y, z, h, w):
    """Slight billow, with the crescent and star following the fabric on both sides."""
    b['steel'].cylinder((x, y, z), max(.07, h*.0037), h, sides=(9, 7, 5)[b.lod])
    top = z+h-.4

    def f(u, v, t=0):
        return (x+w*u, y+.095*w*u*sin(8*u-.7*v)+t, top-w*(v*.66+.07*u))

    count = [16, 8, 2][b.lod]
    for i in range(count):
        a, c = i/count, (i+1)/count
        b['flag'].quad(f(a, 0), f(c, 0), f(c, 1), f(a, 1))
    if b.lod == 2:
        return
    # Offset a narrow curved ribbon from the red cloth rather than sharing its depth.
    for side in (-1, 1):
        d = side*.008*w
        for k in range(24):
            def arc(p, inner):
                a = .84 + (TAU-1.68)*p
                u = .35 + .16*cos(a)
                v = .50 + .24*sin(a)
                if inner:
                    u += .062*sin(pi*p)
                    v += .043*sin(pi*p)*cos(pi*p)
                return f(u, v, d)
            b['flag_white'].quad(arc(k/24, False), arc((k+1)/24, False), arc((k+1)/24, True), arc(k/24, True))
        for i in range(10):
            def star(j):
                a = (j-1)*pi/5
                r = .081 if j % 2 == 0 else .034
                return f(.594+r*cos(a), .5+1.5*r*sin(a), d)
            b['flag_white'].tri(f(.594, .50, d), star(i), star(i+1))


def colonnade(b, start, end, count, bottom, h, side=1.6):
    for x, y in np.linspace(start, end, count):
        box(b, 'honey', x, y, bottom, side, side, h, ts=6)
        if b.lod == 0:
            for z, s in [(bottom, 1.18), (bottom+h-.38, 1.22)]:
                box(b, 'limestone', x, y, z, side*s, side*s, .38)
            # A slim edge on the sun and shade sides reads at flight distance.
            for a in (-1, 1):
                box(b, 'limestone', x+side*.47*a, y-side*.5, bottom+.38, .08, .055, h-.76)


def anitkabir(lod):
    b = scene('anitkabir', lod)
    courtyard(b, [(-58, -189), (58, -189), (58, 39), (-58, 39)])
    courtyard(b, [(-317, -130), (-48, -130), (-48, -107), (-317, -107)])
    # Hall of Honour. Long axis +Y, ceremonial stairs on the southwest side.
    box(b, 'honey', 0, 0, -5, 51.7, 62.1, 14.6, ts=7, solid=True)
    box(b, 'limestone', 0, 0, 9.6, 52.3, 62.7, 1.15)
    box(b, 'shade', 0, 0, 10.7, 45.4, 55.4, 14.5, solid=True)
    if lod < 2:
        box(b, 'honey', 0, 0, 10.78, 39.3, 51.3, 14.3, ts=8)
        for y in (-29.9, 29.9):
            colonnade(b, (-24.6, y), (24.6, y), 10, 10.73, 14.4, 1.84)
        for x in (-24.6, 24.6):
            colonnade(b, (x, -25.91), (x, 25.91), 14, 10.73, 14.4, 1.8)
        for side in (-1, 1):
            for i in range(1, 9):
                x = -24.6+i*49.2/9
                box(b, 'frieze', x, -27.82*side, 10.78, 2.45, .28, 14.35)
        box(b, 'dark', 0, -27.74, 10.85, 5.7, .23, 10.8)
    else:
        box(b, 'honey', 0, 0, 10.7, 50.7, 61.5, 14.5)
    box(b, 'honey', 0, 0, 25.1, 51.6, 62.4, 1.82, ts=8)
    box(b, 'limestone', 0, 0, 26.92, 52.4, 63.1, .68)
    box(b, 'lead', 0, 0, 27.6, 50.8, 61.5, .29)
    b.cbox((-25.9, -31.25, 8.7), (25.9, 31.25, 27.9))
    if lod == 0:
        for x in (-25.66, 25.66):
            for y in np.linspace(-29.7, 29.7, 30):
                box(b, 'frieze', x, y, 25.6, .38, .89, .91)
        for y in (-31.11, 31.11):
            for x in np.linspace(-24.3, 24.3, 23):
                box(b, 'frieze', x, y, 25.6, 1.07, .38, .91)
        for i in range(-4, 5):
            box(b, 'honey', i*5.45, 0, 27.9, .25, 61.1, .16)
    # 42-step ascent; a smaller number of sections at distance.
    steps = [42, 12, 3][lod]
    for i in range(steps):
        y = -54 + (i+.5)*23/steps
        h = 2.63 + 8.12*(i+1)/steps
        box(b, 'honey', 0, y, 1.5, 34, 23/steps+.024, h-1.5)
    for i in range(6):
        b.cbox((-17, -54+i*23/6, .5), (17, -54+(i+1)*23/6, 2.63+8.12*(i+1)/6))
    for sign in (-1, 1):
        x = sign*21
        box(b, 'honey', x, -40.24, -.5, 8, 19, 10.52, solid=True)
        box(b, 'frieze', x, -49.83, 4.25, 7.1, .22, 4.8)
        if lod == 0:
            for k in range(11):
                h = 2.3+.76*cos(k*1.75)
                box(b, 'honey', x+(k-5)*.57, -49.98, 4.85, .4, .3, h)
                band(b, 'honey', (x+(k-5)*.57, -49.98, 4.85+h), .24, .38, .16, 6)
    # Monument court with repeated interlocked paving panels.
    box(b, 'courtyard', 0, -115, -4, 111, 146, 6.41, ts=11, solid=True)
    box(b, 'plaza', 0, -115, 2.4, 83.6, 122, .10, ts=7)
    if lod < 2:
        # One two-triangle surface instead of hundreds of overlapping stone panels.
        b.M['kilim'] = kilim(lod)
        b['kilim'].quad((-40, -175, 2.54), (40, -175, 2.54), (40, -55, 2.54), (-40, -55, 2.54),
                        uv=[(0, 0), (3.75, 0), (3.75, 6.25), (0, 6.25)])
        for sign in (-1, 1):
            for i in range(3):
                box(b, 'hallway', sign*(40.32+.43*i), -115, 2.46, .44, 121, .19+.15*i)
                box(b, 'hallway', 0, -115+sign*(60.3+.42*i), 2.46, 80.2, .43, .19+.15*i)
            # Raised gardens and the paved walk around the Hall of Honour.
            box(b, 'plaza', sign*29.4, 0, -1.2, 6.8, 74, 1.45)
            box(b, 'grass', sign*44.8, 0, -1.5, 22.3, 72, 1.68)
            for x in [33, 56]:
                box(b, 'courtyard', sign*x, 0, -.6, .45, 73, 1.05)
            for i in range(9):
                cypress(b, sign*38, -32+i*8, .13, 6.3+.86*sin(2.4*i), i+sign)
                if lod == 0:
                    cypress(b, sign*52, -30+i*8, .08, 8.5+.63*cos(i), i)
            for x in range(4, 49, 8):
                cypress(b, sign*x, 44, 0, 6.8+1.5*sin(x), x)
            for i in range(6):
                lamp(b, (sign*25.8, -25+i*10, 10.83), 1.42)
        for j in range(9):
            box(b, 'rail', -21.9+j*5.47, -29.9, 10.8, .69, .9, .13)
            lamp(b, (-21.9+j*5.47, -29.91, 11.02), 1.15)
    # Perimeter galleries, the gatehouses and the Lion Road. Their surveyed
    # outlines leave the two public entrances open on the long sides.
    for sign in (-1, 1):
        for yu, yv in [(-177, -130), (-101, -45)]:
            cy = (yu+yv)/2
            box(b, 'honey', sign*50, cy, -4, 10.5, yv-yu, 14.48, solid=True)
            box(b, 'limestone', sign*48.35, cy, 10.38, 14.3, yv-yu+1.5, 1.1)
            box(b, 'courtyard', sign*48.35, cy, 11.48, 13.6, yv-yu+.75, .35)
            if lod < 2:
                colonnade(b, (sign*42, yu+1), (sign*42, yv-1), 12, 2.5, 8.1, 1.06)
                box(b, 'shade', sign*44.7, cy, 3.02, .45, yv-yu-1, 6.95)
            for y in (yu+3, yv-3):
                box(b, 'honey', sign*48.3, y, 2.6, 14.66, 10.6, 10.3)
                pyramid(b['limestone'], sign*48.3, y, 14.9, 10.8, 12.9, 1.8)
            lamp(b, (sign*40.85, cy, 6), 2.5)
        box(b, 'honey', sign*34, -49.1, -4, 35.7, 10.5, 15.45)
        box(b, 'limestone', sign*34, -49.1, 11.45, 36.3, 11.2, .47)
        lamp(b, (sign*24, -39, 10.55), 3.6)
    box(b, 'honey', 0, -183.7, -4, 109, 9.5, 14.45, solid=True)
    box(b, 'limestone', 0, -182.65, 10.42, 110, 13, 1.1)
    if lod < 2:
        colonnade(b, (-41, -176.5), (41, -176.5), 21, 2.5, 8.1, 1.1)
        box(b, 'shade', 0, -178.82, 3.1, 81.8, .53, 6.96)
    box(b, 'hallway', -181.2, -116.9, -.8, 271.4, 15.4, 3.31, solid=True)
    if lod < 2:
        for y in (-124.1, -109.5):
            sign = 1 if y > -117 else -1
            for k, x in enumerate(np.linspace(-285, -70, 7)):
                box(b, 'grass', x, y+sign*1.68, -1.74, 28.7, 3.5, 4.31)
                if lod == 0:
                    for j in range(3):
                        cypress(b, x-9+j*9, y+sign*4.35, 1, 7.5+.73*sin(k*1.65+j), k+j)
            if lod == 0:
                for k in range(43):
                    box(b, 'courtyard', -304+k*6, y-sign*3.6, 2.52, .12, 7.06, .03)
            for x in np.linspace(-290, -69, 6):
                for offset in (-1.48, 1.48):
                    # Low abstract reclining lions on separate plinths.
                    u = x+offset
                    box(b, 'honey', u, y, 2.51, 2.5, 1.25, .74)
                    box(b, 'limestone', u, y, 3.25, 1.95, .96, .65)
                    box(b, 'limestone', u+.69, y, 3.9, .57, .7, .48)
    for y in (-139, -99):
        box(b, 'honey', -309, y, -3, 14.1, 12.8, 15, solid=True)
        pyramid(b['limestone'], -309, y, 14.45, 13.4, 12, 2)
    for i in range(4):
        box(b, 'limestone', 46, -115.2, 2.42+i*.21, 7.8-i*.95, 8.0-i*.95, .26)
    flag(b, 46, -115.2, 3.25, 32.3, 9.7)
    lamp(b, (45.4, -116, 3.51), 2.4)
    return b


def publish(names):
    kit.reset_scene()
    layout = {
        'anitkabir': (48.5, 2350, 9700),
        'atakule': (0, 2100, 8900),
        'kocatepe': (156.8, 2400, 9700),
        'saat_kulesi': (0, 1300, 4500),
        'folkart': (-25, 3200, 12500),
        'asansor': (8.8, 1100, 4700)
    }
    for name in names or layout:
        heading, near, mid = layout[name]
        row = SITES[name]
        kit.export_landmark(name, row['name'], globals()[name], (row['x'], row['z']),
                            radians(heading), base='terrain', footprint=[(0., 0.)],
                            dists=(near, mid), draco_bits=16)


def kocatepe(lod):
    b = scene('kocatepe', lod)
    # Four pencil minarets, six small roofs on either side, cascading drums and
    # the arcaded north-western courtyard. Minaret positions from building parts.
    spec = {
        'hall': (54.0, 51.4, 24.4, 0.), 'dome': (25.5, 31.2, 5.25, 48.5),
        'semis': ['+y', '-y', '+x', '-x'], 'tympana': True,
        'exedrae': {'+y': 3, '-y': 3, '+x': 3, '-x': 3}, 'exedra_fit': True,
        'turrets': True, 'turret_r': 2.1,
        'corner_domes': [(sx*20.1, sy*19.3, 10.6, 24.7) for sx in (-1, 1) for sy in (-1, 1)],
        'court': [57.2, 49.7, -50.4, 9.6, 7, 6],
        'side_galleries': [[-33.5, -26.5, -21.5, 21.5, 10.6, 6], [26.5, 33.5, -21.5, 21.5, 10.6, 6]],
        'minarets': [(sx*31.1, sy*25.4, 88, 3, 1.9) for sx in (-1, 1) for sy in (-1, 1)]
    }
    kit.mosque(b, spec)
    box(b, 'stone', 0, -20, -7, 76, 117, 7.42, ts=7, solid=True)
    if lod < 2:
        # The circular fountain pavilion and the colonnaded forecourt.
        band(b, 'stone', (0, -50, .42), 5.9, .5)
        band(b, 'drum', (0, -50, .92), 3.4, 1.5)
        for i in range(8):
            a = i*pi/4
            band(b, 'stone', (4.05*cos(a), -50+4.05*sin(a), .9), .18, 3.75, .16, 7)
        band(b, 'lead', (0, -50, 4.65), 5.45, .43, 4.8)
        dome(b['lead'], (0, -50, 5.03), 4.6, 3.6, seg=12, rings_n=4)
        kit.alem(b, 0, -50, 8.63, h=1.32, r=.11)
        for side in (-1, 1):
            lamp(b, (side*24, -28, 14), 2.8)
            lamp(b, (side*29, 17, 11.4), 2.9)
        if lod == 0:
            for i in range(13):
                box(b, 'stone', 0, -78.5-i*.48, -6.2, 27+i*.4, .55, 6.62-i*.24)
    return b


def atakule(lod):
    b = scene('atakule', lod)
    # The shopping centre wraps around the base on the sloping south side.
    mall = ccw([(48, 11), (-19, -55), (-33, -58), (-49, -42), (-71, 37), (-62, 40), (-28, 19),
                (-25, 25), (-19, 23), (-21, 17), (-18, 16), (38, 18)])
    courtyard(b, mall)
    extrude(b['windows'], mall, -13, 16, ts_u=24, ts_v=44, top=False)
    b['deck'].polygon([(x, y, 16) for x, y in mall], 8)
    box(b, 'deck', -9, -4, 14.5, 58, 41, 1.74, ts=5)
    b.cbox((-48, -28, -11), (20, 18, 16))
    b.cbox((-34, -49, -6), (-9, -27, 16))
    if lod < 2:
        for a, q in zip(mall, mall[1:]+mall[:1]):
            for z in (15.85, 10.8, 6.0, -.5):
                b['rim' if z == 15.85 else 'deck'].beam((*a, z), (*q, z), 1.4, .49)
        box(b, 'green_glass', -20, -8, 16.24, 43, 16, 1.4)
        if lod == 0:
            for x in range(-40, 1, 3):
                box(b, 'deck', x, -8, 17.62, .32, 16.35, .26)
        for x, y in [(-40, -25), (-35, -33), (-12, -24), (-43, 15)]:
            box(b, 'deck', x, y, 16, 8, 5.4, 2.37)
            box(b, 'gunmetal', x, y, 18.36, 7.1, 4, .24)
    # Stem with dark lift strips. Atakule has two distinct decks and a faceted
    # hemispherical crown. The hollow waist between the decks reads from afar.
    band(b, 'shaft', (0, 0, 14), 4.48, 74.9, 3.88, [24, 14, 8][lod])
    b.ccap((0, 0, 10), (0, 0, 86.45), 4.45)
    for a in (-.6, 1.58, 3.42):
        x, y = cos(a), sin(a)
        b['gunmetal'].beam((4.17*x, 4.17*y, 15), (3.76*x, 3.76*y, 88.2), 2.23, 1.01, up=(x, y, 0))
        if lod < 2:
            for offset in (-1.08, 1.08):
                b['rim'].beam((4.65*x-offset*y, 4.65*y+offset*x, 16),
                                (4.26*x-offset*y, 4.26*y+offset*x, 88), .19, .19)
            if lod == 0:
                for z in np.linspace(17.8, 88.2, 25):
                    r = 4.68-.41*(z-17)/71
                    b['steel'].beam((r*x-1.07*y, r*y+1.07*x, z), (r*x+1.07*y, r*y-1.07*x, z), .11, .11)
    for mat, z, r, rt, h in [
        ('shaft', 87.8, 4.1, 8.79, 2.71), ('rail', 90.51, 9.36, 9.6, .86),
        ('lit_glass', 91.37, 9.14, 9.5, 2.56), ('rail', 93.93, 9.96, 10.64, .81),
        ('hallway', 94.74, 10.64, 10.64, 1.7), ('rim', 96.44, 10.84, 10.83, .55),
        ('slateglass', 96.99, 5.94, 5.78, 1.94), ('honey', 98.93, 5.75, 11.58, 1.62),
        ('hallway', 100.55, 11.58, 13.63, 1.93), ('rail', 102.48, 13.63, 13.56, .95),
        ('lit_glass', 103.43, 13.46, 13.06, 3.77), ('rim', 107.20, 13.26, 13.26, .7)]:
        band(b, mat, (0, 0, z), r, h, rt)
    b.ccap((0, 0, 92.6), (0, 0, 94.4), 9.33)
    b.ccap((0, 0, 104.4), (0, 0, 108.25), 12.63)
    dome(b['lit_glass'], (0, 0, 107.9), 13.06, 13.48, seg=[40, 24, 12][lod], rings_n=[9, 5, 3][lod])
    band(b, 'deck', (0, 0, 121.32), .62, .67, .43, 8)
    band(b, 'gunmetal', (0, 0, 121.97), .13, 3.03, .08, 7)
    b.light((0, 0, 125.1), size=3.9, period=1.6, duty=.25)
    if lod < 2:
        n = 48 if lod == 0 else 20
        for i in range(n):
            a = TAU*i/n
            x, y = cos(a), sin(a)
            for z, z1, r, rt in [(91.37, 93.93, 9.17, 9.51), (103.43, 107.20, 13.5, 13.09)]:
                b['deck'].beam((x*r, y*r, z), (x*rt, y*rt, z1), .126, .13)
            if i % (n//4) == 0:
                lamp(b, (13.7*x, 13.7*y, 102.4), 1.82)
                lamp(b, (10.6*x, 10.6*y, 94.38), 1.47)
            if lod == 0 and i % 2 == 0:
                b['platinum'].beam((x*5.8, y*5.8, 98.94), (x*13.66, y*13.66, 102.54), .17, .19)
        # Alternating rings make triangular panes. Project each midpoint back onto
        # the sphere so a rib never cuts behind the dark envelope.
        count, rings = (20, 6) if lod == 0 else (14, 4)
        def rib_point(j, k):
            a, t = TAU*k/count, j*pi/(2*rings)
            return (13.26*cos(a)*cos(t), 13.26*sin(a)*cos(t), 107.92 + 13.65*sin(t))
        for j in range(rings):
            for i in range(count):
                a = i+(j%2)*.5
                for d in (-.5, .5):
                    p, q = rib_point(j, a), rib_point(j+1, a+d)
                    mid = rib_point(j+.5, a+d*.5)
                    b['rim'].beam(p, mid, .14, .14)
                    b['rim'].beam(mid, q, .14, .14)
                if j > 0 and lod == 0:
                    b['deck'].beam(rib_point(j, a), rib_point(j, a+1), .115, .115)
    return b


def folkart(lod):
    b = scene('folkart', lod)
    courtyard(b, [(-69, -84), (34, -84), (34, 84), (-69, 84)])
    # Outlines of the two office wings and the glazed entrance between them.
    for cy in (-55.4, 55.4):
        box(b, 'windows', -17, cy, -5, 94, 55, 21.6, ts=36, solid=True)
        for floor in ([0, 1, 2, 3] if lod == 0 else [2]):
            z = 4.4+floor*4
            box(b, 'platinum', -19, cy, z, 98, 56.8, .61)
        box(b, 'deck', -17, cy, 16.6, 96, 56.4, .8)
        box(b, 'gunmetal', -46, cy, 17.4, 20, 36, .64)
        # Three shallow skylights following the street elevation.
        if lod < 2:
            for offset in (-11.7, 0, 11.7):
                box(b, 'deck', -46, cy+offset, 18.04, 17.86, 10.3, .48)
                box(b, 'lit_glass', -46, cy+offset, 18.53, 16.53, 9.1, .48)
                if lod == 0:
                    for u in np.arange(-7.3, 7.4, 1.8):
                        box(b, 'deck', -46+u, cy+offset, 19.03, .15, 9.65, .14)
            for u in (-61.5, -32):
                box(b, 'grass', u, cy, 17.37, 2.25, 47, .98)
            for u in (-57, -50, -43, -36):
                for sign in (-1, 1):
                    box(b, 'shaft', u, cy+sign*22.35, 17.31, 4.8, 3.43, 1.23)
            box(b, 'rim', -65.9, cy, 16.1, .54, 56.7, .25)
        # The seaward skin bows out through the lower storeys, then resolves
        # into a straight curtain wall. Its silver side blades rise past the roof.
        knots = [
            (16.9, -16.8, 14.4), (24, -17.55, 14.64), (32, -19.2, 14.7),
            (45, -22.8, 14.95), (52, -23.7, 15.2), (59, -23.23, 15.9),
            (65, -21.72, 16.74), (77, -17.6, 18.2), (88, -14.55, 18.9),
            (99, -13.8, 18.8), (131, -13.8, 18.5), (154, -13.8, 17.1),
            (170, -13.8, 14.7), (185, -13.8, 14.6),
        ]
        if lod == 2:
            knots = [knots[i] for i in (0, 4, 9, 12, 13)]
        zs, front, rear = np.array(knots).T
        def skin(z):
            return np.interp(z, zs, front), np.interp(z, zs, rear)

        # Alternate two kinds of glazing. The larger modules on the narrow
        # elevation wind through an S curve between broad aluminium ribbons.
        def blade(z):
            return np.interp(z, [17, 29, 47, 60, 70, 93, 124, 148, 175, 186],
                             [-11, -14, -21, -21, -17.5, -6, 6, 10.5, 9, 9])

        def panels(u, z):
            # 12 bays and 11 storeys per texture. Offset the two blocks by
            # integral bays and floors to avoid matching lights at night.
            return u/26.6+(5/12 if cy > 0 else 0), z/44+(4/11 if cy > 0 else 0)

        for (z, x, r), (z1, x1, r1) in zip(knots, knots[1:]):
            for start, end, side in [(x, x1, -1), (r, r1, 1)]:
                b['windows'].quad_facing((start, cy-26.6, z), (start, cy+26.6, z),
                    (end, cy+26.6, z1), (end, cy-26.6, z1), (side, 0, 0),
                    uv=[panels(0, z), panels(53.2, z), panels(53.2, z1), panels(0, z1)])
            for side in (-1, 1):
                sy = cy+side*26.6
                b['windows'].quad_facing((x, sy, z), (r, sy, z), (r1, sy, z1), (x1, sy, z1), (0, side, 0),
                    uv=[panels(x, z), panels(r, z), panels(r1, z1), panels(x1, z1)])
                if lod < 2:
                    for u, v in [(x, x1), (r, r1)]:
                        b['platinum'].beam((u, sy, z), (v, sy, z1), 1.39, 1.13, up=(0, 1, 0))
                if lod < 2 and z < 91:
                    for off in [-17.65, -8.78, 0, 8.78, 17.65] if side < 0 else []:
                        b['deck'].beam((x-1.52, cy+off, z), (x1-1.52, cy+off, z1), .66, .78, up=(0, 1, 0))
            b.cbox((min(x, x1), cy-26.7, z), (max(r, r1), cy+26.7, z1))
        # The high floor slabs, recessed blinds, balcony edges and crown.
        for z in np.arange(20, 184, 4 if lod == 0 else 12) if lod < 2 else (88.,):
            x, r = skin(z)
            if lod < 2:
                box(b, 'deck', r+.25, cy, z, 1.08, 54.0, .41)
                for side in (-1, 1):
                    box(b, 'deck', (x+r)/2, cy+side*26.65, z, r-x, .55, .34)
                if z < 56:
                    box(b, 'platinum', x-.94, cy, z, 2.49, 53.6, .54)
                    if lod == 0:
                        box(b, 'green_glass', x-2.0, cy, z+.43, .27, 53.0, .88)
        for side in (-1, 1):
            sy = cy+side*27.2
            # The curved lower skirts follow the podium roof out to the street.
            line = [(-68, 4.3), (-59, 6.6), (-49, 10.7), (-38, 16.8), (-27, 22.4),
                    (-21.1, 26.1), (-17.2, 31.4)]
            if lod == 2:
                line = [line[0], line[3], line[-1]]
            for (u, v), (a, h) in zip(line, line[1:]):
                b['shaft'].beam((u, sy, v), (a, sy, h), 1.62, 1.76)
                b['slateglass'].quad_facing((u, sy, v), (a, sy, h), (a, sy, 3.45), (u, sy, 3.45), (0, side, 0))
            for a, h in zip(zs, zs[1:]):
                # A glazing band inset behind the crossing ribs.
                q0, q1 = blade(a), blade(h)
                b['green_glass'].quad_facing((q0, sy, a), (q0+6.5, sy, a), (q1+6.5, sy, h), (q1, sy, h), (0, side, 0))
                b['rim'].beam((q0, sy, a), (q1, sy, h), 1.37, 1.49, up=(0, 1, 0))
                if lod < 2:
                    b['deck'].beam((q0+6.44, sy, a), (q1+6.44, sy, h), .82, .79, up=(0, 1, 0))
                    if lod == 0:
                        for off in (2.13, 4.26):
                            b['gunmetal'].beam((q0+off, sy, a), (q1+off, sy, h), .2, .22, up=(0, 1, 0))
        box(b, 'deck', .15, cy, 185, 29.4, 54.4, 1.6)
        box(b, 'gunmetal', -.4, cy, 186.6, 22.4, 42.2, 4.24)
        box(b, 'slateglass', -13.95, cy, 98.2, .71, 53.3, 4.52)
        box(b, 'deck', -14.3, cy, 97.5, .98, 54.4, .85)
        box(b, 'deck', -14.3, cy, 102.72, .98, 54.4, .82)
        for side in (-1, 1):
            sy = cy+side*26.6
            b['gunmetal'].tri_facing((-14.3, sy, 186.59), (8.7, sy, 186.59),
                                     (8.7, sy, 200), (0, side, 0))
            b['rim'].beam((-14.32, sy, 186.41), (8.7, sy, 200.12), 1.13, .96)
            box(b, 'shaft', 8.75, sy, 172.0, 1.83, 1.85, 28.36)
            if lod == 0:
                for x in range(-10, 8, 2):
                    box(b, 'deck', x, sy+side*.15, 186.54, .23, .24, .58*(x+14))
            b.light((8.75, sy, 200.58), size=4.2, period=1.7, duty=.23)
        box(b, 'slateglass', 8.25, cy, 186.63, .9, 53.0, 12.87)
        b.cbox((-12, cy-26.65, 185), (10, cy+26.65, 199))
        if lod < 2:
            for y in np.linspace(cy-25.3, cy+25.3, 12):
                box(b, 'steel', -14.12, y, 103.89, .39, .28, 80.5)
            for z in [104, 184.7]:
                box(b, 'lamp', -14.56, cy, z, .32, 53.5, .25)
            for y in np.linspace(cy-17, cy+17, 5):
                box(b, 'gunmetal', 26.2, y, 17.45, 7, 4.3, 1.65)
    # Landscaped plaza between the towers.
    box(b, 'plaza', -17.4, 0, -3.8, 103, 55, 4.5)
    box(b, 'windows', 16, 0, .7, 27.1, 55.9, 9.5, ts=30, solid=True)
    box(b, 'deck', 16, 0, 10.2, 28.4, 57.4, .91)
    if lod < 2:
        for sx in (-46, -23):
            box(b, 'deck', sx, 0, .7, 11.1, 17, .45)
            box(b, 'green_glass', sx, 0, 1.15, 10.4, 16.35, .12)
            if lod == 0:
                for x in (-4.5, 4.5):
                    for y in (-7.45, -3.7, 0, 3.7, 7.45):
                        band(b, 'rail', (sx+x, y, 1.25), .22, .2, .18, 6)
        if lod == 0:
            for sign in (-1, 1):
                for y in (sign*12.4, sign*24.5):
                    box(b, 'joint', -32, y, .71, 67, .33, .03)
                    box(b, 'hallway', -32, y+.4, .72, 67, .24, .02)
                for u in (-61, -54, -35, -13):
                    box(b, 'earth', u, sign*14.38, .75, 4.37, 1.42, .48)
        for sign in (-1, 1):
            for x in np.linspace(-59, -4, 6):
                box(b, 'grass', x, sign*18.6, .67, 7.8, 5.4, .65)
                lamp(b, (x, sign*16.15, 1.74), .95)
    return b


def arcade(b, count, radius, width, bottom, top, thickness, columns='limestone', rotation=0):
    # An open, scalloped arcade. The arches have a visible intrados from below.
    for i in range(count):
        a = TAU*i/count + rotation
        x, y = radius*cos(a), radius*sin(a)
        def on_arc(u, z):
            return (x-sin(a)*u, y+cos(a)*u, z)
        for sign in (-1, 1):
            u = sign*width/2
            base = on_arc(u, bottom)
            band(b, columns, base, thickness*.8, top-bottom, thickness*.7, 7)
            if b.lod == 0:
                for z in (bottom, top-.14):
                    band(b, 'honey', on_arc(u, z), thickness*1.22, .14, None, 8)
        if b.lod == 0:
            curve = [on_arc(width/2*cos(t), top+width*.57*sin(t)) for t in np.linspace(0, pi, 12)]
            b['honey'].tube(curve, thickness, sides=6)
            for t in np.linspace(0, pi, 8):
                band(b, 'limestone', on_arc(width/2*cos(t), top+width*.57*sin(t)), thickness*.81,
                     bottom+width*.68+(top-bottom) - top - width*.57*sin(t), None, 5)
        else:
            for sign in (-1, 1):
                b['limestone'].beam(on_arc(sign*.5*width, top), on_arc(0, top+width*.57), .22, .17)


def clock_face(b, angle, z, r, offset):
    nx, ny = cos(angle), sin(angle)
    def point(x, y, d=0):
        return (nx*(offset+d)-ny*x, ny*(offset+d)+nx*x, z+y)
    def radial(a, size, d):
        return point(r*size*sin(a), r*size*cos(a), d)
    steps = 40 if b.lod == 0 else 16
    for k in range(steps):
        a, c = TAU*k/steps, TAU*(k+1)/steps
        b['flag_white'].tri_facing(point(0, 0), radial(a, .96, 0), radial(c, .96, 0), (nx, ny, 0))
        b['dark'].quad_facing(radial(a, .92, .01), radial(c, .92, .01), radial(c, 1.08, .01),
                              radial(a, 1.08, .01), (nx, ny, 0))
    if b.lod == 0:
        for k in range(12):
            a = k*pi/6
            b['dark'].beam(radial(a, .71, .035), radial(a, .91, .035), .05, .04, up=(nx, ny, 0))
    for a, l in [(-.96, .52), (.98, .83)]:
        b['dark'].beam(point(0, 0, .07), radial(a, l, .07), .076, .05, up=(nx, ny, 0))


def palm(b, x, y, z, h, yaw):
    # Low-poly date palms on the four corners of the Konak square.
    rx, ry = x+.55*cos(yaw), y+.55*sin(yaw)
    b['earth'].tube([(x, y, z), (rx, ry, z+h*.6), (rx, ry, z+h)], .18, sides=7, rs=[.28, .17, .21])
    for i in range(16):
        a, upper = i*TAU/16+yaw, i%2
        def pt(u, side, height):
            return (rx+u*cos(a)-side*sin(a), ry+u*sin(a)+side*cos(a), z+h+height)
        t1 = pt(1.45, .41, .65+.54*upper)
        t2 = pt(1.45, -.41, .65+.54*upper)
        tip = pt(3.22-.52*upper, 0, -.98+upper*1.34)
        for a1, a2 in ((t1, t2), (t2, t1)):
            b['grass'].tri(pt(0, 0, 0), a1, a2)
            b['grass'].tri(a2, a1, tip)


def saat_kulesi(lod):
    b = scene('saat_kulesi', lod)
    # Four projecting fountains, an open second tier, a square shaft, clock
    # faces in all cardinal directions and the smaller octagonal bell lantern.
    for r, z, h, mat in [(15.3, -2.4, 2.69, 'paving'), (9.3, .29, .16, 'courtyard'),
                         (7.65, .45, .24, 'limestone'), (6.4, .69, .29, 'honey')]:
        band(b, mat, (0, 0, z), r, h, None, 12)
    b.cbox((-4.85, -4.85, -.5), (4.85, 4.85, 6.1))
    band(b, 'wall', (0, 0, .94), 2.54, 5.05, None, 8)
    if lod < 2:
        arcade(b, 8, 4.26, 2.23, .97, 4.26, .25)
        for j in range(4):
            a = pi/4 + j*pi/2
            x, y = 4.38*cos(a), 4.38*sin(a)
            band(b, 'limestone', (x, y, .92), 1.71, .54, None, 10)
            band(b, 'copper', (x, y, 1.45), 1.49, .06, None, 10)
            for k in range(5):
                t = a + (k-2)*pi/4
                band(b, 'copper', (x+1.4*cos(t), y+1.4*sin(t), 1.47), .12, 2.75, .1, 6)
            band(b, 'limestone', (x, y, 4.22), 1.75, .41, 1.65, 10)
            dome(b['copper'], (x, y, 4.63), 1.5, .95, seg=10, rings_n=3)
            lamp(b, (x, y, 3.45), 1.05)
    for z, r, rt, h in [(5.64, 4.3, 5.32, .47), (6.11, 5.32, 5.32, .31),
                         (6.42, 3.44, 3.29, .35), (9.78, 2.81, 3.31, .57), (10.35, 3.42, 3.42, .23)]:
        band(b, 'honey', (0, 0, z), r, h, rt, 8)
    if lod < 2:
        arcade(b, 16, 2.58, .73, 6.71, 9.4, .136, 'copper', pi/16)
    band(b, 'shade' if lod < 2 else 'honey', (0, 0, 6.62), 1.68 if lod < 2 else 2.73, 3.55, None, 8)
    box(b, 'honey', 0, 0, 10.53, 3.37, 3.37, 8.2, ts=2.5)
    box(b, 'limestone', 0, 0, 18.73, 3.81, 3.81, .41)
    box(b, 'honey', 0, 0, 19.14, 3.9, 3.9, 2.13, ts=2)
    box(b, 'limestone', 0, 0, 21.27, 4.16, 4.16, .32)
    if lod < 2:
        for sx in (-1, 1):
            for sy in (-1, 1):
                band(b, 'limestone', (sx*1.62, sy*1.62, 10.55), .18, 8.48, None, 8)
                band(b, 'limestone', (sx*1.89, sy*1.89, 18.82), .2, 2.63, None, 8)
                band(b, 'gold', (sx*1.94, sy*1.94, 21.51), .12, .68, .03, 6)
        for i in range(4):
            a = i*pi/2
            clock_face(b, a, 20.25, .84, 2.0)
            x, y = cos(a), sin(a)
            box(b, 'shade', 1.69*x, 1.69*y, 13.2, .15+.42*abs(y), .15+.42*abs(x), 1.26)
            box(b, 'limestone', 1.77*x, 1.77*y, 13.03, 1.1, 1.1, .22)
            band(b, 'limestone', (x*1.69, y*1.69, 14.46), .39, .37, .06, 8)
            lamp(b, (x*2.04, y*2.04, 20.37), .94)
        arcade(b, 8, 1.24, .72, 21.48, 23.15, .12)
        band(b, 'dark', (0, 0, 21.51), .54, 2.05, None, 8)
        for z, r, n in [(6.48, 4.83, 32), (10.57, 2.98, 24)]:
            for i in range(n):
                a = TAU*i/n
                band(b, 'limestone', (r*cos(a), r*sin(a), z), .128, .54, .08, 5)
    else:
        band(b, 'limestone', (0, 0, 21.59), 1.32, 2.01, None, 8)
    band(b, 'limestone', (0, 0, 23.53), 1.49, .28, None, 8)
    dome(b['copper'], (0, 0, 23.81), 1.32, .79, seg=10, rings_n=3)
    band(b, 'gold', (0, 0, 24.55), .084, .81, .034, 6)
    b.cbox((-2.19, -2.19, 6.1), (2.19, 2.19, 25.1))
    b.light((0, 0, 25.1), size=1.8, period=0, kind='lamp', color='#ffe4be')
    if lod < 2:
        for i, a in enumerate([.3, 1.13, 2.4, 3.1, 4.16, 5.36]):
            r = 17.35 if i % 2 else 21.3
            palm(b, r*cos(a), r*sin(a), -1.25, 10.7+2.46*sin(i), a)
    return b


def asansor(lod):
    b = scene('asansor', lod)
    # The entrance faces Dario Moreno Sokak, uphill walkway towards the south.
    # The lower masonry continues below the centre's coarse DEM, into the cliff.
    box(b, 'limestone', 0, 0, -16.4, 6.94, 7.86, 26.6, ts=3.5, solid=True)
    box(b, 'brick', 0, 0, 10.2, 6.86, 7.66, 13.65, ts=3, solid=True)
    box(b, 'brick', 0, 0, 23.85, 6.1, 6.91, 14.8, ts=3, solid=True)
    for z, w, d in [(10.08, 7.18, 8.04), (23.79, 7.12, 7.86), (38.54, 8.72, 9.16)]:
        box(b, 'earth', 0, 0, z, w, d, .52)
        if lod < 2:
            box(b, 'limestone', 0, 0, z+.51, w+.09, d+.09, .13)
    box(b, 'brick', 0, 6.9, -14.45, 8.4, 7.6, 10.5, solid=True)
    box(b, 'limestone', 0, 7.1, -4.0, 9.46, 8.6, 1.06)
    # Balcony, riveted framing and upper walkway over the steep slope.
    box(b, 'gunmetal', 0, -19.1, 35.83, 4.82, 35.49, 1.11, solid=True)
    box(b, 'deck', 0, -19.1, 36.94, 4.29, 35.42, .33)
    box(b, 'gunmetal', 0, 0, 37.85, 9.92, 10.06, 1.16)
    box(b, 'windows' if lod == 2 else 'green_glass', 0, -.6, 39.01, 6.87, 6.9, 3.49)
    box(b, 'limestone', 0, -.6, 42.5, 8.13, 8.21, .46, solid=True)
    if lod < 2:
        for z, d in [(14.1, 3.86), (20.23, 3.86), (27.27, 3.49), (32.71, 3.49)]:
            for x in (-1.32, 1.32):
                box(b, 'shade', x, d, z, 1.06, .16, 1.89)
                box(b, 'earth', x, d, z-.14, 1.42, .32, .18)
                box(b, 'earth', x, d, z+1.84, 1.49, .31, .2)
                if lod == 0:
                    box(b, 'limestone', x, d+.13, z, .064, .08, 1.89)
        for x in (-3.32, 3.32):
            box(b, 'earth', x, 3.85, 10.56, .29, .25, 13.26)
            box(b, 'earth', x*.87, 3.45, 24.26, .27, .25, 13.5)
        for side in (-1, 1):
            x = 2.21*side
            b['steel'].beam((x, -3, 38.38), (x, -36, 38.38), .12, .13)
            for y in np.arange(-4, -35, -3):
                b['steel'].beam((x, y, 37.21), (x, y, 38.38), .13, .13)
            for y in [-7, -17, -27]:
                box(b, 'steel', x, y, -3, .27, .4, 39)
                b['steel'].beam((x, y, 25), (x, y-9.8, 36), .33, .34)
                b['steel'].beam((x, y, 36), (x, y-9.8, 26), .33, .34)
            for x in np.arange(-4.3, 4.5, 1.48):
                b['gunmetal'].beam((x, side*3.35, 35.6), (x, side*4.82, 38.3), .27, .31)
                box(b, 'limestone', x*.78, 3, 39.04, .16, .19, 3.53)
        lamp(b, (0, 4.36, 40.33), 1.45)
    b.cbox((-4.1, -4.6, 38.41), (4.1, 4.6, 42.9))
    return b


if __name__ == '__main__':
    publish(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
