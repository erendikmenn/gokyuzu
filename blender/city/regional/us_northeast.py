"""The north-east of the United States (world map: src/maps/world/city-regions.js 'us_northeast'): New York, Boston,
Philadelphia, Baltimore, Washington.

Brownstone with heavy hoods over tall sashes, brick tenements behind iron fire escapes, buff apartment houses of the
1920s, post-war brick slabs and boarded frame houses with porches. The colour of each house comes from the tint.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_siding,
                        m_concrete)
from america import (awning, black_iron, cooler, fire_escape, frame_of, leaves, letters, lit_glass, paint_mat, rail,
                     shingle_roof, shutter_steel)
from italy import glass, pick, surround, window
from uk import sash


def brownstone():
    """1840-1900 row house: smooth brown sandstone, moulded hoods on brackets, sills on small feet."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (226, 220, 210), tint=1.0, block=(1.6, 0.58), rough=0.85, var=0.05, joint=0.005)
    trim = m_plain('trim', (218, 211, 200), rough=0.8, noise=0.08, tint=1.0)
    frame, leaf = m_plain('frame', (54, 44, 38), rough=0.5, noise=0.0), m_plain('leaf', (74, 100, 50), rough=0.95, noise=0.4)
    pipe = m_plain('pipe', (74, 60, 50), rough=0.5, noise=0.05)
    gl = glass(71)

    def b(ox, oz):
        rnd = random.Random(71)
        holes = [(ox + 0.72 + i * 2.35, ox + 1.82 + i * 2.35, oz + f * fh + 0.72, oz + f * fh + 2.86 - f * 0.14) for f in range(2) for i in range(4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            f, c = i // 4, (x0 + x1) / 2
            reveal(x0, x1, z0, z1, 0.24, trim)
            sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.24, panes=(2, 1))
            surround(x0, x1, z0, z1, trim, w=0.14, out=0.1, sill=False)
            box(x0 - 0.22, x1 + 0.22, -0.26, 0.0, z0 - 0.14, z0, trim)
            for x in (x0 - 0.12, x1 - 0.04):
                box(x, x + 0.16, -0.18, 0.0, z0 - 0.32, z0 - 0.14, trim)
            top = z1 + 0.14
            for x in (x0 - 0.2, x1 + 0.04):
                box(x, x + 0.16, -0.25, 0.0, top - 0.2, top + 0.1, trim)
            box(x0 - 0.3, x1 + 0.3, -0.36, 0.0, top + 0.1, top + 0.24, trim)
            if f == 0:
                prism([(x0 - 0.28, top + 0.24), (x1 + 0.28, top + 0.24), (c + 0.12, top + 0.5), (c - 0.12, top + 0.5)], -0.31, 0.0, trim)
            if i in (2, 5):
                box(x0 + 0.05, x1 - 0.05, -0.24, -0.02, z0, z0 + 0.26, leaf)
        box(ox, ox + W, -0.07, 0.0, oz - 0.06, oz + 0.12, trim)
        box(ox + 4.72, ox + 4.81, -0.14, -0.03, oz, oz + H, pipe)
    periodic(b)


def tenement():
    """1880-1915, five or six floors of walk-up: pressed brick, stone lintels with a keystone, an iron fire escape."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (196, 146, 118), mortar=(0.54, 0.47, 0.41), tint=0.95, brick=(0.21, 0.07), var=0.22)
    stone, frame = m_plain('stone', (216, 206, 188), rough=0.8, noise=0.1, tint=0.15), paint_mat('frame', (226, 224, 216))
    unit, grille, iron = m_plain('unit', (206, 204, 196), noise=0.06), m_plain('grille', (120, 120, 118), noise=0.0), black_iron()
    gl = glass(72)

    def b(ox, oz):
        rnd = random.Random(72)
        holes = [(ox + x, ox + x + 0.95, oz + f * fh + 0.78, oz + f * fh + 2.5) for f in range(2) for x in (0.75, 2.75, 5.05, 7.05)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            reveal(x0, x1, z0, z1, 0.18, brick)
            sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.18, panes=(1, 1))
            box(x0 - 0.16, x1 + 0.16, -0.06, 0.0, z1, z1 + 0.27, stone)
            box(c - 0.1, c + 0.1, -0.12, 0.0, z1 - 0.03, z1 + 0.36, stone)
            box(x0 - 0.12, x1 + 0.12, -0.11, 0.0, z0 - 0.13, z0, stone)
            if i in (2, 7):
                cooler(x0 + 0.16, z0, unit, grille)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.035, 0.0, z + 0.36, z + 0.46, stone)
        fire_escape(ox + 0.42, ox + 4.05, oz + 0.62, fh, iron)
        for x in (ox + 4.4, ox + 8.72):     # piers of darker headers between the houses
            box(x, x + 0.14, -0.05, 0.0, oz, oz + H, brick)
    periodic(b)


def apartments():
    """The apartment house of the 1920s: buff brick, limestone sills, pairs and threes of sashes, soldier courses."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (222, 204, 172), mortar=(0.6, 0.56, 0.5), tint=0.95, brick=(0.21, 0.07), var=0.2)
    stone, frame = m_plain('stone', (222, 214, 198), rough=0.8, noise=0.07, tint=0.3), m_plain('frame', (66, 74, 70), noise=0.0)
    unit, grille = m_plain('unit', (210, 208, 200), noise=0.06), m_plain('grille', (120, 120, 118), noise=0.0)
    gl = glass(73)

    def b(ox, oz):
        rnd = random.Random(73)
        sizes = ((0.55, 1.0), (1.72, 1.0), (4.95, 0.86), (5.95, 0.86), (6.95, 0.86))
        holes = [(ox + x, ox + x + w, oz + f * fh + 0.8, oz + f * fh + 2.45) for f in range(2) for x, w in sizes]
        small = [(ox + 3.3, ox + 3.85, oz + f * fh + 1.25, oz + f * fh + 2.45) for f in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes + small, brick)
        for i, (x0, x1, z0, z1) in enumerate(holes + small):
            reveal(x0, x1, z0, z1, 0.16, brick)
            sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.16, panes=(3, 1) if i < 10 else (1, 1))
            if i in (1, 5, 8):
                cooler(x0 + 0.14, z0, unit, grille)
        for f in range(2):
            z = oz + f * fh
            for a, c in ((0.42, 2.85), (3.2, 3.95), (4.82, 7.94)):
                box(ox + a, ox + c, -0.1, 0.0, z + (0.68 if c != 3.95 else 1.13), z + (0.8 if c != 3.95 else 1.25), stone)
                box(ox + a, ox + c, -0.03, 0.0, z + 2.45, z + 2.68, stone if f == 0 else brick)
            box(ox + 4.94, ox + 7.82, -0.025, 0.0, z + 0.22, z + 0.52, stone)
            box(ox, ox + W, -0.045, 0.0, z - 0.05, z + 0.05, brick)
    periodic(b)


