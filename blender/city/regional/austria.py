"""The Austrian building set (world map: src/maps/world/city-regions.js 'austria').

Eight cells, in the order of the runtime's regional slots: the apartment house of Vienna's ring districts, the smooth
front of around 1800, the rendered house of the country, the council block of the 1920s, the farmhouse of the Alps with
its wooden upper floor, limestone for the public buildings of the Ringstrasse, a street floor and red-brown tiles.
"""
from facade_kit import Cell, box, m_plain, m_siding, m_stone, periodic, quad, reveal, wall_with_holes
import random

import photo
from italy import glass, louvres, pick, shutters, surround, window
from central import clay, course, holes_of, sheet
from north import awning, blooms, civic, flats, front, hood, shopfront


def zinshaus():
    """1860-1910: channelled below, smooth above; straight hoods and pediments, balustrades under the windows."""
    wall = photo.plaster('wall', (234, 229, 217), courses=0.47)
    trim, frame = m_plain('trim', (242, 238, 228), rough=0.86, tint=0.6, noise=0.06), m_plain('frame', (232, 230, 222), noise=0.0)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            if i < 4:                             # a balustrade in front of the parapet, a console under each hood end
                for k in range(6):
                    x = x0 + 0.02 + k * (x1 - x0 - 0.14) / 5
                    box(x, x + 0.1, -0.13, 0.0, z0 - 0.58, z0 - 0.2, trim)
                box(x0 - 0.14, x1 + 0.14, -0.15, 0.0, z0 - 0.7, z0 - 0.58, trim)
                for x in (x0 - 0.3, x1 + 0.14):
                    box(x, x + 0.16, -0.21, 0.0, z1 - 0.14, z1 + 0.23, trim)
            else:                                 # a shell over the upper windows
                for k, r in ((0, 0.3), (1, 0.2)):
                    box(c - r, c + r, -0.12 - 0.05 * k, 0.0, z1 + 0.16, z1 + 0.42 - 0.08 * k, trim)
        for k in range(14):                       # brackets of the string course
            x = ox + (k + 0.5) * Cell.W / 14
            box(x - 0.08, x + 0.08, -0.2, 0.0, oz + fh - 0.32, oz + fh - 0.12, trim)
    front(111, wall, trim, frame, [(0.55, 1.1), (2.5, 1.1), (4.75, 1.1), (6.7, 1.1)], 0.95, 3.02, w=0.17, out=0.09,
          hoods=('point', 'flat', 'flat', 'point', 'none', 'none', 'none', 'none'), extra=more,
          strings=((-0.12, 0.13, 0.26), (0.03, 0.1, 0.13)))


def baroque():
    """Around 1780: a smooth coloured front, windows nearly flush in flat frames, raised fields between them."""
    wall = photo.plaster('wall', (239, 235, 224), dirt=0.12)
    trim, frame = m_plain('trim', (245, 242, 233), rough=0.9, tint=0.3, noise=0.05), m_plain('frame', (236, 234, 226), noise=0.0)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            box(x0 - 0.02, x1 + 0.02, -0.045, 0.0, z0 - 0.66, z0 - 0.2, trim)
            if i > 3:
                box(c - 0.3, c + 0.3, -0.09, 0.0, z1 + 0.16, z1 + 0.3, trim)
            box(c - 0.1, c + 0.1, -0.1, 0.0, z1 - 0.02, z1 + 0.2, trim)
        for x in (ox, ox + Cell.W / 2):
            box(x - 0.22, x + 0.22, -0.05, 0.0, oz + 0.1, oz + Cell.H - 0.16, trim)
    front(112, wall, trim, frame, [(0.7, 1.05), (2.45, 1.05), (4.9, 1.05), (6.65, 1.05)], 0.9, 2.72, depth=0.07, lights=(2, 2),
          transom=None, w=0.13, out=0.06, hoods=('curve', 'flat', 'flat', 'curve', 'none', 'none', 'none', 'none'), extra=more)


