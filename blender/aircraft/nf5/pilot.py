"""Seated NF-5 pilot for the exterior view: red helmet with a lowered dark visor, oxygen mask and hose, red flight suit,
life vest and harness (photographs of Turkish Stars pilots),
right hand on the centre stick, left hand on the throttle, boots on the pedals. The shapes come from the F-16's pilot
(f16/f16_pilot.py: ellipsoid, capsule, limb), posed for this cockpit: seat back 11 deg, stick between the knees.

One mesh, three materials (0 suit, 1 helmet, 2 dark trim). The rig hides the node in the cockpit view. Frame: (s, y, z).
"""
import math
import os
import sys

import numpy as np

import geom as G

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'f16'))
import f16_geom as FG  # noqa: E402
import f16_pilot as FP  # noqa: E402

SUIT, HELMET, TRIM = 0, 1, 2
VISOR = 2
BACK = math.atan2(0.14, 0.70)                      # rake of the seat back's front face (airframe.build_interior_lite)
UP = np.array((math.sin(BACK), 0.0, math.cos(BACK)))
FWD = np.array((-math.cos(BACK), 0.0, math.sin(BACK)))
HIP = np.array((5.615, 0.0, 1.785))
HEAD = np.array((5.655, 0.0, 2.362))               # centre of the helmet (s 5.64 and 5.72 in two photographs)
TORSO = [(0.0, 0.150, 0.095), (0.15, 0.176, 0.120), (0.38, 0.160, 0.110), (0.66, 0.182, 0.122), (0.86, 0.196, 0.108), (0.96, 0.150, 0.082)]
STICK = np.array((5.315, 0.0, 1.80))
THROTTLE = np.array((5.36, -0.275, 1.80))


