"""UH-60M detailed cockpit + cabin (the 'interior' root of uh60_cockpit.glb, CONTRACTS-SF.md §6.2.1).

Cockpit: CAAS glass instrument panel with four 6x8 in MFDs, glare shield with master warning panels, lower console
(2 CDUs, AFCS, ICS, lighting / IFF / stabilator panels), upper console (ENG EMER OFF T-handles, engine control and fuel
selector levers, rotor brake, system panels, circuit breakers), armoured crew seats, cyclics, collectives, pedals.
Cabin: see cabin.py. All in the G frame. Every mesh is tagged with a group (o['atlas']); finish.py gives the groups plain
materials and puts the sky light into their vertex colours. Panel legends come from label plates (plates.py -> cptex.py).
"""
import os
import math
from functools import lru_cache
import subprocess
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix
from lib import (new_mesh_obj, prim_cylinder, prim_tube, prim_box, prim_sphere, merge_parts, transform_verts,
                 half_profile, ring_from_half, loft_rings, join, prim_rbox, prim_torus, pchip)
import hull
import cplib
import plates
import crew
import cabin
import trim

HERE = os.path.dirname(os.path.abspath(__file__))
FLOOR_CP = 0.70      # cockpit floor
FLOOR_CB = 0.62      # cabin floor (door sill)
Y_PANEL = 3.51
SEAT_X = 0.54
SEAT_Y0, SEAT_ZP = 2.99, 1.13

# instrument panel frame: centre, right, up (tilted back), normal toward the crew
PANEL_TILT = math.radians(15)
P_O = Vector((0.0, Y_PANEL, 1.33))
P_R = Vector((1, 0, 0))
P_U = Vector((0, math.sin(PANEL_TILT), math.cos(PANEL_TILT)))
P_N = Vector((0, -math.cos(PANEL_TILT), math.sin(PANEL_TILT)))
P_V0, P_V1 = -0.13, 0.30
# UH-60M CAAS: four 8 x 6 in MFDs mounted LANDSCAPE in two pairs, a centre column between the pairs (ESIS, standby
# clock, load-access placard). screen_mfd_1..4: 1 = pilot outboard (right seat), 2 = pilot inboard, 3 = copilot
# inboard, 4 = copilot outboard.
MFD_X = (0.527, 0.253, -0.253, -0.527)
MFD_V = 0.172
BEZEL_W, BEZEL_H, BEZEL_D = 0.262, 0.214, 0.032
SCREEN_W, SCREEN_H = 0.2032, 0.1524        # 8 x 6 inch landscape glass

# lower console: sloped front section carrying the two CDUs, then the aft top (front -> aft) and the upper console
CON_T = Vector((0, 3.465, 1.200))          # top of the CDU section, just under the panel's lower edge
CON_F, CON_A, CON_W = Vector((0, 3.165, 0.985)), Vector((0, 2.52, 0.885)), 0.46
OVH_F, OVH_A, OVH_W = Vector((0, 3.16, 2.000)), Vector((0, 2.30, 1.938)), 0.36       # (passes under the cowling: trim.COWL)


SOFT = {'int_bolt': 80, 'int_hose': 50, 'int_helmet': 55, 'int_mask': 55, 'int_visor': 55, 'int_knob': 62, 'int_button': 62, 'int_switch': 62, 'int_cb': 62}      # small and many: rounded by their normals, half the vertices


class Acc:
    """Accumulates geometry per material key for one atlas group."""

    def __init__(self, group):
        self.group = group
        self.parts = {}

    def add(self, key, vf, keep=False, ctl=0):
        """keep=True: open surface whose authored winding is correct (normals must face the air for the light bake);
        closed parts get their normals recalculated outward. ctl: number of the moving control it belongs to (CONTROLS)."""
        self.parts.setdefault((key, keep, ctl), []).append(vf)

    def build(self, M, parent):
        out = {}
        for (key, keep, ctl), parts in self.parts.items():
            v, f = merge_parts(parts)
            o = new_mesh_obj(f'{self.group}_{key}{"_k" if keep else ""}{ctl or ""}', v, f, M[key], smooth=True, sharp_deg=SOFT.get(key, 38), recalc=not keep)
            o.parent = parent
            o['atlas'] = self.group
            if ctl:
                o['ctl'] = ctl
            elif key in out:
                o = join([out.pop(key), o], f'{self.group}_{key}')
            out[(key, ctl) if ctl else key] = o
        return list(out.values())


# controls that move with the flight controls (src/aircraft/uh60/model.js): own nodes of the cockpit GLB, hinged at these
# points (hinge_controls). One node holds what turns alike in both seats.
CONTROLS = {'ctl_cyclic_R': (SEAT_X, crew.CYC_Y, FLOOR_CP + 0.07), 'ctl_cyclic_L': (-SEAT_X, crew.CYC_Y, FLOOR_CP + 0.07),
            'ctl_collective': (0, *crew.COL_PIV), 'ctl_pedal_L': (0, crew.PED_Y + 0.10, FLOOR_CP + 0.09),
            'ctl_pedal_R': (0, crew.PED_Y + 0.10, FLOOR_CP + 0.09),
            # inner trim of the crew doors: the hinge of the door panels in the exterior file (build.merge_static)
            'ctl_door_R': (hull.fuse_halfwidth_at(3.55, 1.30), 3.55, 1.30), 'ctl_door_L': (-hull.fuse_halfwidth_at(3.55, 1.30), 3.55, 1.30)}


class Moving:
    """Accumulator view for the parts of one control."""

    def __init__(self, A, name):
        self.A, self.n = A, 1 + list(CONTROLS).index(name)

    def add(self, key, vf, keep=False):
        self.A.add(key, vf, keep, self.n)


def hinge_controls(parts):
    """parts: {number: object} of finish.prepare. Names the moving controls and puts their origins at the hinges."""
    for k, (name, piv) in enumerate(CONTROLS.items()):
        o = parts.pop(k + 1)
        o.name = o.data.name = name
        o.data.transform(Matrix.Translation(-Vector(piv)))
        o.location = piv


def panel_pt(u, v, w=0.0):
    return P_O + P_R * u + P_U * v + P_N * w


def inner_halfwidth(y, z, inset=0.035):
    return max(0.05, hull.fuse_halfwidth_at(y, z) - inset)


def oriented_box(center, right, up, normal, sx, sy, sz):
    c = Vector(center)
    verts = []
    for a in (-0.5, 0.5):
        for b in (-0.5, 0.5):
            for d in (-0.5, 0.5):
                verts.append(tuple(c + right * (a * sx) + up * (b * sy) + normal * (d * sz)))
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return verts, faces


def quad_uv(name, corners, uvs, mat, parent):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(c) for c in corners], [], [(0, 1, 2, 3)])
    me.update()
    uv = me.uv_layers.new(name='UVMap')
    for l in me.loops:
        uv.data[l.index].uv = uvs[l.vertex_index]
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    ob.parent = parent
    return ob


# ---------------------------------------------------------------------------------------------- shared shapes (lite too)
PANEL_HW = 0.685      # the UH-60M panel face is only as wide as the MFD row; outboard of it are the door frames


def panel_face_mesh(nu=16, nv=6, w=0.0):
    """Instrument panel background (as wide as the MFD row), clipped to the cockpit walls."""
    verts, faces = [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            u = PANEL_HW * (-1.0 + 2.0 * i / nu)
            v = P_V0 + (P_V1 - P_V0) * j / nv
            p = panel_pt(u, v, w)
            lim = inner_halfwidth(p.y, p.z, 0.045)
            p.x = max(-lim, min(lim, p.x))
            verts.append(tuple(p))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    return verts, faces


# outline of the glare-shield hood on the panel plane, bottom right corner to the middle: (u, v, depth toward the crew).
# A flat crown over the inboard displays, falling shoulders, and cheeks that come down beside the outboard ones.
HOOD = ((0.694, -0.020, 0.055), (0.702, 0.060, 0.085), (0.706, 0.150, 0.112), (0.699, 0.225, 0.136), (0.673, 0.281, 0.156),
        (0.625, 0.307, 0.171), (0.560, 0.317, 0.183), (0.480, 0.324, 0.193), (0.380, 0.338, 0.201), (0.280, 0.350, 0.206),
        (0.140, 0.357, 0.208), (0.0, 0.359, 0.209))
HOOD_D = Vector((0, -math.cos(math.radians(5)), math.sin(math.radians(5))))


def hood_path(n):
    """n points along the whole hood outline (right bottom, over the top, left bottom): u, v, depth, outward normal."""
    P_ = np.array(HOOD + tuple((-u, v, d) for u, v, d in HOOD[-2::-1]))
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P_[:, :2], axis=0).T))])
    t = np.linspace(0, s[-1], n)
    u, v, d = (pchip(s, P_[:, k], t) for k in range(3))
    tu, tv = np.gradient(u), np.gradient(v)
    L = np.hypot(tu, tv)
    return [(u[k], v[k], d[k], tv[k] / L[k], -tu[k] / L[k]) for k in range(n)]


