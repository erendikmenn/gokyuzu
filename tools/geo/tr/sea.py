"""Sea depth, distance to the shore and open water for the terrain's water shader: assets/tr/terrain/water_depth.png.

  .venv/bin/python tools/geo/tr/sea.py

One 4096 picture: the whole map at 448 m on top, below it coasts at 128 m (İstanbul, the gulfs, Cyprus) and the finer bays
of Menderes as they were made (menderes/shoals.py). The terrain shows the coast nearest the camera (index.depthInsets).
R sqrt(depth / 60 m), G sqrt(distance to the shore / 2000 m), B open sea 0..1 (surf, darker water).
Depth: EMODnet Bathymetry far from the shore, a beach profile near it. For the look of the water, not for navigation.
"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd

from common import CACHE, OUT, X0, Z0, dump, local
import base

N, STEP = 4096, 448
ROWS = 3072                                      # whole map: x -325.6 ... 1509 km, z -335.9 ... 1040 km
FINE = 128
MENDERES = dict(box=[-172032, 325632, 32768, 16384], uv=[3072, 3584, 1024, 512], size=N)
# (name, lon, lat, u, v, texels)
COASTS = [('İstanbul', None, None, 0, 3072, 1024)] + [(n, lon, lat, 1024+k % 4*512, 3072+k//4*512, 512) for k, (n, lon, lat) in enumerate([
    ('Çanakkale', 26.45, 40.12), ('İzmir', 26.85, 38.52), ('Bodrum', 27.45, 37.0), ('Marmaris', 28.45, 36.72),
    ('Kaş', 29.35, 36.35), ('Antalya', 30.75, 36.72), ('Mersin', 34.75, 36.62), ('Girne', 33.3, 35.32)])] + [('Trabzon', 39.75, 41.12, 3072, 3072, 512), ('Samsun', 36.45, 41.42, 3584, 3072, 512)]


def floor(x, z, step, w, h):
    """EMODnet depth (m, positive down) at texel centres."""
    from rasterio import Affine
    from rasterio.warp import Resampling, reproject
    import rasterio
    out = np.zeros((h, w), 'float32')
    for f in sorted((CACHE/'sea').glob('*.tif')):
        with rasterio.open(f) as d:
            part = np.full((h, w), np.nan, 'float32')
            b = d.bounds
            c = [local(p, q) for p in (b.left, b.right) for q in (b.bottom, b.top)]
            if max(p[0] for p in c) < x-9000 or min(p[0] for p in c) > x+w*step+9000 or max(p[1] for p in c) < z-9000 or min(p[1] for p in c) > z+h*step+9000:
                continue
            from common import E0, N0
            reproject(rasterio.band(d, 1), part, dst_transform=Affine(step, 0, E0+x, 0, -step, N0-z), dst_crs='EPSG:32635',
                      resampling=Resampling.bilinear, dst_nodata=np.nan)
            ok = np.isfinite(part)
            out[ok] = -part[ok]
    return np.maximum(out, 0)


def channels(x, z, step, w, h):
    pad = 8000//step
    X, Z, W, H = x-pad*step, z-pad*step, w+2*pad, h+2*pad
    over = -(-step//128)                         # the shore at 128 m or finer, averaged down
    fine, rest = divmod(step, over)
    assert not rest, 'the finer grid has to end where the texels do'
    sea, lake, dry = base.masks(X+fine//2, Z+fine//2, fine, W*over, H*over)
    wet = sea | ~np.isnan(lake) & ~dry
    d = nd.gaussian_filter(nd.distance_transform_edt(wet).astype('float32')*fine, .7)
    mean = lambda a: a.reshape(H, over, W, over).mean(axis=(1, 3), dtype='float32')
    r = int(5000/fine)                           # open: a disc of 10 km fits into the sea there
    room = nd.distance_transform_edt(sea)
    wide = nd.distance_transform_edt(room < r) if (room >= r).any() else np.full(sea.shape, 1e6)
    wide = np.clip((r*1.12-wide)/(r*.12), 0, 1)*sea
    d, wide = mean(d), nd.gaussian_filter(mean(wide.astype('float32')), 700/step)
    deep = nd.gaussian_filter(floor(X, Z, step, W, H), 600/step)
    beach = .022*d+.00011*d*d
    t = np.clip((d-600)/2400, 0, 1)
    depth = np.minimum(beach, 60)*(1-t)+np.maximum(deep, 4)*t*(mean(sea.astype('float32')) > .5)+np.minimum(beach, 45)*t*(mean(sea.astype('float32')) <= .5)
    s = np.s_[pad:H-pad, pad:W-pad]
    return np.stack([np.sqrt(np.clip(depth[s]/60, 0, 1)), np.sqrt(np.clip(d[s]/2000, 0, 1)), np.clip(wide[s], 0, 1)], axis=2)


def warm(x, z, w, h, step):
    """The Aegean and the Mediterranean keep the lighter blue of the published map; fully so around Menderes."""
    xs, zs = x+(np.arange(w)+.5)*step, z+(np.arange(h)+.5)*step
    dx = np.maximum(np.maximum(MENDERES['box'][0]-xs, xs-MENDERES['box'][0]-MENDERES['box'][2]), 0)[None]
    dz = np.maximum(np.maximum(MENDERES['box'][1]-zs, zs-MENDERES['box'][1]-MENDERES['box'][3]), 0)[:, None]
    away = np.clip((np.hypot(dx, dz)-30000)/60000, 0, 1)
    south = np.clip((zs[:, None]-70000-np.clip((xs[None]+150000)*.02, 0, 20000))/40000, 0, 1)      # 0 Black Sea and Marmara
    return 1-south+south*.55*away


def main():
    image = np.zeros((N, N, 3), 'float32')
    parts = 4                                     # four bands: the masks of the whole country at 112 m are large
    for k in range(parts):
        a, b = ROWS*k//parts, ROWS*(k+1)//parts
        c = channels(X0, Z0+a*STEP, STEP, N, b-a)
        c[..., 2] *= warm(X0, Z0+a*STEP, N, b-a, STEP)
        image[a:b] = c
        print('rows', b, flush=True)
    insets = []
    for name, lon, lat, u, v, n in COASTS:
        if lon is None:
            x, z = -65536, -65536
        else:
            x, z = (int(round(c/1024))*1024-n*FINE//2 for c in local(lon, lat))
        c = channels(x, z, FINE, n, n)
        c[..., 2] *= warm(x, z, n, n, FINE)
        image[v:v+n, u:u+n] = c
        insets.append(dict(name=name, box=[x, z, n*FINE, n*FINE], uv=[u, v, n, n], size=N, sand=0))
        print(name, flush=True)
    data = np.rint(np.rint(image*127)*(255/127)).astype('uint8')
    u, v, w, h = MENDERES['uv']
    data[v:v+h, u:u+w] = np.asarray(Image.open(CACHE/'published/water_depth.png').convert('RGB'))[v:v+h, u:u+w]
    insets.append(MENDERES)
    image = Image.fromarray(data)
    folder = OUT/'terrain'
    for size in (N, 2048, 1024):
        name = folder/('water_depth.png' if size == N else f'packs/water_depth_{size}.png')
        (image if size == N else image.resize((size, size), Image.Resampling.BOX)).save(name.with_suffix('.part'), 'PNG', optimize=True)
        name.with_suffix('.part').replace(name)
        print(name.name, name.stat().st_size, flush=True)
    dump(CACHE/'depth.json', dict(depthBase=dict(box=[X0, Z0, N*STEP, N*STEP], uv=[0, 0, N, N], size=N), depthInsets=insets))


if __name__ == '__main__':
    main()
