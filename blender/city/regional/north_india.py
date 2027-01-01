"""The building set of the northern plains (world map: src/maps/world/city-regions.js 'north_india'): Delhi, Rajasthan,
Uttar Pradesh, Gujarat, Punjab.

Eight cells, in the order of the runtime's regional slots: havelis under limewash, the white colonnades of 1930, the
flats of the housing boards, builders' floors in stone strips, brick left bare, the two sandstones of New Delhi.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_concrete,
                        m_corrugated)
import photo
from america import awning, letters, lit_glass, rail
from italy import glass, louvres, pick, shutters, window
from africa import (blind, claustra, cloth, cooler, coolers, deck_roof, dish, grille, iron, washing)
from south_asia import brackets, cage, cusped, desert_cooler, jharokha, lotus, paints, sunshade


def haveli():
    """Shahjahanabad, Jaipur, Udaipur, Lucknow, the ghats of Varanasi: limewash over brick, lobed arches in sunk panels,
    a carved balcony on consoles, a stone eave from end to end."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (236, 218, 190), dirt=0.32), m_plain('stone', (226, 206, 176), rough=0.9, noise=0.14, tint=0.45)
    light, wood, deep = m_plain('light', (240, 232, 214), rough=0.92, noise=0.1, tint=0.15), m_plain('wood', (66, 96, 84), rough=0.7, noise=0.14), m_plain('deep', (74, 58, 46), rough=0.95)
    leaf = louvres('sage')
    gl = glass(301)

    def b(ox, oz):
        rnd = random.Random(301)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 4.6 + i * 1.62, ox + 5.62 + i * 1.62, z + 0.55, z + 2.55) for i in range(2)]
            if f == 0:
                holes += [(ox + 0.7 + i * 1.6, ox + 1.7 + i * 1.6, z + 0.55, z + 2.55) for i in range(2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.26, light)
                cusped(h[0], h[1], h[3] - 0.55, h[3], wall, 0.24)
                window(*h, pick(gl, rnd), wood, depth=0.26, mullions=(2, 3), fw=0.05)
                if (i + f) % 3 == 0:
                    shutters(h[0], h[1], h[2], h[3] - 0.55, 'closed', leaf, wood)
                elif i % 2:
                    claustra(h[0], h[1], h[2], h[2] + 0.75, 0.06, light, size=0.17, kind='cross', thick=0.03)
                # A raised border makes the panel; flowers in its corners.
                for a, c, p, q in ((h[0] - 0.24, h[0] - 0.14, h[2] - 0.2, h[3] + 0.3), (h[1] + 0.14, h[1] + 0.24, h[2] - 0.2, h[3] + 0.3), (h[0] - 0.24, h[1] + 0.24, h[3] + 0.3, h[3] + 0.4)):
                    box(a, c, -0.045, 0.0, p, q, light)
                for s in (h[0] + 0.02, h[1] - 0.02):
                    lotus(s, h[3] + 0.12, 0.1, 0.0, light, stone, n=6)
                box(h[0] - 0.2, h[1] + 0.2, -0.14, 0.0, h[2] - 0.13, h[2], stone)
            if f == 0:
                sunshade(ox - 0.001, ox + W, z + fh - 0.06, 0.6, stone, drop=0.17)
                for k in range(8):
                    x = ox + 0.36 + k * W / 8
                    box(x, x + 0.09, -0.4, 0.0, z + fh - 0.3, z + fh - 0.2, stone)
        jharokha(ox + 0.65, ox + 3.35, oz + fh + 0.5, oz + fh + 2.62, 0.72, stone, wood, gl, rnd, lights=3, roof=stone)
        for x in (ox + 3.86, ox + 7.86):
            box(x, x + 0.28, -0.06, 0.0, oz, oz + fh - 0.35, light)
            box(x + 0.02, x + 0.26, -0.06, 0.0, oz + fh + 0.02, oz + H, light)
    periodic(b)


def colonnade():
    """Connaught Place, the Mall of Kanpur and Civil Lines, 1870-1940: white stucco, columns through both floors, green
    doors under a fanlight, a deep plain entablature."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = photo.plaster('wall', (240, 236, 224), dirt=0.24), m_plain('white', (244, 241, 232), rough=0.85, noise=0.1, tint=0.5)
    frame, metal = m_plain('frame', (62, 88, 74), rough=0.65, noise=0.06), iron((60, 66, 64))
    leaf, parts, shade = louvres('green'), coolers(), m_plain('shade', (206, 198, 182), rough=0.95, noise=0.1)
    gl = glass(302)

    def b(ox, oz):
        rnd = random.Random(302)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 1.25 + i * 4, ox + 2.75 + i * 4, z + (0.16 if f else 0.85), z + 2.75) for i in range(2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, shade, y=0.9)
            for i, h in enumerate(holes):
                reveal(*h, 0.2, white, y=0.9)
                window(*h, pick(gl, rnd), frame, depth=0.2, y=0.9, mullions=(4, 1), transom=0.74, fw=0.05)
                if (i + f) % 2:
                    box(h[0] + 0.02, h[0] + 0.72, 0.82, 0.88, h[2] + 0.02, h[2] + (h[3] - h[2]) * 0.73, leaf)
            box(ox, ox + W, 0.0, 0.9, z - 0.16, z + 0.02, white)
            rail(ox, ox + W, z + 0.0, 0.1, metal, h=0.98, step=0.16)
        for i in range(4):   # round shafts out of three boxes, twinned at the piers
            x = ox + (0.12, 3.44, 4.12, 7.44)[i]
            for d, (p, q) in ((0.0, (-0.3, 0.02)), (0.05, (-0.35, 0.07)), (0.11, (-0.38, 0.1))):
                box(x + d, x + 0.44 - d, p, q, oz + 0.36, oz + H - 1.02, white)
            box(x - 0.07, x + 0.51, -0.43, 0.06, oz + 0.2, oz + 0.36, white)
            box(x - 0.05, x + 0.49, -0.42, 0.08, oz + H - 1.02, oz + H - 0.88, white)
        box(ox, ox + W, -0.3, 0.6, oz + H - 0.88, oz + H - 0.42, wall)
        box(ox, ox + W, -0.62, 0.6, oz + H - 0.42, oz + H - 0.26, white)
        box(ox, ox + W, -0.5, 0.6, oz + H - 0.26, oz + H - 0.12, white)
        box(ox, ox + W, -0.36, 0.6, oz, oz + 0.2, white)
        cooler(ox + 3.0, oz + 0.3, parts, y=0.9)
    periodic(b)


def boards():
    """Rohini, Dwarka, Saket, Noida, the housing boards of every state since 1965: washed-out render between bands of
    concrete, balconies closed with grilles, coolers of tin and straw, washing."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (232, 214, 182), dirt=0.32), m_concrete('slab', (204, 196, 180), tint=0.35, joints=None, stains=0.34)
    metal, frame = iron((112, 108, 100)), m_plain('frame', (126, 88, 60), rough=0.7, noise=0.1)
    tin, line, white, parts = (m_plain('tin', (184, 190, 188), rough=0.45, metal=0.3, noise=0.12), m_plain('straw', (158, 128, 78), rough=0.95, noise=0.3)), cloth(), m_plain('white', (228, 226, 218), noise=0.05), coolers()
    door = m_plain('door', (92, 116, 124), rough=0.7, noise=0.12)
    gl = glass(303)

    def b(ox, oz):
        rnd = random.Random(303)
        for f in range(2):
            z = oz + f * fh
            log, wins = (ox + 0.35, ox + 3.6, z + 0.1, z + 2.62), [(ox + 4.6, ox + 5.9, z + 0.95, z + 2.2), (ox + 6.75, ox + 7.35, z + 1.45, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], wall)
            reveal(*log, 1.05, wall)
            quad((log[0], 1.05, log[2]), (log[1], 1.05, log[2]), (log[1], 1.05, log[3]), (log[0], 1.05, log[3]), wall)
            quad((ox + 0.7, 1.03, z + 0.12), (ox + 1.55, 1.03, z + 0.12), (ox + 1.55, 1.03, z + 2.15), (ox + 0.7, 1.03, z + 2.15), door)
            window(ox + 2.0, ox + 3.2, z + 0.95, z + 2.15, pick(gl, rnd), frame, depth=0.05, y=0.97, mullions=(3, 1), fw=0.05)
            box(log[0] - 0.12, log[1] + 0.12, -0.2, 0.0, z + 0.02, z + 0.9, wall)
            box(log[0] - 0.16, log[1] + 0.16, -0.24, 0.02, z + 0.9, z + 0.99, slab)
            if f:
                grille(log[0], log[1], z + 0.99, log[3], 0.03, metal, step=0.17, bars=4)
            else:
                washing(log[0] + 0.1, log[1] - 0.1, z + 2.4, -0.1, line, rnd)
            for i, h in enumerate(wins):
                reveal(*h, 0.15, slab)
                window(*h, pick(gl, rnd), frame, depth=0.15, mullions=(3 - 2 * i, 1), fw=0.055)
                grille(*h, 0.03, metal, step=0.15, bars=2)
                sunshade(h[0] - 0.2, h[1] + 0.2, h[3] + 0.18, 0.46, slab, drop=0.05)
            box(ox, ox + W, -0.05, 0.0, z - 0.14, z + 0.08, slab)
        desert_cooler(ox + 4.85, oz + 0.12, tin)
        cooler(ox + 6.5, oz + fh + 0.5, parts)
        dish(ox + 6.35, oz + fh - 0.25, white, metal, r=0.3)
        for x in (ox + 3.88, ox + 7.7):
            box(x, x + 0.09, -0.11, 0.0, oz, oz + H, slab)
    periodic(b)


def floors():
    """Builders' floors of Greater Kailash, Gurugram, Ahmedabad and Jaipur since 2000: one flat to a floor, wide sliding
    glass, strips of cut stone and tile, a rail of steel and glass."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, dark = photo.plaster('wall', (238, 230, 212), dirt=0.16), m_plain('dark', (92, 84, 78), rough=0.4, metal=0.2, noise=0.0)
    stone = m_stone('stone', (214, 178, 142), tint=0.15, block=(0.6, 0.15), rough=0.85, var=0.24)
    trim, steel, parts = m_plain('trim', (244, 240, 230), rough=0.75, noise=0.06, tint=0.3), m_plain('steel', (196, 200, 202), rough=0.3, metal=0.6, noise=0.0), coolers()
    pane, green = m_plain('pane', (118, 142, 146), rough=0.1, noise=0.05), m_plain('green', (74, 104, 52), rough=0.95, noise=0.4)
    gl = glass(304)

    def b(ox, oz):
        rnd = random.Random(304)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 3.5, z + 0.14, z + 2.5), (ox + 5.05, ox + 6.75, z + 0.7, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.22, trim)
                window(*h, pick(gl, rnd), dark, depth=0.22, mullions=(3 - i, 1), transom=None if i == 0 else 0.76, fw=0.06)
            a, c = ox + 0.25, ox + 3.85
            box(a, c, -1.15, 0.0, z - 0.1, z + 0.14, trim)
            box(a + 0.06, c - 0.06, -1.08, -1.05, z + 0.2, z + 0.98, pane)
            box(a, c, -1.11, -1.03, z + 0.98, z + 1.05, steel)
            for k in range(5):
                x = a + k * (c - a - 0.05) / 4
                box(x, x + 0.05, -1.1, -1.04, z + 0.14, z + 0.98, steel)
            for k in range(3):
                box(a + 0.3 + k * 0.42, a + 0.62 + k * 0.42, -0.95, -0.7, z + 0.14, z + 0.62 + 0.07 * k, green)
            h = holes[1]
            box(h[0] - 0.16, h[1] + 0.16, -0.42, 0.0, h[3] + 0.04, h[3] + 0.14, trim)
            box(h[0] - 0.16, h[0], -0.4, 0.0, h[2] - 0.12, h[3] + 0.04, trim)
            box(h[1], h[1] + 0.16, -0.4, 0.0, h[2] - 0.12, h[3] + 0.04, trim)
            box(ox, ox + W, -0.03, 0.0, z + fh - 0.16, z + fh - 0.1, dark)
            cooler(ox + 5.4, z + 0.05, parts)
        for x, w in ((ox + 4.1, 0.62), (ox + 7.2, 0.62)):
            box(x, x + w, -0.09, 0.0, oz, oz + H, stone)
    periodic(b)


def bare():
    """Sangam Vihar, Uttam Nagar, Patna, Kanpur, the towns along the Ganges: a thin frame of concrete filled with brick,
    one floor plastered and painted, small barred windows, a slab for a balcony."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (206, 138, 110), mortar=(0.5, 0.45, 0.38), tint=0.85, brick=(0.23, 0.085), var=0.3)
    conc, paint = m_concrete('conc', (190, 182, 166), tint=0.2, joints=None, stains=0.36), photo.plaster('paint', (212, 196, 164), dirt=0.3, tint=0.6)
    metal, wood = iron((92, 74, 60)), m_plain('wood', (76, 104, 112), rough=0.7, noise=0.14)
    line, tank = cloth(), m_plain('tank', (120, 116, 106), rough=0.6, noise=0.08)
    gl = glass(305)

    def b(ox, oz):
        rnd = random.Random(305)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.85, ox + 1.85, z + 0.95, z + 2.1), (ox + 2.65, ox + 3.25, z + 1.4, z + 2.1), (ox + 4.7, ox + 5.6, z + 0.14, z + 2.1), (ox + 6.3, ox + 7.3, z + 0.95, z + 2.1)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, brick)
            for i, h in enumerate(holes):
                reveal(*h, 0.13, conc)
                window(*h, pick(gl, rnd), wood, depth=0.13, mullions=(1 if i == 1 else 2, 1), fw=0.06)
                if i != 2:
                    grille(*h, 0.0, metal, step=0.14, bars=3)
                    box(h[0] - 0.16, h[1] + 0.16, -0.36, 0.0, h[3] + 0.06, h[3] + 0.14, conc)
            box(ox, ox + W, -0.035, 0.0, z - 0.18, z + 0.07, conc)
            for x in (ox - 0.13, ox + 3.87):
                box(x, x + 0.26, -0.025, 0.0, z + 0.07, z + fh - 0.18, conc)
            a, c = ox + 4.3, ox + 7.7
            box(a, c, -0.95, 0.0, z - 0.02, z + 0.1, conc)
            if f:
                claustra(a, c, z + 0.1, z + 0.85, -0.93, conc, size=0.34, kind='cross', thick=0.05)
            else:
                rail(a, c, z + 0.1, -0.9, metal, h=0.88, step=0.14)
            washing(a + 0.15, c - 0.5, z + (1.05 if f else 1.1), -1.06, line, rnd)
        # The owner has plastered his own floor.
        for a, c, p, q in ((0.13, 0.85, 0.07, 2.82), (1.85, 2.65, 0.07, 2.82), (3.25, 3.87, 0.07, 2.82), (0.85, 1.85, 0.07, 0.95), (2.65, 3.25, 0.07, 1.4)):
            box(ox + a, ox + c, -0.012, 0.0, oz + p, oz + q, paint)
        box(ox + 3.4, ox + 3.48, -0.09, 0.0, oz, oz + H, tank)
    periodic(b)


