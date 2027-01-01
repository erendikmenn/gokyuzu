"""The building set of the Indian peninsula (world map: src/maps/world/city-regions.js 'south_india'): Mumbai, Goa, Pune,
Bengaluru, Hyderabad, Chennai, Kochi.

Eight cells, in the order of the runtime's regional slots: chawls behind timber galleries, the art deco of Marine Drive,
slabs stained by forty monsoons, painted houses with deep eaves, new towers' balconies, the Gothic of black basalt.
"""
import math
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_concrete,
                        m_corrugated)
import photo
from america import awning, letters, lit_glass, rail
from italy import arch, glass, louvres, pick, ring, window
from africa import (blind, claustra, cloth, cooler, coolers, dish, grille, iron, pointed, washing)
from south_asia import cage, lotus, paints, sunshade


def chawl():
    """Girgaum, Parel, Kalbadevi, 1880-1940: rooms along an open gallery on turned timber posts, a rail of cast iron,
    louvred leaves, washing the length of the house."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, wood = photo.plaster('wall', (226, 206, 170), dirt=0.32), m_plain('wood', (98, 72, 54), rough=0.75, noise=0.16)
    leaf, edge, metal = louvres('green'), m_plain('edge', (178, 152, 116), rough=0.8, noise=0.14, tint=0.4), iron((60, 70, 66))
    line, tin = cloth(), m_corrugated('tin', (150, 128, 112), period=0.12, tint=0.0, rough=0.7, metal=0.2, axis='u')
    frame = m_plain('frame', (76, 92, 80), rough=0.7, noise=0.08)
    gl = glass(311)

    def b(ox, oz):
        rnd = random.Random(311)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.55 + i * 2, ox + 1.45 + i * 2, z + (0.12 if i % 2 == 0 else 0.9), z + 2.3) for i in range(4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall, y=1.1)
            for i, h in enumerate(holes):
                reveal(*h, 0.18, edge, y=1.1)
                window(*h, pick(gl, rnd), frame, depth=0.18, y=1.1, mullions=(2, 1), transom=0.8, fw=0.05)
                if (i * 3 + f) % 4 != 1:
                    box(h[0] + 0.02, h[0] + 0.45, 1.05, 1.09, h[2] + 0.02, h[2] + (h[3] - h[2]) * 0.78, leaf)
                    if (i + f) % 2:
                        box(h[1] - 0.44, h[1] - 0.02, 1.05, 1.09, h[2] + 0.02, h[2] + (h[3] - h[2]) * 0.78, leaf)
            # Gallery: boards on beams, posts with brackets, a fretted fascia.
            box(ox, ox + W, 0.0, 1.1, z - 0.1, z + 0.08, wood)
            box(ox, ox + W, -0.04, 0.06, z - 0.22, z + 0.12, edge)
            for i in range(4):
                x = ox + i * 2 - 0.07
                box(x, x + 0.14, 0.0, 0.14, z + 0.12, z + fh - 0.22, wood)
                for s in (-1, 1):
                    c = x + 0.07 + s * 0.07
                    prism([(c, z + fh - 0.22), (c + s * 0.42, z + fh - 0.22), (c + s * 0.12, z + fh - 0.36), (c, z + fh - 0.72)], 0.03, 0.09, wood)
            for k in range(20):
                x = ox + 0.05 + k * W / 20
                prism([(x, z + fh - 0.22), (x + 0.3, z + fh - 0.22), (x + 0.15, z + fh - 0.36)], 0.0, 0.03, edge)
            if f:
                rail(ox, ox + W, z + 0.1, 0.02, metal, h=0.9, step=0.125, thick=0.022)
            else:
                box(ox + 0.07, ox + 3.93, 0.02, 0.05, z + 0.12, z + 1.0, leaf)
                rail(ox + 4.0, ox + W, z + 0.1, 0.02, metal, h=0.9, step=0.125, thick=0.022)
            washing(ox + (0.3 if f else 4.3), ox + (3.7 if f else 7.7), z + 2.25, -0.12, line, rnd)
        quad((ox, -0.55, oz + fh - 0.32), (ox + 3.9, -0.55, oz + fh - 0.32), (ox + 3.9, 0.0, oz + fh - 0.14), (ox, 0.0, oz + fh - 0.14), tin)
    periodic(b)


def deco():
    """Marine Drive, Oval Maidan, Matunga, T. Nagar, 1932-50: five floors in cream, mint and pink, round-ended
    balconies, three thin lines along every one, eyebrows, metal casements."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (240, 226, 194), dirt=0.24), m_plain('trim', (248, 242, 226), rough=0.8, noise=0.08, tint=0.3)
    line, frame, metal = m_plain('line', (178, 112, 84), rough=0.8, noise=0.08, tint=0.2), m_plain('frame', (102, 118, 110), rough=0.55, noise=0.04), iron((94, 104, 104))
    parts, back = coolers(), m_plain('back', (214, 200, 172), rough=0.95, noise=0.1, tint=0.7)
    gl = glass(312)

    def b(ox, oz):
        rnd = random.Random(312)
        for f in range(2):
            z = oz + f * fh
            log, wins = (ox + 0.5, ox + 3.55, z + 0.12, z + 2.6), [(ox + 4.55, ox + 5.85, z + 0.9, z + 2.35), (ox + 6.4, ox + 7.6, z + 0.9, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], wall)
            reveal(*log, 0.9, back)
            quad((log[0], 0.9, log[2]), (log[1], 0.9, log[2]), (log[1], 0.9, log[3]), (log[0], 0.9, log[3]), back)
            window(ox + 0.8, ox + 2.0, z + 0.14, z + 2.2, pick(gl, rnd), frame, depth=0.05, y=0.82, mullions=(2, 3), fw=0.05)
            window(ox + 2.3, ox + 3.3, z + 0.9, z + 2.2, pick(gl, rnd), frame, depth=0.05, y=0.82, mullions=(2, 2), fw=0.05)
            # A balcony with round ends: slices of growing depth.
            c, r = (log[0] + log[1]) / 2, 1.85
            for k in range(7):
                a = r - 0.055 * k * k * 0.62
                y = -0.16 * (k + 1)
                for p, q, m, d in ((-0.1, 0.12, trim, 0.0), (0.12, 0.82, wall, 0.05), (0.82, 0.92, trim, 0.0)):
                    box(c - a + d, c + a - d, y + d, y + 0.16 + d, z + p, z + q, m)
            for k in range(3):
                box(c - 0.74, c + 0.74, -1.09, -1.06, z + 0.3 + k * 0.16, z + 0.36 + k * 0.16, line)
            for i, h in enumerate(wins):
                reveal(*h, 0.16, trim)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(3, 4), fw=0.035)
            # One eyebrow over the pair, one sill below it.
            box(ox + 4.35, ox + 7.8, -0.5, 0.0, z + 2.43, z + 2.53, trim)
            box(ox + 4.4, ox + 7.75, -0.1, 0.0, z + 0.8, z + 0.9, trim)
            for k in range(3):
                box(ox + 5.95, ox + 6.3, -0.03, 0.0, z + 1.1 + k * 0.4, z + 1.2 + k * 0.4, line)
            cooler(ox + 4.8 + 1.7 * f, z + 0.2, parts)
        for k in range(3):
            box(ox + 3.94 + k * 0.13, ox + 4.0 + k * 0.13, -0.07, 0.0, oz, oz + H, trim)
    periodic(b)


