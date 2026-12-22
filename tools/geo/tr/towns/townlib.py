"""Paths and the town list of the city layer outside İstanbul (tools/geo/tr/towns/README.md)."""
import json
import math
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(p) for p in (HERE.parent, HERE.parents[1]) if str(p) not in sys.path]
os.environ.setdefault('GEO_REGION', 'tr')
import common as tr  # noqa: E402  (tools/geo/tr/common.py: the grid)

local, geographic, dump = tr.local, tr.geographic, tr.dump
ROOT, DATA, OUT = tr.ROOT, tr.DATA, tr.OUT
CACHE = tr.CACHE / 'towns'                       # private build files (gitignored)
TOWNS = {t['id']: t for t in json.loads((DATA / 'towns.json').read_text(encoding='utf8'))['towns']}


def istanbul(x, z):
    """Ground whose tiles the game takes from assets/ist (assetsAt in src/maps/tr-grid.js): nothing of ours belongs there."""
    return -63488 <= x < 67584 and -73728 <= z < 57344


def reach(town):
    """The survey reaches a little further than the buildings, so that edges know their neighbours and roads."""
    return town.get('reach', town['radius'] + 700)


def degrees(town):
    """(south, west, north, east) of the survey square around a town."""
    dlat = reach(town) / 110900
    dlon = dlat / math.cos(math.radians(town['lat']))
    return town['lat'] - dlat, town['lon'] - dlon, town['lat'] + dlat, town['lon'] + dlon
