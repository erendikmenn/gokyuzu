"""A350 flight deck. Separate rigid batches, panel controls and live instrument faces."""
from mesh import SIDES, DARK, BLACK

from deck_kit import PANEL, BEZEL, TRIM
from deck_cabin import surround, sidewall, crew
from deck_pedestal import pedestal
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
    pedestal(m, shell, keys)
