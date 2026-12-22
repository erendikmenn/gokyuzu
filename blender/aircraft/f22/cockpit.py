"""F-22A cockpit (Blender): detailed interior (root `interior`, cockpit GLB) + light stand-in (`interior_lite`, exterior
GLB).  Layout in cklayout.py; art atlas from textures.py (cockpit_art.png); the build bakes the art together with
ambient occlusion / soft interior light into one unique-UV texture (ckbake.py).

Visual references (Wikimedia Commons, U.S. public domain):
  Lockheed Martin F-22A Raptor cockpit — USAF, National Museum of the U.S. Air Force (2007)
  https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-22A_Raptor_cockpit.jpg
  F-22-raptor-16 — DoD / Air Combat Command
  https://commons.wikimedia.org/wiki/File:F-22-raptor-16.jpg
  F-22 cockpit close-up — Lisa Carroll / U.S. Air Force
  https://commons.wikimedia.org/wiki/File:F-22_cockpit_close-up.jpg

UV layer 'art' maps every face into the art atlas (planar projections for panels, colour patches elsewhere).
"""
import os
import json
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix

import geom as G
from geom import Y, lerp, smoothstep
import oml as O
import cklayout as L

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, '..', '..', '..', 'assets', 'aircraft', 'f22', 'src'))

EYE_W = Vector((L.EYE[0], Y(L.EYE[1]), L.EYE[2]))


def W(x, s, z):
    return Vector((x, Y(s), z))


def FP(facet, u, w, d=0.0):
    x, s, z = L.facet_point(facet, u, w, d)
    return W(x, s, z)


def FAX(facet):
    ex, ew, en = L.facet_axes(facet)
    f = lambda v: Vector((v[0], -v[1], v[2])).normalized()     # (x, s, z) -> world (x, y, z)
    return f(ex), f(ew), f(en)


# ------------------------------------------------------------------------------------------------ UV helpers
def uv_layer(bm):
    return bm.loops.layers.uv.get('art') or bm.loops.layers.uv.new('art')


def uv_planar(bm, faces, origin, ex, ey, Wm, Hm, region, flip_u=False, flip_v=False):
    """Project faces onto the plane (origin, ex, ey) covering Wm x Hm metres -> atlas region."""
    uv = uv_layer(bm)
    u0, v0, u1, v1 = L.region_uv(region)
    o, ex, ey = Vector(origin), Vector(ex), Vector(ey)
    for f in faces:
        for l in f.loops:
            p = l.vert.co - o
            a = min(1.0, max(0.0, p.dot(ex) / Wm))
            b = min(1.0, max(0.0, p.dot(ey) / Hm))
            if flip_u:
                a = 1 - a
            if flip_v:
                b = 1 - b
            l[uv].uv = (u0 + (u1 - u0) * a, v0 + (v1 - v0) * b)


def uv_patch(bm, faces, name):
    uv = uv_layer(bm)
    u0, v0, u1, v1 = L.region_uv('patch_' + name)
    c = ((u0 + u1) / 2, (v0 + v1) / 2)
    for f in faces:
        for l in f.loops:
            l[uv].uv = c


class Part:
    """Accumulates geometry with 'art' UVs; each add_* call assigns UVs to the newly created faces."""

    def __init__(self):
        self.bm = bmesh.new()
        uv_layer(self.bm)

    def new_faces(self, fn):
        fs = G.added(self.bm, lambda: fn(self.bm))
        for f in fs:
            f.normal_update()
        return fs

    def patch(self, fn, name):
        fs = self.new_faces(fn)
        uv_patch(self.bm, fs, name)
        return fs


def rbox(bm, center, size, rot=None, bevel=0.0, segs=1, mat=0):
    vs, fs = G.bm_box(bm, center, size, rot=rot, mat=mat)
    if bevel > 0:
        edges = list(dict.fromkeys(e for f in fs for e in f.edges))
        bmesh.ops.bevel(bm, geom=edges + vs, offset=bevel, segments=segs, affect='EDGES', profile=0.5)
    return fs


def frame_rot(ex, ey, ez):
    return Matrix((ex, ey, ez)).transposed()


def facet_box(bm, facet, u, w, su, sw, d0, d1, bevel=0, segs=1):
    """Box on a facet: centre (u, w), size (su, sw), from d0 to d1 along the facet normal."""
    ex, ew, en = FAX(facet)
    c = FP(facet, u, w, (d0 + d1) / 2)
    return rbox(bm, c, (su, sw, d1 - d0), frame_rot(-ex if facet == 'L' else ex, ew, en), bevel, segs)


def art_uv_facet(facet, u, w):
    """Facet coords -> region metres of the facet art (matches textures.facet_uv)."""
    u0, u1, w0, w1 = L.facet_range(facet)
    return ((u1 - u) if facet == 'L' else (u - u0)), (w - w0)


def _tube(P, points, radius, patch, hint=(0, 0, 1), sides=8):
    """Continuous cross sections keep the rounded trim smooth around bends."""
    pts = [Vector(p) for p in points]
    rows = []
    for i, pt in enumerate(pts):
        along = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
        u = (Vector(hint) - along * along.dot(Vector(hint))).normalized()
        v = u.cross(along)
        rows.append([pt + radius * (u * math.cos(a) + v * math.sin(a))
                     for a in np.linspace(0, math.tau, sides, endpoint=False)])
    P.patch(lambda b: G.bm_grid(b, np.array(rows), closed_v=True), patch)


def _bezel(P, facet, u, w, aw, ah, margin, depth, standoff=0):
    """One continuous casting with corner radii, recessed glass and a raised inner rim."""
    ex, ew, en = FAX(facet)
    if facet == 'L':
        ex = -ex
    centre = FP(facet, u, w)
    profile = [(margin - 0.002, 0), (margin, 0.002), (margin, depth - 0.003),
               (margin - 0.003, depth), (0.0045, depth), (0.0028, depth + 0.0012),
               (0.0002, depth - 0.001), (-0.0004, 0.002)]
    rings = []
    for ring_index, (rim, h) in enumerate(profile):
        if ring_index > 1:
            h += standoff
        halfx, halfy = aw / 2 + rim, ah / 2 + rim
        radius = min(0.007, 0.003 + max(0, rim) * 0.2)
        row = []
        for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            for a in np.linspace(k * math.pi / 2, (k + 1) * math.pi / 2, 4):
                row.append(centre + en * h + ex * (sx * (halfx - radius) + radius * math.cos(a))
                           + ew * (sy * (halfy - radius) + radius * math.sin(a)))
        rings.append(row)
    faces = P.patch(lambda b: G.bm_grid(b, np.array(rings), closed_v=True, flip=True), 'bezel')
    u0, u1, w0, w1 = L.facet_range(facet)
    front = [f for f in faces if f.normal.dot(en) > 0.96]
    uv_planar(P.bm, front, FP(facet, u1 if facet == 'L' else u0, w0), ex, ew,
              u1 - u0, w1 - w0, 'pan_' + facet)


