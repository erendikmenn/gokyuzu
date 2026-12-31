"""The building set of South Korea (world map: src/maps/world/city-regions.js 'korea').

Eight cells, in the order of the runtime's regional slots: apartment slabs behind glazed balconies, brick villas of the
1980s, small shop buildings with a sign on every floor, granite offices, the hanok of the old quarters, granite public
buildings, a street floor, and flat roofs in green waterproof paint.
"""
import random

from facade_kit import (Cell, box, quad, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_stucco)
import photo
from america import lit_glass, shutter_steel
from asia import mosaic, aircon, on_shelf, sliding, blinds_in, pipes, board
from central import blinds, course, rails
from italy import glass, pick, window


def apartment():
    """Since 1978, Gangnam, Mapo, Haeundae: painted concrete, every balcony closed with white sashes, a stripe of colour."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stripe = m_stucco('wall', (236, 233, 225), tint=0.4, grain=0.03, dirt=0.12), m_plain('stripe', (232, 228, 220), rough=0.85, tint=1.0, noise=0.03)
    frame, slab = m_plain('frame', (222, 222, 216), rough=0.4, noise=0.0), m_plain('slab', (228, 224, 215), rough=0.85, tint=0.4, noise=0.05)
    unit, gl = aircon(), glass(161)

    def b(ox, oz):
        rnd = random.Random(161)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.2, ox + 3.75, z + 0.95, z + 2.45), (ox + 4.25, ox + 6.3, z + 0.95, z + 2.45), (ox + 6.85, ox + 7.5, z + 1.25, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.1, wall)
                sliding(h, gl, frame, rnd, leaves=(4, 3, 1)[i], transom=None if i == 2 else 0.74, depth=0.08)
            box(ox + 0.12, ox + 3.83, -0.12, 0.0, z - 0.09, z + 0.09, slab)
            box(ox + 4.17, ox + 6.38, -0.12, 0.0, z - 0.09, z + 0.09, slab)
            box(ox + 0.2, ox + 3.75, -0.05, 0.0, z + 0.86, z + 0.95, slab)
            on_shelf(ox + (4.5 if f else 5.4), z + 0.22, unit, slab)
        box(ox + 7.68, ox + 7.96, -0.14, 0.0, oz, oz + H, stripe)
        box(ox + 3.9, ox + 4.1, -0.1, 0.0, oz, oz + H, stripe)
    periodic(b)


def villa():
    """1980-2000, Mapo, Gwanak, Jungnang: three or four floors of red brick, granite sills, a stair behind tall panes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = m_brick('wall', (206, 190, 178), tint=1.0, var=0.16), m_plain('stone', (206, 202, 192), rough=0.8, tint=0.1, noise=0.08)
    frame, iron = m_plain('frame', (206, 206, 200), rough=0.4, noise=0.0), m_plain('iron', (150, 150, 144), rough=0.45, metal=0.4, noise=0.0)
    gas, unit, gl = m_plain('gas', (206, 174, 74), rough=0.6, noise=0.05), aircon(), glass(162)

    def b(ox, oz):
        rnd = random.Random(162)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.5, ox + 2.7, z + 0.95, z + 2.35), (ox + 4.3, ox + 5.5, z + 0.95, z + 2.35), (ox + 6.35, ox + 7.35, z + 0.35, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, wall)
                sliding(h, gl, frame, rnd, leaves=(3, 2, 2)[i], transom=0.5 if i == 2 else None)
                box(h[0] - 0.12, h[1] + 0.12, -0.09, 0.0, h[2] - 0.12, h[2], stone)
                if i < 2:
                    box(h[0] - 0.12, h[1] + 0.12, -0.05, 0.0, h[3], h[3] + 0.16, stone)
                    # Bars before the windows, on the lower floor only.
                    if f == 0:
                        rails(h[0], h[1], h[2] + 0.02, -0.07, iron, h=h[3] - h[2] - 0.06, step=0.14)
            on_shelf(ox + 3.05, z + 0.7, unit, iron)
            box(ox, ox + W, -0.06, 0.0, z - 0.1, z + 0.1, stone)
        pipes([ox + 3.88], oz, oz + H, gas, r=0.03)
        pipes([ox + 7.72], oz, oz + H, stone, r=0.055)
    periodic(b)


