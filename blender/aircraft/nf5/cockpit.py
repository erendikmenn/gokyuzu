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
import numpy as np
import bpy
import bmesh

import geom as G
import bpyutil as U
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

from cockpit_base import (
    BEZEL, CG_S, CG_Z, CONSOLE, CONSOLE_S, CON_IN, CK_S0, CK_S1, CUSHION, DARK, DS, DZ, EYE, FITTINGS, FLOOR_Z, LEATHER, METAL,
    OLIVE, OPTIC, PAD, PANEL, RAIL, RED, RUBBER, SEAT, TUB, WEBBING, WHITE, YELLOW, block, open_view, rim, rot_sz,
    rounded_box, screw, sill, spots, toward,
)
import cockpit_frame as FR
import cockpit_paint as CP

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
ART = os.path.join(REPO, 'assets', 'aircraft', 'nf5', '_build')
TEX = os.path.join(REPO, 'assets', 'aircraft', 'nf5', 'tex')
CP.ART, CP.TEX = ART, TEX

SIGHT = 0.09                                # the gunsight stands this much further aft than it is drawn: its glass clears the windscreen

# Moving parts: hinge (s, y, z); all turn about the lateral axis, the stick also sideways. The hinge of the pedals lies
# below the floor, that of the throttles inside the quadrant.
MOVING = {
    'cockpit_stick': (5.377, 0.0, 1.405),
    'cockpit_throttle': (5.372, -0.2995, 1.600),
    'cockpit_pedal_L': (4.945, -0.157, 1.300),
    'cockpit_pedal_R': (4.945, 0.157, 1.300),
    'cockpit_gear': (4.990, -0.296, 1.8785),
    'cockpit_canopy': (G.CANOPY_HINGE[0] - DS, 0.0, G.CANOPY_HINGE[2] - DZ),
}

