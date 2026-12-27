"""Station loft, wraparound flight deck, cut doorways and the İrtifa ribbon."""
from functools import lru_cache
import paint
from math import acos, asin, cos, pi, sin, sqrt
from mesh import G, SIDES, WHITE, INK, SEAM, GREY, BLUE, TEAL, GOLD, STEEL, DARK, BLACK, interp, steps, angles

# Station, half breadth, keel, crown. Independent upper and lower curves at the visor and tail.
SECTIONS = [
    (0, .004, 4.416, 4.424), (.18, .608, 3.949, 4.924), (.74, 1.185, 3.455, 5.48),
    (1.55, 1.657, 3.058, 5.91), (2.26, 1.962, 2.852, 6.256),
    (2.62, 2.073, 2.784, 6.473), (3.56, 2.344, 2.644, 7.443),
    (4.62, 2.595, 2.538, 8.078), (6.55, 2.866, 2.449, 8.478),
    (9.09, G.width/2, 2.42, 8.58), (47, G.width/2, 2.56, 8.65),
    (51, 2.95, 2.74, 8.66), (54.5, 2.77, 3.4, 8.62), (57.5, 2.29, 4.31, 8.5),
    (60.8, 1.62, 5.39, 8.21), (63.5, .9, 6.21, 7.91), (65.26, .39, 6.7, 7.48),
]


BELLY = [(18, .7, 3, .24), (22, 2.8, 3.27, .9), (27, 3.93, 3.56, 1.46),
         (32, 4.37, 3.56, 3.56-G.belly), (39, 3.72, 3.48, 1.41),
         (43, 2.57, 3.4, 1.03), (46, .78, 3, .18)]


# A round tip has infinite station slope. Interpolate in sqrt(station)
# through the visor, with a reflected first sample for a vertical tangent.
NOSE = [(-sqrt(.18), -.626, 4.953, 3.834)] + [(sqrt(s), r, lo, hi) for s, r, lo, hi in SECTIONS[:10]]


@lru_cache(None)
def section(s):
    r, low, high = interp(NOSE, sqrt(s)) if s < 9.09 else interp(SECTIONS, s)
    return r, (low+high)/2, (high-low)/2


def shell(s, phi, extra=0):
    r, mid, h = section(s)
    return ((r+extra)*sin(phi), mid+(h+extra)*cos(phi), s)


def side(d, s, y, offset=0):
    r, mid, h = section(s)
    return (d*(r*sqrt(max(0, 1-((y-mid)/h)**2))+offset), y, s)


# Developed visor. The lower edge dips by the first post and sweeps up
# around the aft side pane. Both mask halves meet on the centreline.
# u, lower/upper height, lower/upper station (front solved below).
MASK = [(0, 6.26, 7.49, 2.27, 3.62), (.55, 6.18, 7.45, 2.45, 3.74),
        (1, 6.07, 7.32, 2.92, 3.94), (1.5, 6.046, 7.276, 3.49, 4.27),
        (2, 6.10, 7.26, 4.02, 4.57), (2.55, 6.22, 7.275, 4.64, 5.00),
        (3, 6.39, 7.29, 5.06, 5.36), (3.26, 6.57, 7.235, 5.30, 5.54),
        (3.4, 6.82, 7.08, 5.55, 5.64), (3.43, 6.96, 6.97, 5.638, 5.64)]


def windshield(d, u, v, lift):
    lo, hi, a, b = interp(MASK, u)
    y = lo+(hi-lo)*v
    if u < 1:
        # Intersect the front of the loft at a specified width and height.
        # Interpolating the lateral angle itself pinches the centre post.
        a1 = MASK[2][3]+v*(MASK[2][4]-MASK[2][3])
        goal = u*side(1, a1, y)[0]
        left, right = 2., a1
        for _ in range(14):
            z = (left+right)/2
            r, mid, h = section(z)
            if (goal/r)**2+((y-mid)/h)**2 > 1:
                left = z
            else:
                right = z
        return shell(z, d*asin(goal/r), lift)
    z = a+(b-a)*v
    r, mid, h = section(z)
    return shell(z, d*acos((y-mid)/h), lift)