def shop_block():
    """Geunsaeng, 1975 until today: four to seven floors of tile or stone, bands of panes, a sign for every tenant."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, frame = mosaic('wall', (222, 214, 202), size=0.1, var=0.08), m_plain('frame', (104, 106, 104), rough=0.4, metal=0.3, noise=0.0)
    drain, unit, gl, roll = m_plain('drain', (150, 146, 136), rough=0.8, noise=0.1), aircon(), glass(163), [blinds()]
    faces = [m_plain(f'face{i}', c, rough=0.4, noise=0.0, win=0.8) for i, c in enumerate([(238, 236, 226), (196, 40, 40), (32, 88, 164), (244, 200, 52), (36, 128, 82)])]

    def b(ox, oz):
        rnd = random.Random(163)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.35, ox + 3.8, z + 1.15, z + 2.75), (ox + 4.2, ox + 6.6, z + 1.15, z + 2.75)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.13, wall)
                sliding(h, gl, frame, rnd, leaves=(4, 3)[i], transom=0.3)
            blinds_in(holes, (0.0, 0.4) if f else (0.5, 0.0), roll)
            # A long box above or below the panes, and a small one on edge at the corner.
            board(ox + 0.3, ox + 3.85, z + 0.2, z + 0.92, 0.22 + 0.04 * f, faces[(1, 2)[f]], faces[0], 6, seed=f)
            board(ox + 4.25, ox + 6.5, z + 0.28, z + 0.88, 0.18 + 0.03 * f, faces[(3, 0)[f]], faces[(2, 4)[f]], 4, seed=f)
            board(ox + 6.95, ox + 7.6, z + 0.5, z + 2.9, 0.7 - 0.05 * f, faces[(4, 1)[f]], faces[0], 4, True, seed=f)
            on_shelf(ox + 5.0, z + 2.86, unit, drain, w=0.62)
        pipes([ox + 7.82], oz, oz + H, drain)
    periodic(b)


def office():
    """1970-2005, Jongno, Yeouido, Teheran-ro: grey and rose granite in slabs, square dark windows, a deep sill."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (218, 212, 203), tint=1.0, rough=0.55, block=(1.0, 0.6), joint=0.012, var=0.07)
    frame, fin, gl = m_plain('frame', (70, 74, 76), rough=0.35, metal=0.4, noise=0.0), m_plain('fin', (206, 202, 193), rough=0.6, tint=0.8, noise=0.04), glass(164)
    roll = [blinds()]

    def b(ox, oz):
        rnd = random.Random(164)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.4 + 2.0 * k, ox + 1.8 + 2.0 * k, z + 0.95, z + 2.85) for k in range(4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.24, wall)
                window(*h, pick(gl, rnd), frame, depth=0.24, mullions=(1, 1), transom=0.76)
                box(h[0] - 0.06, h[1] + 0.06, -0.08, 0.0, h[2] - 0.1, h[2], fin)
            blinds_in(holes, (0.0, 0.3, 0.0, 0.55) if f else (0.4, 0.0, 0.0, 0.2), roll, y=0.12)
        for k in range(4):
            box(ox + 2.0 * k - 0.14, ox + 2.0 * k + 0.14, -0.16, 0.0, oz, oz + H, fin)
    periodic(b)


