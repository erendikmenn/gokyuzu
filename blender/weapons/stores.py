"""What hangs under the aircraft: missiles, bombs, kits, racks, rails and a tank, from public measurements (ref.json says where
each number comes from and what is an estimate). Appearance only.

Every store has a painter (its strip of the texture, atlas.py) and a maker (its mesh: q = 1 near, 0 the copy for afar). A maker builds
with the nose at s = 0; STORES says where the model's zero is.
"""
import math

from shapes import Shape, circle, ogive, polar, rounded, srgb

# paint, as it is in the texture
GREY, BODY, DARK, PALE = '#a3a8a9', '#989ea1', '#6c7070', '#dcdbd2'       # FS 36375; AIM-120; bare seeker sections; radomes
OLIVE, OLIVE2, STEEL, WHITE = '#5b583f', '#646149', '#8f9291', '#d3d4cf'   # FS 34088, bombs and their tails
KIT, KIT_PALE, TR_GREY = '#8b8f91', '#c3c7c8', '#8f9597'                  # kits; the pale ones; the Turkish missiles
SHELL = '#696e71'                                                         # bare metal around the HGK-84
YELLOW, BROWN, INK, STENCIL = '#c79a1e', '#5e3a22', '#24282b', '#d8c767'  # explosive inside, rocket motor inside, lettering
JET, JET2, SOM_GREY = '#7e8486', '#6d7375', '#878d8f'                     # FS 36270, the aircraft's own grey
# the same for parts without a skin
C = {k: srgb(v) for k, v in dict(grey=GREY, body=BODY, dark=DARK, pale=PALE, olive=OLIVE, olive2=OLIVE2, steel=STEEL, white=WHITE, kit=KIT, kitpale=KIT_PALE, tr=TR_GREY,
                                shell=SHELL, jet=JET, jet2=JET2, som=SOM_GREY, black='#17181a', soot='#2b2826', glass='#1b1a20', dome='#a3b0aa', dome2='#66736d', metal='#7f7c71', brass='#85714b', fuze='#4d4a39', window='#cfd3cf', gold='#a07d2c', bare='#a9aaa6', red='#a8231c', bronze='#6b5a3c', wire='#b5b3a8').items()}
FIN = {}            # patterns of the texture, set by patterns()


def patterns(A):
    """Brightness of the fins: worn edges, hinge lines, screws, ribs. x from the leading edge, y from the root."""
    import numpy as np
    line = lambda d, w: np.clip(1 - np.abs(d) / w, 0, 1)
    dot = lambda x, y, a, b, r, k: np.clip(1.5 - np.hypot((x - a) * k, y - b) / r, 0, 1)

    def fin(x, y):
        v = 0.96 - 0.10 * (1 - y) ** 3 - 0.35 * line(y - 0.10, 0.02) + 0.04 * x
        return v - 0.4 * sum(dot(x, y, a, 0.05, 0.022, 2) for a in (0.3, 0.45, 0.6, 0.75)) - 0.25 * line(x - 0.55 - 0.1 * y, 0.008) * (y > 0.1)

    def wing(x, y):
        v = 0.97 - 0.08 * (1 - y) ** 2 - 0.3 * line(y - 0.14, 0.016)
        v = v - 0.5 * sum(dot(x, y, a, 0.07, 0.02, 3) for a in np.linspace(0.12, 0.95, 9))
        return v - 0.18 * sum(line(x - a, 0.006) for a in (0.45, 0.7)) * (y > 0.14)

    def roll(x, y):                                       # the wing with its rolleron
        inside = (x > 0.76) & (y > 0.80)
        return wing(x, y) - 0.45 * line(x - 0.76, 0.006) * (y > 0.80) - 0.45 * line(y - 0.80, 0.012) * (x > 0.76) - 0.12 * inside - 0.4 * dot(x, y, 0.88, 0.90, 0.05, 3)

    def folded(x, y):                                     # a folding wing: raised ribs along it
        return 0.95 - 0.12 * line(y - 0.5, 0.05) - 0.4 * line(y - 0.22, 0.02) - 0.3 * line(x - 0.12, 0.008) - 0.4 * sum(dot(x, y, a, 0.32, 0.05, 4) for a in (0.2, 0.5, 0.9))
    for name, draw in (('fin', fin), ('wing', wing), ('roll', roll), ('folded', folded)):
        FIN[name] = A.pattern(200, 96, draw)


def say(A, skin, seg, r, s0, s1, faces, lines, colour=INK, angles=(90, 270)):
    """The same lettering on both sides, `faces` faces high, as decals for Shape.revolve."""
    out = []
    for angle in angles:
        first = round(angle * seg / 360 - faces / 2 - 0.5)
        cell = A.words(skin, s0, s1, (first + 0.5) / seg, (first + faces + 0.5) / seg, faces * 2 * math.pi * r / seg, lines, colour, angle > 180)
        out.append((s0, s1, angle, faces, cell))
    return out


def fins(o, angles, outline, t, colour, q, cell='fin', edge=0.012, tip=None):
    for a in angles:
        o.blade(a, outline, t, colour, edge, tip, FIN.get(cell), coarse=not q)


def hangers(o, at, R, colour, h=0.02, w=0.032, long=0.075):
    """What slides in a launcher's rail: a foot and the T on it."""
    for s in at:
        o.box(s + 0.008, s + long - 0.008, -0.6 * w, 0.6 * w, R * 0.93, R + h * 0.62, colour)
        p = [(-w, R + h * 0.6), (w, R + h * 0.6), (w, R + h * 0.85), (w - 0.004, R + h), (-w + 0.004, R + h), (-w, R + h * 0.85)]
        o.loft([(s, p), (s + long, p)], colour)


def cover(o, angles, s, R, radius, rim, face, seg=10):
    """A round window or cover in its frame, flush with the skin."""
    for a in angles:
        o.stub(a, s, R - 0.004, R + 0.0008, radius, C[rim], seg)
        o.stub(a, s, R, R + 0.0016, radius * 0.76, C[face], seg)


CROSS, PLUS = (45, 135, 225, 315), (0, 90, 180, 270)

# ---- air to air ------------------------------------------------------------------------------------------------------------------


def paint_aim9x(k):
    c = 0.4
    k.base((0, '#7f7c71'), (0.575, DARK), (0.606, '#bdb9a8'), (0.698, '#85714b'), (0.72, YELLOW), (0.765, '#9b9c97'), (0.99, '#85714b'), (1.005, GREY), (2.96, STEEL))
    k.band(1.325, 1.375, BROWN)
    k.joints((0.145, 0.245, 0.57, 1.30, 1.79, 2.41, 2.66, 2.70))
    k.screws(0.225, 8, circ=c).screws(0.58, 12, circ=c).screws(0.965, 12, circ=c).screws(1.02, 12, circ=c).screws(2.68, 12, circ=c)
    for t in (0.20, 0.70):
        k.hatch(0.78, 0.86, t, t + 0.10).hatch(2.45, 2.60, t, t + 0.08)
    for t in (0.05, 0.30, 0.55, 0.80):                                                                                     # windows of the fuze in their gold frames
        k.hatch(0.624, 0.680, t - 0.02, t + 0.17, '#97803f', 1, '#97803f').hatch(0.632, 0.672, t + 0.01, t + 0.14, fill='#2a2d30')
    k.wear(1.1)


def aim9x(q, A, k):
    R, o, seg = 0.0635, Shape(), 24 if q else 8
    g, g2 = C['dome'], C['dome2']                                                                                          # clear glass, the seeker behind it
    if q:
        d = say(A, k, seg, R, 1.42, 1.76, 5, [('AIM-9X', 0.030, 0.03), ('GUIDED MISSILE  AIR INTERCEPT', 0.0085, 0.03), ('ROCKET MOTOR  HANDLE WITH CARE', 0.0085, 0.03)])
        d += say(A, k, seg, R, 2.10, 2.28, 3, [('LIFT HERE', 0.014, 0.05), ('DO NOT PAINT', 0.007, 0.05)])
        rings = [(0, 0, g), (0.003, 0.014, g), (0.011, 0.025, g2), (0.022, 0.0325, g2), (0.034, 0.0365, C['steel']), (0.040, 0.040, None), (0.085, 0.0525, None), (0.145, R, None),
                 (2.93, R, None), (2.96, 0.0605, C['steel']), (2.985, 0.058, C['steel']), (2.985, 0.047, C['soot']), (2.93, 0.031, C['black']), (2.90, 0.020, C['black']), (2.86, 0, C['black'])]
        o.revolve(rings, seg, k, d)
    else:
        o.revolve([(0, 0, g), (0.03, 0.037, None), (0.145, R, None), (2.97, R, C['soot']), (3.02, 0.05, C['black'])], seg, k)
    fins(o, CROSS, [(0.263, 0.055), (0.505, 0.1765), (0.510, 0.055)], 0.011, C['metal'], q, tip=0.005)
    fins(o, CROSS, [(2.725, 0.055), (2.905, 0.225), (3.005, 0.225), (2.985, 0.055)], 0.013, C['grey'], q, tip=0.005)
    if q:
        for a in CROSS:
            o.fairing(a, 2.70, 3.02, 0.016, R, 0.012, C['grey'], 0.06, 0.012)                                                # the actuators reach past the nozzle
            o.blade(a + 45, [(2.960, 0.026), (2.960, 0.050), (3.005, 0.050), (3.005, 0.026)], 0.007, C['steel'], 0.004)      # vanes in the jet
        hangers(o, (1.05, 1.82, 2.43), R, C['steel'])
        o.fairing(180, 0.56, 2.74, 0.013, R, 0.011, C['grey'])
        o.stub(180, 0.90, R, R + 0.012, 0.016, C['steel'], 8)
        o.box(1.175, 1.235, -0.013, 0.013, R * 0.9, R + 0.012, C['black'])                                                  # umbilical
    return o


def paint_aim9m(k):
    c = 0.4
    k.base((0, '#5f5a45'), (0.606, '#85714b'), (0.622, '#4d4a39'), (0.749, '#85714b'), (0.765, GREY), (1.050, '#85714b'), (1.062, GREY))
    k.band(0.955, 1.0, YELLOW).band(1.333, 1.378, BROWN)
    k.joints((0.155, 0.614, 0.757, 1.056, 2.80)).screws(0.59, 8, circ=c).screws(0.64, 8, circ=c).screws(0.735, 12, circ=c).screws(0.78, 12, circ=c).screws(1.035, 12, circ=c).screws(1.08, 12, circ=c)
    for t in (0.04, 0.29, 0.54, 0.79):
        k.row(t + 0.055, 2.22, 2.76, 9, circ=c).row(t + 0.115, 2.22, 2.76, 9, circ=c)
    k.wear(1.1)


