"""The targets: made-up things of common kinds, whole and damaged. No marks, numbers, flags or makers' names, and no people.

Sizes are those of common things of each kind (in metres); no model copies a certain site, vehicle or ship.
make(near, hurt, T) -> (Part, Burn or None); T: the cells of the texture (cells() below).
"""
import itertools
import math
import random

import numpy as np
from parts import Burn, Part, hash3, lean, noise3, srgb

STEEL, DARK, BLACK, RUBBER = srgb('#8d9294'), srgb('#3b4043'), srgb('#1d1f21'), srgb('#24262a')
CONCRETE, GLASS, SAND, GREEN = srgb('#a9a59a'), srgb('#1c2b33'), srgb('#b39a72'), srgb('#5a6046')
WHITE_, CREAM, RED, ORANGE = srgb('#dfe1de'), srgb('#cfc8b2'), srgb('#7d2f26'), srgb('#e2571d')
RUSTY, CHAR, YELLOW = srgb('#6b4a37'), srgb('#201e1d'), srgb('#c79a2b')


def cells(A, noise):
    """The patterns, grey: they multiply the colour of the face."""
    rng = np.random.default_rng(3)
    g = lambda h, w, c: noise(h, w, c, rng)
    C = {}
    dirt = g(128, 128, (6, 6)) * 0.06 + g(128, 128, (24, 24)) * 0.04
    streak = np.minimum(0, g(128, 128, (3, 30))) * 0.12
    C['ribs'] = A.pattern(128, 128, lambda x, y: 0.86 + 0.12 * np.sin(x * 2 * np.pi * 8) + dirt + streak - 0.20 * (y > 0.985))
    C['plate'] = A.pattern(128, 128, lambda x, y: 0.93 + dirt + streak * 0.7 - 0.22 * ((x < 0.012) | (y < 0.012)) - 0.10 * ((((x * 16) % 1 - 0.5) ** 2 + ((y * 16) % 1 - 0.5) ** 2 < 0.04) & ((x < 0.06) | (y < 0.06))))
    C['cement'] = A.pattern(128, 128, lambda x, y: 0.90 + dirt * 1.6 - 0.25 * ((x < 0.01) | (y < 0.01)))
    C['cloth'] = A.pattern(128, 128, lambda x, y: 0.88 + dirt + g(128, 128, (4, 9)) * 0.07 + 0.03 * np.sin(y * 2 * np.pi * 32))
    C['mesh'] = A.pattern(128, 128, lambda x, y: 0.66 + 0.32 * (((x * 16) % 1 < 0.28) | ((y * 16) % 1 < 0.28)) + dirt)
    C['deck'] = A.pattern(128, 128, lambda x, y: 0.88 + dirt * 1.7 + streak * 0.5 - 0.12 * ((x % 0.25) < 0.008))
    C['glass'] = A.pattern(128, 64, lambda x, y: np.where((np.abs((x * 4) % 1 - 0.5) < 0.42) & (np.abs(y - 0.5) < 0.40), 0.16 + 0.10 * y, 1.0))
    C['louvre'] = A.pattern(64, 64, lambda x, y: 0.45 + 0.5 * ((y * 10) % 1))
    return C


# ------------------------------------------------------------------------------------------------ hangar
def hangar(near, hurt, T):
    """A steel hangar with a gable roof, its doors half open."""
    p, W, L, H, R = Part(), 15.0, 18.0, 7.0, 10.6
    n = 12 if near else 8 if hurt else 3
    holes = [(5.5, -6.0, 9.2, 5.6), (-6.0, 7.0, 9.0, 3.8), (-12.5, 9.0, 7.5, 2.6)] if hurt else None
    skin, roof, trim = srgb('#9aa39b'), srgb('#7f8c8a'), srgb('#4b5a5c')
    fine = (3, 1.1) if hurt and near else (1, 0.9)
    ru = lambda k: k * fine[0] if near else 1

    def dip(x, s):                                         # the roof hangs where its frames gave way
        return 0 if not hurt else 2.6 * math.exp(-((x - 5.5) ** 2 + (s + 6) ** 2) / 40) + 1.1 * math.exp(-((x + 6) ** 2 + (s - 7) ** 2) / 22)
    p.block(-W - 1, W + 1, -L - 7, L + 1, -0.6, 0.12, CONCRETE, T['cement'], (8, 12, 1) if near else (2, 2, 1))
    for k in (-1, 1):
        tear = dict(torn=holes, curl=0.7, grain=fine[1]) if holes else {}
        p.surface(lambda u, v: (k * W, (L - 2 * L * u) * k, 0.1 + (H - 0.1) * v), n * fine[0], 2 * fine[0] if near else 1, skin, T['ribs'], ru(1), ru(2) if near else 1, **tear)
        top = lambda u, v: (lambda x, s: (x, s, H + (R - H) * v - dip(x, s)))(k * (W + 0.5) * (1 - v), (L + 0.4) * (1 - 2 * u) * k)
        p.surface(top, n * fine[0], (4 if near or hurt else 1) * fine[0], roof, T['ribs'], ru(1), ru(4) if near else 4 if hurt else 1, **tear)
    # the gables: behind closed, in front the opening for the doors
    w, door = 12.2, 6.1
    for k in (-1, 1):
        for a in (-1, 1):
            p.sheet((a * W, k * L, H), (0, k * L, H), (0, k * L, R - 0.05), (a * W, k * L, H + 0.01), 4, 2, skin, T['ribs'], 1, 2)
    p.sheet((W, L, 0.1), (-W, L, 0.1), (-W, L, H), (W, L, H), 10 if near else 2, 2 if near else 1, skin, T['ribs'], 1, 2 if near else 1)
    for a in (-1, 1):
        p.sheet((a * W, -L, 0.1), (a * w, -L, 0.1), (a * w, -L, H), (a * W, -L, H), 1, 2, skin, T['ribs'], 1, 2)
    p.block(-w, w, -L - 0.72, -L + 0.15, door - 0.02, H, trim, T['plate'], (8, 1, 1) if near else (1, 1, 1), True)
    leaves = [(-W + 0.4, -W + 5.4, 0.55), (-W + 2.6, -W + 7.6, 0.3), (W - 7.0, W - 2.0, 0.3), (W - 5.4, W - 0.4, 0.55)]
    for i, (x0, x1, off) in enumerate(leaves):
        at = len(p.v)
        p.block(x0, x1, -L - off - 0.12, -L - off, 0.15, door, srgb('#b4b8ae'), T['ribs'], (2, 1, 2) if near else (1, 1, 1), True)
        if near:
            p.block(x0 + 1.4, x1 - 1.4, -L - off - 0.15, -L - off - 0.11, 3.6, 4.6, trim, T['glass'])
        if hurt and i == 2:
            p.moved(lean(pitch=-89, turn=6, at=(W - 4.5, -L - off, 0.15), to=(W - 7.4, -L + 0.5, 0.15)), at)
    # frames inside: seen through the doors and the holes
    if near:
        for i in range(7):
            s = -L + 0.5 + i * (2 * L - 1) / 6
            for a in (-1, 1):
                p.bar((a * (W - 0.25), s, 0.1), (a * (W - 0.25), s, H - 0.1), 0.22, RUSTY if hurt else STEEL, 0.4)
                pts = [(a * (W - 0.25) * (1 - t), s, H - 0.1 + (R - H - 0.15) * t - dip(a * W * (1 - t), s) * 1.05) for t in (0, 0.25, 0.5, 0.75, 1)]
                for q, r in zip(pts, pts[1:]):
                    p.bar(q, r, 0.2, RUSTY if hurt else STEEL, 0.38)
        for a in (-1, 1):
            p.bar((a * (w + 0.4), -L - 0.78, door + 0.15), (a * 0.02, -L - 0.78, door + 0.15), 0.14, DARK, 0.22)
            p.bar((a * (W + 0.55), -L - 0.3, H - 0.12), (a * (W + 0.55), L + 0.3, H - 0.12), 0.2, trim, 0.16)
            for s in (-L + 1, 0, L - 1):
                p.bar((a * (W + 0.5), s, 0.1), (a * (W + 0.5), s, H - 0.1), 0.12, trim)
            for s in range(-12, 15, 6):
                if not (hurt and a < 0 and s > 2):
                    p.block(a * W - 0.06, a * W + 0.06, s - 1.3, s + 1.3, 4.2, 5.4, trim, T['glass'])
        for s in (-9, 0, 9):
            if not (hurt and s == -9):
                p.turned(Part().revolve([(0, 0.45, STEEL), (0.7, 0.45, STEEL), (0.75, 0.8, STEEL), (1.1, 0.1, STEEL)], 10).moved(lambda x, q, z, s=s: (x, q + R - 0.25 - dip(0, s), z - s)), 'z')
        p.block(-10.5, -9.4, L, L + 0.08, 0.12, 2.25, trim, T['plate'])
        p.block(8, 10.5, L, L + 1.1, 0.12, 1.5, STEEL, T['louvre'])
        for a in (-1, 1):
            p.block(a * 9 - 0.25, a * 9 + 0.25, -L - 0.5, -L - 0.02, H + 0.15, H + 0.45, DARK, bottom=True)
    burn = None
    if hurt:
        rng = random.Random(5)
        p.scrap(rng, 46 if near else 8, -3, 13, -15, 3, 2.6, [roof, RUSTY, CHAR], T['ribs'], 0.12)
        p.scrap(rng, 26 if near else 4, -W - 5, W + 6, -L - 7, L + 3, 1.5, [roof, skin, CHAR], T['ribs'], 0.1)
        burn = Burn((5.5, -6, 7.5, 9.5, 1), (-6, 7, 8, 6.5, 0.9), (-14, 9, 6, 4, 0.8), (4, -L, 6.5, 6, 0.75), (4, -8, 0, 10, 0.95))
    return p, burn


