"""The building set of the Indus and the Hindu Kush (world map: src/maps/world/city-regions.js 'indus'): Pakistan and
Afghanistan.

Eight cells, in the order of the runtime's regional slots: the walled cities with their carved bays, Karachi's yellow
stone, its flats, the kothi of the suburbs, mud brick with blue frames, the Mughal-Gothic of Lahore.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_concrete,
                        m_corrugated)
import photo
from america import awning, letters, lit_glass, rail
from italy import arch, glass, louvres, pick, ring, surround, window
from africa import (blind, claustra, cloth, cooler, coolers, deck_roof, dish, grille, iron, washing)
from south_asia import brackets, cusped, desert_cooler, jharokha, lattice, lotus, paints, sunshade


def walled():
    """Lahore inside the gates, Peshawar, Multan, Rawalpindi: small dark brick, bays of carved deodar with lattices
    and coloured glass, plaster arches, faded paint."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (190, 134, 106), mortar=(0.52, 0.45, 0.36), tint=0.8, brick=(0.2, 0.06), var=0.26)
    wood, light, lime = m_plain('wood', (104, 72, 50), rough=0.8, noise=0.18), m_plain('light', (140, 104, 72), rough=0.8, noise=0.16), photo.plaster('lime', (226, 208, 176), dirt=0.34, tint=0.6)
    colour = paints([(150, 52, 44), (56, 112, 92), (206, 158, 64)], 'pane', rough=0.2)
    gl = glass(321)

    def b(ox, oz):
        rnd = random.Random(321)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 4.65 + i * 1.6, ox + 5.6 + i * 1.6, z + 0.5, z + 2.55) for i in range(2)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, brick)
            for i, h in enumerate(wins):
                reveal(*h, 0.22, lime)
                cusped(h[0], h[1], h[3] - 0.5, h[3], lime, 0.2)
                window(*h, pick(gl, rnd), wood, depth=0.22, mullions=(2, 3), fw=0.06)
                if (i + f) % 2:
                    lattice(h[0] + 0.02, h[1] - 0.02, h[2] + 0.02, h[2] + 0.95, 0.1, light, step=0.13)
                for a, c, p, q in ((h[0] - 0.2, h[0], h[2] - 0.12, h[3] + 0.2), (h[1], h[1] + 0.2, h[2] - 0.12, h[3] + 0.2), (h[0], h[1], h[3], h[3] + 0.2)):
                    box(a, c, -0.03, 0.0, p, q, lime)
                box(h[0] - 0.28, h[1] + 0.28, -0.12, 0.0, h[3] + 0.2, h[3] + 0.3, lime)
            # The bay hangs over the lane: apron, lattices, a row of coloured panes, a fretted eave.
            a, c, out = ox + 0.6, ox + 3.5, 0.85
            brackets(a, c, z + 0.3, out, wood, n=4, w=0.12, drop=0.36)
            box(a - 0.05, c + 0.05, -out - 0.04, 0.0, z + 0.3, z + 0.4, light)
            box(a, c, -out, 0.0, z + 0.4, z + 1.0, wood)
            for k in range(4):
                x = a + 0.1 + k * 0.7
                box(x, x + 0.58, -out - 0.02, -out, z + 0.47, z + 0.93, light)
                lotus(x + 0.29, z + 0.7, 0.17, -out - 0.02, wood, light, n=6)
            box(a - 0.03, c + 0.03, -out - 0.03, 0.0, z + 1.0, z + 1.07, light)
            for k in range(5):
                x = a + k * (c - a - 0.1) / 4
                box(x, x + 0.1, -out, -out + 0.12, z + 1.07, z + 2.6, light)
            for k in range(4):
                p, q = a + k * (c - a - 0.1) / 4 + 0.1, a + (k + 1) * (c - a - 0.1) / 4
                window(p, q, z + 1.07, z + 2.15, pick(gl, rnd), wood, depth=0.14, y=-out, mullions=(1, 1), fw=0.04)
                if (k + f) % 3 != 1:
                    lattice(p, q, z + 1.07, z + (1.65 if k % 2 else 2.15), -out + 0.03, light, step=0.11)
                box(p, q, -out + 0.03, -out + 0.1, z + 2.15, z + 2.22, light)
                for j in range(3):
                    s = p + j * (q - p) / 3
                    quad((s + 0.015, -out + 0.07, z + 2.22), (s + (q - p) / 3 - 0.015, -out + 0.07, z + 2.22), (s + (q - p) / 3 - 0.015, -out + 0.07, z + 2.6), (s + 0.015, -out + 0.07, z + 2.6), colour[(j + k) % 3])
            box(a, c, -out + 0.002, 0.0, z + 2.6, z + 2.72, wood)
            sunshade(a - 0.15, c + 0.15, z + 2.92, out + 0.3, wood, drop=0.16, thick=0.04)
            for k in range(14):
                x = a - 0.12 + k * (c - a + 0.24) / 14
                prism([(x, z + 2.73), (x + 0.2, z + 2.73), (x + 0.1, z + 2.6)], -out - 0.31, -out - 0.29, light)
            box(ox + 4.05, ox + W + 0.2, -0.05, 0.0, z - 0.06, z + 0.1, lime)
    periodic(b)


