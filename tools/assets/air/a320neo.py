"""The light A320neo for missions, in a paint of no airline: the model's own skin names a real one, so the title, the flags, the
city name, the bird, the tulip and the registration are painted over and the tail gets a plain blue sweep. The registration
has a letter no real one can have (Ş).      python3 tools/assets/air/a320neo.py <work dir>"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import binary_dilation, median_filter
sys.path.insert(0, str(Path(__file__).parent))
import mesh as M
import atlas as A

W = Path(sys.argv[1])
HEX = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.
sm = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
parts = M.load(str(W / 'a320neo'))
of = lambda m: [(p['pos'], p['nor'], p['uv'], p['idx']) for p in parts if p['mat'] == m]
tex = lambda n: np.asarray(Image.open(W / f'a320neo_{n}').convert('RGB')) / 255.
NAVY, SKY, PALE = HEX('#16406e'), HEX('#3f8fc4'), HEX('#a9cfe6')


def sweep(rgb, P):
    """The blue of the tail: three slanted bands that run from the fin down into the rear fuselage."""
    s = P[..., 2] - .95 * P[..., 1]
    for edge, c in ((9.2, PALE), (9.75, SKY), (10.7, NAVY)):
        k = sm(edge - .02, edge + .02, s)[..., None]
        rgb = rgb * (1 - k) + c * k * np.clip(rgb.mean(-1, keepdims=True) / .93, .7, 1.05)
    return rgb


# --- fuselage: what is drawn on the white is taken away inside these boxes (x0, x1, y0, y1; both sides)
f = tex('lod_fuselage_color.png'); r, g, b = f[..., 0], f[..., 1], f[..., 2]; lum = f.mean(-1)
blue, red, grey = (b - r) > .05, (r - b) > .12, (lum < .93) & (lum > .55) & (np.abs(r - b) < .16)
bad = np.zeros(lum.shape, bool); window = binary_dilation(lum < .5, iterations=3)
for x0, x1, y0, y1, what in ((316, 876, 168, 214, blue), (316, 876, 298, 343, blue), (884, 922, 176, 202, blue | red | grey), (884, 922, 310, 337, blue | red | grey), (150, 216, 116, 138, blue), (150, 216, 374, 394, blue),
                             (970, 1024, 78, 150, grey | blue), (970, 1024, 362, 424, grey | blue), (0, 312, 512 + 88, 512 + 216, grey | blue), (0, 312, 512 + 296, 512 + 420, grey | blue),
                             (385, 465, 512 + 102, 512 + 134, blue | grey), (385, 465, 512 + 386, 512 + 412, blue | grey), (612, 706, 512 + 170, 512 + 206, blue | grey), (612, 706, 512 + 304, 512 + 342, blue | grey)):
    box = np.zeros_like(bad); box[y0:y1, x0:x1] = True; bad |= box & what & ~(window if y1 - y0 > 60 else np.zeros_like(window))     # (the tulip lies under the windows: they stay)
bad = binary_dilation(bad, iterations=2) & ~binary_dilation(lum < .5, iterations=2) | bad
white = A.fill(f, bad, 8, lum > .9)
P, N, C = M.uv_map(of('fuselage'), 1024)
white = np.where(C[..., None], sweep(white, P), white)
font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 30)
t = Image.new('L', (120, 44)); ImageDraw.Draw(t).text((60, 19), 'TC-KUŞ', 255, font=font, anchor='mm')
for img, x, y in ((t, 614, 512 + 306), (t.rotate(180), 614, 512 + 172)):
    k = np.asarray(img.resize((88, 32), Image.LANCZOS))[..., None] / 255.; white[y:y + 32, x:x + 88] = white[y:y + 32, x:x + 88] * (1 - k) + HEX('#eef2f5') * k

# --- fin and wing tips
Pt, _, Ct = M.uv_map(of('tail'), 1024)          # (a square map of the 2:1 sheet)
ta = np.asarray(Image.open(W / 'a320neo_lod_tail_color.png').convert('RGB').resize((1024, 1024), Image.LANCZOS)) / 255.
line = np.clip(ta[..., 0] / np.maximum(median_filter(ta[..., 0], 15), .05), .75, 1.05) * ((ta[..., 1] < .3)) + (ta[..., 1] >= .3)
fin = np.ones_like(ta) * .93
fin = np.where((np.abs(Pt[..., 0]) > 10)[..., None], NAVY, sweep(fin, Pt)) * line[..., None]

at = A.Atlas(2048, (1024, 1568))
moved = {'fuselage': at.put(white, 0, 0, rough=.34), 'wing': at.put(tex('lod_wing_color.png'), 1024, 0, rough=.45), 'tail': at.put(fin, 0, 1024, 1024, 512, rough=.32),
         'htail': at.put(tex('lod_htail_color.png'), 1024, 1024, rough=.45), 'nacelle': at.put(tex('lod_nacelle_color.png'), 1536, 1024, rough=.32),
         'belly': at.put(tex('lod_belly_color.png'), 1792, 1024, rough=.4), 'spinner': at.put(tex('lod_spinner_color.png'), 1792, 1152, rough=.4), 'tire': at.put(tex('lod_tire_color.jpg'), 1792, 1280, 128, 128, rough=.85)}
colour = lambda m: {'gear_chrome': (np.array([.6, .61, .62]), .3, .4), 'inlet_lip': (np.array([.5, .51, .52]), .4, .4), 'core': (np.array([.4, .4, .4]), .45, .5), 'exhaust': (np.array([.16, .15, .14]), .5, .5)}.get(m)
GEAR = {'gear', 'leg_door', 'gear_chrome', 'tire', 'hub'}
body = A.bake(at, [p for p in parts if p['mat'] not in GEAR], moved, colour); gear = A.bake(at, [p for p in parts if p['mat'] in GEAR], moved, colour)
A.save(str(W / 'out_a320neo'), body, gear, None, at.orm)
Image.fromarray((np.clip(at.rgb, 0, 1) * 255 + .5).astype(np.uint8)).save(W / 'out_a320neo-plain_rgb.png')
M.sheets([([body], at.rgb, str(W / 'six_a320neo-plain.png')), ([body, gear], at.rgb, str(W / 'gear_a320neo.png'), ('left', 'three-quarter', (0, -40), (180, -30)))])
