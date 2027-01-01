"""The Brazilian building set (world map: src/maps/world/city-regions.js 'brazil').

Eight cells, in the order of the runtime's regional slots: the sobrado of the old centres, the front of small ceramic
tiles from Copacabana and Higienópolis, the tower with balconies, the concrete sun screens of the modernists, the bare
hollow brick of the hillsides, stone and stucco for public buildings, a street floor of roller doors, colonial tiles.
"""
from facade_kit import Cell, box, m_brick, m_concrete, m_corrugated, m_plain, m_stone, quad, periodic, reveal, wall_with_holes
import random
import photo
from france import iron_mat
from italy import arch, glass, pick, ring, shutters, window
from central import blinds, course, drop, rails
from north import balcony, civic, flats, front, shopfront
from spain import clay_roof


def white(name='trim', value=(242, 238, 228), tint=0.15):
    return m_plain(name, value, rough=0.85, noise=0.06, tint=tint)


def pastilha(name, value=(232, 230, 222), tint=1.0):
    """Ceramic tiles of 5 cm: no joint shows at this scale, only a slight gloss and slow stains."""
    return m_plain(name, value, rough=0.5, noise=0.05, tint=tint)


def sobrado():
    """1780-1910, Lapa, Saúde, Salvador, Ouro Preto: bright paint, arched heads, painted leaves, a balcony of iron."""
    wall, trim, frame, iron = photo.plaster('wall', (238, 232, 218), dirt=0.2), white(), m_plain('frame', (240, 238, 230), noise=0.0), iron_mat()
    slats, stile = m_corrugated('slats', (52, 88, 72), period=0.085, tint=0.0, rough=0.65, metal=0.0, axis='v'), m_plain('stile', (42, 74, 60), noise=0.02)

    def more(ox, oz, fh, holes):
        for a, c in ((0, 1), (2, 3)):
            balcony(holes[a][0] - 0.32, holes[c][1] + 0.32, holes[a][2] - 0.01, iron, trim, out=0.6, step=0.11)
        for i in (0, 1, 2, 3):
            x0, x1, z0, z1 = holes[i]
            arch(x0, x1, z1 - (x1 - x0) / 2, wall, 0.2)
            ring(x0, x1, z1 - (x1 - x0) / 2, trim, w=0.15, out=0.06)
        for i in (4, 7):
            shutters(*holes[i], 'open', slats, stile)
        for x in (ox, ox + Cell.W / 2):
            box(x - 0.17, x + 0.17, -0.07, 0.0, oz, oz + Cell.H, trim)
        course(ox, oz + fh - 0.36, 0.1, 0.09, trim)
    front(151, wall, trim, frame, [(0.7, 1.0), (2.3, 1.0), (4.7, 1.0), (6.3, 1.0)], 0.95, 2.65, depth=0.2, lights=(2, 3), transom=0.7, w=0.15, out=0.06,
          doors=(0, 1, 2, 3), arched=(0, 1, 2, 3), extra=more, strings=((-0.12, 0.14, 0.18),))


def copacabana():
    """1935-65: tiled fronts, wide steel windows with roller shutters in the frame, thin slab lines, coolers under the sill."""
    wall, edge = pastilha('wall'), m_plain('edge', (240, 238, 230), rough=0.8, tint=0.3, noise=0.05)
    frame, box_ = m_plain('frame', (226, 226, 220), rough=0.5, metal=0.2, noise=0.0), m_plain('cooler', (214, 212, 204), rough=0.6, noise=0.08)
    grille, roll = m_plain('grille', (96, 98, 98), rough=0.7), blinds('roll', (214, 206, 186))
    panes = glass(152)

    def b(ox, oz):
        rnd = random.Random(152)
        fh = Cell.H / 2
        holes = [(ox + x, ox + x + w, oz + f * fh + 0.92, oz + f * fh + 2.42) for f in range(2) for x, w in ((0.35, 2.5), (4.2, 1.1), (5.6, 2.2))]
        wall_with_holes(ox, ox + Cell.W, oz, oz + Cell.H, holes, wall)
        for i, h in enumerate(holes):
            reveal(*h, 0.14, edge)
            window(*h, pick(panes, rnd), frame, depth=0.14, mullions=(2 if i % 3 == 1 else 4, 1), fw=0.045)
            drop(h, (0.4, 0.0, 0.15, 0.0, 0.55, 1.0)[i], roll, y=0.04)
            box(h[0] - 0.08, h[1] + 0.08, -0.07, 0.0, h[2] - 0.08, h[2], edge)
            if i in (1, 3, 5):
                c = h[0] + 0.75 * (h[1] - h[0])
                box(c - 0.32, c + 0.32, -0.36, 0.0, h[2] - 0.56, h[2] - 0.14, box_)
                box(c - 0.26, c + 0.26, -0.37, -0.355, h[2] - 0.5, h[2] - 0.2, grille)
        for f in range(2):
            course(ox, oz + f * fh - 0.09, 0.18, 0.05, edge)
        for x in (ox + 3.5, ox + 7.95):
            box(x - 0.05, x + 0.05, -0.03, 0.0, oz, oz + Cell.H, edge)
    periodic(b)


