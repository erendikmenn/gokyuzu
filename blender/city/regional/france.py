"""The French building set (world map: src/maps/world/city-regions.js 'france'): Paris and the north.

Eight cells, in the order of the runtime's regional slots. The limestone, plaster and render are nearly white with a
full tint mask: the cream, honey and grey of a street come from the vertex tint. French windows reach the floor and
have an iron guard; the principal storey of a Haussmann block has one balcony along the whole front.
"""
import random

from facade_kit import (Cell, Mat, _math, _mul_color, band, stripes, srgb, pnoise, box, quad, wall_with_holes, reveal,
                        periodic, m_plain, m_brick, m_stone, m_siding, m_corrugated, m_concrete, m_glass)
import photo
from italy import arch, glass, pick, ring, shutters, surround, window

# No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).


def limestone(name='lime', tint=1.0, value=(232, 226, 212), noise=0.06):
    return m_plain(name, value, rough=0.8, tint=tint, noise=noise)


def iron_mat():
    return m_plain('iron', (34, 36, 40), rough=0.5, metal=0.5, noise=0.0)


def guard(x0, x1, z, y, iron, h=0.95, step=0.13):
    """Cast iron: uprights, a rail, and a band of ornament between two thin bars."""
    n = max(2, round((x1 - x0) / step))
    for k in range(n + 1):
        x = x0 + 0.015 + k * (x1 - x0 - 0.03) / n
        box(x - 0.014, x + 0.014, y, y + 0.03, z, z + h, iron)
    box(x0, x1, y - 0.02, y + 0.04, z + h - 0.03, z + h + 0.03, iron)
    box(x0, x1, y - 0.006, y + 0.036, z + 0.06, z + 0.1, iron)
    box(x0, x1, y - 0.008, y + 0.038, z + h - 0.24, z + h - 0.2, iron)
    for k in range(n):
        x = x0 + 0.015 + (k + 0.5) * (x1 - x0 - 0.03) / n
        box(x - 0.045, x + 0.045, y - 0.01, y + 0.02, z + 0.34, z + 0.5, iron)


def french(x0, x1, z0, z1, pane, frame, depth):
    """A pair of tall leaves with a fixed light over them."""
    window(x0, x1, z0, z1, pane, frame, depth=depth, fw=0.07, mullions=(2, 1), transom=0.76)


