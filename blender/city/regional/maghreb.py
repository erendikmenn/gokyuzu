"""The building set of the Maghreb (world map: src/maps/world/city-regions.js 'maghreb'): Morocco, Algeria, Tunisia, Libya.

Eight cells, in the order of the runtime's regional slots: the white French fronts of Algiers, Tunis and Oran, limewash
and studded doors of the medinas, Casablanca between the wars, flats since 1970, the red earth of Marrakesh, horseshoe
arcades of stone and glazed tile.
"""
import math
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_siding,
                        m_corrugated)
import photo
from america import awning, letters, lit_glass, rail
from italy import glass, pick, shutters, surround, window
from africa import (blind, claustra, cloth, cooler, coolers, deck_roof, dish, grille, horseshoe, horseshoe_ring, iron,
                    washing)


def blue_leaves(value=(48, 92, 132)):
    return m_siding('leaf', value, board=0.085, tint=0.0, rough=0.65, shadow=0.5)


def front():
    """Algiers, Oran, Tunis, Tangier, 1870-1930: white render, tall blue shutters, a balcony at every window, dentils."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (238, 234, 224), dirt=0.2), m_plain('trim', (240, 237, 228), rough=0.85, noise=0.07, tint=0.6)
    leaf, stile, metal = blue_leaves(), m_plain('stile', (42, 82, 120), noise=0.04), iron((40, 62, 84))
    frame, parts = m_plain('frame', (222, 220, 210), noise=0.02), coolers()
    gl = glass(211)

    def b(ox, oz):
        rnd = random.Random(211)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 1.35 + i * W / 2, ox + 2.45 + i * W / 2, z + 0.18, z + 2.7) for i in range(2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.24, trim)
                window(*h, pick(gl, rnd), frame, depth=0.24, mullions=(2, 1), transom=0.76, fw=0.06)
                shutters(*h, ('open', 'half', 'closed', 'open')[2 * f + i], leaf, stile)
                box(h[0] - 0.12, h[1] + 0.12, -0.12, 0.0, h[3] + 0.06, h[3] + 0.18, trim)
                box(h[0] - 0.2, h[1] + 0.2, -0.24, 0.0, h[3] + 0.18, h[3] + 0.27, trim)
                a, c = h[0] - 0.72, h[1] + 0.72
                box(a, c, -0.8, 0.0, z + 0.02, z + 0.16, trim)
                for x in (a + 0.14, c - 0.3):
                    prism([(x, z + 0.02), (x + 0.16, z + 0.02), (x + 0.16, z - 0.36), (x, z - 0.36)], -0.28, 0.0, trim)
                    box(x + 0.01, x + 0.15, -0.6, -0.28, z - 0.14, z + 0.02, trim)
                rail(a, c, z + 0.16, -0.76, metal, h=0.9, step=0.12)
            box(ox, ox + W, -0.06, 0.0, z + fh - 0.12, z + fh - 0.02, trim)
        for x in (ox, ox + W / 2):
            box(x - 0.2, x + 0.2, -0.07, 0.0, oz + 0.1, oz + H - 0.16, trim)
        cooler(ox + 3.0, oz + fh + 1.1, parts, w=0.66)
    periodic(b)


def medina():
    """The old towns from Rabat to Tripoli: thick white limewash that rounds every edge, few and small openings with
    bellied blue grilles, a studded door in a stone arch, a jettied room on struts."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (240, 237, 228), dirt=0.22), m_plain('stone', (206, 184, 146), rough=0.9, noise=0.14, tint=0.1)
    blue, dark, metal = m_plain('blue', (44, 104, 150), rough=0.6, noise=0.12), m_plain('dark', (46, 38, 34), rough=0.9), iron((48, 96, 138))
    wood = m_plain('wood', (110, 80, 54), rough=0.8, noise=0.12)
    gl = glass(212)

    def b(ox, oz):
        rnd = random.Random(212)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 5.0, ox + 5.7, z + 1.15, z + 2.15), (ox + 6.6, ox + 7.1, z + 1.5, z + 2.1)]
            if f == 0:
                holes.append((ox + 1.05, ox + 2.65, z + 0.03, z + 2.45))
            else:
                holes.append((ox + 1.4, ox + 2.35, z + 1.0, z + 2.2))
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                if i == 2 and f == 0:
                    c = (h[0] + h[1]) / 2
                    horseshoe(c, 0.62, h[2], h[3] - 0.8, 0.8, stone, 0.2)
                    horseshoe_ring(c, h[3] - 0.8, 0.8, stone, w=0.2, other=dark)
                    for a in (h[0] - 0.2, h[1]):
                        box(a, a + 0.2, -0.04, 0.0, h[2], h[3] - 1.2, stone)
                    quad((h[0], 0.2, h[2]), (h[1], 0.2, h[2]), (h[1], 0.2, h[3]), (h[0], 0.2, h[3]), blue)
                    for k in range(6):
                        for j in range(9):
                            x, q = h[0] + 0.24 + k * 0.224, h[2] + 0.18 + j * 0.23
                            box(x - 0.022, x + 0.022, 0.175, 0.2, q - 0.022, q + 0.022, dark)
                    box(c - 0.012, c + 0.012, 0.17, 0.198, h[2], h[3], dark)
                    continue
                reveal(*h, 0.32, wall)
                window(*h, pick(gl, rnd), blue, depth=0.3, mullions=(2 if i != 1 else 1, 2), fw=0.06)
                if i != 1:
                    grille(h[0] - 0.06, h[1] + 0.06, h[2] - 0.05, h[3] + 0.05, -0.16, metal, step=0.12, bars=4)
                    for q in (h[2] - 0.05, h[3] + 0.02):
                        box(h[0] - 0.06, h[1] + 0.06, -0.14, 0.0, q, q + 0.03, metal)
                else:
                    grille(*h, 0.02, metal, step=0.14)
        # The projecting room over the lane.
        z = oz + fh
        a, c = ox + 0.45, ox + 3.3
        hole = (a + 0.85, a + 2.0, z + 0.75, z + 2.15)
        wall_with_holes(a, c, z + 0.12, z + 2.72, [hole], wall, y=-0.6)
        for x in (a, c):
            quad((x, -0.6, z + 0.12), (x, 0, z + 0.12), (x, 0, z + 2.72), (x, -0.6, z + 2.72), wall)
        reveal(*hole, 0.16, wall, y=-0.6)
        window(*hole, pick(gl, rnd), blue, depth=0.16, y=-0.6, mullions=(3, 2), fw=0.06)
        box(a - 0.08, c + 0.08, -0.7, 0.0, z + 2.72, z + 2.84, stone)
        for k in range(6):
            x = a + 0.05 + k * 0.52
            box(x, x + 0.13, -0.68, 0.0, z - 0.03, z + 0.12, wood)
        for a, c in ((0.0, 1.22), (2.48, W)):   # the door cuts it
            box(ox + a, ox + c, -0.02, 0.0, oz, oz + 0.62, stone)
    periodic(b)


