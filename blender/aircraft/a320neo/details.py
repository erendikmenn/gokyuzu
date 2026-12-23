"""Antennas, probes, light fixtures (+ light empties for the rig), wipers."""
import math
import numpy as np
import bpy
from mathutils import Matrix, Vector
import geo
import layout as LY
import details_layout as DL


def surf_pt(s, th, off=0.0):
    y, z = LY.surface(s, th)
    n = LY.normal(np.array([s]), np.array([th]))[0]
    p = np.array([float(y), geo.S_CG - s, float(z)])
    return p + n * off, n


def top_pt(s, off=0.0):
    return surf_pt(s, 0.0, off)


def bottom_pt(s, off=0.0):
    return surf_pt(s, math.pi, off)


def blade_antenna(name, s, th, col, mat, h=0.26, chord=0.30, sweep=0.14, thick=0.028):
    """Swept blade antenna standing on the skin at (s, th), pointing along the surface normal."""
    base, n = surf_pt(s, th, -0.01)
    n = n / np.linalg.norm(n)
    fwd = np.array([0.0, 1.0, 0.0])
    side = np.cross(n, fwd)
    side /= np.linalg.norm(side)
    fwd = np.cross(side, n)
    rings = []
    for k, t in enumerate(np.linspace(0, 1, 6)):
        c = chord * (1 - 0.55 * t)
        sw = sweep * t
        z = h * t
        ring = []
        for a in np.linspace(0, 2 * math.pi, 14, endpoint=False):
            x = -c / 2 * math.cos(a) - sw
            w = thick * (1 - 0.5 * t) * math.sin(a) * (0.5 + 0.5 * math.cos(a) ** 2 * 0 + 0.5)
            ring.append(base + fwd * x + side * w + n * z)
        rings.append(ring)
    o = geo.grid_mesh(name, np.array(rings), closed=True, col=col, mat=mat, cap1=True)
    return o


BURNT, STEEL = (0.50, 0.38, 0.27), (1.5, 1.45, 1.4)         # tints of the `exhaust` metal: heated probe, bare steel


def probe_frame(s, z, side):
    p, n = surf_pt(s, LY.theta_at(s, z, side), 0.0)
    fwd = np.array([0.0, 1.0, 0.0]) - n * n[1]
    fwd /= np.linalg.norm(fwd)
    return p, n, fwd, np.cross(n, fwd)


def pitot(name, s, z, side, col, mat, reach=0.10, length=0.13):
    """Pitot head: pointed base plate, swept mast, straight tube to the front (photograph of an A320neo's)."""
    p, n, f, b = probe_frame(s, z, side)
    plate = [p + f * x + b * y for x, y in ((0.105, 0), (0.05, 0.034), (-0.03, 0.036), (-0.055, 0), (-0.03, -0.036), (0.05, -0.034))]
    base = geo.grid_mesh(name + '_base', np.array([[q - n * 0.01 for q in plate], [q + n * 0.007 for q in plate]]), closed=True, col=col, mat=mat, cap1=True,
                         sharp_rows=(1,))
    rings = []
    for t in np.linspace(0, 1, 4):
        c, w, o = 0.052 - 0.014 * t, 0.014 - 0.005 * t, p + n * (0.005 + reach * t) + f * (0.075 * t)
        rings.append([o + f * c * math.cos(a) + b * w * math.sin(a) for a in np.linspace(0, 2 * math.pi, 10, endpoint=False)])
    mast = geo.grid_mesh(name + '_mast', np.array(rings), closed=True, col=col, mat=mat, cap1=True)
    k = p + n * (0.005 + reach) + f * 0.035
    tube = geo.cylinder(name + '_tube', k, k + f * (0.05 + length), 0.0135, 0.011, n=10, col=col, mat=mat)
    return geo.tint(geo.join([base, mast, tube], name), BURNT)


