"""The building set of the Gulf coast (world map: src/maps/world/city-regions.js 'gulf').

Eight cells, in the order of the runtime's regional slots: Kuwait, Bahrain, Qatar, the Emirates and Oman. Cream render
over everything, air conditioners in the walls of the 1970s, blue strip glazing of the 1990s, white villas with arches,
and the coral houses with their teak balconies around the creeks. arabia.py has the inland and the Red Sea.
"""
import math
import random

from facade_kit import (Cell, box, quad, prism, wall_with_holes, reveal, periodic, m_plain, m_stucco, m_stone, m_siding,
                        m_corrugated, m_glass)
import photo
from italy import glass, pick, window
from greece import bars
from spain import awning, blind, canvas, rollers

# No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).


def pointed(x0, x1, spring, top, wall, depth, y=0.0, steps=8):
    """Fill the corners over the springing so that the opening ends in a pointed arch at height `top`."""
    cx, r, rise = (x0 + x1) / 2, (x1 - x0) / 2, top - spring
    for s in (-1, 1):
        pts = [(cx + s * r, spring), (cx + s * r, top + 0.002), (cx, top + 0.002)]
        for t in range(1, steps):
            a = t / steps
            pts.append((cx + s * r * math.sin(a * math.pi / 2) ** 1.25, spring + rise * (1 - a) ** 0.62))
        prism(pts, y, y + depth, wall)


def cooler(x, z, case, fins, w=0.66):
    """An air conditioner through the wall, on its bracket."""
    box(x, x + w, -0.34, 0.0, z, z + 0.42, case)
    box(x + 0.05, x + w - 0.05, -0.36, -0.33, z + 0.05, z + 0.37, fins)


def coolers():
    return (m_plain('case', (206, 202, 190), rough=0.6, noise=0.08),
            m_corrugated('fins', (112, 112, 106), period=0.045, tint=0.0, rough=0.6, metal=0.2, axis='v'))


def lattice(x0, x1, z0, z1, y, wood, step=0.17):
    """Mashrabiya: crossed slats in front of a dark room."""
    for k in range(1, max(2, round((x1 - x0) / step))):
        x = x0 + k * (x1 - x0) / max(2, round((x1 - x0) / step))
        box(x - 0.026, x + 0.026, y, y + 0.03, z0, z1, wood)
    for k in range(1, max(2, round((z1 - z0) / step))):
        z = z0 + k * (z1 - z0) / max(2, round((z1 - z0) / step))
        box(x0, x1, y + 0.005, y + 0.034, z - 0.026, z + 0.026, wood)