def haussmann():
    """1853-1914: dressed limestone, four windows to a repeat, a balcony along one storey, brackets, single guards above."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (232, 226, 212), tint=1.0, block=(1.2, 0.425), rough=0.8, var=0.06, joint=0.009)
    stone, frame, iron = limestone(), m_plain('frame', (226, 224, 214), noise=0.0), iron_mat()
    blind = m_siding('blind', (206, 202, 190), board=0.085, tint=0.0, rough=0.65, shadow=0.4)
    gl = glass(51)

    def b(ox, oz):
        rnd = random.Random(51)
        holes = [(ox + 0.65 + i * 2.4, ox + 1.75 + i * 2.4, oz + f * fh + 0.2, oz + f * fh + 2.55) for f in range(2) for i in range(4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            f = i // 4
            reveal(x0, x1, z0, z1, 0.32, stone)
            french(x0, x1, z0, z1, pick(gl, rnd), frame, 0.32)
            if i in (2, 5):   # folded metal blinds, closed
                box(x0 + 0.02, x1 - 0.02, 0.06, 0.1, z0 + 0.02, z1 - 0.02, blind)
            surround(x0, x1, z0, z1, stone, w=0.17, out=0.09, sill=False, head=0.13 if f == 0 else 0.0)
            c = (x0 + x1) / 2
            if f:
                box(c - 0.13, c + 0.13, -0.2, 0.0, z1 - 0.04, z1 + 0.36, stone)
                box(x0 - 0.1, x1 + 0.1, -0.3, 0.0, z0 - 0.13, z0 - 0.01, stone)
                guard(x0 - 0.06, x1 + 0.06, z0, -0.27, iron)
        # Flat piers between the pairs of windows run through both storeys.
        for x in (ox + 0.02, ox + W / 2):
            box(x - 0.22, x + 0.22, -0.07, 0.0, oz + 0.12, oz + H - 0.4, stone)
            box(x - 0.3, x + 0.3, -0.16, 0.0, oz + H - 0.52, oz + H - 0.26, stone)
        # The balcony of the principal storey on scrolled brackets.
        box(ox, ox + W, -0.85, 0.0, oz - 0.06, oz + 0.12, stone)
        box(ox, ox + W, -0.7, 0.0, oz - 0.15, oz - 0.06, stone)
        for i in range(4):
            for x in (ox + 0.42 + i * 2.4, ox + 1.76 + i * 2.4):
                box(x, x + 0.22, -0.62, 0.0, oz - 0.45, oz - 0.15, stone)
                box(x + 0.02, x + 0.2, -0.3, 0.0, oz - 0.7, oz - 0.45, stone)
        guard(ox, ox + W, oz + 0.12, -0.82, iron, h=1.0)
        box(ox, ox + W, -0.14, 0.0, oz + fh - 0.14, oz + fh + 0.02, stone)
    periodic(b)


def old_paris():
    """The street before Haussmann, and the whole north outside the boulevards: plaster over rubble, narrow windows
    of unequal state, white louvred shutters, a thin guard bar, a cast iron downpipe."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (232, 228, 218), dirt=0.2), limestone(tint=0.9)
    frame, iron = m_plain('frame', (222, 220, 212), noise=0.0), iron_mat()
    slats = m_siding('pers', (198, 200, 196), board=0.085, tint=0.0, rough=0.65, shadow=0.5)
    rail = m_plain('stile', (188, 190, 186), noise=0.02)
    pipe = m_plain('pipe', (110, 112, 112), rough=0.5, metal=0.3, noise=0.05)
    leaf = m_plain('leaf', (72, 98, 50), rough=0.95, noise=0.4)
    gl = glass(52)
    states = ['open', 'half', 'open', 'closed', 'open', 'open', 'closed', 'open']

    def b(ox, oz):
        rnd = random.Random(52)
        holes = [(ox + 0.6 + i * 2.2, ox + 1.6 + i * 2.2, oz + f * fh + 0.62, oz + f * fh + 2.5) for f in range(2) for i in range(4)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.2, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.2, mullions=(2, 3), fw=0.055)
            shutters(x0, x1, z0, z1, states[i], slats, rail)
            box(x0 - 0.08, x1 + 0.08, -0.12, 0.0, z0 - 0.1, z0, stone)
            for z in (z0 + 0.12, z0 + 0.36):
                box(x0, x1, -0.06, -0.035, z, z + 0.03, iron)
            for k in range(9):
                x = x0 + 0.04 + k * (x1 - x0 - 0.08) / 8
                box(x - 0.01, x + 0.01, -0.055, -0.04, z0 + 0.12, z0 + 0.36, iron)
            if i in (1, 6):
                box(x0 + 0.05, x1 - 0.05, -0.2, -0.07, z0 + 0.02, z0 + 0.28, leaf)
        for f in range(2):
            box(ox, ox + W, -0.07, 0.0, oz + f * fh - 0.06, oz + f * fh + 0.1, stone)
        box(ox + 4.3, ox + 4.38, -0.16, -0.05, oz, oz + H, pipe)
    periodic(b)


