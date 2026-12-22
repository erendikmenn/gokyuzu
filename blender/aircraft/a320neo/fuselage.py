"""Fuselage skin (lofted from the digitized Airbus profiles), cockpit window cut-outs + glass, belly fairing,
tail cone APU exhaust."""
import math
import numpy as np
import bpy
import geo
import layout as LY

M_AROUND = 128


def station_grid():
    D = geo.DETAIL
    s = np.r_[
        0.006, 0.02, 0.045, 0.08, 0.12, 0.17, 0.23, 0.30,
        np.arange(0.38, 1.2, 0.07 / D),
        np.arange(1.2, 3.6, 0.05 / D),
        np.arange(3.6, 6.4, 0.10 / D),
        np.arange(6.4, 26.0, 0.32 / D),
        np.arange(26.0, 37.2, 0.14 / D),
        [4.40, 37.28, 37.36, 37.43, LY.S_END],
    ]
    return np.unique(np.round(s, 4))


def theta_grid(M=None):
    M = M or max(24, 4 * int(round(M_AROUND * geo.DETAIL / 4)))
    return np.linspace(0, 2 * math.pi, M, endpoint=False)


def skin_points(s_arr, th):
    S, T = np.meshgrid(s_arr, th, indexing='ij')
    y, z = LY.surface(S, T)
    P = np.stack([y, geo.S_CG - S, z], -1)
    return P


def build_skin(s_lo, s_hi, name, col, mat, pole=False):
    s_all = station_grid()
    s_arr = s_all[(s_all >= s_lo - 1e-9) & (s_all <= s_hi + 1e-9)]
    th = theta_grid()
    P = skin_points(s_arr, th)
    N, M, _ = P.shape
    verts = P.reshape(-1, 3).tolist()
    faces, luv = [], []
    u = s_arr / LY.L_FUS
    v = np.linspace(0, 1, M + 1)
    for i in range(N - 1):
        for j in range(M):
            j2 = (j + 1) % M
            a, b, c, d = i * M + j, i * M + j2, (i + 1) * M + j2, (i + 1) * M + j
            faces.append((a, b, c, d))
            luv += [(u[i], v[j]), (u[i], v[j + 1]), (u[i + 1], v[j + 1]), (u[i + 1], v[j])]
    if pole:
        top, bot, hw = LY.prof(0.0)
        tip = [0.0, geo.S_CG - 0.0, float(0.5 * (top + bot))]
        pi = len(verts)
        verts.append(tip)
        for j in range(M):
            j2 = (j + 1) % M
            faces.append((pi, j2, j))
            luv += [(0.0, (v[j] + v[j + 1]) / 2), (u[0], v[j + 1]), (u[0], v[j])]
    obj = geo.mesh_object(name, np.array(verts), faces, col=col, mat=mat, loop_uvs=np.array(luv))
    geo.orient_outward(obj, P)
    return obj


def skin_at(prm, lift=0.0):
    """Points on the fuselage surface for (n, 2) parameters (s, theta), `lift` metres outward."""
    y, z = LY.surface(prm[:, 0], prm[:, 1])
    return np.stack([y, geo.S_CG - prm[:, 0], z], 1) + LY.normal(prm[:, 0], prm[:, 1]) * np.reshape(lift, (-1, 1))


def face_outward(o):
    """Turn the faces of a strip or patch lying on the fuselage outward."""
    me = o.data
    me.update()
    nrm, cen = np.zeros(len(me.polygons) * 3), np.zeros(len(me.polygons) * 3)
    me.polygons.foreach_get('normal', nrm)
    me.polygons.foreach_get('center', cen)
    s, th = param_of_points(cen.reshape(-1, 3))
    if np.sum(nrm.reshape(-1, 3) * LY.normal(s, th)) < 0:
        geo.flip_normals(o)
    return o


def surface_normals(obj):
    """Analytic normals for the skin: the cuts leave long thin triangles, which averaged face normals would show as dents."""
    me = obj.data
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    s, th = param_of_points(co.reshape(-1, 3))
    n = LY.normal(np.clip(s, 0.004, LY.S_END - 0.002), th)
    n[s < 0.004] = (0, 1, 0)
    me.normals_split_custom_set_from_vertices(n.tolist())


