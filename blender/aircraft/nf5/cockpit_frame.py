"""Structure round the pilot of the NF-5A: windscreen arch, canopy frame, sills, side walls and what hangs on them.
Shapes after photographs of a CF-5 cockpit (Balcer, CFB Borden, CC BY 2.5: CF-5_cockpit_CFB_Borden_1/2/3.jpg on Wikimedia
Commons) and of the F-5A(G) flight deck (Gulosten, CC BY-SA 4.0). Sizes are read off the pictures: estimates. Seen there: the
arch with its bolts, longeron, wall panels, air outlet, canopy handle and CAUTION plate on the right. Not seen, drawn as usual for
the type: hooks and push rod on the canopy rail, grab handle, chart pocket, junction box, elbow pads, the bulkhead behind the seat.
fixed() stays with the airframe; canopy() is modelled closed and turns with the canopy (cockpit.py MOVING). It covers the
bare inner side of the canopy frame of the exterior model, which stays as it is."""
import math

import numpy as np

import geom as G
from geom import tube
from cockpit_base import (
    BEZEL, CK_S0, DARK, DS, DZ, LEATHER, METAL, OLIVE, PAD, RAIL, RUBBER, SEAL, TUB, WHITE, WS_BOW, YELLOW,
    block, canopy_section, mirror, placed, rim, rounded_box, screw, sill, toward,
)
from cockpit_layout import CONSOLE_Z

WEB = WS_BOW + 0.038                       # the face of the arch that looks aft, with its row of bolts
C0 = G.CANOPY_S0 - DS                      # front edge of the canopy frame
C1 = G.CK_S1 - DS - 0.008                  # its end at the sill
KNEE = 0.060                               # the wall bends this high above the consoles


def along(P, step, start=0.0):
    """Points at even distances along a polyline, with the direction there."""
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    at = np.arange(start or step / 2, d[-1] - step / 4, step)
    Q = np.stack([np.interp(at, d, P[:, k]) for k in range(3)], -1)
    e = np.stack([np.interp(at + 0.004, d, P[:, k]) - np.interp(at - 0.004, d, P[:, k]) for k in range(3)], -1)
    return Q, e / np.linalg.norm(e, axis=1)[:, None]


# ---------------------------------------------------------------------------------------------------- windscreen arch
def arch():
    md = G.MD()
    # rolled front edge, inner flange, chamfer, web with the bolts, step for the rubber
    profile = [(0.004, 0.050), (0.009, 0.055), (0.027, 0.056), (0.034, 0.053), (0.038, 0.047), (0.038, 0.022), (0.042, 0.018), (0.050, 0.017), (0.050, 0.004)]
    md.add(toward(G.grid([canopy_section(WS_BOW + s, n=22, inset=d) for s, d in profile])), RAIL)
    md.add(tube(canopy_section(WS_BOW + 0.053, n=22, inset=0.013), 0.0058, n=6), RUBBER)
    web = canopy_section(WEB, n=60, inset=0.035)
    for p, t in zip(*along(web, 0.062)):
        md.add(screw(p, (1, 0, 0), 0.0040, 'bolt'))
    flange, deeper = canopy_section(WS_BOW + 0.018, n=60, inset=0.056), canopy_section(WS_BOW + 0.018, n=60, inset=0.066)
    pts, _ = along(flange, 0.062, 0.062)
    inner, _ = along(deeper, 0.062 * len(pts) / (len(pts) + 0.4), 0.060)
    for p, q in zip(pts, inner):
        md.add(screw(p, q - p, 0.0030))
    # joint plates of the arch, and its feet on the sills
    n = len(web)
    for k in (int(n * 0.27), int(n * 0.73)):
        t = web[k + 1] - web[k - 1]
        md.add(block(web[k], (1, 0, 0), (0.078, 0.023, 0.0045), 0.004, 0.0012, t), TUB)
        t /= np.linalg.norm(t)
        for u in (-0.030, -0.011, 0.011, 0.030):
            md.add(screw(web[k] + t * u + [0.0035, 0, 0], (1, 0, 0), 0.0034))
    for sd in (-1, 1):
        y, z = sill(WS_BOW + 0.03)
        foot = rounded_box((WS_BOW + 0.030, sd * (y - 0.046), z + 0.022), (0.060, 0.034, 0.046), 0.008, 0.004)
        md.add(foot, RAIL)
        for dz in (0.010, 0.032):
            md.add(screw((WS_BOW + 0.058, sd * (y - 0.046), z + dz), (1, 0, 0), 0.0045, 'bolt'))
    # three mirrors on ball joints
    bow = canopy_section(WS_BOW + 0.030, n=24, inset=0.015)
    for y in (-0.19, 0, 0.19):
        z = np.interp(y, bow[:, 1], bow[:, 2])
        a = 0.48 * y / 0.19
        back = np.array([WS_BOW + 0.056, y, z - 0.044])
        md.add(block((WEB, y, z - 0.024 + 0.004), (1, 0, 0), (0.026, 0.020, 0.005), 0.004, 0.0015, (0, 1, 0)), BEZEL)
        md.add(tube([(WEB + 0.003, y, z - 0.022), (WEB + 0.012, y, z - 0.030), back], 0.0036, n=7), METAL)
        turn = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1.0]])
        shell = rounded_box((0, 0, 0), (0.037, 0.081, 0.010), 0.0095, 0.0024, 5)
        md.add(shell.transformed(lambda V: np.column_stack((V[:, 2], V[:, 1], -V[:, 0])) @ turn + [WS_BOW + 0.0585, y, z - 0.044]), BEZEL)
    return md


