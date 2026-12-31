"""The set of Estonia, Latvia and Lithuania (world map: src/maps/world/city-regions.js 'baltics').

Eight cells, in the order of the runtime's regional slots: the Art Nouveau of Riga, the coloured lime of the old towns,
the boarded wooden house, the Soviet panel block, pale brick, dolomite for public buildings, a street floor and red
pantiles.
"""
from facade_kit import Cell, box, m_brick, m_concrete, m_corrugated, m_plain, m_siding, m_stone, prism
import photo
from italy import arch, ring
from central import blinds, clay, course, sheet
from north import awning, civic, flats, front, hood, shopfront


def nouveau():
    """Alberta iela and its kin, 1900-1914: glazed strips between windows, masks, sunbursts and stepped heads."""
    wall = photo.plaster('wall', (238, 233, 220), dirt=0.16)
    trim, frame = m_plain('trim', (243, 239, 228), rough=0.86, tint=0.5, noise=0.07), m_plain('frame', (218, 210, 190), noise=0.0)
    tile = m_stone('tile', (150, 158, 164), tint=0.2, block=(0.2, 0.1), rough=0.3, var=0.12, joint=0.008)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c, r = (x0 + x1) / 2, (x1 - x0) / 2
            if i < 4:                             # a sunburst over the window and a mask in it
                for k in range(5):
                    t = (k - 2) * 0.42
                    prism([(c + t * 0.5 - 0.05, z1 + 0.16), (c + t * 0.5 + 0.05, z1 + 0.16), (c + t * 1.1 + 0.08, z1 + 0.62 - abs(t) * 0.16), (c + t * 1.1 - 0.08, z1 + 0.62 - abs(t) * 0.16)],
                          -0.09 - 0.01 * (k % 2), 0.0, trim)
                box(c - 0.14, c + 0.14, -0.19, 0.0, z1 + 0.05, z1 + 0.36, trim)
            else:
                arch(x0, x1, z1 - r, wall, 0.18)
                ring(x0, x1, z1 - r, trim, w=0.16, out=0.09)
                box(c - 0.09, c + 0.09, -0.14, 0.0, z1 + 0.06, z1 + 0.42, trim)
            box(x0 - 0.02, x1 + 0.02, -0.03, 0.0, z0 - 0.6, z0 - 0.2, tile)
        for x in (2.2, 6.4):                      # a glazed strip through both storeys
            box(ox + x - 0.16, ox + x + 0.16, -0.035, 0.0, oz + 0.12, oz + Cell.H - 0.14, tile)
            for f in range(2):
                box(ox + x - 0.2, ox + x + 0.2, -0.12, 0.0, oz + f * fh + 2.5, oz + f * fh + 2.86, trim)
    front(161, wall, trim, frame, [(0.75, 1.1), (2.55, 1.1), (4.95, 1.1), (6.75, 1.1)], 0.9, 2.9, depth=0.18, lights=(3, 1), w=0.1, out=0.06,
          strings=((-0.12, 0.12, 0.2), (0.02, 0.08, 0.1)), extra=more, arched=(4, 5, 6, 7))


def lime():
    """Tallinn, Vilnius, old Riga: coloured lime on thick walls, small paned windows deep in plain white frames."""
    wall = photo.plaster('wall', (240, 235, 223), dirt=0.2)
    white, frame = m_plain('white', (243, 240, 230), rough=0.9, tint=0.2, noise=0.05), m_plain('frame', (238, 235, 225), noise=0.0)
    pipe = m_plain('pipe', (118, 120, 118), rough=0.5, metal=0.4, noise=0.05)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            if i in (0, 3, 5, 6):                 # ears of the baroque frame
                for x in (x0 - 0.24, x1 + 0.12):
                    box(x, x + 0.12, -0.05, 0.0, z1 - 0.16, z1 + 0.12, white)
        box(ox + 4.0, ox + 4.09, -0.15, -0.05, oz, oz + Cell.H, pipe)
    front(162, wall, white, frame, [(0.85, 0.9), (2.55, 0.9), (4.95, 0.9), (6.55, 0.9)], 0.95, 2.4, depth=0.22, lights=(2, 3), transom=None, w=0.12, out=0.06,
          hoods=('flat', 'none', 'none', 'flat', 'none', 'none', 'none', 'none'), strings=((-0.1, 0.12, 0.12),), extra=more)


def wood():
    """Kalamaja, Žvėrynas, the seaside: lying boards in soft colours, carved white window boards, a boarded belt."""
    wall = m_siding('wall', (238, 234, 224), board=0.15, tint=1.0, rough=0.85, shadow=0.34)
    white, frame = m_plain('white', (241, 239, 230), rough=0.82, noise=0.05), m_plain('frame', (244, 243, 236), noise=0.0)

    def more(ox, oz, fh, holes):
        for x0, x1, z0, z1 in holes:
            c = (x0 + x1) / 2
            box(x0 - 0.22, x1 + 0.22, -0.11, 0.0, z1 + 0.13, z1 + 0.2, white)
            prism([(x0 - 0.1, z1 + 0.2), (x1 + 0.1, z1 + 0.2), (c, z1 + 0.4)], -0.07, 0.0, white)
            box(x0 - 0.05, x1 + 0.05, -0.035, 0.0, z0 - 0.4, z0 - 0.16, white)
        course(ox, oz + fh - 0.16, 0.2, 0.06, white)
        for k in range(28):                       # the sawn edge of the belt
            x = ox + (k + 0.5) * Cell.W / 28
            prism([(x - 0.12, oz + fh - 0.16), (x + 0.12, oz + fh - 0.16), (x, oz + fh - 0.29)], -0.045, 0.0, white)
        for x in (ox, ox + Cell.W / 2):
            box(x - 0.09, x + 0.09, -0.05, 0.0, oz, oz + Cell.H, white)
    front(163, wall, white, frame, [(0.75, 0.9), (2.35, 0.9), (4.75, 0.9), (6.35, 0.9)], 0.88, 2.16, depth=0.06, lights=(2, 1), transom=0.66, fw=0.05, w=0.13, out=0.045,
          strings=(), extra=more)


