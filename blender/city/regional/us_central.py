"""The middle and the north-west of the United States (world map: src/maps/world/city-regions.js 'us_central').

Chicago's greystones and brick flats with bays, the wide windows of the Loop in glazed terracotta, glass between
exposed frames, boarded houses, and the shop fronts of every main street. The wall colours come from the tint.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_siding,
                        m_corrugated, m_concrete)
from america import (awning, bay, cooler, frame_of, leaves, letters, lit_glass, paint_mat, rail, shingle_roof)
from italy import arch, glass, pick, ring, surround, window
from uk import sash


def greystone():
    """1885-1920 flats of Bedford limestone: rock-faced courses, a canted bay in every house, carved lintels."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (224, 220, 210), tint=1.0, block=(0.62, 0.34), rough=0.9, var=0.14, joint=0.013)
    trim, frame = m_plain('trim', (226, 222, 212), rough=0.8, noise=0.07, tint=0.9), m_plain('frame', (62, 56, 50), rough=0.5, noise=0.0)
    gl = glass(101)

    def b(ox, oz):
        rnd = random.Random(101)
        for h in range(2):
            a = ox + h * W / 2
            for f in range(2):
                z = oz + f * fh
                x0, x1, z0, z1 = a + 3.35, a + 4.25, z + 0.8, z + 2.6
                wall_with_holes(a, a + W / 2, z, z + fh, [(x0, x1, z0, z1)], wall)
                reveal(x0, x1, z0, z1, 0.2, trim)
                sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.2, panes=(1, 1))
                box(x0 - 0.2, x1 + 0.2, -0.09, 0.0, z1, z1 + 0.32, trim)
                box(x0 - 0.14, x1 + 0.14, -0.13, 0.0, z0 - 0.15, z0, trim)
                if f == 0:
                    prism([(x0 - 0.05, z1 + 0.32), (x1 + 0.05, z1 + 0.32), ((x0 + x1) / 2, z1 + 0.55)], -0.12, 0.0, trim)
                bay(a + 0.35, a + 2.95, z, fh, 0.6, 0.8, 2.6, wall, trim, frame, gl, rnd, slant=0.62)
                box(a + 2.97, a + W / 2 + 0.33, -0.05, 0.0, z + 0.06, z + 0.2, trim)
    periodic(b)