def window_cutter(name, outline, col, depth=0.12):
    """Closed prism around a window outline given in (s, th) parameter space."""
    outer, inner = skin_at(outline, depth), skin_at(outline, -depth)
    m = len(outer)
    verts = np.vstack([outer, inner, outer.mean(0, keepdims=True), inner.mean(0, keepdims=True)])
    co, ci = 2 * m, 2 * m + 1
    faces = []
    for k in range(m):
        k2 = (k + 1) % m
        faces.append((k, k2, m + k2, m + k))
        faces.append((co, k2, k))
        faces.append((ci, m + k, m + k2))
    o = geo.mesh_object(name, verts, faces, col=col, smooth=False)
    # make normals consistent/outward
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def window_patch(name, outline, col, mat, lift, rings=(1.0, 0.62, 0.3)):
    """Surface patch inside an outline: rings shrinking to the middle, following the fuselage."""
    mid = outline.mean(0)
    m = len(outline)
    P = [skin_at(mid + (outline - mid) * k, lift) for k in rings] + [skin_at(mid[None], lift)]
    faces = [(i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k)
             for i in range(len(rings) - 1) for k in range(m)]
    faces += [((len(rings) - 1) * m + k, (len(rings) - 1) * m + (k + 1) % m, len(rings) * m) for k in range(m)]
    n = sum(len(f) for f in faces)
    return face_outward(geo.mesh_object(name, np.vstack(P), faces, col=col, mat=mat, loop_uvs=np.zeros((n, 2))))


PANE_DEPTH = 0.014         # glass behind the skin


def flat_pane_normals(glass, ranges, flat=0.75):
    """Each pane is nearly flat glass: bend its normals towards their mean, so that it mirrors one piece of sky."""
    me = glass.data
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    n = LY.normal(*param_of_points(co.reshape(-1, 3)))
    for a, b in ranges:
        mean = n[a:b].mean(0)
        n[a:b] = n[a:b] * (1 - flat) + mean / np.linalg.norm(mean) * flat
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    me.normals_split_custom_set_from_vertices(n.tolist())


