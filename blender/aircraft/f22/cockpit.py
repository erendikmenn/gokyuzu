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
import bmesh
from mathutils import Vector, Matrix

import geom as G
from geom import Y, lerp
import cklayout as L
from ckgeo import FAX, FP, W, Part, box, control, facet_box, frame_rot, key, rbox, ring, rod, screw, tube, uv_patch, uv_planar

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, '..', '..', '..', 'assets', 'aircraft', 'f22', 'src'))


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


def _frame(P, facet, u, w, aw, ah, d, gap=0.0068):
    """Raised grey line round the glass (cockpit_ground.jpg)."""
    for du, dw, su, sw in ((0, ah / 2 + gap, aw + 2 * gap, 0.0016), (0, -ah / 2 - gap, aw + 2 * gap, 0.0016),
                           (aw / 2 + gap, 0, 0.0016, ah + 2 * gap), (-aw / 2 - gap, 0, 0.0016, ah + 2 * gap)):
        P.patch(lambda b: facet_box(b, facet, u + du, w + dw, su, sw, d - 0.001, d + 0.0011, 0.0004), 'line')


def _display(P, name, facet, u, w, aw, ah):
    kind = 'pmfd' if 'pmfd' in name else 'ufd' if 'ufd' in name else 'smfd'
    m = L.BEZEL[kind]
    lift = L.PMFD_STANDOFF if name == 'screen_pmfd' else 0
    dep = 0.010 if kind == 'ufd' else 0.018
    _bezel(P, facet, u, w, aw, ah, m, dep, lift)
    ex, ew, en = FAX(facet)
    if facet == 'L':
        ex = -ex
    out = -1 if facet == 'L' else 1
    top = dep + lift
    at = lambda cu, cw, d=top: FP(facet, cu, cw, d)
    if kind == 'ufd':
        y = w - ah / 2 - m - L.UFD_KEYS
        P.patch(lambda b: facet_box(b, facet, u, y, aw + 2 * m, 0.021, 0, 0.006, 0.002, 2), 'bezel')
        for k in range(3):
            key(P, at(u + out * (-0.030 + k * 0.020), y, 0.006), ex, ew, en, 0.0125)
        control(P, at(u + out * 0.043, y, 0.006), en, ex, 'knob_s')
        for k in (-1, 1):
            screw(P, at(u + k * (aw / 2 + m - 0.0035), w + ah / 2 + m - 0.0035, 0.0100), en, 0.0022, slot=False)
        return
    if lift:                                              # side of the chassis: a seam and cooling slots
        for k in range(6):
            for side in (-1, 1):
                P.patch(lambda b: facet_box(b, facet, u + side * (aw / 2 + m), w - 0.070 + k * 0.028, 0.003, 0.016, 0.010, 0.026, 0.0008), 'black')
    _frame(P, facet, u, w, aw, ah, top)
    for k in range(L.OSB_N):
        t = ((k + 0.5) / L.OSB_N - 0.5) * 0.9
        for cu, cw in ((u + t * aw, w + ah / 2 + m * 0.52), (u + t * aw, w - ah / 2 - m * 0.52), (u - aw / 2 - m * 0.52, w + t * ah), (u + aw / 2 + m * 0.52, w + t * ah)):
            key(P, at(cu, cw), ex, ew, en)
    for cu, kindk in ((-1, 'knob_s'), (1, 'knob_s')):
        control(P, at(u + cu * (aw / 2 + m * 0.52), w + ah / 2 + m * 0.52), en, ex, kindk)
        screw(P, at(u + cu * (aw / 2 + m - 0.006), w - ah / 2 - m + 0.006), en, 0.0034)