def brick_blocks():
    """The red belt of public housing on the ring boulevards (1920s-30s), and the brick towns of the north:
    red and buff brick, concrete lintels, small balconies."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (188, 116, 88), mortar=(0.5, 0.45, 0.4), tint=0.5, brick=(0.235, 0.07), var=0.22)
    buff = m_brick('buff', (214, 188, 146), mortar=(0.55, 0.52, 0.46), tint=0.4, brick=(0.235, 0.07), var=0.12)
    slab, frame = m_plain('slab', (220, 212, 196), rough=0.85, tint=0.3, noise=0.08), m_plain('frame', (230, 228, 220), noise=0.0)
    blind = m_corrugated('blind', (206, 202, 190), period=0.06, tint=0.0, rough=0.7, metal=0.0, axis='v')
    iron = iron_mat()
    gl = glass(53)

    def b(ox, oz):
        rnd = random.Random(53)
        holes = []
        for f in range(2):
            z = oz + f * fh
            holes += [(ox + 0.55, ox + 1.95, z + 0.85, z + 2.45), (ox + 2.6, ox + 3.9, z + 0.12, z + 2.45),
                      (ox + 4.95, ox + 6.35, z + 0.85, z + 2.45), (ox + 7.05, ox + 8.25, z + 0.85, z + 2.45)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, brick)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            door = i % 4 == 1
            reveal(x0, x1, z0, z1, 0.2, buff)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.2, mullions=(3 if i % 4 in (0, 2) else 2, 1), transom=0.74)
            drop = [0.0, 0.3, 0.0, 1.0, 0.45, 0.0, 0.2, 0.0][i]
            if drop:
                box(x0, x1, 0.06, 0.11, z1 - drop * (z1 - z0), z1, blind)
            box(x0 - 0.12, x1 + 0.12, -0.05, 0.0, z1, z1 + 0.26, slab)
            if door:
                box(x0 - 0.35, x1 + 0.35, -0.8, 0.0, z0 - 0.17, z0 - 0.01, slab)
                guard(x0 - 0.33, x1 + 0.33, z0, -0.78, iron, h=0.98)
            else:
                box(x0 - 0.1, x1 + 0.1, -0.12, 0.0, z0 - 0.12, z0, slab)
                # Buff panels under the windows, set a little forward.
                box(x0, x1, -0.03, 0.0, z0 - 0.62, z0 - 0.2, buff)
        for f in range(2):
            box(ox, ox + W, -0.045, 0.0, oz + f * fh - 0.32, oz + f * fh - 0.14, buff)
    periodic(b)


def slab_blocks():
    """Grands ensembles and everything after 1955: precast panels, strips of windows with shutters boxes, loggias."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    panel = m_concrete('wall', (226, 222, 212), tint=1.0, joints=(4.0, 3.0), joint_dark=0.7, stains=0.14)
    inner, edge = m_plain('inner', (206, 202, 192), rough=0.9, tint=0.6, noise=0.08), m_plain('edge', (228, 226, 218), rough=0.85, tint=0.4)
    frame = m_plain('frame', (232, 232, 228), noise=0.0)
    blind = m_corrugated('blind', (222, 220, 212), period=0.055, tint=0.0, rough=0.7, metal=0.0, axis='v')
    glassy = m_plain('screen', (108, 128, 138), rough=0.25, noise=0.05)
    iron = m_plain('iron', (96, 100, 104), rough=0.5, metal=0.5, noise=0.0)
    gl = glass(54)

    def b(ox, oz):
        rnd = random.Random(54)
        for f in range(2):
            z = oz + f * fh
            log = (ox + 0.35, ox + 3.65, z + 0.16, z + 2.75)
            wins = [(ox + 4.4, ox + 5.9, z + 0.95, z + 2.4), (ox + 6.35, ox + 7.7, z + 0.95, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], panel)
            x0, x1, z0, z1 = log
            reveal(x0, x1, z0, z1, 1.1, inner)
            bay = (x0 + 0.25, x0 + 2.35, z0, z0 + 2.2)
            wall_with_holes(x0, x1, z0, z1, [bay], inner, y=1.1)
            window(*bay, pick(gl, rnd), frame, depth=0.08, y=1.1, mullions=(2, 1))
            box(bay[0], bay[1], 1.02, 1.09, bay[3] - (0.25 if f else 1.1), bay[3], blind)
            box(x0, x1, 0.0, 0.03, z0 + 0.1, z0 + 0.86, glassy)
            for k in range(4):
                x = x0 + k * (x1 - x0 - 0.05) / 3
                box(x, x + 0.05, -0.04, 0.05, z0, z0 + 1.0, iron)
            box(x0, x1, -0.05, 0.06, z0 + 0.98, z0 + 1.05, iron)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.14, edge)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.14, mullions=(2, 1))
                box(x0, x1, 0.02, 0.08, z1 - [0.22, 0.7, 1.45, 0.22][2 * f + i], z1, blind)
                box(x0 - 0.05, x1 + 0.05, -0.08, 0.0, z0 - 0.08, z0, edge)
            box(ox, ox + W, -0.05, 0.0, z - 0.1, z + 0.1, edge)
    periodic(b)


