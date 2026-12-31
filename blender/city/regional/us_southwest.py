"""California south of the Bay, Nevada, Arizona, Hawaii (world map: src/maps/world/city-regions.js 'us_southwest').

Spanish Colonial stucco with deep arches, the flats of the 1920s, Downtown's brick and terracotta lofts, dingbats with
a lamp and a stripe, low ranch houses, poured concrete of the 1930s. The wall colours come from the tint.
"""
import math
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_siding, m_stucco,
                        m_concrete)
from america import (awning, barrel_roof, black_iron, cooler, fire_escape, leaves, letters, lit_glass, paint_mat, rail)
from italy import arch, glass, pick, window
from uk import sash
import photo


def spanish():
    """1915-40: thick white stucco, round-headed windows with iron grilles, a timber balcony, painted tiles."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (240, 234, 222), dirt=0.16)
    wood, iron = m_plain('wood', (84, 56, 38), rough=0.7, noise=0.12), black_iron()
    tile = [m_plain('tile0', (40, 88, 124), rough=0.3), m_plain('tile1', (206, 128, 60), rough=0.3)]
    frame = m_plain('frame', (62, 74, 66), noise=0.0)
    gl = glass(91)

    def b(ox, oz):
        rnd = random.Random(91)
        for f in range(2):
            z = oz + f * fh
            big = (ox + 0.8, ox + 2.5, z + 0.75, z + 2.55)
            others = [(ox + 4.65, ox + 5.45, z + 0.9, z + 2.3), (ox + 6.3, ox + 7.35, z + (0.12 if f else 0.9), z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, [big, *others], wall)
            x0, x1, z0, z1 = big
            reveal(x0, x1, z0, z1, 0.36, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.36, mullions=(3, 3), fw=0.05)
            arch(x0, x1, z1 - 0.85, wall, 0.36)
            for k in range(8):
                x = x0 + (k + 0.5) * (x1 - x0) / 8
                top = z1 - 0.85 + math.sqrt(max(0.0, 0.85 ** 2 - (x - (x0 + x1) / 2) ** 2))
                box(x - 0.013, x + 0.013, -0.1, -0.075, z0 - 0.04, top, iron)
            for h in (0.05, 0.85):
                box(x0 - 0.04, x1 + 0.04, -0.112, -0.063, z0 + h, z0 + h + 0.035, iron)
            for k in range(8):
                box(x0 - 0.02 + k * 0.218, x0 + 0.19 + k * 0.218, -0.03, 0.0, z0 - 0.26, z0 - 0.06, tile[k % 2])
            for i, (x0, x1, z0, z1) in enumerate(others):
                reveal(x0, x1, z0, z1, 0.3, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.3, mullions=(2, 3), fw=0.05)
                box(x0 - 0.08, x1 + 0.08, -0.05, 0.02, z1, z1 + 0.16, wood)
        # A timber balcony on the upper floor.
        a, c, z = ox + 5.85, ox + 7.8, oz + fh
        box(a, c, -0.95, 0.0, z - 0.05, z + 0.08, wood)
        for x in (a + 0.12, (a + c) / 2 - 0.07, c - 0.26):
            box(x, x + 0.14, -0.9, 0.0, z - 0.22, z - 0.05, wood)
        rail(a, c, z + 0.08, -0.92, wood, h=0.95, step=0.17, thick=0.06)
    periodic(b)


def flats():
    """Hollywood and Koreatown in the 1920s: painted stucco over a frame, sashes in pairs, thin mouldings, a fire
    escape on the front."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (238, 232, 220), dirt=0.16)
    trim, frame, iron = paint_mat('trim', (238, 234, 224), tint=0.4), paint_mat('frame', (238, 238, 232)), black_iron()
    unit, grille = m_plain('unit', (206, 204, 196), noise=0.06), m_plain('grille', (120, 120, 118), noise=0.0)
    gl = glass(92)

    def b(ox, oz):
        rnd = random.Random(92)
        holes = [(ox + x, ox + x + w, oz + f * fh + 0.78, oz + f * fh + 2.35) for f in range(2) for x, w in ((0.6, 0.95), (2.45, 0.95), (4.8, 0.85), (5.75, 0.85), (7.15, 0.7))]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.12, trim)
            sash(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.12, panes=(2, 1))
            if i % 5 != 3:
                w = 1.9 if i % 5 == 2 else x1 - x0 + 0.1
                box(x0 - 0.1, x0 + w, -0.1, 0.0, z0 - 0.1, z0, trim)
                box(x0 - 0.1, x0 + w, -0.06, 0.0, z1 + 0.02, z1 + 0.16, trim)
            if i in (4, 7):
                cooler(x0 + 0.06, z0, unit, grille, w=0.56)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.09, 0.0, z - 0.1, z + 0.05, trim)
            box(ox, ox + W, -0.05, 0.0, z + 0.05, z + 0.14, trim)
        fire_escape(ox + 0.34, ox + 3.66, oz + 0.6, fh, iron, right=False)
    periodic(b)


