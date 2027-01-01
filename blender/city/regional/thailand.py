"""The building set of Thailand (world map: src/maps/world/city-regions.js 'thailand').

Eight cells, in the order of the runtime's regional slots: concrete row shops behind steel cages, white condominiums,
mid-rise offices with sun fins, houses with a boarded upper floor, the arcaded rows of the old town, royal public
buildings, a street floor with awnings, and glazed tiles.
"""
import random

from facade_kit import (Cell, box, quad, wall_with_holes, reveal, periodic, m_plain, m_stucco, m_siding, m_corrugated)
import photo
from america import lit_glass, shutter_steel
from asia import mosaic, aircon, on_shelf, sliding, blinds_in, pipes, board
from central import blinds, clay, course, rails, sheet
from italy import arch, glass, pick, ring, window


def row_shop():
    """Tuek thaeo, since 1960: four metres a house, stained render, balconies behind cages, tanks, plants, units."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (228, 221, 206), dirt=0.3), m_plain('slab', (216, 210, 197), rough=0.9, tint=0.7, noise=0.12)
    steel, frame = m_plain('steel', (150, 152, 148), rough=0.5, metal=0.3, noise=0.0), m_plain('frame', (134, 108, 84), rough=0.55, noise=0.05)
    alu, unit, gl = m_plain('alu', (180, 180, 174), rough=0.4, metal=0.4, noise=0.0), aircon(), glass(181)
    leaf, pot = m_plain('leaf', (78, 110, 60), rough=0.95, noise=0.2), m_plain('pot', (150, 92, 66), rough=0.9, noise=0.08)
    cloth = [m_plain(f'cloth{i}', c, rough=0.95, noise=0.04) for i, c in enumerate([(196, 112, 100), (114, 138, 160), (226, 218, 204)])]

    def b(ox, oz):
        rnd = random.Random(181)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.4, ox + 2.5, z + 0.95, z + 2.5), (ox + 2.7, ox + 3.55, z + 0.1, z + 2.5), (ox + 4.4, ox + 7.55, z + 0.95, z + 2.55)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, wall)
                sliding(h, gl, alu if i == 2 else frame, rnd, leaves=(3, 1, 5)[i], transom=0.72)
            box(ox + 0.12, ox + 3.86, -0.8, 0.0, z - 0.1, z + 0.08, slab)
            box(ox + 4.14, ox + 7.86, -0.8, 0.0, z - 0.1, z + 0.08, slab)
            # Left a cage over the whole height, right a parapet of render.
            if f == 0:
                rails(ox + 0.16, ox + 3.82, z + 0.08, -0.77, steel, h=2.75, step=0.18)
                box(ox + 0.14, ox + 3.84, -0.785, -0.765, z + 1.4, z + 1.46, steel)
            else:
                rails(ox + 0.16, ox + 3.82, z + 0.08, -0.77, steel, h=0.95, step=0.18)
                for k in range(3):
                    x = ox + 0.5 + 0.55 * k
                    box(x, x + 0.4, -0.6 - 0.02 * k, -0.58 - 0.02 * k, z + 1.3, z + 2.05 + 0.08 * (k % 2), cloth[k])
            box(ox + 4.18, ox + 7.82, -0.77, -0.66, z + 0.08, z + 0.92, wall)
            for k in range(3):
                x = ox + 4.5 + 0.7 * k + 0.5 * f
                box(x, x + 0.3, -0.76, -0.5, z + 0.92, z + 1.12, pot)
                box(x - 0.06, x + 0.36, -0.74, -0.52, z + 1.12, z + 1.42 + 0.1 * (k % 2), leaf)
            on_shelf(ox + 6.6, z + 2.5, unit, slab, w=0.66)
        for x in (ox, ox + W / 2):
            box(x - 0.12, x + 0.12, -0.84, 0.0, oz, oz + H, wall)
        pipes([ox + 4.22], oz, oz + H, slab)
    periodic(b)


def condominium():
    """Sukhumvit, Silom, Pattaya, since 1990: white paint, glass or barred balconies, coloured panels, dark sashes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = m_stucco('wall', (238, 235, 227), tint=0.8, grain=0.03, dirt=0.12), m_plain('slab', (240, 238, 232), rough=0.75, tint=0.3, noise=0.04)
    frame, pane = m_plain('frame', (78, 80, 80), rough=0.35, metal=0.4, noise=0.0), m_plain('pane', (142, 174, 172), rough=0.12, noise=0.03)
    panel, rail = m_plain('panel', (226, 220, 210), rough=0.7, tint=1.0, noise=0.03), m_plain('rail', (164, 166, 164), rough=0.35, metal=0.5, noise=0.0)
    unit, gl = aircon(), glass(182)

    def b(ox, oz):
        rnd = random.Random(182)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.35, ox + 2.75, z + 0.1, z + 2.45), (ox + 4.4, ox + 6.4, z + 0.5, z + 2.45), (ox + 6.95, ox + 7.55, z + 1.2, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, wall)
                sliding(h, gl, frame, rnd, leaves=(3, 3, 1)[i])
            box(ox + 0.1, ox + 3.85, -1.15, 0.0, z - 0.15, z + 0.05, slab)
            for k in range(3):
                x = ox + 0.14 + k * 1.24
                box(x, x + 1.19, -1.11, -1.09, z + 0.1, z + 0.98, pane)
            box(ox + 0.1, ox + 3.85, -1.13, -1.06, z + 0.98, z + 1.03, rail)
            on_shelf(ox + 2.95, z + 0.24, unit, slab)
            box(ox + 4.3, ox + 6.5, -0.36, 0.0, z + 2.52, z + 2.62, slab)
            box(ox + 6.62, ox + 6.86, -0.08, 0.0, z + 0.14, z + 2.86, panel)
        box(ox + 3.92, ox + 4.12, -1.18, 0.0, oz, oz + H, panel)
    periodic(b)


