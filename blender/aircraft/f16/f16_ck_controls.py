"""F-16C cockpit: the controls that move in the game (src/aircraft/f16/cockpit.js), each a node of its own with its pivot, and
their fixed bases. Side stick and throttle after ref/cockpit/sources.json (left front, F-16BM side view)."""
import math

import numpy as np

import f16_ck_layout as CL
from f16_ck_geom import Parts, _ellipse, _loft, axes, cbox, g_tube, put, ring, rod, screw, tube

UP = np.array((0.0, 0.0, 1.0))
FWD = np.array((-1.0, 0.0, 0.0))
# grip of the side stick: leans 11 degrees ahead and 5 inboard; origin on the shaft below the grip
STICK_AT = np.array((CL.STICK['s'], CL.STICK['y'], CL.CONSOLE_Z))
STICK_AXIS = np.array((-0.20, -0.09, 1.0)) / np.linalg.norm((-0.20, -0.09, 1.0))
GRIP = STICK_AT + STICK_AXIS * 0.058
# throttle: the slot's middle on the console, the head above it tips forward by 10 degrees
THROTTLE_AT = np.array((CL.THROTTLE['s'], CL.THROTTLE['y'], CL.CONSOLE_Z))
HEAD_AXES = axes((-math.sin(math.radians(10)), 0.0, math.cos(math.radians(10))), FWD)      # rows: right, ahead, up
HEAD = THROTTLE_AT + np.array((-0.006, 0.0, 0.112))
PEDAL = np.array((3.20, 0.12, 2.04))


def _stick():
    P = Parts()
    ax = STICK_AXIS
    fwd = FWD - ax * np.dot(FWD, ax)
    fwd /= np.linalg.norm(fwd)
    side = np.cross(fwd, ax)                         # to the right
    A = np.array((side, fwd, ax))
    at = lambda x, y, z: GRIP + np.array((x, y, z)) @ A
    rows = []                                        # bellows
    for k in range(7):
        r = 0.0335 - 0.0026 * k
        rows += [(0.010 + 0.0062 * k, r), (0.0131 + 0.0062 * k, r - 0.0046)]
    rows.append((0.056, 0.0145))
    V, F = _loft([_ellipse(STICK_AT + ax * h, (1, 0, 0), (0, 1, 0), r, r, n=26) for h, r in rows], cap0=False)
    put(P, 'boot', (V, F))
    rod(P, 'steel', STICK_AT + ax * 0.048, GRIP + ax * 0.006, 0.0135, 0.0125, 16)
    # moulded grip: foot, waist where the fingers close, head with the switches leaning ahead
    prof = [(0.000, 0.0195, 0.0245, 0), (0.005, 0.0225, 0.0285, 0), (0.013, 0.0225, 0.0285, 0), (0.017, 0.0188, 0.0245, 0), (0.045, 0.0195, 0.0255, 0),
            (0.078, 0.0200, 0.0262, 0.001), (0.104, 0.0192, 0.0248, 0.003), (0.120, 0.0212, 0.0285, 0.008), (0.134, 0.0240, 0.0330, 0.012),
            (0.150, 0.0244, 0.0335, 0.013), (0.160, 0.0225, 0.0310, 0.012), (0.1645, 0.0185, 0.0265, 0.011)]
    V, F = _loft([_ellipse(at(0, dy, h), side, fwd, a, b, n=26, sq=2.7) for h, a, b, dy in prof])
    put(P, 'stick', (V, F))
    for k in range(3):                               # grooves between the fingers
        put(P, 'rubber', _loft([_ellipse(at(0, 0.001, 0.034 + k * 0.023 + d), side, fwd, 0.0196 + e, 0.0258 + e, n=26, sq=2.7) for d, e in ((-0.0022, 0), (-0.0010, 0.0012), (0.0010, 0.0012), (0.0022, 0))], False, False))
    trig = [at(0, 0.030, 0.118), at(0, 0.0375, 0.106), at(0, 0.0350, 0.088)]
    put(P, 'stickhat', g_tube(trig, [0.0050, 0.0056, 0.0044], 10))
    top = 0.1640

    def hat(x, y, r, h, key, n=18):
        c = at(x, y, top)
        rod(P, 'black', c - ax * 0.001, c + ax * 0.0016, r * 1.3, r * 1.2, n)
        rod(P, key, c, c + ax * h, r * 0.80, r, n)
        if key != 'red':
            for k in range(4):
                a = k * math.pi / 2
                cbox(P, key, c + ax * (h + 0.0006) + r * 0.55 * (math.cos(a) * side + math.sin(a) * fwd), (r * 0.5, r * 0.34, 0.0018), A, 0.0004)
    hat(-0.0105, 0.026, 0.0062, 0.0060, 'red')       # weapon release
    hat(0.0085, 0.022, 0.0074, 0.0072, 'lgray')      # trim
    hat(-0.0020, 0.001, 0.0070, 0.0068, 'stickhat')  # target management
    for x, y, z, dx, r, key in ((-0.0235, 0.010, 0.146, -1, 0.0062, 'lgray'), (0.0235, 0.012, 0.144, 1, 0.0058, 'stickhat'), (0.0200, 0.004, 0.030, 1, 0.0036, 'red')):
        c = at(x, y, z)
        rod(P, 'black', c - side * dx * 0.001, c + side * dx * 0.0016, r * 1.25, n=16)
        rod(P, key, c, c + side * dx * 0.0062, r * 0.85, r, 16)
    c = at(0, -0.0205, 0.148)
    rod(P, 'amber', c, c - fwd * 0.005, 0.0058, 0.0050, 14)
    cbox(P, 'steel', at(0, 0.029, 0.016), (0.022, 0.006, 0.012), A, 0.0015)      # paddle at the foot
    for z in (0.009, 0.152):
        screw(P, at(-0.0232 if z < 0.1 else 0.0240, -0.006, z), side * (-1 if z < 0.1 else 1), 0.0026)
    return P, STICK_AT + ax * 0.012


