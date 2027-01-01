"""The building set of Japan (world map: src/maps/world/city-regions.js 'japan').

Eight cells, in the order of the runtime's regional slots: tiled blocks of flats with a balcony along the whole front,
the narrow mixed houses of the shopping streets, offices behind tiled piers, boarded suburban houses, the timber town
house of Kyoto, stone public buildings, a street floor of signs and shutters, and grey kawara.
"""
import random

from facade_kit import (Cell, box, quad, wall_with_holes, reveal, periodic, m_plain, m_stone, m_siding, m_corrugated)
import photo
from america import lit_glass, shutter_steel
from asia import mosaic, aircon, on_shelf, sliding, blinds_in, pipes, board
from central import clay, sheet, blinds, rails
from italy import glass, pick, window
from spain import canvas


def mansion():
    """After 1980, everywhere: tiles, a balcony from wall to wall, frosted panels, the thin board to the neighbour."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = mosaic('wall', (226, 218, 204)), m_plain('slab', (228, 226, 218), rough=0.8, tint=0.4)
    frame, rail = m_plain('frame', (150, 146, 138), rough=0.4, metal=0.4, noise=0.0), m_plain('rail', (168, 166, 158), rough=0.4, metal=0.4, noise=0.0)
    pane, part = m_plain('pane', (190, 204, 206), rough=0.25, noise=0.03), m_plain('part', (232, 232, 226), rough=0.7, noise=0.03)
    cloth, unit, gl = canvas([(206, 214, 220), (214, 196, 176)], 'cloth', 0.3), aircon(), glass(131)

    def b(ox, oz):
        rnd = random.Random(131)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.5, ox + 2.3, z + 0.12, z + 2.2), (ox + 2.75, ox + 3.6, z + 0.12, z + 2.2), (ox + 4.5, ox + 6.3, z + 0.12, z + 2.2), (ox + 6.7, ox + 7.5, z + 0.9, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.12, wall)
                sliding(h, gl, frame, rnd, leaves=2 if h[1] - h[0] > 1 else 1)
            box(ox, ox + W, -1.25, 0.0, z - 0.14, z + 0.06, slab)
            # Every other flat has tiles in front of its balcony, the others a frosted panel.
            box(ox + 0.09, ox + 3.95, -1.24, -1.12, z + 0.06, z + 1.05, wall)
            for k in range(3):
                x = ox + 4.05 + k * 1.3
                box(x + 0.03, x + 1.24, -1.2, -1.17, z + 0.14, z + 0.98, pane)
            box(ox + 0.05, ox + W - 0.05, -1.27, -1.1, z + 1.05, z + 1.12, rail)
            for x in (ox + 3.96, ox + 7.93):
                box(x, x + 0.07, -1.1, 0.0, z + 0.06, z + 2.35, part)
            on_shelf(ox + (6.75 if f else 2.8), z + 0.1, unit, slab)
            if f:
                box(ox + 0.7, ox + 1.75, -0.72, -0.7, z + 1.0, z + 1.85, cloth[0])
            else:
                box(ox + 5.0, ox + 5.8, -0.72, -0.7, z + 0.95, z + 1.9, cloth[1])
    periodic(b)


def zakkyo():
    """1965-95, shopping streets: a narrow front of ribbon windows, one bay of tiles, a tower of blank sign boxes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, band_ = mosaic('wall', (218, 213, 203), size=0.09), m_plain('band', (220, 217, 208), rough=0.6, tint=0.8)
    frame, unit = m_plain('frame', (92, 90, 86), rough=0.4, metal=0.4, noise=0.0), aircon()
    colours = [(238, 238, 232), (186, 52, 44), (42, 84, 140), (226, 180, 62), (52, 122, 84)]
    faces = [m_plain(f'face{i}', c, rough=0.4, noise=0.0, win=0.5) for i, c in enumerate(colours)]
    roll, gl = [blinds()], glass(132)

    def b(ox, oz):
        rnd = random.Random(132)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.35, ox + 3.0, z + 0.95, z + 2.55), (ox + 4.3, ox + 5.35, z + 0.95, z + 2.55), (ox + 5.6, ox + 7.7, z + 0.55, z + 2.55)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, wall)
                sliding(h, gl, frame, rnd, leaves=(3, 1, 3)[i], depth=0.12)
            blinds_in(holes, (0.0, 0.7, 0.3) if f else (0.4, 0.0, 0.0), roll)
            box(ox + 0.25, ox + 3.1, -0.1, 0.0, z + 0.62, z + 0.93, band_)
            on_shelf(ox + 4.45, z + 0.3, unit, frame)
            # A sign on brackets, end on to the street, one box per tenant.
            board(ox + 3.3, ox + 3.86, z + 0.35, z + 2.75, 0.55 - 0.03 * f, faces[1 + (f * 2) % 4], faces[0], 4, True, seed=f)
            board(ox + 5.7, ox + 7.6, z + 0.06, z + 0.45, 0.12, faces[(f + 3) % 5], faces[0 if f else 2], 5, seed=f)
        box(ox + 7.86, ox + 8.0, -0.18, 0.0, oz, oz + H, band_)
        pipes([ox + 4.06], oz, oz + H, frame)
    periodic(b)


