"""The building set of the Cyclades (world map: src/maps/world/city-regions.js 'aegean').

Eight cells, in the order of the runtime's regional slots. Cubes with rounded, lime-washed walls, blue, green and grey
joinery, flat roofs of the same lime. Schist where nobody whitewashed, captains' houses in ochre on Santorini and Syros.
greece.py has the rest of the country.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_stucco, m_stone, m_siding,
                        m_glass)
import photo
from italy import arch, glass, pick, ring, shutters, surround, window
from france import guard, iron_mat
from spain import awning, canvas, leaves, pots_on, terracotta

# No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).
BLUE, SEA, GREY = (38, 84, 138), (72, 128, 150), (140, 146, 142)


def lime(name='wall', tint=1.0):
    return photo.plaster(name, (240, 239, 234), dirt=0.06, tint=tint)


def paint(name, colour):
    return m_plain(name, colour, rough=0.55, noise=0.04)


def slatted(name, colour):
    return m_siding(name, colour, board=0.085, tint=0.0, rough=0.65, shadow=0.55)


def bloom():
    return m_plain('bloom', (176, 48, 116), rough=0.95, noise=0.4)


def climber(x, z, n, leaf, flower, step=0.4):
    for k in range(n):
        a = x + 0.09 * (k % 3) - 0.12 * (k % 2)
        box(a, a + 0.42 + 0.1 * (k % 4), -0.16 - 0.013 * k, 0.0, z + k * step, z + 0.46 + k * step, flower if k % 3 else leaf)


def cube_house():
    """The plain house of every chora: small deep windows, plank doors, blue shutters, a parapet with a soft edge."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, blue = lime(), paint('blue', BLUE)
    slats = slatted('slat', BLUE)
    leaf, pot, flower = leaves(), terracotta(), bloom()
    gl = glass(101)

    def b(ox, oz):
        rnd = random.Random(101)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 1.0, ox + 1.85, z + 0.95, z + 2.1), (ox + 4.9, ox + 5.85, z + (0.95 if f else 0.08), z + 2.15)]
            if f == 0:
                holes.append((ox + 2.75, ox + 3.2, z + 1.35, z + 1.95))
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.26, wall)
                window(*h, pick(gl, rnd), blue, depth=0.26, mullions=(2 if i < 2 else 1, 1 if i else 2), fw=0.07)
                if i < 2 and (f, i) != (0, 1):
                    shutters(*h, ('half', 'open', 'open')[f + i], slats, blue)
                if i != 1 or f:
                    box(h[0] - 0.08, h[1] + 0.08, -0.09, 0.0, h[2] - 0.08, h[2], wall)
        # The stable door under the upper window, and the wooden balcony of Mykonos.
        box(ox + 4.94, ox + 5.81, 0.05, 0.12, oz + 0.1, oz + 1.15, blue)
        z = oz + fh
        box(ox + 0.55, ox + 2.3, -0.75, 0.0, z + 0.62, z + 0.74, blue)
        for k in range(12):
            box(ox + 0.57 + k * 0.152, ox + 0.61 + k * 0.152, -0.73, -0.69, z + 0.74, z + 1.5, blue)
        box(ox + 0.55, ox + 2.3, -0.76, -0.66, z + 1.5, z + 1.57, blue)
        climber(ox + 6.7, oz + 0.05, 6, leaf, flower)
        pots_on(ox + 6.05, 1, 0.4, oz + 0.02, -0.3, pot, leaf)
        box(ox, ox + W, -0.05, 0.0, oz + H - 0.2, oz + H + 0.02, wall)
    periodic(b)


