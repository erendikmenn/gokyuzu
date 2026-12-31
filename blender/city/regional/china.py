"""The building set of China without the Pearl River (world map: src/maps/world/city-regions.js 'china').

Eight cells, in the order of the runtime's regional slots: walk-up blocks of the work units with caged balconies,
residential towers, offices of white tile and blue glass, the brick lanes of Shanghai, the courtyards of Beijing, the
stone banks of the Bund, a street floor, and grey tiles.
"""
import random

from facade_kit import (Cell, box, quad, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_stucco, m_corrugated)
import photo
from america import lit_glass, shutter_steel
from asia import mosaic, aircon, on_shelf, sliding, blinds_in, pipes, board
from central import blinds, clay, course, rails, sheet
from italy import arch, glass, pick, ring, window


def walk_up():
    """1975-2000, six floors without a lift: washed render, closed balconies, steel cages, a unit under every window."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (226, 219, 204), dirt=0.26), m_plain('slab', (212, 206, 192), rough=0.9, tint=0.7, noise=0.1)
    alu, green = m_plain('alu', (186, 188, 184), rough=0.4, metal=0.3, noise=0.0), m_plain('green', (86, 118, 106), rough=0.6, noise=0.05)
    drain, unit, gl = m_plain('drain', (170, 162, 148), rough=0.8, noise=0.12), aircon(), glass(171)
    cloth = [m_plain(f'cloth{i}', c, rough=0.95, noise=0.04) for i, c in enumerate([(178, 96, 92), (108, 128, 156), (220, 214, 202)])]

    def b(ox, oz):
        rnd = random.Random(171)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.3, ox + 3.3, z + 0.98, z + 2.45), (ox + 4.35, ox + 5.75, z + 0.9, z + 2.35), (ox + 6.45, ox + 7.35, z + 1.0, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, wall)
                sliding(h, gl, green if i == 0 and f else alu, rnd, leaves=(4, 2, 2)[i], transom=0.72)
            # The balcony is a box of slabs with panes on top of the parapet.
            box(ox + 0.2, ox + 3.4, -0.3, 0.0, z - 0.08, z + 0.08, slab)
            box(ox + 0.24, ox + 3.36, -0.26, 0.0, z + 0.08, z + 0.9, wall)
            box(ox + 0.2, ox + 3.4, -0.3, 0.0, z + 0.9, z + 0.98, slab)
            rails(ox + 4.25, ox + 5.85, z + 0.8, -0.42, alu, h=1.62, step=0.15)
            box(ox + 4.23, ox + 5.87, -0.44, 0.0, z + 0.74, z + 0.8, alu)
            box(ox + 4.21, ox + 5.89, -0.5, 0.0, z + 2.44, z + 2.5, slab)
            on_shelf(ox + 6.5, z + 0.24, unit, drain)
            for k in range(3 if f else 2):
                x = ox + 4.42 + 0.44 * k
                box(x, x + 0.3, -0.36 - 0.02 * k, -0.34 - 0.02 * k, z + 1.5, z + 2.2 - 0.1 * (k % 2), cloth[(k + f) % 3])
        pipes([ox + 3.75, ox + 7.75], oz, oz + H, drain, r=0.055)
    periodic(b)


def tower():
    """Since 1998, compounds of thirty floors: two paints divided by a rib, bay windows on slabs, louvred recesses."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = m_stucco('wall', (232, 226, 214), tint=1.0, grain=0.03, dirt=0.1), m_plain('trim', (238, 235, 227), rough=0.75, tint=0.2, noise=0.03)
    frame, rail = m_plain('frame', (92, 92, 90), rough=0.35, metal=0.4, noise=0.0), m_plain('rail', (168, 170, 168), rough=0.35, metal=0.5, noise=0.0)
    louvre, gl = m_corrugated('louvre', (182, 178, 168), period=0.09, tint=0.4, rough=0.5, metal=0.2, axis='v'), glass(172)

    def b(ox, oz):
        rnd = random.Random(172)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.3, ox + 3.2, z + 0.1, z + 2.5), (ox + 6.75, ox + 7.5, z + 1.1, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, wall)
                sliding(h, gl, frame, rnd, leaves=(4, 1)[i])
            box(ox + 0.1, ox + 3.4, -0.75, 0.0, z - 0.14, z + 0.06, trim)
            rails(ox + 0.12, ox + 3.38, z + 0.06, -0.72, rail, h=1.0, step=0.16)
            # The bay: a slab below, a slab above, panes between them.
            box(ox + 4.3, ox + 6.2, -0.5, 0.0, z + 0.36, z + 0.52, trim)
            box(ox + 4.3, ox + 6.2, -0.5, 0.0, z + 2.36, z + 2.52, trim)
            for x in (4.3, 6.12):
                box(ox + x, ox + x + 0.08, -0.49, 0.0, z + 0.52, z + 2.36, trim)
            sliding((ox + 4.38, ox + 6.12, z + 0.52, z + 2.36), gl, frame, rnd, leaves=3, transom=0.3, y=-0.48, depth=0.05)
            box(ox + 6.7, ox + 7.55, -0.18, 0.0, z + 0.2, z + 0.9, louvre)
        box(ox + 3.6, ox + 3.9, -0.3, 0.0, oz, oz + H, trim)
        box(ox + 7.8, ox + 8.0, -0.12, 0.0, oz, oz + H, trim)
    periodic(b)


