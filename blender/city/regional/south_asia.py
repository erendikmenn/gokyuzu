"""Parts shared by the South Asian building sets (north_india, south_india, indus, bengal, himalaya, sri_lanka).

No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).
"""
import math

from facade_kit import box, quad, prism, m_plain
from africa import grille
from italy import pick, window


def sunshade(x0, x1, z, out, mat, drop=0.12, thick=0.07):
    """Chajja: the sloping slab over a window which keeps off the noon sun and the monsoon."""
    quad((x0, -out, z - drop), (x1, -out, z - drop), (x1, -0.002, z), (x0, -0.002, z), mat)
    quad((x0, -out, z - drop - thick), (x1, -out, z - drop - thick), (x1, -out, z - drop), (x0, -out, z - drop), mat)
    quad((x0, -0.002, z - thick), (x1, -0.002, z - thick), (x1, -out, z - drop - thick), (x0, -out, z - drop - thick), mat)
    for x in (x0, x1):
        quad((x, -out, z - drop - thick), (x, -0.002, z - thick), (x, -0.002, z), (x, -out, z - drop), mat)


def cusped(x0, x1, spring, top, wall, depth, y=0.0, foils=4, steps=20):
    """Fill the corners over the springing so that the opening ends in the lobed arch of the Mughals."""
    cx, r, rise = (x0 + x1) / 2, (x1 - x0) / 2, top - spring
    for s in (-1, 1):
        pts = [(cx + s * r, spring), (cx + s * r, top + 0.002), (cx, top + 0.002)]
        for t in range(1, steps):
            a = t / steps
            u, v = math.sin(a * math.pi / 2) ** 1.2, (1 - a) ** 0.6
            lobe = 1 - 0.13 * (1 - abs(math.sin(a * math.pi * foils))) * min(1, 4 * a, 6 * (1 - a))
            pts.append((cx + s * r * u * lobe, spring + rise * v * lobe))
        prism(pts, y, y + depth, wall)


def brackets(x0, x1, z, out, mat, n=2, w=0.14, drop=0.42):
    """Stepped stone or timber consoles under a balcony."""
    for k in range(n):
        x = x0 + 0.08 + k * (x1 - x0 - 0.16 - w) / max(1, n - 1)
        for j in range(3):
            box(x + 0.008 * j, x + w - 0.008 * j, -out * (3 - j) / 3, 0.0, z - drop * (j + 1) / 3, z - drop * j / 3, mat)


def jharokha(x0, x1, z0, z1, out, stone, frame, panes, rnd, lights=3, solid=None, roof=None):
    """An enclosed balcony on consoles: a carved apron, cusped lights between posts, an eave with a small vault on it."""
    base, head = z0 + 0.72, z1 - 0.3
    brackets(x0, x1, z0, out, stone, n=lights, drop=0.5)
    box(x0 - 0.06, x1 + 0.06, -out - 0.06, 0.0, z0, z0 + 0.1, stone)
    box(x0, x1, -out, 0.0, z0 + 0.1, base, solid or stone)
    w = (x1 - x0) / lights
    for k in range(lights):   # panels of the apron
        a = x0 + k * w
        box(a + 0.1, a + w - 0.1, -out - 0.025, -out, z0 + 0.2, base - 0.12, stone)
    box(x0 - 0.04, x1 + 0.04, -out - 0.04, 0.0, base, base + 0.07, stone)
    for k in range(lights + 1):
        x = x0 + k * w - (0.0 if k == 0 else 0.1 if k == lights else 0.05)
        box(x, x + 0.1, -out, -out + 0.1, base + 0.07, head, stone)
    for k in range(lights):
        a, c = x0 + k * w + (0.1 if k == 0 else 0.05), x0 + (k + 1) * w - (0.1 if k == lights - 1 else 0.05)
        cusped(a, c, head - 0.42, head, stone, 0.08, y=-out + 0.008)
        window(a, c, base + 0.07, head, pick(panes, rnd), frame, depth=0.14, y=-out, mullions=(2, 2), fw=0.035)
    box(x0, x1, -out + 0.004, 0.0, head, z1, stone)
    sunshade(x0 - 0.22, x1 + 0.22, z1 + 0.1, out + 0.34, stone, drop=0.16, thick=0.05)
    if roof:
        n, c, half = 10, (x0 + x1) / 2, (x1 - x0) / 2
        prism([(c + half * math.cos(math.pi * k / n), z1 + 0.09 + 0.42 * math.sin(math.pi * k / n)) for k in range(n + 1)], -out + 0.05, 0.0, roof)


def cage(x0, x1, z0, z1, out, metal, step=0.16, bars=4):
    """The box of bars that a flat's owner hangs before a window, with the shelf that comes free."""
    grille(x0, x1, z0, z1, -out, metal, step=step, bars=bars)
    for x in (x0, x1 - 0.024):
        for k in range(3):
            y = -out + 0.03 + k * (out - 0.04) / 3
            box(x, x + 0.024, y, y + 0.02, z0, z1, metal)
    for z in (z0, z1 - 0.03):
        box(x0 + 0.003, x1 - 0.003, -out + 0.021, 0.0, z, z + 0.026, metal)


def desert_cooler(x, z, parts, w=0.8):
    """The evaporative cooler of the dry plains, a tin box with pads of straw hung before a window."""
    case, pads = parts
    box(x, x + w, -0.62, 0.0, z, z + 0.84, case)
    for k in range(5):
        box(x + 0.08, x + w - 0.08, -0.635, -0.62, z + 0.12 + k * 0.13, z + 0.2 + k * 0.13, pads)


def lotus(cx, cz, r, y, mat, core, n=8):
    """A carved boss with petals."""
    for k in range(n):
        a = k * math.tau / n
        at = lambda q, b: (cx + q * math.cos(a + b), cz + q * math.sin(a + b))
        prism([at(0.35 * r, 0), at(0.75 * r, -0.3), at(r, 0), at(0.75 * r, 0.3)], y - 0.02 - 0.003 * (k % 2), y, mat)
    prism([(cx + 0.33 * r * math.cos(k * math.pi / 4), cz + 0.33 * r * math.sin(k * math.pi / 4)) for k in range(8)], y - 0.035, y, core)


def lattice(x0, x1, z0, z1, y, wood, step=0.09, thick=0.022):
    """A screen of slats crossing at right angles, set on edge: the window that is not meant to be looked into."""
    w, h = x1 - x0, z1 - z0
    n = round((w + h) / (step * 1.414))
    for k in range(1, n):
        t = k * (w + h) / n
        for s in (0, 1):
            a, b = (min(t, w), max(0.0, t - w)), (max(0.0, t - h), min(t, h))
            (ax, az), (bx, bz) = [((x0 + q[0]) if s == 0 else (x1 - q[0]), z0 + q[1]) for q in (a, b)]
            e = thick * 0.7
            prism([(ax - e, az - e * 0), (ax + e, az), (bx + e, bz), (bx - e, bz)], y + 0.004 * s, y + 0.03, wood)


def paints(values, prefix='sign', rough=0.5):
    return [m_plain(f'{prefix}{i}', c, rough=rough, noise=0.06) for i, c in enumerate(values)]


__all__ = [n for n in dir() if not n.startswith('_')]