def raisina():
    """New Delhi 1912-31 and its followers: red sandstone below and buff above, a knife-edged eave, pierced screens,
    plain openings cut deep, a row of pots along the band."""
    W, H = Cell.W, Cell.H
    buff = m_stone('buff', (228, 202, 160), tint=0.4, block=(0.9, 0.42), rough=0.88, var=0.1, joint=0.006)
    red, pale = m_stone('red', (176, 104, 80), tint=0.15, block=(0.9, 0.42), rough=0.9, var=0.13, joint=0.006), m_plain('pale', (236, 214, 176), rough=0.88, noise=0.08, tint=0.35)
    rust, wood, dark = m_plain('rust', (168, 98, 76), rough=0.9, noise=0.12, tint=0.1), m_plain('wood', (96, 66, 46), rough=0.65, noise=0.08), m_plain('dark', (58, 44, 36), rough=0.95)
    gl = glass(306)

    def b(ox, oz):
        rnd = random.Random(306)
        for h in range(2):
            x = ox + h * W / 2
            low, up = (x + 1.2, x + 2.8, oz + 0.9, oz + 3.2), (x + 1.2, x + 2.8, oz + 4.55, oz + 7.05)
            wall_with_holes(x, x + W / 2, oz, oz + 3.8, [low], red)
            wall_with_holes(x, x + W / 2, oz + 3.8, oz + H, [up], buff)
            reveal(*low, 0.5, rust)
            window(*low, pick(gl, rnd), wood, depth=0.48, mullions=(3, 3), fw=0.06)
            claustra(low[0], low[1], low[2], low[2] + 0.8, 0.1, rust, size=0.26, kind='cross', thick=0.05)
            reveal(*up, 0.55, pale)
            window(*up, pick(gl, rnd), wood, depth=0.53, mullions=(3, 4), fw=0.055)
            box(up[0] - 0.22, up[1] + 0.22, -0.16, 0.0, up[2] - 0.16, up[2], pale)
            for s in (up[0] - 0.24, up[1] + 0.08):   # thin shafts beside the upper light
                box(s, s + 0.16, -0.1, 0.0, up[2], up[3] + 0.1, pale)
            box(up[0] - 0.34, up[1] + 0.34, -0.13, 0.0, up[3] + 0.1, up[3] + 0.32, rust)
            for s in (x + 0.32, x + 3.3):
                box(s, s + 0.38, -0.07, 0.0, oz + 0.5, oz + 3.4, rust)
            for k in range(3):   # elephants and bells are a row of bosses from the air
                lotus(x + 0.5 + k * 1.5 - (0.25 if k == 1 else 0) + 0.25 * (k == 1), oz + 7.62, 0.15, 0.0, rust, pale)
        box(ox, ox + W, -0.1, 0.0, oz + 3.66, oz + 3.9, rust)
        sunshade(ox - 0.001, ox + W, oz + H - 0.62, 0.95, rust, drop=0.1, thick=0.06)
        for k in range(16):
            x = ox + 0.17 + k * W / 16
            box(x, x + 0.16, -0.5, 0.0, oz + H - 0.92, oz + H - 0.72, pale)
        box(ox, ox + W, -0.12, 0.0, oz, oz + 0.42, red)
    periodic(b)


