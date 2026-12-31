"""The building set of Southern Africa (world map: src/maps/world/city-regions.js 'south_africa').

Eight cells, in the order of the runtime's regional slots: the flat-fronted houses of the Bo-Kaap, verandahs with iron
lace, face-brick flats, the streamlined fronts of the gold boom, suburban houses, sandstone of the Union, shops under
a stoep, painted sheets and tiles.
"""
import random

from facade_kit import (Cell, Mat, _math, _mul_color, pnoise, srgb, stripes, box, quad, prism, wall_with_holes, reveal,
                        periodic, m_plain, m_brick, m_stone, m_corrugated)
import photo
from america import awning, letters, lit_glass, rail, sheet
from italy import arch, glass, pick, ring, surround, window
from uk import sash
from africa import blind, claustra, cooler, coolers, dish, grille, iron, washing, cloth


def paint(name='white', value=(240, 238, 230), **kw):
    return m_plain(name, value, **{'rough': 0.7, 'noise': 0.05, **kw})


def bokaap():
    """Cape Town, 1780-1870: one or two floors behind a straight parapet, thick bright plaster, tall sashes with small
    panes, teak shutters, a moulded cornice."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (240, 236, 226), dirt=0.12), paint('trim', (243, 241, 234), tint=0.1)
    white, green, teak = paint(), m_plain('green', (44, 70, 56), rough=0.5, noise=0.06), m_plain('teak', (110, 66, 40), rough=0.5, noise=0.12)
    gl = glass(241)

    def b(ox, oz):
        rnd = random.Random(241)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 1.65, z + 0.65, z + 2.35), (ox + 2.5, ox + 3.5, z + (0.08 if f == 0 else 0.65), z + 2.45), (ox + 4.55, ox + 5.6, z + 0.65, z + 2.35), (ox + 6.4, ox + 7.45, z + 0.65, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.2, wall)
                if i == 1 and f == 0:
                    quad((h[0], 0.18, h[2]), (h[1], 0.18, h[2]), (h[1], 0.18, h[3] - 0.45), (h[0], 0.18, h[3] - 0.45), teak)
                    window(h[0], h[1], h[3] - 0.42, h[3], pick(gl, rnd), white, depth=0.18, mullions=(4, 1), fw=0.045)
                    for k in range(2):
                        for q in (0.15, 1.0):
                            box(h[0] + 0.1 + k * 0.42, h[0] + 0.44 + k * 0.42, 0.15, 0.18, h[2] + q, h[2] + q + 0.7, teak)
                    continue
                sash(*h, pick(gl, rnd), white, depth=0.2, panes=(3, 3))
                box(h[0] - 0.07, h[1] + 0.07, -0.08, 0.0, h[2] - 0.09, h[2], trim)
                if (i + f) % 3 != 1:
                    for a in (h[0] - 0.37, h[1] + 0.03):
                        box(a, a + 0.34, -0.05, 0.0, h[2] + 0.02, h[2] + 0.92, green)
                        box(a + 0.05, a + 0.29, -0.065, -0.05, h[2] + 0.1, h[2] + 0.84, green)
        for lo, hi, out in ((0.5, 0.4, 0.09), (0.4, 0.3, 0.17), (0.3, 0.2, 0.24)):
            box(ox, ox + W, -out, 0.0, oz + H - lo, oz + H - hi, trim)
        box(ox + 4.05, ox + 4.17, -0.06, 0.0, oz, oz + H - 0.5, trim)
        for a, c in ((0.0, 2.5), (3.5, W)):   # the door cuts the plinth
            box(ox + a, ox + c, -0.03, 0.0, oz, oz + 0.36, trim)
    periodic(b)


def lace():
    """Long Street, Grahamstown, Observatory, Barberton, 1880-1910: plaster with quoins behind two storeys of cast-iron
    verandah, sashes and doors in pairs."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (238, 226, 198), dirt=0.16), paint('trim', (242, 238, 226), tint=0.15)
    white, metal, wood = paint(), m_plain('metal', (232, 232, 224), rough=0.5, noise=0.04), m_plain('wood', (120, 88, 60), rough=0.8, noise=0.1)
    tin = m_corrugated('tin', (142, 78, 64), period=0.11, tint=0.0, rough=0.6, metal=0.1, axis='u')
    gl = glass(242)

    def b(ox, oz):
        rnd = random.Random(242)
        y = -1.45
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.65, ox + 1.65, z + (0.12 if f else 0.7), z + 2.55), (ox + 2.4, ox + 3.4, z + 0.7, z + 2.55), (ox + 4.7, ox + 5.7, z + 0.7, z + 2.55), (ox + 6.4, ox + 7.4, z + (0.7 if f else 0.12), z + 2.55)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.18, wall)
                sash(*h, pick(gl, rnd), white, depth=0.18, panes=(2, 1))
                surround(*h, trim, w=0.13, out=0.05, sill=h[2] > z + 0.5, head=0.07)
            # Deck, posts, balusters, and the lace under each roof.
            box(ox, ox + W, y, 0.0, z - 0.1, z + 0.04, wood)
            if f:
                rail(ox, ox + W, z + 0.04, y + 0.03, metal, h=0.92, step=0.1, thick=0.022)
                for k in range(8):
                    q = ox + 0.5 + k * W / 8
                    prism([(q - 0.2, z + 0.5), (q, z + 0.3), (q + 0.2, z + 0.5), (q, z + 0.7)], y + 0.012, y + 0.026, metal)
            for x in (ox + 0.1, ox + 0.1 + W / 2):
                box(x, x + 0.1, y + 0.01, y + 0.11, z + 0.04, z + fh - 0.12, metal)
                for s in (-1, 1):
                    c = x + 0.05
                    prism([(c + s * 0.05, z + fh - 0.62), (c + s * 0.05, z + fh - 1.25), (c + s * 0.2, z + fh - 0.92), (c + s * 0.62, z + fh - 0.62)], y + 0.045, y + 0.065, metal)
            claustra(ox, ox + W, z + fh - 0.62, z + fh - 0.16, y + 0.0, metal, size=0.24, kind='diamond', thick=0.028)
        quad((ox, y - 0.14, oz + H - 0.16), (ox + W, y - 0.14, oz + H - 0.16), (ox + W, y + 0.75, oz + H + 0.02), (ox, y + 0.75, oz + H + 0.02), tin)
    periodic(b)