def thirties():
    """Interwar flats and small town houses: smooth pale render, wide windows in dark steel, rounded iron, a string
    course under every sill."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (234, 230, 220), dirt=0.13), limestone(tint=0.8)
    frame, iron = m_plain('frame', (84, 88, 90), rough=0.5, noise=0.0), iron_mat()
    blind = m_corrugated('blind', (188, 176, 150), period=0.06, tint=0.0, rough=0.7, metal=0.0, axis='v')
    gl = glass(55)

    def b(ox, oz):
        rnd = random.Random(55)
        holes = []
        for f in range(2):
            z = oz + f * fh
            holes += [(ox + 0.55, ox + 3.25, z + 0.95, z + 2.5), (ox + 4.55, ox + 5.75, z + 0.15, z + 2.5), (ox + 6.35, ox + 7.55, z + 0.95, z + 2.5)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.2, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.2, mullions=(4 if i % 3 == 0 else 2, 1), transom=0.7)
            drop = [0.0, 1.0, 0.4, 0.3, 0.0, 0.0][i]
            if drop:
                box(x0, x1, 0.06, 0.11, z1 - drop * (z1 - z0), z1, blind)
            if i % 3 == 1:
                box(x0 - 0.5, x1 + 0.5, -0.75, 0.0, z0 - 0.2, z0 - 0.01, stone)
                for h in (0.2, 0.4, 0.6, 0.8, 1.0):
                    box(x0 - 0.48, x1 + 0.48, -0.73, -0.69, z0 + h - 0.02, z0 + h + 0.02, iron)
                for x in (x0 - 0.48, (x0 + x1) / 2 - 0.02, x1 + 0.44):
                    box(x, x + 0.04, -0.735, -0.685, z0, z0 + 1.0, iron)
        for f in range(2):
            z = oz + f * fh
            for a, c in ((ox, ox + 4.05), (ox + 6.25, ox + W)):
                box(a, c, -0.09, 0.0, z + 0.82, z + 0.94, stone)
            box(ox, ox + 4.05, -0.05, 0.0, z + 2.52, z + 2.66, stone)
    periodic(b)


def civic():
    """Town halls, ministries, schools: limestone with channelled piers, round heads below, tall framed windows above."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (228, 220, 202), tint=0.6, block=(1.33, 0.5), rough=0.8, var=0.07)
    stone, frame = limestone(tint=0.5, value=(230, 222, 204)), m_plain('frame', (196, 194, 184), noise=0.0)
    gl = glass(56)

    def b(ox, oz):
        rnd = random.Random(56)
        holes = [(ox + 1.2 + i * 4, ox + 2.8 + i * 4, oz + f * fh + 0.75, oz + f * fh + 3.75) for f in range(2) for i in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.42, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.42, mullions=(2, 5), fw=0.06)
            c = (x0 + x1) / 2
            if i < 2:
                arch(x0, x1, z1 - 0.8, wall, 0.42)
                ring(x0, x1, z1 - 0.8, stone, w=0.24, out=0.1)
                box(c - 0.17, c + 0.17, -0.22, 0.0, z1 - 0.03, z1 + 0.42, stone)
                box(x0 - 0.2, x1 + 0.2, -0.16, 0.0, z0 - 0.16, z0, stone)
            else:
                surround(x0, x1, z0, z1, stone, w=0.2, out=0.1, head=0.16)
                # Balusters below the windows of the principal floor.
                for k in range(9):
                    x = x0 + k * (x1 - x0 - 0.1) / 8
                    box(x, x + 0.1, -0.14, 0.0, z0 - 0.6, z0 - 0.13, stone)
        for x in (ox, ox + W / 2):
            for k in range(8):      # channelled blocks on the lower storey
                box(x - 0.42, x + 0.42, -0.14, 0.0, oz + 0.3 + k * 0.48, oz + 0.72 + k * 0.48, stone)
            box(x - 0.34, x + 0.34, -0.17, 0.0, oz + fh + 0.34, oz + H - 0.62, stone)
            box(x - 0.44, x + 0.44, -0.26, 0.0, oz + H - 0.62, oz + H - 0.34, stone)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.36, 0.0, z - 0.12, z + 0.08, stone)
            box(ox, ox + W, -0.24, 0.0, z + 0.08, z + 0.24, stone)
    periodic(b)