def visor(m):
    nose = m.skin
    glass = m.part('glazing', parent=nose, finish='glass')
    for d, _ in SIDES:
        def pt(u, v, lift):
            return windshield(d, u, v, lift)

        us = steps(0, 3, 18 if m.lod else 48)+[3.12, 3.26, 3.34, 3.4, 3.43]
        nose.patch([[pt(u, v, .018) for u in us] for v in steps(0, 1, 5 if m.lod else 13)],
                   '090c11', reverse=d < 0)
        # Leave a generous black surround and three distinct structural pillars.
        for k, (start, end) in enumerate([(.048, .946), (1.067, 1.981), (2.108, 3.117)]):
            grid = []
            low, top = [(.14, .866), (.144, .87), (.149, .882)][k]
            for v in steps(0, 1, 5 if m.lod else 12):
                # The outer side light has a curved aft edge, tangent to
                # the black mask. Inboard panes have short radiused corners.
                bevel = (.075 if k == 0 else .119)*max(0, abs(v-.5)*6-2)**2
                corner = (.25*(1-sqrt(max(0, 1-(2*v-1)**2)))) if k == 2 else 0
                row = []
                for t in steps(0, 1, 7 if m.lod else 14):
                    u = start+bevel+(end-start-2*bevel-corner)*t
                    row.append(pt(u, low+(top-low)*v, .035))
                grid.append(row)
            glass.patch(grid, '273b42', reverse=d < 0)
            # Dark foot of the glazing above the glare shield.
            for i, tint in enumerate(['17232a', '1e303a', '293d45']):
                start = len(glass.colors)-len(grid)*len(row)+i*len(row)
                glass.colors[start:start+len(row)] = [tint]*len(row)
            if not m.lod:
                for edge in (grid[0], grid[-1], [r[0] for r in grid], [r[-1] for r in grid]):
                    nose.line(edge, .0125, '929c9b' if k else '52606b', 5)
        m.part('eye_'+('pilot' if d < 0 else 'copilot'), (d*.57, 6.91, 4.63))
        if not m.lod:
            nose.line([pt(.16, .055, .032), pt(.31, .164, .065), pt(.62, .19, .066)], .019, BLACK)
            nose.line([pt(u, .184+.019*u, .072) for u in steps(.23, .87, 8)], .017, DARK)
            for z, h in [(3.21, 4.58), (3.66, 4.92)]:
                nose.tube(side(d, z, h, -.03), side(d, z-.13, h, .19), .046, STEEL, end=.027)
                nose.tube(side(d, z-.13, h, .19), side(d, z-.37, h, .24), .027, SEAM, end=.013)
    lite = m.part('interior_lite', finish='satin')
    if not m.lod:
        for d, _ in SIDES:
            lite.box((d*.57, 6.56, 4.92), (.51, .91, .19), SEAM)


CORNER = .165


def door_frames(s, w, cargo):
    if cargo:
        return steps(s-w/2, s+w/2, 6)
    # Corresponding chord stations for the skin cut, reveal and moving door.
    left = [s-w/2+CORNER*(1-cos(a)) for a in steps(0, pi/2, 4)]
    return left+[s]+[2*s-z for z in reversed(left)]


def inset_at(z, left, right, cargo):
    if cargo:
        return 0
    dx = max(0, CORNER-min(z-left, right-z))
    return CORNER-sqrt(max(0, CORNER**2-dx**2))


