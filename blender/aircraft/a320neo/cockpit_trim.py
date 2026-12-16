"""A320 interior mouldings. All parts share the existing coloured control mesh.
The window reveals and the parked blades follow the shape of the game fuselage.
"""
import math
import numpy as np

import cockpit_layout as CL
import geo
import layout as LY


B, unit = CL.B, CL.unit
X, AFT, Z = np.array([1., 0, 0]), np.array([0, -1., 0]), np.array([0, 0, 1.])

# Linear colours, exported as one sRGB vertex stream by moulded_controls.
COLOURS = {
    'gap': (.005, .006, .008), 'seal': (.011, .013, .016),
    'charcoal': (.022, .025, .030), 'graphite': (.040, .046, .056),
    'trim': (.063, .081, .108), 'paint': (.108, .140, .186),
    'edge': (.172, .211, .254), 'silver': (.32, .347, .364),
    'ivory': (.74, .75, .72), 'red': (.56, .023, .014),
}


class Trim:
    def __init__(self, accumulator):
        self.layers = {k: accumulator() for k in COLOURS}

    def objects(self, col):
        for k, layer in self.layers.items():
            if layer.f:
                yield layer.build('ck_small_trim_' + k, col, geo.principled('ck_trim_' + k, color=COLOURS[k]))

    def face(self, colour, corners, normal):
        self.layers[colour].poly(corners, [(0, 0)] * len(corners), want=normal)

    def sweep(self, colours, rings, caps=None):
        """Loft a convex cross-section. Independent shades along the rolled edges
        supply a narrow occlusion line even when shadows are off."""
        rings = np.asarray(rings)
        centres = rings.mean(axis=1)
        m = rings.shape[1]
        for j, (a, b) in enumerate(zip(rings, rings[1:])):
            centre = (centres[j] + centres[j + 1]) / 2
            for i in range(m):
                corners = [a[i - 1], a[i], b[i], b[i - 1]]
                self.face(colours[i] if isinstance(colours, tuple) else colours, corners, np.mean(corners, 0) - centre)
        if caps:
            self.face(caps, rings[0], centres[0] - centres[1])
            self.face(caps, rings[-1], centres[-1] - centres[-2])

    def rod(self, colour, a, b, radius, n=6, end=None):
        tangent = unit(b - a)
        x = unit(np.cross(tangent, X if abs(tangent[0]) < .9 else AFT))
        y = np.cross(tangent, x)
        phi = np.arange(n) * 2 * math.pi / n
        sides = radius * (np.outer(np.cos(phi), x) + np.outer(np.sin(phi), y))
        self.sweep(colour, (a + sides, b + sides), end)

    def box(self, colour, c, u, v, w, h, depth, cap=None):
        n = unit(np.cross(v, u)) * depth / 2
        du, dv = w * unit(u) / 2, h * unit(v) / 2
        around = np.array([-du - dv, du - dv, du + dv, -du + dv])
        self.sweep(colour, (c - n + around, c + n + around), cap or colour)

    def screw(self, c, u, v, radius=.0042):
        n = unit(np.cross(v, u))
        self.rod('gap', c - .001 * n, c + .001 * n, radius * 1.25, 8, 'gap')
        self.rod('graphite', c + .0008 * n, c + .002 * n, radius, 8, 'edge')
        angle = 20 * c[2]
        dx = math.cos(angle) * u + math.sin(angle) * v
        self.box('charcoal', c + .0021 * n, dx, np.cross(n, dx), radius * 1.5, radius * .30, .0003)