def deco():
    """Casablanca, 1920-50, and the centres built with it: white cement, balconies with rounded ends and three thin
    lines, zellij under the cornice, metal windows in bands."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (240, 236, 226), dirt=0.2), m_plain('trim', (242, 239, 230), rough=0.8, noise=0.06, tint=0.6)
    tile = [m_plain(f'tile{i}', c, rough=0.3, noise=0.08) for i, c in enumerate([(40, 110, 92), (44, 80, 136), (206, 168, 84)])]
    frame, metal, parts = m_plain('frame', (96, 88, 74), rough=0.5, noise=0.03), iron(), coolers()
    roll = m_plain('roll', (204, 190, 158), rough=0.9, noise=0.08)
    gl = glass(213)

    def b(ox, oz):
        rnd = random.Random(213)
        for f in range(2):
            z = oz + f * fh
            log, side = (ox + 0.75, ox + 3.35, z + 0.14, z + 2.5), [(ox + 4.65, ox + 6.05, z + 0.95, z + 2.5), (ox + 6.75, ox + 7.35, z + 0.95, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *side], wall)
            reveal(*log, 0.6, wall)
            window(*log, pick(gl, rnd), frame, depth=0.6, mullions=(4, 1), transom=0.78, fw=0.055)
            blind(log[0], log[1], log[2], log[3], (0.3, 0.55)[f], roll, y=0.42)
            for i, h in enumerate(side):
                reveal(*h, 0.16, trim)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(3 - 2 * i, 3), fw=0.045)
                box(h[0] - 0.1, h[1] + 0.1, -0.1, 0.0, h[2] - 0.12, h[2], trim)
            # Balcony whose front turns back to the wall in a quarter circle.
            x0, x1, r, y = ox + 0.35, ox + 3.75, 0.55, -0.95
            path = [(x0, 0.0), *[(x0 + r - r * math.cos(k * math.pi / 8), y + r - r * math.sin(k * math.pi / 8)) for k in range(5)]]
            path += [(x0 + x1 - p, q) for p, q in reversed(path)]
            for lo, hi, m, grow in ((-0.08, 0.1, trim, 0.05), (0.1, 0.78, wall, 0.0), (0.78, 0.86, trim, 0.04)):
                for (a, p), (c, q) in zip(path, path[1:]):
                    quad((a, p - grow, z + lo), (c, q - grow, z + lo), (c, q - grow, z + hi), (a, p - grow, z + hi), m)
            for h in (0.25, 0.42, 0.59):
                box(x0 + r, x1 - r, y - 0.03, y, z + h, z + h + 0.045, trim)
            box(x0 + 0.1, x1 - 0.1, y + 0.05, 0.0, z - 0.1, z - 0.08, trim)
            for h in (0.96, 1.05):
                box(x0 + 0.3, x1 - 0.3, y + 0.03, y + 0.055, z + h, z + h + 0.02, metal)
            box(ox + 4.35, ox + 7.65, -0.05, 0.0, z + 2.6, z + 2.68, trim)
        for k in range(20):   # zellij frieze: stars read as lozenges from here
            a = ox + 0.02 + k * W / 20
            for j in range(2):
                q = oz + H - 0.42 + j * 0.17
                prism([(a, q + 0.08), (a + 0.19, q - 0.01), (a + 0.38, q + 0.08), (a + 0.19, q + 0.17)], -0.018 - 0.002 * ((k + j) % 3), 0.0, tile[(k + 2 * j) % 3])
        for x in (ox + 4.05, ox + 7.8):
            for k in range(2):
                box(x + k * 0.13, x + 0.08 + k * 0.13, -0.07, 0.0, oz + 0.2, oz + H - 0.55, trim)
        cooler(ox + 5.0, oz + 0.22, parts)
    periodic(b)


def flats():
    """Since 1970, from Agadir to Benghazi: cream render over hollow brick, sunk balconies with iron rails, coloured
    awnings, roller blinds, a dish on every flat."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (232, 224, 206), dirt=0.22), m_plain('trim', (238, 232, 218), rough=0.85, noise=0.06, tint=0.4)
    raw = m_brick('raw', (196, 124, 90), mortar=(0.6, 0.54, 0.46), tint=0.1, brick=(0.3, 0.2), var=0.14)
    frame, metal, parts = m_plain('frame', (178, 172, 158), rough=0.5, noise=0.02), iron((66, 72, 70)), coolers()
    roll, line, white = m_plain('roll', (212, 202, 178), rough=0.8, noise=0.05), cloth(), m_plain('white', (230, 228, 222), noise=0.04)
    cloths = [m_plain('sun0', (196, 98, 52), rough=0.95, noise=0.1), m_plain('sun1', (70, 118, 92), rough=0.95, noise=0.1)]
    gl = glass(214)

    def b(ox, oz):
        rnd = random.Random(214)
        for f in range(2):
            z = oz + f * fh
            log, small = (ox + 0.5, ox + 3.5, z + 0.1, z + 2.6), [(ox + 4.8, ox + 5.9, z + 0.95, z + 2.25), (ox + 6.75, ox + 7.3, z + 1.45, z + 2.25)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *small], wall)
            reveal(*log, 0.9, wall)
            quad((log[0], 0.9, log[2]), (log[1], 0.9, log[2]), (log[1], 0.9, log[3]), (log[0], 0.9, log[3]), wall)
            window(ox + 0.9, ox + 2.5, z + 0.12, z + 2.25, pick(gl, rnd), frame, depth=0.05, y=0.82, mullions=(2, 1), fw=0.06)
            blind(ox + 0.9, ox + 2.5, z + 0.12, z + 2.25, (0.6, 0.0)[f], roll, y=0.8)
            box(ox + 0.4, ox + 3.6, -0.3, 0.9, z - 0.06, z + 0.1, trim)
            rail(ox + 0.42, ox + 3.58, z + 0.1, -0.27, metal, h=0.95, step=0.13)
            if f:
                awning(ox + 0.5, ox + 3.5, z + 2.6, z + 1.95, 0.85, cloths[0])
            else:
                washing(ox + 0.6, ox + 3.4, z + 1.05, -0.33, line, rnd)
            for i, h in enumerate(small):
                reveal(*h, 0.16, trim)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(2 - i, 1), fw=0.055)
                blind(*h, (0.4, 0.0, 1.0, 0.0)[2 * f + i], roll)
                box(h[0] - 0.12, h[1] + 0.12, -0.1, 0.0, h[2] - 0.1, h[2], trim)
            grille(small[0][0] - 0.04, small[0][1] + 0.04, small[0][2], small[0][3], -0.08, metal, step=0.16, bars=3)
            box(ox, ox + W, -0.04, 0.0, z + fh - 0.16, z + fh - 0.05, trim)
        box(ox + 4.25, ox + 4.6, -0.035, 0.0, oz, oz + H - 0.18, trim)
        prism([(ox + 6.3, oz + 0.05), (ox + 7.7, oz + 0.05), (ox + 7.62, oz + 0.45), (ox + 7.2, oz + 0.5), (ox + 7.05, oz + 0.75), (ox + 6.6, oz + 0.7), (ox + 6.42, oz + 0.35)], -0.004, 0.0, raw)
        cooler(ox + 5.0, oz + fh + 0.3, parts)
        dish(ox + 6.45, oz + 1.7, white, metal)
        dish(ox + 6.5, oz + fh + 0.7, white, metal, r=0.32)
    periodic(b)


