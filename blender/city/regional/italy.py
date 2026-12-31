"""The Italian building set (world map: src/maps/world/city-regions.js 'italy').

Eight cells, in the order of the runtime's regional slots. The walls are nearly white with a full tint mask: the ochre,
terracotta and cream of a street come from the vertex tint. Windows are tall (1.0-1.2 x 2.0-2.3 m) with travertine
surrounds and louvred green or brown shutters; post-war blocks have continuous balconies, roller shutters and awnings.
"""
import math
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain,
                        m_brick, m_stone, m_siding, m_corrugated, m_concrete, m_glass)

import photo

# No two boxes here share a front face: coplanar faces render as black squares in the occlusion pass.


def glass(seed, n=8, **kw):
    return [m_glass(f'g{i}', seed * 100 + i, **kw) for i in range(n)]


def pick(items, rnd):
    return items[rnd.randrange(len(items))]


def travertine(name='trav', tint=0.12, **kw):
    return m_plain(name, (222, 210, 186), rough=0.78, noise=0.07, tint=tint, **kw)


def louvres(kind):
    """Old green, faded green-grey and brown paint; the slats are a bump and a shadow line."""
    colours = {'green': (52, 78, 58), 'sage': (104, 120, 98), 'brown': (92, 62, 44), 'grey': (128, 126, 116)}
    return m_siding('pers_' + kind, colours[kind], board=0.085, tint=0.0, rough=0.65, shadow=0.55)


def shutters(x0, x1, z0, z1, state, mat, frame):
    """A pair of louvred leaves: folded back on the wall, ajar or closed."""
    half = (x1 - x0) / 2
    if state == 'closed':
        for a in (x0, x0 + half):
            box(a + 0.015, a + half - 0.015, 0.02, 0.07, z0 + 0.03, z1 - 0.02, mat)
        return
    for left in (True, False):
        if state == 'half' and not left:
            box(x0 + half + 0.015, x1 - 0.015, 0.02, 0.07, z0 + 0.03, z1 - 0.02, mat)
            continue
        a, b = (x0 - half - 0.03, x0 - 0.03) if left else (x1 + 0.03, x1 + half + 0.03)
        box(a, b, -0.075, -0.025, z0 + 0.03, z1 - 0.02, mat)
        # Stiles and the middle rail hold the louvres.
        for x in (a, b - 0.055):
            box(x, x + 0.055, -0.09, -0.025, z0 + 0.03, z1 - 0.02, frame)
        for z in (z0 + 0.03, (z0 + z1) / 2, z1 - 0.09):
            box(a, b, -0.088, -0.025, z, z + 0.06, frame)


def window(x0, x1, z0, z1, pane, frame, depth=0.14, fw=0.05, mullions=(1, 1), transom=None, sill=None, y=0.0):
    """facade_kit.window with butted joints."""
    g = y + depth
    quad((x0, g, z0), (x1, g, z0), (x1, g, z1), (x0, g, z1), pane)
    for z in (z0, z1 - fw):
        box(x0, x1, g - 0.05, g - 0.005, z, z + fw, frame)
    for x in (x0, x1 - fw):
        box(x, x + fw, g - 0.048, g - 0.006, z0 + fw, z1 - fw, frame)
    for i in range(1, mullions[0]):
        x = x0 + (x1 - x0) * i / mullions[0]
        box(x - fw * 0.6, x + fw * 0.6, g - 0.046, g - 0.006, z0 + fw, z1 - fw, frame)
    bars = [j / mullions[1] for j in range(1, mullions[1])] + ([transom] if transom else [])
    for t in bars:
        z = z0 + (z1 - z0) * t
        box(x0 + fw, x1 - fw, g - 0.04, g - 0.007, z - fw * 0.6, z + fw * 0.6, frame)
    if sill is not None:
        box(x0 - 0.06, x1 + 0.06, y - 0.07, g - 0.05, z0 - 0.07, z0, sill)


