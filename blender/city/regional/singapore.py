"""The building set of Singapore and Johor Bahru (world map: src/maps/world/city-regions.js 'singapore').

Eight cells, in the order of the runtime's regional slots: painted shop houses, the long blocks of the housing board
with their access galleries, private condominiums, walk-up flats behind sun fins, terrace houses, white Palladian public
buildings, the five-foot way, and orange tiles.
"""
import random

from facade_kit import (Cell, box, quad, wall_with_holes, reveal, periodic, m_plain, m_stone, m_stucco, m_siding, m_corrugated)
import photo
from america import lit_glass, shutter_steel
from asia import mosaic, aircon, on_shelf, sliding, blinds_in, board
from central import blinds, clay, course, rails, sheet
from italy import arch, glass, pick, ring, window


def shophouse():
    """1840-1940, Chinatown, Kampong Glam, Joo Chiat, Emerald Hill: three louvred windows a house, stucco, pilasters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (238, 232, 218), dirt=0.1), m_plain('trim', (242, 239, 230), rough=0.8, tint=0.15, noise=0.04)
    slats = [m_siding(f'slats{i}', c, board=0.075, tint=0.0, rough=0.65, shadow=0.5) for i, c in enumerate([(62, 112, 104), (112, 74, 52), (70, 96, 134), (222, 218, 204)])]
    tile, dark, gl = m_plain('tile', (118, 154, 142), rough=0.3, noise=0.1), m_plain('dark', (40, 40, 38), rough=0.9), glass(151)

    def b(ox, oz):
        rnd = random.Random(151)
        for f in range(2):
            z = oz + f * fh
            for i in range(2):
                x = ox + i * W / 2
                holes = [(x + 0.42 + k * 1.1, x + 1.38 + k * 1.1, z + 0.3, z + 2.75) for k in range(3)]
                wall_with_holes(x, x + W / 2, z, z + fh, holes, wall)
                for k, (x0, x1, z0, z1) in enumerate(holes):
                    reveal(x0, x1, z0, z1, 0.2, trim)
                    arch(x0, x1, z1 - 0.48, wall, 0.12)
                    ring(x0, x1, z1 - 0.48, trim, w=0.09, out=0.05, steps=10)
                    window(x0, x1, z0 + 1.9, z1, pick(gl, rnd), trim, depth=0.18, mullions=(2, 1))
                    quad((x0, 0.19, z0), (x1, 0.19, z0), (x1, 0.19, z0 + 1.9), (x0, 0.19, z0 + 1.9), dark)
                    leaf = slats[(i + 2 * f) % 4]
                    if (k + f + i) % 3:
                        box(x0 + 0.02, (x0 + x1) / 2 - 0.01, 0.05, 0.1, z0 + 0.02, z0 + 1.86, leaf)
                        box((x0 + x1) / 2 + 0.01, x1 - 0.02, 0.05, 0.1, z0 + 0.02, z0 + 1.86, leaf)
                    else:
                        box(x0 - 0.02, x0 + 0.06, -0.42, 0.06, z0 + 0.02, z0 + 1.86, leaf)
                        box(x1 - 0.06, x1 + 0.02, -0.42, 0.06, z0 + 0.02, z0 + 1.86, leaf)
                    box(x0 - 0.02, x1 + 0.02, -0.07, 0.0, z + 0.06, z + 0.26, tile)
                box(x - 0.2, x + 0.2, -0.16, 0.0, z + 0.03, z + 2.98, trim)
                box(x - 0.26, x + 0.26, -0.22, 0.0, z + 2.78, z + 2.94, trim)
            course(ox, z + 3.02, 0.2, 0.2, trim)
    periodic(b)


def housing():
    """Housing board slabs since 1965: white paint, a gallery along every floor, a painted parapet, poles for the washing."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, paint_ = m_stucco('wall', (238, 236, 229), tint=0.25, grain=0.04, dirt=0.12), m_plain('paint', (236, 232, 224), rough=0.85, tint=1.0, noise=0.04)
    frame, shade = m_plain('frame', (156, 158, 154), rough=0.4, metal=0.3, noise=0.0), m_plain('shade', (150, 148, 140), rough=0.95, noise=0.04)
    door, gl = m_plain('door', (112, 82, 62), rough=0.7, noise=0.06), glass(152)
    cloth = [m_plain(f'cloth{i}', c, rough=0.95, noise=0.04) for i, c in enumerate([(188, 132, 120), (122, 142, 164), (228, 224, 214), (202, 184, 146)])]

    def b(ox, oz):
        rnd = random.Random(152)
        for f in range(2):
            z = oz + f * fh
            # Left: the gallery with its doors. Right: rooms with louvred panes.
            gap = (ox + 0.1, ox + 3.9, z + 1.05, z + 2.55)
            holes = [(ox + 4.5, ox + 5.9, z + 0.95, z + 2.2), (ox + 6.4, ox + 7.5, z + 0.95, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, [gap, *holes], wall)
            reveal(*gap, 1.3, shade)
            quad((gap[0], 1.3, z), (gap[1], 1.3, z), (gap[1], 1.3, gap[3]), (gap[0], 1.3, gap[3]), wall)
            box(ox + 0.6, ox + 1.45, 1.22, 1.3, z, z + 2.1, door)
            window(ox + 1.75, ox + 3.3, z + 1.1, z + 2.1, pick(gl, rnd), frame, depth=0.0, y=1.28, mullions=(3, 1))
            box(ox + 0.02, ox + 3.98, -0.07, 0.0, z + 0.12, z + 1.03, paint_)
            for h in holes:
                reveal(*h, 0.13, wall)
                sliding(h, gl, frame, rnd, leaves=2, transom=0.72)
            box(ox + 4.35, ox + 7.65, -0.42, 0.0, z + 2.3, z + 2.38, wall)
            for k in range(4 if f else 2):
                x = ox + 4.6 + 0.62 * k + (0 if f else 1.2)
                box(x, x + 0.44, -0.8 - 0.02 * k, -0.78 - 0.02 * k, z + 0.25, z + 0.86, cloth[(k + f) % 4])
        box(ox + 7.75, ox + 7.95, -0.1, 0.0, oz, oz + H, paint_)
    periodic(b)


def condominium():
    """Private towers since 1990: smooth white render, glass balconies, a planted ledge, a recess for the units."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (238, 235, 227), dirt=0.07), m_plain('slab', (241, 239, 233), rough=0.7, tint=0.3)
    frame, rail = m_plain('frame', (86, 88, 90), rough=0.35, metal=0.4, noise=0.0), m_plain('rail', (170, 174, 174), rough=0.3, metal=0.5, noise=0.0)
    pane, leaf = m_plain('pane', (148, 178, 178), rough=0.12, noise=0.03), m_plain('leaf', (72, 104, 58), rough=0.95, noise=0.2)
    louvre, gl = m_corrugated('louvre', (170, 166, 156), period=0.09, tint=0.3, rough=0.5, metal=0.2, axis='v'), glass(153)

    def b(ox, oz):
        rnd = random.Random(153)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.35, ox + 3.55, z + 0.1, z + 2.5), (ox + 4.4, ox + 6.1, z + 0.55, z + 2.5), (ox + 6.75, ox + 7.55, z + 0.3, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.18, wall)
                if i < 2:
                    sliding(h, gl, frame, rnd, leaves=(4, 2)[i], depth=0.15)
            h = holes[2]
            quad((h[0], 0.16, h[2]), (h[1], 0.16, h[2]), (h[1], 0.16, h[3]), (h[0], 0.16, h[3]), louvre)
            box(ox + 0.05, ox + 3.95, -1.4, 0.0, z - 0.16, z + 0.05, slab)
            for k in range(3):
                x = ox + 0.1 + k * 1.28
                box(x, x + 1.22, -1.36, -1.34, z + 0.1, z + 0.98, pane)
            box(ox + 0.05, ox + 3.95, -1.38, -1.31, z + 0.98, z + 1.03, rail)
            box(ox + 4.3, ox + 6.2, -0.5, 0.0, z + 0.22, z + 0.45, slab)
            box(ox + 4.36, ox + 6.14, -0.44, -0.06, z + 0.45, z + 0.66, leaf)
        box(ox + 4.02, ox + 4.12, -1.42, 0.0, oz, oz + H, slab)
    periodic(b)


def walk_up():
    """1930-75, Tiong Bahru, Queenstown, offices of the 1960s: curved corners, sun ledges, bands of steel windows."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, ledge = photo.plaster('wall', (238, 235, 226), dirt=0.16), m_plain('ledge', (240, 237, 229), rough=0.8, tint=0.4, noise=0.05)
    frame, block = m_plain('frame', (96, 112, 104), rough=0.5, metal=0.2, noise=0.0), m_plain('block', (206, 198, 182), rough=0.9, tint=0.5, noise=0.06)
    dark, unit, gl, roll = m_plain('dark', (54, 52, 48), rough=0.9), aircon(), glass(154), [blinds()]

    def b(ox, oz):
        rnd = random.Random(154)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.4, ox + 3.6, z + 1.0, z + 2.35), (ox + 6.1, ox + 7.6, z + 1.0, z + 2.35)]
            vent = (ox + 4.4, ox + 5.5, z + 0.3, z + 2.6)
            wall_with_holes(ox, ox + W, z, z + fh, [*holes, vent], wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, wall)
                sliding(h, gl, frame, rnd, leaves=(4, 2)[i], transom=0.72)
                box(h[0] - 0.2, h[1] + 0.2, -0.55, 0.0, z + 2.42, z + 2.52, ledge)
                box(h[0] - 0.1, h[1] + 0.1, -0.1, 0.0, z + 0.86, z + 0.97, ledge)
            blinds_in(holes, (0.0, 0.5) if f else (0.3, 0.0), roll)
            # Breeze blocks in front of the stairs.
            reveal(*vent, 0.3, wall)
            quad((vent[0], 0.3, vent[2]), (vent[1], 0.3, vent[2]), (vent[1], 0.3, vent[3]), (vent[0], 0.3, vent[3]), dark)
            for k in range(6):
                x = vent[0] + k * 0.21
                box(x, x + 0.06, 0.02, 0.16, vent[2], vent[3], block)
            for k in range(12):
                box(vent[0], vent[1], 0.03, 0.15, vent[2] + k * 0.2, vent[2] + k * 0.2 + 0.055, block)
            on_shelf(ox + 6.4, z + 0.28, unit, ledge)
    periodic(b)


