import json
from pathlib import Path
import tempfile
import unittest

from skyline_index import replace, unpack
from survey_index import pack

A, B, C = 'a'*24, 'b'*24, 'c'*24


class SkylineIndex(unittest.TestCase):
    def test_round_trip(self):
        rows = {'osm/16383-7': [A, 3, 4], 's2/20/7199/3599.webp': [B, 0, 9], 'h52/359-179': [A, 0, 1], 'skyline52/2047-2047': [C, 5, 5]}
        self.assertEqual(unpack(pack(rows)), rows)

    def test_every_page_is_replaced_or_removed(self):
        with tempfile.TemporaryDirectory() as root:
            p = Path(root)
            survey = {'osm/1-2': [A, 0, 9], 'skyline52/1-1': [A, 9, 9], 'skyline52/2-2': [A, 18, 9]}
            (p/(B+'.bin')).write_bytes(b'pad'+pack(survey))
            served = {'osm/5-5': [A, 0, 9], 'skyline52/3-3': [A, 27, 9], 'survey52': [B, 3, len(pack(survey))]}
            (p/'map.json').write_text(json.dumps(served))
            pages = {'skyline52/1-1': [C, 0, 5], 'skyline52/3-3': [C, 5, 5], 'skyline52/4-4': [C, 10, 5]}
            (p/'pages.json').write_text(json.dumps(pages))
            for removed, rebuild in (([], True), (['skyline52/2-2'], False)):
                (p/'source.json').write_text(json.dumps({'removed': removed, 'rebuild': rebuild}))
                with self.assertRaises(ValueError):
                    replace(p/'map.json', p, p, p/'out')
            (p/'source.json').write_text(json.dumps({'removed': ['skyline52/2-2'], 'rebuild': True}))
            with self.assertRaisesRegex(ValueError, 'outside the archive'):
                replace(p/'map.json', p, p, p)
            self.assertEqual(replace(p/'map.json', p, p, p/'out')['removed'], 1)
            index = json.loads((p/'out/map.json').read_bytes())
            self.assertEqual(index.keys(), {'osm/5-5', 'survey52'})
            blob = (p/'out'/(index['survey52'][0]+'.bin')).read_bytes()
            self.assertEqual(unpack(blob), {'osm/1-2': [A, 0, 9], **pages})
            self.assertEqual(json.loads((p/'map.json').read_bytes()), served)


if __name__ == '__main__':
    unittest.main()
