"""Front cockpit of the F-4E 2020: where everything is. Shared by cockpit_art.py (project venv, draws the faces) and cockpit.py
(Blender, builds, lights and exports). Body frame of geom.py: s aft, y right, z up, metres.

Places: docs/aircraft/f4-veri.md section 12 (the 2020's front panel, read off a photograph that is only looked at) and
T.O. 1F-4E-1 figure FO-9 for the consoles, the sub-panels and the pedestal. Sizes of the round instruments: standard 3 and
2 inch cases. What neither source shows (labels of the consoles' aft half, tilt of the panels) is an estimate.

A plate is a flat or bent face with artwork. Its own axes: x right and y up as the pilot reads it, h out of the face, zero in
its middle. Artwork, geometry and live dials all use these axes, so a thing has one position in one place: the tables here."""
import math

import numpy as np

import geom as G

EYE = np.array([4.61, 0, 2.985])                   # aircrew.py EYE['front']
ATLAS = 4096
FLOOR = 1.985
CON_S = (4.10, 5.00)
CON_Y = (.264, .436)


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


class Plate:
    def __init__(self, name, w, h, px, at=None, c=None, right=None, up=None, n=1):
        self.name, self.w, self.h, self.px, self.n = name, w, h, px, n
        self.flat = at is None
        if self.flat:
            c, r, u = np.asarray(c, float), unit(right), unit(up)
            nrm = np.cross(r, u)
            self.c, self.r, self.u, self.nrm = c, r, u, nrm
            self.face = lambda x, y: c + r * x + u * y
        else:
            self.face = at

    def at(self, x, y, h=0.0):
        p = self.face(x, y)
        if self.flat:
            return p + self.nrm * h
        e = 1e-3
        a, b = self.face(x + e, y) - self.face(x - e, y), self.face(x, y + e) - self.face(x, y - e)
        return p + unit(np.cross(a, b)) * h

    def size(self):
        return round(self.w * self.px), round(self.h * self.px)


def tilted(name, c, w, h, tilt, px=2600, yaw=0.0):
    """Face looking aft, its top leaning ahead by tilt degrees; yaw > 0 turns it to look to the left (right hand side)."""
    t, a = math.radians(tilt), math.radians(yaw)
    right = np.array([math.sin(a), math.cos(a), 0])
    ahead = np.array([-math.cos(a), math.sin(a), 0])
    return Plate(name, w, h, px, c=c, right=right, up=ahead * math.sin(t) + np.array([0, 0, 1]) * math.cos(t))


def deck(s):
    """Height of the console tops."""
    return G.rim(s)[1] - .24


def _console(sg):
    mid, y0 = sum(CON_S) / 2, sg * sum(CON_Y) / 2
    return lambda x, y: np.array([mid - y, y0 + x, deck(mid - y) + .010])


def wall_y(s, z):
    h = G.fwd_half(s)
    return float(np.interp(z, h[::-1][:, 1], h[::-1][:, 0])) - .045


WALL = (3.98, 5.02)


def _wall(sg):
    def f(x, y):
        s = sum(WALL) / 2 - sg * -x
        ry, rz = G.rim(s)
        z0, z1 = deck(s), rz - beam_h(s) - .004
        z = z0 + (z1 - z0) * (y / .28 + .5)
        lim = np.interp(z, [z0, z1], [ry + .070, ry + .040])
        return np.array([s, sg * min(wall_y(s, z), lim), z])
    return f


SILL = (3.98, 5.22)


def beam_h(s):
    """Height of the riveted beam that carries the sill: it grows thinner ahead of the throttles."""
    return float(np.interp(s, [3.98, 4.10, 4.36, 5.2], [.052, .060, .090, .098]))


def _beam(sg):
    """Inner face of the beam, seen from the seat."""
    def f(x, y):
        s = sum(SILL) / 2 - sg * -x
        ry, rz = G.rim(s)
        k = .5 - y / .10                                            # 0 at the upper edge, 1 at the lower
        return np.array([s, sg * (ry - .0525 + .007 * k), rz - .006 - (beam_h(s) - .006) * k])
    return f


