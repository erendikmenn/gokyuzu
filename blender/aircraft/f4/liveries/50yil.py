"""77-0303 for the 50 years of the Phantom in Turkey (2024): black, the flag over back and inner wings with torn edges.

References: F-4E Terminator 77-0303.jpg (Wikimedia Commons, Gerard van der Schaaf, CC BY 4.0): right side, fin, tank lettering
(traced by trace.py). The plan of the flag, the left side and the belly were measured on photographs that were only looked at
and are drawn here from scratch; the emblem and the cat on the left side of the fin are simplified.
"""
import numpy as np
from PIL import Image, ImageDraw

import markings as M

META = {'name': '50. Yıl', 'swatch': ['#c51d2b', '#17171a'], 'hide': ['strip_fin', 'centre_tank', 'pod']}
BLACK, RED, WHITE = '#17171a', '#c01c29', '#e6e6e4'
COND = '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf'


def flag(T, col):
    s, z, y, ay = T.s, T.z, T.y, np.abs(T.y)
    body = T.fus & T.skin & (z > 1.70) & (T.nz > -.25) & ~T.on('gun_fairing')
    red = np.zeros(T.M, np.float32)
    for sd, front, rear in ((-1, [(1.55, 7.5), (2.2, 6.55), (2.72, 5.85), (3.05, 5.45), (3.5, 5.3)], [(1.55, 12.9), (2.3, 14.0), (2.8, 14.9), (3.2, 15.6), (3.6, 15.7)]),
                            (1, [(1.55, 7.2), (2.2, 6.8), (2.72, 6.40), (3.05, 6.0), (3.5, 5.6)], [(1.55, 12.9), (2.3, 14.0), (2.8, 14.9), (3.2, 15.6), (3.6, 15.7)])):
        a, b = M.torn([(q, p) for p, q in front], .10, .13, 5 + sd), M.torn([(q, p) for p, q in rear], .22, .15, 9 + sd)
        red += M.area(T, np.concatenate([a, b[::-1]]), s, z) * body * (y * sd >= 0)
        edge = {1: [(8.0, 2.45), (8.35, 2.6), (9.5, 3.0), (11.0, 3.0), (12.0, 3.38), (12.4, 2.9), (13.3, 2.44)],
                -1: [(7.9, 2.3), (8.2, 2.38), (8.8, 2.84), (10.54, 3.48), (11.5, 3.1), (13.3, 2.59)]}[sd]
        e = M.torn(edge, .24, .2, 21 + sd)
        red += M.area(T, [(6.5, .5)] + list(e) + [(13.4, .5)], s, y * sd) * (T.wing & T.skin & (T.nz > .0))
    red = np.clip(np.maximum(red, (T.on('canopy_rear', 'canopy_aft') & T.paint).astype(np.float32)), 0, 1)
    T.put(col, RED, red)
    outer = [(7.72, 0), (7.72, .6), (7.76, 1.2), (7.92, 1.75), (8.45, 2.10), (9.0, 2.28), (9.5, 2.31), (10.1, 2.22), (10.7, 1.90), (11.19, 1.42)]
    inner = [(10.7, 1.62), (10.2, 1.72), (9.75, 1.68), (9.35, 1.45), (9.1, 1.1), (8.97, .6), (8.95, 0)]
    moon = outer + inner
    flank = T.fus & (np.abs(T.ny) > .72) & (ay > .95)
    w = np.where(flank, T.s01(7.775, 7.785, s) * T.s01(8.845, 8.835, s), M.area(T, moon + [(p, -.05) for p, q in (inner[-1], outer[0])], s, ay))
    w = np.maximum(w, M.area(T, M.star(12.72, 0, .88, np.pi), s, y))
    T.put(col, WHITE, w * red)