def block():
    """1970-90, Deira, Karama, Hamdan Street, Salmiya: render, a sunk balcony, small windows, a cooler under each."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (232, 225, 210), dirt=0.2), m_plain('trim', (238, 233, 220), rough=0.85, tint=0.5)
    frame, iron = m_plain('frame', (122, 112, 98), rough=0.5, noise=0.0), m_plain('iron', (150, 146, 134), rough=0.6, noise=0.04)
    roll, (case, fins) = rollers([(206, 196, 172), (160, 146, 120)]), coolers()
    gl = glass(111)

    def b(ox, oz):
        rnd = random.Random(111)
        for f in range(2):
            z = oz + f * fh
            log = (ox + 0.5, ox + 3.5, z + 0.1, z + 2.65)
            small = [(ox + 4.7, ox + 5.75, z + 1.05, z + 2.35), (ox + 6.55, ox + 7.4, z + 1.05, z + 2.35)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *small], wall)
            reveal(*log, 0.95, wall)
            quad((log[0], 0.95, log[2]), (log[1], 0.95, log[2]), (log[1], 0.95, log[3]), (log[0], 0.95, log[3]), wall)
            window(ox + 0.8, ox + 2.3, z + 0.12, z + 2.3, pick(gl, rnd), frame, depth=0.05, y=0.88, mullions=(2, 1), fw=0.06)
            blind(ox + 0.8, ox + 2.3, z + 0.12, z + 2.3, (0.35, 0.0)[f], roll[f], y=0.86)
            cooler(ox + 2.6, z + 1.75, case, fins)
            box(log[0], log[1], -0.05, 0.08, z + 0.1, z + 0.62, trim)
            bars(log[0], log[1], -0.01, z + 0.62, iron, h=0.4, step=0.2)
            for i, h in enumerate(small):
                reveal(*h, 0.2, wall)
                window(*h, pick(gl, rnd), frame, depth=0.2, mullions=(2, 1), fw=0.055)
                blind(*h, (0.0, 0.6, 0.3, 1.0)[2 * f + i], roll[(i + f) % 2], y=0.06)
                box(h[0] - 0.12, h[1] + 0.12, -0.3, 0.0, z + 2.42, z + 2.52, trim)
            cooler(ox + 4.9, z + 0.5, case, fins)
            if f:
                cooler(ox + 6.64, z + 0.5, case, fins)
            box(ox, ox + W, -0.06, 0.0, z - 0.1, z + 0.04, trim)
        for x in (ox + 4.1, ox + 7.7):
            box(x, x + 0.22, -0.16, 0.0, oz, oz + H, trim)
    periodic(b)


def creek_house():
    """Before 1950, Al Fahidi, Muharraq, Souq Waqif, Muttrah: coral and gypsum plaster, teak balconies, pierced panels."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, gyps = photo.plaster('wall', (226, 214, 190), dirt=0.2), m_plain('gypsum', (240, 235, 222), rough=0.85, tint=0.2)
    teak, dark = m_plain('teak', (112, 74, 46), rough=0.7, noise=0.1), m_plain('dark', (40, 30, 24), rough=0.9)
    slats = m_siding('slats', (128, 86, 54), board=0.09, tint=0.0, rough=0.7, shadow=0.5)
    pole = m_plain('pole', (96, 70, 48), rough=0.9, noise=0.1)
    gl = glass(112)

    def b(ox, oz):
        rnd = random.Random(112)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.75, ox + 1.7, z + 0.55, z + 2.3), (ox + 2.3, ox + 3.25, z + 0.55, z + 2.3), (ox + 4.75, ox + 6.75, z + 0.12, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, (x0, x1, z0, z1) in enumerate(holes[:2]):
                reveal(x0, x1, z0, z1, 0.26, wall)
                pointed(x0, x1, z1 - 0.5, z1, wall, 0.2)
                window(x0, x1, z0, z1, pick(gl, rnd), teak, depth=0.26, mullions=(2, 2), fw=0.07)
                if (i + f) % 2:
                    box(x0 + 0.02, (x0 + x1) / 2, 0.12, 0.17, z0 + 0.02, z1 - 0.5, slats)
                # A gypsum screen in its frame above the window.
                box(x0 - 0.06, x1 + 0.06, -0.05, 0.0, z1 + 0.12, z1 + 0.56, gyps)
                for k in range(5):
                    a = x0 + 0.05 + k * (x1 - x0 - 0.1) / 5
                    box(a + 0.02, a + 0.13, -0.056, -0.04, z1 + 0.18, z1 + 0.5, dark)
            x0, x1, z0, z1 = holes[2]
            reveal(x0, x1, z0, z1, 0.24, wall)
            window(x0, x1, z0, z1, pick(gl, rnd), teak, depth=0.24, mullions=(4, 1), transom=0.72, fw=0.08)
            if f:
                box(x0 - 0.45, x1 + 0.45, -1.0, 0.0, z0 - 0.14, z0 - 0.02, teak)
                for k in range(5):
                    a = x0 - 0.42 + k * (x1 - x0 + 0.76) / 4
                    box(a, a + 0.09, -0.97, -0.88, z0 - 0.02, z1 + 0.18, teak)
                box(x0 - 0.42, x1 + 0.42, -0.95, -0.91, z0 + 0.06, z0 + 0.92, slats)
                box(x0 - 0.46, x1 + 0.46, -0.99, -0.86, z0 + 0.92, z0 + 1.0, teak)
                quad((x0 - 0.5, 0.0, z1 + 0.5), (x1 + 0.5, 0.0, z1 + 0.5), (x1 + 0.5, -1.1, z1 + 0.2), (x0 - 0.5, -1.1, z1 + 0.2), slats)
            else:
                for k in range(7):
                    a = ox + 4.35 + k * 0.45
                    box(a, a + 0.1, -0.3, 0.0, z + 2.62, z + 2.72, pole)
        box(ox, ox + W, -0.07, 0.0, oz + H - 0.16, oz + H + 0.02, gyps)
        box(ox + 3.72, ox + 3.92, -0.09, 0.0, oz, oz + H - 0.16, gyps)
    periodic(b)


def strip():
    """1985-2005, Sheikh Zayed Road's back rows, Al Barsha, West Bay: tiles or cladding between bands of blue glass."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (226, 220, 208), tint=0.9, block=(0.8, 0.6), rough=0.55, var=0.05, joint=0.01)
    frame, fin = m_plain('frame', (196, 200, 200), rough=0.35, metal=0.4, noise=0.0), m_plain('fin', (232, 230, 222), rough=0.7, tint=0.4)
    blue = [m_glass(f'blue{i}', 1130 + i, tint_color=(0.09, 0.17 + 0.012 * (i % 3), 0.24), rough=0.05) for i in range(8)]

    def b(ox, oz):
        rnd = random.Random(113)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.45, ox + 3.65, z + 0.95, z + 2.7), (ox + 4.35, ox + 7.55, z + 0.95, z + 2.7)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.1, fin)
                n = 3
                for k in range(n):
                    a, c = h[0] + k * (h[1] - h[0]) / n, h[0] + (k + 1) * (h[1] - h[0]) / n
                    window(a, c, h[2], h[3], pick(blue, rnd), frame, depth=0.1, mullions=(1, 1), transom=0.7, fw=0.045)
            box(ox, ox + W, -0.14, 0.0, z + 0.78, z + 0.9, fin)
        for x in (ox, ox + W / 2):
            box(x - 0.24, x + 0.24, -0.24, 0.0, oz, oz + H, fin)
    periodic(b)


def marina():
    """After 2000, JLT, Reem, Lusail, The Pearl: white slabs, glass fronts, tall sliding doors, a brown panel beside them."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, slab = photo.plaster('wall', (238, 234, 225), dirt=0.07), m_plain('slab', (240, 238, 232), rough=0.75, tint=0.2)
    tone = photo.plaster('tone', (188, 164, 138), dirt=0.06, tint=0.8)
    frame, rail = m_plain('frame', (88, 92, 94), rough=0.4, metal=0.3, noise=0.0), m_plain('rail', (176, 180, 180), rough=0.3, metal=0.5, noise=0.0)
    pane = m_plain('pane', (142, 172, 180), rough=0.12, noise=0.03)
    roll = rollers([(222, 218, 208), (190, 182, 166)])
    gl = glass(114)

    def b(ox, oz):
        rnd = random.Random(114)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.4, ox + 3.6, z + 0.12, z + 2.65)]
            right = [(ox + 4.4, ox + 5.3, z + 0.5, z + 2.65), (ox + 6.0, ox + 7.5, z + 0.5, z + 2.65)]
            wall_with_holes(ox, ox + W / 2, z, z + fh, holes, wall)
            wall_with_holes(ox + W / 2, ox + W, z, z + fh, right, tone if f else wall)
            for i, h in enumerate(holes + right):
                reveal(*h, 0.16, wall)
                window(*h, pick(gl, rnd), frame, depth=0.16, mullions=((4, 1, 2)[i], 1), fw=0.05)
                blind(*h, (0.0, 0.7, 0.25, 0.4, 0.0, 0.55)[3 * f + i], roll[(i + f) % 2], y=0.05)
            x0, x1 = ox + 0.06, ox + 3.94
            box(x0, x1, -1.5, 0.0, z - 0.17, z + 0.07, slab)
            for k in range(3):
                a = x0 + 0.03 + k * 1.28
                box(a + 0.02, a + 1.24, -1.46, -1.44, z + 0.1, z + 1.0, pane)
            box(x0, x1, -1.48, -1.41, z + 1.0, z + 1.05, rail)
            box(ox + 3.955, ox + 4.045, -1.52, 0.0, z - 0.17, z + fh - 0.17, slab)
    periodic(b)


