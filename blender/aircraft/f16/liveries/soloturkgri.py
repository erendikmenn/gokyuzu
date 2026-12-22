"""Display livery "SoloTürk, gri" for the F-16C skin atlas: 88-0025, the display team's grey aircraft of 2022.

The names, the scheme and the insignia belong to the Turkish Air Force; this is an unofficial fan depiction
(ASSETS-LICENSE.md, "Display-team liveries"). Not part of the public asset pack.

The eagle's head is an outline (soloturkgri.json) measured on the left side; the right side shows the same bird. Its
striped star, the striped stars and crescents of the underside and the slashes of the nacelle are drawn from
measured corner points of pictures from both sides, above and below. No photograph's pixels are in the atlas.
The small eagle beside the title is left out.
Wikimedia Commons, "Turkish Air Force - 525....jpg", SIAF 2022, slezo, CC BY-SA 2.0:
  52547238345 left side, 52548833168 right side, 52546047002 above, 52546046792 and 52548863730 below
  SoloTürk F-16C 0025.jpg   right side on the ground, Emir GEÇİR, CC0
"""
import numpy as np
import livery_shapes as LS
import livery_service as SV

DATA_STENCIL = 'F-16C  88-0025'
STRIP_LIGHTS = False          # none on the photographs

META = {'name': 'SoloTürk, gri', 'swatch': ['#66717d', '#d9a862'],
        'materials': {'skin_plain': {'color': 0x7d8895}, 'missile': {'color': 0x1c1e22}},
        'hideMaterials': ['band_yellow', 'band_brown']}

COAL, GOLD, WHITE = '#1b1c21', '#d9a862', '#dcdcd8'
HEAD = LS.side_field(LS.load('soloturkgri')['gold'])
STAR = LS.Field([[(12.64, 3.90), (12.84, 3.50), (12.28, 3.32), (12.80, 3.05), (13.00, 2.48), (13.46, 2.62), (13.92, 3.02), (13.98, 3.38),
                  (13.74, 3.64), (13.05, 3.66)]], LS.SIDE_BOX)


def _bird(col, s, z):
    line = LS.smooth(-.003, .003, .020 - np.abs((((s + z) / .078) % 1) - .5) * .078)
    front = LS.smooth(.03, -.03, s - (13.02 + .22 * (3.6 - z)))
    c = LS.ink(col, STAR.cover(s, z) * line, GOLD)
    c = LS.ink(c, STAR.cover(s, z) * line * front, WHITE)
    return LS.ink(c, HEAD.cover(s, z), GOLD)


def _slashes(col, inside, phase, pitch):
    """Black slashes with a fine gold edge, inside > 0."""
    d = np.minimum(.31 * pitch - np.abs((phase / pitch) % 1 - .5) * pitch, inside)
    col = LS.ink(col, LS.smooth(-.003, .003, d + .016), GOLD)
    return LS.ink(col, LS.smooth(-.003, .003, d), COAL)


def _star(s, y, cs, r, turn=0.0):
    a = (np.arctan2(y, s - cs) + turn) % (2 * np.pi / 5)
    a = np.abs(a - np.pi / 5) - np.pi / 5
    a = np.abs(a)
    rr = np.hypot(s - cs, y)
    return np.tan(np.pi / 10) * (r - rr * np.cos(a)) - rr * np.sin(a)


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    fus, wu, wl, su, sl, fin, misc = regs
    reg, LY = sf.REG, PT.LY
    col, radome = SV.grey(sf, S, Y, Z, NZ, regs)
    body = reg == fus
    s, y, z, nz = S[body], Y[body], Z[body], NZ[body]
    c = col[body]
    # the black shoulder that carries the title
    shoulder = LS.Field([[(9.05, 2.64), (9.75, 2.36), (10.15, 2.16), (12.98, 2.16), (12.98, 3.3), (9.05, 3.3)]], LS.SIDE_BOX)
    c = LS.ink(c, shoulder.cover(s, z), COAL)
    # below: one star under the intake, one round the nacelle; both unrolled over the flanks
    low = z < 1.955
    girth = np.sign(y) * (np.minimum(np.abs(y), .62) + np.clip(z - .92, 0, 1.1) * .85)
    d = np.where(low, _star(s, girth, 6.20, 1.18, np.pi), -1)
    c = _slashes(c, d, s - .35 * girth, .175)
    d = np.where(low, np.minimum(np.minimum(s - (11.25 + .32 * np.abs(girth)), 13.05 - s), .5), -1)
    c = _slashes(c, d, s - .42 * np.abs(girth) + .10 * np.sin(2 * girth), .205)
    col[body] = c
    # wings from below: a crescent open to the front, striped along the flight direction
    w = reg == wl
    s, y = S[w], Y[w]
    moon = np.minimum(2.95 - np.hypot(s - 9.72, y), np.hypot(s - 9.05, y) - 2.42)
    col[w] = _slashes(col[w], np.where(np.abs(y) > 1.15, moon, -1), np.abs(y) + .12 * s, .165)

    tail = reg == fin
    s, z = S[tail], Z[tail]
    c = _bird(np.broadcast_to(LS.srgb(COAL), (*s.shape, 3)), s, z)
    col[tail] = LS.ink(c, LS.smooth(4.655, 4.66, z) * LS.smooth(4.875, 4.87, z), '#c9202c')
    r = LS.region(LY, 'DORSAL')
    z = LS.dorsal_z(PT, LY, S[r])
    col[r] = _bird(np.broadcast_to(LS.srgb(COAL), (*z.shape, 3)), S[r], z)
    col[LS.region(LY, 'FCAP')] = LS.srgb(COAL)
    return col, radome


def roundel_tr(size):
    return LS.roundel(size)


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    SV.marks(ov, LY, PT, fus_px_at, paste)
    k, kt = LY.K_FUS, LY.K_TAIL
    gold, white = (217, 168, 98, 255), (226, 226, 222, 255)
    for side, sg, words in (('L', -1, (('TURKISH AIR', white), ('FORCE', gold))), ('R', 1, (('TÜRK', gold), ('HAVA KUVVETLERİ', white)))):
        stamps = [LS.letters(t, .105 * k, ink, None, weight=1.25, slant=.18, gap=1.8, stretch=1.15) for t, ink in words]
        gap = round(.09 * k)
        total = sum(q.width for q in stamps) + gap
        x, y = fus_px_at(side, 11.35, sg * .5, 2.28)
        x -= total / 2
        for q in stamps:
            paste(ov, q, x + q.width / 2, y)
            x += q.width + gap
    for side in 'LR':
        SV.on_fin(ov, LY, paste, side, 13.80, 4.46, LS.letters('88-0025', .165 * kt, (104, 107, 111, 255), None, weight=1.25, slant=0, gap=1.8, stretch=1.0))
        SV.on_fin(ov, LY, paste, side, 14.10, 4.765, LS.crescent_star(round(.13 * kt), mirror=side == 'R'))