def surround(x0, x1, z0, z1, mat, w=0.16, out=0.07, sill=True, head=0.0):
    box(x0 - w, x0, -out, 0.0, z0, z1, mat)
    box(x1, x1 + w, -out, 0.0, z0, z1, mat)
    box(x0 - w, x1 + w, -out, 0.0, z1, z1 + w, mat)
    if sill:
        box(x0 - w - 0.05, x1 + w + 0.05, -0.17, 0.0, z0 - 0.13, z0, mat)
    if head:   # a straight cornice on two small brackets
        box(x0 - w - 0.12, x1 + w + 0.12, -0.3, 0.0, z1 + w + 0.12, z1 + w + 0.12 + head, mat)
        box(x0 - w, x1 + w, -0.12, 0.0, z1 + w, z1 + w + 0.12, mat)


def arch(x0, x1, spring, wall, depth, y=0.0, steps=9):
    """Fill the corners above the springing of a rectangular opening of height spring + half width."""
    r, cx = (x1 - x0) / 2, (x0 + x1) / 2
    for s in (-1, 1):
        pts = [(cx + s * r, spring), (cx + s * r, spring + r), (cx, spring + r)]
        pts += [(cx + s * r * math.sin(t * math.pi / 2 / steps), spring + r * math.cos(t * math.pi / 2 / steps)) for t in range(1, steps)]
        prism(pts, y, y + depth, wall)


def ring(x0, x1, spring, mat, w=0.18, out=0.08, steps=16):
    """An archivolt in front of the wall."""
    r, cx = (x1 - x0) / 2, (x0 + x1) / 2
    at = lambda q, a: (cx + q * math.cos(a), spring + q * math.sin(a))
    for i in range(steps):
        a, b = math.pi * i / steps, math.pi * (i + 1) / steps
        prism([at(r, a), at(r + w, a), at(r + w, b), at(r, b)], -out, 0.0, mat)




def palazzo():
    """Renaissance / baroque city palace: tall framed windows, straight cornices, a travertine string course."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone, frame = photo.plaster('wall', (232, 226, 214)), travertine(), m_plain('frame', (196, 188, 170), noise=0.0)
    slats, rail = louvres('brown'), m_plain('stile', (84, 58, 42), noise=0.02)
    gl = glass(41)

    def b(ox, oz):
        rnd = random.Random(41)
        holes = [(ox + 1.05 + i * 3.6, ox + 2.35 + i * 3.6, oz + f * fh + 0.95, oz + f * fh + 3.05) for f in range(2) for i in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.3, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.3, mullions=(2, 1), transom=0.7)
            if i in (1, 2):
                shutters(x0, x1, z0, z1, 'closed' if i == 2 else 'half', slats, rail)
            surround(x0, x1, z0, z1, stone, w=0.2, out=0.1, head=0.13)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.13, 0.0, z + 0.02, z + 0.26, stone)
            box(ox, ox + W, -0.06, 0.0, z + 0.26, z + 0.34, stone)
    periodic(b)


def old_flats():
    """The ordinary old street house: plain plaster, green louvred shutters in every state, a balcony, a downpipe."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone, frame = photo.plaster('wall', (230, 224, 212), dirt=0.2), travertine(), m_plain('frame', (222, 216, 202), noise=0.0)
    slats, rail = louvres('green'), m_plain('stile', (46, 70, 52), noise=0.02)
    iron, pots = m_plain('iron', (38, 38, 40), rough=0.5, metal=0.6, noise=0.0), m_plain('pot', (158, 84, 54), rough=0.9)
    leaf = m_plain('leaf', (70, 98, 46), rough=0.95, noise=0.4)
    copper = m_plain('pipe', (128, 100, 78), rough=0.5, metal=0.3, noise=0.06)
    gl = glass(42)
    states = ['open', 'half', 'closed', 'open', 'closed', 'open']

    def b(ox, oz):
        # The game lights each half of a repeat as one room: no window lies across x = 0 or W / 2.
        ox += 0.6
        rnd = random.Random(42)
        holes = []
        for f in range(2):
            for i, x in enumerate((0.75, 3.3, 5.85)):
                door = f == 1 and i == 1
                holes.append((ox + x, ox + x + 1.0, oz + f * fh + (0.12 if door else 0.95), oz + f * fh + 2.6))
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            reveal(x0, x1, z0, z1, 0.2, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.2, mullions=(2, 1), transom=0.68)
            surround(x0, x1, z0, z1, stone, w=0.1, out=0.035, sill=i != 4)
            shutters(x0, x1, z0, z1, states[i], slats, rail)
        x0, x1, z = ox + 2.55, ox + 5.05, oz + fh
        box(x0, x1, -0.85, 0.0, z - 0.06, z + 0.1, stone)
        for x in (x0 + 0.2, x1 - 0.35):
            box(x, x + 0.15, -0.6, 0.0, z - 0.32, z - 0.06, stone)
        n = 19
        for k in range(n + 1):
            x = x0 + 0.03 + k * (x1 - x0 - 0.06) / n
            box(x - 0.012, x + 0.012, -0.83, -0.8, z + 0.1, z + 1.05, iron)
        box(x0, x1, -0.85, -0.79, z + 1.03, z + 1.09, iron)
        for k in range(4):
            x = x0 + 0.25 + k * 0.58
            box(x, x + 0.26, -0.78, -0.55, z + 0.1, z + 0.34, pots)
            box(x - 0.05, x + 0.33, -0.8, -0.5, z + 0.34, z + 0.6, leaf)
        box(ox + 7.44, ox + 7.52, -0.12, -0.02, oz, oz + H, copper)
    periodic(b)