# on the beam: station and height on the plate (its holes, its big bolts, the joints of its pieces)
BEAM_HOLES = [(4.335, -.004, .0095), (4.560, .006, .0105), (4.865, -.002, .0105), (5.090, .004, .0095)]
BEAM_BOLTS = [(4.055, -.010), (4.150, -.012), (4.200, -.024), (4.262, .012), (4.292, -.026), (4.392, .016), (4.418, -.026), (4.480, .018), (4.506, -.022), (4.618, .022), (4.640, -.024), (4.800, .018), (4.815, -.026), (4.930, .020), (4.945, -.024), (5.020, .018), (5.035, -.026), (5.150, .012)]
BEAM_JOINTS = (4.240, 4.590, 4.980)
ARCH_SEAL = .012                                                   # the joint of windscreen and canopy above the middle of the plate


def _sill(sg):
    def f(x, y):
        s = sum(SILL) / 2 - sg * -x
        ry, rz = G.rim(s)
        return np.array([s, sg * (ry - .0225 + y), rz + .0058])      # the picture's upper edge lies outboard
    return f


def bow(k, ds=0.0, lift=0.0):
    """Point on the bow where windscreen and canopy meet: k = -1 (left sill) .. 1, ds aft of the joint, lift out of the glass."""
    (b, t), h = G.SEG['windscreen'][1], math.cos(k * math.pi / 2)
    return G.canopy_point(b + (t - b) * h + ds, k, lift)


ARCH = (1.36, .150)
BOW_IN = -.030                                                     # inner face of the bow, below the glass
_arch = lambda x, y: bow(x / ARCH[0] * 2 * .965, y + .012, BOW_IN)
TILT = 8.0
MAIN_C = (3.935, 0, 2.530)
_on_main = lambda x, y, h: np.array(MAIN_C) + np.array([-math.sin(math.radians(TILT)), 0, math.cos(math.radians(TILT))]) * y + np.array([math.cos(math.radians(TILT)), 0, math.sin(math.radians(TILT))]) * h + np.array([0, x, 0])
class Soft:
    """Cushion with round corners: x round it from flank to flank as the pilot sees it on looking back, y up its front and over its
    top edge. half: half its width, r: corners, curl: top edge, front: how far behind the eye at height z above the eye. Estimates
    that fit the Mk H7 of T.O. 1F-4E-1 figure 1-47."""

    def __init__(self, half, r, flank, z0, z1, curl, top, front):
        self.half, self.r, self.flank, self.z0, self.z1, self.curl, self.top, self.front = half, r, flank, z0, z1, curl, top, front
        self.f, self.c = half - r, r * math.pi / 2                  # along x: middle to corner, the corner
        self.n0, self.n1 = z1 - z0, curl * math.pi / 2              # along y: front, the edge
        self.w, self.h = 2 * (self.f + self.c + flank), self.n0 + self.n1 + top

    def __call__(self, x, y):
        a, v = abs(x), y + self.h / 2
        if v < self.n0:
            z, inset = self.z0 + v, 0.0
        elif v < self.n0 + self.n1:
            t = (v - self.n0) / self.curl
            z, inset = self.z1 + self.curl * math.sin(t), self.curl * (1 - math.cos(t))
        else:
            z, inset = self.z1 + self.curl + (v - self.n0 - self.n1) * .12, self.curl + v - self.n0 - self.n1
        if a < self.f:
            out, back, n = a, 0.0, (0.0, -1.0)
        elif a < self.f + self.c:
            t = (a - self.f) / self.r
            out, back, n = self.f + self.r * math.sin(t), self.r * (1 - math.cos(t)), (math.sin(t), -math.cos(t))
        else:
            out, back, n = self.half, self.r + a - self.f - self.c, (1.0, 0.0)
        return EYE + [self.front(z) + back - inset * n[1], -math.copysign(out - inset * n[0], x), z]

    def cells(self):
        """Its faces on the plate."""
        f, c = self.f, self.c
        n = 3 if self.r > .03 else 2                               # faces round a corner
        side = [f + c * i / n for i in range(n + 1)] + [self.w / 2]
        X = [-x for x in side[::-1]] + [0] + side
        Y = [v - self.h / 2 for v in (0, self.n0, self.n0 + self.n1 / 3, self.n0 + self.n1 * 2 / 3, self.n0 + self.n1, self.h)]
        return [[(x0, y0), (x1, y0), (x1, y1), (x0, y1)] for x0, x1 in zip(X, X[1:]) for y0, y1 in zip(Y, Y[1:])]


