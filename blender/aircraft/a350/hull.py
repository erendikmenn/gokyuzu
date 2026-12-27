"""Station loft, wraparound flight deck, cut doorways and the İrtifa ribbon."""
from functools import lru_cache
from math import acos, cos, pi, sin, sqrt
from mesh import G, SIDES, WHITE, INK, SEAM, GREY, BLUE, TEAL, GOLD, STEEL, DARK, BLACK, interp, steps, angles

# Station, half breadth, keel, crown. Independent upper and lower curves at the visor and tail.
SECTIONS = [
    (0, .005, 4.65, 4.66), (.06, .305, 4.38, 4.96), (.25, .63, 4.1, 5.26),
    (.65, 1.02, 3.73, 5.61), (1.35, 1.42, 3.33, 5.97), (2.25, 1.79, 3, 6.34),
    (2.55, 1.92, 2.92, 6.52), (3.48, 2.25, 2.75, 7.53), (4.8, 2.59, 2.59, 8.22),
    (6.7, 2.86, 2.48, 8.51), (9.09, G.width/2, 2.42, 8.58), (47, G.width/2, 2.56, 8.65),
    (51, 2.95, 2.74, 8.66), (54.5, 2.77, 3.4, 8.62), (57.5, 2.29, 4.31, 8.5),
    (60.8, 1.62, 5.39, 8.21), (63.5, .9, 6.21, 7.91), (65.26, .39, 6.7, 7.48),
]


@lru_cache(None)
def section(s):
    r, low, high = interp(SECTIONS, s)
    return r, (low+high)/2, (high-low)/2


def shell(s, phi, extra=0):
    r, mid, h = section(s)
    return ((r+extra)*sin(phi), mid+(h+extra)*cos(phi), s)


def side(d, s, y, offset=0):
    r, mid, h = section(s)
    return (d*(r*sqrt(max(0, 1-((y-mid)/h)**2))+offset), y, s)


def visor(m):
    # Develop the six panes and mask on the actual loft. The opaque fairing and
    # reflective panes are hidden from the pilot; the deck carries its own posts.
    nose = m.part('visor')
    glass = m.part('glazing', parent=nose, finish='glass')
    # Rake the lower edge further forward than the roof. Stations paired with polar angle.
    guides = [(0, 2.35, 0, 3.62, 0), (1, 3.16, 1.01, 3.96, .79),
              (2, 4.42, 1.32, 4.58, .97), (3, 5.68, 1.36, 5.66, 1.04),
              (3.35, 6.18, 1.18, 6.18, 1.16)]
    for d, label in SIDES:
        def pt(u, v, lift):
            a, b, c, e = interp(guides, u)
            return shell(a+(c-a)*v, d*(b+(e-b)*v), lift)
        nose.patch([[pt(u, v, .026) for u in steps(0, 3.35, 16 if m.lod else 64)]
                    for v in steps(0, 1, 5 if m.lod else 14)], BLACK, reverse=d < 0)
        for k in range(3):
            grid = []
            for v in steps(0, 1, 4 if m.lod else 12):
                bevel = .054*max(0, abs(v-.5)*10-4)**2
                grid.append([pt(u, .105+.79*v, .041) for u in steps(k+.028+bevel, k+.965-bevel, 6 if m.lod else 18)])
            glass.patch(grid, '24445b', reverse=d < 0)
            if not m.lod:
                for edge in (grid[0], grid[-1], [r[0] for r in grid], [r[-1] for r in grid]):
                    nose.line(edge, .012, SEAM, 5)
        m.part('eye_'+('pilot' if d < 0 else 'copilot'), (d*.57, 6.91, 4.63))
        if not m.lod:
            nose.line([pt(.17, .03, .07), pt(.39, .17, .067), pt(.78, .14, .065)], .021, DARK)
            for h in [4.66, 4.98]:
                m.skin.tube(side(d, 3.75, h), side(d, 3.39, h, .27), .046, STEEL, end=.018)
    lite = m.part('interior_lite', finish='satin')
    if not m.lod:
        for d, _ in SIDES:
            lite.box((d*.57, 6.56, 4.92), (.51, .91, .19), SEAM)


