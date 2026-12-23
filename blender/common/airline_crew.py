"""Airline pilots in shirt sleeves around the hands, arms and shoes of the crew kit (crew_kit.py): white shirt with epaulettes, tie, dark
trousers, harness, watch, and for the one beside the camera a head. All in the kit's material, colour per vertex: the crew is one draw.

One small grey weave (cloth.py) lies over all cloth, multiplied by the colour per vertex; skin, straps and shoes sit on a plain spot of
it. The kit's uniform jacket gives the sleeves with their folds; shirt_sleeve() takes the gold rings off and colours the cloth.
Used by flightcrew.py of the A320neo and the 737, which place the hands and the seats. Blender axes, metres, world space."""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'aircraft', 'a320neo'))
import geo                                  # (mesh helpers, kept with the A320)

UPPER, FORE = 0.300, 0.280                  # a tall pilot (the kit's 0.28 / 0.27, stretched along the bone)
THIGH, SHIN = 0.460, 0.440
SHOULDER = (0.186, 0.452)                   # beside the middle, above the hip
BACK = math.radians(10)                     # trunk against the backrest
UP, FW, X = Vector((0, -math.sin(BACK), math.cos(BACK))), Vector((0, math.cos(BACK), math.sin(BACK))), Vector((1, 0, 0))

TROUSERS, SHIRT, TIE, BELT, STEEL, DARK, GOLD = '#2b303b', '#adb5be', '#18233f', '#24272c', '#9a9ea1', '#0b0c0f', '#a5823a'
CLOTH = {TROUSERS: .110, SHIRT: .068, TIE: .055}      # size of the weave's tile (metres) per colour
WEAVE = .80                                 # mean of ck_cloth.png (linear): the colours are divided by it
PLAIN = (8 / 512, 1 - 8 / 512)              # its plain spot
SKIN, LIP, HAIR, LENS = '#bd8c6b', '#a0674f', '#231b16', '#090b0e'

#        height  half width  half depth  shift ahead
TRUNK = ((-0.10, 0.150, 0.100, 0.000), (0.00, 0.176, 0.122, 0.000), (0.12, 0.164, 0.120, 0.004), (0.25, 0.172, 0.122, 0.008), (0.36, 0.188, 0.118, 0.006),
         (0.43, 0.206, 0.102, 0.002), (0.475, 0.192, 0.086, -0.002), (0.510, 0.134, 0.072, -0.002), (0.535, 0.076, 0.062, 0.002), (0.548, 0.066, 0.058, 0.004))
CAPTAIN = TRUNK[:5] + ((0.43, 0.206, 0.102, 0.002), (0.458, 0.190, 0.088, -0.008), (0.483, 0.160, 0.070, -0.024), (0.503, 0.118, 0.050, -0.044), (0.516, 0.070, 0.030, -0.062),
                       (0.523, 0.020, 0.010, -0.074))
#       above the chin, half width, front, back
HEAD = ((-0.004, 0.020, 0.058, 0.030), (0.000, 0.029, 0.075, 0.008), (0.012, 0.041, 0.084, -0.008), (0.030, 0.050, 0.085, -0.025), (0.048, 0.056, 0.086, -0.048),
        (0.064, 0.060, 0.086, -0.064), (0.080, 0.064, 0.084, -0.079), (0.096, 0.067, 0.083, -0.089), (0.113, 0.070, 0.080, -0.095), (0.128, 0.072, 0.082, -0.099),
        (0.143, 0.074, 0.088, -0.101), (0.163, 0.075, 0.088, -0.101), (0.184, 0.073, 0.083, -0.097), (0.204, 0.066, 0.070, -0.086), (0.219, 0.052, 0.050, -0.066),
        (0.230, 0.032, 0.026, -0.040), (0.234, 0.010, 0.000, -0.014))


SLOPE = 0.468                               # height at which the captain's chest begins to run back


def curve(x, y):
    """Smooth curve through the points that keeps their rises and falls (monotone cubic, Fritsch-Carlson)."""
    x, y = np.array(x, float), np.array(y, float)
    h, s = np.diff(x), np.diff(y) / np.diff(x)
    m = np.r_[s[0], np.zeros(len(x) - 2), s[-1]]
    for i in range(1, len(x) - 1):
        if s[i - 1] * s[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / s[i - 1] + b / s[i])

    def at(v):
        v = min(max(v, x[0]), x[-1])
        i = min(max(int(np.searchsorted(x, v)) - 1, 0), len(h) - 1)
        u = (v - x[i]) / h[i]
        return float(y[i] * (1 + 2 * u) * (1 - u) ** 2 + y[i + 1] * u * u * (3 - 2 * u) + h[i] * u * (1 - u) * (m[i] * (1 - u) - m[i + 1] * u))
    return at


