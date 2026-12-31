import contextlib
import gzip
import io
import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
import numpy as np
import native_dem as dem
from resident import survey_pages
import survey_index


class SurveyDEM(unittest.TestCase):
    def test_delta(self):
        a = np.zeros((1200,1200), np.float32)
        a[:2,100:300] = -450
        a[100:700,700:900] = 8849
        a[600:610,30:110] = 1.07
        packed = dem.encode(a)
        raw = np.frombuffer(gzip.decompress(packed),'u1').astype('i4').reshape(2,-1)
        u = raw[0]+(raw[1]<<8)
        d = ((u>>1)^-(u&1)).reshape(1200,1200)
        b = d.cumsum(1).cumsum(0).astype('i2')*.5
        self.assertEqual(b[0,200], -450)
        self.assertEqual(b[110,800], 8849)
        self.assertEqual(b[605,40], 1.)
        self.assertEqual(float(b[0,1000]),0)
        self.assertLess(len(packed),30000)
        with self.assertRaises(ValueError):
            dem.encode(a[:100,:100])

    def test_plan(self):
        self.assertEqual(dem.source_name(180,89),'Copernicus_DSM_COG_30_N00_00_E000_00_DEM')
        self.assertEqual(dem.source_name(0,90),'Copernicus_DSM_COG_30_S01_00_W180_00_DEM')
        sites = [dict(lon=180,lat=0),dict(lon=-180,lat=0),dict(lon=0,lat=.5)]*2
        published={dem.source_name(0,90),dem.source_name(180,89)}
        self.assertEqual(list(dem.plan(sites,published,{})),[(0,90),(180,89)])
        self.assertEqual(list(dem.plan(sites,published,{'v1/dem/0/90.gz':1})),[(180,89)])
        self.assertEqual(list(dem.plan(sites,set(),{})),[])

    def test_survey_keys(self):
        codes=[7<<14|9, 5<<29|0<<14|90, 5<<29|359<<14|3, 6<<29|2<<14|2]
        deltas=[b-a for a,b in zip([0]+codes,codes)]
        data=struct.pack('<4sII',b'IWS2',4,1)+bytes(12)+struct.pack('<16I',*deltas,*[0]*8,*[1]*4)
        self.assertEqual(survey_pages(data),{'osm/7-9'})
        self.assertEqual(survey_pages(data,5,'h52'),{'h52/0-90','h52/359-3'})

    def test_main_skips_pages_behind_survey52(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'map').mkdir()
            data=survey_index.pack({'h52/190-40':['a'*24,0,9],'osm/191-40':['a'*24,0,9]})
            (root/'map/s.bin').write_bytes(data)
            (root/'sites.json').write_text(json.dumps([{'lon':10.5+i,'lat':49.5} for i in range(4)]))
            (root/'tiles.txt').write_text('\n'.join(dem.source_name(190+i,40) for i in range(4)))
            index,asked={'v1/dem/192/40.gz':['b'*24,0,9]},[]
            def fetch(x,y):
                asked.append((x,y))
                return b'x',1
            def run(out,*more):
                (root/'map.json').write_text(json.dumps(index))
                args=['native_dem.py',str(root/out),str(root/'sites.json'),'--index',str(root/'map.json'),
                      '--tiles',str(root/'tiles.txt'),'--free-gib','0',*more]
                with patch.object(sys,'argv',args),patch.object(dem,'fetch',fetch),patch('time.sleep'), \
                        contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
                    dem.main()
            run('old')   # No survey52: no --archive needed.
            self.assertEqual(sorted(asked),[(190,40),(191,40),(193,40)])
            index['survey52']=['s',0,len(data)]
            asked.clear()
            with self.assertRaises(SystemExit):
                run('new')
            self.assertFalse((root/'new').exists())
            run('new','--archive',str(root))
            self.assertEqual(sorted(asked),[(191,40),(193,40)])


if __name__=='__main__':
    unittest.main()
