"""The set of Belgium and Luxembourg (world map: src/maps/world/city-regions.js 'belgium').

Eight cells, in the order of the runtime's regional slots: the white town house of Brussels, the plain rendered house,
brick crossed by blue and white stone (1880-1914), flats of the 1960s, the brick house between the wars, stone for
public buildings, a street floor and a roof of small dark tiles.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_siding,
                        m_corrugated)
import photo
from italy import arch, glass, pick, ring, shutters, surround, window
from central import blinds, clay, course, drop, holes_of, rails, sheet, shop_glass


def blue_stone(name='blue', tint=0.0):
    return m_plain(name, (134, 140, 146), rough=0.7, tint=tint, noise=0.1)


def maitre():
    """The maison de maître, 1830-1900: smooth white stucco, tall French windows, moulded frames, one iron balcony to
    each house, a frieze of panels."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (240, 237, 228), dirt=0.09)
    trim, frame = m_plain('trim', (244, 241, 232), rough=0.85, tint=0.7, noise=0.04), m_plain('frame', (236, 234, 226), noise=0.0)
    blue, iron = blue_stone(), m_plain('iron', (38, 42, 44), rough=0.5, metal=0.5, noise=0.0)
    gl = glass(81)

    def b(ox, oz):
        rnd = random.Random(81)
        holes = holes_of(ox, oz, fh, [(0.75, 1.15), (2.65, 1.15), (5.15, 1.15), (7.05, 1.15)], 0.5, 3.0)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.26, trim)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.26, mullions=(2, 1), transom=0.75, fw=0.06)
            surround(x0, x1, z0, z1, trim, w=0.15, out=0.07, sill=False)
            box(x0 - 0.2, x1 + 0.2, -0.16, 0.0, z0 - 0.12, z0, blue)
            if i < 4:
                box(x0 - 0.28, x1 + 0.28, -0.24, 0.0, z1 + 0.27, z1 + 0.4, trim)
                for x in (x0 - 0.2, x1 + 0.06):
                    box(x, x + 0.14, -0.17, 0.0, z1 + 0.05, z1 + 0.27, trim)
            rails(x0 - 0.04, x1 + 0.04, z0, -0.1, iron, h=0.72, step=0.12)
        for a in (0.55, 4.95):
            box(ox + a, ox + a + 3.45, -0.85, 0.0, oz + 0.26, oz + 0.38, blue)
            rails(ox + a + 0.03, ox + a + 3.42, oz + 0.38, -0.81, iron, h=0.95, step=0.115)
            for x in (0.3, 2.9):
                box(ox + a + x, ox + a + x + 0.22, -0.55, 0.0, oz - 0.12, oz + 0.26, trim)
        for f in range(2):
            z = oz + f * fh
            course(ox, z - 0.1, 0.14, 0.13, trim)
        for x in (ox, ox + W / 2):
            box(x - 0.16, x + 0.16, -0.05, 0.0, oz + 0.38, oz + H - 0.1, trim)
    periodic(b)


