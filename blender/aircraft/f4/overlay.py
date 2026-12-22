"""Overlay of the F-4E model on photographs and drawings, through the cameras solved for them (project venv, no Blender).

  .venv/bin/python blender/aircraft/f4/overlay.py [--out DIR] [--only F1,F2,F5,F6,plan,side,front] [--measure]

  --measure   no sheets: distance between the model's silhouette and the nearest strong edge of each photograph
camera.json holds, per photo, the camera of the bundle adjustment (position s, y, z; rotation vector; focal length in
pixels; body frame of geom.py with z lowered by "dz") and the picked check points. The photographs themselves stay in
renders/ref/f4 (gitignored); the sheets go to renders/aircraft/f4/overlay. The top view that calibrated the planform is
copyrighted: it is measured only and never drawn into a sheet.
"""
import argparse
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geom as G  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
CAM = json.load(open(os.path.join(HERE, 'camera.json')))
REF = os.path.join(REPO, 'renders', 'ref', 'f4')
FONT = '/System/Library/Fonts/Supplemental/Arial.ttf'
GROUPS = {
    'body': ((255, 60, 60), ('fuselage', 'fuselage_fwd', 'gun_fairing', 'nose_scoop', 'tail_details', 'pitot', 'canopy_mid', 'canopy_aft')),
    'intake': ((255, 170, 0), ('intake',)),
    'canopy': ((0, 220, 255), ('windscreen_glass', 'canopy_glass', 'canopy_rear_glass')),
    'wing': ((60, 255, 60), ('wing', 'ctl_slat_1', 'ctl_slat_2', 'ctl_flap', 'ctl_aileron')),
    'stab': ((255, 80, 255), ('ctl_stabilator',)),
    'fin': ((90, 150, 255), ('fin', 'ctl_rudder')),
    'nozzle': ((255, 255, 0), ('nozzle_1', 'nozzle_2')),
    'stores': ((255, 255, 255), ('wing_tank', 'inner_pylon', 'centre_tank', 'pod', 'chaff', 'slat_fairings')),
    'extra': ((255, 120, 160), ('parts_2020', 'gear')),
}


def rotvec(v):
    v = np.asarray(v, float)
    t = np.linalg.norm(v)
    k = v / t
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + math.sin(t) * K + (1 - math.cos(t)) * K @ K


def project(name, Q):
    """Body frame points -> pixels of the photograph."""
    c = CAM['photos'][name]
    p, M, (w, h) = np.array(c['pos']), rotvec(c['rot']), c['size']
    Q = np.asarray(Q, float)
    W = np.stack([Q[..., 1] - p[1], -(Q[..., 0] - p[0]), Q[..., 2] - CAM['dz'] - p[2]], -1) @ M.T
    return np.stack([w / 2 + c['f'] * W[..., 0] / W[..., 2], h / 2 + c['f'] * W[..., 1] / W[..., 2]], -1)


def parts_of(P, names):
    for k in P:
        if k in names or k[:-2] in names:
            yield P[k]


def mask(P, names, fn, size, ss=2):
    im = Image.new('L', (size[0] * ss, size[1] * ss), 0)
    d = ImageDraw.Draw(im)
    for md in parts_of(P, names):
        uv = fn(md.verts) * ss
        for f in md.faces:
            d.polygon([tuple(uv[i]) for i in f], fill=255)
    return im


def outline(m, size, width=1.0):
    ss = m.width // size[0]
    k = 2 * int(round(width * ss / 2)) + 1
    return ImageChops.subtract(m, m.filter(ImageFilter.MinFilter(k))).resize(size, Image.LANCZOS)


def draw(img, P, fn, width=1.2, dim=.78, crop=None, scale=1.0):
    """Photograph with the coloured outlines of every group."""
    if crop:
        x0, y0, x1, y1 = crop
        img = img.crop(crop)
        g = fn
        fn = lambda Q: g(Q) - [x0, y0]
    if scale != 1:
        img = img.resize((int(img.width * scale), int(img.height * scale)), Image.LANCZOS)
        g2 = fn
        fn = lambda Q: g2(Q) * scale
    out = img.point(lambda v: int(v * dim))
    for col, names in GROUPS.values():
        out.paste(Image.new('RGB', out.size, col), (0, 0), outline(mask(P, names, fn, out.size), out.size, width))
    return out


def label(im, text):
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT, 22)
    d.rectangle([0, 0, d.textlength(text, font=f) + 16, 32], fill=(0, 0, 0))
    d.text((8, 4), text, fill=(255, 255, 255), font=f)
    return im


def photo(name):
    return Image.open(os.path.join(REF, CAM['photos'][name]['file'])).convert('RGB')


