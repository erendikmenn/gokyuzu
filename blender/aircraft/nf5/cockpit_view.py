"""Every place and direction the pilot can look from, as the game moves the head (src/ui/camera.js, updateCockpit): the eye turns round a
neck 10 cm behind it, leans to the side when it looks far back, and the load factor pushes it about. The camera also cuts
away what is nearer than its near plane. Close to the collar and the shoulders that opens the cloth, so a part behind it is
seen although the cloth `hides` it. Points in Blender's frame (x right, y ahead, z up)."""
import math

import numpy as np
from mathutils import Vector

from cockpit_base import open_view, spots

YAW, PITCH = 150, 80                                   # HEAD_YAW_MAX, HEAD_PITCH_MAX [deg]
NEAR, FOV, ASPECT = 0.05, 100, 2.2                     # NEAR_IN [m], COCKPIT_FOV_MAX [deg, vertical], the widest usual screen
SWAY = (-0.05, 0.05), (-0.05, 0.07), (-0.075, 0.035)   # updateHeadSpring: right, aft, up [m]


def smoothstep(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def poses(eye):
    """Arrays (eye, ahead, right, up, plain): plain = the head at rest, no load."""
    out = []
    far = [(x, a, z) for x in SWAY[0] for a in SWAY[1] for z in SWAY[2]] + [(0, 0, SWAY[2][0]), (0, SWAY[1][1], 0), (SWAY[0][0], 0, 0), (SWAY[0][1], 0, 0)]
    sets = [((0, 0, 0), (0, 20, 40, 60, 80, 100, 125, YAW), (PITCH, 40, 0, -15, -30, -45, -58, -70, -PITCH))]
    sets += [(d, (0, 40, 75, 110, YAW), (40, 0, -30, -55, -PITCH)) for d in far]
    for d, yaws, pitches in sets:
        for yaw in sorted({s * y for y in yaws for s in (-1, 1)}):
            for pitch in pitches:
                a, b = math.radians(yaw), math.radians(pitch)                                          # yaw to the right, pitch up
                ahead = np.array([math.sin(a) * math.cos(b), math.cos(a) * math.cos(b), math.sin(b)])
                right = np.array([math.cos(a), -math.sin(a), 0.0])
                lean = smoothstep(1.3, 2.6, abs(a)) * 0.11 * (1 if a > 0 else -1)
                at = np.array(eye) + ahead * 0.1 + [lean + d[0], -0.1 - d[1], d[2]]
                out.append((at, ahead, right, np.cross(right, ahead), d == (0, 0, 0)))
    return [np.array([p[k] for p in out]) for k in range(5)]


class Glances:
    def __init__(self, eye):
        self.eye, self.ahead, self.right, self.up, self.plain = poses(eye)
        self.high = math.tan(math.radians(FOV / 2))
        self.wide = self.high * ASPECT

    def facing(self, c, n, slack=0.0):
        """Poses from which the front of a face can be seen at all: turned to the eye and, for a part that moves (slack), in the picture."""
        way = np.asarray(c) - self.eye
        far = np.maximum(np.linalg.norm(way, axis=1), 1e-9)
        front = -(way @ np.asarray(n)) > -slack * far
        if slack:
            deep, edge = np.einsum('ij,ij->i', way, self.ahead), 0.06 + 0.10 * far
            front &= (deep > NEAR - 0.03) & (np.abs(np.einsum('ij,ij->i', way, self.right)) < deep * self.wide + edge) & (np.abs(np.einsum('ij,ij->i', way, self.up)) < deep * self.high + edge)
        return np.nonzero(front)[0]

    def sees(self, tree, points, normal, which):
        """Some pose has a free line to one of the points: 0 no, 1 only under load, 2 with the head at rest."""
        found = 0
        P = np.array(points) + np.asarray(normal) * 0.0007
        for q in P:
            way = q - self.eye[which]
            deep = np.einsum('ij,ij->i', way, self.ahead[which])
            inside = (deep > NEAR) & (np.abs(np.einsum('ij,ij->i', way, self.right[which])) < deep * self.wide) & (np.abs(np.einsum('ij,ij->i', way, self.up[which])) < deep * self.high)
            for k in np.nonzero(inside)[0]:
                rest = bool(self.plain[which[k]])
                if found and not rest:
                    continue
                if open_view(tree, Vector(q), Vector(self.eye[which[k]] + way[k] * (NEAR / deep[k]))):     # what stands before the near plane is cut away
                    if rest:
                        return 2
                    found = 1
        return found
