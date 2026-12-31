"""Parts shared by the African building sets (egypt, maghreb, west_africa, east_africa, south_africa).

No two boxes here share a front face, and no window lies across x = 0 or W / 2 (see italy.py).
"""
import math

from facade_kit import (Cell, Mat, _math, _mix, _mul_color, band, stripes, srgb, pnoise, box, quad, prism, m_plain,
                        m_corrugated, m_stucco)
from america import rail, sheet
from italy import arch


def iron(value=(44, 44, 46)):
    return m_plain('iron', value, rough=0.5, metal=0.4, noise=0.0)


def coolers():
    return (m_plain('case', (212, 208, 198), rough=0.6, noise=0.08),
            m_corrugated('fins', (118, 118, 112), period=0.045, tint=0.0, rough=0.6, metal=0.2, axis='v'))


def cooler(x, z, parts, w=0.72, y=0.0):
    """The outdoor unit of an air conditioner on its bracket."""
    box(x, x + w, y - 0.34, y, z, z + 0.5, parts[0])
    box(x + 0.07, x + w - 0.2, y - 0.355, y - 0.33, z + 0.06, z + 0.44, parts[1])


def dish(x, z, mat, arm, r=0.36, y=-0.5):
    pts = [(x + r * math.cos(k * math.pi / 6), z + r * math.sin(k * math.pi / 6)) for k in range(12)]
    prism(pts, y - 0.05, y, mat)
    box(x - 0.025, x + 0.025, y, 0.0, z - 0.03, z + 0.02, arm)
    box(x - 0.02, x + 0.02, y - 0.3, y - 0.05, z - 0.02, z + 0.02, arm)


def washing(x0, x1, z, y, cloths, rnd):
    """A line with clothes. Each piece hangs in a plane of its own."""
    box(x0, x1, y - 0.008, y + 0.008, z - 0.008, z + 0.008, cloths[0])
    x, k = x0 + 0.06, 0
    while x < x1 - 0.3:
        w, h = rnd.uniform(0.26, 0.5), rnd.uniform(0.4, 0.8)
        box(x, min(x + w, x1 - 0.03), y - 0.02 - 0.004 * (k % 3), y - 0.01, z - h, z, cloths[rnd.randrange(len(cloths))])
        x, k = x + w + rnd.uniform(0.02, 0.16), k + 1


def cloth():
    return [m_plain(f'cloth{i}', c, rough=0.95, noise=0.08) for i, c in enumerate([(232, 230, 224), (62, 92, 146), (178, 58, 52), (214, 178, 76), (84, 132, 104), (58, 58, 66)])]


def grille(x0, x1, z0, z1, y, mat, step=0.13, bars=2):
    """Burglar bars: uprights in front of the glass, tied by flat bars."""
    n = max(2, round((x1 - x0) / step))
    for k in range(n + 1):
        x = x0 + 0.012 + k * (x1 - x0 - 0.024) / n
        box(x - 0.012, x + 0.012, y, y + 0.02, z0, z1, mat)
    for k in range(bars + 1):
        z = z0 + 0.03 + k * (z1 - z0 - 0.06) / bars
        box(x0, x1, y - 0.006, y + 0.026, z - 0.016, z + 0.016, mat)


def blind(x0, x1, z0, z1, part, mat, y=0.05):
    """A roller blind let down over a part of the opening."""
    if part:
        box(x0 + 0.02, x1 - 0.02, y, y + 0.03, z1 - (z1 - z0 - 0.02) * part, z1 - 0.01, mat)


def glass_louvres(x0, x1, z0, z1, pane, frame, depth=0.1, leaves=2):
    """Jalousie: leaves of tilted glass slats in a light frame."""
    y = depth
    quad((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), pane)
    for i in range(leaves + 1):
        x = x0 + (x1 - x0 - 0.05) * i / leaves
        box(x, x + 0.05, y - 0.07, y - 0.004, z0, z1, frame)
    n = max(4, round((z1 - z0) / 0.16))
    for k in range(n + 1):
        z = z0 + (z1 - z0 - 0.026) * k / n
        box(x0 + 0.05, x1 - 0.05, y - 0.05, y - 0.006, z, z + 0.026, frame)


def claustra(x0, x1, z0, z1, y, mat, size=0.3, kind='diamond', thick=0.05):
    """A screen of pierced concrete blocks."""
    n, m = max(1, round((x1 - x0) / size)), max(1, round((z1 - z0) / size))
    w, h = (x1 - x0) / n, (z1 - z0) / m
    for i in range(n + 1):
        x = x0 + i * w
        box(max(x0, x - thick / 2), min(x1, x + thick / 2), y, y + 0.12, z0, z1, mat)
    for j in range(m + 1):
        z = z0 + j * h
        box(x0, x1, y + 0.006, y + 0.114, max(z0, z - thick / 2), min(z1, z + thick / 2), mat)
    if kind == 'grid':
        return
    t = thick * 0.8
    for i in range(n):
        for j in range(m):
            a, c, b, d = x0 + i * w, x0 + (i + 1) * w, z0 + j * h, z0 + (j + 1) * h
            if kind == 'diamond':
                p, q = (a + c) / 2, (b + d) / 2
                for u, v in ((a, d), (c, d), (c, b), (a, b)):
                    s, r = (1 if u > p else -1), (1 if v > q else -1)
                    prism([(p, v), (p + s * t, v), (u, q + r * t), (u, q)] if s * r > 0 else [(p, v), (u, q), (u, q + r * t), (p + s * t, v)], y + 0.02, y + 0.1, mat)
            else:   # 'cross'
                prism([(a, b), (a + t, b), (c, d - t), (c, d), (c - t, d), (a, b + t)], y + 0.02, y + 0.1, mat)
                prism([(c, b), (c, b + t), (a + t, d), (a, d), (a, d - t), (c - t, b)], y + 0.024, y + 0.096, mat)