# Kaboldy, F-4E three-view (Wikimedia Commons, CC BY-SA 3.0): metres per pixel and origins, fitted to span and wheelbase
DRAWING = ('drawings/kaboldy_F-4E_threeview.jpg', 'Kaboldy, CC BY-SA 3.0')
VIEWS = {'side': ((40, 20, 1480, 480), lambda Q: np.stack([62 + Q[..., 0] / .01336, 415 - Q[..., 2] / .01336], -1)),
         'plan': ((40, 430, 1480, 1345), lambda Q: np.stack([62 + Q[..., 0] / .01336, 885 + Q[..., 1] / .0131], -1)),
         'front': ((1480, 430, 1900, 1345), lambda Q: np.stack([1500 + Q[..., 2] / .01336, 885 + Q[..., 1] / .0131], -1))}


def drawing_sheet(view, scale=1.3):
    crop, fn = VIEWS[view]
    im = Image.open(os.path.join(REF, DRAWING[0])).convert('RGB')
    P = {k: v for k, v in G.model().items() if k != 'gear'}
    return draw(im, P, fn, width=1.3, dim=.80, crop=crop, scale=scale)


def measure(name, reach=.15):
    """Distance from the model's silhouette to the strongest edge of the photograph within +-reach metres along the
    normal, per part group: (count, signed median, median of the absolute value, 80th percentile) in centimetres;
    positive = the photograph's edge lies outside the model. It finds near edges only, so it confirms a fit and shows
    systematic shifts; it does not replace looking at the sheet."""
    c = CAM['photos'][name]
    P = G.model(stab=c.get('stab', 0), rudder=c.get('rudder', 0))
    fn, size = (lambda Q: project(name, Q)), tuple(c['size'])
    img = np.asarray(photo(name).convert('L').filter(ImageFilter.GaussianBlur(.8)), float)
    every = tuple(n for _, ns in GROUPS.values() for n in ns)
    m = np.asarray(mask(P, every, fn, size, ss=1).filter(ImageFilter.GaussianBlur(1.5)), float) / 255
    gy, gx = np.gradient(m)
    ys, xs = np.nonzero((m > .4) & (m < .6) & (np.hypot(gx, gy) > .08))
    V = {k: np.vstack([md.verts for md in parts_of(P, ns)]) for k, (_, ns) in GROUPS.items()}
    M, pos = rotvec(c['rot']), np.array(c['pos'])
    res = {k: [] for k in V}
    uv = {k: fn(v) for k, v in V.items()}
    dep = {k: np.stack([v[:, 1] - pos[1], -(v[:, 0] - pos[0]), v[:, 2] - CAM['dz'] - pos[2]], -1) @ M[2] for k, v in V.items()}
    for x, y in list(zip(xs, ys))[::3]:
        k, i, d = min(((k, *(lambda q: (int(q.argmin()), float(q.min())))(np.hypot(*(uv[k] - [x, y]).T))) for k in V), key=lambda t: t[2])
        ppm = c['f'] / dep[k][i]
        n = -np.array([gx[y, x], gy[y, x]]) / np.hypot(gx[y, x], gy[y, x])
        t = np.arange(-reach * ppm, reach * ppm + .01, .5)
        px, py = x + n[0] * t, y + n[1] * t
        if min(px.min(), py.min()) < 1 or px.max() > size[0] - 2 or py.max() > size[1] - 2:
            continue
        x0, y0 = px.astype(int), py.astype(int)
        fx, fy = px - x0, py - y0
        v = (img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx) * (1 - fy) + (img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx) * fy
        g = np.abs(np.gradient(v, .5))
        j = int(g.argmax())
        if g[j] > 6:
            res[k].append(t[j] / ppm * 100)
    out = {}
    for k, r in res.items():
        if len(r) >= 12:
            r = np.array(r)
            out[k] = (len(r), round(float(np.median(r)), 1), round(float(np.median(abs(r))), 1), round(float(np.percentile(abs(r), 80)), 1))
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(REPO, 'renders', 'aircraft', 'f4', 'overlay'))
    ap.add_argument('--only', default='F1,F2,F5,F6,side,plan,front')
    ap.add_argument('--measure', action='store_true')
    a = ap.parse_args()
    if a.measure:
        for n in a.only.split(','):
            if n not in VIEWS:
                print(n, measure(n))
        sys.exit()
    os.makedirs(a.out, exist_ok=True)
    for n in a.only.split(','):
        if n in VIEWS:
            label(drawing_sheet(n), f'{n}  {DRAWING[1]}').save(os.path.join(a.out, f'{n}.png'))
            print(n)
            continue
        c = CAM['photos'][n]
        P = G.model(stab=c.get('stab', 0), rudder=c.get('rudder', 0))
        im = draw(photo(n), P, lambda Q: project(n, Q), scale=c.get('scale', 1), crop=c.get('crop'))
        label(im, f"{n}  {c['credit']}").save(os.path.join(a.out, f'{n}.png'))
        print(n, im.size)