def linear(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c), 1.0)


def folds(seed, places):
    """Folds of cloth: short ridges across a limb, a little askew. places: (where, spread, count, height, length, width) with lengths in
    turns and metres. -> height(turn, way)"""
    rng = np.random.default_rng(seed)
    ridges = [(rng.random(), at + (rng.random() - .5) * 2 * spread, (rng.random() - .5) * .20, height * (.55 + .75 * rng.random()) * (-1 if rng.random() < .3 else 1),
               length * (.6 + .8 * rng.random()), wide * (.7 + .7 * rng.random())) for at, spread, count, height, length, wide in places for _ in range(count)]

    def at(u, s):
        h = 0.0
        for u0, s0, tilt, high, l, w in ridges:
            du = u - u0 - round(u - u0)
            h += high * math.exp(-(du / l) ** 2 - ((s - s0 - du * tilt) / w) ** 2)
        return h
    return at


def weave(o, tile=None, faces=None, limb=False):
    """Texture coordinates for the weave. Without `tile` everything sits on the plain spot; faces: which faces are cloth; limb: wrapped
    around the local y axis, else from the side that each face looks to."""
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    lay = me.uv_layers.new(name='UVMap')
    uv = np.tile(np.array(PLAIN, np.float32), (len(me.loops), 1))
    if tile:
        for f in me.polygons:
            if faces is not None and not faces[f.index]:
                continue
            c, n = f.center, f.normal
            for l in f.loop_indices:
                p = me.vertices[me.loops[l].vertex_index].co
                if limb:
                    turn = math.atan2(p.x, p.z)
                    turn += 2 * math.pi * round((math.atan2(c.x, c.z) - turn) / (2 * math.pi))
                    uv[l] = turn * max(round(2 * math.pi * .05 / tile), 1) / (2 * math.pi), p.y / tile
                else:
                    k = max(range(3), key=lambda i: abs(n[i]))
                    uv[l] = p[(1, 0, 0)[k]] / tile, p[(2, 2, 1)[k]] / tile
    lay.data.foreach_set('uv', uv.ravel())


def corner_colours(me):
    lay = me.color_attributes[0]
    c = np.zeros(len(lay.data) * 4, np.float32)
    lay.data.foreach_get('color', c)
    return lay, c.reshape(-1, 4)


def shirt_sleeve(o, colour=SHIRT, creases=None):
    """The kit's jacket sleeve or trouser leg in another cloth: gold rings off, the light on the folds stronger, weave on the cloth."""
    import bmesh
    me = o.data
    lay, c = corner_colours(me)
    if lay.domain == 'CORNER':
        first = np.array([f.loop_start for f in me.polygons])
        gold = (c[first, 0] > .2) & (c[first, 2] < .5 * c[first, 0]) & (c[first, 1] > .55 * c[first, 0])
        if gold.any():
            bm = bmesh.new()
            bm.from_mesh(me)
            bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(gold)[0]], context='FACES')
            bm.to_mesh(me)
            bm.free()
            lay, c = corner_colours(me)
    light = c[:, :3] @ np.array([.2126, .7152, .0722])
    navy = (c[:, 2] > 1.3 * c[:, 0]) & (light < .06) & (light > .004)
    mean = float(np.median(light[navy]))
    c[navy, :3] = np.array(linear(colour)[:3]) * (np.clip((light[navy] / mean) ** 1.5, .55, 1.12) * .93)[:, None]
    if creases:                                         # more folds than the stiff jacket has, and their light and shade
        at = np.array([l.vertex_index for l in me.loops])
        soft = np.zeros(len(me.vertices), bool)
        soft[at[navy]] = True
        fold = folds(*creases)
        high = np.zeros(len(me.vertices))
        for v in me.vertices:
            if soft[v.index]:
                r = math.hypot(v.co.x, v.co.z)
                high[v.index] = f = fold(math.atan2(v.co.x, v.co.z) / (2 * math.pi), v.co.y)
                if r > .03:
                    v.co.x *= 1 + f / r
                    v.co.z *= 1 + f / r
        c[navy, :3] *= np.clip(.96 + high[at[navy]] * 62, .50, 1.18)[:, None]
        me.update()
    lay.data.foreach_set('color', c.ravel())
    faces = np.array([bool(navy[f.loop_start]) for f in me.polygons])
    weave(o, CLOTH[colour], faces, limb=True)