def towers():
    """1975 to now, Barra, Leblon, Moema, every state capital: a deep balcony behind a painted parapet, small tiled piers, service windows."""
    wall, edge = pastilha('wall', (236, 232, 222)), m_plain('edge', (244, 242, 236), rough=0.8, tint=0.2, noise=0.05)
    frame, inner = m_plain('frame', (236, 236, 232), rough=0.4, metal=0.2, noise=0.0), photo.plaster('inner', (226, 218, 202), tint=0.3)
    front_ = m_plain('parapet', (178, 196, 192), rough=0.15, tint=0.6, noise=0.04)

    def more(ox, z, fh, holes):
        course(ox, z - 0.1, 0.2, 0.04, edge)
        box(ox + 7.25, ox + 7.75, -0.3, -0.02, z + 0.3, z + 0.75, frame)
        for x in (ox + 0.04, ox + 4.22):
            box(x - 0.12, x + 0.12, -0.12, 0.0, z, z + fh, edge)
    flats(153, wall, edge, frame, [(5.05, 1.5, 2), (7.0, 0.55, 1)], (0.2, 3.7), front_mat=front_, inner=inner, deep=1.3,
          blind=blinds('blind', (228, 226, 218)), drops=(0.0, 0.0, 0.5, 0.0), glazed=(), extra=more)


def brise():
    """1937-75, the ministries, Avenida Paulista, Brasília: a grid of concrete fins and shelves before a wall of glass."""
    wall, fin = m_concrete('wall', (206, 202, 192), tint=0.5, joints=(4.0, 3.4), stains=0.2), m_concrete('fin', (222, 218, 208), tint=0.7, joints=(4.0, 3.4), stains=0.12)
    frame, blade = m_plain('frame', (92, 98, 100), rough=0.5, metal=0.4, noise=0.0), m_plain('blade', (176, 190, 196), rough=0.6, tint=0.6, noise=0.06)
    panes = glass(154)

    def b(ox, oz):
        rnd = random.Random(154)
        fh = Cell.H / 2
        holes = [(ox + k * 2.0 + 0.1, ox + k * 2.0 + 1.9, oz + f * fh + 0.35, oz + f * fh + 3.15) for f in range(2) for k in range(4)]
        wall_with_holes(ox, ox + Cell.W, oz, oz + Cell.H, holes, wall)
        for h in holes:
            reveal(*h, 0.1, wall)
            window(*h, pick(panes, rnd), frame, depth=0.1, mullions=(2, 1), transom=0.3, fw=0.05)
        for k in range(4):
            x = ox + k * 2.0
            box(x - 0.07, x + 0.07, -0.85, 0.0, oz, oz + Cell.H, fin)
        for f in range(2):
            z = oz + f * fh
            box(ox, ox + Cell.W, -0.9, 0.0, z - 0.1, z + 0.12, fin)
            for k in range(4):
                turned = (0, 1, 1, 0, 1, 0, 1, 1)[f * 4 + k]
                for q in range(3):
                    s = z + 1.95 + q * 0.42
                    a, c = ox + k * 2.0 + 0.08, ox + k * 2.0 + 1.92
                    if turned:
                        quad((a, -0.78, s - 0.14), (c, -0.78, s - 0.14), (c, -0.5, s + 0.16), (a, -0.5, s + 0.16), blade)
                    else:
                        box(a, c, -0.8, -0.44, s - 0.02, s + 0.03, blade)
    periodic(b)