# ------------------------------------------------------------------------------------------------------- canopy frame
def _row(station, d):
    """The canopy surface d inside its skin; station(k) gives s for each point of the half section."""
    return G.canopy_rows((station, station), -d, 1)[0] - [DS, 0, DZ]


def _rail(s, v, d):
    """Point of the straight lower member: v = 0 at the sill, 1 at the edge of the glass; d inside the skin."""
    P = G.canopy_half(s + DS, -d)
    y, z = P[0] + (P[2] - P[0]) * v
    return np.array([s, y, z - DZ])


def canopy():
    md = G.MD()
    front, glass = (lambda k: G.CANOPY_S0 + 0.002), (lambda k: G.glass_front(k) + 0.004)
    between = lambda t: (lambda k: front(k) * (1 - t) + glass(k) * t)                                            # noqa: E731
    # front bow: rubber side, inner face with its screws, retaining strip and sealant along the glass
    profile = [(0.0, 0.005), (0.0, 0.017), (0.08, 0.021), (0.60, 0.0215), (0.66, 0.0185), (0.90, 0.0165), (0.97, 0.013), (1.0, 0.002)]
    md.add(toward(G.grid([_row(between(t), d) for t, d in profile])), RAIL)
    md.add(tube(_row(between(1.0), 0.0045), 0.0030, n=5), SEAL)
    line, deep = _row(between(0.32), 0.0213), _row(between(0.32), 0.031)
    fine = lambda P: np.stack([np.interp(np.linspace(0, 1, 240), np.linspace(0, 1, len(P)), P[:, k]) for k in range(3)], -1)   # noqa: E731
    line, deep = fine(line), fine(deep)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    for at in np.arange(0.10, d[-1] - 0.09, 0.055):
        k = int(np.searchsorted(d, at))
        md.add(screw(line[k], deep[k] - line[k], 0.0030))
    # rear bow, behind the pilot
    ends = (lambda k: G.glass_rear(k) - 0.006), (lambda k: G.canopy_rear(G.col_v(k)) - 0.020)
    aft = [_row(ends[0], 0.003), _row(ends[0], 0.014), _row(lambda k: ends[0](k) * 0.93 + ends[1](k) * 0.07, 0.018), _row(ends[1], 0.018)]
    md.add(toward(G.grid(aft)), RUBBER)
    # lower members: a hollow rail between the glass and the rubber on the sill
    section = [(1.05, 0.001), (1.05, 0.010), (1.02, 0.013), (0.87, 0.014), (0.82, 0.023), (0.77, 0.026), (0.48, 0.027), (0.43, 0.024), (0.40, 0.017), (0.18, 0.0165)]
    lower = [(0.18, 0.0165), (0.155, 0.022), (0.02, 0.023), (-0.03, 0.018), (-0.03, 0.004)]
    S = np.linspace(C0 + 0.012, C1, 15)
    side = G.MD()
    for rows, mat in ((section, RAIL), (lower, RUBBER)):
        side.add(toward(G.grid([[_rail(s, v, d) for v, d in rows] for s in S])), mat)
    side.add(tube([_rail(s, 1.045, 0.0055) for s in S], 0.0030, n=5), SEAL)
    inward = lambda s, v: _rail(s, v, 0.05) - _rail(s, v, 0.02)                                                  # noqa: E731
    for s in np.arange(C0 + 0.075, C1, 0.068):
        side.add(screw(_rail(s, 0.625, 0.0267), inward(s, 0.62), 0.0034))
    for s in np.arange(C0 + 0.105, C1, 0.068):
        side.add(screw(_rail(s, 0.945, 0.0137), inward(s, 0.94), 0.0025))
    # three hooks with their rollers in cut-outs of the rail
    for s in (C0 + 0.150, C0 + 0.470, C0 + 0.790):
        n = inward(s, 0.4)
        side.add(block(_rail(s, 0.30, 0.0170), n, (0.092, 0.036, 0.006), 0.006, 0.0018), BEZEL)
        side.add(block(_rail(s + 0.010, 0.26, 0.0220), n, (0.052, 0.021, 0.010), 0.007, 0.003), METAL)
        side.add(tube([_rail(s - 0.016, 0.26, 0.022), _rail(s - 0.016, 0.26, 0.040)], 0.0078, n=12), METAL)
        side.add(tube([_rail(s - 0.016, 0.26, 0.039), _rail(s - 0.016, 0.26, 0.042)], 0.0045, n=8), BEZEL)
        side.add(block(_rail(s + 0.030, 0.30, 0.0220), n, (0.008, 0.026, 0.0025), 0.002, 0.0006), YELLOW)
    # push rod that turns the hooks together
    side.add(tube([_rail(s, 0.105, 0.0275) for s in np.linspace(C0 + 0.10, C1 - 0.16, 7)], 0.0042, n=7), METAL)
    for s in (C0 + 0.07, C0 + 0.31, C0 + 0.63, C0 + 0.95):
        side.add(block(_rail(s, 0.11, 0.0225), inward(s, 0.1), (0.016, 0.020, 0.0105), 0.003, 0.0015), RAIL)
    md.add(side)
    md.add(mirror(side))
    # grab handle on the right
    a, b = C0 + 0.235, C0 + 0.385
    n = inward(a, 0.62) / np.linalg.norm(inward(a, 0.62))
    P = [_rail(a, 0.62, 0.024), _rail(a + 0.004, 0.62, 0.024) + n * 0.026, _rail(a + 0.022, 0.62, 0.024) + n * 0.036,
         _rail(b - 0.022, 0.62, 0.024) + n * 0.036, _rail(b - 0.004, 0.62, 0.024) + n * 0.026, _rail(b, 0.62, 0.024)]
    md.add(tube(P, 0.0052, n=8), METAL)
    md.add(tube(ribbed(P[2], P[3], 9), 0.0098, n=10), PAD)
    for s in (a, b):
        md.add(block(_rail(s, 0.62, 0.0262), n, (0.026, 0.026, 0.004), 0.008, 0.0014), BEZEL)
    return md


