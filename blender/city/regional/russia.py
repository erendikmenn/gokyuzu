"""The Russian building set (world map: src/maps/world/city-regions.js 'russia').

Eight cells, in the order of the runtime's regional slots: the yellow and white of the classicist streets, the heavy
blocks of the 1930s to 1950s, the five-storey brick block of around 1960, the panel tower, the log house with carved
window boards, stone for public buildings, a street floor and a roof of painted sheet metal.
"""
from facade_kit import Cell, box, m_brick, m_corrugated, m_plain, m_siding, m_stone, prism
import photo
from italy import arch, ring
from central import blinds, course, sheet
from north import awning, civic, flats, front, hood, seams, shopfront


def classic():
    """Old Moscow and St Petersburg: strong colour behind white pilasters, straight hoods, white fields and garlands."""
    wall = photo.plaster('wall', (240, 236, 224), dirt=0.14)
    white, frame = m_plain('white', (245, 243, 236), rough=0.88, tint=0.06, noise=0.05), m_plain('frame', (214, 206, 190), noise=0.0)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            if i > 3:
                box(x0 - 0.04, x1 + 0.04, -0.03, 0.0, z1 + 0.22, z1 + 0.46, white)
                for k in range(3):
                    box(c - 0.38 + k * 0.29, c - 0.2 + k * 0.29, -0.07, 0.0, z1 + 0.27 - 0.04 * (k == 1), z1 + 0.41 - 0.04 * (k == 1), white)
            else:
                box(c - 0.13, c + 0.13, -0.17, 0.0, z1 + 0.02, z1 + 0.22, white)
        for x in (ox, ox + Cell.W / 2):           # a pilaster through both storeys
            box(x - 0.27, x + 0.27, -0.1, 0.0, oz + 0.12, oz + Cell.H - 0.5, white)
            box(x - 0.36, x + 0.36, -0.16, 0.0, oz + Cell.H - 0.5, oz + Cell.H - 0.24, white)
        for k in range(26):
            x = ox + (k + 0.5) * Cell.W / 26
            box(x - 0.07, x + 0.07, -0.16, 0.0, oz + Cell.H - 0.24, oz + Cell.H - 0.12, white)
    front(171, wall, white, frame, [(0.72, 1.05), (2.42, 1.05), (4.92, 1.05), (6.62, 1.05)], 0.86, 2.76, depth=0.16, transom=0.7, w=0.13, out=0.06,
          hoods=('flat', 'point', 'flat', 'flat', 'none', 'none', 'none', 'none'), aprons=(4, 5, 6, 7), strings=((-0.12, 0.13, 0.2),), extra=more)


def stalin():
    """Tverskaya, Kutuzovsky, Nevsky's later blocks: stone-coloured facing, wide windows in stucco frames, a bay with
    balustraded balconies, rosettes under a deep string course."""
    wall = m_stone('wall', (224, 212, 188), tint=0.9, block=(1.05, 0.52), rough=0.86, var=0.06, joint=0.012)
    trim, frame = m_plain('trim', (236, 226, 205), rough=0.86, tint=0.6, noise=0.08), m_plain('frame', (150, 122, 94), rough=0.6, noise=0.06)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            if i % 4 == 1:                        # a balcony with stone balusters
                a, e = x0 - 0.4, x1 + 0.4
                box(a, e, -0.95, 0.0, z0 - 0.24, z0 - 0.04, trim)
                n = 11
                for k in range(n):
                    x = a + 0.1 + k * (e - a - 0.2) / (n - 1)
                    box(x - 0.055, x + 0.055, -0.9, -0.8, z0 - 0.04, z0 + 0.8, trim)
                box(a - 0.03, e + 0.03, -0.98, -0.74, z0 + 0.8, z0 + 0.94, trim)
                for x in (a + 0.2, e - 0.45):
                    prism([(x, z0 - 0.24), (x + 0.25, z0 - 0.24), (x + 0.25, z0 - 0.6), (x, z0 - 0.6)], -0.5, 0.0, trim)
            if i in (2, 3):
                box(c - 0.16, c + 0.16, -0.16, 0.0, z1 + 0.02, z1 + 0.24, trim)
        for k in range(8):                        # rosettes
            x = ox + (k + 0.5) * Cell.W / 8
            for r, o in ((0.17, 0.05), (0.09, 0.09)):
                box(x - r, x + r, -o, 0.0, oz + Cell.H - 0.34 - r, oz + Cell.H - 0.34 + r, trim)
    front(172, wall, trim, frame, [(0.6, 1.25), (2.5, 1.1), (4.75, 1.25), (6.6, 1.25)], 0.84, 2.76, depth=0.2, lights=(2, 1), transom=0.68, w=0.16, out=0.09,
          hoods=('none', 'none', 'flat', 'none', 'none', 'none', 'none', 'none'), doors=(1, 5), strings=((-0.12, 0.14, 0.26), (0.03, 0.1, 0.13)), extra=more)


