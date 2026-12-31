"""The building set of the Arabian peninsula inland and on the Red Sea (src/maps/world/city-regions.js 'arabia').

Eight cells, in the order of the runtime's regional slots: Saudi Arabia, with Yemen in the same clothes. Riyadh's flats
in beige render and limestone, the mud brick of Najd, the teak bays of Jeddah, walled villas, and the two-coloured
stone of the great mosques. gulf.py has the coast of the Gulf.
"""
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_stone, m_siding,
                        m_corrugated, m_glass)
import photo
from italy import glass, pick, window
from france import iron_mat
from greece import bars
from spain import blind, rollers
from gulf import cooler, coolers, lattice, pointed, screed

# No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).


def flats():
    """1975-2000, Olaya, Malaz, Aziziyah: beige render ruled in blocks, slim windows in raised frames, coolers, grilles."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (228, 216, 194), dirt=0.2, courses=0.62), m_plain('trim', (238, 229, 210), rough=0.85, tint=0.5)
    frame, iron = m_plain('frame', (108, 92, 74), rough=0.5, noise=0.0), iron_mat()
    roll, (case, fins) = rollers([(202, 190, 164), (146, 126, 98)]), coolers()
    gl = glass(121)

    def b(ox, oz):
        rnd = random.Random(121)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.75, ox + 1.65, z + 0.85, z + 2.4), (ox + 2.45, ox + 3.35, z + 0.85, z + 2.4), (ox + 4.7, ox + 6.4, z + 0.12, z + 2.45), (ox + 6.95, ox + 7.5, z + 1.35, z + 2.25)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.2, wall)
                window(*h, pick(gl, rnd), frame, depth=0.2, mullions=(1 if i == 3 else 2, 1), transom=0.7 if i < 3 else None, fw=0.055)
                blind(*h, (0.5, 0.0, 0.3, 0.0, 0.0, 1.0, 0.65, 0.4)[4 * f + i], roll[(i + f) % 2], y=0.05)
            for i, h in enumerate(holes[:2]):
                for a in (h[0] - 0.17, h[1] + 0.03):
                    box(a, a + 0.14, -0.1, 0.0, z + 0.3, z + 2.62, trim)
                box(h[0] - 0.2, h[1] + 0.2, -0.16, 0.0, z + 2.62, z + 2.76, trim)
                cooler(h[0] + 0.12, z + 0.34, case, fins)
            box(ox + 4.4, ox + 6.7, -0.85, 0.0, z - 0.09, z + 0.08, trim)
            box(ox + 4.42, ox + 6.68, -0.83, -0.72, z + 0.08, z + 0.7, wall)
            bars(ox + 4.42, ox + 6.68, -0.79, z + 0.7, iron, h=0.35, step=0.19)
            box(ox, ox + W, -0.05, 0.0, z + fh - 0.13, z + fh - 0.02, trim)
    periodic(b)


def najd():
    """Diriyah, Masmak, old Buraydah and Hail, the towers of Asir and Hadhramaut: mud plaster, rows of triangular vents."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, edge = photo.plaster('wall', (204, 166, 124), dirt=0.26), m_plain('edge', (228, 214, 190), rough=0.95, noise=0.08, tint=0.2)
    wood, dark = m_plain('wood', (110, 76, 48), rough=0.8, noise=0.12), m_plain('dark', (46, 34, 26), rough=0.95)
    gl = glass(122)

    def b(ox, oz):
        rnd = random.Random(122)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 1.3, ox + 2.05, z + 0.85, z + 1.95), (ox + 5.2, ox + 5.95, z + 0.85, z + 1.95)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.32, wall)
                window(*h, pick(gl, rnd), wood, depth=0.3, mullions=(2, 2), fw=0.075)
                if (i + f) % 2:
                    box(h[0] + 0.03, h[0] + 0.37, 0.1, 0.15, h[2] + 0.03, h[3] - 0.03, wood)
                box(h[0] - 0.1, h[1] + 0.1, -0.04, 0.0, h[3], h[3] + 0.1, wood)
            # Vents: three over three, set back so far that they are always black.
            for k in range(7):
                a = ox + 0.25 + k * 1.08
                prism([(a, z + 2.3), (a + 0.36, z + 2.3), (a + 0.18, z + 2.62)], -0.004, 0.0, dark)
            box(ox, ox + W, -0.05, 0.0, z + 2.14, z + 2.2, edge)
        # Stepped crenels are drawn as a relief under the parapet.
        for k in range(8):
            a = ox + 0.1 + k * W / 8
            prism([(a, oz + H - 0.28), (a + 0.72, oz + H - 0.28), (a + 0.36, oz + H - 0.03)], -0.05, 0.0, edge)
    periodic(b)


