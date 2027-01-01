"""The building set of Bengal and the Brahmaputra (world map: src/maps/world/city-regions.js 'bengal'): West Bengal,
Assam, Bangladesh.

Eight cells, in the order of the runtime's regional slots: north Kolkata's shuttered houses, Dhaka's exposed brick,
rendered flats with every balcony barred, houses of tin sheets, old Dhaka's half-peeled fronts, the red and white of
the Writers' Buildings.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_brick, m_stone, m_concrete,
                        m_corrugated)
import photo
from america import awning, letters, lit_glass, rail
from italy import arch, glass, louvres, pick, ring, shutters, surround, window
from africa import (claustra, cloth, cooler, coolers, grille, iron, sheet_roof, wavy, washing)
from south_asia import cage, lotus, paints, sunshade


def kolkata():
    """Shyambazar, Bowbazar, Bhowanipore, 1840-1930: ochre and rose stucco green with damp, slatted leaves from floor to
    head, cast-iron balconies, garlands, a fern in the cornice."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (232, 208, 168), dirt=0.42), m_plain('trim', (236, 222, 192), rough=0.9, noise=0.2, tint=0.45)
    leaf, stile, metal = louvres('green'), m_plain('stile', (48, 74, 56), noise=0.06), iron((52, 60, 56))
    moss, pipe, frame = m_plain('moss', (72, 92, 54), rough=0.98, noise=0.4), m_plain('pipe', (84, 72, 64), rough=0.7, noise=0.14), m_plain('frame', (88, 98, 84), noise=0.06)
    gl = glass(331)

    def b(ox, oz):
        rnd = random.Random(331)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.8, ox + 1.8, z + 0.16, z + 2.75), (ox + 2.6, ox + 3.6, z + 0.16, z + 2.75), (ox + 4.9, ox + 5.8, z + 0.75, z + 2.75), (ox + 6.6, ox + 7.5, z + 0.75, z + 2.75)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.26, trim)
                window(*h, pick(gl, rnd), frame, depth=0.26, mullions=(2, 1), transom=0.76, fw=0.055)
                top = h[2] + (h[3] - h[2]) * 0.75
                state = ('closed', 'left', 'closed', 'closed', 'right', 'closed', 'closed', 'open')[4 * f + i]
                half = (h[1] - h[0]) / 2
                for s in (0, 1):
                    if state == 'closed' or (state == 'left') == (s == 0) and state != 'open':
                        a = h[0] + s * half + 0.015
                        box(a, a + half - 0.03, 0.03, 0.08, h[2] + 0.02, (h[2] + top) / 2 - 0.02, leaf)
                        box(a, a + half - 0.03, 0.03, 0.08, (h[2] + top) / 2 + 0.03, top, leaf)
                        box(a, a + half - 0.03, 0.035, 0.09, (h[2] + top) / 2 - 0.02, (h[2] + top) / 2 + 0.03, stile)
                    else:
                        a = h[0] - half - 0.02 if s == 0 else h[1] + 0.02
                        box(a, a + half, -0.07, -0.02, h[2] + 0.02, top, leaf)
                surround(*h, trim, w=0.12, out=0.055, sill=i > 1, head=0.09)
            a, c = ox + 0.35, ox + 4.05
            box(a, c, -0.85, 0.0, z + 0.0, z + 0.15, trim)
            rail(a, c, z + 0.15, -0.81, metal, h=0.92, step=0.11, thick=0.022)
            for k in range(8):   # scrolls, seen from afar as rings
                ring_x = a + 0.23 + k * 0.46
                claustra(ring_x - 0.13, ring_x + 0.13, z + 0.42, z + 0.7, -0.84, metal, size=0.14, kind='diamond', thick=0.02)
            for k in range(4):
                x = a + 0.1 + k * 1.08
                prism([(x, z), (x + 0.14, z), (x + 0.14, z - 0.42), (x, z - 0.36)], -0.5, 0.0, trim)
            box(ox, ox + W, -0.16, 0.0, z + fh - 0.22, z + fh - 0.1, trim)
            box(ox, ox + W, -0.08, 0.0, z + fh - 0.34, z + fh - 0.22, trim)
        for x in (ox + 4.3, ox + 7.86):
            box(x, x + 0.22, -0.076, 0.0, oz + 0.0, oz + H - 0.34, trim)
        box(ox + 6.12, ox + 6.24, -0.17, -0.06, oz, oz + H, pipe)
        for k, (x, q) in enumerate(((6.0, 3.2), (6.26, 3.05), (5.94, 2.98), (2.1, 6.5), (2.22, 6.38))):
            box(ox + x, ox + x + 0.24, -0.3 - 0.02 * k, -0.02, oz + q, oz + q + 0.26, moss)
    periodic(b)


