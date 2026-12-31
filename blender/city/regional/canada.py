"""The Canadian building set (world map: src/maps/world/city-regions.js 'canada').

Toronto's bay-and-gable terraces in red and buff brick, Montréal's greystone with its outside stairs, brick walk-ups,
concrete slabs with a balcony for every flat, brick and siding in the suburbs, dark rock-faced sandstone for the state.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_siding,
                        m_concrete)
from america import (awning, bay, black_iron, cooler, letters, lit_glass, paint_mat, rail, shingle_roof)
from italy import arch, glass, pick, ring, window
from uk import flat_arch, sash


def bay_and_gable():
    """1875-1905: narrow terraces, a tall canted bay, buff brick dressings and quoins on red, tall narrow sashes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (196, 146, 118), mortar=(0.54, 0.47, 0.41), tint=0.95, brick=(0.21, 0.07), var=0.2)
    buff = m_brick('buff', (222, 196, 146), mortar=(0.58, 0.52, 0.42), tint=0.15, brick=(0.21, 0.07), var=0.1)
    frame, pipe = paint_mat('frame', (234, 230, 220)), m_plain('pipe', (70, 62, 56), rough=0.5)
    gl = glass(111)

    def b(ox, oz):
        rnd = random.Random(111)
        for h in range(2):
            a = ox + h * W / 2
            for f in range(2):
                z = oz + f * fh
                x0, x1, z0, z1 = a + 3.2, a + 4.05, z + 0.75, z + 2.65
                wall_with_holes(a, a + W / 2, z, z + fh, [(x0, x1, z0, z1)], brick)
                reveal(x0, x1, z0, z1, 0.16, brick)
                sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.16, panes=(1, 1))
                flat_arch(x0, x1, z1, buff, h=0.32, out=0.03)
                box(x0 - 0.1, x1 + 0.1, -0.1, 0.0, z0 - 0.12, z0, frame)
                bay(a + 0.3, a + 2.8, z, fh, 0.62, 0.75, 2.62, brick, buff, frame, gl, rnd, slant=0.66, band_=0.13)
                box(a + 2.82, a + W / 2 + 0.28, -0.03, 0.0, z + 0.2, z + 0.36, buff)
                for k in range(6):      # quoins on the party wall
                    w = 0.17 if k % 2 else 0.1
                    box(a + W / 2 - w, a + W / 2 - 0.01, -0.02, 0.0, z + 0.42 + k * 0.47, z + 0.8 + k * 0.47, buff)
            box(a + 4.2, a + 4.28, -0.12, -0.03, oz, oz + H, pipe)
    periodic(b)