def terrace():
    """Serangoon Gardens, Katong, Bukit Timah, Johor: terrace houses with wide panes, a deep balcony, steel grilles."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (238, 233, 222), dirt=0.12), m_plain('slab', (238, 235, 227), rough=0.8, tint=0.35)
    frame, wood = m_plain('frame', (102, 90, 78), rough=0.45, metal=0.2, noise=0.0), m_siding('wood', (134, 98, 68), board=0.12, tint=0.0, rough=0.7, shadow=0.35)
    iron, unit, gl = m_plain('iron', (196, 194, 186), rough=0.45, metal=0.3, noise=0.0), aircon(), glass(155)

    def b(ox, oz):
        rnd = random.Random(155)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.45, ox + 3.45, z + 0.1, z + 2.5), (ox + 4.6, ox + 6.4, z + 0.9, z + 2.4), (ox + 6.85, ox + 7.5, z + 1.2, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.16, wall)
                sliding(h, gl, frame, rnd, leaves=(4, 3, 1)[i], transom=0.76)
            box(ox + 0.2, ox + 3.75, -1.2, 0.0, z - 0.16, z + 0.05, slab)
            rails(ox + 0.24, ox + 3.7, z + 0.05, -1.17, iron, h=0.95, step=0.15)
            box(ox + 4.4, ox + 7.7, -0.45, 0.0, z + 2.5, z + 2.61, slab)
            box(ox + 4.6, ox + 6.4, -0.03, 0.0, z + 0.12, z + 0.8, wood)
            on_shelf(ox + 6.8, z + 0.3, unit, slab)
        box(ox + 3.96, ox + 4.16, -1.22, 0.0, oz, oz + H, wall)
    periodic(b)


def palladian():
    """City Hall, the old Parliament, schools, museums: white columns between tall shuttered windows."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (238, 235, 226), dirt=0.08, tint=0.6), m_plain('stone', (242, 240, 233), rough=0.75, tint=0.2, noise=0.04)
    frame, slats = m_plain('frame', (228, 226, 216), rough=0.6, noise=0.02), m_siding('slats', (112, 122, 114), board=0.08, tint=0.0, rough=0.65, shadow=0.5)
    gl = glass(156)

    def b(ox, oz):
        rnd = random.Random(156)
        for f in range(2):
            z = oz + f * fh
            for i in range(2):
                x = ox + i * W / 2
                h = (x + 1.2, x + 2.8, z + 0.75, z + 3.6)
                wall_with_holes(x, x + W / 2, z, z + fh, [h], wall)
                reveal(*h, 0.32, stone)
                window(*h, pick(gl, rnd), frame, depth=0.32, mullions=(2, 4), fw=0.06)
                for a in (h[0] - 0.42, h[1] + 0.02):
                    box(a, a + 0.4, -0.05, 0.0, h[2] + 0.02, h[3] - 0.02, slats)
                box(h[0] - 0.5, h[1] + 0.5, -0.16, 0.0, h[3] + 0.06, h[3] + 0.24, stone)
                box(h[0] - 0.14, h[1] + 0.14, -0.12, 0.0, h[2] - 0.14, h[2], stone)
                # An engaged column: three boxes make it round enough.
                for w, out in ((0.34, 0.2), (0.27, 0.31), (0.16, 0.37)):
                    box(x - w, x + w, -out, 0.0, z + 0.3, z + 3.75, stone)
                box(x - 0.46, x + 0.46, -0.42, 0.0, z + 0.08, z + 0.3, stone)
                box(x - 0.44, x + 0.44, -0.41, 0.0, z + 3.75, z + 3.96, stone)
            course(ox, z + 4.02, 0.34, 0.45, stone)
    periodic(b)


