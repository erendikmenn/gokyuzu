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
from PIL import Image, ImageChops, ImageDraw, ImageFilter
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


def camera(photo, pts, start, dist):
    """A photograph solved on its own from picks ((s, y, z), (u, v)) -> (s, z) on the plane y -> pixels. The picks come from the
    layouts of the fin (y = 0) and of the wing tank, so the fuselage between the two needs none of its own."""
    from scipy.optimize import least_squares
    W, H = Image.open(os.path.join(PHOTO, photo)).size
    X, U = np.array([[y, -s, z] for (s, y, z), _ in pts], float), np.array([p[1] for p in pts], float)

    def project(x, Q):
        c = Rotation.from_rotvec(x[3:6]).as_matrix() @ (Q - x[:3]).T
        return np.stack([W / 2 + np.exp(x[6]) * c[0] / c[2], H / 2 + np.exp(x[6]) * c[1] / c[2]], 1)
    (s, y, z), t = start, np.array([0, -start[0], 2.2])
    p = np.array([y, -s, z], float)
    d = (t - p) / np.linalg.norm(t - p)
    r = np.cross(d, [0, 0, 1])
    r /= np.linalg.norm(r)
    x0 = np.r_[p, Rotation.from_matrix(np.array([r, -np.cross(r, d), d])).as_rotvec(), np.log(dist)]
    x = least_squares(lambda x: ((project(x, X) - U) / 6).ravel(), x0, x_scale='jac', loss='soft_l1', max_nfev=800).x
    e = np.linalg.norm(project(x, X) - U, axis=1)
    print(f'[f4 trace] {photo}: camera at s {-x[1]:.1f}, y {x[0]:.1f}, z {x[2]:.1f} m, picks within {np.median(e):.0f} px (median)')

    def on(y):
        def f(s, z):
            q = project(x, np.stack([np.full(s.size, y), -s.ravel(), z.ravel()], 1))
            return q[:, 0].reshape(s.shape), q[:, 1].reshape(s.shape)
        return f
    return on


FIN_50 = [((13.99, 3.50), (1423, 497)), ((13.99, 3.32), (1424, 560)), ((18.38, 4.975), (90, 72)), ((17.35, 3.18), (408, 635)), ((18.16, 3.20), (137, 640))]
TANK_50 = [((6.90, 1.115), (992, 402)), ((13.0, 1.115), (386, 384)), ((10.0, 1.49), (685, 359)), ((10.0, .735), (685, 428)), ((8.5, 1.475), (838, 365)), ((8.5, .75), (838, 429))]


def flag_50yil():
    """The flag on the right flank of 77-0303 with its torn edges, and the signature in front of it (see fin_50yil)."""
    P = 'yil50_R.jpg'
    pts = [((s, 0, z), uv) for (s, z), uv in crop_pairs(P, (.07, .33, .32, .50), 1800, FIN_50)]
    pts += [((s, G.TANK_Y, z), uv) for (s, z), uv in crop_pairs(P, (.05, .30, 1.0, .72), 1800, TANK_50)]
    f = camera(P, pts, (9., 20., 1.8), 4600)(1.25)
    C = Canvas((5.0, 16.6, 1.5, 3.7), 220)
    img = rectify(P, f, C.box, C.ppm)
    save('_checkF', np.asarray(grid(img, C.box, C.ppm)))
    q = ndimage.gaussian_filter(lab(img), (1.5, 1.5, 0))
    red = (q[..., 1] > 17)
    white = (q[..., 0] > 52) & (np.abs(q[..., 1]) < 17) & (C.rect(7.25, 9.0, 1.9, 3.5) | C.rect(11.8, 13.3, 2.6, 3.4))
    hull = np.interp(C.S, [6.15, 6.9, 7.1, 9, 11, 12.5, 13.5, 15, 15.4, 16.6], [3.06, 3.40, 3.42, 3.36, 3.31, 3.26, 3.21, 3.19, 3.16, 3.0])       # below the sky,
    wing = np.interp(C.S, [6.9, 7.05, 7.7, 10.9, 12, 13, 13.9, 14.6], [1.86, 2.0, 2.02, 2.0, 1.99, 2.08, 2.12, 2.4])                              # above the wing
    burnt = C.rect(13.86, 16.6, 1.5, 2.46) | C.rect(14.35, 16.6, 1.5, 2.62)
    seen = (C.Z < hull) & (C.Z > wing)
    near = ndimage.distance_transform_edt(~seen, sampling=(1, 4), return_distances=False, return_indices=True)      # go on with what is next to it, up or down
    red, white = (m[tuple(near)] & ~burnt & (C.S > 6.1) & (C.S < 15.3) for m in (red, white))
    white = drop_small(ndimage.binary_closing(np.pad(white, 12, 'edge'), iterations=9)[12:-12, 12:-12], 400)
    both = red | white | C.rect(6.30, 7.30, 3.02, 3.7)                                                          # the open canopy stands before it there
    holes = ndimage.binary_fill_holes(both) & ~both
    both |= holes & ~drop_small(holes, 2500)                                                                     # drains, screws, the shadow of the spine
    both = drop_small(both, 1200)
    w = mask_art(white, 1.6)[..., None]
    save('flag_50yil', np.array(hx('#c01c29'), np.float32) * (1 - w) + np.array(hx('#e6e6e4'), np.float32) * w, mask_art(both, 1.5), C)
    S = Canvas((5.6, 6.8, 2.1, 2.85), 700)
    q = ndimage.gaussian_filter(lab(rectify(P, f, S.box, S.ppm)), (1.6, 1.6, 0))
    line = (q[..., 0] > 45) & (np.abs(q[..., 1]) < 14) & S.poly([(5.70, 2.42), (5.78, 2.74), (5.95, 2.76), (6.2, 2.66), (6.70, 2.46), (6.70, 2.16), (6.45, 2.18), (6.1, 2.36)])
    save('signature_50yil', np.broadcast_to(np.array(hx('#e8e8e4'), np.float32), line.shape + (3,)), mask_art(drop_small(line, 120), 1.6), S)


