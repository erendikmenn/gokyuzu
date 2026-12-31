"""The building set of Hong Kong, Macau and the Pearl River (world map: src/maps/world/city-regions.js 'hongkong').

Eight cells, in the order of the runtime's regional slots: the balconied shop houses after the war, composite blocks of
the 1960s, public estates, private towers with bay windows, three-storey village houses, the colonial arcade, a street
floor under sign boxes, and patched concrete decks.
"""
import random

from facade_kit import (Cell, box, quad, wall_with_holes, reveal, periodic, m_plain, m_stone, m_stucco, m_corrugated)
import photo
from america import lit_glass, shutter_steel
from asia import mosaic, aircon, on_shelf, sliding, blinds_in, pipes, board
from central import blinds, course, rails
from italy import arch, glass, pick, window


def tong_lau():
    """1945-65, Sham Shui Po, Yau Ma Tei, Wan Chai: balconies closed with all kinds of windows, cages, washing, drains."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (226, 218, 200), dirt=0.3), m_plain('slab', (214, 206, 190), rough=0.9, tint=0.8, noise=0.1)
    green, alu = m_plain('green', (74, 108, 92), rough=0.6, noise=0.05), m_plain('alu', (162, 160, 152), rough=0.4, metal=0.4, noise=0.0)
    drain, unit = m_plain('drain', (138, 130, 118), rough=0.8, noise=0.12), aircon()
    cloth = [m_plain(f'cloth{i}', c, rough=0.95, noise=0.04) for i, c in enumerate([(168, 108, 100), (112, 128, 152), (222, 218, 208), (190, 172, 134)])]
    gl = glass(141)

    def b(ox, oz):
        rnd = random.Random(141)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.25, ox + 3.75, z + 1.0, z + 2.6), (ox + 4.25, ox + 5.35, z + 0.95, z + 2.4), (ox + 6.0, ox + 7.5, z + 0.95, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.16, wall)
            sliding(holes[0], gl, green if f else alu, rnd, leaves=5, transom=0.7)
            sliding(holes[1], gl, alu, rnd, leaves=2, transom=0.72)
            sliding(holes[2], gl, green, rnd, leaves=3, transom=0.72)
            box(ox + 0.1, ox + 3.9, -0.32, 0.0, z - 0.1, z + 0.08, slab)
            box(ox + 0.16, ox + 3.84, -0.26, 0.0, z + 0.08, z + 0.92, wall)
            box(ox + 0.1, ox + 3.9, -0.3, 0.0, z + 0.92, z + 1.0, slab)
            # A steel cage before one window, shelves with units before the others.
            rails(ox + 5.9, ox + 7.6, z + 0.8, -0.5, alu, h=1.5, step=0.17)
            box(ox + 5.88, ox + 7.62, -0.52, 0.0, z + 0.74, z + 0.8, alu)
            box(ox + 5.86, ox + 7.64, -0.56, 0.0, z + 2.42, z + 2.48, slab)
            on_shelf(ox + 4.4, z + 0.4, unit, drain)
            for k in range(4 if f else 3):
                x = ox + (4.2 + 0.3 * k if f else 6.05 + 0.45 * k)
                box(x, x + 0.26, -0.62 - 0.02 * k, -0.6 - 0.02 * k, z + 1.45 + 0.08 * (k % 2), z + 2.15, cloth[(k + f) % 4])
        pipes([ox + 5.62, ox + 5.76], oz, oz + H, drain, r=0.055)
        pipes([ox + 7.82], oz, oz + H, drain, r=0.07)
    periodic(b)


def composite():
    """1955-80, Nathan Road, Mong Kok, North Point: mosaic bands, steel windows in rows, a unit in every one."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, fin = mosaic('wall', (222, 214, 200), size=0.06, var=0.1), m_plain('fin', (216, 210, 198), rough=0.85, tint=0.7, noise=0.08)
    frame, drain = m_plain('frame', (122, 124, 120), rough=0.5, metal=0.3, noise=0.0), m_plain('drain', (146, 138, 126), rough=0.8, noise=0.12)
    roll, unit, gl = [blinds()], aircon(), glass(142)

    def b(ox, oz):
        rnd = random.Random(142)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + x, ox + x + 1.45, z + 0.95, z + 2.4) for x in (0.45, 2.2, 4.4, 6.15)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.14, wall)
                sliding(h, gl, frame, rnd, leaves=3, transom=0.72)
            blinds_in(holes, (0.0, 0.5, 0.0, 0.3) if f else (0.35, 0.0, 0.0, 0.6), roll)
            for k, x in enumerate((0.6, 2.7, 4.5, 6.5)):
                if (k + f) % 3 != 1:
                    on_shelf(ox + x, z + 0.36, unit, drain)
            box(ox, ox + W, -0.4, 0.0, z + 2.5, z + 2.6, fin)
        for x in (ox, ox + W / 2):
            box(x - 0.09, x + 0.09, -0.42, 0.0, oz, oz + H, fin)
        pipes([ox + 7.8], oz, oz + H, drain, r=0.05)
    periodic(b)


