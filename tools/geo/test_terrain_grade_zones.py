"""Unit test of terrain_grade_zones.apply on a synthetic grid (needs the geo venv: numpy, scipy, rasterio, shapely).
Run: GEO_REGION=ist <geo venv>/python -B tools/geo/test_terrain_grade_zones.py"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from terrain_grade_zones import apply, load  # noqa: E402
from shapely.geometry import box  # noqa: E402

d, x0, z0 = 2.0, 0.0, 0.0
n = 120                                                  # 240 m square, samples at 0, 2, ..., 238
xs = x0 + np.arange(n) * d
X, Z = np.meshgrid(xs, z0 + np.arange(n) * d)
h = (8.0 + 0.01 * X + 0.5 * np.sin(Z / 7.0)).astype(np.float32)   # a bumpy 8 m DEM
water = (Z < 20.0) | ((X > 100) & (X < 110) & (Z > 60) & (Z < 70))   # sea along the low-z edge + a pond in the zone
zone = {'id': 't', 'enabled': True, 'poly': [[80, 40], [160, 40], [160, 120], [80, 120]], 'h': 2.0, 'blend': 20.0}
quiet = lambda *a: None

ok = []
g = apply([zone], h, water, x0, z0, d, log=quiet)
inside = (X > 81) & (X < 159) & (Z > 41) & (Z < 119)
ok.append(('inside the polygon (land) = target', np.allclose(g[inside & ~water], 2.0)))
far = (X < 80 - 22) | (X > 160 + 22) | (Z < 40 - 22) | (Z > 120 + 22)
ok.append(('beyond the blend: bit-identical', np.array_equal(g[far], h[far])))
ok.append(('water untouched', np.array_equal(g[water], h[water])))
row = g[int(80 / d), int(160 / d):int(184 / d)]          # z = 80, x from the edge out across the blend
ok.append(('blend monotone toward the DEM', bool(np.all(np.diff(row) >= -1e-4)) and row[0] <= 2.0 + 1e-3))
ok.append(('input grid not modified', float(h[inside].min()) > 7.0))
ok.append(('pond inside the polygon untouched', np.array_equal(g[inside & water], h[inside & water]) and bool((inside & water).any())))
ok.append(('disabled zone: no-op', np.array_equal(apply([dict(zone, enabled=False)], h, water, x0, z0, d, log=quiet), h)))
try:
    apply([zone], h, water, x0, z0, d, airport_zones=[box(150, 100, 300, 300)], log=quiet)
    ok.append(('airport overlap raises', False))
except ValueError:
    ok.append(('airport overlap raises', True))
try:
    apply([zone], h, water, x0, z0, d, airport_zones=[box(170, 0, 300, 300)], log=quiet)   # only the 20 m blend reaches it
    ok.append(('airport within the blend raises', False))
except ValueError:
    ok.append(('airport within the blend raises', True))
ok.append(('no enabled zone: h returned as is (no copy)', apply([dict(zone, enabled=False)], h, water, x0, z0, d, log=quiet) is h))
thin = dict(zone, poly=[[80, 41], [160, 41], [160, 44], [80, 44]])       # 3 m wide: narrower than 2 samples
gt = apply([thin], h, water, x0, z0, d, log=quiet)
ok.append(('thin polygon: the samples inside reach the target', np.allclose(gt[(X > 81) & (X < 159) & (Z > 41) & (Z < 44)], 2.0)))
try:
    apply([zone], h, water, x0, z0, d, runways=[box(5000, 0, 8000, 60)], log=quiet)   # ~4.8 km away
    ok.append(('runway within the approach distance raises', False))
except ValueError:
    ok.append(('runway within the approach distance raises', True))
ok.append(('runway far away: fine', np.array_equal(apply([zone], h, water, x0, z0, d, runways=[box(9000, 0, 12000, 60)], log=quiet), g)))
ok.append(('missing JSON: no zones', load('/nonexistent/terrain_grade.json') == []))
zs = load(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'ist', 'terrain_grade.json'))
ok.append((f'data/ist/terrain_grade.json loads ({len(zs)} zones)', isinstance(zs, list)))
ok.append(('dolmabahce_garden is enabled: false (until the model is re-anchored)',
           any(z['id'] == 'dolmabahce_garden' and z['enabled'] is False for z in zs)))

for name, v in ok:
    print('PASS' if v else 'FAIL', name)
print(f'{sum(v for _, v in ok)}/{len(ok)} passed')
sys.exit(0 if all(v for _, v in ok) else 1)
