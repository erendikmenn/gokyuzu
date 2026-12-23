"""Offline bake helpers for the regional map. Do not reproject at a UTM zone crossing."""
import json
import os
from pathlib import Path

from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / 'data/tr'
CACHE = Path(os.environ.get('TR_CACHE', DATA / '_cache'))
OUT = ROOT / 'assets/tr'
# The field table, or a draft of it while the airfields are being surveyed.
RUNWAYS = Path(os.environ.get('TR_RUNWAYS', DATA / 'runways.json'))
REGION = json.loads((DATA / 'region.json').read_text(encoding='utf8'))
E0, N0 = REGION['originUTM']
CRS = REGION['crs']
FWD = Transformer.from_crs('EPSG:4326', CRS, always_xy=True)
INV = Transformer.from_crs(CRS, 'EPSG:4326', always_xy=True)

# Levels are counted from the square that once was the root (level 0, three cities): files, pipelines and the İstanbul
# subtree (3, 2, 2) keep the numbers they were published with. The country's root is level -1: twice the edge, the same
# north-west corner. Only the running game counts from the root (its level = this one + 1).
SIZE = 1048576
X0, Z0 = -325632, -335872
IST = (3, 2, 2)
ROOT_LEVEL = -1
ROOT_SIZE = SIZE * 2


def tile_size(level):
    return ROOT_SIZE >> (level - ROOT_LEVEL)


def bounds(level, i, j):
    side = tile_size(level)
    return X0 + i*side, Z0 + j*side, side


def local(lon, lat):
    e, n = FWD.transform(lon, lat)
    return e - E0, N0 - n


def geographic(x, z):
    return INV.transform(x + E0, N0 - z)


# (south, west, north, east). Two local surveys include the cities and approaches,
# also used to trim the full-resolution Copernicus data below the regional layers.
SURVEYS = {
    'ank': (39.755, 32.57, 40.22, 33.14),
    'izm': (38.19, 26.88, 38.63, 27.39)
}


def dump(name, obj):
    name.parent.mkdir(parents=True, exist_ok=True)
    name.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')
