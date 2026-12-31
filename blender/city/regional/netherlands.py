"""The Dutch building set (world map: src/maps/world/city-regions.js 'netherlands').

Eight cells, in the order of the runtime's regional slots: the brick canal house with its tall sashes, the painted
house, the brick of the Amsterdam School, the gallery flat, the terraced house of the suburbs, brick with stone courses
for public buildings, a street floor with timber shop fronts, and pantiles.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_concrete, m_corrugated)
import photo
from italy import arch, glass, pick, ring, window
from central import blinds, clay, course, drop, holes_of, rails, sheet, shop_glass


def sash(hole, pane, frame, depth=0.09, rows=3):
    """A Dutch sash window: a broad white case nearly flush with the brick, a fixed upper light."""
    x0, x1, z0, z1 = hole
    box(x0, x0 + 0.1, 0.012, depth, z0, z1, frame)
    box(x1 - 0.1, x1, 0.012, depth, z0, z1, frame)
    box(x0 + 0.1, x1 - 0.1, 0.014, depth, z1 - 0.1, z1, frame)
    box(x0 + 0.1, x1 - 0.1, 0.014, depth, z0, z0 + 0.09, frame)
    window(x0 + 0.1, x1 - 0.1, z0 + 0.09, z1 - 0.1, pane, frame, depth=depth, fw=0.045, mullions=(2, rows))


def canal():
    """17th and 18th century: dark brick, two tall sashes to a house front, sandstone lintels, wall anchors."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (178, 118, 94), mortar=(0.5, 0.47, 0.42), tint=0.75, brick=(0.2, 0.062), var=0.26)
    frame = m_plain('frame', (244, 243, 236), noise=0.0)
    stone, iron = m_plain('stone', (226, 218, 200), rough=0.8, tint=0.1, noise=0.08), m_plain('iron', (38, 38, 40), rough=0.6, metal=0.4, noise=0.0)
    gl = glass(71)

    def b(ox, oz):
        rnd = random.Random(71)
        holes = holes_of(ox, oz, fh, [(0.6, 1.35), (2.65, 1.35), (5.2, 1.35), (7.25, 1.35)], 0.72, 3.02)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            reveal(*h, 0.09, frame)
            sash(h, pick(gl, rnd), frame, rows=4)
            c = (x0 + x1) / 2
            if i % 4 < 2:                # a flat arch of rubbed brick with a stone key
                prism([(x0 - 0.02, z1), (x1 + 0.02, z1), (x1 + 0.16, z1 + 0.28), (x0 - 0.16, z1 + 0.28)], -0.02, 0.0, stone)
                box(c - 0.1, c + 0.1, -0.06, 0.0, z1 - 0.02, z1 + 0.33, stone)
            else:
                box(x0 - 0.14, x1 + 0.14, -0.045, 0.0, z1, z1 + 0.2, stone)
            box(x0 - 0.07, x1 + 0.07, -0.12, 0.0, z0 - 0.11, z0, stone)
        for f in range(2):
            z = oz + f * fh
            for x in (0.28, 2.3, 4.32, 4.88, 6.92, 8.92):       # anchors of the floor beams
                box(ox + x - 0.025, ox + x + 0.025, -0.05, 0.0, z + 0.02, z + 0.46, iron)
            box(ox + W / 2, ox + W, -0.05, 0.0, z + 0.24, z + 0.34, stone)
        # The joint of two houses.
        box(ox + W / 2 - 0.05, ox + W / 2 + 0.05, -0.1, 0.0, oz, oz + H, iron)
    periodic(b)


