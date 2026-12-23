"""F-22 cockpit: the hood round the instrument panel, the warning lights under its lip and the HUD on top.

cockpit_ground.jpg (credited in cockpit.py): a stiff shell a hand's width deep wraps the panel like a cowl. It runs over the
displays, round the upper corners and down to the consoles; its padded edge is blue, rubbed pale where hands hold on."""
import math

import numpy as np
from mathutils import Vector

import cklayout as L
import geom as G
from ckgeo import FAX, FP, W, box, frame_rot, grid, plate, ring, rod, screw, spline, tube
from geom import Y, lerp

N = 61                       # points round the hood
WALL = 0.013                 # thickness of the shell at the lip


def _curve(half):
    return spline([(-x, s, z) for x, s, z in half[:0:-1]] + list(half), N)


def _root():
    """Along the edge of the panel, just behind its face."""
    half = [FP('C', 0, 0.43, -0.012), FP('C', 0.13, 0.43, -0.012)]
    half += [FP('R', u, w, -0.012) for u, w in ((0.10, 0.430), (0.222, 0.430), (0.266, 0.400), (0.300, 0.325), (0.300, 0.170), (0.300, -0.030))]
    return _curve([(p.x, L_S(p), p.z) for p in half])


def L_S(p):
    return G.Y0 - p.y


def hood(P):
    lip, nose, root = _curve(L.HOOD_LIP), _curve(L.HOOD_NOSE), _root()
    to = lambda c: [W(*p) for p in c]
    lip, nose, root = to(lip), to(nose), to(root)
    out = []                 # away from the panel, square to the lip
    for i in range(N):
        t = lip[min(i + 1, N - 1)] - lip[max(i - 1, 0)]
        out.append(Vector((-t.z, 0, t.x)).normalized())
    rows = []
    for t in np.linspace(0, 1, 11):
        swell = 0.016 * math.sin(math.pi * t ** 0.8)
        rows.append([nose[i].lerp(lip[i], t) + out[i] * swell for i in range(N)])
    grid(P, rows, 'hood', toward=W(0, 3.7, 3.0))
    # sewn seam a finger's width before the edge, and the rolled edge itself
    for k in (0.93,):
        tube(P, [nose[i].lerp(lip[i], k) + out[i] * 0.0036 for i in range(N)], 0.0017, 'welt', hint=(0, 1, 0), sides=5)
    aft = Vector((0, -1, 0))
    edge = [lip[i] - out[i] * WALL * 0.5 for i in range(N)]
    roll = [[edge[i] + out[i] * (WALL * 0.5 * math.cos(a)) + aft * (0.010 * math.sin(a)) for i in range(N)] for a in np.linspace(0, math.pi, 7)]
    grid(P, roll, 'edge', toward=W(0, 5.0, 0.5))
    # deep inside: two steps from the lip to the panel's edge
    inner = [lip[i] - out[i] * WALL for i in range(N)]
    step = [inner[i].lerp(root[i], 0.42) - out[i] * 0.004 for i in range(N)]
    grid(P, [inner, step], 'liner')
    grid(P, [step, [p + o * 0.006 for p, o in zip(step, out)]], 'black')
    grid(P, [[p + o * 0.006 for p, o in zip(step, out)], root], 'liner')
    for i in range(3, N - 3, 3):                      # retaining screws, inside the lip and along its top
        n = -out[i]
        screw(P, inner[i].lerp(step[i], 0.45) + n * 0.0004, n, 0.0036)
    for i in range(2, N - 2, 4):
        if abs(lip[i].x) > 0.03:
            t = 0.80
            screw(P, nose[i].lerp(lip[i], t) + out[i] * (0.016 * math.sin(math.pi * t ** 0.8) + 0.0002), out[i], 0.0040)
    for sign in (-1, 1):
        # louvred demister outlets on the shoulders, ahead of the combiner
        c = W(sign * 0.272, 3.640, 0.6405)
        tilt = frame_rot(Vector((1, 0, -sign * 0.10)).normalized(), Vector((0, 1, 0)), Vector((sign * 0.10, 0, 1)).normalized())
        box(P, c, (0.120, 0.080, 0.012), 'black', tilt, 0.004, 2)
        for k in range(7):
            box(P, c + tilt @ Vector((0, (k - 3) * 0.0098, 0.0065)), (0.106, 0.0040, 0.0044), 'bezel', tilt, 0.001)
    # end plates: the hood stands on the consoles
    for i in (0, N - 1):
        grid(P, [[nose[i], lip[i]], [nose[i] - out[i] * 0.02, inner[i]]], 'black', toward=W(0, 4.2, -2))
    return lip, inner, out


def warning_lights(P):
    x, s, z = L.MASTER
    ex, ew, en = FAX('C')
    for sign in (-1, 1):
        c = W(sign * x, s, z)
        rot = frame_rot(ex, ew, en)
        box(P, c - en * 0.020, (0.062, 0.034, 0.046), 'gray', rot, 0.004, 2)
        w, h = L.ART_REGIONS['master'][1]
        plate(P, c - ex * w / 2 - ew * h / 2 + en * 0.0028, ex, ew, w, h, 0.0022, 'master', bevel=0.0006)
        for k in (-1, 1):
            screw(P, c + ex * k * 0.0285 + en * 0.003, en, 0.0018, slot=False)


