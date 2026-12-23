"""F-22A cockpit layout (pure python): positions shared by the art generator (textures.py) and the geometry
(cockpit.py).  World frame as everywhere: station s (m aft of the nose tip), x right, z up; Blender y = Y0 - s.

Layout from the USAF cockpit photographs credited in cockpit.py:
  top centre   : wide-FOV HUD on the glareshield, Integrated Control Panel (ICP) below it,
                 Up-Front Displays (UFD, 4x3 in) left and right of the ICP, master warning / caution lights below the hood's lip
  middle row   : left SMFD (6.25 in) - PMFD (8x8 in) - right SMFD, the side facets angled toward the pilot
  right, upper : Standby Flight Display (3x3 in) above the right SMFD
  lower centre : third SMFD on the knee panel, landing-gear handle lower left
  consoles     : throttles (left), side-stick (right), ACES II seat, canopy rails
"""
import math

EYE = (0.0, 4.55, 0.86)              # design eye (x, s, z)

# ---------------------------------------------------------------- instrument panel facets
# centre facet: origin PO (s, z), "up" direction tilted back 16 deg (moving up the panel goes forward)
PO = (3.95, 0.20)
TILT = math.radians(16.3)
EW = (-math.sin(TILT), math.cos(TILT))   # (ds, dz) per metre of w
HALF_C = 0.145                           # centre facet half width (u): PMFD bezel-to-bezel with the side SMFDs
W_TOP = 0.43                             # panel top edge (w)
W_BOT_C = -0.045                         # bottom of the centre facet (w); knee panel below
WING = math.radians(24.0)                # side facets rotated toward the pilot about the facet hinge
WING_W = 0.30                            # side facet width (u')
KNEE_TILT = math.radians(20.0)           # knee panel tilts back further
KNEE_HALF = 0.135                        # knee panel half width
KNEE_L = 0.27                            # knee panel length (down its slope)

# displays: (facet, u, w, active width, active height).  u' on side facets is measured from the hinge outward.
DISPLAYS = {
    'screen_pmfd': ('C', 0.0, 0.145, 0.2032, 0.2032),
    'screen_smfd_L': ('L', 0.110, 0.16, 0.15875, 0.15875),
    'screen_smfd_R': ('R', 0.110, 0.16, 0.15875, 0.15875),
    'screen_smfd_C': ('K', 0.0, 0.158, 0.15875, 0.15875),
    'screen_ufd_L': ('L', 0.090, 0.352, 0.1016, 0.0762),     # 4x3 in, above the side SMFD, with its own keys below
    'screen_ufd_R': ('R', 0.090, 0.352, 0.1016, 0.0762),
}
SFD = ('R', 0.220, 0.335, 0.0762, 0.0762)         # standby flight display
ICP = ('C', 0.0, 0.352, 0.190, 0.128, 0.092)       # facet, u, w, width, height, depth: out to the hood's lip
ICP_WIN = (0.1035, 0.1800, 0.0085, 0.0915)         # its data windows (u0, u1, v0, v1 in the ICP's metres)
# The right UFD's canvas carries three displays, all in the mesh screen_ufd_R (src/avionics/f22.js, f22.ufd.icaws): the alert
# page on top, the standby display and the ICP's data windows in the strip below. (u0, u1, v0, v1), v up.
PAGE_V = 400 / 1150
SFD_UV = (0.0, 0.4, 0.0, PAGE_V)
ICP_UV = (0.42, 0.7886, 0.0, PAGE_V)
BEZEL = {'pmfd': 0.034, 'smfd': 0.028, 'ufd': 0.012, 'sfd': 0.010}
UFD_KEYS = 0.0125                                  # centre line of the UFD's three keys below its bezel
OSB_N = 5                                          # option select buttons per bezel side (MFDs)
PMFD_STANDOFF = 0.036                              # projection of the centre display chassis from the panel

# ---------------------------------------------------------------- glareshield + HUD
GLARE_S = (3.43, 3.86)               # front station, station of the panel's top edge below the hood
# The hood wraps the panel like a cowl (cockpit_ground.jpg): right half of its three curves (x, s, z), from the centre round
# the corner and down the side. ROOT runs along the panel's edge, LIP is the padded blue edge, NOSE the seam to the front deck.
HOOD_LIP = [(0.0, 3.958, 0.650), (0.130, 3.962, 0.649), (0.250, 3.974, 0.645), (0.352, 3.996, 0.628), (0.418, 4.022, 0.588),
            (0.456, 4.052, 0.515), (0.467, 4.072, 0.425), (0.458, 4.070, 0.318)]