def ribbed(a, b, n):
    """Path of a grip; its ends are drawn in by the caps."""
    return [np.asarray(a) + (np.asarray(b) - np.asarray(a)) * t for t in np.linspace(0, 1, n)]


# ------------------------------------------------------------------------------------------------- sills and side walls
def wall(s, t, lift=0.0):
    """Side wall on the right: t = 0 under the longeron, 1 at the bend; below it the wall runs in to the console."""
    y, z = rim(s)
    top, knee = np.array([y - 0.012, z - 0.038]), np.array([y - 0.036, CONSOLE_Z + KNEE])
    p = top + (knee - top) * min(t, 1.0)
    if t > 1:
        p = knee + (np.array([y - 0.049, CONSOLE_Z]) - knee) * (t - 1)
    e = knee - top
    n = np.array([-abs(e[1]), abs(e[0])]) / np.linalg.norm(e)
    p = p + n * lift
    return np.array([s, p[0], p[1]])


def wall_n(s):
    return wall(s, 0.5, 0.01) - wall(s, 0.5)


def patch(s0, s1, t0, t1, lift, mat, r=0.012, bevel=0.003, face=None):
    """Trim panel with round corners standing `lift` proud of the wall."""
    high = np.linalg.norm(wall((s0 + s1) / 2, 1) - wall((s0 + s1) / 2, 0))
    rings = []
    for h, inset in ((0.0, 0.0), (lift - bevel, 0.0), (lift - bevel * 0.3, bevel * 0.3), (lift, bevel)):
        ring = []
        for i, (cs, ct) in enumerate(((s1 - r, t1 - r / high), (s0 + r, t1 - r / high), (s0 + r, t0 + r / high), (s1 - r, t0 + r / high))):
            for a in np.linspace(i * math.pi / 2, (i + 1) * math.pi / 2, 4):
                ring.append(wall(cs + (r - inset) * math.cos(a), ct + (r - inset) * math.sin(a) / high, h))
        rings.append(ring)
    md = toward(G.grid(rings, wrap=True)).set_mat(mat)
    cap = toward(G.MD(np.array(rings[-1]), [tuple(range(len(rings[-1])))])).set_mat(mat if face is None else face)
    return md.add(cap)


