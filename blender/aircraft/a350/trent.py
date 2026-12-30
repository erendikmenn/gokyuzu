"""Twin annular cowls, twisted fan blades, translating reverser sleeves and hot sections."""
from math import cos, sin, tau, pi
import paint
from mesh import G, SIDES, WHITE, STEEL, TEAL, DARK, BLACK, GREY, SEAM, angles, steps


# Rolls-Royce Trent XWB, 118-inch fan inside the acoustic liner.
FAN_RADIUS = 118*.0254/2
BLADES = 22
SPINNER, SPIRAL = '19191b', 'fff2ca'
CASCADE = '8a8984'


def rotor(fan, x, y, z, ring, lod):
    # The marking follows the same ogive as the spinner, including the
    # steep outer turn. Keep it just proud of the faceted metal surface.
    def station(r):
        return .62+2.55*r*r+.19*r

    profile = [(station(r), r) for r in steps(.002, .38, 3 if lod else 8)]
    ring(fan, profile+[(1.31, .447), (1.65, .47)], SPINNER, 16 if lod else 48)
    if lod:
        return
    stripe = []
    for t in steps(0, 1, 80):
        a = 4.29-tau*1.66*(1-t)
        r = .031+.292*t
        w = .005+.01*sin(pi*t*.8)
        stripe.append([(x+b*sin(a), y+b*cos(a), z+station(b)-.004) for b in (r-w, r+w)])
    fan.patch(stripe, SPIRAL, reverse=True)

    # Root, forward sweep, inflection and tip. The section twists from
    # almost axial at the dovetail to a broad, shallow chord at the casing.
    for a in angles(BLADES):
        def blade(t, u):
            r = .365+(FAN_RADIUS-.365)*t
            sweep = .079*sin(tau*(t-.15))-.097*t
            chord = .275+.024*t-.064*sin(pi*t)
            b = a+sweep+chord*u+.038*sin(pi*u)*(1-t)
            s = 1.177-.103*sin(pi*t)+.019*t+(.43-.185*t)*u-.049*sin(pi*u)
            return x+r*sin(b), y+r*cos(b), z+s
        span = steps(0, 1, 13)
        fan.patch([[blade(t, u) for u in (0, .022)] for t in span], 'adb8c4')
        fan.patch([[blade(t, u) for u in (.022, .25, .66, 1)] for t in span], '4b4c4d')


def badge(part, x, y, z, d):
    # Small twin R monogram on the fixed part of the cowling.
    def at(u, v, lift):
        a = d*(pi/2-(v-.5)*.164)
        r = 1.970+lift
        return x+r*sin(a), y+r*cos(a), z+1.83-d*.24*(u-.5)

    for u, v, lift, col in [(.5, .5, .006, STEEL), (.455, .465, .010, paint.NAVY)]:
        part.patch([[at(.5+i, .5+j*v, lift) for i in (-u, u)] for j in steps(-1, 1, 6)], col, reverse=True)
    for ox, oy, lift in [(.188, .28, .014), (.35, .185, .018)]:
        paths = [[(ox+.005*i, oy+.005*j) for i, j in path] for path in paint.CAPS['R']]
        for a, b in paint.strips(paths, .12):
            def edge(h, left, right):
                return [at(t, h, lift) for t in (left, right)]
            paint.fill(part, edge(*a), edge(*b), GREY, True)
    for v in (.14, .84):
        part.patch([[at(u, j, .016) for u in (.06, .94)] for j in (v, v+.02)], GREY, reverse=True)


def reverser(alloy, sleeve, x, y, z, ring, lod):
    # The forward return flange clears the fixed guide vanes for the whole
    # 620 mm travel. The aft shroud carries its own dark inner liner.
    ring(sleeve, [(2.916, 1.938), (2.916, 1.958), (3.4, 1.92),
                  (4.2, 1.805), (4.48, 1.725)], 'edf0f1')
    ring(sleeve, [(4.48, 1.725), (4.495, 1.674), (3.94, 1.753)], '888b8e')
    if not paint.THY:
        ring(sleeve, [(3.76, 1.874), (3.84, 1.864)], TEAL)
    if lod:
        return
    ring(sleeve, [(4.435, 1.744), (4.48, 1.731)], STEEL)

    def radius(s):
        return 1.916-.103*(s-2.92)

    for s in steps(2.981, 3.507, 7):
        r = radius(s)
        ring(alloy, [(s-.036, r-.04), (s, r)], CASCADE, 48)
    for i, t in enumerate(angles(48)):
        width = .022 if i % 4 == 0 else .007
        alloy.patch([[(x+r*sin(t+u), y+r*cos(t+u), z+s)
                      for u, r in [(-width, radius(s)-.041), (-width, radius(s)+.004),
                                   (width, radius(s)+.004), (width, radius(s)-.041)]]
                     for s in (2.928, 3.527)], STEEL, smooth=False)