def plain():
    """The house of villages and suburbs: scraped render, brown casements, green shutters, flowers on the sills."""
    wall = photo.plaster('wall', (238, 235, 226), dirt=0.12)
    band_, wood = m_plain('band', (246, 244, 238), rough=0.9, tint=0.15), m_plain('wood', (128, 84, 52), rough=0.6, noise=0.12)
    slats, rail = louvres('green'), m_plain('stile', (46, 70, 52), noise=0.02)
    box_, flower, leaf = m_plain('box', (98, 64, 42), rough=0.9), m_plain('flower', (172, 58, 58), rough=0.95, noise=0.5), m_plain('leaf', (70, 104, 52), rough=0.95, noise=0.4)
    pipe = m_plain('pipe', (134, 112, 96), rough=0.5, metal=0.3, noise=0.05)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            if i in (0, 3, 4, 7):
                shutters(x0 - 0.13, x1 + 0.13, z0, z1, 'open', slats, rail)
            if i > 3:
                box(x0, x1, -0.36, -0.18, z0 - 0.06, z0 + 0.14, box_)
                blooms(x0, x1, -0.2, z0 + 0.06, z0 + 0.38, leaf, flower, i)
        box(ox + 4.05, ox + 4.14, -0.15, -0.05, oz, oz + Cell.H, pipe)
    front(113, wall, band_, wood, [(0.9, 0.95), (2.75, 0.8), (4.65, 0.8), (6.3, 0.95)], 0.92, 2.3, depth=0.16, transom=None, w=0.12, out=0.035,
          strings=((-0.05, 0.14, 0.05),), extra=more)


def council():
    """Gemeindebau: rough coloured render, small three-part windows in bands, loggias with solid rounded fronts."""
    wall = photo.plaster('wall', (232, 226, 212), dirt=0.2)
    edge, frame = m_plain('edge', (238, 232, 218), rough=0.9, tint=0.5, noise=0.05), m_plain('frame', (236, 234, 226), noise=0.0)
    inner, brick = m_plain('inner', (206, 198, 182), rough=0.95, tint=0.8), m_plain('band', (166, 100, 74), rough=0.9, tint=0.1, noise=0.18)

    def more(ox, z, fh, holes):
        course(ox, z - 0.02, 0.1, 0.045, brick)
        box(holes[0][0] - 0.1, holes[-1][1] + 0.1, -0.06, 0.0, z + 0.74, z + 0.83, edge)
        box(holes[0][0] - 0.1, holes[-1][1] + 0.1, -0.055, 0.0, z + 2.36, z + 2.46, edge)
        for a, c in zip(holes, holes[1:]):
            for k in range(3):
                box(a[1] + 0.08, c[0] - 0.08, -0.035, 0.0, z + 1.0 + k * 0.44, z + 1.3 + k * 0.44, edge)
        x = ox + 6.2                              # the second skin of the loggia front, stepped like a bay
        for k, r in ((0, 1.25), (1, 0.95), (2, 0.6)):
            box(x - r, x + r, -0.3 - 0.12 * k, -0.02, z + 0.02, z + 1.0, edge)
    flats(114, wall, edge, frame, [(0.45, 0.8, 2), (1.75, 1.35, 3), (3.6, 0.45, 1)], (4.75, 2.9), front_mat=edge, inner=inner, depth=0.12, extra=more)