def office():
    """1960-90, Marunouchi to Umeda: tiled or stone piers, three sashes a bay, a blind in every third."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (220, 214, 203), tint=0.95, block=(0.8, 0.4), rough=0.6, var=0.05, joint=0.01)
    frame, sill = m_plain('frame', (112, 108, 102), rough=0.35, metal=0.5, noise=0.0), m_plain('sill', (206, 202, 192), rough=0.7, tint=0.6)
    roll, gl = [blinds()], glass(133)

    def b(ox, oz):
        rnd = random.Random(133)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + i * W / 2 + 0.55 + k * 1.0, ox + i * W / 2 + 1.45 + k * 1.0, z + 0.9, z + 2.75) for i in range(2) for k in range(3)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.22, wall)
                window(*h, pick(gl, rnd), frame, depth=0.22, transom=0.28)
            blinds_in(holes, (0.0, 0.5, 0.0, 0.25, 0.0, 0.9) if f else (0.6, 0.0, 0.0, 0.0, 0.35, 0.0), roll)
            for i in range(2):
                box(ox + i * W / 2 + 0.4, ox + (i + 1) * W / 2 - 0.4, -0.08, 0.0, z + 0.74, z + 0.88, sill)
        for i in range(2):
            box(ox + i * W / 2 - 0.26, ox + i * W / 2 + 0.26, -0.3, 0.0, oz, oz + H, wall)
    periodic(b)


def house():
    """Suburbs since 1970: fibre-cement boards, small sliding windows, shutter boxes, a rail for the futons."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_siding('wall', (236, 231, 220), board=0.3, tint=1.0, rough=0.8, shadow=0.16)
    frame, boxes = m_plain('frame', (104, 92, 80), rough=0.45, metal=0.3, noise=0.0), m_plain('boxes', (196, 190, 178), rough=0.5, noise=0.03)
    iron, unit, gl = m_plain('iron', (124, 120, 112), rough=0.4, metal=0.4, noise=0.0), aircon(), glass(134)
    steel = m_corrugated('shut', (186, 180, 168), period=0.12, tint=0.0, rough=0.6, metal=0.1, axis='v')

    def b(ox, oz):
        rnd = random.Random(134)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 2.3, z + (0.5 if f else 0.15), z + 2.15), (ox + 2.95, ox + 3.55, z + 1.2, z + 2.1), (ox + 4.7, ox + 6.3, z + 0.95, z + 2.15), (ox + 6.95, ox + 7.45, z + 1.3, z + 2.1)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.09, frame)
                sliding(h, gl, frame, rnd, leaves=1 if i % 2 else 2, depth=0.08)
                if not i % 2:
                    box(h[0] - 0.08, h[1] + 0.08, -0.16, 0.0, h[3] + 0.02, h[3] + 0.26, boxes)
            if f:
                rails(ox + 0.5, ox + 2.4, z + 0.3, -0.24, iron, h=0.62, step=0.2)
                box(ox + 4.72, ox + 6.28, 0.0, 0.04, z + 1.5, z + 2.14, steel)
            on_shelf(ox + (4.9 if f else 3.0), z + 0.2, unit, boxes)
        pipes([ox + 4.1], oz, oz + H, boxes, r=0.035)
        box(ox, ox + W, -0.04, 0.0, oz + fh - 0.11, oz + fh + 0.07, boxes)
    periodic(b)