# ------------------------------------------------------------------------------------------------ radar
def dish(near, hurt, T):
    """The turning part: a curved reflector of bars with its feed in front; the origin is the axle's foot."""
    p, W, H = Part(), 4.6, 1.9
    mid = 2.55
    bend = lambda x, z: 1.5 - 0.085 * x * x - 0.16 * (z - mid) ** 2

    def at(u, v):
        x = (2 * u - 1) * W
        h = H * math.sqrt(max(0.0, 1 - (abs(x) / (W * 1.12)) ** 2.6))
        z = mid + (2 * v - 1) * h
        s = bend(x, z)
        if hurt:
            s += -0.22 * max(0, x - 1) + 0.35 * (noise3(x, z, 1) - 0.5)
            z -= 0.10 * max(0, x - 1) ** 2
        return x, s, z
    torn = dict(torn=[(-1.6, 1.2, 3.1, 0.9), (3.9, 1.5, 1.6, 1.0)], curl=0.25, grain=2) if hurt else {}
    fine = (24, 10) if near else (8, 4)
    for back in (0, 0.05):                                 # two skins: each has its own side to the light
        p.surface(lambda u, v: (lambda q: (q[0], q[1] + back, q[2]))(at(u, v)), *fine, srgb('#a9aea6'), T['mesh'], 2, 2, **torn)
    if near:
        for i in range(0, 25, 3):
            q = [at(i / 24, j / 4) for j in range(5)]
            for a, b in zip(q, q[1:]):
                p.bar((a[0], a[1] + 0.13, a[2]), (b[0], b[1] + 0.13, b[2]), 0.07, DARK, 0.12)
        for v in (0.25, 0.75):
            q = [at(i / 12, v) for i in range(13)]
            for a, b in zip(q, q[1:]):
                p.bar((a[0], a[1] + 0.24, a[2]), (b[0], b[1] + 0.24, b[2]), 0.1, DARK, 0.14)
        for a in (-1, 1):
            p.bar((a * 1.3, bend(1.3, 1.6) + 0.25, 1.6), (a * 0.5, 1.2, 0.55), 0.14, DARK)
            p.bar((a * 1.3, bend(1.3, 3.4) + 0.25, 3.4), (a * 0.9, 1.82, 1.9), 0.12, DARK)
            p.bar((a * 0.9, 1.82, 1.9), (a * 0.5, 1.3, 0.5), 0.12, DARK)
    p.block(-0.8, 0.8, -0.7, 1.35, 0, 0.6, STEEL, T['plate'])
    tip = (0, -2.1, 1.7) if not hurt else (1.1, -1.5, 0.7)
    p.bar((0, -0.5, 0.45), tip, 0.2, STEEL, 0.26)
    p.block(tip[0] - 0.55, tip[0] + 0.55, tip[1] - 0.25, tip[1] + 0.2, tip[2] - 0.1, tip[2] + 0.5, WHITE_, T['plate'], bottom=True)
    return p


