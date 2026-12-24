"""Three light aircraft made here from their published outer sizes, for missions: a twin turboprop of the ten-seat class (13.3 m,
span 16.6 m, T-tail; its look is nobody's), an unmanned aircraft of the 12 m class (V-tail, pusher) and a jet target
aircraft of the 6 m class. No maker's or owner's mark; the turboprop's registration has a letter no real one can have (Ö).

  python3 tools/assets/air/small.py <work dir>
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, str(Path(__file__).parent))
import mesh as M
import atlas as A

W = Path(sys.argv[1])
HEX = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.
LIN = lambda h: np.where(HEX(h) <= .04045, HEX(h) / 12.92, ((HEX(h) + .055) / 1.055) ** 2.4)
sm = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def normals(pos, idx, weld=True):
    """Area-weighted, shared by points in the same place whose faces lie within ~50°."""
    fn = np.cross(pos[idx[:, 1]] - pos[idx[:, 0]], pos[idx[:, 2]] - pos[idx[:, 0]])
    n = np.zeros_like(pos)
    for k in range(3): np.add.at(n, idx[:, k], fn)
    if weld:
        _, inv = np.unique(np.round(pos / 1e-4).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel()
        u = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12); s = np.zeros((inv.max() + 1, 3)); np.add.at(s, inv, n)
        s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-12)
        n = np.where(((u * s[inv]).sum(1) > .8)[:, None], s[inv], n)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def grid(P):
    """(a, b, 3) points → (pos, idx, uv in 0..1)."""
    a, b = P.shape[:2]; i = np.arange(a * b).reshape(a, b)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    u, v = np.meshgrid(np.linspace(0, 1, a), np.linspace(0, 1, b), indexing='ij')
    pos = P.reshape(-1, 3); area = np.linalg.norm(np.cross(pos[t[:, 1]] - pos[t[:, 0]], pos[t[:, 2]] - pos[t[:, 0]]), axis=1)
    t = t[area > 1e-10]; c = pos - pos.mean(0)
    if (np.cross(c[t[:, 0]], c[t[:, 1]]) * c[t[:, 2]]).sum() < 0: t = t[:, ::-1]      # (outside is outside)
    return pos, t, np.stack([u, v], -1).reshape(-1, 2)


def body(sections, around=36, along=8, e=2.2):
    """A fuselage: sections (z, half width, half height, centre y[, exponent]), smoothed along z; closed at both ends."""
    s = np.array([(*q, e)[:5] for q in sections], float)
    from scipy.interpolate import PchipInterpolator
    z = np.unique(np.concatenate([np.linspace(s[i, 0], s[i + 1, 0], along if abs(s[i + 1, 0] - s[i, 0]) > .25 else 4) for i in range(len(s) - 1)]))
    f = PchipInterpolator(s[:, 0], s[:, 1:])(z)
    a = np.linspace(0, 2 * np.pi, around + 1)
    c, n = np.cos(a), np.sin(a)
    P = np.zeros((len(z), around + 1, 3))
    for i, (hw, hh, cy, ex) in enumerate(f):
        P[i, :, 0] = hw * np.sign(n) * np.abs(n) ** (2 / ex); P[i, :, 1] = cy - hh * np.sign(c) * np.abs(c) ** (2 / ex); P[i, :, 2] = z[i]
    return grid(P)


def naca(t, n=11, camber=.015):
    x = (1 - np.cos(np.linspace(0, np.pi, n))) / 2
    y = 5 * t * (.2969 * np.sqrt(x) - .126 * x - .3516 * x ** 2 + .2843 * x ** 3 - .1036 * x ** 4); m = camber * 4 * x * (1 - x)
    return np.concatenate([np.stack([x[::-1], (m + y)[::-1]], 1), np.stack([x[1:], (m - y)[1:]], 1)])     # upper edge from the tail, then below back to it


def wing(stations, camber=.015, n=11):
    """stations: (leading edge point, chord, thickness, up vector). The tip is closed."""
    rows = []
    for (le, chord, t, up) in stations:
        q = naca(t, n, camber); rows.append(np.asarray(le, float) + np.outer(q[:, 0] * chord, [0, 0, 1]) + np.outer(q[:, 1] * chord, up))
    m = rows[-1]; rows.append((m + m[::-1]) / 2)     # (pinched shut)
    P = np.stack(rows)
    return grid(P)


def mirrored(part):
    pos, idx, uv = part
    return pos * [-1, 1, 1], idx[:, ::-1], uv


class Build:
    """Parts on one sheet: skin(part, x, y, w, h) gets that rectangle of it, plain(part, colour) a swatch."""
    def __init__(self, size, free): self.at = A.Atlas(size, free, orm=128); self.parts = []; self.skins = []; self.size = size
    def skin(self, part, x, y, w, h):
        pos, idx, uv = part; t = (np.array([x, y]) + .5 + uv * (np.array([w, h]) - 1)) / self.size
        p = (pos, normals(pos, idx), t, idx); self.parts.append(p); self.skins.append(p)
    def plain(self, part, colour, rough=.5, metal=0., gear=False):
        pos, idx, uv = part; self.parts.append((pos, normals(pos, idx), np.tile(self.at.swatch(LIN(colour), rough, metal), (len(pos), 1)), idx) + ((True,) if gear else ()))
    def paint(self, art, rough=.36):
        P, N, C = M.uv_map(self.skins, self.size); c = art(P, N); self.at.rgb = np.where(C[..., None], c, self.at.rgb)
        k = self.size // 128; self.at.orm[C[::k, ::k]] = (1, rough, 0)
    def merged(self, gear):
        q = [p for p in self.parts if (len(p) > 4) == gear]
        if not q: return None
        n = np.cumsum([0] + [len(p[0]) for p in q])
        return tuple(np.concatenate([p[k] for p in q]).astype(np.float32) for k in range(3)) + (np.concatenate([p[3] + n[i] for i, p in enumerate(q)]),)
    def save(self, name, paint, pics):
        b, g = self.merged(False), self.merged(True); print(name, len(b[3]), 'tris', 0 if g is None else len(g[3]))
        A.save(str(W / f'out_{name}'), b, g, None, self.at.orm)
        Image.fromarray((np.clip(self.at.rgb, 0, 1) * 255 + .5).astype(np.uint8)).save(W / f'out_{name}-{paint}_rgb.png')
        pics.append(([b], self.at.rgb, str(W / f'six_{name}-{paint}.png')))


def lettering(rgb, where, u, v, text, height, colour):
    """Text on the texels `where`, u to the reader's right and v up, both in metres from its middle."""
    f = ImageFont.truetype(FONT, 96); w = int(f.getlength(text)) + 12; im = Image.new('L', (w, 112)); ImageDraw.Draw(im).text((w / 2, 56), text, 255, font=f, anchor='mm')
    a = np.asarray(im) / 255.; k = height / 70.
    x, y = (u[where] / k + w / 2).astype(int), (56 - v[where] / k).astype(int); ok = (x >= 0) & (x < w) & (y >= 0) & (y < 112)
    c = np.zeros(len(x)); c[ok] = a[y[ok], x[ok]]; rgb[where] = rgb[where] * (1 - c[:, None]) + HEX(colour) * c[:, None]


