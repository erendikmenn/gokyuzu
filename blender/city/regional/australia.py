"""The building set of Australia (world map: src/maps/world/city-regions.js 'australia').

Eight cells, in the order of the runtime's regional slots: terraces behind iron lace, red-brick walk-up flats, flats of
glass and white slabs, warehouses of the boom, suburban houses of brick veneer, sandstone of the colony, shops under a
street awning, a roof of tiles or ribbed steel.
"""
import random

from facade_kit import (Cell, Mat, _math, _mul_color, pnoise, srgb, stripes, box, quad, prism, wall_with_holes, reveal,
                        periodic, m_plain, m_brick, m_stone, m_corrugated)
import photo
from africa import blind, claustra, iron
from america import letters, lit_glass, rail, sheet
from asia import sliding
from italy import arch, glass, pick, ring, surround, window
from uk import flat_arch, sash


def paint(name='white', value=(240, 238, 230), **kw):
    return m_plain(name, value, **{'rough': 0.65, 'noise': 0.05, **kw})


def party_wall(x, y, z0, z1, wall, trim):
    """The wall between two terrace houses runs out to the front of the verandah."""
    box(x - 0.13, x + 0.13, y, 0.0, z0, z1, wall)
    box(x - 0.17, x + 0.17, y - 0.03, 0.0, z1 - 0.5, z1 - 0.38, trim)
    box(x - 0.15, x + 0.15, y - 0.02, 0.0, z0 + 0.1, z0 + 0.32, trim)


