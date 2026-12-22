"""Façades of the Türkiye map that the İstanbul atlas lacks, drawn with ../../../../blender/exp_ist_atlas/istlib.py.

Appended behind the 35 shared layers: finished tiles (İstanbul's too) store layer numbers, so never insert or reorder.
Everything is procedural; proportions are read off openly licensed photographs (renders/sehir/referans, not in git).
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[4] / 'blender/exp_ist_atlas'))
from istlib import C, M                                                                          # noqa: E402
from cells import ALU, ALU_DK, MARBLE, PVC, WOOD_W, IRON, apt6090, concrete, plaster, railing, stone_blocks   # noqa: E402


def ashlar(cv):
    """Castle and city walls: uneven courses of weathered stone with reused marble blocks, dark joints, no windows."""
    pat, bump = cv.bricks(.85, .42, (176, 160, 134), (112, 100, 84), var=.13, mw=.03, seed=701, depth=.03, hue=.02)
    rng = np.random.default_rng(702)
    pat = pat * (1 + .11*cv.fbm(1.6, 703, 4) + .05*cv.fbm(.2, 704, 3))[..., None]
    low = np.clip(1 - cv.z/cv.H, 0, 1)[:, None, None]
    pat = pat * (1 - .08*low)
    cv.fill(M(None, tint=.9, rough=.93, pat=pat.astype(np.float32), bump=bump, noise=0., streak=.2, nseed=705))
    pale = M((222, 214, 196), tint=.6, rough=.8, noise=.08, nseed=706)
    for _ in range(9):                                   # spolia
        x, z = rng.uniform(0, cv.W), rng.integers(0, int(cv.H/.42))*.42
        cv.rect(x, x+rng.uniform(.5, 1.5), z+.03, z+.40, pale, .01)
    hole = M((52, 44, 36), rough=1., noise=.1)
    for _ in range(7):
        x, z = rng.uniform(0, cv.W), rng.uniform(0, cv.H)
        cv.rect(x, x+.14, z, z+.14, hole, -.12)


def stone_house(cv):
    """Cut limestone houses (Mardin, Urfa, Antep, Kayseri, Kapadokya, Kyrenia): pale blocks, arched windows in pairs."""
    W, H = cv.W, cv.H
    wall = stone_blocks(cv, (226, 208, 172), .55, .3, tint=.85, var=.05, seed=711)
    trim = M((240, 228, 200), tint=.7, rough=.8, noise=.04, nseed=712, streak=.08)
    fh = H/2
    cv.fill(wall)
    for f in range(2):
        z0 = f*fh
        cv.rect(0, W, z0, z0+.18, trim, .08)
        for x0, w in ((.8, .95), (2.05, .95), (5.1, 1.05)):
            z1, r = z0+(3.05 if f else 2.9), w/2
            low = z0+.95 if (f or x0 < 5) else z0+.18
            arch = lambda X, Z, r=r, h=z1-low-w/2: (Z < h) | ((X-r)**2 + (Z-h)**2 < r*r)
            cv.rect(x0-.14, x0+w+.14, low-.05, z1+.14, trim, .05, mask=lambda X, Z, a=arch: a(X-.14, Z-.05) | (Z < .05))
            cv.window(x0, x0+w, low, z1, wall, WOOD_W if x0 < 5 else IRON, mull=(2, 2), fw=.05, depth=.28, reveal=trim,
                      shutter=0, mask=arch)
        if f:
            cv.rect(4.5, 7.1, z0+.0, z0+.16, trim, .8)   # stone balcony on corbels
            railing(cv, 4.55, 7.05, z0+.16, z0+1.0, IRON, .78, step=.12, bar=.02)


def ottoman_house(cv):
    """White lime-washed timber house (Safranbolu, Beypazarı, Amasya, the citadel of Ankara): dark frames, jettied upper floor."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (240, 236, 226), tint=.8, seed=721, streak=.12, dirt=.07)
    wood = M((92, 62, 42), tint=.15, rough=.85, noise=.12, nsc=.08, nseed=722, streak=.1)
    base = stone_blocks(cv, (168, 156, 138), .5, .28, tint=.4, var=.1, seed=723)
    fh = H/2
    cv.fill(wall)
    cv.rect(0, W, 0, .7, base, .04)
    cv.rect(0, W, fh, H, wall, .5)                       # jetty over the whole front
    cv.rect(0, W, fh-.02, fh+.16, wood, .54)
    cv.rect(0, W, H-.2, H, wood, .52)
    for k in range(6):
        x = .3+k*W/6
        cv.rect(x-.05, x+.05, fh-.5, fh, wood, .25)
    for f in range(2):
        z0, n = f*fh, 6 if f else 3
        for k in range(n):
            w = .72
            x0 = (k+.5)*W/n-w/2
            zz0, zz1 = z0+(.75 if f else 1.15), z0+(2.6 if f else 2.45)
            cv.rect(x0-.1, x0+w+.1, zz0-.1, zz1+.1, wood, .55 if f else .04)
            cv.window(x0, x0+w, zz0, zz1, wood, WOOD_W, mull=(2, 3), fw=.045, depth=-.5 if f else .06, shutter=0)
    for x in (0., W/2):
        cv.rect(x-.08, x+.08, fh, H, wood, .54)


