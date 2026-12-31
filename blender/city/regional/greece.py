"""The Greek building set (world map: src/maps/world/city-regions.js 'greece').

Eight cells, in the order of the runtime's regional slots. Athens is one kind of building nine times out of ten: the
polykatoikia, five or six pale floors behind continuous balconies with canvas blinds. Between them stand neoclassical
houses in ochre and rose with marble dressings, and houses with painted shutters in the towns and on the islands.
aegean.py has the white Cyclades.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_stone, m_corrugated,
                        m_glass)
import photo
from italy import glass, louvres, pick, shutters, surround, window
from france import guard, iron_mat
from spain import awning, blind, canvas, leaves, ledge, pots_on, rollers, terracotta

# No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).


def marble(name='marble', tint=0.1):
    return m_plain(name, (238, 234, 224), rough=0.6, noise=0.05, tint=tint)


def bars(x0, x1, y, z, iron, h=0.95, step=0.13):
    n = max(2, round((x1 - x0) / step))
    for k in range(n + 1):
        x = x0 + 0.015 + k * (x1 - x0 - 0.03) / n
        box(x - 0.011, x + 0.011, y, y + 0.022, z, z + h, iron)
    box(x0, x1, y - 0.015, y + 0.04, z + h - 0.02, z + h + 0.035, iron)
    box(x0, x1, y - 0.006, y + 0.03, z + 0.07, z + 0.1, iron)


def polykatoikia():
    """1958-80: a slab right across the front, bar railings, sliding doors under canvas, plants on every floor."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (234, 230, 221), dirt=0.16), m_plain('slab', (232, 228, 218), rough=0.85, tint=0.4)
    frame = m_plain('frame', (232, 232, 227), noise=0.0)
    roll = rollers([(232, 228, 216), (176, 152, 120), (120, 136, 116)])
    cloth = canvas([(214, 200, 166), (52, 100, 82), (206, 150, 74), (70, 106, 146)])
    iron, leaf, pot = m_plain('iron', (112, 116, 116), rough=0.5, metal=0.4, noise=0.0), leaves(), terracotta()
    gl = glass(91)

    def b(ox, oz):
        rnd = random.Random(91)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.55, ox + 2.25, z + 0.12, z + 2.35), (ox + 2.8, ox + 3.6, z + 0.12, z + 2.35),
                     (ox + 4.5, ox + 6.2, z + 0.12, z + 2.35), (ox + 6.75, ox + 7.55, z + 0.95, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, wall)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(2 if i % 2 == 0 else 1, 1), fw=0.06)
                blind(*h, [0.2, 0.65, 0.0, 0.4, 0.5, 0.1, 0.3, 1.0][4 * f + i], roll[(i + f) % 3], y=0.04)
            box(ox, ox + W, -1.25, 0.0, z - 0.14, z + 0.07, slab)
            bars(ox + 0.06, ox + 3.96, -1.2, z + 0.07, iron)
            bars(ox + 4.04, ox + 7.94, -1.196, z + 0.07, iron)
            # The wall between two flats.
            box(ox + 3.97, ox + 4.03, -1.17, 0.0, z + 0.07, z + 1.75, slab)
            box(ox - 0.03, ox + 0.03, -1.17, 0.0, z + 0.07, z + 1.75, slab)
            for j, (a, c, d) in enumerate((((ox + 0.2, ox + 2.7, 0.95), (ox + 4.2, ox + 5.9, 0.55)), ((ox + 0.2, ox + 1.9, 0.6), (ox + 4.25, ox + 7.75, 1.0)))[f]):
                awning(a, c, z + 2.78, 1.24, d, cloth[(2 * f + j) % 4])
            pots_on(ox + (2.8 if f else 6.3), 3, 0.42, z + 0.07, -1.1, pot, leaf)
            a = ox + (0.5 if f else 4.4)
            box(a, a + 0.5, -1.08, -0.72, z + 0.07, z + 1.25, leaf)
    periodic(b)