def housing():
    """1945-75: plain brick slabs, public and private. Wide aluminium windows, sleeves under them, a small balcony."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (204, 156, 128), mortar=(0.56, 0.5, 0.45), tint=0.95, brick=(0.21, 0.07), var=0.16)
    slab, frame = m_concrete('slab', (206, 202, 194), tint=0.1, joints=None), m_plain('frame', (186, 190, 192), rough=0.4, metal=0.3, noise=0.0)
    vent, iron = m_plain('vent', (150, 152, 152), noise=0.05), m_plain('rail', (78, 84, 88), rough=0.5, metal=0.3, noise=0.0)
    gl = glass(74)

    def b(ox, oz):
        rnd = random.Random(74)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.6, ox + 2.35, z + 0.95, z + 2.35), (ox + 2.8, ox + 3.6, z + 0.95, z + 2.35), (ox + 4.85, ox + 6.65, z + 0.1, z + 2.3), (ox + 7.0, ox + 7.75, z + 0.95, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, brick)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.12, brick)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.12, mullions=(2 if x1 - x0 > 1 else 1, 1 if i == 2 else 2), fw=0.05)
                if i != 2:
                    box(x0 - 0.06, x1 + 0.06, -0.07, 0.0, z0 - 0.09, z0, slab)
                if i == 0:
                    box(x0 + 0.5, x0 + 1.16, -0.06, 0.0, z0 - 0.62, z0 - 0.2, vent)
            box(ox + 4.6, ox + 6.9, -1.25, 0.0, z - 0.08, z + 0.09, slab)
            rail(ox + 4.62, ox + 6.88, z + 0.09, -1.23, iron, h=1.0)
            box(ox, ox + W, -0.03, 0.0, z - 0.11, z + 0.07, slab)
    periodic(b)


def frame_house():
    """The three-decker and the row of frame houses: lapped boards, white trim, a railed porch on every floor."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_siding('wall', (238, 236, 230), board=0.115, tint=1.0, rough=0.7, shadow=0.3)
    trim, frame = paint_mat('trim', (238, 237, 231)), paint_mat('frame', (240, 240, 236))
    dark, door, shade = m_plain('leaf', (44, 58, 62), noise=0.05), m_plain('door', (112, 46, 40), rough=0.5), m_plain('shade', (150, 148, 142), noise=0.08)
    gl = glass(75)

    def b(ox, oz):
        rnd = random.Random(75)
        for f in range(2):
            z = oz + f * fh
            low = [(ox + 0.55, ox + 1.4, z + 0.12, z + 2.12), (ox + 1.95, ox + 3.4, z + 0.8, z + 2.15), (ox + 4.98, ox + 5.88, z + 0.8, z + 2.2), (ox + 6.92, ox + 7.82, z + 0.8, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, low, wall)
            for i, (x0, x1, z0, z1) in enumerate(low):
                reveal(x0, x1, z0, z1, 0.08, trim)
                if i == 0:
                    quad((x0, 0.08, z0), (x1, 0.08, z0), (x1, 0.08, z1), (x0, 0.08, z1), door)
                    box(x0 + 0.14, x1 - 0.14, 0.04, 0.075, z0 + 1.0, z1 - 0.16, gl[1])
                elif i == 1:
                    for a in (x0, (x0 + x1) / 2 + 0.03):
                        sash(a, a + (x1 - x0) / 2 - 0.03, z0, z1, pick(gl, rnd), frame, depth=0.08, panes=(1, 1))
                    box((x0 + x1) / 2 - 0.03, (x0 + x1) / 2 + 0.03, -0.01, 0.07, z0, z1, trim)
                else:
                    sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.08, panes=(1, 1))
                    leaves(x0, x1, z0, z1, dark, w=0.36, gap=0.14)
                frame_of(x0, x1, z0, z1, trim)
            # The porch: a deck on square posts.
            a, c = ox + 0.12, ox + 4.02
            box(a, c, -1.5, 0.0, z - 0.16, z + 0.05, trim)
            box(a + 0.05, c - 0.05, -1.45, 0.0, z - 0.2, z - 0.16, shade)
            for x in (a + 0.02, (a + c) / 2 - 0.08, c - 0.18):
                box(x, x + 0.16, -1.46, -1.3, z + 0.05, z + fh - 0.16, trim)
            for p, q in ((a + 0.18, (a + c) / 2 - 0.08), ((a + c) / 2 + 0.08, c - 0.18)):
                rail(p, q, z + 0.05, -1.4, trim, h=0.88, step=0.16, thick=0.045)
        box(ox + 4.12, ox + 4.27, -0.06, 0.0, oz, oz + H, trim)
    periodic(b)


