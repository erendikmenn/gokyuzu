"""Exterior fittings for the NF-5A aerobatic model, in the shared (s, y, z) design frame.

Visual references (photo comparisons only, no sampled pixels):
Gerard van der Schaaf, CC BY 2.0, Turkish Stars, Canadair NF-5A, 71-3046 - 2016 KLu Open Dagen:
https://commons.wikimedia.org/wiki/File:Turkish_Stars,_Canadair_NF-5A,_71-3046_-_2016_KLu_Open_Dagen.jpg
Gerard van der Schaaf, CC BY 2.0, 2016 KLu Open Dagen - 71-4026 (28417215355):
https://commons.wikimedia.org/wiki/File:2016_KLu_Open_Dagen_-_71-4026_(28417215355).jpg
ErdenizS, CC BY-SA 2.0, Turkish Stars 23-04-2017 Antalya:
https://commons.wikimedia.org/wiki/File:Turkish_Stars_23-04-2017_Antalya.jpg
Erdeniz Sanlav, CC BY 2.0, Turkish Stars NF-5 (53713863074):
https://commons.wikimedia.org/wiki/File:Turkish_Stars_NF-5_(53713863074).jpg
Hnapel, CC BY-SA 4.0, NF-5 fighter jets in close formation, 2016 RNAF airshow:
https://commons.wikimedia.org/wiki/File:NF-5_fighter_jets_in_close_formation,_2016_RNAF_airshow.jpg
CeeGee, CC BY-SA 4.0, TurkishStars Teknofest2019 (12):
https://commons.wikimedia.org/wiki/File:TurkishStars_Teknofest2019_(12).jpg
"""

import math

import numpy as np

import geom as G


def recess(md, bounds, surface):
    """Trim only the lower skin inside a plan-view rectangle, preserving the original outside vertices."""
    s0, s1, y0, y1 = bounds
    vertices = md.verts.tolist()
    faces, materials = [], []
    for face, material in zip(md.faces, md.mat):
        p = md.verts[list(face)]
        lo, hi = p.min(axis=0), p.max(axis=0)
        if (
            hi[0] <= s0
            or lo[0] >= s1
            or hi[1] <= y0
            or lo[1] >= y1
            or abs(p[:, 2].mean() - surface(*p.mean(0)[:2])) > 0.013
        ):
            faces.append(face)
            materials.append(material)
            continue
        polygon = list(p)
        for axis, edge, sign in ((0, s0, 1), (0, s1, -1), (1, y0, 1), (1, y1, -1)):
            inside, outside = [], []
            for a, b in zip(polygon, polygon[1:] + polygon[:1]):
                da, db = (a[axis] - edge) * sign, (b[axis] - edge) * sign
                (inside if da >= 0 else outside).append(a)
                if (da < 0) != (db < 0):
                    q = a + (b - a) * da / (da - db)
                    inside.append(q)
                    outside.append(q)
            if len(outside) >= 3:
                start = len(vertices)
                vertices.extend(outside)
                faces.append(tuple(range(start, start + len(outside))))
                materials.append(material)
            polygon = inside
            if len(polygon) < 3:
                break
    return G.MD(vertices, faces, materials, md.name)


def well(bounds, surface, depth):
    """Open-bottom painted well with a roof, folded side walls, transverse ribs and two conduits."""
    s0, s1, y0, y1 = bounds
    md = G.MD()
    stations = np.linspace(s0, s1, 9)
    spans = np.linspace(y0, y1, 5)
    floor = np.array([[(s, y, surface(s, y)) for y in spans] for s in stations])
    roof = floor.copy()
    roof[:, :, 2] += depth
    md.add(G.grid(roof), 1)
    for edge in (0, -1):
        md.add(G.grid([floor[edge], roof[edge]], flip=edge == 0), 0)
        md.add(G.grid([floor[:, edge], roof[:, edge]], flip=edge == -1), 0)
    for i in (1, 3, 5, 7):
        row = roof[i].copy()
        row[:, 2] -= 0.007
        md.add(G.tube(row, 0.007, n=8), 0)
    for frac in (0.22, 0.76):
        y = y0 + (y1 - y0) * frac
        path = [(s, y, surface(s, y) + depth - 0.015) for s in stations]
        md.add(G.tube(path, 0.004, n=8), 2)
    return md


