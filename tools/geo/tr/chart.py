"""Create a north-up navigation backdrop in the same metre grid as the live terrain."""
import json
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd

from common import REGION, ROOT, OUT, dump
from rasters import BASE


def main():
    output = ROOT/'src/ui/assets'
    r = REGION['local']
    x0, z0 = r['minX'], r['minZ']
    cell = 300
    width, height = round((r['maxX']-x0)/cell), round((r['maxZ']-z0)/cell)
    x1, z1 = x0+width*cell, z0+height*cell
    w, h = width, height
    x = x0 + np.linspace(cell/2, w*cell-cell/2, w)
    z = z0 + np.linspace(cell/2, h*cell-cell/2, h)
    at = np.broadcast_arrays(((z-BASE.z)/BASE.dem)[:, None], ((x-BASE.x)/BASE.dem)[None, :])
    elev = nd.map_coordinates(BASE.array('aligned_height'), at, order=1)
    sea = nd.map_coordinates(BASE.array('aligned_water'), at, order=0).astype(bool)
    slope = nd.gaussian_filter(elev, 1.1)
    dz, dx = np.gradient(slope)
    hillshade = np.clip((dx+dz)/190, -.85, .78)
    # A desaturated aerial layer beneath contour shading and road lights.
    bounds = (*BASE.coord(x0, z0), *BASE.coord(x1, z1))
    sx, sz, tx, tz = bounds
    tex = BASE.array('rgb')[sz:tz:4, sx:tx:4, :3]
    sat = np.asarray(Image.fromarray(tex).resize((w, h), Image.Resampling.LANCZOS), 'float32')
    tone = np.clip(np.mean(sat, axis=2)/160, .3, 1.4)
    chart = np.zeros((h, w, 3), np.float32)
    for k, (low, high) in enumerate([(23, 47), (46, 66), (58, 75)]):
        chart[:, :, k] = low + (high-low)*np.clip(elev/1800, 0, 1)
    chart *= (.52 + .46*tone + hillshade*.58)[:, :, None]
    chart += .23*sat
    # Major roads and built-up centres use the same spectral encoding as the night layer.
    night = OUT/'terrain'
    m = json.loads((night/'night_lights.json').read_text())
    if m['box'][:2] != [x0, z0]:
        raise ValueError('Rebuild night lighting for these map bounds')
    with Image.open(night/'night_lights.png') as glow:
        glow = glow.crop((0, 0, glow.width, round(glow.height*(z1-z0)/(x1-x0))))
        hot = np.asarray(glow.resize((w, h), Image.Resampling.LANCZOS), 'float32')/255
    chart += ((hot[:, :, 0]**2)*.66 + hot[:, :, 1])[:, :, None]*[94, 76, 43]
    shore = nd.distance_transform_edt(sea)
    chart[sea] = np.array([8, 29, 49])+np.exp(-shore[sea, None]/12)*np.array([4, 22, 27])
    chart[sea & (shore < 1.1)] += np.array([10, 34, 35])
    tile = Image.fromarray(np.clip(chart, 0, 255).astype('uint8'))
    tile.filter(ImageFilter.UnsharpMask(radius=1.4, percent=67, threshold=3)).save(
        output/'tr-map.jpg', quality=82, optimize=True)
    dump(output/'tr-map.json', dict(minX=x0, maxX=x1, minZ=z0, maxZ=z1, width=w, height=h,
                                    metersPerPixel=cell,
                                    source='© OpenStreetMap contributors, ODbL · ESA WorldCover 2021, modified Copernicus Sentinel data · Copernicus DEM GLO-30/GLO-90'))


if __name__ == '__main__':
    main()