def hanok():
    """Bukchon, Seochon, Jeonju, Gyeongju: posts and beams, white render, paper lattices, a foot of grey brick and stone."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    lime, wood = photo.plaster('lime', (238, 233, 220), dirt=0.1, tint=0.5), m_plain('wood', (122, 86, 60), rough=0.8, tint=0.5, noise=0.16)
    foot = m_brick('foot', (142, 140, 136), mortar=(0.78, 0.77, 0.73), tint=0.1, brick=(0.24, 0.09), var=0.1)
    paper, dark = m_plain('paper', (232, 222, 196), rough=0.95, noise=0.03, win=0.6), m_plain('dark', (92, 64, 46), rough=0.85, noise=0.1)

    def b(ox, oz):
        for f in range(2):
            z = oz + f * fh
            doors = [(ox + 0.35, ox + 1.9, z + 0.5, z + 2.3), (ox + 2.1, ox + 3.65, z + 0.5, z + 2.3), (ox + 4.7, ox + 5.9, z + 1.05, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, doors, lime)
            for x0, x1, z0, z1 in doors:
                reveal(x0, x1, z0, z1, 0.1, dark)
                quad((x0, 0.1, z0), (x1, 0.1, z0), (x1, 0.1, z1), (x0, 0.1, z1), paper)
                n, m = round((x1 - x0) / 0.2), round((z1 - z0) / 0.24)
                for k in range(n + 1):
                    x = x0 + k * (x1 - x0) / n
                    box(x - (0.05 if k in (0, n, n // 2) else 0.014), x + (0.05 if k in (0, n, n // 2) else 0.014), 0.04, 0.09, z0, z1, dark)
                for k in range(m + 1):
                    y = z0 + k * (z1 - z0) / m
                    box(x0, x1, 0.05, 0.085, y - 0.014, y + 0.014, dark)
            # Brick under the small window and in the last bay, plain render above it.
            for x0, x1 in ((ox + 4.12, ox + 6.38), (ox + 6.62, ox + 7.88)):
                box(x0, x1, -0.05, 0.0, z + 0.32, z + 0.98, foot)
            box(ox, ox + W, -0.09, 0.0, z + 0.02, z + 0.3, foot)
            for zz, h in ((z + 0.3, 0.14), (z + 2.36, 0.2), (z + fh - 0.12, 0.12)):
                box(ox, ox + W, -0.08, 0.0, zz, zz + h, wood)
            for x in (0.0, 2.0, 4.0, 6.5):
                box(ox + x - 0.12, ox + x + 0.12, -0.11, 0.0, z + 0.3, z + fh, wood)
            # Rafter ends below the eaves.
            for k in range(20):
                box(ox + k * 0.4 + 0.1, ox + k * 0.4 + 0.24, -0.3, 0.0, z + 2.64, z + 2.76, wood)
    periodic(b)


def civic():
    """City Hall of 1926, the Bank of Korea, universities, ministries: pale granite, tall windows, flat pilasters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (226, 221, 211), tint=0.6, rough=0.75, block=(1.2, 0.5), joint=0.014, var=0.06)
    trim, frame, gl = m_plain('trim', (232, 228, 219), rough=0.75, tint=0.4, noise=0.05), m_plain('frame', (92, 98, 98), rough=0.5, metal=0.2, noise=0.0), glass(166)

    def b(ox, oz):
        rnd = random.Random(166)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + i * W / 2 + 0.95, ox + i * W / 2 + 3.05, z + 0.85, z + 3.5) for i in range(2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.38, trim)
                window(*h, pick(gl, rnd), frame, depth=0.38, mullions=(3, 4), fw=0.055)
                box(h[0] - 0.16, h[1] + 0.16, -0.13, 0.0, h[2] - 0.18, h[2], trim)
                box(h[0] - 0.16, h[1] + 0.16, -0.08, 0.0, h[3], h[3] + 0.26, trim)
            course(ox, z + 4.08, 0.28, 0.24, trim)
            for x in (ox, ox + W / 2):
                box(x - 0.45, x + 0.45, -0.15, 0.0, z + 0.05, z + 4.06, trim)
    periodic(b)