def earth():
    """Marrakesh, the valleys of the Atlas, Ghardaia: pise and render in the colour of the ground, putlog holes, iron
    grilles in small windows, a patterned brick cresting."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, edge = photo.plaster('wall', (218, 170, 136), dirt=0.24), m_plain('edge', (222, 178, 146), rough=0.95, noise=0.12, tint=0.8)
    pale, dark = m_plain('pale', (236, 226, 206), rough=0.9, noise=0.08, tint=0.1), m_plain('dark', (64, 42, 32), rough=0.95)
    metal, frame = iron((48, 42, 38)), m_plain('frame', (104, 70, 46), rough=0.7, noise=0.1)
    gl = glass(215)

    def b(ox, oz):
        rnd = random.Random(215)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 1.1, ox + 2.1, z + 0.95, z + 2.15), (ox + 3.0, ox + 3.45, z + 1.45, z + 2.1), (ox + 5.2, ox + 6.4, z + (0.12 if f else 0.95), z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.28, wall)
                window(*h, pick(gl, rnd), frame, depth=0.28, mullions=(1 if i == 1 else 2, 2), fw=0.065)
                grille(*h, 0.0 if i == 1 else -0.06, metal, step=0.14, bars=3)
                if i != 1:
                    surround(*h, pale, w=0.1, out=0.02, sill=False)
            if f:
                box(ox + 4.95, ox + 6.65, -0.5, 0.0, z - 0.03, z + 0.1, edge)
                rail(ox + 4.95, ox + 6.65, z + 0.1, -0.47, metal, h=0.85, step=0.13)
            for k in range(5):
                for j in range(2):
                    x, q = ox + 0.45 + k * 1.62, z + 0.42 + j * 2.02
                    box(x, x + 0.09, -0.004, 0.0, q, q + 0.09, dark)
            box(ox, ox + W, -0.03, 0.0, z + 2.62, z + 2.68, edge)
        for k in range(26):   # sawtooth bricks under the coping
            a = ox + 0.02 + k * W / 26
            prism([(a, oz + H - 0.2), (a + 0.14, oz + H - 0.06), (a + 0.28, oz + H - 0.2)], -0.06, 0.0, edge)
        box(ox, ox + W, -0.09, 0.0, oz + H - 0.055, oz + H + 0.02, edge)
    periodic(b)


def moorish():
    """Post offices, prefectures and mosques, 1900 until now: white walls and dressed stone, horseshoe arches in two
    colours, a zellij dado, green glazed eaves on brackets."""
    W, H = Cell.W, Cell.H
    wall, stone = photo.plaster('wall', (238, 232, 216), dirt=0.14, tint=0.7), m_stone('stone', (222, 204, 168), tint=0.3, block=(0.8, 0.4), rough=0.88, var=0.1)
    red, white = m_plain('red', (164, 92, 70), rough=0.85, noise=0.1), m_plain('white', (240, 236, 224), rough=0.8, noise=0.05)
    tile = [m_plain(f'tile{i}', c, rough=0.25, noise=0.08) for i, c in enumerate([(30, 100, 82), (36, 72, 130), (232, 226, 208), (196, 150, 66)])]
    green, wood = m_corrugated('green', (44, 112, 82), period=0.17, tint=0.0, rough=0.35, metal=0.0, axis='u'), m_plain('wood', (100, 68, 44), rough=0.7, noise=0.1)
    gl = glass(216)

    def b(ox, oz):
        rnd = random.Random(216)
        for h in range(2):
            x = ox + h * W / 2
            c, r = x + W / 4, 1.12
            low = (c - r, c + r, oz + 0.35, oz + 4.3)
            pair = [(c - 1.0, c - 0.1, oz + 5.1, oz + 7.2), (c + 0.1, c + 1.0, oz + 5.1, oz + 7.2)]
            wall_with_holes(x, x + W / 2, oz, oz + H, [low, *pair], wall)
            horseshoe(c, 0.92, low[2], low[3] - r, r, stone, 0.5)
            horseshoe_ring(c, low[3] - r, r, white, w=0.34, out=0.06, steps=15, other=red)
            window(*low, pick(gl, rnd), wood, depth=0.55, mullions=(4, 4), fw=0.07)
            for k in range(11):
                for j in range(5):
                    a, q = low[0] + 0.02 + k * 0.2, low[2] + 0.02 + j * 0.2
                    box(a, a + 0.19, 0.4, 0.5, q, q + 0.19, tile[(k * 3 + j * 2 + k * j) % 4])
            for p in pair:
                m = (p[0] + p[1]) / 2
                horseshoe(m, 0.36, p[2], p[3] - 0.45, 0.45, stone, 0.3)
                horseshoe_ring(m, p[3] - 0.45, 0.45, white, w=0.13, out=0.05, steps=9, other=red)
                window(*p, pick(gl, rnd), wood, depth=0.32, mullions=(2, 4), fw=0.05)
            box(c - 0.085, c + 0.085, -0.1, 0.0, oz + 5.0, oz + 6.5, white)
            box(c - 1.3, c + 1.3, -0.13, 0.0, oz + 4.86, oz + 5.0, stone)
            for k in range(8):
                a = x + 0.06 + k * W / 16
                box(a + 0.1, a + 0.24, -0.62, 0.0, oz + 8.0, oz + 8.22, wood)
            box(x - 0.24, x + 0.24, -0.1, 0.0, oz + 0.35, oz + 7.6, stone)
        for k in range(24):
            a = ox + 0.01 + k * W / 24
            prism([(a, oz + 7.79), (a + 0.16, oz + 7.65), (a + 0.32, oz + 7.79), (a + 0.16, oz + 7.93)], -0.03 - 0.002 * (k % 2), 0.0, tile[(0, 3, 1, 3)[k % 4]])
        quad((ox, -0.85, oz + 8.22), (ox + W, -0.85, oz + 8.22), (ox + W, -0.02, oz + 8.72), (ox, -0.02, oz + 8.72), green)
        box(ox, ox + W, -0.83, -0.02, oz + 8.16, oz + 8.22, wood)
        box(ox, ox + W, -0.14, 0.0, oz, oz + 0.35, stone)
    periodic(b)


def shops():
    """The street floor: an arcade pier, a cafe with its awning, blue and green shutters over the small shops, a
    pharmacy with its cross."""
    W, H = Cell.W, Cell.H
    wall, stone = photo.plaster('wall', (228, 220, 202), dirt=0.22, tint=0.0), m_stone('stone', (190, 176, 150), tint=0.0, block=(0.5, 0.3), rough=0.6, var=0.1)
    alu, dark = m_plain('alu', (120, 112, 98), rough=0.4, metal=0.3, noise=0.0), m_plain('dark', (54, 48, 42), rough=0.7, noise=0.06)
    signs = [m_plain(f'sign{i}', c, rough=0.45, noise=0.04) for i, c in enumerate([(28, 108, 66), (240, 236, 226), (178, 44, 38), (40, 84, 140)])]
    steel = [m_corrugated(f'steel{i}', c, period=0.1, tint=0.0, rough=0.55, metal=0.2, axis='v') for i, c in enumerate([(68, 116, 146), (74, 122, 96)])]
    linen = m_plain('linen', (150, 58, 44), rough=0.95, noise=0.1)
    lit = lit_glass(217, [(0.3, 0.24, 0.14), (0.24, 0.26, 0.24)])

    def b(ox, oz):
        bays, top = [(ox + 0.35, ox + 3.7), (ox + 4.35, ox + 5.75), (ox + 6.15, ox + 7.65)], oz + 2.9
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.04, top) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.04, top, 0.35, stone)
            if i == 1:
                quad((a, 0.3, oz), (c, 0.3, oz), (c, 0.3, top), (a, 0.3, top), steel[0])
            else:
                window(a, c, oz + 0.04, top, lit[i // 2], alu, depth=0.35, mullions=(4 - i, 1), transom=0.8, fw=0.06)
        quad((bays[2][0], 0.2, oz + 2.1), (bays[2][1], 0.2, oz + 2.1), (bays[2][1], 0.2, top), (bays[2][0], 0.2, top), steel[1])
        awning(ox + 0.25, ox + 3.8, oz + 3.05, oz + 2.55, 1.15, linen)
        for a in (0.6, 1.6, 2.6):
            box(ox + a, ox + a + 0.6, -0.8, -0.25, oz + 0.7, oz + 0.74, signs[1])
            box(ox + a + 0.28, ox + a + 0.33, -0.55, -0.5, oz, oz + 0.7, dark)
        for i, (a, c, m, t) in enumerate(((0.3, 3.75, 1, 2), (4.25, 5.85, 3, 1), (6.05, 7.75, 0, 1))):
            box(ox + a, ox + c, -0.12 - 0.03 * i, 0.0, oz + 3.14, oz + 3.78, signs[m])
            letters(ox + a + 0.12, ox + c - 0.12, oz + 3.28, oz + 3.62, -0.12 - 0.03 * i, signs[t], step=0.2, gap=7)
        x, z = ox + 7.2, oz + 3.95
        box(x - 0.1, x + 0.1, -0.5, -0.4, z - 0.28, z + 0.28, signs[0])
        box(x - 0.28, x + 0.28, -0.49, -0.41, z - 0.1, z + 0.1, signs[0])
        box(ox + 3.85, ox + 4.2, -0.07, 0.0, oz, oz + 3.05, stone)
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.26, oz + H - 0.1, wall)
    periodic(b)


def roof():
    deck_roof((226, 220, 206), (190, 180, 162), patch=(204, 196, 180), seed=218)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('maghreb_front', front, 'facade', 8.0, 6.8, 2),
    ('maghreb_medina', medina, 'facade', 7.8, 6.0, 2),
    ('maghreb_deco', deco, 'facade', 8.0, 6.6, 2),
    ('maghreb_flats', flats, 'facade', 8.0, 6.0, 2),
    ('maghreb_earth', earth, 'facade', 7.8, 6.0, 2),
    ('maghreb_moorish', moorish, 'facade', 8.0, 9.0, 2),
    ('maghreb_shops', shops, 'ground', 8.0, 4.4, 1),
    ('maghreb_roof', roof, 'roof', 5.6, 5.6, 0),
]
