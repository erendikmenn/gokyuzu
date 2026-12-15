"""Procedural finishes for Anıtkabir. All arrays are generated in sRGB."""
from math import pi
import numpy as np
from istkit import lin, material, srgb, texture, lead_tex


def grid(w, h):
    return np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)


def stone(size, pillar=False):
    """Bedded travertine with mineral bands, small open pores and dressed joints."""
    rnd = np.random.default_rng(1938)
    w, h = (size // 2, 2 * size) if pillar else (size, size)
    u, v = grid(w, h)
    courses = 24 if pillar else 12
    row = np.floor(v * courses).astype(int)
    x = u * (1 if pillar else 5)
    if not pillar:
        x += rnd.random(courses)[row]
    block = rnd.uniform(-.038, .034, (courses, 6))[row, np.floor(x).astype(int)]
    # Break up the strata locally so adjacent stones have different grain.
    t = v + .0025 * np.sin(6*pi*u + 9*block) + .00085*np.sin(16*pi*u - 8*pi*v)
    tone = 1 + block + .020 * np.sin(52*pi*t + block*22) + .009*np.cos(402*pi*t)
    tone += rnd.normal(0, .023, u.shape)
    pore = rnd.random(u.shape) > .968
    tone -= .18 * pore + .085 * np.roll(pore, 1, axis=1)
    seam = abs((v * courses + .5) % 1 - .5)
    tone -= .25 * np.exp(-(seam / .017)**2)
    if not pillar:
        tone -= .2 * np.exp(-(((x + .5) % 1 - .5) / .011)**2)
    else:
        tone *= 1 - .13*np.exp(-10*v) - .085*np.exp(-24*(1-v))
        tone += np.where(abs(u-.5) > .483, .048, 0.)
    return tone[..., None] * srgb('#dbc39e' if pillar else '#dcc39a')


def uplight(size):
    """Warm, narrow beam at each column foot, spreading towards the lintel."""
    u, v = grid(size // 4, size)
    along = 1 - v
    beam = np.exp(-((u-.5)/(.24 + .64*along))**2)
    t = (.22 + beam*(.72-.28*along)) * (.87+.13*np.sin(v*pi))
    return t[..., None] * srgb('#ffb452')


def pavement(size, green=False):
    rnd = np.random.default_rng(923)
    x, y = grid(size, size)
    row = (8*y).astype(int)
    s = x*4 + .5*(row % 2)
    fx, fy = np.abs((s+.5) % 1-.5)/4, np.abs((8*y+.5) % 1-.5)/8
    edge = np.minimum(fx, fy)
    tone = rnd.uniform(.944, 1.04, (8, 5))[row, s.astype(int)] + rnd.normal(0, .018, x.shape)
    tone += .009*np.sin(260*y+np.cos(x*9))
    tile = srgb('#d3c4ad') * tone[..., None]
    if green:
        gaps = srgb('#776d45') * rnd.normal(.86, .12, (*x.shape, 1))
        return np.where((edge < .0048)[..., None], gaps, tile)
    return tile * (1 - .27*np.exp(-(edge / .0024)**2))[..., None]


def kilim(size):
    """One inlaid rug. Nested lozenges and stepped borders in four stone colours."""
    u, v = grid(size, size)
    x, y = abs(u-.5)*2, abs(v-.5)*2
    rim = np.maximum(x, y)
    along = np.where(x > y, v, u)
    shade = np.zeros(x.shape, dtype=int)
    shade[(rim > .904) & (rim < .946)] = 1
    shade[(rim > .793) & (rim < .889)] = 3
    shade[(rim > .782) & (rim < .808)] = 1
    wave = np.abs((along * 16) % 1 - .5)
    shade[wave + 10*abs(rim-.852) < .42] = 2
    sx, sy = np.round(x * 36)/36, np.round(y * 36)/36
    diamond = sx*1.14 + sy
    shade[(diamond < .65) & (diamond > .588)] = 2
    shade[(diamond < .54) & (diamond > .48)] = 3
    shade[(diamond < .35) | ((sy <= .068) & (sx < .38)) | ((sx <= .055) & (sy < .43))] = 1
    shade[diamond < .21] = 3
    shade[diamond < .124] = 2
    shade[(abs(sx-.57)+abs(sy-.57)) < .158] = 2
    shade[(abs(sx-.57)+abs(sy-.57)) < .068] = 3
    shade[(abs(sx-.373)+abs(sy-.434)) < .083] = 1
    stone_colours = np.array([srgb(s) for s in ['#e0d1b9', '#655041', '#995f4a', '#c6a476']])
    rnd = np.random.default_rng(373)
    shade = stone_colours[shade]
    grit = rnd.normal(1, .024, x.shape)
    grid_line = np.minimum((u*36) % 1, (v*40) % 1)
    return shade*(grit - .071*(grid_line < .14))[..., None]


def carving(size):
    """A narrow interlocking stone frieze, with a second sawtooth register below."""
    u, v = grid(size, size // 4)
    a = abs((u*8) % 1 - .5)
    b = abs((u*8 + .5) % 1 - .5)
    motif = np.minimum(abs(a + abs(v-.39)*1.28 - .416), abs(b + abs(v-.39)*1.28 - .416))
    tone = 1 + .07*np.sin(16*pi*u)
    tone -= .32*(motif < .068)
    tone += .092*((motif >= .07) & (motif < .097))
    tone -= .24*((abs(v-.06) < .025) | (abs(v-.72) < .02) | (abs(v-.955) < .027))
    tone -= .18*((v > .76) & (v < .935) & ((u*24) % 1 < .55))
    return tone[..., None]*srgb('#d5b380')


def banner(size):
    u, v = grid(size, 2 * size // 3)
    x, y = u*1.5, v-.5
    moon = ((x-.50)**2 + y*y < .25**2) & ((x-.5625)**2 + y*y >= .20**2)
    a = (np.arctan2(y, .83333-x) + pi/5) % (2*pi/5) - pi/5
    star = np.hypot(x-.83333, y) < .125*np.sin(pi/10)/np.sin(pi/10 + abs(a))
    return np.where((star | moon)[..., None], srgb('#fffdf4'), srgb('#e30824'))


def canopy(size):
    rnd = np.random.default_rng(262)
    u, v = grid(size, size)
    tone = rnd.normal(.825,.107, u.shape)
    for frequency, strength in [(10,.14),(20,.11),(40,.105),(96,.092)]:
        x, y = frequency*u, frequency*v
        values = rnd.normal(0, strength, (frequency, frequency))
        a, c = x.astype(int), y.astype(int)
        x -= a
        y -= c
        for i in range(2):
            for j in range(2):
                tone += values[(a+i)%frequency,(c+j)%frequency] * (x if i else 1-x) * (y if j else 1-y)
    return tone[...,None]*srgb('#f5fff2')


def finishes(b):
    lod = b.lod
    b.M['flat'] = material('ankara_matte', color=(1, 1, 1), rough=.85)
    b.M['bronze'] = material('ankara_bronze', color=lin('#473c31'), rough=.42, metal=.58)
    b.M['gilt'] = material('ankara_gilt_emit', color=lin('#dbaf59'), metal=.46, rough=.32,
                            emissive=lin('#ffc260'), emissive_strength=.24)
    b.M['amber'] = material('ankara_amber_emit', color=lin('#d3ae77'), rough=.69,
                             emissive=lin('#ffab55'), emissive_strength=.35)
    b.M['portico'] = material('ankara_portico_emit', color=lin('#dbbf95'), rough=.78,
                               emissive=lin('#ffba63'), emissive_strength=.19)
    if lod == 2:
        for key, fallback in dict(lead='gunmetal', post='amber', slab='portico', ground='plaza',
                                  rug='courtyard', path='courtyard', cloth='flag', border='frieze',
                                  tread='plaza', foliage='flat').items():
            b.M[key] = b.M[fallback]
        return
    size = (512, 128)[lod]
    def tex(name, fn, factor=1, ext='jpg'):
        return texture('memorial_' + name + str(lod), lambda: fn(int(size*factor)), ext)
    def mat(key, image, power=0, light=None, **kw):
        if power:
            kw.update(emissive_img=light if light is not None else image, emissive_strength=power)
        suffix = '_emit' if power else ''
        b.M[key] = material(f'memorial_{key}_{lod}{suffix}', albedo=image, **kw)
    mat('post', tex('posts', lambda n: stone(n, True)), 1.45, tex('uplight', uplight, .5), rough=.78)
    mat('slab', tex('stone', stone), .19, rough=.8)
    mat('lead', lead_tex(lod, 'memorial_roof', base='#a9b0b5', seed=423), .048, rough=.74, metal=.13)
    mat('rug', tex('rug', kilim, .5, 'png'), .082, rough=.83)
    mat('ground', tex('paving', pavement), .075, rough=.86)
    mat('tread', tex('paving', pavement), .32, tex('warm', lambda n: pavement(n)*[1,.75,.42], .5), rough=.84)
    mat('foliage', tex('leaves', canopy, .5), rough=.98)
    mat('path', tex('walk', lambda n: pavement(n, True)), .034, rough=.9)
    mat('border', tex('cornice', carving), .39, rough=.74)
    mat('cloth', tex('cloth', banner, .75, 'png'), .48, double_sided=True, rough=.94)
