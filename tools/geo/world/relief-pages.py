"""Convert Mapzen Terrain Tiles GeoTIFFs to shared, north-up visual elevation pages.
Input <x>-<y>.tif from https://s3.amazonaws.com/elevation-tiles-prod/geotiff/6/{x}/{y}.tif
Zoom 6 is 1.22 km at the equator. Resample to 90 intervals/degree; do not extrapolate
beyond the Mercator limit, where the existing global overview remains active.
"""
import sys, gzip, json, hashlib
from pathlib import Path
import numpy as np
import rasterio
from scipy.ndimage import map_coordinates

def make(src, dest):
    path=dest/'grid.tmp'
    grid=np.memmap(path,dtype='<i2',mode='w+',shape=(32768,32768))
    for y in range(64):
        for x in range(64):
            p=src/f'{x}-{y}.tif'
            if not p.is_file(): raise ValueError(p)
            with rasterio.open(p) as f:
                assert f.width==f.height==512 and f.crs.to_epsg()==3857
                grid[y*512:(y+1)*512,x*512:(x+1)*512]=np.maximum(f.read(1),0)
    # Nodes include both endpoints. Adjacent tiles share the exact same
    # sample, including at the antimeridian. All-zero pages share one range.
    pages={}
    longitudes=(np.arange(32401,dtype='f8')*(32768./32400)-.5)%32768
    longitudes[-1]=longitudes[0]
    for y in range(1,35):
        lat=90-(y*450+np.arange(451))/90
        v=16384*(1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)-.5
        for x in range(72):
            u=longitudes[x*450:x*450+451]
            a=map_coordinates(grid,np.broadcast_arrays(v[:,None],u[None,:]),order=1,mode='grid-wrap',output='f4')
            # sqrt allocates more precision to populated lowlands (about 2 m at 10 m).
            code=np.rint(np.sqrt(np.clip(a,0,9000)/9000)*255).astype('u1')
            pages[f'relief42/{x}-{y}']=gzip.compress(code.tobytes(),compresslevel=4,mtime=0)
    del grid
    path.unlink()
    return pages

def pack(pages,dest):
    group,seen,index,blob={},{},{},bytearray()
    def finish():
        if not blob:return
        name=hashlib.sha256(blob).hexdigest()[:24]
        (dest/(name+'.bin')).write_bytes(blob)
        for k,r in group.items(): index[k]=[name,*r]
        group.clear()
        blob.clear()
    for key,data in pages.items():
        h=hashlib.sha256(data).digest()
        if h in seen:
            other=seen[h]
            if other in group:group[key]=group[other]
            else:index[key]=index[other]
            continue
        if len(blob)+len(data)>5000000:finish()
        seen[h]=key
        group[key]=(len(blob),len(data))
        blob.extend(data)
    finish()
    (dest/'pages.json').write_text(json.dumps(index,separators=(',',':')))

if __name__=='__main__':
    source,dest=map(Path,sys.argv[1:])
    dest.mkdir(exist_ok=True)
    pack(make(source,dest),dest)
