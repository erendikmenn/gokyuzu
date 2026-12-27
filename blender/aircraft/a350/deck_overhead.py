"""Overhead panels, guarded fire handles and toggle banks, viewed from below."""
from mesh import SIDES, WHITE, STEEL
from deck_kit import Panel, KEY, BEZEL, PAD, EDGE, TRIM, RUBBER, PANEL, MARK

LAMP, RED = '80e5ba', 'b93634'


def toggle(p, x, y, name, angle):
    p.label(x, y+.03, .001, name, .006)
    p.dial(x, y, [(0, .014, RUBBER), (.004, .012, STEEL), (.007, .009, BEZEL)], 10)
    tip = p.pt(x, y+angle*.012, .032)
    p.part.tube(p.pt(x, y, .006), tip, .004, STEEL, 8, .005)
    p.part.tube(tip, p.pt(x, y+angle*.016, .043), .007, WHITE, 8)
    p.line(x-.018, y, .001, .002, .018)


def face(p, x, y, w, h, title):
    p.plate(x, y, 0, w, h, .018, PANEL, .009, .003)
    p.label(x, y+h*.5-.018, .001, title, .009)
    for d in (-1, 1):
        p.line(x+d*w*.342, y+h*.5-.018, .001, w*.135, .0015)
        for i in (-1, 1):
            p.screw(x+d*(w/2-.009), y+i*(h/2-.009), .001)


def center(p):
    face(p, 0, .457, .343, .17, 'FIRE')
    for x, name in [(-.109, 'ENG 1'), (0, 'APU'), (.109, 'ENG 2')]:
        p.plate(x, .469, .009, .091, .069, .013, RUBBER, .012)
        p.plate(x, .469, .027, .081, .055, .026, RED, .011, .005)
        p.label(x, .469, .028, name, .01)
        for d in (-1, 1):
            p.plate(x+d*.038, .469, .031, .006, .063, .03, TRIM)
            p.button(x+d*.023, .406, 0, 'AGENT', .036, .024, color=PAD)
    for j, (title, labels) in enumerate([
            ('HYD', ['ENG 1A', 'ENG 1B', 'ELEC', 'ELEC', 'ENG 2A', 'ENG 2B']),
            ('FUEL', ['L 1', 'L 2', 'CTR 1', 'CTR 2', 'R 1', 'R 2']),
            ('ELEC', ['GEN 1', 'BAT 1', 'EXT PWR', 'APU', 'BAT 2', 'GEN 2']),
            ('AIR', ['PACK 1', 'ENG 1', 'APU', 'X BLEED', 'ENG 2', 'PACK 2'])]):
        y = .289-j*.157
        face(p, 0, y, .343, .153, title)
        for i, name in enumerate(labels):
            x = (i-2.5)*.051
            p.button(x, y-.032, 0, name, .039, .032, LAMP if name in ('BAT 1', 'BAT 2') else EDGE, BEZEL)
            p.line(x, y+.003, .001, .0015, .025)
        p.line(0, y+.015, .001, .255, .0015)
        for i in (-1, 1):
            if j in (1, 3):
                p.knob(i*.089, y+.029, .001, .012, .3*i, False)
            else:
                p.button(i*.089, y+.027, .001, 'AUTO', .033, .024)
    face(p, 0, -.354, .343, .142, 'ANTI ICE')
    for i, name in enumerate(['WING', 'ENG 1', 'ENG 2', 'PROBE', 'WINDOW']):
        p.button((i-2)*.059, -.37, 0, name, .044, .032, EDGE, BEZEL)
    face(p, 0, -.489, .343, .118, 'EXT LT')
    for i, name in enumerate(['STROBE', 'BEACON', 'NAV', 'LAND L', 'LAND R', 'NOSE']):
        toggle(p, (i-2.5)*.052, -.508, name, 1 if i < 3 else -1)


def overhead(m):
    roof = m.part('overhead', parent=m.skin, finish='satin')
    p = Panel(roof, (0, 7.408, 4.311), -1.409)
    p.plate(0, 0, -.032, .861, 1.239, .172, PAD, .074, .022, 5)
    p.plate(0, 0, -.015, .793, 1.169, .041, EDGE, .048, .011, 4)
    p.plate(0, 0, -.009, .746, 1.126, .022, RUBBER, .026, .007)
    center(p)
    for d, _ in SIDES:
        x = d*.269
        p.plate(d*.377, 0, 0, .013, 1.064, .022, BEZEL, .006)
        p.plate(d*.378, 0, .004, .006, 1.04, .012, TRIM)
        for j, name in enumerate(['ADIRS', 'OXYGEN', 'CALLS', 'INT LT', 'WIPER'] if d < 0 else
                                 ['FLT CTL', 'CARGO', 'SIGNS', 'APU', 'RAIN RPLNT']):
            y = .437-j*.219
            face(p, x, y, .185, .214, name)
            if j == 4:
                p.knob(x, y+.022, 0, .024, -1.1*d)
                for i, s in enumerate(['OFF', 'SLOW', 'FAST']):
                    p.label(x+(i-1)*.047, y-.036, .001, s)
                toggle(p, x, y-.075, 'WASH', -1)
            elif j == 3:
                for i in (-1, 1):
                    p.knob(x+i*.04, y-.04, 0, .016, i*.4)
                    p.button(x+i*.04, y+.037, 0, 'ON' if d < 0 else ('MASTER' if i < 0 else 'START'),
                             .046, .032, EDGE, BEZEL)
            else:
                for i in (-1, 1):
                    p.button(x+i*.037, y+.036, 0, 'AUTO', .043, .032, TRIM, BEZEL)
                if j == 2:
                    for i, label in enumerate(['FWD', 'ALL', 'AFT'] if d < 0 else ['BELTS', 'EXIT', 'PED']):
                        toggle(p, x+(i-1)*.049, y-.048, label, -1)
                elif j == 1:
                    p.plate(x, y-.04, .004, .089, .061, .009, RUBBER)
                    p.button(x, y-.04, .005, 'MAN', .057, .035, color=RED)
                    p.plate(x, y-.016, .021, .077, .009, .026, TRIM)
                else:
                    for i in (-1, 0, 1):
                        p.knob(x+i*.049, y-.042, 0, .012, i*.2)
        # Reading lights and handles on the ceiling rails.
        p.dial(d*.484, -.322, [(-.12, .076, PANEL), (-.051, .071, KEY), (-.026, .055, TRIM),
                               (-.018, .049, BEZEL), (-.021, .033, MARK)], 22)
        for i in (-1, 1):
            roof.tube(p.pt(d*.473, i*.183+.072, -.15), p.pt(d*.473, i*.183+.072, 0), .018, KEY)
        roof.tube(p.pt(d*.473, -.111, 0), p.pt(d*.473, .255, 0), .019, BEZEL)
