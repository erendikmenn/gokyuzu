"""Station loft, wraparound flight deck, cut doorways and the İrtifa ribbon."""
from functools import lru_cache
from math import acos, cos, pi, sin, sqrt
from mesh import G, SIDES, WHITE, INK, SEAM, GREY, BLUE, TEAL, GOLD, STEEL, DARK, BLACK, interp, steps, angles

# Station, half breadth, keel, crown. Independent upper and lower curves at the visor and tail.
SECTIONS = [
    (0, .005, 4.65, 4.66), (.06, .317, 4.37, 4.97), (.25, .641, 4.08, 5.27),
    (.65, 1.02, 3.73, 5.61), (1.35, 1.42, 3.33, 5.97), (2.25, 1.79, 3, 6.34),
    (2.55, 1.92, 2.92, 6.52), (3.48, 2.25, 2.75, 7.53), (4.8, 2.59, 2.59, 8.22),
    (6.7, 2.86, 2.48, 8.51), (9.09, G.width/2, 2.42, 8.58), (47, G.width/2, 2.56, 8.65),
    (51, 2.95, 2.74, 8.66), (54.5, 2.77, 3.4, 8.62), (57.5, 2.29, 4.31, 8.5),
    (60.8, 1.62, 5.39, 8.21), (63.5, .9, 6.21, 7.91), (65.26, .39, 6.7, 7.48),
]


BELLY = [(18, .7, 3, .24), (22, 2.8, 3.27, .9), (27, 3.93, 3.56, 1.46),
         (32, 4.37, 3.56, 3.56-G.belly), (39, 3.72, 3.48, 1.41),
         (43, 2.57, 3.4, 1.03), (46, .78, 3, .18)]


@lru_cache(None)
def section(s):
    r, low, high = interp(SECTIONS, s)
    if s < .65:
        blend = max(0, 1-s/.65)**2
        r += blend*(1.29*sqrt(s+.000015)-r)
        high += blend*(4.655+1.24*sqrt(s+.000015)-high)
        low += blend*(4.655-1.18*sqrt(s+.000015)-low)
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
    nose = m.skin
    glass = m.part('glazing', parent=nose, finish='glass')
    # Rake the lower edge further forward than the roof. Stations paired with polar angle.
    guides = [(0, 2.34, 0, 3.39, 0), (1, 2.97, .82, 3.84, .696),
              (2, 4.17, 1.19, 4.42, .91), (3, 5.29, 1.29, 5.28, 1.005),
              (3.35, 5.75, 1.15, 5.75, 1.14)]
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
        # Sill rollers and a ribbed inner liner are visible when the hold opens.
        for z in steps(s-w*.42, s+w*.42, 6):
            m.skin.tube(side(d, z, h+.044, -.52), side(d, z, h+.044, -.086), .036, STEEL)
            panel.line([side(d, z, b, -.103) for b in steps(h+.12, top-.12, 9)], .028, STEEL)
        for z in steps(s-w*.42, s+w*.42, 5):
            panel.line([side(d, z, h+y, .02) for y in [.06, .18]], .019, STEEL)
    else:
        # Plug handle, latch marks, arrow and slide-pack cover.
        for z in [s-.45, s+.45]:
            for y in [h+.27, h+.8, h+1.73]:
                panel.line([side(d, z, b, .018) for b in [y, y+.091]], .012, STEEL)
        panel.line([side(d, s+z, h+y, .028) for z, y in [(-.21, .86), (-.25, 1.04), (-.19, 1.17),
                    (-.187, 1.109), (-.19, 1.17), (-.239, 1.145)]], .011, 'c64837', 5)
        panel.patch([[side(d, a, y, -.16) for y in steps(h+.09, h+.81, 5)]
                     for a in [s-.45, s+.45]], GREY)
        pane(panel, d, s, h+1.49, .103, .15, 16)
        panel.line([side(d, s+z, h+.41, .02) for z in [-.34, .34]], .014, 'd74837')
    m.part('service_'+key, side(d, s, h))
    return panel