def glareshield_mesh(n=41, lite=False):
    """Padded glare-shield hood: one soft lip that follows HOOD and runs forward over the panel box."""
    rings = []
    for u, v, D, nu, nv in hood_path(15 if lite else n):
        if lite:
            sec = ((-0.10, 0.000), (D - 0.020, 0.000), (D, 0.013), (D - 0.020, 0.034), (0.0, 0.036), (-0.10, 0.020))
        else:                                   # a roll of 40 mm at the lip, thinner behind it, then the deck
            roll = [(D - 0.020 + 0.0205 * math.cos(t), 0.0165 + 0.0205 * math.sin(t)) for t in np.radians(np.linspace(-118, 104, 10))]
            sec = [(-0.10, 0.004), (D - 0.052, 0.004), *roll, (D - 0.050, 0.0335), (0.0, 0.036), (-0.10, 0.020)]
        ring = []
        for a, b in sec:
            p = panel_pt(u + nu * b, v + nv * b, 0.0) + HOOD_D * a
            lim = inner_halfwidth(p.y, p.z, 0.05)
            p.x = max(-lim, min(lim, p.x))
            ring.append(tuple(p))
        rings.append(np.array(ring))
    return loft_rings(rings, cap_start='fan', cap_end='fan', closed=True)


def hood_ribs(A):
    """Under the hood: stiffening beads from the panel to the lip, the seam of the padding, two lights in their boxes."""
    path = hood_path(121)
    for t in (0.20, 0.30, 0.41, 0.59, 0.70, 0.80):
        u, v, D, nu, nv = path[int(t * 120)]
        r = Vector((nv, -nu * P_U.y, -nu * P_U.z))                      # along the outline
        o = P_R * nu + P_U * nv
        line = [panel_pt(u, v) + HOOD_D * a - o * (-0.003) for a in np.linspace(0.004, D - 0.046, 4)]
        A.add('int_glarepad', trim.sweep(line, [-o] * 4, [(-0.011, 0), (-0.007, 0.007), (0.007, 0.007), (0.011, 0)]))
    for s in (-1, 1):
        c = panel_pt(s * 0.415, 0.3105, 0.052)
        A.add('int_black', prim_rbox((0.105, 0.022, 0.040), tuple(c), r=0.004, n=2, axes=(P_R, P_U, P_N)))
        for o in (-0.030, 0.0, 0.030):
            A.add('int_part', prim_rbox((0.024, 0.004, 0.032), tuple(c - P_U * 0.012 + P_R * o), r=0.0015, n=1, axes=(P_R, P_U, P_N)))
        A.add('int_yellow', prim_rbox((0.016, 0.006, 0.010), tuple(c + P_N * 0.020 - P_U * 0.004), r=0.002, n=1, axes=(P_R, P_U, P_N)))


def bolster(A):
    """Padded roll along the lower edge of the panel, bent up at the two ends, with its fasteners."""
    w = PANEL_HW - 0.012
    line = [(-w - 0.004, P_V0 + 0.085), (-w - 0.002, P_V0 + 0.035), (-w + 0.018, P_V0 + 0.006), (-w + 0.055, P_V0 - 0.004)]
    line = line + [(u, P_V0 - 0.004) for u in np.linspace(-0.5, 0.5, 9)] + [(-u, v) for u, v in line[::-1]]
    pts = [panel_pt(u, v, 0.004) for u, v in line]
    A.add('int_glarepad', prim_tube([tuple(p) for p in pts], [0.012] + [0.0185] * (len(pts) - 2) + [0.012], n=12))
    A.add('int_seal', prim_tube([tuple(p + P_U * 0.0165 + P_N * 0.006) for p in pts[3:-3]], 0.0035, n=6))


def dash_deck():
    """Dull deck from the hood forward to the sill of the windscreen, just under the panes, with its two side skirts."""
    path = sorted((u, panel_pt(u, v + 0.018, 0).z) for u, v, *_ in hood_path(61) if v > 0.12)
    ux, uz = np.array([p[0] for p in path]), np.array([p[1] for p in path])
    xs = np.linspace(-0.70, 0.70, 17)
    rows = []
    for y in np.linspace(3.62, 3.98, 8):
        rows.append(np.array([(x, y, min(float(np.interp(x, ux, uz)) - 0.006, float(hull.windscreen_z(x, y)) - 0.052)) for x in xs]))
    v, f = loft_rings(rows, closed=False)
    parts = [(v, [ff[::-1] for ff in f])]
    for k, sgn in ((0, -1), (-1, 1)):
        top = [tuple(r[k]) for r in rows]
        low = [(x + sgn * 0.004, y, min(z, max(1.20, z - 0.45 + 0.9 * max(0, y - 3.70)))) for x, y, z in top]
        m = len(top)
        fs = [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)]
        parts.append((top + low, fs if sgn < 0 else [q[::-1] for q in fs]))
    return merge_parts(parts)


def console_frame():
    """Lower console top frame: origin at the aft-left corner, R = +x, U = forward along the top, N = up normal."""
    U = (CON_F - CON_A).normalized()
    R = Vector((1, 0, 0))
    N = R.cross(U).normalized()
    if N.z < 0:
        N = -N
    return CON_A - R * (CON_W / 2), R, U, N, (CON_F - CON_A).length


def cdu_frame():
    """Sloped front section of the lower console (the CDUs): origin bottom-left, U up the slope (forward)."""
    U = (CON_T - CON_F).normalized()
    R = Vector((1, 0, 0))
    N = R.cross(U).normalized()
    return CON_F - R * (CON_W / 2), R, U, N, (CON_T - CON_F).length


def console_block():
    """Closed console body: aft top, sloped CDU face, sides down to the floor."""
    o, R, U, N, L = console_frame()
    hw = CON_W / 2
    prof = [(CON_A.y, CON_A.z), (CON_F.y, CON_F.z), (CON_T.y, CON_T.z), (CON_T.y + 0.02, FLOOR_CP), (CON_A.y, FLOOR_CP)]
    verts = [(-hw, y, z) for y, z in prof] + [(hw, y, z) for y, z in prof]
    n = len(prof)
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        i1 = (i + 1) % n
        faces.append((i, n + i, n + i1, i1))
    return verts, faces


def overhead_frame():
    """Upper console underside, read by a pilot looking up-forward: legends have their top toward the aft end.
    Origin at the front-left corner, R = +x, U = aft along the underside, N = down (toward the crew)."""
    U = (OVH_A - OVH_F).normalized()
    R = Vector((1, 0, 0))
    N = R.cross(U).normalized()
    o = OVH_F - R * (OVH_W / 2)
    return o, R, U, N, (OVH_F - OVH_A).length


def overhead_block():
    """The box above the panels, up into the roof lining."""
    rings = []
    for y in np.linspace(OVH_F.y, OVH_A.y, 9):
        z = OVH_F.z + (OVH_A.z - OVH_F.z) * (y - OVH_F.y) / (OVH_A.y - OVH_F.y)
        top = max(z + 0.012, trim.lining_z(OVH_W / 2, y) + 0.012)
        w = OVH_W / 2
        rings.append(np.array([(-w, y, z), (w, y, z), (w, y, top), (-w, y, top)]))
    return loft_rings(rings, cap_start='ngon', cap_end='ngon', closed=True)