def hold_hinges(frame, panel, d, s, top, w):
    # A straight pin line stands just proud of the curved head rail. The
    # fixed cheeks straddle the rotating knuckle, even on the tapered hold.
    x = panel.pivot.x
    for z in steps(s-w*.32, s+w*.32, 2 if w > 1 else 1):
        frame.tube((x, top, z-.127), (x, top, z+.127), .026, DARK, 8)
        for a in (z-.092, z+.092):
            inner = side(d, a, top+.045, -.042)[0]
            frame.box(((x+inner)/2, top+.04, a), (abs(x-inner)+.052, .14, .05), STEEL)
            # Return the fixed cheek under the lintel, visible from the ramp.
            frame.box((x-d*.12, top-.028, a), (.28, .098, .054), SEAM)
        panel.tube((x, top, z-.064), (x, top, z+.064), .048, SEAM, 8)
        panel.tube((x, top, z), side(d, z, top-.12, -.035), .044, STEEL, 6, .056)
        # The inboard leaf sweeps down from the pin as the outer skin rises.
        panel.tube((x, top, z), (x-d*.205, top-.054, z), .041, GREY, 6)
        panel.tube((x-d*.205, top-.054, z), side(d, z, top-.23, -.061), .041, GREY, 6)


def plug_hinges(frame, panel, d):
    # The door origin marks the fixed kingpin at rest. Stack two swing arms
    # between these brackets (doors.js). The second pin slides during lift.
    x, y, z = panel.pivot
    guide = z+.77
    frame.tube((x, y-.28, z), (x, y+.28, z), .043, STEEL, 8)
    panel.tube((x, y-.32, guide), (x, y+.30, guide), .043, STEEL, 8)
    for dy in (-.23, .23):
        frame.box((x, y+dy, z-.056), (.132, .075, .218), SEAM)
    for dy in (-.27, .25):
        end = side(d, guide, y+dy, -.052)[0]
        panel.box(((x+end)/2, y+dy, guide), (abs(x-end)+.044, .066, .136), SEAM)


def door_edges(rows):
    return rows[0], rows[-1], [row[0] for row in rows], [row[-1] for row in rows]


def roller_stations(s, w):
    return steps(s-w*.42, s+w*.42, 6)


def recess(frame, front, d, s, h, w, height, cargo):
    # A flat inboard bulkhead behind the curved reveal. Measure from the
    # narrowest point so the arm sweep also clears the tapered aft entries.
    back = min(abs(x) for row in front for x, _, _ in row) - .78

    # Shade the ceiling return and kick plate without another material.
    liner = 'bbc6cb' if cargo else 'e1ded4'
    frame.patch([[(d*back, row[j][1], row[j][2]) for j in (0, 3, -4, -1)]
                 for row in front], liner, reverse=d < 0)
    frame.colors[-4*len(front):] = ['748290', liner, liner, '687785']*len(front)
    for i, edge in enumerate(door_edges(front)):
        lip = [(x-d*.008, y, z) for x, y, z in edge]
        inner = [(d*back, y, z) for _, y, z in edge]
        color = ('aebdca', 'aebdca', GREY, '485565')[i]
        frame.patch([lip, inner], color, reverse=(i in (0, 3)) != (d > 0))
        frame.colors[-len(edge):] = [SEAM if i != 3 else DARK]*len(edge)

    # Recessed liner panels, raised battens and horizontal rub rails.
    def trim(z, y, depth, width, height, color):
        frame.box((d*(back+depth/2), h+y, s+z), (depth, height, width), color)

    span = w-.08 if cargo else w-2*CORNER
    trim(0, .104, .04, span, .19, SEAM)
    trim(0, height-.105, .05, span, .11, STEEL)
    for z in steps(-span*.46, span*.46, 5 if cargo and w > 1 else 2):
        trim(z, height/2, .026, .045 if cargo else .019, height-.21, STEEL if cargo else 'a3adb5')
    for y in ([height*.34, height*.74] if cargo else [.94]):
        trim(0, y, .054, span, .088, SEAM)
        trim(0, y+.013, .075, span-.026, .035, GREY)

    # Stop plates on the jambs, above and below the plug's pair of arms.
    for sign in (-1, 1):
        z = s + sign*w/2
        for y in (h+height*.26, h+height*.76):
            x = side(d, z, y, -.39)[0]
            frame.box((x, y, z), (.17, .135, .036), STEEL)
            frame.box((x, y, z-sign*.022), (.086, .057, .022), SEAM)

    if cargo:
        # Scuff plates between the seven roller lanes, including the narrow bulk hold.
        trim(0, .147, .048, span, .029, GOLD)
        rollers = roller_stations(s, w)
        for a, b in zip(rollers, rollers[1:]):
            frame.box(side(d, (a+b)/2, h+.01, -.41), (.46, .024, b-a-.093), STEEL)
        return

    # Metal sill and anti-slip strips inboard of the stowed slide pack.
    sill = [side(d, z, h) for z in steps(s-span/2, s+span/2, 4)]
    for start, end, lift, color in [(.21, .37, .008, GREY), (.25, .274, .016, SEAM),
                                    (.306, .33, .016, SEAM), (.39, .43, .008, GOLD),
                                    (.46, .72, .008, '637383')]:
        frame.patch([[(x-d*k, h+lift, z) for k in (start, end)] for x, _, z in sill],
                    color, reverse=d > 0)


