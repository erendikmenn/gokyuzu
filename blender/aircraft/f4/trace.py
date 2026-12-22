"""Paint schemes traced from photographs: rectify a photograph onto the aircraft's side plane and turn it into flat colours.

  .venv/bin/python blender/aircraft/f4/trace.py [--only fin_60yil,...] [--check DIR]

The photographs (openly licensed, listed with author and page in docs/aircraft/f4-veri.md section 15 and next to each entry
below) are not in the repository: they lie in renders/ref/f4/orig. The result, assets/aircraft/f4/_art/<name>.png, is a
drawing in a handful of flat colours on a plane in body metres (geom.py: s aft of the radome tip, z up); photographic light,
grain, panel lines and lamps are gone. It is an input of the livery modules (liveries/*.py) and is not shipped by itself.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial.transform import Rotation

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geom as G  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
PHOTO = os.path.join(REPO, 'renders', 'ref', 'f4', 'orig')
ART = os.path.join(REPO, 'assets', 'aircraft', 'f4', '_art')
Image.MAX_IMAGE_PIXELS = None


def homography(src, dst):
    """3x3 matrix that carries the points src (n, 2) to dst, least squares for n > 4."""
    A = []
    for (x, y), (u, v) in zip(src, dst):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y, -u], [0, 0, 0, x, y, 1, -v * x, -v * y, -v]]
    return np.linalg.svd(np.array(A, float))[2][-1].reshape(3, 3)


def solved(name, scale, y=0.0):
    """Projection of a photograph solved in camera_solve.py: (s, z) on the plane y -> pixels of the original."""
    c = json.load(open(os.path.join(HERE, 'camera.json')))
    p, dz = c['photos'][name], c['dz']
    M = Rotation.from_rotvec(p['rot']).as_matrix()
    w, h = p.get('size', (1920, 1280))

    def f(s, z):
        q = np.stack([np.full(s.shape, y - p['pos'][1]), p['pos'][0] - s, z - dz - p['pos'][2]])
        c = np.tensordot(M, q, 1)
        return (w / 2 + p['f'] * c[0] / c[2]) * scale, (h / 2 + p['f'] * c[1] / c[2]) * scale
    return f


def plane(pairs):
    """Projection from picked pairs ((s, z), (u, v))."""
    H = homography([p[0] for p in pairs], [p[1] for p in pairs])

    def f(s, z):
        q = H @ np.stack([s.ravel(), z.ravel(), np.ones(s.size)])
        return (q[0] / q[2]).reshape(s.shape), (q[1] / q[2]).reshape(s.shape)
    return f


def snap(photo, pairs, reach=.12, rounds=3, z=(3.45, 4.90)):
    """Homography from picked pairs, then pulled onto the fin's leading edge: the strongest edge of the photograph near it."""
    from scipy.optimize import least_squares
    zz = np.linspace(*z, 40)
    le = np.array([[G.fin_le(q), q] for q in zz])
    nrm = np.gradient(le, axis=0)
    nrm = np.stack([-nrm[:, 1], nrm[:, 0]], 1) / np.hypot(*nrm.T)[:, None]
    t = np.linspace(-reach, reach, 121)
    im = np.asarray(Image.open(os.path.join(PHOTO, photo)).convert('RGB'), np.float32)
    src, dst = np.array([p[0] for p in pairs], float), np.array([p[1] for p in pairs], float)
    H = homography(src, dst)
    H /= H[2, 2]
    go = lambda H, q: (lambda r: r[:2] / r[2])(H @ np.stack([q[..., 0].ravel(), q[..., 1].ravel(), np.ones(q[..., 0].size)])).reshape(2, *q.shape[:-1])
    for i in range(rounds):
        r = t / (1 + i)
        q = le[:, None] + nrm[:, None] * r[None, :, None]
        u, v = go(H, q)
        a = np.stack([ndimage.map_coordinates(im[..., c], [v, u], order=1, mode='nearest') for c in range(3)], -1)
        a = ndimage.gaussian_filter1d(a, 2.0, axis=1)
        e = np.abs(np.gradient(a, axis=1)).sum(-1) * np.exp(-(r / reach * 1.2) ** 2)
        j = e.argmax(1)
        hit = np.stack([u[np.arange(40), j], v[np.arange(40), j]], 1)
        ok = e.max(1) > np.median(e) * 3
        k = np.linalg.norm(go(H, le + np.array([.01, 0])) - go(H, le), axis=0).mean() / .01             # pixels per metre

        def res(h):
            M = np.append(h, 1).reshape(3, 3)
            d = np.linalg.solve(M, np.append(hit[ok].T, np.ones((1, ok.sum())), 0))
            d = (d[:2] / d[2]).T
            n = (((d[:, None] - le[None]) * nrm[None]).sum(-1))[np.arange(len(d)), np.linalg.norm(d[:, None] - le[None], axis=-1).argmin(1)]
            return np.concatenate([n / .008, ((go(M, src) - dst.T) / k / .03).ravel()])
        H = np.append(least_squares(res, (H / H[2, 2]).ravel()[:8], x_scale=np.maximum(np.abs(H.ravel()[:8]), 1e-6), loss='soft_l1').x, 1).reshape(3, 3)
    print(f'[f4 trace] {photo}: leading edge within {np.median(np.abs(res(H.ravel()[:8])[:ok.sum()])) * 8:.0f} mm, picks {np.round(np.abs(res(H.ravel()[:8])[ok.sum():]) * 30).astype(int)} mm')

    def f(s, z):
        return tuple(go(H, np.stack([s, z], -1)))
    return f