def hud(P):
    """Projector housing on the hood and the frame of the combiner. The glass itself belongs to f22.glb: position and size stay."""
    hb, ht = W(0, *L.HUD_B), W(0, *L.HUD_T)
    hup = (ht - hb).normalized()
    hx = Vector((1, 0, 0))
    hn = hx.cross(hup).normalized()
    s0, s1, hw = L.HUD_BOX
    c = W(0, (s0 + s1) / 2, 0.650)
    box(P, c, (hw, s1 - s0, 0.046), 'black', bevel=0.011, segs=3)
    box(P, c + Vector((0, 0, 0.022)), (hw - 0.05, s1 - s0 - 0.05, 0.008), 'bezel', bevel=0.003, segs=2)
    p = W(0, 3.645, 0.676)
    rod(P, p, p + Vector((0, 0, 0.004)), 0.072, 'black', 0.070, 40)
    rod(P, p + Vector((0, 0, 0.003)), p + Vector((0, 0, 0.0055)), 0.062, 'glass', 0.060, 40)
    ring(P, p + Vector((0, 0, 0.004)), (0, 0, 1), 0.066, 0.0042, 'bezel', 40, 8)
    for a in range(8):
        q = p + Vector((0.0775 * math.cos(a * math.pi / 4 + .39), 0.0775 * math.sin(a * math.pi / 4 + .39), 0.0002))
        screw(P, q, (0, 0, 1), 0.0030)
    for sx in (-1, 1):
        for y in (-0.13, 0.0, 0.13):
            screw(P, c + Vector((sx * (hw / 2 - 0.013), y, 0.0232)), (0, 0, 1), 0.0040)
    box(P, hb - hup * 0.010, (L.HUD_W + 0.030, 0.036, 0.024), 'black', frame_rot(hx, hn, hup), 0.006, 2)
    height, width = (ht - hb).length, L.HUD_W / 2 + 0.005
    arch = [hb - hx * width]
    arch += [hb - hx * width * math.cos(a) + hup * height * (0.62 + 0.38 * math.sin(a)) for a in np.linspace(0, math.pi, 49)]
    arch.append(hb + hx * width)
    tube(P, arch, 0.0070, 'bezel', hint=hn, sides=10)
    tube(P, [q - hn * 0.0062 for q in arch], 0.0014, 'line', hint=hn, sides=5)
    for sign in (-1, 1):
        pin = hb + hx * sign * width
        # cast bracket: a wide foot on the hood sweeps up in a hollow curve and holds the glass at its edge
        front = [(-0.082 + 0.070 * math.sin(a), 0.205 * (1 - math.cos(a))) for a in np.linspace(0, math.pi / 2, 9)]
        prof = [(0.020, 0.0), (0.017, 0.120), (0.010, 0.212), (-0.006, 0.218)] + front[::-1]
        P.patch(lambda b: G.bm_extrude_polygon(b, prof, pin - hx * 0.0060, hn, hup, 0.012), 'bezel')
        inner = [(0.012, 0.020), (0.010, 0.110), (0.004, 0.180), (-0.008, 0.170)] + [(-0.052 + 0.044 * math.sin(a), 0.020 + 0.150 * (1 - math.cos(a))) for a in np.linspace(math.pi / 2, 0, 7)]
        for side in (-1, 1):                          # raised web on both faces
            o = pin + hx * (side * 0.0062 - 0.0010)
            P.patch(lambda b: G.bm_extrude_polygon(b, inner, o, hn, hup, 0.002), 'grip')
        for h, d in ((0.026, 0.004), (0.112, 0.005), (0.196, 0.002)):
            q = pin + hup * h + hn * d
            rod(P, q - hx * 0.0098, q + hx * 0.0098, 0.0072, 'metal', seg=14)
            rod(P, q - hx * 0.0106, q + hx * 0.0106, 0.0034, 'black', seg=6)
        box(P, pin + hn * -0.030 + hup * 0.006, (0.030, 0.110, 0.014), 'grip', frame_rot(hx, hn, hup), 0.004, 2)
        for d in (-0.074, -0.052):
            screw(P, pin + hn * d + hup * 0.0132 + hx * sign * 0.010, hup, 0.0034)


def deck(P):
    """The dark deck between the hood and the windscreen."""
    import oml as O
    rows = []
    for s in np.linspace(O.S_CAN0 + 0.03, L.GLARE_S[0] + 0.02, 14):
        xs, zs = O.can_x(s) - 0.01, O.can_zs(s)
        zc = lerp(zs + 0.02, 0.632, G.smoothstep(O.S_CAN0, L.GLARE_S[0], s) ** 0.8)
        rows.append([W(u * xs, s, lerp(zc, zs, abs(u) ** 3)) for u in np.linspace(-1, 1, 11)])
    fs = grid(P, rows, 'black', toward=W(0, 3.4, 3))
    from ckgeo import uv_planar
    uv_planar(P.bm, fs, W(-0.6, L.GLARE_S[0], 0), (1, 0, 0), (0, 1, 0), 1.2, 1.1, 'deck')
    # and beside the hood, down to the sill
    for sign in (-1, 1):
        rows = []
        for s in np.linspace(3.43, 4.03, 9):
            t = (s - 3.43) / 0.60
            inner = Vector((sign * lerp(0.425, 0.452, t), Y(s), lerp(0.545, 0.520, t)))
            rows.append([inner, W(sign * (O.can_x(s) - 0.045), s, O.can_zs(s) - 0.020)])
        grid(P, rows, 'black', toward=W(0, 3.7, 3))
