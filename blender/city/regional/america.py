"""Parts shared by the North American building sets (us_northeast, us_florida, us_southwest, us_central, canada).

No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).
"""
import math

from facade_kit import (Cell, Mat, _math, _mul_color, stripes, srgb, pnoise, box, quad, prism, m_plain, m_brick, m_corrugated, m_glass)
from italy import pick
from uk import sash


def black_iron():
    return m_plain('iron', (30, 31, 34), rough=0.5, metal=0.4, noise=0.0)


def paint_mat(name, value, **kw):
    return m_plain(name, value, **{'rough': 0.6, 'noise': 0.04, **kw})


def fire_escape(x0, x1, z, fh, iron, right=True, out=1.05, floors=2):
    """A slatted platform under the windows of every floor, a rail around it, a steep stair to the next one."""
    for f in range(floors):
        p = z + f * fh
        for k in range(6):
            y = -0.12 - k * (out - 0.14) / 5
            box(x0, x1, y - 0.05, y, p - 0.05, p, iron)
        for x in (x0 + 0.03, x1 - 0.09):
            box(x, x + 0.06, -out + 0.02, -0.01, p - 0.12, p - 0.05, iron)
        n = max(3, round((x1 - x0) / 0.2))
        for k in range(n + 1):
            x = x0 + 0.02 + k * (x1 - x0 - 0.04) / n
            box(x - 0.012, x + 0.012, -out, -out + 0.025, p, p + 0.92, iron)
        for h in (0.46, 0.93):
            box(x0, x1, -out - 0.012, -out + 0.037, p + h - 0.02, p + h + 0.02, iron)
        # The flights lean the same way on every floor, one behind the other.
        a, b = (x0 + 0.35, x1 - 0.55) if right else (x1 - 0.35, x0 + 0.55)
        for y in (-0.42, -0.86):
            prism([(a, p), (a + 0.09, p), (b + 0.09, p + fh - 0.05), (b, p + fh - 0.05)], y - 0.03, y, iron)
        steps = 11
        for k in range(1, steps):
            t = k / steps
            x, h = a + (b - a) * t, p + (fh - 0.05) * t
            box(x - 0.06, x + 0.15, -0.85, -0.43, h - 0.025, h, iron)
        box(min(a, b) - 0.1, max(a, b) + 0.1, -0.008, -0.002, p - 0.02, p - 0.01, iron)


def cooler(x0, z0, mat, grille, w=0.62):
    """An air conditioner in the lower half of a sash."""
    box(x0, x0 + w, -0.3, 0.08, z0 + 0.03, z0 + 0.43, mat)
    for k in range(4):
        box(x0 + 0.05, x0 + w - 0.05, -0.31, -0.299, z0 + 0.09 + k * 0.08, z0 + 0.12 + k * 0.08, grille)


def frame_of(x0, x1, z0, z1, mat, w=0.11, out=0.035):
    """Flat boards around a window in a boarded wall."""
    box(x0 - w, x0, -out, 0.0, z0 - 0.04, z1, mat)
    box(x1, x1 + w, -out, 0.0, z0 - 0.04, z1, mat)
    box(x0 - w - 0.05, x1 + w + 0.05, -out - 0.03, 0.0, z1, z1 + w + 0.05, mat)
    box(x0 - w - 0.05, x1 + w + 0.05, -out - 0.05, 0.0, z0 - 0.13, z0 - 0.04, mat)


def leaves(x0, x1, z0, z1, mat, w=0.42, gap=0.13):
    """Fixed shutters beside a window."""
    for a in (x0 - gap - w, x1 + gap):
        box(a, a + w, -0.05, 0.0, z0 - 0.02, z1 + 0.02, mat)
        for lo, hi in ((z0 + 0.06, (z0 + z1) / 2 - 0.05), ((z0 + z1) / 2 + 0.05, z1 - 0.06)):
            box(a + 0.07, a + w - 0.07, -0.062, -0.05, lo, hi, mat)


def rail(x0, x1, z, y, mat, h=1.0, step=0.13, thick=0.03):
    """Plain uprights between two bars."""
    n = max(2, round((x1 - x0) / step))
    for k in range(n + 1):
        x = x0 + thick / 2 + k * (x1 - x0 - thick) / n
        box(x - thick / 2, x + thick / 2, y, y + thick, z + 0.07, z + h - 0.04, mat)
    box(x0, x1, y - 0.012, y + thick + 0.012, z + h - 0.05, z + h, mat)
    box(x0, x1, y - 0.01, y + thick + 0.01, z + 0.05, z + 0.09, mat)