def _glareshield(P):
    # The museum coaming wraps down the outer panel edges and projects aft over the screens.
    # A rolled edge joins the skin to the underside, following the side facet sweep.
    s0, s1 = L.GLARE_S
    def row(t):
        pts = []
        for eta in np.linspace(-1, 1, 53):
            side = abs(eta)
            corner = smoothstep(0.79, 1.0, side)
            s = lerp(s0, s1 + 0.12 * side**2, t)
            x = eta * lerp(0.425, L.GLARE_HALF, t)
            z = L.GLARE_Z + 0.026 * (1 - side**2) - (0.12 + 0.045 * t) * corner
            z -= 0.013 * (1 - t)**2 + 0.013 * t**4
            pts.append(W(x, s, z))
        return pts
    rows = [row(t) for t in np.linspace(0, 1, 12)]
    lip = rows[-1]
    for dy, dz in ((-0.005, -0.002), (-0.008, -0.006), (-0.009, -0.012),
                   (-0.006, -0.019), (0, -0.023), (0.039, -0.024)):
        rows.append([p + Vector((0, dy, dz)) for p in lip])
    top = P.new_faces(lambda b: G.bm_grid(b, np.array(rows[:12])))
    uv_planar(P.bm, top, W(-L.GLARE_HALF, s1 + 0.14, 0), (1, 0, 0), (0, 1, 0),
              L.GLARE_HALF * 2, s1 + 0.14 - s0, 'glare')
    # Unroll the hem in its own UV strip. A horizontal projection smears the grain down its vertical face.
    strip = P.new_faces(lambda b: G.bm_grid(b, np.array(rows[11:])))
    layer = uv_layer(P.bm)
    u0, v0, u1, v1 = L.region_uv('glare_hem')
    last = len(lip) - 1
    for face in strip:
        for loop in face.loops:
            pt = loop.vert.co
            i = min(last, max(0, round((pt.x / L.GLARE_HALF + 1) * last / 2)))
            u = i / last
            v = min(1, (lip[i] - pt).length / 0.045)
            loop[layer].uv = (lerp(u0, u1, u), lerp(v1, v0, v))
    closeout = [[p + Vector((0, 0.001, 0)) for p in rows[-1]],
                [p + Vector((0, 0.026, -0.068)) for p in rows[-1]]]
    P.patch(lambda b: G.bm_grid(b, np.array(closeout)), 'black')
    _tube(P, [p + Vector((0, 0.002, -0.010)) for p in lip], 0.0062, 'edge')
    # Cheeks: the hood goes on down both sides of the panel, with the same blue edge (cockpit_ground.jpg).
    aft = FAX('C')[2]
    for sign, facet in ((-1, 'L'), (1, 'R')):
        # the edge leaves the lip of the hood above the panel's corner and comes back to the panel at its foot
        start = lip[round((sign * 0.88 + 1) * (len(lip) - 1) / 2)] + Vector((0, 0.002, -0.010))
        grid = []
        for w, reach in ((0.355, 0.0), (0.325, 0.045), (0.28, 0.078), (0.22, 0.092), (0.15, 0.090), (0.08, 0.078), (0.02, 0.060), (-0.03, 0.040)):
            foot = FP(facet, 0.300, w)
            grid.append([foot + aft * (reach * k - 0.02) + Vector((sign * 0.014 * k, 0, 0)) for k in (0.0, 0.33, 0.67, 1.0)])
        grid[0] = [start.copy() for _ in range(4)]
        P.patch(lambda b: G.bm_grid(b, np.array(grid), flip=sign > 0), 'bezel')
        P.patch(lambda b: G.bm_grid(b, np.array([[p + Vector((sign * 0.008, 0, 0)) for p in r] for r in grid]), flip=sign < 0), 'black')
        _tube(P, [r[-1] + Vector((sign * 0.004, 0, 0)) for r in grid], 0.0062, 'edge', hint=(1, 0, 0))
    for sign in (-1, 1):
        outer = [r[-1 if sign > 0 else 0] for r in rows[:12]]
        _tube(P, outer, 0.004, 'welt')
        # Louvred demister outlets sit on the hood shoulders ahead of the combiner.
        p = W(sign * 0.285, 3.58, L.GLARE_Z + 0.013)
        P.patch(lambda b: rbox(b, p, (0.098, 0.087, 0.012), bevel=0.005, segs=2), 'black')
        for k in range(7):
            P.patch(lambda b: rbox(b, p + Vector((0, (k - 3) * 0.010, 0.007)), (0.087, 0.004, 0.004),
                                   bevel=0.0016), 'bezel')


def _hud_mount(P, hb, ht, hx, hup, hn):
    height = (ht - hb).length
    width = L.HUD_W / 2 + 0.005
    arch = [hb - hx * width]
    for a in np.linspace(0, math.pi, 41):
        arch.append(hb - hx * width * math.cos(a) + hup * height * (0.62 + 0.38 * math.sin(a)))
    arch.append(hb + hx * width)
    _tube(P, arch, 0.0070, 'bezel', hint=hn, sides=10)
    for sign in (-1, 1):
        pin = hb + hx * sign * width
        # Tapered cast side supports, circular hinge pins and retaining caps.
        profile = [(-0.075, 0.000), (0.016, 0.000), (0.021, 0.120), (0.010, 0.212),
                   (-0.008, 0.220), (-0.024, 0.140)]
        P.patch(lambda b: G.bm_extrude_polygon(b, profile, pin - hx * 0.0065, hn, hup, 0.013), 'bezel')
        for h in (0.028, 0.120, 0.176):
            p = pin + hup * h
            P.patch(lambda b: G.bm_cylinder(b, p - hx * 0.009, p + hx * 0.009,
                                             0.0075, seg=16), 'metal')
        p = pin + hn * 0.014 + hup * 0.012
        P.patch(lambda b: rbox(b, p, (0.027, 0.046, 0.023), bevel=0.005, segs=2), 'grip')
    p = W(0, 3.653, L.GLARE_Z + 0.051)
    P.patch(lambda b: G.bm_cylinder(b, p, p + Vector((0, 0, 0.005)), 0.069, 0.067, seg=40), 'glass')
    P.patch(lambda b: G.bm_torus(b, p + Vector((0, 0, 0.005)), (0, 0, 1), 0.067, 0.004, 40, 8), 'bezel')


