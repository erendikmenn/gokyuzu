"""Night light on the KC-135R's own skin, baked as an emissive sheet: under-body and nacelle illumination lights, the wing
lights in the fuselage sides, the refuelling flood light in the fin tip, the nozzle light, lamps and lit windows."""
import math
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import shape as K
import atlas as T
from brush import F

PI = math.pi
Q = 4                                                                        # full sheet texels per light texel
GAIN = 4.5
WARM, COOL = np.array([1.0, .86, .66], F), np.array([.86, .93, 1.0], F)


def z(S):
    return S - K.HALF


# position, aim point, half cone (deg), strength, colour
LIGHTS = []
for sx in (1, -1):
    LIGHTS += [((sx * 6.95, -2.35, z(14.2)), (sx * .4, -2.0, z(11.6)), 40, 9.0, WARM),          # inboard nacelle -> director lights, belly
               ((sx * 6.95, -2.35, z(15.0)), (sx * .9, -1.7, z(18.5)), 38, 6.5, WARM),          # -> wing root and wheel doors
               ((sx * 2.02, .15, z(12.3)), (sx * 9.0, -1.0, z(14.6)), 24, 14.0, COOL),          # wing light -> nacelle and leading edge
               ((sx * 1.98, -.6, z(23.6)), (sx * 9.5, -1.0, z(18.6)), 26, 9.0, COOL)]           # -> flaps and nozzles
LIGHTS += [((0, 8.7, z(39.9)), (0, -5.5, z(44)), 34, 120.0, COOL),                              # fin tip refuelling flood
           ((0, -1.55, z(29.7)), (0, -4.2, z(40)), 30, 13.0, WARM)]                             # pod's own flood on boom and belly


def light(P, N, ao=1.0):
    out = np.zeros(P.shape, F)
    for p, aim, cone, k, c in LIGHTS:
        p, aim = np.array(p, F), np.array(aim, F)
        d = (aim - p) / np.linalg.norm(aim - p)
        v = p - P
        r2 = (v * v).sum(-1)
        r = np.sqrt(r2) + 1e-6
        lam = np.clip((v * N).sum(-1) / r, 0, 1)
        ca = -(v @ d) / r
        co = math.cos(math.radians(cone))
        spot = np.clip((ca - co) / (1 - co), 0, 1) ** .8
        # the fuselage keeps its own shadow: lights on the other side do not reach across
        out += (k * lam * spot / (r2 + .4))[..., None] * c
    return out * np.asarray(ao)[..., None]


def normals(P, ref):
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    n = np.cross(du, dv)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
    return n * np.sign((n * ref).sum(-1, keepdims=True) + 1e-9)


