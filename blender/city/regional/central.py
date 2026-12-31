"""Parts shared by the sets of Germany, the Netherlands, Belgium and Czechia.

The rules of italy.py hold in every cell: no two boxes share a front face, no window lies across x = 0 or W / 2, and
what a building may colour is nearly white with a full tint mask.
"""
import math

from facade_kit import (Cell, Mat, _math, _mul_color, band, stripes, srgb, pnoise, box, quad, reveal, m_plain, m_corrugated)
from italy import glass, pick, window

TAU = 2 * math.pi


def holes_of(ox, oz, fh, bays, sill, head):
    """Openings of two equal storeys, the lower first. bays: (x, width)."""
    return [(ox + x, ox + x + w, oz + f * fh + sill, oz + f * fh + head) for f in range(2) for x, w in bays]


def rails(x0, x1, z, y, iron, h=1.0, step=0.13, bars=0.012):
    """Uprights between a bottom and a top rail."""
    n = max(2, round((x1 - x0) / step))
    for k in range(n + 1):
        x = x0 + 0.02 + k * (x1 - x0 - 0.04) / n
        box(x - bars, x + bars, y, y + 0.025, z + 0.05, z + h, iron)
    box(x0, x1, y - 0.02, y + 0.045, z + h - 0.03, z + h + 0.03, iron)
    box(x0, x1, y - 0.01, y + 0.035, z + 0.04, z + 0.08, iron)


def blinds(name='blind', color=(206, 204, 196)):
    return m_corrugated(name, color, period=0.055, tint=0.0, rough=0.7, metal=0.0, axis='v')


def drop(hole, share, mat, y=0.05):
    """A roller blind let down over part of an opening."""
    x0, x1, z0, z1 = hole
    if share:
        box(x0 + 0.01, x1 - 0.01, y, y + 0.05, z1 - share * (z1 - z0), z1 - 0.005, mat)


def course(ox, z, h, out, mat):
    box(ox, ox + Cell.W, -out, 0.0, z, z + h, mat)


def shop_glass(seed, n=3):
    from facade_kit import m_glass
    lit = [(0.24, 0.18, 0.1), (0.15, 0.13, 0.11), (0.2, 0.17, 0.12), (0.13, 0.15, 0.17)]
    return [m_glass(f'shop{i}', seed * 10 + i, style='plain', tint_color=lit[i % 4], win=1.0, rough=0.05) for i in range(n)]


def sheet(mat):
    """A roof cell and its neighbours."""
    W, H = Cell.W, Cell.H
    for ox in (-W, 0.0, W):
        for oy in (-H, 0.0, H):
            quad((ox, oy, 0), (ox + W, oy, 0), (ox + W, oy + H, 0), (ox, oy + H, 0), mat)


def clay(name, pan=0.24, course_=0.34, wave=1.0, moss=0.22, seed=61, colour=(206, 196, 188)):
    """Clay tiles drawn in a neutral tone: the red, brown or slate blue comes from the tint. wave 1 is the S of a
    pantile, 0 a flat plain tile laid in bond."""
    m = Mat(name, tint=1.0, rough=0.8)
    nt = m.nt
    up = stripes(nt, course_, 'v')
    odd = band(nt, stripes(nt, course_ * 2, 'v'), 0.5, 1.0)
    u = stripes(nt, pan, 'u') if wave else _math(nt, 'FRACT', _math(nt, 'ADD', stripes(nt, pan, 'u'), _math(nt, 'MULTIPLY', odd, 0.5)))
    if wave:
        hump = _math(nt, 'MULTIPLY_ADD', _math(nt, 'SINE', _math(nt, 'MULTIPLY', u, TAU)), 0.5, 0.5)
        f = _math(nt, 'MULTIPLY_ADD', hump, 0.42, 0.62)
    else:
        hump = _math(nt, 'SUBTRACT', 1.0, band(nt, u, 0.0, 0.07))
        f = _math(nt, 'MULTIPLY_ADD', hump, 0.3, 0.68)
    lap = _math(nt, 'POWER', up, 0.4)                       # the shadow under the lower edge of each course
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', lap, 0.4, 0.62))
    old = pnoise(nt, scale=0.6, detail=4, rough=0.55, seed=seed)
    fired = pnoise(nt, scale=4.5, detail=2, rough=0.7, seed=seed + 1)
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', old, moss * 2, 1 - moss))
    f = _math(nt, 'MULTIPLY', f, _math(nt, 'MULTIPLY_ADD', fired, 0.36, 0.86))
    m.color = _mul_color(nt, srgb(colour), f)
    m.height = _math(nt, 'SUBTRACT', _math(nt, 'MULTIPLY', hump, 0.8), up)
    m.bump_strength, m.bump_distance = 0.7, 0.03
    return m.finish()
