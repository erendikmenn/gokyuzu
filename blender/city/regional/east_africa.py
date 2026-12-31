"""The building set of East Africa (world map: src/maps/world/city-regions.js 'east_africa').

Eight cells, in the order of the runtime's regional slots: the tall tenements of Nairobi's Eastlands, the coral rag
and carved balconies of the Swahili coast, grey Nairobi stone, slabs with sun shades, bungalows, the civic buildings
of 1910-60, dukas painted from top to bottom, corrugated sheets.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone,
                        m_concrete, m_corrugated)
import photo
from america import letters, lit_glass, rail
from italy import arch, glass, pick, ring, surround, window
from africa import (blind, claustra, cloth, cooler, coolers, glass_louvres, grille, iron, pointed, sheet_roof, washing)


def tenement():
    """Pipeline, Eastleigh, Zimmerman, Kampala, Addis: six floors of single rooms since 1990, bright render between
    grey slabs, open galleries, washing from end to end."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (234, 218, 180), dirt=0.24), m_concrete('slab', (196, 190, 176), tint=0.3, joints=None, stains=0.3)
    steel, metal, white = m_plain('steel', (76, 66, 58), rough=0.5, noise=0.04), iron((64, 66, 68)), m_plain('white', (236, 234, 226), rough=0.8, noise=0.06)
    door, line = [m_plain('door0', (44, 92, 130), rough=0.6, noise=0.1), m_plain('door1', (120, 60, 44), rough=0.6, noise=0.1)], cloth()
    gl = glass(231)

    def b(ox, oz):
        rnd = random.Random(231)
        for f in range(2):
            z = oz + f * fh
            log, wins = (ox + 0.25, ox + 3.7, z + 0.1, z + 2.6), [(ox + 4.55, ox + 5.65, z + 0.9, z + 2.1), (ox + 6.5, ox + 7.4, z + 0.9, z + 2.1)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], wall)
            reveal(*log, 1.05, wall)
            quad((log[0], 1.05, log[2]), (log[1], 1.05, log[2]), (log[1], 1.05, log[3]), (log[0], 1.05, log[3]), wall)
            for k, (a, c) in enumerate(((0.45, 1.25), (2.3, 3.1))):
                quad((ox + a, 1.03, z + 0.12), (ox + c, 1.03, z + 0.12), (ox + c, 1.03, z + 2.1), (ox + a, 1.03, z + 2.1), door[(k + f) % 2])
            window(ox + 1.45, ox + 2.05, z + 1.0, z + 2.1, pick(gl, rnd), steel, depth=0.05, y=0.97, mullions=(2, 1), fw=0.05)
            box(log[0] - 0.1, log[1] + 0.1, -0.12, 0.0, z + 0.1, z + 0.55, white if f else wall)
            rail(log[0], log[1], z + 0.5, -0.08, metal, h=0.6, step=0.16)
            washing(log[0] + 0.1, log[1] - 0.1, z + 2.35, 0.1 - 0.25 * f, line, rnd)
            for i, h in enumerate(wins):
                reveal(*h, 0.13, white)
                window(*h, pick(gl, rnd), steel, depth=0.13, mullions=(3 - i, 2), fw=0.04)
                grille(*h, 0.02, metal, step=0.2, bars=2)
                box(h[0] - 0.08, h[1] + 0.08, -0.08, 0.0, h[2] - 0.09, h[2], white)
            box(ox, ox + W, -0.16, 0.0, z - 0.1, z + 0.09, slab)
        for x in (ox + 3.95, ox + 7.72):
            box(x, x + 0.26, -0.09, 0.0, oz + 0.09, oz + H - 0.1, white)
        box(ox + 5.95, ox + 6.05, -0.1, 0.0, oz, oz + H, metal)
    periodic(b)