def cave_house():
    """Oia and Fira: a door between two windows and a light above it, under a vault; a terrace on every floor."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = lime(), m_plain('trim', (244, 243, 238), rough=0.9, noise=0.03, tint=0.1)
    wood = [paint('wood0', SEA), paint('wood1', GREY)]
    gl = glass(102)
    leaf, pot = leaves(), terracotta()

    def b(ox, oz):
        rnd = random.Random(102)
        for f in range(2):
            z = oz + f * fh
            for h in range(2):
                x0 = ox + h * 4 + 0.55
                paint_ = wood[(f + h) % 2]
                holes = [(x0, x0 + 0.65, z + 0.95, z + 1.95), (x0 + 0.95, x0 + 1.85, z + 0.1, z + 2.1), (x0 + 2.15, x0 + 2.8, z + 0.95, z + 1.95)]
                fan = (x0 + 0.95, x0 + 1.85, z + 2.25, z + 2.7)
                wall_with_holes(ox + h * 4, ox + h * 4 + 4, z, z + fh, holes + [fan], wall)
                arch(fan[0], fan[1], z + 2.25, wall, 0.24)
                for i, o in enumerate(holes + [fan]):
                    reveal(*o, 0.24, wall)
                    window(*o, pick(gl, rnd), paint_, depth=0.24, mullions=(2, 1 if i == 3 else 2), fw=0.06)
                box(x0 + 1.0, x0 + 1.8, 0.05, 0.12, z + 0.12, z + 0.95, paint_)
                box(x0 - 0.12, x0 + 2.92, -0.05, 0.0, z + 2.78, z + 2.88, trim)
            # The parapet of the terrace in front.
            a = ox + (0.2 if f else 4.25)
            box(a, a + 3.4, -0.8, -0.62, z, z + 0.62, trim)
            box(a - 0.05, a + 3.45, -0.84, -0.58, z + 0.62, z + 0.72, wall)
            pots_on(a + 0.4, 2, 2.3, z + 0.72, -0.72, pot, leaf)
        box(ox, ox + W, -0.07, 0.0, oz + H - 0.12, oz + H + 0.02, trim)
    periodic(b)


def captain():
    """Captains' and merchants' houses, Ermoupoli and Oia: ochre or rose plaster, white frames, tall shuttered windows."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (232, 225, 212), dirt=0.1), m_plain('stone', (242, 240, 233), rough=0.7, noise=0.05, tint=0.1)
    frame, iron = m_plain('frame', (240, 238, 230), noise=0.0), iron_mat()
    slats, stile = slatted('slat', (62, 98, 108)), paint('stile', (56, 88, 98))
    gl = glass(103)

    def b(ox, oz):
        rnd = random.Random(103)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + x, ox + x + 1.0, z + (0.14 if f and i == 0 else 0.8), z + 2.55) for i, x in enumerate((1.45, 5.3))]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.22, wall)
                window(*h, pick(gl, rnd), frame, depth=0.22, mullions=(2, 1), transom=0.7, fw=0.06)
                shutters(*h, ('open', 'half', 'closed', 'open')[2 * f + i], slats, stile)
                surround(*h, stone, w=0.13, out=0.05, sill=not (f and i == 0))
                box(h[0] - 0.28, h[1] + 0.28, -0.22, 0.0, h[3] + 0.16, h[3] + 0.27, stone)
                if f and i == 0:
                    box(h[0] - 0.7, h[1] + 0.7, -0.75, 0.0, h[2] - 0.13, h[2] - 0.01, stone)
                    guard(h[0] - 0.67, h[1] + 0.67, h[2] - 0.01, -0.71, iron, h=0.95)
        for x in (ox, ox + W / 2):
            for k in range(8):
                w = 0.3 if k % 2 else 0.2
                box(x - w, x + w, -0.05, 0.0, oz + 0.02 + k * H / 8, oz + (k + 1) * H / 8 - 0.03, stone)
        box(ox, ox + W, -0.07, 0.0, oz + fh - 0.1, oz + fh + 0.04, stone)
        box(ox, ox + W, -0.24, 0.0, oz + H - 0.16, oz + H + 0.05, stone)
    periodic(b)