def exhaust(alloy, ring, lod):
    # Separate bypass nozzle, heat-stained titanium skirt, annular hot duct
    # and the centre plug. Smaller radii need fewer circumferential samples.
    n = 16 if lod else 40
    ring(alloy, [(1.65, 1.21), (3.68, 1.18), (4.49, 1.078), (5.12, .961)], '49484a', n)
    ring(alloy, [(5.12, .961), (5.27, .935)], 'a39e97', n)
    ring(alloy, [(5.27, .935), (5.84, .806), (5.89, .775)], '81786f', n)
    ring(alloy, [(5.89, .775), (5.88, .75), (5.16, .716), (5.16, .438)], '2e2c2a', n)
    ring(alloy, [(5.16, .438), (5.89, .438), (6.27, .342), (6.61, .18),
                 (6.81, .041), (6.81, .003)], '58534f', n)
    if not lod:
        ring(alloy, [(5.824, .443), (5.9, .44)], 'a69886', n)
        ring(alloy, [(6.595, .193), (6.62, .18)], '3a3736', n)


def fittings(part, sleeve, x, y, z, side):
    # Low-contrast removable access panels and hooded cooling slots.
    def panel(body, a, span, profile, col):
        body.patch([[(x+r*sin(side*t), y+r*cos(t), z+s)
                     for t in (a-span, a, a+span)] for s, r in profile], col, reverse=side < 0)

    panel(part, 1.14, .062, [(1.63, 1.976), (2.13, 1.977)], 'c1c6cb')
    panel(part, 1.14, .055, [(1.645, 1.98), (2.115, 1.981)], 'e7eaed')
    panel(part, 1.177, .007, [(1.843, 1.984), (1.921, 1.985)], SEAM)
    for s in steps(2.52, 2.75, 5):
        r = 1.97-.018*(s-2.19)
        panel(part, 1.986, .034, [(s, r+.006), (s+.032, r+.006)], DARK)
        panel(part, 1.986, .036, [(s+.013, r+.018), (s+.036, r+.007)], STEEL)
    for a in (.74, 2.49):
        panel(sleeve, a, .004, [(2.917, 1.963), (3.4, 1.926), (4.2, 1.811), (4.44, 1.744)], 'adb4ba')
    panel(sleeve, 2.07, .063, [(3.125, 1.948), (3.4, 1.926), (3.644, 1.891)], 'dce1e4')
    panel(sleeve, 2.07, .052, [(3.495, 1.913), (3.592, 1.9)], DARK)
    panel(sleeve, 2.07, .054, [(3.34, 1.939), (3.516, 1.948)], 'e3e6e8')
    for t in (2.016, 2.124):
        sleeve.patch([[(x+side*r*sin(t), y+r*cos(t), z+s) for r in radii]
                      for s, radii in [(3.34, (1.925, 1.939)), (3.516, (1.9, 1.948))]],
                     GREY, reverse=(t < 2.07) != (side > 0))