def estate():
    """Public estates since 1970, Sha Tin, Kwun Tong, Tuen Mun: pale paint with a stripe of colour, small windows, poles."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stripe = m_stucco('wall', (234, 230, 220), tint=0.35, grain=0.04, dirt=0.16), m_plain('stripe', (232, 228, 220), rough=0.85, tint=1.0, noise=0.04)
    frame, drain = m_plain('frame', (164, 164, 158), rough=0.45, metal=0.3, noise=0.0), m_plain('drain', (198, 192, 180), rough=0.8, tint=0.3, noise=0.08)
    unit, gl = aircon(), glass(143)
    cloth = [m_plain(f'cloth{i}', c, rough=0.95, noise=0.04) for i, c in enumerate([(182, 128, 118), (124, 138, 158), (226, 222, 212)])]

    def b(ox, oz):
        rnd = random.Random(143)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.45, ox + 1.75, z + 0.95, z + 2.2), (ox + 2.4, ox + 2.95, z + 1.35, z + 2.2), (ox + 4.45, ox + 5.75, z + 0.95, z + 2.2), (ox + 6.4, ox + 6.95, z + 1.35, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.13, wall)
                sliding(h, gl, frame, rnd, leaves=1 if i % 2 else 2, transom=None if i % 2 else 0.7)
            for i in range(2):
                on_shelf(ox + i * W / 2 + 0.7, z + 0.34, unit, drain)
            box(ox + 0.3, ox + 1.9, -0.36, 0.0, z + 2.3, z + 2.38, drain)
            box(ox + 4.3, ox + 5.9, -0.36, 0.0, z + 2.3, z + 2.38, drain)
            for k in range(3):
                x = ox + (0.55 if f else 4.55) + 0.42 * k
                box(x, x + 0.3, -0.6 - 0.02 * k, -0.58 - 0.02 * k, z + 1.3, z + 1.95 + 0.06 * (k % 2), cloth[(k + f) % 3])
        for i in range(2):
            box(ox + i * W / 2 + 3.2, ox + i * W / 2 + 3.95, -0.12, 0.0, oz, oz + H, stripe)
        pipes([ox + 2.1, ox + 6.1], oz, oz + H, drain, r=0.05)
    periodic(b)


def tower():
    """Private towers since 1980: small glazed tiles from white to rose, bay windows on a sill, tinted panes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = mosaic('wall', (232, 226, 215), size=0.07, var=0.05), m_plain('trim', (234, 230, 221), rough=0.6, tint=0.6, noise=0.03)
    frame, unit = m_plain('frame', (142, 142, 138), rough=0.35, metal=0.4, noise=0.0), aircon()
    louvre, gl = m_corrugated('louvre', (176, 174, 166), period=0.09, tint=0.2, rough=0.5, metal=0.2, axis='v'), glass(144)

    def b(ox, oz):
        rnd = random.Random(144)
        for f in range(2):
            z = oz + f * fh
            bays = [(ox + 0.5, ox + 2.6), (ox + 4.7, ox + 6.8)]
            small = [(ox + 3.05, ox + 3.65, z + 1.25, z + 2.3), (ox + 7.15, ox + 7.7, z + 1.25, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, small, wall)
            for h in small:
                reveal(*h, 0.12, wall)
                sliding(h, gl, frame, rnd, leaves=1)
            for a, c in bays:
                # The bay stands half a metre out over its own sill.
                box(a, c, -0.55, 0.0, z + 0.32, z + 0.8, trim)
                box(a, c, -0.55, 0.0, z + 2.34, z + 2.56, trim)
                for x in (a, c - 0.1):
                    box(x, x + 0.1, -0.54, 0.0, z + 0.8, z + 2.34, trim)
                sliding((a + 0.1, c - 0.1, z + 0.8, z + 2.34), gl, frame, rnd, leaves=3, transom=0.74, y=-0.54, depth=0.06)
            # The units hide behind louvres beside the small windows.
            for x in (2.95, 7.05):
                box(ox + x, ox + x + 0.78, -0.3, 0.0, z + 0.28, z + 0.98, louvre)
        box(ox + 3.95, ox + 4.05, -0.05, 0.0, oz, oz + H, trim)
    periodic(b)


def village():
    """New Territories, Lantau, Shenzhen's urban villages: 65 square metres on three floors, tiles, steel gates, a balcony."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = mosaic('wall', (234, 226, 212), size=0.08, var=0.06), m_plain('slab', (234, 230, 220), rough=0.8, tint=0.5)
    frame, steel = m_plain('frame', (98, 92, 84), rough=0.4, metal=0.4, noise=0.0), m_plain('steel', (188, 188, 182), rough=0.3, metal=0.6, noise=0.0)
    unit, gl = aircon(), glass(145)

    def b(ox, oz):
        rnd = random.Random(145)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 3.3, z + 0.1, z + 2.25), (ox + 4.75, ox + 6.05, z + 0.9, z + 2.2), (ox + 6.65, ox + 7.25, z + 1.3, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.13, wall)
                sliding(h, gl, frame, rnd, leaves=(4, 2, 1)[i], transom=0.75 if i == 1 else None)
            box(ox + 0.25, ox + 3.7, -1.15, 0.0, z - 0.14, z + 0.05, slab)
            rails(ox + 0.27, ox + 3.68, z + 0.05, -1.12, steel, h=1.0, step=0.16)
            box(ox + 4.6, ox + 7.4, -0.3, 0.0, z + 2.3, z + 2.4, slab)
            on_shelf(ox + 4.95, z + 0.3, unit, slab)
        pipes([ox + 4.2, ox + 7.7], oz, oz + H, slab)
    periodic(b)


def colonial():
    """Schools, courts, churches, government offices: a veranda of round arches in cream render and granite."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (236, 230, 214), dirt=0.12, tint=0.7)
    stone, frame = m_plain('stone', (232, 226, 212), rough=0.8, tint=0.3, noise=0.05), m_plain('frame', (76, 92, 80), rough=0.6, noise=0.03)
    shade, gl = m_plain('shade', (176, 168, 150), rough=0.9, noise=0.05), glass(146)

    def b(ox, oz):
        rnd = random.Random(146)
        for f in range(2):
            z = oz + f * fh
            for i in range(2):
                x = ox + i * W / 2
                x0, x1, top = x + 0.65, x + 3.35, z + 3.75
                wall_with_holes(x, x + W / 2, z, z + fh, [(x0, x1, z + 0.12, top)], wall)
                reveal(x0, x1, z + 0.12, top, 1.1, shade)
                arch(x0, x1, top - 1.35, wall, 0.45)
                quad((x0, 1.1, z), (x1, 1.1, z), (x1, 1.1, top), (x0, 1.1, top), shade)
                window(x0 + 0.65, x1 - 0.65, z + 0.2, z + 2.7, pick(gl, rnd), frame, depth=0.0, y=1.06, mullions=(2, 3), fw=0.07)
                for k in range(7):
                    a = x0 + 0.14 + k * 0.38
                    box(a, a + 0.15, 0.1, 0.25, z + 0.2, z + 0.92, stone)
                box(x0, x1, 0.05, 0.3, z + 0.92, z + 1.05, stone)
                box(x + 1.86, x + 2.14, -0.1, 0.0, top - 0.02, top + 0.36, stone)
                box(x - 0.3, x + 0.3, -0.12, 0.0, z + 0.1, z + 4.1, stone)
            course(ox, z + 4.12, 0.26, 0.24, stone)
    periodic(b)


def street():
    """The street floor: shops open to the pavement, roller doors, a gate to the stairs, sign boxes on top of each other."""
    W, H = Cell.W, Cell.H
    wall = m_stone('wall', (188, 180, 168), tint=0.0, block=(0.3, 0.3), rough=0.5, var=0.1, joint=0.012)
    alu, steel = m_plain('alu', (164, 162, 154), rough=0.35, metal=0.5, noise=0.0), shutter_steel((150, 152, 148))
    lit = lit_glass(147, [(0.42, 0.36, 0.24), (0.34, 0.36, 0.34), (0.4, 0.26, 0.12)])
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.0, win=0.9) for i, c in enumerate([(238, 232, 214), (188, 36, 36), (24, 116, 82), (236, 188, 40), (32, 74, 140)])]
    goods = [m_plain(f'goods{i}', c, rough=0.9, noise=0.1) for i, c in enumerate([(196, 88, 52), (112, 142, 66), (204, 176, 120)])]

    def b(ox, oz):
        bays = [(ox + 0.25, ox + 2.75), (ox + 2.95, ox + 3.75), (ox + 4.25, ox + 6.0), (ox + 6.2, ox + 7.75)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.03, oz + 2.8) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.03, oz + 2.8, 0.5, wall)
            if i == 3:
                quad((a, 0.16, oz), (c, 0.16, oz), (c, 0.16, oz + 2.8), (a, 0.16, oz + 2.8), steel)
            else:
                quad((a, 0.5, oz), (c, 0.5, oz), (c, 0.5, oz + 2.8), (a, 0.5, oz + 2.8), lit[i])
        for k in range(5):
            box(bays[0][0] + 0.1 + k * 0.46, bays[0][0] + 0.5 + k * 0.46, -0.3 + 0.02 * k, 0.4, oz + 0.05, oz + 0.62 + 0.1 * (k % 2), goods[k % 3])
        rails(bays[1][0], bays[1][1], oz + 0.03, 0.08, alu, h=2.7, step=0.13)
        window(*bays[2], oz + 0.03, oz + 2.8, lit[2], alu, depth=0.3, mullions=(2, 1), transom=0.78)
        for i, (a, c, z0, z1, out, face, ink) in enumerate(((0.15, 2.85, 2.95, 3.6, 0.42, 1, 3), (0.3, 2.6, 3.68, 4.25, 0.3, 0, 2), (4.15, 6.1, 2.95, 3.75, 0.38, 2, 0), (6.15, 7.85, 2.95, 3.5, 0.34, 3, 1), (6.3, 7.7, 3.58, 4.2, 0.46, 4, 0))):
            board(ox + a, ox + c, oz + z0, oz + z1, out, signs[face], signs[ink], 4 + i % 3)
        board(ox + 3.05, ox + 3.7, oz + 2.9, oz + 4.25, 0.9, signs[1], signs[0], 3, True)
    periodic(b)