def limestone():
    """Courthouses, museums, banks and stations, 1890-1940: smooth limestone, fluted pilasters, bronze between them."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (228, 222, 208), tint=0.7, block=(1.33, 0.56), rough=0.8, var=0.05, joint=0.007)
    stone, bronze = m_plain('stone', (230, 224, 210), rough=0.8, noise=0.05, tint=0.6), m_plain('bronze', (82, 84, 70), rough=0.5, metal=0.4, noise=0.1)
    gl = glass(76)

    def b(ox, oz):
        rnd = random.Random(76)
        holes = [(ox + 1.05 + i * 4, ox + 2.95 + i * 4, oz + 0.55, oz + H - 0.95) for i in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for x0, x1, z0, z1 in holes:
            reveal(x0, x1, z0, z1, 0.5, wall)
            surround(x0, x1, z0, z1, stone, w=0.16, out=0.08, sill=False)
            mid = oz + fh
            window(x0, x1, z0, mid - 0.45, pick(gl, rnd), bronze, depth=0.5, mullions=(3, 3), fw=0.07)
            window(x0, x1, mid + 0.45, z1, pick(gl, rnd), bronze, depth=0.5, mullions=(3, 3), fw=0.07)
            box(x0, x1, 0.3, 0.46, mid - 0.45, mid + 0.45, bronze)
            for k in range(3):
                x = x0 + 0.1 + k * 0.6
                box(x, x + 0.48, 0.26, 0.3, mid - 0.3, mid + 0.3, bronze)
        for x in (ox, ox + W / 2):
            box(x - 0.62, x + 0.62, -0.2, 0.0, oz + 0.3, oz + H - 0.55, stone)
            for k in range(5):
                a = x - 0.5 + k * 0.22
                box(a, a + 0.12, -0.27, -0.2, oz + 0.62, oz + H - 0.95, stone)
            box(x - 0.72, x + 0.72, -0.34, 0.0, oz + H - 0.86, oz + H - 0.6, stone)
            box(x - 0.7, x + 0.7, -0.32, 0.0, oz + 0.3, oz + 0.56, stone)
        box(ox, ox + W, -0.5, 0.0, oz - 0.12, oz + 0.1, stone)
        box(ox, ox + W, -0.3, 0.0, oz - 0.45, oz - 0.12, stone)
        for k in range(20):
            box(ox + k * 0.4 + 0.08, ox + k * 0.4 + 0.28, -0.42, -0.3, oz - 0.27, oz - 0.12, stone)
    periodic(b)


def shops():
    """The avenue: a deli and a laundry under loud signs, one steel shutter down, iron columns, the door upstairs."""
    W, H = Cell.W, Cell.H
    wall = m_brick('wall', (150, 88, 68), mortar=(0.5, 0.42, 0.36), tint=0.0, brick=(0.21, 0.07), var=0.22)
    iron, steel, door = m_plain('front', (44, 48, 48), rough=0.45, noise=0.05), shutter_steel(), m_plain('door', (92, 40, 34), rough=0.45)
    stone = m_plain('stone', (206, 196, 178), rough=0.8, noise=0.08)
    signs = [m_plain(f'sign{i}', c, rough=0.5, noise=0.03) for i, c in enumerate([(176, 38, 34), (30, 84, 62), (222, 190, 60)])]
    white, black = m_plain('white', (240, 238, 230), noise=0.0), m_plain('black', (30, 30, 32), noise=0.0)
    lit = lit_glass(77, [(0.3, 0.26, 0.17), (0.2, 0.22, 0.22), (0.26, 0.19, 0.1)])

    def b(ox, oz):
        top = oz + 3.35
        bays = [(ox + 0.3, ox + 3.7, 0), (ox + 5.35, ox + 7.75, 1)]
        gate = (ox + 4.25, ox + 5.05, oz + 0.02, oz + 2.75)
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, top) for a, c, _ in bays] + [gate], wall)
        x0, x1, z0, z1 = gate
        reveal(x0, x1, z0, z1, 0.3, stone)
        quad((x0, 0.3, z0), (x1, 0.3, z0), (x1, 0.3, z1), (x0, 0.3, z1), door)
        box(x0 + 0.12, x1 - 0.12, 0.26, 0.295, z0 + 1.0, z1 - 0.7, lit[2])
        box(x0 - 0.1, x1 + 0.1, -0.12, 0.0, z1, z1 + 0.24, stone)
        for a, c, i in bays:
            reveal(a, c, oz + 0.02, top, 0.35, iron)
            if i == 0:
                window(a, c, oz + 0.5, oz + 2.6, lit[0], iron, depth=0.35, mullions=(3, 1), transom=0.8, fw=0.06)
                box(a, c, 0.2, 0.33, oz + 0.02, oz + 0.5, iron)
                for k in range(9):      # posters and fruit in front of the deli
                    x = a + 0.15 + k * 0.36
                    box(x, x + 0.26, 0.27, 0.29, oz + 1.95, oz + 2.3, (signs[2], white, signs[0])[k % 3])
                awning(a - 0.1, c + 0.1, oz + 2.95, oz + 2.55, 0.95, signs[1])
            else:
                window(a, c - 1.15, oz + 0.02, oz + 2.6, lit[1], iron, depth=0.35, mullions=(1, 1), transom=0.8, fw=0.06)
                quad((c - 1.1, 0.12, oz), (c, 0.12, oz), (c, 0.12, oz + 2.6), (c - 1.1, 0.12, oz + 2.6), steel)
            m = signs[2] if i == 0 else signs[0]
            box(a - 0.08, c + 0.08, -0.2, 0.0, oz + 2.95 if i == 0 else oz + 2.6, top + 0.2, m)
            letters(a + 0.3, c - 0.3, oz + 3.06 if i == 0 else oz + 2.84, oz + 3.4 if i == 0 else oz + 3.3, -0.2, black if i == 0 else white, step=0.34)
            for x in (a - 0.14, c + 0.0):
                box(x, x + 0.14, -0.1, 0.0, oz, oz + 2.58, iron)
        box(ox, ox + W, -0.32, 0.0, oz + H - 0.42, oz + H - 0.24, stone)
        box(ox, ox + W, -0.2, 0.0, oz + H - 0.58, oz + H - 0.42, stone)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('us_northeast_brownstone', brownstone, 'facade', 9.4, 7.0, 2),
    ('us_northeast_tenement', tenement, 'facade', 8.9, 6.2, 2),
    ('us_northeast_apartments', apartments, 'facade', 8.4, 6.2, 2),
    ('us_northeast_housing', housing, 'facade', 8.4, 5.8, 2),
    ('us_northeast_frame', frame_house, 'facade', 8.4, 5.6, 2),
    ('us_northeast_limestone', limestone, 'facade', 8.0, 9.0, 2),
    ('us_northeast_shops', shops, 'ground', 8.0, 4.5, 1),
    ('us_northeast_shingle', shingle_roof, 'roof', 5.0, 5.0, 0),
]