def office():
    """1985-2005, stations, banks, hotels, clinics: small white tiles, long bands of blue panes, ribs."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, rib = mosaic('wall', (232, 230, 222), size=0.09, var=0.05), m_plain('rib', (234, 232, 225), rough=0.6, tint=0.8, noise=0.04)
    frame = m_plain('frame', (196, 200, 200), rough=0.35, metal=0.4, noise=0.0)
    blue = [m_plain(f'blue{i}', c, rough=0.1, noise=0.03) for i, c in enumerate([(38, 74, 104), (52, 92, 120), (30, 58, 84), (72, 108, 128)])]
    unit, drain, roll = aircon(), m_plain('drain', (176, 172, 162), rough=0.8, noise=0.1), [blinds()]

    def b(ox, oz):
        rnd = random.Random(173)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.35, ox + 3.65, z + 1.0, z + 2.7), (ox + 4.35, ox + 7.65, z + 1.0, z + 2.7)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.14, wall)
                for k in range(4):
                    a = h[0] + k * 0.825
                    window(a, a + 0.825, h[2], h[3], rnd.choice(blue), frame, depth=0.12, transom=0.68)
            blinds_in(holes, (0.0, 0.35) if f else (0.25, 0.0), roll)
            box(ox + 0.2, ox + 3.8, -0.1, 0.0, z + 0.86, z + 0.98, rib)
            box(ox + 4.2, ox + 7.8, -0.1, 0.0, z + 0.86, z + 0.98, rib)
            on_shelf(ox + (1.0 if f else 5.6), z + 0.14, unit, drain)
        for x in (ox, ox + W / 2):
            box(x - 0.17, x + 0.17, -0.24, 0.0, oz, oz + H, rib)
    periodic(b)


def lane():
    """Lilong, 1870-1940, Huangpu, Jing'an, Hongkou: grey brick with bands of red, a stone gate, timber casements."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_brick('wall', (206, 200, 192), mortar=(0.72, 0.7, 0.66), tint=1.0, var=0.16)
    red, stone = m_brick('red', (150, 92, 72), tint=0.1, var=0.14), photo.plaster('stone', (214, 206, 190), dirt=0.2, tint=0.3)
    wood, dark, gl = m_plain('wood', (112, 62, 48), rough=0.7, noise=0.1), m_plain('dark', (46, 40, 36), rough=0.85, noise=0.06), glass(174)
    iron, unit = m_plain('iron', (78, 80, 78), rough=0.6, noise=0.05), aircon()

    def b(ox, oz):
        rnd = random.Random(174)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 2.0, z + 0.85, z + 2.6), (ox + 2.45, ox + 3.4, z + 0.85, z + 2.6), (ox + 4.7, ox + 7.2, z + 0.75, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.2, stone)
                window(*h, pick(gl, rnd), wood, depth=0.18, mullions=((2, 3), (2, 3), (5, 2))[i], fw=0.06)
                box(h[0] - 0.12, h[1] + 0.12, -0.1, 0.0, h[2] - 0.14, h[2], stone)
                if i < 2:
                    arch(h[0], h[1], h[3] - (h[1] - h[0]) / 2, wall, 0.12)
                    ring(h[0], h[1], h[3] - (h[1] - h[0]) / 2, red, w=0.2, out=0.05, steps=10)
                else:
                    box(h[0] - 0.12, h[1] + 0.12, -0.06, 0.0, h[3], h[3] + 0.2, stone)
            box(ox, ox + W, -0.05, 0.0, z + 0.3, z + 0.48, red)
            box(ox, ox + W, -0.09, 0.0, z + 2.86, z + 3.02, stone)
            rails(ox + 4.6, ox + 7.3, z + 0.62, -0.3, iron, h=0.6, step=0.16)
            on_shelf(ox + 3.55, z + 1.1, unit, iron, w=0.6)
        box(ox + 4.28, ox + 4.52, -0.12, 0.0, oz, oz + H, red)
        pipes([ox + 7.7], oz, oz + H, dark)
    periodic(b)