def wrist_watch(hand, wrist, elbow):
    """Steel watch on the wrist, between cuff and hand, turning with the hand."""
    M = hand.matrix_world
    ahead = (wrist - elbow).normalized()
    at = wrist + ahead * .016
    co = [M @ v.co for v in hand.data.vertices]
    apart = lambda p: ((p - at) - ahead * (p - at).dot(ahead)).length
    near = [p for p in co if abs((p - at).dot(ahead)) < .007 and apart(p) < .034]
    if len(near) < 6:
        print('crew: no wrist for the watch')
        return hand
    top = Vector((0, 0, 1)) - ahead * ahead.z
    top.normalize()
    side = top.cross(ahead)
    X_, Z_ = [p.dot(side) for p in near], [p.dot(top) for p in near]
    c = at + side * ((min(X_) + max(X_)) / 2 - at.dot(side)) + top * ((min(Z_) + max(Z_)) / 2 - at.dot(top))
    a, b = (max(X_) - min(X_)) / 2 + .0012, (max(Z_) - min(Z_)) / 2 + .0012
    ring = lambda w, k: [c + ahead * w + side * ((a + k) * math.cos(t)) + top * ((b + k) * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 24, endpoint=False)]
    parts = [(geo.grid_mesh('strap', np.array([ring(-.0085, 0), ring(-.0075, .0018), ring(.0075, .0018), ring(.0085, 0)]), closed=True), STEEL)]
    q = c + top * (b + .0036)                                  # (the back of the hand rises behind it: the case stands clear of the skin)
    for h0, h1, r0, r1, colour in ((0, .0062, .0195, .0190, STEEL), (.0062, .0082, .0190, .0172, '#c4c7c8'), (.0080, .0084, .0165, .0163, '#0e1420')):
        parts.append((geo.cylinder('case', tuple(q + top * h0), tuple(q + top * h1), r0, r1, n=20), colour))
    face = q + top * .0088
    for k in range(12):
        t = k * math.pi / 6
        d = ahead * math.cos(t) + side * math.sin(t)
        parts.append((geo.box('mark', tuple(face + d * .0130), (.0011, .0032, .0004), rot=np.stack([np.array(d.cross(top)), np.array(d), np.array(top)], 1)), '#d8dcdc'))
    for t, l in ((.9, .0085), (5.2, .0120)):
        d = ahead * math.cos(t) + side * math.sin(t)
        parts.append((geo.box('hand', tuple(face + d * l / 2), (.0012, l, .0005), rot=np.stack([np.array(d.cross(top)), np.array(d), np.array(top)], 1)), '#e6e9e8'))
    parts.append((geo.cylinder('crown', tuple(q + side * .019 + top * .003), tuple(q + side * .0225 + top * .003), .0026, .0026, n=8), STEEL))
    name, parent, matrix, like = hand.name, hand.parent, hand.matrix_basis.copy(), hand.data
    back = M.inverted()
    for o, colour in parts:
        me = o.data
        me.transform(back @ o.matrix_world)
        o.matrix_world = M
        me.materials.clear()
        me.materials.append(like.materials[0])
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        while me.color_attributes:
            me.color_attributes.remove(me.color_attributes[0])
        ref = like.color_attributes[0]
        lay = me.color_attributes.new(ref.name, ref.data_type, ref.domain)
        lay.data.foreach_set('color', np.tile(np.array(linear(colour), np.float32), (len(lay.data), 1)).ravel())
        if o.parent is not hand.parent:
            o.parent = None
    bpy.ops.object.select_all(action='DESELECT')
    for o in [o for o, _ in parts] + [hand]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = hand
    bpy.ops.object.join()
    assert hand.name == name and hand.parent is parent, 'the watch must not rename the hand'
    return hand


def loose_grip(control, tag, at):
    """The hand turns about what it holds: grip_<tag> at the grip, below the moving `control`, carries hand_<tag> and wrist_<tag>. The game
    turns it against the lever, else a hand that lay on the lever at idle is bent back into its cuff at full power."""
    grip = bpy.data.objects.new('grip_' + tag, None)
    (control.users_collection or [bpy.context.scene.collection])[0].objects.link(grip)
    grip.matrix_world = Matrix.Translation(at)
    geo.parent_keep(grip, control)
    bpy.context.view_layer.update()
    for name in ('hand_', 'wrist_'):
        geo.parent_keep(bpy.data.objects[name + tag], grip)
    bpy.context.view_layer.update()


def reach(shoulder, wrist, pole, upper=UPPER, fore=FORE):
    """Middle joint of a limb with fixed lengths. Too far away: the shoulder comes along. -> shoulder, joint"""
    way = wrist - shoulder
    far = 0.985 * (upper + fore)
    if way.length > far:
        shoulder = wrist - way.normalized() * far
        way = wrist - shoulder
    d = way.length
    u = way / d
    a = (upper ** 2 - fore ** 2 + d * d) / (2 * d)
    side = pole - u * pole.dot(u)
    return shoulder, shoulder + u * a + side.normalized() * math.sqrt(max(upper ** 2 - a * a, 0.0))