HOOD_NOSE = [(0.0, 3.43, 0.632), (0.130, 3.43, 0.630), (0.250, 3.44, 0.618), (0.350, 3.46, 0.592), (0.412, 3.49, 0.548),
             (0.446, 3.54, 0.480), (0.456, 3.60, 0.400), (0.450, 3.64, 0.318)]
MASTER = (0.124, 3.950, 0.617)       # master warning / caution housings under the lip (|x|, s, z)
HUD_B = (3.805, 0.648)               # combiner bottom centre (s, z)
HUD_T = (3.745, 0.955)               # combiner top centre
HUD_W = 0.33
HUD_BOX = (3.50, 3.83, 0.30)         # housing s0, s1, width (sits on the glareshield)

# ---------------------------------------------------------------- consoles, floor, seat
CON_X = (0.300, 0.535)
CON_S = (4.045, 5.18)
CON_Z = 0.300                        # high consoles: the forearms lie on them, the hands stay in the view ahead
FLOOR_Z = -0.42
STICK = (0.392, 4.140, CON_Z)
THROTTLE = (-0.392, 4.165, CON_Z)
THR_SLOT_S = (4.070, 4.330)
ARMREST = (0.352, 0.462, 4.315, 4.560)   # right console: x0, x1, s0, s1
# modules on the consoles: (u0 = metres aft of CON_S[0], width, title, items); art and geometry share the list
CONSOLES = {
    'L': [(0.340, 0.128, 'COMM', [('k', 'COM 1', None), ('k', 'COM 2', None), ('t', 'ICS', 'ON'), ('k', 'VOL', None)]),
          (0.472, 0.128, 'ENGINE', [('t', 'ENG 1', 'START'), ('t', 'ENG 2', 'START'), ('k', 'APU', None), ('g', 'JFS', 'ARM')]),
          (0.604, 0.128, 'FUEL', [('t', 'BOOST', 'ON'), ('k', 'TANK', None), ('t', 'AR DOOR', 'OPEN'), ('b', 'DUMP', None)]),
          (0.736, 0.128, 'EXT LIGHTS', [('k', 'FORM', None), ('t', 'STROBE', 'ON'), ('t', 'NAV', 'STDY'), ('k', 'NVG', None)]),
          (0.868, 0.128, 'OXYGEN', [('t', 'OBOGS', 'ON'), ('b', 'BIT', None), ('k', 'FLOW', None), ('g', 'EMER', 'ON')]),
          (1.000, 0.128, 'BIT', [('b', 'NAV', None), ('b', 'CNI', None), ('b', 'EW', None), ('b', 'FCS', None)])],
    'R': [(0.525, 0.120, 'ECS', [('k', 'TEMP', None), ('t', 'DEFOG', 'ON'), ('k', 'CABIN', None), ('t', 'ANTI ICE', 'ON')]),
          (0.649, 0.120, 'SENSORS', [('t', 'RADAR', 'OPR'), ('t', 'EW', 'OPR'), ('t', 'CNI', 'OPR'), ('k', 'IFF', None)]),
          (0.773, 0.120, 'INT LIGHTS', [('k', 'PANEL', None), ('k', 'FLOOD', None), ('k', 'INST', None), ('b', 'TEST', None)]),
          (0.897, 0.120, 'ELECT', [('g', 'BATT', 'ON'), ('t', 'GEN 1', 'ON'), ('t', 'GEN 2', 'ON'), ('b', 'RESET', None)]),
          (1.021, 0.108, 'CNI', [('k', 'MODE', None), ('t', 'ZERO', 'OFF')])],
}
PEDAL = (3.60, -0.075)               # middle of the pads (s, z) at x = +-0.175, leaning back by PEDAL_TILT
PEDAL_TILT = math.radians(35.0)
SEAT_BASE = (4.66, 0.115)            # seat back / cushion junction (s, z)
SEAT_RECLINE = math.radians(15.0)
SEAT_HALF = 0.25
BULKHEAD_S = 5.22

