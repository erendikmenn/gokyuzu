"""F-16C cockpit: canopy rails, side walls with their fittings, console edges. Drawing frame (s, y, z), see f16_geom.py.

ref/cockpit/sources.json: black walls with bare-metal fittings on them (canopy handle with its slotted guide, latch hooks on the
rail, a chrome utility lamp on a coiled cord, the corrugated oxygen hose at the seat). The eye sits 41 cm above the rail: of the
wall only the strip below the rail shows, so most of the work is on the rail and the console."""
import functools
import math

import numpy as np

import f16_ck_layout as CL
import f16_fuselage as FU
import f16_parts as PT
from f16_ck_geom import COCKPIT_C, add_world, axes, cbox, face_normal, ring, rod, screw, spline, tube

UP = np.array((0.0, 0.0, 1.0))
S0, S1 = 3.70, 5.06
WALL = 0.424                                         # half width of the tub behind the consoles
# rail section: inboard of the glass edge, above it. Seal, ledge, step, a face that leans back to the eye, return
RAIL = [(0.002, -0.022), (0.004, -0.003), (0.010, 0.001), (0.022, 0.001), (0.026, -0.005), (0.042, -0.006), (0.0445, -0.0015), (0.051, -0.002),
        (0.056, -0.008), (0.069, -0.045), (0.0675, -0.056), (0.060, -0.061), (0.046, -0.058)]
SKIN = ['rubber', 'rubber', 'rubber', 'rubber', 'black', 'rail', 'rail', 'rail', 'rail', 'rail', 'rail', 'rail']


@functools.lru_cache(None)
def _edge(s):
    w = PT.glass_edge_w(s)
    return w, float(FU.surface_point(s, w))


def sill(sg, s, a, b):
    w, z = _edge(round(float(s), 4))
    return np.array((s, sg * (w - a), z + b))


def sweep(parts, frames, section, keys, lite=False):
    """frames: (origin, ex, ey) along a path. Faces look to the left of the section's direction."""
    S = np.asarray(section, float)
    V = np.array([o + a * ex + b * ey for o, ex, ey in frames for a, b in S])
    n = len(S)
    for j, key in enumerate(keys):
        da, db = S[j + 1] - S[j]
        F = []
        for i in range(len(frames) - 1):
            f = (i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1)
            _, ex, ey = frames[i]
            F.append(f if np.dot(face_normal(V[list(f)]), -db * ex + da * ey) > 0 else f[::-1])
        used = sorted({k for f in F for k in f})
        at = {k: i for i, k in enumerate(used)}
        parts.add('m:' + key, V[used], [tuple(at[k] for k in f) for f in F], None, lite=lite)


def rails(parts):
    for sg in (-1, 1):
        inn = np.array((0.0, -sg, 0.0))
        lean = axes((0.0, -sg * 0.943, 0.332))       # on the leaning face: u, v, out
        path = np.linspace(S0, S1, 18)
        sweep(parts, [(sill(sg, s, 0, 0), inn, UP) for s in path], RAIL, SKIN, lite=True)
        tube(parts, 'rubber', [sill(sg, s, 0.0085, 0.0062) for s in np.linspace(3.10, S1, 26)], 0.0088, 8)      # canopy seal, over the edge of the glass
        tube(parts, 'line', [sill(sg, s, 0.0585, -0.0085) for s in path], 0.0013, 5)
        face = lambda s, v=-0.0265: sill(sg, s, 0.0625, v)
        for s in np.arange(3.80, 5.02, 0.076):
            screw(parts, sill(sg, s, 0.0343, -0.0058), UP, 0.0034)
            if not 4.10 < s < 4.30:
                screw(parts, face(s + 0.038), lean[2], 0.0036)
        for s in (3.90, 4.40, 4.86):                 # splice blocks over the rail
            p = sill(sg, s, 0.045, 0.0005)
            cbox(parts, 'rail', p, (0.058, 0.040, 0.0085), ch=0.0022)
            cbox(parts, 'rail', face(s) + lean[2] * 0.002, (0.058, 0.042, 0.009), lean, 0.0022)
            for d in (-0.020, 0.020):
                screw(parts, p + (d, 0, 0.0043), UP, 0.0038)
                for v in (-0.011, 0.011):
                    screw(parts, face(s) + lean[2] * 0.0065 + (d, 0, 0) + lean[1] * v, lean[2], 0.0032)
        for s in (4.02, 4.56):                       # latch hooks of the canopy, bare metal
            p = sill(sg, s, 0.036, -0.004)
            cbox(parts, 'steel', p, (0.074, 0.026, 0.005), ch=0.0015)
            for d in (-0.014, 0.014):
                cbox(parts, 'steel', p + (d, 0, 0.012), (0.006, 0.022, 0.020), ch=0.0018)
            rod(parts, 'chrome', p + (-0.024, 0, 0.0135), p + (0.024, 0, 0.0135), 0.0052, n=12)
            cbox(parts, 'steel', p + (0, sg * 0.004, 0.012), (0.018, 0.012, 0.016), axes((0, 0.35 * sg, 1.0)), 0.003)
            for d in (-0.030, 0.030):
                screw(parts, p + (d, 0, 0.0025), UP, 0.0034)
        for s0, s1, key in ((4.49, 4.53, 'line'), (3.80, 3.84, 'amber')):
            p, q = sill(sg, s0, 0.0343, -0.0052), sill(sg, s1, 0.0343, -0.0052)
            cbox(parts, key, (p + q) / 2, (s1 - s0, 0.0070, 0.0010), ch=0.0003)
    # canopy switch: a guarded toggle's housing on the left placard, a locking pin with its flag on the right one
    q = sill(1, 4.265, 0.0625, -0.0265)
    n = axes((0.0, -0.943, 0.332))[2]
    rod(parts, 'steel', q, q + n * 0.004, 0.0085, n=16)
    rod(parts, 'chrome', q, q + n * 0.018, 0.0038, n=10)
    ring(parts, 'chrome', q + n * 0.018 + (0, 0, -0.008), (1, 0, 0), 0.0085, 0.0012, 16, 5)
    tag = q + n * 0.017 + np.array((0.004, 0, -0.030))
    cbox(parts, 'red', tag, (0.018, 0.0016, 0.036), ch=0.0005)