def rendered():
    """The older and smaller house: lime over brick, a tarred foot, sash windows in painted frames, louvred shutters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (238, 233, 220), dirt=0.18)
    frame, blue = m_plain('frame', (240, 239, 232), noise=0.0), blue_stone()
    slats, rail = m_siding('pers', (70, 96, 100), board=0.09, tint=0.0, rough=0.65, shadow=0.5), m_plain('stile', (62, 86, 90), noise=0.02)
    iron = m_plain('anchor', (52, 50, 48), rough=0.6, metal=0.4, noise=0.0)
    gl = glass(82)

    def b(ox, oz):
        rnd = random.Random(82)
        holes = holes_of(ox, oz, fh, [(0.95, 1.0), (2.75, 0.9), (5.05, 1.0), (6.8, 1.0)], 0.82, 2.5)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.14, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.14, mullions=(2, 1 if i % 4 < 2 else 3), transom=0.68 if i % 4 < 2 else None, fw=0.065)
            box(x0 - 0.1, x1 + 0.1, -0.12, 0.0, z0 - 0.12, z0, blue)
            box(x0 - 0.14, x1 + 0.14, -0.04, 0.0, z1, z1 + 0.18, blue)
            if i % 4 == 0:
                shutters(x0, x1, z0, z1, 'open' if i else 'closed', slats, rail)
        for f in range(2):
            for x in (0.3, 4.4, 8.1):
                box(ox + x - 0.025, ox + x + 0.025, -0.05, 0.0, oz + f * fh + 0.05, oz + f * fh + 0.5, iron)
        box(ox + 4.62, ox + 4.7, -0.13, -0.04, oz, oz + H, blue)
    periodic(b)


def eclectic():
    """1880-1914: red brick, courses of white brick and blue stone, segmental heads, a bay with a stone frame."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (184, 102, 78), mortar=(0.5, 0.45, 0.4), tint=0.6, brick=(0.2, 0.06), var=0.2)
    white = m_brick('white', (232, 226, 208), mortar=(0.6, 0.57, 0.5), tint=0.1, brick=(0.2, 0.06), var=0.08)
    blue, frame, iron = blue_stone(), m_plain('frame', (232, 230, 222), noise=0.0), m_plain('iron', (40, 42, 44), rough=0.5, metal=0.5, noise=0.0)
    gl = glass(83)

    def b(ox, oz):
        rnd = random.Random(83)
        holes = holes_of(ox, oz, fh, [(0.6, 1.0), (2.2, 1.55), (4.8, 1.0), (6.4, 1.55)], 0.62, 2.85)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            wide = i % 2
            reveal(x0, x1, z0, z1, 0.2, brick)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.2, mullions=(3 if wide else 2, 1), transom=0.72, fw=0.06)
            c, r = (x0 + x1) / 2, (x1 - x0) / 2
            if not wide:                         # voussoirs of white brick with blue springers and key
                n = 7
                for k in range(n):
                    a, q = x0 - 0.14 + k * (2 * r + 0.28) / n, x0 - 0.14 + (k + 1) * (2 * r + 0.28) / n
                    lift = lambda x: 0.14 * (1 - ((x - c) / (r + 0.14)) ** 2)
                    prism([(a, z1 + lift(a)), (q, z1 + lift(q)), (q, z1 + 0.25 + lift(q)), (a, z1 + 0.25 + lift(a))],
                          -0.05 if k in (0, 3, 6) else -0.03, 0.0, blue if k in (0, 3, 6) else white)
                box(x0, x1, 0.02, 0.15, z1 - 0.02, z1 + 0.16, frame)
            else:
                surround(x0, x1, z0, z1, blue, w=0.13, out=0.07, sill=False, head=0.1)
                box(x0 - 0.3, x1 + 0.3, -0.62, 0.0, z0 - 0.26, z0 - 0.1, blue)
                rails(x0 - 0.27, x1 + 0.27, z0 - 0.1, -0.58, iron, h=0.9, step=0.11)
            box(x0 - 0.1, x1 + 0.1, -0.12, 0.0, z0 - 0.1, z0, blue)
        spans = ((0, 0.6), (1.6, 2.07), (3.88, 4.8), (5.8, 6.27), (8.08, W))
        for f in range(2):
            z = oz + f * fh
            for zz, m, o in ((1.0, white, 0.02), (1.42, white, 0.02), (1.85, blue, 0.035), (2.3, white, 0.02)):
                for a, c in spans:
                    box(ox + a, ox + c, -o, 0.0, z + zz, z + zz + 0.12, m)
            course(ox, z - 0.08, 0.18, 0.12, blue)
    periodic(b)