def screws_round(s0, s1, t0, t1, lift, edge=0.012, pitch=0.085, r=0.0032):
    md, high = G.MD(), np.linalg.norm(wall((s0 + s1) / 2, 1) - wall((s0 + s1) / 2, 0))
    e = edge / high
    many = max(2, round((s1 - s0 - 2 * edge) / pitch) + 1)
    for s in np.linspace(s0 + edge, s1 - edge, many):
        for t in (t0 + e, t1 - e):
            md.add(screw(wall(s, t, lift - 0.0004), wall_n(s), r))
    return md


def quilt(s0, s1, t0, t1, mat):
    """Padded leather between two stitched seams, on a stiff board."""
    md = patch(s0, s1, t0, t1, 0.0045, BEZEL, 0.014, 0.0015)
    rows = []
    for u in np.linspace(0, 1, 25):
        row = []
        for w in np.linspace(0, 1, 9):
            edge = min(1.0, 6.5 * min(u, 1 - u)) ** 0.5 * min(1.0, 4.5 * min(w, 1 - w)) ** 0.5
            puff = abs(math.sin(math.pi * u * 4)) ** 0.45
            row.append(wall(s0 + 0.006 + (s1 - s0 - 0.012) * u, t0 + 0.04 + (t1 - t0 - 0.08) * w, 0.004 + 0.012 * edge * (0.45 + 0.55 * puff)))
        rows.append(row)
    md.add(toward(G.grid(rows)), mat)
    return md


def clamp_run(md, s0, s1, t, lift, r, mat, wave=0.0, clamps=()):
    path = [wall(s, t + wave * math.sin((s - s0) * 9), lift) for s in np.linspace(s0, s1, 12)]
    md.add(tube(path, r, n=6), mat)
    for s in clamps:
        md.add(block(wall(s, t + wave * math.sin((s - s0) * 9), lift - r - 0.001), wall_n(s), (0.011, 0.030, 2 * r + 0.004), 0.003, 0.0012), METAL)


def vent(s, t):
    """Ball outlet of the cabin air."""
    md = G.MD()
    put = lambda m: placed(m, wall(s, t, 0.0066), wall_n(s))                                                      # noqa: E731
    md.add(put(G.revolve([(0, 0.034), (0.005, 0.034), (0.008, 0.031), (0.007, 0.027), (0.0, 0.0255)], (0, 0, 0), axis=(0, 0, 1), n=24, close0=False, close1=False)), BEZEL)
    md.add(put(G.revolve([(0.001, 0.0255), (0.008, 0.0235), (0.013, 0.0185), (0.0155, 0.012), (0.0125, 0.0105), (0.004, 0.0100)], (0, 0, 0), axis=(0, 0, 1), n=20, close0=False)), METAL)
    for y in (-0.0055, 0, 0.0055):
        md.add(put(G.box((0, y, 0.0105), (0.020, 0.0014, 0.004))), DARK)
    return md