def grid(r):
    u, v = r.texels()
    return u[Q // 2::Q, Q // 2::Q], v[Q // 2::Q, Q // 2::Q]


def body(side, half):
    u, v = grid(T.BODY[(side, half)])
    S1 = np.clip(K.body_len_inv(np.clip(u[0] + half * T.L_SPLIT, 0, K.BODY_LEN)), .01, K.BODY_END - .01)
    th = K.body_arc_inv(S1, v[:, 0])
    P = K.body(np.broadcast_to(S1[None], th.shape), th if side > 0 else 2 * PI - th)
    c = np.stack([0 * th, np.clip(P[..., 1], -.4, 0), P[..., 2]], -1)
    return P, normals(P, P - c)


def lifting(kind, key):
    if kind == 'fin':
        r = T.FIN[key]; u, v = grid(r)
        y = np.clip(u + K.FIN_ROOT, K.FIN_ROOT, K.FIN_TIP)
        t = np.clip(v / (K.fin_te(y) - K.FIN_LE(y)), 0, 1)
        P = K.fin(y, t, key == 'r')
        return P, normals(P, np.array([1.0 if key == 'r' else -1.0, 0, 0])), v / (K.fin_te(y) - K.FIN_LE(y))
    reg, root, tip, le, te, fn = ((T.WING, K.W_ROOT, K.W_TIP, K.wing_le, K.wing_te, K.wing) if kind == 'wing' else
                                  (T.STAB, K.STAB_ROOT, K.STAB_TIP, K.stab_le, K.stab_te, K.stab))
    u, v = grid(reg[key])
    s = np.clip(u + root, root, tip)
    c = te(s) - le(s)
    P = fn(s, np.clip(v / c, 0, 1), key == 'up')
    return P, normals(P, np.array([0, 1.0 if key == 'up' else -1.0, 0])), v / c


def nac(e):
    u, v = grid(T.NAC)
    a, d = u / 1.15, v - 1.60
    r = np.where(d < 0, K.NAC_IN(-d), K.NAC_OUT(d))
    P = np.stack([e['x'] + r * np.sin(a), e['y'] + r * np.cos(a), z(e['S']) + np.abs(d)], -1)
    o = np.stack([np.sin(a), np.cos(a), 0 * a], -1)
    return P, normals(P, np.where((d < 0)[..., None], -o, o))


def pyl(k):
    e = K.ENGINES[k]
    u, v = grid(T.PYLON[k])
    P = np.stack([0 * u + e['x'] - .27, e['y'] + 1.75 - v, z(e['S']) + 1.3 + u], -1)
    N = np.zeros(P.shape); N[..., 0] = -1
    return P, N


def boom():
    u, v = grid(T.BOOM)
    zc = v - .2
    pts = np.array(K.BOOM_TUBE)
    w, h, y = (K.Pchip(pts[:, [0, k]])(zc) for k in (1, 2, 3))
    a = u / T.BOOM_CIRC * 2 * PI
    p = np.stack([w * np.sin(a), y + h * np.cos(a), zc], -1)
    n = np.stack([np.sin(a), np.cos(a), 0 * a], -1)
    c, s = math.cos(.52), math.sin(.52)                                      # as it hangs in contact
    R = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    return p @ R.T + np.array(K.BOOM_PIVOT), n @ R.T


def main(out):
    base = {k: np.asarray(Image.open(f'{out}/{k}_base.png').resize((T.N // Q, T.N // Q), Image.BOX), F) / 255 for k in 'ab'}
    ao = {k: np.asarray(Image.open(f'{out}/ao_{k}.png').convert('L').resize((T.N // Q, T.N // Q), Image.BOX), F) / 255 for k in 'ab'}
    L = {k: np.zeros((T.N // Q, T.N // Q, 3), F) for k in 'ab'}

    def put(r, val):
        y, x = r.y // Q, r.x // Q
        h, w = min(val.shape[0], T.N // Q - y), min(val.shape[1], T.N // Q - x)
        L[r.sheet][y:y + h, x:x + w] = val[:h, :w]
    for (side, half), r in T.BODY.items():
        put(r, light(*body(side, half)))
    for kind, reg, keys in (('wing', T.WING, ('up', 'low')), ('stab', T.STAB, ('up', 'low')), ('fin', T.FIN, ('l', 'r'))):
        (P0, N0, t0), (P1, N1, t1) = lifting(kind, keys[0]), lifting(kind, keys[1])
        put(reg[keys[0]], np.where((t0 - 1 <= t1 - 1)[..., None], light(P0, N0), light(P1, N1)))
    put(T.NAC, light(*nac(K.ENGINES[0])))
    for k in (0, 1):
        put(T.PYLON[k], light(*pyl(k)))
    put(T.BOOM, light(*boom()))
    for r in (*T.RUDD.values(),):
        put(r, np.full((r.h // Q, r.w // Q, 3), .10, F) * COOL)
    put(T.INNER, np.full((T.INNER.h // Q, T.INNER.w // Q, 3), .30, F) * WARM)  # boom marker lights
    for k in 'ab':
        lin = base[k] ** 2.2
        e = L[k] * lin * (.35 + .65 * ao[k])[..., None]
        for name, c in (('lens_red', (1, .05, .03)), ('lens_green', (.04, 1, .42)), ('lens_clear', (1, .93, .8)), ('white', (.02, .02, .02))):
            x, y, w = T.swatch_px(k, name)
            e[y // Q:(y + w) // Q, x // Q:(x + w) // Q] = np.array(c, F)
        if k == 'a':                                                          # dim flight deck and pod behind their windows
            orm = np.asarray(Image.open(f'{out}/a_orm.png').resize((T.N // Q, T.N // Q), Image.BOX), F)[..., 1] / 255
            for (side, half), r in T.BODY.items():
                s = (slice(r.y // Q, (r.y + r.h) // Q), slice(r.x // Q, (r.x + r.w) // Q))
                glass = (orm[s] < .10)[..., None]
                e[s] = np.where(glass, np.array([.018, .014, .009] if half == 0 else [.006, .012, .008], F), e[s])
        srgb = (1 - np.exp(-np.clip(e, 0, None) * GAIN)) ** (1 / 2.2)
        Image.fromarray((srgb * 255 + .5).astype('u1')).save(f'{out}/{k}_emi.png')


if __name__ == '__main__':
    main(sys.argv[1])