def post(t, edges, centre):
    """Channel between two glazing seals. The real outline bends with the glass."""
    a, b = edges
    middle = (a + b) / 2
    across = np.array([unit(q) for q in b - a])
    up = np.gradient(middle, axis=0)
    normals = np.array([unit(q) for q in np.cross(across, up)])
    normals[normals[:, 1] > 0] *= -1
    def trace(x, d):
        return a + x * (b - a) + d * normals
    # Elastomer gasket, casing joint, rounded aluminium shoulders, painted inset.
    shape = ((0, .001), (.08, .012), (.16, .015), (.24, .019), (.76, .019),
             (.84, .015), (.92, .012), (1, .001))
    paint = 'trim' if centre else 'paint'
    t.sweep(('gap', 'seal', 'gap', 'trim', paint, 'edge', 'gap', 'seal'),
            np.stack([trace(*p) for p in shape], axis=1), 'seal')
    for x in (.235, .765):
        t.sweep('graphite', np.stack([trace(x + dx, z) for dx, z in
                                     ((-.01, .017), (-.01, .0196), (.01, .0196), (.01, .017))], axis=1))
    for k in range(2, len(a), 3):
        u, n = across[k], normals[k]
        v = unit(np.cross(u, n))
        t.screw(middle[k] + n * .019, u, v, .0035)
    for k in (1, len(a) - 2):
        u, n = across[k], normals[k]
        v = unit(np.cross(u, n))
        t.box('graphite', middle[k] + n * .017, u, v, .073, .017, .007, 'trim')
        t.box('edge', middle[k] + n * .021, u, v, .052, .0015, .001)


def glazing(t, lining, off):
    def boundary(window, j, k, side, count):
        q = np.array(LY.ck_window_params(window, side))
        p = np.linspace(q[j], q[k], count)
        return lining(p[:, 0], p[:, 1], off + .002)
    for side in (-1, 1):
        post(t, [boundary('ws', 1, 2, side, 14), boundary('slide', 0, 3, side, 14)], False)
        # The lower and upper edges curve and taper with the liner. Draw the
        # retaining bead and a small highlight just behind its glass-facing lip.
        for window, j, k in (('ws', 0, 1), ('ws', 3, 2), ('slide', 0, 1), ('fixed', 0, 1)):
            lower = boundary(window, j, k, side, 14)
            inner = unit(np.array([-.4 * side, -1., -.4]) if window == 'ws' else np.array([-side, 0, -.32]))
            lift = Z if j == 0 else -Z
            t.sweep(('gap', 'graphite', 'seal', 'trim', 'graphite'),
                    np.stack([lower + inner * x + lift * z for x, z in
                              ((-.007, 0), (.005, .004), (.014, -.002), (.016, -.009), (.003, -.023))], axis=1),
                    'seal')
    post(t, [boundary('ws', 0, 3, side, 14) for side in (-1, 1)], True)

    # The sight markers share a bracket with the centre post, below the compass.
    t.box('trim', B(1.873, 0, .825), X, -Z, .069, .087, .094, 'graphite')
    lens = B(1.932, 0, .84)
    for k in range(24):
        angle = math.pi * k / 12
        along = math.cos(angle) * X + math.sin(angle) * Z
        across = np.cross(AFT, along) * .0006
        p, q = lens + .019 * along, lens + (.015 if k % 3 == 0 else .017) * along
        t.face('ivory', [p - across, p + across, q + across, q - across], AFT)
    t.face('red', [lens - .003 * X, lens + .003 * X, lens + .014 * Z], AFT)
    t.face('ivory', [lens - .003 * X, lens + .003 * X, lens - .014 * Z], AFT)
    t.box('seal', B(1.923, 0, .793), X, -Z, .069, .021, .012, 'trim')
    for x, paint in ((-.022, 'ivory'), (0., 'red'), (.022, 'ivory')):
        p = B(1.929, x, .793)
        t.rod('seal', p, p + .003 * AFT, .007, 10, 'seal')
        t.rod(paint, p + .003 * AFT, p + .009 * AFT, .0056, 10, paint)