def tub():
    """Consoles' boxes, floor and bulkheads. The side walls and sills are in cockpit_frame.py."""
    md = G.MD()
    S = np.concatenate([np.linspace(CK_S0 + 0.02, CONSOLE_S[0] - 0.01, 5), [CONSOLE_S[0] - 0.002, CONSOLE_S[0] + 0.002],
                        np.linspace(CONSOLE_S[0] + 0.05, CONSOLE_S[1] - 0.05, 6), [CONSOLE_S[1] - 0.002, CONSOLE_S[1] + 0.002],
                        np.linspace(CONSOLE_S[1] + 0.05, CK_S1 - 0.02, 3)])
    tops, inner = [], []
    for s in S:
        outer = rim(s)[0] - 0.049
        yc = CON_IN if CONSOLE_S[0] <= s <= CONSOLE_S[1] else outer
        tops.append([(s, outer, CONSOLE_Z), (s, yc, CONSOLE_Z)])
        inner.append([(s, yc, CONSOLE_Z), (s, yc, FLOOR_Z + 0.06), (s, yc * 0.75, FLOOR_Z)])
    for sd in (1, -1):
        for rows, mat in ((tops, BEZEL), (inner, TUB)):
            md.add(G.grid(np.array(rows) * [1, sd, 1], flip=sd < 0).set_mat(mat))
        # raised edge of the console box with its quarter-turn fasteners, stiffeners on its inner face
        md.add(rounded_box(((CONSOLE_S[0] + 6.19) / 2, sd * (CON_IN - 0.001), CONSOLE_Z + 0.0015), (6.19 - CONSOLE_S[0], 0.012, 0.016), 0.004, 0.003), TUB)
        for s in np.arange(5.04, 6.16, 0.095):
            md.add(screw((s, sd * (CON_IN - 0.0068), CONSOLE_Z - 0.030), (0, -sd, 0), 0.0036))
        for s in (5.19, 5.47, 5.75):
            md.add(block((s, sd * (CON_IN - 0.001), 1.615), (0, -sd, 0), (0.026, 0.235, 0.009), 0.004, 0.002), TUB)
        md.add(block((5.33, sd * (CON_IN - 0.001), 1.630), (0, -sd, 0), (0.150, 0.110, 0.006), 0.012, 0.002), RAIL)
        for s in (5.268, 5.392):
            for z in (1.588, 1.672):
                md.add(screw((s, sd * (CON_IN - 0.0055), z), (0, -sd, 0), 0.0034))
    half = lambda s: 0.75 * (CON_IN if CONSOLE_S[0] <= s <= CONSOLE_S[1] else rim(s)[0] - 0.049)                  # noqa: E731
    md.add(G.grid(np.array([[(s, -half(s), FLOOR_Z), (s, half(s), FLOOR_Z)] for s in S]), flip=True).set_mat(DARK))
    for s, flip in ((CK_S1 - 0.02, False), (CK_S0 + 0.02, True)):
        ry, rz = rim(s)
        ry -= 0.014
        top = rz - 0.075 if flip else rz - 0.02
        poly = [(-ry, top), (-ry, FLOOR_Z + 0.06), (-ry * 0.75, FLOOR_Z), (ry * 0.75, FLOOR_Z), (ry, FLOOR_Z + 0.06), (ry, top)]
        md.add(G.box_poly_extrude(poly, s - 0.01, s + 0.01, axis='s').set_mat(TUB if not flip else DARK))
    # Liner just inside the skin, dark: whatever gap is left between seat, consoles and walls never shows the sky below
    wide = lambda s: sill(s)[0] - 0.012                                                                           # noqa: E731
    L = np.linspace(CK_S0 + 0.02, 6.44, 13)
    for sd in (1, -1):
        rows = [[(s, sd * wide(s), sill(s)[1] - 0.015 - t * (sill(s)[1] - 0.015 - FLOOR_Z + 0.03)) for t in np.linspace(0, 1, 5)] for s in L]
        md.add(toward(G.grid(rows)), DARK)
    y, z = np.linspace(-wide(6.44), wide(6.44), 5), np.linspace(FLOOR_Z - 0.03, sill(6.44)[1] - 0.015, 4)
    md.add(toward(G.grid([[(6.44, a, b) for b in z] for a in y])), DARK)
    return md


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
    # sewn joints of the leather and the snaps that hold it
    P = np.array(rows)
    for c in (8, 16, 24):
        for off in (-0.0035, 0.0035):
            md.add(tube(P[:, c] + [0, off, 0.0004], 0.0011, n=4), PAD)
    for c in (4, 12, 20, 28):
        q = P[-1, c] + [0.010, 0, 0]
        md.add(screw(q + np.array([0.0078, 0, 0.0070]), (0.75, 0, 0.66), 0.0042))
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
    # quilted cushion with piped edges
    rows = []
    for u in np.linspace(0, 1, 25):
        row = []
        for w in np.linspace(-1, 1, 25):
            edge = min(1.0, 7 * min(u, 1 - u)) ** 0.5 * min(1.0, 7 * (1 - abs(w))) ** 0.5
            puff = (abs(math.sin(math.pi * u * 4)) * abs(math.sin(math.pi * (w + 1) * 2))) ** 0.3
            row.append((5.580 + 0.380 * u, 0.190 * w, 1.628 + 0.040 * edge * (0.6 + 0.4 * puff) - 0.010 * (1 - w * w)))
        rows.append(row)
    md.add(G.grid(rows, flip=True), CUSHION)
    for sd in (-1, 1):
        md.add(tube([(5.580 + 0.380 * u, sd * 0.191, 1.630) for u in np.linspace(0, 1, 9)], 0.0052, n=6), LEATHER)
    md.add(tube([(5.579, 0.190 * w, 1.628) for w in np.linspace(-1, 1, 9)], 0.0052, n=6), LEATHER)
    md.add(rounded_box((5.770, 0, 1.606), (0.386, 0.386, 0.050), 0.030, 0.010), CUSHION)
    # The back slopes aft from the hip. The head box and guides use the same rake.
    pivot = (5.977, 1.63)

    def back(center, size, r, b, material):
        md.add(rot_sz(rounded_box(center, size, r, b), pivot, math.radians(-10)), material)

    back((5.977, 0, 1.941), (0.069, 0.418, 0.659), 0.030, 0.012, SEAT)
    back((5.929, 0, 1.964), (0.055, 0.352, 0.545), 0.022, 0.011, CUSHION)
    back((5.954, 0, 2.354), (0.108, 0.296, 0.220), 0.033, 0.021, SEAT)
    back((5.896, 0, 2.349), (0.052, 0.256, 0.165), 0.021, 0.011, PAD)
    for sd in (-1, 1):
        back((6.015, sd * 0.207, 2.011), (0.041, 0.028, 0.883), 0.010, 0.004, DARK)
        back((5.895, sd * 0.088, 1.980), (0.014, 0.050, 0.523), 0.005, 0.003, WEBBING)
        back((5.881, sd * 0.088, 1.944), (0.012, 0.063, 0.045), 0.004, 0.002, METAL)
        md.add(rounded_box((5.782, sd * 0.205, 1.647), (0.422, 0.035, 0.145), 0.015, 0.009), SEAT)
        for s in (5.60, 5.68, 5.76, 5.84, 5.92):
            md.add(screw((s, sd * 0.2045, 1.7190), (0, 0, 1), 0.0038))
        # Striped handles follow a continuous arc, including the return into the seat pan.
        arc = np.linspace(0, math.pi, 13)
        pts = [(5.624 - 0.050 * math.cos(a), sd * 0.209, 1.716 + 0.083 * math.sin(a)) for a in arc]
        for i in range(0, 12, 2):
            md.add(tube(pts[i : i + 3], 0.008, n=10), YELLOW if i % 4 == 0 else RUBBER)
    return md