def aim9m(q, A, k):
    R, o, seg = 0.0635, Shape(), 24 if q else 8
    g = C['glass']
    if q:
        d = say(A, k, seg, R, 1.42, 1.72, 5, [('AIM-9M', 0.030, 0.03), ('GUIDED MISSILE  AIR INTERCEPT', 0.0085, 0.03), ('ROCKET MOTOR  HANDLE WITH CARE', 0.0085, 0.03)])
        d += say(A, k, seg, R, 0.49, 0.60, 3, [('GUIDANCE SECTION', 0.0065, 0.06), ('HANDLE WITH CARE', 0.0065, 0.06), ('NO HAND HOLD', 0.0065, 0.06)], '#d6d6cc')
        o.revolve([(0, 0, g), (0.003, 0.012, g), (0.010, 0.021, g), (0.020, 0.0275, g), (0.030, 0.031, C['bare']), (0.062, 0.0375, C['bare']), (0.070, 0.039, None), (0.155, 0.0525, None), (0.26, 0.0605, None), (0.34, R, None),
                   (2.795, R, None), (2.80, 0.0655, C['steel']), (2.85, 0.0655, C['steel']), (2.85, 0.052, C['soot']), (2.79, 0.024, C['black']), (2.75, 0.036, C['black']), (2.75, 0, C['black'])], seg, k, d)
    else:
        o.revolve([(0, 0, g), (0.03, 0.031, C['bare']), (0.062, 0.0375, None), (0.34, R, None), (2.82, R, C['soot']), (2.85, 0.05, C['black'])], seg, k)
    fins(o, CROSS, [(0.275, 0.055), (0.375, 0.150), (0.490, 0.280), (0.500, 0.280), (0.483, 0.055)], 0.010, C['metal'], q, edge=0.006, tip=0.004)
    fins(o, CROSS, [(2.195, 0.055), (2.405, 0.315), (2.842, 0.315), (2.812, 0.055)], 0.011, C['grey'], q, 'roll', tip=0.007)
    if q:
        for a in CROSS:
            o.stub(a, 0.415, R * 0.9, R + 0.008, 0.026, C['metal'], 10, 0.8)
            o.fairing(a, 2.17, 2.82, 0.013, R, 0.010, C['grey'], 0.05, 0.03)
            x, z = 0.293 * math.sin(math.radians(a)), 0.293 * math.cos(math.radians(a))
            o.revolve([(2.775, 0, C['steel']), (2.775, 0.0145, C['steel']), (2.795, 0.0145, C['steel']), (2.795, 0, C['steel'])], 8, x=x, z=z)      # wheel of the rolleron
        o.revolve([(1.83, R - 0.002, C['steel']), (1.838, R + 0.0065, C['steel']), (1.908, R + 0.0065, C['steel']), (1.916, R - 0.002, C['steel'])], seg)
        cover(o, CROSS, 0.685, R, 0.019, 'brass', 'window')                                                                 # round windows of the fuze
        hangers(o, (1.05, 1.835, 2.42), R, C['steel'])
        o.tube([(0.0, 0.60, R + 0.002), (0.0, 0.66, R + 0.010), (0.0, 0.98, R + 0.010), (0.0, 1.045, R + 0.004)], 0.006, C['bare'], 4)
    return o


def paint_aim120c(k):
    c = 0.56
    k.base((0, PALE), (0.45, BODY), (3.60, STEEL))
    k.band(1.59, 1.635, YELLOW).band(2.22, 2.265, BROWN)
    k.joints((0.45, 0.96, 1.50, 1.67, 2.06, 3.27))
    k.screws(0.475, 12, circ=c).screws(0.94, 12, circ=c).screws(0.985, 12, circ=c).screws(1.48, 16, circ=c).screws(1.525, 16, circ=c).screws(1.65, 12, circ=c).screws(2.04, 16, circ=c).screws(2.085, 16, circ=c).screws(3.25, 12, circ=c).screws(3.295, 12, circ=c)
    for t in (0.10, 0.60):
        k.hatch(1.05, 1.17, t, t + 0.10).hatch(1.30, 1.42, t + 0.17, t + 0.25).hatch(3.10, 3.2, t, t + 0.12)
        k.hatch(1.535, 1.575, t + 0.02, t + 0.10, fill='#777d80')
    k.wear(1.1)


def aim120c(q, A, k):
    R, o, seg = 0.089, Shape(), 28 if q else 8
    nose = ogive(0.62, R, 9 if q else 3, 0.006)
    if q:
        d = say(A, k, seg, R, 2.34, 2.90, 5, [('AIM-120C', 0.042, 0.02), ('GUIDED MISSILE  AIR INTERCEPT   ROCKET MOTOR', 0.0105, 0.02), ('HANDLE WITH CARE   DO NOT STEP   DO NOT PAINT', 0.0105, 0.02)])
        d += say(A, k, seg, R, 0.60, 0.84, 3, [('LIFT HERE', 0.017, 0.05), ('NO HAND HOLD', 0.0095, 0.05)])
        o.revolve(nose + [(3.60, R, C['steel']), (3.66, 0.083, C['steel']), (3.66, 0.066, C['soot']), (3.56, 0.040, C['black']), (3.52, 0.028, C['black']), (3.44, 0.05, C['black']), (3.44, 0, C['black'])], seg, k, d)
    else:
        o.revolve(nose + [(3.62, R, C['soot']), (3.66, 0.066, C['black'])], seg, k)
    fins(o, CROSS, [(1.69, 0.08), (1.925, 0.2235), (2.01, 0.2235), (2.01, 0.08)], 0.015, C['body'], q, 'wing', tip=0.005)
    fins(o, CROSS, [(3.33, 0.085), (3.468, 0.2235), (3.651, 0.2235), (3.645, 0.085)], 0.017, C['body'], q, tip=0.006)
    if q:
        for a in CROSS:
            o.stub(a, 3.50, R * 0.92, R + 0.008, 0.030, C['steel'], 10, 0.8)
            o.fairing(a, 1.675, 2.03, 0.014, R, 0.008, C['body'], 0.03, 0.02)
        hangers(o, (1.28, 2.10, 3.03), R, C['steel'], w=0.034, long=0.08)
        o.fairing(180, 1.10, 3.28, 0.024, R, 0.013, C['body'], 0.08, 0.08)
        o.box(2.50, 2.57, -0.016, 0.016, R * 0.92, R + 0.013, C['black'])
    return o


def paint_aim7(k):
    c = 0.64
    k.base((0, '#dedcd0'), (0.60, WHITE), (3.56, STEEL))
    k.band(2.36, 2.41, YELLOW).band(2.58, 2.63, BROWN)
    k.joints((0.60, 1.30, 1.72, 2.30, 2.55, 3.25))
    for s in (0.625, 1.28, 1.325, 1.70, 2.28, 2.325, 2.53, 2.575, 3.23):
        k.screws(s, 12, circ=c)
    for t in (0.10, 0.35, 0.60, 0.85):
        k.hatch(1.38, 1.52, t, t + 0.06).hatch(0.70, 0.95, t + 0.03, t + 0.05)
    k.wear(1.2)


def aim7(q, A, k):
    R, o, seg = 0.1015, Shape(), 28 if q else 8
    nose = ogive(0.80, R, 9 if q else 3, 0.005)
    if q:
        d = say(A, k, seg, R, 2.68, 3.16, 5, [('AIM-7E', 0.046, 0.02), ('GUIDED MISSILE  AIR INTERCEPT', 0.0115, 0.02), ('ROCKET MOTOR   HANDLE WITH CARE', 0.0115, 0.02)])
        d += say(A, k, seg, R, 1.00, 1.22, 3, [('LIFT HERE', 0.018, 0.05), ('NO STEP', 0.010, 0.05)])
        o.revolve(nose + [(3.56, R, C['steel']), (3.66, 0.094, C['steel']), (3.66, 0.074, C['soot']), (3.55, 0.040, C['black']), (3.50, 0.030, C['black']), (3.42, 0.055, C['black']), (3.42, 0, C['black'])], seg, k, d)
    else:
        o.revolve(nose + [(3.60, R, C['soot']), (3.66, 0.074, C['black'])], seg, k)
    fins(o, CROSS, [(1.75, 0.095), (2.195, 0.51), (2.26, 0.51), (2.262, 0.095)], 0.020, C['white'], q, 'wing', 0.016, 0.006)
    fins(o, CROSS, [(3.27, 0.095), (3.605, 0.405), (3.62, 0.405), (3.615, 0.095)], 0.014, C['white'], q, 'wing', 0.008, 0.005)
    if q:
        for a in CROSS:
            o.stub(a, 2.03, R * 0.94, R + 0.012, 0.058, C['bare'], 14, 0.9)
            o.fairing(a, 3.25, 3.63, 0.014, R, 0.010, C['white'], 0.05, 0.02)
            o.fairing(a + 45, 1.32, 1.70, 0.018, R, 0.011, C['white'])                                                     # cable tunnels
        for s in (1.60, 2.44):                                                                                             # the eyes of the ejectors lie flush
            o.stub(0, s, R * 0.94, R + 0.0035, 0.026, C['steel'], 12, 0.9)
        o.box(2.70, 2.78, -0.02, 0.02, R * 0.92, R + 0.005, C['black'])
    return o


def paint_bozdogan(k):
    c = 0.5
    k.base((0, KIT_PALE), (0.325, TR_GREY), (3.05, STEEL))
    k.band(0.79, 0.83, YELLOW).band(2.19, 2.235, BROWN)
    k.joints((0.325, 0.78, 1.02, 2.18, 2.86))
    for s in (0.35, 0.76, 0.85, 1.00, 1.045, 2.16, 2.255, 2.84, 2.885):
        k.screws(s, 12, circ=c)
    k.hatch(1.30, 1.42, 0.10, 0.18).hatch(1.30, 1.42, 0.82, 0.90).wear(1.0)