def swahili():
    """Stone Town, Mombasa, Lamu, Bagamoyo: coral rag under lime grey with rain, fretted
    balconies of teak, studded shutters under a carved lintel, pointed and round heads."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (232, 224, 204), dirt=0.34), m_plain('trim', (236, 230, 214), rough=0.92, noise=0.12, tint=0.4)
    teak, light, dark = m_plain('teak', (106, 72, 48), rough=0.75, noise=0.12), m_plain('light', (134, 98, 66), rough=0.75, noise=0.1), m_plain('dark', (50, 36, 28), rough=0.8)
    brass, leaf = m_plain('brass', (186, 146, 66), rough=0.4, metal=0.5, noise=0.05), m_corrugated('leaf', (70, 104, 88), period=0.085, tint=0.0, rough=0.7, metal=0.0, axis='v')
    gl = glass(232)

    def b(ox, oz):
        rnd = random.Random(232)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 4.75, ox + 5.65, z + 0.7, z + 2.5), (ox + 6.45, ox + 7.35, z + 0.7, z + 2.5)]
            other = (ox + 1.15, ox + 2.85, z + 0.75, z + 2.75) if f == 0 else (ox + 1.4, ox + 2.6, z + 0.12, z + 2.3)
            wall_with_holes(ox, ox + W, z, z + fh, [other, *wins], wall)
            for i, h in enumerate(wins):
                reveal(*h, 0.3, wall)
                pointed(h[0], h[1], h[3] - 0.5, h[3], wall, 0.28)
                window(*h, pick(gl, rnd), teak, depth=0.3, mullions=(2, 3), fw=0.06)
                for a in ((h[0] + 0.02,) if (i + f) % 2 else (h[0] + 0.02, (h[0] + h[1]) / 2 + 0.01)):
                    box(a, a + 0.42, 0.08, 0.13, h[2] + 0.03, h[3] - 0.5, leaf)
                box(h[0] - 0.1, h[1] + 0.1, -0.09, 0.0, h[2] - 0.12, h[2], trim)
            if f == 0:   # a heavy frame, a carved lintel, brass studs on closed leaves
                h = other
                reveal(*h, 0.2, trim)
                box(h[0], h[0] + 0.24, -0.04, 0.2, h[2], h[3], teak)
                box(h[1] - 0.24, h[1], -0.04, 0.2, h[2], h[3], teak)
                box(h[0] + 0.24, h[1] - 0.24, -0.05, 0.2, h[3] - 0.5, h[3], light)
                for k in range(5):
                    q = h[0] + 0.38 + k * 0.235
                    prism([(q - 0.09, h[3] - 0.25), (q, h[3] - 0.4), (q + 0.09, h[3] - 0.25), (q, h[3] - 0.1)], -0.075, -0.05, dark)
                quad((h[0], 0.18, h[2]), (h[1], 0.18, h[2]), (h[1], 0.18, h[3]), (h[0], 0.18, h[3]), dark)
                for k in range(5):
                    for j in range(5):
                        x, q = h[0] + 0.38 + k * 0.235, h[2] + 0.2 + j * 0.31
                        box(x - 0.03, x + 0.03, 0.13, 0.18, q - 0.03, q + 0.03, brass)
                box(h[0] - 0.1, h[1] + 0.1, -0.12, 0.0, h[2] - 0.13, h[2], trim)
            else:
                reveal(*other, 0.2, trim)
                window(*other, pick(gl, rnd), teak, depth=0.2, mullions=(2, 3), fw=0.07)
        # The balcony: posts, a fretted apron and valance, a tin roof of its own.
        a, c, z = ox + 0.35, ox + 3.65, oz + fh
        box(a, c, -1.05, 0.0, z - 0.06, z + 0.07, teak)
        for k in range(4):
            x = a + k * (c - a - 0.1) / 3
            box(x, x + 0.1, -1.03, -0.93, z + 0.07, z + 2.62, teak)
        claustra(a + 0.1, c - 0.1, z + 0.12, z + 0.92, -1.01, light, size=0.27, kind='diamond', thick=0.03)
        claustra(a + 0.1, c - 0.1, z + 2.3, z + 2.58, -1.01, light, size=0.28, kind='cross', thick=0.03)
        box(a, c, -1.06, -0.9, z + 0.92, z + 0.99, teak)
        quad((a - 0.12, -1.25, z + 2.6), (c + 0.12, -1.25, z + 2.6), (c + 0.12, -0.01, z + 2.92), (a - 0.12, -0.01, z + 2.92), m_tin)
        for k in range(4):
            x = a + 0.1 + k * 0.98
            prism([(x, z - 0.06), (x + 0.12, z - 0.06), (x + 0.12, z - 0.4), (x, z - 0.4)], -0.45, 0.0, teak)
        box(ox, ox + W, -0.05, 0.0, oz + H - 0.2, oz + H - 0.05, trim)

    m_tin = m_corrugated('tin', (168, 146, 126), period=0.1, tint=0.0, rough=0.7, metal=0.2, axis='u')
    periodic(b)


def bluestone():
    """Nairobi since 1920: rough courses of grey-green volcanic stone with raised pointing, steel casements painted
    white, a concrete lintel band."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (190, 186, 172), tint=0.85, block=(0.45, 0.225), rough=0.95, var=0.2, joint=0.014)
    conc, white, metal = m_plain('conc', (222, 216, 200), rough=0.9, noise=0.12, tint=0.3), m_plain('white', (232, 230, 222), rough=0.6, noise=0.03), iron()
    gl = glass(233)

    def b(ox, oz):
        rnd = random.Random(233)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.75, ox + 2.85, z + 0.9, z + 2.2), (ox + 4.75, ox + 6.0, z + 0.9, z + 2.2), (ox + 6.75, ox + 7.35, z + 1.4, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.18, conc)
                window(*h, pick(gl, rnd), white, depth=0.18, mullions=((4, 2, 1)[i], 3), fw=0.035)
                grille(*h, 0.05, metal, step=0.26, bars=3)
                box(h[0] - 0.1, h[1] + 0.1, -0.09, 0.0, h[2] - 0.1, h[2], conc)
            box(ox, ox + W, -0.02, 0.0, z + 2.22, z + 2.46, conc)
        box(ox + 3.45, ox + 3.87, -0.16, 0.0, oz, oz + H - 0.12, wall)
        box(ox + 7.6, ox + 7.7, -0.09, 0.0, oz, oz + H, white)
        box(ox, ox + W, -0.08, 0.0, oz + H - 0.14, oz + H - 0.02, conc)
    periodic(b)


