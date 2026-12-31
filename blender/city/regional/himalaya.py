"""The building set of the Himalaya (world map: src/maps/world/city-regions.js 'himalaya'): Nepal, Bhutan, Sikkim,
Himachal, Uttarakhand, Kashmir, Ladakh.

Eight cells, in the order of the runtime's regional slots: Newar brick with carved windows, the painted concrete of the
Kathmandu valley, courses of stone and cedar, the banded windows of Bhutan, hill-station flats, the white palaces of
the Ranas.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_concrete,
                        m_corrugated)
import photo
from america import awning, letters, lit_glass, rail
from italy import arch, glass, louvres, pick, ring, surround, window
from africa import (cloth, dish, grille, iron, sheet_roof, washing)
from asia import lattice, lotus, paints, sunshade


def newar():
    """Patan, Bhaktapur, old Kathmandu: oiled red brick, windows of black carved sal wood wider than their light, a
    lattice bay under the eave held by struts."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (184, 98, 74), mortar=(0.42, 0.28, 0.22), tint=0.7, brick=(0.21, 0.058), var=0.2)
    wood, light, clay = m_plain('wood', (76, 54, 42), rough=0.8, noise=0.2), m_plain('light', (112, 80, 58), rough=0.8, noise=0.18), m_plain('clay', (170, 92, 70), rough=0.9, noise=0.14, tint=0.5)
    gl = glass(341)

    def b(ox, oz):
        rnd = random.Random(341)
        low = [(ox + 1.4, ox + 2.6, oz + 0.75, oz + 2.05), (ox + 5.4, ox + 6.6, oz + 0.75, oz + 2.05)]
        wall_with_holes(ox, ox + W, oz, oz + fh, low, brick)
        for i, h in enumerate(low):
            reveal(*h, 0.2, wood)
            window(*h, pick(gl, rnd), wood, depth=0.2, mullions=(2, 1), fw=0.07)
            lattice(h[0], h[1], h[2], h[3] - 0.1 - 0.5 * i, 0.06, light, step=0.12, thick=0.03)
            # Sill and lintel run far out into the brick; carved wings fill the corners.
            box(h[0] - 0.75, h[1] + 0.75, -0.13, 0.0, h[3], h[3] + 0.17, wood)
            box(h[0] - 0.55, h[1] + 0.55, -0.15, 0.0, h[2] - 0.17, h[2], wood)
            for s, x in ((-1, h[0]), (1, h[1])):
                box(min(x, x + s * 0.16), max(x, x + s * 0.16), -0.08, 0.0, h[2], h[3], light)
                prism([(x + s * 0.16, h[3]), (x + s * 0.7, h[3]), (x + s * 0.5, h[3] - 0.4), (x + s * 0.24, h[3] - 0.7), (x + s * 0.16, h[2] + 0.2)], -0.06, 0.0, wood)
            for k in range(7):
                lotus(h[0] - 0.3 + k * 0.3, h[3] + 0.27, 0.1, 0.0, clay, wood, n=6)
        for k in range(27):   # a course of moulded brick, snakes' heads under the floor
            x = ox + 0.03 + k * W / 27
            box(x, x + 0.18, -0.07 - 0.002 * (k % 2), 0.0, oz + fh - 0.3, oz + fh - 0.18, clay)
        box(ox, ox + W, -0.1, 0.0, oz + fh - 0.18, oz + fh - 0.08, wood)
        z = oz + fh
        side = [(ox + 0.3, ox + 1.1, z + 0.6, z + 1.9), (ox + 7.0, ox + 7.7, z + 0.6, z + 1.9)]
        wall_with_holes(ox, ox + W, z, z + fh, side, brick)
        for h in side:
            reveal(*h, 0.18, wood)
            window(*h, pick(gl, rnd), wood, depth=0.18, mullions=(2, 2), fw=0.06)
            box(h[0] - 0.24, h[1] + 0.24, -0.1, 0.0, h[3], h[3] + 0.13, wood)
            box(h[0] - 0.2, h[1] + 0.2, -0.11, 0.0, h[2] - 0.13, h[2], wood)
            for a in (h[0] - 0.12, h[1]):
                box(a, a + 0.12, -0.06, 0.0, h[2], h[3], light)
        # The san-jhya: a leaning bay of five lattices in two halves, so that no pane lies on the middle.
        for a, c in ((ox + 1.75, ox + 3.9), (ox + 4.1, ox + 6.25)):
            box(a - 0.1, c + 0.1, -0.5, 0.0, z + 0.3, z + 0.48, wood)
            box(a, c, -0.44, 0.0, z + 0.48, z + 0.86, light)
            for k in range(6):
                x = a + 0.08 + k * 0.35
                lotus(x + 0.12, z + 0.67, 0.13, -0.44, wood, light, n=6)
            box(a - 0.05, c + 0.05, -0.52, 0.0, z + 0.86, z + 0.96, wood)
            for k in range(3):
                p = a + 0.06 + k * 0.69
                box(p - 0.06, p + 0.06, -0.5, -0.38, z + 0.96, z + 2.3, wood)
                if k < 3:
                    q = p + 0.69 if k < 2 else c - 0.06
                    window(p + 0.06, q - 0.06, z + 0.96, z + 2.2, pick(gl, rnd), wood, depth=0.12, y=-0.46, fw=0.05)
                    lattice(p + 0.06, q - 0.06, z + 0.96, z + (2.2 if k != 1 else 1.55), -0.45, light, step=0.1, thick=0.026)
            box(c - 0.06, c + 0.06, -0.5, -0.38, z + 0.96, z + 2.3, wood)
            box(a - 0.09, c + 0.09, -0.56, 0.0, z + 2.2, z + 2.38, wood)
        for k in range(8):   # struts of the eave
            x = ox + 0.4 + k * W / 8
            prism([(x, z + 2.4), (x + 0.12, z + 2.4), (x + 0.12, z + 2.86), (x, z + 2.86)], -0.68, -0.6, light)
        box(ox, ox + W, -0.8, 0.0, oz + H - 0.12, oz + H - 0.02, wood)
    periodic(b)