def verandas():
    """Hotels, rooms to let, new houses: white arches in front of shaded verandas, blue rails and doors."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, blue = lime(), paint('blue', BLUE)
    back = lime('back', tint=0.5)
    gl = glass(104)

    def b(ox, oz):
        rnd = random.Random(104)
        for f in range(2):
            z = oz + f * fh
            big = (ox + 0.45, ox + 3.55, z + 0.02, z + 2.6)
            small = [(ox + 4.65, ox + 5.45, z + 0.95, z + 2.05), (ox + 6.4, ox + 7.2, z + 0.95, z + 2.05)]
            wall_with_holes(ox, ox + W, z, z + fh, [big] + small, wall)
            arch(big[0], big[1], big[3] - 1.55, wall, 0.3)
            reveal(*big, 1.5, wall)
            doors = [(ox + 0.8, ox + 2.2, z + 0.1, z + 2.15), (ox + 2.6, ox + 3.2, z + 0.95, z + 2.05)]
            wall_with_holes(big[0], big[1], big[2], big[3], doors, back, y=1.45)
            for d in doors:
                window(*d, pick(gl, rnd), blue, depth=0.12, y=1.45, mullions=(2, 1), fw=0.07)
            box(big[0], big[1], 0.04, 0.09, z + 0.95, z + 1.02, blue)
            for k in range(20):
                x = big[0] + 0.07 + k * 0.155
                box(x, x + 0.028, 0.05, 0.08, z + 0.05, z + 0.95, blue)
            for i, h in enumerate(small):
                reveal(*h, 0.2, wall)
                window(*h, pick(gl, rnd), blue, depth=0.2, mullions=(2, 1), fw=0.06)
                if i == f:
                    for side in (h[0] - 0.42, h[1] + 0.02):
                        box(side, side + 0.4, -0.05, 0.0, h[2], h[3], blue)
            box(ox, ox + W, -0.06, 0.0, z - 0.09, z + 0.03, wall)
    periodic(b)


def schist():
    """Tinos, Kea, Folegandros and the farmhouses: rubble of dark schist, white joints, white frames."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (168, 156, 138), tint=0.7, block=(0.46, 0.17), rough=0.95, var=0.24, joint=0.014)
    white, wood = m_plain('white', (238, 236, 229), rough=0.9, noise=0.06, tint=0.05), paint('wood', (66, 108, 128))
    slats = slatted('slat', (66, 108, 128))
    gl = glass(105)

    def b(ox, oz):
        rnd = random.Random(105)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 1.3, ox + 2.2, z + 0.95, z + 2.1), (ox + 5.2, ox + 6.15, z + (0.95 if f else 0.08), z + 2.15)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.3, white)
                window(*h, pick(gl, rnd), wood, depth=0.3, mullions=(2, 2), fw=0.065)
                surround(*h, white, w=0.15, out=0.03, sill=h[2] > z + 0.5)
                if (f + i) % 2:
                    shutters(*h, 'half', slats, wood)
            # Tinos: a light of marble tracery above the door.
            if f == 0:
                c = ox + 5.675
                prism([(c - 0.45, z + 2.38), (c + 0.45, z + 2.38), (c + 0.28, z + 2.72), (c, z + 2.84), (c - 0.28, z + 2.72)], -0.045, 0.0, white)
                box(c - 0.12, c + 0.12, -0.055, 0.0, z + 2.44, z + 2.68, wood)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.12, oz + H + 0.03, white)
        box(ox, ox + W, -0.06, 0.0, oz + fh - 0.04, oz + fh + 0.05, white)
    periodic(b)