# ---------------------------------------------------------------------------------------------- instrument panel
def build_panel(M, P, A, parent):
    objs = []
    A.add('int_panelpaint', panel_face_mesh(), keep=True)
    # panel box behind the face (seen from above between the glare shield and the windshield, and from below)
    v, f = panel_face_mesh(8, 2, -0.16)
    A.add('int_structure', (v, [ff[::-1] for ff in f]), keep=True)
    bot = []
    for u in np.linspace(-PANEL_HW, PANEL_HW, 9):
        p0 = panel_pt(u, P_V0, 0.0)
        p1 = panel_pt(u, P_V0, -0.16)
        lim = inner_halfwidth(p0.y, p0.z, 0.05)
        p0.x = p1.x = max(-lim, min(lim, u))
        bot.append(np.array([tuple(p0), tuple(p1)]))
    v, f = loft_rings(bot, closed=False)
    A.add('int_structure', (v, f))
    for sgn in (-1, 1):            # side closeouts of the panel box
        q = [panel_pt(sgn * PANEL_HW, P_V0, 0), panel_pt(sgn * PANEL_HW, P_V1, 0), panel_pt(sgn * PANEL_HW, P_V1, -0.16),
             panel_pt(sgn * PANEL_HW, P_V0, -0.16)]
        A.add('int_structure', ([tuple(p) for p in q], [(0, 1, 2, 3) if sgn > 0 else (3, 2, 1, 0)]), keep=True)
    A.add('int_glarepad', glareshield_mesh())
    hood_ribs(A)
    bolster(A)
    A.add('int_glarepad', dash_deck(), keep=True)
    R, U, N = P_R, P_U, P_N

    def pplate(name, u0, v0, w, h, **kw):
        return P.plate(A, name, panel_pt(u0, v0, 0.0), R, U, N, w, h, **kw)

    # ---- four landscape MFDs: case, bezel plate (keys on all four sides), glass, screen quad
    for i, x in enumerate(MFD_X):
        cv, cf = oriented_box(panel_pt(x, MFD_V, BEZEL_D / 2), R, U, N, BEZEL_W - 0.004, BEZEL_H - 0.004, BEZEL_D)
        A.add('int_bezelbody', (cv, [f_ for f_ in cf if f_ not in ((1, 5, 7, 3), (0, 2, 6, 4))]))
        cx, cy = BEZEL_W / 2, BEZEL_H / 2 + 0.003
        sx0, sx1 = cx - SCREEN_W / 2, cx + SCREEN_W / 2
        sy0, sy1 = cy - SCREEN_H / 2, cy + SCREEN_H / 2
        bz = P.plate(A, f'mfd{i + 1}', panel_pt(x - BEZEL_W / 2, MFD_V - BEZEL_H / 2, BEZEL_D - 0.002), R, U, N,
                     BEZEL_W, BEZEL_H, bg='#50565a', thick=0.003, screws=False, edgewear=34.0, mottle=4.0,
                     hole=(sx0 + 0.0015, sy0 + 0.0015, sx1 - 0.0015, sy1 - 0.0015))
        bz.box(sx0 - 0.003, sy0 - 0.003, sx1 + 0.003, sy1 + 0.003, fill='#0a0b0c', ol='#1c1d1f', w=0.0015, r=0.002)
        bz.box(sx0, sy0, sx1, sy1, fill='#07080a')
        # keys: 5 per side, 3 + 3 along the top and the bottom (tall narrow keys), tick marks toward the glass
        for k in range(5):
            yy = sy0 + (k + 0.5) * SCREEN_H / 5
            for xx, dx in ((sx0 - 0.0135, 0.008), (sx1 + 0.0135, -0.008)):
                bz.add('int_button', cplib.bezel_key(0.0135, 0.0115, 0.005), xx, yy, 0.001)
                bz.line([(xx + dx * 0.95, yy), (xx + dx * 1.3, yy)], c='#eeeee6', w=0.0010)
        for grp in (0, 1):
            for k in range(3):
                xx = (sx0 + 0.022 + k * 0.019) if grp == 0 else (sx1 - 0.022 - (2 - k) * 0.019)
                for yy in (sy1 + 0.0125, sy0 - 0.0125):
                    bz.add('int_button', cplib.bezel_key(0.012, 0.0145, 0.005), xx, yy, 0.001)
        for a_ in (0.0060, BEZEL_W - 0.0060):
            for b_ in (0.0060, BEZEL_H - 0.0060):
                bz.add('int_bolt', cplib.screw(0.0026), a_, b_, 0.001)
        # brightness rocker and day/night label in the middle of the bottom edge, light sensor in the top middle
        bz.add('int_button', cplib.rocker(0.018, 0.010, 0.005), cx, sy0 - 0.0125, 0.001)
        bz.text(cx - 0.020, sy0 - 0.0125, 'DIM', 0.0021)
        bz.text(cx + 0.020, sy0 - 0.0125, 'BRT', 0.0021)
        bz.circle(cx, sy1 + 0.0125, 0.0025, fill='#0b0b0c', ol='#5a5a5a')
        z = BEZEL_D + 0.0013
        o0 = (x - BEZEL_W / 2, MFD_V - BEZEL_H / 2)
        c = [panel_pt(o0[0] + sx0, o0[1] + sy0, z), panel_pt(o0[0] + sx1, o0[1] + sy0, z),
             panel_pt(o0[0] + sx1, o0[1] + sy1, z), panel_pt(o0[0] + sx0, o0[1] + sy1, z)]
        # avionics CanvasTextures keep flipY = true -> after the glTF v flip the top edge must have Blender v = 0
        objs.append(quad_uv(f'screen_mfd_{i + 1}', c, [(0, 1), (1, 1), (1, 0), (0, 0)], M['screen'], parent))
        # glass frame lip (the glass reads as recessed)
        for (a0, b0, a1, b1) in ((sx0 - 0.004, sy0 - 0.004, sx1 + 0.004, sy0), (sx0 - 0.004, sy1, sx1 + 0.004, sy1 + 0.004),
                                 (sx0 - 0.004, sy0, sx0, sy1), (sx1, sy0, sx1 + 0.004, sy1)):
            A.add('int_bezelbody', oriented_box(panel_pt(o0[0] + (a0 + a1) / 2, o0[1] + (b0 + b1) / 2, BEZEL_D + 0.003), R, U, N,
                                                a1 - a0, b1 - b0, 0.004))

    # ---- centre column between the pairs: load-access placard, ESIS standby display, standby clock, cursor knob
    cw = 2 * (MFD_X[1] - BEZEL_W / 2) - 0.012
    cu0 = -cw / 2
    pc = pplate('ctr', cu0, 0.005, cw, 0.29, bg='#26292c', screws=True)
    pc.box(0.012, 0.150, 0.080, 0.262, fill='#1a1b1d', ol='#c9c9bd', w=0.0008)
    pc.text(0.046, 0.254, 'LOAD ACCESS', 0.0033, c='#dcdcd0')
    for r in range(11):
        yy = 0.243 - r * 0.0085
        pc.line([(0.014, yy + 0.004), (0.078, yy + 0.004)], c='#a9a99f', w=0.0004)
        pc.text(0.020, yy, str(r + 1), 0.0024, c='#dcdcd0', f='r')
        pc.text(0.050, yy, ('COM 1 COMSEC', 'COM 2 COMSEC', 'COM 3 COMSEC', 'COM 4', 'COM 5', 'IFF', 'EGI', 'SPARE', 'DTS', 'MAP', 'SPARE')[r],
                0.0022, c='#dcdcd0', f='r')
    # ESIS: raised case + square display (unpowered attitude picture, dim)
    es_u, es_v = cw / 2 + 0.018, 0.225
    A.add('int_bezelbody', oriented_box(panel_pt(cu0 + es_u, es_v, 0.022), R, U, N, 0.092, 0.092, 0.044))
    pe = P.plate(A, 'esis', panel_pt(cu0 + es_u - 0.046, es_v - 0.046, 0.044), R, U, N, 0.092, 0.092, bg='#3c4144', thick=0.002, screws=False, edgewear=24.0)
    pe.box(0.012, 0.014, 0.080, 0.082, fill='#07080a', ol='#1a1a1a', r=0.002)
    pe.box(0.016, 0.050, 0.076, 0.078, fill='#1f4f86')
    pe.box(0.016, 0.018, 0.076, 0.050, fill='#6b4526')
    pe.line([(0.030, 0.050), (0.062, 0.050)], c='#f0f0e6', w=0.0012)
    pe.line([(0.046, 0.040), (0.046, 0.060)], c='#e8c040', w=0.0010)
    pe.knob(0.012, 0.007, None, r=0.0045, h=0.009, scale=False)
    pe.knob(0.080, 0.007, None, r=0.0045, h=0.009, scale=False)
    pc.text(es_u, 0.279, 'MAIN CAL', 0.0024)
    # standby clock (round, dark face)
    ck_u, ck_v = es_u, 0.118
    A.add('int_bezelbody', cplib.place(prim_cylinder(0.036, 0.036, 0.022, n=24), cplib.frame(panel_pt(cu0 + ck_u, ck_v, 0.0), R, U, N)))
    pk = P.plate(A, 'clock', panel_pt(cu0 + ck_u - 0.032, ck_v - 0.032, 0.022), R, U, N, 0.064, 0.064, bg='#0d0d0e', thick=0.001,
                 screws=False, border=False)
    pk.circle(0.032, 0.032, 0.030, fill='#0b0b0b', ol='#707070', w=0.001)
    pk.scale(0.032, 0.032, 0.024, 0.029, n=12, a0=0, a1=330, labels=['12', '', '', '3', '', '', '6', '', '', '9', '', ''], lh=0.0036)
    pk.line([(0.032, 0.032), (0.032, 0.052)], c='#e8e8e0', w=0.0012)
    pk.line([(0.032, 0.032), (0.046, 0.028)], c='#e8e8e0', w=0.0015)
    pc.text(ck_u, 0.074, 'ETL', 0.0026)
    pc.knob(ck_u + 0.038, 0.090, None, r=0.004, h=0.008, scale=False)
    # cursor control dome at the bottom of the column
    pc.add('int_knob', prim_sphere(0.012, n=14, m=8, center=(0, 0, 0.002), scale=(1, 1, 0.7)), cw / 2, 0.035, 0.0)
    pc.circle(cw / 2, 0.035, 0.016, fill=None, ol='#8a8a80', w=0.0008)
    pc.text(cw / 2, 0.013, 'CURSOR', 0.0024)

    # ---- control strips under the MFD pairs
    for side, s in (('pilot', 1), ('copilot', -1)):
        xo, xi = (MFD_X[0], MFD_X[1]) if s > 0 else (MFD_X[3], MFD_X[2])
        # outboard strip: display select keys
        u0 = xo - BEZEL_W / 2 if s > 0 else xo - BEZEL_W / 2
        so = pplate(f'dsel_{side}', xo - BEZEL_W / 2, -0.035, BEZEL_W, 0.058, bg='#1f2225')
        for k, lab in enumerate(('PFD', 'NAV', 'ENG', 'FUEL', 'SYS')):
            uu = (0.030 + k * 0.024) if s < 0 else (BEZEL_W - 0.126 + k * 0.024)
            so.button(uu, 0.030, 0.020, 0.018, legend=lab, lc='#eeeee4')
        so.text(BEZEL_W / 2 + (0.064 if s < 0 else -0.064), 0.030, 'DISPLAY\nSELECT', 0.0044)
        # inboard strip: flight director / navigation control panel (two concentric knobs, readout windows, 5 knobs)
        dc = pplate(f'dcp_{side}', xi - BEZEL_W / 2, -0.080, BEZEL_W, 0.104, bg='#1f2225')
        for k, lab in enumerate(('HDG', 'CRS')):
            dc.knob(0.024, 0.074 - k * 0.036, None, r=0.0075, h=0.012, style='concentric', scale=False)
            dc.text(0.024, 0.0585 - k * 0.036, lab, 0.0036)
        for r in range(2):
            for c_ in range(3):
                u_ = 0.058 + c_ * 0.066
                dc.box(u_, 0.060 - r * 0.028, u_ + 0.058, 0.082 - r * 0.028, fill='#060907', ol='#3a3e40', r=0.001)
                dc.text(u_ + 0.029, 0.071 - r * 0.028, ('263', '240', '1500', '121.50', '243.00', '1200')[r * 3 + c_], 0.0088,
                        f='d', c='#7fd08a')
        for k in range(5):
            dc.knob(0.078 + k * 0.040, 0.019, None, r=0.0068, h=0.012, scale=False)
            dc.text(0.078 + k * 0.040, 0.0052, 'PUSH', 0.0032)
        # master warning panel hanging under the glare-shield lip at the outboard corner, turned toward the pilot
        T = panel_pt(s * 0.66, P_V1, 0)
        yaw = math.radians(-s * 16)
        mR = Vector((math.cos(yaw), math.sin(yaw), 0))
        mN = Vector((0, -1, 0.10))
        mN = (mN - mR * mN.dot(mR)).normalized()
        mU = mN.cross(mR).normalized() * -1
        if mU.z < 0:
            mU = -mU
        o = Vector((s * 0.655, T.y - 0.160, T.z - 0.006)) - mR * 0.075
        box = oriented_box(o + mR * 0.075 + mU * 0.024 - mN * 0.03, mR, mU, mN, 0.15, 0.048, 0.06)
        A.add('int_bezelbody', box)
        mw = P.plate(A, f'mwp_{side}', o, mR, mU, mN, 0.15, 0.048, bg='#1c1d1f', thick=0.002, screws=False, edgewear=20.0)
        for k, (lab, c) in enumerate((('MASTER\nCAUTION', '#b8902a'), ('FIRE', '#b03a2a'), ('LOW\nROTOR', '#b03a2a'), ('ENG\nOUT', '#b8902a'))):
            mw.annunciator(0.021 + k * 0.036, 0.024, lab, w=0.032, h=0.034, c=c)
    # small placards on the lower panel edge (copilot side: secure-radio note; pilot side: ICS)
    pm = pplate('plac_l', -0.33, -0.125, 0.16, 0.030, bg='#1d1e20', screws=False, border=True)
    pm.text(0.08, 0.019, 'NON-SECURE RADIOS WILL BE MONITORED', 0.0023, c='#dcdcd0', f='r')
    pm.text(0.08, 0.009, 'WHEN USING ANY SECURE RADIO', 0.0023, c='#dcdcd0', f='r')
    pr = pplate('plac_r', 0.17, -0.125, 0.16, 0.030, bg='#1d1e20', screws=False, border=True)
    pr.text(0.08, 0.019, 'ICS CONF  1  2  3  4', 0.0026, c='#dcdcd0', f='r')
    # standby magnetic compass on the windshield centre post
    top = Vector((0, float(hull.windscreen_y(0, 2.030)) - 0.048, 2.026))
    c = Vector((0, top.y + 0.052, 1.948))
    A.add('int_black', prim_rbox((0.062, 0.050, 0.056), tuple(c), r=0.013, n=3))
    A.add('int_part', prim_rbox((0.050, 0.004, 0.034), tuple(c - Vector((0, 0.0255, -0.002))), r=0.0018, n=1))
    A.add('int_paper', prim_box((0.040, 0.001, 0.016), center=tuple(c - Vector((0, 0.0278, -0.003)))))
    for k in range(5):
        A.add('int_hole', prim_box((0.0016, 0.001, 0.005 if k % 2 else 0.009), center=tuple(c + Vector((-0.014 + k * 0.007, -0.0285, 0.003)))))
    A.add('int_hole', prim_box((0.0012, 0.0012, 0.018), center=tuple(c + Vector((0, -0.0292, 0.003)))))
    A.add('int_part', prim_rbox((0.044, 0.030, 0.010), tuple(top), r=0.003, n=1))          # hung from the header
    A.add('int_part', prim_tube([tuple(c + Vector((0, 0.004, 0.024))), tuple(c + Vector((0, -0.004, 0.044))), tuple(top)], 0.0075, n=8))
    return objs


