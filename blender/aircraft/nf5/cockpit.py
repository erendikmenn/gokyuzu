"""NF-5A aerobatic cockpit. Built in metres in its own frame (cockpit_layout.py), which stands CK_DS aft and CK_DZ
above the airframe datum (geom.py); build() moves the finished parts into the airframe.
The controls are nodes of their own (MOVING) in the one atlas; the crew is added after the bake (cockpit_crew.py).
Panel, labels, switches and gauge lenses share cockpit_layout coordinates. Cycles bakes
the opaque assembly onto one atlas. Only the instrument covers and combiner use alpha.
Visual reference: Gulosten, "Northrop F-5A(G) Freedom Fighter flight deck", CC BY-SA 4.0,
https://commons.wikimedia.org/wiki/File:Northrop_F-5A(G)_Freedom_Fighter_flight_deck.jpg
"""

import hashlib
import os
from pathlib import Path
import math
import time
import numpy as np
import bpy
import bmesh

import geom as G
import bpyutil as U
import util
from geom import tube
from cockpit_layout import (
    PANEL_Y,
    PANEL_Z,
    CON_S,
    CON_Y,
    DIALS,
    HANDS,
    OUTLINE,
    MODULES,
    CONSOLE_Z,
    PULLS,
    PANEL_CAPS,
    ROUND_CASES,
    TILES,
    module_outer,
    panel_s,
)

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
ART = os.path.join(REPO, 'assets', 'aircraft', 'nf5', '_build')
TEX = os.path.join(REPO, 'assets', 'aircraft', 'nf5', 'tex')

CONSOLE_S = (4.97, 6.21)
FLOOR_Z = 1.40
CON_IN = 0.247
# the opening of the airframe in the cockpit's frame
DS, DZ = G.CK_DS, G.CK_DZ
CG_S, CG_Z = G.CG_S - DS, G.CG_Z - DZ
WS_BOW = G.WS_BOW - DS
SIGHT = 0.09                                # the gunsight stands this much further aft than it is drawn: its glass clears the windscreen
CK_S0, CK_S1 = G.CK_S0 - DS, 6.24          # the tub runs on below the deck behind the canopy opening
_WALL = ((4.05, 0.30), (4.40, 0.369), (4.70, 0.393), (5.00, 0.408), (5.30, 0.417), (5.60, 0.433), (5.90, 0.457), (6.24, 0.470))


def sill(s):
    """Edge of the canopy opening (y, z) on the right."""
    y, z = G.rim(min(s + DS, G.CK_S1))
    return y, z - DZ


def rim(s):
    """Upper edge of the inner side wall (y, z): the sill in front of the glass is 3 to 5 cm wide."""
    y, z = sill(s)
    return min(y - 0.004, float(np.interp(s, *zip(*_WALL)))), z


def canopy_section(s, **k):
    return G.canopy_section(s + DS, **k) - [DS, 0, DZ]


# Moving parts: hinge (s, y, z); all turn about the lateral axis, the stick also sideways. The hinge of the pedals lies
# below the floor, that of the throttles inside the quadrant.
MOVING = {
    'cockpit_stick': (5.377, 0.0, 1.405),
    'cockpit_throttle': (5.372, -0.2995, 1.600),
    'cockpit_pedal_L': (4.945, -0.157, 1.300),
    'cockpit_pedal_R': (4.945, 0.157, 1.300),
    'cockpit_gear': (4.990, -0.296, 1.8785),
}

# slot: (name, linear colour, roughness, metallic)
MATS = [
    ('ck_tub', (0.115, 0.143, 0.151), 0.75, 0.0),  # mid grey structure; panels / dials black
    ('ck_dark', (0.016, 0.017, 0.018), 0.7, 0.0),
    ('ck_panel', (0.02, 0.02, 0.02), 0.6, 0.0),
    ('ck_console', (0.02, 0.02, 0.02), 0.6, 0.0),
    ('ck_seat', (0.055, 0.065, 0.048), 0.7, 0.0),
    ('ck_cushion', (0.13, 0.132, 0.065), 0.9, 0.0),
    ('ck_yellow', (0.70, 0.45, 0.02), 0.5, 0.0),
    ('ck_metal', (0.30, 0.31, 0.32), 0.4, 0.6),
    ('ck_rubber', (0.008, 0.008, 0.008), 0.9, 0.0),
    ('ck_white', (0.70, 0.70, 0.68), 0.5, 0.0),
    ('ck_fittings', (0.10, 0.10, 0.10), 0.65, 0.0),
    ('ck_bezel', (0.028, 0.034, 0.033), 0.64, 0.16),
    ('ck_glare_pad', (0.012, 0.014, 0.015), 0.96, 0.0),
    ('ck_webbing', (0.29, 0.27, 0.17), 0.9, 0.0),
    ('ck_red', (0.35, 0.045, 0.025), 0.55, 0.0),
    ('ck_optic', (0.019, 0.062, 0.071), 0.16, 0.12),
    ('ck_bow', (0.035, 0.037, 0.037), 0.84, 0.0),
]
(
    TUB,
    DARK,
    PANEL,
    CONSOLE,
    SEAT,
    CUSHION,
    YELLOW,
    METAL,
    RUBBER,
    WHITE,
    FITTINGS,
    BEZEL,
    PAD,
    WEBBING,
    RED,
    OPTIC,
    BOW,
) = range(len(MATS))


def rot_sz(md, pivot, ang):
    """Rotate an MD about the y axis through pivot (s, z): positive = top toward -s (forward)."""

    def fn(V):
        V = V.copy()
        ds, dz = V[:, 0] - pivot[0], V[:, 2] - pivot[1]
        c, s_ = math.cos(ang), math.sin(ang)
        V[:, 0] = pivot[0] + ds * c - dz * s_
        V[:, 2] = pivot[1] + ds * s_ + dz * c
        return V

    return md.transformed(fn)