def gizri():
    """Saddar, the Bunder Road, Karachi Port, Quetta, 1850-1940: yellow Gizri stone, round heads with a keystone,
    balustrades on brackets, coats of soot."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (222, 198, 152), tint=0.7, block=(0.6, 0.3), rough=0.92, var=0.16, joint=0.01)
    trim, frame, metal = m_plain('trim', (234, 216, 176), rough=0.88, noise=0.16, tint=0.5), m_plain('frame', (112, 92, 70), rough=0.7, noise=0.1), iron((64, 62, 58))
    leaf, parts = louvres('sage'), coolers()
    gl = glass(322)

    def b(ox, oz):
        rnd = random.Random(322)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.75 + i * 2, ox + 1.75 + i * 2, z + (0.2 if i < 2 else 0.85), z + 2.85) for i in range(4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.3, trim)
                spring = h[3] - 0.5
                arch(h[0], h[1], spring, wall, 0.28)
                ring(h[0], h[1], spring, trim, w=0.16, out=0.07)
                c = (h[0] + h[1]) / 2
                prism([(c - 0.08, h[3] - 0.03), (c + 0.08, h[3] - 0.03), (c + 0.13, h[3] + 0.3), (c - 0.13, h[3] + 0.3)], -0.13, 0.0, trim)
                window(*h, pick(gl, rnd), frame, depth=0.3, mullions=(2, 1), transom=0.8, fw=0.055)
                if (i + 2 * f) % 3 == 0:
                    box(h[0] + 0.02, h[0] + 0.48, 0.16, 0.21, h[2] + 0.03, spring, leaf)
                for a in (h[0] - 0.17, h[1] + 0.01):
                    box(a, a + 0.16, -0.06, 0.0, h[2], spring, trim)
                    box(a - 0.04, a + 0.2, -0.1, 0.0, spring - 0.1, spring, trim)
                if i > 1:
                    box(h[0] - 0.24, h[1] + 0.24, -0.15, 0.0, h[2] - 0.13, h[2], trim)
            a, c = ox + 0.35, ox + 4.05
            box(a, c, -0.92, 0.0, z + 0.02, z + 0.18, trim)
            brackets(a, c, z + 0.02, 0.8, trim, n=4, w=0.2, drop=0.4)
            rail(a, c, z + 0.18, -0.88, metal, h=0.9, step=0.12, thick=0.025)
            for k in range(6):
                q = a + 0.3 + k * 0.62
                prism([(q - 0.16, z + 0.62), (q, z + 0.42), (q + 0.16, z + 0.62), (q, z + 0.82)], -0.9, -0.885, metal)
            box(ox, ox + W, -0.14, 0.0, z + fh - 0.22, z + fh - 0.08, trim)
        cooler(ox + 5.75, oz + fh + 0.15, parts, w=0.8)
        cooler(ox + 5.8, oz + 0.2, parts)
    periodic(b)


def karachi():
    """Clifton, Gulshan, Gulistan-e-Johar, Lahore's plazas, 1970-2010: beige flats seven floors high, balconies behind
    bars and boards, painted bands, coolers in rows, wires."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (232, 214, 180), dirt=0.32), m_concrete('slab', (212, 200, 178), tint=0.5, joints=None, stains=0.34)
    metal, frame, white = iron((86, 84, 80)), m_plain('frame', (152, 152, 146), rough=0.45, metal=0.3, noise=0.04), m_plain('white', (232, 230, 222), noise=0.05)
    parts, line, board = coolers(), cloth(), m_corrugated('board', (108, 142, 128), period=0.12, tint=0.0, rough=0.7, metal=0.0, axis='u')
    gl = glass(323)

    def b(ox, oz):
        rnd = random.Random(323)
        for f in range(2):
            z = oz + f * fh
            log, wins = (ox + 4.35, ox + 7.6, z + 0.1, z + 2.55), [(ox + 0.6, ox + 1.9, z + 0.9, z + 2.2), (ox + 2.5, ox + 3.4, z + 0.9, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], wall)
            reveal(*log, 1.1, wall)
            quad((log[0], 1.1, log[2]), (log[1], 1.1, log[2]), (log[1], 1.1, log[3]), (log[0], 1.1, log[3]), wall)
            window(ox + 4.7, ox + 5.9, z + 0.12, z + 2.2, pick(gl, rnd), frame, depth=0.05, y=1.0, mullions=(2, 1), fw=0.06)
            box(log[0] - 0.1, log[1] + 0.1, -0.24, 0.0, z - 0.04, z + 0.14, slab)
            box(log[0], log[1], -0.13, -0.08, z + 0.14, z + 0.86, slab)
            for k in range(3):   # three panels with a border, as the masons cast them
                a = log[0] + k * (log[1] - log[0]) / 3
                box(a + 0.02, a + 1.06, -0.2, -0.1, z + 0.14, z + 0.86, wall)
                box(a + 0.18, a + 0.9, -0.225, -0.2, z + 0.28, z + 0.72, slab)
            box(log[0] - 0.1, log[1] + 0.1, -0.25, -0.06, z + 0.86, z + 0.95, slab)
            if f:
                grille(log[0], log[1], z + 0.95, log[3], -0.12, metal, step=0.15, bars=4)
                box(log[0] + 1.7, log[1], -0.06, -0.03, z + 0.95, log[3], board)
            else:
                washing(log[0] + 0.1, log[1] - 0.1, z + 2.3, -0.16, line, rnd)
            for i, h in enumerate(wins):
                reveal(*h, 0.15, slab)
                window(*h, pick(gl, rnd), frame, depth=0.15, mullions=(3 - i, 1), fw=0.045)
                grille(*h, 0.02, metal, step=0.14, bars=3)
                for a, c in ((h[0] - 0.14, h[0]), (h[1], h[1] + 0.14)):
                    box(a, c, -0.44, 0.0, h[2] - 0.1, h[3] + 0.16, slab)
                box(h[0], h[1], -0.43, 0.0, h[3] + 0.04, h[3] + 0.14, slab)
            cooler(ox + 0.8 + 0.1 * f, z + 0.18, parts)
            cooler(ox + 2.6, z + 0.22, parts)
            box(ox, ox + 4.2, -0.03, 0.0, z + 2.55, z + 2.7, slab)
        box(ox + 3.8, ox + 3.9, -0.1, 0.0, oz, oz + H, metal)
        dish(ox + 3.55, oz + fh + 0.35, white, metal, r=0.32)
    periodic(b)