# ---------------------------------------------------------------------------------------------- lower console
def cushion(c, w, d, h, n=22, m=12):
    """Stuffed leather pad: full in the middle, pinched along the seam, a few folds toward the corners."""
    rings = []
    for j in range(m + 1):
        b = -math.radians(76) + math.radians(152) * j / m
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            q = (abs(ca) ** 3.4 + abs(sa) ** 3.4) ** (-1 / 3.4)
            r = max(0.0, math.cos(b)) ** 0.42
            fold = 1 + 0.012 * math.cos(11 * a) * math.cos(b)
            ring.append((c[0] + w / 2 * ca * q * r * fold, c[1] + d / 2 * sa * q * r * fold, c[2] + h / 2 * math.sin(b) * (1 - 0.16 * (ca * sa * 2) ** 2)))
        rings.append(np.array(ring))
    return loft_rings(rings, cap_start='ngon', cap_end='ngon')


def build_console(M, P, A):
    A.add('int_structure', console_block())
    # --- sloped front: two CDUs rolled toward their pilots, emergency switch strip between them
    o, R, U, N, L = cdu_frame()
    for k, s in enumerate((-1, 1)):
        roll = math.radians(s * 11)
        Rr = (Matrix.Rotation(roll, 3, U) @ R).normalized()
        Nr = Rr.cross(U).normalized()
        w, h = 0.172, 0.305
        c0 = CON_F + (CON_T - CON_F) * 0.5 + Vector((s * 0.128, 0, 0))
        base = c0 - Rr * (w / 2) - U * (h / 2) + Nr * 0.035
        A.add('int_bezelbody', oriented_box(c0 + Nr * 0.017, Rr, U, Nr, w - 0.004, h - 0.004, 0.036))
        cd = P.plate(A, f'cdu_{k}', base, Rr, U, Nr, w, h, bg='#25282b', thick=0.003, screws=False, edgewear=22.0)
        cd.box(0.034, 0.212, w - 0.034, 0.292, fill='#04130a', ol='#5b6165', w=0.0016, r=0.002)
        for r, line in enumerate(('  FLT PLAN     1/2', 'KNGZ          24', 'ALMDA   263  1.8', 'SFO  VOR  115.8', '', 'EXEC      RTE>')):
            cd.text(0.038, 0.284 - r * 0.0125, line, 0.0048, f='c', c='#6fdc7c', a='lm')
        for r in range(6):
            yy = 0.283 - r * 0.0125
            for xx in (0.017, w - 0.017):
                cd.button(xx, yy, 0.014, 0.0085, legend='-', lc='#e6e6dc')
        rows = (['IDX', 'FPLN', 'DIR', 'PERF', 'MARK'], ['NAV', 'COM', 'IFF', 'MSG', 'MENU'], list('ABCDEF'), list('GHIJKL'),
                list('MNOPQR'), list('STUVWX'), ['Y', 'Z', '-', '/', 'SP', 'CLR'], list('123456'), list('789.0') + ['+/-'])
        for r, keys in enumerate(rows):
            n = len(keys)
            for c_, kname in enumerate(keys):
                xx = 0.012 + (c_ + 0.5) * (w - 0.024) / n
                yy = 0.192 - r * 0.0205
                cd.button(xx, yy, (w - 0.024) / n - 0.0050, 0.0135, legend=kname, lc='#f0f0e6')
        for a_ in (0.0055, w - 0.0055):
            for b_ in (0.0055, 0.10, 0.20, h - 0.0055):
                cd.add('int_bolt', cplib.screw(0.0024), a_, b_, 0.003)
        for k_ in range(7):                                     # the row of small knobs along the lower edge
            q_ = c0 - U * (h / 2 + 0.012) + Rr * ((k_ - 3) * 0.0235) + Nr * 0.020
            A.add('int_knob', cplib.place(cplib.knob(0.0068, 0.013), cplib.frame(q_, Rr, U, Nr)))
        cd.text(w / 2, 0.006, 'CDU ' + ('CPLT' if s < 0 else 'PLT'), 0.0024)
    em = P.plate(A, 'emer', o + R * (CON_W / 2 - 0.036) + U * 0.02 + N * 0.001, R, U, N, 0.072, L - 0.04, bg='#26282b', thick=0.003)
    em.text(0.036, L - 0.052, 'FMS-2', 0.0026)
    for k, (lab, g) in enumerate((('FMS-1', False), ('EGI', False), ('EMER\nCONTROL', True), ('ZEROIZE', True), ('BACKUP', False))):
        em.toggle(0.036, L - 0.085 - k * 0.052, lab if '\n' not in lab else None, pos=('ON', 'OFF'), guard=g)
        if '\n' in lab:
            em.text(0.036, L - 0.066 - k * 0.052, lab.replace('\n', ' '), 0.0022)
    # --- aft top: palm rests behind the CDUs, stabilator / AFCS / switch panels, parking brake, accumulator gauge
    o, R, U, N, L = console_frame()
    for s in (-1, 1):
        pr_c = CON_F + Vector((s * 0.160, -0.09, 0.055))
        A.add('int_palmrest', cushion(pr_c, 0.168, 0.150, 0.082))
        A.add('int_part', prim_box((0.150, 0.130, 0.020), center=tuple(pr_c - Vector((0, 0, 0.045)))))

    def cplate(name, v0, u0, w, h, **kw):
        return P.plate(A, name, o + R * u0 + U * v0 + N * 0.0005, R, U, N, w, h, **kw)

    Wc = 0.21
    u0 = CON_W / 2 - Wc / 2
    v = L - 0.015
    h = 0.075
    v -= h
    st = cplate('stab', v, u0, Wc, h)
    st.text(0.052, h - 0.008, 'STABILATOR', 0.0027)
    st.toggle(0.035, 0.030, 'MAN SLEW', pos=('UP', 'DOWN'))
    st.button(0.095, 0.034, 0.016, 0.016, label='TEST', key='int_red')
    st.text(0.160, h - 0.008, 'CONTROL', 0.0027)
    st.button(0.160, 0.034, 0.036, 0.022, legend='AUTO\nCONTROL')
    h = 0.100
    v -= h + 0.004
    af = cplate('afcs', v, u0, Wc, h)
    af.text(Wc / 2, h - 0.008, 'AUTO FLIGHT CONTROL', 0.0028)
    for k, lab in enumerate(('SAS 1', 'SAS 2', 'TRIM', 'FPS')):
        af.button(0.030 + k * 0.050, 0.064, 0.034, 0.020, legend=lab)
    for k, lab in enumerate(('SAS/BOOST', '', 'FAILURE\nRESET', '')):
        af.button(0.030 + k * 0.050, 0.026, 0.034, 0.020, legend=lab)
    h = 0.080
    v -= h + 0.004
    sw = cplate('misc', v, u0, Wc, h)
    for k, (lab, pos) in enumerate((('COIL 1', ('', 'OFF')), ('RADALT', ('ON', 'OFF')), ('IFF', ('NORM', 'HOLD')), ('COIL 2', ('', 'OFF')))):
        sw.toggle(0.028 + k * 0.051, 0.036, lab, pos=pos)
    sw.text(0.130, 0.006, 'M4 HOLD', 0.0022)
    h = 0.070
    v -= h + 0.004
    pb = cplate('pbrake', v, u0, Wc, h)
    pb.add('int_black', cplib.t_handle(0.085, 0.022, 0.03), Wc / 2, 0.040, 0.0)
    pb.box(Wc / 2 - 0.046, 0.052, Wc / 2 + 0.046, 0.066, fill='#1a1b1d', ol='#c9c9bd')
    pb.text(Wc / 2, 0.059, 'PARKING BRAKE', 0.0040, c='#e6e6da')
    # side plates either side of the centre stack: audio / lighting / IFF panels on Dzus rails + accumulator gauge (aft left)
    ws_ = CON_W / 2 - Wc / 2 - 0.018
    Ls = L - 0.20
    for s in (-1, 1):
        us = 0.012 if s < 0 else CON_W / 2 + Wc / 2 + 0.006
        A.add('int_socket', oriented_box(o + R * (us + ws_ / 2) + U * (0.012 + Ls / 2) + N * 0.0002, R, U, N, ws_ + 0.004, Ls + 0.004, 0.0004))
        v1 = 0.012 + Ls
        for k, (h, what) in enumerate((((0.092, 'ICS'), (0.104, 'AUDIO'), (0.100, 'LIGHTS')) if s > 0 else ((0.092, 'ICS'), (0.104, 'IFF'), (0.100, None)))):
            v1 -= h + 0.003
            if v1 < 0.010:
                break
            sp = cplate(f'side_{"l" if s < 0 else "r"}{k}', v1, us, ws_, h, thick=0.003, screws=False, edgewear=16.0)
            for j in range(2 if h < 0.05 else 3):
                for uu in (0.0055, ws_ - 0.0055):
                    sp.add('int_bolt', cplib.dzus(0.0032), uu, 0.010 + j * (h - 0.020) / 2, 0.003)
            if what is None:
                continue
            sp.text(ws_ / 2, h - 0.0070, what, 0.0030)
            if what == 'ICS':
                for j, lab in enumerate(('1', '2', '3', '4')):
                    sp.toggle(0.018 + j * (ws_ - 0.036) / 3, h - 0.032, None, pos=(lab, None))
                sp.knob(0.026, 0.027, 'VOL', r=0.0088, h=0.016)
                sp.knob(ws_ - 0.026, 0.027, 'SEL', r=0.0088, h=0.016)
            elif what == 'AUDIO':
                for r_ in range(2):
                    for j in range(3):
                        sp.knob(0.020 + j * (ws_ - 0.040) / 2, h - 0.034 - r_ * 0.040, ('FM1', 'UHF', 'VHF', 'FM2', 'HF', 'NAV')[r_ * 3 + j], r=0.0068, h=0.014, scale=False, lab_dy=-0.0135)
            elif what == 'IFF':
                sp.box(0.016, h - 0.036, ws_ - 0.016, h - 0.016, fill='#04130a', ol='#5b6165', w=0.0012)
                sp.text(ws_ / 2, h - 0.026, '1200   M3', 0.0070, f='c', c='#6fdc7c')
                for j in range(3):
                    sp.knob(0.020 + j * (ws_ - 0.040) / 2, 0.036, ('MASTER', 'CODE', 'M4')[j], r=0.0078, h=0.015, lab_dy=-0.019)
            else:
                for j in range(3):
                    sp.knob(0.020 + j * (ws_ - 0.040) / 2, h - 0.036, ('PANEL', 'FLOOD', 'CONSOLE')[j], r=0.0072, h=0.014, lab_dy=-0.0165)
                for j in range(3):
                    sp.toggle(0.020 + j * (ws_ - 0.040) / 2, 0.026, ('NVG', 'DOME', 'MAP')[j], pos=('ON', None))
    # rims of the console: the rails the panels are screwed to
    for s in (-1, 1):
        for p0, p1, nn in ((CON_A, CON_F, N), (CON_F, CON_T, cdu_frame()[3])):
            q0, q1 = p0 + P_R * (s * (CON_W / 2 - 0.004)), p1 + P_R * (s * (CON_W / 2 - 0.004))
            A.add('int_trim', trim.sweep([q0, q1], [nn, nn], [(-0.006, -0.004), (-0.006, 0.0045), (0.006, 0.0045), (0.006, -0.004)]))
            m_ = int((q1 - q0).length / 0.055)
            trim.fasteners(A, [q0.lerp(q1, (j + 0.5) / m_) + nn * 0.0045 for j in range(m_)], [nn] * m_, 0.0030)
        for zz in (0.36, 0.62):                                  # stiffening beads down the side wall
            y0, y1 = CON_A.y + 0.05, CON_F.y - 0.02
            z_ = FLOOR_CP + zz * 0.24
            A.add('int_trim', trim.sweep([Vector((s * CON_W / 2, y0, z_)), Vector((s * CON_W / 2, y1, z_))], [Vector((s, 0, 0))] * 2, [(-0.010, 0), (-0.006, 0.006), (0.006, 0.006), (0.010, 0)]))
    gg = cplate('gauge', L - 0.20 + 0.012 - 0.305, 0.0125, 0.10, 0.096, bg='#1e1f21', thick=0.0034, screws=False, border=False)
    gg.add('int_bezelbody', prim_cylinder(0.030, 0.030, 0.012, n=24), 0.05, 0.040, 0.0)
    gg.face_quad(0.022, 0.012, 0.078, 0.068, 0.0125)
    gg.circle(0.05, 0.040, 0.026, fill='#e8e8e0', ol='#202020', w=0.001)
    gg.box(0.030, 0.042, 0.042, 0.050, fill='#b02020')
    gg.box(0.042, 0.042, 0.058, 0.050, fill='#d0b020')
    gg.box(0.058, 0.042, 0.070, 0.050, fill='#20a040')
    gg.line([(0.05, 0.032), (0.062, 0.050)], c='#101010', w=0.0012)
    gg.text(0.05, 0.030, 'UTIL ACCUM', 0.0022, c='#101010')


