"""Bake a north-up airport texture on demand. Run from the repo root with -B."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
import warnings

import numpy as np
import rasterio as rio
from rasterio.io import MemoryFile

ROOT = Path('.cache/ortho')
SIZE = 2048
LIMIT = 18_000_000
USGS = 'https://imagery.nationalmap.gov/arcgis/rest/'
# WGS84 geodesic offsets of 2 km from each centre, in west/south/east/north order.
BOUNDS = {
    'aletsch': (8.099927474, 46.520008184, 8.152072526, 46.55599176),
    'ksfo': (-122.397653924, 37.600980214, -122.352346076, 37.637019731),
    'lszh': (8.522476081, 47.440011088, 8.575523919, 47.475988856),
}
CREDITS = {
    'aletsch': 'SWISSIMAGE, Federal Office of Topography swisstopo',
    'ksfo': ('USDA NAIP. Map services and data available from U.S. Geological Survey, '
             'National Geospatial Program.'),
    'lszh': 'SWISSIMAGE, Federal Office of Topography swisstopo',
}


def bbox(site):
    return ','.join(f'{value:.9f}' for value in BOUNDS[site])


def source(site):
    if site == 'ksfo':
        # Geographic pixels are not square in degrees. Prevent ArcGIS from padding.
        return USGS + 'services/USGSNAIPImagery/ImageServer/exportImage?' + urlencode(dict(
            bbox=bbox(site), bboxSR=4326, imageSR=4326, size=f'{SIZE},{SIZE}',
            adjustAspectRatio='false', format='png24', interpolation='RSP_BilinearInterpolation',
            f='json'), safe=',')
    # WMS 1.1.1 uses longitude first for EPSG:4326. Version 1.3.0 reverses it.
    return 'https://wms.geo.admin.ch/?' + urlencode(dict(
        SERVICE='WMS', VERSION='1.1.1', REQUEST='GetMap',
        LAYERS='ch.swisstopo.swissimage-product', STYLES='', SRS='EPSG:4326',
        BBOX=bbox(site), WIDTH=SIZE, HEIGHT=SIZE, FORMAT='image/png'), safe=':,/')


def download(url, limit=LIMIT):
    with urlopen(url, timeout=60) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError('Oversized response')
    return data


def naip_image(meta):
    """Verify the actual export grid before retrieving the temporary USGS image."""
    extent = meta.get('extent', {})
    keys = ('xmin', 'ymin', 'xmax', 'ymax')
    if (extent.get('spatialReference', {}).get('wkid') != 4326
            or meta.get('width') != SIZE or meta.get('height') != SIZE
            or not np.allclose([extent[k] for k in keys], BOUNDS['ksfo'], rtol=0, atol=1e-9)):
        raise ValueError('Unexpected USGS export extent')
    url = meta.get('href', '')
    if not url.startswith(USGS + 'directories/imagery_output/') or not url.endswith('.png'):
        raise ValueError('Unexpected USGS image URL')
    return url


def texture(site, data):
    """Check coverage before discarding alpha and keep the bounds inside the PNG."""
    if not data.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError('Expected a PNG from the imagery service')
    with warnings.catch_warnings(), MemoryFile(data) as src, MemoryFile() as dst:
        warnings.simplefilter('ignore', rio.errors.NotGeoreferencedWarning)
        with src.open(driver='PNG') as image:
            if (image.shape != (SIZE, SIZE) or image.count not in (3, 4)
                    or image.dtypes[0] != 'uint8'):
                raise ValueError('Unexpected imagery dimensions or format')
            if image.dataset_mask().min() != 255:
                raise ValueError('Incomplete imagery coverage')
            rgb = image.read([1, 2, 3])
        if np.ptp(rgb[0]) == 0:
            raise ValueError('Empty image')
        with dst.open(driver='PNG', width=SIZE, height=SIZE, count=3, dtype='uint8',
                      DESCRIPTION=f'{site.upper()} EPSG:4326 W,S,E,N {bbox(site)}',
                      COPYRIGHT=CREDITS[site]) as out:
            out.write(rgb)
        return dst.read()


def bake(site):
    url = source(site)
    path = ROOT/f'{site}.png'
    if any(p.is_symlink() for p in (ROOT.parent, ROOT, path)):
        raise ValueError('Refusing to write through a symlink')
    if site == 'ksfo':
        url = naip_image(json.loads(download(url, 64_000)))
    result = texture(site, download(url))
    ROOT.mkdir(parents=True, exist_ok=True)
    path.write_bytes(result)
    print(path, 'EPSG:4326', bbox(site), CREDITS[site])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site', type=str.lower, choices=BOUNDS)
    bake(parser.parse_args().site)
