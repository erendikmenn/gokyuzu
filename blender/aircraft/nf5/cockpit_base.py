"""Frame, paint slots and small solids shared by the parts of the NF-5A cockpit (cockpit.py, cockpit_frame.py).
Metres in the cockpit's own frame: s aft, y right, z up; it stands CK_DS aft and CK_DZ above the airframe datum (geom.py)."""
import math

import numpy as np

import geom as G

DS, DZ = G.CK_DS, G.CK_DZ
CG_S, CG_Z = G.CG_S - DS, G.CG_Z - DZ
EYE = np.array([5.72, 0.0, 2.30])           # the pilot's eye (airframe.py EYE)
CONSOLE_S = (4.97, 6.21)
FLOOR_Z = 1.40
CON_IN = 0.247
WS_BOW = G.WS_BOW - DS
CK_S0, CK_S1 = G.CK_S0 - DS, 6.24          # the tub runs on below the deck behind the canopy opening
_WALL = ((4.05, 0.30), (4.40, 0.369), (4.70, 0.393), (5.00, 0.408), (5.30, 0.417), (5.60, 0.433), (5.90, 0.457), (6.24, 0.470))

# slot: (name, linear colour, roughness, metallic, finish: see cockpit_paint.py)
# The structure is the light grey of the photographs (CF-5 and F-5A(G)); panels, consoles and the coaming are black.
MATS = [
    ('ck_tub', (0.150, 0.164, 0.170), 0.62, 0.0, 'paint'),
    ('ck_dark', (0.016, 0.017, 0.018), 0.72, 0.0, 'paint'),
    ('ck_panel', (0.02, 0.02, 0.02), 0.58, 0.0, 'paint'),
    ('ck_console', (0.02, 0.02, 0.02), 0.58, 0.0, 'paint'),
    ('ck_seat', (0.052, 0.060, 0.056), 0.68, 0.0, 'paint'),
    ('ck_cushion', (0.050, 0.054, 0.034), 0.92, 0.0, 'cloth'),
    ('ck_yellow', (0.56, 0.33, 0.018), 0.52, 0.0, 'paint'),
    ('ck_metal', (0.27, 0.28, 0.285), 0.40, 0.6, 'metal'),
    ('ck_rubber', (0.0085, 0.0085, 0.009), 0.86, 0.0, 'rubber'),
    ('ck_white', (0.62, 0.61, 0.57), 0.50, 0.0, 'paint'),
    ('ck_fittings', (0.10, 0.10, 0.10), 0.62, 0.0, 'paint'),
    ('ck_bezel', (0.024, 0.027, 0.028), 0.60, 0.05, 'paint'),
    ('ck_glare_pad', (0.0125, 0.0135, 0.014), 0.90, 0.0, 'leather'),
    ('ck_webbing', (0.150, 0.140, 0.088), 0.90, 0.0, 'cloth'),
    ('ck_red', (0.34, 0.030, 0.018), 0.50, 0.0, 'paint'),
    ('ck_optic', (0.019, 0.062, 0.071), 0.14, 0.12, 'glass'),
    ('ck_rail', (0.082, 0.092, 0.098), 0.58, 0.0, 'paint'),          # canopy frame and windscreen arch, a shade darker
    ('ck_leather', (0.026, 0.026, 0.024), 0.70, 0.0, 'leather'),     # quilted wall pads
    ('ck_seal', (0.36, 0.33, 0.25), 0.80, 0.0, 'rubber'),            # sealant along the glass
    ('ck_olive', (0.062, 0.072, 0.044), 0.80, 0.0, 'cloth'),         # hoses, covers, canvas
]
(TUB, DARK, PANEL, CONSOLE, SEAT, CUSHION, YELLOW, METAL, RUBBER, WHITE, FITTINGS, BEZEL, PAD, WEBBING, RED, OPTIC, RAIL,
 LEATHER, SEAL, OLIVE) = range(len(MATS))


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


def mirror(md):
    """The same part on the left side."""
    return md.mirrored()


def toward(md, eye=EYE):
    """An open sheet, turned so that its painted side faces the pilot."""
    total = 0.0
    for f in md.faces:
        P = md.verts[list(f)]
        n = np.cross(P[1] - P[0], P[2] - P[0]) + (np.cross(P[2] - P[0], P[3] - P[0]) if len(f) > 3 else 0)
        c = eye - P.mean(0)
        total += float(np.dot(n, c)) / max(np.linalg.norm(c), 1e-6)
    return md if total >= 0 else md.flipped()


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


