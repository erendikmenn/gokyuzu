"""A compact depth inset in the existing regional light-independent depth atlas.

The regional root extends far beyond the playable rectangle. Reuse a section
of that margin to avoid allocating another texture, sampler or render pass.
Distances beneath the simulated water are illustrative, unsuitable for charts.
"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd

from sector import WORK, TERRAIN
from common import OUT, REGION, X0, Z0, dump
from relief import G, mask
from shoreline import sea

X, Z = -172032, 325632
PIXEL, W, H = 32, 1024, 512
U, V = 3072, 3584
N = 4096


def inset(original):
    x, y = (X-X0)//256, (Z-Z0)//256
    # A 128 x 64 footprint in the regional map becomes a 32 m inset. Keep
    # the old values at all four edges and outside the narrow coastal band.
    q = 256 // PIXEL
    rows, cols = np.ogrid[:H, :W]
    ii = np.broadcast_arrays(y+rows/q, x+cols/q)
    background = np.stack([nd.map_coordinates(original[:, :, k], ii, order=1)
                           for k in range(3)], axis=2).astype('float32')/255
    water = mask([sea()], (H, W), X-PIXEL/2, Z-PIXEL/2, PIXEL)
    d = nd.gaussian_filter(nd.distance_transform_edt(water).astype('float32')*PIXEL, .6)
    land = nd.distance_transform_edt(~water).astype('float32')*PIXEL
    ix, iz = G.coord(X, Z, True)
    step = PIXEL//G.dem
    h = G.array('height')[iz:iz+H*step:step, ix:ix+W*step:step]
    cliff = nd.maximum_filter(h, size=6)
    # The blue channel carries a small sand-bottom reflection on the
    # sheltered strands. Rocky headlands have a shorter bright-water fringe.
    xx, zz = X+cols*PIXEL, Z+rows*PIXEL
    swell = 1+.13*np.sin(xx*.013+zz*.006)+.065*np.sin(xx*.029-zz*.011)
    clear = np.exp(-d/(94*swell))*np.clip(1-cliff/89, .39, .96)
    depth = .022*d+.00011*d*d
    local = np.stack([np.sqrt(np.clip(depth/60, 0, 1)), np.sqrt(np.clip(d/2000, 0, 1)), clear], axis=2)
    edge = np.minimum(np.minimum(cols, W-1-cols), np.minimum(rows, H-1-rows))
    blend = np.minimum.reduce([np.clip((edge-5)/35, 0, 1), np.clip((720-d)/309, 0, 1),
                               np.clip((117-land)/72, 0, 1)])
    data = background+(local-background)*blend[:, :, None]
    # Only these three smooth fields use six effective bits. Leave source
    # pixels in the rest of the atlas byte-for-byte intact.
    return Image.fromarray(np.rint(np.rint(data*63)*(255/63)).astype('uint8'))


def main():
    if Z0+V*256 <= REGION['local']['maxZ']:
        raise ValueError('The depth inset no longer fits outside the game bounds')
    image = Image.open(OUT/'terrain/water_depth.png').convert('RGB')
    if image.size != (N, N):
        raise ValueError('Unexpected regional depth grid')
    image.paste(inset(np.asarray(image)), (U, V))
    (TERRAIN/'packs').mkdir(parents=True, exist_ok=True)
    for size in (N, 2048, 1024):
        filename = 'water_depth.png' if size == N else f'packs/water_depth_{size}.png'
        tile = image if size == N else image.resize((size, size), Image.Resampling.BOX)
        tile.save(TERRAIN/filename, optimize=True)
        delta = (TERRAIN/filename).stat().st_size-(OUT/'terrain'/filename).stat().st_size
        print(filename, delta, 'added bytes')
    dump(WORK/'depth.json', dict(box=[X, Z, W*PIXEL, H*PIXEL], uv=[U, V, W, H], size=N))


if __name__ == '__main__':
    main()