def bozdogan(q, A, k):
    R, o, seg = 0.08, Shape(), 28 if q else 8
    g = C['glass']
    if q:
        d = say(A, k, seg, R, 1.56, 2.02, 5, [('BOZDO\u011eAN', 0.038, 0.03), ('HAVA-HAVA F\u00dcZES\u0130   ROKET MOTORU', 0.0095, 0.03)])
        d += say(A, k, seg, R, 1.10, 1.28, 3, [('BURADAN KALDIR', 0.011, 0.04), ('BASMA', 0.010, 0.04)])
        o.revolve([(0, 0, g), (0.004, 0.020, g), (0.016, 0.0365, g), (0.036, 0.0475, g), (0.066, 0.0535, C['black']), (0.078, 0.055, None), (0.325, 0.0795, None), (0.35, R, None), (3.04, R, None), (3.06, 0.077, C['steel']),
                   (3.255, 0.072, C['steel']), (3.255, 0.056, C['soot']), (3.17, 0.034, C['black']), (3.13, 0.026, C['black']), (3.06, 0.045, C['black']), (3.06, 0, C['black'])], seg, k, d)
    else:
        o.revolve([(0, 0, g), (0.02, 0.040, g), (0.066, 0.0535, None), (0.34, R, None), (3.05, R, C['steel']), (3.255, 0.06, C['black'])], seg, k)
    fins(o, CROSS, [(0.385, 0.072), (0.688, 0.232), (0.660, 0.072)], 0.013, C['tr'], q, tip=0.005)
    fins(o, CROSS, [(2.86, 0.072), (3.135, 0.250), (3.300, 0.250), (3.215, 0.072)], 0.015, C['tr'], q, tip=0.006)
    if q:
        for a in CROSS:
            o.fairing(a, 2.68, 3.295, 0.021, R, 0.015, C['tr'], 0.20, 0.012)                                                # the actuators reach past the nozzle
            o.blade(a + 45, [(3.19, 0.034), (3.19, 0.060), (3.272, 0.060), (3.272, 0.034)], 0.008, C['steel'], 0.004)        # vanes in the jet
        hangers(o, (1.20, 1.93, 2.45), R, C['steel'])
        o.fairing(0, 1.05, 1.19, 0.022, R, 0.012, C['steel'], 0.03, 0.02)
        o.fairing(0, 1.285, 1.62, 0.016, R, 0.010, C['tr'], 0.02, 0.25)
        cover(o, (115, 245), 0.940, R, 0.018, 'jet2', 'kitpale', 12)                                                         # round covers beside each other
        cover(o, (115, 245), 0.985, R, 0.012, 'jet2', 'kitpale')
        for a in (165, 195):
            o.fairing(a, 0.42, 2.84, 0.010, R, 0.010, C['tr'], 0.05, 0.05)
    return o


def paint_gokdogan(k):
    c = 0.56
    k.base((0, '#e3e3dd'), (0.465, TR_GREY), (3.62, STEEL))
    k.band(1.565, 1.61, YELLOW).band(2.16, 2.205, BROWN)
    k.joints((0.465, 0.66, 1.12, 1.52, 1.66, 2.03, 3.24))
    for s in (0.49, 0.64, 0.685, 1.10, 1.145, 1.50, 1.64, 2.01, 2.05, 3.22, 3.265):
        k.screws(s, 14, circ=c)
    for t in (0.27, 0.68):
        k.hatch(1.36, 1.46, t, t + 0.05, fill='#7d8385')
    k.hatch(2.35, 2.47, 0.10, 0.17).hatch(2.35, 2.47, 0.83, 0.90).wear(1.0)


def gokdogan(q, A, k):
    R, o, seg = 0.089, Shape(), 28 if q else 8
    nose = ogive(0.66, R, 9 if q else 3, 0.012)
    if q:
        d = say(A, k, seg, R, 2.52, 3.04, 5, [('G\u00d6KDO\u011eAN', 0.042, 0.03), ('HAVA-HAVA F\u00dcZES\u0130   ROKET MOTORU', 0.0105, 0.03)])
        d += say(A, k, seg, R, 0.80, 1.00, 3, [('BURADAN KALDIR', 0.012, 0.04), ('BASMA', 0.011, 0.04)])
        rings = [(s, r, C['dark'] if s < 0.02 else None) for s, r, _ in nose]
        o.revolve(rings + [(3.62, R, C['steel']), (3.70, 0.082, C['steel']), (3.70, 0.066, C['soot']), (3.60, 0.040, C['black']), (3.56, 0.028, C['black']), (3.48, 0.05, C['black']), (3.48, 0, C['black'])], seg, k, d)
    else:
        o.revolve(nose + [(3.65, R, C['soot']), (3.70, 0.066, C['black'])], seg, k)
    fins(o, CROSS, [(1.68, 0.080), (1.885, 0.250), (1.990, 0.250), (1.945, 0.080)], 0.016, C['tr'], q, 'wing', tip=0.006)
    fins(o, CROSS, [(3.27, 0.082), (3.515, 0.300), (3.680, 0.300), (3.575, 0.082)], 0.017, C['tr'], q, tip=0.006)
    if q:
        for a in CROSS:
            o.stub(a, 3.45, R * 0.92, R + 0.009, 0.032, C['steel'], 10, 0.8)
            o.fairing(a, 1.665, 1.97, 0.014, R, 0.008, C['tr'], 0.03, 0.02)
        hangers(o, (1.70, 2.33, 3.03), R, C['steel'], w=0.034, long=0.08)
        o.fairing(0, 1.50, 1.68, 0.026, R, 0.013, C['steel'], 0.03, 0.02)
        o.fairing(180, 1.10, 2.44, 0.034, R, 0.026, C['tr'], 0.16, 0.16)                                                     # deep along the middle, a thin one on to the tail
        o.fairing(180, 2.36, 3.24, 0.022, R, 0.010, C['tr'], 0.05, 0.07)
    return o


# ---- bombs -----------------------------------------------------------------------------------------------------------------------

# (s, r) of the 500 lb and the 2,000 lb bodies behind the fuze's place, scaled from side views
MK82 = [(0.0, 0.049), (0.05, 0.063), (0.12, 0.078), (0.24, 0.100), (0.36, 0.1155), (0.50, 0.1275), (0.65, 0.1345), (0.82, 0.1365), (1.00, 0.1355), (1.16, 0.131), (1.32, 0.123), (1.46, 0.1135), (1.51, 0.1095)]
MK84 = [(0.0, 0.062), (0.08, 0.092), (0.20, 0.120), (0.40, 0.155), (0.65, 0.187), (0.90, 0.2095), (1.12, 0.222), (1.38, 0.2285), (1.70, 0.229), (1.95, 0.2255), (2.20, 0.2165), (2.45, 0.202)]


def bomb(table, s0, q, first=0.0, last=9.0):
    pts = [(s0 + s, r, None) for s, r in table if first - 1e-6 <= s <= last + 1e-6]
    return pts if q else pts[::3] + ([pts[-1]] if (len(pts) - 1) % 3 else [])


def lugs(o, s, gap, r, top, colour='steel', big=False, far=False):
    if far:
        w = 0.027 if big else 0.019
        for d in (0, gap):
            o.box(s + d - w * 0.4, s + d + w * 0.4, -w, w, r - 0.01, top, C[colour])
        return
    for d in (0, gap):
        o.lug(s + d, r, top, C[colour], *((0.027, 0.010) if big else (0.019, 0.0065)))
    o.stub(0, s + gap / 2, r - 0.01, r + 0.004, 0.022, C[colour], 8)                                                        # charging well


def wire(o, profile, s0, s1, side=0.012):
    """An arming wire along the top, from the nose fuze to the lug."""
    def r(s):
        for (a, p), (b, t) in zip(profile, profile[1:]):
            if a <= s <= b:
                return p + (t - p) * (s - a) / (b - a)
        return profile[-1][1]
    path = [(side * (1 - i / 6), s0 + (s1 - s0) * i / 6, r(s0 + (s1 - s0) * i / 6) + 0.004) for i in range(7)]
    o.tube(path, 0.0022, C['wire'])


def paint_mk82(k):
    c = 0.82
    k.base((0, STEEL), (0.055, OLIVE), (1.575, OLIVE2)).band(0.325, 0.375, YELLOW)
    k.joints((0.062, 1.565, 1.60, 1.90)).screws(1.583, 8, circ=c, first=0.0625, d=0.011)
    for t in (0.18, 0.72):
        k.hatch(1.65, 1.84, t, t + 0.10).screws(1.67, 1, circ=0.6, first=t + 0.05).screws(1.82, 1, circ=0.6, first=t + 0.05)
    k.wear(1.5, 1.0)


def mk82(q, A, k):
    o, seg = Shape(), 24 if q else 8
    body = bomb(MK82, 0.06, q)
    if q:
        d = say(A, k, seg, 0.1365, 0.62, 0.98, 3, [('BOMB GP 500 LB', 0.021, 0.02), ('MK 82  TRITONAL', 0.021, 0.02), ('WT 531 LBS  LIFT AT CENTER LUG', 0.011, 0.02)], STENCIL)
        o.revolve([(0, 0, C['steel']), (0.012, 0.012, C['steel']), (0.050, 0.036, C['steel']), (0.056, 0.045, None)] + body + [(1.60, 0.106, None), (1.74, 0.0815, None), (1.90, 0.0575, None), (2.10, 0.050, None), (2.155, 0.047, C['olive2']), (2.155, 0.026, C['steel']), (2.21, 0.024, C['steel'])], seg, k, d)
    else:
        o.revolve([(0, 0, C['steel'])] + body + [(1.90, 0.0575, None), (2.21, 0.034, C['black'])], seg, k)
    fins(o, CROSS, [(1.895, 0.052), (2.048, 0.192), (2.185, 0.192), (2.165, 0.045)], 0.011, C['olive2'], q, 'fin', 0.014, 0.005)
    if q:
        wire(o, [(p[0], p[1]) for p in body], 0.07, 0.74)
        o.stub(0, 1.70, 0.075, 0.098, 0.018, C['steel'], 8)
        for a in CROSS:
            o.fairing(a, 1.885, 2.16, 0.010, 0.050, 0.010, C['olive2'], 0.03, 0.02)
    lugs(o, 0.747, 0.356, 0.1355, 0.171, far=not q)
    return o


def paint_mk84(k):
    c = 1.4
    k.base((0, STEEL), (0.06, OLIVE), (2.51, OLIVE2)).band(0.235, 0.29, YELLOW)
    k.joints((0.065, 2.505, 2.55, 2.82), w=0.004).screws(2.53, 8, circ=c, first=0.0625, d=0.014)
    for t in (0.19, 0.71):
        k.hatch(2.62, 2.80, t, t + 0.10).screws(2.775, 1, circ=1.0, first=t + 0.05, d=0.02)
    k.row(0.0, 1.35, 1.40, 1, d=0.05, circ=c, alpha=0.5).wear(1.5, 1.0)


