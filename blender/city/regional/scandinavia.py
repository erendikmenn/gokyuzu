"""The set of Sweden, Norway and Finland (world map: src/maps/world/city-regions.js 'scandinavia').

Eight cells, in the order of the runtime's regional slots: the ochre plaster of old Stockholm, the heavier fronts of
1890-1915, the wooden house in upright boards, the smooth blocks of 1930-1960, brick, granite and limestone for public
buildings, a street floor and a roof of painted sheet metal.
"""
from facade_kit import Cell, box, m_brick, m_plain, m_stone
import photo
from italy import arch, ring
from central import blinds, course, sheet
from north import awning, battens, civic, flats, front, seams, shopfront


def ochre():
    """Gamla stan, Turku, Bergen's stone streets: smooth ochre lime, windows flush in thin frames, iron wall ties."""
    wall = photo.plaster('wall', (240, 234, 220), dirt=0.16)
    trim, frame = m_plain('trim', (236, 228, 210), rough=0.9, tint=0.5, noise=0.05), m_plain('frame', (168, 144, 112), rough=0.6, noise=0.06)
    iron, pipe = m_plain('iron', (50, 48, 46), rough=0.6, noise=0.0), m_plain('pipe', (110, 118, 112), rough=0.5, metal=0.3, noise=0.05)

    def more(ox, oz, fh, holes):
        for k in range(4):                        # iron wall ties
            x, z = ox + (2.16, 6.36)[k % 2], oz + fh * (k // 2) + fh - 0.42
            box(x - 0.03, x + 0.03, -0.04, 0.0, z - 0.26, z + 0.26, iron)
        box(ox + 4.02, ox + 4.12, -0.15, -0.05, oz, oz + Cell.H, pipe)
    front(151, wall, trim, frame, [(0.7, 1.0), (2.6, 1.0), (4.85, 1.0), (6.7, 1.0)], 0.88, 2.66, depth=0.06, lights=(2, 3), transom=None, fw=0.055, w=0.1, out=0.03,
          strings=((-0.1, 0.1, 0.1),), extra=more)


def heavy():
    """1890-1915: roughcast over a stone base line, round heads, small-paned upper lights, carved granite blocks."""
    wall = photo.plaster('wall', (232, 224, 206), dirt=0.2)
    stone, frame = m_plain('stone', (204, 192, 170), rough=0.88, tint=0.5, noise=0.14), m_plain('frame', (222, 218, 204), noise=0.0)
    granite = m_stone('granite', (168, 158, 148), tint=0.2, block=(0.7, 0.3), rough=0.9, var=0.2, joint=0.02)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            r = (x1 - x0) / 2
            if i < 4:
                arch(x0, x1, z1 - r, wall, 0.2)
                ring(x0, x1, z1 - r, stone, w=0.2, out=0.07)
            else:
                box(x0 - 0.16, x1 + 0.16, -0.09, 0.0, z1 + 0.08, z1 + 0.24, stone)
            for k in range(1, 3):                 # glazing bars of the upper light only
                x = x0 + k * (x1 - x0) / 3
                box(x - 0.018, x + 0.018, 0.152, 0.19, z0 + 0.7 * (z1 - z0), z1 - 0.06, frame)
        for x in (ox, ox + Cell.W / 2):
            for k in range(5):
                w = 0.36 if k % 2 else 0.26
                box(x - w, x + w, -0.07 - 0.01 * (k % 2), 0.0, oz + 0.12 + k * 0.62, oz + 0.7 + k * 0.62, granite)
        course(ox, oz + fh - 0.42, 0.24, 0.1, granite)
    front(152, wall, stone, frame, [(0.8, 1.15), (2.5, 1.15), (5.0, 1.15), (6.7, 1.15)], 0.85, 2.86, depth=0.2, transom=0.7, w=0.07, out=0.04,
          strings=((-0.12, 0.12, 0.17),), extra=more, arched=(0, 1, 2, 3))


def boards():
    """The wooden house: upright boards with battens in iron-oxide red, yellow, white or grey; white window boards."""
    wall = battens('wall', (238, 234, 226))
    white, frame = m_plain('white', (243, 242, 236), rough=0.8, noise=0.04), m_plain('frame', (246, 246, 241), noise=0.0)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            box(x0 - 0.2, x1 + 0.2, -0.09, 0.0, z1 + 0.12, z1 + 0.18, white)      # the drip board
            if i in (1, 2, 5, 6):
                box((x0 + x1) / 2 - 0.13, (x0 + x1) / 2 + 0.13, -0.07, 0.0, z1 + 0.18, z1 + 0.26, white)
        for x in (ox, ox + Cell.W / 2):           # corner boards
            box(x - 0.1, x + 0.1, -0.05, 0.0, oz, oz + Cell.H, white)
        course(ox, oz + fh - 0.12, 0.2, 0.055, white)
    front(153, wall, white, frame, [(0.75, 0.95), (2.35, 0.95), (4.75, 0.95), (6.35, 0.95)], 0.9, 2.12, depth=0.05, lights=(2, 3), transom=None, fw=0.05, w=0.12, out=0.04,
          strings=(), extra=more)


def smooth():
    """Folkhem and later: pale render, pairs of plain windows, balconies with corrugated fronts in one colour."""
    from facade_kit import m_corrugated
    wall = photo.plaster('wall', (238, 233, 220), dirt=0.13)
    edge, frame = m_plain('edge', (232, 230, 222), rough=0.88, tint=0.4, noise=0.04), m_plain('frame', (243, 243, 238), noise=0.0)
    plate = m_corrugated('plate', (214, 206, 190), period=0.1, tint=1.0, rough=0.6, metal=0.05)

    def more(ox, z, fh, holes):
        course(ox, z - 0.03, 0.05, 0.02, edge)
    flats(154, wall, edge, frame, [(0.5, 1.6, 2), (2.75, 0.95, 1)], (4.7, 3.0), front_mat=plate, inner=edge, projecting=True, deep=1.1,
          blind=blinds('blind', (222, 220, 210)), drops=(0.0, 0.0, 0.35, 0.0, 0.0), extra=more)


def brick():
    """Brick of Helsinki, Oslo and Malmö: brown-red walls, windows in a white frame with one wide and one slim light."""
    wall = m_brick('wall', (176, 108, 84), mortar=(0.5, 0.46, 0.42), tint=0.6, brick=(0.25, 0.075), var=0.2)
    head = m_brick('head', (150, 88, 70), mortar=(0.44, 0.4, 0.36), tint=0.5, brick=(0.075, 0.25), var=0.22)
    frame, sill = m_plain('frame', (242, 241, 235), noise=0.0), m_plain('sill', (120, 124, 124), rough=0.5, metal=0.4, noise=0.05)

    def more(ox, oz, fh, holes):
        for x0, x1, z0, z1 in holes:
            box(x0 - 0.02, x1 + 0.02, -0.022, 0.0, z1, z1 + 0.25, head)
            box(x0 - 0.05, x1 + 0.05, -0.09, 0.0, z0 - 0.05, z0, sill)
            x = x0 + 0.3 * (x1 - x0)
            box(x - 0.035, x + 0.035, 0.035, 0.095, z0 + 0.06, z1 - 0.06, frame)
    front(155, wall, wall, frame, [(0.65, 1.6), (2.75, 0.85), (4.65, 1.6), (6.75, 0.7)], 0.9, 2.28, depth=0.1, lights=(1, 1), transom=None, fw=0.075, w=0.04, out=0.012,
          strings=(), extra=more)


def granite():
    """Parliaments, banks, stations, stone churches: grey granite below, limestone frames, round heads above."""
    wall = m_stone('wall', (206, 198, 184), tint=0.6, block=(1.14, 0.56), rough=0.86, var=0.18, joint=0.015)
    trim, frame = m_plain('trim', (214, 207, 194), rough=0.84, tint=0.5, noise=0.12), m_plain('frame', (106, 100, 90), noise=0.0)
    civic(156, wall, trim, frame, lower='arch', upper='arch', order='pilaster', lights=(2, 4))


def shops():
    """Street floor: granite piers, plain glass in dark metal, an oak door, a café with a dark awning."""
    wall = m_stone('wall', (176, 168, 158), tint=0.0, block=(1.0, 0.44), rough=0.86, var=0.16, joint=0.014)
    trim, wood = m_plain('trim', (194, 187, 176), rough=0.86, noise=0.1), m_plain('wood', (136, 92, 56), rough=0.5, noise=0.12)
    dark, sand, sign = m_plain('dark', (46, 50, 52), rough=0.4, metal=0.3, noise=0.03), m_plain('sand', (190, 176, 150), rough=0.5, noise=0.04), m_plain('sign', (236, 232, 218), rough=0.4, noise=0.0)
    shopfront(157, wall, trim, [(0.4, 3.2, dark, True), (5.9, 1.75, sand, False)], (4.3, 1.05), wood, sign=sign, cloth=awning('cloth', (52, 62, 74)))


CELLS = [
    ('scandinavia_ochre', ochre, 'facade', 8.4, 6.4, 2),
    ('scandinavia_heavy', heavy, 'facade', 8.4, 6.8, 2),
    ('scandinavia_boards', boards, 'facade', 8.0, 5.4, 2),
    ('scandinavia_smooth', smooth, 'facade', 8.2, 5.7, 2),
    ('scandinavia_brick', brick, 'facade', 8.0, 5.7, 2),
    ('scandinavia_granite', granite, 'facade', 8.0, 9.0, 2),
    ('scandinavia_shops', shops, 'ground', 8.0, 4.4, 1),
    ('scandinavia_sheet', lambda: sheet(seams('sheet', seed=158)), 'roof', 5.0, 5.0, 0),
]