def aoa_vane(name, s, z, side, col, mat):
    p, n, f, b = probe_frame(s, z, side)
    hub = geo.cylinder(name + '_b', p - n * 0.005, p + n * 0.012, 0.038, 0.034, n=16, col=col, mat=mat)
    pts = [p + n * 0.008 + f * 0.018, p + n * 0.085 - f * 0.020, p + n * 0.085 - f * 0.075, p + n * 0.008 - f * 0.050]
    v = [q + b * 0.006 for q in pts] + [q - b * 0.006 for q in pts]
    faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    vane = geo.mesh_object(name + '_v', np.array(v), faces, col=col, mat=mat, smooth=False)
    geo.orient_outward_simple(vane)
    return geo.tint(geo.join([hub, vane], name), STEEL)


def dome(name, center, normal, r, col, mat, h=None, n=16):
    """Hemispherical lens (beacon/strobe cover)."""
    h = h or r
    normal = np.asarray(normal, float)
    normal /= np.linalg.norm(normal)
    tmp = np.array([1.0, 0, 0]) if abs(normal[0]) < 0.9 else np.array([0, 1.0, 0])
    u = np.cross(normal, tmp)
    u /= np.linalg.norm(u)
    v = np.cross(normal, u)
    rings = []
    for k in range(7):
        a = (math.pi / 2) * k / 6
        rr = r * math.cos(a)
        zz = h * math.sin(a)
        ring = [center + normal * zz + (u * math.cos(b) + v * math.sin(b)) * max(rr, 1e-4)
                for b in np.linspace(0, 2 * math.pi, n, endpoint=False)]
        rings.append(ring)
    return geo.grid_mesh(name, np.array(rings), closed=True, col=col, mat=mat, cap0=True)