# ---------------------------------------------------------------------------------------------- upper console
def build_overhead(M, P, A):
    o, R, U, N, L = overhead_frame()
    A.add('int_ovh', overhead_block())
    for s in (-1, 1):                                     # rim of the box: the rail with its fasteners
        q0, q1 = OVH_F + P_R * (s * (OVH_W / 2 + 0.003)), OVH_A + P_R * (s * (OVH_W / 2 + 0.003))
        A.add('int_trim', trim.sweep([q0, q1], [N, N], [(-0.007, -0.020), (-0.007, 0.004), (0.007, 0.004), (0.007, -0.020)]))
        trim.fasteners(A, [q0.lerp(q1, (j + 0.5) / 15) + N * 0.004 for j in range(15)], [N] * 15, 0.0030)

    for s in (-1, 1):                                     # its sides: a loom rail, two hinged covers with their fasteners, a duct outlet, placards
        x, n = s * OVH_W / 2, Vector((s, 0, 0))
        up = lambda y, t: (lambda z0: z0 + (trim.lining_z(OVH_W / 2, y) - z0) * t)(OVH_F.z + (OVH_A.z - OVH_F.z) * (y - OVH_F.y) / (OVH_A.y - OVH_F.y))
        for y0, y1 in ((3.05, 2.86), (2.84, 2.62), (2.60, 2.38)):
            t0, t1 = 0.26, 0.86
            q = [Vector((x + s * 0.004, y, up(y, t))) for y, t in ((y0, t0), (y1, t0), (y1, t1), (y0, t1))]
            if (q[3] - q[0]).length < 0.030:
                continue
            Q = [tuple(p) for p in q] + [tuple(p - n * 0.006) for p in q]
            f = [(0, 1, 2, 3), (7, 6, 5, 4)] + [(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)]
            A.add('int_ovh', (Q, f if (q[1] - q[0]).cross(q[3] - q[0]).dot(n) > 0 else [g[::-1] for g in f]), keep=True)
            mid = sum(q, Vector()) / 4
            trim.fasteners(A, [mid + (p - mid) * 0.88 + n * 0.0002 for p in q], [n] * 4, 0.0036)
            A.add('int_black', prim_rbox((0.010, 0.050, 0.012), tuple(mid + n * 0.004), r=0.003, n=1))
        rail = [Vector((x, y, up(y, 0.12))) for y in np.linspace(3.12, 2.34, 6)]
        A.add('int_rail', trim.sweep(rail, [n] * 6, [(-0.006, 0), (-0.006, 0.008), (0.006, 0.008), (0.006, 0)]))
        A.add('int_black', prim_tube([p + n * 0.013 for p in rail], 0.0046, n=6))

    def oplate(name, v0, u0, w, h, **kw):
        return P.plate(A, name, o + R * u0 + U * v0 + N * 0.0005, R, U, N, w, h, **kw)

    W = OVH_W - 0.02
    v = 0.01
    # --- engine control quadrant (front end): ENG EMER OFF T-handles, 2 engine power control levers (inboard),
    #     2 fuel selector levers (outboard), rotor brake handle (right). Plate v runs aft, so forward = -v.
    h = 0.20
    q = oplate('quadrant', v, 0.01, W, h, bg='#1b1c1e')
    v += h + 0.004
    q.text(W / 2, 0.056, 'ENG EMER OFF', 0.0032, c='#e0dcd0')
    for k, (u, lab) in enumerate(((W / 2 - 0.085, '1'), (W / 2 + 0.085, '2'))):
        q.add('int_red', prim_rbox((0.070, 0.0155, 0.0150), (0, 0, 0.032), r=0.006, n=3), u, 0.030, 0.0)
        q.add('int_rail', prim_cylinder(0.0055, 0.0055, 0.028, n=10), u, 0.030, 0.0)
        q.add('int_part', prim_cylinder(0.0125, 0.0110, 0.005, n=14), u, 0.030, 0.0)
        for e_ in (-0.030, 0.030):
            q.add('int_bolt', prim_cylinder(0.0024, 0.0020, 0.0014, n=8, center=(e_, 0, 0.0392)), u, 0.030, 0.0)
        q.text(u, 0.066, 'ENG ' + lab, 0.0028)
        q.stripes(u - 0.05, 0.006, u + 0.05, 0.011, s=0.004)
    labs = (('FUEL SEL', -0.125), ('ENG PWR CONT', -0.045), ('ENG PWR CONT', 0.045), ('FUEL SEL', 0.125))
    ang = -22.0
    for k, (lab, du) in enumerate(labs):
        u = W / 2 + du
        q.box(u - 0.007, 0.080, u + 0.007, 0.180, fill='#040404', ol='#4a4e50', w=0.0014, r=0.004)
        q.text(u, 0.190, lab, 0.0024)
        for t_, lb in enumerate(('FLY', 'IDLE', 'OFF') if 'ENG' in lab else ('XFD', 'DIR', 'OFF')):
            q.text(u + (0.017 if du > 0 else -0.017), 0.092 + t_ * 0.036, lb, 0.0024)
        sa, ca = math.sin(math.radians(ang)), math.cos(math.radians(ang))
        ax = (Vector((1, 0, 0)), Vector((0, ca, -sa)), Vector((0, sa, ca)))
        for e_ in (-0.0085, 0.0085):                                 # cheeks of the slot
            q.add('int_part', prim_rbox((0.0035, 0.104, 0.009), (e_, 0.012, 0.004), r=0.0015, n=1), u, 0.118, 0.0)
        q.add('int_rail', prim_rbox((0.0050, 0.0130, 0.058), tuple(ax[2] * 0.029), r=0.0016, n=1, axes=ax), u, 0.118, 0.0)
        q.add('int_bolt', prim_cylinder(0.0052, 0.0052, 0.009, n=10, axis='X', center=tuple(ax[2] * 0.012 - ax[0] * 0.0045)), u, 0.118, 0.0)
        if 'ENG' in lab:                                              # power levers: ribbed black grips with a release collar
            q.add('int_knob', prim_rbox((0.0230, 0.0240, 0.0270), tuple(ax[2] * 0.066), r=0.0075, n=3, axes=ax), u, 0.118, 0.0)
            for j in range(3):
                q.add('int_part', prim_rbox((0.0236, 0.0246, 0.0022), tuple(ax[2] * (0.060 + 0.006 * j)), r=0.001, n=1, axes=ax), u, 0.118, 0.0)
            q.add('int_metal', prim_cylinder(0.0075, 0.0075, 0.005, n=12, center=tuple(ax[2] * 0.047)), u, 0.118, 0.0)
        else:                                                         # fuel selectors: smaller, with a red lock button
            q.add('int_fuelknob', prim_sphere(0.0125, n=14, m=9, center=tuple(ax[2] * 0.062)), u, 0.118, 0.0)
            q.add('int_red', prim_cylinder(0.0045, 0.0040, 0.0040, n=10, center=tuple(ax[2] * 0.0735)), u, 0.118, 0.0)
    for uu in (0.004, W + 0.016):     # striped emergency handles at the front corners
        for j in range(5):
            q.add('int_yellow' if j % 2 == 0 else 'int_black', prim_cylinder(0.0072, 0.0072, 0.0110, n=10, axis='Y', center=(0, (j - 2.5) * 0.0110, 0.026)), uu, 0.045, 0.0)
        for e_ in (-0.024, 0.024):
            q.add('int_part', prim_rbox((0.0085, 0.006, 0.026), (0, e_, 0.012), r=0.002, n=1), uu, 0.045, 0.0)
    rbu = W - 0.012
    q.add('int_rail', prim_rbox((0.0070, 0.0110, 0.052), (0, 0, 0.026), r=0.002, n=1), rbu, 0.150, 0.0)
    q.add('int_red', prim_rbox((0.0150, 0.0300, 0.0150), (0, -0.006, 0.056), r=0.006, n=3), rbu, 0.150, 0.0)
    q.text(rbu - 0.004, 0.060, 'ROTOR\nBRAKE', 0.0024, c='#e0dcd0')
    # --- system panels
    rows = [
        ('ENGINE START / APU', [('tog', 'ENG 1 START'), ('tog', 'ENG 2 START'), ('tog', 'APU CONT'), ('tog', 'APU GEN'), ('gtog', 'APU FIRE EXT')]),
        ('FUEL PUMP / ELECT', [('tog', 'FUEL PUMP'), ('tog', 'BOOST 1'), ('tog', 'BOOST 2'), ('tog', 'GEN 1'), ('tog', 'GEN 2'), ('tog', 'BATT')]),
        ('ANTI-ICE', [('tog', 'ENG 1'), ('tog', 'ENG 2'), ('tog', 'PITOT'), ('tog', 'WSHLD'), ('knob', 'BLADE')]),
        ('EXTERIOR LIGHTS', [('tog', 'POSITION'), ('tog', 'ANTI COL'), ('knob', 'FORMATION'), ('tog', 'IR'), ('tog', 'SEARCH')]),
        ('WIPERS / HYD', [('knob', 'WIPER'), ('tog', 'BACKUP PUMP'), ('tog', 'SERVO 1'), ('tog', 'SERVO 2'), ('tog', 'TAIL SERVO')]),
    ]
    for name, ctrls in rows:
        h = 0.074
        if v + h > L - 0.15:
            break
        pl = oplate(name.split()[0].lower(), v, 0.01, W, h)
        v += h + 0.004
        pl.text(W / 2, h - 0.0075, name, 0.0029)
        n = len(ctrls)
        for k, (typ, lab) in enumerate(ctrls):
            u = 0.03 + (k + 0.5) * (W - 0.06) / n
            if typ == 'knob':
                pl.knob(u, 0.034, lab, r=0.0072, labels=['OFF', '', '', '', 'HI'])
            else:
                pl.toggle(u, 0.030, lab, pos=('ON', 'OFF'), guard=(typ == 'gtog'))
    # --- circuit breaker panel (aft end)
    h = L - 0.01 - v
    if h > 0.05:
        cbp = oplate('cb', v, 0.01, W, h, bg='#1b1c1e')
        cbp.text(W / 2, h - 0.007, 'NO. 1 AC / DC PRIMARY BUS', 0.0026)
        rows_n = int((h - 0.02) / 0.028)
        names = ['FUEL', 'IGN', 'START', 'AFCS', 'MFD', 'CDU', 'EGI', 'RAD ALT', 'ICS', 'VHF', 'UHF', 'IFF', 'LTS', 'WIPER']
        for r in range(rows_n):
            for c_ in range(11):
                u = 0.022 + c_ * (W - 0.044) / 10
                vv = h - 0.026 - r * 0.028
                cbp.cb(u, vv, ('5', '7.5', '10', '3', '15')[(r + c_) % 5], names[(r * 11 + c_) % len(names)] if r % 2 == 0 else None)