def interwar():
    """1930-55, Kypseli, Kolonaki, Thessaloniki's sea front: bay windows, solid parapets with a pipe rail, wooden blinds."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (230, 224, 212), dirt=0.2), m_plain('trim', (226, 220, 206), rough=0.85, tint=0.5)
    frame, iron = m_plain('frame', (122, 98, 74), rough=0.6, noise=0.05), m_plain('iron', (60, 66, 66), rough=0.5, metal=0.5, noise=0.0)
    slats, stile = louvres('grey'), m_plain('stile', (112, 110, 100), noise=0.02)
    cloth, leaf = canvas([(208, 192, 152), (64, 104, 84)]), leaves()
    gl = glass(92)

    def b(ox, oz):
        rnd = random.Random(92)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 4.75, ox + 6.05, z + 0.13, z + 2.45), (ox + 6.7, ox + 7.35, z + 1.0, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            # A closed bay, one storey over the other.
            x0, x1, y = ox + 0.45, ox + 3.5, -0.75
            lights = [(x0 + 0.3, x0 + 1.35, z + 0.95, z + 2.45), (x0 + 1.7, x0 + 2.75, z + 0.95, z + 2.45)]
            wall_with_holes(x0, x1, z, z + fh, lights, wall, y=y)
            for x in (x0, x1):
                quad((x, y, z), (x, 0, z), (x, 0, z + fh), (x, y, z + fh), wall)
            for i, h in enumerate(lights):
                window(*h, pick(gl, rnd), frame, depth=0.12, y=y, mullions=(2, 1), transom=0.74, fw=0.06)
                blind(*h, [0.0, 0.5, 0.8, 0.2][2 * f + i], slats, y=y + 0.03)
            box(x0 - 0.05, x1 + 0.05, y - 0.07, 0.0, z + 0.78, z + 0.91, trim)
            box(x0 - 0.05, x1 + 0.05, y - 0.06, 0.0, z + 2.5, z + 2.6, trim)
            for i, h in enumerate(holes):
                reveal(*h, 0.2, wall)
                window(*h, pick(gl, rnd), frame, depth=0.2, mullions=(2, 1), fw=0.06)
                if i == 0 and f == 0:
                    shutters(*h, 'half', slats, stile)
            a, c = ox + 3.52, ox + 7.62
            box(a, c, -0.95, 0.0, z - 0.13, z + 0.08, trim)
            box(a, c, -0.94, -0.83, z + 0.08, z + 0.72, wall)
            box(a, c, -0.98, -0.8, z + 0.72, z + 0.79, trim)
            for t in (0.89, 1.0):
                box(a, c, -0.9, -0.87, z + t, z + t + 0.035, iron)
            if f:
                awning(a + 0.4, c - 0.5, z + 2.8, 0.95, 0.6, cloth[0])
            else:
                box(c - 0.75, c - 0.25, -0.79, -0.4, z + 0.5, z + 1.2, leaf)
    periodic(b)


def neoclassical():
    """1840-1920, Plaka, Ermoupoli, Nafplio, Patras: painted plaster, marble balconies on consoles, pilasters, shutters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (232, 225, 212)), marble()
    frame, iron = m_plain('frame', (236, 232, 222), noise=0.0), iron_mat()
    slats = louvres('green')
    stile = m_plain('stile', (60, 72, 56), noise=0.02)
    gl = glass(93)

    def b(ox, oz):
        rnd = random.Random(93)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + x, ox + x + 1.05, z + (0.16 if i % 2 == f else 0.85), z + 2.75) for i, x in enumerate((0.9, 4.75))]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, (x0, x1, z0, z1) in enumerate(holes):
                c = (x0 + x1) / 2
                reveal(x0, x1, z0, z1, 0.24, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.24, mullions=(2, 1), transom=0.7, fw=0.06)
                shutters(x0, x1, z0, z1, ('open', 'closed', 'half', 'open')[2 * f + i], slats, stile)
                top = z1 + 0.06
                box(x0 - 0.2, x1 + 0.2, -0.06, 0.0, top, top + 0.2, stone)
                box(x0 - 0.36, x1 + 0.36, -0.28, 0.0, top + 0.2, top + 0.31, stone)
                prism([(x0 - 0.36, top + 0.31), (x1 + 0.36, top + 0.31), (c, top + 0.6)], -0.25, 0.0, stone)
                if i % 2 == f:
                    ledge(x0 - 0.75, x1 + 0.75, z0 - 0.02, 0.8, stone, brackets=3, thick=0.12)
                    guard(x0 - 0.71, x1 + 0.71, z0 - 0.02, -0.76, iron, h=0.96)
                else:
                    box(x0 - 0.16, x1 + 0.16, -0.17, 0.0, z0 - 0.12, z0, stone)
        for x in (ox + W / 2 - 0.02, ox + W - 0.02):
            box(x - 0.2, x + 0.2, -0.07, 0.0, oz + 0.35, oz + H - 0.4, stone)
            box(x - 0.27, x + 0.27, -0.14, 0.0, oz + H - 0.4, oz + H - 0.18, stone)
            box(x - 0.25, x + 0.25, -0.12, 0.0, oz + 0.12, oz + 0.35, stone)
        box(ox, ox + W, -0.2, 0.0, oz + H - 0.12, oz + H + 0.07, stone)
        box(ox, ox + W, -0.05, 0.0, oz + fh - 0.1, oz + fh + 0.03, stone)
    periodic(b)


