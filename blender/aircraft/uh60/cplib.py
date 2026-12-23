"""Small cockpit hardware generators (knobs, toggle switches, guards, push buttons, levers, Dzus fasteners).

Every function returns (verts, faces) in a local frame and is placed with frame(o, R, U, N): o = point on the panel face,
R = panel right, U = panel up, N = panel normal toward the crew. Sizes in metres.
"""
import math
import numpy as np
from mathutils import Vector, Matrix
from lib import prim_cylinder, prim_tube, prim_box, prim_sphere, prim_rbox, merge_parts, transform_verts, loft_rings


def lathe_z(profile, n=16, z0=0.0):
    """Revolve (r, z) profile about local +Z (outward = panel normal). Closed at both ends when r = 0."""
    verts, faces = [], []
    m = len(profile)
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        for r, z in profile:
            verts.append((r * c, r * s, z + z0))
    for i in range(n):
        i1 = (i + 1) % n
        for j in range(m - 1):
            faces.append((i * m + j, i1 * m + j, i1 * m + j + 1, i * m + j + 1))
    return verts, faces


def frame(o, R, U, N):
    """Matrix mapping local (x right, y up, z out) to the panel frame at point o."""
    R, U, N = Vector(R).normalized(), Vector(U).normalized(), Vector(N).normalized()
    M = Matrix((R, U, N)).transposed().to_4x4()
    M.translation = Vector(o)
    return M


def place(vf, M):
    v, f = vf
    return transform_verts(v, M), f


# ------------------------------------------------------------------------------------------------ knobs
def knob(r=0.009, h=0.014, style='fluted', n=9):
    """Panel knob: skirt + body (+ pointer bar). style: fluted | round | concentric | small. Open at the back."""
    if style == 'concentric':
        prof = [(r * 1.35, 0), (r * 1.35, h * 0.35), (r * 1.25, h * 0.42), (r * 0.78, h * 0.45),
                (r * 0.75, h * 0.95), (r * 0.62, h), (0, h)]
    elif style == 'small':
        prof = [(r, 0), (r, h * 0.85), (r * 0.8, h), (0, h)]
    else:
        prof = [(r * 1.25, 0), (r * 1.25, h * 0.18), (r, h * 0.26), (r * 0.96, h * 0.9), (r * 0.8, h), (0, h)]
    parts = [lathe_z(prof, n)]
    if style in ('fluted', 'concentric'):
        # pointer ridge across the top
        parts.append(prim_box((r * 0.28, r * 1.7, h * 0.12), center=(0, r * 0.1, h + h * 0.04)))
    return merge_parts(parts)


def knob_bar(w=0.03, h=0.016, t=0.009):
    """Bar-type selector knob (like radio/mode selectors): a round base + a long pointed bar."""
    parts = [lathe_z([(0, 0), (w * 0.38, 0), (w * 0.38, h * 0.3), (0, h * 0.3)], 14)]
    parts.append(prim_rbox((t, w, h * 0.8), (0, w * 0.06, h * 0.55), r=t * 0.35, n=2))
    return merge_parts(parts)


# ------------------------------------------------------------------------------------------------ switches
def toggle(up=True, bat=0.018, n=8):
    """Toggle switch: hex nut + thin collar + bat lever tilted up (or down)."""
    ring = lambda q, z, m: np.array([(q * math.cos(2 * math.pi * i / m), q * math.sin(2 * math.pi * i / m), z) for i in range(m)])
    parts = [loft_rings([ring(0.0065, 0, 6), ring(0.0062, 0.0036, 6), ring(0.0042, 0.0040, 6), ring(0.0038, 0.0070, 6)], cap_end='ngon')]
    s = 1 if up else -1
    d = Vector((0, s * bat * 0.42, bat * 0.9)).normalized()
    e = Vector((1, 0, 0)).cross(d)
    L = (bat ** 2 * (0.42 ** 2 + 0.9 ** 2)) ** 0.5
    rings = []
    for h, q in ((0, 0.0017), (L * 0.62, 0.0022), (L * 0.86, 0.0035), (L * 1.03, 0.0021)):
        rings.append(np.array([tuple(Vector((0, 0, 0.006)) + d * h + Vector((1, 0, 0)) * (q * math.cos(a)) + e * (q * math.sin(a))) for a in np.arange(6) * 2 * math.pi / 6]))
    parts.append(loft_rings(rings, cap_end='ngon'))
    return merge_parts(parts)


def lever_lock_toggle(up=True):
    """Lever-lock toggle (pull-to-unlock): longer bat with a collar."""
    v, f = toggle(up, bat=0.022)
    return v, f


