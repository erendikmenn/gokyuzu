"""A350 centre stack and side-by-side EFIS and OIS units."""
from math import pi, sin
import paint
from mesh import SIDES, BLACK, GREY, STEEL
from deck_kit import Panel, PANEL, BEZEL, KEY, TRIM, PAD, RUBBER


def instruments(m, dash):
    panel = Panel(dash, (0, 6.431, 3.934), .31)
    panel.plate(0, 0, -.005, 1.41, .35, .294, PAD, .039, .006)
    panel.plate(0, 0, 0, 1.35, .28, .012, PANEL, .013)
    panel.bezel(m, 'ecam')
    lower = Panel(dash, (0, 6.199, 4.067), .89)
    lower.plate(0, -.013, -.004, .631, .317, .19, KEY, .027, .008)
    lower.plate(0, 0, 0, .599, .279, .011, PANEL, .015)
    lower.bezel(m, 'mfd')
    lower.bezel(m, 'isis', -.247, .048, .073, .073, False)
    for d, tag in SIDES:
        role = 'capt' if d < 0 else 'fo'
        panel.bezel(m, 'efis_'+role, d*.48)
        side = Panel(dash, (d*.866, 6.431, 3.977), .31, -d*.22)
        side.plate(d*.045, 0, 0, .476, .322, .327, PANEL, .027, .006)
        side.bezel(m, 'ois_'+role)
        # Sliding table below each main display and its release catch.
        panel.plate(d*.48, -.165, .005, .361, .056, .043, RUBBER)
        panel.plate(d*.48, -.164, .018, .322, .033, .033, KEY, .008)
        panel.plate(d*.48, -.168, .021, .167, .027, .008, BLACK, .012)
        panel.plate(d*.48, -.18, .046, .14, .026, .034, BEZEL, .009, .004)
        panel.label(d*.48, -.18, .047, 'PULL', .007)
        for i in (-1, 1):
            panel.screw(d*.48+i*.148, -.164, .019)
            for j in range(5):
                panel.line(d*.48+i*(.031+j*.006), -.18, .047, .0025, .014, KEY)
        panel.plate(d*.239, 0, .003, .086, .252, .008, PANEL)
        for y in (-.117, .117):
            for i in (-1, 1):
                panel.screw(d*.239+i*.034, y, .003)
        lower.plate(d*.246, -.06, .003, .094, .115, .008, PANEL)
        for i in (-1, 1):
            lower.button(d*.246+i*.018, -.032, .003, '+' if i < 0 else '-', .024, .023, color=BEZEL)
            lower.screw(d*.246+i*.036, -.108, .004)
    panel.moulding(.224, -.05, .024, .121, .006, [
        (.003, -.006, RUBBER), (.009, -.005, KEY), (.011, -.003, TRIM),
        (.011, 0, BEZEL), (.004, .003, BLACK)], 2, True)
    pivot = panel.pt(.224, -.05, .01)
    gear = m.part('gear_handle', pivot, m.skin, 'satin')
    gear.tube(pivot, pivot+(panel.n*.044), .009, STEEL)
    tip = pivot+panel.n*.044
    for r, span, c in [(.02, .014, BEZEL), (.015, .015, GREY), (.007, .016, KEY)]:
        gear.tube(tip-panel.u*span, tip+panel.u*span, r, c, 20)


def cowl(dash, d):
    # Top vents follow the aft slope. The ribs sit below the sightline over the brow.
    p = Panel(dash, (d*.356, 6.746, 3.783), pi/2+.129)
    p.moulding(0, 0, .282, .089, .014, [
        (0, -.009, RUBBER), (.006, -.007, KEY), (.008, -.004, PAD),
        (.007, -.001, BEZEL), (.003, 0, BLACK)], 3, True)
    for i in range(-4, 5):
        p.line(0, .009*i, .005, .257, .003, KEY)
    for i in range(-5, 6):
        p.line(.023*i, 0, .006, .002, .081, PAD)
    for i in (-1, 1):
        p.screw(.135*i, 0, .004)
    # Stitched break between the central pad and each outboard return.
    dash.line([(d*.556, y, z) for y, z in [
        (6.73, 4.001), (6.746, 4.007), (6.758, 4.001), (6.764, 3.988),
        (6.761, 3.895), (6.727, 3.641)]], .0023, RUBBER)