def kothi():
    """Gulberg, Defence, Islamabad's F and E sectors, Kabul's Sherpur: a cream villa with columns through two floors,
    cut stone beside the windows, wide dark glass, a moulded cornice."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (242, 232, 210), dirt=0.16), m_plain('trim', (248, 243, 230), rough=0.78, noise=0.08, tint=0.25)
    stone = m_stone('stone', (212, 182, 140), tint=0.2, block=(0.45, 0.15), rough=0.9, var=0.26)
    dark, metal = m_plain('dark', (74, 60, 50), rough=0.45, metal=0.1, noise=0.0), iron((52, 48, 44))
    gl = glass(324)

    def b(ox, oz):
        rnd = random.Random(324)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.9, ox + 3.1, z + (0.14 if f else 0.7), z + 2.45), (ox + 4.85, ox + 5.85, z + 0.7, z + 2.35), (ox + 6.4, ox + 7.4, z + 0.7, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.2, trim)
                window(*h, pick(gl, rnd), dark, depth=0.2, mullions=(4 if i == 0 else 2, 1), transom=0.75, fw=0.055)
                if i:
                    surround(*h, trim, w=0.13, out=0.07, head=0.1)
            box(ox + 5.98, ox + 6.27, -0.05, 0.0, z + 0.45, z + 2.6, stone)
            box(ox, ox + W, -0.06, 0.0, z - 0.1, z + 0.06, trim)
        for x in (ox + 0.3, ox + 3.34):   # columns through two floors
            box(x - 0.08, x + 0.44, -1.02, -0.5, oz + 0.06, oz + 0.34, trim)
            for d, (p, q) in ((0.0, (-0.9, -0.62)), (0.05, (-0.95, -0.57)), (0.1, (-0.97, -0.55))):
                box(x + d, x + 0.36 - d, p, q, oz + 0.34, oz + H - 0.72, trim)
            box(x - 0.08, x + 0.44, -1.01, -0.51, oz + H - 0.72, oz + H - 0.5, trim)
        box(ox + 0.1, ox + 3.9, -1.08, 0.0, oz + H - 0.5, oz + H - 0.2, wall)
        box(ox + 0.0, ox + 4.0, -1.2, 0.0, oz + H - 0.2, oz + H - 0.08, trim)
        a, c, z = ox + 0.74, ox + 3.26, oz + fh
        box(a, c, -0.8, 0.0, z - 0.08, z + 0.1, trim)
        rail(a, c, z + 0.1, -0.76, metal, h=0.85, step=0.13, thick=0.025)
    periodic(b)


def mud():
    """Kabul's hillsides, Herat, Peshawar's villages, interior Sindh: walls of sun-dried brick under straw and mud,
    timber lintels, frames in blue or turquoise, plastic over the panes, wind catchers' slots."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, patch = photo.plaster('wall', (212, 184, 146), dirt=0.3), m_plain('patch', (198, 168, 130), rough=0.98, noise=0.24, tint=0.8)
    wood, blue, dark = m_plain('wood', (112, 86, 62), rough=0.9, noise=0.24), m_plain('blue', (72, 140, 158), rough=0.7, noise=0.16), m_plain('dark', (62, 48, 38), rough=0.95)
    white = m_plain('white', (226, 218, 198), rough=0.95, noise=0.16)
    gl = glass(325)

    def b(ox, oz):
        rnd = random.Random(325)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.85, ox + 2.05, z + 0.8, z + 1.95), (ox + 2.75, ox + 3.45, z + 0.95, z + 1.95), (ox + 5.3, ox + 6.6, z + 0.8, z + 1.95)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.3, white if i != 1 else wall)
                window(*h, pick(gl, rnd), blue, depth=0.26, mullions=(3 if i != 1 else 2, 2), fw=0.065)
                box(h[0] - 0.26, h[1] + 0.26, -0.03, 0.03, h[3], h[3] + 0.13, wood)
                box(h[0] - 0.07, h[1] + 0.07, -0.06, 0.0, h[2] - 0.08, h[2], wood)
                if i != 1:
                    for a, c, p, q in ((h[0] - 0.13, h[0], h[2], h[3]), (h[1], h[1] + 0.13, h[2], h[3])):
                        box(a, c, -0.015, 0.0, p, q, white)
            # Round beam ends under the floor, a course of slots under the ceiling.
            for k in range(11):
                x = ox + 0.2 + k * W / 11
                box(x, x + 0.13, -0.24 - 0.05 * (k % 3), 0.0, z + fh - 0.3, z + fh - 0.17, wood)
            for k in range(3):
                x = ox + 4.2 + k * 0.28
                box(x, x + 0.13, -0.004, 0.0, z + 1.6, z + 1.95, dark)
            box(ox, ox + W, -0.05, 0.0, z + fh - 0.15, z + fh - 0.02, patch)
            box(ox + (6.9 if f else 0.3), ox + (7.7 if f else 1.7), -0.012, 0.0, z + 0.05, z + 0.62, patch)
        box(ox + 7.2, ox + 7.26, -0.3, -0.24, oz, oz + H, wood)
    periodic(b)