def build():
    out = G.MD(name='pilot')

    def add(mat, md):
        """A part of the F-16 builders (their Blender frame) -> this aircraft's design frame."""
        V = md.verts
        part = G.MD(np.stack([FG.CG_S - V[:, 1], V[:, 0], V[:, 2] + FG.CG_Z], axis=-1), md.faces)
        B = G.to_bl(part.verts)                     # outward faces: a closed part has a positive volume
        if sum(np.dot(B[f[0]], np.cross(B[f[k]], B[f[k + 1]])) for f in part.faces for k in range(1, len(f) - 1)) < 0:
            part.flipped()
        out.add(part, mat)

    def at(h, f=0.0, y=0.0):
        return HIP + UP * h + FWD * f + np.array((0.0, y, 0.0))

    def sleeve(P, r, n=12, flat=0.92):
        """Cloth tube along a smooth path through the points P: no ball joints at the shoulder, the elbow or the knee."""
        P, k = np.asarray(P, float), np.arange(len(P))
        fine = np.linspace(0, len(P) - 1, 6 * (len(P) - 1) + 1)
        C = np.stack([G.pchip(k, P[:, i:i + 1], fine)[:, 0] for i in range(3)], 1)
        R = G.pchip(k, np.asarray(r, float)[:, None], fine)[:, 0] * (1 + 0.020 * np.sin(fine * 9.0))                      # soft folds
        T = np.gradient(C, axis=0)
        T /= np.linalg.norm(T, axis=1)[:, None]
        u = np.cross(T[0], (0.31, 0.17, 0.93))
        rows = []
        for c, t_, q in zip(C, T, R):
            u = u - t_ * np.dot(u, t_)
            u /= np.linalg.norm(u)
            v_ = np.cross(t_, u)
            rows.append([c + q * (math.cos(a) * u + flat * math.sin(a) * v_) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)])
        part = G.grid(np.array(rows), wrap=True, cap0=True, cap1=True)
        B = G.to_bl(np.asarray(part.verts))
        if sum(np.dot(B[f[0]], np.cross(B[f[j]], B[f[j + 1]])) for f in part.faces for j in range(1, len(f) - 1)) < 0:
            part.flipped()
        out.add(part, SUIT)

    # ---- torso: oval sections up the back (half width, half depth); harness over it
    add(SUIT, FP.limb(at(-0.08), at(0.46), TORSO, n=16, up=FWD))
    add(SUIT, FP.limb(at(0.44, 0.01), HEAD - np.array((0, 0, 0.07)), [(0.0, 0.066, 0.066), (1.0, 0.056, 0.058)], n=10, up=FWD))
    t, w, d = (np.array(c) for c in zip(*TORSO))

    def chest(h, y, lift=0.006):
        """Point on the front of the torso, just off the suit."""
        k = (h + 0.08) / 0.54
        return at(h, np.interp(k, t, d) * math.sqrt(max(0.0, 1 - (y / np.interp(k, t, w)) ** 2)) + lift, y)

    def ribbon(pts, half):
        side = [np.array((0.0, half, 0.0))] * len(pts)
        out.add(G.grid([[p - e, p + e] for p, e in zip(pts, side)]), TRIM)
    for sg in (-1, 1):
        ribbon([at(0.455, -0.05, sg * 0.080), at(0.482, 0.0, sg * 0.082)] + [chest(h, sg * y) for h, y in
               ((0.42, 0.084), (0.36, 0.086), (0.30, 0.086), (0.22, 0.076), (0.14, 0.060), (0.06, 0.038), (0.02, 0.022))], 0.019)
    ribbon([chest(0.055, 0.0, 0.012), chest(0.005, 0.0, 0.012)], 0.034)                                                    # buckle
    # ---- head: shell with a rolled edge, dark visor lowered to the mask, mask with its straps and ribbed hose
    def tube(P, r, n=8):
        """Round bar along the points P; r one radius or one per point."""
        P, r = np.asarray(P, float), np.broadcast_to(np.asarray(r, float), len(P))
        T = np.gradient(P, axis=0)
        T /= np.linalg.norm(T, axis=1)[:, None]
        ref = np.array((0.0, 1.0, 0.0)) if abs(T[:, 1]).max() < 0.9 else np.array((0.0, 0.0, 1.0))
        rows = []
        for p, t_, q in zip(P, T, r):
            u = np.cross(t_, ref)
            u /= np.linalg.norm(u)
            v_ = np.cross(t_, u)
            rows.append([p + q * (math.cos(a) * u + math.sin(a) * v_) for a in np.linspace(0, 2 * math.pi, n + 1)])
        part = G.grid(np.array(rows))
        B = G.to_bl(np.asarray(part.verts))
        c = G.to_bl(P).mean(axis=0) if len(P) < 3 else None
        f = part.faces[len(part.faces) // 2]
        mid = B[list(f)].mean(axis=0)
        axis = G.to_bl(P)[np.argmin(np.linalg.norm(G.to_bl(P) - mid, axis=1))] if c is None else c
        if np.dot(np.cross(B[f[1]] - B[f[0]], B[f[2]] - B[f[0]]), mid - axis) < 0:
            part.flipped()
        return part

    def shell(az, el, k=1.0):
        """Point on the helmet: az from the nose round to the side, el up from the ears; longer and lower behind."""
        ca, sa, ce, se = math.cos(az), math.sin(az), math.cos(el), math.sin(el)
        back = 0.5 - 0.5 * ca
        rx = 0.122 + 0.012 * back
        side = 0.115 + 0.005 * math.exp(-((az % math.pi - 1.7) / 0.35) ** 2 - ((el + 0.25) / 0.35) ** 2)            # ear cups
        rz = 0.136 if se > 0 else 0.128
        return HEAD + k * np.array((-rx * ca * ce, side * sa * ce, rz * se))

    # The lower edge: brow over the face, down in front of the ears, low at the nape
    AZ = np.linspace(-math.pi, math.pi, 41)
    edge = np.interp(np.abs(AZ), [0, 0.80, 1.02, 1.20, 1.9, math.pi], [0.32, 0.26, -0.30, -1.02, -1.10, -0.86])
    rows = [[shell(a, e + (math.pi / 2 - 0.02 - e) * f) for a, e in zip(AZ, edge)] for f in np.linspace(0, 1, 13)]
    cap = G.grid(np.array(rows))
    B = G.to_bl(np.asarray(cap.verts))
    f0 = cap.faces[len(cap.faces) // 2]
    if np.dot(np.cross(B[f0[1]] - B[f0[0]], B[f0[2]] - B[f0[0]]), B[f0[0]] - G.to_bl(HEAD[None])[0]) < 0:
        cap.flipped()
    out.add(cap, HELMET)
    out.add(tube([shell(a, e, 1.004) for a, e in zip(AZ, edge)], 0.0055, 6), TRIM)
    add(TRIM, FP.ellipsoid(HEAD + np.array((0.006, 0, -0.022)), (0.112, 0.102, 0.112), nu=18, nv=10))                    # lining, face
    va = np.linspace(-1.22, 1.22, 19)
    visor = [[shell(a, lo + (hi - lo) * f, 1.045) for a, lo, hi in
              ((a, -0.52 + 0.34 * (abs(a) / 1.22) ** 3, 0.62 - 0.34 * (abs(a) / 1.22) ** 2) for a in va)] for f in np.linspace(0, 1, 8)]
    vis = G.grid(np.array(visor))
    B = G.to_bl(np.asarray(vis.verts))
    f0 = vis.faces[len(vis.faces) // 2]
    if np.dot(np.cross(B[f0[1]] - B[f0[0]], B[f0[2]] - B[f0[0]]), B[f0[0]] - G.to_bl(HEAD[None])[0]) < 0:
        vis.flipped()
    out.add(vis, VISOR)
    out.add(tube([p + (p - HEAD) * 0.006 for p in visor[-1]], 0.0045, 6), HELMET)                                        # visor track
    for sd in (-1, 1):
        add(TRIM, FP.ellipsoid(shell(sd * 1.28, 0.10, 1.03), (0.016, 0.009, 0.016), nu=10, nv=6))                        # its knobs
    face = HEAD + np.array((-0.098, 0.0, -0.070))
    add(TRIM, FP.limb(face + np.array((0.034, 0, 0.022)), face + np.array((-0.046, 0, -0.030)),
                      [(0.0, 0.052, 0.050), (0.45, 0.047, 0.046), (0.8, 0.034, 0.033), (1.0, 0.022, 0.022)], n=14))
    for sd in (-1, 1):
        out.add(tube([face + np.array((0.004, sd * 0.043, 0.006)), shell(sd * 1.05, -0.45, 1.01)], 0.0055, 6), TRIM)      # bayonet straps
    A, B_, C_, D_ = face + np.array((-0.032, 0, -0.030)), face + np.array((-0.040, 0.004, -0.120)), at(0.30, 0.215, 0.050), at(0.20, 0.150, 0.115)
    u = np.linspace(0, 1, 40)[:, None]
    path = (1 - u) ** 3 * A + 3 * u * (1 - u) ** 2 * B_ + 3 * u * u * (1 - u) * C_ + u ** 3 * D_
    out.add(tube(path, np.where(np.arange(40) % 2, 0.0165, 0.0135), 8), TRIM)
    # life vest: collar round the neck and the two chambers down the chest
    for sd in (-1, 1):
        add(TRIM, FP.limb(at(0.475, -0.035, sd * 0.070), at(0.30, 0.118, sd * 0.090), [(0.0, 0.030, 0.026), (0.4, 0.040, 0.030), (0.8, 0.046, 0.030), (1.0, 0.040, 0.022)], n=10))
    # ---- arms
    for sg, hand, elbow in ((1, STICK, np.array((5.545, 0.265, 1.905))), (-1, THROTTLE, np.array((5.60, -0.275, 1.90)))):
        shoulder = at(0.380, 0.0, sg * 0.196)
        wrist = hand + (elbow - hand) * 0.24
        sleeve([at(0.405, 0.0, sg * 0.085), at(0.418, 0.0, sg * 0.150), shoulder, shoulder * 0.45 + elbow * 0.55, elbow, elbow * 0.45 + wrist * 0.55, wrist],
               [0.070, 0.074, 0.067, 0.055, 0.051, 0.044, 0.036])
        add(TRIM, FP.ellipsoid(hand + np.array((0.012, 0, 0.0)), (0.048, 0.038, 0.046), nu=12, nv=8))
    # ---- legs, either side of the stick
    for sg in (-1, 1):
        hip = HIP + np.array((-0.03, sg * 0.095, -0.015))
        knee = np.array((5.185, sg * 0.165, 1.835))
        ankle = np.array((4.955, sg * 0.125, 1.510))
        sleeve([hip, hip * 0.5 + knee * 0.5, knee, knee * 0.55 + ankle * 0.45, ankle], [0.086, 0.077, 0.060, 0.056, 0.042])
        add(TRIM, FP.limb(ankle + np.array((0.03, 0, 0.05)), ankle + np.array((-0.205, 0, -0.035)),
                          [(0.0, 0.044, 0.042), (0.4, 0.050, 0.046), (0.9, 0.038, 0.030), (1.0, 0.024, 0.018)], n=10))
    return out