def spook(h=1300):
    """The Spook seen from below, hat towards the nose: white with a dark red cape, II on the chest."""
    k = h / 3.7
    im = Image.new('RGBA', (int(3.0 * k), h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    P = lambda pts: [((x + 1.5) * k, y * k) for x, y in pts]
    w, b, r = (230, 230, 228, 255), (23, 23, 26, 255), (110, 22, 30, 255)
    d.polygon(P(M.smooth([(-.45, 1.15), (.45, 1.15), (.95, 1.9), (1.30, 2.75), (.75, 2.62), (.35, 2.95), (-.2, 2.70), (-.75, 2.98), (-1.30, 2.70), (-.95, 1.9)])), fill=r)
    d.polygon(P(M.smooth([(-.36, .62), (-.30, .12), (-.05, .03), (.12, .12), (.30, .05), (.40, .62)])), fill=w)                  # crown
    d.polygon(P(M.smooth([(-1.20, .72), (-.5, .60), (.5, .60), (1.20, .66), (.55, .86), (0, .90), (-.6, .88)])), fill=w)          # brim
    d.line(P([(-.36, .60), (.40, .58)]), fill=b, width=int(.05 * k))
    d.polygon(P(M.smooth([(-.42, .93), (0, .96), (.42, .92), (.36, 1.22), (0, 1.34), (-.36, 1.24)])), fill=b, outline=w)
    for x in (-.17, .15):
        d.ellipse(P([(x - .10, .98), (x + .10, 1.17)]), fill=w)
        d.ellipse(P([(x - .02, 1.05), (x + .05, 1.13)]), fill=b)
    d.polygon(P(M.smooth([(-.44, 1.32), (.44, 1.30), (.62, 2.1), (.66, 2.72), (0, 2.80), (-.66, 2.74), (-.60, 2.1)])), fill=w)    # coat
    for sd in (-1, 1):
        d.line(P([(sd * .45, 1.48), (sd * .86, 1.95), (sd * .62, 2.32)]), fill=w, width=int(.21 * k), joint='curve')
        d.ellipse(P([(sd * .62 - .17, 2.18), (sd * .62 + .17, 2.50)]), fill=w, outline=b, width=int(.03 * k))
        d.line(P([(sd * .24, 2.76), (sd * .27, 3.25)]), fill=w, width=int(.19 * k))
        d.ellipse(P([(sd * .42 - .36, 3.18), (sd * .42 + .34, 3.58)]), fill=w)
        d.line(P([(sd * .42 - .30, 3.47), (sd * .42 + .28, 3.47)]), fill=b, width=int(.035 * k))
        d.line(P([(sd * .11, 1.66), (sd * .11, 2.22)]), fill=b, width=int(.10 * k))
    for y in (1.62, 2.26):
        d.line(P([(-.25, y), (.25, y)]), fill=b, width=int(.07 * k))
    return im


def paint(T):
    col = np.tile(M.rgb(BLACK), (T.M, 1)).astype(np.float32)
    flag(T, col)
    fus, fin = T.fus & T.paint, T.fin & T.paint
    M.stencils(T, col, dark='#4a4b4f', pale='#8b3038', signature=None, line=False, red='#a3242f')
    M.lay(T, col, 'signature', 1, fus, plane=-1.25, flip=6.91, move=(0, -.06), tint=WHITE)
    M.wings(T, col, walk=False, roundels=False)
    M.roundel(T, col, 'bottom', (12.50, 4.90), .19, T.wing & T.skin)
    M.flaps(T, col)
    M.door_number(T, col, '303')
    # fin: right side as traced, left side drawn
    M.lay(T, col, 'fin_50yil_base', 1, fin, edge=True)
    M.lay(T, col, 'fin_50yil_motto', 1, fin, edge=True, flip=16.26)
    left = fin & (T.ny < -.2)
    M.write(T, col, 'PHANTOM PHOREVER', 'side', (15.95, 3.60), .17, WHITE, font=COND, side=-1, mask=left)
    M.write(T, col, '1974            2024', 'side', (16.83, 4.06), .085, WHITE, font=M.DIN, side=-1, mask=left)
    M.write(T, col, '50', 'side', (16.83, 4.06), .20, RED, font=M.BLACK_I, side=-1, mask=left, slant=10)
    M.lay(T, col, 'fin_panterler', -1, fin, edge=True, tint='#7f97a8')
    M.polyline(T, col, [(16.10, 4.02), (16.95, 4.54)], .075, '#c6c39b', T.z, left)
    # tanks and belly
    T.put(col, BLACK, M.pylons(T).astype(np.float32))
    k = T.tank & T.on('wing_tank')
    M.lay(T, col, 'tank_50yil', 1, k & (T.y > 3.35), move=(0, -.15))
    M.write(T, col, 'YEARS', 'side', (10.42, .96), .21, WHITE, font=M.BLACK_I, side=-1, mask=k & (T.y < -3.35), slant=10)
    M.write(T, col, '50', 'side', (9.45, .98), .33, RED, font=M.BLACK_I, side=-1, mask=k & (T.y < -3.35), slant=10)
    low = ~M.pylons(T) & (T.fus | T.wing | T.on('aux_door', 'gear_door')) & T.paint
    T.stamp(col, spook(), 'bottom', (9.45, 0), 3.0, 1, low, facing=.25)
    for w, c, a in (('PHANTOM', (8.85, 1.78), 53), ('PHOREVER', (9.0, -1.72), -55)):
        im = M.text(w, COND, WHITE, size=300)
        T.stamp(col, im, 'bottom', c, 2.55 if a > 0 else 2.8, 1, low & ~(T.fus & (np.abs(T.y) < .55)), angle=a, facing=.25)
    return col