def tub():
    md = G.MD()
    S = np.concatenate(
        [
            np.linspace(CK_S0 + 0.02, CONSOLE_S[0] - 0.01, 5),
            [CONSOLE_S[0] - 0.002, CONSOLE_S[0] + 0.002],
            np.linspace(CONSOLE_S[0] + 0.05, CONSOLE_S[1] - 0.05, 6),
            [CONSOLE_S[1] - 0.002, CONSOLE_S[1] + 0.002],
            np.linspace(CONSOLE_S[1] + 0.05, CK_S1 - 0.02, 3),
        ]
    )
    walls, tops, inner = [], [], []
    for s in S:
        ry, rz = rim(s)
        ry -= 0.014
        con = CONSOLE_S[0] <= s <= CONSOLE_S[1]
        yc = CON_IN if con else ry - 0.035
        # right side profile from the sill down (mirrored for the left)
        walls.append([(s, ry, rz - 0.004), (s, ry - 0.02, CONSOLE_Z + 0.06), (s, ry - 0.035, CONSOLE_Z)])
        tops.append([(s, ry - 0.035, CONSOLE_Z), (s, yc, CONSOLE_Z)])
        inner.append([(s, yc, CONSOLE_Z), (s, yc, FLOOR_Z + 0.06), (s, yc * 0.75, FLOOR_Z)])
    for sd in (1, -1):
        for rows, mat in ((walls, TUB), (tops, TUB), (inner, TUB)):
            R = np.array(rows)
            R[..., 1] *= sd
            md.add(G.grid(R, flip=sd < 0).set_mat(mat))
    # the sill from the wall to the rail of the canopy
    deck = []
    for s in np.linspace(CK_S0 + 0.02, 6.10, 14):
        (yi, z), (yo, _) = rim(s), sill(s)
        deck.append([(s, yi - 0.016, z - 0.006), (s, yi - 0.010, z + 0.001), (s, max(yo - 0.004, yi), z + 0.002)])
    for sd in (1, -1):
        md.add(G.grid(np.array(deck) * [1, sd, 1], flip=sd < 0).set_mat(BEZEL))
    # floor
    fl = np.array(
        [
            [
                (s, -0.75 * (CON_IN if CONSOLE_S[0] <= s <= CONSOLE_S[1] else rim(s)[0] - 0.049), FLOOR_Z),
                (s, 0.75 * (CON_IN if CONSOLE_S[0] <= s <= CONSOLE_S[1] else rim(s)[0] - 0.049), FLOOR_Z),
            ]
            for s in S
        ]
    )
    md.add(G.grid(fl, flip=True).set_mat(DARK))
    # console end caps (front / aft vertical faces) are the grid's degenerate-free steps above; aft bulkhead + footwell
    # front wall
    for s, flip in ((CK_S1 - 0.02, False), (CK_S0 + 0.02, True)):
        ry, rz = rim(s)
        ry -= 0.014
        top = rz - 0.075 if flip else rz - 0.02
        poly = [
            (-ry, top),
            (-ry, FLOOR_Z + 0.06),
            (-ry * 0.75, FLOOR_Z),
            (ry * 0.75, FLOOR_Z),
            (ry, FLOOR_Z + 0.06),
            (ry, top),
        ]
        md.add(G.box_poly_extrude(poly, s - 0.01, s + 0.01, axis='s').set_mat(TUB if not flip else DARK))
    return md


def rounded_box(center, size, radius, bevel=0.003, corners=3):
    """Cast or padded rectangular solid with radiused corners and rolled edges."""
    length, width, height = size
    r = min(radius, length * 0.485, width * 0.485)
    b = min(bevel, height * 0.38, r * 0.7)
    rings = []
    for dz, inset in ((0, b), (b, 0), (height - b, 0), (height, b)):
        points = []
        for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            for a in np.linspace(i * math.pi / 2, (i + 1) * math.pi / 2, corners):
                points.append(
                    (
                        center[0] + sx * (length / 2 - r) + (r - inset) * math.cos(a),
                        center[1] + sy * (width / 2 - r) + (r - inset) * math.sin(a),
                        center[2] - height / 2 + dz,
                    )
                )
        rings.append(points)
    return G.grid(rings, wrap=True, cap0=True, cap1=True)


def panel_part(md):
    """Map local coordinates (proud depth, y, z) to the same tilted plane as the art."""
    md.verts[:, 0] += panel_s(md.verts[:, 2])
    return md


def plate(y, z, w, h, back, front, mat):
    md = G.box((0, y, z), (front - back, w, h))
    md.verts[:, 0] += (back + front) / 2
    md.set_mat(BEZEL)
    md.mat[1] = mat
    return panel_part(md)


def instruments():
    md, glass = G.MD(), G.MD()
    for y, z, r, kind, _ in DIALS:
        n = 28 if r >= 0.032 else 20
        a = np.arange(n) * (2 * math.pi / n)
        cy, sz = np.cos(a), np.sin(a)
        # A rounded square flange transitions into a chamfered black retaining
        # ring and a cylindrical recess. Only the square lip samples the screw art.
        flange = 1.16 * r if kind in ROUND_CASES else 1.13 * r / (abs(cy) ** 8 + abs(sz) ** 8) ** (1 / 8)
        rings = []
        for radius, depth in (
            (flange, 0),
            (flange, 0.0035),
            (1.046 * r, 0.0035),
            (0.995 * r, 0.0092),
            (0.965 * r, 0.0010),
        ):
            rings.append(np.column_stack((np.full(n, depth), y + radius * cy, z + radius * sz)))
        rim = G.grid(rings, wrap=True)
        rim.mat = [m for m in (BEZEL, PANEL, DARK, RUBBER) for _ in range(n)]
        md.add(panel_part(rim))
        # Independent, very slightly domed instrument glass. One skin avoids
        # double-blending and a glint remains visible at grazing angles.
        lens = []
        for fraction, depth in ((0.970, 0.0064), (0.48, 0.0077)):
            lens.append(np.column_stack((np.full(n, depth), y + fraction * r * cy, z + fraction * r * sz)))
        glass.add(panel_part(G.grid(lens, wrap=True, cap1=True)))
        if kind == 'adi':
            for direction in (-1, 1):
                points = [
                    (0.004, y + direction * k * r, z + v * r) for k, v in ((0.60, 0), (0.20, 0), (0.095, -0.077))
                ]
                md.add(panel_part(tube(points, 0.00155, n=8)), YELLOW)
        for i, (ang, length) in enumerate(HANDS[kind]):
            angle = math.radians(ang)
            tip = np.array([math.sin(angle), math.cos(angle)])
            across = np.array([tip[1], -tip[0]])
            profile = [
                (y, z) + r * (tip * t + across * w)
                for t, w in (
                    (-0.19, -0.04),
                    (0.55 * length, -0.045),
                    (length, 0),
                    (0.55 * length, 0.045),
                    (-0.19, 0.04),
                )
            ]
            md.add(
                panel_part(G.box_poly_extrude(profile, 0.002 + i * 0.0014, 0.0032 + i * 0.0014, axis='s')),
                YELLOW if kind == 'hsi' else WHITE,
            )
        if HANDS[kind]:
            md.add(
                panel_part(G.revolve([(0.001, 0.11 * r), (0.0046, 0.11 * r), (0.0053, 0.08 * r)], (0, y, z), n=12)),
                BEZEL,
            )
    return md, glass


def rotary(r=0.012):
    a = np.arange(12) * 2 * math.pi / 12
    rr = r * np.where(np.arange(12) % 2 == 1, 0.87, 1)
    rings = []
    for z, rs in ((0, 0.78), (0.002, 1), (0.012, 1), (0.015, 0.85)):
        rings.append(np.column_stack((rr * rs * np.cos(a), rr * rs * np.sin(a), np.full(len(a), z))))
    md = G.grid(rings, wrap=True, cap1=True).set_mat(BEZEL)
    md.add(G.box((-0.003, 0, 0.0156), (r * 0.88, 0.0017, 0.0014)), WHITE)
    return md