def door_ribs(panel, bounds, surface):
    """Stampings on the inside of the existing moving pressings."""
    s0, s1, y0, y1 = bounds
    for s in np.linspace(s0 + 0.055, s1 - 0.055, 4):
        path = [(s, y, surface(s, y) + 0.017) for y in np.linspace(y0 + 0.018, y1 - 0.018, 6)]
        panel.add(G.tube(path, 0.006, n=8), 1)
    for y in (y0 + 0.023, y1 - 0.023):
        path = [(s, y, surface(s, y) + 0.017) for s in np.linspace(s0 + 0.034, s1 - 0.034, 8)]
        panel.add(G.tube(path, 0.005, n=8), 1)
    return panel


def leg_fittings(station, y, sd, nose=False):
    """Paired torque links, pivots, gland, steel unions and the slack brake-line loop."""
    md = G.MD()
    radius = 0.055 if nose else 0.062
    for z, r in ((0.53, radius + 0.005), (0.59, radius + 0.009), (0.88, radius + 0.005)):
        md.add(
            G.revolve(
                [(-0.008, r - 0.005), (-0.005, r), (0.005, r), (0.008, r - 0.005)],
                (station, y, z),
                axis=(0, 0, 1),
                n=24,
            ),
            1,
        )
    for hand in (-1, 1):
        by = y + hand * radius * 0.65
        for a, b in [
            ((station, by, 0.66), (station - 0.099, by, 0.54)),
            ((station - 0.099, by, 0.54), (station - 0.014, by, 0.415)),
        ]:
            md.add(G.cylinder(a, b, 0.011, 0.014, n=12), 0)
    for x, z in ((station, 0.66), (station - 0.099, 0.54), (station - 0.014, 0.415)):
        md.add(G.cylinder((x, y - radius * 0.9, z), (x, y + radius * 0.9, z), 0.017, n=16), 1)
        for hand in (-1, 1):
            md.add(
                G.cylinder((x, y + hand * radius * 0.91, z), (x, y + hand * (radius + 0.004), z), 0.012, n=6), 0
            )
    for k in range(2):
        yy = y + sd * (radius + 0.008 + k * 0.012)
        path = [
            (station + 0.012, yy, 0.95),
            (station + 0.027, yy, 0.81),
            (station + 0.043, yy, 0.68),
            (station + 0.082, yy, 0.54),
            (station + 0.093, yy, 0.46),
            (station + 0.074, yy, 0.39),
            (station + 0.036, yy, 0.36),
            (station + 0.012, yy, 0.32),
        ]
        md.add(G.tube(path, 0.005, n=8), 3)
        for i in (0, 2, 7):
            x, yp, z = path[i]
            md.add(G.cylinder((x, yp, z - 0.012), (x, yp, z + 0.012), 0.008, n=8), 1)
    return md


def hinges():
    """Fixed hinge shoes and rotating knuckles on their respective wing pieces."""
    parts = {name: G.MD() for name in ("wing", "lef", "flap", "aileron")}
    for name, span, frac in [
        ("lef", (G.Y_LEF0, G.Y_LEF1), G.LEF_C),
        ("flap", (G.Y_FLAP0, G.Y_FLAP1), G.TEF_C),
        ("aileron", (G.Y_AIL0, G.Y_AIL1), G.TEF_C),
    ]:
        for y in np.linspace(span[0] + 0.12, span[1] - 0.12, 5 if name == "lef" else 3):
            s = G.wing_le(y) + frac * G.wing_chord(y)
            low = (
                G.WING_Z
                - G.thick65(frac, G.WING_T) * G.wing_chord(y)
                + 0.004 * 4 * frac * (1 - frac) * G.wing_chord(y)
            )
            z = low - 0.003
            for a, b, target in ((-0.048, -0.020, "wing"), (-0.016, 0.016, name), (0.020, 0.048, "wing")):
                parts[target].add(G.cylinder((s, a + y, z), (s, b + y, z), 0.009, n=12))
            parts["wing"].add(
                G.box((s + (0.028 if name == "lef" else -0.028), y, z + 0.002), (0.054, 0.075, 0.009))
            )
    return parts


