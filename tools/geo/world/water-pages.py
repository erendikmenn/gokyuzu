"""Natural Earth 1:10m land and lakes. Transparent land, single marine palette.
Painted only where the lowest-resolution NASA colour is used. No change to physics.
Inputs: ne_10m_land.geojson and ne_10m_lakes.geojson in argument 1.
"""
from pathlib import Path
import json,io,sys,runpy
from PIL import Image
import numpy as np
from rasterio.features import rasterize
from rasterio.transform import from_origin
pack=runpy.run_path(str(Path(__file__).with_name('relief-pages.py')))['pack']

def polygons(source,name,val):
    for f in json.loads((source/f'ne_10m_{name}.geojson').read_bytes())['features']:
        g=f['geometry']
        for coords in (g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]):
            ys=[p[1] for p in coords[0]]
            yield min(ys),max(ys),dict(type='Polygon',coordinates=coords),val

def mask(data):
    b=io.BytesIO()
    im=Image.fromarray(data)
    im.putpalette([0,0,0,16,76,101])
    im.save(b,format='PNG',bits=1,transparency=0,compress_level=5)
    return b.getvalue()

def bake(src):
    by_lat=list(polygons(src,'land',0))+list(polygons(src,'lakes',1))
    result={}
    water=mask(np.ones((1,1),dtype='u1'))
    for y in range(36):
        north=90-5*y
        shapes=[(g,k) for low,high,g,k in by_lat if high>=north-5.01 and low<=north+.01]
        if shapes:
            row=rasterize(shapes,out_shape=(1202,86400),transform=from_origin(-180,north+1/240,1/240,1/240),fill=1,dtype='uint8')
            row=np.pad(row,((0,0),(1,1)),mode='wrap')
        else: row=None
        for x in range(72):
            k=f'water42/{x}-{y}'
            box=row[:,x*1200:x*1200+1202] if row is not None else None
            if box is None or box.all(): result[k]=water
            elif box.any():result[k]=mask(box)
        print(y,len(result),flush=True)
    return result
if __name__=='__main__':
    source,dest=map(Path,sys.argv[1:])
    dest.mkdir(exist_ok=True)
    pack(bake(source),dest)