def toggle():
    """Toggle with a hex nut, rubber seal and tapered metal bat, origin at plate top."""
    md = G.revolve([(0, 0.0067), (0.002, 0.0074), (0.0035, 0.0067)], (0, 0, 0), axis=(0, 0, 1), n=6).set_mat(METAL)
    md.add(G.revolve([(0.003, 0.005), (0.006, 0.0037)], (0, 0, 0), axis=(0, 0, 1), n=12), RUBBER)
    md.add(
        G.revolve(
            [(0, 0.0021), (0.010, 0.0025), (0.016, 0.0040), (0.019, 0.0036), (0.021, 0.0016)],
            (0, 0, 0.004),
            axis=(-0.38, 0, 0.925),
            n=10,
        ),
        METAL,
    )
    return md


def panel():
    md = panel_part(G.box_poly_extrude(OUTLINE, -0.041, 0, axis='s')).set_mat(DARK)
    md.mat[1] = PANEL
    md.add(plate(-0.012, 2.095, 0.079, 0.033, 0.0005, 0.010, PANEL))
    for y, z, w, h, _ in PULLS:
        gs = panel_s(z)
        md.add(plate(y, z, w + 0.005, h + 0.004, 0.001, 0.005, BEZEL))
        md.add(G.cylinder((gs + 0.005, y, z), (gs + 0.025, y, z), 0.005, n=8), METAL)
        md.add(plate(y, z, w, h, 0.025, 0.033, YELLOW))
    # Lower, stepped avionics panels below the primary flight group.
    for y, z, w, h in (
        (-0.244, 1.783, 0.168, 0.060),
        (-0.034, 1.804, 0.235, 0.076),
        (0.247, 1.795, 0.184, 0.082),
        (0, 1.720, 0.269, 0.064),
    ):
        md.add(plate(y, z, w, h, 0.0005, 0.004, PANEL))
    for y, z in [(-0.114 + i * 0.052, 1.801) for i in range(4)] + [(0.184 + i * 0.041, 1.797) for i in range(4)]:
        switch = toggle().transformed(lambda p: np.column_stack((p[:, 2] + 0.004, y + p[:, 1], z - p[:, 0])))
        md.add(panel_part(switch))
    for y, z in [(-0.11 + i * 0.055, 1.725) for i in range(5)] + [(-0.275, 1.786), (-0.208, 1.786)]:
        knob = rotary(0.010).transformed(lambda p: np.column_stack((p[:, 2] + 0.004, y + p[:, 1], z - p[:, 0])))
        md.add(panel_part(knob))
    md.add(plate(-0.296, 1.877, 0.050, 0.060, 0.002, 0.008, BEZEL))
    for y, z, kind in PANEL_CAPS:
        cap = G.revolve([(0, 0.0063), (0.0018, 0.0063), (0.003, 0.0047)], (0.004, y, z), n=10).set_mat(METAL)
        cap.add(
            G.revolve([(0, 0.0045), (0.003, 0.0045), (0.004, 0.0032)], (0.007, y, z), n=10),
            RED if kind == 'lamp' else BEZEL,
        )
        md.add(panel_part(cap))
    # Centre pedestal and the staggered rows of rotary controls.
    md.add(rounded_box((4.996, 0, 1.574), (0.111, 0.141, 0.230), 0.014), BEZEL)
    for z in (1.501, 1.574, 1.647):
        for y in (-0.033, 0.033):
            md.add(
                rotary(0.013).transformed(lambda p: np.column_stack((5.055 + p[:, 2], y + p[:, 1], z - p[:, 0])))
            )
    return md


def glareshield():
    md = G.MD()
    rows = []
    for f in np.linspace(0, 1, 9):
        row = []
        for q in np.linspace(-1, 1, 33):
            s = 4.32 + 0.64 * f + 0.043 * f * (1 - q * q)
            hw = sill(s)[0] - 0.019
            z = 2.057 + 0.114 * f + 0.020 * math.sin(math.pi * f) - (0.050 + 0.118 * f) * abs(q) ** 2.9
            row.append((s, q * hw, z))
        rows.append(row)
    md.add(G.grid(rows, flip=True), PAD)
    lip = np.array(rows[-1])
    lower = lip.copy()
    lower[:, 2] -= 0.019
    md.add(G.grid([lip, lower], flip=True), BEZEL)
    lip[:, 0] += 0.010
    md.add(tube(lip, 0.011, n=10), PAD)
    md.add(tube(lip + [-0.001, 0, -0.012], 0.004, n=6), RUBBER)
    # Narrow demist ducts are recessed in the forward upholstery.
    for sd in (-1, 1):
        for i in range(4):
            curve = [
                (4.51 + i * 0.029, sd * y, 2.10 + (i * 0.005) - 0.020 * (y / 0.32) ** 2)
                for y in np.linspace(0.147, 0.266, 6)
            ]
            md.add(tube(curve, 0.0023, n=7), DARK)
    return md


def combiner():
    md = G.MD()
    md.add(rounded_box((4.802, 0, 2.158), (0.202, 0.150, 0.071), 0.023, 0.012), BEZEL)
    md.add(rounded_box((4.822, 0, 2.198), (0.145, 0.139, 0.034), 0.017, 0.006), DARK)
    md.add(
        G.revolve(
            [(0, 0.046), (0.004, 0.049), (0.008, 0.046), (0.009, 0.040)], (4.812, 0, 2.214), axis=(0, 0, 1), n=40
        ),
        METAL,
    )
    md.add(G.revolve([(0, 0.040), (0.001, 0.035), (0.002, 0.021)], (4.812, 0, 2.223), axis=(0, 0, 1), n=40), OPTIC)
    # Cast end cover, inset fasteners and fluted illumination wheel on the projector housing.
    md.add(rounded_box((4.900, 0, 2.166), (0.012, 0.123, 0.046), 0.004, 0.002), DARK)
    for y in (-0.051, 0.051):
        for z in (2.151, 2.180):
            md.add(G.cylinder((4.906, y, z), (4.908, y, z), 0.0027, n=8), METAL)
    wheel = rotary(0.010).transformed(
        lambda p: np.column_stack((4.905 + p[:, 2], 0.023 + p[:, 1], 2.164 - p[:, 0]))
    )
    md.add(wheel)
    for sd in (-1, 1):
        bracket = [(4.771, 2.193), (4.867, 2.188), (4.873, 2.232), (4.835, 2.268), (4.813, 2.260)]
        md.add(G.box_poly_extrude(bracket, sd * 0.077 - 0.006, sd * 0.077 + 0.006, axis='y'), BEZEL)
        md.add(G.cylinder((4.833, sd * 0.080, 2.235), (4.833, sd * 0.086, 2.235), 0.009, n=18), METAL)
        md.add(
            tube(
                [(4.856, sd * 0.077, 2.221), (4.836, sd * 0.085, 2.262), (4.811, sd * 0.085, 2.307)], 0.0038, n=10
            ),
            PAD,
        )
    outline = [
        (-0.073, 0),
        (0.073, 0),
        (0.084, 0.012),
        (0.084, 0.097),
        (0.070, 0.112),
        (-0.070, 0.112),
        (-0.084, 0.097),
        (-0.084, 0.012),
    ]
    pts = [(4.864 - 0.52 * h, y, 2.225 + h) for y, h in outline]
    # Laminated upper edge and two retaining shoes catch the skylight.
    for sd in (-1, 1):
        md.add(G.cylinder((4.815, sd * 0.084, 2.306), (4.812, sd * 0.084, 2.321), 0.0045, n=8), METAL)
    md.add(tube([pts[4], pts[5]], 0.0015, n=6), OPTIC)
    return md, G.MD(pts, [tuple(range(len(pts)))])