def tube(a, b, r0, r1, n=12):
    a, b = np.asarray(a, float), np.asarray(b, float); d = (b - a) / np.linalg.norm(b - a); p = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); p /= np.linalg.norm(p); q = np.cross(d, p)
    t = np.linspace(0, 2 * np.pi, n + 1); ring = np.outer(np.cos(t), p) + np.outer(np.sin(t), q)
    return grid(np.stack([np.tile(a, (n + 1, 1)), a + ring * r0, b + ring * r1, np.tile(b, (n + 1, 1))]))


def turboprop(pics):
    B = Build(1024, (640, 864)); up = (0, 1, 0)
    fus = [(-5.55, .03, .03, -.12, 2), (-5.42, .17, .15, -.12, 2), (-5.0, .33, .30, -.10), (-4.3, .50, .44, -.08), (-3.62, .62, .55, -.05, 2.3), (-3.2, .67, .66, .02, 2.4), (-2.72, .72, .80, .09, 2.4), (-2.1, .74, .86, .11, 2.5), (1.6, .74, .86, .11, 2.5),
           (2.9, .66, .75, .18, 2.4), (4.3, .46, .54, .31), (5.7, .27, .35, .44), (6.8, .14, .22, .53), (7.35, .05, .09, .58)]
    B.skin(body(fus, 40), 0, 0, 1024, 400)
    # low wing: a straight middle to the nacelles, then 6° of dihedral to the tip
    st = [((.3, -.60, -.95), 2.45, .18, up), ((2.62, -.50, -.95), 2.30, .17, up), ((5.6, -.19, -.52), 1.58, .15, up), ((8.05, .07, -.17), 1.0, .13, up), ((8.3, .11, .02), .72, .10, up)]
    w = wing(st); B.skin(w, 0, 400, 640, 224); B.skin(mirrored(w), 0, 624, 640, 224)
    # fin with its fillet, tailplane on top of it with a bullet at the joint
    side = (1, 0, 0)
    fin = wing([((0, .55, 2.7), 4.1, .035, side), ((0, .95, 4.35), 2.65, .08, side), ((0, 1.4, 4.75), 2.30, .10, side), ((0, 3.0, 5.98), 1.52, .10, side), ((0, 3.12, 6.1), 1.35, .06, side)], camber=0)
    B.skin(fin, 640, 400, 384, 224)
    tp = wing([((0, 3.06, 5.95), 1.42, .10, up), ((2.6, 3.06, 6.42), .82, .09, up), ((2.8, 3.06, 6.62), .55, .07, up)], camber=0); B.skin(tp, 640, 624, 384, 112); B.skin(mirrored(tp), 640, 736, 384, 112)
    B.plain(body([(5.75, .02, .02, 3.05), (6.0, .13, .13, 3.05), (6.8, .13, .13, 3.05), (7.75, .01, .01, 3.05)], 12, 3), '#f1f3f4')
    B.plain(wing([((0, .15, 4.5), 2.2, .03, side), ((0, -.40, 5.5), .85, .03, side)], camber=0, n=7), '#1d3557')
    for s in (1, -1):
        m = (lambda p: p) if s > 0 else mirrored
        n = body([(-3.32, .20, .20, -.30), (-3.15, .30, .34, -.34), (-2.6, .37, .44, -.36), (-1.2, .40, .46, -.35), (.4, .36, .38, -.36), (1.3, .22, .24, -.34), (1.95, .03, .05, -.30)], 24, 5)
        B.skin(m((n[0] + [2.62, 0, 0], n[1], n[2])), 0, 848 if s > 0 else 936, 640, 88)
        c = body([(-3.86, .015, .015, -.30), (-3.7, .10, .10, -.30), (-3.45, .17, .17, -.30), (-3.3, .19, .19, -.30)], 16, 3); B.plain(m((c[0] + [2.62, 0, 0], c[1], c[2])), '#d5d9dc', .3, .3)
        inlet = body([(-3.24, .20, .075, -.60), (-3.1, .22, .09, -.60)], 12, 2); B.plain(m((inlet[0] + [2.62, 0, 0], inlet[1], inlet[2])), '#101214', .8)
        for q in (-.38, .38): B.plain(m(tube((2.62 + q, -.30, -2.55), (2.62 + q * 1.32, -.30, -2.12), .085, .075)), '#5b5149', .5, .5)
        # the wheels, down only for landing
        for q in (-.12, .12): B.plain(m(tube((2.62 + q - .09, -1.72, .25), (2.62 + q + .09, -1.72, .25), .28, .28, 16)), '#141414', .85, gear=True)
        B.plain(m(tube((2.62, -.5, .15), (2.62, -1.72, .25), .06, .045)), '#c9cdd0', .4, .2, gear=True)
    B.plain(tube((-.07, -1.75, -4.1), (.07, -1.75, -4.1), .23, .23, 16), '#141414', .85, gear=True); B.plain(tube((0, -.3, -4.0), (0, -1.75, -4.1), .05, .04), '#c9cdd0', .4, .2, gear=True)

    def art(P, N):
        X, Y, Z = P[..., 0], P[..., 1], P[..., 2]; white, navy, gold, glass = HEX('#f1f3f4'), HEX('#1d3557'), HEX('#c79a3b'), HEX('#0d1116')
        c = np.tile(white, X.shape + (1,)); lay = lambda k, col: c.__setitem__(Ellipsis, c * (1 - k[..., None]) + col * k[..., None])
        fus_ = np.arange(X.shape[0])[:, None] < 400; fus_ = fus_ & np.ones_like(X, bool); e = .012      # (the fuselage's rows of the sheet)
        # the belly blue rises towards the tail, with a gold line on its edge
        edge = -.42 + .34 * sm(-1, 4.5, Z) + .85 * sm(3.2, 7.0, Z) - .12 * sm(-3, -5.5, Z)
        lay(fus_ * (1 - sm(edge + .055, edge + .055 + e, Y)), gold); lay(fus_ * (1 - sm(edge, edge + e, Y)), navy)
        tail = ~fus_ & (np.abs(X) < .3) & (Y > .5) & (Z > 2.6)
        s = Z - 1.0 * (Y - .6); lay(tail * sm(5.0, 5.02, s), gold); lay(tail * sm(5.10, 5.12, s), navy)
        # cabin windows, door, cockpit glass
        for z in np.arange(-1.55, 2.0, .62):
            d = np.hypot((Z - z) / .155, (Y - .36) / .185) if z < 1.9 else 9; k = fus_ * (np.abs(N[..., 0]) > .5)
            lay(k * (1 - sm(1.14, 1.22, d)), HEX('#aab1b6')); lay(k * (1 - sm(.96, 1.04, d)), glass)
        door = np.maximum(np.abs(Z - 2.45) / .34, np.abs(Y - .12) / .62); lay(fus_ * (X < 0) * (np.abs(door - 1) < .035), HEX('#8b949b'))
        # windscreen: between its sill, its top edge and the posts
        ax = np.abs(X); zt = -3.30 + 1.0 * (Y - .36)
        front = (ax < .50) * sm(.505, .515, Y) * (1 - sm(.835, .845, Y)) * (Z < -2.2) * sm(.02, .032, ax) * (1 - sm(.455, .467, ax))
        flank = (ax >= .50) * sm(.36, .37, Y) * (1 - sm(.77, .78, Y)) * sm(zt - .01, zt, Z) * (1 - sm(-2.32, -2.30, Z)) * sm(.02, .032, np.abs(Z + 2.80))
        lay(fus_ * np.maximum(front, flank), glass)
        wingy = ~fus_ & (np.abs(X) > .5)
        lay(wingy * (Y < 1.5) * (np.abs(X) < 8.4) * (N[..., 2] < -.72), HEX('#1a1b1d'))           # rubber boots on the leading edges
        lay((np.abs(X) > .15) * (Y > 2.9) * (N[..., 2] < -.72), HEX('#1a1b1d'))
        lay((np.abs(np.abs(X) - 2.62) < .5) * (Z < 2) * (Z > -2.5) * (Y < -.2) * (N[..., 1] < .2) * (np.abs(X) > 2.0) * (Z > -2.2) * (1 - sm(-1.9, 1.2, Z)) * .35, HEX('#4a4540'))   # soot behind the stacks
        lettering(c, fus_ & (X < 0), Z - 4.05, Y - .62 * 1.0 + .02, 'TC-GÖK', .34, '#16243a'); lettering(c, fus_ & (X > 0), 4.05 - Z, Y - .60, 'TC-GÖK', .34, '#16243a')
        under = wingy & (N[..., 1] < -.4) & (X < 0) & (Y < 1.5); lettering(c, under, -(X + 5.0), -(Z - .15), 'TC-GÖK', .55, '#16243a')
        # panel lines of ailerons, flaps, rudder, elevator
        hinge = lambda k, zf, a, b, q: lay(k * (np.abs(Z - zf) < .012) * (q > a) * (q < b), HEX('#9aa2a8'))
        hinge(wingy & (Y < 1.5), .62 + .06 * (ax - 2.6) - .02, 3.1, 7.9, ax); lay((wingy & (Y < 1.5)) * (np.abs(ax - 5.5) < .012) * (Z > .7), HEX('#9aa2a8'))
        hinge(tail, 6.65 + .27 * (Y - 1.4), 1.3, 2.95, Y); hinge((ax > .2) & (Y > 2.9), 6.98 + .02 * ax, .2, 2.6, ax)
        return c
    B.paint(art); B.save('prop', 'plain', pics)


