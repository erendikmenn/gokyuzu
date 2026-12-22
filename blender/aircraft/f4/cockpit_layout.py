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
    return G.rim(s)[1] - .33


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
        z0, z1 = deck(s), rz - .032
        z = z0 + (z1 - z0) * (y / .28 + .5)
        lim = np.interp(z, [z0, rz - .14, rz - .032], [ry + .070, ry + .050, ry - .012])
        return np.array([s, sg * min(wall_y(s, z), lim), z])
    return f


SILL = (3.72, 5.22)


def _sill(sg):
    def f(x, y):
        s = sum(SILL) / 2 - sg * -x
        ry, rz = G.rim(s)
        return np.array([s, sg * (ry - .026 + y), rz + .0078])      # the picture's upper edge lies outboard
    return f


def _arch(x, y):
    """Inside of the windscreen arch and of the canopy's front bow behind it, which meet at one line."""
    k = x / ARCH[0] * 2 * .94
    (b, t), h = G.SEG['windscreen'][1], math.cos(k * math.pi / 2)
    return G.canopy_point(b + (t - b) * h + y + .003, k, -.0150)


ARCH = (1.36, .118)
TILT = 8.0
PLATES = {p.name: p for p in (
    tilted('main', (3.995, 0, 2.505), .70, .44, TILT),
    tilted('mfd', (3.995 - .110 * math.sin(math.radians(TILT)) + .020, -.205, 2.505 + .110 * math.cos(math.radians(TILT)) + .003), .165, .185, TILT),
    tilted('ufc', (4.012, 0, 2.744), .166, .108, 14),
    tilted('slot', (4.006, 0, 2.654), .172, .066, 32),
    tilted('sub_L', (4.075, -.352, 2.395), .165, .20, 16, yaw=-30),
    tilted('sub_R', (4.075, .352, 2.395), .165, .20, 16, yaw=30),
    tilted('ped', (4.042, 0, 2.160), .172, .25, 12),
    Plate('con_L', CON_Y[1] - CON_Y[0], CON_S[1] - CON_S[0], 2400, at=_console(-1), n=9),
    Plate('con_R', CON_Y[1] - CON_Y[0], CON_S[1] - CON_S[0], 2400, at=_console(1), n=9),
    Plate('wall_L', WALL[1] - WALL[0], .28, 1250, at=_wall(-1), n=8),
    Plate('wall_R', WALL[1] - WALL[0], .28, 1250, at=_wall(1), n=8),
    Plate('sill_L', SILL[1] - SILL[0], .044, 1700, at=_sill(-1), n=12),
    Plate('sill_R', SILL[1] - SILL[0], .044, 1700, at=_sill(1), n=12),
    tilted('pedal', (0, 0, 0), .130, .095, 20, px=1500),
    Plate('arch', *ARCH, 1400, at=_arch, n=40),
    Plate('box', .286, .222, 1500, c=(EYE[0] + .2340, 0, EYE[2] - .012), right=(0, -1, 0), up=(0, 0, 1)),      # head box of the seat, seen on looking back
    Plate('pad', .196, .141, 1500, c=(EYE[0] + .2095, 0, EYE[2] - .015), right=(0, -1, 0), up=(0, 0, 1)),
)}
# long narrow plates lie on their side in the atlas
TURNED = ('con_L', 'con_R')


def pack():
    """Rectangles (x, y, w, h, turned) of the plates at the top of the atlas, in pixels from the top left; and the height used."""
    items = []
    for p in PLATES.values():
        w, h = p.size()
        t = p.name in TURNED
        items.append((p.name, *((h, w) if t else (w, h)), t))
    items.sort(key=lambda i: -i[2])
    out, shelves, gap = {}, [], 6
    for name, w, h, t in items:
        for sh in shelves:                                        # [y, height, next x]
            if h <= sh[1] and sh[2] + w + gap <= ATLAS:
                out[name] = (sh[2], sh[0], w, h, t)
                sh[2] += w + gap
                break
        else:
            y = shelves[-1][0] + shelves[-1][1] + gap if shelves else gap
            shelves.append([y, h, gap + w + gap])
            out[name] = (gap, y, w, h, t)
    return out, shelves[-1][0] + shelves[-1][1] + gap


# ---------------------------------------------------------------------------------------------------------------------- main panel
OUTLINE = [(-.285, -.207), (.285, -.207), (.303, -.190), (.338, -.03), (.338, .140), (.305, .212), (-.305, .216), (-.338, .180), (-.338, -.03), (-.303, -.190)]
# live dials: kind -> x, y, radius of the face (kinds: src/aircraft/f4/instruments.js)
DIALS = {'main': {'adi': (0, .040, .0515), 'hsi': (0, -.102, .0515), 'standby': (.137, .117, .0355), 'alt': (.126, .014, .0365), 'vvi': (.126, -.082, .0365),
                  'asi': (-.115, -.108, .0365), 'aoa': (-.098, -.019, .0265),
                  **{f'{k}_{c}': (x, y, .0255) for c, x in (('L', .209), ('R', .275)) for k, y in (('flow', .035), ('rpm', -.030), ('egt', -.095), ('nozzle', -.160))}},
         'ped': {'g': (-.042, .068, .029)}}
