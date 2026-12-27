"""Twin NLG, two four-wheel MLG trucks. Pivot hierarchy is also the animation rig."""
from math import cos, sin, sqrt
from mathutils import Vector as V
import paint
from mesh import G, SIDES, GREY, SEAM, DARK, STEEL, BLACK, GOLD, WHITE, angles, steps
from hull import BELLY, section

RUBBER, TREAD, GROOVE = '292a2e', '39393a', '101014'


RIM, DISC, CARBON = 'e1dfd8', '998e7d', '393632'


def tires(m, parent, key, x, y, z, pair, width):
    axle = m.part('wheel_'+key, (x, y, z), parent, 'satin')
    n = 12 if m.lod else 28
    # The casing bulges past the bead and rolls into a slightly crowned tread.
    # A shaded V saves one entire ring at the bottom of each channel.
    shoulder = [(-.95, .55), (-1, .755), (-.932, .898), (-.76, .982)]
    tread = shoulder.copy()
    if not m.lod:
        for u in (-.49, -.165, .165, .49):
            crown = .995 if abs(u) > .4 else 1
            tread.extend([(u-.043, crown), (u, crown-.023), (u+.043, crown)])
    else:
        tread[-1] = (-.69, 1)
    tread += [(-a, r) for a, r in reversed(tread[:4])]
    for d, _ in SIDES:
        cx = x+d*pair/2

        # Axial offsets in half-widths, radii in tyre radii. Positive faces
        # away from the truck on both sides of each axle.
        def point(a, r, t):
            return cx+d*a*width/2, y+r*y*cos(t), z+r*y*sin(t)

        def turn(profile, color, segments=n, part=axle):
            start = len(part.colors)
            part.patch([[point(a, r, t) for t in angles(segments)] for a, r in profile],
                       color if isinstance(color, str) else color[0], True, reverse=d > 0)
            if not isinstance(color, str):
                assert len(color) == len(profile)
                part.colors[start:] = [c for c in color for _ in range(segments)]

        turn(tread, [RUBBER if r < .94 else TREAD if r >= .98 else GROOVE for _, r in tread])
        if m.lod:
            turn([(-.95, .55), (.95, .55), (.91, .015)], GREY)
            continue
        main = key != 'nose'
        # Return lip and recessed wheel web. Back plate closes the inboard
        # side of the unbraked nose wheel as well as the main brake cavity.
        turn([(-.82, .13), (-.95, .55), (.95, .55), (.985, .5), (.76, .432)],
             [SEAM, STEEL, RIM, WHITE, RIM])
        turn([(.76, .432), (.75, .284), (.88, .257)], [DARK, BLACK, RIM], 24)
        # Recessed hex sockets around the dark tie-bolt circle.
        for t in angles(24 if main else 12):
            h, s = .376*cos(t), .376*sin(t)
            axle.patch([[(cx+d*.395*width, y+y*(h+w*cos(u)), z+y*(s+w*sin(u)))
                         for u in angles(6)] for w in (.034, .016)], GREY, True, reverse=d > 0)
        # Brake cooling fan guard stays on the axle, clear of the spinning rim.
        turn([(.88, .257), (.92, .236), (.92, .135), (.98, .12), (.98, .046), (1.04, .032)],
             [RIM, STEEL, STEEL, RIM, RIM, DARK], 20, parent)
        parent.tube(point(1, 0, 0), point(1.07, 0, 0), .033*y, STEEL, 8)
        if not main:
            continue
        turn([(.931, .234), (.931, .134)], BLACK, 20, parent)
        turn([(.94, .194), (.94, .187)], STEEL, 20, parent)
        for t in angles(20):
            parent.patch([[point(.945, r, u) for u in (t, t+.034)] for r in (.235, .13)],
                         STEEL, reverse=d > 0)
        parent.patch([[point(.99, r, t) for t in (.35, .69)] for r in (.116, .067)],
                     GOLD, reverse=d > 0)
        # Stack of carbon discs and steel separators inside the brake shield.
        stack = [(-1.51, .195), (-1.45, .357)]
        colors = [SEAM, STEEL]
        for i in range(3):
            a = -1.42+.155*i
            stack.extend([(a, .424), (a+.046, .424), (a+.078, .384)])
            colors.extend([DISC, DISC, CARBON])
        stack.append((-.925, .46))
        turn(stack, colors+[DARK], 16, parent)


