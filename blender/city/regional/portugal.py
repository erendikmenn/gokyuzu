"""The Portuguese building set (world map: src/maps/world/city-regions.js 'portugal').

Eight cells, in the order of the runtime's regional slots: the frame of limestone that rebuilt Lisbon after 1755, the
plain rendered house, the front of printed tiles (azulejos), the block of flats with closed verandas, the whitewashed
house of the south with its coloured bands, lioz limestone for public buildings, an arched street floor, barrel tiles.
"""
from facade_kit import Cell, Mat, _coords, _math, _mul_color, box, m_corrugated, m_plain, m_stone, pnoise, srgb
import photo
from france import iron_mat
from italy import shutters
from central import blinds, course, drop, rails
from north import balcony, civic, flats, front, shopfront
from spain import clay_roof, pots_on


def lioz(name='lioz', value=(232, 224, 208), tint=0.12):
    """The pale limestone around every opening of Lisbon."""
    return m_plain(name, value, rough=0.75, noise=0.08, tint=tint)


def azulejo(name, tile=0.16):
    """Printed tiles, neutral: blue, green, ochre and white come from the tint. A rosette in every tile, a small
    diamond where four meet, pale joints."""
    m = Mat(name, tint=1.0, rough=0.32)
    nt = m.nt
    axes = []
    for s, length in zip(_coords(nt), (Cell.W, Cell.H)):
        f = _math(nt, 'FRACT', _math(nt, 'MULTIPLY', s, round(length / tile) / length))
        axes.append(_math(nt, 'ABSOLUTE', _math(nt, 'SUBTRACT', f, 0.5)))
    far = _math(nt, 'SQRT', _math(nt, 'ADD', *(_math(nt, 'MULTIPLY', a, a) for a in axes)))
    cross = _math(nt, 'ADD', *axes)
    less = lambda a, b: _math(nt, 'LESS_THAN', a, b)
    circle = _math(nt, 'SUBTRACT', less(far, 0.37), less(far, 0.23))
    ink = _math(nt, 'MAXIMUM', _math(nt, 'MAXIMUM', circle, less(cross, 0.13)), _math(nt, 'GREATER_THAN', cross, 0.8))
    f = _math(nt, 'MULTIPLY_ADD', ink, -0.4, 1.0)
    joint = _math(nt, 'GREATER_THAN', _math(nt, 'MAXIMUM', *axes), 0.47)
    f = _math(nt, 'MULTIPLY_ADD', joint, -0.16, f)
    old = pnoise(nt, scale=1.1, detail=4, rough=0.6, seed=141, stretch=(1.4, 0.5))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', old, 0.3, 0.85))
    m.color = _mul_color(nt, srgb((244, 243, 238)), f)
    m.height, m.bump_strength, m.bump_distance = _math(nt, 'SUBTRACT', 1.0, joint), 0.4, 0.006
    return m.finish()


def sash_frame():
    return m_plain('frame', (238, 236, 228), noise=0.0)


def pombaline():
    """Baixa, Chiado, Porto's Ribeira side: strict rows, French windows with iron balconies below, sashes above, stone bands."""
    wall, trim, frame = photo.plaster('wall', (236, 230, 217), dirt=0.16), lioz(), sash_frame()
    iron = iron_mat()

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c = (x0 + x1) / 2
            if i < 4:
                box(x0 - 0.3, x1 + 0.3, -0.42, 0.0, z0 - 0.17, z0 - 0.02, trim)
                rails(x0 - 0.26, x1 + 0.26, z0 - 0.02, -0.39, iron, h=0.98, step=0.11)
                for q in (x0 - 0.26, x1 + 0.23):
                    box(q, q + 0.03, -0.37, 0.0, z0 + 0.9, z0 + 0.95, iron)
            box(c - 0.12, c + 0.12, -0.12, 0.0, z1 - 0.01, z1 + 0.27, trim)
        for x in (ox, ox + Cell.W / 2):       # stone pilasters mark the party walls
            box(x - 0.21, x + 0.21, -0.075, 0.0, oz, oz + Cell.H, trim)
            box(x - 0.16, x + 0.16, -0.1, 0.0, oz + 0.25, oz + Cell.H - 0.35, trim)
    front(141, wall, trim, frame, [(0.65, 1.05), (2.5, 1.05), (4.85, 1.05), (6.7, 1.05)], 0.95, 2.72, depth=0.2, lights=(2, 4), transom=None, fw=0.045,
          w=0.17, out=0.06, hoods=('flat', 'flat', 'flat', 'flat', 'none', 'none', 'none', 'none'), doors=(0, 1, 2, 3), extra=more,
          strings=((-0.12, 0.13, 0.13),))