def villa():
    """Jumeirah, Khalifa City, Al Waab, Muscat: white and sand villas, pointed arches, moulded frames, a pierced parapet."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (238, 232, 219), dirt=0.09), m_plain('trim', (242, 238, 228), rough=0.8, tint=0.35)
    frame, wood = m_plain('frame', (96, 72, 54), rough=0.6, noise=0.04), m_plain('wood', (124, 88, 60), rough=0.7, noise=0.08)
    gl = glass(115)

    def b(ox, oz):
        rnd = random.Random(115)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.8, ox + 1.75, z + 0.7, z + 2.45), (ox + 2.4, ox + 3.35, z + 0.7, z + 2.45), (ox + 4.9, ox + 7.0, z + 0.1, z + 2.55)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, (x0, x1, z0, z1) in enumerate(holes):
                reveal(x0, x1, z0, z1, 0.26, wall)
                pointed(x0, x1, z1 - (0.55 if i < 2 else 0.8), z1, wall, 0.2)
                window(x0, x1, z0, z1, pick(gl, rnd), frame, depth=0.26, mullions=(2 if i < 2 else 3, 1), transom=0.62, fw=0.06)
                w = 0.13
                box(x0 - w, x0, -0.06, 0.0, z0, z1 + w, trim)
                box(x1, x1 + w, -0.06, 0.0, z0, z1 + w, trim)
                box(x0 - w - 0.04, x1 + w + 0.04, -0.09, 0.0, z1 + w, z1 + w + 0.12, trim)
                if i < 2:
                    box(x0 - w - 0.05, x1 + w + 0.05, -0.15, 0.0, z0 - 0.12, z0, trim)
            if f:
                box(ox + 4.6, ox + 7.3, -0.7, 0.0, z - 0.06, z + 0.09, trim)
                for k in range(11):
                    a = ox + 4.68 + k * 0.245
                    box(a, a + 0.1, -0.66, -0.56, z + 0.09, z + 0.78, trim)
                box(ox + 4.58, ox + 7.32, -0.7, -0.52, z + 0.78, z + 0.88, trim)
            else:
                lattice(ox + 0.8, ox + 1.75, z + 0.7, z + 1.85, 0.08, wood)
        box(ox, ox + W, -0.12, 0.0, oz + H - 0.2, oz + H + 0.03, trim)
        for x in (ox + 4.12, ox + 7.7):
            box(x, x + 0.2, -0.1, 0.0, oz, oz + H - 0.2, trim)
    periodic(b)


def majlis():
    """Mosques, ministries, museums, palaces: honey limestone, tall pointed bays, pierced screens, a crenellated top."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall = m_stone('wall', (228, 217, 194), tint=0.6, block=(1.33, 0.5), rough=0.8, var=0.07, joint=0.01)
    stone, frame = m_plain('stone', (238, 231, 214), rough=0.75, noise=0.05, tint=0.3), m_plain('frame', (110, 86, 60), rough=0.6, noise=0.03)
    screen = m_plain('screen', (214, 200, 172), rough=0.8, noise=0.05)
    gl = glass(116)

    def b(ox, oz):
        rnd = random.Random(116)
        for h in range(2):
            x = ox + h * W / 2
            wall_with_holes(x, x + W / 2, oz, oz + H, [(x + 0.95, x + 3.05, oz + 0.6, oz + 7.6)], wall)
            reveal(x + 0.95, x + 3.05, oz + 0.6, oz + 7.6, 0.6, stone)
            pointed(x + 0.95, x + 3.05, oz + 5.9, oz + 7.6, wall, 0.3)
            for f in range(2):
                z0, z1 = oz + (0.6, 4.5)[f], oz + (3.95, 7.6)[f]
                window(x + 0.95, x + 3.05, z0, z1, pick(gl, rnd), frame, depth=0.55, mullions=(3, 2), fw=0.07)
                lattice(x + 1.02, x + 2.98, z0 + 0.05, z0 + 1.25, 0.36, screen, step=0.22)
            box(x + 0.95, x + 3.05, 0.2, 0.6, oz + 3.95, oz + 4.5, stone)
            for a in (x + 0.72, x + 3.05):
                box(a, a + 0.23, -0.1, 0.0, oz + 0.3, oz + 7.85, stone)
            box(x + 0.66, x + 3.34, -0.12, 0.0, oz + 7.85, oz + 8.08, stone)
            for k in range(4):
                a = x + 0.12 + k
                prism([(a, oz + 8.42), (a + 0.76, oz + 8.42), (a + 0.76, oz + 8.62), (a + 0.38, oz + 8.96), (a, oz + 8.62)], -0.07, 0.0, stone)
        box(ox, ox + W, -0.2, 0.0, oz + 8.24, oz + 8.42, stone)
        box(ox, ox + W, -0.12, 0.0, oz, oz + 0.3, stone)
    periodic(b)