def stick_boot():
    """Canvas gaiter gathered by three cords, laced down to a frame on the floor."""
    md = G.MD()
    rings = []
    for z, r, f in ((0, 0.074, 0), (0.012, 0.074, 0.02), (0.020, 0.064, 0.05), (0.030, 0.049, 0.08), (0.037, 0.053, 0.10), (0.050, 0.056, 0.07), (0.057, 0.043, 0.09),
                    (0.064, 0.044, 0.10), (0.078, 0.041, 0.08), (0.086, 0.029, 0.09), (0.093, 0.030, 0.10), (0.108, 0.024, 0.06), (0.116, 0.0165, 0)):
        rings.append([(5.377 + r * (1 + f * math.cos(7 * a + z * 90)) * math.cos(a), r * (1 + f * math.cos(7 * a + z * 90)) * math.sin(a), FLOOR_Z + z)
                      for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)])
    md.add(G.grid(rings, wrap=True), OLIVE)
    for z, r in ((0.0325, 0.050), (0.060, 0.043), (0.0885, 0.0292)):
        a = np.linspace(0, 2 * math.pi, 21)
        md.add(tube(np.column_stack((5.377 + r * np.cos(a), r * np.sin(a), np.full(21, FLOOR_Z + z))), 0.0032, n=5), RUBBER)
    md.add(rounded_box((5.377, 0, FLOOR_Z + 0.004), (0.176, 0.176, 0.010), 0.030, 0.003), TUB)
    for ds in (-0.074, 0.074):
        for y in (-0.074, 0.074):
            md.add(screw((5.377 + ds, y, FLOOR_Z + 0.0088), (0, 0, 1), 0.0042))
    return md


def heel_boards():
    md = G.MD()
    for sd in (-1, 1):
        md.add(rounded_box((5.243, sd * 0.130, 1.405), (0.602, 0.168, 0.012), 0.013, 0.002), DARK)
    return md


REACH = np.array([-0.052, 0, 0.046])           # the grip stands this far ahead of and above the drawing below: hand and grip in the first view