def terrace():
    """Paddington, Carlton, Fitzroy, 1870-95: stucco houses of one window and a French window, each between its party
    walls, a balcony with cast-iron panels and a deep fringe of lace under a striped roof. No door: the cell repeats."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (238, 230, 210), dirt=0.16), paint('trim', (242, 238, 226), tint=0.2)
    white, metal = paint(), paint('metal', (234, 234, 226), rough=0.5)
    tiles, wood = m_plain('tiles', (150, 132, 112), rough=0.8, noise=0.1), paint('wood', (222, 216, 200))
    tin = m_corrugated('tin', (172, 174, 170), period=0.11, tint=0.0, rough=0.55, metal=0.2, axis='u')
    gl = glass(251)

    def b(ox, oz):
        rnd = random.Random(251)
        y = -1.35
        for h in range(2):
            x = ox + h * W / 2
            for f in range(2):
                z = oz + f * fh
                holes = [(x + 0.55, x + 1.55, z + 0.12, z + 2.55), (x + 2.35, x + 3.35, z + 0.12 + 0.55 * (1 - f), z + 2.55)]
                wall_with_holes(x, x + W / 2, z, z + fh, holes, wall)
                for hole in holes:
                    reveal(*hole, 0.16, wall)
                    sash(*hole, pick(gl, rnd), white, depth=0.16, panes=(2, 1))
                    surround(*hole, trim, w=0.11, out=0.04, sill=hole[2] > z + 0.4, head=0.06)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + W, y, 0.0, z - 0.1, z + 0.05, tiles)
            if f:
                # Cast panels: a close screen between two rails.
                box(ox, ox + W, y + 0.02, y + 0.07, z + 0.93, z + 0.99, metal)
                claustra(ox, ox + W, z + 0.1, z + 0.93, y + 0.0, metal, size=0.28, kind='diamond', thick=0.045)
            # Frieze and brackets of lace under each roof.
            claustra(ox, ox + W, z + fh - 0.62, z + fh - 0.16, y + 0.0, metal, size=0.22, kind='diamond', thick=0.036)
            for x in (ox + 1.95, ox + 1.95 + W / 2):
                box(x, x + 0.08, y + 0.01, y + 0.09, z + 0.05, z + fh - 0.16, metal)
                for s in (-1, 1):
                    c = x + 0.04
                    prism([(c + s * 0.04, z + fh - 0.62), (c + s * 0.04, z + fh - 1.1), (c + s * 0.17, z + fh - 0.86), (c + s * 0.5, z + fh - 0.62)], y + 0.04, y + 0.06, metal)
        quad((ox, y - 0.12, oz + H - 0.16), (ox + W, y - 0.12, oz + H - 0.16), (ox + W, y + 0.7, oz + H + 0.03), (ox, y + 0.7, oz + H + 0.03), tin)
        box(ox, ox + W, y - 0.1, y, oz + H - 0.2, oz + H - 0.1, wood)
        for x in (ox, ox + W / 2):
            party_wall(x, y - 0.06, oz, oz + H, wall, trim)
    periodic(b)


def flats():
    """The walk-up block of every suburb, 1955-80: liver-red or blond brick, white slabs, steel then aluminium windows
    in wide pairs, balconies with iron bars, a stair behind a strip of pierced brick."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (204, 160, 134), mortar=(0.66, 0.62, 0.56), tint=0.95, brick=(0.24, 0.086), var=0.22)
    slab, white, metal = m_plain('slab', (232, 228, 216), rough=0.85, noise=0.1, tint=0.05), paint(), iron((222, 220, 210))
    roll, screen = m_plain('roll', (226, 218, 200), rough=0.85, noise=0.05), m_plain('screen', (206, 170, 146), rough=0.9, noise=0.08, tint=0.6)
    dark, gl = m_plain('dark', (70, 62, 56), rough=0.9, noise=0.05), glass(252)

    def b(ox, oz):
        rnd = random.Random(252)
        for f in range(2):
            z = oz + f * fh
            log = (ox + 0.35, ox + 3.25, z + 0.1, z + 2.45)
            wins = [(ox + 4.35, ox + 6.35, z + 0.95, z + 2.3), (ox + 6.75, ox + 7.45, z + 1.3, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], brick)
            reveal(*log, 1.0, brick)
            quad((log[0], 1.0, log[2]), (log[1], 1.0, log[2]), (log[1], 1.0, log[3]), (log[0], 1.0, log[3]), brick)
            sliding((ox + 0.6, ox + 2.95, z + 0.12, z + 2.2), gl, white, rnd, leaves=3, depth=0.05, y=0.82)
            blind(ox + 0.6, ox + 1.38, z + 0.12, z + 2.2, (0.95, 0.0)[f], roll, y=0.8)
            box(log[0] - 0.14, log[1] + 0.14, -0.42, 1.0, z - 0.1, z + 0.1, slab)
            rail(log[0] - 0.1, log[1] + 0.1, z + 0.1, -0.38, metal, h=0.95, step=0.13)
            for i, h in enumerate(wins):
                reveal(*h, 0.1, brick)
                sliding(h, gl, white, rnd, leaves=(3, 1)[i], depth=0.1, transom=(0.28, None)[i])
                blind(*h, (0.0, 0.5, 0.4, 0.0)[2 * f + i], roll, y=0.07)
                box(h[0] - 0.05, h[1] + 0.05, -0.05, 0.0, h[2] - 0.1, h[2], brick)
            box(ox + 3.5, ox + 3.86, 0.02, 0.05, z + 0.1, z + fh, dark)
            box(ox + 4.0, ox + W, -0.025, 0.0, z - 0.07, z + 0.07, slab)
            claustra(ox + 3.42, ox + 3.86, z + 0.35, z + 2.6, -0.08, screen, size=0.22, kind='grid', thick=0.06)
        box(ox + 7.72, ox + 7.81, -0.09, 0.0, oz + 0.07, oz + H - 0.07, white)
    periodic(b)


