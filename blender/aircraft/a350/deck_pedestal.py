"""Sloping KCCUs, curved thrust quadrant and the aft control pedestal."""
from math import sin, cos, pi
from mesh import SIDES, BLACK, GREY, STEEL, steps
from deck_kit import Panel, PANEL, PAD, KEY, TRIM, EDGE, RUBBER, BEZEL, MARK


def keyboard(keys, d):
    x = d*.205
    p = Panel(keys, (x, 6.098, 4.334), 1.399)
    p.plate(0, 0, 0, .19, .308, .053, KEY, .016, .005)
    p.plate(0, 0, .006, .185, .3, .009, PANEL, .013, .003)
    for i in (-1, 1):
        for j in (-1, 1):
            p.screw(i*.08, j*.139, .006)
    p.label(0, .134, .007, 'KCCU  '+('1' if d < 0 else '2'), .007)
    for row, names in enumerate(['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM./']):
        for i, name in enumerate(names):
            u, v = (i-(len(names)-1)*.5)*.0167, .112-row*.019
            p.plate(u, v, .014, .0146, .016, .009, BEZEL, .002, .001, 1, (.006, PANEL, .0009))
            p.label(u, v, .0146, name, .008)
    for u, w, name in [(-.068, .025, 'CLR'), (0, .093, 'SPACE'), (.068, .025, 'ENT')]:
        p.button(u, .034, .006, name, w, .014, color=PAD)
    for i, name in enumerate(['DIR', 'PERF', 'F-PLN', 'OIS']):
        p.button((i-1.5)*.041, .008, .006, name, .035, .015)
    # Trackball with two paddles and a stepped, padded palm rest.
    p.dial(0, -.042, [(.006, .036, BEZEL), (.011, .033, TRIM), (.015, .029, RUBBER),
                      (.017, .024, '385568'), (.028, .02, '537b8e'), (.035, .011, '89a7ae'),
                      (.037, .004, 'a3bac1')], 22)
    for i in (-1, 1):
        p.plate(i*.052, -.041, .017, .025, .052, .014, KEY, .009, .003)
        p.line(i*.052, -.04, .0175, .012, .002)
    p.plate(0, -.105, .031, .143, .061, .027, BEZEL, .028, .007, 4)
    p.plate(0, -.112, .067, .132, .065, .045, KEY, .03, .021, 5)
    p.plate(0, -.115, .069, .087, .043, .008, PAD, .021, .004, 4)


def quadrant(m, keys):
    # Radius follows the moving lever roots. Every gate and index sits on that arc.
    z, h = 4.351, 6.047
    for d, tag in SIDES:
        for a, b, color in [(.001, .023, PANEL), (.023, .059, RUBBER), (.059, .099, PANEL)]:
            keys.patch([[(d*x, h+.081*cos(t), z+.157*sin(t)) for t in steps(-1.26, 1.26, 24)]
                        for x in (a, b)], color, reverse=d > 0)
        for t, text in [(-.65, 'TOGA'), (-.37, 'FLX'), (-.19, 'CL'), (.37, 'IDLE'), (.72, 'REV')]:
            arc = Panel(keys, (d*.077, h+.081*cos(t), z+.157*sin(t)), pi/2-.52*t)
            arc.line(0, .007, .0008, .033, .0023)
            arc.label(0, -.002, .001, text, .007)
        # Lever cheek, cutout, release trigger, two-piece grip and red A/THR disconnect.
        x = d*.041
        arm = m.part('throttle_'+tag, (x, h, z), m.skin, 'satin')
        side = Panel(arm, (x, h, z), 0, d*pi/2)
        side.plate(0, .111, .014, .079, .154, .028, KEY, .034, .005, 4)
        side.plate(0, .129, .016, .066, .11, .012, BEZEL, .031, .005)
        side.dial(0, .123, [(.016, .013, BLACK), (.02, .011, STEEL), (.021, .007, KEY)])
        side.plate(d*.044, .164, .016, .028, .079, .038, TRIM, .01, .005)
        arm.tube((d*.014, h+.202, z-.043), (d*.069, h+.202, z-.043), .011, BLACK, 16)
        for start, end, r, color in [(.004, .077, .035, RUBBER), (.01, .072, .036, PAD),
                                      (.077, .084, .03, KEY), (.084, .086, .02, BEZEL),
                                      (.086, .091, .011, 'b92629')]:
            arm.tube((d*start, h+.172, z), (d*end, h+.172, z), r, color, 24)
        grip = Panel(arm, (x, h+.172, z), .66)
        grip.line(0, 0, .0365, .041, .0024)
        grip.label(0, .009, .0365, '1' if d < 0 else '2', .01)
        keys.tube((d*.105, 6.048, 4.205), (d*.105, 6.049, 4.51), .006, STEEL, 10)