def _panel(P):
    """The four facets with the outer corners cut, as the hood goes round them."""
    for facet in 'CLRK':
        u0, u1, w0, w1 = L.facet_range(facet)
        ex, ew, en = FAX(facet)
        if facet in 'LR':
            outline = [(u0, w0), (u1, w0), (u1, w1 - 0.099), (u1 - 0.041, w1 - 0.022), (u1 - 0.067, w1), (u0, w1)]
            sign = 1 if facet == 'R' else -1
            pts = [(sign * x, z) for x, z in outline][::sign]
            fs = P.new_faces(lambda b: G.bm_extrude_polygon(b, pts, FP(facet, 0, 0, -0.05), ex * sign, ew, 0.05))
        else:
            fs = P.new_faces(lambda b: facet_box(b, facet, (u0 + u1) / 2, (w0 + w1) / 2, u1 - u0, w1 - w0, -0.05, 0.0))
        front = [f for f in fs if f.normal.dot(en) > 0.9]
        uv_planar(P.bm, front, FP(facet, u1 if facet == 'L' else u0, w0), -ex if facet == 'L' else ex, ew, u1 - u0, w1 - w0, 'pan_' + facet)
        uv_patch(P.bm, [f for f in fs if f not in front], 'panel')
    for sign, facet in ((-1, 'L'), (1, 'R')):             # raised strips in the hinge line of the side facets
        ex, ew, en = FAX(facet)
        P.patch(lambda b: facet_box(b, facet, 0.0, 0.40, 0.010, 0.060, -0.004, 0.010, 0.003, 2), 'panel')


def _subpanel(P, facet, u, w, su, sw):
    """The control panels stand on the facet as plates of their own; their art lies in the facet's picture."""
    ex, ew, en = FAX(facet)
    fs = P.new_faces(lambda b: facet_box(b, facet, u, w, su, sw, 0.0, 0.007, 0.0016))
    front = [f for f in fs if f.normal.dot(en) > 0.9]
    u0, u1, w0, w1 = L.facet_range(facet)
    uv_patch(P.bm, fs, 'panel')
    uv_planar(P.bm, front, FP(facet, u1 if facet == 'L' else u0, w0, 0.007), -ex if facet == 'L' else ex, ew, u1 - u0, w1 - w0, 'pan_' + facet)


