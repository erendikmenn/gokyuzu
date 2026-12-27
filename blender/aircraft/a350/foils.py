"""Cranked, washed-out supercritical sections and a swept, rolled wing tip."""
from math import sin, cos, pi, sqrt
from mathutils import Vector as V
import paint
from mesh import G, SIDES, WHITE, BLUE, TEAL, GOLD, GREY, SEAM, STEEL, steps, interp, angles

# Span station, leading edge, trailing edge, chord line height, thickness ratio.
# The landing gear hardpoints in layout.json require a longer inboard
# trailing edge than the AC drawing. Wash it out into the 10.5 m crank.
BEAMS = (2.25, 10.5, 20, 24.4, 29, G.span/2)
WING = [(1, 20.56, 39.45, 3.96, .148), (2.25, 21.39, 39.31, 4.01, .145),
        (4.2, 22.77, 39.08, 4.07, .138), (7.86, 25.59, 38.77, 4.27, .128),
        (10.5, 27.65, 38.54, 4.51, .119), (12.75, 29.29, 38.86, 4.76, .115),
        (17.02, 32.35, 40.02, 5.22, .111), (20, 34.51, 40.9, 5.56, .108),
        (24.4, 37.67, 42.23, 6.11, .103), (27, 39.55, 43.04, 6.51, .1),
        (29, 41, 43.69, 6.88, .098), (30.1, 41.81, 44.08, 7.12, .094),
        (30.75, 42.38, 44.32, 7.33, .09), (31.3, 43, 44.67, 7.62, .088),
        (31.77, 43.7, 45.1, 8.06, .085), (32.08, 44.33, 45.55, 8.53, .08),
        (32.26, 44.99, 46.01, 8.98, .074), (32.35, 45.61, 46.44, 9.32, .065),
        (G.span/2, 46.02, 46.68, G.winglet, .025),
        # Tangent only. The last rib is almost upright in the Boston approach view.
        (32.4, 46.44, 46.98, 9.6, .012)]
# A350-900 AC 2-2-0 sheet 2. 9.62 m semi-span, heavily tapered
# stabilizer with a clipped, rounded outer 0.9 m beyond the elevator.
TAIL = [(-1, 56.44, 63.39, 6.37, .126), (0, 57.18, 63.71, 6.5, .124),
        (1.8, 58.51, 64.29, 6.73, .118), (5.6, 61.32, 65.51, 7.22, .104),
        (8.71, 63.62, 66.51, 7.62, .093), (9.08, 64.03, 66.63, 7.67, .09),
        (9.42, 64.76, 66.74, 7.71, .08), (9.62, 65.6, G.length, 7.73, .047)]
# Keep both edges straight through the moving span. Their weighted mean
# is then a true hinge line, even where the roundel crosses the rudder.
RUDDER = (7.86, 17.02)
FIN = [(y, 54.59+1.09*(y-11.82), 63.22+.426*(y-11.82), 0, ratio)
       for y, ratio in [(7.3, .121), (7.86, .118), (9.2, .109), (12, .097),
                        (15, .089), (17.02, .078), (17.4, .073)]]
CAP = [(RUDDER[1]+.012, 60.27, 65.44, 0, .078), (17.15, 60.47, 65.42, 0, .073),
       (17.23, 60.78, 65.36, 0, .06), (G.height, 61.28, 65.22, 0, .038)]


def tip_normal(d, x):
    # Rotate the section with the span tangent. A vertical thickness offset
    # would flatten the airfoil as the wing rolls up into the sharklet.
    slope = (interp(WING, x+.005)[2]-interp(WING, x-.005)[2])/.01
    blend = min(1, (x-29)/1.1, (G.span/2-x)/.045)
    lateral = slope*blend/sqrt(1+slope*slope)
    return V((-d*lateral, sqrt(1-lateral*lateral), 0))