def build(col, mats, lod=False):
    out = {}
    anten = mats['antenna']
    probe = mats['exhaust']
    objs = []
    # --- antennas (AC fig 2-11-0-991-003)
    objs.append(blade_antenna('ant_vhf1', DL.VHF1, 0.0, col, anten, h=0.36, chord=0.36, sweep=0.17))
    objs.append(blade_antenna('ant_vhf3', 23.2, 0.0, col, anten, h=0.30, chord=0.34))
    objs.append(blade_antenna('ant_vhf2', 21.6, math.pi, col, anten, h=0.26, chord=0.30))
    objs.append(blade_antenna('ant_atc_top', 7.3, 0.0, col, anten, h=0.10, chord=0.14, sweep=0.03, thick=0.02))
    objs.append(blade_antenna('ant_tcas_top', 9.6, 0.0, col, anten, h=0.06, chord=0.20, sweep=0.0, thick=0.05))
    objs.append(blade_antenna('ant_elt', 26.8, 0.0, col, anten, h=0.14, chord=0.16, sweep=0.04, thick=0.02))
    objs.append(blade_antenna('ant_atc1', 6.3, math.pi, col, anten, h=0.10, chord=0.14, sweep=0.03, thick=0.02))
    objs.append(blade_antenna('ant_dme1', 7.9, math.pi, col, anten, h=0.10, chord=0.14, sweep=0.03, thick=0.02))
    objs.append(blade_antenna('ant_dme2', 9.6, math.pi - 0.12, col, anten, h=0.10, chord=0.14, sweep=0.03, thick=0.02))
    objs.append(blade_antenna('ant_tcas_bot', 10.2, math.pi, col, anten, h=0.06, chord=0.20, sweep=0.0, thick=0.05))
    objs.append(blade_antenna('ant_marker', 24.5, math.pi, col, anten, h=0.05, chord=0.40, sweep=0.0, thick=0.06))
    for i, s in enumerate((3.95, 4.15)):
        p, n = top_pt(s, 0.0)
        objs.append(geo.cylinder(f'ant_gps{i}', p - n * 0.01, p + n * 0.018, 0.075, 0.06, n=16, col=col, mat=anten))
    # drain masts under the belly
    for s in (9.05, 25.85):
        objs.append(blade_antenna(f'drain_{s:.0f}', s, 3.05, col, anten, h=0.15, chord=0.13, sweep=0.06, thick=0.03))
    # --- probes: angle of attack, pitot heads, the ringed probe behind the door and static ports, total air temperature
    for side in (1, -1):
        objs.append(aoa_vane(f'aoa_{side}', *DL.AOA, side, col, probe))
        for k, (s, z) in enumerate(DL.PITOT if side < 0 else DL.PITOT[:1]):
            objs.append(pitot(f'pitot_{side}_{k}', s, z, side, col, probe))
        s, z = DL.RINGED[0]
        objs.append(pitot(f'probe_{side}', s, z, side, col, probe, reach=0.075, length=0.05))
        p, n, _, _ = probe_frame(*DL.RINGED[1], side)
        objs.append(geo.tint(geo.cylinder(f'static_{side}', p - n * 0.004, p + n * 0.004, 0.075, n=20, col=col, mat=probe), STEEL))
    p, n, f, b = probe_frame(3.30, -1.43, 1)
    objs.append(geo.tint(geo.cylinder('tat', p, p + n * 0.10 + f * 0.02, 0.028, 0.020, n=10, col=col, mat=probe), STEEL))
    if lod:
        for o in objs:
            bpy.data.objects.remove(o, do_unlink=True)
    else:
        out['antennas'] = geo.join(objs, 'antennas')

    # --- lights: fixtures + empties
    lights = []
    import wing as WG
    for side, tag, mat in ((1, 'R', mats['light_green']), (-1, 'L', mats['light_red'])):
        fr = WG.wing_frame(16.15)
        p = WG.surf(fr, 0.02, True)
        p[0] *= side
        lights.append(dome(f'navlens_{tag}', p + np.array([0, 0.02, 0.0]), (0, 1, 0), 0.06, col, mat, h=0.07))
        geo.empty(f'light_nav_{tag}', tuple(p + np.array([0, 0.08, 0.0])), col, size=0.1)
        ps = WG.surf(fr, 0.05, False)
        ps[0] *= side
        lights.append(dome(f'strobelens_{tag}', ps + np.array([0, 0.0, -0.01]), (0, 0, -1), 0.05, col, mats['lens'], h=0.04))
        geo.empty(f'light_strobe_{tag}', tuple(ps + np.array([0, 0.0, -0.06])), col, size=0.1)
        # aft-facing white nav/strobe at the sharklet root trailing edge
        pt_ = WG.surf(WG.wing_frame(16.25), 0.99, True)
        pt_[0] *= side
        geo.empty(f'light_navaft_{tag}', tuple(pt_ + np.array([0, -0.05, 0])), col, size=0.1)
        # retractable landing light under the wing root
        fl = WG.wing_frame(3.0)
        pl = WG.surf(fl, 0.30, False)
        pl[0] *= side
        lights.append(geo.cylinder(f'landlens_{tag}', pl + np.array([0, 0, 0.01]), pl + np.array([0, 0, -0.012]), 0.10,
                                   n=18, col=col, mat=mats['lens']))
        geo.empty(f'light_landing_{tag}', tuple(pl + np.array([0, 0.05, -0.06])), col, size=0.15,
                  rot=Matrix.Rotation(math.radians(-4), 3, 'X'))
        # wing and engine scan light on the fuselage side, looking aft
        ps2, n2 = surf_pt(DL.SCAN[0], LY.theta_at(*DL.SCAN, side), 0.0)
        lights.append(dome(f'scanlens_{tag}', ps2, n2, 0.045, col, mats['lens'], h=0.02))
        geo.empty(f'light_wing_{tag}', tuple(ps2 + n2 * 0.05), col, size=0.1)
        # logo light on the HT upper surface, looking at the fin
        import empennage as EM
        fh = EM.ht_frame(4.2)
        pg = EM.ht_pt(fh, 0.35, EM.sym_airfoil(0.35, fh['tc']))
        pg[0] *= side
        lights.append(dome(f'logolens_{tag}', pg, (0, 0, 1), 0.05, col, mats['lens'], h=0.03))
        geo.empty(f'light_logo_{tag}', tuple(pg + np.array([0, 0, 0.05])), col, size=0.1)
    # beacons (red) top and bottom
    pb, nb = top_pt(14.9)
    lights.append(dome('beacon_top', pb - nb * 0.005, nb, 0.075, col, mats['light_red'], h=0.075))
    geo.empty('light_beacon_top', tuple(pb + nb * 0.08), col, size=0.1)
    pb2, nb2 = bottom_pt(10.35)
    lights.append(dome('beacon_bottom', pb2 - nb2 * 0.005, nb2, 0.075, col, mats['light_red'], h=0.075))
    geo.empty('light_beacon_bottom', tuple(pb2 + nb2 * 0.08), col, size=0.1)
    # tail cone: white nav (tail) + strobe
    top, bot, hw = LY.prof(37.2)
    pt_tail = np.array([0.0, geo.S_CG - 37.2, float(0.5 * (top + bot)) + 0.25])
    for sd in (1, -1):
        p = pt_tail + np.array([sd * float(hw) * 0.8, 0, 0])
        lights.append(dome(f'taillens_{sd}', p, (sd, -0.3, 0), 0.04, col, mats['light_white'], h=0.03))
    geo.empty('light_tail', tuple(pt_tail + np.array([0, -0.25, 0])), col, size=0.1)
    geo.empty('light_strobe_tail', tuple(pt_tail + np.array([0, -0.25, 0.05])), col, size=0.1)
    out['light_fixtures'] = geo.join(lights, 'light_fixtures')

    # --- wipers: hub below the inner corner of each windscreen, blade at rest along the lower edge
    wipers = []
    if lod:
        return out
    for side in (1, -1):
        def on_glass(y, z, off):
            s, th = LY.s_at_front(y, z)
            return surf_pt(s, th if side > 0 else 2 * math.pi - th, off)[0]
        hub, hub_top = on_glass(0.150, 0.352, -0.01), on_glass(0.150, 0.352, 0.045)
        ys = np.linspace(0.12, 0.74, 6)
        W = dict(col=col, mat=mats['wiper'])
        wipers += [geo.cylinder('wiper', hub, hub_top, 0.026, 0.020, n=10, **W),
                   geo.tube('wiper', [hub_top, on_glass(0.26, 0.385, 0.045), on_glass(0.46, 0.432, 0.022)], (0.013, 0.010, 0.007), **W),
                   geo.tube('wiper', [on_glass(y, 0.427 + 0.006 * (y - 0.13), 0.004) for y in ys], 0.0075, n=5, **W),
                   geo.tube('wiper', [on_glass(y, 0.436 + 0.006 * (y - 0.13), 0.014) for y in ys[1:5]], 0.005, n=4, **W)]
    out['wipers'] = geo.join(wipers, 'wipers')
    # --- eye points and contacts
    geo.empty('eye_pilot', (-LY.EYE_Y, geo.S_CG - LY.EYE_S, LY.EYE_Z), col, size=0.1)
    geo.empty('eye_copilot', (LY.EYE_Y, geo.S_CG - LY.EYE_S, LY.EYE_Z), col, size=0.1)
    zg = -LY.Z_GROUND
    geo.empty('contact_nose', (0.0, geo.S_CG - LY.NLG_S, zg), col, size=0.2)
    geo.empty('contact_main_L', (-LY.MLG_Y, geo.S_CG - LY.MLG_S, zg), col, size=0.2)
    geo.empty('contact_main_R', (LY.MLG_Y, geo.S_CG - LY.MLG_S, zg), col, size=0.2)
    return out