def pointed(x0, x1, spring, top, wall, depth, y=0.0, steps=8):
    """Fill the corners over the springing so that the opening ends in a pointed arch at height `top`."""
    cx, r, rise = (x0 + x1) / 2, (x1 - x0) / 2, top - spring
    for s in (-1, 1):
        pts = [(cx + s * r, spring), (cx + s * r, top + 0.002), (cx, top + 0.002)]
        for t in range(1, steps):
            a = t / steps
            pts.append((cx + s * r * math.sin(a * math.pi / 2) ** 1.25, spring + rise * (1 - a) ** 0.62))
        prism(pts, y, y + depth, wall)


def horseshoe(cx, half, z0, centre, r, wall, depth, y=0.0, steps=5):
    """Turn the hole cx - r .. cx + r, z0 .. centre + r into a Moorish arch over jambs `half` from the axis."""
    arch(cx - r, cx + r, centre, wall, depth, y=y)
    low = math.acos(half / r)
    for s in (-1, 1):
        pts = [(cx + s * r, centre)]
        pts += [(cx + s * r * math.cos(low * k / steps), centre - r * math.sin(low * k / steps)) for k in range(1, steps + 1)]
        pts += [(cx + s * half, z0), (cx + s * r, z0)]
        prism(pts, y, y + depth, wall)


def horseshoe_ring(cx, centre, r, mat, w=0.16, out=0.05, low=0.5, steps=14, other=None):
    """The archivolt, in voussoirs of two colours with `other`."""
    at = lambda q, a: (cx + q * math.cos(a), centre + q * math.sin(a))
    for i in range(steps):
        a, b = (-low + (math.pi + 2 * low) * t / steps for t in (i, i + 1))
        prism([at(r, a), at(r + w, a), at(r + w, b), at(r, b)], -out - 0.003 * (i % 2), 0.0, other if other and i % 2 else mat)


def wavy(name, value=(214, 214, 210), rust=0.3, period=0.24):
    """Corrugated sheets in rows that lap over each other, rust along the laps and in patches. The paint is the tint."""
    m = Mat(name, tint=1.0, rough=0.62, metal=0.1)
    nt = m.nt
    wave = _math(nt, 'MULTIPLY_ADD', _math(nt, 'SINE', _math(nt, 'MULTIPLY', stripes(nt, period, 'u'), math.pi * 2)), 0.5, 0.5)
    lap = stripes(nt, 1.7, 'v')
    old = pnoise(nt, scale=0.8, detail=5, rough=0.62, seed=81)
    run = pnoise(nt, scale=1.6, detail=4, rough=0.6, seed=82, stretch=(2.2, 0.3))
    eaten = _math(nt, 'MULTIPLY', _math(nt, 'SUBTRACT', _math(nt, 'MULTIPLY_ADD', old, 0.6, _math(nt, 'MULTIPLY', run, 0.5)), 0.62 - rust * 0.3), 5.0, clamp=True)
    f = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY_ADD', wave, 0.3, 0.7), _math(nt, 'MULTIPLY_ADD', band(nt, lap, 0.0, 0.05), -0.35, 1.0))
    colour = _mix(nt, _math(nt, 'MULTIPLY', eaten, min(0.9, rust * 2)), srgb(value), srgb((150, 104, 76)))
    m.color = _mul_color(nt, colour, f)
    m.height, m.bump_strength, m.bump_distance = _math(nt, 'MULTIPLY_ADD', lap, -0.2, wave), 0.7, 0.03
    return m.finish()


def sheet_roof(rust):
    sheet(wavy('sheets', rust=rust))


def deck_roof(value, seam_value, patch=None, seed=0, joints=2):
    """A flat roof of screed with the joints of its bays, patched where it once leaked."""
    W, H = Cell.W, Cell.H
    lay = m_stucco('lay', value, tint=0.7, rough=0.95, grain=0.14, dirt=0.32, bump=0.15)
    seam = m_plain('seam', seam_value, rough=0.95, noise=0.1, tint=0.4)
    sheet(lay)
    for k in range(-joints, 2 * joints + 1):
        box(k * W / joints - 0.025, k * W / joints + 0.025, -H, 2 * H, 0, 0.006, seam)
        box(-W, 2 * W, k * H / joints - 0.025, k * H / joints + 0.025, 0, 0.005, seam)
    if patch:
        mat = m_plain('patch', patch, rough=0.95, noise=0.14, tint=0.3)
        for i, (x, y, w, h) in enumerate(((0.5, 0.7, 1.3, 0.8), (3.4, 2.1, 0.7, 1.5), (1.9, 3.9, 1.6, 0.6), (4.2, 4.6, 0.8, 0.5))):
            for ox in (-W, 0.0, W):
                for oy in (-H, 0.0, H):
                    box(ox + x, ox + x + w, oy + y, oy + y + h, 0, 0.008 + 0.001 * i, mat)


__all__ = [n for n in dir() if not n.startswith('_')]