def consoles():
    md = G.MD()
    for side, s0, s1, _, items, _ in MODULES:
        top = CONSOLE_Z + 0.008
        outer = module_outer((s0 + s1) / 2)
        panel = rounded_box(
            ((s0 + s1) / 2, side * (outer + 0.250) / 2, top - 0.004), (s1 - s0, outer - 0.250, 0.008), 0.004, 0.0014
        )
        panel.mat = [CONSOLE if min(panel.verts[list(f), 2]) > top - 0.0001 else BEZEL for f in panel.faces]
        md.add(panel)
        for s, y, kind, _ in items:
            if kind == 'knob':
                control = rotary(0.010)
            elif kind == 'guard':
                # Closed safety cover with visible hinge, recessed aperture and nose.
                control = G.box((0, 0, 0.002), (0.024, 0.014, 0.004)).set_mat(BEZEL)
                cap = G.box_poly_extrude(
                    [(-0.013, 0.004), (-0.010, 0.012), (0.006, 0.014), (0.013, 0.008), (0.010, 0.004)],
                    -0.006,
                    0.006,
                    axis='y',
                )
                control.add(cap, RED)
                control.add(G.cylinder((-0.009, -0.008, 0.007), (-0.009, 0.008, 0.007), 0.0026, n=6), METAL)
                control.add(G.box((0.002, 0, 0.0136), (0.008, 0.0015, 0.001)), WHITE)
            elif kind == 'lamp':
                control = G.revolve(
                    [(0, 0.006), (0.002, 0.006), (0.004, 0.004)], (0, 0, 0), axis=(0, 0, 1), n=8
                ).set_mat(BEZEL)
                control.add(G.cylinder((0, 0, 0.0038), (0, 0, 0.005), 0.0037, n=8), YELLOW)
            else:
                control = toggle()
            md.add(control.transformed(lambda p: p + [s, side * y, top]))
    # Throttle quadrant: two slotted guides; the levers are cockpit_throttle
    for y in (-0.284, -0.315):
        profile = [(5.235, CONSOLE_Z), (5.475, CONSOLE_Z), (5.462, 1.778), (5.41, 1.797), (5.355, 1.803), (5.30, 1.797), (5.248, 1.778)]
        md.add(G.box_poly_extrude(profile, y - 0.012, y + 0.012, axis='y'), BEZEL)
        slot = [(s, y, z + 0.0008) for s, z in ((5.300, 1.7965), (5.355, 1.8025), (5.410, 1.7965))]
        md.add(tube(slot, 0.0042, n=6), RUBBER)
    return md


def seat():
    md = G.MD()
    md.add(rounded_box((5.788, 0, 1.542), (0.427, 0.431, 0.098), 0.039, 0.014), SEAT)
    md.add(rounded_box((5.770, 0, 1.622), (0.381, 0.389, 0.089), 0.043, 0.020), CUSHION)
    # The back slopes aft from the hip. The head box and guides use the same rake.
    pivot = (5.977, 1.63)

    def back(center, size, r, b, material):
        md.add(rot_sz(rounded_box(center, size, r, b), pivot, math.radians(-10)), material)

    back((5.977, 0, 1.941), (0.069, 0.418, 0.659), 0.030, 0.012, SEAT)
    back((5.929, 0, 1.964), (0.055, 0.352, 0.545), 0.022, 0.011, CUSHION)
    back((5.954, 0, 2.354), (0.108, 0.296, 0.220), 0.033, 0.021, SEAT)
    back((5.896, 0, 2.349), (0.052, 0.256, 0.165), 0.021, 0.011, PAD)
    for sd in (-1, 1):
        back((6.015, sd * 0.207, 2.011), (0.041, 0.028, 0.883), 0.010, 0.004, METAL)
        back((5.895, sd * 0.088, 1.980), (0.014, 0.050, 0.523), 0.005, 0.003, WEBBING)
        back((5.881, sd * 0.088, 1.944), (0.012, 0.063, 0.045), 0.004, 0.002, METAL)
        back((5.873, sd * 0.088, 1.945), (0.006, 0.043, 0.025), 0.002, 0.001, WEBBING)
        md.add(rounded_box((5.782, sd * 0.205, 1.647), (0.422, 0.035, 0.145), 0.015, 0.009), SEAT)
        # Striped handles follow a continuous arc, including the return into the seat pan.
        arc = np.linspace(0, math.pi, 13)
        pts = [(5.624 - 0.050 * math.cos(a), sd * 0.209, 1.716 + 0.083 * math.sin(a)) for a in arc]
        for i in range(0, 12, 2):
            md.add(tube(pts[i : i + 3], 0.008, n=10), YELLOW if i % 4 == 0 else RUBBER)
    for side in (-1, 1):
        strap = G.box_poly_extrude(
            [(5.68, side * 0.186), (5.72, side * 0.185), (5.80, side * 0.051), (5.77, side * 0.037)],
            1.666,
            1.671,
            axis='z',
        )
        md.add(strap, WEBBING)
        md.add(G.box((5.786, side * 0.050, 1.675), (0.042, 0.029, 0.008)), METAL)
        md.add(
            tube(
                [(5.856, side * 0.126, 2.18), (5.927, side * 0.12, 2.245), (6.003, side * 0.123, 2.25)], 0.009, n=6
            ),
            WEBBING,
        )
    md.add(rounded_box((5.782, 0, 1.673), (0.051, 0.065, 0.012), 0.009), BEZEL)
    md.add(G.cylinder((5.782, 0, 1.678), (5.782, 0, 1.686), 0.012, n=12), METAL)
    return md


def stick_boot():
    md = G.MD()
    boot = [
        (0, 0.063),
        (0.016, 0.069),
        (0.030, 0.049),
        (0.038, 0.052),
        (0.044, 0.043),
        (0.052, 0.047),
        (0.060, 0.032),
        (0.068, 0.037),
        (0.079, 0.018),
    ]
    md.add(G.revolve(boot, (5.377, 0, FLOOR_Z), axis=(0, 0, 1), n=28), RUBBER)
    return md


def heel_boards():
    md = G.MD()
    for sd in (-1, 1):
        md.add(rounded_box((5.243, sd * 0.130, 1.405), (0.602, 0.168, 0.012), 0.013, 0.002), DARK)
    return md


