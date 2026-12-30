"""Sloping KCCUs, curved thrust quadrant and the aft control pedestal."""
from math import sin, cos, pi
from mesh import SIDES, BLACK, GREY, STEEL, angles, steps
from deck_kit import Panel, PANEL, PAD, KEY, TRIM, EDGE, RUBBER, BEZEL, MARK, loft


def palm_rest(p):
    # Cantilevered saddle over the aft end of the trackball housing.
    p.plate(0, -.112, .018, .126, .066, .015, BEZEL, .024, .004, 3)
    for d in (-1, 1):
        p.plate(.041*d, -.114, .044, .019, .042, .03, KEY, .007, .003)
        p.plate(.041*d, -.106, .048, .011, .028, .021, EDGE, .005)
    sections = [(.038, .76, RUBBER), (.045, .95, KEY), (.049, 1, EDGE),
                (.051, 1, BLACK), (.054, 1, PAD), (.063, .96, '40434a'),
                (.07, .83, '373a41'), (.074, .63, PAD), (.073, .36, '23272e'),
                (.072, .08, '22262c')]
    rows = []
    for z, r, _ in sections:
        ring = []
        for a in angles(24):
            u, v = sin(a), cos(a)
            # Raised outer lobes and a scallop facing the ball.
            x = r*.077*u*(1+.29*v*v)
            y = r*.038*v*(1+.64*u*u)-.113
            ring.append(p.pt(x, y, z+.008*(x/.077)**2-.003*r*v))
        rows.append(ring)
    loft(p.part, rows, [c for _, _, c in sections], smooth=True)


def keyboard(keys, d):
    x = d*.205
    p = Panel(keys, (x, 6.098, 4.334), 1.399)
    p.plate(0, 0, 0, .19, .308, .053, KEY, .016, .005)
    p.plate(0, 0, .006, .185, .3, .009, PANEL, .013, .003)
    p.moulding(0, .074, .17, .103, .005, [
        (.006, -.004, KEY), (.008, -.003, EDGE), (.009, -.002, BEZEL), (.0064, 0, BLACK)], caps=True)
    for i in (-1, 1):
        for j in (-1, 1):
            p.screw(i*.08, j*.139, .006)
    p.label(0, .134, .007, 'KCCU  '+('1' if d < 0 else '2'), .007)
    for row, names in enumerate(['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM./']):
        for i, name in enumerate(names):
            u, v = (i-(len(names)-1)*.5)*.0167, .112-row*.019
            top = .014+.0008*abs(row-2)
            p.plate(u, v, top, .0146, .016, .01, PAD if row == 0 else BEZEL, .002, .0013, 1)
            p.label(u, v, top+.0006, name, .008)
    for u, w, name in [(-.068, .025, 'CLR'), (0, .093, 'SPACE'), (.068, .025, 'ENT')]:
        p.button(u, .034, .006, name, w, .014, color=PAD)
    for i, name in enumerate(['DIR', 'PERF', 'F-PLN', 'OIS']):
        p.button((i-1.5)*.041, .008, .006, name, .035, .015)
    # Rubber wiper and polished retainer around the recessed trackball.
    p.dial(0, -.042, [(.006, .038, BLACK), (.012, .036, KEY), (.016, .033, STEEL),
                      (.018, .031, PAD), (.018, .027, RUBBER), (.013, .025, BLACK),
                      (.019, .024, '283744'), (.032, .019, '495f6d'), (.039, .011, '74828b'),
                      (.041, .004, '929fa4')], 24)
    for i in (-1, 1):
        p.plate(i*.056, -.041, .009, .034, .063, .006, RUBBER, .012)
        p.plate(i*.056, -.041, .021, .027, .056, .014, KEY, .01, .003)
        for j in (-1, 0, 1):
            p.line(i*.056, -.04+j*.004, .0216, .016, .0015, TRIM if not j else BEZEL)
    palm_rest(p)


def quadrant(m, keys):
    # Radius follows the moving lever roots. Every gate and index sits on that arc.
    z, h = 4.351, 6.047
    for d, tag in SIDES:
        # A continuous curved channel with metal lips above a sunken black gate.
        section = [(0, 0, KEY), (.004, .002, EDGE), (.018, .002, PANEL),
                   (.021, .004, STEEL), (.024, .002, KEY), (.025, -.012, BLACK),
                   (.057, -.012, BLACK), (.058, .002, KEY), (.061, .004, STEEL),
                   (.064, 0, PANEL), (.096, 0, PANEL), (.098, .004, EDGE),
                   (.102, .005, BEZEL), (.103, -.043, RUBBER)]
        arc_angles = steps(-1.26, 1.26, 24)
        rows = [[(d*x, h+.081*cos(t)+dy, z+.157*sin(t)) for t in arc_angles] for x, dy, _ in section]
        keys.patch(rows, KEY, reverse=d > 0, smooth=False)
        keys.colors[-len(rows)*len(arc_angles):] = [c for _, _, c in section for _ in arc_angles]
        for end in (0, -1):
            keys.patch([[(x, h-.045, station), (x, y, station)]
                        for x, y, station in (row[end] for row in rows)], BEZEL,
                       reverse=(end == 0) == (d > 0), smooth=False)
        for t, text in [(-.65, 'TOGA'), (-.37, 'FLX'), (-.19, 'CL'), (.37, 'IDLE'), (.72, 'REV')]:
            arc = Panel(keys, (d*.08, h+.081*cos(t), z+.157*sin(t)), pi/2-.52*t)
            arc.line(0, .007, .0008, .031, .0023)
            arc.line(-d*.018, .007, .005, .007, .004, MARK)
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
        cap = Panel(arm, (x, h+.172, z), 0, d*pi/2)
        cap.dial(0, 0, [(-.037, .032, BLACK), (-.034, .035, KEY), (-.031, .036, PAD),
                        (.026, .036, PAD), (.03, .035, KEY), (.032, .034, RUBBER),
                        (.034, .034, BEZEL), (.037, .03, KEY), (.041, .029, BEZEL),
                        (.043, .021, RUBBER), (.044, .016, EDGE), (.044, .013, BLACK),
                        (.049, .012, '922228'), (.051, .01, 'dc3430')], 24)
        grip = Panel(arm, (x, h+.172, z), .66)
        grip.line(0, 0, .0365, .041, .0024)
        grip.label(0, .009, .0365, '1' if d < 0 else '2', .01)


