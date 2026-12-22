"""NF-5A exterior assembly in Blender: airframe (static), control surfaces, gear, canopy, nozzles, empties.

Every animated node has its origin on the hinge / pivot and its local +X along the rotation axis (CONTRACTS-SF.md §5.1),
rotation 0 = neutral. Sign conventions read by src/aircraft/nf5/model.js:
  wing / tail surfaces: local +X points to the right (+X) -> a positive angle moves the trailing edge DOWN
  rudder: local +X points up along the hinge -> positive = trailing edge to the right (yaw right)
  canopy: +X right, positive = front edge up (open)
  gear legs: positive = retract (nose forward, mains inboard); doors: positive = open
Custom properties (glTF extras -> userData): retract_angle, open_angle, sequence ('cycle' | 'leg').
"""
import math
import numpy as np
import bpy
from mathutils import Vector

import geom as G
import exterior_detail as detail
import bpyutil as U
import pilot as PL

# pilot eye (s, z): 0.24 m ahead of the seat back, 25 cm under the canopy; at (5.72, 2.30) in the frame of the cockpit parts,
# low enough that the game's fighter cockpit camera frames the whole main panel down to the gear handle
EYE = (5.72 + G.CK_DS, 2.30 + G.CK_DZ)

MAT_DEFS = {
    # name: (color (linear), roughness, metallic)
    'skin': ((0.80, 0.80, 0.80), 0.35, 0.0),
    'chute_housing': ((0.80, 0.80, 0.80), 0.35, 0.0),
    'skin_dark': ((0.02, 0.02, 0.022), 0.8, 0.0),
    'nozzle': ((0.32, 0.30, 0.28), 0.45, 1.0),
    'nozzle_in': ((0.05, 0.045, 0.04), 0.7, 0.6),
    'tire': ((0.025, 0.025, 0.025), 0.85, 0.0),
    'gear': ((0.75, 0.75, 0.75), 0.4, 0.2),
    'chrome': ((0.85, 0.85, 0.85), 0.12, 1.0),
    'canopy_frame': ((0.80, 0.80, 0.80), 0.35, 0.0),
    'bay_finish': ((0.37, 0.39, 0.37), 0.48, 0.25),
    'duct': ((0.62, 0.62, 0.62), 0.5, 0.0),
    'interior': ((0.06, 0.065, 0.07), 0.8, 0.0),
    'seat': ((0.040, 0.043, 0.042), 0.62, 0.0),
}


def materials():
    M = {k: U.principled(k, *v) for k, v in MAT_DEFS.items()}
    M['canopy_glass'] = U.principled('canopy_glass', (0.06, 0.07, 0.08), 0.03, 0.0, alpha=0.25)
    M['lamp_lens'] = U.principled('lamp_lens', (0.9, 0.9, 0.85), 0.05, 0.0)
    M['navlens_red'] = U.principled('navlens_red', (0.8, 0.05, 0.03), 0.1, 0.0)
    M['navlens_green'] = U.principled('navlens_green', (0.05, 0.8, 0.15), 0.1, 0.0)
    M['strobe_cover'] = U.principled('strobe_cover', (0.73, 0.76, 0.78), 0.12, 0.1)
    M['navlens_white'] = U.principled('navlens_white', (0.9, 0.9, 0.9), 0.1, 0.0)
    M['pilot_suit'] = U.principled('pilot_suit', (0.30, 0.03, 0.02), 0.8, 0.0)
    M['pilot_helmet'] = U.principled('pilot_helmet', (0.50, 0.012, 0.022), 0.24, 0.0)
    M['pilot_trim'] = U.principled('pilot_trim', (0.009, 0.014, 0.019), 0.29, 0.08)
    return M


def open_ribs(md, bay):
    """Drops the end caps of the wing panels where they would stand as walls in the leg bay."""
    (y0, y1), s0, s1 = (bay[0][0], bay[-1][0]), min(r[1] for r in bay), max(r[2] for r in bay)
    keep = []
    for k, f in enumerate(md.faces):
        p = md.verts[list(f)]
        flat = np.ptp(p[:, 1]) < 1e-6 and y0 < p[0, 1] < y1
        keep.append(not (flat and p[:, 0].max() > s0 and p[:, 0].min() < s1))
    md.faces, md.mat = [f for f, k in zip(md.faces, keep) if k], [m for m, k in zip(md.mat, keep) if k]
    return md


def lower_wing_z(s, y):
    return detail.wing_lower(s, y)