def mk84(q, A, k):
    o, seg = Shape(), 28 if q else 10
    body = bomb(MK84, 0.062, q)
    if q:
        d = say(A, k, seg, 0.229, 1.32, 1.80, 3, [('BOMB GP 2000 LB', 0.030, 0.02), ('MK 84  TRITONAL', 0.030, 0.02), ('WT 2039 LBS  LIFT AT CENTER OF GRAVITY', 0.0145, 0.02)], STENCIL)
        o.revolve([(0, 0, C['steel']), (0.012, 0.014, C['steel']), (0.058, 0.050, C['steel'])] + body + [(2.55, 0.196, None), (2.68, 0.166, None), (2.82, 0.139, None), (3.00, 0.128, None), (3.25, 0.118, C['olive2']), (3.28, 0.116, C['olive2']), (3.28, 0.098, C['black']), (3.16, 0.094, C['black']), (3.16, 0, C['black'])], seg, k, d)
    else:
        o.revolve([(0, 0, C['steel'])] + body + [(2.82, 0.139, None), (3.28, 0.117, C['black'])], seg, k)
    fins(o, CROSS, [(2.80, 0.130), (3.03, 0.453), (3.235, 0.453), (3.262, 0.110)], 0.016, C['olive2'], q, 'fin', 0.02, 0.007)
    if q:
        wire(o, [(p[0], p[1]) for p in body], 0.075, 1.125)
        o.stub(0, 2.63, 0.170, 0.196, 0.028, C['steel'], 10)
        for a in CROSS:
            o.fairing(a, 2.80, 3.25, 0.018, 0.124, 0.014, C['olive2'], 0.05, 0.02)
    lugs(o, 1.137, 0.762, 0.2225, 0.276, big=True, far=not q)
    return o


def _paint_paveway(k, kit, tail, body):
    """Seeker and control section (kit), bomb, tail (GBU-12 and its Turkish sister)."""
    c = 0.62
    k.base((0, kit), (1.255, body), (2.56, tail)).band(1.33, 1.375, YELLOW)
    k.joints((0.538, 0.70, 0.985, 1.12, 1.25, 2.60, 2.72, 2.86))
    for s in (0.56, 0.72, 0.965, 1.23):
        k.screws(s, 8, circ=c, first=0.06, d=0.010)
    for t in (0.20, 0.70):
        k.hatch(1.01, 1.11, t, t + 0.10).hatch(2.90, 3.12, t - 0.01, t + 0.11).screws(3.16, 2, circ=0.7, first=t + 0.02, d=0.012)
        k.hatch(0.58, 0.61, t + 0.03, t + 0.05, fill='#26282a').hatch(0.60, 0.68, t + 0.12, t + 0.18, fill='#7c6a2c')
    k.wear(1.4, 0.9)


def _paveway(q, A, k, L, kit, tail, words, ink, ring='gold', seek='grey'):
    o, seg = Shape(), 24 if q else 8
    st, T = C['steel'], L - 3.33
    sk = C[seek]
    if q:
        o.revolve([(0, 0, C['glass']), (0.006, 0.012, C['glass']), (0.018, 0.0195, C[ring]), (0.045, 0.026, sk), (0.10, 0.031, sk), (0.16, 0.031, sk), (0.215, 0.024, sk), (0.30, 0.018, st), (0.315, 0.026, sk)], 14)
        o.revolve([(0.150, 0.069, sk), (0.158, 0.074, sk), (0.255, 0.074, sk), (0.262, 0.070, C['black']), (0.255, 0.066, C['black']), (0.158, 0.066, C['black']), (0.150, 0.069, sk)], 18)
        for a in CROSS:
            o.blade(a, [(0.165, 0.024), (0.175, 0.069), (0.245, 0.069), (0.250, 0.02)], 0.006, sk, 0.005)
    else:
        o.revolve([(0, 0, sk), (0.155, 0.05, sk), (0.26, 0.05, sk), (0.30, 0.02, sk)], 6)
    body = bomb(MK82, 1.13, q, 0.12)
    d = say(A, k, seg, 0.1365, 1.86, 2.20, 3, words, ink) if q else ()
    ccg = [(0.30, 0.018, None), (0.52, 0.094, None), (0.545, 0.098, None), (1.235, 0.099, None), (1.249, 0.0985, None)] if q else [(0.30, 0.018, None), (0.54, 0.098, None), (1.24, 0.098, None)]
    aft = [(2.66, 0.113, None), (2.70, 0.116, None), (3.30 + T, 0.116, C['black']), (3.295 + T, 0.098, C['black']), (3.12, 0.092, C['black']), (3.12, 0, C['black'])] if q else [(3.30 + T, 0.114, C['black'])]
    o.revolve(ccg + [b for b in body if b[1] >= 0.097] + aft, seg, k, d)
    fins(o, CROSS, [(0.745, 0.092), (0.855, 0.224), (1.100, 0.224), (1.075, 0.092)], 0.018, tail, q, 'fin', 0.014, 0.012)
    for a in CROSS:                                                                                                       # the rear wings, folded along the tail
        o.blade(a, [(2.555, 0.100), (2.650, 0.226), (3.330 + T, 0.226), (3.300 + T, 0.105)], 0.030, tail, 0.012, 0.022, FIN['folded'], coarse=not q)
    if q:
        for a in CROSS:
            o.stub(a, 0.925, 0.09, 0.108, 0.035, kit, 10, 0.85)
            o.stub(a + 45, 2.64, 0.10, 0.121, 0.014, st, 6)
            o.fairing(a, 2.70, 3.26, 0.030, 0.116, 0.020, tail, 0.04, 0.04)
        o.tube([(0.03, 1.20, 0.098), (0.034, 1.27, 0.106), (0.030, 1.50, 0.126), (0.022, 1.78, 0.137)], 0.003, C['wire'])
    lugs(o, 1.80, 0.356, 0.1355, 0.171, far=not q)
    return o


def paint_gbu12(k):
    _paint_paveway(k, OLIVE, OLIVE2, OLIVE)


def gbu12(q, A, k):
    return _paveway(q, A, k, 3.33, C['olive'], C['olive2'], [('BOMB GP 500 LB', 0.021, 0.02), ('MK 82  GBU-12', 0.021, 0.02), ('LASER GUIDED   HANDLE WITH CARE', 0.011, 0.02)], STENCIL)


def paint_lgk82(k):
    _paint_paveway(k, KIT, KIT, '#4d5135')


def lgk82(q, A, k):
    return _paveway(q, A, k, 3.338, C['kit'], C['kit'], [('LGK-82', 0.036, 0.02), ('500 LB  MK 82', 0.018, 0.02), ('BURADAN KALDIR   BASMA', 0.011, 0.02)], STENCIL, 'kit', 'kit')


def paint_hgk82(k):
    c = 0.82
    k.base((0, OLIVE), (0.225, KIT_PALE), (0.62, OLIVE), (1.70, KIT_PALE)).band(0.66, 0.705, YELLOW)
    k.band(0.30, 0.56, OLIVE, 1, -0.09, 0.09)
    k.joints((0.225, 0.62, 1.70, 1.76, 2.08), '#4c5154').screws(1.73, 8, circ=0.7, first=0.0625, d=0.011).screws(2.10, 8, circ=0.6, first=0.0625, d=0.009).screws(2.36, 8, circ=0.55, first=0.0625, d=0.009)
    k.hatch(0.30, 0.56, -0.09, 0.09, '#4c5154')
    for t in (0.20, 0.70):
        k.hatch(1.84, 2.02, t, t + 0.10, '#4c5154')
    k.wear(1.2, 0.8)


def hgk82(q, A, k):
    o, seg = Shape(), 28 if q else 8
    s0 = 0.17
    body = [b for b in bomb(MK82, s0, q) if b[0] > 0.23]
    if q:
        d = say(A, k, seg, 0.1365, 1.06, 1.42, 3, [('HGK-82', 0.034, 0.02), ('500 LB  MK 82', 0.018, 0.02), ('BURADAN KALDIR   BASMA', 0.011, 0.02)], STENCIL)
        o.revolve([(0, 0, None), (0.010, 0.012, None), (0.10, 0.044, None), (0.215, 0.0815, None), (0.225, 0.086, None)] + [(s, r + (0.003 if s < 0.62 else 0), c) for s, r, c in body]
                  + [(1.705, 0.112, None), (1.80, 0.112, None), (2.08, 0.107, None), (2.45, 0.097, None), (2.56, 0.092, C['kitpale']), (2.587, 0.080, C['kitpale']), (2.587, 0.062, C['black']), (2.50, 0.058, C['black']), (2.50, 0, C['black'])], seg, k, d)
    else:
        o.revolve([(0, 0, None), (0.225, 0.086, None)] + body + [(2.08, 0.107, None), (2.56, 0.092, C['black']), (2.587, 0.06, C['black'])], seg, k)
    fins(o, CROSS, [(2.18, 0.092), (2.360, 0.220), (2.500, 0.220), (2.415, 0.090)], 0.014, C['kitpale'], q, tip=0.006)
    if q:
        for a in CROSS:
            o.stub(a, 2.31, 0.09, 0.110, 0.034, C['kitpale'], 10, 0.85)
        for a in (90, 270):                                                                                               # the strakes of the nose collar
            o.blade(a, [(0.29, 0.090), (0.33, 0.128), (0.62, 0.150), (0.635, 0.122)], 0.007, C['kitpale'], 0.006)
        for s, r in ((0.265, 0.092), (0.585, 0.123)):                                                                      # the clamps on top of it
            o.fairing(0, s, s + 0.05, 0.024, r, 0.018, C['steel'], 0.012, 0.012)
        o.fairing(0, 1.60, 1.84, 0.026, 0.110, 0.022, C['kitpale'], 0.04, 0.03)
        o.stub(0, 1.71, 0.12, 0.143, 0.016, C['black'], 8)
    lugs(o, s0 + 0.685, 0.356, 0.1355, 0.171, far=not q)
    return o