def hillside():
    """Rocinha, Alemão, Paraisópolis and the edge of every city: hollow brick between a frame of raw concrete, one house
    in four rendered, small aluminium windows, a door on to nothing."""
    brick, frame_ = m_brick('brick', (188, 108, 74), mortar=(0.58, 0.54, 0.48), tint=0.3, brick=(0.3, 0.2), var=0.16), m_concrete('beam', (170, 164, 152), tint=0.2, joints=(4.0, 3.0), stains=0.3)
    render_, alu = photo.plaster('render', (226, 218, 202), dirt=0.3), m_plain('alu', (206, 208, 208), rough=0.4, metal=0.4, noise=0.0)
    iron, tank = iron_mat(), m_plain('pipe', (222, 222, 216), rough=0.5)
    panes = glass(155)

    def b(ox, oz):
        rnd = random.Random(155)
        fh = Cell.H / 2
        for f in range(2):
            z = oz + f * fh
            for k in range(2):
                x = ox + 4.0 * k
                bare = (f, k) != (0, 1)
                hs = [(x + 0.7, x + 1.75, z + 1.0, z + 2.0), (x + 2.5, x + 3.2, z + (0.1 if f and k else 1.2), z + 2.1)]
                wall_with_holes(x, x + 4.0, z, z + fh, hs, brick if bare else render_)
                for h in hs:
                    reveal(*h, 0.13, frame_ if bare else render_)
                    window(*h, pick(panes, rnd), alu, depth=0.1, mullions=(2, 1), fw=0.045)
                    box(h[0] - 0.12, h[1] + 0.12, -0.03, 0.0, h[3], h[3] + 0.14, frame_)
                box(x - 0.1, x + 0.1, -0.03, 0.0, z, z + fh, frame_)
                if not bare:
                    h = hs[0]
                    for n in range(6):
                        q = h[0] + 0.05 + n * 0.19
                        box(q, q + 0.02, -0.06, -0.04, h[2], h[3], iron)
            box(ox, ox + Cell.W, -0.05, 0.0, z - 0.14, z + 0.1, frame_)
        rails(ox + 6.2, ox + 7.5, oz + fh + 0.1, -0.5, iron, h=0.95, step=0.16)
        box(ox + 6.15, ox + 7.55, -0.55, 0.0, oz + fh - 0.05, oz + fh + 0.1, frame_)
        box(ox + 4.12, ox + 4.2, -0.12, -0.04, oz, oz + Cell.H, tank)
    periodic(b)


def palace():
    """Theatres, schools, stations, ministries of the First Republic: pale stucco cut like stone, pediments, columns."""
    wall = m_stone('wall', (234, 226, 208), tint=0.55, block=(1.33, 0.6), rough=0.85, var=0.06, joint=0.012)
    civic(156, wall, white('stone', (244, 238, 224), tint=0.35), m_plain('frame', (86, 62, 44), noise=0.0), lower='arch', upper='curve', order='column')


def shops():
    """Street floor: a botequim open to the pavement, a shop with half its steel door down, painted fascias, the grille of a house."""
    wall, trim = photo.plaster('wall', (220, 212, 194), dirt=0.24, tint=0.0), white(tint=0.0)
    wood, green, blue = m_plain('wood', (84, 58, 40), rough=0.5, noise=0.08), m_plain('green', (30, 92, 66), rough=0.5), m_plain('blue', (36, 70, 120), rough=0.5)
    shopfront(157, wall, trim, [(0.35, 2.7, green, True), (5.2, 2.5, blue, False)], (3.55, 1.2), wood, sign=m_plain('sign', (238, 206, 72), rough=0.45, noise=0.0),
              cloth=m_corrugated('cloth', (214, 186, 84), period=0.4, tint=0.0, rough=0.95, metal=0.0))
    door = blinds('steel', (176, 178, 176))

    def b(ox, oz):
        box(ox + 5.2, ox + 7.7, 0.02, 0.06, oz + 1.35, oz + 2.55, door)
        box(ox + 5.2, ox + 7.7, 0.0, 0.07, oz + 1.28, oz + 1.36, wood)
    periodic(b)


CELLS = [
    ('brazil_sobrado', sobrado, 'facade', 8.0, 7.0, 2),
    ('brazil_pastilha', copacabana, 'facade', 8.0, 6.0, 2),
    ('brazil_varanda', towers, 'facade', 8.0, 5.8, 2),
    ('brazil_brise', brise, 'facade', 8.0, 6.8, 2),
    ('brazil_tijolo', hillside, 'facade', 8.0, 5.6, 2),
    ('brazil_palacio', palace, 'facade', 8.0, 9.0, 2),
    ('brazil_lojas', shops, 'ground', 8.0, 4.4, 1),
    ('brazil_telha', clay_roof, 'roof', 5.0, 5.0, 0),
]