def fin_50yil():
    """77-0303, June 2026, right side: Gerard van der Schaaf, CC BY 4.0, commons File:F-4E_Terminator_77-0303.jpg"""
    C, te = Canvas(FIN_BOX, FIN_PPM), -.05
    P = 'yil50_R.jpg'
    f = snap(P, crop_pairs(P, (.07, .33, .32, .50), 1800, FIN_50))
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


# the edge of the mouth on 77-0296, picked on the rectified photograph (1/800 m from the upper left corner of the canvas)
MOUTH_TOP = [(50, 405), (160, 328), (300, 240), (440, 172), (570, 124), (700, 93), (850, 69), (990, 60), (1130, 80), (1240, 122), (1330, 183), (1400, 252), (1460, 316), (1533, 383)]
MOUTH_LOW = [(1533, 383), (1360, 411), (1187, 449), (1070, 495), (968, 545), (868, 602), (815, 662), (770, 722)]
# four teeth drawn, not traced: two cross the slit over the gun fairing, two lie under a mirrored ladder (their
# shape: DVIDS image 8166107, U.S. Air Force, public domain)
TEETH = [[(523, 356), (556, 388), (610, 409), (655, 419), (675, 439), (655, 465), (627, 487), (603, 493), (583, 471), (558, 438), (538, 408), (526, 384)],
         [(637, 340), (668, 362), (708, 380), (738, 392), (722, 409), (692, 420), (668, 411), (648, 391), (638, 366)],
         [(969, 142), (981, 137), (1002, 159), (989, 182), (973, 213), (968, 189), (966, 162)],
         [(1009, 176), (1022, 173), (1043, 191), (1021, 205), (1008, 227), (1005, 202)]]


def mouth():
    """Shark mouth of the squadron, left side: black and white on the plane y = MOUTH_Y. The edge is a smooth curve, the teeth
    are traced but for TEETH."""
    C = Canvas((.80, 2.80, 1.02, 2.00), 620)
    q = lab(rectify(SHARK, solved('F2', 3.5, MOUTH_Y), C.box, C.ppm))
    L = ndimage.gaussian_filter(q[..., 0], .8)
    at = lambda P: [(C.box[0] + x / 800, C.box[3] - y / 800) for x, y in P]
    edge = [*curve(MOUTH_TOP), *curve(MOUTH_LOW), (770, 735), (600, 735), (600, 640), (650, 537), (160, 524), (50, 497)]
    body = C.poly(at(edge))
    inside = ndimage.binary_erosion(body, iterations=9)
    lb, _ = ndimage.label((L > np.where(C.Z > 1.40, 42, 40)) & ndimage.binary_erosion(body, iterations=4))
    out = np.unique(lb[~ndimage.binary_erosion(body, iterations=6) & (lb > 0)])
    teeth = ((lb > 0) & ~np.isin(lb, out[out > 0]) | (L > 66)) & inside
    teeth &= ~ndimage.binary_dilation(C.line(*at([(1109, 60), (1113, 200)]), .004))                          # (two of them touch in the picture)
    lb, _ = ndimage.label(teeth)
    for P in TEETH:
        P = [(x / .775, y / .775) for x, y in P]
        new = C.poly(at(curve([*P[-1:], *P, *P[:2]])))
        gone = np.unique(lb[new & (lb > 0)])
        teeth = teeth & ~np.isin(lb, gone) | new
    teeth = drop_small(ndimage.gaussian_filter(ndimage.binary_fill_holes(teeth).astype(np.float32), 2) > .5, 150)
    rgb = np.array(hx('#141416'), np.float32) + (np.array(hx('#e9e8e4'), np.float32) - np.array(hx('#141416'), np.float32)) * mask_art(teeth)[..., None]
    save('mouth', rgb, mask_art(body), C)


