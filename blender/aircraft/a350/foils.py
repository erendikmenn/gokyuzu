"""Cranked, washed-out supercritical sections and a swept, rolled wing tip."""
from math import sin, cos, pi, sqrt
from mathutils import Vector as V
import paint
from mesh import G, SIDES, WHITE, BLUE, TEAL, GOLD, GREY, SEAM, STEEL, steps, interp, angles

# Span station, leading edge, trailing edge, chord line height, thickness ratio.
WING = [(2.25, 21.97, 38.99, 4.03, .137), (5, 24.14, 39.17, 4.12, .125),
        (9, 27.32, 39.5, 4.38, .112), (12, 29.74, 39.68, 4.72, .108),
        (16, 32.68, 40.87, 5.16, .104), (20, 35.57, 42.08, 5.64, .099),
        (23, 37.71, 43.03, 6.04, .095), (26, 39.88, 44.01, 6.48, .092),
        (29, 42.01, 44.97, 6.97, .087), (30.1, 42.83, 45.28, 7.19, .082),
        (31, 43.58, 45.61, 7.6, .08), (31.65, 44.38, 46, 8.19, .078),
        (32.1, 45.08, 46.37, 8.91, .074), (G.span/2, 45.75, 46.68, G.winglet, .05)]
TAIL = [(0, 53.35, 61.21, 6.29, .115), (4, 56.47, 62.88, 6.81, .104),
        (9.8, 61.59, 65.97, 7.62, .09), (10.98, 62.84, G.length, 7.82, .072)]
FIN = [(7.25, 48, 61.8, 0, .106), (8.72, 51.45, 62.14, 0, .11),
       (9.64, 53.21, 62.49, 0, .102), (16.87, 59.59, 64.91, 0, .082),
       (G.height, 60.2, 64.98, 0, .072)]


def point(table, d, x, t, face=0):
    le, te, h, thick = interp(table, x)
    c = te-le
    z = le+t*c
    # Broad upper deck, round leading edge, finite thin trailing edge.
    half = c*thick*(1.51*sqrt(t)-.62*t-1.83*t**2+1.48*t**3-.53*t**4)
    camber = c*(.021*sin(pi*t)+(.032-.0013*x)*(.45-t)) if table is WING else 0
    y = h+camber+face*half
    return V((y, x, z) if table is FIN else (d*x, y, z))