def valley():
    """New Baneshwor, Thamel, Pokhara, Thimphu's edge, since 1985: five floors on the plot of one house, the front
    painted peach, lime or sky, cement mouldings, steel rails, wide lights at the corner."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = photo.plaster('wall', (240, 220, 180), dirt=0.24), m_plain('white', (244, 240, 230), rough=0.8, noise=0.1, tint=0.12)
    maroon, steel, wood = m_plain('maroon', (142, 58, 50), rough=0.7, noise=0.1), m_plain('steel', (190, 194, 196), rough=0.35, metal=0.5, noise=0.0), m_plain('wood', (116, 72, 46), rough=0.6, noise=0.1)
    line, white2, metal, pot, green = cloth(), m_plain('white2', (226, 226, 220), noise=0.05), iron(), m_plain('pot', (164, 90, 62), rough=0.9), m_plain('green', (68, 108, 52), rough=0.95, noise=0.4)
    gl = glass(342)

    def b(ox, oz):
        rnd = random.Random(342)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 1.5, z + 0.14, z + 2.15), (ox + 1.9, ox + 3.5, z + 0.8, z + 2.15), (ox + 4.6, ox + 6.1, z + 0.75, z + 2.25), (ox + 6.75, ox + 7.45, z + 0.75, z + 2.25)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, white)
                window(*h, pick(gl, rnd), wood, depth=0.14, mullions=((1, 3, 3, 1)[i], 1), transom=0.74 if i else None, fw=0.06)
                if i > 1:
                    for a, c in ((h[0] - 0.13, h[0]), (h[1], h[1] + 0.13)):
                        box(a, c, -0.06, 0.0, h[2] - 0.13, h[3] + 0.13, white)
                    box(h[0], h[1], -0.055, 0.0, h[3], h[3] + 0.13, white)
                    box(h[0], h[1], -0.08, 0.0, h[2] - 0.13, h[2], white)
                    grille(*h, 0.03, steel, step=0.2, bars=2)
            a, c = ox + 0.3, ox + 3.8
            box(a, c, -1.0, 0.0, z - 0.1, z + 0.1, white)
            box(a, c, -1.04, -0.98, z - 0.14, z + 0.04, maroon)
            for k in range(4):
                q = z + 0.32 + k * 0.2
                box(a, c, -0.97, -0.94, q, q + 0.04, steel)
            for k in range(5):
                x = a + k * (c - a - 0.05) / 4
                box(x, x + 0.05, -0.98, -0.93, z + 0.1, z + 1.0, steel)
            box(a, c, -0.99, -0.92, z + 1.0, z + 1.06, steel)
            for k in range(4):
                x = a + 0.2 + k * 0.52
                box(x, x + 0.22, -0.88, -0.66, z + 0.1, z + 0.32, pot)
                box(x - 0.06, x + 0.28, -0.9, -0.62, z + 0.32, z + 0.6 + 0.06 * (k % 2), green)
            if f:
                washing(a + 0.1, c - 0.1, z + 2.35, -0.5, line, rnd)
            box(ox + 4.0, ox + W, -0.08, 0.0, z + fh - 0.32, z + fh - 0.2, maroon)
            box(ox + 4.0, ox + W, -0.12, 0.0, z + fh - 0.2, z + fh - 0.08, white)
        for x in (ox + 4.0, ox + 7.72):
            box(x, x + 0.26, -0.1, 0.0, oz, oz + H, white)
            for k in range(6):
                box(x + 0.05, x + 0.21, -0.115, -0.1, oz + 0.2 + k * 0.97, oz + 0.85 + k * 0.97, maroon)
        dish(ox + 6.42, oz + fh + 1.2, white2, metal, r=0.3)
    periodic(b)


def cedar():
    """Kullu, Shimla's old bazaar, Srinagar's downtown, Garhwal: courses of dry stone laced with cedar beams, a jettied
    floor of boards with a run of small lights, bright paint on the frames."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    stone, wood = m_stone('wall', (176, 164, 146), tint=0.65, block=(0.38, 0.13), rough=0.96, var=0.32, joint=0.014), m_plain('wood', (112, 82, 58), rough=0.85, noise=0.24, tint=0.3)
    board, paint, light = m_corrugated('board', (142, 106, 76), period=0.2, tint=0.45, rough=0.85, metal=0.0, axis='u'), m_plain('paint', (68, 118, 116), rough=0.65, noise=0.12), m_plain('light', (158, 122, 88), rough=0.85, noise=0.18)
    gl = glass(343)

    def b(ox, oz):
        rnd = random.Random(343)
        low = [(ox + 0.95, ox + 1.75, oz + 0.8, oz + 1.95), (ox + 2.75, ox + 3.55, oz + 0.8, oz + 1.95), (ox + 5.3, ox + 6.1, oz + 0.8, oz + 1.95)]
        wall_with_holes(ox, ox + W, oz, oz + fh, low, stone)
        for h in low:
            reveal(*h, 0.3, wood)
            window(*h, pick(gl, rnd), paint, depth=0.24, mullions=(2, 3), fw=0.05)
            for a in (h[0] - 0.12, h[1]):
                box(a, a + 0.12, -0.05, 0.0, h[2] - 0.1, h[3] + 0.12, light)
            box(h[0], h[1], -0.048, 0.0, h[3], h[3] + 0.12, light)
            box(h[0] - 0.12, h[1] + 0.12, -0.08, 0.0, h[2] - 0.2, h[2] - 0.1, light)
        for q in (0.28, 2.18):
            box(ox, ox + W, -0.035, 0.0, oz + q, oz + q + 0.14, wood)
        for x in (4.3, 7.1):   # beams crossing at the corner show their ends
            for k in range(4):
                box(ox + x, ox + x + 0.16, -0.06, 0.0, oz + 0.45 + k * 0.46, oz + 0.6 + k * 0.46, wood)
        for k in range(16):
            x = ox + 0.1 + k * W / 16
            box(x, x + 0.13, -0.72, 0.0, oz + fh - 0.42, oz + fh - 0.27, wood)
        z = oz + fh
        box(ox, ox + W, -0.7, 0.0, z - 0.27, z + 0.02, wood)
        wins = [(ox + 0.3 + s + i * 0.88, ox + 1.0 + s + i * 0.88, z + 0.95, z + 2.1) for s in (0, W / 2) for i in range(4)]
        wall_with_holes(ox, ox + W, z, z + fh, wins, board, y=-0.6)
        for h in wins:
            reveal(*h, 0.12, light, y=-0.6)
            window(*h, pick(gl, rnd), paint, depth=0.12, y=-0.6, mullions=(2, 3), fw=0.045)
        box(ox, ox + W, -0.68, -0.6, z + 0.82, z + 0.95, light)
        box(ox, ox + W, -0.67, -0.6, z + 2.1, z + 2.22, light)
        for k in range(20):
            x = ox + 0.04 + k * W / 20
            prism([(x, z + 2.4), (x + 0.32, z + 2.4), (x + 0.16, z + 2.24)], -0.65, -0.6, light)
        for x in (ox + 0.1, ox + 3.78, ox + 5.85):
            box(x, x + 0.12, -0.66, -0.6, z + 0.02, z + 0.82, wood)
        box(ox, ox + W, -0.95, 0.0, oz + H - 0.42, oz + H - 0.3, wood)
        box(ox, ox + W, -0.9, 0.0, oz + H - 0.3, oz + H, stone)
    periodic(b)