# ----------------------------------------------------------------------------------------------------------------------
def build(M):
    """Build all exterior objects. Returns dict of named objects."""
    O = {}
    static = []
    belly = G.fus_bottom_z
    bay_mats = [M['bay_finish'], M['bay_finish'], M['chrome']]
    fit_mats = [M['skin'], M['chrome'], M['skin_dark']]

    def fixed(md, name, mats, angle=40, part='body'):
        static.append(U.set_part(U.mesh_object(md, name, mats, auto_angle=angle), part))
        return static[-1]

    def both(md, name, mats, angle=40, part='body'):
        fixed(md, name + '_R', mats, angle, part)
        fixed(md.mirrored(), name + '_L', mats, angle, part)

    # centre body with the nose bay
    fus, S, rings = G.fuselage()
    fus = detail.recess(fus, G.NOSE_BAY, belly)
    fixed(fus, 'fuselage', [M['skin'], M['skin_dark']], 34)
    fixed(detail.well(G.NOSE_BAY, belly, .30, frames=6, roof_z=1.42), 'nose_bay', bay_mats, part='bay')
    pit = G.MD(name='pitot')
    pit.add(G.revolve([(0.0, 0.0), (0.012, 0.0085), (0.03, 0.0100), (0.25, 0.0130), (0.27, 0.0165), (0.29, 0.0215), (0.62, 0.0260), (0.70, 0.0280), (0.715, 0.0290)],
                      (0.0, 0.0, 1.215), axis=(1, 0, 0), n=16, close1=False))
    fixed(pit, 'pitot', [M['skin']], 30, 'fitting')
    # bulkhead behind the seat, closing the hump under the open canopy
    fixed(hump_bulkhead(), 'hump_bulkhead', [M['skin_dark']], 30)

    # nacelles with their wheel and speedbrake bays
    nac = G.nacelle_right()
    nac = detail.recess(nac, G.MAIN_BAY_F, belly)
    notches = [(G.BRAKE_HINGE_S - .030, G.BRAKE_BAY[0], y - .032, y + .032) for y in G.BRAKE_ARM_Y]
    for opening in (G.BRAKE_BAY, *notches):
        nac = detail.recess(nac, opening, belly)
    duct = G.MD(nac.verts, [f for f, m in zip(nac.faces, nac.mat) if m], [m - 1 for m in nac.mat if m])
    nac = G.MD(nac.verts, [f for f, m in zip(nac.faces, nac.mat) if not m])
    both(nac, 'nacelle', [M['skin']], 40, 'nacelle')
    both(duct, 'duct', [M['duct'], M['skin_dark']], 40, 'duct')
    both(detail.well(G.MAIN_BAY_F, belly, .30, frames=3, roof_z=1.352), 'wheel_bay', bay_mats, part='bay')
    brake_bay = detail.well(G.BRAKE_BAY, belly, .050, frames=3, pipes=(0.5,))
    for notch in notches:
        brake_bay.add(detail.well(notch, belly, .050, frames=1, pipes=()))
    both(brake_bay, 'brake_bay', bay_mats, part='bay')
    both(G.aux_doors(1), 'aux_doors', [M['skin'], M['skin_dark']], 40, 'nacelle')
    fixed(G.chute_housing(), 'chute_box', [M['chute_housing']], 45, 'chute')
    for sd, n in ((-1, 1), (1, 2)):
        fixed(G.nozzle(sd), f'tail_pipe_{n}', [M['nozzle'], M['nozzle'], M['nozzle_in']], 50, 'nozzle')

    # wings, tip tanks, fin
    wr = G.wing_right()
    bay = G.MAIN_BAY_W
    wr['wing'] = open_ribs(wr['wing'], bay)
    for (ya, a, b), (yb, c, d) in zip(bay, bay[1:]):
        wr['wing'] = detail.recess(wr['wing'], [(a, ya), (b, ya), (d, yb), (c, yb)], lower_wing_z, tol=0.012)
    room = (min(r[1] for r in bay), max(r[2] for r in bay), bay[0][0], bay[-1][0])
    both(detail.well(room, lower_wing_z, lambda s, y: min(.088, detail.wing_thickness(s, y) - .010), frames=2, pipes=(0.3,)), 'leg_bay', bay_mats, part='bay')
    wr['wing'].add(detail.hinges()['wing'])
    both(wr['wing'], 'wing', [M['skin']], 35, 'wing')
    both(G.tip_tank(1), 'tank', [M['skin']], 60, 'tank')
    fp = G.fin_parts()
    fixed(fp['fin'], 'fin', [M['skin']], 35, 'fin')
    fixed(detail.fittings(), 'fittings', fit_mats, 40, 'fitting')

    # lamp glasses: red / green flush in the wing near the tip (below: photographs; above: estimate), clear noses of the
    # tanks, at the root of the leading-edge flaps, two retractable landing lamps in the belly, on the fin
    for name, sd, mat in (('L', -1, 'navlens_red'), ('R', 1, 'navlens_green')):
        d = G.MD()
        for up in (-1, 1):
            z = lower_wing_z(NAV_S, NAV_Y)
            z = z if up < 0 else 2 * G.WING_Z - z
            d.add(G.revolve([(-0.002, 0.036), (0.005, 0.033), (0.011, 0.018), (0.013, 0.0)], (NAV_S, sd * NAV_Y, z), axis=(0, 0, up), n=18, close0=False))
        static.append(U.mesh_object(d, f'navlens_{name}', [M[mat]], auto_angle=80))
    lamps = G.MD()
    for sd in (-1, 1):
        k = np.array([7.6195, 7.622, 7.632, 7.650, 7.680, 7.705])
        prof = [(s - 7.62, float(G.tank_at(max(s, 7.6205))[0]) + 0.0015) for s in k]
        lamps.add(G.revolve(prof, (7.62, sd * 3.772, 1.1515), n=20, close1=False), 1)
        lamps.add(detail.root_lens(sd), 1)
        # anti-collision lamp, one on each side of the fin (photographs show no lamp on the spine or the belly)
        y = fin_y(FIN_LAMP)
        lamps.add(G.revolve([(-0.004, 0.049), (0.003, 0.049), (0.005, 0.043)], (FIN_LAMP[0], sd * y, FIN_LAMP[1]), axis=(0, sd, 0), n=20), 0)
        lamps.add(G.revolve([(0.004, 0.043), (0.013, 0.036), (0.020, 0.020), (0.022, 0.0)], (FIN_LAMP[0], sd * y, FIN_LAMP[1]), axis=(0, sd, 0), n=20, close0=False), 3)
    for s, y in detail.BELLY_LAMPS:
        lamps.add(G.revolve([(0.030, 0.060), (0.036, 0.046), (0.040, 0.0)], (s, y, belly(s, abs(y)) - 0.002), axis=(-0.45, 0, -1), n=22, close0=False), 1)
    lamps.add(G.revolve([(0, 0.017), (0.012, 0.013), (0.017, 0.0)], (13.150, 0, 3.93), axis=(1, 0, 0), n=16, close0=False), 2)
    static.append(U.mesh_object(lamps, 'lamp_housings', [M['chrome'], M['lamp_lens'], M['navlens_white'], M['strobe_cover']]))
    O['airframe'] = U.join(static, 'airframe')

    # ---------------------------------------------------------------- control surfaces
    def control(md, name, mats, p0, p1, z_hint=(0, 0, 1), **props):
        o = U.mesh_object(md, name, mats, auto_angle=35)
        a, b = Vector(G.bl(*p0)), Vector(G.bl(*p1))
        U.set_origin_basis(o, (a + b) / 2, b - a, z_hint)
        U.set_prop(o, **props)
        U.set_part(o, {'stab': 'stab', 'rudd': 'fin', 'spee': 'nacelle', 'louv': 'nacelle'}.get(name[4:8], 'wing'))
        O[name] = o
        return o

    for side, sd in (('R', 1), ('L', -1)):
        def mir(md):
            return md if sd > 0 else md.mirrored()

        def hinge(y0, y1, frac):
            p0, p1 = G.wing_hinge(y0, y1, frac)
            if sd < 0:      # left: from the tip to the root so the axis points right (+X)
                p0, p1 = p1 * [1, -1, 1], p0 * [1, -1, 1]
            return p0, p1
        control(mir(wr['aileron']), f'ctl_aileron_{side}', [M['skin']], *hinge(G.Y_AIL0, G.Y_AIL1, G.TEF_C))
        control(mir(wr['flap']), f'ctl_flap_{side}', [M['skin']], *hinge(G.Y_FLAP0, G.Y_FLAP1, G.TEF_C))
        control(mir(wr['lef']), f'ctl_lef_{side}', [M['skin']], *hinge(G.Y_LEF0, G.Y_LEF1, G.LEF_C))
        # stabilator: pivot axis along the anhedral span line through the pivot station
        pa = np.array([G.STAB_PIVOT_S, G.STAB_Y0, G.stab_z(G.STAB_Y0)])
        pb = np.array([G.STAB_PIVOT_S, G.STAB_Y1, G.stab_z(G.STAB_Y1)])
        if sd < 0:
            pa, pb = pb * [1, -1, 1], pa * [1, -1, 1]
        control(mir(G.stabilator_right()), f'ctl_stabilator_{side}', [M['skin']], pa, pb)
        # speedbrake: a plate on two arms, hinged ahead of it, opens down
        b = G.BRAKE_BAY
        sb = detail.skin_panel(b, belly, thick=0.016, ns=4, ny=5)
        detail.door_ribs(sb, (*b[:3], b[3] - 0.035), belly, n=3, lift=0.020)          # clear of the rounded outer edge
        for y in G.BRAKE_ARM_Y:
            z = belly(b[0], y)
            sb.add(detail.rod([(G.BRAKE_HINGE_S, y, z + 0.010), (b[0] - 0.02, y, z + 0.012), (b[0] + 0.10, y, z + 0.018)], [0.013, 0.015, 0.012], n=10), 1)
            sb.add(detail.ring((G.BRAKE_HINGE_S, y, z + 0.010), (0, 1, 0), 0.018, 0.042, n=12), 1)
        ya, yb = (b[2], b[3]) if sd > 0 else (-b[3], -b[2])
        zh = belly(G.BRAKE_HINGE_S, 0.3) + 0.010
        control(mir(sb), f'ctl_speedbrake_{side}', [M['skin'], M['bay_finish']], (G.BRAKE_HINGE_S, ya, zh), (G.BRAKE_HINGE_S, yb, zh),
                open_angle=math.radians(45))
    p0, p1 = G.rudder_hinge()
    control(fp['rudder'], 'ctl_rudder', [M['skin']], p0, p1, z_hint=(0, -1, 0))

    # both louvres in one part, local X across: scaled a little it sinks into the skin (model.js)
    control(detail.louvre(), 'ctl_louvre', fit_mats, (10.22, -1, 1.53), (10.22, 1, 1.53))

    O.update(build_canopy(M))
    O.update(build_gear(M))

    # ---------------------------------------------------------------- empties
    E = {}

    def E_(name, s, y, z, parent=None):
        E[name] = U.empty(name, G.bl(s, y, z), size=0.08)
        if parent is not None:
            U.parent_keep(E[name], parent)
        return E[name]
    E_('eye_pilot', EYE[0], 0.0, EYE[1])
    E_('contact_nose', G.NOSE_AXLE[0], 0.0, 0.0)
    for side, sd in (('L', -1), ('R', 1)):
        E_(f'contact_main_{side}', G.MAIN_AXLE[0], sd * G.MAIN_WHEEL_Y, 0.0)
        n = 1 if sd < 0 else 2
        E_(f'engine_{n}', 12.2, sd * G.NOZ_Y, G.NOZ_Z)
        E_(f'nozzle_{n}', G.NOZ_EXIT, sd * G.NOZ_Y, G.NOZ_Z)
        E_(f'light_nav_{side}', 10.18, sd * 3.40, G.WING_Z)           # behind the trailing edge: seen from above and below
        E_(f'light_display_{side}', 7.60, sd * 3.772, 1.151)        # in the clear noses of the tip tanks
    E_('light_tail', 13.175, 0.0, 3.93)
    for sd, side in ((-1, 'L'), (1, 'R')):
        E_(f'light_strobe_{side}', FIN_LAMP[0], sd * (fin_y(FIN_LAMP) + .04), FIN_LAMP[1])
    for (s, y), side in zip(detail.BELLY_LAMPS, 'RL'):
        E_(f'light_landing_{side}', s - 0.03, y, belly(s, abs(y)) - 0.05)
    E_('light_taxi', G.NOSE_PIVOT[0] - 0.05, 0.0, 0.88, parent=O['gear_nose'])
    # display smoke: oil from a thin pipe along the inner side of the left tail pipe, into the exhaust
    E_('smoke_L', G.NOZ_EXIT + 0.12, -G.NOZ_Y, G.NOZ_Z)
    E_('smoke_R', G.NOZ_EXIT + 0.12, G.NOZ_Y, G.NOZ_Z)
    O.update(E)
    return O


