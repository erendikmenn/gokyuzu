"""Seated NF-5 pilot for the exterior view: helmet with visor, oxygen mask and hose, red flight suit, harness,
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
BACK = math.atan2(0.14, 0.70)                      # rake of the seat back's front face (airframe.build_interior_lite)
UP = np.array((math.sin(BACK), 0.0, math.cos(BACK)))
FWD = np.array((-math.cos(BACK), 0.0, math.sin(BACK)))
HIP = np.array((5.615, 0.0, 1.785))
HEAD = np.array((5.665, 0.0, 2.370))               # centre of the helmet: its top is 6 cm below the canopy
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
    # ---- head: shell, dark visor over the face, mask with its hose
    add(HELMET, FP.ellipsoid(HEAD, (0.136, 0.118, 0.142), nu=22, nv=14))
    add(HELMET, FP.limb(HEAD + np.array((0.012, 0, -0.070)), HEAD + np.array((0.016, 0, -0.118)), [(0.0, 0.098, 0.104), (1.0, 0.088, 0.088)],
                        n=16, up=(1.0, 0, 0)))
    visor = []
    for z, half in ((-0.052, 0.95), (-0.040, 1.18), (0.0, 1.30), (0.040, 1.26), (0.062, 1.08)):
        r = 1.045 * math.sqrt(1 - (z / 0.142) ** 2)
        visor.append([HEAD + np.array((-0.136 * r * math.cos(a), 0.118 * r * math.sin(a), z)) for a in np.linspace(-half, half, 17)])
    out.add(G.grid(np.array(visor), flip=True), TRIM)
    mask = HEAD + np.array((-0.112, 0.0, -0.088))
    add(TRIM, FP.ellipsoid(mask, (0.050, 0.043, 0.052), nu=12, nv=8))
    hose = [mask + np.array((-0.012, 0.0, -0.040)), at(0.36, 0.19, 0.035), at(0.22, 0.155, 0.115)]
    for a, b in zip(hose, hose[1:]):
        add(TRIM, FP.capsule(a, b, 0.016, n=8, rings=1))
    # ---- arms
    for sg, hand, elbow in ((1, STICK, np.array((5.545, 0.265, 1.905))), (-1, THROTTLE, np.array((5.60, -0.275, 1.90)))):
        shoulder = at(0.395, 0.0, sg * 0.185)
        wrist = hand + (elbow - hand) * 0.24
        add(SUIT, FP.ellipsoid(shoulder, (0.066, 0.062, 0.070), nu=12, nv=8))
        add(SUIT, FP.capsule(shoulder, elbow, 0.054, 0.045, n=12, rings=2))
        add(SUIT, FP.capsule(elbow, wrist, 0.045, 0.034, n=12, rings=2))
        add(TRIM, FP.ellipsoid(hand + np.array((0.012, 0, 0.0)), (0.048, 0.038, 0.046), nu=12, nv=8))
    # ---- legs, either side of the stick
    for sg in (-1, 1):
        hip = HIP + np.array((-0.03, sg * 0.095, -0.015))
        knee = np.array((5.185, sg * 0.165, 1.835))
        ankle = np.array((4.955, sg * 0.125, 1.510))
        add(SUIT, FP.limb(hip, knee, [(0.0, 0.086, 0.076), (0.35, 0.082, 0.070), (0.8, 0.066, 0.060), (1.0, 0.056, 0.054)], n=12))
        add(SUIT, FP.ellipsoid(knee, (0.056, 0.056, 0.057), nu=12, nv=8))
        add(SUIT, FP.limb(knee, ankle, [(0.0, 0.050, 0.052), (0.3, 0.052, 0.056), (0.75, 0.042, 0.042), (1.0, 0.038, 0.038)], n=12))
        add(TRIM, FP.limb(ankle + np.array((0.03, 0, 0.05)), ankle + np.array((-0.205, 0, -0.035)),
                          [(0.0, 0.044, 0.042), (0.4, 0.050, 0.046), (0.9, 0.038, 0.030), (1.0, 0.024, 0.018)], n=10))
    return out
