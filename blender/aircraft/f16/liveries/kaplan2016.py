"""Tiger livery "Kaplan 2016" for the F-16C skin atlas: 92-0014 of 192 Filo as shown at the NATO Tiger Meet 2016.

The names, the scheme and the insignia belong to the Turkish Air Force; this is an unofficial fan depiction
(ASSETS-LICENSE.md, "Display-team liveries"). Not part of the public asset pack.

Stripes and the tiger on the fin are outlines (kaplan2016.json) measured on photographs of both sides that were fitted to
the aircraft's side plane; no photograph's pixels are in the atlas. The stripes of the fuselage and the words (KAPLANLAR /
TIGERS, TÜRKİYE / TURKEY) are each side's own; one drawing of the tiger serves both sides of the fin. Lettering is drawn
stroke by stroke in a similar block type.
Not from a photograph: the wings' upper and lower surfaces beyond the root, the belly and the tailplane's inner stripes (no
picture from above or below was found), and the words on the right wing, which no picture shows readably (English there,
like the rest of the right side); the grey flames of the lower sides are drawn by eye after the take-off picture and carried
on amidships, where the tanks hide them. The squadron name on the fin sits 0.2 m higher than in reality, because the fin
root's atlas island serves both sides. The signature on the fin cap is left out. The two striped tanks are not carried by
the model.
Wikimedia Commons / Flickr references, all Alan Wilson (HawkeyeUK), CC BY-SA 2.0:
  General Dynamics F-16C '92-0014' (31324853336).jpg  https://commons.wikimedia.org/wiki/File:General_Dynamics_F-16C_%E2%80%9892-0014%E2%80%99_(31324853336).jpg
  https://www.flickr.com/photos/ajw1970/31099690980/   left side
  https://www.flickr.com/photos/ajw1970/31028862243/   right side
  https://www.flickr.com/photos/ajw1970/31324791702/   front quarter
"""
import numpy as np
import livery_shapes as LS

BLACK = '#17181d'
AMBER = '#ef9f1f'
RED = '#e0502a'
LIGHT = '#d9812a'
CREAM = '#dccda4'
WHITE = '#e6e6ec'
BLOOD = '#b01c28'
CAP = '#c01a2c'
GREY = '#8f8b84'
DARK = '#33343a'
RADOME = '#8f9499'

DATA_STENCIL = 'F-16C  92-0014'
STRIP_LIGHTS = False          # none on the photographs

META = {
    'name': 'Kaplan 2016',
    'swatch': ['#ef9f1f', '#17181d'],
    # satin, as in the photographs: the figure multiplies the shared roughness map (about 0.6)
    'materials': {'skin': {'roughness': 0.75}, 'skin_lod': {'roughness': 0.75},
                  'skin_plain': {'color': 0x2b2d32, 'roughness': 0.5}},
}

D = LS.load('kaplan2016')
ROUNDEL = {'L': (8.10, 2.22), 'R': (7.98, 2.235)}


def _tiger(s):
    """Amber at the nose turns to red-orange over the aft fuselage."""
    k = LS.smooth(7.6, 12.2, s)[..., None]
    return LS.srgb(AMBER) * (1 - k) + LS.srgb(RED) * k


def _fin(col, s, z):
    F = D['fin']
    for key, tone in (('dark', '#d2552b'), ('light', LIGHT), ('cream', CREAM), ('white', WHITE), ('red', BLOOD)):
        col = LS.ink(col, FIN[key].cover(s, z), tone)
    # behind the lettering: red-orange with a few slashes, in the photographs mostly covered by it
    zone = LS.Field([[(11.40, 2.88), (13.02, 2.88), (12.80, 3.06), (12.94, 3.24), (12.62, 3.50), (11.95, 3.50)]], LS.SIDE_BOX)
    slash = LS.stripes(s + .55 * (z - 3.1), z, .33, .34, seed=5, wobble=.25, fork=.2)
    col = LS.ink(col, zone.cover(s, z) * LS.smooth(-.003, .003, slash), BLACK)
    return LS.ink(col, LS.smooth(4.795, 4.80, z), CAP)