NAV_S, NAV_Y = 9.92, 3.33   # position lamps in the wing
FIN_LAMP = (12.76, 3.52)      # anti-collision lamp in the fin (s, z)


def fin_y(at):
    """Half thickness of the fin at (s, z)."""
    loop = np.asarray(G.fin_loop(at[1], None, None, 60))
    half = loop[loop[:, 1] >= 0]
    half = half[np.argsort(half[:, 0])]
    return float(np.interp(at[0], half[:, 0], half[:, 1]))




def hump_bulkhead():
    """Plate under the front edge of the hump (follows the raked rear edge of the canopy) and the deck behind the seat."""
    n = 2 * G.N_TOP + 1
    v = np.abs(np.linspace(-1, 1, n))
    seal = []
    for ds, dz in ((0.004, 0.0), (0.0, -0.007), (-0.030, -0.012)):          # sealing lip under the rear edge of the canopy
        seal.append([])
        for i in range(n):
            s = G.canopy_rear(v[i])
            y, z = G.hump_point(s, v[i])
            seal[-1].append((s + ds, (-y if i < G.N_TOP else y) * (1 + dz), z + dz))
    rows = []
    for k in (0.985, 0.0):
        row = []
        for i in range(n):
            s = G.canopy_rear(v[i])
            y, z = G.hump_point(s, v[i])
            z0 = G.rim(G.CK_S1)[1]
            row.append((s + 0.012 if k else G.CK_S1 + 0.10, (-y if i < G.N_TOP else y) * (0.985 if k else 0.93), z - 0.006 if k else z0 - 0.02))
        rows.append(row)
    md = G.grid(np.array(rows))
    out = G.MD()
    out.add(md)
    out.add(G.grid(np.array(rows), flip=True))
    out.add(G.grid(np.array(seal)))
    out.add(G.grid(np.array(seal), flip=True))
    return out