def deck():
    """A concrete roof with its patches of bitumen and red waterproof paint."""
    W, H = Cell.W, Cell.H
    lay = m_stucco('lay', (204, 200, 190), tint=0.6, rough=0.95, grain=0.14, dirt=0.4, bump=0.15)
    seam, patch = m_plain('seam', (142, 138, 128), rough=0.95, noise=0.1, tint=0.3), m_plain('patch', (174, 168, 156), rough=0.9, noise=0.12, tint=0.5)
    quad((-W, -H, 0), (2 * W, -H, 0), (2 * W, 2 * H, 0), (-W, 2 * H, 0), lay)
    for k in range(-2, 5):
        box(k * W / 2 - 0.03, k * W / 2 + 0.03, -H, 2 * H, 0, 0.006, seam)
        box(-W, 2 * W, k * H / 2 - 0.03, k * H / 2 + 0.03, 0, 0.005, seam)
    for i in range(-1, 2):
        for j in range(-1, 2):
            box(i * W + 0.4, i * W + 1.9, j * H + 0.5, j * H + 2.1, 0, 0.004, patch)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('hongkong_tonglau', tong_lau, 'facade', 8.0, 6.2, 2),
    ('hongkong_composite', composite, 'facade', 8.0, 5.8, 2),
    ('hongkong_estate', estate, 'facade', 8.0, 5.5, 2),
    ('hongkong_tower', tower, 'facade', 8.0, 5.7, 2),
    ('hongkong_village', village, 'facade', 8.0, 5.5, 2),
    ('hongkong_colonial', colonial, 'facade', 8.0, 9.0, 2),
    ('hongkong_street', street, 'ground', 8.0, 4.4, 1),
    ('hongkong_deck', deck, 'roof', 5.6, 5.6, 0),
]