def walls(parts):
    for sg in (-1, 1):
        inn = np.array((0.0, -sg, 0.0))
        S = np.linspace(3.80, 5.05, 14)
        top = [sill(sg, s, 0.047, -0.054) for s in S]
        bot = [np.array((s, sg * WALL, CL.CONSOLE_Z - 0.012 if s <= CL.CONS_S1 else CL.FLOOR_Z + 0.25)) for s in S]
        mid = [np.array((s, sg * WALL, t[2] - 0.004)) for s, t in zip(S, top)]
        n = len(S)
        V = np.concatenate([bot, mid, top])
        add_world(parts, 'wall', V, [(r + i, r + i + 1, r + n + i + 1, r + n + i) for r in (0, n) for i in range(n - 1)], lite=True, toward=COCKPIT_C)
        # trough between the console and the wall, with the looms in clamps
        V = [(3.80, sg * (CL.CONS_YO - 0.004), CL.CONSOLE_Z - 0.010), (5.0, sg * (CL.CONS_YO - 0.004), CL.CONSOLE_Z - 0.010),
             (5.0, sg * WALL, CL.CONSOLE_Z - 0.010), (3.80, sg * WALL, CL.CONSOLE_Z - 0.010)]
        add_world(parts, 'black', V, [(0, 1, 2, 3)], toward=COCKPIT_C)
        for y, z, r, key, wave in ((0.4125, 0.000, 0.0060, 'rubber', 0.0012), (0.4185, 0.013, 0.0044, 'steel', 0.0), (0.4190, 0.024, 0.0052, 'rubber', 0.0016)):
            tube(parts, key, [(s, sg * (y + wave * math.sin(23 * s)), CL.CONSOLE_Z + z) for s in np.linspace(3.86, 5.0, 24)], r, 6)
        for s in np.arange(3.915, 4.98, 0.105):
            cbox(parts, 'gray', (s, sg * 0.4165, CL.CONSOLE_Z + 0.011), (0.010, 0.017, 0.036), ch=0.002)
            screw(parts, (s, sg * 0.4080, CL.CONSOLE_Z + 0.018), inn, 0.0028)
        for s in np.arange(3.97, 5.0, 0.142):        # pressed frames
            cbox(parts, 'wall', (s, sg * (WALL - 0.004), CL.CONSOLE_Z + 0.062), (0.016, 0.014, 0.092), ch=0.004)
        # edge of the console: an extrusion with its fasteners, along the inner side and across the front
        s0, s1, yi, z = CL.CONS_S0, CL.CONS_S1, CL.CONS_YI, CL.CONSOLE_Z
        cbox(parts, 'rail', ((s0 + s1) / 2, sg * yi, z - 0.0060), (s1 - s0, 0.0090, 0.0190), ch=0.0022, lite=True)
        cbox(parts, 'rail', (s0 - 0.001, sg * (yi + CL.CONS_YO) / 2, z - 0.0060), (0.0090, CL.CONS_YO - yi, 0.0190), ch=0.0022)
        for s in np.arange(s0 + 0.04, s1, 0.075):
            screw(parts, (s, sg * (yi - 0.0045), z - 0.006), inn, 0.0030)
        for k in range(3):
            cbox(parts, 'wall', ((s0 + s1) / 2 + 0.10, sg * (yi - 0.001), z - 0.055 - 0.062 * k), (0.62, 0.012, 0.022), ch=0.005)


