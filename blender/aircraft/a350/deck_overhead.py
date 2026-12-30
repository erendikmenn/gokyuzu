"""Overhead panels, guarded fire handles and toggle banks, viewed from below."""
from mesh import SIDES, WHITE, STEEL, BLACK
from deck_kit import Panel, KEY, BEZEL, PAD, EDGE, TRIM, RUBBER, PANEL, MARK

RED = 'b93634'


def toggle(p, x, y, name, angle):
    p.label(x, y+.03, .001, name, .006)
    p.dial(x, y, [(0, .015, BLACK), (.002, .014, TRIM), (.003, .013, KEY)], 12)
    p.dial(x, y, [(.003, .012, RUBBER), (.007, .012, STEEL), (.008, .01, KEY),
                  (.01, .008, RUBBER), (.013, .006, PAD)], 6)
    tip = p.pt(x, y+angle*.012, .032)
    p.part.tube(p.pt(x, y, .009), tip, .003, STEEL, 8, .005)
    if name.startswith('LAND') or name == 'NOSE':
        p.plate(x, y+angle*.015, .046, .022, .012, .017, WHITE, .004, .002)
        p.line(x, y+angle*.015, .047, .012, .002, KEY)
    else:
        p.part.tube(tip, p.pt(x, y+angle*.016, .045), .0065, WHITE, 8, .005)
    for d in (-1, 1):
        p.line(x-.018, y+d*.011, .001, .006, .0017)
    p.line(x-.021, y, .001, .0015, .024)


def face(p, x, y, w, h, title):
    p.plate(x, y, 0, w, h, .018, PANEL, .009, .003)
    p.line(x, y-h*.5+.006, .0007, w-.038, .0014, EDGE)
    p.label(x, y+h*.5-.018, .001, title, .009)
    for d in (-1, 1):
        p.line(x+d*w*.342, y+h*.5-.018, .001, w*.135, .0015)
        for i in (-1, 1):
            p.screw(x+d*(w/2-.009), y+i*(h/2-.009), .001)


def guard(p, x, y, w, h, z):
    # Folded side cheeks, hinge pin and grip ridges around a guarded control.
    for d in (-1, 1):
        p.plate(x+d*w/2, y, z, .006, h, z+.002, KEY, .002, .001, 1)
        p.line(x+d*w/2, y, z+.0006, .002, h-.006, STEEL)
        for i in range(3):
            p.line(x+d*(w/2-.009), y+.006*i-.006, z-.0033, .006, .002, '752327')
    p.part.tube(p.pt(x-w/2-.006, y+h/2, z-.007), p.pt(x+w/2+.006, y+h/2, z-.007), .004, STEEL, 8)
    p.plate(x, y+h/2, z, w*.57, .01, .012, BEZEL, .003, .001, 1)


def schematic(p, y, title):
    # Printed paths on the faceplate only. No simulated pressure or electrical indications.
    for d in (-1, 1):
        p.line(d*.089, y+.011, .001, .078, .0017)
        for i in range(3):
            x = d*(.0255+.051*i)
            p.line(x, y-.002, .001, .0017, .027)
            p.line(x, y-.01, .001, .008, .002)
        p.line(d*.038, y+.011, .001, .025, .0017)
        p.line(d*.0255, y+.02, .001, .0017, .018)
    if title in ('FUEL', 'AIR'):
        p.line(0, y+.029, .001, .051, .0017)
        p.dial(0, y+.029, [(.0007, .009, MARK), (.0012, .007, PANEL)], 10)
        p.line(0, y+.029, .0018, .01, .002)
    else:
        for d in (-1, 1):
            p.line(d*.0255, y+.029, .001, .014, .0025)
    for i, name in enumerate({'HYD': ['ENG 1', 'ELEC', 'ENG 2'], 'FUEL': ['LEFT', 'CTR', 'RIGHT'],
                              'ELEC': ['1', 'EXT/APU', '2'], 'AIR': ['L', 'BLEED', 'R']}[title]):
        p.label((i-1)*.102, y-.061, .001, name, .0055)
        for d in (-1, 1):
            p.line((i-1)*.102+d*.032, y-.061, .001, .018, .0015)


def center(p):
    face(p, 0, .457, .343, .17, 'FIRE')
    for x, name in [(-.109, 'ENG 1'), (0, 'APU'), (.109, 'ENG 2')]:
        p.plate(x, .469, .009, .091, .069, .013, RUBBER, .012)
        p.plate(x, .469, .027, .081, .055, .026, RED, .011, .005)
        p.label(x, .473, .028, name, .009)
        p.label(x, .458, .028, 'PUSH', .006)
        guard(p, x, .469, .082, .061, .031)
        for d in (-1, 1):
            p.button(x+d*.023, .406, 0, 'AGENT', .036, .024, color=PAD)
    for j, (title, labels) in enumerate([
            ('HYD', ['ENG 1A', 'ENG 1B', 'ELEC', 'ELEC', 'ENG 2A', 'ENG 2B']),
            ('FUEL', ['L 1', 'L 2', 'CTR 1', 'CTR 2', 'R 1', 'R 2']),
            ('ELEC', ['GEN 1', 'BAT 1', 'EXT PWR', 'APU', 'BAT 2', 'GEN 2']),
            ('AIR', ['PACK 1', 'ENG 1', 'APU', 'X BLEED', 'ENG 2', 'PACK 2'])]):
        y = .289-j*.157
        face(p, 0, y, .343, .153, title)
        schematic(p, y, title)
        for i, name in enumerate(labels):
            x = (i-2.5)*.051
            p.button(x, y-.032, 0, name, .039, .032, EDGE, BEZEL)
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
                    guard(p, x, y-.04, .063, .045, .021)
                else:
                    for i in (-1, 0, 1):
                        p.knob(x+i*.049, y-.042, 0, .012, i*.2)
        # Reading lights and handles on the ceiling rails.
        p.dial(d*.484, -.322, [(-.12, .076, PANEL), (-.051, .071, KEY), (-.026, .055, TRIM),
                               (-.018, .049, BEZEL), (-.023, .044, RUBBER), (-.018, .04, STEEL),
                               (-.016, .036, KEY), (-.021, .033, MARK)], 22)
        for j in range(-3, 4):
            p.line(d*.484+j*.007, -.322, -.02, .0017, .056-.005*abs(j), TRIM)
        for i in (-1, 1):
            roof.tube(p.pt(d*.473, i*.183+.072, -.15), p.pt(d*.473, i*.183+.072, 0), .018, KEY)
        roof.tube(p.pt(d*.473, -.111, 0), p.pt(d*.473, .255, 0), .019, BEZEL)
