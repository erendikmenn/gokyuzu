"""The Argentine and Uruguayan building set (world map: src/maps/world/city-regions.js 'argentina').

Eight cells, in the order of the runtime's regional slots: the French front of Recoleta in imitation Paris stone, the
Italian row house of San Telmo, the smooth flats of the 1930s and 40s, the balconies of every later avenue, plain brick
houses of the suburbs, granite and stone for public buildings, a street floor, the roof terrace of red tiles.
"""
from facade_kit import Cell, box, m_brick, m_corrugated, m_plain, m_stone, periodic
import photo
from barcelona import terrace
from france import guard, iron_mat
from central import blinds, course, drop, rails
from north import balcony, civic, flats, front, shopfront


def cream(name='trim', value=(236, 229, 212), tint=0.2):
    return m_plain(name, value, rough=0.85, noise=0.06, tint=tint)


def french_front():
    """1890-1930, Recoleta, Avenida de Mayo, Barrio Norte: grey-beige render cut like stone, French windows, carved hoods."""
    wall = m_stone('wall', (226, 217, 198), tint=0.9, block=(1.4, 0.5), rough=0.88, var=0.05, joint=0.014)
    trim, frame, iron = cream(tint=0.7), m_plain('frame', (238, 236, 228), noise=0.0), iron_mat()
    roll = blinds('roll', (196, 194, 182))

    def more(ox, oz, fh, holes):
        balcony(holes[0][0] - 0.45, holes[1][1] + 0.45, holes[0][2] - 0.01, iron, trim, out=0.75, step=0.1)
        for i in (2, 3, 4, 7):
            x0, x1, z0, z1 = holes[i]
            box(x0 - 0.25, x1 + 0.25, -0.34, 0.0, z0 - 0.15, z0 - 0.02, trim)
            guard(x0 - 0.2, x1 + 0.2, z0 - 0.02, -0.31, iron)
        for i in (2, 5):
            drop(holes[i], (0.35, 0.6)[i == 5], roll)
        for i in range(4):
            c = (holes[i][0] + holes[i][1]) / 2
            box(c - 0.16, c + 0.16, -0.2, 0.0, holes[i][3] + 0.02, holes[i][3] + 0.38, trim)
        course(ox, oz + fh - 0.42, 0.12, 0.12, trim)
    front(161, wall, trim, frame, [(0.75, 1.1), (2.55, 1.1), (4.95, 1.1), (6.75, 1.1)], 0.95, 2.85, depth=0.22, lights=(2, 1), transom=0.76, w=0.18, out=0.09,
          hoods=('flat', 'flat', 'curve', 'flat', 'none', 'none', 'flat', 'none'), doors=(0, 1, 2, 3, 4, 7), extra=more, strings=((-0.14, 0.18, 0.24),))


def italian():
    """1870-1915, San Telmo, La Boca, Palermo, Montevideo's old city: tall doors with a flat cornice, pilasters, painted render."""
    wall, trim, frame, iron = photo.plaster('wall', (236, 228, 210), dirt=0.24), cream(tint=0.4), m_plain('frame', (92, 70, 50), noise=0.03), iron_mat()

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            if i in (0, 2, 3, 5):
                box(x0 - 0.24, x1 + 0.24, -0.4, 0.0, z0 - 0.15, z0 - 0.02, trim)
                rails(x0 - 0.21, x1 + 0.21, z0 - 0.02, -0.37, iron, h=0.98, step=0.1)
        for x in (ox, ox + 2.8, ox + 5.6):
            box(x - 0.2, x + 0.2, -0.09, 0.0, oz + 0.1, oz + fh - 0.3, trim)
            box(x - 0.2, x + 0.2, -0.09, 0.0, oz + fh + 0.1, oz + Cell.H - 0.3, trim)
            for f in range(2):
                box(x - 0.27, x + 0.27, -0.15, 0.0, oz + f * fh + fh - 0.5, oz + f * fh + fh - 0.3, trim)
        course(ox, oz + fh - 0.3, 0.1, 0.12, trim)
        course(ox, oz + Cell.H - 0.3, 0.1, 0.12, trim)
    front(162, wall, trim, frame, [(0.85, 1.1), (3.65, 1.1), (6.45, 1.1)], 1.0, 2.95, depth=0.22, lights=(2, 2), transom=0.74, w=0.15, out=0.07,
          hoods=('flat',), doors=(0, 1, 2, 3, 4, 5), extra=more, strings=((-0.1, 0.16, 0.26),))


def rational():
    """1930-55, Corrientes, Libertador, the Rambla of Pocitos: smooth grey render, wide roller blinds, small curved-cheeked balconies."""
    wall, edge, frame = photo.plaster('wall', (224, 218, 204), dirt=0.2), m_plain('edge', (232, 227, 214), rough=0.85, tint=0.7, noise=0.06), m_plain('frame', (110, 84, 62), noise=0.02)
    roll, iron = blinds('roll', (170, 146, 112)), iron_mat()

    def more(ox, oz, fh, holes):
        for i, h in enumerate(holes):
            drop(h, (0.3, 0.0, 0.75, 0.0, 0.45, 0.2)[i], roll, y=0.04)
        for f in range(2):
            z = oz + f * fh
            x0, x1 = holes[f * 3 + 1][:2]
            box(x0 - 0.35, x1 + 0.35, -0.8, 0.0, z - 0.02, z + 0.1, edge)
            box(x0 - 0.35, x1 + 0.35, -0.8, -0.72, z + 0.1, z + 0.62, edge)
            for q in (x0 - 0.35, x1 + 0.27):
                box(q, q + 0.08, -0.72, 0.0, z + 0.1, z + 0.62, edge)
            rails(x0 - 0.33, x1 + 0.33, z + 0.62, -0.77, iron, h=0.38, step=0.5)
            course(ox, z + 0.78, 0.07, 0.04, edge)
    front(163, wall, edge, frame, [(0.4, 1.9), (3.2, 1.6), (5.7, 1.9)], 0.9, 2.4, depth=0.16, lights=[(3, 1), (2, 1), (3, 1)], transom=None, fw=0.05, w=0.04, out=0.03,
          doors=(1, 4), extra=more, strings=())