def rectify(photo, f, box, ppm):
    """Photograph on the plane: box (s0, s1, z0, z1), s to the right, z up."""
    im = Image.open(os.path.join(PHOTO, photo)).convert('RGB')
    w, h = round((box[1] - box[0]) * ppm), round((box[3] - box[2]) * ppm)
    s, z = np.meshgrid(box[0] + (np.arange(w) + .5) / ppm, box[3] - (np.arange(h) + .5) / ppm)
    u, v = f(s, z)
    x0, y0, x1, y1 = (int(max(0, u.min() - 4)), int(max(0, v.min() - 4)), int(min(im.width, u.max() + 5)), int(min(im.height, v.max() + 5)))
    a = np.asarray(im.crop((x0, y0, x1, y1)), np.float32)
    k = max(1.0, np.hypot(np.gradient(u, axis=1).mean(), np.gradient(v, axis=1).mean()))      # source pixels per art pixel
    if k > 1.2:
        a = ndimage.gaussian_filter(a, (k * .4, k * .4, 0))
    return np.stack([ndimage.map_coordinates(a[..., i], [v - y0, u - x0], order=1, mode='nearest') for i in range(3)], -1)


def grid(img, box, ppm, step=.25):
    """Check sheet: metres and the outline of the model's fin over a rectified picture."""
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    X, Y = (lambda s: (s - box[0]) * ppm), (lambda z: (box[3] - z) * ppm)
    for s in np.arange(np.ceil(box[0] / step) * step, box[1], step):
        d.line([X(s), 0, X(s), im.height], fill=(255, 255, 0) if abs(s - round(s)) < 1e-6 else (130, 130, 60))
        d.text((X(s) + 2, 2), f'{s:.2f}', fill=(255, 0, 255))
    for z in np.arange(np.ceil(box[2] / step) * step, box[3], step):
        d.line([0, Y(z), im.width, Y(z)], fill=(255, 255, 0) if abs(z - round(z)) < 1e-6 else (130, 130, 60))
        d.text((2, Y(z) + 2), f'{z:.2f}', fill=(255, 0, 255))
    zz = np.linspace(3.3, 4.97, 40)
    for fn in (G.fin_le, G.fin_te, G.rudder_s):
        d.line([(X(fn(z)), Y(z)) for z in zz], fill=(0, 255, 0), width=2)
    return im