FIN = {k: LS.side_field(v) for k, v in D['fin'].items()}
SIDE = {k: LS.side_field(D[k]) for k in ('L', 'R')}
# grey flames of the lower sides, tip (s, z), length, height, weight, fork: read off the left take-off picture
GREY_FLAMES = [
    (2.28, 1.90, .62, .30, .8, 0), (2.62, 1.86, .62, .26, 1.0, 0), (2.98, 1.90, .80, .34, 1.1, 1), (3.42, 1.86, .72, .27, 1.0, 0), (3.80, 1.88, .80, .27, .9, 1), (4.24, 1.86, .70, .22, .8, 0),
    (4.66, 1.62, .62, .50, 1.3, 1), (4.98, 1.74, .74, .60, 1.4, 1), (5.42, 1.80, .62, .46, 1.0, 0), (5.66, 1.60, .70, .52, 1.2, 1), (6.05, 1.84, .60, .34, .9, 0), (6.22, 1.52, .74, .46, 1.1, 1),
    (6.70, 1.84, .74, .44, 1.0, 1), (7.06, 1.48, .74, .40, 1.1, 0), (7.40, 1.80, .80, .46, 1.1, 1), (7.92, 1.52, .72, .40, 1.0, 0), (8.20, 1.84, .82, .48, 1.0, 1), (8.80, 1.56, .76, .38, 1.1, 1),
    (9.10, 1.86, .76, .44, .9, 0), (9.62, 1.62, .78, .40, 1.1, 1), (10.06, 1.90, .96, .56, 1.2, 1), (10.62, 1.86, .92, .54, 1.3, 0), (11.05, 1.84, 1.05, .46, 1.4, 1), (11.66, 1.80, 1.00, .42, 1.2, 1),
    (12.14, 1.82, .92, .36, 1.1, 0), (12.58, 1.76, .74, .30, 1.0, 1), (12.98, 1.74, .42, .20, .8, 0)]
FLAMES = LS.Field([LS.flame(*f) for f in GREY_FLAMES[::2]], LS.SIDE_BOX), LS.Field([LS.flame(*f) for f in GREY_FLAMES[1::2]], LS.SIDE_BOX)


def paint(sf, S, Y, Z, NY, NZ, PT, regs):
    fus, wu, wl, su, sl, fin, misc = regs
    reg, LY = sf.REG, PT.LY
    col = np.broadcast_to(LS.srgb(BLACK), (*S.shape, 3)).copy()
    left = sf.SIDE < 0 if hasattr(sf, 'SIDE') else Y < 0

    # ---- fuselage: the measured side stripes; over strakes and roots they run on outboard and aft
    body = reg == fus
    s, y, z, nz, lt = S[body], np.abs(Y[body]), Z[body], NZ[body], left[body]
    low = np.where(lt, np.interp(s, [6.9, 7.1, 11.3, 11.9], [1.93, 2.10, 2.12, 2.10]), np.interp(s, [6.5, 6.8, 9.6, 10.7, 11.9, 12.1], [1.93, 2.03, 2.05, 1.93, 1.93, 2.09]))
    zz = np.maximum(z, low)
    ss = s - .9 * (zz - z) - .55 * np.clip(y - .55, 0, 1) * LS.smooth(.35, .75, nz)
    d = np.where(lt, SIDE['L'].at(ss, zz), SIDE['R'].at(ss, zz))
    upper = LS.smooth(1.905, 1.935, z) * LS.smooth(-.30, -.12, nz)
    c = LS.ink(np.broadcast_to(LS.srgb(BLACK), (*s.shape, 3)), LS.smooth(-.0028, .0028, d) * upper, _tiger(ss))
    # lower half: warm grey flames on near black; the flat belly, in no photograph, stays plain
    c = LS.ink(c, (1 - upper) * .55, DARK)
    g = np.maximum(FLAMES[0].at(s, z), FLAMES[1].at(s, z))
    col[body] = LS.ink(c, (1 - upper) * LS.smooth(-.0028, .0028, g) * LS.smooth(-.93, -.80, nz), GREY)

    # ---- wings: the root's stripes run on outboard, thinning into black towards the tips
    for upper_side, r in ((True, wu), (False, wl)):
        w = reg == r
        s, y, lt = S[w], np.abs(Y[w]), Y[w] < 0
        ss = s - .55 * (y - .55)
        if upper_side:
            root = np.where(lt, SIDE['L'].at(ss, np.full_like(s, 2.13)), SIDE['R'].at(ss, np.full_like(s, 2.10)))
            own = LS.stripes(ss + .10 * np.sin(y * 3), y + 9 * lt, .34, .46 - .05 * y, seed=21)
            k = LS.smooth(1.0, 1.7, y)
            d = root * (1 - k) + own * k
            c = LS.ink(np.broadcast_to(LS.srgb(BLACK), (*s.shape, 3)), LS.smooth(-.003, .003, d), _tiger(s + 1.0))
            edge = s - PT.wing_le(np.clip(y, .8, 4.61))
            c = LS.ink(c, LS.smooth(.36, .35, edge) * LS.smooth(1.25, 1.27, y), BLACK)       # the band the title stands on
            col[w] = LS.ink(c, LS.smooth(.055, .05, edge) * LS.smooth(.95, 1.0, y), AMBER)
        else:
            c = np.broadcast_to(LS.srgb(DARK), (*s.shape, 3))
            col[w] = LS.ink(c, LS.smooth(-.003, .003, LS.stripes(ss, y + 9 * lt, .42, .40, seed=31)), GREY)

    # ---- tailplanes: flames along the span above, the grey stripes below
    for r, tone, base in ((su, None, BLACK), (sl, GREY, DARK)):
        w = reg == r
        s, y, lt = S[w], np.abs(Y[w]), Y[w] < 0
        t = y - PT.STAB_Y0 if np.max(y) > 2.0 else y
        d = LS.stripes(s - .50 * t, .30 * t + 5 * lt, .165, .66, seed=41, wobble=.5, fork=.9)      # flames from root to tip
        c = np.broadcast_to(LS.srgb(base), (*s.shape, 3))
        col[w] = LS.ink(c, LS.smooth(-.003, .003, d), tone or RED)

    # ---- fin, its root box (one island for both sides) and the ventral fins
    tail = reg == fin
    s, z = S[tail], Z[tail]
    col[tail] = _fin(np.broadcast_to(LS.srgb(BLACK), (*s.shape, 3)).copy(), s, z)
    r = LS.region(LY, 'DORSAL')
    z = LS.dorsal_z(PT, LY, S[r])
    col[r] = np.broadcast_to(LS.srgb(BLACK), (*z.shape, 3))
    col[r] = LS.ink(col[r], FIN['dark'].cover(S[r], z), _tiger(S[r] + 1.2))
    slash = LS.stripes(S[r] + .55 * (z - 2.8), z, .36, .52, seed=6, wobble=.3, fork=.3)      # under the lettering in the photographs
    col[r] = LS.ink(col[r], LS.smooth(11.25, 11.35, S[r]) * LS.smooth(-.003, .003, slash), BLACK)
    for key, tone in (('cream', CREAM), ('white', WHITE)):
        col[r] = LS.ink(col[r], FIN[key].cover(S[r], z) * (S[r] > 12.9), tone)
    for name in ('VF_RO', 'VF_LO'):
        r = LS.region(LY, name)
        v = LS.stripes(S[r] + .55 * Z[r], Z[r] * 1.4, .27, .66, seed=51)
        col[r] = LS.ink(np.broadcast_to(LS.srgb(BLACK), (*v.shape, 3)), LS.smooth(-.003, .003, v), '#dd5429')
    for name in ('VF_RI', 'VF_LI'):
        col[LS.region(LY, name)] = LS.srgb(DARK)
    col[LS.region(LY, 'FCAP')] = LS.srgb(CAP)
    r = LS.region(LY, 'CANF')
    col[r] = LS.srgb(BLACK)
    for i in range(8):                                           # speedbrakes: outside like the shelf, inside primer white
        x, y = LY.sb_cell(i)
        cell = np.s_[y:y + LY.REGIONS['SB']['h'], x:x + LY.REGIONS['SB']['w']]
        col[cell] = LS.srgb(BLACK)

    radome = body & (S < 2.205)
    col[radome] = LS.srgb(RADOME)
    return col, radome


