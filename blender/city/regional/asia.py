"""Parts shared by the sets of Japan, Hong Kong and Singapore.

The rules of italy.py hold in every cell: no two boxes share a front face, no window lies across x = 0 or W / 2, and
what a building may colour is nearly white with a full tint mask. Walls are cut at any storey, so every storey is whole.
"""
import random

from facade_kit import box, m_plain, m_brick
from america import cooler
from central import drop
from italy import window, pick


def mosaic(name, colour, size=0.1, tint=1.0, var=0.07):
    """Small glazed tiles, the skin of most blocks from Tokyo to Singapore."""
    return m_brick(name, colour, mortar=(0.66, 0.65, 0.62), tint=tint, rough=0.45, brick=(size * 2, size), var=var)


def aircon():
    return m_plain('case', (208, 206, 198), rough=0.55, noise=0.06), m_plain('grille', (104, 106, 106), rough=0.6, noise=0.0)


def on_shelf(x, z, unit, shelf, w=0.72):
    """An outdoor unit on two brackets below a window."""
    case, grille = unit
    cooler(x, z, case, grille, w=w)
    box(x - 0.06, x + w + 0.06, -0.34, 0.0, z - 0.04, z + 0.02, shelf)


def sliding(hole, panes, frame, rnd, depth=0.12, leaves=2, transom=None, y=0.0, fw=0.045):
    """Aluminium sashes sliding past each other: every leaf its own pane."""
    x0, x1, z0, z1 = hole
    for k in range(leaves):
        a, b = x0 + k * (x1 - x0) / leaves, x0 + (k + 1) * (x1 - x0) / leaves
        window(a, b, z0, z1, pick(panes, rnd), frame, depth=depth + 0.03 * (k % 2), transom=transom, y=y, fw=fw)


def blinds_in(holes, shares, mats, y=0.03):
    for i, h in enumerate(holes):
        drop(h, shares[i % len(shares)], mats[i % len(mats)], y=y)


def pipes(xs, z0, z1, mat, r=0.05):
    """Drains outside the wall."""
    for x in xs:
        box(x - r, x + r, -0.04 - 2 * r, -0.04, z0, z1, mat)


def board(x0, x1, z0, z1, out, face, mark, strokes=4, upright=False):
    """A sign box with bars and dashes which read as writing and are none. No two marks of a sign are alike, and none
    is a cross."""
    box(x0, x1, -out, 0.0, z0, z1, face)
    rnd = random.Random(strokes * 7 + int(upright))
    along, across = (z1 - z0, x1 - x0) if upright else (x1 - x0, z1 - z0)
    step = along / strokes
    size = min(step * 0.72, across * 0.66)
    for k in range(strokes):
        cx, cz = ((x0 + x1) / 2, z0 + (k + 0.5) * step) if upright else (x0 + (k + 0.5) * step, (z0 + z1) / 2)
        h, t = size / 2, size * 0.075
        # Three or four level bars, then one or two posts at the side.
        for i, v in enumerate((-0.9, -0.3, 0.3, 0.9)):
            if i in (0, 3) or rnd.random() < 0.6:
                a, b = (-h, h) if i in (0, 3) else (-h * rnd.uniform(0.4, 1.0), h * rnd.uniform(0.4, 1.0))
                box(cx + a, cx + b, -out - 0.02, -out, cz + v * h - t, cz + v * h + t, mark)
        for side in ((-1, 1), (-1,), (1,))[rnd.randrange(3)]:
            box(cx + side * h * 0.82 - t, cx + side * h * 0.82 + t, -out - 0.026, -out, cz - h * 0.9, cz + h * 0.9, mark)