def loft():
    """Broadway and Spring Street, 1900-30: tan brick piers, wide metal windows in threes, glazed terracotta."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (214, 182, 146), mortar=(0.58, 0.52, 0.45), tint=0.95, brick=(0.21, 0.07), var=0.2)
    terra, frame = m_plain('terra', (230, 220, 198), rough=0.5, noise=0.07, tint=0.3), m_plain('frame', (58, 66, 64), noise=0.0)
    gl = glass(93)

    def b(ox, oz):
        rnd = random.Random(93)
        holes = [(ox + 0.55 + i * W / 2, ox + 3.45 + i * W / 2, oz + f * fh + 0.85, oz + f * fh + 2.85) for f in range(2) for i in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for x0, x1, z0, z1 in holes:
            reveal(x0, x1, z0, z1, 0.3, terra)
            for a, c in ((x0, x0 + 0.72), (x0 + 0.8, x1 - 0.8), (x1 - 0.72, x1)):
                if c - a > 1:
                    window(a, c, z0, z1, pick(gl, rnd), frame, depth=0.3, transom=0.76, fw=0.06)
                else:
                    sash(a, c, z0, z1, pick(gl, rnd), frame, depth=0.3, panes=(1, 1))
            for a in (x0 + 0.72, x1 - 0.8):
                box(a, a + 0.08, 0.1, 0.3, z0, z1, frame)
            box(x0 - 0.08, x1 + 0.08, -0.1, 0.0, z0 - 0.12, z0, terra)
            box(x0, x1, -0.03, 0.0, z0 - 0.6, z0 - 0.22, terra)
            c = (x0 + x1) / 2
            for k in (-1, 0, 1):
                q = c + k * 0.85
                prism([(q - 0.2, z0 - 0.41), (q, z0 - 0.54), (q + 0.2, z0 - 0.41), (q, z0 - 0.28)], -0.07, -0.03, terra)
        for x in (ox, ox + W / 2):
            box(x - 0.3, x + 0.3, -0.12, 0.0, oz, oz + H, brick)
            for f in range(2):
                box(x - 0.34, x + 0.34, -0.17, 0.0, oz + f * fh + 2.98, oz + f * fh + 3.22, terra)
    periodic(b)


def dingbat():
    """1950s-70s walk-ups from Hollywood to Phoenix: a stucco box, aluminium sliders, one coloured panel, a star lamp."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stucco('wall', (238, 234, 224), tint=1.0, dirt=0.12)
    panel = [m_siding('panel0', (92, 142, 146), board=0.2, tint=0.0, shadow=0.35), m_siding('panel1', (170, 104, 66), board=0.2, tint=0.0, shadow=0.35)]
    alu, white, lamp = m_plain('alu', (190, 194, 196), rough=0.4, metal=0.4, noise=0.0), paint_mat('white', (240, 238, 230)), m_plain('lamp', (54, 56, 58), metal=0.3, noise=0.0)
    unit, grille = m_plain('unit', (206, 204, 196), noise=0.06), m_plain('grille', (120, 120, 118), noise=0.0)
    gl = glass(94)

    def b(ox, oz):
        rnd = random.Random(94)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.55, ox + 2.55, z + 0.95, z + 2.15), (ox + 3.0, ox + 3.65, z + 1.4, z + 2.15), (ox + 4.7, ox + 7.1, z + (0.1 if f else 0.95), z + 2.15)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, wall)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.09, white)
                window(x0, x1, z0, z1, pick(gl, rnd), alu, depth=0.09, mullions=((2, 1, 3)[i], 1), fw=0.04)
                box(x0 - 0.05, x1 + 0.05, -0.04, 0.0, z0 - 0.06, z0, white)
            x0, x1, z0, z1 = wins[0]
            box(x0, x1, -0.03, 0.0, z + 0.08, z0 - 0.06, panel[f])
            box(x0, x1, -0.045, 0.0, z1, z + fh - 0.1, panel[f])
            cooler(x0 + 0.7, z + 0.3, unit, grille, w=0.7)
        a, c, z = ox + 4.5, ox + 7.3, oz + fh
        box(a, c, -1.1, 0.0, z - 0.1, z + 0.06, white)
        rail(a, c, z + 0.06, -1.07, lamp, h=0.98, step=0.14, thick=0.025)
        # The starburst lamp.
        c, q = ox + 5.9, oz + 0.45
        for k in range(8):
            t = math.pi * k / 8
            dx, dz, r = math.cos(t), math.sin(t), 0.34 if k % 2 == 0 else 0.22
            prism([(c - dx * r - dz * 0.012, q - dz * r + dx * 0.012), (c - dx * r + dz * 0.012, q - dz * r - dx * 0.012),
                   (c + dx * r + dz * 0.012, q + dz * r - dx * 0.012), (c + dx * r - dz * 0.012, q + dz * r + dx * 0.012)], -0.06 - k * 0.002, -0.02, lamp)
        box(ox + 7.5, ox + 7.68, -0.5, 0.0, oz, oz + H, wall)
    periodic(b)


