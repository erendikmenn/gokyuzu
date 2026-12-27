"""Six window reveals, overhead liner, crew stations and side consoles."""
from math import cos, sin, pi
from random import Random
from mathutils import Vector as V
import paint
from mesh import BLACK, GREY, WHITE, STEEL, SIDES, angles, steps
from deck_kit import Panel, PANEL, KEY, BEZEL, RUBBER, TRIM, PAD, EDGE, loft, tint

LINER = '798691'
# Floor and header corners along the front, quarter and opening side window.
SILL = [(0, 6.525, 2.85), (1.33, 6.49, 3.53), (1.598, 6.455, 4.41), (1.683, 6.46, 5.6)]
HEADER = [(0, 7.386, 3.601), (1.194, 7.382, 3.986), (1.427, 7.398, 4.55), (1.48, 7.394, 5.6)]


def reveal(shell, d, index):
    lo, hi = [[V((d*x, y, z)) for x, y, z in row[index:index+2]] for row in (SILL, HEADER)]
    # Bilinear pane with radiused corners. Widen the pillar where it meets the header.
    def pane(u, v):
        return lo[0].lerp(lo[1], u).lerp(hi[0].lerp(hi[1], u), v)

    def outline(inset, radius, depth):
        row = []
        for k, (i, j) in enumerate([(-1, 1), (1, 1), (1, -1), (-1, -1)]):
            width = (hi if j > 0 else lo)[1] - (hi if j > 0 else lo)[0]
            r = radius*(1.45 if index and j < 0 else 1)
            for a in steps(pi-k*pi/2, pi-(k+1)*pi/2, 5):
                u = .5 + i*.5 + ((cos(a)-i)*r-i*inset)/width.length
                v = .5 + j*.5 + ((sin(a)-j)*r-j*inset)/.91
                # Move along the cabin diagonal so neighbouring posts share their seam.
                row.append(pane(u, v)+V((-d*depth, 0, depth*.8)))
        return row
    sections = [(-.002, .001, .025, '596673'), (.008, .009, .032, LINER),
                (.043, .043, .03, '8b96a1'), (.056, .053, .024, '99a2aa'),
                (.064, .059, .009, PANEL), (.067, .062, -.003, RUBBER),
                (.074, .067, -.004, KEY), (.078, .07, -.012, BEZEL),
                (.078, .07, -.037, RUBBER)]
    rows = [outline(a, b, c) for a, b, c, _ in sections]
    shell.patch(rows, PANEL, loop=True, reverse=d < 0)
    shell.colors[-len(rows)*24:] = [c for *_, c in sections for _ in range(24)]
    if index == 0:
        # Wiper arms at rest above the demister slots.
        arm = [pane(.16, .135), pane(.37, .195), pane(.75, .16)]
        shell.line(arm, .008, PAD)
        shell.line([pane(.495, .18), pane(.92, .135)], .006, BLACK)
        # Grab handle and sun-blind rail.
        a, b = pane(.99, .31), pane(.99, .84)
        k = V((-d*.056, 0, .082))
        shell.line([a, a+k, b+k, b], .015, KEY, 12)
        shell.line([a+k, b+k], .012, STEEL, 10)
        shell.line([pane(.08, .974), pane(.92, .974)], .014, BEZEL, 10)
        shell.line([pane(.13, .97), pane(.88, .97)], .009, TRIM, 10)


