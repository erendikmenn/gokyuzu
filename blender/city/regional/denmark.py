"""The Danish building set (world map: src/maps/world/city-regions.js 'denmark').

Eight cells, in the order of the runtime's regional slots: the brick blocks around old Copenhagen, the painted plaster
of its harbour fronts, the yellow brick house, balconies hung on the blocks of later years, half timber, sandstone for
public buildings, a street floor and red pantiles.
"""
import random

from facade_kit import Cell, box, m_brick, m_corrugated, m_plain, m_stone, periodic, prism, reveal, wall_with_holes
import photo
from italy import glass, pick, surround, window
from central import clay, course, holes_of, sheet
from north import awning, civic, flats, front, shopfront


def blocks():
    """1880-1930: red brick, white cross-bar windows flush with the wall, plaster bands, a flat brick arch."""
    wall = m_brick('wall', (190, 112, 88), mortar=(0.5, 0.46, 0.41), tint=0.6, brick=(0.24, 0.067), var=0.2)
    dark = m_brick('dark', (150, 84, 66), mortar=(0.42, 0.38, 0.34), tint=0.45, brick=(0.067, 0.24), var=0.24)
    stone, frame = m_plain('stone', (222, 212, 190), rough=0.88, tint=0.2, noise=0.08), m_plain('frame', (243, 243, 238), noise=0.0)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            box(x0 - 0.13, x1 + 0.13, -0.03, 0.0, z1, z1 + 0.25, dark)
            box(c - 0.1, c + 0.1, -0.07, 0.0, z1 - 0.02, z1 + 0.29, stone)
            box(x0 - 0.06, x1 + 0.06, -0.1, 0.0, z0 - 0.09, z0, stone)
            if i in (1, 2):
                box(x0, x1, -0.025, 0.0, z0 - 0.62, z0 - 0.2, dark)
        course(ox, oz + fh - 0.09, 0.14, 0.09, stone)
        course(ox, oz + 0.04, 0.09, 0.05, dark)
    front(141, wall, wall, frame, [(0.7, 1.15), (2.5, 1.15), (4.75, 1.15), (6.55, 1.15)], 0.86, 2.42, depth=0.07, transom=0.68, fw=0.075, w=0.05, out=0.012,
          strings=(), extra=more)


def harbour():
    """Nyhavn and the merchants' streets: bright lime paint, white windows of many panes, a plain cornice line."""
    wall = photo.plaster('wall', (241, 238, 228), dirt=0.1)
    white, frame = m_plain('white', (244, 242, 235), rough=0.9, tint=0.15, noise=0.03), m_plain('frame', (246, 246, 241), noise=0.0)
    pipe = m_plain('pipe', (122, 128, 124), rough=0.5, metal=0.3, noise=0.05)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            z = z0 + (z1 - z0) * 2 / 3                # the heavy cross bar of the Danish window
            box(x0, x1, 0.0, 0.05, z - 0.05, z + 0.05, frame)
            if i > 3:
                box(x0 - 0.04, x1 + 0.04, -0.03, 0.0, z0 - 0.5, z0 - 0.18, white)
        for k in range(24):
            x = ox + (k + 0.5) * Cell.W / 24
            box(x - 0.06, x + 0.06, -0.12, 0.0, oz + fh - 0.23, oz + fh - 0.12, white)
        box(ox + 4.05, ox + 4.13, -0.15, -0.05, oz, oz + Cell.H, pipe)
    front(142, wall, white, frame, [(0.6, 1.0), (2.45, 1.0), (4.7, 1.0), (6.5, 1.0)], 0.84, 2.42, depth=0.06, lights=(2, 3), transom=None, fw=0.055, w=0.1, out=0.035,
          strings=((-0.12, 0.12, 0.17),), extra=more)


def villa():
    """The house of yellow brick: wide windows in a teak or white frame, a line of upright bricks above them."""
    wall = m_brick('wall', (206, 176, 128), mortar=(0.6, 0.55, 0.47), tint=0.7, brick=(0.24, 0.067), var=0.16)
    head = m_brick('head', (184, 152, 106), mortar=(0.52, 0.47, 0.4), tint=0.6, brick=(0.067, 0.24), var=0.2)
    frame, sill = m_plain('frame', (244, 244, 238), noise=0.0), m_plain('sill', (92, 92, 94), rough=0.7, noise=0.08)

    def more(ox, oz, fh, holes):
        for x0, x1, z0, z1 in holes:
            box(x0 - 0.02, x1 + 0.02, -0.022, 0.0, z1, z1 + 0.24, head)
            box(x0 - 0.04, x1 + 0.04, -0.08, 0.0, z0 - 0.07, z0, sill)
        course(ox, oz + fh - 0.2, 0.24, 0.028, head)
    front(143, wall, wall, frame, [(0.6, 1.9), (3.0, 0.8), (4.75, 0.8), (6.05, 1.4)], 0.9, 2.2, depth=0.11, lights=(2, 1), transom=None, fw=0.075, w=0.04, out=0.012,
          strings=(), extra=more)


