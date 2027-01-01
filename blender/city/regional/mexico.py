"""The Mexican building set (world map: src/maps/world/city-regions.js 'mexico').

Eight cells, in the order of the runtime's regional slots: red tezontle with frames of pale cantera, the painted house
of the colonial towns, the brick and stone of the Porfirian quarters, the plain flats of 1935-70, the self-built block
house of the suburbs, cantera for public buildings, a street floor in painted bands, the flat roof with its red coat.
"""
import random
from facade_kit import Cell, Mat, _math, _mul_color, box, m_brick, m_concrete, m_plain, m_stone, periodic, pnoise, quad, reveal, srgb, wall_with_holes
import photo
from france import iron_mat
from italy import arch, glass, pick, ring, window
from central import blinds, course, drop, rails
from north import balcony, civic, front, shopfront


def cantera(name='trim', value=(216, 206, 186), tint=0.2):
    return m_plain(name, value, rough=0.88, noise=0.12, tint=tint)


def tezontle():
    """1650-1800, round the Zócalo, Puebla's red fronts: porous wine-red stone, tall frames and pilasters of grey-white cantera."""
    wall = m_stone('wall', (142, 78, 66), tint=0.5, block=(0.7, 0.35), rough=0.95, var=0.2, joint=0.012)
    trim, frame, iron = cantera(), m_plain('frame', (74, 52, 40), noise=0.03), iron_mat()

    def more(ox, oz, fh, holes):
        for i in (3, 4, 5):
            x0, x1, z0, z1 = holes[i]
            box(x0 - 0.32, x1 + 0.32, -0.45, 0.0, z0 - 0.17, z0 - 0.02, trim)
            rails(x0 - 0.28, x1 + 0.28, z0 - 0.02, -0.42, iron, h=0.98, step=0.12)
        for i in (0, 1, 2):
            x0, x1, z0, z1 = holes[i]
            for k in range(1, 7):
                q = x0 + k * (x1 - x0) / 7
                box(q - 0.012, q + 0.012, -0.05, -0.02, z0, z1, iron)
        for x, w in ((ox + 7.7, 0.26), (ox + 4.9, 0.16)):
            box(x - w, x + w, -0.1, 0.0, oz, oz + Cell.H, trim)
        for i, (x0, x1, z0, z1) in enumerate(holes):   # the frame runs on to the cornice
            for q in (x0 - 0.2, x1):
                box(q, q + 0.2, -0.06, 0.0, z1, oz + (1 + i // 3) * fh - 0.12, trim)
    front(171, wall, trim, frame, [(0.15, 1.15), (2.95, 1.15), (5.75, 1.15)], 1.05, 2.95, depth=0.26, lights=(2, 4), transom=None, w=0.2, out=0.08,
          doors=(3, 4, 5), extra=more, strings=((-0.12, 0.2, 0.2),))


def painted():
    """Coyoacán, Puebla, Oaxaca, Guanajuato, Mérida: strong paint over a darker foot, white frames, iron cages, spouts."""
    wall, trim, frame, iron = photo.plaster('wall', (240, 234, 220), dirt=0.16), m_plain('trim', (244, 240, 230), rough=0.9, tint=0.1, noise=0.07), m_plain('frame', (86, 60, 42), noise=0.03), iron_mat()
    foot, pot, leaf = photo.plaster('foot', (170, 132, 118), dirt=0.2), m_plain('pot', (164, 94, 62), rough=0.9), m_plain('leaf', (70, 100, 50), rough=0.95, noise=0.4)
    from spain import pots_on

    def more(ox, oz, fh, holes):
        box(ox, ox + Cell.W, -0.02, 0.0, oz, oz + 0.75, foot)
        for i, (x0, x1, z0, z1) in enumerate(holes):
            if i in (0, 2, 3):                       # an iron cage in front of the window
                a, c = x0 - 0.1, x1 + 0.1
                for k in range(8):
                    q = a + k * (c - a) / 7
                    box(q - 0.012, q + 0.012, -0.24, -0.215, z0 - 0.05, z1 + 0.05, iron)
                for z in (z0 - 0.06, (z0 + z1) / 2, z1 + 0.04):
                    box(a, c, -0.25, 0.0, z, z + 0.025, iron)
            if i in (4, 5):
                box(x0 - 0.26, x1 + 0.26, -0.42, 0.0, z0 - 0.15, z0 - 0.02, trim)
                rails(x0 - 0.23, x1 + 0.23, z0 - 0.02, -0.39, iron, h=0.96)
                pots_on(x0 - 0.1, 3, 0.4, z0 - 0.02, -0.32, pot, leaf)
        for x in (ox + 2.25, ox + 7.4):
            box(x - 0.06, x + 0.06, -0.4, 0.0, oz + Cell.H - 0.62, oz + Cell.H - 0.52, trim)
    front(172, wall, trim, frame, [(0.3, 1.0), (2.9, 1.0), (5.6, 1.0)], 1.05, 2.85, depth=0.24, lights=(2, 3), transom=None, w=0.16, out=0.05,
          doors=(4, 5), extra=more, strings=((-0.1, 0.12, 0.1),))


def porfirian():
    """1885-1925, Roma, Juárez, Santa María: fine red brick between bands and quoins of carved stone."""
    wall = m_brick('wall', (184, 112, 84), mortar=(0.62, 0.52, 0.44), tint=0.7, var=0.12)
    trim, frame, iron = cantera(value=(226, 218, 200)), m_plain('frame', (232, 226, 212), noise=0.02), iron_mat()

    def more(ox, oz, fh, holes):
        balcony(holes[5][0] - 0.5, holes[5][1] + 0.5, holes[5][2] - 0.01, iron, trim, out=0.7, step=0.1)
        for k in range(12):                          # quoins
            z, w = oz + k * Cell.H / 12, (0.32, 0.22)[k % 2]
            box(ox + 7.7 - w, ox + 7.7 + w, -0.06, 0.0, z + 0.02, z + Cell.H / 12 - 0.02, trim)
        for z in (oz + 1.75, oz + fh + 1.75):
            for a, c in ((ox, holes[0][0]), (holes[0][1], holes[1][0]), (holes[1][1], holes[2][0]), (holes[2][1], ox + Cell.W)):
                box(a, c, -0.03, 0.0, z, z + 0.14, trim)
        course(ox, oz + fh - 0.34, 0.1, 0.07, trim)
        for x0, x1, z0, z1 in holes[3:]:
            arch(x0, x1, z1 - (x1 - x0) / 2, wall, 0.2)
            ring(x0, x1, z1 - (x1 - x0) / 2, trim, w=0.17, out=0.09)
    front(173, wall, trim, frame, [(0.15, 1.05), (2.95, 1.05), (5.75, 1.05)], 0.95, 2.75, depth=0.2, lights=(2, 2), transom=0.74, w=0.17, out=0.09,
          hoods=('flat', 'curve', 'flat', 'none', 'none', 'none'), arched=(3, 4, 5), doors=(1, 5), aprons=(0, 2, 3), extra=more, strings=((-0.12, 0.16, 0.2),))


def functional():
    """1935-75, Condesa, Narvarte, Del Valle, Guadalajara: smooth render, long steel windows, thin slabs, a balcony with a low parapet, tiles below."""
    wall, edge = photo.plaster('wall', (232, 226, 212), dirt=0.2), m_plain('edge', (238, 233, 220), rough=0.85, tint=0.6, noise=0.06)
    frame, tile = m_plain('frame', (62, 64, 64), rough=0.5, metal=0.4, noise=0.0), m_stone('tile', (176, 160, 138), tint=0.5, block=(0.2, 0.1), rough=0.5, var=0.14, joint=0.006)
    iron, roll = iron_mat(), blinds('curtain', (226, 218, 198))
    panes = glass(174)

    def b(ox, oz):
        rnd = random.Random(174)
        fh = Cell.H / 2
        for f in range(2):
            z = oz + f * fh
            hs = [(ox + 0.4, ox + 3.5, z + 0.95, z + 2.4), (ox + 4.35, ox + 5.25, z + 0.12, z + 2.4), (ox + 5.4, ox + 7.5, z + 0.95, z + 2.4)]
            wall_with_holes(ox, ox + Cell.W, z, z + fh, hs, wall)
            for i, h in enumerate(hs):
                reveal(*h, 0.12, edge)
                window(*h, pick(panes, rnd), frame, depth=0.12, mullions=((4, 1, 3)[i], 1), transom=0.3 if i != 1 else 0.7, fw=0.035)
                if i != 1:
                    drop(h, (0.0, 0.5, 0.3, 0.0)[f * 2 + i // 2], roll, y=0.09)
            box(ox + 0.4, ox + 3.5, -0.02, 0.0, z + 0.2, z + 0.87, tile)
            for zz in (z + 0.87, z + 2.42):
                box(ox + 0.3, ox + 3.6, -0.12, 0.0, zz, zz + 0.08, edge)
            box(ox + 4.1, ox + 7.7, -0.85, 0.0, z - 0.02, z + 0.12, edge)
            box(ox + 4.1, ox + 7.7, -0.85, -0.78, z + 0.12, z + 0.5, edge)
            for q in (0.68, 0.86, 1.04):
                box(ox + 4.1, ox + 7.7, -0.83, -0.8, z + q, z + q + 0.025, iron)
            for k in range(5):
                q = ox + 4.12 + k * 0.89
                box(q - 0.015, q + 0.015, -0.83, -0.8, z + 0.5, z + 1.04, iron)
    periodic(b)


def self_built():
    """Neza, Iztapalapa, Ecatepec, Tijuana: rendered block between concrete posts, strong paint on some houses and bare
    grey on others, square windows with bars."""
    paint, bare = photo.plaster('paint', (232, 224, 208), dirt=0.24), m_stone('bare', (164, 160, 152), tint=0.12, block=(0.4, 0.2), rough=0.95, var=0.1, joint=0.014)
    post, alu, iron = m_concrete('post', (176, 172, 162), tint=0.12, joints=(4.0, 3.0), stains=0.3), m_plain('alu', (190, 176, 140), rough=0.4, metal=0.4, noise=0.0), m_plain('iron', (232, 230, 222), rough=0.6, noise=0.0)
    panes = glass(175)

    def b(ox, oz):
        rnd = random.Random(175)
        fh = Cell.H / 2
        for f in range(2):
            z = oz + f * fh
            for k in range(2):
                x = ox + 4.0 * k
                raw = (f, k) == (1, 1)
                wide = 1.7 if (f + k) % 2 else 1.3
                hs = [(x + 0.55, x + 0.55 + wide, z + 0.95, z + 2.15), (x + 2.85, x + 3.4, z + 1.4, z + 2.15)]
                wall_with_holes(x, x + 4.0, z, z + fh, hs, bare if raw else paint)
                for i, h in enumerate(hs):
                    reveal(*h, 0.12, post)
                    window(*h, pick(panes, rnd), alu, depth=0.09, mullions=((3 if wide > 1.5 else 2, 1)[i], 1), fw=0.045)
                    box(h[0] - 0.1, h[1] + 0.1, -0.1, 0.0, h[2] - 0.08, h[2], post)
                    if not i and not raw:
                        n = 9
                        for q in range(n + 1):
                            u = h[0] + q * (h[1] - h[0]) / n
                            box(u - 0.01, u + 0.01, -0.09, -0.07, h[2], h[3], iron)
                        for v in (h[2] + 0.12, h[3] - 0.12):
                            box(h[0], h[1], -0.095, -0.065, v, v + 0.025, iron)
                box(x - 0.13, x + 0.13, -0.03, 0.0, z, z + fh, post if raw or k else paint)
            box(ox, ox + Cell.W, -0.06, 0.0, z - 0.12, z + 0.1, post)
        box(ox + 3.7, ox + 3.76, -0.1, -0.05, oz, oz + Cell.H, iron)
    periodic(b)


def public():
    """Cathedrals, ministries, theatres: ashlar of grey-gold cantera, arches below, straight cornices, fluted pilasters."""
    wall = m_stone('wall', (214, 203, 180), tint=0.5, block=(1.0, 0.5), rough=0.9, var=0.12, joint=0.013)
    civic(176, wall, cantera('stone', (226, 217, 198), tint=0.35), m_plain('frame', (70, 52, 40), noise=0.0), lower='arch', upper='flat', order='pilaster')


def shops():
    """Street floor: a taquería and a papelería in painted bands of two colours, steel doors, the iron door of the house."""
    wall, trim = photo.plaster('wall', (214, 200, 178), dirt=0.24, tint=0.0), m_plain('trim', (238, 232, 218), rough=0.9, noise=0.08)
    wood, red, green = m_plain('wood', (58, 44, 38), rough=0.5, noise=0.06), m_plain('red', (176, 44, 38), rough=0.5), m_plain('green', (34, 106, 74), rough=0.5)
    shopfront(177, wall, trim, [(0.4, 2.7, red, True), (5.25, 2.4, green, False)], (3.6, 1.15), wood, sign=m_plain('sign', (242, 214, 92), rough=0.45, noise=0.0),
              cloth=m_plain('cloth', (196, 58, 48), rough=0.95, noise=0.1))
    foot, steel = m_plain('foot', (152, 42, 36), rough=0.9, noise=0.12), blinds('steel', (188, 186, 178))

    def b(ox, oz):
        for a, c in ((0.0, 0.4), (3.1, 3.4), (4.95, 5.25), (7.65, 8.0)):
            box(ox + a, ox + c, -0.015, 0.0, oz, oz + 0.9, foot)
        box(ox + 5.25, ox + 7.65, 0.02, 0.06, oz + 1.6, oz + 2.55, steel)
    periodic(b)


def azotea():
    """The flat roof of every Mexican street: concrete under a red waterproof coat, faded and patched, with the joints of the screed."""
    W, H = Cell.W, Cell.H
    m = Mat('coat', tint=1.0, rough=0.9)
    nt = m.nt
    old = pnoise(nt, scale=0.5, detail=5, rough=0.62, seed=178)
    fine = pnoise(nt, scale=3.2, detail=4, rough=0.6, seed=179)
    f = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY_ADD', old, 0.5, 0.72), _math(nt, 'MULTIPLY_ADD', fine, 0.24, 0.88))
    m.color = _mul_color(nt, srgb((212, 206, 198)), f)
    m.height, m.bump_strength, m.bump_distance = fine, 0.3, 0.01
    quad((-W, -H, 0), (2 * W, -H, 0), (2 * W, 2 * H, 0), (-W, 2 * H, 0), m.finish())


CELLS = [
    ('mexico_tezontle', tezontle, 'facade', 8.4, 7.4, 2),
    ('mexico_pintada', painted, 'facade', 8.2, 7.6, 2),
    ('mexico_porfiriana', porfirian, 'facade', 8.4, 7.2, 2),
    ('mexico_funcional', functional, 'facade', 8.0, 5.8, 2),
    ('mexico_autoconstruida', self_built, 'facade', 8.0, 5.4, 2),
    ('mexico_cantera', public, 'facade', 8.0, 9.0, 2),
    ('mexico_tiendas', shops, 'ground', 8.0, 4.4, 1),
    ('mexico_azotea', azotea, 'roof', 6.0, 6.0, 0),
]
