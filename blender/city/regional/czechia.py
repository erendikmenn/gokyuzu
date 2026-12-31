"""The Czech building set (world map: src/maps/world/city-regions.js 'czechia').

Eight cells, in the order of the runtime's regional slots: the baroque house of the old towns, the plain rendered house,
the ornate tenement of 1890-1914, the panel block in its new coat, the smooth fronts between the wars, sandstone for
public buildings, an arcaded street floor, and plain red tiles.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_stone, m_concrete,
                        m_corrugated)
import photo
from italy import arch, glass, pick, ring, surround, window
from central import blinds, clay, course, drop, holes_of, rails, sheet, shop_glass


def double(hole, pane, frame, depth, rows=2):
    """The outer pair of casements of a box window: four or six lights, nearly flush with the wall."""
    x0, x1, z0, z1 = hole
    window(x0, x1, z0, z1, pane, frame, depth=depth, mullions=(2, rows), fw=0.06)


def baroque():
    """17th and 18th century: smooth coloured lime, white flat frames with ears and curved hoods, flat strips."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (238, 233, 220), dirt=0.12)
    trim, frame = m_plain('trim', (246, 243, 234), rough=0.9, tint=0.12, noise=0.04), m_plain('frame', (238, 234, 222), noise=0.0)
    gl = glass(91)

    def b(ox, oz):
        rnd = random.Random(91)
        holes = holes_of(ox, oz, fh, [(0.75, 1.05), (2.5, 1.05), (4.95, 1.05), (6.7, 1.05)], 0.86, 2.6)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            c = (x0 + x1) / 2
            reveal(*h, 0.1, trim)
            double(h, pick(gl, rnd), frame, 0.1, rows=3)
            surround(x0, x1, z0, z1, trim, w=0.15, out=0.05, sill=False)
            for s in (x0 - 0.24, x1 + 0.12):      # ears
                box(s, s + 0.12, -0.045, 0.0, z1 - 0.12, z1 + 0.15, trim)
            box(x0 - 0.2, x1 + 0.2, -0.13, 0.0, z0 - 0.12, z0, trim)
            if i % 4 in (0, 3):                   # a curved hood in five pieces
                n = 6
                at = lambda k: (x0 - 0.26 + k * (x1 - x0 + 0.52) / n, z1 + 0.22 + 0.2 * (1 - (2 * k / n - 1) ** 2))
                for k in range(n):
                    (a, p), (q, r) = at(k), at(k + 1)
                    prism([(a, p), (q, r), (q, r + 0.1), (a, p + 0.1)], -0.17, 0.0, trim)
            else:
                box(x0 - 0.26, x1 + 0.26, -0.17, 0.0, z1 + 0.24, z1 + 0.34, trim)
            box(c - 0.12, c + 0.12, -0.08, 0.0, z1 + 0.02, z1 + 0.24, trim)
            box(x0, x1, -0.035, 0.0, z0 - 0.58, z0 - 0.2, trim)
        for x in (ox, ox + W / 2):
            box(x - 0.2, x + 0.2, -0.04, 0.0, oz + 0.14, oz + H - 0.1, trim)
        for f in range(2):
            course(ox, oz + f * fh - 0.1, 0.12, 0.17, trim)
            course(ox, oz + f * fh + 0.02, 0.1, 0.09, trim)
    periodic(b)


