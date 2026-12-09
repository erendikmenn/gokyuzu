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

# pilot eye (s, z): 0.24 m ahead of the seat back, low enough that the game's fighter cockpit camera (74° vertical FOV,
# head pitched 2° down: src/ui/camera.js) frames the whole main panel down to the gear handle (panel bottom ~37.5° down)
EYE = (5.72, 2.30)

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
    'interior': ((0.06, 0.065, 0.07), 0.8, 0.0),
    'seat': ((0.05, 0.05, 0.05), 0.7, 0.0),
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
    M['pilot_helmet'] = U.principled('pilot_helmet', (0.76, 0.77, 0.74), 0.32, 0.0)
    M['pilot_trim'] = U.principled('pilot_trim', (0.009, 0.014, 0.019), 0.29, 0.08)
    return M


# ----------------------------------------------------------------------------------------------------------------------
def conform_panel(s0, s1, y0, y1, zfun, thick=0.012, ns=8, ny=4, offset=0.002):
    """Thin solid panel hugging a surface z = zfun(s, y) (outer face at zfun - offset, inner face `thick` above it)."""
    S = np.linspace(s0, s1, ns + 1)
    Y = np.linspace(y0, y1, ny + 1)
    outer = np.array([[[s, y, zfun(s, y) - offset] for y in Y] for s in S])
    inner = outer.copy()
    inner[..., 2] += thick
    R, C = outer.shape[:2]
    V = np.concatenate([outer.reshape(-1, 3), inner.reshape(-1, 3)])
    n = R * C
    F = []
    for r in range(R - 1):
        for c in range(C - 1):
            a, b, cc, d = r * C + c, r * C + c + 1, (r + 1) * C + c + 1, (r + 1) * C + c
            F.append((a, d, cc, b))                     # outer (down)
            F.append((a + n, b + n, cc + n, d + n))     # inner (up)
    ring = [(0, c) for c in range(C)] + [(r, C - 1) for r in range(1, R)] + \
           [(R - 1, c) for c in range(C - 2, -1, -1)] + [(r, 0) for r in range(R - 2, 0, -1)]
    idx = [r * C + c for r, c in ring]
    for k in range(len(idx)):
        a, b = idx[k], idx[(k + 1) % len(idx)]
        F.append((a, b, b + n, a + n))
    # The first two faces per cell are the painted outside and primed inside.
    mat = [0, 1] * ((R-1)*(C-1)) + [1] * len(idx)
    md = G.MD(V, F, mat)
    return md.flipped()            # outward normals


def lower_wing_z(s, y):
    y = abs(y)
    c = G.wing_chord(y)
    x = np.clip((s - G.wing_le(y)) / c, 0, 1)
    return G.WING_Z - G.thick65(x, G.WING_T) * c + 0.004 * 4 * x * (1 - x) * c


tube = G.tube