def curve(P, n=24):
    """Smooth curve through the points P (Catmull-Rom)."""
    P = np.array([P[0], *P, P[-1]], float)
    u = np.linspace(0, 1, n, endpoint=False)[:, None]
    out = [.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3) for a, b, c, d in zip(P, P[1:], P[2:], P[3:])]
    return [tuple(p) for p in np.vstack([*out, P[-1:]])]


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


# Outlines of the tanks' lettering, read off the photographs laid out on the side plane (nato70_L.jpg, tank75_L.jpg); too coarse there
# to be traced by their brightness. Pixels of those layouts; (s, z) = (s0 + x / k, z0 - y / k). A list of two: outline and hole.
TANK_70 = dict(at=(7.75, 1.45, 800), big=[
    [[(34, 112), (44, 104), (300, 97), (303, 137), (240, 202), (205, 285), (165, 374), (158, 378), (38, 382), (118, 235), (195, 143), (34, 165)]],
    [[(312, 95), (492, 86), (514, 96), (524, 120), (522, 290), (508, 330), (470, 354), (425, 361), (275, 368), (250, 362), (236, 345), (230, 270), (232, 238), (306, 142)],
     [(352, 134), (402, 127), (416, 138), (422, 305), (412, 313), (348, 308), (338, 298), (346, 180)]],
    [[(526, 40), (660, 27), (755, 175), (730, 29), (772, 24), (795, 238), (672, 243), (585, 85), (598, 250), (548, 256)]],
    [[(878, 28), (972, 24), (985, 32), (1072, 236), (977, 242), (964, 180), (872, 181), (852, 238), (805, 240)], [(918, 72), (946, 132), (888, 136)]],
    [[(1015, 26), (1226, 20), (1232, 58), (1180, 61), (1188, 239), (1092, 242), (1088, 64), (1018, 66)]],
    [[(1246, 28), (1465, 22), (1486, 34), (1490, 62), (1482, 205), (1466, 228), (1440, 236), (1288, 238), (1270, 228), (1259, 205), (1244, 50)],
     [(1328, 68), (1385, 65), (1392, 72), (1400, 188), (1392, 195), (1345, 196), (1337, 188)]]],
    type=[('Celebrating', (34, 74), (500, 38), (34, 101)), ('YEARS OF', (474, 284), (968, 262), (474, 356))],
    cut=[(462, 274), (1000, 250), (1000, 420), (500, 420), (489, 356), (479, 320)],
    star=[(-303, 103), (-235, 171), (6, 145), (-193, 213), (-241, 410), (-270, 265), (-511, 278), (-285, 200)], ring=(-243, 231, 204, 144))
TANK_75 = dict(at=(7.45, 1.45, 760), big=[
    [[(402, 80), (590, 68), (560, 115), (525, 165), (478, 248), (468, 256), (400, 264), (396, 250), (450, 168), (494, 104), (402, 116)]],
    [[(606, 66), (768, 55), (750, 91), (652, 97), (644, 110), (705, 107), (718, 118), (716, 150), (688, 225), (668, 241), (528, 250), (515, 243), (518, 206), (622, 196), (636, 166), (548, 166)]],
    [[(774, 38), (862, 31), (900, 112), (914, 28), (958, 26), (912, 166), (868, 167), (812, 82), (782, 164), (742, 167)]],
    [[(1012, 27), (1088, 24), (1100, 34), (1138, 164), (1062, 167), (1054, 131), (988, 133), (966, 165), (922, 167)], [(1032, 62), (1046, 98), (1006, 102)]],
    [[(1130, 30), (1278, 23), (1264, 58), (1244, 60), (1208, 163), (1146, 166), (1172, 64), (1134, 66)]],
    [[(1306, 27), (1465, 23), (1480, 34), (1478, 60), (1448, 150), (1430, 163), (1290, 167), (1272, 155), (1272, 130), (1294, 38)], [(1345, 62), (1400, 58), (1404, 68), (1382, 128), (1330, 132), (1326, 124)]]],
    type=[('Celebrating', (424, 46), (768, 26), (424, 71)), ('YEARS OF', (642, 174), (1100, 166), (642, 240))],
    star=[(205, 40), (232, 98), (378, 104), (240, 150), (228, 300), (190, 172), (35, 150), (178, 122)], ring=(210, 150, 124, 101))