def surround(shell):
    # The liner closes the tops and bottoms of the reveals, including the space
    # behind the cowl that is visible looking obliquely through the quarter light.
    for d, _ in SIDES:
        for i in range(3):
            reveal(shell, d, i)
        roof = [[(d*x, y, z), (d*x*.95, y+.117, z-.03), (d*x*.54, 7.59, z), (0, 7.61, z)]
                for x, y, z in HEADER]
        shell.patch(roof, LINER, reverse=d > 0)
        shell.patch([[(d*x, y, z), (d*x, y-.23, z), (d*x*.81, 5.52, z)]
                     for x, y, z in SILL], PANEL, reverse=d > 0)
        shell.patch([[(d*x, y, z), (d*min(1.34, x), 6.5, 3.22+.32*x), (d*min(1.16, x), 6.58, 3.5+.23*x)]
                     for x, y, z in SILL[:2]], PAD, reverse=d > 0)
        for j in range(5):
            shell.line([(d*x, 6.568+j*.005, 3.16+j*.028+.42*x) for x in (.18, .91)], .008, RUBBER)
        # Padded triangular return to the sidewall.
        shell.patch([[(d*x, y, z) for x, y in [(1.066, 6.51), (1.172, 6.657), (1.231, 6.657),
                     (1.352, 6.49), (1.32, 6.34), (1.066, 6.32)]] for z in (3.54, 4.014)],
                    PAD, True, True, reverse=d < 0)
        # Side ventilation grille with individually recessed vanes.
        grille = Panel(shell, (d*1.315, 6.454, 4.316), .56, -d*1.27)
        grille.plate(0, 0, 0, .402, .073, .123, LINER, .036, .006)
        grille.plate(0, 0, .003, .374, .048, .009, RUBBER, .021)
        for x in steps(-.17, .17, 18):
            grille.line(x, 0, .004, .003, .043, EDGE)
        for y in (-.01, 0, .01):
            grille.line(0, y, .005, .354, .0024, EDGE)

    # Tapered central post with pilot eye alignment balls and sunshade pivots.
    post = Panel(shell, (0, 6.96, 3.27), -.72)
    post.plate(0, 0, .049, .105, 1.19, .095, LINER, .029, .012)
    post.plate(0, .057, .055, .079, .46, .012, KEY, .016)
    post.label(0, .079, .056, 'A350-900', .007)
    post.label(0, .061, .056, paint.REGISTRATION, .006)
    post.plate(0, -.018, .061, .091, .041, .018, BEZEL)
    for i in range(-1, 2):
        post.dial(.028*i, -.018, [(.06, .012, BLACK), (.073, .011, WHITE if i else 'dc3632'),
                                  (.081, .005, GREY if i else 'fc5334')])
    for y in (.205, -.127):
        for x in (-.029, .029):
            post.screw(x, y, .055)
    shell.box((0, 5.512, 4.49), (3.44, .057, 2.63), RUBBER)
    shell.box((0, 6.53, 5.69), (3.47, 2.16, .19), PANEL)
    shell.box((0, 6.054, 3.471), (2.83, .94, .39), KEY)


def gaiter(p, d):
    # The toe of the rubber bellows is clamped to a square flange. Pleats
    # become rounder and gather towards the tilted stick at the neck.
    x, y = -d*.093, .068
    p.plate(x, y, .006, .19, .201, .009, RUBBER, .029, .003, 3)
    p.plate(x, y, .009, .182, .193, .006, KEY, .027, .002, 3)
    for i in (-1, 1):
        for j in (-1, 1):
            p.screw(x+i*.078, y+j*.083, .009)
    rows, colors = [], []
    for i in range(5):
        for outer in (False, True):
            t = (2*i+outer)/9
            r = .079-.052*t+(.006 if outer else 0)
            row = []
            for a in angles(24):
                u, v = cos(a), -sin(a)
                fold = 1+.024*sin(5*a+2*t)+.017*sin(9*a-t)
                width = r*fold*(1+.72*v*v*(1-t))
                depth = (r+.006*(1-t))*fold*(1+.72*u*u*(1-t))
                row.append(p.pt(x+u*width-d*.003*t, y+v*depth+.004*t,
                                .009+.054*t+.002*sin(3*a+t)+.003*t*v))
            rows.append(row)
            colors.append('35383c' if outer else BLACK)
    loft(p.part, rows, colors, caps=False)