def facebrick():
    """Sea Point, Hillbrow, Sunnyside, Durban, 1955-90: red-brown face brick, white slabs, balconies with brick or bar
    fronts, wide steel and later aluminium windows, burglar bars."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (190, 138, 110), mortar=(0.56, 0.52, 0.46), tint=0.95, brick=(0.222, 0.075), var=0.24)
    slab, white, metal = m_plain('slab', (232, 228, 216), rough=0.85, noise=0.1, tint=0.1), paint(), iron((60, 60, 60))
    roll, wall2 = m_plain('roll', (220, 212, 192), rough=0.85, noise=0.05), photo.plaster('wall2', (232, 224, 206), dirt=0.16, tint=0.0)
    gl = glass(243)

    def b(ox, oz):
        rnd = random.Random(243)
        for f in range(2):
            z = oz + f * fh
            log, wins = (ox + 0.4, ox + 3.6, z + 0.1, z + 2.55), [(ox + 4.6, ox + 6.2, z + 0.95, z + 2.25), (ox + 6.8, ox + 7.5, z + 1.35, z + 2.25)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], brick)
            reveal(*log, 1.0, wall2)
            quad((log[0], 1.0, log[2]), (log[1], 1.0, log[2]), (log[1], 1.0, log[3]), (log[0], 1.0, log[3]), wall2)
            window(ox + 0.7, ox + 3.0, z + 0.12, z + 2.25, pick(gl, rnd), white, depth=0.05, y=0.92, mullions=(3, 1), fw=0.06)
            blind(ox + 0.7, ox + 1.45, z + 0.12, z + 2.25, 0.96, roll, y=0.9)
            box(log[0] - 0.12, log[1] + 0.12, -0.32, 1.0, z - 0.08, z + 0.1, slab)
            if f:
                box(log[0] - 0.1, log[1] + 0.1, -0.3, -0.19, z + 0.1, z + 0.95, brick)
                box(log[0] - 0.12, log[1] + 0.12, -0.33, -0.16, z + 0.95, z + 1.02, slab)
            else:
                rail(log[0] - 0.1, log[1] + 0.1, z + 0.1, -0.29, metal, h=0.95, step=0.12)
            for i, h in enumerate(wins):
                reveal(*h, 0.12, slab)
                window(*h, pick(gl, rnd), white, depth=0.12, mullions=(3 - i * 2, 1), transom=0.74, fw=0.045)
                grille(*h, 0.03, white, step=0.24, bars=3)
                blind(*h, (0.35, 0.0, 0.0, 0.5)[2 * f + i], roll, y=0.09)
                box(h[0] - 0.05, h[1] + 0.05, -0.08, 0.0, h[2] - 0.08, h[2], slab)
            box(ox + 3.72, ox + W, -0.03, 0.0, z - 0.08, z + 0.1, slab)
        box(ox + 7.75, ox + 7.84, -0.09, 0.0, oz + 0.1, oz + H - 0.08, white)
    periodic(b)


def streamline():
    """Johannesburg, Durban, Springs, Windhoek and Bulawayo in the 1930s, Maputo a little later: plaster in pale
    colours, steel windows round the corner, vertical ribs over the entrance, hoods in one line."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (236, 226, 202), dirt=0.18), paint('trim', (242, 238, 226), tint=0.25)
    steel, metal, colour = m_plain('steel', (98, 112, 104), rough=0.5, noise=0.04), iron(), m_plain('colour', (108, 142, 134), rough=0.8, noise=0.08)
    gl = glass(244)

    def b(ox, oz):
        rnd = random.Random(244)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.4, ox + 2.8, z + 0.95, z + 2.4), (ox + 4.7, ox + 5.3, z + 0.6, z + 2.6), (ox + 6.3, ox + 7.7, z + 0.1, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, trim)
                window(*h, pick(gl, rnd), steel, depth=0.14, mullions=((5, 2, 4)[i], (4, 6, 5)[i]), fw=0.03)
                if i == 0:
                    box(h[0] - 0.06, h[1] + 0.06, -0.1, 0.0, h[2] - 0.08, h[2], trim)
            box(ox - 0.1, ox + 3.55, -0.46, 0.0, z + 2.5, z + 2.6, trim)
            for k in range(3):
                box(ox + 0.4, ox + 2.8, -0.035, 0.0, z + 0.32 + k * 0.17, z + 0.4 + k * 0.17, colour)
            # Balcony with a solid half-round front.
            a, c, y = ox + 6.0, ox + 7.9, -0.8
            for lo, hi, m, g in ((0.0, 0.62, wall, 0.0), (0.62, 0.7, trim, 0.03)):
                pts = [(a, 0.0), (a + 0.08, y * 0.62), (a + 0.36, y * 0.94), (a + 0.62, y), (c - 0.62, y), (c - 0.36, y * 0.94), (c - 0.08, y * 0.62), (c, 0.0)]
                for (p, q), (r, s) in zip(pts, pts[1:]):
                    quad((p, q - g, z + lo), (r, s - g, z + lo), (r, s - g, z + hi), (p, q - g, z + hi), m)
            box(a + 0.12, c - 0.12, y * 0.6, 0.0, z + 0.0, z + 0.08, trim)
            box(a + 0.3, c - 0.3, y + 0.06, y + 0.085, z + 0.84, z + 0.87, metal)
            for k in range(4):
                q = a + 0.34 + k * (c - a - 0.72) / 3
                box(q, q + 0.04, y + 0.062, y + 0.084, z + 0.66, z + 0.84, metal)
        for k in range(3):
            x = ox + (3.85, 4.4, 5.45)[k]
            box(x, x + 0.16, -0.16, 0.0, oz + 0.2, oz + H - 0.12, trim)
        box(ox, ox + W, -0.05, 0.0, oz + H - 0.12, oz + H - 0.03, colour)
    periodic(b)


