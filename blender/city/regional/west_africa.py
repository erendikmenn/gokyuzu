"""The building set of West and Central Africa (world map: src/maps/world/city-regions.js 'west_africa').

Eight cells, in the order of the runtime's regional slots: the tenements of Lagos and Accra, the houses of the
returned Brazilians, blocks of flats behind pierced concrete, the tropical modernism of the years around 1960, the
walled bungalow, public buildings behind fins, painted shops, rusting sheets.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_concrete, m_corrugated)
import photo
from america import letters, lit_glass, rail
from italy import arch, glass, louvres, pick, ring, shutters, surround, window
from africa import (claustra, cloth, cooler, coolers, dish, glass_louvres, grille, iron, sheet_roof, washing)


def two_tone(name, value):
    return m_plain(name, value, rough=0.9, noise=0.16, tint=0.9)


def tenement():
    """Mushin, Surulere, Nima, Treichville: two or three floors of single rooms, oil paint darker below, louvres behind
    burglar bars, rain stains, lines of washing."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, plinth = photo.plaster('wall', (232, 218, 188), dirt=0.32), two_tone('plinth', (150, 124, 100))
    trim, metal, frame = m_plain('trim', (228, 222, 206), rough=0.9, noise=0.12, tint=0.3), iron((70, 66, 60)), m_plain('frame', (150, 146, 134), rough=0.5, metal=0.2, noise=0.02)
    parts, line, white = coolers(), cloth(), m_plain('white', (226, 224, 218), noise=0.05)
    gl = glass(221)

    def b(ox, oz):
        rnd = random.Random(221)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 1.7, z + 0.9, z + 2.1), (ox + 2.35, ox + 3.45, z + 0.9, z + 2.1), (ox + 4.6, ox + 5.7, z + 0.9, z + 2.1), (ox + 6.35, ox + 7.2, z + (0.08 if f else 0.9), z + 2.1)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, trim)
                glass_louvres(*h, pick(gl, rnd), frame, depth=0.13, leaves=2)
                grille(*h, -0.03, metal, step=0.15, bars=3)
                box(h[0] - 0.12, h[1] + 0.12, -0.42, 0.0, h[3] + 0.1, h[3] + 0.19, trim)
            for a, c in ((0.0, 6.35), (7.2, W)) if f else ((0.0, W),):   # the balcony door cuts it
                box(ox + a, ox + c, -0.012, 0.0, z + 0.06, z + 0.82, plinth)
            box(ox, ox + W, -0.05, 0.0, z - 0.06, z + 0.06, trim)
        cooler(ox + 0.75, oz + 0.26, parts)
        cooler(ox + 4.75, oz + fh + 0.26, parts)
        a, c, z = ox + 5.95, ox + 7.75, oz + fh
        box(a, c, -0.95, 0.0, z - 0.09, z + 0.09, trim)
        rail(a, c, z + 0.09, -0.92, metal, h=0.95, step=0.17)
        washing(a, c, z + 1.08, -1.0, line, rnd)
        dish(ox + 3.9, oz + 2.2, white, metal)
        box(ox + 2.0, ox + 2.09, -0.09, 0.0, oz, oz + H, white)
    periodic(b)


