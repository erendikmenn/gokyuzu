"""The Polish building set (world map: src/maps/world/city-regions.js 'poland').

Eight cells, in the order of the runtime's regional slots: the tenement of 1880-1914, the painted houses of the old
towns, the rendered house with its plain windows, the panel block in fresh colours, brick with painted window reveals,
the limestone of the 1950s, a street floor and red pantiles.
"""
from facade_kit import Cell, box, m_brick, m_concrete, m_corrugated, m_plain, m_stone, prism
import photo
from italy import surround
from central import blinds, clay, course, sheet
from north import awning, balcony, civic, flats, front, hood, shopfront


def tenement():
    """Warsaw, Łódź, Kraków: channelled render gone grey, straight hoods, stucco heads, two small iron balconies."""
    wall = photo.plaster('wall', (230, 223, 208), courses=0.45, dirt=0.24)
    trim, frame = m_plain('trim', (238, 232, 218), rough=0.88, tint=0.6, noise=0.1), m_plain('frame', (232, 228, 216), noise=0.0)
    iron = m_plain('iron', (44, 46, 46), rough=0.5, metal=0.5, noise=0.0)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            box(c - 0.12, c + 0.12, -0.17, 0.0, z1 - 0.03, z1 + 0.22, trim)
            if i % 4 in (0, 3) and i < 4:
                for x in (x0 - 0.3, x1 + 0.13):
                    box(x, x + 0.17, -0.2, 0.0, z1 + 0.02, z1 + 0.23, trim)
        balcony(ox + 2.22, ox + 3.9, oz + 0.12, iron, trim, out=0.8, step=0.12)
        balcony(ox + 4.5, ox + 6.18, oz + fh + 0.12, iron, trim, out=0.8, step=0.12)
        for k in range(20):                       # dentils
            x = ox + (k + 0.5) * Cell.W / 20
            box(x - 0.08, x + 0.08, -0.15, 0.0, oz + fh - 0.24, oz + fh - 0.12, trim)
    front(131, wall, trim, frame, [(0.65, 1.08), (2.52, 1.08), (4.8, 1.08), (6.67, 1.08)], 0.88, 2.94, depth=0.2, w=0.15, out=0.08,
          hoods=('flat', 'flat', 'point', 'flat', 'flat', 'point', 'flat', 'flat'), aprons=(0, 3, 4, 7), doors=(1, 6), extra=more,
          strings=((-0.12, 0.13, 0.22), (0.03, 0.09, 0.12)))


def painted():
    """The market squares of Warsaw, Gdańsk, Poznań, Wrocław: painted lime, stone frames, small panes, painted bands."""
    wall = photo.plaster('wall', (240, 236, 224), dirt=0.15)
    stone, frame = m_plain('stone', (212, 200, 174), rough=0.88, tint=0.1, noise=0.12), m_plain('frame', (240, 236, 226), noise=0.0)
    paint, pale = m_plain('paint', (190, 172, 146), rough=0.92, tint=1.0, noise=0.1), m_plain('pale', (246, 243, 234), rough=0.92, tint=0.4, noise=0.04)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            box(x0 - 0.02, x1 + 0.02, -0.02, 0.0, z0 - 0.56, z0 - 0.2, paint)
            if i % 2 == 0:
                for k in range(3):                # a painted garland under the sill
                    x = x0 + 0.12 + k * (x1 - x0 - 0.5) / 2
                    box(x, x + 0.26, -0.032, 0.0, z0 - 0.46, z0 - 0.3, pale)
        for f in range(2):                        # sgraffito: a running pattern under the string course
            z = oz + f * fh + fh - 0.42
            course(ox, z, 0.28, 0.02, paint)
            n = 21
            for k in range(n):
                x = ox + k * Cell.W / n
                prism([(x + 0.05, z + 0.05), (x + 0.21, z + 0.05), (x + 0.35, z + 0.23), (x + 0.19, z + 0.23)], -0.03, 0.0, pale)
        box(ox - 0.1, ox + 0.1, -0.05, 0.0, oz, oz + Cell.H, stone)
    front(132, wall, stone, frame, [(0.7, 1.0), (2.45, 1.0), (4.85, 1.0), (6.6, 1.0)], 0.9, 2.5, depth=0.1, lights=(2, 3), transom=None, w=0.13, out=0.06,
          strings=((-0.1, 0.13, 0.13),), extra=more)


def plain():
    """Houses and small blocks since 1945: scraped render, white three-part windows, a wide band at the storeys."""
    wall = photo.plaster('wall', (236, 231, 220), dirt=0.18)
    band_, frame = m_plain('band', (242, 239, 230), rough=0.9, tint=0.35), m_plain('frame', (240, 240, 234), noise=0.0)
    tin, roll = m_plain('tin', (146, 148, 146), rough=0.5, metal=0.4, noise=0.06), blinds('blind', (192, 176, 150))

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            box(x0 - 0.08, x1 + 0.08, -0.14, 0.0, z0 - 0.06, z0 - 0.005, tin)
            share = (0.0, 0.0, 0.55, 0.3, 0.0, 0.0)[i]
            if share:
                box(x0 + 0.02, x1 - 0.02, 0.02, 0.07, z1 - share * (z1 - z0), z1 - 0.01, roll)
        box(ox + 3.98, ox + 4.07, -0.15, -0.05, oz, oz + Cell.H, tin)
    front(133, wall, band_, frame, [(0.75, 1.75), (3.0, 0.65), (5.15, 1.75)], 0.92, 2.34, depth=0.14, lights=[(3, 1), (1, 1), (3, 1)], transom=None, w=0.09, out=0.03,
          strings=((-0.09, 0.2, 0.04),), extra=more)