def brick_flats():
    """The courtyard building and the two-flat, 1905-30: dark face brick, a sun parlour of five sashes, stone caps."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (196, 138, 108), mortar=(0.5, 0.44, 0.38), tint=0.95, brick=(0.21, 0.07), var=0.26)
    stone, frame = m_plain('stone', (222, 214, 196), rough=0.8, noise=0.08, tint=0.2), paint_mat('frame', (222, 218, 206))
    unit, grille = m_plain('unit', (206, 204, 196), noise=0.06), m_plain('grille', (120, 120, 118), noise=0.0)
    gl = glass(102)

    def b(ox, oz):
        rnd = random.Random(102)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.42 + k * 0.76, ox + 1.1 + k * 0.76, z + 0.72, z + 2.45) for k in range(4)]
            wins += [(ox + 4.85, ox + 5.7, z + 0.85, z + 2.45), (ox + 6.75, ox + 7.6, z + 0.85, z + 2.45)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, brick)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.18, brick if i > 3 else frame)
                sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.18, panes=(3, 1) if i < 4 else (1, 1))
                if i > 3:
                    box(x0 - 0.1, x1 + 0.1, -0.1, 0.0, z0 - 0.12, z0, stone)
                    box(x0 - 0.12, x1 + 0.12, -0.04, 0.0, z1, z1 + 0.22, stone)
                if i == 5 - f:
                    cooler(x0 + 0.1, z0, unit, grille)
            box(ox + 0.3, ox + 3.5, -0.13, 0.0, z + 0.58, z + 0.72, stone)
            box(ox + 0.3, ox + 3.5, -0.06, 0.0, z + 2.45, z + 2.66, stone)
            for k in range(3):
                q = ox + 0.85 + k * 1.05
                prism([(q - 0.17, z + 0.3), (q, z + 0.13), (q + 0.17, z + 0.3), (q, z + 0.47)], -0.05, 0.0, stone)
        for x in (ox + 0.02, ox + 3.62):
            box(x, x + 0.22, -0.16, 0.0, oz, oz + H, brick)
        box(ox + 3.95, ox + 8.3, -0.04, 0.0, oz + fh - 0.12, oz + fh + 0.02, stone)
    periodic(b)


def loop():
    """The first steel frames, 1885-1925: cream glazed terracotta, a broad fixed pane between two narrow sashes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (234, 228, 212), tint=0.95, block=(0.8, 0.36), rough=0.45, var=0.05, joint=0.007)
    trim, frame = m_plain('trim', (236, 230, 216), rough=0.45, noise=0.05, tint=0.8), m_plain('frame', (56, 62, 58), noise=0.0)
    gl = glass(103)

    def b(ox, oz):
        rnd = random.Random(103)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.42 + i * W / 2, ox + 3.58 + i * W / 2, z + 0.8, z + 3.0) for i in range(2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for x0, x1, z0, z1 in holes:
                reveal(x0, x1, z0, z1, 0.26, trim)
                sash(x0, x0 + 0.68, z0, z1, pick(gl, rnd), frame, depth=0.26, panes=(1, 1))
                window(x0 + 0.76, x1 - 0.76, z0, z1, pick(gl, rnd), frame, depth=0.26, fw=0.06)
                sash(x1 - 0.68, x1, z0, z1, pick(gl, rnd), frame, depth=0.26, panes=(1, 1))
                for a in (x0 + 0.68, x1 - 0.76):
                    box(a, a + 0.08, 0.04, 0.26, z0, z1, trim)
                surround(x0, x1, z0, z1, trim, w=0.1, out=0.05, sill=True)
                box(x0 + 0.1, x1 - 0.1, -0.03, 0.0, z0 - 0.58, z0 - 0.22, trim)
                for k in range(6):
                    q = x0 + 0.38 + k * 0.48
                    box(q - 0.09, q + 0.09, -0.06, -0.03, z0 - 0.49, z0 - 0.31, trim)
        for x in (ox, ox + W / 2):
            for k in (-1, 0, 1):
                box(x + k * 0.17 - 0.06, x + k * 0.17 + 0.06, -0.12 - 0.05 * (k == 0), 0.0, oz, oz + H, trim)
    periodic(b)


def international():
    """After 1948: a frame of steel and concrete left bare, glass from slab to slab, a solar shade, a few balconies."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    conc, dark = m_concrete('wall', (222, 218, 208), tint=0.95, joints=None, stains=0.12), m_plain('steel', (56, 58, 60), rough=0.45, metal=0.3, noise=0.03)
    brick = m_brick('brick', (196, 170, 140), mortar=(0.56, 0.52, 0.46), tint=0.6, brick=(0.21, 0.07), var=0.18)
    gl = glass(104, tint_color=(0.05, 0.065, 0.07))

    def b(ox, oz):
        rnd = random.Random(104)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.35, ox + 3.65, z + 0.2, z + fh - 0.2), (ox + 4.35, ox + 6.35, z + 0.2, z + fh - 0.2)]
            wall_with_holes(ox, ox + W, z, z + fh, wins + [(ox + 6.35, ox + 7.65, z + 0.2, z + fh - 0.2)], conc)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.25, conc)
                window(x0, x1, z0 + 0.62, z1, pick(gl, rnd), dark, depth=0.25, mullions=(3 if i == 0 else 2, 1), fw=0.06)
                window(x0, x1, z0, z0 + 0.62, pick(gl, rnd), dark, depth=0.25, mullions=(3 if i == 0 else 2, 1), fw=0.05)
            quad((ox + 6.35, 0.1, z + 0.2), (ox + 7.65, 0.1, z + 0.2), (ox + 7.65, 0.1, z + fh - 0.2), (ox + 6.35, 0.1, z + fh - 0.2), brick)
            box(ox + 6.33, ox + 6.4, 0.0, 0.25, z + 0.2, z + fh - 0.2, dark)
            if f:
                box(ox + 4.3, ox + 7.7, -1.2, 0.0, z - 0.09, z + 0.13, conc)
                rail(ox + 4.32, ox + 7.68, z + 0.13, -1.17, dark, h=0.98, step=0.15, thick=0.025)
        for x in (ox, ox + W / 2):
            box(x - 0.2, x + 0.2, -0.12, 0.0, oz, oz + H, conc)
    periodic(b)


def frame_house():
    """The boarded house of the Midwest, the plains and the Pacific north-west: clapboard over a brick base, sashes
    with shutters, a porch on turned posts."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_siding('wall', (236, 234, 226), board=0.15, tint=1.0, rough=0.75, shadow=0.34)
    brick = m_brick('base', (164, 104, 82), mortar=(0.56, 0.5, 0.44), tint=0.1, brick=(0.21, 0.07), var=0.26)
    trim, dark = paint_mat('trim', (240, 239, 233)), m_siding('leaf', (52, 66, 60), board=0.09, tint=0.0, shadow=0.45)
    door, roof = m_plain('door', (44, 72, 98), rough=0.5), m_plain('shade', (92, 90, 86), noise=0.15)
    gl = glass(105)

    def b(ox, oz):
        rnd = random.Random(105)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.95, ox + 1.95, z + 0.85, z + 2.2), (ox + 2.75, ox + 3.6, z + (0.05 if f == 0 else 0.85), z + 2.12), (ox + 5.35, ox + 7.35, z + 0.8, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, wall)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.09, trim)
                frame_of(x0, x1, z0, z1, trim)
                if i == 1 and f == 0:
                    quad((x0, 0.09, z0), (x1, 0.09, z0), (x1, 0.09, z1), (x0, 0.09, z1), door)
                    box(x0 + 0.13, x1 - 0.13, 0.05, 0.085, z0 + 1.15, z1 - 0.15, gl[4])
                elif i == 2:
                    for k in range(3):
                        sash(x0 + k * 0.68, x0 + k * 0.68 + 0.64, z0, z1, pick(gl, rnd), trim, depth=0.09, panes=(2, 1))
                else:
                    sash(x0, x1, z0, z1, pick(gl, rnd), trim, depth=0.09, panes=(2, 2))
                if i == 2 or i == 0 and f == 1:
                    leaves(x0, x1, z0, z1, dark, w=0.42, gap=0.15)
        box(ox + 4.35, ox + 8.25, -0.075, 0.0, oz, oz + 0.6, brick)
        a, c = ox + 0.25, ox + 4.0
        quad((a - 0.05, -1.6, oz + 2.42), (c + 0.05, -1.6, oz + 2.42), (c + 0.05, 0.0, oz + 2.95), (a - 0.05, 0.0, oz + 2.95), roof)
        box(a, c, -1.58, -1.44, oz + 2.24, oz + 2.42, trim)
        box(a, c, -1.6, 0.0, oz - 0.14, oz + 0.05, trim)
        for x in (a + 0.02, a + 2.2, c - 0.17):
            box(x, x + 0.15, -1.56, -1.41, oz + 0.05, oz + 2.24, trim)
        rail(a + 0.17, a + 2.2, oz + 0.05, -1.5, trim, h=0.82, step=0.16, thick=0.045)
    periodic(b)