def _throttle():
    P = Parts()
    A = HEAD_AXES
    at = lambda x, y, z: HEAD + np.array((x, y, z)) @ A
    for y in (-0.0075, 0.0075):
        cbox(P, 'steel', THROTTLE_AT + (0.000, y, 0.044), (0.024, 0.0050, 0.150), ch=0.0014)
    prof = [(-0.024, 0.0190, 0.026, 0.004), (-0.018, 0.0290, 0.038, 0.002), (-0.008, 0.0320, 0.0435, 0.0), (0.012, 0.0330, 0.0455, -0.001), (0.030, 0.0325, 0.0450, -0.002),
            (0.044, 0.0300, 0.0415, -0.003), (0.053, 0.0250, 0.0355, -0.004), (0.058, 0.0180, 0.0280, -0.004)]
    put(P, 'stick', _loft([_ellipse(at(0, dy, h), A[0], A[1], a, b, n=30, sq=3.2) for h, a, b, dy in prof]))
    for j in range(6):                               # ribs under the palm
        cbox(P, 'rubber', at(0, -0.026 + j * 0.0086, 0.0580), (0.030, 0.0034, 0.0028), A, 0.0008)
    put(P, 'rubber', _loft([_ellipse(at(0, -0.001, z), A[0], A[1], 0.0329 + e, 0.0453 + e, n=30, sq=3.2) for z, e in ((0.004, 0), (0.0052, 0.0009), (0.0080, 0.0009), (0.0092, 0))], False, False))
    right = np.array((0.0, 1.0, 0.0))                # thumb side
    for y, z, r, key in ((0.026, 0.030, 0.0088, 'lgray'), (0.004, 0.035, 0.0066, 'stickhat'), (-0.016, 0.030, 0.0060, 'amber'), (0.012, 0.014, 0.0058, 'stickhat')):
        c = at(0, y, z) + right * 0.0318
        rod(P, 'black', c - right * 0.004, c + right * 0.0016, r * 1.25, n=18)
        rod(P, key, c, c + right * 0.0070, r * 0.85, r, 18)
    ahead = A[1]
    for x, z, r in ((-0.013, 0.030, 0.0072), (0.013, 0.030, 0.0072), (0.0, 0.010, 0.0050)):                     # switches in front of the fingers
        c = at(x, 0.0445 if z > 0.02 else 0.0435, z)
        rod(P, 'black', c - ahead * 0.004, c + ahead * 0.0014, r * 1.2, n=16)
        rod(P, 'stickhat', c, c + ahead * 0.0060, r * 0.85, r, 16)
    return P, THROTTLE_AT


def _pedal(sg):
    """Cast frame with grip bars, hanging on two arms from the tube behind it."""
    P = Parts()
    c = PEDAL * (1, sg, 1)
    A = np.array(((0.0, 1.0, 0.0), (-0.330, 0.0, 0.944), (0.944, 0.0, 0.330)))        # across, up the plate, to the pilot
    at = lambda x, y, z: c + np.array((x, y, z)) @ A
    outline = [(-0.048, -0.088), (0.048, -0.088), (0.052, 0.038), (0.034, 0.088), (-0.034, 0.088), (-0.052, 0.038), (-0.048, -0.088)]
    for a, b in zip(outline, outline[1:]):
        tube(P, 'gray', [at(*a, 0), at(*b, 0)], 0.0080, 8)
    for y in (-0.060, -0.030, 0.0, 0.030, 0.060):
        half = 0.049 if y < 0.05 else 0.043
        cbox(P, 'gray', at(0, y, 0), (half * 2, 0.014, 0.010), A, 0.003)
        cbox(P, 'rubber', at(0, y, 0.0058), (half * 1.8, 0.008, 0.004), A, 0.0012)
    for x in (-0.034, 0.034):
        rod(P, 'steel', at(x, 0.040, -0.010), at(x, 0.150, -0.055), 0.0085, 0.0095, 10)
    rod(P, 'gray', at(-0.046, 0.150, -0.055), at(0.046, 0.150, -0.055), 0.0160, n=14)
    return P, np.array((3.20, 0.12 * sg, 2.04))


