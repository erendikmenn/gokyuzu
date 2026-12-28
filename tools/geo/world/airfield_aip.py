"""The World directory's reviewed runway set for offline coverage planning."""
from functools import lru_cache
import json
from pathlib import Path

from runways import distance


@lru_cache(maxsize=1)
def _table():
    return json.loads((Path(__file__).resolve().parents[3] / 'data/world/airfield-aip.json').read_bytes())


def reviewed_runways(field, revision):
    """Mirror the ownership checks in src/maps/world-airports/turkiye.js."""
    raw = field.get('runways', [])
    if field.get('country') != 'TR' or field.get('type') not in ('large_airport', 'medium_airport', 'small_airport'):
        return raw
    table = _table()
    local = table['airfields'].get(field['id'])
    if (revision != table['revision'] or not local or field.get('sourceId') != local['sourceId']
            or field.get('icao') not in (None, local['icao']) or distance(field, local) > 1000):
        return raw
    return [dict(r, geometry='precise', lengthSource='reported', source=local['source']) for r in local['runways']]