def altan():
    """Blocks since 1950 and those of Ørestad: pale brick, tall glazed doors, steel balconies with plate fronts."""
    wall = m_brick('wall', (216, 204, 184), mortar=(0.62, 0.59, 0.54), tint=0.9, brick=(0.24, 0.067), var=0.12)
    edge, frame = m_plain('edge', (92, 96, 98), rough=0.5, metal=0.4, noise=0.04), m_plain('frame', (62, 66, 68), rough=0.5, noise=0.0)
    plate, wood = m_plain('plate', (150, 168, 172), rough=0.15, noise=0.05), m_corrugated('wood', (150, 106, 70), period=0.14, tint=0.1, rough=0.8, metal=0.0)

    def more(ox, z, fh, holes):
        box(holes[0][1] + 0.05, holes[1][0] - 0.05, 0.004, 0.02, z + 0.88, z + 2.32, wood)
        box(ox + 0.35, holes[1][1] + 0.1, -0.022, 0.0, z + 2.36, z + 2.46, edge)
    flats(144, wall, edge, frame, [(0.45, 1.7, 2), (2.85, 0.9, 1)], (4.6, 3.2), front_mat=plate, inner=wall, projecting=True, deep=1.15, extra=more)


def timber():
    """Half timber of Odense, Aarhus and Ribe: tarred or painted posts, two rows of small panels, no long braces."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (240, 234, 218), dirt=0.16)
    oak, frame = m_plain('oak', (66, 52, 46), rough=0.9, tint=0.2, noise=0.2), m_plain('frame', (244, 243, 236), noise=0.0)
    gl = glass(145)

    def b(ox, oz):
        rnd = random.Random(145)
        n = 8
        s = W / n
        holes = holes_of(ox, oz, fh, [(i * s + 0.1, s - 0.2) for i in (1, 2, 5, 6)], 1.0, 2.1)
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for h in holes:
            reveal(*h, 0.05, frame)
            window(*h, pick(gl, rnd), frame, depth=0.05, mullions=(2, 3), fw=0.05)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.13, 0.0, z - 0.02, z + 0.2, oak)
            box(ox, ox + W, -0.115, 0.0, z + fh - 0.36, z + fh - 0.22, oak)
            for zz, o in ((z + 0.84, 0.052), (z + 2.12, 0.054)):
                box(ox, ox + W, -o, 0.0, zz, zz + 0.12, oak)
            for i in range(n):
                x = ox + i * s
                box(x - 0.075, x + 0.075, -0.065, 0.0, z + 0.2, z + fh - 0.36, oak)
                box(x - 0.09, x + 0.09, -0.2, 0.0, z + fh - 0.22, z + fh - 0.02, oak)
            for i, lean in ((0, 1), (7, -1), (3, -1), (4, 1)):   # short braces at the corners
                x = ox + i * s + s / 2
                a, c = x - lean * (s / 2 - 0.08), x + lean * (s / 2 - 0.08)
                prism([(a - 0.05, z + 0.2), (a + 0.05, z + 0.2), (c + 0.05, z + 0.84), (c - 0.05, z + 0.84)], -0.045, 0.0, oak)
    periodic(b)


def sandstone():
    """Ministries, museums, the theatre: grey-yellow stone, straight hoods below, pointed ones above, pilasters."""
    wall = m_stone('wall', (212, 202, 178), tint=0.6, block=(1.33, 0.56), rough=0.84, var=0.12, joint=0.012)
    trim, frame = m_plain('trim', (218, 209, 187), rough=0.82, tint=0.5, noise=0.1), m_plain('frame', (232, 230, 222), noise=0.0)
    civic(146, wall, trim, frame, lower='curve', upper='point', order='pilaster', lights=(2, 4))


def shops():
    """Street floor: large panes in painted wood on a granite base, a dark green door, a striped café awning."""
    wall = photo.plaster('wall', (222, 214, 198), dirt=0.14, tint=0.0)
    trim, wood = m_plain('trim', (232, 226, 212), rough=0.88), m_plain('wood', (36, 66, 54), rough=0.4, noise=0.05)
    white, blue, sign = m_plain('white', (236, 234, 226), rough=0.5, noise=0.02), m_plain('blue', (48, 70, 92), rough=0.4, noise=0.03), m_plain('sign', (52, 50, 48), rough=0.4, noise=0.0)
    shopfront(147, wall, trim, [(0.35, 2.1, blue, False), (4.4, 3.2, white, True)], (2.85, 1.05), wood, sign=sign, cloth=awning('cloth', (196, 182, 150)), sill=0.6)


CELLS = [
    ('denmark_blocks', blocks, 'facade', 8.4, 6.0, 2),
    ('denmark_harbour', harbour, 'facade', 8.2, 6.0, 2),
    ('denmark_villa', villa, 'facade', 8.0, 5.5, 2),
    ('denmark_altan', altan, 'facade', 8.4, 5.7, 2),
    ('denmark_timber', timber, 'facade', 8.0, 5.5, 2),
    ('denmark_sandstone', sandstone, 'facade', 8.0, 9.0, 2),
    ('denmark_shops', shops, 'ground', 8.0, 4.4, 1),
    ('denmark_pantiles', lambda: sheet(clay('tiles', pan=0.22, course_=0.32, wave=1.0, moss=0.16, seed=148)), 'roof', 5.0, 5.0, 0),
]