def foil(m, part, tab, d, a, b, start, stop, color, n):
    n = max(2, n//2) if m.lod else n
    ts = [start+(stop-start)*(.5-.5*cos(pi*i/n)) for i in range(n+1)]
    profile = [(t, 1) for t in ts]+[(t, -1) for t in reversed(ts) if t > 0]
    xs = [x for x, *_ in tab if a < x < b]
    if not m.lod:
        xs.extend(steps(a, b, max(2, round(b-a)))[1:-1])
    part.patch([[point(tab, d, x, t, f) for t, f in profile] for x in sorted(set([a, b]+xs))],
               color, True, True, reverse=d > 0 and tab is not FIN)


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

    for row, nxt in paint.roundel(60.18, 12.92, 2.64, m.lod):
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
                if min(r-l for _, l, r in (first, last)) < 1e-6:
                    paint.fill(part, *[[at(v, l), at(v, r)] for v, l, r in (first, last)], WHITE, d < 0)
                else:
                    n = 1+int(width*(7 if m.lod else 15))
                    part.patch([[at(v, t) for t in steps(l, r, n)] for v, l, r in (first, last)], WHITE, reverse=d < 0)


def build(m):
    for d, label in SIDES:
        wing = m.skin
        # Nested beam segments carry the outboard panels, spoilers and lights.
        for k, (a, b) in enumerate([(2.25, 9), (9, 16), (16, 23), (23, 29), (29, G.span/2)]):
            if k:
                wing = m.part(f'flex_{label}_{k}', point(WING, d, a, .43), wing)
            if m.lod or k == 4:
                foil(m, wing, WING, d, a, b, 0, 1, BLUE if k == 4 else GREY, 26)
                if k == 4:
                    for start, stop, col in [(.16, .22, GOLD), (.27, .5, TEAL)]:
                        for face in (-1, 1):
                            wing.patch([[point(WING, d, x, t, face)+V((0, face*.014, 0)) for t in steps(start, stop, 4)]
                                        for x in steps(29, G.span/2, 15)], col)
                    m.part('light_nav_'+label, point(WING, d, 30.9, 0)+V((0, 0, -.055)), wing)
                    m.part('light_strobe_'+label, point(WING, d, 31.4, 1)+V((0, 0, .06)), wing)
                continue
            foil(m, wing, WING, d, a, b, .137, .732, GREY, 15)
            if k == 1:
                port = point(WING, d, 13.8, .36, -1)
                wing.tube(port+V((0, .04, 0)), port-V((0, .05, 0)), .21, SEAM, 18)
                wing.tube(port-V((0, .05, 0)), port-V((0, .072, 0)), .117, GOLD, 18)
                m.part('service_fuel_'+label, port-V((0, .072, 0)), wing)
            slat = control(m, wing, f'slat_{label}_{k+1}', WING, d, a, b, .137)
            foil(m, slat, WING, d, a+.008, b-.008, 0, .136, 'dce2e8', 11)
            slat.patch([[point(WING, d, x, t, 1.01) for t in [.002, .006, .014, .022]]
                        for x in steps(a, b, 10)], STEEL)
            kind = ['flap', 'flap', 'flaperon', 'aileron'][k]
            ctl = control(m, wing, kind+'_'+label+(f'_{k+1}' if k < 2 else ''), WING, d, a, b, .735)
            foil(m, ctl, WING, d, a+.012, b-.012, .734, 1, 'cfd8e1', 9)
            for j in range(2):
                left, right = a+(b-a)*j/2+.035, a+(b-a)*(j+1)/2-.035
                spoiler = control(m, wing, f'spoiler_{label}_{2*k+j+1}', WING, d, left, right, .57, 1)
                rows = [[point(WING, d, x, t, 1)+V((0, .018, 0)) for t in steps(.57, .73, 6)]
                        for x in steps(left, right, 6)]
                spoiler.patch(rows, 'abb9c7', reverse=d > 0)
                spoiler.line(rows[0], .011, SEAM)
                spoiler.line([r[-1] for r in rows], .012, SEAM)
            # Split canoes at the hinge. The fixed nose and actuator remain in
            # the beam, the aft half follows the flap, sharing both draw calls.
            if k == 3:
                continue
            for x in ([5.9, 8.1] if k == 0 else [a+.61*(b-a)]):
                p = point(WING, d, x, .79, -1)
                depth = (1-x/40)*.39
                for part, profile in [(wing, [(-6, .06), (-4, .87), (-2.3, 1)]),
                                      (ctl, [(-2.3, 1), (1, .95), (6, .69), (9, .34), (10, .02)])]:
                    part.patch([[(p.x+r*depth*sin(t), p.y+depth*(.74*r*cos(t)-.27), p.z+depth*z)
                                 for t in angles(14)] for z, r in profile], WHITE, True, True)
                wing.tube(p+V((0, -.07, -3*depth)), p+V((0, -.13, .06)), .076, STEEL)
        foil(m, m.skin, TAIL, d, 0, 10.98, 0, .69, GREY, 18)
        elevator = control(m, None, 'elevator_'+label, TAIL, d, 0, 10.98, .69)
        foil(m, elevator, TAIL, d, 0, 10.98, .692, 1, WHITE, 9)
    fin_color = paint.RED if paint.THY else BLUE
    foil(m, m.skin, FIN, 1, FIN[0][0], G.height, 0, .685, fin_color, 20)
    rudder = control(m, None, 'rudder', FIN, 1, 7.25, G.height, .685)
    foil(m, rudder, FIN, 1, 7.25, G.height, .686, 1, fin_color, 10)
    if paint.THY:
        for d, _ in SIDES:
            fin_mark(m, rudder, d)
        return
    for d, label in SIDES:
        for start, end, col in [(.03, .1, GOLD), (.15, .43, TEAL), (.49, .54, WHITE)]:
            m.skin.patch([[point(FIN, 1, y, .67-(y-8.35)*.072-t*(17.26-y)*.069, d*1.045)
                           for t in steps(start, end, 4)] for y in steps(8.35, 16.96, 22)], col)