def plex():
    """The Plateau, 1890-1930: grey limestone, two or three flats one above the other, an iron stair to every door."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (218, 216, 208), tint=1.0, block=(0.66, 0.36), rough=0.9, var=0.13, joint=0.012)
    trim, frame = m_plain('trim', (222, 219, 210), rough=0.8, noise=0.06, tint=0.8), paint_mat('frame', (228, 228, 222))
    iron, wood, door = black_iron(), m_plain('deck', (132, 116, 98), noise=0.12), [m_plain('door0', (108, 40, 36), rough=0.5), m_plain('door1', (40, 72, 88), rough=0.5)]
    gl = glass(112)

    def b(ox, oz):
        rnd = random.Random(112)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.55, ox + 1.4, z + 0.12, z + 2.5), (ox + 2.35, ox + 3.6, z + 0.75, z + 2.5), (ox + 5.1, ox + 6.0, z + 0.75, z + 2.5), (ox + 7.05, ox + 7.95, z + 0.75, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, wall)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.2, trim)
                if i == 0:
                    quad((x0, 0.2, z0), (x1, 0.2, z0), (x1, 0.2, z0 + 2.0), (x0, 0.2, z0 + 2.0), door[f])
                    box(x0 + 0.15, x1 - 0.15, 0.16, 0.195, z0 + 0.9, z0 + 1.85, gl[1])
                    window(x0, x1, z0 + 2.0, z1, gl[2], frame, depth=0.2, fw=0.05)
                elif i == 1:
                    sash(x0, (x0 + x1) / 2 - 0.02, z0, z1, pick(gl, rnd), frame, depth=0.2, panes=(1, 1))
                    sash((x0 + x1) / 2 + 0.02, x1, z0, z1, pick(gl, rnd), frame, depth=0.2, panes=(1, 1))
                else:
                    sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.2, panes=(1, 1))
                box(x0 - 0.12, x1 + 0.12, -0.07, 0.0, z1, z1 + 0.28, trim)
                if i:
                    box(x0 - 0.1, x1 + 0.1, -0.12, 0.0, z0 - 0.14, z0, trim)
            a, c = ox + 0.25, ox + 4.05
            box(a, c, -1.4, 0.0, z - 0.1, z + 0.07, wood)
            rail(a, c, z + 0.07, -1.38, iron, h=0.95, step=0.13, thick=0.025)
            for x in (a + 0.03, c - 0.12):
                box(x, x + 0.09, -1.36, -1.27, z + 0.07, z + fh - 0.1, iron)
            # The stair of each floor, seen from the street behind the rail.
            p, q = a + 0.95, c - 0.2
            for y in (-1.5, -2.2):
                prism([(q, z + 0.05), (q - 0.14, z + 0.05), (p - 0.14, z + fh - 0.1), (p, z + fh - 0.1)], y - 0.03, y, iron)
            for k in range(1, 15):
                t = k / 15
                x, h = q + (p - q) * t, z + 0.05 + (fh - 0.15) * t
                box(x - 0.17, x + 0.04, -2.19, -1.51, h - 0.03, h, wood)
                box(x - 0.08, x - 0.06, -2.26, -2.235, h, h + 0.8, iron)
            prism([(q - 0.03, z + 0.85), (q - 0.08, z + 0.85), (p - 0.08, z + fh + 0.7), (p - 0.03, z + fh + 0.7)], -2.28, -2.24, iron)
    periodic(b)


def walk_up():
    """Three and four storeys between 1910 and 1960: brown and yellow brick, wide sashes, stone sills, a stacked
    balcony with a solid front."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (204, 160, 122), mortar=(0.54, 0.48, 0.42), tint=0.95, brick=(0.21, 0.07), var=0.24)
    stone, frame = m_plain('stone', (220, 214, 200), rough=0.8, noise=0.07, tint=0.2), paint_mat('frame', (236, 236, 230))
    unit, grille = m_plain('unit', (206, 204, 196), noise=0.06), m_plain('grille', (120, 120, 118), noise=0.0)
    gl = glass(113)

    def b(ox, oz):
        rnd = random.Random(113)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.55, ox + 2.15, z + 0.85, z + 2.3), (ox + 2.75, ox + 3.6, z + 0.85, z + 2.3), (ox + 4.75, ox + 5.6, z + 0.12, z + 2.3), (ox + 5.95, ox + 7.2, z + 0.85, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, brick)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.14, brick)
                if x1 - x0 > 1.2:
                    m = (x0 + x1) / 2
                    sash(x0, m - 0.02, z0, z1, pick(gl, rnd), frame, depth=0.14, panes=(1, 1))
                    sash(m + 0.02, x1, z0, z1, pick(gl, rnd), frame, depth=0.14, panes=(1, 1))
                else:
                    sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.14, panes=(1, 1))
                if i != 2:
                    box(x0 - 0.08, x1 + 0.08, -0.08, 0.0, z0 - 0.11, z0, stone)
                box(x0 - 0.1, x1 + 0.1, -0.025, 0.0, z1, z1 + 0.2, stone if f == 0 else brick)
                if i == 1:
                    cooler(x0 + 0.1, z0, unit, grille)
            a, c = ox + 4.55, ox + 7.55
            box(a, c, -1.15, 0.0, z - 0.1, z + 0.08, stone)
            box(a + 0.02, c - 0.02, -1.13, -1.0, z + 0.08, z + 0.72, brick)
            box(a, c, -1.17, -0.98, z + 0.72, z + 0.8, stone)
            box(ox, ox + W, -0.03, 0.0, z + 2.62, z + 2.76, brick)
    periodic(b)