def opening(m, d, key, s, h, w, height, cargo):
    top = h+height
    panel = m.part('door_'+key, side(d, s if cargo else s-w/2, top if cargo else h+1))
    zs = steps(s-w/2, s+w/2, 6)
    ys = steps(top, h, 14)
    def grid(depth):
        return [[side(d, z, y, depth) for y in ys] for z in zs]
    for p, depth, col in [(panel, .004, WHITE), (panel, -.082, GREY), (m.skin, -.85, INK)]:
        pts = grid(depth)
        p.patch(pts, col, reverse=d < 0)
    front = grid(.004)
    for edge in (front[0], front[-1], [r[0] for r in front], [r[-1] for r in front]):
        def inset(depth):
            return [(x-d*depth, y, z) for x, y, z in edge]
        panel.patch([edge, inset(.086)], SEAM)
        panel.line(edge, .016, SEAM)
        m.skin.patch([inset(.008), inset(.86)], DARK if cargo else '8394a5')
    panel.line([side(d, s+z, h+.97, .04) for z in [-.14, .14]], .035, SEAM)
    if cargo:
        for z in steps(s-w*.42, s+w*.42, 5):
            panel.line([side(d, z, h+y, .02) for y in [.06, .18]], .019, STEEL)
    else:
        pane(panel, d, s, h+1.49, .103, .15, 16)
        panel.line([side(d, s+z, h+.41, .02) for z in [-.34, .34]], .014, 'd74837')
    m.part('service_'+key, side(d, s, h))


def pane(part, d, s, y, w, height, n):
    def curve(k, lift):
        def round_rect(t):
            return t/(abs(t)+.001)**.33
        return [side(d, s+w*k*round_rect(cos(a)), y+height*k*round_rect(sin(a)), lift) for a in angles(n)]
    if n > 8:
        part.patch([curve(1.13, .011), curve(.98, .021)], STEEL, True)
    part.patch([curve(1, .022), curve(.04, .036)], INK, True, True, reverse=d < 0)


def livery(m, d):
    # Rising wave running into the fin. Narrow turquoise and gold pinstripes.
    bands = [(4.3, 4.45, 4.45), (9, 4.27, 4.09), (27, 3.94, 3.2), (44, 4.03, 3.09),
             (50, 4.45, 3.6), (56, 5.65, 4.32), (61, 7.92, 5.96), (64.9, 7.45, 7.45)]
    for a, b, col in [(0, .09, GOLD), (.15, .36, TEAL), (.38, 1, BLUE)]:
        rows = []
        for s in steps(4.3, 64.9, 55 if m.lod else 160):
            hi, lo = interp(bands, s)
            rows.append([side(d, s, hi+(lo-hi)*t, .018) for t in steps(a, b, 3)])
        m.skin.patch(rows, col, reverse=d < 0)
    if m.lod:
        return
    # Custom single-line lettering. Read from left to right on either side.
    letters = [
        [[(.32, 0), (.32, 1)], [(.32, 1.16), (.32, 1.22)]],
        [[(0, 0), (0, 1), (.54, 1), (.68, .85), (.68, .63), (.54, .5), (0, .5)], [(.32, .5), (.7, 0)]],
        [[(0, 1), (.78, 1)], [(.39, 1), (.39, 0)]],
        [[(.32, 0), (.32, 1)], [(.32, 1.16), (.32, 1.22)]],
        [[(0, 0), (0, 1), (.69, 1)], [(0, .51), (.53, .51)]],
        [[(0, 0), (.38, 1), (.45, 1), (.83, 0)], [(.14, .31), (.67, .31)]],
    ]
    for i, strokes in enumerate(letters):
        for stroke in strokes:
            pts = []
            for a, b in zip(stroke, stroke[1:]):
                pts += [side(d, 13.1-d*(i-2.85+a[0]+(b[0]-a[0])*u), 6.64+.88*(a[1]+(b[1]-a[1])*u), .011)
                        for u in steps(0, 1, 5)[:-1]]
            pts.append(side(d, 13.1-d*(i-2.85+b[0]), 6.64+.88*b[1], .011))
            m.skin.line(pts, .058, BLUE, 7)