def shades():
    """Moi Avenue, Samora Avenue, Piassa and Bole, 1955-2005: ribbons of tinted glass between slabs, a grid of concrete
    shades, spandrels in cream and terracotta render."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, conc = photo.plaster('wall', (228, 216, 192), dirt=0.2), m_concrete('conc', (226, 220, 206), tint=0.5, joints=None, stains=0.24)
    frame, parts = m_plain('frame', (92, 84, 74), rough=0.4, metal=0.3, noise=0.0), coolers()
    roll = m_plain('roll', (206, 198, 178), rough=0.85, noise=0.06)
    gl = glass(234, tint_color=(0.09, 0.1, 0.09))

    def b(ox, oz):
        rnd = random.Random(234)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + i * W / 4 + 0.13, ox + (i + 1) * W / 4 - 0.13, z + 0.98, z + 2.5) for i in range(4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.2, conc)
                window(*h, pick(gl, rnd), frame, depth=0.2, mullions=(2, 1), transom=0.7, fw=0.05)
                blind(*h, (0.0, 0.4, 0.0, 0.0, 0.6, 0.0, 0.0, 0.3)[4 * f + i], roll, y=0.12)
            box(ox, ox + W, -0.62, 0.0, z + 2.55, z + 2.66, conc)
            box(ox, ox + W, -0.62, -0.54, z + 2.66, z + 2.86, conc)
            box(ox, ox + W, -0.1, 0.0, z + 0.84, z + 0.93, conc)
            cooler(ox + 2.6 + 2.0 * f, z + 0.24, parts)
        for i in range(4):
            x = ox + i * W / 4
            box(x - 0.06, x + 0.06, -0.52, 0.0, oz, oz + H, conc)
    periodic(b)


def bungalow():
    """Karen, Kololo, Oyster Bay, Kigali's hills: stone to the sill and pale render above, steel casements with bars, a
    verandah, a chimney breast."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, base = photo.plaster('wall', (236, 226, 202), dirt=0.2), m_stone('base', (166, 158, 144), tint=0.1, block=(0.45, 0.225), rough=0.95, var=0.22, joint=0.014)
    white, metal, wood = m_plain('white', (238, 235, 226), rough=0.7, noise=0.06), iron((72, 68, 62)), m_plain('wood', (112, 70, 46), rough=0.65, noise=0.12)
    gl = glass(235)

    def b(ox, oz):
        rnd = random.Random(235)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.65, ox + 2.25, z + 0.95, z + 2.15), (ox + 2.75, ox + 3.6, z + (0.05 if f == 0 else 0.95), z + 2.15), (ox + 5.6, ox + 7.3, z + 0.95, z + 2.15)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, white)
                if i == 1 and f == 0:
                    quad((h[0], 0.14, h[2]), (h[1], 0.14, h[2]), (h[1], 0.14, h[3]), (h[0], 0.14, h[3]), wood)
                    for k in range(3):
                        box(h[0] + 0.12, h[1] - 0.12, 0.11, 0.14, h[2] + 0.18 + k * 0.62, h[2] + 0.64 + k * 0.62, wood)
                    continue
                window(*h, pick(gl, rnd), white, depth=0.15, mullions=(1 if i == 1 else 3, 2), fw=0.04)
                grille(*h, 0.03, metal, step=0.19, bars=2)
                box(h[0] - 0.08, h[1] + 0.08, -0.1, 0.0, h[2] - 0.09, h[2], white)
            box(ox, ox + 2.72, -0.05, 0.0, z, z + 0.84, base)
            box(ox + 3.63, ox + W, -0.05, 0.0, z, z + 0.84, base)
            if f:
                box(ox + 2.72, ox + 3.63, -0.05, 0.0, z, z + 0.84, base)
        box(ox + 4.35, ox + 5.15, -0.32, 0.0, oz, oz + H - 0.02, base)
        for x in (ox + 0.3, ox + 3.68):
            box(x, x + 0.16, -1.0, -0.84, oz, oz + fh - 0.16, white)
        box(ox + 0.2, ox + 3.95, -1.05, 0.0, oz + fh - 0.18, oz + fh - 0.02, white)
        box(ox, ox + W, -0.15, 0.0, oz + H - 0.16, oz + H - 0.03, wood)
    periodic(b)