def five_foot_way():
    """The street floor of a shop house: columns at the kerb, a covered walk, doors and lit shops behind."""
    W, H = Cell.W, Cell.H
    wall, trim = photo.plaster('wall', (232, 226, 212), dirt=0.16, tint=0.0), m_plain('trim', (240, 237, 228), rough=0.8, noise=0.04)
    shade, wood = m_plain('shade', (172, 164, 148), rough=0.9, noise=0.05), m_siding('wood', (94, 122, 112), board=0.09, tint=0.0, rough=0.7, shadow=0.4)
    lit, alu = lit_glass(157, [(0.38, 0.29, 0.16), (0.3, 0.32, 0.3), (0.36, 0.22, 0.12)]), m_plain('alu', (166, 164, 156), rough=0.35, metal=0.5, noise=0.0)
    signs = [m_plain(f'sign{i}', c, rough=0.45, noise=0.0, win=0.7) for i, c in enumerate([(236, 232, 218), (168, 40, 38), (30, 98, 88), (226, 178, 60)])]
    steel = shutter_steel((158, 156, 148))

    def b(ox, oz):
        arcs = [(ox + 0.32, ox + 3.68), (ox + 4.32, ox + 7.68)]
        top = oz + 3.25
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.02, top) for a, c in arcs], wall)
        for i, (a, c) in enumerate(arcs):
            reveal(a, c, oz + 0.02, top, 1.5, shade)
            quad((a, 1.5, oz), (c, 1.5, oz), (c, 1.5, top), (a, 1.5, top), wall)
            window(a + 0.2, a + 1.9, oz + 0.05, oz + 2.6, lit[i], alu if i else trim, depth=0.0, y=1.46, mullions=(2, 1), transom=0.78)
            if i:
                box(a + 2.1, c - 0.1, 1.42, 1.5, oz, oz + 2.5, steel)
            else:
                box(a + 2.1, a + 2.65, 1.4, 1.48, oz, oz + 2.5, wood)
                box(a + 2.67, a + 3.22, 1.4, 1.48, oz, oz + 2.5, wood)
            board(a + 0.1, c - 0.1, oz + 3.36, oz + 3.86, 0.1 + 0.03 * i, signs[(2, 1)[i]], signs[(0, 3)[i]], 6)
            box(a - 0.02, a + 0.12, -0.12, 0.0, oz, top, trim)
            box(c - 0.12, c + 0.02, -0.12, 0.0, oz, top, trim)
        course(ox, oz + H - 0.36, 0.18, 0.22, trim)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('singapore_shophouse', shophouse, 'facade', 8.0, 6.8, 2),
    ('singapore_housing', housing, 'facade', 8.0, 5.6, 2),
    ('singapore_condominium', condominium, 'facade', 8.0, 6.0, 2),
    ('singapore_walkup', walk_up, 'facade', 8.0, 5.8, 2),
    ('singapore_terrace', terrace, 'facade', 8.0, 6.0, 2),
    ('singapore_palladian', palladian, 'facade', 8.0, 9.0, 2),
    ('singapore_fivefoot', five_foot_way, 'ground', 8.0, 4.6, 1),
    ('singapore_tiles', lambda: sheet(clay('tiles', pan=0.2, course_=0.3, wave=1.0, moss=0.26, seed=158, colour=(208, 198, 190))), 'roof', 5.0, 4.8, 0),
]