def stick():
    """Column with its cable, chromed collar and the moulded grip: trigger, two buttons, trim hat, finger paddle."""
    md = G.MD()
    fixed = G.MD()
    column = [(5.377, 0, 1.424), (5.350, 0, 1.560), (5.312, 0, 1.670), (5.284, 0, 1.735), (5.283, 0, 1.768)]
    fixed.add(tube(column, 0.0125, n=16), TUB)
    fixed.add(tube([(p[0] + 0.0148, 0.004, p[2]) for p in column[:1] + column[1:]], 0.0036, n=6), RUBBER)
    for s, z in ((5.3645, 1.488), (5.3375, 1.597), (5.3020, 1.694)):
        fixed.add(G.revolve([(0, 0.0142), (0.001, 0.0158), (0.007, 0.0158), (0.008, 0.0142)], (s, 0, z), axis=(-0.24, 0, 1), n=16, close0=False, close1=False), BEZEL)
    axis = np.array([0.18, 0, 0.98])
    foot = np.array([5.337, 0, 1.716])
    md.add(G.revolve([(0, 0.0165), (0.002, 0.0190), (0.010, 0.0190), (0.012, 0.0172), (0.018, 0.0172), (0.0195, 0.0190), (0.025, 0.0190), (0.027, 0.0165)], foot, axis=axis, n=24), METAL)
    # grip: an oval that swells for the palm, with a row of finger grooves ahead
    rows = []
    for h, w, d, fore in ((0.022, 0.0175, 0.0195, 0), (0.030, 0.0215, 0.0245, 0), (0.044, 0.0205, 0.0235, -0.0005), (0.056, 0.0195, 0.0220, -0.0015), (0.068, 0.0205, 0.0240, -0.001),
                          (0.080, 0.0198, 0.0225, -0.0018), (0.092, 0.0208, 0.0245, -0.001), (0.104, 0.0202, 0.0230, -0.002), (0.118, 0.0220, 0.0255, -0.002), (0.130, 0.0245, 0.0275, -0.001),
                          (0.138, 0.0262, 0.0275, 0.0015), (0.146, 0.0270, 0.0285, 0.004)):
        c = foot + axis / np.linalg.norm(axis) * h
        a = np.linspace(0, 2 * math.pi, 24, endpoint=False)
        rows.append(np.column_stack((c[0] + fore + d * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.85, w * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.85, np.full(24, c[2]))))
    md.add(G.grid(rows, wrap=True), PAD)
    # chequered inlays on both sides
    for sd in (-1, 1):
        for i in range(4):
            for j in range(3):
                md.add(G.box((5.3545 + 0.0088 * (j - 1) + 0.0016 * i, sd * 0.0202, 1.779 + 0.0105 * i), (0.0066, 0.0030, 0.0080)), RUBBER)
    # head, a little proud of the hand
    md.add(rot_sz(rounded_box((5.366, 0.001, 1.874), (0.057, 0.059, 0.036), 0.018, 0.0095, 5), (5.366, 1.874), 0.16), PAD)
    md.add(rot_sz(rounded_box((5.3665, 0.001, 1.893), (0.042, 0.045, 0.004), 0.013, 0.0014, 4), (5.366, 1.874), 0.16), BEZEL)
    up = np.array([-0.16, 0, 0.987])
    at = lambda s, y, h=0.0: np.array([5.366 + s, y, 1.8945 + 0.16 * s]) + up * h                               # noqa: E731
    md.add(G.revolve([(0, 0.0085), (0.003, 0.0085), (0.004, 0.0072), (0.0075, 0.0100), (0.0105, 0.0088), (0.0125, 0.0045)], at(-0.006, 0.0115), axis=up, n=16), BEZEL)
    for a in range(4):
        q = at(-0.006, 0.0115, 0.0112) + np.array([math.cos(a * math.pi / 2) * 0.0058, math.sin(a * math.pi / 2) * 0.0058, 0])
        md.add(G.box(q, (0.0022, 0.0022, 0.0022)), WHITE)
    for s, y, mat in ((-0.007, -0.0125, RED), (0.0125, 0.0015, WHITE)):
        md.add(G.revolve([(0, 0.0078), (0.0022, 0.0078), (0.0030, 0.0066), (0.0012, 0.0062)], at(s, y), axis=up, n=14, close1=False), METAL)
        md.add(G.revolve([(0.001, 0.0058), (0.0045, 0.0056), (0.0062, 0.0036)], at(s, y), axis=up, n=14), mat)
    md.add(G.cylinder((5.3935, -0.012, 1.873), (5.3965, -0.012, 1.8725), 0.0072, n=14), METAL)
    md.add(G.cylinder((5.3965, -0.012, 1.8725), (5.4005, -0.012, 1.872), 0.0052, n=14), RED)
    trigger = [(5.333, 1.862), (5.323, 1.857), (5.317, 1.844), (5.319, 1.830), (5.326, 1.826), (5.326, 1.842), (5.336, 1.852)]
    md.add(G.box_poly_extrude(trigger, -0.0065, 0.0065, axis='y'), RED)
    guard = [(5.340, 0, 1.866), (5.318, 0, 1.866), (5.306, 0, 1.850), (5.306, 0, 1.826), (5.316, 0, 1.812), (5.330, 0, 1.810)]
    md.add(tube(guard, 0.0028, n=6), METAL)
    paddle = [(5.331, 1.790), (5.318, 1.786), (5.312, 1.764), (5.318, 1.742), (5.324, 1.744), (5.320, 1.764)]
    md.add(G.box_poly_extrude(paddle, -0.008, 0.008, axis='y'), METAL)
    md.add(rounded_box((5.372, -0.0275, 1.853), (0.044, 0.020, 0.010), 0.008, 0.004), PAD)
    md.verts = md.verts + REACH
    return md.add(fixed)