def nose_fittings(upper, z):
    # The short aft leaves ride on the retracting strut. The longer forward
    # doors retain their independent open/close cycle during extension.
    upper.box((0, 1.73, z-.133), (.53, .104, .157), STEEL)
    for x in (-.191, 0, .191):
        upper.tube((x, 1.72, z-.13), (x, 1.72, z-.222), .089, DARK, 12)
        upper.tube((x, 1.72, z-.22), (x, 1.72, z-.231), .074, 'e8e7da', 12)
    for d, _ in SIDES:
        outline = [(-.43, 2.56), (.53, 2.56), (.47, 2.013), (.36, 1.936), (-.39, 1.936)]
        upper.patch([[(d*r, y, z+t) for t, y in outline] for r in (.51, .55)],
                    WHITE, True, True, reverse=d > 0, smooth=False)
        for t in [-.29, .32]:
            upper.tube((d*.11, 2.21, z), (d*.523, 2.13, z+t), .035, STEEL, 8)
        if paint.THY:
            def at(u, v):
                return d*.556, v, z-d*u
            paint.lettering(upper, at, 'GA', 0, 2.052, .485, .237, True)


def leg(m, key, d, x, h, z):
    nose = d == 0
    y = G.noseRadius if nose else G.mainRadius
    pair = G.nosePair if nose else G.mainPair
    r = .119 if nose else .193
    pivot = V((x, h, z))
    upper = m.part('gear_'+key, pivot, finish='satin')
    lower = m.part('oleo_'+key, (x, y, z), upper, 'alloy')
    truck = m.part('truck_'+key, (x, y, z), lower, 'satin')
    upper.tube(pivot, (x, y+1.16, z), r, GREY, 16)
    lower.tube((x, y, z), (x, y+1.63, z), r*.72, 'd0d8e3', 16)
    for end in ([0] if nose else [-1, 1]):
        s = z+end*G.axleSpacing/2
        tag = key+('' if nose else '_F' if end < 0 else '_A')
        m.part('contact_'+tag, (x, 0, s))
        truck.tube((x-pair/2, y, s), (x+pair/2, y, s), r*.74, SEAM, 12)
        if not nose:
            truck.tube((x, y, z), (x, y, s), .17, GREY, 12)
        tires(m, truck, tag, x, y, s, pair, .395 if nose else .53)
    if m.lod:
        return
    # Forked anti-rotation links. Both halves meet on the same pin as the
    # sliding tube follows compression. Empty ends give the rig its lever arms.
    elbow = V((x, y+.79, z+r+.47))
    for name, parent, level in [('upper', upper, 1.19), ('lower', lower, .39)]:
        mount = V((x, y+level, z+r))
        link = m.part('torque_'+key+'_'+name, mount, parent, 'satin')
        m.part('pin_'+key+'_'+name, elbow, link)
        pin = V((r*.8, 0, 0))
        link.tube(mount-pin, mount+pin, .051, STEEL)
        parent.tube(mount-V((0, 0, r)), mount, .071, GREY)
        for side in [-1, 1]:
            link.tube(mount+pin*side*.77, elbow+pin*side*.35, .042, GREY, end=.034)
        if name == 'upper':
            link.tube(elbow-pin*.67, elbow+pin*.67, .054, SEAM)
    # Drag/side brace, two-bar knee. The rig solves the triangle in the retraction plane.
    anchor = pivot+V((-d*1.99, -.17, -1.43 if nose else 0))
    end = pivot+V((0, -1.13 if nose else -1.65, 0))
    normal = V((d, 0, 0 if d else 1))
    delta = end-anchor
    bend = normal*delta.y-V((0, delta.dot(normal), 0))
    knee = (anchor+end)/2+bend.normalized()*.16
    for name, a, b in [('upper', anchor, knee), ('lower', knee, end)]:
        bar = m.part('brace_'+key+'_'+name, a, finish='satin')
        bar.tube(a, b, r*.56, STEEL, 12, end=r*.44)
        bar.tube(a-V((r, 0, 0)), a+V((r, 0, 0)), r*.69, GREY)
    m.part('brace_'+key+'_pin', end, upper)
    upper.tube((x, y+1.12, z), (x, y+1.27, z), r*1.24, STEEL, 16)
    for i in [1.42, 1.77, 2.01]:
        upper.tube((x, y+i, z), (x, y+i+.039, z), r*1.08, SEAM)
    for sign in [-1, 1]:
        upper.line([(x+sign*r, h, z-.22), (x+sign*r, h-.48, z-.1),
                    (x+sign*r, y+1.21, z-.09)], .026, DARK)
        if not nose:
            truck.tube((x+sign*.29, y+.12, z-.93), (x+sign*.29, y+.12, z+.93), .047, STEEL)
            lower.tube((x+sign*.13, y, z), (x+sign*.06, y+.44, z), .092, GREY)
    if nose:
        nose_fittings(upper, z)
        tug = (0, y, z-.4)
        truck.tube((0, y, z), tug, .059, STEEL)
        truck.tube((-.11, y, z-.4), (.11, y, z-.4), .045, GOLD)
        m.part('service_tow', tug, truck)
        m.part('light_taxi', (0, 1.72, z-.24), upper)
    for sign, name in (SIDES if nose else [(d, key[-1])]):
        a, b = (.72, .04) if nose else (3.04, .11)
        s = z-1.72 if nose else z
        # Conform to the elliptical belly instead of spanning its chord.
        def surface(u, station, inside=0):
            if nose:
                width, centre, depth = section(station)
            else:
                first, last = BELLY[3:5]
                t = (station-first[0])/(last[0]-first[0])
                width, centre, depth = [v+(w-v)*t for v, w in zip(first[1:], last[1:])]
            level = centre-depth*sqrt(1-(u/width)**2)
            return (sign*u, level-.023+inside, station)
        door = m.part('gear_door_'+('nose_' if nose else 'main_')+name, surface(a, s))
        length = 1.18 if nose else 1.78
        zs = steps(s-length, s+length, 6)
        us = steps(b, a, 12)
        for lift in [0, .058]:
            door.patch([[surface(u, station, lift) for u in us] for station in zs], GREY)
        for t in [-length, length]:
            door.patch([[surface(u, s+t, lift) for u in us] for lift in [0, .058]], SEAM)
        for u in [b, a]:
            door.patch([[surface(u, station, lift) for station in zs] for lift in [0, .058]], SEAM)
        for t in [-.85, 0, .85]:
            door.line([surface(u, s+t, .073) for u in us], .036, STEEL)
    if not nose:
        # Outboard strut fairing with tapered corners and inspection strip.
        outline = [(-.53, 3.33), (.56, 3.3), (.67, 3.14), (.52, 2.04),
                   (.27, 1.84), (-.43, 1.84), (-.59, 2.16)]
        upper.patch([[(x+d*(off+.08*(h-2)), h, z+t) for t, h in outline]
                     for off in [.31, .38]], GREY, True, True, smooth=False)
        for h in [2.16, 2.88]:
            upper.tube((x, h, z), (x+d*.42, h, z), .072, STEEL)
            upper.line([(x+d*(.386+.08*(h-2)), h, z+t) for t in [-.49, .49]], .009, SEAM)
        for side in [-1, 1]:
            lower.line([(x+side*.14, y+.33, z), (x+side*.19, y+.08, z-.34),
                        (x+side*.46, y+.13, z-.91)], .032, DARK)
        # Telescoping pitch damper, from the moving oleo to the fore axle.
        a, b = V((x, y+.78, z-.12)), V((x, y+.11, z-.87))
        for name, parent, start, stop, radius, color in [
                ('body', lower, a, a.lerp(b, .59), .073, SEAM),
                ('rod', truck, b, b.lerp(a, .72), .041, 'd0d8e3')]:
            damper = m.part('damper_'+key+'_'+name, start, parent, 'alloy')
            damper.tube(start, stop, radius, color, 14)
            damper.tube(start-V((.122, 0, 0)), start+V((.122, 0, 0)), .068, GREY)

        for side in [-1, 1]:
            upper.line([(x+side*.165, h, z-.18) for h in [2.08, 2.54, 3.1]], .018, '846141')


def build(m):
    leg(m, 'nose', 0, 0, 3.38, G.nose)
    for d, label in SIDES:
        leg(m, 'main_'+label, d, d*G.track/2, 4.03, G.nose+G.wheelbase)