def plain():
    """Alfama, Bairro Alto, Coimbra: thin painted render, stone frames, one balcony, washing on a line, a drain pipe."""
    wall, trim, frame = photo.plaster('wall', (236, 231, 219), dirt=0.22), lioz(tint=0.2), sash_frame()
    iron, pipe = iron_mat(), m_plain('pipe', (150, 146, 136), rough=0.5, metal=0.3)
    pot, leaf = m_plain('pot', (160, 92, 62), rough=0.9), m_plain('leaf', (72, 100, 48), rough=0.95, noise=0.4)
    linen = [m_plain(f'linen{i}', c, rough=0.95, noise=0.1) for i, c in enumerate([(236, 236, 232), (120, 150, 184), (206, 120, 104)])]
    stile, slats = m_plain('stile', (42, 70, 54), noise=0.02), m_corrugated('slats', (52, 84, 64), period=0.085, tint=0.0, rough=0.65, metal=0.0, axis='v')

    def more(ox, oz, fh, holes):
        for i in (0, 5):
            x0, x1, z0, z1 = holes[i]
            box(x0 - 0.28, x1 + 0.28, -0.44, 0.0, z0 - 0.15, z0 - 0.02, trim)
            rails(x0 - 0.25, x1 + 0.25, z0 - 0.02, -0.41, iron, h=0.96)
            pots_on(x0 - 0.12, 3, 0.4, z0 - 0.02, -0.34, pot, leaf)
        shutters(*holes[2], 'open', slats, stile)
        x0, x1, z0, z1 = holes[1]                # washing below a window
        box(x0 - 0.3, x1 + 0.45, -0.3, -0.285, z0 - 0.27, z0 - 0.255, iron)
        for k, w in enumerate((0.4, 0.34, 0.42)):
            a = x0 - 0.24 + k * 0.5
            box(a, a + w, -0.302 - 0.003 * k, -0.29, z0 - 0.82 + 0.12 * k, z0 - 0.265, linen[k])
        box(ox + 3.93, ox + 4.01, -0.13, -0.04, oz, oz + Cell.H, pipe)
    front(142, wall, trim, frame, [(0.75, 0.95), (2.65, 0.95), (5.75, 1.0)], 0.95, 2.45, depth=0.17, lights=(2, 3), transom=None, fw=0.045, w=0.13, out=0.035,
          doors=(0, 5), extra=more, strings=((-0.05, 0.08, 0.05),))


def tiled():
    """1850-1920, Porto and Lisbon's hills: the whole front in printed tiles between stone frames, balconies of iron."""
    wall, trim, frame, iron = azulejo('tiles'), lioz(tint=0.0), sash_frame(), iron_mat()

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            if i in (4, 7):
                box(x0 - 0.26, x1 + 0.26, -0.4, 0.0, z0 - 0.16, z0 - 0.02, trim)
                rails(x0 - 0.23, x1 + 0.23, z0 - 0.02, -0.37, iron, h=0.96, step=0.11)
        for a, c in ((0, 1), (2, 3)):         # one balcony before two windows
            balcony(holes[a][0] - 0.3, holes[c][1] + 0.3, holes[a][2] - 0.01, iron, trim, out=0.62, step=0.11)
        for x in (ox, ox + Cell.W / 2):
            box(x - 0.17, x + 0.17, -0.06, 0.0, oz, oz + Cell.H, trim)
        course(ox, oz + fh - 0.42, 0.1, 0.05, trim)
    front(143, wall, trim, frame, [(0.55, 1.05), (2.4, 1.05), (4.55, 1.05), (6.4, 1.05)], 0.9, 2.62, depth=0.2, lights=(2, 1), transom=0.74,
          w=0.15, out=0.07, doors=(0, 1, 2, 3, 4, 7), extra=more, strings=((-0.12, 0.14, 0.16),))


def verandas():
    """1955-1995: pale render, exposed slab edges, roller blinds, and the veranda that half the owners have glazed in."""
    wall = photo.plaster('wall', (234, 230, 219), dirt=0.18)
    edge, frame = m_plain('edge', (238, 234, 224), rough=0.9, tint=0.35, noise=0.06), m_plain('frame', (206, 208, 206), rough=0.4, metal=0.3, noise=0.0)
    inner, panel_ = photo.plaster('inner', (218, 210, 194), tint=0.4), m_plain('panel', (214, 200, 176), rough=0.7, tint=0.8, noise=0.07)

    def more(ox, z, fh, holes):
        course(ox, z - 0.1, 0.17, 0.06, edge)
        box(ox + 7.05, ox + 7.6, -0.3, -0.02, z + 0.6, z + 1.0, frame)    # an air conditioner
    flats(144, wall, edge, frame, [(4.35, 1.4, 2), (6.4, 0.6, 1)], (0.35, 3.3), front_mat=panel_, inner=inner, deep=1.0,
          blind=blinds('blind', (222, 216, 198)), drops=(0.35, 0.0, 0.8, 0.5), glazed=(1,), extra=more)