def facing():
    """Dhanmondi, Mirpur, Uttara, Chattogram, since 1970: red facing brick between bands of concrete, balconies cut
    into the corner, rows of brick set on edge, grilles."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (190, 106, 82), mortar=(0.56, 0.48, 0.4), tint=0.65, brick=(0.24, 0.07), var=0.22)
    conc, inner = m_concrete('conc', (208, 200, 184), tint=0.3, joints=None, stains=0.36), photo.plaster('inner', (218, 206, 180), dirt=0.24, tint=0.4)
    metal, frame, parts, line = iron((96, 92, 86)), m_plain('frame', (150, 150, 144), rough=0.45, metal=0.3, noise=0.04), coolers(), cloth()
    green, course = m_plain('green', (66, 106, 50), rough=0.95, noise=0.4), m_plain('course', (160, 88, 68), rough=0.95, noise=0.14, tint=0.5)
    gl = glass(332)

    def b(ox, oz):
        rnd = random.Random(332)
        for f in range(2):
            z = oz + f * fh
            log, wins = (ox + 0.35, ox + 3.3, z + 0.12, z + 2.6), [(ox + 4.65, ox + 6.05, z + 0.8, z + 2.2), (ox + 6.75, ox + 7.35, z + 1.35, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], brick)
            reveal(*log, 1.05, inner)
            quad((log[0], 1.05, log[2]), (log[1], 1.05, log[2]), (log[1], 1.05, log[3]), (log[0], 1.05, log[3]), inner)
            window(ox + 0.8, ox + 2.5, z + 0.14, z + 2.2, pick(gl, rnd), frame, depth=0.05, y=0.96, mullions=(3, 1), fw=0.05)
            box(log[0], log[1], -0.04, 0.08, z + 0.12, z + 0.72, brick)
            box(log[0] - 0.03, log[1] + 0.03, -0.09, 0.1, z + 0.72, z + 0.8, conc)
            grille(log[0], log[1], z + 0.8, log[3], 0.03, metal, step=0.16, bars=3)
            for k in range(5):
                x = log[0] + 0.1 + k * 0.56
                box(x, x + 0.34, 0.12, 0.34, z + 0.8, z + 1.02 + 0.09 * (k % 3), green)
            for i, h in enumerate(wins):
                reveal(*h, 0.16, conc)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=(3 - 2 * i, 1), fw=0.045)
                grille(*h, 0.03, metal, step=0.14, bars=3)
                box(h[0] - 0.14, h[1] + 0.14, -0.5, 0.0, h[3] + 0.05, h[3] + 0.14, conc)
                for a, c in ((h[0] - 0.14, h[0] - 0.02), (h[1] + 0.02, h[1] + 0.14)):
                    box(a, c, -0.48, 0.0, h[2] - 0.12, h[3] + 0.05, brick)
            for k in range(26):   # soldier course
                x = ox + 0.02 + k * W / 26
                box(x, x + 0.2, -0.03 - 0.002 * (k % 2), 0.0, z + 2.66, z + 2.84, course)
            box(ox, ox + W, -0.08, 0.0, z - 0.14, z + 0.08, conc)
            cooler(ox + 4.95, z + 0.2, parts)
        washing(ox + 0.45, ox + 3.2, oz + 2.4, -0.1, line, rnd)
        for x in (ox + 3.62, ox + 7.68):
            box(x, x + 0.4, -0.16, 0.0, oz, oz + H, brick)
    periodic(b)


def barred():
    """Gulshan to Jatrabari, Salt Lake, Behala, Guwahati, since 1990: six floors of thin render in salmon, lilac, mint;
    every balcony closed with white bars, slabs furred with algae."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (238, 222, 192), dirt=0.36), m_concrete('slab', (210, 204, 186), tint=0.4, joints=None, stains=0.4)
    bars, frame = iron((228, 226, 216)), m_plain('frame', (156, 158, 154), rough=0.45, metal=0.3, noise=0.03)
    tile, line, parts, door = m_plain('tile', (164, 96, 74), rough=0.5, noise=0.1, tint=0.3), cloth(), coolers(), m_plain('door', (110, 72, 48), rough=0.65, noise=0.1)
    gl = glass(333)

    def b(ox, oz):
        rnd = random.Random(333)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.65, ox + 2.05, z + 0.75, z + 2.1), (ox + 2.7, ox + 3.25, z + 1.3, z + 2.1), (ox + 4.5, ox + 7.4, z + 0.1, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes[:2]):
                reveal(*h, 0.13, slab)
                window(*h, pick(gl, rnd), frame, depth=0.13, mullions=(3 - 2 * i, 1), fw=0.045)
                sunshade(h[0] - 0.18, h[1] + 0.18, h[3] + 0.24, 0.5, slab, drop=0.04)
            grille(*holes[1], 0.02, bars, step=0.12, bars=3)
            cage(holes[0][0] - 0.05, holes[0][1] + 0.05, holes[0][2] - 0.06, holes[0][3] + 0.04, 0.3, bars, step=0.13, bars=6)
            h = holes[2]
            reveal(*h, 0.6, wall)
            quad((h[0], 0.6, h[2]), (h[1], 0.6, h[2]), (h[1], 0.6, h[3]), (h[0], 0.6, h[3]), wall)
            quad((h[0] + 0.3, 0.58, h[2]), (h[0] + 1.1, 0.58, h[2]), (h[0] + 1.1, 0.58, h[2] + 2.02), (h[0] + 0.3, 0.58, h[2] + 2.02), door)
            window(h[0] + 1.5, h[0] + 2.6, h[2] + 0.75, h[2] + 2.0, pick(gl, rnd), frame, depth=0.05, y=0.52, mullions=(2, 1), fw=0.045)
            a, c = ox + 4.3, ox + 7.6
            box(a, c, -0.95, 0.0, z - 0.06, z + 0.1, slab)
            box(a + 0.02, c - 0.02, -0.93, -0.83, z + 0.1, z + 0.58, tile if f else wall)
            grille(a + 0.02, c - 0.02, z + 0.58, z + 2.5, -0.9, bars, step=0.13, bars=5)
            for x in (a + 0.02, c - 0.05):
                for k in range(4):
                    box(x, x + 0.03, -0.75 + k * 0.2, -0.73 + k * 0.2, z + 0.1, z + 2.5, bars)
            washing(a + 0.2, c - 0.3, z + 2.25, -0.4, line, rnd)
            box(ox, ox + W, -0.045, 0.0, z + fh - 0.12, z + fh + 0.02, slab)
        cooler(ox + 0.95, oz + 0.12, parts)
        cooler(ox + 2.65, oz + fh + 0.5, parts)
        box(ox + 3.7, ox + 3.95, -0.1, 0.0, oz, oz + H, tile)
        box(ox + 7.75, ox + 7.84, -0.12, 0.0, oz, oz + H, slab)
    periodic(b)


