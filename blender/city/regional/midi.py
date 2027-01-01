"""The set of southern France (world map: src/maps/world/city-regions.js 'midi'): Provence, the Riviera and Monaco,
Languedoc, Lyon, Toulouse, Bordeaux, Corsica.

Eight cells, in the order of the runtime's regional slots: the painted house of old Nice with its louvred shutters,
the rough render of a Provençal town, the pale stone house of Marseille and Bordeaux, the Riviera block with terraces along
the whole front, the seaside hotel of 1900, white limestone for public buildings, a street floor with awnings and the
round tiles of the south.
"""
import random

from facade_kit import Cell, box, m_corrugated, m_plain, m_siding, m_stone, reveal, periodic, wall_with_holes
import photo
from france import guard, iron_mat
from italy import arch, glass, pick, ring, shutters, window
from central import course, rails
from north import civic, front, shopfront
from spain import awning, canvas, clay_roof, pots_on


def slats(name, colour):
    """Persiennes: painted louvres, and the darker stile that holds them."""
    return m_siding(name, colour, board=0.085, tint=0.0, rough=0.65, shadow=0.5), m_plain(name + '_stile', tuple(round(c * 0.86) for c in colour), noise=0.02)


def limestone(name='stone', value=(236, 229, 212), tint=0.25):
    return m_plain(name, value, rough=0.82, noise=0.08, tint=tint)


def nice():
    """Old Nice, Menton, the port: smooth ochre or rose paint, flat painted frames, tall shutters in pale green and blue."""
    wall, trim, frame = photo.plaster('wall', (238, 230, 214), dirt=0.13), m_plain('trim', (244, 238, 224), rough=0.9, tint=0.3, noise=0.06), m_plain('frame', (232, 230, 222), noise=0.0)
    green, blue, iron = slats('green', (126, 158, 132)), slats('blue', (124, 150, 166)), iron_mat()

    def more(ox, oz, fh, holes):
        for i, h in enumerate(holes):
            shutters(*h, ('open', 'half', 'open', 'closed', 'open', 'open', 'half', 'closed')[i], *(blue if (h[0] - ox) > Cell.W / 2 else green))
            x0, x1, z0, z1 = h
            if i in (0, 2, 5):
                box(x0 - 0.12, x1 + 0.12, -0.16, 0.0, z0 - 0.13, z0 - 0.02, trim)
                guard(x0 - 0.02, x1 + 0.02, z0, -0.12, iron, h=0.9)
            box(x0 - 0.1, x1 + 0.1, -0.021, 0.0, z1 + 0.13, z1 + 0.3, trim)    # painted panels over the windows
        course(ox, oz + fh - 0.3, 0.07, 0.03, trim)
    front(151, wall, trim, frame, [(0.575, 0.95), (2.675, 0.95), (4.775, 0.95), (6.875, 0.95)], 0.75, 2.75, depth=0.2, lights=(2, 3), transom=None, fw=0.05, w=0.1, out=0.02,
          doors=(0, 2, 5), extra=more, strings=((-0.1, 0.12, 0.1),))


def village():
    """Aix's back streets, Avignon, the hill towns: rough lime render, few windows, grey-blue shutters, no ornament."""
    wall, trim, frame = photo.plaster('wall', (234, 226, 208), dirt=0.24), limestone(tint=0.5), m_plain('frame', (214, 210, 198), noise=0.0)
    grey, red = slats('grey', (142, 158, 162)), slats('red', (134, 74, 58))
    pot, leaf, pipe = m_plain('pot', (166, 98, 64), rough=0.9), m_plain('leaf', (92, 112, 74), rough=0.95, noise=0.4), m_plain('pipe', (150, 104, 74), rough=0.6, noise=0.1)

    def more(ox, oz, fh, holes):
        for i, h in enumerate(holes):
            shutters(*h, ('half', 'open', 'open', 'closed')[i], *(red if i % 2 else grey))
            x0, x1, z0, z1 = h
            box(x0 - 0.07, x1 + 0.07, -0.13, 0.0, z0 - 0.09, z0, trim)
            box(x0 - 0.12, x1 + 0.12, -0.018, 0.0, z1, z1 + 0.2, trim)       # a lintel of one stone
        pots_on(holes[1][0] + 0.06, 3, 0.3, holes[1][2], -0.11, pot, leaf)
        box(ox + 4.02, ox + 4.1, -0.13, -0.04, oz, oz + Cell.H, pipe)
    front(152, wall, wall, frame, [(1.35, 0.95), (5.45, 0.95)], 0.85, 2.35, depth=0.24, lights=(2, 3), transom=None, fw=0.05, w=0.02, out=0.01,
          strings=(), extra=more)