# ---------------------------------------------------------------------------------------------- cockpit structure
def build_cockpit_structure(A):
    # floor with non-skid mats and the pedal wells
    fl = []
    for yy in np.linspace(4.05, 2.45, 9):
        xw = inner_halfwidth(yy, FLOOR_CP + 0.02, 0.04)
        fl.append(np.array([(-xw, yy, FLOOR_CP), (xw, yy, FLOOR_CP)]))
    v, f = loft_rings(fl, closed=False)
    A.add('int_floor_cp', (v, [ff[::-1] for ff in f]), keep=True)
    for s in (-1, 1):
        A.add('int_rubber', prim_box((0.46, 0.52, 0.006), center=(s * SEAT_X, 3.42, FLOOR_CP + 0.003)))
        for k in range(11):                                        # ribs of the mat, a kick plate with its fasteners in front
            A.add('int_rubber', prim_box((0.44, 0.012, 0.004), center=(s * SEAT_X, 3.20 + k * 0.044, FLOOR_CP + 0.008)))
        A.add('int_edge', prim_box((0.46, 0.09, 0.003), center=(s * SEAT_X, 3.12, FLOOR_CP + 0.002)))
        trim.fasteners(A, [Vector((s * SEAT_X + a, b, FLOOR_CP + 0.0036)) for a in np.linspace(-0.21, 0.21, 6) for b in (3.09, 3.15)], [Vector((0, 0, 1))] * 12, 0.0036)
    # door sills / jettison handles (yellow-black) and interior door handles
    for s in (-1, 1):
        xw = inner_halfwidth(3.0, 1.0, 0.05)
        A.add('int_structure', prim_box((0.05, 1.0, 0.10), center=(s * (xw - 0.02), 3.05, 0.93)))
    # portable fire extinguisher between the seats (behind the console)
    A.add('int_red', prim_cylinder(0.055, 0.055, 0.34, n=16, axis='Y', center=(0.0, 2.36, FLOOR_CP + 0.09)))
    A.add('int_black', prim_cylinder(0.02, 0.02, 0.07, n=10, axis='Y', center=(0.0, 2.38 + 0.34, FLOOR_CP + 0.09)))
    A.add('int_frame', prim_box((0.14, 0.04, 0.02), center=(0, 2.45, FLOOR_CP + 0.01)))