def canopy_hardware(moving):
    md = G.MD()
    st = G.CANOPY_GLASS_END if moving else G.WS_BOW
    arch = G.canopy_section(st, n=24, lift=0.010)
    md.add(G.tube(arch, 0.005, n=8), 0)
    for i in range(2, len(arch) - 1, 3):
        c = arch[i]
        normal = np.array([0, c[1], c[2] - G.rim(st)[1]])
        normal /= np.linalg.norm(normal)
        md.add(G.cylinder(c, c + normal * 0.0045, 0.0048, n=8), 1)
    if moving:
        for sd in (-1, 1):
            for s in (5.14, 5.48, 5.92):
                y, z = G.rim(s)
                md.add(G.box((s, sd * (y + 0.010), z + 0.014), (0.069, 0.009, 0.022)), 0)
                md.add(
                    G.cylinder(
                        (s - 0.022, sd * (y + 0.018), z + 0.017),
                        (s + 0.022, sd * (y + 0.018), z + 0.017),
                        0.006,
                        n=10,
                    ),
                    1,
                )
    else:
        for y in (-0.19, 0, 0.19):
            z = np.interp(y, arch[:, 1], arch[:, 2])
            md.add(G.cylinder((st + 0.025, y, z - 0.010), (st + 0.044, y, z - 0.029), 0.004, n=10), 1)
            md.add(G.box((st + 0.045, y, z - 0.039), (0.009, 0.070, 0.027)), 2)
    return md


def service_fittings():
    md = G.MD()
    for sd in (-1, 1):
        for s, z in [(2.10, 1.42), (2.21, 1.42), (3.08, 1.47)]:
            y = G.fus_surface_y(s, z) * sd
            md.add(G.revolve([(0, 0.013), (0.0018, 0.013), (0.003, 0.009)], (s, y, z), axis=(0, sd, 0), n=20), 1)
            md.add(G.cylinder((s, y + sd * 0.003, z), (s, y + sd * 0.004, z), 0.0035, n=10), 2)
        # Small vent lips on the aft fuselage, ahead of the nozzle shrouds.
        for s in (11.86, 12.12):
            z = 1.575
            y = G.fus_surface_y(s, z) * sd
            md.add(G.box((s, y, z), (0.098, 0.011, 0.033)), 2)
            for k in range(4):
                md.add(
                    G.cylinder(
                        (s - 0.031 + k * 0.021, y + sd * 0.006, z - 0.013),
                        (s - 0.022 + k * 0.021, y + sd * 0.006, z + 0.012),
                        0.003,
                        n=8,
                    ),
                    0,
                )
    # Streamlined base and studs for the two low-profile dorsal aerials.
    for s in (4.04, 8.75):
        z = G.fus_top_z(s, 0)
        md.add(
            G.revolve(
                [(-0.003, 0.041), (0.003, 0.041), (0.010, 0.030)], (s, 0, z), axis=(0, 0, 1), n=28
            ).transformed(lambda v: (v - [s, 0, z]) * [2.2, 0.65, 1] + [s, 0, z]),
            0,
        )
    z = G.fus_top_z(4.04, 0)
    md.add(
        G.box_poly_extrude(
            [(3.980, z), (4.077, z), (4.064, z + 0.061), (4.032, z + 0.072)], -0.005, 0.005, axis="y"
        ),
        0,
    )
    return md
