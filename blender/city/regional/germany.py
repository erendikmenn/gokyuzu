"""The German building set (world map: src/maps/world/city-regions.js 'germany').

Eight cells, in the order of the runtime's regional slots: the stucco front of the Gründerzeit, the plain rendered house
of every town, the brick of the north, the panel block of the east and of the 1960s, the timber frame of the old towns,
sandstone for public buildings, a street floor and plain clay tiles.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_siding,
                        m_corrugated, m_concrete)
import photo
from italy import arch, glass, pick, ring, shutters, surround, window
from central import blinds, clay, course, drop, holes_of, rails, sheet, shop_glass


def altbau():
    """1870-1914: channelled render, tall windows under straight and pointed hoods, a balcony with a stone parapet in
    every second house, stucco brackets below the string course."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (234, 230, 220), courses=0.46)
    trim, frame = m_plain('trim', (240, 236, 226), rough=0.85, tint=0.55, noise=0.05), m_plain('frame', (234, 232, 226), noise=0.0)
    iron = m_plain('iron', (52, 54, 56), rough=0.5, metal=0.5, noise=0.0)
    leaf = m_plain('leaf', (76, 102, 54), rough=0.95, noise=0.4)
    gl = glass(61)

    def b(ox, oz):
        rnd = random.Random(61)
        bays = [(0.55, 1.15), (2.45, 1.15), (4.75, 1.15), (6.65, 1.15)]
        holes = holes_of(ox, oz, fh, bays, 0.82, 3.0)
        holes[3] = (*holes[3][:2], oz + 0.14, holes[3][3])
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.24, trim)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.24, mullions=(2, 1), transom=0.7, fw=0.06)
            c, w = (x0 + x1) / 2, 0.17
            surround(x0, x1, z0, z1, trim, w=w, out=0.09, sill=i != 3)
            top = z1 + w
            if i in (0, 2, 5, 7):
                box(x0 - 0.34, x1 + 0.34, -0.27, 0.0, top + 0.06, top + 0.16, trim)
                prism([(x0 - 0.34, top + 0.16), (x1 + 0.34, top + 0.16), (c, top + 0.44)], -0.25, 0.0, trim)
            else:
                box(x0 - 0.3, x1 + 0.3, -0.26, 0.0, top + 0.1, top + 0.24, trim)
            if i != 3:
                box(x0 - 0.12, x1 + 0.12, -0.07, 0.0, z0 - 0.62, z0 - 0.17, trim)
        # The balcony stands before the last window of the lower storey.
        x0, x1, z = ox + 5.95, ox + 8.3, oz + 0.1
        box(x0, x1, -1.1, 0.0, z - 0.2, z, trim)
        for x in (x0 + 0.15, x1 - 0.4):
            prism([(x, z - 0.2), (x + 0.25, z - 0.2), (x + 0.25, z - 0.65), (x, z - 0.65)], -0.45, 0.0, trim)
        rails(x0 + 0.05, x1 - 0.05, z, -1.06, iron, h=0.98)
        box(x0 + 0.3, x1 - 0.3, -1.22, -1.09, z + 0.72, z + 0.98, leaf)
        for f in range(2):
            z = oz + f * fh
            course(ox, z - 0.12, 0.2, 0.2, trim)
            course(ox, z + 0.08, 0.1, 0.12, trim)
    periodic(b)


