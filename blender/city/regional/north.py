"""Parts shared by the sets of Austria, Hungary, Poland, Denmark, Scandinavia, the Baltic states and Russia.

`front` builds the plain grammar of a plastered street house: two storeys of framed windows with a hood, an apron and
string courses. What makes a country's houses its own stands in its file. The rules of italy.py hold.
"""
import random

from facade_kit import (Cell, Mat, _math, _mul_color, band, box, m_corrugated, pnoise, prism, quad, reveal, periodic, srgb,
                        stripes, wall_with_holes)
from italy import arch, glass, pick, ring, surround, window
from central import course, holes_of, rails


def hood(kind, x0, x1, z, mat, out=0.26, over=0.3):
    """Above a window whose frame ends at z: a straight cornice, a pointed or a curved pediment."""
    a, b, c = x0 - over, x1 + over, (x0 + x1) / 2
    if kind == 'none':
        return
    box(a, b, -out, 0.0, z + 0.08, z + 0.19, mat)
    if kind == 'point':
        prism([(a, z + 0.19), (b, z + 0.19), (c, z + 0.19 + 0.17 * (b - a))], 0.02 - out, 0.0, mat)
    if kind == 'curve':
        n = 8
        at = lambda k: (a + k * (b - a) / n, z + 0.19 + 0.17 * (b - a) * (1 - (2 * k / n - 1) ** 2))
        for k in range(n):
            (p, r), (q, s) = at(k), at(k + 1)
            prism([(p, z + 0.19), (q, z + 0.19), (q, s + 0.005), (p, r + 0.005)], 0.02 - out, 0.0, mat)


def balcony(x0, x1, z, iron, slab, out=0.85, h=1.0, step=0.12, brackets=True):
    """A slab on two brackets with an iron railing."""
    box(x0, x1, -out, 0.0, z - 0.16, z, slab)
    if brackets:
        for x in (x0 + 0.14, x1 - 0.36):
            prism([(x, z - 0.16), (x + 0.22, z - 0.16), (x + 0.22, z - 0.4), (x, z - 0.4)], -out * 0.5, 0.0, slab)
    rails(x0 + 0.04, x1 - 0.04, z, 0.04 - out, iron, h=h, step=step)
    for x in (x0 + 0.04, x1 - 0.07):              # the sides
        box(x, x + 0.03, 0.04 - out, 0.0, z + h - 0.03, z + h + 0.03, iron)


