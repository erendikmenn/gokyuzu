"""The Spanish building set (world map: src/maps/world/city-regions.js 'spain').

Eight cells, in the order of the runtime's regional slots. Madrid's streets are tall French windows, each with its own
iron balcony, between white mouldings on ochre, salmon and grey render. Post-war quarters are red brick with green canvas
awnings and enclosed terraces. The south and La Mancha are whitewash with iron grilles. barcelona.py,
greece.py and aegean.py borrow the helpers.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone,
                        m_corrugated, m_concrete, m_glass)
import photo
from italy import arch, glass, louvres, pick, ring, surround, window
from france import guard, iron_mat

# No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).


def moulding(name='trim', value=(236, 230, 216), tint=0.15):
    return m_plain(name, value, rough=0.75, noise=0.05, tint=tint)


def rollers(colours, name='roll'):
    """Persianas: slatted roller shutters."""
    return [m_corrugated(f'{name}{i}', c, period=0.06, tint=0.0, rough=0.7, metal=0.0, axis='v') for i, c in enumerate(colours)]


def canvas(colours, name='awn', period=0.34):
    return [m_corrugated(f'{name}{i}', c, period=period, tint=0.0, rough=0.95, metal=0.0) for i, c in enumerate(colours)]


def awning(x0, x1, top, out, drop, cloth, y=0.0, hem=0.2):
    quad((x0, y, top), (x1, y, top), (x1, y - out, top - drop), (x0, y - out, top - drop), cloth)
    quad((x0, y - out, top - drop), (x1, y - out, top - drop), (x1, y - out, top - drop - hem), (x0, y - out, top - drop - hem), cloth)


def blind(x0, x1, z0, z1, drop, mat, y=0.05):
    """A roller shutter let down by a share `drop` of the opening."""
    if drop > 0:
        box(x0 + 0.01, x1 - 0.01, y, y + 0.045, z1 - drop * (z1 - z0), z1 - 0.01, mat)


def ledge(x0, x1, z, out, slab, brackets=2, thick=0.13):
    """A balcony slab on small consoles."""
    box(x0, x1, -out, 0.0, z - thick, z, slab)
    box(x0 + 0.05, x1 - 0.05, -out + 0.06, 0.0, z - thick - 0.06, z - thick, slab)
    for k in range(brackets):
        x = x0 + 0.16 + k * (x1 - x0 - 0.46) / max(1, brackets - 1)
        box(x, x + 0.14, -out * 0.72, 0.0, z - thick - 0.36, z - thick - 0.06, slab)


def pots_on(x0, n, step, z, y, pot, leaf):
    for k in range(n):
        x = x0 + k * step
        box(x, x + 0.2, y, y + 0.19, z, z + 0.2, pot)
        box(x - 0.05, x + 0.25, y - 0.03, y + 0.22, z + 0.2, z + 0.44, leaf)


def terracotta():
    return m_plain('pot', (160, 88, 58), rough=0.9)


def leaves():
    return m_plain('leaf', (72, 100, 48), rough=0.95, noise=0.4)


def madrid():
    """1860-1920, Salamanca, Chamberí, Gran Vía's side streets: French windows in a strict grid, every one with a balcony."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (230, 224, 212)), moulding()
    frame, iron = m_plain('frame', (214, 206, 190), noise=0.0), iron_mat()
    roll = rollers([(196, 186, 162), (128, 92, 62), (92, 108, 88)])
    gl = glass(71)
    drops = [0.0, 0.55, 0.2, 1.0, 0.3, 0.0, 0.8, 0.15]

    def b(ox, oz):
        rnd = random.Random(71)
        n = 4
        pitch = W / n
        holes = [(ox + (i + 0.5) * pitch - 0.52, ox + (i + 0.5) * pitch + 0.52, oz + f * fh + 0.16, oz + f * fh + 2.72) for f in range(2) for i in range(n)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.24, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.24, mullions=(2, 1), transom=0.76)
            blind(x0, x1, z0, z1, drops[i], roll[i % 3], y=0.1)
            surround(x0, x1, z0, z1, trim, w=0.15, out=0.06, sill=False)
            c = (x0 + x1) / 2
            if i < n:
                box(x0 - 0.27, x1 + 0.27, -0.2, 0.0, z1 + 0.27, z1 + 0.37, trim)
                box(c - 0.16, c + 0.16, -0.13, 0.0, z1 + 0.02, z1 + 0.27, trim)
            ledge(x0 - 0.3, x1 + 0.3, z0 - 0.03, 0.5, trim)
            guard(x0 - 0.28, x1 + 0.28, z0 - 0.03, -0.47, iron, h=0.95)
            for x in (x0 - 0.27, x1 + 0.25):
                box(x, x + 0.022, -0.44, -0.01, z0 + 0.88, z0 + 0.93, iron)
        box(ox, ox + W, -0.11, 0.0, oz + fh - 0.02, oz + fh + 0.1, trim)
    periodic(b)