def stick():
    md = G.MD()
    md.add(tube([(5.377, 0, 1.424), (5.356, 0, 1.609), (5.329, 0, 1.701), (5.345, 0, 1.755)], 0.012, n=16), METAL)
    md.add(
        G.revolve(
            [
                (0, 0.015),
                (0.014, 0.023),
                (0.035, 0.022),
                (0.047, 0.018),
                (0.056, 0.021),
                (0.069, 0.017),
                (0.080, 0.020),
                (0.093, 0.018),
                (0.108, 0.026),
                (0.127, 0.021),
            ],
            (5.345, 0, 1.737),
            axis=(0.18, 0, 0.98),
            n=22,
        ),
        PAD,
    )
    md.add(rounded_box((5.366, 0.003, 1.866), (0.051, 0.057, 0.047), 0.016, 0.009), BEZEL)
    md.add(G.cylinder((5.392, -0.008, 1.873), (5.397, -0.008, 1.873), 0.007, n=16), RED)
    md.add(
        G.revolve([(0, 0.010), (0.005, 0.013), (0.009, 0.010)], (5.364, 0.015, 1.889), axis=(0, 0, 1), n=16), PAD
    )
    # Forward finger paddle, thumb rest, trim hat and protective shoulders on the black grip.
    paddle = [(5.328, 1.853), (5.316, 1.846), (5.316, 1.823), (5.324, 1.817), (5.331, 1.838)]
    md.add(G.box_poly_extrude(paddle, -0.009, 0.009, axis='y'), RUBBER)
    md.add(rounded_box((5.364, -0.023, 1.853), (0.041, 0.026, 0.012), 0.008), PAD)
    md.add(G.cylinder((5.377, -0.016, 1.888), (5.378, -0.016, 1.894), 0.005, n=10), WHITE)
    return md


def pedal(sd):
    """Pedal with its hanger; the hinge is below the floor. The lettering of its face is an insert."""
    y = sd * 0.157
    md = G.MD()
    for dy in (-0.045, 0.045):
        md.add(tube([(4.945, y + dy, 1.392), (4.957, y + dy, 1.452), (4.978, y + dy, 1.506)], 0.009, n=10), METAL)
    md.add(rot_sz(rounded_box((4.991, y, 1.536), (0.029, 0.150, 0.108), 0.009, 0.003), (4.991, 1.536), -0.19), TUB)
    return md


def throttles():
    """Both levers with their grips; one hand moves them together."""
    md = G.MD()
    for i, y in enumerate((-0.2835, -0.3155)):
        md.add(tube([(5.372, y, 1.720), (5.366, y, 1.806), (5.345, y, 1.846)], 0.0062, n=10), METAL)
        md.add(rounded_box((5.330, y, 1.868), (0.090, 0.030, 0.054), 0.013, 0.008), WHITE if i == 0 else PAD)
    md.add(G.cylinder((5.300, -0.2690, 1.874), (5.300, -0.2655, 1.874), 0.007, n=12), BEZEL)          # microphone key
    md.add(rounded_box((5.336, -0.2675, 1.880), (0.018, 0.006, 0.010), 0.003, 0.001), BEZEL)            # speedbrake switch
    return md


def gear_handle():
    """Wheel-shaped ivory grip on a short lever."""
    md = G.MD()
    gs = panel_s(1.872)
    md.add(G.cylinder((gs + 0.006, -0.296, 1.8785), (gs + 0.067, -0.296, 1.859), 0.006, n=12), METAL)
    md.add(
        G.revolve(
            [(0, 0.012), (0.003, 0.019), (0.008, 0.021), (0.017, 0.021), (0.020, 0.014)],
            (gs + 0.067, -0.306, 1.859),
            axis=(0, 1, 0),
            n=24,
        ),
        WHITE,
    )
    return md


def frame():
    md = G.MD()
    bow = canopy_section(WS_BOW + 0.030, n=24, inset=0.015)
    md.add(tube(bow, 0.014, n=8), DARK)
    md.add(tube(bow + [0.006, 0, -0.006], 0.007, n=6), RUBBER)
    # Riveted inner flange faces aft of the exterior windscreen arch.
    inner = bow.copy()
    inner[:, 1] *= 0.952
    inner[:, 2] = bow[0, 2] + (bow[:, 2] - bow[0, 2]) * 0.954
    outer = bow.copy()                                     # it covers the whole arch: 4 cm wide seen from the seat
    outer[:, 1] *= 1.030
    outer[:, 2] = bow[0, 2] + (bow[:, 2] - bow[0, 2]) * 1.028
    outer[:, 0] += 0.018
    inner[:, 0] += 0.023
    md.add(G.grid([outer, inner]), BOW)
    md.add(tube(inner, 0.0042, n=5), DARK)
    for sd in (-1, 1):
        for dz, r, material in ((-0.008, 0.013, BEZEL), (-0.029, 0.009, TUB), (-0.052, 0.0055, METAL)):
            rail = [(s, sd * (rim(s)[0] - 0.026), rim(s)[1] + dz) for s in np.linspace(4.88, 6.38, 10)]
            md.add(tube(rail, r, n=6), material)
        for s in np.linspace(5.08, 6.22, 8):
            ry, rz = rim(s)
            md.add(
                G.cylinder((s, sd * (ry - 0.027), rz - 0.031), (s, sd * (ry - 0.039), rz - 0.031), 0.004, n=6),
                BEZEL,
            )
        # Sidewall stiffeners follow the taper. Cable loom and clips sit below the rails.
        for s in (5.09, 5.39, 5.70, 6.02):
            y = rim(s)[0] - 0.042
            rib = [
                (s, sd * (y - 0.009), CONSOLE_Z + 0.013),
                (s + 0.024, sd * y, 1.888),
                (s + 0.056, sd * (y + 0.008), rim(s)[1] - 0.030),
            ]
            md.add(tube(rib, 0.009, n=6), TUB)
        for k in range(3):
            loom = []
            for s in np.linspace(5.02, 6.18, 9):
                ry, rz = rim(s)
                loom.append((s, sd * (ry - 0.051), rz - 0.129 - 0.009 * k + 0.014 * math.cos((s - 5.02) * 7)))
            md.add(tube(loom, 0.004, n=5), PAD if k == 1 else RUBBER)
        for s in (5.20, 5.54, 5.88, 6.12):
            ry, rz = rim(s)
            md.add(
                rounded_box(
                    (s, sd * (ry - 0.056), rz - 0.136 + 0.014 * math.cos((s - 5.02) * 7)),
                    (0.012, 0.009, 0.037),
                    0.003,
                ),
                METAL,
            )
        # Spring latch, pivot, keeper and grab handle on each sill.
        ry, rz = rim(5.52)
        y = sd * (ry - 0.067)
        md.add(rounded_box((5.51, y, rz - 0.061), (0.113, 0.031, 0.016), 0.006), BEZEL)
        md.add(G.cylinder((5.49, y, rz - 0.065), (5.49, y, rz - 0.044), 0.014, n=12), METAL)
        md.add(
            tube(
                [(5.49, y, rz - 0.042), (5.53, y - sd * 0.012, rz - 0.026), (5.57, y - sd * 0.016, rz - 0.022)],
                0.005,
                n=8,
            ),
            PAD,
        )
        for s0 in (5.27, 5.41):
            md.add(
                G.cylinder(
                    (s0, sd * (rim(s0)[0] - 0.034), rim(5.34)[1] - 0.066), (s0, sd * (rim(s0)[0] - 0.067), rim(5.34)[1] - 0.066), 0.007, n=8
                ),
                METAL,
            )
        md.add(
            tube(
                [
                    (5.27, sd * (rim(5.27)[0] - 0.064), rim(5.34)[1] - 0.066),
                    (5.29, sd * (rim(5.29)[0] - 0.084), rim(5.34)[1] - 0.067),
                    (5.39, sd * (rim(5.39)[0] - 0.084), rim(5.34)[1] - 0.067),
                    (5.41, sd * (rim(5.41)[0] - 0.064), rim(5.34)[1] - 0.066),
                ],
                0.0075,
                n=8,
            ),
            PAD,
        )
        conduit = [
            (s, sd * (rim(s)[0] - 0.063), 1.824 + 0.016 * math.sin((s - 5.04) * 7))
            for s in np.linspace(5.02, 6.14, 10)
        ]
        md.add(tube(conduit, 0.0045, n=6), BEZEL)
        for c in conduit[2::3]:
            s, y, z = c
            md.add(G.box((s, y, z), (0.011, 0.015, 0.017)), DARK)
        for s in (5.18, 5.46, 5.75):
            rib = [
                (s, sd * 0.242, 1.475),
                (s + 0.04, sd * 0.240, 1.500),
                (s + 0.16, sd * 0.240, 1.678),
                (s + 0.17, sd * 0.242, 1.701),
            ]
            md.add(tube(rib, 0.005, n=6), BEZEL)
    # Three rear-view mirrors articulated on the inner arch. Their curved faces
    # use the independently painted rear-quarter inserts in the opaque atlas.
    for y in (-0.19, 0, 0.19):
        z = np.interp(y, bow[:, 1], bow[:, 2])
        md.add(G.cylinder((WS_BOW + 0.037, y, z), (WS_BOW + 0.058, y, z - 0.024), 0.004, n=7), DARK)
        a = 0.48 * y / 0.19 if y else 0

        def mirror_pose(p):
            dx = p[:, 0].copy()
            dy = p[:, 1].copy()
            p[:, 0] = WS_BOW + 0.059 + dx * math.cos(a) + dy * math.sin(a)
            p[:, 1] = y - dx * math.sin(a) + dy * math.cos(a)
            p[:, 2] += z - 0.044
            return p

        def mirror_layer(width, height, depth, offset, material):
            part = rounded_box((0, 0, 0), (height, width, depth), 0.0095, 0.0013, 6)
            md.add(
                part.transformed(lambda p: mirror_pose(np.column_stack((p[:, 2] + offset, p[:, 1], -p[:, 0])))),
                material,
            )

        mirror_layer(0.079, 0.035, 0.008, 0, BEZEL)
    return md


