"""A350 flight deck. Separate rigid batches, panel controls and live instrument faces."""
from mesh import SIDES, DARK, BLACK, GREY, STEEL, WHITE

from deck_kit import PANEL, BEZEL, TRIM
from deck_cabin import surround, sidewall, crew
from deck_panel import instruments, glareshield, switching


def build(m):
    shell = m.skin
    shell.name = 'interior'
    shell.finish = 'satin'
    dash = m.part('instrument_panel', parent=shell, finish='satin')
    keys = m.part('switches', parent=shell, finish='satin')

    instruments(m, dash)
    switching(dash)
    glareshield(m, dash)

    surround(shell)
    for d, tag in SIDES:
        sidewall(m, shell, d, tag)
        crew(shell, d)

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
