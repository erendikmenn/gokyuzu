"""The building set of the islands (world map: src/maps/world/city-regions.js 'sri_lanka'): Sri Lanka and the Maldives.

Eight cells, in the order of the runtime's regional slots: the Dutch verandahs of Galle, red and white Colombo Fort,
flats with rows of vent blocks, bungalows under wide eaves, the thin bright towers of Malé, white colonnades.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_concrete,
                        m_corrugated)
import photo
from america import awning, letters, lit_glass, rail
from italy import arch, glass, louvres, pick, ring, surround, window
from africa import (claustra, cloth, cooler, coolers, glass_louvres, grille, iron, washing)
from asia import lotus, paints, sunshade


def galle():
    """Galle Fort, Jaffna, Negombo, Matara, 1690-1850: thick lime-washed walls, plastered columns or timber posts under
    the eave, tall doors with a fretted fanlight, slatted leaves."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, lime = photo.plaster('wall', (242, 232, 208), dirt=0.3), m_plain('lime', (246, 241, 228), rough=0.92, noise=0.14, tint=0.25)
    wood, leaf, dark = m_plain('wood', (112, 76, 50), rough=0.75, noise=0.14), louvres('green'), m_plain('dark', (54, 42, 34), rough=0.9)
    gl = glass(351)

    def b(ox, oz):
        rnd = random.Random(351)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.8, ox + 1.8, z + (0.12 if f else 0.7), z + 2.5), (ox + 2.5, ox + 3.5, z + 0.7, z + 2.5), (ox + 4.7, ox + 5.7, z + 0.7, z + 2.5), (ox + 6.4, ox + 7.4, z + (0.12 if f else 0.7), z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.34, lime)
                window(*h, pick(gl, rnd), wood, depth=0.32, mullions=(2, 1), fw=0.06)
                top = h[3] - 0.55
                claustra(h[0] + 0.05, h[1] - 0.05, top + 0.05, h[3] - 0.04, 0.16, wood, size=0.24, kind='diamond', thick=0.03)
                box(h[0], h[1], 0.12, 0.3, top - 0.03, top + 0.05, wood)
                for s in (0, 1):
                    if (i + s + f) % 3:
                        box(h[0] + 0.02 + s * 0.49, h[0] + 0.49 + s * 0.49, 0.1, 0.16, h[2] + 0.02, top - 0.03, leaf)
                for a in (h[0] - 0.15, h[1]):
                    box(a, a + 0.15, -0.035, 0.0, h[2] - 0.12, h[3], lime)
                box(h[0] - 0.15, h[1] + 0.15, -0.035, 0.0, h[3], h[3] + 0.16, lime)
                if h[2] > z + 0.5:
                    box(h[0] - 0.2, h[1] + 0.2, -0.1, 0.0, h[2] - 0.12, h[2], lime)
            box(ox, ox + W, -0.07, 0.0, z + fh - 0.2, z + fh - 0.06, lime)
        # The verandah above, on round columns.
        z = oz + fh
        box(ox, ox + W, -1.2, 0.0, z - 0.06, z + 0.1, wood)
        rail(ox, ox + W, z + 0.1, -1.14, lime, h=0.82, step=0.25, thick=0.07)
        for k in range(2):
            x = ox + 0.06 + k * 4
            box(x - 0.05, x + 0.33, -1.2, -0.82, z + 0.1, z + 0.32, lime)
            for d, (p, q) in ((0.0, (-1.1, -0.92)), (0.05, (-1.15, -0.87))):
                box(x + d, x + 0.28 - d, p, q, z + 0.32, z + 2.42, lime)
            box(x - 0.05, x + 0.33, -1.19, -0.83, z + 2.42, z + 2.58, lime)
        box(ox, ox + W, -1.17, -0.85, z + 2.58, z + 2.74, wood)
        box(ox, ox + W, -0.012, 0.0, oz + 0.0, oz + 0.38, dark)
    periodic(b)