# ----------------------------------------------------------------------------------------------------------------------
def build_canopy(M):
    O = {}
    K = G.NCAN
    frame_mats = [M['canopy_frame'], M['chrome'], M['skin_dark']]
    # ---- windscreen: one curved glass from the D-shaped front to the arch
    rows = []
    for s in G.CK_S0 + 0.006 + (G.WS_BOW + 0.01 - G.CK_S0) * (1 - np.cos(np.linspace(0, math.pi / 2, 15))):
        h = G.canopy_half(s)[2:]
        rows.append(np.column_stack([np.full(2 * len(h) - 1, s), np.r_[-h[:, 0], h[::-1, 0][1:]], np.r_[h[:, 1], h[::-1, 1][1:]]]))
    ws_o = U.mesh_object(G.grid(np.array(rows), flip=True).set_mat(0), 'windscreen', [M['canopy_glass']], auto_angle=None)
    O['windscreen'] = ws_o
    frames = G.MD()

    def sheet(md, rows):
        """Two-sided, seen through the glass and with the canopy open: painted outside, black inside and round the edge."""
        md.add(G.grid(np.array(rows), flip=True), 0)
        inner = np.array(rows).copy()
        inner[..., 2] -= 0.006
        inner[..., 1] *= 0.988
        md.add(G.grid(inner), 2)
        close(md, np.array(rows), inner, True)

    def close(md, a, b, flipped):
        """Joins the edges of an outer and an inner sheet (flipped: as the outer one was built)."""
        R, C = a.shape[:2]
        at = [(0, c) for c in range(C)] + [(r, C - 1) for r in range(1, R)] + [(R - 1, c) for c in range(C - 2, -1, -1)] + [(r, 0) for r in range(R - 2, -1, -1)]
        strip = np.array([[a[i] for i in at], [b[i] for i in at]])
        md.add(G.grid(strip, flip=not flipped), 2)

    # painted strip between the opening and the glass, round the front
    base = []
    for s in G.CK_S0 + 0.001 + (G.WS_BOW + 0.01 - G.CK_S0) * (1 - np.cos(np.linspace(0, math.pi / 2, 15))):
        h = G.canopy_half(s, 0.0035)[:3]
        base.append(np.column_stack([np.full(3, s), h]))
    base = np.array(base)
    for sd in (1, -1):
        g = G.grid(base * [1, sd, 1], flip=sd < 0)
        frames.add(g)
        frames.add(G.MD(g.verts * [1, .985, 1] - [0, 0, 0.004], g.faces).flipped(), 2)
        close(frames, base * [1, sd, 1], base * [1, sd * .985, 1] - [0, 0, 0.004], sd < 0)
    # the arch: a band with a rolled edge on both sides
    bow = [G.WS_BOW - 0.004, G.WS_BOW, G.WS_BOW + 0.012, G.WS_BOW + G.WS_BOW_W - 0.012, G.WS_BOW + G.WS_BOW_W]
    lift = [0.0005, 0.007, 0.009, 0.009, 0.004]
    sheet(frames, [np.column_stack([np.full(2 * K - 1, s), np.r_[-(h := G.canopy_half(s, e))[:, 0], h[::-1, 0][1:]], np.r_[h[:, 1], h[::-1, 1][1:]]])
                   for s, e in zip(bow, lift)])
    # seal under the joint of windscreen and canopy
    lip = [np.column_stack([np.full(2 * K - 1, s), np.r_[-(h := G.canopy_half(s, -0.008))[:, 0], h[::-1, 0][1:]], np.r_[h[:, 1], h[::-1, 1][1:]]]) for s in (G.WS_BOW + G.WS_BOW_W - 0.010, G.CANOPY_S0 + 0.018)]
    frames.add(G.grid(np.array(lip)), 2)
    frames.add(G.grid(np.array(lip), flip=True), 2)
    # rear-view mirrors on the arch
    top = G.canopy_top(G.WS_BOW)
    for y in (-0.19, 0, 0.19):
        z = top - 0.42 * y * y * 2.4 - 0.045
        frames.add(G.box((G.WS_BOW + 0.045, y, z), (0.012, 0.078, 0.032)), 2)
    fr = U.set_part(U.mesh_object(frames, 'windscreen_frame', frame_mats, auto_angle=35), 'frame')
    U.parent_keep(fr, ws_o)
    # ---- canopy: glass, then the frame around it
    glass = G.canopy_rows((G.glass_front, G.glass_rear), 0.0, 13, (2, K))
    glass[:, :, 2] -= 0.001
    cg = U.mesh_object(G.grid(glass, flip=True).set_mat(0), 'canopy_glass', [M['canopy_glass']], auto_angle=None)
    cf = G.MD()
    front = lambda k: G.CANOPY_S0                                                                                # noqa: E731
    rear = lambda k: G.canopy_rear(G.col_v(k)) - 0.006                                                           # noqa: E731
    sheet(cf, G.canopy_rows((front, G.glass_front), 0.0085, 3))
    aft = G.canopy_rows((G.glass_rear, rear), 0.004, 7)
    # the rear part ends flush with the hump behind it
    sheet(cf, aft)
    for sd in (1, -1):
        rows = []
        for s in np.linspace(G.CANOPY_S0, G.CK_S1 - 0.006, 12):
            h = G.canopy_half(s, 0.004)[:3]
            rows.append(np.column_stack([np.full(3, s), h[:, 0] * sd, h[:, 1]]))
        cf.add(G.grid(np.array(rows), flip=sd < 0))
        inner = np.array(rows) * [1, .975, 1]
        cf.add(G.grid(inner, flip=sd > 0), 2)
        close(cf, np.array(rows), inner, sd < 0)
        # rubber on the sill, latch hooks and hinge arms
        sill = [(s, sd * (G.rim(s)[0] - 0.006), G.rim(s)[1] + 0.004) for s in np.linspace(G.CANOPY_S0 + .01, G.CK_S1 - .02, 10)]
        cf.add(detail.rod(sill, 0.008, n=6), 2)
        for s in (5.30, 5.62, 5.94):
            y, z = G.rim(s)
            cf.add(detail.rod([(s, sd * (y - 0.018), z + 0.020), (s + 0.012, sd * (y - 0.022), z - 0.026), (s + 0.034, sd * (y - 0.022), z - 0.034)], [0.009, 0.008, 0.006], n=6), 0)
        cf.add(detail.rod([(6.12, sd * 0.30, 2.09), (6.32, sd * 0.29, 2.055), G.CANOPY_HINGE * np.array([1, 0, 1]) + [0, sd * 0.28, 0]], [0.018, 0.022, 0.020], n=8), 1)
    canopy = U.set_part(U.mesh_object(cf, 'canopy', frame_mats, auto_angle=35), 'frame')
    U.set_origin_basis(canopy, Vector(G.bl(*G.CANOPY_HINGE)), (1, 0, 0))
    U.set_prop(canopy, open_angle=0.75)
    U.parent_keep(cg, canopy)
    O['canopy'] = canopy
    O['canopy_glass'] = cg
    return O