def opening(m, d, key, s, h, w, height, cargo):
    top = h+height
    zs = door_frames(s, w, cargo)
    if cargo:
        radius = max(side(1, z, top)[0] for z in zs)
        pivot = (d*(radius+.032), top, s)
    else:
        x, y, z = side(d, s-w/2, h+1, -.275)
        pivot = (x, y, z+.125)
    panel = m.part('door_'+key, pivot)
    def grid(depth):
        rows = []
        for z in zs:
            dy = inset_at(z, zs[0], zs[-1], cargo)
            rows.append([side(d, z, y, depth) for y in steps(top-dy, h+dy, 14)])
        return rows
    front = grid(.004)
    panel.patch(front, WHITE, reverse=d < 0)
    panel.patch(grid(-.082), GREY, reverse=d > 0)
    recess(m.skin, front, d, s, h, w, height, cargo)
    for i, edge in enumerate(door_edges(front)):
        def inset(depth):
            return [(x-d*depth, y, z) for x, y, z in edge]
        reverse = (i in (0, 3)) == (d > 0)
        panel.patch([edge, inset(.086)], SEAM, reverse=reverse)
        if i < 2:
            # One continuous seal per vertical edge, no internal end caps.
            panel.patch([[(x+a, y, z+b) for a, b in [(-.01, -.01), (-.01, .01), (.01, .01), (.01, -.01)]]
                         for x, y, z in edge], SEAM, True, True)
        else:
            panel.line(edge, .014, SEAM, 4)
    panel.line([side(d, s+z, h+.97, .04) for z in [-.14, .14]], .035, SEAM)
    if cargo:
        hold_hinges(m.skin, panel, d, s, top, w)
        if paint.THY:
            # Silver recessed latch surrounds on the hold doors.
            panel.patch([[side(d, s+u, h+v, .022) for v in (1.045, .895)]
                         for u in (-.21, .21)], 'b5bec9', reverse=d < 0)
        # Sill rollers and a ribbed inner liner are visible when the hold opens.
        for z in roller_stations(s, w):
            m.skin.tube(side(d, z, h+.044, -.52), side(d, z, h+.044, -.086), .036, STEEL)
            # Continuous rib, without a pair of hidden end caps at each bend.
            panel.patch([[(x+.028*cos(a), y, z+.028*sin(a)) for a in angles(6)]
                         for x, y, _ in (side(d, z, b, -.103) for b in steps(h+.12, top-.12, 9))],
                        STEEL, True, True)
        for z in steps(s-w*.42, s+w*.42, 5):
            panel.line([side(d, z, h+y, .02) for y in [.06, .18]], .019, STEEL)
    else:
        plug_hinges(m.skin, panel, d)
        # Plug handle, latch marks, arrow and slide-pack cover.
        for a, b, col in [(.167, .056, STEEL), (.126, .026, DARK)]:
            panel.patch([[side(d, s+u, h+.97+v, .02 if col == STEEL else .026)
                          for v in [b, -b]] for u in [-a, a]], col, reverse=d < 0)
        panel.patch([[side(d, s+u, h+v, .016) for v in [1.934, 1.864]]
                     for u in [-.125, .125]], 'c34634', reverse=d < 0)
        for u in (-.066, -.022, .022, .066):
            panel.patch([[side(d, s+u+t, h+v, .022) for v in [1.919, 1.879]]
                         for t in [-.012, .012]], WHITE, reverse=d < 0)
        for z in [s-.45, s+.45]:
            for y in [h+.27, h+.8, h+1.73]:
                panel.line([side(d, z, b, .018) for b in [y, y+.091]], .012, STEEL)
        panel.line([side(d, s+z, h+y, .028) for z, y in [(-.21, .86), (-.25, 1.04), (-.19, 1.17),
                    (-.187, 1.109), (-.19, 1.17), (-.239, 1.145)]], .011, 'c64837', 5)
        # Close the slide pack against the liner, including its exposed ends.
        panel.patch([[side(d, a, y, depth) for a, depth in
                      [(s-.45, -.16), (s+.45, -.16), (s+.45, -.061), (s-.45, -.061)]]
                     for y in steps(h+.09, h+.81, 5)], GREY, True, True, reverse=d > 0, smooth=False)
        pane(panel, d, s, h+1.49, .103, .15, 16)
        panel.line([side(d, s+z, h+.41, .02) for z in [-.34, .34]], .014, 'd74837')
    m.part('service_'+key, side(d, s, h))
    return panel