def alpine():
    """Tyrol and Salzburg: white render below, a dark wooden storey above, one long balcony full of geraniums."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (240, 238, 230), dirt=0.1)
    logs = m_siding('logs', (124, 82, 52), board=0.2, tint=0.35, rough=0.85, shadow=0.5)
    beam, pale = m_plain('beam', (92, 58, 36), rough=0.85, tint=0.3, noise=0.2), m_plain('pale', (238, 236, 228), rough=0.85, noise=0.03)
    slats, rail = m_siding('leaf', (72, 96, 62), board=0.09, tint=0.0, rough=0.7, shadow=0.45), m_plain('stile', (62, 84, 54), noise=0.03)
    flower, leaf = m_plain('flower', (176, 56, 58), rough=0.95, noise=0.5), m_plain('green', (68, 104, 50), rough=0.95, noise=0.4)
    gl = glass(115)

    def b(ox, oz):
        rnd = random.Random(115)
        low = [(ox + x, ox + x + 0.95, oz + 0.92, oz + 2.12) for x in (0.95, 2.6, 5.0, 6.55)]
        up = [(ox + x, ox + x + w, oz + fh + s, oz + fh + 2.15) for x, w, s in ((0.7, 0.85, 0.9), (2.35, 0.9, 0.1), (4.85, 0.9, 0.1), (6.6, 0.85, 0.9))]
        wall_with_holes(ox, ox + W, oz, oz + fh, low, wall)
        wall_with_holes(ox, ox + W, oz + fh, oz + H, up, logs)
        for i, h in enumerate(low):
            reveal(*h, 0.2, wall)
            window(*h, pick(gl, rnd), pale, depth=0.2, mullions=(2, 2), fw=0.055)
            if i in (0, 3):
                shutters(*h, 'open', slats, rail)
            box(h[0] - 0.08, h[1] + 0.08, -0.12, 0.0, h[2] - 0.07, h[2], pale)
        for h in up:
            reveal(*h, 0.1, beam)
            window(*h, pick(gl, rnd), pale, depth=0.1, mullions=(2, 2), fw=0.055)
            surround(*h, beam, w=0.11, out=0.05, sill=False)
        z = oz + fh
        box(ox, ox + W, -1.05, 0.0, z - 0.14, z + 0.02, beam)
        for k in range(8):                        # joists, and turned posts of the railing
            x = ox + (k + 0.5) * W / 8
            box(x - 0.09, x + 0.09, -1.12, 0.0, z - 0.33, z - 0.14, beam)
        n = 34
        for k in range(n):
            x = ox + (k + 0.5) * W / n
            box(x - 0.085, x + 0.085, -1.02, -0.98, z + 0.1, z + 0.86, logs)
        box(ox, ox + W, -1.08, -0.94, z + 0.86, z + 0.96, beam)
        box(ox, ox + W, -1.05, -0.95, z + 0.04, z + 0.1, beam)
        for k in range(2):
            a, c = ox + 0.3 + k * 4, ox + 3.7 + k * 4
            box(a, c, -1.34, -1.09, z + 0.68, z + 0.9, beam)
            blooms(a, c, -1.2, z + 0.58, z + 1.08, leaf, flower, k)
        for x in (0.0, W / 2):
            box(ox + x - 0.08, ox + x + 0.08, -1.1, -0.93, z, oz + H - 0.05, beam)
    periodic(b)


def ring():
    """Museums, ministries, the university: pale limestone, arches between rusticated piers, half columns above."""
    wall = m_stone('wall', (222, 214, 194), tint=0.6, block=(1.33, 0.56), rough=0.84, var=0.13, joint=0.012)
    stone, frame = m_plain('trim', (226, 219, 200), rough=0.82, tint=0.5, noise=0.1), m_plain('frame', (112, 98, 80), noise=0.0)
    civic(116, wall, stone, frame, lower='arch', upper='curve', order='column')


def shops():
    """Street floor: the black and gilt front of a coffee house, a panelled house door, a small shop with an awning."""
    wall = photo.plaster('wall', (216, 210, 196), courses=0.44, tint=0.0)
    trim, wood = m_plain('trim', (228, 223, 210), rough=0.86), m_plain('wood', (74, 50, 36), rough=0.5, noise=0.12)
    black, green, gilt = m_plain('black', (30, 30, 32), rough=0.3, noise=0.03), m_plain('green', (38, 74, 54), rough=0.4, noise=0.03), m_plain('gilt', (208, 174, 98), rough=0.4, noise=0.0)
    shopfront(117, wall, trim, [(0.35, 3.3, black, False), (6.0, 1.75, green, True)], (4.35, 1.1), wood, sign=gilt, cloth=awning('cloth', (150, 40, 44)))


CELLS = [
    ('austria_zinshaus', zinshaus, 'facade', 8.4, 7.6, 2),
    ('austria_baroque', baroque, 'facade', 8.4, 6.8, 2),
    ('austria_plain', plain, 'facade', 8.2, 5.8, 2),
    ('austria_council', council, 'facade', 8.0, 5.8, 2),
    ('austria_alpine', alpine, 'facade', 8.0, 5.4, 2),
    ('austria_ring', ring, 'facade', 8.0, 9.0, 2),
    ('austria_shops', shops, 'ground', 8.0, 4.4, 1),
    ('austria_tiles', lambda: sheet(clay('tiles', pan=0.18, course_=0.16, wave=0, moss=0.24, seed=118)), 'roof', 5.0, 5.0, 0),
]