def plain():
    """The rendered house: smooth walls, white casements, wooden shutters on some, roller blinds on the others."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (236, 232, 222), dirt=0.12)
    base, frame = m_plain('band', (242, 240, 234), rough=0.9, tint=0.4), m_plain('frame', (238, 238, 234), noise=0.0)
    slats, rail = m_siding('pers', (92, 104, 84), board=0.09, tint=0.0, rough=0.65, shadow=0.5), m_plain('stile', (82, 94, 76), noise=0.02)
    roll, pipe = blinds(), m_plain('pipe', (138, 140, 138), rough=0.5, metal=0.4, noise=0.05)
    leaf, pot = m_plain('leaf', (150, 66, 58), rough=0.95, noise=0.5), m_plain('pot', (96, 78, 60), rough=0.9)
    gl = glass(62)

    def b(ox, oz):
        rnd = random.Random(62)
        holes = holes_of(ox, oz, fh, [(1.05, 1.1), (2.95, 0.75), (4.75, 1.2), (6.45, 1.1)], 0.9, 2.42)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.17, base)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.17, mullions=(1 if i % 4 == 1 else 2, 1), fw=0.075,
                   transom=0.7 if i % 4 == 2 else None)
            box(x0 - 0.12, x1 + 0.12, -0.035, 0.0, z1, z1 + 0.12, base)
            for x in (x0 - 0.12, x1):
                box(x, x + 0.12, -0.03, 0.0, z0, z1, base)
            box(x0 - 0.1, x1 + 0.1, -0.13, 0.0, z0 - 0.08, z0, pipe)
            if i % 4 == 0:
                shutters(x0, x1, z0, z1, 'open', slats, rail)
                box(x0 + 0.05, x1 - 0.05, -0.25, -0.13, z0 - 0.06, z0 + 0.12, pot)
                box(x0, x1, -0.3, -0.12, z0 + 0.12, z0 + 0.3, leaf)
            else:
                drop((x0, x1, z0, z1), [0, 0.0, 0.3, 0.0, 0, 1.0, 0.0, 0.55][i], roll)
        box(ox + 3.9, ox + 3.98, -0.14, -0.05, oz, oz + H, pipe)
    periodic(b)


def klinker():
    """Brick of Hamburg, Bremen and the housing estates of the 1920s: dark red clinker, white glazing bars, flush
    frames, a soldier course over the windows and projecting courses at the storeys."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (186, 108, 84), mortar=(0.45, 0.42, 0.38), tint=0.5, brick=(0.25, 0.077), var=0.28)
    dark = m_brick('dark', (140, 80, 66), mortar=(0.4, 0.37, 0.34), tint=0.4, brick=(0.08, 0.25), var=0.3)
    frame, sill = m_plain('frame', (240, 240, 234), noise=0.0), m_plain('sill', (120, 70, 58), tint=0.3, rough=0.8)
    gl = glass(63)

    def b(ox, oz):
        rnd = random.Random(63)
        holes = holes_of(ox, oz, fh, [(0.6, 1.1), (2.3, 1.1), (4.55, 1.7), (6.85, 0.75)], 0.88, 2.4)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.1, dark)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.1, mullions=([2, 2, 3, 1][i % 4], 3), fw=0.07)
            box(x0 - 0.12, x1 + 0.12, -0.03, 0.0, z1, z1 + 0.25, dark)
            box(x0 - 0.05, x1 + 0.05, -0.09, 0.0, z0 - 0.09, z0, sill)
        for f in range(2):
            z = oz + f * fh
            for k in range(3):
                course(ox, z + 0.02 + k * 0.17, 0.08, 0.035 + 0.012 * k, dark)
    periodic(b)


