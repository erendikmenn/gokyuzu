"""The building set of the Nile (world map: src/maps/world/city-regions.js 'egypt'), Egypt and Sudan.

Eight cells, in the order of the runtime's regional slots: the unplastered brick blocks of Greater Cairo, the
Khedivial centre of 1870-1930, slabs of the years after 1955, the stone-trimmed flats of the new cities, mud and
limewash along the river, the striped stone of the Mamluks.
"""
import math
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone,
                        m_concrete, m_corrugated)
import photo
from america import letters, lit_glass, rail, awning
from italy import arch, glass, louvres, pick, ring, shutters, surround, window
from africa import (blind, cloth, cooler, coolers, deck_roof, dish, grille, iron, pointed, washing)


def redbrick():
    """Imbaba, Bulaq, Giza, Shubra: a concrete frame filled with red brick, never plastered, small shuttered windows,
    a slab for a balcony. Most of Cairo since 1970."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (198, 138, 108), mortar=(0.5, 0.46, 0.4), tint=0.9, brick=(0.25, 0.09), var=0.3)
    frame_ = m_concrete('frame_', (186, 178, 164), tint=0.25, joints=None, stains=0.3)
    wood, metal, patch = louvres('sage'), iron(), photo.plaster('patch', (204, 188, 160), dirt=0.24, tint=0.5)
    sash_, parts, line, white = m_plain('sash', (112, 92, 70), noise=0.05), coolers(), cloth(), m_plain('white', (226, 224, 216), noise=0.05)
    gl = glass(201)

    def b(ox, oz):
        rnd = random.Random(201)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.95, ox + 1.95, z + 0.95, z + 2.15), (ox + 2.7, ox + 3.3, z + 1.35, z + 2.1), (ox + 4.75, ox + 5.75, z + 0.14, z + 2.2), (ox + 6.3, ox + 7.2, z + 0.95, z + 2.15)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, brick)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, frame_)
                window(*h, pick(gl, rnd), sash_, depth=0.14, mullions=(1 if i == 1 else 2, 1), fw=0.06)
                if i != 1:
                    shutters(*h, ('half', '', 'open', 'closed', 'closed', '', 'half', 'open')[4 * f + i], wood, sash_)
                else:
                    grille(*h, -0.02, metal, step=0.15)
            # Floor slab and columns of the frame, flush but for a finger.
            box(ox, ox + W, -0.03, 0.0, z - 0.2, z + 0.08, frame_)
            for x in (ox - 0.14, ox + W / 2 - 0.16):
                box(x, x + 0.3, -0.022, 0.0, z + 0.08, z + fh - 0.2, frame_)
            if f:
                box(ox + 0.35, ox + 3.6, -0.006, 0.0, z + 0.08, z + 0.72, patch)
            a, c = ox + 4.4, ox + 7.45
            box(a, c, -1.0, 0.0, z - 0.06, z + 0.1, frame_)
            box(a, c, -0.99, -0.88, z + 0.1, z + 0.62, brick if f else patch)
            rail(a, c, z + 0.6, -0.96, metal, h=0.4, step=0.3)
            washing(a + 0.1, c - 0.1, z + (0.98 if f else 0.92), -1.1, line, rnd)
        cooler(ox + 2.6, oz + 0.35, parts)
        dish(ox + 0.6, oz + fh + 0.5, white, metal)
    periodic(b)


def downtown():
    """Wust el-Balad, Garden City, Heliopolis, Alexandria, Port Said, 1870-1930: grey-brown stucco, French shutters,
    garlands, small iron balconies, a century of dust."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (226, 214, 190), dirt=0.24, courses=0.46)
    trim, frame, metal = m_plain('trim', (230, 218, 194), rough=0.85, noise=0.12, tint=0.7), m_plain('frame', (150, 128, 98), noise=0.05), iron()
    wood, parts = louvres('brown'), coolers()
    gl = glass(202)

    def b(ox, oz):
        rnd = random.Random(202)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.95 + i * W / 2, ox + 2.05 + i * W / 2, z + 0.2, z + 2.75) for i in range(2)] + [(ox + 2.95, ox + 3.6, z + 0.95, z + 2.6), (ox + 6.95, ox + 7.6, z + 0.95, z + 2.6)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.26, trim)
                window(*h, pick(gl, rnd), frame, depth=0.26, mullions=(2, 1), transom=0.74, fw=0.06)
                surround(*h, trim, w=0.13, out=0.06, sill=i > 1, head=0.1 if i < 2 else 0.0)
                state = ('half', 'closed', 'closed', '', 'closed', 'half', '', 'closed')[4 * f + i]
                shutters(*h, state, wood, frame) if state in ('closed',) else None
                if state == 'half':
                    box(h[0] + 0.02, (h[0] + h[1]) / 2, 0.03, 0.08, h[2] + 0.03, h[3] - 0.03, wood)
                if i < 2:   # keystone and garland under the cornice, a balcony on consoles
                    c = (h[0] + h[1]) / 2
                    prism([(c - 0.12, h[3] - 0.02), (c + 0.12, h[3] - 0.02), (c + 0.18, h[3] + 0.3), (c - 0.18, h[3] + 0.3)], -0.15, -0.05, trim)
                    a, e = h[0] - 0.45, h[1] + 0.45
                    box(a, e, -0.82, 0.0, z + 0.03, z + 0.18, trim)
                    for x in (a + 0.12, e - 0.28):
                        prism([(x, z + 0.03), (x + 0.16, z + 0.03), (x + 0.16, z - 0.42), (x, z - 0.42)], -0.33, 0.0, trim)
                        box(x + 0.01, x + 0.15, -0.66, -0.33, z - 0.16, z + 0.03, trim)
                    rail(a, e, z + 0.18, -0.78, metal, h=0.88, step=0.12)
                    for k in range(5):
                        q = a + 0.24 + k * (e - a - 0.48) / 4
                        prism([(q - 0.12, z + 0.6), (q, z + 0.44), (q + 0.12, z + 0.6), (q, z + 0.76)], -0.8, -0.785, metal)
            box(ox, ox + W, -0.12, 0.0, z + fh - 0.3, z + fh - 0.17, trim)
            box(ox, ox + W, -0.07, 0.0, z + fh - 0.42, z + fh - 0.3, trim)
        for x in (ox + 2.36, ox + W / 2 + 2.36):
            box(x, x + 0.3, -0.08, 0.0, oz + 0.3, oz + H - 0.45, trim)
        cooler(ox + 2.9, oz + 0.28, parts)
        cooler(ox + 6.85, oz + fh + 0.28, parts)
    periodic(b)


