"""Geometry test of the LTFM tulip tower's collision rings (airports_ist_models.tulip_tower -> dims['collide_extra'] +
the axis cylinder dims['r'] / dims['top'], as colliders.js builds them) against its own mesh:
  - every point of every mesh edge (40 steps) from 44 m to the roof box top (89.4 m; the thin antennas above excepted) lies in a ring whose
    height band contains it;
  - no off-axis ring reaches more than 3 m beyond the mesh it covers at any vertex level of its band (r minus the
    farthest vertex of that level inside it);
  - a zero-radius probe at 84 m, 20 m out on the lean side (beside the cab storeys, outside the glass) hits nothing.
Run: GEO_REGION=ist <geo venv>/python -B tools/geo/test_tulip_collision.py"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import airports_ist_models as IM  # noqa: E402

ok = []
for rot in (0.0, 0.7, 2.4):
    fm, dims = IM.tulip_tower('t', (0.0, 0.0), 90.0, plan=(11.35, 6.0), rot=rot, podium=None)
    # rings in Blender XY (local [x, z] -> (x, -z)), [cx, cy, r, base, top]
    rings = [(0.0, 0.0, dims['r'] if dims['r'] <= 9.0 else 9.0, 0.0, dims['top'])]
    rings += [(x, -z, r, b0, b1) for x, z, r, b0, b1 in dims.get('collide_extra', [])]
    pts = [p for mat, P, _ in fm.faces for p in P if p[2] <= 89.4 + 1e-6]
    # coverage is checked along every edge (40 steps), not only at the vertices: the shell keeps widening between them
    samp = [tuple(a_[q] + (b_[q] - a_[q]) * t / 40 for q in range(3)) for _, P, _ in fm.faces
            for a_, b_ in zip(P, P[1:] + P[:1]) for t in range(41)]
    samp = [p for p in samp if p[2] <= 89.4 + 1e-6]
    gaps = []
    for x, y, z in samp:
        if z < 44.0:
            continue
        if not any(b0 - 1e-6 <= z <= b1 + 1e-6 and math.hypot(x - cx, y - cy) <= r + 0.01 for cx, cy, r, b0, b1 in rings):
            gaps.append(max((r - math.hypot(x - cx, y - cy)) for cx, cy, r, b0, b1 in rings if b0 - 1e-6 <= z <= b1 + 1e-6)
                        if any(b0 - 1e-6 <= z <= b1 + 1e-6 for _, _, _, b0, b1 in rings) else -99.0)
    ok.append((f'rot {rot}: every edge point >= 44 m inside a ring of its band ({len(gaps)} outside, worst {min(gaps) if gaps else 0:.2f} m)',
               not gaps))
    over = []
    for cx, cy, r, b0, b1 in rings[1:]:
        lv = {}
        for x, y, z in pts:
            dd = math.hypot(x - cx, y - cy)
            if b0 - 1e-6 <= z <= b1 + 1e-6 and dd <= r + 0.01:
                lv[round(z, 2)] = max(lv.get(round(z, 2), 0.0), dd)
        over.append(max(r - v for v in lv.values()) if lv else r)
    ok.append((f'rot {rot}: no ring > 3 m beyond its band\'s mesh (worst {max(over):.2f} m)', max(over) <= 3.0))
    c, s = math.cos(rot), math.sin(rot)
    px, py, pz = 20.0 * c, 20.0 * s, 84.0                 # plan +x (the lean side), 20 m out
    hit = [rg for rg in rings if rg[3] <= pz <= rg[4] and math.hypot(px - rg[0], py - rg[1]) <= rg[2]]
    ok.append((f'rot {rot}: probe at 84 m, 20 m out on the lean side: no ring ({len(hit)} hit)', not hit))

for name, v in ok:
    print('PASS' if v else 'FAIL', name)
print(f'{sum(v for _, v in ok)}/{len(ok)} passed')
sys.exit(0 if all(v for _, v in ok) else 1)