def pane(part, d, s, y, w, height, n):
    clearance = .009 if paint.THY and 39 < s < 53 else 0
    def curve(k, lift):
        lift += clearance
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
    part.verts.extend([side(d, s, y, .018+clearance), *rim])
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
    if m.lod:
        for z, y in G.passenger:
            for u in [-.57, .57]:
                m.skin.patch([[side(d, z+u+k, y+t, .012) for t in steps(2.06, 0, 8)]
                              for k in (-.019, .019)], SEAM, reverse=d < 0)
            for t in [0, 2.06]:
                m.skin.patch([[side(d, z+u, y+t+k, .012) for k in (.019, -.019)]
                              for u in (-.551, .551)], SEAM, reverse=d < 0)
    if paint.THY:
        paint.fuselage(m, d, side, panels)
        return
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


def aerials(m):
    # Low satellite fairing, gasket and tapered VHF blades. Keep all rigid
    # details in the same draw as the barrel.
    n = 12 if m.lod else 28
    def dome(scale, lift):
        return [shell(35.6+scale*1.37*cos(t), scale*.225*sin(t), lift) for t in angles(n)]
    if not m.lod:
        m.skin.patch([dome(1.03, -.018), dome(1.02, .024)], STEEL, True, reverse=True)
    profile = [(1, -.02), (.93, .123), (.65, .231), (.26, .274), (.01, .281)]
    m.skin.patch([dome(a, b) for a, b in profile], WHITE, True, reverse=True)
    for z, sign in [(12.4, 1), (26.5, 1), (49.4, 1), (14.7, -1), (47, -1)]:
        y = shell(z, 0 if sign > 0 else pi)[1]
        outline = [(-.22, -.035), (-.17, .079), (.047, .383), (.147, .39), (.177, .36), (.21, -.035)]
        m.skin.patch([[(x, y+sign*h, z+u) for u, h in outline] for x in [-.026, .026]],
                     GREY, True, True, reverse=sign > 0, smooth=False)
        if not m.lod:
            m.skin.box((0, y, z), (.128, .056, .501), STEEL)