def tower_res(cv):
    """New residential towers (Bayraklı, Çankaya, İncek): white slab edges, green-blue glazing, a glass-railed balcony bay."""
    W, H = cv.W, cv.H
    slab = M((236, 236, 232), tint=.95, rough=.55, noise=.02, nseed=731, streak=.04)
    pier = M((214, 212, 206), tint=.95, rough=.6, noise=.03, nseed=732, streak=.06)
    rgl = M((150, 190, 196), rough=.05, alpha=.4)
    fh = H/2
    cv.fill(pier)
    for f in range(2):
        z0 = f*fh
        for x0, x1, n in ((.5, 3.4, 3), (4.3, 7.6, 3)):
            cv.window(x0, x1, z0+.35, z0+fh-.05, pier, ALU_DK, kind='office', mull=(n, 1), fw=.05, depth=.14 if x0 < 4 else .7,
                      gcol=(76, 116, 124), transom=.8)
        cv.rect(0, W, z0, z0+.3, slab, .1)
        cv.rect(4.2, 7.7, z0, z0+.24, slab, 1.2)
        cv.rect(4.22, 7.68, z0+.24, z0+1.2, rgl, 1.18)
        cv.rect(4.22, 7.68, z0+1.16, z0+1.2, ALU, 1.19)


def tower_office(cv):
    """Light office tower: full-height white piers, dark glass between them, thin spandrels."""
    W, H = cv.W, cv.H
    pier = M((228, 228, 224), tint=.95, rough=.5, noise=.02, nseed=741, streak=.05)
    span = M((58, 64, 70), rough=.3, metal=.5, noise=.02)
    fh = H/2
    cv.fill(span, -.2)
    for f in range(2):
        z0 = f*fh
        for k in range(4):
            cv.glass(k*W/4, (k+1)*W/4, z0+.95, z0+fh, 'office', -.18, gcol=(62, 88, 104))
    for k in range(4):
        x = (k+.5)*W/4
        cv.rect(x-.27, x+.27, 0, H, pier, .3)


def panel(cv):
    """Clean white panels for ships, stadium roofs, tanks and halls: takes any colour, no windows, no pipes."""
    pat = np.full((cv.N, cv.N, 3), .86, np.float32)
    joint = (np.minimum(cv.x % 2., 2-cv.x % 2.)[None, :] < .02) | (np.minimum(cv.z % 1., 1-cv.z % 1.)[:, None] < .02)
    pat = np.where(joint[..., None], pat*.86, pat)*(1+.02*cv.fbm(2., 751, 3))[..., None]
    cv.fill(M(None, tint=1., rough=.55, pat=pat.astype(np.float32), bump=np.where(joint, -.01, 0.).astype(np.float32), noise=0.))


APT_TINT = .8


def apartment(v):
    """The 1960–90 apartment blocks of ../../../../blender/exp_ist_atlas/cells.py with walls that take the building's colour."""
    def draw(cv):
        apt6090(cv, v)
        plain = (cv.win == 0) & (cv.metal == 0) & (cv.alb.mean(-1) > .42)
        cv.tint[plain] = np.maximum(cv.tint[plain], APT_TINT)
    return draw


# name, kind, W, H (metres per repeat), storeys, painter
LAYERS = [
    ('apt_open', 'facade', 7.6, 6.2, 2, apartment(0)),
    ('apt_closed', 'facade', 7.6, 6.2, 2, apartment(1)),
    ('apt_band', 'facade', 7.6, 6.2, 2, apartment(2)),
    ('ashlar', 'facade', 8., 8., 0, ashlar),
    ('stone_house', 'facade', 7.6, 7., 2, stone_house),
    ('ottoman_house', 'facade', 7.6, 6.4, 2, ottoman_house),
    ('tower_res', 'facade', 8., 6.6, 2, tower_res),
    ('tower_office', 'facade', 6., 7.6, 2, tower_office),
    ('panel', 'facade', 8., 8., 0, panel),
]