def radio(p, x):
    p.plate(x, 0, 0, .183, .258, .031, PANEL, .009)
    p.moulding(x, .068, .154, .092, .003, [
        (-.001, -.006, BLACK), (.009, -.005, KEY), (.011, -.004, EDGE),
        (.011, 0, BEZEL), (.005, .001, RUBBER)], caps=True)
    for j, name in enumerate(['VHF 1', 'VHF 2', 'VHF 3']):
        y = .094-j*.027
        p.label(x-.041, y, .006, name, .008, '81b8c6')
        p.label(x+.033, y, .006, '---.---', .009, '92cfad')
        p.line(x, y-.011, .006, .131, .0009, KEY)
    for i, name in enumerate(['VHF', 'HF', 'TEL', 'NAV']):
        p.button(x+(i-1.5)*.038, .002, 0, name, .028, .016, color=BEZEL)
    p.plate(x, -.05, .0006, .071, .068, .004, KEY, .005)
    for row in range(3):
        for col in range(3):
            p.button(x+(col-1)*.023, -.028-row*.022, 0, str(row*3+col+1), .017, .015)
    for i in (-1, 1):
        p.knob(x+i*.061, -.048, 0, .012, -.42, False)
        p.screw(x+i*.08, .118, 0)
        p.screw(x+i*.08, -.119, 0)
        p.label(x+i*.061, -.076, .001, 'VOL' if i < 0 else 'TUNE', .006)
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
    aft.dial(0, .058, [(0, .045, RUBBER), (.006, .043, TRIM), (.008, .039, KEY),
                       (.007, .035, BLACK), (.011, .031, BEZEL)], 24)
    brake = m.part('park_brake', aft.pt(0, .058, .011), m.skin, 'satin')
    handle = Panel(brake, brake.pivot, pi/2)
    handle.plate(0, 0, .019, .021, .077, .023, KEY)
    handle.plate(0, 0, .03, .026, .082, .015, BEZEL, .008, .003)
    handle.line(0, 0, .031, .003, .058)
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
        for side in (-1, 1):
            p.plate(d*.065+side*.025, .057, .023, .006, .076, .025, KEY)
            p.line(d*.065+side*.025, .057, .024, .003, .063, TRIM)
            p.screw(d*.095, side*.119, 0)
        p.plate(d*.065, .064, .036, .018, .027, .038, STEEL)
        p.plate(d*.065, .064, .042, .039, .026, .017, PAD)
        p.line(d*.065, .064, .0428, .02, .003)
        aft.plate(d*.201, 0, 0, .174, .323, .03, PANEL, .009)
        aft.label(d*.201, .14, .001, 'SPD BRK' if d < 0 else 'FLAPS', .011)
        aft.moulding(d*.191, 0, .026, .231, .004, [
            (-.001, -.006, BLACK), (.009, -.005, KEY), (.011, -.003, TRIM),
            (.011, 0, BEZEL), (.001, .001, BLACK)], caps=True)
        for i in (-1, 1):
            for x in (.126, .275):
                aft.screw(d*x, i*.15, 0)
        ticks = ['RET', '1/2', 'FULL'] if d < 0 else ['0', '1', '2', '3', 'FULL']
        for y, label in zip(steps(.098, -.098, len(ticks)-1), ticks):
            aft.line(d*.219, y, .001, .016, .003)
            aft.line(d*.207, y, .012, .007, .003)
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
        # Sink the carrier below the quadrant so the forward detents and the
        # ends of both channels stay exposed with the levers advanced.
        bed = y-.074 if 4.18 <= z <= 4.498 else y
        half = [(.97*w, 5.526), (w, y-.124), (w, y-.036), (w-.011, y-.009),
                (w-.02, y+.004), (w-.027, y+.006), (w-.036, y), (.108, y), (.101, bed)]
        rows.append([(x, h, z) for x, h in [(-x, h) for x, h in half]+half[::-1]])
    shading = [RUBBER, BEZEL, KEY, PANEL, TRIM, PANEL, KEY, KEY, RUBBER]
    shell.patch(rows, KEY, True, True)
    shell.colors[-len(rows)*len(rows[0]):] = (shading+shading[::-1])*len(rows)
    for d, _ in SIDES:
        shell.line([(d*(w-.018), y+.008, z) for z, w, y in stations], .004, BEZEL)
        shell.line([(d*(w-.012), y+.004, z) for z, w, y in stations], .002, STEEL)
        keyboard(keys, d)
    quadrant(m, keys)
    aft(m, keys)
