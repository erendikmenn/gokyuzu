"""Procedural architectural finishes for İzmir's Konak Square.

All tiles here are generated directly from the geometry of current motifs.
No source photographs, externally authored textures or fonts are embedded.
"""
from math import cos, pi, sin
import numpy as np

from istkit import lin, texture, material
from lmkit import fbm, height_to_normal

TAU = 2*pi


def grid(size):
    y, x = (np.indices((size, size), dtype='float32')+.5)/size
    return x, 1-y


def stroke(distance, half_width, edge):
    return np.clip(.5 + (half_width-np.abs(distance))/edge, 0, 1)


def clock_face(n):
    # Draw the square-ended Arabic numerals to the dial itself, so reading the
    # time needs neither a second font nor hundreds of triangles per dial.
    u, v = grid(n)
    x, y = 2*u-1, 2*v-1
    r = np.hypot(x, y)
    a = np.arctan2(x, y)
    rim = stroke(r-.939, .012, .012)
    face = np.broadcast_to(np.array([.87, .93, .91]), (n, n, 3)).copy()
    face *= (1-.26*np.clip((r-.84)/.16, 0, 1))[..., None]
    # Long fifth-minute and shorter minute strokes.
    ink = np.maximum(rim, (np.cos(a*60) > .26) * stroke(r-.867, .028, .012))
    ink = np.maximum(ink, (np.cos(a*12) > .954) * stroke(r-.846, .058, .012))
    digits = {
        0: [(-.34,.48),(-.26,.92),(.28,.92),(.37,.53),(.37,-.55),(.26,-.92),(-.25,-.92),(-.34,-.55),(-.34,.48)],
        1: [(-.29,.54),(.11,.94),(.11,-.9)],
        2: [(-.35,.52),(-.3,.9),(.26,.9),(.37,.48),(.37,.13),(-.32,-.62),(-.32,-.9),(.39,-.9)],
        3: [(-.36,.91),(.32,.91),(.31,.35),(-.1,.02),(.36,-.18),(.36,-.65),(.2,-.9),(-.3,-.9),(-.35,-.56)],
        4: [(.24,-.94),(.24,.91),(-.44,-.34),(.45,-.34)],
        5: [(.37,.91),(-.34,.91),(-.34,.06),(.23,.06),(.36,-.24),(.36,-.62),(.21,-.91),(-.28,-.91),(-.36,-.58)],
        6: [(.32,.6),(.17,.9),(-.21,.9),(-.36,.51),(-.36,-.52),(-.2,-.89),(.24,-.89),(.35,-.58),(.35,-.18),(.21,.09),(-.36,.09)],
        7: [(-.38,.72),(-.38,.92),(.36,.92),(.36,.59),(-.19,-.9)],
        8: [(0,.08),(-.31,.28),(-.31,.68),(-.16,.91),(.21,.91),(.35,.66),(.35,.29),(-.35,-.14),(-.35,-.63),(-.19,-.9),(.2,-.9),(.35,-.65),(.35,-.19),(0,.08)],
        9: [(-.34,-.57),(-.19,-.92),(.2,-.92),(.34,-.55),(.34,.49),(.21,.9),(-.2,.9),(-.34,.63),(-.34,.22),(-.19,-.04),(.35,-.04)]
    }
    for k in range(1, 13):
        a = k*pi/6
        for i, digit in enumerate(str(k)):
            x0 = .667*sin(a) + (.134*(i-.5) if k>=10 else 0)
            y0 = .667*cos(a)
            p = digits[int(digit)]
            dx, dy = (x-x0)/.132, (y-y0)/.126
            dist = np.full_like(x, 12)
            for (a0, b0), (a1, b1) in zip(p, p[1:]):
                vx, vy = a1-a0, b1-b0
                t = np.clip(((dx-a0)*vx+(dy-b0)*vy)/(vx*vx+vy*vy), 0, 1)
                dist = np.minimum(dist, np.hypot(dx-a0-vx*t, dy-b0-vy*t))
            ink = np.maximum(ink, stroke(dist, .113, 10/n))
    return face*(1-.96*ink[..., None])


def relief(n, motif):
    """Cut quatrefoils, diamond lattice and floral friezes with baked cavity occlusion."""
    u, v = grid(n)
    if motif == 'lattice':
        # A staggered lozenge field with four leaves in each cell.
        x, y = np.mod(2*(u+v)+.5, 1)-.5, np.mod(2*(u-v)+.5, 1)-.5
        r, angle = np.hypot(x, y), np.arctan2(y, x)
        frame = np.maximum(abs(x), abs(y))
        root = np.clip((frame-.35)*15, 0, 1)
        edge = stroke(frame-.395, .032, .032)
        flower = np.clip((.201-.066*np.cos(4*angle)-r)*23, 0, 1)
        height = .62*root + .46*flower + .39*edge + .31*stroke(r, .07, .034)
    else:
        # Curled stems flanking a central rosette in a scalloped border.
        x, y = 2*u-1, 2*v-1
        angle = np.arctan2(y, x)
        r = np.hypot(x, y)
        flower = stroke(r-.25-.081*np.cos(8*angle), .044, .018)
        arcs = np.hypot(abs(x)-.535, abs(y)-.53)
        scroll = np.arctan2(abs(y)-.53, abs(x)-.535)
        vines = stroke(arcs-.28+.054*np.cos(scroll*4), .054, .023)
        stem = stroke(np.maximum(abs(x), abs(y))-.925, .048, .024)
        vein = stroke(abs(x)-abs(y)-.16*np.sin(8*(abs(x)+abs(y))), .047, .019)
        trim = stroke(np.hypot(.98*x, .98*y)-.753, .034, .021)
        height = np.maximum.reduce([flower, vines, stem, vein, trim, stroke(arcs, .081, .019)])
    gy, gx = np.gradient(height)
    light = .67 + .32*height + .47*gx + .48*gy
    rng = np.random.default_rng(1010)
    dust = rng.normal(0, .023, (n, n))
    return (light+dust)[..., None]*np.array([.91, .84, .7]), height


