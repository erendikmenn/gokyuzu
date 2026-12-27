"""Twin NLG, two four-wheel MLG trucks. Pivot hierarchy is also the animation rig."""
from math import cos, sin, sqrt
from mathutils import Vector as V
import paint
from mesh import G, SIDES, GREY, SEAM, DARK, STEEL, BLACK, GOLD, WHITE, angles, steps
from hull import BELLY, section

RUBBER, TREAD, GROOVE = '303034', '403f3e', '101014'
RIM, DISC, CARBON = 'e1dfd8', '998e7d', '393632'
HOSE, LENS = 'ad542b', 'ffefcf'


def tires(m, parent, key, x, y, z, pair, width):
    axle = m.part('wheel_'+key, (x, y, z), parent, 'satin')
    n = 12 if m.lod else 28
    # The casing bulges past the bead and rolls into a slightly crowned tread.
    # A shaded V saves one entire ring at the bottom of each channel.
    edge = (-.69, 1) if m.lod else (-.76, .982)
    shoulder = [(-.95, .55), (-1, .755), (-.932, .898), edge]
    tread = shoulder.copy()
    if not m.lod:
        for u in (-.49, -.165, .165, .49):
            crown = .995 if abs(u) > .4 else 1
            tread.extend([(u-.043, crown), (u, crown-.023), (u+.043, crown)])
    tread += [(-a, r) for a, r in reversed(shoulder)]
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
            turn([(-.91, .015), (-.95, .55), (.95, .55), (.91, .015)], GREY)
            continue
        turn([(.992, .666), (.982, .657)], '424245')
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
        for t in angles(6):
            parent.tube(point(-1.58, .295, t), point(-1.44, .295, t), .044, SEAM, 6)


def bogie(truck, lower, x, y, z):
    # Forged beam, lower tie and transverse trunnion. All brake runs end
    # in this frame so pitching the truck cannot pull a hose off its pack.
    half = G.axleSpacing/2
    truck.patch([[(x+i*w, y+j*h, z+s) for i, j in [(-1, 1), (1, 1), (1, -1), (-1, -1)]]
                 for s, w, h in [(-half, .23, .125), (0, .208, .202), (half, .23, .125)]],
                STEEL, True, True, smooth=False)
    truck.box((x, y-.184, z), (.45, .073, 1.88), GREY)
    truck.tube((x-.31, y, z), (x+.31, y, z), .18, SEAM, 16)
    for d, _ in SIDES:
        truck.tube((x+d*.296, y, z), (x+d*.325, y, z), .143, RIM, 12)
        truck.tube((x+d*.325, y, z), (x+d*.337, y, z), .052, STEEL, 8)
        lower.tube((x+d*.176, y, z), (x+d*.078, y+.47, z), .117, GREY, 10, end=.09)
        truck.box((x+d*.24, y+.075, z+.31), (.116, .17, .205), SEAM)
        for end in (-1, 1):
            s = z+end*half
            truck.tube((x+d*.206, y, s), (x+d*.345, y, s), .172, GREY, 10, end=.152)
            truck.tube((x+d*.345, y, s), (x+d*.387, y, s), .158, STEEL, 10)
            for off, col in [(.0, BLACK), (.047, HOSE)]:
                truck.line([(x+d*(.247+off), y+.122, z+.27),
                            (x+d*(.289+off), y+.204, z+end*.49),
                            (x+d*(.363+off), y+.232, s-end*.177),
                            (x+d*.465, y+.203, s-end*(.092+off))], .016, col, 5)
            truck.box((x+d*.309, y+.205, z+end*.49), (.106, .052, .042), GREY)