def build(m):
    if paint.THY:
        # Vertex colours alone cannot be identified by the public pack scan.
        # Export a scene extra on both exterior GLBs, never on the separate deck.
        import bpy
        bpy.context.scene['localLivery'] = 'Turkish Airlines'
    doors = [(d, str(i+1)+name, s, h, 1.14, 2.06, False)
             for d, name in SIDES for i, (s, h) in enumerate(G.passenger)]
    doors += [(d, name, s, h, w, height, True) for name, d, s, h, w, height in G.cargo]
    stations = {s for s, *_ in SECTIONS}
    for (s, *_), (t, *_) in zip(SECTIONS, SECTIONS[1:]):
        if t-s < 10:
            if s == 0:
                stations.update(t*u*u for u in steps(0, 1, 4 if m.lod else 8))
            else:
                stations.update(steps(s, t, 3 if m.lod else 6))
    panels = {-1: [], 1: []}
    if not m.lod:
        for d, name, s, h, w, height, cargo in doors:
            stations.update(door_frames(s, w, cargo))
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
            for sign, _, s, h, w, height, cargo in doors:
                if sign != d:
                    continue
                _, y, r = section(s)
                top, bottom = [round(n*acos((v-y)/r)/pi) for v in (h+height, h)]
                cuts.append((s-w/2, s+w/2, top, bottom, h, h+height, cargo))

        def ring(z):
            _, y, r = section(z)
            knots = [(0, 0), (n, pi)]
            for left, right, top, bottom, lo, hi, cargo in cuts:
                if left-1e-6 <= z <= right+1e-6:
                    dy = inset_at(z, left, right, cargo)
                    knots.extend([(top, acos((hi-dy-y)/r)), (bottom, acos((lo+dy-y)/r))])
            knots.sort()
            phis = [a for (i, u), (j, v) in zip(knots, knots[1:]) for a in steps(u, v, j-i)[:-1]]
            return [shell(z, d*t) for t in phis+[pi]]

        def opening_at(i, j):
            z = (stations[i]+stations[i+1])/2
            return any(a < z < b and top <= j < bottom for a, b, top, bottom, *_ in cuts)

        m.skin.patch([ring(z) for z in stations], WHITE, reverse=d < 0, omit=opening_at)
        for s in cabin_stations():
            pane(m.skin, d, s, 6.18+.004*(s-7), .153, .214, 8 if m.lod else 16)
        livery(m, d, panels[d])
    visor(m)
    aerials(m)
    # Belly canoe and APU exhaust.
    m.skin.patch([[(r*sin(a), y+v*cos(a), z) for a in angles(20 if m.lod else 56)]
                  for z, r, y, v in BELLY], GREY, True)
    if paint.THY and not m.lod:
        paint.belly(m, BELLY)
    m.skin.tube((0, 7.09, 65.22), (0, 7.09, 65.51), .39, STEEL, 24, .32)
    m.skin.tube((0, 7.09, 65.51), (0, 7.09, 65.52), .286, BLACK, 24)
    if not m.lod:
        m.skin.patch([[shell(z, t, .006) for t in angles(128)] for z in (1.774, 1.793)], STEEL, True)
        for z in [5.82, 40.84, 56.5, 63.52]:
            m.skin.patch([[shell(s, t, .004) for t in angles(128)] for s in [z, z+.014]], 'c7d1da', True)
        for d, _ in SIDES:
            # Angle-of-attack vane and static ports on the lower cheek.
            base = side(d, 4.32, 5.22)
            m.skin.tube(base, side(d, 4.32, 5.22, .019), .096, STEEL, 16)
            m.skin.tube(side(d, 4.32, 5.22, .016), side(d, 4.16, 5.235, .142), .032, SEAM, end=.009)
            for y in [4.41, 4.53]:
                m.skin.tube(side(d, 5.29, y), side(d, 5.29, y, .014), .04, STEEL)
                m.skin.tube(side(d, 5.29, y, .014), side(d, 5.29, y, .02), .018, DARK)
        for phi in angles(8):
            m.skin.patch([[shell(z, phi+u, .006) for u in (-.006, .006)]
                          for z in steps(.22, 1.774, 14)], 'd9dfe5')
        for key, d, z, h in [('power', 1, 8.7, 2.77), ('water', -1, 49, 3.2), ('waste', 1, 53, 3.6)]:
            m.part('service_'+key, side(d, z, h, .026))
            for t in [-1, 1]:
                m.skin.line([side(d, z+t*.178, h+v, .012) for v in steps(-.109, .109, 8)], .01, SEAM)
                m.skin.line([side(d, z+v, h+t*.109, .012) for v in [-.178, .178]], .01, SEAM)
            m.skin.line([side(d, z+v, h, .018) for v in [-.064, .064]], .022, GOLD)
        m.part('light_beacon_top', (0, 8.68, 23))
        m.part('light_beacon_bottom', (0, 1.91, 34))
        m.part('light_tail', (0, 7.55, 65))
