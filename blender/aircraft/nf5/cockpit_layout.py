"""Metric locations used by both the painter and mesh builder (s aft, y right, z up).
Visual reference: Gulosten, "Northrop F-5A(G) Freedom Fighter flight deck", CC BY-SA 4.0,
https://commons.wikimedia.org/wiki/File:Northrop_F-5A(G)_Freedom_Fighter_flight_deck.jpg
The museum aircraft supplies panel proportions, not a station drawing of the Turkish modification.
"""

import math

PANEL_Y = (-0.365, 0.365)
PANEL_Z = (2.18, 1.67)
CON_Y = (-0.46, 0.46)
CON_S = (4.92, 6.24)
CONSOLE_Z = 1.76
# Perimeter follows the coaming and steps in below the knees.
OUTLINE = [
    (-0.165, 1.685),
    (0.154, 1.685),
    (0.154, 1.751),
    (0.332, 1.751),
    (0.356, 1.79),
    (0.356, 2.014),
    (0.327, 2.073),
    (0.247, 2.12),
    (0.12, 2.152),
    (-0.12, 2.152),
    (-0.247, 2.12),
    (-0.327, 2.073),
    (-0.356, 2.014),
    (-0.356, 1.79),
    (-0.332, 1.751),
    (-0.165, 1.751),
]


def panel_s(z):
    return 4.966 - (z - 2.0) * math.tan(math.radians(9))


# y, z, clear dial radius, dial artwork, unit legend. Right engine instruments are paired.
DIALS = [
    (-0.092, 2.001, 0.044, 'adi', ''),
    (-0.092, 1.898, 0.042, 'hsi', ''),
    (-0.191, 2.000, 0.037, 'asi', 'KNOTS'),
    (-0.192, 1.906, 0.033, 'aoa', 'UNITS'),
    (0.026, 2.001, 0.040, 'alt', 'ALT'),
    (0.026, 1.899, 0.039, 'vvi', '1000 FT/MIN'),
    (-0.237, 2.075, 0.023, 'mach', 'MACH'),
    (-0.152, 2.09, 0.025, 'g', 'ACCEL'),
    (0.111, 2.083, 0.026, 'clock', ''),
    (0.112, 1.987, 0.026, 'fuel', 'FUEL QTY'),
    (0.110, 1.917, 0.025, 'hyd', 'HYD'),
    (0.110, 1.855, 0.023, 'oxy', 'OXY'),
]
for z, radius, kind, legend in (
    (2.071, 0.026, 'rpm', '% RPM'),
    (2.006, 0.026, 'egt', 'EGT'),
    (1.941, 0.025, 'ff', 'FUEL FLOW'),
    (1.876, 0.023, 'oil', 'OIL PSI'),
):
    for y in (0.179, 0.246):
        DIALS.append((y, z, radius, kind, legend))

# Pointer angle clockwise from vertical and fraction of the dial radius.
HANDS = {
    'adi': (),
    'hsi': ((30, 0.76),),
    'asi': ((108, 0.85),),
    'aoa': ((-55, 0.81),),
    'alt': ((158, 0.82), (28, 0.52)),
    'vvi': ((-90, 0.80),),
    'mach': ((-64, 0.82),),
    'g': ((-4, 0.79),),
    'clock': ((-56, 0.52), (72, 0.85)),
    'fuel': ((58, 0.82),),
    'hyd': ((33, 0.82),),
    'oxy': ((61, 0.80),),
    'rpm': ((68, 0.83),),
    'egt': ((6, 0.82),),
    'ff': ((-62, 0.80),),
    'oil': ((35, 0.81),),
}

ROUND_CASES = {'rpm', 'egt', 'ff', 'oil', 'hyd', 'oxy', 'clock', 'mach'}
# Museum photograph, lower panel from left to right. Handles shown at rest.
PULLS = (
    (-0.284, 2.029, 0.055, 0.015, 'CHUTE'),
    (-0.345, 1.823, 0.015, 0.059, 'EMER GEAR'),
    (-0.234, 1.860, 0.016, 0.037, 'HOOK'),
)


def module_outer(station):
    return min(0.430, 0.356 + 0.067 * max(0.0, station - 5.0))


# Each row has a control on the inner and outer edge, and space for its legend.
# Lens banks, knurled selectors and covered toggles have distinct relief.
def module(side, s0, s1, title, rows, readout=''):
    outer = module_outer((s0 + s1) / 2)
    items = []
    for fraction, pair in rows:
        for y, control in zip((0.278, outer - 0.028), pair):
            kind, legend = control.split('|')
            items.append((s0 + (s1 - s0) * fraction, y, kind, legend))
    return side, s0, s1, title, items, readout