def fort():
    """York Street, Pettah, Kandy's Dalada Vidiya, 1880-1925: red brick banded with cream, round heads, big pediments,
    an arcade of piers."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (186, 92, 70), mortar=(0.54, 0.42, 0.34), tint=0.5, brick=(0.23, 0.07), var=0.18)
    cream, frame, leaf = m_plain('cream', (238, 226, 198), rough=0.86, noise=0.16, tint=0.2), m_plain('frame', (232, 228, 216), rough=0.6, noise=0.05), louvres('sage')
    parts = coolers()
    gl = glass(352)

    def b(ox, oz):
        rnd = random.Random(352)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.65 + i * 1.3 + (0.15 if i > 1 else 0) + (0.95 if i > 1 else 0), ox + 1.6 + i * 1.3 + (0.15 if i > 1 else 0) + (0.95 if i > 1 else 0), z + 0.8, z + 2.8) for i in range(4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, brick)
            for i, h in enumerate(holes):
                reveal(*h, 0.28, cream)
                window(*h, pick(gl, rnd), frame, depth=0.28, mullions=(2, 1), transom=0.74, fw=0.05)
                if f == 0:
                    arch(h[0], h[1], h[3] - 0.475, brick, 0.26)
                    ring(h[0], h[1], h[3] - 0.475, cream, w=0.16, out=0.07)
                else:
                    box(h[0] - 0.12, h[1] + 0.12, -0.08, 0.0, h[3], h[3] + 0.2, cream)
                if (i + f) % 2:
                    box(h[0] + 0.02, h[0] + 0.46, 0.12, 0.17, h[2] + 0.02, h[2] + 1.44, leaf)
                box(h[0] - 0.14, h[1] + 0.14, -0.13, 0.0, h[2] - 0.13, h[2], cream)
            # Bands of cream run between the windows.
            edges = [ox] + [e for h in holes for e in (h[0], h[1])] + [ox + W]
            for k in range(0, len(edges), 2):
                for q in (1.05, 1.6, 2.15):
                    box(edges[k], edges[k + 1], -0.03, 0.0, z + q, z + q + 0.2, cream)
            box(ox, ox + W, -0.18, 0.0, z + fh - 0.16, z + fh - 0.0, cream)
            box(ox, ox + W, -0.1, 0.0, z + fh - 0.3, z + fh - 0.16, cream)
        for x in (ox + 3.75, ox + 7.75):
            box(x, x + 0.5, -0.22, 0.0, oz, oz + H - 0.3, brick)
            for k in range(6):
                box(x - 0.02, x + 0.52, -0.25, 0.0, oz + 0.3 + k * 1.15, oz + 0.55 + k * 1.15, cream)
        cooler(ox + 5.3, oz + 0.12, parts)
        cooler(ox + 1.3, oz + fh + 0.12, parts)
    periodic(b)


def vents():
    """Wellawatte, Dehiwala, Maligawatta, Kandy, since 1960: rain-streaked render, a panel of vent blocks for every
    stair and kitchen, louvred glass, slabs for shade, balconies with block parapets."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (236, 224, 196), dirt=0.38), m_concrete('slab', (212, 206, 190), tint=0.45, joints=None, stains=0.38)
    block, frame, dark = m_plain('block', (232, 226, 210), rough=0.92, noise=0.18, tint=0.4), m_plain('frame', (134, 92, 62), rough=0.7, noise=0.1), m_plain('dark', (62, 58, 54), rough=0.95)
    line, parts, metal = cloth(), coolers(), iron((200, 200, 194))
    gl = glass(353)

    def b(ox, oz):
        rnd = random.Random(353)
        for f in range(2):
            z = oz + f * fh
            log, vent, win = (ox + 0.4, ox + 3.1, z + 0.12, z + 2.5), (ox + 4.35, ox + 5.35, z + 0.3, z + 2.6), (ox + 5.95, ox + 7.45, z + 0.85, z + 2.2)
            wall_with_holes(ox, ox + W, z, z + fh, [log, vent, win], wall)
            reveal(*log, 1.0, wall)
            quad((log[0], 1.0, log[2]), (log[1], 1.0, log[2]), (log[1], 1.0, log[3]), (log[0], 1.0, log[3]), wall)
            window(ox + 0.8, ox + 2.4, z + 0.14, z + 2.1, pick(gl, rnd), frame, depth=0.05, y=0.92, mullions=(3, 1), transom=0.78, fw=0.06)
            box(log[0] - 0.1, log[1] + 0.1, -0.3, 0.0, z - 0.02, z + 0.14, slab)
            claustra(log[0] - 0.05, log[1] + 0.05, z + 0.14, z + 0.86, -0.27, block, size=0.36, kind='cross' if f else 'diamond', thick=0.06)
            box(log[0] - 0.1, log[1] + 0.1, -0.31, -0.12, z + 0.86, z + 0.95, slab)
            washing(log[0] + 0.1, log[1] - 0.1, z + 2.2, 0.15, line, rnd)
            reveal(*vent, 0.3, block)
            quad((vent[0], 0.3, vent[2]), (vent[1], 0.3, vent[2]), (vent[1], 0.3, vent[3]), (vent[0], 0.3, vent[3]), dark)
            claustra(*vent, 0.02, block, size=0.25, kind='grid', thick=0.07)
            reveal(*win, 0.15, slab)
            glass_louvres(win[0], win[1], win[2], win[3], pick(gl, rnd), metal, depth=0.14, leaves=3)
            box(win[0] - 0.25, win[1] + 0.25, -0.62, 0.0, win[3] + 0.1, win[3] + 0.2, slab)
            box(win[0] - 0.1, win[1] + 0.1, -0.08, 0.0, win[2] - 0.1, win[2], slab)
            box(ox, ox + W, -0.045, 0.0, z + fh - 0.12, z + fh - 0.0, slab)
            cooler(ox + 6.2, z + 0.2, parts)
        box(ox + 3.5, ox + 3.82, -0.4, 0.0, oz, oz + H, slab)
        box(ox + 7.75, ox + 7.85, -0.12, 0.0, oz, oz + H, metal)
    periodic(b)