def souq():
    """The street floor: shop windows, bright sign boxes, a roller door, a canvas against the sun."""
    W, H = Cell.W, Cell.H
    wall = m_stone('wall', (214, 204, 186), tint=0.0, block=(0.8, 0.55), rough=0.6, var=0.08)
    alu, dark = m_plain('alu', (178, 176, 166), rough=0.35, metal=0.5, noise=0.0), m_plain('dark', (50, 44, 38), rough=0.5, noise=0.05)
    signs = [m_plain(f'sign{i}', c, rough=0.4, noise=0.0) for i, c in enumerate([(26, 110, 96), (188, 142, 58), (232, 228, 216), (150, 44, 44)])]
    steel = m_corrugated('steel', (156, 152, 142), period=0.1, tint=0.0, rough=0.5, metal=0.4, axis='v')
    cloth = canvas([(196, 178, 140)], period=0.4)
    lit = [m_glass(f'shop{i}', 1170 + i, style='plain', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate([(0.24, 0.19, 0.12), (0.17, 0.18, 0.17), (0.26, 0.18, 0.08)])]

    def b(ox, oz):
        bays = [(ox + 0.3, ox + 2.5), (ox + 2.75, ox + 3.8), (ox + 4.3, ox + 6.2), (ox + 6.45, ox + 7.7)]
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + 0.05, oz + 2.9) for a, c in bays], wall)
        for i, (a, c) in enumerate(bays):
            reveal(a, c, oz + 0.05, oz + 2.9, 0.25, wall)
            if i == 1:
                quad((a, 0.22, oz), (c, 0.22, oz), (c, 0.22, oz + 2.9), (a, 0.22, oz + 2.9), steel)
            else:
                window(a, c, oz + 0.05, oz + 2.9, lit[i % 3], alu if i else dark, depth=0.25, mullions=(2 if i else 3, 1), transom=0.78, fw=0.06)
        for i, (a, c) in enumerate(((ox + 0.2, ox + 2.6), (ox + 2.7, ox + 3.86), (ox + 4.2, ox + 6.3), (ox + 6.4, ox + 7.78))):
            box(a, c, -0.16 - 0.01 * i, 0.0, oz + 3.02, oz + 3.72, signs[i])
            for j in range(int((c - a) / 0.26) - 1):
                if j % 4 != 3:
                    x = a + 0.18 + j * 0.26
                    box(x, x + 0.16, -0.2, -0.15, oz + 3.24, oz + 3.24 + 0.16 + 0.1 * (j % 3), signs[2] if i != 2 else signs[3])
        awning(ox + 4.25, ox + 6.25, oz + 3.0, 1.1, 0.5, cloth[0], y=-0.02)
        box(ox, ox + W, -0.1, 0.0, oz + H - 0.42, oz + H - 0.2, wall)
    periodic(b)