def roshan():
    """Al-Balad in Jeddah, old Medina, Mecca and Yanbu: coral stone under white plaster, bays of carved teak over each other."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, edge = photo.plaster('wall', (236, 229, 214), dirt=0.2), m_plain('edge', (240, 235, 222), rough=0.9, tint=0.4)
    teak, pale = m_plain('teak', (122, 82, 52), rough=0.7, noise=0.1), m_plain('pale', (142, 102, 68), rough=0.7, noise=0.1)
    slats = m_siding('slats', (112, 76, 50), board=0.08, tint=0.0, rough=0.7, shadow=0.55)
    gl = glass(123)

    def b(ox, oz):
        rnd = random.Random(123)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 4.85, ox + 5.75, z + 0.95, z + 2.55), (ox + 6.35, ox + 7.2, z + 0.95, z + 2.55)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.26, wall)
                window(*h, pick(gl, rnd), teak, depth=0.26, mullions=(2, 2), fw=0.07)
                box(h[0], h[1], 0.06, 0.11, h[2], h[2] + 0.85, slats)
                box(h[0] - 0.12, h[1] + 0.12, -0.14, 0.0, h[3] + 0.04, h[3] + 0.14, teak)
            # The bay hangs over the street on carved brackets.
            x0, x1, y = ox + 0.55, ox + 3.45, -0.75
            z0, z1 = z + 0.42, z + 2.9
            wall_with_holes(x0, x1, z0, z1, [(x0 + 0.14 + k * 0.92, x0 + 0.92 + k * 0.92, z0 + 0.95, z0 + 1.85) for k in range(3)], teak, y=y)
            for x in (x0, x1):
                quad((x, y, z0), (x, 0, z0), (x, 0, z1), (x, y, z1), teak)
            for k in range(3):
                a = x0 + 0.14 + k * 0.92
                window(a, a + 0.78, z0 + 0.95, z0 + 1.85, pick(gl, rnd), pale, depth=0.1, y=y, fw=0.04)
                if (k + f) % 3:
                    box(a + 0.01, a + 0.77, y + 0.02, y + 0.06, z0 + (1.4 if k == 1 else 0.96), z0 + 1.84, slats)
                box(a + 0.03, a + 0.75, y - 0.035, y, z0 + 0.12, z0 + 0.82, pale)
                box(a + 0.13, a + 0.65, y - 0.05, y - 0.03, z0 + 0.24, z0 + 0.7, slats)
                lattice(a + 0.02, a + 0.76, z0 + 1.96, z0 + 2.36, y - 0.03, pale, step=0.12)
            box(x0 - 0.12, x1 + 0.12, y - 0.16, 0.0, z1, z1 + 0.13, teak)
            box(x0 - 0.05, x1 + 0.05, y - 0.07, 0.0, z0 - 0.1, z0, teak)
            for k in range(3):
                a = x0 + 0.1 + k * 1.28
                prism([(a, z0 - 0.1), (a + 0.14, z0 - 0.1), (a + 0.14, z0 - 0.4), (a, z0 - 0.4)], y * 0.55, 0.0, teak)
        for x in (ox + 3.95, ox + W - 0.2):
            box(x, x + 0.16, -0.05, 0.0, oz, oz + H, edge)
        box(ox, ox + W, -0.06, 0.0, oz + H - 0.14, oz + H - 0.02, edge)
    periodic(b)


def limestone():
    """After 2000, King Fahd Road, Hittin, the hotels of Mecca and Medina: Riyadh stone, tall slots of glass, dark spandrels."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (222, 205, 174), tint=0.9, block=(1.0, 0.5), rough=0.8, var=0.07, joint=0.01)
    frame, spandrel = m_plain('frame', (76, 74, 70), rough=0.4, metal=0.3, noise=0.0), m_plain('spandrel', (98, 100, 98), rough=0.3, noise=0.05)
    trim = m_plain('trim', (234, 222, 198), rough=0.8, tint=0.5)
    gl = glass(124)

    def b(ox, oz):
        rnd = random.Random(124)
        for h in range(2):
            x = ox + h * W / 2
            slots = [(x + 0.55, x + 1.65), (x + 2.2, x + 3.45)]
            wall_with_holes(x, x + W / 2, oz, oz + H, [(a, c, oz + 0.3, oz + H - 0.25) for a, c in slots], wall)
            for a, c in slots:
                reveal(a, c, oz + 0.3, oz + H - 0.25, 0.24, wall)
                window(a, c, oz + 0.3, oz + 2.75, pick(gl, rnd), frame, depth=0.24, mullions=(2, 1), transom=0.3, fw=0.055)
                window(a, c, oz + 3.4, oz + H - 0.25, pick(gl, rnd), frame, depth=0.24, mullions=(2, 1), transom=0.3, fw=0.055)
                box(a, c, 0.13, 0.24, oz + 2.75, oz + 3.4, spandrel)
            for k in range(3):
                box(x + 1.86, x + 1.99, -0.05, 0.0, oz + 0.5 + k * 2.0, oz + 1.9 + k * 2.0, trim)
            box(x + 3.72, x + 3.98, -0.12, 0.0, oz, oz + H, trim)
        box(ox, ox + W, -0.08, 0.0, oz + H - 0.13, oz + H + 0.02, trim)
    periodic(b)