def paint_hgk84(k):
    c = 1.4
    k.base((0, KIT), (0.2, OLIVE), (1.30, SHELL), (2.40, OLIVE), (2.70, KIT)).band(0.40, 0.45, YELLOW)
    for t in (0.16, 0.66):                                                                                                # windows of the shell
        k.hatch(1.50, 1.74, t, t + 0.16, fill=OLIVE).hatch(1.88, 2.29, t, t + 0.16, fill=OLIVE)
    k.joints((0.2, 1.30, 2.40, 2.70, 2.76, 3.24), w=0.004)
    k.screws(1.33, 16, circ=c, d=0.012).screws(2.37, 16, circ=c, d=0.012).screws(2.73, 12, circ=c, d=0.014).screws(3.27, 8, circ=1.0, first=0.0625, d=0.012)
    k.row(0.36, 1.36, 2.34, 9, circ=c, d=0.012).row(0.64, 1.36, 2.34, 9, circ=c, d=0.012)
    for t in (0.20, 0.70):
        k.hatch(2.86, 3.10, t, t + 0.10)
    k.wear(1.3, 0.9)


def hgk84(q, A, k):
    o, seg = Shape(), 28 if q else 10
    s0 = 0.215
    r = lambda s, r: r + (0.007 if 1.29 < s < 2.41 else 0)
    body = bomb(MK84, s0, q)
    if q:
        d = say(A, k, seg, 0.21, 0.66, 1.12, 3, [('HGK-84', 0.050, 0.02), ('2000 LB  MK 84', 0.022, 0.02), ('BURADAN KALDIR   BASMA', 0.013, 0.02)], STENCIL)
        body = [b for b in body if b[0] < 1.29] + [(1.300, 0.2215, C['shell']), (1.302, 0.229, None)] + [(b[0], r(b[0], b[1]), None) for b in body if 1.31 < b[0] < 2.39] + [(2.398, 0.224, C['shell']), (2.40, 0.217, None)] + [b for b in body if b[0] > 2.405]
        o.revolve([(0, 0, None), (0.012, 0.010, None), (0.200, 0.066, None)] + body + [(2.70, 0.200, None), (2.76, 0.196, None), (3.00, 0.162, None), (3.24, 0.130, None), (3.60, 0.106, None), (3.74, 0.100, C['kit']), (3.80, 0.092, C['kit']), (3.80, 0.066, C['black']), (3.70, 0.06, C['black']), (3.70, 0, C['black'])], seg, k, d)
    else:
        o.revolve([(0, 0, None)] + body + [(3.24, 0.130, None), (3.78, 0.096, C['black']), (3.80, 0.06, C['black'])], seg, k)
    fins(o, CROSS, [(3.31, 0.118), (3.585, 0.3275), (3.816, 0.3275), (3.690, 0.100)], 0.018, C['kit'], q, tip=0.007)
    for a in (58, 302, 128, 232):                                                                                         # strakes along the shell
        o.blade(a, [(1.30, 0.222), (1.42, 0.256), (2.36, 0.258), (2.44, 0.214)], 0.009, C['shell'], 0.008, coarse=not q)
    if q:
        for a in CROSS:
            o.stub(a, 3.52, 0.10, 0.128, 0.040, C['kit'], 10, 0.85)
        for s in (1.40, 1.80, 2.26):                                                                                      # buckles of the straps
            for a in (112, 248):
                o.box(s, s + 0.030, -0.040, 0.040, 0.225, 0.250, C['steel'], a)
                o.box(s + 0.008, s + 0.022, -0.055, 0.02, 0.245, 0.256, C['bare'], a)
        o.fairing(0, 2.30, 2.80, 0.045, 0.212, 0.026, C['olive'], 0.05, 0.05)
        o.stub(0, 2.35, 0.22, 0.252, 0.022, C['black'], 8)
    lugs(o, s0 + 1.075, 0.762, 0.2285, 0.276, big=True, far=not q)
    return o


def paint_kgk82(k):
    k.base((0, KIT), (0.21, '#4d5135'), (1.70, KIT)).band(0.30, 0.345, YELLOW)
    k.joints((0.21, 1.70, 1.76, 2.05), '#3c4144').screws(1.73, 8, circ=0.7, first=0.0625, d=0.011).screws(2.07, 8, circ=0.55, first=0.0625, d=0.009)
    for t in (0.20, 0.70):
        k.hatch(1.82, 1.99, t, t + 0.10, '#3c4144')
    k.wear(1.2, 0.8)


def kgk82(q, A, k):
    o, seg = Shape(), 28 if q else 8
    s0, g = 0.17, C['kit']
    body = [b for b in bomb(MK82, s0, q) if b[0] > 0.21]
    if q:
        d = say(A, k, seg, 0.1365, 0.94, 1.30, 3, [('KGK-82', 0.034, 0.02), ('500 LB  MK 82', 0.018, 0.02), ('BURADAN KALDIR   BASMA', 0.011, 0.02)], STENCIL, (102, 258))
        o.revolve([(0, 0, None), (0.010, 0.010, None), (0.205, 0.0795, None)] + body + [(1.705, 0.111, None), (1.80, 0.109, None), (2.05, 0.093, None), (2.20, 0.085, None), (2.545, 0.080, g), (2.58, 0.068, g), (2.58, 0.052, C['black']), (2.50, 0.048, C['black']), (2.50, 0, C['black'])], seg, k, d)
    else:
        o.revolve([(0, 0, None), (0.205, 0.0795, None)] + body + [(2.10, 0.089, None), (2.55, 0.080, C['black']), (2.58, 0.05, C['black'])], seg, k)
    fins(o, CROSS, [(2.165, 0.078), (2.330, 0.350), (2.460, 0.350), (2.345, 0.076)], 0.016, g, q, tip=0.007)
    # the back: a cover over the bomb from which the wings unfold
    n = 5 if q else 3
    def hump(s, w, base, top):
        side = [(w * math.cos(math.pi / 2 * i / n) ** 0.7 if i < n else 0.0, base + (top - base) * math.sin(math.pi / 2 * i / n) ** 0.8) for i in range(n + 1)]
        return s, [(-x, z) for x, z in side] + [(x, z) for x, z in reversed(side[:-1])]
    rows = [hump(0.42, 0.02, 0.085, 0.112), hump(0.52, 0.085, 0.060, 0.162), hump(0.64, 0.118, 0.050, 0.206), hump(0.80, 0.134, 0.045, 0.234), hump(1.00, 0.141, 0.045, 0.245),
            hump(1.24, 0.141, 0.045, 0.241), hump(1.46, 0.132, 0.045, 0.224), hump(1.60, 0.110, 0.055, 0.198), hump(1.70, 0.070, 0.080, 0.150)]
    o.loft([(s, p) for s, p in (rows if q else rows[::2])], g)
    for x in (-1, 1):                                                                                                     # the wings lie folded, one a little over the other
        z, lie = 0.218 + 0.012 * x, [(1.17, 0.045), (1.23, 0.158), (2.46, 0.112), (2.555, 0.020), (2.52, 0.012)]
        o.blade(90 * x, lie, 0.016, g, 0.012, 0.012, FIN['folded'], z=z, coarse=not q)
    if q:
        for a in CROSS:
            o.stub(a, 2.27, 0.076, 0.100, 0.032, g, 10, 0.85)
        o.stub(0, 1.26, 0.225, 0.249, 0.055, C['steel'], 14, 0.92)                                                          # the pivot
        o.fairing(0, 1.66, 1.90, 0.034, 0.108, 0.034, C['olive'], 0.03, 0.03)
        o.stub(0, 1.77, 0.13, 0.154, 0.018, C['black'], 8)
    lugs(o, 1.02, 0.356, 0.240, 0.285, far=not q)
    return o


def paint_teber82(k):
    pale, c = '#c6ccce', 0.84
    k.base((0, pale), (0.526, '#4b5034'), (1.65, pale)).band(0.60, 0.645, YELLOW)
    k.band(0.726, 0.752, pale).band(1.245, 1.271, pale)
    k.joints((0.236, 0.526, 0.725, 0.753, 1.244, 1.272, 1.65, 2.04, 2.355), '#4c5154')
    for t in (0.137, 0.823):                                                                                              # cut-outs beside the ribs only: three above, two below
        for s in (0.270, 0.350, 0.430):
            k.hatch(s, s + 0.052, t, t + 0.04, fill='#4b5034')
    for t in (0.323, 0.637):
        for s in (0.280, 0.400):
            k.hatch(s, s + 0.090, t, t + 0.04, fill='#4b5034').band(s + 0.040, s + 0.050, pale, 1, t, t + 0.04)
    k.screws(1.69, 8, circ=0.75, first=0.0625, d=0.011).screws(2.07, 8, circ=0.7, first=0.0625, d=0.009).screws(0.22, 8, circ=0.5, d=0.008)
    for t in (0.20, 0.70):
        k.hatch(1.78, 1.98, t, t + 0.10, '#4c5154')
    k.wear(1.1, 0.7)


def teber82(q, A, k):
    o, seg = Shape(), 24 if q else 8
    g, p = C['glass'], C['kitpale']
    s0 = 0.27
    body = [b for b in bomb(MK82, s0, q, 0.0, 1.38) if b[0] > 0.53]
    if q:
        d = say(A, k, seg, 0.1365, 0.84, 1.20, 3, [('TEBER-82', 0.034, 0.02), ('500 LB  MK 82', 0.018, 0.02), ('BURADAN KALDIR   BASMA', 0.011, 0.02)], STENCIL)
        o.revolve([(0, 0, g), (0.001, 0.028, g), (0.003, 0.034, C['black']), (0.004, 0.040, None), (0.016, 0.054, None), (0.040, 0.066, None), (0.070, 0.071, None), (0.234, 0.0715, None), (0.238, 0.088, None), (0.38, 0.112, None), (0.526, 0.1265, None), (0.528, 0.1215, None)]
                  + body + [(1.652, 0.128, None), (1.80, 0.124, None), (2.04, 0.115, None), (2.36, 0.099, None), (2.66, 0.086, p), (2.70, 0.082, p), (2.70, 0.060, C['black']), (2.62, 0.056, C['black']), (2.62, 0, C['black'])], seg, k, d)
    else:
        o.revolve([(0, 0, g), (0.003, 0.034, None), (0.050, 0.068, None), (0.236, 0.0715, None), (0.526, 0.1265, None)] + body[1:] + [(2.04, 0.115, None), (2.67, 0.085, C['black']), (2.70, 0.06, C['black'])], seg, k)
    fins(o, CROSS, [(2.21, 0.098), (2.47, 0.312), (2.70, 0.316), (2.672, 0.084)], 0.016, p, q, tip=0.007)
    if q:
        for a in CROSS:
            o.stub(a, 2.43, 0.09, 0.116, 0.042, p, 12, 0.85)
            o.blade(a, [(0.245, 0.085), (0.250, 0.104), (0.520, 0.146), (0.526, 0.120)], 0.010, p, 0.006)                     # ribs of the nose collar
        for s in (0.728, 1.247):                                                                                          # straps and their screws
            o.revolve([(s, 0.134, p), (s + 0.002, 0.1395, p), (s + 0.020, 0.1395, p), (s + 0.022, 0.134, p)], seg)
            for x in (-1, 1):
                o.box(s - 0.004, s + 0.026, x * 0.040 - 0.012, x * 0.040 + 0.012, 0.125, 0.146, C['steel'])
        o.fairing(0, 1.60, 1.92, 0.036, 0.122, 0.030, p, 0.03, 0.04)
        o.stub(0, 1.64, 0.14, 0.172, 0.020, C['black'], 8)
        o.stub(0, 1.82, 0.14, 0.158, 0.030, p, 10)
    lugs(o, s0 + 0.60, 0.356, 0.1355, 0.171, far=not q)
    return o