def stained():
    """Bandra, Andheri, Chembur, Kukatpally, Adyar, 1965-2000: cream render streaked black by the monsoon, slabs over
    every window, cages of bars with pots in them, coolers, pipes."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (230, 218, 192), dirt=0.42), m_concrete('slab', (206, 196, 176), tint=0.5, joints=None, stains=0.4)
    metal, frame = iron((224, 220, 208)), m_plain('frame', (164, 166, 160), rough=0.45, metal=0.3, noise=0.03)
    pot, green, pipe = m_plain('pot', (166, 92, 62), rough=0.9), m_plain('green', (66, 104, 50), rough=0.95, noise=0.4), m_plain('pipe', (92, 90, 84), rough=0.7, noise=0.1)
    parts, line, white = coolers(), cloth(), m_plain('white', (230, 228, 220), noise=0.05)
    gl = glass(313)

    def b(ox, oz):
        rnd = random.Random(313)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.7, ox + 2.5, z + 0.75, z + 2.2), (ox + 3.05, ox + 3.6, z + 1.35, z + 2.2), (ox + 4.75, ox + 6.75, z + 0.4, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.14, slab)
                window(*h, pick(gl, rnd), frame, depth=0.14, mullions=((3, 1, 4)[i], 1), fw=0.045)
                sunshade(h[0] - 0.22, h[1] + 0.22, h[3] + 0.32, 0.62, slab, drop=0.04)
            for i in (0, 2):
                h = holes[i]
                if (i // 2 + f) % 2 == 0:
                    cage(h[0] - 0.06, h[1] + 0.06, h[2] - 0.1, h[3] + 0.06, 0.48, metal, step=0.15, bars=5)
                    for k in range(4):
                        x = h[0] + 0.05 + k * (h[1] - h[0] - 0.3) / 3
                        box(x, x + 0.2, -0.42, -0.24, h[2] - 0.07, h[2] + 0.13, pot)
                        box(x - 0.05, x + 0.25, -0.44, -0.2, h[2] + 0.13, h[2] + 0.36 + 0.05 * (k % 2), green)
                else:
                    grille(*h, 0.02, metal, step=0.14, bars=4)
                    washing(h[0], h[1], h[2] + 0.62, -0.36, line, rnd)
            box(ox, ox + W, -0.04, 0.0, z - 0.1, z + 0.1, slab)
        for x in (ox + 3.9, ox + 7.35, ox + 7.55):
            box(x, x + 0.11, -0.16, -0.05, oz, oz + H, pipe)
        cooler(ox + 2.85, oz + 0.45, parts)
        cooler(ox + 5.0, oz + fh - 0.42, parts)
        dish(ox + 4.35, oz + fh + 0.9, white, metal, r=0.3)
    periodic(b)


def painted():
    """The independent house of Bengaluru, Chennai, Kochi, Hyderabad, Panaji: render painted pink, green, yellow or blue
    with white edges, deep slabs, a verandah on square pillars, pierced vents, teak shutters."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = photo.plaster('wall', (240, 226, 196), dirt=0.22), m_plain('white', (246, 243, 234), rough=0.8, noise=0.1, tint=0.1)
    teak, metal, inner = m_plain('teak', (126, 80, 50), rough=0.6, noise=0.12), iron((228, 224, 212)), m_plain('inner', (222, 206, 176), rough=0.95, noise=0.1, tint=0.8)
    gl = glass(314)

    def b(ox, oz):
        rnd = random.Random(314)
        for f in range(2):
            z = oz + f * fh
            log, wins = (ox + 0.5, ox + 3.7, z + 0.1, z + 2.45), [(ox + 4.65, ox + 6.0, z + 0.85, z + 2.15), (ox + 6.6, ox + 7.5, z + 0.85, z + 2.15)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], wall)
            reveal(*log, 1.0, inner)
            quad((log[0], 1.0, log[2]), (log[1], 1.0, log[2]), (log[1], 1.0, log[3]), (log[0], 1.0, log[3]), inner)
            window(ox + 1.5, ox + 2.9, z + 0.85, z + 2.1, pick(gl, rnd), teak, depth=0.05, y=0.92, mullions=(3, 1), fw=0.07)
            box(log[0] - 0.14, log[1] + 0.14, -0.22, -0.0, z - 0.06, z + 0.16, white)
            if f:
                claustra(log[0], log[1], z + 0.16, z + 0.86, -0.18, white, size=0.3, kind='diamond', thick=0.05)
            else:
                rail(log[0], log[1], z + 0.16, -0.16, white, h=0.7, step=0.2, thick=0.06)
            box(log[0] - 0.1, log[1] + 0.1, -0.21, -0.05, z + 0.86, z + 0.95, white)
            for x in (log[0] + 0.02, (log[0] + log[1]) / 2 - 0.1, log[1] - 0.22):
                box(x, x + 0.2, -0.17, 0.05, z + 0.95, z + 2.3, white)
                box(x - 0.05, x + 0.25, -0.2, 0.08, z + 2.3, z + 2.45, white)
            for i, h in enumerate(wins):
                reveal(*h, 0.16, white)
                window(*h, pick(gl, rnd), teak, depth=0.16, mullions=(3 - i, 1), transom=0.74, fw=0.065)
                grille(*h, 0.04, metal, step=0.15, bars=3)
                claustra(h[0] + 0.1, h[1] - 0.1, h[3] + 0.42, h[3] + 0.62, -0.01, white, size=0.2, kind='cross', thick=0.035)
                for a, c in ((h[0] - 0.12, h[0]), (h[1], h[1] + 0.12)):
                    box(a, c, -0.04, 0.0, h[2] - 0.1, h[3] + 0.1, white)
            box(ox + 4.4, ox + 7.75, -0.72, 0.0, z + 2.28, z + 2.38, white)
            box(ox + 4.4, ox + 7.75, -0.76, -0.7, z + 2.22, z + 2.44, wall)
            box(ox, ox + W, -0.05, 0.0, z + fh - 0.12, z + fh - 0.03, white)
    periodic(b)


