"""The British building set (world map: src/maps/world/city-regions.js 'uk').

Eight cells, in the order of the runtime's regional slots. The stock brick of the terraces is a pale buff with a full
tint mask: yellow, brown and sooty streets come from the vertex tint. White box sashes sit almost flush with the brick
under flat arches of rubbed red brick. Suburbs are pairs of houses, red brick below and render or pebbledash above.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone,
                        m_corrugated, m_concrete, m_glass)
import photo
from italy import arch, glass, pick, ring, surround, window
from france import guard, iron_mat

# No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).


def white(name='white', value=(236, 235, 230), **kw):
    return m_plain(name, value, rough=0.7, noise=0.04, **kw)


def sash(x0, x1, z0, z1, pane, frame, depth=0.1, panes=(3, 2), open_=0.0):
    """A sliding sash: a wide white box frame, a thick meeting rail and thin glazing bars, the lower half set back."""
    y = depth
    zm = (z0 + z1) / 2
    quad((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), pane)
    w = 0.09
    for x in (x0, x1 - w):
        box(x, x + w, y - 0.08, y - 0.004, z0, z1, frame)
    box(x0 + w, x1 - w, y - 0.078, y - 0.005, z1 - w, z1, frame)
    box(x0 + w, x1 - w, y - 0.076, y - 0.005, z0, z0 + w, frame)
    box(x0 + w, x1 - w, y - 0.074, y - 0.006, zm - 0.04, zm + 0.04, frame)
    for i in range(1, panes[0]):
        x = x0 + (x1 - x0) * i / panes[0]
        box(x - 0.017, x + 0.017, y - 0.04, y - 0.007, z0 + w, z1 - w, frame)
    for lo, hi in ((z0 + w, zm - 0.04), (zm + 0.04, z1 - w)):
        for j in range(1, panes[1]):
            z = lo + (hi - lo) * j / panes[1]
            box(x0 + w, x1 - w, y - 0.038, y - 0.008, z - 0.017, z + 0.017, frame)


def flat_arch(x0, x1, z, mat, h=0.3, out=0.012, splay=0.14):
    """Gauged brick: a splayed band over the opening."""
    prism([(x0, z), (x1, z), (x1 + splay, z + h), (x0 - splay, z + h)], -out, 0.0, mat)


def georgian():
    """The London terrace, 1700-1840: stock brick, sashes in a strict rhythm, taller on the first floor, a stone band."""
    W, H, fh = Cell.W, Cell.H, 3.45
    brick = m_brick('wall', (214, 200, 172), mortar=(0.6, 0.56, 0.48), tint=1.0, brick=(0.23, 0.0725), var=0.3)
    rubbed = m_brick('rubbed', (190, 116, 84), mortar=(0.6, 0.45, 0.36), tint=0.25, brick=(0.075, 0.3), var=0.12)
    trim, frame, iron = white(tint=0.2), white('frame', (240, 240, 236)), iron_mat()
    pipe, pots, leaf = m_plain('pipe', (36, 36, 38), rough=0.5, noise=0.03), m_plain('pot', (70, 66, 62), noise=0.1), m_plain('leaf', (74, 100, 50), rough=0.95, noise=0.4)
    gl = glass(61)

    def b(ox, oz):
        rnd = random.Random(61)
        holes = [(ox + 0.62 + i * 2.3, ox + 1.68 + i * 2.3, oz + (0.42 if f == 0 else fh + 0.78), oz + (2.75 if f == 0 else H - 0.72)) for f in range(2) for i in range(4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.12, trim)
            sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.12, panes=(3, 2) if i < 4 else (3, 1))
            flat_arch(x0, x1, z1, rubbed)
            box(x0 - 0.06, x1 + 0.06, -0.09, 0.0, z0 - 0.09, z0, trim)
            if i < 4:
                box(x0 - 0.12, x1 + 0.12, -0.34, 0.0, z0 - 0.16, z0 - 0.095, trim)
                guard(x0 - 0.1, x1 + 0.1, z0 - 0.09, -0.32, iron, h=0.7)
            elif i in (5, 6):
                box(x0 + 0.08, x1 - 0.08, -0.17, -0.02, z0, z0 + 0.17, pots)
                box(x0 + 0.05, x1 - 0.05, -0.19, -0.01, z0 + 0.17, z0 + 0.36, leaf)
        box(ox, ox + W, -0.05, 0.0, oz - 0.07, oz + 0.13, trim)
        # The party wall between two houses: a downpipe with its hopper.
        box(ox + 4.56, ox + 4.65, -0.13, -0.03, oz, oz + H, pipe)
        box(ox + 4.5, ox + 4.71, -0.2, -0.02, oz + H - 0.5, oz + H - 0.26, pipe)
    periodic(b)


def stucco():
    """Belgravia, Pimlico, Kensington and every seaside front: painted stucco, pediments, a balustraded balcony."""
    W, H, fh = Cell.W, Cell.H, 3.75
    wall = photo.plaster('wall', (238, 236, 228), dirt=0.07, courses=0.0)
    trim, frame = white(tint=0.9, value=(240, 238, 231)), white('frame', (240, 240, 236))
    iron = iron_mat()
    gl = glass(62)

    def b(ox, oz):
        rnd = random.Random(62)
        holes = [(ox + 0.55 + i * 2.3, ox + 1.75 + i * 2.3, oz + (0.2 if f == 0 else fh + 0.75), oz + (2.75 if f == 0 else fh + 2.75)) for f in range(2) for i in range(4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            reveal(x0, x1, z0, z1, 0.18, wall)
            sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.18, panes=(2, 2) if i < 4 else (2, 1))
            surround(x0, x1, z0, z1, trim, w=0.15, out=0.08, sill=i > 3)
            if i < 4:
                top = z1 + 0.15
                box(x0 - 0.33, x1 + 0.33, -0.28, 0.0, top + 0.12, top + 0.22, trim)
                for x in (x0 - 0.2, x1 + 0.04):
                    box(x, x + 0.16, -0.2, 0.0, top - 0.12, top + 0.12, trim)
                if i % 2 == 0:
                    prism([(x0 - 0.33, top + 0.22), (x1 + 0.33, top + 0.22), (c, top + 0.58)], -0.26, 0.0, trim)
            else:
                guard(x0 - 0.02, x1 + 0.02, z0, -0.15, iron, h=0.34)
        box(ox, ox + W, -0.8, 0.0, oz - 0.12, oz + 0.06, trim)
        box(ox, ox + W, -0.62, 0.0, oz - 0.24, oz - 0.12, trim)
        # Balusters between solid blocks.
        for k in range(46):
            x = ox + 0.05 + k * 0.2
            if (k % 11.5) >= 1.5:
                box(x, x + 0.1, -0.76, -0.64, oz + 0.06, oz + 0.66, trim)
        for x in (ox - 0.16, ox + W / 2 - 0.16):
            box(x, x + 0.36, -0.79, -0.6, oz + 0.06, oz + 0.68, trim)
        box(ox, ox + W, -0.83, -0.58, oz + 0.66, oz + 0.8, trim)
        box(ox, ox + W, -0.13, 0.0, oz + fh + 0.12, oz + fh + 0.3, trim)
    periodic(b)


def victorian():
    """1860-1910: red brick and white stone dressings, canted bays through both storeys, mansion flats and terraces."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (186, 108, 80), mortar=(0.56, 0.44, 0.36), tint=0.75, brick=(0.23, 0.0725), var=0.2)
    trim, frame = white(value=(230, 222, 204), tint=0.15), white('frame', (240, 240, 236))
    pipe = m_plain('pipe', (40, 40, 44), rough=0.5, noise=0.03)
    gl = glass(63)

    def b(ox, oz):
        rnd = random.Random(63)
        for h in range(2):
            a = ox + h * W / 2
            for f in range(2):
                z = oz + f * fh
                side = [(a + 3.35, a + 4.25, z + 0.75, z + 2.5)]
                bay = (a + 0.35, a + 2.85)
                wall_with_holes(a, a + W / 2, z, z + fh, side, brick)
                x0, x1, z0, z1 = side[0]
                reveal(x0, x1, z0, z1, 0.14, trim)
                sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.14, panes=(2, 1))
                box(x0 - 0.12, x1 + 0.12, -0.05, 0.0, z1, z1 + 0.28, trim)
                box((x0 + x1) / 2 - 0.1, (x0 + x1) / 2 + 0.1, -0.09, 0.0, z1 - 0.02, z1 + 0.36, trim)
                box(x0 - 0.1, x1 + 0.1, -0.12, 0.0, z0 - 0.12, z0, trim)
                # The bay: a front of two lights between narrow slanted sides.
                # Steeper sides catch a sun from behind the front.
                y = -0.5
                l, r = bay[0] + 0.6, bay[1] - 0.6
                for lo, hi, m in ((0.0, 0.78, brick), (0.78, 0.92, trim), (2.5, 2.78, trim), (2.78, fh, brick)):
                    quad((l, y, z + lo), (r, y, z + lo), (r, y, z + hi), (l, y, z + hi), m)
                    quad((bay[0], 0, z + lo), (l, y, z + lo), (l, y, z + hi), (bay[0], 0, z + hi), m)
                    quad((r, y, z + lo), (bay[1], 0, z + lo), (bay[1], 0, z + hi), (r, y, z + hi), m)
                sash(l + 0.1, r - 0.1, z + 0.92, z + 2.5, pick(gl, rnd), frame, depth=y + 0.09, panes=(2, 1))
                for x in (l - 0.02, r - 0.1):
                    box(x, x + 0.12, y - 0.03, y + 0.12, z + 0.92, z + 2.5, trim)
                for s, (p, q) in enumerate(((bay[0], l), (bay[1], r))):
                    pane = pick(gl, rnd)
                    at = lambda t: (p + (q - p) * t, y * t)
                    for lo, hi, m in ((0.0, 0.2, trim), (0.2, 0.32, frame), (0.32, 0.72, pane), (0.72, 0.84, frame), (0.84, 1.0, trim)):
                        e, g = (lo, hi) if s == 0 else (hi, lo)
                        (ax, ay), (bx, by) = at(e), at(g)
                        quad((ax, ay, z + 0.92), (bx, by, z + 0.92), (bx, by, z + 2.5), (ax, ay, z + 2.5), m)
                box(l - 0.05, r + 0.05, y - 0.08, y, z + 2.78, z + 2.9, trim)
            # Bands of stone run through between the bays.
            for f in range(2):
                for q in (0.62, 2.62):
                    box(a + 2.87, a + W / 2 + 0.33, -0.028, 0.0, oz + f * fh + q, oz + f * fh + q + 0.13, trim)
            box(a + 4.5, a + 4.59, -0.14, -0.04, oz, oz + H, pipe)
    periodic(b)


