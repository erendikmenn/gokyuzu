"""The Hungarian building set (world map: src/maps/world/city-regions.js 'hungary').

Eight cells, in the order of the runtime's regional slots: the eclectic apartment house of Pest, the Secession with its
glazed ceramics, the rendered family house, the panel block, the smooth fronts of the 1930s, limestone for public
buildings, an arched street floor and plain red-brown tiles.
"""
from facade_kit import Cell, box, m_brick, m_concrete, m_corrugated, m_plain, m_stone, prism
import photo
from italy import arch, ring
from central import blinds, clay, course, rails, sheet
from north import awning, balcony, civic, flats, front, hood, shopfront


def eclectic():
    """1870-1900: deep channelled render, curved and pointed hoods on consoles, a balcony on the main storey."""
    wall = photo.plaster('wall', (230, 223, 206), courses=0.4, dirt=0.2)
    trim, frame = m_plain('trim', (240, 234, 219), rough=0.88, tint=0.65, noise=0.09), m_plain('frame', (206, 196, 176), noise=0.0)
    iron = m_plain('iron', (46, 46, 46), rough=0.5, metal=0.5, noise=0.0)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            if i < 4:
                for x in (x0 - 0.34, x1 + 0.16):  # half columns beside the windows of the main storey
                    box(x, x + 0.18, -0.16, 0.0, z0 - 0.06, z1 + 0.1, trim)
                    box(x - 0.03, x + 0.21, -0.2, 0.0, z1 + 0.1, z1 + 0.24, trim)
            else:
                for k, (r, h) in enumerate(((0.42, 0.12), (0.26, 0.24), (0.12, 0.34))):
                    box(c - r, c + r, -0.12 - 0.03 * k, 0.0, z1 + 0.18, z1 + 0.18 + h, trim)
        balcony(ox + 2.2, ox + 6.2, oz + 0.12, iron, trim, out=0.95, step=0.14)
        for k in range(16):
            x = ox + (k + 0.5) * Cell.W / 16
            box(x - 0.07, x + 0.07, -0.19, 0.0, oz + fh - 0.27, oz + fh - 0.12, trim)
    front(121, wall, trim, frame, [(0.65, 1.1), (2.5, 1.1), (4.8, 1.1), (6.65, 1.1)], 0.9, 3.0, depth=0.24, w=0.15, out=0.09,
          hoods=('curve', 'point', 'point', 'curve', 'none', 'none', 'none', 'none'), aprons=(4, 5, 6, 7), doors=(1, 2), extra=more,
          strings=((-0.12, 0.13, 0.25), (0.03, 0.1, 0.14)))


def secession():
    """1900-1914: smooth walls, round-headed windows, bands and buttons of green and yellow Zsolnay tiles."""
    wall = photo.plaster('wall', (238, 234, 222), dirt=0.14)
    trim, frame = m_plain('trim', (240, 236, 224), rough=0.85, tint=0.7, noise=0.06), m_plain('frame', (222, 214, 196), noise=0.0)
    green, gold, brick = m_plain('green', (62, 112, 88), rough=0.25, noise=0.12), m_plain('gold', (204, 158, 72), rough=0.25, noise=0.12), m_brick('band', (176, 100, 72), tint=0.1, brick=(0.25, 0.077), var=0.2)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c, r = (x0 + x1) / 2, (x1 - x0) / 2
            if i > 3:                             # a horseshoe of tiles around the upper windows
                arch(x0, x1, z1 - r, wall, 0.17)
                ring(x0, x1, z1 - r, green, w=0.14, out=0.05)
                for q in (x0 - 0.14, x1):
                    box(q, q + 0.14, -0.045, 0.0, z0 + 0.2, z1 - r, green)
                for k in range(3):
                    box(c - 0.42 + k * 0.34, c - 0.26 + k * 0.34, -0.07, 0.0, z0 - 0.5, z0 - 0.34, gold)
            else:
                for q in (x0 - 0.32, x1 + 0.12):  # whiplash strips which end in a button
                    box(q, q + 0.2, -0.05, 0.0, z0 - 0.5, z1 + 0.05, trim)
                    box(q + 0.03, q + 0.17, -0.09, 0.0, z1 + 0.05, z1 + 0.19, gold)
                box(x0 - 0.02, x1 + 0.02, -0.055, 0.0, z0 - 0.52, z0 - 0.2, green)
        course(ox, oz + fh - 0.36, 0.22, 0.05, brick)
        for k in range(12):
            x = ox + (k + 0.5) * Cell.W / 12
            box(x - 0.07, x + 0.07, -0.075, 0.0, oz + fh - 0.32, oz + fh - 0.18, gold)
        for x in (ox, ox + Cell.W / 2):
            box(x - 0.16, x + 0.16, -0.12, 0.0, oz + 0.1, oz + fh - 0.36, trim)
    front(122, wall, trim, frame, [(0.75, 1.1), (2.5, 1.1), (4.95, 1.1), (6.7, 1.1)], 0.9, 2.8, depth=0.17, lights=(3, 1), w=0.08, out=0.035,
          strings=((-0.1, 0.12, 0.16),), extra=more, arched=(4, 5, 6, 7))


