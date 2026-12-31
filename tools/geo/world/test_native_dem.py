import gzip
import struct
import unittest
import numpy as np
import native_dem as dem
from resident import survey_pages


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


if __name__=='__main__':
    unittest.main()