def side_wall(left):
    """One side, modelled on the right; the caller mirrors it."""
    md = G.MD()
    S = np.linspace(CK_S0 + 0.02, 6.20, 17)
    # longeron: flat top out to the canopy rubber, rolled inner edge, box below
    deck = []
    for s in S:
        (yi, z), (yo, _) = rim(s), sill(s)
        deck.append([(s, max(yo - 0.004, yi), z + 0.0015), (s, yi - 0.012, z + 0.0015), (s, yi - 0.021, z - 0.0015), (s, yi - 0.026, z - 0.009),
                     (s, yi - 0.0265, z - 0.030), (s, yi - 0.023, z - 0.0355), (s, yi - 0.012, z - 0.037)])
    md.add(toward(G.grid(deck)), TUB)
    for s in np.arange(5.02, 6.16, 0.071):
        y, z = rim(s)
        md.add(screw((s, y - 0.0263, z - 0.0195), (-1, 0, 0.05), 0.0034))
    for s in np.arange(5.06, 5.70, 0.071):
        (yi, z), (yo, _) = rim(s), sill(s)
        md.add(screw((s, yi - 0.008, z + 0.0015), (0, 0, 1), 0.0028))
    # skin, frames behind the gaps of the trim
    skin = [[wall(s, t) for t in (-0.02, 1.0, 2.0)] for s in np.linspace(CK_S0 + 0.02, 6.20, 15)]
    md.add(toward(G.grid(skin)), TUB)
    parts = (5.005, 5.178, 5.448, 5.752, 6.085)
    for s in parts:
        md.add(block(wall(s, 0.5), wall_n(s), (0.020, 0.150, 0.010), 0.003, 0.0015), RAIL)
    lift, gap = 0.0066, 0.007
    a, b, c, d, e = parts
    # 1: air outlet beside the main panel
    md.add(patch(a + gap, b - gap, 0.04, 0.95, lift, TUB))
    md.add(screws_round(a + gap, b - gap, 0.04, 0.95, lift))
    md.add(vent(a + 0.102, 0.47))
    # 2: trim plate for the placard, with a recess and its lever
    md.add(patch(b + gap, c - gap, 0.04, 0.95, lift, TUB))
    md.add(screws_round(b + gap, c - gap, 0.04, 0.95, lift))
    # 3: quilted pad for the elbow
    md.add(quilt(c + gap, d - gap, 0.05, 0.93, LEATHER))
    for s in (c + 0.020, d - 0.020):
        for t in (0.13, 0.85):
            md.add(screw(wall(s, t, 0.0085), wall_n(s), 0.0036))
    if left:
        # throttle friction: slotted sector with a knurled wheel
        s = b + 0.075
        md.add(block(wall(s, 0.72, lift), wall_n(s), (0.110, 0.034, 0.005), 0.014, 0.0015), BEZEL)
        md.add(tube([wall(s - 0.042, 0.72, lift + 0.0045), wall(s + 0.042, 0.72, lift + 0.0045)], 0.0036, n=6), DARK)
        md.add(placed(knurled(0.013, 0.012), wall(s + 0.014, 0.72, lift + 0.004), wall_n(s)))
        # chart case: canvas pocket on a frame, two folded charts
        md.add(patch(d + gap, e - gap, 0.02, 0.96, 0.004, RAIL, 0.010, 0.0012))
        for k, up in enumerate((-0.004, -0.010, 0.000)):                         # only their upper edges stand out of the pocket
            s = (d + e) / 2 + 0.010 * k - 0.01
            md.add(block(wall(s, 0.22, 0.0070 + 0.0045 * k) + [0, 0, up], wall_n(s), (0.205 - 0.015 * k, 0.080, 0.0025), 0.0012, 0.0006), OLIVE if k == 1 else LEATHER)
        md.add(quilt_flat(d + 0.020, e - 0.020, 0.24, 0.95, 0.030))
    else:
        # junction box with a ribbed cooling grille and three connectors
        md.add(patch(d + gap, e - gap, 0.04, 0.95, 0.024, RAIL, 0.012, 0.004))
        md.add(screws_round(d + gap, e - gap, 0.04, 0.95, 0.024, 0.014, 0.10))
        for i in range(9):
            md.add(block(wall(d + 0.050 + i * 0.0135, 0.42, 0.0235), wall_n(d + 0.1), (0.0065, 0.062, 0.0045), 0.002, 0.001), BEZEL)
        for i in range(3):
            s = d + 0.200 + 0.038 * i
            md.add(placed(plug(), wall(s, 0.60, 0.0235), wall_n(s)))
            md.add(tube([wall(s, 0.60, 0.044), wall(s + 0.004, 0.72, 0.054), wall(s + 0.010, 1.02, 0.040), wall(s + 0.022, 1.5, 0.018)], 0.0052, n=6), OLIVE if i == 1 else RUBBER)
    # lines along the foot of the wall
    clamps = (5.10, 5.33, 5.58, 5.84, 6.06)
    clamp_run(md, 5.00, 6.14, 1.16, 0.0085, 0.0050, METAL, 0, clamps)
    clamp_run(md, 5.00, 6.14, 1.40, 0.0085, 0.0062, RUBBER, 0.02)
    clamp_run(md, 5.00, 6.14, 1.66, 0.0080, 0.0042, OLIVE, 0.03)
    return md