def ranch():
    """The house of the valleys, 1920-90: stucco over a brick base, a picture window with shutters, a small porch."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stucco('wall', (238, 234, 224), tint=1.0, dirt=0.13)
    brick, white = m_brick('base', (178, 120, 94), mortar=(0.58, 0.52, 0.46), tint=0.15, brick=(0.21, 0.07), var=0.25), paint_mat('white', (242, 241, 236))
    dark, door = m_siding('leaf', (74, 88, 92), board=0.09, tint=0.0, shadow=0.45), m_plain('door', (120, 60, 42), rough=0.5, noise=0.1)
    gl = glass(95)

    def b(ox, oz):
        rnd = random.Random(95)
        for f in range(2):
            z = oz + f * fh
            low = f == 0
            wins = [(ox + 1.0, ox + 3.3, z + 0.8, z + 2.1), (ox + 4.75, ox + 5.65, z + (0.06 if low else 0.95), z + 2.1), (ox + 6.6, ox + 7.7, z + 0.95, z + 2.1)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, wall)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.1, white)
                if i == 1 and low:
                    quad((x0, 0.1, z0), (x1, 0.1, z0), (x1, 0.1, z1), (x0, 0.1, z1), door)
                    box(x0 + 0.15, x1 - 0.15, 0.06, 0.095, z1 - 0.6, z1 - 0.15, gl[2])
                    continue
                window(x0, x1, z0, z1, pick(gl, rnd), white, depth=0.1, mullions=((3, 2, 2)[i], 2 if i else 1), fw=0.05)
                box(x0 - 0.08, x1 + 0.08, -0.07, 0.0, z0 - 0.09, z0, white)
                if i != 1:
                    leaves(x0, x1, z0, z1, dark, w=0.36, gap=0.09)
            if low:
                box(ox + 0.3, ox + 4.0, -0.07, 0.0, z, z + 0.62, brick)
                box(ox + 4.4, ox + 6.0, -0.95, 0.0, z + 2.28, z + 2.42, white)
                for x in (ox + 4.42, ox + 5.86):
                    box(x, x + 0.12, -0.93, -0.81, z, z + 2.28, white)
        box(ox, ox + W, -0.06, 0.0, oz + H - 0.14, oz + H - 0.02, white)
    periodic(b)


def moderne():
    """City halls, schools and post offices of the 1930s: board-marked concrete, fluted piers, zigzag spandrels."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_concrete('wall', (228, 224, 212), tint=0.8, joints=None, stains=0.1)
    stone, metal = m_plain('stone', (234, 230, 220), rough=0.85, noise=0.05, tint=0.7), m_plain('metal', (96, 118, 112), rough=0.5, metal=0.3, noise=0.08)
    gl = glass(96)

    def b(ox, oz):
        rnd = random.Random(96)
        holes = [(ox + x, ox + x + 1.1, oz + 0.75, oz + H - 0.75) for x in (0.7, 2.2, 4.7, 6.2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for x0, x1, z0, z1 in holes:
            reveal(x0, x1, z0, z1, 0.45, stone)
            mid = oz + fh - 0.1
            window(x0, x1, z0, mid - 0.55, pick(gl, rnd), metal, depth=0.45, mullions=(2, 4), fw=0.045)
            window(x0, x1, mid + 0.55, z1, pick(gl, rnd), metal, depth=0.45, mullions=(2, 4), fw=0.045)
            box(x0, x1, 0.22, 0.42, mid - 0.55, mid + 0.55, stone)
            for j in range(3):
                q = mid - 0.4 + j * 0.3
                for k in range(3):
                    a = x0 + 0.03 + k * 0.35
                    prism([(a, q), (a + 0.17, q + 0.17), (a + 0.34, q), (a + 0.34, q + 0.08), (a + 0.17, q + 0.25), (a, q + 0.08)], 0.17, 0.22, metal)
        for x in (ox, ox + W / 2):
            for k in range(4):
                a = x - 0.5 + k * 0.27
                box(a, a + 0.17, -0.2, 0.0, oz + 0.35, oz + H - 0.45, stone)
        for x in (ox + 2.0, ox + 6.0):
            box(x - 0.09, x + 0.09, -0.1, 0.0, oz + 0.55, oz + H - 0.6, stone)
        for k in range(3):
            box(ox, ox + W, -0.1 - 0.05 * k, 0.0, oz + H - 0.36 + k * 0.11, oz + H - 0.28 + k * 0.11, stone)
    periodic(b)


def shops():
    """The strip: glass from side to side under a stucco fascia, box signs, a taqueria with a hatch and a canopy."""
    W, H = Cell.W, Cell.H
    wall, metal = m_stucco('wall', (226, 214, 194), tint=0.0, dirt=0.14), m_plain('metal', (70, 74, 76), rough=0.4, metal=0.3, noise=0.0)
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.02) for i, c in enumerate([(238, 236, 228), (204, 52, 40), (240, 190, 52), (38, 102, 150)])]
    tile, cloth = m_brick('tile', (52, 112, 116), mortar=(0.5, 0.5, 0.48), tint=0.0, brick=(0.15, 0.15), var=0.2), m_plain('cloth', (176, 60, 42), rough=0.95, noise=0.08)
    dark = m_plain('dark', (36, 36, 38), noise=0.0)
    lit = lit_glass(97, [(0.24, 0.23, 0.2), (0.3, 0.2, 0.1), (0.18, 0.2, 0.22)])

    def b(ox, oz):
        top = oz + 2.85
        bays = [(ox + 0.25, ox + 3.8, 0), (ox + 4.3, ox + 6.1, 1), (ox + 6.45, ox + 7.75, 2)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + (0.02 if i != 1 else 1.0), top) for a, c, i in bays], wall)
        for a, c, i in bays:
            z0 = oz + (0.02 if i != 1 else 1.0)
            reveal(a, c, z0, top, 0.25, metal)
            window(a, c, z0, top, lit[i], metal, depth=0.25, mullions=((4, 2, 1)[i], 1), transom=0.8 if i != 1 else None, fw=0.05)
        box(ox + 4.2, ox + 6.2, -0.04, 0.0, oz, oz + 0.9, tile)
        box(ox + 4.15, ox + 6.25, -0.3, 0.0, oz + 0.9, oz + 1.0, signs[0])
        awning(ox + 4.15, ox + 6.25, oz + 3.0, oz + 2.6, 0.9, cloth)
        box(ox, ox + 4.0, -0.8, 0.0, oz + 2.9, oz + 3.05, metal)
        for a, c, m, t in ((0.4, 2.0, 0, 1), (2.25, 3.65, 3, 0), (4.4, 6.0, 2, 1), (6.4, 7.75, 1, 0)):
            box(ox + a, ox + c, -0.22, 0.0, oz + 3.28, oz + 3.95, signs[m])
            letters(ox + a + 0.12, ox + c - 0.12, oz + 3.44, oz + 3.8, -0.22, signs[t] if m != 0 else dark, step=0.22, gap=5)
        box(ox, ox + W, -0.08, 0.0, oz + H - 0.24, oz + H - 0.06, signs[0])
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('us_southwest_spanish', spanish, 'facade', 8.0, 6.2, 2),
    ('us_southwest_flats', flats, 'facade', 8.2, 6.0, 2),
    ('us_southwest_loft', loft, 'facade', 8.0, 7.2, 2),
    ('us_southwest_dingbat', dingbat, 'facade', 8.0, 5.6, 2),
    ('us_southwest_ranch', ranch, 'facade', 8.4, 5.6, 2),
    ('us_southwest_moderne', moderne, 'facade', 8.0, 9.0, 2),
    ('us_southwest_shops', shops, 'ground', 8.0, 4.4, 1),
    ('us_southwest_clay', barrel_roof, 'roof', 5.0, 5.0, 0),
]