# ---------------------------------------------------------------- art atlas (textures.py -> cockpit_art.png)
ART = 4096
KEYLIGHT = 32                        # px of the backlight map: black, its top right quarter lit (white keys at night)
# name: (x0, y0, x1, y1) pixel rect (top-left origin) and metres covered (width, height)
ART_REGIONS = {
    'lcon': ((0, 0, 1952, 376), (CON_S[1] - CON_S[0], CON_X[1] - CON_X[0])),
    'rcon': ((2048, 0, 4000, 376), (CON_S[1] - CON_S[0], CON_X[1] - CON_X[0])),
    'breakers': ((0, 400, 1100, 800), (0.330, 0.120)),       # wall plates (W x H in metres)
    'service': ((1110, 400, 1810, 800), (0.210, 0.120)),
    'connect': ((1820, 400, 2620, 800), (0.240, 0.120)),
    'rail_L': ((2640, 400, 3640, 560), (0.118, 0.0189)),      # placards on the sills
    'rail_R': ((2640, 580, 3140, 770), (0.084, 0.032)),
    'eject': ((3150, 580, 3650, 700), (0.125, 0.030)),
    'chart': ((3660, 400, 4060, 800), (0.120, 0.120)),
    'master': ((3500, 1150, 3900, 1330), (0.052, 0.0234)),
    'pan_C': ((0, 820, 598, 1800), (2 * HALF_C, W_TOP - W_BOT_C)),
    'pan_L': ((880, 820, 1494, 1800), (WING_W, W_TOP - W_BOT_C)),
    'pan_R': ((1510, 820, 2124, 1800), (WING_W, W_TOP - W_BOT_C)),
    'pan_K': ((2140, 820, 2693, 1373), (2 * KNEE_HALF, KNEE_L)),
    'icp': ((2710, 820, 3488, 1344), (ICP[3], ICP[4])),
    'seat': ((0, 1820, 512, 2332), (0.5, 0.5)),
    'headbox': ((520, 1820, 1032, 2332), (0.42, 0.42)),
    'stripe': ((1040, 1820, 1552, 1948), (0.3, 0.075)),
    'canopy_sw': ((1560, 1820, 1816, 2076), (0.10, 0.10)),
    'deck': ((2350, 1820, 2862, 2332), (0.5, 0.5)),
    'floor': ((2870, 1820, 3382, 2332), (0.5, 0.5)),
    'bulk': ((3390, 1820, 3902, 2332), (0.5, 0.5)),
}
PATCH_Y = 3968
# name: (colour sRGB, wear, roughness, metal). Wear: how readily the paint rubs off the edges (0 rubber, cloth ... 1 handled metal)
FINISH = {
    'black': ((19, 20, 22), .35, .72, 0), 'panel': ((27, 30, 34), .45, .62, 0), 'wall': ((70, 77, 83), .55, .66, 0),
    'metal': ((112, 116, 119), .5, .42, .75), 'white': ((214, 214, 206), .1, .55, 0), 'rubber': ((19, 19, 20), 0, .92, 0),
    'seat': ((80, 88, 96), .8, .6, .05), 'yellow': ((206, 158, 22), .8, .5, 0), 'red': ((150, 26, 22), .4, .45, 0),
    'olive': ((62, 68, 50), 0, .95, 0), 'grip': ((28, 29, 31), .25, .7, 0), 'chrome': ((168, 171, 175), .3, .3, .9),
    'glass': ((38, 54, 53), 0, .2, 0), 'khaki': ((112, 106, 84), 0, .95, 0), 'amber': ((176, 116, 20), .2, .45, 0),
    'gray': ((84, 88, 92), .6, .55, .1), 'helmet': ((104, 108, 106), 0, .5, 0), 'visor': ((20, 22, 26), 0, .2, 0),
    'green': ((40, 120, 60), .1, .5, 0), 'bay': ((150, 152, 148), .5, .6, 0), 'bezel': ((22, 23, 25), .45, .55, 0),
    'welt': ((34, 34, 34), 0, .9, 0), 'throttle': ((26, 27, 29), .4, .62, 0),
    'edge': ((44, 58, 86), .9, .7, 0),        # cockpit_ground.jpg: the padded blue edge of the hood, paler where it is rubbed
    'tub': ((112, 124, 134), .7, .6, .05),      # and the blue-grey paint of the tub below the consoles
    'hood': ((24, 25, 27), .25, .68, 0), 'rail': ((44, 48, 52), .8, .50, .2), 'line': ((118, 121, 122), .2, .5, .2),
    'key': ((150, 151, 145), .1, .5, 0), 'liner': ((46, 50, 54), .35, .75, 0), 'canvas': ((74, 78, 60), 0, .97, 0),
    'steel': ((132, 135, 137), .4, .38, .8),
    # round the headrest; metal, whatever they are: the cabin's lamp hangs 20 cm from them, and the sheen of a paint or a cloth is grey there
    'upright': ((25, 26, 28), .10, .80, 1), 'headrest': ((27, 29, 27), 0, .95, 1),
}
FINISH_ART = (.45, .62, 0)                      # printed panels and placards
FINISH_REGION = {'headbox': (.10, .80, 1), 'rail_L': (.12, .6, 0), 'rail_R': (.12, .6, 0), 'icp': (.12, .6, 0), 'service': (.25, .62, 0), 'breakers': (.3, .62, 0),
                 'connect': (.35, .62, 0), 'seat': (0, .95, 0), 'chart': (0, .9, 0), 'floor': (.7, .7, .1), 'eject': (.6, .5, 0), 'master': (0, .35, 0), 'stripe': (.7, .5, 0)}