def radar_base(near, hurt, T):
    """Its pad, tower, cabin and generator; the dish stands on the tower, at (0, 0, TOWER)."""
    p = Part()
    p.block(-8, 8, -6, 6, -0.5, 0.15, CONCRETE, T['cement'], (4, 3, 1) if near or hurt else (1, 1, 1))
    top = TOWER
    if near:
        for i in range(4):
            lo, hi = [(a * 1.7, b * 1.7, 0.15) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(a * 1.0, b * 1.0, top - 0.5) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            mix = lambda k, t: tuple(a + (b - a) * t for a, b in zip(lo[k], hi[k]))
            j = (i + 1) % 4
            for t in range(4):
                p.bar(mix(i, t / 4), mix(i, (t + 1) / 4), 0.2, STEEL)
                p.bar(mix(i, t / 4), mix(j, (t + 1) / 4), 0.09, STEEL)
                p.bar(mix(j, t / 4), mix(i, (t + 1) / 4), 0.09, STEEL)
                p.bar(mix(i, (t + 1) / 4), mix(j, (t + 1) / 4), 0.11, STEEL)
        for k in range(18):
            p.bar((-0.25, 1.82, 0.4 + k * 0.38), (0.25, 1.82, 0.4 + k * 0.38), 0.04, YELLOW)
        for a in (-0.25, 0.25):
            p.bar((a, 1.82, 0.15), (a, 1.82, top + 0.45), 0.05, YELLOW)      # (upright, clear of the body that turns above)
    else:
        q = ((-1, -1), (1, -1), (1, 1), (-1, 1))
        for i in range(4):
            (a, b), (c, d) = q[i], q[(i + 1) % 4]
            p.bar((a * 1.7, b * 1.7, 0.15), (a, b, top - 0.5), 0.24, STEEL)
            p.bar((a * 1.7, b * 1.7, 0.15), (c * 1.33, d * 1.33, 3.3), 0.16, STEEL)
            p.bar((c * 1.33, d * 1.33, 3.3), (a, b, top - 0.5), 0.16, STEEL)
    p.block(-1.7, 1.7, -1.7, 1.7, top - 0.5, top - 0.32, DARK, T['deck'], bottom=True)
    p.drum(0, 0, top - 0.32, top, 0.6, 14 if near else 6, STEEL)
    if near:
        p.rail([(-1.65, -1.65, top - 0.32), (1.65, -1.65, top - 0.32), (1.65, 1.65, top - 0.32), (0.5, 1.65, top - 0.32)], 0.95, YELLOW, 1.1, 0.02)
        p.rail([(-0.5, 1.65, top - 0.32), (-1.65, 1.65, top - 0.32), (-1.65, -1.65, top - 0.32)], 0.95, YELLOW, 1.1, 0.02)

    def box(x0, x1, s0, s1, h, colour):                    # a cabin in a container's frame
        at = len(p.v)
        torn = dict(torn=[(x1, s0 + 1.5, 2.3, 1.2), (x0 + 1, s0, 1.6, 0.9)], curl=0.3, grain=2) if hurt and h > 2.2 else {}
        z = 0.35
        q = [(x0, s1), (x1, s1), (x1, s0), (x0, s0)]
        for k in range(4):
            (a, b), (c, d) = q[k], q[(k + 1) % 4]
            p.sheet((a, b, z), (c, d, z), (c, d, z + h), (a, b, z + h), 8 if near else 1, 4 if near else 1, colour, T['ribs'], 4 if near else 1, 4 if near else 1, **torn)
        p.sheet((x0, s1, z + h), (x1, s1, z + h), (x1, s0, z + h), (x0, s0, z + h), 6 if near else 1, 6 if near else 1, colour, T['plate'], 3 if near else 1, 3 if near else 1, **torn)
        if near:
            for x in (x0, x1):
                for s in (s0, s1):
                    p.bar((x, s, 0.15), (x, s, z + h + 0.03), 0.16, DARK)
            for s in (s0, s1):
                p.bar((x0, s, z), (x1, s, z), 0.14, DARK)
                p.bar((x0, s, z + h), (x1, s, z + h), 0.12, DARK)
        return at
    box(-7.2, -4.6, -3.4, 2.7, 2.5, GREEN)
    if near:
        p.block(-4.6, -4.52, 0.2, 1.1, 0.45, 2.4, DARK, T['plate'])
        if not hurt:
            p.block(-4.6, -4.2, -2.6, -1.6, 1.6, 2.4, STEEL, T['louvre'])
        p.block(-4.5, -3.4, 0.1, 1.2, 0.15, 0.42, STEEL, T['deck'])
        p.tube([(-4.6, -0.6, 0.6), (-3.2, -0.6, 0.22), (-1.9, -0.5, 0.22), (-1.1, -0.3, 1.5), (-0.6, 0, top - 0.5)], 0.07, BLACK, 5)
        p.drum(-5.9, 1.9, 2.85, 5.6, 0.035, 6, DARK)
    box(4.4, 6.6, -1.9, 2.3, 1.7, SAND)
    if near:
        p.block(4.34, 4.4, -1.4, 0.2, 0.7, 1.8, DARK, T['louvre'])
        p.drum(5.9, -1.3, 2.05, 2.9, 0.07, 8, DARK)
        p.tube([(4.4, 1.2, 0.5), (3, 1.2, 0.22), (1.7, 1.1, 0.22)], 0.06, BLACK, 5)
        p.drum(5.5, 4.4, 0.15, 1.9, 0.65, 14, GREEN)
    return p


TOWER = 6.6


def radar(near, hurt, T):
    p = radar_base(near, hurt, T)
    if not hurt:
        return p, None                                     # (its dish is a model of its own: it turns)
    at = len(p.v)
    p.add(dish(near, True, T))
    # it lies on its back before the tower, what met the pad is flat
    p.moved(lean(pitch=-80, roll=5, turn=172, to=(2.3, -2.2, 1.7)), at)
    p.moved(lambda x, s, z: (x, s, max(z, 0.17 + 0.05 * hash3(x, s, 1))), at)
    # the tower's head leans, its legs buckle on that side
    def buckle(x, s, z):
        k = max(0, z - 2.2) / TOWER
        return (x + 2.2 * k * k, s - 1.5 * k * k, z - 0.9 * k * k) if math.hypot(x, s) < 2.6 else (x, s, z)
    p.v[:at] = [buckle(*q) for q in p.v[:at]]
    p.scrap(random.Random(8), 30 if near else 5, -8, 8, -7, 6, 1.1, [STEEL, CHAR, GREEN], T['plate'], 0.13)
    return p, Burn((-5, -2.6, 2, 3.6, 1), (1.5, -1, 5.5, 3.4, 0.8), (-3, -3, 0, 5.5, 0.9), (4.2, -4.4, 0.5, 2.6, 0.7))


# ------------------------------------------------------------------------------------------------ fuel depot
def fuel(near, hurt, T):
    """Three standing tanks in a basin with a low wall, a lying one, pipes and a pump house."""
    p, seg = Part(), 32 if near else 10
    p.block(-22, 22, -13, 13, -0.5, 0.1, CONCRETE, T['cement'], (10, 6, 1) if near else (6, 4, 1) if hurt else (2, 2, 1))
    for a, b in (((-22, -13), (22, -13)), ((22, -13), (22, 13)), ((22, 13), (-22, 13)), ((-22, 13), (-22, -13))):
        x0, x1, s0, s1 = min(a[0], b[0]) - 0.2, max(a[0], b[0]) + 0.2, min(a[1], b[1]) - 0.2, max(a[1], b[1]) + 0.2
        p.block(x0, x1, s0, s1, 0.05, 1.3, CONCRETE, T['cement'], ((8, 1, 1) if x1 - x0 > s1 - s0 else (1, 5, 1)) if near else (1, 1, 1))

    def tank(x0, s0, r, h, colour, state):
        soft = state == 2
        holes = [(x0 - r * 0.5, s0 - r * 0.9, h * 0.62, r * 0.55), (x0 + r * 0.9, s0 - r * 0.3, h * 0.95, r * 0.5)] if state == 2 else [(x0 + r * 0.95, s0 + 0.5, h * 0.7, 1.3)] if state else None

        def wall(u, v):
            a, z = 2 * math.pi * u, h * v
            q = r
            if soft:                                       # burnt out: the shell folds in from the top
                q *= 1 - 0.34 * v ** 2 * (0.35 + 0.65 * noise3(math.cos(a) * 1.7, math.sin(a) * 1.7, 2.5)) - 0.05 * math.sin(a * 9) * v
                z *= 1 - 0.26 * v * noise3(math.cos(a) * 1.4 + 7, math.sin(a) * 1.4, 0.5)
            return x0 + q * math.sin(a), s0 - q * math.cos(a), 0.1 + z
        torn = dict(torn=holes, curl=0.5, grain=1.1) if holes else {}
        p.surface(wall, seg + (seg // 2 if state and near else 0), (10 if state else 4) if near else 3 if state else 1, colour, T['plate'], 4 if near else 2, 1, **torn)
        if not soft:
            p.surface(lambda u, v: (x0 + r * (1 - v) * math.sin(2 * math.pi * u), s0 - r * (1 - v) * math.cos(2 * math.pi * u), 0.1 + h + r * 0.14 * (1 - (1 - v) ** 2)), seg, 3 if near else 1, colour, T['plate'], 4, 3 if near else 1)
        elif near:                                         # its roof lies inside
            p.surface(lambda u, v: (x0 + r * 0.8 * (1 - v) * math.sin(2 * math.pi * u), s0 - r * 0.8 * (1 - v) * math.cos(2 * math.pi * u), 1.8 + 1.5 * noise3(u * 5 * (1 - v), v * 3, 1) + 1.1 * math.sin(2 * math.pi * u)), seg, 4, CHAR, T['plate'], 4, 2)
        if near and not soft:
            p.surface(lambda u, v: (x0 + (r + 0.12) * math.sin(2 * math.pi * u), s0 - (r + 0.12) * math.cos(2 * math.pi * u), h - 0.05 + 0.2 * v), seg, 1, STEEL)
            steps = 30
            for i in range(steps):                         # the stair winds up its side
                a = 0.5 + 2.5 * i / steps
                z = 0.4 + (h - 0.5) * i / steps
                q = lambda d, dz=0: (x0 + (r + d) * math.sin(a), s0 - (r + d) * math.cos(a), z + dz)
                p.bar(q(0), q(0.85), 0.26, STEEL, 0.05)
                if i % 3 == 0:
                    p.bar(q(0.85), q(0.85, 1), 0.05, YELLOW)
            line = [(x0 + (r + 0.85) * math.sin(0.5 + 2.5 * i / 15), s0 - (r + 0.85) * math.cos(0.5 + 2.5 * i / 15), 1.4 + (h - 0.5) * i / 15) for i in range(16)]
            p.tube(line, 0.035, YELLOW, 4)
            edge = [(x0 + (r - 0.1) * math.sin(k * math.pi / 8), s0 - (r - 0.1) * math.cos(k * math.pi / 8), 0.1 + h) for k in range(17)]
            p.rail(edge, 1.0, YELLOW, 3, 0.022)
            p.drum(x0 + 1, s0, h + r * 0.1, h + r * 0.14 + 0.7, 0.3, 8, STEEL)
            p.drum(x0 - r * 0.6, s0, h, h + r * 0.1 + 0.55, 0.2, 8, STEEL)
    tank(-14.5, 1.5, 6.0, 9.0, WHITE_, 2 if hurt else 0)
    tank(-0.5, 1.5, 6.0, 9.0, WHITE_, 1 if hurt else 0)
    tank(12.2, 3.6, 4.6, 7.0, CREAM, 0)
    lying = Part().revolve([(-3.6, 0.3, CREAM), (-3.45, 0.9, CREAM), (-3.1, 1.25, CREAM), (3.1, 1.25, CREAM), (3.45, 0.9, CREAM), (3.6, 0.3, CREAM)], 20 if near else 8)
    p.turned(lying.moved(lambda x, s, z: (x + 8.4, s - 15.2, z + 2.3)), 'x')
    for x in (-17.2, -13.2):
        p.block(x - 0.2, x + 0.2, -9.3, -7.5, 0.1, 1.5, CONCRETE, T['cement'])
    if near:
        for i, (x, s) in enumerate(((-14.5, -4.5), (-0.5, -4.5), (12.2, -1))):
            path = [(x + 1.2, s + 0.3, 0.9), (x + 1.2, -6.6 - 0.5 * i, 0.9), (17.5, -6.6 - 0.5 * i, 0.9)]
            if hurt and i == 0:
                p.tube(path[:1] + [(x + 1.2, -5.6, 0.9), (x + 2.3, -6.9, 1.7), (x + 4, -6.4, 2.3)], 0.16, RUSTY, 8)
                path = [(-4, -6.2, 0.3), (0, -6.6, 0.8), (17.5, -6.6, 0.9)]
            p.tube(path, 0.16, STEEL, 8)
            p.turned(Part().revolve([(-0.05, 0.42, RED), (0.05, 0.42, RED)], 12).moved(lambda a, b, c, x=x, s=s: (a + x + 1.2, b + 1.5, c - s + 0.9)), 'z')
            p.drum(x + 1.2, s - 0.9, 0.9, 1.5, 0.05, 6, RED)
        for x in range(-10, 17, 5):
            p.block(x - 0.12, x + 0.12, -7.9, -6.3, 0.1, 0.75, CONCRETE)
    p.block(16.2, 20.6, -11.3, -5.6, 0.1, 3.3, srgb('#b9b4a5'), T['plate'], (2, 2, 1) if near else (1, 1, 1))
    p.block(15.9, 20.9, -11.6, -5.3, 3.3, 3.55, DARK, T['deck'], bottom=True)
    if near:
        p.block(16.1, 16.2, -9.6, -8.5, 0.12, 2.3, DARK, T['plate'])
        p.block(17.4, 19.6, -11.38, -11.3, 1.5, 2.5, STEEL, T['glass'])
    for x in (-20.5, 20.5):
        p.drum(x, 11.5, 0.1, 9.5, 0.12, 8 if near else 4, STEEL, 0.07)
        p.block(x - 0.5, x + 0.5, 11.2, 11.8, 9.4, 9.75, DARK, bottom=True)
    if not hurt:
        return p, None
    p.scrap(random.Random(12), 46 if near else 7, -22, 6, -12, 10, 1.9, [WHITE_, CHAR, RUSTY], T['plate'], 0.1)
    return p, Burn((-14.5, 0, 6, 9, 1), (-14.5, -2, 0, 12, 0.95), (4, 2, 7, 5.5, 0.85), (-4, -7, 0, 6, 0.8))


# ------------------------------------------------------------------------------------------------ trucks
def wheel(p, x, s, near, flat=False, r=0.6, w=0.38):
    k = 1 if x > 0 else -1
    q = Part()
    c, rim = RUBBER if not flat else CHAR, SAND if not flat else RUSTY
    o = r * 0.56 if flat else r
    if near:
        q.revolve([(-w / 2, o * 0.5, c), (-w / 2, o * 0.93, c), (-w / 2 + 0.05, o, c), (w / 2 - 0.05, o, c), (w / 2, o * 0.93, c), (w / 2, r * 0.55, rim), (w / 2 - 0.14, r * 0.5, rim), (w / 2 - 0.12, r * 0.2, rim), (w / 2 + 0.02, r * 0.17, DARK), (w / 2 + 0.02, 0.01, DARK)], 20)
    else:
        q.revolve([(-w / 2, o, c), (w / 2, o, c)], 8)
    q.v = [(a, b * k, c2) for a, b, c2 in q.v]
    p.turned(q.moved(lambda a, b, c2: (a - s, b + x, c2 + o)), 'x')


def chassis(near, hurt, T):
    """A three-axled truck without its load: front at s = -3.75."""
    p = Part()
    p.wheels, X = [], 1.22
    body = srgb('#8c7b58') if not hurt else srgb('#5c5040')
    for a in (-1, 1):
        p.bar((a * 0.45, -3.3, 0.95), (a * 0.45, 3.7, 0.95), 0.12, BLACK, 0.26)
        for s in (-2.35, 1.35, 2.65):
            at = len(p.v)
            wheel(p, a * 1.03, s, near, hurt)
            p.wheels += range(at, len(p.v))
        if near:
            p.surface(lambda u, v: (a * (0.80 + 0.42 * v), -2.35 - 0.76 * math.cos(math.pi * u), 0.6 + 0.76 * math.sin(math.pi * u)), 10, 1, BLACK)
            p._add([(a * 0.8, -2.35 - 0.76 * math.cos(math.pi * i / 10), 0.6 + 0.76 * math.sin(math.pi * i / 10)) for i in range(11)], [tuple(range(11))], BLACK)
            p.sheet((a * 0.8, -3.72, 1.0), (a * X, -3.72, 1.0), (a * X, -3.0, 1.0), (a * 0.8, -3.0, 1.0), 1, 1, body)
            p.block(a * 0.95 - 0.26, a * 0.95 + 0.26, -0.9, 0.35, 0.62, 1.12, DARK, T['plate'], bottom=True)
            p.block(a * 1.03 - 0.2, a * 1.03 + 0.2, 3.35, 3.38, 0.35, 0.95, RUBBER)
            p.bar((a * 0.45, 3.365, 0.96), (a * 1.23, 3.365, 0.96), 0.06, BLACK)
    for s in (-2.35, 1.35, 2.65):
        p.bar((-0.9, s, 0.6), (0.9, s, 0.6), 0.16, BLACK)
    # the cab: a section along x, its windows cells of the texture
    side = [(-3.72, 1.0), (-3.75, 1.9), (-3.45, 2.85), (-1.75, 2.9), (-1.62, 1.9), (-1.62, 1.0)]
    for a in (-1, 1):
        lower, upper = [side[0], side[1], side[4], side[5]], [side[1], side[2], side[3], side[4]]
        if near:                                           # with the opening for the wheel
            arc = [(-2.35 - 0.76 * math.cos(k), 0.6 + 0.76 * math.sin(k)) for k in (math.radians(31.8 + 116.4 * i / 8) for i in range(9))]
            line, (u, v, w, h) = [side[0], *arc, side[5], side[4], side[1]], T['plate']
            p._add([(a * X, s, z) for s, z in line], [tuple(range(len(line)))], body, [[(u + w * (s + 3.76) / 2.15, v + h * (z - 0.98) / 0.94) for s, z in line]])
        else:
            p.sheet(*[(a * X, s, z) for s, z in (lower[0], lower[3], lower[2], lower[1])], 2, 1, body, T['plate'], 2, 1)
        p.sheet(*[(a * (X - (0.10 if z > 2 else 0)), s, z) for s, z in (upper[0], upper[3], upper[2], upper[1])], 1, 1, body)
        if near:
            o = a * 0.012
            win = [(a * (X - 0.01) + o, -3.5, 1.98), (a * (X - 0.01) + o, -2.35, 1.98), (a * (X - 0.085) + o, -2.35, 2.66), (a * (X - 0.085) + o, -3.32, 2.66)]
            p.sheet(*win, 1, 1, CHAR if hurt else GLASS)
            p.bar((a * 1.24, -2.3, 1.39), (a * 1.24, -2.3, 1.95), 0.025, DARK)
            p.bar((a * 1.24, -2.5, 1.75), (a * 1.27, -2.38, 1.75), 0.04, BLACK)
            p.block(a * 1.45 - 0.09, a * 1.45 + 0.09, -3.66, -3.6, 1.95, 2.4, BLACK, bottom=True)
            p.bar((a * 1.2, -3.6, 2.5), (a * 1.45, -3.63, 2.4), 0.03, BLACK)
            p.block(a * 1.05 - 0.2, a * 1.05 + 0.2, -3.5, -3.1, 0.55, 0.62, BLACK, bottom=True)
    for (s0, z0), (s1, z1) in zip(side, side[1:] + ([] if near else side[:1])):
        w0, w1 = X - (0.10 if z0 > 2 else 0), X - (0.10 if z1 > 2 else 0)
        p.sheet((-w0, s0, z0), (w0, s0, z0), (w1, s1, z1), (-w1, s1, z1), 2, 1, body, T['plate'], 2, 1)
    p.sheet((1.05, -3.745, 2.0), (-1.05, -3.745, 2.0), (-1.0, -3.49, 2.74), (1.0, -3.49, 2.74), 1, 1, CHAR if hurt else GLASS)
    if near:
        p.sheet((-0.8, -1.62, 1.0), (0.8, -1.62, 1.0), (0.8, -3.72, 1.0), (-0.8, -3.72, 1.0), 1, 1, body)      # its floor, between the wheels
        p.bar((0, -3.77, 1.98), (0, -3.5, 2.76), 0.05, body)
        p.block(-1.2, 1.2, -3.95, -3.7, 0.62, 0.98, DARK, T['plate'], (2, 1, 1), True)
        p.block(-0.7, 0.7, -3.79, -3.74, 1.1, 1.7, BLACK, T['louvre'])
        for a in (-1, 1):
            p.block(a * 0.95 - 0.13, a * 0.95 + 0.13, -3.8, -3.72, 1.12, 1.36, srgb('#d8dcd8') if not hurt else CHAR)
            p.bar((a * 0.45, -4.02, 0.72), (a * 0.45, -3.9, 0.72), 0.1, BLACK)
            p.block(a * 1.0 - 0.12, a * 1.0 + 0.12, 3.7, 3.77, 0.88, 1.03, RED)
        p.bar((-1.15, 3.66, 0.95), (1.15, 3.66, 0.95), 0.1, BLACK, 0.2)
        p.drum(-1.1, -1.35, 0.9, 3.0, 0.07, 8, BLACK)
        p.drum(0.95, -1.4, 0.62, 1.5, 0.3, 12, DARK)
    return p


def settle(p, roll):
    """Burnt out: the tyres are gone, it came down on its rims and leans a little."""
    fn, rims = lean(roll=roll, pitch=-0.8, at=(0, 0, 0.6), to=(0, 0, 0.336)), set(p.wheels)
    p.v = [q if i in rims else fn(*q) for i, q in enumerate(p.v)]


def truck(near, hurt, T):
    """With a flat bed under a canvas cover."""
    p = chassis(near, hurt, T)
    bed, cloth = srgb('#8c7b58') if not hurt else srgb('#5c5040'), srgb('#7e7657')
    p.block(-1.25, 1.25, -1.2, 3.75, 1.12, 1.26, bed, T['deck'], (2, 4, 1) if near else (1, 1, 1), True)
    for a in (-1, 1):
        p.block(a * 1.22 - 0.03, a * 1.22 + 0.03, -1.2, 3.75, 1.26, 1.85, bed, T['ribs'], (1, 4, 1) if near else (1, 1, 1))
    for s in (-1.2, 3.72):
        p.block(-1.25, 1.25, s, s + 0.05, 1.26, 1.85, bed, T['ribs'], (2, 1, 1) if near else (1, 1, 1))
    arch = lambda v: (1.24 * math.cos(math.pi * v) * (1 + 0.16 * abs(math.sin(2 * math.pi * v))) if 0 < v < 1 else 1.24 * (1 - 2 * v), 1.85 + 1.35 * max(0, math.sin(math.pi * v)) ** 0.42)
    sag = lambda u: 0.05 * abs(math.sin(u * 5 * math.pi))
    tear = dict(torn=[(0.5, 0.2, 3.1, 1.7), (-1.0, 2.6, 2.7, 1.2), (1.2, 2.4, 2.0, 0.8)], curl=0.3, grain=1.8) if hurt else {}
    k = (20, 14) if near else (2, 6)
    p.surface(lambda u, v: (arch(v)[0], -1.2 + 4.95 * (1 - u), arch(v)[1] - sag(u) * (near > 0)), *k, cloth, T['cloth'], 5 if near else 1, 7 if near else 3, **tear)
    for s, a in ((-1.2, 1), (3.75, -1)):
        if not (hurt and a < 0):
            p._add([(arch(v / 14)[0], s, arch(v / 14)[1]) for v in range(15)], [tuple(range(15))], cloth)
    if near:
        for i in range(6):
            q = [(arch(v / 10)[0] * 0.985, -1.17 + 4.89 * i / 5, arch(v / 10)[1] - 0.03 - (0.25 * (hurt and i in (2, 3)))) for v in range(11)]
            p.tube(q, 0.028, RUSTY if hurt else DARK, 4)
    if hurt:
        settle(p, 2.5)
        p.scrap(random.Random(21), 18 if near else 3, -3.5, 3.5, -5, 4.5, 0.8, [CHAR, bed, RUSTY], T['plate'], -0.02)
    return p, Burn((0, 0.5, 2.3, 3.4, 1), (0, -2.8, 1.8, 2.1, 0.8)) if hurt else None


def tanker(near, hurt, T):
    """With a tank for fuel."""
    p = chassis(near, hurt, T)
    c = srgb('#8c7b58') if not hurt else srgb('#5c5040')
    def oval(u, v):
        a = 2 * math.pi * v
        end = min(1, 0.72 + min(u, 1 - u) * 6) if 0 < u < 1 else 0.68
        x, z = math.sin(a), math.cos(a)
        r = (abs(x) ** 2.6 + abs(z) ** 2.6) ** (-1 / 2.6)
        dent = 0.35 * max(0, 1 - math.hypot((u - 0.6) * 5, (v - 0.12) * 7)) if hurt else 0
        return 1.2 * x * r * end * (1 - dent), 3.75 - 4.9 * u, 2.05 + 0.82 * z * r * end - dent * 0.5
    tear = dict(torn=[(0.9, 0.9, 2.6, 0.95), (-0.3, 2.6, 2.9, 0.7)], curl=0.3, grain=1.8) if hurt else {}
    fine = (24, 24, 6, 6) if near else (12, 10, 2, 2)
    place = lambda u: u if near else u * 0.6 if u < 0.09 else 1 - (1 - u) * 0.6 if u > 0.91 else u      # the coarse one keeps its round ends short
    p.surface(lambda u, v: oval(place(u), v), *fine[:2], c, T['plate'], *fine[2:], **tear)
    for s in (-1.15, 3.75):
        ring = [oval(1 if s < 0 else 0, v / 16) for v in range(16)]
        p._add(ring, [tuple(range(16))], c)
    for s in (-0.5, 1.3, 3.1):
        p.block(-0.75, 0.75, s - 0.1, s + 0.1, 1.05, 1.35, BLACK)
    at = len(p.v)
    p.block(-0.42, 0.42, -0.7, 3.3, 2.86, 2.91, DARK, T['deck'], (1, 8 if near else 3, 1))
    for s in (0, 1.4, 2.8):
        p.drum(0, s, 2.9, 3.05, 0.3, 12 if near else 5, STEEL)
    if hurt:                                               # the walkway sags with the tank
        p.moved(lambda x, s, z: (x, s, z - 0.5 * math.exp(-((s - 0.8) / 0.8) ** 2)), at)
    if near:
        for a in (-1, 1):
            p.bar((a * 0.28, 3.86, 0.9), (a * 0.28, 3.78, 2.95), 0.04, DARK)
            p.tube([(a * 1.1, -0.9, 1.55), (a * 1.07, 1.3, 1.5), (a * 1.1, 3.5, 1.55)], 0.06, BLACK, 6)
        for k in range(7):
            p.bar((-0.28, 3.85, 1.0 + k * 0.29), (0.28, 3.85, 1.0 + k * 0.29), 0.035, DARK)
        p.block(-0.6, 0.6, 3.6, 3.95, 0.75, 1.15, STEEL, T['louvre'], bottom=True)
    if hurt:
        settle(p, -2.5)
        p.scrap(random.Random(22), 18 if near else 3, -3.5, 3.5, -5, 5, 0.8, [CHAR, c, RUSTY], T['plate'], -0.02)
    return p, Burn((0.5, 1.2, 2.5, 3.4, 1), (0, -2.8, 1.5, 2.0, 0.75), (0, 1, 0.5, 3, 0.8)) if hurt else None


# ------------------------------------------------------------------------------------------------ ship
def ship(near, hurt, T):
    """A small old freighter, 76 m long, without a crew; the origin amidships on the waterline."""
    p, L, B, D = Part(), 38.0, 6.1, 4.2
    sheer = lambda s: 3.0 + 2.5 * max(0, (-s - 18) / 20) ** 1.7 + 0.7 * max(0, (s - 20) / 18) ** 2

    def half(s, z):                                        # half the breadth at a place along and up
        top = sheer(s)
        t = max(0.0, min(1.0, (z + D) / (top + D)))
        stem = -L + 4.2 * (1 - t) ** 1.2                    # the bow rakes forward
        fore = max(0.0, min(1.0, (s - stem) / (15 - 5 * t)))
        aft = max(0.0, min(1.0, (L - s + 2.2 * t) / (11 - 5 * t)))
        bilge = min(1.0, (t * (top + D) / 1.7)) ** 0.45
        return B * math.sin(fore * math.pi / 2) ** (0.95 - 0.3 * t) * math.sin(aft * math.pi / 2) ** 0.55 * bilge * (1 - (1 - min(1, t * 1.25)) * max(0, min(1, (s - 22) / 14)))
    red, hull = srgb('#6e3a30'), srgb('#39505e')
    nu, holes = (64 if near else 28 if hurt else 14), [(6.2, -8, 1.9, 3.3)] if hurt else None
    side = [-D, -D + 0.25, -D + 1.1, -1.6, 0.35] + ([1.3, 2.2] if near else []) + [None]     # (None: the edge of the bulwark)
    along = lambda u: -L + 2 * L * u

    def rib(u, z):                                         # a point of the hull; the ribs crowd up behind the raked stem
        top = sheer(along(u))
        z = top if z is None else z
        s = along(u) + 4.2 * max(0, 1 - (z + D) / (top + D)) ** 1.2 * (1 - u)
        return half(s, z) if 0 < u else 0.0, s, z

    def inside(u, z):                                      # the same on the flat pieces that are drawn
        q = [rib(u, k) for k in side]
        lo, hi = next(((m, n) for m, n in zip(q, q[1:]) if n[2] >= z), q[-2:])
        k = (z - lo[2]) / (hi[2] - lo[2])
        return tuple(m + (n - m) * k for m, n in zip(lo, hi))
    for a in (-1, 1):
        for lo, hi in zip(side, side[1:]):
            tear = dict(torn=holes, curl=0.5, grain=0.9) if hurt and a > 0 and (hi is None or hi > -1.7) else {}
            m = 2 if tear else 1

            def skin(u, v):
                u = u if a < 0 else 1 - u
                (x0, s0, z0), (x1, s1, z1) = rib(u, lo), rib(u, hi)
                return a * (x0 + (x1 - x0) * v), s0 + (s1 - s0) * v, z0 + (z1 - z0) * v
            p.surface(skin, nu * (2 if tear and near else 1), m, red if hi and hi <= 0.36 else hull, T['plate'], 4 if near else 1, m, **tear)
    for lo, hi in zip(side, side[1:]):
        (x0, _, z0), (x1, _, z1) = rib(1, lo), rib(1, hi)
        p.sheet((-x0, L, z0), (x0, L, z0), (x1, L, z1), (-x1, L, z1), 2, 1, red if hi and hi <= 0.36 else hull)
    wide = lambda s: max(0.02, half(s, sheer(s)))
    deck = srgb('#7c4b3b')
    dz = lambda s: sheer(s) - (0.9 if near else 0.5)
    rows = []
    for i in range(nu + 1):
        x, s, z = inside(i / nu, dz(along(i / nu)))
        x = max(0, x * 0.985 - 0.06)
        s += 0.35 if not i else 0                          # (the stem itself is plating)
        rows.append([(k, s, z) for k in (-x, -min(4, x * 0.66), 0, min(4, x * 0.66), x)])
    open_ = lambda i, j: hurt and j in (1, 2) and rows[i][0][1] > -7.1 and rows[i + 1][0][1] < 5.1      # the burnt hold has no deck over it
    u, v, w, h = T['deck']
    at = [(i, j) for i in range(nu) for j in range(4) if not open_(i, j)]
    p._add([q for row in rows for q in row], [(i * 5 + j, i * 5 + j + 1, i * 5 + j + 6, i * 5 + j + 5) for i, j in at], deck,
           [[(u + w * (i % 4 + a) / 4, v + h * (j + b) / 4) for a, b in ((0, 0), (0, 1), (1, 1), (1, 0))] for i, j in at])
    # holds
    f = 2.1
    for s0, s1 in ((-22, -10), (-7, 5), (8, 18)):
        broken = hurt and s0 == -7
        for a in (-1, 1):
            p.block(a * 4.0 - 0.1, a * 4.0 + 0.1, s0, s1, f, f + 1.5, hull, T['ribs'], (1, 6, 1) if near else (1, 1, 1))
        for s in (s0, s1):
            p.block(-4, 4, s - 0.1, s + 0.1, f, f + 1.5, hull, T['ribs'], (4, 1, 1) if near else (1, 1, 1))
        n = 5 if near or broken else 1
        for i in range(n):
            q, r = s0 + (s1 - s0) * i / n, s0 + (s1 - s0) * (i + 1) / n
            at = len(p.v)
            p.block(-4.15, 4.15, q + 0.03, r - 0.03, f + 1.5, f + 1.85, srgb('#8b8f86'), T['plate'], (3, 1, 1) if near else (1, 1, 1), True)
            if broken and i in (1, 2, 3):
                p.moved(lean(roll=(38, -24, 61)[i - 1], pitch=(18, -33, 9)[i - 1], turn=(12, 40, -20)[i - 1], at=(0, (q + r) / 2, f + 1.6), to=((0.3, 0.1, 1.3)[i - 1], (q + r) / 2, f + (0.75, 0.5, 1.8)[i - 1])), at)
        if broken:
            p.block(-5.4, 5.4, s0 - 0.6, s1 + 0.6, f - 1.9, f - 1.8, CHAR, T['plate'], (3, 4, 1))
    # the house aft
    paint = srgb('#cfcfc4')
    for z0, z1, x, s0, s1 in ((2.1, 5.0, 5.2, 21, 33), (5.0, 7.6, 4.7, 21.6, 32), (7.6, 10.2, 4.3, 22, 29.5)):
        p.block(-x, x, s0, s1, z0, z1, paint, T['plate'], (4, 5, 1) if near else (2, 3, 1) if hurt else (1, 1, 1))
        p.block(-x - 0.35, x + 0.35, s0 - 0.35, s1 + 0.5, z1, z1 + 0.14, srgb('#69706c'), T['deck'], (2, 2, 1) if near else (1, 1, 1), True)
        if near:
            if z1 < 10:
                p.rail([(-x - 0.3, s1 + 0.4, z1 + 0.14), (-x - 0.3, s0 + 1, z1 + 0.14)], 1.0, paint, 1.8, 0.025)
                p.rail([(x + 0.3, s1 + 0.4, z1 + 0.14), (x + 0.3, s0 + 1, z1 + 0.14)], 1.0, paint, 1.8, 0.025)
                p.rail([(-x - 0.3, s1 + 0.4, z1 + 0.14), (x + 0.3, s1 + 0.4, z1 + 0.14)], 1.0, paint, 1.8, 0.025)
                for a in (-1, 1):
                    for s in np.arange(s0 + 1.5, s1 - 1, 2.4):
                        o = a * x
                        p.turned(Part().revolve([(-0.03, 0.27, DARK), (0.03, 0.27, GLASS)], 10).moved(lambda u, v, w, s=s, o=o, z0=z0: (u - s, v + o, w + z0 + 1.65)), 'x')
            else:
                glass = CHAR if hurt else GLASS
                for i in range(6):
                    p.block(-x + 0.25 + i * (2 * x - 0.5) / 6 + 0.1, -x + 0.25 + (i + 1) * (2 * x - 0.5) / 6 - 0.1, s0 - 0.03, s0 + 0.03, z0 + 1.15, z0 + 2.1, glass)
                for a in (-1, 1):
                    for i in range(3):
                        p.block(a * x - 0.03, a * x + 0.03, s0 + 0.3 + i * 1.4, s0 + 1.5 + i * 1.4, z0 + 1.15, z0 + 2.1, glass)
        else:
            if z1 > 10:
                p.block(-x + 0.3, x - 0.3, s0 - 0.04, s0, z0 + 1.15, z0 + 2.1, GLASS)
    p.loft([(28.5, [(-1.2, 7.6), (1.2, 7.6), (1.0, 12.6), (-1.0, 12.6)]), (31.3, [(-1.2, 7.6), (1.2, 7.6), (1.0, 12.9), (-1.0, 12.9)])], srgb('#a8552f'))
    p.block(-1.02, 1.02, 28.45, 31.35, 12.0, 12.95, BLACK)
    start = len(p.v)                                       # the mast on the house
    p.drum(0, 25, 10.2, 17.0, 0.16, 8, paint, 0.09)
    p.bar((-1.6, 25, 14.5), (1.6, 25, 14.5), 0.12, paint)
    if near:
        p.block(-1.3, 1.3, 24.6, 24.8, 13.1, 13.3, paint, bottom=True)
        p.bar((0, 25, 13.2), (0, 24.3, 13.2), 0.14, paint)
        for a in (-1, 1):
            p.tube([(a * 1.5, 25, 14.5), (a * 3.9, 28.5, 10.3)], 0.02, BLACK, 3)
    if hurt:
        p.moved(lean(roll=52, pitch=12, at=(0, 25, 10.3)), start)
    for s, n in ((-25, 1), (-8.5, 2), (6.5, 3)):                  # masts and booms of the holds
        at = len(p.v)
        p.drum(0, s, 2.1, 13.5, 0.34, 10 if near else 5, srgb('#c2a35a'), 0.2)
        for a in (-1, 1):
            if near or a > 0:
                p.bar((a * 0.4, s + 0.4, 4.4), (a * 1.6, s + 9.0, 8.2), 0.2, srgb('#c2a35a'))
            if near:
                p.tube([(0, s, 13.3), (a * 1.6, s + 9.0, 8.3)], 0.025, BLACK, 3)
        if hurt and n == 2:
            p.moved(lean(roll=-35, pitch=20, at=(0, s, 2.1)), at)
    if near:
        for a in (-1, 1):
            # what stands along the sides
            line = [(a * max(0.02, rib(i / nu, None)[0] - 0.03), *rib(i / nu, None)[1:]) for i in range(nu + 1)]
            gone = [hurt and a > 0 and math.dist(q, holes[0][:3]) < holes[0][3] + 0.6 for q in line]      # (no rail across the hole)
            for lost, piece in itertools.groupby(zip(gone, line), lambda q: q[0]):
                piece = [q for _, q in piece]
                if not lost and len(piece) > 1:
                    p.tube(piece, 0.09, hull, 4)
            for s in (-32, -28.5, 19.6, 35.5):
                for d in (-0.35, 0.35):
                    p.drum(a * (wide(s) - 0.9), s + d, dz(s), dz(s) + 0.65, 0.16, 8, BLACK)
            boat = Part().revolve([(-3.2, 0.05, ORANGE), (-2.6, 0.65, ORANGE), (-1.2, 1.0, ORANGE), (1.4, 1.0, ORANGE), (2.6, 0.7, ORANGE), (3.1, 0.1, ORANGE)], 12)
            if not (hurt and a > 0):
                p.add(boat.moved(lambda x, s, z: (x * 0.8, s, z * 0.9)), a * 5.65, 27, 6.6)
            for s in (25, 29):
                p.tube([(a * 4.6, s, 5.1), (a * 4.75, s, 8.0), (a * 5.65, s, 8.5), (a * 5.65, s, 7.4)], 0.09, paint, 5)
            o = a * (half(-33.5, 3.2) + 0.02)
            p.block(o - 0.15, o + 0.15, -33.9, -33.1, 2.6, 3.9, BLACK, bottom=True)
        p.block(-1.2, 1.2, -31.6, -30, dz(-31), dz(-31) + 1.0, DARK, T['plate'])
        p.turned(Part().revolve([(-1.7, 0.45, DARK), (1.7, 0.45, DARK)], 12).moved(lambda x, s, z: (x + 30.8, s, z + dz(-31) + 1.0)), 'x')
    if not hurt:
        return p, None
    p.scrap(random.Random(31), 34 if near else 5, -4, 5, -16, 20, 1.8, [CHAR, RUSTY, hull], T['plate'], f + 0.05)
    # it lies over to the holed side and deep by the bow
    p.moved(lambda x, s, z: (lambda q: (q[0], q[1], q[2] - 0.35))(lean(roll=5, pitch=1.2)(x, s, z)))
    return p, Burn((4, -4, 2.5, 9, 1), (6, -8, 0, 5, 1), (2, 23, 8, 6.5, 0.95), (0, 12, 3, 8, 0.7))


# ------------------------------------------------------------------------------------------------ target drone
def drone(near, hurt, T):
    """A small jet without a pilot, made to be a target: orange, 5.6 m long; the origin in its middle."""
    p, seg = Part(), 24 if near else 8
    tail = [(1.2, 0.27, ORANGE), (2.3, 0.22, ORANGE), (2.62, 0.17, DARK), (2.5, 0.12, BLACK), (2.2, 0.02, BLACK)]
    p.revolve([(-2.8, 0.0, BLACK), (-2.72, 0.06, BLACK), (-2.5, 0.13, WHITE_), (-2.1, 0.21, WHITE_), (-1.5, 0.27, ORANGE), (-0.4, 0.29, ORANGE), (0.1, 0.29, WHITE_), (0.45, 0.285, ORANGE)] + tail, seg)
    wing = lambda span: [(-0.25, 0.2), (0.62, span), (1.0, span), (0.75, 0.2)]
    p.blade(90 if not hurt else 93, wing(1.75), 0.085, ORANGE, 0.03, 0.035)
    p.blade(270, wing(1.75) if not hurt else [(-0.25, 0.2), (0.02, 0.68), (0.18, 0.60), (0.31, 0.82), (0.5, 0.7), (0.75, 0.2)], 0.085, ORANGE, 0.02, 0.05)
    p.blade(0, [(1.55, 0.18), (2.2, 0.95), (2.62, 0.95), (2.45, 0.18)], 0.05, WHITE_, 0.02, 0.03)
    for a in (105, 255):
        p.blade(a, [(1.75, 0.18), (2.25, 0.85), (2.6, 0.85), (2.45, 0.18)] if not (hurt and a == 255) else [(1.75, 0.18), (1.95, 0.45), (2.3, 0.38), (2.45, 0.18)], 0.045, WHITE_, 0.02, 0.03)
    # the intake below
    lip = lambda s, w, h, z: (s, [(-w, z), (w, z), (w * 0.8, z - h), (-w * 0.8, z - h)])
    p.loft([lip(0.1, 0.17, 0.22, -0.22), lip(0.9, 0.17, 0.2, -0.2), lip(1.7, 0.08, 0.04, -0.2)], ORANGE)
    p.sheet((-0.13, 0.095, -0.41), (0.13, 0.095, -0.41), (0.15, 0.095, -0.25), (-0.15, 0.095, -0.25), 1, 1, BLACK)
    if near:
        for s in (-1.48, -0.38, 0.47, 1.22):
            p.revolve([(s, 0.2745 if s < -1 else 0.2925 if s < 0 else 0.2875 if s < 1 else 0.2725, DARK), (s + 0.012, 0.2745 if s < -1 else 0.2925 if s < 0 else 0.2875 if s < 1 else 0.2725, DARK)], seg)
        for a in (1,) if hurt else (-1, 1):                 # pods with smoke at the tips
            p.add(Part().revolve([(0.2, 0.0, WHITE_), (0.35, 0.05, WHITE_), (1.2, 0.055, WHITE_), (1.3, 0.03, DARK)], 10), a * 1.77, 0, -0.09 if hurt else 0)
        p.tube([(0, -2.78, 0), (0, -3.05, 0)], 0.012, STEEL, 5)
        p.stub(0, -0.1, 0.27, 0.36, 0.05, DARK)
        p.block(-0.012, 0.012, -0.9, -0.7, 0.27, 0.47, DARK)
    if not hurt:
        return p, None
    p.scrap(random.Random(41), 5 if near else 0, -0.25, -0.15, 0.1, 0.5, 0.25, [CHAR, ORANGE], None, 0.0)
    return p, Burn((-0.4, 0.3, 0, 0.75, 1), (0.1, 1.9, 0.1, 0.8, 0.9), (-0.3, 2.3, 0, 0.5, 0.8))


# ------------------------------------------------------------------------------------------------ platform
DECK = 12.0


def platform(near, hurt, T):
    """A floating platform for the things of the land: a flat deck 76 m wide and 130 m long on eight columns; its pontoons are under water."""
    p, W, L = Part(), 38.0, 65.0
    steel, side, band = srgb('#9a9d98'), srgb('#5d6a70'), srgb('#6e3a30')
    p.block(-W, W, -L, L, DECK - 2.2, DECK, side, T['ribs'], (8, 13, 1) if near else (3, 5, 1), True, top=False)
    p.sheet((-W, L, DECK), (W, L, DECK), (W, -L, DECK), (-W, -L, DECK), 8 if near else 4, 13 if near else 7, steel, T['deck'])
    for a in (-1, 1):
        x = a * 26
        for s in (-50, -17, 17, 50):
            p.drum(x, s, -3, 1.2, 5.0, 16 if near else 8, band)
            p.drum(x, s, 1.2, DECK - 2.2, 5.0, 16 if near else 8, side)
            if near:
                p.drum(x, s, DECK - 3.6, DECK - 2.2, 5.0, 16, side, 7.0)
                ring = [(x + 5.3 * math.cos(k * math.pi / 6), s + 5.3 * math.sin(k * math.pi / 6)) for k in range(13)]
                for h in (4.7, 5.2):
                    p.tube([(*q, h) for q in ring], 0.05, YELLOW, 3)
                for q in ring[:12:2]:
                    p.bar((*q, 4.2), (*q, 5.2), 0.08, YELLOW)
                p.drum(x, s, 4.05, 4.2, 5.7, 16, DARK)
        for s in (-50, -17, 17):                           # bracing along the sides
            p.bar((x, s + 4, 2.2), (x, s + 29, DECK - 2.6), 1.1, side)
            if near:
                p.bar((x, s + 4, DECK - 2.6), (x, s + 29, 2.2), 1.1, side)
    for s in (-50, -17, 17, 50):                           # and across
        p.bar((-22, s, 3.0), (22, s, 3.0), 1.3, side)
        if near:
            p.bar((-22, s, 3.4), (0, s, DECK - 2.4), 0.9, side)
            p.bar((22, s, 3.4), (0, s, DECK - 2.4), 0.9, side)
    edge = [(-W + 0.3, -L + 0.3), (W - 0.3, -L + 0.3), (W - 0.3, L - 0.3), (-W + 0.3, L - 0.3), (-W + 0.3, -L + 0.3)]
    for (x0, s0), (x1, s1) in zip(edge, edge[1:]):
        p.bar((x0, s0, DECK + 0.15), (x1, s1, DECK + 0.15), 0.3, YELLOW)
        if near:
            p.rail([(x0, s0, DECK + 0.3), (x1, s1, DECK + 0.3)], 1.0, YELLOW, 6, 0.04)
    # a crane on a post at the corner, its boom laid along the side
    p.drum(34.5, 58, DECK, DECK + 7, 1.1, 14 if near else 6, WHITE_)
    p.block(32.7, 36.3, 56.4, 60.6, DECK + 7, DECK + 9.6, YELLOW, T['plate'], (2, 2, 1) if near else (1, 1, 1), True)
    for a in (-1, 1) if near else (0,):
        p.bar((34.5 + a * 0.8, 56.6, DECK + 8.2), (34.5 + a * 0.3, 27, DECK + 10.4), 0.35 if near else 0.9, YELLOW)
    if near:
        for k in range(10):
            s, t = 56.6 - 29.6 * k / 10, k / 10
            p.bar((34.5 - 0.8 + 0.5 * t, s, DECK + 8.2 + 2.2 * t), (34.5 + 0.8 - 0.5 * t, s - 2.9, DECK + 8.4 + 2.2 * t), 0.14, YELLOW)
        p.tube([(34.5, 58, DECK + 12.2), (34.5, 27.2, DECK + 10.5)], 0.05, BLACK, 4)
        p.bar((34.5, 58, DECK + 9.6), (34.5, 58, DECK + 12.3), 0.3, YELLOW)
        p.tube([(34.5, 27.3, DECK + 10.3), (34.5, 27.3, DECK + 4)], 0.04, BLACK, 4)
        p.block(34.2, 34.8, 27.0, 27.6, DECK + 3.3, DECK + 4, RED, bottom=True)
        for a in (-1, 1):                                  # ladders down to the water, lamps at the corners
            for s in (-4, -3.2):
                p.bar((a * 37, s, -1), (a * 37, s, DECK - 2), 0.1, YELLOW)
            for k in range(13):
                p.bar((a * 37, -4, 0.3 + k * 0.75), (a * 37, -3.2, 0.3 + k * 0.75), 0.06, YELLOW)
            for s in (-64, 64):
                if not (a > 0 and s > 0):
                    p.drum(a * 37.2, s, DECK, DECK + 6, 0.12, 8, STEEL, 0.07)
                    p.block(a * 37.2 - 0.3, a * 37.2 + 0.3, s - 0.2, s + 0.2, DECK + 6, DECK + 6.3, DARK, bottom=True)
    return p, None


# (their sizes: src/targets/index.js, which tests/targets.test.mjs compares with the file)
TARGETS = {'hangar': hangar, 'radar': radar, 'fuel': fuel, 'truck': truck, 'tanker': tanker, 'ship': ship, 'drone': drone, 'platform': platform}
WHOLE_ONLY = ('platform',)