def villa():
    """The walled villa of every Saudi suburb: blank render, narrow windows held in stone panels, a tall stair window."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, stone = photo.plaster('wall', (234, 224, 204), dirt=0.12), m_stone('stone', (212, 192, 158), tint=0.4, block=(0.6, 0.3), rough=0.85, var=0.1)
    frame, iron, trim = m_plain('frame', (92, 80, 68), rough=0.5, noise=0.0), iron_mat(), m_plain('trim', (240, 232, 216), rough=0.85, tint=0.3)
    roll, (case, fins) = rollers([(214, 204, 182)]), coolers()
    gl = glass(125)

    def b(ox, oz):
        rnd = random.Random(125)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 1.0, ox + 1.6, z + 0.75, z + 2.4), (ox + 2.2, ox + 2.8, z + 0.75, z + 2.4), (ox + 5.6, ox + 6.4, z + (0.3 if f else 0.7), z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.24, stone if i < 2 else wall)
                window(*h, pick(gl, rnd), frame, depth=0.24, mullions=(1 if i < 2 else 2, 3), fw=0.055)
                if f == 0 and i < 2:
                    bars(h[0], h[1], 0.03, h[2], iron, h=1.6, step=0.15)
            blind(*holes[2], (0.0, 0.5)[f], roll[0], y=0.05)
            for a, c in ((ox + 0.62, ox + 1.0), (ox + 1.6, ox + 2.2), (ox + 2.8, ox + 3.18)):
                box(a, c, -0.06, 0.0, z + 0.45, z + 2.62, stone)
            box(ox + 0.55, ox + 3.25, -0.14, 0.0, z + 2.62, z + 2.76, trim)
            box(ox + 0.55, ox + 3.25, -0.1, 0.0, z + 0.33, z + 0.45, trim)
            cooler(ox + 6.7, z + 1.6, case, fins)
        box(ox + 5.3, ox + 5.46, -0.09, 0.0, oz, oz + H - 0.3, trim)
        box(ox + 6.54, ox + 6.64, -0.09, 0.0, oz, oz + H - 0.3, trim)
        box(ox, ox + W, -0.11, 0.0, oz + H - 0.22, oz + H + 0.02, trim)
    periodic(b)


def ablaq():
    """The great mosques and the ministries: grey and cream courses, pointed bays, bronze grilles, a carved frieze. Both storeys are complete: walls are cut at either."""
    W, H = Cell.W, Cell.H
    wall = m_stone('wall', (224, 214, 196), tint=0.4, block=(1.33, 0.5), rough=0.7, var=0.06, joint=0.01)
    light, dark = m_plain('light', (240, 234, 220), rough=0.7, noise=0.05, tint=0.15), m_plain('dark', (160, 148, 134), rough=0.7, noise=0.06, tint=0.15)
    bronze, frame = m_plain('bronze', (136, 104, 62), rough=0.45, metal=0.4, noise=0.06), m_plain('frame', (112, 88, 60), rough=0.5, noise=0.03)
    gl = glass(126)

    def b(ox, oz):
        rnd = random.Random(126)
        for f in range(2):
            z = oz + f * H / 2
            for h in range(2):
                x = ox + h * W / 2
                x0, x1, spring, top = x + 1.0, x + 3.0, z + 2.0, z + 3.3
                wall_with_holes(x, x + W / 2, z, z + H / 2, [(x0, x1, z + 0.4, top)], wall)
                reveal(x0, x1, z + 0.4, top, 0.7, light)
                pointed(x0, x1, spring, top, wall, 0.3)
                window(x0, x1, z + 0.4, top, pick(gl, rnd), bronze, depth=0.65, mullions=(3, 3), fw=0.08)
                # Courses in two colours beside the opening, and voussoirs over it.
                for k in range(4):
                    y = z + 0.4 + k * 0.4
                    for a, c in ((x0 - 0.36, x0), (x1, x1 + 0.36)):
                        box(a, c, -0.07, 0.0, y, y + 0.4, dark if k % 2 else light)
                n = 11
                for k in range(n):
                    s, t = -1 + 2 * k / n, -1 + 2 * (k + 1) / n
                    at = lambda q, r, e: ((x0 + x1) / 2 + q * r, spring + e * (1 - abs(q) ** 1.7) ** 0.8)
                    prism([at(s, 1.0, 1.32), at(t, 1.0, 1.32), at(t, 1.38, 1.72), at(s, 1.38, 1.72)], -0.09 - 0.002 * (k % 2), 0.0, dark if k % 2 else light)
                for k in range(5):
                    a = x + 0.12 + k * 0.78
                    box(a, a + 0.62, -0.07, 0.0, z + 3.93, z + 4.17, dark if k % 2 else light)
            for x in (ox, ox + W / 2):
                box(x - 0.26, x + 0.26, -0.13, 0.0, z + 0.24, z + 3.78, light)
            box(ox, ox + W, -0.17, 0.0, z + 3.78, z + 3.92, light)
            box(ox, ox + W, -0.24, 0.0, z + 4.22, z + 4.46, light)
            box(ox, ox + W, -0.16, 0.0, z, z + 0.24, dark)
    periodic(b)


def shops():
    """The street floor: stone piers, wide shop fronts, green and gold sign boxes, half of the roller doors down."""
    W, H = Cell.W, Cell.H
    wall = m_stone('wall', (208, 190, 160), tint=0.0, block=(0.8, 0.44), rough=0.75, var=0.08)
    alu, dark = m_plain('alu', (170, 166, 154), rough=0.35, metal=0.5, noise=0.0), m_plain('dark', (54, 46, 38), rough=0.5, noise=0.05)
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.0) for i, c in enumerate([(34, 96, 62), (236, 230, 212), (128, 52, 42)])]
    steel = m_corrugated('steel', (150, 144, 130), period=0.1, tint=0.0, rough=0.5, metal=0.4, axis='v')
    lit = [m_glass(f'shop{i}', 1270 + i, style='plain', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate([(0.24, 0.2, 0.13), (0.18, 0.18, 0.16)])]

    def b(ox, oz):
        bays = [(ox + 0.4, ox + 3.6), (ox + 4.4, ox + 7.6)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.04, oz + 2.85) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.04, oz + 2.85, 0.4, wall)
            if i == 0:
                window(a, a + 2.1, oz + 0.04, oz + 2.85, lit[0], alu, depth=0.4, mullions=(3, 1), transom=0.8, fw=0.06)
                quad((a + 2.1, 0.36, oz), (c, 0.36, oz), (c, 0.36, oz + 2.85), (a + 2.1, 0.36, oz + 2.85), steel)
            else:
                quad((a, 0.35, oz + 1.6), (a + 1.5, 0.35, oz + 1.6), (a + 1.5, 0.35, oz + 2.85), (a, 0.35, oz + 2.85), steel)
                window(a, a + 1.5, oz + 0.04, oz + 1.65, lit[1], dark, depth=0.4, mullions=(1, 1), fw=0.06)
                window(a + 1.5, c, oz + 0.04, oz + 2.85, lit[0], dark, depth=0.4, mullions=(2, 1), transom=0.8, fw=0.06)
            box(a - 0.1, c + 0.1, -0.15 - 0.012 * i, 0.0, oz + 2.95, oz + 3.65, signs[0] if i == 0 else signs[2])
            for j in range(10):
                if j not in (3, 6):
                    x = a + 0.25 + j * 0.28
                    box(x, x + 0.17, -0.2, -0.14, oz + 3.17, oz + 3.34 + 0.08 * (j % 3), signs[1])
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.45, oz + H - 0.25, wall)
    periodic(b)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('arabia_flats', flats, 'facade', 8.0, 6.2, 2),
    ('arabia_najd', najd, 'facade', 7.7, 5.8, 2),
    ('arabia_roshan', roshan, 'facade', 7.8, 6.6, 2),
    ('arabia_limestone', limestone, 'facade', 8.0, 6.4, 2),
    ('arabia_villa', villa, 'facade', 7.8, 6.0, 2),
    ('arabia_ablaq', ablaq, 'facade', 8.0, 9.0, 2),
    ('arabia_shops', shops, 'ground', 8.0, 4.4, 1),
    ('arabia_screed', screed, 'roof', 5.6, 5.6, 0),
]