def balconies():
    """Powai, Thane, Gachibowli, Whitefield, OMR, since 1995: pale render with one strong colour, a glazed balcony to each
    living room, aluminium sliders, service slots, ducts behind louvres."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, band_ = photo.plaster('wall', (242, 236, 222), dirt=0.24), photo.plaster('band', (196, 150, 118), dirt=0.24, tint=0.35)
    trim, alu = m_plain('trim', (240, 238, 230), rough=0.8, noise=0.08, tint=0.3), m_plain('alu', (86, 90, 92), rough=0.4, metal=0.3, noise=0.0)
    pane, steel, slats, parts = m_plain('pane', (122, 146, 150), rough=0.1, noise=0.05), m_plain('steel', (202, 204, 204), rough=0.35, metal=0.5, noise=0.0), louvres('grey'), coolers()
    gl = glass(315)

    def b(ox, oz):
        rnd = random.Random(315)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.55, ox + 3.15, z + 0.14, z + 2.45), (ox + 4.45, ox + 5.75, z + 0.7, z + 2.35), (ox + 6.55, ox + 7.25, z + 0.25, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, (0.7, 0.18, 0.4)[i], trim)
                if i == 2:   # the slot for the machines
                    quad((h[0], 0.4, h[2]), (h[1], 0.4, h[2]), (h[1], 0.4, h[3]), (h[0], 0.4, h[3]), band_)
                    for k in range(9):
                        box(h[0], h[1], 0.02, 0.08, h[2] + 0.9 + k * 0.13, h[2] + 0.96 + k * 0.13, slats)
                    cooler(h[0], h[2] + 0.12, parts, w=0.68, y=0.36)
                else:
                    window(*h, pick(gl, rnd), alu, depth=(0.68, 0.18)[i], mullions=(3 - i, 1), fw=0.055)
            a, c = ox + 0.3, ox + 3.4
            box(a, c, -1.05, 0.0, z - 0.1, z + 0.14, trim)
            box(a + 0.05, c - 0.05, -1.0, -0.97, z + 0.18, z + 1.0, pane)
            box(a, c, -1.02, -0.95, z + 1.0, z + 1.06, steel)
            for k in range(4):
                x = a + k * (c - a - 0.05) / 3
                box(x, x + 0.05, -1.015, -0.955, z + 0.14, z + 1.0, steel)
            h = holes[1]
            box(h[0] - 0.3, h[1] + 0.3, -0.5, 0.0, h[3] + 0.1, h[3] + 0.2, trim)
            box(h[0] - 0.12, h[0], -0.12, 0.0, h[2] - 0.1, h[3] + 0.1, trim)
            box(h[1], h[1] + 0.12, -0.12, 0.0, h[2] - 0.1, h[3] + 0.1, trim)
            box(ox + 4.0, ox + W, -0.025, 0.0, z + fh - 0.12, z + fh - 0.05, trim)
        box(ox + 3.6, ox + 4.05, -0.35, 0.0, oz, oz + H, band_)
        box(ox + 7.5, ox + 7.95, -0.14, 0.0, oz, oz + H, band_)
    periodic(b)


def gothic():
    """The Fort, Pune, Hubli and Bengaluru's colleges, 1860-1910: courses of blue-black basalt, cream stone at every
    edge, pointed arches in stripes, thin shafts, a traceried head."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (150, 142, 132), tint=0.55, block=(0.6, 0.3), rough=0.92, var=0.2, joint=0.012)
    cream, red = m_plain('cream', (228, 206, 164), rough=0.88, noise=0.12, tint=0.2), m_plain('red', (168, 96, 76), rough=0.9, noise=0.12)
    dark, wood = m_plain('dark', (92, 86, 80), rough=0.9, noise=0.1), m_plain('wood', (84, 62, 48), rough=0.65, noise=0.08)
    gl = glass(316)

    def voussoirs(cx, half, spring, top, y=0.0, w=0.24, n=9):
        """Pointed archivolt: the two sides as chords of the opening's own curve."""
        at = lambda t, k: (half * k * math.sin(t * math.pi / 2) ** 1.25, spring + (top - spring) * (1 - t) ** 0.62 * (1 + (k - 1) * 0.75))
        k = 1 + w / half
        for s in (-1, 1):
            for i in range(n):
                p, q = i / n, (i + 1) / n
                pts = [at(p, 1), at(p, k), at(q, k), at(q, 1)]
                prism([(cx + s * a, h) for a, h in pts], y - 0.07 - 0.003 * (i % 2) - 0.0015 * (s > 0), y, (cream, red)[i % 2])

    def b(ox, oz):
        rnd = random.Random(316)
        for f in range(2):
            z = oz + f * fh
            for h in range(2):
                x = ox + h * W / 2
                x0, x1, z0, z1 = x + 1.05, x + 2.95, z + 0.8, z + 3.75
                wall_with_holes(x, x + W / 2, z, z + fh, [(x0, x1, z0, z1)], wall)
                reveal(x0, x1, z0, z1, 0.45, cream)
                pointed(x0, x1, z1 - 1.15, z1, wall, 0.4)
                voussoirs((x0 + x1) / 2, 0.95, z1 - 1.15, z1)
                window(x0, x1, z0, z1, pick(gl, rnd), wood, depth=0.45, mullions=(4, 1), fw=0.05)
                c = (x0 + x1) / 2
                box(c - 0.09, c + 0.09, 0.05, 0.3, z0, z1 - 1.0, cream)
                for s in (-1, 1):   # twin lights under a round eye
                    a, e = sorted((c + s * 0.09, c + s * 0.95))
                    pointed(a, e, z1 - 1.5, z1 - 0.95, cream, 0.12, y=0.1)
                box(x0, x1, 0.12, 0.2, z1 - 0.95, z1 - 0.86, cream)
                ring(c - 0.24, c + 0.24, z1 - 0.55, cream, w=0.09, out=-0.14, steps=8)
                for a in (x0 - 0.2, x1 + 0.02):
                    box(a, a + 0.18, -0.12, 0.0, z0 + 0.12, z1 - 1.25, dark)
                    box(a - 0.05, a + 0.23, -0.17, 0.0, z1 - 1.25, z1 - 1.08, cream)
                    box(a - 0.04, a + 0.22, -0.16, 0.0, z0 - 0.02, z0 + 0.12, cream)
                box(x0 - 0.36, x1 + 0.36, -0.2, 0.0, z0 - 0.17, z0 - 0.02, cream)
                for k in range(4):   # quoins
                    q = 0.18 if k % 2 else 0.3
                    box(x - q, x + q, -0.035, 0.0, z + 0.4 + k * 0.95, z + 0.86 + k * 0.95, cream)
            box(ox, ox + W, -0.18, 0.0, z - 0.12, z + 0.1, cream)
            for k in range(16):
                x = ox + 0.12 + k * W / 16
                box(x, x + 0.24, -0.12, 0.0, z - 0.3, z - 0.12, cream)
    periodic(b)