def sidewall(m, shell, d, tag):
    # Continuous waist rail, cut back for the sidestick and tiller.
    section = [(1.461, 6.498), (1.367, 6.479), (1.319, 6.443), (1.287, 6.399),
               (1.284, 6.37), (1.275, 6.358), (1.274, 6.348), (1.24, 6.337),
               (1.205, 6.292), (1.18, 6.178), (1.151, 5.68), (1.32, 5.52), (1.69, 5.5), (1.69, 6.46)]
    rows = [[(d*(x+b+.118), y, z) for x, y in section]
            for b, z in [(-.18, 3.739), (-.092, 4.087), (0, 4.435), (.045, 4.95), (.066, 5.65)]]
    shell.patch(rows, PANEL, True, True, reverse=d > 0)
    shell.colors[-len(rows)*len(section):] = [KEY, LINER, TRIM, EDGE, KEY, BLACK, RUBBER,
                                              PANEL, EDGE, TRIM, PANEL, KEY, BEZEL, LINER]*len(rows)
    console = Panel(shell, (d*1.112, 6.211, 4.389), pi/2)
    console.plate(0, -.148, -.022, .444, 1.181, .593, KEY, .087, .024, 5)
    console.plate(0, .057, 0, .432, .612, .059, KEY, .045, .014, 4)
    console.plate(d*.085, -.453, -.012, .2, .378, .026, KEY, .034, .009)
    console.plate(d*.085, -.418, -.01, .158, .223, .012, RUBBER, .018)
    for i in range(3):
        console.line(d*.085, -.385-i*.029, -.009, .126, .003, TRIM)
    # Tiller and pivot scale.
    x = d*.118
    console.dial(x, -.034, [(0, .067, BLACK), (.01, .06, TRIM), (.016, .051, KEY),
                          (.049, .026, BEZEL), (.055, .032, PAD)], 24)
    shell.line([console.pt(x+.073*cos(a), -.034+.067*sin(a), .081)
                for a in steps(.07, 3.07, 14)], .013, RUBBER, 10)
    for i in (-1, 1):
        shell.tube(console.pt(x, -.034, .038), console.pt(x+i*.073, -.034, .081), .01, KEY)
    console.label(x, -.132, .001, 'N/W STRG', .009)
    controls = Panel(shell, (d*1.121, 6.417, 4.098), .31, -.22*d)
    controls.plate(0, 0, .006, .114, .282, .075, PANEL, .012)
    for i, label in enumerate(['MAP', 'CONSOLE', 'OIS']):
        y = .077-.077*i
        controls.label(0, y+.031, .007, label)
        controls.knob(0, y, .007, .013, i*.8-.85)
    for i in (-1, 1):
        for j in (-1, 1):
            controls.screw(.046*i, .127*j, .007)

    # Recessed stowage and brightness switch cluster.
    console.plate(0, .24, .004, .24, .097, .018, PANEL, .012, .004)
    for i, name in enumerate(['PFD', 'ND', 'OIS']):
        console.label(.073*(i-1), .266, .005, name, .008)
        console.knob(.073*(i-1), .227, .005, .014, -.8)
    for i in (-1, 1):
        console.screw(.108*i, .274, .005)
        console.screw(.108*i, .204, .005)
    for i in range(6):
        console.plate(d*.021, -.074-.012*i, .001, .083, .006, .002, BLACK, .003, .001, 1)
    console.line(0, -.172, .001, .31, .002, EDGE)

    x, z = d*1.019, 4.321
    pivot = (x, 6.212, z)
    gaiter(console, d)
    console.label(-d*.093, -.052, .001, 'SIDE STICK', .008)
    stick = m.part('stick_'+tag, pivot, shell, 'satin')
    profile = [(.041, .032, 0, 0), (.065, .028, .002, -.003), (.083, .022, .006, -.01),
               (.107, .023, .009, -.019), (.148, .026, .011, -.027), (.163, .032, .012, -.03),
               (.177, .038, .015, -.03), (.201, .041, .019, -.03), (.217, .038, .021, -.03),
               (.226, .028, .025, -.031), (.229, .019, .026, -.032), (.232, .006, .026, -.032)]
    loft(stick, [[(x-d*b+r*cos(t), 6.212+h, z+c+.89*r*sin(t)) for t in angles(16)]
                 for h, r, b, c in profile],
         [BLACK, KEY, PAD, '343941', PAD, RUBBER, PAD, KEY, KEY, PAD, PAD, BEZEL], smooth=True)
    thumb = Panel(stick, (x-d*.02, 6.413, z+.002), .67, -d*.24)
    thumb.dial(-d*.014, 0, [(0, .015, RUBBER), (.008, .013, TRIM),
                           (.011, .012, 'af231f'), (.016, .009, 'f44637')])
    thumb.dial(d*.016, 0, [(0, .015, BLACK), (.006, .013, KEY), (.01, .009, RUBBER),
                            (.014, .012, KEY), (.017, .01, PAD)], 12)
    for i in range(-2, 3):
        thumb.line(d*.016, i*.003, .0175, .014-.002*abs(i), .0014, RUBBER)
    stick.tube((x-d*.011, 6.355, z-.043), (x-d*.011, 6.384, z-.067), .011, STEEL)


def upholstery(p, d):
    # A dished pan, two stitched channels and a rolled front edge. Weave follows
    # the same surface so its short threads never float above the bolsters.
    rng = Random(350+d)

    def cloth(u, v, lift=0):
        seam = max(0, 1-abs(abs(u)-.65)*30)
        h = .064+.019*u**4-.007*seam-.012*v**8
        h += .002*sin(17*u+3*v)*v**4+.001*cos(21*v+u)*u**4
        return p.pt(.225*u*(1-.075*v**8), .24*v, h+lift)

    us = [-1, -.94, -.83, -.7, -.65, -.6, -.48, -.25, 0, .25, .48, .6, .65, .7, .83, .94, 1]
    vs = steps(-1, 1, 20)
    p.part.patch([[cloth(u, v) for v in vs] for u in us], PANEL)
    colors = [tint('516176', rng.choice((.83, .94, 1, 1.09)) if abs(u) != .65 else .57)
              for u in us for v in vs]
    p.part.colors[-len(colors):] = colors
    rim = ([cloth(u, 1) for u in us[:-1]] + [cloth(1, v) for v in vs[:0:-1]] +
           [cloth(u, -1) for u in us[:0:-1]] + [cloth(-1, v) for v in vs[:-1]])
    rows = []
    for scale, depth in [(1.012, .015), (1.032, .043), (1.028, .051)]:
        rows.append([p.center+(pt-p.center).project(p.u)*scale+(pt-p.center).project(p.v)*scale+p.n*depth
                     for pt in rim])
    loft(p.part, rows+[rim], [BEZEL, '394458', '566577', '46576b'], caps=False, smooth=True)
    for _ in range(440):
        u, v = rng.uniform(-.97, .97), rng.uniform(-.97, .97)
        if abs(abs(u)-.65) < .065:
            continue
        thread = rng.choice(('273443', '929a9e', '778da6', '34445b', 'acada7'))
        p.part.patch([[cloth(u+i*.005+j*.004, v+j*.011, .0012)
                       for j in (-1, 1)] for i in (-1, 1)], thread)
    for side in (-1, 1):
        for v in steps(-.93, .93, 24):
            p.part.patch([[cloth(side*.59+i*.003, v+j*.018, .001)
                           for j in (-1, 1)] for i in (-1, 1)], '9ca5ac')