def materials():
    out = []
    for name, col, rough, metal in MATS:
        m = U.principled(name, col, rough, metal)
        if name in ('ck_panel', 'ck_console', 'ck_fittings', 'ck_bow'):
            nt = m.node_tree
            b = nt.nodes['Principled BSDF']
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load(os.path.join(ART, name + '.png'), check_existing=True)
            uv = nt.nodes.new('ShaderNodeUVMap')
            uv.uv_map = 'UVMap'
            nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
            nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        elif name in ('ck_glare_pad', 'ck_tub', 'ck_cushion', 'ck_webbing'):
            nt = m.node_tree
            noise = nt.nodes.new('ShaderNodeTexNoise')
            coord = nt.nodes.new('ShaderNodeTexCoord')
            nt.links.new(coord.outputs['Object'], noise.inputs['Vector'])
            noise.inputs['Scale'].default_value = 620 if name == 'ck_glare_pad' else 320
            noise.inputs['Detail'].default_value = 2
            ramp = nt.nodes.new('ShaderNodeValToRGB')
            for stop, fac in zip(ramp.color_ramp.elements, (0.64, 1.40)):
                stop.color = (*[x * fac for x in col], 1)
            nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
            nt.links.new(ramp.outputs['Color'], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
        out.append(m)
    return out


MOVES = {'pedal_l': 'cockpit_pedal_L', 'pedal_r': 'cockpit_pedal_R'}


def equipment_inserts():
    """Flat artwork on its physical mounting plane. Each face has its own baked UV rectangle."""
    md = G.MD()
    md.node = []
    inserts = []

    def insert(name, center, right, up, clip=0):
        c, r, v = (np.asarray(a, float) for a in (center, right, up))
        # Counterclockwise outline as seen from the artwork side.
        corners = (
            [(0, 0), (1, 0), (1, 1), (0, 1)]
            if not clip
            else [
                (clip, 0),
                (1 - clip, 0),
                (1, clip * 1.7),
                (1, 1 - clip * 1.7),
                (1 - clip, 1),
                (clip, 1),
                (0, 1 - clip * 1.7),
                (0, clip * 1.7),
            ]
        )
        pts = [c + (x - 0.5) * r + (y - 0.5) * v for x, y in corners]
        md.add(G.MD(pts, [tuple(range(len(pts)))]), FITTINGS)
        inserts.append((name, c, r / np.dot(r, r), v / np.dot(v, v)))
        md.node += [MOVES.get(name, 0)]

    bow = canopy_section(WS_BOW + 0.030, n=24, inset=0.015)
    for y, name in ((-0.19, 'mirror_l'), (0, 'mirror_c'), (0.19, 'mirror_r')):
        z = np.interp(y, bow[:, 1], bow[:, 2]) - 0.044
        a = 0.48 * y / 0.19
        insert(
            name,
            (WS_BOW + 0.059 + 0.0044 * math.cos(a), y - 0.0044 * math.sin(a), z),
            (0.072 * math.sin(a), 0.072 * math.cos(a), 0),
            (0, 0, 0.029),
            0.07,
        )
    for y, z, width, height, name in PULLS:
        rise = panel_s(z + height) - panel_s(z)
        insert(name, (panel_s(z) + 0.0335, y, z), (0, width * 0.99, 0), (rise, 0, height * 0.99))
    insert('pedestal', (5.053, 0, 1.574), (0, 0.134, 0), (0, 0, 0.218), 0.025)
    for sd, suffix in ((-1, 'l'), (1, 'r')):
        insert('floor_' + suffix, (5.243, sd * 0.130, 1.4112), (0, 0.163, 0), (-0.592, 0, 0), 0.02)
        # Same rake as the cast pedal body. Lettering remains upright from the pilot seat.
        a = -0.19
        insert(
            'pedal_' + suffix,
            (4.991 + 0.015 * math.cos(a), sd * 0.157, 1.536 + 0.015 * math.sin(a)),
            (0, 0.144, 0),
            (-0.101 * math.sin(a), 0, 0.101 * math.cos(a)),
            0.04,
        )
        for prefix, s, width, height, z in [
            ('sill_', 5.88, 0.205, 0.035, rim(5.88)[1] - 0.043),
            ('card_', 5.26, 0.174, 0.048, 1.865),
        ]:
            y = sd * (rim(s)[0] - 0.055)
            # Follow the widening rail rather than sinking the aft end into the wall.
            slope = (rim(s + width / 2)[0] - rim(s - width / 2)[0]) / width
            insert(prefix + suffix, (s, y, z), (sd * width, width * slope, 0), (0, 0, height), 0.02)
    return md, inserts


def art_uv(obj, inserts):
    """Source UVs for the panel, consoles and independently projected fittings."""
    me = obj.data
    uvl = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    bow_z = rim(WS_BOW + 0.030)[1]
    for poly in me.polygons:
        if poly.material_index == FITTINGS:
            center = poly.center
            design = np.array([CG_S - center.y, center.x, center.z + CG_Z])
            tile, origin, right, up = min(inserts, key=lambda part: np.linalg.norm(part[1] - design))
            left, top, x1, y1 = TILES[tile]
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            # Blender (X=y, Y=CG_S-s, Z=z-CG_Z) -> design
            s, y, z = CG_S - v.y, v.x, v.z + CG_Z
            if poly.material_index == PANEL:
                u = (y - PANEL_Y[0]) / (PANEL_Y[1] - PANEL_Y[0])
                w = 1 - (PANEL_Z[0] - z) / (PANEL_Z[0] - PANEL_Z[1])
            elif poly.material_index == CONSOLE:
                u = (y - CON_Y[0]) / (CON_Y[1] - CON_Y[0])
                w = 1 - (s - CON_S[0]) / (CON_S[1] - CON_S[0])
            elif poly.material_index == BOW:
                # Repeat the flush fastener artwork along the curved flange. UV1
                # still packs the individual faces separately for the lighting bake.
                angle = math.atan2(y, max(0, z - bow_z))
                u = 10 * (0.5 + angle / math.pi)
                w = (s - (WS_BOW + 0.048)) / 0.005
            elif poly.material_index == FITTINGS:
                delta = np.array((s, y, z)) - origin
                u = (left + (np.dot(delta, right) + 0.5) * (x1 - left)) / 2048
                w = 1 - (top + (0.5 - np.dot(delta, up)) * (y1 - top)) / 1024
            else:
                u = w = 0.0
            uvl.data[li].uv = (u, w)


def build():
    root = U.empty('interior', (0, 0, 0), size=0.3)
    md, covers = instruments()
    for part in (tub(), panel(), glareshield(), consoles(), seat(), stick_boot(), heel_boards(), frame()):
        md.add(part)
    body, combiner_glass = combiner()
    for part in (body, combiner_glass):
        part.verts += [SIGHT, 0, 0]
    md.add(body)
    panels, inserts = equipment_inserts()
    parts = {name: G.MD() for name in ('ck_main', *MOVING)}
    parts['ck_main'].add(md)
    for name, part in (('cockpit_stick', stick()), ('cockpit_throttle', throttles()), ('cockpit_gear', gear_handle()),
                       ('cockpit_pedal_L', pedal(-1)), ('cockpit_pedal_R', pedal(1))):
        parts[name].add(part)
    for face, name in zip(panels.faces, panels.node):
        parts[name or 'ck_main'].add(G.MD(panels.verts[list(face)], [tuple(range(len(face)))]), FITTINGS)
    mats, obs = materials(), []
    for k, (name, part) in enumerate(parts.items()):
        part.verts += [DS, 0, DZ]
        ob = U.mesh_object(part, name, mats, auto_angle=36)
        flag = ob.data.attributes.new('node', 'INT', 'FACE')
        flag.data.foreach_set('value', [k] * len(ob.data.polygons))
        obs.append(ob)
    ob = U.join(obs, 'ck_main')
    art_uv(ob, inserts)
    U.parent_keep(ob, root)
    glasses = []
    for name, mesh, col, alpha in (
        ('gauge_glass', covers, (0.16, 0.23, 0.24), 0.065),
        ('hud_glass', combiner_glass, (0.17, 0.35, 0.33), 0.23),
    ):
        material = U.principled(name, col, 0.10, 0, alpha=alpha)
        mesh.verts += [DS, 0, DZ]
        go = U.mesh_object(mesh, name, [material], merge=0)
        U.parent_keep(go, root)
        glasses.append(go)
    return root, ob, glasses


def split(obj, root):
    """After the bake: every moving part becomes an object of its own with its origin on the hinge."""
    out = {}
    for k, name in enumerate(('ck_main', *MOVING)):
        me = obj.data.copy()
        bm = bmesh.new()
        bm.from_mesh(me)
        layer = bm.faces.layers.int['node']
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] != k], context='FACES')
        bm.to_mesh(me)
        bm.free()
        me.attributes.remove(me.attributes['node'])
        me.name = name
        part = bpy.data.objects.new(name, me)
        U.link(part)
        if k:
            s, y, z = MOVING[name]
            U.set_origin_basis(part, G.bl(s + DS, y, z + DZ), (1, 0, 0))
        U.parent_keep(part, root)
        out[name] = part
    bpy.data.objects.remove(obj, do_unlink=True)
    out['ck_main'].name = out['ck_main'].data.name = 'ck_main'
    for name in MOVING:
        out[name].name = name
    return out