def south():
    """Alentejo and Algarve: limewash, bands of blue or ochre around the openings and along the foot, small windows."""
    wall, frame = photo.plaster('wall', (241, 239, 232), dirt=0.07), sash_frame()
    blue, ochre = m_plain('blue', (76, 112, 160), rough=0.85, noise=0.1), m_plain('ochre', (218, 170, 84), rough=0.85, noise=0.1)
    pot, leaf, flower = m_plain('pot', (164, 94, 62), rough=0.9), m_plain('leaf', (70, 100, 50), rough=0.95, noise=0.4), m_plain('flower', (188, 52, 74), rough=0.9, noise=0.4)
    slats = m_corrugated('slats', (58, 88, 70), period=0.085, tint=0.0, rough=0.65, metal=0.0, axis='v')

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            m = ochre if (x0 - ox) > Cell.W / 2 else blue
            for q in (x0 - 0.17, x1):
                box(q, q + 0.17, -0.026, 0.0, z0 - 0.17, z1 + 0.17, m)
            box(x0, x1, -0.024, 0.0, z1, z1 + 0.17, m)
            box(x0, x1, -0.022, 0.0, z0 - 0.17, z0 - 0.07, m)
            box(x0 - 0.05, x1 + 0.05, -0.12, 0.0, z0 - 0.07, z0, wall)
            if i in (1, 3):
                drop((x0, x1, z0, z1), (1.0, 0.45)[i == 3], slats)
            if i in (0, 5):
                pots_on(x0 + 0.1, 2, 0.4, z0, -0.02, pot, leaf)
                box(x0 + 0.12, x0 + 0.62, -0.055, 0.1, z0 + 0.42, z0 + 0.52, flower)
        half = Cell.W / 2                      # each house has its own colour at the foot
        for f in range(2):
            z = oz + f * fh
            box(ox + 0.02, ox + half - 0.02, -0.02, 0.0, z - 0.02, z + 0.14, blue)
            box(ox + half + 0.02, ox + 2 * half - 0.02, -0.021, 0.0, z - 0.02, z + 0.14, ochre)
        for x in (ox + half - 0.09, ox + 0.0):
            box(x - 0.08, x + 0.08, -0.018, 0.0, oz + 0.14, oz + Cell.H - 0.02, blue if x > ox + 1 else ochre)
    front(145, wall, wall, frame, [(0.85, 0.85), (2.4, 0.6), (4.8, 0.85), (6.45, 0.6)], 1.0, 2.25, depth=0.24, lights=(2, 2), transom=None, fw=0.05, w=0.02, out=0.012,
          strings=(), extra=more)


def limestone():
    """Ministries, churches, stations: ashlar of lioz, round arches below, straight cornices above, flat pilasters."""
    wall = m_stone('wall', (232, 225, 209), tint=0.45, block=(1.33, 0.6), rough=0.8, var=0.08, joint=0.011)
    civic(146, wall, lioz('trim', (238, 231, 216), tint=0.3), m_plain('frame', (54, 78, 66), noise=0.0), lower='arch', upper='flat', order='pilaster', lights=(2, 4))


def shops():
    """Street floor: arches of limestone with a pastelaria and a shop, the tall house door, a dado of tiles."""
    wall, trim = photo.plaster('wall', (222, 214, 196), dirt=0.2, tint=0.0), lioz(tint=0.0)
    wood, dark, red = m_plain('wood', (38, 72, 56), rough=0.45, noise=0.06), m_plain('dark', (52, 40, 32), rough=0.45, noise=0.06), m_plain('red', (124, 36, 34), rough=0.45, noise=0.05)
    shopfront(147, wall, trim, [(0.45, 2.4, dark, False), (5.5, 2.1, red, False)], (3.45, 1.4), wood, sign=m_plain('sign', (226, 210, 160), rough=0.4, noise=0.0), arched=True)


CELLS = [
    ('portugal_pombaline', pombaline, 'facade', 8.4, 7.2, 2),
    ('portugal_plain', plain, 'facade', 7.8, 6.2, 2),
    ('portugal_azulejo', tiled, 'facade', 8.0, 6.8, 2),
    ('portugal_verandas', verandas, 'facade', 8.0, 5.8, 2),
    ('portugal_south', south, 'facade', 8.0, 6.0, 2),
    ('portugal_lioz', limestone, 'facade', 8.0, 9.0, 2),
    ('portugal_shops', shops, 'ground', 8.0, 4.4, 1),
    ('portugal_telha', clay_roof, 'roof', 5.0, 5.0, 0),
]