def screed():
    """A flat roof of pale screed and dust, with the joints of its bays."""
    W, H = Cell.W, Cell.H
    lay = m_stucco('lay', (214, 206, 190), tint=0.6, rough=0.95, grain=0.12, dirt=0.3, bump=0.15)
    seam = m_plain('seam', (168, 158, 142), rough=0.95, noise=0.1, tint=0.4)
    quad((-W, -H, 0), (2 * W, -H, 0), (2 * W, 2 * H, 0), (-W, 2 * H, 0), lay)
    for k in range(-2, 5):
        box(k * W / 2 - 0.02, k * W / 2 + 0.02, -H, 2 * H, 0, 0.006, seam)
        box(-W, 2 * W, k * H / 2 - 0.02, k * H / 2 + 0.02, 0, 0.005, seam)


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('gulf_block', block, 'facade', 8.0, 6.2, 2),
    ('gulf_creek', creek_house, 'facade', 7.6, 6.0, 2),
    ('gulf_strip', strip, 'facade', 8.0, 6.4, 2),
    ('gulf_marina', marina, 'facade', 8.0, 6.2, 2),
    ('gulf_villa', villa, 'facade', 7.8, 6.2, 2),
    ('gulf_majlis', majlis, 'facade', 8.0, 9.0, 2),
    ('gulf_souq', souq, 'ground', 8.0, 4.4, 1),
    ('gulf_screed', screed, 'roof', 5.6, 5.6, 0),
]