def atlas_uv(obj):
    """Reserve independent, aligned chart areas for the readable art. Pack structure
    separately so fine hardware cannot displace the panel or dilute its texel density."""
    me = obj.data
    atlas = me.uv_layers.new(name='UV1')
    me.uv_layers.active = atlas
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode='EDIT')
    bm = bmesh.from_edit_mesh(me)
    bpy.ops.mesh.select_all(action='DESELECT')
    for face in bm.faces:
        if face.material_index not in (PANEL, CONSOLE, FITTINGS):
            face.select_set(True)
    bmesh.update_edit_mesh(me)
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.0018)
    bpy.ops.object.mode_set(mode='OBJECT')
    atlas = me.uv_layers['UV1']
    for poly in me.polygons:
        center = poly.center
        zc = center.z + CG_Z
        proud = CG_S - center.y - panel_s(zc)
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            s, y, z = CG_S - v.y, v.x, v.z + CG_Z
            if poly.material_index == PANEL:
                # Base sheet and raised flanges would overlap in a single projection.
                uv = (
                    0.006 + (0.50 if proud > 0.0003 else 0) + (y - PANEL_Y[0]) * 0.665,
                    0.653 + (z - PANEL_Z[1]) * 0.665,
                )
            elif poly.material_index == CONSOLE:
                uv = (0.750 + (0.124 if y > 0 else 0) + (abs(y) - 0.246) * 0.66, 0.015 + (s - CON_S[0]) * 0.475)
            elif poly.material_index == FITTINGS:
                u, w = me.uv_layers["UVMap"].data[li].uv
                uv = (0.006 + 0.734 * u, 0.004 + 0.209 * w)
            else:
                u, w = atlas.data[li].uv
                uv = (0.004 + u * 0.737, 0.218 + w * 0.422)
            atlas.data[li].uv = uv
    me.uv_layers.active = me.uv_layers['UVMap']