def old_plaster():
    """The old quarters of Madrid, Toledo, Seville, Valencia: plain render, a balcony beside smaller windows, rolled blinds."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (231, 225, 213), dirt=0.19), moulding(tint=0.3)
    frame, iron = m_plain('frame', (112, 78, 52), rough=0.6, noise=0.05), iron_mat()
    straw = m_corrugated('straw', (188, 160, 104), period=0.05, tint=0.0, rough=0.95, metal=0.0, axis='v')
    slats = louvres('brown')
    pot, leaf = terracotta(), leaves()
    pipe = m_plain('pipe', (120, 112, 100), rough=0.5, metal=0.3)
    gl = glass(72)

    def b(ox, oz):
        rnd = random.Random(72)
        for f in range(2):
            z = oz + f * fh
            doors = [(ox + 0.75, ox + 1.7), (ox + 4.65, ox + 5.6)]
            wins = [(ox + 2.45, ox + 3.25), (ox + 6.3, ox + 7.1)]
            holes = [(a, c, z + 0.14, z + 2.45) for a, c in doors] + [(a, c, z + 1.05, z + 2.4) for a, c in wins]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, (x0, x1, z0, z1) in enumerate(holes):
                reveal(x0, x1, z0, z1, 0.22, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.22, mullions=(2, 1), transom=0.72, fw=0.06)
                surround(x0, x1, z0, z1, trim, w=0.11, out=0.03, sill=i > 1)
                if i < 2:
                    ledge(x0 - 0.28, x1 + 0.28, z0 - 0.02, 0.42, trim)
                    guard(x0 - 0.26, x1 + 0.26, z0 - 0.02, -0.39, iron, h=0.98)
                    if (i + f) % 2:
                        # An esparto blind hangs over the rail.
                        quad((x0 + 0.02, -0.02, z1 - 0.06), (x1 - 0.02, -0.02, z1 - 0.06), (x1 - 0.02, -0.43, z0 + 0.98), (x0 + 0.02, -0.43, z0 + 0.98), straw)
                    else:
                        pots_on(x0 - 0.16, 4, 0.33, z0 - 0.02, -0.33, pot, leaf)
                elif (i + f) % 2:
                    box(x0 + 0.02, (x0 + x1) / 2 - 0.01, 0.03, 0.08, z0 + 0.02, z1 - 0.02, slats)
                    box((x0 + x1) / 2 + 0.01, x1 - 0.02, 0.032, 0.082, z0 + 0.02, z1 - 0.02, slats)
        box(ox + 3.78, ox + 3.87, -0.12, -0.03, oz, oz + H, pipe)
        box(ox, ox + W, -0.05, 0.0, oz + H - 0.1, oz + H + 0.02, trim)
    periodic(b)


def brick():
    """Madrid between 1945 and 1985: red facing brick, terraces with bar railings, green awnings, white roller boxes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_brick('wall', (184, 112, 82), mortar=(0.52, 0.44, 0.37), tint=0.7, brick=(0.25, 0.066), var=0.2)
    slab, frame = m_concrete('slab', (212, 206, 194), tint=0.1, joints=None), m_plain('frame', (232, 232, 228), noise=0.0)
    inner = photo.plaster('inner', (222, 214, 198), tint=0.2)
    roll, cloth = rollers([(222, 218, 206), (176, 150, 116)]), canvas([(38, 92, 62), (46, 104, 70)])
    iron, leaf, pot = m_plain('iron', (70, 74, 74), rough=0.5, metal=0.5, noise=0.0), leaves(), terracotta()
    gl = glass(73)

    def b(ox, oz):
        rnd = random.Random(73)
        for f in range(2):
            z = oz + f * fh
            log = (ox + 0.35, ox + 3.65, z + 0.12, z + 2.72)
            wins = [(ox + 4.5, ox + 5.8, z + 0.95, z + 2.35), (ox + 6.45, ox + 7.55, z + 0.95, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], wall)
            x0, x1, z0, z1 = log
            reveal(x0, x1, z0, z1, 1.1, inner)
            door = (x0 + 0.5, x0 + 2.6, z0, z0 + 2.15)
            wall_with_holes(x0, x1, z0, z1, [door], inner, y=1.1)
            window(*door, pick(gl, rnd), frame, depth=0.1, y=1.1, mullions=(2, 1), fw=0.07)
            blind(*door, [0.4, 0.12][f], roll[f], y=1.12)
            if f:
                box(x0, x1, -0.04, 0.08, z0, z0 + 0.42, wall)
            for k in range(23):
                x = x0 + 0.05 + k * (x1 - x0 - 0.1) / 22
                box(x - 0.012, x + 0.012, 0.0, 0.025, z0 + (0.42 if f else 0.0), z0 + 0.98, iron)
            box(x0, x1, -0.012, 0.045, z0 + 0.97, z0 + 1.03, iron)
            awning(x0 + 0.05, x1 - 0.05, z1 - 0.03, 0.95, 0.75 if f else 1.05, cloth[f], y=-0.01)
            if not f:
                pots_on(x0 + 0.3, 4, 0.7, z0, 0.12, pot, leaf)
            for i, (a, c, lo, hi) in enumerate(wins):
                reveal(a, c, lo, hi, 0.14, wall)
                window(a, c, lo, hi, pick(gl, rnd), frame, depth=0.14, mullions=(2, 1), sill=slab, fw=0.07)
                blind(a, c, lo, hi, [0.25, 0.9, 0.6, 0.15][2 * f + i], roll[(f + i) % 2], y=0.03)
            box(ox, ox + W, -0.07, 0.0, z - 0.1, z + 0.09, slab)
    periodic(b)