def machiya():
    """Kyoto, Kanazawa, Takayama, Asakusa's back streets: dark lattices between posts, white plaster, bamboo blinds."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    white, wood = photo.plaster('wall', (232, 226, 210), dirt=0.12), m_plain('wood', (104, 78, 58), rough=0.8, noise=0.12, tint=0.7)
    dark, paper = m_plain('dark', (46, 36, 30), rough=0.9, noise=0.05), m_plain('paper', (206, 196, 168), rough=0.9, noise=0.03, win=0.9)
    reed = m_siding('reed', (170, 144, 96), board=0.05, tint=0.0, rough=0.9, shadow=0.4)
    plank = m_siding('plank', (118, 90, 68), board=0.22, tint=0.7, rough=0.85, shadow=0.35)

    def b(ox, oz):
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.3, ox + 3.6, z + 0.55, z + 2.15), (ox + 4.3, ox + 7.6, z + 0.55, z + 2.15)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, white)
            for i, (x0, x1, z0, z1) in enumerate(holes):
                reveal(x0, x1, z0, z1, 0.2, wood)
                lit = (i + f) % 2
                quad((x0, 0.18, z0), (x1, 0.18, z0), (x1, 0.18, z1), (x0, 0.18, z1), paper if lit else dark)
                n = 22 if lit else 15
                for k in range(n):
                    x = x0 + (k + 0.5) * (x1 - x0) / n
                    box(x - 0.032, x + 0.032, 0.0, 0.07, z0, z1, wood)
                for t in (0.0, 0.5, 0.96):
                    box(x0, x1, -0.03, 0.06, z0 + t * (z1 - z0), z0 + t * (z1 - z0) + 0.07, wood)
                if not lit:
                    box(x0 + 0.5, x0 + 1.9, -0.09, -0.06, z0 + 0.35, z1 + 0.05, reed)
                box(x0 - 0.02, x1 + 0.02, -0.05, 0.0, z + 0.05, z0 - 0.02, plank)
            box(ox, ox + W, -0.12, 0.0, z + fh - 0.24, z + fh - 0.06, wood)
        for x in (ox, ox + W / 2):
            box(x - 0.1, x + 0.1, -0.1, 0.0, oz, oz + H, wood)
        # A narrow eave of the roof tiles between the storeys.
        for z in (oz + fh,):
            quad((ox, 0.0, z + 0.05), (ox + W, 0.0, z + 0.05), (ox + W, -0.55, z - 0.2), (ox, -0.55, z - 0.2), dark)
    periodic(b)


def civic():
    """Ministries, museums, schools, stations: 1930s granite piers, tall sashes, a plain cornice."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (218, 212, 198), tint=0.7, block=(1.0, 0.5), rough=0.85, var=0.08, joint=0.012)
    trim, frame = m_plain('trim', (228, 223, 210), rough=0.8, tint=0.4, noise=0.05), m_plain('frame', (84, 88, 84), rough=0.5, metal=0.3, noise=0.0)
    gl = glass(136)

    def b(ox, oz):
        rnd = random.Random(136)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + i * W / 2 + 0.75, ox + i * W / 2 + 3.25, z + 0.9, z + 3.75) for i in range(2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.4, trim)
                window(*h, pick(gl, rnd), frame, depth=0.4, mullions=(3, 3), fw=0.06)
                box(h[0] - 0.12, h[1] + 0.12, -0.12, 0.0, z + 0.74, z + 0.9, trim)
                box(h[0], h[1], -0.04, 0.0, z + 0.25, z + 0.6, trim)
            box(ox, ox + W, -0.2, 0.0, z + 4.12, z + 4.34, trim)
        for x in (ox, ox + W / 2):
            for z in (oz, oz + fh):
                box(x - 0.42, x + 0.42, -0.14, 0.0, z + 0.05, z + 4.12, wall)
    periodic(b)


