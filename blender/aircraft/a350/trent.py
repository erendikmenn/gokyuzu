"""Twin annular cowls, twisted fan blades, translating reverser sleeves and hot sections."""
from math import cos, sin, tau
from mesh import G, SIDES, WHITE, INK, STEEL, TEAL, DARK, BLACK, GREY, SEAM, angles, steps


def build(m):
    alloy = m.part('engine_alloy', finish='alloy')
    for i, (d, label) in enumerate(SIDES, 1):
        x, y, z = d*G.engineX, G.engineClearance+1.97, G.engineFront
        m.part(f'engine_{i}', (x, y, z+2.5))
        m.part(f'nozzle_{i}', (x, y, z+6.1))
        fan = m.part(f'fan_{i}', (x, y, z+1.24), finish='alloy')
        rev = m.part(f'reverser_{i}', (x, y, z+3.3))
        n = 24 if m.lod else 72

        def ring(part, profile, col):
            part.patch([[(x+r*sin(t), y+r*cos(t), z+s) for t in angles(n)] for s, r in profile], col, True)

        ring(alloy, [(.44, 1.625), (.18, 1.64), (.051, 1.67), (0, 1.73), (.012, 1.78),
                     (.08, 1.831), (.17, 1.87), (.37, 1.91)], 'c6cdd7')
        ring(m.skin, [(.37, 1.91), (.78, 1.949), (1.45, 1.969), (2.19, 1.97), (2.9, 1.957)], WHITE)
        ring(alloy, [(2.88, 1.948), (3.8, 1.86), (4.57, 1.69), (4.57, 1.65), (1.9, 1.57),
                     (1.24, 1.61), (.44, 1.625)], DARK)
        ring(rev, [(2.916, 1.958), (3.4, 1.92), (4.2, 1.805), (4.48, 1.725), (4.48, 1.685)], WHITE)
        ring(rev, [(3.76, 1.874), (3.84, 1.864)], TEAL)
        ring(alloy, [(1.64, .035), (1.64, 1.635)], BLACK)
        ring(alloy, [(1.65, 1.21), (3.68, 1.18), (4.46, 1.075), (5.35, .907)], SEAM)
        ring(alloy, [(5.35, .907), (5.81, .816), (5.84, .762), (5.12, .724)], '847f78')
        ring(alloy, [(5.15, .78), (5.15, .43), (5.76, .414), (6.35, .237), (6.68, .02)], DARK)
        ring(fan, [(.56, .003), (.6, .14), (.73, .267), (1.04, .394), (1.51, .46)], INK)
        if not m.lod:
            for s, r in [(1.43, 1.971), (2.37, 1.97)]:
                ring(m.skin, [(s, r), (s+.015, r)], STEEL)
            # Inboard strake, inlet warning bars and split-cowl latches.
            m.skin.patch([[(x-d*offset, y+v, z+s) for s, v in [(.83, .37), (1.15, .55), (2.41, .52), (2.7, .41)]]
                          for offset in [1.84, 2.17]], GREY)
            for side in [-1, 1]:
                for t in [-1.91, -1.35]:
                    a = side*t
                    m.skin.patch([[(x+1.951*sin(b), y+1.951*cos(b), z+s) for b in [a-.039, a, a+.039]]
                                  for s in [.54, .58]], 'c43028')
                for s in [1.63, 1.93, 2.22, 2.58]:
                    a = side*2.76
                    alloy.tube((x+1.968*sin(a), y+1.968*cos(a), z+s),
                               (x+1.968*sin(a), y+1.968*cos(a), z+s+.118), .024, SEAM)
            for a in angles(40):
                alloy.tube((x+1.95*sin(a), y+1.95*cos(a), z+2.92),
                           (x+1.883*sin(a), y+1.883*cos(a), z+3.63), .023, STEEL, 5)
            for a in angles(24):
                # The twist changes sign from root to swept tip, with a bright leading edge.
                def blade(r, u):
                    b = a+.42*r-.226*r*r+(.37-.121*r)*u
                    return (x+r*sin(b), y+r*cos(b), z+1.045+.136*r+.34*u-.078*r*r)
                rows = [[blade(r, u) for u in steps(0, 1, 5)] for r in steps(.397, 1.598, 9)]
                fan.patch(rows, '657788')
                fan.line([r[0] for r in rows], .009, GREY, 5)
            fan.patch([[(x+r*sin(a), y+r*cos(a), z+.554+1.45*r*r)
                        for r in (.03+.038*a, .06+.038*a)] for a in steps(0, tau*1.32, 48)], WHITE)
            m.skin.tube((x, y-1.95, z+2.5), (x, .60, z+2.76), .051, SEAM, end=.023)
        # Streamlined pylon, rising into the wing box.
        m.skin.patch([[(x+w*sin(a), (lo+hi)/2+(hi-lo)*cos(a)/2, z+s) for a in angles(10 if m.lod else 20)]
                      for s, w, lo, hi in [(1.24, .08, 4.5, 4.71), (2.1, .4, 4.32, 4.97),
                                           (3.1, .59, 4.18, 5.18), (5.2, .6, 3.53, 4.96),
                                           (7.8, .32, 3.46, 4.57), (9.17, .05, 3.69, 4.08)]], WHITE, True, True)
        m.part('light_landing_'+label, (d*4.5, 4.23, 23.58))