def courtyard():
    """Hutongs, 1450-1950: grey rubbed brick, a red gate, red lattices between posts, a high window to the lane."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_brick('wall', (150, 150, 148), mortar=(0.6, 0.6, 0.58), tint=0.8, brick=(0.26, 0.07), var=0.12)
    red, green = m_plain('red', (142, 48, 38), rough=0.65, noise=0.1), m_plain('green', (52, 98, 84), rough=0.65, noise=0.08)
    pale, dark = m_plain('pale', (214, 206, 186), rough=0.95, noise=0.04, win=0.5), m_plain('dark', (72, 70, 68), rough=0.9, noise=0.08)
    unit, gl = aircon(), glass(175)

    def b(ox, oz):
        rnd = random.Random(175)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.5, ox + 3.5, z + 0.95, z + 2.15), (ox + 4.75, ox + 6.05, z + 0.12, z + 2.2), (ox + 6.75, ox + 7.45, z + 1.45, z + 2.15)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            x0, x1, z0, z1 = holes[0]
            reveal(*holes[0], 0.12, red)
            quad((x0, 0.12, z0), (x1, 0.12, z0), (x1, 0.12, z1), (x0, 0.12, z1), pale)
            for k in range(13):
                x = x0 + k * 0.25
                w = 0.05 if k % 4 == 0 else 0.018
                box(x - w, x + w, 0.03, 0.1, z0, z1, red)
            for k in range(6):
                box(x0, x1, 0.045, 0.09, z0 + k * 0.24 - 0.018, z0 + k * 0.24 + 0.018, red)
            # The gate, its two leaves with rings, under a painted beam.
            x0, x1, z0, z1 = holes[1]
            reveal(*holes[1], 0.4, dark)
            for a in (x0, (x0 + x1) / 2 + 0.01):
                box(a, a + 0.64, 0.3, 0.38, z0, z1, red)
                box(a + 0.27, a + 0.37, 0.27, 0.3, z0 + 0.95, z0 + 1.05, pale)
            box(x0 - 0.2, x1 + 0.2, -0.1, 0.0, z1, z1 + 0.24, green)
            box(x0 - 0.1, x1 + 0.1, -0.24, 0.0, z, z + 0.1, dark)
            reveal(*holes[2], 0.12, dark)
            window(*holes[2], pick(gl, rnd), red, depth=0.12, mullions=(2, 2))
            box(ox, ox + W, -0.05, 0.0, z + 2.52, z + 2.6, dark)
            box(ox, ox + W, -0.1, 0.0, z + 2.6, z + 2.68, wall)
            on_shelf(ox + 3.7, z + 1.2, unit, dark, w=0.62)
    periodic(b)


def bank():
    """The Bund, the embassies, the halls of the 1950s: grey granite courses, tall windows in giant bays, balustrades."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (214, 206, 190), tint=0.8, rough=0.8, block=(1.0, 0.5), joint=0.025, var=0.08)
    trim, frame, gl = photo.plaster('trim', (224, 217, 202), dirt=0.16, tint=0.6), m_plain('frame', (82, 78, 70), rough=0.5, metal=0.2, noise=0.0), glass(176)

    def b(ox, oz):
        rnd = random.Random(176)
        for f in range(2):
            z = oz + f * fh
            for i in range(2):
                x = ox + i * W / 2
                h = (x + 1.05, x + 2.95, z + 0.95, z + 3.6)
                wall_with_holes(x, x + W / 2, z, z + fh, [h], wall)
                reveal(*h, 0.42, trim)
                window(*h, pick(gl, rnd), frame, depth=0.42, mullions=(3, 4), fw=0.06)
                box(h[0] - 0.24, h[1] + 0.24, -0.2, 0.0, h[3] + 0.08, h[3] + 0.28, trim)
                box(h[0] - 0.2, h[0], -0.08, 0.0, h[2], h[3] + 0.08, trim)
                box(h[1], h[1] + 0.2, -0.08, 0.0, h[2], h[3] + 0.08, trim)
                box(h[0] - 0.26, h[1] + 0.26, -0.24, 0.0, z + 0.82, z + 0.95, trim)
                for k in range(7):
                    a = h[0] + 0.03 + k * 0.28
                    box(a, a + 0.14, -0.16, -0.02, z + 0.36, z + 0.82, trim)
                for w, out in ((0.36, 0.16), (0.24, 0.26)):
                    box(x - w, x + w, -out, 0.0, z + 0.32, z + 3.95, trim)
            course(ox, z + 4.05, 0.3, 0.36, trim)
            box(ox, ox + W, -0.3, 0.0, z + 0.03, z + 0.3, trim)
    periodic(b)