def seat_side_plate(P, A, sx):
    """'NO HANDLE' stencil on the outboard face of the sliding side armour (as on UH-60M crew seats)."""
    so = 1 if sx > 0 else -1
    ta = math.radians(13)
    up = Vector((0, -math.sin(ta), math.cos(ta)))
    fw = Vector((0, math.cos(ta), math.sin(ta)))
    base = Vector((sx, SEAT_Y0 - 0.50, SEAT_ZP - 0.04))
    c = base + up * 0.48 + Vector((so * 0.301, 0, 0)) + fw * 0.05
    R = fw if so > 0 else -fw
    N = Vector((so, 0, 0))
    w, h = 0.34, 0.52
    o = c - R * (w / 2) - up * (h / 2)
    pl = P.plate(A, f'seatarm_{"R" if so > 0 else "L"}', o, R, up, N, w, h, bg='#1e1f20', thick=0.0015, screws=False,
                 border=False, edgewear=6.0, mottle=2.5, ppm=900.0)
    pl.text(w / 2, 0.06, 'NO  HANDLE', 0.016, f='d', c='#d8d8cc')


def ics_cords(A):
    """Coiled ICS cords hanging from the cabin ceiling at the gunner stations and behind the crew seats."""
    for (x, y) in ((0.72, 1.90), (-0.72, 1.90), (0.35, 2.30), (-0.35, 2.30)):
        top = Vector((x, y, 2.14))
        pts = [top]
        for k in range(28):
            a = k * 1.2
            pts.append(Vector((x + 0.012 * math.cos(a), y + 0.012 * math.sin(a), 2.08 - k * 0.012)))
        A.add('int_black', prim_tube(pts, 0.005, n=5))
        plug = pts[-1] - Vector((0, 0, 0.05))
        A.add('int_yellow', prim_cylinder(0.011, 0.011, 0.07, n=10, center=tuple(plug)))
        A.add('int_black', prim_cylinder(0.018, 0.018, 0.012, n=10, center=tuple(top - Vector((0, 0, 0.01)))))