def apartment():
    """Green Square, Southbank, Docklands, Kangaroo Point, since 2000: white slab edges, glass fronts, sliding doors
    across the room, charcoal panels and a screen of timber battens."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    slab, panel = m_plain('slab', (236, 235, 230), rough=0.75, noise=0.06, tint=0.6), m_plain('panel', (214, 210, 202), rough=0.7, noise=0.05, tint=1.0)
    dark, metal = m_plain('dark', (70, 72, 74), rough=0.5, noise=0.04), m_plain('metal', (110, 112, 114), rough=0.4, metal=0.3, noise=0.0)
    timber, pale = m_plain('timber', (166, 122, 84), rough=0.7, noise=0.14), m_plain('pale', (150, 172, 176), rough=0.15, noise=0.0)
    roll, gl = m_plain('roll', (230, 226, 216), rough=0.85, noise=0.04), glass(253)

    def b(ox, oz):
        rnd = random.Random(253)
        for f in range(2):
            z = oz + f * fh
            a, c = ((ox + 0.3, ox + 3.7), (ox + 4.4, ox + 7.6))
            log, win = ((a, (ox + 4.5, ox + 6.1)), (c, (ox + 0.5, ox + 2.1)))[0]
            hole = (log[0], log[1], z + 0.16, z + 2.62)
            wins = [(win[0], win[1], z + 0.3, z + 2.55), (ox + 6.5, ox + 7.5, z + 0.3, z + 2.55)]
            wall_with_holes(ox, ox + W, z, z + fh, [hole, *wins], panel)
            reveal(*hole, 1.1, panel)
            sliding((hole[0], hole[1], hole[2], hole[3]), gl, dark, rnd, leaves=4, depth=0.05, y=1.02)
            blind(hole[0], hole[0] + 0.85, hole[2], hole[3], (0.0, 1.0)[f], roll, y=1.0)
            box(ox + 0.1, ox + 3.9, -0.62, 1.1, z - 0.13, z + 0.16, slab)
            # Front of glass on a thin rail, a batten screen over one end.
            quad((ox + 0.14, -0.57, z + 0.16), (ox + 3.86, -0.57, z + 0.16), (ox + 3.86, -0.57, z + 1.12), (ox + 0.14, -0.57, z + 1.12), pale)
            box(ox + 0.12, ox + 3.88, -0.6, -0.54, z + 1.12, z + 1.17, metal)
            for k in range(1, 4):
                box(ox + 0.12 + k * 0.94, ox + 0.15 + k * 0.94, -0.59, -0.55, z + 0.16, z + 1.12, metal)
            at = ox + (2.85 if f else 0.18)
            for k in range(9):
                box(at + k * 0.11, at + k * 0.11 + 0.05, -0.52, -0.46, z + 0.16, z + fh - 0.13, timber)
            for i, h in enumerate(wins):
                reveal(*h, 0.14, dark)
                window(*h, pick(gl, rnd), dark, depth=0.14, mullions=(2 - i, 1), transom=0.3, fw=0.045)
                blind(*h, (0.0, 0.45, 0.6, 0.0)[2 * f + i], roll, y=0.09)
            box(ox + 4.1, ox + W, -0.07, 0.0, z - 0.1, z + 0.1, slab)
        box(ox + 3.98, ox + 4.14, -0.6, 0.0, oz, oz + H, slab)
    periodic(b)


def warehouse():
    """Flinders Lane, Clarence Street, Fremantle, 1885-1915: piers of brick with cement bands, tall sashes in threes,
    round arches over the upper floor."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (200, 148, 120), mortar=(0.6, 0.55, 0.49), tint=0.95, brick=(0.23, 0.08), var=0.24)
    light, frame = m_plain('light', (224, 208, 178), rough=0.9, noise=0.12, tint=0.25), paint('frame', (226, 222, 208))
    sill, gl = m_plain('sill', (146, 134, 118), rough=0.9, noise=0.14), glass(254)

    def b(ox, oz):
        rnd = random.Random(254)
        for h in range(2):
            x = ox + h * W / 2
            low = [(x + 0.55, x + 1.75, oz + 0.75, oz + 2.95), (x + 2.25, x + 3.45, oz + 0.75, oz + 2.95)]
            up = [(x + 0.55, x + 1.75, oz + fh + 0.7, oz + fh + 2.95), (x + 2.25, x + 3.45, oz + fh + 0.7, oz + fh + 2.95)]
            wall_with_holes(x, x + W / 2, oz, oz + H, low + up, brick)
            for i, q in enumerate(low + up):
                reveal(*q, 0.3, brick)
                sash(*q, pick(gl, rnd), frame, depth=0.3, panes=(2, 2))
                box(q[0] - 0.1, q[1] + 0.1, -0.11, 0.0, q[2] - 0.14, q[2], sill)
                if i < 2:
                    flat_arch(q[0], q[1], q[3], light, h=0.3, out=0.03)
                else:
                    arch(q[0], q[1], q[3] - 0.6, brick, 0.28)
                    ring(q[0], q[1], q[3] - 0.6, light, w=0.2, out=0.05)
            # Pier on both sides of the bay, broken by a capital.
            for a in (x - 0.26, x + W / 2 - 0.26):
                if a < ox or a > ox + W - 0.6:
                    a = ox if a < ox else ox + W - 0.26
                    box(a, a + 0.26, -0.14, 0.0, oz, oz + H, brick)
                    box(a, a + 0.28, -0.19, 0.0, oz + H - 1.0, oz + H - 0.78, light)
                elif h == 0:
                    box(a, a + 0.52, -0.14, 0.0, oz, oz + H, brick)
                    box(a - 0.03, a + 0.55, -0.19, 0.0, oz + H - 1.0, oz + H - 0.78, light)
        box(ox, ox + W, -0.17, 0.0, oz + fh - 0.1, oz + fh + 0.12, light)
        box(ox, ox + W, -0.21, 0.0, oz + H - 0.24, oz + H - 0.06, light)
        box(ox, ox + W, -0.06, 0.0, oz + 0.36, oz + 0.5, light)
    periodic(b)