def nose_fittings(upper, z):
    # The short aft leaves ride on the retracting strut. The longer forward
    # doors retain their independent open/close cycle during extension.
    upper.box((0, 1.73, z-.126), (.534, .099, .111), STEEL)
    for side in (-1, 0, 1):
        # Centre taxi light and splayed outer lamps with stepped bezels.
        def lens_point(s, u, v):
            return side*(.19+.17*(s-.12))+u, 1.72+v, z-s+.17*side*u

        def lamp(profile, col):
            upper.patch([[lens_point(s, r*cos(t), r*sin(t)) for t in angles(16)]
                         for s, r in profile], col, True)

        lamp([(.113, .067), (.187, .091), (.222, .091)], DARK)
        lamp([(.222, .091), (.23, .079), (.23, .071)], GREY)
        lamp([(.23, .071), (.21, .065), (.21, .036)], STEEL)
        lamp([(.21, .036), (.229, .024), (.232, .002)], LENS)
        for a in (-.037, .037):
            upper.box((.19*side+a, 1.8, z-.142), (.019, .047, .072), SEAM)
    for d, _ in SIDES:
        outline = [(-.43, 2.56), (.53, 2.56), (.47, 2.013), (.36, 1.936), (-.39, 1.936)]
        upper.patch([[(d*r, y, z+t) for t, y in outline] for r in (.51, .55)],
                    WHITE, True, True, reverse=d > 0, smooth=False)
        for t in [-.29, .32]:
            upper.tube((d*.11, 2.21, z), (d*.523, 2.13, z+t), .035, STEEL, 8)
        if paint.THY:
            # Seen from outside, screen-right is aft on port and forward on starboard.
            def at(u, v):
                return d*.556, v, z-d*u
            suffix = paint.REGISTRATION.split('-')[-1]
            paint.lettering(upper, at, suffix, 0, 2.052, .67, .237, True)


MAIN_INNER, MAIN_OUTER, MAIN_HALF = .11, 3.04, 1.78


def well_ceiling(u):
    return 5.38-4.2*(u-2.58)


def cut_well(skin, door, d, z):
    # Clip the assembled barrel, canoe and fixed wing root together. The
    # shoulder above the folded tyre narrows to stay inside the wing fillet.
    planes = [lambda p: p[2]-(z-MAIN_HALF), lambda p: (z+MAIN_HALF)-p[2],
              lambda p: d*p[0]-MAIN_INNER, lambda p: MAIN_OUTER-d*p[0],
              lambda p: 5.38-p[1], lambda p: well_ceiling(d*p[0])-p[1]]
    verts = skin.verts
    faces, shading = skin.faces, skin.smooth
    skin.faces, skin.smooth = [], []

    def keep(indices):
        if len(indices) >= 3:
            skin.faces.append(tuple(indices))
            skin.smooth.append(smooth)

    for face, smooth in zip(faces, shading):
        if any(all(plane(verts[i]) <= 0 for i in face) for plane in planes):
            keep(face)
            continue
        poly = face
        for plane in planes:
            inside, outside = [], []
            prev = poly[-1]
            a = plane(verts[prev])
            for i in poly:
                b = plane(verts[i])
                if a*b < 0:
                    inside.append(len(verts))
                    outside.append(len(verts))
                    verts.append(V(verts[prev]).lerp(V(verts[i]), a/(a-b)))
                    skin.colors.append(skin.colors[i])
                if b >= 0:
                    inside.append(i)
                if b <= 0:
                    outside.append(i)
                prev, a = i, b
            keep(outside)
            poly = inside
            if len(poly) < 3:
                break
        else:
            # Split the underside title at the jambs and the keel. Its
            # outboard fragments now travel with their respective doors.
            if skin.colors[face[0]] == paint.MARK:
                base = len(door.verts)
                door.verts.extend(verts[i] for i in poly)
                door.colors.extend([paint.MARK]*len(poly))
                door.faces.append(tuple(range(base, base+len(poly))))
                door.smooth.append(smooth)