def umbertino():
    """Late 19th century blocks around Prati, the Esquilino and every station quarter: rusticated plaster, pediments
    below, round heads above, small balustrades."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = photo.plaster('wall', (234, 228, 216), courses=0.42)
    stone, frame = travertine(tint=0.35), m_plain('frame', (150, 132, 108), noise=0.0)
    slats, rail = louvres('sage'), m_plain('stile', (92, 108, 88), noise=0.02)
    gl = glass(43)

    def b(ox, oz):
        rnd = random.Random(43)
        holes = []
        for f in range(2):
            for i in range(2):
                x, z = ox + 1.3 + i * 3.8, oz + f * fh
                holes.append((x, x + 1.2, z + 0.9, z + (3.05 if f == 0 else 3.2)))
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            f = i // 2
            reveal(x0, x1, z0, z1, 0.28, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.28, mullions=(2, 1), transom=0.66)
            if f:
                spring = z1 - 0.6
                arch(x0, x1, spring, wall, 0.28)
                ring(x0, x1, spring, stone)
                for a in (x0 - 0.18, x1):
                    box(a, a + 0.18, -0.08, 0.0, z0, spring, stone)
                box((x0 + x1) / 2 - 0.12, (x0 + x1) / 2 + 0.12, -0.17, 0.0, z1 - 0.02, z1 + 0.3, stone)
                box(x0 - 0.25, x1 + 0.25, -0.18, 0.0, z0 - 0.14, z0, stone)
                if i == 3:
                    shutters(x0, x1, z0, spring, 'closed', slats, rail)
            else:
                surround(x0, x1, z0, z1, stone, w=0.18, out=0.09, sill=False)
                top = z1 + 0.18
                box(x0 - 0.36, x1 + 0.36, -0.26, 0.0, top + 0.1, top + 0.2, stone)
                prism([(x0 - 0.36, top + 0.2), (x1 + 0.36, top + 0.2), ((x0 + x1) / 2, top + 0.62)], -0.24, 0.0, stone)
                # A shallow balustrade under the principal windows.
                box(x0 - 0.3, x1 + 0.3, -0.34, 0.0, z0 - 0.88, z0 - 0.72, stone)
                box(x0 - 0.3, x1 + 0.3, -0.34, 0.0, z0 - 0.12, z0, stone)
                for k in range(8):
                    x = x0 - 0.24 + k * (x1 - x0 + 0.36) / 7
                    box(x, x + 0.1, -0.3, -0.12, z0 - 0.72, z0 - 0.12, stone)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.16, 0.0, z - 0.1, z + 0.02, stone)
    periodic(b)


def balcony_flats():
    """Palazzina, 1950s-70s: full-width balconies with solid and railed fronts, roller shutters, canvas awnings."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (232, 228, 218)), m_plain('slab', (222, 216, 202), rough=0.85, tint=0.3)
    frame = m_plain('frame', (228, 226, 218), noise=0.0)
    rolls = [m_corrugated(f'roll{i}', c, period=0.06, tint=0.0, rough=0.7, metal=0.0, axis='v') for i, c in enumerate([(206, 200, 184), (150, 128, 98), (96, 112, 92)])]
    cloth = [m_corrugated(f'awn{i}', c, period=0.3, tint=0.0, rough=0.95, metal=0.0) for i, c in enumerate([(196, 96, 40), (58, 104, 74), (208, 182, 128)])]
    iron, leaf = m_plain('iron', (92, 96, 96), rough=0.5, metal=0.5, noise=0.0), m_plain('leaf', (74, 100, 50), rough=0.95, noise=0.4)
    gl = glass(44)

    def b(ox, oz):
        ox += 0.8   # as in old_flats
        rnd = random.Random(44)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.7, ox + 2.5, z + 0.15, z + 2.45), (ox + 3.3, ox + 4.3, z + 1.0, z + 2.45), (ox + 5.3, ox + 7.1, z + 0.15, z + 2.45)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, (x0, x1, z0, z1) in enumerate(holes):
                reveal(x0, x1, z0, z1, 0.18, wall)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.18, mullions=(2 if i != 1 else 1, 1))
                drop = [0.35, 1.0, 0.15, 0.6, 0.2, 1.0][3 * f + i]
                box(x0, x1, 0.05, 0.1, z1 - drop * (z1 - z0), z1, rolls[(i + f) % 3])
            # The left bay has a rendered parapet, the right one a railing. They swap on the other storey.
            for i, (x0, x1) in enumerate(((ox + 0.15, ox + 4.6), (ox + 4.75, ox + 7.85))):
                box(x0, x1, -1.25, 0.0, z - 0.09, z + 0.12, slab)
                if (i + f) % 2 == 0:
                    box(x0, x1, -1.25, -1.13, z + 0.12, z + 1.02, wall)
                    box(x0 - 0.03, x1 + 0.03, -1.29, -1.09, z + 1.02, z + 1.1, slab)
                else:
                    n = round((x1 - x0) / 0.13)
                    for k in range(n + 1):
                        x = x0 + k * (x1 - x0) / n
                        box(x - 0.013, x + 0.013, -1.22, -1.19, z + 0.12, z + 1.05, iron)
                    box(x0, x1, -1.24, -1.17, z + 1.03, z + 1.09, iron)
                    for k in range(3):
                        x = x0 + 0.3 + k * 0.75
                        box(x, x + 0.5, -1.15, -0.85, z + 0.12, z + 0.5, leaf)
            a = (f + 1) % 2
            x0, x1 = (ox + 0.4, ox + 2.9) if a else (ox + 5.0, ox + 7.5)
            c = cloth[f]
            quad((x0, 0.0, z + 2.85), (x1, 0.0, z + 2.85), (x1, -1.3, z + 2.05), (x0, -1.3, z + 2.05), c)
            quad((x0, -1.3, z + 2.05), (x1, -1.3, z + 2.05), (x1, -1.3, z + 1.88), (x0, -1.3, z + 1.88), c)
    periodic(b)