def slab_flats():
    """1960s-90s: render or pale tile, a full-width terrace on each floor, some glazed in with aluminium."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (232, 228, 219)), m_plain('slab', (226, 221, 209), rough=0.85, tint=0.35)
    frame, alu = m_plain('frame', (234, 234, 230), noise=0.0), m_plain('alu', (188, 192, 192), rough=0.4, metal=0.3, noise=0.0)
    roll, cloth = rollers([(224, 220, 208), (168, 140, 106)]), canvas([(186, 122, 54), (44, 98, 68), (206, 194, 160)])
    iron = m_plain('iron', (96, 100, 100), rough=0.5, metal=0.5, noise=0.0)
    gl = glass(74)

    def b(ox, oz):
        rnd = random.Random(74)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.5, ox + 2.3, z + 0.12, z + 2.4), (ox + 2.75, ox + 3.65, z + 0.95, z + 2.4),
                     (ox + 4.4, ox + 6.2, z + 0.12, z + 2.4), (ox + 6.7, ox + 7.6, z + 0.95, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, wall)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(2, 1), fw=0.06)
                blind(*h, [0.2, 0.7, 0.5, 0.1, 0.35, 0.15, 0.25, 1.0][4 * f + i], roll[(i + f) % 2], y=0.04)
            for i, (x0, x1) in enumerate(((ox + 0.12, ox + 3.86), (ox + 4.12, ox + 7.88))):
                box(x0, x1, -1.2, 0.0, z - 0.13, z + 0.08, slab)
                if i == f:       # one terrace in four is glazed in
                    box(x0, x1, -1.2, -1.1, z + 0.08, z + 0.95, wall)
                    for k in range(4):
                        a = x0 + 0.04 + k * (x1 - x0 - 0.04) / 4
                        c = a + (x1 - x0 - 0.2) / 4
                        quad((a, -1.12, z + 1.0), (c, -1.12, z + 1.0), (c, -1.12, z + 2.72), (a, -1.12, z + 2.72), pick(gl, rnd))
                        box(a - 0.04, a + 0.03, -1.19, -1.1, z + 0.95, z + 2.75, alu)
                    box(x1 - 0.07, x1, -1.19, -1.1, z + 0.95, z + 2.75, alu)
                    box(x0, x1, -1.21, -1.09, z + 0.95, z + 1.02, alu)
                    box(x0, x1, -1.208, -1.092, z + 2.7, z + fh - 0.13, alu)
                else:
                    for k in range(27):
                        x = x0 + 0.03 + k * (x1 - x0 - 0.06) / 26
                        box(x - 0.012, x + 0.012, -1.17, -1.145, z + 0.08, z + 1.02, iron)
                    box(x0, x1, -1.19, -1.125, z + 1.0, z + 1.06, iron)
                    awning(x0 + 0.1, x0 + 2.4, z + 2.85, 1.25, 0.8, cloth[(f + 2 * i) % 3])
    periodic(b)


def white_house():
    """Pueblos blancos, Córdoba, La Mancha: limewash, a coloured skirting of the frames, bowed iron grilles, geraniums."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (240, 238, 231), dirt=0.08), m_plain('band', (206, 164, 92), rough=0.85, noise=0.07)
    frame, iron = m_plain('frame', (98, 66, 44), rough=0.6, noise=0.05), iron_mat()
    slats, pot, leaf = louvres('green'), terracotta(), leaves()
    flower = m_plain('flower', (186, 48, 52), rough=0.9, noise=0.4)
    gl = glass(75)

    def b(ox, oz):
        rnd = random.Random(75)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.95, ox + 1.95, z + (0.14 if f else 0.8), z + 2.4), (ox + 2.75, ox + 3.35, z + 1.3, z + 2.2),
                     (ox + 4.85, ox + 5.85, z + 0.8, z + 2.4), (ox + 6.6, ox + 7.2, z + 1.3, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, (x0, x1, z0, z1) in enumerate(holes):
                reveal(x0, x1, z0, z1, 0.26, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.26, mullions=(2, 1), fw=0.06)
                if i % 2:
                    continue
                surround(x0, x1, z0, z1, trim, w=0.12, out=0.025, sill=False)
                if i == 0 and f:
                    ledge(x0 - 0.35, x1 + 0.35, z0 - 0.02, 0.45, wall)
                    guard(x0 - 0.33, x1 + 0.33, z0 - 0.02, -0.42, iron, h=0.98)
                    pots_on(x0 - 0.2, 4, 0.4, z0 - 0.02, -0.36, pot, leaf)
                    continue
                # Reja: a cage of bars standing off the wall, on a sill with pots.
                box(x0 - 0.18, x1 + 0.18, -0.32, 0.0, z0 - 0.13, z0 - 0.03, wall)
                box(x0 - 0.18, x1 + 0.18, -0.3, 0.0, z1 + 0.13, z1 + 0.22, wall)
                for k in range(9):
                    x = x0 - 0.14 + k * (x1 - x0 + 0.28) / 8
                    box(x - 0.011, x + 0.011, -0.27, -0.245, z0 - 0.03, z1 + 0.13, iron)
                for t in (0.3, 0.7):
                    q = z0 + t * (z1 - z0)
                    box(x0 - 0.15, x1 + 0.15, -0.28, -0.24, q, q + 0.03, iron)
                for k in range(3):
                    x = x0 + 0.02 + k * 0.36
                    box(x, x + 0.18, -0.22, -0.04, z0 - 0.03, z0 + 0.14, pot)
                    box(x - 0.04, x + 0.22, -0.23, -0.02, z0 + 0.14, z0 + 0.27, leaf)
                    box(x + 0.0, x + 0.18, -0.238, -0.05, z0 + 0.27, z0 + 0.36, flower)
        box(ox, ox + W, -0.06, 0.0, oz + H - 0.12, oz + H + 0.03, wall)
    periodic(b)


def granite():
    """Ministries, palaces, churches and banks: granite rustication below, pale Colmenar stone, pediments, giant pilasters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (224, 217, 201), tint=0.4, block=(1.33, 0.56), rough=0.8, var=0.09, joint=0.012)
    stone, frame = m_plain('stone', (230, 224, 210), rough=0.8, noise=0.07, tint=0.3), m_plain('frame', (232, 230, 222), noise=0.0)
    iron = iron_mat()
    gl = glass(76)

    def b(ox, oz):
        rnd = random.Random(76)
        holes = [(ox + 1.3 + i * 4, ox + 2.7 + i * 4, oz + f * fh + 0.85, oz + f * fh + 3.5) for f in range(2) for i in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            reveal(x0, x1, z0, z1, 0.4, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.4, mullions=(2, 3))
            surround(x0, x1, z0, z1, stone, w=0.2, out=0.12, sill=False)
            top = z1 + 0.2
            box(x0 - 0.4, x1 + 0.4, -0.32, 0.0, top + 0.08, top + 0.19, stone)
            if i % 2:
                prism([(x0 - 0.4, top + 0.19), (x1 + 0.4, top + 0.19), (c, top + 0.6)], -0.29, 0.0, stone)
            else:
                prism([(x0 - 0.4, top + 0.19), (x1 + 0.4, top + 0.19), (x1 + 0.1, top + 0.4), (c, top + 0.5), (x0 - 0.1, top + 0.4)], -0.29, 0.0, stone)
            ledge(x0 - 0.36, x1 + 0.36, z0 - 0.02, 0.45, stone)
            guard(x0 - 0.33, x1 + 0.33, z0 - 0.02, -0.41, iron, h=0.8)
        for x in (ox, ox + W / 2):
            box(x - 0.36, x + 0.36, -0.22, 0.0, oz, oz + H, stone)
            box(x - 0.26, x + 0.26, -0.27, 0.0, oz + 0.6, oz + H - 0.7, stone)
            box(x - 0.47, x + 0.47, -0.37, 0.0, oz + H - 0.6, oz + H - 0.3, stone)
            box(x - 0.45, x + 0.45, -0.34, 0.0, oz + 0.12, oz + 0.5, stone)
        box(ox, ox + W, -0.4, 0.0, oz + H - 0.2, oz + H + 0.08, stone)
        box(ox, ox + W, -0.13, 0.0, oz + fh - 0.12, oz + fh + 0.06, stone)
    periodic(b)


def storefronts(seed, wall, trim, timber, colours, awning_colour, arched=True):
    """A street floor: a bar in painted timber, a house door, a shop with an awning. Also used by barcelona.py."""
    W, H = Cell.W, Cell.H
    paint = [m_plain(f'front{i}', c, rough=0.45, noise=0.05) for i, c in enumerate(colours)]
    cloth, gilt = canvas([awning_colour], period=0.4), m_plain('gilt', (216, 196, 138), rough=0.4, noise=0.0)
    steel = m_corrugated('steel', (150, 152, 150), period=0.09, tint=0.0, rough=0.5, metal=0.4, axis='v')
    lit = [m_glass(f'shop{i}', seed * 10 + i, style='plain', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate([(0.2, 0.15, 0.08), (0.16, 0.14, 0.11)])]

    def b(ox, oz):
        top = oz + 3.1
        shops = [(ox + 0.3, ox + 3.3), (ox + 5.9, ox + 7.7)]
        gate = (ox + 4.3, ox + 5.45, oz + 0.02, oz + 3.45)
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, top) for a, c in shops] + [gate], wall)
        x0, x1, z0, z1 = gate
        reveal(x0, x1, z0, z1, 0.38, trim)
        quad((x0, 0.38, z0), (x1, 0.38, z0), (x1, 0.38, z1), (x0, 0.38, z1), timber)
        for k in range(2):
            for j in range(3):
                a = x0 + 0.09 + k * 0.53
                box(a, a + 0.43, 0.32, 0.375, z0 + 0.15 + j * 0.9, z0 + 0.92 + j * 0.9, timber)
        if arched:
            r = (x1 - x0) / 2
            arch(x0, x1, z1 - r, wall, 0.38)
            ring(x0, x1, z1 - r, trim, w=0.2, out=0.1)
        for a in (x0 - 0.2, x1):
            box(a, a + 0.2, -0.1, 0.0, oz, z1 - ((x1 - x0) / 2 if arched else -0.2), trim)
        for i, (a, c) in enumerate(shops):
            m = paint[i]
            reveal(a, c, oz + 0.02, top, 0.3, m)
            window(a, c, oz + 0.55, oz + 2.5, lit[i], m, depth=0.3, mullions=(4 if i == 0 else 2, 1), transom=0.8, fw=0.08)
            box(a, c, 0.12, 0.26, oz + 0.02, oz + 0.55, m)
            box(a - 0.04, c + 0.04, -0.12, 0.0, oz + 2.5, top + 0.06, m)
            t = (c - a) * 0.62
            k = round(t / 0.21)
            for j in range(k):
                if j % 7 != 4:
                    x = (a + c) / 2 - t / 2 + j * 0.21
                    box(x, x + 0.13, -0.137, -0.12, oz + 2.68, oz + 2.92, gilt)
            for x in (a - 0.15, c):
                box(x, x + 0.15, -0.09, 0.0, oz, oz + 2.5, m)
        a, c = shops[1]
        awning(a - 0.08, c + 0.08, oz + 3.5, 1.2, 0.72, cloth[0], y=-0.02)
        a, c = shops[0]
        box(c - 0.72, c - 0.08, 0.2, 0.25, oz + 0.56, oz + 2.48, steel)
        box(ox, ox + W, -0.17, 0.0, oz + H - 0.32, oz + H - 0.06, trim)
    periodic(b)


def shops():
    storefronts(77, photo.plaster('wall', (218, 208, 190), dirt=0.22, tint=0.0), moulding(value=(214, 208, 196), tint=0.0),
                m_plain('timber', (88, 54, 34), rough=0.55, noise=0.12), [(116, 34, 32), (30, 58, 50)], (44, 98, 66))


def clay_roof():
    """Teja árabe: the CC0 roof of the Italian set. The tints are drier and paler."""
    W, H = Cell.W, Cell.H
    m = photo.tiles('teja')
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('spain_madrid', madrid, 'facade', 8.8, 7.2, 2),
    ('spain_old_plaster', old_plaster, 'facade', 7.8, 6.4, 2),
    ('spain_brick', brick, 'facade', 8.0, 6.0, 2),
    ('spain_slab', slab_flats, 'facade', 8.0, 6.2, 2),
    ('spain_white', white_house, 'facade', 7.8, 6.0, 2),
    ('spain_granite', granite, 'facade', 8.0, 9.0, 2),
    ('spain_shops', shops, 'ground', 8.0, 4.4, 1),
    ('spain_teja', clay_roof, 'roof', 5.0, 5.0, 0),
]