def marseille():
    """The narrow houses of Marseille and the streets of Lyon and Bordeaux: smooth stone from Calissanne, tall windows,
    a band course, thin guards of cast iron, white inner blinds."""
    wall = m_stone('wall', (236, 229, 213), tint=0.95, block=(1.17, 0.44), rough=0.85, var=0.07, joint=0.008)
    trim, frame, iron, pale = limestone(tint=0.8), m_plain('frame', (222, 218, 206), noise=0.0), iron_mat(), slats('pale', (196, 196, 184))

    def more(ox, oz, fh, holes):
        for i, h in enumerate(holes):
            x0, x1, z0, z1 = h
            box(x0 - 0.16, x1 + 0.16, -0.2, 0.0, z0 - 0.14, z0 - 0.01, trim)
            guard(x0 - 0.05, x1 + 0.05, z0, -0.17, iron, h=0.88, step=0.11)
            if i in (1, 4, 7):
                shutters(*h, 'closed', *pale)
            if i < 4:
                c = (x0 + x1) / 2
                box(c - 0.15, c + 0.15, -0.14, 0.0, z1 - 0.03, z1 + 0.25, trim)
        box(ox - 0.24, ox + 0.24, -0.06, 0.0, oz, oz + Cell.H, trim)
    front(153, wall, trim, frame, [(0.525, 1.05), (2.625, 1.05), (4.725, 1.05), (6.825, 1.05)], 0.5, 2.85, depth=0.24, lights=(2, 1), transom=0.76, fw=0.06, w=0.14, out=0.05,
          hoods=('flat',) * 4 + ('none',) * 4, doors=tuple(range(8)), extra=more, strings=((-0.12, 0.13, 0.14),))