# ----------------------------------------------------------------------------------------------------------------------
def build_gear(M):
    """Legs, sliding parts (local +X down the strut: slide for compression, turn for steering), wheels, braces, doors."""
    O = {}
    belly = G.fus_bottom_z
    leg_mats = [M['gear'], M['chrome'], M['lamp_lens'], M['tire']]
    door_mats = [M['skin'], M['bay_finish']]

    def part(md, name, origin, axis, parent=None, mats=leg_mats, hint=(0, 0, 1), angle=40, **props):
        o = U.mesh_object(md, name, mats, auto_angle=angle)
        U.set_origin_basis(o, Vector(G.bl(*origin)), axis, hint)
        U.set_prop(o, **props)
        if parent is not None:
            U.parent_keep(o, parent)
        if name.startswith('gear_door_'):
            U.set_part(o, {'leg': 'wing', 'mai': 'nacelle'}.get(name[10:13], 'body'))
        O[name] = o
        return o

    def down(a, b):
        v = Vector(G.bl(*b)) - Vector(G.bl(*a))
        return v.normalized()

    leg = part(detail.nose_leg(), 'gear_nose', G.NOSE_PIVOT, (1, 0, 0), retract_angle=math.radians(G.NOSE_RETRACT))
    fork = part(detail.nose_fork(), 'gear_nose_slide', (4.390, 0, 0.480), down((4.372, 0, 0.640), (4.390, 0, 0.470)), leg, hint=(0, 1, 0))
    part(G.tire(G.NOSE_AXLE, R=G.NOSE_R, W=G.NOSE_W, rim_r=0.125, n=44), 'wheel_nose', G.NOSE_AXLE, (1, 0, 0), fork, [M['tire'], M['gear']], angle=50)
    def link(which, name, leg):
        u, l, reach = detail.LINKS[which]
        part(detail.torque_link(which), name, u, down(u, l), leg, hint=(0, -1, 0), gap=float(np.linalg.norm(np.subtract(l, u))), reach=reach)

    link('nose', 'gear_link_nose', leg)
    # nose doors: a long one hinged on the right side, shut again once the leg is down (71-3049 landing, two jets with the gear
    # down in 2012; it hangs open only on parked aircraft without hydraulic pressure), a short one behind the leg
    s0, s1, y0, y1 = G.NOSE_BAY
    b = (s0 + .003, G.NOSE_SPLIT - .003, y0 + .003, y1 - .003)
    d = detail.door_ribs(detail.skin_panel(b, belly, ns=9, ny=3), b, belly, n=6)
    ha, hb = (G.NOSE_SPLIT, y1, belly(G.NOSE_SPLIT, y1)), (s0, y1, belly(s0, y1))            # the belly rises towards the nose
    part(d, 'gear_door_nose_R', ha, down(hb, ha), mats=door_mats, open_angle=math.radians(92), sequence='cycle')
    b = (G.NOSE_SPLIT + .003, s1 - .003, y0 + .003, y1 - .003)
    d = detail.door_ribs(detail.skin_panel(b, belly, ns=4, ny=3), b, belly, n=2)
    part(d, 'gear_door_nose_A', (s1, 0, belly(s1, 0)), (-1, 0, 0), mats=door_mats, open_angle=math.radians(108), sequence='leg')

    for side, sd in (('L', -1), ('R', 1)):
        m = np.array([1, sd, 1])
        k = math.radians(G.MAIN_SKEW)
        axis = (-math.sin(k), sd * math.cos(k), 0)
        leg = part(detail.main_leg(sd), f'gear_main_{side}', G.MAIN_PIVOT * m, axis, retract_angle=math.radians(G.MAIN_RETRACT))
        a, b = np.array((9.086, G.MAIN_LEG_Y - .008, .70)) * m, np.array((9.086, G.MAIN_LEG_Y, .47)) * m
        slide = part(detail.main_slide(sd), f'gear_main_slide_{side}', b, down(a, b), leg, hint=(0, 1, 0))
        link(side, f'gear_link_{side}', leg)
        wc = (G.MAIN_AXLE[0], G.MAIN_WHEEL_Y * sd, G.MAIN_STATIC)
        part(G.tire(wc, R=G.MAIN_R, W=G.MAIN_W, rim_r=0.150, n=48), f'wheel_main_{side}', wc, (1, 0, 0), slide, [M['tire'], M['gear']], angle=50)
        # side brace: down with the leg, folds up into the wing; ahead of the leg, so that it stays clear of the closing door
        part(detail.main_brace(sd), f'gear_brace_{side}', np.array(detail.BRACE_TOP) * m, (0, -sd, 0), retract_angle=math.radians(55), lead=1.8)
        # long door on the outer side of the wheel, hinged outboard; covers the leg slot
        rows = np.array(G.MAIN_BAY_W) + [0, .003, -.003]
        rows[[0, -1], 0] += (.003, -.003)
        d = detail.door_ribs(detail.skin_panel(rows, lower_wing_z, thick=0.010, ns=5), rows, lower_wing_z, n=3, lift=.014)
        d = d if sd > 0 else d.mirrored()
        s0, s1, y1 = rows[-1, 1], rows[-1, 2], rows[-1, 0]
        zz = lower_wing_z((s0 + s1) / 2, y1)
        part(d, f'gear_door_leg_{side}', ((s0 + s1) / 2, y1 * sd, zz), (0, -sd, 0), mats=door_mats, open_angle=math.radians(104), sequence='leg')
        # inner door over the wheel, hinged near the centreline, open only while the gear travels
        s0, s1, y0, y1 = G.MAIN_BAY_F
        b = (s0 + .003, s1 - .003, y0 + .003, y1 - .003)
        d = detail.door_ribs(detail.skin_panel(b, belly, ns=5, ny=10), b, belly, n=3)
        d = d if sd > 0 else d.mirrored()
        part(d, f'gear_door_main_{side}', ((s0 + s1) / 2, y0 * sd, belly((s0 + s1) / 2, y0)), (0, sd, 0), mats=door_mats, open_angle=math.radians(88), sequence='cycle')
    return O