def house():
    """Brick veneer from Blacktown to Fremantle, 1950-90: mellow brick, wide windows with a fixed pane, roll shutters
    and a canvas blind, a flat hood over the lower floor. No door: the cell repeats up the wall."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (214, 178, 148), mortar=(0.68, 0.65, 0.59), tint=1.0, brick=(0.24, 0.086), var=0.2)
    white, sill = paint(), m_brick('sill', (176, 124, 100), mortar=(0.6, 0.56, 0.5), tint=0.4, brick=(0.086, 0.12), var=0.2)
    steel, canvas = m_corrugated('steel', (226, 220, 204), period=0.05, tint=0.0, rough=0.6, metal=0.1, axis='v'), m_plain('canvas', (92, 116, 98), rough=0.9, noise=0.06)
    strip, gl = m_plain('strip', (232, 226, 206), rough=0.9, noise=0.05), glass(255)

    def b(ox, oz):
        rnd = random.Random(255)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6, ox + 3.0, z + 0.85, z + 2.25), (ox + 4.7, ox + 6.1, z + 0.85, z + 2.25), (ox + 6.7, ox + 7.4, z + 1.2, z + 2.25)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, brick)
            for i, h in enumerate(holes):
                reveal(*h, 0.12, brick)
                window(*h, pick(gl, rnd), white, depth=0.12, mullions=((4, 2, 1)[i], 1), fw=0.05)
                box(h[0] - 0.06, h[1] + 0.06, -0.06, 0.0, h[2] - 0.12, h[2], sill)
            if f == 0:
                h = holes[0]   # an awning blind in two stripes
                for k in range(8):
                    a = h[0] - 0.05 + k * (h[1] - h[0] + 0.1) / 8
                    q = a + (h[1] - h[0] + 0.1) / 8
                    quad((a, -0.03, h[3] + 0.06), (q, -0.03, h[3] + 0.06), (q, -0.55, h[3] - 0.66), (a, -0.55, h[3] - 0.66), (canvas, strip)[k % 2])
            else:
                h = holes[1]
                box(h[0], h[1], 0.03, 0.06, h[2] + 0.5, h[3], steel)
                box(h[0] - 0.04, h[1] + 0.04, -0.12, 0.03, h[3] - 0.16, h[3] + 0.02, white)
        box(ox, ox + W, -0.03, 0.0, oz, oz + 0.3, sill)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.16, oz + H - 0.03, white)
        box(ox + 3.55, ox + 3.63, -0.09, 0.0, oz + 0.05, oz + H - 0.16, white)
    periodic(b)


def sandstone():
    """Bridge Street, Macquarie Street, the banks of Collins Street, 1850-1914: yellow-block sandstone, an arcade below,
    windows between pilasters above, a balustrade."""
    W, H = Cell.W, Cell.H
    wall = m_stone('wall', (220, 190, 142), tint=0.5, block=(1.0, 0.5), rough=0.92, var=0.16, joint=0.01)
    light, white = m_plain('light', (232, 206, 160), rough=0.9, noise=0.12, tint=0.5), m_plain('white', (224, 216, 196), rough=0.6, noise=0.04)
    gl = glass(256)

    def b(ox, oz):
        rnd = random.Random(256)
        for h in range(2):
            x = ox + h * W / 2
            low = (x + 0.95, x + 3.05, oz + 0.6, oz + 3.85)
            up = [(x + 0.62, x + 1.62, oz + 4.95, oz + 7.1), (x + 2.38, x + 3.38, oz + 4.95, oz + 7.1)]
            wall_with_holes(x, x + W / 2, oz, oz + H, [low, *up], wall)
            reveal(*low, 0.55, light)
            arch(low[0], low[1], low[3] - 1.05, wall, 0.5)
            ring(low[0], low[1], low[3] - 1.05, light, w=0.26, out=0.1)
            window(*low, pick(gl, rnd), white, depth=0.55, mullions=(3, 3), fw=0.06)
            c = (low[0] + low[1]) / 2
            prism([(c - 0.15, low[3] - 0.02), (c + 0.15, low[3] - 0.02), (c + 0.22, low[3] + 0.4), (c - 0.22, low[3] + 0.4)], -0.18, 0.0, light)
            for q in up:
                reveal(*q, 0.35, light)
                sash(*q, pick(gl, rnd), white, depth=0.35, panes=(2, 2))
                surround(*q, light, w=0.16, out=0.08)
                m = (q[0] + q[1]) / 2
                prism([(m - 0.74, q[3] + 0.2), (m + 0.74, q[3] + 0.2), (m, q[3] + 0.44)], -0.17, 0.0, light)
            for a in (x + 0.02, x + 1.84):   # pilasters, flat against the wall
                box(a, a + 0.32, -0.16, 0.0, oz + 4.55, oz + 7.45, light)
                box(a - 0.02, a + 0.36, -0.22, 0.0, oz + 7.3, oz + 7.56, light)
        box(ox, ox + W, -0.3, 0.0, oz + 4.2, oz + 4.5, light)
        box(ox, ox + W, -0.32, 0.0, oz + 7.58, oz + 7.86, light)
        box(ox, ox + W, -0.56, 0.0, oz + 7.86, oz + 8.06, light)
        for k in range(20):
            q = ox + 0.1 + k * W / 20
            box(q, q + 0.16, -0.24, -0.1, oz + 8.12, oz + 8.62, light)
        box(ox, ox + W, -0.3, -0.05, oz + 8.64, oz + 8.82, light)
        box(ox, ox + W, -0.1, 0.0, oz, oz + 0.34, wall)
    periodic(b)


def shops():
    """The street floor: plate glass over glazed tiles, a splayed entry, highlights of leadlight, and the awning that
    every shopping street hangs from rods over the footpath."""
    W, H = Cell.W, Cell.H
    wall = photo.plaster('wall', (224, 214, 194), dirt=0.2, tint=0.0)
    green = m_brick('tile', (52, 86, 74), mortar=(0.4, 0.42, 0.38), tint=0.0, brick=(0.15, 0.15), var=0.16)
    cream = m_brick('tile2', (222, 204, 160), mortar=(0.5, 0.46, 0.38), tint=0.0, brick=(0.15, 0.15), var=0.12)
    signs = [m_plain(f'sign{i}', c, rough=0.45, noise=0.05) for i, c in enumerate([(34, 72, 110), (240, 236, 224), (176, 46, 38), (238, 186, 60), (44, 44, 46)])]
    chrome, dark = m_plain('chrome', (188, 186, 178), rough=0.35, metal=0.4, noise=0.0), m_plain('dark', (54, 50, 46), rough=0.6, noise=0.05)
    under, metal = m_plain('under', (226, 222, 210), rough=0.8, noise=0.06), m_plain('metal', (96, 98, 98), rough=0.5, metal=0.3, noise=0.0)
    lit = lit_glass(267, [(0.28, 0.25, 0.18), (0.31, 0.24, 0.13), (0.2, 0.23, 0.24)])

    def b(ox, oz):
        bays, top = [(ox + 0.25, ox + 2.35, 0.55), (ox + 2.6, ox + 3.65, 0.03), (ox + 4.3, ox + 6.3, 0.55), (ox + 6.55, ox + 7.7, 0.03)], oz + 2.75
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + q, top) for a, c, q in bays], wall)
        for i, (a, c, q) in enumerate(bays):
            door = q < 0.1
            depth = 0.85 if door else 0.14
            reveal(a, c, oz + q, top, depth, (green, cream)[i // 2])
            window(a, c, oz + q, top, lit[i % 3], dark if door else chrome, depth=depth, mullions=(1 if door else 2, 1), transom=0.79, fw=0.055)
            if not door:
                box(a - 0.08, c + 0.08, -0.05, 0.0, oz + 0.02, oz + q - 0.02, (green, cream)[i // 2])
        # Fascia, soffit and rods of the awning.
        box(ox, ox + W, -2.0, 0.0, oz + 2.98, oz + 3.05, under)
        box(ox, ox + W, -2.06, -2.0, oz + 2.92, oz + 3.44, under)
        for i, (a, c, m, t) in enumerate(((0.2, 3.75, 0, 1), (4.15, 7.8, 1, 2))):
            box(ox + a, ox + c, -2.09, -2.06, oz + 2.97, oz + 3.39, signs[m])
            letters(ox + a + 0.3, ox + c - 0.3, oz + 3.07, oz + 3.3, -2.1, signs[t], step=0.2, gap=6)
        box(ox + 1.0, ox + 2.7, -0.1, 0.0, oz + 3.56, oz + 4.0, signs[3])
        letters(ox + 1.12, ox + 2.58, oz + 3.66, oz + 3.9, -0.1, signs[4], step=0.19, gap=5)
        box(ox + 5.0, ox + 6.9, -0.1, 0.0, oz + 3.56, oz + 4.0, signs[2])
        letters(ox + 5.12, ox + 6.78, oz + 3.66, oz + 3.9, -0.1, signs[1], step=0.19, gap=6)
        for x in (ox + 0.14, ox + 3.96, ox + 7.0):
            quad((x, -1.95, oz + 3.44), (x + 0.05, -1.95, oz + 3.44), (x + 0.05, -0.02, oz + 4.1), (x, -0.02, oz + 4.1), metal)
        box(ox, ox + W, -0.14, 0.0, oz + H - 0.26, oz + H - 0.12, wall)
    periodic(b)


def roof():
    """Marseille tiles and ribbed steel seen from the air: soft ribs down the slope, faint laps across it, all the
    colour in the tint."""
    m = Mat('ribs', tint=1.0, rough=0.78)
    nt = m.nt
    u, v = stripes(nt, 0.25, 'u'), stripes(nt, 0.4, 'v')
    wave = _math(nt, 'POWER', _math(nt, 'MULTIPLY_ADD', _math(nt, 'SINE', _math(nt, 'MULTIPLY', u, 6.2832)), 0.5, 0.5), 0.8)
    lap = _math(nt, 'POWER', v, 0.18)
    age, fine = pnoise(nt, scale=0.6, detail=4, rough=0.6, seed=93), pnoise(nt, scale=5.0, detail=3, rough=0.6, seed=94)
    f = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY_ADD', wave, 0.3, 0.7), _math(nt, 'MULTIPLY_ADD', lap, 0.24, 0.76))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', age, 0.3, 0.85))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', fine, 0.18, 0.91))
    m.color = _mul_color(nt, srgb((228, 226, 222)), f)
    m.height, m.bump_strength, m.bump_distance = _math(nt, 'ADD', wave, _math(nt, 'MULTIPLY', lap, -0.25)), 0.7, 0.03
    sheet(m.finish())


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('australia_terrace', terrace, 'facade', 8.0, 6.6, 2),
    ('australia_flats', flats, 'facade', 8.0, 5.6, 2),
    ('australia_apartment', apartment, 'facade', 8.0, 6.0, 2),
    ('australia_warehouse', warehouse, 'facade', 8.0, 7.0, 2),
    ('australia_house', house, 'facade', 8.0, 5.6, 2),
    ('australia_sandstone', sandstone, 'facade', 8.0, 9.0, 2),
    ('australia_shops', shops, 'ground', 8.0, 4.4, 1),
    ('australia_ribs', roof, 'roof', 5.0, 4.8, 0),
]