SOFT = {'pack': Soft(.172, .035, .070, -.300, -.165, .030, .025, lambda z: .236 + .045 * (z + .13)),      # parachute, behind the shoulders
        'back': Soft(.162, .026, .018, -.840, -.268, .028, .020, lambda z: .195 + .050 * (z + .84))}         # cushion of the back


PLATES = {p.name: p for p in (
    tilted('main', MAIN_C, .70, .44, TILT),
    tilted('mfd', _on_main(-.205, .110, .024), .165, .185, TILT),
    tilted('ufc', (4.012, 0, 2.744), .166, .108, 14),
    tilted('slot', (4.012, 0, 2.666), .172, .048, -10),
    tilted('sub_L', (4.040, -.373, 2.458), .165, .20, 40, yaw=-20),
    tilted('sub_R', (4.040, .373, 2.458), .165, .20, 40, yaw=20),
    tilted('ped', (4.004, 0, 2.186), .172, .25, 10),
    Plate('con_L', CON_Y[1] - CON_Y[0], CON_S[1] - CON_S[0], 2400, at=_console(-1), n=9),
    Plate('con_R', CON_Y[1] - CON_Y[0], CON_S[1] - CON_S[0], 2400, at=_console(1), n=9),
    Plate('wall_L', WALL[1] - WALL[0], .28, 900, at=_wall(-1), n=8),
    Plate('wall_R', WALL[1] - WALL[0], .28, 900, at=_wall(1), n=8),
    Plate('sill_L', SILL[1] - SILL[0], .036, 1700, at=_sill(-1), n=10),
    Plate('sill_R', SILL[1] - SILL[0], .036, 1700, at=_sill(1), n=10),
    Plate('beam_L', SILL[1] - SILL[0], .10, 1700, at=_beam(-1), n=12),
    Plate('beam_R', SILL[1] - SILL[0], .10, 1700, at=_beam(1), n=12),
    tilted('pedal', (0, 0, 0), .130, .095, 20, px=1500),
    tilted('mirror', (0, 0, 0), .088, .025, 0, px=3000),
    Plate('arch', *ARCH, 1300, at=_arch, n=36),
    Plate('box', .286, .222, 1100, c=(EYE[0] + .2340, 0, EYE[2] - .012), right=(0, -1, 0), up=(0, 0, 1)),      # head box of the seat, seen on looking back
    Plate('pad', .196, .141, 1100, c=(EYE[0] + .2095, 0, EYE[2] - .015), right=(0, -1, 0), up=(0, 0, 1)),
    Plate('hs_L', .154, .260, 1000, c=(EYE[0] + .310, -.1455, EYE[2] - .0025), right=(1, 0, 0), up=(0, 0, 1)),        # its sides
    Plate('hs_R', .154, .260, 1000, c=(EYE[0] + .310, .1455, EYE[2] - .0025), right=(-1, 0, 0), up=(0, 0, 1)),
    *(Plate(n, q.w, q.h, px, at=q) for (n, q), px in zip(SOFT.items(), (950, 640))),
    Plate('rear', .80, .44, 360, c=(5.297, 0, 2.678), right=(0, -1, 0), up=(0, 0, 1)),      # bulkhead behind the seat
)}
# long narrow plates lie on their side in the atlas
TURNED = ('con_L', 'con_R', 'rear', 'pack')