def brazilian():
    """Lagos Island, Porto-Novo, Ouidah, Saint-Louis, Grand-Bassam, 1880-1930: coloured stucco, round heads with
    moulded frames, panelled shutters, pilasters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (230, 204, 158), dirt=0.28), m_plain('trim', (238, 232, 214), rough=0.88, noise=0.12, tint=0.15)
    leaf, stile, frame, metal = louvres('green'), m_plain('stile', (52, 78, 60), noise=0.05), m_plain('frame', (210, 202, 182), noise=0.05), iron()
    gl = glass(222)

    def b(ox, oz):
        rnd = random.Random(222)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.95 + i * W / 2, ox + 2.05 + i * W / 2, z + (0.12 if f else 0.7), z + 2.65) for i in range(2)] + [(ox + 2.75 + i * W / 2, ox + 3.45 + i * W / 2, z + 0.85, z + 2.4) for i in range(2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.22, trim)
                window(*h, pick(gl, rnd), frame, depth=0.22, mullions=(2, 2), fw=0.055)
                if i < 2:
                    spring = h[3] - 0.55
                    arch(h[0], h[1], spring, wall, 0.2)
                    ring(h[0], h[1], spring, trim, w=0.17, out=0.09)
                    for a in (h[0] - 0.17, h[1]):
                        box(a, a + 0.17, -0.07, 0.0, h[2], spring, trim)
                    shutters(h[0], h[1], h[2], spring, ('half', 'open', 'open', 'half')[2 * f + i], leaf, stile)
                    c = (h[0] + h[1]) / 2
                    prism([(c - 0.09, h[3] - 0.02), (c + 0.09, h[3] - 0.02), (c + 0.14, h[3] + 0.26), (c - 0.14, h[3] + 0.26)], -0.13, 0.0, trim)
                    if f == 0:
                        box(h[0] - 0.22, h[1] + 0.22, -0.15, 0.0, h[2] - 0.12, h[2], trim)
                else:
                    surround(*h, trim, w=0.12, out=0.06, head=0.07)
                    shutters(*h, 'closed' if (i + f) % 2 else '', leaf, stile) if (i + f) % 2 else None
            box(ox, ox + W, -0.13, 0.0, z + fh - 0.22, z + fh - 0.06, trim)
            box(ox, ox + W, -0.07, 0.0, z + fh - 0.32, z + fh - 0.22, trim)
        for x in (ox, ox + W / 2):
            box(x - 0.2, x + 0.2, -0.08, 0.0, oz, oz + H - 0.34, trim)
            for f in range(2):
                box(x - 0.27, x + 0.27, -0.14, 0.0, oz + f * fh + fh - 0.52, oz + f * fh + fh - 0.36, trim)
        for i in range(2):
            a, c, z = ox + 0.36 + i * W / 2, ox + 2.64 + i * W / 2, oz + fh
            box(a, c, -0.55, -0.0, z - 0.06, z + 0.1, trim)
            rail(a, c, z + 0.1, -0.52, metal, h=0.85, step=0.12)
    periodic(b)


def screen():
    """Flats of 1965-2000 in Lagos, Abidjan, Dakar, Luanda, Kinshasa: concrete floors, balconies and stairs behind
    pierced blocks, stains under every slab, boxes of coolers."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (228, 220, 202), dirt=0.32), m_concrete('slab', (204, 198, 184), tint=0.5, joints=None, stains=0.36)
    block, frame = m_plain('block', (218, 208, 188), rough=0.92, noise=0.12, tint=0.7), m_plain('frame', (134, 130, 118), rough=0.5, metal=0.2, noise=0.02)
    parts, line, metal, dark = coolers(), cloth(), iron((86, 80, 70)), m_plain('dark', (70, 64, 56), rough=0.95)
    gl = glass(223)

    def b(ox, oz):
        rnd = random.Random(223)
        for f in range(2):
            z = oz + f * fh
            log, win, stair = (ox + 0.35, ox + 3.65, z + 0.1, z + 2.65), (ox + 4.6, ox + 5.8, z + 0.95, z + 2.2), (ox + 6.35, ox + 7.65, z + 0.1, z + 2.85)
            wall_with_holes(ox, ox + W, z, z + fh, [log, win, stair], wall)
            reveal(*log, 1.0, wall)
            quad((log[0], 1.0, log[2]), (log[1], 1.0, log[2]), (log[1], 1.0, log[3]), (log[0], 1.0, log[3]), wall)
            window(ox + 0.7, ox + 2.1, z + 0.12, z + 2.2, pick(gl, rnd), frame, depth=0.05, y=0.9, mullions=(2, 1), transom=0.8, fw=0.06)
            glass_louvres(ox + 2.5, ox + 3.4, z + 0.95, z + 2.2, pick(gl, rnd), frame, depth=0.95, leaves=1)
            claustra(ox + 0.4, ox + 3.6, z + 0.14, z + 1.02, -0.1, block, size=0.3, kind='cross' if f else 'diamond')
            box(ox + 0.3, ox + 3.7, -0.13, 0.04, z + 1.02, z + 1.12, slab)
            if f == 0:
                washing(ox + 0.6, ox + 3.4, z + 2.35, 0.2, line, rnd)
            reveal(*win, 0.14, slab)
            glass_louvres(*win, pick(gl, rnd), frame, depth=0.13, leaves=2)
            grille(*win, -0.02, metal, step=0.16, bars=3)
            box(win[0] - 0.15, win[1] + 0.15, -0.5, 0.0, win[3] + 0.08, win[3] + 0.17, slab)
            reveal(*stair, 0.4, wall)
            quad((stair[0], 0.4, stair[2]), (stair[1], 0.4, stair[2]), (stair[1], 0.4, stair[3]), (stair[0], 0.4, stair[3]), dark)
            claustra(stair[0], stair[1], stair[2], stair[3], 0.02, block, size=0.27, kind='grid', thick=0.07)
            box(ox, ox + W, -0.2, 0.0, z - 0.1, z + 0.08, slab)
            cooler(ox + 4.75, z + 0.32, parts)
    periodic(b)