PATCHES = {k: v[0] for k, v in FINISH.items()}


def patch_rect(name):
    i = list(PATCHES).index(name)
    i, row = i % 32, i // 32
    return (i * 128 + 8, PATCH_Y - row * 128 + 8, i * 128 + 120, PATCH_Y - row * 128 + 120)


def region_uv(name):
    """Normalized UV rect (u0, v0, u1, v1) with v up."""
    if name.startswith('patch_'):
        r = patch_rect(name[6:])
    else:
        r = ART_REGIONS[name][0]
    return (r[0] / ART, 1 - r[3] / ART, r[2] / ART, 1 - r[1] / ART)


# ---------------------------------------------------------------- geometry helpers (pure math)
def facet_point(facet, u, w, d=0.0):
    """Point (x, s, z) on a panel facet at facet coords (u, w) plus d along the facet normal (toward the pilot)."""
    ds, dz = EW
    ns, nz = math.cos(TILT), math.sin(TILT)     # facet normal in the (s, z) plane: aft / up toward the pilot
    if facet == 'C':
        x = u
        s = PO[0] + w * ds + d * ns
        z = PO[1] + w * dz + d * nz
        return (x, s, z)
    if facet == 'K':
        # knee panel hangs below the centre facet bottom edge, tilted back by KNEE_TILT more
        s0 = PO[0] + W_BOT_C * ds
        z0 = PO[1] + W_BOT_C * dz
        t = TILT + KNEE_TILT
        # w measured downward from the hinge; KNEE panel's own "up" points to the hinge
        kw = (-math.sin(t), math.cos(t))
        kn = (math.cos(t), math.sin(t))
        ww = w - KNEE_L                 # w in [0, KNEE_L]: 0 = bottom edge
        return (u, s0 + ww * kw[0] + d * kn[0], z0 + ww * kw[1] + d * kn[1])
    sign = -1 if facet == 'L' else 1
    # side facet: hinge line at u = +-HALF_C of the centre facet; rotated about the facet "up" axis by WING
    hx = sign * HALF_C
    hs = PO[0] + w * ds
    hz = PO[1] + w * dz
    # in-plane outward direction rotated toward the pilot: x component cos(WING), normal component sin(WING)
    ox = sign * math.cos(WING)
    on = math.sin(WING)
    # facet normal: rotate the centre normal about the up axis
    nx = -sign * math.sin(WING)
    nn = math.cos(WING)
    x = hx + u * ox + d * nx
    s = hs + (u * on + d * nn) * ns
    z = hz + (u * on + d * nn) * nz
    return (x, s, z)


def facet_axes(facet):
    """(ex, ew, en) unit vectors (x, s, z) of a facet: along u, along w, normal toward the pilot."""
    import numpy as np
    p0 = np.array(facet_point(facet, 0.0, 0.1))
    pu = np.array(facet_point(facet, 0.01, 0.1))
    pw = np.array(facet_point(facet, 0.0, 0.11))
    pn = np.array(facet_point(facet, 0.0, 0.1, 0.01))
    return (pu - p0) / 0.01, (pw - p0) / 0.01, (pn - p0) / 0.01


def facet_range(facet):
    """(u0, u1, w0, w1) extent of each facet."""
    if facet == 'C':
        return (-HALF_C, HALF_C, W_BOT_C, W_TOP)
    if facet == 'K':
        return (-KNEE_HALF, KNEE_HALF, 0.0, KNEE_L)
    return (0.0, WING_W, W_BOT_C, W_TOP)