def office():
    """1965-2000, Silom, Ratchathewi, ministries and hotels: rows of panes behind upright fins and a deep ledge."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, fin = mosaic('wall', (230, 225, 213), size=0.09, var=0.06), m_plain('fin', (236, 232, 222), rough=0.8, tint=0.8, noise=0.05)
    frame, unit, gl, roll = m_plain('frame', (116, 116, 110), rough=0.4, metal=0.3, noise=0.0), aircon(), glass(183), [blinds()]

    def b(ox, oz):
        rnd = random.Random(183)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.3 + 2 * k, ox + 1.7 + 2 * k, z + 0.95, z + 2.65) for k in range(4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.14, wall)
                sliding(h, gl, frame, rnd, leaves=2, transom=0.7)
            blinds_in(holes, (0.4, 0.0, 0.0, 0.6) if f else (0.0, 0.0, 0.5, 0.0), roll)
            box(ox, ox + W, -0.7, 0.0, z + 2.84, z + 2.98, fin)
            for k in (0, 2) if f else (1, 3):
                on_shelf(ox + 0.6 + 2 * k, z + 0.18, unit, fin)
        for k in range(8):
            if k % 2 == 0:
                box(ox + k - 0.06, ox + k + 0.06, -0.72, 0.0, oz, oz + H, fin)
    periodic(b)


def house():
    """Thonburi, Nonthaburi, Chiang Mai: render below, boards above, wide shutters, a balcony of turned bars."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, boards = photo.plaster('wall', (236, 230, 216), dirt=0.18), m_siding('boards', (206, 184, 158), board=0.18, tint=0.9, rough=0.8, shadow=0.35)
    wood, white = m_siding('wood', (124, 84, 58), board=0.08, tint=0.2, rough=0.7, shadow=0.45), m_plain('white', (234, 230, 220), rough=0.8, tint=0.3, noise=0.05)
    frame, unit, gl = m_plain('frame', (108, 76, 54), rough=0.6, noise=0.06), aircon(), glass(184)

    def b(ox, oz):
        rnd = random.Random(184)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.8, ox + 2.8, z + 0.9, z + 2.3), (ox + 4.7, ox + 5.9, z + 0.1, z + 2.3), (ox + 6.5, ox + 7.3, z + 0.9, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, boards if f else wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.12, white)
                window(*h, pick(gl, rnd), frame, depth=0.12, mullions=((4, 1), (2, 1), (2, 1))[i], transom=0.76, fw=0.05)
                w = min(0.5, (h[1] - h[0]) / 2)
                if i != 1:
                    box(h[0] - w - 0.04, h[0] - 0.04, -0.06, 0.0, h[2], h[3], wood)
                    if i == 0:
                        box(h[1] + 0.04, h[1] + w + 0.04, -0.06, 0.0, h[2], h[3], wood)
                box(h[0] - 0.1, h[1] + 0.1, -0.35, 0.0, h[3] + 0.1, h[3] + 0.17, white)
            if f:
                box(ox + 4.2, ox + 7.7, -0.9, 0.0, z - 0.12, z + 0.06, white)
                for k in range(17):
                    x = ox + 4.26 + k * 0.21
                    box(x - 0.035, x + 0.035, -0.86, -0.79, z + 0.06, z + 0.86, white)
                box(ox + 4.2, ox + 7.7, -0.89, -0.76, z + 0.86, z + 0.95, white)
            box(ox, ox + W, -0.07, 0.0, z + 2.72, z + 2.88, white)
            on_shelf(ox + 3.5, z + 0.3, unit, white)
        for x in (ox, ox + 4.1):
            box(x - 0.1, x + 0.1, -0.09, 0.0, oz, oz + H, white)
    periodic(b)