def shops():
    """Street floor: a café front under its awning, a carriage door, a painted timber shop front."""
    W, H = Cell.W, Cell.H
    wall = m_stone('wall', (224, 216, 200), tint=0.0, block=(1.2, 0.44), rough=0.82, var=0.07, joint=0.02)
    stone = limestone(tint=0.0, value=(226, 218, 200))
    door, dark = m_plain('door', (58, 84, 74), rough=0.45, noise=0.08), m_plain('dark', (40, 38, 38), rough=0.4, noise=0.0)
    paint = [m_plain('front0', (112, 34, 34), rough=0.4, noise=0.04), m_plain('front1', (38, 60, 92), rough=0.4, noise=0.04)]
    cloth = m_corrugated('awning', (150, 36, 34), period=0.4, tint=0.0, rough=0.95, metal=0.0)
    gilt = m_plain('gilt', (206, 172, 98), rough=0.4, noise=0.0)
    lit = [m_glass(f'shop{i}', 560 + i, style='plain', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate([(0.24, 0.17, 0.09), (0.15, 0.13, 0.11), (0.2, 0.16, 0.1)])]

    def b(ox, oz):
        top = oz + 3.3
        bays = [(ox + 0.3, ox + 3.7, 0), (ox + 6.1, ox + 7.75, 1)]
        gate = (ox + 4.3, ox + 5.6, oz + 0.02, oz + 3.2)
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, top) for a, c, _ in bays] + [gate], wall)
        x0, x1, z0, z1 = gate
        reveal(x0, x1, z0, z1, 0.4, stone)
        quad((x0, 0.4, z0), (x1, 0.4, z0), (x1, 0.4, z1), (x0, 0.4, z1), door)
        for k in range(2):
            for j, (lo, hi) in enumerate(((0.15, 0.85), (1.0, 2.2), (2.35, 3.0))):
                a = x0 + 0.09 + k * 0.6
                box(a, a + 0.52, 0.34, 0.4, z0 + lo, z0 + hi, door)
        surround(x0, x1, z0, z1, stone, w=0.2, out=0.12, sill=False, head=0.14)
        for a, c, i in bays:
            m, n = paint[i], 4 if i == 0 else 2
            reveal(a, c, oz + 0.02, top, 0.3, m)
            window(a, c, oz + 0.55, oz + 2.65, lit[i], m, depth=0.3, mullions=(n, 1), transom=0.82, fw=0.08)
            box(a, c, 0.14, 0.26, oz + 0.02, oz + 0.55, m)
            box(a - 0.12, c + 0.12, -0.14, 0.0, oz + 2.65, top, m)
            box(a - 0.17, c + 0.17, -0.22, 0.0, top, top + 0.12, m)
            box(a + 0.5, c - 0.5, -0.155, -0.14, oz + 2.86, oz + 3.08, gilt)
            for x in (a - 0.12, c):
                box(x, x + 0.12, -0.1, 0.0, oz, oz + 2.65, m)
            box((a + c) / 2 - 0.45, (a + c) / 2 + 0.45, 0.2, 0.28, oz + 0.02, oz + 0.62, dark)
        a, c = ox + 0.1, ox + 3.9
        quad((a, -0.16, oz + 2.8), (c, -0.16, oz + 2.8), (c, -1.4, oz + 2.32), (a, -1.4, oz + 2.32), cloth)
        quad((a, -1.4, oz + 2.32), (c, -1.4, oz + 2.32), (c, -1.4, oz + 2.12), (a, -1.4, oz + 2.12), cloth)
        for a, c in ((ox, ox + 0.18), (ox + 3.82, ox + 4.1), (ox + 5.8, ox + 5.98), (ox + 7.87, ox + W)):
            box(a, c, -0.06, 0.0, oz, oz + 0.7, stone)
        box(ox, ox + W, -0.2, 0.0, oz + H - 0.32, oz + H - 0.06, stone)
    periodic(b)


def zinc():
    """Standing seams every 0.6 m up the slope, a drip across every sheet, chalky grey with darker runs."""
    m = Mat('zinc', tint=1.0, rough=0.5, metal=0.35)
    nt = m.nt
    seam = band(nt, stripes(nt, 0.625, 'u'), 0.0, 0.09)
    drip = band(nt, stripes(nt, 2.5, 'v'), 0.0, 0.03)
    runs = pnoise(nt, scale=1.4, detail=5, rough=0.6, seed=57, stretch=(2.2, 0.35))
    patch = pnoise(nt, scale=0.6, detail=3, rough=0.5, seed=58)
    f = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY_ADD', runs, 0.3, 0.82), _math(nt, 'MULTIPLY_ADD', patch, 0.3, 0.85))
    shade = band(nt, stripes(nt, 0.625, 'u'), 0.09, 0.17)
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', shade, -0.42, 1.0))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', drip, -0.4, 1.0))
    m.color = _mul_color(nt, srgb((178, 184, 190)), f)
    m.height, m.bump_strength, m.bump_distance = _math(nt, 'ADD', seam, _math(nt, 'MULTIPLY', drip, 0.4)), 0.7, 0.03
    m.finish()
    W, H = Cell.W, Cell.H
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('france_haussmann', haussmann, 'facade', 9.6, 6.8, 2),
    ('france_old_plaster', old_paris, 'facade', 8.8, 6.0, 2),
    ('france_brick', brick_blocks, 'facade', 8.8, 6.2, 2),
    ('france_slab', slab_blocks, 'facade', 8.0, 6.0, 2),
    ('france_thirties', thirties, 'facade', 8.0, 6.4, 2),
    ('france_civic', civic, 'facade', 8.0, 9.0, 2),
    ('france_shops', shops, 'ground', 8.0, 4.4, 1),
    ('france_zinc', zinc, 'roof', 5.0, 5.0, 0),
]