def _icp(P):
    f, u, w, iw, ih, idp = L.ICP
    ex, ew, en = FAX('C')
    at = lambda x, y, d=idp: FP('C', u - iw / 2 + x, w - ih / 2 + y, d)
    fs = P.new_faces(lambda b: facet_box(b, 'C', u, w, iw, ih, 0.0, idp, 0.006, 3))
    front = [x for x in fs if x.normal.dot(en) > 0.98]
    uv_patch(P.bm, fs, 'panel')
    uv_planar(P.bm, front, at(0, 0), ex, ew, iw, ih, 'icp')
    for side in (-1, 1):
        for k in range(5):                                # cooling ribs of the box behind the face
            P.patch(lambda b: facet_box(b, 'C', side * (iw / 2 + 0.001), w - 0.048 + k * 0.024, 0.005, 0.012, 0.012, idp - 0.018, 0.0012), 'black')
        for y in (0.006, ih - 0.006):
            screw(P, at(iw / 2 + side * (iw / 2 - 0.006), y), en, 0.0026)
    size = 0.0165
    cells = [(0.011 + k * (iw - 0.022) / 8, ih - 0.016) for k in range(9)] + [(0.018 + (k % 3) * 0.024, ih - 0.043 - (k // 3) * 0.022) for k in range(12)]
    for x, y in cells:
        fs = P.new_faces(lambda b: rbox(b, at(x, y) + en * 0.0012, (size, size, 0.0042), frame_rot(ex, ew, en), 0.0013))
        uv_patch(P.bm, fs, 'key')
        uv_planar(P.bm, [f_ for f_ in fs if f_.normal.dot(en) > 0.9], at(0, 0), ex, ew, iw, ih, 'icp')
    u0, u1, v0, v1 = L.ICP_WIN
    for k in range(5):
        c = at(0.0930, v1 - (k + 0.5) * (v1 - v0) / 5)
        rod(P, c, c + en * 0.0008, 0.0072, 'black', seg=16)
        rod(P, c, c + en * 0.0036, 0.0055, 'key', 0.0048, 16)
    m = 0.0016
    for x, y, sx, sy in (((u0 + u1) / 2, v1 + m, u1 - u0 + 4 * m, 2 * m), ((u0 + u1) / 2, v0 - m, u1 - u0 + 4 * m, 2 * m), (u0 - m, (v0 + v1) / 2, 2 * m, v1 - v0), (u1 + m, (v0 + v1) / 2, 2 * m, v1 - v0)):
        P.patch(lambda b: rbox(b, at(x, y) + en * 0.001, (sx, sy, 0.004), frame_rot(ex, ew, en), 0.0010), 'bezel')
    for k in range(1, 5):
        P.patch(lambda b: rbox(b, at((u0 + u1) / 2, v1 - k * (v1 - v0) / 5) + en * 0.0012, (u1 - u0, 0.0014, 0.0026), frame_rot(ex, ew, en)), 'black')


def _controls(P):
    for region, cu, cv, kind in json.load(open(os.path.join(SRC, 'cockpit_controls.json'))):
        if region == 'breakers':
            o, ex, ey, n = P.breakers
            control(P, o + ex * cu + ey * cv, n, ex, kind)
            continue
        if region in ('lcon', 'rcon'):
            side = -1 if region == 'lcon' else 1
            p, n = W(side * (L.CON_X[0] + cv), L.CON_S[0] + cu, L.CON_Z + 0.004), Vector((0, 0, 1))
            ex, ey = Vector((0, -side, 0)), Vector((side, 0, 0))          # read from the seat, the outboard side up
        else:
            facet = region[4]
            u0, u1, w0, w1 = L.facet_range(facet)
            ex, ey, n = FAX(facet)
            p = FP(facet, u1 - cu if facet == 'L' else u0 + cu, w0 + cv, 0.007)
            if facet == 'L':
                ex = -ex
        if kind != 'button':
            control(P, p, n, ex, kind)
            continue
        fs = P.new_faces(lambda b: rbox(b, p + n * 0.0014, (0.026, 0.017, 0.0042), frame_rot(ex, ey, n), 0.0012, 2))
        uv_patch(P.bm, fs, 'bezel')
        mw, mh = L.ART_REGIONS[region][1]
        front = [f for f in fs if f.normal.dot(n) > 0.9]
        if region == 'lcon':
            uv_planar(P.bm, front, W(-L.CON_X[0], L.CON_S[0], 0), (0, -1, 0), (-1, 0, 0), mw, mh, region, flip_u=True)
        else:
            uv_planar(P.bm, front, p - cu * ex - cv * ey, ex, ey, mw, mh, region)


def _pedal(sx, mats):
    """Hangs from a cross tube and swings about it, the boot on it: cast frame with three grip bars."""
    name = 'cockpit_pedal_' + ('L' if sx < 0 else 'R')
    hinge, pad = W(sx * 0.175, L.PEDAL[0] - 0.10, L.PEDAL[1] + 0.20), W(sx * 0.175, *L.PEDAL)
    tilt = Matrix.Rotation(-L.PEDAL_TILT, 3, 'X')
    F = Part()
    outline = [Vector((x, 0, z)) for x, z in ((-0.050, -0.092), (0.050, -0.092), (0.054, 0.040), (0.036, 0.092), (-0.036, 0.092), (-0.054, 0.040), (-0.050, -0.092))]
    tube(F, [pad + tilt @ (p + Vector((0, 0.006, 0))) for p in outline], 0.0082, 'metal', hint=(0, 1, 0.1), sides=8)
    for z in (-0.060, -0.030, 0.0, 0.030, 0.060):
        half = 0.051 if z < 0.05 else 0.046
        F.patch(lambda b: rbox(b, pad + tilt @ Vector((0, 0.004, z)), (half * 2, 0.010, 0.014), tilt, 0.003, 2), 'metal')
        F.patch(lambda b: rbox(b, pad + tilt @ Vector((0, -0.001, z)), (half * 1.8, 0.005, 0.008), tilt, 0.0015), 'rubber')
    for x in (-0.036, 0.036):
        rod(F, hinge + Vector((x, 0, 0)), pad + tilt @ Vector((x, 0.012, 0.05)), 0.0095, 'metal', 0.0080, 10)
    rod(F, hinge + Vector((-0.046, 0, 0)), hinge + Vector((0.046, 0, 0)), 0.0185, 'metal', seg=14)
    return name, G.pivot_object(name, F.bm, hinge, (1, 0, 0), (0, 0, 1), materials=[mats['art']]), hinge


def build_cockpit(mats):
    """mats: 'art' (cockpit art material), 'screen', 'hud', 'hudglass'.  Returns dict name -> object; all
    parented to the `interior` empty."""
    import ckhood as H
    import cksides as S
    P = Part()
    bm = P.bm
    objs = {}
    _panel(P)
    for name, (facet, u, w, aw, ah) in L.DISPLAYS.items():
        _display(P, name, facet, u, w, aw, ah)
    # landing gear handle: a node of its own, it follows the gear. Lever with a wheel-shaped knob, here DN
    ex, ew, en = FAX('L')
    gb = FP('L', 0.259, 0.137, -0.004)
    gt = gb + en * 0.066 + ew * -0.034
    H2 = Part()
    rod(H2, gb, gt, 0.0062, 'chrome', 0.0055, 12)
    ring(H2, gt + en * 0.004, en, 0.0165, 0.0078, 'rubber', 24, 10)
    rod(H2, gt - en * 0.003, gt + en * 0.012, 0.0125, 'metal', 0.0110, 18)
    rod(H2, gt + en * 0.011, gt + en * 0.0135, 0.0050, 'red', seg=12)
    objs['cockpit_gear'] = G.pivot_object('cockpit_gear', H2.bm, gb, -ex, ew, materials=[mats['art']])
    # sub-panels: (art corner to corner in textures.draw_panels), standby display, ICP
    _subpanel(P, 'L', L.WING_W - 0.075, L.W_BOT_C + 0.336, 0.138, 0.072)
    _subpanel(P, 'L', L.WING_W - 0.046, L.W_BOT_C + 0.190, 0.084, 0.200)
    _subpanel(P, 'R', 0.253, L.W_BOT_C + 0.200, 0.086, 0.220)
    P.patch(lambda b: facet_box(b, 'L', 0.259, 0.137, 0.014, 0.100, 0.006, 0.0076, 0.0005), 'black')
    f, u, w, aw, ah = L.SFD
    _bezel(P, f, u, w, aw, ah, 0.010, 0.012)
    _frame(P, f, u, w, aw, ah, 0.012, 0.0042)
    _icp(P)
    H.warning_lights(P)
    H.hood(P)
    H.hud(P)
    H.deck(P)
    S.rails(P)
    S.walls(P)
    S.shoulders(P)
    S.consoles(P)
    S.floor(P)
    S.bulkhead(P)
    _controls(P)
    for sx in (-1, 1):
        name, ob, hinge = _pedal(sx, mats)
        objs[name] = ob
        rod(P, hinge - Vector((0.085, 0, 0)), hinge + Vector((0.085, 0, 0)), 0.013, 'chrome', seg=14)
        for dx in (-0.072, 0.072):
            box(P, hinge + Vector((dx, 0.05, 0.0)), (0.014, 0.150, 0.052), 'tub', bevel=0.004, segs=2)
    _seat(P)

    # ---------------------------------------------------------------- finish the static shell
    G.weld(bm, 1e-6)
    for f in bm.faces:
        f.normal_update()
    G.smooth_sharp(bm, 35)
    objs['ck_main'] = G.new_object('ck_main', bm, [mats['art']])

    objs['cockpit_stick'] = _stick(mats)
    objs['cockpit_throttle'] = _throttle(mats)

    # ---------------------------------------------------------------- screens (UV 0..1, u left->right, v up)
    for name, (facet, u, w, aw, ah) in L.DISPLAYS.items():
        d = 0.003 + (L.PMFD_STANDOFF if name == 'screen_pmfd' else 0)
        quads = [((facet, u, w, aw, ah, d), (0, 1, 0, 1))]
        if name == 'screen_ufd_R':                        # one canvas and one draw for the alert page, the standby display and the ICP
            quads = [(quads[0][0], (0, 1, L.PAGE_V, 1)), ((*L.SFD, 0.003), L.SFD_UV)]
            u0, u1, v0, v1 = L.ICP_WIN
            _, iu, iw_, iw, ih, idp = L.ICP
            quads.append((('C', iu - iw / 2 + (u0 + u1) / 2, iw_ - ih / 2 + (v0 + v1) / 2, u1 - u0, v1 - v0, idp + 0.0012), L.ICP_UV))
        objs[name] = _screen(name, quads, mats['screen'])
    hb, ht = W(0, *L.HUD_B), W(0, *L.HUD_T)
    hup = (ht - hb).normalized()
    hx = Vector((1, 0, 0))
    hn = hx.cross(hup).normalized()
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
    import crew_chest
    import ckseat
    crew, room = Crew('flight'), objs['interior']
    sx, ss, sz = L.STICK
    lean = Matrix.Rotation(math.radians(12), 3, 'X') @ Matrix.Rotation(math.radians(-8), 3, 'Y')      # as the grip
    at = W(sx, ss, sz) + Vector((0, 0.012, 0.065)) + lean @ Vector((0, 0.002, 0.072))
    elbow = W(0.440, 4.512, 0.408)
    wrist = crew.hand(objs['cockpit_stick'], 'R', 'stick', at=at, turn=lean.to_quaternion(), elbow=elbow)
    crew.sleeve(room, 'R', wrist, elbow)
    ends = elbow, W(0.215, 4.710, 0.625)
    joints = [(*ends, crew.upper_arm(room, 'R', *ends))]
    tilt = Matrix.Rotation(math.radians(-10), 3, 'X')
    at = W(L.THROTTLE[0], L.THROTTLE[1], L.CON_Z - 0.10 + 0.214) + tilt @ Vector((0, -0.011, 0.008))
    elbow = W(-0.448, 4.530, 0.404)
    wrist = crew.hand(objs['cockpit_throttle'], 'L', 'throttle', at=at, turn=tilt.to_quaternion(), elbow=elbow)
    crew.sleeve(room, 'L', wrist, elbow)
    ends = elbow, W(-0.215, 4.710, 0.625)
    joints.append((*ends, crew.upper_arm(room, 'L', *ends)))
    suit, spine = crew.parts['thigh_flight_R'].materials[0], Matrix.Translation(W(0, 4.690, 0.632)) @ Matrix.Rotation(math.radians(15), 4, 'X')
    G.set_parent(crew_chest.build(suit, spine, Matrix.Translation(W(0, 4.545, 0.200))), room)
    G.set_parent(crew_chest.shoulders(suit, spine, joints), room)
    G.set_parent(ckseat.build(suit), room)
    for side, sign in (('L', -1), ('R', 1)):
        knee = W(sign * 0.226, 4.085, 0.205)
        crew.thigh(room, side, W(sign * 0.115, 4.500, 0.205), knee)
        toes = Matrix.Rotation(math.pi / 2 - L.PEDAL_TILT, 3, 'X')
        ankle = crew.boot(objs['cockpit_pedal_' + side], side, at=W(sign * 0.175, *L.PEDAL), turn=toes.to_quaternion())
        crew.shin(room, side, knee, ankle)


def _screen(name, quads, mat):
    b = bmesh.new()
    uv = b.loops.layers.uv.verify()
    for (facet, u, w, aw, ah, d), (u0, u1, v0, v1) in quads:
        side = -1 if facet == 'L' else 1
        c = [FP(facet, u + side * x * aw / 2, w + y * ah / 2, d) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f = G.bm_poly(b, c)
        for l, t in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
            l[uv].uv = t
        if f.normal.dot(FAX(facet)[2]) < 0:
            f.normal_flip()                               # (reverses the loop order only: the UVs stay with their corners)
    return G.new_object(name, b, [mat])


def _loft(P, origin, rot, sections, patch, n=20, power=2.6):
    """Superellipse sections (height, half width, half depth, dx, dy) along rot's Z, closed at both ends."""
    rows = []
    for h, a, b, dx, dy in sections:
        row = []
        for k in range(n):
            t = k * math.tau / n
            c, s_ = math.cos(t), math.sin(t)
            row.append(origin + rot @ Vector((dx + a * math.copysign(abs(c) ** (2 / power), c), dy + b * math.copysign(abs(s_) ** (2 / power), s_), h)))
        rows.append(row)
    P.patch(lambda b: G.bm_grid(b, np.array(rows), closed_v=True, flip=True), patch)
    P.patch(lambda b: G.bm_poly(b, rows[-1]), patch)
    P.patch(lambda b: G.bm_poly(b, rows[0], flip=True), patch)


def _stick(mats):
    """Side stick (pivot at its base, local X lateral): bellows, shaft and a moulded grip with its switches."""
    sp = W(*L.STICK)
    S = Part()
    rot = Matrix.Rotation(math.radians(12), 3, 'X') @ Matrix.Rotation(math.radians(-8), 3, 'Y')
    rings = []
    for k in range(9):                                    # bellows
        r = 0.050 - k * 0.0036
        rings += [(k * 0.0062, r), (k * 0.0062 + 0.0031, r - 0.0052)]
    rows = [[sp + Vector((r * math.cos(a), r * math.sin(a) + h * 0.12, h + 0.004)) for a in np.linspace(0, math.tau, 28, endpoint=False)] for h, r in rings]
    S.patch(lambda b: G.bm_grid(b, np.array(rows), closed_v=True, flip=True), 'rubber')
    rod(S, sp + Vector((0, 0.004, 0.045)), sp + Vector((0, 0.012, 0.075)), 0.0150, 'metal', seg=16)
    g0 = sp + Vector((0, 0.012, 0.065))
    _loft(S, g0, rot, [(0.000, 0.019, 0.024, 0, 0), (0.006, 0.0225, 0.029, 0, 0), (0.014, 0.0225, 0.029, 0, 0), (0.018, 0.0185, 0.025, 0, 0), (0.045, 0.0195, 0.0265, 0, 0), (0.080, 0.0200, 0.0270, 0, -0.001),
                         (0.110, 0.0190, 0.0245, 0, -0.001), (0.128, 0.0205, 0.0255, 0, -0.002), (0.140, 0.0235, 0.0285, 0, -0.004), (0.158, 0.0235, 0.0290, 0, -0.005), (0.166, 0.0205, 0.0255, 0, -0.005)], 'grip')
    for k in range(3):                                    # finger grooves
        ring(S, g0 + rot @ Vector((0, 0.003, 0.034 + k * 0.024)), rot @ Vector((0, 0, 1)), 0.0215, 0.0022, 'rubber', 22, 6)
    S.patch(lambda b: rbox(b, g0 + rot @ Vector((0, 0.031, 0.108)), (0.013, 0.012, 0.030), rot, 0.004, 2), 'black')      # trigger
    n = rot @ Vector((0, 0, 1))
    head = g0 + rot @ Vector((0, -0.005, 0.1655))
    for x, y, r, h, patch in ((-0.010, 0.010, 0.0072, 0.006, 'gray'), (0.011, 0.008, 0.0058, 0.005, 'red'), (0.000, -0.011, 0.0078, 0.007, 'black')):
        c = head + rot @ Vector((x, y, 0))
        rod(S, c - n * 0.001, c + n * 0.0014, r * 1.25, 'black', seg=18)
        rod(S, c, c + n * h, r * 0.86, patch, r, 18)
        if patch != 'red':                                # castellated hats
            for k in range(4):
                a = k * math.pi / 2
                S.patch(lambda b: rbox(b, c + n * h + rot @ Vector((r * .55 * math.cos(a), r * .55 * math.sin(a), 0.0006)), (r * .5, r * .34, 0.0018), rot @ Matrix.Rotation(a, 3, 'Z'), 0.0004), patch)
    rear = g0 + rot @ Vector((0, -0.032, 0.150))
    rod(S, rear, rear + rot @ Vector((0, -0.006, 0)), 0.0065, 'amber', 0.0055, 14)
    side = g0 + rot @ Vector((-0.0225, 0.002, 0.150))
    rod(S, side, side + rot @ Vector((-0.005, 0, 0)), 0.0062, 'gray', 0.0052, 14)
    for z in (0.010, 0.150):
        screw(S, g0 + rot @ Vector((0.0232, 0.004, z)), rot @ Vector((1, 0, 0)), 0.0026)
    return G.pivot_object('cockpit_stick', S.bm, sp, (1, 0, 0), (0, 0, 1), materials=[mats['art']])


def _throttle(mats):
    """Two levers with joined grips (pivot under the console)."""
    tp = W(L.THROTTLE[0], L.THROTTLE[1], L.CON_Z - 0.10)
    T = Part()
    trot = Matrix.Rotation(math.radians(-10), 3, 'X')
    for sx in (-1, 1):
        dx = sx * 0.0183
        T.patch(lambda b: rbox(b, tp + Vector((dx, 0, 0.090)), (0.0085, 0.024, 0.200), None, 0.002), 'steel')
        c = tp + Vector((dx, 0, 0.206)) + trot @ Vector((0, 0, 0))
        _loft(T, c, trot, [(-0.024, 0.0100, 0.022, 0, 0.004), (-0.018, 0.0150, 0.032, 0, 0.002), (0.000, 0.0172, 0.0400, 0, 0), (0.024, 0.0172, 0.0415, 0, -0.002), (0.044, 0.0172, 0.0400, 0, -0.004), (0.054, 0.0150, 0.0360, 0, -0.004), (0.059, 0.0110, 0.0300, 0, -0.004)], 'throttle', 24, 3.4)
        for j in range(5):
            T.patch(lambda b: rbox(b, c + trot @ Vector((0, -0.022 + j * 0.0085, 0.0592)), (0.021, 0.0032, 0.0026), trot, 0.0008), 'rubber')
        T.patch(lambda b: rbox(b, c + trot @ Vector((sx * 0.0168, 0.004, 0.012)), (0.0026, 0.052, 0.024), trot, 0.0010), 'grip')
    c = tp + Vector((0.0365, 0, 0.206))
    ax = Vector((1, 0, 0))
    for y, z, r, patch in ((0.020, 0.030, 0.0100, 'gray'), (-0.006, 0.034, 0.0070, 'black'), (-0.024, 0.026, 0.0062, 'amber')):      # thumb switches
        q = c + trot @ Vector((0, y, z))
        rod(T, q - ax * 0.003, q + ax * 0.0016, r * 1.25, 'black', seg=18)
        rod(T, q, q + ax * 0.0075, r * 0.85, patch, r, 18)
    q = c + trot @ Vector((0.0005, 0.006, -0.002))
    T.patch(lambda b: rbox(b, q, (0.008, 0.026, 0.014), trot, 0.003, 2), 'grip')
    return G.pivot_object('cockpit_throttle', T.bm, tp, (1, 0, 0), (0, 0, 1), materials=[mats['art']])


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

    upright = []

    def metal(b):
        for sx in (-1, 1):
            poly = [(4.20, -0.20), (4.20, 0.17), (4.24, 0.22), (4.52, 0.25), (4.80, 0.40), (4.84, 0.36), (4.84, -0.20)]
            G.bm_extrude_polygon(b, [(Y(s), z) for (s, z) in poly], (sx * sh - 0.017, 0, 0), (0, 1, 0), (0, 0, 1), 0.034)
        rbox(b, W(0, 4.22, -0.02), (2 * sh - 0.03, 0.035, 0.34), bevel=0.01)
        rbox(b, W(0, 4.45, -0.12), (2 * sh - 0.04, 0.50, 0.16), bevel=0.02, segs=2)
        rbox(b, W(0, 4.44, 0.01), (2 * sh - 0.07, 0.46, 0.05), bevel=0.012)
        low = set(b.faces)
        rbox(b, SB(0.45, -0.07), (2 * sh - 0.04, 0.06, 0.95), rot=rotB, bevel=0.015)
        for sx in (-1, 1):
            rbox(b, SB(0.55, -0.13, sx * 0.165), (0.045, 0.05, 1.24), rot=rotB, bevel=0.008)
        G.bm_cylinder(b, SB(-0.1, -0.12), SB(0.95, -0.12), 0.035, seg=12)
        rbox(b, SB(0.84, 0.02), (0.18, 0.05, 0.05), rot=rotB, bevel=0.01)
        upright.extend(f for f in b.faces if f not in low)
        G.bm_cylinder(b, W(-0.27, 4.80, -0.12), W(-0.27, 4.80, 0.22), 0.035, seg=12)
    P.patch(metal, 'seat')
    uv_patch(bm, upright, 'upright')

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
    uv_patch(bm, [f for f in fs if (f.calc_center_median() - sb0).dot(back) > 0.80], 'headrest')
    for sign in (-1, 1):
        # Webbing lies over both cushion sections, with the tongue and adjuster proud of the fabric.
        # It begins behind the pilot's back: over the shoulders runs that of the vest (ckseat.py has the slots it comes out of).
        centres = [SB(h, d, sign * x) for h, d, x in ((0.53, 0.050, 0.083), (0.51, 0.052, 0.083), (0.34, 0.056, 0.085),
                   (0.18, 0.060, 0.11), (0.075, 0.055, 0.13))]
        centres += [W(sign * x, st, h) for x, st, h in ((0.13, 4.57, 0.134), (0.12, 4.48, 0.126),
                                                          (0.085, 4.39, 0.13))]
        rows = [[c + Vector((dx, 0, 0)) for dx in (-0.021, 0.021)] for c in centres]
        P.patch(lambda b: G.bm_grid(b, np.array(rows), flip=True), 'khaki')
        for dx in (-0.017, 0.017):
            tube(P, [c + Vector((dx, 0.001, 0.001)) for c in centres], 0.001, 'olive',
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
        tube(P, pts, 0.010, 'yellow', hint=(1, 0, 0), sides=10)
        for j in (1, 2, 4, 6, 7):
            tube(P, [pts[j].lerp(pts[j + 1], t) for t in (0.30, 0.57)],
                  0.0104, 'rubber', hint=(1, 0, 0), sides=10)
    P.patch(lambda b: [rbox(b, W(sx * sh, 4.46, 0.26), (0.05, 0.30, 0.02), bevel=0.006) for sx in (-1, 1)], 'rubber')