def build(col, mat_skin, mat_glass, cut_windows=True):
    S_SPLIT = 4.40
    nose = build_skin(0.0, S_SPLIT, 'fus_nose', col, mat_skin, pole=True)
    body = build_skin(S_SPLIT, LY.S_END, 'fus_body', col, mat_skin)
    panes = []
    if cut_windows:
        cutters = []
        for side in (1, -1):
            for wname in LY.CK_WINDOWS:
                cutters.append(window_cutter(f'cut_{wname}_{side}', LY.ck_window_outline(wname, side), col))
                panes.append(window_patch(f'glass_{wname}_{"R" if side > 0 else "L"}', LY.ck_window_outline(wname, side, 0.003),
                                          col, mat_glass, -PANE_DEPTH))
        cut = geo.join(cutters, 'cutters')
        geo.boolean(nose, cut, 'DIFFERENCE', 'EXACT')
        bpy.data.objects.remove(cut, do_unlink=True)
    skin = geo.join([nose, body], 'fuselage')
    # weld the split seam
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(skin.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(skin.data)
    bm.free()
    skin.data.polygons.foreach_set('use_smooth', np.ones(len(skin.data.polygons), dtype=bool))
    skin.data.update()
    ends = np.r_[0, np.cumsum([len(p.data.vertices) for p in panes])].astype(int)
    glass = geo.join(panes, 'cockpit_glass') if panes else None
    if glass:
        flat_pane_normals(glass, list(zip(ends[:-1], ends[1:])))
    return skin, glass


# ------------------------------------------------------------------------------------------------ belly fairing

BF_S0, BF_S1 = 10.6, 23.9
BF_N = 40


def bf_n():
    return geo.NS(BF_N, 12)


def _bf_env(s):
    t = (np.asarray(s, float) - BF_S0) / (BF_S1 - BF_S0)
    return geo.smoothstep(0.0, 0.22, t) * (1 - geo.smoothstep(0.62, 1.0, t))


def belly_half(s):
    """Half cross-section of the belly fairing at station s: (y, z) from the upper join to the bottom centre."""
    top, bot, hw = LY.prof(s)
    ek = float(_bf_env(s))
    wmax = hw + 0.24 * ek                 # max half width (~2.2 m at the wing root, AC front view)
    zb = -2.07 - 0.13 * ek                # flat bottom ~0.13 m below the fuselage
    zj = -0.62                            # upper join on the fuselage side
    th_j = math.acos(np.clip(zj / 2.07, -1, 1))
    yj = float(LY.surface(s, th_j)[0]) - 0.03
    pts = []
    n_ = bf_n()
    for u in np.linspace(0, 1, n_):
        if u < 0.5:
            a = u / 0.5 * (math.pi / 2)
            y = yj + (wmax - yj) * math.sin(a)
            z = zj - (zj + 1.35) * (1 - math.cos(a))
        else:
            a = (u - 0.5) / 0.5 * (math.pi / 2)
            y = wmax * math.cos(a) ** 0.55
            z = -1.35 + (zb + 1.35) * math.sin(a)
        pts.append((y, z))
    pts = np.array(pts)
    th = np.linspace(th_j, math.pi, n_)
    fy, fz = LY.surface(np.full(n_, s), th)
    zc = 0.5 * (top + bot)
    fy = fy * 0.985                                # fallback shape just inside the skin (ends dive under it)
    fz = zc + (fz - zc) * 0.985
    y = fy + (pts[:, 0] - fy) * ek
    z = fz + (pts[:, 1] - fz) * ek
    return y, z


def belly_z(s, y):
    """Lower surface height of the belly fairing at (s, |y|) (bottom branch)."""
    yy, zz = belly_half(s)
    k = int(np.argmax(yy))
    yb, zb = yy[k:][::-1], zz[k:][::-1]          # increasing y
    return float(np.interp(abs(y), yb, zb))


def belly_fairing(col, mat):
    """Ventral wing-to-body fairing: flat-bottomed, wider than the fuselage at the wing root (AC front view:
    half width ~2.2 m, bottom ~0.13 m below the fuselage), blending into the skin fore and aft."""
    ss = np.linspace(BF_S0, BF_S1, geo.NS(72, 16))
    rings = []
    for s in ss:
        y, z = belly_half(s)
        half = np.stack([y, z], 1)
        full = np.vstack([half, half[-2::-1] * [-1, 1]])
        rings.append(np.stack([full[:, 0], np.full(len(full), geo.S_CG - s), full[:, 1]], 1))
    P = np.array(rings)
    o = geo.grid_mesh('belly_fairing', P, closed=False, col=col, mat=mat, auto_orient=False)
    o.data.update()
    nz = np.zeros(len(o.data.polygons) * 3)
    o.data.polygons.foreach_get('normal', nz)
    nz = nz.reshape(-1, 3)
    if (nz[:, 2] < 0).sum() < (nz[:, 2] > 0).sum():
        geo.flip_normals(o)
    return o


def apu_exhaust(col, mat_dark, mat_metal):
    """Exhaust duct in the open end of the tail cone: metal lip from the skin edge inwards, duct, dark end."""
    s = LY.S_END
    top, bot, hw = LY.prof(s)
    zc = 0.5 * (top + bot)
    a = 0.5 * (top - bot)
    th = np.linspace(0, 2 * math.pi, 32, endpoint=False)

    def ring(t, k):          # t < 0: forward, inside the cone
        return np.stack([hw * k * np.sin(th), np.full_like(th, geo.S_CG - (s + t)), zc + a * k * np.cos(th)], 1)
    P = np.array([ring(t, k) for t, k in [(0.0, 1.0), (0.0, 0.90), (-0.25, 0.86), (-0.5, 0.78)]])
    tube = geo.grid_mesh('apu_duct', P, closed=True, col=col, mat=mat_metal, sharp_rows=(1,), auto_orient=False)
    end = geo.mesh_object('apu_end', P[-1], [tuple(range(len(th)))], col=col, smooth=False, mat=mat_dark)
    if end.data.polygons[0].normal.y > 0:        # faces aft (-Y)
        geo.flip_normals(end)
    return geo.join([tube, end], 'apu_exhaust')


def param_of_points(co):
    """Inverse of layout.surface for points on (or very near) the skin: returns (s, theta)."""
    s = geo.S_CG - co[:, 1]
    zc, a_up, a_dn, hw, n_up, n_dn = LY.section_params(s)
    y = co[:, 0]
    dz = co[:, 2] - zc
    up = dz >= 0
    n = np.where(up, n_up, n_dn)
    a = np.where(up, a_up, a_dn)
    sn = np.sign(y) * np.abs(np.clip(y / np.maximum(hw, 1e-6), -1, 1)) ** (n / 2)
    cs = np.sign(dz) * np.abs(np.clip(dz / np.maximum(a, 1e-6), -1, 1)) ** (n / 2)
    th = np.mod(np.arctan2(sn, cs), 2 * math.pi)
    return s, th


def fuselage_uv(obj):
    """Recompute the skin UVs analytically after booleans (u = s / L, v = theta / 2pi, seam-safe per face)."""
    me = obj.data
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    M = np.array(obj.matrix_world)
    co = co @ M[:3, :3].T + M[:3, 3]
    s, th = param_of_points(co)
    u = s / LY.L_FUS
    v = th / (2 * math.pi)
    li = np.zeros(len(me.loops), dtype=np.int32)
    me.loops.foreach_get('vertex_index', li)
    ls = np.zeros(len(me.polygons), dtype=np.int32)
    lt = np.zeros(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get('loop_start', ls)
    me.polygons.foreach_get('loop_total', lt)
    uv = np.stack([u[li], v[li]], 1)
    # seam: faces with loops on both sides of v = 0/1 -> lift the small ones by +1
    for f in range(len(ls)):
        a, n = ls[f], lt[f]
        vv = uv[a:a + n, 1]
        if vv.max() - vv.min() > 0.5:
            vv[vv < 0.5] += 1.0
            uv[a:a + n, 1] = vv
    # nose pole: the tip vertex has undefined theta -> use the face's mean v
    tip = s < 0.004
    if tip.any():
        for f in range(len(ls)):
            a, n = ls[f], lt[f]
            idx = li[a:a + n]
            if tip[idx].any():
                others = uv[a:a + n, 1][~tip[idx]]
                if len(others):
                    uv[a:a + n, 1][tip[idx]] = others.mean()
    me.uv_layers[0].data.foreach_set('uv', uv.astype(np.float32).ravel())


# section through the edge of a cockpit window: (metres outside the opening, lift off the skin). Windscreens sit in a bare metal
# retainer, the side windows in a rubber seal; then the wall down to the pane and the black border printed on the glass.
WINDOW_EDGE = {
    'ws': (('retainer', ((0.030, 0.0010), (0.028, 0.0030), (0.004, 0.0034))),
           ('seal', ((0.004, 0.0034), (-0.003, -0.0100), (-0.020, -0.0125)))),
    'side': (('seal', ((0.011, 0.0010), (0.003, 0.0034), (-0.003, -0.0100), (-0.030, -0.0125))),),
}


def window_frames(col, mat_seal, mat_retainer):
    """Edges of the six cockpit windows as geometry (crisp at any distance). In the stand-in, whose skin is not cut, the windows are
    plain dark panes 2 cm above the coarse skin."""
    parts = []
    for side in (1, -1):
        for wn in LY.CK_WINDOWS:
            if geo.DETAIL < 0.6:
                parts.append(window_patch('wframe', LY.ck_window_outline(wn, side, per_edge=3, per_corner=2), col, mat_seal, 0.02,
                                          rings=(1.0, 0.5)))
                continue
            for part, section in WINDOW_EDGE['ws' if wn == 'ws' else 'side']:
                P = np.array([skin_at(LY.ck_window_outline(wn, side, grow), lift) for grow, lift in section])
                parts.append(face_outward(geo.grid_mesh('wframe', P, col=col, mat=mat_seal if part == 'seal' else mat_retainer,
                                                        auto_orient=False)))
    return geo.join(parts, 'cockpit_frames')
