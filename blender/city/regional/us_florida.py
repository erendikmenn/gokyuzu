"""Florida (world map: src/maps/world/city-regions.js 'us_florida'): Miami, Miami Beach, Tampa, Orlando.

Tropical Art Deco with shades like eyebrows and stripes in threes, Mediterranean Revival arches, the open galleries of
the 1950s, white balconies by the sea, low block houses with louvred shutters. The pastels come from the tint.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_stone, m_siding,
                        m_corrugated, m_stucco)
from america import awning, barrel_roof, black_iron, letters, lit_glass, paint_mat, rail
from italy import arch, glass, pick, ring, window
from france import guard
import photo


def deco():
    """Ocean Drive, 1930-42: smooth stucco, ribbon casements under long shades, three stripes, a fluted pylon."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (253, 252, 248), dirt=0.05)
    white, frame = paint_mat('white', (242, 241, 236)), m_plain('frame', (196, 202, 204), rough=0.4, metal=0.2, noise=0.0)
    accent = [m_plain('aqua', (112, 190, 184), noise=0.04), m_plain('coral', (232, 146, 124), noise=0.04)]
    gl = glass(81)

    def b(ox, oz):
        rnd = random.Random(81)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.5, ox + 2.0, z + 0.95, z + 2.25), (ox + 2.35, ox + 3.85, z + 0.95, z + 2.25), (ox + 6.2, ox + 8.0, z + 0.95, z + 2.25)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, wall)
            for x0, x1, z0, z1 in wins:
                reveal(x0, x1, z0, z1, 0.14, white)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.14, mullions=(3, 3), fw=0.045)
                box(x0 - 0.05, x1 + 0.05, -0.08, 0.0, z0 - 0.09, z0, white)
            for a, c in ((ox + 0.3, ox + 4.05), (ox + 5.98, ox + W - 0.2)):
                box(a, c, -0.62, 0.0, z + 2.36, z + 2.5, white)
                box(a + 0.03, c - 0.03, -0.6, 0.0, z + 2.5, z + 2.53, accent[0])
                for k in range(3):
                    box(a, c, -0.045, 0.0, z + 0.2 + k * 0.17, z + 0.27 + k * 0.17, accent[k % 2])
        for k in range(5):
            x = ox + 4.42 + k * 0.24
            box(x, x + 0.13, -0.24, 0.0, oz, oz + H, white)
        box(ox + 4.34, ox + 5.6, -0.1, 0.0, oz, oz + H, accent[1])
        for f in range(2):
            z = oz + f * fh + 2.86
            box(ox + 4.28, ox + 5.66, -0.3, 0.0, z, z + 0.1, white)
    periodic(b)