def mall():
    """The Mall of Lahore, colleges and courts from Multan to Peshawar, 1870-1935, and what still copies them: red brick,
    lobed arches edged in white, a screen above, a little dome of plaster on every pier."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (188, 108, 82), mortar=(0.6, 0.52, 0.44), tint=0.45, brick=(0.23, 0.07), var=0.2)
    white, wood = m_plain('white', (240, 230, 208), rough=0.88, noise=0.12, tint=0.15), m_plain('wood', (92, 66, 48), rough=0.65, noise=0.08)
    tile = paints([(42, 92, 128), (226, 212, 174), (74, 132, 116)], 'tile', rough=0.35)
    gl = glass(326)

    def b(ox, oz):
        rnd = random.Random(326)
        for h in range(2):
            x = ox + h * W / 2
            low, up = (x + 1.05, x + 2.95, oz + 0.5, oz + 4.1), [(x + 1.05, x + 1.9, oz + 5.2, oz + 7.1), (x + 2.1, x + 2.95, oz + 5.2, oz + 7.1)]
            wall_with_holes(x, x + W / 2, oz, oz + H, [low, *up], brick)
            reveal(*low, 0.6, white)
            cusped(low[0], low[1], low[3] - 1.05, low[3], white, 0.2)
            cusped(low[0] + 0.16, low[1] - 0.16, low[3] - 1.05, low[3] - 0.2, brick, 0.1, y=0.24)
            for a in (low[0], low[1] - 0.16):
                box(a, a + 0.16, 0.24, 0.34, low[2], low[3] - 0.2, brick)
            window(*low, pick(gl, rnd), wood, depth=0.58, mullions=(4, 3), fw=0.055)
            for a, c, p, q in ((low[0] - 0.36, low[0] - 0.2, low[2], low[3] + 0.32), (low[1] + 0.2, low[1] + 0.36, low[2], low[3] + 0.32), (low[0] - 0.36, low[1] + 0.36, low[3] + 0.32, low[3] + 0.46)):
                box(a, c, -0.07, 0.0, p, q, white)
            for s in (low[0] + 0.12, low[1] - 0.12):
                lotus(s, low[3] - 0.06, 0.15, 0.0, white, tile[0])
            for u in up:
                reveal(*u, 0.3, white)
                cusped(u[0], u[1], u[3] - 0.5, u[3], white, 0.22)
                window(*u, pick(gl, rnd), wood, depth=0.3, mullions=(2, 3), fw=0.05)
                claustra(u[0], u[1], u[2], u[2] + 0.62, 0.05, white, size=0.21, kind='cross', thick=0.035)
                box(u[0] - 0.1, u[1] + 0.1, -0.03, 0.0, u[3] + 0.1, u[3] + 0.2, white)
            box(x + 0.8, x + 3.2, -0.14, 0.0, oz + 5.02, oz + 5.2, white)
            # The pier runs up to a finial.
            box(x - 0.3, x + 0.3, -0.24, 0.0, oz, oz + 7.75, brick)
            for q in (0.0, 4.55, 7.55):
                box(x - 0.36, x + 0.36, -0.3, 0.0, oz + q, oz + q + 0.24, white)
            for k, (r, q) in enumerate(((0.24, 7.79), (0.3, 7.95), (0.25, 8.13), (0.13, 8.3))):
                box(x - r, x + r, -r - 0.02, 0.0, oz + q, oz + q + 0.18, white)
        for k in range(24):   # glazed band
            x = ox + 0.36 + k * (W - 0.02) / 24
            box(x - 0.36, x - 0.05, -0.02, 0.0, oz + 4.6, oz + 4.78, tile[k % 3])
        box(ox, ox + W, -0.1, 0.0, oz + 4.8, oz + 4.9, white)
        sunshade(ox - 0.001, ox + W, oz + 7.72, 0.55, white, drop=0.12, thick=0.05)
        for k in range(20):
            x = ox + 0.06 + k * W / 20
            prism([(x, oz + 8.5), (x + 0.28, oz + 8.5), (x + 0.28, oz + 8.72), (x + 0.14, oz + 8.88), (x, oz + 8.72)], -0.05, 0.0, white)
    periodic(b)


def shops():
    """The bazaar: boards in Urdu on green, red and black, shutters painted by a mobile company, cloth on hangers,
    a tea house, steel verandahs."""
    W, H = Cell.W, Cell.H
    wall, step = photo.plaster('wall', (214, 194, 158), dirt=0.32, tint=0.0), m_plain('step', (156, 142, 120), rough=0.95, noise=0.16)
    signs = paints([(22, 110, 66), (200, 34, 34), (32, 34, 38), (244, 240, 228), (236, 190, 40), (38, 84, 152)])
    steel, ad, dark = m_corrugated('steel', (138, 146, 146), period=0.09, tint=0.0, rough=0.5, metal=0.3, axis='v'), m_corrugated('ad', (46, 142, 92), period=0.09, tint=0.0, rough=0.55, metal=0.1, axis='v'), m_plain('dark', (50, 44, 38), rough=0.85, noise=0.06)
    lit, line = lit_glass(327, [(0.34, 0.28, 0.17), (0.28, 0.28, 0.25), (0.36, 0.25, 0.12)]), cloth()

    def b(ox, oz):
        rnd = random.Random(327)
        bays = [(0.25, 2.0), (2.3, 3.75), (4.3, 6.1), (6.4, 7.75)]
        top = oz + 2.75
        wall_with_holes(ox, ox + W, oz, oz + H, [(ox + a, ox + c, oz + 0.22, top) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            a, c = ox + a, ox + c
            reveal(a, c, oz + 0.22, top, 0.5, dark)
            if i == 1:
                quad((a, 0.1, oz + 0.22), (c, 0.1, oz + 0.22), (c, 0.1, top), (a, 0.1, top), ad)
                letters(a + 0.15, c - 0.15, oz + 1.3, oz + 1.75, 0.1, signs[3], step=0.24, gap=5)
            else:
                quad((a, 0.5, oz + 0.22), (c, 0.5, oz + 0.22), (c, 0.5, top), (a, 0.5, top), lit[i % 3])
                box(a, c, 0.04, 0.09, top - 0.28, top, steel)
                if i == 0:
                    for k in range(5):   # cloth on hangers
                        x = a + 0.08 + k * 0.33
                        box(x, x + 0.27, 0.1 + 0.01 * k, 0.16 + 0.01 * k, oz + 0.75, oz + 2.3, line[(k * 2 + 1) % 6])
                elif i == 2:
                    for k in range(3):   # samovars and pots on the counter
                        x = a + 0.15 + k * 0.52
                        box(x, x + 0.34, 0.1, 0.34, oz + 0.95, oz + 1.35 + 0.12 * (k % 2), signs[4 if k == 1 else 3])
                    box(a, c, 0.06, 0.45, oz + 0.22, oz + 0.95, signs[1])
                else:
                    for j in range(3):
                        box(a, c, 0.24, 0.5, oz + 0.26 + j * 0.7, oz + 0.3 + j * 0.7, steel)
                        for k in range(4):
                            x, q = a + 0.08 + k * 0.31, oz + 0.3 + j * 0.7
                            box(x, x + 0.26, 0.28 - 0.003 * k, 0.46, q, q + rnd.uniform(0.3, 0.55), signs[rnd.randrange(6)])
            m, t = ((2, 4), (0, 3), (1, 3), (5, 3))[i]
            box(a - 0.14, c + 0.12, -0.18 - 0.03 * (i % 3), 0.0, oz + 2.9, oz + 3.76 - 0.1 * (i % 2), signs[m])
            letters(a, c, oz + 3.12, oz + 3.4, -0.18 - 0.03 * (i % 3), signs[t], step=0.23, gap=4)
            letters(a + 0.1, c - 0.05, oz + 3.44, oz + 3.54, -0.18 - 0.03 * (i % 3), signs[t], step=0.13, gap=3)
        quad((ox + 4.15, -1.2, oz + 2.5), (ox + 7.95, -1.2, oz + 2.5), (ox + 7.95, 0.0, oz + 2.86), (ox + 4.15, 0.0, oz + 2.86), steel)
        for x in (ox + 4.2, ox + 7.85):
            box(x, x + 0.06, -1.16, -1.1, oz + 0.22, oz + 2.5, dark)
        box(ox, ox + W, -0.5, 0.0, oz, oz + 0.22, step)
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.22, oz + H - 0.05, step)
    periodic(b)


def roof():
    deck_roof((208, 186, 154), (170, 146, 114), patch=(188, 162, 126), seed=328, joints=2)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('indus_walled', walled, 'facade', 8.0, 6.4, 2),
    ('indus_mud', mud, 'facade', 7.8, 5.6, 2),
    ('indus_karachi', karachi, 'facade', 8.0, 6.0, 2),
    ('indus_kothi', kothi, 'facade', 8.0, 6.6, 2),
    ('indus_gizri', gizri, 'facade', 8.0, 7.2, 2),
    ('indus_mall', mall, 'facade', 8.0, 9.0, 2),
    ('indus_shops', shops, 'ground', 8.0, 4.4, 1),
    ('indus_roof', roof, 'roof', 5.6, 5.6, 0),
]