def plain():
    """The house of villages and small towns: scraped render, a light band around each window, a coloured base line."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (236, 232, 220), dirt=0.2)
    band_, frame = m_plain('band', (244, 241, 232), rough=0.9, tint=0.1), m_plain('frame', (240, 238, 230), noise=0.0)
    wood, tin = m_plain('wood', (112, 72, 46), rough=0.6, noise=0.1), m_plain('tin', (132, 124, 116), rough=0.5, metal=0.4, noise=0.06)
    leaf = m_plain('leaf', (170, 60, 66), rough=0.95, noise=0.5)
    gl = glass(92)

    def b(ox, oz):
        rnd = random.Random(92)
        holes = holes_of(ox, oz, fh, [(0.75, 1.25), (2.7, 0.75), (4.9, 1.4), (6.95, 0.75)], 0.88, 2.3)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            reveal(*h, 0.15, wall)
            m = wood if i % 4 > 1 else frame
            window(*h, pick(gl, rnd), m, depth=0.15, mullions=([2, 1, 3, 1][i % 4], 1), transom=0.7 if i % 4 < 2 else None, fw=0.07)
            box(x0 - 0.15, x1 + 0.15, -0.03, 0.0, z1, z1 + 0.15, band_)
            for x in (x0 - 0.15, x1):
                box(x, x + 0.15, -0.028, 0.0, z0, z1, band_)
            box(x0 - 0.1, x1 + 0.1, -0.12, 0.0, z0 - 0.07, z0, tin)
            if i in (2, 4):
                box(x0, x1, -0.28, -0.12, z0 - 0.02, z0 + 0.24, leaf)
        box(ox + 4.18, ox + 4.27, -0.14, -0.04, oz, oz + H, tin)
        for f in range(2):
            course(ox, oz + f * fh - 0.06, 0.16, 0.04, band_)
    periodic(b)


def tenement():
    """Vinohrady, Žižkov, Brno: channelled render, hoods on brackets, wreaths and heads, a small iron balcony."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (234, 228, 214), courses=0.42)
    trim, frame = m_plain('trim', (242, 237, 224), rough=0.88, tint=0.5, noise=0.06), m_plain('frame', (228, 222, 208), noise=0.0)
    iron = m_plain('iron', (48, 52, 50), rough=0.5, metal=0.5, noise=0.0)
    gl = glass(93)

    def b(ox, oz):
        rnd = random.Random(93)
        holes = holes_of(ox, oz, fh, [(0.7, 1.1), (2.5, 1.1), (4.95, 1.1), (6.75, 1.1)], 0.9, 3.0)
        for i in (1, 2):
            holes[4 + i] = (*holes[4 + i][:2], oz + fh + 0.2, holes[4 + i][3])
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            c = (x0 + x1) / 2
            reveal(*h, 0.2, trim)
            window(*h, pick(gl, rnd), frame, depth=0.2, mullions=(2, 1), transom=0.7, fw=0.065)
            surround(x0, x1, z0, z1, trim, w=0.18, out=0.09, sill=i not in (5, 6))
            if i < 4:
                box(x0 - 0.36, x1 + 0.36, -0.3, 0.0, z1 + 0.34, z1 + 0.46, trim)
                for x in (x0 - 0.3, x1 + 0.12):
                    box(x, x + 0.18, -0.24, 0.0, z1 + 0.02, z1 + 0.34, trim)
                prism([(x0 - 0.36, z1 + 0.46), (x1 + 0.36, z1 + 0.46), (c, z1 + 0.78)], -0.28, 0.0, trim)
                box(x0 - 0.1, x1 + 0.1, -0.08, 0.0, z0 - 0.7, z0 - 0.16, trim)
            else:                                 # a round panel with a head over the window
                n = 10
                ring(c - 0.24, c + 0.24, z1 + 0.22, trim, w=0.12, out=0.12, steps=n)
                box(c - 0.15, c + 0.15, -0.2, 0.0, z1 + 0.12, z1 + 0.42, trim)
                box(x0 - 0.22, x1 + 0.22, -0.14, 0.0, z1 + 0.14, z1 + 0.22, trim)
        z = oz + fh + 0.16
        for a in (2.15, 4.6):
            box(ox + a, ox + a + 1.8, -0.8, 0.0, z - 0.14, z, trim)
            rails(ox + a + 0.03, ox + a + 1.77, z, -0.76, iron, h=0.98, step=0.11)
        for f in range(2):
            course(ox, oz + f * fh - 0.14, 0.12, 0.24, trim)
            course(ox, oz + f * fh - 0.02, 0.12, 0.13, trim)
    periodic(b)