# ----------------------------------------------------------------------------------------------------------------------
def ejection_seat():
    """Seat behind the pilot as it reads through the canopy (photographs of 71-3046 and 71-3049): pan with side walls, padded
    back, two beams with the tubes of the drogue and the harness reel beside the head, head box with its pad.
    Slots: 0 padding, 1 structure."""
    md = G.MD()
    rake = math.radians(11.3)
    lean = lambda s, z: (s - 0.028 + (z - 1.60) * math.tan(rake), z)                                                      # noqa: E731

    def pad(s, z, y0, y1, ds, h, slot, r=0.018):
        """Padded block, leaning with the seat: front face at s, centre height z, rounded front edges."""
        rows = []
        for inset, off in ((r, 0.0), (r * 0.3, r * 0.3), (0.0, r), (0.0, ds)):
            a, b, c, d = y0 + inset, y1 - inset, z - h / 2 + inset, z + h / 2 - inset
            rows.append([(lean(s + off, q)[0], y, q) for y, q in ((a, c), ((a + b) / 2, c), (b, c), (b, (c + d) / 2), (b, d), ((a + b) / 2, d), (a, d), (a, (c + d) / 2))])
        g = G.grid(np.array(rows), wrap=True, cap0=True, cap1=True)
        md.add(G.fix_winding(g), slot)

    def beam(poly, y0, y1, slot=1):
        md.add(G.fix_winding(G.box_poly_extrude([lean(*p) for p in poly], y0, y1, axis='y')), slot)

    md.add(G.box((5.69, 0, 1.585), (0.42, 0.40, 0.10)), 1)
    md.add(G.box((5.67, 0, 1.650), (0.36, 0.35, 0.05)), 0)
    for sd in (-1, 1):
        a, b = sorted((sd * 0.200, sd * 0.226))
        md.add(G.fix_winding(G.box_poly_extrude([(5.47, 1.53), (5.86, 1.53), (5.93, 1.88), (5.83, 1.90), (5.72, 1.76), (5.50, 1.73)], a, b, axis='y')), 1)
        a, b = sorted((sd * 0.142, sd * 0.182))
        beam([(5.785, 1.52), (5.875, 1.52), (5.875, 2.43), (5.815, 2.43)], a, b)                                  # main beam
        a, b = sorted((sd * 0.140, sd * 0.150))
        beam([(5.750, 1.90), (5.785, 1.90), (5.815, 2.36), (5.790, 2.36)], a, b)
        p, q = lean(5.845, 1.98), lean(5.845, 2.36)
        md.add(G.cylinder((p[0], sd * 0.208, p[1]), (q[0], sd * 0.208, q[1]), 0.026, n=12), 1)                    # gun tubes
        md.add(G.cylinder((q[0], sd * 0.208, q[1]), (q[0] + 0.006, sd * 0.208, q[1] + 0.030), 0.017, n=10), 1)
        pad(5.712, 2.02, *sorted((sd * 0.012, sd * 0.136)), 0.05, 0.44, 0)                                         # back cushion, two halves
        y = sorted((sd * 0.060, sd * 0.104))
        pad(5.704, 2.06, *y, 0.012, 0.40, 1, r=0.004)                                                             # shoulder straps
    beam([(5.755, 1.60), (5.790, 1.60), (5.790, 2.34), (5.755, 2.34)], -0.145, 0.145)                              # back shell
    pad(5.690, 2.345, -0.128, 0.128, 0.170, 0.150, 1, r=0.022)                                                     # head box
    pad(5.663, 2.345, -0.092, 0.092, 0.040, 0.115, 0, r=0.014)                                                     # head pad
    p = lean(5.845, 2.405)
    md.add(G.cylinder((p[0], -0.182, p[1]), (p[0], 0.182, p[1]), 0.020, n=12), 1)                                  # cross beam
    md.add(G.box((lean(5.87, 2.20)[0], 0, 2.20), (0.07, 0.20, 0.12)), 1)                                           # harness reel
    return md