def pedal(sd):
    """Pedal with its hanger; the hinge is below the floor. The lettering of its face is an insert."""
    y = sd * 0.157
    md = G.MD()
    for dy in (-0.045, 0.045):
        md.add(tube([(4.945, y + dy, 1.392), (4.957, y + dy, 1.452), (4.978, y + dy, 1.506)], 0.009, n=10), TUB)
        md.add(tube([(4.976, y + dy * 1.75, 1.500), (4.981, y + dy * 1.75, 1.575)], 0.006, n=8), METAL)
    pivot = (4.991, 1.536)
    md.add(rot_sz(rounded_box((4.991, y, 1.536), (0.029, 0.150, 0.108), 0.009, 0.003), pivot, -0.19), METAL)
    for dz in (-0.050, 0.050):
        md.add(rot_sz(tube([(5.006, y - 0.070, 1.536 + dz), (5.006, y + 0.070, 1.536 + dz)], 0.0048, n=7), pivot, -0.19), METAL)
    md.add(rot_sz(tube([(4.990, y - 0.074, 1.590), (4.990, y - 0.060, 1.602), (4.990, y + 0.060, 1.602), (4.990, y + 0.074, 1.590)], 0.0055, n=7), pivot, -0.19), TUB)
    return md


def throttles():
    """Both levers with their grips; one hand moves them together. Inboard: finger-lift stop, twist grip, speedbrake switch."""
    md = G.MD()
    for i, y in enumerate((-0.2835, -0.3155)):
        arm = [(5.379, 1.712), (5.373, 1.806), (5.352, 1.848), (5.339, 1.843), (5.359, 1.802), (5.365, 1.712)]
        md.add(G.box_poly_extrude(arm, y - 0.0042, y + 0.0042, axis='y'), TUB)
        md.add(block((5.3665, y + (0.0040 if i == 0 else -0.0040), 1.760), (0, 1 if i == 0 else -1, 0), (0.008, 0.060, 0.003), 0.002, 0.001, (0, 0, 1)), BEZEL)
        md.add(rounded_box((5.330, y, 1.868), (0.090, 0.0295, 0.052), 0.013, 0.009, 4), BEZEL)
        md.add(rounded_box((5.330, y, 1.868), (0.070, 0.0312, 0.030), 0.008, 0.003), PAD)
        for k in range(8):
            md.add(G.box((5.3005 + 0.0085 * k, y, 1.8945), (0.0036, 0.021, 0.0032)), PAD)
    md.add(tube([(5.286, -0.2985, 1.870), (5.279, -0.2985, 1.870)], 0.0135, n=16), PAD)
    md.add(tube([(5.280, -0.2985, 1.870), (5.2755, -0.2985, 1.870)], 0.0105, n=16), METAL)
    face = -0.2685
    md.add(G.cylinder((5.304, face, 1.874), (5.304, face + 0.0035, 1.874), 0.0085, n=14), METAL)
    md.add(G.cylinder((5.304, face + 0.0035, 1.874), (5.304, face + 0.0065, 1.874), 0.0062, n=14), RED)       # microphone key
    md.add(rounded_box((5.336, face + 0.0015, 1.878), (0.024, 0.006, 0.013), 0.003, 0.001), BEZEL)            # speedbrake switch
    md.add(rounded_box((5.338, face + 0.0055, 1.879), (0.011, 0.006, 0.0075), 0.002, 0.001), METAL)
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


MOVES = {'pedal_l': 'cockpit_pedal_L', 'pedal_r': 'cockpit_pedal_R'}


