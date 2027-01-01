"""The building set of New Zealand (world map: src/maps/world/city-regions.js 'new_zealand').

Eight cells, in the order of the runtime's regional slots: painted timber villas, weatherboard houses, flats of precast
concrete and glass, plastered shops of the gold years, lodges of schist and dark timber, white Oamaru stone, shops under
a verandah, corrugated iron.
"""
import random

from facade_kit import (Cell, Mat, _math, _mul_color, pnoise, srgb, stripes, box, quad, prism, wall_with_holes, reveal,
                        periodic, m_plain, m_stone, m_siding, m_corrugated)
import photo
from africa import blind, claustra
from america import letters, lit_glass, rail, sheet
from asia import sliding
from italy import arch, glass, pick, ring, surround, window
from uk import sash


def paint(name='white', value=(242, 241, 236), **kw):
    return m_plain(name, value, **{'rough': 0.6, 'noise': 0.04, **kw})


def villa():
    """Ponsonby, Mount Victoria, Dunedin, 1885-1914: rusticated boards, a faceted bay under a bracketed eave, tall
    sashes with a fanlight, a verandah with a fretwork frieze. No door: the cell repeats up the wall."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = m_siding('wall', (238, 236, 228), board=0.19, tint=1.0, rough=0.65, shadow=0.34), paint()
    deck = m_plain('deck', (134, 116, 98), rough=0.85, noise=0.12)
    tin = m_corrugated('tin', (150, 152, 150), period=0.1, tint=0.0, rough=0.55, metal=0.2, axis='u')
    gl = glass(261)

    def b(ox, oz):
        rnd = random.Random(261)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 4.75, ox + 5.7, z + 0.55, z + 2.5), (ox + 6.45, ox + 7.4, z + 0.55, z + 2.5)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for h in holes:
                reveal(*h, 0.1, white)
                sash(*h, pick(gl, rnd), white, depth=0.1, panes=(2, 1))
                surround(*h, white, w=0.13, out=0.05, head=0.07)
            # Bay with slanted cheeks: three sashes over boards.
            a, c, out, s = ox + 0.45, ox + 3.55, -0.75, 0.62
            pts = [(a, 0.0), (a + s, out), (c - s, out), (c, 0.0)]
            for lo, hi, m in ((0.0, 0.6, wall), (2.45, fh, wall)):
                for (p, q), (r, t) in zip(pts, pts[1:]):
                    quad((p, q, z + lo), (r, t, z + lo), (r, t, z + hi), (p, q, z + hi), m)
            for i, ((p, q), (r, t)) in enumerate(zip(pts, pts[1:])):
                quad((p, q + 0.07, z + 0.6), (r, t + 0.07, z + 0.6), (r, t + 0.07, z + 2.45), (p, q + 0.07, z + 2.45), pick(gl, rnd))
                for e in ((1.9, 1.97), (1.22, 1.29)):
                    quad((p, q + 0.04, z + e[0]), (r, t + 0.04, z + e[0]), (r, t + 0.04, z + e[1]), (p, q + 0.04, z + e[1]), white)
            box(a + s, c - s, out - 0.06, out, z + 0.5, z + 0.62, white)
            box(a + s, c - s, out - 0.05, out, z + 2.42, z + 2.58, white)
            for x in (a + s - 0.06, (a + c) / 2 - 0.06, c - s - 0.06):
                box(x, x + 0.12, out - 0.03, out + 0.07, z + 0.6, z + 2.45, white)
            for x in (a + 0.02, c - 0.14):
                box(x, x + 0.12, -0.06, 0.0, z, z + fh, white)
            # Verandah beside the bay: one post, fretwork, a rail on the upper floor.
            y = -1.1
            box(ox + 3.8, ox + W, y, 0.0, z - 0.08, z + 0.05, deck)
            claustra(ox + 3.8, ox + W, z + fh - 0.5, z + fh - 0.14, y, white, size=0.2, kind='diamond', thick=0.034)
            for x in (ox + 3.84, ox + 6.0):
                box(x, x + 0.1, y + 0.01, y + 0.11, z + 0.05, z + fh - 0.1, white)
                for g in (-1, 1):
                    k = x + 0.05
                    prism([(k + g * 0.05, z + fh - 0.5), (k + g * 0.05, z + fh - 0.95), (k + g * 0.46, z + fh - 0.5)], y + 0.045, y + 0.07, white)
            if f:
                rail(ox + 3.86, ox + W, z + 0.05, y + 0.03, white, h=0.9, step=0.16, thick=0.035)
        quad((ox + 3.75, -1.22, oz + H - 0.16), (ox + W, -1.22, oz + H - 0.16), (ox + W, -0.4, oz + H + 0.02), (ox + 3.75, -0.4, oz + H + 0.02), tin)
        for k in range(10):
            q = ox + 0.4 + k * 0.34
            box(q, q + 0.08, -0.96, -0.72, oz + H - 0.34, oz + H - 0.14, white)
        box(ox + 0.3, ox + 3.7, -1.02, 0.0, oz + H - 0.14, oz + H - 0.03, white)
    periodic(b)


def weatherboard():
    """Bungalow, state house and the infill of today, 1920-2020: plain bevel boards, wide casements with a row of
    fanlights, a boxed bay under a small hood, aluminium on the upper floor."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, white = m_siding('wall', (238, 236, 228), board=0.15, tint=1.0, rough=0.7, shadow=0.26), paint()
    base = m_plain('base', (150, 142, 132), rough=0.9, noise=0.14)
    tin, gl = m_corrugated('tin', (148, 84, 70), period=0.1, tint=0.0, rough=0.6, metal=0.1, axis='u'), glass(262)

    def b(ox, oz):
        rnd = random.Random(262)
        for f in range(2):
            z = oz + f * fh
            holes = [(ox + 0.7, ox + 3.1, z + 0.85, z + 2.25), (ox + 4.7, ox + 6.0, z + 0.85, z + 2.25), (ox + 6.7, ox + 7.4, z + 1.15, z + 2.25)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                y = -0.32 if i == 0 and f == 0 else 0.0
                if y:
                    box(h[0] - 0.12, h[1] + 0.12, y, 0.0, h[2] - 0.22, h[2], white)
                    box(h[0] - 0.12, h[1] + 0.12, y, 0.0, h[3], h[3] + 0.12, white)
                    for a in (h[0] - 0.12, h[1]):
                        box(a, a + 0.12, y, 0.0, h[2], h[3], white)
                    quad((h[0] - 0.2, y - 0.24, h[3] + 0.1), (h[1] + 0.2, y - 0.24, h[3] + 0.1), (h[1] + 0.2, 0.0, h[3] + 0.36), (h[0] - 0.2, 0.0, h[3] + 0.36), tin)
                else:
                    reveal(*h, 0.09, white)
                window(*h, pick(gl, rnd), white, depth=0.08, y=y, mullions=((4, 2, 1)[i], 1), transom=0.74, fw=0.055)
                if not y:
                    surround(*h, white, w=0.1, out=0.035, head=0.04)
        box(ox, ox + W, -0.05, 0.0, oz, oz + 0.34, base)
        box(ox, ox + W, -0.13, 0.0, oz + H - 0.15, oz + H - 0.03, white)
        for x in (ox + 0.02, ox + 4.02):
            box(x, x + 0.1, -0.035, 0.0, oz + 0.34, oz + H - 0.15, white)
    periodic(b)


def apartment():
    """Viaduct Harbour, Te Aro, Hobson Street, since 1995: painted precast panels with deep joints, aluminium doors,
    balconies with a glass front, a spandrel of ribbed metal."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    panel, slab = photo.plaster('panel', (228, 226, 220), dirt=0.14), m_plain('slab', (214, 213, 208), rough=0.85, noise=0.08, tint=0.4)
    alu, joint = m_plain('alu', (96, 100, 102), rough=0.4, metal=0.3, noise=0.0), m_plain('joint', (110, 110, 108), rough=0.9, noise=0.0)
    ribs = m_corrugated('ribs', (120, 126, 128), period=0.12, tint=0.0, rough=0.5, metal=0.25, axis='u')
    pale, roll, gl = m_plain('pale', (156, 178, 178), rough=0.15, noise=0.0), m_plain('roll', (232, 228, 218), rough=0.85, noise=0.04), glass(263)

    def b(ox, oz):
        rnd = random.Random(263)
        for f in range(2):
            z = oz + f * fh
            log = (ox + 4.4, ox + 7.5, z + 0.14, z + 2.5)
            wins = [(ox + 0.5, ox + 2.1, z + 0.8, z + 2.4), (ox + 2.6, ox + 3.5, z + 0.8, z + 2.4)]
            wall_with_holes(ox, ox + W, z, z + fh, [log, *wins], panel)
            reveal(*log, 0.95, panel)
            sliding(log, gl, alu, rnd, leaves=4, depth=0.05, y=0.88)
            blind(log[0], log[0] + 0.78, log[2], log[3], (1.0, 0.0)[f], roll, y=0.86)
            box(log[0] - 0.12, log[1] + 0.12, -0.52, 0.95, z - 0.1, z + 0.14, slab)
            quad((log[0] - 0.08, -0.47, z + 0.14), (log[1] + 0.08, -0.47, z + 0.14), (log[1] + 0.08, -0.47, z + 1.06), (log[0] - 0.08, -0.47, z + 1.06), pale)
            rail(log[0] - 0.1, log[1] + 0.1, z + 0.12, -0.5, alu, h=1.0, step=1.05, thick=0.045)
            for i, h in enumerate(wins):
                reveal(*h, 0.12, panel)
                window(*h, pick(gl, rnd), alu, depth=0.12, mullions=(2 - i, 1), transom=0.3, fw=0.045)
                blind(*h, (0.5, 0.0, 0.0, 0.7)[2 * f + i], roll, y=0.07)
                box(h[0], h[1], -0.03, 0.0, z + 0.12, h[2] - 0.02, ribs)
            box(ox, ox + W, -0.006, 0.0, z + 0.01, z + 0.05, joint)
        box(ox + 3.94, ox + 3.99, -0.006, 0.0, oz + 0.06, oz + H, joint)
        box(ox + 7.9, ox + 7.95, -0.006, 0.0, oz + 0.06, oz + H, joint)
    periodic(b)


def commercial():
    """Karangahape Road, Cuba Street, Princes Street, Ponsonby Road, 1880-1925: cement render with pilasters, sashes in
    pairs under round and flat heads, a heavy cornice."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    wall, trim = photo.plaster('wall', (236, 228, 208), dirt=0.17), paint('trim', (240, 235, 222), tint=0.3)
    white, gl = paint('white', (236, 234, 226)), glass(264)

    def b(ox, oz):
        rnd = random.Random(264)
        for h in range(2):
            x = ox + h * W / 2
            for f in range(2):
                z = oz + f * fh
                holes = [(x + 0.7, x + 1.65, z + 0.75, z + 2.7), (x + 2.35, x + 3.3, z + 0.75, z + 2.7)]
                wall_with_holes(x, x + W / 2, z, z + fh, holes, wall)
                for q in holes:
                    reveal(*q, 0.18, wall)
                    sash(*q, pick(gl, rnd), white, depth=0.18, panes=(1, 1))
                    if f:
                        arch(q[0], q[1], q[3] - 0.475, wall, 0.17)
                        ring(q[0], q[1], q[3] - 0.475, trim, w=0.15, out=0.06)
                    else:
                        surround(*q, trim, w=0.12, out=0.05, head=0.1)
                    box(q[0] - 0.12, q[1] + 0.12, -0.12, 0.0, q[2] - 0.12, q[2], trim)
                    box(q[0], q[1], -0.03, 0.0, z + 0.22, z + 0.55, trim)
            box(x + 0.03, x + 0.37, -0.13, 0.0, oz + 0.12, oz + H - 0.4, trim)
            box(x, x + 0.41, -0.18, 0.0, oz + H - 0.62, oz + H - 0.42, trim)
        for lo, hi, out in ((0.4, 0.28, 0.16), (0.28, 0.16, 0.28), (0.16, 0.06, 0.4)):
            box(ox, ox + W, -out, 0.0, oz + H - lo, oz + H - hi, trim)
        box(ox, ox + W, -0.19, 0.0, oz + fh - 0.1, oz + fh + 0.1, trim)
    periodic(b)


def lodge():
    """Queenstown, Arrowtown, Wānaka: walls of stacked grey-brown schist, upper floors of stained cedar, timber
    balconies on posts, wide dark windows to the lake."""
    W, H, fh = Cell.W, Cell.H, Cell.H / 2
    schist = m_stone('wall', (178, 166, 146), tint=0.35, block=(0.62, 0.15), rough=0.95, var=0.42, joint=0.014)
    cedar = m_siding('cedar', (196, 160, 124), board=0.14, tint=1.0, rough=0.8, shadow=0.36)
    timber, dark = m_plain('timber', (112, 82, 58), rough=0.8, noise=0.16), m_plain('dark', (58, 58, 58), rough=0.5, noise=0.03)
    roll, gl = m_plain('roll', (222, 212, 194), rough=0.85, noise=0.05), glass(265)

    def b(ox, oz):
        rnd = random.Random(265)
        for f, wall in ((0, schist), (1, cedar)):
            z = oz + f * fh
            holes = [(ox + 0.55, ox + 3.35, z + 0.14, z + 2.4), (ox + 4.6, ox + 5.9, z + 0.75, z + 2.3), (ox + 6.5, ox + 7.4, z + 0.75, z + 2.3)]
            wall_with_holes(ox, ox + W, z, z + fh, holes, wall)
            for i, h in enumerate(holes):
                reveal(*h, 0.22 if f == 0 else 0.1, wall)
                window(*h, pick(gl, rnd), dark, depth=0.22 if f == 0 else 0.1, mullions=((3, 2, 1)[i], 1), fw=0.06)
                if f == 0 and i:
                    box(h[0] - 0.16, h[1] + 0.16, -0.05, 0.0, h[3], h[3] + 0.22, timber)
            blind(*holes[1], (0.0, 0.4)[f], roll, y=0.07)
            # Deck on joists with a timber rail, a post at each end.
            a, c, y = ox + 0.25, ox + 3.7, -1.15
            box(a, c, y, 0.0, z - 0.1, z + 0.08, timber)
            rail(a, c, z + 0.08, y + 0.02, timber, h=0.95, step=0.17, thick=0.045)
            for x in (a, c - 0.14):
                box(x, x + 0.14, y - 0.03, y + 0.11, z + 0.08, z + fh - 0.1, timber)
        box(ox, ox + W, -0.07, 0.0, oz + fh - 0.12, oz + fh + 0.05, timber)
        box(ox + 4.02, ox + 4.34, -0.14, 0.0, oz, oz + H, schist)
        for k in range(8):   # rafter ends
            q = ox + 0.4 + k * W / 8
            box(q, q + 0.09, -0.3, 0.0, oz + H - 0.3, oz + H - 0.12, timber)
        box(ox, ox + W, -0.34, 0.0, oz + H - 0.12, oz + H - 0.03, timber)
    periodic(b)


def oamaru():
    """Oamaru, Dunedin, Christchurch, the Ferry Building, 1870-1930: cream limestone on a dark basalt base, arches
    below, windows between half columns above, a dentilled cornice."""
    W, H = Cell.W, Cell.H
    wall = m_stone('wall', (232, 222, 196), tint=0.5, block=(1.0, 0.45), rough=0.9, var=0.09, joint=0.008)
    light, basalt = m_plain('light', (238, 230, 208), rough=0.9, noise=0.1, tint=0.5), m_stone('basalt', (112, 110, 108), tint=0.0, block=(0.8, 0.4), rough=0.9, var=0.2, joint=0.012)
    white, gl = m_plain('white', (222, 218, 206), rough=0.6, noise=0.04), glass(266)

    def b(ox, oz):
        rnd = random.Random(266)
        for h in range(2):
            x = ox + h * W / 2
            low, up = (x + 1.1, x + 2.9, oz + 0.9, oz + 3.8), (x + 1.25, x + 2.75, oz + 4.95, oz + 7.15)
            wall_with_holes(x, x + W / 2, oz, oz + H, [low, up], wall)
            reveal(*low, 0.45, light)
            arch(low[0], low[1], low[3] - 0.9, wall, 0.42)
            # Voussoirs in two stones.
            ring(low[0], low[1], low[3] - 0.9, basalt, w=0.24, out=0.06)
            window(*low, pick(gl, rnd), white, depth=0.45, mullions=(2, 3), fw=0.06)
            reveal(*up, 0.35, light)
            sash(*up, pick(gl, rnd), white, depth=0.35, panes=(3, 2))
            surround(*up, light, w=0.2, out=0.09)
            m = (up[0] + up[1]) / 2
            prism([(m - 1.05, up[3] + 0.26), (m + 1.05, up[3] + 0.26), (m, up[3] + 0.58)], -0.18, 0.0, light)
            for a in (x + 0.06, x + 0.58, x + 3.1, x + 3.6):
                box(a, a + 0.3, -0.22, 0.0, oz + 4.6, oz + 7.4, light)
                box(a - 0.04, a + 0.34, -0.28, 0.0, oz + 7.34, oz + 7.6, light)
                box(a - 0.03, a + 0.33, -0.26, 0.0, oz + 4.56, oz + 4.8, light)
            box(x, low[0] - 0.02, -0.07, 0.0, oz, oz + 0.9, basalt)
            box(low[1] + 0.02, x + W / 2, -0.07, 0.0, oz, oz + 0.9, basalt)
            box(low[0] - 0.02, low[1] + 0.02, -0.065, 0.0, oz, oz + 0.86, basalt)
        box(ox, ox + W, -0.3, 0.0, oz + 4.2, oz + 4.5, light)
        box(ox, ox + W, -0.3, 0.0, oz + 7.64, oz + 7.92, light)
        for k in range(24):
            q = ox + 0.06 + k * W / 24
            box(q, q + 0.18, -0.46, 0.0, oz + 7.94, oz + 8.1, light)
        box(ox, ox + W, -0.62, 0.0, oz + 8.1, oz + 8.32, light)
        box(ox, ox + W, -0.12, 0.0, oz + 8.34, oz + 8.84, light)
    periodic(b)


def shops():
    """The street floor: timber shop fronts under a verandah on iron posts, a painted fascia, one bay of a cafe open to
    the street."""
    W, H = Cell.W, Cell.H
    wall = photo.plaster('wall', (226, 220, 204), dirt=0.18, tint=0.0)
    colours = [m_plain(f'paint{i}', c, rough=0.5, noise=0.06) for i, c in enumerate([(38, 62, 72), (122, 40, 36), (236, 232, 220), (52, 54, 54), (232, 180, 70)])]
    metal, under = m_plain('metal', (222, 220, 210), rough=0.5, noise=0.04), m_plain('under', (230, 228, 220), rough=0.8, noise=0.05)
    dark = m_plain('dark', (50, 48, 46), rough=0.6, noise=0.05)
    lit = lit_glass(267, [(0.3, 0.25, 0.16), (0.26, 0.25, 0.2), (0.31, 0.23, 0.12)])

    def b(ox, oz):
        bays, top = [(ox + 0.3, ox + 2.4, 0.6), (ox + 2.65, ox + 3.6, 0.03), (ox + 4.35, ox + 6.35, 0.6), (ox + 6.6, ox + 7.6, 0.03)], oz + 2.75
        wall_with_holes(ox, ox + W, oz, oz + H, [(a, c, oz + q, top) for a, c, q in bays], wall)
        for i, (a, c, q) in enumerate(bays):
            m, door = colours[(0, 0, 1, 1)[i]], q < 0.1
            reveal(a, c, oz + q, top, 0.6 if door else 0.16, m)
            window(a, c, oz + q, top, lit[i % 3], m, depth=0.6 if door else 0.16, mullions=(1 if door else 3, 1), transom=0.78, fw=0.07)
            if not door:
                box(a - 0.1, c + 0.1, -0.05, 0.0, oz + 0.02, oz + q - 0.02, m)
                box(a + 0.15, c - 0.15, -0.07, -0.05, oz + 0.14, oz + q - 0.14, m)
            for x in (a - 0.16, c + 0.02):
                box(x, x + 0.13, -0.07, 0.0, oz, top + 0.12, m)
        box(ox, ox + W, -2.3, 0.0, oz + 3.0, oz + 3.07, under)
        box(ox, ox + W, -2.36, -2.3, oz + 2.9, oz + 3.38, colours[2])
        for a, c, m, t in ((0.3, 3.6, 0, 2), (4.3, 7.7, 1, 4)):
            box(ox + a, ox + c, -2.39, -2.36, oz + 2.95, oz + 3.33, colours[m])
            letters(ox + a + 0.35, ox + c - 0.35, oz + 3.04, oz + 3.25, -2.4, colours[t], step=0.21, gap=5)
        for x in (ox + 0.05, ox + 3.95):
            box(x, x + 0.11, -2.27, -2.16, oz, oz + 3.0, metal)
            box(x - 0.05, x + 0.16, -2.32, -2.11, oz, oz + 0.24, dark)
        box(ox + 1.2, ox + 3.0, -0.08, 0.0, oz + 3.5, oz + 3.95, colours[3])
        letters(ox + 1.3, ox + 2.9, oz + 3.6, oz + 3.85, -0.08, colours[2], step=0.2, gap=4)
        box(ox, ox + W, -0.13, 0.0, oz + H - 0.26, oz + H - 0.1, wall)
    periodic(b)


def roof():
    """Corrugated iron: close ribs down the slope, a lap across every sheet, weather in long streaks."""
    m = Mat('iron', tint=1.0, rough=0.62)
    nt = m.nt
    u, v = stripes(nt, 0.2, 'u'), stripes(nt, 2.4, 'v')
    wave = _math(nt, 'MULTIPLY_ADD', _math(nt, 'SINE', _math(nt, 'MULTIPLY', u, 6.2832)), 0.5, 0.5)
    lap = _math(nt, 'POWER', v, 0.06)
    age, streak = pnoise(nt, scale=0.5, detail=4, rough=0.6, seed=95), pnoise(nt, scale=2.2, detail=4, rough=0.6, seed=96, stretch=(1.0, 0.2))
    f = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY_ADD', wave, 0.26, 0.74), _math(nt, 'MULTIPLY_ADD', lap, 0.34, 0.66))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', age, 0.22, 0.89))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', streak, 0.2, 0.9))
    m.color = _mul_color(nt, srgb((230, 229, 226)), f)
    m.height, m.bump_strength, m.bump_distance = wave, 0.7, 0.03
    sheet(m.finish())


# name, builder, kind, W, H, floors: the order is the slot order of src/maps/world/city-regions.js
CELLS = [
    ('new_zealand_villa', villa, 'facade', 8.0, 6.2, 2),
    ('new_zealand_weatherboard', weatherboard, 'facade', 8.0, 5.6, 2),
    ('new_zealand_apartment', apartment, 'facade', 8.0, 5.8, 2),
    ('new_zealand_commercial', commercial, 'facade', 8.0, 7.0, 2),
    ('new_zealand_lodge', lodge, 'facade', 8.0, 5.8, 2),
    ('new_zealand_oamaru', oamaru, 'facade', 8.0, 9.0, 2),
    ('new_zealand_shops', shops, 'ground', 8.0, 4.4, 1),
    ('new_zealand_iron', roof, 'roof', 4.8, 4.8, 0),
]