def pack():
    """Rectangles (x, y, w, h, turned) of the plates at the top of the atlas, in pixels from the top left; and the height used.
    Each plate, the largest first, goes where the skyline is lowest."""
    items = []
    for p in PLATES.values():
        w, h = p.size()
        t = p.name in TURNED
        items.append((p.name, *((h, w) if t else (w, h)), t))
    items.sort(key=lambda i: (-i[2] * i[1], i[0]))
    out, gap = {}, 6
    sky = np.zeros(ATLAS // 2, int) + gap                             # height used in every second column
    for name, w, h, t in items:
        n = (w + gap) // 2 + 1
        x = min(range(gap // 2, len(sky) - n, 4), key=lambda i: (sky[i:i + n].max(), i))
        y = int(sky[x:x + n].max())
        sky[x:x + n] = y + h + gap
        out[name] = (2 * x, y, w, h, t)
    return out, int(sky.max())


# ---------------------------------------------------------------------------------------------------------------------- main panel
def _outline():
    """Wide round shoulders under the glare shield, small corners below."""
    out = []
    for x, y, r, a0 in ((.323, -.194, .012, -90), (.335 - .085, .212 - .085, .085, 0), (-.335 + .085, .212 - .085, .085, 90), (-.323, -.194, .012, 180)):
        for i in range(7 if r > .05 else 3):
            a = math.radians(a0 + 90 * i / (6 if r > .05 else 2))
            out.append((x + r * math.cos(a), y + r * math.sin(a)))
    return out


OUTLINE = _outline()
# raised plates that stand on the main panel: x0, y0, x1, y1, height
MODULES = [(-.327, -.199, -.156, -.062, .005), (-.327, -.059, -.152, .012, .0035), (.092, .160, .290, .187, .004), (.092, -.199, .172, -.137, .004)]


def lift(x, y):
    """Height of what lies on the main panel at x, y."""
    return max([h for x0, y0, x1, y1, h in MODULES if x0 <= x <= x1 and y0 <= y <= y1], default=0.0)


CASE_H = .0085                                                      # front of the instrument cases; the live dials lie behind it at .0018
# live dials: kind -> x, y, radius of the face (kinds: src/aircraft/f4/instruments.js)
DIALS = {'main': {'adi': (0, .008, .0515), 'hsi': (0, -.119, .0515), 'standby': (.137, .112, .0355), 'alt': (.120, .018, .0365), 'vvi': (.120, -.076, .0365),
                  'asi': (-.108, -.112, .0365), 'aoa': (-.105, -.022, .0265),
                  **{f'{k}_{c}': (x, y, .0255) for c, x in (('L', .206), ('R', .271)) for k, y in (('flow', .035), ('rpm', -.030), ('egt', -.095), ('nozzle', -.160))}},
         'ped': {'g': (-.042, .068, .029)}}
RWR = (.240, .112, .036)
MFD = (0, 0, .118)                                                # screen: middle on the bezel plate, side
MFD_KEYS = [((i - 2) * .0205, y) for y in (.0785, -.0785) for i in range(5)] + [(x, (i - 2.5) * .0185) for x in (-.0708, .0708) for i in range(6)]
LAMPS = [('RDR', -.300), ('NAV', -.272), ('A/G', -.244), ('A/A', -.216), ('RDY', -.188)]
MAIN = [('rotary', -.292, -.098, 'WPN'), ('rotary', -.226, -.098, 'STA'), ('knob', -.296, -.164, 'CHAN'), ('knob', -.252, -.164, 'VOL'),
        ('toggle', -.212, -.162, 'BIT'), ('button', -.180, -.164, 'TEST'), ('guard', -.174, -.038, ''), ('toggle', .108, -.172, 'STBY'), ('knob', .150, -.172, 'DIM'),
        ('knob', .0475, -.1665, ''), ('knob', -.0475, -.1665, '')]
UFC_ROUND = [(x, .036) for x in (-.066, -.0396, -.0132, .0132, .0396, .066)]
UFC_KEYS = [(x, y) for y in (.0125, -.0085, -.0295) for x in (-.056, -.028, 0, .028, .056)]
# right sub-panel: warning lights, 4 columns by 11 rows
WARN = [('FIRE L', 'FIRE R', 'OVHT L', 'OVHT R'), ('CANOPY', 'HOOK', 'WHEELS', 'ALT'), ('FUEL LOW', 'BINGO', 'TANK 7', 'EXT'), ('L GEN', 'R GEN', 'BUS TIE', 'DC BUS'),
        ('UTIL', 'PC-1', 'PC-2', 'HYD'), ('OIL', 'L AICE', 'R AICE', 'PITOT'), ('SLATS', 'SPD BRK', 'AUTO P', 'YAW'), ('CABIN', 'OXYGEN', 'WSHLD', 'DEFOG'),
        ('RADAR', 'INS', 'MC', 'BUS'), ('IFF', 'ECM', 'CHAFF', 'FLARE'), ('CHUTE', 'AR DOOR', 'TANK', 'ASP')]


def warn_xy(row, col):
    return -.0585 + col * .036, .070 - row * .0142


# console modules: title, y0, y1, x0, x1, items (kind, x, y, label)
FULL, OUT_L, IN_L = (-.084, .084), (-.084, -.002), (.002, .084)
CONSOLES = {
    'con_L': [
        ('ENGINE', .345, .446, -.084, -.002, [('toggle', -.066, .405, 'START L'), ('toggle', -.043, .405, 'START R'), ('toggle', -.020, .405, 'IGN'), ('guard', -.062, .368, 'MSTR'), ('toggle', -.030, .368, 'ICE')]),
        ('FLAPS', .250, .340, -.084, -.002, [('toggle', -.062, .305, 'FLAP'), ('toggle', -.036, .305, 'BOARD'), ('lamp', -.014, .312, 'OUT'), ('lamp', -.014, .280, 'IN'), ('toggle', -.050, .272, 'RUD')]),
        ('OXYGEN', .150, .244, *FULL, [('gauge', -.046, .200, 'LITERS'), ('toggle', .004, .194, 'SUPPLY'), ('toggle', .034, .194, '100%'), ('toggle', .064, .194, 'EMER'), ('knob', .034, .226, 'FLOW')]),
        ('FUEL', .010, .144, *OUT_L, [('toggle', -.066, .105, 'BOOST'), ('toggle', -.043, .105, 'XFER'), ('toggle', -.020, .105, 'WING'), ('toggle', -.066, .050, 'REFUEL'), ('guard', -.040, .050, 'DUMP'), ('toggle', -.018, .050, 'FEED')]),
        ('AFCS', .010, .144, *IN_L, [('toggle', .020, .105, 'PITCH'), ('toggle', .043, .105, 'ROLL'), ('toggle', .066, .105, 'YAW'), ('button', .020, .050, 'ALT'), ('button', .043, .050, 'AP'), ('knob', .066, .050, 'TRIM')]),
        ('SLATS', -.095, .004, *OUT_L, [('guard', -.058, -.042, 'OVERRIDE'), ('lamp', -.026, -.035, 'OUT'), ('lamp', -.026, -.060, 'IN')]),
        ('INTERCOM', -.095, .004, *IN_L, [('knob', .022, -.034, 'VOL'), ('knob', .062, -.034, 'MIC'), ('toggle', .043, -.068, 'HOT')]),
        ('AUX ARMAMENT', -.225, -.101, *OUT_L, [('rotary', -.052, -.145, 'SELECT'), ('toggle', -.020, -.138, 'NOSE'), ('toggle', -.064, -.195, 'GUN'), ('toggle', -.040, -.195, 'AUTO'), ('toggle', -.018, -.195, 'CLR')]),
        ('ANTI-G', -.225, -.101, *IN_L, [('valve', .043, -.160, 'TEST')]),
        ('', -.446, -.231, *OUT_L, []), ('', -.446, -.231, *IN_L, []),
    ],
    'con_R': [
        ('GENERATORS', .345, .446, *FULL, [('toggle', -.060, .388, 'L GEN'), ('toggle', -.026, .388, 'R GEN'), ('lamp', -.060, .422, 'OUT'), ('lamp', -.026, .422, 'OUT'), ('knob', .018, .395, 'BRT'), ('gauge', .056, .395, 'VOLTS')]),
        ('COMM', .205, .335, *OUT_L, [('window', -.043, .302, '243.00'), ('knob', -.066, .265, '100'), ('knob', -.043, .265, '10'), ('knob', -.020, .265, '1'), ('rotary', -.060, .228, 'MODE'), ('toggle', -.022, .228, 'SQL')]),
        ('TEMP', .205, .335, *IN_L, [('gauge', .043, .295, 'CABIN'), ('knob', .024, .235, 'AUTO'), ('toggle', .062, .235, 'VENT')]),
        ('NAVIGATION', .060, .195, *OUT_L, [('window', -.043, .162, 'N 39.78'), ('window', -.043, .140, 'E 30.58'), ('rotary', -.060, .092, 'WPT'), ('knob', -.022, .098, 'SLEW')]),
        ('CIRCUIT BREAKERS', .060, .195, *IN_L, [('cb', .018 + c * .0125, .165 - r * .022, '') for r in range(4) for c in range(5)]),
        ('WEAPONS', -.105, .050, *OUT_L, [('lamp', -.070, .018, 'LO'), ('lamp', -.052, .018, 'LI'), ('lamp', -.034, .018, 'CL'), ('lamp', -.016, .018, 'RI'), ('rotary', -.055, -.030, 'STATION'), ('guard', -.018, -.030, 'JETT'), ('toggle', -.066, -.080, 'FUZE'), ('toggle', -.040, -.080, 'ARM'), ('toggle', -.018, -.080, 'SAFE')]),
        ('COMPASS', -.105, .050, *IN_L, [('gauge', .043, .000, 'SYNC'), ('rotary', .024, -.066, 'SLAVED'), ('knob', .064, -.066, 'LAT')]),
        ('IFF', -.225, -.115, *OUT_L, [('window', -.043, -.148, '7000'), ('toggle', -.066, -.190, 'M1'), ('toggle', -.048, -.190, 'M2'), ('toggle', -.030, -.190, 'M3'), ('toggle', -.012, -.190, 'M4')]),
        ('COCKPIT LIGHTS', -.225, -.115, *IN_L, [('knob', .020, -.150, 'PANEL'), ('knob', .043, -.150, 'CONS'), ('knob', .066, -.150, 'FLOOD'), ('toggle', .030, -.195, 'TEST'), ('toggle', .056, -.195, 'WHITE')]),
        ('SECURE VOICE', -.335, -.235, *OUT_L, [('rotary', -.055, -.285, 'FILL'), ('button', -.020, -.285, 'ZERO')]),
        ('EXTERIOR LIGHTS', -.335, -.235, *IN_L, [('toggle', .018, -.285, 'WING'), ('toggle', .035, -.285, 'TAIL'), ('toggle', .052, -.285, 'FORM'), ('toggle', .069, -.285, 'TAXI')]),
        ('', -.446, -.345, *FULL, []),
    ],
}
QUADRANT = (.002, .084, .250, .446)                               # x0, x1, y0, y1 of the throttle quadrant on con_L
# static pressure gauges: plate, x, y, r, title, needle (degrees clockwise from the top)
GAUGES = [('sub_L', -.045, -.045, .024, 'BRAKE', 40), ('sub_L', .008, -.045, .020, 'OXY', 60), ('ped', .042, .078, .019, 'OIL L', 30), ('ped', .042, .030, .019, 'OIL R', 34),
          ('ped', -.052, .008, .019, 'UTIL', 20), ('ped', -.008, .008, .019, 'PC-1', 24), ('ped', .042, -.018, .019, 'PC-2', 22), ('ped', -.045, -.050, .022, 'PNEU', 48)]
SUB_L = [('lamp', -.040, .070, 'NOSE'), ('lamp', -.012, .070, 'LEFT'), ('lamp', .016, .070, 'RIGHT'), ('toggle', -.055, .020, 'LDG LT'), ('toggle', -.028, .020, 'TAXI'), ('button', .008, .020, 'SKID')]
PED = [('button', .020, -.052, 'RESET'), ('toggle', .055, -.056, 'STICK')]

# ---------------------------------------------------------------------------------------------------------------------- controls
STICK = dict(foot=(4.225, 0, 2.020), grip=(4.140, 0, 2.482))
THROTTLE = dict(hinge=(4.195, -.300, 2.240), grip=(4.172, -.300, 2.548))
PEDAL = dict(s=3.800, y=.132, z=2.110)
GEAR = dict(hinge=(3.930, -.352, 2.515), knob=(4.032, -.352, 2.538))
CHUTE = dict(hinge=(4.420, -.452, 2.500), end=(4.680, -.436, 2.545))
HUD = dict(low=(3.862, 2.795), high=(4.072, 3.003), half=.100)     # combining glass: s, z of its lower and upper edge, half width
HUD_VIEW = dict(top=1.2, height=16.9, width=19.27)                  # degrees at the pilot's eye the symbols' canvas covers, top: above the nose (instruments.js hudView)