def civic():
    """Law courts, stations, cathedrals and banks, 1910-60: dressed cream stone, paired columns through two floors,
    round-headed windows, a deep plain cornice."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (222, 210, 182), tint=0.6, block=(0.9, 0.45), rough=0.9, var=0.09, joint=0.009)
    light, steel = m_plain('light', (234, 224, 200), rough=0.88, noise=0.08, tint=0.5), m_plain('steel', (70, 78, 72), rough=0.5, noise=0.05)
    gl = glass(236)

    def b(ox, oz):
        rnd = random.Random(236)
        for h in range(2):
            x = ox + h * W / 2
            low, up = (x + 1.15, x + 2.85, oz + 0.9, oz + 4.0), (x + 1.25, x + 2.75, oz + 5.0, oz + 7.1)
            wall_with_holes(x, x + W / 2, oz, oz + H, [low, up], wall)
            reveal(*low, 0.45, light)
            arch(low[0], low[1], low[3] - 0.85, wall, 0.4)
            ring(low[0], low[1], low[3] - 0.85, light, w=0.24, out=0.08)
            window(*low, pick(gl, rnd), steel, depth=0.45, mullions=(4, 4), fw=0.05)
            reveal(*up, 0.35, light)
            window(*up, pick(gl, rnd), steel, depth=0.35, mullions=(4, 4), fw=0.045)
            surround(*up, light, w=0.2, out=0.08, head=0.12)
            for s in (-0.42, 0.18):   # columns, eight-sided shafts
                a = x + s
                box(a - 0.05, a + 0.29, -0.52, 0.0, oz + 0.3, oz + 0.62, light)
                box(a + 0.0, a + 0.24, -0.46, -0.14, oz + 0.62, oz + 7.1, light)
                box(a - 0.04, a + 0.28, -0.4, -0.2, oz + 0.62, oz + 7.1, light)
                box(a - 0.07, a + 0.31, -0.54, 0.0, oz + 7.1, oz + 7.34, light)
        box(ox, ox + W, -0.58, 0.0, oz + 7.42, oz + 7.9, light)
        box(ox, ox + W, -0.8, 0.0, oz + 7.9, oz + 8.16, light)
        box(ox, ox + W, -0.2, 0.0, oz + 8.4, oz + 8.72, light)
        box(ox, ox + W, -0.56, 0.0, oz, oz + 0.3, wall)
    periodic(b)


def shops():
    """The dukas: every front painted by a brand in red, green, blue or yellow, barred counters, a verandah roof on
    posts, sacks and jerrycans on the step."""
    W, H = Cell.W, Cell.H
    signs = [m_plain(f'sign{i}', c, rough=0.7, noise=0.12) for i, c in enumerate([(188, 42, 36), (58, 140, 70), (40, 94, 152), (236, 192, 56), (238, 234, 224)])]
    metal, dark, wood = iron((60, 62, 62)), m_plain('dark', (52, 46, 40), rough=0.9, noise=0.06), m_plain('wood', (134, 98, 66), rough=0.85, noise=0.14)
    tin, steel = m_corrugated('tin', (156, 124, 102), period=0.12, tint=0.0, rough=0.7, metal=0.2, axis='u'), m_corrugated('steel', (84, 112, 128), period=0.12, tint=0.0, rough=0.55, metal=0.2, axis='v')
    lit = lit_glass(237, [(0.28, 0.22, 0.13), (0.22, 0.22, 0.18)])
    step = m_plain('step', (150, 138, 122), rough=0.95, noise=0.14)

    def b(ox, oz):
        rnd = random.Random(237)
        units = [(0.0, 2.6, 0, (0.35, 1.2, 1.0), (1.5, 2.35, 0.3)), (2.6, 4.0, 3, (2.85, 3.75, 0.3), None), (4.0, 6.2, 1, (4.3, 5.1, 0.3), (5.3, 5.95, 1.0)), (6.2, 8.0, 2, (6.5, 7.7, 0.3), None)]
        top = oz + 2.55
        for i, (a, c, m, *open_) in enumerate(units):
            holes = [(ox + p, ox + q, oz + z, top) for p, q, z in (o for o in open_ if o)]
            wall_with_holes(ox + a, ox + c, oz, oz + H, holes, signs[m])
            for j, h in enumerate(holes):
                reveal(*h, 0.25, dark)
                if i == 1:
                    quad((h[0], 0.12, h[2]), (h[1], 0.12, h[2]), (h[1], 0.12, h[3]), (h[0], 0.12, h[3]), steel)
                    continue
                quad((h[0], 0.25, h[2]), (h[1], 0.25, h[2]), (h[1], 0.25, h[3]), (h[0], 0.25, h[3]), lit[(i + j) % 2])
                for k in range(3):
                    q = h[2] + 0.35 + k * 0.55
                    if q < top - 0.4:
                        box(h[0], h[1], 0.16, 0.24, q, q + 0.03, wood)
                        for t in range(3):
                            x = h[0] + 0.06 + t * (h[1] - h[0] - 0.1) / 3
                            box(x, x + 0.17, 0.13 + 0.004 * t, 0.23, q + 0.03, q + 0.26 + 0.04 * t, signs[rnd.randrange(5)])
                if h[2] > oz + 0.9:
                    grille(*h, 0.02, metal, step=0.12, bars=3)
                    box(h[0] - 0.1, h[1] + 0.1, -0.22, 0.0, h[2] - 0.06, h[2], wood)
            letters(ox + a + 0.2, ox + c - 0.15, oz + 3.3, oz + 3.72, 0.0, signs[4 if m != 3 else 0], step=0.2, gap=6)
            letters(ox + a + 0.25, ox + c - 0.2, oz + 3.86, oz + 4.02, 0.0, signs[3 if m != 3 else 2], step=0.14, gap=5)
        quad((ox, -1.5, oz + 2.62), (ox + W, -1.5, oz + 2.62), (ox + W, -0.0, oz + 3.08), (ox, -0.0, oz + 3.08), tin)
        for x in (ox + 0.1, ox + 2.62, ox + 5.15):
            box(x, x + 0.1, -1.45, -1.35, oz + 0.16, oz + 2.62, wood)
        box(ox, ox + W, -1.4, 0.0, oz, oz + 0.16, step)
        for k, (x, m) in enumerate(((2.0, 3), (5.25, 2), (5.6, 3), (7.75, 4))):
            box(ox + x, ox + x + 0.24, -0.5 - 0.02 * k, -0.15, oz + 0.16, oz + 0.55 + 0.05 * k, signs[m])
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.18, oz + H - 0.04, step)
    periodic(b)


def roof():
    sheet_roof(0.34)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('east_africa_shades', shades, 'facade', 8.0, 6.2, 2),
    ('east_africa_bungalow', bungalow, 'facade', 8.0, 5.8, 2),
    ('east_africa_bluestone', bluestone, 'facade', 8.0, 6.0, 2),
    ('east_africa_tenement', tenement, 'facade', 8.0, 5.8, 2),
    ('east_africa_swahili', swahili, 'facade', 8.0, 6.6, 2),
    ('east_africa_civic', civic, 'facade', 8.0, 9.0, 2),
    ('east_africa_shops', shops, 'ground', 8.0, 4.4, 1),
    ('east_africa_sheets', roof, 'roof', 5.0, 5.0, 0),
]
