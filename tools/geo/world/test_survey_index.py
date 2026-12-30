import gzip
import hashlib
import json
from pathlib import Path
import struct
import tempfile
import unittest
from survey_index import pack, code, build


class Survey(unittest.TestCase):
    def test_range(self):
        self.assertEqual(code('osm/0-0'), 0)
        self.assertEqual(code('s2/50/17999/8999.webp'), (4 << 29) + (17999 << 14) + 8999)
        self.assertEqual(code('h52/359-179'), (5 << 29) + (359 << 14) + 179)
        for k in ('osm/16384-0', 'osm/123-01', 's2/20/100/3600.webp', 'h52/359-180', 'skyline52/0-2048'):
            with self.assertRaises(ValueError):
                code(k)
        for row in (['00'*12,-1,100], ['00'*12,100,0], ['ab',1,1], ['a'*24,50,24<<20]):
            with self.assertRaises(ValueError):
                pack({'osm/1-1':row})

    def test_encoding(self):
        with tempfile.TemporaryDirectory() as root:
            p = Path(root)
            (p/'base').write_bytes(b'{}')
            raw = b'survey'
            h = hashlib.sha256(raw).hexdigest()[:24]
            (p/(h+'.bin')).write_bytes(raw)
            entries = {'h52/3-1':[h,3,3], 'osm/0-10':[h,0,3]}
            (p/'pages.json').write_text(json.dumps(entries))
            info = build(p/'base',[p/'pages.json'],p/'out')
            blob = (p/'out'/(info['digest']+'.bin')).read_bytes()
            self.assertEqual(pack(dict(reversed(list(entries.items())))),blob)
            self.assertEqual(struct.unpack('<4sII12s8I',gzip.decompress(blob)), (
                b'IWS2',2,1,bytes.fromhex(h),10,code('h52/3-1')-10,0,0,0,3,3,3))
            (p/(h+'.bin')).write_bytes(b'garbage')
            with self.assertRaises(ValueError):
                build(p/'base',[p/'pages.json'],p/'out')


if __name__ == '__main__':
    unittest.main()
