"""A350 flight deck. Separate rigid batches, panel controls and live instrument faces."""
from math import cos, sin
from mesh import SIDES, DARK, BLACK, GREY, STEEL, WHITE, angles, steps

from deck_kit import Panel, PANEL, BEZEL, TRIM, KEY
from deck_panel import instruments


def build(m):
    shell = m.skin
    shell.name = 'interior'
    shell.finish = 'satin'
    dash = m.part('instrument_panel', parent=shell, finish='satin')
    keys = m.part('switches', parent=shell, finish='satin')

    def knob(x, y, z, r=.015):
        keys.tube((x, y, z), (x, y, z+.011), r*1.25, BEZEL, 16)
        keys.tube((x, y, z+.011), (x, y, z+.039), r, STEEL, 12, r*.84)
        keys.box((x, y+r*.42, z+.039), (.003, r, .002), WHITE)
        for t in angles(12):
            keys.tube((x+r*1.6*sin(t), y+r*1.6*cos(t), z), (x+r*1.6*sin(t), y+r*1.6*cos(t), z+.004), .0015, GREY, 5)

    def button(x, y, z, lit=False):
        keys.box((x, y, z), (.026, .024, .012), BLACK)
        keys.box((x, y, z+.006), (.022, .02, .006), KEY)
        keys.box((x, y+.004, z+.01), (.014, .003, .002), '4cf8ba' if lit else TRIM)
        keys.box((x, y-.004, z+.01), (.01, .001, .002), GREY)

    instruments(m, dash)
    afs = Panel(dash, (0, 6.674, 3.975))
    afs.plate(0, 0, 0, 1.368, .121, .37, PANEL, .018)
    afs.bezel(m, 'fcu', 0, .019, .43, .037625, False)

    # Coaming has a curved leading edge and two padded brows. The captain looks
    # over it from eye_pilot, 4.63 m aft of the nose, down the runway.
    shell.box((0, 5.53, 4.43), (3.36, .09, 3.54), DARK)
    shell.box((0, 6.34, 5.87), (3.42, 1.88, .14), PANEL)
    shell.box((0, 7.58, 4.71), (3.25, .11, 2.21), TRIM)
    shell.box((0, 6.06, 3.43), (2.96, .93, .36), PANEL)
    dash.box((0, 6.586, 3.48), (2.69, .044, .865), BEZEL)
    for d, tag in SIDES:
        # Stitched padding, defrost vents, sunshade tracks and windshield base.
        brow = [(d*x, 6.579, 3.836-.13*max(x*x, .54)) for x in steps(.669, 1.36, 18)]
        dash.line(brow, .009, KEY)
        dash.line([(x, y-.054, z+.002) for x, y, z in brow], .003, PANEL)
        dash.patch([[(d*x, 6.57-.12*t, 3.39-.62*t-.11*x*x) for t in (0, 1)]
                    for x in steps(.08, 1.22, 16)], KEY)
        for row in range(5):
            dash.line([(d*x, 6.557-row*.005, 3.286-row*.027-.11*x*x)
                       for x in steps(.17, 1.16, 12)], .007, BLACK)
        shell.patch([[(d*x, y, z) for x, y in [(1.17, 6.355), (1.63, 6.345), (1.72, 6.27),
                     (1.71, 5.87), (1.48, 5.78), (1.17, 5.87)]] for z in (3.18, 5.76)], PANEL, True, True)
        shell.tube((d*1.362, 6.337, 3.5), (d*1.362, 6.337, 5.32), .035, KEY)
        for i in range(4):
            shell.tube((d*(1.302+i*.036), 6.34, 3.8), (d*(1.302+i*.036), 6.34, 4.9), .008, BEZEL)
        for i, x in enumerate([.312, .382, .47, .556, .63]):
            knob(d*x, 6.658, 3.975, .016 if i != 2 else .021)
            if i != 2:
                button(d*x, 6.706, 3.977, i == 1)
        # Windshield pillars with black reveal and seal strips.
        for lo, hi, radius in [((1.21, 6.41, 3.18), (1.29, 7.52, 3.93), .067),
                               ((1.61, 6.36, 4.24), (1.56, 7.51, 4.51), .054)]:
            a, b = [(d*x, y, z) for x, y, z in (lo, hi)]
            shell.tube(a, b, radius, BEZEL, 12)
            shell.tube((a[0]-d*.035, a[1], a[2]+.032), (b[0]-d*.035, b[1], b[2]+.032), radius*.73, TRIM, 10)
        shell.line([(0, 7.46, 3.48), (d*1.29, 7.47, 3.93), (d*1.63, 7.47, 4.47), (d*1.62, 7.47, 5.9)], .096, PANEL, 12)
        shell.line([(d*1.17, 6.42, 3.18), (d*1.53, 6.39, 3.72), (d*1.69, 6.36, 5.95)], .116, PANEL, 12)
        shell.box((d*1.55, 5.944, 4.57), (.36, .865, 2.26), TRIM)
        shell.box((d*1.129, 5.88, 4.56), (.485, .642, 1.79), PANEL)
        # Seat, arm rests, pedals and side-stick with trigger and thumb button.
        shell.box((d*.57, 6, 4.81), (.52, .17, .55), TRIM)
        shell.box((d*.57, 6.36, 5.04), (.56, .85, .15), DARK)
        shell.box((d*.57, 6.88, 5.01), (.34, .28, .18), TRIM)
        for s in [-1, 1]:
            shell.box((d*.57+s*.31, 6.145, 4.83), (.091, .083, .43), BEZEL)
            shell.box((d*.57+s*.117, 5.8, 3.84), (.137, .191, .047), DARK)
            for j in range(4):
                shell.box((d*.57+s*.117, 5.75+j*.035, 3.87), (.123, .012, .01), STEEL)
        x = d*1.01
        stick = m.part('stick_'+tag, (x, 6.21, 4.39), shell, 'satin')
        for j in range(5):
            h = 6.2+j*.014
            shell.tube((x, h, 4.39), (x, h+.016, 4.39), .083-.008*j, BEZEL, 14)
        stick.tube((x, 6.23, 4.39), (x, 6.41, 4.345), .033, BLACK, 14, .042)
        stick.tube((x, 6.397, 4.34), (x-d*.034, 6.436, 4.36), .044, DARK, 14)
        stick.tube((x, 6.413, 4.374), (x, 6.413, 4.393), .011, 'cb3626', 12)
    shell.tube((0, 6.42, 2.62), (0, 7.49, 3.49), .059, BEZEL, 12)
    shell.tube((0, 6.42, 2.67), (0, 7.49, 3.54), .044, TRIM, 10)
    for i in range(3):
        shell.tube((.022*(i-1), 6.888, 3.09), (.022*(i-1), 6.888, 3.13), .009, WHITE if i != 1 else 'd75442')
    # Overhead switch banks, visible when looking up.
    dash.box((0, 7.473, 4.19), (.83, .105, 1.26), BEZEL)
    for col in range(4):
        x = -.297+.198*col
        dash.box((x, 7.414, 4.19), (.19, .018, 1.21), PANEL)
        for bank in range(6):
            z = 3.73+bank*.19
            dash.box((x, 7.399, z), (.164, .013, .176), DARK)
            for j in range(3):
                for k in range(3):
                    cx, cz = x-.047+j*.047, z-.043+k*.044
                    keys.box((cx, 7.383, cz), (.033, .026, .033), BLACK)
                    keys.box((cx, 7.369, cz), (.018, .002, .004), '47b69a' if j == bank % 3 else TRIM)
    # Centre console and quadrant.
    shell.box((0, 5.78, 4.47), (.511, .39, 1.74), DARK)
    dash.box((0, 5.983, 4.46), (.484, .035, 1.63), PANEL)
    for d, tag in SIDES:
        throttle = m.part('throttle_'+tag, (d*.041, 5.996, 4.38), shell, 'satin')
        dash.box((d*.041, 6, 4.38), (.039, .01, .334), BLACK)
        throttle.tube((d*.041, 5.97, 4.38), (d*.041, 6.183, 4.41), .017, STEEL)
        throttle.tube((d*.011, 6.189, 4.41), (d*.094, 6.189, 4.41), .033, BLACK, 20)
        throttle.box((d*.046, 6.16, 4.36), (.058, .032, .04), GREY)
        for row in range(5):
            for col in range(5):
                keys.box((d*(.032+col*.041), 6.009, 3.78+row*.045), (.033, .021, .031), BEZEL)
        handle = m.part('lever_'+tag, (d*.18, 6, 4.46), shell, 'satin')
        dash.box((d*.18, 6, 4.46), (.022, .012, .32), BLACK)
        handle.tube((d*.18, 5.978, 4.46), (d*.18, 6.123, 4.46), .011, STEEL)
        handle.box((d*.18, 6.13, 4.46), (.068, .049, .046), GREY if d > 0 else BEZEL)
        for j in range(6):
            keys.box((d*.214, 6.004, 4.31+j*.058), (.023, .008, .006), WHITE)