def panel():
    """Blocks after their insulation: smooth pastel fields with a darker stripe, balconies with coloured fronts."""
    fh = Cell.H / 2
    wall = m_concrete('wall', (240, 238, 231), tint=1.0, joints=(Cell.W, fh), joint_dark=0.86, stains=0.05)
    white, frame = m_plain('white', (244, 244, 240), rough=0.85, noise=0.03), m_plain('frame', (242, 242, 238), noise=0.0)
    field, plate = m_plain('field', (196, 184, 164), rough=0.9, tint=1.0, noise=0.04), m_corrugated('plate', (208, 196, 172), period=0.24, tint=1.0, rough=0.6, metal=0.05)

    def more(ox, z, fh, holes):
        box(holes[0][1] + 0.06, holes[1][0] - 0.06, -0.022, 0.0, z + 0.82, z + 2.38, field)
        box(ox + 4.16, ox + 4.46, -0.024, 0.0, z, z + fh, field)
    flats(134, wall, white, frame, [(0.45, 1.6, 2), (2.65, 1.15, 2)], (4.75, 3.1), front_mat=plate, inner=white, projecting=True, deep=1.0,
          blind=blinds('blind', (214, 206, 190)), drops=(0.0, 0.3, 0.5, 0.0, 0.0), extra=more)


def brick():
    """The brick of Silesia, Łódź and the north: dark red walls, segmental heads, window reveals painted white."""
    wall = m_brick('wall', (178, 100, 78), mortar=(0.44, 0.4, 0.36), tint=0.55, brick=(0.26, 0.08), var=0.26)
    dark = m_brick('dark', (134, 74, 60), mortar=(0.38, 0.34, 0.31), tint=0.4, brick=(0.08, 0.26), var=0.26)
    frame = m_plain('frame', (240, 238, 230), noise=0.0)

    def more(ox, oz, fh, holes):
        for x0, x1, z0, z1 in holes:
            c, r, n = (x0 + x1) / 2, (x1 - x0) / 2 + 0.24, 6     # a flat arch of standing bricks
            at = lambda t, d: (c + t * r, z1 + 0.16 * (1 - t * t) + d)
            for k in range(n):
                p, q = 2 * k / n - 1, 2 * (k + 1) / n - 1
                prism([at(p, 0.0), at(q, 0.0), at(q, 0.27), at(p, 0.27)], -0.05, 0.0, dark)
        for f in range(2):                        # a corbel table
            z = oz + f * fh + fh - 0.24
            for k in range(16):
                x = ox + (k + 0.25) * Cell.W / 16
                box(x, x + 0.25, -0.09, 0.0, z, z + 0.14, dark)
            course(ox, z + 0.14, 0.1, 0.12, wall)
    front(135, wall, frame, frame, [(0.75, 1.05), (2.45, 1.05), (4.75, 1.05), (6.45, 1.05)], 0.8, 2.16, depth=0.14, lights=(2, 1), w=0.05, out=0.015, extra=more,
          strings=())


def limestone():
    """The 1950s in Warsaw and older public buildings: pale slabs, coffers under the windows, fluted pilasters."""
    wall = m_stone('wall', (222, 214, 196), tint=0.6, block=(1.0, 0.75), rough=0.8, var=0.1, joint=0.009)
    trim, frame = m_plain('trim', (228, 221, 205), rough=0.8, tint=0.5, noise=0.08), m_plain('frame', (92, 86, 76), noise=0.0)
    civic(136, wall, trim, frame, lower='flat', upper='point', order='pilaster', lights=(3, 3))


def shops():
    """Street floor: plain shop fronts with lit signs beside a panelled door, an awning over one of them."""
    wall = photo.plaster('wall', (210, 202, 184), courses=0.45, dirt=0.22, tint=0.0)
    trim, wood = m_plain('trim', (222, 214, 196), rough=0.88), m_plain('wood', (70, 62, 46), rough=0.55, noise=0.12)
    grey, red, sign = m_plain('grey', (70, 74, 76), rough=0.4, metal=0.3, noise=0.03), m_plain('red', (142, 46, 42), rough=0.4, noise=0.04), m_plain('sign', (238, 232, 214), rough=0.4, noise=0.0)
    shopfront(137, wall, trim, [(0.4, 2.0, grey, False), (4.35, 3.2, red, True)], (2.85, 1.1), wood, sign=sign, cloth=awning('cloth', (188, 172, 132)))


CELLS = [
    ('poland_tenement', tenement, 'facade', 8.4, 7.4, 2),
    ('poland_painted', painted, 'facade', 8.4, 6.4, 2),
    ('poland_plain', plain, 'facade', 8.0, 5.7, 2),
    ('poland_panel', panel, 'facade', 8.4, 5.6, 2),
    ('poland_brick', brick, 'facade', 8.0, 5.8, 2),
    ('poland_limestone', limestone, 'facade', 8.0, 9.0, 2),
    ('poland_shops', shops, 'ground', 8.0, 4.4, 1),
    ('poland_pantiles', lambda: sheet(clay('tiles', pan=0.24, course_=0.34, wave=1.0, moss=0.2, seed=138)), 'roof', 5.0, 5.0, 0),
]
