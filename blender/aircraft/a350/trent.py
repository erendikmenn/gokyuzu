"""Twin annular cowls, twisted fan blades, translating reverser sleeves and hot sections."""
from math import cos, sin, tau, pi
import paint
from mesh import G, SIDES, WHITE, STEEL, TEAL, DARK, BLACK, GREY, SEAM, angles, steps


# Rolls-Royce Trent XWB, 118-inch fan inside the acoustic liner.
FAN_RADIUS = 118*.0254/2
BLADES = 22
SPINNER, SPIRAL = '19191b', 'fff2ca'


def rotor(fan, x, y, z, ring, lod):
    # The marking follows the same ogive as the spinner, including the
    # steep outer turn. Keep it just proud of the faceted metal surface.
    def station(r):
        return .62+2.55*r*r+.19*r

    profile = [(station(r), r) for r in steps(.002, .38, 3 if lod else 8)]
    ring(fan, profile+[(1.31, .447), (1.65, .47)], SPINNER)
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
            chord = .285+.055*(1-t)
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


def build(m):
    alloy = m.part('engine_alloy', finish='alloy')
    for i, (d, label) in enumerate(SIDES, 1):
        x, y, z = d*G.engineX, G.engineClearance+1.97, G.engineFront
        m.part(f'engine_{i}', (x, y, z+2.5))
        m.part(f'nozzle_{i}', (x, y, z+6.1))
        fan = m.part(f'fan_{i}', (x, y, z+1.24), finish='alloy')
        rev = m.part(f'reverser_{i}', (x, y, z+3.3))
        n = 24 if m.lod else 64

        def ring(part, profile, col):
            part.patch([[(x+r*sin(t), y+r*cos(t), z+s) for t in angles(n)] for s, r in profile], col, True)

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
        ring(rev, [(2.916, 1.958), (3.4, 1.92), (4.2, 1.805), (4.48, 1.725), (4.48, 1.685)], WHITE)
        if not paint.THY:
            ring(rev, [(3.76, 1.874), (3.84, 1.864)], TEAL)
        ring(alloy, [(1.64, .035), (1.64, 1.567)], BLACK)
        ring(alloy, [(1.65, 1.21), (3.68, 1.18), (4.46, 1.075), (5.35, .907)], SEAM)
        ring(alloy, [(5.35, .907), (5.81, .816), (5.84, .762), (5.12, .724)], '847f78')
        ring(alloy, [(5.15, .78), (5.15, .43), (5.76, .414), (6.35, .237), (6.68, .02)], DARK)
        rotor(fan, x, y, z, ring, m.lod)
        if not m.lod:
            for s, r in [(.84, 1.957), (1.43, 1.974), (2.37, 1.972), (2.88, 1.963)]:
                ring(m.skin, [(s, r), (s+.014, r)], STEEL)
            ring(rev, [(4.435, 1.744), (4.48, 1.731)], STEEL)
            ring(alloy, [(1.018, 1.512), (.951, 1.519)], '767474')
            for t in angles(12):
                inlet_edge = [(.32, 1.594), (.84, 1.534), (1.01, 1.51)]
                alloy.patch([[(x+r*sin(a), y+r*cos(a), z+s-.228*cos(a)*max(0, 1-s/.84))
                              for a in (t, t+.005)] for s, r in inlet_edge], DARK, reverse=True)
            ring(alloy, [(4.88, 1.003), (4.94, .991)], '98948d')
            # Inboard strake, inlet warning bars and split-cowl latches.
            m.skin.patch([[(x-d*offset, y+v, z+s) for s, v in [(.83, .37), (1.15, .55), (2.41, .52), (2.7, .41)]]
                          for offset in [1.84, 2.17]], GREY)
            for side in [-1, 1]:
                if paint.THY:
                    badge(m.skin, x, y, z, side)
                for a in [.65, 2.61]:
                    m.skin.patch([[(x+r*sin(t), y+r*cos(t), z+s) for t in [side*a, side*(a+.009)]]
                                  for s, r in [(.84, 1.958), (1.45, 1.976), (2.19, 1.977), (2.9, 1.964)]],
                                 STEEL, reverse=side < 0)
                for s in steps(2.53, 2.75, 5):
                    m.skin.patch([[(x+1.968*sin(a), y+1.968*cos(a), z+b) for a in [side*1.96, side*2.01]]
                                  for b in (s, s+.022)], SEAM, reverse=side < 0)
                for t in [-1.91, -1.35]:
                    a = side*t
                    m.skin.patch([[(x+1.939*sin(b), y+1.939*cos(b), z+s-.042*cos(b)) for b in [a-.039, a, a+.039]]
                                  for s in [.54, .58]], 'c43028')
                for s in [1.63, 1.93, 2.22, 2.58]:
                    a = side*2.76
                    alloy.tube((x+1.968*sin(a), y+1.968*cos(a), z+s),
                               (x+1.968*sin(a), y+1.968*cos(a), z+s+.118), .024, SEAM)
            # Stow the cascade bars between the fixed core and sliding sleeve.
            for a in angles(40):
                alloy.tube((x+1.915*sin(a), y+1.915*cos(a), z+2.92),
                           (x+1.846*sin(a), y+1.846*cos(a), z+3.53), .019, STEEL, 5)
            m.skin.tube((x, y-1.94, z+2.5), (x, .766, z+2.63), .027, SEAM, 8, end=.014)
        # Streamlined pylon, rising into the wing box.
        m.skin.patch([[(x+w*sin(a), (lo+hi)/2+(hi-lo)*cos(a)/2, z+s) for a in angles(10 if m.lod else 20)]
                      for s, w, lo, hi in [(1.24, .08, 4.5, 4.71), (2.1, .4, 4.32, 4.97),
                                           (3.1, .59, 4.18, 5.18), (5.2, .6, 3.53, 4.96),
                                           (7.8, .32, 3.46, 4.57), (9.17, .05, 3.69, 4.08)]], WHITE, True, True)
        m.part('light_landing_'+label, (d*4.5, 4.23, 23.58))