def suburb():
    """The house of every suburb from Bellville to Harare: plaster over a brick plinth, wide windows behind burglar
    bars, a stoep on square pillars, a garage door."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, base = photo.plaster('wall', (236, 228, 208), dirt=0.16), m_brick('base', (170, 112, 88), mortar=(0.56, 0.5, 0.44), tint=0.1, brick=(0.222, 0.075), var=0.25)
    white, metal, wood = paint(), paint('metal', (226, 224, 216)), m_plain('wood', (124, 76, 48), rough=0.55, noise=0.14)
    gl = glass(245)

    def b(ox, oz):
        rnd = random.Random(245)
        for f in range(2):
            z = oz + f * fh
            last = (ox + 4.9, ox + 7.4, z + 0.04, z + 2.15) if f == 0 else (ox + 5.3, ox + 7.0, z + 0.9, z + 2.1)
            holes = [(ox + 0.6, ox + 2.2, z + 0.9, z + 2.1), (ox + 2.75, ox + 3.6, z + (0.05 if f == 0 else 0.9), z + 2.1), last]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, white)
                if f == 0 and i:
                    quad((h[0], 0.14, h[2]), (h[1], 0.14, h[2]), (h[1], 0.14, h[3]), (h[0], 0.14, h[3]), wood if i == 1 else white)
                    for k in range(1, 5 if i == 2 else 4):
                        q = h[2] + k * (h[3] - h[2]) / (5 if i == 2 else 4)
                        box(h[0], h[1], 0.115, 0.138, q - 0.018, q + 0.018, wood if i == 1 else metal)
                    continue
                window(*h, pick(gl, rnd), white, depth=0.15, mullions=(1 if i == 1 else 3, 1), transom=0.74, fw=0.05)
                grille(*h, 0.03, metal, step=0.2, bars=3)
                box(h[0] - 0.08, h[1] + 0.08, -0.09, 0.0, h[2] - 0.09, h[2], base)
        for a, c in ((0.0, 2.72), (3.63, 4.87), (7.43, W)):   # the plinth, cut by the door and the garage
            box(ox + a, ox + c, -0.04, 0.0, oz, oz + 0.56, base)
        for x in (ox + 0.25, ox + 3.62):
            box(x, x + 0.34, -1.05, -0.71, oz, oz + 0.8, base)
            box(x + 0.06, x + 0.28, -0.99, -0.77, oz + 0.8, oz + fh - 0.16, white)
        box(ox + 0.12, ox + 4.05, -1.12, 0.0, oz + fh - 0.18, oz + fh - 0.02, white)
        box(ox, ox + W, -0.13, 0.0, oz + H - 0.17, oz + H - 0.03, white)
    periodic(b)


def sandstone():
    """The Union, 1890-1940, Parliament to the Rand: golden sandstone, rusticated below, arched, columns in pairs above,
    a balustrade."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (216, 186, 142), tint=0.5, block=(1.0, 0.5), rough=0.92, var=0.13, joint=0.01)
    light, white = m_plain('light', (228, 202, 160), rough=0.9, noise=0.1, tint=0.5), m_plain('white', (226, 220, 204), rough=0.6, noise=0.04)
    gl = glass(246)

    def b(ox, oz):
        rnd = random.Random(246)
        for h in range(2):
            x = ox + h * W / 2
            low, up = (x + 1.1, x + 2.9, oz + 0.7, oz + 3.75), (x + 1.3, x + 2.7, oz + 4.75, oz + 7.05)
            wall_with_holes(x, x + W / 2, oz, oz + H, [low, up], wall)
            reveal(*low, 0.5, light)
            arch(low[0], low[1], low[3] - 0.9, wall, 0.45)
            window(*low, pick(gl, rnd), white, depth=0.5, mullions=(3, 3), fw=0.06)
            c = (low[0] + low[1]) / 2
            prism([(c - 0.15, low[3] - 0.02), (c + 0.15, low[3] - 0.02), (c + 0.22, low[3] + 0.42), (c - 0.22, low[3] + 0.42)], -0.12, 0.0, light)
            for k in range(8):   # channelled base
                q = oz + 0.42 + k * 0.46
                box(x, low[0] - 0.02, -0.06, 0.0, q, q + 0.4, wall)
                box(low[1] + 0.02, x + W / 2, -0.058, 0.0, q, q + 0.4, wall)
            reveal(*up, 0.35, light)
            sash(*up, pick(gl, rnd), white, depth=0.35, panes=(3, 2))
            surround(*up, light, w=0.18, out=0.08)
            m = (up[0] + up[1]) / 2
            prism([(m - 1.05, up[3] + 0.24), (m + 1.05, up[3] + 0.24), (m, up[3] + 0.48)], -0.17, 0.0, light)
            for s in (-0.48, 0.16):
                a = x + s
                box(a - 0.03, a + 0.35, -0.44, 0.0, oz + 4.5, oz + 4.78, light)
                box(a + 0.02, a + 0.3, -0.38, -0.1, oz + 4.78, oz + 7.3, light)
                box(a - 0.01, a + 0.33, -0.33, -0.15, oz + 4.78, oz + 7.3, light)
                box(a - 0.06, a + 0.38, -0.46, 0.0, oz + 7.3, oz + 7.52, light)
        box(ox, ox + W, -0.48, 0.0, oz + 4.2, oz + 4.5, light)
        box(ox, ox + W, -0.5, 0.0, oz + 7.56, oz + 7.9, light)
        box(ox, ox + W, -0.72, 0.0, oz + 7.9, oz + 8.1, light)
        for k in range(20):
            q = ox + 0.1 + k * W / 20
            box(q, q + 0.16, -0.3, -0.14, oz + 8.18, oz + 8.66, light)
        box(ox, ox + W, -0.34, -0.1, oz + 8.68, oz + 8.84, light)
        box(ox, ox + W, -0.1, 0.0, oz, oz + 0.38, wall)
    periodic(b)