def point(table, d, x, t, face=0):
    le, te, h, thick = interp(table, x)
    c = te-le
    z = le+t*c
    # Broad upper deck, round leading edge, finite thin trailing edge.
    half = c*thick*(1.4845*sqrt(t)-.63*t-1.758*t**2+1.4215*t**3-.5075*t**4)
    camber = 0
    if table is WING:
        # Flatten the forward upper deck, load the aft section and wash
        # incidence out towards the tip. Leave a small concave lower run.
        camber = c*((.017+.009*t)*sin(pi*t)+(.034-.00165*x)*(.43-t))
    if table is WING and x > 29:
        return V((d*x, h, z))+tip_normal(d, x)*(face*half+camber*max(0, (31-x)/2))
    y = h+camber+face*half
    return V((y, x, z) if table is FIN or table is CAP else (d*x, y, z))


def foil(m, part, tab, d, a, b, start, stop, color, n):
    n = max(2, n//2) if m.lod else n
    ts = [start+(stop-start)*(.5-.5*cos(pi*i/n)) for i in range(n+1)]
    profile = [(t, 1) for t in ts]+[(t, -1) for t in reversed(ts) if t > 0]
    xs = [x for x, *_ in tab if a < x < b]
    if tab is WING and a >= 29:
        if not m.lod:
            # Bisect the curved bays only, keeping dense ribs at the crown.
            knots = [a]+xs+[b]
            xs.extend((u+v)/2 for u, v in zip(knots, knots[1:]))
    elif tab is FIN and m.lod:
        # The swept face would otherwise bridge 7 m in one flat polygon
        # and cover the leading half of the roundel at the middle rib.
        xs.extend(steps(8.5, 15.5, 7))
    elif not m.lod:
        xs.extend(steps(a, b, max(2, round(b-a)))[1:-1])
    part.patch([[point(tab, d, x, t, f) for t, f in profile] for x in sorted(set([a, b]+xs))],
               color, True, True, reverse=d > 0 and tab is not FIN and tab is not CAP)


def control(m, parent, name, tab, d, a, b, hinge, face=0):
    p, q = [point(tab, d, x, hinge, face) for x in (a, b)]
    return m.part('ctl_'+name, p, parent, axis=(q-p)*d)


def fin_mark(m, rudder, d):
    # Cut every horizontal band at the actual moving hinge. Subdivide the
    # chord so the mark wraps the airfoil even close to the leading edge.
    def band(y, left, right):
        le, te, _, _ = interp(FIN, y)
        a, b = [(s-le)/(te-le) for s in (left, right)]
        assert 0 < a <= b+1e-8 < 1
        return a, b

    def at(y, t):
        return point(FIN, 1, y, t, d)+V((d*.009, 0, 0))

    for row, nxt in paint.roundel(59.55, 11.82, 3.23, m.lod):
        y, yy = row[0], nxt[0]
        a, b = band(*row)
        c, e = band(*nxt)
        # Insert exact intersections before clipping to avoid a notch
        # where a diagonal edge passes from the fin onto the rudder.
        ts = {0, 1}
        for l, r in [(a, c), (b, e)]:
            for hinge in [.685, .686]:
                if min(l, r) < hinge < max(l, r):
                    ts.add((hinge-l)/(r-l))
        for part, lo, hi in [(m.skin, 0, .685), (rudder, .686, 1)]:
            def span(t):
                return y+t*(yy-y), max(lo, min(hi, a+t*(c-a))), max(lo, min(hi, b+t*(e-b)))
            rows = [span(t) for t in sorted(ts)]
            for first, last in zip(rows, rows[1:]):
                width = max(r-l for _, l, r in (first, last))
                if width < 1e-6:
                    continue
                n = 1+int(width*16)
                edges = [[at(v, t) for t in steps(l, r, n)] for v, l, r in (first, last)]
                for i in range(n):
                    paint.fill(part, edges[0][i:i+2], edges[1][i:i+2], WHITE, d < 0)


def winglet(m, wing, d, label):
    tip = G.span/2
    if paint.THY:
        foil(m, wing, WING, d, 29, 30.75, 0, 1, GREY, 12)
        foil(m, wing, WING, d, 30.75, tip, 0, 1, paint.RED, 12)
    else:
        foil(m, wing, WING, d, 29, tip, 0, 1, BLUE, 12)
    for f in [-1, 1]:
        reverse = d*f > 0
        def at(x, t):
            return point(WING, d, x, t, f)+tip_normal(d, x)*(f*.009)
        if not m.lod:
            ribs = [x for x, *_ in WING if 29 <= x <= 32.35]
            ribs = sorted(ribs+[(a+b)/2 for a, b in zip(ribs, ribs[1:])])
            wing.patch([[at(x, t) for t in (.001, .017, .038)] for x in ribs],
                       STEEL, reverse=reverse)
        if paint.THY:
            # Project the roundel across the bend in elevation. Chord fraction
            # and span both change rapidly over the last metre of the tip.
            def edge(y, left, right, n):
                a, b = 31, tip
                for _ in range(12):
                    x = (a+b)/2
                    le, te, h, _ = interp(WING, x)
                    if h < y:
                        a = x
                    else:
                        b = x
                assert le < left and right < te
                return [at(x, (z-le)/(te-le)) for z in steps(left, right, n)]
            for row, nxt in paint.roundel(44.85, 8.45, .345, m.lod):
                width = max(r-l for _, l, r in (row, nxt))
                n = 1+int(width*(6 if m.lod else 11))
                left, right = edge(*row, n), edge(*nxt, n)
                for i in range(n):
                    paint.fill(wing, left[i:i+2], right[i:i+2], WHITE, reverse)
        else:
            for start, stop, col in [(.16, .22, GOLD), (.27, .5, TEAL)]:
                wing.patch([[at(x, t) for t in steps(start, stop, 4)]
                            for x in steps(29, tip, 24)], col, reverse=reverse)
    nav = point(WING, d, 30.9, 0)+V((0, 0, -.055))
    strobe = point(WING, d, 31.4, 1)+V((0, 0, .06))
    m.part('light_nav_'+label, nav, wing)
    m.part('light_strobe_'+label, strobe, wing)
    if not m.lod:
        wing.tube(nav, nav+V((0, 0, .16)), .047, 'be2321' if d < 0 else '009464', end=.075)
        wing.tube(strobe, strobe-V((0, 0, .14)), .037, WHITE, end=.054)


def root_fairing(m, d):
    # Wrap the upper wing root into the centre section. The outer edge is
    # buried just inside the wing profile, the inner edge inside the barrel.
    rows = []
    for t in steps(.005, .99, 15 if m.lod else 36):
        x = 3.83+.92*sin(pi*t)
        p = point(WING, 1, x, t, 1)
        # Ease the shoulder down from the sidewall to the upper skin.
        crown = p.y+.51+.18*cos(pi*t)
        rows.append([(d*(2.52+u*(x-2.52)), p.y-.034+(crown-p.y)*(1-u)**2,
                      p.z+(1-u)*(-2.66*(1-t)**5+3.17*t**5)) for u in steps(0, 1, 5 if m.lod else 10)])
    m.skin.patch(rows, 'd8dfe6', reverse=d < 0)
    # Close both lips into the belly, including with slats and flaps down.
    for edge, sign in [(rows[0], -1), (rows[-1], 1)]:
        lip = [[(x*(1-.31*t*t), y-t*.85, z+sign*.16*sin(pi*t)) for x, y, z in edge]
               for t in steps(0, 1, 5)]
        m.skin.patch(lip, 'd8dfe6', reverse=d*sign < 0)
    if not m.lod:
        # A flush seal along the shoulder instead of a raised pipe.
        m.skin.patch([[V(p)+V((0, .008, 0)), V(p)+V((d*.021, .008, 0))]
                      for p in (row[5] for row in rows[2:-3])], STEEL, reverse=d < 0)


def tailplane(m, d, label):
    end, tip = 8.71, TAIL[-1][0]
    if m.lod:
        foil(m, m.skin, TAIL, d, 0, tip, 0, 1, GREY, 20)
        return
    # Wrap the stabilizer box into the tapering rear fuselage. Both
    # shoulders die away before the elevator hinge and the door liner.
    for f in (-1, 1):
        rows = []
        for t in (.001, .012, .031, .07, .14, .23, .34, .46, .55, .63, .7):
            row = []
            for u in steps(0, 1, 6):
                x = 1.21+u*(1.03+.44*sin(pi*t))
                p = point(TAIL, d, x, t, f)
                weight = (1-u)**2*(1-t/.71)
                row.append(p+V((0, f*(.46*weight-.014), -.49*weight*(1-t)**6)))
            rows.append(row)
        m.skin.patch(rows, 'd9e1e9', reverse=d*f < 0)
    # Root glove and outboard horn remain fixed through full pitch travel.
    start = 1.4
    foil(m, m.skin, TAIL, d, 0, start, 0, 1, GREY, 12)
    foil(m, m.skin, TAIL, d, start, end, 0, .704, GREY, 14)
    foil(m, m.skin, TAIL, d, end, tip, 0, 1, GREY, 14)
    elevator = control(m, None, 'elevator_'+label, TAIL, d, start, end, .706)
    foil(m, elevator, TAIL, d, start+.016, end-.016, .708, 1, 'd5dde5', 6)
    for f in (-1, 1):
        def at(x, t):
            return point(TAIL, d, x, t, f)+V((0, f*.006, 0))
        for a, b, color in [(.002, .041, STEEL), (.698, .704, SEAM)]:
            m.skin.patch([[at(x, t) for t in steps(a, b, 3)] for x in steps(start, end, 9)],
                         color, reverse=d*f > 0)
        for x in (2.22, 4.14, 6.31, 8.33):
            elevator.patch([[at(u, t) for t in (.709, .733, .755)] for u in (x-.065, x+.065)],
                           STEEL, reverse=d*f > 0)
        # Narrow chordwise elevator panel break.
        elevator.patch([[at(x, t) for t in steps(.712, .995, 5)] for x in (5.6, 5.62)],
                       STEEL, reverse=d*f > 0)


def vertical_tail(m, color):
    low, high = RUDDER
    foil(m, m.skin, FIN, 1, low, high, 0, .685, color, 18)
    rudder = control(m, None, 'rudder', FIN, 1, low, high, .685)
    foil(m, rudder, FIN, 1, low, high, .686, 1, color, 8)

    # The dielectric cap stays with the fin. Roll the corners in elevation
    # and close the tip above the moving blade.
    foil(m, m.skin, CAP, 1, CAP[0][0], G.height, 0, 1, color, 13)

    # Dorsal fillet sweeps out onto the curved barrel ahead of the spar.
    # Tuck the aft edge into the fixed section below the emblem.
    stations = [(8.43, 48.95, 56.2, 1.52), (8.64, 49.65, 56, 1.24),
                (8.78, 50.49, 55.8, .93), (9.04, 51.28, 55.5, .69),
                (9.43, 51.98, 55.2, .53), (9.94, 52.63, 54.8, .42)]
    for d, _ in SIDES:
        m.skin.patch([[(d*w*sqrt(t)*(1-.82*t), y, z+t*(end-z))
                       for t in (.0, .018, .06, .15, .28, .5, .73, 1)]
                      for y, z, end, w in stations], color, reverse=d < 0)
        if m.lod:
            continue
        # Narrow red joint seals, with interruptions at the hinge knuckles.
        for a, b in [(8.22, 9.5), (9.66, 11.47), (11.63, 13.52), (13.68, 15.39), (15.55, 16.97)]:
            m.skin.patch([[point(FIN, 1, y, t, d)+V((d*.004, 0, 0)) for t in (.681, .685)]
                          for y in steps(a, b, 3)], '81202b' if paint.THY else SEAM, reverse=d < 0)
        for y in (9.58, 11.55, 13.6, 15.47):
            a, b = [point(FIN, 1, v, .685, d) for v in (y-.08, y+.08)]
            m.skin.tube(a, b, .024, color, 6)
    return rudder


# Pairs are chord fraction and signed fraction of the local half-thickness.
# Matching concave/convex sections leave a shallow running clearance. The
# exposed nose and rear cove belong to the fixed beam in every flap setting.
BOX = [(.029, 0), (.034, .48), (.054, .8), (.103, 1), (.16, 1), (.23, 1),
       (.31, 1), (.4, 1), (.49, 1), (.565, 1), (.632, 1), (.69, 1),
       (.767, 1), (.749, .89), (.731, .5), (.726, 0), (.73, -.55),
       (.746, -1), (.68, -1), (.59, -1), (.5, -1), (.4, -1), (.3, -1),
       (.21, -1), (.14, -1), (.09, -1), (.057, -1), (.036, -1), (.03, -.58)]
SLAT = [(0, 0), (.0015, 1), (.006, 1), (.013, 1), (.024, 1), (.042, 1),
        (.066, 1), (.102, 1), (.052, .78), (.031, .45), (.026, 0),
        (.027, -.56), (.035, -1), (.021, -1), (.011, -1), (.004, -1), (.001, -1)]
FLAP = [(.729, 0), (.735, .53), (.751, .87), (.77, 1), (.81, 1), (.87, 1),
        (.934, 1), (1, 1), (1, -1), (.93, -1), (.85, -1), (.786, -1),
        (.748, -1), (.735, -.57)]


def panel(part, d, a, b, section, color):
    ribs = steps(a, b, max(2, round((b-a)/1.45)))
    ribs = sorted(set(ribs+[x for x, *_ in WING if a < x < b]))
    part.patch([[point(WING, d, x, t, f) for t, f in section] for x in ribs],
               color, True, True, reverse=d > 0)
    return ribs


def wing_skin(wing, d, ribs):
    # Reuse the beam's ribs and chord stations. Straight strips between
    # analytic endpoints alone can sink through the curved skin.
    a, b = ribs[0], ribs[-1]

    def at(x, t, f):
        return point(WING, d, x, t, f)+V((0, f*.006, 0))

    # Upper walkway boundaries and lower spar joints. Keep the paint
    # width in metres as the wing narrows.
    for f, stations in [(1, (.16, .565)), (-1, (.21, .59))]:
        for t in stations:
            rows = []
            for x in ribs:
                le, te, _, _ = interp(WING, x)
                rows.append([at(x, u, f) for u in (t, t+.022/(te-le))])
            wing.patch(rows, '75879a' if f == 1 else STEEL, reverse=d*f > 0)
        # A narrow recessed strap bridges the small wedge that opens
        # on the tensile side of each flex joint.
        if a > BEAMS[0]:
            ts = sorted(t for t, face in BOX if face == f and .1 < t < .7)
            wing.patch([[point(WING, d, x, t, f*.95) for t in ts] for x in (a-.082, a+.032)],
                       STEEL, reverse=d*f > 0)

    # Oval inspection panel seals along the lower fuel bay, clear of the
    # refuelling coupling. Use the local chord to carry them through sweep.
    for centre in (5.74, 7.23, 8.72, 11.02, 12.42, 15.16, 16.54, 17.92, 19.3, 20.74, 22.14, 23.54):
        if not a < centre < b:
            continue

        def rim(theta, scale):
            x = centre+.152*scale*cos(theta)
            le, te, _, _ = interp(WING, x)
            return at(x, .4+.246*scale*sin(theta)/(te-le), -1)

        wing.patch([[rim(theta, r) for theta in angles(14)] for r in (.88, 1)], STEEL,
                   loop=True, reverse=d < 0)


def leading_edge(m, wing, d, label, k, a, b):
    # Fixed cuffs fair into the root shoulder and the top of the Trent
    # pylon. No travelling slat passes through the engine mount.
    if k == 0:
        panel(wing, d, a, 4.18, SLAT, GREY)
        panel(wing, d, G.engineX-.58, b, SLAT, GREY)
        a, b = 4.18, G.engineX-.58
    slat = control(m, wing, f'slat_{label}_{k+1}', WING, d, a, b, .092)
    ribs = panel(slat, d, a+.009, b-.009, SLAT, 'dce2e8')
    for f in (-1, 1):
        slat.patch([[point(WING, d, x, t, f)+V((0, f*.008, -.004))
                     for t in (.0015, .006, .013, .024)] for x in ribs], STEEL, reverse=d*f > 0)
    # The long outer device has several skins on one rig. Short
    # guides follow the slat into the slot, disappearing inside when stowed.
    bays = 3 if k == 1 else 2
    for x in steps(a, b, bays)[1:-1]:
        slat.patch([[point(WING, d, u, t, 1)+V((0, .012, 0))
                     for t in (.0015, .006, .013, .024, .042, .066, .102)]
                    for u in (x-.01, x+.01)], SEAM, reverse=d > 0)
    for x in steps(a+.48, b-.48, bays):
        p = point(WING, d, x, .033)
        rise = min(.18, (point(WING, d, x, .12, 1).y-p.y)*.55)
        slat.tube(p-V((0, 0, .05)), p+V((0, rise, .49)), .038, STEEL, 6, end=.03)


def trailing_edge(m, wing, d, label, k, a, b):
    if k == 0:
        panel(wing, d, a, 4.07, FLAP, GREY)
        a = 4.07
    kind = ['flap', 'flap', 'flaperon', 'aileron'][k]
    name = kind+'_'+label+(f'_{k+1}' if k < 2 else '')
    ctl = control(m, wing, name, WING, d, a, b, .75)
    ribs = panel(ctl, d, a+.015, b-.015, FLAP, 'cfd8e1')
    # Wrap the stainless abrasion strip around the lip exposed at extension.
    ctl.patch([[point(WING, d, x, t, f)+V((0, .004, -.006))
                for t, f in FLAP[:4]] for x in ribs], STEEL, reverse=d > 0)
    for f in (-1, 1):
        def at(x, t):
            return point(WING, d, x, t, f)+V((0, f*.006, 0))
        ctl.patch([[at(x, t) for t in (.93, .935)] for x in ribs], STEEL, reverse=d*f > 0)
        for x in steps(a, b, 3 if k < 2 else 2)[1:-1]:
            ctl.patch([[at(u, t) for t in (.77, .81, .87, .934, .998)] for u in (x, x+.017)],
                      STEEL, reverse=d*f > 0)
    if k == 3:
        for x in (26.13, 27.62, 28.72):
            p = point(WING, d, x, 1)
            ctl.tube(p-V((0, 0, .05)), p+V((0, 0, .19)), .012, SEAM, 5, end=.005)
    return ctl


def spoiler_panel(m, wing, d, label, index, left, right):
    # A closed tapered sandwich. The bottom and edge faces remain visible
    # at full lift dump, with a stiffener on either side of the jack.
    hinge = .59
    blade = control(m, wing, f'spoiler_{label}_{index}', WING, d, left, right, hinge, 1)
    ribs = steps(left, right, 4)

    def skin(x, u, lift=0):
        t = hinge+.183*u
        return point(WING, d, x, t, 1)+V((0, .019+.024*sin(pi*u)+lift, 0))
    us = (0, .22, .55, .83, 1)
    rows = [[skin(x, u) for u in us]+[skin(x, u, -.016-.022*sin(pi*u)) for u in reversed(us)]
            for x in ribs]
    blade.patch(rows, 'acbac7', True, True, reverse=d > 0)
    blade.patch([[skin(x, u, .004) for u in (.978, 1)] for x in ribs], SEAM, reverse=d > 0)
    blade.patch([[skin(x, u, .004) for u in us] for x in (left, left+.022)], SEAM, reverse=d > 0)
    for x in (ribs[1], ribs[3]):
        blade.patch([[skin(v, u, -.048) for u in (.07, .32, .58, .84)]
                     for v in (x-.047, x+.047)], STEEL, reverse=d < 0)
    blade.tube(skin(ribs[2], .08, -.088), skin(ribs[2], .55, -.052), .036, SEAM, 6)
    wing.patch([[point(WING, d, x, t, 1)+V((0, .007, 0)) for t in (.603, .632, .69, .753)]
                for x in ribs], '8291a1', reverse=d > 0)


# Three flap supports per wing, AC 2-2-0 sheet 2. The pivoting aft
# fairing tapers past the trailing edge, visible even in clean flight.
TRACKS = (7.86, 12.75, 17.02)


def flap_track(wing, flap, d, x):
    p = point(WING, d, x, .75, -1)
    chord = point(WING, d, x, 1).z-p.z
    size = 1.22-.031*x
    length = chord+1.28*size

    def ring(z, width, low, high):
        return [(p.x+width*size*sin(t), p.y+size*(low+high+(high-low)*cos(t))/2, p.z+z)
                for t in angles(14)]

    # Shallow top, deep rounded keel and a separate sliding collar. Start
    # each half inside the host skin so there is no daylight at the saddle.
    nose = [(-2.9*size, .035, -.09, .01), (-2.55*size, .17, -.26, .07),
            (-1.8*size, .28, -.43, .13), (-.87, .336, -.56, .17), (-.07, .35, -.59, .18)]
    tail = [(-.045, .35, -.59, .18), (.19*length, .345, -.58, .19),
            (.43*length, .318, -.53, .195), (.68*length, .267, -.441, .153),
            (.82*length, .205, -.36, .047), (.94*length, .107, -.259, -.077),
            (length, .018, -.202, -.17)]
    for part, stations in ((wing, nose), (flap, tail)):
        part.patch([ring(*row) for row in stations], 'e1e6eb', True, True)
    flap.patch([ring(z, .353, -.595, .183) for z in (-.044, .008)], STEEL, True)
    # The short fixed slide bridges the Fowler translation. Its end sits
    # inside the moving shell at both limits of travel.
    wing.tube(p+V((0, -.25*size, -.42)), p+V((0, -.31*size, .14)), .127*size, SEAM, 10)
    wing.tube(p+V((0, -.31*size, .13)), p+V((0, -.39*size, .77)), .082*size, STEEL, 10)
    for side in (-1, 1):
        pin = p+V((side*.327*size, -.23*size, -.31))
        wing.tube(pin, pin+V((side*.032, 0, 0)), .067*size, STEEL, 8)


def build(m):
    for d, label in SIDES:
        wing = m.skin
        root_fairing(m, d)
        # Nested beam segments carry the outboard panels, spoilers and lights.
        for k, (a, b) in enumerate(zip(BEAMS, BEAMS[1:])):
            if k:
                wing = m.part(f'flex_{label}_{k}', point(WING, d, a, .43), wing)
            if k == 4:
                winglet(m, wing, d, label)
                continue
            if m.lod:
                foil(m, wing, WING, d, a, b, 0, 1, GREY, 20)
                continue
            ribs = panel(wing, d, a, b, BOX, GREY)
            wing_skin(wing, d, ribs)
            if k == 1:
                port = point(WING, d, 13.8, .36, -1)
                wing.tube(port+V((0, .04, 0)), port-V((0, .05, 0)), .21, SEAM, 18)
                wing.tube(port-V((0, .05, 0)), port-V((0, .072, 0)), .117, GOLD, 18)
                m.part('service_fuel_'+label, port-V((0, .072, 0)), wing)
            leading_edge(m, wing, d, label, k, a, b)
            ctl = trailing_edge(m, wing, d, label, k, a, b)
            start = max(a, 4.17)
            for j in range(2):
                left, right = start+(b-start)*j/2+.018, start+(b-start)*(j+1)/2-.018
                spoiler_panel(m, wing, d, label, 2*k+j+1, left, right)
            for x in TRACKS:
                if a < x < b:
                    flap_track(wing, ctl, d, x)
        tailplane(m, d, label)
    rudder = vertical_tail(m, paint.RED if paint.THY else BLUE)
    if paint.THY:
        for d, _ in SIDES:
            fin_mark(m, rudder, d)
        return
    for d, label in SIDES:
        for start, end, col in [(.03, .1, GOLD), (.15, .43, TEAL), (.49, .54, WHITE)]:
            m.skin.patch([[point(FIN, 1, y, .67-(y-8.35)*.072-t*(17.26-y)*.069, d*1.045)
                           for t in steps(start, end, 4)] for y in steps(8.35, 16.96, 22)], col)