def build_interior_lite(M):
    """Light cockpit stand-in (parent empty 'interior_lite'): tub, panel, glareshield, seat, stick, pilot."""
    root = U.empty('interior_lite', (0, 0, 0), size=0.2)
    md = G.MD()
    # tub: U-shaped liner from the sill down to the floor, closed fore and aft
    rows = []
    S = np.linspace(G.CK_S0 + 0.03, G.CK_S1 + 0.10, 14)
    for s in S:
        ry, rz = G.rim(min(s, G.CK_S1))
        ry = max(ry - 0.012, 0.05)
        yf = max(ry, 0.30)
        zf = 1.36 if s > G.NOSE_BAY[1] + 0.02 else 1.44                       # the floor steps up over the nose bay
        rows.append([(s, -ry, rz - 0.006), (s, -yf, 1.50), (s, -yf * 0.7, zf), (s, yf * 0.7, zf), (s, yf, 1.50), (s, ry, rz - 0.006)])
    md.add(G.grid(np.array(rows), flip=True).set_mat(0))
    for r in (rows[0], rows[-1]):
        P = [(p[1], p[2]) for p in r]
        md.add(G.box_poly_extrude(P, r[0][0] - 0.006, r[0][0] + 0.006, axis='s').set_mat(0))
    # the parts below stand in the frame of the detailed cockpit (cockpit.py: panel face at s 4.78, hood from 4.34)
    ck = G.MD()
    ck.add(G.box_poly_extrude([(-0.32, 1.62), (0.32, 1.62), (0.32, 1.99), (-0.32, 1.99)], 4.74, 4.78, axis='s').set_mat(0))
    hood = []
    for s, w, z in ((4.30, 0.24, 2.008), (4.46, 0.31, 2.020), (4.66, 0.35, 2.030), (4.83, 0.36, 2.030)):
        a = np.linspace(-math.pi / 2, math.pi / 2, 9)
        hood.append(np.column_stack([np.full(9, s), w * np.sin(a), z - 0.055 + 0.055 * np.cos(a)]))
    ck.add(G.grid(np.array(hood), flip=True).set_mat(0))
    ck.add(G.grid(np.array(hood) - [0, 0, 0.012]).set_mat(0))
    # gunsight: housing and the frame that holds its glass
    ck.add(G.box((4.60, 0, 2.050), (0.16, 0.13, 0.040)).set_mat(0))
    pane = [(4.575, -0.062, 2.070), (4.640, -0.062, 2.205), (4.640, 0.062, 2.205), (4.575, 0.062, 2.070)]
    for a, b in zip(pane, pane[1:]):
        ck.add(detail.rod([a, b], 0.0045, n=6).set_mat(1))
    # seat
    ck.add(ejection_seat())
    ck.add(G.cylinder((5.30, 0, 1.45), (5.32, 0, 1.80), 0.018, n=8).set_mat(1))
    ck.verts += [G.CK_DS, 0, G.CK_DZ]
    md.add(ck)
    lite = U.mesh_object(md, 'interior_lite_mesh', [M['interior'], M['seat']], auto_angle=30)
    U.parent_keep(lite, root)
    figure = PL.build()
    figure.verts += [G.CK_DS, 0, G.CK_DZ]
    pilot = U.mesh_object(figure, 'pilot', [M['pilot_suit'], M['pilot_helmet'], M['pilot_trim']], auto_angle=60)
    U.parent_keep(pilot, root)
    return root