def painted():
    """The painted and plastered front: smooth walls, a moulded surround, a cornice at each storey, blue-green shutters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (238, 235, 226), dirt=0.1)
    trim, frame = m_plain('trim', (244, 243, 238), rough=0.8, tint=0.2), m_plain('frame', (244, 244, 240), noise=0.0)
    leafs = m_plain('shutter', (46, 78, 66), rough=0.5, noise=0.03)
    gl = glass(72)

    def b(ox, oz):
        rnd = random.Random(72)
        holes = holes_of(ox, oz, fh, [(0.75, 1.1), (2.5, 1.1), (4.95, 1.1), (6.7, 1.1)], 0.72, 2.75)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            reveal(*h, 0.11, trim)
            sash(h, pick(gl, rnd), frame, depth=0.11, rows=2 if i % 4 < 2 else 3)
            box(x0 - 0.1, x1 + 0.1, -0.11, 0.0, z0 - 0.1, z0, trim)
            if i % 4 < 2:
                for a in (x0 - 0.13, x1):
                    box(a, a + 0.13, -0.05, 0.0, z0, z1, trim)
                box(x0 - 0.2, x1 + 0.2, -0.14, 0.0, z1, z1 + 0.16, trim)
            elif i % 4 == 2 and i > 4 or i == 3:
                for a in (x0 - 0.36, x1 + 0.03):
                    box(a, a + 0.33, -0.06, 0.0, z0, z1, leafs)
                    for z in (z0 + 0.12, (z0 + z1) / 2 + 0.06):
                        box(a + 0.06, a + 0.27, -0.075, 0.0, z, z + 0.78, leafs)
        for f in range(2):
            course(ox, oz + f * fh - 0.05, 0.12, 0.1, trim)
    periodic(b)


def school():
    """Amsterdam School and the brick estates of 1910-1940: wide ladder windows, laid-on brick waves, tile hoods."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (196, 124, 88), mortar=(0.42, 0.38, 0.34), tint=0.6, brick=(0.22, 0.066), var=0.2)
    dark = m_brick('dark', (136, 84, 68), mortar=(0.36, 0.33, 0.3), tint=0.4, brick=(0.066, 0.22), var=0.25)
    frame, slab = m_plain('frame', (244, 243, 236), noise=0.0), m_plain('slab', (222, 214, 196), rough=0.85, tint=0.1, noise=0.08)
    iron, roll = m_plain('iron', (60, 84, 72), rough=0.5, noise=0.0), blinds('cloth', (206, 132, 62))
    gl = glass(73)

    def b(ox, oz):
        rnd = random.Random(73)
        holes = []
        for f in range(2):
            z = oz + f * fh
            holes += [(ox + 0.45, ox + 3.15, z + 0.85, z + 2.45), (ox + 4.6, ox + 5.5, z + 0.18, z + 2.45), (ox + 6.0, ox + 7.45, z + 0.85, z + 2.45)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            k = i % 3
            reveal(*h, 0.1, dark)
            window(*h, pick(gl, rnd), frame, depth=0.1, mullions=([4, 1, 2][k], 3 if k == 1 else 1), transom=None if k == 1 else 0.72, fw=0.085)
            if k != 1:
                for t in (0.79, 0.86, 0.93):              # small panes in the upper light
                    box(x0 + 0.085, x1 - 0.085, 0.055, 0.09, z0 + t * (z1 - z0) - 0.014, z0 + t * (z1 - z0) + 0.014, frame)
                box(x0 - 0.04, x1 + 0.04, -0.1, 0.0, z0 - 0.09, z0, slab)
            if i == 3:
                quad((x0, -0.02, z1), (x1, -0.02, z1), (x1, -0.55, z1 - 0.5), (x0, -0.55, z1 - 0.5), roll)
            box(x0 - 0.1, x1 + 0.1, -0.05, 0.0, z1, z1 + 0.22, dark)
            if k == 1:
                box(x0 - 0.35, x1 + 0.35, -0.85, 0.0, z0 - 0.16, z0 - 0.02, slab)
                rails(x0 - 0.33, x1 + 0.33, z0 - 0.02, -0.82, iron, h=0.95)
        for f in range(2):
            z = oz + f * fh
            for k in range(3):
                course(ox, z + 0.28 + k * 0.13, 0.066, 0.03 + 0.01 * k, dark)
        for k in range(4):                               # an upright rib between the houses
            x = ox + 3.62 + k * 0.17
            box(x, x + 0.09, -0.07 - 0.02 * (k % 2), 0.0, oz, oz + H, dark)
    periodic(b)


def gallery():
    """Post-war flats: white frames from wall to wall, coloured panels below the glass, thin concrete floors, a balcony."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (214, 188, 152), mortar=(0.55, 0.52, 0.46), tint=0.6, brick=(0.21, 0.066), var=0.14)
    slab, frame = m_concrete('slab', (222, 220, 212), tint=0.1, joints=None), m_plain('frame', (242, 242, 238), noise=0.0)
    panel, screen = m_plain('panel', (232, 230, 222), rough=0.5, tint=1.0, noise=0.03), m_plain('screen', (150, 168, 176), rough=0.3, noise=0.04)
    iron, roll = m_plain('iron', (120, 126, 130), rough=0.5, metal=0.5, noise=0.0), blinds()
    gl = glass(74)

    def b(ox, oz):
        rnd = random.Random(74)
        for f in range(2):
            z = oz + f * fh
            left, right = (ox + 0.3, ox + 3.95, z + 0.16, z + fh - 0.14), (ox + 4.55, ox + 7.85, z + 0.16, z + fh - 0.14)
            wall_with_holes(ox, ox + W, z, z + fh, [left, right], brick)
            for i, (x0, x1, z0, z1) in enumerate((left, right)):
                reveal(x0, x1, z0, z1, 0.16 if i else 0.9, slab)
                y = 0.16 if i else 0.9
                n, foot = (3, 0.72) if i else (4, 0.5)
                for k in range(n):
                    a, c = x0 + k * (x1 - x0) / n, x0 + (k + 1) * (x1 - x0) / n
                    door = i == 0 and k == 0
                    low = z0 + (0.06 if door else foot)
                    if not door:
                        quad((a, y - 0.03, z0), (c, y - 0.03, z0), (c, y - 0.03, low), (a, y - 0.03, low), panel)
                    window(a + 0.01, c - 0.01, low, z1, pick(gl, rnd), frame, depth=0.0, y=y, fw=0.06, transom=0.8 if k % 2 else None)
                    if (k + 2 * f + i) % 4 == 2:
                        drop((a + 0.06, c - 0.06, low, z1), 0.45, roll, y=y - 0.12)
            x0, x1, z0, _ = left
            box(ox + 0.12, ox + 4.1, -0.75, 0.0, z - 0.09, z + 0.12, slab)
            rails(ox + 0.14, ox + 4.08, z + 0.12, -0.72, iron, h=1.0, step=0.42)
            quad((ox + 0.2, -0.66, z + 0.24), (ox + 4.02, -0.66, z + 0.24), (ox + 4.02, -0.66, z + 0.98), (ox + 0.2, -0.66, z + 0.98), screen)
            box(ox + 4.1, ox + W + 0.12, -0.05, 0.0, z - 0.07, z + 0.09, slab)
    periodic(b)


def terrace():
    """The rijtjeshuis: one broad window and one narrow one to a house, a coloured board front between them."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (194, 142, 112), mortar=(0.56, 0.53, 0.48), tint=0.85, brick=(0.21, 0.066), var=0.2)
    frame, board = m_plain('frame', (244, 244, 240), noise=0.0), m_corrugated('board', (226, 226, 220), period=0.14, tint=0.4, rough=0.6, metal=0.0, axis='v')
    sill, pipe = m_plain('sill', (92, 78, 72), rough=0.6), m_plain('pipe', (150, 150, 148), rough=0.5, noise=0.05)
    roll = blinds()
    gl = glass(75)

    def b(ox, oz):
        rnd = random.Random(75)
        holes = []
        for f in range(2):
            z = oz + f * fh
            for k in range(2):
                a = ox + k * W / 2
                holes += [(a + 0.35, a + 2.35, z + 0.75, z + 2.4), (a + 2.95, a + 3.75, z + 1.05, z + 2.4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            reveal(*h, 0.09, frame)
            window(*h, pick(gl, rnd), frame, depth=0.09, mullions=(1 if i % 2 else 2, 1), transom=None if i % 2 else 0.76, fw=0.085)
            box(x0 - 0.05, x1 + 0.05, -0.08, 0.0, z0 - 0.08, z0, sill)
            if i % 4 == 2:
                box(x0, x1, -0.03, 0.0, z0 - 0.62, z0 - 0.08, board)
                box(x0 - 0.04, x1 + 0.04, -0.045, 0.0, z1, z1 + 0.13, frame)
            drop(h, [0, 0, 0, 0.6, 0.25, 0, 0, 0][i], roll, y=0.012)
        box(ox + W / 2 - 0.05, ox + W / 2 + 0.05, -0.12, -0.02, oz, oz + H, pipe)
        for f in range(2):
            course(ox, oz + f * fh + 0.02, 0.1, 0.03, sill)
    periodic(b)


def civic():
    """Stations, museums, churches, exchanges: red brick crossed by courses of pale stone, paired windows, blind arches."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (178, 98, 74), mortar=(0.46, 0.41, 0.36), tint=0.55, brick=(0.22, 0.066), var=0.18)
    stone, frame = m_plain('stone', (226, 214, 188), rough=0.8, tint=0.2, noise=0.08), m_plain('frame', (98, 74, 56), noise=0.0)
    gl = glass(76)

    def b(ox, oz):
        rnd = random.Random(76)
        holes = holes_of(ox, oz, fh, [(0.95, 0.95), (2.1, 0.95), (4.95, 0.95), (6.1, 0.95)], 0.9, 3.45)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            reveal(*h, 0.35, brick)
            window(*h, pick(gl, rnd), frame, depth=0.35, mullions=(2, 4), fw=0.05)
            if i > 3:
                arch(x0, x1, z1 - 0.475, brick, 0.35)
                ring(x0, x1, z1 - 0.475, stone, w=0.14, out=0.09)
        for f in range(2):
            z = oz + f * fh
            for zz in (0.36, 1.35, 2.0, 2.65):          # the stone courses stop at the windows
                for a, c in ((0, 0.95), (1.9, 2.1), (3.05, 4.95), (5.9, 6.1), (7.05, 8.0)):
                    box(ox + a, ox + c, -0.03, 0.0, z + zz, z + zz + 0.16, stone)
            for a in (0.8, 4.8):
                box(ox + a, ox + a + 2.4, -0.17, 0.0, z + 0.72, z + 0.9, stone)
                if not f:
                    box(ox + a - 0.1, ox + a + 2.5, -0.12, 0.0, z + 3.45, z + 3.7, stone)
                    prism([(ox + a - 0.1, z + 3.7), (ox + a + 2.5, z + 3.7), (ox + a + 1.2, z + 4.15)], -0.09, 0.0, stone)
            course(ox, z - 0.14, 0.26, 0.24, stone)
        for x in (ox, ox + W / 2):
            box(x - 0.32, x + 0.32, -0.15, 0.0, oz, oz + H, brick)
            for k in range(6):
                box(x - 0.34, x + 0.34, -0.18, 0.0, oz + 0.7 + k * 1.5, oz + 0.92 + k * 1.5, stone)
    periodic(b)


def shops():
    """Street floor: a timber shop front with a fascia, the stepped house door, a second front with its blind down."""
    W, H = Cell.W, Cell.H
    brick = m_brick('wall', (128, 86, 72), mortar=(0.44, 0.41, 0.37), tint=0.0, brick=(0.2, 0.062), var=0.24)
    green, white = m_plain('green', (32, 62, 52), rough=0.35, noise=0.03), m_plain('white', (240, 239, 232), noise=0.0)
    stone, blue = m_plain('stone', (120, 124, 128), rough=0.75, noise=0.1), m_plain('blue', (40, 52, 84), rough=0.35, noise=0.03)
    cloth = m_corrugated('awning', (186, 58, 44), period=0.4, tint=0.0, rough=0.95, metal=0.0)
    lit = shop_glass(77)

    def b(ox, oz):
        bays = [(ox + 0.3, ox + 3.7, green), (ox + 5.75, ox + 7.75, blue)]
        gate = (ox + 4.3, ox + 5.3, oz + 0.45, oz + 3.45)
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, oz + 3.2) for a, c, _ in bays] + [gate], brick)
        for i, (a, c, paint) in enumerate(bays):
            reveal(a, c, oz + 0.02, oz + 3.2, 0.2, paint)
            window(a, c, oz + 0.62, oz + 3.2, lit[i], white, depth=0.2, mullions=(4 - 2 * i, 1), transom=0.74, fw=0.07)
            box(a, c, 0.05, 0.18, oz + 0.02, oz + 0.62, paint)
            box(a - 0.14, c + 0.14, -0.12, 0.0, oz + 3.2, oz + 3.62, paint)
            box(a - 0.2, c + 0.2, -0.24, 0.0, oz + 3.62, oz + 3.74, white)
            for x in (a - 0.14, c):
                box(x, x + 0.14, -0.09, 0.0, oz, oz + 3.2, paint)
        a, c, _ = bays[1]
        quad((a, -0.13, oz + 3.1), (c, -0.13, oz + 3.1), (c, -1.0, oz + 2.55), (a, -1.0, oz + 2.55), cloth)
        x0, x1, z0, z1 = gate
        reveal(x0, x1, z0, z1, 0.25, white)
        quad((x0, 0.25, z0), (x1, 0.25, z0), (x1, 0.25, z0 + 2.2), (x0, 0.25, z0 + 2.2), green)
        window(x0, x1, z0 + 2.2, z1, lit[2], white, depth=0.25, mullions=(3, 1))
        for lo, hi in ((0.15, 0.95), (1.1, 2.05)):
            box(x0 + 0.15, x1 - 0.15, 0.2, 0.25, z0 + lo, z0 + hi, green)
        for x in (x0 - 0.18, x1):
            box(x, x + 0.18, -0.1, 0.0, oz + 0.45, z1, white)
        box(x0 - 0.26, x1 + 0.26, -0.22, 0.0, z1, z1 + 0.2, white)
        for k in range(3):                                 # the stoop
            box(x0 - 0.24, x1 + 0.24, -0.9 + k * 0.28, 0.0, oz + k * 0.15, oz + (k + 1) * 0.15, stone)
        course(ox, oz + H - 0.34, 0.16, 0.08, white)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('netherlands_canal', canal, 'facade', 9.2, 7.0, 2),
    ('netherlands_painted', painted, 'facade', 8.4, 6.4, 2),
    ('netherlands_school', school, 'facade', 8.0, 5.8, 2),
    ('netherlands_gallery', gallery, 'facade', 8.4, 5.7, 2),
    ('netherlands_terrace', terrace, 'facade', 8.4, 5.5, 2),
    ('netherlands_civic', civic, 'facade', 8.0, 9.0, 2),
    ('netherlands_shops', shops, 'ground', 8.0, 4.4, 1),
    ('netherlands_pantiles', lambda: sheet(clay('pantiles', pan=0.25, course_=0.33, wave=1, seed=78)), 'roof', 5.0, 5.0, 0),
]