# ----------------------------------------------------------------------------------------------------------------------
def build(M):
    """Build all exterior objects. Returns dict of named objects."""
    O = {}
    static = []

    # fuselage (+ pitot, antennas)
    fus, S, rings = G.fuselage()
    nose_bay = (2.72+G.GEAR_DS,3.96+G.GEAR_DS,-.170,.170)
    fus = detail.recess(fus,nose_bay,G.fus_bottom_z)
    well_materials = [M['bay_finish'], M['bay_finish'], M['chrome']]
    static.append(U.mesh_object(detail.well(nose_bay,G.fus_bottom_z,.18),'nose_bay',well_materials))
    static.append(U.mesh_object(detail.service_fittings(),'fittings',[M['skin'],M['chrome'],M['skin_dark']]))
    static.append(U.mesh_object(fus, 'fuselage', [M['skin'], M['skin_dark']], auto_angle=50))
    pit = G.MD(name='pitot')
    pit.add(G.revolve([(0.0, 0.0), (0.02, 0.010), (0.06, 0.012), (0.40, 0.016), (0.48, 0.024), (0.56, 0.040)],
                      (0.0, 0.0, 1.350), axis=(1, 0, 0), n=12, close1=False))
    static.append(U.mesh_object(pit, 'pitot', [M['chrome']], auto_angle=30))
    ant = G.MD()
    # dorsal blade (photo: centred ~8.78, top ~2.65, raked aft)
    zb_ = G.fus_top_z(8.72, 0) - 0.04
    ant.add(G.box_poly_extrude([(8.57, zb_), (8.87, zb_), (8.99, 2.64), (8.85, 2.655)], -0.012, 0.012, axis='y'))
    ant.add(G.box_poly_extrude([(2.70, 1.08), (2.92, 1.08), (2.98, 0.80), (2.88, 0.79)], -0.010, 0.010, axis='y'))
    # AoA vane + small blade on the belly
    ant.add(G.box_poly_extrude([(10.6, 0.93), (10.85, 0.93), (10.95, 0.78), (10.80, 0.78)], -0.010, 0.010, axis='y'))
    static.append(U.mesh_object(ant, 'antennas', [M['skin']], auto_angle=30))
    # small details: aft-fuselage side pipes, fin-root side fairings, arrestor hook
    det = G.MD()
    for sd in (1, -1):
        pts = [(s_, sd * (G.fus_surface_y(s_, z_) - 0.008), z_)
               for s_, z_ in zip(np.linspace(12.37, 13.84, 10), np.linspace(1.645, 1.620, 10))]
        det.add(tube(pts, 0.020, n=8))
        yb = G.fus_surface_y(11.05, 1.87) - 0.020
        det.add(G.revolve([(0.0, 0.0), (0.09, 0.030), (0.25, 0.042), (0.50, 0.040), (0.61, 0.026), (0.66, 0.0)],
                          (10.76, sd * yb, 1.87), axis=(1, 0, 0), n=12))
    zb0 = G.fus_bottom_z(12.45, 0)
    zb1 = G.fus_bottom_z(13.40, 0)
    det.add(G.box_poly_extrude([(12.45, zb0 + 0.02), (13.40, zb1 + 0.02), (13.50, zb1 - 0.055), (13.42, zb1 - 0.065),
                                (13.38, zb1 - 0.030), (12.45, zb0 - 0.028)], -0.022, 0.022, axis='y'))
    static.append(U.mesh_object(det, 'details', [M['skin']], auto_angle=40))
    static.append(U.mesh_object(G.tail_fairing(), 'tail_fairing', [M['chute_housing']], auto_angle=45))

    # intakes
    ir = G.intake_right()
    static.append(U.mesh_object(ir, 'intake_R', [M['skin'], M['skin_dark']], auto_angle=45))
    static.append(U.mesh_object(ir.mirrored(), 'intake_L', [M['skin'], M['skin_dark']], auto_angle=45))

    # wings (fixed) + LERX + tip tanks + fin + nozzles
    lx = G.lerx_right()
    static.append(U.mesh_object(lx, 'lerx_R', [M['skin']], auto_angle=30))
    static.append(U.mesh_object(lx.mirrored(), 'lerx_L', [M['skin']], auto_angle=30))
    wr = G.wing_right()
    main_bay = (7.93+G.GEAR_DS,8.17+G.GEAR_DS,.945,1.49)
    wr['wing'] = detail.recess(wr['wing'],main_bay,lower_wing_z)
    well = detail.well(main_bay,lower_wing_z,.044)
    static.append(U.mesh_object(well,'main_bay_R',well_materials))
    static.append(U.mesh_object(well.mirrored(),'main_bay_L',well_materials))
    for part,knuckles in detail.hinges().items():
        wr[part].add(knuckles)
    static.append(U.mesh_object(wr['wing'], 'wing_R', [M['skin']], auto_angle=35))
    static.append(U.mesh_object(wr['wing'].mirrored(), 'wing_L', [M['skin']], auto_angle=35))
    tr = G.tip_tank(1)
    static.append(U.mesh_object(tr, 'tank_R', [M['skin']], auto_angle=60))
    static.append(U.mesh_object(tr.mirrored(), 'tank_L', [M['skin']], auto_angle=60))
    fp = G.fin_parts()
    static.append(U.mesh_object(fp['fin'], 'fin', [M['skin']], auto_angle=35))
    for sd, n in ((-1, 1), (1, 2)):
        static.append(U.mesh_object(G.nozzle(sd), f'nozzle_shroud_{n}', [M['nozzle'], M['nozzle'], M['nozzle_in']],
                                    auto_angle=50))
    # nav light lenses on the tank sides, tail light, strobes (small domes)
    lens = {}
    for name, p, mat in (('L', (7.95, -G.TANK_Y - G.TANK_R + 0.004, G.TANK_Z), 'navlens_red'),
                         ('R', (7.95, G.TANK_Y + G.TANK_R - 0.004, G.TANK_Z), 'navlens_green')):
        d = G.revolve([(0, 0.035), (0.012, 0.03), (0.02, 0.0)], p, axis=(0, 1 if name == 'R' else -1, 0), n=12,
                      close0=False)
        lens[name] = U.mesh_object(d, f'navlens_{name}', [M[mat]], auto_angle=80)
        static.append(lens[name])
    # Runtime drives the landing lamps, navigation lamps and strobe sprites independently.
    lamps = G.MD()
    lens_mats = [M['chrome'], M['lamp_lens'], M['navlens_white'], M['strobe_cover']]
    mounts = [
        ((13.16, 0, 3.93), (1, 0, 0), .025, 2),
        ((9.30, 0, G.fus_top_z(9.30, 0)), (0, 0, 1), .036, 3),
        ((9.30, 0, G.fus_bottom_z(9.30, 0)), (0, 0, -1), .036, 3),
        ((6.30, -.66, 1.10), (-1, 0, 0), .048, 1),
        ((6.30, .66, 1.10), (-1, 0, 0), .048, 1),
    ]
    for pos, axis, r, slot in mounts:
        lamps.add(G.revolve([(0, r), (.008, r), (.014, r*.90)], pos, axis=axis, n=24), 0)
        lamps.add(G.revolve([(.014, r*.86), (.023, r*.75), (.031, r*.35), (.032, 0)], pos, axis=axis, n=24), slot)
    static.append(U.mesh_object(lamps, 'lamp_housings', lens_mats))
    airframe = U.join(static, 'airframe')
    O['airframe'] = airframe

    # ---------------------------------------------------------------- control surfaces
    def control(md, name, mats, p0, p1, z_hint=(0, 0, 1), **props):
        o = U.mesh_object(md, name, mats, auto_angle=35)
        a, b = Vector(G.bl(*p0)), Vector(G.bl(*p1))
        U.set_origin_basis(o, (a + b) / 2, b - a, z_hint)
        U.set_prop(o, **props)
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
        p0, p1 = hinge(G.Y_AIL0, G.Y_AIL1, G.TEF_C)
        control(mir(wr['aileron']), f'ctl_aileron_{side}', [M['skin']], p0, p1)
        p0, p1 = hinge(G.Y_FLAP0, G.Y_FLAP1, G.TEF_C)
        control(mir(wr['flap']), f'ctl_flap_{side}', [M['skin']], p0, p1)
        p0, p1 = hinge(G.Y_LEF0, G.Y_LEF1, G.LEF_C)
        control(mir(wr['lef']), f'ctl_lef_{side}', [M['skin']], p0, p1)
        # stabilator: pivot axis along the anhedral span line through the pivot station
        ya, yb = G.STAB_Y0, G.STAB_Y1
        pa = np.array([G.STAB_PIVOT_S, ya, G.stab_z(ya)])
        pb = np.array([G.STAB_PIVOT_S, yb, G.stab_z(yb)])
        if sd < 0:
            pa, pb = np.array([pb[0], -pb[1], pb[2]]), np.array([pa[0], -pa[1], pa[2]])
        o = control(mir(G.stabilator_right()), f'ctl_stabilator_{side}', [M['skin']], pa, pb)
        # move the stabilator origin to the fuselage side end of the axis (pivot point), keep the axis
        # speedbrake (belly, hinge at the front edge, opens down)
        sb = conform_panel(6.58, 7.34, 0.10, 0.42, lambda s, y: G.fus_bottom_z(s, y), thick=0.014, ns=6, ny=4)
        detail.door_ribs(sb,(6.58,7.34,.10,.42),G.fus_bottom_z)
        sbm = sb if sd > 0 else sb.mirrored()
        y0 = 0.10 if sd > 0 else -0.42
        y1 = 0.42 if sd > 0 else -0.10
        control(sbm, f'ctl_speedbrake_{side}', [M['skin'],M['bay_finish']], (6.58, y0, G.fus_bottom_z(6.58, 0.26)),
                (6.58, y1, G.fus_bottom_z(6.58, 0.26)), open_angle=0.80)
    p0, p1 = G.rudder_hinge()
    control(fp['rudder'], 'ctl_rudder', [M['skin']], p0, p1, z_hint=(0, -1, 0))

    # ---------------------------------------------------------------- canopy + windscreen
    O.update(build_canopy(M))

    # ---------------------------------------------------------------- landing gear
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
    E_('contact_main_L', G.MAIN_AXLE[0], -G.MAIN_WHEEL_Y, 0.0)
    E_('contact_main_R', G.MAIN_AXLE[0], G.MAIN_WHEEL_Y, 0.0)
    E_('engine_1', 11.4, -G.NOZ_Y, G.NOZ_Z)
    E_('engine_2', 11.4, G.NOZ_Y, G.NOZ_Z)
    E_('nozzle_1', G.NOZ_EXIT, -G.NOZ_Y, G.NOZ_Z)
    E_('nozzle_2', G.NOZ_EXIT, G.NOZ_Y, G.NOZ_Z)
    E_('light_nav_L', 7.95, -(G.TANK_Y + G.TANK_R + 0.02), G.TANK_Z)
    E_('light_nav_R', 7.95, G.TANK_Y + G.TANK_R + 0.02, G.TANK_Z)
    E_('light_tail', 13.16, 0.0, 3.93)
    E_('light_strobe_top', 9.30, 0.0, G.fus_top_z(9.30, 0) + 0.04)
    E_('light_strobe_bottom', 9.30, 0.0, G.fus_bottom_z(9.30, 0) - 0.04)
    E_('light_landing_L', 6.30, -0.66, 1.10)
    E_('light_landing_R', 6.30, 0.66, 1.10)
    E_('light_taxi', 3.53 + G.GEAR_DS, 0.0, 0.80, parent=O['gear_nose'])
    # display smoke: oil sprayed into the exhaust, the trails leave the nozzles (0.25 m aft of the exit)
    E_('smoke_L', G.NOZ_EXIT + 0.25, -G.NOZ_Y, G.NOZ_Z)
    E_('smoke_R', G.NOZ_EXIT + 0.25, G.NOZ_Y, G.NOZ_Z)
    O.update(E)
    return O