def platte():
    """Large panels: open joints every three metres, washed concrete, window strips, and a loggia with a coloured front."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    panel = m_concrete('wall', (228, 224, 214), tint=1.0, joints=(W / 3, fh), joint_dark=0.55, stains=0.12)
    inner, edge = m_plain('inner', (214, 210, 200), rough=0.9, tint=0.4), m_plain('edge', (236, 234, 228), rough=0.85, tint=0.2)
    front, frame = m_corrugated('front', (224, 220, 210), period=0.2, tint=1.0, rough=0.7, metal=0.1), m_plain('frame', (240, 240, 236), noise=0.0)
    roll, cloth = blinds(), m_corrugated('awning', (208, 146, 66), period=0.3, tint=0.0, rough=0.95, metal=0.0)
    gl = glass(64)

    def b(ox, oz):
        rnd = random.Random(64)
        for f in range(2):
            z = oz + f * fh
            log = (ox + 0.25, ox + 3.85, z + 0.14, z + fh - 0.16)
            wins = [(ox + 4.65, ox + 6.35, z + 0.95, z + 2.35), (ox + 6.9, ox + 8.1, z + 0.95, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], panel)
            x0, x1, z0, z1 = log
            reveal(x0, x1, z0, z1, 1.0, inner)
            door, win = (x0 + 0.3, x0 + 1.15, z0, z0 + 2.2), (x0 + 1.5, x0 + 3.2, z0 + 0.8, z0 + 2.2)
            wall_with_holes(x0, x1, z0, z1, [door, win], inner, y=1.0)
            for q, n in ((door, 1), (win, 2)):
                window(*q, pick(gl, rnd), frame, depth=0.08, y=1.0, mullions=(n, 1), fw=0.07)
            box(x0 - 0.03, x1 + 0.03, -0.12, 0.02, z0 - 0.06, z0 + 0.92, front)
            box(x0 - 0.05, x1 + 0.05, -0.16, 0.05, z0 + 0.92, z0 + 1.0, edge)
            if f:
                quad((x0 + 0.1, 0.05, z1 - 0.05), (x1 - 0.1, 0.05, z1 - 0.05), (x1 - 0.1, -0.55, z1 - 0.6), (x0 + 0.1, -0.55, z1 - 0.6), cloth)
            for i, q in enumerate(wins):
                reveal(*q, 0.13, edge)
                window(*q, pick(gl, rnd), frame, depth=0.13, mullions=(2 - i, 1), fw=0.075)
                drop(q, [[0.0, 0.45], [0.25, 0.0]][f][i], roll, y=0.02)
                box(q[0] - 0.05, q[1] + 0.05, -0.08, 0.0, q[2] - 0.06, q[2], edge)
    periodic(b)


def fachwerk():
    """Timber frame: dark posts and rails, crossed braces under the sills, white infill, small paired windows."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (238, 234, 222), dirt=0.16)
    oak, frame = m_plain('oak', (84, 58, 44), rough=0.9, tint=0.25, noise=0.22), m_plain('frame', (238, 236, 228), noise=0.0)
    slats, rail = m_siding('pers', (98, 58, 46), board=0.1, tint=0.0, rough=0.7, shadow=0.4), m_plain('stile', (90, 52, 42), noise=0.02)
    gl = glass(65)

    def stick(x0, z0, x1, z1, w=0.09, out=0.05):
        d = ((x1 - x0) ** 2 + (z1 - z0) ** 2) ** 0.5
        nx, nz = -(z1 - z0) / d * w, (x1 - x0) / d * w
        prism([(x0 + nx, z0 + nz), (x0 - nx, z0 - nz), (x1 - nx, z1 - nz), (x1 + nx, z1 + nz)], -out, 0.0, oak)

    def b(ox, oz):
        rnd = random.Random(65)
        n = 6
        s = W / n
        holes = holes_of(ox, oz, fh, [(i * s + 0.19, s - 0.38) for i in (0, 2, 3, 5)], 1.02, 2.2)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.08, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.08, mullions=(2, 2), fw=0.05)
            if i in (2, 4):
                shutters(x0, x1, z0, z1, 'closed', slats, rail)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.12, 0.0, z - 0.02, z + 0.24, oak)         # the sill beam of the storey
            for zz, o in ((z + 0.86, 0.064), (z + 2.26, 0.066), (z + fh - 0.2, 0.09)):
                box(ox, ox + W, -o, 0.0, zz, zz + 0.15, oak)
            for i in range(n):
                x = ox + i * s
                box(x - 0.09, x + 0.09, -0.075, 0.0, z + 0.24, z + fh - 0.2, oak)
                if i in (1, 4):                            # a full brace in the bays without a window
                    lean = 1 if (i > 1) == (f > 0) else -1
                    a, c = (x + 0.1, x + s - 0.12)[::lean]
                    stick(a, z + 0.26, c, z + 2.24, out=0.055)
                else:
                    stick(x + 0.1, z + 0.26, x + s - 0.1, z + 0.84, w=0.055, out=0.05)
                    stick(x + 0.1, z + 0.84, x + s - 0.1, z + 0.26, w=0.055, out=0.045)
                for q in (0.25, 0.75):                    # joist ends
                    box(x + q * s - 0.07, x + q * s + 0.07, -0.17, 0.0, z - 0.17, z - 0.02, oak)
    periodic(b)