def shops():
    """Under the flats: an arcade of square piers, a pharmacy, a sweet shop, a tailor, boards in script over
    script, blue tarpaulin against the rain."""
    W, H = Cell.W, Cell.H
    wall, pier = photo.plaster('wall', (216, 202, 174), dirt=0.38, tint=0.0), m_plain('pier', (206, 190, 158), rough=0.9, noise=0.16)
    signs = paints([(232, 180, 40), (196, 40, 40), (28, 78, 140), (240, 238, 228), (20, 120, 96), (120, 48, 110)])
    steel, dark, tarp = m_corrugated('steel', (128, 140, 144), period=0.09, tint=0.0, rough=0.5, metal=0.3, axis='v'), m_plain('dark', (48, 44, 40), rough=0.85, noise=0.06), m_plain('tarp', (36, 96, 160), rough=0.8, noise=0.2)
    lit = lit_glass(317, [(0.32, 0.3, 0.24), (0.36, 0.26, 0.12), (0.24, 0.26, 0.27)])
    step = m_plain('step', (142, 134, 120), rough=0.95, noise=0.16)

    def b(ox, oz):
        rnd = random.Random(317)
        bays = [(0.35, 2.4), (2.9, 3.85), (4.35, 7.65)]
        top = oz + 2.65
        wall_with_holes(ox, ox + W, oz, oz + H, [(ox + a, ox + c, oz + 0.2, top) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            a, c = ox + a, ox + c
            reveal(a, c, oz + 0.2, top, 0.6, dark)
            quad((a, 0.6, oz + 0.2), (c, 0.6, oz + 0.2), (c, 0.6, top), (a, 0.6, top), lit[i])
            if i == 1:
                quad((a, 0.1, oz + 0.2), (c, 0.1, oz + 0.2), (c, 0.1, top), (a, 0.1, top), steel)
            else:
                for j in range(4):
                    q = oz + 0.95 + j * 0.42
                    box(a, c, 0.42, 0.58, q, q + 0.03, pier)
                    for k in range(int((c - a - 0.1) / 0.24)):
                        x = a + 0.06 + k * 0.24
                        box(x, x + 0.19, 0.44, 0.56, q + 0.03, q + rnd.uniform(0.14, 0.34), signs[rnd.randrange(6)])
                box(a + 0.05, c - 0.7, 0.05, 0.4, oz + 0.2, oz + 0.92, signs[(3, 0, 4)[i]])
                box(a, c - 0.65, 0.02, 0.42, oz + 0.92, oz + 0.97, dark)
            m, t = ((4, 3), (1, 0), (0, 1))[i]
            box(a - 0.15, c + 0.12, -0.24 - 0.03 * i, 0.0, oz + 2.82, oz + 3.7 - 0.12 * (i == 1), signs[m])
            letters(a, c - 0.05, oz + 3.2, oz + 3.5, -0.24 - 0.03 * i, signs[t], step=0.17, gap=7)
            letters(a + 0.1, c - 0.15, oz + 2.93, oz + 3.08, -0.24 - 0.03 * i, signs[2 if m == 0 else 3], step=0.11, gap=6)
        awning(ox + 0.2, ox + 2.55, oz + 2.8, oz + 2.42, 1.3, tarp)
        for x in (ox - 0.17, ox + 3.95):
            box(x, x + 0.34, -0.12, 0.0, oz + 0.2, oz + 2.78, pier)
        box(ox, ox + W, -0.45, 0.0, oz, oz + 0.2, step)
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.22, oz + H - 0.06, pier)
    periodic(b)


def roof():
    """Mangalore tiles: the photographed clay roof."""
    W, H = Cell.W, Cell.H
    m = photo.tiles('mangalore')
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('south_india_chawl', chawl, 'facade', 8.0, 6.2, 2),
    ('south_india_stained', stained, 'facade', 8.0, 6.0, 2),
    ('south_india_deco', deco, 'facade', 8.0, 6.6, 2),
    ('south_india_painted', painted, 'facade', 8.0, 6.0, 2),
    ('south_india_balconies', balconies, 'facade', 8.0, 6.0, 2),
    ('south_india_gothic', gothic, 'facade', 8.0, 9.0, 2),
    ('south_india_shops', shops, 'ground', 8.0, 4.4, 1),
    ('south_india_tiles', roof, 'roof', 5.0, 5.0, 0),
]