def tank_type(C, d, over=4):
    """The outlines of d on canvas C -> alpha of the lettering, alpha of the star."""
    s0, z0, k = d['at']
    q = C.ppm * over
    px = lambda p: ((s0 + p[0] / k - C.box[0]) * q, (C.box[3] - z0 + p[1] / k) * q)
    new = lambda: Image.new('L', (C.w * over, C.h * over))
    text, star, small = new(), new(), new()
    for shape in d['big']:
        for fill, pts in zip((255, 0), shape):
            ImageDraw.Draw(text).polygon([px(p) for p in pts], fill=fill)
    from PIL import ImageFont
    f = ImageFont.truetype('/System/Library/Fonts/Supplemental/Verdana Bold Italic.ttf', 200)
    for word, tl, tr, bl in d['type']:
        x0, y0, x1, y1 = f.getbbox(word)
        im = Image.new('L', (x1 - x0, y1 - y0))
        ImageDraw.Draw(im).text((-x0, -y0), word, font=f, fill=255)
        a, b, c = (np.array(px(p)) for p in (tl, tr, bl))
        m = np.linalg.inv(np.column_stack([(b - a) / im.width, (c - a) / im.height]))
        o = -m @ a
        small = ImageChops.lighter(small, im.transform(small.size, Image.AFFINE, (*m[0], o[0], *m[1], o[1]), Image.BICUBIC))
    if 'cut' in d:                                                                                                              # (the 0 ends in a slant before the Y)
        ImageDraw.Draw(text).polygon([px(p) for p in d['cut']], fill=0)
    text = ImageChops.lighter(ImageChops.subtract(text, small.filter(ImageFilter.MaxFilter(2 * round(.006 * q) + 1))), small)      # a gap round the small type
    x, y, rx, ry = d['ring']
    D = ImageDraw.Draw(star)
    for g, fill in ((7, 255), (-7, 0)):
        D.ellipse([*px((x - rx - g, y - ry - g)), *px((x + rx + g, y + ry + g))], fill=fill)
    pts = [px(p) for p in d['star']]
    mid = tuple(np.mean(pts[1::2], 0))
    D.line([*pts, *pts[:2]], fill=0, width=round(.030 * q), joint='curve')                                                      # the star stands free of the ring
    D.polygon(pts, fill=255)
    for p in pts[::2]:
        D.line([p, mid], fill=0, width=round(.007 * q))
    small = lambda im: np.asarray(im.resize((C.w, C.h), Image.BOX), np.float32) / 255
    return small(text), small(star)


# The Spook that leans on the O of NATO: colour, outline in 1/10 px of the crop (2432, 1504) of nato_227.jpg = commons
# File:McDonnell_Douglas_F-4_Phantom_II_-_Turkish_Air_Force_-_77-0288_(48362650077).jpg, Steve Lynes, CC BY 2.0
SPOOK = [('#a8232f', [(305, 505), (335, 520), (385, 700), (410, 830), (370, 855), (345, 800), (320, 640)]), ('#a8232f', [(650, 590), (690, 680), (700, 810), (665, 855), (640, 850), (628, 700)]),
         ('#101014', [(300, 500), (420, 480), (420, 822), (398, 806), (350, 640)]), ('#101014', [(550, 500), (640, 540), (642, 800), (618, 812), (600, 700)]),
         ('#6f7c8b', [(300, 430), (400, 420), (430, 445), (470, 425), (530, 440), (580, 520), (600, 640), (625, 700), (630, 805), (590, 815), (540, 830), (480, 820), (430, 820), (405, 805),
                      (395, 720), (370, 600), (345, 520), (290, 490), (215, 440), (138, 390), (148, 362), (230, 410)]),
         ('#6f7c8b', [(530, 440), (610, 475), (675, 515), (680, 540), (655, 640), (610, 580), (625, 560), (560, 510)]), ('#101014', [(562, 520), (628, 545), (596, 588)]),
         ('#eeeef2', [(580, 630), (610, 575), (655, 600), (645, 680), (615, 688)]),
         ('#101014', [(12, 268), (62, 262), (120, 296), (162, 366), (152, 384), (118, 382), (70, 334), (14, 288)]), ('#eeeef2', [(20, 276), (60, 274), (110, 304), (150, 365), (126, 373), (80, 328)]),
         ('#a8232f', [(285, 348), (515, 352), (527, 400), (480, 420), (440, 440), (400, 422), (278, 410)]), ('#101014', (395, 374, 76, 42)),
         ('#6f7c8b', [(210, 345), (290, 300), (375, 290), (500, 335), (430, 345), (320, 340)]), ('#a8232f', [(275, 265), (345, 250), (377, 288), (290, 298)]),
         ('#6f7c8b', [(160, 148), (200, 165), (225, 150), (255, 190), (335, 250), (280, 264), (235, 200), (195, 174), (165, 166)]),
         ('#eeeef2', [(326, 352), (345, 352), (367, 370), (385, 348), (398, 350), (412, 368), (430, 344), (444, 350), (416, 392), (404, 388), (387, 370), (370, 390), (356, 386)]),
         ('#101014', (470, 570, 74, 88)), ('#eeeef2', [(388, 497), (505, 505), (513, 534), (402, 526)]), ('#eeeef2', [(425, 602), (535, 612), (540, 641), (431, 631)]),
         ('#eeeef2', [(430, 520), (460, 523), (478, 612), (450, 610)]), ('#eeeef2', [(480, 527), (507, 530), (521, 614), (493, 612)])]