def main_well(skin, door, d, z, surface, us, zs):
    cut_well(skin, door, d, z)
    # The unloaded, pitched bogie folds on its side. Allow both tyre
    # shoulders above the pivot, then drop the roof near the wing root.
    def roof(u, s):
        return d*u, min(5.38, well_ceiling(u)), s

    us = sorted(us+[2.58])
    for s in (zs[0], zs[-1]):
        skin.patch([[surface(u, s) for u in us], [roof(u, s) for u in us]],
                   DARK, reverse=(s < z) == (d > 0))
    for u in (us[0], us[-1]):
        skin.patch([[surface(u, s) for s in zs], [roof(u, s) for s in zs]],
                   DARK, reverse=(u == us[-1]) == (d > 0))
    skin.patch([[roof(u, s) for u in (MAIN_INNER, 2.58, MAIN_OUTER)]
                for s in (zs[0], zs[-1])], '161f29', reverse=d > 0, smooth=False)

    # Flanged bulkhead stiffeners and a pair of hydraulic lines.
    # Stay within the 100 mm fore/aft allowance outside the tyre sweep.
    for end in (-1, 1):
        station = z+end*MAIN_HALF
        for u in (.34, .92, 1.54, 2.16, 2.72):
            low = surface(u, station)[1]+.071
            high = roof(u, station)[1]
            skin.patch([[(d*(u+x), y, station-end*t) for x, t in
                         [(-.071, 0), (-.043, .058), (.043, .058), (.071, 0)]]
                        for y in (low, high)], '657484', reverse=d*end < 0, smooth=False)
        for y, col in [(2.82, '8a99a7'), (2.91, 'ae7945')]:
            skin.tube((d*MAIN_INNER, y, station-end*.071),
                      (d*MAIN_OUTER, y, station-end*.071), .015, col, 5)
        # Form a return along the curved cut edge, flush with the jamb.
        skin.patch([[surface(u, station-end*.012, h) for u in us] for h in (0, .086)],
                   '75828d', reverse=d*end < 0)
    for s in (z-1.47, z-.51, z+.51, z+1.47):
        skin.box((d*1.35, 5.32, s), (2.48, .12, .085), SEAM)
    for u in (MAIN_INNER, MAIN_OUTER):
        inset = .012 if u == MAIN_INNER else -.012
        skin.patch([[surface(u+inset, s, h) for s in zs] for h in (0, .08)], STEEL,
                   reverse=(u == MAIN_OUTER) == (d > 0))