def balconies():
    """1958 to now, Belgrano, Caballito, Rosario, Punta del Este: a balcony from wall to wall, brick or render, blinds, awnings."""
    wall = m_brick('wall', (172, 112, 84), mortar=(0.66, 0.62, 0.56), tint=0.65, var=0.14)
    edge, frame = m_plain('edge', (234, 230, 220), rough=0.9, tint=0.2, noise=0.08), m_plain('frame', (212, 212, 206), rough=0.4, metal=0.3, noise=0.0)
    inner, panel_ = photo.plaster('inner', (232, 226, 212), tint=0.2), m_plain('panel', (228, 222, 208), rough=0.85, tint=0.3, noise=0.07)

    def more(ox, z, fh, holes):
        course(ox, z - 0.12, 0.22, 0.06, edge)
        box(ox + 7.3, ox + 7.85, -0.32, -0.02, z + 0.45, z + 0.95, frame)
        box(ox + 5.12, ox + 5.3, -0.07, 0.0, z, z + fh, edge)
    flats(164, wall, edge, frame, [(5.7, 1.3, 2)], (0.2, 4.8), front_mat=panel_, inner=inner, deep=1.05,
          blind=blinds('blind', (206, 190, 160)), drops=(0.3, 0.8), extra=more, projecting=False)


def brick_house():
    """Greater Buenos Aires, Córdoba, Rosario: common brick, some of it whitewashed, concrete lintels, grilles, a blind."""
    wall, trim = m_brick('wall', (178, 104, 76), mortar=(0.64, 0.6, 0.54), tint=0.75, var=0.2), m_plain('trim', (222, 216, 204), rough=0.9, tint=0.2, noise=0.1)
    frame, iron, roll = m_plain('frame', (232, 230, 224), noise=0.0), iron_mat(), blinds('roll', (222, 216, 200))
    render_ = photo.plaster('render', (232, 226, 212), dirt=0.24, tint=0.6)

    def more(ox, oz, fh, holes):
        box(ox, ox + Cell.W, -0.03, 0.0, oz, oz + 0.62, render_)
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            box(x0 - 0.18, x1 + 0.18, -0.04, 0.0, z1 + 0.02, z1 + 0.24, trim)
            if i in (0, 1, 2):
                n = round((x1 - x0) / 0.15)
                for k in range(1, n):
                    q = x0 + k * (x1 - x0) / n
                    box(q - 0.01, q + 0.01, -0.09, -0.07, z0, z1, iron)
                for z in (z0 + 0.1, (z0 + z1) / 2, z1 - 0.1):
                    box(x0 - 0.03, x1 + 0.03, -0.1, -0.06, z - 0.015, z + 0.015, iron)
            drop(h, (0.3, 0.0, 0.5, 0.0, 0.6, 0.2)[i], roll, y=0.03)
        course(ox, oz + fh - 0.12, 0.2, 0.035, trim)
        course(ox, oz + Cell.H - 0.12, 0.2, 0.035, trim)
    front(165, wall, trim, frame, [(0.8, 1.4), (3.4, 0.7), (5.4, 1.4)], 0.95, 2.15, depth=0.12, lights=[(2, 1), (1, 1), (2, 1)], transom=None, fw=0.05, w=0.05, out=0.02,
          extra=more, strings=())


def public():
    """Congress, the courts, banks, Retiro: grey granite and pale stone, arches below, pointed pediments, half columns."""
    wall = m_stone('wall', (228, 222, 208), tint=0.45, block=(1.33, 0.6), rough=0.82, var=0.07, joint=0.012)
    civic(166, wall, cream('stone', (238, 232, 218), tint=0.3), m_plain('frame', (70, 58, 46), noise=0.0), lower='arch', upper='point', order='column')


def shops():
    """Street floor: a café in dark wood, a kiosk with its awning, the tall double door of the house, granite below."""
    wall, trim = m_stone('wall', (206, 198, 182), tint=0.0, block=(1.33, 0.5), rough=0.85, var=0.07, joint=0.012), cream(tint=0.0)
    wood, dark, green = m_plain('wood', (66, 44, 30), rough=0.4, noise=0.08), m_plain('dark', (48, 34, 26), rough=0.4, noise=0.06), m_plain('green', (28, 58, 46), rough=0.45)
    shopfront(167, wall, trim, [(0.4, 2.6, dark, True), (5.35, 2.3, green, False)], (3.5, 1.35), wood, sign=m_plain('sign', (216, 188, 116), rough=0.4, noise=0.0),
              cloth=m_corrugated('cloth', (120, 34, 36), period=0.4, tint=0.0, rough=0.95, metal=0.0))


CELLS = [
    ('argentina_paris', french_front, 'facade', 8.4, 7.2, 2),
    ('argentina_italiana', italian, 'facade', 8.4, 7.6, 2),
    ('argentina_racional', rational, 'facade', 8.0, 6.0, 2),
    ('argentina_balcones', balconies, 'facade', 8.0, 5.8, 2),
    ('argentina_ladrillo', brick_house, 'facade', 8.0, 5.8, 2),
    ('argentina_piedra', public, 'facade', 8.0, 9.0, 2),
    ('argentina_locales', shops, 'ground', 8.0, 4.4, 1),
    ('argentina_azotea', terrace, 'roof', 5.6, 5.6, 0),
]