def pane(part, d, s, y, w, height, n):
    def curve(k, lift):
        def round_rect(t):
            return t/(abs(t)+.001)**.33
        return [side(d, s+w*k*round_rect(cos(a)), y+height*k*round_rect(sin(a)), lift) for a in angles(n)]
    # One fan, no flat cap spanning the curved skin. The seal and bevel share
    # their boundaries with the pane, including on moving passenger doors.
    rim = curve(1, .014)
    if n > 8:
        bezel = curve(1.09, .019)
        part.patch([curve(1.17, .008), bezel], STEEL, True, reverse=d < 0)
        part.patch([bezel, rim], DARK, True, reverse=d < 0)
    center = len(part.verts)
    part.verts.extend([side(d, s, y, .018), *rim])
    part.colors.extend([INK]*(n+1))
    for i in range(n):
        face = (center, center+1+i, center+1+(i+1) % n)
        part.faces.append(face if d < 0 else face[::-1])
        part.smooth.append(True)


def cabin_stations():
    # Repeat at frame pitch within each cabin, leaving the vestibules clear.
    for first, count in [(8.27, 16), (20.65, 34), (44.18, 16)]:
        for i in range(count):
            yield first+i*.635


def livery(m, d, panels):
    # Rising wave running into the fin. Narrow turquoise and gold pinstripes.
    bands = [(4.3, 4.45, 4.45), (9, 4.27, 4.09), (27, 3.94, 3.2), (44, 4.03, 3.09),
             (50, 4.24, 3.6), (52.9, 4.35, 3.81), (56, 5.18, 4.32), (61, 7.92, 5.96), (64.9, 7.45, 7.45)]
    for a, b, col in [(0, .09, GOLD), (.15, .36, TEAL), (.38, 1, BLUE)]:
        zs = set(steps(4.3, 64.9, 55 if m.lod else 180))
        for low, high, _ in panels:
            zs.update([low, high])
        for left, right in zip(sorted(zs), sorted(zs)[1:]):
            part = next((p for low, high, p in panels if low <= left and right <= high), m.skin)
            rows = []
            for s in (left, right):
                hi, lo = interp(bands, s)
                rows.append([side(d, s, hi+(lo-hi)*t, .026) for t in steps(a, b, 3)])
            part.patch(rows, col, reverse=d < 0)
    if m.lod:
        for z, y in G.passenger:
            for u in [-.57, .57]:
                m.skin.line([side(d, z+u, y+t, .032) for t in steps(0, 2.06, 6)], .019, SEAM, 4)
            for t in [0, 2.06]:
                m.skin.line([side(d, z+u, y+t, .032) for u in [-.57, .57]], .019, SEAM, 4)
    # Custom single-line lettering. Read from left to right on either side.
    letters = [
        [[(.32, 0), (.32, 1)], [(.32, 1.16), (.32, 1.22)]],
        [[(0, 0), (0, 1), (.54, 1), (.68, .85), (.68, .63), (.54, .5), (0, .5)], [(.32, .5), (.7, 0)]],
        [[(0, 1), (.78, 1)], [(.39, 1), (.39, 0)]],
        [[(.32, 0), (.32, 1)], [(.32, 1.16), (.32, 1.22)]],
        [[(0, 0), (0, 1), (.69, 1)], [(0, .51), (.53, .51)]],
        [[(0, 0), (.38, 1), (.45, 1), (.83, 0)], [(.14, .31), (.67, .31)]],
    ]
    def mark(glyphs, center, sill, size):
        for i, strokes in enumerate(glyphs):
            for stroke in strokes:
                for (x0, y0), (x1, y1) in zip(stroke, stroke[1:]):
                    # Conformal strokes instead of floating letters or a texture atlas.
                    length = max(.001, sqrt((x1-x0)**2+(y1-y0)**2))
                    dx, dy = .062*(x1-x0)/length, .062*(y1-y0)/length
                    rows = []
                    for t in steps(0, 1, 3 if m.lod else 6):
                        x = i-len(glyphs)/2+.12+x0-dx+(x1-x0+2*dx)*t
                        y = y0-dy+(y1-y0+2*dy)*t
                        rows.append([side(d, center-d*size*(x+u*dy), sill+size*(y-u*dx), .025) for u in [-1, 1]])
                    m.skin.patch(rows, BLUE)
    mark(letters, 13.1, 6.64, .86)
    if not m.lod:
        # Fictional TC-IRF registration.
        c = [[(.7, .9), (.57, 1), (.15, 1), (0, .84), (0, .16), (.15, 0), (.57, 0), (.7, .1)]]
        mark([letters[2], c, [[(0, .5), (.66, .5)]], [letters[0][0]], letters[1], letters[4]], 51, 6.91, .335)