def tank_nato():
    """"Celebrating 70 YEARS OF NATO" on the wing tanks of 77-0288; blue field and white line are drawn in the livery."""
    C = Canvas((6.8, 13.1, .60, 1.65), 330)
    white = np.broadcast_to(np.array(hx('#e9ebef'), np.float32), (C.h, C.w, 3))
    for name, a in zip(('tank_nato_text', 'tank_nato_star'), tank_type(C, TANK_70)):
        save(name, white, a, C)
    C = Canvas((9.45, 9.98, 1.10, 1.55), 1000)
    (s0, z0, k), over = TANK_70['at'], 4
    px = lambda x, y: tuple(over * C.ppm * v for v in (s0 + (1401.2 + .4742 * x) / k - C.box[0], C.box[3] - z0 + (-92.9 + .4219 * y + .0111 * x) / k))
    im = Image.new('RGBA', (C.w * over, C.h * over), (111, 124, 139, 0))
    for c, q in SPOOK:
        if isinstance(q, tuple):
            x, y, rx, ry = q
            q = [(x + rx * np.cos(a), y + ry * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 48)]
        ImageDraw.Draw(im).polygon([px(*p) for p in q], fill=c)
    im = np.asarray(im.convert('RGBa').resize((C.w, C.h), Image.BOX).convert('RGBA'), np.float32)
    save('tank_nato_spook', im[..., :3], im[..., 3] / 255, C)


def tank_panter():
    """"Celebrating 75 YEARS OF NATO" on the wing tanks of 73-1023, July 2024."""
    C = Canvas((6.8, 13.1, .60, 1.65), 330)
    save('tank_panter', np.broadcast_to(np.array(hx('#e9ebef'), np.float32), (C.h, C.w, 3)), np.maximum(*tank_type(C, TANK_75)), C)


def tank_50yil():
    """"50.YIL" on the wing tank of 77-0303, right side (see fin_50yil)."""
    C = Canvas((6.8, 13.1, .60, 1.65), 330)
    P = 'yil50_R.jpg'
    f = plane(crop_pairs(P, (.05, .30, 1.0, .72), 1800, TANK_50))
    img = rectify(P, f, C.box, C.ppm)
    save('_checkL', np.asarray(grid(img, C.box, C.ppm)))
    q = lab(img)
    area = C.rect(9.2, 11.1, .80, 1.45)
    red, white = area & (q[..., 1] > 15) & (q[..., 0] > 7), area & (q[..., 0] > 48) & (np.abs(q[..., 1]) < 15)
    r, w = mask_art(drop_small(red, 60), 1.2), mask_art(drop_small(white, 60), 1.2)
    rgb = np.where((r > w)[..., None], np.array(hx('#c4202d'), np.float32), np.array(hx('#e6e6e4'), np.float32))
    save('tank_50yil', rgb, np.maximum(r, w), C)


SCHEMES = {f.__name__: f for f in (fin_60yil, fin_nato70, fin_50yil, flag_50yil, fin_panterler, fin_panter, mouth, eye, signature, nose_panter, tank_nato, tank_50yil, tank_panter)}


def main():
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else list(SCHEMES)
    for n in only:
        SCHEMES[n]()


if __name__ == '__main__':
    main()