def cobblestones(n):
    u, v = grid(n)
    rows = 27
    y = np.floor(v*rows).astype(int)
    x = np.floor(u*18+.5*(y % 2)).astype(int)
    rng = np.random.default_rng(228)
    ash = rng.normal(.92, .069, (rows, 18))[y, x % 18]
    # Granitic setts with staggered joints and chamfered edges.
    edge_x = .5-abs(np.mod(u*18+.5*(y % 2), 1)-.5)
    edge_y = .5-abs(np.mod(v*rows, 1)-.5)
    e = np.minimum(edge_x, edge_y*.72)
    pavement = ash*(.64+.36*np.clip(e/.048, 0, 1))+rng.normal(0, .022, (n, n))
    return pavement[..., None]*np.array([.79, .75, .69])


def limestone(n):
    """Speckled stone grain and fine iron veins, tileable in both directions."""
    u, v = grid(n)
    layers = fbm(n, n, 97, 5, 4)
    small = fbm(n, n, 17, 4, 18)
    vein = stroke(np.sin((u+v)*TAU+layers*.56+small*.23), .008, .023)
    noise = np.random.default_rng(711).normal(0, .027, (n, n))
    tone = np.clip(.96+.07*layers+.063*small-.074*vein+noise, .72, 1.)
    return tone[..., None]*np.array([1., .944, .837])


def finishes(b):
    lod = b.lod
    p = 'konak'+str(lod)+'_'
    lime = texture(p+'grain', lambda: limestone([512, 128][lod]), 'jpg') if lod < 2 else None
    for key, rgb, glow, intensity, rough, metal in [
        ('stair', '#E1D6C9', '#F6DAB2', .22, .63, .02),
        ('trim', '#EEDDC2', '#FFE4B0', .42, .54, .05),
        ('ivory', '#F0E5D9', '#FFDEAB', .32, .5, .03),
        ('sand', '#D0BA96', '#FFCE8F', .24, .82, 0),
        ('shadow', '#826E55', '#DA9159', .12, .91, 0),
        ('bronze', '#836442', '#FDA649', .13, .38, .54),
        ('gilt', '#B98E51', '#FFC768', .31, .37, .57),
        ('rose', '#AB8276', '#EE9B6B', .32, .36, .06),
        ('jade', '#889585', '#B1CCB8', .18, .42, .08),
        ('iron', '#272A29', '#332715', .09, .43, .46),
        ('water', '#487875', '#8AB9EB', .18, .14, .55),
        ('amber', '#FBE8BC', '#FFE0A1', 1.25, .25, .21),
        ('teal', '#597C76', '#6BA6A1', .11, .5, .39),
        ('wood', '#79513D', '#A94F25', .08, .83, .02),
        ('frond', '#49713C', '#54662C', .075, .82, 0),
        ('basalt', '#777169', '#E39860', .044, .87, .1),
        ('court', '#B3AA9C', '#FFC985', .053, .79, .04),       # (farthest model only: the mean of the cobblestones)
        ('dial', '#F3FBFA', '#FEFCF7', .91, .43, .05),
        ('lattice', '#D6BB9B', '#FFC371', .31, .78, 0),
        ('lace', '#B69974', '#FFC574', .21, .77, 0)
    ]:
        stone = lime if key in ('trim', 'sand', 'stair', 'ivory') else None
        name = p+key+'_emit' if stone else 'konak_'+key+'_emit'
        b.M[key] = material(name, color=lin(rgb), albedo=stone,
                            emissive=lin(glow), emissive_strength=intensity, rough=rough, metal=metal,
                            double_sided=key in ('frond', 'trim', 'sand', 'iron', 'bronze'))
    if lod == 2:
        return
    size = [256, 128][lod]
    clock = texture(p+'face', lambda: clock_face(size), 'png')
    b.M['dial'] = material(p+'dial_emit', albedo=clock, rough=.39, emissive_img=clock, emissive_strength=.94)
    for key in ['lattice', 'lace']:
        colour, height = relief(size, key)
        tile = texture(p+key, lambda: colour, 'jpg')
        nm = texture(p+key+'_nm', lambda: height_to_normal(height, strength=1.8), 'png', 'Non-Color') if lod == 0 else None
        b.M[key] = material(p+key+'_emit', albedo=tile, normal=nm, normal_strength=.61,
                            emissive_img=tile, emissive_strength=.41, rough=.72)
    blocks = texture(p+'paving', lambda: cobblestones([512, 256][lod]), 'jpg')
    b.M['court'] = material(p+'court_emit', albedo=blocks, rough=.83, emissive_img=blocks, emissive_strength=.027)