class Body:
    """Collects coloured parts of one pilot and joins them into a mesh in the kit's material."""

    def __init__(self, hip, eye, table):
        """hip: middle of the hips; eye: between the eyes (both world); table: TRUNK, or CAPTAIN for the one behind the camera."""
        self.hip, self.eye, self.obs, self.neck = Vector(hip), Vector(eye), [], table is TRUNK
        self.top = table[-1][0]
        self.width, self.depth, self.ahead = (curve([r[0] for r in table], [r[k] for r in table]) for k in (1, 2, 3))

    def add(self, o, colour, tile=None):
        o.data['paint'] = 0
        self.obs.append((o, colour, tile or (CLOTH.get(colour) if isinstance(colour, str) else None)))
        return o

    def at(self, h, x=0.0, d=0.0):
        return self.hip + UP * h + X * x + FW * d

    def skin(self, h, x, off=0.0):
        """Point on the front of the trunk."""
        rx, ry, df = self.width(h), self.depth(h), self.ahead(h)
        front = lambda x: df + ry * max(1 - (abs(x) / rx) ** 2.6, 0.0) ** (1 / 2.6)
        d = front(x)
        if not off:
            return self.at(h, x, d)
        up = (self.skin(h + 0.004, x * 0.98) - self.skin(h - 0.004, x * 0.98)).normalized()
        across = (X * 0.004 + FW * (front(x + 0.002) - front(x - 0.002))).normalized()
        n = across.cross(up)
        return self.at(h, x, d) + n * (off if n.dot(FW + UP) > 0 else -off)

    def cover(self, t, x, off=0.0):
        """Point on the trunk along the way of the cloth. Up to SLOPE t is the height; from there on the captain's chest runs back below
        the camera and t counts how far. off: above the surface."""
        if self.neck or t <= SLOPE - 1e-6:
            return self.skin(t, x, off)
        edge = lambda h: self.depth(h) * max(1 - (abs(x) / self.width(h)) ** 2.6, 0.0) ** (1 / 2.6)
        d = self.ahead(SLOPE) + edge(SLOPE) - (t - SLOPE)
        within = lambda h: abs(x) < self.width(h) and abs(d - self.ahead(h)) < edge(h)
        a, b = .40, self.top
        for h in np.linspace(self.top, .40, 60):
            if within(h):
                a = h
                break
            b = h
        for _ in range(18):
            a, b = ((a + b) / 2, b) if within((a + b) / 2) else (a, (a + b) / 2)
        p = self.at(a, x, d)
        if off:
            n = (self.cover(t, x + .003) - self.cover(t, x - .003)).cross(self.cover(t + .003, x) - self.cover(t - .003 if t - .003 > SLOPE else t, x)).normalized()
            p += n * (off if n.dot(UP) > 0 else -off)
        return p

    def ribbon(self, rows, colour, thick=0.0025):
        """Cloth or webbing along rows of (left, right) points, facing ahead, with a rim."""
        P = np.array([[l + (r - l) * k + FW * t for k, t in ((0, -thick), (0.06, 0), (0.5, thick * .3), (0.94, 0), (1, -thick))] for l, r in rows])
        o = geo.grid_mesh('ribbon', P, closed=False, auto_orient=False)
        o.data.update()
        n = np.zeros(len(o.data.polygons) * 3)
        o.data.polygons.foreach_get('normal', n)
        if n.reshape(-1, 3).sum(0) @ np.array(FW + UP) < 0:
            geo.flip_normals(o)
        return self.add(o, colour)

    def cloth(self, rows, colour, off, thick=0.0025, n=7, tail=()):
        """Cloth lying on the trunk: rows of (t left, x left, t right, x right) for cover(), `off` above it, with a rim. tail: rows of n + 2
        points that follow."""
        k = np.r_[0, np.linspace(0, 1, n), 1]
        d = np.r_[off - thick, np.full(n, off), off - thick]
        P = np.array([[self.cover(hl + (hr - hl) * u, xl + (xr - xl) * u, w) for u, w in zip(k, d)] for hl, xl, hr, xr in rows] + [list(r) for r in tail])
        o = geo.grid_mesh('cloth', P, closed=False, auto_orient=False)
        o.data.update()
        v = np.zeros(len(o.data.polygons) * 3)
        o.data.polygons.foreach_get('normal', v)
        if v.reshape(-1, 3).sum(0) @ np.array(FW + UP * .5) < 0:
            geo.flip_normals(o)
        return self.add(o, colour)

    def trunk(self):
        """Shirt with its folds, tucked into the trousers; tie with a clip; epaulettes on the shoulders."""
        levels = np.r_[np.linspace(-.10, .40, 14 if self.neck else 27), np.linspace(.415, self.top, 17 if self.neck else 23)].round(4)
        a = np.linspace(0, 2 * math.pi, 56, endpoint=False)
        q = (np.abs(np.cos(a)) ** 2.6 + np.abs(np.sin(a)) ** 2.6) ** (-1 / 2.6)
        fold = folds(12 if self.neck else 9, ((.075, .045, 26, .0060, .055, .013), (.20, .09, 16, .0036, .07, .017), (.36, .06, 14, .0034, .06, .016)))
        rings, colours = [], []
        cloth, legs, belt = (np.array(linear(c)[:3]) for c in (SHIRT, TROUSERS, DARK))
        for h in levels:
            rx, ry, df = self.width(h), self.depth(h), self.ahead(h)
            row = []
            for t, k in zip(a, q):
                f = fold(t / (2 * math.pi), h) * float(geo.smoothstep(.030, .055, h)) * float(geo.smoothstep(.46, .40, h))
                puff = .006 * float(geo.smoothstep(.030, .050, h)) * float(geo.smoothstep(.20, .06, h))        # (the shirt hangs over the belt a little)
                row.append(self.at(h, (rx + f + puff) * math.cos(t) * k, df + (ry + f + puff) * math.sin(t) * k))
                shade = min(max(.94 + f * 60, .52), 1.14)
                colours.append(tuple(cloth * shade) if h > .040 else tuple(belt) if h > .005 else tuple(legs))
            rings.append(row)
        body = geo.grid_mesh('trunk', np.array(rings), closed=True, cap0=True, cap1=not self.neck)
        self.add(body, colours + [tuple(cloth)] * (len(body.data.vertices) - len(colours)), tile=CLOTH[SHIRT])
        half = lambda h: .015 + .013 * (.53 - min(h, .53)) / .36
        hs = np.r_[.17, levels[(levels > .175) & (levels < .538)], .540] if self.neck else np.r_[.17, levels[(levels > .175) & (levels < SLOPE)], np.linspace(SLOPE, SLOPE + .158, 24)]
        self.cloth([(h, -half(h), h, half(h)) for h in (hs[:-1] if self.neck else hs)], TIE, .0066, .004, 5)
        clip = self.skin(.315, 0, .0085)
        self.add(geo.box('clip', tuple(clip), (.048, .0035, .006)), GOLD)
        if self.neck:
            self.add(geo.superellipsoid('knot', self.skin(.528, 0, .006), (.036, .020, .030), n=(3, 3), seg=(12, 8)), TIE)
        # heads of the sleeves: the upper arms turn inside them (their own caps are cut off in build)
        for s in (-1, 1):
            ball = geo.superellipsoid('shoulder', self.at(SHOULDER[1], s * SHOULDER[0]), (.142, .150, .146), n=(2.1, 2.1), seg=(36, 24))
            middle, pull = self.at(SHOULDER[1], s * SHOULDER[0]), folds(60 + s, ((.030, .05, 15, .0042, .10, .011),))
            tones = []
            for v in ball.data.vertices:                              # (creases run from the seam down the arm)
                d = Vector(v.co) - middle
                f = pull(math.atan2(d.y, d.z) / (2 * math.pi), s * d.x) * float(geo.smoothstep(.070, .050, abs(d.x)))
                v.co = middle + d * (1 + f / .073)
                tones.append(tuple(np.array(linear(SHIRT)[:3]) * min(max(.95 + f * 62, .52), 1.14)))
            self.add(ball, tones, tile=CLOTH[SHIRT])

            shirt = BVHTree.FromPolygons([body.matrix_world @ v.co for v in body.data.vertices] + [ball.matrix_world @ v.co for v in ball.data.vertices],
                                         [tuple(p.vertices) for p in body.data.polygons] + [tuple(i + len(body.data.vertices) for i in p.vertices) for p in ball.data.polygons])

            def out(x, t):                                            # how far the shirt, creases and all, stands off the middle of the arm
                k = max(1 - (abs(x) / .071) ** 2.1, 0) ** (1 / 2.1)
                way = UP * math.cos(t) + FW * math.sin(t)
                hit = shirt.ray_cast(self.at(SHOULDER[1], s * (SHOULDER[0] + x)) + way * .16, -way, .16)
                return max(.16 - hit[3] if hit[0] else 0, .074 * k)

            def on(x, t, off, wide=0.0):                              # point above it, t radians off the top; wide: clear of the creases beside it too
                k = max(out(x + a, t + b) for a in (-wide, 0, wide) for b in (-wide * 11, 0, wide * 11)) if wide else out(x, t)
                return self.at(SHOULDER[1] + (k + off) * math.cos(t), s * (SHOULDER[0] + x), (k + off) * math.sin(t))
            ring = [on(-.012 + .016 * math.cos(t), t, .0008) for t in np.linspace(0, 2 * math.pi, 41)]                      # seam of the sleeve
            self.add(geo.tube('seam', [tuple(p) for p in ring], .0014, n=4, caps=False), '#8c949c')
            # epaulette: dark cloth from the seam towards the neck, one gold bar more for the captain
            def slab(x0, x1, half, low, high, colour, n=4):
                xs = np.linspace(x0, x1, n)
                rows = [[on(x, t, o, .005) for t, o in ((-half, low), *((half * k, high + .0008 * (1 - k * k)) for k in (-.96, -.64, -.32, 0, .32, .64, .96)), (half, low))] for x in xs]
                o = geo.grid_mesh('epaulette', np.array(rows), closed=True, cap0=True, cap1=True)
                self.add(o, colour)
            slab(-.062, .030, .32, -.006, .0036, '#151a28', 13)
            for k in range(3 if self.neck else 4):
                slab(.018 - .0130 * k, .0108 - .0130 * k, .31, .0015, .0056, GOLD, 3)
            b = on(-.050, 0, .0056, .005)
            self.add(geo.superellipsoid('button', b, (.010, .010, .005), n=(2, 2), seg=(10, 6)), GOLD)
        if self.neck:
            self.collar()
        self.harness()

    def elbow(self, at, *sleeves):
        """Round of cloth over the bend of an arm that never moves: the ends of its two sleeves cut through each other there."""
        near = sorted(math.hypot(v.co.x, v.co.z) for o in sleeves for v in o.data.vertices if abs(v.co.y) < .020)      # (a limb runs along its y from the elbow)
        r = min(max(near[int(len(near) * .85)] + .002, .045), .070) if near else .055
        print('crew: elbow %.3f' % r)
        ball = geo.superellipsoid('elbow', at, (2 * r,) * 3, n=(2, 2), seg=(28, 18))
        pull, tones = folds(41, ((.030, .05, 12, .0036, .12, .011),)), []
        for v in ball.data.vertices:
            d = Vector(v.co) - at
            f = pull(math.atan2(d.y, d.z) / (2 * math.pi), d.x)
            v.co = at + d * (1 + f / r)
            tones.append(tuple(np.array(linear(SHIRT)[:3]) * min(max(.95 + f * 62, .52), 1.14)))
        self.add(ball, tones, tile=CLOTH[SHIRT])

    def collar(self):
        """Shirt collar, folded over the tie."""
        rows = []
        for t in np.radians(np.linspace(78, -258, 37)):
            low = float(geo.smoothstep(.2, 1.0, math.sin(t)))         # (the points of the collar come down beside the knot)
            rows.append([self.at(h - low * k, x * math.cos(t), .003 + y * math.sin(t)) for h, k, x, y in (
                (.530, 0, .0660, .0610), (.553, .010, .0680, .0630), (.5570, .011, .0705, .0655), (.5545, .012, .0745, .0690), (.541, .022, .0805, .0745), (.528, .034, .0850, .0780),
                (.526, .032, .0820, .0750))])
        self.add(geo.grid_mesh('shirt collar', np.array(rows), closed=True, cap0=True, cap1=True), SHIRT)

    def harness(self):
        """Five-point harness: shoulder straps, lap belts, rotary buckle."""
        for s in (-1, 1):
            if self.neck:
                hh, xx = (.515, .48, .42, .34, .24, .155), (.070, .076, .084, .078, .056, .026)
                side = curve(hh[::-1], xx[::-1])
                self.cloth([(h, s * side(h) - .021, h, s * side(h) + .021) for h in np.linspace(hh[0], hh[-1], 22)], BELT, .0115, .003, 4)
                over = (self.at(.512, s * .070, -.088), self.at(.556, s * .074, -.045), self.at(.570, s * .078, .000), self.at(.566, s * .077, .040), self.at(.547, s * .074, .068))
                edges = []
                for d in (-.021, .021):                               # (each edge runs into the corner of the strap in front)
                    way = [p + X * d for p in over] + [self.skin(hh[0], s * xx[0] + d, .0115)]
                    path = [curve(range(len(way)), [p[k] for p in way]) for k in range(3)]
                    edges.append([Vector([f(u) for f in path]) for u in np.linspace(0, len(way) - 1, 21)])
                self.ribbon(list(zip(*edges)), BELT)
            else:                                                     # one length over the chest and down behind the shoulder
                side = curve((.155, .24, .34, .42, SLOPE, .62), (.026, .056, .082, .096, .099, .096))
                ts = np.r_[np.linspace(.155, SLOPE - .008, 20), np.linspace(SLOPE, SLOPE + .125, 18)]
                x = s * side(ts[-1])
                tail = [[self.at(h, x + e, d) for e in np.r_[-.021, np.linspace(-.021, .021, 4), .021]] for h, d in ((.45, -.104), (.38, -.128), (.28, -.136))]
                self.cloth([(t, s * side(t) - .021, t, s * side(t) + .021) for t in ts], BELT, .0115, .003, 4, tail)
            self.cloth([(h - .021, s * x, h + .021, s * x) for h, x in ((.045, .172), (.052, .158), (.060, .140), (.070, .115), (.080, .090), (.088, .060), (.095, .030))], BELT, .0125, .003, 4)
        b = self.skin(.105, 0, .012)
        self.add(geo.cylinder('buckle', tuple(b), tuple(b + FW * .014), .030, .027, n=18), STEEL)
        self.add(geo.cylinder('buckle2', tuple(b + FW * .014), tuple(b + FW * .018), .016, .014, n=12), DARK)

    def leg(self, hip, knee):
        """Trousers in one piece from the hip over the bend of the knee into the shin, with a pressed crease. (The kit's thigh ends in a knee
        with too few faces for a place right below the camera, and cloth laid over it leaves a ragged edge.)"""
        k = (knee - hip).length / 0.43                          # (the kit's thigh, stretched along the bone)
        turn = Matrix.Translation(hip) @ Vector((0, 1, 0)).rotation_difference(knee - hip).to_matrix().to_4x4()
        a = np.sort(np.r_[np.linspace(0, 2 * math.pi, 26, endpoint=False), -.11, .11, -.05, .05])
        crease = .0024 * np.exp(-(np.minimum(np.abs(a), 2 * math.pi - np.abs(a)) / .07) ** 2)
        fold = folds(31 if knee.x < self.hip.x else 47, ((.05, .06, 15, .0085, .13, .015), (.20, .09, 14, .0056, .15, .017), (.375, .06, 17, .0074, .12, .014), (.50, .03, 8, .0045, .12, .013)))
        rings, colours, cloth = [], [], np.array(linear(TROUSERS)[:3])

        def ring(way, y, z, out, r, wide, high):
            row = []
            for t, c in zip(a, crease):
                f = fold(t / (2 * math.pi), way) * (.25 + .75 * max(math.cos(t * .62), 0))              # (flat where the leg lies on the cushion)
                row.append(turn @ Vector(np.array((0, y, z)) + out * ((r * high + c + f) * math.cos(t)) + np.array(((r * wide + f) * math.sin(t), 0, 0))))
                colours.append(tuple(cloth * min(max(.92 + f * 88 + c * 60, .42), 1.62)))
            rings.append(row)
        n = 11 if self.neck else 25
        for u in np.linspace(0, 1, n)[:-1]:
            ring(.41 * u, .41 * k * u, .009 * (1 - u ** 3), np.array((0, 0, 1)), .0772, 1.29 - .305 * u, 1.05 - .05 * u)
        for t in np.linspace(0, 1.62, 11 if self.neck else 13):
            r = .0772 - .012 * float(geo.smoothstep(1.1, 1.62, t))
            out = np.array((0, math.sin(t) * k, math.cos(t)))
            c = np.array((0, .41 * k, -.075)) + .075 * out
            ring(.41 + .075 * t, c[1], c[2], out, r, .985, 1)
        o = geo.grid_mesh('leg', np.array(rings), closed=True)
        self.add(o, colours, tile=CLOTH[TROUSERS])

    def head(self):
        """Head with short hair, sunglasses and a headset; the eyes where the captain's are."""
        o0 = self.eye + Vector((0, -.078, -.118))
        P = lambda x, y, h: o0 + Vector((x, y, h))
        a = np.linspace(0, 2 * math.pi, 30, endpoint=False)
        ca, sa = np.cos(a), np.sin(a)
        q = (np.abs(ca) ** 2.3 + np.abs(sa) ** 2.3) ** (-1 / 2.3)
        H = np.array(HEAD)
        hs = np.r_[H[:9, 0], np.linspace(.120, .204, 9), H[14:, 0]]
        rings, hair = [], []
        for h in hs:
            rx, yf, yb = (np.interp(h, H[:, 0], H[:, k]) for k in (1, 2, 3))
            c, ry = (yf + yb) / 2, (yf - yb) / 2
            row = []
            for u, v in zip(ca * q, sa * q):
                x, y = rx * u, c + ry * v
                hh = h > .180 or (y < .034 and h > .128) or (y < .012 and h > .085) or (y < -.030 and h > .045) or (y < -.055 and h > .028)
                k = 1.065 if hh else 1.0
                row.append(P(x * k, c + ry * v * k, h * (1.02 if hh and h > .18 else 1)))
                hair.append(hh)
            rings.append(row)
        skull = geo.grid_mesh('head', np.array(rings), closed=True, cap0=True, cap1=True)
        self.add(skull, [HAIR if h else SKIN for h in hair])
        E = lambda c, size, colour, seg=(14, 10), n=(2.2, 2.2): self.add(geo.superellipsoid('e', P(*c), size, n=n, seg=seg), colour)
        nose = [(P(0, .081, .127), .011, .010), (P(0, .088, .110), .017, .018), (P(0, .093, .096), .026, .026), (P(0, .092, .088), .028, .022), (P(0, .086, .083), .018, .010)]
        self.add(geo.grid_mesh('nose', np.array([[c + X * (w / 2 * u) + Vector((0, d / 2 * v, 0)) for u, v in zip(ca[::3], sa[::3])] for c, w, d in nose]), closed=True,
                               cap0=True, cap1=True), SKIN)
        E((0, .0835, .0545), (.044, .012, .012), LIP, (12, 6))
        for s in (-1, 1):
            E((s * .031, .0835, .1185), (.053, .014, .040), LENS, (16, 8), (2.6, 3))
            self.add(geo.tube('temple', [tuple(P(s * .055, .076, .124)), tuple(P(s * .073, .040, .124)), tuple(P(s * .077, -.010, .120))], .0017, n=5), LENS)
            E((s * .083, -.006, .110), (.030, .060, .076), DARK, (18, 12), (2.6, 2.4))
            E((s * .097, -.006, .110), (.012, .040, .050), STEEL, (14, 6), (2.6, 2.4))
        self.add(geo.tube('bridge', [tuple(P(-.010, .090, .125)), tuple(P(.010, .090, .125))], .0016, n=5), LENS)
        band = [P(.090 * math.cos(t), -.008, .115 + .137 * math.sin(t)) for t in np.linspace(.10, math.pi - .10, 21)]
        self.add(geo.tube('band', [tuple(p) for p in band], .0075, n=6), DARK)
        self.add(geo.tube('boom', [tuple(P(*p)) for p in ((-.086, .018, .092), (-.080, .060, .066), (-.052, .098, .050), (-.018, .108, .046))], .0026, n=5, bend=4), DARK)
        E((-.014, .108, .046), (.026, .016, .015), DARK, (10, 6))
        self.add(geo.tube('neck', [tuple(self.at(.515, 0, .004)), tuple(P(0, -.022, .010)), tuple(P(0, -.020, .050))], [.058, .053, .050], n=16), SKIN)

    def join(self, name, parent, like):
        ref = like.color_attributes[0]
        for o, colour, tile in self.obs:
            me = o.data
            me.materials.clear()
            me.materials.append(like.materials[0])
            weave(o, tile)
            lay = me.color_attributes.new('Color', ref.data_type, 'POINT')
            if isinstance(colour, str):
                cols = np.tile(np.array(linear(colour), np.float32), (len(me.vertices), 1))
            else:
                cols = np.array([linear(c) if isinstance(c, str) else (*c, 1.0) for c in colour] + [linear(HAIR)] * (len(me.vertices) - len(colour)), np.float32)
            lay.data.foreach_set('color', cols.ravel())
        ob = geo.join([o for o, *_ in self.obs], name)
        ob.data.name = name
        geo.parent_keep(ob, parent)
        return ob