def shops():
    """The street floor: plate glass and tiled stall risers under a pavement roof on thin posts, box signs, one front
    behind a rolling grille, a takeaway hatch."""
    W, H = Cell.W, Cell.H
    wall, tile = photo.plaster('wall', (226, 214, 192), dirt=0.2, tint=0.0), m_brick('tile', (70, 96, 92), mortar=(0.5, 0.5, 0.46), tint=0.0, brick=(0.15, 0.15), var=0.18)
    signs = [m_plain(f'sign{i}', c, rough=0.45, noise=0.05) for i, c in enumerate([(200, 44, 38), (240, 238, 230), (30, 80, 140), (240, 190, 48), (36, 110, 78)])]
    alu, dark, metal = m_plain('alu', (152, 152, 146), rough=0.4, metal=0.4, noise=0.0), m_plain('dark', (58, 54, 50), rough=0.6, noise=0.05), paint('metal', (224, 222, 212))
    tin = m_corrugated('tin', (150, 152, 146), period=0.12, tint=0.0, rough=0.6, metal=0.2, axis='u')
    lit = lit_glass(247, [(0.26, 0.24, 0.18), (0.3, 0.23, 0.13), (0.2, 0.23, 0.24)])

    def b(ox, oz):
        bays, top = [(ox + 0.3, ox + 2.6, 0.45), (ox + 2.9, ox + 3.8, 0.03), (ox + 4.3, ox + 6.1, 0.03), (ox + 6.4, ox + 7.7, 1.0)], oz + 2.6
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + q, top) for a, c, q in bays], wall)
        for i, (a, c, q) in enumerate(bays):
            reveal(a, c, oz + q, top, 0.3, dark)
            window(a, c, oz + q, top, lit[i % 3], alu, depth=0.3, mullions=((3, 1, 2, 2)[i], 1), transom=0.8, fw=0.055)
            if i == 2:
                grille(a, c, oz + q, top, 0.1, metal, step=0.11, bars=6)
        box(ox + 0.2, ox + 2.7, -0.05, 0.0, oz, oz + 0.43, tile)
        box(ox + 6.3, ox + 7.8, -0.05, 0.0, oz, oz + 0.96, tile)
        box(ox + 6.3, ox + 7.8, -0.3, 0.0, oz + 0.96, oz + 1.04, metal)
        quad((ox, -1.8, oz + 2.72), (ox + W, -1.8, oz + 2.72), (ox + W, -0.0, oz + 3.02), (ox, -0.0, oz + 3.02), tin)
        box(ox, ox + W, -1.84, -1.8, oz + 2.62, oz + 2.84, metal)
        for x in (ox + 0.15, ox + 4.1):
            box(x, x + 0.09, -1.76, -1.67, oz, oz + 2.7, metal)
        for i, (a, c, m, t, h) in enumerate(((0.2, 2.7, 0, 1, 0.74), (2.8, 4.05, 3, 2, 0.58), (4.2, 6.2, 1, 4, 0.7), (6.3, 7.8, 2, 1, 0.64))):
            box(ox + a, ox + c, -0.12 - 0.02 * i, 0.0, oz + 3.16, oz + 3.16 + h, signs[m])
            letters(ox + a + 0.12, ox + c - 0.12, oz + 3.31, oz + 3.02 + h, -0.12 - 0.02 * i, signs[t], step=0.2, gap=6)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.32, oz + H - 0.16, wall)
        box(ox, ox + W, -0.07, 0.0, oz + H - 0.42, oz + H - 0.32, metal)
    periodic(b)


