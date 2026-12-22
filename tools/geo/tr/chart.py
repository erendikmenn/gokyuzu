"""The navigation chart's picture of the whole country, in the metre grid of the live terrain.

  python tools/geo/tr/chart.py          src/ui/assets/tr-map.jpg + .json   (after base.py, tiles.py align and lights.py)

Shaded heights over a faint aerial photograph, lit towns, water. The chart's own tiles (src/ui/map-tiles.js) take over
when it is enlarged.
"""
import os

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd

from base import STEP
from common import CACHE, REGION, ROOT, X0, Z0, dump
from lights import CELL as LAMP, FOLDER, WIDE

M = 600                                # metres per pixel


def reduce(name, box, size, channel=None, kernel=Image.Resampling.BOX):
    """One plane of a country raster, averaged onto the chart's pixels (box in samples)."""
    a = np.load(name, mmap_mode='r')
    i0, j0, i1, j1 = int(box[0]), int(box[1]), int(np.ceil(box[2])), int(np.ceil(box[3]))
    a = a[max(0, j0):j1, max(0, i0):i1] if channel is None else a[max(0, j0):j1, max(0, i0):i1, channel]
    return np.asarray(Image.fromarray(np.asarray(a, 'float32')).resize(size, kernel, box=(box[0]-i0, box[1]-j0, box[2]-i0, box[3]-j0)))


def main():
    r = REGION['local']
    x0, z0 = r['minX'], r['minZ']
    size = w, h = round((r['maxX']-x0)/M), round((r['maxZ']-z0)/M)
    x1, z1 = x0+w*M, z0+h*M
    box = tuple((v-o)/STEP for v, o in ((x0, X0), (z0, Z0), (x1, X0), (z1, Z0)))
    elev = reduce(CACHE/'height.npy', box, size)
    wet = reduce(CACHE/'wet.npy', box, size) > .5
    sat = np.dstack([reduce(CACHE/'base_rgb.npy', box, size, k) for k in range(3)])
    dz, dx = np.gradient(nd.gaussian_filter(elev, .8))
    shade = np.clip((dx+dz)/330, -.85, .78)
    tone = np.clip(sat.mean(axis=2)/160, .3, 1.4)
    chart = np.zeros((h, w, 3), 'float32')
    for k, (low, high) in enumerate([(23, 47), (46, 66), (58, 75)]):
        chart[..., k] = low+(high-low)*np.clip(elev/2600, 0, 1)
    chart *= (.52+.46*tone+shade*.58)[..., None]
    chart += .23*sat
    c = LAMP*WIDE
    lamps = tuple((v-o)/c for v, o in ((x0, X0), (z0, Z0), (x1, X0), (z1, Z0)))
    warm, white = (reduce(FOLDER/'wide.npy', lamps, size, k)/31 for k in (0, 1))
    chart += (np.clip(warm*1.5, 0, 1)**2*.9+np.clip(white*1.3, 0, 1)**2*.8)[..., None]*[94, 76, 43]
    shore = nd.distance_transform_edt(wet)*M/300
    chart[wet] = np.array([8, 29, 49])+np.exp(-shore[wet, None]/12)*np.array([4, 22, 27])
    chart[wet & (shore < 2.1)] += np.array([10, 34, 35])
    out = ROOT/'src/ui/assets'
    img = Image.fromarray(np.clip(chart, 0, 255).astype('uint8')).filter(ImageFilter.UnsharpMask(radius=1.4, percent=67, threshold=3))
    img.save(out/'tr-map.jpg.part', 'JPEG', quality=80, optimize=True)
    os.replace(out/'tr-map.jpg.part', out/'tr-map.jpg')
    dump(out/'tr-map.json', dict(minX=x0, maxX=x1, minZ=z0, maxZ=z1, width=w, height=h, metersPerPixel=M,
                                 source='© OpenStreetMap contributors, ODbL · ESA WorldCover 2021, modified Copernicus Sentinel data · Copernicus DEM GLO-30/GLO-90'))
    print(w, h, (out/'tr-map.jpg').stat().st_size)


if __name__ == '__main__':
    main()