def glareshield(m, dash):
    # Follow the step down to the OIS wings with a continuous rolled edge.
    sections = [(0, 0), (.115, 0), (.229, 0), (.345, 0), (.45, 0), (.558, 0), (.582, .004), (.602, .014),
                (.632, .043), (.65, .052), (.675, .055), (.928, .055), (1.18, .055)]
    contours = []
    for x, drop in [(-x, h) for x, h in sections[:0:-1]]+sections:
        z = 3.981+.22*max(abs(x)-.67, 0)
        y = 6.762-drop
        # Small compressions along the welt, fading out before the flat top.
        pinch = .0014*sin(x*43)
        contours.append([(x, a, b) for a, b in [
            (6.595, z-.15), (6.604, z-.009), (6.615, z), (y-.035, z),
            (y-.034, z+.015), (y-.028+pinch, z+.024), (y-.015, z+.025+pinch), (y-.005, z+.019),
            (y, z+.006), (y-.003, z-.086), (y-.036, z-.34),
            (6.575, 2.76+.42*abs(x)), (6.52, 2.74+.42*abs(x))]])
    dash.patch(contours, PAD, True, True)
    dash.colors[-len(contours)*13:] = [RUBBER, BLACK, KEY, BEZEL, RUBBER, PAD, KEY,
                                       '485059', '333a41', PAD, '30373e', BEZEL, BLACK]*len(contours)
    dash.line([row[5] for row in contours], .0016, '586069')
    dash.line([row[2] for row in contours], .003, RUBBER)
    for d, _ in SIDES:
        cowl(dash, d)
    # Autoflight panel. The four window centres match the AFS canvas.
    afs = Panel(dash, (0, 6.664, 3.986), .09)
    afs.plate(0, .005, 0, .456, .112, .021, PANEL, .008)
    afs.bezel(m, 'fcu', 0, .029, .426, .037275, False)
    for x, name in [(-.171, 'SPD/MACH'), (-.082, 'HDG/TRK'), (.082, 'ALT'), (.171, 'V/S')]:
        afs.knob(x, -.019, .001, .015, scale=False, push=True)
        afs.label(x, -.045, .001, name, .0055)
        afs.line(x-.025, -.019, .001, .007, .0014)
        afs.line(x+.025, -.019, .001, .007, .0014)
        afs.line(x+.025, -.019, .001, .0014, .007)
    for x, name in [(-.126, 'LOC'), (.126, 'APPR'), (-.211, 'EXP'), (.211, 'LVL')]:
        afs.button(x, -.022, 0, name, .024, .023, color=BEZEL)
    for i, name in enumerate(['AP1', 'AP2', 'A/THR']):
        afs.button((i-1)*.033, -.021, 0, name, .028, .028, TRIM, BEZEL)
    for d, _ in SIDES:
        for y in (-.043, .049):
            afs.screw(d*.222, y, .001)
        # Mirrored EFIS controls, with display range and mode on concentric rotaries.
        p = Panel(dash, (0, 6.664, 3.986), .09)
        p.plate(d*.36, .005, 0, .257, .112, .02, PANEL)
        p.plate(d*.534, .005, 0, .086, .112, .02, PANEL)
        p.plate(d*.443, .028, .002, .071, .044, .009, BEZEL)
        p.label(d*.443, .028, .003, '1013', .012, 'ffe7af')
        for x, label, angle in [(.273, 'MODE', -.7), (.35, 'RANGE', .5), (.443, 'BARO', .2)]:
            p.knob(d*x, -.019, 0, .013, angle)
            p.label(d*x, -.044, .001, label, .006)
        for j, name in enumerate(['WPT', 'VOR', 'NDB', 'ARPT', 'CSTR']):
            p.button(d*(.249+j*.034), .036, 0, name, .029, .019, color=BEZEL)
        for j, name in enumerate(['LS', 'FD', 'ROSE', 'ARC', 'PLAN']):
            p.button(d*(.249+j*.034), .012, 0, name, .029, .016, '7df9b1' if j in (1, 3) else KEY, BEZEL)
        p.button(d*.519, .027, 0, 'WARN', .036, .031, 'be4737', '572b33')
        p.button(d*.519, -.013, 0, 'CAUT', .036, .031, 'edb152', '584535')
        p.button(d*.557, -.013, 0, 'CHRO', .026, .025, color=BEZEL)
        p.label(d*.557, .02, .001, 'SIDE', .006)
        p.label(d*.557, .01, .001, 'STICK', .005)
        for x in (.238, .482, .569):
            for y in (-.043, .053):
                p.screw(d*x, y, .001)
        wing = Panel(dash, (d*.874, 6.646, 4.032), 0, -d*.216)
        wing.plate(0, 0, 0, .408, .065, .031, PANEL, .009)
        for x in (-.194, .194):
            wing.screw(x, 0, .001)
        wing.knob(d*.105, -.004, .001, .01, .68, False)
        wing.label(d*.057, .008, .001, 'LOUD SPKR', .006)
        wing.button(d*.149, 0, .001, 'ON')
        wing.line(d*.027, 0, .0009, .001, .051)
        wing.plate(-d*.099, 0, .002, .162, .033, .005, BEZEL, .004, .001, 1)
        wing.label(-d*.099, 0, .003, 'A350-900   '+paint.REGISTRATION, .008)
        for i in (-1, 1):
            wing.screw(-d*.099+i*.075, 0, .002)
        for i in range(3):
            # Recessed wash lights tucked under the lip, between display bezels.
            x = d*(.095+.319*i)
            dash.tube((x, 6.596, 3.948), (x, 6.602, 3.957), .009, STEEL)


def switching(dash):
    panel = Panel(dash, (0, 6.431, 3.934), .31)
    for y, text in [(.07, 'DISPLAY'), (-.014, 'SWITCHING'), (-.087, 'ECAM')]:
        panel.label(-.239, y+.031, .004, text, .006)
        panel.knob(-.239, y, .004, .012)
    panel.label(.239, .093, .004, 'AUTO BRK', .007)
    panel.knob(.239, .061, .004, .013, .78)
    panel.label(.239, .024, .004, 'L/G', .007)
    panel.label(.264, -.006, .004, 'UP', .006)
    panel.label(.264, -.097, .004, 'DN', .006)
    panel.line(.265, -.051, .004, .0017, .066)
    panel.line(.265, -.018, .004, .01, .0017)
    panel.line(.265, -.084, .004, .01, .0017)
    lower = Panel(dash, (0, 6.199, 4.067), .89)
    for d, _ in SIDES:
        lower.label(d*.246, -.068, .004, 'MFD CONTROL', .006)
        lower.label(d*.246, -.084, .004, 'BRT   DIM', .005)
    lower.label(.245, .094, .001, 'SWITCHING', .006)
    lower.knob(.245, .053, 0, .016)