# ---- cruise missiles ---------------------------------------------------------------------------------------------------------------

def _paint_som(k, girth=1.5):
    k.base((0, SOM_GREY)).band(1.02, 1.07, YELLOW)
    k.joints((0.42, 1.0, 1.95, 2.95, 3.45), '#4a4f52', 0.65, w=0.004)
    for s in (0.44, 0.98, 1.10, 1.93, 1.97, 2.93, 2.97, 3.43):
        k.screws(s, 20, '#4a4f52', 0.6, circ=girth, d=0.010)
    for t in (0.20, 0.72):
        k.hatch(0.60, 0.80, t, t + 0.08, '#4a4f52').hatch(2.15, 2.45, t + 0.02, t + 0.08, '#4a4f52').hatch(3.05, 3.30, t, t + 0.08, '#4a4f52')
    k.hatch(1.30, 1.75, 0.44, 0.56, '#4a4f52').hatch(0.60, 0.82, 0.46, 0.54, '#4a4f52').wear(1.0, 0.7)


def paint_som(k):
    _paint_som(k)


def paint_somj(k):
    _paint_som(k)


def _hull(o, A, k, q, rows, rake, name):
    """Body of a cruise missile: rows [(s, top half width, bottom half width, z0, z1, corner)], the face raked back below, a dark window in it."""
    n = 4 if q else 2
    side = 0.15
    secs = []
    for i, (s, top, bottom, z0, z1, r) in enumerate(rows):
        back = max(0.0, 1 - i / 2.0) * rake
        at = (lambda s, z1, back: (lambda x, z: s + (z1 - z) * back))(s, z1, back) if back else s
        secs.append((at, rounded(top, bottom, z0, z1, r, n, side), None))
    d = []
    if q:
        s0, s1 = 1.22, 1.90
        for face, left in ((n, False), (3 * n + 2, True)):
            t = 0.25 if not left else 0.75
            words = [(name, 0.075, 0.03), ('BURADAN KALDIR     BASMA     BOYAMA', 0.014, 0.03)]
            d.append((s0, s1, face, 1, A.words(k, s0, s1, t - 0.05, t + 0.05, side, words, '#d9dcdc', left)))
    top = rows[2][1] - rows[2][5]
    o.grid(secs, k, d, top / 1.5)
    s, w, b, z0, z1, r = rows[0]                                                                                           # the window, a little inside its frame
    f = lambda m: [(x * m, (z - (z0 + z1) / 2) * m + (z0 + z1) / 2) for x, z in rounded(w, b, z0, z1, r, n)]
    at = lambda lift: (lambda x, z: s + (z1 - z) * rake - lift)
    o.grid([(at(0.001), f(0.93), C['glass']), (at(0.004), f(0.90), C['glass'])])


def nozzle(o, s0, s1, w, z0, z1):
    """The tail pipe from afar: grey sides, a dark end."""
    p = [(-w, z0), (w, z0), (w, z1), (-w, z1)]
    o._add([(x, s, z) for s in (s0, s1) for x, z in p], [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4, 5, 6, 7)], [C['som']] * 4 + [C['black']])


def som(q, A, k):
    o, g = Shape(), C['som']
    rows = [(0.0, 0.150, 0.125, -0.125, 0.060, 0.030), (0.10, 0.172, 0.146, -0.160, 0.098, 0.040), (0.36, 0.200, 0.168, -0.190, 0.155, 0.050), (0.80, 0.210, 0.178, -0.200, 0.186, 0.050),
            (2.85, 0.210, 0.178, -0.200, 0.190, 0.050), (3.30, 0.192, 0.160, -0.170, 0.186, 0.050), (3.72, 0.150, 0.125, -0.115, 0.168, 0.050), (3.955, 0.112, 0.092, -0.066, 0.146, 0.045)]
    _hull(o, A, k, q, rows, 0.62, 'SOM')
    if q:
        o.revolve([(3.94, 0.070, g), (4.0, 0.064, C['steel']), (4.0, 0.052, C['soot']), (3.92, 0.044, C['black']), (3.92, 0, C['black'])], 16, z=0.040)
    else:
        nozzle(o, 3.955, 4.0, 0.06, -0.02, 0.10)
    # the back with the folded wings under its edges
    n = 4 if q else 2
    def hump(s, w, top, base=0.17):
        side = [(w * math.cos(math.pi / 2 * i / n) ** 0.6 if i < n else 0.0, base + (top - base) * math.sin(math.pi / 2 * i / n) ** 0.75) for i in range(n + 1)]
        return s, [(-x, z) for x, z in side] + [(x, z) for x, z in reversed(side[:-1])]
    rows = [hump(1.00, 0.02, 0.182), hump(1.18, 0.105, 0.212), hump(1.42, 0.142, 0.250), hump(1.75, 0.158, 0.272), hump(2.30, 0.158, 0.274), hump(2.80, 0.150, 0.262), hump(3.10, 0.120, 0.236), hump(3.30, 0.05, 0.196)]
    o.loft(rows if q else rows[::3] + [rows[-1]], g)
    for x in (-1, 1):
        o.blade(90 * x, [(1.86, 0.12), (1.93, 0.232), (3.62, 0.215), (3.72, 0.140), (3.66, 0.05)], 0.018, g, 0.014, 0.012, FIN['folded'], z=0.207, coarse=not q)
        if q:
            o.blade(90 * x, [(1.72, 0.12), (1.76, 0.170), (2.62, 0.170), (2.66, 0.12)], 0.030, g, 0.010, 0.026, z=0.222)       # lip of the cover over the wing's root
    for a, r in ((52, 0.40), (308, 0.40), (128, 0.38), (232, 0.38)):
        o.blade(a, [(3.46, 0.150), (3.735, r), (3.875, r), (3.755, 0.130)], 0.018, g, 0.014, 0.008, FIN['fin'], z=0.03, coarse=not q)
    # the air intake under the belly
    m = lambda w, d: [(-w, -0.185), (w, -0.185), (w, -0.20 - d * 0.6), (w * 0.72, -0.20 - d), (-w * 0.72, -0.20 - d), (-w, -0.20 - d * 0.6)]
    o.grid([(lambda x, z: 2.32 + (-0.185 - z) * 0.55, m(0.098, 0.100), g), (2.48, m(0.104, 0.102), g), (2.70, m(0.094, 0.082), g), (2.98, m(0.045, 0.004), g)])
    o.grid([(lambda x, z: 2.314 + (-0.185 - z) * 0.55, [(x * 0.86, z * 0.985 - 0.001) for x, z in m(0.098, 0.096)], C['black']), (lambda x, z: 2.318 + (-0.185 - z) * 0.55, [(x * 0.86, z * 0.985 - 0.001) for x, z in m(0.098, 0.096)], C['black'])])
    if q:
        o.box(2.90, 3.02, -0.03, 0.03, 0.23, 0.262, C['black'])
        for a in (52, 308, 128, 232):
            o.stub(a, 3.64, 0.12, 0.178, 0.034, g, 10, 0.85)
    if q:                                                                                                                 # (afar the pylon hides them)
        lugs(o, 1.62, 0.762, 0.264, 0.318, big=True)
    return o


def somj(q, A, k):
    o, g = Shape(), C['som']
    rows = [(0.0, 0.140, 0.120, -0.120, 0.040, 0.028), (0.12, 0.166, 0.142, -0.152, 0.082, 0.036), (0.42, 0.198, 0.170, -0.180, 0.142, 0.045), (0.95, 0.212, 0.184, -0.190, 0.186, 0.045),
            (2.80, 0.212, 0.184, -0.190, 0.196, 0.045), (3.25, 0.192, 0.165, -0.165, 0.186, 0.045), (3.62, 0.158, 0.135, -0.125, 0.164, 0.045), (3.86, 0.125, 0.105, -0.085, 0.136, 0.045)]
    _hull(o, A, k, q, rows, 0.66, 'SOM-J')
    if q:
        o.revolve([(3.84, 0.074, g), (3.90, 0.068, C['steel']), (3.90, 0.054, C['soot']), (3.82, 0.046, C['black']), (3.82, 0, C['black'])], 16, z=0.026)
    else:
        nozzle(o, 3.86, 3.90, 0.06, -0.03, 0.08)
    for x in (-1, 1):                                                                                                     # the wings lie folded over the shoulders, their tips at the tail's fins
        o.blade(90 * x, [(2.00, 0.125), (2.10, 0.205), (2.40, 0.232), (3.28, 0.226), (3.46, 0.182), (3.40, 0.125)], 0.018, g, 0.014, 0.011, FIN['folded'], z=0.204, coarse=not q)
        if q:                                                                                                             # the blister under the wing's root
            o.revolve([(1.96, 0, g), (1.99, 0.018, g), (2.06, 0.032, g), (2.18, 0.038, g), (2.36, 0.031, g), (2.54, 0.015, g), (2.66, 0, g)], 12, x=x * 0.196, z=0.162)
        # an air intake on each flank: its mouth slants back outwards and down, and stands off the skin
        m = lambda a, b, h: [(a, -h), (b, -h), (b, h), (a, h)]
        turn = lambda poly: [(p * x, z + 0.005) for p, z in poly]
        mouth = lambda s: lambda p, z: s + (abs(p) - 0.226) * 0.75 - z * 0.16
        o.grid([(mouth(2.85), turn(m(0.226, 0.288, 0.106)), g), (3.06, turn(m(0.222, 0.284, 0.102)), g), (3.14, turn(m(0.170, 0.274, 0.096)), g), (3.30, turn(m(0.150, 0.224, 0.076)), g), (3.44, turn(m(0.120, 0.166, 0.048)), g)])
        hole = m(0.233, 0.281, 0.097)
        o.grid([(mouth(2.846), turn(hole), C['black']), (mouth(2.850), turn(hole), C['black'])])
        if q:
            o.box(2.93, 3.10, x * 0.200 - 0.030, x * 0.200 + 0.030, -0.080, 0.090, C['jet2'])                                 # what holds it off
    for a, r in ((48, 0.395), (312, 0.395), (132, 0.375), (228, 0.375)):                                                  # four large folding fins, four small ones behind them
        o.blade(a, [(3.36, 0.150), (3.700, r), (3.815, r), (3.620, 0.130)], 0.018, g, 0.014, 0.008, FIN['fin'], z=0.02, coarse=not q)
        o.blade(a, [(3.675, 0.105), (3.815, r - 0.125), (3.890, r - 0.125), (3.805, 0.095)], 0.013, g, 0.010, 0.006, FIN['fin'], z=0.02, coarse=not q)
    if q:
        for a in (48, 312, 132, 228):                                                                                     # the hinges they fold about
            o.fairing(a, 3.33, 3.66, 0.030, 0.165, 0.022, g, 0.05, 0.05)
            side = 0.020 if a in (48, 228) else -0.020
            x, z = polar(a, 0.192, side)
            o.revolve([(3.36, 0, g), (3.37, 0.011, g), (3.62, 0.011, g), (3.63, 0, g)], 8, x=x, z=z + 0.02)
        o.fairing(0, 2.62, 2.90, 0.045, 0.192, 0.020, C['steel'], 0.04, 0.04)
        o.fairing(0, 1.08, 1.24, 0.050, 0.187, 0.018, g, 0.03, 0.03)                                                         # two pads on the back
        o.fairing(0, 1.70, 2.02, 0.070, 0.190, 0.034, g, 0.07, 0.07)
        o.fairing(180, 2.95, 3.2, 0.04, 0.185, 0.02, g, 0.05, 0.05)
    if q:                                                                                                                 # (afar the pylon hides them)
        lugs(o, 1.62, 0.762, 0.188, 0.245, big=True)
    return o