def _console_details(P):
    for sign in (-1, 1):
        # Rails flank the equipment trays; black captive fasteners at module joints.
        for x in (0.306, 0.524):
            P.patch(lambda b: rbox(b, W(sign * x, 4.58, L.CON_Z + 0.002),
                                   (0.007, 1.17, 0.006), bevel=0.0018), 'bezel')
        well = W(sign * 0.24, 3.76, -0.136)
        P.patch(lambda b: rbox(b, well, (0.16, 0.41, 0.012), bevel=0.005), 'rubber')
        for k in range(9):
            P.patch(lambda b: rbox(b, well + Vector((0, (k - 4) * 0.040, 0.006)),
                                   (0.145, 0.006, 0.006), bevel=0.002), 'gray')
        # Upper sill is a separate padded strip with clips, gasket and a return lip.
        ss = np.linspace(3.82, 5.09, 25)
        rail = [W(sign * (O.can_x(s) - 0.036), s, O.can_zs(s) - 0.020) for s in ss]
        _tube(P, rail, 0.014, 'grip', sides=12)
        _tube(P, [p + Vector((-sign * 0.008, 0, 0.010)) for p in rail], 0.003, 'welt')
        for p in rail[2::5]:
            P.patch(lambda b: rbox(b, p - Vector((sign * 0.003, 0, 0.012)), (0.034, 0.024, 0.022),
                                   bevel=0.003), 'bezel')