def sixties():
    """Flats of the 1950s to the 1970s: pale cladding, windows from pier to pier, a full balcony with glass or steel."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    clad = m_stone('wall', (226, 222, 210), tint=1.0, block=(0.7, fh / 4), rough=0.55, var=0.06, joint=0.012)
    slab, frame = m_plain('slab', (232, 230, 222), rough=0.85, tint=0.2), m_plain('frame', (92, 88, 82), rough=0.4, metal=0.4, noise=0.0)
    pane, iron = m_plain('screen', (112, 134, 140), rough=0.2, noise=0.05), m_plain('iron', (176, 178, 176), rough=0.4, metal=0.6, noise=0.0)
    roll = blinds()
    gl = glass(84)

    def b(ox, oz):
        rnd = random.Random(84)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.35, ox + 3.75, z + 0.14, z + 2.5), (ox + 4.65, ox + 7.95, z + 0.85, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, clad)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, slab)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(3, 1), fw=0.06)
                x0, x1, z0, z1 = h
                w = (x1 - x0) / 3
                for k in range(3):
                    drop((x0 + k * w + 0.03, x0 + (k + 1) * w - 0.03, z0, z1), [0.12, 0.12, 0.7, 0.12, 0.45, 0.12][(k + 3 * i + 2 * f) % 6], roll, y=0.03)
            box(ox + 0.12, ox + 4.05, -1.05, 0.0, z - 0.1, z + 0.1, slab)
            if f:
                box(ox + 0.12, ox + 4.05, -1.05, -0.97, z + 0.1, z + 0.9, slab)
            else:
                quad((ox + 0.16, -0.99, z + 0.14), (ox + 4.01, -0.99, z + 0.14), (ox + 4.01, -0.99, z + 0.86), (ox + 0.16, -0.99, z + 0.86), pane)
            box(ox + 0.1, ox + 4.07, -1.08, -0.94, z + 0.92, z + 0.98, iron)
            box(ox + 4.4, ox + 8.2, -0.05, 0.0, z + 0.74, z + 0.85, slab)
    periodic(b)


def interwar():
    """The brick house of 1920-1940: brown and yellow brick, a wide window under a concrete lintel, laid patterns."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (190, 146, 108), mortar=(0.46, 0.42, 0.36), tint=0.8, brick=(0.2, 0.06), var=0.24)
    dark = m_brick('dark', (112, 72, 58), mortar=(0.4, 0.36, 0.32), tint=0.2, brick=(0.06, 0.2), var=0.2)
    slab, frame = m_plain('slab', (222, 216, 200), rough=0.85, tint=0.2, noise=0.07), m_plain('frame', (238, 236, 228), noise=0.0)
    roll = blinds('blind', (188, 176, 150))
    gl = glass(85)

    def b(ox, oz):
        rnd = random.Random(85)
        holes = []
        for f in range(2):
            z = oz + f * fh
            for k in range(2):
                a = ox + k * W / 2
                holes += [(a + 0.4, a + 2.35, z + 0.8, z + 2.4), (a + 2.95, a + 3.65, z + 1.0, z + 2.4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            reveal(*h, 0.13, dark)
            window(*h, pick(gl, rnd), frame, depth=0.13, mullions=(1 if i % 2 else 3, 1), transom=0.72, fw=0.07)
            box(x0 - 0.12, x1 + 0.12, -0.05, 0.0, z1, z1 + 0.2, slab)
            box(x0 - 0.06, x1 + 0.06, -0.1, 0.0, z0 - 0.09, z0, slab)
            if i % 2 == 0:
                for k in range(5):               # raised brick below the wide window
                    x = x0 + 0.08 + k * (x1 - x0 - 0.36) / 4
                    box(x, x + 0.2, -0.045, 0.0, z0 - 0.52, z0 - 0.16, dark)
            drop(h, [0.2, 0, 0, 1.0, 0, 0.3, 0.5, 0][i], roll, y=0.02)
        for f in range(2):
            course(ox, oz + f * fh - 0.08, 0.14, 0.04, dark)
        box(ox + W / 2 - 0.04, ox + W / 2 + 0.04, -0.12, -0.03, oz, oz + H, slab)
    periodic(b)


def civic():
    """Ministries, courts, churches, museums: white stone on a blue foot, a giant order, round heads below."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (224, 217, 200), tint=0.6, block=(1.33, 0.5), rough=0.8, var=0.08)
    stone, frame = m_plain('trim', (228, 221, 205), rough=0.8, tint=0.5, noise=0.07), m_plain('frame', (94, 88, 80), noise=0.0)
    blue = blue_stone()
    gl = glass(86)

    def b(ox, oz):
        rnd = random.Random(86)
        holes = holes_of(ox, oz, fh, [(1.25, 1.5), (5.25, 1.5)], 0.85, 3.65)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.42, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.42, mullions=(2, 4), fw=0.06)
            c = (x0 + x1) / 2
            if i < 2:
                arch(x0, x1, z1 - 0.75, wall, 0.42)
                ring(x0, x1, z1 - 0.75, stone, w=0.22, out=0.1)
                box(c - 0.15, c + 0.15, -0.24, 0.0, z1 - 0.03, z1 + 0.36, stone)
            else:
                surround(x0, x1, z0, z1, stone, w=0.2, out=0.09, sill=False, head=0.14)
                rails(x0 - 0.1, x1 + 0.1, z0 - 0.02, -0.22, stone, h=0.8, step=0.22, bars=0.05)
                box(x0 - 0.25, x1 + 0.25, -0.32, 0.0, z0 - 0.2, z0 - 0.02, stone)
            box(x0 - 0.2, x1 + 0.2, -0.16, 0.0, z0 - 0.16 if i < 2 else z0 - 0.4, z0 if i < 2 else z0 - 0.2, blue if i < 2 else stone)
        for x in (ox, ox + W / 2):
            for s in (-0.62, 0.12):              # coupled pilasters
                box(x + s, x + s + 0.5, -0.2, 0.0, oz + 0.55, oz + H - 0.75, stone)
                box(x + s - 0.07, x + s + 0.57, -0.3, 0.0, oz + H - 0.75, oz + H - 0.4, stone)
            box(x - 0.75, x + 0.75, -0.28, 0.0, oz + 0.22, oz + 0.55, blue)
        course(ox, oz - 0.3, 0.3, 0.3, stone)
        course(ox, oz, 0.2, 0.42, stone)
        course(ox, oz + fh - 0.06, 0.16, 0.12, stone)
    periodic(b)


def shops():
    """Street floor on a foot of blue stone: a chocolate shop, an oak house door, a café with its blinds out."""
    W, H = Cell.W, Cell.H
    wall, blue = photo.plaster('wall', (226, 220, 204), courses=0.44, tint=0.0), blue_stone()
    oak, brass = m_plain('oak', (104, 66, 38), rough=0.4, noise=0.12), m_plain('brass', (198, 162, 88), rough=0.35, noise=0.0)
    black, red = m_plain('black', (34, 34, 36), rough=0.35, noise=0.0), m_plain('red', (118, 30, 34), rough=0.35, noise=0.03)
    cloth = m_corrugated('awning', (220, 198, 150), period=0.4, tint=0.0, rough=0.95, metal=0.0)
    lit = shop_glass(87)

    def b(ox, oz):
        bays = [(ox + 0.35, ox + 3.65, red), (ox + 5.95, ox + 7.7, black)]
        gate = (ox + 4.35, ox + 5.4, oz + 0.14, oz + 3.25)
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, oz + 3.1) for a, c, _ in bays] + [gate], wall)
        for i, (a, c, paint) in enumerate(bays):
            reveal(a, c, oz + 0.02, oz + 3.1, 0.3, blue)
            window(a, c, oz + 0.5, oz + 2.62, lit[i], paint, depth=0.3, mullions=(3 - i, 1), transom=0.8, fw=0.08)
            box(a, c, 0.16, 0.27, oz + 0.02, oz + 0.5, paint)
            box(a, c, -0.05, 0.25, oz + 2.62, oz + 3.1, paint)
            box(a + 0.4, c - 0.4, -0.07, -0.04, oz + 2.78, oz + 2.94, brass)
            for x in (a - 0.2, c):
                box(x, x + 0.2, -0.08, 0.0, oz, oz + 3.1, blue)
            box(a - 0.28, c + 0.28, -0.16, 0.0, oz + 3.1, oz + 3.3, blue)
        a, c, _ = bays[1]
        quad((a, -0.09, oz + 2.75), (c, -0.09, oz + 2.75), (c, -1.2, oz + 2.3), (a, -1.2, oz + 2.3), cloth)
        quad((a, -1.2, oz + 2.3), (c, -1.2, oz + 2.3), (c, -1.2, oz + 2.12), (a, -1.2, oz + 2.12), cloth)
        x0, x1, z0, z1 = gate
        reveal(x0, x1, z0, z1, 0.32, blue)
        quad((x0, 0.32, z0), (x1, 0.32, z0), (x1, 0.32, z0 + 2.35), (x0, 0.32, z0 + 2.35), oak)
        window(x0, x1, z0 + 2.35, z1, lit[2], oak, depth=0.32, mullions=(2, 1))
        for lo, hi in ((0.15, 0.85), (1.0, 2.15)):
            box(x0 + 0.12, x1 - 0.12, 0.26, 0.32, z0 + lo, z0 + hi, oak)
        surround(x0, x1, z0, z1, blue, w=0.2, out=0.12, sill=False, head=0.12)
        for a, c in ((ox, ox + 0.15), (ox + 3.85, ox + 4.15), (ox + 5.6, ox + 5.75), (ox + 7.9, ox + W)):
            box(a, c, -0.06, 0.0, oz, oz + 0.8, blue)
        course(ox, oz + H - 0.36, 0.26, 0.2, blue)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('belgium_maitre', maitre, 'facade', 8.8, 7.4, 2),
    ('belgium_rendered', rendered, 'facade', 8.4, 6.0, 2),
    ('belgium_eclectic', eclectic, 'facade', 8.4, 6.8, 2),
    ('belgium_sixties', sixties, 'facade', 8.4, 5.7, 2),
    ('belgium_interwar', interwar, 'facade', 8.2, 5.8, 2),
    ('belgium_civic', civic, 'facade', 8.0, 9.0, 2),
    ('belgium_shops', shops, 'ground', 8.0, 4.4, 1),
    ('belgium_tiles', lambda: sheet(clay('tiles', pan=0.22, course_=0.26, wave=1, moss=0.28, seed=88)), 'roof', 5.0, 5.0, 0),
]