def atlas_signature(obj):
    """A cached bake is valid only for the exported UVs, geometry, paint and bake recipe.
    This also catches a changed smart-project layout between Blender releases."""
    h = hashlib.sha256()
    me = obj.data
    for collection, field, width in ((me.uv_layers['UV1'].data, 'uv', 2), (me.vertices, 'co', 3)):
        values = np.empty(len(collection) * width, np.float32)
        collection.foreach_get(field, values)
        h.update(values.tobytes())
    for path in (
        Path(__file__),
        Path(ART) / 'ck_panel.png',
        Path(ART) / 'ck_console.png',
        Path(ART) / 'ck_fittings.png',
        Path(ART) / 'ck_bow.png',
    ):
        h.update(path.read_bytes())
    return h.hexdigest()


def _blur(a, r):
    k = 2 * r + 1
    c = np.cumsum(np.pad(a, ((r + 1, r), (0, 0)), mode='edge'), axis=0)
    a = (c[k:] - c[:-k]) / k
    c = np.cumsum(np.pad(a, ((0, 0), (r + 1, r)), mode='edge'), axis=1)
    return (c[:, k:] - c[:, :-k]) / k


def setup_cycles(samples, width, height):
    prefs = bpy.context.preferences.addons['cycles'].preferences
    has_metal = any(device.type == 'METAL' for device in prefs.get_devices_for_type('METAL'))
    scene = util.setup_cycles(samples=samples, width=width, height=height, gpu=has_metal)
    if not has_metal:
        scene.cycles.device = 'CPU'
    return scene


def bake(obj, size=4096, samples=48):
    """Bake albedo, local AO and indirect/direct skylight into the desktop atlas and its reduced copy."""
    sc = setup_cycles(samples, 64, 64)
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 3
    old_world = sc.world
    w = bpy.data.worlds.new('ck_bake_sky')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    sc.world = w
    hidden = []
    for o in sc.objects:
        if (
            o.type == 'MESH'
            and not o.hide_render
            and (
                o.name.startswith(('pilot', 'gauge_glass', 'hud_glass', 'interior_lite', 'lod'))
                or o.name in ('canopy_glass', 'windscreen')
            )
        ):
            o.hide_render = True
            hidden.append(o)
    saved_metal = {}
    for m in obj.data.materials:
        b = m.node_tree.nodes.get('Principled BSDF')
        saved_metal[m.name] = b.inputs['Metallic'].default_value
        b.inputs['Metallic'].default_value = 0.0

    def target(name, is_float):
        if name in bpy.data.images:
            bpy.data.images.remove(bpy.data.images[name])
        im = bpy.data.images.new(name, size, size, alpha=True, float_buffer=is_float)
        im.colorspace_settings.name = 'Non-Color' if is_float else 'sRGB'
        im.generated_color = (0, 0, 0, 0)
        for m in obj.data.materials:
            nt = m.node_tree
            n = nt.nodes.get('ck_bake_target') or nt.nodes.new('ShaderNodeTexImage')
            n.name = 'ck_bake_target'
            n.image = im
            for x in nt.nodes:
                x.select = False
            n.select = True
            nt.nodes.active = n
        return im

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    sc.render.bake.margin = 6
    sc.render.bake.use_selected_to_active = False
    t0 = time.time()
    alb = target('ck_albedo', False)
    sc.cycles.samples = 16
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, uv_layer='UV1', margin=6, use_clear=True)
    ao_image = target('ck_ao', False)
    sc.cycles.samples = 24
    bpy.ops.object.bake(type='AO', uv_layer='UV1', margin=6, use_clear=True)
    ao_pixels = np.empty(size * size * 4, np.float32)
    ao_image.pixels.foreach_get(ao_pixels)
    ao = ao_pixels.reshape(size, size, 4)[:, :, 0].copy()
    del ao_pixels
    lig = target('ck_light', True)
    sc.cycles.samples = samples
    bpy.ops.object.bake(
        type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, uv_layer='UV1', margin=6, use_clear=True
    )
    print(f'[nf5] cockpit baked {time.time() - t0:.1f}s', flush=True)
    A = np.empty(size * size * 4, np.float32)
    alb.pixels.foreach_get(A)
    A = A.reshape(size, size, 4)
    Lp = np.empty(size * size * 4, np.float32)
    lig.pixels.foreach_get(Lp)
    Lp = Lp.reshape(size, size, 4)
    mask = (Lp[..., 3] > 0.5).astype(np.float32)
    lum = Lp[..., :3].mean(-1) * mask
    lb = _blur(lum, 2) / np.maximum(_blur(mask, 2), 1e-4)
    ref = float(np.percentile(lb[mask > 0.5], 96))
    f = np.clip(0.30 + 0.82 * np.power(np.clip(lb / ref, 0, 4), 0.7), 0.30, 1.10)
    lin = np.where(A[..., :3] <= 0.04045, A[..., :3] / 12.92, ((A[..., :3] + 0.055) / 1.055) ** 2.4)
    out = lin * (f * (0.78 + 0.22 * ao))[..., None]
    srgb = np.clip(
        np.where(out <= 0.0031308, out * 12.92, 1.055 * np.power(np.clip(out, 0, None), 1 / 2.4) - 0.055), 0, 1
    )
    os.makedirs(TEX, exist_ok=True)
    fin = bpy.data.images.new('nf5_cockpit', size, size, alpha=False)
    fin.pixels.foreach_set(
        np.concatenate([srgb, np.ones((size, size, 1), np.float32)], -1).astype(np.float32).ravel()
    )
    path = os.path.join(TEX, 'nf5_cockpit.jpg')
    fin.filepath_raw = path
    fin.file_format = 'JPEG'
    sc.render.image_settings.quality = 92
    fin.save()
    lite = fin.copy()
    lite.scale(1024, 1024)
    lpath = os.path.join(TEX, 'nf5_cockpit_lite.jpg')
    lite.filepath_raw = lpath
    lite.file_format = 'JPEG'
    lite.save()
    for o in hidden:
        o.hide_render = False
    for m in obj.data.materials:
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Metallic'].default_value = saved_metal[m.name]
        n = m.node_tree.nodes.get('ck_bake_target')
        if n is not None:
            m.node_tree.nodes.remove(n)
    sc.world = old_world
    print('[nf5] cockpit atlas ->', path, os.path.getsize(path) // 1024, 'KB', flush=True)
    return path


def finalize(obj, atlas_path):
    """One baked material on the atlas UV (renamed 'UVMap', the only UV map)."""
    im = bpy.data.images.load(atlas_path, check_existing=True)
    m = bpy.data.materials.new('ck_baked')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.6
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = im
    m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    me = obj.data
    me.materials.clear()
    me.materials.append(m)
    me.polygons.foreach_set('material_index', [0] * len(me.polygons))
    me.uv_layers.remove(me.uv_layers['UVMap'])
    me.uv_layers['UV1'].name = 'UVMap'
    me.uv_layers.active = me.uv_layers['UVMap']
    return m