# ---------------------------------------------------------------------------------------------- orchestration
def build_interior(M, parent):
    import mats
    mats.interior_materials(M)
    P = plates.Plates(page='lbl', ppm=1780.0)
    Apn = Acc('int_panels')
    Acn = Acc('int_consoles')
    Acp = Acc('int_cockpit')
    Acb = Acc('int_cabin')
    objs = []
    objs += build_panel(M, P, Apn, parent)
    build_console(M, P, Acn)
    build_overhead(M, P, Acn)
    build_cockpit_structure(Acp)
    for s in (-1, 1):
        sx = s * SEAT_X
        crew.crew_seat(Acp, sx, SEAT_Y0, SEAT_ZP, FLOOR_CP)
        crew.belts(Acp, sx, SEAT_Y0, SEAT_ZP)
        if s < 0:
            crew.helmet(Acp, sx, SEAT_Y0, SEAT_ZP)
        seat_side_plate(P, Acp, sx)
        crew.cyclic(Acp, Moving(Acp, 'ctl_cyclic_R' if s > 0 else 'ctl_cyclic_L'), sx, crew.CYC_Y, FLOOR_CP)
        crew.collective(Acp, Moving(Acp, 'ctl_collective'), sx, FLOOR_CP)
        crew.pedals(Acp, (Moving(Acp, 'ctl_pedal_L'), Moving(Acp, 'ctl_pedal_R')), sx, FLOOR_CP, crew.PED_Y)
    Arf = Acc('int_skin')
    trim.build(Acp, {1: Moving(Arf, 'ctl_door_R'), -1: Moving(Arf, 'ctl_door_L')}, Arf)
    cabin.build_cabin(Acb, Acb)
    ics_cords(Acb)
    # label plates -> texture page (venv PIL) -> material
    import tempfile
    tdir = os.path.join(tempfile.gettempdir(), 'uh60_build_cache', 'cptex')
    os.makedirs(tdir, exist_ok=True)
    lay = os.path.join(tdir, 'layout.json')
    P.write(lay)
    venv = os.path.join(HERE, '..', '..', '..', '.venv', 'bin', 'python')
    r = subprocess.run([venv, os.path.join(HERE, 'cptex.py'), lay, tdir], capture_output=True, text=True)
    print(r.stdout[-1500:], r.stderr[-3000:], flush=True)
    if r.returncode != 0:
        raise RuntimeError('cptex failed')
    mats.textured_material(M['int_labels'], os.path.join(tdir, 'lbl.png'))
    import tempfile as _t
    ttex = os.path.join(_t.gettempdir(), 'uh60_build_cache', 'tex')
    subprocess.run([venv, os.path.join(HERE, 'intex.py'), ttex], capture_output=True, text=True)
    mats.box_textured(M['int_quiltpad'], os.path.join(ttex, 'int_quilt.jpg'), tile=0.45)
    mats.box_textured(M['int_floor'], os.path.join(ttex, 'int_floor.jpg'), tile=0.5, blend=0.0)
    for A in (Apn, Acn, Acp, Acb, Arf):
        objs += A.build(M, parent)
    objs += P.build_quads(M, parent)
    for o in objs:
        if o.name.startswith('screen_') or o.get('atlas') == 'int_skin':
            continue
        clamp_inside(o)
    print(f'[uh60] interior plates: {len(P.plates)}', flush=True)
    return objs


@lru_cache(maxsize=None)
def _section(y):
    """Bottom, widest and top height of the fuselage at a station (to the millimetre: every interior vertex asks)."""
    return tuple(float(a) for a in hull.fuse_params(y)[:3])


def clamp_inside(ob, margin=0.03):
    """Pull any interior vertex that would poke through the skin back inside (x toward the centre, z below the roof)."""
    me = ob.data
    moved = 0
    for v in me.vertices:
        p = v.co.copy()          # interior meshes are authored in the G frame (identity local transforms)
        if p.y > 4.6 or p.y < -9.0:
            continue
        zb, _, zt = _section(round(p.y, 3))
        zc = min(max(p.z, zb + 0.01), zt - 0.01)
        lim = hull.fuse_halfwidth_at(p.y, zc) - margin
        q = p.copy()
        if abs(q.x) > lim:
            q.x = math.copysign(max(lim, 0.0), q.x)
        top = zt if p.y < 2.7 or p.z < 1.30 else hull.roof_at(round(p.y, 2), min(abs(q.x), 0.92))
        if q.z > top - margin - 0.02:
            q.z = top - margin - 0.02
        if q.z < zb + margin:
            q.z = zb + margin
        if (q - p).length > 1e-6:
            v.co = q
            moved += 1
    me.update()
    if moved > 50:
        print(f'[uh60] clamp_inside {ob.name}: {moved} verts', flush=True)


def assign_wall_materials(fuse, M):
    """Inner skin faces (material slot 1 'int_wall'): cockpit part -> dark grey paint, cabin -> quilted insulation.
    Gives them tiling box-projected UVs (the hull atlas unwrap only covers the outer faces)."""
    me = fuse.data
    slots = [s.material for s in fuse.material_slots]
    if M['int_cockpit'] not in slots:
        me.materials.append(M['int_cockpit'])
    if M['int_quilt'] not in slots:
        me.materials.append(M['int_quilt'])
    slots = [s.material for s in fuse.material_slots]
    i_wall = slots.index(M['int_wall'])
    i_cp = slots.index(M['int_cockpit'])
    i_q = slots.index(M['int_quilt'])
    uv = me.uv_layers.active or me.uv_layers.new(name='UVMap')
    mw = fuse.matrix_world
    for p in me.polygons:
        if p.material_index != i_wall:
            continue
        c = mw @ p.center
        if c.y > 2.45:
            p.material_index = i_cp
        elif c.y > -1.85:
            p.material_index = i_q
        n = mw.to_3x3() @ p.normal
        for li in p.loop_indices:
            v = mw @ me.vertices[me.loops[li].vertex_index].co
            if abs(n.z) > 0.7:
                uv.data[li].uv = (v.x / 0.45, v.y / 0.45)
            else:
                uv.data[li].uv = (v.y / 0.45, v.z / 0.45)
