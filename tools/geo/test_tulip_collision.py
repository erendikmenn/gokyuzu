"""Geometry test of the LTFM tulip tower's collision rings (airports_ist_models.tulip_tower -> dims['collide_extra'] +
the axis cylinder dims['collide_r'] / dims['top'], as airports_build.py / colliders.js build them) against its own mesh:
  - every point of every mesh edge (40 steps) and of every face's interior (barycentric grid of 8) from the foot to
    the roof box top (89.4 m; the thin antennas above excepted) lies in a ring whose height band contains it;
  - the axis core (collide_r, 0 .. top) lies inside the shell at every height (0.25 m steps between the levels, 360
    directions; each height must have a cross-section);
  - no off-axis ring stands more than 3 m off the mesh (the 4 petal ridges stand 12 % proud of the shell between them): points on its rim (96 around, every <= 1 m (>= 5 heights) from its base to its top;
    rim points inside another ring of that height skipped) lie within 3 m of the nearest mesh triangle;
  - a zero-radius probe at 84 m, 20 m out on the lean side (beside the cab storeys, outside the glass) hits nothing;
  - a 0.6 m probe at 74.6 m, 3 m off the tray's narrow side (13 m from its centre), hits nothing;
  - a probe on the shaft's centre line at 43.3 m hits;
  - a 0.6 m probe at (8.408, -3.629, 43.3) (rot 0, the shaft's flank) hits the bands (the old axis cylinder missed it);
  - if assets/ist/airports/ltfm.json is built: the tulip is there by name with its rings (>= 20), and they miss the 0.6 m probe at (-0.56, 74.6, -21.85) from the
    tower's anchor (off the narrow side of the tray, as built).
Run: GEO_REGION=ist <geo venv>/python -B tools/geo/test_tulip_collision.py"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import airports_ist_models as IM  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
STANDOFF = 3.0


def tri_dist(p, A, B, C):
    """Distance from point p to each triangle (A, B, C: n x 3): the face's interior when p projects into it, else the
    nearest of its three edges."""
    ab, ac = B - A, C - A
    nrm = np.cross(ab, ac)
    nn = np.linalg.norm(nrm, axis=1)
    nn = np.where(nn < 1e-12, 1e-12, nn)
    n_ = nrm / nn[:, None]
    dpl = ((p - A) * n_).sum(1)
    Q = p - n_ * dpl[:, None]                             # p projected onto each face's plane
    inside = np.ones(len(A), bool)
    for U, V in ((A, B), (B, C), (C, A)):
        inside &= (np.cross(V - U, Q - U) * n_).sum(1) >= -1e-9

    def seg(U, V):
        d = V - U
        t = np.clip(((p - U) * d).sum(1) / np.maximum((d * d).sum(1), 1e-12), 0, 1)
        return np.linalg.norm(p - (U + d * t[:, None]), axis=1)
    de = np.minimum(np.minimum(seg(A, B), seg(B, C)), seg(C, A))
    return np.where(inside & (nn > 1e-9), np.abs(dpl), de)


def hits(rings, x, y, z, rad=0.0):
    return [rg for rg in rings if rg[3] - rad <= z <= rg[4] + rad and math.hypot(x - rg[0], y - rg[1]) <= rg[2] + rad]


ok = []
for rot in (0.0, 0.7, 2.4):
    fm, dims = IM.tulip_tower('t', (0.0, 0.0), 90.0, plan=(11.35, 6.0), rot=rot, podium=None)
    # rings in Blender XY (local [x, z] -> (x, -z)), [cx, cy, r, base, top]
    axis = (0.0, 0.0, dims.get('collide_r', min(dims['r'], 9.0)), 0.0, dims['top'])
    extra = [(x, -z, r, b0, b1) for x, z, r, b0, b1 in dims.get('collide_extra', [])]
    rings = [axis] + extra
    tris = [(P[0], P[i], P[i + 1]) for _, P, _ in fm.faces for i in range(1, len(P) - 1)]
    A, B, C = (np.array([t[q] for t in tris], float) for q in range(3))
    # coverage: every edge (40 steps) and the faces' interiors (a barycentric grid of 8), not only the vertices
    E = np.concatenate([np.stack([A, B, C]), np.stack([B, C, A])], axis=0).reshape(2, 3, -1, 3)
    t_ = np.linspace(0, 1, 41)[:, None, None]
    samp = [(E[0, q][None] + (E[1, q] - E[0, q])[None] * t_).reshape(-1, 3) for q in range(3)]
    bary = np.array([(u / 8, v / 8, 1 - (u + v) / 8) for u in range(9) for v in range(9 - u)])
    samp.append((bary[:, 0, None, None] * A[None] + bary[:, 1, None, None] * B[None] + bary[:, 2, None, None] * C[None]).reshape(-1, 3))
    S_ = np.concatenate(samp)
    S_ = S_[(S_[:, 2] >= 0.0) & (S_[:, 2] <= 89.4 + 1e-6)]
    R = np.array(rings)
    covered = np.zeros(len(S_), bool)
    slack = np.full(len(S_), np.inf)
    for cx, cy, r, b0, b1 in R:
        inb = (S_[:, 2] >= b0 - 1e-6) & (S_[:, 2] <= b1 + 1e-6)
        d = np.hypot(S_[:, 0] - cx, S_[:, 1] - cy) - r
        covered |= inb & (d <= 0.01)
        slack = np.where(inb, np.minimum(slack, d), slack)
    gaps = slack[~covered]
    ok.append((f'rot {rot}: every mesh point (edges + face interiors) from the foot to 89.4 m inside a ring of its band '
               f'({len(gaps)} of {len(S_)} outside, worst {gaps.max() if len(gaps) else 0:.2f} m out)', not len(gaps)))
    # the axis core stays inside the mesh: at every height (0.25 m) the shell's cross-section, cast from the axis in 360
    # directions, is farther out than collide_r (its outermost crossing per direction)
    core, low, bare = axis[2], (np.inf, None), []
    dirs = np.array([(math.cos(2 * math.pi * q / 360), math.sin(2 * math.pi * q / 360)) for q in range(360)])
    for z in np.arange(0.125, dims['top'], 0.25):        # between the profile / storey levels, never on a vertex level
        P0 = []                                           # each triangle crossing z gives one segment (its two crossings)
        for U, V, W_ in ((A, B, C),):                    # (one pass: U, V, W_ = the triangles' corners)
            mab = (U[:, 2] - z) * (V[:, 2] - z) < 0
            mbc = (V[:, 2] - z) * (W_[:, 2] - z) < 0
            mca = (W_[:, 2] - z) * (U[:, 2] - z) < 0
            def x_(U_, V_, msk):
                tt = ((z - U_[msk, 2]) / (V_[msk, 2] - U_[msk, 2]))[:, None]
                return U_[msk, :2] + (V_[msk, :2] - U_[msk, :2]) * tt
            for m1, (U1, V1), (U2, V2) in ((mab & mbc, (U, V), (V, W_)), (mbc & mca, (V, W_), (W_, U)),
                                           (mca & mab, (W_, U), (U, V))):
                if m1.any():
                    P0.append((x_(U1, V1, m1), x_(U2, V2, m1)))
        if not P0:
            bare.append(round(float(z), 3))               # no cross-section here: the core would stand in the open
            continue
        Pa = np.concatenate([p for p, _ in P0]); Pb = np.concatenate([q for _, q in P0])
        e = Pb - Pa
        den = dirs[:, None, 0] * e[None, :, 1] - dirs[:, None, 1] * e[None, :, 0]
        den = np.where(np.abs(den) < 1e-12, np.nan, den)
        tray = (Pa[None, :, 0] * e[None, :, 1] - Pa[None, :, 1] * e[None, :, 0]) / den
        sp = (Pa[None, :, 0] * dirs[:, None, 1] - Pa[None, :, 1] * dirs[:, None, 0]) / den
        tray = np.where((sp >= -1e-9) & (sp <= 1 + 1e-9) & (tray > 0), tray, np.nan)
        outer = np.nanmax(np.where(np.isnan(tray), -np.inf, tray), axis=1)
        mn = float(outer.min())
        if mn < low[0]:
            low = (mn, round(float(z), 2))
    ok.append((f'rot {rot}: the axis core (r {core}) inside the shell at every height (a cross-section at each, {len(bare)} without; '
               f'nearest outer shell {low[0]:.2f} m at {low[1]} m)', low[0] >= core and not bare))
    worst, where = 0.0, None
    for cx, cy, r, b0, b1 in extra:
        near = (np.minimum(np.minimum(A[:, 2], B[:, 2]), C[:, 2]) <= b1 + STANDOFF) & \
               (np.maximum(np.maximum(A[:, 2], B[:, 2]), C[:, 2]) >= b0 - STANDOFF)
        An, Bn, Cn = A[near], B[near], C[near]
        for z in np.linspace(b0, b1, max(5, math.ceil(b1 - b0) + 1)):   # every <= 1 m
            for q in range(96):
                a_ = 2 * math.pi * q / 96
                px, py = cx + r * math.cos(a_), cy + r * math.sin(a_)
                if any(o[3] - 1e-6 <= z <= o[4] + 1e-6 and math.hypot(px - o[0], py - o[1]) < o[2] - 1e-3
                       for o in rings if o != (cx, cy, r, b0, b1)):
                    continue
                d = float(tri_dist(np.array([px, py, z]), An, Bn, Cn).min())
                if d > worst:
                    worst, where = d, (round(px, 2), round(py, 2), round(float(z), 1))
    ok.append((f'rot {rot}: no off-axis ring rim > {STANDOFF} m from the mesh (worst {worst:.2f} m at {where})', worst <= STANDOFF))
    c, s = math.cos(rot), math.sin(rot)
    px, py = 20.0 * c, 20.0 * s                           # plan +x (the lean side), 20 m out
    h = hits(rings, px, py, 84.0)
    ok.append((f'rot {rot}: probe at 84 m, 20 m out on the lean side: no ring ({len(h)} hit)', not h))
    # the tray: an ellipse 15.6 x 10.0 about (lean(74) = 5, 0) of the plan, its long axis along the cabs' row
    phi = math.atan2(extra[-2][1] - extra[-4][1], extra[-2][0] - extra[-4][0])   # the top cab rings -5.5 -> +5.5
    tx, ty = 5.0 * c, 5.0 * s
    for sg in (1, -1):
        qx, qy = tx - sg * 13.0 * math.sin(phi), ty + sg * 13.0 * math.cos(phi)
        h = hits(rings, qx, qy, 74.6, 0.6)
        d = float(tri_dist(np.array([qx, qy, 74.6]), A, B, C).min())
        ok.append((f'rot {rot}: 0.6 m probe at 74.6 m off the tray\'s narrow side ({d:.2f} m from the mesh): no ring ({len(h)} hit)',
                   not h and d > 0.6))
    lx = 5.0 * (43.3 / 74.0) ** 2.5                       # the shaft's lean at 43.3 m (tulip_tower lean())
    h = hits(rings, lx * c, lx * s, 43.3)
    ok.append((f'rot {rot}: probe on the shaft centre at 43.3 m hits ({len(h)} rings)', bool(h)))
    if rot == 0.0:
        # on the shaft's flank at 43.3 m, 9.16 m out: the old collider (axis cylinder r 8.5, rings from 44 m) missed it
        old = hits([(0.0, 0.0, 8.5, 0.0, 88.0)], 8.408, -3.629, 43.3, 0.6)
        h = hits(extra, 8.408, -3.629, 43.3, 0.6)
        ok.append((f'rot 0.0: 0.6 m probe at (8.408, -3.629, 43.3) on the shaft\'s flank: the bands hit ({len(h)}), '
                   f'the old axis cylinder alone missed ({len(old)})', bool(h) and not old))

asset = os.path.join(ROOT, 'assets', 'ist', 'airports', 'ltfm.json')
if os.path.exists(asset):
    st = next((s for s in json.load(open(asset)).get('structures', []) if s.get('name') == 'İstanbul Havalimanı kulesi'), None)
    n_ring = len(st.get('collide_extra') or []) if st else 0
    ok.append((f'ltfm.json: the tulip (İstanbul Havalimanı kulesi) present with its collide_extra rings ({n_ring})',
               bool(st) and n_ring >= 20))
    if st and n_ring:
        ax_, az_ = st['collide'][:2]
        rg = [(x, z, r, b0, b1) for x, z, r, b0, b1 in st['collide_extra']]
        h = hits(rg, ax_ - 0.56, az_ - 21.85, 74.6, 0.6)
        ok.append((f'ltfm.json: 0.6 m probe at (-0.56, 74.6, -21.85) from the tower anchor: no ring ({len(h)} hit)', not h))
else:
    print('SKIP ltfm.json probe (asset not built)')

for name, v in ok:
    print('PASS' if v else 'FAIL', name)
print(f'{sum(v for _, v in ok)}/{len(ok)} passed')
sys.exit(0 if all(v for _, v in ok) else 1)