# ---- what carries them ------------------------------------------------------------------------------------------------------------

def _round(w, z0, z1, c):
    """Rectangle with cut corners, clockwise from the top's middle, where a strip begins."""
    return [(0, z1), (w - c, z1), (w, z1 - c), (w, z0 + c), (w - c, z0), (-w + c, z0), (-w, z0 + c), (-w, z1 - c), (-w + c, z1)]


def paint_launcher(k):
    c = 0.40
    k.base((0, JET))
    for t in (0.17, 0.33, 0.67, 0.83):                                                                                    # rows of screws along the edges of the sides
        k.row(t, 0.06, 2.64, 36, '#3f4446', 0.6, circ=c)
    for t in (0.20, 0.71):
        for s, e in ((0.48, 0.72), (0.80, 1.12), (1.30, 1.46), (1.72, 2.10), (2.20, 2.38)):
            k.hatch(s, e, t, t + 0.09, fill=JET2 if s in (0.80, 1.72) else None)
    k.joints((0.40, 1.22, 2.43)).wear(1.3, 1.0)


def launcher(q, A, k):
    """LAU-129 rail; z = 0 is the face the missile's hangers slide in, the wing or adapter is above."""
    o, j = Shape(), C['jet']
    rows = [(0, 0.034, 0.003, 0.090), (0.015, 0.040, 0.0, 0.115), (0.045, 0.041, 0.0, 0.139), (0.10, 0.041, 0.0, 0.154), (1.35, 0.041, 0.0, 0.154), (2.684, 0.041, 0.0, 0.154), (2.692, 0.038, 0.003, 0.151)]     # both ends blunt, the front's upper edge round
    o.grid([(s, _round(w, z0, z1, 0.008), None) for s, w, z0, z1 in (rows if q else [rows[i] for i in (0, 3, -1)])], k)
    for x in (-1, 1):                                                                                                     # flanges above and below
        for z0, z1 in ((0.0, 0.012), (0.140, 0.154)):
            o.box(0.12 if z0 else 0.03, 2.67, x * 0.043 - 0.006, x * 0.043 + 0.006, z0, z1, j)
    if q:
        for x in (-1, 1):                                                                                                 # the slot between the lips
            o.box(0.0, 2.692, x * 0.0275 - 0.0095, x * 0.0275 + 0.0095, -0.004, 0.001, C['jet2'])
            o.box(1.22, 1.30, x * 0.043 - 0.004, x * 0.043 + 0.004, 0.02, 0.135, C['jet2'])
        o.box(-0.0005, 2.6925, -0.017, 0.017, -0.0015, 0.001, C['black'])
        for s in (0.70, 1.48, 2.10):                                                                                      # bolts to the wing
            o.stub(0, s, 0.15, 0.158, 0.012, C['steel'], 6)
        o.box(1.05, 1.17, -0.012, 0.012, -0.003, 0.02, C['steel'])
    return o


def paint_adapter(k):
    k.base((0, JET))
    for t in (0.13, 0.40, 0.60, 0.87):
        k.row(t, 0.16, 0.80, 9, '#3f4446', 0.6, d=0.009, circ=0.5)
    for t in (0.22, 0.70):
        k.hatch(0.33, 0.45, t, t + 0.08).hatch(0.60, 0.72, t, t + 0.08)
    k.joints((0.265, 0.53), w=0.003).wear(1.3, 1.0)


def adapter(q, A, k):
    """16S301: from the wing (z = 0.20) to a launcher's back (z = 0) at stations 2 and 8."""
    o = Shape()
    o.grid([(s, _round(w, z0, z1, 0.006), None) for s, w, z0, z1 in ((0, 0.005, 0.0, 0.05), (0.06, 0.020, 0.0, 0.14), (0.13, 0.034, 0.0, 0.20), (0.22, 0.040, 0.0, 0.22), (0.80, 0.040, 0.0, 0.22), (0.87, 0.028, 0.0, 0.22))], k)
    if q:
        for x in (-1, 1):
            o.box(0.14, 0.82, x * 0.044 - 0.007, x * 0.044 + 0.007, 0.0, 0.012, C['jet'])
            for s in (0.26, 0.70):
                o.stub(90 * x, s, 0.036, 0.047, 0.016, C['steel'], 8)
                o.v[-16:] = [(a, b, c + 0.06) for a, b, c in o.v[-16:]]
    return o


def paint_pylon(k):
    k.base((0, JET))
    for t in (0.10, 0.90):
        k.row(t, 0.95, 1.92, 22, '#3f4446', 0.55, d=0.009, circ=1.0)
    for t in (0.40, 0.60):
        k.row(t, 1.05, 1.95, 16, '#3f4446', 0.55, d=0.009, circ=1.0)
    for t in (0.18, 0.68):
        k.hatch(1.10, 1.32, t, t + 0.14).hatch(1.45, 1.75, t + 0.02, t + 0.15)
    k.joints((1.02, 1.86)).hatch(1.80, 2.00, 0.20, 0.31, fill=JET2).hatch(1.80, 2.00, 0.69, 0.80, fill=JET2).wear(1.4, 1.1)


def pylon(q, A, k):
    """Weapon pylon 16S1700 (z = 0: its foot, where the lugs go in; the wing is at 0.42): the foot reaches
    furthest forward, the front edge runs from it up and back to the wing (photo: ref.json)."""
    o = Shape()
    edge = lambda s: 0.06 + (s - 0.17) * 0.45                                                                              # the front edge, from the foot to the wing
    rows = [(0.17, 0.010, 0.0, 0.06), (0.24, 0.028, 0.0, edge(0.24)), (0.42, 0.050, 0.0, edge(0.42)), (0.70, 0.064, 0.0, edge(0.70)), (0.97, 0.068, 0.0, 0.42), (1.72, 0.068, 0.0, 0.42)]
    aft = lambda foot: lambda x, z: foot - 0.12 * z / 0.42                                                                 # the rear edge: the foot runs on to it, it slopes forward going up
    rows += [(aft(2.05), 0.050, 0.0, 0.42), (aft(2.165), 0.018, 0.0, 0.42), (aft(2.17), 0.012, 0.0, 0.42)]
    o.grid([(s, _round(w, z0, z1, min(0.012, w * 0.4)), None) for s, w, z0, z1 in (rows if q else [rows[i] for i in (0, 2, 4, 5, 8)])], k)
    if q:
        for s in (0.90, 1.34):                                                                                            # ledges of the sway braces (screws and pads: brace)
            for x in (-1, 1):
                ledge = lambda w, h: [(x * 0.050, 0.008 + h), (x * w, 0.008 + h * 0.4), (x * w, -0.003), (x * 0.050, -0.003)]
                o.grid([(e, ledge(w, h), C['jet']) for e, w, h in ((s - 0.16, 0.058, 0.004), (s - 0.02, 0.112, 0.026), (s + 0.065, 0.112, 0.026), (s + 0.20, 0.058, 0.004))])      # flared, pointed at both ends
        for s, z in ((0.80, 0.150), (1.26, 0.165)):                                                                       # blisters on the flanks
            for x in (-1, 1):
                o.revolve([(s, 0, C['jet']), (s + 0.03, 0.020, C['jet']), (s + 0.11, 0.029, C['jet']), (s + 0.20, 0.018, C['jet']), (s + 0.27, 0, C['jet'])], 10, x=x * 0.064, z=z)
        for s in (0.942, 1.298):                                                                                          # where the hooks are
            o.box(s - 0.045, s + 0.045, -0.016, 0.016, -0.0025, 0.01, C['black'])
        o.stub(180, 1.12, -0.01, 0.006, 0.022, C['steel'], 10)
        o.box(1.50, 1.60, -0.02, 0.02, -0.004, 0.01, C['black'])
        o.tube([(0.0, 1.55, 0.0), (0.02, 1.58, -0.022), (0.03, 1.64, -0.022), (0.03, 1.70, 0.004)], 0.007, C['black'], 5)
    return o


def paint_ter(k):
    k.base((0, JET))
    for t in (0.14, 0.36, 0.64, 0.86):
        k.row(t, 0.20, 1.40, 18, '#3f4446', 0.6, d=0.009, circ=0.7)
    k.hatch(0.24, 0.36, 0.2, 0.3).hatch(0.24, 0.36, 0.7, 0.8).joints((0.17, 1.41)).wear(1.6, 1.2)