def roundel_tr(size):
    return LS.roundel(size)


def markings(ov, LY, PT, fus_px_at, text_stamp, paste, FONT_BOLD, insignia_tr):
    k, kt, kw = LY.K_FUS, LY.K_TAIL, LY.K_WING
    ink, rim = (20, 21, 27, 255), (232, 232, 238, 255)
    for side, sg in (('L', -1), ('R', 1)):
        s, z = ROUNDEL[side]
        paste(ov, LS.roundel(round(.355 * k)), *fus_px_at(side, s, sg * .6, z))
        fin = f'FIN_{side}'
        flip = LY.PLANAR_FLIPS[fin]
        paste(ov, LS.letters('192', .33 * kt, ink, rim, weight=1.5, rim=.26, gap=2.2, stretch=1.2), *LY.planar_px(fin, 12.40, 3.375, *flip))
        paste(ov, LS.letters('KAPLANLAR' if side == 'L' else 'TIGERS', .105 * kt, ink, rim, weight=1.4, rim=.42, gap=2.2, stretch=1.35 if side == 'L' else 1.6),
              *LY.planar_px(fin, 12.26, 3.125, *flip))
        paste(ov, LS.crescent_star(.115 * kt, mirror=side == 'R'), *LY.planar_px(fin, 14.18, 4.895, *flip))
        vf = f'VF_{side}O'
        flip = LY.PLANAR_FLIPS[vf]
        paste(ov, LS.letters('NTM 16', .165 * kt, ink, rim, weight=1.5, rim=.36, gap=2.1), *LY.planar_px(vf, 11.24, 1.02, *flip))
        paste(ov, LS.letters('TÜRKİYE' if side == 'L' else 'TURKEY', .10 * kt, ink, rim, weight=1.5, rim=.44, gap=2.1), *LY.planar_px(vf, 11.27, .81, *flip))
    # title along the leading-edge flaps from root to tip, read from the front
    for name, title, wide in (('WU_L', 'ANADOLU KAPLANLARI', 1.52), ('WU_R', 'ANATOLIAN TIGERS', 1.78)):
        t = 2.85
        a, b = (LY.planar_px(name, PT.wing_le(q) + .20, q, *LY.PLANAR_FLIPS[name]) for q in (t - .5, t + .5))
        ang = np.degrees(np.arctan2(-(b[1] - a[1]), b[0] - a[0]))
        if name == 'WU_R':
            ang += 180
        st = LS.letters(title, .135 * kw, rim, None, weight=1.5, gap=2.4, stretch=wide)
        paste(ov, st, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, angle=ang)