def old_row():
    """1880-1935, Tha Tien, Na Phra Lan, Talat Noi, Phuket: yellow stucco, louvred leaves, white mouldings, fanlights."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (238, 232, 218), dirt=0.16), m_plain('trim', (242, 239, 230), rough=0.8, tint=0.1, noise=0.05)
    slats = [m_siding(f'slats{i}', c, board=0.075, tint=0.0, rough=0.65, shadow=0.5) for i, c in enumerate([(72, 108, 92), (124, 84, 58)])]
    dark, gl = m_plain('dark', (44, 42, 38), rough=0.9), glass(185)

    def b(ox, oz):
        rnd = random.Random(185)
        for f in range(2):
            z = oz + f * fh
            for i in range(2):
                x = ox + i * W / 2
                holes = [(x + 0.6 + k * 1.5, x + 1.75 + k * 1.5, z + 0.5, z + 2.75) for k in range(2)]
                wall_with_holes(x, x + W / 2, z, z + fh, holes, wall)
                for k, (x0, x1, z0, z1) in enumerate(holes):
                    reveal(x0, x1, z0, z1, 0.2, trim)
                    arch(x0, x1, z1 - 0.575, wall, 0.12)
                    ring(x0, x1, z1 - 0.575, trim, w=0.13, out=0.07, steps=12)
                    window(x0, x1, z0 + 1.65, z1, pick(gl, rnd), trim, depth=0.17, mullions=(3, 1), fw=0.04)
                    quad((x0, 0.19, z0), (x1, 0.19, z0), (x1, 0.19, z0 + 1.65), (x0, 0.19, z0 + 1.65), dark)
                    leaf = slats[(i + f) % 2]
                    if (k + f + i) % 3 == 1:
                        box(x0 - 0.02, x0 + 0.05, -0.45, 0.05, z0 + 0.02, z0 + 1.62, leaf)
                        box(x1 - 0.05, x1 + 0.02, -0.45, 0.05, z0 + 0.02, z0 + 1.62, leaf)
                    else:
                        box(x0 + 0.02, (x0 + x1) / 2 - 0.01, 0.05, 0.1, z0 + 0.02, z0 + 1.62, leaf)
                        box((x0 + x1) / 2 + 0.01, x1 - 0.02, 0.05, 0.1, z0 + 0.02, z0 + 1.62, leaf)
                    box(x0 - 0.12, x1 + 0.12, -0.12, 0.0, z0 - 0.12, z0, trim)
                    box(x0, x1, -0.04, 0.0, z + 0.12, z + 0.32, trim)
                box(x - 0.24, x + 0.24, -0.14, 0.0, z + 0.03, z + 3.0, trim)
            course(ox, z + 3.06, 0.24, 0.26, trim)
    periodic(b)


def royal():
    """Ministries on Sanam Chai and Ratchadamnoen, stations, museums: pale yellow walls, white columns, round fanlights."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (238, 232, 216), dirt=0.08, tint=0.8), m_plain('stone', (243, 241, 234), rough=0.75, tint=0.1, noise=0.04)
    frame, slats, gl = m_plain('frame', (92, 104, 92), rough=0.6, noise=0.03), m_siding('slats', (92, 112, 98), board=0.08, tint=0.0, rough=0.65, shadow=0.5), glass(186)

    def b(ox, oz):
        rnd = random.Random(186)
        for f in range(2):
            z = oz + f * fh
            for i in range(2):
                x = ox + i * W / 2
                h = (x + 1.15, x + 2.85, z + 0.7, z + 3.6)
                wall_with_holes(x, x + W / 2, z, z + fh, [h], wall)
                reveal(*h, 0.32, stone)
                arch(h[0], h[1], h[3] - 0.85, wall, 0.2)
                ring(h[0], h[1], h[3] - 0.85, stone, w=0.2, out=0.1, steps=14)
                window(*h, pick(gl, rnd), frame, depth=0.32, mullions=(2, 4), fw=0.06)
                for a in (h[0] - 0.44, h[1] + 0.02):
                    box(a, a + 0.42, -0.05, 0.0, h[2] + 0.02, h[3] - 0.9, slats)
                box(h[0] - 0.14, h[1] + 0.14, -0.14, 0.0, h[2] - 0.15, h[2], stone)
                for w, out in ((0.32, 0.2), (0.25, 0.3), (0.15, 0.36)):
                    box(x - w, x + w, -out, 0.0, z + 0.3, z + 3.75, stone)
                box(x - 0.44, x + 0.44, -0.4, 0.0, z + 0.08, z + 0.3, stone)
                box(x - 0.42, x + 0.42, -0.39, 0.0, z + 3.75, z + 3.96, stone)
            course(ox, z + 4.02, 0.34, 0.42, stone)
    periodic(b)