def crew(shell, d):
    x = d*.582
    # Pedal adjustment well, hanging arms, machined toe brakes, heel slides.
    start = len(shell.verts)
    well = Panel(shell, (x, 5.942, 3.771), .2)
    well.plate(0, 0, 0, .641, .642, .185, KEY, .065, .028, 5)
    well.plate(0, 0, .009, .508, .508, .027, BEZEL, .058, .014, 4)
    well.plate(0, .109, .053, .076, .265, .049, KEY, .032, .011)
    well.label(0, .19, .054, 'PEDALS', .008)
    well.knob(0, .128, .054, .018, .64, False)
    floor = Panel(shell, (x, 5.548, 4.2), pi/2)
    floor.plate(0, 0, .004, .578, .85, .018, RUBBER, .027)
    # A deep return under the sliding table shields the pedal hangers.
    well.plate(0, .226, .201, .508, .072, .21, PAD, .024, .009)
    well.plate(0, .202, .204, .491, .013, .019, RUBBER)
    for j in range(-8, 9):
        well.line(.025*j, .235, .202, .015, .006, RUBBER)
    for side in (-1, 1):
        k = x+side*.128
        shell.tube((k, 6.169, 3.83), (k, 5.82, 4.002), .023, PAD)
        shell.tube((k-.093, 5.83, 4.024), (k+.093, 5.83, 4.024), .018, STEEL)
        pedal = Panel(shell, (k, 5.866, 4.054), .44)
        pedal.plate(0, 0, 0, .167, .268, .047, KEY, .029, .009)
        pedal.plate(0, .012, .006, .154, .229, .016, EDGE, .026, .005)
        for row in range(3):
            for col in (-1, 1):
                pedal.plate(.033*col, .092-row*.04, .008, .053, .03, .006, BEZEL, .011)
        for i in range(8):
            pedal.line(0, -.015-i*.011, .007, .127, .004, KEY)
        pedal.plate(0, -.113, .023, .167, .029, .026, TRIM, .009)
        floor.plate(side*.128, .071, .012, .184, .53, .011, KEY, .021)
        for i in range(-2, 3):
            floor.line(side*.128+i*.03, .071, .013, .006, .435, PANEL)
    # Bake the falloff below the knee rail into these parts only.
    for i in range(start, len(shell.verts)):
        _, y, z = shell.verts[i]
        light = min(.72, max(.32, .44+(y-5.85)*.41+(z-4)*.38))
        shell.colors[i] = tint(shell.colors[i], round(light*32)/32)
    # Bolsters wrap around the seat pan and end below the shoulder harness.
    seat = Panel(shell, (x, 6.039, 4.796), pi/2)
    seat.plate(0, 0, 0, .54, .548, .335, KEY, .091, .028, 5)
    seat.plate(0, 0, .051, .488, .524, .125, '364556', .066, .026, 5)
    upholstery(seat, d)
    back = Panel(shell, (x, 6.472, 5.042), .113, pi)
    back.plate(0, 0, 0, .545, .846, .153, KEY, .097, .027, 5)
    back.plate(0, 0, .074, .439, .776, .097, PANEL, .082, .043, 5)
    back.plate(0, .484, .061, .376, .271, .161, PAD, .071, .021, 5)
    back.label(0, .488, .062, 'A350', .034, GREY)
    for side in (-1, 1):
        back.plate(.192*side, .061, .089, .073, .517, .081, KEY, .029, .014)
        back.plate(.192*side, -.126, .097, .079, .079, .013, STEEL, .012)
        seat.plate(.268*side, -.06, .132, .067, .376, .094, BEZEL, .03, .012, 4)
        seat.plate(.268*side, -.06, .159, .083, .391, .033, PAD, .039, .013, 5)
        seat.line(.268*side, .106, .16, .044, .0018, KEY)
        for j in range(4):
            seat.line(.268*side, .081-j*.008, .16, .046, .002, BEZEL)