def courthouse():
    """Union stations, courthouses, banks: pale limestone, round-headed windows between engaged columns."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (226, 222, 210), tint=0.7, block=(1.0, 0.5), rough=0.82, var=0.07, joint=0.012)
    stone, bronze = m_plain('stone', (230, 226, 214), rough=0.8, noise=0.05, tint=0.6), m_plain('bronze', (66, 72, 62), rough=0.5, metal=0.4, noise=0.08)
    gl = glass(106)

    def b(ox, oz):
        rnd = random.Random(106)
        holes = [(ox + 1.1 + i * 4, ox + 2.9 + i * 4, oz + 1.0, oz + 6.6) for i in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for x0, x1, z0, z1 in holes:
            reveal(x0, x1, z0, z1, 0.45, wall)
            window(x0, x1, z0, oz + 3.2, pick(gl, rnd), bronze, depth=0.45, mullions=(3, 2), fw=0.07)
            box(x0, x1, 0.25, 0.42, oz + 3.2, oz + 3.75, bronze)
            window(x0, x1, oz + 3.75, z1, pick(gl, rnd), bronze, depth=0.45, mullions=(3, 3), fw=0.07)
            arch(x0, x1, z1 - 0.9, wall, 0.45)
            ring(x0, x1, z1 - 0.9, stone, w=0.24, out=0.1)
            c = (x0 + x1) / 2
            box(c - 0.15, c + 0.15, -0.2, 0.0, z1 - 0.05, z1 + 0.42, stone)
            box(x0 - 0.25, x1 + 0.25, -0.2, 0.0, z0 - 0.2, z0, stone)
        for x in (ox, ox + W / 2):
            for k, (w, out) in enumerate(((0.42, 0.14), (0.34, 0.27), (0.2, 0.34))):
                box(x - w, x + w, -out, 0.0, oz + 0.75, oz + H - 1.6, stone)
            box(x - 0.52, x + 0.52, -0.42, 0.0, oz + H - 1.6, oz + H - 1.25, stone)
            box(x - 0.54, x + 0.54, -0.43, 0.0, oz + 0.4, oz + 0.75, stone)
        box(ox, ox + W, -0.38, 0.0, oz + H - 1.25, oz + H - 0.95, stone)
        box(ox, ox + W, -0.55, 0.0, oz + H - 0.35, oz + H - 0.12, stone)
        for k in range(16):
            box(ox + 0.1 + k * 0.5, ox + 0.34 + k * 0.5, -0.45, 0.0, oz + H - 0.55, oz + H - 0.35, stone)
    periodic(b)


def shops():
    """Main Street: cast iron and brick, prism glass over the display, striped canvas, a tavern with small windows."""
    W, H = Cell.W, Cell.H
    wall = m_brick('wall', (158, 98, 76), mortar=(0.52, 0.45, 0.38), tint=0.0, brick=(0.21, 0.07), var=0.24)
    paint = [m_plain(f'front{i}', c, rough=0.45, noise=0.05) for i, c in enumerate([(38, 62, 52), (92, 34, 32), (54, 58, 66)])]
    stone, gilt = m_plain('stone', (214, 204, 184), rough=0.8, noise=0.08), m_plain('gilt', (222, 194, 118), rough=0.4, noise=0.0)
    prismglass = m_plain('prism', (150, 168, 164), rough=0.2, noise=0.2)
    cloth = m_corrugated('awning', (170, 48, 42), period=0.5, tint=0.0, rough=0.95, metal=0.0)
    white = m_plain('white', (238, 236, 226), noise=0.0)
    lit = lit_glass(107, [(0.26, 0.21, 0.13), (0.24, 0.14, 0.07), (0.2, 0.2, 0.18)])

    def b(ox, oz):
        top = oz + 3.3
        bays = [(ox + 0.3, ox + 3.7, 0), (ox + 4.35, ox + 6.3, 1), (ox + 6.75, ox + 7.7, 2)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, top) for a, c, _ in bays], wall)
        for a, c, i in bays:
            m = paint[i]
            reveal(a, c, oz + 0.02, top, 0.32, m)
            sill = 0.55 if i != 1 else 1.2
            window(a, c, oz + sill, oz + 2.55, lit[i], m, depth=0.32, mullions=((3, 2, 1)[i], 1), fw=0.06)
            box(a, c, 0.14, 0.3, oz + 0.02, oz + sill, m)
            quad((a, 0.2, oz + 2.55), (c, 0.2, oz + 2.55), (c, 0.2, top), (a, 0.2, top), prismglass)
            n = round((c - a) / 0.32)
            for k in range(n + 1):
                box(a + k * (c - a) / n - 0.015, a + k * (c - a) / n + 0.015, 0.17, 0.2, oz + 2.55, top, m)
            for x in (a - 0.12, c):
                box(x, x + 0.12, -0.12, 0.0, oz, top, m)
        awning(ox + 0.2, ox + 3.8, oz + 2.75, oz + 2.2, 1.15, cloth)
        box(ox + 0.18, ox + 3.82, -0.24, 0.0, top + 0.05, top + 0.55, paint[0])
        letters(ox + 0.5, ox + 3.5, top + 0.16, top + 0.44, -0.24, gilt, step=0.26, gap=6)
        box(ox + 4.23, ox + 6.42, -0.22, 0.0, top + 0.05, top + 0.55, paint[1])
        letters(ox + 4.4, ox + 6.25, top + 0.16, top + 0.44, -0.22, white, step=0.24, gap=7)
        box(ox + 5.0, ox + 5.65, 0.26, 0.29, oz + 1.55, oz + 1.95, cloth)
        box(ox, ox + W, -0.3, 0.0, oz + H - 0.3, oz + H - 0.1, stone)
        box(ox, ox + W, -0.18, 0.0, oz + H - 0.42, oz + H - 0.3, stone)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('us_central_greystone', greystone, 'facade', 9.4, 6.8, 2),
    ('us_central_brick', brick_flats, 'facade', 8.4, 6.2, 2),
    ('us_central_loop', loop, 'facade', 8.0, 7.4, 2),
    ('us_central_international', international, 'facade', 8.0, 6.0, 2),
    ('us_central_frame', frame_house, 'facade', 8.6, 5.7, 2),
    ('us_central_courthouse', courthouse, 'facade', 8.0, 9.0, 2),
    ('us_central_shops', shops, 'ground', 8.0, 4.5, 1),
    ('us_central_shingle', shingle_roof, 'roof', 5.0, 5.0, 0),
]