def equipment_inserts():
    """Flat artwork on its physical mounting plane. Each face has its own baked UV rectangle."""
    md = G.MD()
    md.node = []
    inserts = []

    def insert(name, center, right, up, clip=0, node=None):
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
        md.node += [node or MOVES.get(name, 0)]

    for name, centre, right, up in FR.mirrors():
        insert(name, centre, right, up, 0.07)
    for name, node, centre, right, up in FR.placards():
        insert(name, centre, right, up, 0.02, node)
    for y, z, width, height, name in PULLS:
        rise = panel_s(z + height) - panel_s(z)
        insert(name, (panel_s(z) + 0.0335, y, z), (0, width * 0.99, 0), (rise, 0, height * 0.99))
    insert('pedestal', (5.053, 0, 1.574), (0, 0.134, 0), (0, 0, 0.218), 0.025)
    for sd, suffix in ((-1, 'l'), (1, 'r')):
        insert('floor_' + suffix, (5.243, sd * 0.130, 1.4124), (0, 0.163, 0), (-0.592, 0, 0), 0.02)
        # Same rake as the cast pedal body. Lettering remains upright from the pilot seat.
        a = -0.19
        insert(
            'pedal_' + suffix,
            (4.991 + 0.015 * math.cos(a), sd * 0.157, 1.536 + 0.015 * math.sin(a)),
            (0, 0.144, 0),
            (-0.101 * math.sin(a), 0, 0.101 * math.cos(a)),
            0.04,
        )
    return md, inserts


def art_uv(obj, inserts):
    """Source UVs for the panel, consoles and independently projected fittings."""
    me = obj.data
    uvl = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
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
    for part in (tub(), panel(), glareshield(), consoles(), seat(), stick_boot(), heel_boards(), FR.fixed(), FR.bulkhead()):
        md.add(part)
    body, combiner_glass = combiner()
    for part in (body, combiner_glass):
        part.verts += [SIGHT, 0, 0]
    md.add(body)
    panels, inserts = equipment_inserts()
    parts = {name: G.MD() for name in ('ck_main', *MOVING)}
    parts['ck_main'].add(md)
    for name, part in (('cockpit_stick', stick()), ('cockpit_throttle', throttles()), ('cockpit_gear', gear_handle()),
                       ('cockpit_pedal_L', pedal(-1)), ('cockpit_pedal_R', pedal(1)), ('cockpit_canopy', FR.canopy())):
        parts[name].add(part)
    for face, name in zip(panels.faces, panels.node):
        parts[name or 'ck_main'].add(G.MD(panels.verts[list(face)], [tuple(range(len(face)))]), FITTINGS)
    mats, obs = CP.materials(), []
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


def cull(obj):
    """Drops what the pilot can never see: faces turned away from every place the head can be, or hidden behind fixed parts.
    The controls move, so they are only asked for their direction, with a margin."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    heads = [Vector(G.bl(EYE[0] + DS + a, b, EYE[2] + DZ + c)) for a, b, c in ((0, 0, 0), (.10, .13, 0), (.10, -.13, 0), (.19, .16, 0), (.19, -.16, 0), (-.12, 0, 0), (.04, 0, 0), (0, .11, 0), (0, -.11, 0), (0, 0, .07), (0, 0, -.09), (-.10, .09, -.05), (-.10, -.09, -.05))]
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    layer = bm.faces.layers.int['node']
    verts = [v.co.copy() for v in bm.verts]
    lid = len(MOVING)                                                    # the canopy is the last of them
    # fixed parts hide each other; the canopy only itself, because it opens
    trees = {k: BVHTree.FromPolygons(verts, [[v.index for v in f.verts] for f in bm.faces if f[layer] == k]) for k in (0, lid)}

    def seen(f):
        n, c = f.normal, f.calc_center_median()
        tree = trees.get(f[layer])
        slack = {0: 0.0, lid: 0.10}.get(f[layer], 0.45)
        ahead = [h for h in heads if n.dot((h - c).normalized()) > -slack]
        if tree is None or not ahead:
            return bool(ahead)
        for p in spots(c, [v.co for v in f.verts]):
            p = p + n * 0.0006
            for h in ahead:
                if open_view(tree, p, h):
                    return True
        return False

    gone = [f for f in bm.faces if not seen(f)]
    before = len(bm.faces)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    print('[nf5] cockpit: %d of %d faces can be seen from the seat' % (len(bm.faces), before))
    bm.to_mesh(obj.data)
    bm.free()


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
    for collection, field, width, kind in ((me.uv_layers['UV1'].data, 'uv', 2, np.float32), (me.vertices, 'co', 3, np.float32),
                                           (me.polygons, 'material_index', 1, np.int32)):
        values = np.empty(len(collection) * width, kind)
        collection.foreach_get(field, values)
        h.update(values.tobytes())
    for path in (
        Path(CP.__file__),
        Path(HERE) / 'cockpit_base.py',
        *(Path(ART) / (name + '.png') for name in CP.ART_SLOTS),
    ):
        h.update(path.read_bytes())
    return h.hexdigest()