def khrushchev():
    """The five-storey block: pale sand-lime brick, small plain windows, thin balconies, half of them glazed in."""
    wall = m_brick('wall', (214, 206, 190), mortar=(0.56, 0.53, 0.49), tint=0.8, brick=(0.25, 0.088), var=0.12)
    edge, frame = m_plain('edge', (206, 202, 192), rough=0.95, tint=0.2, noise=0.14), m_plain('frame', (232, 230, 222), noise=0.0)
    cover = m_corrugated('cover', (196, 188, 170), period=0.13, tint=0.8, rough=0.8, metal=0.0)
    tin = m_plain('tin', (146, 146, 142), rough=0.5, metal=0.4, noise=0.08)

    def more(ox, z, fh, holes):
        for h in holes:
            box(h[0] - 0.08, h[1] + 0.08, -0.12, 0.0, h[2] - 0.1, h[2] - 0.055, tin)
    flats(173, wall, edge, frame, [(0.6, 1.35, 2), (2.6, 1.35, 2)], (4.7, 2.95), front_mat=cover, inner=edge, projecting=True, deep=0.85, glazed=(1,), depth=0.13, extra=more)


def panel():
    """The panel towers of 1970-2000: slabs faced with small blue-grey or white tiles, open joints, deep loggias."""
    fh = Cell.H / 2
    from facade_kit import m_concrete
    wall = m_concrete('wall', (230, 227, 219), tint=1.0, joints=(Cell.W / 2, fh), joint_dark=0.42, stains=0.12)
    edge, frame = m_plain('edge', (236, 234, 227), rough=0.9, tint=0.2, noise=0.05), m_plain('frame', (236, 236, 230), noise=0.0)
    inner, cover = m_plain('inner', (190, 188, 180), rough=0.95, tint=0.3), m_plain('cover', (206, 202, 192), rough=0.85, tint=1.0, noise=0.08)

    def more(ox, z, fh, holes):
        box(ox + 0.3, ox + 3.95, -0.02, 0.0, z + 0.3, z + 0.68, cover)        # the coloured belt of the later series
        box(ox + 0.3, ox + 0.42, -0.018, 0.0, z + 0.68, z + 2.5, cover)
    flats(174, wall, edge, frame, [(0.6, 1.5, 2), (2.65, 1.2, 2)], (4.5, 3.4), front_mat=cover, inner=inner, blind=blinds(), drops=(0.0, 0.0, 0.4, 0.0, 0.0), glazed=(0,), extra=more)