# ----------------------------------------------------------------------------------------------------------------------
def build_canopy(M):
    O = {}
    S_ws = np.linspace(4.05, G.WS_BOW, 8)
    S_cn = np.linspace(G.WS_BOW + 0.012, G.CANOPY_GLASS_END, 12)
    # windscreen: glass loft + bow frame
    ws = G.grid(np.array([G.canopy_section(s) for s in S_ws]))
    ws_o = U.mesh_object(ws.set_mat(0), 'windscreen', [M['canopy_glass']], auto_angle=None)
    frames = G.MD()
    # windscreen bow (arch) and canopy sill rails: thin strips just outside the glass
    bow = [G.canopy_section(s, lift=0.012) for s in (G.WS_BOW - 0.05, G.WS_BOW + 0.03)]
    frames.add(G.grid(np.array(bow)))
    frames.add(G.grid(np.array([G.canopy_section(s, lift=0.012) for s in (G.WS_BOW - 0.05, G.WS_BOW + 0.03)]),
                      flip=True))
    O['windscreen'] = ws_o
    frames.add(detail.canopy_hardware(False))
    frame_mats = [M['canopy_frame'], M['chrome'], M['skin_dark']]
    fr = U.mesh_object(frames, 'windscreen_frame', frame_mats, auto_angle=None)
    U.parent_keep(fr, ws_o)
    # canopy (moving): glass + aft frame
    cn = G.grid(np.array([G.canopy_section(s) for s in S_cn]))
    cg = U.mesh_object(cn.set_mat(0), 'canopy_glass', [M['canopy_glass']], auto_angle=None)
    cf = G.MD()
    # aft bow at the end of the glass, then the opaque aft fairing down onto the spine (two-sided)
    aft = [G.canopy_section(s, lift=0.010) for s in (G.CANOPY_GLASS_END - 0.04, G.CANOPY_GLASS_END + 0.03)]
    cf.add(G.grid(np.array(aft)))
    cf.add(G.grid(np.array(aft), flip=True))
    fair = [G.canopy_section(s, lift=0.002) for s in np.linspace(G.CANOPY_GLASS_END, G.CK_S1, 9)]
    cf.add(G.grid(np.array(fair)))
    cf.add(G.grid(np.array([G.canopy_section(s, lift=-0.010) for s in np.linspace(G.CANOPY_GLASS_END, G.CK_S1, 9)]),
                  flip=True))
    # sill rails (both sides): strips from the rim up 4 cm along the canopy
    for sd in (1, -1):
        rows = []
        for s in np.linspace(G.WS_BOW, 6.45, 12):
            sec = G.canopy_section(s, lift=0.0)
            i0 = 0 if sd < 0 else len(sec) - 1
            i1 = 1 if sd < 0 else len(sec) - 2
            p0 = sec[i0] + np.array([0, sd * 0.012, 0])
            p1 = sec[i0] + (sec[i1] - sec[i0]) * 0.45 + np.array([0, sd * 0.012, 0])
            rows.append([p0, p1])
        rail = G.grid(np.array(rows), flip=sd < 0)
        cf.add(rail)
    cf.add(detail.canopy_hardware(True))
    canopy = U.mesh_object(cf, 'canopy', frame_mats, auto_angle=None)
    h = Vector(G.bl(*G.CANOPY_HINGE))
    U.set_origin_basis(canopy, h, (1, 0, 0))
    U.set_prop(canopy, open_angle=0.85)
    U.parent_keep(cg, canopy)
    O['canopy'] = canopy
    O['canopy_glass'] = cg
    return O