def panel():
    """The panelák after its renovation: insulated and painted, a darker field around the window strips, glazed loggias."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_concrete('wall', (238, 236, 228), tint=1.0, joints=(W / 2, fh), joint_dark=0.8, stains=0.05)
    field, white = m_plain('field', (178, 170, 156), rough=0.9, tint=1.0, noise=0.04), m_plain('white', (242, 242, 238), rough=0.8, noise=0.02)
    inner, pane = m_plain('inner', (204, 202, 194), rough=0.9, tint=0.3), m_plain('screen', (138, 160, 168), rough=0.15, noise=0.06)
    roll = blinds()
    gl = glass(94)

    def b(ox, oz):
        rnd = random.Random(94)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.6, ox + 2.0, z + 0.86, z + 2.26), (ox + 2.45, ox + 3.55, z + 0.86, z + 2.26)]
            log = (ox + 4.5, ox + 7.8, z + 0.12, z + fh - 0.16)
            wall_with_holes(ox, ox + W, z, z + fh, [*wins, log], wall)
            for i, h in enumerate(wins):
                reveal(*h, 0.17, white)
                window(*h, pick(gl, rnd), white, depth=0.17, mullions=(2, 1), fw=0.075)
                box(h[0] - 0.05, h[1] + 0.05, -0.09, 0.0, h[2] - 0.05, h[2], white)
                drop(h, [[0, 0.35], [0.6, 0]][f][i], roll, y=0.03)
            for a, c in ((0.35, 0.6), (2.0, 2.45), (3.55, 3.8)):
                box(ox + a, ox + c, -0.02, 0.0, z + 0.81, z + 2.26, field)
            x0, x1, z0, z1 = log
            reveal(*log, 1.0, inner)
            wall_with_holes(x0, x1, z0, z1, [(x0 + 0.3, x0 + 2.3, z0 + 0.05, z0 + 2.15)], inner, y=1.0)
            window(x0 + 0.3, x0 + 2.3, z0 + 0.05, z0 + 2.15, pick(gl, rnd), white, depth=0.08, y=1.0, mullions=(3, 1), fw=0.07)
            quad((x0, -0.04, z0), (x1, -0.04, z0), (x1, -0.04, z0 + 0.98), (x0, -0.04, z0 + 0.98), pane if f else field)
            for k in range(4):
                x = x0 + k * (x1 - x0 - 0.05) / 3
                box(x, x + 0.05, -0.07, 0.03, z0, z0 + 1.0, white)
            box(x0 - 0.02, x1 + 0.02, -0.08, 0.04, z0 + 0.98, z0 + 1.05, white)
    periodic(b)


def functional():
    """1920-1950: smooth pale render, wide three-part windows between string courses, tube rails, one tiled strip."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (238, 235, 226), dirt=0.13)
    tile, line = m_stone('tile', (182, 160, 134), tint=0.6, block=(0.2, 0.2), rough=0.4, var=0.12, joint=0.012), m_plain('line', (244, 242, 234), rough=0.85, tint=0.4)
    frame, iron = m_plain('frame', (150, 120, 92), rough=0.6, noise=0.05), m_plain('iron', (84, 90, 92), rough=0.5, metal=0.5, noise=0.0)
    roll = blinds('blind', (196, 184, 156))
    gl = glass(95)

    def b(ox, oz):
        rnd = random.Random(95)
        holes = []
        for f in range(2):
            z = oz + f * fh
            holes += [(ox + 0.55, ox + 3.15, z + 0.88, z + 2.4), (ox + 4.55, ox + 5.4, z + 0.16, z + 2.4), (ox + 5.95, ox + 7.55, z + 0.88, z + 2.4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            k = i % 3
            reveal(*h, 0.16, wall)
            window(*h, pick(gl, rnd), frame, depth=0.16, mullions=([3, 1, 2][k], 1), transom=None if k else 0.72, fw=0.065)
            drop(h, [0.35, 0, 0, 0, 0.6, 1.0][i], roll, y=0.03)
            if k == 1:
                box(ox + 4.3, ox + 7.75, -0.95, 0.0, z0 - 0.2, z0 - 0.03, line)
                for t in (0.18, 0.38, 0.58, 0.78, 0.98):
                    box(ox + 4.32, ox + 7.73, -0.92, -0.885, z0 + t - 0.018, z0 + t + 0.018, iron)
                for x in (4.34, 5.46, 6.58, 7.69):
                    box(ox + x, ox + x + 0.035, -0.925, -0.88, z0 - 0.03, z0 + 0.98, iron)
        for f in range(2):
            z = oz + f * fh
            box(ox + 0.35, ox + 3.35, -0.09, 0.0, z + 0.78, z + 0.88, line)
            box(ox + 0.35, ox + 3.35, -0.07, 0.0, z + 2.4, z + 2.5, line)
        box(ox + 3.62, ox + 3.98, -0.025, 0.0, oz, oz + H, tile)
    periodic(b)


def civic():
    """Theatres, schools, ministries, churches: warm sandstone, channelled below, half columns and tall lights above."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (214, 198, 164), tint=0.6, block=(1.33, 0.56), rough=0.84, var=0.16, joint=0.012)
    stone, frame = m_plain('trim', (220, 205, 172), rough=0.82, tint=0.5, noise=0.12), m_plain('frame', (120, 96, 70), noise=0.0)
    gl = glass(96)

    def b(ox, oz):
        rnd = random.Random(96)
        holes = holes_of(ox, oz, fh, [(1.2, 1.6), (5.2, 1.6)], 0.8, 3.65)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.42, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.42, mullions=(2, 3), fw=0.07)
            c = (x0 + x1) / 2
            if i > 1:
                arch(x0, x1, z1 - 0.8, wall, 0.42)
                ring(x0, x1, z1 - 0.8, stone, w=0.2, out=0.11)
                box(c - 0.15, c + 0.15, -0.24, 0.0, z1 - 0.04, z1 + 0.32, stone)
                for x in (x0 - 0.2, x1):
                    box(x, x + 0.2, -0.1, 0.0, z0, z1 - 0.8, stone)
            else:
                surround(x0, x1, z0, z1, stone, w=0.18, out=0.12, sill=False)
                for k in range(-2, 3):            # a fan of voussoirs
                    prism([(c + k * 0.3 - 0.13, z1 + 0.18), (c + k * 0.3 + 0.13, z1 + 0.18), (c + k * 0.4 + 0.17, z1 + 0.62), (c + k * 0.4 - 0.17, z1 + 0.62)],
                          -0.16 if k == 0 else -0.13, 0.0, stone)
            box(x0 - 0.22, x1 + 0.22, -0.2, 0.0, z0 - 0.18, z0, stone)
        for x in (ox, ox + W / 2):
            for k in range(7):
                box(x - 0.55, x + 0.55, -0.12, 0.0, oz + 0.34 + k * 0.53, oz + 0.8 + k * 0.53, stone)
            box(x - 0.42, x + 0.42, -0.22, 0.0, oz + fh + 0.26, oz + fh + 0.62, stone)
            for k, r in ((0, 0.34), (1, 0.25), (2, 0.14)):       # a half column in three facets
                box(x - r, x + r, -0.18 - 0.055 * k, 0.0, oz + fh + 0.62, oz + H - 0.66, stone)
            box(x - 0.46, x + 0.46, -0.36, 0.0, oz + H - 0.66, oz + H - 0.32, stone)
        for f in range(2):
            z = oz + f * fh
            course(ox, z - 0.14, 0.2, 0.42, stone)
            course(ox, z + 0.06, 0.18, 0.27, stone)
    periodic(b)


def shops():
    """Street floor: a vaulted arcade on stone piers with a lit shop behind it, a studded house door, a cellar pub."""
    W, H = Cell.W, Cell.H
    wall = photo.plaster('wall', (222, 208, 182), dirt=0.2, tint=0.0)
    stone = m_stone('stone', (196, 178, 146), tint=0.0, block=(0.67, 0.44), rough=0.85, var=0.14, joint=0.015)
    shade, wood = m_plain('shade', (148, 134, 114), rough=0.95, noise=0.08), m_plain('wood', (84, 56, 36), rough=0.55, noise=0.14)
    green, gilt = m_plain('green', (34, 66, 48), rough=0.4, noise=0.04), m_plain('gilt', (206, 172, 92), rough=0.4, noise=0.0)
    lit = shop_glass(97)

    def b(ox, oz):
        arcs = [(ox + 0.45, ox + 3.55, oz + 3.5), (ox + 5.75, ox + 7.65, oz + 3.2)]
        gate = (ox + 4.35, ox + 5.25, oz + 0.02, oz + 2.85)
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, t) for a, c, t in arcs] + [gate], wall)
        for i, (a, c, t) in enumerate(arcs):
            r, back = (c - a) / 2, 1.3 if i == 0 else 0.35
            reveal(a, c, oz + 0.02, t, back, shade)
            quad((a, back, oz), (c, back, oz), (c, back, t), (a, back, t), shade)
            arch(a, c, t - r, wall, back)
            ring(a, c, t - r, stone, w=0.24, out=0.07)
            for x in (a - 0.24, c):
                box(x, x + 0.24, -0.07, 0.0, oz, t - r, stone)
            window(a + 0.12, c - 0.12, oz + 0.45, oz + 2.5, lit[i], green if i else wood, depth=0.0, y=back - 0.02, mullions=(3 - i, 1), transom=0.8, fw=0.08)
            box(a, c, back - 0.09, back, oz + 0.02, oz + 0.45, green if i else wood)
            box(a + 0.1, c - 0.1, back - 0.12, back, oz + 2.5, oz + 2.9, green if i else wood)
            box(a + 0.45, c - 0.45, back - 0.14, back, oz + 2.62, oz + 2.78, gilt)
        x0, x1, z0, z1 = gate
        reveal(x0, x1, z0, z1, 0.3, stone)
        quad((x0, 0.3, z0), (x1, 0.3, z0), (x1, 0.3, z1), (x0, 0.3, z1), wood)
        for k in range(2):
            for lo, hi in ((0.12, 0.8), (0.95, 1.7), (1.85, 2.6)):
                box(x0 + 0.06 + k * 0.42, x0 + 0.42 + k * 0.42, 0.24, 0.3, z0 + lo, z0 + hi, wood)
        surround(x0, x1, z0, z1, stone, w=0.18, out=0.1, sill=False, head=0.12)
        course(ox, oz + H - 0.3, 0.2, 0.2, stone)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('czechia_baroque', baroque, 'facade', 8.4, 6.8, 2),
    ('czechia_plain', plain, 'facade', 8.4, 5.8, 2),
    ('czechia_tenement', tenement, 'facade', 8.4, 7.6, 2),
    ('czechia_panel', panel, 'facade', 8.2, 5.6, 2),
    ('czechia_functional', functional, 'facade', 8.0, 6.0, 2),
    ('czechia_civic', civic, 'facade', 8.0, 9.0, 2),
    ('czechia_shops', shops, 'ground', 8.0, 4.4, 1),
    ('czechia_tiles', lambda: sheet(clay('tiles', pan=0.18, course_=0.155, wave=0, moss=0.26, seed=98)), 'roof', 5.0, 5.0, 0),
]