def drone(pics):
    B = Build(512, (0, 440)); up = (0, 1, 0)
    B.skin(body([(-2.9, .02, .02, -.05), (-2.75, .17, .17, -.02), (-2.3, .30, .33, .04), (-1.4, .34, .40, .07), (-.2, .33, .36, .02), (1.2, .30, .32, .0), (2.6, .24, .26, .03), (3.1, .16, .18, .05), (3.2, .05, .06, .05)], 24, 6), 0, 0, 512, 150)
    w = wing([((.25, .12, -.42), .98, .16, up), ((3.0, .20, -.36), .84, .15, up), ((5.9, .29, -.22), .52, .13, up), ((6.0, .30, -.12), .36, .09, up)]); B.skin(w, 0, 150, 512, 80); B.skin(mirrored(w), 0, 230, 512, 80)
    n = np.array([-np.sin(np.radians(38)), np.cos(np.radians(38)), 0]); d = np.array([np.cos(np.radians(38)), np.sin(np.radians(38)), 0])
    t = wing([((.12, .12, 2.15), .78, .11, n), (tuple(np.array([.12, .12, 2.5]) + d * 1.75), .46, .10, n)], camber=0); B.skin(t, 0, 310, 512, 60); B.skin(mirrored(t), 0, 370, 512, 60)
    ball = body([(-.19, .01, .01, 0), (-.12, .13, .13, 0), (0, .17, .17, 0), (.12, .13, .13, 0), (.19, .01, .01, 0)], 14, 3); B.plain((ball[0] + [0, -.42, -1.75], ball[1], ball[2]), '#17191b', .2)
    c = body([(3.12, .09, .09, .05), (3.35, .08, .08, .05), (3.55, .01, .01, .05)], 12, 3); B.plain(c, '#3b4044')
    for s in (1, -1): B.plain(tube((s * .5, -.92, .55), (s * .62, -.92, .55), .16, .16), '#141414', .85, gear=True); B.plain(tube((s * .2, -.2, .5), (s * .56, -.92, .55), .03, .025), '#b9bec2', gear=True)
    B.plain(tube((-.04, -.95, -1.9), (.04, -.95, -1.9), .14, .14), '#141414', .85, gear=True); B.plain(tube((0, -.2, -1.8), (0, -.95, -1.9), .03, .02), '#b9bec2', gear=True)

    def art(P, N):
        c = np.tile(HEX('#a9b0b5'), P.shape[:2] + (1,)); X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
        low = sm(.1, -.3, N[..., 1])[..., None]; c = c * (1 - low) + HEX('#c3c8cb') * low
        for z in (-1.9, -.9, .4, 1.6): c = np.where(((np.abs(Z - z) < .008) & (np.abs(X) < .4))[..., None], HEX('#7f878c'), c)
        return np.where(((np.abs(Z - .28 - .02 * np.abs(X)) < .008) & (np.abs(X) > .5) & (Y < .5))[..., None], HEX('#7f878c'), c)
    B.paint(art, .5); B.save('uav', 'plain', pics)