def knurled(r, h):
    a = np.arange(20) * 2 * math.pi / 20
    rr = r * np.where(np.arange(20) % 2, 0.90, 1)
    rings = [np.column_stack((rr * k * np.cos(a), rr * k * np.sin(a), np.full(20, z))) for z, k in ((0, 0.9), (0.1 * h, 1), (0.8 * h, 1), (h, 0.84))]
    md = G.grid(rings, wrap=True, cap1=True).set_mat(BEZEL)
    return md.add(G.cylinder((0, 0, h), (0, 0, h + 0.0012), r * 0.42, n=10), METAL)


def plug():
    md = G.revolve([(0, 0.0125), (0.003, 0.0125), (0.003, 0.0100), (0.013, 0.0100), (0.0145, 0.0112), (0.020, 0.0112), (0.022, 0.0075)], (0, 0, 0), axis=(0, 0, 1), n=12, close0=False)
    md.mat = [(BEZEL if i // 12 < 2 else METAL) for i in range(len(md.faces))]
    return md


def quilt_flat(s0, s1, t0, t1, lift):
    """Canvas pocket: fuller in the middle, bound upper edge, two snaps."""
    rows = []
    for u in np.linspace(0, 1, 9):
        rows.append([wall(s0 + (s1 - s0) * u, t0 + (t1 - t0) * w, 0.006 + (lift - 0.006) * (math.sin(math.pi * min(max(u, 0.02), 0.98)) ** 0.35) * (1 - 0.55 * w ** 3)) for w in np.linspace(0, 1, 6)])
    md = toward(G.grid(rows)).set_mat(OLIVE)
    md.add(tube([r[0] for r in rows], 0.0042, n=6), LEATHER)
    for u in (2, 6):
        md.add(screw(np.array(rows[u][1]) + [0, -0.0005, 0.0003], wall_n(s0), 0.0050))
    return md


def lamp():
    """Utility light with its coiled lead, on the left wall behind the throttles."""
    md = G.MD()
    s, n = 5.475, wall_n(5.475)
    base = wall(s, 0.18, 0.012)
    md.add(block(base, n, (0.030, 0.034, 0.012), 0.006, 0.002), BEZEL)
    axis = np.array([-0.82, -0.30, 0.18])
    at = base + n / np.linalg.norm(n) * 0.026
    md.add(G.revolve([(0, 0.008), (0.004, 0.0125), (0.030, 0.0125), (0.033, 0.0145), (0.047, 0.0145), (0.049, 0.0125)], at - axis * 0.012, axis=axis, n=14), PAD)
    md.add(G.revolve([(0, 0.0122), (0.0012, 0.0122)], at + axis * 0.0345, axis=axis, n=14), WHITE)
    a = np.linspace(0, 2 * math.pi * 9, 9 * 7)
    path = np.array([wall(s + 0.022 + 0.115 * k, 0.20 + 0.10 * math.sin(math.pi * k), 0.022) for k in np.linspace(0, 1, len(a))])
    path[:, 1] += 0.0068 * np.cos(a)
    path[:, 2] += 0.0068 * np.sin(a)
    md.add(tube(path, 0.0022, n=4), RUBBER)
    return md


def hose():
    """Corrugated oxygen hose from the right console up to the pilot's chest."""
    P = np.array([(6.02, 0.335, CONSOLE_Z + 0.012), (6.00, 0.332, 1.845), (5.955, 0.315, 1.905), (5.895, 0.275, 1.930), (5.845, 0.215, 1.935), (5.800, 0.155, 1.955)])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    u = np.linspace(0, d[-1], 47)
    Q = np.stack([np.interp(u, d, P[:, k]) for k in range(3)], -1)
    for _ in range(3):
        Q[1:-1] = (Q[:-2] + 2 * Q[1:-1] + Q[2:]) / 4
    rings, up = [], np.array([1.0, 0, 0])
    for i, p in enumerate(Q):
        t = Q[min(i + 1, len(Q) - 1)] - Q[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        up = up - t * np.dot(up, t)
        up /= np.linalg.norm(up)
        v = np.cross(t, up)
        r = 0.0125 if i % 2 else 0.0155
        rings.append([p + r * (math.cos(a) * up + math.sin(a) * v) for a in np.linspace(0, 2 * math.pi, 10, endpoint=False)])
    md = G.grid(rings, wrap=True, cap0=True, cap1=True).set_mat(OLIVE)
    md.add(G.revolve([(0, 0.024), (0.006, 0.024), (0.010, 0.019), (0.022, 0.019)], P[0], axis=(0, 0, 1), n=14), METAL)
    return md


def fixed():
    md = arch()
    right, left = side_wall(False), side_wall(True)
    # map light on the left; on the right the oxygen hose and the canopy handle in its slot: grey lever, black grip
    left.add(lamp())
    right.add(hose())
    s = 5.285
    n = wall_n(s) / np.linalg.norm(wall_n(s))
    right.add(block(wall(s + 0.060, 0.84, 0.0066), n, (0.150, 0.030, 0.0022), 0.010, 0.0008), DARK)
    right.add(tube([wall(s, 0.84, 0.004), wall(s, 0.84, 0.030)], 0.0145, n=16), RAIL)
    right.add(tube([wall(s, 0.84, 0.029), wall(s, 0.84, 0.0325)], 0.0085, n=6), METAL)
    P = [wall(s, 0.84, 0.021), wall(s + 0.050, 0.80, 0.027), wall(s + 0.092, 0.76, 0.034), wall(s + 0.168, 0.70, 0.044)]
    right.add(tube(P[:3], 0.0080, n=10), TUB)
    right.add(tube(ribbed(P[2], P[3], 8), 0.0125, n=12), PAD)
    return md.add(right).add(mirror(left))


def bulkhead():
    """Closes the cockpit behind the seat, raked like it, from the floor of the canopy opening up to the glass."""
    md = G.MD()
    at = lambda z: 6.075 + 0.176 * (z - 1.63)                                                                     # noqa: E731

    def half(z):
        s = at(z)
        if z <= sill(s)[1] + 0.004:
            return sill(s)[0] - 0.014
        bow = canopy_section(s, n=40, inset=0.016)
        bow = bow[bow[:, 1] >= 0]
        k = np.argsort(bow[:, 2])
        return float(np.interp(z, bow[k, 2], bow[k, 1], right=0.0))
    top = float(canopy_section(at(2.45), n=40, inset=0.016)[:, 2].max()) - 0.002
    low = sill(at(1.95))[1] - 0.05
    Z = np.r_[np.linspace(low, top - 0.05, 9), top - 0.026, top - 0.010, top]
    md.add(toward(G.grid([[(at(z), w * half(z), z) for w in np.linspace(-1, 1, 9)] for z in Z])), RAIL)
    for z in (low + 0.12, low + 0.30):                                                        # stiffeners across, a rib up each side
        md.add(block((at(z) - 0.004, 0, z), (-1, 0, 0.176), (0.030, 2 * half(z) - 0.03, 0.012), 0.004, 0.003), DARK)
    for sd in (-1, 1):
        # rubber boot over the end of the hinge arm, clamped to the wall
        z = 2.088 - DZ
        foot = np.array([at(z) + 0.008, sd * 0.298, z])
        folds = [(0.020 + 0.0075 * i, 0.0385 if i % 2 else 0.0330) for i in range(18)]
        md.add(G.revolve([(0, 0.0400), *folds, (0.155, 0.0325), (0.170, 0.0270), (0.180, 0.0170), (0.184, 0.0040)], foot, axis=(-1, 0, 0), n=16), RUBBER)
        md.add(G.revolve([(0.0095, 0.0385), (0.0100, 0.0425), (0.0190, 0.0425), (0.0195, 0.0385)], foot, axis=(-1, 0, 0), n=16), METAL)
        for z in np.arange(low + 0.03, top - 0.14, 0.055):
            md.add(screw((at(z) - 0.0005, sd * (half(z) - 0.017), z), (-1, 0, 0.176), 0.0036))
    return md


def mirrors():
    """Where the painted mirror faces go: (name, centre, right, up)."""
    bow = canopy_section(WS_BOW + 0.030, n=24, inset=0.015)
    for y, name in ((-0.19, 'mirror_l'), (0, 'mirror_c'), (0.19, 'mirror_r')):
        z = np.interp(y, bow[:, 1], bow[:, 2]) - 0.044
        a = 0.48 * y / 0.19
        yield name, (WS_BOW + 0.0585 + 0.0055 * math.cos(a), y - 0.0055 * math.sin(a), z), (0.072 * math.sin(a), 0.072 * math.cos(a), 0), (0, 0, 0.029)


def placards():
    """Painted plates on the walls and the rails: (name, node, centre, right, up)."""
    out = []
    for sd, side in ((-1, 'l'), (1, 'r')):
        flip = lambda p: np.asarray(p) * [1, sd, 1]                                                              # noqa: E731
        s = 5.315
        up = wall(s, 0) - wall(s, 1)
        up /= np.linalg.norm(up)
        slope = wall(s + 0.09, 0.4) - wall(s - 0.09, 0.4)
        slope /= np.linalg.norm(slope)
        out.append(('card_' + side, None, flip(wall(s, 0.33 if sd > 0 else 0.30, 0.0072)), sd * flip(slope) * 0.150, flip(up) * 0.0555))
        s = C0 + 0.575
        slope, up = _rail(s + 0.08, 0.63, 0.027) - _rail(s - 0.08, 0.63, 0.027), _rail(s, 0.76, 0.0262) - _rail(s, 0.50, 0.0272)
        n = np.cross(slope, up)
        n *= -np.sign(n[1]) / np.linalg.norm(n)
        out.append(('sill_' + side, 'cockpit_canopy', flip(_rail(s, 0.63, 0.0268) + n * 0.0012), sd * flip(slope) / np.linalg.norm(slope) * 0.112, flip(up) / np.linalg.norm(up) * 0.0205))
    s = (5.752 + 6.085) / 2 - 0.004                                                           # the chart in front in the pocket on the left
    left = np.array([1, -1, 1])
    slope, up = wall(s + 0.09, 0.2) - wall(s - 0.09, 0.2), wall(s, 0) - wall(s, 1)
    out.append(('chart', None, (wall(s, 0.20, 0.0215)) * left, -slope / np.linalg.norm(slope) * left * 0.170, up / np.linalg.norm(up) * left * 0.076))
    return out