def door_liner(door, d, z, surface):
    # Pressed recesses between the three curved channels. Each short
    # transverse chord stays close to the elliptical backing panel.
    for t in (-1.29, -.425, .425, 1.29):
        for u in (.62, 1.59, 2.53):
            def rim(inset, h):
                return [surface(u+i*(.41-inset), z+t+j*(.34-inset), h)
                        for i, j in [(-1, -1), (-1, 1), (1, 1), (1, -1)]]
            door.patch([rim(0, .04), rim(.024, .11), rim(.073, .072)], '8c99a4', True,
                       reverse=d > 0, smooth=False)
            door.patch([[surface(u+i*.337, z+t+j*.267, .072) for j in (-1, 1)]
                        for i in (-1, 1)], '576573', reverse=d > 0)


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
        if not nose and m.lod:
            truck.tube((x, y, z), (x, y, s), .17, GREY, 12)
        tires(m, truck, tag, x, y, s, pair, .395 if nose else .53)
    if m.lod:
        return
    if not nose:
        bogie(truck, lower, x, y, z)
    # Wiper, gland nut and stop collar on opposite sides of the sliding joint.
    upper.tube((x, y+1.086, z), (x, y+1.13, z), r*1.08, DARK, 14)
    upper.tube((x, y+1.12, z), (x, y+1.16, z), r*1.27, RIM, 14)
    lower.tube((x, y+.313, z), (x, y+.393, z), r*.97, SEAM, 12)
    # Forked anti-rotation links. Both halves meet on the same pin as the
    # sliding tube follows compression. Empty ends give the rig its lever arms.
    # Keep the fixed nose scissors above the swept tyre crown at full lock.
    # Raise both mounts and their hinge equally to preserve link travel.
    base = y+(.24 if nose else 0)
    elbow = V((x, base+.79, z+r+.47))
    for name, parent, level in [('upper', upper, 1.19), ('lower', lower, .39)]:
        mount = V((x, base+level, z+r))
        link = m.part('torque_'+key+'_'+name, mount, parent, 'satin')
        m.part('pin_'+key+'_'+name, elbow, link)
        pin = V((r*.8, 0, 0))
        link.tube(mount-pin, mount+pin, .051, STEEL)
        parent.tube(mount-V((0, 0, r)), mount, .071, GREY)
        for side in [-1, 1]:
            link.tube(mount+pin*side*.77, elbow+pin*side*.35, .042, GREY, end=.034)
        if name == 'upper':
            link.tube(elbow-pin*.67, elbow+pin*.67, .054, SEAM)
        if not nose:
            # Route the flexible feed along the moving scissors. Both
            # halves meet on their shared hinge axis through the stroke.
            feed = pin*d*.74
            link.line([mount+pin*d*.84, (mount+elbow)/2+pin*d*.96, elbow+feed],
                      .016, HOSE, 5)
            link.tube(mount+pin*d*.78, mount+pin*d*1.07, .048, RIM, 8)
    # Drag/side brace, two-bar knee. The rig solves the triangle in the retraction plane.
    # Anchor above the folded leg. The knee folds up into the bay, away
    # from the sliding tube, and the lower link lands on an inboard lug.
    anchor = pivot+V((-d*1.99, .76 if nose else .75, -1.43 if nose else 0))
    normal = V((d, 0, 0 if d else 1))
    shaft = pivot+V((0, -.62 if nose else -1.65, 0))
    end = shaft-normal*(.355 if nose else .42)
    axle = V((r, 0, 0) if nose else (0, 0, r))
    upper.tube(shaft, end, r*.64, GREY)
    upper.tube(end-axle, end+axle, r*.69, STEEL)
    delta = end-anchor
    bend = normal*delta.y-V((0, delta.dot(normal), 0))
    knee = (anchor+end)/2-bend.normalized()*.16
    for name, a, b in [('upper', anchor, knee), ('lower', knee, end)]:
        bar = m.part('brace_'+key+'_'+name, a, finish='satin')
        bar.tube(a, b, r*.56, STEEL, 12, end=r*.44)
        bar.tube(a-axle, a+axle, r*.69, GREY)
    m.part('brace_'+key+'_pin', end, upper)
    upper.tube((x, y+1.12, z), (x, y+1.27, z), r*1.24, STEEL, 16)
    for i in [1.42, 1.77, 2.01]:
        upper.tube((x, y+i, z), (x, y+i+.039, z), r*1.08, SEAM)
    for sign in [-1, 1]:
        upper.line([(x+sign*r, h, z-.22), (x+sign*r, h-.48, z-.1),
                    (x+sign*r, y+1.21, z-.09)], .026, DARK)
    if nose:
        nose_fittings(upper, z)
        for side, _ in SIDES:
            truck.tube((side*.128, y, z), (side*.054, y+.26, z), .063, GREY, 8)
            truck.tube((side*.095, y, z), (side*.154, y, z), .112, STEEL, 10)
        tug = (0, y, z-.4)
        truck.tube((0, y, z), tug, .059, STEEL)
        truck.tube((-.11, y, z-.4), (.11, y, z-.4), .045, GOLD)
        m.part('service_tow', tug, truck)
        m.part('light_taxi', (0, 1.72, z-.24), upper)
    for sign, name in (SIDES if nose else [(d, key[-1])]):
        a, b = (.81, .04) if nose else (MAIN_OUTER, MAIN_INNER)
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
        # The main leaves hang from the keel, between the two retracting
        # trucks. Only the forward nose leaves hinge on the outboard edge.
        door = m.part('gear_door_'+('nose_' if nose else 'main_')+name, surface(a if nose else b, s))
        length = 1.18 if nose else MAIN_HALF
        zs = steps(s-length, s+length, 6 if nose else 2)
        us = steps(b, a, 5 if nose else 12)
        if not nose:
            main_well(m.skin, door, sign, s, surface, us, zs)
            door_liner(door, sign, s, surface)
        for lift in [0, .058]:
            color = GREY if nose or not lift else '778694'
            door.patch([[surface(u, station, lift) for u in us] for station in zs], color,
                       reverse=not nose and (sign > 0) != bool(lift))
        for t in [-length, length]:
            door.patch([[surface(u, s+t, lift) for u in us] for lift in [0, .058]], SEAM)
        for u in [b, a]:
            door.patch([[surface(u, station, lift) for station in zs] for lift in [0, .058]], SEAM)
        for t in [-.85, 0, .85]:
            # Open-backed channel follows the inner skin without buried tube caps.
            door.patch([[surface(u, s+t+dt, lift) for dt, lift in
                         [(-.046, .055), (-.027, .11), (.027, .11), (.046, .055)]]
                        for u in us], STEEL, reverse=sign > 0, smooth=False)
    if not nose:
        # Outboard strut fairing with tapered corners and inspection strip.
        outline = [(-.53, 3.33), (.56, 3.3), (.67, 3.14), (.52, 2.04),
                   (.27, 1.84), (-.43, 1.84), (-.59, 2.16)]
        upper.patch([[(x+d*(off+.08*(h-2)), h, z+t) for t, h in outline]
                     for off in [.31, .38]], GREY, True, True, smooth=False)
        for h in [2.16, 2.88]:
            upper.tube((x, h, z), (x+d*.42, h, z), .072, STEEL)
            upper.line([(x+d*(.386+.08*(h-2)), h, z+t) for t in [-.49, .49]], .009, SEAM)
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