def tropical():
    """Ibadan, Accra, Dakar-Plateau, Abidjan-Plateau, Yaounde, 1950-75: a deep egg-crate of white concrete before
    strips of glass, coloured panels under the sills."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    conc, back = m_concrete('conc', (232, 228, 216), tint=0.8, joints=None, stains=0.26), photo.plaster('back', (212, 206, 190), dirt=0.2)
    panel = [m_plain('panel0', (74, 126, 142), rough=0.7, noise=0.12), m_plain('panel1', (196, 146, 66), rough=0.7, noise=0.12), m_plain('panel2', (204, 198, 182), rough=0.7, noise=0.1)]
    frame, parts = m_plain('frame', (122, 122, 114), rough=0.4, metal=0.3, noise=0.0), coolers()
    gl = glass(224)

    def b(ox, oz):
        rnd = random.Random(224)
        n = 4
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + i * W / n + 0.16, ox + (i + 1) * W / n - 0.16, z + 1.0, z + 2.6) for i in range(n)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, back, y=0.45)
            for i, h in enumerate(holes):
                window(*h, pick(gl, rnd), frame, depth=0.1, y=0.45, mullions=(2, 1), transom=0.72, fw=0.05)
                box(h[0], h[1], 0.4, 0.45, z + 0.24, z + 0.94, panel[(i + 2 * f) % 3])
                # Two tilted blades shade the upper half.
                for k in range(3):
                    q = z + 1.9 + k * 0.28
                    quad((h[0] - 0.05, -0.18, q - 0.1), (h[1] + 0.05, -0.18, q - 0.1), (h[1] + 0.05, 0.1, q + 0.06), (h[0] - 0.05, 0.1, q + 0.06), conc)
                    box(h[0] - 0.05, h[1] + 0.05, -0.2, -0.17, q - 0.14, q - 0.09, conc)
            box(ox, ox + W, -0.5, 0.45, z - 0.12, z + 0.08, conc)
            if f:
                cooler(ox + 2.6, z + 0.3, parts, y=0.4)
        for i in range(n):
            x = ox + i * W / n
            box(x - 0.09, x + 0.09, -0.46, 0.45, oz + 0.08, oz + H - 0.12, conc)
    periodic(b)


def bungalow():
    """Houses from Banjul to Pointe-Noire: rendered blocks in a warm colour, a verandah on square posts, louvres, a door
    of welded steel, pierced blocks under the eaves."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, plinth = photo.plaster('wall', (234, 218, 184), dirt=0.26), two_tone('plinth', (164, 116, 88))
    trim, steel = m_plain('trim', (238, 234, 222), rough=0.88, noise=0.1, tint=0.2), m_plain('steel', (92, 66, 52), rough=0.6, noise=0.1)
    frame, metal, block = m_plain('frame', (170, 166, 152), rough=0.5, metal=0.2, noise=0.02), iron((78, 72, 64)), m_plain('block', (222, 212, 190), rough=0.92, noise=0.1, tint=0.6)
    gl = glass(225)

    def b(ox, oz):
        rnd = random.Random(225)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.75, ox + 1.95, z + 0.9, z + 2.1), (ox + 2.55, ox + 3.5, z + (0.12 if f else 0.9), z + 2.1), (ox + 5.2, ox + 6.7, z + 0.9, z + 2.1)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.15, trim)
                if i == 1 and f:   # onto the verandah
                    quad((h[0], 0.13, h[2]), (h[1], 0.13, h[2]), (h[1], 0.13, h[3]), (h[0], 0.13, h[3]), steel)
                    for k in range(3):
                        prism([(h[0] + 0.2, h[2] + 0.45 + k * 0.6), (h[0] + 0.47, h[2] + 0.2 + k * 0.6), (h[1] - 0.2, h[2] + 0.45 + k * 0.6), (h[0] + 0.47, h[2] + 0.7 + k * 0.6)], 0.1, 0.13, frame)
                    continue
                glass_louvres(*h, pick(gl, rnd), frame, depth=0.14, leaves=1 if i == 1 else 3 if i == 2 else 2)
                grille(*h, -0.01, metal, step=0.17, bars=2)
                box(h[0] - 0.1, h[1] + 0.1, -0.09, 0.0, h[2] - 0.09, h[2], trim)
            for a, c in ((0.0, 2.55), (3.5, W)) if f else ((0.0, W),):   # the door cuts it
                box(ox + a, ox + c, -0.012, 0.0, z, z + 0.7, plinth)
            claustra(ox + 5.3, ox + 6.6, z + 2.3, z + 2.58, -0.1, block, size=0.26, kind='cross', thick=0.04)
        # The verandah of one house, on posts through both floors.
        for x in (ox + 0.35, ox + 3.62):
            box(x, x + 0.24, -1.0, -0.76, oz, oz + H - 0.2, trim)
        box(ox + 0.25, ox + 3.95, -1.05, 0.0, oz + fh - 0.12, oz + fh + 0.08, trim)
        rail(ox + 0.6, ox + 3.62, oz + fh + 0.08, -0.92, metal, h=0.85, step=0.18)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.18, oz + H - 0.03, trim)
    periodic(b)