def rabsel():
    """Thimphu, Paro, Tawang, Leh, Gangtok's gompas: lime-washed walls that lean back, bands of painted windows with a
    three-lobed head, beam ends in rows of colour, a red stripe."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, wood = photo.plaster('wall', (242, 236, 222), dirt=0.2, tint=0.6), m_plain('wood', (134, 84, 54), rough=0.7, noise=0.12)
    colour = paints([(172, 56, 44), (38, 92, 136), (226, 172, 60), (62, 122, 84), (240, 232, 212)], 'paint', rough=0.7)
    dark = m_plain('dark', (58, 42, 36), rough=0.9)
    gl = glass(344)

    def b(ox, oz):
        rnd = random.Random(344)
        for f in range(2):
            z = oz + f * fh
            groups = [(ox + 0.55, ox + 3.45, 4), (ox + 4.75, ox + 7.25, 3)] if f else [(ox + 1.1, ox + 2.9, 2), (ox + 5.1, ox + 6.9, 2)]
            wall_with_holes(ox, ox + W, z, z + fh, [(a, c, z + 0.85, z + 2.25) for a, c, _ in groups], wall)
            for a, c, n in groups:
                z0, z1, w = z + 0.85, z + 2.25, (c - a) / n
                reveal(a, c, z0, z1, 0.18, wood)
                for k in range(n):
                    p, q = a + k * w + 0.07, a + (k + 1) * w - 0.07
                    window(p, q, z0 + 0.05, z1 - 0.05, pick(gl, rnd), wood, depth=0.17, fw=0.04)
                    m = (p + q) / 2
                    for s in (-1, 1):   # trefoil head
                        e = m + s * (q - p) / 2
                        prism([(e, z1 - 0.5), (e, z1 - 0.05), (m, z1 - 0.05), (m + s * 0.05, z1 - 0.16), (m + s * 0.17, z1 - 0.2), (m + s * 0.18, z1 - 0.33), (e - s * 0.05, z1 - 0.38)], 0.02, 0.1, wood)
                for k in range(n + 1):
                    x = a + k * w
                    box(x - 0.07, x + 0.07, -0.05, 0.12, z0, z1, colour[2] if k in (0, n) else wood)
                box(a - 0.1, c + 0.1, -0.08, 0.0, z0 - 0.32, z0 - 0.02, colour[0])
                for k in range(n * 2):   # panels under the sill
                    x = a + 0.06 + k * w / 2
                    box(x, x + w / 2 - 0.1, -0.095, -0.08, z0 - 0.27, z0 - 0.08, colour[(1, 3)[k % 2]])
                # Three rows of beam ends, each further out.
                for j in range(3):
                    out, q = 0.12 + 0.1 * j, z1 + 0.02 + j * 0.15
                    box(a - 0.12 - 0.05 * j, c + 0.12 + 0.05 * j, -out, 0.0, q, q + 0.055, colour[(2, 0, 4)[j]])
                    m = int((c - a + 0.2) / 0.2)
                    for k in range(m):
                        x = a - 0.1 + k * (c - a + 0.2) / m
                        box(x, x + 0.11, -out - 0.04, 0.0, q + 0.055, q + 0.14, colour[(4, 1, 2)[j]] if k % 2 else colour[(3, 4, 1)[j]])
        box(ox, ox + W, -0.012, 0.0, oz + H - 0.34, oz + H - 0.06, colour[0])
        for k in range(8):
            x = ox + 0.5 + k * W / 8
            lotus(x, oz + H - 0.2, 0.11, -0.012, colour[2], colour[4], n=8)
        for x in (ox + 0.45, ox + 7.2):
            box(x, x + 0.3, -0.004, 0.0, oz + 1.15, oz + 1.6, dark)
    periodic(b)


def hill():
    """Gangtok, Darjeeling, Shimla, Mussoorie, Srinagar's new quarters: concrete frames stepping down the slope, walls in
    mint, blue or cream, bands of lights towards the snow, boxed-in balconies, pipes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (236, 226, 202), dirt=0.32), m_concrete('slab', (204, 200, 188), tint=0.3, joints=None, stains=0.34)
    frame, panel = m_plain('frame', (234, 232, 224), rough=0.6, noise=0.06), m_corrugated('panel', (206, 200, 184), period=0.16, tint=0.8, rough=0.7, metal=0.0, axis='u')
    pipe, line, metal, pot, green = m_plain('pipe', (120, 118, 110), rough=0.7, noise=0.1), cloth(), iron((150, 152, 150)), m_plain('pot', (160, 88, 60), rough=0.9), m_plain('green', (72, 110, 56), rough=0.95, noise=0.4)
    gl = glass(345)

    def b(ox, oz):
        rnd = random.Random(345)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.4 + i * 1.12, ox + 1.4 + i * 1.12, z + 0.95, z + 2.25) for i in range(3)] + [(ox + 4.9, ox + 6.0, z + 0.85, z + 2.2), (ox + 6.6, ox + 7.4, z + 0.85, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.12, frame)
                window(*h, pick(gl, rnd), frame, depth=0.12, mullions=(2, 1), transom=0.74, fw=0.05)
            # The run of three stands in a boarded box in front of the frame.
            a, c = ox + 0.2, ox + 3.84
            box(a, c, -0.5, 0.0, z + 0.05, z + 0.2, slab)
            box(a + 0.04, c - 0.04, -0.46, 0.0, z + 0.2, z + 0.9, panel)
            box(a, c, -0.49, 0.0, z + 0.9, z + 0.95, frame)
            box(a, c, -0.6, 0.0, z + 2.32, z + 2.42, slab)
            for k in range(5):
                x = a + 0.15 + k * 0.72
                box(x, x + 0.2, -0.44, -0.24, z + 0.95, z + 1.1, pot)
                box(x - 0.05, x + 0.26, -0.46, -0.2, z + 1.1, z + 1.3 + 0.07 * (k % 3), green)
            box(ox + 4.7, ox + 7.6, -0.45, 0.0, z + 2.33, z + 2.41, slab)
            for h in holes[3:]:
                box(h[0] - 0.08, h[1] + 0.08, -0.08, 0.0, h[2] - 0.09, h[2], frame)
            box(ox, ox + W, -0.05, 0.0, z - 0.12, z + 0.05, slab)
        for x, d in ((ox + 4.2, 0.12), (ox + 4.42, 0.08), (ox + 7.75, 0.1)):
            box(x, x + d, -0.15, -0.04, oz, oz + H, pipe)
        washing(ox + 4.8, ox + 7.5, oz + fh + 0.75, -0.3, line, rnd)
    periodic(b)


def rana():
    """Singha Durbar, Kaiser Mahal, the lodges and colleges of the hills, 1880-1950: white stucco, pairs of Corinthian
    columns, green louvred leaves, swags, a balustrade against the sky."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = photo.plaster('wall', (242, 238, 226), dirt=0.22, tint=0.7), m_plain('white', (247, 244, 235), rough=0.82, noise=0.1, tint=0.3)
    leaf, frame = louvres('green'), m_plain('frame', (74, 96, 82), rough=0.6, noise=0.05)
    gl = glass(346)

    def b(ox, oz):
        rnd = random.Random(346)
        for h in range(2):
            x = ox + h * W / 2
            low, up = (x + 1.3, x + 2.7, oz + 0.9, oz + 3.5), (x + 1.3, x + 2.7, oz + 4.6, oz + 7.1)
            wall_with_holes(x, x + W / 2, oz, oz + H, [low, up], wall)
            for i, w in enumerate((low, up)):
                reveal(*w, 0.35, white)
                head = w[3] - 0.7
                arch(w[0], w[1], head, wall, 0.33)
                ring(w[0], w[1], head, white, w=0.17, out=0.09)
                window(*w, pick(gl, rnd), frame, depth=0.35, mullions=(2, 1), transom=(head - w[2]) / (w[3] - w[2]), fw=0.055)
                for s in range(2):
                    if (s + i + h) % 2:
                        box(w[0] + 0.02 + s * 0.7, w[0] + 0.68 + s * 0.7, 0.1, 0.16, w[2] + 0.02, head, leaf)
                    else:
                        a = w[0] - 0.24 if s == 0 else w[1] + 0.02
                        box(a, a + 0.22, -0.3, 0.0, w[2] + 0.02, head, leaf)
                box(w[0] - 0.3, w[1] + 0.3, -0.24, 0.0, w[2] - 0.16, w[2], white)
                for k in range(5):   # swag
                    c = (w[0] + w[1]) / 2 + (k - 2) * 0.24
                    lotus(c, w[2] - 0.34 - 0.08 * (2 - abs(k - 2)), 0.12, 0.0, white, white, n=6)
            for s in (-0.58, 0.14):
                a = x + s
                box(a - 0.05, a + 0.49, -0.56, 0.0, oz + 0.36, oz + 0.62, white)
                for d, (p, q) in ((0.02, (-0.44, -0.1)), (0.08, (-0.49, -0.05)), (0.13, (-0.51, -0.03))):
                    box(a + d, a + 0.44 - d, p, q, oz + 0.62, oz + 6.85, white)
                for j in range(3):   # leaves of the capital
                    box(a + 0.02 - 0.03 * j, a + 0.42 + 0.03 * j, -0.5 - 0.04 * j, 0.0, oz + 6.85 + j * 0.17, oz + 7.0 + j * 0.17, white)
        box(ox, ox + W, -0.5, 0.0, oz + 7.36, oz + 7.7, wall)
        box(ox, ox + W, -0.78, 0.0, oz + 7.7, oz + 7.86, white)
        box(ox, ox + W, -0.4, 0.0, oz + 8.72, oz + 8.86, white)
        for k in range(24):
            a = ox + 0.08 + k * W / 24
            box(a, a + 0.15, -0.36, -0.1, oz + 7.86, oz + 8.72, white)
            box(a + 0.05, a + 0.17, -0.64, 0.0, oz + 7.6, oz + 7.69, white)
        box(ox, ox + W, -0.6, 0.0, oz, oz + 0.36, wall)
    periodic(b)


def shops():
    """The lane to the temple: roller shutters in blue, momo steam, trekking gear on hooks, prayer flags, timber posts,
    boards stacked one above the other."""
    W, H = Cell.W, Cell.H
    brick, step = m_brick('brick', (176, 100, 76), mortar=(0.44, 0.32, 0.26), tint=0.0, brick=(0.21, 0.06), var=0.24), m_plain('step', (150, 142, 130), rough=0.95, noise=0.18)
    signs = paints([(30, 92, 156), (204, 44, 40), (244, 240, 228), (238, 186, 46), (40, 124, 78), (96, 50, 120)])
    steel, dark, wood = m_corrugated('steel', (72, 112, 150), period=0.09, tint=0.0, rough=0.5, metal=0.2, axis='v'), m_plain('dark', (46, 40, 36), rough=0.85, noise=0.06), m_plain('wood', (94, 66, 48), rough=0.8, noise=0.2)
    lit, line = lit_glass(347, [(0.36, 0.28, 0.16), (0.3, 0.28, 0.22), (0.34, 0.24, 0.13)]), cloth()

    def b(ox, oz):
        rnd = random.Random(347)
        bays = [(0.3, 1.9), (2.2, 3.75), (4.3, 5.6), (5.9, 7.7)]
        top = oz + 2.5
        wall_with_holes(ox, ox + W, oz, oz + H, [(ox + a, ox + c, oz + 0.2, top) for a, c in bays], brick)
        for i, (a, c) in enumerate(bays):
            a, c = ox + a, ox + c
            reveal(a, c, oz + 0.2, top, 0.45, wood)
            if i == 2:
                quad((a, 0.1, oz + 0.2), (c, 0.1, oz + 0.2), (c, 0.1, top), (a, 0.1, top), steel)
            else:
                quad((a, 0.45, oz + 0.2), (c, 0.45, oz + 0.2), (c, 0.45, top), (a, 0.45, top), lit[i % 3])
                for k in range(4):
                    x = a + 0.06 + k * 0.38
                    box(x, x + 0.3, 0.02 + 0.012 * k, 0.08 + 0.012 * k, oz + 1.15 + 0.12 * (k % 2), top - 0.12, line[(k + i) % 6] if i != 1 else signs[(k + 1) % 6])
                box(a, c, 0.12, 0.4, oz + 0.2, oz + 0.8, wood)
                for k in range(5):
                    x = a + 0.05 + k * 0.3
                    box(x, x + 0.24, 0.15 + 0.003 * k, 0.36, oz + 0.8, oz + 0.96 + 0.06 * (k % 3), signs[rnd.randrange(6)])
            m, t = ((0, 2), (3, 1), (1, 2), (4, 3))[i]
            box(a - 0.1, c + 0.1, -0.14 - 0.03 * (i % 2), 0.0, oz + 2.7, oz + 3.3 + 0.06 * (i % 2), signs[m])
            letters(a + 0.02, c - 0.02, oz + 2.88, oz + 3.14, -0.14 - 0.03 * (i % 2), signs[t], step=0.18, gap=5)
        for a, c, m, t in ((0.5, 3.4, 2, 0), (4.6, 7.2, 5, 2)):
            box(ox + a, ox + c, -0.2, 0.0, oz + 3.46, oz + 3.96, signs[m])
            letters(ox + a + 0.1, ox + c - 0.1, oz + 3.58, oz + 3.84, -0.2, signs[t], step=0.24, gap=6)
        for x in (ox - 0.12, ox + 3.9):
            box(x, x + 0.24, -0.1, 0.0, oz + 0.2, oz + 2.68, wood)
            box(x - 0.2, x + 0.44, -0.14, 0.0, oz + 2.52, oz + 2.68, wood)
        for k in range(26):   # prayer flags
            x = ox + 0.02 + k * W / 26
            sag = 0.12 * abs((k % 13) - 6) / 6
            box(x, x + 0.2, -0.6 - 0.003 * (k % 3), -0.58, oz + 4.02 + sag, oz + 4.22 + sag, (signs[0], signs[2], signs[1], signs[4], signs[3])[k % 5])
        box(ox, ox + W, -0.45, 0.0, oz, oz + 0.2, step)
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.16, oz + H - 0.03, wood)
    periodic(b)


def roof():
    sheet_roof(0.2)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('himalaya_newar', newar, 'facade', 8.0, 6.0, 2),
    ('himalaya_cedar', cedar, 'facade', 8.0, 5.8, 2),
    ('himalaya_valley', valley, 'facade', 8.0, 5.8, 2),
    ('himalaya_hill', hill, 'facade', 8.0, 5.8, 2),
    ('himalaya_rabsel', rabsel, 'facade', 8.0, 6.4, 2),
    ('himalaya_rana', rana, 'facade', 8.0, 9.0, 2),
    ('himalaya_shops', shops, 'ground', 8.0, 4.4, 1),
    ('himalaya_sheets', roof, 'roof', 5.0, 5.0, 0),
]