def street():
    """The street floor: folding steel doors, open shops, canvas over the pavement, a food cart, boards on the edge."""
    W, H = Cell.W, Cell.H
    wall, steel = photo.plaster('wall', (208, 202, 188), dirt=0.3, tint=0.0), shutter_steel((164, 166, 162))
    lit = lit_glass(187, [(0.4, 0.33, 0.2), (0.34, 0.36, 0.34), (0.42, 0.28, 0.13)])
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.0, win=0.7) for i, c in enumerate([(238, 232, 212), (188, 38, 36), (242, 196, 54), (30, 104, 78), (34, 74, 146)])]
    canvas = [m_corrugated(f'canvas{i}', c, period=0.5, tint=0.0, rough=0.9, metal=0.0) for i, c in enumerate([(66, 124, 104), (196, 86, 60)])]
    alu = m_plain('alu', (184, 184, 178), rough=0.35, metal=0.5, noise=0.0)

    def b(ox, oz):
        bays = [(ox + 0.25, ox + 3.75), (ox + 4.25, ox + 5.9), (ox + 6.05, ox + 7.75)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.03, oz + 2.9) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.03, oz + 2.9, 0.4, wall)
            if i == 2:
                quad((a, 0.1, oz), (c, 0.1, oz), (c, 0.1, oz + 2.9), (a, 0.1, oz + 2.9), steel)
            else:
                quad((a, 0.4, oz), (c, 0.4, oz), (c, 0.4, oz + 2.9), (a, 0.4, oz + 2.9), lit[i])
        # The leaves of the folding door, pushed to one side.
        for k in range(5):
            box(ox + 0.27 + 0.12 * k, ox + 0.33 + 0.12 * k, -0.02, 0.3, oz + 0.03, oz + 2.9, alu)
        box(ox + 1.5, ox + 3.0, -0.75, -0.1, oz + 0.45, oz + 1.0, alu)
        box(ox + 1.55, ox + 2.95, -0.72, -0.12, oz + 1.0, oz + 1.45, lit[2])
        box(ox + 1.4, ox + 3.1, -0.85, 0.0, oz + 1.98, oz + 2.05, signs[1])
        for i, (a, c) in enumerate(((0.1, 3.9), (4.1, 7.9))):
            for k in range(4):
                box(ox + a, ox + c, -1.0 + 0.25 * k, -0.75 + 0.25 * k, oz + 2.62 + 0.09 * k, oz + 2.7 + 0.09 * k, canvas[i])
        board(ox + 0.2, ox + 3.8, oz + 3.12, oz + 3.95, 0.2, signs[1], signs[2], 6)
        board(ox + 4.2, ox + 6.2, oz + 3.12, oz + 3.85, 0.24, signs[4], signs[0], 4)
        board(ox + 6.3, ox + 7.8, oz + 3.12, oz + 3.9, 0.16, signs[2], signs[3], 4)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('thailand_rowshop', row_shop, 'facade', 8.0, 6.6, 2),
    ('thailand_condominium', condominium, 'facade', 8.0, 6.0, 2),
    ('thailand_office', office, 'facade', 8.0, 6.6, 2),
    ('thailand_house', house, 'facade', 8.0, 5.8, 2),
    ('thailand_oldrow', old_row, 'facade', 8.0, 7.0, 2),
    ('thailand_royal', royal, 'facade', 8.0, 9.0, 2),
    ('thailand_street', street, 'ground', 8.0, 4.4, 1),
    ('thailand_tiles', lambda: sheet(clay('tiles', pan=0.2, course_=0.24, wave=0.7, moss=0.18, seed=188, colour=(208, 200, 193))), 'roof', 5.0, 4.8, 0),
]
