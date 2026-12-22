"""Map experiment (?mapexp=…): test regions of the İstanbul comparison prototype.

Each region is a rectangle in the local frame of data/ist/region.json (x = east, z = -north, origin Galata Kulesi)
covered by one overlay raster at `res` m/px. Prototype only: the real implementation would cut the same layers into
the terrain quadtree's deepest imagery tiles instead of one texture per region.
"""
import json
from pathlib import Path

from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
REGION = json.loads((ROOT / 'data/ist/region.json').read_text())
E0, N0 = REGION['originUTM']
_fwd = Transformer.from_crs(4326, 32635, always_xy=True)
_inv = Transformer.from_crs(32635, 4326, always_xy=True)

OUT = ROOT / 'assets/ist/_exp/overlay'
CACHE = ROOT / '.cache/mapexp'

# name: (x0, z0, size_x, size_z, res)  z0 = north edge (row 0)
REGIONS = {
    # Tarihi Yarımada + Galata/Karaköy/Haliç ağzı + Boğaz to Ortaköy / 15 Temmuz: one 8.2 km square
    'core': (-2048.0, -4096.0, 8192.0, 8192.0, 2.0),
    # LTFM: the runways with their take-off and final approach paths (4 km until 2026-12-22)
    'ltfm': (-25600.0, -28928.0, 8192.0, 8192.0, 2.0),
    # streamed daylight ground (setupLocalGround), one region at a time: the two older airports with their take-off paths, the
    # Bosphorus / Levent / Maslak and Sarıyer / Beykoz / Yavuz Sultan Selim north of the core, Kadıköy and Çamlıca /
    # Ümraniye / Ataşehir east of it, the land walls and Bakırköy
    # side west of it. osm_pbf_regions.py -> build_overlay.py -> pack_local_ground.py
    'ltba': (-17408.0, 2048.0, 8192.0, 8192.0, 2.0),
    'bati': (-9216.0, -1024.0, 8192.0, 8192.0, 2.0),
    'levent': (1024.0, -12288.0, 8192.0, 8192.0, 2.0),
    'kadikoy': (3584.0, 1024.0, 8192.0, 8192.0, 2.0),
    'kuzey': (5120.0, -20480.0, 8192.0, 8192.0, 2.0),
    'anadolu': (8192.0, -5120.0, 8192.0, 8192.0, 2.0),
    'ltfj': (24576.0, 9216.0, 8192.0, 8192.0, 2.0),
    # map v2 sample: Sultanahmet / Ayasofya / Kapalıçarşı edge / Marmara shore, AI ground at 0.5 m
    'v2': (-900.0, 900.0, 2048.0, 2048.0, 0.5),
}


def to_local(lon, lat):
    e, n = _fwd.transform(lon, lat)
    return e - E0, -(n - N0)


def to_lonlat(x, z):
    return _inv.transform(x + E0, N0 - z)


def bbox_lonlat(name, pad=200.0):
    x0, z0, sx, sz, _ = REGIONS[name]
    pts = [to_lonlat(x, z) for x in (x0 - pad, x0 + sx + pad) for z in (z0 - pad, z0 + sz + pad)]
    lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
    return min(lats), min(lons), max(lats), max(lons)   # Overpass order: s, w, n, e