def public():
    """Ministries, universities, banks, stations: tall fins of pale concrete over dark glass, gold-brown aluminium,
    a pierced frieze, granite at the foot."""
    W, H = Cell.W, Cell.H
    conc, stone = m_concrete('conc', (230, 224, 208), tint=0.7, joints=None, stains=0.2), m_plain('stone', (128, 116, 104), rough=0.6, noise=0.14)
    bronze, light = m_plain('bronze', (116, 88, 58), rough=0.4, metal=0.4, noise=0.04), m_plain('light', (236, 230, 214), rough=0.85, noise=0.08, tint=0.5)
    gl = glass(226)

    def b(ox, oz):
        rnd = random.Random(226)
        for h in range(4):
            x0, x1 = ox + h * W / 4 + 0.2, ox + (h + 1) * W / 4 - 0.2
            wall_with_holes(x0 - 0.2, x1 + 0.2, oz, oz + H, [(x0, x1, oz + 0.6, oz + 7.6)], conc)
            reveal(x0, x1, oz + 0.6, oz + 7.6, 0.3, conc)
            window(x0, x1, oz + 0.6, oz + 3.75, pick(gl, rnd), bronze, depth=0.3, mullions=(2, 2), fw=0.07)
            window(x0, x1, oz + 4.45, oz + 7.6, pick(gl, rnd), bronze, depth=0.3, mullions=(2, 2), fw=0.07)
            box(x0, x1, 0.12, 0.3, oz + 3.75, oz + 4.45, bronze)
            for t in (-0.2, 0.62):
                box(x0 + t - 0.005, x0 + t + 0.165, -0.62, 0.0, oz + 0.6, oz + 7.75, light)
        claustra(ox, ox + W, oz + 7.95, oz + 8.55, -0.14, light, size=0.5, kind='diamond', thick=0.07)
        box(ox, ox + W, -0.66, 0.0, oz + 7.75, oz + 7.93, light)
        box(ox, ox + W, -0.3, 0.0, oz + 8.58, oz + 8.8, light)
        box(ox, ox + W, -0.1, 0.0, oz, oz + 0.58, stone)
    periodic(b)