def church():
    """Churches, town halls and schools: high lime-washed walls, buttresses, arched windows with blue glazing bars."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim, blue = lime(), m_plain('trim', (246, 245, 241), rough=0.85, noise=0.03, tint=0.1), paint('blue', BLUE)
    gl = glass(106)

    def b(ox, oz):
        rnd = random.Random(106)
        for f in range(2):
            z = oz + f * fh
            for h in range(2):
                x0, x1, z0, z1 = ox + 1.4 + h * 4, ox + 2.6 + h * 4, z + 0.9, z + 3.3
                wall_with_holes(ox + h * 4, ox + h * 4 + 4, z, z + fh, [(x0, x1, z0, z1)], wall)
                arch(x0, x1, z1 - 0.6, wall, 0.4)
                reveal(x0, x1, z0, z1, 0.4, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), blue, depth=0.4, mullions=(2, 3), fw=0.08)
                ring(x0, x1, z1 - 0.6, trim, w=0.17, out=0.08)
                box(x0 - 0.2, x1 + 0.2, -0.13, 0.0, z0 - 0.13, z0, trim)
        for x in (ox, ox + W / 2):
            box(x - 0.42, x + 0.42, -0.34, 0.0, oz + 0.02, oz + H * 0.55, wall)
            box(x - 0.34, x + 0.34, -0.2, 0.0, oz + H * 0.55, oz + H - 0.5, wall)
        box(ox, ox + W, -0.26, 0.0, oz + H - 0.42, oz + H - 0.27, trim)
        box(ox, ox + W, -0.15, 0.0, oz + H - 0.27, oz + H + 0.03, trim)
        box(ox, ox + W, -0.08, 0.0, oz + fh - 0.1, oz + fh + 0.06, trim)
    periodic(b)


def market_street():
    """Matogianni, Oia's main lane: white arches, painted doors, a boutique, a taverna under reed and canvas."""
    W, H = Cell.W, Cell.H
    wall, blue, red = lime(tint=0.0), paint('blue', BLUE), paint('red', (148, 48, 42))
    paving = m_stone('paving', (178, 174, 164), tint=0.0, block=(0.6, 0.3), rough=0.9, var=0.1, joint=0.03)
    cloth, leaf, flower, pot = canvas([(226, 216, 190)]), leaves(), bloom(), terracotta()
    sign = m_plain('sign', (232, 226, 208), rough=0.6, noise=0.02)
    lit = [m_glass(f'shop{i}', 1070 + i, style='plain', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate([(0.24, 0.19, 0.12), (0.14, 0.17, 0.18)])]

    def b(ox, oz):
        spring = oz + 1.95
        holes = [(ox + 0.5, ox + 1.9, oz + 0.1, spring + 0.7), (ox + 2.3, ox + 3.5, oz + 0.75, oz + 2.4), (ox + 4.5, ox + 5.5, oz + 0.1, oz + 2.4), (ox + 5.9, ox + 7.5, oz + 0.1, oz + 2.4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        arch(ox + 0.5, ox + 1.9, spring, wall, 0.3)
        for i, h in enumerate(holes):
            reveal(*h, 0.3, wall)
            window(*h, lit[i % 2], red if i == 2 else blue, depth=0.3, mullions=(2, 1) if i != 3 else (3, 1), transom=0.8, fw=0.08)
        box(ox + 4.55, ox + 5.45, 0.06, 0.14, oz + 0.12, oz + 1.0, red)
        box(ox + 2.3, ox + 3.5, -0.05, 0.0, oz + 2.62, oz + 2.98, sign)
        for j in range(6):
            box(ox + 2.45 + j * 0.16, ox + 2.54 + j * 0.16, -0.065, -0.045, oz + 2.71, oz + 2.89, blue)
        awning(ox + 5.75, ox + 7.65, oz + 3.0, 1.0, 0.45, cloth[0], y=-0.02)
        box(ox, ox + W, -0.34, 0.0, oz, oz + 0.09, paving)
        climber(ox + 3.62, oz + 0.12, 8, leaf, flower)
        pots_on(ox + 2.45, 3, 0.38, oz + 0.09, -0.26, pot, leaf)
        box(ox, ox + W, -0.05, 0.0, oz + H - 0.16, oz + H + 0.02, wall)
    periodic(b)


def lime_roof():
    """A flat roof of packed earth and lime: white, streaked, with the low curbs which lead rain to the cistern."""
    W, H = Cell.W, Cell.H
    lay = m_stucco('lay', (232, 230, 222), tint=0.6, rough=0.95, grain=0.1, dirt=0.26, bump=0.15)
    curb = m_plain('curb', (244, 243, 238), rough=0.9, noise=0.05, tint=0.3)
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), lay)
            box(ox, ox + W, oy - 0.09, oy + 0.09, 0, 0.05, curb)
            box(ox - 0.09, ox + 0.09, oy + 0.09, oy + H - 0.09, 0, 0.045, curb)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('aegean_cubes', cube_house, 'facade', 7.6, 5.6, 2),
    ('aegean_vaults', cave_house, 'facade', 8.0, 6.0, 2),
    ('aegean_captain', captain, 'facade', 7.7, 6.2, 2),
    ('aegean_verandas', verandas, 'facade', 8.0, 5.8, 2),
    ('aegean_schist', schist, 'facade', 7.7, 5.6, 2),
    ('aegean_church', church, 'facade', 8.0, 9.0, 2),
    ('aegean_market', market_street, 'ground', 8.0, 4.0, 1),
    ('aegean_lime', lime_roof, 'roof', 5.6, 5.6, 0),
]
