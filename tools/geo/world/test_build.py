"""Small, offline end-to-end fixture for build.py and the browser directory format."""
import csv
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from airports import AIRPORT_COLUMNS
from build import build, tile_id
from runways import RUNWAY_COLUMNS
from test_airports import field
from test_runways import runway


def write(path, columns, records):
    with path.open('w', encoding='utf8', newline='') as stream:
        writer = csv.DictWriter(stream, columns.split())
        writer.writeheader()
        writer.writerows(records)


class BuildTest(unittest.TestCase):
    def test_roundtrip(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp)
            dest = src / 'out'
            write(src / 'airports.csv', AIRPORT_COLUMNS, [
                field(icao_code='ABCD', iata_code='ABC', name='İki, Üç'),
                field('2', 'ABC', longitude_deg='179.99', iso_country='XY', type='heliport'),
                field('3', 'POLE', latitude_deg='90', longitude_deg='-180'),
                field('4', 'GONE', type='closed')])
            write(src / 'runways.csv', RUNWAY_COLUMNS, [runway(), runway(airport_ref='4')])
            result = build(src, dest)
            folder = dest / result['revision']
            manifest = (dest / 'manifest.json').read_bytes()
            index = json.loads(manifest)
            self.assertEqual(index['stats']['airports']['kept'], 3)
            self.assertEqual(index['stats']['runways']['precise'], 1)
            self.assertEqual(index['stats']['runways']['excludedAirport'], 1)
            self.assertEqual(index['provenance']['inputs']['runways.csv']['sha256'],
                             sha256((src / 'runways.csv').read_bytes()).hexdigest())
            self.assertEqual(set(index['countries']), {'TR', 'XY'})
            self.assertEqual(len(index['tiles']), 3)
            self.assertIn('3960', index['tiles'])
            read = lambda path: json.loads((folder / path).read_bytes())
            self.assertEqual(len(read('names.json')), 3)
            codes = [row for row in read('codes/A.json') if row[0] == 'ABC']
            self.assertEqual(len(codes), 2)
            for name, ident, country, key in read('names.json'):
                self.assertIn(key, index['countries'][country])
                f, = read(f'tiles/{key}.json')
                self.assertEqual((f['name'], f['id'], tile_id(f)), (name, ident, key))
            self.assertEqual(build(src, dest), result)
            self.assertEqual((dest / 'manifest.json').read_bytes(), manifest)
            write(src / 'runways.csv', RUNWAY_COLUMNS, [])
            with self.assertRaises(ValueError):
                build(src, dest)
            self.assertEqual((dest / 'manifest.json').read_bytes(), manifest)