def build(m):
    doors = [(d, str(i+1)+name, s, h, 1.14, 2.06, False)
             for d, name in SIDES for i, (s, h) in enumerate(G.passenger)]
    doors += [(d, name, s, h, w, height, True) for name, d, s, h, w, height in G.cargo]
    stations = {s for s, *_ in SECTIONS}
    for (s, *_), (t, *_) in zip(SECTIONS, SECTIONS[1:]):
        if t-s < 10:
            stations.update(steps(s, t, 2 if m.lod else 6))
    panels = {-1: [], 1: []}
    if not m.lod:
        for d, name, s, h, w, height, cargo in doors:
            stations.update(steps(s-w/2, s+w/2, 6))
            panel = opening(m, d, name, s, h, w, height, cargo)
            if cargo:
                panels[d].append((s-w/2, s+w/2, panel))
    # Equal polar sample counts keep the skin watertight. Redistribute each
    # jamb's vertices to hit the exact head and sill without T junctions.
    stations = sorted(stations)
    n = 18 if m.lod else 64
    for d, _ in SIDES:
        cuts = []
        if not m.lod:
            for sign, _, s, h, w, height, _ in doors:
                if sign != d:
                    continue
                _, y, r = section(s)
                top, bottom = [round(n*acos((v-y)/r)/pi) for v in (h+height, h)]
                cuts.append((s-w/2, s+w/2, top, bottom, h, h+height))

        def ring(z):
            _, y, r = section(z)
            knots = [(0, 0), (n, pi)]
            for left, right, top, bottom, lo, hi in cuts:
                if left-1e-6 <= z <= right+1e-6:
                    knots.extend([(top, acos((hi-y)/r)), (bottom, acos((lo-y)/r))])
            knots.sort()
            phis = [a for (i, u), (j, v) in zip(knots, knots[1:]) for a in steps(u, v, j-i)[:-1]]
            return [shell(z, d*t) for t in phis+[pi]]

        def opening_at(i, j):
            z = (stations[i]+stations[i+1])/2
            return any(a < z < b and top <= j < bottom for a, b, top, bottom, _, _ in cuts)

        m.skin.patch([ring(z) for z in stations], WHITE, reverse=d < 0, omit=opening_at)
        for s in cabin_stations():
            pane(m.skin, d, s, 6.18+.004*(s-7), .153, .214, 8 if m.lod else 16)
        livery(m, d, panels[d])
        for z in [26.5, 38.4, 49.4]:
            m.skin.tube(shell(z, d*.04), (d*.11, 8.98, z+.13), .078, GREY, end=.027)
    visor(m)
    # Belly canoe and APU exhaust.
    m.skin.patch([[(r*sin(a), y+v*cos(a), z) for a in angles(20 if m.lod else 56)]
                  for z, r, y, v in BELLY], GREY, True)
    m.skin.tube((0, 7.09, 65.22), (0, 7.09, 65.51), .39, STEEL, 24, .32)
    m.skin.tube((0, 7.09, 65.51), (0, 7.09, 65.52), .286, BLACK, 24)
    if not m.lod:
        m.skin.line([shell(1.78, t, .007) for t in steps(0, 2*pi, 80)], .009, GREY)
        for key, d, z, h in [('power', 1, 8.7, 2.77), ('water', -1, 49, 3.2), ('waste', 1, 53, 3.6)]:
            m.part('service_'+key, side(d, z, h, .026))
            for t in [-1, 1]:
                m.skin.line([side(d, z+t*.178, h+v, .012) for v in steps(-.109, .109, 8)], .01, SEAM)
                m.skin.line([side(d, z+v, h+t*.109, .012) for v in [-.178, .178]], .01, SEAM)
            m.skin.line([side(d, z+v, h, .018) for v in [-.064, .064]], .022, GOLD)
        m.part('light_beacon_top', (0, 8.68, 23))
        m.part('light_beacon_bottom', (0, 1.91, 34))
        m.part('light_tail', (0, 7.55, 65))