def panel():
    """Lasnamäe, Imanta, Lazdynai: grey panels faced with small tiles, loggias closed by their owners one by one."""
    fh = Cell.H / 2
    wall = m_concrete('wall', (220, 216, 206), tint=1.0, joints=(Cell.W / 2, fh), joint_dark=0.5, stains=0.22)
    edge, frame = m_plain('edge', (224, 221, 212), rough=0.9, tint=0.4, noise=0.08), m_plain('frame', (232, 231, 224), noise=0.0)
    inner, cover = m_plain('inner', (196, 192, 182), rough=0.95, tint=0.4), m_corrugated('cover', (198, 192, 178), period=0.16, tint=0.9, rough=0.8, metal=0.0)
    flats(164, wall, edge, frame, [(0.5, 1.45, 2), (2.55, 1.25, 2)], (4.6, 3.2), front_mat=cover, inner=inner, blind=blinds(), drops=(0.0, 0.3, 0.0, 0.0), glazed=(0,))


def silicate():
    """Flats and houses of 1955-1990 in white sand-lime brick, red brick drawn in as bands and window strips."""
    wall = m_brick('wall', (222, 216, 202), mortar=(0.6, 0.58, 0.54), tint=0.8, brick=(0.25, 0.088), var=0.1)
    red = m_brick('red', (172, 98, 74), mortar=(0.5, 0.46, 0.42), tint=0.2, brick=(0.25, 0.088), var=0.2)
    frame, tin = m_plain('frame', (238, 237, 230), noise=0.0), m_plain('tin', (150, 152, 150), rough=0.5, metal=0.4, noise=0.06)

    def more(ox, oz, fh, holes):
        for f in range(2):
            row = holes[f * 4:f * 4 + 4]
            for p, q in ((row[0], row[1]), (row[2], row[3])):
                box(p[1] + 0.05, q[0] - 0.05, -0.02, 0.0, p[2], p[3], red)
            course(ox, oz + f * fh - 0.09, 0.18, 0.022, red)
        for x0, x1, z0, z1 in holes:
            box(x0 - 0.05, x1 + 0.05, -0.1, 0.0, z0 - 0.05, z0 - 0.003, tin)
    front(165, wall, wall, frame, [(0.55, 1.4), (2.55, 1.1), (4.6, 1.4), (6.6, 0.8)], 0.88, 2.3, depth=0.13, lights=(2, 1), transom=None, fw=0.07, w=0.04, out=0.012,
          strings=(), extra=more)


def dolomite():
    """Universities, theatres, banks: grey-yellow stone, arches below, straight hoods and columns above."""
    wall = m_stone('wall', (214, 207, 190), tint=0.6, block=(1.33, 0.56), rough=0.86, var=0.15, joint=0.013)
    trim, frame = m_plain('trim', (222, 215, 199), rough=0.84, tint=0.5, noise=0.11), m_plain('frame', (104, 88, 70), noise=0.0)
    civic(166, wall, trim, frame, lower='arch', upper='flat', order='column', lights=(2, 4))


def shops():
    """Street floor: a painted wooden shop front, a carved double door, a lit café under a round head."""
    wall = photo.plaster('wall', (214, 206, 188), dirt=0.2, tint=0.0)
    trim, wood_ = m_plain('trim', (226, 219, 203), rough=0.88), m_plain('wood', (102, 74, 48), rough=0.5, noise=0.14)
    green, brown, sign = m_plain('green', (58, 78, 66), rough=0.45, noise=0.05), m_plain('brown', (92, 60, 44), rough=0.5, noise=0.08), m_plain('sign', (226, 206, 152), rough=0.4, noise=0.0)
    shopfront(167, wall, trim, [(0.45, 2.1, green, False), (5.0, 2.5, brown, True)], (3.1, 1.2), wood_, sign=sign, cloth=awning('cloth', (112, 48, 46)))


CELLS = [
    ('baltics_nouveau', nouveau, 'facade', 8.4, 7.4, 2),
    ('baltics_lime', lime, 'facade', 8.2, 6.2, 2),
    ('baltics_wood', wood, 'facade', 8.0, 5.5, 2),
    ('baltics_panel', panel, 'facade', 8.4, 5.6, 2),
    ('baltics_silicate', silicate, 'facade', 8.0, 5.6, 2),
    ('baltics_dolomite', dolomite, 'facade', 8.0, 9.0, 2),
    ('baltics_shops', shops, 'ground', 8.0, 4.4, 1),
    ('baltics_pantiles', lambda: sheet(clay('tiles', pan=0.24, course_=0.36, wave=1.0, moss=0.22, seed=168)), 'roof', 5.0, 5.0, 0),
]