def parked_blades(t):
    """Only for the detailed interior. The normal exterior keeps its own wipers."""
    for side in (-1, 1):
        def on_glass(x, z, clearance):
            return B(LY.s_at_front(x, z)[0] - clearance, x * side, z)
        # Rubber and folded spine nest below the pilot's forward line of sight.
        span = np.linspace(.085, .79, 14)
        points = np.array([on_glass(x, .501 - .025 * x + .008 * math.sin(4 * x), .005) for x in span])
        t.sweep(('seal', 'gap', 'graphite', 'charcoal', 'gap'),
                np.stack([points - gap * AFT + height * Z for gap, height in
                          ((0., -.003), (.003, .003), (.012, .008), (.017, .006), (.011, -.004))], axis=1),
                'charcoal')
        pivot = on_glass(.036, .447, .012)
        base = on_glass(.09, .455, .026)
        arm = on_glass(.25, .470, .040)
        hinge = on_glass(.418, .498, .024)
        t.rod('charcoal', pivot + .030 * AFT, pivot - .022 * AFT, .017, 10, 'graphite')
        for a, b, r in ((pivot, base, .010), (base, arm, .007), (arm, hinge, .005)):
            t.rod('charcoal', a, b, r, end='graphite')
        t.rod('graphite', base - .011 * Z, base + .011 * Z, .012, 8, 'trim')
        t.box('charcoal', hinge, X, -Z, .038, .019, .032, 'seal')
        t.rod('trim', hinge, hinge + .018 * AFT, .0045, 8, 'graphite')

def brow(t):
    """Rolled sun hood and padded lower rim, tapering around the two pilots."""
    def brow_line(xs, profile, colours, cap):
        rings = []
        for x in xs:
            k = CL.shoulder(x)
            rings.append([B(CL.GS_FRONT_S + .044 * k + ds, x, z - k * drop) for ds, z, drop in profile])
        t.sweep(colours, rings, cap)

    upper = ((-.052, .462, .036), (-.035, .471, .036), (.016, .472, .036), (.028, .469, .036),
             (.033, .463, .036), (.032, .458, .036), (.025, .455, .036), (-.012, .454, .036))
    lower = ((.018, .367, 0), (.034, .368, 0), (.040, .365, 0),
             (.040, .361, 0), (.033, .357, 0), (.020, .357, 0))
    for side in (-1, 1):
        for a, b in ((0, .36), (.362, .547), (.549, .735), (.737, .865)):
            xs = (side * a, side * b)
            brow_line(xs, upper, ('seal', 'graphite', 'charcoal', 'graphite', 'charcoal', 'seal', 'gap', 'gap'), 'seal')
            brow_line(xs, lower, ('seal', 'charcoal', 'graphite', 'charcoal', 'seal', 'gap'), 'gap')
        for x in (.36, .547, .735):
            d = CL.shoulder(x)
            t.box('gap', B(1.729 + .044 * d, x * side, .410 - .018 * d), X, -Z, .004, .09 - .036 * d, .020)
        # Winged end closure against the A-pillar.
        t.sweep(('charcoal', 'seal', 'graphite', 'charcoal', 'seal', 'gap'), [
            [B(s, side * x, z) for s, z in ((1.706, .368), (1.731, top), (smax - .009, top),
                                           (smax, top - .008), (smax, .359), (1.747, .354))]
            for x, top, smax in ((.860, .435, 1.79), (.88, .431, 1.789), (.928, .389, 1.811), (.97, .369, 1.831))
        ], 'charcoal')