RWR = (.238, .117, .036)
MFD = (0, 0, .118)                                                # screen: middle on the bezel plate, side
MFD_KEYS = [((i - 2) * .0205, y) for y in (.0785, -.0785) for i in range(5)] + [(x, (i - 2.5) * .0185) for x in (-.0708, .0708) for i in range(6)]
LAMPS = [('RDR', -.300), ('NAV', -.272), ('A/G', -.244), ('A/A', -.216), ('RDY', -.188)]
MAIN = [('rotary', -.288, -.083, 'WPN'), ('rotary', -.226, -.083, 'STA'), ('knob', -.288, -.148, 'CHAN'), ('knob', -.240, -.148, 'VOL'),
        ('toggle', -.195, -.148, 'BIT'), ('guard', -.178, -.048, ''), ('toggle', .100, -.165, 'STBY'), ('knob', .150, -.165, 'DIM'),
        ('knob', .055, -.182, 'CRS'), ('knob', -.055, -.182, 'HDG')]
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
        ('OXYGEN', .345, .446, *FULL, [('gauge', -.046, .388, 'LITERS'), ('toggle', .004, .380, 'SUPPLY'), ('toggle', .034, .380, '100%'), ('toggle', .064, .380, 'EMER'), ('knob', .034, .420, 'FLOW')]),
        ('ENGINE', .085, .335, -.084, -.046, [('toggle', -.065, .300, 'START L'), ('toggle', -.065, .255, 'START R'), ('toggle', -.065, .205, 'IGN'), ('guard', -.065, .150, 'MSTR'), ('toggle', -.065, .108, 'ANTI-ICE')]),
        ('FLAPS', .085, .335, .060, .084, [('toggle', .072, .285, 'FLAP'), ('toggle', .072, .200, 'BOARD'), ('toggle', .072, .125, 'RUD')]),
        ('FUEL', -.060, .075, *OUT_L, [('toggle', -.066, .035, 'BOOST'), ('toggle', -.043, .035, 'XFER'), ('toggle', -.020, .035, 'WING'), ('toggle', -.066, -.020, 'REFUEL'), ('guard', -.040, -.020, 'DUMP'), ('toggle', -.018, -.020, 'FEED')]),
        ('AFCS', -.060, .075, *IN_L, [('toggle', .020, .035, 'PITCH'), ('toggle', .043, .035, 'ROLL'), ('toggle', .066, .035, 'YAW'), ('button', .020, -.020, 'ALT'), ('button', .043, -.020, 'AP'), ('knob', .066, -.020, 'TRIM')]),
        ('SLATS', -.170, -.070, *OUT_L, [('guard', -.058, -.115, 'OVERRIDE'), ('lamp', -.026, -.108, 'OUT'), ('lamp', -.026, -.132, 'IN')]),
        ('INTERCOM', -.170, -.070, *IN_L, [('knob', .022, -.108, 'VOL'), ('knob', .062, -.108, 'MIC'), ('toggle', .043, -.142, 'HOT')]),
        ('AUX ARMAMENT', -.300, -.180, *OUT_L, [('rotary', -.052, -.222, 'SELECT'), ('toggle', -.020, -.215, 'NOSE'), ('toggle', -.064, -.272, 'GUN'), ('toggle', -.040, -.272, 'AUTO'), ('toggle', -.018, -.272, 'CLR')]),
        ('ANTI-G', -.300, -.180, *IN_L, [('valve', .043, -.238, 'TEST')]),
        ('', -.446, -.310, *OUT_L, []), ('', -.446, -.310, *IN_L, []),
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
QUADRANT = (-.040, .056, .085, .335)                               # x0, x1, y0, y1 of the throttle quadrant on con_L
# static pressure gauges: plate, x, y, r, title, needle (degrees clockwise from the top)
GAUGES = [('sub_L', -.045, -.045, .024, 'BRAKE', 40), ('sub_L', .008, -.045, .020, 'OXY', 60), ('ped', .042, .078, .019, 'OIL L', 30), ('ped', .042, .030, .019, 'OIL R', 34),
          ('ped', -.052, .008, .019, 'UTIL', 20), ('ped', -.008, .008, .019, 'PC-1', 24), ('ped', .042, -.018, .019, 'PC-2', 22), ('ped', -.045, -.050, .022, 'PNEU', 48)]
SUB_L = [('lamp', -.040, .070, 'NOSE'), ('lamp', -.012, .070, 'LEFT'), ('lamp', .016, .070, 'RIGHT'), ('toggle', -.055, .020, 'LDG LT'), ('toggle', -.028, .020, 'TAXI'), ('button', .008, .020, 'SKID')]
PED = [('button', .020, -.052, 'RESET'), ('toggle', .055, -.056, 'STICK')]

# ---------------------------------------------------------------------------------------------------------------------- controls
STICK = dict(foot=(4.290, 0, 2.020), grip=(4.250, 0, 2.400))
THROTTLE = dict(hinge=(4.355, -.318, 2.150), grip=(4.335, -.318, 2.490))
PEDAL = dict(s=3.800, y=.132, z=2.110)
GEAR = dict(hinge=(4.030, -.392, 2.470), knob=(4.120, -.380, 2.470))
CHUTE = dict(hinge=(4.300, -.452, 2.440), end=(4.560, -.440, 2.490))
HUD = dict(low=(3.862, 2.795), high=(4.072, 3.003), half=.100)     # combining glass: s, z of its lower and upper edge, half width
HUD_VIEW = dict(top=1.2, height=16.9, width=19.27)                  # degrees at the pilot's eye the symbols' canvas covers, top: above the nose (instruments.js hudView)
