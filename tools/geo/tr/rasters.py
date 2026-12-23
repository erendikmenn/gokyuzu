"""Bake co-registered DEM, water, satellite and vegetation rasters for regional streaming.

All intermediate grids live in TR_CACHE. Height values are vertices on the same
grid as the game. Colour values are pixel centres. The two high-detail insets
overlap their parents and feather back into the 64 m terrain within 1 km.
"""
import argparse
from dataclasses import dataclass
import json

import numpy as np
from numpy.lib.format import open_memmap
import rasterio
from rasterio import Affine
from rasterio.warp import transform_bounds, reproject, Resampling
from scipy import ndimage as nd

from common import SIZE, X0, Z0, CACHE, DATA, E0, N0, CRS, RUNWAYS, local
from pads import PADS, even_ground


@dataclass(frozen=True)
class Grid:
    id: str
    x: int
    z: int
    size: int
    dem: int
    pixel: int

    def transform(self, height=False):
        d = self.dem if height else self.pixel
        b = d/2 if height else 0
        return Affine(d, 0, self.x + E0 - b, 0, -d, N0 - self.z + b)

    def coord(self, x, z, height=False):
        d = self.dem if height else self.pixel
        return (int((x-self.x) // d), int((z-self.z) // d))

    def contains(self, x, z, width):
        return self.x <= x <= self.x+self.size-width and self.z <= z <= self.z+self.size-width

    def path(self, kind):
        return CACHE / f'{self.id}_{kind}.npy'

    def create(self, kind):
        h = kind in ('height', 'water')
        n = self.size // (self.dem if h else self.pixel) + int(h)
        return open_memmap(self.path(kind), mode='w+', shape=(n, n) + ((4,) if kind == 'rgb' else ()),
                           dtype='float32' if kind == 'height' else 'uint8')

    def array(self, kind, mode='r'):
        return np.load(self.path(kind), mmap_mode=mode)


BASE = Grid('base', X0, Z0, SIZE, 64, 32)
# Aligned to the 4096 m regional tiles. No resampling is necessary at an inset edge.
INSETS = [Grid('ank', X0 + 153*4096, Z0 + 97*4096, 65536, 8, 8),
          Grid('izm', X0 + 34*4096, Z0 + 146*4096, 65536, 8, 8)]
# Keep all regional starts pinned regardless of insertion order. İstanbul
# fields already live in the inherited terrain subtree.
SHARED = {f['icao'] for f in json.loads((DATA.parent/'ist/runways.json').read_text())['airports']}
FIELDS = [f for f in json.loads(RUNWAYS.read_text())['airports'] if f['icao'] not in SHARED]


def pieces(grid, folder):
    height = folder == 'dem'
    transform = grid.transform(height)
    size = grid.size // (grid.dem if height else grid.pixel) + int(height)
    files = list(sorted((CACHE / folder).glob('*_*.tif')))
    # Downsampled regional mosaic first, then only the full resolution survey crops.
    for f in sorted(files, key=lambda p: 'fine' in p.stem):
        fine = 'fine' in f.stem
        if grid == BASE and fine:
            continue
        with rasterio.open(f) as src:
            w, s, e, n = transform_bounds(src.crs, CRS, *src.bounds)
            x, y = (~transform) @ (w, n)
            u, v = (~transform) @ (e, s)
            x, y = max(0, int(x)-1), max(0, int(y)-1)
            u, v = min(size, int(u)+2), min(size, int(v)+2)
            if u <= x or v <= y:
                continue
            # Use an extra mask band as the DEM can legitimately be zero.
            dest = np.zeros((src.count+1, v-y, u-x), 'float32' if height else 'uint16')
            reproject(source=rasterio.band(src, list(range(1, src.count+1))), destination=dest, dst_crs=CRS,
                      dst_transform=transform @ Affine.translation(x, y), dst_alpha=src.count+1, num_threads=2,
                      resampling=Resampling.bilinear)
            yield (slice(y, v), slice(x, u)), dest[:-1], dest[-1] > 0


def blend(x):
    v = np.clip(x, 0, 1)
    return (3-2*v)*v*v


def local_patch(grid, h, cx, cz, r):
    i, j = grid.coord(cx, cz, height=True)
    pad = int(r/grid.dem)+2
    xs = np.arange(max(0, i-pad), min(h.shape[1], i+pad))
    zs = np.arange(max(0, j-pad), min(h.shape[0], j+pad))
    return (h[zs[0]:zs[-1]+1, xs[0]:xs[-1]+1],
            (grid.x + xs*grid.dem).astype('float32')[None, :],
            (grid.z + zs*grid.dem).astype('float32')[:, None])


def pavement(end):
    """Height of the pavement's end; `elevation` is the threshold's where that one is displaced."""
    return end.get('endElevation', end['elevation'])


RIDGE = {('LTBV', '24')}   # a ridge right before this runway end: the cut opens to the sides like a valley, without walls


def grade_airport(grid, h, field):
    """Grade the ground under all runways and join it to the local DEM.

    Use each surveyed slope directly on the paved surface, interpolate the spaces
    between strips and fade into the terrain at the edge. Keep the approach area
    clear of spurious DSM spikes, without flattening the surrounding mountain ranges.
    """
    a, x, z = local_patch(grid, h, field['center']['x'], field['center']['z'], 8350)
    target = np.zeros_like(a)
    weights = np.zeros_like(a)
    maxblend = np.zeros_like(a)
    limit = a.copy()
    for rw in field['runways']:
        p, q = rw['ends']
        dx, dz = (q['x']-p['x'])/rw['length'], (q['z']-p['z'])/rw['length']
        f = dx*(x-p['x']) + dz*(z-p['z'])
        lateral = np.abs(dz*(x-p['x']) - dx*(z-p['z']))
        outside = np.maximum(-f, f-rw['length'])
        longitudinal = np.maximum(outside, 0)
        level = pavement(p) + (pavement(q)-pavement(p))*np.clip(f/rw['length'], 0, 1)
        for at, step in rw.get('bends', ()):      # meets the runway it crosses, whose surveyed ends say another height
            level = level + step*blend(1-np.abs(f-at)/450)
        d = np.hypot(np.maximum(0, lateral-rw['width']/2-42), np.maximum(0, longitudinal-115))
        w = np.power(1 + d/11, -4)
        # The near edge of a neighbouring parallel runway must not alter this one.
        target += level*w
        weights += w
        maxblend = np.maximum(maxblend, blend(1 - d/455))
        clearance = (blend((longitudinal-100)/220) * blend((5300-longitudinal)/350) *
                     blend((250 + .15*longitudinal - lateral)/130))
        cap = level + np.maximum(0, longitudinal-50)*.021
        above = np.maximum(a-cap, 0)
        # further out only what the surface model puts on the ground goes (woods, roofs): a real hill stays where it is
        spike = np.maximum(blend((1300-longitudinal)/600), blend((40-above)/25))
        for end, before in ((p, f < 0), (q, f > rw['length'])):
            if any((m['icao'], end['ident']) in RIDGE for m in field.get('members', [field])):
                above = np.maximum(above-before*(np.maximum(0, lateral-rw['width']/2-80)*.25+np.maximum(0, longitudinal-700)*.1), 0)
        limit = np.minimum(limit, a - above*clearance*spike)
    members = field.get('members', [field])       # (neighbouring fields are graded together: cells.py joined)
    for f in members:
        for sl, level, d, reach in even_ground(PADS.get(f['icao']), x-f['center']['x'], z-f['center']['z']):
            near = blend(1-d/reach)
            w = np.power(1+d/11, -4)*near
            target[sl] += level*w
            weights[sl] += w
            maxblend[sl] = np.maximum(maxblend[sl], near)
    a[:] = limit + (target/weights-limit)*maxblend
    # Optional game-space pads for hand-authored flat surfaces. A coarse
    # draped triangle cannot follow a hump between two terrain vertices.
    for f in members:
        u, v = x-f['center']['x'], z-f['center']['z']
        for x0, z0, x1, z1 in f.get('platforms', ()) if f['icao'] not in PADS else ():
            edge = np.maximum(np.maximum(x0-u, u-x1), np.maximum(z0-v, v-z1))
            a += (f['elevation']-a)*blend(1-edge/130)


def smooth_cities(grid, h):
    # Remove isolated roof spikes in the surface model. Preserve sharp escarpments
    # outside the urban core and the stepped relief of İzmir's coastal districts.
    if grid.id == 'ank':
        centres = [(32.849, 39.925, 15200), (33.0, 40.12, 5100)]
    else:
        centres = [(27.144, 38.43, 12900), (27.145, 38.29, 4300)]
    for lon, lat, r in centres:
        cx, cz = local(lon, lat)
        a, x, z = local_patch(grid, h, cx, cz, r+100)
        bias = nd.grey_opening(a, size=15, mode='nearest')
        low = nd.gaussian_filter(.83*bias + .17*a, 3.4)
        fade = blend((r-np.hypot(x-cx, z-cz))/1700)
        a += (low-a)*fade
    for field in FIELDS:
        if grid.contains(field['center']['x'], field['center']['z'], 0):
            grade_airport(grid, h, field)
    # Level just the architectural platforms. The custom models include retaining walls.
    for lon, lat, r in [(32.8380, 39.9256, 119), (32.8607, 39.9168, 76), (27.12871, 38.41888, 26)]:
        cx, cz = local(lon, lat)
        if grid.contains(cx, cz, 0):
            a, x, z = local_patch(grid, h, cx, cz, r+85)
            d = np.hypot(x-cx, z-cz)
            level = np.median(a[d < r])
            a += (level-a)*blend((r+66-d)/65)


def dem(grid):
    h = grid.create('height')
    for key, values, good in pieces(grid, 'dem'):
        h[key][good] = values[0][good]
    if grid != BASE:
        smooth_cities(grid, h)
        # Blend to the parent in the last kilometre at the edge of the high-resolution grid.
        parent = BASE.array('height')
        x, z = BASE.coord(grid.x, grid.z, True)
        step = BASE.dem//grid.dem
        for sl in (np.s_[:129, :], np.s_[-129:, :], np.s_[129:-129, :129], np.s_[129:-129, -129:]):
            i, j = np.ogrid[:len(h), :len(h)]
            i, j = i[sl[0]], j[:, sl[1]]
            fade = blend(1-np.minimum(np.minimum(i, len(h)-1-i), np.minimum(j, len(h)-1-j))/128)
            src = nd.map_coordinates(parent, np.broadcast_arrays(z+i/step, x+j/step), order=1)
            h[sl] += (src-h[sl])*fade
    h.flush()
    print(grid.id, 'terrain', h.shape, round(float(np.max(h)), 1), 'm max', flush=True)


def colour_lut():
    tone = np.interp(np.arange(256), [0, 60, 77, 85, 106, 134, 171, 215, 255],
                     [0, 43, 65, 81, 112, 140, 176, 216, 255]).astype('float32')
    lut = np.minimum(1, np.arange(65536, dtype='float32') * .000219)
    lut = np.where(lut < .0031308, lut*12.92, 1.055*lut**(1/2.4)-.055)*255
    return tone, lut


def grade_colour(bands, tone, lut):
    colour = lut[bands[:3]]
    lum = (.2126*colour[0] + .7152*colour[1] + .0722*colour[2])
    new = tone[np.minimum(255, np.rint(lum).astype('int32'))]
    colour = new + (colour*(new/np.maximum(1, lum))-new)*.9
    return np.moveaxis(np.clip(colour+.5, 0, 255).astype('uint8'), 0, -1)


def satellite(grid):
    # The regional and city mosaics use a gentle sRGB tone curve based on İstanbul's
    # grade. The annual composites in the dry interior have more exposed pale soil.
    c = grid.create('rgb')
    veg = grid.create('veg') if grid != BASE else None
    h = grid.array('height')
    ratio = grid.dem//grid.pixel
    tone, lut = colour_lut()
    for (sy, sx), bands, mask in pieces(grid, 'rgb'):
        for start in range(0, len(mask), 384):
            sl = slice(start, start+384)
            rows = slice(start+sy.start, min(sy.stop, start+384+sy.start))
            red, green, blue, nir = (band[sl].astype('float32') for band in bands)
            valid = mask[sl] & ((red+green+blue+nir)>0)
            rgb = grade_colour(bands[:, sl], tone, lut)
            # Infrared reflectance separates still water and shadowed slopes. Exclude
            # steep terrain and pale rooftops, keep reservoirs at the DEM's own level.
            z = np.arange(rows.start, rows.stop) // ratio
            x = np.arange(sx.start, sx.stop) // ratio
            elev = h[np.ix_(z, x)]
            wet = ((green > nir*.95) & (nir < 640) & (green < 1250)) | ((elev <= .01) & (nir < 780))
            c[rows, sx, :3][valid] = rgb[valid]
            c[rows, sx, 3][valid] = (~wet[valid])*255
            if veg is not None:
                ndvi = (nir-red)/np.maximum(1, nir+red)
                veg[rows, sx][valid] = np.clip(ndvi[valid]*255, 0, 255).astype('uint8')
    c.flush()
    if veg is not None:
        veg.flush()
    print(grid.id, 'imagery', c.shape, flush=True)


def water(grid):
    h = grid.array('height', 'r+')
    c = grid.array('rgb', 'r+')
    wet = grid.create('water')
    ratio = grid.dem // grid.pixel
    for first in range(0, len(h)-1, 196):
        stop = min(len(h)-1, first+196)
        rows = slice(first, stop)
        a = c[first*ratio:stop*ratio, :, 3]
        w = a[::ratio, ::ratio] == 0
        missing = (h[rows, :-1] > 1) & (c[first*ratio:stop*ratio:ratio, ::ratio, :3].sum(axis=2) == 0)
        w[missing] = False
        wet[rows, :-1] = w
        hh = h[rows, :-1]
        hh[w & (hh < 7)] = 0
    wet[-1, :] = wet[-2, :]
    wet[:, -1] = wet[:, -2]
    if grid.id == 'izm':
        coast(grid, c, wet, h)
    print(grid.id, 'water', round(float(wet.mean())*100, 2), '%', flush=True)


def coast(grid, c, wet, h):
    """Use the OSM İzmir shoreline at quay walls, piers and peninsulas.

    Geometries intersecting the survey boundary can be incomplete. A connected
    marine polygon must contain the bay centre and cover only the expected fraction
    of this local box before it may override the spectral water mask.
    """
    from osm import read
    from shapely import LineString, Point, polygonize, union_all, box, get_parts
    from rasterio.features import rasterize
    lines = []
    for _, tags, pts in read('izm'):
        if tags.get('natural') == 'coastline':
            lines.append(LineString([local(*p) for p in pts]))
    x, z = local(27.105, 38.444)
    area = box(x-15500, z-10700, x+10000, z+8100)
    boundary = union_all([line.intersection(area) for line in lines] + [area.boundary])
    islands = get_parts(polygonize(get_parts(boundary)))
    sea = next((poly for poly in islands if poly.contains(Point(x, z))), None)
    if sea is None or not .09 < sea.area/area.area < .48:
        raise ValueError('Check the survey coastline before publishing İzmir')
    # Outside of the sea polygon retain the original inland water bodies.
    x0, z0, x1, z1 = area.bounds
    i, j = grid.coord(x0, z0)
    u, v = grid.coord(x1, z1)
    region = np.s_[j:v, i:u]
    for vertices in [False, True]:
        b = grid.dem/2 if vertices else 0
        tr = Affine(grid.pixel, 0, grid.x + grid.pixel*i - b, 0, grid.pixel, grid.z + grid.pixel*j - b)
        sea_mask = rasterize([(sea, 1)], out_shape=(v-j, u-i), transform=tr).astype(bool)
        band = nd.binary_dilation(sea_mask, iterations=8)
        if vertices:
            wet[region][band] = sea_mask[band]
            hh = h[region]
            hh[sea_mask] = 0
            # Fade elevation into the quay to avoid a vertical DSM lip in the water.
            fringe = band & ~sea_mask
            hh[fringe] = np.maximum(.65, np.minimum(hh[fringe], 1+nd.distance_transform_edt(~sea_mask)[fringe]*2))
        else:
            c[region][:, :, 3][band] = (~sea_mask[band])*255


def main():
    args = argparse.ArgumentParser()
    args.add_argument('stage', choices=['dem', 'satellite', 'water', 'all'], nargs='?', default='all')
    args.add_argument('--grid', choices=['base', 'ank', 'izm', 'all'], default='all')
    options = args.parse_args()
    for grid in [BASE, *INSETS]:
        if options.grid in (grid.id, 'all'):
            for stage in (dem, satellite, water):
                if options.stage in (stage.__name__, 'all'):
                    stage(grid)


if __name__ == '__main__':
    main()