def mediterranean():
    """The boom of the 1920s, Coral Gables and Española Way: rough cream stucco, arched doors, iron and dark wood."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (236, 230, 218), dirt=0.2)
    stone, frame = m_plain('stone', (222, 208, 180), rough=0.85, noise=0.12, tint=0.2), m_plain('frame', (72, 50, 36), rough=0.6, noise=0.05)
    slats, iron = m_siding('slats', (60, 92, 84), board=0.085, tint=0.0, rough=0.65, shadow=0.5), black_iron()
    pot, leaf = m_plain('pot', (170, 92, 60), rough=0.9), m_plain('leaf', (74, 104, 48), rough=0.95, noise=0.4)
    gl = glass(82)

    def b(ox, oz):
        rnd = random.Random(82)
        for f in range(2):
            z = oz + f * fh
            door = (ox + 1.0, ox + 2.3, z + 0.14, z + 2.72)
            wins = [(ox + 4.6, ox + 5.45, z + 0.95, z + 2.3), (ox + 6.35, ox + 7.2, z + 0.95, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, [door, *wins], wall)
            x0, x1, z0, z1 = door
            reveal(x0, x1, z0, z1, 0.3, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.3, mullions=(2, 3), fw=0.07)
            arch(x0, x1, z1 - 0.65, wall, 0.3)
            ring(x0, x1, z1 - 0.65, stone, w=0.17, out=0.09)
            for a in (x0 - 0.17, x1):
                box(a, a + 0.17, -0.09, 0.0, z0, z1 - 0.65, stone)
            box(x0 - 0.4, x1 + 0.4, -0.75, 0.0, z0 - 0.14, z0, stone)
            for a in (x0 - 0.2, x1 + 0.02):
                box(a, a + 0.18, -0.5, 0.0, z0 - 0.36, z0 - 0.14, frame)
            guard(x0 - 0.38, x1 + 0.38, z0, -0.73, iron, h=0.98, step=0.15)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.22, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.22, mullions=(2, 3), fw=0.05)
                box(x0 - 0.1, x1 + 0.1, -0.1, 0.0, z0 - 0.1, z0, stone)
                if f == 0:
                    for a in (x0 - 0.46, x1 + 0.04):
                        box(a, a + 0.42, -0.06, 0.0, z0 - 0.02, z1 + 0.02, slats)
                elif i == 0:
                    box(x0 - 0.04, x1 + 0.04, -0.32, -0.1, z0 - 0.12, z0 + 0.1, pot)
                    box(x0 - 0.08, x1 + 0.08, -0.36, -0.06, z0 + 0.1, z0 + 0.34, leaf)
        # Rafter tails and a band of glazed tiles between the storeys.
        for k in range(16):
            box(ox + 0.12 + k * 0.5, ox + 0.26 + k * 0.5, -0.26, 0.0, oz + H - 0.2, oz + H - 0.06, frame)
    periodic(b)


def gallery():
    """MiMo motels and walk-ups, 1948-65: open galleries with thin rails, a screen of breeze blocks, louvred glass."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (238, 236, 228), dirt=0.1)
    white, shade = paint_mat('white', (240, 239, 233)), m_plain('shade', (196, 194, 186), noise=0.06, tint=0.5)
    frame, rails = m_plain('frame', (200, 204, 204), rough=0.4, metal=0.3, noise=0.0), m_plain('rail', (236, 238, 236), rough=0.5, noise=0.0)
    door = [m_plain('door0', (68, 150, 156), rough=0.5), m_plain('door1', (226, 132, 84), rough=0.5)]
    gl = glass(83)

    def b(ox, oz):
        rnd = random.Random(83)
        for f in range(2):
            z = oz + f * fh
            deck = (ox + 0.12, ox + 6.2, z + 0.12, z + fh - 0.2)
            wall_with_holes(ox, ox + W, z, z + fh, [deck, (ox + 6.65, ox + 7.75, z + 0.5, z + 2.4)], wall)
            x0, x1, z0, z1 = deck
            reveal(x0, x1, z0, z1, 1.3, shade)
            inner = [(x0 + 0.3, x0 + 1.15, z0, z0 + 2.1), (x0 + 1.5, x0 + 2.75, z0 + 0.7, z0 + 2.1), (x0 + 4.15, x0 + 5.0, z0, z0 + 2.1), (x0 + 5.2, x0 + 5.95, z0 + 0.7, z0 + 2.1)]
            wall_with_holes(x0, x1, z0, z1, inner, wall, y=1.3)
            for i, (a, c, lo, hi) in enumerate(inner):
                if i % 2 == 0:
                    quad((a, 1.34, lo), (c, 1.34, lo), (c, 1.34, hi), (a, 1.34, hi), door[(f + i // 2) % 2])
                else:
                    window(a, c, lo, hi, pick(gl, rnd), frame, depth=0.06, y=1.3, mullions=(1, 7), fw=0.035)
            rail(x0, x1, z0, 0.03, rails, h=1.0, step=0.2)
            box(x0, x1, -0.12, 0.1, z - 0.1, z0, white)
            box(x0 + 2.98, x0 + 3.08, 0.08, 0.18, z0, z1, white)
            # Breeze blocks.
            a, c, lo, hi = ox + 6.65, ox + 7.75, z + 0.5, z + 2.4
            quad((a, 0.4, lo), (c, 0.4, lo), (c, 0.4, hi), (a, 0.4, hi), shade)
            for i in range(5):
                box(a + i * 0.264, a + 0.045 + i * 0.264, 0.0, 0.16, lo, hi, white)
            for j in range(8):
                box(a, c, 0.01, 0.15, lo + j * 0.265, lo + 0.045 + j * 0.265, white)
            for i in range(4):
                for j in range(7):
                    p, q = a + 0.155 + i * 0.264, lo + 0.155 + j * 0.265
                    prism([(p - 0.07, q), (p, q - 0.07), (p + 0.07, q), (p, q + 0.07)], 0.03, 0.12, white)
        box(ox + 6.4, ox + 6.52, -0.3, 0.0, oz, oz + H, white)
    periodic(b)


def condominium():
    """The wall of flats along the ocean: white slabs, sheets of sliding glass, glazed parapets, party walls."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = m_stucco('wall', (240, 239, 234), tint=0.9, dirt=0.06), m_plain('slab', (243, 242, 238), rough=0.8, tint=0.6, noise=0.05)
    frame, screen = m_plain('frame', (214, 218, 220), rough=0.4, metal=0.3, noise=0.0), m_plain('screen', (150, 184, 190), rough=0.15, noise=0.04)
    chair = m_plain('chair', (70, 110, 130), noise=0.0)
    gl = glass(84, tint_color=(0.05, 0.085, 0.1))

    def b(ox, oz):
        rnd = random.Random(84)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.45, ox + 3.65, z + 0.12, z + 2.55), (ox + 4.4, ox + 6.1, z + 0.12, z + 2.55), (ox + 6.6, ox + 7.7, z + 0.8, z + 2.55)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, wall)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.12, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.12, mullions=((4, 2, 1)[i], 1), fw=0.05)
            a, c = ox + 0.02, ox + 6.38
            box(ox, ox + W, -0.12, 0.0, z - 0.12, z + 0.1, slab)
            box(a, c, -1.55, 0.0, z - 0.14, z + 0.08, slab)
            for k in range(5):
                x = a + 0.05 + k * 1.262
                box(x, x + 1.2, -1.5, -1.47, z + 0.14, z + 0.98, screen)
            box(a, c, -1.53, -1.44, z + 0.98, z + 1.04, frame)
            box(ox + 3.94, ox + 4.08, -1.4, 0.0, z + 0.08, z + fh - 0.14, slab)
            if f:
                box(ox + 1.0, ox + 1.5, -1.0, -0.5, z + 0.08, z + 0.5, chair)
    periodic(b)


def block_house():
    """The Florida house: rendered concrete block, awning windows in white frames, Bahama and louvred shutters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (238, 236, 228), dirt=0.14)
    white, frame = paint_mat('white', (242, 241, 236)), m_plain('frame', (236, 238, 236), noise=0.0)
    slats, door = m_siding('slats', (232, 234, 228), board=0.09, tint=0.0, rough=0.65, shadow=0.5), m_plain('door', (52, 106, 112), rough=0.5)
    gl = glass(85)

    def b(ox, oz):
        rnd = random.Random(85)
        for f in range(2):
            z = oz + f * fh
            wins = [(ox + 0.75, ox + 2.05, z + 0.85, z + 2.15), (ox + 2.75, ox + 3.6, z + 0.05, z + 2.15), (ox + 4.75, ox + 6.75, z + 0.85, z + 2.15), (ox + 7.25, ox + 7.95, z + 0.85, z + 2.15)]
            wall_with_holes(ox, ox + W, z, z + fh, wins, wall)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.12, white)
                if i == 1 and f == 0:
                    quad((x0, 0.12, z0), (x1, 0.12, z0), (x1, 0.12, z1), (x0, 0.12, z1), door)
                    box(x0 + 0.14, x1 - 0.14, 0.08, 0.115, z0 + 1.1, z1 - 0.2, gl[3])
                    continue
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.12, mullions=((2, 1, 3, 1)[i], 4 if i != 1 else 5), fw=0.045)
                box(x0 - 0.08, x1 + 0.08, -0.09, 0.0, z0 - 0.1, z0, white)
                if i == 0:
                    for a in (x0 - 0.5, x1 + 0.05):
                        box(a, a + 0.45, -0.055, 0.0, z0, z1, slats)
                if i == 3:      # a Bahama shutter, propped open
                    quad((x0 - 0.05, -0.62, z0 + 0.25), (x1 + 0.05, -0.62, z0 + 0.25), (x1 + 0.05, -0.04, z1 + 0.05), (x0 - 0.05, -0.04, z1 + 0.05), slats)
            box(ox, ox + W, -0.05, 0.0, z + 0.02 - 0.12, z + 0.04, white)
            box(ox + 2.5, ox + 3.85, -0.8, 0.0, z + 2.3, z + 2.42, white)
    periodic(b)