def council():
    """London County Council and borough blocks, 1930s-70s: brown and yellow brick, a white slab at every deck, access
    balconies with glazed or solid fronts, white casements."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (206, 178, 134), mortar=(0.56, 0.5, 0.42), tint=0.8, brick=(0.23, 0.0725), var=0.26)
    slab, frame = white('slab', (228, 226, 218), tint=0.1), white('frame', (240, 241, 238))
    door = [m_plain('door0', (42, 74, 112), rough=0.5), m_plain('door1', (136, 40, 40), rough=0.5)]
    screen = m_plain('screen', (134, 146, 148), rough=0.3, noise=0.05)
    iron = m_plain('iron', (52, 54, 58), rough=0.5, metal=0.4, noise=0.0)
    gl = glass(64)

    def b(ox, oz):
        rnd = random.Random(64)
        for f in range(2):
            z = oz + f * fh
            deck = (ox + 0.2, ox + 4.6, z + 0.12, z + fh - 0.16)
            wins = [(ox + 5.15, ox + 6.25, z + 0.95, z + 2.3), (ox + 6.75, ox + 7.65, z + 0.95, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, [deck, *wins], brick)
            x0, x1, z0, z1 = deck
            reveal(x0, x1, z0, z1, 1.2, slab)
            inner = [(x0 + 0.25, x0 + 1.7, z0 + 0.95, z0 + 2.15), (x0 + 2.35, x0 + 3.2, z0, z0 + 2.15), (x0 + 3.85, x0 + 4.35, z0 + 0.95, z0 + 2.15)]
            wall_with_holes(x0, x1, z0, z1, inner, brick, y=1.2)
            for i, (a, c, lo, hi) in enumerate(inner):
                if i == 1:
                    quad((a, 1.24, lo), (c, 1.24, lo), (c, 1.24, hi), (a, 1.24, hi), door[f])
                    box(a + 0.2, c - 0.2, 1.2, 1.235, lo + 1.35, lo + 1.85, screen)
                else:
                    window(a, c, lo, hi, pick(gl, rnd), frame, depth=0.06, y=1.2, mullions=(2, 1), fw=0.07)
            for k in range(4):
                a = x0 + 0.04 + k * 1.09
                box(a + 0.04, a + 1.01, 0.03, 0.06, z0 + 0.08, z0 + 0.92, screen if f else slab)
                box(a - 0.03, a + 0.03, -0.01, 0.08, z0, z0 + 1.0, iron)
            box(x0, x1, -0.02, 0.09, z0 + 0.98, z0 + 1.04, iron)
            for a, c, lo, hi in wins:
                reveal(a, c, lo, hi, 0.1, brick)
                window(a, c, lo, hi, pick(gl, rnd), frame, depth=0.1, mullions=(2, 1), transom=0.72, fw=0.07, sill=slab)
                box(a - 0.05, c + 0.05, -0.02, 0.0, hi, hi + 0.16, slab)
            box(ox, ox + W, -0.1, 0.0, z - 0.14, z + 0.1, slab)
    periodic(b)


def semi():
    """The suburb between the wars, and the houses after it: red brick below, render above, wide casements with
    leaded top lights, a porch door. One repeat is one house."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('brick', (176, 104, 78), mortar=(0.55, 0.46, 0.38), tint=0.3, brick=(0.23, 0.0725), var=0.2)
    render = photo.plaster('wall', (236, 232, 222), dirt=0.14)
    trim, frame = white(tint=0.1), white('frame', (242, 242, 239))
    door, tilehung = m_plain('door', (40, 66, 58), rough=0.45), m_brick('hung', (166, 92, 68), mortar=(0.16, 0.08, 0.06), tint=0.25, brick=(0.17, 0.11), var=0.25)
    pipe = m_plain('pipe', (42, 42, 44), rough=0.5, noise=0.03)
    gl = glass(65)

    def b(ox, oz):
        rnd = random.Random(65)
        low = [(ox + 0.6, ox + 3.6, oz + 0.75, oz + 2.25), (ox + 4.9, ox + 5.85, oz + 0.02, oz + 2.15), (ox + 6.5, ox + 7.7, oz + 1.05, oz + 2.25)]
        up = [(ox + 0.6, ox + 3.6, oz + fh + 0.85, oz + fh + 2.2), (ox + 4.75, ox + 5.95, oz + fh + 1.0, oz + fh + 2.2), (ox + 6.6, ox + 7.6, oz + fh + 1.0, oz + fh + 2.2)]
        wall_with_holes(ox, ox + W, oz, oz + fh, low, brick)
        wall_with_holes(ox, ox + W, oz + fh, oz + H, up, render)
        for i, (x0, x1, z0, z1) in enumerate(low + up):
            reveal(x0, x1, z0, z1, 0.12, trim)
            if i == 1:
                quad((x0, 0.12, z0), (x1, 0.12, z0), (x1, 0.12, z1), (x0, 0.12, z1), door)
                for k in range(2):
                    box(x0 + 0.12 + k * 0.4, x0 + 0.43 + k * 0.4, 0.09, 0.115, z0 + 0.2, z0 + 1.1, door)
                box(x0 + 0.15, x1 - 0.15, 0.08, 0.115, z0 + 1.35, z0 + 1.9, gl[2])
                box(x0 - 0.45, x1 + 0.45, -0.75, 0.0, z1 + 0.12, z1 + 0.26, trim)
                continue
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.12, mullions=(4 if i % 3 == 0 else 2, 1), transom=0.72, fw=0.08)
            box(x0 - 0.08, x1 + 0.08, -0.1, 0.0, z0 - 0.09, z0, trim)
        # The front bay is hung with tiles between its two windows.
        box(ox + 0.45, ox + 3.75, -0.06, 0.0, oz + 2.34, oz + fh + 0.74, tilehung)
        box(ox + 4.3, ox + 4.38, -0.12, -0.03, oz, oz + H, pipe)
        box(ox + 3.76, ox + W + 0.44, -0.035, 0.0, oz + fh - 0.05, oz + fh + 0.09, trim)
        box(ox, ox + W, -0.13, 0.0, oz + H - 0.16, oz + H - 0.02, trim)
    periodic(b)