def plain():
    """The family house: scraped render over a dark base line, wide windows with roller blinds, one ornament."""
    wall = photo.plaster('wall', (236, 230, 216), dirt=0.2)
    band_, frame = m_plain('band', (244, 240, 230), rough=0.9, tint=0.2), m_plain('frame', (238, 236, 228), noise=0.0)
    roll, base, pipe = blinds('blind', (214, 204, 178)), m_plain('base', (176, 160, 140), rough=0.95, tint=0.5, noise=0.12), m_plain('pipe', (150, 148, 142), rough=0.5, metal=0.4, noise=0.05)

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            share = (0.0, 0.4, 0.0, 1.0, 0.7, 0.0)[i]
            box(x0 - 0.04, x1 + 0.04, -0.07, 0.0, z1 - 0.02, z1 + 0.18, frame)
            if share:
                box(x0 + 0.02, x1 - 0.02, 0.02, 0.07, z1 - share * (z1 - z0), z1 - 0.01, roll)
        for f in range(2):
            course(ox, oz + f * fh + 0.05, 0.3, 0.03, base)
        for k in range(4):                        # diamonds between the windows
            z = oz + fh * (k // 2) + 1.2 + 0.5 * (k % 2)
            prism([(ox + 5.42, z), (ox + 5.57, z + 0.2), (ox + 5.42, z + 0.4), (ox + 5.27, z + 0.2)], -0.03, 0.0, base)
        box(ox + 3.95, ox + 4.03, -0.15, -0.05, oz, oz + Cell.H, pipe)
    front(123, wall, band_, frame, [(0.7, 1.7), (2.95, 0.7), (5.95, 1.5)], 0.95, 2.3, depth=0.15, transom=None, w=0.1, out=0.04, strings=((-0.04, 0.09, 0.045),), extra=more)


def panel():
    """Panel blocks of the 1970s: pebble-dashed slabs with wide dark joints, steel window strips, closed loggias."""
    W, fh = Cell.W, Cell.H / 2
    wall = m_concrete('wall', (222, 214, 198), tint=1.0, joints=(W / 3, fh), joint_dark=0.45, stains=0.2)
    edge, frame = m_plain('edge', (232, 228, 218), rough=0.9, tint=0.3, noise=0.06), m_plain('frame', (232, 232, 226), noise=0.0)
    inner, cover = m_plain('inner', (202, 196, 184), rough=0.95, tint=0.5), m_corrugated('cover', (206, 196, 172), period=0.12, tint=0.9, rough=0.7, metal=0.0)
    flats(124, wall, edge, frame, [(0.45, 1.75, 2), (2.95, 1.0, 2)], (4.6, 3.15), front_mat=cover, inner=inner, blind=blinds(), drops=(0.0, 0.45, 1.0, 0.0, 0.3), glazed=(1,))


def smooth():
    """New Leopold Town, 1930s: flat pale render, windows drawn into bands, balconies with solid fronts."""
    wall = photo.plaster('wall', (236, 231, 218), dirt=0.17)
    edge, frame = m_plain('edge', (242, 238, 227), rough=0.9, tint=0.7, noise=0.05), m_plain('frame', (150, 112, 80), rough=0.6, noise=0.08)
    line = m_stone('line', (208, 190, 158), tint=0.4, block=(0.5, 0.25), rough=0.6, var=0.12, joint=0.01)

    def more(ox, z, fh, holes):
        a, c = holes[0][0], holes[-1][1]
        for dz in (0.76, 2.33):
            box(a - 0.12, c + 0.12, -0.1, 0.0, z + dz, z + dz + 0.1, edge)
        for p, q in zip(holes, holes[1:]):
            box(p[1] + 0.02, q[0] - 0.02, -0.03, 0.0, z + 0.86, z + 2.33, line)
    flats(125, wall, edge, frame, [(0.4, 1.7, 3), (2.4, 1.3, 2)], (4.4, 3.2), front_mat=edge, inner=edge, projecting=True, deep=0.9,
          blind=blinds('blind', (190, 160, 118)), drops=(0.3, 0.0, 0.0, 0.8, 0.0), extra=more)


def stone():
    """Opera, ministries, stations: pale limestone, round heads in both storeys, half columns."""
    wall = m_stone('wall', (224, 217, 200), tint=0.6, block=(1.33, 0.64), rough=0.84, var=0.12, joint=0.013)
    trim, frame = m_plain('trim', (230, 224, 208), rough=0.82, tint=0.5, noise=0.1), m_plain('frame', (96, 78, 60), noise=0.0)
    civic(126, wall, trim, frame, lower='flat', upper='arch', order='column', lights=(2, 4))


def shops():
    """Street floor: two round arches with dark shop fronts and the carriage door of the house between them."""
    wall = photo.plaster('wall', (208, 198, 178), courses=0.4, dirt=0.22, tint=0.0)
    trim, wood = m_plain('trim', (220, 211, 192), rough=0.88), m_plain('wood', (88, 58, 38), rough=0.55, noise=0.14)
    dark, brown, sign = m_plain('dark', (44, 48, 50), rough=0.35, noise=0.03), m_plain('brown', (96, 64, 44), rough=0.5, noise=0.1), m_plain('sign', (232, 224, 200), rough=0.4, noise=0.0)
    shopfront(127, wall, trim, [(0.45, 2.5, dark, False), (5.45, 2.2, brown, False)], (3.45, 1.45), wood, sign=sign, arched=True)


CELLS = [
    ('hungary_eclectic', eclectic, 'facade', 8.4, 7.6, 2),
    ('hungary_secession', secession, 'facade', 8.4, 6.8, 2),
    ('hungary_plain', plain, 'facade', 8.0, 5.8, 2),
    ('hungary_panel', panel, 'facade', 8.2, 5.6, 2),
    ('hungary_smooth', smooth, 'facade', 8.0, 6.0, 2),
    ('hungary_stone', stone, 'facade', 8.0, 9.0, 2),
    ('hungary_shops', shops, 'ground', 8.0, 4.4, 1),
    ('hungary_tiles', lambda: sheet(clay('tiles', pan=0.18, course_=0.16, wave=0, moss=0.3, seed=128)), 'roof', 5.0, 5.0, 0),
]