def shops():
    """The street floor: narrow shops behind glass or roller doors, red boards side by side, scooters at the kerb."""
    W, H = Cell.W, Cell.H
    wall, alu = m_stone('wall', (182, 176, 164), tint=0.0, block=(0.4, 0.4), rough=0.5, var=0.1, joint=0.012), m_plain('alu', (178, 178, 172), rough=0.35, metal=0.5, noise=0.0)
    lit, steel = lit_glass(177, [(0.42, 0.38, 0.28), (0.4, 0.3, 0.16), (0.34, 0.37, 0.36)]), shutter_steel((170, 172, 170))
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.0, win=0.8) for i, c in enumerate([(238, 230, 206), (186, 32, 30), (238, 190, 52), (28, 96, 72), (30, 66, 134)])]
    tyre, body = m_plain('tyre', (40, 40, 40), rough=0.9, noise=0.05), m_plain('body', (70, 104, 142), rough=0.4, noise=0.05)

    def b(ox, oz):
        bays = [(ox + 0.2, ox + 2.5), (ox + 2.75, ox + 3.8), (ox + 4.2, ox + 5.95), (ox + 6.2, ox + 7.8)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.03, oz + 2.75) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.03, oz + 2.75, 0.3, wall)
            if i == 1:
                quad((a, 0.2, oz), (c, 0.2, oz), (c, 0.2, oz + 2.75), (a, 0.2, oz + 2.75), steel)
            else:
                window(a, c, oz + 0.03, oz + 2.75, lit[i % 3], alu, depth=0.24, mullions=(3 if i == 0 else 2, 1), transom=0.8)
        for x in (ox + 0.7, ox + 4.6):
            for d in (0.0, 0.95):
                box(x + d, x + d + 0.42, -0.72, -0.62, oz + 0.02, oz + 0.44, tyre)
            box(x + 0.3, x + 1.1, -0.76, -0.58, oz + 0.4, oz + 0.72, body)
            box(x + 1.0, x + 1.12, -0.78, -0.56, oz + 0.6, oz + 1.02, tyre)
        for i, (a, c) in enumerate(((0.1, 2.6), (2.68, 3.9), (4.08, 6.06), (6.14, 7.9))):
            board(ox + a, ox + c, oz + 2.88, oz + 3.72 + 0.06 * (i % 2), 0.22 + 0.05 * i, signs[(1, 4, 3, 1)[i]], signs[(2, 0, 0, 0)[i]], (5, 3, 4, 4)[i], seed=i)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.24, oz + H - 0.08, alu)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('china_walkup', walk_up, 'facade', 8.0, 5.6, 2),
    ('china_tower', tower, 'facade', 8.0, 5.8, 2),
    ('china_office', office, 'facade', 8.0, 6.8, 2),
    ('china_lane', lane, 'facade', 8.0, 6.4, 2),
    ('china_courtyard', courtyard, 'facade', 8.0, 5.6, 2),
    ('china_bank', bank, 'facade', 8.0, 9.0, 2),
    ('china_shops', shops, 'ground', 8.0, 4.2, 1),
    ('china_tiles', lambda: sheet(clay('tiles', pan=0.22, course_=0.18, wave=1.0, moss=0.2, seed=178, colour=(196, 197, 197))), 'roof', 5.28, 5.04, 0),
]