def portland():
    """Whitehall, the City, town halls and stations: pale Portland stone, rusticated below, giant half columns above."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (226, 224, 214), tint=0.5, block=(1.33, 0.5), rough=0.8, var=0.08, joint=0.014)
    stone, frame = white('stone', (232, 230, 221), tint=0.4), m_plain('frame', (220, 220, 214), noise=0.0)
    gl = glass(66)

    def b(ox, oz):
        rnd = random.Random(66)
        holes = [(ox + 1.25 + i * 4, ox + 2.75 + i * 4, oz + f * fh + 0.8, oz + f * fh + 3.55) for f in range(2) for i in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            reveal(x0, x1, z0, z1, 0.36, wall)
            sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.36, panes=(3, 2))
            if i < 2:
                for k in range(-2, 3):     # voussoirs of a flat arch
                    prism([(c + k * 0.32 - 0.14, z1), (c + k * 0.32 + 0.14, z1), (c + k * 0.42 + 0.18, z1 + 0.5), (c + k * 0.42 - 0.18, z1 + 0.5)],
                          -0.17 if k == 0 else -0.08, 0.0, stone)
                box(x0 - 0.15, x1 + 0.15, -0.16, 0.0, z0 - 0.16, z0, stone)
            else:
                surround(x0, x1, z0, z1, stone, w=0.18, out=0.1, sill=True)
                top = z1 + 0.18
                box(x0 - 0.36, x1 + 0.36, -0.3, 0.0, top + 0.06, top + 0.17, stone)
                prism([(x0 - 0.36, top + 0.17), (x1 + 0.36, top + 0.17), (c, top + 0.55)], -0.27, 0.0, stone)
        for x in (ox, ox + W / 2):
            for k, (w, out) in enumerate(((0.4, 0.12), (0.32, 0.24), (0.2, 0.31))):    # a half column in three steps
                box(x - w, x + w, -out, 0.0, oz + fh + 0.36, oz + H - 0.72, stone)
            box(x - 0.5, x + 0.5, -0.38, 0.0, oz + H - 0.72, oz + H - 0.42, stone)
            box(x - 0.48, x + 0.48, -0.36, 0.0, oz + fh + 0.12, oz + fh + 0.36, stone)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.42, 0.0, z - 0.14, z + 0.07, stone)
            box(ox, ox + W, -0.22, 0.0, z - 0.4, z - 0.14, stone)
    periodic(b)


def shops():
    """The high street: painted timber fronts between pilasters, a sloping fascia with its lettering, a pub in tiles."""
    W, H = Cell.W, Cell.H
    wall = m_brick('wall', (170, 146, 112), mortar=(0.5, 0.46, 0.4), tint=0.0, brick=(0.23, 0.0725), var=0.28)
    trim = white(tint=0.0, value=(226, 222, 210))
    paint = [m_plain(f'front{i}', c, rough=0.4, noise=0.04) for i, c in enumerate([(26, 62, 50), (28, 40, 68), (124, 34, 38)])]
    gilt, dark = m_plain('gilt', (214, 188, 120), rough=0.4, noise=0.0), m_plain('dark', (34, 34, 36), rough=0.4, noise=0.0)
    cloth = m_corrugated('awning', (196, 188, 168), period=0.5, tint=0.0, rough=0.95, metal=0.0)
    lit = [m_glass(f'shop{i}', 660 + i, style='plain', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate([(0.22, 0.16, 0.09), (0.16, 0.15, 0.13), (0.2, 0.14, 0.08)])]

    def b(ox, oz):
        top = oz + 3.05
        bays = [(ox + 0.3, ox + 3.7, 0), (ox + 4.3, ox + 6.0, 1), (ox + 6.4, ox + 7.75, 2)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, top) for a, c, _ in bays], wall)
        for a, c, i in bays:
            m = paint[i]
            reveal(a, c, oz + 0.02, top, 0.35, m)
            n = 4 if i == 0 else 2
            window(a, c, oz + 0.6, oz + 2.5, lit[i], m, depth=0.35, mullions=(n, 1), transom=0.78, fw=0.07)
            box(a, c, 0.16, 0.31, oz + 0.02, oz + 0.6, m)
            box(a - 0.03, c + 0.03, -0.16, 0.0, oz + 2.5, top + 0.02, m)
            box(a - 0.1, c + 0.1, -0.3, 0.0, top + 0.02, top + 0.14, trim if i == 1 else m)
            # Letters on the fascia.
            t = (c - a) * 0.6
            k = round(t / 0.22)
            for j in range(k):
                if j % 6 != 4:
                    x = (a + c) / 2 - t / 2 + j * 0.22
                    box(x, x + 0.14, -0.175, -0.16, oz + 2.68, oz + 2.9, gilt)
            for x in (a - 0.16, c):
                box(x, x + 0.16, -0.12, 0.0, oz, oz + 2.5, m)
                box(x - 0.03, x + 0.19, -0.22, 0.0, oz + 2.5, top + 0.2, m)
            d = a + (c - a) * (0.5 if i == 0 else 0.72)
            box(d - 0.42, d + 0.42, 0.13, 0.32, oz + 0.02, oz + 0.66, dark)
        a, c = ox + 4.25, ox + 6.05
        quad((a, -0.18, oz + 2.62), (c, -0.18, oz + 2.62), (c, -1.2, oz + 2.2), (a, -1.2, oz + 2.2), cloth)
        quad((a, -1.2, oz + 2.2), (c, -1.2, oz + 2.2), (c, -1.2, oz + 2.02), (a, -1.2, oz + 2.02), cloth)
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.3, oz + H - 0.06, trim)
    periodic(b)


def slate_roof():
    """Welsh slate, or with a warm tint the plain clay and concrete tiles of the suburbs."""
    W, H = Cell.W, Cell.H
    m = photo.slates('slates')
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('uk_georgian', georgian, 'facade', 9.2, 6.5, 2),
    ('uk_stucco', stucco, 'facade', 9.2, 7.2, 2),
    ('uk_victorian', victorian, 'facade', 9.6, 6.4, 2),
    ('uk_council', council, 'facade', 8.0, 5.8, 2),
    ('uk_semi', semi, 'facade', 8.4, 5.6, 2),
    ('uk_portland', portland, 'facade', 8.0, 9.0, 2),
    ('uk_shops', shops, 'ground', 8.0, 4.4, 1),
    ('uk_slate', slate_roof, 'roof', 5.0, 5.0, 0),
]