def fittings(parts):
    z = CL.CONSOLE_Z
    # right: canopy handle, its arm in a slotted guide
    y = WALL - 0.012
    p = np.array((4.135, y, z + 0.066))
    rod(parts, 'steel', p + (0, 0.010, 0), p + (0, -0.016, 0), 0.0165, 0.0150, 20)
    rod(parts, 'chrome', p + (0, -0.015, 0), p + (0, -0.021, 0), 0.0065, n=10)
    a, b = p + (0.006, -0.012, 0.0), p + (0.128, -0.014, 0.008)
    cbox(parts, 'steel', (a + b) / 2, (np.linalg.norm(b - a), 0.0075, 0.0150), axes((0, -1, 0), (-(b - a)[2], 0, (b - a)[0])), 0.002)
    rod(parts, 'steel', b + (0, 0.004, 0), b + (0, -0.030, 0.004), 0.0070, 0.0062, 14)
    cbox(parts, 'steel', p + (0.070, -0.004, -0.026), (0.062, 0.0040, 0.050), ch=0.001)
    for d in (-0.018, 0.018):
        cbox(parts, 'black', p + (0.070 + d, -0.0062, -0.030), (0.007, 0.0012, 0.026), ch=0.0004)
        screw(parts, p + (0.070 + d, -0.0062, -0.008), (0, -1, 0), 0.0036)
    # left: hand crank of the canopy, folded
    p = np.array((4.225, -y, z + 0.064))
    rod(parts, 'steel', p + (0, -0.010, 0), p + (0, 0.014, 0), 0.0190, 0.0170, 22)
    ring(parts, 'black', p + (0, 0.013, 0), (0, 1, 0), 0.0120, 0.0022, 20, 6)
    cbox(parts, 'steel', p + (-0.036, 0.018, 0.004), (0.090, 0.0065, 0.0135), ch=0.002)
    rod(parts, 'black', p + (-0.074, 0.019, 0.004), p + (-0.074, 0.046, 0.004), 0.0082, 0.0072, 16)
    # left, ahead of the throttle: yellow alternate gear handle in its bracket
    p = np.array((3.885, -y, z + 0.052))
    cbox(parts, 'plate', p + (0, 0.001, 0), (0.060, 0.010, 0.062), ch=0.002)
    loop = [p + d for d in ((-0.018, 0.006, -0.012), (-0.020, 0.020, -0.012), (-0.018, 0.024, 0.014), (0.018, 0.024, 0.014), (0.020, 0.020, -0.012), (0.018, 0.006, -0.012))]
    tube(parts, 'yellow', spline(loop, 20), 0.0046, 8)
    for d in (-0.023, 0.023):
        for e in (-0.024, 0.024):
            screw(parts, p + (d, 0.006, e), (0, 1, 0), 0.0030)
    # utility lamps, one each side behind the arms: ball joint on the rail, barrel, coiled cord down to the console
    for sg in (-1, 1):
        q = sill(sg, 4.475, 0.060, -0.004)
        rod(parts, 'black', q - (0, 0, 0.006), q + (0, 0, 0.010), 0.0125, 0.0095, 16)
        d = np.array((-0.72, -sg * 0.45, -0.18)); d /= np.linalg.norm(d)
        c = q + (0, 0, 0.018)
        rod(parts, 'chrome', c - d * 0.034, c + d * 0.030, 0.0118, 0.0128, 20)
        rod(parts, 'black', c + d * 0.029, c + d * 0.042, 0.0152, 0.0160, 20)
        rod(parts, 'lamp', c + d * 0.0415, c + d * 0.0428, 0.0128, n=20)
        rod(parts, 'black', c - d * 0.034, c - d * 0.044, 0.0100, 0.0080, 14)
        ring(parts, 'black', c + d * 0.004, d, 0.0128, 0.0014, 20, 5)
        a, b = c - d * 0.044, np.array((4.665, sg * 0.398, z + 0.014))
        way = spline([a, a - d * 0.030 + (0, 0, -0.006), (a + b) / 2 + (0, 0, -0.034), b], 113)
        coil = []
        for i, w in enumerate(way):
            t = way[min(i + 1, 112)] - way[max(i - 1, 0)]
            U = axes(t)
            grow = min(1.0, i / 8, (112 - i) / 8)
            coil.append(w + 0.0068 * grow * (math.cos(i * 0.9) * U[0] + math.sin(i * 0.9) * U[1]))
        tube(parts, 'rubber', coil, 0.0019, 5)
        rod(parts, 'steel', b - (0, 0, 0.014), b + (0, 0, 0.004), 0.0085, n=6)
    # right: corrugated oxygen hose from its connector on the console to the seat
    a = np.array((4.700, 0.330, z + 0.002))
    rod(parts, 'steel', a, a + (0, 0, 0.018), 0.0175, 0.0160, 18)
    ring(parts, 'chrome', a + (0, 0, 0.010), UP, 0.0170, 0.0016, 20, 5)
    way = spline([a + (0, 0, 0.016), a + (-0.004, -0.004, 0.048), a + (-0.030, -0.040, 0.092), a + (-0.050, -0.105, 0.110), a + (-0.040, -0.165, 0.090)], 60)
    tube(parts, 'hose', way, [0.0128 + 0.0016 * (i % 2) for i in range(60)], 10)


def build(parts):
    rails(parts)
    walls(parts)
    fittings(parts)