def shops():
    """The street floor: a lit shop, a noren, a steel shutter, a drinks machine, boxes of light without a word."""
    W, H = Cell.W, Cell.H
    wall, alu = mosaic('wall', (204, 197, 185), tint=0.0), m_plain('alu', (170, 168, 160), rough=0.35, metal=0.5, noise=0.0)
    lit = lit_glass(137, [(0.34, 0.32, 0.26), (0.28, 0.2, 0.1), (0.22, 0.22, 0.2)])
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.0, win=0.8) for i, c in enumerate([(236, 234, 224), (178, 44, 40), (40, 92, 64), (34, 62, 118), (232, 176, 52)])]
    noren, wood = m_plain('noren', (38, 54, 92), rough=0.95, noise=0.06), m_plain('wood', (112, 80, 56), rough=0.8, noise=0.1)
    steel = shutter_steel((164, 162, 154))

    def b(ox, oz):
        bays = [(ox + 0.3, ox + 3.7), (ox + 4.2, ox + 5.9), (ox + 6.2, ox + 7.75)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.04, oz + 2.75) for a, c in bays], wall)
        for a, c in bays:
            reveal(a, c, oz + 0.04, oz + 2.75, 0.3, wall)
        window(*bays[0], oz + 0.04, oz + 2.75, lit[0], alu, depth=0.2, mullions=(4, 1), transom=0.8)
        window(*bays[1], oz + 0.04, oz + 2.75, lit[1], wood, depth=0.28, mullions=(3, 1), transom=0.72, fw=0.07)
        for k in range(4):
            box(bays[1][0] + 0.06 + k * 0.4, bays[1][0] + 0.44 + k * 0.4, 0.02 + 0.01 * (k % 2), 0.06, oz + 1.85, oz + 2.6, noren)
        a, c = bays[2]
        quad((a, 0.24, oz), (c, 0.24, oz), (c, 0.24, oz + 2.75), (a, 0.24, oz + 2.75), steel)
        box(a + 0.15, a + 0.85, -0.5, 0.22, oz + 0.05, oz + 1.8, signs[0])
        for k in range(3):
            box(a + 0.22, a + 0.78, -0.52, -0.5, oz + 0.9 + k * 0.28, oz + 1.08 + k * 0.28, signs[(1, 4, 3)[k]])
        board(ox + 0.2, ox + 3.8, oz + 2.95, oz + 3.65, 0.3, signs[2], signs[0], 7)
        board(ox + 4.1, ox + 5.98, oz + 2.9, oz + 3.5, 0.18, wood, signs[0], 4)
        board(ox + 6.1, ox + 7.85, oz + 2.95, oz + 3.7, 0.26, signs[1], signs[4], 4)
        box(ox, ox + W, -0.08, 0.0, oz + H - 0.3, oz + H - 0.12, alu)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('japan_mansion', mansion, 'facade', 8.0, 5.8, 2),
    ('japan_zakkyo', zakkyo, 'facade', 8.0, 6.4, 2),
    ('japan_office', office, 'facade', 8.0, 6.8, 2),
    ('japan_house', house, 'facade', 8.0, 5.6, 2),
    ('japan_machiya', machiya, 'facade', 8.0, 5.4, 2),
    ('japan_civic', civic, 'facade', 8.0, 9.0, 2),
    ('japan_shops', shops, 'ground', 8.0, 4.2, 1),
    ('japan_kawara', lambda: sheet(clay('tiles', pan=0.27, course_=0.24, wave=1.0, moss=0.16, seed=138, colour=(196, 197, 198))), 'roof', 5.4, 4.8, 0),
]