def bay(b0, b1, z, fh, out, sill, head, wall, trim, frame, glasses, rnd, slant=0.6, band_=0.16):
    """One storey of a canted bay: a wide front light between narrow slanted ones."""
    l, r, y = b0 + slant, b1 - slant, -out
    for lo, hi, m in ((0.0, sill - band_, wall), (sill - band_, sill, trim), (head, head + band_ * 1.6, trim), (head + band_ * 1.6, fh, wall)):
        quad((l, y, z + lo), (r, y, z + lo), (r, y, z + hi), (l, y, z + hi), m)
        quad((b0, 0, z + lo), (l, y, z + lo), (l, y, z + hi), (b0, 0, z + hi), m)
        quad((r, y, z + lo), (b1, 0, z + lo), (b1, 0, z + hi), (r, y, z + hi), m)
    sash(l + 0.12, r - 0.12, z + sill, z + head, pick(glasses, rnd), frame, depth=y + 0.09, panes=(1, 1))
    for x in (l - 0.02, r - 0.12):
        box(x, x + 0.14, y - 0.03, y + 0.12, z + sill, z + head, trim)
    for s, (p, q) in enumerate(((b0, l), (b1, r))):
        pane = pick(glasses, rnd)
        for lo, hi, m in ((0.0, 0.2, trim), (0.2, 0.32, frame), (0.32, 0.72, pane), (0.72, 0.84, frame), (0.84, 1.0, trim)):
            e, g = (lo, hi) if s == 0 else (hi, lo)
            (ax, ay), (bx, by) = ((p + (q - p) * t, y * t) for t in (e, g))
            quad((ax, ay, z + sill), (bx, by, z + sill), (bx, by, z + head), (ax, ay, z + head), m)
        mid = z + (sill + head) / 2
        (ax, ay), (bx, by) = ((p + (q - p) * t, y * t - 0.012) for t in ((0.3, 0.74) if s == 0 else (0.74, 0.3)))
        quad((ax, ay, mid - 0.04), (bx, by, mid - 0.04), (bx, by, mid + 0.04), (ax, ay, mid + 0.04), frame)
    box(l - 0.05, r + 0.05, y - 0.08, y, z + head + band_ * 1.6, z + head + band_ * 1.6 + 0.1, trim)


def letters(x0, x1, z0, z1, y, mat, step=0.3, gap=5):
    """A row of strokes which reads as a shop sign."""
    n = int((x1 - x0) / step)
    for j in range(n):
        if j % gap != gap - 1:
            x = (x0 + x1) / 2 - n * step / 2 + j * step
            box(x, x + step * 0.62, y - 0.03, y, z0, z1, mat)


def awning(x0, x1, z1, z0, out, mat, drop=0.22):
    quad((x0, -0.02, z1), (x1, -0.02, z1), (x1, -out, z0), (x0, -out, z0), mat)
    quad((x0, -out, z0), (x1, -out, z0), (x1, -out, z0 - drop), (x0, -out, z0 - drop), mat)


def lit_glass(seed, colours):
    return [m_glass(f'shop{i}', seed * 10 + i, style='plain', tint_color=c, win=1.0, rough=0.05) for i, c in enumerate(colours)]


def shutter_steel(value=(150, 152, 150)):
    return m_corrugated('steel', value, period=0.09, tint=0.0, rough=0.5, metal=0.3, axis='v')


def sheet(m):
    """A roof surface over the cell and its neighbours."""
    W, H = Cell.W, Cell.H
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), m)


def shingle_roof():
    """Three-tab asphalt shingles, lifted to a middle grey: charcoal, weathered brown and slate green are tints."""
    m = m_brick('shingle', (190, 189, 186), mortar=(0.16, 0.16, 0.16), tint=1.0, rough=0.95, brick=(0.33, 0.145), var=0.34)
    sheet(m)


def barrel_roof():
    """Rows of rounded tiles, pale, so that white cement, coral and burnt clay all come from the tint."""
    m = Mat('barrel', tint=1.0, rough=0.85)
    nt = m.nt
    u = stripes(nt, 0.27, 'u')
    v = stripes(nt, 0.4, 'v')
    wave = _math(nt, 'MULTIPLY_ADD', _math(nt, 'SINE', _math(nt, 'MULTIPLY', u, math.pi * 2)), 0.5, 0.5)
    lap = _math(nt, 'POWER', v, 0.3)
    age = pnoise(nt, scale=0.7, detail=4, rough=0.6, seed=71)
    fine = pnoise(nt, scale=5.0, detail=3, rough=0.6, seed=72)
    f = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY_ADD', wave, 0.46, 0.54), _math(nt, 'MULTIPLY_ADD', lap, 0.35, 0.65))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', age, 0.4, 0.8))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', fine, 0.3, 0.85))
    m.color = _mul_color(nt, srgb((232, 228, 220)), f)
    m.height, m.bump_strength, m.bump_distance = _math(nt, 'ADD', wave, _math(nt, 'MULTIPLY', lap, -0.3)), 0.8, 0.04
    sheet(m.finish())
