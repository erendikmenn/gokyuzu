"""Small, fully offline PBF fixtures. Full archive audit runs separately."""
import gzip
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from survey_index import build as assemble
try:
    import footprint_infill as fi
except ModuleNotFoundError as exc:
    if exc.name not in ('numpy','orjson','mapbox_vector_tile','shapely'):
        raise
    fi=None


def square(x,y,w=20):
    return [(x,y),(x+w,y),(x+w,y+w),(x,y+w)]


@unittest.skipUnless(fi,'Requires the offline build environment')
class Infill(unittest.TestCase):
    def test_owner(self):
        q = 360/(fi.N*fi.EXTENT)
        ring = [(x*q,y*q) for x,y in square(-10,-10)]
        k,p = fi.project(ring+[ring[0]])
        self.assertEqual(k,'8192-8192')
        self.assertEqual(sorted(p),sorted(square(-10,-10)))
        self.assertIsNone(fi.project(ring))
        self.assertIsNone(fi.project([(1,1)]*4))
        self.assertIsNone(fi.project([(-179,1),(179,1),(179,2),(-179,1)]))

    def test_survey_priority(self):
        t=fi.vt.tile()
        old=t.layers.add(name='building',version=2,extent=4096)
        fi.encode(old,[[900,15,square(500,500)]])
        old.features[0].id=2003
        for name,x in [('water',800),('aeroway',910),('landcover',1200)]:
            layer=t.layers.add(name=name,version=2,extent=4096)
            fi.encode(layer,[[900,0,square(x,500,80)]])
            layer.keys[0]='class'
            layer.values[0].string_value={'water':'river','aeroway':'apron','landcover':'wood'}[name]
        road=t.layers.add(name='transportation',version=2,extent=4096)
        road.keys.append('class')
        road.values.add(string_value='motorway')
        road.features.add(type=2,tags=[0,0],geometry=[9,200,1600,10,1200,0])
        raw=gzip.compress(t.SerializeToString())
        records=[[900,0,square(x,500)] for x in (496,520,801,918,1191)]
        records.extend([[700,0,square(180,800)],[930,14,square(1800,500)],
                        [820,0,square(1803,500)],[950,0,square(2100,500)],
                        [760,0,square(2400,500)],[900,0,square(1350,500,3)]])
        out,stats=fi.supplement(raw,'8192-8192',records.copy())
        self.assertEqual(stats['conflict'],6)
        self.assertEqual(stats['duplicate'],1)
        self.assertEqual(stats['invalidArea'],1)
        self.assertEqual(stats['added'],3)
        new=fi.vt.tile.FromString(gzip.decompress(out))
        self.assertEqual(new.layers[0].features[0],old.features[0])
        self.assertEqual(list(new.layers)[1:],list(t.layers)[1:])
        codec=fi.TileData(gzip.decompress(out))
        coords=[]
        for f in new.layers[0].features[1:]:
            geom=codec.parse_geometry(f.geometry,3,4096,True,None)
            for p in fi.geo.get_parts(fi.geo.geometry.shape(geom)):
                self.assertTrue(p.is_valid)
                self.assertEqual(p.area,400)
                coords.append(p.bounds[0])
        self.assertEqual(sorted(coords),[1800,2100,2400])
        self.assertEqual(out,fi.supplement(raw,'8192-8192',list(reversed(records)))[0])
        self.assertIsNone(fi.supplement(out,'8192-8192',records.copy())[0])

    def test_first_building_layer(self):
        raw=gzip.compress(fi.vt.tile().SerializeToString())
        rows=[[810,0,square(i*24,100)] for i in range(160)]
        out,stats=fi.supplement(raw,'8192-8192',rows,149)
        t=fi.vt.tile.FromString(gzip.decompress(out))
        self.assertEqual(stats['added'],149)
        self.assertEqual(stats['thinned'],11)
        self.assertEqual(len(t.layers[0].features),2)
        self.assertEqual(t.layers[0].name,'building')


class Replacements(unittest.TestCase):
    def test_exact_previous_range_required(self):
        with tempfile.TemporaryDirectory() as root:
            d=Path(root)
            def part(data):
                h=hashlib.sha256(data).hexdigest()[:24]
                (d/(h+'.bin')).write_bytes(data)
                return [h,0,len(data)]
            before,after=part(b'regular'),part(b'supplement')
            a,b='osm/2-1','osm/1-2'
            (d/'base.json').write_text(json.dumps({a:before}))
            (d/'pages.json').write_text(json.dumps({b:before}))
            patch=d/'merge.json'
            def run(changes):
                patch.write_text(json.dumps(changes))
                return assemble(d/'base.json',[d/'pages.json'],d/'out',[patch])
            manifest=run({a:[before,after],b:[before,after]})
            self.assertEqual(manifest['improved'],2)
            self.assertEqual(json.loads((d/'out/map.json').read_text())[a],after)
            self.assertEqual(manifest['regionBytes'],len(b'supplement'))
            for item in [{a:[after,after]},{b:[before,[after[0],4,7]]},
                         {'osm/7-5':[before,after]}, {'h52/2-1':[before,after]}]:
                with self.assertRaises(ValueError): run(item)
            self.assertEqual(json.loads((d/'base.json').read_text())[a],before)


if __name__=='__main__':
    unittest.main()