def lathe(profile, x, y, n=20):
    """A turned part about the axis (x, y): profile (radius, z), which may turn back into itself (an intake, a nozzle)."""
    a = np.linspace(0, 2 * np.pi, n + 1); r, z = np.array(profile, float).T
    return grid(np.stack([x + np.outer(r, np.sin(a)), y - np.outer(r, np.cos(a)), np.tile(z[:, None], (1, n + 1))], -1))


def even(part):
    """The same part with its place on the sheet by length, not by row: thin lines stay equally thin all over."""
    pos, idx, uv = part; P = pos.reshape(len(np.unique(uv[:, 0])), -1, 3)
    run = lambda Q: np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=2).mean(1))])
    u, v = run(P), run(P.transpose(1, 0, 2)); return pos, idx, np.stack(np.meshgrid(u / u[-1], v / v[-1], indexing='ij'), -1).reshape(-1, 2)


def target(pics):
    """A target aircraft of the 6 m class: long straight wings low on a round body, a plain tail, a small jet in a pod below."""
    B = Build(512, (0, 440)); up, side = (0, 1, 0), (1, 0, 0); PY = -.55      # (the pod's axis)
    B.skin(even(body([(-3.0, .02, .02, -.02), (-2.97, .075, .075, -.02), (-2.8, .14, .145, -.015), (-2.45, .19, .20, 0), (-1.9, .215, .23, 0), (1.5, .215, .23, 0), (2.2, .18, .19, .02), (2.65, .11, .115, .05), (2.8, .02, .02, .06)], 24, 5, 2.1)), 0, 0, 512, 128)
    w = even(wing([((.05, -.13, -.62), 1.16, .12, up), ((.3, -.125, -.56), 1.06, .12, up), ((1.55, -.08, -.30), .70, .11, up), ((1.65, -.075, -.20), .50, .08, up)], camber=.01, n=9)); B.skin(w, 0, 128, 256, 160); B.skin(mirrored(w), 256, 128, 256, 160)
    t = even(wing([((.03, .09, 1.92), .80, .09, up), ((.82, .11, 2.30), .56, .09, up), ((.88, .11, 2.38), .42, .06, up)], camber=0, n=7)); B.skin(t, 0, 288, 128, 84); B.skin(mirrored(t), 128, 288, 128, 84)
    B.skin(even(wing([((0, .10, 1.62), .98, .08, side), ((0, .92, 2.20), .46, .09, side), ((0, .97, 2.27), .34, .06, side)], camber=0, n=7)), 256, 288, 144, 84)
    # the pod: intake with its fan face and spinner, cowl, bare metal shroud, nozzle; a pylon carries it
    B.skin(even(lathe([(0, -1.02), (.045, -.94), (.05, -.90), (.128, -.90), (.134, -1.04), (.146, -1.10), (.163, -1.12), (.178, -1.09), (.194, -.95), (.203, -.62), (.203, -.20), (.192, .12), (.150, .52), (.134, .52), (.126, .36), (.05, .36), (0, .49)], 0, PY)), 0, 372, 512, 68)
    B.skin(wing([((0, -.14, -.66), 1.10, .10, side), ((0, -.42, -.74), 1.00, .11, side)], camber=0, n=7), 400, 288, 112, 84)
    B.plain(tube((0, .95, 2.52), (0, 1.14, 2.56), .012, .006, 6), '#e9ebea'); B.plain(wing([((0, -.20, -2.02), .16, .10, side), ((0, -.36, -1.95), .09, .10, side)], camber=0, n=5), '#e9ebea')

    def art(P, N):   # high-visibility orange all over, so that everybody sees what it is; no owner's mark
        X, Y, Z = P[..., 0], P[..., 1], P[..., 2]; c = np.tile(HEX('#ff8427'), X.shape + (1,)); ax = np.abs(X)
        lay = lambda k, col: c.__setitem__(Ellipsis, np.where(k[..., None], HEX(col), c))
        line = '#7d4a22'; body_ = (ax < .235) & (np.abs(Y) < .25); r = np.hypot(X, Y - PY); pod = (r < .21) & (Y < -.33)
        for z in (-2.45, -1.55, -.75, .95, 1.55): lay(body_ & (np.abs(Z - z) < .010), line)
        for z0, z1 in ((-2.25, -1.8), (-1.35, -.95)): lay(body_ & (np.abs(np.maximum(np.abs(Z - (z0 + z1) / 2) - (z1 - z0) / 2, np.abs(Y - .03) - .07)) < .010) & (ax > .1), line)
        lay((ax > .24) & (Y < 0) & (np.abs(Z - (.32 - .06 * ax)) < .011) & (ax > .75) & (ax < 1.5), line); lay((ax > .24) & (Y < 0) & (np.abs(ax - .75) < .011) & (Z > .27), line)
        lay((ax > .24) & (Y > .05) & (np.abs(Z - (2.50 + .24 * ax)) < .011), line); lay((ax < .1) & (Y > .3) & (np.abs(Z - (2.40 + .13 * (Y - .3))) < .011), line)
        lay(pod & (Z > -.20), '#6d6a66'); lay(pod & (np.abs(Z + .20) < .012), '#3a3836')
        inner = pod & (N[..., 0] * X + N[..., 1] * (Y - PY) < 0); lay(pod & (Z < -.86) & (inner | (r < .132)), '#1a1b1d'); lay(pod & (r < .05) & (Z < -.8), '#8d9296')
        lay(pod & (Z > .3) & (inner | (r < .14)), '#151311')
        return c
    B.paint(art, .42); B.save('cruise', 'target', pics)


if __name__ == '__main__':
    pics = []; turboprop(pics); drone(pics); target(pics); M.sheets(pics)