def radio(p, x):
    p.plate(x, 0, 0, .183, .258, .031, PANEL, .009)
    p.plate(x, .068, .005, .154, .092, .009, BEZEL)
    for j, name in enumerate(['VHF 1', 'VHF 2', 'VHF 3']):
        y = .094-j*.027
        p.label(x-.041, y, .006, name, .008, '81b8c6')
        p.label(x+.033, y, .006, '---.---', .009, '92cfad')
        p.line(x, y-.011, .006, .131, .0009, KEY)
    for i, name in enumerate(['VHF', 'HF', 'TEL', 'NAV']):
        p.button(x+(i-1.5)*.038, .002, 0, name, .028, .016, color=BEZEL)
    for row in range(3):
        for col in range(3):
            p.button(x+(col-1)*.023, -.028-row*.022, 0, str(row*3+col+1), .017, .015)
    for i in (-1, 1):
        p.knob(x+i*.061, -.048, 0, .012, -.42, False)
        p.screw(x+i*.08, .118, 0)
    for i, name in enumerate(['MIC', 'INT', 'CAB', 'PA']):
        p.button(x+(i-1.5)*.037, -.102, 0, name, .029, .019, '60cc92' if i == 0 else TRIM)


def aft(m, keys):
    p = Panel(keys, (0, 6.064, 4.633), pi/2)
    p.plate(0, 0, 0, .211, .26, .029, PANEL, .009)
    p.label(0, .105, .001, 'ENG MASTER', .009)
    p.label(0, .018, .001, 'ENG MODE', .007)
    p.knob(0, .059, 0, .017)
    for i, name in enumerate(['ENG', 'BLEED', 'ELEC', 'HYD', 'FUEL', 'APU', 'COND', 'WHEEL', 'DOOR', 'F/CTL']):
        p.button((i % 5-2)*.039, -.028-(i//5)*.031, 0, name, .033, .022)
    for i, name in enumerate(['CLR', 'RCL', 'STS', 'CLR']):
        p.button((i-1.5)*.049, -.103, 0, name, .039, .022, color=PAD)

    aft = Panel(keys, (0, 6.06, 4.942), pi/2)
    aft.plate(0, 0, 0, .206, .319, .024, PANEL, .011)
    aft.label(0, .124, .001, 'PARK BRK', .01)
    aft.dial(0, .058, [(0, .045, RUBBER), (.006, .041, TRIM), (.011, .038, BEZEL)])
    brake = m.part('park_brake', aft.pt(0, .058, .011), m.skin, 'satin')
    handle = Panel(brake, brake.pivot, pi/2)
    handle.plate(0, 0, .021, .021, .077, .023, KEY)
    handle.line(0, 0, .022, .003, .058)
    aft.label(0, .109, .001, 'ON', .007)
    aft.label(.067, .058, .001, 'OFF', .007)
    aft.plate(0, -.064, .004, .116, .084, .01, PAD)
    aft.label(0, -.064, .005, 'GRAVITY', .009)
    for j in range(7):
        for i in (-1, 1):
            aft.line((j-3)*.016, -.064+i*.032, .005, .009, .009, 'f3ac35')

    for d, tag in SIDES:
        radio(p, d*.205)
        p.label(d*.066, .101, .001, '1' if d < 0 else '2', .01)
        p.plate(d*.065, .057, .004, .038, .061, .011, RUBBER)
        p.plate(d*.065, .064, .036, .018, .027, .038, STEEL)
        p.plate(d*.065, .064, .042, .039, .026, .017, PAD)
        p.line(d*.065, .064, .0428, .02, .003)
        aft.plate(d*.201, 0, 0, .174, .323, .03, PANEL, .009)
        aft.label(d*.201, .14, .001, 'SPD BRK' if d < 0 else 'FLAPS', .011)
        aft.plate(d*.191, 0, .004, .026, .231, .008, RUBBER)
        ticks = ['RET', '1/2', 'FULL'] if d < 0 else ['0', '1', '2', '3', 'FULL']
        for y, label in zip(steps(.098, -.098, len(ticks)-1), ticks):
            aft.line(d*.217, y, .001, .019, .003)
            aft.label(d*.249, y, .001, label, .009)
        pivot = (d*.191, 6.052, 4.942)
        handle = m.part('lever_'+tag, pivot, m.skin, 'satin')
        grip = Panel(handle, pivot, pi/2)
        grip.dial(0, 0, [(0, .013, KEY), (.091, .009, STEEL), (.112, .013, TRIM)])
        grip.plate(0, 0, .127, .074, .043, .033, GREY if d > 0 else BEZEL, .015, .007)
        grip.line(0, 0, .128, .057, .004, KEY if d > 0 else MARK)


def pedestal(m, shell, keys):
    # Tapered shoulders blend the inclined lower MFD into the horizontal aft pedestal.
    stations = [(3.843, .226, 6.02), (4.102, .304, 6.098), (4.18, .326, 6.111),
                (4.424, .327, 6.05), (4.498, .318, 6.048), (4.76, .314, 6.048),
                (5.082, .305, 6.042), (5.165, .282, 6.013), (5.23, .265, 5.92)]
    rows = []
    for z, w, y in stations:
        half = [(.97*w, 5.526), (w, y-.124), (w, y-.036), (w-.011, y-.009),
                (w-.02, y+.004), (w-.027, y+.006), (w-.036, y)]
        rows.append([(x, h, z) for x, h in [(-x, h) for x, h in half]+half[::-1]])
    shading = [BEZEL, KEY, PANEL, EDGE, TRIM, PANEL, KEY]
    shell.patch(rows, KEY, True, True)
    shell.colors[-len(rows)*14:] = (shading+shading[::-1])*len(rows)
    for d, _ in SIDES:
        shell.line([(d*(w-.018), y+.008, z) for z, w, y in stations], .004, BEZEL)
        keyboard(keys, d)
    quadrant(m, keys)
    aft(m, keys)
