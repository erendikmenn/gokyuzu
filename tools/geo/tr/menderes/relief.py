"""Terrain samples shared by the renderer, collision and placement passes.

The existing İzmir grid covers the airport. Its samples remain untouched down
to the L7 edge at z=319488. South of this edge the margin is feathered onto the
old grid so adjacent branches meet at every shared vertex.
"""
from functools import lru_cache
from shutil import copyfile

import numpy as np
from rasterio import Affine
from rasterio.features import rasterize
from scipy import ndimage as nd
import shapely as sh

from sector import WORK, X, Z, SIZE, settings
from common import local
from shoreline import sea, harbours
from survey import read
import rasters


class District(rasters.Grid):
    def path(self, kind):
        return WORK / (kind + '.npy')


G = District('menderes', X, Z, SIZE, 4, 4)
NORTH = Z + 2*8192
IZM = next(g for g in rasters.INSETS if g.id == 'izm')


@lru_cache(None)
def features():
    groups = {'beach': [], 'water': []}
    for _, tags, pts in read():
        k = tags.get('natural')
        if k in groups and len(pts) > 3 and pts[0] == pts[-1]:
            p = sh.Polygon([local(*c) for c in pts]).buffer(0)
            if not p.is_empty and p.area > 80:
                groups[k].append(p)
    return groups


def mask(polys, shape, x, z, step):
    return rasterize([(p, 1) for p in polys], out_shape=shape, dtype='uint8',
                     transform=Affine(step, 0, x, 0, step, z)).view(bool)


def feather(h, water):
    """Use the exact regional perimeter and the existing approach heights."""
    n = len(h)
    xs = X + np.arange(n)*G.dem
    xx = np.minimum(xs-X, X+SIZE-xs)
    for origin, prefix in ((IZM, ''), (rasters.BASE, 'aligned_')):
        old = origin.array(prefix+'height')
        wet = origin.array(prefix+'water')
        iz_end = IZM.z+IZM.size
        # On the common edge the base and inset agree at all coarse vertices.
        z0, z1 = (Z, iz_end) if origin == IZM else (iz_end+G.dem, Z+SIZE)
        for start in range(z0, z1+1, 128*G.dem):
            zs = np.arange(start, min(z1+1, start+128*G.dem), G.dem)
            zz = np.minimum(zs-NORTH, Z+SIZE-zs)
            fade = rasters.blend(1 - np.minimum(xx[None, :], zz[:, None])/1024)
            rows, cols = np.nonzero(fade > 0)
            if not len(rows):
                continue
            xy = ((zs[rows]-origin.z)/origin.dem, (xs[cols]-origin.x)/origin.dem)
            at = (rows + (start-Z)//G.dem, cols)
            f = fade[rows, cols]
            h[at] = h[at]*(1-f) + nd.map_coordinates(old, xy, order=1)*f
            water[at] = np.where(f >= .5, nd.map_coordinates(wet, xy, order=0), water[at])


def quays(h, wet):
    """Grade the waterfront without raising water inside the harbour polygon."""
    for shape in harbours().values():
        x, z, u, v = shape.bounds
        i, j = G.coord(x-70, z-70, True)
        a, b = G.coord(u+70, v+70, True)
        indices = np.s_[j:b, i:a]
        xx, zz = np.meshgrid(X + G.dem*np.arange(i, a), Z + G.dem*np.arange(j, b))
        d = sh.distance(shape, sh.points(xx, zz))
        p = h[indices]
        p += (.68-p)*rasters.blend(1-np.maximum(d-4, 0)/50)*(~wet[indices])


def bake():
    WORK.mkdir(exist_ok=True, parents=True)
    h = G.create('height')
    with settings(rasters, CACHE=WORK):
        for key, values, good in rasters.pieces(G, 'dem'):
            h[key][good] = values[0][good]
        rasters.satellite(G)

    # The source is a surface model. Reduce rooftop bumps on settled plains while
    # retaining the folds of the hills and the outcrops at the ends of the coves.
    opened = nd.grey_opening(h, size=13, mode='nearest')
    h[:] = nd.gaussian_filter(h - .78*(h-opened)*rasters.blend((190-h)/100), 1.8)
    del opened
    args = h.shape, X-G.dem/2, Z-G.dem/2, G.dem
    sea_wet = mask([sea()], *args)
    sand = mask(features()['beach'], *args)
    sandy = nd.gaussian_filter(nd.maximum_filter(sand.view(np.uint8), size=9).astype('float32'), 3.0)
    del sand
    dist = nd.distance_transform_edt(~sea_wet).astype('float32')*G.dem
    # Wet vertices are at sea level. A shallow sandy foreshore becomes a rockier
    # grade at the pine headlands. Do not build a wall of DSM pixels in the sea.
    cap = .32 + dist*(.29-.255*sandy)
    h[:] = np.where(sea_wet, 0, np.minimum(np.maximum(h, .42 + np.minimum(dist*.02, .72)), cap))
    del cap, dist, sandy
    water = G.create('water')
    water[:] = sea_wet | mask(features()['water'], *args)
    quays(h, sea_wet)
    feather(h, water)
    h.flush()
    water.flush()
    # Start each grading pass from the same unaltered samples.
    copyfile(G.path('height'), G.path('original-height'))
    rgba = G.array('rgb', 'r+')
    # Prepare a consistent alpha at the pixel centres. Beach tiles are
    # rasterised again from the same polygon at their final texel scale.
    rgba[:, :, 3] = 255*(1-water[:-1, :-1])
    rgba.flush()
    print('Menderes grid', h.shape, 'peak', round(float(h.max()), 1), 'm,',
          round(100*float(water.mean()), 2), '% water', flush=True)


if __name__ == '__main__':
    bake()
