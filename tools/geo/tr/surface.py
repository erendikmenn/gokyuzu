"""Local one-metre footprint, street, park and rail masks. OSM via osm.py.

These masks stay in the build cache. Satellite detail and vegetation use the
same map, so trees and the shadows of buildings respect streets and rail lines.
"""
from collections import defaultdict, Counter
import math

from PIL import Image, ImageDraw

from common import CACHE, local
from rasters import INSETS
from osm import read

TILE = 2048
MARGIN = 24
FOREST, PARK, ORCHARD, SPORT, PLAZA = 1, 2, 3, 4, 5
PATH, SERVICE, STREET, ROAD, EXPRESS, RAIL, SHOULDER, STRIPE, BLOCK, ROOF = range(6, 16)
ROAD_WIDTH = {
    'motorway': (EXPRESS, 13), 'trunk': (EXPRESS, 12), 'primary': (ROAD, 11), 'secondary': (ROAD, 9),
    'tertiary': (ROAD, 8), 'residential': (STREET, 6), 'living_street': (STREET, 5),
    'unclassified': (STREET, 6), 'service': (SERVICE, 4), 'pedestrian': (PATH, 4),
    'footway': (PATH, 2), 'cycleway': (PATH, 2), 'track': (PATH, 3), 'path': (PATH, 1)
}


def kind(t, polygon):
    if t.get('tunnel') in ('yes', 'building_passage', 'culvert'):
        return None
    if polygon:
        if t.get('building', 'no') not in ('no', 'construction', 'ruins', 'greenhouse'):
            return ROOF, 0
        if t.get('landuse') == 'forest' or t.get('natural') == 'wood':
            return FOREST, 0
        if t.get('leisure') in ('park', 'garden', 'recreation_ground') or t.get('landuse') in ('grass', 'meadow'):
            return PARK, 0
        if t.get('landuse') in ('orchard', 'vineyard'):
            return ORCHARD, 0
        if t.get('leisure') == 'pitch':
            return SPORT, 0
        if t.get('amenity') == 'parking':
            return PLAZA, 0
    road = t.get('highway')
    if road in ROAD_WIDTH:
        label, width = ROAD_WIDTH[road]
        lanes = t.get('lanes', '')
        if lanes.isdigit() and 2 <= int(lanes) <= 6:
            width = max(width, int(lanes)*3)
        return label, width
    if road and road.endswith('_link'):
        return ROAD, 6
    if t.get('railway') in ('rail', 'tram', 'light_rail'):
        return RAIL, 4
    return None


def tile_name(i, j):
    return CACHE/'surface'/f'{i}_{j}.png'


def bake(g):
    chunks = defaultdict(list)
    counts = Counter()
    for _, tags, points in read(g.id):
        draw = kind(tags, points[0] == points[-1] and len(points) >= 4)
        if draw is None:
            continue
        label, width = draw
        counts[label] += 1
        poly = [local(*p) for p in points]
        x, z = zip(*poly)
        p = MARGIN
        for j in range(math.floor((min(z)-p)/TILE), 1+math.floor((max(z)+p)/TILE)):
            for i in range(math.floor((min(x)-p)/TILE), 1+math.floor((max(x)+p)/TILE)):
                if not g.contains(i*TILE, j*TILE, TILE):
                    continue
                chunks[i, j].append((label, width, poly))
    print(g.id, len(chunks), 'surface sectors', dict(counts), flush=True)
    for (i, j), shapes in sorted(chunks.items()):
        img = Image.new('L', (TILE+2*MARGIN, TILE+2*MARGIN))
        p = ImageDraw.Draw(img)
        groups = defaultdict(list)
        for label, width, poly in shapes:
            groups[label].append((width, [(round(x)-i*TILE+MARGIN, round(z)-j*TILE+MARGIN) for x, z in poly]))
        for label in (FOREST, ORCHARD, PARK, SPORT, PLAZA):
            for _, path in groups[label]:
                p.polygon(path, fill=label)
        for _, path in groups[ROOF]:
            p.line(path, fill=BLOCK, width=5, joint='curve')
        for label in (PATH, SERVICE, STREET, ROAD, EXPRESS, RAIL):
            if label >= STREET:
                for width, path in groups[label]:
                    p.line(path, fill=SHOULDER, width=width+3, joint='curve')
            for width, path in groups[label]:
                p.line(path, fill=label, width=width, joint='curve')
            if label in (EXPRESS, RAIL):
                for width, path in groups[label]:
                    p.line(path, fill=STRIPE, width=1, joint='curve')
        for _, path in groups[ROOF]:
            p.polygon(path, fill=ROOF)
        img = img.crop((MARGIN, MARGIN, TILE+MARGIN, TILE+MARGIN))
        img.save(tile_name(i, j), compress_level=1)


def main():
    (CACHE/'surface').mkdir(exist_ok=True, parents=True)
    for g in INSETS:
        bake(g)


if __name__ == '__main__':
    main()