def slab():
    """The apartment tower of 1960-80 and the condominium after it: concrete floors, a balcony along every flat."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    conc = m_concrete('wall', (224, 221, 213), tint=0.9, joints=None, stains=0.13)
    brick = m_brick('brick', (208, 180, 148), mortar=(0.56, 0.52, 0.46), tint=0.8, brick=(0.21, 0.07), var=0.14)
    frame, panel = m_plain('frame', (92, 98, 102), rough=0.4, metal=0.3, noise=0.0), [m_plain('panel0', (232, 232, 226), noise=0.05, tint=0.4), m_plain('panel1', (128, 148, 156), rough=0.25, noise=0.05)]
    gl = glass(114)

    def b(ox, oz):
        rnd = random.Random(114)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.4, ox + 2.8, z + 0.1, z + 2.35), (ox + 4.4, ox + 5.9, z + 0.85, z + 2.35), (ox + 6.4, ox + 7.6, z + 0.85, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, brick)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.1, conc)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.1, mullions=((3, 2, 2)[i], 1), fw=0.05)
            box(ox, ox + W, -0.05, 0.0, z - 0.12, z + 0.1, conc)
            a, c = ox + 0.12, ox + 3.86
            box(a, c, -1.6, 0.0, z - 0.1, z + 0.08, conc)
            for k in range(3):
                x = a + 0.03 + k * 1.24
                box(x, x + 1.19, -1.56, -1.52, z + 0.16, z + 0.98, panel[k == 1])
            box(a, c, -1.58, -1.5, z + 0.98, z + 1.05, frame)
        box(ox + 3.88, ox + 4.06, -1.5, 0.0, oz, oz + H, conc)
    periodic(b)


def house():
    """The detached house from Halifax to Vancouver: brick below, siding above, broad windows in white vinyl."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('brick', (178, 116, 92), mortar=(0.56, 0.5, 0.44), tint=0.35, brick=(0.21, 0.07), var=0.24)
    wall = m_siding('wall', (236, 234, 227), board=0.12, tint=1.0, rough=0.7, shadow=0.28)
    trim, door = paint_mat('trim', (242, 241, 236)), m_plain('door', (48, 58, 66), rough=0.5)
    stone = m_plain('stone', (214, 206, 190), rough=0.85, noise=0.08)
    gl = glass(115)

    def b(ox, oz):
        rnd = random.Random(115)
        low = [(ox + 0.65, ox + 2.35, oz + 0.75, oz + 2.15), (ox + 2.95, ox + 3.85, oz + 0.05, oz + 2.15), (ox + 5.0, ox + 7.5, oz + 0.75, oz + 2.15)]
        up = [(ox + 0.8, ox + 2.2, oz + fh + 0.85, oz + fh + 2.15), (ox + 2.95, ox + 3.75, oz + fh + 0.85, oz + fh + 2.15), (ox + 5.35, ox + 7.15, oz + fh + 0.85, oz + fh + 2.15)]
        wall_with_holes(ox, ox + W, oz, oz + fh, low, brick)
        wall_with_holes(ox, ox + W, oz + fh, oz + H, up, wall)
        for i, (x0, x1, z0, z1) in enumerate(low + up):
            reveal(x0, x1, z0, z1, 0.1, trim)
            if i == 1:
                quad((x0, 0.1, z0), (x1, 0.1, z0), (x1, 0.1, z1), (x0, 0.1, z1), door)
                box(x0 + 0.2, x1 - 0.2, 0.06, 0.095, z0 + 0.95, z1 - 0.15, gl[2])
                box(x0 - 0.4, x1 + 0.15, -0.8, 0.0, z1 + 0.14, z1 + 0.28, trim)
                continue
            window(x0, x1, z0, z1, pick(gl, rnd), trim, depth=0.1, mullions=(3 if i % 3 == 2 else 2 if i % 3 == 0 else 1, 1), fw=0.06)
            if i < 3:
                box(x0 - 0.1, x1 + 0.1, -0.07, 0.0, z0 - 0.12, z0, stone)
                box(x0 - 0.12, x1 + 0.12, -0.03, 0.0, z1, z1 + 0.22, stone)
            else:
                box(x0 - 0.1, x1 + 0.1, -0.05, 0.0, z0 - 0.1, z0, trim)
                box(x0 - 0.1, x1 + 0.1, -0.05, 0.0, z1, z1 + 0.12, trim)
        box(ox, ox + W, -0.06, 0.0, oz + fh - 0.08, oz + fh + 0.1, trim)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.16, oz + H - 0.02, trim)
        box(ox + 4.32, ox + 4.4, -0.1, -0.02, oz, oz + H, trim)
    periodic(b)


