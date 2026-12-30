"""A350 flight deck. Separate rigid batches, panel controls and live instrument faces."""
from mesh import SIDES
from deck_overhead import overhead
from deck_cabin import surround, sidewall, crew
from deck_pedestal import pedestal
from deck_panel import instruments, glareshield, switching
from deck_shade import shade


def build(m):
    import bpy
    import paint
    bpy.context.scene['registration'] = paint.REGISTRATION
    if paint.THY:
        bpy.context.scene['localLivery'] = 'Turkish Airlines'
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

    overhead(m)
    pedestal(m, shell, keys)
    shade(m)