def shops():
    """The bazaar: painted boards in two scripts, steel shutters half up, goods hung in the doorway, tarpaulins, wires."""
    W, H = Cell.W, Cell.H
    wall, step = photo.plaster('wall', (218, 200, 168), dirt=0.32, tint=0.0), m_plain('step', (150, 138, 120), rough=0.95, noise=0.16)
    signs = paints([(196, 36, 32), (24, 92, 150), (240, 200, 48), (242, 238, 226), (30, 116, 72), (226, 112, 34)])
    steel, dark = m_corrugated('steel', (134, 146, 152), period=0.09, tint=0.0, rough=0.5, metal=0.3, axis='v'), m_plain('dark', (50, 44, 40), rough=0.85, noise=0.06)
    tarp, line, wire = m_plain('tarp', (44, 104, 168), rough=0.8, noise=0.16), cloth(), m_plain('wire', (30, 30, 32), noise=0.0)
    lit = lit_glass(307, [(0.32, 0.27, 0.18), (0.26, 0.27, 0.25), (0.34, 0.25, 0.13), (0.24, 0.23, 0.2)])

    def b(ox, oz):
        rnd = random.Random(307)
        bays = [(0.2, 1.85), (2.1, 3.8), (4.2, 5.55), (5.8, 7.8)]
        top = oz + 2.7
        wall_with_holes(ox, ox + W, oz, oz + H, [(ox + a, ox + c, oz + 0.24, top) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            a, c = ox + a, ox + c
            reveal(a, c, oz + 0.24, top, 0.55, dark)
            quad((a, 0.55, oz + 0.24), (c, 0.55, oz + 0.24), (c, 0.55, top), (a, 0.55, top), lit[i])
            drop = (0.12, 0.98, 0.2, 0.08)[i]
            box(a, c, 0.06, 0.1, top - (top - oz - 0.24) * drop, top, steel)
            if drop < 0.9:
                for j in range(3):   # shelves of goods
                    q = oz + 0.3 + j * 0.62
                    box(a, c, 0.26, 0.54, q - 0.04, q, steel)
                    for k in range(int((c - a - 0.2) / 0.3)):
                        x = a + 0.1 + k * 0.3
                        box(x, x + 0.25, 0.3 - 0.004 * (k % 3), 0.5, q, q + rnd.uniform(0.25, 0.48), signs[rnd.randrange(6)])
                for k in range(3):
                    x = a + 0.12 + k * 0.4
                    box(x, x + 0.26, -0.07 - 0.006 * k, -0.03, top - 1.0, top - 0.25, line[rnd.randrange(6)])
            m, t = ((1, 3), (2, 0), (0, 2), (3, 4))[i]
            box(a - 0.1, c + 0.08, -0.2 - 0.02 * i, 0.0, oz + 2.84, oz + 3.62 + 0.05 * (i % 2), signs[m])
            letters(a + 0.06, c - 0.06, oz + 3.22, oz + 3.5, -0.2 - 0.02 * i, signs[t], step=0.2, gap=6)
            box(a + 0.06, c - 0.06, -0.225 - 0.02 * i, -0.2 - 0.02 * i, oz + 3.49, oz + 3.53, signs[t])
            letters(a + 0.12, c - 0.12, oz + 2.96, oz + 3.1, -0.2 - 0.02 * i, signs[t], step=0.12, gap=7)
        awning(ox + 4.12, ox + 5.66, oz + 2.8, oz + 2.45, 1.25, tarp)
        box(ox, ox + W, -0.55, 0.0, oz, oz + 0.24, step)
        for k, y in enumerate((-0.3, -0.38, -0.34)):
            box(ox, ox + W, y, y + 0.025, oz + 3.86 + 0.09 * k, oz + 3.885 + 0.09 * k, wire)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.2, oz + H - 0.05, step)
    periodic(b)


def roof():
    deck_roof((212, 194, 170), (168, 150, 128), patch=(196, 176, 150), seed=308, joints=3)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('north_india_haveli', haveli, 'facade', 8.0, 6.6, 2),
    ('north_india_boards', boards, 'facade', 8.0, 6.0, 2),
    ('north_india_floors', floors, 'facade', 8.0, 6.2, 2),
    ('north_india_bare', bare, 'facade', 8.0, 6.0, 2),
    ('north_india_colonnade', colonnade, 'facade', 8.0, 8.0, 2),
    ('north_india_raisina', raisina, 'facade', 8.0, 9.0, 2),
    ('north_india_shops', shops, 'ground', 8.0, 4.4, 1),
    ('north_india_roof', roof, 'roof', 5.6, 5.6, 0),
]
