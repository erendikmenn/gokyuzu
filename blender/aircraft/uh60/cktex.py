"""Small repeating textures of the cockpit (venv python, called by finish.py).

    python cktex.py <out_dir>

ck_coat.png   512 px, about 0.6 m of powder coat: stipple, orange peel, sparse rubbed specks. Near white: the parts bring their colour.
ck_weave.png  256 px, about 0.13 m of webbing: seats, belts, the glare shield's felt, the roof lining.
ck_cloth.png, ck_cloth_n.png  512 px, about 0.42 m of worn flight suit: creases and twill, colour and normals. The block of 16 px in the
              first corner is flat and white: what the crew wears that is no cloth (helmets, skin, buckles) reads that.
ck_pal.png    64 x 4 px, a block of 4 x 4 px (occlusion, roughness, metal) per finish of finish.PALETTE, read through a second UV set: paint,
              rubber, leather and bare steel in one material, so in one draw. (Blocks of four: block compression keeps them apart.)
"""
import json
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(23)


def noise(n, sigma):
    a = ndimage.gaussian_filter(rng.standard_normal((n, n)), sigma, mode='wrap')
    return a / a.std()


def save(a, name):
    Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8)).convert('RGB').save(os.path.join(OUT, name))


n = 512
a = 214 + 7 * noise(n, 0.7) + 5 * noise(n, 2.2) + 4 * noise(n, 9) + 3.5 * noise(n, 40)
specks = np.clip(noise(n, 1.1) - 2.55, 0, 1) * 34                        # rubbed through to a lighter coat
streaks = np.clip(ndimage.gaussian_filter(rng.standard_normal((n, n)), (0.6, 7), mode='wrap') * 9 - 2.5, 0, 1) * 20
save(a + specks * (noise(n, 24) > 0) + streaks * (noise(n, 30) > 0.5), 'ck_coat.png')

m = 256
y, x = np.mgrid[0:m, 0:m]
over = ((x // 4) + (y // 4)) % 2
t = np.where(over, np.sin((x % 4 + 0.5) / 4 * np.pi), np.sin((y % 4 + 0.5) / 4 * np.pi))
save(148 + 72 * t + 9 * noise(m, 0.6) + 8 * noise(m, 14), 'ck_weave.png')

# flight suit: creases are the valleys between a few smooth fields, long rather than round, over a fine twill
y, x = np.mgrid[0:n, 0:n]


def crease(sx, sy, w):
    a = ndimage.gaussian_filter(rng.standard_normal((n, n)), (sy, sx), mode='wrap')
    return np.exp(-(a / a.std() / w) ** 2)


folds = 0.55 * crease(34, 13, 0.34) + 0.45 * crease(15, 30, 0.30) + 0.30 * crease(12, 8, 0.30)
folds = ndimage.gaussian_filter(folds, 1.6, mode='wrap')
puff = noise(n, 26)
twill = np.sin((x + y) * 2 * np.pi / 4)
h = 4.6 * folds + 1.6 * puff           # px
nx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) / 2
ny = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2                             # image rows run down, v runs up
nz = np.ones_like(nx)
k = np.sqrt(nx ** 2 + ny ** 2 + 1)
nrm = np.stack([nx / k, ny / k, nz / k], 2) * 127.5 + 127.5
hollow = np.clip(ndimage.gaussian_filter(h, 9, mode='wrap') - h, -4, 4)
tone = 186 + 3 * twill - 9 * hollow + 7 * noise(n, 30) + 2.5 * noise(n, 0.9)
blot = lambda s, lo: np.clip((noise(n, s) - lo) / 0.22 + 0.5, 0, 1)[..., None]           # soft-edged blotches: faded camouflage
tone = np.repeat(tone[..., None], 3, 2)
tone = tone * (1 + blot(19, 0.35) * np.array((0.20, 0.10, 0.06)))
tone = tone * (1 - blot(15, 0.75) * np.array((0.30, 0.36, 0.36)))
nrm[:16, :16], tone[:16, :16] = (128, 128, 255), 255
save(tone, 'ck_cloth.png')
Image.fromarray(np.clip(np.round(nrm), 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'ck_cloth_n.png'))

pal = json.loads(sys.argv[2])
p = np.zeros((4, 64, 3))
for i, (rough, metal, open_) in enumerate(pal):
    p[:, 4 * i:4 * i + 4] = (open_ * 255, rough * 255, metal * 255)
save(p, 'ck_pal.png')