def roof():
    """Double-Roman tiles or painted sheets: rolls down the slope, faint laps across it, all the colour in the tint."""
    m = Mat('rolls', tint=1.0, rough=0.8)
    nt = m.nt
    u, v = stripes(nt, 0.25, 'u'), stripes(nt, 0.42, 'v')
    wave = _math(nt, 'POWER', _math(nt, 'MULTIPLY_ADD', _math(nt, 'SINE', _math(nt, 'MULTIPLY', u, 6.2832)), 0.5, 0.5), 0.6)
    lap = _math(nt, 'POWER', v, 0.22)
    age, fine = pnoise(nt, scale=0.7, detail=4, rough=0.6, seed=91), pnoise(nt, scale=5.0, detail=3, rough=0.6, seed=92)
    f = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY_ADD', wave, 0.34, 0.66), _math(nt, 'MULTIPLY_ADD', lap, 0.26, 0.74))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', age, 0.34, 0.83))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', fine, 0.2, 0.9))
    m.color = _mul_color(nt, srgb((228, 226, 220)), f)
    m.height, m.bump_strength, m.bump_distance = _math(nt, 'ADD', wave, _math(nt, 'MULTIPLY', lap, -0.25)), 0.7, 0.035
    sheet(m.finish())


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('south_africa_bokaap', bokaap, 'facade', 8.0, 6.2, 2),
    ('south_africa_suburb', suburb, 'facade', 8.0, 5.7, 2),
    ('south_africa_facebrick', facebrick, 'facade', 8.0, 5.8, 2),
    ('south_africa_streamline', streamline, 'facade', 8.0, 6.2, 2),
    ('south_africa_lace', lace, 'facade', 8.0, 6.8, 2),
    ('south_africa_sandstone', sandstone, 'facade', 8.0, 9.0, 2),
    ('south_africa_shops', shops, 'ground', 8.0, 4.4, 1),
    ('south_africa_rolls', roof, 'roof', 5.0, 5.0, 0),
]