def brick_flats():
    """1960s-80s quarters: brown facing brick between exposed slabs, loggias, roller shutters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (176, 118, 84), mortar=(0.5, 0.46, 0.4), tint=0.45, brick=(0.25, 0.0665), var=0.2)
    slab, frame = m_concrete('slab', (196, 190, 176), tint=0.2, joints=None), m_plain('frame', (92, 72, 54), noise=0.0)
    inner = photo.plaster('inner', (214, 206, 190), tint=0.4)
    rolls = [m_corrugated(f'roll{i}', c, period=0.06, tint=0.0, rough=0.7, metal=0.0, axis='v') for i, c in enumerate([(196, 186, 164), (132, 100, 72)])]
    iron = m_plain('iron', (70, 62, 54), rough=0.5, metal=0.5, noise=0.0)
    gl = glass(45)

    def b(ox, oz):
        rnd = random.Random(45)
        for f in range(2):
            z = oz + f * fh
            log = (ox + 0.5, ox + 3.7, z + 0.2, z + 2.9)
            wins = [(ox + 4.5, ox + 5.7, z + 1.05, z + 2.55), (ox + 6.3, ox + 7.5, z + 1.05, z + 2.55)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], brick)
            x0, x1, z0, z1 = log
            reveal(x0, x1, z0, z1, 1.0, inner)
            wall_with_holes(x0, x1, z0, z1, [(x0 + 0.3, x0 + 2.1, z0, z0 + 2.25)], inner, y=1.0)
            window(x0 + 0.3, x0 + 2.1, z0, z0 + 2.25, pick(gl, rnd), frame, depth=0.1, y=1.0, mullions=(2, 1))
            box(x0 + 0.3, x0 + 2.1, 0.98, 1.05, z0 + (1.4 if f else 0.6), z0 + 2.25, rolls[f])
            if f:
                box(x0, x1, -0.05, 0.07, z0, z0 + 0.95, slab)
            else:
                for k in range(25):
                    x = x0 + k * (x1 - x0) / 24
                    box(x - 0.013, x + 0.013, 0.02, 0.05, z0, z0 + 0.95, iron)
            box(x0, x1, -0.06, 0.08, z0 + 0.95, z0 + 1.02, iron)
            for i, (x0, x1, z0, z1) in enumerate(wins):
                reveal(x0, x1, z0, z1, 0.16, brick)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.16, mullions=(2, 1), sill=slab)
                box(x0, x1, 0.04, 0.09, z1 - [0.3, 1.0, 1.5, 0.5][2 * f + i] * 0.99, z1, rolls[(f + i) % 2])
            box(ox, ox + W, -0.1, 0.0, z - 0.16, z + 0.16, slab)
    periodic(b)


def travertine_civic():
    """Ministries, museums and churches: travertine blocks, giant pilasters, round-headed windows."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (224, 212, 188), tint=0.3, block=(1.5, 0.6), rough=0.78, var=0.09)
    stone, frame = travertine(tint=0.2), m_plain('frame', (66, 54, 44), rough=0.5, noise=0.0)
    gl = glass(46)

    def b(ox, oz):
        rnd = random.Random(46)
        holes = [(ox + 1.25 + i * 4, ox + 2.75 + i * 4, oz + f * fh + 0.95, oz + f * fh + 3.7) for f in range(2) for i in range(2)]
        wall_with_holes(ox, ox + W, oz, oz + H, holes, wall)
        for x0, x1, z0, z1 in holes:
            reveal(x0, x1, z0, z1, 0.4, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.4, mullions=(2, 3))
            arch(x0, x1, z1 - 0.75, wall, 0.4)
            ring(x0, x1, z1 - 0.75, stone, w=0.2, out=0.1)
            box(x0 - 0.28, x1 + 0.28, -0.2, 0.0, z0 - 0.18, z0, stone)
        for i in range(2):
            x = ox + i * 4
            box(x - 0.36, x + 0.36, -0.26, 0.0, oz, oz + H, stone)
            for f in range(2):
                z = oz + f * fh
                box(x - 0.46, x + 0.46, -0.36, 0.0, z - 0.42, z - 0.1, stone)
                box(x - 0.44, x + 0.44, -0.34, 0.0, z + 0.22, z + 0.5, stone)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, -0.34, 0.0, z - 0.1, z + 0.1, stone)
            box(ox, ox + W, -0.24, 0.0, z + 0.1, z + 0.22, stone)
    periodic(b)