def keystone():
    """Post offices, schools, banks: pitted coral stone, tall bronze windows between flat piers, a carved frieze."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (230, 220, 200), tint=0.6, block=(1.0, 0.75), rough=0.9, var=0.13, joint=0.008)
    stone, bronze = m_plain('stone', (236, 228, 210), rough=0.85, noise=0.1, tint=0.4), m_plain('bronze', (70, 92, 88), rough=0.5, metal=0.3, noise=0.08)
    gl = glass(86)

    def b(ox, oz):
        rnd = random.Random(86)
        holes = [(ox + x, ox + x + 1.25, oz + 0.7, oz + H - 1.35) for x in (0.65, 2.2, 4.65, 6.2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for x0, x1, z0, z1 in holes:
            reveal(x0, x1, z0, z1, 0.42, stone)
            mid = oz + fh - 0.1
            window(x0, x1, z0, mid - 0.35, pick(gl, rnd), bronze, depth=0.42, mullions=(2, 3), fw=0.06)
            window(x0, x1, mid + 0.35, z1, pick(gl, rnd), bronze, depth=0.42, mullions=(2, 3), fw=0.06)
            box(x0, x1, 0.2, 0.38, mid - 0.35, mid + 0.35, bronze)
            for k in range(3):
                box(x0 + 0.15 + k * 0.35, x0 + 0.38 + k * 0.35, 0.16, 0.2, mid - 0.24, mid + 0.24, bronze)
        for x in (ox, ox + W / 2):
            for k, w in enumerate((0.42, 0.3, 0.18)):
                box(x - w, x + w, -0.08 - k * 0.07, 0.0, oz + 0.35, oz + H - 0.85 + k * 0.16, stone)
        z = oz + H - 0.95
        for k in range(16):
            x = ox + 0.06 + k * 0.5
            prism([(x, z), (x + 0.38, z), (x + 0.19, z + 0.34)], -0.07, 0.0, stone)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.3, oz + H - 0.06, stone)
        box(ox, ox + W, -0.1, 0.0, oz + 0.05, oz + 0.28, stone)
    periodic(b)


def shops():
    """Collins and Lincoln Road: wide glass under a thin canopy, neon script, canvas in aqua, a terrazzo step."""
    W, H = Cell.W, Cell.H
    wall = photo.plaster('wall', (238, 232, 222), dirt=0.08, tint=0.0)
    white, chrome = m_plain('white', (242, 241, 236), noise=0.03), m_plain('chrome', (198, 204, 206), rough=0.3, metal=0.5, noise=0.0)
    aqua, coral = m_plain('aqua', (92, 184, 180), noise=0.04), m_plain('coral', (232, 122, 104), noise=0.04)
    cloth = m_corrugated('awning', (96, 186, 184), period=0.4, tint=0.0, rough=0.95, metal=0.0)
    step = m_plain('step', (178, 126, 112), rough=0.4, noise=0.3)
    lit = lit_glass(87, [(0.26, 0.23, 0.17), (0.16, 0.2, 0.2), (0.28, 0.2, 0.15)])

    def b(ox, oz):
        top = oz + 3.0
        bays = [(ox + 0.35, ox + 3.7, 0), (ox + 4.35, ox + 5.9, 1), (ox + 6.25, ox + 7.7, 2)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, top) for a, c, _ in bays], wall)
        for a, c, i in bays:
            reveal(a, c, oz + 0.02, top, 0.3, white)
            window(a, c, oz + 0.35, top, lit[i], chrome, depth=0.3, mullions=((3, 2, 1)[i], 1), transom=0.82, fw=0.05)
            box(a, c, 0.12, 0.29, oz + 0.02, oz + 0.35, (step, aqua, coral)[i])
        awning(ox + 0.25, ox + 3.8, oz + 3.1, oz + 2.55, 1.2, cloth)
        box(ox + 4.2, ox + 7.85, -1.0, 0.0, oz + 3.06, oz + 3.22, white)
        box(ox + 4.18, ox + 7.87, -1.03, -1.0, oz + 3.1, oz + 3.18, coral)
        letters(ox + 4.5, ox + 7.5, oz + 3.4, oz + 3.85, -0.04, coral, step=0.3, gap=6)
        letters(ox + 0.7, ox + 3.4, oz + 3.4, oz + 3.8, -0.04, aqua, step=0.27, gap=5)
        for k in range(3):
            box(ox, ox + W, -0.05 - 0.02 * k, 0.0, oz + H - 0.42 + k * 0.13, oz + H - 0.35 + k * 0.13, (aqua, white, coral)[k])
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('us_florida_deco', deco, 'facade', 8.4, 6.2, 2),
    ('us_florida_mediterranean', mediterranean, 'facade', 8.0, 6.4, 2),
    ('us_florida_gallery', gallery, 'facade', 8.0, 5.8, 2),
    ('us_florida_condominium', condominium, 'facade', 8.0, 6.2, 2),
    ('us_florida_block', block_house, 'facade', 8.4, 5.6, 2),
    ('us_florida_keystone', keystone, 'facade', 8.0, 9.0, 2),
    ('us_florida_shops', shops, 'ground', 8.0, 4.5, 1),
    ('us_florida_barrel', barrel_roof, 'roof', 5.0, 5.0, 0),
]
