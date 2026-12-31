"""Barcelona and its plain (world map: src/maps/world/city-regions.js 'barcelona').

Eight cells, in the order of the runtime's regional slots. The blocks of the Eixample have scratched render or Montjuïc
stone, stone balconies and glazed oriels under curved heads. The Gothic quarter hangs green roller blinds over its
rails. Roofs are flat terraces paved with thin red tiles, not pitched as in the rest of Spain.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone,
                        m_concrete)
import photo
from italy import arch, glass, pick, ring, surround, window
from france import guard, iron_mat
from spain import (awning, blind, canvas, leaves, ledge, moulding, pots_on, rollers, storefronts, terracotta)

# No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).


def eixample():
    """1870-1910: a grid of French windows, long stone balconies below, single ones above, carved heads."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (230, 222, 206), courses=0.46), moulding(value=(228, 218, 198), tint=0.4)
    frame, iron = m_plain('frame', (126, 96, 70), rough=0.6, noise=0.05), iron_mat()
    roll = rollers([(72, 98, 78), (150, 120, 84), (196, 186, 162)])
    gl = glass(81)
    drops = [0.15, 0.6, 0.0, 0.35, 1.0, 0.0, 0.25, 0.7]

    def b(ox, oz):
        rnd = random.Random(81)
        pitch = W / 4
        holes = [(ox + (i + 0.5) * pitch - 0.53, ox + (i + 0.5) * pitch + 0.53, oz + f * fh + 0.18, oz + f * fh + 2.8) for f in range(2) for i in range(4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            reveal(x0, x1, z0, z1, 0.28, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.28, mullions=(2, 1), transom=0.78, fw=0.06)
            blind(x0, x1, z0, z1, drops[i], roll[i % 3], y=0.12)
            surround(x0, x1, z0, z1, trim, w=0.16, out=0.07, sill=False)
            # A carved head over each window.
            prism([(x0 - 0.2, z1 + 0.18), (x1 + 0.2, z1 + 0.18), (x1 + 0.05, z1 + 0.42), (c, z1 + 0.56), (x0 - 0.05, z1 + 0.42)], -0.11, 0.0, trim)
            if i > 3:
                ledge(x0 - 0.3, x1 + 0.3, z0 - 0.03, 0.52, trim, thick=0.16)
                guard(x0 - 0.28, x1 + 0.28, z0 - 0.03, -0.49, iron, h=0.96)
        for h in range(2):      # below, one balcony serves two windows
            a, c = ox + h * W / 2 + 0.24, ox + (h + 1) * W / 2 - 0.24
            ledge(a, c, oz + 0.15, 0.78, trim, brackets=4, thick=0.18)
            guard(a + 0.03, c - 0.03, oz + 0.15, -0.74, iron, h=0.98)
    periodic(b)


def modernista():
    """1895-1915: a glazed oriel of three curved-headed lights beside a balcony window, tiles between the floors."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = m_stone('wall', (226, 214, 192), tint=0.75, block=(1.05, 0.45), rough=0.85, var=0.06, joint=0.008), moulding(value=(230, 220, 200), tint=0.35)
    timber, iron = m_plain('frame', (116, 82, 56), rough=0.6, noise=0.06), iron_mat()
    tile = m_brick('tile', (92, 142, 132), mortar=(0.6, 0.58, 0.5), tint=0.25, brick=(0.15, 0.15), var=0.35, rough=0.35)
    rose = m_plain('flower', (196, 112, 96), rough=0.6, noise=0.15)
    roll = rollers([(92, 112, 84)])
    gl = glass(82)

    def b(ox, oz):
        rnd = random.Random(82)
        for f in range(2):
            z = oz + f * fh
            door = (ox + 5.35, ox + 6.75, z + 0.18, z + 2.85)
            wall_with_holes(ox, ox + W, z, z + fh, [door], wall)
            # Oriel on the left half, one light at each splayed side.
            x0, x1, y = ox + 0.45, ox + 3.75, -0.72
            box(x0, x1, y, 0.0, z - 0.22, z + 0.1, trim)
            box(x0 + 0.2, x1 - 0.2, y + 0.1, 0.0, z - 0.4, z - 0.22, trim)
            box(x0, x1, y + 0.005, 0.0, z + 0.1, z + 0.78, trim)
            box(x0, x1, y + 0.004, 0.0, z + 2.82, z + fh - 0.23, trim)
            w = (x1 - x0) / 3
            for k in range(3):
                a, c = x0 + k * w + 0.09, x0 + (k + 1) * w - 0.09
                window(a, c, z + 0.78, z + 2.82, pick(gl, rnd), timber, depth=0.14, y=y, mullions=(2, 1), transom=0.7, fw=0.05)
                r = (c - a) / 2
                arch(a, c, z + 2.82 - r, trim, 0.14, y=y)
                box(a + 0.12, c - 0.12, y - 0.02, y + 0.01, z + 0.24, z + 0.66, tile)
                box((a + c) / 2 - 0.12, (a + c) / 2 + 0.12, y - 0.045, y - 0.018, z + 0.34, z + 0.57, rose)
            for k in range(4):
                x = x0 + k * w
                box(max(x0, x - 0.09), min(x1, x + 0.09), y - 0.05, y + 0.12, z + 0.1, z + 2.9, trim)
            a, c, lo, hi = door
            reveal(a, c, lo, hi, 0.3, wall)
            window(a, c, lo, hi, pick(gl, rnd), timber, depth=0.3, mullions=(2, 1), transom=0.66, fw=0.06)
            arch(a, c, hi - 0.7, wall, 0.3)
            ring(a, c, hi - 0.7, trim, w=0.22, out=0.11)
            blind(a, c, lo, hi - 0.7, [0.0, 0.5][f], roll[0], y=0.12)
            for x in (a - 0.22, c):
                box(x, x + 0.22, -0.11, 0.0, lo, hi - 0.7, trim)
            ledge(a - 0.5, c + 0.5, lo - 0.04, 0.72, trim, thick=0.2)
            # A bellied rail.
            guard(a - 0.47, c + 0.47, lo - 0.04, -0.7, iron, h=0.95, step=0.16)
            for x in (ox + 4.62, ox + 7.32):
                box(x, x + 0.34, -0.02, 0.0, z + 1.0, z + 2.5, tile)
                box(x + 0.06, x + 0.28, -0.045, -0.018, z + 1.6, z + 1.85, rose)
        box(ox, ox + W, -0.05, 0.0, oz + H - 0.14, oz + H - 0.02, trim)
    periodic(b)


def gothic():
    """Ciutat Vella, Gràcia, Barceloneta: narrow old fronts, small balconies, blinds thrown over the rail, washing."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (229, 222, 208), dirt=0.24), moulding(tint=0.35)
    frame, iron = m_plain('frame', (104, 74, 52), rough=0.6, noise=0.05), iron_mat()
    roll = rollers([(62, 98, 70), (78, 112, 82), (164, 136, 92)])
    pot, leaf = terracotta(), leaves()
    linen = [m_plain(f'cloth{i}', c, rough=0.95, noise=0.05) for i, c in enumerate([(232, 230, 224), (122, 152, 184), (204, 116, 96)])]
    pipe = m_plain('pipe', (132, 122, 108), rough=0.6, metal=0.2)
    gl = glass(83)

    def b(ox, oz):
        rnd = random.Random(83)
        for f in range(2):
            z = oz + f * fh
            xs = (0.55, 2.45, 4.45, 6.35)
            holes = [(ox + x, ox + x + 0.9, z + 0.14, z + 2.5) for x in xs]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, (x0, x1, z0, z1) in enumerate(holes):
                reveal(x0, x1, z0, z1, 0.22, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.22, mullions=(2, 1), transom=0.74, fw=0.055)
                surround(x0, x1, z0, z1, trim, w=0.1, out=0.03, sill=False)
                ledge(x0 - 0.24, x1 + 0.24, z0 - 0.02, 0.4, trim, thick=0.1)
                guard(x0 - 0.22, x1 + 0.22, z0 - 0.02, -0.37, iron, h=0.98)
                k = (i + 2 * f) % 4
                if k == 0:
                    m = roll[(i + f) % 3]
                    quad((x0, -0.02, z1 - 0.05), (x1, -0.02, z1 - 0.05), (x1, -0.42, z0 + 1.0), (x0, -0.42, z0 + 1.0), m)
                    quad((x0, -0.42, z0 + 1.0), (x1, -0.42, z0 + 1.0), (x1, -0.42, z0 + 0.45), (x0, -0.42, z0 + 0.45), m)
                elif k == 1:
                    blind(x0, x1, z0, z1, 0.45, roll[i % 3])
                elif k == 2:
                    pots_on(x0 - 0.12, 4, 0.31, z0 - 0.02, -0.32, pot, leaf)
                else:
                    for j in range(3):
                        a = x0 - 0.1 + j * 0.38
                        box(a, a + 0.32, -0.425 - 0.004 * j, -0.405, z0 + 0.3 + 0.12 * (j % 2), z0 + 0.98, linen[(j + f) % 3])
        box(ox + 3.84, ox + 3.92, -0.11, -0.03, oz, oz + H, pipe)
        box(ox, ox + W, -0.04, 0.0, oz + fh - 0.1, oz + fh - 0.02, trim)
    periodic(b)


def flats():
    """1955-80, Les Corts, Sant Martí, the suburbs: ceramic-faced walls, deep terraces, striped awnings, window grids."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_brick('wall', (226, 218, 202), mortar=(0.62, 0.59, 0.53), tint=0.9, brick=(0.4, 0.2), var=0.08, rough=0.55)
    slab, frame = m_concrete('slab', (222, 216, 204), tint=0.2, joints=None), m_plain('frame', (226, 226, 222), noise=0.0)
    roll = rollers([(226, 220, 206), (158, 124, 88)])
    cloth = canvas([(198, 120, 58), (52, 104, 78), (202, 190, 156)])
    iron, leaf = m_plain('iron', (74, 80, 82), rough=0.5, metal=0.5, noise=0.0), leaves()
    pane = m_plain('screen', (150, 166, 168), rough=0.25, noise=0.04)
    gl = glass(84)

    def b(ox, oz):
        rnd = random.Random(84)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 2.6, z + 0.12, z + 2.4), (ox + 3.0, ox + 3.7, z + 1.1, z + 2.4),
                     (ox + 4.55, ox + 5.75, z + 0.95, z + 2.4), (ox + 6.35, ox + 7.55, z + 0.95, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, wall)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(1 if i == 1 else 2, 1), fw=0.06, sill=slab if i > 1 else None)
                blind(*h, [0.15, 0.0, 0.7, 0.3, 0.4, 0.5, 0.2, 1.0][4 * f + i], roll[(i + f) % 2], y=0.04)
            x0, x1 = ox + 0.15, ox + 3.88
            box(x0, x1, -1.3, 0.0, z - 0.14, z + 0.09, slab)
            for k in range(4):
                a = x0 + 0.04 + k * (x1 - x0 - 0.04) / 4
                box(a + 0.03, a + 0.88, -1.24, -1.215, z + 0.17, z + 0.92, pane)
                box(a - 0.02, a + 0.02, -1.26, -1.2, z + 0.09, z + 1.04, iron)
            box(x0, x1, -1.27, -1.195, z + 1.02, z + 1.08, iron)
            awning(x0 + 0.08, x1 - 0.08 if f else x0 + 2.2, z + 2.86, 1.28, 0.85, cloth[f])
            if not f:
                for k in range(3):
                    a = x0 + 2.3 + k * 0.47
                    box(a, a + 0.36, -1.12, -0.82, z + 0.09, z + 0.9 + 0.14 * k, leaf)
            box(ox + 4.12, ox + W + 0.13, -0.06, 0.0, z - 0.12, z + 0.07, slab)
    periodic(b)


def brick():
    """Exposed brick of Sant Andreu, Horta, l'Hospitalet: piers, recessed galleries, blinds; also mills made into flats."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_brick('wall', (190, 120, 86), mortar=(0.55, 0.47, 0.39), tint=0.75, brick=(0.29, 0.06), var=0.22)
    slab, frame = m_concrete('slab', (206, 196, 178), tint=0.15, joints=None), m_plain('frame', (94, 72, 54), noise=0.0)
    inner, iron = photo.plaster('inner', (214, 200, 178), tint=0.2), iron_mat()
    roll = rollers([(188, 170, 134), (68, 100, 74)])
    leaf, pot = leaves(), terracotta()
    gl = glass(85)

    def b(ox, oz):
        rnd = random.Random(85)
        for f in range(2):
            z = oz + f * fh
            gallery = (ox + 4.5, ox + 7.5, z + 0.12, z + 2.72)
            wins = [(ox + 0.65, ox + 1.65, z + 0.8, z + 2.4), (ox + 2.35, ox + 3.35, z + 0.8, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, [gallery, *wins], wall)
            for i, h in enumerate(wins):
                reveal(*h, 0.2, wall)
                window(*h, pick(gl, rnd), frame, depth=0.2, mullions=(2, 1), sill=slab, fw=0.06)
                blind(*h, [0.3, 0.85, 1.0, 0.2][2 * f + i], roll[(f + i) % 2])
                box(h[0] - 0.1, h[1] + 0.1, -0.03, 0.0, h[3], h[3] + 0.24, slab)
            x0, x1, z0, z1 = gallery
            reveal(x0, x1, z0, z1, 0.95, inner)
            doors = [(x0 + 0.25, x0 + 1.25, z0, z0 + 2.2), (x0 + 1.75, x0 + 2.75, z0, z0 + 2.2)]
            wall_with_holes(x0, x1, z0, z1, doors, inner, y=0.95)
            for i, d in enumerate(doors):
                window(*d, pick(gl, rnd), frame, depth=0.1, y=0.95, mullions=(2, 1), transom=0.75, fw=0.06)
                blind(*d, [0.0, 0.6, 0.35, 0.0][2 * f + i], roll[i], y=0.96)
            guard(x0, x1, z0, 0.0, iron, h=0.98, step=0.15)
            pots_on(x0 + 0.2 + f, 4, 0.42, z0, 0.12, pot, leaf)
            box(ox, ox + W, -0.05, 0.0, z - 0.13, z + 0.08, slab)
            for x in (ox - 0.24, ox + W / 2 - 0.24):
                box(x, x + 0.48, -0.09, 0.0, z + 0.09, z + fh - 0.14, wall)
    periodic(b)


def montjuic():
    """Ramblas palaces, Plaça de Catalunya's banks, churches: Montjuïc sandstone, round heads, half columns, balustrades."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (216, 202, 176), tint=0.45, block=(1.0, 0.5), rough=0.85, var=0.12, joint=0.012)
    stone, frame = m_plain('stone', (222, 210, 186), rough=0.8, noise=0.08, tint=0.3), m_plain('frame', (92, 74, 56), rough=0.6, noise=0.0)
    gl = glass(86)

    def b(ox, oz):
        rnd = random.Random(86)
        for f in range(2):
            z = oz + f * fh
            for h in range(2):
                x0, x1 = ox + 1.2 + h * W / 2, ox + 2.8 + h * W / 2
                z0, z1 = z + 0.8, z + 3.65
                wall_with_holes(ox + h * W / 2, ox + (h + 1) * W / 2, z, z + fh, [(x0, x1, z0, z1)], wall)
                reveal(x0, x1, z0, z1, 0.42, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.42, mullions=(2, 3))
                spring = z1 - 0.8
                arch(x0, x1, spring, wall, 0.42)
                ring(x0, x1, spring, stone, w=0.24, out=0.12)
                for a in (x0 - 0.24, x1):
                    box(a, a + 0.24, -0.12, 0.0, z0, spring - 0.12, stone)
                    box(a - 0.04, a + 0.28, -0.17, 0.0, spring - 0.12, spring + 0.02, stone)
                box((x0 + x1) / 2 - 0.13, (x0 + x1) / 2 + 0.13, -0.21, 0.0, z1 - 0.04, z1 + 0.34, stone)
                box(x0 - 0.36, x1 + 0.36, -0.36, 0.0, z0 - 0.15, z0, stone)
                box(x0 - 0.33, x1 + 0.33, -0.33, 0.0, z0 - 0.66, z0 - 0.55, stone)
                for k in range(10):
                    x = x0 - 0.3 + k * (x1 - x0 + 0.5) / 9
                    box(x, x + 0.1, -0.29, -0.1, z0 - 0.55, z0 - 0.15, stone)
        for x in (ox, ox + W / 2):
            for w, out in ((0.36, 0.13), (0.28, 0.25), (0.16, 0.31)):
                box(x - w, x + w, -out, 0.0, oz + 0.4, oz + H - 0.6, stone)
            box(x - 0.46, x + 0.46, -0.37, 0.0, oz + H - 0.6, oz + H - 0.3, stone)
            box(x - 0.44, x + 0.44, -0.35, 0.0, oz + 0.1, oz + 0.4, stone)
        box(ox, ox + W, -0.42, 0.0, oz + H - 0.22, oz + H + 0.06, stone)
        box(ox, ox + W, -0.12, 0.0, oz + fh - 0.1, oz + fh + 0.06, stone)
    periodic(b)


def shops():
    storefronts(87, m_stone('wall', (204, 190, 166), tint=0.0, block=(1.0, 0.44), rough=0.85, var=0.1, joint=0.012), moulding(value=(208, 194, 170), tint=0.0),
                m_plain('timber', (96, 62, 40), rough=0.55, noise=0.12), [(52, 38, 32), (40, 84, 82)], (206, 184, 140))


def terrace():
    """Terrat: thin red floor tiles in panels, whitewashed kerbs between the lots."""
    W, H = Cell.W, Cell.H
    m = m_brick('rasilla', (186, 124, 96), mortar=(0.33, 0.2, 0.145), tint=0.85, brick=(0.28, 0.14), var=0.16)
    kerb = m_plain('kerb', (214, 206, 194), rough=0.9, noise=0.08, tint=0.5)
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)
            box(ox + 0.0, ox + W, oy + 0.0, oy + 0.09, 0.0, 0.05, kerb)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('barcelona_eixample', eixample, 'facade', 8.8, 7.4, 2),
    ('barcelona_gothic', gothic, 'facade', 7.7, 6.2, 2),
    ('barcelona_brick', brick, 'facade', 8.0, 6.0, 2),
    ('barcelona_flats', flats, 'facade', 8.0, 6.0, 2),
    ('barcelona_modernista', modernista, 'facade', 8.4, 7.2, 2),
    ('barcelona_montjuic', montjuic, 'facade', 8.0, 9.0, 2),
    ('barcelona_shops', shops, 'ground', 8.0, 4.4, 1),
    ('barcelona_terrat', terrace, 'roof', 5.6, 5.6, 0),
]
