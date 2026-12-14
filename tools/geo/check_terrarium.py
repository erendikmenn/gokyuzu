"""Compare Istanbul runway elevations in the game with an independent terrain raster.

Run from the repository root with the geo Python environment. Read-only QA. Never
use a bare terrain raster to overwrite the graded airfield in the flight model.
Source: https://registry.opendata.aws/terrain-tiles/ (Mapzen Terrain Tiles)
Attribution: https://github.com/tilezen/joerd/blob/master/docs/attribution.md
Encoding: https://github.com/tilezen/joerd/blob/master/docs/formats.md
"""
import datetime
import io
import json
import math
import os
from functools import lru_cache
from pathlib import Path

import requests
from PIL import Image

os.environ['GEO_REGION'] = 'ist'
from geo import DATA_DIR, local_to_lonlat  # noqa: E402
from terrain_hz_sampler import HzDem  # noqa: E402

ZOOM = 12


@lru_cache(maxsize=32)
def tile(tx, ty):
    url = f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{ZOOM}/{tx}/{ty}.png'
    response = requests.get(url, timeout=15)
    response.raise_for_status()
    with Image.open(io.BytesIO(response.content)) as image:
        if image.size != (256, 256) or image.mode not in ('RGB', 'RGBA'):
            raise ValueError(f'unexpected Terrarium tile {url}')
        return image.copy()


def sample(lon, lat):
    n = 256 * (1 << ZOOM)
    x = math.floor((lon + 180) / 360 * n)
    y = math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * n / 2)
    red, green, blue = tile(x // 256, y // 256).getpixel((x % 256, y % 256))[:3]
    return red * 256 + green + blue / 256 - 32768


def main():
    airports = json.loads((Path(DATA_DIR) / 'runways.json').read_text())['airports']
    terrain = HzDem()
    terrain.max_level = max(node[0] for node in terrain.idx['nodes'])
    print('Terrain Tiles on AWS', datetime.date.today(), 'https://registry.opendata.aws/terrain-tiles/')
    print('airport end   published_m   game_m   terrarium_m   game_delta_m   terrarium_delta_m')
    rows = []
    for airport in airports:
        for runway in airport['runways']:
            for end in runway['ends']:
                x, z, ref = end['x'], end['z'], end['elevation']
                raw = sample(*local_to_lonlat(x, z))
                game = terrain.local(x, z)
                rows.append((abs(game-ref), abs(raw-ref)))
                print(f"{airport['icao']:7} {end['ident']:4} {ref:12.1f} {game:8.1f} {raw:13.1f} "
                      f"{game-ref:14.1f} {raw-ref:19.1f}")
    for name, errors in zip(('game', 'terrarium'), zip(*rows)):
        print(f'{name}: {len(errors)} ends, mean absolute difference {sum(errors)/len(errors):.2f} m, '
              f'max {max(errors):.2f} m')


if __name__ == '__main__':
    main()