def guard(w=0.028, h=0.03, depth=0.022, t=0.0025):
    """Red flip-up switch guard (closed): a U-shaped cover over a switch, hinged at the bottom."""
    parts = []
    parts.append(prim_box((w, t, depth), center=(0, h * 0.5, depth / 2)))                 # top wall
    for sx in (-1, 1):
        parts.append(prim_box((t, h, depth), center=(sx * (w / 2 - t / 2), 0, depth / 2)))  # side walls
    parts.append(prim_box((w, h * 0.6, t), center=(0, h * 0.2, depth)))                  # cover plate (front)
    return merge_parts(parts)


def keycap(w, h, d, c=0.0014, r=0.0016):
    """Key with cut corners and a chamfered top, open at the back: 38 triangles (there are hundreds)."""
    def ring(x, y, k, z):
        return np.array([(x, y - k, z), (x - k, y, z), (k - x, y, z), (-x, y - k, z), (-x, k - y, z), (k - x, -y, z), (x - k, -y, z), (x, k - y, z)])
    x, y = w / 2, h / 2
    return loft_rings([ring(x, y, r, 0), ring(x, y, r, d - c), ring(x - c, y - c, r * 0.6, d)], cap_end='ngon')


def pushbutton(w=0.016, h=0.012, d=0.008, r=0.0015):
    return keycap(w, h, d)


def bezel_key(w=0.016, h=0.011, d=0.005):
    """MFD bezel key: low rounded rectangular key."""
    return keycap(w, h, d, 0.0012)


def rocker(w=0.012, h=0.022, d=0.008):
    parts = [prim_box((w + 0.004, h + 0.004, 0.002), center=(0, 0, 0.001))]
    v, f = prim_rbox((w, h, d), (0, 0, d / 2), r=0.002, n=2)
    # tilt: top half proud
    v = [(x, y, z + (0.002 if y > 0 else 0)) for x, y, z in v]
    parts.append((v, f))
    return merge_parts(parts)


def pan_head(r, h, n=6):
    """Fastener head without a back: rim, dome."""
    ring = lambda q, z: np.array([(q * math.cos(2 * math.pi * i / n), q * math.sin(2 * math.pi * i / n), z) for i in range(n)])
    return loft_rings([ring(r, 0), ring(r * 0.72, h)], cap_end='ngon')


def dzus(r=0.0035):
    """Quarter-turn Dzus fastener head."""
    return pan_head(r, r * 0.55)


def lamp_capsule(w=0.022, h=0.016, d=0.006):
    """Push-to-test annunciator capsule (square cap)."""
    return prim_rbox((w, h, d), (0, 0, d / 2), r=0.0015, n=2)


def t_handle(w=0.075, h=0.026, reach=0.03):
    """Fire / emergency T-handle: shaft out of the panel + a T grip."""
    parts = [prim_tube([Vector((0, 0, 0)), Vector((0, 0, reach))], 0.005, n=8)]
    parts.append(prim_rbox((w, h, 0.016), (0, 0, reach + 0.008), r=0.006, n=3))
    return merge_parts(parts)


def circuit_breaker(r=0.0045, h=0.009):
    """Pop-out circuit breaker: hex collar + button."""
    v, f = pan_head(0.0065, 0.0022, 6)
    ring = lambda q, z: np.array([(q * math.cos(2 * math.pi * i / 7), q * math.sin(2 * math.pi * i / 7), z) for i in range(7)])
    return merge_parts([(v, f), loft_rings([ring(r, 0.002), ring(r, h), ring(r * 0.8, h + 0.0012)], cap_end='ngon')])


def screw(r=0.0022):
    return pan_head(r, r * 0.5)


# ------------------------------------------------------------------------------------------------ levers & grips
def lever_quadrant_lever(length=0.10, knob_w=0.03, knob_h=0.026, knob_d=0.034, angle_deg=0.0):
    """Engine power / fuel control lever: a flat blade arm rising out of a slot plus a moulded knob, in local
    (x across the slot, y along the slot, z out of the panel). angle: lean along +y."""
    a = math.radians(angle_deg)
    tip = Vector((0, math.sin(a) * length, math.cos(a) * length))
    parts = []
    # flat arm: box along the lever direction
    d = tip.normalized()
    M = Matrix((Vector((1, 0, 0)), d.cross(Vector((1, 0, 0))).normalized(), d)).transposed().to_4x4()
    v, f = prim_box((0.008, 0.014, length), center=(0, 0, length / 2))
    parts.append((transform_verts(v, M), f))
    v, f = prim_rbox((knob_w, knob_d, knob_h), (0, 0, 0), r=0.008, n=3)
    parts.append((transform_verts(v, Matrix.Translation(tip) @ M), f))
    return merge_parts(parts)