def shops():
    """Street floor: an arched carriage door, shop openings framed in travertine, a rolled-down shutter, awnings."""
    W, H = Cell.W, Cell.H
    wall, stone = photo.plaster('wall', (224, 216, 200), dirt=0.24), travertine()
    frame, wood = m_plain('frame', (54, 40, 30), rough=0.45, noise=0.0), m_plain('wood', (92, 58, 36), rough=0.6, noise=0.12)
    steel = m_corrugated('steel', (142, 144, 142), period=0.09, tint=0.0, rough=0.5, metal=0.4, axis='v')
    cloth = [m_corrugated(f'awn{i}', c, period=0.4, tint=0.0, rough=0.95, metal=0.0) for i, c in enumerate([(146, 40, 34), (214, 196, 156)])]
    sign = m_plain('sign', (44, 40, 36), rough=0.5, noise=0.2)
    lit = [m_glass(f'shop{i}', 460 + i, style='interior', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate([(0.2, 0.15, 0.09), (0.14, 0.12, 0.1)])]

    def b(ox, oz):
        openings = [(ox + 0.3, ox + 1.9), (ox + 4.6, ox + 6.0), (ox + 6.4, ox + 7.7)]
        gate = (ox + 2.4, ox + 4.1, oz + 0.02, oz + 3.75)
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, oz + 3.0) for a, c in openings] + [gate], wall)
        x0, x1, z0, z1 = gate
        reveal(x0, x1, z0, z1, 0.4, stone)
        quad((x0, 0.4, z0), (x1, 0.4, z0), (x1, 0.4, z1), (x0, 0.4, z1), wood)
        for k in range(2):
            for j in range(3):
                a = x0 + 0.12 + k * 0.8
                box(a, a + 0.62, 0.33, 0.4, z0 + 0.15 + j * 0.92, z0 + 0.93 + j * 0.92, wood)
        arch(x0, x1, z1 - 0.85, wall, 0.4)
        ring(x0, x1, z1 - 0.85, stone, w=0.26, out=0.12)
        for a in (x0 - 0.26, x1):
            box(a, a + 0.26, -0.12, 0.0, oz, z1 - 0.85, stone)
        for i, (a, c) in enumerate(openings):
            reveal(a, c, oz + 0.02, oz + 3.0, 0.3, stone)
            if i == 1:
                quad((a, 0.16, oz), (c, 0.16, oz), (c, 0.16, oz + 3.0), (a, 0.16, oz + 3.0), steel)
            else:
                window(a, c, oz + 0.02, oz + 3.0, lit[i // 2], frame, depth=0.3, mullions=(2, 1), transom=0.8)
                box(a, c, 0.18, 0.28, oz + 2.45, oz + 2.8, sign)
                q = cloth[i // 2]
                quad((a - 0.1, 0.0, oz + 3.25), (c + 0.1, 0.0, oz + 3.25), (c + 0.1, -1.15, oz + 2.7), (a - 0.1, -1.15, oz + 2.7), q)
                quad((a - 0.1, -1.15, oz + 2.7), (c + 0.1, -1.15, oz + 2.7), (c + 0.1, -1.15, oz + 2.5), (a - 0.1, -1.15, oz + 2.5), q)
            for x in (a - 0.16, c):
                box(x, x + 0.16, -0.05, 0.0, oz, oz + 3.0, stone)
            box(a - 0.16, c + 0.16, -0.05, 0.0, oz + 3.0, oz + 3.2, stone)
        # The plinth stops at each doorway.
        for a, c in ((ox, ox + 0.14), (ox + 2.06, x0 - 0.26), (x1 + 0.26, ox + 4.44), (ox + 6.16, ox + 6.24), (ox + 7.86, ox + W)):
            box(a, c, -0.07, 0.0, oz, oz + 0.6, stone)
        box(ox, ox + W, -0.16, 0.0, oz + H - 0.3, oz + H - 0.04, stone)
    periodic(b)


def clay_roof():
    """Coppi: the photographed CC0 roof with a slow change of age across the cell."""
    W, H = Cell.W, Cell.H
    m = photo.tiles('coppi')
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('italy_palazzo', palazzo, 'facade', 7.2, 7.6, 2),
    ('italy_old_flats', old_flats, 'facade', 7.6, 6.6, 2),
    ('italy_umbertino', umbertino, 'facade', 7.6, 8.0, 2),
    ('italy_balcony_flats', balcony_flats, 'facade', 8.0, 6.2, 2),
    ('italy_brick_flats', brick_flats, 'facade', 8.0, 6.2, 2),
    ('italy_travertine', travertine_civic, 'facade', 8.0, 9.0, 2),
    ('italy_shops', shops, 'ground', 8.0, 4.4, 1),
    ('italy_coppi', clay_roof, 'roof', 5.0, 5.0, 0),
]
