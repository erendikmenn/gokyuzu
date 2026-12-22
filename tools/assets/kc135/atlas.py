"""Where every surface lives in the two texture sheets. Positions are pixels of the full 4096 sheet, y down.

Sheet a: fuselage (left and right, front and aft halves), boom and small parts of the fuselage.
Sheet b: wing, tail, nacelles, pylons, wheels and gear. Left and right share the wing, tail plane and engine texels.
"""
import math
import numpy as np
import shape as K

N = 4096
DA, DB, DBOOM = 150.0, 155.0, 235.0      # texels per metre
PAD = 8


class Region:
    """px across = u metres, px down = v metres; rot turns the panel by half a turn in place."""

    def __init__(self, sheet, x, y, w, h, d, rot=False):
        self.sheet, self.x, self.y, self.w, self.h, self.d, self.rot = sheet, x, y, w, h, d, rot

    def px(self, u, v):
        a, b = PAD + np.asarray(u, float) * self.d, PAD + np.asarray(v, float) * self.d
        if self.rot:
            a, b = self.w - a, self.h - b
        return self.x + a, self.y + b

    def uv(self, u, v):
        """Blender convention (v up)."""
        a, b = self.px(u, v)
        return np.stack(np.broadcast_arrays(a / N, 1 - b / N), -1)

    def texels(self):
        """Metres (u, v) of every texel centre, shaped (h, w)."""
        a, b = np.meshgrid(np.arange(self.w) + .5, np.arange(self.h) + .5)
        if self.rot:
            a, b = self.w - a, self.h - b
        return (a - PAD) / self.d, (b - PAD) / self.d


def _m(metres, d):
    return int(math.ceil(metres * d)) + 2 * PAD


L_SPLIT = K.BODY_LEN / 2
_bw, _bh = _m(L_SPLIT, DA), _m(K.ARC_MAX, DA)
BODY = {(side, half): Region('a', 0, i * _bh, _bw, _bh, DA)
        for i, (side, half) in enumerate([(-1, 0), (-1, 1), (1, 0), (1, 1)])}
_x = _bw + 8
BOOM_CIRC = 2.02
BOOM = Region('a', _x, 0, _m(9.05, DBOOM) if False else 0, 0, DBOOM)       # placed below
BOOM = Region('a', _x, 0, _m(BOOM_CIRC, DBOOM), _m(9.1, DBOOM), DBOOM)     # u round the tube, v along it
INNER_CIRC = .62
INNER = Region('a', _x + BOOM.w + 4, 0, _m(INNER_CIRC, DBOOM), _m(6.5, DBOOM), DBOOM)
RUDD = {k: Region('a', _x + BOOM.w + INNER.w + 8, i * _m(1.70, DBOOM), _m(.92, DBOOM), _m(1.70, DBOOM), DBOOM)
        for i, k in enumerate(('up', 'low'))}                              # u chord, v span
NOZZLE = Region('a', _x + BOOM.w + INNER.w + 8, 2 * _m(1.70, DBOOM), 200, 420, 235.0)


def body_uv(S, th, half):
    """th in 0..pi right, pi..2pi left; S and th arrays."""
    side = 1 if np.mean(th) < math.pi else -1
    r = BODY[(side, half)]
    a = np.where(th > math.pi, 2 * math.pi - th, th)
    return r.uv(K.body_len(S) - half * L_SPLIT, K.body_arc(S, a))


def _chord(s):
    return K.wing_te(s) - K.wing_le(s)


_ww, _wh = _m(K.W_TIP - K.W_ROOT, DB), _m(_chord(K.W_ROOT) + 2.95, DB)
WING = {'up': Region('b', 0, 0, _ww, _wh, DB), 'low': Region('b', 0, 0, _ww, _wh, DB, True)}
_fw, _fh = _m(K.FIN_TIP - K.FIN_ROOT, DB), _m(10.45, DB)
FIN = {'l': Region('b', _ww + 4, 0, _fw, _fh, DB), 'r': Region('b', _ww + 4, 0, _fw, _fh, DB, True)}
_sw, _sh = _m(K.STAB_TIP - K.STAB_ROOT, DB), _m(7.0, DB)
STAB = {'up': Region('b', 0, _wh + 4, _sw, _sh, DB), 'low': Region('b', 0, _wh + 4, _sw, _sh, DB, True)}
NAC_CIRC, NAC_RUN = 2 * math.pi * 1.15, 6.1
NAC = Region('b', _sw + 4, _wh + 4, _m(NAC_CIRC, DB), _m(NAC_RUN, DB), DB)
PYLON = [Region('b', _sw + NAC.w + 8, _wh + 4 + i * _m(1.75, DB), _m(7.6, DB), _m(1.75, DB), DB) for i in (0, 1)]
_wy = _wh + _sh + 8
WHEEL = {'main': Region('b', 0, _wy, _m(1.27, 330), _m(1.27, 330), 330),
         'nose': Region('b', _m(1.27, 330) + 4, _wy, _m(.99, 330), _m(.99, 330), 330)}
TREAD = Region('b', _m(1.27, 330) + _m(.99, 330) + 8, _wy, 96, _m(1.27, 330), 330)
SPIN = Region('b', TREAD.x + 100, _wy, 200, 200, 330)
LEG = Region('b', SPIN.x + 208, _wy, 320, 436, 200)

SWATCHES = ['paint', 'dark', 'white', 'gloss', 'steel', 'chrome', 'black', 'rubber', 'zinc', 'red', 'yellow', 'bronze',
            'bare', 'hose', 'lens_red', 'lens_green', 'lens_clear', 'glass', 'well', 'hot', 'fan', 'cable', 'brass',
            'orange']
_SW = 56
_SWX = {'a': (_bw + 8 + BOOM.w + INNER.w + 8, 2 * _m(1.70, DBOOM) + 440), 'b': (LEG.x + 330, _wy)}


def swatch_px(sheet, name):
    i = SWATCHES.index(name)
    x, y = _SWX[sheet]
    return x + (i % 4) * _SW, y + (i // 4) * _SW, _SW


def swatch(sheet, name):
    x, y, w = swatch_px(sheet, name)
    return ((x + w / 2) / N, 1 - (y + w / 2) / N)


if __name__ == '__main__':
    for n, r in [*BODY.items(), ('boom', BOOM), ('inner', INNER), *RUDD.items(), ('nozzle', NOZZLE), ('wing', WING['up']),
                 ('fin', FIN['l']), ('stab', STAB['up']), ('nac', NAC), *enumerate(PYLON), *WHEEL.items(), ('tread', TREAD),
                 ('spin', SPIN), ('leg', LEG)]:
        print(n, r.sheet, r.x, r.y, r.x + r.w, r.y + r.h, 'OVER' if max(r.x + r.w, r.y + r.h) > N else '')
    print(swatch_px('a', 'orange'), swatch_px('b', 'orange'))