def terraces():
    """1955-1990, from Marseille's Prado to Cannes: a terrace along every floor, glass or bars before it, sliding doors
    and long striped awnings."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (238, 235, 226), dirt=0.12), m_plain('slab', (242, 240, 232), rough=0.85, tint=0.4, noise=0.05)
    frame, iron = m_plain('frame', (232, 234, 232), noise=0.0), m_plain('iron', (214, 216, 214), rough=0.4, metal=0.3, noise=0.0)
    cloth = canvas([(214, 142, 62), (222, 214, 190), (62, 104, 140)], period=0.42)
    blind = m_corrugated('blind', (232, 228, 214), period=0.055, tint=0.0, rough=0.7, metal=0.0, axis='v')
    screen = m_plain('screen', (120, 146, 150), rough=0.15, metal=0.1, noise=0.0)
    leaf = m_plain('leaf', (74, 104, 58), rough=0.95, noise=0.4)
    gl = glass(154)

    def b(ox, oz):
        rnd = random.Random(154)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.45, ox + 2.45, z + 0.12, z + 2.35), (ox + 2.75, ox + 3.6, z + 0.12, z + 2.35),
                     (ox + 4.45, ox + 6.45, z + 0.12, z + 2.35), (ox + 6.75, ox + 7.6, z + 0.12, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, wall)
                window(*h, pick(gl, rnd), frame, depth=0.14, mullions=(1 if i % 2 else 2, 1), fw=0.06)
                share = (0.0, 0.7, 0.25, 0.0, 0.3, 0.0, 0.0, 1.0)[4 * f + i]
                if share:
                    box(h[0] + 0.01, h[1] - 0.01, 0.03, 0.08, h[3] - share * 2.23, h[3] - 0.005, blind)
            box(ox, ox + W, -1.35, 0.0, z - 0.1, z + 0.09, slab)
            for k in (0, 1):                 # walls between the flats, a railing of bars or of glass
                x = ox + k * W / 2
                box(x - 0.05, x + 0.05, -1.3, 0.0, z + 0.09, z + fh - 0.1, wall)
                a, c = x + 0.05, x + W / 2 - 0.05
                if (k + f) % 2:
                    box(a, c, -1.31, -1.29, z + 0.16, z + 0.98, screen)
                    box(a, c, -1.33, -1.27, z + 0.98, z + 1.04, iron)
                else:
                    rails(a, c, z + 0.09, -1.31, iron, h=1.0, step=0.12)
            i = f                            # one awning to a floor
            a = ox + 0.2 + i * W / 2
            awning(a, a + 3.5, z + fh - 0.16, 1.55, 0.72, cloth[f], y=-0.02)
            for k in range(3):
                x = ox + 0.5 + (1 - i) * W / 2 + k * 0.55
                box(x, x + 0.42, -1.25, -0.95, z + 0.09, z + 1.02 + 0.13 * k, leaf)
    periodic(b)


def seaside():
    """The Riviera of 1880-1914: cream stucco, arched windows between pilasters, garlands, balusters and iron."""
    wall, trim, frame, iron = photo.plaster('wall', (240, 235, 222), courses=0.42, dirt=0.1), m_plain('trim', (247, 243, 232), rough=0.85, tint=0.35, noise=0.06), m_plain('frame', (240, 238, 230), noise=0.0), iron_mat()

    def more(ox, oz, fh, holes):
        for i, (x0, x1, z0, z1) in enumerate(holes):
            c, r = (x0 + x1) / 2, (x1 - x0) / 2
            if i < 4:
                arch(x0, x1, z1 - r, wall, 0.2)
                ring(x0, x1, z1 - r, trim, w=0.14, out=0.09)
                box(c - 0.13, c + 0.13, -0.2, 0.0, z1 - 0.04, z1 + 0.32, trim)
            else:
                for k, q in enumerate((-0.42, -0.2, 0.02, 0.24)):            # a garland under the cornice
                    dz = (0.0, 0.1, 0.1, 0.0)[k]
                    box(c + q, c + q + 0.18, -0.1 - 0.004 * k, 0.0, z1 + 0.2 - dz, z1 + 0.34 - dz, trim)
                box(x0 - 0.2, x1 + 0.2, -0.36, 0.0, z0 - 0.14, z0 - 0.01, trim)
                guard(x0 - 0.16, x1 + 0.16, z0, -0.33, iron, h=0.92)
        for a, c in ((0, 1), (2, 3)):         # a balustrade before a pair of windows
            x0, x1, z = holes[a][0] - 0.3, holes[c][1] + 0.3, holes[a][2] - 0.01
            box(x0, x1, -0.75, 0.0, z - 0.16, z, trim)
            box(x0, x1, -0.75, -0.55, z + 0.78, z + 0.9, trim)
            for q in (x0, (x0 + x1) / 2 - 0.1, x1 - 0.2):
                box(q, q + 0.2, -0.735, -0.565, z, z + 0.78, trim)
            n = 14
            for k in range(n):
                q = x0 + 0.24 + k * (x1 - x0 - 0.52) / (n - 1)
                if abs(q + 0.045 - (x0 + x1) / 2) > 0.16:
                    box(q - 0.01, q + 0.09, -0.7, -0.6, z, z + 0.78, trim)
        for x in (ox, ox + Cell.W / 2):
            for f in range(2):
                box(x - 0.2, x + 0.2, -0.12, 0.0, oz + f * fh + 0.2, oz + (f + 1) * fh - 0.42, trim)
                box(x - 0.28, x + 0.28, -0.2, 0.0, oz + (f + 1) * fh - 0.42, oz + (f + 1) * fh - 0.16, trim)
    front(155, wall, trim, frame, [(0.6, 1.1), (2.5, 1.1), (4.8, 1.1), (6.7, 1.1)], 0.9, 2.85, depth=0.24, lights=(2, 1), transom=0.7, fw=0.055, w=0.13, out=0.07,
          doors=(0, 1, 2, 3, 4, 5, 6, 7), arched=(0, 1, 2, 3), extra=more, strings=((-0.12, 0.14, 0.24), (0.02, 0.08, 0.12)))


def palais():
    """Prefectures, stations, churches: near-white limestone of Provence, arches below, pediments above, half columns."""
    wall = m_stone('wall', (236, 230, 215), tint=0.45, block=(1.33, 0.6), rough=0.82, var=0.07, joint=0.011)
    civic(156, wall, limestone('trim', (240, 234, 220)), m_plain('frame', (206, 202, 190), noise=0.0), lower='arch', upper='point', order='column', lights=(2, 4))


def shops():
    """Street floor: a café and a shop in painted timber below striped awnings, the house door with its fanlight."""
    wall, trim = photo.plaster('wall', (226, 214, 190), dirt=0.2, tint=0.0), limestone(tint=0.0)
    wood, red, sea = m_plain('wood', (112, 132, 122), rough=0.5, noise=0.08), m_plain('red', (150, 58, 42), rough=0.45, noise=0.05), m_plain('sea', (54, 96, 116), rough=0.45, noise=0.05)
    shopfront(157, wall, trim, [(0.4, 2.7, red, True), (5.45, 2.15, sea, True)], (3.6, 1.25), wood, sign=m_plain('sign', (240, 232, 206), rough=0.4, noise=0.0), cloth=canvas([(206, 120, 58)], period=0.44)[0])


CELLS = [
    ('midi_nice', nice, 'facade', 8.4, 6.8, 2),
    ('midi_village', village, 'facade', 8.0, 6.0, 2),
    ('midi_marseille', marseille, 'facade', 8.4, 6.8, 2),
    ('midi_terraces', terraces, 'facade', 8.0, 5.8, 2),
    ('midi_seaside', seaside, 'facade', 8.4, 7.4, 2),
    ('midi_palais', palais, 'facade', 8.0, 9.0, 2),
    ('midi_shops', shops, 'ground', 8.0, 4.4, 1),
    ('midi_canal', clay_roof, 'roof', 5.0, 5.0, 0),
]
