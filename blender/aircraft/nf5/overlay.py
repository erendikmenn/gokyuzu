"""Three-view check sheet: the orthographic Workbench previews (build.py --preview DIR) with the published dimensions
and planforms drawn on top (red = published data, green = points read off a beam-on reference photo, blue = limits).

  .venv/bin/python blender/aircraft/nf5/overlay.py DIR [OUT.png]
"""
import os
import sys
import json
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geom as G  # noqa: E402

FONT = '/System/Library/Fonts/Supplemental/Arial.ttf'

# side-view outline read off the 2016 beam-on photo (s, z above ground; see geom.py docstring)
PHOTO_TOP = [(1.0, 1.47), (2.0, 1.70), (3.0, 1.93), (4.0, 2.05), (4.9, 2.47), (5.5, 2.57), (6.2, 2.52), (7.0, 2.35),
             (8.0, 2.40), (9.0, 2.20), (10.5, 2.10), (13.6, 1.82), (12.4, 4.02), (13.15, 4.02), (11.1, 2.20),
             (13.65, 1.81)]
PHOTO_BOT = [(2.0, 1.13), (3.0, 1.05), (4.0, 1.02), (6.0, 0.99), (8.0, 0.92), (10.0, 0.90), (12.0, 0.90),
             (14.36, 1.04), (14.36, 1.58)]
PHOTO_TANK = [(6.37, 1.05), (9.64, 1.05)]


def main():
    d = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(d, 'threeview_check.png')
    meta = json.load(open(os.path.join(d, 'view.json')))
    k = meta['k']
    font = ImageFont.truetype(FONT, 18)
    imgs = {}

    def load(name):
        im = Image.open(os.path.join(d, f'pv_{name}.png')).convert('RGB')
        return im, ImageDraw.Draw(im)

    # ---- side (nose to the right)
    im, dr = load('side')
    W, H = im.size
    P = lambda s, z: (W / 2 + (7.2 - s) * k, H / 2 - (z - 2.0) * k)  # noqa: E731
    red, grn, blu = (220, 30, 30), (0, 160, 60), (40, 80, 230)
    dr.line([P(-0.5, 0), P(15, 0)], fill=(0, 0, 0), width=2)
    dr.line([P(-0.5, 4.02), P(15, 4.02)], fill=blu, width=1)
    for s in (0.0, G.LENGTH):
        dr.line([P(s, -0.2), P(s, 4.3)], fill=blu, width=1)
    fin = [(10.85, 1.85), (12.39, 4.02), (13.10, 4.02), (13.68, 1.85)]
    dr.line([P(*p) for p in fin], fill=red, width=2)
    for s in (G.NOSE_AXLE[0], G.MAIN_AXLE[0]):
        x, y = P(s, 0)
        dr.ellipse([x - 7, y - 7, x + 7, y + 7], outline=red, width=3)
    x, y = P(G.CG_S, G.CG_Z)
    dr.ellipse([x - 9, y - 9, x + 9, y + 9], outline=red, width=2)
    dr.line([x - 12, y, x + 12, y], fill=red, width=2)
    dr.line([x, y - 12, x, y + 12], fill=red, width=2)
    for p in PHOTO_TOP + PHOTO_BOT + PHOTO_TANK:
        x, y = P(*p)
        dr.ellipse([x - 5, y - 5, x + 5, y + 5], fill=grn)
    dr.text((10, 10), 'SIDE  red: fin (exposed area 3.83 m², AR 1.22, taper 0.25, c/4 25°), wheel contacts (spec.js), CG;'
            '  blue: length 14.36 m, height 4.02 m;  green: beam-on photo', fill=(0, 0, 0), font=font)
    imgs['side'] = im

    # ---- top (nose up)
    im, dr = load('top')
    W, H = im.size
    T = lambda s, y: (W / 2 + y * k, H / 2 - (7.2 - s) * k)  # noqa: E731
    for sd in (1, -1):
        wing = [(G.WING_LE0, 0), (G.WING_TLE, sd * G.WING_SEMI), (G.WING_TLE + G.WING_CT, sd * G.WING_SEMI),
                (G.WING_LE0 + G.WING_C0, 0)]
        dr.line([T(*p) for p in wing], fill=red, width=2)
        # c/4 line
        dr.line([T(G.WING_LE0 + 0.25 * G.WING_C0, 0), T(G.WING_TLE + 0.25 * G.WING_CT, sd * G.WING_SEMI)], fill=red, width=1)
        stab = [(11.73, 0), (11.73 + 0.641 * 2.14, sd * 2.14), (11.73 + 0.641 * 2.14 + 2.01 - 0.70 * 2.14, sd * 2.14),
                (11.73 + 2.01, 0)]
        dr.line([T(*p) for p in stab], fill=red, width=2)
        dr.line([T(5.5, sd * 3.935), T(10.5, sd * 3.935)], fill=blu, width=1)
        x, y = T(G.MAIN_AXLE[0], sd * 1.675)
        dr.ellipse([x - 7, y - 7, x + 7, y + 7], outline=red, width=3)
    x, y = T(G.NOSE_AXLE[0], 0)
    dr.ellipse([x - 7, y - 7, x + 7, y + 7], outline=red, width=3)
    for s in (0.0, G.LENGTH):
        dr.line([T(s, -4.5), T(s, 4.5)], fill=blu, width=1)
    dr.text((10, 10), 'TOP  red: wing (S 15.79 m², b 7.696 m, λ 0.20, c/4 24°), stabilator (b 4.28 m, λ 0.33, c/4 25°)',
            fill=(0, 0, 0), font=font)
    dr.text((10, 34), '     blue: span over tip tanks 7.87 m, length 14.36 m; circles: wheels (track 3.35, base 4.67)',
            fill=(0, 0, 0), font=font)
    imgs['top'] = im

    # ---- front (left wing on the right of the picture)
    im, dr = load('front')
    W, H = im.size
    F = lambda y, z: (W / 2 - y * k, H / 2 - (z - 2.0) * k)  # noqa: E731
    dr.line([F(-4.6, 0), F(4.6, 0)], fill=(0, 0, 0), width=2)
    dr.line([F(-4.6, 4.02), F(4.6, 4.02)], fill=blu, width=1)
    for y in (-3.935, 3.935):
        dr.line([F(y, 0), F(y, 2.5)], fill=blu, width=1)
    for y in (-1.675, 1.675, 0):
        x, yy = F(y, 0)
        dr.ellipse([x - 7, yy - 7, x + 7, yy + 7], outline=red, width=3)
    dr.text((10, 10), 'FRONT  blue: span 7.87 m, height 4.02 m; red: wheel contacts', fill=(0, 0, 0), font=font)
    imgs['front'] = im

    # sheet: top on the left, side + front stacked on the right
    t, s, f = imgs['top'], imgs['side'], imgs['front']
    Wt = t.size[0] + max(s.size[0], f.size[0])
    Ht = max(t.size[1], s.size[1] + f.size[1])
    sheet = Image.new('RGB', (Wt, Ht), 'white')
    sheet.paste(t, (0, 0))
    sheet.paste(s, (t.size[0], 0))
    sheet.paste(f, (t.size[0], s.size[1]))
    sheet.save(out)
    for n, im in imgs.items():
        im.save(os.path.join(d, f'check_{n}.png'))
    print('wrote', out)


main()