def front(seed, wall, trim, frame, bays, sill, head, *, depth=0.18, lights=(2, 1), transom=0.7, fw=0.06, w=0.16, out=0.08,
          hoods=('none',), aprons=(), doors=(), arched=(), strings=((-0.12, 0.12, 0.17), (0.02, 0.1, 0.09)), extra=None):
    """Two storeys of windows. Per window, the lower storey first: `hoods` (repeated), `aprons` and `doors` (those
    which reach the floor), `arched` (those with a round head, which the set draws itself); lights: panes across and up, or a list with one entry per bay. strings: (height above the floor, thickness, projection)."""
    fh = Cell.H / 2
    panes = glass(seed)

    def b(ox, oz):
        rnd = random.Random(seed)
        holes = holes_of(ox, oz, fh, bays, sill, head)
        for i in doors:
            holes[i] = (*holes[i][:2], oz + i // len(bays) * fh + 0.12, holes[i][3])
        wall_with_holes(ox, ox + Cell.W, oz, oz + Cell.H, holes, wall)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            reveal(*h, depth, trim)
            window(*h, pick(panes, rnd), frame, depth=depth, mullions=lights[i % len(bays)] if isinstance(lights, list) else lights, transom=transom, fw=fw)
            if i in arched:                       # the frame stops where the arch springs
                for q in (x0 - w, x1):
                    box(q, q + w, -out, 0.0, z0, z1 - (x1 - x0) / 2, trim)
                box(x0 - w - 0.05, x1 + w + 0.05, -0.17, 0.0, z0 - 0.13, z0, trim)
            else:
                surround(x0, x1, z0, z1, trim, w=w, out=out, sill=i not in doors)
            hood(hoods[i % len(hoods)], x0, x1, z1 + w, trim)
            if i in aprons and i not in doors:
                box(x0 - 0.06, x1 + 0.06, 0.02 - out, 0.0, z0 - 0.62, z0 - 0.2, trim)
        for f in range(2):
            for dz, h, o in strings:
                course(ox, oz + f * fh + dz, h, o, trim)
        if extra:
            extra(ox, oz, fh, holes)
    periodic(b)


def civic(seed, wall, stone, frame, *, lower='arch', upper='point', order='column', depth=0.42, lights=(3, 4)):
    """Two tall storeys of a public building: 8 x 9 m, two windows wide, an order of half columns or pilasters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    panes = glass(seed)

    def b(ox, oz):
        rnd = random.Random(seed)
        holes = holes_of(ox, oz, fh, [(1.15, 1.7), (5.15, 1.7)], 0.82, 3.66)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            kind, c = (lower, upper)[i // 2], (x0 + x1) / 2
            reveal(x0, x1, z0, z1, depth, wall)
            window(x0, x1, z0, z1, pick(panes, rnd), frame, depth=depth, mullions=lights, fw=0.06)
            if kind == 'arch':
                arch(x0, x1, z1 - 0.85, wall, depth)
                ring(x0, x1, z1 - 0.85, stone, w=0.24, out=0.12)
                box(c - 0.17, c + 0.17, -0.25, 0.0, z1 - 0.05, z1 + 0.34, stone)
            else:
                surround(x0, x1, z0, z1, stone, w=0.2, out=0.1, sill=False)
                hood(kind, x0, x1, z1 + 0.12, stone, out=0.33, over=0.36)
            box(x0 - 0.22, x1 + 0.22, -0.2, 0.0, z0 - 0.18, z0, stone)
        for x in (ox, ox + W / 2):
            for k in range(6):
                box(x - 0.52, x + 0.52, -0.15, 0.0, oz + 0.3 + k * 0.64, oz + 0.86 + k * 0.64, stone)
            z = oz + fh
            box(x - 0.48, x + 0.48, -0.31, 0.0, z + 0.27, z + 0.58, stone)
            if order == 'column':
                for k, r in ((0, 0.36), (1, 0.27), (2, 0.15)):
                    box(x - r, x + r, -0.18 - 0.05 * k, 0.0, z + 0.58, oz + H - 0.6, stone)
            else:
                box(x - 0.4, x + 0.4, -0.2, 0.0, z + 0.58, oz + H - 0.6, stone)
                for d in (-0.2, 0.0, 0.2):
                    box(x + d - 0.05, x + d + 0.05, -0.235, 0.0, z + 0.8, oz + H - 0.8, stone)
            box(x - 0.5, x + 0.5, -0.32, 0.0, oz + H - 0.6, oz + H - 0.3, stone)
        for f in range(2):
            course(ox, oz + f * fh - 0.14, 0.22, 0.42, stone)
            course(ox, oz + f * fh + 0.08, 0.17, 0.27, stone)
    periodic(b)


def shopfront(seed, wall, trim, bays, gate, wood, *, sign=None, cloth=None, sill=0.42, arched=False, door_glass=0.72):
    """A street floor. bays: (x, width, joinery, awning or not); gate: (x, width) of the house door."""
    from central import shop_glass
    W, H = Cell.W, Cell.H
    lit = shop_glass(seed)

    def b(ox, oz):
        g0, g1, gz = ox + gate[0], ox + gate[0] + gate[1], oz + 3.05
        tops = [(3.4 if arched else 3.05) for _ in bays]
        wall_with_holes(ox, ox + W, oz, oz + H, [(ox + x, ox + x + w, oz + 0.02, oz + t) for (x, w, *_), t in zip(bays, tops)]
                        + [(g0, g1, oz + 0.02, gz)], wall)
        reveal(g0, g1, oz + 0.02, gz, 0.32, trim)
        z = oz + door_glass * 3.05
        window(g0, g1, z, gz, lit[1], wood, depth=0.32, mullions=(2, 1))
        quad((g0, 0.32, oz), (g1, 0.32, oz), (g1, 0.32, z), (g0, 0.32, z), wood)
        half = (g1 - g0) / 2
        for k in range(2):
            for lo, hi in ((0.14, 0.86), (1.0, door_glass * 3.05 - 0.12)):
                box(g0 + k * half + 0.07, g0 + (k + 1) * half - 0.07, 0.26, 0.32, oz + lo, oz + hi, wood)
        surround(g0, g1, oz + 0.02, gz, trim, w=0.19, out=0.11, sill=False, head=0.12)
        for i, (x, w, joinery, awning) in enumerate(bays):
            a, c, t = ox + x, ox + x + w, oz + tops[i]
            reveal(a, c, oz + 0.02, t, 0.26, joinery)
            window(a, c, oz + sill, t - 0.5, lit[i * 2 % 3], joinery, depth=0.26, mullions=(max(1, round(w)), 1), transom=0.8, fw=0.06)
            box(a, c, 0.12, 0.23, oz + 0.02, oz + sill, joinery)
            box(a, c, -0.07 if not arched else 0.1, 0.24, t - 0.5, t, joinery)
            if sign:
                box(a + 0.3, c - 0.3, -0.1 if not arched else 0.07, 0.2, t - 0.36, t - 0.16, sign)
            if arched:
                arch(a, c, t - w / 2, wall, 0.09)
                ring(a, c, t - w / 2, trim, w=0.22, out=0.07)
            if awning and cloth:
                a, c = a - 0.08, c + 0.08
                quad((a, -0.11, oz + 2.92), (c, -0.11, oz + 2.92), (c, -1.2, oz + 2.45), (a, -1.2, oz + 2.45), cloth)
                quad((a, -1.2, oz + 2.45), (c, -1.2, oz + 2.45), (c, -1.2, oz + 2.24), (a, -1.2, oz + 2.24), cloth)
        course(ox, oz + H - 0.4, 0.28, 0.21, trim)
        course(ox, oz + H - 0.12, 0.1, 0.12, trim)
    periodic(b)


def battens(name, colour, board=0.22, tint=1.0, dirt=0.12):
    """Upright boards with a thin strip over each joint."""
    m = Mat(name, tint=tint, rough=0.85)
    nt = m.nt
    f = stripes(nt, board, 'u')
    strip = band(nt, f, 0.38, 0.62)
    edge = _math(nt, 'SUBTRACT', band(nt, f, 0.31, 0.69), strip)
    grain = pnoise(nt, scale=5.0, detail=4, seed=12, stretch=(3.0, 0.2))
    rain = pnoise(nt, scale=0.9, detail=3, seed=13, stretch=(1.4, 0.4))
    shade = _math(nt, 'MULTIPLY_ADD', edge, -0.34, 1.0)
    shade = _math(nt, 'MULTIPLY', shade, _math(nt, 'MULTIPLY_ADD', grain, 0.16, 0.92))
    shade = _math(nt, 'MULTIPLY', shade, _math(nt, 'MULTIPLY_ADD', rain, dirt * 2, 1 - dirt))
    m.color = _mul_color(nt, srgb(colour), shade)
    m.height, m.bump_strength, m.bump_distance = strip, 0.6, 0.02
    return m.finish()


def seams(name, bay=0.62, colour=(204, 204, 202), seed=71):
    """A roof of sheet metal: standing seams from eaves to ridge, cross joints out of step, every sheet weathered a
    little differently. Neutral: green, oxide red, grey and black come from the tint."""
    m = Mat(name, tint=1.0, rough=0.55)
    nt = m.nt
    n = 2 * max(1, round(Cell.W / bay / 2))       # even: every other sheet is shifted
    u = stripes(nt, Cell.W / n, 'u')
    odd = band(nt, stripes(nt, 2 * Cell.W / n, 'u'), 0.5, 1.0)
    seam = _math(nt, 'SUBTRACT', 1.0, band(nt, u, 0.05, 0.95))
    lee = band(nt, u, 0.05, 0.16)                 # the shadow beside the seam
    v = _math(nt, 'FRACT', _math(nt, 'ADD', stripes(nt, Cell.H / 2, 'v'), _math(nt, 'MULTIPLY', odd, 0.5)))
    cross = _math(nt, 'SUBTRACT', 1.0, band(nt, v, 0.0, 0.985))
    old = pnoise(nt, scale=0.7, detail=4, rough=0.6, seed=seed, stretch=(1.6, 0.5))
    fine = pnoise(nt, scale=5.0, detail=3, rough=0.6, seed=seed + 1, stretch=(1.0, 0.4))
    f = _math(nt, 'MULTIPLY_ADD', odd, 0.07, 0.86)
    f = _math(nt, 'MULTIPLY_ADD', seam, 0.2, f)
    f = _math(nt, 'MULTIPLY_ADD', _math(nt, 'MAXIMUM', lee, cross), -0.26, f)
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', old, 0.44, 0.76))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', fine, 0.12, 0.94))
    m.color = _mul_color(nt, srgb(colour), f)
    m.height, m.bump_strength, m.bump_distance = _math(nt, 'MAXIMUM', seam, cross), 0.8, 0.03
    return m.finish()


def flats(seed, wall, edge, frame, wins, log, *, front_mat, inner, depth=0.15, blind=None, drops=(0, 0.35, 0.6, 0),
          glazed=(), deep=1.0, projecting=False, extra=None):
    """Two equal storeys of a block of flats. wins: (x, width, lights); log: (x, width) of the loggia, or with
    `projecting` of a balcony before the wall. glazed: storeys whose balcony is closed with windows."""
    from central import drop
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    panes = glass(seed)

    def b(ox, oz):
        rnd = random.Random(seed)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + x, ox + x + w, z + 0.88, z + 2.32) for x, w, _ in wins]
            x0, x1 = ox + log[0], ox + log[0] + log[1]
            z0, z1 = z + 0.12, z + fh - 0.16
            door = (x0 + 0.3, x0 + 1.12, z0 + 0.02, z0 + 2.21)
            side = (x0 + 1.12 + 0.12, min(x1 - 0.2, x0 + 2.7), z0 + 0.77, z0 + 2.21)
            wall_with_holes(ox, ox + W, z, z + fh, holes + ([door, side] if projecting else [(x0, x1, z0, z1)]), wall)
            y = 0.0 if projecting else deep
            if not projecting:
                reveal(x0, x1, z0, z1, deep, inner)
                wall_with_holes(x0, x1, z0, z1, [door, side], inner, y=y)
            for q, n in ((door, 1), (side, 2)):
                if projecting:
                    reveal(*q, 0.12, edge)
                window(*q, pick(panes, rnd), frame, depth=0.12 if projecting else 0.06, y=y, mullions=(n, 1), fw=0.07)
            o = deep if projecting else 0.0       # the parapet
            if projecting:
                box(x0, x1, -o, 0.0, z0 - 0.17, z0, edge)
                for x in (x0, x1 - 0.05):
                    box(x, x + 0.05, 0.05 - o, -0.01, z0, z0 + 0.95, front_mat)
            box(x0, x1, -o - 0.05, 0.05 - o, z0 + 0.02, z0 + 0.95, front_mat)
            box(x0 - 0.02, x1 + 0.02, -o - 0.08, 0.07 - o, z0 + 0.95, z0 + 1.02, edge)
            if f in glazed:
                top = z1 if not projecting else z0 + 2.4
                window(x0, x1, z0 + 1.02, top, pick(panes, rnd), frame, depth=0.02, y=-o, mullions=(max(2, round(log[1] / 0.8)), 1), fw=0.05)
                if projecting:
                    for x in (x0 + 0.01, x1 - 0.04):
                        box(x, x + 0.03, -o + 0.03, -0.01, z0 + 1.02, top - 0.01, panes[0])
                    box(x0 - 0.05, x1 + 0.05, -o - 0.1, 0.0, top, top + 0.06, edge)
            for i, h in enumerate(holes):
                reveal(*h, depth, edge)
                window(*h, pick(panes, rnd), frame, depth=depth, mullions=(wins[i][2], 1), fw=0.07)
                box(h[0] - 0.05, h[1] + 0.05, -0.08, 0.0, h[2] - 0.05, h[2], edge)
                if blind:
                    drop(h, drops[(f * len(wins) + i) % len(drops)], blind, y=0.03)
            if extra:
                extra(ox, z, fh, holes)
    periodic(b)


def blooms(x0, x1, y, z0, z1, leaf, flower, seed):
    """A box of geraniums: small tufts of leaves and flowers out of step."""
    rnd = random.Random(seed)
    n = max(3, round((x1 - x0) / 0.13))
    for k in range(n):
        x = x0 + k * (x1 - x0) / n
        a, c = rnd.uniform(0, 0.4) * (z1 - z0), rnd.uniform(0.62, 1.0) * (z1 - z0)
        out = 0.004 * k % 0.05 + rnd.uniform(0, 0.03)
        box(x, x + (x1 - x0) / n, y - 0.16 - out, y, z0 + a, z0 + c, flower if rnd.random() < 0.55 else leaf)


def awning(name, colour):
    return m_corrugated(name, colour, period=0.36, tint=0.0, rough=0.95, metal=0.0)