# ---------------------------------------------------------------------------------------------------------------- flat colours
def lab(c):
    c = np.clip(np.asarray(c, np.float32) / 255, 0, 1)
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    X = c @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]], np.float32) / np.array([.9505, 1, 1.089], np.float32)
    f = np.where(X > .008856, np.cbrt(X), 7.787 * X + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def levels(img, black, white):
    """Undo the exposure: the photographed black and white (sRGB) become the ones of paint."""
    b, w = np.array(black, np.float32), np.array(white, np.float32)
    lo, hi = np.array([20, 21, 23], np.float32), np.array([226, 226, 222], np.float32)
    return np.clip(lo + (img - b) / (w - b) * (hi - lo), 0, 255)


def inpaint(img, hole, soft=0.0):
    """Fill a mask from its surroundings (nearest colour, then smoothed inside)."""
    i = ndimage.distance_transform_edt(hole, return_distances=False, return_indices=True)
    out = img[i[0], i[1]]
    if soft:
        k = ndimage.gaussian_filter(hole.astype(np.float32), 1.0)[..., None]
        out = out * (1 - k) + ndimage.gaussian_filter(out, (soft, soft, 0)) * k
    return out


def kmeans(x, k, n=24, seed=3):
    rng = np.random.default_rng(seed)
    x = x[rng.choice(len(x), min(len(x), 40000), replace=False)]
    c = [x[0]]
    d = ((x - c[0]) ** 2).sum(1)
    for _ in range(k - 1):                                   # farthest-point start with a little chance in it
        c.append(x[rng.choice(len(x), p=d ** 1.3 / (d ** 1.3).sum())])
        d = np.minimum(d, ((x - c[-1]) ** 2).sum(1))
    c = np.array(c)
    for _ in range(n):
        j = ((x[:, None] - c[None]) ** 2).sum(-1).argmin(1)
        c = np.array([x[j == i].mean(0) if (j == i).any() else c[i] for i in range(len(c))])
    return c


def flat(img, k=None, palette=None, smooth=1.3, weight=(1, 1, 1)):
    """Picture in k colours of its own (or the given palette [(colour looked for, colour painted), ...]) with smooth edges."""
    q = lab(img) * np.array(weight, np.float32)
    if palette:
        C = lab(np.array([hx(a) for a, _ in palette])) * np.array(weight, np.float32)
        paint = np.array([hx(b) for _, b in palette], np.float32)
    else:
        C = kmeans(q.reshape(-1, 3), k)
        paint = None
    best, idx = None, np.zeros(q.shape[:2], np.int32)
    lab_i = np.stack([((q - c) ** 2).sum(-1) for c in C], 0).argmin(0)
    for i in range(len(C)):
        w = ndimage.gaussian_filter((lab_i == i).astype(np.float32), smooth)
        if best is None:
            best = w
        else:
            m = w > best
            idx[m], best = i, np.maximum(best, w)
    if paint is None:
        paint = np.array([np.median(img[lab_i == i], 0) if (lab_i == i).any() else (0, 0, 0) for i in range(len(C))], np.float32)
    out = paint[idx]
    return ndimage.gaussian_filter(out, (.55, .55, 0)), idx


def hx(h):
    h = h.lstrip('#')
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


class Canvas:
    """Side-plane picture in body metres."""

    def __init__(self, box, ppm):
        self.box, self.ppm = box, ppm
        self.w, self.h = round((box[1] - box[0]) * ppm), round((box[3] - box[2]) * ppm)
        self.S, self.Z = np.meshgrid(box[0] + (np.arange(self.w) + .5) / ppm, box[3] - (np.arange(self.h) + .5) / ppm)

    def poly(self, pts):
        im = Image.new('L', (self.w, self.h))
        ImageDraw.Draw(im).polygon([((s - self.box[0]) * self.ppm, (self.box[3] - z) * self.ppm) for s, z in pts], fill=255)
        return np.asarray(im) > 127

    def rect(self, s0, s1, z0, z1):
        return (self.S > s0) & (self.S < s1) & (self.Z > z0) & (self.Z < z1)

    def line(self, a, b, half):
        a, b = np.array(a, float), np.array(b, float)
        d = b - a
        t = np.clip(((self.S - a[0]) * d[0] + (self.Z - a[1]) * d[1]) / (d @ d), 0, 1)
        return np.hypot(self.S - a[0] - t * d[0], self.Z - a[1] - t * d[1]) < half


FIN_BOX, FIN_PPM = (13.4, 18.7, 3.05, 5.1), 330


def fin_mask(C, te=0.0, edge=.035):
    """The fin of the model, its trailing edge at the root moved by te (the photographs show the rudder foot shorter)."""
    zz = np.linspace(3.05, 4.97, 60)
    sh = lambda z: te * np.clip((4.9 - z) / 1.7, 0, 1)
    P = [(G.fin_le(max(z, 3.3)) + edge * 1.6 - (0 if z >= 3.3 else .3), z) for z in zz] + [(G.fin_te(z) + sh(z) - edge, z) for z in zz[::-1]]
    return C.poly([(s, min(z, 4.975 - edge)) for s, z in P])


def stretch(img, C, te):
    """Move the picture's trailing edge (te at the root) back to the model's behind the rudder hinge."""
    z = C.Z
    a, b = G.rudder_s(np.minimum(z, 4.9)), np.interp(z, G.FIN_TE[:, 0], G.FIN_TE[:, 1])
    k = (b + te * np.clip((4.9 - z) / 1.7, 0, 1) - a) / (b - a)
    s = np.where(C.S > a, a + (C.S - a) * k, C.S)
    x = (s - C.box[0]) * C.ppm - .5
    y = (C.box[3] - z) * C.ppm - .5
    return np.stack([ndimage.map_coordinates(img[..., i], [y, x], order=1, mode='nearest') for i in range(img.shape[-1])], -1)


def save(name, rgb, alpha=None, C=None):
    os.makedirs(ART, exist_ok=True)
    a = np.clip(rgb, 0, 255)
    if alpha is not None:
        a = np.concatenate([a, np.clip(alpha, 0, 1)[..., None] * 255], -1)
    im = Image.fromarray((a + .5).astype(np.uint8))
    tmp = os.path.join(ART, f'.{name}.png')
    im.save(tmp)
    os.replace(tmp, os.path.join(ART, name + '.png'))
    if C is not None:
        json.dump({'box': C.box, 'ppm': C.ppm}, open(os.path.join(ART, name + '.json'), 'w'))
    print('[f4 trace]', name, im.size)


def crop_pairs(photo, box, width, pts):
    """Pairs picked in a crop (fractions of the photograph) shown `width` pixels wide."""
    W, H = Image.open(os.path.join(PHOTO, photo)).size
    k = (box[2] - box[0]) * W / width
    return [(sz, (box[0] * W + u * k, box[1] * H + v * k)) for sz, (u, v) in pts]


# ---------------------------------------------------------------------------------------------------------------- the schemes
def lettering(C, text, font, box, slant=0.0, colour='#ffffff', index=0):
    """One line of type filling box (s0, s1, z0, z1), slant in degrees. -> RGBA like the art, for texts too small to trace."""
    from PIL import ImageFont
    f = ImageFont.truetype(font, 400, index=index)
    x0, y0, x1, y1 = f.getbbox(text)
    im = Image.new('L', (x1 - x0, y1 - y0))
    ImageDraw.Draw(im).text((-x0, -y0), text, font=f, fill=255)
    if slant:
        k = np.tan(np.radians(slant))
        w = im.width + int(k * im.height)
        im = im.transform((w, im.height), Image.AFFINE, (1, k, -k * im.height, 0, 1, 0), Image.BICUBIC)
    w, h = round((box[1] - box[0]) * C.ppm), round((box[3] - box[2]) * C.ppm)
    im = im.resize((w, h), Image.LANCZOS)
    a = np.zeros((C.h, C.w), np.float32)
    x, y = round((box[0] - C.box[0]) * C.ppm), round((C.box[3] - box[3]) * C.ppm)
    a[y:y + h, x:x + w] = np.asarray(im, np.float32) / 255
    return np.broadcast_to(np.array(hx(colour), np.float32), (C.h, C.w, 3)), a


def text_layer(C, img, area, test, grow=1):
    """Lettering inside an area: mask of the pixels the test finds, closed and smoothed."""
    m = area & test
    m = ndimage.binary_opening(m, iterations=1)
    if grow:                                                                 # scipy reads 0 as 'until nothing changes'
        m = ndimage.binary_dilation(m, iterations=grow)
    return ndimage.gaussian_filter(m.astype(np.float32), 1.0)


def fin_60yil():
    """77-0296, 2019: wallycacsabre, CC BY 2.0, commons File:2019_Royal_International_Air_Tattoo_1P4A7481_(48382664702).jpg"""
    C, te = Canvas(FIN_BOX, FIN_PPM), -.17
    img = rectify('yil60_L.jpg', solved('F2', 3.5), C.box, C.ppm)
    img = levels(img, (28, 24, 26), (232, 232, 232))
    bad = ~fin_mask(C, te) | C.rect(14.9, 15.32, 3.9, 4.2) & C.line((14.95, 3.98), (15.35, 4.13), .07) | C.rect(16.80, 16.97, 4.52, 4.63)
    bad |= C.line((17.28, 3.14), (17.76, 4.34), .021) | C.line((17.76, 4.34), (18.00, 4.72), .014) | C.rect(15.0, 18, 3.05, 3.30) & (C.Z < 3.32 - .055 * (C.S - 15.5))
    bad |= C.poly([(18.24, 4.93), (18.7, 4.96), (18.7, 4.70), (18.2, 4.72)])
    img = inpaint(img, bad)
    hue = lab(img)
    gold = (hue[..., 2] > 26) & (hue[..., 0] > 42)
    white = (hue[..., 0] > 66) & (np.abs(hue[..., 1]) < 12) & (np.abs(hue[..., 2]) < 14)
    A = {'phantom': C.poly([(14.5, 3.45), (15.66, 3.45), (15.70, 3.62), (15.86, 3.62), (15.86, 3.76), (15.69, 3.77), (15.69, 3.86), (14.6, 3.86)]),
         'filo': C.rect(16.05, 17.06, 4.26, 4.60), 'years': C.rect(17.16, 18.05, 3.26, 3.565)}
    num = C.rect(15.6, 17.44, 3.32, 4.29)
    digits = ndimage.binary_fill_holes(gold & num & ~A['phantom'] & ~A['years'])
    holes = [C.poly(p) for p in ([(16.03, 4.12), (16.68, 4.12), (16.68, 3.9), (16.03, 3.93)], [(15.98, 3.82), (16.28, 3.82), (16.24, 3.5), (15.94, 3.5)], [(16.86, 4.12), (17.14, 4.12), (17.06, 3.48), (16.74, 3.48)])]
    for h in holes:
        digits &= ~h | gold
    text = {k: text_layer(C, img, m, white if k == 'filo' else gold) for k, m in A.items()}
    # the M of PHANTOM touches the 6 and a glove covers the end of the 0: on the right side the number stands alone, so the
    # left edge of the 6 and the right one of the 0 are drawn straight on
    digits &= ~C.poly([(15.5, 3.30), (15.5, 3.75), (15.735, 3.75), (15.665, 3.42), (15.70, 3.30)])
    digits |= C.poly([(15.735, 3.76), (15.665, 3.44), (15.70, 3.375), (15.95, 3.375), (15.97, 3.76)])
    zero = C.poly([(16.933, 4.24), (17.393, 4.24), (17.446, 4.205), (17.457, 4.146), (17.351, 3.451), (17.31, 3.392), (17.24, 3.369), (16.933, 3.369)])
    digits = digits & (zero | (C.S < 16.933)) | zero & ~holes[2]
    text['years'] *= ~ndimage.binary_dilation(zero, iterations=4)
    text['60'] = text_layer(C, img, num | (C.S > 17) & (C.S < 17.6), digits)
    full, _ = flat(img, 30, smooth=1.1)
    cover = np.max([t for t in text.values()], 0) > .02
    under = inpaint(full, ndimage.binary_dilation(cover, iterations=5), 7)
    keep = white & (C.rect(17.24, 17.50, 3.90, 4.16) | C.rect(17.74, 18.02, 3.36, 3.60))      # glove and shoe of the Spook
    under = np.where(ndimage.gaussian_filter(ndimage.binary_dilation(keep, iterations=3).astype(np.float32), 1)[..., None] > .5, full, under)
    F = '/System/Library/Fonts/Supplemental/Arial Black.ttf'
    rows = [lettering(C, w, F, b, 12, '#c98a35') for w, b in (('YEARS', (17.20, 17.66, 3.435, 3.545)), ('of SERVICE', (17.24, 18.06, 3.275, 3.39)))]
    text['years'] = np.maximum(rows[0][1], rows[1][1])
    save('fin_60yil', stretch(full, C, te), C=C)
    save('fin_60yil_base', stretch(under, C, te), C=C)
    gilt = inpaint(full, ~ndimage.binary_erosion(gold & num, iterations=3))                  # gold alone, carried on into the gaps
    for k, t in text.items():
        save(f'fin_60yil_{k}', gilt if k == '60' else rows[0][0] if k == 'years' else full, t, C)


def fin_nato70():
    """77-0288, 2019: wallycacsabre, CC BY 2.0, commons File:2019_Royal_International_Air_Tattoo_1P4A7496-001_(48382661727).jpg"""
    C, te = Canvas(FIN_BOX, FIN_PPM), -.17
    P = 'nato70_L.jpg'
    f = snap(P, crop_pairs(P, (.52, .27, .71, .55), 1800, [((13.99, 3.50), (168, 610)), ((13.99, 3.30), (165, 680)), ((18.38, 4.975), (1528, 102)),
                                                          ((17.30, 3.17), (1160, 737)), ((18.04, 3.22), (1472, 740))]))
    img = rectify(P, f, C.box, C.ppm)
    save('_check', np.asarray(grid(img, C.box, C.ppm)))
    img = levels(img, (22, 22, 26), (236, 238, 242))
    bad = ~fin_mask(C, te) | C.line((14.98, 3.98), (15.42, 4.18), .075) | C.rect(16.78, 16.98, 4.50, 4.66) | C.rect(17.95, 18.7, 4.60, 4.72)
    img = inpaint(img, bad)
    q = lab(img)
    white = (q[..., 0] > 62) & (np.abs(q[..., 1]) < 16) & (q[..., 2] > -26) & (q[..., 2] < 16)
    gold = (q[..., 2] > 22) & (q[..., 0] > 42)
    A = {'70': C.rect(14.7, 15.60, 3.25, 3.785) | C.rect(15.60, 16.86, 3.25, 3.668)}
    text = {k: text_layer(C, img, m, white, 0) for k, m in A.items()}
    # the squadron's name at the tip is too small in the photograph: set in type over the red
    tip = C.poly([(16.95, 4.66), (16.95, 4.97), (17.98, 4.97), (17.98, 4.69), (17.30, 4.655)])
    img = inpaint(img, tip & ndimage.binary_dilation(gold, iterations=5), 5)
    full, _ = flat(img, 30, smooth=1.1)
    F = '/System/Library/Fonts/Supplemental/Arial Black.ttf'
    rows = [lettering(C, w, F, b, 10, '#d9b04a') for w, b in (('111. SQUADRON', (17.10, 17.86, 4.825, 4.905)), ('"PANTHERS"', (17.14, 17.84, 4.725, 4.805)))]
    text['squadron'] = np.maximum(rows[0][1], rows[1][1])
    lines = [lettering(C, w, F, b, 10, '#e4e4e2') for w, b in (('Celebrating', (14.96, 15.64, 3.80, 3.888)), ('TH Anniversary of', (15.60, 16.80, 3.678, 3.768)))]
    small = np.maximum(lines[0][1], lines[1][1])
    ray = white & (C.Z > 3.66) & (C.S > 14.9) & (C.S < 16.86) & (C.Z < 3.90)               # the two small lines, crossed by the star's ray
    under = inpaint(full, ndimage.binary_dilation((text['70'] > .02) | ray, iterations=5), 7)
    text['70'] = np.maximum(text['70'], small)
    k = text['squadron'][..., None]
    full = full * (1 - k) + rows[0][0] * k
    save('fin_nato70', stretch(full, C, te), C=C)
    save('fin_nato70_base', stretch(under, C, te), C=C)
    for k, t in text.items():
        save(f'fin_nato70_{k}', full if k != '70' else np.where((small > .02)[..., None], lines[0][0], full), t, C)


def fin_50yil():
    """77-0303, June 2026, right side: Gerard van der Schaaf, CC BY 4.0, commons File:F-4E_Terminator_77-0303.jpg"""
    C, te = Canvas(FIN_BOX, FIN_PPM), -.05
    P = 'yil50_R.jpg'
    f = snap(P, crop_pairs(P, (.07, .33, .32, .50), 1800, [((13.99, 3.50), (1423, 497)), ((13.99, 3.32), (1424, 560)), ((18.38, 4.975), (90, 72)),
                                                          ((17.35, 3.18), (408, 635)), ((18.16, 3.20), (137, 640))]))
    img = rectify(P, f, C.box, C.ppm)
    save('_check50', np.asarray(grid(img, C.box, C.ppm)))
    bad = ~fin_mask(C, te) | C.line((17.32, 3.15), (17.60, 3.86), .018) | C.rect(16.95, 17.13, 4.60, 4.74) | C.rect(17.70, 18.0, 4.36, 4.56)
    bad |= C.rect(17.95, 18.7, 4.60, 4.80) | (C.Z < 3.325) & (C.S > 15.0) & (C.S < 17.3)
    img = inpaint(img, bad)
    pal = [('#1c1b20', '#1b1b1f'), ('#6f757b', '#80868b'), ('#adaeb4', '#d3d4d8'), ('#25406b', '#24406e'), ('#3e87bd', '#3f8cc6'), ('#8f2a3a', '#a3242f')]
    img = np.clip(img * np.interp(C.S, [15.5, 17.6], [1, 1.22])[..., None], 0, 255)          # the rudder side lies in more shade
    _, idx = flat(img, palette=pal, smooth=1.5)
    noise = ndimage.binary_dilation(idx == 5, iterations=3)
    under, _ = flat(inpaint(img, noise), palette=pal[:5], smooth=2.0)
    save('fin_50yil_base', stretch(under, C, te), C=C)
    save('fin_50yil_motto', *lettering(C, 'İSTİKBAL GÖKLERDEDİR', '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', (15.42, 17.10, 3.42, 3.68), 9, '#a3242f'), C)


def fin_panterler():
    """77-0286, July 2024: Airwolfhound, CC BY-SA 2.0, commons File:Phantom_(54046936718).jpg - the panther only, one grey"""
    C, te = Canvas(FIN_BOX, FIN_PPM), -.17
    P = 'panterler_L.jpg'
    f = snap(P, crop_pairs(P, (.70, .38, .99, .66), 1800, [((13.99, 3.50), (335, 322)), ((13.99, 3.32), (333, 366)), ((18.38, 4.975), (1752, 137)),
                                                          ((17.31, 3.18), (1318, 622)), ((18.05, 3.22), (1625, 682))]))
    img = rectify(P, f, C.box, C.ppm)
    save('_checkP', np.asarray(grid(img, C.box, C.ppm)))
    bad = ~fin_mask(C, te, .02) | C.line((17.27, 3.17), (17.80, 4.30), .016) | C.line((17.86, 4.40), (18.02, 4.70), .014) | C.poly([(17.60, 4.27), (17.60, 4.50), (17.93, 4.50), (17.86, 4.25)])
    img = inpaint(img, bad)
    q = ndimage.gaussian_filter(lab(img), (1.2, 1.2, 0))
    m = (q[..., 0] < 63) & C.rect(17.35, 18.4, 3.30, 4.645) & ~C.rect(17.0, 17.41, 3.985, 4.4) & ~C.poly([(17.2, 3.2), (17.2, 3.665), (17.505, 3.70), (17.52, 3.2)])
    m &= ~C.poly([(17.5, 4.13), (17.72, 4.10), (17.90, 4.36), (17.76, 4.42), (17.5, 4.42)])
    m = ndimage.binary_closing(ndimage.binary_opening(m, iterations=1), iterations=2)
    lb, n = ndimage.label(m)
    size = ndimage.sum(m, lb, range(1, n + 1))
    m = np.isin(lb, 1 + np.flatnonzero(size > 160))
    a = ndimage.gaussian_filter(m.astype(np.float32), 1.6)
    a = np.clip((a - .5) * 2.2 + .5, 0, 1)
    save('fin_panterler', np.broadcast_to(np.array(hx('#737c83'), np.float32), img.shape), stretch(a[..., None], C, te)[..., 0], C)


def mask_art(m, sigma=1.4, gain=2.2):
    """Hard mask -> smooth antialiased alpha."""
    a = ndimage.gaussian_filter(m.astype(np.float32), sigma)
    return np.clip((a - .5) * gain + .5, 0, 1)


def drop_small(m, n):
    lb, k = ndimage.label(m)
    return np.isin(lb, 1 + np.flatnonzero(ndimage.sum(m, lb, range(1, k + 1)) >= n))


SHARK = 'yil60_L.jpg'                                        # 77-0296, 2019: wallycacsabre, CC BY 2.0 (see fin_60yil)
MOUTH_Y, SIGN_Y = -.48, -1.25                                # planes on which the photograph was laid out


def mouth():
    """Shark mouth of the squadron, left side: black and white on the plane y = MOUTH_Y."""
    C = Canvas((.80, 2.80, 1.02, 2.00), 620)
    q = lab(rectify(SHARK, solved('F2', 3.5, MOUTH_Y), C.box, C.ppm))
    L = ndimage.gaussian_filter(q[..., 0], .8)
    area = C.poly([(.86, 1.50), (1.30, 1.80), (1.62, 1.915), (1.95, 1.955), (2.22, 1.915), (2.45, 1.79), (2.60, 1.62), (2.73, 1.515), (2.50, 1.485), (2.28, 1.44), (2.02, 1.33),
                   (1.88, 1.25), (1.76, 1.10), (1.55, 1.085), (1.55, 1.20), (1.62, 1.33), (1.0, 1.345), (.86, 1.38)])
    white = drop_small(ndimage.binary_opening(area & (L > 66), iterations=1), 150)
    # the grey of the fuselage is as light as a tooth in shade: only what black surrounds counts as a tooth
    dark = drop_small(area & (L < np.where(C.Z > 1.40, 42, 21)), 400)
    lb, n = ndimage.label(area & (L > 40))
    ring = ndimage.binary_dilation(~area, iterations=2)
    out = np.unique(lb[ring & (lb > 0)])
    teeth = drop_small((lb > 0) & ~np.isin(lb, out[out > 0]), 150) | white & ~ndimage.binary_dilation(ring, iterations=3)
    body = ndimage.binary_opening(ndimage.binary_fill_holes(ndimage.binary_closing(dark | teeth, iterations=6)), iterations=5) | teeth
    rgb = np.array(hx('#141416'), np.float32) + (np.array(hx('#e9e8e4'), np.float32) - np.array(hx('#141416'), np.float32)) * mask_art(teeth)[..., None]
    save('mouth', rgb, mask_art(body), C)


def eye():
    C = Canvas((2.12, 2.90, 1.84, 2.26), 620)
    L = ndimage.gaussian_filter(lab(rectify(SHARK, solved('F2', 3.5, MOUTH_Y), C.box, C.ppm))[..., 0], 1.0)
    m = (L < 43) & C.poly([(2.15, 2.03), (2.40, 1.95), (2.42, 1.88), (2.62, 1.88), (2.70, 2.09), (2.89, 2.09), (2.89, 2.22), (2.45, 2.23), (2.15, 2.07)])
    save('eye', np.broadcast_to(np.array(hx('#45494e'), np.float32), m.shape + (3,)), mask_art(drop_small(m, 200)), C)


def signature():
    """K. Atatürk, the white signature on the left intake."""
    C = Canvas((6.96, 7.86, 2.38, 2.80), 620)
    L = ndimage.gaussian_filter(lab(rectify(SHARK, solved('F2', 3.5, SIGN_Y), C.box, C.ppm))[..., 0], .8)
    m = (L > 57) & C.poly([(7.0, 2.42), (7.25, 2.42), (7.60, 2.47), (7.845, 2.60), (7.84, 2.72), (7.68, 2.765), (7.30, 2.69), (7.14, 2.655), (7.0, 2.50)])
    save('signature', np.broadcast_to(np.array(hx('#e8e8e4'), np.float32), m.shape + (3,)), mask_art(drop_small(m, 60), 1.2), C)


def nose_panter():
    """73-1023, RIAT 2024, right side: U.S. Air Force photo by Tech. Sgt. Jessica Avallone, public domain,
    commons File:RAF_Fairford_hosts_Royal_International_Air_Tattoo_2024_(8543012).jpg. Black nose, panther, torn red edge."""
    C = Canvas((-.15, 3.75, .95, 2.65), 420)
    P, k = 'panter_nose_R.jpg', 7235 / 1920
    # picked on the photograph (crop at 1.5 x), placed on the same details of the solved photograph of 77-0296
    f = plane([(sz, ((100 + u / 1.5) * k, (300 + v / 1.5) * k)) for sz, (u, v) in
               (((-.04, 1.62), (1598, 583)), ((.90, 1.19), (1118, 868)), ((2.845, 2.23), (190, 392)), ((1.88, 2.345), (677, 214)), ((2.06, 1.07), (470, 1015)))])
    img = rectify(P, f, C.box, C.ppm)
    save('_checkN', np.asarray(grid(img, C.box, C.ppm)))
    q = lab(img)
    pal = [('#14171c', '#151618'), ('#0c1a2c', '#151618'), ('#2b2926', '#151618'), ('#4a4b4d', '#4b4d50'), ('#77787a', '#7c7e81'), ('#a4a4a4', '#a6a8aa'), ('#d6d6d8', '#dcdcda'),
           ('#d8323c', '#c8222e'), ('#7d1f2a', '#6e1722'), ('#e3c02c', '#e0bd22')]
    _, idx = flat(img, palette=pal, smooth=1.4)
    # the sky and the apron mirrored in the gloss: only the animal has greys
    beast = C.poly([(.66, 1.72), (.72, 1.86), (.90, 2.03), (1.08, 2.17), (1.45, 2.26), (2.02, 2.27), (2.16, 1.75), (2.12, 1.42), (1.9, 1.40), (1.2, 1.36), (.95, 1.42)]) | C.rect(1.05, 1.45, 1.10, 1.34)
    grey = np.isin(idx, (3, 4, 5, 6))
    dim = (idx == 3) & ~drop_small(idx == 3, 260) | (idx == 3) & (C.Z > 2.05) & (C.S < 2.0)
    shape = C.poly([(-.3, 1.3), (-.3, 2.0), (.9, 2.25), (1.45, 2.34), (1.50, 2.27), (1.95, 2.275), (2.10, 2.345), (2.30, 2.385), (2.42, 2.40), (2.55, 2.43), (3.02, 2.515), (2.99, 2.485),
                    (2.40, 2.235), (2.33, 2.13), (2.37, 2.03), (2.60, 1.80), (2.60, 1.72), (2.44, 1.66), (2.38, 1.54), (2.27, 1.53), (2.05, 1.40), (1.75, 1.345), (1.50, 1.33), (1.37, 1.20), (1.30, 1.05), (.5, 1.05)])
    edge = C.poly([(1.94, 2.22), (1.90, 2.30), (3.1, 2.60), (3.1, 2.45), (2.45, 2.2), (2.7, 1.8), (2.62, 1.62), (2.42, 1.62), (2.38, 1.90), (2.2, 2.1)])
    paint = np.array([hx(b) for _, b in pal], np.float32)
    idx = np.where(grey & ~beast & ~edge | dim | (C.S < .64), 0, idx)
    idx = np.where(np.isin(idx, (7, 8)) & (C.S < 1.9), 0, idx)
    rgb = ndimage.gaussian_filter(paint[idx], (.7, .7, 0))
    light = edge & np.isin(idx, (5, 6)) & (C.S > 1.9)                                       # the fuselage beyond the torn edge
    save('nose_panter', rgb, mask_art(shape & ~ndimage.binary_opening(light, iterations=2), 1.0), C)


def fin_panter():
    """73-1023, Konya 2022: Colin Cooke, CC BY-SA 2.0, commons File:77-0288_F-4E_Phantom_Turkish_Air_Force_Konya_AFB_30.6.22.jpg"""
    C, te = Canvas(FIN_BOX, FIN_PPM), -.17
    P = 'konya_215.jpg'
    f = snap(P, crop_pairs(P, (.78, .36, 1, .62), 1500, [((13.99, 3.50), (347, 577)), ((13.99, 3.32), (350, 614)), ((18.38, 4.975), (1246, 238)),
                                                        ((17.31, 3.18), (1012, 690)), ((18.04, 3.20), (1224, 697))]))
    img = rectify(P, f, C.box, C.ppm)
    save('_checkT', np.asarray(grid(img, C.box, C.ppm)))
    img = levels(img, (10, 14, 16), (236, 242, 244))
    bad = ~fin_mask(C, te) | C.line((14.80, 3.92), (15.20, 4.10), .06) | C.poly([(14.80, 4.0), (15.0, 4.05), (15.03, 3.66), (14.93, 3.62)])
    bad |= C.line((15.42, 3.54), (16.62, 4.32), .016)
    img = inpaint(img, bad)
    q = lab(img)
    yellow = (q[..., 2] > 34) & (q[..., 0] > 62) & (q[..., 1] < 6)
    area = C.poly([(16.78, 3.68), (16.78, 3.42), (18.3, 3.28), (18.3, 3.66), (17.30, 3.80)])
    img = inpaint(img, area & ndimage.binary_dilation(yellow, iterations=9), 9)
    full, _ = flat(img, 40, smooth=1.5)
    save('fin_panter_base', stretch(full, C, te), C=C)
    F = '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf'
    rows = [lettering(C, w, F, b, 0, '#e8dc3a') for w, b in (('TRIBUTE TO OLD', (17.28, 18.06, 3.56, 3.68)), ('PHANTOM PHIGHTERS', (17.02, 18.06, 3.42, 3.54)))]
    save('fin_panter_text', rows[0][0], np.maximum(rows[0][1], rows[1][1]), C)


def tank_nato():
    """Lettering of the wing tanks of 77-0288, left side (see fin_nato70); blue field and white line are drawn in the livery."""
    C = Canvas((6.8, 13.1, .60, 1.65), 330)
    P = 'nato70_L.jpg'
    f = plane(crop_pairs(P, (.22, .52, .60, .68), 1800, [((6.90, 1.115), (661, 245)), ((13.0, 1.115), (1651, 210)), ((10.0, 1.49), (1150, 168)), ((10.0, .735), (1150, 294)),
                                                        ((8.5, .75), (905, 281)), ((8.5, 1.475), (905, 179))]))
    img = rectify(P, f, C.box, C.ppm)
    save('_checkK', np.asarray(grid(img, C.box, C.ppm)))
    q = lab(img)
    L = ndimage.gaussian_filter(q[..., 0], .8)
    m = (L > 60) & (q[..., 2] > -30)
    save('tank_nato_text', np.broadcast_to(np.array(hx('#e9ebef'), np.float32), img.shape), mask_art(drop_small(m & C.poly([(7.77, .95), (7.77, 1.40), (9.62, 1.46), (9.62, 1.12), (8.4, .90)]), 30), 1.1), C)
    save('tank_nato_star', np.broadcast_to(np.array(hx('#e9ebef'), np.float32), img.shape), mask_art(drop_small(m & C.poly([(7.1, 1.0), (7.1, 1.30), (7.45, 1.40), (7.77, 1.38), (7.75, .93), (7.4, .90)]), 30), 1.1), C)


def tank_panter():
    """"75 YEARS OF NATO" on the wing tank of 73-1023, left side, July 2024."""
    C = Canvas((6.8, 13.1, .60, 1.65), 330)
    P = 'tank75_L.jpg'
    f = plane(crop_pairs(P, (.37, .53, .71, .65), 1800, [((6.90, 1.115), (75, 99)), ((13.0, 1.115), (1705, 281)), ((8.5, 1.475), (508, 54)), ((8.5, .75), (490, 236)),
                                                        ((10.0, 1.49), (915, 100)), ((10.0, .735), (893, 284))]))
    img = rectify(P, f, C.box, C.ppm)
    save('_checkM', np.asarray(grid(img, C.box, C.ppm)))
    q = lab(img)
    # white against a blue that is lighter towards the sun: the lightness is the sharp channel
    m = np.clip((q[..., 0] - np.interp(C.Z, [1.03, 1.12, 1.25, 1.36, 1.43], [48, 60, 76, 80, 82])) / 9 + .5, 0, 1) * np.clip((q[..., 2] + 31) / 8, 0, 1)
    m *= C.poly([(7.47, 1.2), (7.47, 1.3), (7.6, 1.385), (7.78, 1.40), (8.0, 1.405), (8.35, 1.43), (9.45, 1.435), (9.42, 1.2), (8.95, 1.1), (8.0, 1.07), (7.75, 1.03)])
    m *= 1 - C.poly([(7.96, 1.366), (8.44, 1.396), (8.46, 1.5), (7.96, 1.5)])            # a line of type too small to trace
    small = lettering(C, 'CELEBRATING', '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', (8.02, 8.45, 1.388, 1.418), 12)[1]
    save('tank_panter', np.broadcast_to(np.array(hx('#e9ebef'), np.float32), img.shape), np.maximum(m, small), C)


def tank_50yil():
    """"50.YIL" on the wing tank of 77-0303, right side (see fin_50yil)."""
    C = Canvas((6.8, 13.1, .60, 1.65), 330)
    P = 'yil50_R.jpg'
    f = plane(crop_pairs(P, (.05, .30, 1.0, .72), 1800, [((6.90, 1.115), (992, 402)), ((13.0, 1.115), (386, 384)), ((10.0, 1.49), (685, 359)), ((10.0, .735), (685, 428)),
                                                        ((8.5, 1.475), (838, 365)), ((8.5, .75), (838, 429))]))
    img = rectify(P, f, C.box, C.ppm)
    save('_checkL', np.asarray(grid(img, C.box, C.ppm)))
    q = lab(img)
    area = C.rect(9.2, 11.1, .80, 1.45)
    red, white = area & (q[..., 1] > 15) & (q[..., 0] > 7), area & (q[..., 0] > 48) & (np.abs(q[..., 1]) < 15)
    r, w = mask_art(drop_small(red, 60), 1.2), mask_art(drop_small(white, 60), 1.2)
    rgb = np.where((r > w)[..., None], np.array(hx('#c4202d'), np.float32), np.array(hx('#e6e6e4'), np.float32))
    save('tank_50yil', rgb, np.maximum(r, w), C)


SCHEMES = {f.__name__: f for f in (fin_60yil, fin_nato70, fin_50yil, fin_panterler, fin_panter, mouth, eye, signature, nose_panter, tank_nato, tank_50yil, tank_panter)}


def main():
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else list(SCHEMES)
    for n in only:
        SCHEMES[n]()


if __name__ == '__main__':
    main()
