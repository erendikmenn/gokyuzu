"""Clip the local OSM survey and the four 1° blocks of public terrain inputs.

Keep the fine crops in a separate directory. The base İzmir RGB mosaic is a
different window on two of the same COG files.
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
import os
from pathlib import Path
import sys

import osmium

from sector import WORK, SURVEY, BUILDINGS, RELEASE, settings
from common import ROOT
import download
from osm import TAGS, KEEP

FEATURES = TAGS | {'tourism', 'historic', 'sport', 'place', 'barrier', 'building:use', 'pier', 'beach'}
ALLOW = KEEP | FEATURES | {'roof:material', 'roof:levels', 'roof:height', 'building:material',
                           'religion', 'covered', 'crop', 'trees', 'species', 'parking', 'mooring'}
PUBLIC = {'tourism', 'historic', 'place', 'leisure', 'waterway', 'highway'}
POINTS = {'tree', 'lighthouse', 'tower', 'peak', 'beach', 'cape', 'bay', 'spring', 'islet',
          'neighbourhood', 'suburb', 'town', 'village', 'hamlet', 'place_of_worship'}


def survey():
    src = Path(os.environ.get('TR_PBF', ROOT / 'data/ist/_cache/raw/osm/turkey-latest.osm.pbf'))
    south, west, north, east = SURVEY
    reader = osmium.io.Reader(str(src))
    print('OSM survey', reader.header().get('osmosis_replication_timestamp'), flush=True)
    reader.close()
    stats = Counter()
    fs = WORK / 'coast.jsonl.gz'
    with gzip.open(fs.with_suffix('.part'), 'wt', encoding='utf8', compresslevel=3) as dest:
        def keep(oid, feature, pts):
            t = {k: v for k, v in feature.items() if k in ALLOW}
            if (PUBLIC.intersection(t) or t.get('amenity') == 'place_of_worship' or len(pts) == 1) and 'name' in feature:
                t['name'] = feature['name']
            stats.update(FEATURES.intersection(t))
            dest.write(json.dumps([oid, t, pts], ensure_ascii=False, separators=(',', ':'))+'\n')
        nodes = (osmium.FileProcessor(str(src), osmium.osm.NODE)
                 .with_filter(osmium.filter.KeyFilter('natural', 'man_made', 'place', 'amenity')))
        for node in nodes:
            if not node.location.valid() or not west < node.lon < east or not south < node.lat < north:
                continue
            if any(t.v in POINTS for t in node.tags):
                keep(-node.id, dict(node.tags), [(node.lon, node.lat)])
        ways = (osmium.FileProcessor(str(src)).with_locations()
                .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
                .with_filter(osmium.filter.KeyFilter(*sorted(FEATURES))))
        for way in ways:
            if len(way.nodes) < 2 or not way.nodes[0].location.valid():
                continue
            if not (west <= way.nodes[0].lon <= east and south <= way.nodes[0].lat <= north):
                if way.tags.get('natural') != 'coastline':
                    continue
                if not any(west <= p.lon <= east and south <= p.lat <= north
                           for p in way.nodes if p.location.valid()):
                    continue
            pts = [(p.lon, p.lat) for p in way.nodes if p.location.valid()]
            if len(pts) >= 2:
                keep(way.id, dict(way.tags), pts)
    fs.with_suffix('.part').replace(fs)
    print(dict(stats), flush=True)


def read():
    with gzip.open(WORK / 'coast.jsonl.gz', 'rt', encoding='utf8') as src:
        for line in src:
            yield json.loads(line)


def raster():
    for name in ('dem', 'rgb'):
        (WORK/name).mkdir(exist_ok=True)
    with settings(download, CACHE=WORK, SURVEYS={'coast': SURVEY}), ThreadPoolExecutor(max_workers=3) as pool:
        jobs = [pool.submit(stage, lat, lon) for stage in (download.dem, download.satellite)
                for lat in (37, 38) for lon in (26, 27)]
        for job in jobs:
            job.result()


def footprints():
    os.environ['GEO_REGION'] = 'tr'
    sys.path.insert(0, str(ROOT/'tools/geo'))
    import city_fetch
    # The stock anonymous reader clips by Parquet row-group bounds. Isolating the
    # release avoids carrying any stale empty-group markers into a newer survey.
    with settings(city_fetch, RAW=str(WORK/RELEASE), BBOX=BUILDINGS, OVERTURE_RELEASE=RELEASE):
        city_fetch.fetch_overture(jobs=11)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('stage', choices=['survey', 'raster', 'footprints', 'all'], nargs='?', default='all')
    stage = parser.parse_args().stage
    WORK.mkdir(exist_ok=True, parents=True)
    if stage in ('all', 'survey'):
        survey()
    if stage in ('all', 'raster'):
        raster()
    if stage in ('all', 'footprints'):
        footprints()
