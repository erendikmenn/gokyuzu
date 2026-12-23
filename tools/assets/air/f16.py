"""The light F-16 for missions: one mesh, one atlas, and two paints (tr, gr). Its standard skin carries the stars, "AL" and the
red fin cap of an American squadron, so that skin is never used here: both paints start from the plain greys of the "gri"
livery (blender/aircraft/f16/liveries/gri.py) with its unit art and serial painted over.

  python3 tools/assets/air/f16.py <work dir>      (dump.mjs has put f16.* and gri_* there)

What each paint carries (tests/missions-tr-hava.test.mjs reads this table from the packed files):
  tr  red-white-red roundels (both fuselage sides, left wing above, right wing below), the Turkish flag on both sides of the fin
  gr  blue-white-blue roundels (the same places), a blue-white-blue fin flash; nothing Turkish
Greek colours: FS 35237, 36251, 36307 and a 36320 radome ("Aegean Ghost": gmodelart.com 2025-01-06, f-16.net t=6387, haf.gr:
all Hellenic F-16s wear it). The screen values and the pattern are an estimate by eye, no photograph was traced.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, median_filter, binary_dilation
sys.path.insert(0, str(Path(__file__).parent))
import mesh as M
import atlas as A

W = Path(sys.argv[1]); S = 2048
HEX = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.
sm = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))

parts = M.load(str(W / 'f16'))
skin = [(p['pos'], p['nor'], p['uv'], p['idx']) for p in parts if p['mat'] == 'skin_lod']
P, N, C = M.uv_map(skin, S)
X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
gri = np.asarray(Image.open(W / 'gri_skin_color_gri.png').convert('RGB').resize((S, S), Image.BOX)) / 255.
side = np.sign(X)
fin = C & (np.abs(X) < .12) & (Y > 1.25) & (Z > 2.4)

# where the livery's own marks are, in metres on the airframe
near = lambda x, y, z, r: C & ((X - x) ** 2 + (Y - y) ** 2 + (Z - z) ** 2 < r * r)
FLAG = fin & (np.abs(Z - 4.575) < .27) & (np.abs(Y - 2.04) < .20)
TURKISH = near(.70, .36, -.69, .42) & (N[..., 0] > .3) | near(-.69, .37, -.71, .42) & (N[..., 0] < -.3) | near(-3.44, .07, 1.01, .5) & (N[..., 1] > .5) | near(3.44, -.01, 1.02, .5) & (N[..., 1] < -.5) | FLAG
UNIT = fin & (Y > 1.95) & ~FLAG | fin & (np.abs(Z - 4.0) < .55) & (np.abs(Y - 1.565) < .17)
CLEAN = C & ~UNIT & ~TURKISH      # the only place a grey may be taken from


def wipe(rgb, region):
    """The grey around it where something is drawn; the panel lines and rivets of the rest stay."""
    base = A.fill(rgb, region, 24, CLEAN)
    d = np.abs(rgb - base).max(-1)
    drawn = binary_dilation(region & (d > .045), iterations=5) & region
    return np.where(drawn[..., None], base, rgb)


plain = wipe(gri, UNIT)
bare = wipe(plain, TURKISH)


def tone(rgb):
    """Its two greys, and what the panel lines and the dirt do to them."""
    lum = median_filter(rgb.mean(-1)[::2, ::2], 9).repeat(2, 0).repeat(2, 1); lum = gaussian_filter(lum, 3)
    hi, lo = np.percentile(lum[C & (N[..., 1] < -.5)], 60), np.percentile(lum[C & (N[..., 1] > .8)], 50)
    c = lambda sel: np.median(rgb[sel], 0)
    top, low = c(C & (N[..., 1] > .8) & (np.abs(lum - lo) < .02)), c(C & (N[..., 1] < -.5) & (np.abs(lum - hi) < .02))
    t = np.clip((lum - lo) / (hi - lo), -.25, 1.25)[..., None]
    return np.clip(rgb / (top + (low - top) * t), .55, 1.35)


def decal(rgb, where, u, v, art):
    """art(u, v) → (colour (…,3), cover) laid on the texels `where`."""
    c, k = art(u[where], v[where]); k = k[:, None]
    rgb[where] = rgb[where] * (1 - k) + c * k


def rings(radius, colours):
    """A roundel: outer, middle, inner ring, equal steps."""
    def art(u, v):
        r = np.hypot(u, v) / radius; e = .012 / radius
        c = np.where((r > 2 / 3)[:, None], HEX(colours[0]), np.where((r > 1 / 3)[:, None], HEX(colours[1]), HEX(colours[2])))
        return c, 1 - sm(1 - e, 1 + e, r)
    return art


def ghost():
    """Aegean Ghost: three soft-edged greys right round the airframe, a plain radome."""
    a, b, c, nose = HEX('#66788a'), HEX('#7d868d'), HEX('#a0a5a5'), HEX('#8c949a')
    f = .95 * np.sin(.78 * Z + .85 * X + .4) + .55 * np.sin(.52 * Z - 1.25 * X + 1.7 * Y + 1.2) + .3 * np.sin(1.7 * X + .9 * Z + 2.6 * Y)
    f = f + .55 * np.clip(-N[..., 1], 0, 1) * (np.abs(X) < 9) + .25 * (Y < -.3)       # lighter from below
    k1, k2 = sm(-.30, -.16, f)[..., None], sm(.62, .76, f)[..., None]
    col = a + (b - a) * k1; col = col + (c - col) * k2
    rad = sm(-6.62, -6.66, Z)[..., None]
    return col + (nose - col) * rad


paint = {}
paint['tr'] = plain
g = tone(bare) * ghost()
BLUE = '#1d5597'
RING = (BLUE, '#eef1f3', BLUE)
decal(g, near(.70, .36, -.69, .6) & (N[..., 0] > .2), Z + .69, (Y - .36) / .84, rings(.24, RING))
decal(g, near(-.69, .37, -.71, .6) & (N[..., 0] < -.2), Z + .71, (Y - .37) / .84, rings(.24, RING))
decal(g, near(-3.44, .07, 1.01, .7) & (N[..., 1] > .5), X + 3.44, Z - 1.01, rings(.34, RING))
decal(g, near(3.44, -.01, 1.02, .7) & (N[..., 1] < -.5), X - 3.44, Z - 1.02, rings(.34, RING))


def flash(u, v):   # three upright stripes, 0.54 × 0.36 m
    e = .008; k = (1 - sm(.27 - e, .27 + e, np.abs(u))) * (1 - sm(.18 - e, .18 + e, np.abs(v)))
    return np.where((np.abs(u) < .09)[:, None], HEX('#eef1f3'), HEX(BLUE)), k


for s in (-1, 1):      # (straight across the sheet: where pieces of this light mesh share texels, their own places would put a notch in it)
    at = fin & (side == s) & (np.abs(Z - 4.60) < .4) & (np.abs(Y - 1.98) < .3); i, j = np.nonzero(at); D = np.c_[j, i, np.ones(len(i))]; k = np.ones(len(i), bool)
    for _ in range(6):
        z, y = (np.linalg.lstsq(D[k], q[at][k], rcond=None)[0] for q in (Z, Y)); k = np.hypot(D @ z - Z[at], D @ y - Y[at]) < .02
    J, I_ = np.meshgrid(np.arange(S), np.arange(S)); decal(g, at, J * z[0] + I_ * z[1] + z[2] - 4.60, J * y[0] + I_ * y[1] + y[2] - 1.98, flash)
paint['gr'] = g

# (the two rods of the main gear are 'dark' like the vents: what hangs below the belly goes with the wheels)
for p in [q for q in parts if q['mat'] == 'dark']:
    isl = M.islands(p['pos'], p['idx']); low = np.array([p['pos'][p['idx'][isl == k].ravel()][:, 1].min() < -1.05 for k in isl])
    parts.append({**p, 'mat': 'gear_rod', 'idx': p['idx'][low]}); p['idx'] = p['idx'][~low]
GEAR = {'gear_rod', 'gear_strut', 'gear_piston', 'tire', 'wheel_hub', 'lamp_lens'}
FREE = (1640, 40); PICTURES = []
nozzle = Image.open(W / 'f16_nozzle_color.png').convert('RGB').resize((128, 128), Image.LANCZOS)
for name, rgb in paint.items():
    at = A.Atlas(S, FREE); at.rgb = np.clip(rgb, 0, 1).copy()
    at._orm(0, 0, S, S, .55, 0)
    moved = {'skin_lod': (np.zeros(2), np.ones(2)), 'nozzle': at.put(nozzle, FREE[0], FREE[1] + 200, rough=.42, metal=.7)}
    # a chrome part would mirror nothing here: greys instead of full metal
    colour = lambda m: {'gear_piston': (np.array([.6, .61, .62]), .3, .4), 'metal': (np.array([.42, .42, .43]), .4, .4), 'canopy_lod': (np.array([.03, .028, .022]), .12, .35)}.get(m)
    body = A.bake(at, [p for p in parts if p['mat'] not in GEAR], moved, colour)
    gear = A.bake(at, [p for p in parts if p['mat'] in GEAR], moved, colour)
    if name == 'tr': A.save(str(W / 'out_f16'), body, gear, None, at.orm)
    Image.fromarray((np.clip(at.rgb, 0, 1) * 255 + .5).astype(np.uint8)).save(W / f'out_f16-{name}_rgb.png')
    PICTURES.append(([body], at.rgb, str(W / f'six_f16-{name}.png')))
    if name == 'tr': PICTURES.append(([body, gear], at.rgb, str(W / 'gear_f16.png'), ('left', 'front', (0, -40), (180, -30))))
M.sheets(PICTURES)