def rounded_box(center, size, radius, bevel=0.003, corners=None):
    """Cast or padded rectangular solid with radiused corners and rolled edges; small ones have cut corners."""
    length, width, height = size
    corners = corners or (2 if max(length, width) < 0.045 else 3)
    r = min(radius, length * 0.485, width * 0.485)
    b = min(bevel, height * 0.38, r * 0.7)
    rings = []
    for dz, inset in ((0, b), (b, 0), (height - b, 0), (height, b)):
        points = []
        for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            for a in np.linspace(i * math.pi / 2, (i + 1) * math.pi / 2, corners):
                points.append((center[0] + sx * (length / 2 - r) + (r - inset) * math.cos(a),
                               center[1] + sy * (width / 2 - r) + (r - inset) * math.sin(a), center[2] - height / 2 + dz))
        rings.append(points)
    return G.grid(rings, wrap=True, cap0=True, cap1=True)


def frame_at(normal, along=(1, 0, 0)):
    """Right-handed axes (along, across, normal) as rows."""
    n = np.asarray(normal, float) / np.linalg.norm(normal)
    a = np.asarray(along, float) - n * np.dot(along, n)
    if np.linalg.norm(a) < 1e-6:
        a = np.array([0, 1.0, 0]) - n * n[1]
    a /= np.linalg.norm(a)
    return np.array([a, np.cross(n, a), n])


def placed(md, at, normal, along=(1, 0, 0)):
    """A part modelled round the origin with +z out of the surface, put on a surface."""
    A = frame_at(normal, along)
    return md.transformed(lambda V: np.asarray(at, float) + V @ A)


def block(at, normal, size, r=0.004, bevel=0.002, along=(1, 0, 0), sink=0.001):
    """Rounded block on a surface: size = (along, across, height)."""
    return placed(rounded_box((0, 0, size[2] / 2 - sink), size, r, bevel), at, normal, along)


def screw(at, normal, r=0.0034, kind='dome'):
    """Fastener on a surface. dome: quarter-turn or screw in its cup; bolt: washer with a hexagonal nut."""
    if kind == 'bolt':
        md = G.revolve([(0, 1.60 * r), (0.30 * r, 1.40 * r)], (0, 0, 0), axis=(0, 0, 1), n=8, close0=False).set_mat(METAL)
        md.add(G.revolve([(0.2 * r, 1.04 * r), (1.15 * r, 0.88 * r)], (0, 0, 0), axis=(0, 0, 1), n=6, close0=False), METAL)
        return placed(md, at, normal)
    md = G.revolve([(0, 1.40 * r), (0.16 * r, 1.02 * r)], (0, 0, 0), axis=(0, 0, 1), n=7, close0=False, close1=False).set_mat(BEZEL)
    md.add(G.revolve([(0.16 * r, 1.02 * r), (0.44 * r, 0.66 * r)], (0, 0, 0), axis=(0, 0, 1), n=7, close0=False), METAL)
    return placed(md, at, normal)


def spots(centre, ring):
    """Points of a face to look at when asking whether it can be seen: middle and corners, on large faces one every 2 cm (long
    strips of wall and floor show in narrow gaps). Points are mathutils vectors."""
    out = [centre, *(centre.lerp(q, 0.93) for q in ring)]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        m = min(24, int(max((a - centre).length, (b - centre).length, (a - b).length) / 0.02))
        if m > 0:
            out += [centre + (a - centre) * (0.98 * i / (m + 1)) + (b - centre) * (0.98 * j / (m + 1)) for i in range(m + 2) for j in range(m + 2 - i)]
    return out


def open_view(tree, point, head):
    """Nothing painted stands between a point and the head. Sheets seen from behind do not count: the game does not draw them."""
    way = head - point
    left = way.length
    way.normalize()
    while True:
        hit, normal, _, far = tree.ray_cast(point, way, left)
        if hit is None:
            return True
        if normal.dot(way) > 0:
            return False
        point, left = hit + way * 1e-4, left - far - 1e-4
        if left <= 0:
            return True