# ----------------------------------------------------------------------------------------------------------------------
def build_gear(M):
    O = {}
    D = G.GEAR_DS     # leg details below are placed relative to the first build's nose station (3.63)
    # nose leg (retracts forward about +X)
    nl = G.MD()
    piv, ax = G.NOSE_PIVOT, G.NOSE_AXLE
    nl.add(G.cylinder((piv[0], 0, piv[2] + 0.02), (3.60 + D, 0, 0.60), 0.055, n=14).set_mat(0))
    nl.add(G.cylinder((3.60 + D, 0, 0.64), (3.62 + D, 0, 0.33), 0.038, n=12).set_mat(1))
    for sd in (1, -1):
        nl.add(G.box((3.625 + D, sd * 0.088, 0.30), (0.07, 0.022, 0.20)).set_mat(0))
    nl.add(G.box((3.61 + D, 0, 0.405), (0.10, 0.20, 0.04)).set_mat(0))
    nl.add(G.box((3.50 + D, 0, 0.47), (0.03, 0.04, 0.22)).set_mat(0))          # torque link
    nl.add(G.cylinder((3.55 + D, 0, 1.24), (3.36 + D, 0, 0.98), 0.025, n=8).set_mat(0))   # drag brace
    lamp = G.revolve([(0.0, 0.05), (0.06, 0.05), (0.07, 0.0)], (3.565 + D, 0, 0.80), axis=(-1, 0, 0), n=12, close0=True)
    nl.add(lamp.set_mat(2))
    nl.add(detail.leg_fittings(3.60+D,0,1,nose=True))
    leg = U.mesh_object(nl, 'gear_nose', [M['gear'], M['chrome'], M['lamp_lens'], M['tire']], auto_angle=40)
    U.set_origin_basis(leg, Vector(G.bl(*piv)), (1, 0, 0))
    U.set_prop(leg, retract_angle=math.radians(97))
    O['gear_nose'] = leg
    wn = U.mesh_object(G.tire(ax, R=G.NOSE_R, W=G.NOSE_W, rim_r=0.12, n=40), 'wheel_nose', [M['tire'], M['gear']],
                       auto_angle=50)
    U.set_origin_basis(wn, Vector(G.bl(*ax)), (1, 0, 0))
    U.parent_keep(wn, leg)
    nlax = G.cylinder((ax[0], -0.10, ax[2]), (ax[0], 0.10, ax[2]), 0.022, n=8)
    a = U.mesh_object(nlax, 'nose_axle', [M['chrome']])
    U.parent_keep(a, leg)
    # nose doors: belly, hinged at the outer edges, open while the leg is down
    for side, sd in (('L', -1), ('R', 1)):
        y0, y1 = (0.0, 0.17) if sd > 0 else (-0.17, 0.0)
        d = conform_panel(2.72 + D, 3.96 + D, y0 + 0.004 * sd, y1 + 0.004 * sd, lambda s, y: G.fus_bottom_z(s, y), ns=8, ny=3)
        detail.door_ribs(d,(2.72+D,3.96+D,y0+.004*sd,y1+.004*sd),G.fus_bottom_z)
        door = U.mesh_object(d, f'gear_door_nose_{side}', [M['skin'],M['bay_finish']], auto_angle=40)
        hy = 0.17 * sd
        zz = G.fus_bottom_z(3.3 + D, 0.17)
        axis = (0, -1, 0) if sd > 0 else (0, 1, 0)     # positive = inner edge down
        U.set_origin_basis(door, Vector(G.bl(3.34 + D, hy, zz)), axis)
        U.set_prop(door, open_angle=math.radians(88), sequence='leg')
        O[door.name] = door

    # main legs (retract inboard about the longitudinal axis)
    for side, sd in (('L', -1), ('R', 1)):
        px, py, pz = G.MAIN_PIVOT
        py *= sd
        axy = G.MAIN_AXLE[1] * sd
        ml = G.MD()
        ml.add(G.cylinder((px, py, pz + 0.02), (px, axy, 0.50), 0.062, n=14).set_mat(0))
        ml.add(G.cylinder((px, axy, 0.54), (px, axy, 0.255), 0.046, n=12).set_mat(1))
        ml.add(G.cylinder((px, axy + 0.03 * sd, G.MAIN_STATIC), (px, (G.MAIN_WHEEL_Y - 0.05) * sd, G.MAIN_STATIC), 0.036,
                          n=10).set_mat(0))
        ml.add(G.box((px - 0.09, axy, 0.42), (0.03, 0.04, 0.24)).set_mat(0))
        # strut fairing door (outboard of the strut)
        ml.add(G.box_poly_extrude([(px - 0.20, 1.04), (px + 0.20, 1.04), (px + 0.17, 0.48), (px - 0.17, 0.48)],
                                  (G.MAIN_PIVOT[1] + 0.075) * sd, (G.MAIN_PIVOT[1] + 0.09) * sd, axis='y').set_mat(0))
        ml.add(detail.leg_fittings(px,axy,sd))
        leg = U.mesh_object(ml, f'gear_main_{side}', [M['gear'], M['chrome'], M['gear'], M['tire']], auto_angle=40)
        axis = (0, 1, 0) if sd > 0 else (0, -1, 0)
        U.set_origin_basis(leg, Vector(G.bl(px, py, pz)), axis)
        U.set_prop(leg, retract_angle=math.radians(96))
        O[leg.name] = leg
        wc = (px, G.MAIN_WHEEL_Y * sd, G.MAIN_STATIC)
        w = U.mesh_object(G.tire(wc, R=G.MAIN_R, W=G.MAIN_W, rim_r=0.15, n=44), f'wheel_main_{side}', [M['tire'], M['gear']],
                          auto_angle=50)
        U.set_origin_basis(w, Vector(G.bl(*wc)), (1, 0, 0))
        U.parent_keep(w, leg)
        # wheel-well door under the wing root, hinged at its inner edge, open only while the gear travels
        y0, y1 = (0.92, 1.52)
        d = conform_panel(7.92 + G.GEAR_DS, 8.72 + G.GEAR_DS, y0, y1, lambda s, y: lower_wing_z(s, y), ns=6, ny=4)
        detail.door_ribs(d,(7.92+D,8.72+D,y0,y1),lower_wing_z)
        if sd < 0:
            d = d.mirrored()
        door = U.mesh_object(d, f'gear_door_main_{side}', [M['skin'],M['bay_finish']], auto_angle=40)
        axis = (0, 1, 0) if sd > 0 else (0, -1, 0)
        U.set_origin_basis(door, Vector(G.bl(8.32 + G.GEAR_DS, 0.92 * sd, lower_wing_z(8.32 + G.GEAR_DS, 0.92))), axis)
        U.set_prop(door, open_angle=math.radians(95), sequence='cycle')
        O[door.name] = door
    return O