def sandstone():
    """Parliament, old city halls, universities: rock-faced sandstone, pointed and round arches, pale dressings."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (206, 192, 166), tint=0.8, block=(0.7, 0.36), rough=0.92, var=0.2, joint=0.014)
    trim, frame = m_plain('trim', (222, 212, 192), rough=0.85, noise=0.08, tint=0.4), m_plain('frame', (66, 60, 54), noise=0.0)
    gl = glass(116)

    def b(ox, oz):
        rnd = random.Random(116)
        holes = [(ox + x, ox + x + 1.05, oz + f * fh + 0.9, oz + f * fh + (3.3 if f == 0 else 3.5)) for f in range(2) for x in (0.72, 2.2, 4.72, 6.2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            f, c = i // 4, (x0 + x1) / 2
            reveal(x0, x1, z0, z1, 0.4, trim)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.4, mullions=(2, 3), fw=0.05)
            if f:
                s = z1 - 0.85      # a pointed head
                for k in (-1, 1):
                    e = c + k * (x1 - x0) / 2
                    prism([(e, s), (e, z1), (c, z1), (c + k * 0.2, z1 - 0.2), (c + k * 0.38, z1 - 0.47)], 0.0, 0.38, wall)
                    prism([(e, s), (e + k * 0.17, s), (c + k * 0.52, z1 - 0.35), (c, z1 + 0.22), (c, z1), (c + k * 0.2, z1 - 0.2), (c + k * 0.38, z1 - 0.47)], -0.09, 0.0, trim)
            else:
                arch(x0, x1, z1 - 0.525, wall, 0.38)
                ring(x0, x1, z1 - 0.525, trim, w=0.2, out=0.09)
            box(x0 - 0.15, x1 + 0.15, -0.14, 0.0, z0 - 0.16, z0, trim)
        for x in (ox, ox + W / 2):
            box(x - 0.3, x + 0.3, -0.42, 0.0, oz, oz + fh + 1.2, wall)
            box(x - 0.24, x + 0.24, -0.26, 0.0, oz + fh + 1.2, oz + H, wall)
            box(x - 0.34, x + 0.34, -0.46, 0.0, oz + fh + 1.12, oz + fh + 1.26, trim)
        for f in range(2):
            box(ox, ox + W, -0.12, 0.0, oz + f * fh + 0.18, oz + f * fh + 0.36, trim)
        for k in range(16):
            box(ox + 0.12 + k * 0.5, ox + 0.34 + k * 0.5, -0.2, 0.0, oz + H - 0.42, oz + H - 0.16, trim)
    periodic(b)


def shops():
    """Queen Street and Saint-Laurent: old brick, a cornice of pressed metal, painted fronts, a doughnut shop's red."""
    W, H = Cell.W, Cell.H
    wall = m_brick('wall', (168, 104, 80), mortar=(0.52, 0.44, 0.38), tint=0.0, brick=(0.21, 0.07), var=0.22)
    paint = [m_plain(f'front{i}', c, rough=0.45, noise=0.05) for i, c in enumerate([(44, 50, 54), (166, 36, 36), (36, 88, 96)])]
    white, metal = m_plain('white', (240, 238, 230), noise=0.0), m_plain('cornice', (196, 188, 170), rough=0.6, noise=0.08)
    cloth, wood = m_plain('cloth', (46, 92, 66), rough=0.95, noise=0.08), m_plain('wood', (128, 84, 52), rough=0.6, noise=0.12)
    lit = lit_glass(117, [(0.26, 0.21, 0.14), (0.28, 0.24, 0.18), (0.2, 0.2, 0.19)])

    def b(ox, oz):
        top = oz + 2.75
        bays = [(ox + 0.35, ox + 3.65, 0), (ox + 4.35, ox + 6.4, 1), (ox + 6.85, ox + 7.7, 2)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, top) for a, c, _ in bays], wall)
        for a, c, i in bays:
            m = paint[i]
            reveal(a, c, oz + 0.02, top, 0.3, m)
            if i == 2:
                quad((a, 0.3, oz), (c, 0.3, oz), (c, 0.3, oz + 2.15), (a, 0.3, oz + 2.15), wood)
                box(a + 0.15, c - 0.15, 0.26, 0.295, oz + 0.95, oz + 1.95, lit[2])
                window(a, c, oz + 2.15, top, lit[2], m, depth=0.3, fw=0.05)
                continue
            window(a, c, oz + 0.5, top, lit[i], m, depth=0.3, mullions=(3 if i == 0 else 2, 1), transom=0.8, fw=0.06)
            box(a, c, 0.12, 0.29, oz + 0.02, oz + 0.5, m)
            box(a - 0.15, c + 0.15, -0.2, 0.0, top + 0.12, top + 0.75, m)
            letters(a + 0.15, c - 0.15, top + 0.26, top + 0.6, -0.2, white, step=0.27, gap=6)
            for x in (a - 0.13, c):
                box(x, x + 0.13, -0.1, 0.0, oz, top + 0.12, m)
        awning(ox + 0.25, ox + 3.75, oz + 2.82, oz + 2.4, 1.0, cloth)
        box(ox, ox + W, -0.42, 0.0, oz + H - 0.32, oz + H - 0.12, metal)
        box(ox, ox + W, -0.28, 0.0, oz + H - 0.52, oz + H - 0.32, metal)
        for k in range(16):
            box(ox + 0.12 + k * 0.5, ox + 0.3 + k * 0.5, -0.38, -0.28, oz + H - 0.48, oz + H - 0.32, metal)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('canada_bay_and_gable', bay_and_gable, 'facade', 8.8, 6.7, 2),
    ('canada_plex', plex, 'facade', 8.8, 6.2, 2),
    ('canada_walk_up', walk_up, 'facade', 8.2, 5.9, 2),
    ('canada_slab', slab, 'facade', 8.0, 5.7, 2),
    ('canada_house', house, 'facade', 8.4, 5.6, 2),
    ('canada_sandstone', sandstone, 'facade', 8.0, 8.8, 2),
    ('canada_shops', shops, 'ground', 8.0, 4.4, 1),
    ('canada_shingle', shingle_roof, 'roof', 5.0, 5.0, 0),
]