def shops():
    """The street floor: open shops hung with goods, steel doors painted by a network, hand-lettered boards, an umbrella,
    drums and crates."""
    W, H = Cell.W, Cell.H
    wall, dirt = photo.plaster('wall', (214, 196, 164), dirt=0.34, tint=0.0), m_plain('dirt', (160, 118, 88), rough=0.95, noise=0.2)
    signs = [m_plain(f'sign{i}', c, rough=0.5, noise=0.1) for i, c in enumerate([(240, 196, 40), (196, 44, 36), (30, 112, 72), (238, 234, 222), (34, 82, 150)])]
    steel = [m_corrugated(f'steel{i}', c, period=0.14, tint=0.0, rough=0.6, metal=0.2, axis='v') for i, c in enumerate([(200, 160, 44), (60, 104, 136)])]
    dark, wood = m_plain('dark', (48, 42, 36), rough=0.9, noise=0.08), m_plain('wood', (140, 104, 70), rough=0.85, noise=0.15)
    tin = m_corrugated('tin', (164, 140, 118), period=0.12, tint=0.0, rough=0.7, metal=0.2, axis='u')
    lit = lit_glass(227, [(0.26, 0.2, 0.12), (0.2, 0.2, 0.16)])

    def b(ox, oz):
        rnd = random.Random(227)
        bays, top = [(ox + 0.3, ox + 2.0), (ox + 2.3, ox + 3.8), (ox + 4.3, ox + 6.0), (ox + 6.3, ox + 7.7)], oz + 2.6
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.04, top) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.04, top, 0.5, wall)
            if i % 2:
                quad((a, 0.2, oz), (c, 0.2, oz), (c, 0.2, top), (a, 0.2, top), steel[i // 2])
                continue
            quad((a, 0.5, oz), (c, 0.5, oz), (c, 0.5, top), (a, 0.5, top), lit[i // 2])
            for j in range(4):   # shelves with tins, goods on strings
                box(a + 0.05, c - 0.05, 0.3, 0.48, oz + 0.5 + j * 0.5, oz + 0.54 + j * 0.5, wood)
                for k in range(5):
                    q = a + 0.1 + k * 0.31
                    box(q, q + 0.22, 0.26 + 0.004 * k, 0.45, oz + 0.54 + j * 0.5, oz + 0.76 + j * 0.5 + 0.05 * (k % 3), signs[rnd.randrange(5)])
            for k in range(4):
                q = a + 0.15 + k * 0.4
                box(q, q + 0.26, -0.03 - 0.004 * k, 0.02, top - 0.6 - 0.12 * (k % 2), top - 0.05, signs[rnd.randrange(5)])
            for leaf in (a - 0.42 if i else a - 0.24, c):   # doors folded back
                box(leaf, leaf + 0.24, -0.06, 0.0, oz + 0.05, top, steel[i // 2])
        for i, (a, c, m, t, h) in enumerate(((0.15, 2.1, 0, 1, 0.8), (2.2, 3.95, 3, 4, 0.62), (4.15, 6.1, 2, 3, 0.72), (6.2, 7.85, 1, 3, 0.6))):
            box(ox + a, ox + c, -0.07 - 0.02 * i, 0.0, oz + 2.92, oz + 2.92 + h, signs[m])
            letters(ox + a + 0.1, ox + c - 0.1, oz + 3.08, oz + 2.78 + h, -0.07 - 0.02 * i, signs[t], step=0.19, gap=6)
        quad((ox + 0.1, -1.2, oz + 2.45), (ox + 3.95, -1.2, oz + 2.45), (ox + 3.95, -0.0, oz + 2.86), (ox + 0.1, -0.0, oz + 2.86), tin)
        for x in (ox + 0.2, ox + 3.7):
            box(x, x + 0.08, -1.15, -1.07, oz, oz + 2.47, wood)
        for k, x in enumerate((ox + 4.4, ox + 5.0, ox + 6.5)):
            box(x, x + 0.5, -0.6, -0.15, oz, oz + 0.62 + 0.12 * k, signs[(4, 1, 3)[k]])
        for a, c in ((0.0, 0.3), (2.0, 2.3), (3.8, 4.3), (6.0, 6.3), (7.7, W)):   # mud splashed on the piers
            box(ox + a, ox + c, -0.02, 0.0, oz, oz + 0.42, dirt)
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.2, oz + H - 0.06, wall)
    periodic(b)


def roof():
    sheet_roof(0.62)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('west_africa_screen', screen, 'facade', 8.0, 6.2, 2),
    ('west_africa_bungalow', bungalow, 'facade', 8.0, 5.8, 2),
    ('west_africa_tenement', tenement, 'facade', 7.8, 5.8, 2),
    ('west_africa_tropical', tropical, 'facade', 8.0, 6.4, 2),
    ('west_africa_brazilian', brazilian, 'facade', 8.0, 6.6, 2),
    ('west_africa_public', public, 'facade', 8.0, 9.0, 2),
    ('west_africa_shops', shops, 'ground', 8.0, 4.4, 1),
    ('west_africa_sheets', roof, 'roof', 5.0, 5.0, 0),
]