def sandstone():
    """Town halls, courts, museums, stations: sandstone blocks, a round-headed window below, a pilaster order above."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (218, 206, 180), tint=0.6, block=(1.33, 0.56), rough=0.82, var=0.12, joint=0.012)
    stone, frame = m_plain('trim', (222, 210, 186), rough=0.8, tint=0.5, noise=0.09), m_plain('frame', (110, 104, 92), noise=0.0)
    gl = glass(66)

    def b(ox, oz):
        rnd = random.Random(66)
        holes = holes_of(ox, oz, fh, [(1.15, 1.7), (5.15, 1.7)], 0.8, 3.7)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.45, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.45, mullions=(3, 4), fw=0.06)
            c = (x0 + x1) / 2
            if i < 2:
                arch(x0, x1, z1 - 0.85, wall, 0.45)
                ring(x0, x1, z1 - 0.85, stone, w=0.28, out=0.12)
                box(c - 0.18, c + 0.18, -0.26, 0.0, z1 - 0.05, z1 + 0.38, stone)
            else:
                surround(x0, x1, z0, z1, stone, w=0.2, out=0.1, sill=False)
                box(x0 - 0.42, x1 + 0.42, -0.34, 0.0, z1 + 0.22, z1 + 0.32, stone)
                prism([(x0 - 0.42, z1 + 0.32), (x1 + 0.42, z1 + 0.32), (c, z1 + 0.68)], -0.32, 0.0, stone)
            box(x0 - 0.22, x1 + 0.22, -0.2, 0.0, z0 - 0.18, z0, stone)
        for x in (ox, ox + W / 2):
            for k in range(6):
                box(x - 0.5, x + 0.5, -0.16, 0.0, oz + 0.3 + k * 0.64, oz + 0.86 + k * 0.64, stone)
            box(x - 0.36, x + 0.36, -0.2, 0.0, oz + fh + 0.3, oz + H - 0.6, stone)
            box(x - 0.5, x + 0.5, -0.3, 0.0, oz + H - 0.6, oz + H - 0.3, stone)
            box(x - 0.46, x + 0.46, -0.28, 0.0, oz + fh + 0.3, oz + fh + 0.55, stone)
        for f in range(2):
            z = oz + f * fh
            course(ox, z - 0.14, 0.22, 0.4, stone)
            course(ox, z + 0.08, 0.18, 0.26, stone)
    periodic(b)


def shops():
    """Street floor: a bakery with an awning, the house door with its fanlight, a plain shop with a lit sign."""
    W, H = Cell.W, Cell.H
    wall = photo.plaster('wall', (214, 206, 190), courses=0.42, tint=0.0)
    trim, door = m_plain('trim', (226, 220, 206), rough=0.85), m_plain('door', (92, 62, 42), rough=0.5, noise=0.12)
    metal, dark = m_plain('metal', (62, 66, 68), rough=0.4, metal=0.4, noise=0.0), m_plain('dark', (38, 40, 42), rough=0.4, noise=0.0)
    cloth = m_corrugated('awning', (44, 92, 70), period=0.4, tint=0.0, rough=0.95, metal=0.0)
    sign = m_plain('sign', (196, 44, 38), rough=0.4, noise=0.02)
    lit = shop_glass(67)

    def b(ox, oz):
        bays = [(ox + 0.35, ox + 3.65), (ox + 6.0, ox + 7.75)]
        gate = (ox + 4.35, ox + 5.45, oz + 0.02, oz + 3.1)
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, oz + 3.05) for a, c in bays] + [gate], wall)
        x0, x1, z0, z1 = gate
        reveal(x0, x1, z0, z1, 0.35, trim)
        window(x0, x1, z0 + 2.25, z1, lit[1], door, depth=0.35, mullions=(3, 1))
        quad((x0, 0.35, z0), (x1, 0.35, z0), (x1, 0.35, z0 + 2.25), (x0, 0.35, z0 + 2.25), door)
        for k in range(2):
            for lo, hi in ((0.15, 0.95), (1.1, 2.05)):
                box(x0 + 0.08 + k * 0.52, x0 + 0.5 + k * 0.52, 0.29, 0.35, z0 + lo, z0 + hi, door)
        surround(x0, x1, z0, z1, trim, w=0.2, out=0.12, sill=False, head=0.12)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.02, oz + 3.05, 0.25, metal)
            window(a, c, oz + 0.4, oz + 2.55, lit[i * 2], metal, depth=0.25, mullions=(3 - i, 1), fw=0.06)
            box(a, c, 0.12, 0.22, oz + 0.02, oz + 0.4, dark)
            box(a, c, -0.06, 0.2, oz + 2.55, oz + 3.05, sign if i else metal)
        a, c = ox + 0.25, ox + 3.75
        quad((a, -0.07, oz + 2.95), (c, -0.07, oz + 2.95), (c, -1.3, oz + 2.45), (a, -1.3, oz + 2.45), cloth)
        quad((a, -1.3, oz + 2.45), (c, -1.3, oz + 2.45), (c, -1.3, oz + 2.25), (a, -1.3, oz + 2.25), cloth)
        for a, c in ((ox, ox + 0.2), (ox + 3.8, ox + 4.1), (ox + 5.7, ox + 5.85), (ox + 7.88, ox + W)):
            box(a, c, -0.06, 0.0, oz, oz + 0.55, trim)
        course(ox, oz + H - 0.42, 0.3, 0.22, trim)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('germany_altbau', altbau, 'facade', 8.6, 7.6, 2),
    ('germany_plain', plain, 'facade', 8.2, 5.8, 2),
    ('germany_klinker', klinker, 'facade', 8.0, 5.8, 2),
    ('germany_platte', platte, 'facade', 8.4, 5.7, 2),
    ('germany_fachwerk', fachwerk, 'facade', 7.8, 5.6, 2),
    ('germany_sandstone', sandstone, 'facade', 8.0, 9.0, 2),
    ('germany_shops', shops, 'ground', 8.0, 4.4, 1),
    ('germany_tiles', lambda: sheet(clay('tiles', pan=0.2, course_=0.18, wave=0, seed=68)), 'roof', 5.0, 5.0, 0),
]