def build(m):
    alloy = m.part('engine_alloy', finish='alloy')
    for i, (d, label) in enumerate(SIDES, 1):
        x, y, z = d*G.engineX, G.engineClearance+1.97, G.engineFront
        m.part(f'engine_{i}', (x, y, z+2.5))
        m.part(f'nozzle_{i}', (x, y, z+6.1))
        fan = m.part(f'fan_{i}', (x, y, z+1.24), finish='alloy')
        rev = m.part(f'reverser_{i}', (x, y, z+3.3))
        n = 24 if m.lod else 64

        def ring(part, profile, col, segments=n):
            part.patch([[(x+r*sin(t), y+r*cos(t), z+s) for t in angles(min(n, segments))]
                        for s, r in profile], col, True)

        # The upper lip projects forward, the lower lip recedes. Blend to
        # circular sections before the spinner rather than raking the fan.
        def inlet(part, profile, col):
            part.patch([[(x+r*sin(t), y+r*cos(t), z+s-.228*cos(t)*(1-s/.84))
                         for t in angles(n)] for s, r in profile], col, True)

        inlet(alloy, [(.32, 1.599), (.158, 1.626), (.05, 1.669), (0, 1.726),
                      (.009, 1.788), (.068, 1.845), (.185, 1.887), (.355, 1.915)], 'c7c6c3')
        inlet(m.skin, [(.355, 1.915), (.84, 1.952)], WHITE)
        ring(m.skin, [(.84, 1.952), (1.45, 1.969), (2.19, 1.97), (2.9, 1.957)], WHITE)
        ring(alloy, [(2.88, 1.883), (3.8, 1.789), (4.57, 1.69), (4.57, 1.65), (1.9, 1.573),
                     (1.42, 1.516), (1.01, 1.516), (.84, 1.54)], '373739')
        inlet(alloy, [(.84, 1.54), (.32, 1.599)], '545456')
        reverser(alloy, rev, x, y, z, ring, m.lod)
        ring(alloy, [(1.64, .035), (1.64, 1.567)], BLACK)
        exhaust(alloy, ring, m.lod)
        rotor(fan, x, y, z, ring, m.lod)
        if not m.lod:
            for s, r in [(.84, 1.957), (1.43, 1.974), (2.37, 1.972), (2.88, 1.963)]:
                ring(m.skin, [(s, r), (s+.014, r)], STEEL)
            ring(alloy, [(1.018, 1.512), (.951, 1.519)], '767474')
            for t in angles(12):
                inlet_edge = [(.32, 1.594), (.84, 1.534), (1.01, 1.51)]
                alloy.patch([[(x+r*sin(a), y+r*cos(a), z+s-.228*cos(a)*max(0, 1-s/.84))
                              for a in (t, t+.005)] for s, r in inlet_edge], DARK, reverse=True)
            # Inboard strake, inlet warning bars and split-cowl latches.
            m.skin.patch([[(x-d*offset, y+v+j, z+s) for offset, j in
                           [(1.84, -.022), (w, -.006), (w, .006), (1.84, .022)]]
                          for s, v, w in [(.83, .37, 1.966), (1.15, .52, 2.07),
                                          (2.41, .5, 2.18), (2.7, .41, 2.04)]],
                         GREY, True, True, reverse=d < 0)
            for side in [-1, 1]:
                if paint.THY:
                    badge(m.skin, x, y, z, side)
                for a in [.65, 2.61]:
                    m.skin.patch([[(x+r*sin(t), y+r*cos(t), z+s) for t in [side*a, side*(a+.009)]]
                                  for s, r in [(.84, 1.958), (1.45, 1.976), (2.19, 1.977), (2.9, 1.964)]],
                                 STEEL, reverse=side < 0)
                fittings(m.skin, rev, x, y, z, side)
                for t in [-1.91, -1.35]:
                    a = side*t
                    m.skin.patch([[(x+1.94*sin(b), y+1.94*cos(b), z+s-.228*cos(b)*(1-s/.84)) for b in [a-.039, a, a+.039]]
                                  for s in [.54, .58]], 'c43028')
                for s in [1.63, 1.93, 2.22, 2.58]:
                    a = side*2.76
                    alloy.tube((x+1.968*sin(a), y+1.968*cos(a), z+s),
                               (x+1.968*sin(a), y+1.968*cos(a), z+s+.118), .024, SEAM)
            m.skin.tube((x, y-1.94, z+2.5), (x, .766, z+2.63), .027, SEAM, 8, end=.014)
        # Broad shoulder over the nacelle narrows to a heat shield underneath
        # the wing. Keep the fairing on the fixed side of the translating cowl.
        def pylon(part, profile, color):
            section = [(-.72, 1), (.72, 1), (.95, .91), (1, .74), (.93, .21),
                       (.63, 0), (-.63, 0), (-.93, .21), (-1, .74), (-.95, .91)]
            part.patch([[(x+w*u, lo+(hi-lo)*v, z+s) for u, v in section]
                        for s, w, lo, hi in profile], color, True, True)

        pylon(m.skin, [(1.29, .085, 4.53, 4.708), (1.78, .28, 4.46, 4.84),
                       (2.52, .43, 4.26, 5.077), (3.38, .55, 4.09, 5.184),
                       (4.55, .53, 3.67, 5.098), (5.42, .43, 3.54, 4.86),
                       (7.35, .29, 3.56, 4.47), (9.22, .044, 3.86, 4.12)], WHITE)
        if not m.lod:
            pylon(alloy, [(4.37, .271, 3.62, 3.99), (5.22, .333, 3.541, 3.9),
                          (6.01, .31, 3.451, 3.82), (7.4, .248, 3.48, 3.77),
                          (8.98, .044, 3.79, 3.96)], '938f89')
            for side in (-1, 1):
                for s, w, low, high in [(3.38, .55, 4.6, 5.16), (5.42, .43, 3.72, 4.12)]:
                    m.skin.patch([[(x+side*(w+.005), h, z+a) for a in (s, s+.012)]
                                  for h in (low, high)], STEEL, reverse=side < 0)
        m.part('light_landing_'+label, (d*4.5, 4.23, 23.58))