def shops():
    """The street floor: clear panes, a roller door, a folding table outside, wide boxes of light."""
    W, H = Cell.W, Cell.H
    wall, alu = m_stone('wall', (168, 164, 158), tint=0.0, block=(0.6, 0.3), rough=0.5, var=0.08, joint=0.01), m_plain('alu', (176, 176, 170), rough=0.35, metal=0.5, noise=0.0)
    lit, steel = lit_glass(167, [(0.42, 0.41, 0.36), (0.4, 0.3, 0.16), (0.32, 0.36, 0.38)]), shutter_steel((176, 178, 176))
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.0, win=0.9) for i, c in enumerate([(240, 238, 228), (206, 44, 40), (28, 92, 172), (246, 204, 56), (40, 136, 84)])]

    def b(ox, oz):
        bays = [(ox + 0.2, ox + 3.75), (ox + 4.25, ox + 6.0), (ox + 6.25, ox + 7.75)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.03, oz + 2.8) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.03, oz + 2.8, 0.3, wall)
            if i < 2:
                window(a, c, oz + 0.03, oz + 2.8, lit[i], alu, depth=0.22, mullions=((4, 1), (2, 1))[i], transom=0.8)
        a, c = bays[2]
        quad((a, 0.24, oz), (c, 0.24, oz), (c, 0.24, oz + 2.8), (a, 0.24, oz + 2.8), steel)
        # Film with a band of colour across the panes.
        box(bays[0][0] + 0.06, bays[0][1] - 0.06, 0.12, 0.17, oz + 0.9, oz + 1.12, signs[2])
        for k in range(2):
            x = ox + 4.4 + 0.75 * k
            box(x, x + 0.6, -0.5, 0.1, oz + 0.68, oz + 0.74, signs[1])
            box(x + 0.25, x + 0.33, -0.24, -0.16, oz + 0.03, oz + 0.68, alu)
        board(ox + 0.1, ox + 3.9, oz + 2.92, oz + 3.82, 0.3, signs[0], signs[1], 6)
        board(ox + 4.1, ox + 6.1, oz + 2.92, oz + 3.7, 0.24, signs[3], signs[2], 4)
        board(ox + 6.2, ox + 7.9, oz + 2.92, oz + 3.76, 0.34, signs[4], signs[0], 4)
        box(ox, ox + W, -0.08, 0.0, oz + H - 0.26, oz + H - 0.1, alu)
    periodic(b)


def deck():
    """Waterproof paint on a flat roof: lanes of the roller, worn patches, seams between the slabs. Its green is a tint."""
    W, H = Cell.W, Cell.H
    lay = m_stucco('lay', (206, 206, 200), tint=1.0, rough=0.85, grain=0.12, dirt=0.35, bump=0.12)
    seam, bare = m_plain('seam', (164, 164, 158), rough=0.9, noise=0.1, tint=0.7), m_plain('bare', (176, 174, 168), rough=0.95, noise=0.16, tint=0.45)
    quad((-W, -H, 0), (2 * W, -H, 0), (2 * W, 2 * H, 0), (-W, 2 * H, 0), lay)
    for k in range(-2, 5):
        box(k * W / 2 - 0.025, k * W / 2 + 0.025, -H, 2 * H, 0, 0.006, seam)
        box(-W, 2 * W, k * H / 2 - 0.025, k * H / 2 + 0.025, 0, 0.005, seam)
    for i in range(-1, 2):
        for j in range(-1, 2):
            for x, y, w, h in ((0.5, 0.7, 1.1, 0.5), (3.6, 3.4, 0.7, 1.3), (1.7, 4.2, 0.9, 0.35)):
                box(i * W + x, i * W + x + w, j * H + y, j * H + y + h, 0, 0.004, bare)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('korea_apartment', apartment, 'facade', 8.0, 5.6, 2),
    ('korea_villa', villa, 'facade', 8.0, 5.6, 2),
    ('korea_shopblock', shop_block, 'facade', 8.0, 6.8, 2),
    ('korea_office', office, 'facade', 8.0, 7.2, 2),
    ('korea_hanok', hanok, 'facade', 8.0, 5.8, 2),
    ('korea_civic', civic, 'facade', 8.0, 9.0, 2),
    ('korea_shops', shops, 'ground', 8.0, 4.2, 1),
    ('korea_deck', deck, 'roof', 5.6, 5.6, 0),
]
