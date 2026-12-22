"""Assemble the F-22 exterior objects (geometry only; materials are replaced by the skin pipeline later).

Visual references consulted for the exterior artwork:
Lockheed Martin F-22A Raptor 3-view line drawing.jpg — U.S. Air Force, Public domain.
https://commons.wikimedia.org/wiki/File:Lockheed_Martin_F-22A_Raptor_3-view_line_drawing.jpg
220606-F-PW483-007.jpg — Senior Airman Jessi Monte, Public domain.
https://commons.wikimedia.org/wiki/File:220606-F-PW483-007.jpg
02-4032 Lockheed Martin F-22A Raptor 1st Fighter Wing at Joint Base Langley-Eustis (54039443744).jpg — Tomás Del Coro, CC BY-SA 2.0.
https://commons.wikimedia.org/wiki/File:02-4032_Lockheed_Martin_F-22A_Raptor_1st_Fighter_Wing_at_Joint_Base_Langley-Eustis_(54039443744).jpg
F 22 Raptor Tail Feathers photo Don Ramey Logan.jpg — Don Ramey Logan, CC BY-SA 4.0.
https://commons.wikimedia.org/wiki/File:F_22_Raptor_Tail_Feathers_photo_Don_Ramey_Logan.jpg
An F-22 Raptor conducts an aerial refueling mission 140807-F-IG195-010 (14729414099).jpg — Staff Sgt. Stephany Richards, U.S. Department of Defense, Public domain.
https://commons.wikimedia.org/wiki/File:An_F-22_Raptor_conducts_an_aerial_refueling_mission_140807-F-IG195-010_(14729414099).jpg
A F-22 Raptor performs a vertical take off (33048702564).jpg — Airman 1st Class Cody Miller, 325th Fighter Wing Public Affairs, Public domain.
https://commons.wikimedia.org/wiki/File:A_F-22_Raptor_performs_a_vertical_take_off_(33048702564).jpg
Airmen ensure F-22 provides lethal, decisive airpower 150126-F-BW907-095.jpg — Tech. Sgt. Beatrice Brown, Public domain.
https://commons.wikimedia.org/wiki/File:Airmen_ensure_F-22_provides_lethal,_decisive_airpower_150126-F-BW907-095.jpg
"""
import bpy
import bmesh

import geom as G
import oml as O