def side_trim(t, side):
    """Panel returns, air outlet, folded tray and runners at the pilot's knees."""
    f = CL.mip_frame(0)
    def local(x, y, z):
        return f.p(side * x, y, z)

    # Brushed edge of the outboard bulkhead, with a recessed service panel.
    for paint, top, scale in (('gap', .023, 1), ('graphite', .031, .973)):
        outline = [local(.97 + scale * (x - .97), .19 + scale * (y - .19), 0) for x, y in CL.RETURN_SHAPE]
        t.sweep('graphite' if paint == 'gap' else paint, (np.array(outline) + .010 * f.N,
                                                        np.array(outline) + top * f.N), paint)
    t.box('trim', local(.862, .163, .021), X, f.V, .012, .335, .040, 'graphite')
    t.box('edge', local(.862, .167, .042), X, f.V, .003, .313, .003)
    for x, y in ((.883, .024), (.883, .292), (.992, .154), (1.069, .292)):
        t.screw(local(x, y, .032), X, f.V)
    # Circular air outlet. Nested collars and recessed vanes catch the
    # light in profile even when viewed obliquely from the opposite seat.
    for r, d0, d1, c, cap in ((.046, .031, .034, 'seal', 'graphite'), (.042, .034, .038, 'edge', 'trim'),
                               (.038, .038, .042, 'charcoal', 'gap')):
        t.rod(c, local(.931, .137, d0), local(.931, .137, d1), r, 24, cap)
    for y in np.arange(-.027, .028, .009):
        half = math.sqrt(.035 ** 2 - y ** 2)
        t.box('graphite', local(.931, .137 + y, .043), X, f.V - .65 * f.N, 2 * half, .0045, .003, 'trim')
    t.box('charcoal', local(.931, .137, .046), X, f.V, .010, .060, .004)
    t.box('edge', local(.931, .137, .049), X, f.V, .006, .018, .003)
    # A folded latch, its chromed pivot and the wide slotted inspection cover.
    t.box('trim', local(.971, .240, .033), X, f.V, .153, .083, .006)
    for j in range(5):
        t.box('seal', local(.971, .216 + j * .011, .037), X, f.V, .123, .006, .003)
        t.box('paint', local(.971, .219 + j * .011, .040), X, f.V, .123, .0025, .002)
    t.box('seal', local(.906, .056, .037), X, f.V, .038, .035, .012)
    t.rod('silver', local(.892, .049, .047), local(.921, .049, .047), .005, 8, 'graphite')
    t.box('graphite', local(.906, .059, .048), X, f.V, .018, .024, .007, 'edge')

    # Close the drawer joins and model the folded catches in front of the
    # existing table. The instruments and the active display quads stay put.
    s, z = CL.mip_point(CL.MIP_H_SIDE)
    yc = .595
    for x, width in ((.316, .055), (.852, .014)):
        t.box('graphite', B(s + .004, side * x, z - .034), X, -Z, width, .070, .040)
    for x in (.389, .801):
        t.box('seal', B(s + .05, side * x, z - .031), X, -Z, .052, .029, .006)
        t.box('paint', B(s + .054, side * x, z - .030), X, -Z, .044, .020, .007)
        t.box('edge', B(s + .058, side * x, z - .03), X, -Z, .028, .002, .002)
    for sign in (-1, 1):
        c = B(s + .061, side * (yc + sign * .09), z - .021)
        t.box('trim', c, X, -Z, .015, .012, .015)
    t.rod('graphite', B(s + .064, side * (yc - .093), z - .022),
          B(s + .064, side * (yc + .093), z - .022), .006, 8, 'graphite')
    for x in (.34, .839):
        t.box('graphite', B(s + .009, side * x, -.105), X, -Z, .032, .275, .018, 'trim')
        for y in (.018, -.224):
            t.screw(B(s + .019, side * x, y), X, -Z)
    # Return the side desk to the outboard wall behind the sidestick.
    p = B(1.892, 1.077 * side, -.051)
    t.box('trim', p, X, AFT, .484, .25, .058)
    t.box('graphite', B(1.978, side * 1.061, -.019), X, AFT, .303, .04, .010)
    t.box('gap', B(1.978, side * 1.061, -.013), X, AFT, .275, .029, .005)
    for j in range(3):
        t.rod('trim', B(1.799 + j * .009, side * .879, -.016),
              B(1.799 + j * .009, side * 1.172, -.016), .003, 6)