def tin():
    """Villages and suburbs from Cooch Behar to Barishal and the Assam type: corrugated sheets painted or left bare in a
    timber frame, plank shutters, bars, a woven panel."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = wavy('wall', (222, 220, 212), rust=0.3, period=0.16)
    wood, paint, dark = m_plain('wood', (120, 92, 66), rough=0.85, noise=0.24), m_plain('paint', (70, 124, 128), rough=0.7, noise=0.16), m_plain('dark', (52, 42, 36), rough=0.95)
    reed, metal = m_corrugated('reed', (186, 152, 100), period=0.1, tint=0.1, rough=0.95, metal=0.0, axis='v'), iron((110, 90, 74))
    gl = glass(334)

    def b(ox, oz):
        rnd = random.Random(334)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.85, ox + 1.85, z + 0.85, z + 1.95), (ox + 2.5, ox + 3.5, z + 0.85, z + 1.95), (ox + 5.4, ox + 6.4, z + 0.85, z + 1.95)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.1, wood)
                if (i + f) % 3 == 1:   # shut: planks with battens
                    quad((h[0], 0.05, h[2]), (h[1], 0.05, h[2]), (h[1], 0.05, h[3]), (h[0], 0.05, h[3]), paint)
                    for q in (h[2] + 0.16, h[3] - 0.24):
                        box(h[0] + 0.03, h[1] - 0.03, 0.025, 0.05, q, q + 0.08, wood)
                    box((h[0] + h[1]) / 2 - 0.012, (h[0] + h[1]) / 2 + 0.012, 0.035, 0.05, h[2], h[3], dark)
                else:
                    window(*h, pick(gl, rnd), paint, depth=0.12, mullions=(2, 2), fw=0.05)
                    grille(*h, 0.02, metal, step=0.13, bars=2)
                    for a in (h[0] - 0.53, h[1] + 0.03):
                        box(a, a + 0.5, -0.06, -0.025, h[2] + 0.02, h[3] - 0.02, paint)
                box(h[0] - 0.09, h[1] + 0.09, -0.05, 0.0, h[3], h[3] + 0.09, wood)
                box(h[0] - 0.09, h[1] + 0.09, -0.05, 0.0, h[2] - 0.09, h[2], wood)
            box(ox + 6.95, ox + 7.85, -0.01, 0.0, z + 0.12, z + 1.95, reed)
            for q, d in ((0.0, 0.12), (2.25, 0.09), (0.66, 0.05)):
                box(ox, ox + W, -0.045, 0.0, z + q, z + q + d, wood)
            for x in (ox, ox + 2.1, ox + 4.0, ox + 4.75, ox + 6.85):
                box(x - 0.05, x + 0.05, -0.052, 0.0, z + 0.12, z + fh, wood)
    periodic(b)


def puran():
    """Old Dhaka and Murshidabad, Sylhet, Howrah's lanes: plaster fallen from thin old brick, round heads on stubby
    columns, a room of new brick added above, tin over the windows, wires."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, brick = photo.plaster('wall', (218, 194, 158), dirt=0.46), m_brick('brick', (178, 104, 80), mortar=(0.5, 0.42, 0.34), tint=0.4, brick=(0.2, 0.055), var=0.32)
    trim, leaf, frame = m_plain('trim', (222, 206, 174), rough=0.95, noise=0.26, tint=0.5), louvres('sage'), m_plain('frame', (92, 104, 92), noise=0.08)
    metal, sheet_, line, wire = iron((76, 70, 64)), m_corrugated('sheet', (150, 112, 90), period=0.12, tint=0.0, rough=0.75, metal=0.2, axis='u'), cloth(), m_plain('wire', (34, 34, 36), noise=0.0)
    gl = glass(335)

    def b(ox, oz):
        rnd = random.Random(335)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.6 + i * 1.75, ox + 1.6 + i * 1.75, z + 0.75, z + 2.4) for i in range(2)] + [(ox + 4.85, ox + 5.75, z + 0.85, z + 2.2), (ox + 6.5, ox + 7.4, z + 0.85, z + 2.2)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.24, trim)
                window(*h, pick(gl, rnd), frame, depth=0.24, mullions=(2, 1), transom=0.74, fw=0.055)
                if i < 2 and f == 0:
                    arch(h[0], h[1], h[3] - 0.5, wall, 0.22)
                    ring(h[0], h[1], h[3] - 0.5, trim, w=0.13, out=0.06)
                elif i > 1:
                    box(h[0] - 0.1, h[1] + 0.1, -0.09, 0.0, h[2] - 0.1, h[2], trim)
                    grille(*h, 0.0, metal, step=0.13, bars=2)
                    quad((h[0] - 0.2, -0.5, h[3] + 0.06), (h[1] + 0.2, -0.5, h[3] + 0.06), (h[1] + 0.2, 0.0, h[3] + 0.26), (h[0] - 0.2, 0.0, h[3] + 0.26), sheet_)
                if (i + f) % 2 == 0:
                    box(h[0] + 0.02, h[0] + 0.48, 0.05, 0.1, h[2] + 0.03, h[2] + (h[3] - h[2]) * 0.7, leaf)
            box(ox, ox + W, -0.11, 0.0, z + fh - 0.24, z + fh - 0.12, trim)
        # Where the plaster is gone, in ragged steps.
        for k, (x, q, w, h) in enumerate(((3.62, 0.2, 0.7, 1.5), (3.5, 0.45, 1.0, 0.8), (5.95, 1.3, 0.42, 1.25), (5.9, 1.6, 0.5, 0.6), (3.6, 4.3, 0.8, 1.2), (3.75, 4.0, 0.45, 1.7), (7.55, 3.5, 0.4, 0.9))):
            box(ox + x, ox + x + w, -0.006 - 0.003 * k, 0.0, oz + q, oz + q + h, brick)
        a, c, z = ox + 0.3, ox + 3.6, oz + fh
        box(a, c, -0.75, 0.0, z - 0.1, z + 0.06, trim)
        rail(a, c, z + 0.06, -0.71, metal, h=0.8, step=0.14)
        washing(a + 0.2, c - 0.2, z + 0.95, -0.82, line, rnd)
        for k in range(3):
            box(ox, ox + W, -0.9 - 0.06 * k, -0.88 - 0.06 * k, oz + 2.62 + 0.1 * k, oz + 2.64 + 0.1 * k, wire)
    periodic(b)