def mat(name, color, metallic=0.0, roughness=0.5, alpha=None, emission=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = roughness
    m.diffuse_color = (*color, 1)
    m.metallic, m.roughness = metallic, roughness
    if emission is not None:
        p.inputs['Emission Color'].default_value = (*emission[:3], 1)
        p.inputs['Emission Strength'].default_value = emission[3] if len(emission) > 3 else 1.0
    if alpha is not None:
        p.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    return m


def base_materials():
    return {
        'skin': mat('f22_skin', (0.30, 0.315, 0.33), 0.2, 0.5),
        'dark': mat('f22_dark', (0.02, 0.02, 0.022), 0.0, 0.7),
        'hot': mat('f22_nozzle', (0.038, 0.041, 0.047), 0.72, 0.50),
        'bay': mat('f22_bay', (0.62, 0.63, 0.62), 0.0, 0.6),
        'duct': mat('f22_duct', (0.035, 0.037, 0.04), 0.0, 0.75),
    }


def canopy_material(name, alpha=0.50):
    # Linear RGB for sRGB #392f22. A warm specular reflection sits above smoked acrylic.
    glass = mat(name, (0.041, 0.0284, 0.016), 0.68, 0.095, alpha=alpha)
    glass.node_tree.nodes['Principled BSDF'].inputs['Specular Tint'].default_value = (1.0, 0.73, 0.40, 1)
    return glass


def build(preview=False):
    import fuselage as F
    import surfaces as SF
    import aft as A
    import canopy as CN
    import extras as X
    M = base_materials()
    M['glow'] = mat('f22_ab_glow', (0.05, 0.03, 0.02), 0.0, 0.6, emission=(1.0, 0.45, 0.15, 0.0))
    mats = [M['skin'], M['dark'], M['hot'], M['bay'], M['duct'], M['glow'],
            mat('f22_window', (0.045, 0.051, 0.052), 0.25, 0.28)]
    objs = {}
    bm, st = F.build_fuselage()
    for sign in (1, -1):
        w = SF.build_wing(sign, [M['skin']])
        G.join_bm(bm, w['fixed'])
        for k in ('lef', 'flaperon', 'aileron'):
            objs[w[k].name] = w[k]
        fixed, rud = SF.build_fin(sign, [M['skin']])
        G.join_bm(bm, fixed)
        objs[rud.name] = rud
        stab = SF.build_stab(sign, [M['skin']])
        objs[stab.name] = stab
    G.join_bm(bm, A.build_booms())
    G.join_bm(bm, A.build_stinger())
    for sign in (1, -1):
        G.join_bm(bm, A.build_nozzle_static(sign))
    bulk = A.build_bulkhead()
    glow = bmesh.new()
    G.join_bm(glow, bulk)
    bmesh.ops.delete(glow, geom=[f for f in glow.faces if f.material_index != A.M_GLOW], context='FACES')
    bmesh.ops.delete(bulk, geom=[f for f in bulk.faces if f.material_index == A.M_GLOW], context='FACES')
    G.join_bm(bm, bulk)
    G.weld(bm, 1e-5)
    bm.normal_update()
    # ---------------- landing gear, bays and doors
    import gear as GR
    M['gear'] = mat('f22_gear', (0.78, 0.79, 0.78), 0.05, 0.42)
    M['tire'] = mat('f22_tire', (0.035, 0.035, 0.035), 0.0, 0.85)
    M['hub'] = mat('f22_hub', (0.62, 0.63, 0.63), 0.5, 0.35)
    M['chrome'] = mat('f22_chrome', (0.85, 0.86, 0.88), 1.0, 0.12)
    M['lens'] = mat('f22_lens', (0.8, 0.82, 0.85), 0.0, 0.05, emission=(1.0, 0.97, 0.9, 0.0))
    door_objs, bay = GR.cut_doors(bm, [M['skin'], M['bay']])
    for ob in door_objs:
        objs[ob.name] = ob
    for f in bay.faces:
        f.material_index = F.M_DARK if f.material_index == 1 else A.M_BAY
    G.join_bm(bm, bay)
    # Fixed glazing surrounds, ducts, access details and tub share the exterior atlas.
    tub = CN.build_tub()
    for f in tub.faces:
        f.material_index = F.M_DARK
    G.join_bm(bm, tub)
    ducts = F.build_ducts(st)
    F.cut_skin_in_ducts(bm, ducts)
    G.join_bm(bm, ducts)
    G.join_bm(bm, X.build_skin_details())
    gmats = [M['gear'], M['tire'], M['hub'], M['skin'], M['chrome'], M['lens'], M['bay']]
    gobjs = GR.build_gear(gmats)
    objs.update(gobjs)
    for part in ('gear_nose_steer', 'gear_nose_brace'):
        G.set_parent(gobjs[part], gobjs['gear_nose'])
    for w, g in (('wheel_nose', 'gear_nose_steer'), ('wheel_main_L', 'gear_main_L'), ('wheel_main_R', 'gear_main_R')):
        G.set_parent(gobjs[w], gobjs[g])
    G.smooth_sharp(bm, 32)
    objs['airframe'] = G.new_object('airframe', bm, mats)
    # afterburner glow faces: one object per engine (engine 1 = left)
    for idx, sgn in ((1, -1), (2, 1)):
        gb = bmesh.new()
        G.join_bm(gb, glow)
        bmesh.ops.delete(gb, geom=[f for f in gb.faces if (f.calc_center_median().x > 0) != (sgn > 0)], context='FACES')
        for f in gb.faces:
            f.material_index = 0
        objs[f'ab_glow_{idx}'] = G.new_object(f'ab_glow_{idx}', gb, [M['glow']])
    for idx, sgn in ((1, -1), (2, 1)):
        for up in (True, False):
            fb = A.build_flap(sgn, up)
            name = f'nozzle_flap_{"upper" if up else "lower"}_{idx}'
            zh = A.FLAP_PIVOT_U if up else A.FLAP_PIVOT_L
            sh = A.S_HINGE_U if up else A.S_HINGE_L
            from geom import Y
            objs[name] = G.pivot_object(name, fb, (sgn * A.NOZ_XC, Y(sh), zh), (1, 0, 0), (0, 0, 1),
                                        materials=[M['skin'], M['dark'], M['hot']])
    import canopy as CN
    from geom import Y
    M['glass'] = canopy_material('f22_canopy')
    M['frame'] = mat('f22_canopy_frame', (0.031, 0.035, 0.038), 0.12, 0.67)
    cb = CN.build_canopy()
    G.smooth_sharp(cb, 50)
    sb = bmesh.new()
    G.join_bm(sb, cb)
    bmesh.ops.delete(sb, geom=[f for f in sb.faces if f.material_index != CN.M_SILL], context='FACES')
    bmesh.ops.delete(cb, geom=[f for f in cb.faces if f.material_index == CN.M_SILL], context='FACES')
    for f in sb.faces:
        f.material_index = 0
    hinge = ((0, Y(CN.HINGE_S), O.can_zs(O.S_CAN1) - 0.06), (1, 0, 0), (0, 0, 1))
    objs['canopy'] = G.pivot_object('canopy', cb, *hinge, materials=[M['glass'], M['frame']])
    objs['canopy_sill'] = G.pivot_object('canopy_sill', sb, *hinge, materials=[M['skin']])
    G.set_parent(objs['canopy_sill'], objs['canopy'])
    objs['cockpit_tub'] = G.empty('cockpit_tub', (0, 0, 0))
    objs['ducts'] = G.empty('ducts', (0, 0, 0))
    for ob in objs.values():
        if ob.type == 'MESH' and ob.name.startswith(('ctl_', 'nozzle_')):
            b2 = bmesh.new()
            b2.from_mesh(ob.data)
            G.smooth_sharp(b2, 32)
            b2.to_mesh(ob.data)
            b2.free()
    return objs