def open_end(arm, length):
    """The kit closes the upper arm with a coarse cap; here it ends in the head of the sleeve that Body.trunk made."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(arm.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > length * 1.03], context='VERTS')
    for v in bm.verts:                                  # (a little slimmer towards the shoulder, to fit into it)
        k = 1 - 0.10 * min(max(v.co.y / length, 0), 1)
        v.co.x *= k
        v.co.z *= k
    bm.to_mesh(arm.data)
    bm.free()


def woven(mat, image):
    """The kit's material with the weave multiplied into the colour per vertex."""
    tree = mat.node_tree
    if tree.nodes.get('weave'):
        return
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    paint = next(n for n in tree.nodes if n.type == 'VERTEX_COLOR')
    cloth, mix = tree.nodes.new('ShaderNodeTexImage'), tree.nodes.new('ShaderNodeMix')
    cloth.name = 'weave'
    cloth.image = bpy.data.images.load(image, check_existing=True)
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs[0].default_value = 1.0
    tree.links.new(cloth.outputs['Color'], mix.inputs[6])
    tree.links.new(paint.outputs['Color'], mix.inputs[7])
    tree.links.new(mix.outputs[2], shader.inputs['Base Color'])


def lift(objects):
    """The weave darkens the colours by its mean: divide it out."""
    for o in objects:
        lay, c = corner_colours(o.data)
        c[:, :3] = np.clip(c[:, :3] / WEAVE, 0, 1)
        lay.data.foreach_set('color', c.ravel())