MODULES = [
    module(
        -1,
        4.990,
        5.180,
        'ENGINE START',
        [(0.38, ('guard|L START', 'guard|R START')), (0.76, ('knob|IGNITION', 'lamp|READY'))],
    ),
    module(-1, 5.185, 5.465, 'THROTTLE', [(0.81, ('knob|FRICTION', 'guard|LOCK'))]),
    module(
        -1,
        5.470,
        5.645,
        'FUEL SYSTEM',
        [(0.39, ('guard|L PUMP', 'guard|R PUMP')), (0.74, ('knob|TRANSFER', 'toggle|CROSSFEED'))],
    ),
    module(
        -1,
        5.650,
        5.835,
        'TRIM CONTROL',
        [(0.40, ('knob|RUDDER', 'toggle|ROLL')), (0.75, ('guard|RESET', 'knob|PITCH'))],
    ),
    module(
        -1, 5.840, 6.010, 'AUXILIARY', [(0.39, ('knob|FLOW', 'guard|PUMP')), (0.75, ('toggle|BUS', 'lamp|PRESS'))]
    ),
    module(
        -1,
        6.015,
        6.195,
        'AIR CONDITIONING',
        [(0.39, ('knob|TEMP', 'guard|BLEED')), (0.75, ('toggle|VENT', 'knob|CABIN'))],
    ),
    module(
        1,
        4.990,
        5.172,
        'ELECTRICAL',
        [(0.37, ('guard|L GEN', 'guard|R GEN')), (0.74, ('knob|METER', 'toggle|BATTERY'))],
    ),
    module(
        1,
        5.177,
        5.418,
        'UHF RADIO',
        [(0.51, ('knob|VOL', 'knob|CHAN')), (0.79, ('guard|POWER', 'toggle|SQUELCH'))],
        '243.00',
    ),
    module(
        1,
        5.423,
        5.605,
        'TRANSPONDER  /  IFF',
        [(0.52, ('knob|MODE', 'knob|CODE')), (0.79, ('guard|IDENT', 'lamp|REPLY'))],
        '1200',
    ),
    module(
        1, 5.610, 5.805, 'LIGHTING', [(0.38, ('knob|INST', 'knob|FLOOD')), (0.74, ('guard|NAV', 'toggle|TAXI'))]
    ),
    module(1, 5.810, 5.988, 'OXYGEN', [(0.40, ('knob|SUPPLY', 'guard|FLOW')), (0.77, ('toggle|TEST', 'lamp|OXY'))]),
    module(
        1,
        5.993,
        6.195,
        'AUDIO CONTROL',
        [(0.40, ('knob|COMM', 'knob|INTERCOM')), (0.75, ('guard|POWER', 'toggle|MONITOR'))],
    ),
]

# Pixel rectangles of original artwork in the 2048 x 1024 equipment sheet.
TILES = {
    'floor_l': (4, 4, 357, 750),
    'floor_r': (365, 4, 718, 750),
    'pedestal': (728, 4, 1160, 750),
    'pedal_l': (1174, 4, 1597, 229),
    'pedal_r': (1606, 4, 2029, 229),
    'mirror_l': (1174, 246, 1446, 375),
    'mirror_c': (1462, 246, 1734, 375),
    'mirror_r': (1750, 246, 2022, 375),
    'sill_l': (1174, 397, 2031, 555),
    'sill_r': (1174, 575, 2031, 733),
    'card_l': (5, 764, 684, 1015),
    'card_r': (695, 764, 1374, 1015),
    'CHUTE': (1390, 781, 1610, 843),
    'EMER GEAR': (1630, 768, 1688, 1005),
    'HOOK': (1710, 768, 1788, 953),
    'chart': (1800, 768, 2040, 876),
}

# Cluster of small breaker caps and annunciator lenses along the bottom deck.
PANEL_CAPS = (
    (-0.300, 1.776, 'cap'),
    (-0.246, 1.776, 'lamp'),
    (-0.182, 1.785, 'cap'),
    (-0.134, 1.785, 'cap'),
    (-0.090, 1.785, 'cap'),
    (-0.038, 1.785, 'lamp'),
    (0.012, 1.785, 'cap'),
    (0.068, 1.785, 'cap'),
    (0.166, 1.776, 'cap'),
    (0.204, 1.776, 'lamp'),
    (0.246, 1.776, 'cap'),
    (0.286, 1.776, 'cap'),
)