def bungalow():
    """Cinnamon Gardens, Kandy's hillsides, every village road: white or pastel render, wide timber lights in threes with
    a pierced panel above, a plinth of dark red, timber rafters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = photo.plaster('wall', (244, 236, 216), dirt=0.24), m_plain('white', (246, 243, 234), rough=0.85, noise=0.1, tint=0.15)
    wood, red, metal = m_plain('wood', (124, 78, 48), rough=0.65, noise=0.12), m_plain('red', (146, 66, 52), rough=0.7, noise=0.14), iron((62, 56, 50))
    green, stone = m_plain('green', (62, 104, 48), rough=0.95, noise=0.42), m_stone('stone', (150, 138, 122), tint=0.15, block=(0.5, 0.3), rough=0.95, var=0.28, joint=0.016)
    gl = glass(354)

    def b(ox, oz):
        rnd = random.Random(354)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 2.7, z + 0.85, z + 2.05), (ox + 4.5, ox + 5.5, z + 0.85, z + 2.05), (ox + 6.1, ox + 7.5, z + 0.85, z + 2.05)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, white)
                window(*h, pick(gl, rnd), wood, depth=0.15, mullions=((4, 2, 3)[i], 1), fw=0.075)
                grille(*h, 0.05, metal, step=0.2, bars=3)
                claustra(h[0], h[1], h[3] + 0.14, h[3] + 0.4, -0.012, white, size=0.24, kind='diamond', thick=0.035)
                box(h[0] - 0.12, h[1] + 0.12, -0.1, 0.0, h[2] - 0.1, h[2], white)
                box(h[0] - 0.12, h[1] + 0.12, -0.05, 0.0, h[3] + 0.02, h[3] + 0.12, wood)
            box(ox, ox + W, -0.02, 0.0, z + 0.0, z + 0.4, red if f == 0 else white)
            for k in range(14):
                x = ox + 0.2 + k * W / 14
                box(x, x + 0.09, -0.5, 0.0, z + fh - 0.22, z + fh - 0.1, wood)
            box(ox, ox + W, -0.54, 0.0, z + fh - 0.1, z + fh - 0.03, wood)
        box(ox + 3.15, ox + 4.05, -0.2, 0.0, oz + 0.0, oz + H - 0.25, stone)
        for k in range(6):
            x = ox + 4.4 + k * 0.52
            box(x, x + 0.46, -0.4 - 0.012 * k, 0.0, oz, oz + 0.5 + 0.09 * (k % 3), green)
    periodic(b)


def male():
    """Malé, Hulhumalé, new Colombo 3 and 4: ten floors on a fisherman's plot, coral, turquoise and white render, narrow
    balconies one above the other, blue glass, tanks and coolers."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (242, 230, 206), dirt=0.24), m_plain('trim', (246, 244, 238), rough=0.75, noise=0.08, tint=0.15)
    accent, alu = photo.plaster('accent', (120, 172, 176), dirt=0.2, tint=0.3), m_plain('alu', (216, 220, 220), rough=0.4, metal=0.3, noise=0.0)
    steel, parts, line = m_plain('steel', (198, 202, 204), rough=0.35, metal=0.5, noise=0.0), coolers(), cloth()
    pane = m_plain('pane', (104, 146, 160), rough=0.1, noise=0.05)
    gl = glass(355, tint_color=(0.05, 0.085, 0.11))

    def b(ox, oz):
        rnd = random.Random(355)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 2.1, z + 0.14, z + 2.35), (ox + 2.75, ox + 3.6, z + 0.8, z + 2.35), (ox + 4.4, ox + 5.3, z + 0.8, z + 2.35), (ox + 5.95, ox + 7.45, z + 0.14, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.18, trim)
                window(*h, pick(gl, rnd), alu, depth=0.18, mullions=(2, 1), transom=0.76 if i in (1, 2) else None, fw=0.05)
                if i in (0, 3):
                    a, c = h[0] - 0.25, h[1] + 0.25
                    box(a, c, -0.95, 0.0, z - 0.08, z + 0.12, trim)
                    if (i + f) % 2:
                        box(a + 0.04, c - 0.04, -0.9, -0.87, z + 0.17, z + 0.95, pane)
                        box(a, c, -0.92, -0.85, z + 0.95, z + 1.01, steel)
                    else:
                        rail(a, c, z + 0.12, -0.9, steel, h=0.9, step=0.12, thick=0.022)
                        washing(a + 0.05, c - 0.1, z + 1.3, -0.72, line, rnd)
                else:
                    box(h[0] - 0.12, h[1] + 0.12, -0.42, 0.0, h[3] + 0.06, h[3] + 0.15, trim)
                    box(h[0] - 0.08, h[1] + 0.08, -0.07, 0.0, h[2] - 0.08, h[2], trim)
            cooler(ox + 2.8, z + 0.14, parts)
            cooler(ox + 4.5, z + 0.14, parts)
            box(ox + 2.45, ox + 5.6, -0.02, 0.0, z + fh - 0.14, z + fh - 0.05, trim)
        box(ox + 3.8, ox + 4.2, -0.3, 0.0, oz, oz + H, accent)
        box(ox + 7.8, ox + 8.2, -0.14, 0.0, oz, oz + H, accent)
    periodic(b)