def ter(q, A, k, cap=False):
    """Triple ejector rack: beam with three ejector units (down, and a shoulder on each side), as long as keeps the fins of three
    Mk 82 apart (mounts.js: TER.arm). cap: as on the F-4, no fairing but a blunt round end."""
    o, j2 = Shape(), C['jet2']
    rows = [(0.24, 0.066, -0.178, -0.012), (0.26, 0.068, -0.180, -0.010), (1.42, 0.068, -0.180, -0.010), (1.54, 0.045, -0.150, -0.030), (1.60, 0.018, -0.120, -0.060)]
    if cap:
        rows = [(0.030, 0.026, -0.140, -0.050), (0.040, 0.044, -0.159, -0.031), (0.070, 0.059, -0.173, -0.017), (0.110, 0.066, -0.179, -0.011), (0.160, 0.068, -0.180, -0.010)] + rows[2:]
    o.grid([(s, _round(w, z0, z1, min(0.028, w * 0.5)), None) for s, w, z0, z1 in (rows if q else [rows[i] for i in (0, 3, 5, 7)] if cap else rows[1:3] + [rows[-1]])], k)
    # the fairing: its point ahead of the pylon's nose, a ridge along the middle, down and back into the lower ejector
    nose = lambda w, top, ridge, low, keel: [(w * 0.62, top), (w, ridge), (keel, low), (-keel, low), (-w, ridge), (-w * 0.62, top)]
    if not cap:
        o.grid([(s, nose(*p), C['jet']) for s, *p in ((-0.20, 0.004, -0.050, -0.058, -0.066, 0.002), (-0.05, 0.036, -0.022, -0.075, -0.128, 0.012), (0.12, 0.060, -0.013, -0.095, -0.220, 0.022), (0.28, 0.0705, -0.012, -0.110, -0.296, 0.030), (0.45, 0.0705, -0.012, -0.120, -0.313, 0.032))])
    for roll in (0, 60, 300):
        if not q:
            o.add(Shape().box(0.38, 1.24, -0.034, 0.034, -0.215, -0.06, j2), z=-0.095, roll=roll)
            continue
        u = Shape().loft([(s, _round(w, -z, -0.06, 0.008)) for s, w, z in ((0.36, 0.020, 0.16), (0.42, 0.034, 0.215), (1.20, 0.034, 0.215), (1.26, 0.020, 0.16))], j2)
        if q:
            for s in (0.44, 1.12):
                for x in (-1, 1):
                    u.grid([(e, [(x * 0.030, -0.195), (x * 0.090, -0.217), (x * 0.090, -0.229), (x * 0.030, -0.213)], C['steel']) for e in (s, s + 0.035)])
                    u.tube([(x * 0.086, s + 0.018, -0.203), (x * 0.080, s + 0.018, -0.241)], 0.007, C['bare'], 5)
            for s in (0.622, 0.978):
                u.box(s - 0.035, s + 0.035, -0.012, 0.012, -0.2175, -0.205, C['black'])
            u.stub(180, 0.80, 0.205, 0.230, 0.016, C['bare'], 8)                                                             # foot of the ejector
        o.add(u, z=-0.095, roll=roll)
    if q:
        for x in (-1, 1):                                                                                                 # plates with the instructions, a knob, the cable to the aft units
            for s0, s1, z0, z1 in ((1.275, 1.340, -0.150, -0.045), (1.350, 1.410, -0.150, -0.080)):
                o.box(s0, s1, x * 0.069 - 0.0015, x * 0.069 + 0.0015, z0, z1, C['black'])
                for z in (z0 + 0.018, (z0 + z1) / 2, z1 - 0.018):                                                          # lines of white on them
                    o.box(s0 + 0.008, s1 - 0.008, x * 0.0705 - 0.0006, x * 0.0705 + 0.0006, z - 0.002, z + 0.002, C['white'])
            o.box(1.365, 1.395, x * 0.076 - 0.007, x * 0.076 + 0.007, -0.066, -0.040, C['steel'])
            o.tube([(x * 0.060, 1.22, -0.200), (x * 0.074, 1.29, -0.182), (x * 0.074, 1.42, -0.172), (x * 0.050, 1.50, -0.150)], 0.006, C['black'], 5)
        o.tube([(0.0, 0.46, -0.010), (0.045, 0.50, -0.003), (0.045, 0.58, -0.003), (0.02, 0.62, -0.012)], 0.007, C['black'], 5)
    lugs(o, 0.622, 0.356, -0.012, 0.018, 'bare', far=not q)
    return o


def ter_f4(q, A, k):
    return ter(q, A, k, True)


def brace(lean):
    """A sway-brace screw with its pad, leaning with a round body on the right (1) or left (-1), or level for a flat back (0);
    z = 0: where the pad's middle lies on the store (mounts.js puts it there)."""
    def make(q, A, k):
        o = Shape()
        if not q:
            return o.box(-0.010, 0.010, -0.010, 0.010, 0.0, 0.10, C['bare'])
        o.tube([(0, 0, 0.008), (0, 0, 0.105)], 0.008, C['bare'], 6)
        o.box(-0.012, 0.012, -0.012, 0.012, 0.030, 0.040, C['steel'])                                                       # lock nut
        lie = [(a, z - a * 0.65 * lean) for a, z in ((-0.017, 0.0), (0.017, 0.0), (0.017, 0.010), (-0.017, 0.010))]
        return o.grid([(s, lie, C['black']) for s in (-0.021, 0.021)])
    return make


def paint_tank370(k):
    c = 2.1
    k.base((0, JET)).joints((0.62, 1.75, 2.44, 3.25, 3.99), w=0.006)
    for s in (0.65, 1.72, 1.78, 3.22, 3.28, 3.96, 4.02):
        k.screws(s, 32, '#3f4446', 0.55, circ=c, d=0.012)
    k.row(0.25, 0.62, 4.2, 44, '#3f4446', 0.4, circ=c, d=0.010).row(0.75, 0.62, 4.2, 44, '#3f4446', 0.4, circ=c, d=0.010)
    for t in (0.08, 0.86):
        k.hatch(1.95, 2.15, t, t + 0.06).hatch(3.30, 3.42, t, t + 0.05)
    k.band(2.44, 2.465, INK, 0.9, 0.18, 0.82).band(3.54, 3.565, INK, 0.9, 0.18, 0.82)                                       # black bars where a cradle takes it
    k.hatch(2.55, 2.75, 0.47, 0.53).wear(1.4, 1.2)


def tank370(q, A, k):
    """370 US gallon wing tank."""
    L, R, o = 5.30, 0.333, Shape()
    n, seg = (11 if q else 4), (32 if q else 10)
    prof = [(2.0 * (i / n) ** 1.5, R * (1 - (1 - (i / n) ** 1.5) ** 2) ** 0.60) for i in range(n + 1)]
    prof += [(4.0 + 1.28 * i / n, R - 0.123 * (i / n) ** 1.4) for i in range(n + 1)] + [(L, 0.196)]
    d = say(A, k, seg, R, 2.50, 3.06, 2, [('370 GAL  JP-8', 0.040, 0.03), ('LIFT HERE     NO STEP', 0.018, 0.03)]) if q else ()
    put = [(a, b, round(angle * seg / 360 - f / 2 - 0.5) % seg, f, cell) for a, b, angle, f, cell in d]
    o.grid([(s, circle(r, seg, 0, 0.16 * (R - r) * (s > 3)), None) for s, r in prof], k, put, 0.5 / seg)                     # the tail ends blunt
    for a in (90, 270):                                                                                                    # its two small fins
        o.blade(a, [(4.72, 0.255), (5.00, 0.360), (5.30, 0.300), (5.30, 0.190)], 0.014, C['jet'], 0.012, 0.007, FIN['fin'], coarse=not q)
    if q:
        o.fairing(0, 4.70, 5.24, 0.045, 0.232, 0.040, C['jet'], 0.25, 0.02)                                                  # where the pylon's aft pivot takes it
        o.box(5.14, 5.27, -0.018, 0.018, 0.21, 0.282, C['steel'])
        o.stub(0, 2.00, R - 0.01, R + 0.006, 0.050, C['steel'], 14)                                                         # filler cap, drain, grounding point
        o.stub(180, 3.20, R - 0.012, R - 0.001, 0.030, C['steel'], 10)
        for s in (2.12, 2.88):
            o.stub(0, s, R - 0.01, R + 0.004, 0.030, C['bare'], 10)
    return o


# name -> (maker, painter or whose strip it shares, length of its strip, where its zero is)
STORES = {
    'aim9x': (aim9x, paint_aim9x, 3.02, 1.51), 'aim9m': (aim9m, paint_aim9m, 2.85, 1.425), 'aim120c': (aim120c, paint_aim120c, 3.66, 1.83), 'aim7': (aim7, paint_aim7, 3.66, 1.83),
    'bozdogan': (bozdogan, paint_bozdogan, 3.30, 1.65), 'gokdogan': (gokdogan, paint_gokdogan, 3.70, 1.85),
    'mk82': (mk82, paint_mk82, 2.21, 0.925), 'mk84': (mk84, paint_mk84, 3.28, 1.64), 'gbu12': (gbu12, paint_gbu12, 3.33, 1.978), 'lgk82': (lgk82, paint_lgk82, 3.338, 1.669),
    'hgk82': (hgk82, paint_hgk82, 2.587, 1.2935), 'hgk84': (hgk84, paint_hgk84, 3.816, 1.908), 'kgk82': (kgk82, paint_kgk82, 2.58, 1.29), 'teber82': (teber82, paint_teber82, 2.70, 1.35),
    'som': (som, paint_som, 4.0, 2.0), 'somj': (somj, paint_somj, 3.9, 1.95),
    'launcher': (launcher, paint_launcher, 2.692, 1.346), 'adapter': (adapter, paint_adapter, 0.87, 0.44), 'pylon': (pylon, paint_pylon, 2.17, 1.12), 'ter': (ter, paint_ter, 1.60, 0.80), 'ter_f4': (ter_f4, 'ter', 1.60, 0.80), 'brace_l': (brace(-1), 'ter', 1.60, 0.0), 'brace_r': (brace(1), 'ter', 1.60, 0.0), 'brace_flat': (brace(0), 'ter', 1.60, 0.0), 'tank370': (tank370, paint_tank370, 5.30, 2.50),
}
