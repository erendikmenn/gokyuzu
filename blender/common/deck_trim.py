"""Mouldings, brackets and fasteners of a flight deck as coloured polygons: Trim collects them per colour, the aircraft turns the layers into
one vertex-coloured mesh, so any amount of detail stays one draw call. Blender axes: x right, y ahead, z up, metres."""
import math

import numpy as np

X, AFT, Z = np.array([1., 0, 0]), np.array([0, -1., 0]), np.array([0, 0, 1.])


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


# Linear colours, exported as one sRGB vertex stream by moulded_controls.
COLOURS = {
    'gap': (.005, .006, .008), 'seal': (.011, .013, .016),
    'charcoal': (.022, .025, .030), 'graphite': (.040, .046, .056),
    'trim': (.070, .080, .092), 'paint': (.122, .137, .154),
    'edge': (.215, .232, .250), 'silver': (.36, .372, .38),
    'ivory': (.74, .75, .72), 'red': (.56, .023, .014),
    'lining': (.30, .30, .285), 'yellow': (.62, .40, .035), 'orange': (.55, .17, .030), 'brass': (.42, .29, .11), 'kraft': (.33, .20, .105),
}


class Trim:
    def __init__(self, accumulator):
        self.layers = {k: accumulator() for k in COLOURS}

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

    def stud(self, c, u, n, radius=.004, paint='silver'):
        """Domed fastener in a dark ring: eight times lighter than screw(), for rows of them."""
        v = unit(np.cross(u, n))
        phi = np.arange(6) * math.pi / 3 + 7 * c[2]
        ring = np.outer(np.cos(phi), u) + np.outer(np.sin(phi), v)
        self.face('gap', c + .0004 * n + ring * radius * 1.45, n)
        low, top = c + .0005 * n + ring * radius, c + .0022 * n + ring * radius * .62
        for i in range(6):
            q = [low[i - 1], low[i], top[i], top[i - 1]]
            self.face('edge' if i % 2 else paint, q, np.mean(q, 0) - c)
        self.face(paint, top, n)


def post(t, edges, centre, room=None):
    """Channel between two glazing seals. The real outline bends with the glass. room: a point inside, when the post does not look aft."""
    a, b = edges
    middle = (a + b) / 2
    across = np.array([unit(q) for q in b - a])
    up = np.gradient(middle, axis=0)
    normals = np.array([unit(q) for q in np.cross(across, up)])
    normals[normals[:, 1] > 0 if room is None else ((np.asarray(room) - middle) * normals).sum(1) < 0] *= -1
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
    wide = np.linalg.norm(b - a, axis=1)
    if wide.mean() > .07:                                   # raised cable cover down the middle, bright along its worn edges
        t.sweep(('gap', 'edge', 'trim', 'trim', 'edge', 'gap'), np.stack([trace(x, z) for x, z in
                ((.385, .0185), (.390, .0232), (.402, .0250), (.598, .0250), (.610, .0232), (.615, .0185))], axis=1), 'graphite')
        for k in range(1, len(a) - 1, 2):
            for x in (.31, .69):
                t.stud(trace(x, .019)[k], across[k], normals[k], .0034)
        for k in range(2, len(a) - 1, 4):
            t.screw(middle[k] + normals[k] * .025, across[k], unit(np.cross(across[k], normals[k])), .0036)
    else:
        for k in range(1, len(a), 2):
            t.stud(middle[k] + normals[k] * .019, across[k], normals[k], .0036)
    for k in (1, 6, len(a) - 2):
        u, n = across[k], normals[k]
        v = unit(np.cross(u, n))
        w = wide[k] * .72
        t.box('gap', middle[k] + n * .020, u, v, w + .004, .030, .008)
        t.box('graphite', middle[k] + n * .022, u, v, w, .026, .012, 'trim')
        t.box('edge', middle[k] + n * .0275, u, v, w - .004, .0016, .0016)
        for x in (-.40, .40):
            t.stud(middle[k] + n * .028 + u * w * x, u, n, .0034)