def logs():
    """The wooden house of villages and Siberian towns: lying logs, carved boards around the windows in white and blue."""
    wall = m_siding('wall', (226, 214, 194), board=0.24, tint=1.0, rough=0.9, shadow=0.5)
    white, blue = m_plain('white', (240, 238, 229), rough=0.82, noise=0.05), m_plain('blue', (92, 132, 158), rough=0.7, tint=0.15, noise=0.08)
    frame = m_plain('frame', (243, 242, 235), noise=0.0)

    def more(ox, oz, fh, holes):
        for x0, x1, z0, z1 in holes:
            c = (x0 + x1) / 2
            for x in (x0 - 0.36, x1 + 0.13):      # narrow shutters beside the frame
                box(x, x + 0.23, -0.055, 0.0, z0 - 0.02, z1 + 0.02, blue)
                box(x + 0.05, x + 0.18, -0.075, 0.0, z0 + 0.12, z1 - 0.12, white)
            box(x0 - 0.42, x1 + 0.42, -0.12, 0.0, z1 + 0.13, z1 + 0.2, white)
            prism([(x0 - 0.3, z1 + 0.2), (x1 + 0.3, z1 + 0.2), (x1 + 0.12, z1 + 0.42), (c, z1 + 0.62), (x0 - 0.12, z1 + 0.42)], -0.08, 0.0, white)
            prism([(c - 0.22, z1 + 0.26), (c + 0.22, z1 + 0.26), (c, z1 + 0.5)], -0.1, 0.0, blue)
            box(x0 - 0.3, x1 + 0.3, -0.07, 0.0, z0 - 0.36, z0 - 0.13, white)
            for k in range(4):
                x = x0 - 0.18 + k * (x1 - x0 + 0.18) / 3
                box(x, x + 0.16, -0.085, 0.0, z0 - 0.31, z0 - 0.18, blue)
        for x in (ox, ox + Cell.W / 2):           # log ends at the corners
            box(x - 0.13, x + 0.13, -0.13, 0.0, oz, oz + Cell.H, wall)
    front(175, wall, white, frame, [(0.75, 0.85), (2.5, 0.85), (4.75, 0.85), (6.5, 0.85)], 0.9, 2.08, depth=0.08, lights=(2, 1), transom=0.68, fw=0.05, w=0.12, out=0.05,
          strings=(), extra=more)


def stone():
    """Ministries, theatres, stations: warm grey stone, arches between rusticated piers, columns above."""
    wall = m_stone('wall', (218, 208, 188), tint=0.6, block=(1.33, 0.64), rough=0.85, var=0.13, joint=0.013)
    trim, frame = m_plain('trim', (228, 219, 201), rough=0.83, tint=0.5, noise=0.1), m_plain('frame', (110, 86, 64), noise=0.0)
    civic(176, wall, trim, frame, lower='arch', upper='point', order='column', lights=(3, 4))


def shops():
    """Street floor: tall panes over a granite base, a lit sign band, a heavy door."""
    wall = m_stone('wall', (204, 192, 168), tint=0.0, block=(1.0, 0.55), rough=0.86, var=0.08, joint=0.014)
    trim, wood = m_plain('trim', (218, 207, 184), rough=0.86, noise=0.08), m_plain('wood', (92, 60, 38), rough=0.5, noise=0.14)
    dark, wine, sign = m_plain('dark', (54, 56, 58), rough=0.4, metal=0.3, noise=0.03), m_plain('wine', (108, 40, 42), rough=0.4, noise=0.05), m_plain('sign', (240, 222, 168), rough=0.4, noise=0.0)
    shopfront(177, wall, trim, [(0.4, 3.2, dark, False), (5.85, 1.8, wine, False)], (4.3, 1.1), wood, sign=sign, sill=0.7)


CELLS = [
    ('russia_classic', classic, 'facade', 8.4, 6.8, 2),
    ('russia_stalin', stalin, 'facade', 8.4, 6.8, 2),
    ('russia_khrushchev', khrushchev, 'facade', 8.2, 5.5, 2),
    ('russia_panel', panel, 'facade', 8.4, 5.6, 2),
    ('russia_logs', logs, 'facade', 8.0, 5.5, 2),
    ('russia_stone', stone, 'facade', 8.0, 9.0, 2),
    ('russia_shops', shops, 'ground', 8.0, 4.4, 1),
    ('russia_sheet', lambda: sheet(seams('sheet', bay=0.83, seed=178)), 'roof', 5.0, 5.0, 0),
]