def colonnade():
    """The old Parliament, the National Museum, Galle Face, town halls and churches, 1830-1930: white stucco, a storeyed
    arcade on piers with half-round columns, balusters, green leaves."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = photo.plaster('wall', (246, 242, 230), dirt=0.22, tint=0.6), m_plain('white', (248, 246, 238), rough=0.82, noise=0.1, tint=0.2)
    back, frame, leaf = m_plain('back', (214, 206, 188), rough=0.95, noise=0.1, tint=0.4), m_plain('frame', (92, 70, 52), rough=0.65, noise=0.08), louvres('green')
    gl = glass(356)

    def b(ox, oz):
        rnd = random.Random(356)
        for f in range(2):
            z = oz + f * fh
            for h in range(2):
                x = ox + h * W / 2
                x0, x1, z0, z1 = x + 0.85, x + 3.15, z + 0.2, z + 3.85
                wall_with_holes(x, x + W / 2, z, z + fh, [(x0, x1, z0, z1)], wall)
                reveal(x0, x1, z0, z1, 0.55, white)
                arch(x0, x1, z1 - 1.15, wall, 0.5)
                ring(x0, x1, z1 - 1.15, white, w=0.2, out=0.08)
                c = (x0 + x1) / 2
                prism([(c - 0.13, z1 - 0.04), (c + 0.13, z1 - 0.04), (c + 0.2, z1 + 0.34), (c - 0.2, z1 + 0.34)], -0.16, 0.0, white)
                # The room lies behind the gallery.
                win = (c - 0.65, c + 0.65, z0 + 0.02, z0 + 2.55)
                wall_with_holes(x0, x1, z0, z1, [win], back, y=0.55)
                window(*win, pick(gl, rnd), frame, depth=0.12, y=0.55, mullions=(2, 1), transom=0.78, fw=0.055)
                for s in (-1, 1):
                    if (s + h + f) % 4:
                        a = c + (0.67 if s > 0 else -1.12)
                        box(a, a + 0.45, 0.48, 0.54, z0 + 0.02, z0 + 1.95, leaf)
                box(x0, x1, -0.02, 0.14, z0 + 0.88, z0 + 1.0, white)
                for k in range(9):
                    q = x0 + 0.08 + k * (x1 - x0 - 0.26) / 8
                    box(q, q + 0.1, 0.0, 0.12, z0, z0 + 0.88, white)
                for d, p in ((0.0, -0.2), (0.07, -0.27), (0.15, -0.3)):
                    box(x - 0.28 + d, x + 0.28 - d, p, 0.0, z + 0.42, z + fh - 0.72, white)
                box(x - 0.38, x + 0.38, -0.36, 0.0, z + 0.14, z + 0.42, white)
                box(x - 0.36, x + 0.36, -0.35, 0.0, z + fh - 0.72, z + fh - 0.5, white)
                for s in (x0 - 0.12, x1 - 0.12):
                    box(s, s + 0.24, -0.09, 0.0, z1 - 1.3, z1 - 1.15, white)
            box(ox, ox + W, -0.32, 0.0, z + fh - 0.34, z + fh - 0.16, wall)
            box(ox, ox + W, -0.52, 0.0, z + fh - 0.16, z + fh - 0.02, white)
            for k in range(22):
                a = ox + 0.1 + k * W / 22
                box(a, a + 0.14, -0.42, 0.0, z + fh - 0.27, z + fh - 0.165, white)
    periodic(b)


def shops():
    """Pettah and the Galle Road: boards in round Sinhala letters, a bakery, a lottery stall, a pharmacy, shutters, a
    canopy of tiles on timber brackets."""
    W, H = Cell.W, Cell.H
    wall, step = photo.plaster('wall', (220, 206, 176), dirt=0.32, tint=0.0), m_plain('step', (146, 90, 76), rough=0.8, noise=0.16)
    signs = paints([(238, 186, 36), (190, 36, 44), (244, 241, 230), (24, 82, 146), (28, 122, 80), (224, 104, 40)])
    steel, dark, wood = m_corrugated('steel', (142, 152, 152), period=0.09, tint=0.0, rough=0.5, metal=0.3, axis='v'), m_plain('dark', (48, 42, 38), rough=0.85, noise=0.06), m_plain('wood', (112, 76, 50), rough=0.75, noise=0.14)
    tiles_ = m_corrugated('tiles', (168, 96, 70), period=0.2, tint=0.0, rough=0.9, metal=0.0, axis='u')
    lit = lit_glass(357, [(0.36, 0.3, 0.18), (0.28, 0.3, 0.29), (0.34, 0.27, 0.17)])

    def b(ox, oz):
        rnd = random.Random(357)
        bays = [(0.3, 2.0), (2.35, 3.7), (4.3, 5.9), (6.2, 7.7)]
        top = oz + 2.65
        wall_with_holes(ox, ox + W, oz, oz + H, [(ox + a, ox + c, oz + 0.25, top) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            a, c = ox + a, ox + c
            reveal(a, c, oz + 0.25, top, 0.45, dark)
            if i == 1:
                quad((a, 0.1, oz + 0.25), (c, 0.1, oz + 0.25), (c, 0.1, top), (a, 0.1, top), steel)
            else:
                quad((a, 0.45, oz + 0.25), (c, 0.45, oz + 0.25), (c, 0.45, top), (a, 0.45, top), lit[i % 3])
                box(a, c, 0.05, 0.36, oz + 0.25, oz + 1.05, signs[(2, 0, 4, 1)[i]])
                box(a, c, 0.03, 0.4, oz + 1.05, oz + 1.1, wood)
                for j in range(2):
                    q = oz + 1.45 + j * 0.45
                    box(a, c, 0.3, 0.44, q, q + 0.03, wood)
                    for k in range(int((c - a - 0.1) / 0.26)):
                        x = a + 0.06 + k * 0.26
                        box(x, x + 0.2, 0.32 - 0.003 * (k % 3), 0.43, q + 0.03, q + rnd.uniform(0.18, 0.36), signs[rnd.randrange(6)])
            m, t = ((1, 2), (0, 1), (3, 2), (4, 0))[i]
            box(a - 0.12, c + 0.12, -0.14 - 0.03 * (i % 2), 0.0, oz + 2.76, oz + 3.3, signs[m])
            letters(a + 0.02, c - 0.02, oz + 2.92, oz + 3.14, -0.14 - 0.03 * (i % 2), signs[t], step=0.16, gap=6)
        quad((ox, -1.15, oz + 3.32), (ox + W, -1.15, oz + 3.32), (ox + W, 0.0, oz + 3.86), (ox, 0.0, oz + 3.86), tiles_)
        box(ox, ox + W, -1.17, -1.12, oz + 3.26, oz + 3.34, wood)
        for k in range(4):
            x = ox + 0.1 + k * 2
            prism([(x, oz + 3.3), (x + 0.1, oz + 3.3), (x + 0.1, oz + 3.44), (x, oz + 3.44)], -1.1, 0.0, wood)
        box(ox, ox + W, -0.4, 0.0, oz, oz + 0.25, step)
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.2, oz + H - 0.05, wall)
    periodic(b)


def roof():
    """Half-round tiles of the coast: the photographed clay roof."""
    W, H = Cell.W, Cell.H
    m = photo.tiles('half_round')
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('sri_lanka_galle', galle, 'facade', 8.0, 6.4, 2),
    ('sri_lanka_bungalow', bungalow, 'facade', 8.0, 5.8, 2),
    ('sri_lanka_vents', vents, 'facade', 8.0, 6.0, 2),
    ('sri_lanka_male', male, 'facade', 8.0, 5.8, 2),
    ('sri_lanka_fort', fort, 'facade', 8.0, 7.0, 2),
    ('sri_lanka_colonnade', colonnade, 'facade', 8.0, 9.0, 2),
    ('sri_lanka_shops', shops, 'ground', 8.0, 4.4, 1),
    ('sri_lanka_tiles', roof, 'roof', 5.0, 5.0, 0),
]
