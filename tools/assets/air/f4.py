"""The light F-4 for missions, in Turkish grey: the model's own skin is bare of marks, so the roundels (left wing above, right wing
below, both sides of the rear fuselage on the red turbine line) and the flag on the fin are painted on here. The fuselage pair, its
line and the roundel above the wing stand where the player's F-4 has them (blender/aircraft/f4/markings.py: read off 77-0296 and
73-1052; body station s is Z = s - 9.59 here); 77-0288 from the side agrees, and gives the one under the wing.
  python3 tools/assets/air/f4.py <work dir>"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).parent))
import mesh as M
import atlas as A

W = Path(sys.argv[1]); S = 2048
HEX = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.
sm = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
RED, WHITE = '#c8141e', '#f2f2f0'
parts = [p for p in M.load(str(W / 'f4')) if p['node'] not in ('pod', 'chaff')]
for p in parts:                                          # (some panels are mapped one picture further: back onto it)
    if p['mat'] != 'skin_lod': continue
    uv = p['uv'].copy(); k = np.floor(uv[p['idx']].mean(1)); uv[p['idx'].ravel()] -= np.repeat(k, 3, 0); p['uv'] = uv
P, N, C = M.uv_map([(p['pos'], p['nor'], p['uv'], p['idx']) for p in parts if p['mat'] == 'skin_lod'], S)
X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
rgb = np.asarray(Image.open(W / 'f4_f4_color_lod.png').convert('RGB').resize((S, S), Image.LANCZOS)) / 255.


MARK = np.zeros((S, S), bool)


def lay(where, colour, k):
    MARK[where & (k > 0)] = True
    rgb[where] = rgb[where] * (1 - k[where][:, None]) + colour[where] * k[where][:, None]


def roundel(where, u, v, radius):
    r = np.hypot(u, v) / radius; e = .012 / radius
    c = np.where((r > 2 / 3)[..., None], HEX(RED), np.where((r > 1 / 3)[..., None], HEX(WHITE), HEX(RED)))
    lay(where & (r < 1.2), c, 1 - sm(1 - e, 1 + e, r))


def flag(where, u, v, h):
    """Hoist at u < 0; proportions of the Turkish flag law (crescent 1/2, its inner circle 2/5, star 1/4 of the height)."""
    a, b = u / h + .75, v / h; e = .02
    c = np.tile(HEX(RED), a.shape + (1,))
    moon = (np.hypot(a - .5, b) < .25) & (np.hypot(a - .5625, b) > .2)
    x, y = a - .875 + .02, b; t = np.arctan2(y, x) + np.pi; q = np.abs(np.mod(t, 2 * np.pi / 5) - np.pi / 5); star = np.hypot(x, y) * np.cos(np.pi * .4 - (np.pi / 5 - q)) < .125 * np.cos(np.pi * .4)
    c[moon | star] = HEX(WHITE)
    lay(where, c, ((np.abs(a - .75) < .75) & (np.abs(b) < .5)).astype(float))


def line(where, pts, width, colour):
    """Through (z, y) points."""
    d = np.full(where.shape, 9.)
    for (z0, y0), (z1, y1) in zip(pts, pts[1:]):
        t = np.clip(((Z - z0) * (z1 - z0) + (Y - y0) * (y1 - y0)) / ((z1 - z0) ** 2 + (y1 - y0) ** 2), 0, 1)
        d = np.minimum(d, np.hypot(Z - z0 - t * (z1 - z0), Y - y0 - t * (y1 - y0)))
    lay(where & (d < width), np.broadcast_to(HEX(colour), where.shape + (3,)), 1 - sm(width / 2 - .006, width / 2 + .006, d))


for s in (1, -1):
    aft = C & (X * s > .05) & (np.abs(X) < 1.7) & (np.abs(Z - 2.2) < .6) & (N[..., 0] * s > .02) & (N[..., 1] > -.5)
    line(aft, [(2.27, -.23), (2.27, .42), (2.22, .63), (2.15, .77), (2.08, 1.07), (2.07, 1.42)], .046, RED)
    roundel(aft & (np.abs(N[..., 0]) > .1), Z - 2.275, Y - .27, .178)
    flag(C & (np.abs(X) < .2) & (X * s >= 0) & (N[..., 0] * s > .5) & (Y > 1.3) & (Z > 5), (Z - 7.3), Y - 1.78, .42)
roundel(C & (X < -2.5) & (N[..., 1] > .5) & (np.abs(Y) < .8), X + 4.82, Z - 2.87, .19)
roundel(C & (X > 2.5) & (N[..., 1] < -.5) & (np.abs(Y) < .8), X - 3.70, Z - 2.74, .21)

# --- the wheels are part of the skin here: pieces that hang below the belly inside the three wells
out = []
for p in parts:
    if p['mat'] != 'skin_lod' or p['node'] != 'f4_lod': out.append(p); continue
    isl = M.islands(p['pos'], p['idx']); low = np.zeros(len(isl), bool)
    for k in np.unique(isl):
        q = p['pos'][p['idx'][isl == k].ravel()]; lo, hi = q.min(0), q.max(0); m = (lo + hi) / 2
        nose = abs(m[0]) < .5 and -7.6 < m[2] < -5.4 and lo[1] < -.95 and hi[1] < -.3
        main = 2.1 < abs(m[0]) < 3.4 and -.2 < m[2] < 1.9 and lo[1] < -.75 and hi[1] < -.1
        if nose or main: low |= isl == k
    print('gear', low.sum(), 'of', len(low)); out += [{**p, 'idx': p['idx'][~low]}, {**p, 'idx': p['idx'][low], 'mat': 'gear'}]
# small pieces that share their part of the picture with a marked panel take a plain grey instead
for p in list(out):
    if p['mat'] != 'skin_lod': continue
    uv = p['uv'][p['idx']]; pos = p['pos'][p['idx']]; hit = np.zeros(len(uv), bool)
    for w in ((1, 0, 0), (0, 1, 0), (0, 0, 1), (1 / 3, 1 / 3, 1 / 3), (.5, .5, 0), (0, .5, .5), (.5, 0, .5), (.7, .15, .15), (.15, .7, .15), (.15, .15, .7)):
        q = np.tensordot(np.array(w), uv, (0, 1)); r = np.tensordot(np.array(w), pos, (0, 1))
        i = np.clip((q[:, 1] % 1 * S).astype(int), 0, S - 1); j = np.clip((q[:, 0] % 1 * S).astype(int), 0, S - 1)
        hit |= MARK[i, j] & (np.abs(np.stack([X[i, j], Y[i, j], Z[i, j]], 1) - r).max(1) > .08)
    if p['node'] == 'f4_lod': c = pos.mean(1); hit |= (np.abs(c[:, 0]) < .3) & (c[:, 1] > 1.5) & (np.ptp(pos, 1).max(1) < .35) & (c[:, 2] > 4) & (c[:, 2] < 6.4)   # (the probes before the fin)
    print(p['node'], 'shared', hit.sum())
    if hit.any(): out.append({**p, 'idx': p['idx'][hit], 'mat': 'plain'}); p['idx'] = p['idx'][~hit]
# the wells of the wheels are cream inside and have no doors here: with the wheels up they take the grey around them
WELL = [np.array(b) for b in ((-3.0, -1.2, .7, 2.3), (1.2, 3.0, .7, 2.3), (-.45, .45, -7.0, -5.0))]
for p in list(out):
    if p['mat'] != 'skin_lod' or p['node'] != 'f4_lod': continue
    q = p['pos'][p['idx']]; c = q.mean(1); n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; u = p['uv'][p['idx']].mean(1) % 1 * S
    t = rgb[np.clip(u[:, 1].astype(int), 0, S - 1), np.clip(u[:, 0].astype(int), 0, S - 1)]
    hit = (n[:, 1] < -.3) & (t[:, 0] - t[:, 2] > .03) & np.any([(c[:, 0] > b[0]) & (c[:, 0] < b[1]) & (c[:, 2] > b[2]) & (c[:, 2] < b[3]) for b in WELL], 0) & (c[:, 1] < .1) & ~MARK[np.clip(u[:, 1].astype(int), 0, S - 1), np.clip(u[:, 0].astype(int), 0, S - 1)]
    print('wells', hit.sum()); out.append({**p, 'idx': p['idx'][hit], 'mat': 'well'}); p['idx'] = p['idx'][~hit]
# a free strip for the plain colours (8 squares of 16 in a row)
from scipy.ndimage import binary_dilation, uniform_filter
u = uniform_filter((~binary_dilation(C, iterations=4)).astype(np.float32), (20, 136), mode='constant'); y, x = np.argwhere(u > .9999)[0]
at = A.Atlas(S, (int(x) - 64, int(y) - 8)); at.rgb = rgb; at._orm(0, 0, S, S, .5, 0); A.SW = 16
moved = {'skin_lod': (np.zeros(2), np.ones(2)), 'gear': (np.zeros(2), np.ones(2))}
colour = lambda m: {'canopy_glass': (np.array([.03, .034, .036]), .12, .3), 'plain': (np.array([.36, .39, .42]), .5, 0), 'well': (np.array([.112, .130, .153]), .5, 0)}.get(m)
body = A.bake(at, [p for p in out if p['mat'] not in ('gear', 'lamp_lens')], moved, colour); gear = A.bake(at, [p for p in out if p['mat'] in ('gear', 'lamp_lens')], moved, colour)
A.save(str(W / 'out_f4'), body, gear, None, at.orm)
Image.fromarray((np.clip(at.rgb, 0, 1) * 255 + .5).astype(np.uint8)).save(W / 'out_f4-tr_rgb.png')
M.sheets([([body], at.rgb, str(W / 'six_f4-tr.png')), ([body, gear], at.rgb, str(W / 'gear_f4.png'), ('left', 'front', (0, -40), (180, -30)))])