# ----------------------------------------------------------------------------------------------------------------------
def build_interior_lite(M):
    """Light cockpit stand-in (parent empty 'interior_lite'): tub, panel, glareshield, seat, stick, pilot."""
    root = U.empty('interior_lite', (0, 0, 0), size=0.2)
    md = G.MD()
    # tub: U-shaped liner from the rim down to the floor, closed fore and aft
    rows = []
    S = np.linspace(G.CK_S0 + 0.01, G.CK_S1 - 0.01, 12)
    for s in S:
        ry, rz = G.rim(s)
        ry -= 0.012
        pts = [(s, -ry, rz - 0.005), (s, -ry, 1.55), (s, -ry * 0.7, 1.40), (s, ry * 0.7, 1.40), (s, ry, 1.55),
               (s, ry, rz - 0.005)]
        rows.append(pts)
    tub = G.grid(np.array(rows), flip=True)
    md.add(tub.set_mat(0))
    for s, fl in ((S[0], False), (S[-1], True)):
        ry, rz = G.rim(s)
        wall = G.box_poly_extrude([(-ry, rz), (-ry, 1.55), (-ry * 0.7, 1.40), (ry * 0.7, 1.40), (ry, 1.55), (ry, rz)],
                                  s - 0.01, s + 0.01, axis='s')
        md.add(wall.set_mat(0))
    # instrument panel + glareshield
    # (positions as in cockpit.py: panel face at s 4.78, hood from 4.34)
    md.add(G.box_poly_extrude([(-0.32, 1.62), (0.32, 1.62), (0.32, 2.00), (-0.32, 2.00)], 4.74, 4.78, axis='s').set_mat(0))
    md.add(G.box_poly_extrude([(4.34, 2.02), (4.78, 2.02), (4.84, 1.99), (4.34, 1.99)], -0.32, 0.32, axis='y').set_mat(0))
    # seat
    md.add(G.box((5.70, 0, 1.62), (0.45, 0.46, 0.14)).set_mat(1))
    md.add(G.box_poly_extrude([(5.68, 1.60), (5.90, 1.60), (6.02, 2.28), (5.82, 2.30)], -0.24, 0.24, axis='y').set_mat(1))
    # stick
    md.add(G.cylinder((5.30, 0, 1.45), (5.32, 0, 1.80), 0.018, n=8).set_mat(1))
    lite = U.mesh_object(md, 'interior_lite_mesh', [M['interior'], M['seat']], auto_angle=30)
    U.parent_keep(lite, root)
    # pilot: torso, helmet, arms (simple)
    pl = G.MD()
    shoulders = []
    angle = np.linspace(0, math.tau, 16, endpoint=False)
    for z, station, depth, width in ((1.71,5.72,.13,.17),(1.91,5.70,.15,.18),
                                      (2.11,5.72,.14,.22),(2.19,5.72,.12,.16),(2.22,5.71,.09,.10)):
        shoulders.append(np.column_stack((station+depth*np.cos(angle), width*np.sin(angle), np.full(16,z))))
    pl.add(G.grid(shoulders,wrap=True,cap0=True,cap1=True),0)
    for side in (-1,1):
        strap = [(5.82,side*.106,2.18),(5.74,side*.115,2.208),(5.64,side*.109,2.174),
                 (5.598,side*.105,2.10),(5.566,side*.09,1.94)]
        pl.add(G.grid([[np.asarray(pt)-[0,.016,0],np.asarray(pt)+[0,.016,0]] for pt in strap]),2)
    pl.add(G.box((5.45, 0, 1.73), (0.55, 0.32, 0.16)).set_mat(0))
    for sd in (1, -1):
        pl.add(G.cylinder((5.68, sd * 0.22, 2.12), (5.40, sd * 0.18, 1.86), 0.05, n=8).set_mat(0))
        pl.add(G.cylinder((5.18, sd * 0.12, 1.75), (5.00, sd * 0.12, 1.45), 0.06, n=8).set_mat(0))
    pl.add(G.revolve([(0.0, 0.0), (0.03, 0.08), (0.10, 0.13), (0.20, 0.145), (0.28, 0.12), (0.32, 0.0)],
                     (5.67, 0, 2.22), axis=(0, 0, 1), n=16).set_mat(1))
    # Wraparound visor on the forward hemisphere, visible through the closed glazing.
    visor = []
    for z,radius,opening in ((2.365,.139,.90),(2.393,.147,1.20),(2.430,.149,1.24),(2.463,.143,1.05)):
        arc = np.linspace(-opening,opening,19)
        visor.append(np.column_stack((5.67-radius*np.cos(arc),radius*np.sin(arc),np.full(19,z))))
    pl.add(G.grid(visor,flip=True),2)
    pilot = U.mesh_object(pl, 'pilot', [M['pilot_suit'], M['pilot_helmet'], M['pilot_trim']], auto_angle=40)
    U.parent_keep(pilot, root)
    return root