# ================================================================================================ build
def build_cockpit(mats):
    """mats: 'art' (cockpit art material), 'screen', 'hud', 'hudglass'.  Returns dict name -> object; all
    parented to the `interior` empty."""
    P = Part()
    bm = P.bm
    objs = {}

    # ---------------------------------------------------------------- panel facets (slabs)
    reg = {'C': 'pan_C', 'L': 'pan_L', 'R': 'pan_R', 'K': 'pan_K'}
    for facet in 'CLRK':
        u0, u1, w0, w1 = L.facet_range(facet)
        ex, ew, en = FAX(facet)
        if facet in ('L', 'R'):
            outline = [(u0, w0), (u1, w0), (u1, w1 - 0.099), (u1 - 0.041, w1 - 0.022),
                       (u1 - 0.067, w1), (u0, w1)]
            direction = 1 if facet == 'R' else -1
            if direction < 0:
                outline.reverse()
            fs = P.new_faces(lambda b: G.bm_extrude_polygon(b, [(direction * x, z) for x, z in outline],
                              FP(facet, 0, 0, -0.05), ex * direction, ew, 0.05))
        else:
            fs = P.new_faces(lambda b: facet_box(b, facet, (u0 + u1) / 2, (w0 + w1) / 2, u1 - u0, w1 - w0, -0.05, 0.0))
        front = [f for f in fs if f.normal.dot(en) > 0.9]
        # origin = art (0, 0) corner: pilot's left, bottom
        if facet == 'L':
            org = FP(facet, u1, w0)
            uv_planar(bm, front, org, -ex, ew, u1 - u0, w1 - w0, reg[facet])
        else:
            org = FP(facet, u0, w0)
            uv_planar(bm, front, org, ex, ew, u1 - u0, w1 - w0, reg[facet])
        uv_patch(bm, [f for f in fs if f not in front], 'panel')

    # ---------------------------------------------------------------- display bezels + OSB pads (3-D)
    for name, (facet, u, w, aw, ah) in L.DISPLAYS.items():
        kind = 'pmfd' if 'pmfd' in name else 'ufd' if 'ufd' in name else 'smfd'
        m = L.BEZEL[kind]
        dep = 0.016 if kind != 'ufd' else 0.010
        lift = L.PMFD_STANDOFF if name == 'screen_pmfd' else 0
        _bezel(P, facet, u, w, aw, ah, m, dep, lift)
        dep += lift
        if kind == 'ufd':
            continue
        n = L.OSB_N
        for k in range(n):
            t = (k + 0.5) / n - 0.5
            for (cu, cw) in ((u + t * aw * 0.9, w + ah / 2 + m / 2), (u + t * aw * 0.9, w - ah / 2 - m / 2),
                             (u - aw / 2 - m / 2, w + t * ah * 0.9), (u + aw / 2 + m / 2, w + t * ah * 0.9)):
                P.patch(lambda b, cu=cu, cw=cw: facet_box(b, facet, cu, cw, 0.0125, 0.0125, dep - 0.0008, dep + 0.0038, 0.0016), 'white')
    # rotary knobs at the MFD bezel corners (white caps, ref: cockpit_ground.jpg)
    for name, (facet, u, w, aw, ah) in L.DISPLAYS.items():
        if 'ufd' in name:
            continue
        m = L.BEZEL['pmfd' if 'pmfd' in name else 'smfd']
        ex, ew, en = FAX(facet)
        for (cu, cw) in ((u - aw / 2 - m / 2, w + ah / 2 + m / 2), (u + aw / 2 + m / 2, w + ah / 2 + m / 2)):
            p0 = FP(facet, cu, cw, 0.016 + (L.PMFD_STANDOFF if name == 'screen_pmfd' else 0))
            P.patch(lambda b, p0=p0, en=en: G.bm_cylinder(b, p0, p0 + en * 0.014, 0.0085, 0.0075, seg=12), 'white')
    # landing gear handle: lever out of the lower left facet with a wheel-shaped knob (DN position)
    ex, ew, en = FAX('L')
    gb = FP('L', 0.259, 0.10, 0.0)
    gt = gb + en * 0.07 + ew * -0.02
    H2 = Part()          # a node of its own: it follows the gear
    H2.patch(lambda b: G.bm_cylinder(b, gb, gt, 0.007, seg=10), 'chrome')
    H2.patch(lambda b: G.bm_torus(b, gt, en, 0.022, 0.008, seg=20, rseg=8), 'rubber')
    H2.patch(lambda b: G.bm_cylinder(b, gt - en * 0.006, gt + en * 0.006, 0.014, seg=14), 'metal')
    P.patch(lambda b: facet_box(b, 'L', 0.259, 0.10, 0.020, 0.072, 0.0, 0.004, 0.0015), 'black')
    objs['cockpit_gear'] = G.pivot_object('cockpit_gear', H2.bm, gb, -ex, ew, materials=[mats['art']])
    # Standby display and its hood share the static atlas.
    # SFD bezel
    f, u, w, aw, ah = L.SFD
    _bezel(P, f, u, w, aw, ah, 0.010, 0.009)
    ex, ew, en = FAX(f)
    origin = FP(f, u - aw / 2, w - ah / 2, 0.002)
    fs = P.new_faces(lambda b: G.bm_poly(b, [origin, origin + ex * aw, origin + ex * aw + ew * ah, origin + ew * ah]))
    uv_planar(bm, fs, origin, ex, ew, aw, ah, 'sfd')

    # ---------------------------------------------------------------- ICP (protruding keypad housing)
    f, u, w, iw, ih, idp = L.ICP
    ex, ew, en = FAX('C')
    fs = P.new_faces(lambda b: facet_box(b, 'C', u, w, iw, ih, 0.0, idp, 0.005, 3))
    front = [x for x in fs if x.normal.dot(en) > 0.9]
    uv_planar(bm, front, FP('C', u - iw / 2, w - ih / 2, idp), ex, ew, iw, ih, 'icp')
    uv_patch(bm, [x for x in fs if x not in front], 'grip')
    # raised keys (top row + keypad) as small boxes over the art
    kw = 0.0165
    for k in range(9):
        ku = u - iw / 2 + 0.011 + k * (iw - 0.022) / 8
        kwv = w - ih / 2 + ih - 0.016
        _key(P, ku, kwv, kw, idp, u, w, iw, ih)
    for k in range(12):
        ku = u - iw / 2 + 0.018 + (k % 3) * 0.024
        kwv = w - ih / 2 + ih - 0.043 - (k // 3) * 0.022
        _key(P, ku, kwv, kw, idp, u, w, iw, ih)
    for k in range(5):
        p = FP('C', u - iw / 2 + 0.093, w + ih / 2 - 0.043 - k * 0.0175, idp)
        P.patch(lambda b: G.bm_cylinder(b, p, p + en * 0.003, 0.0058, 0.0048, seg=16), 'white')
    # master warning / caution light housings
    for sx in (-1, 1):
        for k in range(2):
            cu = u + sx * 0.118 + (k - 0.5) * 0.026
            cw = w + 0.068
            P.patch(lambda b: facet_box(b, 'C', cu, cw, 0.026, 0.022, 0, 0.016, 0.002, 2), 'black')
            fs = P.new_faces(lambda b: facet_box(b, 'C', cu, cw, 0.022, 0.016, 0.016, 0.019, 0.001))
            top = [face for face in fs if face.normal.dot(en) > 0.9]
            uv_patch(bm, fs, 'red' if k == 0 else 'amber')
            uv_planar(bm, top, FP('C', -L.HALF_C, L.W_BOT_C), ex, ew, 2 * L.HALF_C,
                      L.W_TOP - L.W_BOT_C, 'pan_C')

    # ---------------------------------------------------------------- 3-D controls from the art (knobs, toggles)
    ctl = json.load(open(os.path.join(SRC, 'cockpit_controls.json')))
    for (region, cu, cv, kind) in ctl:
        pos = _control_pos(region, cu, cv)
        if pos is None:
            continue
        p, n, xa = pos
        if kind == 'button':
            if region in ('lcon', 'rcon'):
                ex, ey = Vector((0, -1, 0)), Vector((-1 if region == 'lcon' else 1, 0, 0))
            else:
                ex, ey, _ = FAX(region[-1])
                if region == 'pan_L':
                    ex = -ex
            fs = P.new_faces(lambda b: rbox(b, p + n * 0.002, (0.026, 0.015, 0.004),
                                             frame_rot(ex if ex.cross(ey).dot(n) > 0 else -ex, ey, n), 0.001))
            uv_patch(bm, fs, 'bezel')
            mw, mh = L.ART_REGIONS[region][1]
            uv_planar(bm, [f for f in fs if f.normal.dot(n) > 0.9], p - cu * ex - cv * ey, ex, ey, mw, mh, region,
                      flip_u=(region == 'lcon'))
        else:
            _control(P, p, n, xa, kind)

    # ---------------------------------------------------------------- glareshield (crowned hood, rolled aft lip)
    _glareshield(P)
    # Side returns tuck under the leather and into the canted panel, clear of the canopy sill.
    for sign in (-1, 1):
        profile = [(0.420, 3.47, 0.493), (0.466, 3.968, 0.460), (0.442, 3.978, 0.283),
                   (0.414, 3.918, 0.237), (0.400, 3.60, 0.322)]
        P.patch(lambda b: G.bm_poly(b, [W(sign * x, st, z) for x, st, z in profile], flip=sign < 0), 'bezel')

    # ---------------------------------------------------------------- HUD housing + combiner frame
    s0, s1, hw = L.HUD_BOX
    fs = P.new_faces(lambda b: rbox(b, W(0, (s0 + s1) / 2, L.GLARE_Z + 0.02), (hw, s1 - s0, 0.06), bevel=0.01, segs=2))
    uv_patch(bm, fs, 'black')
    hb, ht = W(0, *L.HUD_B), W(0, *L.HUD_T)
    hup = (ht - hb).normalized()
    hx = Vector((1, 0, 0))
    hn = hx.cross(hup).normalized()
    fs = P.new_faces(lambda b: rbox(b, hb - hup * 0.008 + hn * 0.0, (L.HUD_W + 0.03, 0.035, 0.03),
                                    rot=frame_rot(hx, hn, hup), bevel=0.006))
    uv_patch(bm, fs, 'black')

    _hud_mount(P, hb, ht, hx, hup, hn)

    # ---------------------------------------------------------------- forward deck (under the front canopy)
    def deck(b):
        ss = np.linspace(O.S_CAN0 + 0.03, L.GLARE_S[0] + 0.02, 14)
        rows = []
        for s in ss:
            xs = O.can_x(s) - 0.01
            zs = O.can_zs(s)
            t = smoothstep(O.S_CAN0, L.GLARE_S[0], s)
            zc = lerp(zs + 0.02, L.GLARE_Z - 0.005, t ** 0.8)
            row = []
            for k in range(9):
                uu = -1 + 2 * k / 8
                row.append((uu * xs, Y(s), lerp(zc, zs, abs(uu) ** 3)))
            rows.append(row)
        G.bm_grid(b, np.array(rows))
    fs = P.new_faces(deck)
    uv_planar(bm, fs, W(-0.6, L.GLARE_S[0], 0), Vector((1, 0, 0)), Vector((0, 1, 0)), 1.2, 1.1, 'deck')

    # ---------------------------------------------------------------- tub side walls (sill -> console / floor)
    for sx, rg in ((-1, 'wall_L'), (1, 'wall_R')):
        def walls(b, sx=sx):
            ss = np.linspace(3.45, L.BULKHEAD_S + 0.05, 30)
            rows = []
            for s in ss:
                xw = O.can_x(min(max(s, O.S_CAN0 + 0.1), O.S_CAN1 - 0.1)) - 0.03
                zt = O.can_zs(s) - 0.01
                zb = L.CON_Z if L.CON_S[0] - 0.05 < s < L.CON_S[1] + 0.05 else L.FLOOR_Z
                foot = min(xw - 0.022, L.CON_X[1] - 0.006) if zb == L.CON_Z else xw - 0.022      # no gap beside the console
                rows.append([(sx * foot, Y(s), zb - 0.004), (sx * (xw - 0.008), Y(s), lerp(zb, zt, 0.6)), (sx * (xw + 0.005), Y(s), zt)])
            G.bm_grid(b, np.array(rows), flip=(sx < 0))
        fs = P.new_faces(walls)
        o = W(sx * 0.6, 3.45, L.CON_Z - 0.02)
        uv_planar(bm, fs, o, Vector((0, -1, 0)), Vector((0, 0, 1)), 1.76, 0.40, rg, flip_u=(sx < 0))      # read from the seat

    # ---------------------------------------------------------------- consoles
    for sx, rg in ((-1, 'lcon'), (1, 'rcon')):
        x0, x1 = L.CON_X
        c0, c1 = L.CON_S
        fs = P.new_faces(lambda b, sx=sx: G.bm_box(b, W(sx * (x0 + x1) / 2, (c0 + c1) / 2, (L.CON_Z + L.FLOOR_Z) / 2),
                                                   (x1 - x0, c1 - c0, L.CON_Z - L.FLOOR_Z))[1])
        top = [f for f in fs if f.normal.z > 0.9]
        # region: u along s (front -> back), v across from the inboard edge outward
        uv_planar(bm, top, W(sx * x0, c0, L.CON_Z), Vector((0, -1, 0)), Vector((sx, 0, 0)), c1 - c0, x1 - x0, rg, flip_u=(sx < 0))
        uv_patch(bm, [f for f in fs if f not in top], 'tub')
        fs = P.new_faces(lambda b, sx=sx: G.bm_poly(b, [W(sx * x0, c0, L.CON_Z), W(sx * x1, c0, L.CON_Z),
                                                         W(sx * x1, c0 - 0.40, L.FLOOR_Z), W(sx * x0, c0 - 0.40, L.FLOOR_Z)]))
        uv_patch(bm, fs, 'tub')
        # pressed stiffeners and a fastened cover on the inboard side of the console
        for k in range(4):
            P.patch(lambda b: rbox(b, W(sx * (x0 - 0.003), 4.12, L.CON_Z - 0.10 - k * 0.075), (0.012, 0.22, 0.026), bevel=0.005, segs=2), 'tub')
        P.patch(lambda b: rbox(b, W(sx * (x0 - 0.002), 4.42, L.CON_Z - 0.20), (0.010, 0.24, 0.26), bevel=0.004), 'wall')
        for ds in (-0.10, 0.10):
            for dz in (-0.11, 0.11):
                p = W(sx * (x0 - 0.007), 4.42 + ds, L.CON_Z - 0.20 + dz)
                P.patch(lambda b: G.bm_cylinder(b, p, p - Vector((sx * 0.002, 0, 0)), 0.006, seg=8), 'metal')
    _console_details(P)
    # throttle slot rails
    for dx in (-0.024, 0.024):
        fs = P.new_faces(lambda b, dx=dx: G.bm_box(b, W(L.THROTTLE[0] + dx, sum(L.THR_SLOT_S) / 2, L.CON_Z + 0.006),
                                                    (0.008, L.THR_SLOT_S[1] - L.THR_SLOT_S[0], 0.012))[1])
        uv_patch(bm, fs, 'metal')

    # ---------------------------------------------------------------- floor, pedals, bulkhead, rear deck
    fs = P.new_faces(lambda b: G.bm_box(b, W(0, 4.30, L.FLOOR_Z - 0.01), (1.0, 2.0, 0.02))[1])
    uv_planar(bm, fs, W(-0.5, 5.3, 0), Vector((1, 0, 0)), Vector((0, 1, 0)), 1.0, 2.0, 'floor')
    for sx in (-1, 1):
        # Each pedal hangs from a cross tube and swings about it: nodes of their own, with the boots on them.
        name = 'cockpit_pedal_' + ('L' if sx < 0 else 'R')
        hinge, pad = W(sx * 0.175, L.PEDAL[0] - 0.10, L.PEDAL[1] + 0.20), W(sx * 0.175, *L.PEDAL)
        tilt = Matrix.Rotation(-L.PEDAL_TILT, 3, 'X')
        F2 = Part()
        F2.patch(lambda b: rbox(b, pad + tilt @ Vector((0, 0.012, 0)), (0.105, 0.020, 0.19), rot=tilt, bevel=0.007, segs=2), 'metal')
        F2.patch(lambda b: G.bm_cylinder(b, hinge, pad + tilt @ Vector((0, 0.020, 0.02)), 0.013, seg=10), 'metal')
        for k in range(6):
            p = pad + tilt @ Vector((0, 0.001, -0.075 + k * 0.030))
            F2.patch(lambda b: rbox(b, p, (0.088, 0.008, 0.009), tilt, 0.002), 'rubber')
        objs[name] = G.pivot_object(name, F2.bm, hinge, (1, 0, 0), (0, 0, 1), materials=[mats['art']])
        P.patch(lambda b: G.bm_cylinder(b, hinge - Vector((0.075, 0, 0)), hinge + Vector((0.075, 0, 0)), 0.017, seg=12), 'metal')
        for dx in (-0.066, 0.066):
            P.patch(lambda b: rbox(b, hinge + Vector((dx, 0.05, 0.0)), (0.012, 0.14, 0.05), bevel=0.003), 'tub')
    fs = P.new_faces(lambda b: G.bm_box(b, W(0, 3.36, -0.12), (0.80, 0.03, 0.60))[1])      # footwell front wall
    uv_patch(bm, fs, 'wall')

    def bulk(b):
        xh = O.can_x(L.BULKHEAD_S) - 0.03
        G.bm_box(b, W(0, L.BULKHEAD_S, (O.can_zs(L.BULKHEAD_S) + L.FLOOR_Z) / 2),
                 (2 * xh, 0.03, O.can_zs(L.BULKHEAD_S) - L.FLOOR_Z))
    fs = P.new_faces(bulk)
    uv_planar(bm, fs, W(-0.6, L.BULKHEAD_S, L.FLOOR_Z), Vector((1, 0, 0)), Vector((0, 0, 1)), 1.2, 1.3, 'bulk')

    # ---------------------------------------------------------------- canopy sill rails + canopy switch panel
    def rails(b):
        for sign in (1, -1):
            pts = [W(sign * (O.can_x(s) - 0.025), s, O.can_zs(s) - 0.018) for s in np.linspace(O.S_CAN0 + 0.35, O.S_CAN1 - 0.25, 26)]
            for a, c in zip(pts[:-1], pts[1:]):
                G.bm_cylinder(b, a, c, 0.016, seg=8, cap0=False, cap1=False)
    fs = P.new_faces(rails)
    uv_patch(bm, fs, 'metal')
    s_cs = 4.95
    xw = O.can_x(s_cs) - 0.035
    zc = O.can_zs(s_cs) - 0.08
    fs = P.new_faces(lambda b: G.bm_box(b, W(xw - 0.012, s_cs, zc), (0.024, 0.10, 0.10))[1])
    inner = [f for f in fs if f.normal.x < -0.9]
    uv_planar(bm, inner, W(xw - 0.024, s_cs - 0.05, zc - 0.05), Vector((0, -1, 0)), Vector((0, 0, 1)), 0.10, 0.10,
              'canopy_sw')
    uv_patch(bm, [f for f in fs if f not in inner], 'black')

    # ---------------------------------------------------------------- ACES II seat
    _seat(P)

    # ---------------------------------------------------------------- finish the static shell
    G.weld(bm, 1e-6)
    for f in bm.faces:
        f.normal_update()
    G.smooth_sharp(bm, 35)
    objs['ck_main'] = G.new_object('ck_main', bm, [mats['art']])

    # ---------------------------------------------------------------- side stick (pivot at its base, local X lateral)
    sp = W(L.STICK[0], L.STICK[1], L.STICK[2])
    S2 = Part()
    rot = Matrix.Rotation(math.radians(12), 3, 'X') @ Matrix.Rotation(math.radians(-8), 3, 'Y')

    def stick(b):
        G.bm_cylinder(b, sp, sp + Vector((0, 0, 0.03)), 0.045, 0.034, seg=18)                   # boot
        G.bm_cylinder(b, sp + Vector((0, 0, 0.028)), sp + Vector((0, 0.01, 0.07)), 0.014, seg=12)
        g0 = sp + Vector((0, 0.012, 0.065))
        for (h, w, dp) in ((0.0, 0.038, 0.046), (0.03, 0.042, 0.052), (0.06, 0.044, 0.054), (0.09, 0.042, 0.05),
                           (0.115, 0.038, 0.046)):
            rbox(b, g0 + rot @ Vector((0, 0, h + 0.015)), (w, dp, 0.034), rot=rot, bevel=0.012, segs=2)
        rbox(b, g0 + rot @ Vector((0.0, -0.004, 0.148)), (0.04, 0.05, 0.026), rot=rot, bevel=0.01, segs=2)
        rbox(b, g0 + rot @ Vector((0, 0.032, 0.105)), (0.016, 0.014, 0.032), rot=rot, bevel=0.005)
    S2.patch(stick, 'grip')
    head = sp + Vector((0, 0.012, 0.065)) + rot @ Vector((0, -0.005, 0.158))
    for x, y, radius, patch in ((-0.011, 0.010, 0.008, 'gray'), (0.011, 0.009, 0.006, 'red'),
                                (-0.003, -0.012, 0.007, 'black')):
        pos = head + rot @ Vector((x, y, 0))
        normal = rot @ Vector((0, 0, 1))
        cap = pos + normal * 0.006
        S2.patch(lambda b: G.bm_cylinder(b, pos, cap, radius, radius * 0.85, seg=16), patch)
        if patch == 'gray':
            for k in range(3):
                S2.patch(lambda b: rbox(b, cap + rot @ Vector((0, (k - 1) * 0.003, 0)),
                                        (0.010, 0.0015, 0.002), rot, 0.0005), 'grip')
    for k in range(3):
        S2.patch(lambda b: G.bm_torus(b, sp + Vector((0, 0, 0.004 + k * 0.009)), (0, 0, 1),
                                      0.044 - k * 0.0038, 0.003, seg=24, rseg=6), 'rubber')
    objs['cockpit_stick'] = G.pivot_object('cockpit_stick', S2.bm, sp, (1, 0, 0), (0, 0, 1), materials=[mats['art']])

    # ---------------------------------------------------------------- throttles (two levers, joined grip)
    tp = W(L.THROTTLE[0], L.THROTTLE[1], L.CON_Z - 0.10)
    T2 = Part()
    trot = Matrix.Rotation(math.radians(-10), 3, 'X')

    def throttle(b):
        for dx in (-0.018, 0.018):
            G.bm_cylinder(b, tp + Vector((dx, 0, 0)), tp + Vector((dx, 0.0, 0.19)), 0.009, seg=8)
            base = tp + Vector((dx, 0, 0.218))
            rbox(b, base, (0.034, 0.080, 0.062), rot=trot, bevel=0.012, segs=3)
            rbox(b, base + trot @ Vector((0, -0.005, 0.038)), (0.034, 0.078, 0.037), trot, 0.012, 3)
    T2.patch(throttle, 'throttle')
    for dx in (-0.018, 0.018):
        head = tp + Vector((dx, 0, 0.218))
        for j in range(4):
            T2.patch(lambda b: rbox(b, head + trot @ Vector((0, -0.018 + j * 0.009, 0.056)),
                                    (0.023, 0.003, 0.003), trot, 0.001), 'rubber')
    head = tp + Vector((0.036, 0.012, 0.243))
    T2.patch(lambda b: G.bm_cylinder(b, head, head + Vector((0.009, 0, 0)), 0.014, 0.011, seg=16), 'gray')
    T2.patch(lambda b: rbox(b, tp + Vector((0.042, -0.021, 0.236)), (0.014, 0.018, 0.014),
                            trot, 0.004, 2), 'black')
    objs['cockpit_throttle'] = G.pivot_object('cockpit_throttle', T2.bm, tp, (1, 0, 0), (0, 0, 1), materials=[mats['art']])

    # ---------------------------------------------------------------- screens (UV 0..1, u left->right, v up)
    for name, (facet, u, w, aw, ah) in L.DISPLAYS.items():
        d = 0.003 + (L.PMFD_STANDOFF if name == 'screen_pmfd' else 0)
        objs[name] = _quad(name, facet, u, w, aw, ah, d, mats['screen'])
    # HUD combiner glass + symbology plane
    for name, off, mt in (('hud_glass_lite', -0.002, mats['hudglass']), ('screen_hud', 0.002, mats['hud'])):
        b = bmesh.new()
        uv = b.loops.layers.uv.verify()
        c = [hb - hx * L.HUD_W / 2 + hn * off, hb + hx * L.HUD_W / 2 + hn * off,
             ht + hx * L.HUD_W / 2 + hn * off, ht - hx * L.HUD_W / 2 + hn * off]
        if name == 'hud_glass_lite':
            c = [c[0], c[1]] + [hb + hn * off + hx * (math.cos(a) * L.HUD_W / 2)
                                  + hup * (ht - hb).length * (0.62 + 0.38 * math.sin(a))
                                  for a in np.linspace(0, math.pi, 25)]
        f_ = G.bm_poly(b, c)
        if f_.normal.dot(Vector((0, -1, 0))) < 0:
            f_.normal_flip()
        for l in f_.loops:
            p = l.vert.co
            l[uv].uv = ((p.x + L.HUD_W / 2) / L.HUD_W, (p - hb).dot(hup) / (ht - hb).length)
        objs[name] = G.new_object(name, b, [mt])

    interior = G.empty('interior', (0, 0, 0), size=0.5)
    for name, ob in objs.items():
        if name != 'hud_glass_lite':  # The exterior carries one combiner in both views.
            G.set_parent(ob, interior)
    objs['interior'] = interior
    return objs


def add_crew(objs):
    """The pilot's gloves, sleeves, legs and boots on the controls (blender/common/crew_kit.py). Only after baking: they keep
    their own material and move with the controls (src/aircraft/f22/model.js). The arms and the chest begin behind the eye: they show
    when the pilot looks down, never at the edges of the view ahead."""
    from crew_kit import Crew
    import pilot
    crew, room = Crew('flight'), objs['interior']
    sx, ss, sz = L.STICK
    lean = Matrix.Rotation(math.radians(12), 3, 'X') @ Matrix.Rotation(math.radians(-8), 3, 'Y')      # as the grip
    at = W(sx, ss, sz) + Vector((0, 0.012, 0.065)) + lean @ Vector((0, 0.002, 0.072))
    elbow = W(0.440, 4.665, 0.330)
    wrist = crew.hand(objs['cockpit_stick'], 'R', 'stick', at=at, turn=lean.to_quaternion(), elbow=elbow)
    crew.sleeve(room, 'R', wrist, elbow)
    crew.upper_arm(room, 'R', elbow, W(0.215, 4.735, 0.610))
    tilt = Matrix.Rotation(math.radians(-10), 3, 'X')
    at = W(L.THROTTLE[0], L.THROTTLE[1], L.CON_Z - 0.10 + 0.218) + tilt @ Vector((0, -0.003, 0.027))
    elbow = W(-0.455, 4.750, 0.360)
    wrist = crew.hand(objs['cockpit_throttle'], 'L', 'throttle', at=at, turn=tilt.to_quaternion(), elbow=elbow)
    crew.sleeve(room, 'L', wrist, elbow)
    crew.upper_arm(room, 'L', elbow, W(-0.215, 4.735, 0.610))
    G.set_parent(pilot.build_chest(crew.parts['thigh_flight_R'].materials[0]), room)
    for side, sign in (('L', -1), ('R', 1)):
        knee = W(sign * 0.222, 4.070, 0.270)
        crew.thigh(room, side, W(sign * 0.115, 4.500, 0.205), knee)
        toes = Matrix.Rotation(math.pi / 2 - L.PEDAL_TILT, 3, 'X')
        ankle = crew.boot(objs['cockpit_pedal_' + side], side, at=W(sign * 0.175, *L.PEDAL), turn=toes.to_quaternion())
        crew.shin(room, side, knee, ankle)


def _key(P, ku, kw_, size, idp, u, w, iw, ih):
    """Raised ICP key; its top face shows the legend from the ICP art."""
    fs = P.new_faces(lambda b: facet_box(b, 'C', ku, kw_, size * 0.95, size * 0.95, idp, idp + 0.004, 0.0014, 2))
    ex, ew, en = FAX('C')
    top = [f for f in fs if f.normal.dot(en) > 0.9]
    uv_planar(P.bm, top, FP('C', u - iw / 2, w - ih / 2, idp), ex, ew, iw, ih, 'icp')
    uv_patch(P.bm, [f for f in fs if f not in top], 'white')


def _quad(name, facet, u, w, aw, ah, d, mat):
    b = bmesh.new()
    uv = b.loops.layers.uv.verify()
    if facet == 'L':
        c = [FP(facet, u + aw / 2, w - ah / 2, d), FP(facet, u - aw / 2, w - ah / 2, d), FP(facet, u - aw / 2, w + ah / 2, d),
             FP(facet, u + aw / 2, w + ah / 2, d)]
    else:
        c = [FP(facet, u - aw / 2, w - ah / 2, d), FP(facet, u + aw / 2, w - ah / 2, d), FP(facet, u + aw / 2, w + ah / 2, d),
             FP(facet, u - aw / 2, w + ah / 2, d)]
    f = G.bm_poly(b, c)
    for l, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        l[uv].uv = t
    ex, ew, en = FAX(facet)
    if f.normal.dot(en) < 0:
        f.normal_flip()
        # keep UV corners with their vertices (normal_flip reverses the loop order only)
    return G.new_object(name, b, [mat])


def _control_pos(region, cu, cv):
    """Art-region metres -> (world point, surface normal, lateral axis) for 3-D knobs/toggles."""
    if region.startswith('pan_'):
        facet = region[4]
        u0, u1, w0, w1 = L.facet_range(facet)
        u = (u1 - cu) if facet == 'L' else (u0 + cu)
        w = w0 + cv
        ex, ew, en = FAX(facet)
        return FP(facet, u, w, 0.0), en, ex
    if region in ('lcon', 'rcon'):
        sx = -1 if region == 'lcon' else 1
        s = L.CON_S[0] + cu
        x = sx * (L.CON_X[0] + cv)
        return W(x, s, L.CON_Z), Vector((0, 0, 1)), Vector((1, 0, 0))
    return None


def _control(P, p, n, xa, kind):
    n = Vector(n).normalized()
    if kind.startswith('knob'):
        r = 0.011 if kind == 'knob' else 0.0065
        # Alternating lobes around the skirt catch light without a normal map.
        yv = n.cross(xa).normalized()
        rings = []
        for h, radius in ((0, r * 0.95), (0.002, r), (0.011, r), (0.015, r * 0.78)):
            ring = []
            for j in range(24):
                angle = j * math.tau / 24
                rr = radius * (1 if j % 2 else 0.88)
                ring.append(p + n * h + rr * (xa * math.cos(angle) + yv * math.sin(angle)))
            rings.append(ring)
        P.patch(lambda b: G.bm_grid(b, np.array(rings), closed_v=True, flip=True), 'bezel')
        P.patch(lambda b: G.bm_poly(b, rings[-1]), 'gray')
        P.patch(lambda b: rbox(b, p + n * 0.0152 + yv * r * 0.34, (0.0016, r * 0.75, 0.0005),
                               frame_rot(xa, yv, n)), 'white')
    elif kind.startswith('toggle'):
        P.patch(lambda b: G.bm_cylinder(b, p, p + n * 0.006, 0.0075, seg=10), 'metal')
        yv = n.cross(xa).normalized()
        P.patch(lambda b: G.bm_cylinder(b, p + n * 0.005, p + n * 0.022 + yv * 0.005, 0.0021, seg=6), 'chrome')
        P.patch(lambda b: G.bm_cylinder(b, p + n * 0.022 + yv * 0.005, p + n * 0.026 + yv * 0.006, 0.0035, seg=6), 'chrome')
        if kind == 'toggle_g':
            for sx in (-1, 1):
                pts = [p + xa * sx * 0.010 + yv * y + n * z
                       for y, z in ((-0.014, 0), (-0.014, 0.016), (-0.010, 0.021),
                                    (0.010, 0.021), (0.014, 0.016), (0.014, 0))]
                _tube(P, pts, 0.0017, 'metal', hint=xa)


def _seat(P):
    bm = P.bm
    rec = L.SEAT_RECLINE
    back = Vector((0, -math.sin(rec), math.cos(rec)))        # up along the seat back (world)
    bn = Vector((0, math.cos(rec), math.sin(rec)))           # seat back front normal (towards the nose)
    rotB = frame_rot(Vector((1, 0, 0)), bn, back)
    sb0 = W(0, L.SEAT_BASE[0], L.SEAT_BASE[1])

    def SB(h, d=0.0, x=0.0):
        return sb0 + back * h + bn * d + Vector((x, 0, 0))
    sh = L.SEAT_HALF

    def metal(b):
        for sx in (-1, 1):
            poly = [(4.20, -0.20), (4.20, 0.17), (4.24, 0.22), (4.52, 0.25), (4.80, 0.40), (4.84, 0.36), (4.84, -0.20)]
            G.bm_extrude_polygon(b, [(Y(s), z) for (s, z) in poly], (sx * sh - 0.017, 0, 0), (0, 1, 0), (0, 0, 1), 0.034)
        rbox(b, W(0, 4.22, -0.02), (2 * sh - 0.03, 0.035, 0.34), bevel=0.01)
        rbox(b, W(0, 4.45, -0.12), (2 * sh - 0.04, 0.50, 0.16), bevel=0.02, segs=2)
        rbox(b, W(0, 4.44, 0.01), (2 * sh - 0.07, 0.46, 0.05), bevel=0.012)
        rbox(b, SB(0.45, -0.07), (2 * sh - 0.04, 0.06, 0.95), rot=rotB, bevel=0.015)
        for sx in (-1, 1):
            rbox(b, SB(0.55, -0.13, sx * 0.165), (0.045, 0.05, 1.24), rot=rotB, bevel=0.008)
        G.bm_cylinder(b, SB(-0.1, -0.12), SB(0.95, -0.12), 0.035, seg=12)
        rbox(b, SB(0.84, 0.02), (0.18, 0.05, 0.05), rot=rotB, bevel=0.01)
        G.bm_cylinder(b, W(-0.27, 4.80, -0.12), W(-0.27, 4.80, 0.22), 0.035, seg=12)
    P.patch(metal, 'seat')

    def headbox(b):
        rbox(b, SB(0.93, -0.05), (0.38, 0.20, 0.16), rot=rotB, bevel=0.03, segs=3)
        rbox(b, SB(1.04, -0.06), (0.41, 0.22, 0.13), rot=rotB, bevel=0.035, segs=3)
    fs = P.new_faces(headbox)
    uv_planar(bm, fs, SB(0.84, 0.1, -0.21), Vector((1, 0, 0)), back, 0.42, 0.42, 'headbox')
    P.patch(lambda b: [G.bm_cylinder(b, SB(1.09, 0.02, sx * 0.12), SB(1.12, 0.02, sx * 0.12), 0.012, 0.004, seg=8)
                       for sx in (-1, 1)], 'metal')

    def fabric(b):
        rbox(b, W(0, 4.44, 0.075), (2 * sh - 0.08, 0.44, 0.085), bevel=0.03, segs=3)
        rbox(b, SB(0.20, 0.0), (2 * sh - 0.10, 0.075, 0.30), rot=rotB, bevel=0.03, segs=3)
        rbox(b, SB(0.55, -0.005), (2 * sh - 0.12, 0.06, 0.42), rot=rotB, bevel=0.03, segs=3)
        rbox(b, SB(0.92, 0.07), (0.26, 0.065, 0.18), rot=rotB, bevel=0.025, segs=3)
    fs = P.new_faces(fabric)
    uv_planar(bm, fs, W(-0.25, 4.7, 0), Vector((1, 0, 0)), Vector((0, -0.3, 0.95)).normalized(), 0.5, 0.5, 'seat')
    for sign in (-1, 1):
        # Webbing lies over both cushion sections, with the tongue and adjuster proud of the fabric.
        centres = [SB(h, d, sign * x) for h, d, x in ((0.84, 0.01, 0.15), (0.77, 0.045, 0.12),
                   (0.65, 0.05, 0.095), (0.51, 0.052, 0.083), (0.34, 0.056, 0.085),
                   (0.18, 0.060, 0.11), (0.075, 0.055, 0.13))]
        centres += [W(sign * x, st, h) for x, st, h in ((0.13, 4.57, 0.134), (0.12, 4.48, 0.126),
                                                          (0.085, 4.39, 0.13))]
        rows = [[c + Vector((dx, 0, 0)) for dx in (-0.021, 0.021)] for c in centres]
        P.patch(lambda b: G.bm_grid(b, np.array(rows), flip=True), 'khaki')
        for dx in (-0.017, 0.017):
            _tube(P, [c + Vector((dx, 0.001, 0.001)) for c in centres], 0.001, 'olive',
                  hint=(1, 0, 0), sides=5)
        for dy, width, height in ((-0.019, 0.051, 0.005), (0.019, 0.051, 0.005),
                                  (0, 0.046, 0.005)):
            P.patch(lambda b: rbox(b, SB(0.51 + dy, 0.057, sign * 0.083), (width, 0.007, height),
                                   rotB, 0.0015), 'metal')
        for dx in (-0.024, 0.024):
            P.patch(lambda b: rbox(b, SB(0.51, 0.057, sign * 0.083 + dx), (0.005, 0.007, 0.043),
                                   rotB, 0.0015), 'metal')
        P.patch(lambda b: rbox(b, W(sign * 0.085, 4.39, 0.139), (0.048, 0.038, 0.009),
                               bevel=0.003, segs=2), 'metal')
        # The visible pull loops flank the forward seat pan in the museum photograph.
        pts = [W(sign * (sh - 0.009), st, z) for st, z in ((4.24, 0.08), (4.21, 0.13), (4.19, 0.21),
               (4.20, 0.253), (4.22, 0.266), (4.255, 0.264), (4.28, 0.244), (4.285, 0.20), (4.265, 0.095))]
        _tube(P, pts, 0.010, 'yellow', hint=(1, 0, 0), sides=10)
        for j in (1, 2, 4, 6, 7):
            _tube(P, [pts[j].lerp(pts[j + 1], t) for t in (0.30, 0.57)],
                  0.0104, 'rubber', hint=(1, 0, 0), sides=10)
    P.patch(lambda b: [rbox(b, W(sx * sh, 4.46, 0.26), (0.05, 0.30, 0.02), bevel=0.006) for sx in (-1, 1)], 'rubber')