def gear_handle():
    """Lever down in its slot, a wheel for a knob; turns up about its foot."""
    P, pan = Parts(), CL.PANELS['lgear']
    it = next(i for i in pan['items'] if i.get('name') == 'gearhandle')
    f = pan['f']
    u, n = np.array(f.u), np.array(f.n)
    at = lambda x, y, d: np.array(f.p(it['u'] + x, it['v'] + y, d))
    a, b = at(0, -0.036, 0.004), at(0, -0.040, 0.050)
    rod(P, 'steel', a, b, 0.0046, 0.0042, 12)
    c = at(0, -0.040, 0.060)
    ring(P, 'rubber', c, u, 0.0128, 0.0052, 24, 10)
    rod(P, 'white', c - u * 0.0048, c + u * 0.0048, 0.0098, n=20)
    for sg in (-1, 1):
        rod(P, 'red', c + u * sg * 0.0046, c + u * sg * 0.0060, 0.0052, n=14)
    return P, a


def build():
    return dict(cockpit_stick=_stick(), cockpit_throttle=_throttle(), cockpit_pedal_L=_pedal(-1), cockpit_pedal_R=_pedal(1), cockpit_gear_handle=gear_handle())


def bases(parts):
    """What stays on the console: the stick's flange and arm rest, the throttle's quadrant."""
    z = CL.CONSOLE_Z
    c = STICK_AT
    cbox(parts, 'plate', c + (0.002, 0, 0.004), (0.090, 0.082, 0.012), ch=0.003, lite=True)
    rod(parts, 'gray', c + (0, 0, 0.009), c + (0, 0, 0.015), 0.0385, 0.0365, 30)
    for k in range(6):
        a = (k + 0.5) * math.tau / 6
        screw(parts, c + (0.0352 * math.cos(a), 0.0352 * math.sin(a), 0.0145), UP, 0.0028)
    # arm rest: a leather pad on a sliding bracket
    a0, a1, y = STICK_AT[0] + 0.120, STICK_AT[0] + 0.330, STICK_AT[1] + 0.004
    cbox(parts, 'plate', ((a0 + a1) / 2, y, z + 0.009), (a1 - a0 + 0.014, 0.076, 0.014), ch=0.003)
    prof = [(0.014, 0.034, 0.5), (0.018, 0.036, 0.5), (0.030, 0.0355, 0.495), (0.037, 0.031, 0.48), (0.0405, 0.022, 0.45), (0.0415, 0.010, 0.40)]
    V, F = _loft([_ellipse((((a0 + a1) / 2), y, z + h), (1, 0, 0), (0, 1, 0), (a1 - a0) * k, w, n=36, sq=4.5) for h, w, k in prof], cap0=False)
    put(parts, 'leather', (V, F), lite=True)
    # throttle quadrant: raised rails with a rubber-lipped slot, detent gate
    s0, s1 = CL.THROTTLE['slot']
    y, mid = THROTTLE_AT[1], (s0 + s1) / 2
    for d in (-0.030, 0.030):
        cbox(parts, 'plate', (mid, y + d, z + 0.004), (s1 - s0 + 0.030, 0.026, 0.012), ch=0.0026, lite=True)
        for e in (-1, 1):
            screw(parts, (mid + e * (s1 - s0) / 2, y + d, z + 0.0100), UP, 0.0032)
    for d in (-0.0105, 0.0105):
        cbox(parts, 'rubber', (mid, y + d, z + 0.0055), (s1 - s0 + 0.012, 0.0120, 0.005), ch=0.0012)
    for d in (-0.0175, 0.0175):
        cbox(parts, 'steel', (mid, y + d, z + 0.0095), (s1 - s0 + 0.016, 0.0030, 0.0035), ch=0.0008)
    for ds, key in ((-0.052, 'amber'), (0.0, 'line'), (0.050, 'line')):
        cbox(parts, key, (mid + ds, y + 0.030, z + 0.0103), (0.0024, 0.018, 0.0006), ch=0.0002)