def writers():
    """BBD Bagh, Curzon Hall, High Courts and colleges, 1880-1910: red brick or red wash with white columns, cornices,
    round heads and balustrades."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    brick = m_brick('wall', (184, 92, 72), mortar=(0.5, 0.36, 0.3), tint=0.4, brick=(0.23, 0.07), var=0.16)
    white, frame, leaf = m_plain('white', (240, 230, 208), rough=0.86, noise=0.14, tint=0.15), m_plain('frame', (70, 88, 74), rough=0.6, noise=0.06), louvres('green')
    gl = glass(336)

    def b(ox, oz):
        rnd = random.Random(336)
        for f in range(2):
            z = oz + f * fh
            for h in range(2):
                x = ox + h * W / 2
                x0, x1, z0, z1 = x + 1.15, x + 2.85, z + 0.85, z + 3.7
                wall_with_holes(x, x + W / 2, z, z + fh, [(x0, x1, z0, z1)], brick)
                reveal(x0, x1, z0, z1, 0.4, white)
                if f == 0:
                    arch(x0, x1, z1 - 0.85, brick, 0.38)
                    ring(x0, x1, z1 - 0.85, white, w=0.2, out=0.09)
                    top = z1 - 0.85
                else:
                    surround(x0, x1, z0, z1, white, w=0.18, out=0.08, sill=False)
                    prism([(x0 - 0.36, z1 + 0.18), (x1 + 0.36, z1 + 0.18), ((x0 + x1) / 2, z1 + 0.3)], -0.2, 0.0, white)
                    top = z1 - 0.7
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.4, mullions=(4, 1), transom=(top - z0) / (z1 - z0), fw=0.05)
                for s in range(2):
                    if (s + h + f) % 3:
                        a = x0 + 0.02 + s * 0.84
                        box(a, a + 0.82, 0.16, 0.22, z0 + 0.02, top, leaf)
                for a in (x0 - 0.2, x1):
                    box(a, a + 0.2, -0.07, 0.0, z0, z1 - (0.85 if f == 0 else 0), white)
                # Balustrade below the light.
                box(x0 - 0.3, x1 + 0.3, -0.3, 0.0, z0 - 0.12, z0, white)
                box(x0 - 0.3, x1 + 0.3, -0.29, 0.0, z0 - 0.72, z0 - 0.62, white)
                for k in range(9):
                    q = x0 - 0.24 + k * (x1 - x0 + 0.36) / 8
                    box(q, q + 0.11, -0.25, -0.06, z0 - 0.62, z0 - 0.12, white)
                for s in (-0.46, 0.14):   # twinned columns
                    a = x + s
                    box(a - 0.04, a + 0.36, -0.46, 0.0, z + 0.14, z + 0.4, white)
                    box(a + 0.02, a + 0.3, -0.38, -0.08, z + 0.4, z + fh - 0.72, white)
                    box(a + 0.07, a + 0.25, -0.42, -0.04, z + 0.4, z + fh - 0.72, white)
                    box(a - 0.05, a + 0.37, -0.47, 0.0, z + fh - 0.72, z + fh - 0.52, white)
            box(ox, ox + W, -0.44, 0.0, z + fh - 0.5, z + fh - 0.26, brick)
            box(ox, ox + W, -0.6, 0.0, z + fh - 0.26, z + fh - 0.12, white)
            box(ox, ox + W, -0.5, 0.0, z + fh - 0.12, z + 0.14 + fh, white)
    periodic(b)


def shops():
    """A row in the para: a sweet shop, a dispensary, a tea stall under tin, shutters in green and blue, boards in
    Bengali, posters pasted over posters."""
    W, H = Cell.W, Cell.H
    wall, step = photo.plaster('wall', (212, 192, 156), dirt=0.42, tint=0.0), m_plain('step', (142, 132, 116), rough=0.95, noise=0.2)
    signs = paints([(24, 116, 76), (206, 38, 42), (242, 238, 226), (30, 88, 150), (236, 178, 40), (214, 92, 128)])
    steel, blue = m_corrugated('steel', (96, 130, 112), period=0.09, tint=0.0, rough=0.55, metal=0.2, axis='v'), m_corrugated('blue', (70, 108, 146), period=0.09, tint=0.0, rough=0.55, metal=0.2, axis='v')
    tin_, dark, wood = m_corrugated('tin', (160, 130, 108), period=0.12, tint=0.0, rough=0.75, metal=0.2, axis='u'), m_plain('dark', (48, 42, 38), rough=0.85, noise=0.06), m_plain('wood', (124, 88, 58), rough=0.8, noise=0.16)
    lit, wire = lit_glass(337, [(0.34, 0.3, 0.22), (0.27, 0.29, 0.28), (0.36, 0.26, 0.14)]), m_plain('wire', (30, 30, 32), noise=0.0)

    def b(ox, oz):
        rnd = random.Random(337)
        bays = [(0.25, 2.25), (2.55, 3.8), (4.25, 5.5), (5.75, 7.75)]
        top = oz + 2.6
        wall_with_holes(ox, ox + W, oz, oz + H, [(ox + a, ox + c, oz + 0.3, top) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            a, c = ox + a, ox + c
            reveal(a, c, oz + 0.3, top, 0.5, dark)
            if i in (1, 2):
                y = 0.08 + 0.02 * i
                quad((a, y, oz + 0.3), (c, y, oz + 0.3), (c, y, top), (a, y, top), steel if i == 1 else blue)
                for k in range(4):   # posters
                    x = a + 0.1 + (k % 2) * 0.52
                    box(x, x + 0.38, y - 0.012 - 0.003 * k, y, oz + 0.75 + (k // 2) * 0.62, oz + 1.28 + (k // 2) * 0.62, signs[(k * 2 + i) % 6])
            else:
                quad((a, 0.5, oz + 0.3), (c, 0.5, oz + 0.3), (c, 0.5, top), (a, 0.5, top), lit[i % 3])
                box(a, c, 0.04, 0.4, oz + 0.3, oz + 1.05, wood if i else signs[2])
                for k in range(6):
                    x = a + 0.08 + k * 0.32
                    box(x, x + 0.25, 0.1 + 0.004 * k, 0.32, oz + 1.05, oz + 1.2 + 0.1 * (k % 3), signs[rnd.randrange(6)])
                    box(x, x + 0.24, 0.36 + 0.004 * k, 0.48, oz + 1.75, oz + 1.98 + 0.06 * (k % 2), signs[rnd.randrange(6)])
                box(a, c, 0.34, 0.49, oz + 1.7, oz + 1.75, wood)
            m, t = ((1, 2), (3, 2), (4, 1), (0, 2))[i]
            box(a - 0.1, c + 0.1, -0.16 - 0.03 * (i % 2), 0.0, oz + 2.78, oz + 3.55 + 0.08 * (i % 3), signs[m])
            letters(a + 0.02, c - 0.02, oz + 3.0, oz + 3.3, -0.16 - 0.03 * (i % 2), signs[t], step=0.19, gap=6)
            box(a + 0.05, c - 0.05, -0.185 - 0.03 * (i % 2), -0.16 - 0.03 * (i % 2), oz + 3.29, oz + 3.33, signs[t])
        quad((ox + 5.6, -1.3, oz + 2.3), (ox + 7.95, -1.3, oz + 2.3), (ox + 7.95, 0.0, oz + 2.72), (ox + 5.6, 0.0, oz + 2.72), tin_)
        for x in (ox + 5.66, ox + 7.82):
            box(x, x + 0.08, -1.24, -1.16, oz + 0.3, oz + 2.32, wood)
        box(ox, ox + W, -0.5, 0.0, oz, oz + 0.3, step)
        for k in range(3):
            box(ox, ox + W, -0.36 - 0.05 * k, -0.34 - 0.05 * k, oz + 3.8 + 0.1 * k, oz + 3.825 + 0.1 * k, wire)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.2, oz + H - 0.05, step)
    periodic(b)


def roof():
    sheet_roof(0.36)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('bengal_kolkata', kolkata, 'facade', 8.0, 7.0, 2),
    ('bengal_tin', tin, 'facade', 8.0, 5.4, 2),
    ('bengal_barred', barred, 'facade', 8.0, 5.8, 2),
    ('bengal_facing', facing, 'facade', 8.0, 6.0, 2),
    ('bengal_puran', puran, 'facade', 8.0, 6.0, 2),
    ('bengal_writers', writers, 'facade', 8.0, 9.0, 2),
    ('bengal_shops', shops, 'ground', 8.0, 4.4, 1),
    ('bengal_sheets', roof, 'roof', 5.0, 5.0, 0),
]