def flats():
    """Dokki, Mohandiseen, Nasr City, Khartoum, 1955-95: beige render grey with dust, deep balconies closed in piece by
    piece, wooden shutters, coolers everywhere."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (220, 206, 180), dirt=0.28), m_concrete('slab', (206, 194, 172), tint=0.6, joints=None, stains=0.3)
    wood, frame, alu = louvres('grey'), m_plain('frame', (120, 100, 76), noise=0.06), m_plain('alu', (164, 158, 144), rough=0.4, metal=0.3, noise=0.0)
    parts, line, white, metal = coolers(), cloth(), m_plain('white', (228, 226, 218), noise=0.05), iron((92, 88, 80))
    roll = m_plain('roll', (186, 164, 122), rough=0.95, noise=0.12)
    gl = glass(203)

    def b(ox, oz):
        rnd = random.Random(203)
        for f in range(2):
            z = oz + f * fh
            log, small = (ox + 0.3, ox + 3.75, z + 0.1, z + 2.7), [(ox + 4.65, ox + 5.85, z + 0.95, z + 2.3), (ox + 6.6, ox + 7.2, z + 1.4, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *small], wall)
            reveal(*log, 0.95, wall)
            quad((log[0], 0.95, log[2]), (log[1], 0.95, log[2]), (log[1], 0.95, log[3]), (log[0], 0.95, log[3]), wall)
            window(ox + 0.6, ox + 1.9, z + 0.12, z + 2.3, pick(gl, rnd), frame, depth=0.05, y=0.88, mullions=(2, 1), fw=0.07)
            if f:   # closed with aluminium lights over the parapet
                window(ox + 2.1, log[1] - 0.02, z + 1.0, log[3], pick(gl, rnd), alu, depth=0.12, mullions=(3, 1), transom=0.74, fw=0.045)
                box(ox + 2.05, ox + 2.12, 0.02, 0.94, z + 0.1, log[3], alu)
                blind(ox + 0.32, ox + 2.05, z + 1.0, log[3], 0.45, roll, y=0.03)
            else:
                washing(ox + 0.5, ox + 3.5, z + 2.3, -0.3, line, rnd)
            box(ox + 0.18, ox + 3.87, -0.14, -0.0, z + 0.16, z + 0.98, wall)
            box(ox + 0.14, ox + 3.91, -0.18, 0.02, z + 0.98, z + 1.06, slab)
            for i, h in enumerate(small):
                reveal(*h, 0.16, slab)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(2 - i, 1), fw=0.06)
                box(h[0] - 0.12, h[1] + 0.12, -0.24, 0.0, h[3] + 0.05, h[3] + 0.13, slab)
            shutters(*small[0], ('half', 'closed')[f], wood, frame)
            box(ox, ox + W, -0.05, 0.0, z - 0.12, z + 0.1, slab)
        cooler(ox + 4.7, oz + 0.36, parts)
        cooler(ox + 6.4, oz + 0.5, parts)
        cooler(ox + 6.45, oz + fh + 0.55, parts)
        dish(ox + 6.3, oz + fh + 0.45, white, metal, r=0.33)
        box(ox + 7.55, ox + 7.65, -0.1, 0.0, oz, oz + H, metal)
    periodic(b)


def newcity():
    """6 October, New Cairo, Sheikh Zayed, the infill of Maadi, since 1995: cream and pink render, stone strips, round
    heads over the reception, turned balusters, dark glass."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (232, 220, 196), dirt=0.14)
    stone, trim = m_stone('stone', (218, 200, 168), tint=0.25, block=(0.8, 0.4), rough=0.85, var=0.1), m_plain('trim', (240, 232, 214), rough=0.8, tint=0.3)
    alu, parts = m_plain('alu', (84, 72, 60), rough=0.4, metal=0.2, noise=0.0), coolers()
    gl = glass(204)

    def b(ox, oz):
        rnd = random.Random(204)
        for f in range(2):
            z = oz + f * fh
            big, others = (ox + 0.9, ox + 3.1, z + 0.14, z + 2.75), [(ox + 4.8, ox + 5.8, z + 0.9, z + 2.3), (ox + 6.4, ox + 7.4, z + 0.9, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, [big, *others], wall)
            reveal(*big, 0.3, wall)
            arch(big[0], big[1], big[3] - 1.1, wall, 0.28)
            ring(big[0], big[1], big[3] - 1.1, trim, w=0.14, out=0.06)
            window(*big, pick(gl, rnd), alu, depth=0.3, mullions=(4, 1), transom=0.58, fw=0.06)
            for i, h in enumerate(others):
                reveal(*h, 0.18, wall)
                window(*h, pick(gl, rnd), alu, depth=0.18, mullions=(2, 1), fw=0.06)
                surround(*h, trim, w=0.11, out=0.05, head=0.08)
            # Balusters like bottles between two rails.
            a, c = ox + 0.5, ox + 3.5
            box(a, c, -1.05, 0.0, z - 0.04, z + 0.13, trim)
            box(a, c, -1.03, -0.85, z + 0.88, z + 1.0, trim)
            for k in range(13):
                q = a + 0.12 + k * (c - a - 0.24) / 12
                box(q - 0.045, q + 0.045, -0.99, -0.9, z + 0.13, z + 0.88, trim)
                box(q - 0.075, q + 0.075, -1.01, -0.88, z + 0.24, z + 0.5, trim)
            box(ox, ox + W, -0.07, 0.0, z + fh - 0.24, z + fh - 0.08, trim)
        for x in (ox + 3.72, ox + 7.68):
            box(x, x + 0.44, -0.05, 0.0, oz, oz + H - 0.26, stone)
        cooler(ox + 5.72, oz + 0.24, parts)
        cooler(ox + 5.72, oz + fh + 0.24, parts)
    periodic(b)


def village():
    """The delta, Luxor and Aswan, Omdurman: mud brick or stone under limewash in blue, ochre and white, small windows
    under the ceiling, a painted band, pierced screens."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = photo.plaster('wall', (230, 212, 178), dirt=0.24), m_plain('white', (240, 236, 224), rough=0.95, noise=0.08, tint=0.15)
    paint_, frame, mud = m_plain('paint', (66, 128, 158), rough=0.7, noise=0.12), m_plain('frame', (58, 106, 128), rough=0.7, noise=0.1), m_plain('mud', (150, 116, 84), rough=0.95, noise=0.16)
    dark = m_plain('dark', (52, 42, 34), rough=0.95)
    gl = glass(205)

    def b(ox, oz):
        rnd = random.Random(205)
        for f in range(2):
            z = oz + f * fh
            door = (ox + 1.25, ox + 2.3, z + 0.04, z + 2.05) if f == 0 else (ox + 1.25, ox + 2.2, z + 0.85, z + 1.95)
            holes = [door, (ox + 4.7, ox + 5.45, z + 1.0, z + 2.05), (ox + 6.4, ox + 7.15, z + 1.0, z + 2.05)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.3, white)
                if i == 0 and f == 0:
                    quad((h[0], 0.28, h[2]), (h[1], 0.28, h[2]), (h[1], 0.28, h[3]), (h[0], 0.28, h[3]), paint_)
                    for k in range(1, 4):
                        x = h[0] + k * (h[1] - h[0]) / 4
                        box(x - 0.012, x + 0.012, 0.255, 0.28, h[2], h[3], dark)
                else:
                    window(*h, pick(gl, rnd), frame, depth=0.28, mullions=(2, 2), fw=0.07)
                    if (i + f) % 2:
                        box(h[0] + 0.03, (h[0] + h[1]) / 2, 0.08, 0.13, h[2] + 0.02, h[3] - 0.02, paint_)
                for a, c in ((h[0] - 0.14, h[0]), (h[1], h[1] + 0.14)):
                    box(a, c, -0.02, 0.0, h[2] - 0.12 * (i > 0 or f > 0), h[3] + 0.14, white)
                box(h[0], h[1], -0.02, 0.0, h[3], h[3] + 0.14, white)
            # Triangular vents, stepped like the ones of Nubia.
            for x in (ox + 3.0, ox + 3.42, ox + 5.75):
                for k in range(3):
                    prism([(x + k * 0.0, z + 2.24 + k * 0.17), (x + 0.24, z + 2.24 + k * 0.17), (x + 0.12, z + 2.38 + k * 0.17)], -0.005, 0.0, dark)
        for a, c in ((0.0, 1.11), (2.44, W)):   # the door cuts the mud plinth
            box(ox + a, ox + c, -0.03, 0.0, oz, oz + 0.55, mud)
            box(ox + a, ox + c, -0.012, 0.0, oz + 0.55, oz + 0.64, paint_)
        box(ox, ox + W, -0.05, 0.0, oz + H - 0.16, oz + H - 0.02, white)
    periodic(b)


def mamluk():
    """Mosques, old houses and ministries: courses of honey and red-brown stone, tall recesses with stepped heads,
    double windows in pointed arches, a carved band."""
    W, H = Cell.W, Cell.H
    pale = m_stone('pale', (220, 200, 162), tint=0.5, block=(0.9, 0.45), rough=0.9, var=0.12, joint=0.008)
    red, light = m_plain('red', (178, 126, 94), rough=0.92, noise=0.14, tint=0.2), m_plain('light', (232, 216, 182), rough=0.9, noise=0.08, tint=0.3)
    wood, metal = m_plain('wood', (92, 64, 44), rough=0.7, noise=0.1), iron((58, 54, 48))
    gl = glass(206)

    def b(ox, oz):
        rnd = random.Random(206)
        for k in range(9):   # ablaq: every other course, broken by the two recesses
            for a, c in ((0.0, 0.95), (3.05, 4.95), (7.05, 8.0)) if k < 8 else ((0.0, W),):
                box(ox + a, ox + c, -0.006, 0.0, oz + 0.5 + k * 0.9, oz + 0.95 + k * 0.9, red)
        for h in range(2):
            x = ox + h * W / 2
            x0, x1 = x + 0.95, x + 3.05
            wall_with_holes(x, x + W / 2, oz, oz + H, [(x0, x1, oz + 0.55, oz + 7.5)], pale)
            reveal(x0, x1, oz + 0.55, oz + 7.5, 0.4, pale)
            low, tall = (x0 + 0.35, x1 - 0.35, oz + 0.85, oz + 3.1), [(x0 + 0.22, x0 + 0.92, oz + 4.2, oz + 6.2), (x1 - 0.92, x1 - 0.22, oz + 4.2, oz + 6.2)]
            wall_with_holes(x0, x1, oz + 0.55, oz + 7.5, [low, *tall], pale, y=0.4)
            reveal(*low, 0.3, light, y=0.4)
            window(*low, pick(gl, rnd), wood, depth=0.28, y=0.4, mullions=(2, 2), fw=0.08)
            grille(low[0], low[1], low[2], low[3], 0.42, metal, step=0.2, bars=5)
            for k in range(7):   # joggled lintel
                q = low[0] - 0.2 + k * 0.26
                box(q, q + 0.25, 0.37 - 0.002 * (k % 2), 0.4, low[3] + 0.04, low[3] + 0.44, red if k % 2 else light)
            for t in tall:
                reveal(*t, 0.25, light, y=0.4)
                pointed(t[0], t[1], t[3] - 0.55, t[3], pale, 0.2, y=0.4)
                window(*t, pick(gl, rnd), wood, depth=0.25, y=0.4, mullions=(2, 5), fw=0.05)
            c = (x0 + x1) / 2
            box(c - 0.09, c + 0.09, 0.3, 0.4, oz + 4.1, oz + 5.7, light)
            disc = [(c + 0.24 * math.cos(k * 0.5236), oz + 6.62 + 0.24 * math.sin(k * 0.5236)) for k in range(12)]
            prism(disc, 0.36, 0.4, light)
            for j in range(3):   # muqarnas: three steps of teeth
                n = 7 - j
                for k in range(n):
                    a = x0 + j * 0.12 + k * (x1 - x0 - j * 0.24) / n
                    w = (x1 - x0 - j * 0.24) / n
                    prism([(a, oz + 7.5), (a, oz + 7.5 - 0.2 * (3 - j)), (a + w / 2, oz + 7.32 - 0.2 * (3 - j)), (a + w, oz + 7.5 - 0.2 * (3 - j)), (a + w, oz + 7.5)], 0.02 + 0.11 * (2 - j) + 0.02 * (k % 2), 0.4, light if (j + k) % 2 else pale)
        box(ox, ox + W, -0.1, 0.0, oz + 7.75, oz + 7.87, light)
        box(ox, ox + W, -0.06, 0.0, oz + 8.32, oz + 8.44, light)
        for k in range(16):
            a = ox + 0.08 + k * W / 16
            prism([(a, oz + 7.98), (a + 0.17, oz + 8.2), (a + 0.34, oz + 7.98), (a + 0.25, oz + 7.95), (a + 0.17, oz + 8.06), (a + 0.09, oz + 7.95)], -0.04, 0.0, light)
        box(ox, ox + W, -0.09, 0.0, oz, oz + 0.42, light)
    periodic(b)


def shops():
    """The street floor: a grocer behind stacked goods, a coffee house open to the street, roller doors under signs in
    red, green and yellow, an awning of sun-bleached cloth."""
    W, H = Cell.W, Cell.H
    wall, tile = photo.plaster('wall', (206, 190, 162), dirt=0.26, tint=0.0), m_stone('tile', (148, 124, 102), tint=0.0, block=(0.6, 0.6), rough=0.4, var=0.12)
    alu, dark = m_plain('alu', (156, 150, 138), rough=0.4, metal=0.4, noise=0.0), m_plain('dark', (52, 44, 38), rough=0.7, noise=0.06)
    signs = [m_plain(f'sign{i}', c, rough=0.45, noise=0.05) for i, c in enumerate([(182, 40, 34), (28, 106, 70), (236, 196, 60), (238, 234, 222), (36, 72, 128)])]
    steel = m_corrugated('steel', (138, 142, 136), period=0.1, tint=0.0, rough=0.5, metal=0.3, axis='v')
    linen = m_plain('linen', (196, 176, 132), rough=0.95, noise=0.12)
    lit = lit_glass(207, [(0.3, 0.25, 0.15), (0.22, 0.26, 0.24), (0.34, 0.22, 0.1)])

    def b(ox, oz):
        rnd = random.Random(207)
        bays = [(ox + 0.3, ox + 2.35), (ox + 2.75, ox + 3.8), (ox + 4.3, ox + 7.7)]
        top = oz + 2.95
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.04, top) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.04, top, 0.35, wall)
            if i == 1:
                quad((a, 0.32, oz), (c, 0.32, oz), (c, 0.32, top), (a, 0.32, top), steel)
            else:
                window(a, c, oz + 0.04, top, lit[i], alu if i else dark, depth=0.35, mullions=(2 + i, 1), transom=0.78, fw=0.06)
        for k in range(9):   # crates before the grocer
            a = ox + 0.35 + (k % 4) * 0.5
            box(a, a + 0.44, -0.34 - 0.01 * k, 0.2, oz + (k // 4) * 0.34, oz + 0.3 + (k // 4) * 0.34, signs[rnd.randrange(5)])
        for a in (4.6, 5.6, 6.7):
            box(ox + a, ox + a + 0.4, -0.55, -0.15, oz + 0.38, oz + 0.44, dark)
            box(ox + a + 0.03, ox + a + 0.37, -0.2, -0.16, oz + 0.44, oz + 0.85, dark)
        box(ox + 3.86, ox + 4.2, -0.04, 0.0, oz, oz + 3.0, tile)
        for i, (a, c, m, t, h) in enumerate(((0.2, 2.5, 0, 3, 0.74), (2.62, 3.9, 2, 4, 0.62), (4.2, 7.8, 1, 2, 0.8))):
            box(ox + a, ox + c, -0.16 - 0.03 * i, 0.0, oz + 3.08, oz + 3.08 + h, signs[m])
            letters(ox + a + 0.12, ox + c - 0.12, oz + 3.24, oz + 2.94 + h, -0.16 - 0.03 * i, signs[t], step=0.21, gap=6)
        awning(ox + 4.25, ox + 7.75, oz + 3.05, oz + 2.6, 1.0, linen)
        box(ox, ox + W, -0.08, 0.0, oz + H - 0.3, oz + H - 0.12, wall)
    periodic(b)


def roof():
    deck_roof((204, 190, 166), (156, 142, 120), patch=(176, 160, 136), seed=208)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('egypt_downtown', downtown, 'facade', 8.0, 7.0, 2),
    ('egypt_village', village, 'facade', 7.8, 5.8, 2),
    ('egypt_redbrick', redbrick, 'facade', 7.8, 6.0, 2),
    ('egypt_newcity', newcity, 'facade', 8.0, 6.2, 2),
    ('egypt_flats', flats, 'facade', 8.0, 6.0, 2),
    ('egypt_mamluk', mamluk, 'facade', 8.0, 9.0, 2),
    ('egypt_shops', shops, 'ground', 8.0, 4.4, 1),
    ('egypt_roof', roof, 'roof', 5.6, 5.6, 0),
]