def modern():
    """After 1985: smooth render in two tones, deep balconies with glass or plain fronts, French sliding doors."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (236, 232, 223), dirt=0.08), m_plain('slab', (240, 238, 232), rough=0.8, tint=0.1)
    tone = photo.plaster('tone', (196, 176, 152), dirt=0.08, tint=0.8)
    frame = m_plain('frame', (108, 110, 110), rough=0.5, noise=0.0)
    roll, cloth = rollers([(208, 204, 194), (140, 138, 132)]), canvas([(212, 206, 190), (150, 146, 136)])
    pane, rail = m_plain('pane', (158, 178, 180), rough=0.15, noise=0.03), m_plain('rail', (168, 172, 172), rough=0.35, metal=0.5, noise=0.0)
    leaf = leaves()
    gl = glass(94)

    def b(ox, oz):
        rnd = random.Random(94)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 3.2, z + 0.12, z + 2.45)]
            flat = [(ox + 4.6, ox + 5.7, z + 0.95, z + 2.45), (ox + 6.35, ox + 7.45, z + 0.95, z + 2.45)]
            wall_with_holes(ox, ox + W / 2, z, z + fh, holes, wall)
            wall_with_holes(ox + W / 2, ox + W, z, z + fh, flat, tone)
            for i, h in enumerate(holes + flat):
                reveal(*h, 0.18, wall if i == 0 else tone)
                window(*h, pick(gl, rnd), frame, depth=0.18, mullions=(3 if i == 0 else 2, 1), fw=0.055, sill=slab if i else None)
                blind(*h, [0.2, 0.45, 0.9, 0.0, 0.15, 0.6][3 * f + i], roll[(i + f) % 2], y=0.05)
            x0, x1 = ox + 0.1, ox + 3.9
            box(x0, x1, -1.4, 0.0, z - 0.16, z + 0.08, slab)
            if f:
                box(x0, x1, -1.4, -1.28, z + 0.08, z + 0.98, slab)
                box(x0 + 0.2, x0 + 1.4, -1.24, -0.95, z + 0.9, z + 1.25, leaf)
            else:
                for k in range(3):
                    a = x0 + 0.03 + k * 1.26
                    box(a + 0.02, a + 1.2, -1.36, -1.34, z + 0.14, z + 0.96, pane)
                box(x0, x1, -1.38, -1.32, z + 0.98, z + 1.03, rail)
            awning(x0 + 0.2, x1 - (0.2 if f else 1.4), z + 2.82, 1.3, 0.5, cloth[f], hem=0.14)
    periodic(b)


def house():
    """Town and island houses, villages of the mainland: plain walls, blue, green or brown shutters, a slim balcony."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (238, 234, 225), dirt=0.12), marble(tint=0.3)
    frame, iron = m_plain('frame', (232, 230, 222), noise=0.0), m_plain('iron', (58, 78, 96), rough=0.5, metal=0.3, noise=0.0)
    slats, stile = [louvres('green'), louvres('brown')], [m_plain('stile0', (44, 68, 50), noise=0.02), m_plain('stile1', (82, 56, 40), noise=0.02)]
    leaf, pot = leaves(), terracotta()
    bloom = m_plain('bougainvillea', (168, 52, 112), rough=0.95, noise=0.4)
    gl = glass(95)

    def b(ox, oz):
        rnd = random.Random(95)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 1.1, ox + 2.15, z + (0.14 if f else 0.9), z + 2.3), (ox + 4.95, ox + 6.0, z + (0.9 if f else 0.1), z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, (x0, x1, z0, z1) in enumerate(holes):
                reveal(x0, x1, z0, z1, 0.22, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.22, mullions=(2, 1), transom=0.7, fw=0.055)
                shutters(x0, x1, z0, z1, ('open', 'half', 'open', 'closed')[2 * f + i], slats[i], stile[i])
                box(x0 - 0.1, x1 + 0.1, -0.05, 0.0, z1, z1 + 0.12, trim)
                if i == 0 and f:
                    ledge(x0 - 0.8, x1 + 0.8, z0 - 0.02, 0.85, trim, brackets=3, thick=0.1)
                    guard(x0 - 0.77, x1 + 0.77, z0 - 0.02, -0.8, iron, h=0.95, step=0.15)
                    pots_on(x0 - 0.6, 3, 0.36, z0 - 0.02, -0.7, pot, leaf)
                else:
                    box(x0 - 0.14, x1 + 0.14, -0.12, 0.0, z0 - 0.1, z0, trim)
        for k in range(7):
            x = ox + 6.85 + 0.09 * (k % 3)
            box(x - 0.12 * (k % 2), x + 0.5 + 0.1 * (k % 4), -0.16 - 0.013 * k, 0.0, oz + 0.1 + k * 0.42, oz + 0.58 + k * 0.42, bloom if k % 3 == 1 else leaf)
        box(ox, ox + W, -0.07, 0.0, oz + H - 0.12, oz + H + 0.02, trim)
    periodic(b)


def academy():
    """Universities, banks, ministries, churches: Pentelic marble, Ionic half columns, tall framed windows."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (230, 223, 206), tint=0.4, block=(1.33, 0.5), rough=0.75, var=0.07, joint=0.01)
    stone, frame = m_plain('stone', (238, 232, 218), rough=0.65, noise=0.06, tint=0.2), m_plain('frame', (106, 78, 54), rough=0.6, noise=0.0)
    gold = m_plain('gold', (196, 158, 92), rough=0.6, noise=0.06)
    gl = glass(96)

    def b(ox, oz):
        rnd = random.Random(96)
        for f in range(2):
            z = oz + f * fh
            for h in range(2):
                x0, x1, z0, z1 = ox + 1.25 + h * 4, ox + 2.75 + h * 4, z + 0.75, z + 3.4
                wall_with_holes(ox + h * 4, ox + h * 4 + 4, z, z + fh, [(x0, x1, z0, z1)], wall)
                reveal(x0, x1, z0, z1, 0.4, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.4, mullions=(2, 3))
                surround(x0, x1, z0, z1, stone, w=0.2, out=0.1, sill=True)
                top = z1 + 0.2
                box(x0 - 0.38, x1 + 0.38, -0.3, 0.0, top + 0.06, top + 0.18, stone)
                if h == f:
                    prism([(x0 - 0.38, top + 0.18), (x1 + 0.38, top + 0.18), ((x0 + x1) / 2, top + 0.56)], -0.27, 0.0, stone)
        for x in (ox, ox + W / 2):
            for w, out in ((0.36, 0.14), (0.28, 0.27), (0.16, 0.33)):
                box(x - w, x + w, -out, 0.0, oz + 0.5, oz + H - 1.0, stone)
            for s in (-1, 1):        # the volutes
                box(x + s * 0.34 - 0.15, x + s * 0.34 + 0.15, -0.36, 0.0, oz + H - 1.0, oz + H - 0.72, stone)
            box(x - 0.5, x + 0.5, -0.38, 0.0, oz + H - 0.72, oz + H - 0.62, stone)
            box(x - 0.45, x + 0.45, -0.35, 0.0, oz + 0.14, oz + 0.5, stone)
        box(ox, ox + W, -0.31, 0.0, oz + H - 0.62, oz + H - 0.42, stone)
        for k in range(20):
            x = ox + 0.1 + k * 0.4
            box(x, x + 0.2, -0.35, -0.3, oz + H - 0.4, oz + H - 0.24, gold)
        box(ox, ox + W, -0.32, 0.0, oz + H - 0.42, oz + H - 0.22, stone)
        box(ox, ox + W, -0.48, 0.0, oz + H - 0.22, oz + H + 0.06, stone)
        box(ox, ox + W, -0.12, 0.0, oz + fh - 0.12, oz + fh + 0.05, stone)
    periodic(b)


def arcade():
    """The stoa under the flats: square posts, shop windows in its shade, a kiosk's canvas, signs, a glazed house door."""
    W, H = Cell.W, Cell.H
    wall, post = photo.plaster('wall', (214, 208, 196), dirt=0.24, tint=0.0), m_stone('post', (206, 200, 188), tint=0.0, block=(1.0, 0.55), rough=0.6, var=0.08)
    alu, dark = m_plain('alu', (172, 176, 176), rough=0.35, metal=0.5, noise=0.0), m_plain('dark', (44, 42, 40), rough=0.5, noise=0.05)
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.0) for i, c in enumerate([(36, 88, 146), (190, 52, 44), (232, 228, 216)])]
    steel = m_corrugated('steel', (148, 150, 146), period=0.1, tint=0.0, rough=0.5, metal=0.4, axis='v')
    cloth = canvas([(58, 104, 82)], period=0.4)
    lit = [m_glass(f'shop{i}', 970 + i, style='plain', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate([(0.2, 0.17, 0.12), (0.15, 0.16, 0.16), (0.22, 0.16, 0.08)])]

    def b(ox, oz):
        top = oz + 3.35
        wall_with_holes(ox, ox + W, oz, oz + H, [(ox + 0.35, ox + 3.8, oz + 0.02, top), (ox + 4.2, ox + 7.65, oz + 0.02, top)], wall)
        for h, (a, c) in enumerate(((ox + 0.35, ox + 3.8), (ox + 4.2, ox + 7.65))):
            reveal(a, c, oz + 0.02, top, 1.1, wall)
            if h == 0:
                window(a, a + 2.3, oz + 0.02, oz + 2.7, lit[0], alu, depth=0.05, y=1.02, mullions=(3, 1), transom=0.82, fw=0.07)
                quad((a + 2.3, 1.07, oz), (c, 1.07, oz), (c, 1.07, oz + 2.7), (a + 2.3, 1.07, oz + 2.7), lit[1])
                for k in range(3):
                    x = a + 2.34 + k * 0.52
                    box(x, x + 0.06, 0.99, 1.06, oz + 0.02, oz + 2.7, dark)
            else:
                quad((a, 1.04, oz), (a + 1.5, 1.04, oz), (a + 1.5, 1.04, oz + 2.7), (a, 1.04, oz + 2.7), steel)
                window(a + 1.55, c, oz + 0.02, oz + 2.7, lit[2], dark, depth=0.05, y=1.02, mullions=(2, 1), transom=0.8, fw=0.07)
            box(a, c, 0.9, 1.08, oz + 2.7, top, signs[2] if h else signs[0])
            t = 1.9
            for j in range(9):
                if j != 4:
                    x = (a + c) / 2 - t / 2 + j * 0.22
                    box(x, x + 0.14, 0.88, 0.905, oz + 2.88, oz + 3.14, signs[1] if h else signs[2])
        for x in (ox, ox + W / 2):
            box(x - 0.31, x + 0.31, -0.07, 0.0, oz, top + 0.12, post)
        awning(ox + 4.35, ox + 7.5, oz + 3.62, 1.05, 0.62, cloth[0], y=-0.02)
        box(ox, ox + W, -0.13, 0.0, oz + H - 0.3, oz + H - 0.05, wall)
    periodic(b)


def clay_roof():
    """Byzantine tiles: the CC0 roof of the Italian set. The tints are paler and more orange."""
    W, H = Cell.W, Cell.H
    m = photo.tiles('keramidi')
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('greece_polykatoikia', polykatoikia, 'facade', 8.0, 6.0, 2),
    ('greece_interwar', interwar, 'facade', 7.8, 6.2, 2),
    ('greece_neoclassical', neoclassical, 'facade', 7.7, 7.0, 2),
    ('greece_modern', modern, 'facade', 8.0, 6.2, 2),
    ('greece_house', house, 'facade', 7.7, 5.6, 2),
    ('greece_academy', academy, 'facade', 8.0, 9.0, 2),
    ('greece_arcade', arcade, 'ground', 8.0, 4.4, 1),
    ('greece_tiles', clay_roof, 'roof', 5.0, 5.0, 0),
]