def build(m):
    doors = [(d, str(i+1)+name, s, h, 1.14, 2.06, False)
             for d, name in SIDES for i, (s, h) in enumerate(G.passenger)]
    doors += [(d, name, s, h, w, height, True) for name, d, s, h, w, height in G.cargo]
    stations = {s for s, *_ in SECTIONS}
    for (s, *_), (t, *_) in zip(SECTIONS, SECTIONS[1:]):
        if t-s < 10:
            stations.update(steps(s, t, 2 if m.lod else 6))
    for d, name, s, h, w, height, cargo in doors:
        if not m.lod:
            stations.update(steps(s-w/2, s+w/2, 6))
            opening(m, d, name, s, h, w, height, cargo)
    # Split along the sill and jambs. Each horizontal band terminates at the exact
    # door surface, so open doors reveal a recessed liner instead of painted skin.
    stations = sorted(stations)
    crown = m.part('nose_crown')
    for d, _ in SIDES:
        for a, b in zip(stations, stations[1:]):
            cuts = sorted((h, h+height) for sign, _, s, h, w, height, _ in doors
                          if not m.lod and sign == d and abs((a+b)/2-s) < w/2)
            edges = [None]+[y for pair in cuts for y in pair]+[None]
            for lo, hi in zip(edges[::2], edges[1::2]):
                if lo and hi and lo >= hi:
                    continue
                def limits(s):
                    _, y, r = section(s)
                    return (acos((hi-y)/r) if hi else 0, acos((lo-y)/r) if lo else pi)
                n = max(2, round((limits(a)[1]-limits(a)[0])*(5 if m.lod else 17)))
                target = crown if a < 6.7 else m.skin
                target.patch([[shell(s, d*t) for t in steps(*limits(s), n)] for s in (a, b)], WHITE, reverse=d < 0)
        for i in range(77):
            s = 7.62+i*.611
            if all(abs(s-z) > .83 for z, _ in G.passenger):
                pane(m.skin, d, s, 6.17+.004*(s-7), .163, .229, 8 if m.lod else 20)
        livery(m, d)
        for z in [26.5, 38.4, 49.4]:
            m.skin.tube(shell(z, d*.04), (d*.11, 8.98, z+.13), .078, GREY, end=.027)
    visor(m)
    # Belly canoe and APU exhaust.
    m.skin.patch([[(r*sin(a), y+v*cos(a), z) for a in angles(20 if m.lod else 56)]
                  for z, r, y, v in [(18, .7, 3, .24), (22, 2.8, 3.27, .9), (27, 3.93, 3.56, 1.46),
                                    (32, 4.37, 3.56, 3.56-G.belly), (39, 3.72, 3.48, 1.41),
                                    (43, 2.57, 3.4, 1.03), (46, .78, 3, .18)]], GREY, True)
    m.skin.tube((0, 7.09, 65.22), (0, 7.09, 65.51), .39, STEEL, 24, .32)
    m.skin.tube((0, 7.09, 65.51), (0, 7.09, 65.52), .286, BLACK, 24)
    if not m.lod:
        m.skin.line([shell(1.78, t, .007) for t in steps(0, 2*pi, 80)], .009, GREY)
        for key, xyz in [('power', (.7, 2.65, 8.7)), ('water', (-1.6, 3.2, 49)),
                         ('waste', (1.7, 3.6, 53)), ('tow', (0, .57, G.nose-.42)),
                         ('fuel_L', (-13.8, 4.35, 32)), ('fuel_R', (13.8, 4.35, 32))]:
            m.part('service_'+key, xyz)
        m.part('light_beacon_top', (0, 8.68, 23))
        m.part('light_beacon_bottom', (0, 1.91, 34))
        m.part('light_tail', (0, 7.55, 65))
